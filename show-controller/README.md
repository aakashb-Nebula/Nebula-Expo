# Tunnel show controller

> **Show modes** (`settings.json` `"showMode"`): `"ballgame"` (this page), `"sequence"`, the five-robot sequence
> (Robo 1 + Robo 4 → Robo 2 + Robo 5 → Robo 3, Nebula / EFFICA dances and logos): see [SEQUENCE.md](SEQUENCE.md),
> `"visitor"` (set by `start/Nebula.bat`: every robot dances and comes down for its visitor) and `"master"` (set by
> `start/Master.bat`: five robots M2 to M6 for Phases 1 to 5, no steady M1; a phase switches on nothing but Cabin
> call, its deck appears only on the robot's Start video, and a monitor that is up shows the Nebula and EFFICA logos
> in turn; `settings.json` `"master": {"idle": "logo" | "dance", "logoSeconds": 8, "startLogo": "nebula"}`; see
> `start/README.md`).

The brain of the tunnel ball game. It owns the ball, tells the six robots (M1–M6) which move to make, and tells the
six tunnel screens what to show. Plan: `TUNNEL-BALL-GAME-PLAN.md` (nebula-expo folder of the ECI repo).

## Run

The show controller is one Python script, `show_controller.py` (Python 3.9 or newer, standard library only: nothing to
install). The earlier Node.js version has been removed.

```
cd show-controller
python show_controller.py                              # uses settings.json next to it
python show_controller.py --settings other.json
python -m unittest discover -s test -p "test_*.py"     # game rules, Kawasaki link, the whole script
```

`start/Nebula.bat` (Start) starts it as the "Robot brain" window; `Nebula.bat stop` releases the robots and stops it.

The script contains the logic of `kawasaki_io_app.py`: its `KawasakiAS`, `IoController` and phone-remote code are copied
in unchanged (a test checks they stay identical), and `kawasaki_io_app.py` itself is not used or changed. Close
`kawasaki_io_app.py` while the show controller runs: the robot controller may accept only one terminal session.

- **Control panel:** `http://<this-pc>:8787/` (also `http://<laptop>:5173/tunnel/` through the app): game status,
  robot network settings, and **Robot IO** with the MASTER section (Connect ALL / Disconnect ALL, select robots, one
  common signal ON / OFF, ALL OFF, phone remote, log) and a card per Kawasaki AS robot (output grid and count, any
  signal ON / OFF / Read, ALL OFF, log).
- **Tunnel screens:** the app's display pages `/display/phase-1` … `/display/phase-6` connect by themselves through the
  app's `/tunnel` proxy. If the controller runs on another PC, start the app with
  `NEBULA_SHOW_CONTROLLER=http://<that-pc>:8787`.
- Without the controller, the display pages work exactly as before.

## Who gets the ball next

When the ball is ready to move on, the brain goes along in the ball's direction and takes the **first robot that is
up**: the neighbour (the two monitors dock and the ball rolls across) or one further away (the ball is thrown over the
robots that are down, however many). Nobody up that way: the ball turns round. Nobody up at all: it rocks on the robot
that has it. If the chosen robot goes down before the ball has left, the pass is cancelled and the brain chooses again.

A robot counts as away when the brain sent it into its cabin for a visitor, and also when the robot's own signals say
so: its **Cabin call**, **Go home** or **At home** signal is on. Such a robot is taken out of the game, nothing is sent
to it, and it comes back by itself when those signals are off again.

## Robot panel (on the laptop: `/robots`)

`http://localhost:5173/robots` (there is a link on the `/tunnel/` page), after the panel's PIN (`panelPin` in `settings.json`; made by itself the first time and
printed in the robot brain's window). The controller checks the PIN on every call (`/api/panel/...`, header
`X-Tunnel-Pin`); eight wrong PINs lock the panel for a minute. The laptop page `/tunnel/` is as before, without a PIN.

- **Live:** each robot, what it is doing, its Steady / Cabin call / At home signals, the ball. **Reconnect** per robot.
- **Phones:** **Start phone server**. Until it is pressed, the staff page `/employee` shows "not started" on the phones
  (the laptop itself is never held back); once started, the addresses to type on the phones are listed. It is off
  again after the robot brain is restarted. On the staff page every phase has a **Start** button: the team member
  presses it when their visitor stands at that cabin (the ball is passed on fast, the robot goes into the cabin, the
  film plays, the robot comes back).
