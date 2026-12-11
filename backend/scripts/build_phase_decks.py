"""Build the phase decks: one narrated 15-20 s HTML slide deck per sector and transformation phase (9 x 7 = 63, Phases 0-6).

Reads backend/app/content/phase_decks.yaml and writes
    frontend/public/phase-decks/<sector>/phase-<n>.html   the deck (loads ../deck.css and ../deck.js)
    frontend/public/phase-decks/<sector>/phase-<n>.ogg    its narration (Kokoro, voice af_heart)
    frontend/public/phase-decks/index.html                every deck on one page, to preview them
    backend/app/content/phase_deck_seconds.json           each deck's length: the show plays that phase for exactly it
    frontend/src/multiscreen/phaseDecks.json              which sector / phase has a deck (the display PCs)
    frontend/public/phase-decks/common/phase-<n>.html     the common decks (the yaml's `common`): the same for everyone,
    frontend/public/phase-decks/common/decks.json         no sector; their titles and lengths (the cabin loop,
                                                          start\\Phase-Loop.bat). Not in the two show lists above.

Each sentence of `say` is spoken separately and the slides change exactly where the next sentence starts. The voice's
pace is tuned per deck so the speech lasts 15-19 s (the deck adds a short hold at the end, so it stays within 20 s).
Narration whose text, voice and pace are unchanged is not spoken again (delete the .ogg to force it).

    backend\\.venv\\Scripts\\python.exe backend\\scripts\\build_phase_decks.py            all decks
    backend\\.venv\\Scripts\\python.exe backend\\scripts\\build_phase_decks.py agri 3     one sector, optionally one phase
    backend\\.venv\\Scripts\\python.exe backend\\scripts\\build_phase_decks.py common     only the common decks
"""
from __future__ import annotations

import hashlib
import html
import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
import yaml

ROOT = Path(__file__).resolve().parents[2]
CONTENT = ROOT / "backend" / "app" / "content"
SOURCE = CONTENT / "phase_decks.yaml"
SECONDS = CONTENT / "phase_deck_seconds.json"
OUT = ROOT / "frontend" / "public" / "phase-decks"
FRONT_INDEX = ROOT / "frontend" / "src" / "multiscreen" / "phaseDecks.json"
COMMON = "common"
COMMON_INDEX = OUT / COMMON / "decks.json"
MODELS = ROOT / "backend" / "storage" / "models" / "kokoro"

VOICE = "af_heart"
LANG = "en-us"
RATE = 24000
LEAD_IN = 0.30      # silence before the first sentence (the first slide settles)
GAP = 0.45          # between sentences (the slide changes here)
TAIL = 0.90         # after the last sentence: the result slide holds, then the phase ends
SPEECH_MIN, SPEECH_MAX, SPEECH_TARGET = 15.0, 19.0, 17.0
SPEED_MIN, SPEED_MAX = 0.85, 1.22
VERSION = 1         # bump to re-speak every deck

_kokoro = None


def kokoro():
    global _kokoro
    if _kokoro is None:
        from kokoro_onnx import Kokoro

        _kokoro = Kokoro(str(MODELS / "kokoro-v1.0.onnx"), str(MODELS / "voices-v1.0.bin"))
    return _kokoro


def speak(sentences: list[str], speed: float):
    """One clip: lead-in, each sentence, a gap between them. Returns (samples, cues, spans, speech seconds)."""
    parts = [np.zeros(int(LEAD_IN * RATE), dtype=np.float32)]
    t = LEAD_IN
    cues, spans = [], []
    for i, text in enumerate(sentences):
        if i:
            parts.append(np.zeros(int(GAP * RATE), dtype=np.float32))
            t += GAP
        samples, sr = kokoro().create(text, voice=VOICE, speed=speed, lang=LANG)
        assert sr == RATE, sr
        samples = np.asarray(samples, dtype=np.float32)
        cues.append(round(0.0 if i == 0 else t, 3))
        spans.append([round(t, 3), round(t + len(samples) / RATE, 3)])
        parts.append(samples)
        t += len(samples) / RATE
    audio = np.concatenate(parts)
    peak = float(np.max(np.abs(audio))) or 1.0
    audio = audio * min(1.0, 0.89 / peak)  # the same loudness for every deck, never clipped
    return audio, cues, spans, round(t, 3)


