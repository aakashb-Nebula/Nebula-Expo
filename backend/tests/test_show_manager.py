"""Exhibition scheduler: independent visitor sessions on one laptop and six independent display stations.

The laptop plays Welcome + Phase 0 (26 s); PC1 plays Phase 1 (19 s); PC2..PC6 play Phases 2..6 (27 s each). Round 14:
the film has seven scenes, one per screen (180 s).

Scenarios (the task's A-G): two visitors on different stations at once, six visitors through the whole pipeline in
order, employee isolation, simultaneous phase completions, an offline station, feedback on PC6, restart and recovery -
plus the laptop lock, admin overrides, duplicate / stale commands, the API's authorisation, configurable employee IDs
and the company profile retrieved at identification. Time is simulated (a fake clock) so the 27 s phases run instantly.
"""
import asyncio
import json

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import show_manager as sm
from app.services.show_manager import DISPLAYS, STATIONS, ShowManager

DUR = [26.0, 19.0, 27.0, 27.0, 27.0, 27.0, 27.0]  # the film's seven scene lengths, as the visitor application sends them
SPLIT = DUR  # one length per screen: laptop (Welcome + Phase 0), PC1..PC6 (Round 14: the film's own scenes)
INTRO, P1, P = SPLIT[0], SPLIT[1], SPLIT[2]  # laptop 26 s, PC1 (Phase 1) 19 s, PC2..PC6 27 s
ADMIN = sm.ADMIN
E1, E2, E3 = {"id": "NKL1", "admin": False}, {"id": "NKL2", "admin": False}, {"id": "NKL3", "admin": False}
LAPTOP = {"X-Forwarded-For": "127.0.0.1"}  # what Vite forwards for a request made on the laptop itself
PHONE = {"X-Forwarded-For": "192.168.1.50"}


class FakeSocket:
    async def send_json(self, _):
        return None


class Clock:
    def __init__(self):
        self.t = 1_800_000_000.0

    def __call__(self):
        return self.t


@pytest.fixture()
def clock(monkeypatch):
    c = Clock()
    monkeypatch.setattr(sm.time, "time", c)
    return c


def info(name):
    return dict(company_id=name.lower().replace(" ", "-"), company_name=name, verified=True,
                template=dict(sector_id="manufacturing"))


def run(coro):
    return asyncio.run(coro)


def connect(m: ShowManager, screens=None):
    for d in DISPLAYS:
        if screens is None or d["screen"] in screens:
            m.clients[FakeSocket()] = dict(role="display", screen=d["screen"], employee=None)
            m.last_seen[d["screen"]] = sm.time.time()


def disconnect(m: ShowManager, screen):
    for ws, meta in list(m.clients.items()):
        if meta.get("screen") == screen:
            m.clients.pop(ws)


def heartbeat(m: ShowManager):
    for meta in m.clients.values():
        if meta.get("screen"):
            m.last_seen[meta["screen"]] = sm.time.time()


def check_invariants(m: ShowManager):
    """At most one visitor per station, at most one station per visitor, and both sides agree."""
    owners = [st["owner"] for st in m.stations.values() if st["owner"]]
    assert len(owners) == len(set(owners)), m.stations
    for k, st in m.stations.items():
        if st["owner"]:
            assert m.sessions[st["owner"]]["station"] == k
    for s in m.sessions.values():
        held = [k for k, st in m.stations.items() if st["owner"] == s["session_id"]]
        assert len(held) <= 1
        assert (s.get("station") in held) if held else s.get("station") in (None,) or s["state"] in sm.TERMINAL


def where(m: ShowManager):
    return {k: (m.sessions[st["owner"]]["company_name"] if st["owner"] else None) for k, st in m.stations.items()}


async def tick(m, clock, seconds=0.0, step=1.0):
    """Let `seconds` pass in steps (displays keep pinging), checking the invariants after every step."""
    end = clock.t + seconds
    while True:
        heartbeat(m)
        await m.step()
        check_invariants(m)
        if clock.t >= end:
            break
        clock.t = min(end, clock.t + step)


@pytest.fixture()
def m(tmp_path, clock):
    mgr = ShowManager(storage_dir=str(tmp_path))
    connect(mgr)
    return mgr


async def introduce(m, clock, sid, name, emp=None):
    """Identified on the laptop and introduced (Welcome + Phase 0, 20 s), as the visitor application does."""
    await m.register(sid, info(name), ADMIN)
    if emp:
        await m.claim(sid, emp)
    await m.intro_start(sid, DUR, ADMIN)
    await tick(m, clock, INTRO + 0.1)


async def submit_feedback(m, sid):
    await m.feedback_done(sid, m.stations[6]["generation"])


def test_timeline_maths():
    assert ShowManager.stage_at(SPLIT, 0) == (0, 0)
    i, t = ShowManager.stage_at(SPLIT, 26.4)
    assert i == 1 and abs(t - 0.4) < 1e-9
    i, t = ShowManager.stage_at(SPLIT, 45.4)
    assert i == 2 and abs(t - 0.4) < 1e-9
    assert ShowManager.stage_at(SPLIT, sum(SPLIT) + 0.01)[0] == 7
    s = dict(started_at=100.0, paused_at=None, paused_total=5.0, base=35.0)
    assert ShowManager.film_t(s, now=150.0) == pytest.approx(80.0)
    s["paused_at"] = 130.0
    assert ShowManager.film_t(s, now=999.0) == pytest.approx(60.0)


