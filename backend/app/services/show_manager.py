"""Exhibition session manager and station scheduler: many visitors, one laptop and six independent display stations.

The main visitor application on the laptop (/) identifies visitors and plays stage 0 (Welcome and Phase 0).
Display PC k is station k and always plays stage k = Phase k (PC1 = Phase 1 ... PC6 = Phase 6). Every station is its
own resource: different visitors occupy different stations at the same time, and a visitor moves PC1 -> ... -> PC6.
The laptop is never held by a visitor on the displays: it takes the next visitor as soon as Phase 0 has ended.

Round 14: the film has seven independent scenes, one per screen (Welcome + Phase 0 on the laptop, 26 s by default;
Phase 1 on PC1, 19 s; Phases 2-6 on PC2-PC6, 27 s each; 180 s in all), and the timeline uses them as they are. A
six-scene film from before Round 14 is still split at the start of Phase 1 (FILM_WELCOME_SECONDS + FILM_PHASE0_SECONDS),
so the laptop plays the first part and PC1 the second. Every length stays exactly as configured.
The admin application (/controller) monitors and overrides; it never identifies or introduces visitors. The backend
is the single source of truth (one manager, one scheduler).

Per visitor (an independent record, keyed by the visitor's own session UUID - never the company name or employee):

    state      QUEUED -> INTRO_PLAYING -> WAITING(want=1) -> PRESENTING(station 1) -> WAITING(want=2, still on 1)
               -> PRESENTING(station 2) -> ... -> PRESENTING(station 6) -> FEEDBACK (on PC6) -> COMPLETED
               (INTRO_PLAYING / PRESENTING <-> PAUSED; any open state -> CANCELLED; after a backend restart or a station
               reset an interrupted presentation is INTERRUPTED until the admin recovers it - never resumed silently)
    clock      film_t = base + (paused_at or now) - started_at - paused_total     (its own; no global timer). At a
               station, base is the start of that station's stage, so the station's phase plays for exactly its
               configured length on this visitor's clock alone.
    station    the one station it holds (or None); want: the station it waits for (or None)
    employee   the one employee who owns it (claimed atomically), or nobody

Locks:

    laptop     owner: the one visitor whose introduction is on the laptop (from intro start to the end of Phase 0)
    station k  owner + generation: the one visitor on PC k. Every allocation and release raises the generation, so a
               message carrying an older generation (PC6's contact form) can never act on the next visitor.

Scheduling (schedule(), run after every change and on every clock tick):
    for each station, downstream first (PC6 .. PC1): if it is free and online, give it to the first visitor waiting
    for it (FIFO by queue position: the visitor that finished the previous phase, or for PC1 the first visitor that
    finished Phase 0). The new station is taken first and the visitor's previous station released in the same step,
    so a visitor never holds two stations and is never without one between phases. A visitor whose next station is
    busy or offline keeps its current station (its phase finished, nothing is interrupted) and waits.
    PC6 is released when the visitor's contact form is submitted there.

Tunnel (optional, TUNNEL_CONTROLLER_URL): PC1-PC5 are the five robot-held monitors M1-M5 (tunnel_link.py). A visitor
given one of those stations does not start at once: its film waits on its first frame (`robot` = "up") until the team
member presses Bring down; the controller passes the ball on and lowers the monitor ("lowering"), and the visitor's clock
starts when the robot reports the monitor is down ("down"). Whenever a monitor is down and nobody's film is playing on
it any more (phase ended, Next, Previous, removed, reset) the controller is told to raise it.

Every command runs on the event loop with no await between its check and its change, so two simultaneous events (two
phase completions, a claim and a claim, a release and an allocation) can never both take a resource. Repeated
commands are no-ops (Pause on a paused visitor, Next carrying the stage it was pressed on, PC6's form retried).

Every phase transition is validated on the server (phase N+1 only after phase N completed; a command must name the
phase it was pressed on, so a stale or repeated click cannot move a visitor twice) and recorded on the visitor's own
record (`transitions`: previous / new phase and station, trigger source automatic / employee / admin, played seconds,
early or not, result). A transition that cannot be applied keeps the visitor where it is and is shown to the admin.

State is saved to disk after every change (storage/processed/exhibition/state.json) and every event is appended to
events.jsonl. Listeners (exhibition_sync.py) receive every event and transition for the Supabase copy. Opt-in: nothing here runs unless an exhibition page connects; the single-screen kiosk is unaffected.
"""
from __future__ import annotations

import asyncio
import json
import os
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

from fastapi import WebSocket

from app.core.config import settings
from app.core.logging import get_logger
from app.services import audio_routing

logger = get_logger("services.show_manager")

# display PC k is station k and shows stage index k (0-based; stage 0 is the laptop's)
DISPLAYS: List[Dict[str, Any]] = [
    dict(screen="phase-1", pc=1, stage=1, phase="Phase 1", title="Digital Foundation"),
    dict(screen="phase-2", pc=2, stage=2, phase="Phase 2", title="Enterprise Knowledge Layer"),
    dict(screen="phase-3", pc=3, stage=3, phase="Phase 3", title="Internal AI Assistants"),
    dict(screen="phase-4", pc=4, stage=4, phase="Phase 4", title="Agentic Workflows"),
    dict(screen="phase-5", pc=5, stage=5, phase="Phase 5", title="Multi-Agent Centre"),
    dict(screen="phase-6", pc=6, stage=6, phase="Phase 6", title="Factory AI Layer"),
]
STATIONS = [d["stage"] for d in DISPLAYS]  # 1..6
BY_STATION = {d["stage"]: d for d in DISPLAYS}
STAGE_TITLES = ["Welcome · Phase 0"] + [f"{d['phase']} · {d['title']}" for d in DISPLAYS]
SCREEN_IDS = {d["screen"] for d in DISPLAYS}
FEEDBACK_SCREEN = "phase-6"  # PC 6, the last station: the visitor's contact form
LAYOUT = 3  # saved-state layout: 3 = laptop Phase 0 + six PCs (2 = laptop Phase 0-1 + five PCs for Phases 2-6)


def split_film(durations: List[float]) -> List[float]:
    """The visitor's timeline, one length per screen. Seven scene lengths (Round 14) are used as they are; a six-scene
    film's first scene (Welcome + Phase 0 + Phase 1) is cut where Phase 1 begins, so the laptop shows Welcome + Phase 0
    and PC1 shows Phase 1. The sum never changes."""
    d = [round(float(x), 3) for x in durations]
    if len(d) == len(DISPLAYS) + 1:
        return d  # already one length per screen
    cut = round(float(settings.FILM_WELCOME_SECONDS) + float(settings.FILM_PHASE0_SECONDS), 3)
    if len(d) != len(DISPLAYS) or not d or d[0] - cut < 3.0:
        raise ValueError("The presentation must have six stages of 3-300 s each.")
    return [cut, round(d[0] - cut, 3)] + d[1:]
LAST = STATIONS[-1]
STALE_AFTER = 7.0  # a screen that has not pinged for this long is reported offline (Wi-Fi drops close sockets late)
TICK = 0.1
HEARTBEAT = 2.0  # the server asks every display for a heartbeat (answered on message receipt: works in hidden tabs too)
KEEP_TRANSITIONS = 200

QUEUED = "QUEUED"
INTRO_PLAYING = "INTRO_PLAYING"
WAITING = "WAITING"  # waiting for station `want` (holding its previous station, if any)
PRESENTING = "PRESENTING"
PAUSED = "PAUSED"
FEEDBACK = "FEEDBACK"
COMPLETED = "COMPLETED"
CANCELLED = "CANCELLED"
INTERRUPTED = "INTERRUPTED"
TERMINAL = (COMPLETED, CANCELLED)
RUNNING = (INTRO_PLAYING, PRESENTING)
LIVE = (INTRO_PLAYING, PRESENTING, PAUSED)
DEFAULT_ENTRY_PHASE = 4  # the visitor ahead must reach this phase before the next one starts Phase 1 (3 phases apart)
# the robot phases (1-5): every slide of the phase deck stays this long, so the robot stays in its cabin until the whole
# deck is over (admin page /controller; 0 = off: the deck's own pace and TUNNEL_PHASE_SECONDS, as before)
DEFAULT_SLIDE_SECONDS = 30.0
SLIDE_SECONDS_MIN, SLIDE_SECONDS_MAX = 5.0, 90.0
SLIDE_STAGES = (1, 2, 3, 4, 5)
KEEP_TERMINAL = 60  # completed / cancelled visitors kept in the snapshot (all stay on disk)
KEEP_HISTORY = 60   # events kept on each visitor's own record (all are in events.jsonl)

# station states as reported to every screen
AVAILABLE, PLAYING, ST_PAUSED, ST_COMPLETED, ST_FEEDBACK, OFFLINE = (
    "AVAILABLE", "PLAYING", "PAUSED", "COMPLETED", "FEEDBACK", "OFFLINE")

# Employee IDs are configuration: storage/processed/exhibition/employees.json ([{"id": "NKL1", "name": "..."}, ...];
# an entry with "admin": true may also use the admin application from another device). These are only the defaults.
DEFAULT_EMPLOYEES = [dict(id=f"NKL{i}", name=f"NKL{i}") for i in range(1, 7)]
_OLD_DEFAULT_EMPLOYEES = [dict(id=f"emp{i}", name=f"Employee {i}") for i in range(1, 7)]


class ShowConflict(Exception):
    """A resource or the visitor is held by someone else (HTTP 409)."""


class ShowError(Exception):
    """A request that does not fit the visitor's current state (HTTP 400)."""


class ShowNotFound(Exception):
    """No such visitor session (HTTP 404)."""


class ShowForbidden(Exception):
    """The caller may not act on this visitor (HTTP 403)."""


Actor = Dict[str, Any]  # {"id": employee id or None, "admin": bool}
ADMIN: Actor = {"id": None, "admin": True}


def _pc(k: Optional[int]) -> str:
    return f"PC{k}" if k else "—"


def phase_of_station(k: Optional[int]) -> Optional[int]:
    """Station k plays Phase k (PC1 = Phase 1 ... PC6 = Phase 6)."""
    return k if k else None


def trigger_of(actor: Optional[Actor]) -> str:
    if not actor:
        return "automatic"
    return "admin" if actor.get("admin") else "employee"


