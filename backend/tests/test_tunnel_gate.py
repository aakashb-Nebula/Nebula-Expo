"""Tunnel: PC1-PC6 are robot-held monitors M1-M6. With the show controller configured, a visitor's phase there starts
only after the team member presses Bring down and the robot reports the monitor is down; when the film is over (or the
visitor leaves the station any other way) the controller is told to raise the monitor. Time is simulated."""
import asyncio

import pytest

from app.services import show_manager as sm
from app.services.show_manager import DISPLAYS, ShowManager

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
        return dict(enabled=True, connected=self.connected, positions={str(k): self.positions[f"M{k}"] for k in range(1, 7)})

    def ensure_running(self):
        pass

    async def present(self, k):
        self.presents.append(k)
        return dict(self.answer)

    async def video_done(self, k):
        self.raised.append(k)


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
        m.tunnel.positions[f"M{k}"] = pos
        await m.robot_moved(f"M{k}", pos)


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
        assert m.tunnel.raised == [1], "the controller is told to raise M1 once the phase is over"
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
        with pytest.raises(sm.ShowConflict, match="M1 cannot come down now: robot is not ready"):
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


def test_m6_stays_down_for_the_contact_form_and_goes_up_after_it(tmp_path, clock):
    async def go():
        m = make(tmp_path)
        s = await at_pc1(m, clock)
        for k in range(1, 7):
            assert s["station"] == k and s["robot"] == "up", (k, s["station"], s.get("robot"))
            await m.bring_down("cri", E1)
            await robot(m, k, "lowering", "down")
            await tick(m, clock, DUR[k] + 1)
            if k < 6:
                await robot(m, k, "raising", "up")
        # Phase 6 is over: the contact form is on M6, and its monitor stays down in front of the visitor
        assert s["state"] == sm.FEEDBACK and s["station"] == 6
        await tick(m, clock, 30)
        assert 6 not in m.tunnel.raised, "M6 must stay down while the contact form is open"
        await m.feedback_done("cri", m.stations[6]["generation"], submitted=True)  # the visitor sends the form
        await tick(m, clock, 3)
        assert 6 in m.tunnel.raised, "M6 goes back up once the visitor is done"

    asyncio.run(go())
