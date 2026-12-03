"""Exhibition persistence to Supabase: local first, cloud copy second.

The exhibition keeps running on the laptop's local JSON files (show_manager.py: state.json, events.jsonl; contacts in
storage/processed/visitor_leads). This module copies what is worth keeping into Supabase for reporting and history:

    exhibition_sessions          one row per visitor (latest state)
    exhibition_session_events    every event and every phase transition (trigger source, previous / new phase)
    exhibition_station_history   one row per stay of a visitor on a station (allocated, completed, released)
    exhibition_contacts          the contact form submitted on PC6
    exhibition_sync_status       per visitor: synced / pending / failed, retries, last error

How:
    1. the session manager saves locally first, then hands every event / transition / contact to `on_record`;
    2. each becomes an outbox item (sync_outbox.json, saved at once) with a stable UUID (uuid5 of what it describes),
       so a retried upsert can never create a duplicate row;
    3. a background task upserts pending items in table order (sessions first, for the foreign keys) and marks them
       synced; on failure it backs off and retries (a missing table - the migration not run yet - waits longer);
    4. nothing in the exhibition ever waits for Supabase: when it is unreachable everything keeps running, and the
       pending items go up when it is back.

Uses the backend's own Supabase service-role key (backend/.env); nothing is exposed to the browser.
EXHIBITION_SUPABASE_SYNC=0 turns the cloud copy off (the local files are unaffected).
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional

from app.core.logging import get_logger

logger = get_logger("services.exhibition_sync")

NS = uuid.UUID("6f1c2f4e-2a6b-4f0e-9b1d-5e1c0e2a7d31")  # namespace for the exhibition's stable record ids
TABLES = ["exhibition_sessions", "exhibition_session_events", "exhibition_station_history", "exhibition_contacts"]
BATCH = 200
KEEP_SYNCED = 2000
UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)
SKIP_EVENTS = {"EMPLOYEES"}
CONTACT_COLUMNS = ["id", "session_id", "visitor_id", "company_id", "full_name", "company_name", "designation", "work_email",
                   "mobile_number", "area_of_interest", "additional_requirements", "consent_given", "submitted_at",
                   "created_at"]

Writer = Callable[[str, List[Dict[str, Any]]], None]


def stable_id(*parts: Any) -> str:
    return str(uuid.uuid5(NS, ":".join(str(p) for p in parts)))


def iso(ts: Optional[float]) -> Optional[str]:
    return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat() if ts else None


def _phase(s: Dict[str, Any]) -> Optional[int]:
    st = s.get("state")
    if st in ("QUEUED",):
        return None
    if st == "INTRO_PLAYING" or s.get("segment") == "intro":
        return 1
    if s.get("station"):
        return int(s["station"]) + 1
    if st in ("FEEDBACK", "COMPLETED"):
        return 6
    if st == "WAITING" and s.get("want"):
        return int(s["want"])  # the phase it last completed (want k = waiting for Phase k+1)
    return None


def supabase_writer(table: str, rows: List[Dict[str, Any]]) -> None:
    """Upsert by id with the backend's service-role client (raises on any failure)."""
    from app.database.supabase import supabase_manager

    supabase_manager.get_client().table(table).upsert(rows, on_conflict="id").execute()


