# Company-aware presentation (six stages, captions only)

Every visitor — found by camera, voice or manual search, or choosing a sector themselves — sees the same six-stage
journey through their own business: Stage 1 welcomes them by their verified name, introduces NEBULA and ECI and
presents Phase 0 + Phase 1; Stages 2-6 present Phases 2-6. The content follows the reference presentation
`Nebula_KnowLab_New_Ptn_.html` ("The path · Phase 0-6", `master_template.REFERENCE`). **Nothing in the presentation is
spoken**: it communicates through pictures and synchronised captions. Voice *identification* (Deepgram Nova-3, local
Whisper fallback) is separate and unchanged. Nothing is generated when the visitor arrives; no LLM and no cloud service
is needed for identification or the film.

## Flow

```
camera (local OCR + logo match) / voice (Deepgram → local Whisper) / search
        └─► POST /visitor/company/confirm ─► POST /visitor/presentation/prepare
                                                  │
              sector unknown (not found,          │ sector known
              unclassified, identity to confirm) ◄┤
              SECTOR_SELECT ── sector ─► sub-sector or "Other"
                                                  ▼
          FILM_PREP ─► PRESENTATION (6 stages, automatic) ─► FEEDBACK (separate screen) ─► LEAD_CAPTURE
```

## Templates are shared, never per company

One template per sector / sub-sector (playbook). Companies with the same classification get identical stages 2-5,
identical Phase 0+1 content in Stage 1 and identical Stage 6 captions. Only the welcome (verified name, verified
description, classification label, approved logo) and the name on the closing lock-up change. A new company picks a
sector and sub-sector and gets that existing template; its name is shown exactly as given, labelled "Name as you gave
it · not verified". No approved logo → the exact name as text (never initials or a stand-in mark).

## Sources

| Source | What it gives |
|---|---|
| `Nebula_KnowLab_New_Ptn_.html` (`master_template.REFERENCE`) | the phase titles, lines, outcomes, data sources, ladder, results, team assistants, agents, operations-centre agents, twin layers and simulations shown on screen |
| `backend/app/content/classification.json` | the 382 companies of *NEBULA_Company_Classification_Reverified.pdf*: Section A/B = verified classification, Section C = **TENTATIVE**, unclassified = **UNKNOWN**, `identity_check` (Meiyappan Mohan); second registrations ("also #N") as aliases |
| `backend/app/content/library/playbooks.yaml` | the 58 sub-sector playbooks of *NEBULA_ECI_Subsector_Level_Painpoint_Mappings.pdf*, word for word: unstructured sources, structured fields, journey |
| `backend/app/content/library/playbook_map.yaml` | which playbook(s) each classification sub-sector uses (`exact`, `grouped`, `closest`, `none`) and the name keywords that choose among a grouped sub-sector's own playbooks |
| `backend/app/content/library/sectors/*.yaml`, `common.yaml` | sector content: phase examples, operations, approved NEBULA services, Phase 0-6 definitions |
| Supabase (read-only) | verified description, products, locations and audited logo of listed companies (cached in `storage/processed/master_facts/`) |

## Storyboard: six stages

The company's drawn world (`worlds.ts`) is the set of every stage, in its sector's light. Every stage opens with its
title and objective, shows its demonstration keyed to the captions, and ends at a gateway the camera flies through
into the next (`gatewayCut`). Drawn in code (`frontend/src/components/film/cinema/levels.ts`).

