"""Builds the film's industry footage (frontend/public/footage) from frontend/scripts/footage_sources.json.

Sources are Wikimedia Commons files under CC0, public domain or CC BY only; licence and author are read from Commons and
written to the manifest and to public/footage/CREDITS.md. Nothing is generated: every shot is a real photograph or film.

  video  a real clip: cut, reframed to 16:9, graded
  photo  a real photograph filmed with a virtual camera: a depth map (Depth Anything V2 small, run locally, Apache-2.0)
         gives true parallax, depth of field and a focus pull
  twin   the same photograph drawn as a survey-style digital twin (edges and depth contours), for Phase 6

usage: python frontend/scripts/build_footage.py --work <cache dir> --depth <depth-anything-v2-small.onnx> [id ...]
needs: numpy, opencv-python-headless, onnxruntime, imageio-ffmpeg
"""
import argparse
import hashlib
import html
import json
import os
import re
import subprocess
import time
import urllib.parse
import urllib.request

import cv2
import imageio_ffmpeg
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "public", "footage"))
MANIFEST = os.path.normpath(os.path.join(HERE, "..", "src", "components", "film", "cinema", "footage.json"))
SOURCES = os.path.join(HERE, "footage_sources.json")
FF = imageio_ffmpeg.get_ffmpeg_exe()
UA = {"User-Agent": "FilmAssetBuilder/1.0 (automated client)"}
W, H, FPS = 1920, 1080, 25
OK = re.compile(r"^(cc0|public domain|pd|cc[- ]by[- ][1-4]\.0)", re.I)


# ------------------------------------------------------------------ sources

def get(url, tries=6):
    for k in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180).read()
        except Exception as exc:  # noqa: BLE001
            err = exc
            time.sleep(5 * (k + 1))
    raise RuntimeError(f"{url}: {err}")


def commons(title, work, video):
    """metadata + a local copy (videos as supplied; photographs as Commons' standard 3840 or 1920 px rendition)"""
    key = hashlib.md5(title.encode()).hexdigest()[:12]
    for e in (".webm", ".WebM", ".ogv", ".jpg", ".JPG", ".jpeg", ".png", ".tif"):  # already here
        if os.path.exists(os.path.join(work, key + e)) and os.path.getsize(os.path.join(work, key + e)) > 10000 and os.path.exists(os.path.join(work, key + ".json")):
            return json.load(open(os.path.join(work, key + ".json"), encoding="utf-8")), os.path.join(work, key + e)
    meta_p = os.path.join(work, key + ".json")
    if os.path.exists(meta_p):
        meta = json.load(open(meta_p, encoding="utf-8"))
    else:
        q = dict(action="query", titles=title, prop="imageinfo", iiprop="url|size|extmetadata", iiurlwidth=3840, format="json",
                 iiextmetadatafilter="LicenseShortName|LicenseUrl|Artist|Credit")
        pages = json.loads(get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(q)))["query"]["pages"]
        ii = list(pages.values())[0]["imageinfo"][0]
        em = ii["extmetadata"]
        strip = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub("<[^>]+>", " ", s or ""))).strip()
        meta = dict(title=title, licence=strip(em.get("LicenseShortName", {}).get("value")), licence_url=em.get("LicenseUrl", {}).get("value", ""),
                    author=strip(em.get("Artist", {}).get("value"))[:80], page=ii["descriptionurl"], url=ii["url"], thumb=ii.get("thumburl"),
                    width=ii["width"], height=ii["height"])
        json.dump(meta, open(meta_p, "w", encoding="utf-8"), indent=1)
        time.sleep(1)
    if not OK.match(meta["licence"]) or "sa" in meta["licence"].lower().replace("-", " ").split():
        raise SystemExit(f"{title}: licence not allowed: {meta['licence']}")
    ext = os.path.splitext(meta["url"].split("?")[0])[1]
    path = os.path.join(work, key + ext)
    if not os.path.exists(path) or os.path.getsize(path) < 10000:
        url = meta["url"]
        if not video and meta["width"] > 1920:
            big = 3840 if meta["width"] > 3840 else 1920
            q = dict(action="query", titles=title, prop="imageinfo", iiprop="url", iiurlwidth=big, format="json")
            url = list(json.loads(get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(q)))["query"]["pages"].values())[0]["imageinfo"][0]["thumburl"]
        open(path, "wb").write(get(url))
        time.sleep(4)
    return meta, path


