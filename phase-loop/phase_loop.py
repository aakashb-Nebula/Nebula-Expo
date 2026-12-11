"""Phase loop: the seven common phase videos, one after the other, each on its own screen, until Ctrl+C.

Every monitor is in the cabin (no robots, no visitors, no backend). One screen plays its phase at a time; every other
screen shows only its phase title. After a phase, a 3 s pause, then the next screen plays:

    TV 1: Phase 0 -> Monitor 1: Phase 1 -> ... -> Monitor 5: Phase 5 -> TV 2: Phase 6 -> (3 s) -> Phase 0 -> ...

Silent by default: each phase plays its silent video, every slide held for its reading time. Sound on (the operator
panel's button) plays the narrated videos instead, from the next slide boundary. The operator panel also moves the
playing phase a slide back or forward, ends the phase (Next) or starts over (Restart); slides move on by themselves.

This PC runs the loop, serves the screens' page and opens the operator panel on its main display; TV 1 and TV 2 run on
their own PCs and open their screen over the network (start\\Phase-Loop-TV1.bat / -TV2.bat). Start it with
start\\Phase-Loop.bat; stop it with Ctrl+C in its window (the windows it opened on this PC close).

    python phase_loop.py                     run: this PC's screens full screen, left to right, and the operator panel
    python phase_loop.py --sim               simulation: every screen (TVs too) and the controls in one window
    python phase_loop.py --dry-run           only show which monitor gets which screen
    python phase_loop.py --no-windows        run the loop only (open the screens and /panel yourself)

Settings: phase-loop/settings.json. The videos: frontend/public/sequence/phase-<n>-silent.mp4 and phase-<n>.mp4 with
phase-videos.json (lengths and where each slide starts), rendered by phase-loop/render_videos.mjs.
Standard library only.
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import os
import re
import socket
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DECKS = ROOT / "frontend" / "public" / "phase-decks"           # the title cards' font and emblem
VIDEOS = ROOT / "frontend" / "public" / "sequence"
INDEX = VIDEOS / "phase-videos.json"
SETTINGS = HERE / "settings.json"
# the speakers chosen on the app's /audio page (Speaker A / B by device name), when it was set up on this PC
SAVED_ROUTING = ROOT / "backend" / "storage" / "processed" / "exhibition" / "audio_routing.json"
WINDOWS_ROOT = Path(os.environ.get("LOCALAPPDATA", str(HERE))) / "NebulaPhaseLoop"  # one Chrome profile per window

DEFAULTS = {
    "port": 8790,
    "pauseSeconds": 3,
    "order": [0, 1, 2, 3, 4, 5, 6],
    "sound": False,
    "screens": ["steady", "1", "2", "3", "4", "5"],
    "useMainDisplay": False,
    "speakers": {"A": "", "B": ""},
    "speakerOf": {"1": "A", "2": "A", "3": "A", "4": "B", "5": "B"},
}
NAMES = {"0": "TV 1", "1": "Monitor 1", "2": "Monitor 2", "3": "Monitor 3", "4": "Monitor 4", "5": "Monitor 5",
         "6": "TV 2", "steady": "M1 (steady)"}
TYPES = {".mp4": "video/mp4", ".ogg": "audio/ogg", ".woff2": "font/woff2", ".js": "text/javascript", ".css": "text/css",
         ".html": "text/html; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml"}
COMMANDS = ("next", "restart", "sound", "sound-on", "sound-off", "slide-next", "slide-prev")


def say(text: str) -> None:
    print(time.strftime("%H:%M:%S ") + text, flush=True)


def load_settings() -> dict:
    s = json.loads(json.dumps(DEFAULTS))
    if SETTINGS.exists():
        mine = json.loads(SETTINGS.read_text(encoding="utf-8-sig"))
        for k, v in mine.items():
            if k.startswith("_"):
                continue
            if isinstance(v, dict) and isinstance(s.get(k), dict):
                s[k].update(v)
            else:
                s[k] = v
    s["order"] = [int(n) for n in s["order"]]
    s["screens"] = [str(x) for x in s["screens"]]
    s["sound"] = bool(s["sound"])
    if any(n not in range(7) for n in s["order"]) or not s["order"]:
        raise SystemExit("settings.json: order must list phases 0-6")
    return s


def load_phases() -> dict:
    render = "Render them:  node phase-loop\\render_videos.mjs"
    if not INDEX.exists():
        raise SystemExit(f"The phase videos are missing ({INDEX.relative_to(ROOT)}). {render}")
    data = json.loads(INDEX.read_text(encoding="utf-8"))
    phases = data.get("phases") or {}
    for n in range(7):
        ph = phases.get(str(n)) or {}
        for ver in ("silent", "sound"):
            v = ph.get(ver) or {}
            if not v.get("file") or not (VIDEOS / v["file"]).exists() or not v.get("slides"):
                raise SystemExit(f"The Phase {n} {ver} video is missing (frontend\\public\\sequence). {render}")
    return {"name": data.get("name", ""), "phases": phases}


# ------------------------------------------------------------------------------------------------ the loop
class Loop:
    def __init__(self, settings: dict, decks: dict) -> None:
        self.s = settings
        self.decks = decks
        self.lock = threading.RLock()
        self.stop = threading.Event()
        self.state = {"playing": None, "start": 0, "seq": 0, "next": settings["order"][0], "nextAt": 0,
                      "round": 0, "stopped": False, "sound": settings["sound"]}
        self.seen: dict[str, float] = {}       # screen -> last time it asked for the state
        self.reports: dict[str, str] = {}      # screen -> last speaker report (printed when it changes)
        self.cmd: str | None = None            # "next" / "restart": taken by the loop

    # -- the playing phase's video (the version that plays now) and where it is
    def version(self, n: int, sound: bool | None = None) -> dict:
        sound = self.state["sound"] if sound is None else sound
        return self.decks["phases"][str(n)]["sound" if sound else "silent"]

    def _slide_at(self, n: int, t: float, sound: bool | None = None) -> int:
        slides = self.version(n, sound)["slides"]
        k = 0
        for i, s in enumerate(slides):
            if t >= s - 0.05:
                k = i
        return k

    def snapshot(self) -> dict:
        with self.lock:
            st = dict(self.state)
            now = time.time() * 1000
            if st["playing"] is not None:
                v = self.version(st["playing"])
                t = max(0.0, (now - st["start"]) / 1000)
                st.update(slide=self._slide_at(st["playing"], t), slides=v["slides"], seconds=v["seconds"])
            return dict(st, serverNow=now, phases=self.decks["phases"], name=self.decks["name"],
                        pauseSeconds=self.s["pauseSeconds"], order=self.s["order"], speakerOf=self.s["speakerOf"],
                        connected={sc: self.connected(sc) for sc in NAMES})

    def _set(self, **kw) -> None:
        with self.lock:
            self.state.update(kw)

    def connected(self, screen: str) -> bool:
        return time.time() - self.seen.get(screen, 0) < 5

    def command(self, cmd: str) -> bool:
        """the operator panel's buttons; sound and slides act at once, next / restart are taken by the loop"""
        if cmd not in COMMANDS:
            return False
        with self.lock:
            st = self.state
            n = st["playing"]
            now = time.time() * 1000
            if cmd.startswith("sound"):
                on = (not st["sound"]) if cmd == "sound" else cmd == "sound-on"
                if on == st["sound"]:
                    return True
                if n is not None:
                    # the other version, from the start of the slide that is on now
                    k = self._slide_at(n, max(0.0, (now - st["start"]) / 1000))
                    st["start"] = now - self.version(n, on)["slides"][k] * 1000
                st["sound"] = on
                say(f"  sound {'ON (narrated videos)' if on else 'OFF (silent videos, reading time)'}"
                    + (f": Phase {n} goes on from slide {k + 1}" if n is not None else ""))
                return True
            if cmd.startswith("slide"):
                if n is None:
                    return True
                slides = self.version(n)["slides"]
                k = self._slide_at(n, max(0.0, (now - st["start"]) / 1000))
                k2 = k + (1 if cmd == "slide-next" else -1)
                if k2 >= len(slides):
                    say(f"  slide forward on the last slide: Phase {n} ends")
                    self.cmd = "next"
                    return True
                k2 = max(0, k2)
                st["start"] = now - slides[k2] * 1000
                say(f"  Phase {n}: slide {k2 + 1} of {len(slides)}")
                return True
            self.cmd = cmd
            return True

    def _take(self) -> str | None:
        with self.lock:
            cmd, self.cmd = self.cmd, None
            return cmd

    def _play(self, n: int) -> str:
        """until the playing version's end (it moves with the slide buttons and the sound switch); or a command"""
        while True:
            if self.stop.wait(0.05):
                return "stop"
            cmd = self._take()
            if cmd:
                return cmd
            with self.lock:
                end = self.state["start"] + (self.version(n)["seconds"] + 0.3) * 1000  # its last frame a moment longer
            if time.time() * 1000 >= end:
                return "end"

    def _pause(self, secs: float) -> str:
        end = time.time() + secs
        while time.time() < end:
            if self.stop.wait(0.05):
                return "stop"
            cmd = self._take()
            if cmd:
                return cmd
        return "end"

    def run(self) -> None:
        pause = float(self.s["pauseSeconds"])
        order = self.s["order"]
        self._set(nextAt=(time.time() + 4) * 1000)
        if self._pause(4) == "stop":  # the screens load first
            return
        rnd, i = 0, 0
        while not self.stop.is_set():
            if i == 0:
                rnd += 1
                say(f"--- round {rnd} ---")
            n = order[i]
            ph = self.decks["phases"][str(n)]
            where = NAMES[str(n)]
            note = "" if self.connected(str(n)) else f"   (!) {where} is not connected"
            with self.lock:
                v = self.version(n)
                self.state.update(playing=n, start=time.time() * 1000, seq=self.state["seq"] + 1, round=rnd,
                                  next=None, nextAt=0)
                mode = "narrated" if self.state["sound"] else "silent"
            say(f"Phase {n} - {ph['title']} on {where} ({mode}, {v['seconds']:.1f} s, {len(v['slides'])} slides){note}")
            got = self._play(n)
            if got == "stop":
                return
            if got == "next":
                say(f"  Phase {n} ended early (Next)")
            if got == "restart":
                say("  restart from the first phase")
            i = 0 if got == "restart" else (i + 1) % len(order)
            wait = 1.0 if got == "restart" else pause
            self._set(playing=None, next=order[i], nextAt=(time.time() + wait) * 1000)
            got = self._pause(wait)
            if got == "stop":
                return
            if got == "restart":
                say("  restart from the first phase")
                i = 0
                self._set(next=order[0], nextAt=time.time() * 1000)
            # "next" during the pause: the pause ends now

    def finish(self) -> None:
        self.stop.set()
        self._set(playing=None, stopped=True)


