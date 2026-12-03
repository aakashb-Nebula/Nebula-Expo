# NEBULA ECI — 6-Display Connectivity, Networking & How the Project Works

This document explains **how NEBULA ECI works end-to-end** across the **Central Laptop, the 6 Independent Display PCs (`PC1`–`PC6`), and Employee Phones**, how they connect over the exhibition network, and how the backend keeps every screen synchronized without conflicts.

---

## 1. The Big Picture: What Devices Run & What Each One Does

NEBULA ECI runs as a **concurrent, multi-visitor physical exhibition pipeline**. Instead of locking one screen to one visitor for the entire 170-second presentation, the journey is split across **1 Central Laptop + 6 Dedicated Display Stations (`PC1`..`PC6`) + Staff Mobile Phones**:

```mermaid
flowchart LR
    Laptop["Central Laptop (/)<br/>1. Identify Visitor (Voice / Camera / Search)<br/>2. Play Welcome (5s) + Phase 0 (15s)<br/>Frees immediately for Next Visitor"]
    PC1["Display PC 1<br/>/display/phase-1<br/>Phase 1: Digital Foundation (15s)"]
    PC2["Display PC 2<br/>/display/phase-2<br/>Phase 2: Enterprise Knowledge Layer (27s)"]
    PC3["Display PC 3<br/>/display/phase-3<br/>Phase 3: Internal AI Assistants (27s)"]
    PC4["Display PC 4<br/>/display/phase-4<br/>Phase 4: Agentic Workflows (27s)"]
    PC5["Display PC 5<br/>/display/phase-5<br/>Phase 5: Multi-Agent Centre (27s)"]
    PC6["Display PC 6<br/>/display/phase-6<br/>Phase 6: Final Phase (27s)<br/>+ Contact Form (Let's Stay Connected)"]

    Laptop -->|"Phase 0 ends -> Queue for PC1"| PC1
    PC1 -->|"Auto handoff when PC2 free"| PC2
    PC2 -->|"Auto handoff when PC3 free"| PC3
    PC3 -->|"Auto handoff when PC4 free"| PC4
    PC4 -->|"Auto handoff when PC5 free"| PC5
    PC5 -->|"Auto handoff when PC6 free"| PC6
```

### At Any Given Moment, 7 Visitors Can Be Moving Through the Booth Simultaneously:
- **Laptop (`/`)**: Identifying & welcoming **Visitor G** (Welcome + Phase 0).
- **PC1 (`/display/phase-1`)**: Showing Phase 1 for **Visitor F**.
- **PC2 (`/display/phase-2`)**: Showing Phase 2 for **Visitor E**.
- **PC3 (`/display/phase-3`)**: Showing Phase 3 for **Visitor D**.
- **PC4 (`/display/phase-4`)**: Showing Phase 4 for **Visitor C**.
- **PC5 (`/display/phase-5`)**: Showing Phase 5 for **Visitor B**.
- **PC6 (`/display/phase-6`)**: Showing Phase 6 (or the Contact Form) for **Visitor A**.

Meanwhile:
- **Admin Dashboard (`/controller`)** on the Laptop (or an admin-flagged device) watches all 6 PCs, all visitor queues, and Supabase sync status.
- **Employee Phones (`/employee`)** signed in as `NKL1`..`NKL6` claim specific visitors, walk with them from station to station, receive live notifications, and pause/explain/skip *only* their own visitor without disturbing anyone else's screen.
- **Single-Screen Mode (`/kiosk`)**: Leaves the original standalone kiosk untouched—plays identification, all 6 stages, Q&A, and contact form on one single machine.

---

## 2. Physical Network Topology & Single-Port LAN Design

All server computation runs **only on the Central Laptop**. Display PCs 1–6 and Employee Phones are pure browser terminals—they do **not** run local backends, databases, or AI keys.

