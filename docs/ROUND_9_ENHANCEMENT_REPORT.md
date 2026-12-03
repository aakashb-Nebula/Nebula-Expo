# NEBULA ECI — Round 9 enhancement report (2026-12-03)

Status labels: **COMPLETED**, **PARTIALLY COMPLETED**, **NOT COMPLETED**, **BLOCKED**, **REQUIRES PHYSICAL TESTING**.
All tests below ran on one development PC: pytest, and headless Chrome with one browser per simulated screen. **No
physical display PC, phone, camera or microphone was used.** Nothing was committed or pushed. No data, cache or asset
was deleted. Gemini was not changed.

## 1. Executive summary

- The "2x speed" was **not a playback-rate error**. Measured film time ÷ wall time is 1.000 / 1.001 / 1.000 on the
  laptop, PC1 and PC2. The cause was the Phase 0/1 renderer: it was choreographed for an older, longer stage and waited
  for caption cues the current plan no longer has, so about ten entrances fired in a few seconds.
- Phase 0 and Phase 1 are redesigned:
  - one message per existing caption;
  - over real, openly licensed industry footage that was already in the project but switched off for this film;
  - with cinematic text overlays and the sector's own processes.
- The homepage has a prominent company search bar, with suggestions, a verified badge, "Can't find your company?
  Add it" and "Explore by industry".
- Round 8 leftovers are closed:
  - the PC1 heading;
  - About chapter 2;
  - a deterministic, quota-free test suite: **568 passed, 0 failed**;
  - the bundle warning, removed by route splitting;
  - 66/66 Explore Industries combinations, verified in Round 8;
  - the sector audit, documented.
- Timings are unchanged.

## 2. Architecture inspected
See `docs/ROUND_9_AUDIT.md`. It covers the audit table, measurements and plan: film engine, conductor, footage reel,
plan builder, identification (camera OCR/ORB, Deepgram → faster-whisper, directory matching), scheduler, admin, phones.

## 3. Files changed (Round 9)

**Frontend**
- `components/film/cinema/levels.ts`: new `story01` renderer for stage 1; the HUD names the phase on screen; stage-3
  titles were fitted in Round 8. The old `stage1`/`opening`/`level1` are kept but no longer used.
- `components/film/cinema/brand.ts`: footage reel enabled for the master film.
- `components/film/cinema/footage.ts`: mining alias.
- `components/home/HomeSearch.tsx` (new), `components/home/HomeScreen.tsx`, `App.tsx`.
- `components/screens/CameraRecognitionScreen.tsx`: "Add “heard”".
- `components/home/AboutNebulaScreen.tsx`: chapter 2 cards.
- `main.tsx`: lazy routes.

**Backend**
- `app/services/presentation_director/master_template.py`: `phase1_at` in the stage-1 payload.
- `tests/test_company_intelligence_accuracy.py`: scenario C made deterministic and split in two.

**Docs**
- New: `ROUND_9_AUDIT.md`, `ROUND_9_ENHANCEMENT_REPORT.md`, `PHYSICAL_ACCEPTANCE_CHECKLIST.md`.
- Regenerated: `SECTOR_PRESENTATION_AUDIT.md`.

## 4–6. Performance

Measured with `perf_probe.cjs` on the real exhibition path: a visitor is queued, the laptop adopts it, then PC1 and PC2.
The probe compares film time with wall time and records frame intervals, long tasks and heap.

| Screen | Rate (before → after) | Frame p50 / p95 ms, before | After | Long tasks | Heap |
|---|---|---|---|---|---|
| Laptop, Phase 0 | 1.000 → 1.000 | 4.2 / 8.3 | 4.2 / 4.3 | 0 → 0 | 21 → 20 MB |
| PC1, Phase 1 | 1.001 → 1.001 | 8.4 / 16.6 | 8.3 / 12.6 | 0 → 0 | 18 → 14 MB |
| PC2, Phase 2 | 1.000 → 1.000 | 8.3 / 12.6 | 8.3 / 12.6 | 0 → 0 | 19 → 15 MB |

- Headless Chrome is not vsync-capped, so these intervals show cost per frame, not display frame rate. Frame times well
  under 16.7 ms leave headroom for 60 FPS. **60 FPS on the exhibition PCs REQUIRES PHYSICAL TESTING.**
