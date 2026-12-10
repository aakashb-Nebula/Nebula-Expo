# Five-robot sequence

A second show mode of the robot brain (`show_controller.py`), next to the tunnel ball game. Five robots and their
monitors run one master sequence. Every robot that is not presenting performs the current company dance and shows
that company's logo, and Nebula and EFFICA change over automatically after a set number of complete cycles.

**Phase 1 + Phase 4 → Phase 2 + Phase 5 → Phase 3 + Phase 6 → repeat.** Phases 1–5 are Robo 1–5; Phase 6 plays on TV 2
(no robot); Phase 0 on TV 1 stays with the laptop's introduction.

**One signal = one full cycle** (`runMode: "trigger"`, the default): a single *Start cycle* input (or the dashboard's
**Run one cycle**) runs all three steps with nothing more from anyone. Then the robots dance and wait for the next
signal. `runMode: "continuous"` runs cycle after cycle by itself.

## Who is who

| Sequence | Robot | Monitor / display page | Phase video |
|---|---|---|---|
| Robo 1 | M2 | Monitor 1 · `/display/phase-1` | Phase 1 |
| Robo 2 | M3 | Monitor 2 · `/display/phase-2` | Phase 2 |
| Robo 3 | M4 | Monitor 3 · `/display/phase-3` | Phase 3 |
| Robo 4 | M5 | Monitor 4 · `/display/phase-4` | Phase 4 |
| Robo 5 | M6 | Monitor 5 · `/display/phase-5` | Phase 5 |
| (steady) | M1 | `/display/steady` | none: it dances the current dance with its logo |
| TV 2 | none | `/display/phase-6` (screen id `P6`) | Phase 6, together with Robo 3's Phase 3 |

`sequence.robots` and `sequence.extraDancers` in `settings.json` change this. The phase videos are the same for every
company, and changing the dance never changes them.

## The three operations

| Operation | Robot | Monitor | Sent to the robot |
|---|---|---|---|
| 1 Phase presentation | stops its dance, goes down into the cabin, holds, comes back | its own phase video, from the start | `PARK` (dance off, wait for Steady) → `LOWER` (Cabin call, wait for Start video) → … → `RAISE` (wait for Steady) |
| 2 Nebula Dance | Nebula dance routine | Nebula logo | `DANCE NEBULA` |
| 3 EFFICA Dance | EFFICA dance routine | EFFICA logo | `DANCE EFFICA` |

A change of dance is always `PARK` first (the old dance ends at Steady), then `DANCE …`. No robot is ever sent two
moves at once: each robot's moves run one after the other, each waiting for the robot's acknowledgement.

## Operating it (laptop)

1. Start everything as usual (`start/Start-Laptop.bat`, the display PCs). `Start-Panels.bat` now also opens
   `http://localhost:5173/sequence`.