def test_stations_are_pc1_to_pc6_with_fixed_phases():
    assert [(d["pc"], d["stage"], d["phase"], d["screen"]) for d in DISPLAYS] == [
        (1, 1, "Phase 1", "phase-1"), (2, 2, "Phase 2", "phase-2"), (3, 3, "Phase 3", "phase-3"),
        (4, 4, "Phase 4", "phase-4"), (5, 5, "Phase 5", "phase-5"), (6, 6, "Phase 6", "phase-6")]
    assert STATIONS == [1, 2, 3, 4, 5, 6] and sm.LAST == 6 and sm.FEEDBACK_SCREEN == "phase-6"
    assert [sm.phase_of_station(k) for k in STATIONS] == [1, 2, 3, 4, 5, 6] and sm.phase_of_station(None) is None


def test_the_film_is_split_at_the_start_of_phase_1():
    # Round 14: the film has one scene per screen; an older six-scene film is still cut where Phase 1 begins
    assert sm.split_film(DUR) == SPLIT and sum(sm.split_film(DUR)) == 180.0
    assert sm.split_film([45.0, 27.0, 27.0, 27.0, 27.0, 27.0]) == SPLIT
    for bad in ([35.0, 27.0, 27.0], [21.0, 27.0, 27.0, 27.0, 27.0, 27.0], []):
        with pytest.raises(ValueError):
            sm.split_film(bad)


def test_film_timing_is_the_approved_180_seconds():
    from app.core.config import settings
    from app.services.presentation_director import master_template as mt
    assert (settings.FILM_WELCOME_SECONDS, settings.FILM_PHASE0_SECONDS, settings.FILM_PHASE1_SECONDS,
            settings.FILM_DISPLAY_PHASE_SECONDS) == (8.0, 18.0, 19.0, 27.0)
    assert mt.STAGE_SECONDS == [26.0, 19.0, 27.0, 27.0, 27.0, 27.0, 27.0] and mt.FILM_SECONDS == 180.0


def test_scenario_a_two_visitors_on_two_stations(m, clock):
    async def go():
        await introduce(m, clock, "cri", "CRI", E1)
        assert where(m)[1] == "CRI" and m.laptop["owner"] is None  # PC1 at once; the laptop is free
        await m.register("thr", info("Thriveni"), ADMIN)
        await m.claim("thr", E2)
        await m.intro_start("thr", DUR, ADMIN)
        await tick(m, clock, P1 + 0.2)  # CRI's Phase 1 ends while Thriveni is still on the laptop
        assert where(m) == {1: None, 2: "CRI", 3: None, 4: None, 5: None, 6: None}
        await tick(m, clock, INTRO - P1)  # Thriveni finishes Phase 0: PC1 is free -> Phase 1 at once
        assert where(m) == {1: "Thriveni", 2: "CRI", 3: None, 4: None, 5: None, 6: None}
        snap = m.snapshot()
        st = {s["station"]: s for s in snap["stations"]}
        assert st[1]["state"] == "PLAYING" and st[1]["employee_id"] == "NKL2" and st[1]["phase"] == "Phase 1"
        assert st[2]["state"] == "PLAYING" and st[2]["employee_id"] == "NKL1" and st[2]["phase"] == "Phase 2"
        assert [st[k]["state"] for k in (3, 4, 5, 6)] == ["AVAILABLE"] * 4
        thr = m.public(m.sessions["thr"], clock.t)
        cri = m.public(m.sessions["cri"], clock.t)
        assert thr["stage"] == 1 and thr["station"] == 1 and cri["stage"] == 2 and cri["station"] == 2
        # their timers are independent: each has its own remaining time in its own phase
        assert 0 < thr["remaining"] <= P1 and 0 < cri["remaining"] <= P and thr["remaining"] != cri["remaining"]

    run(go())


async def introduce_when_allowed(m, clock, sid, name, emp=None, limit=600):
    """B's Phase 0 waits for the lock (the visitor ahead far enough on): asked again every second, like the touch
    screen does. Returns the phase the visitor ahead was on when it started."""
    await m.register(sid, info(name), ADMIN)
    if emp:
        await m.claim(sid, emp)
    for _ in range(limit):
        try:
            await m.intro_start(sid, DUR, ADMIN)
            return
        except sm.ShowConflict:
            await tick(m, clock, 1)
    raise AssertionError(f"{name}'s Phase 0 never started")


def test_phase_1_opens_when_the_visitor_ahead_reaches_the_entry_phase(m, clock, tmp_path):
    """Nobody (scheduler, employee, admin's Start anyway) starts Phase 1 for the next visitor until the visitor ahead
    has reached the entry phase; the admin can change that phase, and it is kept over a restart."""
    async def go():
        with pytest.raises(sm.ShowForbidden):
            await m.set_entry_phase(3, E1)  # not an employee's setting
        with pytest.raises(sm.ShowError):
            await m.set_entry_phase(9, ADMIN)
        await m.set_entry_phase(3, ADMIN)
        assert m.snapshot()["entry_phase"] == 3
        await introduce(m, clock, "cri", "CRI", E1)
        await introduce_when_allowed(m, clock, "thr", "Thriveni", E2)
        assert m.sessions["cri"]["station"] >= 2, "Phase 0 opens when the visitor ahead reaches Phase 2 (gap 2)"
        for _ in range(300):
            if m.sessions["thr"].get("station") == 1:
                break
            if m.sessions["thr"]["state"] == sm.WAITING and m.sessions["thr"].get("want") == 1:
                with pytest.raises(sm.ShowConflict):
                    await m.play("thr", ADMIN, True)  # not even the admin's Start anyway
            await tick(m, clock, 1)
        assert m.sessions["thr"].get("station") == 1
        assert m.sessions["cri"]["station"] >= 3 or m.sessions["cri"]["state"] == sm.WAITING
        assert ShowManager(storage_dir=str(tmp_path)).entry_phase == 3

    run(go())


