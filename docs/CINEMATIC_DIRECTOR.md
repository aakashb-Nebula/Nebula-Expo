# ECI company film: Presentation Director and canvas film engine

Engineers working on the company-specific ECI film. This explains how the film is planned, rendered and
checked, and why it is built this way.

## 1. What changed and why

**Before.** `ECIShowreelEngine` played 14 fixed React/DOM scenes, picked by index. Each scene was a card grid
under a CSS tilt. Several things were hard-coded for every company:

- the pump-casing drawing in Phase 2;
- "SAP / SCADA / AutoCAD" data feeds;
- "LATENCY 14ms", "±0.02mm" and "100% parameter verified";
- narration that stated generic problems as fact ("downstream stations pause", "definitively resolved").

It ignored the enrichment data and the real logos, and nothing could render a frame for inspection.

**Now.** The film is planned, then rendered:

```
company facts (DB + enrichment) ─► Presentation Director (backend) ─► film plan (JSON, variable length)
                                                                     │
                     Kokoro narration per scene (film_timeline_service) ◄┘
                                                                     │
          FilmStage canvas (frontend) ─► renderFilmFrame(sceneIdx, t) ─► live player · film lab · stills
```

What carried over from the reference showreel (`eci-client-showreel/`):

- one clock and one pure `renderFrame`, used for both playback and inspection;
- scenes drawn in code on a 1920×1080 canvas;
- a logo reveal and a transition specific to each brand;
- brand colour taken from the logo;
- a sample document that ECI reads, with callouts;
- a habit of inspecting contact sheets before shipping.

The client branding and story of the reference were not copied.

## 2. Backend: `app/services/presentation_director/`

Each "skill" is an internal Python module. Claude Code Skills do not run inside the app, so they are not used here.

| Module | Skill | Role |
|---|---|---|
| `facts.py` | Company Intelligence Interpretation | One evidence-aware view of the company. Products and operations appear only for verified identities. Slogans and navigation labels are filtered out. Unverified companies have their opportunities downgraded to illustrative. |
| `worlds.py` | Domain Visual Direction | Chooses one of 15 visual worlds by keyword scoring over facts, falling back to the selected domain. Also sets the reveal style, signature transition, colour grade and score mood. |
| `lexicon.py` | Industry Storytelling | Roles, places, records, systems and document types for each world. This is used only as labelled context, never as company fact. |
| `director.py` | Scene Planning · Camera · Motion · Narration Writing · Pain-point framing | Decides which scenes exist and writes the plan fields for each one (purpose, narrative, visual concept, composition, camera, elements, animation, typography, transition, narration, duration, evidence level, industry context, payload, sound cues). |
| `qa.py` | Cinematic QA | Removes sentences or on-screen items that contain figures not found in the sourced facts. Rejects absolutes such as "guarantee", "zero risk" and "%". Checks evidence qualifiers, pacing and camera repetition. |
| `assets.py` | Visual Asset Generation | Optional keyframe plates, cached per company. The default provider is `none`. |

### How the scene list adapts

| Data level | Scenes |
|---|---|
| Rich (verified, with products or operations) | 17: identity → their world → business in motion → opportunity → ECI enters → Phases 0–6 (one distinct scene each) → connected intelligence → Orion voice → platform → transformation finale → end card |
| Limited (identity not verified) | 16, with no "business in motion". The world is labelled "Industry context". Every phase is tagged illustrative. |
| No public information | 9. The opportunity becomes an open question. Phases without company content merge into one framework path. There is no finale, because there is no "before" to transform. |

### Evidence on screen

Every scene shows its evidence level as a chip:

- From public records
- Confirmed · public source
- Inferred from public information
- Illustrative
- Industry context
- ECI framework
- Identity not verified

The Phase 0 board shows "how often" and "time spent" as open fields that are measured in the session, never as values. The finale reads "measured against the Phase 0 baseline" and shows no numbers.

