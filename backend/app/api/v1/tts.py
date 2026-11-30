"""Kokoro TTS endpoints for high-fidelity speech narration."""
import os
import re
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, HTTPException, Query, Request, status
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from app.core.logging import get_logger
from app.services.kokoro_tts_service import kokoro_tts_service

logger = get_logger("api.v1.tts")

router = APIRouter(prefix="/tts", tags=["TTS Narration"])


class TTSSynthesizeRequest(BaseModel):
    text: str = Field(..., description="Text to synthesize to speech")
    voice: Optional[str] = Field(default="af_sarah", description="Kokoro voice ID (default: af_sarah)")
    speed: Optional[float] = Field(default=None, ge=0.5, le=2.0, description="Speech rate (default: the exhibition narration pace)")
    session_id: Optional[str] = Field(default=None, description="Optional visitor session ID for concurrency isolation")


class TTSBatchSynthesizeRequest(BaseModel):
    sentences: List[str] = Field(..., description="List of sentences to synthesize in order")
    voice: Optional[str] = Field(default="af_sarah", description="Kokoro voice ID (default: af_sarah)")
    speed: Optional[float] = Field(default=None, ge=0.5, le=2.0, description="Speech rate (default: the exhibition narration pace)")
    session_id: Optional[str] = Field(default=None, description="Optional visitor session ID for concurrency isolation")


@router.get("/status", summary="Get Kokoro TTS service health and capabilities")
def get_tts_status() -> Dict[str, Any]:
    """Report Kokoro ONNX model readiness, default voice af_sarah, and speed."""
    return kokoro_tts_service.get_status()


@router.post("/synthesize", summary="Synthesize speech audio for a text string")
def synthesize_speech(req: TTSSynthesizeRequest) -> Dict[str, Any]:
    """Synthesize text using Kokoro ONNX af_sarah voice at the exhibition pace with caching."""
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty")

    try:
        res = kokoro_tts_service.synthesize(
            text=req.text,
            voice=req.voice,
            speed=req.speed,
            session_id=req.session_id,
        )
        return res
    except Exception as exc:
        logger.error("Synthesis endpoint failure: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Speech synthesis error: {exc}",
        ) from exc


@router.post("/batch-synthesize", summary="Synthesize speech audio for a sequence of sentences")
def batch_synthesize_speech(req: TTSBatchSynthesizeRequest) -> Dict[str, Any]:
    """Synthesize multiple sentences sequentially for a cinematic scene."""
    if not req.sentences:
        raise HTTPException(status_code=400, detail="Sentences list cannot be empty")

    try:
        items = kokoro_tts_service.synthesize_batch(
            sentences=req.sentences,
            voice=req.voice,
            speed=req.speed,
            session_id=req.session_id,
        )
        total_duration = round(sum(i.get("duration", 0) for i in items), 2)
        return {
            "success": True,
            "count": len(items),
            "total_duration": total_duration,
            "voice": req.voice or kokoro_tts_service.default_voice,
            "speed": req.speed or kokoro_tts_service.default_speed,
            "session_id": req.session_id,
            "items": items,
        }
    except Exception as exc:
        logger.error("Batch synthesis failure: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Batch speech synthesis error: {exc}",
        ) from exc


@router.get("/audio/{filename}", summary="Stream cached WAV audio file")
@router.head("/audio/{filename}", summary="Head check for cached WAV audio file")
def get_audio_file(filename: str, request: Request):
    """Serve cached audio WAV file with byte-range support and robust browser cache headers."""
    if ".." in filename or "/" in filename or "\\" in filename:
        raise HTTPException(status_code=400, detail="Invalid audio filename")

    if not filename.endswith(".wav"):
        raise HTTPException(status_code=400, detail="Audio file must be .wav format")

    file_path = os.path.join(kokoro_tts_service.cache_dir, filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Audio file not found or expired")

    file_size = os.path.getsize(file_path)
    range_header = request.headers.get("range")

    # If HEAD request, return 200 with metadata
    if request.method == "HEAD":
        from fastapi import Response
        return Response(
            status_code=200,
            media_type="audio/wav",
            headers={
                "Cache-Control": "public, max-age=86400, no-transform",
                "Accept-Ranges": "bytes",
                "Content-Length": str(file_size),
            },
        )

    # Standard full response if no range header
    if not range_header:
        return FileResponse(
            path=file_path,
            media_type="audio/wav",
            headers={
                "Cache-Control": "public, max-age=86400, no-transform",
                "Accept-Ranges": "bytes",
                "Content-Length": str(file_size),
            },
        )

    # HTTP 206 Partial Content range parsing (e.g. bytes=0- or bytes=0-1024)
    try:
        range_match = re.match(r"bytes=(\d+)-(\d*)", range_header)
        if not range_match:
            return FileResponse(
                path=file_path,
                media_type="audio/wav",
                headers={
                    "Cache-Control": "public, max-age=86400, no-transform",
                    "Accept-Ranges": "bytes",
                    "Content-Length": str(file_size),
                },
            )

        start = int(range_match.group(1))
        end_str = range_match.group(2)
        end = int(end_str) if end_str else file_size - 1

        if start >= file_size or end >= file_size or start > end:
            raise HTTPException(
                status_code=416,
                detail="Requested Range Not Satisfiable",
                headers={"Content-Range": f"bytes */{file_size}"},
            )

        chunk_size = (end - start) + 1

        def iter_file():
            with open(file_path, "rb") as f:
                f.seek(start)
                remaining = chunk_size
                while remaining > 0:
                    read_bytes = min(remaining, 64 * 1024)
                    data = f.read(read_bytes)
                    if not data:
                        break
                    remaining -= len(data)
                    yield data

        return StreamingResponse(
            iter_file(),
            status_code=206,
            media_type="audio/wav",
            headers={
                "Content-Range": f"bytes {start}-{end}/{file_size}",
                "Accept-Ranges": "bytes",
                "Content-Length": str(chunk_size),
                "Cache-Control": "public, max-age=86400, no-transform",
            },
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Range request processing failed for %s: %s", filename, exc)
        return FileResponse(
            path=file_path,
            media_type="audio/wav",
            headers={
                "Cache-Control": "public, max-age=86400, no-transform",
                "Accept-Ranges": "bytes",
                "Content-Length": str(file_size),
            },
        )
