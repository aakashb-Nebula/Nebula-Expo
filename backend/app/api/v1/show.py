"""Exhibition API: the main visitor application on the laptop (/), the admin application (/controller), employees'
phones (/employee) and the six display PCs (/display/phase-1..6). See services/show_manager.py for the session states and the two shared resources.

REST for commands, one WebSocket per page for state. Every device reaches it through the laptop's Vite server
(http://<laptop-ip>:5173/api/v1/show/...), the same origin as the page.

Who may do what is decided here, on the server:
- admin: requests made on the laptop itself (loopback). Vite forwards each device's own address in X-Forwarded-For
  (`xfwd`), and the last entry is the one Vite saw, so a phone or display PC is never taken for the laptop.
- employee: the employee ID sent in X-Nebula-Employee (NKL1, NKL2, ... as configured in employees.json; no password,
  as agreed for this exhibition). An employee controls only the visitors assigned to them. An employee entry marked
  "admin": true is also an admin (the admin application on another device).
"""
import socket
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from app.core.logging import get_logger
from app.schemas.visitor import VisitorContactRequest, VisitorContactResponse
from app.services import show_manager as sm

logger = get_logger("api.show")
router = APIRouter(prefix="/show", tags=["Exhibition sessions"])

LOOPBACK = {"127.0.0.1", "::1", "localhost", "::ffff:127.0.0.1"}


def _is_local_laptop_origin(origin: str) -> bool:
    """True when the request originated from this laptop itself (loopback or its own LAN interface IP)."""
    if not origin:
        return False
    clean = origin.split("%")[0].strip()
    if clean in LOOPBACK:
        return True
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None):
            addr = info[4][0].split("%")[0]
            if clean == addr or (clean.startswith("::ffff:") and clean[7:] == addr):
                return True
    except OSError:
        pass
    return False


def _origin_of(request: Request) -> str:
    """The address of the device the request really comes from."""
    host = request.client.host if request.client else ""
    fwd = request.headers.get("x-forwarded-for")
    # Final round: the forwarded address is believed only from the laptop's own proxy (Vite on this machine appends the
    # device's real address last). Since LAN pages may call the backend directly (backendUrl.ts, backend on 0.0.0.0),
    # a device could otherwise send "X-Forwarded-For: 127.0.0.1" itself and be taken for the laptop (admin).
    via_local_proxy = host.split("%")[0] in LOOPBACK
    return fwd.split(",")[-1].strip() if fwd and via_local_proxy else host


def actor_of(request: Request) -> sm.Actor:
    origin = _origin_of(request)
    emp = sm.show_manager.find_employee(request.headers.get("x-nebula-employee"))
    return {"id": emp, "admin": _is_local_laptop_origin(origin) or sm.show_manager.is_admin_id(emp)}


def _phase0_device(origin: str) -> bool:
    """True when this device may run the Phase Zero page (settings PHASE0_REMOTE: empty = this PC only, "lan" = any
    device on the private network, or a list of addresses)."""
    import ipaddress

    from app.core.config import settings

    allow = (settings.PHASE0_REMOTE or "").strip().lower()
    if allow in ("", "0", "off", "false", "no"):
        return False
    clean = origin.split("%")[0].strip().lower()
    if clean.startswith("::ffff:"):
        clean = clean[7:]
    if allow in ("lan", "1", "on", "true", "yes"):
        try:
            return ipaddress.ip_address(clean).is_private
        except ValueError:
            return False
    return clean in {x.strip() for x in allow.split(",") if x.strip()}


def phase0_actor(request: Request) -> sm.Actor:
    """Who is asking, for the Phase Zero page's own commands only (start, pause, resume and remove a visitor's
    introduction): the page may run on a TV that is not this PC (PHASE0_REMOTE). Everything else (the admin page,
    the stations, the settings) still needs this PC or an admin employee."""
    a = actor_of(request)
    if not a["admin"] and _phase0_device(_origin_of(request)):
        return {"id": a["id"], "admin": True, "phase0": True}
    return a