- Root cause of the speed perception: see §1. It was fixed by the renderer, without changing any duration.
- Bundle size:
  - Before: one 932 kB entry chunk.
  - After: per-device lazy routes. The largest chunk is the shared film engine at 523 kB (169 kB gzip), so there is no
    size warning.
  - Display PC: 7 kB of its own code. Phone: 12 kB. Admin: 26 kB.

## 7–8. Phase 0 and Phase 1 — COMPLETED (visual quality on real displays: REQUIRES PHYSICAL TESTING)

| Caption | On screen |
|---|---|
| Welcome | "Welcome to NEBULA ECI." with the source line "Future-skills education and corporate AI transformation", and a card naming the visitor, or the sector "as chosen". |
| p0 | Phase 0 · the company. A sector-level presentation says "an industry-level presentation, not about one company". |
| what | "What the work involves." The sector's own operations appear one by one. |
| o1 | "Outcomes first. Technology second." The five-year question, then NEBULA's seven-phase path (source: "every phase is designed to pay for the next") as a 0–6 rail with Phase 0 lit. |
| chaos | Phase 1 · "How the work flows." Footage cuts per operation, and the process line lights each station in turn. |
| lake | "One record. Many versions." The sector's own systems, each marked with its version. |
| s1 | "One digital foundation." The systems flow into the platform; source line and the Simplify → Agentify order. |

All of it is drawn over the industry's footage: graded, darkened on the text side, labelled "Representative industry
footage · not your site", and credited (CC0 / public domain / CC BY, Wikimedia Commons).

## 9–10. Reusable visual template and coverage — COMPLETED (one shared renderer)

- One renderer and one overlay system serve every sector. The content comes from the plan: sector operations, systems
  and source lines. Footage is chosen by the existing reel from the sector world and from subsector and operation
  wording.
- Coverage: 16 visual worlds with 9–18 shots each, and mining via the new alias.
- **Limitations:**
  - **UNKNOWN / asset gap:** there is no bank- or finance-specific footage. Financial and professional services use
    office and meeting footage.
  - **Library gap:** the "Financial services & wealth management" subsector inherits its parent IT sector's operations.
    No processes were invented.

## 11–13. Identification — COMPLETED (browser-verified; real camera and microphone REQUIRE PHYSICAL TESTING)

- **Search bar on the homepage.**
  - Debounced: 7 typed characters made 1 request.
  - Stale answers are ignored.
  - Matches partial and case-insensitive names, and aliases through the existing directory search.
  - Each suggestion shows a "Verified" or "Unverified record" badge, plus the legal name and website.
  - Keyboard navigation.
  - A pick goes to the existing confirmation screen; nothing is auto-selected.
- **Not found.** The empty state offers "Can't find your company? Add “…”". That leads to sector → subsector → name,
  with the name pre-filled. The name is never saved to the permanent directory (the existing rule).
- **Explore by industry.** Sector → subsector → the industry-level presentation, with no name. It labels itself
  industry-level in Phase 0.
- The homepage reuses its own session, so there are no duplicate visitor sessions.

## 14. Voice — PARTIALLY COMPLETED

Already in place and verified in code:
- Deepgram streaming when the key is set, otherwise local faster-whisper;
- greetings and noise are ignored;
- partial names are offered, never selected;
- stale results are discarded;
- what was heard is shown;
- a clear yes is required;
- an unknown name offers "Continue as “…”" into the industry flow.

New in Round 9: the camera/voice screen's "Add “heard”" leads straight into that flow.

Not done:
- no new voice-activity or noise model;
- accuracy in a noisy hall is unmeasured.

## 15. Camera — PARTIALLY COMPLETED

The Round 8 plain permission messages and the Round 9 add-company path are in. Matching thresholds and accuracy were not
changed or measured. **REQUIRES PHYSICAL TESTING** with real logos.

## 16. Admin and employee — COMPLETED (verify on devices)

- No new changes; the Round 8 features are re-verified.
- The phone has no horizontal overflow at 320, 360 and 390 px.
- The admin "Add next company" passed in the regression.

