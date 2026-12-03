# NEBULA ECI — Round 12: presentation refinements, Kokoro voice, identification flow (2026-12-03)

**How this was tested.**
- Every result below comes from pytest and headless Chrome on this development PC, against a scratch backend (:8001)
  and a test Vite (:5175). Your :5173 and :8000 were not used.
- The microphone and camera were simulated:
  - **Voice:** a recorded clip played as Chrome's fake microphone.
  - **Camera:** a synthetic badge video played as Chrome's fake camera.
- **No physical display PC, real microphone, real camera or speaker was used.**

**What was not touched.** Nothing was committed or pushed. No data, asset, cache, saved presentation or record was
deleted. No library was installed.

| Item | Status |
|---|---|
| 1. Overlapping elements (Phases 2, 3, 4, and all seven phases checked) | Done |
| 2. Kokoro female voice | Restored: af_sarah, every caption spoken, timings unchanged |
| 3. Unknown company → sector selection (typed, voice, camera) | Done |
| 4. Input → sector transition | Removed |
| 5. Tunnel transition: exit → clear → tunnel → reveal | Done, all stage hand-overs |
| 6. Homepage palette from the PDF | **Your decision needed** (section 6): the homepage already uses exactly the PDF's ten colours |
| 7. Routes, LAN, six PCs | Verified (headless) |

---

## 1. Overlapping elements

### How the phases were inspected

I added a layout check to the film lab that runs the real renderer and records every piece of text, and every solid
object, in drawing order. Solid objects are documents, cards, panels, chips, the ECI windows and Neb. The check then
reports four problems:
- text that a later object covers;
- text on text;
- text straddling the edge of a card or document;
- text outside the frame.

It runs over all **66 sector and sub-sector plans × all seven phases**, every 0.5 s.

| Run | Frames checked | Problems |
|---|---|---|
| Before (start of round, every 1 s) | 10,890 | **2,903** in 1,317 frames |
| After (final code, every 0.5 s) | 21,780 | **261** in 214 frames (1 %), of which about half are not real (below) |

What the 261 remaining reports are:

| Reports | Where | What it is |
|---|---|---|
| 88 | Phase 4 work document; Phase 5 hand-off document | **Not real.** The document is drawn clipped behind the card or tag, and the check cannot see clipping. Verified on screen: "MAINTENANCE" and "Owner" stay readable. |
| 106 | Phase 5 hand-off label (46 plans) | The moving label touches its own document or, in 20 plans, the operations window's lower edge for about 1 s as the work leaves the hub. Readable, but tight. |
| 57 | Phase 2 | Documents briefly crossing each other or a field name while they fly into ECI (about 1 s). |
| 10 | Phase 3 | The reading page during its 0.4 s fade-in, or as it shrinks back into the window. |

Phase 1, Phase 6 and the Welcome: no reports.

### What was wrong and how it was fixed

All fixes use measured positions from the layout itself. Nothing important is hidden. The only size change is the
Phase 4 work document while it moves with the agent: its width went from 120 to 104 design pixels.

