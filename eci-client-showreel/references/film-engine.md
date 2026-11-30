# The film engine

A film folder (`launch-film/<client>/`) is a static page: `index.html` loads scripts in order and exposes
`renderFrame(T)`. The same function drives the live player (open `index.html`, Space = play), `tools/still.mjs`
(contact sheets) and `tools/render.mjs` (Playwright → x264, 10 s chunks, 3 workers). `tools/score.mjs` reads the same
`src/timeline.js` in Node, so picture and sound share one clock.

## Files

| File | Role |
|---|---|
| `src/vo.js` | generated: `VO = [{text, dur}]` |
| `src/timeline.js` | **the clock**: `scenes` bounds, `voAt` starts, per-scene beat times, `music` map, sound `cues`, `gates`, `dur` |
| `src/brand.js` | client logo as `Path2D`s (generated from the app's `*Art.ts`) |
| `src/core.js` | canvas, easing, type, shapes, icons, `drawMark`/`drawBadge`, transitions, post; `const DUR` |
| `src/shots.js` | loads `assets/app/*.png` + sample documents into `IMG`; `shot()`, `spotlight()`, `clickAt()`, `tagChip()` |
| `src/ui.js` | the app drawn in code: `appWindow()`, `composer()`, `userMsg()`, `botLine()`, `stepRow()`, `card()` |
| `src/mascot.js` + `vendor/mascot-kit.js` | the 3D mascot: `drawMascot(x, y, h, pose)`, `drawHead()`, `mSeq()`, `mBlink()`, `mTalk()` |
| `src/sN_*.js` | one scene each: `scene({ a, b, pal, inten, ownBg?, draw(t, T) })`, `t` is scene-relative |
| `src/main.js` | compositor: background → scene → HUD + chapter label → transitions → subtitles → grain |

Recolouring the mascot: in `vendor/mascot-kit.js` find `Jn={primary:<int>,secondary:<int>,accent:<int>` and put the
client's colours as decimal ints (`0xE2A6AB` → `14853803`).

## Core helpers (the ones every scene uses)

- Timing: `prog(t,a,b)` 0..1 clamp; `tw(t, start, dur, ease)` eased tween; `env(t, in, out, din, dout)` in/out envelope;
  easings in `E` (`io`, `outExpo`, `outBack`, `inCubic`, `sine`…); `spring()`, `vn()` noise, `rng(seed)`.
- Type: `txt(s,x,y,font,fill,align,alpha)`, `label()` (letter-spaced mono caps), `F(weight,size)` display font,
  `AF()` app font, `M()` mono, `wrap(font, s, maxW)`, `mw()` measure.
- `kin(s, x, y, t, {font,size,t0,st,align,fill,out,by})` — kinetic line, characters rise in. **`fill(i)` counts
  non-space characters only.** To colour "trends." in "ECI finds the trends." count E,C,I,f,i,n,d,s,t,h,e = 11 → `i >= 11`.
  Getting this wrong colours half a word; check every highlighted title in stills.
- Shapes: `rr`, `pill`, `circ`, `arc`, `seg`, `glass`, `glow` (additive), `trim(points, p0, p1, …)` (draw-on path),
  `bez()`, `link()`, `ppoint()` (point along a path), `dotGrid()`, `aurora()`.
- `icon(name, x, y, size, colour, lineWidth)`: mail, cal, drive, check, doc, people, lock, shield, spark, mic, x, db,
  gear, chat, box, bell, chart, wave, flame, plus the clinic set drop, sun, bubbles, leaf, phone, heart, user, flask,
  clock, steth, whats. Add a case to the switch when a domain needs one.
- Transitions in `main.js` at absolute cut times: `xSlide`, `xBars`, `xIris`, `xFlash`, and a brand-specific one
  (Magna `xParting` = mold halves; Avyana `xSwoosh` = the logo stroke sweeping). Invent one per brand.
- Palette `C` in `core.js`: keep the key names (`C.orange` is "the brand accent" everywhere) and change the values.

## Layout rules

- Canvas 1920×1080. Subtitles occupy the bottom band (top edge ≈ 950 with two lines); keep content above ≈ 940.
- HUD (brand mark + "ECI · CLIENT") sits top-left from the second scene on; titles start at x=120, y≈150–200.
- Real screenshots: draw with `shot(IMG[...], {x,y,w,z,cx,cy})`; overlays inside its callback use the app's own pixel space.
- Sample document checks: enlarge the image over a dark scrim, sweep a scan line, then 6 callouts (anchor dot on the
  line, connector, box with title + verdict, colour = verdict) and a summary chip; then shrink back into a side card.

## Timeline mechanics

- `scenes: { id: [start, end] }`, absolute seconds. `voAt[i]` is the absolute start of VO line i (script order).
- Per-scene beat objects (`TL.<id> = { ... }`) are scene-relative; scenes and cues read them.
- `music`: sections in **bars of 2 s** `{a, b, kick, hat, clap, bass, pad, bright:[from,to], arp, lead, bells, half,
  bassLong, pulse:[], drone, heart, hat16, crash, fill, riser:[barA,barB], roll:[], prog:['F','C','Dm','Bb']}`
  (chords: Dm, Bb, F, C, Gm, A). A calm brand wants `half`/`bells`/`pad`; an industrial one wants kick/clap/lead.
- `gates: [[a,b,c]]` ducks the music to silence before a big reveal (seconds).
- Cues: `cue(t, type)` with whoosh, tick, suck, impact, stamp, ping, blip, send, deny, hit. One `whoosh` 0.4 s before
  every cut.
- Keep `dur` (timeline), `DUR` (core.js), the seek `max` and the "/ m:ss" text in `index.html` in step, and **make
  `dur` a multiple of 10** (renderer chunks).

## Inserting a scene into an existing film (the v2 pattern)

1. Copy the film to `<client>-v2/` (src, tools, assets, index.html, vo-script.json, `out/vo/*.wav`).
2. Insert the new VO lines into `vo-script.json`; **rename existing wavs upward first** (highest index first) so
   `vo.mjs` only generates the new ones.
3. Shift every absolute time after the insertion point by the scene length: scene bounds, `voAt`, `gates`, the
   cut-whoosh list, `main.js` transitions; music sections at/after the bar by length/2 (choose a length that is an
   even number of seconds so bars stay whole). A small Node script doing string edits is reliable; print the result
   and read it.
4. Add the scene file to `index.html`, the chapter to `CHAPTERS`, a transition at its cut.
5. Rebuild score/mix and render everything (delete `out/chunks`).

## Traps that cost time before

- Files copied out of git can be **CRLF**: multi-line string replacements silently miss. Normalise with
  `sed -i 's/\r$//'` first.
- In shell one-liners, nested quotes and `\s` inside JS strings break; write edit scripts to a file instead.
- A typing-bubble or other "pre-entry" element must not shift layout of later items abruptly; grow scroll offsets with
  an eased factor.
- `Path2D` fills with `evenodd` punch holes where separate shapes overlap; use nonzero for unions.
- `still.mjs` reports ms/frame; >150 ms means a scene is heavy and the render will be slow.
- Long renders: run in the background and say so; don't poll in a sleep loop.