def test_changing_the_entry_phase_lets_the_waiting_visitor_in(m, clock):
    async def go():
        await m.set_entry_phase(6, ADMIN)
        await introduce(m, clock, "cri", "CRI", E1)
        await m.register("thr", info("Thriveni"), ADMIN)
        with pytest.raises(sm.ShowConflict):
            await m.intro_start("thr", DUR, ADMIN)
        await m.set_entry_phase(2, ADMIN)
        await m.intro_start("thr", DUR, ADMIN)
        assert m.sessions["thr"]["state"] == sm.INTRO_PLAYING

    run(go())


def test_a_visitor_waits_on_its_station_until_the_next_is_free(m, clock):
    """Release only after the next allocation: Thriveni keeps PC1 (phase done, nothing interrupted) while CRI is
    paused on PC2; the visitor behind waits for PC1; when CRI moves on, everybody shifts in one step."""
    async def go():
        await introduce(m, clock, "cri", "CRI", E1)
        await tick(m, clock, P1 + 0.1)
        assert m.sessions["cri"]["station"] == 2
        await m.pause("cri", E1)  # CRI held on PC2 (its employee is explaining)
        await introduce(m, clock, "thr", "Thriveni", E2)
        await tick(m, clock, P1 + 0.5)
        thr = m.sessions["thr"]
        assert thr["state"] == sm.WAITING and thr["want"] == 2 and thr["station"] == 1  # still holds PC1
        assert {s["station"]: s["state"] for s in m.snapshot()["stations"]}[1] == "COMPLETED"
        await introduce(m, clock, "lg", "LG")
        assert m.sessions["lg"]["state"] == sm.WAITING and m.sessions["lg"]["want"] == 1
        assert m.public(m.sessions["lg"], clock.t)["queue_position"] == 1
        await m.resume("cri", E1)
        await tick(m, clock, 30)
        assert where(m)[3] == "CRI" and where(m)[2] == "Thriveni" and where(m)[1] == "LG"

    run(go())


def test_scenario_b_six_visitors_flow_through_in_order(m, clock):
    names = ["CRI", "Thriveni", "LG", "TCS", "Aqua", "KaarTech"]
    finished = []

    async def go():
        for i, n in enumerate(names):
            await m.register(n, info(n), ADMIN)
            await m.claim(n, {"id": f"NKL{i + 1}", "admin": False})
        for n in names:  # one introduction at a time on the laptop
            await m.intro_start(n, DUR, ADMIN)
            await tick(m, clock, INTRO + 1, step=1.0)
        for _ in range(400):
            await tick(m, clock, 1.0)
            fb = m.stations[6]["owner"]
            if fb and m.sessions[fb]["state"] == sm.FEEDBACK:
                finished.append(fb)
                await submit_feedback(m, fb)
                check_invariants(m)
            if all(m.sessions[n]["state"] == sm.COMPLETED for n in names):
                break
        assert finished == names  # nobody skipped, duplicated or out of order
        assert all(m.stations[k]["owner"] is None for k in STATIONS)
        for n in names:  # each saw every station once, in order
            got = [h["station"] for h in m.sessions[n]["history"] if h["type"] == "STATION_ALLOCATED"]
            assert got == [1, 2, 3, 4, 5, 6], (n, got)

    run(go())


def test_scenario_c_employee_isolation_and_admin_override(m, clock):
    async def go():
        await introduce(m, clock, "cri", "CRI", E1)
        await tick(m, clock, P1 + 0.1)
        await introduce(m, clock, "thr", "Thriveni", E2)
        for emp, other in ((E1, "thr"), (E2, "cri")):
            for call in (lambda: m.pause(other, emp), lambda: m.goto(other, 9, emp), lambda: m.release(other, emp)):
                with pytest.raises(sm.ShowForbidden):
                    await call()
        await m.pause("cri", E1, explain=True)  # pauses only CRI, never its station's next visitor or Thriveni
        assert m.sessions["cri"]["state"] == sm.PAUSED and m.sessions["thr"]["state"] == sm.PRESENTING
        held = ShowManager.film_t(m.sessions["cri"])
        await tick(m, clock, 10)
        assert ShowManager.film_t(m.sessions["cri"]) == pytest.approx(held)
        await m.resume("cri", E1)
        await m.pause("thr", ADMIN)  # the admin controls everyone
        await m.resume("thr", ADMIN)
        await m.assign("thr", "NKL3", ADMIN)
        with pytest.raises(sm.ShowForbidden):
            await m.pause("thr", E2)

    run(go())


