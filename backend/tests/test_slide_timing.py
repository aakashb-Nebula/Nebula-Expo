"""Robot phases' slide timing: on the robot phases (1-5) every slide of the phase deck stays `slide_seconds` (admin page
/controller; 30 by default, 0 = off), so the phase - and the robot's time in its cabin - lasts until the whole deck is
over, and only then is the robot raised. Phase 0 and Phase 6 keep their decks' own lengths. Time is simulated."""
import asyncio

import pytest

from app.services import phase_decks
from app.services import show_manager as sm
from app.services.show_manager import ShowManager
from tests.test_tunnel_gate import ADMIN, DUR, E1, INTRO, clock, info, make, robot, tick  # noqa: F401 (clock: fixture)

pytestmark = [pytest.mark.phase_decks, pytest.mark.slide_timing]

MANUFACTURING_1 = {"cues": [0.0, 3.737, 14.107], "seconds": 18.53}  # app/content/phase_deck_seconds.json


def test_each_slide_is_held_for_its_seconds_and_no_narration_is_cut():
    cues, dur = MANUFACTURING_1["cues"], MANUFACTURING_1["seconds"]
    assert phase_decks.slots(cues, dur, 30) == [30, 30, 30]
    assert phase_decks.slots(cues, dur, 45) == [45, 45, 45]
    # 5 s per slide: the middle slide's own narration (10.37 s) is longer, so it keeps all of it
    assert phase_decks.slots(cues, dur, 5) == pytest.approx([5, 14.107 - 3.737, 5])
    assert phase_decks.stretched("manufacturing", 1, 30) == 90.0
    assert phase_decks.stretched("manufacturing", 1, 45) == 135.0
    assert phase_decks.stretched("no-such-sector", 1, 30) is None


def test_the_robot_phases_last_the_whole_held_deck_and_phases_0_and_6_do_not_change(tmp_path, monkeypatch):
    monkeypatch.setattr(sm.time, "time", lambda: 1_800_000_000.0)
    m = ShowManager(storage_dir=str(tmp_path))
    assert m.slide_seconds == 30.0, "30 s per slide unless the admin changes it"
    plain = phase_decks.apply(list(DUR), "manufacturing")

    async def go():
        await m.register("cri", info("CRI"), ADMIN)
        await m.intro_start("cri", DUR, ADMIN)

    asyncio.run(go())
    s = m.sessions["cri"]
    assert s["durations"][0] == pytest.approx(plain[0]) and s["durations"][6] == pytest.approx(plain[6])
    for k in range(1, 6):
        assert s["durations"][k] == phase_decks.stretched("manufacturing", k, 30)
        assert s["durations"][k] >= 90.0, "three slides of at least 30 s each"
    assert s["slide_seconds"] == 30.0 and s["slide_stages"] == [1, 2, 3, 4, 5]
    assert m.snapshot()["slide_seconds"] == 30.0
    pub = next(x for x in m.snapshot()["sessions"] if x["session_id"] == "cri")
    assert pub["slide_seconds"] == 30.0 and pub["slide_stages"] == [1, 2, 3, 4, 5], "the display pages read it here"


def test_the_admin_setting_is_saved_checked_and_kept_with_the_entry_phase(tmp_path):
    m = ShowManager(storage_dir=str(tmp_path))

    async def go():
        await m.set_entry_phase(3, ADMIN)
        await m.set_slide_seconds(45, ADMIN)
        for bad in (4, 91, -1, True, "30"):
            with pytest.raises(sm.ShowError):
                await m.set_slide_seconds(bad, ADMIN)
        with pytest.raises(sm.ShowForbidden):
            await m.set_slide_seconds(40, E1)  # admin only

    asyncio.run(go())
    again = ShowManager(storage_dir=str(tmp_path))  # the backend restarted
    assert again.slide_seconds == 45.0 and again.entry_phase == 3
    asyncio.run(again.set_entry_phase(4, ADMIN))
    assert ShowManager(storage_dir=str(tmp_path)).slide_seconds == 45.0, "saving the entry phase keeps the slide timing"


def test_off_keeps_the_robot_phase_length_as_before(tmp_path, monkeypatch):
    monkeypatch.setattr(sm.time, "time", lambda: 1_800_000_000.0)
    m = ShowManager(storage_dir=str(tmp_path))

    async def go():
        await m.set_slide_seconds(0, ADMIN)
        await m.register("cri", info("CRI"), ADMIN)
        await m.intro_start("cri", DUR, ADMIN)

    asyncio.run(go())
    s = m.sessions["cri"]
    assert s["durations"] == pytest.approx(phase_decks.apply(list(DUR), "manufacturing"))
    assert s["slide_seconds"] == 0.0 and s["slide_stages"] == []


def test_a_visit_under_way_keeps_its_timing_when_the_admin_changes_it(tmp_path, monkeypatch):
    monkeypatch.setattr(sm.time, "time", lambda: 1_800_000_000.0)
    m = ShowManager(storage_dir=str(tmp_path))

    async def go():
        await m.register("cri", info("CRI"), ADMIN)
        await m.intro_start("cri", DUR, ADMIN)
        await m.set_slide_seconds(45, ADMIN)

    asyncio.run(go())
    s = m.sessions["cri"]
    assert s["slide_seconds"] == 30.0 and s["durations"][1] == phase_decks.stretched("manufacturing", 1, 30)


def test_the_robot_comes_up_only_after_the_whole_deck(tmp_path, clock):
    async def go():
        m = make(tmp_path)
        await m.set_slide_seconds(40, ADMIN)
        await m.register("cri", info("CRI"), ADMIN)
        await m.claim("cri", E1)
        await m.intro_start("cri", DUR, ADMIN)
        s = m.sessions["cri"]
        await tick(m, clock, s["durations"][0] + 0.1)
        assert s["station"] == 1 and s["robot"] == "up"
        phase = s["durations"][1]
        assert phase == phase_decks.stretched("manufacturing", 1, 40) == 120.0

        await m.bring_down("cri", E1)
        assert m.tunnel.presents == [1]
        assert m.tunnel.seconds == [phase], "the robot brain is told how long the phase plays (its safety limit)"
        await robot(m, 1, "lowering", "down")  # in the cabin: the deck starts now

        await tick(m, clock, phase - 1)
        assert m.tunnel.raised == [], "nothing is raised while the slides are still being explained"
        assert s["state"] == sm.PRESENTING and s["station"] == 1
        await tick(m, clock, 2)
        assert m.tunnel.raised == [1], "the full deck is over: now the robot is told to come up"
        assert 1 in s["phases_done"]

    asyncio.run(go())