# ------------------------------------------------------------------------------------------------ speakers
def speaker_for(settings: dict, screen: str) -> dict:
    """the device this screen's sound goes to: {label, n, match} or {} (the PC's default device)"""
    if screen in ("0", "6"):
        return {}  # TV 1 / TV 2: their own PC's speaker
    out = settings["speakerOf"].get(screen)
    if not out:
        return {}
    named = (settings["speakers"].get(out) or "").strip()
    if named:
        return {"label": named, "n": 0, "match": "contains", "output": "Speaker " + out}
    if SAVED_ROUTING.exists():
        try:
            saved = json.loads(SAVED_ROUTING.read_text(encoding="utf-8"))
            dev = (saved.get("outputs") or {}).get("speaker" + out) or {}
            if dev.get("label"):
                return {"label": dev["label"], "n": int(dev.get("n") or 0), "match": "exact", "output": "Speaker " + out}
        except (OSError, ValueError):
            pass
    return {"output": "Speaker " + out, "missing": True}


# ------------------------------------------------------------------------------------------------ the web server
def make_handler(loop: Loop, settings: dict):
    # pages are read on every request: an edit shows on the next reload

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *a) -> None:  # quiet
            pass

        def _send(self, code: int, body: bytes, ctype: str, extra: dict | None = None) -> None:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _json(self, obj) -> None:
            self._send(200, json.dumps(obj).encode(), "application/json")

        def do_HEAD(self) -> None:
            self.do_GET()

        def do_GET(self) -> None:
            u = urlparse(self.path)
            q = parse_qs(u.query)
            path = unquote(u.path)
            if path in ("/", "/index.html"):
                return self._send(200, (HERE / "screen.html").read_bytes(), "text/html; charset=utf-8")
            # the operator panel (/panel: the real screens are the monitors) and the simulation (/sim: its tiles are)
            if path in ("/sim", "/panel"):
                return self._send(200, (HERE / "panel.html").read_bytes(), "text/html; charset=utf-8")
            if path == "/favicon.ico":
                return self._send(204, b"", "text/plain")
            if path == "/state":
                sc = (q.get("screen") or [""])[0]
                if sc in NAMES:
                    if not loop.connected(sc):
                        say(f"{NAMES[sc]} connected ({self.client_address[0]})")
                    loop.seen[sc] = time.time()
                return self._json(loop.snapshot())
            if path == "/speaker":
                return self._json(speaker_for(settings, (q.get("screen") or [""])[0]))
            if path.startswith("/phase-decks/"):
                return self._file(DECKS, path[len("/phase-decks/"):])
            if path.startswith("/sequence/"):
                return self._file(VIDEOS, path[len("/sequence/"):])
            self._send(404, b"not found", "text/plain")

        def do_POST(self) -> None:
            path = urlparse(self.path).path
            if path == "/control":  # the operator panel's buttons
                cmd = (parse_qs(urlparse(self.path).query).get("do") or [""])[0]
                return self._send(204 if loop.command(cmd) else 400, b"", "text/plain")
            if path != "/report":
                return self._send(404, b"not found", "text/plain")
            try:
                n = int(self.headers.get("Content-Length") or 0)
                r = json.loads(self.rfile.read(min(n, 65536)) or b"{}")
                sc = str(r.get("screen", ""))
                line = str(r.get("text", ""))[:400]
                if sc in NAMES and line and loop.reports.get(sc) != line:
                    loop.reports[sc] = line
                    say(f"{NAMES[sc]}: {line}")
            except ValueError:
                pass
            self._send(204, b"", "text/plain")

        def _file(self, base: Path, rel: str) -> None:
            f = (base / rel).resolve()
            if base.resolve() not in f.parents or not f.is_file():
                return self._send(404, b"not found", "text/plain")
            data = f.read_bytes()
            ctype = TYPES.get(f.suffix.lower()) or mimetypes.guess_type(f.name)[0] or "application/octet-stream"
            rng = re.match(r"bytes=(\d*)-(\d*)$", self.headers.get("Range") or "")
            if rng and (rng.group(1) or rng.group(2)):  # the videos can be seeked
                size = len(data)
                if rng.group(1):
                    a = int(rng.group(1))
                    b = min(int(rng.group(2)), size - 1) if rng.group(2) else size - 1
                else:
                    a, b = max(0, size - int(rng.group(2))), size - 1
                if a > b or a >= size:
                    return self._send(416, b"", "text/plain", {"Content-Range": f"bytes */{size}"})
                return self._send(206, data[a:b + 1], ctype, {"Content-Range": f"bytes {a}-{b}/{size}", "Accept-Ranges": "bytes"})
            self._send(200, data, ctype, {"Accept-Ranges": "bytes"})

    return Handler


