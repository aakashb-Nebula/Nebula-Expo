# NEBULA ECI — Round 15: Narration Storytelling, Audio Synchronisation & Sector-by-Sector Validation

**Scope:** the narration (story, timing and synchronisation with the slides), the removal of the slab wipe after the
company confirmation, the speech-recognition permission handling, and the sector-by-sector validation.
**Not changed:** presentation visuals, CGI scenes, layouts, captions, colours, animations, the 180-second duration,
Phase 0 / Phase 1 as independent screens, the Kokoro `af_sarah` voice, routes, the visitor flow, admin functions and
data structures.
**Status:** implemented and verified with automated tests and real-time headless browser playback on one development
PC. No physical speakers, external PCs or exhibition hardware were used (§11). Nothing has been committed or pushed.

## Summary

| Requirement | Result |
|---|---|
| Continuous, personal storytelling (Welcome to Phase 6) | Done. One guided journey in the existing reusable templates: a personal welcome by company name, each phase picking up from the last, and a close that hands over to the contact form. No caption is read aloud in any of the 66 plans (12 were in Round 14). |
| Narration follows the slides | Every line is timed by the narrator's measured speech, and each beat (caption and pictures) starts when its line starts. In 66 isolated real-time runs, **all 2,178 lines played**: every line started within 0.35 s of its slide (mean 0.018 s, 95 % within 0.044 s), with the caption of its own beat on screen at start and end. Every sector or company term spoken was visible on screen at the time (the close's "Let's stay connected" introduces the contact form that follows it). |
| No overlap, no stale audio | 0 overlapping or cut-off lines, 0 clips from another session, 0 audio after the film ended, and no line played twice. |
| 180 s, af_sarah, no speed-up | Unchanged: 26 + 19 + 27 × 5 = 180 s; Kokoro `af_sarah`, pace 1.15 for every line. |
| YES goes straight on (no left-to-right wipe) | Done: 0 wipes after YES in 20 runs through the confirmation screen. Other transitions are unchanged. |
| `not-allowed` speech-recognition error | Cause found (an insecure LAN page, or a denied microphone that was then retried). The microphone is no longer requested where it would be refused; the reason is shown; typing and the buttons stay available. Tested: denied, prompt dismissed, insecure LAN page. |
| 66 isolated sector tests | Run in sequence, each in a fresh browser and a fresh visitor session, and each played in full in real time. Final result: **62 of 66 pass every check**. In the other 4, the story played completely and in sync, but the company welcome was the shared welcome without the name, because this PC could not record that never-seen company's welcome in time (§7.3, §10). |
| Regression | 594 backend tests pass. Frontend type check and production build pass. Six-PC 180 s journey 22/22. Localhost routes and screen isolation 17/17. Visitor isolation 5/5. |
| Not done | No physical speakers or exhibition PCs were used. The company pre-recording is reported and not started (§2.4). The LAN-address route checks were not repeated (§8.4). |


---

## 1. What was found (root causes)

