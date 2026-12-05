"""Round 15: every beat is timed by the narrator's real speech before the film starts, and measurements are never lost.

A visitor's own lines (their name, their business) are recorded and measured at preparation (measure_voice); each scene
is re-planned until every line it will say is measured, so a line can never still be speaking when the next caption and
picture arrive. Measured lengths are merged with what is on disk (another process may be recording at the same time).
"""
import json

from app.services.presentation_director import narration
from app.services.presentation_director.master_template import build_master_plan, measure_voice


def _plan(sector, sub=None, name=""):
    return build_master_plan(dict(id="", name=name, listed=False), sector, sub, chosen_by_visitor=True)


def _isolated(monkeypatch, tmp_path, seed=None):
    path = tmp_path / "voice_line_seconds.json"
    path.write_text(json.dumps(seed or {}), encoding="utf-8")
    monkeypatch.setattr(narration, "_MEASURED_PATH", path)
    monkeypatch.setattr(narration, "_MEASURED", {})
    return path


def test_unmeasured_lines_are_recorded_and_the_beats_retimed(monkeypatch, tmp_path):
    _isolated(monkeypatch, tmp_path)
    plan = _plan("manufacturing", "machining", name="Qorvanta Fabrications")
    said = []

    def record(text):  # every line is 0.2 s longer than its bare estimate (a long name, a slow phrase)
        said.append(text)
        return narration.estimate(text) + 0.2

    out = measure_voice(plan, record)
    assert out["unmeasured"] == 0 and out["recorded"] == len(said) > 0
    for sc in plan["scenes"]:
        w = float(sc["caption_window"])
        prev_end = -1.0
        for v in sc["voice_script"]:
            assert narration.is_measured(v["text"])
            assert v["start"] >= prev_end - 1e-6  # never two lines at once, with the real lengths
            prev_end = v["start"] + narration.speech_seconds(v["text"])
            assert abs(sc["beat_at"][v["beat"]] - v["start"]) < 1e-6  # the beat still begins with its line
        # and the narrator still finishes in time (or the stage says plainly that it cannot)
        assert prev_end <= w - narration.END_GAP + 1e-6 or all(v["over"] for v in sc["voice_script"]), sc["kind"]
        assert not any(v["over"] for v in sc["voice_script"]), sc["kind"]


def test_measured_lines_are_not_recorded_again(monkeypatch, tmp_path):
    _isolated(monkeypatch, tmp_path)
    plan = _plan("healthcare", "hospitals", name="Qorvanta Clinics")
    measure_voice(plan, lambda t: narration.estimate(t))
    again = []
    plan2 = _plan("healthcare", "hospitals", name="Qorvanta Clinics")
    out = measure_voice(plan2, lambda t: again.append(t) or narration.estimate(t))
    assert again == [] and out["recorded"] == 0 and out["unmeasured"] == 0


def test_measurements_from_another_process_are_kept(monkeypatch, tmp_path):
    path = _isolated(monkeypatch, tmp_path, {"aaaaaaaaaaaaaaaa": 1.0})
    narration.save_measurements({"First line.": 1.5})
    # meanwhile another process adds a line to the file
    disk = json.loads(path.read_text(encoding="utf-8"))
    disk["bbbbbbbbbbbbbbbb"] = 2.0
    path.write_text(json.dumps(disk), encoding="utf-8")
    narration.save_measurements({"Second line.": 2.5})
    final = json.loads(path.read_text(encoding="utf-8"))
    assert final["aaaaaaaaaaaaaaaa"] == 1.0 and final["bbbbbbbbbbbbbbbb"] == 2.0
    assert final[narration.line_key("First line.")] == 1.5 and final[narration.line_key("Second line.")] == 2.5


def test_phase_one_opens_on_its_picture_with_its_own_line():
    for sector, sub in [("manufacturing", "machining"), ("logistics", "warehousing"), ("general", None)]:
        sc = _plan(sector, sub)["scenes"][1]
        assert sc["kind"] == "phase1_foundation"
        first = sc["voice_script"][0]
        assert first["beat"] == "chaos" and first["start"] == 0.0 and sc["beat_at"]["chaos"] == 0.0
        assert first["text"].startswith("Phase One builds the digital foundation")