def _intro_actor(request: Request, session_id: str) -> sm.Actor:
    """Pause, resume and remove from a Phase Zero device (PHASE0_REMOTE): only for a visitor that is still queued or at
    its introduction. A visitor on the robot monitors is never touched from there."""
    a = actor_of(request)
    if a["admin"]:
        return a
    s = sm.show_manager.sessions.get(session_id)
    at_intro = bool(s) and (s["state"] in (sm.QUEUED, sm.INTRO_PLAYING) or (s["state"] == sm.PAUSED and s.get("segment") == "intro"))
    return phase0_actor(request) if at_intro else a


async def _run(coro):
    try:
        return await coro
    except sm.ShowNotFound as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except sm.ShowForbidden as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except sm.ShowConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except sm.ShowError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


class SessionRef(BaseModel):
    session_id: str


class IntroStart(SessionRef):
    durations: List[float] = Field(..., description="Seconds of each of the film's six scenes as it plays them (the first is split at the start of Phase 1: laptop = Welcome + Phase 0, PC1 = Phase 1), or one length per screen (seven)")


class PlayReq(SessionRef):
    force: bool = Field(False, description="Start although a display PC is disconnected (its phase is not shown)")


class PauseReq(SessionRef):
    explain: bool = False


class GotoReq(SessionRef):
    stage: int
    from_stage: Optional[int] = Field(None, description="The phase stage the click was made on (required)")
    generation: Optional[int] = Field(None, description="The station generation the page saw (stale clicks are ignored)")
    action: Optional[str] = Field(None, pattern="^(next|previous|restart)$",
                                  description="next: end this phase and move on; previous: go back to the previous phase "
                                              "on its PC (only when that PC is free); restart: replay this phase. "
                                              "Without it, a higher stage means next and any other means restart.")


class FeedbackDone(SessionRef):
    generation: int


class AssignReq(SessionRef):
    employee_id: Optional[str] = None


class MoveReq(SessionRef):
    delta: int


class CancelReq(SessionRef):
    reason: str = "removed"


class ReloadReq(BaseModel):
    screen: str


class EntryPhaseReq(BaseModel):
    entry_phase: int = Field(..., ge=1, le=6, description="the visitor ahead must reach this phase before the next one starts Phase 1 (1: no waiting)")


class SlideSecondsReq(BaseModel):
    slide_seconds: float = Field(..., ge=0, le=90, description="robot phases 1-5: seconds each deck slide stays (5-90; 0 = off)")


class StationReq(BaseModel):
    station: int = Field(..., ge=1, le=6, description="1 = PC1 (Phase 1) ... 6 = PC6 (Phase 6)")


def _visitor_info(session_id: str) -> Dict[str, Any]:
    """The visitor's company and template, from the presentation prepared for its session (saved to disk too, so a
    recovered visitor can still be presented after a backend restart)."""
    from app.services.visitor_orchestrator import visitor_orchestrator
    import os

    try:
        content = visitor_orchestrator.get_presentation_content(session_id)
    except Exception:  # noqa: BLE001
        content = None
    if not content:
        raise HTTPException(status_code=404, detail="This visitor's presentation is not prepared on the server.")
    try:
        # always the current presentation (a session re-prepared for another company replaces its older copy)
        path = os.path.join(visitor_orchestrator.presentations_dir, f"{session_id}.json")
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(content.model_dump_json())
    except Exception as exc:  # noqa: BLE001
        logger.warning("could not keep presentation %s on disk: %s", session_id, exc)
    dom = content.selected_domain if isinstance(content.selected_domain, dict) else {"id": content.selected_domain}
    return dict(company_id=content.company_id, company_name=content.company_name, logo_url=content.logo_url,
                verified=content.verification_status == "verified",
                template=dict(sector_id=dom.get("sector_id"), subsector=dom.get("subsector"), name=dom.get("name"),
                              classification=dom.get("classification")))