## 3. Frontend: `src/components/film/cinema/`

| File | Contents |
|---|---|
| `core.ts` | Clock, easing, colour, typography (kinetic text, labels, wrap), shapes, line icons, atmosphere, grain, vignette |
| `footage.ts` | Industry footage reel: picks, preloads, cuts and credits real clips per company (see §11) |
| `worlds.ts` | Not used by the films any more. Procedural line-art worlds: fluid, foundry, machining, textile, electrical, healthcare, software, logistics, agri, construction, retail, hospitality/education, enterprise. Each has `real`, `wire` (twin) and `scatter` modes and returns anchor points where real product names are placed. |
| `brand.ts` | Loads the real logo, takes the brand colour from its ink, and runs one restrained light reveal for every company |
| `eciUI.ts` | ECI interfaces drawn in code: workspace window wearing the company accent, chat, source chips, callouts, sample documents marked "SAMPLE — FOR DEMONSTRATION" |
| `scenes.ts` | One renderer per scene kind |
| `renderer.ts` | Compositor: camera move, incoming transition (dissolve, push, tracking cross, dip, light; plan names map onto these), HUD with evidence chip, grain |
| `FilmStage.tsx` | React host. Loads assets, draws every frame, fires plan cues and plays a quiet mood-based score bed (`soundEngine.playCue` / `startScore`) |

`ECIShowreelEngine` uses `FilmStage` when `film_timeline.plan` is present, and accepts any scene count. Otherwise
the legacy 14-scene renderer runs unchanged. The engine keeps everything else as it was: the visitor flow, the
narration player, controls, captions and the hand-off to engagement.

Engine fix: a muted film, or one with missing narration audio, used to end each scene after 0.5 s. Each scene now
holds for its narration length.

New route `api/v1/media.py`:

- `/api/v1/storage/logo/<path>` serves the logo URLs the presentation already emitted (previously a 404), cached on disk;
- `/api/v1/visitor/film-asset/<path>` serves cached keyframes.

## 4. Seeing the film

```bash
# from backend/
.venv/Scripts/python.exe scripts/export_film_plans.py            # 9 reference companies -> frontend/film-lab/plans
# from frontend/ (with `npm run dev`)
#   http://localhost:5173/film-lab.html          player for any exported plan (Space = play)
#   http://localhost:5173/film-lab-engine.html   the real ECIShowreelEngine with a plan
node scripts/film_stills.cjs <outDir> cri-pumps bks-fabrics       # contact sheets (PER_SCENE, COLS, SCENES env)
```

Rendering costs about 4–7 ms per frame in headless Chrome.

## 5. open-generative-ai: evaluation and decision

- **What it is.** An MIT-licensed Next.js/Electron studio. Cloud generation goes only through the Muapi.ai API, which needs an API key. The README does not state pricing or rate limits.
- **Capabilities.** Image, image-to-image, text-to-video, image-to-video (start frame), lip sync and node workflows.
- **Free and local options.** Bundled sd.cpp handles images only. Wan2GP handles video but needs an NVIDIA or AMD GPU. This machine has an RTX 5050 with 8 GB.
- **Decision.** Not a dependency. The film must not require any paid or hosted generation. `assets.py` defines an optional, cached keyframe hook:
  - default: `FILM_ASSET_PROVIDER=none`;
  - local SD WebUI: `FILM_ASSET_PROVIDER=local_a1111` plus `FILM_ASSET_ENDPOINT`.
  
  Prompts are built from the plan and contain no text, logos or faces. Plates are cached per company and prompt, and drawn as a graded background under the procedural layers. Hosted providers (Muapi) need explicit approval before being wired in. The plate path has **not** been exercised with a real generated image yet.

## 6. Home page, genuine ECI identity and the direct flow

