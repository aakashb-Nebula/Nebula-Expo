"""Local camera recognition: who is on this badge, card or logo, without any cloud service.

Two independent signals, both computed on this machine:
  1. OCR     Tesseract (installed locally) reads the frame; the words are matched against company names and aliases
             with the same resolver that voice and manual search use.
  2. Logo    ORB features of the frame are matched against an index built from the audited company logos
             (storage/processed/logo_index); a RANSAC homography counts geometrically consistent matches, which
             tolerates different sizes, partial views, rotation, blur and lighting.
A company is offered with high confidence only when a signal is strong and unambiguous (or both agree); otherwise
several candidates are returned for the visitor to confirm, or none, and manual search remains available.
"""
from __future__ import annotations

import os
import pickle
import re
import shutil
import subprocess
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("services.local_recognition")

INDEX_PATH = os.path.join(settings.STORAGE_PROCESSED_DIR, "logo_index.pkl")
INDEX_VERSION = 3  # 2: SVG/AVIF logos and light logos on transparent backgrounds; 3: a half-size view of each
LOGO_CACHE_DIR = os.path.join(settings.STORAGE_PROCESSED_DIR, "logo_cache")
TESSERACT_CANDIDATES = [
    os.environ.get("TESSERACT_CMD", ""),
    shutil.which("tesseract") or "",
    r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
]
_STOP = {"the", "and", "pvt", "ltd", "limited", "private", "company", "co", "india", "group", "of", "for", "www", "com",
         "in", "llp", "inc", "visitor", "delegate", "expo", "pass", "name", "badge"}
