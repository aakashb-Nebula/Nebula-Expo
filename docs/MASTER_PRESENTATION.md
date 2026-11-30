# Company-aware cinematic presentation (seven scenes, six levels)

Every visitor — found by camera, voice or manual search, or choosing a sector themselves — travels the same
seven-scene journey through their own business: they arrive in its world, discover its challenge, meet NEBULA
through ECI and progress through six transformation levels (Phase 0 to Phase 6) to the connected organisation. Nothing is generated when the visitor arrives; no LLM and no cloud
service is needed for identification, the film or its narration.

## Flow

```
camera (local OCR + logo match) / voice (local Whisper) / search
        └─► POST /visitor/company/confirm ─► POST /visitor/presentation/prepare
                                                  │
              sector unknown (not found,          │ sector known
              unclassified, identity to confirm) ◄┤
              SECTOR_SELECT ── sector ─► sub-sector or "Other"
                                                  ▼
                       FILM_PREP ─► PRESENTATION (7 scenes) ─► FEEDBACK (separate screen) ─► LEAD_CAPTURE
```

## Sources

| Source | What it gives |
|---|---|
| `backend/app/content/classification.json` | the 382 companies of *NEBULA_Company_Classification_Reverified.pdf*: Section A/B = verified classification, Section C = **TENTATIVE**, unclassified = **UNKNOWN**, `identity_check` (Meiyappan Mohan); second registrations ("also #N") as aliases |
| `backend/app/content/library/playbooks.yaml` | the 58 sub-sector playbooks of *NEBULA_ECI_Subsector_Level_Painpoint_Mappings.pdf*, word for word: pain point, unstructured information, structured fields, Phase 0-6 journey |
| `backend/app/content/library/playbook_map.yaml` | which playbook(s) each classification sub-sector uses (`exact`, `grouped`, `closest`, `none`) and the name keywords that choose among a grouped sub-sector's own playbooks |
| `backend/app/content/library/sectors/*.yaml`, `common.yaml` | sector content: phase examples, operations, approved NEBULA services, Phase 0-6 definitions |
| Supabase (read-only) | verified description, products, locations and audited logo of listed companies (cached in `storage/processed/master_facts/`) |

## Storyboard: one journey, six levels

The film is a journey through the visitor's own business, not a slideshow of phases. Scene 1 arrives in the company's
world at night and discovers its challenge; scenes 2-7 are six transformation levels. The company's drawn world
(`worlds.ts`: pump stations, looms, CNC cells, mines, wards, warehouses, offices...) is the set of every level, regraded
in the level's light, so the visitor recognises their business throughout. The light itself tells the story: night →
blue hour → dawn → morning → day → sunrise. Every level opens with its title and objective, carries one visual event
timed to the narration, and ends at a gateway the camera flies through into the next level (`gatewayCut`). Drawn in
code (`frontend/src/components/film/cinema/levels.ts`); no footage, no grids, no floating cards.

| # | Level · environment | What the visitor sees (event) | Camera | Narration beat (anchor) → gateway |
|---|---|---|---|---|
| 1 | **Your world** · night, stars, the company's facility dark on the horizon | NEBULA × ECI appear in the sky, then the company's logo and name centre stage (verified details, or its true classification label); the camera tilts down into its world; the playbook's information sources light up in the world one by one, flickering, unconnected; the sub-sector challenge on a card labelled *industry context* | tilt from sky to horizon, slow push | "Welcome, …" → "a common challenge looks like this" → "NEBULA enters, through ECI": a beam from the NEBULA × ECI mark comes down and opens the first gateway |
| 2 | **Level 1 · Understand & establish** (Phase 0 + 1) · teal pre-dawn | the world as a blueprint; a plane of light surveys it and pins what it learns where it lives (goals, people, workflows, systems, challenges, constraints, outcomes); the foundation rises under it (identity, access, governance, integration, data boundaries, security) and the world lights up on solid ground | dolly in | "learns how your organisation really works" → "lay the foundation" → "the first gateway opens" |
| 3 | **Level 2 · Knowledge** · violet blue hour, the sky full of stars | the playbook's sources flicker in the world, then rise one by one as comets into ECI in the sky; the playbook's structured fields shine out as a constellation linked to ECI; Connect · Extract · Link · Trace · Permissions light along the horizon; the world below lights up | pulled back, the sky dominant | "scattered across documents" → "connects it all" → "Now, it does." |
| 4 | **Level 3 · Assistants** · rose dawn | a person in the business asks; the question travels to the real ECI assistant (light workspace window): searches, reads, answers with sources; threads lead from the answer back to where that knowledge lives in the world | push in | "stop searching, and start asking" → "every source shown" → "answers are only the beginning" |
| 5 | **Level 4 · Agents** · ember morning | an ECI agent travels a route of light across the business, station by station (the task's steps and the systems they use); it stops at an approval checkpoint until a person approves (APPROVED stamp), then completes the task | track | "agents carry out multi-step tasks" → "a person approves" → playbook journey → "every team can move together" |
| 6 | **Level 5 · Operations** · early day | team lanes run across the ground into one shared view, work flowing along them; owners, approvals, hand-offs and exceptions appear on the lanes; a trade-off where two meet, a person decides; the systems they already use connect from above | aerial pull back | "comes into view" → "become visible" → "works with the systems you already use" → "what could this tell us about tomorrow?" |
| 7 | **Level 6 · Simulation**, then the transformation · sunrise | a digital twin of the business above it, what-if paths to Scenario A/B/C from Today, with the guardrail (only with suitable data); the sun rises, the whole business connected by ECI, every level lit along the bottom; the company × ECI lock-up, built with NEBULA, next step and "Share your feedback" | rise with the sun | "explore what-if scenarios" → "every level builds on the last" → "This is the transformation NEBULA enables, through ECI." → feedback screen |

On-screen text is a few large words per moment (level titles 132 px, headlines 92 px, labels 21-32 px); the narration
carries the detail. The HUD shows the company, the journey's seven stops along the bottom (current level lit) and the
evidence level of what is on screen.

### Narration length

Every scene is 20-25 s and the film 150-170 s (target 162 s: 24 · 23 · 23.5 · 21.5 · 23 · 21.5 · 24). Each scene is
composed from a few alternative wordings (`master_template.fit`): the richest wording whose spoken length lies in
20-25 s and nearest the scene's target wins. Lengths come from the measured Kokoro recordings
(`content/narration_seconds.json`) and, before a recording exists, from an estimate fitted on 617 recordings;
`prepare_presentations.py` repeats plan → record → measure until every narration in use measures inside 20-25 s.
Playbook pains and sector examples are never cut mid-sentence; a scene drops an optional sentence instead.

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

## Narration ↔ picture synchronisation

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
