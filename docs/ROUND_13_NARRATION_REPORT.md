# NEBULA ECI — Round 13: cinematic storytelling narration (2026-12-03)

**How this was tested.** Pytest, offline audio renders, and headless Chrome on this development PC, using a scratch
backend (:8001) and a test Vite (:5175). **No physical display PC or speaker was used.** The audio samples below are
the real recordings, placed exactly where the film plays them. Nothing was committed or pushed, and nothing was
deleted or installed.

**Also in this round: the homepage palette, option B.** See section 8.

## 1. The original problem

In Round 12 the narrator, Kokoro af_sarah, read each caption line exactly as written, at the caption's own moment.
Each line was correct on its own, but there was nothing joining one line to the next: no "why", no "next", no sense
of a guide. It sounded like captions being read aloud, not a presenter telling a story.

## 2. What changed, and what did not

**Only the narration changed.** For every caption beat, the narrator now says a **storytelling version of that
beat**:
- the beat's own content, including its sector or company terms;
- linking words that connect it to what came before and what follows;
- the "why it matters" that the presentation already shows on screen.

**Unchanged:**

| Item | How it is verified |
|---|---|
| Captions and their times | Test: all 66 plans' captions, caption sections, windows, payloads, transitions and caption tracks are identical to the plans exported before this round. |
| Visuals, layouts, transitions | No film or presentation file was changed this round. |
| Phase durations | 35 / 27 × 5 = 170 s; on the six PCs 20 + 15 + 27 × 5 (six-PC test). |
| Six-PC routing | Ten routes and the six-PC run: section 6. |

### How the story is told within the fixed times

Each line is placed when its caption appears. When the line before it is still being said, it waits for that line
plus a natural pause (0.35 s); it never lags more than 1.5 s behind its caption. A line never crosses into a part the
visitor sees on another screen: the laptop's Phase 0 ends at 19.7 s, where PC 1 starts Phase 1. And it never runs
past the end of its stage.

Every beat has storytelling wordings from the fullest to the most concise. The scheduler picks the fullest wording
that fits, using **measured** speech lengths of the real recordings. **No line is ever sped up or cut.** Round 12's
"say it faster" fitting (up to 1.35×) is removed, so every line is said at the narrator's own pace. A test checks
this.

Nothing is invented. Each wording is built only from its own caption's words, plus linking words. A test checks that
every sector or company term of every caption appears in the fullest wording, and that the caption itself is always
the last-resort wording.

### The limitation of fixed times, and what would remove it

A 27-second phase holds about 60 spoken words at the narrator's pace, about what the captions already contain. So the
story lives in **connection and rhythm, not in longer passages**:
- your example welcome (about 55 words) would need about 20 s, but the Welcome is 5 s;
- across the 66 industry plans, 91% of lines use the fullest storytelling wording and the rest a shorter one (full
  numbers in section 5).

**If you want longer, fuller storytelling, the smallest audio-only change** is to let a phase's narration run 2–3 s
into the next phase's opening while the picture is in the tunnel transition. Only the audio would change, not the
visuals or the 170 s total. On the six PCs, though, that tail would play on the *next* PC. I have **not** done this,
because it changes when audio plays relative to the screens. Tell me if you want it.

## 3. The narration scripts

The scripts below are generated for every plan from its own captions. Here is the full machining story, with the
caption shown on screen and the line spoken; times are seconds into each stage's caption window.

**Welcome + Phase 0 + Phase 1**

| Caption on screen (unchanged) | Narrator says | Caption → voice |
|---|---|---|
| Welcome. What follows is industry context, not a claim about you. | Welcome to NEBULA ECI. What follows is industry context. | 0.0 → 0.0 s |
| Every organisation starts from what it does best. | Every transformation begins with the business itself, and with what it does best. | 4.7 → 4.7 s |
| Typical work in this sector: procurement & inventory and quality & inspection. | In this sector, the day-to-day work spans procurement & inventory and quality & inspection. | 8.7 → 9.2 s |
| Phase 0: start from the outcomes that matter, not from technology. | That's why Phase Zero starts with the outcomes that matter, not with technology. | 14.6 → 14.6 s |
| From procurement & inventory to quality & inspection, every step creates data. | In Phase One, from procurement & inventory to quality & inspection, every step creates data. | 19.7 → 19.7 s |
| Today it sits in separate systems; Phase 1 joins it up. | But today, that data sits in separate systems. Phase One brings it together. | 25.5 → 25.5 s |
| That one foundation is what the next phases build on. | One trusted foundation, and every phase that follows is built on it. | 29.7 → 30.0 s |

**Phase 2**

