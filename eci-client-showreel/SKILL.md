---
name: eci-client-showreel
description: Rebrand the ECI app for a prospective client company and make a ~3-minute, showreel-quality motion-graphics film introducing ECI to them (voice-over, synthesised score, real rebranded screens, 1080p60 master plus a shareable copy). Use this whenever the owner gives a company website and asks to "rebrand ECI", "make a video/film/showreel for <company>", "introduce ECI to <company>", or asks for changes, a v2, or a shareable copy of one of these client films, even if they only mention one half (just the rebrand, or just the video) or phrase it casually ("do the same for this company", "like the Magna one").
---

# ECI client rebrand + showreel

The owner pitches ECI (their enterprise AI workspace) to companies. For each prospect they want two things: the ECI app
wearing the prospect's brand on its own branch, and a film that shows how ECI fits that company's actual work. Done
for LMW, Pricol, CRI, Magna (foundry) and Avyana Health (wellness clinic). The film is code-rendered motion graphics:
canvas scenes driven by one clock, rendered headless to MP4. It is the owner's showreel, so it must look crafted, not
templated.

Read `references/film-engine.md` before touching film code: it covers the engine API, the timeline format and the
traps that cost hours last time.

## House rules that shape everything

- **Git:** create the new branch (the owner asks for it), but never commit, push, stash, reset or discard. Rebrand
  changes stay in the working tree. Film folders under `launch-film/` are untracked; leave them that way.
- **Scope:** only what was asked. A request for changes to a finished film means a **new copy** (`<client>-v2/`),
  never editing the delivered one. Verify the delivered files are untouched with `sha1sum` before and after.
- **Secrets:** never edit `.env`, never start the backend against it. Screens come from the built frontend with every
  `/api` call mocked.
- **Owner preference:** answer short and plain; give progress lines during long work ("doing X, next Y").
- **Truthfulness:** use only facts the client's site states. No invented founding years, headcounts, certifications.
  Story data (patients, part numbers, figures) is illustrative and labelled so in the README; sample documents carry
  "SAMPLE — FOR DEMONSTRATION".
- **Labels change, identifiers don't:** product name, colours, logo and copy change; routes, storage keys, `ECI_*` env
  names, `/api/orion/*` and CSS class names stay.

## Workflow

### 1. Branch and research (≈10 min)
1. `git status`; if clean, `git switch -c rebrand/<client> main`. If dirty, ask first.
2. WebFetch the site's home, about, products/services, infrastructure/team pages. Extract: what they make or do, the
   departments and workflows, their tagline, locations, tools they already use, public contact channels (e.g.
   WhatsApp). Note what is *not* stated so you don't invent it.
3. Find the logo URL (often in `<img>` tags or a `fplogoimages`/`wp-content/uploads` path) and download it to the
   scratchpad. Look at it.

Tell the owner in two lines what the company does and what you'll show.

### 2. Rebrand the app
1. Start from the most recent **committed** rebrand rather than from scratch: find it with
   `git log --all --oneline -- '*-REBRAND.md'` and apply its app diff to the working tree only:
   `git diff --binary main <commit> -- backend frontend cowork-desktop scripts > x.diff && git apply --binary x.diff`.
2. Rename the brand files (`<old>.css`, `<old>Art.ts`, `public/<old>-logo.svg`, `-mark.svg`, the icon script, the brand
   test, `<OLD>-REBRAND.md`), then replace the product name and the old palette everywhere in the changed files.
   Files may be CRLF: normalise before string replacement, or match line-by-line.
3. **Logo → vectors:** `node scripts/trace_logo.cjs <logo.png> <out.json> <ink hex>...` traces each logo colour into
   its own SVG path (potrace; install `potrace sharp` in a scratchpad folder). Render a preview with `fill-rule
   evenodd` and *look at it* before using it. Build: the wordmark, a square mark that works at 16 px (a single
   letter or symbol from the logo), and the full lockup. Check the mark with all paths filled in one colour (nonzero)
   so overlapping pieces don't punch holes.
4. **Colours from the logo.** The logo's ink is the brand colour; derive a darker shade for text and buttons on white
   (≥ 4.5:1 contrast; compute it), a light tint, dark-theme variants, and neutrals tinted toward the brand.