| # | Stage (length) | What the visitor sees | Captions (reference wording) |
|---|---|---|---|
| 1 | **Welcome + Define AI Goals + Build the Digital Foundation** (45 s: 5 + 18 + 22) | **Opening:** NEBULA × ECI; the company's approved logo (or exact name) on a glowing tile; it steps aside and the sector's **3D industry diorama** stands on the right (`dioramas.ts`, one per world: pump line, machining, foundry, textile, electrical, energy park, office + servers, studio, warehouse, farm, building site, clinic, store, hotel, classroom) with its work moving and its work areas named — labelled "Industry example · not your site"; bottom left, **how work flows** (the template's operations) with a light travelling along it; as NEBULA enters, the information from every work area rises into ECI; "Your own **central intelligence.**" **Phase 0:** the road from Today to In five years, the question, NOT/BUT, then each of the five outcomes rises with its own icon while its caption explains it; all five stand for "the objective is business value". **Phase 1 (3D):** "Disconnected systems" — wired point to point, the same customer record in three versions travelling between them; "One data foundation" — channels into the data lake, which fills; "The same process, run differently by each person" → "One shared process" (the template's processes); **the five steps** — a rail (Simplify → Agentify) and one process that changes at each step: steps that add nothing are struck out; three versions converge; paper turns into data; it runs by itself; an AI agent runs it and stops for a person's approval | greet · verified detail · "In this industry, work flows from … to … — and every step creates information." · "NEBULA KnowLab brings you ECI…" · "ECI connects your knowledge, systems and teams…" · Phase 0 line · five years · each outcome explained ("Example: Self-optimising factories — operations that keep tuning themselves.", …) · "The objective is business value, not AI adoption." · Phase 1 line · disconnected systems · data lake · standardise first · each step explained ("Simplify: remove the steps that add no value.", …) |
| 2 | **Create an Enterprise Knowledge Layer** (27 s) | the playbook's documents drop into the world, spiral into ECI; structured fields form the knowledge graph; one answer traced to its source; permission ring; "Every document indexed · Every machine connected · Every process linked · Answers traceable · Permission-aware" | knowledge trapped in documents → free it → indexed, linked, traced → "the brain for every agent that follows" |
| 3 | **Deploy Internal AI Assistants** (27 s) | a person asks the real ECI assistant; it reads the sector's sample document and answers with cited sources; the person confirms; then the team assistants (Engineering, Quality, Procurement, HR, with their reference topics) and "An assistant answers; an agent acts." | stop searching, start asking → sources shown → one assistant per team → assistants before agents |
| 4 | **Agentic Workflows** (27 s) | (factory templates) a 3D pump set with vibration and temperature gauges: the readings climb into the red as the anomaly is detected, the set shakes, its beacon turns red; after approval the scheduled technician walks to it and the ordered spare parts arrive on a conveyor; the readings settle. Meanwhile the Stage 3 answer hands work to an ECI agent travelling a route: Detect anomaly → Raise work order → (approval by a person) → Schedule technician → Order spare parts; then the four reference agents (Maintenance, Supplier Risk, Quality, Inventory) | agents, not chatbots → the maintenance agent example → "A human still approves every critical action." → "Autonomy is granted, never assumed." |
| 5 | **The Multi-Agent Centre** (27 s) | team lanes flow into one operations centre (the real ECI window) listing the six reference agents (Production … Sustainability) with owners, approvals, hand-offs and an exception escalated to a person; then the existing systems connected, not replaced | control room where agents collaborate → owners, approvals, hand-offs, exceptions → escalate to humans → trade-offs, humans hold the final call |
| 6 | **The Factory AI Layer** (27 s) | history and a validated model; (factory templates) a 3D factory twin — machines on a line, work in progress on the conveyor, live energy columns — in which the three reference simulations run as they are read: New product introduction (a modelled station, "not yet bought"), Line balancing (a queue builds at the bottleneck, a modelled second station clears it), Capacity planning (the demand scenario rises; "tested · then commit"); other sectors keep the branching paths compared in ECI; the guardrail; the six stages recapped; the company × ECI lock-up | simulate digitally before changing anything physical → what-if → guided discussion without data → recap → "This is the transformation NEBULA enables, through ECI." → feedback screen |

Non-factory sectors keep the same structure and wording; only the factory-specific examples are swapped for neutral
ones (their own systems as data sources, "Every system connected", the sector's records for the Engineering assistant,
the sector's own practical example as the agent route and activity log, the sector's operations as the lanes, no twin
layers). Examples are always labelled as examples; nothing is stated as a company fact.

### Stage timing and captions