# ------------------------------------------------------------------ picture

def grade(img, o):
    """one look for every source: gentle filmic contrast, slightly desaturated, cool shadows and warm lights (NEBULA palette)"""
    x = img.astype(np.float32) / 255.0
    x = np.clip(x * o.get("exposure", 1.0), 0, 4)
    x = np.where(x < 0.8, x, 0.8 + (1 - np.exp(-(x - 0.8) * 2.4)) * 0.2)  # soft shoulder
    x = x + 0.16 * (x - 0.42) * (1 - np.abs(2 * x - 1))  # contrast around the middle
    lum = (x * np.array([0.114, 0.587, 0.299], np.float32)).sum(-1, keepdims=True)
    x = lum + (x - lum) * o.get("sat", 0.8)
    sh = np.clip(1 - lum * 2.1, 0, 1)
    hi = np.clip(lum * 1.7 - 0.7, 0, 1)
    x = x + sh * np.array([0.030, 0.020, 0.004], np.float32) + hi * np.array([-0.030, 0.000, 0.022], np.float32)  # BGR
    return (np.clip(x * o.get("gain", 0.94), 0, 1) * 255).astype(np.uint8)


def frame169(img, o, w):
    """crop to 16:9 around (cx, cy) at `fit` (1 = the widest 16:9 crop) and resize to width w"""
    h0, w0 = img.shape[:2]
    cw = min(w0, h0 * 16 / 9) / o.get("fit", 1.0)
    ch = cw * 9 / 16
    cx = np.clip(o.get("cx", 0.5) * w0, cw / 2, w0 - cw / 2)
    cy = np.clip(o.get("cy", 0.5) * h0, ch / 2, h0 - ch / 2)
    x0, y0 = int(cx - cw / 2), int(cy - ch / 2)
    crop = img[y0: y0 + int(ch), x0: x0 + int(cw)]
    if o.get("flip"):
        crop = crop[:, ::-1]
    return cv2.resize(crop, (w, w * 9 // 16), interpolation=cv2.INTER_AREA if crop.shape[1] > w else cv2.INTER_CUBIC)


_sess = None


def depth_of(img, model):
    """relative depth, 1 = nearest"""
    global _sess
    if _sess is None:
        import onnxruntime as ort

        so = ort.SessionOptions()
        so.intra_op_num_threads = 4
        _sess = ort.InferenceSession(model, so, providers=["CPUExecutionProvider"])
    x = cv2.resize(img, (924, 518), interpolation=cv2.INTER_AREA)[:, :, ::-1].astype(np.float32) / 255
    x = ((x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]).astype(np.float32).transpose(2, 0, 1)[None]
    d = _sess.run(None, {_sess.get_inputs()[0].name: x})[0].squeeze()
    lo, hi = np.percentile(d, 1), np.percentile(d, 99)
    return np.clip((d - lo) / (hi - lo + 1e-6), 0, 1).astype(np.float32)


MOVES = {  # end-to-end camera travel: (zoom0, zoom1, tx, ty) in frame widths, at depth contrast 1
    "push": (1.0, 1.085, 0.0, 0.0),
    "pull": (1.085, 1.0, 0.0, 0.0),
    "track_l": (1.03, 1.05, -0.034, 0.0),
    "track_r": (1.03, 1.05, 0.034, 0.0),
    "crane": (1.03, 1.06, 0.0, -0.026),
    "arc": (1.01, 1.07, 0.026, -0.006),
}


class Writer:
    def __init__(self, path, crf):
        cmd = [FF, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
               "-c:v", "libx264", "-preset", "slow", "-threads", "4", "-crf", str(crf), "-maxrate", "2200k", "-bufsize", "4400k", "-pix_fmt", "yuv420p", "-profile:v", "high", "-g", "25",
               "-movflags", "+faststart", "-an", path]
        self.p = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    def add(self, f):
        self.p.stdin.write(f.tobytes())

    def close(self):
        self.p.stdin.close()
        if self.p.wait():
            raise RuntimeError("encode failed")


def plates(img, d, twin, o):
    """what the camera sees: sharp and defocused versions of the photograph, or the twin drawing"""
    if not twin:
        g = grade(img, o)
        return [g] + [cv2.GaussianBlur(g, (0, 0), s) for s in (4.0, 11.0)]
    lum = cv2.GaussianBlur(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), (0, 0), 1.4).astype(np.float32)
    dog = np.clip(np.abs(lum - cv2.GaussianBlur(lum, (0, 0), 3.2)) / 16, 0, 1) ** 1.15
    D = cv2.GaussianBlur(cv2.resize(d, (img.shape[1], img.shape[0]), interpolation=cv2.INTER_CUBIC), (0, 0), 5)
    iso = np.abs(((D * 26) % 1) - 0.5) * 2  # depth contours
    gx, gy = cv2.Sobel(D, cv2.CV_32F, 1, 0), cv2.Sobel(D, cv2.CV_32F, 0, 1)
    iso = np.clip((iso - 0.86) / 0.14, 0, 1) * np.clip(np.hypot(gx, gy) * 400, 0, 1)
    edge = np.clip(np.hypot(gx, gy) * 46, 0, 1)
    line = np.clip(dog * 0.8 + edge * 0.75 + iso * 0.3, 0, 1)
    base = np.array([22, 17, 13], np.float32) + (lum[..., None] / 255) * np.array([20, 18, 12], np.float32)
    near = np.array([207, 209, 189], np.float32)  # sage
    far = np.array([100, 90, 51], np.float32)  # teal
    col = far + (near - far) * np.clip(D * 0.9 + 0.1, 0, 1)[..., None]
    return [np.clip(base + col * line[..., None], 0, 255).astype(np.uint8)]


def photo(src, o, path, model, twin=False):
    img = frame169(cv2.imread(src, cv2.IMREAD_COLOR), o, 2560)
    h, w = img.shape[:2]
    d = depth_of(img, model)
    # foreground depth reaches slightly past its edges, so edges travel with the object
    D = cv2.GaussianBlur(cv2.dilate(cv2.resize(d, (960, 540)), np.ones((7, 7))), (0, 0), 3)
    Dm = cv2.resize(D, (W, H), interpolation=cv2.INTER_CUBIC)
    pl = plates(img, d, twin, o)
    z0, z1, tx, ty = MOVES[o.get("move", "push")]
    amt = o.get("amount", 1.0)
    z1, z0 = 1 + (z1 - 1) * amt, 1 + (z0 - 1) * amt
    tx, ty = tx * amt, ty * amt
    f0, f1 = o.get("focus", [0.6, 0.6])
    pivot = o.get("pivot", 0.45)
    # the camera field is smooth: solve it on a small grid and upsample
    gw, gh = 480, 270
    Dg = cv2.resize(Dm, (gw, gh), interpolation=cv2.INTER_AREA)
    uu, vv = np.meshgrid((np.arange(gw) + 0.5) / gw - 0.5, (np.arange(gh) + 0.5) / gh - 0.5)
    uu, vv = uu.astype(np.float32), vv.astype(np.float32)
    n = int(o.get("dur", 9) * FPS)
    wr = Writer(path, o.get("crf", 28))
    still = None
    for i in range(n):
        u = i / (n - 1)
        e = u - 0.06 * np.sin(2 * np.pi * u) / (2 * np.pi)  # nearly constant speed, softened ends
        c = e - 0.5
        zoom = z0 + (z1 - z0) * e
        sway = 0.0007 * np.sin(i / FPS * 1.1), 0.0005 * np.sin(i / FPS * 0.83 + 1)  # an operated camera, not a machine
        su, sv = uu, vv
        for _ in range(3):
            dep = cv2.remap(Dg, (su + 0.5) * gw - 0.5, (sv + 0.5) * gh - 0.5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            k = 1 + (zoom - 1) * (0.75 + 0.9 * (dep - pivot))
            su = np.clip(uu / k / 1.035 - (tx * c) * (0.35 + 1.3 * (dep - pivot)) + sway[0], -0.5, 0.4999).astype(np.float32)
            sv = np.clip(vv / k / 1.035 - (ty * c) * (0.35 + 1.3 * (dep - pivot)) + sway[1], -0.5, 0.4999).astype(np.float32)
        mx = cv2.resize((su + 0.5) * w, (W, H), interpolation=cv2.INTER_LINEAR)
        my = cv2.resize((sv + 0.5) * h, (W, H), interpolation=cv2.INTER_LINEAR)
        out = cv2.remap(pl[0], mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        if len(pl) > 1:
            coc = np.clip(np.abs(dep - (f0 + (f1 - f0) * e)) - 0.14, 0, 1) * o.get("aperture", 1.0) * 1.6
            for plate, m in ((pl[1], np.clip(coc / 0.35, 0, 1)), (pl[2], np.clip((coc - 0.35) / 0.65, 0, 1))):
                if m.max() < 0.02:
                    continue
                m = cv2.resize(m.astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)
                soft = cv2.resize(cv2.remap(plate, mx[::2, ::2], my[::2, ::2], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT), (W, H), interpolation=cv2.INTER_LINEAR)
                out = cv2.blendLinear(out, soft, 1 - m, m)
        if i == n // 2:
            still = out
        wr.add(out)
    wr.close()
    return still, n / FPS


def video(src, o, path):
    start, dur, speed = o.get("start", 0), o.get("dur", 9), o.get("speed", 1.0)
    cmd = [FF, "-loglevel", "error", "-ss", str(start), "-t", str(dur * speed + 0.5), "-i", src, "-vf",
           f"setpts=PTS/{speed}," + (f"minterpolate=fps={FPS}:mi_mode=mci:mc_mode=aobmc:vsbmc=1" if speed < 0.95 else f"fps={FPS}") + (f",{o['vf']}" if o.get("vf") else ""), "-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
    probe = subprocess.run([FF, "-i", src], capture_output=True, text=True, errors="ignore").stderr
    m = re.search(r"Video:.*?(\d{3,5})x(\d{3,5})", probe)
    sw, sh = int(m.group(1)), int(m.group(2))
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    wr = Writer(path, o.get("crf", 28))
    still, n, want = None, 0, int(dur * FPS)
    while n < want:
        raw = p.stdout.read(sw * sh * 3)
        if len(raw) < sw * sh * 3:
            break
        f = grade(frame169(np.frombuffer(raw, np.uint8).reshape(sh, sw, 3), o, W), o)
        if n <= want // 2:
            still = f
        wr.add(f)
        n += 1
    p.kill()
    wr.close()
    return still, n / FPS


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True)
    ap.add_argument("--depth", required=True)
    ap.add_argument("--shard", default="", help="k/n: render only every n-th shot (run n processes), then run once more without it")
    ap.add_argument("--have", action="store_true", help="render only shots whose source is already downloaded")
    ap.add_argument("--fetch", action="store_true", help="only download the sources")
    ap.add_argument("ids", nargs="*")
    a = ap.parse_args()
    os.makedirs(a.work, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    src = json.load(open(SOURCES, encoding="utf-8"))
    old = {s["id"]: s for s in json.load(open(MANIFEST, encoding="utf-8"))["shots"]} if os.path.exists(MANIFEST) else {}
    if a.fetch:
        for o in src:
            try:
                commons(o["title"], a.work, o["kind"] == "video")
            except Exception as exc:  # noqa: BLE001
                print("FETCH FAILED", o["id"], exc, flush=True)
        return
    cv2.setNumThreads(4)
    k, m = (int(x) for x in a.shard.split("/")) if a.shard else (0, 1)
    shots = []
    for j, o in enumerate(src):
        mp4 = os.path.join(OUT, o["id"] + ".mp4")
        rec = os.path.join(a.work, "shot_" + o["id"] + ".json")
        sig = hashlib.md5(json.dumps({x: y for x, y in o.items() if x not in ("worlds", "tags", "use", "only")} | ({"mi": 1} if o.get("speed", 1) < 0.95 else {}), sort_keys=True).encode()).hexdigest()[:10]
        known = json.load(open(rec, encoding="utf-8")) if os.path.exists(rec) else old.get(o["id"])
        fresh = known and known.get("sig") == sig and os.path.exists(mp4)
        if j % m != k or (a.ids and o["id"] not in a.ids) or (fresh and not a.ids):
            if known and os.path.exists(mp4):
                shots.append(dict(known, worlds=o["worlds"], tags=o.get("tags", []), use=o.get("use", "any"), only=bool(o.get("only"))))
            continue
        if a.have and not any(f.startswith(hashlib.md5(o["title"].encode()).hexdigest()[:12] + ".") and not f.endswith(".json") for f in os.listdir(a.work)):
            continue
        try:
            meta, path = commons(o["title"], a.work, o["kind"] == "video")
            t0 = time.time()
            still, dur = video(path, o, mp4) if o["kind"] == "video" else photo(path, o, mp4, a.depth, o["kind"] == "twin")
            cv2.imwrite(os.path.join(OUT, o["id"] + ".jpg"), cv2.resize(still, (960, 540), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 82])
        except Exception as exc:  # noqa: BLE001 - one bad source must not stop the rest
            print("FAILED", o["id"], exc, flush=True)
            continue
        shot = dict(id=o["id"], kind=o["kind"], worlds=o["worlds"], tags=o.get("tags", []), use=o.get("use", "any"), only=bool(o.get("only")), dur=round(dur, 2),
                    credit=meta["author"] or "Wikimedia Commons", licence=meta["licence"], licence_url=meta["licence_url"], page=meta["page"],
                    title=re.sub(r"^File:|\.[a-z]+$", "", meta["title"], flags=re.I), sig=sig)
        json.dump(shot, open(rec, "w", encoding="utf-8"), ensure_ascii=False)
        shots.append(shot)
        print(f"{o['id']:24s} {o['kind']:6s} {dur:5.1f}s {os.path.getsize(mp4)/1e6:5.2f} MB {time.time()-t0:5.1f}s  {meta['licence']}  {meta['author'][:40]}".encode("ascii", "replace").decode(), flush=True)
    if a.shard:
        return
    json.dump(dict(note="Built by scripts/build_footage.py. Real photographs and films under CC0, public domain or CC BY.", shots=shots),
              open(MANIFEST, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    with open(os.path.join(OUT, "CREDITS.md"), "w", encoding="utf-8") as f:
        f.write("# Footage credits\n\nRepresentative industry footage used in the company films. It does not show the visitor's company.\n"
                "Changes made to every file: reframed, colour-graded, and (photographs) filmed with a virtual camera.\n\n")
        for s in shots:
            f.write(f"- `{s['id']}`: [{s['title']}]({s['page']}), {s['credit']}, {s['licence']}" + (f" ({s['licence_url']})" if s["licence_url"] else "") + "\n")


if __name__ == "__main__":
    main()