def test_scenario_d_simultaneous_completions_never_double_allocate(m, clock):
    async def go():
        await introduce(m, clock, "a", "A")
        await tick(m, clock, P1 + P + 0.1)  # A on PC3
        await introduce(m, clock, "b", "B")
        await m.register("c", info("C"), ADMIN)
        await m.intro_start("c", DUR, ADMIN)
        # during B's 20 s introduction A stayed on PC3; B is on PC1. Now A (PC3) and B (PC1) end their phases in
        # the same tick while C finishes its introduction too
        assert where(m) == {1: "B", 2: None, 3: "A", 4: None, 5: None, 6: None}
        m.sessions["a"]["started_at"] = clock.t - (P + 0.5)
        m.sessions["b"]["started_at"] = clock.t - (P1 + 0.5)
        m.sessions["c"]["started_at"] = clock.t - (INTRO + 0.5)
        await m.step()
        check_invariants(m)
        assert where(m) == {1: "C", 2: "B", 3: None, 4: "A", 5: None, 6: None}
        # repeated commands: the same Next twice moves one phase only; repeated feedback completes once
        await m.goto("a", 5, ADMIN, from_stage=4)
        await m.goto("a", 5, ADMIN, from_stage=4)
        check_invariants(m)
        assert m.sessions["a"]["station"] == 5
        for k in (5, 6):
            await m.goto("a", k + 1, ADMIN, from_stage=k)
        assert m.sessions["a"]["state"] == sm.FEEDBACK and m.sessions["a"]["station"] == 6
        gen = m.stations[6]["generation"]
        await m.feedback_done("a", gen)
        await m.feedback_done("a", gen)
        assert m.sessions["a"]["state"] == sm.COMPLETED and m.stations[6]["generation"] == gen + 1
        with pytest.raises(sm.ShowError):
            await m.feedback_done("b", gen)  # a stale generation never acts on another visitor

    run(go())


def test_scenario_e_offline_station_does_not_freeze_the_pipeline(m, clock):
    async def go():
        await introduce(m, clock, "a", "A")
        await tick(m, clock, P1 + 0.1)  # A on PC2
        disconnect(m, "phase-3")  # PC3 drops off the network
        await introduce(m, clock, "b", "B")  # meanwhile B takes PC1
        assert where(m)[1] == "B" and where(m)[2] == "A"
        await tick(m, clock, 28)  # A finishes Phase 2, B finishes Phase 1
        st = {s["station"]: s for s in m.snapshot()["stations"]}
        assert st[3]["state"] == "OFFLINE" and st[3]["owner"] is None
        a = m.sessions["a"]
        assert a["state"] == sm.WAITING and a["want"] == 3 and a["station"] == 2  # waits on PC2, not lost
        assert m.sessions["b"]["state"] == sm.WAITING and m.sessions["b"]["want"] == 2  # B finished PC1, waits behind
        with pytest.raises(sm.ShowConflict, match="offline"):
            await m.play("a", ADMIN)
        connect(m, ["phase-3"])
        await tick(m, clock, 0.5)
        assert where(m)[3] == "A" and where(m)[2] == "B"  # PC3 rejoins scheduling by itself

    run(go())


def test_admin_start_anyway_on_an_offline_station(m, clock):
    async def go():
        disconnect(m, "phase-1")
        await introduce(m, clock, "a", "A")
        assert m.sessions["a"]["state"] == sm.WAITING and m.sessions["a"]["want"] == 1
        with pytest.raises(sm.ShowForbidden):
            await m.play("a", E1, force=True)
        await m.play("a", ADMIN, force=True)
        assert where(m)[1] == "A"
        seq = m.seq
        await m.play("a", ADMIN, force=True)  # repeated: no change, no error
        assert m.seq == seq

    run(go())


def test_scenario_f_feedback_on_pc6_releases_only_pc6(m, clock):
    async def go():
        await introduce(m, clock, "a", "A", E1)
        await tick(m, clock, P1 + P * 4 + 0.5)  # A on PC6
        assert where(m)[6] == "A"
        await introduce(m, clock, "b", "B", E2)
        await tick(m, clock, P1 + 0.5)
        assert m.sessions["a"]["state"] == sm.FEEDBACK and where(m)[6] == "A"
        b_station = m.sessions["b"]["station"]
        assert b_station is not None and m.sessions["b"]["state"] == sm.PRESENTING  # unaffected by A's feedback
        await submit_feedback(m, "a")
        assert m.sessions["a"]["state"] == sm.COMPLETED and m.sessions["a"]["feedback"] == "submitted"
        assert m.stations[6]["owner"] is None and m.sessions["b"]["station"] == b_station

    run(go())