`master_template.STAGE_SECONDS = [45, 27, 27, 27, 27, 27]` — exactly 180 s (seventh pass). Stage 1 is the 5 s opening + 18 s Phase 0 + 22 s Phase 1, held to those slots by `caption_sections` (caption_track allocates each section separately). Every caption is on screen for at least `MIN_CAPTION_SECONDS` = 3.0 s and needs at most 17 characters a second; `docs/CAPTION_TIMING_AUDIT.md` lists every caption's times. The film conductor (`filmConductor.ts`, `silent`
scenes) runs its own clock: picture lead (0.3 s for Stage 1, 0.85 s after a gateway), the caption window, then 0.8 s
rest (1.5 s after Stage 6). `caption_track()` splits each stage's caption beats into on-screen lines (short sentences
joined, long ones split at a clause, never a lone fragment), spreads them over the caption window by length with a
2.2 s floor, and gives each word the time it appears. The renderers key every visual to those word times exactly as
they once keyed them to spoken words (`spokenAt(…, after)`). `film_timeline_service` marks the scenes `CAPTIONS`; no
Kokoro synthesis runs for this film, the preparation screen does not wait for audio, and arrow keys and voice "next" never move it. Feedback opens automatically
after Stage 6.

## Cases and labels

| Case | When | Scene 1 |
|---|---|---|
| A | verified company information (and not Section C) | name, logo, verified description, products — **VERIFIED** |
| B | listed or classified, no verified details | name + sub-sector only, "we will not describe your activities" — **VERIFIED classification** or **TENTATIVE** |
| C | not found, or the visitor chose the sector | generic welcome, the visitor's sector — **SECTOR-LEVEL** |

Pain points are always industry context from the playbook, never claimed for the company. Phase examples are labelled
as examples. Section C companies are never shown with company details.

## Local recognition

**Camera** (`backend/app/services/local_recognition.py`): Tesseract OCR (installed locally) reads the frame and the
words are matched against company names and aliases with the shared resolver; at the same time ORB features of the
frame are matched against an index of the audited company logos (`storage/processed/logo_index.pkl`, built at start
from the logo cache), and a RANSAC homography with a geometric plausibility check counts consistent matches. One clear
signal (or both agreeing) gives ≥ 0.85 and the kiosk proceeds; anything weaker or ambiguous is offered for
confirmation; manual search stays available. Gemini is used only if `CAMERA_CLOUD_FALLBACK=true`.

**Voice** (`backend/app/services/local_speech.py`, `frontend/src/hooks/localVoice.ts`): the browser cuts the
microphone into utterances (voice-activity detection, echo cancellation, nothing sent while the kiosk speaks) and
posts each to `POST /visitor/voice/transcribe`; faster-whisper `small.en` (int8, CPU) transcribes it on this machine.
The reply carries the intent (continue, go back, repeat, pause, yes, no, home, or a company name such as "show LG")
and the resolved company, or sound-alike names for confirmation. The browser recogniser is the fallback.

## Gaps between the two documents (flagged, not corrected)

- The playbook PDF has no entry for six classification sub-sectors: Industrial automation & robotics, Textile
  machinery, Automotive/aerospace/defence components and Printing & publishing use the nearest playbook (3.1, 3.1,
  3.3, 3.8); Renewable energy & storage (classified under Manufacturing) uses 12.3 from Energy & Utilities; Other
  manufacturing has none and uses sector-level content.
- Several classification sub-sectors group two or three playbook sub-sectors (e.g. Schools, colleges & universities →
  1.1 + 1.2; Hospitality, resorts & travel → 6.3 + 6.4; Warehousing & logistics parks → 7.1 + 7.2). Name keywords
  choose between them; otherwise the first is used.
- Seven playbooks are used by no listed company (11.1, 11.3, 12.2, 13.3, 15.2, 15.3, 16.2); they remain available
  through the sector picker.
- Six directory companies are not in the classification document (LG Electronics, Tata Consultancy Services, Larsen &
  Toubro, Infosys, Wipro, Vanguard Laboratory); they get the sector picker.

## Maintaining it

- Edit sector content in the YAML files (`sector_library._mend` repairs inline lists split at commas); playbook text
  stays exactly as in the PDF.
