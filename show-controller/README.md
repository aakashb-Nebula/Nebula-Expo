# Tunnel show controller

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

`start/Start-Laptop.bat` starts it as the "Robot brain" window.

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

A robot counts as down when the brain sent it down for a visitor, and also when the robot itself says so: its
**In the tunnel** signal is on, or its **Above the tunnel** signal is off while it is waiting (IO map, "What the robot
reports"). Such a robot is taken out of the game, nothing is sent to it, and it comes back by itself when its signals
say it is up again.

## Robot panel (on the laptop: `/robots`)

`http://localhost:5173/robots` (there is a link on the `/tunnel/` page), after the panel's PIN (`panelPin` in `settings.json`; made by itself the first time and
printed in the robot brain's window). The controller checks the PIN on every call (`/api/panel/...`, header
`X-Tunnel-Pin`); eight wrong PINs lock the panel for a minute. The laptop page `/tunnel/` is as before, without a PIN.

- **Live:** each robot, what it is doing, its state signals, the ball. **Reconnect** per robot.
- **Phones:** **Start phone server**. Until it is pressed, the staff page `/employee` shows "not started" on the phones
  (the laptop itself is never held back); once started, the addresses to type on the phones are listed. It is off
  again after the robot brain is restarted. On the staff page every phase has a **Start** button: the team member
  presses it when their visitor stands at that cabinet (the ball is passed on, the monitor comes down, the film plays,
  the monitor goes back up).
- **Logo:** effica / Nebula / both.
- **IO map:** for every move a **start** number (an output 1–960 or internal signal 2001–2960 this PC switches on) and
  a **done** number (any signal the robot switches on when the move is finished), and the three state signals. Under
  **All robots** the numbers every robot uses; under **M1** … **M6** only what is different on that robot (an empty box
  uses the number for all robots). The first robot has no left-side moves and the last no right-side ones. Nothing is
  filled in by the program, except the one number the owner gave: output 1 starts "Lower into the tunnel" on every
  robot. A real Kawasaki AS robot plays the ball game only when every move it can be sent has both numbers.
- **A robot with only its coming-down signal** (LOWER has a start number and no done number) plays no ball game but
  stands by: on **Start** that signal goes on and stays on while the monitor is down (the film starts after
  `asIo.simpleMoveSeconds`, 6 s), and it goes off when the film ends (counted as up after the same time). Meanwhile
  the screens play the logo animation.
- **Network:** each robot's address and kind. (`"pretend": true` in `settings.json` still gives a pretend robot for
  testing without hardware; the panels no longer offer it.)
- **Stop all:** the brain sends nothing more, moves not yet started are forgotten and every start signal is switched
  off. It is not an emergency stop. **Start again** connects every robot afresh and sends it to Park.
- **Test** (IO map, with a robot chosen): one move on that robot, only while stopped and after the map is saved.

In `settings.json` the numbers for all robots are in `asIo.moves` and `asIo.states`, a robot's own in
`robots.<id>.io`.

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

Each move then has two signal numbers in `asIo.moves`: `start` (an output 1–960 or internal 2001–2960 that this PC
switches on) and `done` (any signal the robot's AS program switches on when the move is finished; inputs 1001–1960
are fine). One move at a time, in the order received:

1. wait until `done` is off, 2. switch `start` on, 3. wait until `done` is on, 4. switch `start` off and count the move
as READY. The AS program must then switch `done` off again.

A tilt is listed by its angle: `TILT LEFT` (normal, `normalTiltDeg`), `TILT LEFT QUICK` (a visitor is waiting) and
`TILT LEFT ROCK` (only one robot up). A move with no numbers, or one that takes longer than `moveTimeoutSeconds`, takes
the robot out of the game (FAULT); **Reconnect** brings it back. `faultSignal`, if set, is a signal the robot switches on
when something is wrong. The robot does not report its tilt: the ball rolls on the angle each move ends at.

The **Robot IO** section of the status page is the IO panel from `kawasaki_io_app.py`: per robot an output grid
(1..`outputCount`), any signal ON / OFF / Read, ALL OFF; for the selected robots one common signal ON / OFF, ALL OFF,
connect and disconnect. It uses the same connection as the game. Close `kawasaki_io_app.py` while the controller runs: the
Kawasaki controller may not accept two terminal sessions.

| `asIo` setting | Meaning |
|---|---|
| `moves` | `start` and `done` signal for every move (`null` = not set yet) |
| `states` | `down` (in the tunnel), `up` (above the tunnel), `fault`: signals the robot keeps on while that is true (`null` = not used) |
| `faultSignal` | Older name of `states.fault`; still read |
| `statePollMs` | How often `down` and `up` are read |
| `outputCount` | Outputs shown on the IO panel |
| `pollMs`, `ioPollMs` | How often the running move's `done` and the panel's outputs are read |
| `moveTimeoutSeconds` | Longest a move may take |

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