| # | Problem reported | Root cause found | Fixed in |
|---|---|---|---|
| 1 | Narration sounds like separate captions being read | Each line was written as a stand-alone sentence. To fit 180 s, the scheduler shortened the longest line first, so many lines dropped to near-caption wordings. 12 lines in the 66 plans fell back to the caption itself. | §3 |
| 2 | Narration and slides out of step in many presentations | **(a)** A visitor's own lines (their name, their business) were timed by an *estimate*. About 10 % of estimates are short by up to 1.5 s, so the line was still playing when the next caption and picture arrived, and the next line then started late. **(b)** Phase 1 opened on its first picture while the narrator first said "Phase One: build the digital foundation" (about 3 s of mismatch). **(c)** A company's verified data in a script the English narrator cannot read (found in the run: Sun Alloys' line of work is recorded in Japanese) was given a 99-second length, which pushed all later Phase 0 lines out of the scene. They never played, and the Phase 1 slide that shares its drawing timeline was thrown off. | §4 |
| 3 | (found during testing) Slow preparation could fall back to another presentation | Recording a visitor's lines inside the prepare request blocked the server's event loop. On a busy machine it exceeded the visitor app's 20 s request timeout, and the app then fell back to the old generic film (seen once: Rezilianz LLC). | §4.3 |
| 4 | Left-to-right transition after YES | The section "slab wipe" (`SlabWipe`, three diagonal slabs sweeping left to right) played on every move into the preparation screen and the presentation. | §5 |
| 5 | `useSpeechRecognition.ts:74 Speech recognition error: not-allowed` | The app's own microphone path needs `navigator.mediaDevices`, which browsers provide only on secure pages (https or localhost). On a LAN address over plain http (for example `http://192.168.x.x:5173`) the app fell back to the browser's speech recogniser, which the browser refuses with `not-allowed`. After a denial, the app also retried the browser recogniser, which was refused a second time. The confirmation and camera screens never showed the reason. | §6 |

---

## 2. Narration architecture and audio audit (brief §2, §8)

### 2.1 Architecture (kept)

| Layer | What it does | Where |
|---|---|---|
| Sector templates | One plan per sector and sub-sector (66). Each holds seven scenes with their caption beats, built from the sector library. Only the company's identity and verified facts change per visitor. | `presentation_director/master_template.py`, `sector_library` |
| Narration templates | One rule per caption beat (33 beat types). Each rule gives two to five spoken wordings of that beat, filled from the caption, the slide's drawn text and the visitor's name or verified facts. | `presentation_director/narration.py` (`RULES`) |
| Scheduler | Chooses one wording per beat so the scene fits its fixed time; each beat starts when its line starts. | `narration.lead_schedule` |
| Voice | Kokoro ONNX `af_sarah`, pace 1.15; one clip per line, cached by its exact text, voice and pace. | `film_timeline_service.voice_clip`, `kokoro_tts_service` |
| Playback | One clip at a time per screen, started by the film's own clock. | `ECIShowreelEngine.tsx`, `soundEngine.ts` |

The architecture is unchanged. Round 15 rewrote the wordings inside the existing rules and added the measuring step
(§4).

### 2.2 Reusable and company-specific narration

Across the 66 real-time test runs (2,178 lines played):
- the presentations used **242 distinct lines**;
- **122 lines were shared** by two or more presentations;
- shared lines account for **94.5 %** of everything spoken.

| Segment | Reusable or company-specific | Recorded |
|---|---|---|
| Phase 1 to Phase 6, except the close | Reusable by sector / sub-sector (the same for every visitor of that sector) | In advance, once (sector plans) |
| Welcome | Company-specific when a name is known (the name is said); otherwise a sector-level welcome | The name lines: at identification (warm-up) or preparation; the shared fallback: in advance |
| Phase 0, first line | Company-specific for a listed company ("Sun Alloys works in …"); sector-level ("You told us you work in …") for a typed name | Same as the welcome |
| Phase 0, second line | Company-specific only when the company's verified facts list its business ("Its business spans …") | Same as the welcome |
| Close (Phase 6) | Company-specific when a name is known | Same as the welcome |

### 2.3 Cache and pre-recording audit

| Question | Finding |
|---|---|
| Does identical narration share one audio file? | Yes. The cache key is the exact text, voice and pace, so each distinct line is recorded once and served to every presentation that says it. |
| Does cached audio match the exact narration text? | Yes. In all 66 runs every played file was checked against its own metadata: 0 files differed from their line's text, and 0 were in a voice other than af_sarah. |
| Can another company's audio be played? | No. A company's name is part of its lines' text, so its clips have their own keys. The film also refuses any clip that is not this visitor's session (§4.4). The tests found 0 clips from another session. |
| Missing clips | A line that cannot be recorded in time is replaced by the shared, pre-recorded wording of the same moment (§4.3). A line the narrator cannot read (another script) is silent and keeps its caption. Nothing waits for a missing clip. |
| Pre-recorded and on-demand clips sound the same? | Yes: the same engine, voice (`af_sarah`), pace (1.15) and pronunciation rules. |
| Duplicate generation | **Two inefficiencies found and fixed.** (1) The pre-recording script recorded *every alternative wording* of every listed company's plan: about 4,800 clips in Round 14, most never played. It now records only the lines each company plan says. (2) During a visit, preparation, the warm-up and the film's narration could record the same line at the same time (three times the work). Each line is now recorded once, and the others wait for it. |
| Was the Round 14 pre-recording job finished? | No. It was stopped at about 1,800 of 4,777 clips, because Round 15 changed the wordings. Nothing it recorded was deleted (the clips stay in the cache). |

### 2.4 What needs regenerating, and why (not started)

| What | Why | Size (dry run, `prepare_presentations.py --count`) | Status |
|---|---|---|---|
| The 66 sector plans' story wordings | The story wordings changed in Round 15 | 494 distinct wordings; with a visitor name, 236 more name-independent wordings (for example "You told us you work in …") | **Done.** All are recorded and measured; 0 left. |
| Listed companies' own lines (welcome, Phase 0 line of work, business, close) | With the new wordings, these lines have not been recorded yet. Until they are, a listed company's first visit records them during identification. On this PC that took 12–22 s per line while a film was playing, so the shared welcome may be used instead of the personal one (§7.3). | **About 671 lines for 383 listed companies** (Round 14's approach would have recorded about 4,800). Estimated 15–30 minutes on an idle PC. | **Not started** (the brief asks to report first). To run it: `backend/.venv/Scripts/python.exe backend/scripts/prepare_presentations.py` on the exhibition laptop, with no visitor session running. |

Nothing has been deleted from the audio cache (`backend/storage/processed/tts_cache`, about 18,000 files).



---

## 3. Storytelling changes (brief §3)

### 3.1 One guided journey

The narration is rewritten in the existing reusable templates (`backend/app/services/presentation_director/narration.py`,
one rule per caption beat). It is told as one journey by one narrator. Each phase picks up where the previous one
ended, and every line describes the picture on screen at that moment.

| Part | What the narrator does now (example: a typed visitor "Zentrix Polymers", precision machining) |
|---|---|
| Welcome | Greets the visitor by company name: "Welcome! It's wonderful to have the team from Zentrix Polymers with us today. Let's take a closer look at your organisation, and explore how technology can help your business move forward." This is the full wording. When time is short the welcome keeps the name and the invitation, and it is the last line of its scene to be shortened. A visitor who gave no name hears "Welcome! It's wonderful to have you with us today…", followed by the existing "industry context, not a claim about you" note. |
| Phase 0 | Opens the journey from the company's own context, using only what the screen shows: the line of work from the caption ("You told us you work in…" / "Sun Alloys works in…" / "Its business spans…"), then the question drawn across the slide ("What should this business become in five years? Not an AI-powered company, but measurable outcomes."), then the example outcomes that rise along the road. |
| Phase 1 | Opens on its own picture: "Phase One builds the digital foundation. … one customer, three addresses." These are the words drawn on the slide. It continues with the platform named on screen, then the five steps on the ladder. |
| Phase 2 | Starts from the industry's challenge: "a familiar challenge: knowledge trapped in documents, emails and systems". It then names the sector's own documents, the fields ECI extracts, the graph and traceability, and ends: "the brain for every assistant and agent that follows". |
| Phase 3 | "Phase Three puts that brain to work for people…": the colleague's question, sourced answers, each team's own assistant (named teams), and "putting answers to work is the next step". |
| Phase 4 | "That's Phase Four: from answers to action…": the sector's agent example, the approval gate, completion, then "the same pattern serves … agents, each with a named approver". |
| Phase 5 | "Phase Five shows how this works in practice…": the agents with their goals, visible owners and exceptions, the trade-off left to people, and the potential outcome ("a possibility, not a promise"). |
| Phase 6 | "Finally, Phase Six…": the digital twin or model, the sector's what-if example, the condition (good history and validated models), the seven-phase recap, then the close. It ends "…through ECI. Let's stay connected." and the "Let's Stay Connected" contact form follows on the same screen. |

The brief's suggested arc (challenges → transformation → capabilities → implementation → outcome) is mapped onto
what each phase's slides actually show, because the narration must follow the slides:
- **Phase 2** opens on the challenge;
- **Phase 3** is the first transformation (assistants);
- **Phase 4** shows the capability (agents);
- **Phase 5** shows it working in practice;
- **Phase 6** gives the outcome and leads into the contact form.

No service, capability, figure or company fact was added. Every term in a story line comes from the caption, the
slide's own drawn text, or the verified sector template. The existing test
`test_every_wording_keeps_its_captions_own_terms_and_ends_with_the_caption` still holds for all 66 plans.

### 3.2 Fitting 180 seconds without reading captions

The narrator speaks at the unchanged pace (Kokoro `af_sarah`, 1.15, never sped up). Each beat has two to five story
wordings of the same idea: fuller ones, and shorter ones that drop a clause but never the subject.
- **Before:** the scheduler shortened the longest line first, which left some lines almost bare and others in full.
- **Now:** for each scene it tries every combination of wordings (a few hundred at most, about 0.1 s per plan) and
  keeps the one that tells the most story within the scene.
  - The welcome, the close and the lines that name what the picture shows are weighted to keep their fuller wording.
  - Each caption still stays on screen at least 3 s and at the owner's reading limit (16, at most 17, characters per
    second).
  - Reading the caption aloud remains only as a last resort. It is used **0 times** in the 66 plans, with or without a
    visitor name.

| 66 sector plans (2,178 lines) | Round 14 | Round 15 (sector plans) | Round 15 (with a visitor name) |
|---|---|---|---|
| Fullest story wording | 650 | 490 | 452 |
| Shorter story wording | 1,582 | 1,688 | 1,726 |
| Caption read aloud | 12 | **0** | **0** |
| Lines longer than their time | 0 | **0** | **0** |
| Share of each scene with narration | 70–90 % | 73–86 % | 71–86 % |
| Smallest gap between last word and scene end | 0.25 s | 0.25 s | 0.25 s |

"Fullest" counts fell because the fullest wordings are now longer, more told versions. The shorter wordings are
complete story sentences, not the caption.

### 3.3 Example: the full script as played (Manufacturing · precision machining, visitor "Zentrix Polymers")

"At" is the second within that screen's scene. All 66 plans, with and without a visitor name, are in
`docs/round15/narration_scripts_66.json`.

**Laptop · Welcome + Phase 0 (26 s)**

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.3 | Welcome! It's wonderful to have the team from Zentrix Polymers with us today. Let's explore how technology can help your business move forward. | Welcome, Zentrix Polymers. Here is how ECI could work for you. |
| 9.2 | Phase Zero begins where you work: Precision engineering, machining & components. | You told us you work in Precision engineering, machining & components. |
| 14.4 | So, what should this business become in five years? Not an AI-powered company, but measurable outcomes. | Typical work in this sector: procurement & inventory and quality & inspection. |
| 20.7 | Picture the outcomes that matter. Outcomes first; technology second. | Phase 0: start from the outcomes that matter, not from technology. |

**PC1 · Phase 1 (19 s)**

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.8 | Phase One builds the digital foundation. Today, every step's data sits in separate systems: one customer, three addresses. | From procurement & inventory to quality & inspection, every step creates data. |
| 8.8 | So Phase One joins it all up, in one industrial data lake. | Today it sits in separate systems; Phase 1 joins it up. |
| 12.8 | One step at a time: simplify, standardise, digitise, automate, then agentify. | That one foundation is what the next phases build on. |

**PC2 · Phase 2 (27 s)**

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.8 | Phase Two starts with a familiar challenge: knowledge trapped in documents, emails and systems. | Phase 2 · The challenge: knowledge scattered in documents, emails and systems. |
| 6.6 | Think of CAD drawings, revision register and CNC setup sheets. | For example: CAD drawings, revision register and CNC setup sheets. |
| 10.8 | ECI reads each one, and pulls out the key facts. | ECI indexes each document and extracts the facts that matter. |
| 14.6 | It links documents, machines and processes into one graph. | Documents, machines and processes are connected as one graph. |
| 18.5 | Every answer points back to its source, and respects permissions. | Each answer traces back to its source and respects permissions. |
| 22.4 | This becomes the brain for every assistant and agent that follows. | This becomes the brain for every assistant and agent. |

**PC3 · Phase 3 (27 s)**

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.8 | In Phase Three, a colleague asks the assistant, in plain words. | Phase 3 · A colleague asks the assistant a question in plain words. |
| 5.1 | It searches approved company knowledge, and answers with its sources. | It searches approved company knowledge and answers with its sources. |
| 9.4 | And it isn't just one assistant. Engineering, quality, procurement and HR each get their own, with their own knowledge. | Engineering, quality, procurement and HR each get their own assistant. |
| 16.3 | Each team asks, and every answer shows its source. | Each team asks; each answer comes back with its source. |
| 19.8 | But an assistant only answers; it doesn't act. People still decide, and putting answers to work is the next step. | An answer informs the decision; it does not carry out the task. |

**PC4 · Phase 4 (27 s)**

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.8 | In Phase Four, an agent picks up the task, step by step. | Phase 4 · The answer becomes a task, and an agent picks it up. |
| 4.8 | For example, the agent spots abnormal vibration on a machine and raises a work order, using only approved systems. | The agent spots abnormal vibration on a machine and raises a work order. |
| 12.2 | Then it stops at the critical step, and waits for a person to approve it. | Then it waits: a person approves before the work goes on. |
| 16.4 | Once approved, it schedules the technician and reserves the spare parts. | Approved, it schedules the technician and reserves the spare parts. |
| 20.6 | The same pattern serves supplier risk, quality and inventory agents, each with a named approver. | The same pattern serves supplier risk, quality and inventory agents. |

**PC5 · Phase 5 (27 s)**

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.8 | In Phase Five, the agents work side by side, in one operations centre. | Phase 5 · Agents for each area work side by side in one operations centre. |
| 5.8 | Production, maintenance, energy and quality agents each have a goal, and share what they see. | Production, maintenance, energy and quality agents share what they see. |
| 11.3 | Owners, approvals and hand-offs stay visible; exceptions go to people. | Owners, approvals and hand-offs stay visible; exceptions are escalated. |
| 16.1 | When goals conflict, a person makes the call. | A person weighs the trade-off and makes the call. |
| 19.2 | The potential outcome: near-zero unplanned downtime, with the systems you already use. A possibility, not a promise. | Potential outcome: near-zero unplanned downtime, with the systems you already use. |

**PC6 · Phase 6 (27 s)**

| At (s) | Spoken (af_sarah) | Caption on screen |
|---|---|---|
| 0.8 | Finally, Phase Six: a digital twin of machines, material flow, production and energy. | Phase 6 · A digital twin mirrors machines, material flow, production and energy. |
| 6.3 | You could model a new product, find the bottleneck, or test demand, all before committing. | Model a new product, find the bottleneck, test demand — before committing. |
| 11.3 | It needs good history and validated models, or it only guides discussion. | It needs good history and validated models; otherwise it guides discussion. |
| 16.1 | Seven phases, one journey, each building on the one before. | Seven phases, one journey — each builds on the one before. |
| 20.0 | That's what NEBULA can enable for Zentrix Polymers, through ECI. Let's stay connected. | This is the transformation NEBULA can enable for Zentrix Polymers, through ECI. |


---

## 4. Synchronisation fixes (brief §4, §9)

### 4.1 Every line is timed by the narrator's real speech

Since Round 14, a beat and its pictures begin when the narrator begins that beat's line. The beat times are therefore
only as good as the line lengths behind them.

- **Sector lines** (shared by every visitor) were already recorded and measured. This round, the 66 plans' new story
  wordings were recorded once and measured (Kokoro `af_sarah`, cached by text). No line in the 66 plans is
  unmeasured.
- **A visitor's own lines** (the welcome and close with their name, and, for a listed company, its line of work and
  business) were timed by an estimate. These are now **recorded and measured while the presentation is prepared**
  (`master_template.measure_voice`, called from `film_timeline_service.measure_plan_voice`).
  - Each scene is then re-planned with the real lengths, so no line can still be speaking when the next caption and
    picture arrive.
  - This recording is bounded. See §4.3.
