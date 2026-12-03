# Exhibition: visitor app, admin app, six independent display stations, employee phones

NEBULA ECI runs as a continuous multi-visitor pipeline. The laptop (homepage) identifies a visitor and plays its
Welcome and Phase 0, then is free for the next company at once. Each of the six display PCs is an independent station
with a fixed phase (PC k = Phase k). Visitors move PC1 → PC2 → … → PC6, and different visitors use different PCs at
the same time:

| PC | Phase | Example at one moment |
|---|---|---|
| Laptop | Identification, Welcome, Phase 0 | LG |
| PC1 | Phase 1 | Thriveni |
| PC2 | Phase 2 | CRI |
| PC3 | Phase 3 | (available) |
| PC4 | Phase 4 | (available) |
| PC5 | Phase 5 | (available) |
| PC6 | Phase 6, then the contact form | (available) |

A visitor waits only when the next station it needs is in use or offline. The homepage never waits for the display
PCs (regression tests: `backend/tests/test_concurrent_six_pcs.py`).

## URLs

| Device | URL | Shows |
|---|---|---|
| Laptop, visitor screen | `http://localhost:5173/` | Camera, voice and search identification; confirmation with company information; Welcome and Phase 0; then straight back to identification. |
| Laptop, operator window | `http://localhost:5173/controller` | Admin: the six stations, every visitor, the queue for each phase, employees, history with contact details and phase history, Supabase sync status, all overrides. No identification. |
| PC1 – PC6 | `http://<laptop-ip>:5173/display/phase-1` … `/display/phase-6` | Its fixed phase, for whichever visitor holds that station; PC6 adds the contact form. |
| Employee phones | `http://<laptop-ip>:5173/employee` | Sign in with NKL1…NKL6; claim visitors; follow them through the pipeline; Explain / pause / resume your own visitors. |
| (single screen) | `http://localhost:5173/kiosk` | The original single-screen kiosk, unchanged. |

**Moving from the five-PC layout:** the URL names still name the phase, so the PC that showed `/display/phase-2`
still shows Phase 2 (now called PC2). The new sixth PC opens `/display/phase-1`. A saved `state.json` from the five-PC
layout is moved onto the new layout when the backend starts (running visitors are interrupted, as after any restart).

## Timings (unchanged, 170 s)

| Stage | Where | Seconds |
|---|---|---:|
| Welcome | laptop | 5 |
| Phase 0 | laptop | 15 |
| Phase 1 | PC1 | 15 |
| Phase 2 – Phase 6 | PC2 – PC6 | 27 each |

These are configurable in `backend/.env`: `FILM_WELCOME_SECONDS`, `FILM_PHASE0_SECONDS`, `FILM_PHASE1_SECONDS` and
`FILM_DISPLAY_PHASE_SECONDS`. The film itself is unchanged (six scenes; the first is Welcome + Phase 0 + Phase 1): the
visitor's timeline cuts that first scene where Phase 1 begins, so the laptop plays the first 20 s and PC1 the last 15 s.
Each visitor has its own clock. On a station it plays exactly that station's phase, and the backend's timestamps drive
every screen, so refreshing or reconnecting a page never resets a timer.

## A visitor's journey

1. Identified and introduced on the laptop (`QUEUED` → `INTRO_PLAYING`). At the end of Phase 0 the laptop is free
   at once.
2. `WAITING` for PC1 (Phase 1). PC1 is taken at once if it is free and online; otherwise the visitor waits in PC1's
   queue (first come, first served) without holding the laptop.
