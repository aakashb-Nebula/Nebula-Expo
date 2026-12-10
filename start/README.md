# Starting the exhibition

| File | Where | What it does |
|---|---|---|
| `Nebula.bat` | Main PC | **Start and Stop everything.** Double-click for a menu (1 Start, 2 Stop), or run `Nebula.bat start` / `Nebula.bat stop` |
| `Start-Phase-Zero.bat` | Main PC | **Phase Zero**, kept separate: the visitor app (`localhost:5173`, where the company name is entered) full screen on the small TV |
| `Start-TV-2.bat` | TV 2's own PC | Phase 6 (takeoff and contact form) full screen |
| `Start-Nebula-Dance-Loop.bat` | Main PC | Test: every robot does the Nebula Dance until Ctrl+C |
| `Test-Deck-Audio.bat` | Main PC | Test: plays the phase decks one after another, with sound |

## Nebula.bat

**Start** is always a clean start. Anything still running is stopped first, the safe way (robots released). Then:

1. The robot brain is set to the visitor flow (`show-controller\settings.json` `"showMode": "visitor"`).
2. The robot brain (port 8787), the app backend (8000) and the app screens (5173) start, each in its own minimised
   window called "Nebula - …". Keep those windows open.
3. The **phone controller** is switched on: the staff phone page `/employee` works on the phones. This is the robot
   panel's Phones > Start phone server.
4. The **six robot monitors** open full screen, left to right: steady (M1), Phase 1-5 (M2-M6). The main display is
   kept free for the panels.
5. **Every panel** opens in one Chrome window on the main display: robot brain `:8787`, `/sequence`, `/audio`,
   `/robots`, `/tunnel/signals`, `/controller` (admin), `/employee`.

**Stop** releases the robots (every signal the brain switched on goes off), stops the three parts and closes every
window that Start or Start-Phase-Zero opened. Never just close the windows: a robot could keep a signal on.

Options: `Nebula.bat start -Film` (Phase 0 plays the personalised film instead of the sector deck),
`Nebula.bat start -DryRun` (only shows what it would do), `Nebula.bat install` / `uninstall` (start by itself at
Windows sign-in).

**Which monitor shows what:** the lines at the top of `nebula.ps1`. If two robot monitors come up swapped, swap them
in `$RobotScreens`. Windows decides which monitor is "left" (Settings > System > Display: drag them into the order
they hang in, and choose "Extend these displays").

## Start-Phase-Zero.bat

Opens `http(s)://localhost:5173/` full screen. That is the visitor app: identification (company name), Welcome,
Phase 0. Set the monitor in the file (`MONITOR=main`, or a number counted from the left); `Start-Phase-Zero.bat
-DryRun` lists the monitors. It waits for the app, so it can be started before or after `Nebula.bat`. `Nebula.bat
start` and `stop` close it too, so open it again after a Start.

## Slide timing (robot phases 1-5)

On the admin page (`/controller`), under the stations: **Robot phases 1-5: each slide stays … s**. Every slide of the
robot phases' deck stays on screen that long, 30 s by default (30-45 s recommended; 5-90 s; 0 = off, the deck's own
pace). A slide plays its narration from the start of its slot and then holds until the time is up. The robot stays in
its cabin until the whole deck is over (3 slides × 30 s = 90 s), and only then is it raised. The new value applies to
visitors who start after you save it. Phase 0 and Phase 6 keep their usual length.

## Good to know
- To close one screen: click it and press Alt+F4. `Nebula.bat start` opens them all again.
- The robot panel's PIN is printed at the end of Start (and in the Robot brain window).

## Audio routing (which speaker each monitor uses)

Open `http://localhost:5173/audio` (Start opens it too). Choose the device for Speaker A, Speaker B and the TV, and
which of them each display uses (default: Monitors 1-3 Speaker A, 4-5 Speaker B, 6 the TV). Save: every display
window moves its sound at once, no restart. "Test" plays a display's own test sound on its own speaker (Monitor k beeps
k times); "Test all displays at once" plays them all together. The display windows must be opened by `Nebula.bat`
(it lets Chrome see the speakers' names without a dialog). The setting is saved in
`backend/storage/processed/exhibition/audio_routing.json`.
