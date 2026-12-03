# NEBULA ECI — Complete Application Enhancement: final report (2026-12-03)

Read with `docs/ENHANCEMENT_AUDIT.md` (audit, timing baseline, library evaluation), `docs/NEBULA_CONTENT_EXTRACTION.md`
(source extraction and Phase 0–6 mapping) and `docs/MULTI_SCREEN.md` (six-PC operation).

All browser tests below ran in headless Chrome on one Windows PC (one browser per simulated screen). **No physical
display PC, phone, camera or microphone was used.** Nothing was committed or pushed.

## 1. Changes made

- **Six-PC layout.** Laptop = identification + Welcome + Phase 0; PC1–PC6 = Phases 1–6; contact form on PC6. The film
  is unchanged; the visitor's timeline splits its first scene where Phase 1 starts (`show_manager.split_film`). Old
  saved state migrates automatically.
- **Concurrency verified, not changed.** The scheduler had no global lock; regression tests added for the CRI / LG
  scenario.
- **Visitor playback controls removed** (Previous, Pause, Restart, Auto/Manual, Next, "Explore Solutions" skip).
  Mute and subtitles remain. Space pauses only on the single-screen kiosk (staff shortcut, nothing visible).
- **Content.** NEBULA source extracted and labelled; Phase 2 names its challenge (industry-level); Phase 5 ends with a
  labelled *potential* outcome from the source's own list.
- **Industry visuals.** New opening scenes for financial services (onboarding & KYC, transactions, risk-monitoring
  wall, reports) and professional services (engagement, analysis, review table, deliverables) instead of the generic
  office; stage-3 assistant names fit their cards.
- **Admin.** "Add the next company" panel (search or typed name + sector → prepared → queued; the laptop takes it when
  free); six-column station and queue grids.
- **Employee phone.** Journey stepper (P0–P6 + form), per-PC waiting counts, sticky header, "Done" confirmation after
  every accepted action.
- **Displays.** One palette for idle / contact / thanks screens (shared presentation tokens) and a Phase 0–6 rail.
- **Identification.** Camera permission errors are plain, with the voice / typing fallback named.
- **Homepage decks.** Explore Industries "Where technology helps" fits above the captions; About chapter 2 step text no
  longer cut.
- **Test fix.** Step-9 test company renamed to a fictional "Zyvorra Optiq Fictional Test Co" (the cached research
  file was not touched).

## 2. Files changed (this round)

Backend: `app/services/show_manager.py`, `app/api/v1/show.py`, `app/services/presentation_director/master_template.py`,
`scripts/audit_sector_presentations.py`; comments only: `app/api/v1/visitor.py`, `app/core/config.py`,
`app/schemas/visitor.py`, `app/services/exhibition_sync.py`.
Tests: new `tests/test_concurrent_six_pcs.py`; updated `test_show_manager.py`, `test_exhibition_round5.py`,
`test_employee_previous_next.py`, `test_step9_e2e_exhibition_validation.py`.
Frontend: `multiscreen/{showClient.ts, link.ts, DisplayScreen.tsx, ControllerFilm.tsx, ui.tsx, AdminApp.tsx,
ScreenMonitor.tsx, EmployeeApp.tsx, AddCompany.tsx (new)}`, `components/film/ECIShowreelEngine.tsx`,
`components/film/cinema/{dioramas.ts, levels.ts}`, `components/screens/CameraRecognitionScreen.tsx`,
`components/presentation/IndustryDeck.tsx`, `components/home/AboutNebulaScreen.tsx`; comments only: `main.tsx`,
`App.tsx`, `components/screens/ContactForm.tsx`.
Docs: `ENHANCEMENT_AUDIT.md` (new), `NEBULA_CONTENT_EXTRACTION.md` (new), `ENHANCEMENT_REPORT.md` (new),
`MULTI_SCREEN.md`, `SECTOR_PRESENTATION_AUDIT.md` (regenerated).

## 3. Existing functionality preserved

Independent stations and per-visitor clocks, queue policy (FIFO by queue position, downstream-first allocation),
release-after-allocation, generations, phase-order guard, Previous/Next/Restart rules, Explain/pause, contact form
saved before completion, local JSON state + events, Supabase outbox (non-blocking), WebSocket heartbeats,
identification flows (camera, voice, search, unknown company), kiosk mode, About/Explore homepage decks. API
contracts unchanged except: `/show/intro` also accepts seven lengths; station numbers now 1–6.

## 4. Timing comparison

| Value | Before | After |
|---|---:|---:|
| Welcome | 5 s | 5 s |
| Phase 0 | 15 s | 15 s |
| Phase 1 | 15 s | 15 s (now on PC1) |
| Phases 2–6 | 27 s each | 27 s each |
| Whole film | 170 s | 170 s |
| Laptop share | 35 s (Welcome + 0 + 1) | 20 s (Welcome + 0) |
| Cut / leads / tails / min caption | 1.0 / 0.3·0.85 / 0.8·1.5 / 3.0 s | unchanged |
| Confirmation countdown, retry, offline, heartbeat, tick | 6 / 2.5 / 7 / 2 / 0.1 s | unchanged |

Measured in the browser run: every visitor's phases played 20, 15, 27, 27, 27, 27, 27 s; none ended early.

## 5–16

See the summary delivered with this report.

## 6 (update). Explore Industries at 1920×1080 — complete

Every deck the picker can open was checked chapter by chapter (images, overflow, caption band, overlaps, clipped
text, factory wording): **58 of 58 decks, 8 chapters each, 0 issues, 0 clipped text, 0 page errors.** The 66 library
combinations include 8 sectors with a single sub-sector (logistics, automotive aftermarket, energy & utilities,
environmental & recycling, interior design, mining, real estate, TIC); the picker shows each of these once, as the
sector, so 66 combinations = 58 distinct decks. Earlier "failed to open" results were test-tool timeouts under load;
all of those combinations passed when re-run at lower concurrency.