- **Getting the visitor's lines ready early.** While the visitor is still on the confirmation screen (or choosing the
  sector for a new name), the app asks the server to record their lines in the background (`POST
  /api/v1/visitor/voice/warm`).
  - For a listed company, it records only the lines its presentation will say.
  - For a new name, it records the welcome and close wordings, and stops as soon as the presentation is prepared.
  - In the tests, a company whose lines had been recorded this way was prepared in 0.18 s (Rezilianz LLC), against
    25 s before this change.
  - A first version recorded every alternative wording and, on a busy machine, held the voice engine for minutes. In
    one run it starved the film's own narration (§7.3). It was trimmed as described here.
- **Loading the first lines before the film opens.** The preparation screen waits up to 6 s (previously 1.5 s) until
  the welcome and the next line are loaded in the browser. Display PCs load their scene's lines while they wait for
  the visitor, not when the scene begins.

### 4.2 Phase 1 opens on its own line

The separate chapter line ("Phase One: build the digital foundation.") is gone. Phase 1's first line names its own
picture as the slide opens: "Phase One builds the digital foundation. … one customer, three addresses." That ends the
3-second mismatch listed in the Round 14 report.

### 4.3 Robustness found during the sector runs

| Issue (found in pass 1 of the 66 tests) | Fix |
|---|---|
| A company's verified line of work in Japanese (Sun Alloys) was given a 99 s "length". Every later Phase 0 line fell outside the scene and never played, and the Phase 1 slide, which shares Phase 0's drawing timeline, went out of step. | Wordings the narrator cannot read are never offered to the voice, and a name or term in another script is left out of the spoken sentence ("Our journey begins with Sun Alloys itself…"). A beat with nothing readable is silent but keeps its caption time. Re-run: **Pass**, every line on time. (The caption itself still shows the Japanese text; see §10.) |
| Recording inside the prepare request blocked the server's event loop. Under load, one preparation took 158–301 s, other requests (sector list, search) timed out, and one visitor fell back to the old 14-scene film. | Preparation runs on a worker thread, so the server keeps answering everyone else. Recording has a hard 8-second limit, the laptop scene's lines first. A line still recording at the limit finishes in the background and is saved for next time; meanwhile it is timed by its estimate with a wider safety margin (0.5 s, above the 95th-percentile estimate error). The visitor app waits up to 45 s for preparation instead of falling back after 20 s. |
| Two processes writing the measured-length file could overwrite each other's entries. | Measurements are merged with the file on disk and replaced atomically. |
| The voice engine on the test PC ran 3–10 times slower than real time while a film rendered, so a never-seen company's lines could not always be recorded within the limit. | Every visitor-specific beat now also has a **shared wording, recorded in advance**: "Welcome! It's wonderful to have you with us today…", "Phase Zero begins with the business itself…", "This is the transformation NEBULA enables, through ECI. Let's stay connected." If the visitor's own line is not recorded in time, the scene is re-planned with recorded wordings only, so everything the film says is ready and correctly timed. The visitor's own line finishes recording in the background for the next visit. |
| Preparation, the warm-up and the film's narration could record the same line at the same time. | One recording per line; the others wait and then read it from the cache. |
| The first frame of a scene can stall the renderer for a moment (seen as 2 s in headless Chrome), which pushed the film clock past the welcome's first words. | During a scene's first 2 s the film clock advances at most 0.25 s per frame, so picture and voice wait together. Multi-screen displays still follow the shared clock. |