- **Visitor flow.** `WELCOME` now renders `components/home/HomeScreen` with:
  - Explore your organisation (camera, voice, search, demo chips);
  - About NEBULA (`AboutNebulaScreen`);
  - Discover ECI (`DiscoverEciScreen`, which plays `public/eci.mp4`);
  - Explore Industries: the existing `DomainSelectionScreen` and `DomainFilmScreen` with `standalone`.

  Confirming a company calls `selectDomain`, then goes to `FILM_PREP` (`FilmPreparationScreen` polls `/presentation/status`) and on to `PRESENTATION`. The domain videos are no longer on this path. `COMPANY_INTRO` and the company-mode domain screens are still in the code but unreachable.
- **Content sources.** `src/content/nebulaContent.ts` quotes the official site export (`backend/storage/source_documents/Nebula Website Redesign v1 copy.html`) and the ECI repo verbatim. The event photos and the founder portrait were extracted from that HTML into `public/nebula/`.
- **ECI assets** (from github.com/ramdarshan-nebulaknowlab/nebula-eci) are in `public/eci/`:
  - brand orb and icon;
  - `models/RobotExpressive.glb` (CC0);
  - pre-rendered mascot poses in `mascot/*.png`, which can be regenerated with `scripts/render_mascot.cjs`. three.js is a dev dependency only.

  ORION's orb is ported from ECI's `ReactorOrb.tsx`. There are two versions: `components/eci/OrionOrb.tsx` (DOM) and `cinema/eciUI.ts` (canvas).
- **In the film.** `cinema/eciUI.ts` and `cinema/eciContent.ts` draw the real Workbench structure: the WORK·ECI·LEARN·ORION switcher, the sidebar labels, "From your organization", the composer with Build Mode, tool steps and result cards. The content changes with the industry world. Samples are always marked SAMPLE, and dashboards show "—" instead of values.
- **What the repo does not have.** There are no Workbench screenshots and nothing that says what "ECI" stands for. The Phase 0–6 text comes from the NEBULA site.

## 7. Neb, the NEBULA guide, and the shared cinematic UI

- **Character.** `src/mascot/neb.ts` holds one pure Canvas2D renderer, `drawNeb`, with 13 states: idle, greeting, listening, thinking, speaking, explaining, pointing, acknowledging, discovering, working, success, error, goodbye.
  - Gestures are made once and then rest: `poseFor(state, t, talk, age)` takes the seconds since the state began. Idle is breathing, blinking and eye movement only. No dancing, bouncing, waving loops or celebration.
  - `NebController` blends between states over 0.6 s.
  - The chest badge is the official emblem (`public/nebula/emblem-badge.png`, an alpha crop of `nebula-emblem.png`).
  - The waist orbit ring uses the emblem's colours.
  - The same renderer is used by:
    - `NebulaMascot.tsx` (DOM canvas, DPR-aware, pauses when off-screen);
    - the films (`cinema/eciUI.ts → mascot()`, with pose names mapped to states). The old RobotExpressive sprites are no longer loaded.
  - Lab page: `http://localhost:5173/mascot-lab.html?size=340` (`&mode=strip&to=greeting` for a transition, `&mode=live`).
- **Lip sync.** `mascot/lipSync.ts` fetches the WAV that is playing, decodes it offline into a 20 ms loudness envelope, and samples it at `audio.currentTime`. It never re-routes the element. With Web Speech as the fallback, the mouth moves procedurally, and only while audio is playing.
- **Assistant.** `src/assistant/`:
  - `assistantBus.ts`: the app emits facts (camera, search, company selected, film prep, film scene and state). The app registers an `AppBridge`, and the film engine registers `FilmControls`.
  - `actions.ts`: the only way Neb acts. Each action has a permission class, the screens it may run on, and preconditions, and it calls the existing handlers or APIs. The calls are `company/search`, `company/confirm` + `domain/select`, `/qa` and `/feedback`.
  - Nothing runs on Neb's own initiative. There is no delete or edit of company data.
  - Every executed call appears in the panel's "What Neb did" log.
  - `intents.ts`: rule-based parsing. Anything unrecognised becomes a question, never an action.
  - `knowledge.ts`: answers built only from `content/nebulaContent.ts`.
  - `NebulaAssistant.tsx`: the dock with bubble, chips, text input, push-to-talk and feedback stars.
    - Hidden on FILM_PREP, which shows Neb full size.
    - In the film, Neb pauses the film before speaking.
    - A newer request supersedes a slower one.
