"""Stability round: phase transitions validated and recorded (no skipped or double phases, stale clicks ignored), the
contact form on PC6 (validation, duplicate protection, no completion when it cannot be saved), and the local-first
Supabase copy (outage, recovery, no duplicates)."""
import asyncio
import json

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import show_manager as sm
from app.services.exhibition_sync import SupabaseSync, stable_id
from app.services.show_manager import ShowManager

from tests.test_show_manager import (ADMIN, DUR, E1, E2, INTRO, LAPTOP, P, P1, PHONE, SPLIT, Clock, FakeSocket,
                                     check_invariants, connect, info, introduce, run, submit_feedback, tick, where)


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


def phases(s):
    """The phases this visitor started, in order (0 = Welcome + Phase 0 on the laptop, 1..6 = PC1..PC6)."""
    return [t["to_phase"] for t in s["transitions"] if t["kind"] in ("INTRO_STARTED", "PHASE_STARTED")]


def test_six_concurrent_visitors_play_every_phase_in_order_with_full_history(m, clock):
    names = ["A", "B", "C", "D", "E", "F"]

    async def go():
        for i, n in enumerate(names):
            await m.register(n, info(n), ADMIN)
            await m.claim(n, {"id": f"NKL{i + 1}", "admin": False})
        for n in names:
            await m.intro_start(n, DUR, ADMIN)
            await tick(m, clock, INTRO + 1)
        for _ in range(300):
            await tick(m, clock, 1)
            o = m.stations[6]["owner"]
            if o and m.sessions[o]["state"] == sm.FEEDBACK:
                await submit_feedback(m, o)
            if all(m.sessions[n]["state"] == sm.COMPLETED for n in names):
                break
        for n in names:
            s = m.sessions[n]
            assert phases(s) == [0, 1, 2, 3, 4, 5, 6], (n, phases(s))
            done = [t for t in s["transitions"] if t["kind"] == "PHASE_COMPLETED"]
            assert [t["from_phase"] for t in done] == [0, 1, 2, 3, 4, 5, 6]
            assert [t["planned"] for t in done] == SPLIT
            assert all(not t["early"] and abs(t["played"] - t["planned"]) < 1.01 for t in done), done  # full length
            starts = [t for t in s["transitions"] if t["kind"] == "PHASE_STARTED"]
            assert [(t["from_station"], t["to_station"]) for t in starts] == [
                (None, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 6)]
            assert all(t["trigger"] == "automatic" and t["result"] == "ok" for t in starts)
            assert s["transitions"][-1]["kind"] == "JOURNEY_COMPLETED"

    run(go())


def test_double_click_and_late_click_never_skip_a_phase(m, clock):
    async def go():
        await introduce(m, clock, "a", "A", E1)
        await tick(m, clock, 10)
        # End phase pressed twice on PC1 (a double click / a repeated message): only one phase ends
        await m.goto("a", 2, E1, from_stage=1)
        await m.goto("a", 2, E1, from_stage=1)
        assert m.sessions["a"]["station"] == 2 and m.sessions["a"]["state"] == sm.PRESENTING
        ign = [t for t in m.sessions["a"]["transitions"] if t["kind"] == "COMMAND_IGNORED"]
        assert len(ign) == 1 and "pressed on Phase 1; the visitor is now on Phase 2" in ign[0]["reason"]
        assert ign[0]["trigger"] == "employee"
        # a click without the phase it was pressed on is refused (a stale page)
        with pytest.raises(sm.ShowError, match="which phase"):
            await m.goto("a", 3, E1)
        # a click made on an earlier station generation is ignored
        await m.goto("a", 3, E1, from_stage=2, generation=m.stations[2]["generation"] - 1)
        assert m.sessions["a"]["station"] == 2
        # the phase ends by itself while the employee's click is in flight: the late click does not end Phase 3
        await tick(m, clock, P + 0.5)
        assert m.sessions["a"]["station"] == 3
        await m.goto("a", 3, E1, from_stage=2)
        assert m.sessions["a"]["station"] == 3 and m.sessions["a"]["state"] == sm.PRESENTING
        check_invariants(m)
        early = [t for t in m.sessions["a"]["transitions"] if t["kind"] == "PHASE_COMPLETED" and t["early"]]
        assert len(early) == 1 and early[0]["from_phase"] == 1 and early[0]["trigger"] == "employee"  # recorded honestly

    run(go())


def test_admin_and_employee_clicks_during_a_simultaneous_completion(m, clock):
    async def go():
        await introduce(m, clock, "a", "A", E1)
        await tick(m, clock, P1 + 0.1)  # A on PC2
        await introduce(m, clock, "b", "B", E2)
        # both phases end now; at the same moment NKL1 and the admin each press End phase for A's (old) phase
        m.sessions["a"]["started_at"] = clock.t - (P + 0.5)
        m.sessions["b"]["started_at"] = clock.t - (P1 + 0.5)
        a_from = m.sessions["a"]["station"]
        await m.step()
        await asyncio.gather(m.goto("a", a_from + 1, E1, from_stage=a_from), m.goto("a", a_from + 1, ADMIN, from_stage=a_from))
        check_invariants(m)
        assert m.sessions["a"]["station"] == a_from + 1 and m.sessions["a"]["state"] == sm.PRESENTING
        assert len([t for t in m.sessions["a"]["transitions"] if t["kind"] == "COMMAND_IGNORED"]) == 2

    run(go())