@router.get("/config", summary="Which display PC shows which phase; the employees")
async def show_config():
    return {"displays": sm.DISPLAYS, "stages": sm.STAGE_TITLES, "employees": sm.show_manager.employees,
            "feedback_screen": sm.FEEDBACK_SCREEN}


@router.get("/whoami", summary="Whether this device is the admin (the laptop) and which employee it is")
async def whoami(request: Request):
    a = actor_of(request)
    return {"admin": a["admin"], "employee": a["id"],
            "employee_name": sm.show_manager.employee_name(a["id"]) if a["id"] else None}


@router.get("/history", summary="Admin: every visitor (newest first) with its feedback / contact form and transitions")
async def show_history(request: Request):
    from app.services.lead_service import lead_service

    if not actor_of(request)["admin"]:
        raise HTTPException(status_code=403, detail="Only the admin can see the session history.")
    rows = sm.show_manager.history(lead_service.feedback_dir)
    contacts = lead_service.contacts_for({r["session_id"] for r in rows})
    for r in rows:
        c = contacts.get(r["session_id"])
        r["contact"] = {k: c.get(k) for k in ("full_name", "company_name", "designation", "work_email", "mobile_number",
                                              "area_of_interest", "additional_requirements", "submitted_at")} if c else None
        r["transitions"] = sm.show_manager.sessions[r["session_id"]].get("transitions") or []
    return {"sessions": rows}


@router.get("/transitions/{session_id}", summary="Admin / the visitor's employee: the visitor's phase transition history")
async def show_transitions(session_id: str, request: Request):
    a = actor_of(request)
    s = sm.show_manager.sessions.get(session_id)
    if not s:
        raise HTTPException(status_code=404, detail="No such visitor session.")
    if not a["admin"] and s.get("employee_id") != a["id"]:
        raise HTTPException(status_code=403, detail="Only the admin or the visitor's employee can see this.")
    return {"session_id": session_id, "transitions": s.get("transitions") or []}


@router.get("/sync", summary="Admin: the Supabase copy - enabled, pending / retrying / synced, last error")
async def sync_status(request: Request):
    if not actor_of(request)["admin"]:
        raise HTTPException(status_code=403, detail="Only the admin can see the sync status.")
    sync = sm.show_manager.sync
    return sync.view() if sync else {"enabled": False, "state": "disabled"}


@router.post("/sync/retry", summary="Admin: try the Supabase copy again now")
async def sync_retry(request: Request):
    if not actor_of(request)["admin"]:
        raise HTTPException(status_code=403, detail="Only the admin can do this.")
    sync = sm.show_manager.sync
    if sync:
        sync.retry_now()
        await sync.flush()
    return sync.view() if sync else {"enabled": False, "state": "disabled"}


@router.post("/contact", summary="PC6: the visitor's contact form - saved first, then the journey completes and PC6 is freed")
async def submit_contact(req: VisitorContactRequest):
    """Validated on the server. Saved locally first (and queued for Supabase); only a saved form completes the
    visitor's journey and frees PC6. A repeated submission returns the same record (no duplicate, no second
    completion). A form that cannot be saved does not complete the visitor: the page offers a retry."""
    from app.services.lead_service import lead_service

    mgr = sm.show_manager
    s = mgr.sessions.get(req.session_id)
    if not s or s["state"] == sm.CANCELLED:
        raise HTTPException(status_code=404, detail="This visitor's session is not active.")
    try:
        record, created = lead_service.record_contact(req, company_id=s.get("company_id"))
    except Exception as exc:  # noqa: BLE001 - disk full, permissions: the visitor is not completed
        logger.error("contact for %s not saved: %s", req.session_id, exc)
        raise HTTPException(status_code=500, detail="Your details could not be saved. Please try again.")
    if created:
        mgr.contact_saved(record)
    why = mgr.contact_allowed(req.session_id, req.generation if req.generation is not None else -1)
    completed = s["state"] == sm.COMPLETED
    if why is None and not completed:
        await _run(mgr.feedback_done(req.session_id, mgr.stations[sm.LAST]["generation"], how="contact"))
        completed = True
    return VisitorContactResponse(contact_id=record["id"], session_id=req.session_id, saved=True, duplicate=not created,
                                  completed=completed,
                                  message="Thank you. Our team will be in touch." if completed else
                                  "Thank you. Your details are saved.")


