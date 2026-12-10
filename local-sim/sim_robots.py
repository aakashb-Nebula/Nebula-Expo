"""
sim_robots.py -- LOCAL TEST ONLY (test tooling, not used by the exhibition). Dummy Kawasaki AS robot controllers + one test panel.

    python sim_robots.py            start the dummy robots and the panel (http://127.0.0.1:8790/)

Each robot in the REAL show-controller/settings.json (read only, never changed) gets a dummy controller: a telnet
server on its own loopback address (M1 -> 127.0.10.1, M2 -> 127.0.10.2, ...) on the robot's real port. It speaks the
same AS terminal the real controllers speak and that show_controller.py already uses (login "as", SIGNAL n / -n,
TYPE SIG(n), TYPE BITS(n,count)), and holds a signal table: outputs 1-960, inputs 1001-1960 (read-only from the
terminal: E1078), internals 2001-2960.

The robot brain (show_controller.py, unchanged, real settings) connects to the real addresses (192.168.0.x:23); the
translation layer redirect/sitecustomize.py, active only in processes started by local-sim's launchers, turns those
connections to the dummy robots, with the same rule: robot k in settings.json -> 127.0.10.k.
Nothing else is added: the dummy robot does NOT move or answer by itself.
You are the robot program: in the panel you switch the robot's own signals (Steady, Throw, Start video, ...).
"Auto" (off by default) is the signal sheet answered instantly - no timers - for when clicking gets tedious.
"""

import json
import os
import re
import socket
import sys
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(REPO, "show-controller"))
import show_controller as sc                      # noqa: E402  (read only: the signal sheet and the IO map)

SETTINGS = os.path.join(REPO, "show-controller", "settings.json")     # the real settings: read only
PANEL_PORT = 8790
SIM_NET = "127.0.10.%d"                           # robot k (in settings order) listens on 127.0.10.k:23
AS_PORT = 23
VIDEO_DELAY = {"seconds": 5.0}                  # auto robot: Cabin call on -> Start video on this much later (panel)

OUT_LO, OUT_HI = 1, 960
IN_LO, IN_HI = 1001, 1960
INT_LO, INT_HI = 2001, 2960


def kind(n):
    if OUT_LO <= n <= OUT_HI:
        return "output"
    if IN_LO <= n <= IN_HI:
        return "input"
    if INT_LO <= n <= INT_HI:
        return "internal"
    return None


def strip_telnet(b):
    out, i = bytearray(), 0
    while i < len(b):
        if b[i] == 0xFF:                          # IAC: skip the command and its option
            i += 3
            continue
        out.append(b[i])
        i += 1
    return out.decode("ascii", "ignore")


# ======================================================================
# the real settings, read only; read again whenever the robot brain saves them (IO map changes on the robot panel)
# ======================================================================
class Settings:
    """show-controller/settings.json, read only"""

    def __init__(self):
        self.mtime = None
        self.cfg = {}
        self.reload()

    def reload(self):
        try:
            m = os.path.getmtime(SETTINGS)
            if m != self.mtime:
                with open(SETTINGS, "r", encoding="utf-8") as fh:
                    self.cfg = json.load(fh)
                self.mtime = m
        except (OSError, ValueError):
            pass
        return self.cfg

    def io_map(self, rid):
        return sc.io_map(self.reload(), rid)


