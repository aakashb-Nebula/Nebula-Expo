# Phase loop

All monitors stay down in the cabin. The seven phase videos play one after the other, each on its own screen, with a
3 s pause between them. The sequence repeats until someone stops it with Ctrl+C in the loop's window:

| Order | Screen | Plays |
|---|---|---|
| 1 | TV 1 (own PC) | Phase 0 · Define AI Goals |
| 2 | Monitor 1 (robot M2) | Phase 1 · Digital Foundation |
| 3 | Monitor 2 (robot M3) | Phase 2 · Enterprise Knowledge Layer |
| 4 | Monitor 3 (robot M4) | Phase 3 · Internal AI Assistants |
| 5 | Monitor 4 (robot M5) | Phase 4 · Agentic Workflows |
| 6 | Monitor 5 (robot M6) | Phase 5 · Multi-Agent Centre |
| 7 | TV 2 (own PC) | Phase 6 · Simulation & Optimisation |
| | M1 (steady robot) | no phase: the Nebula KnowLab title throughout |

While one screen plays, every other screen shows only its phase title. No robots, no backend, no visitors are involved.

**Silent by default.** Each phase plays its silent video. There is no narration and no captions, so visitors read the
slides, and each slide stays up just long enough to read it (see *The videos*). The operator can turn **Sound on**, and
the screens then play the narrated version of each phase at the narration's pace.

## Running it

1. **Main PC:** double-click `start\Phase-Loop.bat`. It opens Monitors 1–5 and M1 full screen, left to right, the
   same way `Nebula.bat` does. It also opens the **operator panel** on the main PC's own display and starts the loop.
   **Stop it with Ctrl+C** in its window. That closes the screens and the panel.
2. **TV 1's PC:** `start\Phase-Loop-TV1.bat`. **TV 2's PC:** `start\Phase-Loop-TV2.bat`. Each opens its TV full screen
   from the main PC (`MAINPC=` in the file, NEBULA3 by default). These can be started before or after the main PC; the
   screen waits on its title until the loop runs.
3. If `Nebula.bat` (the exhibition) is running, stop it first (`Nebula.bat stop`). It uses the same monitors.

### The operator panel

It shows a muted preview of every screen (tagged *on screen* or *not connected*), what is playing, which slide it is
on, the countdown, and the order of play. Its controls, with their keyboard keys in brackets:

| Button | Key | Does |
|---|---|---|
| ◀ Slide | ← | the playing phase goes back one slide (on slide 1: that slide starts again) |
| Slide ▶ | → | the playing phase goes forward one slide (on the last slide: the phase ends) |
| Next phase ⏭ | N | ends the playing phase, or the pause, now |
| Restart ⟲ | R | back to Phase 0 |
| Sound off / on | S | silent videos (reading time) / narrated videos, on every screen. Switched during a phase, the screen goes on from the start of the slide that was showing |

Slides move on by themselves; the slide buttons only jump.

## Simulation (one PC, no robots)

`start\Phase-Loop-Sim.bat` runs the same loop on this PC alone. One window shows every screen side by side, grouped by
PC: TV 1, the main PC's M1 and Monitors 1–5, and TV 2. It has the same controls as the operator panel. Each tile runs
the real screen page with the real timing, 3 s pauses and sound, all on this PC's speaker. Stop it with Ctrl+C in its
window.

## Sound (when it is on)

Monitors 1–3 play through Speaker A and Monitors 4–5 through Speaker B. The TVs use their own PC's speaker. The loop
uses the speakers chosen on the app's `/audio` page when that was saved on this PC. Otherwise, set them by name in
`settings.json` → `"speakers": {"A": "…", "B": "…"}`. Part of the name is enough, written as Windows shows it under
Settings > System > Sound > Output. If a name isn't found, the loop window lists the speakers that screen can see.

## Settings (`settings.json`)

`port` (8790), `pauseSeconds` (3), `order`, `sound` (false: start silent), `screens` (this PC's monitors, left to right;
swap entries if two come up swapped), `useMainDisplay`, `speakers`, `speakerOf`.

The first time it runs, Windows Firewall asks whether Python may accept connections. Allow it on the private network,
or the TV PCs cannot reach the loop.

## The videos

In `frontend/public/sequence/`, two versions per phase, 1920×1080, 30 fps:

- `phase-<n>-silent.mp4` has no sound and no captions. Each slide is held for its reading time: long enough to read
  its words (3.4 words a second, plus 1.5 s) and to see its animations finish (plus 1.5 s), never less than 6 s or more
  than 15 s. That is about 25–40 s per phase.
- `phase-<n>.mp4` is narrated, with captions, at the narration's pace (17–20 s per phase).
- `phase-videos.json` holds each version's exact length and the second each slide starts at. The loop uses these for
  timing and for the slide buttons.

They are rendered from the common phase decks, which have the same content for every visitor:

```
backend\.venv\Scripts\python.exe backend\scripts\build_phase_decks.py common   # 1. the decks (text in backend\app\content\phase_decks.yaml, `common:`)
node phase-loop\render_videos.mjs                                                # 2. the videos (or: render_videos.mjs 3 for Phase 3 only;
                                                                                 #    --silent / --sound for one version)
```

The reading-time rule is at the top of `render_videos.mjs` (`WORDS_PER_SECOND`, `SLIDE_MIN`, `SLIDE_MAX`, …).
