"""Audio routing: which physical speaker each display window plays through (Chrome's setSinkId on that window).

The admin page (/audio) picks a device for each output (Speaker A, Speaker B, TV) and which output each display uses.
Each display window applies it to every sound of its own page, so Monitor 1 and Monitor 4 play different sound at once
on different speakers, and several monitors of one output are mixed there by Windows.

A device is saved by its name and its position among devices of the same name (`n`, from 0): several HDMI monitors
often have the very same name, and Chrome gives a device a different id in every Chrome profile (each display window
runs in its own profile), so an id saved on the admin page would mean nothing in a display window. `id` is kept only
as a hint for the admin page's own profile. Saved in <show storage>/audio_routing.json.
"""
from __future__ import annotations

import copy
import json
import os
from typing import Any, Dict

OUTPUTS = ("speakerA", "speakerB", "tv")
OUTPUT_NAMES = {"speakerA": "Speaker A", "speakerB": "Speaker B", "tv": "TV"}
ROUTES = OUTPUTS + ("default",)  # default: the window's own default device (the Windows default), left alone
SCREENS = ("phase-0", "phase-1", "phase-2", "phase-3", "phase-4", "phase-5", "phase-6", "steady")
SCREEN_NAMES = {"phase-0": "TV 1 · Phase 0", "phase-1": "Monitor 1 · Phase 1", "phase-2": "Monitor 2 · Phase 2",
                "phase-3": "Monitor 3 · Phase 3", "phase-4": "Monitor 4 · Phase 4", "phase-5": "Monitor 5 · Phase 5",
                "phase-6": "Monitor 6 · Phase 6 (TV)", "steady": "Steady screen"}

DEFAULT: Dict[str, Any] = {
    "outputs": {k: {"label": "", "n": 0, "id": ""} for k in OUTPUTS},
    "screens": {"phase-1": "speakerA", "phase-2": "speakerA", "phase-3": "speakerA",
                "phase-4": "speakerB", "phase-5": "speakerB", "phase-6": "tv",
                "phase-0": "default", "steady": "default"},
    "version": 0,
}


class RoutingError(ValueError):
    pass


def default() -> Dict[str, Any]:
    return copy.deepcopy(DEFAULT)


def clean(cfg: Any, version: int = 0) -> Dict[str, Any]:
    """A checked copy of a routing setting (missing parts take the defaults); RoutingError when it is wrong."""
    if not isinstance(cfg, dict):
        raise RoutingError("The audio routing must be an object.")
    out = default()
    outs = cfg.get("outputs") or {}
    if not isinstance(outs, dict):
        raise RoutingError("outputs must be an object.")
    for k, v in outs.items():
        if k not in OUTPUTS:
            raise RoutingError(f"Unknown output {k}: one of {', '.join(OUTPUTS)}.")
        if not isinstance(v, dict):
            raise RoutingError(f"{k} must be an object.")
        label, n, did = v.get("label", ""), v.get("n", 0), v.get("id", "")
        if not isinstance(label, str) or len(label) > 300 or not isinstance(did, str) or len(did) > 300:
            raise RoutingError(f"{k}: the device name and id must be text.")
        if isinstance(n, bool) or not isinstance(n, int) or not 0 <= n <= 31:
            raise RoutingError(f"{k}: n must be 0-31.")
        out["outputs"][k] = {"label": label.strip(), "n": n, "id": did}
    scr = cfg.get("screens") or {}
    if not isinstance(scr, dict):
        raise RoutingError("screens must be an object.")
    for k, v in scr.items():
        if k not in SCREENS:
            raise RoutingError(f"Unknown display {k}.")
        if v not in ROUTES:
            raise RoutingError(f"{k}: the output must be one of {', '.join(ROUTES)}.")
        out["screens"][k] = v
    out["version"] = int(version)
    return out


def load(path: str) -> Dict[str, Any]:
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        return clean(data, int(data.get("version") or 0))
    except FileNotFoundError:
        return default()
    except Exception:  # noqa: BLE001 - a broken file never stops the show: every window keeps its default device
        return default()


def save(path: str, cfg: Dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(cfg, fh, indent=1)
    os.replace(tmp, path)