def test_scenario_g_restart_interrupts_running_keeps_waiting_and_recovers(tmp_path, clock):
    async def go():
        a = ShowManager(storage_dir=str(tmp_path))
        connect(a)
        await introduce(a, clock, "on", "OnPC2", E1)
        await tick(a, clock, P1 + 0.1)
        assert a.sessions["on"]["station"] == 2
        await a.pause("on", E1)  # held on PC2
        await introduce(a, clock, "w", "Waiting", E2)
        await tick(a, clock, P1 + 0.5)  # W finished PC1 and waits for PC2
        await a.register("q", info("Queued"), ADMIN)

        b = ShowManager(storage_dir=str(tmp_path))  # the backend restarted
        connect(b)
        on, w, q = b.sessions["on"], b.sessions["w"], b.sessions["q"]
        assert on["state"] == sm.INTERRUPTED and on["interrupted_station"] == 2 and on["employee_id"] == "NKL1"
        assert w["state"] == sm.WAITING and w["want"] == 2 and w["station"] is None  # keeps its place in line
        assert q["state"] == sm.QUEUED and all(st["owner"] is None for st in b.stations.values())
        await tick(b, clock, 0.5)
        assert where(b)[2] == "Waiting"  # the waiting visitor moves on; the interrupted one never restarts itself
        assert on["state"] == sm.INTERRUPTED
        with pytest.raises(sm.ShowForbidden):
            await b.recover("on", E1)
        await b.recover("on", ADMIN)
        assert on["state"] == sm.WAITING and on["want"] == 2  # its Phase 2 replays when PC2 is free
        await tick(b, clock, P + 0.5)
        assert where(b)[2] == "OnPC2" and where(b)[3] == "Waiting"

    run(go())


def test_station_reset_and_reset_all(m, clock):
    async def go():
        await introduce(m, clock, "a", "A")
        await tick(m, clock, P1 + 0.1)
        await introduce(m, clock, "b", "B")
        assert where(m)[1] == "B" and where(m)[2] == "A"
        with pytest.raises(sm.ShowForbidden):
            await m.reset_station(2, E1)
        k = m.sessions["a"]["station"]
        await m.reset_station(k, ADMIN)
        assert m.sessions["a"]["state"] == sm.INTERRUPTED and where(m)[1] == "B" and m.stations[k]["owner"] is None
        await m.reset_all(ADMIN)
        assert all(st["owner"] is None for st in m.stations.values())
        assert m.sessions["b"]["state"] == sm.INTERRUPTED

    run(go())


def test_a_late_intro_start_is_a_no_op(m, clock):
    async def go():
        await introduce(m, clock, "a", "A")
        seq = m.seq
        await m.intro_start("a", DUR, ADMIN)  # e.g. the laptop picked the visitor up just as its introduction ended
        assert m.seq == seq and m.sessions["a"]["station"] == 1

    run(go())


def test_queue_reorder_and_skip_within_a_station_line(m, clock):
    async def go():
        disconnect(m, "phase-1")
        for n in ("x", "y", "z"):
            await introduce(m, clock, n, n.upper())
        assert [s["session_id"] for s in m.queue(1)] == ["x", "y", "z"]
        await m.move("z", -1, ADMIN)
        assert [s["session_id"] for s in m.queue(1)] == ["x", "z", "y"]
        await m.skip("x", ADMIN)
        assert [s["session_id"] for s in m.queue(1)] == ["z", "y", "x"]
        connect(m, ["phase-1"])
        await tick(m, clock, 0.2)
        assert where(m)[1] == "Z"

    run(go())


def test_employee_ids_are_configurable(tmp_path):
    (tmp_path / "employees.json").write_text(json.dumps([dict(id=f"emp{i}", name=f"Employee {i}") for i in range(1, 7)]))
    m1 = ShowManager(storage_dir=str(tmp_path))
    assert m1.employee_ids() == [f"NKL{i}" for i in range(1, 7)]
    (tmp_path / "employees.json").write_text(json.dumps([dict(id="NKL7", name="Asha"), dict(id="BOSS", name="Lead", admin=True)]))
    m2 = ShowManager(storage_dir=str(tmp_path))
    assert m2.employee_ids() == ["NKL7", "BOSS"] and m2.find_employee("nkl7") == "NKL7" and m2.is_admin_id("BOSS")


def test_state_saved_by_the_group_lock_version_is_read(tmp_path):
    (tmp_path / "state.json").write_text(json.dumps(dict(seq=5, event_id=5, displays=dict(owner="x", generation=7), sessions=[
        dict(session_id="r", company_name="R", state="READY_FOR_DISPLAYS", queue_pos=1, durations=DUR, intro_done_at=1.0),
        dict(session_id="p", company_name="P", state="PRESENTING", queue_pos=2, durations=DUR, started_at=1.0, base=35.0,
             paused_total=0.0, stage=2)])))
    m = ShowManager(storage_dir=str(tmp_path))
    assert m.sessions["r"]["state"] == sm.WAITING and m.sessions["r"]["want"] == 1
    assert m.sessions["p"]["state"] == sm.INTERRUPTED and all(st["generation"] > 7 for st in m.stations.values())