- **Logo:** effica / Nebula / both.
- **IO map and actions:** the signals of the robots' signal sheet (see "Kawasaki AS robots" below). Under
  **All robots** the numbers every robot uses (they start as the sheet's numbers); under **M1** … **M6** only what is
  different on that robot (an empty box uses the number for all robots). With a robot chosen, every signal is shown
  live, and while the game is stopped the signals this PC switches have **On** / **Off** buttons (of Tilt right,
  Tilt left, Light tilt right, Light tilt left and Go home only one stays on). **Time in the cabin** is set per robot
  here too. A real Kawasaki AS robot plays the ball game only when its signals have a number (the four light tilt
  signals may stay empty: it then catches at steady); with at least Cabin call it still goes into its cabin on Start.
- **Network:** each robot's address and kind. (`"pretend": true` in `settings.json` still gives a pretend robot for
  testing without hardware; the panels no longer offer it.)
- **Stop all:** the brain sends nothing more, moves not yet started are forgotten, and both tilts and Quick speed go
  off, so every robot waits at steady. A robot inside its cabin finishes there. It is not an emergency stop.
- **Go home:** Stop all, and Go home is switched on at every robot (they are held at the home safe position).
- **Start again** (after either) connects every robot afresh, switches Go home off and starts the game.

In `settings.json` the numbers for all robots are in `asIo.signals`, a robot's own in `robots.<id>.io.signals`, and a
robot's time in the cabin in `robots.<id>.cabinSeconds`.

## Robot IP settings

On the status page, under **Robot network settings**: each robot's IP address and port, and a **Pretend** switch.
**Save and connect** checks the addresses, writes them to `settings.json`, and reconnects only the robots that changed.
A robot marked Pretend runs as a pretend robot inside this PC, so one real robot can be tested next to four pretend ones.

## Messages to and from each robot

The robot program listens on its IP and port; the controller connects to it. One message per line (CR LF).

| Controller → robot | Meaning |
|---|---|
| `PARK` | Monitor up, level, middle of the cabinet (also: back to normal height) |
| `DOCK LEFT` / `DOCK RIGHT` | Move sideways to meet the neighbour, level |
| `DOCK RIGHT LIFT` | Same, and raise the monitor about 11 cm (the robot with the ball) |
| `TILT LEFT <deg>` / `TILT RIGHT <deg>` | Slant the monitor, that side lower (10° normal, 17° quick) |
| `BRAKE LEFT` / `BRAKE RIGHT` | Small tilt, that side lower, to slow an arriving ball |
| `LEVEL` | Straighten the monitor |
| `WINDUP <dir>` / `THROW <dir>` | Swing back, then forward, to throw towards `<dir>` |
| `CATCH <dir>` | Swing slightly towards the thrower on side `<dir>` and wait |
| `LOWER` | Bring the monitor down through the roof slot to the visitor |
| `RAISE` | Take the monitor back up to Park |

| Robot → controller | Meaning |
|---|---|
| `READY <MOVE>` | That move is finished (for example `READY DOCK`). Moves are done in the order received. |
| `ANGLE <deg>` | The tilt right now, about 20 times a second while moving. Positive = right side (towards M6) lower. |
| `ALIVE` | Every second. Silent for 3 s = out of the game. |
| `FAULT` / `CLEAR` | Something is wrong / fixed. |

Tilt around the edge that meets the neighbour, so the two screens stay together while tilting.

## Kawasaki AS robots (signals over telnet)

Instead of a robot program that speaks the messages above, a robot can be driven through the Kawasaki controller's own
AS terminal (telnet, port 23), the way `kawasaki_io_app.py` does it: set its **Type** to *Kawasaki AS* on the status
page (`"protocol": "as"` in `settings.json`) and its port to 23.

The robot is driven with the signals of the robots' signal sheet, the same numbers on every robot:

| Signal | Number | Switched by | Meaning |
|---|---|---|---|
| Cabin call | 1 | this PC | A visitor is in the cabin: the robot goes in and plays the video. The robot switches it off after returning to steady. |
| Tilt right / Tilt left | 11 / 12 | this PC | Throwing robot: goes to that full tilt and holds while on: the ball moves that way |
| Light tilt right / Light tilt left | 15 / 16 | this PC | Receiving robot: goes to a small tilt on that side and holds while on |
| Quick speed | 13 | this PC | The robot moves fast (the pass before a visitor goes in) |
| Go home | 14 | this PC | The robot goes to its home safe position and holds while on |
| Throw right / Throw left | 31 / 32 | robot | That tilt point is reached: the ball is released that way |
| Steady | 33 | robot | At the steady position, ready to catch the ball |
| At home | 34 | robot | At the home safe position |
| Light tilted right / Light tilted left | 35 / 36 | robot | That small tilt is reached |
| Start video | 6 | robot | On for a few seconds once the robot is inside the cabin: the film starts |

