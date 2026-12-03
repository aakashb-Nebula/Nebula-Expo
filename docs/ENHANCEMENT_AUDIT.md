# NEBULA ECI — Enhancement audit (Stage 1) and screen mapping (Stage 2)

Read-only audit made before the "Complete Application Enhancement" work (2026-12-03). Nothing in the application was
changed for it.

## 1. Timing baseline (must stay identical)

| Value | Where | Current |
|---|---|---|
| Welcome (opening of stage 1) | `backend/app/core/config.py` `FILM_WELCOME_SECONDS` | 5.0 s |
| Phase 0 (laptop) | `FILM_PHASE0_SECONDS` | 15.0 s |
| Phase 1 (laptop) | `FILM_PHASE1_SECONDS` | 15.0 s |
| Phases 2–6, each (one display PC each) | `FILM_DISPLAY_PHASE_SECONDS` | 27.0 s |
| Stage list | `master_template.STAGE_SECONDS` | [35, 27, 27, 27, 27, 27] |
| Whole film | `master_template.FILM_SECONDS` | 170 s |
| Gateway cut between stages | `master_template.CUT_SECONDS` | 1.0 s |
| Picture before first caption / later stages | `FIRST_LEAD`, `LEAD` | 0.3 s / 0.85 s |
| Rest after last caption / after the film | `TAIL` (= `filmConductor.TAIL`, `levels.GATE_TAIL`), `FINAL_TAIL` | 0.8 s / 1.5 s |
| Shortest caption | `master_template.MIN_CAPTION_SECONDS` | 3.0 s |
| Chapter title hold / shrink | `levels.ts` `CHAPTER` | 1.3 s / 0.6 s |
| Confirmation auto-continue (visitor-picked company only) | `CompanyConfirmationScreen.tsx` | 6 s countdown |
| Partial-match retry | `CompanyConfirmationScreen.tsx` | 2.5 s |
| Display offline after silence | `show_manager.STALE_AFTER` | 7.0 s |
| Server heartbeat to displays | `show_manager.HEARTBEAT` | 2.0 s |
| Scheduler tick | `show_manager.TICK` | 0.1 s |
| Accepted stage length (server validation) | `show_manager` | 3–300 s per stage, 6 stages |

The visitor film has no spoken narration (captions only), so there is no narration duration to change.

## 2. Implementation map

| Feature | Backend | Frontend |
|---|---|---|
| Routing | `app/api/v1/router.py` | `src/main.tsx`: `/` visitor laptop, `/kiosk` single screen, `/controller` admin, `/display/phase-2..6` PCs, `/employee` phones |
| Six phases (content) | `presentation_director/master_template.py` (`REFERENCE` from `Nebula_KnowLab_New_Ptn_.html`, `STAGE_KINDS`), `lexicon.py`, `worlds.py`, `qa.py` | `components/film/cinema/levels.ts` (stage renderers), `eciUI.ts`, `k3d.ts`, `dioramas.ts`, `renderer.ts`, `FilmStage.tsx` |
| Film clock | `film_timeline_service.py` | `film/filmConductor.ts`, `film/ECIShowreelEngine.tsx` (contains the presenter Prev / Pause / Restart / Auto / Next bar) |
| Identification | `api/v1/visitor.py`, `company_directory.py`, `local_speech.py`, `deepgram_stream.py`, camera recogniser, `company_profile.py` | `App.tsx`, `CameraRecognitionScreen`, `VoiceIdentificationModal`, `CompanySearchScreen`, `CompanyConfirmationScreen`, `SectorSelectionScreen`, `NewCompanyModal` |
| Sector classification | `content/library/sectors/*.yaml`, `sector_library.py`, playbooks, `playbook_map.yaml` | `assistant/actions.ts` (`matchIndustry`) |
| Stations, queue, scheduler | `show_manager.py` (`DISPLAYS`, `_schedule`, states, generations), `api/v1/show.py` | `multiscreen/DisplayScreen.tsx`, `showClient.ts` |
| Admin | `/api/v1/show/*` (loopback or `admin: true` employee) | `multiscreen/AdminApp.tsx`, `ScreenMonitor.tsx`, `ControllerFilm.tsx`, `ui.tsx` |
| Employee phone | `/show/goto` (next / previous / restart), employees.json | `multiscreen/EmployeeApp.tsx` |
| Contact form | `/show/contact`, `lead_service.record_contact` | `screens/ContactForm.tsx` on PC 5 |
| Local storage | `storage/processed/exhibition/state.json`, `events.jsonl`, `visitor_leads/` | — |
| Supabase | company/knowledge reads; `exhibition_sync.py` outbox (non-blocking) | — (no keys in the frontend) |
| WebSocket | show manager broadcast + server heartbeat; voice stream relay | `showClient.ts`, `LocalVoice` |
| Homepage presentations (Round 7) | `industry_presentation.py`, `/visitor/industries`, `/visitor/industry-presentation` | `components/presentation/*`, `home/AboutNebulaScreen.tsx` |
| Animation libraries | — | framer-motion 11, animejs, lucide-react (already installed); canvas film engine is hand-written |