def test_phase_order_guard_refuses_and_reports(m, clock):
    async def go():
        await introduce(m, clock, "a", "A")
        await m.pause("a", ADMIN)
        # a corrupted record: waiting for PC3 without having completed Phase 2 (PC2)
        await m.register("x", info("X"), ADMIN)
        x = m.sessions["x"]
        x.update(state=sm.WAITING, want=3, durations=SPLIT, intro_done_at=clock.t, phases_done=[1])
        await m.step()
        assert x["state"] == sm.WAITING and m.stations[3]["owner"] is None
        assert "Phase 2 (PC2) has not been completed" in x["last_error"]["reason"]
        with pytest.raises(sm.ShowConflict, match="has not been completed"):
            await m.play("x", ADMIN, force=True)
        assert len([t for t in x["transitions"] if t["kind"] == "PHASE_START_REFUSED"]) == 1  # recorded once

    run(go())


def test_hidden_display_pages_are_reported(m, clock):
    ws = next(w for w, meta in m.clients.items() if meta.get("screen") == "phase-3")
    m.seen(ws, hidden=True)
    st = {s["station"]: s for s in m.snapshot()["stations"]}
    assert st[3]["page_hidden"] and not st[2]["page_hidden"] and not st[4]["page_hidden"]


# ---------------------------------------------------------------------- contact form API

CONTACT = dict(full_name="Asha Kumar", company_name="CRI Pumps", designation="Head of IT", work_email="asha@cri.example",
               mobile_number="+91 98765 43210", area_of_interest="Automation", additional_requirements="Plant data",
               consent_given=True)


@pytest.fixture()
def client(tmp_path, monkeypatch):
    from app.services.lead_service import lead_service
    mgr = ShowManager(storage_dir=str(tmp_path))
    monkeypatch.setattr(sm, "show_manager", mgr)
    (tmp_path / "leads").mkdir()
    monkeypatch.setattr(lead_service, "leads_dir", str(tmp_path / "leads"))
    with TestClient(app, client=("127.0.0.1", 50000)) as c:  # requests arrive through the laptop's own proxy (Vite)
        c.mgr = mgr
        yield c


def _visitor_at_pc6(client, sid="11111111-1111-4111-8111-111111111111", name="CRI Pumps"):
    mgr = client.mgr
    connect(mgr)

    async def go():
        await mgr.register(sid, info(name), ADMIN)
        await mgr.intro_start(sid, DUR, ADMIN)
        await mgr.goto(sid, 1, ADMIN, from_stage=0)
        for k in range(1, 7):
            await mgr.goto(sid, k + 1, ADMIN, from_stage=k)
    client.portal.call(go) if hasattr(client, "portal") else asyncio.run(go())
    return sid


def test_contact_validation_on_the_server(client):
    bad = [dict(work_email="asha@"), dict(mobile_number="12345"), dict(mobile_number="1234567890"),
           dict(area_of_interest="Gardening"), dict(consent_given=False), dict(full_name=" "), dict(designation="")]
    for b in bad:
        r = client.post("/api/v1/visitor/contact", json=dict(CONTACT, session_id="s-1", **b))
        assert r.status_code == 422, (b, r.text)
    r = client.post("/api/v1/visitor/contact", json=dict(CONTACT, session_id="s-1", full_name="  Asha   Kumar "))
    assert r.status_code == 200 and r.json()["saved"]
    r2 = client.post("/api/v1/visitor/contact", json=dict(CONTACT, session_id="s-1"))
    assert r2.json()["duplicate"] and r2.json()["contact_id"] == r.json()["contact_id"]  # one record per session


def test_contact_on_pc6_completes_once_and_frees_pc6(client, tmp_path):
    mgr = client.mgr
    sid = "22222222-2222-4222-8222-222222222222"

    async def setup():
        connect(mgr)
        await mgr.register(sid, info("CRI Pumps"), ADMIN)
        await mgr.intro_start(sid, DUR, ADMIN)
        await mgr.goto(sid, 1, ADMIN, from_stage=0)
        for k in range(1, 7):
            await mgr.goto(sid, k + 1, ADMIN, from_stage=k)
    asyncio.run(setup())
    assert mgr.sessions[sid]["state"] == sm.FEEDBACK and mgr.stations[6]["owner"] == sid
    gen = mgr.stations[6]["generation"]
    r = client.post("/api/v1/show/contact", json=dict(CONTACT, session_id=sid, generation=gen))
    assert r.status_code == 200 and r.json()["completed"] and not r.json()["duplicate"]
    assert mgr.sessions[sid]["state"] == sm.COMPLETED and mgr.sessions[sid]["feedback"] == "contact"
    assert mgr.stations[6]["owner"] is None and mgr.sessions[sid]["contact_id"] == r.json()["contact_id"]
    # no personal details in the shared state every screen receives
    snap = json.dumps(client.get("/api/v1/show/state").json())
    assert "asha@cri.example" not in snap and "98765" not in snap
    r2 = client.post("/api/v1/show/contact", json=dict(CONTACT, session_id=sid, generation=gen))
    assert r2.json()["duplicate"] and r2.json()["completed"]  # a double submit: same record, no second completion
    hist = client.get("/api/v1/show/history", headers=LAPTOP).json()["sessions"]
    assert next(h for h in hist if h["session_id"] == sid)["contact"]["work_email"] == "asha@cri.example"
    assert client.get("/api/v1/show/history", headers=PHONE).status_code == 403