| Phase | Problem (all 66 plans unless noted) | Fix |
|---|---|---|
| 2 · knowledge graph | The traced source document sat on the headline and on a field label ("Drawing revision"; "Raw lot" in agro-processing). | `traceSpot` searches the frame for the nearest place where the page and its "Source" line cover no field label, system node, link, ECI or headline, and where the trace to its field crosses no name. |
| 2 | Full-size documents crossed field labels while flying into ECI. | They shrink as soon as they leave their place. |
| 3 · assistant | Neb floated between the reading document and the ECI window. | Neb now lives **inside the ECI window**. It stands in the empty conversation area and waves as the workspace opens. When the question is sent, it shrinks into the assistant's reply line and the answer takes its place. It is clipped to the window, so it never floats outside it. |
| 3 | The reading document covered the "person asking" label. | The page is placed clear of that label, measured from the label as drawn. |
| 3 (39 plans) | Long team names ran the chip row off the window and off the screen. | The chips step down in size, then wrap onto a second row. |
| 3 (27 plans) | The "person asking" label appeared on the big stage title. | It appears once the title has stepped aside. |
| 3 (6 plans) | A long supporting line ran under the ECI window. | It wraps onto two lines. |
| 4 · workflow | The work document covered the last card's text ("Order spare parts"). | The document rides beside the agent, in the clearest place measured against every station card, the approval checkpoint and its stamp, the plant readings, the right column and the answer card. It glides between places, with a thin tether to its agent, and passes *behind* cards, never over their text. |
| 4 (52 plans) | The 3D plant and its readings appeared under the big title. | They appear once the title has stepped aside. |
| 5 · operations | The agent network appeared under the big title. | The same rule: it waits for the title to step aside. |
| 5 | The moving hand-off document and its label crossed the operations window, the lane tags and the footer label. | The document passes behind the window, tags and owners. Its label takes the clearest of nine positions. |
| Welcome (all long sector names) | A long sector name ran out of the card into the industry scene's labels. | It stays on one line when it fits at 34 px or more, as before; otherwise it wraps onto two lines inside the card. |
| All stages | At each stage's end, the gateway label ("Stage 4 · …") appeared on content that was still visible. | Fixed by the new transition (section 5). |

**Evidence** (`docs/round12/`, same plan and same instant, before and after):
- `phase2_traced_source.jpg`
- `phase3_assistant.jpg`
- `phase3_neb_and_chips.jpg`
- `phase4_workflow.jpg`
- `phase5_title_and_network.jpg`
- `phase3_long_subtitle.jpg`
- `welcome_long_sector_name.jpg`

**Display sizes.** The film is drawn on one 1920 × 1080 design canvas and scaled as a whole, so collisions do not
depend on the screen size. On the kiosk film page, at 1366 × 768, 1920 × 1080 and 2560 × 1440:
- the film keeps 16:9;
- the caption box sits below it;
- the page never scrolls sideways.

All three sizes passed.

## 2. Kokoro female voice

### What was restored

The original narrator, exactly as configured before the presentation became caption-only (30 Nov):

| Setting | Value |
|---|---|
| Engine | Kokoro ONNX (`kokoro_onnx`), local, free |
| Model | `storage/models/kokoro/kokoro-v1.0-timed.onnx`: the same Kokoro v1.0 weights with word timings; falls back to `kokoro-v1.0.onnx` |
| Voices file | `voices-v1.0.bin` |
| Voice | **`af_sarah`** (American English, female) |
| Pace / language | 1.15× (`DEFAULT_SPEED`), `en-us` |
| Pronunciations | Unchanged (`PRONUNCIATION_OVERRIDES`; ECI read as letters, "KnowLab" as "No Lab") |
| Settings | `FILM_NARRATION=true` and `FILM_NARRATION_VOICE=af_sarah` (`backend/app/core/config.py`) |

### How it is used, without changing any timing

- **Unchanged:** caption text, caption start times, stage lengths (35 / 27 × 5 = 170 s; 20 + 15 + 27 × 5 across the
  PCs).
- **One clip per caption line:** each caption line is spoken by af_sarah as its own clip, starting when the line
  appears. The film's existing clock places every clip; the voice never drives or delays the film.
- **Pre-recorded:** all clips are recorded in advance (`backend/scripts/prepare_presentations.py`):
  - 14,911 captions across 66 sector plans and every listed company;
  - 1,764 distinct recordings, cached by text in `storage/processed/tts_cache`;
  - report: `storage/processed/presentation_voice_report.json`.
  - A visitor's own lines are recorded when their presentation is prepared (about 1 s per line). The film waits up to
    8 s for its first stage's lines.
- **Long lines:** a line that would outlast its caption is recorded again slightly faster, capped at 1.35×, in the
  same voice. That applies to 388 lines, nearly all long company names. Twenty-eight lines are still longer than their
  slot at 1.35×; they are extreme legal names in the Welcome greeting. There, the next line waits for the previous
  one, so lines never overlap.
