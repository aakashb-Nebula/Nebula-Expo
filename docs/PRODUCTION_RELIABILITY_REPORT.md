# NEBULA Exhibition — Production Reliability Report

Date: 2026-12-05. It covers narration, networking, HTTPS for the camera and microphone, the seven screens, and the
phones. It builds on `docs/FINAL_ROUND_REPORT.md` (2026-12-04).

**Nothing was committed or pushed.** The UI, presentation content, phases, screen allocation and assets are unchanged.
No production data or cache was deleted.

**How this was tested.** Everything ran on this one laptop (EDITH): headless Chrome for every screen and phone,
Chrome's fake camera and microphone, and a recorded voice clip. I used an isolated stack: a scratch backend on :8001
with its own exhibition folder and Supabase sync off, and previews on :5176 and :4173. Your live :5173 and :8000 were
never used or restarted.

**No physical display PC, phone, speaker, camera, microphone or second network was tested.** Those results are
listed as pending, not passed.

Evidence is in `docs/final_round/production/`: per-run JSON, screenshots, certificate verification and the test scripts.

---

## 1. Architecture as found

- **Laptop** (`/`): identification by search, camera or voice. Then preparation, then Welcome + Phase 0 (scene 0,
  26 s). The laptop is then free for the next visitor.
- **PC1–PC6** (`/display/phase-k`): each plays scene k of the visitor's 7-scene, 180 s film.
  - Timing comes from a shared clock: the server's `started_at`, which each screen seeks to every 150 ms over the
    show WebSocket.
  - PC6 then shows the takeoff and the contact form.
- **Phones**: `/employee` (sign in by ID) and `/controller` (admin only from the laptop, or with an employee ID marked
  `"admin": true`).
- **Backend**: FastAPI.
  - `visitor_orchestrator` prepares the master-template presentation.
  - `film_timeline_service` and `kokoro_tts_service` produce the narration: Kokoro `af_sarah` at 1.15×, cached in
    `tts_cache` by exact text, with measured lengths in `voice_line_seconds.json`.
  - `show_manager` runs the seven-screen scheduler, with state on disk.