| Caption on screen (unchanged) | Narrator says | Caption → voice |
|---|---|---|
| Phase 2 · The challenge: knowledge scattered in documents, emails and systems. | Phase Two turns to knowledge, scattered across documents, emails and systems. | 0.0 → 0.0 s |
| For example: CAD drawings, revision register and CNC setup sheets. | Think of CAD drawings, revision register and CNC setup sheets. | 5.0 → 5.0 s |
| ECI indexes each document and extracts the facts that matter. | ECI reads every one of them, and pulls out the facts that matter. | 9.4 → 9.4 s |
| Documents, machines and processes are connected as one graph. | Then it connects documents, machines and processes into one knowledge graph. | 13.5 → 13.5 s |
| Each answer traces back to its source and respects permissions. | So every answer traces back to its source, and respects who may see it. | 17.5 → 17.8 s |
| This becomes the brain for every assistant and agent. | This becomes the brain for every assistant and agent. | 21.7 → 21.9 s |

**Phase 3**

| Caption on screen (unchanged) | Narrator says | Caption → voice |
|---|---|---|
| Phase 3 · A colleague asks the assistant a question in plain words. | Phase Three puts that knowledge to work. A colleague asks the assistant a question, in plain words. | 0.0 → 0.0 s |
| It searches approved company knowledge and answers with its sources. | It searches approved company knowledge, and answers with its sources shown. | 5.2 → 5.7 s |
| Engineering, quality, procurement and HR each get their own assistant. | And it isn't just one team. Engineering, quality, procurement and HR each get their own assistant. | 10.5 → 10.5 s |
| Each team asks; each answer comes back with its source. | Each team asks its own questions, and every answer comes back with its source. | 16.0 → 16.4 s |
| An answer informs the decision; it does not carry out the task. | But an answer only informs a decision. It doesn't carry out the task. | 20.4 → 20.9 s |

**Phase 4**

| Caption on screen (unchanged) | Narrator says | Caption → voice |
|---|---|---|
| Phase 4 · The answer becomes a task, and an agent picks it up. | That's where Phase Four begins. The answer becomes a task, and an agent picks it up. | 0.0 → 0.0 s |
| The agent spots abnormal vibration on a machine and raises a work order. | For instance, the agent spots abnormal vibration on a machine and raises a work order. | 4.9 → 4.9 s |
| Then it waits: a person approves before the work goes on. | Then it pauses. A person approves, before the work goes any further. | 10.4 → 10.4 s |
| Approved, it schedules the technician and reserves the spare parts. | Once approved, it schedules the technician and reserves the spare parts. | 14.9 → 14.9 s |
| The same pattern serves supplier risk, quality and inventory agents. | And the same pattern serves supplier risk, quality and inventory agents too. | 20.1 → 20.1 s |

**Phase 5**

| Caption on screen (unchanged) | Narrator says | Caption → voice |
|---|---|---|
| Phase 5 · Agents for each area work side by side in one operations centre. | Phase Five brings it all together. Agents for each area work side by side, in one operations centre. | 0.0 → 0.0 s |
| Production, maintenance, energy and quality agents share what they see. | Production, maintenance, energy and quality agents all share what they see. | 5.4 → 6.4 s |
| Owners, approvals and hand-offs stay visible; exceptions are escalated. | Owners, approvals and hand-offs stay visible, and anything outside the rules is escalated. | 10.5 → 10.7 s |
| A person weighs the trade-off and makes the call. | And when there's a trade-off, a person weighs it, and makes the call. | 15.7 → 16.2 s |
| Potential outcome: near-zero unplanned downtime, with the systems you already use. | The potential outcome? Near-zero unplanned downtime, with the systems you already use. | 19.5 → 19.5 s |

**Phase 6**

| Caption on screen (unchanged) | Narrator says | Caption → voice |
|---|---|---|
| Phase 6 · A digital twin mirrors machines, material flow, production and energy. | Finally, Phase Six. A digital twin mirrors machines, material flow, production and energy. | 0.0 → 0.0 s |
| Model a new product, find the bottleneck, test demand — before committing. | You can model a new product, find the bottleneck, or test demand, all before committing. | 5.6 → 5.6 s |
| It needs good history and validated models; otherwise it guides discussion. | Of course, it needs good history and validated models. Without them, it guides the discussion. | 10.9 → 10.9 s |
| Seven phases, one journey — each builds on the one before. | Seven phases, one journey, and each one builds on the one before. | 16.2 → 16.5 s |
| This is the transformation NEBULA enables, through ECI. | And that is the transformation NEBULA enables, through ECI. | 20.5 → 20.5 s |

The same story adapts to each industry and visitor; for example, these lines differ from the machining story:

