"""Employee Previous / Next: Next ends the phase and moves on (as End phase did); Previous really goes back to the
previous phase on its own PC - only when that PC is free and nobody waits for it - and never skips a phase, never
takes a PC from another visitor and never acts on a stale click."""
import pytest

from app.services import show_manager as sm
from app.services.show_manager import ShowManager

from tests.test_show_manager import ADMIN, DUR, E1, E2, INTRO, P1, Clock, check_invariants, connect, introduce, run, tick


@pytest.fixture()
def clock(monkeypatch):
    c = Clock()
    monkeypatch.setattr(sm.time, "time", c)
    return c


@pytest.fixture()
def m(tmp_path, clock):
    mgr = ShowManager(storage_dir=str(tmp_path))
    connect(mgr)
    return mgr


def test_next_then_previous_returns_to_the_previous_pc_and_frees_this_one(m, clock):
    async def go():
        await introduce(m, clock, "a", "A", E1)
        assert m.sessions["a"]["station"] == 1
        await tick(m, clock, 5)
        await m.goto("a", 2, E1, from_stage=1, action="next")
        assert m.sessions["a"]["station"] == 2 and m.stations[1]["owner"] is None
        await tick(m, clock, 4)
        gen = m.stations[2]["generation"]
        await m.goto("a", 1, E1, from_stage=2, generation=gen, action="previous")
        s = m.sessions["a"]
        assert s["station"] == 1 and s["state"] == sm.PRESENTING and m.stations[2]["owner"] is None
        assert m.stations[1]["owner"] == "a"
        # Phase 1 plays from its start again, and it is no longer counted as done
        assert m.film_t(s, sm.time.time()) - m.starts(s["durations"])[1] < 0.5
        assert 1 not in (s.get("phases_done") or [])
        back = [t for t in s["transitions"] if t["kind"] == "PHASE_PREVIOUS"]
        assert len(back) == 1 and back[0]["from_phase"] == 2 and back[0]["to_phase"] == 1 and back[0]["trigger"] == "employee"
        check_invariants(m)
        # and it carries on normally: Phase 1 to its end, then PC2 again
        await tick(m, clock, P1 + 0.5)
        assert m.sessions["a"]["station"] == 2
        check_invariants(m)

    run(go())


def test_previous_double_click_goes_back_once(m, clock):
    async def go():
        await introduce(m, clock, "a", "A", E1)
        await m.goto("a", 2, E1, from_stage=1, action="next")
        await m.goto("a", 3, E1, from_stage=2, action="next")
        assert m.sessions["a"]["station"] == 3
        await m.goto("a", 2, E1, from_stage=3, action="previous")
        await m.goto("a", 2, E1, from_stage=3, action="previous")  # the same tap again: stale, ignored
        assert m.sessions["a"]["station"] == 2
        ign = [t for t in m.sessions["a"]["transitions"] if t["kind"] == "COMMAND_IGNORED"]
        assert len(ign) == 1
        check_invariants(m)

    run(go())


def test_previous_is_refused_at_the_first_phases(m, clock):
    async def go():
        await m.register("a", {"company_name": "A"}, ADMIN)
        await m.claim("a", E1)
        await m.intro_start("a", DUR, ADMIN)
        with pytest.raises(sm.ShowConflict, match="first phase"):  # Phase 0 on the laptop
            await m.goto("a", 0, E1, from_stage=0, action="previous")
        await tick(m, clock, INTRO + 0.2)
        assert m.sessions["a"]["station"] == 1
        with pytest.raises(sm.ShowConflict, match="laptop"):  # Phase 1 on PC1: Phase 0 was on the laptop
            await m.goto("a", 0, E1, from_stage=1, action="previous")
        assert m.sessions["a"]["station"] == 1 and m.sessions["a"]["state"] == sm.PRESENTING

    run(go())


def test_previous_never_takes_a_pc_from_another_visitor(m, clock):
    async def go():
        await introduce(m, clock, "a", "A", E1)
        await m.goto("a", 2, E1, from_stage=1, action="next")  # A on PC2, PC1 free
        await m.pause("a", E1)  # A stays on PC2 while B is introduced
        await introduce(m, clock, "b", "B", E2)  # B takes PC1
        assert m.stations[1]["owner"] == "b" and m.sessions["a"]["station"] == 2
        with pytest.raises(sm.ShowConflict, match="in use by B"):
            await m.goto("a", 1, E1, from_stage=2, action="previous")
        assert m.sessions["a"]["station"] == 2 and m.stations[1]["owner"] == "b"
        refused = [t for t in m.sessions["a"]["transitions"] if t["kind"] == "PREVIOUS_REFUSED"]
        assert refused and refused[-1]["result"] == "refused"
        check_invariants(m)

    run(go())


def test_previous_does_not_jump_ahead_of_a_waiting_visitor(m, clock):
    async def go():
        await introduce(m, clock, "a", "A", E1)
        await m.goto("a", 2, E1, from_stage=1, action="next")
        await m.goto("a", 3, E1, from_stage=2, action="next")  # A on PC3
        await m.pause("a", E1)  # A stays on PC3
        await introduce(m, clock, "b", "B", E2)  # B on PC1
        await m.goto("b", 2, E2, from_stage=1, action="next")  # B on PC2
        await m.goto("b", 3, E2, from_stage=2, action="next")  # B done with Phase 2, waits for PC3 (A has it)
        assert m.sessions["b"]["state"] == sm.WAITING and m.sessions["b"]["want"] == 3
        # A going back to PC2 while B waits for PC3: PC2 is B's (held while waiting) -> refused
        with pytest.raises(sm.ShowConflict, match="in use by B"):
            await m.goto("a", 2, E1, from_stage=3, action="previous")
        assert m.sessions["a"]["station"] == 3
        check_invariants(m)

    run(go())


def test_previous_and_next_only_for_own_visitor(m, clock):
    async def go():
        await introduce(m, clock, "a", "A", E1)
        await m.goto("a", 2, E1, from_stage=1, action="next")
        with pytest.raises(sm.ShowForbidden):
            await m.goto("a", 1, E2, from_stage=2, action="previous")
        with pytest.raises(sm.ShowForbidden):
            await m.goto("a", 3, E2, from_stage=2, action="next")
        assert m.sessions["a"]["station"] == 2

    run(go())


def test_next_on_pc6_opens_the_contact_form(m, clock):
    async def go():
        await introduce(m, clock, "a", "A", E1)
        for k in range(1, 6):
            await m.goto("a", k + 1, E1, from_stage=k, action="next")
        assert m.sessions["a"]["state"] == sm.PRESENTING and m.sessions["a"]["station"] == 6  # Next on PC5: PC6
        await m.goto("a", 7, E1, from_stage=6, action="next")
        assert m.sessions["a"]["state"] == sm.FEEDBACK and m.stations[6]["owner"] == "a"

    run(go())


def test_restart_replays_the_current_phase(m, clock):
    async def go():
        await introduce(m, clock, "a", "A", E1)
        await tick(m, clock, 10)
        await m.goto("a", 1, E1, from_stage=1, action="restart")
        s = m.sessions["a"]
        assert s["station"] == 1
        assert [t["kind"] for t in s["transitions"]][-1] == "PHASE_REPLAYED"

    run(go())


def test_api_accepts_action_and_rejects_unknown_ones():
    from fastapi.testclient import TestClient

    from app.main import app

    c = TestClient(app)
    r = c.post("/api/v1/show/goto", json={"session_id": "x", "stage": 1, "from_stage": 1, "action": "skip"})
    assert r.status_code == 422
