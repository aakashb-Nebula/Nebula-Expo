"""Tests for HTTP byte-range audio streaming and cache headers."""
import os
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services.kokoro_tts_service import kokoro_tts_service


@pytest.fixture
def client():
    return TestClient(app)


def test_audio_streaming_full_and_range(client):
    # Ensure at least one dummy wav exists in cache_dir
    os.makedirs(kokoro_tts_service.cache_dir, exist_ok=True)
    test_wav = os.path.join(kokoro_tts_service.cache_dir, "test_sample_audio.wav")
    
    # 44-byte minimal WAV header + 100 bytes data
    dummy_wav_data = b"RIFF" + (136).to_bytes(4, "little") + b"WAVEfmt " + (16).to_bytes(4, "little") + (1).to_bytes(2, "little") + (1).to_bytes(2, "little") + (24000).to_bytes(4, "little") + (48000).to_bytes(4, "little") + (2).to_bytes(2, "little") + (16).to_bytes(2, "little") + b"data" + (100).to_bytes(4, "little") + b"\x00" * 100
    with open(test_wav, "wb") as f:
        f.write(dummy_wav_data)

    try:
        # 1. Plain GET
        res_full = client.get("/api/v1/tts/audio/test_sample_audio.wav")
        assert res_full.status_code == 200
        assert res_full.headers["content-type"] == "audio/wav"
        assert res_full.headers.get("accept-ranges") == "bytes"
        assert "immutable" not in res_full.headers.get("cache-control", "")
        assert len(res_full.content) == len(dummy_wav_data)

        # 2. HEAD request
        res_head = client.head("/api/v1/tts/audio/test_sample_audio.wav")
        assert res_head.status_code == 200
        assert res_head.headers.get("accept-ranges") == "bytes"
        assert int(res_head.headers.get("content-length", 0)) == len(dummy_wav_data)

        # 3. Range request: bytes=0-43 (header chunk)
        res_range = client.get(
            "/api/v1/tts/audio/test_sample_audio.wav",
            headers={"Range": "bytes=0-43"}
        )
        assert res_range.status_code == 206
        assert res_range.headers["content-range"] == f"bytes 0-43/{len(dummy_wav_data)}"
        assert len(res_range.content) == 44

        # 4. Range request: bytes=44- (remaining data)
        res_range2 = client.get(
            "/api/v1/tts/audio/test_sample_audio.wav",
            headers={"Range": "bytes=44-"}
        )
        assert res_range2.status_code == 206
        assert len(res_range2.content) == 100

        # 5. Invalid range -> 416
        res_bad_range = client.get(
            "/api/v1/tts/audio/test_sample_audio.wav",
            headers={"Range": f"bytes={len(dummy_wav_data) + 10}-"}
        )
        assert res_bad_range.status_code == 416

    finally:
        if os.path.exists(test_wav):
            os.remove(test_wav)