def test_state_saved_by_the_five_pc_layout_is_moved_to_six_pcs(tmp_path, clock):
    """Old state.json (no `layout`): PC k played Phase k+1 and the laptop Phase 0-1. Loaded on six PCs, every visitor
    keeps its phase: station / want shift by one, Phase 1 counts as done, and the film is split into seven lengths."""
    (tmp_path / "state.json").write_text(json.dumps(dict(seq=9, event_id=9, stations={
        str(k): dict(owner="p" if k == 1 else None, generation=10 * k, since=None) for k in range(1, 6)}, sessions=[
        dict(session_id="w", company_name="W", state="WAITING", queue_pos=1, durations=DUR, intro_done_at=1.0,
             station=None, want=2, phases_done=[1]),
        dict(session_id="p", company_name="P", state="PRESENTING", queue_pos=2, durations=DUR, intro_done_at=1.0,
             station=1, want=None, phases_done=[], started_at=clock.t - 5.0, base=35.0, paused_total=0.0, stage=1,
             segment="station")])))
    m = ShowManager(storage_dir=str(tmp_path))
    w, p = m.sessions["w"], m.sessions["p"]
    assert w["state"] == sm.WAITING and w["want"] == 3 and w["station"] is None and w["phases_done"] == [1, 2]
    assert p["state"] == sm.INTERRUPTED and p["interrupted_station"] == 2 and p["interrupted_stage"] == 2
    assert p["phases_done"] == [1]
    assert w["durations"] == SPLIT and p["durations"] == SPLIT
    assert sorted(m.stations) == STATIONS and all(st["owner"] is None for st in m.stations.values())
    assert m.stations[2]["generation"] == 11 and m.stations[6]["generation"] == 51  # old PC1 / PC5, moved on

    async def go():
        connect(m)
        await tick(m, clock, 0.2)
        assert where(m)[3] == "W"  # its Phase 3, as before the update
        await m.recover("p", ADMIN)  # back in line for PC2 (its Phase 2), which is free: it starts at once
        assert p["state"] == sm.PRESENTING and p["station"] == 2 and p["want"] is None
        await tick(m, clock, 0.2)
        assert where(m)[2] == "P" and m.public(p, clock.t)["stage_title"].startswith("Phase 2")
        m._save()
        assert json.loads((tmp_path / "state.json").read_text())["layout"] == sm.LAYOUT
        again = ShowManager(storage_dir=str(tmp_path))  # saved on the new layout: read without shifting again
        assert again.sessions["w"]["interrupted_station"] == 3 and again.sessions["p"]["interrupted_station"] == 2

    run(go())


# ---------------------------------------------------------------------- API (real presentation preparation)

def _prepared_session(client, name="CRI Pumps"):
    sid = client.post("/api/v1/visitor/session/start", json={}).json()["session_id"]
    comp = client.get("/api/v1/visitor/company/resolve", params={"q": name}).json().get("company") or {}
    client.post("/api/v1/visitor/company/confirm", json={"session_id": sid, "company_id": comp.get("id"), "company_name": name})
    assert client.post("/api/v1/visitor/presentation/prepare", json={"session_id": sid}).json()["ready"]
    return sid


@pytest.fixture()
def client(tmp_path, monkeypatch):
    from app.services.lead_service import lead_service
    mgr = ShowManager(storage_dir=str(tmp_path))
    monkeypatch.setattr(sm, "show_manager", mgr)
    (tmp_path / "feedback").mkdir()
    monkeypatch.setattr(lead_service, "feedback_dir", str(tmp_path / "feedback"))
    with TestClient(app, client=("127.0.0.1", 50000)) as c:  # requests arrive through the laptop's own proxy (Vite)
        yield c


def test_api_authorisation_and_station_flow(client):
    sid = _prepared_session(client)
    assert client.post("/api/v1/show/register", json={"session_id": sid}, headers=PHONE).status_code == 200
    assert client.post("/api/v1/show/intro", json={"session_id": sid, "durations": DUR}, headers=PHONE).status_code == 403
    r = client.post("/api/v1/show/intro", json={"session_id": sid, "durations": DUR}, headers=LAPTOP)
    assert r.status_code == 200, r.text
    assert len(r.json()["stations"]) == 6 and r.json()["laptop"]["owner"] == sid

    nkl1 = dict(PHONE, **{"X-Nebula-Employee": "nkl1"})
    nkl2 = dict(PHONE, **{"X-Nebula-Employee": "NKL2"})
    assert client.post("/api/v1/show/claim", json={"session_id": sid}, headers=nkl1).status_code == 200
    assert client.post("/api/v1/show/claim", json={"session_id": sid}, headers=nkl2).status_code == 409
    assert client.post("/api/v1/show/pause", json={"session_id": sid}, headers=nkl2).status_code == 403
    assert client.post("/api/v1/show/stations/reset", json={"station": 1}, headers=nkl1).status_code == 403
    assert client.get("/api/v1/show/history", headers=nkl1).status_code == 403

    # Next ends the introduction; no PC is connected here, so the visitor waits for PC1 with the reason given
    client.post("/api/v1/show/goto", json={"session_id": sid, "stage": 1, "from_stage": 0}, headers=nkl1)
    st = client.get("/api/v1/show/state").json()
    v = next(x for x in st["sessions"] if x["session_id"] == sid)
    assert v["state"] == "WAITING" and v["waiting_for_phase"] == 1 and v["queue_position"] == 1
    pc1 = st["stations"][0]
    assert pc1["state"] == "OFFLINE" and pc1["next"] == sid and "Display PC 1" in pc1["blocked"]
    assert client.post("/api/v1/show/play", json={"session_id": sid, "force": True}, headers=nkl1).status_code == 403
    r = client.post("/api/v1/show/play", json={"session_id": sid, "force": True}, headers=LAPTOP)  # admin: start anyway
    assert r.status_code == 200 and r.json()["stations"][0]["owner"] == sid
    # through the stations with Next (each next station is offline: the admin starts it anyway)
    for k in range(1, 6):
        client.post("/api/v1/show/goto", json={"session_id": sid, "stage": k + 1, "from_stage": k}, headers=nkl1)
        assert client.post("/api/v1/show/play", json={"session_id": sid, "force": True}, headers=LAPTOP).status_code == 200
    client.post("/api/v1/show/goto", json={"session_id": sid, "stage": 7, "from_stage": 6}, headers=nkl1)
    st = client.get("/api/v1/show/state").json()
    assert st["stations"][5]["station"] == 6 and st["stations"][5]["owner"] == sid
    gen = st["stations"][5]["generation"]
    assert next(x for x in st["sessions"] if x["session_id"] == sid)["state"] == "FEEDBACK"
    assert client.post("/api/v1/show/feedback", json={"session_id": sid, "generation": gen - 1}).status_code == 400
    assert client.post("/api/v1/visitor/feedback", json={"session_id": sid, "overall_rating": 5, "interest_level": "high"}).status_code == 200
    r = client.post("/api/v1/show/feedback", json={"session_id": sid, "generation": gen})
    assert r.status_code == 200 and all(s["owner"] is None for s in r.json()["stations"])
    row = next(x for x in client.get("/api/v1/show/history", headers=LAPTOP).json()["sessions"] if x["session_id"] == sid)
    assert row["state"] == "COMPLETED" and row["feedback_records"][0]["overall_rating"] == 5


