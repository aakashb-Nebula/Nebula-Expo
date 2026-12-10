# Which script to run, in which order, and what it opens

Two ways to run the exhibition. Use **one** of them, never both at once (they use the same ports: 8787, 8000, 5173).

| | Scripts | For |
|---|---|---|
| **A. Master** | `start\Master.bat` | Five robots, five monitors, Phase Zero on a separate TV. No M1. |
| **B. Nebula** | `start\Nebula.bat`, then `start\Start-Phase-Zero.bat` | The earlier set-up: six monitors with the steady M1, robots dance. |

For testing without robots there are three more, in `local-sim\` (section C).

## A. Master (the exhibition)

Before the first run, once:

1. Windows > Settings > System > Display: "Extend these displays", and drag the monitors into the order they hang in.
2. `start\Master.bat firewall` — only if Start reports that the firewall has no rule for the TV. Asks for Administrator.

Every day:

| Order | Run | What happens |
|---|---|---|
| 1 | Switch on the robots and the monitors | |
| 2 | `start\Master.bat start` (or double-click, 1) | Everything starts; see below |
| 3 | On the TV, open the address Start printed, e.g. `http://192.168.10.90:5173/` | Phase Zero: sector, company name, Phase 0; Phase 6 and the contact form at the end |
| 4 | `start\Master.bat status` (any time) | What is running, what each robot is doing |
| 5 | `start\Master.bat stop` (or double-click, 2) | Robots released first, then everything closes |

`Master.bat start` opens:

- **Three minimised windows** named "Nebula - Robot brain", "Nebula - App backend", "Nebula - App screens". Keep them open.
- **Five full-screen windows**, left monitor first: Phase 1, Phase 2, Phase 3, Phase 4, Phase 5.
- **One Chrome window with the panels** (on the main display; minimised when all monitors show a phase):

| Panel | Address | For |
|---|---|---|
| Signal panel | `localhost:5173/tunnel/signals` | Every signal sent to and received from the robots, live |
| Robot panel | `localhost:5173/robots` | Each robot's state, IO map, Stop all / Go home (asks for the PIN) |
| Admin | `localhost:5173/controller` | Visitors and stations, slide timing |
| Audio | `localhost:5173/audio` | Which speaker each monitor uses |
| Staff page | `localhost:5173/employee` | What the team's phones show |
| Robot brain | `localhost:8787/` | The brain's own status page and Robot IO |

The PIN is printed at the end of Start. Phase Zero is **not** opened on this PC (it is on the TV); add `-Phase0Here` to
open it here too.

## B. Nebula (the earlier set-up)

| Order | Run | What happens |
|---|---|---|
| 1 | `start\Nebula.bat start` | Robot brain (visitor flow), backend, app screens, phone controller, monitors, panels |
| 2 | `start\Start-Phase-Zero.bat` | Phase Zero full screen on this PC (the monitor set in the file) |
| 3 | `start\Start-TV-2.bat` on TV 2's own PC, if there is one | Phase 6 |
| 4 | `start\Nebula.bat stop` | Robots released, everything closes (Phase Zero too) |

Run Phase Zero **after** `Nebula.bat start`: Start closes every window, Phase Zero's included.

`Nebula.bat start` opens the same three minimised windows, **six** full-screen windows (steady M1, then Phase 1 to 5)
and the panels: robot brain `localhost:8787/`, `/sequence`, `/audio`, `/robots`, `/tunnel/signals`, `/controller`,
`/employee`.

## C. Testing without robots (`local-sim\`)

None of these can reach a real robot, and their test visitors stay out of the real records. Stop whatever is running
first; each of them also does a clean stop when it starts.

| Run | For | Opens |
|---|---|---|
| `Test-Monitors.bat` | **Looking at the monitors with one or two monitors.** This monitor = Phase 1, the next = Phase 2, the other phases run hidden. Dummy robots answer by themselves. | Full-screen windows on the monitors, a "Phase Zero" window on this monitor, four minimised windows "MonitorTest - …". No panels. |
| `Test-Master.bat` | The real `Master.bat` with dummy robots you click yourself | Everything `Master.bat` opens, Phase Zero on this PC, and the dummy-robot panel `127.0.0.1:8790` |
| `Test-Master.bat auto` | The automatic check: five virtual robots, five virtual monitors, one visitor. Prints PASSED or FAILED. | Nothing to look at; screenshots go to `%TEMP%\nebula-master-e2e` |

Order for a monitor test:

1. `local-sim\Test-Monitors.bat` (add `-DryRun` first to see which monitor gets which phase).
2. In the Phase Zero window: Explore by industry > a sector > a company name > Show the presentation. Minimise the
   window once Phase 0 plays.
3. `local-sim\Test-Monitors.bat stop`.

Stop the test with **its own** stop (`Test-Monitors.bat stop`, `Test-Master.bat stop`) before starting the exhibition.

More detail: `start\README.md`, `local-sim\README.md`.
