"""Six independent display PCs (PC k = Phase k) and the homepage laptop (identification + Phase 0), many companies at once.

The owner's scenario: CRI is playing Phase 2 on PC2 when LG is identified on the homepage. LG must start Phase 0 at
once (never waiting for CRI), then queue for PC1 and take it when it is free, while CRI carries on through its own
phases. Further companies keep arriving on the homepage while earlier ones occupy the display PCs. No global lock:
a visitor only ever waits for the one station it needs next. Every phase plays exactly its configured length.
Time is simulated (a fake clock).
"""
import asyncio

import pytest

from app.core.config import settings
from app.services import show_manager as sm
from app.services.show_manager import DISPLAYS, STATIONS, ShowManager

FILM = [26.0, 19.0, 27.0, 27.0, 27.0, 27.0, 27.0]  # the film's seven scenes (Round 14) as the laptop's engine reports them
P0 = settings.FILM_WELCOME_SECONDS + settings.FILM_PHASE0_SECONDS  # laptop: Welcome + Phase 0
P1 = settings.FILM_PHASE1_SECONDS  # PC1: Phase 1
PD = settings.FILM_DISPLAY_PHASE_SECONDS  # PC2..PC6: Phases 2-6
ADMIN = sm.ADMIN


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


@pytest.fixture()
def m(tmp_path, clock):
    mgr = ShowManager(storage_dir=str(tmp_path))
    for d in DISPLAYS:
        mgr.clients[FakeSocket()] = dict(role="display", screen=d["screen"], employee=None)
        mgr.last_seen[d["screen"]] = clock.t
    return mgr


def run(coro):
    return asyncio.run(coro)


def info(name):
    return dict(company_id=name.lower(), company_name=name, verified=True, template=dict(sector_id="manufacturing"))


def invariants(m):
    owners = [st["owner"] for st in m.stations.values() if st["owner"]]
    assert len(owners) == len(set(owners)), "a visitor holds two stations"
    for k, st in m.stations.items():
        if st["owner"]:
            assert m.sessions[st["owner"]]["station"] == k
    if m.laptop["owner"]:
        assert m.sessions[m.laptop["owner"]]["state"] in (sm.INTRO_PLAYING, sm.PAUSED)


async def tick(m, clock, seconds, step=0.5):
    end = clock.t + seconds
    while True:
        for meta in m.clients.values():
            if meta.get("screen"):
                m.last_seen[meta["screen"]] = clock.t
        await m.step()
        invariants(m)
        if clock.t >= end:
            break
        clock.t = min(end, clock.t + step)


def where(m):
    return {k: (m.sessions[st["owner"]]["company_name"] if st["owner"] else None) for k, st in m.stations.items()}


async def arrive(m, sid, name):
    """Identified on the homepage: queued and Phase 0 started on the laptop at once (as the visitor app does)."""
    await m.register(sid, info(name), ADMIN)
    await m.intro_start(sid, FILM, ADMIN)


def test_layout_is_laptop_plus_six_pcs_and_timing_is_unchanged():
    assert [(d["pc"], d["stage"], d["phase"], d["screen"]) for d in DISPLAYS] == [
        (k, k, f"Phase {k}", f"phase-{k}") for k in range(1, 7)]
    assert STATIONS == [1, 2, 3, 4, 5, 6] and sm.FEEDBACK_SCREEN == "phase-6" and sm.LAST == 6
    assert (settings.FILM_WELCOME_SECONDS, settings.FILM_PHASE0_SECONDS, settings.FILM_PHASE1_SECONDS,
            settings.FILM_DISPLAY_PHASE_SECONDS) == (8.0, 18.0, 19.0, 27.0)
    parts = sm.split_film(FILM)
    assert parts == [P0, P1, PD, PD, PD, PD, PD] == [26.0, 19.0, 27.0, 27.0, 27.0, 27.0, 27.0]
    assert sum(parts) == sum(FILM) == 180.0  # the approved three-minute journey
    assert sm.split_film(parts) == parts  # one length per screen is accepted as it is
    with pytest.raises(ValueError):
        sm.split_film([35.0, 27.0])