# ------------------------------------------------------------------------------------------------ windows (Chrome)
def find_chrome() -> str | None:
    for base in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)"), os.environ.get("LOCALAPPDATA")):
        if base:
            p = Path(base) / "Google" / "Chrome" / "Application" / "chrome.exe"
            if p.exists():
                return str(p)
    return None


def monitors() -> list[dict]:
    """this PC's monitors, left to right (the same way the exhibition's start script sees them)"""
    ps = ("Add-Type -AssemblyName System.Windows.Forms; "
          "@([System.Windows.Forms.Screen]::AllScreens | Sort-Object { $_.Bounds.X }, { $_.Bounds.Y } | ForEach-Object { "
          "@{ name = $_.DeviceName; primary = $_.Primary; x = $_.Bounds.X; y = $_.Bounds.Y; w = $_.Bounds.Width; h = $_.Bounds.Height } }) "
          "| ConvertTo-Json -Compress")
    out = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, timeout=30).stdout.strip()
    data = json.loads(out) if out else []
    return data if isinstance(data, list) else [data]


def close_windows() -> None:
    """every Chrome window the phase loop opened on this PC (now or in an earlier run)"""
    root = str(WINDOWS_ROOT).replace("'", "''")
    ps = (f"Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" -ErrorAction SilentlyContinue | "
          f"Where-Object {{ $_.CommandLine -and $_.CommandLine.Contains('{root}') }} | "
          "ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }")
    subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, timeout=60)


