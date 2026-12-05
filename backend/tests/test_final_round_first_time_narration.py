"""Final round: a company presented for the first time gets its own narration, complete, on the first attempt.

Root cause fixed: the presentation used to be published (status READY) before its narration was recorded. A company's
own lines were measured within an 8 s budget (then swapped for shared wordings) and every clip was recorded on a
background thread while the film was already playing, so a first presentation reached lines whose recordings did not
exist yet (skipped or joined part-way); the second attempt found everything in the cache. Now the presentation is
published only after every clip is recorded and checked; a failed line is reported, never replaced; a preparation
replaced by a newer one (another company) never publishes; and a live session never reads an older copy from disk.
"""
import os
import sys

import pytest

from app.services.film_timeline_service import film_timeline_service as fts
from app.services.kokoro_tts_service import kokoro_tts_service
from app.services.presentation_director.master_template import build_master_plan
from app.services.visitor_orchestrator import visitor_orchestrator as vo


def _timeline():
    plan = build_master_plan(dict(id="", name="Qorvanta Travels", listed=False), "manufacturing", "machining",
                             chosen_by_visitor=True)
    return fts.timeline_from_plan(plan, "s-test")


@pytest.fixture
def live_recording(monkeypatch, tmp_path):
    """record_timeline_voice as it runs outside tests, with a fake voice engine and an isolated measurement file (lines
    recorded here save their lengths; they must never reach backend/app/content/voice_line_seconds.json)"""
    import json

    from app.services.presentation_director import narration

    path = tmp_path / "voice_line_seconds.json"
    path.write_text(json.dumps({}), encoding="utf-8")
    monkeypatch.setattr(narration, "_MEASURED_PATH", path)
    monkeypatch.setattr(narration, "_MEASURED", {})
    monkeypatch.delitem(sys.modules, "pytest")
    monkeypatch.setattr(kokoro_tts_service, "is_available", lambda: True)
    monkeypatch.setattr(fts, "voice_enabled", lambda: True)


def test_every_clip_is_recorded_before_the_presentation_is_handed_over(monkeypatch, live_recording):
    said = []

    def clip(text, session_id=None):
        said.append(text)
        return dict(audio_url=f"/api/v1/tts/audio/{len(said)}.wav", duration=2.0, speech=1.8, voice="af_sarah", speed=1.15)

    monkeypatch.setattr(fts, "voice_clip", clip)
    tl = _timeline()
    out = fts.record_timeline_voice(tl, "s-test")
    clips = [c for sc in tl["scenes"] for c in sc.get("voice") or []]
    assert out["clips"] == len(clips) == out["recorded"] > 0 and out["failed"] == 0
    assert all(c["audio_url"] and c["voice"] == "af_sarah" for c in clips)
    assert all(sc["voice_status"] == "READY" for sc in tl["scenes"] if sc.get("voice") is not None)
    assert any("Qorvanta" in t for t in said)  # the company's own line, not a shared one


def test_a_line_that_cannot_be_recorded_is_reported_not_replaced(monkeypatch, live_recording):
    def clip(text, session_id=None):
        if "Qorvanta" in text:
            raise RuntimeError("narration clip missing")
        return dict(audio_url="/a.wav", duration=2.0, speech=1.8, voice="af_sarah", speed=1.15)

    monkeypatch.setattr(fts, "voice_clip", clip)
    tl = _timeline()
    out = fts.record_timeline_voice(tl, "s-test")
    bad = [c for sc in tl["scenes"] for c in sc.get("voice") or [] if c.get("failed")]
    assert out["failed"] == len(bad) >= 1 and out["errors"]
    assert all(not c["audio_url"] and "Qorvanta" in c["text"] for c in bad)  # kept as it is, without a stand-in


def test_a_replaced_preparation_stops_and_never_publishes(monkeypatch, live_recording):
    monkeypatch.setattr(fts, "voice_clip", lambda text, session_id=None: dict(audio_url="/a.wav", duration=1, speech=1,
                                                                               voice="af_sarah", speed=1.15))
    tl = _timeline()
    out = fts.record_timeline_voice(tl, "s-test", stop=lambda: True)
    assert out["cancelled"] and out["recorded"] == 0

    sid = vo.start_session("t", "t")
    session = vo._sessions[sid]
    session["prep_gen"] = 2  # a newer preparation exists
    plan = build_master_plan(dict(id="", name="Old Company", listed=False), "manufacturing", None, chosen_by_visitor=True)
    ctx = dict(company_id=None, legal_name="", logo_url=None)
    from app.services import sector_library as lib

    vo._finish_master_presentation(sid, 1, plan, ctx, lib.sector("manufacturing"), 0.0)
    assert session["presentation_content"] is None