```mermaid
flowchart TB
    subgraph Router["Exhibition Wi-Fi / LAN Switch (Private Network)"]
        direction LR
        PCs["6 Display PCs (Chrome Kiosk)<br/>http://<laptop-ip>:5173/display/phase-1..6"]
        Phones["Employee Phones (Mobile Browser)<br/>http://<laptop-ip>:5173/employee"]
    end

    subgraph Laptop["Central Laptop (Windows Host)"]
        Vite["Vite Server — 0.0.0.0:5173<br/>(ONLY port exposed to LAN)<br/>Serves React App + Proxies /api (HTTP & WS)"]
        Backend["FastAPI Backend — 127.0.0.1:8000<br/>(Localhost only, behind Vite)<br/>ShowManager + Voice + Kokoro TTS + Film Data"]
        Disk["Local Storage (Laptop Disk)<br/>state.json, events.jsonl, sync_outbox.json,<br/>company_profiles, logo_cache, tts WAVs"]
        AdminTab["Laptop Tab 1: / (Visitor App)<br/>Laptop Tab 2: /controller (Admin)"]
    end

    subgraph Internet["Optional Cloud Services (Backend Only)"]
        Supabase["Supabase Cloud (Company DB + Exhibition Copy)"]
        Deepgram["Deepgram Nova-3 (Streaming Voice)"]
        Gemini["Google Gemini 2.5 Flash (Health / Optional AI)"]
    end

    PCs -->|"HTTP + WebSocket on TCP :5173"| Vite
    Phones -->|"HTTP + WebSocket on TCP :5173"| Vite
    AdminTab -->|"http://localhost:5173"| Vite

    Vite -->|"/api/* -> 127.0.0.1:8000 + X-Forwarded-For"| Backend
    Backend <--> Disk
    Backend -.->|"HTTPS / WSS (Works Offline Too)"| Internet
```

