"""Visual Asset Generation: optional generated keyframes for establishing shots, cached per company.

Default provider is "none": the film is fully procedural and needs no generated media. A free, local
provider can be enabled for richer establishing plates without any paid API:

  FILM_ASSET_PROVIDER=local_a1111   FILM_ASSET_ENDPOINT=http://127.0.0.1:7860   (Stable Diffusion WebUI API)

Generated images are cached under storage/processed/film_assets/<company_id>/<hash>.png and reused on every
later playback; nothing is regenerated unless the prompt changes. Paid/hosted providers (e.g. Muapi via
open-generative-ai) are deliberately not wired in: they need explicit approval because they cost money.
Generated plates never carry text, logos or people's faces; all facts stay in procedural layers.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
from typing import Any, Dict, List

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("services.presentation_director.assets")

ASSET_DIR = os.path.join(settings.STORAGE_PROCESSED_DIR, "film_assets")
PROVIDER = os.environ.get("FILM_ASSET_PROVIDER", "none").strip().lower()
ENDPOINT = os.environ.get("FILM_ASSET_ENDPOINT", "http://127.0.0.1:7860").rstrip("/")
NEGATIVE = "text, letters, watermark, logo, signature, faces, people close-up, lowres, blurry, oversaturated"

STYLE = ("cinematic wide establishing shot, volumetric light, shallow haze, anamorphic, muted colour grade, "
         "high dynamic range, photographic, no text")


def keyframe_prompt(world_label: str, motifs: List[str], role: str, grade: Dict[str, str]) -> str:
    shot = "wide establishing view" if role == "establishing" else "low tracking view along the process line"
    return (f"{shot} of a {world_label.lower()} environment, {', '.join(motifs[:3])}, "
            f"dark background tone {grade.get('bg')}, accent light {grade.get('primary')}, {STYLE}")


def _cache_path(company_id: str, prompt: str) -> str:
    h = hashlib.sha1(prompt.encode("utf-8")).hexdigest()[:16]
    safe = "".join(c for c in (company_id or "anon") if c.isalnum() or c in "-_")[:64]
    return os.path.join(ASSET_DIR, safe, f"{h}.png")


def _generate_local_a1111(prompt: str, out_path: str) -> bool:
    import requests  # local import: only needed when a local provider is enabled

    r = requests.post(f"{ENDPOINT}/sdapi/v1/txt2img", timeout=180, json={
        "prompt": prompt, "negative_prompt": NEGATIVE, "width": 1344, "height": 768, "steps": 24, "cfg_scale": 6,
    })
    r.raise_for_status()
    img = (r.json().get("images") or [None])[0]
    if not img:
        return False
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "wb") as fh:
        fh.write(base64.b64decode(img.split(",", 1)[-1]))
    return True


def attach_keyframes(plan: Dict[str, Any]) -> Dict[str, Any]:
    """Annotate scenes that want a keyframe with a prompt and, if cached/generated, an asset URL."""
    company_id = plan["company"]["id"]
    d = plan["direction"]
    report: Dict[str, Any] = {"provider": PROVIDER, "requested": 0, "cached": 0, "generated": 0, "failed": 0}
    for s in plan["scenes"]:
        kf = s.get("keyframe")
        if not kf:
            continue
        prompt = keyframe_prompt(d["world_label"], kf.get("motifs") or d["motifs"], kf.get("role", "establishing"), d["grade"])
        kf["prompt"] = prompt
        path = _cache_path(company_id, prompt)
        report["requested"] += 1
        if os.path.exists(path):
            report["cached"] += 1
        elif PROVIDER == "local_a1111":
            try:
                if _generate_local_a1111(prompt, path):
                    report["generated"] += 1
            except Exception as exc:  # noqa: BLE001 - procedural rendering is the fallback
                report["failed"] += 1
                logger.warning("keyframe generation failed (%s): %s", PROVIDER, exc)
        if os.path.exists(path):
            rel = os.path.relpath(path, ASSET_DIR).replace(os.sep, "/")
            kf["url"] = f"/api/v1/visitor/film-asset/{rel}"
    return report


def asset_file(rel_path: str) -> str:
    """Resolve a cached asset path safely (no traversal outside ASSET_DIR)."""
    full = os.path.realpath(os.path.join(ASSET_DIR, rel_path))
    if not full.startswith(os.path.realpath(ASSET_DIR) + os.sep) or not full.endswith(".png"):
        raise FileNotFoundError(rel_path)
    return full


def manifest(company_id: str) -> List[str]:
    folder = os.path.dirname(_cache_path(company_id, "x"))
    return sorted(os.listdir(folder)) if os.path.isdir(folder) else []


__all__ = ["attach_keyframes", "asset_file", "manifest", "keyframe_prompt", "json"]