@router.get("/state", summary="Every visitor session, the laptop, the six stations with their queues, and the employees")
async def show_state():
    return sm.show_manager.snapshot()


@router.post("/register", summary="Visitor application (laptop): queue the visitor it just identified and prepared")
async def register(req: SessionRef, request: Request):
    info = _visitor_info(req.session_id)
    return await _run(sm.show_manager.register(req.session_id, info, phase0_actor(request), source="laptop"))


@router.post("/intro", summary="Laptop: start this visitor's Welcome and Phase 0 (needs the laptop free)")
async def intro(req: IntroStart, request: Request):
    return await _run(sm.show_manager.intro_start(req.session_id, req.durations, phase0_actor(request)))


@router.post("/bring-down", summary="Tunnel: the team member's button - the robot passes the ball on and brings the visitor's monitor down; the film starts when it is down")
async def bring_down(req: SessionRef, request: Request):
    return await _run(sm.show_manager.bring_down(req.session_id, actor_of(request)))


@router.post("/play", summary="Admin override (Start anyway): give a waiting visitor the station it waits for now (normal allocation is automatic)")
async def play(req: PlayReq, request: Request):
    return await _run(sm.show_manager.play(req.session_id, actor_of(request), req.force))


@router.post("/pause", summary="Pause one visitor (explain=true: Explain Mode)")
async def pause(req: PauseReq, request: Request):
    return await _run(sm.show_manager.pause(req.session_id, _intro_actor(request, req.session_id), req.explain))


@router.post("/resume", summary="Resume one visitor from exactly where it paused")
async def resume(req: SessionRef, request: Request):
    return await _run(sm.show_manager.resume(req.session_id, _intro_actor(request, req.session_id)))


@router.post("/goto", summary="Previous / Next phase for one visitor")
async def goto(req: GotoReq, request: Request):
    return await _run(sm.show_manager.goto(req.session_id, req.stage, actor_of(request), req.from_stage, req.generation,
                                                req.action))


@router.post("/feedback", summary="Display PC 6: the visitor's feedback is saved; complete and release PC6")
async def feedback(req: FeedbackDone, request: Request):
    return await _run(sm.show_manager.feedback_done(req.session_id, req.generation, True, actor_of(request)))


@router.post("/close", summary="Employee / admin: close the feedback step without feedback; release the displays")
async def close(req: SessionRef, request: Request):
    return await _run(sm.show_manager.close_feedback(req.session_id, actor_of(request)))


@router.post("/claim", summary="Employee: claim an unassigned visitor")
async def claim(req: SessionRef, request: Request):
    return await _run(sm.show_manager.claim(req.session_id, actor_of(request)))


@router.post("/release", summary="Employee / admin: release a visitor's assignment")
async def release(req: SessionRef, request: Request):
    return await _run(sm.show_manager.release(req.session_id, actor_of(request)))


@router.post("/assign", summary="Admin: assign (or unassign) a visitor to an employee")
async def assign(req: AssignReq, request: Request):
    return await _run(sm.show_manager.assign(req.session_id, req.employee_id, actor_of(request)))


@router.post("/move", summary="Admin: move a waiting visitor up (-1) or down (+1) in its line")
async def move(req: MoveReq, request: Request):
    return await _run(sm.show_manager.move(req.session_id, req.delta, actor_of(request)))


@router.post("/skip", summary="Admin: move a waiting visitor to the end of its line")
async def skip(req: SessionRef, request: Request):
    return await _run(sm.show_manager.skip(req.session_id, actor_of(request)))


@router.post("/cancel", summary="Admin: remove a visitor (releases what it holds)")
async def cancel(req: CancelReq, request: Request):
    return await _run(sm.show_manager.cancel(req.session_id, _intro_actor(request, req.session_id), req.reason))


