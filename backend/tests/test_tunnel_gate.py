"""Tunnel: robots M1-M6 hold six monitors. M1 is steady (never comes down); Phases 1-5 (PC1-PC5) are on M2-M6 and
Phase 6 has no robot. With the show controller configured, a visitor's phase there starts
only after the team member presses Bring down and the robot reports the monitor is down; when the film is over (or the
visitor leaves the station any other way) the controller is told to raise the monitor. Time is simulated."""
import asyncio

import pytest

from app.services import show_manager as sm
from app.services.show_manager import DISPLAYS, ShowManager
from app.services.tunnel_link import robot_of

DUR = [26.0, 19.0, 27.0, 27.0, 27.0, 27.0, 27.0]
INTRO, P1 = DUR[0], DUR[1]
ADMIN = sm.ADMIN
E1, E2 = {"id": "NKL1", "admin": False}, {"id": "NKL2", "admin": False}


class FakeSocket:
    async def send_json(self, _):
        return None


class FakeTunnel:
    """Stands in for tunnel_link.TunnelLink: records what the backend asks the controller."""

    def __init__(self, answer=None):
        self.connected = True
        self.positions = {f"M{k}": "up" for k in range(1, 7)}
        self.presents, self.raised = [], []
        self.answer = answer or {"ok": True}

    def view(self):
        return dict(enabled=True, connected=self.connected, positions={str(k): self.positions[robot_of(k)] for k in range(1, 6)})

    def ensure_running(self):
        pass

    async def present(self, k, seconds=None):
        self.presents.append(k)
        self.seconds = getattr(self, "seconds", []) + [seconds]
        return dict(self.answer)

    async def video_done(self, k):
        self.raised.append(k)

    async def visitor_done(self):
        self.done = getattr(self, "done", 0) + 1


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
    return dict(company_id=name.lower(), company_name=name, verified=True, template=dict(sector_id="manufacturing"))


def make(tmp_path, tunnel=True):
    m = ShowManager(storage_dir=str(tmp_path))
    for d in DISPLAYS:
        m.clients[FakeSocket()] = dict(role="display", screen=d["screen"], employee=None)
        m.last_seen[d["screen"]] = sm.time.time()
    if tunnel:
        m.tunnel = FakeTunnel()
    return m


async def tick(m, clock, seconds=0.0, step=1.0):
    end = clock.t + seconds
    while True:
        for meta in m.clients.values():
            m.last_seen[meta["screen"]] = sm.time.time()
        await m.step()
        if clock.t >= end:
            break
        clock.t = min(end, clock.t + step)


async def at_pc1(m, clock, sid="cri", name="CRI", emp=E1):
    await m.register(sid, info(name), ADMIN)
    await m.claim(sid, emp)
    await m.intro_start(sid, DUR, ADMIN)
    await tick(m, clock, INTRO + 0.1)
    return m.sessions[sid]


async def robot(m, k, *positions):
    for pos in positions:
        m.tunnel.positions[robot_of(k)] = pos
        await m.robot_moved(robot_of(k), pos)


def test_the_phase_waits_for_the_button_and_the_robot(tmp_path, clock):
    async def go():
        m = make(tmp_path)
        s = await at_pc1(m, clock)
        assert s["state"] == sm.PRESENTING and s["station"] == 1 and s["robot"] == "up"
        assert s["started_at"] is None and m.public(s, clock.t)["remaining"] is None
        await tick(m, clock, 60)  # nobody pressed: nothing starts, nothing ends
        assert s["state"] == sm.PRESENTING and s["started_at"] is None and m.stations[1]["owner"] == "cri"
        assert m.snapshot()["tunnel"]["enabled"] is True

        await m.bring_down("cri", E1)
        assert m.tunnel.presents == [1] and s["robot"] == "lowering" and s["started_at"] is None
        await m.bring_down("cri", E1)  # a second press changes nothing
        assert m.tunnel.presents == [1]

        await robot(m, 1, "lowering")
        assert s["started_at"] is None
        await robot(m, 1, "down")  # the monitor is in front of the visitor: the film starts now
        assert s["robot"] == "down" and s["started_at"] == clock.t
        assert m.film_t(s, clock.t) == pytest.approx(sum(DUR[:1]))  # the first frame of Phase 1

        await tick(m, clock, P1 - 1)
        assert s["state"] == sm.PRESENTING and m.tunnel.raised == []
        await tick(m, clock, 2)
        assert 1 in s["phases_done"]
        assert m.tunnel.raised == [1], "the controller is told to raise Phase 1's monitor (M2) once the phase is over"
        # PC2 was free: the visitor moved there at once, and waits for the button again
        assert s["state"] == sm.PRESENTING and s["station"] == 2 and s["robot"] == "up" and s["started_at"] is None
        await robot(m, 1, "raising", "up")
        await tick(m, clock, 5)
        assert m.tunnel.raised == [1]

    asyncio.run(go())