- **Healthcare · hospitals**
  - Welcome + Phase 0 + Phase 1: “In this sector, the day-to-day work spans appointments & front desk and departmental procedures.”
  - Phase 2: “Think of patient-facing instructions and appointment records.”
  - Phase 3: “And every team gets its own assistant, starting with appointments & front desk.”
  - Phase 5: “The potential outcome? Faster, better decisions, with the systems you already use.”
  - Phase 6: “Finally, Phase Six: a digital model of how the organisation runs, built on its own history.”
- **Logistics · warehousing, visitor “Zentrix Polymers”**
  - Welcome + Phase 0 + Phase 1: “Welcome to NEBULA ECI, Zentrix Polymers.”
  - Welcome + Phase 0 + Phase 1: “You told us you work in Warehousing & logistics parks, so that is where our story begins.”
  - Welcome + Phase 0 + Phase 1: “In this sector, the day-to-day work spans shipment planning and warehousing.”
  - Phase 2: “Think of WMS, gate logs and dock schedules.”
  - Phase 3: “And every team gets its own assistant, starting with shipment planning.”
  - Phase 5: “The potential outcome? Faster, better decisions, with the systems you already use.”
  - Phase 6: “Finally, Phase Six: a digital model of how the organisation runs, built on its own history.”
  - Phase 6: “And that is the transformation NEBULA can enable for Zentrix Polymers, through ECI.”
- **Agriculture · agro-processing**
  - Welcome + Phase 0 + Phase 1: “In this sector, the day-to-day work spans field & crop practice and processing & quality.”
  - Phase 2: “In agro-processing, think of procurement lots and weighbridge slips.”
  - Phase 3: “And every team gets its own assistant, starting with field & crop practice.”
  - Phase 5: “The potential outcome? Faster, better decisions, with the systems you already use.”
  - Phase 6: “Finally, Phase Six: a digital model of how the organisation runs, built on its own history.”

The full scripts for these four presentations, with the exact second each line plays, are in
`docs/round13/audio/scripts.json`.

## 4. Kokoro voice configuration (unchanged from Round 12)

| Setting | Value |
|---|---|
| Engine / model | Kokoro ONNX, local; `storage/models/kokoro/kokoro-v1.0-timed.onnx` (falls back to `kokoro-v1.0.onnx`); `voices-v1.0.bin` |
| Voice | **af_sarah** (`FILM_NARRATION_VOICE`); never replaced, and there is no browser-voice fallback in the film |
| Pace / language | 1.15× (`DEFAULT_SPEED`), the narrator's own pace for every line; `en-us` |
| Pronunciation | Existing overrides (ECI read as "E C I", KnowLab as "No Lab", "&" as "and"); phases spoken as words ("Phase Two") |
| Company names | Said as a presenter would, without legal suffixes or bracketed parts (e.g. "SRIRAM AIR COMPRESSORS (CBE) PVT LTD" is said "Sriram Air Compressors"). Names longer than 48 characters are not spoken. The caption on screen is unchanged. |

## 5. Timing and synchronisation

| Measured on | Result |
|---|---|
| 66 industry plans (2,178 lines) | Fullest storytelling wording 1,990 · shorter wording 188 · caption wording 0 · lines that overrun their time 0 · largest lag behind a caption 1.09 s |
| 378 listed companies | Recording in progress when this report was written (about 2,400 of 3,285 company-specific wordings done). It finishes in the background; any line not yet recorded is recorded when that visitor's presentation is prepared (about 1 s per line). Final numbers: `storage/processed/presentation_story_report.json` |
| Kiosk playback (headless Chrome, logistics) | 14 lines over 64 s; each within **0.02 s** of its scheduled time; the story lines are what is spoken; no line starts before the previous one has finished |
| Six-PC hand-over | The laptop speaks only the Welcome and Phase 0 lines (0–3); PC 1 only Phase 1 (4…), including after a refresh. No narration is duplicated across PCs. |

The rules from Round 12 still apply:
- one line at a time;
- every line stops on a phase change, a pause or leaving the film;
- the music ducks under the voice;
- mute covers both;
- a line that cannot be loaded is shown silently, never in another voice.

## 6. Audio samples (for listening)

The files are in `docs/round13/audio/`. Each is the whole 170 s presentation narration, every line at its scheduled
second, in OGG format.

| File | Presentation |
|---|---|
| `story_manufacturing-machining.ogg` | Manufacturing · precision machining |
| `story_healthcare-hospitals.ogg` | Healthcare · hospitals and clinics |
| `story_logistics-warehousing_Zentrix-Polymers.ogg` | Logistics · warehousing, for a visitor who gave the unlisted name "Zentrix Polymers" |
| `story_agri-agro-processing.ogg` | Agriculture · agro-processing |
| `before_round12_caption_reading_manufacturing-machining.ogg` | The Round 12 caption reading, for comparison |