- **No overlaps or voice mixing:**
  - one clip at a time;
  - every clip stops on a phase change, a pause, or leaving the film;
  - the laptop stops speaking at 20 s, where PC1 takes over;
  - PC1 speaks only from 20 s;
  - music ducks under the voice;
  - mute covers both.
- **Failures:** a clip that cannot be made or loaded is shown as its caption without sound. It is **never replaced by
  another voice**; the film no longer uses the browser-voice fallback. Two lines in a non-Latin script are shown
  without voice rather than mispronounced.

### Tested on the actual audio, not the setting

- **Waveform match:** a recorded clip correlates above 0.98 with a fresh af_sarah rendering of the same line, and
  below 0.6 with another Kokoro voice (af_bella) (`backend/tests/test_round12_narration.py`).
- **Kiosk playback (headless browser):** 14 clips played across the Welcome, Phases 0–2 and the start of Phase 3.
  - Every played file's own record says af_sarah, and every one downloaded as a WAV.
  - No line started before the previous one ended.
  - Clip starts matched caption starts to within 0.02–0.3 s; for example, the Phase 1 line at 19.68 s against its
    19.7 s caption.
- **Six-PC route:** the laptop spoke only Phase 0 lines and PC1 only Phase 1 lines, including after PC1 was refreshed.

The kiosk's identification prompts ("Say your company name", "Which sector…") already used Kokoro af_sarah and are
unchanged.

## 3. Unknown company names → industry choice

| Input | Listed company | Not listed |
|---|---|---|
| Typed (homepage search, full search screen, camera-screen search box) | Enter → the existing confirmation screen | Enter → **straight to sector selection**, name kept. The empty-results line says so. |
| Voice ("Say your company") | Existing confirmation step | The name as heard is kept and the visitor goes on to sector selection: after 1.5 s, or after 5 s when similar listed names are shown to tap. |
| Camera | Existing recognition and confirmation | A company name read on the badge is offered as "Continue as “…”". Only lines with a company word (Ltd, Pvt, Industries, Technologies…) are offered, so a person's name never is. Duplicate misreadings are dropped. Without a readable name, the manual and voice options are unchanged. |

**On the sector screen:**
- It says "“Name” is not in our company directory yet…".
- After sector and sub-sector, **the presentation starts with that name**. There is no second name step, only a small
  "Change name" link for a misheard name.
- The name is shown as given and labelled not verified. Nothing is saved to the company directory; a test checks that
  the directory is unchanged and that the name does not resolve afterwards.
- **Explore by industry** (no company) is unchanged: sector, then sub-sector, then an optional name or "Continue
  without a name".

Evidence: `docs/round12/identification_flows.jpg`.

## 4. Input → sector selection transition

- **Removed:** the full-screen iris wipe that played between the input screen and sector selection.
- **Faster:** the sector screen also no longer waits for a new session to be opened; that now happens in the
  background. Measured: Enter → sector screen in 41–82 ms, 0 wipes.
- **Kept:** the existing wipe into the confirmation screen for listed companies, since you asked only about the
  sector screen.

## 5. Tunnel transition: exit → clear → tunnel → reveal

The sequence now runs entirely within each stage's existing 0.8 s rest after its last caption, plus the existing
1.0 s gateway cut. No phase, narration or caption time changed.

1. The stage's content plays to the end of its last caption.
2. Everything on the stage fades out together in 0.35 s: headings, cards, documents, graphics, the sector
   illustration and the caption. Content is drawn as its own layer, so nothing can stay behind.
3. The stage is empty: only the sky and landscape remain.
4. Only then does the gateway open (0.4 s), followed by the 1.0 s gateway cut.
5. The next stage's illustration and content appear once the cut is complete (0.35 s).

The Welcome → Phase 0 cut inside the first stage follows the same order. The last stage (Phase 6) has no outgoing
transition and is unchanged. Verified frame by frame, and on the six-PC route.

Evidence: `docs/round12/transition_sequence.jpg`.

## 6. Homepage colour palette: your decision needed

