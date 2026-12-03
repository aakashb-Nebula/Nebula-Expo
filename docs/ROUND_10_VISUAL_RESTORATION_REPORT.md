# NEBULA ECI — Round 10: original presentation restored, industry motion graphics (2026-12-03)

All tests ran on one development PC: pytest and headless Chrome. **No physical display PC, phone, camera or microphone
was used.** Nothing was committed or pushed. No asset, footage file, credit, cache or data was deleted.

## 1. Original UI: what it was, and how it was recovered

- **Source of truth.** The original Welcome / Phase 0 / Phase 1 renderer, `stage1` = `opening` + gateway + `level1`
  in `frontend/src/components/film/cinema/levels.ts`, was never overwritten. Round 9 added a separate renderer
  (`story01`) and re-pointed `welcome_foundation` to it. Git has no commit of these rounds (last commit 6001793), so
  the restoration uses the code itself, not a re-creation.
- **Before images are real.** They are Round 8 renders of the original design, made before Round 9:
  - `docs/round10/before_original_round8_healthcare_six_stages.jpg`
  - `docs/round10/before_original_round8_finance_phase1.jpg`
- **Restoration proof.** The restored film was rendered at the same instants as the Round 8 originals and compared
  pixel by pixel. Differing pixels per stage: 0.16 / 0.14 / 0.79 / 0.08 / 0.09 / 0.11 %. The only differences are the
  corrected phase label in the bottom bar and the Round 8 stage-3 title fit. Restored image:
  `docs/round10/after_restored_healthcare_six_stages.jpg`.

## 2. Round 9 footage removed from the presentation path

| Round 9 change | Round 10 |
|---|---|
| `story01` renderer (footage, darkened text side, "Representative industry footage · not your site", credits, footage-based shot choice) | Removed from `levels.ts`; `welcome_foundation` maps to the original `stage1` again |
| `brand.ts`: footage reel created for the master film | Reverted: `plan.template === 'master' ? null : …`, so the presentation never loads footage |
| `footage.ts`: mining alias | Kept (harmless; only the older company films use the reel) |
| `public/footage/*`, `CREDITS.md`, `footage.json` | Kept, untouched |
| HUD names the phase on screen ("Phase 1 · Build the digital foundation" on PC1); `phase1_at` in the plan | Kept: a Round 8 correction, no layout change |

**Evidence.** Across all 66 plans (1,980 rendered frames) there were **0 requests to `/footage/`**
(`scratchpad/render66.cjs`).

## 3. Files changed (Round 10)

**Frontend**
- `src/components/film/cinema/levels.ts`:
  - restored mapping, `story01` removed;
  - choreography re-keyed to the plan's captions (§6);
  - industry glyphs in six places.
- `src/components/film/cinema/brand.ts`: no footage for the master film.
- `src/components/film/cinema/industryKit.ts` (new): the industry visual configuration.
- `src/components/film/cinema/core.ts`: 34 new line glyphs in the existing `icon()` set, same grid and stroke.

**Backend**
- `app/services/presentation_director/master_template.py`: `_graph_nodes`. The Phase 2 knowledge graph shows the
  sector's own systems and operations instead of fixed placeholders.

**Docs**
- `docs/ROUND_10_VISUAL_RESTORATION_REPORT.md`
- `docs/round10/*.jpg`
- `docs/round10/INDUSTRY_ICON_AUDIT.md`

## 4. Reusable template architecture

Each layer is separate; one renderer reads all of them:

| Layer | Where | Changes per industry? |
|---|---|---|
| Presentation layout, typography, colours, transitions | `levels.ts` (stage renderers), `core.ts` | No (one design) |
| Industry configuration: visual family, symbol, what it shows | `industryKit.ts` `FAMILY_KIT` (20 families), `dioramas.ts` `familyOf` + `LABELS` | Yes |
| Subsector refinement | `familyOf(world, sector + subsector wording)`; plan content per subsector (library operations, playbook records) | Yes, where data exists |
| Visual asset definitions | `core.ts` `icon()` glyph set (34 base + 34 industry), `dioramas.ts` scenes | Shared |
| Name → object mapping | `industryKit.ts` `ICON_RULES` (ordered word rules) + `industryIcon()` | Data-driven |
| Caption / narration timing | `master_template.py` caption track (unchanged); renderers key to beats | No change |
| Phase composition | One renderer per phase, shared by every sector | No |

Changing the industry changes the family, and with it the glyphs, diorama and lexicon content. Changing the subsector
changes the plan's operations, systems and records, and with them the glyphs. Nothing is hard-coded per sector.

## 5. Industry and subsector coverage

- **Icon audit:** `scratchpad/icon_audit.cjs`, table in `docs/round10/INDUSTRY_ICON_AUDIT.md`. Every name each
  combination shows was checked: welcome process line, Phase 1 systems, Phase 2 graph, Phase 3 teams, Phase 5 agents.
  - **1,570 names over 66 combinations.**
  - 1,272 matched by their own words.
  - 298 use their industry's symbol.
  - **0 cross-industry mismatches.** The audit fixed four wrong rules: "admission" gave a hospital bed in education,
    "lab" a heart trace in agriculture, "contractor" a tractor, and "machine" a lathe in mining and energy.
- **Families in use:** machining, textile, foundry, fluid, electrical, energy, construction, agency, office, finance,
  professional, healthcare, education, hospitality, logistics, trading, retail, agri, recycling, mining.
- **Render check:** 66 plans × 6 stages × 5 instants = 1,980 frames; 0 blank, 0 page errors.

## 6. Phase by phase