def test_a_live_session_never_shows_the_previous_companys_presentation():
    sid = vo.start_session("t", "t")
    r = vo.prepare_master_presentation(sid, "manufacturing", "machining", company_name="First Company Ltd")
    assert r["ready"] and vo.get_presentation_content(sid).company_name == "First Company Ltd"
    path = os.path.join(vo.presentations_dir, f"{sid}.json")
    with open(path, "w", encoding="utf-8") as fh:  # an older copy on disk (as the show keeps for a recovery)
        fh.write(vo.get_presentation_content(sid).model_dump_json())
    try:
        vo.confirm_company(sid, None, "Second Company Ltd")  # another company confirmed on the same session
        with pytest.raises(FileNotFoundError):
            vo.get_presentation_content(sid)
        vo.prepare_master_presentation(sid, "agri", "farming", company_name="Second Company Ltd")
        assert vo.get_presentation_content(sid).company_name == "Second Company Ltd"
    finally:
        os.remove(path)


def test_the_opening_is_recorded_first_and_later_lines_while_the_film_plays(monkeypatch, live_recording):
    from app.services.presentation_director import narration

    said = []

    def clip(text, session_id=None):
        said.append(text)
        return dict(audio_url=f"/a/{len(said)}.wav", duration=2.0, speech=1.8, voice="af_sarah", speed=1.15)

    monkeypatch.setattr(fts, "voice_clip", clip)
    tl = _timeline()
    first = fts.record_timeline_voice(tl, "s-test", only=lambda k, c: k == 0)
    opening = tl["scenes"][0]
    assert all(c["audio_url"] for c in opening["voice"]) and opening["voice_status"] == "READY"
    assert first["deferred"] > 0 and all(sc["voice_status"] == "PENDING" for sc in tl["scenes"][1:] if sc.get("voice"))
    rest = fts.record_timeline_voice(tl, "s-test")
    assert rest["recorded"] == first["deferred"] and rest["failed"] == 0
    assert all(c["audio_url"] for sc in tl["scenes"] for c in sc.get("voice") or [])
    assert len(said) == first["recorded"] + rest["recorded"]  # nothing recorded twice
    assert all(narration.is_measured(t) for t in said)  # their next visit is timed by the real length


@pytest.mark.parametrize("shared_recorded", [True, False])
def test_a_later_scenes_unrecorded_line_is_timed_with_a_safe_margin(monkeypatch, tmp_path, shared_recorded):
    import json
    import shutil

    from app.services.presentation_director import narration
    from app.services.presentation_director.master_template import measure_voice

    path = tmp_path / "voice_line_seconds.json"
    if shared_recorded:  # as at the exhibition: every shared line recorded, only the company's own lines new
        shutil.copy(narration._MEASURED_PATH, path)
    else:  # a fresh install: nothing recorded yet
        path.write_text(json.dumps({}), encoding="utf-8")
    monkeypatch.setattr(narration, "_MEASURED_PATH", path)
    monkeypatch.setattr(narration, "_MEASURED", {})
    plan = build_master_plan(dict(id="", name="Qorvanta Hydraulics Zq", listed=False), "manufacturing", "pumps",
                             chosen_by_visitor=True)
    recorded = []
    out = measure_voice(plan, lambda t: recorded.append(t) or narration.estimate(t), record_scenes=1)
    for sc in plan["scenes"]:
        assert not any(v["over"] for v in sc["voice_script"]), sc["kind"]  # no line can overrun its scene
    if shared_recorded:
        # only the opening was recorded now; the close with the company's name waits for the film's playing time
        assert recorded and set(recorded) <= {a for v in plan["scenes"][0]["voice_script"] for a in v["alternatives"]}
        assert any("Qorvanta" in t for t in out["later"])
        for v in plan["scenes"][-1]["voice_script"]:
            if not narration.is_measured(v["text"]):
                assert v["speech"] >= narration.estimate(v["text"]) + narration.UNRECORDED_MARGIN - 1e-3
    else:
        # nothing recorded at all: a scene whose margins would not fit is recorded before the film, not deferred
        assert len(set(recorded)) > len(plan["scenes"][0]["voice_script"])


