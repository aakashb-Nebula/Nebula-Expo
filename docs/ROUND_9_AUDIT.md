# Round 9 — audit and implementation plan (Stage 1)

Made on 2026-12-03 before any Round 9 change. Measurements: headless Chrome on the development PC (ANGLE GPU, not
vsync-capped); they show relative cost and timing, not the frame rate of a physical display PC.

## 1. Audit

| Area | Current implementation | Problem (evidence) | Proposed improvement | Risk |
|---|---|---|---|---|
| Presentation | Canvas film (`components/film/cinema`), 6 scenes planned by `presentation_director/master_template.py`; visuals drawn in code; laptop + 6 PCs each render their part on the visitor's own clock | Phase 0/1 look generic: a small code-drawn 3D diorama with blocky people (owner rejected cartoon worlds on 2026-11-25); the real-footage library (`public/footage`, 143 openly licensed shots, CREDITS.md) is switched off for this film (`cinema/brand.ts`: `plan.template === 'master' ? null`) | Use the existing footage reel in the Welcome and Phase 0/1 (full-frame, graded, credited); keep diagrams for the data story | Video decode cost on display PCs; footage is industry-level, never the visitor's site (labelled) |
| Performance — playback rate | `filmConductor` advances by real elapsed time; displays seek to the backend clock | Measured film-time/wall-time = **1.000 / 1.001 / 1.000** (laptop Phase 0, PC1 Phase 1, PC2 Phase 2). No playbackRate change anywhere except the footage reel (slows clips, never speeds). Nothing plays at 2x | No rate change | — |
| Performance — the "2x" perception | `level1` (Phase 0 + Phase 1) was choreographed for an earlier, longer stage with beats `p0q`, `p0obj`, `o1`–`o5`, `p1`, `std`, `ladder`, `s1a`… | The current plan only has beats `p0, what, o1, chaos, lake, s1`; every missing beat falls back to interpolated times, so the five-year question, NOT/BUT, five outcome milestones, standardise contrast and a five-step ladder all fire inside 2 × 15 s (outcome 1 even lights after outcomes 2–5). That is the acceleration visitors see | New Phase 0/1 renderer keyed only to the beats that exist: one message per caption, held | Visual change to Phase 0/1 only; timing unchanged |
| Performance — frames | rAF loop per screen | Frame p50 4–8 ms, p95 8–17 ms, 0 long tasks, heap 18–21 MB; constant camera drift + light sweeps change ~4 % of the picture every second in every stage | Calmer composition in the redesigned stages; measure again after | — |
| Phase 0 | Captions: company line, activities, "start from outcomes" | NEBULA itself is never introduced in words on screen; text overlays compete with fast milestones | Phase 0 overlays: who the visitor is (or the sector, said so) → NEBULA KnowLab and its seven-phase approach (CONFIRMED source text) → outcomes first | Captions unchanged in id and time |
| Phase 1 | Systems cards → unified platform → standardise → ladder | Too many shots for 15 s; no picture of the industry's actual work | Sector process footage with the sector's own process line → one record, many versions → one foundation | — |
| Sector visuals | 16 visual worlds (`worlds.py`), dioramas incl. finance/professional (Round 8) | Mining has footage but under other worlds, so the reel would find none; finance/professional have only office/meeting footage | World alias for mining; finance/professional use enterprise footage labelled industry-level | No bank-specific footage exists (UNKNOWN; listed as an asset gap) |
| Voice | Deepgram streaming (online, key in backend env) → local faster-whisper fallback; `local_speech` filler filter; `company_directory` exact/partial/ambiguous; confirmation screen | Unknown spoken names: the visitor is sent to search; no direct "add it" path from what was heard | "Not listed? Add “<heard>”" straight into sector → subsector → name, name pre-filled | Must never auto-select |
| Camera | Tesseract OCR + ORB logo matching (~280 ms), scan every 400 ms, voice/camera matches need a clear yes | Works; permission messages fixed in Round 8; no real-world accuracy data | Keep; add the same unified fallbacks (search bar, add it, explore by industry) | Accuracy needs physical testing |
| Company search | Separate screen behind a "Search" button on the homepage | Not prominent; the home page has no search field | A search bar on the homepage itself with suggestions (debounced, verified badge), "Can't find your company? Add it", "Explore by industry" | Homepage layout change |
| Unknown company | Sector → subsector → name (Round 6); never saved to the permanent database | Reached only from the search screen | Reachable from the homepage search bar and from voice | — |
| Admin | Six stations, queues, add-next-company (Round 8) | — | Verify only | — |
| Employee phone | Stepper, queues, feedback (Round 8) | Checked at 390 px only | Check 320 / 360 / 390 px | — |

## 2. Timing (inspected, unchanged)

`FILM_WELCOME_SECONDS` 5, `FILM_PHASE0_SECONDS` 15, `FILM_PHASE1_SECONDS` 15, `FILM_DISPLAY_PHASE_SECONDS` 27 → film
stages [35, 27, 27, 27, 27, 27] = 170 s. The exhibition timeline is [20, 15, 27, 27, 27, 27, 27]: **the first part (20 s)
is Welcome 5 s + Phase 0 15 s on the laptop**, the second (15 s) is Phase 1 on PC1. Both tables describe the same
boundaries; the browser test reported per-screen parts, the configuration table per phase.

## 3. Plan

1. Phase 0/1: new renderer on the existing beats + footage reel enabled for the master film (mining alias).
2. Homepage: search bar with suggestions, add-it flow, explore by industry.
3. Voice: "add what was heard" path; keep confirmation rules.
4. Round 8 items: PC1 heading, About cards, quota-independent test, bundle splitting, saved-presentation strategy,
   sector audit review.
5. Validation: tests, build, browser pipeline, 1920×1080 stills, timing comparison, report.