## 17. Round 8 items

| Item | Status | Evidence |
|---|---|---|
| Explore Industries 66/66 | COMPLETED (Round 8 final run) | 58 distinct decks (8 single-subsector sectors open once), 8 chapters each, 0 issues, 0 clipped |
| Sector audit | COMPLETED (documented) | 38 OK · 27 review · 1 issue. Review: 22 sectors have no NEBULA-site solution areas (services from the library only); 5 use the closest playbook; issue: "Other manufacturing" has no playbook and uses sector-level content. Nothing invented |
| About chapter 2 | COMPLETED | Card content overran by 8 / 11 px; cards 480 → 492 px (bottom at the caption band, 892); checker: no clipping |
| PC1 heading "Phase 0 + 1" | COMPLETED | HUD shows "Phase 0 · Define AI goals" then "Phase 1 · Build the digital foundation" at `phase1_at` (20 s); the new stage-1 eyebrows name each phase |
| Saved presentations | COMPLETED (strategy) | Plans are built at prepare time for each new visitor, so new visitors always get the current content. The 1,334 saved files are records of past visitors and are left unchanged. Only a visitor recovered from before the update replays its saved plan, which still renders (new renderer falls back safely). No regeneration needed |
| Quota-independent tests | COMPLETED | Scenario C split: Gemini answering (fixed response in the parsed format) and Gemini at 429 (deterministic fallback). No network, no skip. Suite 568 passed, 0 failed |
| Build warning | COMPLETED | See §4–6 |

## 18–21. Test results

| Test | How | Result |
|---|---|---|
| Backend suite | pytest, repo root | **568 passed, 0 failed** |
| Type check | `tsc --noEmit` | pass |
| Production build | `vite build` | succeeds, no size warning |
| Identification | `ident9.cjs` (headless) | **12/12** |
| Six-PC concurrency | `pipeline6.cjs` (headless, 7 browsers + admin) | **22/22**: CRI→PC1 after 20.1 s; LG starts Phase 0 while CRI is on PC2; a third company while two run; admin adds Kanini while others present; all four complete via PC6; phases 0–6 played 20,15,27,27,27,27,27 s; no visitor controls; up to 4 PCs at once; no page or API errors |
| Performance | `perf_probe.cjs` | §4–6 |
| Film content | `test_master_template.py` + sector mapping | 174 passed |

## 22. Screenshot evidence (scratchpad of this session)

- `st9/`, `st9b/`: Phase 0/1 contact sheets for healthcare, mining, logistics and financial services.
- `ident9/`: homepage, suggestions, confirmation, add, explore by industry, camera, and the phone at 320/360/390 px.
- `stills_six/`: all six stages for three sectors (Round 8).
- `about_r9b/`: About NEBULA chapters.

## 23. Timing — unchanged

| Value | Before | After |
|---|---|---|
| Welcome / Phase 0 / Phase 1 | 5 / 15 / 15 s | 5 / 15 / 15 s |
| Phases 2–6 | 27 s each | 27 s each |
| Film | 170 s | 170 s |
| Screen parts | laptop 20 · PC1 15 · PC2–6 27 | same |
| Captions | ids, times, min 3 s | unchanged (only the renderer changed) |
| Cut / lead / tail | 1.0 / 0.3·0.85 / 0.8·1.5 s | unchanged |
| Scheduler | tick 0.1, heartbeat 2, offline 7 s | unchanged |

Round 8 discrepancy explained: "20" in the measured sequence is the laptop's part = Welcome 5 + Phase 0 15. The
per-phase table and the per-screen sequence describe the same boundaries.

## 24. Known limitations

- No finance-specific footage (asset gap).
- The finance subsector has no operations of its own (library gap).
- 22 sectors have no NEBULA-site solution areas.
- Phases 2–6 still use the code-drawn visuals. Only Welcome and Phases 0/1 use footage this round; extending footage
  to Phases 2–6 is possible with the same reel.
- Voice and camera accuracy are unmeasured.
- Frame rate on the real PCs is unmeasured.

## 25. Physical tests pending
All of `docs/PHYSICAL_ACCEPTANCE_CHECKLIST.md` (15 items). None performed.