def narrate(sentences: list[str], ogg: Path, known: dict | None) -> dict:
    key = hashlib.sha1(json.dumps([VERSION, VOICE, sentences]).encode()).hexdigest()[:12]
    if known and known.get("hash") == key and ogg.exists():
        return known
    speed = 1.0
    for _ in range(4):
        audio, cues, spans, speech = speak(sentences, speed)
        if SPEECH_MIN <= speech <= SPEECH_MAX:
            break
        speed = max(SPEED_MIN, min(SPEED_MAX, round(speed * speech / SPEECH_TARGET, 3)))
    else:
        raise SystemExit(f"{ogg}: the narration lasts {speech:.1f} s even at pace {speed}; shorten or lengthen `say`.")
    ogg.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(ogg), audio, RATE, format="OGG", subtype="VORBIS")
    return dict(hash=key, speed=speed, speech=speech, seconds=round(speech + TAIL, 2), cues=cues, spans=spans)


PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<link rel="stylesheet" href="../deck.css">
</head>
<body>
<script>window.DECK = {deck};</script>
<script src="../deck.js"></script>
</body>
</html>
"""


def build_deck(sid: str, sector: dict, n: int, phases: dict, known: dict | None) -> dict:
    ph = dict(phases[n])
    content = dict(sector[n])
    say = content.pop("say")
    if len(say) != 3:
        raise SystemExit(f"{sid} phase {n}: `say` needs exactly three sentences (one per slide), has {len(say)}.")
    if content.get("title"):
        ph["title"] = content.pop("title")
    ogg = OUT / sid / f"phase-{n}.ogg"
    timing = narrate(say, ogg, known)
    nxt = None
    if n < 6:
        nt = sector.get(n + 1, {}).get("title") or phases[n + 1]["title"]
        nxt = dict(n=n + 1, title=nt)
    deck = dict(
        sector=dict(id=sid, name=sector["name"]),
        phase=dict(n=n, **ph),
        next=nxt,
        content=content,
        say=say,
        audio=f"phase-{n}.ogg?v={timing['hash'][:8]}",
        timing=dict(duration=timing["seconds"], speech=timing["speech"], cues=timing["cues"], spans=timing["spans"]),
    )
    title = f"Phase {n} · {ph['title']} — {sector['name']}"
    page = PAGE.format(title=html.escape(title), deck=json.dumps(deck, ensure_ascii=False).replace("</", "<\\/"))
    (OUT / sid / f"phase-{n}.html").write_text(page, encoding="utf-8")
    print(f"  {sid:14s} phase {n}: {timing['seconds']:5.2f} s  (speech {timing['speech']:.2f} s, pace {timing['speed']})")
    return timing


def gallery(src: dict, done: dict) -> None:
    rows = []
    every = dict(src["sectors"])
    if src.get("common"):
        every = {COMMON: src["common"], **every}  # the common decks first
    for sid, sector in every.items():
        cells = "".join(
            f'<a href="{sid}/phase-{n}.html"><b>Phase {n}</b><span>{html.escape(sector[n].get("title") or src["phases"][n]["title"])}</span>'
            f'<i>{done.get(sid, {}).get(str(n), {}).get("seconds", "?")} s</i></a>'
            for n in range(0, 7)
        )
        rows.append(f'<section><h2>{html.escape(sector["name"])}</h2><div class="g">{cells}</div></section>')
    (OUT / "index.html").write_text(
        """<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Phase decks · Nebula KnowLab</title>