2. Open `/sequence` and enter the panel PIN (the same as `/robots`, printed in the robot brain's window).
3. The robots connect and wait at Steady. Monitors show a neutral standby screen.
4. **Trigger mode:** the *Start cycle* signal, or **Run one cycle**, starts the sequence (from idle too) and runs one
   full cycle. A signal during a cycle is ignored; signals less than 2 s apart count once. Between cycles the robots
   dance the current dance. **Continuous mode:** press **Start**.
5. **Pause** and **Stop** are safe: a step that has started finishes first (robots come back from their cabins).
   During a pause the robots keep dancing; Stop brings them to Steady. **Reset** goes back to cycle 1, step 1 and the
   starting dance.
6. With visitor gate *Timer + operator confirmation* (continuous mode only), each step waits for **Visitors moved**.
   In trigger mode the one signal covers the whole cycle: only the visitor movement time runs between steps.

The robot panel's **Stop all** / **Go home** still work in this mode and win over everything. After **Start again**
the sequence waits for Start; it never restarts robot moves by itself.

## How a cycle runs (state machine)

```
idle ──Start / Start cycle signal──► running ─┬─ wait (trigger mode): robots dance until the Start cycle signal
                         ├─ gate: visitor movement time (+ "Visitors moved"), the step's robots ready
                         │        (connected, at Steady or dancing, no move under way)
                         ├─ step: PARK+LOWER for the step's robots → when ALL are down, their videos start
                         │        together → each comes back when its presentation is over → the step ends when
                         │        ALL are back (they dance again meanwhile)
                         │        TV phases (Phase 6) start together with the robots of their step, and the
                         │        step also waits for them to finish
                         └─ after step 3: cycle complete → count → change the dance after cyclesPerDance cycles
                                  → trigger mode: back to wait; continuous: next gate
pause / stop: take effect at the next gate          fault-hold: faultPolicy "pause"          estop: see below
```

* The dance stays the same for a whole cycle. It changes only when a cycle completes, counted, not timed.
* Robots already doing the right dance are not restarted.
* A paired robot that is late to come down: its partner's video waits up to `readyTimeoutSeconds`, then starts, and
  the late one starts when it is down.
* How long a presentation lasts: for a Kawasaki AS robot, its **time in the cabin** (robot panel, IO map; counted
  from Start video). For other robots, until the monitor reports the end of the video (limit
  `videoTimeoutSeconds`). Without a video file, or with no screen connected, it lasts `phaseSeconds`.

## Visitor batches

Two customers (batches) at once, three phases apart, moving in lockstep (batch number = cycle number). The customer
in Phase 1 does not go on to Phase 2 until the other has reached Phase 4; the same for 2 ↔ 5 and 3 ↔ 6:

| Step | Incoming batch | Previous batch |
|---|---|---|
| 1 | Phase 1 (Robo 1) | Phase 4 (Robo 4) |
| 2 | Phase 2 (Robo 2) | Phase 5 (Robo 5) |
| 3 | Phase 3 (Robo 3) | Phase 6 (TV 2), then exit |

After step 3 the incoming batch moves to Phase 4 and a new batch starts Phase 1. Phase 0 (TV 1) is the laptop's
introduction and is not part of the robot sequence. The dashboard shows the current lock.

Before every step there is the visitor movement time (`visitorMoveSeconds`). With `visitorGate: "operator"` the step
also waits for the operator, because the end of a video does not mean the visitors have moved.

## Monitors

A monitor shows what its robot is **confirmed** to be doing:

| Robot | Monitor |
|---|---|
| going down (Operation 1) | its phase video, still on the first frame |
| in the cabin, video running | its phase video, on the brain's clock (pairs stay within `syncToleranceSeconds`) |
| Nebula Dance started (`READY DANCE`) | Nebula logo |
| EFFICA Dance started | EFFICA logo |
| changing dance, coming back, going to Steady | neutral screen (never a logo for a dance that is not running) |
| fault / not answering / emergency stop | neutral "One moment please" screen |

## Settings (`settings.json`)

`"showMode": "sequence"` selects the sequence (`"ballgame"` is the tunnel ball game). The dashboard can switch it, and
change the settings marked ✎.

| `sequence.` | Default | Meaning |
|---|---|---|
| `robots` | M2…M6 | Robo 1…5 in order |
| `steps` | `[[1,4],[2,5],[3,6]]` | the master sequence, in phases (1–5 robots, 6 = TV 2) |
| `tvPhases` | `{"6": "P6"}` | phases on a TV without a robot: phase → screen id |
| `runMode` ✎ | trigger | `trigger` (one Start cycle signal = one full cycle) or `continuous` |
| `cyclesPerDance` ✎ | 1 | complete cycles before Nebula ↔ EFFICA (1 or 2; up to 20) |
| `startDance` ✎ | nebula | the dance of cycle 1 (`nebula` / `effica`) |
| `extraDancers` | M1 | robots outside the five that dance with the others |
| `autoStart` ✎ | false | start by itself when the robot brain starts (off: an operator checks and starts) |
| `visitorGate` ✎ | timer | `timer` or `operator` |
| `visitorMoveSeconds` ✎ | 8 | visitor movement time before each step |
| `phaseSeconds` ✎ | 20 | presentation length without a video file or screen |
| `videoTimeoutSeconds` | 180 | longest wait for a screen to report the video's end |
| `readyTimeoutSeconds` ✎ | 90 | longest wait for a step's robots (ready, or both down) |
| `transitionTimeoutSeconds` | 90 | longest any one move may take before it is a fault |
| `syncToleranceSeconds` | 0.5 | paired videos are re-aligned beyond this |
| `faultPolicy` ✎ | skip | robot not ready for its step: `skip` it (logged) or `pause` the sequence |
| `media.phaseVideos` ✎ | "" | per phase, an app path such as `/sequence/phase-1.mp4` (file in `frontend/public/sequence/`) |
| `media.deckSector` ✎ | it-saas | with no video file: this sector's phase deck (`frontend/public/phase-decks/`) plays |
| `media.logos` ✎ | "" | `nebula` / `effica` logo image paths ("" = built-in Nebula logo / EFFICA wordmark) |

## New robot signals (robot panel → IO map)

| Signal | Switched by | Meaning |
|---|---|---|
| Nebula dance | this PC | on: perform the Nebula Dance routine, hold it while on |
| EFFICA dance | this PC | on: perform the EFFICA Dance routine |
| Dancing | robot | optional: on while the requested dance is running (the dance counts as started when it comes on) |
| E-stop active | robot | optional: the robot's emergency stop / safety interlock is active |
| Start cycle | robot (input) | trigger mode: switching on (off → on) runs one full cycle. May be a robot input (1001–1960) wired to a button or sensor; on any robot |

They have **no numbers yet**. The signal sheet does not have them, and none are invented here. Until they are
numbered:

* a robot told to dance holds at Steady and its monitor shows the logo (its log and the dashboard say so);
* the brain cannot see the hardware emergency stop. The robots' own safety circuits still work, and no software
  command overrides them.

Only one of Tilt right/left, Light tilt right/left, Go home, Nebula dance and EFFICA dance is ever on. Both dances go
off before Cabin call goes on, and when the robot brain stops.

## Faults and the emergency stop

* A robot that faults, stops answering (`heartbeatTimeoutSeconds`), loses its screen (`requireScreens`), lacks an IO
  number for Cabin call / Start video / Steady, or does not finish a move in time leaves the sequence. Nothing more is
  sent to it, the fault is logged and shown on the dashboard, and its monitor goes neutral. A robot in its cabin is
  allowed to stay silent for `visitorSilentSeconds` (90 s) first. When it is healthy again it goes to Steady and joins
  back in.
* `faultPolicy: "skip"`: the steps go on without it. `"pause"`: the sequence holds (*Paused by a fault*) until
  **Resume**.
* **E-stop active** on any robot: the sequence goes to *Emergency stop*, every move under way is dropped, and nothing
  is sent. After it is released nothing restarts by itself: the operator checks the exhibition, presses **Reset**,
  and the robots go to Steady and wait for **Start**.
* After a power cut or a restart of the robot brain the sequence is idle (unless `autoStart`) and the robots only go
  to Steady.

## Logging

`show-controller/logs/robot-brain-YYYY-MM-DD.log`: start-up, every step and cycle, dance changes, every move sent
and acknowledged (the signal panel `/tunnel/signals` shows them live too), monitor content changes, operator actions,
faults and safety events.

## Simulation and tests

* Set `"pretend": true` on robots in `settings.json` (or test with a copy: `python show_controller.py --settings
  copy.json`). The dashboard's **Maintenance** tab has fault / unplug / e-stop buttons for simulated robots.
* `python -m unittest discover -s test -p "test_*.py"`. `test/test_sequence.py` covers the pairs and order, the
  paired start, the dance change-over after 1 and 2 cycles, the monitor rules on every tick, the visitor batches, the
  operator gate, pause / resume / stop, fault skip / pause, the e-stop and reset, maintenance, and the Kawasaki DANCE
  and E-stop signals. The simulation uses the same Sequencer as production.

## Missing before live use with the real robots

1. **The Start cycle signal number** (which robot input the button / sensor is wired to).
2. **Dance signal numbers** (Nebula dance, EFFICA dance) and the robot programs for both routines (robot programmer).
3. Optionally a **Dancing** acknowledgement and an **E-stop active** output per robot.
4. The **official phase videos** (Phase 1–6) and **logo files**, or confirmation that the sector decks / built-in
   logos are to be used.
5. Confirmation that a dance may be stopped by switching its signal off, and that the robot returns to Steady (it
   must, because the sequence waits for Steady before Cabin call).
6. A physical safety check of every transition (dance ↔ cabin, dance ↔ dance) with the robots' own safety systems,
   before visitors (see `docs/PHYSICAL_ACCEPTANCE_CHECKLIST.md`).

In sequence mode the app's per-visitor Phase 1–5 flow (staff phone "Start" / "Bring down") is not used: the robots
follow the sequence, and a "Start" from the phone is refused with a message.