# logo evidence: geometrically consistent feature matches after RANSAC
LOGO_STRONG, LOGO_FAIR, LOGO_MIN = 28, 16, 10
# matching the frame against every indexed logo is split over the cores (OpenCV releases the GIL); each logo
# is tested exactly as before, so the result is identical, only sooner
_MATCH_WORKERS = max(2, min(8, (os.cpu_count() or 4) // 2))
_match_pool = ThreadPoolExecutor(max_workers=_MATCH_WORKERS, thread_name_prefix="logo-match")
_ocr_pool = ThreadPoolExecutor(max_workers=5, thread_name_prefix="ocr")  # up to five Tesseract passes per frame


def _cv():
    import cv2  # local import: the backend still starts if OpenCV is missing

    return cv2


def tesseract_cmd() -> Optional[str]:
    for c in TESSERACT_CANDIDATES:
        if c and os.path.exists(c):
            return c
    return None


# ------------------------------------------------------------------ image helpers

def _decode_raw(image_bytes: bytes):
    """BGR or BGRA array from any format OpenCV reads, else through Pillow when it is installed (AVIF and WEBP
    logos are often stored under a .png or .jpg name, which OpenCV cannot decode)."""
    cv2 = _cv()
    img = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_UNCHANGED)
    if img is not None:
        return img
    try:
        import io

        from PIL import Image

        pim = Image.open(io.BytesIO(image_bytes))
        pim = pim.convert("RGBA" if ("A" in pim.getbands() or pim.mode == "P") else "RGB")
        arr = np.array(pim)
        return cv2.cvtColor(arr, cv2.COLOR_RGBA2BGRA if arr.shape[2] == 4 else cv2.COLOR_RGB2BGR)
    except Exception:  # noqa: BLE001 - not an image, or Pillow is not installed
        return None


def decode(image_bytes: bytes, on_dark_if_light: bool = False):
    """BGR image from any common format; transparent logos are put on white (or, for a light logo made to sit on a
    dark background, on dark grey when `on_dark_if_light`, so its shapes do not vanish)."""
    cv2 = _cv()
    img = _decode_raw(image_bytes)
    if img is None:
        return None
    if img.ndim == 2:
        img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    elif img.shape[2] == 4:
        alpha = img[:, :, 3:4].astype(np.float32) / 255.0
        bg = 255.0
        if on_dark_if_light:
            ink = img[:, :, :3][img[:, :, 3] > 40]
            if len(ink) and float(ink.mean()) > 205:
                bg = 40.0
        img = (img[:, :, :3].astype(np.float32) * alpha + bg * (1 - alpha)).astype(np.uint8)
    return img


CHROME_CANDIDATES = [
    os.environ.get("CHROME_PATH", ""),
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    shutil.which("chrome") or "",
    shutil.which("google-chrome") or "",
    shutil.which("chromium") or "",
]


def _is_svg(data: bytes) -> bool:
    head = data[:600].lstrip().lower()
    return head.startswith(b"<svg") or (head.startswith(b"<?xml") and b"<svg" in data[:2000].lower())


def _svg_raster(data: bytes, disk_path: str) -> Optional[bytes]:
    """PNG of an SVG logo, drawn once by the local Chrome/Edge in headless mode and kept next to the cached logo.
    Only the logo index uses it (built once); no extra package is needed."""
    out = disk_path + ".raster.png"
    if os.path.exists(out):
        with open(out, "rb") as fh:
            return fh.read()
    exe = next((c for c in CHROME_CANDIDATES if c and os.path.exists(c)), None)
    if not exe:
        logger.info("no Chrome/Edge found to draw SVG logo %s", os.path.basename(disk_path))
        return None
    import base64

    src = base64.b64encode(data).decode()
    img = None
    ink: Any = None
    # on white first; a white logo (made for dark backgrounds) is drawn again on dark grey
    for page_bg, bg_value in (("#fff", 255), ("#282828", 40)):
        html = (f'<html><body style="margin:0;background:{page_bg}"><img style="width:900px;height:900px;'
                f'object-fit:contain" src="data:image/svg+xml;base64,{src}"></body></html>')
        fd, page = tempfile.mkstemp(suffix=".html")
        os.close(fd)
        try:
            with open(page, "w", encoding="utf-8") as fh:
                fh.write(html)
            subprocess.run([exe, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--screenshot={out}",
                            "--window-size=900,900", "file:///" + page.replace("\\", "/")], capture_output=True,
                           timeout=40, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        except Exception as exc:  # noqa: BLE001
            logger.info("SVG logo %s could not be drawn: %s", os.path.basename(disk_path), exc)
            return None
        finally:
            try:
                os.remove(page)
            except OSError:
                pass
        img = _cv().imread(out) if os.path.exists(out) else None
        if img is None:
            return None
        ink = np.where(np.abs(img.astype(np.int16) - bg_value).max(axis=2) > 20)
        if len(ink[0]):
            break
    if ink is None or not len(ink[0]):
        os.remove(out)
        return None
    y0, y1, x0, x1 = ink[0].min(), ink[0].max(), ink[1].min(), ink[1].max()
    _cv().imwrite(out, img[max(0, y0 - 8):y1 + 9, max(0, x0 - 8):x1 + 9])  # trim the empty page around the logo
    with open(out, "rb") as fh:
        return fh.read()


def _fit(img, max_side: int):
    cv2 = _cv()
    h, w = img.shape[:2]
    k = max_side / max(h, w)
    if k < 1:
        img = cv2.resize(img, (int(w * k), int(h * k)), interpolation=cv2.INTER_AREA)
    return img


# ------------------------------------------------------------------ logo index

class LogoIndex:
    """ORB descriptors of every audited logo, built once and cached on disk."""

    def __init__(self) -> None:
        self.entries: List[Dict[str, Any]] = []
        self._lock = threading.Lock()
        self._ready = False

    def ensure(self) -> "LogoIndex":
        if self._ready:
            return self
        with self._lock:
            if self._ready:
                return self
            if os.path.exists(INDEX_PATH):
                try:
                    with open(INDEX_PATH, "rb") as fh:
                        saved = pickle.load(fh)
                    # rebuilt when the approved logos changed since it was made (or it predates this format)
                    if isinstance(saved, dict) and saved.get("version") == INDEX_VERSION and saved.get("logos") == self._approved():
                        self.entries = saved["entries"]
                        self._ready = True
                        logger.info("logo index loaded: %d logos", len(self.entries))
                        return self
                    logger.info("logo index out of date, rebuilding")
                except Exception as exc:  # noqa: BLE001
                    logger.warning("logo index unreadable, rebuilding: %s", exc)
            self.build()
            self._ready = True
        return self

    @staticmethod
    def _approved() -> Dict[str, str]:
        """company id -> approved logo url, for every listed company that has one."""
        from app.services.logo_policy import approved_logo_url
        from app.services.visitor_orchestrator import visitor_orchestrator as V

        out: Dict[str, str] = {}
        for cid, item in V.directory().by_id.items():
            url = approved_logo_url(cid, item.get("display_name") or "")
            if url:
                out[str(cid)] = url
        return out

    def build(self) -> int:
        """Index the approved logo of every company in the directory (logos are read through the same cache the
        film uses; the Supabase bucket is only read, never written)."""
        cv2 = _cv()
        from app.services.logo_policy import approved_logo_url, LOGO_PREFIX
        from app.services.visitor_orchestrator import visitor_orchestrator as V

        # flat, simple logos give few corners: a low FAST threshold and an upscaled copy of small logos help
        orb = cv2.ORB_create(nfeatures=900, fastThreshold=6, edgeThreshold=15)
        out: List[Dict[str, Any]] = []
        t0 = time.time()
        for cid, item in V.directory().by_id.items():
            name = item.get("display_name") or ""
            url = approved_logo_url(cid, name)
            if not url:
                continue
            path = url[len(LOGO_PREFIX):]
            data = _logo_bytes(path)
            if data and _is_svg(data):
                data = _svg_raster(data, os.path.join(LOGO_CACHE_DIR, path.replace("/", "__")))
            img = decode(data, on_dark_if_light=True) if data else None
            if img is None:
                logger.info("logo of %s could not be read for the index", name)
                continue
            h, w = img.shape[:2]
            if max(h, w) < 480:
                img = cv2.resize(img, None, fx=480 / max(h, w), fy=480 / max(h, w), interpolation=cv2.INTER_CUBIC)
            gray = cv2.cvtColor(_fit(img, 560), cv2.COLOR_BGR2GRAY)
            # logos are small and flat: index the logo and a slightly blurred copy so soft camera frames still match
            # and a half-size copy: a logo seen from a distance is only 100-150 px wide in the frame, beyond the reach of
            # ORB's own scale pyramid from the full-size view
            small = cv2.resize(gray, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
            for g in (gray, cv2.GaussianBlur(gray, (3, 3), 0), small):
                kp, des = orb.detectAndCompute(g, None)
                if des is not None and len(kp) >= 8:
                    out.append(dict(company_id=cid, name=name, pts=np.float32([k.pt for k in kp]), des=des,
                                    size=(g.shape[1], g.shape[0])))
        self.entries = out
        os.makedirs(os.path.dirname(INDEX_PATH), exist_ok=True)
        with open(INDEX_PATH, "wb") as fh:
            pickle.dump(dict(version=INDEX_VERSION, logos=self._approved(), entries=out), fh)
        logger.info("logo index built: %d views of %d companies in %.1f s", len(out),
                    len({e["company_id"] for e in out}), time.time() - t0)
        return len(out)

    def match(self, frame_gray) -> List[Tuple[str, str, int]]:
        """(company_id, name, inliers) for the best-matching logos, strongest first."""
        cv2 = _cv()
        self.ensure()
        if not self.entries:
            return []
        orb = cv2.ORB_create(nfeatures=2000, fastThreshold=8, edgeThreshold=15)
        kp, des = orb.detectAndCompute(frame_gray, None)
        if des is None or len(kp) < 12:
            return []
        fpts = np.float32([k.pt for k in kp])

        def run(chunk: List[Dict[str, Any]]) -> List[Tuple[str, str, int]]:
            bf = cv2.BFMatcher(cv2.NORM_HAMMING)
            found: List[Tuple[str, str, int]] = []
            for e in chunk:
                pairs = bf.knnMatch(e["des"], des, k=2)
                good = [m for m in pairs if len(m) == 2 and m[0].distance < 0.75 * m[1].distance]
                if len(good) < LOGO_MIN:
                    continue
                src = e["pts"][[m[0].queryIdx for m in good]].reshape(-1, 1, 2)
                dst = fpts[[m[0].trainIdx for m in good]].reshape(-1, 1, 2)
                H, mask = cv2.findHomography(src, dst, cv2.RANSAC, 6.0)
                inl = int(mask.sum()) if mask is not None else 0
                if inl < LOGO_MIN or not _plausible(H, e.get("size"), frame_gray.shape, inl / max(1, len(good))):
                    continue
                found.append((e["company_id"], e["name"], inl))
            return found

        n = _MATCH_WORKERS
        chunks = [self.entries[i::n] for i in range(n)]
        best: Dict[str, Tuple[str, int]] = {}
        for found in _match_pool.map(run, chunks):
            for cid, name, inl in found:
                if inl > best.get(cid, ("", 0))[1]:
                    best[cid] = (name, inl)
        return sorted(((cid, n, i) for cid, (n, i) in best.items()), key=lambda x: -x[2])[:5]


def _plausible(H, size, frame_shape, ratio: float) -> bool:
    """A real logo in the picture: most matches agree, and the logo outline maps to a convex, not too distorted
    quadrilateral of sensible size. Texture that happens to match (noise, fabric, wood grain) fails this."""
    cv2 = _cv()
    if H is None or ratio < 0.4:
        return False
    w, h = size or (500, 500)
    quad = cv2.perspectiveTransform(np.float32([[0, 0], [w, 0], [w, h], [0, h]]).reshape(-1, 1, 2), H).reshape(-1, 2)
    if not cv2.isContourConvex(quad.astype(np.float32)):
        return False
    area = cv2.contourArea(quad.astype(np.float32))
    fh, fw = frame_shape[:2]
    if not (0.004 * fw * fh <= area <= 1.3 * fw * fh):
        return False
    sides = [np.linalg.norm(quad[i] - quad[(i + 1) % 4]) for i in range(4)]
    if min(sides) < 12:
        return False
    # opposite sides similar, and the aspect ratio kept within reason (perspective, not collapse)
    if max(sides[0], sides[2]) > 2.2 * min(sides[0], sides[2]) or max(sides[1], sides[3]) > 2.2 * min(sides[1], sides[3]):
        return False
    aspect_logo = w / max(1, h)
    aspect_seen = (sides[0] + sides[2]) / max(1.0, sides[1] + sides[3])
    return 0.4 < aspect_seen / aspect_logo < 2.5


def _logo_bytes(path: str) -> Optional[bytes]:
    disk = os.path.join(LOGO_CACHE_DIR, path.replace("/", "__"))
    if os.path.exists(disk):
        with open(disk, "rb") as fh:
            return fh.read()
    try:
        from app.database.supabase import supabase_manager

        data = supabase_manager.get_client().storage.from_("company-logos").download(path)
    except Exception as exc:  # noqa: BLE001
        logger.debug("logo %s not available: %s", path, exc)
        return None
    os.makedirs(LOGO_CACHE_DIR, exist_ok=True)
    with open(disk, "wb") as fh:
        fh.write(data)
    return data


logo_index = LogoIndex()


# ------------------------------------------------------------------ OCR

def _card_regions(gray, limit: int = 2):
    """Light, card-shaped areas (badges, visiting cards, banners) worth reading on their own, enlarged: small text
    on a distant badge is too small for Tesseract in the whole frame."""
    cv2 = _cv()
    h, w = gray.shape[:2]
    blur = cv2.GaussianBlur(gray, (5, 5), 0)
    thr = max(150, int(np.percentile(blur, 80)))
    mask = cv2.morphologyEx((blur >= thr).astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    boxes = []
    for c in contours:
        x, y, bw, bh = cv2.boundingRect(c)
        area = bw * bh
        if area < 0.006 * w * h or area > 0.6 * w * h or bw < 60 or bh < 24:
            continue
        if cv2.contourArea(c) < 0.6 * area:  # mostly filled: a card, not a stray bright shape
            continue
        boxes.append((area, x, y, bw, bh))
    out = []
    for _, x, y, bw, bh in sorted(boxes, reverse=True)[:limit]:
        # just inside the card's edge, on a white margin: a band of the darker surroundings around the card makes
        # Tesseract read the crop as a picture and return nothing
        p = max(2, min(bw, bh) // 25)
        crop = gray[y + p:y + bh - p, x + p:x + bw - p]
        if crop.size == 0:
            continue
        k = min(3.0, 1000 / max(crop.shape[1], 1))
        if k > 1.05:
            crop = cv2.resize(crop, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
        out.append(cv2.copyMakeBorder(crop, 24, 24, 24, 24, cv2.BORDER_CONSTANT, value=255))
    return out


def ocr_lines(img) -> List[str]:
    """Text lines Tesseract reads in the frame. Passes run side by side: the frame as captured (sparse text), the
    frame binarised, the frame as one block (sparse mode can miss a single crisp line), and each light card area
    enlarged."""
    cv2 = _cv()
    exe = tesseract_cmd()
    if not exe:
        return []
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape[:2]
    if max(h, w) < 1000:
        gray = cv2.resize(gray, None, fx=1000 / max(h, w), fy=1000 / max(h, w), interpolation=cv2.INTER_CUBIC)
    passes = [(gray, "11"),
              (cv2.adaptiveThreshold(cv2.GaussianBlur(gray, (3, 3), 0), 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
                                     cv2.THRESH_BINARY, 31, 9), "11"),
              (gray, "6")]
    passes += [(crop, "6") for crop in _card_regions(gray)]

    def read(job) -> List[str]:
        i, (g, psm) = job
        fd, path = tempfile.mkstemp(suffix=".png")
        os.close(fd)
        try:
            cv2.imwrite(path, g)
            r = subprocess.run([exe, path, "stdout", "--psm", psm, "-l", "eng"], capture_output=True, text=True,
                               encoding="utf-8", errors="ignore", timeout=8,
                               creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            return (r.stdout or "").splitlines()
        except Exception as exc:  # noqa: BLE001
            logger.debug("tesseract pass %d failed: %s", i, exc)
            return []
        finally:
            try:
                os.remove(path)
            except OSError:
                pass

    # all passes at once (separate Tesseract processes); their lines are merged in pass order
    outs = list(_ocr_pool.map(read, enumerate(passes)))
    lines: List[str] = []
    for raw in outs:
        for ln in raw:
            ln = re.sub(r"[^A-Za-z0-9&.\- ]+", " ", ln)
            ln = re.sub(r"\s+", " ", ln).strip()
            if len(ln) >= 2 and ln not in lines:
                lines.append(ln)
    return lines


_DIGIT_AS_LETTER = str.maketrans({"0": "o", "1": "i", "5": "s", "8": "b", "|": "i"})


def _ocr_fixes(text: str) -> str:
    """The usual camera misreadings put right: a digit inside a word ('TECHN0LOGIES'), and a lower-case 'l' inside an
    upper-case word, where it is a capital I ('CRl', 'THRIVENl')."""
    out = []
    for word in text.split():
        letters = sum(ch.isalpha() for ch in word)
        if letters >= 2 and any(ch.isdigit() for ch in word):
            word = word.translate(_DIGIT_AS_LETTER)
        rest = word.replace("l", "")
        if "l" in word and len(rest) >= 2 and rest.isupper():
            word = word.replace("l", "I")
        out.append(word)
    return " ".join(out)


def phrases(lines: List[str], limit: int = 60) -> List[str]:
    """Candidate company names from OCR lines: whole lines and two lines joined (a name broken over a line, or a word
    split at the edge of the card), then word runs of 1-4 words; each also with the usual misreadings put right."""
    texts: List[str] = []
    for i, ln in enumerate(lines):
        texts.append(ln)
        if i + 1 < len(lines) and len(ln.split()) <= 4 and len(lines[i + 1].split()) <= 4:
            texts.append(f"{ln} {lines[i + 1]}")
            if ln[-1:].isalpha() and lines[i + 1][:1].islower():
                texts.append(ln + lines[i + 1])  # 'Kaar Techn' + 'ologies'
    out: List[str] = []

    def add(ph: str) -> None:
        for p in (ph, _ocr_fixes(ph)):
            core = [w for w in p.lower().split() if w not in _STOP]
            if core and p not in out:
                out.append(p)

    for t in texts:  # whole lines first: they carry the full name
        words = t.split()
        if 2 <= len(words) <= 8:
            add(t)
    for ln in lines:
        words = [w for w in ln.split() if len(w) > 1 or w in "&"]
        for n in range(min(4, len(words)), 0, -1):
            for i in range(0, len(words) - n + 1):
                ph = " ".join(words[i:i + n])
                if n == 1 and len(ph) < 3:
                    continue
                add(ph)
    return out[:limit]


def _resembles(texts: List[str]) -> List[Tuple[str, float, str]]:
    """Listed companies whose name a text line closely resembles (one or two letters misread): for confirmation only,
    never chosen on its own. (company_id, similarity, line)."""
    import difflib

    from app.services import company_directory as cd
    from app.services.visitor_orchestrator import visitor_orchestrator as V

    directory = V.directory()
    found: Dict[str, Tuple[float, str]] = {}
    for t in texts:
        q = cd.core(_ocr_fixes(t))
        if len(q) < 7 or len(q.split()) > 8:
            continue
        scores: List[Tuple[float, str]] = []
        for name, ids in directory.names.items():
            if len(ids) != 1 or abs(len(name) - len(q)) > max(3, len(q) // 5):
                continue
            sm = difflib.SequenceMatcher(None, q, name)
            if sm.real_quick_ratio() < 0.85 or sm.quick_ratio() < 0.85:
                continue
            r = sm.ratio()
            if r >= 0.86:
                scores.append((r, ids[0]))
        scores.sort(reverse=True)
        if not scores:
            continue
        best, cid = scores[0]
        rival = next((r for r, c in scores[1:] if c != cid), 0.0)
        if best - rival >= 0.05 and best > found.get(cid, (0.0, ""))[0]:
            found[cid] = (best, t)
    return sorted(((cid, r, t) for cid, (r, t) in found.items()), key=lambda x: -x[1])[:3]


# ------------------------------------------------------------------ recognition

AUTO = 0.85  # the kiosk takes a camera answer on its own only at or above this


def recognise(image_bytes: bytes) -> Dict[str, Any]:
    """Candidates with a confidence; >= 0.85 means one clear answer (the kiosk may take it), anything lower is
    offered for confirmation.

    Text (OCR) and logo evidence are combined per company: both agreeing raises the confidence; a different company
    with real evidence of its own (a fair logo match, or its name read clearly) means the frame is contradictory, and
    then nothing is taken automatically. Close misreadings and names shared by several companies are only offered."""
    from app.services.visitor_orchestrator import visitor_orchestrator as V

    cv2 = _cv()
    t0 = time.time()
    img = decode(image_bytes)
    if img is None:
        return dict(candidates=[], detected_text=[], method="none", ms=0, decoded=False)
    img = _fit(img, 1280)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    # OCR and logo matching run side by side (Tesseract is a separate process; OpenCV releases the GIL)
    with ThreadPoolExecutor(max_workers=2) as pool:
        f_ocr = pool.submit(ocr_lines, img)
        f_logo = pool.submit(logo_index.match, gray)
        lines = f_ocr.result()
        logos = f_logo.result()

    cand: Dict[str, Dict[str, Any]] = {}

    def offer(company: Dict[str, Any], conf: float, reason: str, kind: str) -> None:
        cid = str(company["id"])
        c = cand.get(cid)
        if not c:
            c = cand[cid] = dict(company=company, confidence=0.0, reasons=[], text=0.0, logo=0.0, inliers=0)
        c[kind] = max(c[kind], conf)
        if reason not in c["reasons"] and len(c["reasons"]) < 4:
            c["reasons"].append(reason)

    from app.services.company_directory import _COMMON

    def distinctive(ph: str) -> List[str]:
        """words that identify a company by themselves ('Sri', 'Global', 'Group' do not)"""
        return [w for w in re.sub(r"[^a-z0-9 ]", " ", ph.lower()).split() if w not in _COMMON and w not in _STOP and len(w) >= 3]

    # 1. OCR -> names and aliases (the same resolver as voice and search)
    ambiguous: Dict[str, Dict[str, Any]] = {}
    for ph in phrases(lines):
        res = V.resolve_company(ph, "camera")
        status = res.get("status")
        words = len(ph.split())
        if res.get("company") and status in ("exact", "alias"):
            # a full name (or a listed alias) read off the badge is strong evidence; a single short word is weaker
            conf = 0.9 if (words >= 2 or len(ph) >= 6) else 0.7
            offer(res["company"], conf, f"text '{ph}'", "text")
        elif res.get("company") and status == "unique" and len(distinctive(ph)) >= 2:
            # the first words of exactly one listed name ("Dharani Pumps" for "Dharani Pumps & Motors"); two
            # distinctive words at least, so "Sri Lakshmi" alone does not name a company
            offer(res["company"], 0.86 if len(distinctive(ph)) >= 3 or len(ph) >= 12 else 0.75,
                  f"text '{ph}' (start of name)", "text")
        elif status == "ambiguous" and words <= 3 and distinctive(ph):
            for c in res.get("candidates", [])[:3]:
                ambiguous.setdefault(str(c["id"]), dict(company=c, text=ph))
        elif status == "none" and words == 1 and len(ph) >= 7 and ph.isalpha():
            # a logo symbol read as letters stuck to the wordmark ('ANTHRIVENI', 'AXTHRIVENI')
            for k in (1, 2):
                tail = V.resolve_company(ph[k:], "camera")
                if tail.get("company") and tail.get("status") in ("exact", "alias") and len(ph) - k >= 6:
                    offer(tail["company"], 0.86, f"text '{ph}' (name beside a symbol)", "text")
                    break
    texts = [ln for ln in lines if len(ln) >= 7]
    texts += [f"{a} {b}" for a, b in zip(lines, lines[1:]) if len(a.split()) <= 4 and len(b.split()) <= 4]
    for cid, sim, t in _resembles(texts):
        if cid not in cand and cid in V.directory().by_id:
            item = V.directory().by_id[cid]
            offer(dict(id=cid, display_name=item.get("display_name"), logo_url=item.get("logo_url"),
                       website_domain=item.get("website_domain")), 0.72, f"text '{t}' resembles the name", "text")
    for cid, a in ambiguous.items():
        if cid not in cand:
            offer(a["company"], 0.6, f"text '{a['text']}' fits several companies", "text")

    # 2. logo features
    top_logo = logos[0][2] if logos else 0
    second = logos[1][2] if len(logos) > 1 else 0
    for cid, name, inl in logos:
        if inl >= LOGO_STRONG and inl >= 2 * max(second if cid == logos[0][0] else top_logo, 1):
            conf = 0.88
        elif inl >= LOGO_FAIR:
            conf = 0.7
        else:
            conf = 0.55
        c = V.directory().by_id.get(cid) or {}
        offer(dict(id=cid, display_name=c.get("display_name") or name, logo_url=c.get("logo_url"),
                   website_domain=c.get("website_domain")), conf, f"logo {inl} matches", "logo")
        cand[str(cid)]["inliers"] = max(cand[str(cid)]["inliers"], inl)
    t_ocr_logo = time.time() - t0

    for c in cand.values():
        both = c["text"] >= 0.7 and c["logo"] >= 0.55
        c["confidence"] = min(0.97, max(c["text"], c["logo"]) + 0.06) if both else max(c["text"], c["logo"])
    out = sorted(cand.values(), key=lambda x: -x["confidence"])
    # contradictory evidence: another company with a real signal of its own -> ask the visitor
    if out and out[0]["confidence"] >= AUTO:
        lead = out[0]
        # a rival logo must be a real match: fair on its own, and, when the leading company's own logo is in view,
        # not a small fraction of it (a wordmark partly resembling another wordmark gives a few dozen matches)
        need = max(LOGO_FAIR, 0.35 * lead["inliers"]) if lead["inliers"] else LOGO_FAIR
        rivals = [c for c in out[1:] if c["inliers"] >= need or c["text"] >= 0.86]
        if rivals:
            for c in out:
                c["confidence"] = min(c["confidence"], 0.7)
            out[0]["reasons"].append("another company is also shown: please confirm")
    method = "+".join(x for x, ok in (("ocr", any(c["text"] > 0 for c in out)), ("logo", bool(logos))) if ok) or "none"
    for c in out:
        c.pop("text", None)
        c.pop("logo", None)
        c.pop("inliers", None)
    return dict(candidates=out[:5], detected_text=lines[:12], method=method, ms=round(t_ocr_logo * 1000), decoded=True)


__all__ = ["recognise", "logo_index", "ocr_lines", "phrases", "tesseract_cmd"]