| Phase | Original design (kept) | Round 10 |
|---|---|---|
| Welcome | NEBULA × ECI, company / sector card, sector diorama with work labels | Process line glyphs from the kit (e.g. calendar, record, invoice, pill for a hospital) |
| Phase 0 | Horizon road, five-year question, NOT / BUT, outcome milestones | Each idea on its own caption: question and NOT / BUT on "what"; the five outcomes rise on "o1" and stay lit, no hopping focus |
| Phase 1 | System windows with one record in three versions → layered platform → five-step ladder | Window glyph per system (TMS = truck, GPS = pin, Clinical records = record, MES = conveyor …); merge on "lake", agreed record 2.2 s later; ladder stations light in turn on "s1" under "Standardise first, then agentify" |
| Phase 2 | Knowledge graph with documents, fields, ECI hub | Edge nodes are the sector's own systems and operations, each with its glyph (TMS, Warehouse records, Shipment planning …) |
| Phase 3 | One assistant per team | Each team card carries its team's glyph (route, pallet, truck, people …) instead of one "people" icon for all |
| Phase 4 | Agent route with step stations | A pending step shows the glyph of the system it uses |
| Phase 5 | Operations centre network | Each agent node shows its area's glyph instead of one gear for all |
| Phase 6 | Digital twin / simulation, recap | Unchanged |

## 7. Choreography (the earlier "too fast" problem)

The original `level1` waited for caption cues that the 35 s plan no longer carries (`p0q`, `o2`–`o5`, `p0obj`, `std`,
`s2`–`s5`). Its fallbacks stacked about ten entrances into a few seconds and cut the ladder short. With three flags in
`level1` (`paced`, `oneOut`, `compact`), each element now keys to a caption that exists. The old per-beat behaviour
returns automatically for any plan that does have those cues.

Stage times, healthcare plan:

| Element | Before (fallback) | After |
|---|---|---|
| Question / NOT / BUT | 6.5 / 7.2 / 8.0 s | 8.8 / 11.0 / 12.1 s (on "what") |
| Outcomes 1–5 | o1 at 14.7 s, o2–o5 interpolated 8.9–18 s (out of order) | 15.0–16.8 s in order, then all lit (on "o1") |
| Records merge / agreed record | same instant | 25.4 s / 27.6 s ("lake") |
| Ladder | 32.5, 33.7, 34.9 s, steps 4–5 never shown | stations 30.4 → 33.6 s, all five shown ("s1") |

Overall visual-activity rate, frame differences (`scratchpad/activity.cjs`): healthcare 3.7 → 3.7 events per 10 s,
manufacturing 3.4 → 3.1. The improvement is ordering and holding, not less motion.

## 8. Timing — unchanged

| Stage | Before | After |
|---|---:|---:|
| Welcome | 5 s | 5 s |
| Phase 0 | 15 s | 15 s |
| Phase 1 | 15 s | 15 s |
| Phases 2–6 | 27 s each | 27 s each |
| Total | 170 s | 170 s |

Caption ids and times, transitions (1.0 s cut), leads and tails, playback rate and scheduler timings: unchanged. Only
renderer timing inside the existing caption windows moved.

## 9. Performance (`scratchpad/perf_probe.cjs`, real exhibition path)

| Screen | Rate | Frame p50 / p95 ms (original → Round 10) | Long tasks |
|---|---|---|---|
| Laptop, Phase 0 | 1.000 | 4.2 / 8.3 → 4.2 / 8.4 | 0 → 1 (backend tests were running at the same time) |
| PC1, Phase 1 | 1.000 | 8.4 / 16.6 → 8.4 / 16.6 | 0 → 0 |
| PC2, Phase 2 | 1.000 | 8.3 / 12.6 → 8.4 / 12.6 | 0 → 0 |

No regression. 60 FPS on the exhibition PCs **REQUIRES PHYSICAL TESTING**.

## 10. Tests

| Test | How | Result |
|---|---|---|
| Backend suite | pytest (repo root) | **568 passed, 0 failed** |
| Type check | `tsc --noEmit` | pass |
| Production build | `vite build` | succeeds, no size warning |
| Six-PC concurrency | `pipeline6.cjs` (headless, 7 browsers + admin) | **22/22**: phases 20,15,27,27,27,27,27 s; no visitor controls; admin add; 4 completions; no page or API errors |
| All 66 combinations, render | `render66.cjs` | 1,980 frames, 0 blank, 0 errors, 0 footage requests |
| All 66 combinations, industry icons | `icon_audit.cjs` | 1,570 names, 0 cross-industry mismatches |
| Original restored | pixel comparison with Round 8 renders | 0.08–0.79 % pixels differ (label and title-fit fixes only) |
| Playback / frames | `perf_probe.cjs` | rate 1.000, no regression |

## 11. Remaining visual gaps

- Glyphs are small line icons in the original style. No new large vector illustrations were drawn per industry; the
  diorama scenes (code-drawn 3D) remain the Welcome's industry illustration.
- 298 names (19 %) have no matching word and show their industry's symbol.
- The finance subsector inherits its parent IT sector's operations (library gap), so it shows code and release glyphs
  next to bank and scale. Not invented around.
- Phase 6 (digital twin) has no new glyph layer.
- The "ui-ux-pro-max" skill was not installed. The original design system already defines type, colour and motion,
  and the task was restoration.

## 12. Requires physical testing

Readability of the glyphs at visitor distance on the real displays, frame rate on the display PCs, and everything in
`docs/PHYSICAL_ACCEPTANCE_CHECKLIST.md`.
