# Single-PC deployment: one machine runs the app and drives all six monitors

> **2026-12-10: the start scripts named below were merged.** `start/Nebula.bat` now does Start-Laptop.bat,
> Start-All-Screens.bat, Start-Panels.bat and Stop-All.bat (`Nebula.bat start` / `Nebula.bat stop`); Phase Zero is
> `start/Start-Phase-Zero.bat`. See `start/README.md`. The rest of this hand-off is kept as it was written.

Written 2026-12-06 as a hand-off. A new session (or a person) can carry this out from top to bottom without other
context. Read section 1 and 2 first; they say what is being built and what must not be touched.

## 1. What is being done

NEBULA ECI is an exhibition app. Until now it was laid out for several machines: a laptop ran the servers, and four
separate "tunnel PCs" each opened one or two display screens in Chrome and reached the laptop over the network.

The new layout is **one PC that does everything**:

- It runs the three server parts locally (robot brain, app backend, app screen server).
- Six monitors (M1 to M6) are plugged into it over HDMI / DisplayPort as extended displays.
- It opens six full-screen Chrome windows, one per monitor, showing `/display/phase-1` to `/display/phase-6` from
  `localhost`.
- Other devices (staff phones, an admin laptop, optionally a separate visitor-identification laptop) reach it over
  the LAN.

The robots (Kawasaki arms that hold the monitors) are **not part of this task**. They are connected afterwards. Until
then the robot brain runs with nothing attached, which is a supported state.

### The PC

| | |
|---|---|
| Processor | Intel Core i9-14900KS |
| Memory | 32 GB |
| Graphics | NVIDIA GeForce RTX 5070 Ti (16 GB) and Intel UHD Graphics 770 (built in) |
| System | Windows 11 Pro, build 26300 (an Insider preview build) |
| Disk | 932 GB, about 550 GB free |

### The three server parts

| Part | Folder | Port | Started as |
|---|---|---|---|
| Robot brain (show controller) | `show-controller/` | 8787 | `python show_controller.py` (standard library only) |
| App backend (FastAPI) | `backend/` | 8000 | `python -m uvicorn app.main:app --host 0.0.0.0 --port 8000` with `TUNNEL_CONTROLLER_URL=ws://127.0.0.1:8787/tunnel/ws` |
| App screens (Vite dev server) | `frontend/` | 5173 | `npm run dev`; proxies `/api` to 8000 and `/tunnel` to 8787 |

`start/Start-Laptop.bat` (which runs `start/laptop.ps1`) starts all three, each in its own window, and skips any part
whose port is already listening. Despite the name it works on any machine: its paths are relative to the repo.

### Pages

| Page | Address on the PC | Use |
|---|---|---|
| Display screens | `/display/phase-1` … `/display/phase-6` | One per monitor. Phase 6 also shows the contact form. |
| Visitor screen | `/` | Identification (camera, voice, search), Welcome, Phase 0 |
| Admin | `/controller` | Stations, visitors, queues, overrides |
| Staff phones | `/employee` | Sign in as NKL1 … NKL6 |
| Robot status | `/tunnel/` and `/robots` | Robot IPs and IO map (later) |

Further reading, only if needed: `docs/CONNECTIVITY_AND_NETWORKING.md` (network, firewall, certificate),
`docs/MULTI_SCREEN.md` (how stations and visitors are scheduled), `start/README.md` (the start files),
`show-controller/README.md` (robot brain).

## 2. Rules for whoever carries this out

- **No application code changes are needed.** Do not edit `backend/`, `frontend/src/`, `show-controller/` or
  `start/tunnel-pc.ps1` / `start/laptop.ps1` for this task. If a step seems to need one, stop and ask the owner.
- Do not run `git commit`, `git push`, or any history-changing git command unless the owner asks.
- Do not delete or overwrite `Start-PC-A/B/C/D.bat`; they stay for the four-PC layout.
- Never print, paste or upload the contents of `backend/.env`.
- Steps marked **(owner)** need hands on the hardware, BIOS, or a Windows confirmation prompt. Ask the owner to do
  them and wait; do not try to work around them.