def test_api_websocket_station_online_offline(client):
    with client.websocket_connect("/api/v1/show/ws?role=display&screen=phase-4") as ws:
        first = ws.receive_json()
        assert first["type"] == "STATE" and len(first["stations"]) == 6
        msg = ws.receive_json()
        while msg.get("type") != "STATION_ONLINE":
            msg = ws.receive_json()
        assert msg["event"]["station"] == 4 and msg["stations"][3]["state"] == "AVAILABLE"
        ws.send_json({"type": "ping", "t0": 1.0})
        pong = ws.receive_json()
        while pong.get("type") != "pong":
            pong = ws.receive_json()
        assert pong["t0"] == 1.0
    with client.websocket_connect("/api/v1/show/ws?role=employee&employee=nkl2") as ws:
        ws.receive_json()
        msg = ws.receive_json()
        while msg.get("type") != "EMPLOYEES":
            msg = ws.receive_json()
        assert next(e for e in msg["employees"] if e["id"] == "NKL2")["online"]


# ---------------------------------------------------------------------- company profile at identification

def test_company_profile_from_stored_records(client):
    comp = client.get("/api/v1/visitor/company/resolve", params={"q": "CRI Pumps"}).json()["company"]
    p = client.get("/api/v1/visitor/company/profile", params={"company_id": comp["id"], "name": "CRI Pumps"}).json()
    assert p["status"] == "ready" and p["verified"] and not p["generic"]
    assert p["greeting"].startswith("Welcome! You're from CRI Pumps. CRI Pumps operates in ")
    assert {s["kind"] for s in p["sources"]} >= {"directory", "knowledge_base"}


def test_company_profile_uses_the_official_website_when_records_are_thin(client, monkeypatch, tmp_path):
    from app.services import company_profile as cp
    monkeypatch.setattr(cp, "CACHE_DIR", str(tmp_path / "profiles"))
    calls = []
    monkeypatch.setattr(cp, "_fetch_in_background", lambda cid, url: calls.append(url))
    comp = client.get("/api/v1/visitor/company/resolve", params={"q": "LG Electronics"}).json()["company"]
    p = client.get("/api/v1/visitor/company/profile", params={"company_id": comp["id"], "name": "LG Electronics"}).json()
    assert p["status"] == "partial" and calls and "lg.com" in calls[0]
    page = '<html><head><meta name="description" content="Explore consumer electronics &amp; home appliances from LG."></head></html>'
    import os
    os.makedirs(cp.CACHE_DIR, exist_ok=True)
    with open(cp._cache_path(comp["id"]), "w", encoding="utf-8") as fh:
        json.dump(dict(ok=True, description=cp._extract_description(page), url="https://www.lg.com/in"), fh)
    p = client.get("/api/v1/visitor/company/profile", params={"company_id": comp["id"], "name": "LG Electronics"}).json()
    assert p["status"] == "ready" and p["what_it_does"].startswith("Explore consumer electronics")


def test_company_profile_unknown_company_is_generic_and_unverified(client):
    p = client.get("/api/v1/visitor/company/profile", params={"name": "Zyxqv Works"}).json()
    assert p["generic"] and not p["verified"] and p["sources"] == []


def test_a_device_calling_the_backend_directly_cannot_claim_to_be_the_laptop():
    # Final round: LAN pages may call the backend directly (backendUrl.ts; backend on 0.0.0.0). The forwarded address is
    # believed only from the laptop's own proxy: a phone that sends "X-Forwarded-For: 127.0.0.1" itself is no admin.
    from app.api.v1.show import actor_of

    class _Req:
        def __init__(self, peer, fwd=None):
            self.client = type("C", (), {"host": peer})()
            self.headers = {"x-forwarded-for": fwd} if fwd else {}

    assert actor_of(_Req("127.0.0.1", "127.0.0.1"))["admin"]  # the laptop's browser through Vite
    assert not actor_of(_Req("127.0.0.1", "192.168.1.50"))["admin"]  # a phone through Vite
    assert not actor_of(_Req("192.168.1.50", "127.0.0.1"))["admin"]  # a phone calling :8000 directly, header forged
    assert not actor_of(_Req("192.168.1.50"))["admin"]


