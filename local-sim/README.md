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

## Test-Master.bat: the real Master.bat, five virtual robots

`Test-Master.bat` (start) / `Test-Master.bat stop` / `Test-Master.bat auto`.

The same idea for `start\Master.bat` (five robots, no M1, Phase Zero on a separate TV). Test visitors are kept out
of the exhibition's real records (their own folder in `%TEMP%`, no copy to Supabase).

`Test-Master.bat auto` runs the whole show by itself (`master_e2e.cjs`) and prints PASSED or FAILED:

- **5 virtual robots** with real travel times: Cabin call on → Steady off, the monitor travels down for 6 s, only
  then Start video on; Cabin call off → Start video off, 5 s up, only then Steady on (`--lower`, `--raise`).
- **5 virtual monitors**: the real display pages, each in its own (hidden) browser window, looked at several times
  a second.
- **1 visitor** on the Phase Zero page at this PC's network address (as the TV opens it): picks a sector, types a
  company name, starts.

It checks, for the whole visit: a monitor shows its deck only while its robot is down; the only signal the PC switches
on is Cabin call; the phases run 1 to 5 in order; a monitor whose robot is not down shows the two logos in turn; M1 is
never contacted; and it prints the timings. Screenshots and `report.json` go to `%TEMP%\nebula-master-e2e`.

```
Test-Master.bat auto                                   quick: 5 s per slide
Test-Master.bat auto --slide 30 --lower 10 --raise 8   the show's slide timing, slower robots
node master_e2e.cjs --sector healthcare --company "Sunrise Hospital"     (the show already started by Test-Master.bat)
```

## Start-Sim.bat: robots only

Dummy robots + the real robot brain (real settings, through the translation layer) + the panel, without the app.
The panel's monitors show the brain's frames.