- **Network**:
  - `backendUrl.ts` (another developer's change): a page on `localhost` uses the Vite proxy; a page on a LAN address
    calls `http://<same host>:8000` directly. The live backend runs on `0.0.0.0:8000`.
  - The networking doc still described an older proxy-only design.

## 2. Root causes found

| # | Problem | Root cause |
|---|---|---|
| 1 | First-time company: `narration lines without a recording`, long preparation | Two causes. (a) Your **live backend was started yesterday at 15:55 without `--reload`**, so it still runs code from before yesterday's fixes, while Vite hot-reloaded the new frontend. The old backend marks the presentation ready while clips are still being recorded; the new preparation screen logged the missing lines and started. (b) The laptop ran **on battery** yesterday: Kokoro ran at 3.3× real time (10 s of speech in 33 s) against 0.2× on mains power, about 15× slower. |
| 2 | Every new line recorded whole, shared sentences included | Recording was cached per whole line only. "Let's explore how technology can help your business move forward." was recorded again inside every company's welcome. |
| 3 | Film waited for every line, including Phase 6's closing line | Yesterday's fix recorded all lines before starting. Correct, but a company's Phase 6 close (about 150 s away) didn't need to hold up the start. |
| 4 | **Admin rights could be forged on the LAN** | `actor_of` trusted `X-Forwarded-For`. Since LAN pages call the backend directly (backend on 0.0.0.0), any phone could send `X-Forwarded-For: 127.0.0.1` and get admin rights. |
| 5 | Hard-coded laptop IPs | CORS defaults listed `192.168.242.11` and `192.168.11.243` (config.py, main.py). The frontend already derives the backend from the page address. |
| 6 | Displays can't reach the laptop on some networks | Windows created **program** rules for node.exe and python.exe for the **Public profile only**, and no port rules exist. On this laptop Wi-Fi is Public and Ethernet is unidentified. On a Private network the PCs would be blocked. |
| 7 | Camera and microphone fail on other devices | Browsers expose them only in a secure context (https or localhost). There was no trusted HTTPS for LAN addresses; yesterday's script made a self-signed certificate that had to be re-trusted on every IP change. |
| 8 | A test could overwrite a real measured length | A time-bounded measurement thread could finish after its test's isolation ended. It happened once today: one value was overwritten with a test estimate, found by checksum and restored. |
| 9 | After a backend restart, restored visitors had no film timeline, and a later-recorded line could be missing from the saved copy | The timeline endpoint required a live session. The disk copy was written at registration, possibly before the Phase 6 line was recorded. |

Not a bug: `[NarrationController] Session changed` is the laptop opening a new session for the next visitor in
multi-screen mode. A backend restart marking running visitors **INTERRUPTED** until the admin recovers them is
deliberate ("never resumed silently") and was kept.

## 3. Changes (files)

**Narration**
- `backend/app/services/kokoro_tts_service.py`: **sentence-level reuse.**
  - A new line is built from its sentences, each recorded once and cached (`tts_cache/sentences/`). Sentences shared
    across companies are never recorded again.
  - Sentences are joined with the narrator's own measured 0.20 s pause, with exact word timings and a 6 ms fade at
    each cut.
  - Lines already recorded whole keep their files; no regeneration was needed.
- `backend/app/services/presentation_director/narration.py`: `UNRECORDED_MARGIN = 2.5 s`. A later scene's line that
  is not recorded yet is timed as estimate + 2.5 s, above the worst estimate error measured on 365 recorded closing
  lines (2.09 s).
- `backend/app/services/presentation_director/master_template.py`:
  - `measure_voice(record_scenes=1)` records the opening now and times later scenes with the margin.
  - A scene where margins would overrun is recorded before the film instead.
  - Measurement threads are named so tests can wait for them.
- `backend/app/services/film_timeline_service.py`: `record_timeline_voice` gained:
  - staged passes (`only=`);
  - one retry per failed line;
  - saving the real length of newly recorded lines;
  - PENDING status for scenes still recording.
- `backend/app/services/visitor_orchestrator.py`:
  - The presentation is published once the opening's lines and every already-recorded line are checked. The remaining
    lines (in practice the Phase 6 close) record immediately afterwards, while the film plays.
  - The disk copy is refreshed afterwards.
  - Presentations restored after a restart are kept in memory.
- `backend/app/api/v1/visitor.py`: the film timeline is served for a restored visitor.
- `frontend/src/components/home/FilmPreparationScreen.tsx`: if the opening's clips are still pending (an older
  backend), waits up to 60 s rather than starting without them.
- `frontend/src/components/film/ECIShowreelEngine.tsx`: a line whose recording arrives late is still said whole from
  its first word if it fits before the next line; a line with no recording in time is logged (`console.error`), never
  skipped silently.

**Security and network**
- `backend/app/api/v1/show.py`: `X-Forwarded-For` is believed only from the laptop's own proxy (the direct peer is
  loopback).
- `backend/app/main.py`, `backend/app/core/config.py`:
  - CORS allows any private-network address or the laptop's name (`EDITH`, `edith.local`) on ports 5173 and 4173.
  - Public sites are refused.
  - The fixed IPs are removed.
- `frontend/scripts/make-lan-cert.ps1`: **local certificate authority.** The CA is created once and trusted once per
  device. The laptop's server certificate is re-issued from it after any network change (names + current IPs), with
  nothing to reinstall on devices.
- `frontend/scripts/exhibition-network.ps1` (new, read-only) shows:
  - the current addresses and the URLs to open;
  - whether the ports listen and on which interface;
  - each adapter's network profile;
  - port and program firewall rules per profile;
  - whether the certificate covers the current IPs.

  `-OpenFirewall` adds the Private-profile port rules.
- `docs/CONNECTIVITY_AND_NETWORKING.md`: rewritten "How the devices reach the laptop" and Steps 0–4 to match the code.

**Tests**
- `backend/tests/conftest.py` (new): waits for measurement threads before a test's isolation ends.
- `backend/tests/test_final_round_first_time_narration.py`: covers
  - staged recording;
  - the margin, in both a realistic and a fresh-install case;
  - sentence reuse;
  - restart restore.
- `backend/tests/test_show_manager.py`: forged-header test; test clients now arrive via loopback (as through Vite).
  The same client change was made in `test_exhibition_round5.py`.