def test_cri_on_phase_2_while_lg_is_identified_and_plays_phase_0(m, clock):
    async def go():
        await arrive(m, "cri", "CRI")
        assert m.sessions["cri"]["durations"] == [26.0, 19.0, 27.0, 27.0, 27.0, 27.0, 27.0]
        await tick(m, clock, P0 + 0.2)
        assert where(m)[1] == "CRI" and m.laptop["owner"] is None  # Phase 1 on PC1; the homepage is free at once
        await tick(m, clock, P1)
        assert where(m)[2] == "CRI" and m.sessions["cri"]["state"] == sm.PRESENTING  # CRI plays Phase 2 on PC2
        cri_clock = ShowManager.film_t(m.sessions["cri"])

        # LG arrives while CRI is on PC2: Phase 0 starts on the homepage immediately (no waiting for CRI)
        await arrive(m, "lg", "LG")
        lg = m.sessions["lg"]
        assert lg["state"] == sm.INTRO_PLAYING and m.laptop["owner"] == "lg"
        assert m.sessions["cri"]["state"] == sm.PRESENTING and m.sessions["cri"]["station"] == 2
        assert ShowManager.film_t(m.sessions["cri"]) == pytest.approx(cri_clock)  # CRI's clock is untouched

        await tick(m, clock, P0 + 0.2)
        # LG finished Phase 0 -> queued for PC1, which is free -> Phase 1 at once; CRI still on its own Phase 2
        assert lg["state"] == sm.PRESENTING and lg["station"] == 1 and m.laptop["owner"] is None
        assert where(m)[2] == "CRI"
        await tick(m, clock, PD)
        assert where(m)[3] == "CRI" and where(m)[2] == "LG"  # both moved on independently
    run(go())


def test_lg_waits_only_for_the_one_station_it_needs(m, clock):
    async def go():
        await arrive(m, "cri", "CRI")
        await m.claim("cri", {"id": "NKL1", "admin": False})
        await tick(m, clock, P0 + P1 + 0.4)
        assert where(m)[2] == "CRI"
        await m.pause("cri", {"id": "NKL1", "admin": False}, explain=True)  # an employee explains on PC2
        await arrive(m, "lg", "LG")
        await tick(m, clock, P0 + P1 + 0.4)
        lg = m.sessions["lg"]
        # LG's Phase 1 is over but PC2 is still CRI's: LG waits holding PC1 (nothing interrupted, nobody else moved)
        assert lg["state"] == sm.WAITING and lg["want"] == 2 and lg["station"] == 1
        assert m.sessions["cri"]["state"] == sm.PAUSED and m.sessions["cri"]["station"] == 2
        # the homepage still takes new companies while both of them occupy the display PCs
        await arrive(m, "tcs", "TCS")
        assert m.sessions["tcs"]["state"] == sm.INTRO_PLAYING
        await tick(m, clock, P0 + 0.2)
        tcs = m.sessions["tcs"]
        assert tcs["state"] == sm.WAITING and tcs["want"] == 1 and tcs["station"] is None  # PC1 is LG's
        assert m.laptop["owner"] is None  # waiting for PC1 never holds the homepage
        await m.resume("cri", {"id": "NKL1", "admin": False})
        await tick(m, clock, PD + 0.5)
        # CRI's Phase 2 ends -> CRI to PC3, LG to PC2, TCS to PC1 in the same pass (downstream first)
        assert where(m)[3] == "CRI" and where(m)[2] == "LG" and where(m)[1] == "TCS"
    run(go())


