"""Kokoro TTS Service for Nebula Intelligence Evolution.

Provides high-quality, natural American English female narration (af_sarah)
at speed 1.08 using local Kokoro ONNX inference.
Includes persistent audio caching, batch synthesis, and session isolation.
"""
import hashlib
import os
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import soundfile as sf
from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("services.kokoro_tts")


class KokoroTTSService:
    """Singleton service wrapping Kokoro ONNX model with caching and fast inference."""

    def __init__(self) -> None:
        self.model_dir = os.path.join(settings.STORAGE_SOURCE_DOCUMENTS_DIR.parent, "models", "kokoro")
        self.model_path = os.path.join(self.model_dir, "kokoro-v1.0.onnx")
        self.voices_path = os.path.join(self.model_dir, "voices-v1.0.bin")
        self.cache_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "tts_cache")
        os.makedirs(self.cache_dir, exist_ok=True)

        self._kokoro_instance = None
        self._is_initialized = False
        self._init_error: Optional[str] = None
        self.default_voice = "af_sarah"
        self.default_speed = 1.08
        self.default_lang = "en-us"

    def _ensure_initialized(self) -> bool:
        """Lazily initialize the Kokoro ONNX pipeline if model files exist."""
        if self._is_initialized and self._kokoro_instance is not None:
            return True

        if not os.path.exists(self.model_path) or not os.path.exists(self.voices_path):
            self._init_error = f"Kokoro model files missing at {self.model_dir}"
            logger.warning(self._init_error)
            return False

        try:
            logger.info("Initializing Kokoro ONNX pipeline from %s", self.model_path)
            t0 = time.time()
            from kokoro_onnx import Kokoro

            self._kokoro_instance = Kokoro(self.model_path, self.voices_path)
            self._is_initialized = True
            self._init_error = None
            logger.info("Kokoro ONNX initialized successfully in %.2fs", time.time() - t0)
            return True
        except Exception as exc:
            self._init_error = f"Failed to initialize Kokoro ONNX: {exc}"
            logger.error(self._init_error, exc_info=True)
            self._kokoro_instance = None
            self._is_initialized = False
            return False

    def is_available(self) -> bool:
        """Check if Kokoro TTS is ready for inference."""
        return self._ensure_initialized()

    def get_status(self) -> Dict[str, Any]:
        """Return engine status, loaded model, available voices, and defaults."""
        available = self._ensure_initialized()
        voices = []
        if available and self._kokoro_instance is not None:
            try:
                voices = self._kokoro_instance.get_voices()
            except Exception:
                voices = ["af_sarah"]

        return {
            "engine": "kokoro",
            "runtime": "onnx",
            "available": available,
            "error": self._init_error,
            "model_path": self.model_path,
            "default_voice": self.default_voice,
            "default_speed": self.default_speed,
            "default_lang": self.default_lang,
            "voice_count": len(voices),
            "sarah_ready": "af_sarah" in voices if voices else available,
            "cache_dir": self.cache_dir,
        }

    def _clean_text(self, text: str) -> str:
        """Strip footnotes, markdown links, symbols and excess whitespace."""
        import re

        clean = text
        clean = re.sub(r"\[\^.*?\]", "", clean)
        clean = re.sub(r"\[(.*?)\]\(.*?\)", r"\1", clean)
        clean = re.sub(r"[*_#`~>]", "", clean)
        clean = re.sub(r"[•–—]", " - ", clean)
        clean = re.sub(r"SEC-\d+-[A-Z-]+", "", clean)
        clean = re.sub(r"\s+", " ", clean)
        return clean.strip()

    def split_sentences(self, text: str) -> List[str]:
        """Split a long paragraph into discrete, natural conversational sentences."""
        import re

        cleaned = self._clean_text(text)
        if not cleaned:
            return []

        raw_matches = re.findall(r"[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$", cleaned)
        sentences = [m.strip() for m in raw_matches if m.strip()]
        return sentences if sentences else [cleaned]

    def _compute_cache_key(self, text: str, voice: str, speed: float) -> str:
        """Compute SHA-256 fingerprint for deterministic audio caching."""
        normalized = f"{voice}:{speed:.2f}:{text.strip()}"
        return hashlib.sha256(normalized.encode("utf-8")).hexdigest()

    def synthesize(
        self,
        text: str,
        voice: Optional[str] = None,
        speed: Optional[float] = None,
        session_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Synthesize text to speech audio WAV.
        Returns audio metadata and relative URL for playback.
        """
        if not self._ensure_initialized():
            raise RuntimeError(self._init_error or "Kokoro TTS engine is unavailable")

        voice_id = (voice or self.default_voice).strip()
        speech_speed = float(speed or self.default_speed)
        clean = self._clean_text(text)

        if not clean:
            raise ValueError("Input text cannot be empty")

        cache_key = self._compute_cache_key(clean, voice_id, speech_speed)
        cache_filename = f"{cache_key}.wav"
        cache_filepath = os.path.join(self.cache_dir, cache_filename)

        # Check existing disk cache
        if os.path.exists(cache_filepath) and os.path.getsize(cache_filepath) > 500:
            try:
                info = sf.info(cache_filepath)
                duration = round(info.duration, 2)
                return {
                    "audio_id": cache_key,
                    "audio_url": f"/api/v1/tts/audio/{cache_filename}",
                    "text": clean,
                    "voice": voice_id,
                    "speed": speech_speed,
                    "duration": duration,
                    "sample_rate": info.samplerate,
                    "cached": True,
                    "session_id": session_id,
                }
            except Exception as e:
                logger.warning("Corrupt cache file %s, regenerating: %s", cache_filepath, e)

        # Generate audio using Kokoro ONNX
        t0 = time.time()
        try:
            samples, sample_rate = self._kokoro_instance.create(
                clean,
                voice=voice_id,
                speed=speech_speed,
                lang=self.default_lang,
            )
            gen_duration = time.time() - t0

            # Write WAV file to persistent cache
            sf.write(cache_filepath, samples, sample_rate)
            audio_duration = round(len(samples) / float(sample_rate), 2)

            logger.info(
                "Synthesized Kokoro audio [%s, speed=%.2f] %ds audio in %.2fs (audio_id=%s)",
                voice_id,
                speech_speed,
                audio_duration,
                gen_duration,
                cache_key[:8],
            )

            return {
                "audio_id": cache_key,
                "audio_url": f"/api/v1/tts/audio/{cache_filename}",
                "text": clean,
                "voice": voice_id,
                "speed": speech_speed,
                "duration": audio_duration,
                "sample_rate": sample_rate,
                "cached": False,
                "generation_time_sec": round(gen_duration, 3),
                "session_id": session_id,
            }
        except Exception as exc:
            logger.error("Kokoro synthesis error: %s", exc, exc_info=True)
            raise RuntimeError(f"Kokoro synthesis failed: {exc}") from exc

    def synthesize_batch(
        self,
        sentences: List[str],
        voice: Optional[str] = None,
        speed: Optional[float] = None,
        session_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Batch-synthesize multiple sentences in sequential order.
        Utilizes caching so replayed scenes return instantly.
        """
        results = []
        for i, s in enumerate(sentences):
            clean = self._clean_text(s)
            if not clean:
                continue
            item = self.synthesize(clean, voice=voice, speed=speed, session_id=session_id)
            item["index"] = i
            results.append(item)
        return results


# Global singleton instance
kokoro_tts_service = KokoroTTSService()