<style>@font-face{font-family:"Nebula Sans";src:url(nebula-sans.woff2) format("woff2");font-weight:300 800}
body{margin:0;padding:40px 56px;background:#f7f5f3;color:#3f1932;font-family:"Nebula Sans","Segoe UI",sans-serif}
h1{font-weight:300;color:#335a64;font-size:40px;margin:0 0 6px}p{color:#686779;margin:0 0 30px}
h2{font-size:15px;letter-spacing:.14em;text-transform:uppercase;color:#335a64;margin:26px 0 10px}
.g{display:grid;grid-template-columns:repeat(7,1fr);gap:10px}
a{display:flex;flex-direction:column;gap:4px;padding:14px 16px;background:#fff;border:1px solid rgba(201,193,190,.55);border-radius:10px;text-decoration:none;color:#3f1932}
a:hover{border-color:#335a64}a b{font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#a63826}a span{font-size:15px}a i{font-style:normal;font-size:12px;color:#a9a2ac}
</style></head><body><h1>Phase decks</h1><p>One narrated deck per sector and phase (Kokoro af_heart). On the display PCs the
visitor's sector deck plays when the robot has brought that phase's monitor down.</p>"""
        + "".join(rows) + "</body></html>",
        encoding="utf-8",
    )


def main(argv: list[str]) -> int:
    src = yaml.safe_load(SOURCE.read_text(encoding="utf-8"))
    phases = {int(k): v for k, v in src["phases"].items()}
    def keyed(s: dict) -> dict:
        return {(int(k) if str(k).isdigit() else k): v for k, v in s.items()}

    sectors = {sid: keyed(s) for sid, s in src["sectors"].items()}
    common = keyed(src["common"]) if src.get("common") else None
    src = dict(phases=phases, sectors=sectors, common=common)
    only_sector = argv[0] if argv else None
    only_phase = int(argv[1]) if len(argv) > 1 else None
    if only_sector and only_sector not in sectors and not (common and only_sector == COMMON):
        raise SystemExit(f"unknown sector {only_sector}; one of {', '.join(list(sectors) + ([COMMON] if common else []))}")
    old = json.loads(SECONDS.read_text(encoding="utf-8")).get("decks", {}) if SECONDS.exists() else {}
    done: dict = {sid: dict(v) for sid, v in old.items() if sid in sectors}
    print(f"Phase decks, voice {VOICE}:")
    common_timing: dict = {}
    if common:
        # not a visitor's sector: the common decks stay out of the show's lists; the cabin loop reads decks.json
        old_c = json.loads(COMMON_INDEX.read_text(encoding="utf-8")).get("timing", {}) if COMMON_INDEX.exists() else {}
        common_timing = {k: v for k, v in old_c.items() if k in {str(n) for n in range(7)}}
        for n in range(0, 7):
            if (only_sector and only_sector != COMMON) or (only_phase is not None and n != only_phase):
                continue
            if n not in common:
                raise SystemExit(f"{COMMON}: phase {n} is missing")
            common_timing[str(n)] = build_deck(COMMON, common, n, phases, old_c.get(str(n)))
        if common_timing:
            COMMON_INDEX.parent.mkdir(parents=True, exist_ok=True)
            COMMON_INDEX.write_text(json.dumps(dict(
                voice=VOICE, name=common["name"],
                phases={k: dict(title=common[int(k)].get("title") or phases[int(k)]["title"], accent=phases[int(k)]["accent"],
                                seconds=v["seconds"]) for k, v in sorted(common_timing.items(), key=lambda kv: int(kv[0]))},
                timing=common_timing), indent=1), encoding="utf-8")
    for sid, sector in sectors.items():
        for n in range(0, 7):
            if (only_sector and sid != only_sector) or (only_phase is not None and n != only_phase):
                continue
            if n not in sector:
                raise SystemExit(f"{sid}: phase {n} is missing")
            done.setdefault(sid, {})[str(n)] = build_deck(sid, sector, n, phases, old.get(sid, {}).get(str(n)))
    SECONDS.write_text(json.dumps(dict(voice=VOICE, decks=done), indent=1), encoding="utf-8")
    FRONT_INDEX.write_text(
        json.dumps({sid: {n: v["seconds"] for n, v in d.items()} for sid, d in done.items()}, indent=1), encoding="utf-8")
    gallery(src, {**done, COMMON: common_timing} if common_timing else done)
    total = sum(len(d) for d in done.values())
    print(f"{total} sector decks and {len(common_timing)} common decks ready in {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
