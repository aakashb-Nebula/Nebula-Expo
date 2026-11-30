"""Media served to the cinematic film: company logos from the Supabase bucket and cached film keyframes.

`presentation_generator` already emits logo URLs of the form /api/v1/storage/logo/<storage_path>; this router
serves them (same origin, so the film can read the logo's pixels to derive the brand colour).
"""
import os
import re
from typing import Dict, Tuple

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response

from app.core.config import settings
from app.core.logging import get_logger
from app.database.supabase import supabase_manager

logger = get_logger("api.media")
router = APIRouter(tags=["Film Media"])

LOGO_BUCKET = "company-logos"
LOGO_CACHE_DIR = os.path.join(settings.STORAGE_PROCESSED_DIR, "logo_cache")
_SAFE_PATH = re.compile(r"^[A-Za-z0-9._\-/]{3,200}$")
_MEM: Dict[str, Tuple[bytes, str]] = {}
_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml"}


@router.get("/storage/logo/{path:path}", summary="Company logo from the logo bucket (cached)")
async def company_logo(path: str):
    if not _SAFE_PATH.match(path) or ".." in path:
        raise HTTPException(status_code=400, detail="invalid logo path")
    media = _TYPES.get(os.path.splitext(path)[1].lower(), "image/png")
    if path in _MEM:
        data, media = _MEM[path]
        return Response(content=data, media_type=media, headers={"Cache-Control": "public, max-age=86400"})
    disk = os.path.join(LOGO_CACHE_DIR, path.replace("/", "__"))
    if os.path.exists(disk):
        with open(disk, "rb") as fh:
            data = fh.read()
    else:
        try:
            data = supabase_manager.get_client().storage.from_(LOGO_BUCKET).download(path)
        except Exception as exc:  # noqa: BLE001
            logger.warning("logo download failed for %s: %s", path, exc)
            raise HTTPException(status_code=404, detail="logo not found")
        os.makedirs(LOGO_CACHE_DIR, exist_ok=True)
        with open(disk, "wb") as fh:
            fh.write(data)
    if len(_MEM) < 400:
        _MEM[path] = (data, media)
    return Response(content=data, media_type=media, headers={"Cache-Control": "public, max-age=86400"})


@router.get("/visitor/film-asset/{path:path}", summary="Cached generated film keyframe")
async def film_asset(path: str):
    from app.services.presentation_director.assets import asset_file

    try:
        return FileResponse(asset_file(path), media_type="image/png")
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="asset not found")