@router.post("/recover", summary="Admin: return an interrupted visitor to its waiting line")
async def recover(req: SessionRef, request: Request):
    return await _run(sm.show_manager.recover(req.session_id, actor_of(request)))


@router.post("/settings/entry-phase", summary="Admin: the next visitor starts Phase 1 only when the visitor ahead has reached this phase")
async def set_entry_phase(req: EntryPhaseReq, request: Request):
    return await _run(sm.show_manager.set_entry_phase(req.entry_phase, actor_of(request)))


@router.post("/settings/slide-seconds", summary="Admin: robot phases 1-5, how long each deck slide stays (the robot stays in its cabin until the whole deck is over)")
async def set_slide_seconds(req: SlideSecondsReq, request: Request):
    return await _run(sm.show_manager.set_slide_seconds(req.slide_seconds, actor_of(request)))


@router.post("/stations/reset", summary="Admin: free one station (the visitor on it becomes INTERRUPTED, recoverable)")
async def reset_station(req: StationReq, request: Request):
    return await _run(sm.show_manager.reset_station(req.station, actor_of(request)))


@router.post("/stations/reset-all", summary="Admin: free all six stations (their visitors become INTERRUPTED)")
@router.post("/displays/reset", include_in_schema=False)
async def reset_all_stations(request: Request):
    return await _run(sm.show_manager.reset_all(actor_of(request)))


class AudioRoutingReq(BaseModel):
    outputs: Dict[str, Any] = Field(default_factory=dict, description="speakerA / speakerB / tv: {label, n, id}")
    screens: Dict[str, str] = Field(default_factory=dict, description="display -> speakerA / speakerB / tv / default")


class AudioTestReq(BaseModel):
    screen: str = Field(..., description="a display (phase-0 … phase-6, steady) or all")


@router.get("/audio", summary="Audio routing: the saved setting and what each display window plays through now")
async def get_audio_routing():
    return dict(audio=sm.show_manager.audio, reports=sm.show_manager.audio_reports)


@router.put("/audio", summary="Admin: save the audio routing (every display window applies it at once)")
async def put_audio_routing(req: AudioRoutingReq, request: Request):
    return await _run(sm.show_manager.set_audio_routing(req.model_dump(), actor_of(request)))


@router.post("/audio/report", summary="A display window reports the speaker it plays through")
async def audio_report(report: Dict[str, Any]):
    try:
        sm.show_manager.audio_report(report)
    except sm.ShowError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return dict(ok=True)


@router.post("/audio/test", summary="Admin: a display window (or all) plays a short test sound on its speaker")
async def audio_test(req: AudioTestReq, request: Request):
    return await _run(sm.show_manager.audio_test(req.screen, actor_of(request)))


@router.post("/displays/reload", summary="Admin: reload one display PC's page")
async def reload_display(req: ReloadReq, request: Request):
    return await _run(sm.show_manager.reload_screen(req.screen, actor_of(request)))


@router.websocket("/ws")
async def show_socket(ws: WebSocket, role: str = "display", screen: Optional[str] = None, employee: Optional[str] = None):
    """Server -> client: snapshots {type, seq, event, server_time, sessions, laptop, displays, employees, ...} and
    commands {type: 'COMMAND'}. Client -> server: {type: 'ping', t0} every ~2 s (answered with the server's clock)."""
    import time

    await ws.accept()
    mgr = sm.show_manager
    await mgr.connect(ws, role, screen, employee)
    try:
        while True:
            msg = await ws.receive_json()
            mgr.seen(ws, msg.get("hidden") if isinstance(msg, dict) else None)
            if isinstance(msg, dict) and msg.get("type") == "ping":
                await ws.send_json({"type": "pong", "t0": msg.get("t0"), "server_time": time.time()})
    except WebSocketDisconnect:
        pass
    except Exception:  # noqa: BLE001 - malformed message or network drop: treat as a disconnect
        pass
    finally:
        await mgr.disconnect(ws)
