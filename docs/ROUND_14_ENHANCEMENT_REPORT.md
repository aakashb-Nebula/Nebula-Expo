# NEBULA ECI — Round 14 Enhancement Report

**Scope:** storytelling narration, the 180-second journey, Phase 0 and Phase 1 as independent slides, the cyclic
visitor flow, and the dark maroon homepage.
**Status:** implemented and verified with automated and headless-browser tests on one development PC. No physical
multi-device test has been run yet (see §10). Nothing has been committed or pushed to Git.

---

## 1. Summary

| Requirement | Result |
|---|---|
| Storytelling narration, Kokoro `af_sarah` only | Done. A connected story from the Welcome to Phase 6. Every line is built from the caption and template content already on screen. |
| ~180 s journey | **180.0 s exactly**: laptop 26 s (Welcome 8 + Phase 0 18), PC1 19 s, PC2–PC6 27 s each |
| No speed-up, narrator finishes before release | Kokoro pace unchanged (1.15, as in Round 12, for every line). Across all 66 sector plans, 0 lines overrun; the narrator ends at least 0.25 s before the scene ends. |
| Narration matches visible content | Each caption beat and its pictures now begin when the narrator begins that line. In browser playback, lines started within **0.10 s** of schedule. |
| No overlap, no audio carried into the next screen | 0 overlapping lines. The laptop speaks only scene 0 lines; PC1 speaks only scene 1 lines. |
| Presentation design unchanged | Same layouts, graphics, colours, type, captions and choreography. The only visible difference is that stage 1 is now two slides with the tunnel between them (§5). |
| Phase 0 and Phase 1 independent | Seven independent scenes. The laptop plays Welcome + Phase 0; PC1 plays Phase 1; the homepage returns as soon as Phase 0 ends. |
| Cyclic visitor flow | No global lock. 4 overlapping visitors on all 6 displays passed 22/22 browser checks (up to 4 PCs in use at once). |
| Homepage dark maroon palette | Done on the homepage only; all text contrast is 6.4:1 or better. Before/after screenshots in `docs/round14/screenshots/`. |
| Regression | 582/582 backend tests, frontend type check and production build, 27/27 route and screen-isolation checks, layout audit on all 66 combinations. |

---

## 2. Storytelling narration (§1 of the brief)

### 2.1 How the story is built

- **One narrator.** Kokoro `af_sarah` reads the story. The voice is never swapped. If a clip cannot be made, the
  caption is shown without sound.
- **Story wordings, not captions.** For each caption beat, the narration module
  (`backend/app/services/presentation_director/narration.py`) holds a short set of story wordings, from fullest to
  most compact.
  - Each wording explains the same point in plain spoken language, as a presenter would.
  - Each wording uses only the words and facts of that caption and of the verified sector template (sector terms,
    named systems, documents, departments).
  - The caption read aloud is always kept as the final fallback.
- **Nothing invented.** A test (`test_every_wording_keeps_its_captions_own_terms_and_ends_with_the_caption`) checks
  every caption of all 66 sector/sub-sector plans: every sector or company term of the caption appears in the fullest
  wording, and the final fallback is the caption itself.
- **Connected chapters.** Each phase opens by naming itself and linking to the previous one, then closes by handing on:
  - "Phase Two is about knowledge…"
  - "Phase Three puts that knowledge into people's hands…"
  - "But an assistant answers; people still decide." (into Phase 4)
  - "In Phase Four, answers turn into action…"
  - "Phase Five brings everything together…"
  - "Finally, Phase Six…"

  The film opens once, with "Welcome to NEBULA ECI…", and the introduction is not repeated. It closes with "That's
  the transformation NEBULA enables. Let's explore what it could mean for you."
- **Company names** are said the way a presenter would say them, without legal suffixes or bracketed codes. For
  example, "SRIRAM AIR COMPRESSORS (CBE) PVT LTD" is read as "Sriram Air Compressors".

### 2.2 Kokoro configuration