## 4. Start commands

Restart both servers after an update; the backend does not reload by itself.

```powershell
# Terminal 1 (backend; LAN-reachable because http pages call it directly)
cd backend; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
# Terminal 2 (frontend; https automatically when frontend\certs\nebula-lan.pfx exists)
cd frontend; npm run dev
# after any network change
powershell -ExecutionPolicy Bypass -File frontend\scripts\exhibition-network.ps1
```

Full network and HTTPS procedure (CA trust on Windows PCs, Android and iPhone): `docs/CONNECTIVITY_AND_NETWORKING.md`,
Steps 0–4.

## 5. Test results

### Narration (single-screen kiosk, production build, real time, full 180 s each, laptop on mains power)

| Scenario | YES → first audible narration | Preparation | New lines recorded | Lines played (from first word) | Max start error | Result |
|---|---|---|---|---|---|---|
| Gem Orion Machinery: existing company, nothing cached | 3.9 s | 2.8 s | 2 | 33/33 | 0.044 s | pass |
| Krishnaveni Carbon: existing, partly cached (shared sentences reused) | 2.9 s | 0.9 s | 2 (sentence reuse) | 33/33 | 0.034 s | pass |
| Gem Orion again: fully cached / repeat visit | 1.05 s | 0.1 s | 0 | 33/33 | 0.043 s | pass |
| Zeltrona Robotics: not in the database (typed, sector chosen; generic close, no invented facts) | not measured (typed route) | 4.3 s | 3 | 33/33 | 0.034 s | pass |
| Rapid switch: Mixwell confirmed then abandoned, then BBW Global Tek | 2.55 s | 1.2 s | 2, one of them **during playback** (3.4 s, Phase 6 close) | 33/33, no line from the other session | 0.034 s | pass |

In every run: the welcome used the company's name; no audio from another session; no film errors; and Phase 6 →
takeoff → feedback form.

Unit tests cover:
- a TTS failure (the line is flagged and reported, never replaced; one retry);
- a cancelled or replaced preparation (never published).

### Seven screens (laptop + PC1–PC6, one headless Chrome each), with incidents

| Check | Result |
|---|---|
| Six stations online; no wipe from company choice to presentation | pass |
| **PC2 network drop for 6 s mid-Phase 2** (its sockets closed, offline), backend still running | pass: reconnected 1.6 s after the network returned, kept playing the same visitor |
| **Backend restart mid-Phase 4** | pass: the visitor became INTERRUPTED (by design); stations back online 2.6 s after the backend; admin Recover replayed Phase 4 on PC4 |
| Every screen played every line of its scene | laptop 4, PC1 3, PC2 6, PC3–PC6 5 each (all of them) |
| Phases 0–6 completed in order | 26, 19, 27, 27, 27, 27, 27 s |
| PC6: Phase 6 → takeoff → contact form; reload does not replay the takeoff | pass |
| Page errors | none |

The earlier run before the timeline fix reported its expected line counts as "undefined" after the restart: issue 9,
now fixed and unit-tested.

### Network, camera, microphone and phones (through the laptop's real LAN addresses)

| Check | Plain http `http://10.0.0.201:4173` | https by IP `https://10.0.0.201:4173` | https by name `https://EDITH:4173` |
|---|---|---|---|
| Secure context | no (expected) | yes | yes |
| API calls (CORS, mixed content) | ok, direct to :8001 | ok, via proxy | ok, via proxy |
| Camera | plain "needs a secure address" message, typing and upload kept | live 1280×720 frames (fake device) | live 1280×720 |
| Camera stopped on leaving the screen | n/a | yes | yes |
| Microphone | refused with a plain reason, typing kept | live, input signal present (peak 0.32) | live |
| Speech recognition (recorded "CRI Pumps") | n/a | recognised, confirmation after 5.9 s (local Whisper) | not run |
| Display WebSocket | connected | connected (wss via proxy) | connected |
| Phone (iPhone-size): employee NKL2 sign-in | ok | ok | ok |
| Phone reconnects after the backend drops | 2.1 s after it returns | 1.8 s | 1.8 s |
| CORS | LAN origin allowed; `evil.com` refused; `edith.local` allowed | | |