# ======================================================================
# One dummy controller
# ======================================================================
class DummyRobot:
    def __init__(self, rid, host, port, settings, real_ip=None):
        self.id = rid
        self.host = host
        self.port = port
        self.real_ip = real_ip
        self.settings = settings
        self.lock = threading.RLock()
        self.sig = {}                             # number -> True (only the ones that are on)
        self.by = {}                              # number -> who switched it last: "PC" | "you" | "auto"
        self.auto = False
        self.log = deque(maxlen=300)
        self.session = None                       # the telnet socket of the connected terminal
        self.peer = None
        self.since = None
        self.logged_in = False
        self.reads = 0
        self.listen_error = None
        self.seq = 0                              # bumps on every change (the panel only redraws on change)
        self.cabin_at = None                      # auto robot: when Cabin call came on (it is going down until then)

    # ---- the signal table ----
    def get(self, n):
        return self.sig.get(n, False)

    def put(self, n, on, who):
        with self.lock:
            old = self.get(n)
            if on:
                self.sig[n] = True
            else:
                self.sig.pop(n, None)
            if old != bool(on):
                self.by[n] = who
                self.seq += 1
                self.note("%s %s %s%s" % ("PC  ->" if who == "PC" else "ROBOT", self.label(n),
                                          "ON" if on else "OFF", "  (auto)" if who == "auto" else ""))
            return old != bool(on)

    def label(self, n):
        m = self.settings.io_map(self.id)
        key = next((k for k in sc.SIGNAL_KEYS if m.get(k) == n), None)
        return "%d %s" % (n, "(%s)" % sc.SIGNAL_NAME[key] if key else "")

    def note(self, text):
        self.log.append("%s  %s" % (time.strftime("%H:%M:%S"), text))
        self.seq += 1

    # ---- the robot program, only when "auto" is on: the signal sheet answered at once, except the way down into
    # the cabin: Cabin call on -> it leaves Steady, goes down, and switches Start video on VIDEO_DELAY seconds later ----
    def robot_program(self):
        if not self.auto:
            self.cabin_at = None
            return
        m = self.settings.io_map(self.id)
        on = lambda k: m.get(k) is not None and self.get(m[k])          # noqa: E731
        cabin = on("cabin")
        if cabin and self.cabin_at is None:
            self.cabin_at = time.time()
            self.note("auto: going down into the cabin, Start video in %g s" % VIDEO_DELAY["seconds"])
        elif not cabin:
            self.cabin_at = None
        down = cabin and time.time() - self.cabin_at >= VIDEO_DELAY["seconds"]
        want = {
            "video": down,
            "throwRight": on("tiltRight") and not cabin,
            "throwLeft": on("tiltLeft") and not cabin,
            "atLightRight": on("lightRight") and not cabin,
            "atLightLeft": on("lightLeft") and not cabin,
            "atHome": on("home") and not cabin,
            "dancing": (on("nebulaDance") or on("efficaDance")) and not cabin,
        }
        want["steady"] = not cabin and not any(want.values())         # on the way down: no position signal
        for k, v in want.items():
            if m.get(k) is not None and sc.SIGNAL_WHO.get(k) == "read":
                self.put(m[k], v, "auto")

    # ---- the AS terminal ----
    def execute(self, line):
        """one terminal command -> the text the controller prints after the echo"""
        text = line.strip()
        up = text.upper()
        if not up:
            return ""
        mo = re.match(r"^SIGNAL\s+(.+)$", up)
        if mo:
            nums = []
            for part in mo.group(1).split(","):
                try:
                    nums.append(int(part.strip()))
                except ValueError:
                    return "(E0102) Illegal value: %s" % part.strip()
            for n in nums:
                k = kind(abs(n))
                if k == "input":
                    return "(E1078) Signal %d is an input: cannot be set" % abs(n)
                if k is None:
                    return "(E1078) Signal number out of range: %d" % abs(n)
            with self.lock:
                for n in nums:
                    self.put(abs(n), n > 0, "PC")
                self.robot_program()
            return ""
        mo = re.match(r"^TYPE\s+SIG\s*\(\s*(-?\d+)\s*\)$", up)
        if mo:
            n = int(mo.group(1))
            if kind(abs(n)) is None:
                return "(E1078) Signal number out of range: %d" % abs(n)
            self.reads += 1
            v = self.get(abs(n))
            return " %d" % (-1 if (v if n > 0 else not v) else 0)
        mo = re.match(r"^TYPE\s+BITS\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)$", up)
        if mo:
            lo, cnt = int(mo.group(1)), int(mo.group(2))
            if not 1 <= cnt <= 16 or kind(lo) is None or kind(lo) != kind(lo + cnt - 1):
                return "(E1078) Signal number out of range: BITS(%d,%d)" % (lo, cnt)
            self.reads += 1
            val = sum(1 << i for i in range(cnt) if self.get(lo + i))
            return " %d" % val
        return "(E0102) Unknown command: %s" % text

    def serve(self, conn, peer):
        with self.lock:
            if self.session is not None:
                self.note("new terminal from %s:%d - the previous session %s:%d is dropped" % (peer + self.peer))
                try:
                    self.session.close()
                except OSError:
                    pass
            self.session, self.peer, self.since, self.logged_in = conn, peer, time.time(), False
            self.note("terminal connected from %s:%d" % peer)
        buf = b""
        try:
            conn.sendall(b"\r\nlogin: ")
            while True:
                data = conn.recv(4096)
                if not data:
                    break
                buf += data
                while b"\n" in buf:
                    raw, buf = buf.split(b"\n", 1)
                    line = strip_telnet(raw).replace("\r", "")
                    if not self.logged_in:
                        self.logged_in = True
                        self.note("login: %s" % line.strip())
                        conn.sendall(b"\r\n>")
                        continue
                    out = self.execute(line)
                    reply = line.strip() + "\r\n" + (out + "\r\n" if out else "") + ">"
                    conn.sendall(reply.encode("ascii", "replace"))
        except OSError:
            pass
        finally:
            with self.lock:
                if self.session is conn:
                    self.session, self.peer, self.since = None, None, None
                    self.note("terminal disconnected")
            try:
                conn.close()
            except OSError:
                pass

    def listen(self):
        try:
            srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            srv.bind((self.host, self.port))
            srv.listen(4)
        except OSError as e:
            self.listen_error = "cannot listen on %s:%d: %s" % (self.host, self.port, e)
            print(self.listen_error)
            return
        print("  %s  dummy controller on %s:%d" % (self.id, self.host, self.port))
        while True:
            conn, peer = srv.accept()
            conn.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            threading.Thread(target=self.serve, args=(conn, peer), daemon=True).start()

    # ---- the panel ----
    def state(self):
        m = self.settings.io_map(self.id)
        with self.lock:
            return {
                "id": self.id, "host": self.host, "port": self.port, "realIp": self.real_ip,
                "connected": self.session is not None, "loggedIn": self.logged_in,
                "peer": "%s:%d" % self.peer if self.peer else None,
                "since": self.since, "auto": self.auto, "reads": self.reads, "error": self.listen_error,
                "map": m, "on": sorted(self.sig), "by": {str(n): w for n, w in self.by.items() if n in self.sig},
                "log": list(self.log)[-80:], "seq": self.seq,
            }


