"""Local speech recognition for the kiosk: Whisper (faster-whisper, CTranslate2, int8 on the CPU), no cloud service.

The browser records one utterance (it detects the end of speech itself) and posts the audio here; the words come back
with what the visitor most likely meant: a navigation command ("continue", "go back"), a yes/no confirmation, or a
company name, which is resolved with the same resolver as manual search and the camera.
"""
from __future__ import annotations

import os
import re
import tempfile
import threading
import time
from typing import Any, Dict, Optional

from app.core.logging import get_logger

logger = get_logger("services.local_speech")

MODEL = os.environ.get("WHISPER_MODEL", "small.en")
# measured on the kiosk laptop (24 logical cores): 6 threads beat the default and 10+ (more threads only contend)
THREADS = int(os.environ.get("WHISPER_THREADS", "6"))
# vocabulary hint: Whisper spells unusual names better when it has seen the style of words to expect
PROMPT = ("Visitors at the NEBULA exhibition say their company name, for example CRI Pumps, Aqua Group, KaarTech, "
          "Kanini, Texmo, or a command such as continue, go back, repeat, yes or no.")

_NAV = [
    ("next", r"(continue|next|go on|carry on|proceed|move on|start|let'?s go|go ahead|skip)"),
    ("back", r"(go back|back|previous|before)"),
    ("replay", r"(repeat|replay|again|play again|say that again)"),
    ("pause", r"(pause|stop|wait|hold on)"),
    ("confirm", r"(yes|yeah|yep|correct|right|that'?s right|that is right|that'?s us|confirm|yes please|exactly)"),
    ("reject", r"(no|nope|not this|wrong|that'?s wrong|not us|no thanks)"),
    ("home", r"(home|go home|start again|start over|main menu)"),
]
_ASK = re.compile(r"^(?:please\s+)?(?:show(?: me)?|open|find|search(?: for)?|look up|we are from|we're from|i am from|"
                  r"i'm from|i work (?:at|for)|our company is|my company is|company is|it'?s|it is|we are|we're|this is)"
                  r"\s+(.+)$")


class LocalSpeech:
    def __init__(self) -> None:
        self._model = None
        self._lock = threading.Lock()
        self.error: Optional[str] = None

    def ensure(self):
        if self._model is not None:
            return self._model
        with self._lock:
            if self._model is None:
                try:
                    from faster_whisper import WhisperModel

                    t0 = time.time()
                    try:
                        # the copy already on this machine, without asking the model hub first: Whisper is the fallback
                        # for a lost internet connection, so it must load offline
                        self._model = WhisperModel(MODEL, device="cpu", compute_type="int8", cpu_threads=THREADS,
                                                   local_files_only=True)
                    except Exception:  # noqa: BLE001 - not downloaded yet: fetch it once
                        self._model = WhisperModel(MODEL, device="cpu", compute_type="int8", cpu_threads=THREADS)
                    logger.info("local speech model %s loaded in %.1f s", MODEL, time.time() - t0)
                except Exception as exc:  # noqa: BLE001
                    self.error = str(exc)
                    logger.warning("local speech unavailable: %s", exc)
                    raise
        return self._model

    def available(self) -> bool:
        try:
            self.ensure()
            return True
        except Exception:  # noqa: BLE001
            return False

    def transcribe(self, audio: bytes, mime: str = "audio/webm") -> Dict[str, Any]:
        model = self.ensure()
        ext = ".wav" if "wav" in mime else ".ogg" if "ogg" in mime else ".mp4" if "mp4" in mime else ".webm"
        fd, path = tempfile.mkstemp(suffix=ext)
        os.close(fd)
        try:
            with open(path, "wb") as fh:
                fh.write(audio)
            t0 = time.time()
            # no timestamp tokens: only the words are used, and they come back the same, a little sooner
            segs, info = model.transcribe(path, language="en", beam_size=3, vad_filter=True, initial_prompt=PROMPT,
                                          condition_on_previous_text=False, without_timestamps=True)
            text = " ".join(s.text.strip() for s in segs).strip()
            # Whisper sometimes returns its prompt or filler for silence
            if text.lower().startswith("visitors at the nebula") or re.fullmatch(r"[\W_]*(thank you\.?)?", text.lower()):
                text = ""
            return dict(text=text, seconds=round(info.duration, 2), ms=round((time.time() - t0) * 1000))
        finally:
            try:
                os.remove(path)
            except OSError:
                pass


# Speech that names nothing: greetings, fillers, and what recognisers produce from background noise or silence
# ("Thanks for watching!", "you"). Heard as a company name, these would be searched for (and offered as "Continue as
# 'Thank You'"); they are reported as unclear instead, and the visitor is asked to say the name again.
_FILLER = re.compile(
    r"(?:(?:hi|hello|hey|okay|ok|hmm+|um+|uh+|ah+|er+|oh|so|well|yes|yeah|no|sorry|what|pardon|excuse me|you|the|a|"
    r"thank you|thanks|thank you so much|thanks for watching|thank you for watching|please subscribe|bye|good morning|"
    r"good afternoon|good evening|one moment|wait|test|testing|check|mic check|nothing|i don'?t know|"
    r"can you hear me|is it working|let me see|let me think)\s*)+"
)


def interpret(text: str) -> Dict[str, Any]:
    """What the visitor meant: {intent: next|back|replay|pause|confirm|reject|home|company|unclear|none, query}."""
    t = re.sub(r"[^a-z0-9&' ]+", " ", (text or "").lower()).strip()
    t = re.sub(r"\s+", " ", t)
    if not t:
        return dict(intent="none", query="")
    for intent, pat in _NAV:
        if re.fullmatch(pat + r"(?: please)?", t):
            return dict(intent=intent, query="")
    if _FILLER.fullmatch(t):
        return dict(intent="unclear", query="")
    m = _ASK.match(t)
    q = (m.group(1) if m else t).strip()
    q = re.sub(r"^(the|a)\s+", "", q)
    if not q or _FILLER.fullmatch(q) or len(re.sub(r"[^a-z0-9]", "", q)) < 2:
        return dict(intent="unclear", query="")
    return dict(intent="company", query=q)


def sounds_like(query: str, limit: int = 3):
    """Companies whose names sound like what was heard (for confirmation only): Whisper may spell an unusual name
    differently ('Thiruveni' -> 'throw any'). Compares letter sequences of the whole name and of its first words."""
    import difflib

    from app.services import sector_library as lib
    from app.services.visitor_orchestrator import visitor_orchestrator as V

    q = re.sub(r"[^a-z]", "", (query or "").lower())
    if len(q) < 4:
        return []
    scored = {}
    for cid, item in V.directory().by_id.items():
        names = [item.get("display_name") or "", item.get("legal_name") or ""]
        row = lib.classify(*names)
        if row:
            names += [row["name"], *row.get("aliases", [])]
        for nm in names:
            k = re.sub(r"[^a-z]", "", lib.name_key(nm))
            if len(k) < 3:
                continue
            r = max(difflib.SequenceMatcher(None, q, k).ratio(), difflib.SequenceMatcher(None, q, k[: len(q) + 2]).ratio())
            if r > scored.get(cid, (0, None))[0]:
                scored[cid] = (r, item)
    best = sorted(scored.items(), key=lambda x: -x[1][0])[:limit]
    return [dict(id=cid, display_name=it.get("display_name"), logo_url=it.get("logo_url"), score=round(r, 2))
            for cid, (r, it) in best if r >= 0.62]


local_speech = LocalSpeech()

__all__ = ["local_speech", "interpret", "LocalSpeech"]
