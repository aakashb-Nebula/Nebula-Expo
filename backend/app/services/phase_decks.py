"""Phase decks: a narrated 15-20 s slide deck per sector and phase (frontend/public/phase-decks, built by
scripts/build_phase_decks.py). A visitor whose sector has decks sees them on PC1-PC6 instead of the film's phase
scenes, so each of those phases lasts exactly as long as its deck (the robot raises the monitor when the deck ends).

Sector-deck mode (the default; SECTOR_DECKS=0 turns it off: start/Nebula.bat start -Film): Phase 0 is the sector's
deck too. The laptop and TV 1 play it in place of the film's Welcome + Phase 0, so all seven phases are the sector's
generic decks and the visitor screens speak of the industry, not of a film made for the organisation."""
from __future__ import annotations

import json
import os
from typing import Dict, List, Optional

from app.core.logging import get_logger

logger = get_logger("services.phase_decks")

_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), "content", "phase_deck_seconds.json")
_cache: Dict[str, object] = {"mtime": None, "decks": {}}


def _decks() -> Dict[str, Dict[str, dict]]:
    try:
        mtime = os.path.getmtime(_PATH)
    except OSError:
        return {}
    if _cache["mtime"] != mtime:
        try:
            with open(_PATH, encoding="utf-8") as fh:
                _cache["decks"] = json.load(fh).get("decks") or {}
        except Exception as exc:  # noqa: BLE001 - a broken file must not stop the show: the films play instead
            logger.warning("phase decks unreadable (%s); the films' phase lengths are used", exc)
            _cache["decks"] = {}
        _cache["mtime"] = mtime
    return _cache["decks"]  # type: ignore[return-value]


def seconds(sector_id: Optional[str]) -> Optional[Dict[int, float]]:
    """Phase -> deck length for this sector, or None when the sector has no complete set of decks (Phases 1-6)."""
    d = _decks().get(sector_id or "")
    if not d:
        return None
    try:
        out = {k: float(d[str(k)]["seconds"]) for k in range(1, 7)}
    except (KeyError, TypeError, ValueError):
        return None
    return out if all(3.0 <= v <= 300.0 for v in out.values()) else None


def sector_mode() -> bool:
    """Every phase, Phase 0 included, plays the visitor's sector deck (the default; SECTOR_DECKS=0: the film's intro)."""
    return os.environ.get("SECTOR_DECKS", "1").strip().lower() not in ("0", "false", "no", "off")


def intro_seconds(sector_id: Optional[str]) -> Optional[float]:
    """The length of this sector's Phase 0 deck, or None when it has none."""
    try:
        v = float(_decks().get(sector_id or "", {})["0"]["seconds"])
    except (KeyError, TypeError, ValueError):
        return None
    return v if 3.0 <= v <= 300.0 else None


def slots(cues: List[float], duration: float, slide_seconds: float) -> List[float]:
    """How long each slide stays on screen when every slide is held for `slide_seconds`: a slide whose own narration is
    longer keeps its full narration (nothing is ever cut). The same rule as the deck player (phase-decks/deck.js)."""
    out = []
    for i, c in enumerate(cues):
        end = cues[i + 1] if i + 1 < len(cues) else duration
        out.append(max(float(slide_seconds), float(end) - float(c)))
    return out


def stretched(sector_id: Optional[str], phase: int, slide_seconds: float) -> Optional[float]:
    """The length of this sector's Phase `phase` deck with every slide held for `slide_seconds`, or None when the
    sector has no such deck (the phase then keeps its usual length)."""
    try:
        d = _decks().get(sector_id or "", {})[str(phase)]
        cues = [float(c) for c in d["cues"]]
        duration = float(d["seconds"])
    except (KeyError, TypeError, ValueError):
        return None
    if not cues or not 3.0 <= duration <= 300.0:
        return None
    return round(sum(slots(cues, duration, slide_seconds)), 3)


def apply(durations: List[float], sector_id: Optional[str]) -> List[float]:
    """The visitor's seven stage lengths with Phases 1-6 set to its sector's decks (unchanged when it has none), and in
    sector-deck mode the laptop's Phase 0 set to its sector's Phase 0 deck."""
    if len(durations) != 7:
        return durations
    out = list(durations)
    s = seconds(sector_id)
    if s:
        out[1:] = [s[k] for k in range(1, 7)]
    intro = intro_seconds(sector_id) if sector_mode() else None
    if intro:
        out[0] = intro
    return out