def test_only_the_visitors_own_employee_can_press_and_nothing_plays_before_it_is_down(tmp_path, clock):
    async def go():
        m = make(tmp_path)
        await at_pc1(m, clock)
        with pytest.raises(sm.ShowForbidden):
            await m.bring_down("cri", E2)
        with pytest.raises(sm.ShowError):
            await m.pause("cri", E1)
        with pytest.raises(sm.ShowError):
            await m.goto("cri", 1, E1, from_stage=1, action="restart")
        await m.bring_down("cri", ADMIN)  # the admin may press it too
        assert m.tunnel.presents == [1]

    asyncio.run(go())


def test_a_refusal_from_the_controller_is_explained_and_the_button_stays(tmp_path, clock):
    async def go():
        m = make(tmp_path)
        m.tunnel.answer = {"ok": False, "reason": "robot is not ready"}
        s = await at_pc1(m, clock)
        with pytest.raises(sm.ShowConflict, match="M2 cannot come down now: robot is not ready"):
            await m.bring_down("cri", E1)
        assert s["robot"] == "up"
        m.tunnel.connected = False
        m.tunnel.answer = {"ok": False, "reason": "the robot controller is not connected"}
        with pytest.raises(sm.ShowConflict, match="not connected"):
            await m.bring_down("cri", E1)

    asyncio.run(go())


def test_a_robot_that_does_not_come_down_lets_the_button_be_pressed_again(tmp_path, clock):
    async def go():
        m = make(tmp_path)
        s = await at_pc1(m, clock)
        await m.bring_down("cri", E1)
        await robot(m, 1, "lowering", "out")
        assert s["robot"] == "up" and s["started_at"] is None

    asyncio.run(go())


def test_a_monitor_that_reports_out_then_comes_down_still_plays_the_film(tmp_path, clock):
    """Seen at the exhibition (2026-12-07, Phase 2 / M3): Bring down, then ~2 s later the controller briefly reports
    the robot out (or up); the robot still reaches its cabin and turns Start video on, so the controller reports it
    down. The visitor's film must start then - not be dropped and the monitor sent back up."""
    async def go():
        m = make(tmp_path)
        s = await at_pc1(m, clock)
        await tick(m, clock, 20)  # the first visitor's Phase 1 has finished; the next waits at the cabinet
        await m.bring_down("cri", E1)
        await robot(m, 1, "lowering")
        await tick(m, clock, 2)
        await robot(m, 1, "out")  # the brief drop
        assert s["robot"] == "up" and s["started_at"] is None  # the button can be pressed again meanwhile
        await tick(m, clock, 3)
        await robot(m, 1, "down")  # the robot is in its cabin: Start video
        assert s["robot"] == "down" and s["started_at"] == clock.t, "the film starts once the monitor is down"
        assert m.tunnel.raised == [], "the monitor is not sent back up while the visitor's film plays"

    asyncio.run(go())


def test_a_monitor_down_for_a_visitor_who_never_pressed_goes_back_up(tmp_path, clock):
    """only Bring down starts a film: a monitor that comes down by itself (by hand on the robot) goes back up"""
    async def go():
        m = make(tmp_path)
        s = await at_pc1(m, clock)
        await robot(m, 1, "lowering", "down")
        assert s["robot"] == "up" and s["started_at"] is None
        assert m.tunnel.raised == [1]

    asyncio.run(go())