- Do only what is listed here. Report anything that fails with its exact output.

## 3. The start files, and which to use on this PC

| File | For | Use on the single PC? |
|---|---|---|
| `start/Start-Laptop.bat` | The three server parts | **Yes** |
| `start/Start-All-Screens.bat` | All six screens on one PC, from `localhost` | **Yes** (added 2026-12-06 for this layout) |
| `start/Start-PC-A.bat` … `D.bat` | Four separate tunnel PCs reaching a laptop called `EDITH` | **No** |

Why the A–D files are wrong here, so nobody is tempted to run them one after another:

1. They point at `https://EDITH:5173`, another machine.
2. Each run of `tunnel-pc.ps1` fills monitors starting from the leftmost one. `Start-PC-B.bat` would put Phase 3 and 4
   on monitors 1 and 2, not 3 and 4.
3. Each run first closes every Chrome window an earlier run opened (anything using the `%LOCALAPPDATA%\NebulaTunnel`
   profile folder). So B would close A's screens.

`Start-All-Screens.bat` makes one call with `-Laptop localhost -Phases "1,2,3,4,5,6"`. It picks `https` when
`frontend\certs\nebula-lan.pfx` exists and `http` otherwise, which matches what Vite itself serves. Its `-DryRun`
was checked on the development machine (one monitor): it produced `http://localhost:5173/display/phase-1` for the one
monitor and "no monitor" for the rest, as expected. It has not been run on six monitors yet.

What `tunnel-pc.ps1` does, for reference: finds Chrome, lists the monitors sorted left to right by their position in
Windows display settings, waits until port 5173 answers, closes its own earlier windows, then opens one `--kiosk`
window per monitor with its own profile folder and with autoplay allowed and background throttling off.

Each monitor needs its **own window**. Six tabs in one window do not work: a tab that is not in front counts as
hidden, the admin page flags that station as not visible, and Chrome slows it down.

## 4. Things known to be missing from a fresh clone

Git ignores these, so they must be brought over by hand from the laptop where the app already works:

| What | Path | Notes |
|---|---|---|
| Secrets | `backend/.env` | Holds `GEMINI_API_KEY`, `DEEPGRAM_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and any `FILM_*` timing overrides. Carry it on a USB stick. |
| Narrator model | `backend/storage/models/kokoro/` | Needs `kokoro-v1.0.onnx`, `kokoro-v1.0-timed.onnx` and `voices-v1.0.bin`. Without them the film plays with captions and no voice. |
| Company data | `backend/storage/source_documents/` and `backend/storage/processed/` | Company profiles, `logo_index.pkl`, narration cache (`tts_cache`), `exhibition/employees.json`. Before copying `processed/exhibition/state.json`, ask the owner whether old visitors should carry over; if not, leave `state.json` and `events.jsonl` behind. |
| Python packages | `backend/.venv` | Do **not** copy the folder; rebuild it (step 5.3). |
| Certificate | `frontend/certs/` | Do **not** copy; make a new one on this PC (step 5.6). |

`backend/requirements.txt` does not list everything the code imports. Also needed: `kokoro-onnx`, `soundfile`,
`numpy`, `Pillow` (`onnxruntime` arrives with `kokoro-onnx`). The reliable way is to run this on the working laptop
and bring the file along:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip freeze > freeze.txt
.\.venv\Scripts\python.exe --version
```

Install the same Python version on the PC as that last line prints.

## 5. Steps

### 5.1 Hardware and BIOS (owner)

1. An NVIDIA card drives at most four displays. Plug four monitors into the RTX 5070 Ti and two into the
   motherboard's own video ports (these use the UHD 770). Check first that the motherboard has two video outputs; if
   it has fewer, stop and tell the owner, because the layout then needs different hardware.
2. In the BIOS enable **iGPU Multi-Monitor** (the name varies: "IGD Multi-Monitor", "Internal Graphics: Enabled"), or
   the motherboard ports stay dark while the NVIDIA card is fitted.