Right is towards M6, left towards M1. Only one of Tilt right, Tilt left, Light tilt right, Light tilt left and Go home
is ever on; with none on the robot waits at steady. The brain's moves are done with these signals, one move at a time:

- **Receiving the ball** (`DOCK`, `CATCH`, `BRAKE` with a side): the Light tilt on the side the ball comes from; the
  pass goes on when the robot's Light tilted signal for that side comes on. It goes off with the robot's next move
  (back to steady once the ball is on board). With no numbers for the light tilt the robot catches at steady.

- **Pass or throw** (`TILT`, `THROW`): that side's Tilt on (Quick speed too for the fast pass); when the robot's Throw
  signal for that side comes on, the ball leaves on the screens (it rolls to a neighbour, or flies over the robots that
  are away). The tilt goes off with the robot's next move.
- **Back to the middle** (`PARK`, and the receiving robot's `DOCK`, `CATCH`, `BRAKE`): both Tilts and Quick speed off;
  finished when Steady is on.
- **Into the cabin** (`LOWER`): Cabin call on; the film starts when Start video comes on (if that never comes within
  `cabinTimeoutSeconds` the film starts anyway, and the robot's log says so).
- **Back from the cabin** (`RAISE`): after the robot's **time in the cabin** (`cabinSeconds`, counted from Start video)
  Cabin call is switched off (the robot has usually done that itself) and the robot is expected at Steady. The app's
  "film finished" message does not end the visit early.

A signal with no number, no Throw / Steady answer within `moveTimeoutSeconds`, or no return from the cabin within
`cabinTimeoutSeconds` takes the robot out of the game (FAULT); **Reconnect** brings it back. `faultSignal`, if set, is a
signal the robot switches on when something is wrong. The robot does not report its tilt: the ball rolls on the angle
each move ends at.

The **Robot IO** section of the status page is the IO panel from `kawasaki_io_app.py`: per robot an output grid
(1..`outputCount`), any signal ON / OFF / Read, ALL OFF; for the selected robots one common signal ON / OFF, ALL OFF,
connect and disconnect. It uses the same connection as the game. Close `kawasaki_io_app.py` while the controller runs: the
Kawasaki controller may not accept two terminal sessions.

| `asIo` setting | Meaning |
|---|---|
| `signals` | The number of each of the signals (`null` = not set) |
| `cabinSeconds` | Time in the cabin after Start video, for a robot without its own (33) |
| `faultSignal` | Optional: a signal the robot keeps on while something is wrong |
| `outputCount` | Outputs shown on the IO panel |
| `pollMs`, `ioPollMs` | How often the signals and the panel's outputs are read |
| `moveTimeoutSeconds` | Longest a tilt, or the way back to steady, may take |
| `cabinTimeoutSeconds` | Longest the way into the cabin, or back out of it, may take |
| `simpleMoveSeconds` | Only without a Start video number: the film starts this long after Cabin call |

## Settings (`settings.json`)

| Setting | Meaning |
|---|---|
| `port` | Port of the status page and the screens' connection (8787) |
| `robots` | Each robot's `ip`, `port` and `pretend` (edited on the status page) |
| `requireScreens` | A robot plays only while its screen window is connected |
| `startWaitSeconds` | Start without the robots that are not ready after this long |
| `normalTiltDeg`, `quickTiltDeg`, `brakeDeg`, `rockDeg`, `liftCm` | The moves, as sent to the robots |
| `rollGravity`, `rollFriction` | How the ball rolls on a tilted screen: 7.0 is a real rolling ball ((5/7) × 9.81 m/s²) |
| `logoWhenAllUp` | While every monitor is up, only the effica / Nebula logo animation plays (no ball); the ball game starts when a monitor goes down |
| `logoStepSeconds`, `logoHoldSeconds` | Logo show: time between two screens' letters, and how long a whole word stays |
| `restSeconds` | Rest between passes |
| `throwSecondsPerCabinet` | Flight time of a throw |
| `heartbeatTimeoutSeconds` | Silence before a robot is taken out |
| `testVideoSeconds` | Test only: length of a pretend video until the app reports the end of the real one; `0` = wait for the app |
| `pretend` | How fast the pretend robots move |

## Not built yet

- The start-up script for the three tunnel PCs, and running as a Windows service.
- A log file, and opening and closing times.