def test_next_while_down_raises_the_monitor(tmp_path, clock):
    async def go():
        m = make(tmp_path)
        s = await at_pc1(m, clock)
        await m.bring_down("cri", E1)
        await robot(m, 1, "lowering", "down")
        await tick(m, clock, 5)
        await m.goto("cri", 2, E1, from_stage=1, generation=m.stations[1]["generation"], action="next")
        await tick(m, clock, 0.1)
        assert m.tunnel.raised == [1]
        assert s["station"] == 2 and s["robot"] == "up"

    asyncio.run(go())


def test_a_monitor_that_arrives_down_for_nobody_goes_back_up(tmp_path, clock):
    async def go():
        m = make(tmp_path)
        await at_pc1(m, clock)
        await m.bring_down("cri", E1)
        await m.cancel("cri", ADMIN)  # removed while the monitor was on its way down
        await robot(m, 1, "lowering", "down")
        assert m.tunnel.raised == [1]

    asyncio.run(go())


def test_without_the_tunnel_controller_every_station_starts_by_itself(tmp_path, clock):
    async def go():
        m = make(tmp_path, tunnel=False)
        s = await at_pc1(m, clock)
        assert s["started_at"] is not None and s.get("robot") is None
        assert m.snapshot()["tunnel"]["enabled"] is False
        with pytest.raises(sm.ShowError, match="not at a tunnel cabinet"):
            await m.bring_down("cri", E1)
        await tick(m, clock, P1 + 1)
        assert s["station"] == 2 and s["started_at"] is not None

    asyncio.run(go())


def test_phases_1_to_5_use_robots_m2_to_m6_and_phase_6_plays_by_itself(tmp_path, clock):
    """M1 is the steady robot (never comes down); phase k is on robot M(k+1); Phase 6 has no robot: it starts at once
    and the contact form follows, and no robot is ever asked to come down for it"""
    async def go():
        m = make(tmp_path)
        s = await at_pc1(m, clock)
        for k in range(1, 6):
            assert s["station"] == k and s["robot"] == "up", (k, s["station"], s.get("robot"))
            await m.bring_down("cri", E1)
            await robot(m, k, "lowering", "down")
            await tick(m, clock, DUR[k] + 1)
            await robot(m, k, "raising", "up")
        assert m.tunnel.presents == [1, 2, 3, 4, 5]
        # Phase 6: no robot, no button - it played by itself and the contact form follows
        await tick(m, clock, DUR[6] + 1)
        assert s["state"] == sm.FEEDBACK and s["station"] == 6 and not s.get("robot")
        assert 6 not in m.tunnel.presents
        with pytest.raises(sm.ShowError):
            await m.bring_down("cri", E1)

    asyncio.run(go())


def test_the_steady_robot_m1_never_holds_a_station(tmp_path, clock):
    """a position report from M1 (the steady robot) belongs to no phase: it changes no visitor"""
    from app.services.tunnel_link import robot_of, station_of

    assert [robot_of(k) for k in range(1, 6)] == ["M2", "M3", "M4", "M5", "M6"]
    assert station_of("M1") is None and station_of("M2") == 1 and station_of("M6") == 5

    async def go():
        m = make(tmp_path)
        s = await at_pc1(m, clock)
        await m.robot_moved("M1", "down")
        assert s["robot"] == "up" and s["started_at"] is None

    asyncio.run(go())


def test_auto_call_brings_the_robot_down_when_the_visitor_reaches_its_station(tmp_path, clock):
    """The visitor flow: no Bring down button. The visitor reaches PC1: M2 is called at once; its phase plays for the
    robot's cabin time from the moment it is down, then the monitor is raised and M3 is called for Phase 2."""
    async def go():
        m = make(tmp_path)
        m.tunnel_auto_call = True
        m.tunnel_phase_seconds = 27.0
        s = await at_pc1(m, clock)
        await tick(m, clock, 0)
        assert m.tunnel.presents == [1] and s["robot"] == "lowering"
        await tick(m, clock, 10)
        assert m.tunnel.presents == [1], "called once, not again while it comes down"
        await robot(m, 1, "down")
        assert s["robot"] == "down"
        await tick(m, clock, 26)
        assert s["station"] == 1 and m.tunnel.raised == []
        await tick(m, clock, 2)
        assert m.tunnel.raised == [1]
        assert s["station"] == 2 and 2 in m.tunnel.presents

    asyncio.run(go())