### 4.4 Isolation and duplicate narration (brief §9)

| Requirement | How it holds |
|---|---|
| Each visitor has an independent narration session | Each film's voice keys now carry the session id (`<scene>\|<line>@<session>`). A clip that is not this session's and this scene's is stopped at once. |
| Previous visitor's audio stops; a new visitor inherits nothing | Unmounting a film stops its voice (`soundEngine.stopAll`). The new film's checks refuse any clip of another session. Tested in §8 ("New Visitor" in the middle of a line). |
| Only the assigned display plays its narration | Each display plays only its own scene (unchanged since Round 14). Re-tested in §8. |
| Phase 0 and Phase 1 independent | Unchanged: seven scenes, the laptop plays scene 0 and PC1 plays scene 1. |
| No duplicate narration | One clip at a time per screen; starting a clip ends the previous one. The tests count every clip: no line was played twice. |
| The preparation screen's own spoken line | "Preparing a film for …" (also af_sarah) is cancelled the moment the film starts, so it can never overlap the welcome. |


---

## 5. Company confirmation transition removed (brief §5)

After the visitor confirms the company with YES:
- **Before:** the app played the diagonal "slab wipe" (three coloured slabs sweeping left to right, `SlabWipe` in
  `CineKit.tsx`) on the way to the preparation screen, and again on the way to the presentation.
- **Now:** `App.tsx` skips the wipe for every step that follows YES: the preparation screen, the presentation, and the
  sector choice when the sector is not yet known. The app goes straight on.
- **Unchanged:** the wipe component and every other transition (the iris between other sections, the presentation's
  own phase transitions, the CGI). The "Select another company" button behaves as before.

Test results are in §8. In the 66-combination runs, all 21 visitors confirmed through YES showed 0 wipes.


---

## 6. Speech recognition permission findings (brief §6)

**Why the console showed `useSpeechRecognition.ts:74 Speech recognition error: not-allowed`:**

1. **Insecure page.** Browsers give the microphone only to secure pages: https, or the computer's own address
   (`localhost`). A display or laptop that opens the app at a LAN address over plain http (for example
   `http://192.168.x.x:5173`) is not secure. There, `navigator.mediaDevices` does not exist, so the app's own voice
   engine (local Whisper / online stream) could not start. The app then fell back to the browser's speech recogniser,
   which Chrome refuses with `not-allowed`.
2. **Denied permission.** If the microphone was blocked for the site, the app's engine failed with "denied" and then
   retried the browser recogniser, which was refused again (a repeated request).
3. **No message.** The confirmation and camera screens started listening automatically but never showed why voice was
   unavailable.

**Changes:**