class SupabaseSync:
    def __init__(self, directory: str, writer: Optional[Writer] = None, enabled: Optional[bool] = None) -> None:
        self.path = os.path.join(directory, "sync_outbox.json")
        self.items: Dict[str, Dict[str, Any]] = {}
        self.writer: Writer = writer or supabase_writer
        if enabled is None:
            from app.core.config import settings
            enabled = settings.is_supabase_configured and os.environ.get("EXHIBITION_SUPABASE_SYNC", "1") != "0"
        self.enabled = bool(enabled)
        self.status: Dict[str, Any] = dict(state="idle" if self.enabled else "disabled", last_error=None,
                                           last_synced_at=None, last_attempt_at=None, next_try_at=None)
        self._task: Optional[asyncio.Task] = None
        self._backoff = 5.0
        self._next_try = 0.0
        self._load()

    # ------------------------------------------------------------------ outbox

    def _load(self) -> None:
        try:
            with open(self.path, "r", encoding="utf-8") as fh:
                for it in json.load(fh):
                    self.items[f"{it['table']}:{it['row']['id']}"] = it
        except FileNotFoundError:
            pass
        except Exception as exc:  # noqa: BLE001 - a damaged outbox must not stop the backend
            logger.error("exhibition sync outbox unreadable: %s", exc)

    def _save(self) -> None:
        synced = sorted((i for i in self.items.values() if i["status"] == "synced"), key=lambda i: i.get("synced_at") or 0)
        for old in synced[:-KEEP_SYNCED]:
            self.items.pop(f"{old['table']}:{old['row']['id']}", None)
        try:
            os.makedirs(os.path.dirname(self.path), exist_ok=True)
            tmp = self.path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(list(self.items.values()), fh, ensure_ascii=False)
            os.replace(tmp, self.path)
        except Exception as exc:  # noqa: BLE001
            logger.error("exhibition sync outbox not saved: %s", exc)

    def enqueue(self, table: str, row: Dict[str, Any], save: bool = True) -> None:
        key = f"{table}:{row['id']}"
        cur = self.items.get(key)
        if cur and cur["status"] == "synced" and cur["row"] == row:
            return
        self.items[key] = dict(table=table, row=row, status="pending", attempts=(cur or {}).get("attempts", 0),
                               last_error=None, queued_at=time.time(), synced_at=None)
        if save:
            self._save()

    # ------------------------------------------------------------------ records from the session manager

    def attach(self, manager: Any) -> "SupabaseSync":
        manager.listeners.append(self.on_record)
        manager.sync = self
        return self

    def session_row(self, s: Dict[str, Any]) -> Dict[str, Any]:
        cid = str(s.get("company_id") or "")
        tpl = s.get("template") or {}
        return dict(
            id=s["session_id"], visitor_id=s["session_id"], company_id=cid if UUID_RE.match(cid) else None,
            company_name=s.get("company_name"), employee_id=s.get("employee_id"), current_phase=_phase(s),
            current_station=s.get("station"), session_status=s.get("state"),
            started_at=iso(s.get("intro_started_at") or s.get("created_at")), completed_at=iso(s.get("completed_at")),
            created_at=iso(s.get("created_at")), updated_at=iso(time.time()),
            sector_id=tpl.get("sector_id"), subsector=tpl.get("subsector"),
            metadata=dict(source=s.get("source"), outcome=s.get("feedback"), phases_done=s.get("phases_done") or [],
                          ended_reason=s.get("ended_reason")),
        )

    def on_record(self, kind: str, rec: Dict[str, Any], s: Optional[Dict[str, Any]]) -> None:
        if kind == "contact":
            if s:  # the session row first: the contact references it
                self.enqueue("exhibition_sessions", self.session_row(s), save=False)
            cid = str(rec.get("company_id") or "")
            row = {k: rec.get(k) for k in CONTACT_COLUMNS}
            row["company_id"] = cid if UUID_RE.match(cid) else None
            self.enqueue("exhibition_contacts", row)
            return
        if not s:
            return  # station online / offline and other events without a visitor stay in the local log only
        self.enqueue("exhibition_sessions", self.session_row(s), save=False)
        sid = s["session_id"]
        if kind == "transition":
            self.enqueue("exhibition_session_events", dict(
                id=stable_id(sid, "transition", rec["n"]), session_id=sid, visitor_id=sid,
                event_type=f"TRANSITION_{rec['kind']}", previous_phase=rec.get("from_phase"), new_phase=rec.get("to_phase"),
                station_id=rec.get("to_station") or rec.get("from_station"), employee_id=rec.get("employee_id"),
                trigger_source=rec.get("trigger"), event_data=rec, created_at=iso(rec.get("at"))), save=False)
        elif kind == "event" and rec.get("type") not in SKIP_EVENTS:
            self.enqueue("exhibition_session_events", dict(
                id=stable_id(sid, "event", rec["event_id"], rec.get("at")), session_id=sid, visitor_id=sid,
                event_type=rec["type"], previous_phase=None, new_phase=rec.get("phase"), station_id=rec.get("station"),
                employee_id=rec.get("employee_id"), trigger_source="admin" if rec.get("by_admin") else (
                    "employee" if rec.get("employee_id") and rec.get("type") not in ("STATION_ALLOCATED", "PHASE_COMPLETED") else "automatic"),
                event_data={k: v for k, v in rec.items() if k not in ("company_name",)}, created_at=iso(rec.get("at"))), save=False)
            self._station_history(rec, s)
        self._save()

    def _station_history(self, rec: Dict[str, Any], s: Dict[str, Any]) -> None:
        """One row per stay of a visitor on a station: allocated -> completed -> released (or interrupted)."""
        k, t, sid = rec.get("station"), rec.get("type"), s["session_id"]
        runs = s.setdefault("station_runs", {})
        if not k:
            return
        if t == "STATION_ALLOCATED":
            runs[str(k)] = dict(id=stable_id(sid, "station", k, rec.get("station_generation")), session_id=sid,
                                visitor_id=sid, station_id=k, phase=k + 1, allocated_at=iso(rec["at"]),
                                started_at=iso(rec["at"]), completed_at=None, released_at=None, status="playing")
        run = runs.get(str(k))
        if not run:
            return
        if t == "STATION_ALLOCATED":
            pass  # the new stay itself
        elif t == "PHASE_COMPLETED":
            run.update(completed_at=iso(rec["at"]), status="completed")
        elif t == "STATION_RELEASED":
            run.update(released_at=iso(rec["at"]), status="released" if run.get("completed_at") else "released_early")
        elif t in ("SESSION_INTERRUPTED", "SESSION_CANCELLED"):
            run.update(status="interrupted" if t == "SESSION_INTERRUPTED" else "cancelled")
        else:
            return
        self.enqueue("exhibition_station_history", dict(run), save=False)

    # ------------------------------------------------------------------ the background copy

    def counts(self) -> Dict[str, int]:
        """pending: never tried yet; retrying: tried and failed, will be retried; synced: in Supabase."""
        out = {"pending": 0, "retrying": 0, "synced": 0}
        for it in self.items.values():
            key = "synced" if it["status"] == "synced" else ("retrying" if it["attempts"] else "pending")
            out[key] += 1
        return out

    def view(self) -> Dict[str, Any]:
        return dict(self.status, enabled=self.enabled, **self.counts())

    def ensure_running(self) -> None:
        if not self.enabled:
            return
        loop = asyncio.get_running_loop()
        if self._task is None or self._task.done() or self._task.get_loop() is not loop:
            self._task = loop.create_task(self._run())

    def retry_now(self) -> None:
        self._next_try = 0.0
        self._backoff = 5.0

    async def _run(self) -> None:
        while True:
            try:
                await asyncio.sleep(1.0)
                if time.time() >= self._next_try:
                    await self.flush()
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001 - the copy must keep trying
                logger.warning("exhibition sync loop: %s", exc)

    async def flush(self) -> bool:
        """Upsert everything pending, table by table (sessions first). Returns True when nothing is left pending."""
        pending = [i for i in self.items.values() if i["status"] == "pending"]
        if not pending:
            return True
        self.status["last_attempt_at"] = time.time()
        for table in TABLES:
            batch = [i for i in pending if i["table"] == table][:BATCH]
            if not batch:
                continue
            try:
                await asyncio.to_thread(self.writer, table, [i["row"] for i in batch])
            except Exception as exc:  # noqa: BLE001 - unreachable, missing table, rejected row: retry later
                msg = str(exc)[:400]
                missing = "PGRST205" in msg or "Could not find the table" in msg or "does not exist" in msg
                for it in batch:
                    it["attempts"] += 1
                    it["last_error"] = msg
                self._backoff = 300.0 if missing else min(120.0, self._backoff * 2)
                self._next_try = time.time() + self._backoff
                self.status.update(state="schema_missing" if missing else "error", next_try_at=self._next_try,
                                   last_error=("Supabase tables are missing: run backend/supabase/migrations/"
                                               "20261202_exhibition_tables.sql. " if missing else "") + msg)
                self._save()
                logger.warning("exhibition sync to %s failed (%d pending, retry in %ds): %s", table, len(pending),
                               int(self._backoff), msg)
                return False
            now = time.time()
            for it in batch:
                it.update(status="synced", synced_at=now, last_error=None)
            await asyncio.to_thread(self._write_sync_status, {i["row"].get("session_id") or i["row"]["id"] for i in batch})
        self._backoff = 5.0
        self._next_try = 0.0
        left = sum(1 for i in self.items.values() if i["status"] == "pending")
        self.status.update(state="ok" if not left else "syncing", last_synced_at=time.time(), last_error=None, next_try_at=None)
        self._save()
        return not left

    def _write_sync_status(self, session_ids: set) -> None:
        """Per visitor: how much of it is in Supabase (best effort, never queued itself)."""
        rows = []
        now = iso(time.time())
        for sid in session_ids:
            mine = [i for i in self.items.values() if (i["row"].get("session_id") or i["row"]["id"]) == sid]
            pending = [i for i in mine if i["status"] == "pending"]
            rows.append(dict(id=stable_id(sid, "sync"), session_id=sid,
                             sync_status="synced" if not pending else "pending",
                             last_synced_at=now, retry_count=max((i["attempts"] for i in mine), default=0),
                             last_error=next((i["last_error"] for i in pending if i["last_error"]), None),
                             created_at=now, updated_at=now))
        if rows:
            try:
                self.writer("exhibition_sync_status", rows)
            except Exception as exc:  # noqa: BLE001
                logger.info("exhibition sync status not written: %s", exc)
