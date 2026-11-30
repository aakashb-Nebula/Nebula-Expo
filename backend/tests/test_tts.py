"""Tests for Kokoro TTS Service and API Endpoints."""
import os
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.kokoro_tts_service import kokoro_tts_service

client = TestClient(app)


def test_kokoro_service_status():
    """Verify Kokoro TTS service status reports af_sarah and the exhibition pace (slightly brisk, not rushed)."""
    status = kokoro_tts_service.get_status()
    assert status["engine"] == "kokoro"
    assert status["runtime"] == "onnx"
    assert status["default_voice"] == "af_sarah"
    assert 1.08 < status["default_speed"] <= 1.2
    assert status["sarah_ready"] is True
    assert status["available"] is True


def test_kokoro_synthesize_and_cache():
    """Verify speech synthesis creates valid audio and utilizes cache for subsequent requests."""
    test_phrase = "Nebula verified enterprise transformation."
    res1 = kokoro_tts_service.synthesize(test_phrase, voice="af_sarah", speed=1.08)

    assert "audio_id" in res1
    assert "audio_url" in res1
    assert res1["voice"] == "af_sarah"
    assert res1["speed"] == 1.08
    assert res1["duration"] > 0
    assert res1["sample_rate"] == 24000

    # Verify cached on second call
    res2 = kokoro_tts_service.synthesize(test_phrase, voice="af_sarah", speed=1.08)
    assert res2["cached"] is True
    assert res2["audio_id"] == res1["audio_id"]


def test_kokoro_batch_synthesize():
    """Verify multi-sentence synthesis generates ordered items with durations."""
    sentences = [
        "Welcome to Nebula KnowLab.",
        "We explore intelligent systems for your enterprise.",
    ]
    items = kokoro_tts_service.synthesize_batch(sentences, voice="af_sarah", speed=1.08)
    assert len(items) == 2
    assert items[0]["index"] == 0
    assert items[1]["index"] == 1
    assert items[0]["duration"] > 0
    assert items[1]["duration"] > 0


def test_tts_api_endpoints():
    """Verify HTTP API routes for status, synthesize, and audio streaming."""
    # 1. GET /api/v1/tts/status
    resp = client.get("/api/v1/tts/status")
    assert resp.status_code == 200
    data = resp.json()
    assert data["available"] is True
    assert data["default_voice"] == "af_sarah"

    # 2. POST /api/v1/tts/synthesize
    synth_resp = client.post(
        "/api/v1/tts/synthesize",
        json={"text": "Real-time speech validation.", "voice": "af_sarah", "speed": 1.08},
    )
    assert synth_resp.status_code == 200
    synth_data = synth_resp.json()
    assert "audio_url" in synth_data
    audio_id = synth_data["audio_id"]

    # 3. GET /api/v1/tts/audio/{audio_id}.wav
    audio_resp = client.get(f"/api/v1/tts/audio/{audio_id}.wav")
    assert audio_resp.status_code == 200
    assert audio_resp.headers["content-type"] == "audio/wav"
    assert len(audio_resp.content) > 1000