COMMON_FLAGS = ["--autoplay-policy=no-user-gesture-required", "--no-first-run", "--no-default-browser-check",
                "--disable-session-crashed-bubble", "--noerrdialogs", "--disable-infobars", "--disable-features=Translate",
                "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
                "--disable-backgrounding-occluded-windows"]


def open_window(chrome: str, screen: str, url: str, mon: dict) -> None:
    args = [chrome, f"--user-data-dir={WINDOWS_ROOT / ('screen-' + screen)}", "--kiosk",
            f"--window-position={mon['x'] + 40},{mon['y'] + 40}",
            "--use-fake-ui-for-media-stream",  # speaker names (to pick Speaker A / B) without a dialog
            *COMMON_FLAGS, url]
    subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def open_panel_window(chrome: str, name: str, url: str, mon: dict | None) -> None:
    """the operator panel / the simulation: an ordinary window, maximised on this PC's main display"""
    pos = [f"--window-position={mon['x'] + 40},{mon['y'] + 40}"] if mon else []
    args = [chrome, f"--user-data-dir={WINDOWS_ROOT / name}", f"--app={url}", "--start-maximized", *pos, *COMMON_FLAGS]
    subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def this_pc_addresses() -> list[str]:
    names = [socket.gethostname()]
    try:
        ips = {i[4][0] for i in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)}
        names += sorted(ip for ip in ips if not ip.startswith("127."))
    except OSError:
        pass
    return names