3. `PRESENTING` on PC k. When the phase ends:
   - if PC k+1 is free and online, the visitor moves there at once, and PC k is released in the same step and given
     to the next visitor waiting for it;
   - otherwise the visitor stays on PC k (`WAITING` for PC k+1; PC k shows "Phase done · moving to PC k+1 when it is
     free"). Nothing is interrupted, and nobody else is pushed out.
4. On PC6, after Phase 6: the contact form **Let's Stay Connected** (state `FEEDBACK`), shown on PC6 only. Saving it
   completes the visitor (`COMPLETED`), and PC6 goes to the next visitor waiting for it.

Other states:
- `PAUSED` / Explain: only that visitor, on its own station.
- `CANCELLED`: removed by the admin.
- `INTERRUPTED`: backend restart or a station reset. Never resumed silently. The admin's **Recover** puts the visitor
  back in the queue for the station it was on, where its phase replays.

## How the scheduler stays safe

- **One authority.** `backend/app/services/show_manager.py` holds every visitor record, the laptop lock and five
  station locks. There is no other session manager.
- **Station lock.** Each lock has an owner and a generation number. Every allocation and release raises the
  generation, and PC6's contact form carries it, so a stale message never acts on the next visitor.
- **Atomic scheduling.** Downstream first (PC6 → PC1), each free, online station goes to the first visitor in its
  queue. The new station is taken and the previous one released in one synchronous step on the server's single event
  loop. No other command can run in between, so a station never has two visitors and a visitor never holds two
  stations, even when several phases end at the same moment.
- **Phase order is enforced.** A station is given only after the previous phase completed (Phase 2 only after Phase 1);
  a refused start is recorded and shown to the admin.
- **Every transition is recorded** on the visitor: previous / new phase and station, trigger (automatic, employee or
  admin), seconds played, ended early or not, result. Admin: **Phase history** on each visitor.
- **Idempotent commands.** Previous / Next / Restart must name the phase (and station generation) they were pressed on, or the
  server refuses them; a click that arrives after the visitor moved on is ignored and recorded. A repeat contact form returns the same record, and a repeated
  start or pause changes nothing.
- **Offline stations.** A PC whose page stops pinging for 7 s is `OFFLINE`. It is not allocated, its queue waits, and
  everything else keeps running. Scheduling resumes by itself when it reconnects. The admin can **Start anyway** to
  allocate an offline station.

## Real-time events

Every page gets a full snapshot on connect and after every change: visitors, laptop, the five stations with their
queues, and employees. Each event carries `event_id`, `seq`, `type`, `at`, `session_id` / `visitor_id`, `station`,
`phase` and `station_generation`. Pages ignore older sequence numbers.

| Group | Events |
|---|---|
| Visitor lifecycle | `VISITOR_QUEUED`, `INTRO_STARTED`, `INTRO_COMPLETED`, `VISITOR_WAITING`, `SESSION_COMPLETED`, `SESSION_CANCELLED`, `SESSION_INTERRUPTED`, `SESSION_RECOVERED` |
| Stations | `STATION_ALLOCATED`, `STATION_RELEASED`, `STATION_RESET`, `STATION_ONLINE`, `STATION_OFFLINE` |
| Playback | `PHASE_COMPLETED`, `PHASE_RESTARTED`, `SESSION_PAUSED`, `EXPLAIN_STARTED`, `SESSION_RESUMED` |
| Contact form | `FEEDBACK_REQUESTED` (form open on PC6), `CONTACT_SUBMITTED`, `FEEDBACK_CLOSED` (closed by staff without details); `FEEDBACK_SUBMITTED` from older pages |
| Employees and queues | `EMPLOYEE_ASSIGNED`, `EMPLOYEE_RELEASED`, `QUEUE_REORDERED`, `VISITOR_SKIPPED` |

## Employees and the admin

- **Employees.** IDs live in `backend/storage/processed/exhibition/employees.json` (default NKL1–NKL6), with no
  password and any letter case.
  - An employee claims a visitor (atomically) and sees, for each of their visitors: phase, station, queue position,
    time left and status, plus the live pipeline (who is on which PC).
  - They get notices when their visitor is queued, allocated, moves on, finishes a phase, reaches PC6, shares contact details,
    or is interrupted.
  - Controls work only on their own visitors (the server answers 403 otherwise), and a pause affects only that visitor:
    - Pause / Resume and Explain in one row;
    - **Previous** and **Next** as two large buttons in a row that never moves, each saying where it goes:
      - Next ends the current phase now; the visitor moves on when the next PC is free (on PC6 it opens the contact form).
      - Previous goes back to the previous phase on its own PC, from its start. It is offered only when that PC is free,
        online and nobody waits for it; otherwise the button is disabled with the reason. Never on PC1: Phase 0
        played on the laptop.
    - Restart this phase (smaller, below them). Each asks for confirmation.
- **Admin.** `/controller` opened on the laptop itself, or an employee entry with `"admin": true`. It provides:
  - **A · Stations:** the five PCs as cards — state, visitor, employee, session, time left, connection and heartbeat,
    next in queue, with reload PC, reset station and start anyway.
  - **B · Visitors:** one table — ID, company, employee, phase, station, queue position, status, time left, and
    progress through Phases 1–6.
  - **C · Queues:** one queue per phase.
  - **Per visitor:** pause, resume, Explain, replay or end phase, reassign, reorder, skip, remove, recover.
  - **Reset all stations,** history with each visitor's contact details (admin only), phase history, the employees and
    the Supabase copy's status (with Retry).
  - Station cards warn when a PC's page is not visible (minimised or another tab): the film is not on screen there.

## Saved state

- `backend/storage/processed/exhibition/state.json`: visitors, queues, assignments, laptop and station owners,
  generations. Version 2; the earlier group-lock file is read and converted.
- `events.jsonl`: every event. Each visitor's own record also keeps its recent event history.
- Contact forms: `visitor_leads/contact-<id>.json` (one per visitor session). Older star ratings remain in
  `visitor_feedback/`.
- A copy goes to Supabase (`exhibition_*` tables) once the migration has been run: see
  [EXHIBITION_SUPABASE.md](EXHIBITION_SUPABASE.md). The exhibition never waits for it.

## Start / restart

On the laptop (two terminals):

```
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

cd frontend
npm run dev
```

The firewall rule (once, as administrator):
`New-NetFirewallRule -DisplayName "NEBULA ECI displays" -Direction Inbound -Protocol TCP -LocalPort 5173 -Action Allow -Profile Private`
Set the Wi-Fi network to Private.

PCs (unattended): `chrome.exe --kiosk --autoplay-policy=no-user-gesture-required http://<laptop-ip>:5173/display/phase-1`
(PC2 `phase-2`, PC3 `phase-3`, PC4 `phase-4`, PC5 `phase-5`, PC6 `phase-6`).

## Physical-device checklist

1. **All online:** the admin shows five green AVAILABLE stations.
2. **First visitor:**
   - identify visitor 1 on the laptop and claim it on a phone (NKL1);
   - after its introduction it starts on PC1, and the laptop returns to identification.
3. **Two at once:** identify visitor 2 (NKL2). When visitor 1 moves to PC2, visitor 2 starts PC1 — two PCs, two
   visitors.
4. **Isolation:** on NKL1's phone, press Explain. Only visitor 1's PC freezes, and visitor 2 keeps playing.
5. **Offline PC3:**
   - unplug PC3's network;
   - the admin shows PC3 OFFLINE and the visitor needing PC3 waits on PC2;
   - plug it back in and the visitor moves to PC3 by itself.
6. **Contact form:** at PC6 the contact form appears for the right visitor. Submitting it frees PC6 for the next.
7. **Restart:** restart the backend during a presentation. The visitor becomes Interrupted; **Recover** on
   `/controller` puts it back.

## Resetting

- **One PC:** reload it from its station card (or F5 on the PC).
- **One station:** **Reset** on its card (with confirmation). Its visitor becomes Interrupted and recoverable, and the
  next in its queue takes the station.
- **All stations:** **Reset all stations** (with confirmation).
- **A visitor:** **Remove** (with confirmation).