**The PDF's ten colours, as listed in it:**
- **Top row:** `#335a64`, `#bdd1cf`, `#686779`, `#3f1932`, `#a63826`
- **Bottom row:** `#c9c1be`, `#9ca4a6`, `#c7a699`, `#592d58`, `#7a232e`

**Finding.** The homepage already uses exactly these colours. They are wired into the app's design tokens in
`frontend/src/index.css` (`--nb-*`), `tailwind.config.js` (`nebula-*`) and `CineKit.tsx` (`CINE`):

| Homepage token | Used for | Value | From the PDF? |
|---|---|---|---|
| `CINE.copperDeep` / `nebula-rust` | Primary button ("Scan badge") | `#a63826` | Yes, top row |
| `nebula-crimson` | Primary button hover | `#7a232e` | Yes, bottom row |
| `CINE.copper` / blush | Accent words, kickers, borders | `#c7a699` | Yes, bottom row |
| `CINE.teal` | Path graphic start, focus | `#335a64` | Yes, top row |
| `CINE.plum` / wine | Path graphic middle | `#592d58` | Yes, bottom row |
| `CINE.sage` | Discover ECI accent, "verified" | `#bdd1cf` | Yes, top row |
| `CINE.dim` / cool grey | Secondary text | `#9ca4a6` | Yes, bottom row |
| `CINE.warm` / warm grey | Demonstration chips text | `#c9c1be` | Yes, bottom row |
| `CINE.slate` | Motto | `#686779` | Yes, top row |
| `nebula-plum` | Dark plum (defined, not used on the homepage) | `#3f1932` | Yes, top row |
| `CINE.bg` / `--nb-bg` | Page background | `#0e0b0d` | **No**: derived near-black |
| `CINE.bg2` / `--nb-surface` | Cards and panels | `#171215` | **No**: derived |
| `CINE.ink` / `--nb-ink` | Main text | `#f3efed` | **No**: derived |

**Why nothing was changed.** The PDF gives the colours but not their roles: which is the background, the surface,
the text or the accent. The only non-PDF values are the three derived neutrals above. Replacing them means choosing
roles the PDF does not state, which your brief says not to guess. The same tokens also colour the presentation,
admin, employee and display screens, so any change must be scoped to the homepage alone, which I can do. Please
choose one option:

- **A. Keep it as is.** It is already PDF-only, apart from the three neutrals.
- **B. Plum stage.** Homepage background `#3f1932`, cards `#592d58`, text `#c9c1be`; other roles unchanged.
- **C. Teal stage.** Homepage background `#335a64`, cards `#686779`, text `#bdd1cf`; other roles unchanged.
- **D. Your own role assignment** (e.g. which swatch is primary).

Any option applies to the homepage only.

**Seen while checking (not changed, outside a colour-only task).** The Discover ECI and Explore Industries tiles'
icons overlap their small headings at 1920 × 1080.

## 7. Routes, LAN and the six PCs

All ten routes were loaded through localhost and through this PC's LAN address (`192.168.11.243:5175`):
`/`, `/controller`, `/display/phase-1` … `/display/phase-6`, `/employee` and `/kiosk`.

| Check | Result |
|---|---|
| Each route renders, with no page errors | 20/20 (10 routes × 2 hosts) |
| API calls and WebSocket go to the page's own host (no hard-coded address) | 20/20 |
| Six display PCs registered, PC k = Phase k | Pass |
| Visitor from the laptop reaches PC1; PC1 refreshed mid-presentation keeps that visitor and continues | Pass (t 23.46 → 24.01 s, same session) |
| No other display shows that visitor | Pass |

- **Configuration:** no LAN, port, API or WebSocket setting was changed. Vite's existing `host: true` serves the LAN.
- **Six-PC end-to-end** (`pipeline6`): 22/22.
  - The timeline is 20 + 15 + 27 × 5, total 170 s.
  - Four visitors ran concurrently.
  - Every visitor went through phases 0–6 in order, at full length.
  - The contact form opened on PC6 for the right visitor.
  - There were no page errors and no failed show API calls.

