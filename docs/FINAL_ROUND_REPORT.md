# NEBULA ECI — Final Round: First-Time Narration, Company Entry, Takeoff Transition

Date: 2026-12-04. Nothing committed or pushed. All tests ran on this one Windows PC against an isolated scratch stack
(backend :8001 with its own exhibition folder and Supabase sync off, production build on :5176). The live :5173 / :8000
were not used. Several browsers on one machine simulate the screens: **no physical display PCs, speakers, cameras
or exhibition network were tested.**

Evidence: `docs/final_round/` (per-run results, voice logs, screenshots, the test scripts).

---

## A. First-time company narration

### Root cause
The presentation was published as **ready before its narration existed**. A company's first presentation went:

1. `prepare_master_presentation` measured the company's own lines (greeting, Phase 0) within an **8 s budget**. Past
   that, those beats were re-planned onto **shared generic wordings** (`GENERIC_WELCOME/P0/END`), so the company's own
   welcome was silently replaced.
2. It then set status **READY at once**. Every narration clip was recorded afterwards by a **background thread while
   the film was already playing** (`start_background_synthesis` → `_voice_timeline`).
3. The preparation screen waited **at most 8 s** for the first scene, then started the film anyway.
4. The film polled for clip URLs every 1.5 s. A line whose clip did not exist yet when its caption arrived was
   **skipped**, or started **part-way** once it arrived ("join from where the picture is").

The second attempt worked because every recording made during the first was in the cache (`tts_cache`, by text),
so all clips existed at once. A shared-wording fallback and background recording hid the problem; they did not fix it.

Two more ways stale content could appear:

- A session that changed company kept the old `presentation_content` until the new one replaced it.
- `get_presentation_content` fell back to a **disk copy**, which the show API only ever wrote once per session, so it
  could be the previous company's.

### Fix (files)

