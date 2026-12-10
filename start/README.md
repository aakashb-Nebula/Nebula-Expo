# Starting the exhibition

| File | Where | What it does |
|---|---|---|
| `Master.bat` | Main PC | **The master start: five robots, five monitors, Phase Zero on a separate TV.** Menu (1 Start, 2 Stop, 3 Status), or `Master.bat start` / `stop` / `status` / `firewall`. See "Master.bat" below |
| `Nebula.bat` | Main PC | The earlier start (six monitors with the steady M1, robots dance). Double-click for a menu (1 Start, 2 Stop), or run `Nebula.bat start` / `Nebula.bat stop` |
| `Start-Phase-Zero.bat` | Main PC | **Phase Zero**, kept separate: the visitor app (`localhost:5173`, where the company name is entered) full screen on the small TV |
| `Start-TV-2.bat` | TV 2's own PC | Phase 6 (takeoff and contact form) full screen |
| `Start-Nebula-Dance-Loop.bat` | Main PC | Test: every robot does the Nebula Dance until Ctrl+C |
| `Test-Deck-Audio.bat` | Main PC | Test: plays the phase decks one after another, with sound |

## Master.bat

One file for the whole exhibition. Use it **instead of** `Nebula.bat` + `Start-Phase-Zero.bat` (those two are unchanged
and still work; do not run both sets at once, they use the same ports).

| Robot | Address | Monitor (left to right) | Shows |
|---|---|---|---|
| Robot 1 | 192.168.0.2 | 1 | Phase 1 |
| Robot 2 | 192.168.0.3 | 2 | Phase 2 |
| Robot 3 | 192.168.0.4 | 3 | Phase 3 |
| Robot 4 | 192.168.0.5 | 4 | Phase 4 |
| Robot 5 | 192.168.0.6 | 5 | Phase 5 |
| (none) | | the TV, not plugged into this PC | Phase Zero (sector, company name, Phase 0), then Phase 6 and the contact form |

There is no steady robot M1: it is not connected, nothing is sent to it and it has no screen. Inside the program the
five robots keep their names M2 to M6 (and their addresses), so the IO map, the robot panel and the logs still say
M2 to M6; Robot k is M(k+1).

**One visitor's run** (robot brain `"showMode": "master"`, class `MasterShow` in `show-controller/show_controller.py`):

1. The visitor picks a sector and types the company name on the TV; Phase 0 plays there.
2. Phase 0 ends. Robot 1 gets **Cabin call (IO 1) ON**. It is the only signal the PC switches on.
3. Robot 1 comes down and switches **Start video (IO 6) ON**.
4. Only now the Phase 1 deck appears on monitor 1 and plays. Until then the monitor shows the logos, never the deck.
5. The deck is over: Cabin call OFF, Robot 1 goes back up (Steady, IO 33). At the same moment Robot 2 gets Cabin call
   for Phase 2, and so on to Phase 5. Phase 6 and the contact form play on the TV.

A monitor whose robot is up (or on its way down or up) shows the Nebula KnowLab logo and the EFFICA logo in turn, 8 s
each, all monitors together. The robot waits at Steady; no dance signal is switched on.

**Start** does, in order: clean stop of anything running (robots released) → robot brain set to the master flow →
robot brain (8787), app backend (8000), app screens (5173) → phone controller → the five monitors full screen, left to
right, Phase 1 to 5 → the panels (signal panel, robot panel, admin, audio, staff page) → prints the address the TV has
to open, for example `http://192.168.10.90:5173/`.

Monitors: with five or more monitors besides the main display, the main display is kept for the panels. With exactly
five monitors in all, every monitor shows a phase and the panels open minimised (Alt+Tab). Windows decides which
monitor is "left" (Settings > System > Display). If two come up swapped, swap them in `$RobotScreens` at the top of
`master.ps1`.

**The TV:** open the printed address in its browser (the TV must be on the same network as this PC). Run
`Master.bat firewall` once if Start says the firewall has no rule: it asks for Administrator and opens ports 5173 and
8000 for private networks. Typing the company name and picking the sector work over plain `http`; the camera and
microphone on another device need the certificate (`docs/CONNECTIVITY_AND_NETWORKING.md`).

| Option | Meaning |
|---|---|
| `Master.bat start -DryRun` | only shows what it would do |
| `Master.bat start -Phase0Here` | also opens Phase Zero on this PC's main display (testing without the TV) |
| `Master.bat start -Dance` | robots that are up dance (Nebula / EFFICA) as with `Nebula.bat`; the deck still appears only once the monitor is down |
| `Master.bat start -LogoSeconds 10` | each logo stays 10 s (default 8) |
| `Master.bat start -Film` | Phase 0 is the personalised film instead of the sector deck |
| `Master.bat start -Tv 192.168.10.55` | only that device may run the Phase Zero page (default: any device on the private network) |
| `Master.bat status` | what is running, what each robot is doing, the TV's address |

Testing without robots: `local-sim\Test-Master.bat` (see `local-sim/README.md`).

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