### Why Everything Connects Through One Port (`5173`)
In [`frontend/vite.config.ts`](file:///d:/NEBULA/nebula-intelligence-evolution/frontend/vite.config.ts#L6-L20):
- Vite binds `host: true` (`0.0.0.0`) on port **`5173`**, making it reachable from any PC or phone on the same Wi-Fi/LAN at `http://<laptop-ip>:5173`.
- FastAPI binds **`127.0.0.1:8000`** (loopback only on the laptop).
- Vite proxies every `/api/...` request (both REST calls and WebSocket upgrades with `ws: true`) to `NEBULA_BACKEND` (default `http://127.0.0.1:8000`).
- **Security via `xfwd: true`:** Because every browser talks to Vite on port `5173`, `X-Forwarded-For` appends the connecting device's actual LAN IP. In [`backend/app/api/v1/show.py`](file:///d:/NEBULA/nebula-intelligence-evolution/backend/app/api/v1/show.py#L26-L35), `actor_of()` checks the origin IP so **only requests coming from the laptop itself (`127.0.0.1` / `::1`) or an employee marked `"admin": true` get admin powers** on `/controller`. A Display PC or regular phone cannot issue admin resets or read full visitor contact records.
- **No CORS Issues on LAN:** Because every Display PC and phone loads its page and hits `/api/...` on the exact same `http://<laptop-ip>:5173` origin, browsers treat all REST calls and audio/logo assets as same-origin.

---

## 3. How to Connect & Start the Laptop + 6 Displays + Phones

### Step 1 — Allow Port `5173` Through Windows Firewall (One-Time Setup)
On the Central Laptop, set the Wi-Fi/Ethernet profile to **Private**, then open TCP port `5173` as Administrator ([`docs/MULTI_SCREEN.md`](file:///d:/NEBULA/nebula-intelligence-evolution/docs/MULTI_SCREEN.md#L154-L157)):
```powershell
New-NetFirewallRule -DisplayName "NEBULA ECI displays" -Direction Inbound -Protocol TCP -LocalPort 5173 -Action Allow -Profile Private
```
Find the laptop's LAN IP (`ipconfig` -> IPv4 Address, e.g., `192.168.1.50`).

### Step 2 — Start Backend & Frontend on the Central Laptop
Run in two terminals inside `d:\NEBULA\nebula-intelligence-evolution`:
```powershell
# Terminal 1 — FastAPI Backend (loopback only)
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Vite Server & LAN Proxy (exposed on port 5173)
cd frontend
npm run dev
```
Open two browser windows/tabs on the Laptop:
- **Visitor Check-In Screen:** `http://localhost:5173/`
- **Admin Monitor (`/controller`):** `http://localhost:5173/controller`

### Step 3 — Open Each of the 6 Display PCs
Launch Chrome in kiosk mode on each display PC (replacing `<laptop-ip>` with the laptop's IPv4):

| Display PC | URL | Fixed Phase Shown | Default Duration |
|---|---|---|---|
| **PC 1** | `http://<laptop-ip>:5173/display/phase-1` | Phase 1 · Digital Foundation | `15s` (`FILM_PHASE1_SECONDS`) |
| **PC 2** | `http://<laptop-ip>:5173/display/phase-2` | Phase 2 · Enterprise Knowledge Layer | `27s` (`FILM_DISPLAY_PHASE_SECONDS`) |
| **PC 3** | `http://<laptop-ip>:5173/display/phase-3` | Phase 3 · Internal AI Assistants | `27s` |
| **PC 4** | `http://<laptop-ip>:5173/display/phase-4` | Phase 4 · Agentic Workflows | `27s` |
| **PC 5** | `http://<laptop-ip>:5173/display/phase-5` | Phase 5 · Multi-Agent Centre | `27s` |
| **PC 6** | `http://<laptop-ip>:5173/display/phase-6` | Phase 6 + Contact Form (*Let's Stay Connected*) | `27s` + form |

Unattended Chrome launch command on each display PC ([`docs/MULTI_SCREEN.md`](file:///d:/NEBULA/nebula-intelligence-evolution/docs/MULTI_SCREEN.md#L158-L159)):
```powershell
chrome.exe --kiosk --autoplay-policy=no-user-gesture-required http://<laptop-ip>:5173/display/phase-1
```
*(Display pages also request browser `navigator.wakeLock.request('screen')` automatically in [`DisplayScreen.tsx`](file:///d:/NEBULA/nebula-intelligence-evolution/frontend/src/multiscreen/DisplayScreen.tsx#L85-L97) to keep monitors awake.)*

### Step 4 — Connect Employee Phones
On any phone connected to the same exhibition Wi-Fi:
- Open `http://<laptop-ip>:5173/employee`
- Sign in with an employee ID from `backend/storage/processed/exhibition/employees.json` (defaults: `NKL1` through `NKL6`, no password required).

---

## 4. End-to-End Working of the Project (Visitor Journey & Sync Mechanics)

### Phase A: Visitor Identification & Laptop Intro (Stage 0)
1. **Identification (`/` on Laptop):**
   - A session begins (`POST /api/v1/visitor/session/start`).
   - The visitor identifies their company using **Voice** (streamed via `WS /api/v1/visitor/voice/stream` to Deepgram Nova-3, or automatic local `faster-whisper` fallback via `POST /api/v1/visitor/voice/transcribe`), **Camera** badge/card scan (`/company/recognize-logo`), or **Search** (`/company/search`, `/company/resolve`).
   - Simultaneously, `GET /api/v1/visitor/company/profile` builds a verified company brief from the NEBULA directory, Supabase KB, and background official website `<meta>` fetch ([`company_profile.py`](file:///d:/NEBULA/nebula-intelligence-evolution/backend/app/services/company_profile.py)).
2. **Confirmation & Preparation:**
   - Visitor confirms their company (`/company/confirm`), picks a sector if needed, and `/presentation/prepare` + `/film-timeline/{session_id}` assemble the **6-scene, 170-second presentation** with local **Kokoro ONNX TTS** WAV audio cached on the laptop.
3. **Timeline Split (`split_film` in [`show_manager.py`](file:///d:/NEBULA/nebula-intelligence-evolution/backend/app/services/show_manager.py#L84-L93)):**
   - Film Scene 0 is originally `35s` (`Welcome 5s` + `Phase 0 15s` + `Phase 1 15s`).
   - [`ControllerFilm.tsx`](file:///d:/NEBULA/nebula-intelligence-evolution/frontend/src/multiscreen/ControllerFilm.tsx) registers the visitor (`POST /api/v1/show/register` -> state `QUEUED`) and claims the laptop lock (`POST /api/v1/show/intro` -> state `INTRO_PLAYING`).
   - `split_film()` cuts Scene 0 at `20s` (`FILM_WELCOME_SECONDS + FILM_PHASE0_SECONDS`): the **Laptop plays `0..20s`**, and **PC1 plays the remaining `15s` (`20..35s`)** starting from frame `durations[0]`.
4. **Instant Laptop Handoff:**
   - As soon as Phase 0 finishes (`20s`), `ShowManager._end_intro()` frees `laptop.owner = None`, sets the visitor to `WAITING` (want = station `1`), and immediately runs `_schedule()`.
   - The Laptop automatically resets back to `WELCOME` ready for the next visitor—it **never waits** for PC1–PC6.

---

### Phase B: Moving Through Display PC1 -> PC6

Each Display PC (`DisplayScreen.tsx`) never picks its own visitor or runs its own timer. The backend `ShowManager` is the **single authority**:

1. **Zero-Delay Preloading (`targetId`):**
   - While PC `k` is free (`owner === null`), `ShowManager` tells PC `k` who is `next` in its waiting line (`st.next`).
   - `DisplayScreen` fetches `GET /api/v1/visitor/presentation/{targetId}` and mounts `<ECIShowreelEngine>` **hidden (`invisible`) and paused on the exact start frame of Phase `k`** (`startOf` jumps PC1 straight to `durations[0]`!).
   - When the visitor is allocated to PC `k`, the screen becomes visible and starts playing **instantly with zero loading flicker**.
2. **Backend Clock Synchronization (`ping`/`pong`):**
   - Every screen opens `WS /api/v1/show/ws?role=display&screen=phase-k`.
   - Every **2 seconds** (and whenever the backend sends an `HB` ping so Chrome background tab throttling cannot break it), [`ShowClient`](file:///d:/NEBULA/nebula-intelligence-evolution/frontend/src/multiscreen/showClient.ts#L383-L440) sends `{type: 'ping', t0, hidden}` and receives `{type: 'pong', t0, server_time}`.
   - Using the shortest round-trip sample (`bestRtt`), every PC calculates `serverNow()` and reads `filmTime(s) = base + (paused_at || serverNow()) - started_at - paused_total`.
   - Result: Audio narration (`GET /api/v1/tts/audio/{wav}` with HTTP `206` byte-range seeking), captions, and canvas visuals stay synchronized to the server clock. Reloading a PC resumes from the exact second without restarting.
3. **Downstream-First Atomic Handoff (`_schedule`):**
   - A `0.1s` ticker loop (`ShowManager.step()`) monitors every active visitor's clock.
   - When a visitor's phase finishes on PC `k`:
     - **If PC `k+1` is online and free:** `_schedule()` runs downstream-first (`PC6 -> PC1`), atomically assigns `PC k+1` to the visitor (incrementing `station.generation`), and releases `PC k` in the exact same synchronous event-loop step so the next visitor waiting behind immediately steps into `PC k`.
     - **If PC `k+1` is busy or offline:** Nothing is interrupted and nobody is kicked off. The visitor stays cleanly on `PC k` in state `WAITING` (`want = k+1`), and `PC k` displays: *`"<Company> · Phase k done · moving to PC k+1 when it is free"`*. As soon as `PC k+1` clears or reconnects, the handoff happens automatically.
4. **PC6 Final Phase & Contact Form (`FEEDBACK`):**
   - When Phase 6 finishes on `PC6`, state transitions to `FEEDBACK` (`FEEDBACK_REQUESTED`), rendering **"Let's Stay Connected"** (`ContactForm`) on `PC6`.
   - Submitting sends `POST /api/v1/show/contact` tagged with `session_id` + `station_generation`.
   - Validation & saving happen first (if saving fails, inputs remain intact for retry). Once saved, the visitor becomes `COMPLETED`, `PC6` displays a 6-second *"Thank you"* screen (unless the next visitor's Phase 6 starts immediately), and `PC6` is freed for the next visitor.

```mermaid
stateDiagram-v2
    [*] --> QUEUED: "POST /register (Laptop)"
    QUEUED --> INTRO_PLAYING: "POST /intro (Laptop free)"
    INTRO_PLAYING --> WAITING: "Phase 0 ends (20s) -> Laptop freed"
    WAITING --> PRESENTING: "_schedule() allocates free online PC k"
    PRESENTING --> PAUSED: "Pause / Explain (Employee or Admin)"
    PAUSED --> PRESENTING: "Resume"
    PRESENTING --> WAITING: "Phase k done -> Wait for PC k+1"
    PRESENTING --> FEEDBACK: "Phase 6 done on PC6"
    FEEDBACK --> COMPLETED: "POST /contact saved (PC6 freed)"
    FEEDBACK --> COMPLETED: "POST /close (Staff closed without form)"
    INTRO_PLAYING --> INTERRUPTED: "Backend restart / Reset"
    PRESENTING --> INTERRUPTED: "Backend restart / Station reset"
    INTERRUPTED --> WAITING: "Admin Recover -> Re-queued for PC k"
```

---

### Phase C: Real-Time Staff & Admin Control (`/employee` & `/controller`)

1. **Visitor Isolation & Safety Guards:**
   - **Employees (`/employee`):** Claim any unassigned visitor atomically (`POST /claim`). Controls (`Pause`, `Explain`, `Resume`, `Next`, `Previous`, `Restart`) affect **only that single visitor and the PC they currently hold**. If another employee tries to control someone else's visitor, the backend refuses with `403`.
   - **Stale-Click Protection (`generation` & `from_stage`):** Every `goto` command (`Next`, `Previous`, `Restart`) and PC6 `ContactForm` submission carries `from_stage` and the station's `generation` integer. Every allocation or release increments `generation`, so a delayed tap or double-click after a visitor already moved to the next PC is safely ignored (`COMMAND_IGNORED`) instead of skipping the next visitor!
   - **Safe `Previous` Rules (`_previous_blocked`):** Going back to `PC k-1` is permitted only if `PC k-1` is free, online, and has no other visitors queued ahead of it (and disabled on `PC1` because Phase 0 ran on the laptop).
2. **Offline Display Handling (`STALE_AFTER = 7.0s`):**
   - If a Display PC loses Wi-Fi, freezes, or closes Chrome and stops responding to heartbeats for `7.0s`, `ShowManager` marks that station `OFFLINE`.
   - `/controller` alerts the operator (`Stations 5/6 online`), visitors do not get routed to a dead screen, and once the PC reconnects to `/api/v1/show/ws`, `ShowManager` immediately allocates whoever was waiting for it.
   - Admin can also detect hidden/minimized tabs (`page_hidden`), force **Start anyway**, trigger a remote browser reload (`POST /displays/reload` -> `{type: 'COMMAND', command: 'reload'}`), **Reset** a station, or **Recover** `INTERRUPTED` visitors after a server restart.

---

## 5. Data Persistence & Failure Resilience (Local First, Cloud Second)

The exhibition **never pauses or crashes if the internet drops**:

| Data Type | Saved Immediately on Laptop Disk | Cloud Copy (Background, Optional) |
|---|---|---|
| **Live Pipeline & Queues** | `backend/storage/processed/exhibition/state.json` | `exhibition_sessions` (Supabase) |
| **Every Event & Phase Transition** | `backend/storage/processed/exhibition/events.jsonl` | `exhibition_session_events` |
| **Stay Per Display PC** | Derived per station run | `exhibition_station_history` |
| **PC6 Visitor Contact Form** | `backend/storage/processed/visitor_leads/contact-<id>.json` | `exhibition_contacts` |
| **Sync Queue / Retry State** | `backend/storage/processed/exhibition/sync_outbox.json` | `exhibition_sync_status` |

How [`exhibition_sync.py`](file:///d:/NEBULA/nebula-intelligence-evolution/backend/app/services/exhibition_sync.py) works:
- Every record is written to local JSON **first**, then queued in `sync_outbox.json` with a deterministic `uuid5` primary key so retries can never duplicate rows.
- A background task batch-upserts pending records to Supabase (`BATCH = 200`, retrying every `5s` up to `120s` on network loss, or `300s` if SQL migration is missing).
- Admin sees the live sync pill on `/controller` (`Supabase · N synced` / `N waiting` + **Retry** button), while Display PCs and phones never hold any Supabase keys (`anon`/`authenticated` RLS disabled on `exhibition_*` tables).

---

## 6. Quick Reference: Key Networking Paths & Constants

- **Single LAN Port:** `TCP 5173` on Central Laptop (`0.0.0.0:5173` -> proxies `/api/*` HTTP & WS with `xfwd: true` -> `127.0.0.1:8000`).
- **WebSockets:**
  - `/api/v1/show/ws?role=display|controller|employee&screen=phase-k&employee=NKLx` — Exhibition state snapshots, `2.0s` `HB`/`ping`/`pong` clock sync, remote `reload` commands, `7.0s` offline threshold, `0.1s` server scheduler tick.
  - `/api/v1/visitor/voice/stream` — Origin-checked mic stream (`audio/webm;codecs=opus`) relayed to `wss://api.deepgram.com/v1/listen` (`model=nova-3`), falling back automatically to `POST /api/v1/visitor/voice/transcribe` (local `faster-whisper`) offline.
- **Audio & Assets:**
  - `/api/v1/tts/audio/{filename}` — Local Kokoro WAV narration streamed with HTTP `206 Partial Content` (`Accept-Ranges: bytes`) for exact multi-screen timestamp seeking.
  - `/api/v1/storage/logo/{path}` & `/api/v1/visitor/logo/proxy` — Same-origin cached Supabase logos + SSRF-guarded public logo proxy (`<= 3 MB`, public IPs only, no redirects).
- **Physical Verification Checklist:** See [docs/MULTI_SCREEN.md](file:///d:/NEBULA/nebula-intelligence-evolution/docs/MULTI_SCREEN.md#L161-L177) for the 7-step physical 6-display test routine (online check, concurrent visitors, Explain isolation, offline PC recovery, PC6 form locking, and restart recovery).