def test_a_contact_that_cannot_be_saved_does_not_complete_the_visitor(client, monkeypatch):
    from app.services.lead_service import lead_service
    mgr = client.mgr
    sid = "33333333-3333-4333-8333-333333333333"

    async def setup():
        connect(mgr)
        await mgr.register(sid, info("X"), ADMIN)
        await mgr.intro_start(sid, DUR, ADMIN)
        await mgr.goto(sid, 1, ADMIN, from_stage=0)
        for k in range(1, 7):
            await mgr.goto(sid, k + 1, ADMIN, from_stage=k)
    asyncio.run(setup())

    def boom(*a, **k):
        raise OSError("disk full")
    monkeypatch.setattr(lead_service, "record_contact", boom)
    r = client.post("/api/v1/show/contact", json=dict(CONTACT, session_id=sid, generation=mgr.stations[6]["generation"]))
    assert r.status_code == 500 and "try again" in r.json()["detail"]
    assert mgr.sessions[sid]["state"] == sm.FEEDBACK and mgr.stations[6]["owner"] == sid  # still on PC6, can retry


# ---------------------------------------------------------------------- Supabase copy: outage, recovery, no duplicates

class FakeSupabase:
    def __init__(self):
        self.up = False
        self.missing = False
        self.rows = {}
        self.calls = 0

    def __call__(self, table, rows):
        self.calls += 1
        if self.missing:
            raise RuntimeError("{'code': 'PGRST205', 'message': \"Could not find the table 'public.%s'\"}" % table)
        if not self.up:
            raise ConnectionError("network unreachable")
        for r in rows:
            self.rows.setdefault(table, {})[r["id"]] = r  # upsert by id


def test_supabase_outage_keeps_the_exhibition_running_then_catches_up_without_duplicates(tmp_path, clock):
    fake = FakeSupabase()
    mgr = ShowManager(storage_dir=str(tmp_path))
    sync = SupabaseSync(str(tmp_path), writer=fake, enabled=True).attach(mgr)
    connect(mgr)

    async def go():
        await introduce(mgr, clock, "a1111111-1111-4111-8111-111111111111", "A", E1)
        await tick(mgr, clock, P1 + 0.2)
        assert where(mgr)[2] == "A"  # the exhibition moved on while Supabase was down
        assert not await sync.flush()
        assert sync.view()["state"] == "error" and sync.view()["retrying"] > 0
        # a restart of the backend keeps the outbox
        again = SupabaseSync(str(tmp_path), writer=fake, enabled=True)
        assert again.counts()["retrying"] == sync.counts()["retrying"]
        fake.up = True
        sync.retry_now()
        assert await sync.flush()
        n = {t: len(v) for t, v in fake.rows.items()}
        assert n["exhibition_sessions"] == 1 and n["exhibition_session_events"] > 5 and n["exhibition_station_history"] == 2
        assert fake.rows["exhibition_sync_status"][stable_id("a1111111-1111-4111-8111-111111111111", "sync")]["sync_status"] == "synced"
        # everything again (a retry after an unclear failure): the same ids, so no duplicate rows
        for it in sync.items.values():
            it["status"] = "pending"
        await sync.flush()
        assert {t: len(v) for t, v in fake.rows.items()} == dict(n, exhibition_sync_status=1)
        events = list(fake.rows["exhibition_session_events"].values())
        tr = [e for e in events if e["event_type"] == "TRANSITION_PHASE_STARTED"]
        assert {(e["previous_phase"], e["new_phase"]) for e in tr} == {(0, 1), (1, 2)} and all(e["trigger_source"] == "automatic" for e in tr)

    run(go())


def test_missing_supabase_tables_are_reported_with_the_migration_to_run(tmp_path, clock):
    fake = FakeSupabase()
    fake.missing = True
    mgr = ShowManager(storage_dir=str(tmp_path))
    sync = SupabaseSync(str(tmp_path), writer=fake, enabled=True).attach(mgr)
    run(mgr.register("b1111111-1111-4111-8111-111111111111", info("B"), ADMIN))
    assert not run(sync.flush())
    assert sync.view()["state"] == "schema_missing" and "20261202_exhibition_tables.sql" in sync.view()["last_error"]