- **Official name.** The ECI repo's login screen says "ECI, the Enterprise Chat Interface", so `ECI.name` uses that.
- **Cinematic UI** (`components/cinema-ui/CineKit.tsx`), from the reference showreels:
  - warm stage with one light pool, grain and vignette;
  - two-tone kinetic headline with an accent full stop;
  - mono kicker, lockup and vertical chapter rail;
  - a caption bar driven by the narration that is playing;
  - slab or iris transitions between steps (App).
  - Used on Home, About, Discover ECI, Confirmation and Film prep. The body font is Plus Jakarta Sans.
- **Audio fixes.** Each screen's opening narration used to be cancelled. App's navigation cancel ran after the new screen's own `speak()`, and `voiceService.setSessionId` stopped audio when the session arrived. The cancel is now a `useLayoutEffect`, and `setSessionId` no longer stops audio.
- **Feedback payload.** `visitorApi.submitFeedback` now matches `VisitorFeedbackRequest` (`overall_rating`, `interest_level`, `comments`). Before this it returned 422.

## 8. Exhibition refinement (entry, palette, logos, NEBULA story)

Where this differs from the sections above, this section is current.

- **Entry.** `App.tsx` starts on the homepage (`WELCOME`); New Visitor, the end of the journey and the header logo return there. Identification starts from the homepage actions (badge, voice, search). The Neb dock (`assistant/NebulaAssistant.tsx`) is not mounted; the file and `assistantBus` remain. Neb appears in the films, film preparation and Discover ECI.
- **Palette.** The ten NEBULA colours are in `tailwind.config.js` (`nebula.*`), `index.css` (`--nb-*`) and `CineKit.tsx` (`CINE`). Only the dark stage and the light text are derived. Industry worlds (`worlds.py` grades, `worlds.ts`) use the same ten colours; company films keep the accent taken from the company's logo.
- **Logos.** `services/logo_policy.py` reads `storage/processed/logo_audit/logo_audit.json` and shows only `ok` logos. Everything else gets a name treatment (`cinema-ui/CompanyLogo.tsx`). Supabase is not modified. Without the audit file, film logos are shown as stored.
- **NEBULA content.** `presentation_director/nebula_site.py` parses the site HTML: sector intro, solutions, delivery steps and phases. New scene: `nebula_brings`. All seven phases always have a scene; `phase_path`, `connected_intelligence` and `platform_reveal` are no longer planned.
- **Original NEBULA logo.** `nebulaLogo()` in `scenes.ts` draws `public/nebula-logo.png` and is redrawn after vignette and grain (`CLEAN_MARKS`).
- **Research identity check.** `company_researcher.identity_matches` rejects research about a different organisation with a similar name.
- **Confirmation voice line.** The microphone is live there, so the spoken line must not contain a voice command word.

## 9. Film timing: one clock