def test_many_companies_flow_through_all_six_pcs_independently(m, clock):
    names = ["CRI", "LG", "TCS", "Thriveni", "Kanini", "Magna", "Infosys"]

    async def go():
        # a new company every 26.5 s: faster than the 27 s display phases (the PCs are contended and visitors queue
        # for them), slower than one Welcome + Phase 0 on the single laptop (26 s)
        arrivals = {i: (P0 + 0.5) * i for i in range(len(names))}
        pending = list(range(len(names)))
        waited_for_laptop = []
        t0 = clock.t
        for _ in range(4000):
            # the homepage starts the next company as soon as the laptop is free
            if pending and clock.t - t0 >= arrivals[pending[0]] and m.laptop["owner"] is None:
                i = pending.pop(0)
                await arrive(m, f"v{i}", names[i])
                waited_for_laptop.append(clock.t - t0 - arrivals[i])
            # the contact form on PC6 is filled in as soon as it opens
            fb = next((s for s in m.sessions.values() if s["state"] == sm.FEEDBACK), None)
            if fb:
                playing = {x["session_id"]: (x["station"], ShowManager.film_t(x)) for x in m.sessions.values()
                           if x["state"] == sm.PRESENTING}
                await m.feedback_done(fb["session_id"], m.stations[6]["generation"])
                assert m.stations[6]["owner"] != fb["session_id"] and fb["state"] == sm.COMPLETED
                # completing one visitor never moves, restarts or interrupts another visitor's running phase
                for sid, (k, ft) in playing.items():
                    x = m.sessions[sid]
                    assert x["state"] == sm.PRESENTING and x["station"] == k and ShowManager.film_t(x) == pytest.approx(ft)
            await tick(m, clock, 0.5)
            if not pending and all(s["state"] == sm.COMPLETED for s in m.sessions.values()):
                break
        assert all(s["state"] == sm.COMPLETED for s in m.sessions.values()), {s["company_name"]: s["state"] for s in m.sessions.values()}
        # the homepage never waited for a visitor on the display PCs: every company started Phase 0 on arrival
        assert max(waited_for_laptop) <= 0.5, waited_for_laptop
        # ... while the display PCs were contended: some visitors did wait between phases for their next PC
        waited = 0
        for s in m.sessions.values():
            tr = [t for t in s["transitions"] if t["kind"] in ("PHASE_COMPLETED", "PHASE_STARTED")]
            waited += sum(1 for x, y in zip(tr, tr[1:]) if x["kind"] == "PHASE_COMPLETED" and y["kind"] == "PHASE_STARTED"
                          and y["at"] - x["at"] > 0.5)  # Round 14: laptop 26 s vs PCs 27 s, short waits
        assert waited > 0
        for s in m.sessions.values():
            done = [t for t in s["transitions"] if t["kind"] == "PHASE_COMPLETED"]
            # Phase 0 on the laptop, then PC1..PC6 in order, each for exactly its configured length
            assert [t.get("from_phase") for t in done] == [0, 1, 2, 3, 4, 5, 6], s["company_name"]
            assert [t.get("from_station") for t in done] == [None, 1, 2, 3, 4, 5, 6]
            assert [round(t["played"], 1) for t in done] == pytest.approx([P0, P1, PD, PD, PD, PD, PD], abs=0.6)
            assert not any(t.get("early") for t in done)
        assert all(st["owner"] is None for st in m.stations.values()) and m.laptop["owner"] is None
    run(go())


def test_six_pcs_busy_at_once_with_six_different_companies(m, clock):
    async def go():
        for i in range(7):
            await arrive(m, f"v{i}", f"C{i}")
            await tick(m, clock, P0 + 0.2)  # each one leaves the laptop after its Phase 0
            await tick(m, clock, PD - P0 + 0.2)
        occupied = {k: n for k, n in where(m).items() if n}
        assert len(occupied) == 6 and len(set(occupied.values())) == 6  # six companies on six PCs, all at once
    run(go())


def test_old_five_pc_state_is_moved_onto_the_six_pc_layout(tmp_path, clock):
    import json
    state = dict(version=2, seq=5, event_id=9, laptop={"owner": None},
                 stations={str(k): {"owner": None, "generation": 3, "since": None} for k in range(1, 6)},
                 sessions=[
                     dict(session_id="w", company_name="W", state="WAITING", queue_pos=1, durations=FILM, want=2,
                          station=1, intro_done_at=1.0, phases_done=[1], history=[]),
                     dict(session_id="p", company_name="P", state="PRESENTING", queue_pos=2, durations=FILM, station=1,
                          stage=1, segment="station", started_at=clock.t - 5, base=35.0, intro_done_at=1.0,
                          phases_done=[], history=[]),
                 ])
    (tmp_path / "state.json").write_text(json.dumps(state), encoding="utf-8")
    m = ShowManager(storage_dir=str(tmp_path))
    w, p = m.sessions["w"], m.sessions["p"]
    assert w["want"] == 3 and w["phases_done"] == [1, 2] and w["durations"] == sm.split_film(FILM)  # was Phase 3 next
    assert p["state"] == sm.INTERRUPTED and p["interrupted_station"] == 2  # was on Phase 2, which is PC2 now
    assert ShowManager.stage_at(p["durations"], P0 + P1 + 5)[0] == 2
    assert set(m.stations) == {1, 2, 3, 4, 5, 6}