def _sector_decks() -> bool:
    """Sector-deck mode: Phase 0 on the laptop and TV 1 is the sector's deck too (app/services/phase_decks.py)."""
    from app.services import phase_decks

    return phase_decks.sector_mode()


class ShowManager:
    def __init__(self, storage_dir: Optional[str] = None, load: bool = True) -> None:
        # NEBULA_EXHIBITION_DIR (optional) keeps a test backend's queue away from the exhibition's real one
        self.dir = storage_dir or os.environ.get("NEBULA_EXHIBITION_DIR") or os.path.join(
            str(settings.STORAGE_PROCESSED_DIR), "exhibition")
        self.sessions: Dict[str, Dict[str, Any]] = {}
        self.laptop: Dict[str, Any] = {"owner": None}
        self.stations: Dict[int, Dict[str, Any]] = {k: {"owner": None, "generation": 0, "since": None} for k in STATIONS}
        self.employees: List[Dict[str, Any]] = list(DEFAULT_EMPLOYEES)
        self.seq = 0
        self.event_id = 0
        self.last_event: Optional[Dict[str, Any]] = None
        self.clients: Dict[WebSocket, Dict[str, Any]] = {}
        self.last_seen: Dict[str, float] = {}
        self._task: Optional[asyncio.Task] = None
        self._online: Dict[int, bool] = {}
        self._last_hb = 0.0
        self.recovered: List[str] = []
        # called as fn(kind, record, session) for every event ("event") and transition ("transition")
        self.listeners: List[Callable[[str, Dict[str, Any], Optional[Dict[str, Any]]], None]] = []
        self.sync: Any = None  # the Supabase copy (exhibition_sync.SupabaseSync), attached to the live manager only
        self.tunnel: Any = None  # the tunnel show controller link (tunnel_link.TunnelLink), when configured
        self._raise_sent: Dict[int, float] = {}
        self._call_sent: Dict[int, float] = {}  # a robot called for the visitor at its station (auto call)
        self.tunnel_phase_seconds = 0.0  # 0: the films' own lengths (the live manager sets TUNNEL_PHASE_SECONDS)
        self.tunnel_auto_call = False
        # Phase 6 plays on the laptop's own screen (no TV 2): the next visitor's Phase 0 waits until the laptop is free
        self.phase6_on_laptop = False
        self.feedback_timeout = 0.0  # >0: an unanswered contact form closes by itself after this many seconds
        # the next visitor starts Phase 1 only when the visitor ahead has reached this phase (1: no waiting)
        self.entry_phase = DEFAULT_ENTRY_PHASE
        self.slide_seconds = DEFAULT_SLIDE_SECONDS
        self.audio = audio_routing.default()
        self.audio_reports: Dict[str, Dict[str, Any]] = {}
        if load:
            self.load()

    # ------------------------------------------------------------------ storage

    def _path(self, name: str) -> str:
        return os.path.join(self.dir, name)

    def load(self) -> None:
        """Restore after a restart: the queue, waiting visitors, completed visitors and assignments come back.
        Presentations that were running are INTERRUPTED (never resumed silently); every station and the laptop start
        free, and every station generation moves on so nothing old can act."""
        try:
            os.makedirs(self.dir, exist_ok=True)
            emp_path = self._path("employees.json")
            if os.path.exists(emp_path):
                with open(emp_path, "r", encoding="utf-8") as fh:
                    emps = json.load(fh)
                ok = [dict(id=str(e["id"]).strip(), name=str(e.get("name") or e["id"]).strip(),
                           **({"admin": True} if e.get("admin") else {}))
                      for e in emps if isinstance(e, dict) and str(e.get("id") or "").strip()]
                if ok == _OLD_DEFAULT_EMPLOYEES:
                    # the generated emp1..emp6 list of the first version, never edited: replaced by the NKL defaults
                    with open(emp_path, "w", encoding="utf-8") as fh:
                        json.dump(DEFAULT_EMPLOYEES, fh, indent=2)
                elif ok:
                    self.employees = ok
            else:
                with open(emp_path, "w", encoding="utf-8") as fh:
                    json.dump(DEFAULT_EMPLOYEES, fh, indent=2)
            self.audio = audio_routing.load(self._path("audio_routing.json"))
            opt_path = self._path("settings.json")
            if os.path.exists(opt_path):
                with open(opt_path, "r", encoding="utf-8") as fh:
                    opts = json.load(fh) or {}
                n = opts.get("entry_phase")
                if isinstance(n, int) and STATIONS[0] <= n <= LAST:
                    self.entry_phase = n
                v = opts.get("slide_seconds")
                if isinstance(v, (int, float)) and not isinstance(v, bool) and (
                        v == 0 or SLIDE_SECONDS_MIN <= v <= SLIDE_SECONDS_MAX):
                    self.slide_seconds = float(v)
            path = self._path("state.json")
            if not os.path.exists(path):
                return
            with open(path, "r", encoding="utf-8") as fh:
                data = json.load(fh)
        except Exception as exc:  # noqa: BLE001 - a damaged file must not stop the backend
            logger.error("exhibition state could not be loaded: %s", exc)
            return
        self.seq = int(data.get("seq") or 0)
        self.event_id = int(data.get("event_id") or 0)
        if int(data.get("layout") or 2) < LAYOUT:
            data = self._from_five_pcs(data)
        old = data.get("stations") or {}
        old_display_gen = int((data.get("displays") or {}).get("generation") or 0)  # the group lock of the version before
        for k in STATIONS:
            prev = old.get(str(k)) or old.get(k) or {}
            self.stations[k] = {"owner": None, "generation": max(int(prev.get("generation") or 0), old_display_gen) + 1,
                                "since": None}
        if os.environ.get("SHOW_KEEP_VISITORS") != "1":
            # a restart starts clean: no visitor comes back (SHOW_KEEP_VISITORS=1 restores them as before). The
            # numbers above carry on, so a screen or phone still open from before cannot act on anything new.
            logger.info("exhibition: restart starts clean (%d saved visitor(s) not restored)",
                        len(data.get("sessions") or []))
            return
        now = time.time()
        for s in data.get("sessions") or []:
            if not isinstance(s, dict) or not s.get("session_id"):
                continue
            s.setdefault("station", None)
            s.setdefault("want", None)
            s.setdefault("history", [])
            if s.get("state") == "READY_FOR_DISPLAYS":  # a waiting visitor saved by the group-lock version
                s.update(state=WAITING, want=STATIONS[0], station=None, waiting_since=s.get("intro_done_at") or now)
            if s.get("state") in (INTRO_PLAYING, PRESENTING, PAUSED, FEEDBACK):
                ft = self.film_t(s, now)
                s.update(interrupted_from=s["state"], interrupted_station=s.get("station"),
                         interrupted_stage=s.get("stage"), state=INTERRUPTED, frozen_t=ft, started_at=None,
                         paused_at=None, explain=False, interrupted_at=now, station=None, want=None)
                self.recovered.append(s["session_id"])
            elif s.get("state") == WAITING:
                s["station"] = None  # stations restart free; it keeps its place in the line for `want`
            if s.get("want") and "phases_done" not in s:  # saved before phases were tracked: it reached `want` in order
                s["phases_done"] = list(range(STATIONS[0], int(s["want"])))
            self.sessions[s["session_id"]] = s
        if self.recovered:
            logger.warning("exhibition: %d interrupted visitor(s) after restart: %s", len(self.recovered), self.recovered)

    @staticmethod
    def _from_five_pcs(data: Dict[str, Any]) -> Dict[str, Any]:
        """State saved by the five-PC layout (PC k = Phase k+1, the laptop played Phase 0-1): the same phases on the
        six-PC layout (station k = Phase k). Nothing is lost; running visitors are interrupted as after any restart."""
        shift = lambda k: (int(k) + 1) if k else k  # noqa: E731
        stations = {str(int(k) + 1): v for k, v in (data.get("stations") or {}).items()}
        for s in data.get("sessions") or []:
            if not isinstance(s, dict):
                continue
            for f in ("station", "want", "interrupted_station", "interrupted_want"):
                if s.get(f):
                    s[f] = shift(s[f])
            if s.get("stage"):
                s["stage"] = shift(s["stage"])
            if s.get("phases_done") is not None:
                s["phases_done"] = [1] + [shift(k) for k in s["phases_done"]] if s.get("intro_done_at") else []
            if s.get("durations"):
                try:
                    s["durations"] = split_film(s["durations"])
                except ValueError:
                    s["durations"] = None
        return dict(data, stations=stations, layout=LAYOUT)

    def _save(self) -> None:
        data = dict(version=2, layout=LAYOUT, saved_at=time.time(), seq=self.seq, event_id=self.event_id, laptop=self.laptop,
                    stations={str(k): v for k, v in self.stations.items()}, sessions=list(self.sessions.values()))
        try:
            os.makedirs(self.dir, exist_ok=True)
            tmp = self._path("state.json.tmp")
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(data, fh, ensure_ascii=False)
            os.replace(tmp, self._path("state.json"))
        except Exception as exc:  # noqa: BLE001
            logger.error("exhibition state could not be saved: %s", exc)

    def _log(self, event: Dict[str, Any]) -> None:
        try:
            with open(self._path("events.jsonl"), "a", encoding="utf-8") as fh:
                fh.write(json.dumps(event, ensure_ascii=False) + "\n")
        except Exception as exc:  # noqa: BLE001
            logger.warning("exhibition event could not be logged: %s", exc)

    # ------------------------------------------------------------------ timeline (per visitor)

    @staticmethod
    def stage_at(durations: List[float], film_t: float) -> Tuple[int, float]:
        """(stage index, seconds into it); past the end: (len, 0)."""
        start = 0.0
        for i, d in enumerate(durations):
            if film_t < start + d:
                return i, film_t - start
            start += d
        return len(durations), 0.0

    @staticmethod
    def starts(durations: List[float]) -> List[float]:
        out, acc = [], 0.0
        for d in durations:
            out.append(acc)
            acc += d
        return out

    @staticmethod
    def film_t(s: Dict[str, Any], now: Optional[float] = None) -> float:
        """Where this visitor's film is, on its own clock."""
        if s.get("started_at") is None:
            return float(s.get("frozen_t") or 0.0)
        now = time.time() if now is None else now
        ref = s["paused_at"] if s.get("paused_at") is not None else now
        return float(s.get("base") or 0.0) + max(0.0, ref - s["started_at"] - (s.get("paused_total") or 0.0))

    def _stage_end(self, s: Dict[str, Any], stage: int) -> float:
        return self.starts(s["durations"])[stage] + s["durations"][stage]

    def _place(self, s: Dict[str, Any], stage: int, now: float) -> None:
        """Move this visitor's clock to 1 ms into `stage` (at epoch-sized values the exact boundary can round back)."""
        ref = s["paused_at"] if s.get("paused_at") is not None else now
        s["started_at"] = ref - (s.get("paused_total") or 0.0) - (self.starts(s["durations"])[stage] - s["base"]) - 0.001
        s["stage"] = stage
        s["stage_started_at"] = now

    def _freeze(self, s: Dict[str, Any], at: float) -> None:
        s.update(started_at=None, paused_at=None, explain=False, frozen_t=at)

    # ------------------------------------------------------------------ views

    def employee_ids(self) -> List[str]:
        return [e["id"] for e in self.employees]

    def find_employee(self, raw: Optional[str]) -> Optional[str]:
        """The configured employee ID for what a person typed (case does not matter: nkl1 = NKL1), or None."""
        key = (raw or "").strip().lower()
        return next((e["id"] for e in self.employees if e["id"].lower() == key), None) if key else None

    def is_admin_id(self, emp: Optional[str]) -> bool:
        return any(e["id"] == emp and e.get("admin") for e in self.employees)

    def employee_name(self, emp: Optional[str]) -> Optional[str]:
        return next((e["name"] for e in self.employees if e["id"] == emp), emp)

    def screens(self, now: Optional[float] = None) -> List[Dict[str, Any]]:
        now = time.time() if now is None else now
        live: Dict[str, int] = {}
        for meta in self.clients.values():
            if meta.get("screen"):
                live[meta["screen"]] = live.get(meta["screen"], 0) + 1
        out = []
        for d in DISPLAYS:
            seen = self.last_seen.get(d["screen"])
            connected = live.get(d["screen"], 0) > 0 and seen is not None and now - seen < STALE_AFTER
            out.append(dict(d, connected=connected, connections=live.get(d["screen"], 0),
                            last_seen=round(seen, 3) if seen else None))
        return out

    def online(self, k: int, screens: Optional[List[Dict[str, Any]]] = None) -> bool:
        return next(x["connected"] for x in (screens or self.screens()) if x["stage"] == k)

    def online_employees(self) -> Dict[str, int]:
        out: Dict[str, int] = {}
        for meta in self.clients.values():
            if meta.get("employee"):
                out[meta["employee"]] = out.get(meta["employee"], 0) + 1
        return out

    def _order(self, state: str) -> List[Dict[str, Any]]:
        return sorted((s for s in self.sessions.values() if s["state"] == state),
                      key=lambda s: (s.get("queue_pos") or 0, s.get("created_at") or 0))

    def queue(self, k: int) -> List[Dict[str, Any]]:
        """The visitors waiting for station k, first in line first (FIFO by queue position)."""
        return [s for s in self._order(WAITING) if s.get("want") == k]

    def next_eligible(self) -> Optional[str]:
        """The visitor who gets PC1 (Phase 1) next."""
        q = self.queue(STATIONS[0])
        return q[0]["session_id"] if q else None

    def next_intro(self) -> Optional[str]:
        """The visitor who gets the laptop next: the first QUEUED in queue order."""
        q = self._order(QUEUED)
        return q[0]["session_id"] if q else None

    def _remaining(self, s: Dict[str, Any], now: float) -> Optional[float]:
        if s["state"] not in LIVE or s.get("started_at") is None or not s.get("durations"):
            return None
        stage = s.get("station") if s.get("segment") == "station" else 0
        return round(max(0.0, self._stage_end(s, stage) - self.film_t(s, now)), 2)

    def public(self, s: Dict[str, Any], now: float) -> Dict[str, Any]:
        out = {k: v for k, v in s.items() if k not in ("history", "transitions", "station_runs")}
        dur = s.get("durations") or []
        ft = self.film_t(s, now)
        stage = s.get("stage")
        stage_t = 0.0
        if dur and s["state"] in LIVE and s.get("started_at") is not None:
            stage, stage_t = self.stage_at(dur, ft)
            stage = min(stage, s["station"] if s.get("segment") == "station" else 0)
            stage_t = ft - self.starts(dur)[stage]
        pos = None
        if s["state"] == WAITING and s.get("want"):
            line = self.queue(s["want"])
            pos = next((i + 1 for i, x in enumerate(line) if x is s), None)
        elif s["state"] == QUEUED:
            line = self._order(QUEUED)
            pos = next((i + 1 for i, x in enumerate(line) if x is s), None)
        out.update(film_t=round(ft, 3), stage=stage, stage_t=round(stage_t, 3), total=round(sum(dur), 3) if dur else None,
                   stage_title=STAGE_TITLES[stage] if isinstance(stage, int) and 0 <= stage < len(STAGE_TITLES) else None,
                   remaining=self._remaining(s, now), queue_position=pos,
                   waiting_for_phase=s["want"] if s["state"] == WAITING and s.get("want") else None,
                   employee_name=self.employee_name(s.get("employee_id")) if s.get("employee_id") else None,
                   history=(s.get("history") or [])[-12:], transitions=(s.get("transitions") or [])[-8:])
        return out

    def station_view(self, k: int, screens: List[Dict[str, Any]], now: float) -> Dict[str, Any]:
        st = self.stations[k]
        scr = next(x for x in screens if x["stage"] == k)
        o = self.sessions.get(st["owner"]) if st["owner"] else None
        if not scr["connected"]:
            state = OFFLINE
        elif not o:
            state = AVAILABLE
        else:
            state = {PRESENTING: PLAYING, PAUSED: ST_PAUSED, WAITING: ST_COMPLETED, FEEDBACK: ST_FEEDBACK}.get(o["state"], PLAYING)
        q = self.queue(k)
        started = o.get("station_started_at") if o else None
        rem = self._remaining(o, now) if o and o["state"] in (PRESENTING, PAUSED) else None
        blocked = None
        if q and not o and not scr["connected"]:
            blocked = f"Waiting for Display PC {k} ({BY_STATION[k]['phase']}) to reconnect."
        elif q and not o and k == STATIONS[0]:
            blocked = self._entry_block(q[0])
        hidden = any(m.get("hidden") for m in self.clients.values() if m.get("screen") == scr["screen"])
        return dict(scr, station=k, owner=st["owner"], generation=st["generation"], since=st.get("since"), state=state,
                    page_hidden=hidden,
                    company_name=o and o["company_name"], employee_id=o and o.get("employee_id"),
                    employee_name=o and o.get("employee_id") and self.employee_name(o["employee_id"]),
                    started_at=started, remaining=rem, expected_end=round(now + rem, 3) if rem is not None and o["state"] == PRESENTING else None,
                    queue=[x["session_id"] for x in q], next=q[0]["session_id"] if q else None, blocked=blocked)

    def snapshot(self, event: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        now = time.time()
        open_ = [s for s in self.sessions.values() if s["state"] not in TERMINAL]
        done = sorted((s for s in self.sessions.values() if s["state"] in TERMINAL),
                      key=lambda s: s.get("completed_at") or s.get("cancelled_at") or 0, reverse=True)[:KEEP_TERMINAL]
        online = self.online_employees()
        screens = self.screens(now)
        return dict(
            type=(event or {}).get("type", "STATE"), seq=self.seq, event=event, server_time=now,
            sessions=[self.public(s, now) for s in sorted(open_ + done, key=lambda s: (s.get("queue_pos") or 0))],
            laptop=dict(self.laptop),
            stations=[self.station_view(k, screens, now) for k in STATIONS],
            feedback_screen=FEEDBACK_SCREEN, next_eligible=self.next_eligible(), next_intro=self.next_intro(),
            entry_phase=self.entry_phase,
            slide_seconds=self.slide_seconds,
            phase6_on_laptop=self.phase6_on_laptop,
            decks=dict(sector=_sector_decks()),
            audio=self.audio,
            tunnel=self.tunnel.view() if self.tunnel is not None else dict(enabled=False, connected=False, positions={}),
            employees=[dict(id=e["id"], name=e["name"], online=e["id"] in online,
                            sessions=[s["session_id"] for s in open_ if s.get("employee_id") == e["id"]])
                       for e in self.employees],
        )

    def session_view(self, session_id: str) -> Dict[str, Any]:
        return self.public(self._get(session_id), time.time())

    # ------------------------------------------------------------------ events

    async def emit(self, kind: str, s: Optional[Dict[str, Any]] = None, actor: Optional[Actor] = None,
                   station: Optional[int] = None, **extra: Any) -> Dict[str, Any]:
        self.seq += 1
        self.event_id += 1
        k = station if station is not None else (s or {}).get("station")
        event = dict(event_id=self.event_id, seq=self.seq, type=kind, at=round(time.time(), 3),
                     session_id=s and s["session_id"], visitor_id=s and s["session_id"],
                     company_name=s and s.get("company_name"), station=k, phase=k if k else None,
                     station_generation=self.stations[k]["generation"] if k in self.stations else None,
                     employee_id=(actor or {}).get("id") or (s or {}).get("employee_id"),
                     by_admin=bool((actor or {}).get("admin")), **extra)
        self.last_event = event
        if s is not None:
            s.setdefault("history", []).append(dict(type=kind, at=event["at"], station=k, seq=self.seq))
            del s["history"][:-KEEP_HISTORY]
        if kind not in ("EMPLOYEES",):
            self._save()
            self._log(event)
            logger.info("exhibition %s seq=%d session=%s station=%s state=%s", kind, self.seq, event["session_id"], k,
                        s and s.get("state"))
        self._notify("event", event, s)
        snap = self.snapshot(event)
        await self._broadcast(snap)
        return snap

    def _notify(self, kind: str, record: Dict[str, Any], s: Optional[Dict[str, Any]]) -> None:
        for fn in list(self.listeners):
            try:
                fn(kind, record, s)
            except Exception as exc:  # noqa: BLE001 - a listener (the Supabase copy) never stops the exhibition
                logger.warning("exhibition listener failed: %s", exc)

    def _tx(self, s: Dict[str, Any], kind: str, actor: Optional[Actor], from_phase: Optional[int], to_phase: Optional[int],
            from_station: Optional[int] = None, to_station: Optional[int] = None, result: str = "ok",
            reason: Optional[str] = None, **extra: Any) -> Dict[str, Any]:
        """Record one phase transition on the visitor's own record (and hand it to the listeners)."""
        n = len(s.setdefault("transitions", [])) + 1
        rec = dict(n=n, visitor_id=s["session_id"], session_id=s["session_id"], kind=kind, from_phase=from_phase,
                   to_phase=to_phase, from_station=from_station, to_station=to_station, trigger=trigger_of(actor),
                   employee_id=(actor or {}).get("id"), at=round(time.time(), 3), result=result, reason=reason, **extra)
        s["transitions"].append(rec)
        del s["transitions"][:-KEEP_TRANSITIONS]
        if result != "ok":
            s["last_error"] = dict(at=rec["at"], kind=kind, reason=reason, result=result)
        self._notify("transition", rec, s)
        return rec

    async def _broadcast(self, msg: Dict[str, Any], screen: Optional[str] = None) -> None:
        dead = []
        for ws, meta in list(self.clients.items()):
            if screen and meta.get("screen") != screen:
                continue
            try:
                await ws.send_json(msg)
            except Exception:  # noqa: BLE001 - a closed socket; dropped below
                dead.append(ws)
        for ws in dead:
            self.clients.pop(ws, None)

    async def _emit_all(self, events: List[tuple], fallback: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        snap = fallback
        for kind, s, actor, extra in events:
            snap = await self.emit(kind, s, actor, **extra)
        return snap if snap is not None else self.snapshot()

    # ------------------------------------------------------------------ checks

    def _get(self, session_id: str) -> Dict[str, Any]:
        s = self.sessions.get(session_id)
        if not s:
            raise ShowNotFound("No such visitor session.")
        return s

    def _control(self, s: Dict[str, Any], actor: Actor) -> None:
        """Only the visitor's own employee, or an admin, may control a visitor."""
        if actor.get("admin"):
            return
        if not actor.get("id"):
            raise ShowForbidden("Sign in with your employee ID.")
        if s.get("employee_id") != actor["id"]:
            who = self.employee_name(s.get("employee_id")) if s.get("employee_id") else None
            raise ShowForbidden(f"{s['company_name']} is assigned to {who}." if who else
                                f"Claim {s['company_name']} first.")

    @staticmethod
    def _admin(actor: Actor) -> None:
        if not actor.get("admin"):
            raise ShowForbidden("Only the admin (the central laptop) can do this.")

    # ------------------------------------------------------------------ the scheduler

    def _laptop_phase6_block(self) -> Optional[str]:
        """Phase 6 on the laptop's screen: another visitor's Phase 6 (or its contact form) is on it now."""
        if not self.phase6_on_laptop:
            return None
        o = self.sessions.get(self.stations[LAST]["owner"] or "")
        if o and o["state"] in (PRESENTING, PAUSED, FEEDBACK) and o.get("station") == LAST:
            return f"Phase 0 starts when {o['company_name']} has finished Phase 6 on this screen."
        return None

    def _entry_block(self, s: Dict[str, Any], k: int = STATIONS[0]) -> Optional[str]:
        """Why visitor s may not start Phase k yet (None: it may): the lock between visitors. Every visitor ahead of it
        in the tunnel must be `entry_phase - 1` phases further on: with entry_phase 4 a visitor starts Phase 1 only
        when the one ahead has reached Phase 4, Phase 2 when it has reached Phase 5, Phase 3 when it has reached Phase
        6, and Phases 4-6 when it has left. k = 0: the next visitor's Phase 0 (TV 1) opens when the one ahead has reached
        Phase 3. Holds for everybody (scheduler, employee, admin's Start anyway)."""
        gap = self.entry_phase - STATIONS[0]
        if gap <= 0:
            return None
        for x in self.sessions.values():
            if x is s:
                continue
            if x["state"] in (PRESENTING, PAUSED) and x.get("segment") == "station" and x.get("station"):
                at = x["station"]
            elif x["state"] == WAITING and (x.get("want") or 0) >= STATIONS[0]:
                at = x["want"] - 1  # its last phase is done (0: Phase 0); it has not started the next one
            else:
                continue
            if at < k:
                continue  # behind this visitor
            need = k + gap
            if at < need:
                if need > LAST:
                    return f"Phase {k} opens when {x['company_name']} has left the tunnel (now at Phase {at})."
                return f"Phase {k} opens when {x['company_name']} reaches Phase {need} (now at Phase {at})."
        return None

    async def set_entry_phase(self, n: int, actor: Actor) -> Dict[str, Any]:
        """Admin: the phase the visitor ahead must reach before the next visitor starts Phase 1 (1: no waiting)."""
        self._admin(actor)
        if not (isinstance(n, int) and STATIONS[0] <= n <= LAST):
            raise ShowError(f"The phase must be {STATIONS[0]} to {LAST}.")
        self.entry_phase = n
        self._save_options()
        return await self._emit_all([("ENTRY_PHASE_SET", None, actor, dict(station=None, entry_phase=n))] + self._schedule())

    async def set_slide_seconds(self, v: float, actor: Actor) -> Dict[str, Any]:
        """Admin: how long each slide of a robot phase's deck stays (0 = off). Visitors already started keep theirs."""
        self._admin(actor)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not (
                v == 0 or SLIDE_SECONDS_MIN <= v <= SLIDE_SECONDS_MAX):
            raise ShowError(f"Seconds per slide must be {SLIDE_SECONDS_MIN:g} to {SLIDE_SECONDS_MAX:g} (0 = off).")
        self.slide_seconds = float(v)
        self._save_options()
        logger.info("exhibition: %g s per slide on the robot phases (0 = off)", self.slide_seconds)
        return await self._emit_all([("SLIDE_SECONDS_SET", None, actor, dict(station=None, slide_seconds=self.slide_seconds))])

    def _save_options(self) -> None:
        """the admin's options (entry phase, seconds per slide) in <show storage>/settings.json"""
        try:
            os.makedirs(self.dir, exist_ok=True)
            with open(self._path("settings.json"), "w", encoding="utf-8") as fh:
                json.dump({"entry_phase": self.entry_phase, "slide_seconds": self.slide_seconds}, fh)
        except Exception as exc:  # noqa: BLE001
            logger.error("exhibition settings could not be saved: %s", exc)

    def slide_durations(self, durations: List[float], sector_id: Optional[str]) -> Tuple[List[float], List[int]]:
        """The robot phases (1-5) with every deck slide held for slide_seconds: (durations, the phases changed). A phase
        whose sector has no deck keeps its length."""
        from app.services import phase_decks

        out = list(durations)
        changed: List[int] = []
        if self.slide_seconds <= 0:
            return out, changed
        for k in SLIDE_STAGES:
            total = phase_decks.stretched(sector_id, k, self.slide_seconds)
            if total:
                out[k] = total
                changed.append(k)
        return out, changed

    def _order_ok(self, s: Dict[str, Any], k: int) -> Optional[str]:
        """Why visitor s may not start station k now (None: it may). Phase k only after phase k-1 is complete."""
        if self.stations[k]["owner"] is not None:
            return f"PC{k} is already in use"
        if any(st["owner"] == s["session_id"] for j, st in self.stations.items() if j != s.get("station")):
            return "the visitor already holds another station"
        if not s.get("durations"):
            return "the visitor's presentation timing is unknown"
        if k == STATIONS[0]:
            if not s.get("intro_done_at"):
                return "Phase 0 has not been completed on the laptop"
            return self._entry_block(s)
        if (k - 1) not in (s.get("phases_done") or []):
            return f"Phase {k - 1} (PC{k - 1}) has not been completed"
        return self._entry_block(s, k)

    def _allocate(self, s: Dict[str, Any], k: int, now: float, actor: Optional[Actor], forced: bool = False) -> List[tuple]:
        """Give station k to visitor s (synchronous: no other command can run in between). The new station is taken
        first; the visitor's previous station is released in the same step. Refused (nothing changes, the reason is
        recorded for the admin) when the phase order would break."""
        why = self._order_ok(s, k)
        if why:
            last = s.get("last_error") or {}
            if last.get("reason") != why:  # recorded once, not on every clock tick
                self._tx(s, "PHASE_START_REFUSED", actor, phase_of_station(s.get("station")) or 0, phase_of_station(k),
                         s.get("station"), k, result="refused", reason=why)
            return []
        st = self.stations[k]
        prev = s.get("station")
        s.pop("last_error", None)
        st.update(owner=s["session_id"], generation=st["generation"] + 1, since=now)
        s.update(state=PRESENTING, segment="station", station=k, want=None, base=self.starts(s["durations"])[k],
                 started_at=now, paused_at=None, paused_total=0.0, explain=False, stage=k, stage_started_at=now,
                 station_started_at=now, generation=st["generation"], waiting_since=None, robot=None)
        if self._gated(k):
            # a tunnel monitor: the film waits on its first frame until the robot has brought the monitor down
            s.update(started_at=None, frozen_t=s["base"], robot="up")
        if k == STATIONS[0]:
            s["display_started_at"] = now
        self._tx(s, "PHASE_STARTED", actor, phase_of_station(prev) or 0, phase_of_station(k), prev, k, forced=forced)
        events = [("STATION_ALLOCATED", s, actor, dict(station=k, previous_station=prev, automatic=actor is None,
                                                       forced=forced))]
        if prev and self.stations[prev]["owner"] == s["session_id"]:
            p = self.stations[prev]
            p.update(owner=None, generation=p["generation"] + 1, since=now)
            events.append(("STATION_RELEASED", s, actor, dict(station=prev, next_station=k)))
        return events

    def _schedule(self, now: Optional[float] = None) -> List[tuple]:
        """Fill every free, online station with the first visitor waiting for it, downstream first (a visitor moving
        on frees its station for the one behind it in the same pass). Returns the events to announce."""
        now = time.time() if now is None else now
        screens = self.screens(now)
        events: List[tuple] = []
        changed = True
        while changed:
            changed = False
            for k in reversed(STATIONS):
                if self.stations[k]["owner"] or not self.online(k, screens):
                    continue
                for cand in self.queue(k):  # the first in line that may start (normally the very first)
                    got = self._allocate(cand, k, now, None)
                    if got:
                        events += got
                        changed = True
                        break
        return events

    async def schedule(self) -> Optional[Dict[str, Any]]:
        events = self._schedule()
        return await self._emit_all(events) if events else None

    # ------------------------------------------------------------------ registration

    async def register(self, session_id: str, info: Dict[str, Any], actor: Actor, source: str = "laptop",
                       employee_id: Optional[str] = None) -> Dict[str, Any]:
        """A prepared visitor joins the queue (QUEUED). Registering the same open visitor again changes nothing; an
        ended visitor is never reopened (a new visitor always gets a new session)."""
        s = self.sessions.get(session_id)
        if s:
            if s["state"] in TERMINAL:
                raise ShowError(f"{s['company_name']}'s visit has ended. Start a new visitor.")
            return self.snapshot()
        now = time.time()
        pos = max((x.get("queue_pos") or 0 for x in self.sessions.values()), default=0) + 1
        s = dict(session_id=session_id, company_id=info.get("company_id"), company_name=info.get("company_name") or "Visitor",
                 logo_url=info.get("logo_url"), verified=bool(info.get("verified")), template=info.get("template") or {},
                 state=QUEUED, segment=None, explain=False, employee_id=None, queue_pos=pos, durations=None, base=0.0,
                 started_at=None, paused_at=None, paused_total=0.0, frozen_t=0.0, stage=None, generation=None,
                 station=None, want=None, waiting_since=None, station_started_at=None,
                 feedback="none", source=source, created_at=now, intro_started_at=None, intro_done_at=None,
                 display_started_at=None, feedback_at=None, completed_at=None, cancelled_at=None, ended_reason=None,
                 interrupted_from=None, history=[])
        if employee_id and employee_id in self.employee_ids():
            s["employee_id"] = employee_id
        self.sessions[session_id] = s
        self._ensure_ticker()
        return await self.emit("VISITOR_QUEUED", s, actor)

    # ------------------------------------------------------------------ laptop introduction

    async def intro_start(self, session_id: str, durations: List[float], actor: Actor) -> Dict[str, Any]:
        """The laptop plays this visitor's Welcome and Phase 0. Needs the laptop to be free. `durations` are the film's
        six scene lengths (split here at the start of Phase 1) or already one length per screen (seven)."""
        self._admin(actor)
        s = self._get(session_id)
        if s["state"] == INTRO_PLAYING or (s["state"] == PAUSED and s.get("segment") == "intro"):
            return self.snapshot()  # the laptop page reloaded: the running introduction continues
        if s.get("intro_done_at") and s["state"] not in (QUEUED, INTERRUPTED):
            return self.snapshot()  # a late or repeated start: the introduction is already over, nothing to do
        if s["state"] != QUEUED:
            raise ShowError(f"{s['company_name']} is {s['state'].replace('_', ' ').lower()}, not waiting for the laptop.")
        why = self._entry_block(s, 0) or self._laptop_phase6_block()
        if why:
            raise ShowConflict(why)  # the touch screen asks again until it may start
        try:
            durations = split_film(durations)
        except (TypeError, ValueError):
            raise ShowError("The presentation must have six stages of 3-300 s each.")
        if any(not (3.0 <= float(d) <= 300.0) for d in durations):
            raise ShowError("The presentation must have six stages of 3-300 s each.")
        # a sector with phase decks: PC1-PC6 play the decks, so each phase lasts exactly as long as its deck
        from app.services import phase_decks

        durations = phase_decks.apply(durations, (s.get("template") or {}).get("sector_id"))
        if self.tunnel is not None and self.tunnel_phase_seconds > 0:
            # the robot phases: the robot stays in its cabin for a set time, the visitor's phase lasts exactly that
            from app.services.tunnel_link import TUNNEL_STATIONS

            durations = list(durations)
            for k in TUNNEL_STATIONS:
                durations[k] = self.tunnel_phase_seconds
        # the robot phases' decks with every slide held for slide_seconds (the admin's setting): the phase, and so the
        # robot's time in its cabin, lasts until the whole deck is over. Kept on the visitor, so a later change of the
        # setting never changes a visit already under way (the display pages read it from here too)
        durations, slide_stages = self.slide_durations(durations, (s.get("template") or {}).get("sector_id"))
        s.update(slide_seconds=self.slide_seconds if slide_stages else 0.0, slide_stages=slide_stages)
        owner = self.laptop["owner"]
        if owner and owner != session_id:
            raise ShowConflict(f"The laptop is introducing {self.sessions[owner]['company_name']}.")
        now = time.time()
        s.update(durations=[round(float(d), 3) for d in durations], base=0.0, started_at=now, paused_at=None,
                 paused_total=0.0, state=INTRO_PLAYING, segment="intro", stage=0, stage_started_at=now,
                 intro_started_at=now, explain=False)
        self.laptop["owner"] = session_id
        self._ensure_ticker()
        self._tx(s, "INTRO_STARTED", actor, None, 0, None, None)
        return await self.emit("INTRO_STARTED", s, actor)

    async def _end_intro(self, s: Dict[str, Any], actor: Optional[Actor] = None) -> Dict[str, Any]:
        """End of Phase 0: the laptop is free at once; the visitor waits for PC1 (Phase 1), or takes it now."""
        now = time.time()
        played = round(min(self.film_t(s, now), s["durations"][0]), 2)
        self._tx(s, "PHASE_COMPLETED", actor, 0, None, None, None, played=played,
                 early=played < s["durations"][0] - 0.5, planned=s["durations"][0])
        self._freeze(s, s["durations"][0])
        s.update(state=WAITING, segment=None, stage=None, intro_done_at=now, want=STATIONS[0], waiting_since=now)
        if self.laptop["owner"] == s["session_id"]:
            self.laptop["owner"] = None
        events = [("INTRO_COMPLETED", s, actor, dict(station=None)), ("VISITOR_WAITING", s, actor, dict(station=STATIONS[0]))]
        events += self._schedule(now)
        return await self._emit_all(events)

    # ------------------------------------------------------------------ stations

    async def _phase_done(self, s: Dict[str, Any], actor: Optional[Actor] = None) -> Dict[str, Any]:
        """The visitor's phase on its station has ended: PC6 opens the contact form; otherwise it waits (keeping its
        station, nothing interrupted) for the next station, or moves there at once if it is free."""
        k = s["station"]
        now = time.time()
        start = self.starts(s["durations"])[k]
        played = round(min(self.film_t(s, now), self._stage_end(s, k)) - start, 2)
        self._tx(s, "PHASE_COMPLETED", actor, phase_of_station(k), None, k, None, played=played,
                 early=played < s["durations"][k] - 0.5, planned=s["durations"][k])
        done = s.setdefault("phases_done", [])
        if k not in done:
            done.append(k)
        self._freeze(s, self._stage_end(s, k))
        s["robot"] = None  # the monitor goes back up (_reconcile_tunnel)
        events: List[tuple] = [("PHASE_COMPLETED", s, actor, dict(station=k, played=played))]
        if k == LAST:
            # Phase 6 done: the contact form opens on PC6 (the station stays this visitor's until it is submitted)
            s.update(state=FEEDBACK, segment=None, stage=None, feedback="pending", feedback_at=now)
            events.append(("FEEDBACK_REQUESTED", s, actor, dict(station=k)))
            if self.tunnel is not None:
                await self.tunnel.visitor_done()  # one visitor's cycle is complete: the robots change dance
        else:
            s.update(state=WAITING, segment=None, stage=None, want=k + 1, waiting_since=now)
            events.append(("VISITOR_WAITING", s, actor, dict(station=k + 1, holding=k)))
            events += self._schedule(now)
        return await self._emit_all(events)

    async def play(self, session_id: str, actor: Actor, force: bool = False) -> Dict[str, Any]:
        """Admin override ("Start anyway"): give the visitor the station it waits for now - although that station is
        offline, or ahead of the line. Normal progression never needs it (the scheduler allocates by itself).
        Idempotent: a visitor already playing changes nothing."""
        s = self._get(session_id)
        if s["state"] in (PRESENTING, PAUSED, FEEDBACK) and s.get("segment") != "intro":
            return self.snapshot()
        self._admin(actor)
        if s["state"] != WAITING or not s.get("want"):
            raise ShowConflict(f"{s['company_name']} cannot start a phase now: {s['state'].replace('_', ' ').lower()} "
                               "(only a visitor waiting for a station can).")
        k = s["want"]
        owner = self.stations[k]["owner"]
        if owner:
            o = self.sessions.get(owner) or {}
            raise ShowConflict(f"Display PC {k} is in use by {o.get('company_name', 'another visitor')}; "
                               f"{s['company_name']} moves there automatically when it is free.")
        if not self.online(k) and not force:
            raise ShowConflict(f"Not ready: Display PC {k} ({BY_STATION[k]['phase']}) is offline.")
        events = self._allocate(s, k, time.time(), actor, forced=not self.online(k))
        if not events:
            raise ShowConflict(f"{s['company_name']} cannot start PC{k}: {(s.get('last_error') or {}).get('reason')}.")
        events += self._schedule()
        return await self._emit_all(events)

    async def feedback_done(self, session_id: str, generation: int, submitted: bool = True,
                            actor: Optional[Actor] = None, how: Optional[str] = None) -> Dict[str, Any]:
        """PC6 saved the visitor's contact details (how="contact") - or, from an older page, a rating - or the employee
        / admin closed the step: complete the journey and release PC6."""
        s = self._get(session_id)
        if s["state"] == COMPLETED:
            return self.snapshot()
        st = self.stations[LAST]
        if s["state"] != FEEDBACK or st["owner"] != session_id or generation != st["generation"]:
            raise ShowError(f"This form belongs to a visitor who is no longer on Display PC {LAST}.")
        s["feedback"] = how or ("submitted" if submitted else "closed")
        reason = {"contact": "contact details submitted", "submitted": "feedback submitted"}.get(s["feedback"], "closed without details")
        return await self._complete(s, actor, reason)

    def contact_saved(self, record: Dict[str, Any]) -> None:
        """The visitor's contact form was saved locally: note it on the visitor (no personal details in the shared
        state) and hand the record to the listeners (the Supabase copy)."""
        s = self.sessions.get(record.get("session_id"))
        if s is not None:
            s["contact_id"] = record["id"]
        self._notify("contact", record, s)

    def contact_allowed(self, session_id: str, generation: int) -> Optional[str]:
        """Why a contact form for this visitor would not complete its journey now (None: it would)."""
        s = self.sessions.get(session_id)
        if not s:
            return "No such visitor session."
        if s["state"] == COMPLETED:
            return None
        st = self.stations[LAST]
        if s["state"] != FEEDBACK or st["owner"] != session_id or generation != st["generation"]:
            return f"This form belongs to a visitor who is no longer on Display PC {LAST}."
        return None

    async def close_feedback(self, session_id: str, actor: Actor) -> Dict[str, Any]:
        s = self._get(session_id)
        self._control(s, actor)
        if s["state"] == COMPLETED:
            return self.snapshot()
        if s["state"] != FEEDBACK:
            raise ShowError(f"{s['company_name']} is not at the feedback step.")
        return await self.feedback_done(session_id, self.stations[LAST]["generation"], submitted=False, actor=actor)

    def _release(self, s: Dict[str, Any], now: float) -> List[tuple]:
        """Free whatever this visitor holds (laptop, station)."""
        events: List[tuple] = []
        if self.laptop["owner"] == s["session_id"]:
            self.laptop["owner"] = None
        for k, st in self.stations.items():
            if st["owner"] == s["session_id"]:
                st.update(owner=None, generation=st["generation"] + 1, since=now)
                events.append(("STATION_RELEASED", s, None, dict(station=k)))
        s["station"] = None
        return events

    async def _complete(self, s: Dict[str, Any], actor: Optional[Actor], reason: str) -> Dict[str, Any]:
        now = time.time()
        s.update(state=COMPLETED, completed_at=now, ended_reason=reason, explain=False, want=None)
        self._tx(s, "JOURNEY_COMPLETED", actor, phase_of_station(LAST), None, LAST, None, how=s["feedback"])
        kind = {"contact": "CONTACT_SUBMITTED", "submitted": "FEEDBACK_SUBMITTED"}.get(s["feedback"], "FEEDBACK_CLOSED")
        events = [(kind, s, actor, dict(station=LAST)), ("SESSION_COMPLETED", s, actor, dict(station=LAST))]
        events += self._release(s, now)
        events += self._schedule(now)
        return await self._emit_all(events)

    # ------------------------------------------------------------------ playback (one visitor)

    async def pause(self, session_id: str, actor: Actor, explain: bool = False) -> Dict[str, Any]:
        s = self._get(session_id)
        self._control(s, actor)
        if s["state"] == PAUSED:
            if explain and not s.get("explain"):
                s["explain"] = True
                return await self.emit("EXPLAIN_STARTED", s, actor)
            return self.snapshot()
        if s["state"] not in RUNNING:
            what = f"waiting for Display PC {s['want']}" if s["state"] == WAITING and s.get("want") else s["state"].replace("_", " ").lower()
            raise ShowError(f"{s['company_name']} is not playing ({what}).")
        self._film_started(s)
        s.update(state=PAUSED, paused_at=time.time(), explain=bool(explain))
        return await self.emit("EXPLAIN_STARTED" if explain else "SESSION_PAUSED", s, actor)

    async def resume(self, session_id: str, actor: Actor) -> Dict[str, Any]:
        s = self._get(session_id)
        self._control(s, actor)
        if s["state"] in RUNNING:
            return self.snapshot()
        if s["state"] != PAUSED:
            raise ShowError(f"{s['company_name']} is not paused.")
        now = time.time()
        s["paused_total"] = (s.get("paused_total") or 0.0) + now - s["paused_at"]
        s.update(state=INTRO_PLAYING if s["segment"] == "intro" else PRESENTING, paused_at=None, explain=False)
        return await self.emit("SESSION_RESUMED", s, actor)

    async def goto(self, session_id: str, stage: int, actor: Actor, from_stage: Optional[int] = None,
                   generation: Optional[int] = None, action: Optional[str] = None) -> Dict[str, Any]:
        """Replay / End phase for one visitor. On the laptop: end the introduction now, or replay it. On a station: end
        this phase now (the visitor moves on when the next station is free; after Phase 6 the contact form opens), or
        replay this phase from its start (the previous station may be another visitor's).

        Every command must name the phase it was pressed on (`from_stage`; on a station also the station `generation`
        it saw): a click that arrives after the visitor has moved - a double click, a delayed message, a stale page -
        is ignored (and recorded), never applied to the next phase."""
        s = self._get(session_id)
        self._control(s, actor)
        if from_stage is None:
            raise ShowError("This command does not say which phase it was pressed on; refresh the page and try again.")
        cur = 0 if s.get("segment") == "intro" else s.get("station")
        cur_phase = 0 if cur == 0 else phase_of_station(cur)
        if s["state"] not in LIVE:
            self._tx(s, "COMMAND_IGNORED", actor, cur_phase, None, s.get("station"), None, result="ignored",
                     reason=f"{s['company_name']} is not playing ({s['state'].lower()}); the click arrived late")
            return self.snapshot()
        now = time.time()
        stale_gen = generation is not None and s.get("segment") == "station" and int(generation) != self.stations[cur]["generation"]
        if int(from_stage) != cur or stale_gen:
            self._tx(s, "COMMAND_IGNORED", actor, cur_phase, None, s.get("station"), None, result="ignored",
                     reason=f"pressed on Phase {int(from_stage)}; the visitor is now on Phase {cur}")
            return self.snapshot()  # a stale or repeated click: never applied to the visitor's next phase
        if action is None:  # older pages: a higher stage ends the phase, anything else replays it
            action = "next" if int(stage) > cur else "restart"
        if action == "previous":
            why = self._previous_blocked(s, cur)
            if why:
                self._tx(s, "PREVIOUS_REFUSED", actor, cur_phase, cur_phase - 1 if cur else None, s.get("station"),
                         (cur - 1) or None, result="refused", reason=why)
                raise ShowConflict(why)
        if s["state"] == PAUSED:  # moving on un-pauses
            s["paused_total"] = (s.get("paused_total") or 0.0) + now - s["paused_at"]
            s.update(paused_at=None, state=INTRO_PLAYING if s["segment"] == "intro" else PRESENTING, explain=False)
        if action == "previous":
            return await self._previous(s, cur, actor, now)
        if action == "next":
            return await (self._end_intro(s, actor) if s["segment"] == "intro" else self._phase_done(s, actor))
        self._film_started(s)
        self._place(s, cur, now)
        self._tx(s, "PHASE_REPLAYED", actor, cur_phase, cur_phase, s.get("station"), s.get("station"))
        return await self.emit("PHASE_RESTARTED", s, actor)

    def _previous_blocked(self, s: Dict[str, Any], cur: int) -> Optional[str]:
        """Why this visitor cannot go back to its previous phase now (None: it can). Going back never takes a PC from,
        or jumps ahead of, another visitor."""
        if cur == 0:
            return "Phase 0 is the first phase: there is no previous phase. Use Restart to replay it."
        if cur == STATIONS[0]:
            return ("Phase 0 was played on the laptop, which is identifying the next visitor: there is no previous "
                    "phase on the display PCs. Use Restart to replay Phase 1.")
        k = cur - 1
        owner = self.stations[k]["owner"]
        if owner:
            o = self.sessions.get(owner) or {}
            return f"PC{k} ({BY_STATION[k]['phase']}) is in use by {o.get('company_name', 'another visitor')}; try again when it is free."
        if not self.online(k):
            return f"PC{k} ({BY_STATION[k]['phase']}) is offline."
        waiting = [x for x in self.queue(k) if x["session_id"] != s["session_id"]]
        if waiting:
            return f"{waiting[0]['company_name']} is waiting for PC{k}; going back would make them wait longer."
        return None

    async def _previous(self, s: Dict[str, Any], cur: int, actor: Actor, now: float) -> Dict[str, Any]:
        """Back to the previous phase on its own PC, from its start (checked by _previous_blocked). The previous PC is
        taken and the current one released in one step, and the scheduler gives the released PC to whoever waits."""
        k = cur - 1
        played = round(max(0.0, self.film_t(s, now) - self.starts(s["durations"])[cur]), 2)
        # the visitor plays Phase k again, then this phase again: neither counts as done until it has played
        s["phases_done"] = [j for j in (s.get("phases_done") or []) if j < k]
        self._tx(s, "PHASE_PREVIOUS", actor, phase_of_station(cur), phase_of_station(k), cur, k, played=played)
        events = self._allocate(s, k, now, actor)
        if not events:  # cannot happen after the checks above; never leave the visitor half-moved
            raise ShowConflict(f"{s['company_name']} cannot go back to PC{k}: {(s.get('last_error') or {}).get('reason')}.")
        events[0][3]["previous"] = True
        events += self._schedule(now)
        return await self._emit_all(events)

    # ------------------------------------------------------------------ employees and queue

    async def claim(self, session_id: str, actor: Actor) -> Dict[str, Any]:
        emp = actor.get("id")
        if not emp:
            raise ShowForbidden("Sign in with your employee ID.")
        s = self._get(session_id)
        if s["state"] in TERMINAL:
            raise ShowError(f"{s['company_name']}'s visit has ended.")
        if s.get("employee_id") == emp:
            return self.snapshot()
        if s.get("employee_id"):
            raise ShowConflict(f"{s['company_name']} is already assigned to {self.employee_name(s['employee_id'])}.")
        s["employee_id"] = emp
        return await self.emit("EMPLOYEE_ASSIGNED", s, actor)

    async def release(self, session_id: str, actor: Actor) -> Dict[str, Any]:
        s = self._get(session_id)
        self._control(s, actor)
        if not s.get("employee_id"):
            return self.snapshot()
        s["employee_id"] = None
        return await self.emit("EMPLOYEE_RELEASED", s, actor)

    async def assign(self, session_id: str, employee_id: Optional[str], actor: Actor) -> Dict[str, Any]:
        self._admin(actor)
        s = self._get(session_id)
        if employee_id and employee_id not in self.employee_ids():
            raise ShowError(f"Unknown employee {employee_id}.")
        if s["state"] in TERMINAL:
            raise ShowError(f"{s['company_name']}'s visit has ended.")
        s["employee_id"] = employee_id or None
        return await self.emit("EMPLOYEE_ASSIGNED" if employee_id else "EMPLOYEE_RELEASED", s, actor)

    def _line_of(self, s: Dict[str, Any]) -> List[Dict[str, Any]]:
        if s["state"] == QUEUED:
            return self._order(QUEUED)
        if s["state"] == WAITING and s.get("want"):
            return self.queue(s["want"])
        return []

    async def move(self, session_id: str, delta: int, actor: Actor) -> Dict[str, Any]:
        """Reorder within the visitor's own line (waiting for the laptop, or for a station)."""
        self._admin(actor)
        s = self._get(session_id)
        line = self._line_of(s)
        if s not in line:
            raise ShowError("Only waiting visitors can be reordered.")
        i = line.index(s)
        j = max(0, min(len(line) - 1, i + int(delta)))
        if i == j:
            return self.snapshot()
        other = line[j]
        s["queue_pos"], other["queue_pos"] = other["queue_pos"], s["queue_pos"]
        return await self._emit_all([("QUEUE_REORDERED", s, actor, dict(station=s.get("want")))] + self._schedule())

    async def skip(self, session_id: str, actor: Actor) -> Dict[str, Any]:
        """Move a waiting visitor to the end of its line."""
        self._admin(actor)
        s = self._get(session_id)
        if s["state"] not in (QUEUED, WAITING):
            raise ShowError("Only waiting visitors can be skipped.")
        s["queue_pos"] = max((x.get("queue_pos") or 0 for x in self.sessions.values()), default=0) + 1
        return await self._emit_all([("VISITOR_SKIPPED", s, actor, dict(station=s.get("want")))] + self._schedule())

    async def cancel(self, session_id: str, actor: Actor, reason: str = "removed") -> Dict[str, Any]:
        """Remove a visitor (admin). Whatever it holds is released and the scheduler fills the station."""
        self._admin(actor)
        s = self._get(session_id)
        if s["state"] in TERMINAL:
            return self.snapshot()
        now = time.time()
        held = s.get("station")
        s.update(state=CANCELLED, cancelled_at=now, ended_reason=reason, started_at=None, paused_at=None, explain=False,
                 want=None)
        events = [("SESSION_CANCELLED", s, actor, dict(station=held))] + self._release(s, now) + self._schedule(now)
        return await self._emit_all(events)

    async def recover(self, session_id: str, actor: Actor) -> Dict[str, Any]:
        """An interrupted visitor goes back to the end of a waiting line: for the station it was interrupted on (its
        phase replays from the start), or for PC1 if it was between stations, or the laptop if its introduction was not
        done. It moves on by itself as soon as that station is free."""
        self._admin(actor)
        s = self._get(session_id)
        if s["state"] != INTERRUPTED:
            raise ShowError(f"{s['company_name']} is not interrupted.")
        now = time.time()
        s["queue_pos"] = max((x.get("queue_pos") or 0 for x in self.sessions.values()), default=0) + 1
        if s.get("intro_done_at") and s.get("durations"):
            k = s.get("interrupted_station") or s.get("interrupted_want") or STATIONS[0]
            # it had reached station k in order, so phases before it were complete (records older than this tracking)
            done = s.setdefault("phases_done", [])
            for j in range(STATIONS[0], k):
                if j not in done:
                    done.append(j)
            self._freeze(s, self.starts(s["durations"])[k])
            s.update(state=WAITING, segment=None, stage=None, want=k, station=None, paused_total=0.0, waiting_since=now)
        else:
            self._freeze(s, 0.0)
            s.update(state=QUEUED, segment=None, stage=None, want=None, station=None, paused_total=0.0)
        return await self._emit_all([("SESSION_RECOVERED", s, actor, dict(station=s.get("want")))] + self._schedule(now))

    def _interrupt(self, s: Dict[str, Any], now: float) -> None:
        s.update(interrupted_from=s["state"], interrupted_station=s.get("station"), interrupted_want=s.get("want"),
                 interrupted_stage=s.get("stage"), state=INTERRUPTED, frozen_t=self.film_t(s, now), started_at=None,
                 paused_at=None, explain=False, interrupted_at=now, want=None)

    async def reset_station(self, k: int, actor: Actor) -> Dict[str, Any]:
        """Admin: free one station. The visitor on it becomes INTERRUPTED (recoverable on that station), not lost."""
        self._admin(actor)
        if k not in self.stations:
            raise ShowError(f"Unknown station {k}.")
        now = time.time()
        owner = self.stations[k]["owner"]
        s = self.sessions.get(owner) if owner else None
        events: List[tuple] = []
        if s and s["state"] not in TERMINAL:
            self._interrupt(s, now)
            events.append(("SESSION_INTERRUPTED", s, actor, dict(station=k)))
            events += self._release(s, now)
        else:
            st = self.stations[k]
            st.update(owner=None, generation=st["generation"] + 1, since=now)
            events.append(("STATION_RESET", None, actor, dict(station=k)))
        events += self._schedule(now)
        return await self._emit_all(events)

    async def reset_all(self, actor: Actor) -> Dict[str, Any]:
        """Admin: free all five stations (every visitor on them becomes INTERRUPTED)."""
        self._admin(actor)
        snap = self.snapshot()
        for k in STATIONS:
            if self.stations[k]["owner"]:
                snap = await self.reset_station(k, actor)
        return snap

    # ------------------------------------------------------------------ audio routing (which speaker each window uses)

    async def set_audio_routing(self, cfg: Dict[str, Any], actor: Actor) -> Dict[str, Any]:
        """Admin: save which device each output is and which output each display uses; every window applies it now."""
        self._admin(actor)
        try:
            new = audio_routing.clean(cfg, int(self.audio.get("version") or 0) + 1)
        except audio_routing.RoutingError as exc:
            raise ShowError(str(exc))
        audio_routing.save(self._path("audio_routing.json"), new)
        self.audio = new
        logger.info("exhibition audio routing saved (version %d): %s", new["version"], new["screens"])
        snap = self.snapshot({"type": "AUDIO_ROUTING"})
        await self._broadcast(snap)
        return dict(audio=self.audio, reports=self.audio_reports)

    def audio_report(self, report: Dict[str, Any]) -> None:
        """A display window says which device it plays through now (or why it cannot), for the admin page."""
        screen = report.get("screen")
        if screen not in audio_routing.SCREENS:
            raise ShowError(f"Unknown display {screen}.")
        keep = {k: report.get(k) for k in ("route", "wanted", "device", "ok", "error", "supported", "labels", "version")}
        self.audio_reports[screen] = {k: (str(v)[:300] if isinstance(v, str) else v) for k, v in keep.items()
                                      if v is None or isinstance(v, (str, int, float, bool))}
        self.audio_reports[screen]["at"] = round(time.time(), 3)

    async def audio_test(self, screen: str, actor: Actor) -> Dict[str, Any]:
        """Admin: a display window plays a short test sound through its speaker ("all": every window at once, each its
        own tone, so Speaker A and Speaker B can be heard playing different sound together)."""
        self._admin(actor)
        if screen != "all" and screen not in audio_routing.SCREENS:
            raise ShowError(f"Unknown display {screen}.")
        await self._broadcast({"type": "COMMAND", "command": "audio-test", "screen": screen, "seq": self.seq})
        return dict(ok=True)

    async def reload_screen(self, screen: str, actor: Actor) -> Dict[str, Any]:
        """Admin: reload one display PC's page (it reconnects and picks up the current state)."""
        self._admin(actor)
        if screen not in SCREEN_IDS:
            raise ShowError(f"Unknown display {screen}.")
        await self._broadcast({"type": "COMMAND", "command": "reload", "screen": screen, "seq": self.seq}, screen=screen)
        return self.snapshot()

    def history(self, feedback_dir: Optional[str] = None) -> List[Dict[str, Any]]:
        """Every visitor (newest first) with its saved feedback, for the admin."""
        fb: Dict[str, List[Dict[str, Any]]] = {}
        if feedback_dir and os.path.isdir(feedback_dir):
            ids = set(self.sessions)
            for name in os.listdir(feedback_dir):
                if not name.endswith(".json"):
                    continue
                try:
                    with open(os.path.join(feedback_dir, name), "r", encoding="utf-8") as fh:
                        rec = json.load(fh)
                except Exception:  # noqa: BLE001 - a damaged record is skipped
                    continue
                if rec.get("session_id") in ids:
                    fb.setdefault(rec["session_id"], []).append(rec)
        now = time.time()
        rows = sorted(self.sessions.values(), key=lambda s: s.get("created_at") or 0, reverse=True)
        return [dict(self.public(s, now), feedback_records=fb.get(s["session_id"], [])) for s in rows]

    # ------------------------------------------------------------------ tunnel (robot-held monitors PC1-PC6)

    def _gated(self, k: Optional[int]) -> bool:
        from app.services.tunnel_link import TUNNEL_STATIONS

        return self.tunnel is not None and k in TUNNEL_STATIONS

    def _film_started(self, s: Dict[str, Any]) -> None:
        if s.get("segment") == "station" and s.get("robot") in ("up", "lowering"):
            raise ShowError(f"{s['company_name']}'s film has not started yet: press Bring down at PC{s['station']} first.")

    async def bring_down(self, session_id: str, actor: Actor) -> Dict[str, Any]:
        """The team member's button at a tunnel cabinet: the robot passes the ball on and brings the monitor down; the
        visitor's film starts when it is down (robot_moved). Repeated presses change nothing."""
        from app.services.tunnel_link import robot_of

        s = self._get(session_id)
        self._control(s, actor)
        k = s.get("station")
        if s["state"] not in (PRESENTING, PAUSED) or s.get("segment") != "station" or not self._gated(k):
            where = f"waiting for PC{s['want']}" if s["state"] == WAITING and s.get("want") else s["state"].replace("_", " ").lower()
            raise ShowError(f"{s['company_name']} is not at a tunnel cabinet ({where}).")
        if s.get("robot") != "up":
            return self.snapshot()  # already coming down, or down and playing
        gen = self.stations[k]["generation"]
        durs = s.get("durations") or []
        res = await self.tunnel.present(k, float(durs[k]) if k < len(durs) else None)
        if not res.get("ok"):
            reason = res.get("reason") or "the robot is not ready"
            self._tx(s, "ROBOT_REFUSED", actor, k, k, k, k, result="refused", reason=reason)
            raise ShowConflict(f"{robot_of(k)} cannot come down now: {reason}.")
        # the controller answered: still the same visitor on the same station? (otherwise the reconcile raises it again)
        if self.stations[k]["owner"] != session_id or self.stations[k]["generation"] != gen or s.get("robot") != "up":
            return self.snapshot()
        # pressed: remembered for this station visit, so the film still starts if the controller briefly reports the
        # robot up / out on its way down and it then reaches the cabin (robot_moved)
        s.update(robot="lowering", robot_at=time.time(), robot_pressed=gen)
        self._tx(s, "ROBOT_LOWERING", actor, k, k, k, k)
        return await self.emit("ROBOT_LOWERING", s, actor, station=k)

    async def _auto_call(self, now: float) -> None:
        """The visitor has reached a robot's station: the robot is called into the cabin at once (as if Bring down were
        pressed). A robot that cannot come yet (going back up, not ready) is asked again every few seconds."""
        if not self.tunnel_auto_call or self.tunnel is None or not self.tunnel.connected:
            return
        from app.services.tunnel_link import TUNNEL_STATIONS

        for k in TUNNEL_STATIONS:
            owner = self.stations[k]["owner"]
            s = self.sessions.get(owner) if owner else None
            if s is None or s["state"] not in (PRESENTING, PAUSED) or s.get("station") != k or s.get("robot") != "up":
                continue
            if now - self._call_sent.get(k, 0.0) < 3.0:
                continue
            self._call_sent[k] = now
            try:
                await self.bring_down(owner, {"admin": True, "auto": True})
            except (ShowError, ShowConflict, ShowForbidden) as exc:
                logger.info("exhibition: robot for PC%d not called yet: %s", k, exc)

    async def robot_moved(self, robot: str, pos: str) -> None:
        """The controller reports a monitor's position: up | lowering | down | raising | out."""
        from app.services.tunnel_link import station_of

        k = station_of(robot)
        if k is None:
            return
        now = time.time()
        owner = self.stations[k]["owner"]
        s = self.sessions.get(owner) if owner else None
        mine = s is not None and s["state"] in (PRESENTING, PAUSED) and s.get("station") == k
        # Bring down was pressed for this visitor at this station visit (not an earlier one, not by hand on the robot)
        pressed = mine and s.get("robot_pressed") == self.stations[k]["generation"]
        if mine and pos == "down" and (s.get("robot") == "lowering" or (s.get("robot") == "up" and pressed)):
            # the monitor is in front of the visitor: the film starts now, from the first frame of this phase
            s.update(robot="down", started_at=now, paused_at=None, paused_total=0.0, frozen_t=0.0, base=self.starts(s["durations"])[k],
                     state=PRESENTING, explain=False, stage=k, stage_started_at=now, station_started_at=now)
            self._tx(s, "ROBOT_DOWN", None, k, k, k, k)
            await self.emit("ROBOT_DOWN", s, None, station=k)
        elif mine and pos in ("up", "out") and s.get("robot") == "lowering":
            # the robot did not come down (fault, or it went back): the button can be pressed again
            s["robot"] = "up"
            logger.warning("exhibition: %s reported %s while coming down for %s at PC%d - its film starts if it still "
                           "comes down, otherwise press Start again", robot, pos, s["company_name"], k)
            self._tx(s, "ROBOT_NOT_DOWN", None, k, k, k, k, result="refused", reason=f"robot {robot} is {pos}")
            await self.emit("ROBOT_MOVED", s, None, station=k, robot=robot, pos=pos)
        else:
            await self.emit("ROBOT_MOVED", None, None, station=k, robot=robot, pos=pos)
        await self._reconcile_tunnel(now)

    async def tunnel_changed(self) -> None:
        """The controller connected or disconnected (or sent every robot's position)."""
        connected = bool(self.tunnel and self.tunnel.connected)
        await self.emit("TUNNEL_CONNECTED" if connected else "TUNNEL_DISCONNECTED", None, None)
        await self._reconcile_tunnel(time.time())

    async def _reconcile_tunnel(self, now: float) -> None:
        """A monitor that is down with nobody's film on it goes back up (phase over, Next, Previous, removed, reset)."""
        if self.tunnel is None or not self.tunnel.connected:
            return
        from app.services.tunnel_link import TUNNEL_STATIONS, robot_of

        for k in TUNNEL_STATIONS:
            if self.tunnel.positions.get(robot_of(k)) != "down":
                continue
            owner = self.stations[k]["owner"]
            s = self.sessions.get(owner) if owner else None
            playing = (s is not None and s["state"] in (PRESENTING, PAUSED) and s.get("station") == k
                       and s.get("robot") in ("lowering", "down"))
            if not playing and now - self._raise_sent.get(k, 0.0) > 2.0:
                self._raise_sent[k] = now
                await self.tunnel.video_done(k)

    # ------------------------------------------------------------------ clock

    def _ensure_ticker(self) -> None:
        loop = asyncio.get_running_loop()
        if self._task is None or self._task.done() or self._task.get_loop() is not loop:
            self._task = loop.create_task(self._ticker())
        if self.sync is not None:
            self.sync.ensure_running()
        if self.tunnel is not None:
            self.tunnel.ensure_running()

    async def _feedback_timeouts(self, now: float) -> None:
        """A contact form nobody fills in closes by itself (feedback_timeout), so Phase 6 and the laptop free up."""
        if self.feedback_timeout <= 0:
            return
        for s in list(self.sessions.values()):
            if s["state"] == FEEDBACK and now - (s.get("feedback_at") or now) >= self.feedback_timeout:
                try:
                    await self.feedback_done(s["session_id"], self.stations[LAST]["generation"], submitted=False)
                except ShowError as exc:
                    logger.warning("contact form timeout for %s: %s", s.get("company_name"), exc)

    async def step(self, now: Optional[float] = None) -> None:
        """One tick: each running visitor's own clock (end of introduction, end of a station's phase), stations going
        online / offline, then the scheduler (which also covers a station that has just come back)."""
        now = time.time() if now is None else now
        for s in list(self.sessions.values()):
            if s["state"] not in RUNNING or s.get("started_at") is None:
                continue
            ft = self.film_t(s, now)
            if s["state"] == INTRO_PLAYING:
                if ft >= s["durations"][0]:
                    await self._end_intro(s)
            elif ft >= self._stage_end(s, s["station"]):
                await self._phase_done(s)
        screens = self.screens(now)
        for scr in screens:
            k = scr["stage"]
            if self._online.get(k) != scr["connected"]:
                first = k not in self._online
                self._online[k] = scr["connected"]
                if not first or scr["connected"]:
                    await self.emit("STATION_ONLINE" if scr["connected"] else "STATION_OFFLINE", None, None, station=k)
        await self.schedule()
        await self._feedback_timeouts(now)
        await self._auto_call(now)
        await self._reconcile_tunnel(now)
        if now - self._last_hb >= HEARTBEAT:
            self._last_hb = now
            # answered by the page on message receipt: a browser runs that at once even in a hidden tab, where its
            # own 2 s ping timer can be throttled to once a minute (which made stations look offline)
            for ws, meta in list(self.clients.items()):
                if meta.get("screen"):
                    try:
                        await ws.send_json({"type": "HB", "t": now})
                    except Exception:  # noqa: BLE001 - a closed socket; the disconnect follows
                        pass

    async def _ticker(self) -> None:
        while True:
            try:
                await asyncio.sleep(TICK)
                await self.step()
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001 - the clock must keep running
                logger.warning("exhibition ticker: %s", exc)

    # ------------------------------------------------------------------ sockets

    async def connect(self, ws: WebSocket, role: str, screen: Optional[str], employee: Optional[str] = None) -> None:
        screen = screen if screen in SCREEN_IDS else None
        employee = self.find_employee(employee)
        self.clients[ws] = dict(role=role, screen=screen, employee=employee)
        if screen:
            self.last_seen[screen] = time.time()
        self._ensure_ticker()
        await ws.send_json(self.snapshot({"type": "STATE"}))
        if screen:
            await self.step()  # announces the station online and fills it at once if someone waits for it
        elif employee:
            await self.emit("EMPLOYEES")

    async def disconnect(self, ws: WebSocket) -> None:
        meta = self.clients.pop(ws, None)
        if meta and meta.get("screen"):
            await self.step()
        elif meta and meta.get("employee"):
            await self.emit("EMPLOYEES")

    def seen(self, ws: WebSocket, hidden: Optional[bool] = None) -> None:
        meta = self.clients.get(ws)
        if meta and meta.get("screen"):
            self.last_seen[meta["screen"]] = time.time()
            if hidden is not None:
                meta["hidden"] = bool(hidden)


def _live_manager() -> ShowManager:
    m = ShowManager()
    try:
        from app.services.exhibition_sync import SupabaseSync

        SupabaseSync(m.dir).attach(m)
    except Exception as exc:  # noqa: BLE001 - the exhibition runs without the cloud copy
        logger.error("exhibition Supabase copy not available: %s", exc)
    if settings.TUNNEL_CONTROLLER_URL:
        from app.services.tunnel_link import TunnelLink

        m.tunnel = TunnelLink(settings.TUNNEL_CONTROLLER_URL, m)
        m.tunnel_phase_seconds = float(settings.TUNNEL_PHASE_SECONDS)
        m.tunnel_auto_call = bool(settings.TUNNEL_AUTO_CALL)
        logger.info("tunnel show controller: %s (PC1-PC5 wait for Bring down)", settings.TUNNEL_CONTROLLER_URL)
    m.phase6_on_laptop = bool(settings.PHASE6_ON_LAPTOP)
    m.feedback_timeout = float(settings.FEEDBACK_TIMEOUT_SECONDS)
    return m


show_manager = _live_manager()