- **Source of truth.** `film/filmConductor.ts` runs every scene as lead → speaking → tail. While speaking, scene time is `lead + audio.currentTime`; the scene ends on the audio element's own `ended` event; the next scene starts only when its narration is downloaded and measured. No timer guesses how long speech lasts. The conductor lives outside React, so renders, captions and mute cannot restart narration.
- **Word times.** `backend/scripts/build_timed_kokoro.py` writes `kokoro-v1.0-timed.onnx`: the installed model with its own duration predictor exposed. `kokoro_tts_service.synthesize_timed` stores the WAV and a JSON of phrases and word times; `narration_timing.py` maps phonemes to on-screen words ("E C I" → "ECI"). Without the timed model, sentences are synthesised one by one: phrase times stay exact and no word is highlighted. `backend/storage/models/` is git-ignored, so run the script once on a new kiosk.
- **Captions and picture.** `cinema/speech.ts`: `phraseAt` picks the caption; `SceneCtx.at(words, fallback)` places visuals on the words that describe them (products, stations, NEBULA steps, phase examples, next step).
- **Mouth.** `setFilmTalk` feeds Neb the loudness of the audible narration (`mascot/lipSync.ts`); it is 0 in pauses and when muted.
- **Waiting.** Background narration stays ahead of playback. If it does not, the scene holds at its lead with "Preparing the narration". Live speech is used only when no file can be had. An abandoned session's narration gives way to a newer visitor's.
- **End.** After the last `ended` event and a 2.4 s rest, `onFilmComplete` fires once and the app opens `ENGAGEMENT`, which starts with `FeedbackPanel`.

## 10. Company identification

`backend/app/services/company_directory.py` is the only rule for voice, search and camera (`GET /visitor/company/resolve`): exact name, controlled alias, unique whole-word beginning, otherwise the visitor chooses. Speech aliases (e.g. "Triveni" → Thriveni) apply to spoken input only and only to the whole utterance. Directory entries carry their Supabase record id where the name matches exactly, and that id builds the film. Voice acts on final recogniser results, never on partial ones.

## 11. Industry footage

- `frontend/scripts/footage_sources.json` lists the shots; `frontend/scripts/build_footage.py` builds `public/footage/*.mp4|jpg`, `public/footage/CREDITS.md` and `cinema/footage.json`. Sources are Wikimedia Commons files under CC0, public domain or CC BY only (BY-SA is refused by the script). Nothing is AI-generated.
- Photographs are filmed with a virtual camera using a local depth map (Depth Anything V2 small): parallax, depth of field, focus pull. `kind: twin` draws the same photograph as a survey for Phase 6.
- `footage.ts` ranks shots by the company's own words and gives each business step a shot of that kind of work. Clips are muted, follow film time and can never delay the narration; a missing clip falls back to its still, then to a plain stage.
- Every footage scene says "Representative industry footage" with author and licence. To add a clip, add a row to the sources file and rebuild.
- Rebuild needs numpy, opencv-python-headless, onnxruntime, imageio-ffmpeg and the depth model (Apache-2.0, about 99 MB, not in the repo).

## 12. Sound

- `core/soundEngine.ts` mixes music, ambience and effects under the voice with ducking and a limiter; `scripts/build_film_audio.py` renders every sound (no samples). One music source and one ambience at a time; pausing fades them, leaving stops them. The AudioContext is never suspended with live sources (that replayed the old film's music over the next film).
- Narration pace: `kokoro_tts_service.DEFAULT_SPEED`, used by every caller.

## 13. Industry films

`presentation_director/sector_film.py` + `GET /visitor/sector-film/{domain}` + `sector_*` scenes. Text is only the official site's intro, solution areas, audiences and four steps. The original NEBULA animation stays one tap away. `GET /visitor/domains` now carries the same official content.

## 14. Consent

`consent_given` defaults to false in the form and the API; a request without it is refused and nothing is stored. The kiosk saves requests; it does not book, email or send documents, and the wording says so.

## 15. Known limits

- The Kokoro voice is still one clip per scene (16 in a rich film, 3.6–4 min).
- The ECI interfaces are drawn in code. Real ECI screenshots could replace them in `eciUI.ts`.
- Footage is representative of the industry, not filmed at the visitor's company.
- Photograph-based shots have a moving camera but still subjects.

## Company-aware master presentation

The visitor journey now uses the fixed master template (`presentation_director/master_template.py`, plan `template: "master"`). See [MASTER_PRESENTATION.md](MASTER_PRESENTATION.md). The director plan above is kept for the legacy path and the film lab reference set.
