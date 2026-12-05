"""Kokoro TTS Service for Nebula Intelligence Evolution.

Provides high-quality, natural American English female narration (af_sarah)
at a slightly brisk, professional pace (DEFAULT_SPEED) using local Kokoro ONNX inference.
Includes persistent audio caching, batch synthesis, and session isolation.
"""
import hashlib
import json
import os
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import soundfile as sf
from app.core.config import settings
from app.core.logging import get_logger
from app.services import narration_timing

_SYNTH_LOCK = threading.Lock()

# Narration pace for the whole exhibition (1.0 = the voice's own pace).
DEFAULT_SPEED = 1.15

logger = get_logger("services.kokoro_tts")


class KokoroTTSService:
    """Singleton service wrapping Kokoro ONNX model with caching and fast inference."""

    def __init__(self) -> None:
        self.model_dir = os.path.join(settings.STORAGE_SOURCE_DOCUMENTS_DIR.parent, "models", "kokoro")
        self.model_path = os.path.join(self.model_dir, "kokoro-v1.0.onnx")
        # the same model with its duration predictor exposed (scripts/build_timed_kokoro.py): exact speech timings
        self.timed_model_path = os.path.join(self.model_dir, "kokoro-v1.0-timed.onnx")
        self.voices_path = os.path.join(self.model_dir, "voices-v1.0.bin")
        self.cache_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "tts_cache")
        os.makedirs(self.cache_dir, exist_ok=True)

        self._kokoro_instance = None
        self._is_initialized = False
        self._init_error: Optional[str] = None
        self.default_voice = "af_sarah"
        self.default_speed = DEFAULT_SPEED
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
            model = self.timed_model_path if os.path.exists(self.timed_model_path) else self.model_path
            logger.info("Initializing Kokoro ONNX pipeline from %s", model)
            t0 = time.time()
            from kokoro_onnx import Kokoro

            try:
                self._kokoro_instance = Kokoro(model, self.voices_path)
            except Exception as exc:  # noqa: BLE001 - a damaged timed copy must not silence the exhibition
                if model == self.model_path:
                    raise
                logger.warning("timed Kokoro model failed (%s); using the original model", exc)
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
            # one synthesis at a time: film narration is generated in the background while live speech may be requested
            with _SYNTH_LOCK:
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

    # ---------------------------------------------------------------- sentence-level reuse (final round)
    # The narrator's own pause between sentences in a whole-line recording: 0.20 s from the end of one sentence's last
    # word to the start of the next one's first word (measured on af_sarah at 1.15x, 2026-12-05). Joined sentences keep
    # exactly that pause, so a line built from sentences sounds as if recorded in one take.
    SENTENCE_GAP = 0.20

    @staticmethod
    def _sentence_groups(tokens: List[Tuple[str, str]]) -> List[List[Tuple[str, str]]]:
        groups: List[List[Tuple[str, str]]] = [[]]
        for i, tok in enumerate(tokens):
            groups[-1].append(tok)
            nxt = tokens[i + 1][0] if i + 1 < len(tokens) else None
            if nxt is not None and narration_timing.ends_sentence(tok[0], nxt):
                groups.append([])
        return [g for g in groups if g]

    def _sentence_part(self, group: List[Tuple[str, str]], voice_id: str, speed: float) -> Tuple[Any, int, List[Dict[str, Any]], bool]:
        """One sentence, recorded once per voice and pace (cached in tts_cache/sentences). Returns (samples, rate,
        aligned words, reused)."""
        k = self._kokoro_instance
        spoken = " ".join(s for _, s in group)
        display = " ".join(d for d, _ in group)
        sdir = os.path.join(self.cache_dir, "sentences")
        os.makedirs(sdir, exist_ok=True)
        key = self._compute_cache_key(f"timed-sentence-v1|{spoken}|{display}", voice_id, speed)
        wav, side = os.path.join(sdir, f"{key}.wav"), os.path.join(sdir, f"{key}.json")
        if os.path.exists(wav) and os.path.getsize(wav) > 500 and os.path.exists(side):
            try:
                a, rate = sf.read(wav, dtype="float32")
                with open(side, encoding="utf-8") as fh:
                    words = json.load(fh)["words"]
                if words:
                    return a, int(rate), words, True
            except Exception as exc:  # noqa: BLE001 - recorded again below
                logger.warning("unreadable cached sentence %s, recording it again: %s", key, exc)
        with _SYNTH_LOCK:
            a, rate, spans = k.create_timed(spoken, voice=voice_id, speed=speed, lang=self.default_lang)
        words = narration_timing.align(group, narration_timing.phoneme_words(spans),
                                       lambda s: k.tokenizer.phonemize(s, self.default_lang))
        a = np.asarray(a, dtype=np.float32)
        if len(a) / float(rate) < 0.2 or not words:
            raise RuntimeError(f"sentence recording is empty: {display!r}")
        tmp = wav + ".tmp.wav"
        sf.write(tmp, a, rate)
        os.replace(tmp, wav)
        with open(side, "w", encoding="utf-8") as fh:
            json.dump(dict(text=display, spoken=spoken, voice=voice_id, speed=speed, words=words), fh, ensure_ascii=False)
        return a, int(rate), words, False

    def _assemble_sentences(self, groups: List[List[Tuple[str, str]]], voice_id: str, speed: float) -> Tuple[Any, int, List[Dict[str, Any]], int]:
        parts = [self._sentence_part(g, voice_id, speed) for g in groups]
        rate = parts[0][1]
        if any(p[1] != rate for p in parts):
            raise RuntimeError("sentence recordings differ in sample rate")
        out: List[Any] = []
        words: List[Dict[str, Any]] = []
        t = 0.0
        for i, (a, _, ws, _) in enumerate(parts):
            seg = a
            pad = 0.0
            if i + 1 < len(parts):
                last_e = float(ws[-1]["e"])
                nxt_lead = float(parts[i + 1][2][0]["s"])
                tail = len(a) / rate - last_e
                keep = max(0.0, min(tail, self.SENTENCE_GAP - nxt_lead))
                seg = a[: int(round((last_e + keep) * rate))].copy()
                fade = min(len(seg), int(0.006 * rate))  # no click where the sentence's own tail is cut
                if fade:
                    seg[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)
                pad = max(0.0, self.SENTENCE_GAP - nxt_lead - keep)
            words += [dict(w, s=round(float(w["s"]) + t, 3), e=round(float(w["e"]) + t, 3)) for w in ws]
            out.append(seg)
            t += len(seg) / rate
            if pad > 0:
                out.append(np.zeros(int(round(pad * rate)), dtype=np.float32))
                t += pad
        return np.concatenate(out), rate, words, sum(1 for p in parts if p[3])

    def synthesize_timed(
        self,
        tokens: List[Tuple[str, str]],
        voice: Optional[str] = None,
        speed: Optional[float] = None,
        session_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Narration WAV plus when every word of it is spoken. `tokens` are (display, spoken) pairs.

        With the timed model the times come from Kokoro's duration predictor. Without it each sentence is synthesised
        on its own and joined, so phrase times are still exact, and no word times are claimed.
        """
        if not self._ensure_initialized():
            raise RuntimeError(self._init_error or "Kokoro TTS engine is unavailable")
        voice_id = (voice or self.default_voice).strip()
        speech_speed = float(speed or self.default_speed)
        tokens = [(d, self._clean_text(s)) for d, s in tokens]
        tokens = [t for t in tokens if t[1]]
        if not tokens:
            raise ValueError("Input text cannot be empty")
        spoken = " ".join(s for _, s in tokens)
        display = " ".join(d for d, _ in tokens)
        timed = bool(getattr(self._kokoro_instance, "has_timings", False))
        key = self._compute_cache_key(f"timed-v2|{timed}|{spoken}|{display}", voice_id, speech_speed)
        wav = os.path.join(self.cache_dir, f"{key}.wav")
        side = os.path.join(self.cache_dir, f"{key}.json")
        if os.path.exists(wav) and os.path.getsize(wav) > 500 and os.path.exists(side):
            try:
                with open(side, encoding="utf-8") as fh:
                    meta = json.load(fh)
                return dict(meta, audio_id=key, audio_url=f"/api/v1/tts/audio/{key}.wav", cached=True, session_id=session_id)
            except Exception as exc:  # noqa: BLE001
                logger.warning("unreadable narration timing %s, regenerating: %s", side, exc)

        t0 = time.time()
        k = self._kokoro_instance
        reused = 0
        if timed:
            groups = self._sentence_groups(tokens)
            if len(groups) > 1:
                # Final round (hybrid narration): a line is built from its sentences, each recorded once and cached on
                # its own, so the sentences every company shares ("Let's explore how technology can help your business
                # move forward.") are never recorded again and only the sentence with the company's own details is new
                samples, rate, words, reused = self._assemble_sentences(groups, voice_id, speech_speed)
            else:
                with _SYNTH_LOCK:
                    samples, rate, spans = k.create_timed(spoken, voice=voice_id, speed=speech_speed, lang=self.default_lang)
                words = narration_timing.align(
                    tokens, narration_timing.phoneme_words(spans), lambda s: k.tokenizer.phonemize(s, self.default_lang)
                )
            phr = narration_timing.phrases(words)
        else:
            parts: List[Any] = []
            phr, at, rate = [], 0.0, 24000
            group: List[Tuple[str, str]] = []
            for i, tok in enumerate(tokens):
                group.append(tok)
                nxt = tokens[i + 1][0] if i + 1 < len(tokens) else None
                if nxt is None or narration_timing.ends_sentence(tok[0], nxt):
                    with _SYNTH_LOCK:
                        a, rate = k.create(" ".join(s for _, s in group), voice=voice_id, speed=speech_speed, lang=self.default_lang)
                    dur = len(a) / rate
                    phr.append(dict(text=" ".join(d for d, _ in group), start=round(at, 3), end=round(at + dur, 3),
                                    sentence=len(phr), exact=False, words=[]))
                    parts += [a, np.zeros(int(0.25 * rate), dtype=np.float32)]
                    at += dur + 0.25
                    group = []
            samples = np.concatenate(parts[:-1])
        sf.write(wav, samples, rate)
        meta = dict(text=display, spoken=spoken, voice=voice_id, speed=speech_speed, sample_rate=int(rate),
                    duration=round(len(samples) / float(rate), 3),
                    timing_source="kokoro_durations" if timed else "sentences", phrases=phr)
        with open(side, "w", encoding="utf-8") as fh:
            json.dump(meta, fh, ensure_ascii=False)
        logger.info("Timed narration %.1fs in %.2fs (%d phrases, %s%s)", meta["duration"], time.time() - t0, len(phr),
                    meta["timing_source"], f", {reused} shared sentence(s) reused" if reused else "")
        return dict(meta, audio_id=key, audio_url=f"/api/v1/tts/audio/{key}.wav", cached=False, session_id=session_id)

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
