"""Round 12: the presentation's captions are spoken again by the original Kokoro narrator (af_sarah), without changing
any caption, caption time or stage length; unknown companies keep the visitor's own name."""
import os

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.services import narration_timing
from app.services.film_timeline_service import film_timeline_service as fts
from app.services.kokoro_tts_service import kokoro_tts_service as tts
from app.services.presentation_director.master_template import build_master_plan, caption_track

client = TestClient(app)
kokoro = pytest.mark.skipif(not tts.is_available(), reason="Kokoro model files are not on this machine")


def _plan(name="Test Co", sector="manufacturing", sub="pumps"):
    return build_master_plan({"id": "t", "name": name, "listed": True}, sector, sub)


def test_narration_voice_is_the_original_kokoro_narrator():
    # the same voice and pace the exhibition narrated with before the caption-only rounds
    assert settings.FILM_NARRATION is True
    assert settings.FILM_NARRATION_VOICE == "af_sarah"
    assert tts.default_voice == "af_sarah" and abs(tts.default_speed - 1.15) < 1e-9 and tts.default_lang == "en-us"


def test_every_caption_beat_gets_a_narration_line_and_timings_are_unchanged():
    plan = _plan()
    tl = fts.timeline_from_plan(plan, "r12-test")
    assert [sc["stage_seconds"] for sc in tl["scenes"]] == [26.0, 19.0, 27.0, 27.0, 27.0, 27.0, 27.0]
    for sc, ps in zip(tl["scenes"], plan["scenes"]):
        assert sc["validation_status"] == "CAPTIONS" and not sc["audio_url"]
        assert sc["voice_status"] == "PENDING"
        # the captions are exactly the caption track; the narrator says one line per caption beat (Round 13), from
        # the moment its caption appears (or just after the line before it)
        track = caption_track(ps, float(ps["caption_window"]))
        assert sc["phrases"] == track
        # Round 14: one line per caption beat (Phase 1 opens with its spoken title); each caption beat begins when
        # the narrator begins its line
        assert [c["beat"] for c in sc["voice"] if c["beat"] != "_intro"] == [b["id"] for b in ps["captions"]]
        assert all(abs(ps["beat_at"][c["beat"]] - c["start"]) < 1e-6 for c in sc["voice"]
                   if c["beat"] != "_intro" and not (ps["kind"] == "phase1_foundation" and c["beat"] == "chaos"))


def test_narration_can_be_switched_off_and_then_nothing_is_recorded(monkeypatch):
    monkeypatch.setattr(settings, "FILM_NARRATION", False)
    tl = fts.timeline_from_plan(_plan(), "r12-off")
    assert all(sc["voice_status"] == "OFF" for sc in tl["scenes"])


@kokoro
def test_clips_are_recorded_by_af_sarah_and_fill_the_timeline():
    plan = _plan()
    tl = fts.timeline_from_plan(plan, "r12-rec")
    tl["scenes"] = tl["scenes"][:2]  # two stages are enough here (each line is cached by text)
    fts._voice_timeline(tl, "r12-rec")
    for sc in tl["scenes"]:
        assert sc["voice_status"] == "READY"
        for c in sc["voice"]:
            assert c["audio_url"].startswith("/api/v1/tts/audio/") and c["voice"] == "af_sarah"
            path = os.path.join(tts.cache_dir, os.path.basename(c["audio_url"]))
            data, rate = sf.read(path)
            assert rate == 24000 and len(data) / rate == pytest.approx(c["duration"], abs=0.01)
            assert float(np.sqrt(np.mean(np.square(data)))) > 0.01  # real speech, not silence
            # always the narrator's own pace: no line is sped up to fit (Round 13)
            assert c["speed"] == pytest.approx(tts.default_speed)


@kokoro
def test_a_recorded_clip_is_exactly_what_af_sarah_says():
    # the played file is compared with a fresh Kokoro rendering of the same line in af_sarah (and differs from another
    # voice): the voice is proven from the audio itself, not only from its configured name
    line = "Every answer traces back to its source and respects permissions."
    v = fts.voice_clip(line)
    played, rate = sf.read(os.path.join(tts.cache_dir, os.path.basename(v["audio_url"])))
    spoken = " ".join(s for _, s in narration_timing.tokens_for(line, fts.apply_pronunciation_overrides))
    k = tts._kokoro_instance
    create = getattr(k, "create_timed", None)
    if create:
        sarah = create(spoken, voice="af_sarah", speed=tts.default_speed, lang="en-us")[0]
        other = create(spoken, voice="af_bella", speed=tts.default_speed, lang="en-us")[0]
    else:
        sarah = k.create(spoken, voice="af_sarah", speed=tts.default_speed, lang="en-us")[0]
        other = k.create(spoken, voice="af_bella", speed=tts.default_speed, lang="en-us")[0]

    def sim(a, b):
        n = min(len(a), len(b))
        a, b = np.asarray(a[:n], float), np.asarray(b[:n], float)
        return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9))

    assert sim(played, sarah) > 0.98
    assert sim(played, other) < 0.6


@kokoro
def test_a_long_line_is_never_sped_up():
    line = "Welcome, Sathyan Eye Care Hospital and Coimbatore Glaucoma Foundation. Here is how ECI could work for you."
    assert fts.voice_clip(line)["speed"] == pytest.approx(tts.default_speed)


def test_a_line_in_another_script_is_shown_without_voice_not_read_by_another_voice():
    with pytest.raises(ValueError):
        fts.voice_clip("Sun Alloys works in உலோகம்.")


def test_unknown_company_presentation_uses_the_visitors_name_and_saves_nothing_to_the_directory():
    from app.services.visitor_orchestrator import visitor_orchestrator as vo

    before = len(vo.directory().items)
    sid = client.post("/api/v1/visitor/session/start", json={}).json()["session_id"]
    r = client.post("/api/v1/visitor/presentation/prepare",
                    json={"session_id": sid, "sector_id": "manufacturing", "subsector": "pumps", "company_name": "Zentrix Polymers"})
    assert r.status_code == 200 and r.json()["ready"]
    tl = client.get(f"/api/v1/visitor/film-timeline/{sid}").json()
    assert tl["plan"]["company"]["name"] == "Zentrix Polymers" and tl["plan"]["company"]["case"] == "C"
    assert len(vo.directory().items) == before
    assert not client.get("/api/v1/visitor/company/resolve", params={"q": "Zentrix Polymers"}).json().get("company")
    narr = client.get(f"/api/v1/visitor/film-timeline/{sid}", params={"narration_only": True}).json()
    assert all("voice" in sc and "voice_status" in sc for sc in narr["scenes"])