| Setting | Value |
|---|---|
| Engine | Kokoro ONNX, local and offline (`kokoro-v1.0-timed.onnx`, word timings) |
| Voice | `af_sarah` (`FILM_NARRATION_VOICE`), the only voice used |
| Language | `en-us` |
| Pace | 1.15 (`DEFAULT_SPEED`), the same for every line; never raised to make a line fit |
| Fitting | Only by choosing a shorter wording and adjusting the pauses between lines (minimum breath 0.3 s). The test `test_lines_are_never_sped_up_or_cut` checks that the schedule never touches speed. |
| Timing source | Measured lengths of recorded clips (`backend/app/content/voice_line_seconds.json`). Unmeasured lines are estimated with a +0.3 s safety margin. |
| Cache | `backend/storage/processed/tts_cache` |

### 2.3 Narration script: Manufacturing · precision machining (sector plan)

"At" is the second within that screen's scene. All 66 plans and the four sampled stories are in
`docs/round14/audio/scripts.json`.

#### Laptop · Welcome + Phase 0 (26 s)

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.3 | Welcome to NEBULA ECI. What follows is industry context, not a claim about you. | Welcome. What follows is industry context, not a claim about you. |
| 7.1 | Phase Zero starts with the business itself: what you do, and the outcomes that matter. | Every organisation starts from what it does best. |
| 12.6 | Here, the daily work spans procurement & inventory and quality & inspection. | Typical work in this sector: procurement & inventory and quality & inspection. |
| 18.0 | That's why we put outcomes first, and technology second. The objective is business value, not AI adoption. | Phase 0: start from the outcomes that matter, not from technology. |