Dependencies: identification → `prepare` (plan built once per visitor) → laptop plays stage 1 → `INTRO_COMPLETED` →
scheduler moves the visitor PC1 → PC5 (each PC renders its stage of the same plan) → PC5 contact form → `COMPLETED`.
Admin and employee actions go through `show_manager` and are broadcast to every screen.

## 3. Screen and hardware mapping (decision needed)

Today:

| Screen | Shows | Length |
|---|---|---|
| Laptop `/` | identification → Welcome + Phase 0 + Phase 1 | 35 s |
| PC 1 `/display/phase-2` | Phase 2 | 27 s |
| PC 2 `/display/phase-3` | Phase 3 | 27 s |
| PC 3 `/display/phase-4` | Phase 4 | 27 s |
| PC 4 `/display/phase-5` | Phase 5 | 27 s |
| PC 5 `/display/phase-6` | Phase 6 + contact form | 27 s |

The requested layout (homepage = Phase 0, Phases 1–6 each on its own screen) needs **six** display screens. Five
display PCs exist. Moving Phase 1 off the laptop keeps every phase's own length (Phase 1 stays 15 s) but splits the
current 35 s laptop stage into 20 s (laptop) + 15 s (new station).

## 4. Animation and icon libraries (Stage 12 evaluation)

Installed already: framer-motion 11, animejs 4, lucide-react 0.474, canvas-confetti (unused by the visitor film). The
visitor film is a hand-written 2D canvas engine (`components/film/cinema`, with `k3d.ts` for software 3D); the
homepage presentations use framer-motion on a fixed 1920×1080 stage.

| Library | Would add | Fit here | Decision |
|---|---|---|---|
| Framer Motion | — (installed, ~38 kB gzip in `vendor-motion`) | React UI and the homepage decks; supports reduced motion | Keep; the shared motion system is built on it |
| Lucide | — (installed) | Consistent line icons for admin, phones and UI | Keep |
| animejs | — (installed) | Timelines outside React | Keep; no new use needed |
| GSAP | ~25 kB gzip core | Timeline control equal to what the canvas conductor and framer-motion already give; licence now free incl. plugins | Not installed: duplicates existing systems |
| Lottie (lottie-web) | ~60 kB gzip + per-animation JSON | Needs designer-made vector animations, none exist; JSON per industry would be new assets to make and maintain | Not installed |
| Rive | ~150 kB+ WASM runtime | Interactive vector art made in the Rive editor; no assets exist | Not installed |
| Motion One | ~4 kB | Lighter WAAPI animations; framer-motion already loaded | Not installed: no gain while framer-motion stays |

Recommendation: no new dependency. Every requirement (animated diagrams, typography, transitions, reduced motion,
1920×1080 scaling) is met by framer-motion + the existing canvas engine. Production build (2026-12-03): main chunk
930 kB (284 kB gzip) - a size warning that predates this work; code splitting is a possible later improvement.