def test_a_restart_starts_clean_by_default(tmp_path, clock, monkeypatch):
    async def go():
        a = ShowManager(storage_dir=str(tmp_path))
        connect(a)
        await a.register("q", info("Queued"), ADMIN)
        assert "q" in a.sessions
        monkeypatch.delenv("SHOW_KEEP_VISITORS")
        b = ShowManager(storage_dir=str(tmp_path))  # the backend restarted
        assert b.sessions == {}, "no visitor comes back after a restart"
        assert all(b.stations[k]["generation"] > a.stations[k]["generation"] for k in b.stations)
    run(go())


def test_the_lock_holds_at_every_phase_three_phases_apart(m, clock):
    """entry_phase 4: the visitor behind starts Phase 1 when the one ahead reaches Phase 4, Phase 2 when it reaches
    Phase 5, Phase 3 when it reaches Phase 6, and Phase 4 only when it has left the tunnel."""
    def at(sid):
        s = m.sessions[sid]
        return s.get("station") if s["state"] in (sm.PRESENTING, sm.PAUSED) else None

    async def go():
        await m.set_entry_phase(4, ADMIN)
        await introduce(m, clock, "cri", "CRI", E1)
        await introduce_when_allowed(m, clock, "thr", "Thriveni", E2)
        assert m.sessions["cri"]["station"] >= 3, "Phase 0 opens when the visitor ahead reaches Phase 3"
        seen = []
        for _ in range(2000):
            a, b = at("cri"), at("thr")
            if b is not None and (not seen or seen[-1][1] != b):
                seen.append((a, b))
            if b is not None and a is not None:
                assert a >= b + 3, f"Thriveni on Phase {b} while CRI is on Phase {a}"
            if b == 4:
                break
            await tick(m, clock, 1)
        assert [b for _, b in seen] == [1, 2, 3, 4], seen
        assert seen[0][0] == 4 and seen[1][0] == 5 and seen[2][0] == 6
        assert seen[3][0] is None, "Phase 4 only once CRI has left the tunnel"

    run(go())


def test_robot_phases_last_the_robot_cabin_time(m, clock):
    """With the robots connected, Phases 1-5 (the robot stations) last tunnel_phase_seconds (27 s)."""
    class Link:
        connected = False
        positions = {}

        def ensure_running(self):
            pass

        def view(self):
            return dict(enabled=True, connected=False, positions={})

    async def go():
        m.tunnel = Link()
        m.tunnel_phase_seconds = 27.0
        await introduce(m, clock, "cri", "CRI", E1)
        d = m.sessions["cri"]["durations"]
        assert d[1:6] == [27.0] * 5, d

    run(go())


def test_the_next_visitors_phase_0_waits_until_the_visitor_ahead_reaches_phase_3(m, clock):
    """entry_phase 4 (3 phases apart): B's Phase 0 on TV 1 starts only when A has reached Phase 3."""
    async def go():
        await m.set_entry_phase(4, ADMIN)
        await introduce(m, clock, "cri", "CRI", E1)
        await m.register("thr", info("Thriveni"), ADMIN)
        while m.sessions["cri"].get("station") != 3:
            if m.sessions["cri"].get("station") in (1, 2) or m.sessions["cri"]["state"] == sm.WAITING:
                with pytest.raises(sm.ShowConflict, match="reaches Phase 3"):
                    await m.intro_start("thr", DUR, ADMIN)
            await tick(m, clock, 1)
        await m.intro_start("thr", DUR, ADMIN)
        assert m.sessions["thr"]["state"] == sm.INTRO_PLAYING

    run(go())


def test_phase_6_on_the_laptop_holds_the_next_phase_0_until_the_laptop_is_free(m, clock):
    """Phase 6 on the laptop page (no TV 2): another visitor's Phase 0 waits while Phase 6 or its form is on it."""
    async def go():
        m.phase6_on_laptop = True
        await m.set_entry_phase(1, ADMIN)
        await introduce(m, clock, "a", "A", E1)
        await tick(m, clock, P1 + P * 4 + 0.5)  # A in Phase 6 on the laptop
        assert where(m)[6] == "A"
        await m.register("b", info("B"), ADMIN)
        with pytest.raises(sm.ShowConflict, match="finished Phase 6"):
            await m.intro_start("b", DUR, ADMIN)
        while m.sessions["a"]["state"] != sm.FEEDBACK:
            await tick(m, clock, 1)
        with pytest.raises(sm.ShowConflict, match="finished Phase 6"):  # the contact form is on the laptop too
            await m.intro_start("b", DUR, ADMIN)
        await submit_feedback(m, "a")
        await m.intro_start("b", DUR, ADMIN)
        assert m.sessions["b"]["state"] == sm.INTRO_PLAYING

    run(go())


def test_an_unanswered_contact_form_closes_by_itself(m, clock):
    async def go():
        m.feedback_timeout = 60.0
        await introduce(m, clock, "a", "A", E1)
        while m.sessions["a"]["state"] != sm.FEEDBACK:
            await tick(m, clock, 1)
        await tick(m, clock, 59)
        assert m.sessions["a"]["state"] == sm.FEEDBACK
        await tick(m, clock, 2)
        assert m.sessions["a"]["state"] == sm.COMPLETED and m.sessions["a"]["feedback"] == "closed"
        assert m.stations[6]["owner"] is None

    run(go())