#### PC1 · Phase 1 (19 s)

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.9 | Phase One: build the digital foundation. | (spoken over the slide's opening) |
| 4.0 | Every step creates data, but in separate systems. | From procurement & inventory to quality & inspection, every step creates data. |
| 9.2 | Phase One joins it up: first unify the data, then connect the work. | Today it sits in separate systems; Phase 1 joins it up. |
| 14.0 | Simplify, standardise, digitise, automate, then agentify. | That one foundation is what the next phases build on. |

#### PC2 · Phase 2 (27 s)

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.9 | Phase Two is about knowledge, and today it's scattered. | Phase 2 · The challenge: knowledge scattered in documents, emails and systems. |
| 5.7 | Think of CAD drawings, revision register and CNC setup sheets. | For example: CAD drawings, revision register and CNC setup sheets. |
| 9.9 | ECI reads each document and pulls out the facts that matter. | ECI indexes each document and extracts the facts that matter. |
| 13.9 | Then it connects documents, machines and processes into one knowledge graph. | Documents, machines and processes are connected as one graph. |
| 18.5 | Every answer points back to its source, and respects who may see what. | Each answer traces back to its source and respects permissions. |
| 22.6 | So this becomes the brain for every agent. | This becomes the brain for every assistant and agent. |

#### PC3 · Phase 3 (27 s)

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.9 | Phase Three puts that knowledge into people's hands. Imagine a colleague who needs an answer: they simply ask the assistant, in plain words. | Phase 3 · A colleague asks the assistant a question in plain words. |
| 8.9 | It searches approved company knowledge, and answers with its sources, ready to be checked. | It searches approved company knowledge and answers with its sources. |
| 13.9 | And every team gets its own assistant. | Engineering, quality, procurement and HR each get their own assistant. |
| 18.4 | Every answer comes back with its source. | Each team asks; each answer comes back with its source. |
| 21.9 | But an assistant answers; people still decide. | An answer informs the decision; it does not carry out the task. |

#### PC4 · Phase 4 (27 s)

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.9 | In Phase Four, the answer becomes a task, and an agent picks it up, working step by step. | Phase 4 · The answer becomes a task, and an agent picks it up. |
| 6.3 | For example, the agent spots abnormal vibration on a machine and raises a work order. | The agent spots abnormal vibration on a machine and raises a work order. |
| 12.0 | Then it pauses. A person approves the critical step, before the work goes any further. | Then it waits: a person approves before the work goes on. |
| 17.3 | Once approved, it schedules the technician and reserves the spare parts. | Approved, it schedules the technician and reserves the spare parts. |
| 21.6 | The same pattern works for supplier risk, quality and inventory. | The same pattern serves supplier risk, quality and inventory agents. |

#### PC5 · Phase 5 (27 s)

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.9 | In Phase Five, agents for each area work side by side, in one operations centre. | Phase 5 · Agents for each area work side by side in one operations centre. |
| 6.5 | Production, maintenance, energy and quality agents each work toward their own goal, and share what they see. | Production, maintenance, energy and quality agents share what they see. |
| 12.8 | Owners, approvals and hand-offs stay visible, and exceptions go to people. | Owners, approvals and hand-offs stay visible; exceptions are escalated. |
| 17.6 | Agents coordinate; people decide. | A person weighs the trade-off and makes the call. |
| 20.7 | The potential outcome: near-zero unplanned downtime, with the systems you already use. | Potential outcome: near-zero unplanned downtime, with the systems you already use. |

#### PC6 · Phase 6 (27 s)

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.9 | Finally, Phase Six. A digital twin mirrors machines, material flow, production and energy. | Phase 6 · A digital twin mirrors machines, material flow, production and energy. |
| 6.7 | You can model a new product, find the bottleneck, or test demand, all before committing. | Model a new product, find the bottleneck, test demand — before committing. |
| 11.6 | It does need good history and validated models; otherwise, it guides discussion. | It needs good history and validated models; otherwise it guides discussion. |
| 16.9 | Seven phases, one journey, and each builds on the one before. | Seven phases, one journey — each builds on the one before. |
| 20.9 | That's the transformation NEBULA enables. Let's explore what it could mean for you. | This is the transformation NEBULA enables, through ECI. |

### 2.4 Which wording plays, across all 66 sector plans (2,244 lines)

| Wording | Lines | Share |
|---|---|---|
| Fullest storytelling wording | 650 | 29 % |
| Shorter storytelling wording | 1,582 | 70.5 % |
| Caption read aloud (final fallback) | 12 | 0.5 % |
| Lines that would overrun their screen | **0** | — |

The 12 fallbacks:

| Phase | Beat | Plans | Spoken instead |
|---|---|---|---|
| Phase 6 | opening | 8 | e.g. "Phase Six. A digital model of how the organisation runs, built on its history." |
| Phase 6 | closing | 2 | "This is the transformation NEBULA enables, through ECI." |
| Phase 2 | example | 1 (hospitality & travel) | the example caption |
| Phase 2 | sources | 1 (hospitality & travel) | the sources caption |

The fullest wordings of every phase together would need about 270 s. Within 180 s, the scheduler chooses the longest
wording that fits each moment and still lets each caption be read.

---

## 3. Timing and synchronisation (§2 of the brief)

### 3.1 The 180-second journey

| Screen | Scene | Seconds | Setting |
|---|---|---|---|
| Laptop | Welcome + Phase 0 | 26 (8 + 18) | `FILM_WELCOME_SECONDS`, `FILM_PHASE0_SECONDS` |
| PC1 | Phase 1 | 19 | `FILM_PHASE1_SECONDS` (new) |
| PC2–PC6 | Phases 2–6 | 27 each | `FILM_DISPLAY_PHASE_SECONDS` (unchanged) |
| **Total** | | **180** | was 170 (35 + 5 × 27) |

- Phase 0 and Phase 1 together grew by 10 s (35 → 45 s), so the narrator has room for both chapters.
- Phases 2–6 keep their 27 s.
- The film engine, captions, multi-screen clocks and scheduler all read these values from `backend/app/core/config.py`.

### 3.2 Narration-led beats

- **Before:** captions had fixed slots, and the voice was fitted into them.
- **Now:** each caption beat, with its pictures, starts when the narrator starts its line (`beat_at` in each scene's
  plan).
- **Never ahead of the pictures:** the narrator cannot explain something before it appears, because the picture
  appears with the line.
- **No faster animations:** animation speeds are untouched. Only the moment each beat starts moves within its phase,
  and every caption stays on screen for at least 3 s.
- **The tunnel is the chapter boundary:**
  - Each scene ends with its exit, clear and tunnel.
  - The narrator finishes before the scene ends. The smallest margin over all 66 plans is 0.25 s; the speech-free
    exit and tunnel come after that.
  - The next screen's first line starts 0.85 s into its scene (0.3 s on the laptop).

| Scene (66 plans) | Narration share of the scene | Smallest gap between last word and scene end |
|---|---|---|
| Welcome + Phase 0 | 76–84 % | 0.61 s |
| Phase 1 | 71–82 % | 0.25 s |
| Phase 2 | 73–81 % | 0.26 s |
| Phase 3 | 70–76 % | 1.78 s |
| Phase 4 | 85–87 % | 0.41 s |
| Phase 5 | 82–85 % | 0.69 s |
| Phase 6 | 86–90 % | 0.26 s |

### 3.3 Measured results

**Playback in the browser** (headless Chrome, kiosk route; Logistics · warehousing; first 76 s, scenes 0–3)

| Check | Result |
|---|---|
| Clips played | 15 |
| Voice of every played clip, read from the recorded files | af_sarah |
| Largest gap between a line's scheduled and actual start | **0.10 s** (limit 0.35 s) |
| Lines overlapping inside a scene | 0 |
| Silence when the scene changes | 2.51 s (laptop → PC1), 1.86 s (PC1 → PC2), 1.85 s (PC2 → PC3) |
| Shortest pause between consecutive lines | 0.43 s |
| Story lines spoken (not captions) | Yes |

**Screen isolation** (headless, six display pages and the laptop open together)

| Screen | Lines it spoke | Expected |
|---|---|---|
| Laptop | `0|0 0|1 0|2 0|3` | scene 0 only |
| PC1 | `1|0` | scene 1 only; nothing from Phase 0 |

**Full-length audio samples:**
- Four stories were rendered exactly as scheduled: 180 s each, every line at its scheduled second, built from the same
  recorded clips the kiosk plays.
- While rendering, a check confirmed that every clip ends inside its own scene.

| File (`docs/round14/audio/`) | Plan |
|---|---|
| `story_manufacturing-machining.ogg` | Manufacturing · precision machining |
| `story_healthcare-hospitals.ogg` | Healthcare · hospitals and clinics |
| `story_logistics-warehousing_Zentrix-Polymers.ogg` | Logistics · warehousing, for a visitor who typed the unlisted name "Zentrix Polymers" |
| `story_agri-agro-processing.ogg` | Agriculture · agro-processing |

**Transcription check:**
- Local Whisper (`small.en`) transcribed each 180 s sample, and the transcript was aligned word by word to the script.
- Per-line detail is in `whisper_*.json`; the totals are in `whisper_summary.json`.

| Sample | Script words heard | Lines heard ≥ 80 % | First word vs schedule (mean / max) |
|---|---|---|---|
| Machining | 97.8 % | 33 / 34 | 0.18 s / 0.87 s |
| Hospitals | 98.0 % | 33 / 34 | 0.16 s / 0.86 s |
| Warehousing | 98.1 % | 33 / 34 | 0.16 s / 0.89 s |
| Agro-processing | 97.5 % | 32 / 34 | 0.16 s / 0.89 s |

The partly heard line in every sample is "Simplify, standardise, digitise, automate, then agentify":
- "agentify" is not a dictionary word;
- the recogniser writes "standardize" with a z.

The "max" column includes the recogniser's own word-timing error. The browser playback figure of 0.10 s is the direct
timing measure.

---

## 4. Visuals (§3 of the brief)

**Unchanged:**
- layouts, graphics, icons, colours, typography and caption text;
- the per-beat choreography, the tunnel and the sector templates;
- the exact caption text of all 66 combinations. `test_captions_are_exactly_as_before_for_all_66_plans` compares
  them against a saved copy of the pre-Round-14 captions.

**Changed (all needed for Phase 0 / Phase 1 to be independent):**
1. **Stage 1 is now two slides.**
   - Before: one 35 s slide.
   - Now: the Welcome + Phase 0 slide, then the tunnel, then the Phase 1 slide.
   - Both slides are drawn by the same stage-1 renderer, so every picture is the one used before.
2. **Each slide's header names only its own phase.**
   - Before, both halves of the old slide said "PHASE 0 + 1 · DEFINE AI GOALS + BUILD THE DIGITAL FOUNDATION".
   - Now the first slide says "PHASE 0 · DEFINE AI GOALS" and the second "PHASE 1 · BUILD THE DIGITAL FOUNDATION".
3. **Beats start with the narrator,** so the second at which each picture appears within its phase has moved (§3.2).

**Screenshots** (`docs/round14/screenshots/`):

| File | What it shows |
|---|---|
| `stage1_before_one_combined_slide.png` | Round 13: one slide for Phase 0 and Phase 1 |
| `stage1_after_phase0_and_phase1_slides.png` | Round 14: end of the Phase 0 slide, the tunnel ("PHASE 1 · BUILD THE DIGITAL FOUNDATION"), and the Phase 1 slide opening on "One record, three versions" |

**Layout audit:**
- **Method:** all 66 combinations, every scene, one frame per second (11,484 frames), through the real renderer.
- **Result:** 92 frames flag text that is crossed or touched, almost all by a document card that is moving at that
  moment.
- **By scene:**
  - Phase 4: 34 flags;
  - Phase 2: 27;
  - Phase 5: 27;
  - Phase 3: 4;
  - **Phase 0 and Phase 1 slides: none.**
- **Compared with Round 12's final audit:** it flagged 261, of the same kinds and in the same scenes.
- **Page errors:** none.

The full result is in `docs/round14/layout_audit_66.json`.

---

## 5. Phase 0 and Phase 1 are independent slides (§4 of the brief)

| Layer | Evidence |
|---|---|
| Plan | `build_master_plan` returns **seven scenes**: `welcome_foundation` (Phase 0, laptop), `phase1_foundation` (Phase 1, PC1), then Phases 2–6. Each has its own captions, narration, beat times and length (`master_template._split_stage_one`). |
| Scheduler | `show_manager.split_film` uses the seven lengths as they are, one per screen. `_end_intro` frees the laptop the moment Phase 0 ends, and the visitor then waits for PC1 or takes it at once. |
| Displays | `/display/phase-k` plays film scene *k* (`showClient.sceneOfStage` is the identity). PC1 plays scene 1, Phase 1, from its first frame. |
| Narration | The laptop speaks only scene 0; PC1 speaks only scene 1 (§3.3). |
| Homepage returns | Six-PC test: "homepage back to identification while CRI is on PC1": **PASS**. While Phase 1 plays on PC1, a second visitor starts Phase 0 on the laptop ("LG starts Phase 0 at once while CRI plays Phase 2"): **PASS**. |
| Refresh | Refreshing PC1 keeps its visitor and continues Phase 1 from where it was (scene 1, t 3.07 → 3.64 s): **PASS**. |
| Kiosk (single screen) | `/kiosk` plays the seven scenes in order on one screen. The playback test covered scenes 0–3; the four audio samples cover all seven. |
| Saved state | A six-scene film saved before Round 14 is still split at the start of Phase 1, so a restart in the middle of an exhibition is safe. |

---

## 6. Cyclic visitor flow and six-PC concurrency (§5 of the brief)

**Headless six-PC browser test** (`docs/round14/sixpc_results.json`): one laptop page, six display pages and the admin
page, with four visitors (CRI Pumps, LG Electronics, Thriveni, and Kanini added by the admin). **22/22 checks passed:**

| Check | Result |
|---|---|
| Six display stations online; PC *k* shows Phase *k* | PASS |
| Timeline 26, 19, 27, 27, 27, 27, 27 = 180 s; seven independent scenes | PASS |
| CRI moves to PC1 after its 26 s Welcome + Phase 0 (measured 26.5 s) | PASS |
| PC1 plays Phase 1 as its own scene; PC2 plays Phase 2 | PASS |
| Homepage returns to identification while CRI is on PC1 | PASS |
| LG starts Phase 0 at once while CRI is on PC2; LG then on PC1 while CRI is on PC3 | PASS |
| A third company starts Phase 0 while two others are on display PCs | PASS |
| The visitor sees no playback controls during Phase 0 | PASS |
| An admin-added company is queued and starts as soon as the laptop is free | PASS |
| All four complete through PC6; the contact form opens on PC6 for the right visitor | PASS |
| Each visitor plays phases 0–6 in order, each for its full length (26, 19, 27 × 5) | PASS |
| Never two stations for one visitor; the laptop is never held after Phase 0 | PASS |
| Most PCs in use at the same time | 4 |
| No page errors; no failed show API calls | PASS |

**Backend concurrency tests** (`test_concurrent_six_pcs.py`, `test_show_manager.py`):
- visitors arrive every 26.5 s;
- every visitor waits only while the next station is occupied, never longer;
- no global lock;
- completing Phase 6 frees only that visitor's station.

---

## 7. Homepage dark maroon palette (§6 of the brief)

Applied to the homepage only (`HomeScreen.tsx`, `HomeSearch.tsx`). Layout, type, spacing, components, navigation and
animation are unchanged. Presentation, admin, employee and display colours are unchanged.

| Role | Hex |
|---|---|
| Page background (near-black maroon) | `#150a0e` |
| Panels and cards (muted wine) | `#2b1219` |
| Primary action (deep burgundy) / hover | `#7c1d2e` / `#962a3d` |
| Main text (warm ivory) | `#f2e8dc` |
| Secondary text on panels (dusty rose) | `#d4b5b9` |
| Secondary text on the page (muted mauve) | `#c4a4aa` |
| Single accent (champagne) | `#d4b98c` |
| Path line gradient | `#5a1322` → `#7c1d2e` → `#d4b98c` |

**Contrast (WCAG):**

| Text | On page `#150a0e` | On panel `#2b1219` |
|---|---|---|
| Ivory `#f2e8dc` | 16.0 : 1 | 14.4 : 1 |
| Dusty rose `#d4b5b9` | 10.3 : 1 | 9.2 : 1 |
| Mauve `#c4a4aa` | 8.5 : 1 | 7.7 : 1 |
| Champagne `#d4b98c` | 10.3 : 1 | 9.2 : 1 |
| Ivory on the button `#7c1d2e` / hover `#962a3d` | 8.4 : 1 / 6.4 : 1 | |

All pass WCAG AA, and all but the hover state pass AAA. No bright red, neon or saturated purple is used, and there
is one accent colour.

**Screenshots:**
- Before (Round 13, palette B): `docs/round14/screenshots/homepage_before_palette_B.png`
- After: `docs/round14/screenshots/homepage_after_dark_maroon.png`

---

## 8. Regression results (§7 of the brief)

| Area | Check | Result |
|---|---|---|
| Backend | Full test suite | **582 passed** |
| Frontend | Type check (`tsc --noEmit`) and production build | Pass |
| Narration | af_sarah only; connected story; matches the visible phase; no overlap; no speed-up; no cut-off; 180 s | Pass (§2–3) |
| Visuals | Captions identical for all 66 combinations; layout audit; no page errors | Pass (§4) |
| Phase 0 / Phase 1 | Independent scenes; homepage returns after Phase 0 | Pass (§5) |
| Visitor flow | 4 overlapping visitors, 6 displays | 22/22 (§6) |
| Routes, localhost and LAN address | `/`, `/controller`, `/display/phase-1`…`/display/phase-6`, `/employee`, `/kiosk`: render, no page errors, API and WebSocket on the page's own host | 20/20 |
| Screen isolation | Six PCs registered; PC1 refresh resumes; no cross-visitor display; laptop and PC1 speak only their own scene | 7/7 |
| URLs | No route changed | Pass |

Result files: `docs/round14/sixpc_results.json`, `routes_results.json`, `narration_playback_results.json`.

---

## 9. Files changed in Round 14

**Backend**
- `app/services/presentation_director/narration.py`: storytelling wordings and the narration-led scheduler.
- `app/services/presentation_director/master_template.py`: seven scenes (stage 1 split), `voice_script`, and beats
  timed by the narration.
- `app/services/film_timeline_service.py`: voice timeline from the story script; never speeds up a clip.
- `app/core/config.py`: `FILM_PHASE0_SECONDS` 18, new `FILM_PHASE1_SECONDS` 19.
- `app/services/show_manager.py`: comments only.
- `scripts/prepare_presentations.py`: pre-records every wording and saves the measured lengths.
- Tests updated; new fixtures under `tests/fixtures/`.

**Frontend**
- `components/film/cinema/levels.ts`, `renderer.ts`, `types.ts`: the two stage-1 slides drawn from one renderer.
- `multiscreen/showClient.ts`, `DisplayScreen.tsx`, `ControllerFilm.tsx`: screen *k* = scene *k*.
- `components/home/HomeScreen.tsx`, `HomeSearch.tsx`: maroon palette.

**Generated**
- `frontend/film-lab/plans/master-sector-*.json`: the 66 plans re-exported with seven scenes.
- `backend/app/content/voice_line_seconds.json`: measured speech lengths.

---

## 10. Headless and physical testing

**Headless (done):**
- Every browser result in this report was produced on one development PC with headless Chrome. It used fake
  microphone and camera inputs, a separate test backend on port 8001 with its own exhibition folder, and Supabase
  sync off.
- The "LAN" route checks used this PC's own network address (192.168.1.7) from the same machine.
- Audio was checked from the play log, the recorded files, offline mixes and Whisper, not through speakers.

**Physical (not done):**
- No test has been run on the real laptop and six display PCs, with their own speakers, over the exhibition network.
- Not yet confirmed on real hardware:
  - audio levels and possible spill between neighbouring PCs;
  - autoplay permission on each display browser;
  - timing over Wi-Fi.

Recommended walk-through: run two visitors back to back across all seven screens, listen at each PC, and confirm that
no phase's audio is heard on the next screen.

---

## 11. Limitations and open items

1. **Company pre-recording is still running.**
   - `prepare_presentations.py` records every wording for every listed company: 1,100 of 4,777 clips at the time of
     writing.
   - Until it finishes, unmeasured company lines are timed by estimate plus 0.3 s, and are recorded the first time
     they play. The 66 sector plans are fully measured.
   - When it finishes, it writes `backend/storage/processed/presentation_story_report.json`.
2. **The full story does not fit 180 s.** It would need about 270 s. 29 % of lines use their fullest wording, 70.5 %
   a shorter story wording, and 12 lines fall back to the caption (§2.4).
3. **The Phase 1 slide opens on its first caption.** "One record, three versions" and its caption appear at the
   slide's start, while the narrator first says "Phase One: build the digital foundation." (about 3 s). For those
   seconds the voice and caption differ, though the picture is already the one being introduced.
4. **Whisper misses "agentify"** (not a dictionary word) and spells "standardize" with a z. The audio itself is
   correct.
5. **Layout audit flags remain** (92 frames, of the kinds Round 12 already reported; §4). None are on the Phase 0 or
   Phase 1 slides.
6. **Overlap on the homepage feature cards, already there before Round 14:** the icons on "DISCOVER ECI" and "EXPLORE
   INDUSTRIES" overlap the start of their labels. This also happens with palette B; it is not caused by the new
   colours and was left unchanged, because the brief excludes layout changes.
7. **English only.** A line containing a non-Latin script is shown without sound rather than read by another voice.
8. **No physical-device testing yet** (§10).
9. **Not committed.** All Round 13 and Round 14 changes are in the working tree only.