| | Behaviour now |
|---|---|
| Before asking for the microphone | The app checks whether the page is secure and whether the microphone is already blocked (Permissions API). If either is true, it does not ask: no recogniser is started and no `not-allowed` error is raised. |
| Denied or no microphone | Listening stops, and the reason is shown. Nothing is ever treated as a recognised answer. The browser recogniser is not retried after a denial. |
| Messages | Insecure page: "Voice input is off on this connection: the browser allows the microphone only on a secure page (https) or on this computer's own address (localhost). Please type your company name." Blocked: "Microphone access is blocked in this browser. Please type your company name, or hold up a badge to the camera." |
| Where shown | The voice screen, the camera screen's microphone line, and the company confirmation screen. The confirmation screen then reads "Tap Yes to continue or No to choose again". |
| Manual entry | Unchanged: search by typing, the camera badge and the Yes/No buttons all keep working. |

**For the exhibition:** open the visitor app on the laptop at `http://localhost:5173` (a secure page), not at the
laptop's LAN address, so the microphone can be used. Display PCs do not use the microphone. If a LAN address must be
used for voice, it needs https, or a Chrome policy that treats that address as secure.


---

## 7. The 66 isolated presentation tests (brief §7)

### 7.1 Method

- **Combinations:** the 66 sector / sub-sector presentations (every sector, its "whole sector" entry, and each
  sub-sector).
- **Order:** one at a time, in sequence.
- **Isolation:** each run used a new headless Chrome with no profile, a new visitor session and the real kiosk route
  (`/kiosk`). The browser was closed before the next run started.
- **Visitor:**
  - 21 runs used a listed directory company of that sub-sector, found through the homepage search and confirmed with
    YES.
  - 45 runs used a typed company name (for example "Zentrix Polymers"; these are invented test names, presented on
    screen as "not verified"), with the sector and sub-sector chosen on the sector screen.
  - Sectors with a single sub-sector start their presentation straight from the sector card. Their whole-sector
    presentation is identical to that sub-sector's (same captions and narration, checked), so their two runs differ
    only in the visitor.
- **Playback:** each presentation played in full in real time (about 3 minutes), with its narration audible to the
  page.
