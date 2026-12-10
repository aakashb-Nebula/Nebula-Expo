# Local robot simulation (for testing on a PC without the robots)

Test tooling only: the exhibition never uses anything in this folder, and nothing outside it depends on it.
`start\Nebula.bat` (production) never loads the translation layer; only the launchers in here do.

## Test-Nebula.bat: the real Nebula.bat, robots and monitors simulated

`Test-Nebula.bat` (start) / `Test-Nebula.bat stop`.

1. **Dummy robots + sim panel** (`sim_robots.py`, `http://127.0.0.1:8790/`): one Kawasaki AS controller per robot in
   the real `show-controller/settings.json` (read only), on `127.0.10.k` and the robot's real port. They speak the
   real AS terminal (login `as`, `SIGNAL n / -n`, `TYPE SIG(n)`, `TYPE BITS(n,count)`, inputs refused with E1078) and
   do not move or answer by themselves.
2. **The real `start\Nebula.bat start`, unchanged.** The robot brain reads the real settings and connects to the
   real addresses (`192.168.0.x:23`).
3. **The translation layer** (`redirect\sitecustomize.py`): `Test-Nebula.bat` puts `redirect\` on `PYTHONPATH`, so
   only the Python processes it starts (robot brain, backend) load it. It turns exactly the robots' addresses to the
   dummy robots: robot k in settings.json → `127.0.10.k`, worked out again on every connection. It is fail-safe: in
   those processes a robot address never reaches the network, and with no dummy robots running the connection just
   fails. Production (`Nebula.bat` double-clicked) never loads it.
4. **Virtual monitors** in the sim panel: steady, Phases 1-5 and TV 2 (Phase 6), each showing its **real display
   page** (`/display/…`, the same page a kiosk window shows, connected to the real backend and robot brain). This
   PC has fewer monitors than the exhibition, so Nebula.bat opens what fits and the panel shows all of them. A
   monitor's selector switches it to the brain's frames, or off.

In the panel, per robot: the PC → robot signals live, the robot → PC signals you click (you are the robot program),
an outputs grid, any signal by number (inputs such as a Start cycle button), a log, **drop link** (a cable pull), and
**auto robot** (off by default: answers the signal sheet at once, no timers). **App backend messages** stand in for
the backend; you don't need them with Test-Nebula.bat, where the real backend runs.

Run `Nebula.bat stop` first if a normal session is running (ports 8787 / 8000 / 5173).

## Start-Sim.bat: robots only

Dummy robots + the real robot brain (real settings, through the translation layer) + the panel, without the app.
The panel's monitors show the brain's frames.