| File | Change |
|---|---|
| `backend/app/services/visitor_orchestrator.py` | `prepare_master_presentation` builds the plan, clears the session's presentation and returns at once. `_finish_master_presentation` then measures every line, records and checks every clip, and **only then** publishes the presentation and sets READY. Status is PARTIAL with a message if a clip failed. A per-session `prep_gen` cancels an outdated preparation (another company or sector chosen), which never publishes. `confirm_company` clears the previous presentation. A live session never reads a disk copy. |
| `backend/app/services/film_timeline_service.py` | `measure_plan_voice` runs without a budget. New `record_timeline_voice` records every clip, checks the file on disk, and flags a failed line `failed`; the line is never replaced. The 8 s budget is removed. |
| `backend/app/services/presentation_director/master_template.py` | `measure_voice` never swaps a visitor's line for a shared wording; unmeasured lines are reported. |
| `backend/app/api/v1/show.py` | The disk copy of a visitor's presentation is always the current one. |
| `frontend/src/components/home/FilmPreparationScreen.tsx` | Waits for real readiness (up to 180 s, showing the server's progress messages), then **fetches and decodes every clip of the opening scene** before the film starts. A failure is logged as an error and sends the visitor back with a notice; the generic film is never shown. |
| `frontend/src/multiscreen/AddCompany.tsx` | The admin queue waits until the presentation is READY; it never queues an unprepared one. |
| `frontend/src/components/film/ECIShowreelEngine.tsx` | The film ends (takeoff / feedback) only after its last line has finished playing, read from the audio clock. On a screen whose scene has just gone live, a line due in its first seconds is said **from its first word** (see D). |
| `backend/app/services/presentation_director/narration.py` | A connecting word inside a name printed in capitals is read as a word ("Sugam Group **of** Companies", not "OF"). |
| `backend/tests/test_final_round_first_time_narration.py`, `test_round15_narration_sync.py` | New and updated tests: every clip recorded before hand-over; a failed line reported, not replaced; a replaced preparation never publishes; no previous company's presentation. |

Pre-recording stays an optimisation. `backend/scripts/prepare_presentations.py` can record every listed company's own
lines in advance (Round 15 counted ~671 lines). **It was not run**: it is a long job on this machine and you asked for
that to be reported first. A company never recorded before now waits on the preparation screen until its lines exist.

### Results (single-screen kiosk, production build, real time, full 180 s, a fresh browser each)

| Run | Company | Lines measured at preparation | Preparation | Lines played | From first word | Max start error | 12-row table |
|---|---|---|---|---|---|---|---|
| 1 | Nikkans Textiles: **first time** | 2 new | 100 s | 33/33 | 33/33 | 0.068 s | 12/12 Pass |
| 2 | Nikkans Textiles: **second run** | 0 | 1 s | 33/33 | 33/33 | 0.050 s | 12/12 Pass |
| 3 | Sugam Group of Companies: **first time** | 3 new | 159 s | 33/33 | 33/33 | 0.121 s | 12/12 Pass |
| 4 | GT Holidays | 0 (see note) | 4 s | 33/33 | 33/33 | 0.035 s | 12/12 Pass |

Every welcome named the company ("Welcome! It's wonderful to have the team from Nikkans Textiles with us today…").

- No clip belonged to another session.
- No line overlapped another.
- No clip failed.
- All four played every line in af_sarah.

**GT Holidays note.** Its lines were already recorded on your live system when you tried it (21:45), so on this
machine it is not a first run any more. Recreating that would mean deleting cache files, which I did not do. The
never-presented companies above (and in section C) exercise the true first-time path.

**Preparation time.** The laptop was **on battery** throughout (57 %, discharging). Kokoro then ran about **3.3× slower
than real time even when idle** (10 s of speech took 33 s), against about 0.3× measured plugged in during Round 15. A
first-time company needs 2–3 new lines, about 100–160 s on battery. On mains power the same work should take seconds
(not measured today). **Keep the exhibition laptop plugged in.** Pre-recording the listed companies removes the wait
entirely for them.

---

## B. Company-entry transition

- **Responsible:** `SlabWipe` (`frontend/src/components/cinema-ui/CineKit.tsx`), three diagonal brand slabs
  sweeping left to right. The page-transition effect in `App.tsx` triggers it.
- **Before:** Round 15 removed it only after YES. It still played when a company was chosen (→ confirmation) and
  when the laptop opened a queued visitor's presentation.
- **Removed:** the slab no longer plays on **any** entry into a company: confirmation, preparation or presentation.
  It also does not play from the presentation into the feedback form, where the takeoff is the transition. The wipe
  component itself, the iris used elsewhere, and the phase-to-phase transitions inside the film are unchanged.
- **Verified:** 0 wipes from choosing the company to its presentation, in all 4 kiosk runs and in the six-screen runs.
  The one wipe seen on the multi-screen homepage is the existing iris that opens the **Search** screen, before any
  company is chosen. I kept it, since you asked to change only the company entry; it's a one-line change to remove it
  too.

---

## C. "Ready for takeoff?" transition

- **Component:** `frontend/src/components/cinema-ui/TakeoffTransition.tsx`. It uses framer-motion and CineKit (no new
  dependency), with NEBULA palette, kicker and kinetic title.
- **Sequence:** "Ready for takeoff?" → airplane enters low on the left → climbs across, banking along a Bézier path and
  drawing a contrail, with drifting cloud banks and one soft pass-by cue → exits top right → fades into the form.
  About 4.3 s in total.
- **Completion:** driven by requestAnimationFrame from its own clock; it ends when the airplane has left the frame.
- **Safety:** `onDone` fires exactly once. A watchdog completes it if animation frames stop (hidden tab), an error
  boundary opens the form if it fails, and reduced-motion viewers see the question only.
- **Laptop (single screen):** `App.tsx` plays it each time the film **finishes** (not on a skip; "Watch the journey
  again" plays it again at the end of the replay), then shows the unchanged `FeedbackScreen`.
- **PC6 (six screens):** `DisplayScreen.tsx` plays it before the unchanged "Let's Stay Connected" contact form. It is
  remembered per visitor (sessionStorage), so a reload or reconnect goes straight to the form.
- **Verified:** 4/4 kiosk runs went Phase 6 → takeoff → feedback form. The form never appeared during the takeoff and
  no narration played during it. The airplane was sampled moving from x −204 to 1860 (scene width 1600). Six-screen
  results are in section E.

---

## D. Other fixes

- **Camera.** "Camera access is not supported by your browser" is what a PC sees when it opens the app at
  `http://<laptop-ip>:5173`. Browsers expose the camera only on secure pages (https, or localhost), so
  `navigator.mediaDevices` does not exist there.
  - `CameraRecognitionScreen.tsx` now detects this and says so: *"The camera needs a secure address…"*.
  - Each other failure (blocked, no camera, in use) has its own message, and a **"Try the camera again"** button
    appears where a retry can help.
  - Voice, typing and badge upload are unchanged. The stream lifecycle (one start per generation, tracks stopped on
    leave or unmount) was already correct.
- **HTTPS for LAN PCs (opt-in).**
  - `frontend/vite.config.ts` serves https when a certificate exists and keeps proxying `/api` (HTTP and WebSocket).
    Without a certificate nothing changes.
  - `frontend/scripts/make-lan-cert.ps1` creates it (localhost, laptop name, current IPs) and explains how each PC
    trusts it.
  - `frontend/certs/` is git-ignored (private key). Setup is in `docs/CONNECTIVITY_AND_NETWORKING.md` § Step 3b.
  - Verified: Vite served `https://127.0.0.1:5179` and an API call went through it. Trusting the certificate on real
    display PCs has **not** been done or tested.
- **Network (another developer's change kept).** `frontend/src/services/backendUrl.ts` (not mine) sends LAN pages to
  `http://<host>:8000` directly, and `main.py` CORS listed two fixed LAN IPs. I kept that design and added:
  - an https page uses the same-origin proxy (a direct http call would be blocked as mixed content);
  - CORS also accepts any **private-LAN** address on the app ports (5173/4173), so the laptop's IP need not be
    hard-coded. Public websites are still refused.
- **Multi-screen first line (found during testing).** When a screen's scene went live, its first frames stalled about
  2 s in headless Chrome while the shared clock ran on. The first line was then joined ~2 s in, skipping its opening
  words, on the laptop and every PC.
  - Fix: a line due in the first 3 s after the scene goes live on that screen is said from its first word. The small
    lag is carried and absorbed by the gaps between lines. Worst case 2.7 s lag: every scene's last line still ends
    before its scene does.
- **Narration overlap / stale audio.** Unchanged guarantees from Round 15: per-session voice keys, one clip at a time,
  everything stopped when the film unmounts or the company changes.
- **Performance.**
  - Preparation no longer blocks the request: the plan is built in ~0.5 s and recording runs on a worker thread with
    progress.
  - Cached companies are ready in 0.3–4 s.
  - The only slow part is recording a never-seen company's own lines with Kokoro (see the battery note in A).

---

## E. Validation

| Test | Result |
|---|---|
| Backend: focused suites (Round 12/13/15 narration, master template, identification, show manager, six PCs) + new first-time tests | 127 passed |
| Backend: full suite | 598 passed (596 from `backend/`, plus the 2 `test_phase4_5_enhancement` tests that use repo-root paths, passing from the repo root) |
| Frontend typecheck (`tsc`) and production build | pass |
| Kiosk, first-time company ×2, second run ×1, GT Holidays ×1 (180 s each, real time) | 4/4 pass every check (table in A) |
| Company entry: wipes from choosing the company to its presentation | 0 in all runs |
| Phase 6 → takeoff → feedback (kiosk) | 4/4 |
| Six-screen simulation (laptop + PC1–PC6, one headless Chrome each), first-time company Nordia Infotech, after the first-line fix | **9/9** (`six_screens/results_nordia_after_fix.json`) |
| Six-screen: every screen played every line of its scene from its first word | laptop 4/4, PC1 3/3, PC2 6/6, PC3–PC6 5/5 each; spacing between lines as planned |
| Six-screen: PC6 order and reload | Phase 6 → takeoff (airplane x −220 → 1860) → "Let's Stay Connected"; reload on the form shows the form, no second takeoff |
| Six-screen: phases 0–6 in order and full length | 26, 19, 27, 27, 27, 27, 27 s |
| Before the first-line fix (Bestomech, first time) | 8/9: every screen's first line joined ~2 s in (`results_bestomech_before_fix.json` + voice logs). This is what led to the fix in D. |
| Route smoke: `/`, `/kiosk`, `/controller`, `/employee`, `/display/phase-1…6` render with no page errors; displays connected; camera screen without a device keeps typing, upload and retry | 11/11 (`routes/results.json`) |
| Vite HTTPS (throwaway certificate) | Vite served https; an API call went through the proxy (200) |

**Found during visual review and fixed:** the first build of the takeoff screen filled only the top quarter of the
screen. `CineStage` keeps its own `relative` position, so the sky and the airplane were clipped. Fixed, and re-checked
with a full kiosk run (pass, 33/33). The screenshots `takeoff_1_question`, `takeoff_2_liftoff`, `takeoff_3_climb_out`
and `feedback_after_takeoff` are from that run. PC6 uses the same component; its earlier six-screen results above were
recorded before this layout fix, but they check order and motion, not appearance.

**Fixed and verified (automated / headless):**
- first-time narration complete on the first attempt;
- second run identical;
- no stale or foreign audio;
- no company-entry slab wipe;
- the takeoff sequence on the laptop and PC6;
- the PC6 reload not replaying it;
- the camera message on an insecure page;
- HTTPS serving.

**Fixed but not physically verified:**
- audio on real speakers;
- six real display PCs on Ethernet or Wi-Fi;
- the camera on real PCs over https with a trusted certificate;
- the takeoff on the exhibition displays;
- preparation time on mains power.

**Not done / open:**
- Company pre-recording (~671 lines) awaits your go-ahead. Run it with the laptop plugged in and no visitors.
- The iris into the Search screen is kept (see B).