**Verified from the audio itself, not the settings:**
- In all four samples, every line is af_sarah at 1.15×, with no overlapping lines.
- An on-device speech recogniser (Whisper) transcribed the first 62 s of the machining sample back to the script,
  line by line.
- A Round 12 test still checks that a recorded clip matches a fresh af_sarah rendering (above 0.98 correlation) and
  not another voice.

## 7. Regression results

| Check | Result |
|---|---|
| Backend pytest (whole suite) | **582 passed** |
| New `test_round13_story.py`: captions and screens identical for all 66 plans; one connected line per beat placed on the caption times; the phases connect; every caption term kept; names said naturally; no speed changes | 6/6 |
| Updated `test_round12_narration.py` (af_sarah from the audio, never sped up) | 8/8 |
| Kiosk narration playback | 8/8 |
| Routes (10 × localhost and LAN), PC 1 refresh, voice hand-over | 27/27 |
| Six-PC run (`pipeline6`) | 22/22: phases 0–6 in order at full length, four visitors at once |
| Frontend type check | Pass |

## 8. Homepage palette: option B

**Scope.** The homepage only (`HomeScreen.tsx`, `HomeSearch.tsx`), using only the PDF's colours. The header and footer
bars are shared by every screen and keep their existing colours. No presentation, admin, employee or display colour
changed. Layout, typography, spacing, animation and images are unchanged. The only code added is two optional
properties on shared components (`CineStage bg`, `KineticTitle ink`), whose defaults keep every other screen the same.

| Role | Token / where | Colour (PDF) | Contrast |
|---|---|---|---|
| Page background | `HP.bg` (CineStage) | `#3f1932` (top row) | — |
| Panels, tiles, search results | `HP.panel` | `#592d58` (bottom row); main panel is a gradient `#592d58` → `#3f1932` → `#592d58` | — |
| Main text (headlines, titles, labels) | `HP.ink` | `#c9c1be` (bottom row) | 8.5:1 on plum, 6.1:1 on panel |
| Secondary text on panels | `HP.soft` | `#bdd1cf` (top row) | 6.8:1 on panel |
| Secondary text on the page | `HP.dim` | `#9ca4a6` (bottom row) | 5.9:1 on plum |
| Primary button / hover | unchanged | `#a63826` / `#7a232e` | white 6.5:1 / 10.0:1 |
| Accent words | unchanged | `#c7a699` | 6.7:1 on plum, 4.8:1 on panel |

**Two deliberate substitutions, for readability:**
- Cool grey `#9ca4a6` on the wine panels is 4.26:1, below the 4.5:1 guideline, so panel secondary text uses PDF sage
  `#bdd1cf`.
- Slate `#686779` on plum is 2.72:1, so the motto uses PDF cool grey `#9ca4a6`.

Screenshot: `docs/round13/homepage_palette_B.png`.

## 9. Files changed this round

**Backend:**
- `app/services/presentation_director/narration.py`: new. The story wordings per beat, the scheduler, and measured
  speech lengths.
- `app/services/presentation_director/master_template.py`: each stage gets its `voice_script`; captions are untouched.
- `app/services/film_timeline_service.py`: the narration clips come from the story; the speed fitting is removed.
- `scripts/prepare_presentations.py`: records every wording, rebuilds the plans until their choices settle, and writes
  a report.
- `content/voice_line_seconds.json`: new, measured speech lengths.
- `tests/test_round13_story.py`: new.
- `tests/test_round12_narration.py`: updated.

**Frontend (homepage palette only):**
- `components/home/HomeScreen.tsx`
- `components/home/HomeSearch.tsx`
- `components/cinema-ui/CineKit.tsx`: the two optional properties.

**Docs:** this report, `docs/round13/audio/*`, `docs/round13/homepage_palette_B.png`.

## 10. Limitations

- **Story length is bounded by the fixed times** (section 2). The narration is connected and rhythmic but about as
  long as the captions. Longer passages need the audio-only option described there, or longer phases.
- **The lag rule:** a line may begin up to 1.5 s after its caption, which is how it keeps its connected wording. The
  largest lag measured is 1.09 s.
- **Requires physical testing:**
  - how the voice sounds on the hall's speakers, and its balance with the music;
  - whether visitors hear the story as one guide across the laptop and six PCs;
  - `docs/PHYSICAL_ACCEPTANCE_CHECKLIST.md`.