def test_the_personal_welcome_is_the_last_line_to_be_shortened():
    plan = _plan("manufacturing", "machining", name="Zentrix Polymers")
    v0 = plan["scenes"][0]["voice_script"]
    greet = v0[0]
    others = v0[1:]
    # the welcome is only shortened when every other line of the scene is already at its shortest story wording
    if greet["choice"] > 0:
        assert all(v["choice"] >= v["options"] - 2 for v in others)
    assert "Zentrix Polymers" in greet["text"] and greet["text"].startswith("Welcome!")


def test_a_new_name_is_warmed_before_the_presentation(monkeypatch, tmp_path):
    # the welcome and close wordings with the visitor's name are recorded in the background (no session is changed)
    import time

    from app.services.film_timeline_service import film_timeline_service as fts
    from app.services.kokoro_tts_service import kokoro_tts_service
    from app.services.visitor_orchestrator import visitor_orchestrator as vo

    _isolated(monkeypatch, tmp_path)
    said = []
    monkeypatch.setattr(kokoro_tts_service, "is_available", lambda: True)
    monkeypatch.setattr(fts, "voice_clip", lambda text, sid=None: said.append(text) or dict(speech=narration.estimate(text)))
    before = set(vo._sessions)
    assert vo.warm_visitor_voice(None, "Qorvanta Holdings")["started"]
    for _ in range(100):
        if "qorvanta holdings" not in vo._warming:
            break
        time.sleep(0.05)
    assert said and all("Qorvanta Holdings" in t for t in said)
    assert any(t.startswith("Welcome!") for t in said) and any("NEBULA can enable for Qorvanta Holdings" in t for t in said)
    assert all(narration.is_measured(t) for t in said)
    assert set(vo._sessions) == before  # nothing left behind
    assert vo.warm_visitor_voice(None, "")["started"] is False


def test_the_recording_before_the_film_is_time_bounded(monkeypatch, tmp_path):
    # a slow voice engine never holds the visitor up for long: the laptop's scene is measured first, and a line left
    # unmeasured when the budget runs out keeps its estimate (with the safety margin) and is recorded in the background
    import time

    _isolated(monkeypatch, tmp_path)
    plan = _plan("logistics", "warehousing", name="Qorvanta Freight")

    def slow(text):
        time.sleep(0.05)
        return narration.estimate(text)

    said = []
    out = measure_voice(plan, lambda t: said.append(t) or slow(t), budget=0.12)
    assert out["seconds"] < 1.0 and out["unmeasured"] > 0 and 1 <= out["recorded"] <= 4
    # the laptop's scene (what the visitor hears first) is recorded first
    first = {a for v in plan["scenes"][0]["voice_script"] for a in v["alternatives"]}
    assert said and all(t in first for t in said)
    for sc in plan["scenes"]:
        assert not any(v["over"] for v in sc["voice_script"])


def test_a_caption_in_another_script_never_breaks_the_scene():
    # found in the 66-combination run (Sun Alloys): the verified line of work is recorded in Japanese. The narrator
    # cannot read it, so the story names the company without it; the scene's other lines keep their time
    beats = [dict(id="greet", caption="Welcome, Sun Alloys. Here is how ECI could work for you."),
             dict(id="p0", caption="Sun Alloys works in 合成樹脂コンパウンド製品の製造."),
             dict(id="what", caption="Typical work in this sector: procurement & inventory and quality & inspection."),
             dict(id="o1", caption="Phase 0: start from the outcomes that matter, not from technology.")]
    script, beat_at = narration.lead_schedule("welcome_foundation", beats, 24.9, dict(name="Sun Alloys"))
    assert all(narration.readable(v["text"]) for v in script) and not any(v["over"] for v in script)
    p0 = next(v for v in script if v["beat"] == "p0")
    assert "Sun Alloys" in p0["text"] and "合成" not in p0["text"]
    assert max(v["start"] + narration.speech_seconds(v["text"]) for v in script) <= 24.9 - narration.END_GAP + 1e-6
    assert script[0]["text"].startswith("Welcome") and "Sun Alloys" in script[0]["text"] and script[0]["choice"] < script[0]["options"] - 1  # a personal welcome, not the caption
    # a name in a script the narrator cannot read is not said; the welcome still is
    assert narration.spoken_name("サン・アロイズ") == ""
    g = narration.wordings("welcome_foundation", "greet", "Welcome, サン・アロイズ. Here is how ECI could work for you.", dict(name="サン・アロイズ"))
    assert g and all(narration.readable(w) for w in g) and g[0].startswith("Welcome! It's wonderful to have your team")