- Rebuild the classification: `build_classification.py <cls_entries.json> [exhibition_list.txt]`.
- Prepare narration audio after content changes: `backend/.venv/Scripts/python.exe backend/scripts/prepare_presentations.py`
  (cached clips are skipped; writes `storage/processed/master_presentation_report.json` and `content/narration_seconds.json`).
- Film stills and layout audit: `backend/scripts/export_master_plans.py "CRI Pumps" sector:tic/tic`, then
  `node frontend/scripts/film_stills.cjs <dir> master-cri-pumps`, and `window.__FILM_LAB__.audit()` on `/film-lab.html`.
- Rebuild the logo index after logo changes: delete `storage/processed/logo_index.pkl` (rebuilt at the next start).
- Tests: `backend/tests/test_master_template.py`.

## Narration ↔ picture synchronisation (seven-scene narrated film, superseded by captions above)

Every scene's payload carries its `beats`: the sentence groups actually spoken, in order, with their first words
(`master_template.beats_of`). The film times each beat from the recording's word timings (`levels.ts` `beatsOf`;
without timings, in proportion to the text) and keys every visual event to a beat or to a spoken word (e.g. the
foundation blocks rise on "identity", "access", "governance", "integration"; the approval stamp lands on "approves";
recap badges light as each level is named). Example cards are on screen only while the example is spoken.