def busy(port: int) -> bool:
    with socket.socket() as s:
        s.settimeout(0.3)
        return s.connect_ex(("127.0.0.1", port)) == 0


# ------------------------------------------------------------------------------------------------ main
def main() -> int:
    ap = argparse.ArgumentParser(description="Play the seven common phase videos on their screens in a loop.")
    ap.add_argument("--dry-run", action="store_true", help="only show which monitor gets which screen")
    ap.add_argument("--no-windows", action="store_true", help="do not open any window (screens, panel)")
    ap.add_argument("--sim", action="store_true",
                    help="simulation: every screen (TVs too) and the controls in one window on this PC")
    ap.add_argument("--sound", action="store_true", help="start with sound on (narrated videos)")
    a = ap.parse_args()

    settings = load_settings()
    if a.sound:
        settings["sound"] = True
    decks = load_phases()
    port = int(settings["port"])
    base = f"http://localhost:{port}"
    plan, main_mon = [], None
    if not a.no_windows:
        mons = monitors()
        main_mon = next((m for m in mons if m.get("primary")), None)
        if not a.sim:
            mons = [m for m in mons if settings["useMainDisplay"] or not m.get("primary")]
            for i, sc in enumerate(settings["screens"]):
                if sc not in NAMES:
                    raise SystemExit(f"settings.json: unknown screen {sc!r} (one of {', '.join(NAMES)})")
                plan.append((sc, mons[i] if i < len(mons) else None))

    say(f"Phase loop{' SIMULATION' if a.sim else ''}: {' -> '.join(str(n) for n in settings['order'])}, "
        f"{settings['pauseSeconds']} s pause, sound {'ON' if settings['sound'] else 'OFF (silent, reading time)'}, "
        "until Ctrl+C")
    if a.sim:
        say("  every screen in one window on this PC (TV 1, M1, Monitors 1-5, TV 2); sound on the default speaker")
    for sc, mon in plan:
        where = f"{mon['name']} (x={mon['x']})" if mon else "NO MONITOR LEFT - not opened"
        say(f"  {NAMES[sc]:12s} {where}")
    if not a.sim and not a.no_windows:
        say(f"  {'Operator':12s} the control panel, on this PC's main display")
    for sc in ("0", "6") if not a.sim else ():
        if sc not in settings["screens"]:
            bat = "Phase-Loop-TV1.bat" if sc == "0" else "Phase-Loop-TV2.bat"
            say(f"  {NAMES[sc]:12s} its own PC: start\\{bat} there (MAINPC={this_pc_addresses()[0]}) -> "
                f"http://{this_pc_addresses()[0]}:{port}/?p={sc}")
    for sc in settings["speakerOf"] if not a.sim else ():
        sp = speaker_for(settings, sc)
        if sp.get("missing"):
            say(f"  (!) {sp['output']} is not chosen yet: {NAMES[sc]} plays on this PC's default speaker when sound is "
                "on. Set it in phase-loop\\settings.json (\"speakers\") or on the app's /audio page.")
            break
    if a.dry_run:
        return 0
    if busy(port):
        raise SystemExit(f"Port {port} is in use: is the phase loop already running? (close its window first)")
    if not a.sim and (busy(5173) or busy(8787)):
        say("  (!) The exhibition (Nebula.bat) seems to be running too: its windows are on the same monitors. "
            "Stop it with Nebula.bat stop.")

    loop = Loop(settings, decks)
    # the simulation stays on this PC; the real loop is reached by the TV PCs
    server = ThreadingHTTPServer(("127.0.0.1" if a.sim else "0.0.0.0", port), make_handler(loop, settings))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    if a.sim:
        say(f"Simulation: {base}/sim")
    else:
        say(f"Serving the screens on port {port}: {', '.join(f'http://{h}:{port}/' for h in this_pc_addresses())}")
        say(f"Operator panel: {base}/panel")

    chrome = find_chrome() if not a.no_windows else None
    if not a.no_windows and not chrome:
        say("  (!) Google Chrome is not installed: open the screens yourself.")
    if chrome:
        close_windows()
        for sc, mon in plan:
            if mon:
                open_window(chrome, sc, f"{base}/?p={sc}", mon)
                time.sleep(1.0)
        open_panel_window(chrome, "sim" if a.sim else "panel", f"{base}/{'sim' if a.sim else 'panel'}", main_mon)

    worker = threading.Thread(target=loop.run, daemon=True)
    worker.start()
    try:
        while worker.is_alive():
            worker.join(0.5)
    except KeyboardInterrupt:
        pass
    say("Stopping...")
    loop.finish()
    time.sleep(1.2)  # the other PCs' screens see "stopped" and go back to their title
    if chrome:
        close_windows()
    server.shutdown()
    say("Stopped.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(0)