# ======================================================================
# The panel's web server
# ======================================================================
class Panel(BaseHTTPRequestHandler):
    robots = {}
    settings = None

    def log_message(self, *a):
        pass

    def send(self, code, body, ctype="application/json"):
        if isinstance(body, (dict, list)):
            body = json.dumps(body)
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            with open(os.path.join(HERE, "panel.html"), "rb") as fh:
                return self.send(200, fh.read(), "text/html; charset=utf-8")
        if self.path == "/api/config":
            cfg = self.settings.reload()
            tv_pages = (cfg.get("sequence") or {}).get("tvPhases") or {"6": "P6"}      # phase -> screen id (TV 2)
            tvs = sorted(set(tv_pages.values()))
            cert = os.path.exists(os.path.join(REPO, "frontend", "certs", "nebula-lan.pfx"))  # as start/nebula.ps1
            return self.send(200, {
                "brainPort": cfg.get("port", 8787), "steady": cfg.get("steadyRobot"), "showMode": cfg.get("showMode"),
                "app": "%s://localhost:5173" % ("https" if cert else "http"), "tvPages": tv_pages,
                "robots": list(self.robots), "tvScreens": tvs, "videoDelay": VIDEO_DELAY["seconds"],
                "signals": [{"key": k, "name": n, "who": w} for k, n, w, _ in sc.SIGNALS],
            })
        if self.path == "/api/state":
            self.settings.reload()
            return self.send(200, {"robots": {rid: r.state() for rid, r in self.robots.items()},
                                   "showMode": self.settings.cfg.get("showMode")})
        self.send(404, {"error": "not found"})

    def do_POST(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(n) or b"{}")
            if self.path == "/api/video-delay":
                v = float(body.get("seconds"))
                if not 0 <= v <= 120:
                    return self.send(400, {"error": "0-120 s"})
                VIDEO_DELAY["seconds"] = v
                return self.send(200, {"ok": True, "seconds": v})
            r = self.robots.get(body.get("robot"))
            if not r:
                return self.send(400, {"error": "unknown robot"})
            if self.path == "/api/set":
                num = int(body["n"])
                if kind(num) is None:
                    return self.send(400, {"error": "signal %d out of range" % num})
                with r.lock:
                    r.put(num, bool(body.get("on")), "you")
                return self.send(200, {"ok": True})
            if self.path == "/api/auto":
                with r.lock:
                    r.auto = bool(body.get("on"))
                    r.note("auto (signal sheet) %s" % ("ON" if r.auto else "OFF"))
                    r.robot_program()
                return self.send(200, {"ok": True})
            if self.path == "/api/drop":
                with r.lock:
                    if r.session is not None:
                        r.note("terminal dropped by you (cable pulled)")
                        r.session.close()
                return self.send(200, {"ok": True})
        except (ValueError, KeyError) as e:
            return self.send(400, {"error": str(e)})
        self.send(404, {"error": "not found"})


def main():
    settings = Settings()
    robots, table = {}, {}
    for i, (rid, r) in enumerate((settings.cfg.get("robots") or {}).items(), start=1):
        port = int(r.get("port") or AS_PORT)
        robots[rid] = DummyRobot(rid, SIM_NET % i, port, settings, r.get("ip"))
        table["%s:%d" % (r.get("ip"), port)] = "%s:%d" % (SIM_NET % i, port)
    print("The robot brain's real addresses -> dummy robots (redirect/sitecustomize.py, same rule):")
    for real, sim in table.items():
        print("  %s -> %s" % (real, sim))
    print("Dummy Kawasaki AS controllers (local test only):")
    for r in robots.values():
        threading.Thread(target=r.listen, daemon=True).start()

    def auto_clock():                               # the auto robots' timed step (Start video after the way down)
        while True:
            for r in robots.values():
                if r.auto and r.cabin_at is not None:
                    with r.lock:
                        r.robot_program()
            time.sleep(0.05)
    threading.Thread(target=auto_clock, daemon=True).start()
    Panel.robots, Panel.settings = robots, settings
    srv = ThreadingHTTPServer(("127.0.0.1", PANEL_PORT), Panel)
    time.sleep(0.3)
    print("")
    print("Test panel:  http://127.0.0.1:%d/" % PANEL_PORT)
    print("Robot brain: started by Test-Nebula.bat / Start-Sim.bat, with the address map (redirect folder)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