Gateways: a level's narration and its visual sequence finish first. After the recording's `ended` event the picture
rests for 0.8 s (`filmConductor` TAIL = `levels.ts` GATE_TAIL) and the arch opens only in that rest; the 1.0 s gateway
cut follows and the next voice starts at 80 % of it (`leadOf`; scene 1's voice starts 0.3 s in, with the opening mark).
The new level's titles wait until the previous picture has gone (`arrivalT`). Change these together. Measured: silence
between narrations 1.7 s (was 2.4 s), confirm -> first frame ~0.1 s, first frame -> voice 0.35 s, picture clock vs
audio median 4-6 ms (the picture clock is the audio element's own time, so nothing accumulates).

Business documents (`bizDoc`): sample documents laid out by kind from the sector record's name (invoice/bill with line
items and total, purchase order, work order checklist, engineering drawing, inspection report, production schedule,
register, specification), values drawn as bars, marked SAMPLE; they are scattered through the company's world
(scene 1), drop in and fly into ECI (Level 2, the source reappears when the answer is traced), travel the approval
route and are stamped (Level 4), and are handed between teams beside the operations view (Level 5).

Phase-specific demonstrations, in the reference films' amber (`AMBER`, `activate()`), each keyed to its words:
foundation blocks lock in as named (Level 1); documents travel into ECI, which takes each in, links pulse out on
"linking", the trace back to a source is amber (Level 2); the template's mascot waves beside the ECI workspace and nods
as the cited sources light (Level 3); the checkpoint waits in amber until "approves", then each step flares as the agent
executes it (Level 4); owners appear on the lanes and a piece of work is handed from team to team (Level 5); the tested
scenario's path lights amber and is "compared before committing" (Level 6). Scene 1: the company's logo on a glowing
tile that opens into its own world; ECI's character arrives at the gateway.

Visual style follows the ECI presentation template (reference-videos/SpectraPlast-ECI-*): Plus Jakarta Sans 800
headlines with DM Mono eyebrows and an accent bar, two-tone lines, frosted glass panels, and the "Company | ECI · Your
own central intelligence · ECI × Nebula KnowLab" close. The guide is Neb (src/mascot/neb.ts), NEBULA's own mascot,
at the arrival, Level 3 and the close; the template's robot is not used.

Sector light: each sector template keeps one atmosphere for all seven scenes (`AMBIENCE` by the plan's world:
machining, foundry, fluid, textile, enterprise, construction, ...); levels differ by accent colour, not time of day.
Business documents on screen (`docsOf`) are the sector library's records: a sector document travels with the agent
through approval (Level 4), is handed between teams (Level 5), and documents are named as they enter ECI (Level 2).

## Fast start

Templates and narration are prepared in advance; when a company is confirmed nothing is generated. The company record
is cached in memory for 10 minutes on confirmation; the preparation screen asks for the film at once (no fixed waits),
fetches the first three scenes' recordings and the logo while it is shown, and hands over as soon as scene 1's
recording is in memory. Measured on the laptop: confirm → film 160-190 ms, confirm → first word about 0.8 s (0.6 s of
it is the deliberate opening lead).

## Recognition speed

Measured with recorded media in headless Chrome on the laptop (camera: a CRI badge MJPEG; voice: spoken WAVs).
Camera: `local_recognition.recognise` 745 → 280 ms per frame (logo matching split over 8 threads with each logo tested
exactly as before; both Tesseract passes run at once), scanning every 400 ms; open camera → company found 3.3 s → 1.1-1.7 s.
Voice: shorter spoken prompts (the microphone ignores the visitor while the kiosk speaks: 3.5 s → 2.2 s), the utterance
is sent after 0.4 s of quiet and that answer used if the quiet reaches 0.8 s, Whisper with 6 threads and no timestamps
(1.28 → 1.16 s on the same words). Recognition runs off the server's event loop.

New company: "Choose your sector instead" carries the name typed so far to the sector screen, where the visitor can
confirm or correct it (optional). The sector (and optional sub-sector, or "Other") selects the reusable sector template;
the name is shown on screen labelled "Name as you gave it · not verified"; the shared sector narration never says it.

## Online voice (Deepgram Nova-3, optional)

Set `DEEPGRAM_API_KEY` in the backend environment to enable it (the key never reaches the browser). The kiosk then
streams the microphone over `/api/v1/visitor/voice/stream` (100 ms webm/opus chunks); the backend relays to Deepgram
Nova-3 (`interim_results`, `endpointing=300`, `utterance_end_ms=1000`, up to 90 company names as keyterms) and returns
partial words and a final result resolved by the same company rule as local Whisper (`visitor.voice_result`). Without the
key, or when Deepgram is unreachable, the kiosk falls back to local faster-whisper automatically. Deepgram is metered
(paid after the free credit) and needs the network.

### Refinement (2026-11-30, second pass)

- Stage 1 shots: welcome → the company in its own world (no Phase 2 documents) → NEBULA × ECI → Phase 0 (the
  five-year question, *Not an AI-powered company / But measurable outcomes*, outcomes worth naming) → Phase 1 (sources
  flowing into one platform, standardise processes, Simplify → … → Agentify). Stage 2 adds machines and processes
  joining the graph; Stage 3 each team assistant is asked and answers with its source, then "Assistant answers · Agent
  acts"; Stage 4 the supplier, quality and inventory agents run their steps and wait for a person's approval; Stage 5 a
  live agent network (messages, trade-off decided by a person, escalation); Stage 6 a twin schematic (machines,
  material flow, energy) and a six-stage recap. Example cards that would repeat a caption are not drawn.
- Camera: no dolly push or zoom (camera() scale fixed, drift ≤ 8 px); the gateway is a light-dissolve (no 6× flight).
- Presenter controls (caption films only): ‹ Prev, Auto/Manual, Next ›. Prev/Next switch to Manual, where each stage
  holds on its last frame (`FilmConductor.setAuto`, `isHeld`); Auto resumes from exactly there. One stage per press
  (700 ms debounce); keyboard and voice cannot move the film. Next on Stage 6 finishes and opens feedback.
- Performance: canvas backing store = displayed size × DPR (≤ 1920); FilmStage draws imperatively from the conductor
  (`drawRef`), React re-renders only on stage/state/caption-line changes; cached colours, text layouts, label widths,
  path lengths and star fields; transition buffers sized to the canvas; NebulaMascot no longer restarts its loop after
  unmount. Measured with 4× CPU throttling (headless, 1600 × 1000): 36–42 fps → 60–77 fps, p95 frame 33–37 ms →
  21–25 ms.

### Visual storytelling (2026-11-30, third pass)

- **Technique, from the SpectraPlast film kit:** a small software 3D stage drawn on the same 2D canvas
  (`cinema/k3d.ts`: flat-shaded faces, painter-sorted, hairline edges; models: machine, pump set, conveyor, carton,
  person, system cabinet, tank). No WebGL, no new library. Used for Phase 1 (systems → data lake, the ladder), Stage 4
  (the maintenance agent's plant) and Stage 6 (the factory twin and its three simulations). The camera of every 3D shot
  is fixed: things move inside the shot, the frame does not zoom.
- **Captions** were rewritten against `Nebula_KnowLab_New_Ptn_.html` (e.g. "AI hates process chaos. First unify the
  data, then standardise the work.", "Employees learn to work with AI — before AI works on its own.", "One operations
  centre: agents negotiate trade-offs, humans hold the final call.", "Simulate first — the cheapest mistake is the one
  made in the model."). Where the picture writes a reference line large (the five-year question), the caption paraphrases
  it rather than repeating it.
- **Stable frame:** the film's caption area has a fixed two-line height (`film-caption-box`, longer lines clamped). It
  used to grow when a caption wrapped, which shrank the flex area above it, so the whole film jumped between two sizes
  (1260 × 709 ↔ 1221 × 687 at 1600 × 1000) and the canvas was reallocated each time. Measured after the fix: one size
  from the first frame through Stages 1–3.
- **Performance** (headless Chrome, CPU throttled 4×, 40 s per stage): Stage 1 97 fps, Stage 4 80 fps, Stage 6 88 fps;
  p95 frame 16.7 ms; 9–12 frames over 33 ms per 40 s.

### Opening, Phase 0/1 and performance (2026-11-30, fourth pass)

- **References:** the reference video named in the brief was not on this machine; the two showreels in
  `reference-videos/` (1.mp4, 2.mp4 — the same cinematic style) were studied instead: two-tone headlines, an icon row of
  what the company does, a process timeline with a travelling light, hub-and-spoke systems, captions as one line.
- **Opening:** the empty right half is now the sector's 3D diorama (shared per world, labelled as an industry example);
  the empty lower left is the template's process timeline; the transition to ECI is the work areas' information rising
  into the ECI mark.
- **Phase 1:** the 3D staircase of dark blocks was removed; the five steps are one process transformed step by step.
- **Performance:** `spokenAt` answers are memoised per caption track; the diorama's still parts are drawn once into an
  offscreen layer and only moving parts are drawn per frame; face colours are cached in `k3d`; the world layer behind
  every stage is sized to the canvas (it was always 1920 × 1080). Stage 1, headless Chrome, CPU 4× slower: median
  frame 16.7 ms throughout (opening was 33–50 ms before these fixes), 2.8 % of frames over 33 ms; unthrottled 60 fps.

### Industry-aware worlds and on-screen statements (2026-12-01, fifth pass)

- **Mining has its own world** (`mining`: library `proposed_b.yaml`, `worlds.py` keywords/direction, `lexicon.py`,
  `worlds.ts` open-pit backdrop, `dioramas.ts`, `eciContent.ts`, sound and light). It was mapped to `logistics`, so a
  mining company (Thriveni) got warehouse racks, TMS / warehouse records and dispatch paperwork. Mining keeps the
  reference's industrial content with site systems (fleet management, equipment telemetry, CMMS, weighbridge, plant
  control), outcomes without "factories", a haul truck + excavator in Stage 4 and a pit → crusher → stockpile twin in
  Stage 6 (trucks queue at the crusher for line balancing).
- **Logistics diorama** follows the AET planning & logistics workflow: stock with a reorder flag, pick & pack, a truck at
  the dock with its challan / e-way bill, shipment tracking. Traders (sales agencies) and environmental / recycling
  templates get their own floor labels instead of borrowing logistics or a creative studio.
- **Three levels of text:** each stage's headline slot now follows its caption beats — a two-tone statement and one
  supporting line (`payload.statements`, `_attach_statements` in `master_template.py`; drawn by `chapter()`), plus the
  labels on the visuals. Wording from the KnowLab HTML where it has a line.
- **Opening:** "Welcome to NEBULA ECI · Let's explore how intelligent operations can transform your business." before
  "Welcome, ‹name›."; a verified company's profile sentence under its name.
- **Skills used** (installed in `.claude/skills`, markdown only, MIT): `explainer-video` and `isometric-animation`
  (iart-ai), `cinematic-video` (mylxsw) — from the awesome-claude-video-skills catalogue.

### Three-minute film (2026-12-01, sixth pass)

The film is exactly 180 s: welcome 0-5 s, Phase 0 5-27 s, Phase 1 27-55 s, Phases 2-6 25 s each; the feedback form opens
at 180 s. Waste was removed, not understanding: the 60 s arrival (verified profile, how-work-flows line, NEBULA-enters
beat, "your own central intelligence") is gone; the stage title card holds 1.3 s (was 2.3 s); redundant captions were cut
(p0obj, p1, ladder; Stage 2 "ask"; Stage 3 "trust") and the rest rewritten shorter, each describing the action on screen.

- **Opening (5 s, `opening` in levels.ts):** deep navy → teal backdrop with a receding floor grid (cached once per
  size), two slow light beams; NEBULA × ECI at the top; "Welcome to NEBULA ECI" + "Let's explore how intelligent
  operations can transform your business."; the company card (approved logo + exact name, or the exact name; sector,
  place, one line of verified description for verified companies, evidence tag). One caption: "Welcome, {name}. Here
  is how ECI could work for you." (identity check: "Welcome. What follows is industry context, not a claim about you.").
  The gateway into Phase 0 completes at 5.0 s.
- **Phase 0:** opens on today's operations (the sector diorama, labelled an industry example) where the road begins;
  the five-year question; NOT an AI-powered company / BUT measurable outcomes; five outcomes, 3 s each, the milestone
  naming the outcome and the caption explaining it.
- **Phase 1:** one record in three versions across disconnected systems → one data platform → one agreed process →
  the five steps, each ~3 s with its node labels (Request · Check · Approve · Record · Close) and a before → after line
  (9 steps → 5; 3 personal ways → 1 agreed process; paper → shared data; manual hand-offs → routine steps run
  themselves; an agent waits for a person's approval).
- **Stage 3:** the ECI workspace is complete before typing (team assistant tabs, a greeting, placeholder composer),
  and opens only after the stage title steps aside; it fades fully as the team roster takes over.
- **Stage 4:** captions follow detect → work order → approval → technician + spare parts → the same pattern for
  supplier risk, quality and inventory.
- **Stage 6:** mining templates simulate a new pit plan, fleet & crusher balancing and capacity planning.
- Statements (headline + supporting line) are ≤ 36 characters so they stay at headline size, and never repeat the caption.

### Visual language pass (2026-12-01, seventh pass)

Timing 5 + 18 + 22 s, then 27 s per stage (180 s). Visual references: reference-videos/SpectraPlast-ECI-Logistics.html and
-Manufacturing.html (frames via scratchpad refframes.cjs → window.renderFrame) — technique only; ECI backgrounds kept.

- **Opening:** welcome + company card on the left (logo, exact name, verified sector · place, one verified line,
  evidence tag), the sector's 3D industry scene on the right (labelled "Industry example · sector"), 5 s.
- **Phase 0:** one framing caption (NOT an AI-powered company / measurable outcomes); the question is written as the
  stage title steps aside; the road draws in 1 s; outcomes are numbered glass tiles with thin line icons (no rings or
  pulses), one restrained amber highlight.
- **Phase 1:** `systemsShot()` — each data source is drawn as the application it is (`sysKind`: ERP table, CRM
  contact, finance chart, inventory bins, quality control chart, telemetry signal, fleet map, work-order list, code,
  mail/tickets, documents), each holding the same "Customer · address" record in its own version, with ≠ conflict
  links; on "lake" they move aside and feed four translucent isometric planes (Ingest · Clean & match · Govern &
  secure · Serve) and one agreed version comes out. The separate "standardise" shot is folded into step 2: three named
  team workflows converge into one agreed process.