- **Certificate:** the local CA and server certificate were created by the script and verified with OpenSSL. The chain
  is OK for server use, and the server certificate covers localhost, EDITH, edith.local, 127.0.0.1, 10.0.0.201 and
  192.168.242.11. The https browser runs used `--ignore-certificate-errors`, because I didn't install the test CA on
  this laptop (that would change your trust store). The test certificates were removed afterwards.
- **Forged admin header:** a device calling the backend directly with `X-Forwarded-For: 127.0.0.1` is refused (unit
  test). A "phone" simulated on the laptop is admin by design (the laptop's own address), so a real phone's
  non-admin case could only be unit-tested here.

### Regression

- Backend: **604 passed**.
- Frontend typecheck and production build: pass.
- Route smoke test (`/`, `/kiosk`, `/controller`, `/employee`, `/display/phase-1…6`): 11/11.

## 6. Measured performance (simulated, mains power)

| Metric | Value |
|---|---|
| YES → first audible narration | 3.9 s first-time · 2.9 s first-time with shared sentences · 2.6 s after a rapid switch · 1.05 s repeat visit |
| Time to first company-specific narration | the welcome (with the name) is the first line: same as above |
| New recordings per first-time company | 1–3 lines (of 33); in the directory 348 of 383 companies have such lines, 1.9 on average |
| Audio cache hit rate | ~94 % of a first-time company's lines; 100 % on a repeat visit |
| Missing narration | 0 of 198 lines across 6 full presentations |
| TTS failures | 0 |
| Recording speed | 0.2× real time idle on mains (7.8 s line in 1.8 s); 0.35× with browsers rendering (1.0–3.8 s per line); 3.3× on battery |
| Screen sync (narration start vs its caption) | max 0.044 s |
| Reconnection | display 1.6 s, phone 1.8–2.1 s after the network or backend returns |
| Camera / microphone initialisation | https: live streams; http: refused with a plain reason (browser rule) |

## 7. Limitations and what remains

- **Physical hardware not tested:** six real display PCs, real phones (Android and iOS certificate install), real
  camera and microphone, speakers, Ethernet against Wi-Fi with devices on each. All pending.
- **Phones and laptop names:** phones often cannot resolve a plain name like `EDITH`; use the IP shown by the network
  check, or `edith.local` where mDNS works (recent iOS; Android varies).
- **Speech recognition** tested in Chrome only. It doesn't depend on the browser's Web Speech API; Safari and Firefox
  are untested.
- **Independent lines recorded at the same time:** not implemented, deliberately. Kokoro already uses all CPU cores
  for one line (ONNX), so recording two at once is slower per line. Lines are recorded one at a time in playing order:
  opening first, the Phase 6 close during playback.
- **Recording that falls behind:** a later-scene line still not recorded when its caption comes is shown as a caption
  and logged. There is no browser-voice fallback: the owner required the original narrator only (Round 12).
- **Restart recovery:** after a backend restart, running visitors need the admin's **Recover** (by design).
- **Uncommitted changes:** other changes in the working tree are from another tool (`backendUrl.ts` and others). They
  were kept and built on.

## 8. Manual steps before the exhibition

1. **Restart your backend** (currently from 2026-12-04 15:55) with the command in section 4, and restart Vite.
2. **Keep the laptop plugged in.**
3. Run `exhibition-network.ps1`. Set the exhibition network to **Private**, then run it as Administrator with
   `-OpenFirewall`.
4. Run `make-lan-cert.ps1 -TrustHere` once. Install `frontend\certs\nebula-local-ca.cer` on the six PCs and any phone
   that needs the camera or microphone. Open the PCs at `https://<laptop>:5173/display/phase-k` with
   `--autoplay-policy=no-user-gesture-required`.
5. Mark at least one employee `"admin": true` in `employees.json` if an admin will use a phone.
6. Optional: pre-record the listed companies' own lines (`backend/scripts/prepare_presentations.py`, plugged in, no
   visitors). With the new sentence reuse this is fewer recordings than the ~671 lines counted in Round 15. It still
   needs your go-ahead.
7. Do one physical walk-through: a company never shown before, then the same company again, through all seven
   screens, with a real phone signed in.