## 8. Regression tests

| Suite | Result |
|---|---|
| Backend pytest (whole suite) | **576 passed, 0 failed** |
| New `test_round12_narration.py`: voice settings, clips per caption at their starts, timings unchanged, switch-off, recorded files are af_sarah (waveform match), faster pace capped, non-Latin lines silent, unknown company not saved | 8/8 |
| Frontend type check / production build | Pass / pass, no size warning |
| Identification e2e (typed, voice, camera, verified company, general visitor, no wipe) | 13/13 |
| Narration playback e2e (kiosk) | 6/6 |
| Routes + refresh + voice hand-over | 27/27 |
| Six-PC e2e (`pipeline6`) | 22/22 |
| Layout check, 66 plans × 7 phases | see section 1 |

During the round, one existing test (`test_narration_view_is_light_and_complete`) failed because the narration view
gained the voice fields. The fields are now included only for presentations that have them, and the test passes
unchanged.

## 9. Files changed this round

**Backend:**
- `app/core/config.py`: narration settings.
- `app/services/film_timeline_service.py`:
  - caption clips per scene;
  - `voice_clip` (af_sarah, fitted pace) and `_voice_timeline`;
  - lighter narration view.
- `scripts/prepare_presentations.py`: pre-records every caption line and reports the fit.
- `tests/test_round12_narration.py`: new.

**Frontend, film:**
- `components/film/cinema/levels.ts`:
  - measured placement (`clearSpot`, `traceSpot`, `stationBox`);
  - the Phase 2–5 and Welcome fixes;
  - the exit → clear → tunnel → reveal layering (`staged`, `layered`).
- `components/film/cinema/core.ts`, `eciUI.ts`: layout-audit marks (inactive in the exhibition).
- `components/film/cinema/types.ts`: `bgOnly`, `noGate`.
- `components/film/core/soundEngine.ts`: narration clip player.
- `components/film/ECIShowreelEngine.tsx`: places the clips on the film clock; the last caption clears before the
  tunnel.
- `components/home/FilmPreparationScreen.tsx`: waits up to 8 s for the first stage's lines.
- `multiscreen/link.ts`, `multiscreen/ControllerFilm.tsx`: the laptop's speaking part ends at 20 s.
- `filmLab.ts`: layout check.
- `types/visitor.ts`, `services/api.ts`: voice clip types.

**Frontend, identification:**
- `App.tsx`: no wipe into sector selection; opens at once.
- `components/home/HomeSearch.tsx`
- `components/screens/CompanySearchScreen.tsx`
- `components/screens/VoiceIdentificationModal.tsx`
- `components/screens/CameraRecognitionScreen.tsx`
- `components/screens/SectorSelectionScreen.tsx`

**Docs:** this report and `docs/round12/*.jpg`.

## 10. Remaining limitations

- **Short layout overlaps (section 1):** documents crossing each other while they fly into ECI in Phase 2 (about
  1 s), and the Phase 5 hand-off label touching the operations window's edge in 20 plans (about 1 s).
- **Long legal names:** 28 Welcome lines with very long names are longer than their caption even at 1.35×. The next
  line starts just after them, by up to a few seconds in the most extreme cases.
- **Speech recognition is unchanged:** a misheard name is kept as heard; the visitor can correct it with "Change name".
- **Camera:** only a printed name with a company word is offered; plain names (e.g. "Zentrix") need voice or typing.
- **Pre-existing, not changed:**
  - `frontend/src/components/film/cinema/footage.ts` line 37 contains a stray control character in a regular
    expression. It is in the committed version, and footage is unused.
  - The prepare script writes an empty `master_presentation_report.json` (a generated, git-ignored file), as the
    caption-only version already did.
- **Requires physical testing:**
  - the voice level and clarity on the real speakers, and its balance with the music;
  - the 20 s laptop → PC1 hand-over in the hall;
  - real microphones and cameras (identification);
  - legibility from visitor distance;
  - `docs/PHYSICAL_ACCEPTANCE_CHECKLIST.md`.