- **What was recorded:** from inside the page, every 50 ms:
  - when each clip really started (on the film's own clock) and from which point in the clip;
  - the caption on screen at the line's start, middle and end;
  - every piece of text drawn on the film canvas at those moments;
  - the scene in which the line ended;
  - whether the next clip cut it short;
  - renderer frame gaps and audio-output lag.
- **After the film:** every played file was checked against its own recording metadata (text and voice).
- **Result:** recorded per combination before the next one started (`docs/round15/sixty_six/`).

**How each column is decided:**

| Column | Pass when |
|---|---|
| Welcome company greeting | The first line plays on time from its first word and names the visitor's company (for a typed name: the name as typed, said as a presenter would). |
| Phase k narration | Every line of that screen plays, starts within 0.35 s of its beat, from its first word, with its own beat's caption on screen at start and end, ends inside its scene, is not cut short, and every sector or company term it names (documents, fields, teams, outcomes, platform, …) is visible on the slide while it is said. No line is the caption read aloud. |
| Slide and audio synchronisation | All lines meet the timing and caption conditions above. |
| Industry-specific storytelling | No caption read aloud, at least 6 lines name the sector's own content, and all of it is on screen. |
| Audio overlap | No line cut short by another, no clip of another session, nothing audible after the film. |
| Missing or incorrect narration | Every scheduled line played, and every file is af_sarah and matches its line's text. |

### 7.2 Results (final)

Pass 2 covered all 66 on the code before the last fixes. Its 12 failures were re-run on the final code, and those
rows show the re-run.

| # | Industry · sub-sector | Visitor | Run | Greet | P0 | P1 | P2 | P3 | P4 | P5 | P6 | Sync | Industry | Overlap | Missing | Lines played | Max start error |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Agriculture and Agri-tech · whole sector | Zentrix Polymers (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.159 s |
| 2 | Agriculture and Agri-tech · Farming, plantations, forestry & FPOs | Arkavan Systems (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.072 s |
| 3 | Agriculture and Agri-tech · Agro-processing | Apex Coco (listed, via search + YES) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.137 s |
| 4 | Agriculture and Agri-tech · Agri equipment | Bluecrest Holdings (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.062 s |
| 5 | Agriculture and Agri-tech · Agri-tech & agri-biotech | Orvian Labs (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.099 s |
| 6 | Education and Research Institutions · whole sector | Kestrel Valley Foods (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.034 s |
| 7 | Education and Research Institutions · Schools, colleges & universities | Charitham (listed, via search + YES) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.048 s |
| 8 | Education and Research Institutions · Training, coaching & research labs | Arkavan Systems (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.048 s |
| 9 | Your organisation · whole sector | Meridian Lakeside (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.042 s |
| 10 | Healthcare & Medtech · whole sector | Bluecrest Holdings (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.187 s |
| 11 | Healthcare & Medtech · Hospitals & clinics | Lime Health Studio (listed, via search + YES) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.075 s |
| 12 | Healthcare & Medtech · Healthcare & wellness services | Kestrel Valley Foods (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.059 s |
| 13 | Healthcare & Medtech · MedTech | AMEYRA GLOBAL PRIVATE LIMITED (listed, via search + YES) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.059 s |
| 14 | Hospitality, F&B & Retail · whole sector | Arkavan Systems (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.043 s |
| 15 | Hospitality, F&B & Retail · Retail stores | T10 Decors (listed, via search + YES) | re-run (final code) | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.06 s |
| 16 | Hospitality, F&B & Retail · Jewellery & silverware | Bluecrest Holdings (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.089 s |
| 17 | Hospitality, F&B & Retail · Hospitality, resorts & travel | GOIMOMI HOLIDAYS (listed, via search + YES) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.099 s |
| 18 | Hospitality, F&B & Retail · Food & beverage | Kestrel Valley Foods (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.156 s |
| 19 | Financial Services, FinTech & IT · whole sector | Zentrix Polymers (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.053 s |
| 20 | Financial Services, FinTech & IT · IT, software & cloud services | Arkavan Systems (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.057 s |
| 21 | Financial Services, FinTech & IT · Financial services & wealth management | Safebox (listed, via search + YES) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.034 s |
| 22 | Logistics, Supply Chain & Fleet · whole sector | Bluecrest Holdings (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.051 s |
| 23 | Logistics, Supply Chain & Fleet · Warehousing & logistics parks | Rezilianz LLC (listed, via search + YES) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.197 s |
| 24 | Manufacturing, Engineering & EPC · whole sector | Kestrel Valley Foods (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.199 s |
| 25 | Manufacturing, Engineering & EPC · Textiles, garments, footwear & protective clothing | VEEKA (listed, via search + YES) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.05 s |
| 26 | Manufacturing, Engineering & EPC · Precision engineering, machining & components | Arkavan Systems (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.239 s |
| 27 | Manufacturing, Engineering & EPC · Industrial machinery & equipment | Suriya Equipments (listed, via search + YES) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.257 s |
| 28 | Manufacturing, Engineering & EPC · Plastics, rubber, paper & packaging | Bluecrest Holdings (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.042 s |
| 29 | Manufacturing, Engineering & EPC · Construction, EPC & building products | Orvian Labs (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.049 s |
| 30 | Manufacturing, Engineering & EPC · Electrical & electronics | Kestrel Valley Foods (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.037 s |
| 31 | Manufacturing, Engineering & EPC · Industrial automation & robotics | Janatics (listed, via search + YES) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.246 s |
| 32 | Manufacturing, Engineering & EPC · Engineering design & services | Arkavan Systems (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.052 s |
| 33 | Manufacturing, Engineering & EPC · Foundry & castings | Sun Alloys (listed, via search + YES) | re-run (final code) | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.051 s |
| 34 | Manufacturing, Engineering & EPC · Pumps & motors | Bluecrest Holdings (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.117 s |
| 35 | Manufacturing, Engineering & EPC · Metals & fabrication | BALU FABS (listed, via search + YES) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.097 s |
| 36 | Manufacturing, Engineering & EPC · Other manufacturing | Kestrel Valley Foods (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.059 s |
| 37 | Manufacturing, Engineering & EPC · Renewable energy & energy storage | VC Green (listed, via search + YES) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.042 s |
| 38 | Manufacturing, Engineering & EPC · Textile machinery, components & instruments | Arkavan Systems (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.04 s |
| 39 | Manufacturing, Engineering & EPC · Automotive, aerospace & defence components | SKYX AEROSPACE PRIVATE LIMITED (listed, via search + YES) | re-run (final code) | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.034 s |
| 40 | Manufacturing, Engineering & EPC · Chemicals & surface treatment | Bluecrest Holdings (typed name) | re-run (final code) | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.04 s |
| 41 | Manufacturing, Engineering & EPC · Printing & publishing | Qortxpro TechAdvisory Pvt Ltd (listed, via search + YES) | re-run (final code) | **Fail** | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.055 s |
| 42 | Marketing Communications and Digital Media Agencies · whole sector | Kestrel Valley Foods (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.069 s |
| 43 | Marketing Communications and Digital Media Agencies · Advertising & digital marketing | fivegrid (listed, via search + YES) | re-run (final code) | **Fail** | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.055 s |
| 44 | Marketing Communications and Digital Media Agencies · Creative & design studios | Arkavan Systems (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.122 s |
| 45 | Marketing Communications and Digital Media Agencies · Film & video production | NOTEBOOK FILMVERSE (listed, via search + YES) | re-run (final code) | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.086 s |
| 46 | Professional & Business Services · whole sector | Bluecrest Holdings (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.096 s |
| 47 | Professional & Business Services · Professional & Business Services | Namma Office Pvt Ltd (listed, via search + YES) | re-run (final code) | **Fail** | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.045 s |
| 48 | Professional & Business Services · Professional & Business Services – Tax Advisory | Kestrel Valley Foods (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.049 s |
| 49 | Real Estate & Property Development · whole sector | Zentrix Polymers (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.05 s |
| 50 | Real Estate & Property Development · Real Estate & Property Development | Arkavan Systems (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.052 s |
| 51 | Energy & Utilities · whole sector | Meridian Lakeside (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.057 s |
| 52 | Energy & Utilities · Energy & Utilities (power generation / trading) | Bluecrest Holdings (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.052 s |
| 53 | Environmental Services & Recycling · whole sector | Orvian Labs (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.055 s |
| 54 | Environmental Services & Recycling · Environmental Services & Recycling | Kestrel Valley Foods (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.047 s |
| 55 | Mining & Natural Resources · whole sector | Zentrix Polymers (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.044 s |
| 56 | Mining & Natural Resources · Mining & Natural Resources | Arkavan Systems (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.068 s |
| 57 | Testing, Inspection & Certification (TIC) · whole sector | Meridian Lakeside (typed name) | re-run (final code) | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.033 s |
| 58 | Testing, Inspection & Certification (TIC) · Testing, Inspection & Certification (TIC) | Bluecrest Holdings (typed name) | re-run (final code) | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.033 s |
| 59 | Interior Design & Fit-out · whole sector | Orvian Labs (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.2 s |
| 60 | Interior Design & Fit-out · Interior Design & Fit-out | Kestrel Valley Foods (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.043 s |
| 61 | Automotive Aftermarket & Car-care Products · whole sector | Zentrix Polymers (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.182 s |
| 62 | Automotive Aftermarket & Car-care Products · Automotive Aftermarket & Car-care Products | Arkavan Systems (typed name) | re-run (final code) | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.052 s |
| 63 | Sales Agencies, Traders & Enterprise Sales · whole sector | Meridian Lakeside (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.107 s |
| 64 | Sales Agencies, Traders & Enterprise Sales · Traders, wholesalers & distributors | Bluecrest Holdings (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.053 s |
| 65 | Sales Agencies, Traders & Enterprise Sales · Exporters & sourcing agents | DEAN TEXTILES BUYING SERVICE (listed, via search + YES) | re-run (final code) | **Fail** | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.046 s |
| 66 | Sales Agencies, Traders & Enterprise Sales · Equipment sales & service | Kestrel Valley Foods (typed name) | pass 2 | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | Pass | 33/33 | 0.119 s |

**Totals (final):**
- **Combinations:** 62 of 66 pass every check.
- **Lines:** 2,178 of 2,178 played.
- **Start error:** mean 0.018 s, median 0.014 s, 95th percentile 0.044 s, 99th percentile 0.099 s, worst 0.257 s.
  100 % of lines started within 0.35 s.
- **Columns:** 11 of the 12 pass for all 66 combinations. The greeting passes for 62.

### 7.3 Failed cases and their corrections

**Pass 1** covered 41 combinations, then was stopped: the test machine was overloaded, and the fixes below had to be
deployed. 30 passed.

| Combination | Failure | Root cause | Correction |
|---|---|---|---|
| Manufacturing · foundry (Sun Alloys) | 3 Phase 0 lines never played; Phase 1 out of step | The company's verified line of work is in Japanese; the unreadable line got a 99 s length | Readability guard, silent beats (§4.3). Re-run: Pass |
| Logistics · warehousing (Rezilianz LLC) | 0 narration lines; the old 14-scene film played | Recording the visitor's lines took 25 s; the visitor app gave up after 20 s and fell back | Worker thread, 8 s limit, 45 s app timeout, warm-up (§4.1, §4.3). Re-run: Pass (prepared in 0.18 s) |
| 5 combinations (manufacturing · renewable to printing) | Run errors: screens did not load | The prepare request blocked the server while recording (one preparation took 301 s under load) | Worker thread and time limit. Re-run in pass 2: Pass |
| Education · whole sector; manufacturing · other | One line started 0.49 s / 0.68 s late | Renderer frame stall in headless Chrome | Environment (§10). Pass in pass 2 |
| Logistics · whole sector | Harness error | Single-sub-sector sector: the presentation starts from the sector card | Harness fixed. Pass in pass 2 |
| Manufacturing · construction (SIMTA) | Run error | Two directory entries named "SIMTA"; the confirmation refuses it as ambiguous (existing behaviour, not changed) | A typed name was used in pass 2 (Pass). See §10. |

**Pass 2:** all 66 combinations; 54 passed.

| Combination(s) | Failure | Root cause | Correction | Re-run on final code |
|---|---|---|---|---|
| 40, 42, 44, 46, 64 (listed companies never recorded before) | Up to 33 lines missing | The first warm-up recorded every alternative wording and held the voice engine for minutes. The same line was also being recorded by up to three jobs at once. On this PC the voice engine runs 3–10 times slower than real time while a film renders. | Warm-up records only what the plan says and stops when preparation begins; one recording per line; a scene that would say an unrecorded line uses the shared, pre-recorded wording of the same moment (§4.3). | All 33 lines played in sync in each. For 4 of them (fresh companies, so the cold path was really exercised), the shared welcome played instead of the personal one, so the greeting column fails. The fifth (NOTEBOOK FILMVERSE, already recorded): Pass. |
| 38 (Craftsman Automation) | Welcome joined 1.9 s in | The welcome clip was not yet loaded in the browser (the warm-up was loading the backend) | Preparation screen waits up to 6 s for the first two lines; warm-up trimmed | Pass (cold company SKYX Aerospace, prepared in 0.57 s after the warm-up) |
| 39, 56, 57 | Welcome joined about 0.5 s in | A 2 s stall rendering the film's very first frame | The film clock advances at most 0.25 s per frame during a scene's first 2 s | Pass |
| 32 (foundry), 14 (retail stores), 61 (automotive aftermarket) | One line 0.37 s late / caption ahead by 0.55 s / Phase 6 lines up to 4 s late | Headless renderer frame stall (433 ms), and headless audio-output stalls (the audio clock fell up to 4 s behind real time while the clip files matched their measured lengths) | Environment; nothing to fix in the app (§10) | Pass |


---

## 8. Other tests (brief §10)

### 8.1 Automated tests

| Check | Result |
|---|---|
| Backend test suite (`pytest backend/tests`) | **594 passed** (582 in Round 14, plus the Round 15 tests) |
| Frontend type check (`tsc --noEmit`) | Pass |
| Production build (`vite build`) | Pass |
| Wording statistics, 66 plans (`docs/round15/narration_scripts_66.json`) | 0 captions read aloud, 0 lines longer than their time, 0 unmeasured lines, with or without a visitor name |

### 8.2 Company confirmation, microphone and visitor isolation (headless browser)

| Check | Result |
|---|---|
| YES on the kiosk: no wipe in the 6 s after YES; preparation then the presentation follow; no page errors | Pass (3/3) |
| YES on the laptop's multi-screen visitor app: the same | Pass (3/3) |
| "Select another company" returns to the search | Pass |
| Microphone **denied** (browser permission): the reason shown on the voice screen and the confirmation screen; no `not-allowed` warning; nothing taken as an answer; typing works; YES continues; no page errors | Pass (7/7) |
| Microphone **prompt dismissed**: the same | Pass (7/7) |
| **LAN address over http**: the page is not secure; the reason (https or localhost needed) is shown; no recogniser error | Pass (2/2) |
| "New Visitor" in the middle of a line: the previous voice stops within 0.4 s | Pass |
| The next visitor hears only their own session's clips, their welcome names them, no line is played twice, no page errors | Pass (4/4) |

Screenshots: `docs/round15/screenshots/`. Results: `docs/round15/results/`.

### 8.3 The 180-second journey on six display PCs (headless, one browser per screen)

**22/22 checks pass** (`results/sixpc_results.json`), with four overlapping visitors:
- the timeline is 26, 19, 27, 27, 27, 27, 27 = 180 s;
- each visitor plays Phases 0–6 in order, each for its full length;
- the visitor moves to PC1 after its Phase 0 (measured 25.9 s);
- the homepage returns while a visitor is on PC1;
- up to 4 PCs are in use at once;
- an admin-added company is queued and started;
- the contact form opens on PC6 for the right visitor;
- no page errors.

### 8.4 Routes

**On localhost (17/17):**
- `/`, `/controller`, `/display/phase-1` to `/display/phase-6`, `/employee` and `/kiosk` all render with no page errors,
  and their API and WebSocket use the page's own host.
- The six display PCs register.
- A refreshed PC1 keeps its visitor.
- No display shows another visitor.
- PC1 speaks only Phase 1, and the laptop speaks only Welcome + Phase 0.

**On the LAN address: not completed. Please read this.**
- While these tests ran, another change appeared in the working tree that is not part of Round 15: a new file
  `frontend/src/services/backendUrl.ts`, plus edits to `api.ts`, `localVoice.ts` and several other files.
- With it, pages opened at a LAN address call the backend directly on port 8000. So the LAN route check, run against
  my test stack, connected to **your live backend on port 8000**.
- It recorded 12 station online/offline events in your live exhibition log
  (`backend/storage/processed/exhibition/events.jsonl`, 18:01:54–18:02:18): display stations 1–6 appearing and going
  offline again.
- No visitor session was involved. Nothing was deleted or edited.
- I stopped the LAN check there and did not repeat it. It should be re-run once that LAN change is settled, against a
  test backend reachable on the LAN.
- My Round 15 edits in `api.ts` and `localVoice.ts` sit alongside those changes; neither overwrote the other.


---

## 9. Files changed

**Backend**

| File | Change |
|---|---|
| `app/services/presentation_director/narration.py` | Story rules rewritten as one guided journey; Phase 1's separate chapter line removed; shared pre-recorded wordings for the visitor's own beats (`GENERIC_WELCOME`, `GENERIC_P0`, `GENERIC_END`); wording choice by exhaustive search with weights (`WEIGHT`); recorded-only planning (`measured_only`); reading floor relaxed only to the owner's 17 characters per second; readability guard (`readable`, `UNREADABLE`), with silent beats; `is_measured`; merged, atomic `save_measurements`, read once per file; estimate safety margin 0.5 s. |
| `app/services/presentation_director/master_template.py` | `voice_script` gives the narrator what the slide shows (Phase 0 question and outcomes, Phase 1 platform); new `measure_voice` (scene by scene, time-bounded, hard deadline per recording). |
| `app/services/film_timeline_service.py` | `measure_plan_voice` (records a visitor's unmeasured lines at preparation, 8 s limit); one recording per line at a time (`voice_clip`); readability check shared with the narration module; silent beats get no audio clip. |
| `app/services/visitor_orchestrator.py` | Preparation measures the narration before the timeline is built; `warm_visitor_voice` records a visitor's lines in the background. |
| `app/api/v1/visitor.py` | `POST /visitor/voice/warm`; `POST /visitor/presentation/prepare` runs on a worker thread. |
| `scripts/prepare_presentations.py` | Sector plans: every wording recorded. Company plans: only the lines each plan says (via `measure_voice`). `--count` reports what would be recorded, without recording. |
| `app/content/voice_line_seconds.json` | Measured lengths of the new story wordings (generated). |
| `tests/test_round13_story.py` | Updated to the Round 15 story; new check that every wording before the last resort is a told line (66 plans). |
| `tests/test_round15_narration_sync.py` (new) | 11 tests: measured re-timing, no re-recording, merged measurements, Phase 1 opening, protected welcome, warm-up, time budget, stalled recording, other-script captions, one recording per line, shared-wording fallback. |

**Frontend**

| File | Change |
|---|---|
| `src/App.tsx` | No slab wipe after YES (preparation, presentation, or sector choice); background warm-up request on the confirmation and sector screens. |
| `src/components/film/ECIShowreelEngine.tsx` | Voice keys carry the session id; clips of another session or scene are stopped. |
| `src/hooks/useSpeechRecognition.ts` | Checks for a secure page and a blocked microphone before asking; specific messages; no browser-recogniser retry after a denial; exposes `micBlocked`. |
| `src/hooks/localVoice.ts` | Reports the reason for a microphone failure (denied / no microphone / unavailable). |
| `src/components/screens/CompanyConfirmationScreen.tsx` | Shows the microphone reason and "Tap Yes…" when voice is off; test ids `confirm-yes` / `confirm-no`. |
| `src/components/screens/CameraRecognitionScreen.tsx`, `VoiceIdentificationModal.tsx` | Show the specific microphone reason. |
| `src/services/api.ts` | `warmVoice`; the prepare request waits up to 45 s. |
| `src/components/film/filmConductor.ts` | During a scene's first 2 s, a frame advances the clock by at most 0.25 s. |
| `src/components/home/FilmPreparationScreen.tsx` | Waits up to 6 s (was 1.5 s) for the welcome and the next line to load in the browser. |

**Generated, not code:** about 745 new measured narration lines (the 66 plans' story wordings plus the test
visitors' lines) and their clips in `backend/storage/processed/tts_cache` (af_sarah, cached by
text), and the 66 film-lab plans re-exported (`frontend/film-lab/plans/master-sector-*.json`). No asset, cache entry or
data was deleted.


---

## 10. Remaining limitations

1. **A never-seen company's personal welcome needs time to record.**
   - On this PC, the voice engine ran 2–10 times slower than real time while a film was rendering in headless Chrome,
     so a company never presented before could not always get its own welcome recorded during the confirmation
     screen plus the 8 s limit.
   - The film then uses the shared welcome ("Welcome! It's wonderful to have you with us today…"). The story,
     timing and sync are unaffected.
   - The company's own lines finish recording in the background, so its next visit is personal.
   - **Recommended:**
     - run the company pre-recording on the exhibition laptop before the event (§2.4: about 671 lines);
     - check the voice speed on that laptop, since a real browser with GPU rendering should leave far more CPU free
       than headless Chrome.
2. **Headless stalls.** Renderer frame stalls (up to 2 s) and audio-output stalls (up to 4 s) were seen only in
   headless Chrome on this PC, which was also running your live system at the same time. The checked line files are
   the right length, and timing on real hardware still needs to be confirmed (§11).
3. **The Phase 0 caption can show text the narrator cannot read.** Sun Alloys' verified line of work is recorded in
   Japanese (合成樹脂コンパウンド製品の製造, "manufacture of synthetic resin compound products"), which also looks
   unrelated to a foundry. The narration now leaves it out, but the caption still shows it. The company's facts should
   be checked; no data was changed.
4. **Duplicate directory entry.** "SIMTA" exists twice in the company directory, so confirming it is refused as
   ambiguous. This is existing behaviour and was not changed.
5. **Narration covers 71–86 % of each scene.** The rest is reading time for the captions (at least 3 s each, at the
   owner's reading limit) and short pauses. The fullest wordings of every beat would need about 270 s, so most beats
   use their shorter story wording. These are complete told sentences, never the caption.
6. **"Fullest wording" is used for about 21 % of lines** (452–490 of 2,178), against 29 % in Round 14, because the
   fullest wordings are now longer.
7. **English narration only.** A line in another script is never given to the voice.
8. **Microphone on a LAN address** needs https or a browser policy that treats that address as secure (§6).
9. **Not committed.** All Round 13–15 changes are in the working tree only.


---

## 11. Automated tests, browser audio playback, and physical testing

| Kind | What it covered | Where |
|---|---|---|
| **Automated tests** (no browser) | 594 backend tests, including the narration schedule for all 66 plans, the timing and recording rules, the fallbacks, and the caption rules; the TypeScript check; the production build | `backend/tests/`, §8.1 |
| **Headless browser playback** (real time, audio played in the page) | The 66 isolated presentations; the YES flow; the microphone cases; visitor isolation; the six-PC journey; the routes | `docs/round15/sixty_six/`, `docs/round15/results/` |
| **Physical testing** | **None.** No physical speakers, no external PCs, no exhibition hardware. Everything ran on one development PC with headless Chrome and the audio played inside the page. The "audio overlap" and "stale audio" checks read what the page's audio engine played; nothing was listened to through speakers. | — |

**Recommended walk-through on the real setup:**
1. Present two listed companies and one typed name back to back across all seven screens.
2. Listen at each screen: the welcome names the company; each line matches its slide; nothing plays over the next
   screen.
3. Open the visitor app on the laptop at `http://localhost:5173` and check that the microphone prompt and voice answers
   work.