3. Update the BIOS to the current version. The 14900KS needs Intel's current microcode to stay stable over long runs.
4. Wire the PC to the exhibition switch or router by cable.

### 5.2 Windows (owner, or a session with the owner confirming prompts)

1. Install current NVIDIA and Intel graphics drivers.
2. Settings > System > Display: **Extend these displays**. Drag the six rectangles into one row in the order the
   monitors physically hang, M1 on the left to M6 on the right. This order is what decides which phase lands where.
3. Every monitor: scale 100 %, native resolution.
4. Settings > System > Display > Graphics: add Chrome, set **High performance** (the NVIDIA card).
5. Power: sleep **Never**, turn off screen **Never**. Turn off notifications (Do not disturb).
6. Pause Windows Update for the exhibition period. The PC is on an Insider build, which updates and restarts often.
7. Give the PC a fixed name and a fixed IP address on the exhibition network. Set that network to **Private**.
8. Set Windows to sign in by itself (needed for step 5.8).

Check: `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Screen]::AllScreens | Sort-Object { $_.Bounds.X } | ForEach-Object { $_.Bounds }`
prints six rows with rising X.

### 5.3 Software and project

1. Install Git, Node.js (v24 was used in development), Google Chrome, Python (version from section 4), and Tesseract
   OCR into `C:\Program Files\Tesseract-OCR` (the camera badge reader looks there).
2. Get the repo and check out the branch `feature/tunnel-ball-game`. Remote: `origin` of the development copy. A
   plain folder copy of the development repo also works.
3. Copy in the items from section 4.
4. Backend packages, from the repo root:
   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install --upgrade pip
   .\.venv\Scripts\python.exe -m pip install -r freeze.txt      # or: -r requirements.txt, then kokoro-onnx soundfile numpy Pillow
   cd ..
   ```
5. Frontend packages: `cd frontend; npm ci; cd ..`
6. Keep the internet connected for the first start: the speech model (`faster-whisper`) downloads once.

Check: `backend\.venv\Scripts\python.exe -c "import fastapi, kokoro_onnx, soundfile, cv2, faster_whisper; print('ok')"` prints `ok`.

### 5.4 Start the servers

1. Run `start\Start-Laptop.bat`. Three windows open (Robot brain, App backend, App screens); the first window ends
   with `OK` three times. First start takes longer because `npm` and the speech model warm up.
2. Checks, on the PC:
   - `http://localhost:5173/` shows the visitor screen (use `https` if a certificate already exists).
   - `http://localhost:5173/controller` shows the admin page.
   - `http://localhost:8000/api/v1/tts/status` reports the narrator as available. If it does not, the Kokoro files
     from section 4 are missing or `kokoro-onnx` is not installed.
3. If a part says `NOT READY`, read the error in its own window and fix that before going on.

### 5.5 Open the six screens

1. Preview: from `start\`, run `Start-All-Screens.bat -DryRun`. It lists six lines, `Monitor 1 … phase-1` to
   `Monitor 6 … phase-6`, with rising `x=`. Fewer than six monitors listed means a cable, the BIOS setting in 5.1, or
   "Extend these displays" in 5.2.
2. Run `start\Start-All-Screens.bat`. Six full-screen windows open, about two seconds apart.
3. Walk along the monitors: M1 must show Phase 1 … M6 Phase 6. If two are swapped, either fix the order in Windows
   display settings or swap the numbers on the line `set PHASES=1,2,3,4,5,6` in the file, and run it again (running
   it again is safe: it closes its old windows first).
4. On `/controller` all six stations are green and AVAILABLE.

To close a screen: Alt+F4 on it.

### 5.6 Other devices over the LAN

The six screens do not need this; they use `localhost`. It is for phones, an admin laptop, or a separate visitor
laptop.

1. Firewall, once, in an Administrator PowerShell at the repo root:
   ```powershell
   powershell -ExecutionPolicy Bypass -File frontend\scripts\exhibition-network.ps1 -OpenFirewall
   ```
2. Certificate, once (camera and microphone work on another device only over https):
   ```powershell
   powershell -ExecutionPolicy Bypass -File frontend\scripts\make-lan-cert.ps1 -TrustHere
   ```
   Windows asks the owner to confirm trusting the certificate. The certificate covers `localhost`, the PC's name and
   its current IP addresses.
3. Close the "App screens" window and run `start\Start-Laptop.bat` again so Vite starts with https. Then run
   `start\Start-All-Screens.bat` again: it now finds the certificate and opens the six screens over https.
4. On each other device trust `frontend\certs\nebula-local-ca.cer` once (how: `docs/CONNECTIVITY_AND_NETWORKING.md`,
   step 3b). Never copy `nebula-lan.pfx` off the PC.
5. Addresses for other devices: `https://<pc-name-or-ip>:5173/employee`, `/controller`, `/`.
6. Run `powershell -ExecutionPolicy Bypass -File frontend\scripts\exhibition-network.ps1` (no arguments, read-only)
   and fix whatever it marks FIX or CHECK. After any change of network or IP, run `make-lan-cert.ps1` again and
   restart the App screens window.