def test_a_stalled_recording_never_holds_the_visitor_up(monkeypatch, tmp_path):
    # one recording can stall (a busy machine, the voice engine shared with another job): the wait ends at the budget
    import time

    _isolated(monkeypatch, tmp_path)
    plan = _plan("manufacturing", "foundry", name="Qorvanta Castings")

    def stuck(text):
        time.sleep(1.5)
        return narration.estimate(text)

    t = time.time()
    out = measure_voice(plan, stuck, budget=0.3)
    # bounded by the budget (plus re-planning), never by the stalled recording (1.5 s a line, ~7 lines)
    assert time.time() - t < 0.3 + 2.5 and out["recorded"] == 0
    assert not any(v["over"] for sc in plan["scenes"] for v in sc["voice_script"])
    time.sleep(1.6)  # the stalled recording completes on its own and its length is kept for next time
    assert len(json.loads(narration._MEASURED_PATH.read_text(encoding="utf-8"))) >= 1


def test_a_line_asked_for_by_several_jobs_is_recorded_once(monkeypatch):
    # preparation, the warm-up and the film's narration may ask for the same line together: it is recorded once
    import threading
    import time

    from app.services.film_timeline_service import film_timeline_service as fts

    calls = []

    def fake(text, session_id=None):
        calls.append((text, time.time()))
        time.sleep(0.2)
        return dict(audio_url="/x.wav", duration=1.0, speech=0.9, voice="af_sarah", speed=1.15)

    monkeypatch.setattr(fts, "_voice_clip", fake)
    out = []
    ths = [threading.Thread(target=lambda: out.append(fts.voice_clip("Welcome! It's wonderful to have you."))) for _ in range(3)]
    [t.start() for t in ths]
    [t.join() for t in ths]
    # the first records; the two that waited only read the finished line afterwards (never two recordings at once)
    assert len(out) == 3 and all(o["voice"] == "af_sarah" for o in out) and not fts._clip_inflight
    starts = sorted(t for _, t in calls)
    assert starts[1] - starts[0] >= 0.18 and starts[2] - starts[0] >= 0.18


def test_a_visitors_own_line_is_never_swapped_for_a_shared_one(monkeypatch, tmp_path):
    # Final round: when recording is cut short (budget), the visitor's own lines stay in the plan and are reported as
    # unmeasured; the shared wordings never stand in for them (preparation itself runs without a budget)
    import time

    # an isolated measurement file in which only the shared wordings (and the sector's own lines) are recorded
    real = {narration.line_key(t): narration.speech_seconds(t) for t in
            (narration.GENERIC_WELCOME, narration.GENERIC_P0, narration.GENERIC_END)}
    base = _plan("manufacturing", "pumps", name="Zentrix Polymers")  # its name-free lines are recorded
    for sc in base["scenes"]:
        for v in sc["voice_script"]:
            for a in v["alternatives"]:
                if narration.is_measured(a) and "Zentrix" not in a:
                    real[narration.line_key(a)] = narration.speech_seconds(a)
    _isolated(monkeypatch, tmp_path, real)
    plan = _plan("manufacturing", "pumps", name="Qorvanta Hydraulics Unrecorded")

    def stuck(text):
        time.sleep(1.0)
        return narration.estimate(text)

    out = measure_voice(plan, stuck, budget=0.2)
    assert out["unmeasured"] >= 1 and out["fallback_scenes"] == 0
    lines = [v["text"] for sc in plan["scenes"] for v in sc["voice_script"]]
    assert narration.GENERIC_WELCOME not in lines and narration.GENERIC_END not in lines
    assert any("Qorvanta" in t for t in lines)
    time.sleep(1.2)  # let the stalled recording finish while the measurement file is still the isolated one