def test_shared_sentences_are_recorded_once_and_joined_with_the_narrators_pause(monkeypatch, tmp_path):
    """Hybrid narration: a line is built from its sentences; a sentence every company shares is recorded once."""
    import numpy as np

    from app.services import kokoro_tts_service as kmod
    from app.services import narration_timing as nt

    k = kmod.kokoro_tts_service
    rate, lead, per_word, tail = 24000, 0.05, 0.3, 0.18
    calls = []

    class FakeKokoro:
        has_timings = True

        class tokenizer:
            @staticmethod
            def phonemize(s, lang):
                return s

        def create_timed(self, text, voice, speed, lang):
            calls.append(text)
            n = len(text.split())
            return np.full(int((lead + n * per_word + tail) * rate), 0.1, dtype=np.float32), rate, text.split()

    def fake_align(tokens, words, phonemize):
        return [dict(t=d, s=round(lead + i * per_word, 3), e=round(lead + (i + 1) * per_word - 0.02, 3), ok=True)
                for i, (d, _) in enumerate(tokens)]

    monkeypatch.setattr(k, "cache_dir", str(tmp_path))
    monkeypatch.setattr(k, "_kokoro_instance", FakeKokoro())
    monkeypatch.setattr(k, "_is_initialized", True)
    monkeypatch.setattr(nt, "align", fake_align)
    monkeypatch.setattr(nt, "phoneme_words", lambda spans: spans)
    line = lambda n: f"Welcome! It's wonderful to have the team from {n} with us today. Let's explore how technology can help your business move forward."
    a = k.synthesize_timed(nt.tokens_for(line("Alpha Textiles"), lambda x: x), voice="af_sarah", speed=1.15)
    assert len(calls) == 3  # three sentences, all new
    b = k.synthesize_timed(nt.tokens_for(line("Beta Pumps"), lambda x: x), voice="af_sarah", speed=1.15)
    assert len(calls) == 4 and "Beta Pumps" in calls[-1]  # only the sentence with the company's name is new
    for r in (a, b):
        ph = r["phrases"]
        gaps = [round(y["words"][0]["s"] - x["words"][-1]["e"], 3) for x, y in zip(ph, ph[1:]) if x["sentence"] != y["sentence"]]
        assert gaps and all(abs(g - k.SENTENCE_GAP) < 0.002 for g in gaps), gaps
        ws = [w for p in ph for w in p["words"]]
        assert all(x["e"] <= y["s"] for x, y in zip(ws, ws[1:]))  # word times stay in order across the joins
        assert r["voice"] == "af_sarah" and r["duration"] > ws[-1]["e"]
    # a repeat visit is the cached whole line: nothing recorded
    k.synthesize_timed(nt.tokens_for(line("Beta Pumps"), lambda x: x), voice="af_sarah", speed=1.15)
    assert len(calls) == 4


def test_after_a_backend_restart_the_saved_presentation_still_serves_its_narration():
    from fastapi.testclient import TestClient

    from app.main import app

    sid = vo.start_session("t", "t")
    vo.prepare_master_presentation(sid, "manufacturing", "machining", company_name="Restart Test Ltd")
    path = os.path.join(vo.presentations_dir, f"{sid}.json")
    with open(path, "w", encoding="utf-8") as fh:  # what the show keeps on disk for a registered visitor
        fh.write(vo.get_presentation_content(sid).model_dump_json())
    vo._sessions.pop(sid)  # the backend restarted: the live session is gone
    try:
        r = TestClient(app).get(f"/api/v1/visitor/film-timeline/{sid}", params={"narration_only": True})
        assert r.status_code == 200 and len(r.json()["scenes"]) == 7
        assert vo.get_presentation_content(sid) is vo.get_presentation_content(sid)  # one restored copy, kept
        assert TestClient(app).get("/api/v1/visitor/film-timeline/no-such-session").status_code == 404
    finally:
        vo._restored.pop(sid, None)
        os.remove(path)