5. Rewrite the copy that carries meaning: `backend/src/branding/company.ts` (facts from the site, the work ECI should
   help with, and any domain caution, e.g. a clinic's "never diagnose or prescribe"), welcome suggestions, sign-in
   copy, export footers with the client's tagline, the mascot colours, desktop icons (run the icon script).
6. Verify: `npm run typecheck --workspace=backend`, `npm run build --workspace=frontend`,
   `npm run typecheck --workspace=cowork-desktop`, the brand test (`npx vitest run test/<client>-branding.test.ts` in
   backend). Report what passed; the full suite is not part of this.
7. Screens: `node launch-film/tools/mockshots.mjs launch-film/<client>/assets/app dark` (then `light`). Edit the
   mocked user's name/ID to fit the client. Look at the four PNGs.

### 3. Plan the film
Copy the newest client film as the template (currently `launch-film/avyana-v2/`; if it's missing on this branch,
`git show`/`git archive` it from the commit that tracks it, e.g. `6073408` has `magna-v2`). Copy `index.html`,
`src/`, `tools/`, the mascot vendor kit; not `out/`.

Rewrite the story for *this* company. The shape that has worked:

| Beat | ~sec | Purpose |
|---|---|---|
| open | 15 | logo animated in a way only this brand allows (Magna: molten metal fills the wordmark mold; Avyana: the swoosh drawn by a glowing pen), then what they do |
| their world | 20 | their real process as a line or journey, then the paperwork it scatters ("knowledge, everywhere") |
| meet ECI | 17 | the paper pulled into the brand mark, the mascot steps out, real rebranded screens |
| hero use cases ×3–4 | 12–30 each | concrete, domain-true stories: a document ECI *actually reads* (a realistic drawing, lab report…) with callouts; a workflow that crosses systems; a check saved as a Skill |
| connected systems | 12 | the software they already run, one question answered across all of it |
| trends | 13 | what the pooled data reveals (wear, utilisation, outcomes, stock) |
| Orion | 15 | voice where their people work; Tamil/Hindi dictation |
| platform | 11 | six pillars, admin oversight, their own cloud, "your data stays yours" |
| close | 15 | brand × ECI lockup, "Your own central intelligence", ECI × Nebula KnowLab |

Things the owner has asked for before and will likely want again: the real-looking document being checked (not a
toy drawing); "connects to your existing ERP/CAD/…"; trend analysis; the client's own channels (WhatsApp follow-up);
a domain's headline workflow up front (Avyana: listening to the consultation → SOAP note, treatment plan,
prescription). Avoid company-history lines ("since 1995") unless asked.

Make realistic sample documents with a small SVG→PNG generator in the film's `tools/` (see `drawing.mjs` in magna-v2,
`labreport.mjs` in avyana): proper layout, units, references, a title block, and the sample label. Keep the row
coordinates in one place so scene callouts land on the right lines.

### 4. Voice-over
Write `vo-script.json` (`[{text, say?}]`; `text` is the subtitle, `say` the pronunciation): spell acronyms as letters
("E C I", "I V", "H B A one C"), say "artificial intelligence" rather than "AI" (Kokoro mispronounces it), use commas
for breath. Generate with `scripts/vo.mjs` (Kokoro `af_heart`, `kokoro-js@1.2.1`; copy it into a scratchpad folder,
`npm i kokoro-js@1.2.1`, run `FILMDIR=<film>/ node vo.mjs`). It writes `out/vo/NN.wav` and `src/vo.js` with
durations; run in the background (~2 min). Fit scene lengths to the measured durations: each line must end before the
next starts and before its scene ends.

### 5. Build, look, fix
Write scenes (`references/film-engine.md`), then render stills:
`FILM=<client> node tools/still.mjs <name> <t1> <t2> …` from `launch-film/`, 6–9 times per sheet, and **look at every
sheet**. Typical fixes: text under the subtitle band (keep content above y≈940), the highlight colour starting
mid-word, cards visible too briefly, phone/overlay clipping. Check every scene before rendering.

### 6. Score, render, share copy
From `launch-film/`:
```
FILM=<client> node tools/score.mjs
ffmpeg -i <client>/out/mix.wav -af loudnorm=I=-15:TP=-1.0:LRA=11 -ar 48000 <client>/out/mix-norm.wav
FILM=<client> DUR=<dur> AUDIO=out/mix-norm.wav OUT=<Client>-ECI-Film.mp4 node tools/render.mjs 3   # background, ~7 min
```
`DUR` **must be a multiple of 10** (the renderer drops a partial last chunk; a 218 s film came out 210 s). Pad the
close scene if needed. Delete `out/chunks` after changing scenes, except when only the tail changed.

Then `bash scripts/share_copy.sh <master.mp4>`: 1080p30, CRF 23, AAC 160k, faststart, and it prints checksums
proving the master is unchanged. Check the share copy's duration with ffprobe and pull a frame from near the end.

### 7. Hand-off
Write the film `README.md` (scene table with times, what is illustrative, rebuild commands), the repo-root
`<CLIENT>-REBRAND.md`, and a memory entry. Report to the owner briefly: the files with size and length, what each
scene shows, what you verified (stills, checksums, typecheck/build) and what you didn't (e.g. not watched with
sound), and any open point (e.g. "swap in a real drawing if they share one").