### 5.7 Acceptance test

1. Admin shows six stations AVAILABLE.
2. One visitor from identification to the contact form on M6: picture and narration on every monitor in turn.
3. Two visitors, one shortly after the other: they are on different monitors at the same time.
4. Alt+F4 one screen: its station turns OFFLINE within about 7 seconds. Run `Start-All-Screens.bat` again: it comes
   back and the queue moves on.
5. Close the App backend window mid-film and start `Start-Laptop.bat` again: the visitor is Interrupted, and
   **Recover** on `/controller` puts it back.
6. Leave it running for a few hours with a visitor now and then; watch GPU temperature and memory use.

Longer lists: `docs/MULTI_SCREEN.md` ("Physical-device checklist") and `docs/PHYSICAL_ACCEPTANCE_CHECKLIST.md`.

### 5.8 Start by itself when the PC is switched on

Only after 5.7 passes. From a command window in `start\`:

```
Start-Laptop.bat -Install
Start-All-Screens.bat -Install
```

Each puts a shortcut in the Windows Startup folder. The order does not matter: the screens wait until port 5173
answers. `-Uninstall` removes it. Then restart the PC and check that the six screens come up with nobody touching it.

## 6. Open points for the owner

1. **Sound.** The display pages have no way to choose a sound output, so the narration of all six screens comes out
   of the PC's one default sound device, mixed together when several visitors are in the tunnel. If each monitor
   must play its own sound, that is a code change and needs its own plan. Not covered here.
2. **Where the visitor screen runs.** `/` (camera and microphone) can be a seventh screen on this PC, or a separate
   laptop at `https://<pc>:5173/` after step 5.6. Pages opened on the PC itself are treated as the admin; pages on
   other devices are not, unless they give an employee ID marked `"admin": true`.
3. **Robots.** Later: robot IP addresses at `/tunnel/`, IO numbers at `/robots`. The PC must then also reach the
   robots' network.
4. **Dev server.** The screens are served by Vite's development server (`npm run dev`), which is how the app has
   been run and tested so far. Serving a built copy instead is a separate change.

## 7. If something goes wrong

| What you see | Likely cause |
|---|---|
| `Start-All-Screens.bat` keeps saying "Waiting for the laptop (localhost)" | The App screens part is not running; start `Start-Laptop.bat` and read its window. |
| "Only N monitor(s) found for 6 phases" | Cable, BIOS iGPU setting (5.1), or displays not extended (5.2). |
| A screen shows a certificate warning | `make-lan-cert.ps1 -TrustHere` not run or not confirmed on this PC. |
| Film plays silent | Kokoro model files or `kokoro-onnx` missing (section 4); or the window was opened by hand without the autoplay flag. Use the start file. |
| Phone cannot open the page | Network not Private, firewall rule missing, or the phone is on another network; run `exhibition-network.ps1`. |
| Phases on the wrong monitors | Order in Windows display settings; or edit `PHASES` (5.5 step 3). |
| A station shows OFFLINE or "not visible" | Its window was closed, minimised or covered; run `Start-All-Screens.bat` again. |
