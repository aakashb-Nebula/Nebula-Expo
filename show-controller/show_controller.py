"""
show_controller.py -- the tunnel ball game show controller, in one Python script.

    python show_controller.py                         (uses settings.json next to this file)
    python show_controller.py --settings other.json

What runs inside:
  * The game brain: owns the ball, tells the robots (M1..M6) which move to make and the tunnel screens what to show.
    Exhibition layout: robot M1 holds Screen 2 and is steady (settings.json "steadyRobot": "M1": it is never called to
    the cabin, it only plays the ball game or the effica / nebula text); M2..M6 hold Screens 3..7 (Phases 1..5) and
    come down for the visitor. Screen 1 (Phase 0) and Screen 8 (Phase 6) have no robot.
  * The robots, each its own kind (settings.json, robots.<id>):
      - "protocol": "as"    the Kawasaki AS terminal over telnet (port 23), the logic of kawasaki_io_app.py. The robot is
                            driven with the signals of the robots' signal sheet (SIGNALS below; the numbers are in
                            settings.json, asIo.signals, and on the robot panel's IO map).
      - "protocol": "line"  a robot program that speaks the tunnel's text messages (port 10000).
      - "pretend": true     a pretend robot inside this PC, for testing without hardware.
  * The control panel  http://<this-pc>:8787/  : game status, robot network settings and the robot IO panel
      MASTER:    Connect ALL / Disconnect ALL, status dots, select robots, one common signal ON / OFF, ALL OFF,
                 phone remote (one robot), log
      per robot: output grid with output count, any signal ON / OFF / Read, ALL OFF, log
  * The live connection  ws://<this-pc>:8787/tunnel/ws  : the tunnel screens, the control panel and the app's backend.

Only the Python standard library is used: nothing to install.
The Kawasaki classes below (KawasakiAS, IoController, the phone remote) are copied unchanged from kawasaki_io_app.py;
that file is not imported and not changed. Close kawasaki_io_app.py while this runs: the robot controller may accept
only one terminal session.
"""

import asyncio
import base64
import hashlib
import hmac
import json
import math
import os
import queue
import random
import re
import secrets
import socket
import struct
import sys
import threading
import time
import traceback
from collections import deque
from concurrent.futures import Future
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace as NS
from urllib.parse import parse_qs, urlparse

# ======================================================================
# AS telnet client
# ======================================================================
DEFAULT_HOST = "192.168.0.1"
DEFAULT_PORT = 23
CRLF = b"\r\n"
OUT_LO, OUT_HI = 1, 960
IN_LO, IN_HI = 1001, 1960
INT_LO, INT_HI = 2001, 2960


class SignalError(ValueError):
    """Signal number is not settable (input, or out of range)."""


def _strip_telnet(b):
    out = bytearray()
    i = 0
    n = len(b)
    while i < n:
        c = b[i]
        if c == 0xFF:               # telnet IAC -> skip command + option
            i += 3
            continue
        out.append(c)
        i += 1
    return out.decode("ascii", "ignore")


def _parse_last_int(text):
    tail = text.split(")")[-1] if ")" in text else text
    ints = re.findall(r"-?\d+", tail)
    return int(ints[-1]) if ints else None


def signal_kind(n):
    if OUT_LO <= n <= OUT_HI:
        return "output"
    if IN_LO <= n <= IN_HI:
        return "input"
    if INT_LO <= n <= INT_HI:
        return "internal"
    return "unknown"


LOGIN_WAIT_SECONDS = 5.0            # how long a robot controller may take to print its "login:" prompt


class KawasakiAS:
    def __init__(self, host=DEFAULT_HOST, port=DEFAULT_PORT, timeout=3.0,
                 real_run=True, verbose=False):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.real_run = real_run
        self.verbose = verbose
        self.sock = None

    def connect(self):
        if not self.real_run:
            return True
        self.sock = socket.create_connection((self.host, self.port), self.timeout)
        self.sock.settimeout(self.timeout)
        # some controllers print "login:" only a second or more after the connection opens: wait for it (or for the
        # AS prompt, when no login is asked), else every command afterwards is taken as a login name
        banner = _strip_telnet(self._recv_until(("login", ">"), LOGIN_WAIT_SECONDS))
        if "login" in banner.lower():
            self._send_line("as")
            self._recv_until((">",), LOGIN_WAIT_SECONDS)
        return True

    def _recv_until(self, marks, timeout):
        """read until the text holds one of `marks` (case ignored), or `timeout` seconds have passed"""
        if not self.real_run or self.sock is None:
            return b""
        end = time.time() + timeout
        buf = b""
        self.sock.settimeout(0.1)
        try:
            while time.time() < end:
                try:
                    b = self.sock.recv(4096)
                except socket.timeout:
                    continue
                if not b:
                    break
                buf += b
                text = _strip_telnet(buf).lower()
                if any(m in text for m in marks):
                    time.sleep(0.05)               # the rest of the line (the prompt's trailing space)
                    try:
                        buf += self.sock.recv(4096)
                    except socket.timeout:
                        pass
                    break
        finally:
            self.sock.settimeout(self.timeout)
        return buf

    def close(self):
        if self.sock is not None:
            try:
                self.sock.close()
            except OSError:
                pass
            self.sock = None

    def _send_line(self, text):
        if self.real_run:
            self.sock.sendall(text.encode("ascii") + CRLF)

    def _recv_raw(self, settle=0.25):
        if not self.real_run or self.sock is None:
            return b""
        time.sleep(settle)
        chunks = []
        self.sock.settimeout(0.5)
        try:
            while True:
                b = self.sock.recv(1024)
                if not b:
                    break
                chunks.append(b)
        except socket.timeout:
            pass
        finally:
            self.sock.settimeout(self.timeout)
        return b"".join(chunks)

    def _recv_until_prompt(self, timeout=1.5):
        if not self.real_run or self.sock is None:
            return b""
        end = time.time() + timeout
        buf = b""
        self.sock.settimeout(0.2)
        while time.time() < end:
            try:
                b = self.sock.recv(4096)
            except socket.timeout:
                if _strip_telnet(buf).rstrip().endswith(">"):
                    break
                continue
            if not b:
                break
            buf += b
            if _strip_telnet(buf).rstrip().endswith(">"):
                break
        return buf

    def command(self, text, fast=True):
        self._send_line(text)
        raw = self._recv_until_prompt() if fast else self._recv_raw()
        return _strip_telnet(raw)

    @staticmethod
    def _assert_settable(n):
        k = signal_kind(n)
        if k == "input":
            raise SignalError("signal %d is an INPUT (read-only; E1078). Use "
                              "pendant Signal-Simulation." % n)
        if k == "unknown":
            raise SignalError("signal %d out of settable range "
                              "(outputs 1-960, internals 2001-2960)." % n)

    def set_signal(self, n, on):
        self._assert_settable(n)
        return self.command("SIGNAL %d" % (n if on else -n))

    def read_signal(self, n):
        reply = self.command("TYPE SIG(%d)" % n)
        if "(E" in reply:
            return None
        m = re.search(r"SIG\(\s*\d+\s*\)\s*(-?\d+)", reply)
        if m:
            return int(m.group(1)) == -1
        ints = re.findall(r"(?<![\w(])(-?\d+)(?![\w)])", reply)
        if not ints:
            return None
        return int(ints[-1]) == -1

    def read_block(self, lo, count):
        out = {}
        done = 0
        while done < count:
            chunk = min(16, count - done)
            start = lo + done
            reply = self.command("TYPE BITS(%d,%d)" % (start, chunk))
            val = _parse_last_int(reply) if "(E" not in reply else None
            for i in range(chunk):
                out[start + i] = bool((val >> i) & 1) if val is not None else None
            done += chunk
        return out


# ======================================================================
# Thread-safe controller
# ======================================================================
class IoController:
    def __init__(self, host="192.168.0.1", port=23, timeout=3.0):
        self.host = host
        self.port = port
        self.timeout = timeout
        self._lock = threading.Lock()
        self._k = None

    def connect(self):
        with self._lock:
            k = KawasakiAS(self.host, self.port, timeout=self.timeout,
                           real_run=True, verbose=False)
            k.connect()
            self._k = k

    def disconnect(self):
        with self._lock:
            if self._k is not None:
                self._k.close()
            self._k = None

    def _reconnect_locked(self):
        try:
            if self._k is not None:
                self._k.close()
        except OSError:
            pass
        k = KawasakiAS(self.host, self.port, timeout=self.timeout,
                       real_run=True, verbose=False)
        k.connect()
        self._k = k

    def _require(self):
        if self._k is None:
            raise RuntimeError("not connected")

    def set_output(self, n, on):
        with self._lock:
            self._require()
            try:
                self._k.set_signal(n, on)
            except SignalError:
                raise
            except OSError:
                self._reconnect_locked()
                self._k.set_signal(n, on)
            return self._k.read_signal(n)

    def read_signal(self, n):
        with self._lock:
            self._require()
            try:
                return self._k.read_signal(n)
            except OSError:
                self._reconnect_locked()
                return self._k.read_signal(n)

    def read_block(self, lo, count):
        with self._lock:
            self._require()
            try:
                return self._k.read_block(lo, count)
            except OSError:
                self._reconnect_locked()
                return self._k.read_block(lo, count)

    def all_off(self, nums):
        with self._lock:
            self._require()
            for n in nums:
                try:
                    self._k.set_signal(n, False)
                except SignalError:
                    pass
            return {n: self._k.read_signal(n) for n in nums}


# ======================================================================
# Phone web server
# ======================================================================
def build_page(outputs, token, title):
    btns = "\n".join(
        '<button class="io" id="b%d" onclick="tog(%d)">OUT %d<span class="st">--</span></button>'
        % (n, n, n) for n in outputs)
    return """<!doctype html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>__TITLE__</title>
<style>
 :root{color-scheme:dark}
 *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
 body{margin:0;background:#0d1117;color:#e6edf3;font:16px/1.3 system-ui,sans-serif}
 header{padding:14px 16px;background:#161b22;border-bottom:1px solid #30363d;
        display:flex;align-items:center;justify-content:space-between}
 h1{font-size:17px;margin:0;font-weight:600}
 #conn{font-size:12px;padding:3px 8px;border-radius:10px;background:#30363d}
 #conn.ok{background:#1f6f3d}#conn.bad{background:#8b2020}
 .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;padding:16px}
 button.io{appearance:none;border:1px solid #30363d;border-radius:14px;
   background:#21262d;color:#e6edf3;padding:22px 10px;font-size:18px;font-weight:600;
   display:flex;flex-direction:column;align-items:center;gap:8px;min-height:96px}
 button.io.on{background:#238636;border-color:#2ea043}
 button.io .st{font-size:13px;font-weight:500;opacity:.85}
 button.io:disabled{opacity:.6}
 .bar{padding:0 16px 24px}
 #alloff{width:100%;padding:16px;border:none;border-radius:14px;background:#8b2020;
   color:#fff;font-size:17px;font-weight:600}
</style></head><body>
<header><h1>__TITLE__</h1><span id="conn">...</span></header>
<div class="grid">
__BTNS__
</div>
<div class="bar"><button id="alloff" onclick="alloff()">ALL OFF</button></div>
<script>
 const T="__TOKEN__", OUTS=__OUTS__;
 const pending={};
 let fails=0, inflight=false;
 function setBtn(n,on,known){
   const b=document.getElementById("b"+n); if(!b) return;
   if(known===false){b.classList.remove("on");b.querySelector(".st").textContent="--";return;}
   b.classList.toggle("on",!!on);
   b.querySelector(".st").textContent=on?"ON":"OFF";
 }
 function paint(state){
   const now=Date.now();
   for(const n of OUTS){
     const p=pending[n], sv=state[n];
     if(p && now<p.until){
       if(sv===p.v){delete pending[n]; setBtn(n,sv,true);}
       else setBtn(n,p.v,true);
     }else{
       if(p) delete pending[n];
       if(sv===true||sv===false) setBtn(n,sv,true); else setBtn(n,null,false);
     }
   }
 }
 function conn(ok,txt){const c=document.getElementById("conn");c.textContent=txt;c.className=ok?"ok":"bad";}
 async function jget(url,ms){
   const c=new AbortController(); const t=setTimeout(()=>c.abort(), ms||2500);
   try{const r=await fetch(url,{signal:c.signal,cache:"no-store"}); return await r.json();}
   finally{clearTimeout(t);}
 }
 async function poll(){
   if(inflight) return; inflight=true;
   try{
     const j=await jget("/api/state?_="+Date.now(),2500);
     if(j && j.state){const st={}; for(const k in j.state) st[+k]=j.state[k];
       paint(st); fails=0; conn(true,"live");}
     else{fails++; conn(false,(j&&j.error)||"no robot");}
   }catch(e){fails++; if(fails>=2) conn(false,"offline");}
   finally{inflight=false;}
 }
 async function tog(n){
   const b=document.getElementById("b"+n);
   const on=!b.classList.contains("on");
   pending[n]={v:on,until:Date.now()+3000};
   setBtn(n,on,true);
   b.disabled=true; setTimeout(()=>{b.disabled=false;},250);
   try{await jget("/api/set?n="+n+"&v="+(on?1:0)+"&t="+T,2500);}catch(e){}
   setTimeout(poll,500);
 }
 async function alloff(){
   for(const n of OUTS){pending[n]={v:false,until:Date.now()+3000}; setBtn(n,false,true);}
   try{await jget("/api/alloff?t="+T,2500);}catch(e){}
   setTimeout(poll,500);
 }
 (function loop(){ poll().finally(()=>setTimeout(loop,1200)); })();
</script></body></html>""" \
        .replace("__BTNS__", btns) \
        .replace("__TOKEN__", token) \
        .replace("__TITLE__", title) \
        .replace("__OUTS__", json.dumps(list(outputs)))


class _Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, body, ctype="application/json", code=200):
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(body)
        except OSError:
            pass

    def _json(self, obj, code=200):
        self._send(json.dumps(obj), "application/json", code)

    def do_GET(self):
        srv = self.server
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path in ("/", "/index.html"):
            return self._send(srv.page_html, "text/html; charset=utf-8")
        if u.path == "/api/state":
            st = srv.worker.get_state()
            return self._json({"state": {str(n): st.get(n) for n in srv.outputs}})
        if u.path == "/api/set":
            if q.get("t", [""])[0] != srv.token:
                return self._json({"error": "bad token"}, 403)
            try:
                n = int(q["n"][0])
                v = q.get("v", ["1"])[0] in ("1", "true", "on")
                srv.worker.post_set(n, v)
                return self._json({"n": n, "accepted": True})
            except Exception as e:                       # noqa: BLE001
                return self._json({"error": str(e)}, 400)
        if u.path == "/api/alloff":
            if q.get("t", [""])[0] != srv.token:
                return self._json({"error": "bad token"}, 403)
            srv.worker.post_alloff()
            return self._json({"accepted": True})
        self._send("not found", "text/plain", 404)


class IoWebServer:
    def __init__(self, worker, outputs, port=8080, token="0000", title="Kawasaki IO"):
        self.worker = worker
        self.outputs = list(outputs)
        self.port = port
        self.token = token
        self.title = title
        self._httpd = None

    def start(self):
        httpd = ThreadingHTTPServer(("0.0.0.0", self.port), _Handler)
        httpd.worker = self.worker
        httpd.outputs = self.outputs
        httpd.token = self.token
        httpd.page_html = build_page(self.outputs, self.token, self.title)
        self._httpd = httpd
        threading.Thread(target=httpd.serve_forever, daemon=True).start()

    def stop(self):
        if self._httpd is not None:
            self._httpd.shutdown()
            self._httpd.server_close()
            self._httpd = None


def local_ips(robot_host="192.168.0.1"):
    ips = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect((robot_host, 1))
        ips.append(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip not in ips and not ip.startswith("127."):
                ips.append(ip)
    except OSError:
        pass
    return ips


# ======================================================================
# Settings and small helpers
# ======================================================================
HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_ROBOT_PORT = 10000
IPV4 = re.compile(r"(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}")

# The signals of the robots' signal sheet, the same on every robot. "set": this PC switches it (the robot reads
# it); "read": the robot switches it (this PC reads it). The numbers are the sheet's; the robot panel can change them.
SIGNALS = [
    # key,        name,          who,    number
    ("cabin",      "Cabin call",  "set",  1),    # visitor is in the cabin: the robot goes in and plays the video
    ("tiltRight",  "Tilt right",  "set",  11),   # throwing robot: go to the full right tilt and hold while on
    ("tiltLeft",   "Tilt left",   "set",  12),
    ("lightRight", "Light tilt right", "set", 15),   # receiving robot: go to a small right tilt and hold while on
    ("lightLeft",  "Light tilt left",  "set", 16),
    ("quick",      "Quick speed", "set",  13),   # move fast (the pass before a visitor goes in)
    ("home",       "Go home",     "set",  14),   # go to the home safe position and hold while on
    ("throwRight", "Throw right", "read", 31),   # on: right tilt reached, the ball is released to the right
    ("throwLeft",  "Throw left",  "read", 32),
    ("steady",     "Steady",      "read", 33),   # at the steady position, ready to catch the ball
    ("atHome",     "At home",     "read", 34),
    ("atLightRight", "Light tilted right", "read", 35),   # on: the small right tilt is reached
    ("atLightLeft",  "Light tilted left",  "read", 36),
    ("video",      "Start video", "read", 6),    # on for a few seconds once the robot is inside the cabin
]
SIGNAL_KEYS = [k for k, _, _, _ in SIGNALS]
SET_KEYS = [k for k, _, who, _ in SIGNALS if who == "set"]
SIGNAL_NAME = {k: name for k, name, _, _ in SIGNALS}
SIGNAL_DEFAULT = {k: n for k, _, _, n in SIGNALS}
SIGNAL_WHO = {k: who for k, _, who, _ in SIGNALS}
ONE_AT_A_TIME = ("tiltRight", "tiltLeft", "lightRight", "lightLeft", "home")   # the sheet: only one of these may be on
# the receiving robot's light tilt came later: a robot without these numbers catches at Steady, as before
OPTIONAL_KEYS = ("lightRight", "lightLeft", "atLightRight", "atLightLeft")

AS_DEFAULTS = {
    "outputCount": 16,          # outputs shown on the IO panel (1..count); a robot's own "count" wins
    "pollMs": 100,              # how often the robot's signals are read
    "ioPollMs": 500,            # how often the IO panel's outputs are read (BITS)
    "moveTimeoutSeconds": 20,   # a tilt, or the way back to steady, may take this long
    "cabinTimeoutSeconds": 60,  # the way into the cabin, or back out of it, may take this long
    "simpleMoveSeconds": 6,     # with no Start video signal number: the film starts this long after Cabin call
    "cabinSeconds": 33,         # how long a robot stays in the cabin after the video starts (a robot's own wins)
    "rejoinSeconds": 5,         # a robot that was too slow is taken back this long after, once it stands at Steady
    "faultSignal": None,        # optional: a signal the robot keeps on while something is wrong (FAULT / CLEAR)
}


LOG_DIR = None                     # main(): the "logs" folder next to settings.json; None = console only
_log_lock = threading.Lock()


def log(msg):
    t = time.time()
    line = "%s.%03d %s" % (time.strftime("%H:%M:%S", time.localtime(t)), int(t * 1000) % 1000, msg)
    print(line, flush=True)
    to_file(line, t)


def to_file(line, t=None):
    """the robot brain's log, kept on disk (logs/robot-brain-YYYY-MM-DD.log): it outlives the console window"""
    if not LOG_DIR:
        return
    t = time.time() if t is None else t
    try:
        with _log_lock:
            os.makedirs(LOG_DIR, exist_ok=True)
            with open(os.path.join(LOG_DIR, time.strftime("robot-brain-%Y-%m-%d.log", time.localtime(t))), "a",
                      encoding="utf-8") as f:
                f.write(line + "\n")
    except OSError:
        pass                                   # a full or locked disk never stops the show


_FLOAT = re.compile(r"\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?")


def parse_float(v):
    """like JavaScript's parseFloat: the number at the start of the text, else nan"""
    if isinstance(v, bool) or v is None:
        return math.nan
    if isinstance(v, (int, float)):
        return float(v)
    m = _FLOAT.match(str(v))
    return float(m.group(0)) if m else math.nan


def finite(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def num_text(v):
    """a number as the robots read it: 10, not 10.0"""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


def sign(x):
    return (x > 0) - (x < 0)


def whole(v):
    """a whole number from JSON (5, 5.0 or "5"), else None"""
    if isinstance(v, bool) or v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return int(f) if math.isfinite(f) and f.is_integer() else None


def is_sig(n):
    return isinstance(n, int) and not isinstance(n, bool) and n > 0


def load_settings(path):
    with open(path, "r", encoding="utf-8") as f:
        cfg = json.load(f)
    robots = cfg.get("robots") or {}
    for rid, r in list(robots.items()):
        # an address alone ("192.168.10.11") is a real robot on the default port
        if isinstance(r, str):
            robots[rid] = {"ip": r, "port": DEFAULT_ROBOT_PORT, "pretend": False, "protocol": "line"}
        else:
            robots[rid] = dict({"port": DEFAULT_ROBOT_PORT, "pretend": False, "protocol": "line"}, **r)
    cfg["robots"] = robots
    # Kawasaki AS robots: the sheet's signal numbers until the robot panel changes them
    a = cfg.get("asIo") or {}
    cfg["asIo"] = dict(AS_DEFAULTS, **{k: v for k, v in a.items() if k not in ("moves", "states", "statePollMs")})
    sig = a.get("signals")
    cfg["asIo"]["signals"] = ({k: whole(sig.get(k)) for k in SIGNAL_KEYS} if isinstance(sig, dict)
                              else dict(SIGNAL_DEFAULT))
    return cfg


def io_map(cfg, rid):
    """the signal numbers robot `rid` uses: its own where they are filled in, else the ones for all robots"""
    common = (cfg.get("asIo") or {}).get("signals") or {}
    own = (((cfg.get("robots") or {}).get(rid) or {}).get("io") or {}).get("signals") or {}
    return {k: own[k] if is_sig(own.get(k)) else (common[k] if is_sig(common.get(k)) else None) for k in SIGNAL_KEYS}


def map_missing(cfg, rid):
    """the signals of robot `rid` that have no number yet"""
    m = io_map(cfg, rid)
    return [k for k in SIGNAL_KEYS if m[k] is None and k not in OPTIONAL_KEYS]


def cabin_seconds(cfg, rid):
    """how long robot `rid` stays in the cabin after its video has started"""
    own = parse_float(((cfg.get("robots") or {}).get(rid) or {}).get("cabinSeconds"))
    if finite(own) and own > 0:
        return own
    v = parse_float((cfg.get("asIo") or {}).get("cabinSeconds"))
    return v if finite(v) and v > 0 else AS_DEFAULTS["cabinSeconds"]


def validate_map(inp, cfg):
    """check what the robot panel's IO map sends; returns (common, per robot, cabin seconds per robot, errors)"""
    errors = []

    def part(src, who):
        src = src if isinstance(src, dict) else {}
        out = {}
        for k in SIGNAL_KEYS:
            v = src.get(k)
            what = "%s, %s" % (who, SIGNAL_NAME[k])
            if v is None or v == "":
                out[k] = None
                continue
            n = whole(v)
            kind = signal_kind(n) if n is not None else "unknown"
            if kind == "unknown":
                errors.append("%s: %s is not a signal number (1-960, 1001-1960 or 2001-2960)" % (what, v))
                n = None
            elif k in SET_KEYS and kind == "input":
                errors.append("%s: %d is an input; this PC can only switch outputs (1-960) and internal signals "
                              "(2001-2960)" % (what, n))
                n = None
            out[k] = n
        return out

    if not isinstance(inp, dict):
        return None, None, None, ["no signal map sent"]
    common = part(inp.get("common"), "all robots")
    robots, cabin = {}, {}
    src = inp.get("robots") if isinstance(inp.get("robots"), dict) else {}
    secs = inp.get("cabinSeconds") if isinstance(inp.get("cabinSeconds"), dict) else {}
    for rid in cfg["robots"]:
        own = part(src.get(rid), rid)
        # only what is filled in is kept: an empty box means "as for all robots"
        robots[rid] = {k: n for k, n in own.items() if n is not None}
        used = {}
        for k in SIGNAL_KEYS:
            n = robots[rid].get(k, common[k])
            if n is None:
                continue
            if n in used:
                errors.append("%s: %s and %s both have number %d" % (rid, SIGNAL_NAME[used[n]], SIGNAL_NAME[k], n))
            used[n] = k
        if rid in secs and secs[rid] not in (None, ""):
            v = parse_float(secs[rid])
            if not finite(v) or not 1 <= v <= 600:
                errors.append("%s: time in the cabin must be from 1 to 600 seconds" % rid)
            else:
                cabin[rid] = int(v) if float(v).is_integer() else v
    return common, robots, cabin, list(dict.fromkeys(errors))


def save_settings(path, cfg):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(json.dumps(cfg, indent=2) + "\n")
    os.replace(tmp, path)  # never a half-written settings file


def validate_robots(inp, ids):
    """check the network settings sent by the control panel; every robot must be given"""
    errors = []
    robots = {}
    if not isinstance(inp, dict):
        return robots, ["no robot settings sent"]
    seen = {}
    for rid in ids:
        r = inp.get(rid)
        if not isinstance(r, dict) or not r:
            errors.append("%s: missing" % rid)
            continue
        ip = str(r.get("ip") if r.get("ip") is not None else "").strip()
        port = whole(r.get("port"))
        pretend = bool(r.get("pretend"))
        protocol = "as" if r.get("protocol") == "as" else "line"
        if not IPV4.fullmatch(ip):
            errors.append('%s: "%s" is not an IP address (example: 192.168.10.11)' % (rid, ip))
        if port is None or not 1 <= port <= 65535:
            errors.append("%s: port must be a whole number from 1 to 65535" % rid)
        key = "%s:%s" % (ip, port)
        if not pretend and key in seen:
            errors.append("%s: same address as %s" % (rid, seen[key]))
        if not pretend:
            seen[key] = rid
        robots[rid] = {"ip": ip, "port": port, "pretend": pretend, "protocol": protocol}
    return robots, errors


def move_parts(line, cfg):
    """a brain move ("TILT RIGHT 17") -> (name, side, quick): ("TILT", "RIGHT", True)"""
    parts = str(line).strip().upper().split()
    name = parts[0] if parts else ""
    side = parts[1] if len(parts) > 1 and parts[1] in ("LEFT", "RIGHT") else ""
    quick = "QUICK" in parts
    if name == "TILT" and len(parts) > 2:
        deg = parse_float(parts[2])
        quick = quick or (not math.isnan(deg) and deg > cfg.get("normalTiltDeg", 10) + 0.01)
    return name, side, quick


# ======================================================================
# A robot on the Kawasaki AS terminal (the logic of kawasaki_io_app.py, driven by the game)
# ======================================================================
class AsRobotLink:
    """
    One robot driven through its Kawasaki AS terminal. Like kawasaki_io_app.py's IoWorker, ONE background thread owns
    the robot's telnet session (IoController / KawasakiAS) and does everything in turn, so the panel never blocks:
    the IO panel's commands, the phone remote, polling the outputs (BITS), and the game's moves.

    The game's side is like any other robot: moves go in with send(); HELLO, READY <MOVE>, ALIVE, FAULT and CLEAR come
    back. The robot itself only knows the signals of the signal sheet (SIGNALS); each move, one at a time, in the
    order received, is done with them:
        TILT / THROW <side>      that side's Tilt on (Quick speed too for a fast pass); READY when the robot's Throw
                                 signal for that side comes on. The tilt stays on until the next move.
        DOCK / CATCH / BRAKE <side>   the receiving robot: that side's Light tilt on; READY when its Light tilted
                                 signal comes on. (With LIFT - the throwing robot - or with no numbers for the
                                 light tilt: as PARK.)
        PARK, DOCK, BRAKE, CATCH, LEVEL    every Tilt and Quick speed off; READY when Steady is on.
        WINDUP                   nothing to do: READY at once.
        LOWER                    Cabin call on; READY when Start video comes on (the film starts then).
        RAISE                    Cabin call off (the robot has usually done that itself); READY when Steady is on.
    Only one of Tilt right, Tilt left, Light tilt right, Light tilt left and Go home is ever on. A signal with no number, or a move that takes too long,
    reports FAULT: the robot leaves the game until it is reconnected.
    """

    def __init__(self, rid, addr, io, cfg, count=None):
        self.id = rid
        self.host = addr["ip"]
        self.port = int(addr["port"])
        self.io = io                    # line(id, text), gone(id), log(msg): safe to call from this thread
        self.cfg = cfg
        self.asio = dict(AS_DEFAULTS, **(cfg.get("asIo") or {}))
        self.count = max(1, min(64, whole(count) or whole(self.asio["outputCount"]) or 16))
        self.state = "connecting"       # connecting | connected | waiting | closed
        self.last_error = None
        self.retry = 1.0
        self.move_fault = None          # why the game handshake failed (until reconnected, or back at steady)
        self._late = 0.0                # a move took too long: when to look whether the robot is back at steady
        self.log = deque(maxlen=200)    # this robot's log, for the IO panel
        self._closed = False
        self._wake = threading.Event()
        self._jobs = queue.Queue()      # IO panel / phone commands: (fn, future)
        self._moves = deque()           # moves received, not started yet
        self._cur = None                # the move running now
        self._sig_fault = False
        self.home = False               # Go home is held on (robot panel)
        self.sig = {}                   # the signals as last read: key -> True | False | None
        self._away = "?"                # what the brain was last told (STATE DOWN)
        self._answer_at = 0.0           # when the controller last gave a real answer (it is alive)
        self._cache = {}
        self._cache_lock = threading.Lock()
        self._thread = threading.Thread(target=self._run, name="as-%s" % rid, daemon=True)
        self._thread.start()

    # ---- the game's side (same as the other robot links) ----
    def send(self, line):
        if self.state != "connected" or self.move_fault:
            return
        self._moves.append(line)
        self._wake.set()

    def close(self):
        was = self.state
        self._closed = True
        self.state = "closed"
        self._wake.set()
        if was == "connected":
            self.io.gone(self.id)

    def info(self):
        cur = self._cur
        return {"state": self.state, "error": self.move_fault or self.last_error, "move": cur["key"] if cur else None}

    # ---- the IO panel's side (each returns a concurrent Future) ----
    def _job(self, fn):
        fut = Future()
        if self.state != "connected":
            fut.set_exception(RuntimeError("not connected"))
            return fut
        self._jobs.put((fn, fut))
        self._wake.set()
        return fut

    def set_signal(self, n, on):
        def run(c):
            try:
                st = c.set_output(n, on)
            except SignalError as e:
                self._logln("signal %d refused: %s" % (n, e))
                raise
            if 1 <= n <= self.count:
                self._update_cache({n: st})
            self._logln("OUT %d -> %s" % (n, "ON" if on else "OFF"))
            self._journal("out", n, bool(on), self._key_of(n), "by hand (IO panel)")
            return st
        return self._job(run)

    def read_signal(self, n):
        def run(c):
            v = c.read_signal(n)
            self._logln("read %d -> %s" % (n, "ON" if v is True else ("OFF" if v is False else "err")))
            return v
        return self._job(run)

    def cancel(self):
        """the brain took this robot out of the ball game (not answering, fault, its screen gone): the moves it was
        given belong to a pass that is over, so the ones not started are forgotten and the one under way is dropped
        (Tilts and Quick speed off). The robot is sent to Park again when it rejoins. Cabin call is left alone."""
        self._moves.clear()
        if self.state != "connected":
            return

        def run(c):
            cur, self._cur = self._cur, None
            if cur and cur["name"] in ("LOWER", "RAISE"):
                self._cur = cur             # a visitor's monitor going down / up finishes as it is
                return
            self._commands_off(c)
            if cur:
                self._logln("out of the ball game: move %s dropped, tilt off" % cur["key"])
        self._job(run)

    def halt(self, home=None):
        """
        Stop all: forget the moves not started yet; both Tilts and Quick speed go off (the robot waits at steady).
        home True / False also switches Go home on / off. Cabin call is left alone: a robot in a cabin finishes there.
        """
        self._moves.clear()
        if home is not None:
            self.home = bool(home)

        def run(c):
            self._cur = None
            self._commands_off(c, also_home=home is not None)
            if home:
                self._set(c, "home", True)
            self._logln("STOP: moves cancelled, tilt off%s" % (
                "" if home is None else ", Go home on" if home else ", Go home off"))
        if self.state == "connected":
            self._job(run)

    def set_key(self, key, on):
        """one signal by hand (robot panel, only while stopped). Of Tilt right, Tilt left and Go home only one is on"""
        def run(c):
            if key not in SET_KEYS:
                raise ValueError("%s is switched by the robot, not by this PC" % SIGNAL_NAME.get(key, key))
            if io_map(self.cfg, self.id)[key] is None:
                raise ValueError("%s has no number yet (IO map)" % SIGNAL_NAME[key])
            if on and key in ONE_AT_A_TIME:
                for other in ONE_AT_A_TIME:
                    if other != key:
                        self._set(c, other, False)
            self._set(c, key, on)
            self._logln("by hand: %s %s" % (SIGNAL_NAME[key], "ON" if on else "OFF"))
        return self._job(run)

    def release(self):
        """the robot brain is stopping: Cabin call, both Tilts, both Light tilts, Quick speed and Go home off, then the
        connection closes (nothing this PC switched stays on in the robot). Returns a Future"""
        self._moves.clear()

        def run(c):
            self._cur = None
            for key in ("cabin", "tiltRight", "tiltLeft", "lightRight", "lightLeft", "quick", "home"):
                try:
                    self._set(c, key, False)
                except SignalError as e:
                    self._logln("%s cannot be switched off: %s" % (SIGNAL_NAME[key], e))
            self._logln("released: every signal this PC switches is off")
            self._closed = True
        return self._job(run)

    def all_off(self):
        def run(c):
            st = c.all_off(self.output_nums())
            self._update_cache(st)
            self._logln("ALL OFF")
            self._journal("out", None, False, None, "ALL OFF (IO panel)")
            return st
        return self._job(run)

    def set_count(self, n):
        self.count = n
        with self._cache_lock:
            self._cache = {k: v for k, v in self._cache.items() if k <= n}
        self._wake.set()

    def output_nums(self):
        return list(range(1, self.count + 1))

    # the phone remote (kawasaki_io_app.py's IoWebServer) calls these, as it called IoWorker's
    def get_state(self):
        with self._cache_lock:
            return dict(self._cache)

    def post_set(self, n, on):
        self.set_signal(int(n), bool(on))

    def post_alloff(self):
        self.all_off()

    # ---- the background thread ----
    def _logln(self, msg):
        self.log.append("%s  %s" % (time.strftime("%H:%M:%S"), msg))
        self.io.log("%s: %s" % (self.id, msg))

    def _emit(self, line):
        self.io.line(self.id, line)

    def _journal(self, way, n, on, key=None, why=None):
        """tell the signal panel: a signal this PC switched ("out", to the robot) or one the robot changed ("in")"""
        f = getattr(self.io, "signal", None)
        if f:
            f(self.id, way, n, on, key, why)

    def _key_of(self, n):
        m = io_map(self.cfg, self.id)
        return next((k for k in SIGNAL_KEYS if m.get(k) == n), None)

    def _set_state(self, s):
        if not self._closed:
            self.state = s

    def _sleep(self, seconds):
        self._wake.wait(seconds)
        self._wake.clear()

    def _update_cache(self, d):
        with self._cache_lock:
            self._cache.update(d)

    def _fail_jobs(self, why):
        while True:
            try:
                item = self._jobs.get_nowait()
            except queue.Empty:
                return
            if item and item[1].set_running_or_notify_cancel():
                item[1].set_exception(RuntimeError(why))

    def _run(self):
        while not self._closed:
            self._set_state("connecting")
            c = IoController(self.host, self.port)
            try:
                c.connect()
            except Exception as e:                 # noqa: BLE001
                if self._closed:
                    return
                err = str(e) or e.__class__.__name__
                if err != self.last_error:
                    self._logln("connect failed: %s" % err)
                self.last_error = err
                self._set_state("waiting")
                self._sleep(self.retry)
                self.retry = min(5.0, self.retry * 2)
                continue
            if self._closed:
                c.disconnect()
                return
            try:
                self._serve(c)
            except Exception as e:                 # noqa: BLE001
                if not self._closed:
                    self.last_error = str(e) or e.__class__.__name__
            try:
                c.disconnect()
            except Exception:                      # noqa: BLE001
                pass
            self._moves.clear()
            self._cur = None
            self._fail_jobs("disconnected")
            with self._cache_lock:
                self._cache = {}
            if self._closed:
                self._logln("disconnected")
                return
            if self.state == "connected":
                self._logln("connection lost: %s" % self.last_error)
                self.io.gone(self.id)
            self._set_state("waiting")
            self._sleep(self.retry)
            self.retry = min(5.0, self.retry * 2)
        self._fail_jobs("disconnected")

    def _serve(self, c):
        self._set_state("connected")
        self.last_error = None
        self.retry = 1.0
        self.move_fault = None
        self._late = 0.0
        self._sig_fault = False
        self._answer_at = time.time()
        self._logln("connected %s:%d" % (self.host, self.port))
        self.sig = {}
        self._away = "?"
        self._commands_off(c, also_home=not self.home)
        try:                                       # left on by a crash or a kill: the robot goes back to Steady
            self._set(c, "cabin", False)
        except SignalError as e:
            self._logln("Cabin call cannot be switched off: %s" % e)
        if self.home:
            self._set(c, "home", True)             # Go home is still pressed on the robot panel
        self._read_signals(c)                      # the brain hears where the robot is before it hears HELLO
        self._emit("HELLO")
        self._emit("CLEAR")
        last_io = 0.0
        last_alive = 0.0
        while not self._closed:
            t0 = time.time()
            self._run_jobs(c)
            self._read_signals(c)
            self._step_move(c)
            self._rejoin()
            fault = (self.cfg.get("asIo") or {}).get("faultSignal")
            if is_sig(fault):
                self._check_fault(c, fault)
            if time.time() - last_io >= self.asio["ioPollMs"] / 1000.0:
                self._poll(c)
                last_io = time.time()
            # alive only while the controller really answers (an open socket alone is not enough)
            if time.time() - last_alive >= 1.0 and time.time() - self._answer_at < 2.5:
                self._emit("ALIVE")
                last_alive = time.time()
            self._sleep(max(0.005, self.asio["pollMs"] / 1000.0 - (time.time() - t0)))

    def _run_jobs(self, c):
        while True:
            try:
                fn, fut = self._jobs.get_nowait()
            except queue.Empty:
                return
            if not fut.set_running_or_notify_cancel():
                continue
            try:
                fut.set_result(fn(c))
            except Exception as e:                 # noqa: BLE001
                fut.set_exception(e)
                if isinstance(e, OSError):
                    raise                          # the connection is gone: reconnect

    def _read(self, c, n):
        v = c.read_signal(n)
        if v is not None:
            self._answer_at = time.time()
        return v

    def _poll(self, c):
        block = c.read_block(1, self.count)
        if any(v is not None for v in block.values()):
            self._answer_at = time.time()
        self._update_cache(block)

    def _set(self, c, key, on, force=True):
        """switch one of this PC's signals; False if it has no number (nothing sent). force False: only if it differs"""
        n = io_map(self.cfg, self.id)[key]
        if not is_sig(n):
            return False
        if not force and self.sig.get(key) is bool(on):
            return True
        c.set_output(n, on)
        self.sig[key] = bool(on)
        self._journal("out", n, bool(on), key, self._cur["key"] if self._cur else None)
        return True

    def _commands_off(self, c, also_home=False):
        """both Tilts and Quick speed off (and Go home): the robot waits at steady. Cabin call is never touched here"""
        for key in ("tiltRight", "tiltLeft", "lightRight", "lightLeft", "quick") + (("home",) if also_home else ()):
            try:
                self._set(c, key, False, force=key not in OPTIONAL_KEYS)
            except SignalError as e:
                self._logln("%s cannot be switched: %s" % (SIGNAL_NAME[key], e))

    def _read_signals(self, c):
        """read the signals (numbers next to each other in one BITS question) and tell the brain what changed"""
        m = io_map(self.cfg, self.id)
        nums = sorted({n for n in m.values() if is_sig(n)})
        vals = {}
        i = 0
        while i < len(nums):
            j = i
            while j + 1 < len(nums) and nums[j + 1] - nums[i] < 16:
                j += 1
            vals.update(c.read_block(nums[i], nums[j] - nums[i] + 1))
            i = j + 1
        if any(v is not None for v in vals.values()):
            self._answer_at = time.time()
        prev = self.sig
        self.sig = {k: vals.get(m[k]) if is_sig(m[k]) else None for k in SIGNAL_KEYS}
        for k in SIGNAL_KEYS:
            # the robot's own outputs (Throw, Steady, At home, Light tilted, Start video): every change, for the panel
            if SIGNAL_WHO[k] == "read" and self.sig[k] is not None and prev.get(k) != self.sig[k]:
                self._journal("in", m[k], self.sig[k], k)
        # not a robot to pass the ball to: it is called into its cabin, or sent home
        gone = [self.sig[k] for k in ("cabin", "home", "atHome")]
        away = True if any(v is True for v in gone) else (None if all(v is None for v in gone) else False)
        if away != self._away:
            self._away = away
            self._emit("STATE DOWN %s" % ("?" if away is None else int(away)))

    def _step_move(self, c):
        cur = self._cur
        if cur:
            if cur["done"]():
                self._cur = None
                self._logln("move %s done (%.1f s)" % (cur["key"], time.time() - cur["at"]))
                self._emit("READY %s" % cur["name"])
            elif time.time() - cur["at"] > cur["timeout"]:
                self._cur = None
                if cur["name"] == "LOWER":
                    # the film plays only on the robot's Start video signal: without it, Cabin call goes off (the
                    # robot goes back to Steady), the robot leaves the game and the Start button can be pressed again
                    try:
                        self._set(c, "cabin", False)
                    except SignalError as e:
                        self._logln("Cabin call cannot be switched off: %s" % e)
                self._commands_off(c)
                self._fault("%s: %s within %s s" % (cur["key"], cur["why"], num_text(cur["timeout"])))
                self._late = time.time() + float(self.asio["rejoinSeconds"])
            return
        if not self._moves:
            return
        line = self._moves.popleft()
        name, side, quick = move_parts(line, self.cfg)
        key = " ".join(x for x in (name, side, "QUICK" if quick else "") if x)
        m = io_map(self.cfg, self.id)
        a = self.asio
        need, done, why, timeout = [], None, "", float(a["moveTimeoutSeconds"])
        sig = lambda k: self.sig.get(k) is True                       # noqa: E731
        try:
            if name in ("TILT", "THROW") and side:
                tilt, other, throw = (("tiltRight", "tiltLeft", "throwRight") if side == "RIGHT"
                                      else ("tiltLeft", "tiltRight", "throwLeft"))
                need = [tilt, other, throw] + (["quick"] if quick else [])
                if not [k for k in need if m[k] is None]:
                    self._set(c, other, False, force=False)
                    self._set(c, "lightRight", False, force=False)
                    self._set(c, "lightLeft", False, force=False)
                    self._set(c, "home", False, force=False)
                    self._set(c, "quick", quick, force=False)
                    self._set(c, tilt, True)
                    done, why = (lambda: sig(throw)), "no %s signal (%d)" % (SIGNAL_NAME[throw], m[throw])
            elif (name in ("DOCK", "BRAKE", "CATCH") and side and "LIFT" not in str(line).upper().split()
                  and m["lightRight" if side == "RIGHT" else "lightLeft"] is not None
                  and m["atLightRight" if side == "RIGHT" else "atLightLeft"] is not None):
                # the receiving robot: a light tilt towards the robot that throws; READY when it is reached
                light, other, reached = (("lightRight", "lightLeft", "atLightRight") if side == "RIGHT"
                                         else ("lightLeft", "lightRight", "atLightLeft"))
                for k in ("tiltRight", "tiltLeft", other, "home", "quick"):
                    self._set(c, k, False, force=False)
                self._set(c, light, True, force=False)
                done, why = (lambda: sig(reached)), "no %s signal (%d)" % (SIGNAL_NAME[reached], m[reached])
            elif name in ("PARK", "LEVEL", "DOCK", "BRAKE", "CATCH"):
                need = ["tiltRight", "tiltLeft", "steady"]
                if not [k for k in need if m[k] is None]:
                    self._commands_off(c)
                    done, why = (lambda: sig("steady")), "no Steady signal (%d)" % m["steady"]
            elif name == "WINDUP":
                done = lambda: True                                    # noqa: E731
            elif name == "LOWER":
                # the film plays only once the robot is in the cabin and switches Start video on (no timer)
                need = ["cabin", "video"]
                if m["cabin"] is not None and m["video"] is not None:
                    self._commands_off(c)
                    self._set(c, "cabin", True)
                    done, timeout = (lambda: sig("video")), float(a["cabinTimeoutSeconds"])
                    why = "no Start video signal (%d)" % m["video"]
            elif name == "RAISE":
                need = ["cabin"]
                if m["cabin"] is not None:
                    self._set(c, "cabin", False)
                    if m["steady"] is None:
                        until = time.time() + float(a.get("simpleMoveSeconds") or 6)
                        done = lambda: time.time() >= until            # noqa: E731
                        timeout = math.inf
                    else:
                        done = lambda: sig("steady") and not sig("cabin")      # noqa: E731
                        why, timeout = "not back at steady", float(a["cabinTimeoutSeconds"])
            else:
                self._fault('unknown move "%s"' % line)
                return
        except SignalError as e:
            self._fault("%s: %s" % (key, e))
            return
        missing = [SIGNAL_NAME[k] for k in need if m[k] is None]
        if missing:
            self._fault('%s: no number for %s (robot panel, IO map)' % (key, ", ".join(missing)))
            return
        self._cur = {"key": key, "name": name, "done": done, "why": why, "at": time.time(), "timeout": timeout}
        self._logln("move %s started" % key)

    def _check_fault(self, c, n):
        on = self._read(c, n) is True
        if on == self._sig_fault:
            return
        self._sig_fault = on
        if on:
            self._logln("fault signal %d is on" % n)
            self._emit("FAULT")
        elif not self.move_fault:
            self._logln("fault signal %d is off" % n)
            self._emit("CLEAR")

    def _rejoin(self):
        """a robot that was only too slow comes back by itself, once it stands at Steady again"""
        if not (self.move_fault and self._late and time.time() >= self._late):
            return
        if self.sig.get("steady") is True:
            self.move_fault = None
            self._late = 0.0
            self._logln("back at Steady: rejoins the game")
            if not self._sig_fault:
                self._emit("CLEAR")

    def _fault(self, why):
        self._late = 0.0
        self.move_fault = why
        self._moves.clear()
        self._logln("FAULT: %s" % why)
        self._emit("FAULT")


# ======================================================================
# A robot running the tunnel's own robot program (text messages over TCP)
# ======================================================================
class LineLink:
    """
    The network link to a robot program that listens on its IP and port: one move per line out, the robot's replies
    line by line back (READY <MOVE>, ANGLE <degrees>, ALIVE, FAULT, CLEAR). Reconnects by itself.
    """

    def __init__(self, rid, addr, io):
        self.id = rid
        self.addr = addr
        self.io = io
        self.writer = None
        self.state = "connecting"
        self.last_error = None
        self.closed = False
        self.task = asyncio.ensure_future(self._run())

    async def _run(self):
        retry = 1.0
        try:
            while not self.closed:
                self.state = "connecting"
                try:
                    reader, writer = await asyncio.wait_for(
                        asyncio.open_connection(self.addr["ip"], int(self.addr["port"])), 5)
                except Exception as e:             # noqa: BLE001
                    self.last_error = "no answer within 5 s" if isinstance(e, asyncio.TimeoutError) else (
                        getattr(e, "strerror", None) or str(e) or e.__class__.__name__)
                    self.state = "waiting"
                    await asyncio.sleep(retry)
                    retry = min(5.0, retry * 2)
                    continue
                sock = writer.get_extra_info("socket")
                if sock is not None:
                    sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)  # ANGLE about 20 times a second
                    sock.setsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)
                self.writer = writer
                self.state = "connected"
                self.last_error = None
                retry = 1.0
                self.io.log("%s: connected to %s:%s" % (self.id, self.addr["ip"], self.addr["port"]))
                self.io.line(self.id, "HELLO")
                buf = ""
                try:
                    while True:
                        chunk = await reader.read(4096)
                        if not chunk:
                            break
                        parts = re.split(r"\r\n|\n|\r", buf + chunk.decode("latin1"))
                        buf = parts.pop()
                        for line in parts:
                            line = line.strip()
                            if line:
                                self.io.line(self.id, line)
                        if len(buf) > 4096:
                            buf = ""               # never a valid message
                except (OSError, ConnectionError) as e:
                    self.last_error = str(e) or e.__class__.__name__
                self.writer = None
                writer.close()
                self.state = "waiting"
                self.io.gone(self.id)
                await asyncio.sleep(retry)
                retry = min(5.0, retry * 2)
        except asyncio.CancelledError:
            if self.writer is not None:
                self.writer.close()

    def send(self, line):
        if self.state == "connected" and self.writer is not None:
            self.writer.write((line + "\r\n").encode("latin1"))

    def close(self):
        was = self.state
        self.closed = True
        self.task.cancel()
        if was == "connected":
            self.io.gone(self.id)
        self.state = "closed"

    def info(self):
        return {"state": self.state, "error": self.last_error}


# ======================================================================
# Pretend robots (test without hardware)
# ======================================================================
def _ease(x):
    return 2 * x * x if x < 0.5 else 1 - (-2 * x + 2) ** 2 / 2


_SIDE = {"LEFT": -1, "RIGHT": 1}


class PretendRobots:
    """
    Answer exactly like the real robot programs will (same moves, READY <MOVE>, ANGLE while moving, ALIVE every
    second), so the whole game can be tested without hardware. Its own move times are simulated; the brain never
    relies on them.
    """

    def __init__(self, cfg, deliver):
        self.cfg = cfg
        self.deliver = deliver
        self.bots = {}

    def add(self, rid):
        if rid in self.bots:
            return
        self.bots[rid] = NS(id=rid, queue=[], cur=None, angle=0.0, pose="park", alive=True, fault=False,
                            beat=1.0, angleT=0.0)

    def remove(self, rid):
        self.bots.pop(rid, None)

    def has(self, rid):
        return rid in self.bots

    def command(self, rid, line):
        b = self.bots.get(rid)
        if b and b.alive and not b.fault:
            b.queue.append(line)

    def tool(self, rid, action):
        """pretend faults for testing: unplug (goes silent), plug, fault, clear"""
        b = self.bots.get(rid)
        if not b:
            return False
        if action == "unplug":
            b.alive = False
        elif action == "plug":
            b.alive = True
        elif action == "fault":
            b.fault = True
            b.queue = []
            b.cur = None
            self.deliver(rid, "FAULT")
        elif action == "clear":
            b.fault = False
            self.deliver(rid, "CLEAR")
        else:
            return False
        if action in ("unplug", "plug"):
            b.queue = []
            b.cur = None
        return True

    def plan(self, b, line):
        p = self.cfg["pretend"]
        parts = line.strip().split()
        name = parts[0] if parts else ""
        a1 = parts[1] if len(parts) > 1 else None
        a2 = parts[2] if len(parts) > 2 else None
        s = _SIDE.get(a1, 0)

        def tilt(to, rate):
            return {"to": to, "dur": max(0.2, abs(to - b.angle) / rate)}

        if name == "PARK":
            if b.pose == "park" and abs(b.angle) < 0.1:
                dur = 0.05
            else:
                dur = 0.4 if b.pose == "park" else p["parkSeconds"]
            return dict(name=name, to=0.0, pose="park", dur=dur)
        if name == "DOCK":
            return dict(name=name, to=0.0, pose="docked-lifted" if a2 == "LIFT" else "docked", dur=p["dockSeconds"])
        if name == "TILT":
            deg = parse_float(a2)
            if math.isnan(deg) or deg == 0:
                deg = self.cfg["normalTiltDeg"]
            rate = p["quickTiltDegPerSecond"] if deg > self.cfg["normalTiltDeg"] else p["tiltDegPerSecond"]
            return dict(name=name, pose=b.pose, **tilt(s * deg, rate))
        if name == "BRAKE":
            return dict(name=name, pose=b.pose, to=s * self.cfg["brakeDeg"], dur=0.25)
        if name == "LEVEL":
            return dict(name=name, pose=b.pose, **tilt(0.0, p["tiltDegPerSecond"]))
        if name == "WINDUP":
            return dict(name=name, pose="windup", to=-s * 6.0, dur=0.5)
        if name == "THROW":
            ts = p.get("throwSeconds")
            return dict(name=name, pose="throw", to=s * 9.0, dur=0.3 if ts is None else ts)
        if name == "CATCH":
            return dict(name=name, pose="catch", to=s * 8.0, dur=0.6)
        if name == "LOWER":
            return dict(name=name, pose="down", to=0.0, dur=p["lowerSeconds"])
        if name == "RAISE":
            return dict(name=name, pose="park", to=0.0, dur=p["raiseSeconds"])
        return None

    def tick(self, dt):
        for b in list(self.bots.values()):
            if not b.alive:
                continue
            b.beat += dt
            if b.beat >= 1:
                b.beat = 0.0
                self.deliver(b.id, "ALIVE")
            if b.fault:
                continue
            if not b.cur and b.queue:
                m = self.plan(b, b.queue.pop(0))
                if m:
                    b.cur = dict(m, frm=b.angle, t=0.0)
            c = b.cur
            if not c:
                continue
            c["t"] += dt
            u = min(1.0, c["t"] / c["dur"])
            a = c["frm"] + (c["to"] - c["frm"]) * _ease(u)
            moving = abs(c["to"] - c["frm"]) > 0.01
            b.angle = a
            b.angleT += dt
            # reportAngle false: a robot that does not report its angle while moving (the controller must cope)
            if moving and self.cfg["pretend"].get("reportAngle") is not False and (b.angleT >= 0.05 or u >= 1):
                b.angleT = 0.0
                self.deliver(b.id, "ANGLE %.2f" % a)
            if u >= 1:
                b.pose = c["pose"]
                b.cur = None
                self.deliver(b.id, "READY %s" % c["name"])


# ======================================================================
# The game brain
# ======================================================================
SCREEN_W = 0.531
SCREEN_H = 0.299
BALL_R = 0.028
HW = SCREEN_W / 2
FALL_G = 9.81        # the short drop off the raised edge onto the next screen, and the bounces
BOUNCE = 0.3         # how much of its fall speed the ball keeps when it bounces
ANGLE_HOLD = 0.12    # carry the reported angle on at the robot's tilt speed for at most this long
CABINET = 2.0        # metres between cabinet centres
SOLO_RECHECK = 1.2


def dir_name(d):
    return {1: "RIGHT", -1: "LEFT"}.get(int(d))


LOGO_WORDS = ("both", "effica", "nebula")


class Brain:
    """
    The one owner of the ball and of every decision.

    - The robots know nothing about the game. The brain sends them moves; a robot replies READY <MOVE> when it is in
      position, and the next step of a pass waits for that reply. Nothing moves on a timer.
    - While a robot tilts it reports ANGLE <degrees>; the ball rolls with that real angle (a robot that does not report
      it gets the angle its move ends at).
    - The screens only draw: frame() says, for each screen, what to show (GAME / VIDEO / LOGO) and where the ball is.

    Angle sign: positive = the right-hand side (towards the last screen) is lower, so the ball rolls right.
    Distances are in metres on the real 24" screen (0.531 x 0.299 m).
    While every monitor is up the screens play the logo show (effica / nebula) and the ball is put away.
    """

    def __init__(self, cfg, send, log=None, event=None):
        self.cfg = cfg
        self.send = send
        self.log_out = log or (lambda msg: None)
        self.event_out = event or (lambda rid, pos: None)   # a monitor's position changed (for the app)
        # test only: end a pretend video after cfg.testVideoSeconds; off while the app reports the real end of each film
        self.auto_video_end = True
        self.ids = list(cfg["robots"].keys())
        self.robots = [NS(id=rid, i=i, online=False, fault=False,
                          mode="out",           # out | starting | game | lower | video | raise
                          req=False,            # a visitor is waiting: leave the game
                          hurry=False,          # has the ball and a visitor is waiting: pass it on quickly
                          quickSent=False,
                          pending=[],           # moves sent and not yet READY
                          targets=[],           # the angle each pending move ends at
                          angle=0.0, angleRate=0.0, angleAt=-math.inf, sentAt=-math.inf, lastSeen=-math.inf,
                          videoT=0.0, rock=1,
                          sigDown=None, sigUp=None,     # the robot's own state signals (None = not told)
                          awaySince=None,
                          logoLost=None)        # since when it is not up while the logo show plays (a blip?)
                       for i, rid in enumerate(self.ids)]
        self.blocked = {}                   # robot id -> why it may not play yet (its IO map is not filled in)
        self.lower_only = set()             # blocked robots that can still come down for a visitor (LOWER has a signal)
        self.t0 = 0.0
        self.stopped = False                # Stop all (robot panel): nothing is sent until the game is started again
        self.screens = {}                   # screen id -> number of connected windows
        self.ball = NS(mode="none")         # none | held | flight | parked | stowed (logo show: all monitors up)
        self.dir = 1
        self.words = {}                     # screen index -> 'effica' | 'nebula'
        self.logoT = 0.0
        self.logo_was_on = False
        self.logo_req = 0.0                 # a logo button was pressed: seconds of logo show still to play (0 = none)
        self.logo_req_at = -math.inf        # when it was pressed (a request that cannot start within a minute lapses)
        self.on_drop = None                 # ShowController: a robot left the ball game -> its link forgets old moves
        self.pass_ = None
        self.solo = False
        self.time = 0.0
        self.started = False
        self.log = []
        self.stats = {"passes": 0, "throws": 0, "presents": 0, "rescues": 0}

    def opt(self, key, default):
        v = self.cfg.get(key)
        return default if v is None else v

    def note(self, msg):
        self.log.insert(0, (self.time, msg))
        if len(self.log) > 100:
            self.log.pop()
        self.log_out(msg)

    def position(self, r):
        """where a monitor is, for the app: up | lowering | down | raising | out"""
        return {"game": "up", "starting": "up", "standby": "up", "lower": "lowering", "video": "down",
                "raise": "raising"}.get(r.mode, "out")

    def positions(self):
        return {r.id: self.position(r) for r in self.robots}

    def moved(self, r):
        self.event_out(r.id, self.position(r))

    def robot(self, rid):
        for r in self.robots:
            if r.id == rid:
                return r
        return None

    def busy(self, r):
        return len(r.pending) > 0

    def cmd(self, r, name, *args):
        r.pending.append(name)
        r.targets.append(self.target_angle(r, name, args))
        r.sentAt = self.time
        self.send(r.id, " ".join([name] + [num_text(a) if isinstance(a, (int, float)) else str(a) for a in args]))

    def target_angle(self, r, name, args):
        """the tilt a move ends at; only used if the robot does not report its angle"""
        s = 1 if args and args[0] == "RIGHT" else (-1 if args and args[0] == "LEFT" else 0)
        if name == "TILT":
            v = parse_float(args[1]) if len(args) > 1 else math.nan
            if math.isnan(v) or v == 0:
                v = self.cfg["normalTiltDeg"]
            return s * v
        if name == "BRAKE":
            return s * self.cfg["brakeDeg"]
        if name in ("WINDUP", "THROW", "CATCH"):
            return r.angle
        return 0.0

    def angle_now(self, r):
        """the robot's tilt now: the last report, carried on briefly at the robot's own tilt speed"""
        age = self.time - r.angleAt
        if not (age > 0) or age > ANGLE_HOLD:
            return r.angle
        return r.angle + r.angleRate * age

    def ok(self, r):
        return (r.online and not r.fault and r.id not in self.blocked
                and (not self.cfg.get("requireScreens") or self.screens.get(r.id, 0) > 0))

    def away(self, r):
        """the robot itself says it is not above the tunnel: its "down" signal is on, or its "up" signal is off"""
        return r.sigDown is True or (r.sigUp is False and not self.busy(r))

    def reset(self):
        """start the game again from nothing (after Stop all): every robot goes to Park first"""
        for r in self.robots:
            r.online = False
            r.mode = "out"
            r.req = r.hurry = r.quickSent = False
            r.pending = []
            r.targets = []
            r.awaySince = None
            self.moved(r)
        self.ball = NS(mode="none")
        self.pass_ = None
        self.solo = False
        self.started = False
        self.dir = 1
        self.t0 = self.time                 # the wait for slow robots (startWaitSeconds) starts again

    def playable(self, r):
        """a robot that can be passed to: up, in the game, no visitor waiting"""
        return r.mode == "game" and not r.req

    # ---------------------------------------------------------------- inputs
    def robot_line(self, rid, line):
        """one line from a robot"""
        r = self.robot(rid)
        if not r:
            return
        parts = str(line).strip().split()
        if parts and parts[0].upper() == "STATE":
            # STATE DOWN 1 / STATE UP 0 / STATE DOWN ? (not known): where the robot says it is
            v = {"1": True, "0": False}.get(parts[2] if len(parts) > 2 else "")
            if len(parts) > 1 and parts[1].upper() == "DOWN":
                r.sigDown = v
            elif len(parts) > 1 and parts[1].upper() == "UP":
                r.sigUp = v
            return
        if self.stopped:
            return
        r.lastSeen = self.time
        if not r.online:
            r.online = True
            self.note("%s: connected" % rid)
        parts = str(line).strip().split()
        word = (parts[0] if parts else "").upper()
        rest = parts[1:]
        if word == "READY":
            name = (rest[0] if rest else "").upper()
            if name not in r.pending:
                return  # a reply to a move that was cancelled (the robot went out meanwhile)
            k = r.pending.index(name)
            target = r.targets[k]
            del r.pending[:k + 1]
            del r.targets[:k + 1]
            if r.angleAt < r.sentAt and finite(target):
                # this robot did not report its angle during the move: take the angle the move ends at
                r.angle = float(target)
                r.angleRate = 0.0
            p = self.pass_
            if name == "THROW" and p and p.type == "throw" and p.frm == r.i and p.thrown:
                self.release(p)
            self.on_ready(r, name)
        elif word == "ANGLE":
            a = parse_float(rest[0] if rest else "")
            if not finite(a):
                return
            dt = self.time - r.angleAt
            rate = (a - r.angle) / dt if 0.004 < dt < 0.3 else 0.0
            r.angleRate = r.angleRate * 0.4 + rate * 0.6  # smoothed: one late report does not jolt the ball
            r.angle = a
            r.angleAt = self.time
        elif word == "FAULT":
            if not r.fault:
                self.note("%s: FAULT reported" % rid)
            r.fault = True
        elif word == "CLEAR":
            if r.fault:
                self.note("%s: fault cleared" % rid)
            r.fault = False
        # HELLO, ALIVE: the heartbeat

    def robot_gone(self, rid):
        """the robot's network connection dropped"""
        r = self.robot(rid)
        if r:
            r.sigDown = r.sigUp = None
        if r and r.online:
            r.online = False
            self.note("%s: disconnected" % rid)

    def screen_hello(self, rid):
        if not isinstance(rid, str) or not self.robot(rid):
            return False
        self.screens[rid] = self.screens.get(rid, 0) + 1
        return True

    def screen_bye(self, rid):
        n = self.screens.get(rid, 0) - 1
        if n > 0:
            self.screens[rid] = n
        else:
            self.screens.pop(rid, None)

    def steady(self, r):
        """the steady robot (settings.json "steadyRobot", e.g. "M1" on Screen 2): always above the tunnel, never called to
        the cabin; it only plays the ball game or the effica / nebula text with the others"""
        return r is not None and r.id == self.cfg.get("steadyRobot")

    def present(self, rid):
        """the visitor's button for this cabinet: pass the ball on if needed, then bring the monitor down"""
        r = self.robot(rid) if isinstance(rid, str) else None
        if not r:
            return {"ok": False, "reason": "unknown cabinet"}
        if self.steady(r):
            return {"ok": False, "reason": "%s is the steady robot: it never comes down" % rid}
        if self.stopped:
            return {"ok": False, "reason": "the robots are stopped"}
        if r.req:
            return {"ok": True, "reason": "already coming down"}
        if r.mode in ("lower", "video"):
            return {"ok": False, "reason": "already presenting"}
        if r.mode == "raise":
            return {"ok": False, "reason": "monitor is going back up"}
        if r.mode == "standby":
            # this robot does not play the ball game (only its coming-down signal is known): it comes down at once
            r.mode = "lower"
            self.cmd(r, "LOWER")
            self.stats["presents"] += 1
            self.note("%s: visitor button pressed, monitor coming down" % rid)
            self.moved(r)
            return {"ok": True}
        if r.mode != "game":
            return {"ok": False, "reason": "robot is not ready"}
        r.req = True
        self.stats["presents"] += 1
        self.note("%s: visitor button pressed" % rid)
        return {"ok": True}

    def cabin_time(self, r):
        """a Kawasaki robot stays in its cabin for a set time after the video starts; 0 = until the film's end is told"""
        c = self.cfg["robots"].get(r.id)
        if isinstance(c, dict) and not c.get("pretend") and c.get("protocol") == "as":
            return cabin_seconds(self.cfg, r.id)
        return 0

    def video_done(self, rid, timed=False):
        """the phase video on this screen has finished: take the monitor back up"""
        r = self.robot(rid) if isinstance(rid, str) else None
        if not r or r.mode != "video":
            return False
        if not timed and self.cabin_time(r) > 0:
            return False                    # this robot goes up when its time in the cabin is over, not before
        r.mode = "raise"
        self.cmd(r, "RAISE")
        self.note("%s: video finished, monitor going up" % rid)
        self.moved(r)
        return True

    # ---------------------------------------------------------------- reactions
    def on_ready(self, r, name):
        if r.mode == "starting" and name == "PARK" and not self.busy(r):
            r.mode = "game"
            self.note("%s: in Park, joins the game" % r.id)
            self.moved(r)                   # the app hears it: this monitor is up, Start may be pressed
            self.restore_parked_ball(r)
        elif r.mode == "lower" and name == "LOWER":
            r.mode = "video"
            r.videoT = 0.0
            self.note("%s: monitor down, video playing" % r.id)
            self.moved(r)
        elif r.mode == "raise" and name == "RAISE" and r.id in self.lower_only:
            r.mode = "standby"
            self.note("%s: back up" % r.id)
            self.moved(r)
        elif r.mode == "raise" and name == "RAISE":
            r.mode = "game"
            self.note("%s: back up, rejoins the game" % r.id)
            self.moved(r)
            self.restore_parked_ball(r)

    def restore_parked_ball(self, r):
        if self.started and self.ball.mode == "parked":
            self.ball = self.held(r.i, 0.0, 0.0)
            self.note("Ball back on %s: game resumes" % r.id)

    def held(self, at, x, v, spin=0.0, vy=0.0):
        return NS(mode="held", at=at, x=x, v=v, hold=self.cfg["restSeconds"], spin=spin, y=0.0, vy=vy)

    def go_down(self, r):
        r.mode = "lower"
        r.req = False
        r.hurry = False
        r.quickSent = False
        self.cmd(r, "PARK")  # the monitor always leaves the game from Park
        self.cmd(r, "LOWER")
        self.note("%s: monitor coming down for the visitor" % r.id)
        self.moved(r)

    def drop_out(self, r, why):
        """a robot dropped out (fault, unplugged, its screen gone): the ball is never lost"""
        was = r.mode
        r.mode = "out"
        r.req = False
        r.hurry = False
        r.pending = []
        r.targets = []
        self.note("%s: out of the game (%s)" % (r.id, why))
        self.moved(r)
        if was not in ("game", "starting"):
            return
        if self.on_drop:
            self.on_drop(r.id)              # its link forgets the moves it was given: they belong to the old pass
        p = self.pass_
        if p and (p.frm == r.i or p.to == r.i):
            other = self.robots[p.to if p.frm == r.i else p.frm]
            if other.mode == "game":
                self.cmd(other, "PARK")
            self.pass_ = None
        b = self.ball
        if (b.mode == "held" and b.at == r.i) or (b.mode == "flight" and b.to == r.i):
            self.rescue_ball(r.i)

    def rescue_ball(self, frm):
        best = -1
        for r in self.robots:
            if self.playable(r) and (best < 0 or abs(r.i - frm) < abs(best - frm)):
                best = r.i
        self.stats["rescues"] += 1
        if best < 0:
            self.ball = NS(mode="parked")
            self.note("No robot free: ball parked, game paused")
        else:
            self.ball = self.held(best, 0.0, 0.0)
            self.note("Ball moved to %s" % self.ids[best])

    # ---- BALL-STAYS-ON (settings.json "ballStaysOn": "M1"; null or removed = the normal game on all robots) ----
    def pinned(self):
        """the index of the one robot the ball stays on, or None: the normal game"""
        rid = self.cfg.get("ballStaysOn")
        return self.ids.index(rid) if rid in self.ids else None

    def pin_ball(self):
        """the ball is only ever on the pinned robot's screen: there while it is up, put away while it is not"""
        i = self.pinned()
        if i is None or not self.started:
            return
        r, b = self.robots[i], self.ball
        on_it = b.mode == "held" and b.at == i
        if self.playable(r):
            if not on_it:
                self.pass_ = None
                self.ball = self.held(i, 0.0, 0.0)
                self.note("Ball stays on %s" % r.id)
        elif b.mode in ("held", "flight", "stowed") and not on_it:
            self.pass_ = None
            self.ball = NS(mode="parked")
    # ---- end of BALL-STAYS-ON ----

    def next_game(self, frm, d):
        if self.pinned() is not None:
            return -1                               # BALL-STAYS-ON: nobody to pass to, the robot rocks the ball alone
        j = frm + d
        while 0 <= j < len(self.robots):
            if self.playable(self.robots[j]):
                return j
            j += d
        return -1

    # ---------------------------------------------------------------- the clock
    def tick(self, dt):
        self.time += dt
        if self.stopped:
            return
        self.health()
        self.start_up()
        self.pin_ball()
        self.visitors()
        self.videos(dt)
        self.move_ball(dt)
        self.logo_show_step(dt)

    def logo_word(self):
        """which logo the logo show plays: 'both' (effica, then nebula), 'effica' or 'nebula' (control panel)"""
        w = self.cfg.get("logoWord")
        return w if w in LOGO_WORDS else "both"

    def set_logo(self, word):
        """the control panel's logo buttons; the logo show starts again with the chosen logo"""
        if word not in LOGO_WORDS:
            return False
        self.cfg["logoWord"] = word
        self.logoT = 0.0
        # the button plays the chosen logo now, once through, from empty screens (then the ball game again, or the
        # logo show goes on by itself while every monitor is up)
        for i in range(len(self.robots)):
            self.words[i] = None
        n = len(self.robots)
        step = self.opt("logoStepSeconds", 1.1)
        hold = self.opt("logoHoldSeconds", 3.5)
        self.logo_req = 2 * (n * step + hold) if word == "both" else 2 * n * step + hold + 1.0
        self.logo_req_at = self.time
        self.note("Logo: %s" % {"both": "effica and Nebula", "effica": "effica only", "nebula": "Nebula only"}[word])
        return True

    def up_by_signal(self, r):
        """the robot's own output signals say its monitor is up above the tunnel: it reached Park / Steady (READY from
        its Steady signal) and stays in the game, no visitor waiting for it, and neither Cabin call, Go home nor At home
        is on. A robot on its way down or up, starting, out (not answering, fault) or unknown is NOT up."""
        return r.mode in ("game", "standby") and not r.req and r.sigDown is not True and not self.away(r)

    def logo_show(self):
        """every one of the monitors is up by its own signals: the screens play only the effica / nebula letters.
        One monitor down, moving or not confirmed up: the ball game (no letters)"""
        if not self.cfg.get("logoWhenAllUp") or not self.started or self.pinned() is not None:
            return False                            # (BALL-STAYS-ON: the ball is never put away for the logo)
        return all(self.up_by_signal(r) for r in self.robots)

    def logo_forced(self):
        """a logo button was pressed and its logo has not finished playing"""
        if self.logo_req > 0 and self.ball.mode != "stowed" and self.time - self.logo_req_at > 60:
            self.logo_req = 0.0             # it could not start (no ball game to put away): forget it
        return self.logo_req > 0 and self.started and self.pinned() is None

    def going_down(self, r):
        """the robot's monitor really leaves the top: a visitor waits for it, it is coming down / in the tunnel / going
        back up, or its own signals say so (Cabin call, Go home, At home, its down signal)"""
        return bool(r.req) or r.mode in ("lower", "video", "raise") or r.sigDown is True or bool(self.away(r))

    def logo_keeps(self):
        """the logo show, once playing, carries on through a brief blip: a robot that stops answering for a moment, or
        reports a fault and is parked again, does not stop it unless it is gone longer than logoGraceSeconds. A monitor
        that really goes down (going_down) stops it at once and the ball comes back."""
        if not self.cfg.get("logoWhenAllUp") or not self.started or self.pinned() is not None:
            return False
        grace = float(self.opt("logoGraceSeconds", 15.0))
        keep = True
        for r in self.robots:
            if self.up_by_signal(r):
                r.logoLost = None
                continue
            if self.going_down(r):
                keep = False
                continue
            if r.logoLost is None:
                r.logoLost = self.time
                self.note("%s: not up, the logo show waits up to %s s for it" % (r.id, num_text(grace)))
            if self.time - r.logoLost > grace:
                keep = False
        if not keep:
            for r in self.robots:
                r.logoLost = None
        return keep

    def standby_show(self):
        """no robot plays the ball game, but robots stand by to come down: the screens play the logo animation"""
        return (self.ball.mode in ("none", "parked") and any(r.mode == "standby" for r in self.robots)
                and not any(r.mode in ("game", "starting") for r in self.robots))

    def logo_on(self):
        """the screens play the logo animation now; in the ball game no screen shows a letter"""
        return self.ball.mode == "stowed" or self.standby_show()

    def logo_show_step(self, dt):
        b = self.ball
        if b.mode in ("none", "parked") and self.logo_forced():
            # no ball in play (nobody free to hold it): the button's logo plays on every screen at once
            b = self.ball = NS(mode="stowed", at=0)
            self.note("Logo button: logo show")
        on = self.logo_on()
        if on and not self.logo_was_on:
            # the logo animation starts on empty screens (the ball game leaves no letters behind)
            for i in range(len(self.robots)):
                self.words[i] = None
            self.logoT = 0.0
        self.logo_was_on = on
        if on and self.logo_req > 0:
            self.logo_req = max(0.0, self.logo_req - dt)
        if b.mode == "stowed" and not self.logo_forced() and not self.logo_keeps():
            # a monitor is coming down: the ball comes back on the nearest monitor that is up
            best = -1
            for r in self.robots:
                if self.playable(r) and (best < 0 or abs(r.i - b.at) < abs(best - b.at)):
                    best = r.i
            if best < 0:
                self.ball = NS(mode="parked")
            else:
                self.ball = self.held(best, 0.0, 0.0)
                self.note("A monitor is going down: ball game on %s" % self.ids[best])
            return
        if b.mode != "stowed" and not self.standby_show():
            return
        n = len(self.robots)
        step = self.opt("logoStepSeconds", 1.1)
        hold = self.opt("logoHoldSeconds", 3.5)
        word = self.logo_word()
        if word != "both":
            # only this logo (control panel): written screen by screen from the first, held, rubbed out from the
            # last one back, a short pause, again
            write = n * step + hold
            self.logoT = (self.logoT + dt) % (2 * n * step + hold + 1.0)
            u = self.logoT
            if u < write:
                for i in range(min(n, int(math.floor(u / step)) + 1)):
                    self.words[i] = word
            else:
                for i in range(n - min(n, int(math.floor((u - write) / step)) + 1), n):
                    self.words[i] = None
            return
        # effica written screen by screen towards the last one, held, then nebula from the last one back, held, again
        half = n * step + hold
        self.logoT = (self.logoT + dt) % (2 * half)
        u = self.logoT
        if u < half:
            k = min(n, int(math.floor(u / step)) + 1)
            for i in range(k):
                self.words[i] = "effica"
        else:
            k = min(n, int(math.floor((u - half) / step)) + 1)
            for i in range(n - k, n):
                self.words[i] = "nebula"

    def health(self):
        limit = self.cfg["heartbeatTimeoutSeconds"]
        for r in self.robots:
            if r.online and self.time - r.lastSeen > limit:
                r.online = False
                self.note("%s: silent for %s s" % (r.id, num_text(limit)))
            if r.id in self.lower_only:
                # no ball game for this robot, but it stands by to come down for a visitor
                alive = r.online and not r.fault
                if alive and r.mode == "out":
                    r.mode = "standby"
                    r.pending = []
                    r.targets = []
                    self.note("%s: connected. No ball game yet (%s); it comes down on Start" % (r.id, self.blocked.get(r.id, "")))
                    self.moved(r)
                elif not alive and r.mode != "out":
                    self.drop_out(r, "not answering" if not r.online else "fault")
                elif r.mode in ("game", "starting"):
                    self.drop_out(r, self.blocked.get(r.id, "IO map not filled in"))
                continue
            if r.mode == "standby":
                r.mode = "out"                     # its IO map is complete now: it joins the game the normal way
            ok = self.ok(r)
            # its own signals say it is in the tunnel (lowered by hand, or never came up): not a robot to pass to
            away = self.away(r)
            if not away:
                r.awaySince = None
            elif r.awaySince is None:
                r.awaySince = self.time
            if not ok and r.mode in ("game", "starting"):
                self.drop_out(r, "not answering" if not r.online else "fault" if r.fault else
                              self.blocked[r.id] if r.id in self.blocked else "its screen is not connected")
            elif r.mode == "game" and away and self.time - r.awaySince >= 1.0:
                self.drop_out(r, "its signals say it is in the tunnel")
            elif (not r.online or r.fault) and r.mode in ("lower", "video", "raise"):
                self.drop_out(r, "not answering" if not r.online else "fault")
            elif ok and r.mode == "out" and not away:
                r.mode = "starting"
                r.pending = []
                r.targets = []
                self.cmd(r, "PARK")
                self.note("%s: going to Park" % r.id)

    def start_up(self):
        if self.started:
            return
        up = [r for r in self.robots if r.mode == "game"]
        all_up = len(up) == len(self.robots)
        if all_up or (up and self.time - self.t0 >= self.cfg["startWaitSeconds"]):
            self.started = True
            self.dir = 1
            self.ball = self.held(up[0].i, 0.0, 0.0)
            self.note("Game starts on %s%s" % (
                up[0].id, "" if all_up else " (%d of %d robots ready)" % (len(up), len(self.robots))))

    def visitors(self):
        for r in self.robots:
            if not r.req or r.mode != "game":
                continue
            b = self.ball
            if b.mode == "held" and b.at == r.i:
                if not r.hurry:
                    r.hurry = True
                    self.note("%s has the ball: passes it on quickly first" % r.id)
            elif b.mode == "flight" and b.to == r.i:
                pass  # catch it first, then pass it straight on
            else:
                p = self.pass_
                if p and p.to == r.i:
                    h = self.robots[p.frm]
                    self.cmd(h, "PARK")
                    self.pass_ = None
                    if self.ball.mode == "held":
                        self.ball.hold = 0.0
                    self.note("%s leaves the game; %s picks a new partner" % (r.id, h.id))
                self.go_down(r)

    def videos(self, dt):
        test = self.cfg["testVideoSeconds"]
        for r in self.robots:
            if r.mode != "video":
                continue
            r.videoT += dt
            stay = self.cabin_time(r)
            if stay > 0:
                if r.videoT >= stay:
                    self.video_done(r.id, timed=True)
            elif self.auto_video_end and test > 0 and r.videoT >= test:
                self.video_done(r.id)

    def move_ball(self, dt):
        b = self.ball
        if b.mode == "held":
            self.move_held(b, dt)
        elif b.mode == "flight":
            self.move_flight(b, dt)

    def move_held(self, b, dt):
        R = self.robots
        cfg = self.cfg
        h = R[b.at]
        p = self.pass_
        x0 = b.x
        # a small bounce where the ball landed
        if b.y > 0 or b.vy > 0:
            b.vy -= FALL_G * dt
            b.y += b.vy * dt
            if b.y <= 0:
                b.y = 0.0
                b.vy = -b.vy * BOUNCE if abs(b.vy) > 0.25 else 0.0
        if p and p.type == "throw":
            b.x += (0 - b.x) * min(1.0, dt * 6)  # settle in the middle and ride the swing
            b.v = 0.0
        else:
            # a ball rolling on the tilted screen: (5/7) g sin(angle), on the robot's own angle, whatever its speed
            b.v += cfg["rollGravity"] * math.sin(self.angle_now(h) * math.pi / 180) * dt
            if p and p.go:
                b.v -= b.v * dt * cfg["rollFriction"]
            else:
                b.v -= b.v * min(1.0, dt * 1.6)
                if not self.solo:
                    b.v -= 1.2 * b.x * dt  # a soft pull to the middle between passes
            b.x += b.v * dt
            if p and p.go and b.x * p.d >= HW:
                # over the raised edge and down onto the next screen
                vo = max(0.15, min(3.0, abs(b.v)))  # its real speed carries onto the next screen
                drop = max(0.01, cfg["liftCm"] / 100.0)
                self.ball = NS(mode="flight", type="roll", frm=p.frm, to=p.to, d=p.d, t=0.0,
                               dur=math.sqrt(2 * drop / FALL_G), vo=vo, x0=b.x, drop=drop, spin=b.spin)
                self.spell(p.frm, p.d)
                self.pass_ = None
                self.stats["passes"] += 1
                self.cmd(h, "PARK")
                self.note("%s: ball rolls off the raised edge onto %s" % (h.id, R[p.to].id))
                if h.hurry:
                    self.go_down(h)
                return
            lim = HW - BALL_R
            if abs(b.x) > lim and not (p and p.go and sign(b.x) == p.d):
                b.x = sign(b.x) * lim
                b.v = -b.v * 0.4
        b.spin += (b.x - x0) / BALL_R

        if not p:
            if abs(b.v) < 0.15:
                b.hold -= dt
            forced = self.logo_forced()
            if (b.hold <= 0 or forced) and not h.hurry and not self.busy(h) and (forced or self.logo_show()):
                # every monitor is up (or a logo button was pressed): put the ball away, the logo show takes over
                self.ball = NS(mode="stowed", at=b.at)
                if abs(self.angle_now(h)) > 0.5:
                    self.cmd(h, "PARK")     # it was rocking / tilting the ball: level again
                self.solo = False
                n = len(R)
                all_effica = all(self.words.get(r.i) == "effica" for r in R)
                self.logoT = (n * self.opt("logoStepSeconds", 1.1) + self.opt("logoHoldSeconds", 3.5)
                              if all_effica and self.logo_word() == "both" else 0.0)
                self.note("Logo button: logo show" if forced else "All monitors up: logo show")
                return
            if (b.hold <= 0 or h.hurry or self.solo) and not self.busy(h):
                self.start_pass(b, h)
            if self.solo and not self.pass_ and self.ball is b and not self.busy(h):
                self.cmd(h, "TILT", dir_name(h.rock), cfg["rockDeg"])  # rock the ball gently on its own
                h.rock *= -1
        elif p.type == "roll":
            tr = R[p.to]
            if not p.go and not self.busy(h) and not self.busy(tr):
                p.go = True
                h.quickSent = h.hurry
                self.cmd(h, "TILT", dir_name(p.d), cfg["quickTiltDeg"] if h.hurry else cfg["normalTiltDeg"])
                self.note("%s: READY (docked); %s tilts, the ball rolls down" % (tr.id, h.id))
            elif p.go and h.hurry and not h.quickSent:
                h.quickSent = True
                self.cmd(h, "TILT", dir_name(p.d), cfg["quickTiltDeg"])
        elif not p.thrown:
            tr = R[p.to]
            if not self.busy(tr) and (h.hurry or not self.busy(h)):
                # the swing: the ball rides the screen and leaves when the robot reports the swing is done (release)
                p.thrown = True
                self.cmd(h, "THROW", dir_name(p.d), *(["QUICK"] if h.hurry else []))
                self.note("%s: READY to catch; %s swings%s" % (tr.id, h.id, " (quick)" if h.hurry else ""))

    def release(self, p):
        """the throwing robot's swing has finished: the ball flies to the catcher"""
        b = self.ball
        h = self.robots[p.frm]
        n = abs(p.to - p.frm)
        self.ball = NS(mode="flight", type="throw", frm=p.frm, to=p.to, d=p.d, t=0.0,
                       dur=self.cfg["throwSecondsPerCabinet"] * n * (0.6 if h.hurry else 1),
                       arc=0.35 + 0.12 * n, x0=b.x if b.mode == "held" else 0.0, n=n,
                       spin=getattr(b, "spin", 0.0) or 0.0)
        self.spell(p.frm, p.d)
        self.pass_ = None
        self.stats["throws"] += 1
        self.note("%s: releases the ball to %s" % (h.id, self.robots[p.to].id))
        if h.hurry:
            self.go_down(h)

    def start_pass(self, b, h):
        R = self.robots
        t = self.next_game(b.at, self.dir)
        if t < 0:
            self.dir *= -1
            t = self.next_game(b.at, self.dir)
        if t < 0:
            if h.hurry:
                self.ball = NS(mode="parked")
                self.note("No robot free: ball parked, game paused")
                self.go_down(h)
            else:
                if not self.solo:
                    self.note("Only %s is up: rocking the ball alone" % h.id)
                self.solo = True
                b.hold = SOLO_RECHECK
            return
        self.solo = False
        d = sign(t - b.at)
        tr = R[t]
        if abs(t - b.at) == 1 and not h.hurry:
            self.pass_ = NS(type="roll", frm=b.at, to=t, d=d, go=False, thrown=False)
            self.cmd(h, "DOCK", dir_name(d), "LIFT")
            self.cmd(tr, "DOCK", dir_name(-d))
            self.note("%s + %s: monitors move together, %s rises a little" % (h.id, tr.id, h.id))
        else:
            self.pass_ = NS(type="throw", frm=b.at, to=t, d=d, go=False, thrown=False)
            if not h.hurry:
                self.cmd(h, "WINDUP", dir_name(d))
            self.cmd(tr, "CATCH", dir_name(-d))
            self.note("%s -> %s: %s, get ready to catch" % (
                h.id, tr.id, "quick throw" if h.hurry else "throw over the gap"))

    def move_flight(self, b, dt):
        b.t += dt
        b.spin += (b.vo if b.type == "roll" else 1.6) * b.d * dt / BALL_R
        if b.t < b.dur:
            return
        R = self.robots
        r = R[b.to]
        self.spell(b.to, b.d)
        if b.type == "roll":
            # lands with its fall speed: a small bounce
            self.ball = self.held(b.to, -b.d * HW + b.d * b.vo * b.dur, b.d * b.vo, b.spin, FALL_G * b.dur * BOUNCE)
            self.cmd(r, "BRAKE", dir_name(-b.d))  # tilt back a little to slow the ball, then back to the middle
            self.cmd(r, "PARK")
            self.note("%s: ball on board, braking" % r.id)
        else:
            self.ball = self.held(b.to, 0.0, 0.0, b.spin, (4 * b.arc / b.dur) * BOUNCE)
            self.cmd(r, "PARK")
            f = R[b.frm]
            if f.mode == "game":
                self.cmd(f, "PARK")
            self.note("%s: caught" % r.id)

    def spell(self, i, d):
        """
        The words on the screens: travelling towards the last screen the ball writes "effica" one screen after the
        other; on its way back it replaces it with "nebula". Screen i and every screen behind it spell that
        direction's word.
        """
        word = "effica" if d > 0 else "nebula"
        for k in range(len(self.robots)):
            if (k <= i) if d > 0 else (k >= i):
                self.words[k] = word

    # ---------------------------------------------------------------- outputs
    def screen_mode(self, r):
        """a tunnel screen shows only its phase film or the ball game (with the effica / nebula letters when every
        monitor is up) - never a placeholder logo: a robot that is out or still starting shows the ball game scene too
        (the ball itself is only passed to robots that are in the game)"""
        if r.mode == "lower":
            return {"mode": "VIDEO", "video": "hold"}
        if r.mode == "video":
            return {"mode": "VIDEO", "video": "play"}
        return {"mode": "GAME"}

    def frame(self):
        """what every screen shows now; ball positions in metres from the screen's centre (x) and bottom edge (y)"""
        out = {}
        p = self.pass_
        logo = self.logo_on()
        for r in self.robots:
            s = self.screen_mode(r)
            s["balls"] = []
            s["glow"] = dir_name(p.d) if p and p.frm == r.i else None
            s["word"] = self.words.get(r.i) if logo else None     # letters only in the logo animation
            out[r.id] = s
        b = self.ball

        def put(i, x, y, spin):
            out[self.ids[i]]["balls"].append({"x": round(x, 4), "y": round(y, 4), "spin": round(spin, 3)})

        if b.mode == "held":
            put(b.at, b.x, BALL_R + (b.y or 0.0), b.spin)
        elif b.mode == "flight" and b.type == "roll":
            fall = 0.5 * FALL_G * b.t * b.t
            x = b.x0 + b.d * b.vo * b.t
            put(b.frm, x, BALL_R - fall, b.spin)
            put(b.to, x - b.d * SCREEN_W, BALL_R + b.drop - fall, b.spin)
        elif b.mode == "flight":
            u = min(1.0, b.t / b.dur)
            ex = b.d * b.n * CABINET
            cx = (b.x0 + ex) / 2
            cy = BALL_R + 2 * b.arc
            X = (1 - u) ** 2 * b.x0 + 2 * (1 - u) * u * cx + u * u * ex
            Y = (1 - u) ** 2 * BALL_R + 2 * (1 - u) * u * cy + u * u * BALL_R
            put(b.frm, X, Y, b.spin)
            put(b.to, X - ex, Y, b.spin)
        return {"t": round(self.time, 4), "show": "logo" if logo else "game",
                "geo": {"w": SCREEN_W, "h": SCREEN_H, "r": BALL_R}, "screens": out}

    def status(self):
        b = self.ball
        if b.mode == "held":
            ball = self.ids[b.at]
        elif b.mode == "flight":
            ball = "%s -> %s" % (self.ids[b.frm], self.ids[b.to])
        else:
            ball = b.mode
        return {
            "time": round(self.time, 1),
            "started": self.started,
            "dir": "RIGHT" if self.dir > 0 else "LEFT",
            "show": "logo" if b.mode == "stowed" or self.standby_show() else "game",
            "stopped": self.stopped,
            "logo": self.logo_word(),
            "ball": ball,
            "steadyRobot": self.cfg.get("steadyRobot"),
            "robots": [{"id": r.id, "mode": r.mode, "online": r.online, "fault": r.fault, "waiting": r.req,
                        "steady": self.steady(r),
                        "screens": self.screens.get(r.id, 0), "angle": round(r.angle, 1), "moves": list(r.pending),
                        "down": r.sigDown, "up": r.sigUp, "blocked": self.blocked.get(r.id)}
                       for r in self.robots],
            "stats": dict(self.stats),
            "log": [{"t": round(t, 1), "msg": m} for t, m in self.log[:40]],
        }


# ======================================================================
# WebSocket (the screens, the control panel and the app's backend) -- standard library only
# ======================================================================
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
WS_MAX_MESSAGE = 1 << 20
WS_MAX_BUFFER = 4 << 20     # a client that cannot keep up with the frames is dropped


def _unmask(data, mask):
    n = len(data)
    if not n:
        return data
    m = (mask * (n // 4 + 1))[:n]
    return (int.from_bytes(data, "big") ^ int.from_bytes(m, "big")).to_bytes(n, "big")


class WsConn:
    def __init__(self, reader, writer):
        self.reader = reader
        self.writer = writer
        self.closed = False

    @staticmethod
    def _frame(opcode, payload):
        n = len(payload)
        head = bytes([0x80 | opcode])
        if n < 126:
            head += bytes([n])
        elif n < 65536:
            head += bytes([126]) + struct.pack("!H", n)
        else:
            head += bytes([127]) + struct.pack("!Q", n)
        return head + payload

    def _write(self, opcode, payload):
        if self.closed:
            return
        tr = self.writer.transport
        if tr is None or tr.is_closing():
            self.closed = True
            return
        if tr.get_write_buffer_size() > WS_MAX_BUFFER:
            self.closed = True
            tr.abort()
            return
        self.writer.write(self._frame(opcode, payload))

    def send_text(self, text):
        self._write(0x1, text.encode("utf-8"))

    def send_json(self, obj):
        self.send_text(json.dumps(obj, separators=(",", ":")))

    def close(self, code=1000):
        if not self.closed:
            self._write(0x8, struct.pack("!H", code))
            self.closed = True
        try:
            self.writer.close()
        except Exception:                          # noqa: BLE001
            pass

    async def messages(self):
        """every text message the client sends, until it closes"""
        parts = []
        rd = self.reader.readexactly
        while not self.closed:
            h = await rd(2)
            fin, op, masked, n = h[0] & 0x80, h[0] & 0x0F, h[1] & 0x80, h[1] & 0x7F
            if n == 126:
                n = struct.unpack("!H", await rd(2))[0]
            elif n == 127:
                n = struct.unpack("!Q", await rd(8))[0]
            if n > WS_MAX_MESSAGE:
                self.close(1009)
                return
            mask = await rd(4) if masked else None
            data = await rd(n) if n else b""
            if mask:
                data = _unmask(data, mask)
            if op == 0x8:                          # close: answer it and stop
                self._write(0x8, data[:2])
                self.closed = True
                return
            if op == 0x9:                          # ping -> pong
                self._write(0xA, data)
                continue
            if op == 0xA:
                continue
            if op in (0x1, 0x2):
                parts = [data]
            elif op == 0x0:
                parts.append(data)
            else:
                continue
            if fin:
                msg = b"".join(parts)
                parts = []
                if len(msg) <= WS_MAX_MESSAGE:
                    yield msg.decode("utf-8", "replace")


# ======================================================================
# The phone remote target: always the robot's link of the moment (it is replaced when the robot reconnects)
# ======================================================================
class PhoneTarget:
    """the phone remote drives every Kawasaki AS robot at once; a signal shows ON/OFF only when they all agree"""
    def __init__(self, app):
        self.app = app

    def _links(self):
        return [l for l in self.app.links.values() if isinstance(l, AsRobotLink)]

    def get_state(self):
        states = [l.get_state() for l in self._links()]
        out = {}
        for n in set().union(*states) if states else ():
            vals = {st.get(n) for st in states}
            out[n] = vals.pop() if len(vals) == 1 else None
        return out

    def post_set(self, n, on):
        for l in self._links():
            l.post_set(n, on)

    def post_alloff(self):
        for l in self._links():
            l.post_alloff()


# ======================================================================
# The signal journal: every robot signal and move, sent and received (the signal panel, /signals)
# ======================================================================
class SignalJournal:
    """
    What went to each robot and what came back, newest last, numbered so the panel only fetches what is new:
      kind "signal": a signal of the sheet. dir "out" = this PC switched it (an input of the robot: Cabin call, Tilt,
                     Light tilt, Quick speed, Go home); dir "in" = the robot changed it (Throw, Steady, At home,
                     Light tilted, Start video).
      kind "move":   a brain move sent to the robot (dir "out", e.g. TILT RIGHT 10) or the robot's answer (dir "in",
                     e.g. READY TILT, FAULT, STATE DOWN 1). ALIVE heartbeats and ANGLE reports are left out.
    Safe to call from any thread (the robot links run in their own threads).
    """

    def __init__(self, size=4000):
        self._lock = threading.Lock()
        self._events = deque(maxlen=size)
        self.seq = 0

    def add(self, robot, kind, way, text, n=None, on=None, key=None, why=None):
        with self._lock:
            self.seq += 1
            self._events.append({"seq": self.seq, "t": round(time.time(), 3), "robot": robot, "kind": kind,
                                 "dir": way, "text": text, "n": n, "on": on, "key": key, "why": why})
        t = time.time()
        to_file("%s.%03d [signal] %s %s %s%s" % (time.strftime("%H:%M:%S", time.localtime(t)), int(t * 1000) % 1000,
                                                  robot, "->" if way == "out" else "<-", text,
                                                  "  (%s)" % why if why else ""), t)

    def since(self, seq, limit=600):
        with self._lock:
            ev = [e for e in self._events if e["seq"] > seq]
            return self.seq, ev[-limit:]


# ======================================================================
# The show controller: brain + robots + HTTP/WebSocket server + the clock
# ======================================================================
class ShowController:
    def __init__(self, settings_path):
        self.settings_path = settings_path
        self.stopping = False               # the stop command (robot panel / Stop-All.bat): release the robots and end
        self.cfg = load_settings(settings_path)
        self.loop = None
        self.links = {}                     # id -> AsRobotLink | LineLink (real robots only)
        self.clients = {}                   # WsConn -> NS(role, screens)
        self.master_log = deque(maxlen=200)
        self.phone = None                   # IoWebServer (kawasaki_io_app.py's phone remote)
        self.phone_info = None
        self.server = None
        self.journal = SignalJournal()
        self.brain = Brain(self.cfg, send=self._to_robot, log=log,
                           # a monitor's position changed: the app's backend starts the visitor's film once it is down
                           event=lambda rid, pos: self.to_backends({"type": "robot", "screen": rid, "pos": pos}))
        self.brain.on_drop = self._robot_dropped
        self.pretend = PretendRobots(self.cfg, self._from_robot)
        self.stopped = False
        self.home = False                   # Go home (robot panel): every robot is held at its home position
        self.phones_on = False              # "Start phone server" (robot panel): the staff phone page works only then
        self.pin_fails = deque(maxlen=8)    # when wrong PINs were tried
        pin = self.cfg.get("panelPin")
        if not (isinstance(pin, str) and re.fullmatch(r"\d{4,8}", pin)):
            # the robot panel's PIN: made once, kept in settings.json ("panelPin": change it there)
            self.cfg["panelPin"] = "%04d" % secrets.randbelow(10000)
            save_settings(self.settings_path, self.cfg)
        self.refresh_blocked()

    # ------------------------------------------------------------------ robots
    def refresh_blocked(self):
        """a real Kawasaki AS robot plays only when every signal of the sheet has its number"""
        blocked = {}
        for rid, r in self.cfg["robots"].items():
            if r.get("pretend") or r.get("protocol") != "as":
                continue
            n = len(map_missing(self.cfg, rid))
            if n:
                blocked[rid] = "IO map: %d signal%s not filled in" % (n, "" if n == 1 else "s")
        self.brain.blocked = blocked
        # with a signal for coming down, such a robot still comes down for a visitor (Start); it plays no ball game
        self.brain.lower_only = {rid for rid in blocked if io_map(self.cfg, rid)["cabin"] is not None}

    def _robot_dropped(self, rid):
        """the brain took a robot out of the ball game: its link forgets the moves of the pass that is over, so the
        real robot does not go on tilting after the ball has gone to another screen"""
        link = self.links.get(rid)
        if isinstance(link, AsRobotLink):
            link.cancel()

    def _to_robot(self, rid, line):
        if self.stopped:
            return
        if self.pretend.has(rid):
            self.journal.add(rid, "move", "out", line)
            self.pretend.command(rid, line)
        else:
            link = self.links.get(rid)
            if link:
                self.journal.add(rid, "move", "out", line)
                link.send(line)

    def _from_robot(self, rid, line):
        """a robot's answer, on its way to the brain (the signal panel sees it too; heartbeats and angles left out)"""
        word = (str(line).strip().split() or [""])[0].upper()
        if word not in ("ALIVE", "ANGLE"):
            self.journal.add(rid, "move", "in", str(line).strip())
        self.brain.robot_line(rid, line)

    def _signal(self, rid, way, n, on, key, why):
        name = SIGNAL_NAME.get(key, "signal") if key else None
        text = ("%s %s %s" % (n, name, "ON" if on else "OFF")) if n is not None else (why or "")
        self.journal.add(rid, "signal", way, text, n=n, on=on, key=key, why=why)

    def signals_state(self, since):
        """the signal panel: every robot's signals now, and the journal entries after `since`"""
        seq, events = self.journal.since(since)
        robots = []
        for r in self.brain.robots:
            c = self.cfg["robots"].get(r.id) or {}
            link = self.links.get(r.id)
            m = io_map(self.cfg, r.id)
            sig = getattr(link, "sig", None) if isinstance(link, AsRobotLink) else None
            robots.append({
                "id": r.id, "steady": self.brain.steady(r), "mode": r.mode, "online": r.online, "fault": r.fault,
                "kind": "pretend" if c.get("pretend") else ("as" if c.get("protocol") == "as" else "line"),
                "ip": c.get("ip"), "link": link.info() if link else None, "moves": list(r.pending),
                "signals": [{"key": k, "name": SIGNAL_NAME[k], "who": SIGNAL_WHO[k], "n": m.get(k),
                             "on": None if sig is None else sig.get(k)} for k in SIGNAL_KEYS],
            })
        return {"seq": seq, "events": events, "robots": robots, "time": round(time.time(), 3)}

    def _io_for(self, rid, holder):
        """the robot link's way back to the brain; messages from a replaced (old) link are dropped"""
        loop = self.loop
        current = lambda: self.links.get(rid) is holder[0]      # noqa: E731

        def on_loop(fn, *a):
            def run():
                if current():
                    fn(*a)
            try:
                loop.call_soon_threadsafe(run)
            except RuntimeError:
                pass                               # the loop has stopped (shutting down)

        return NS(line=lambda i, l: on_loop(self._from_robot, i, l),
                  gone=lambda i: on_loop(self.brain.robot_gone, i),
                  signal=self._signal,
                  log=log)

    def connect(self, rid):
        r = self.cfg["robots"][rid]
        if r.get("pretend"):
            self.pretend.add(rid)
            log("%s: pretend robot" % rid)
            return
        holder = [None]
        io = self._io_for(rid, holder)
        if r.get("protocol") == "as":
            link = AsRobotLink(rid, r, io, self.cfg, r.get("count"))
            link.home = self.home
        else:
            link = LineLink(rid, r, io)
        holder[0] = link
        self.links[rid] = link
        log("%s: connecting to %s:%s%s" % (rid, r["ip"], r["port"],
                                           " (Kawasaki AS telnet)" if r.get("protocol") == "as" else ""))

    def disconnect(self, rid):
        self.pretend.remove(rid)
        link = self.links.pop(rid, None)
        if link:
            link.close()
        self.brain.robot_gone(rid)

    def link_info(self, rid):
        r = self.cfg["robots"][rid]
        if r.get("pretend"):
            return {"state": "pretend", "error": None}
        link = self.links.get(rid)
        return link.info() if link else {"state": "closed", "error": None}

    def robot_settings(self):
        return {rid: dict(r, link=self.link_info(rid)) for rid, r in self.cfg["robots"].items()}

    def apply_robots(self, nxt):
        """the network settings: save the new addresses and reconnect only the robots that changed"""
        changed = []
        for rid, a in self.cfg["robots"].items():
            b = nxt[rid]
            if (a.get("ip"), a.get("port"), bool(a.get("pretend")), a.get("protocol", "line")) != (
                    b["ip"], b["port"], b["pretend"], b["protocol"]):
                changed.append(rid)
        for rid in changed:
            self.disconnect(rid)
        for rid in list(self.cfg["robots"]):
            keep = {k: v for k, v in self.cfg["robots"][rid].items() if k in ("count", "io", "cabinSeconds")}
            self.cfg["robots"][rid] = dict(nxt[rid], **keep)
        save_settings(self.settings_path, self.cfg)
        self.refresh_blocked()
        for rid in changed:
            self.connect(rid)
        if changed:
            log("Robot settings saved: %s reconnected" % ", ".join(changed))
        return changed

    # ------------------------------------------------------------------ the robot panel (staff app, PIN)
    def pin_ok(self, headers):
        """True, or the answer to send back: a wrong PIN, or too many wrong ones in the last minute"""
        now = time.time()
        if len(self.pin_fails) == self.pin_fails.maxlen and now - self.pin_fails[0] < 60:
            return self.json(429, {"errors": ["Too many wrong PINs: wait a minute."]})
        given = str(headers.get("x-tunnel-pin", ""))
        if hmac.compare_digest(given.encode("utf-8"), self.cfg["panelPin"].encode("utf-8")):
            return True
        if given:
            self.pin_fails.append(now)
        return self.json(401, {"errors": ["Wrong PIN."]})

    def phones_state(self):
        """is the staff phone page switched on, and this laptop's addresses for the phones"""
        return {"on": self.phones_on, "ips": local_ips()}

    def panel_state(self):
        ids = list(self.cfg["robots"])
        a = self.cfg["asIo"]
        robots = {}
        for rid in ids:
            r = self.cfg["robots"][rid]
            link = self.links.get(rid)
            is_as = isinstance(link, AsRobotLink)
            uses_map = not r.get("pretend") and r.get("protocol") == "as"
            robots[rid] = {
                "ip": r["ip"], "port": r["port"], "pretend": bool(r.get("pretend")), "protocol": r.get("protocol", "line"),
                "link": self.link_info(rid), "usesMap": uses_map,
                "missing": [SIGNAL_NAME[k] for k in map_missing(self.cfg, rid)],
                "numbers": io_map(self.cfg, rid),
                "signals": dict(link.sig) if is_as else {},
                "cabinSeconds": cabin_seconds(self.cfg, rid),
                "log": list(link.log)[-30:] if is_as else [],
            }
        return {
            "stopped": self.stopped,
            "home": self.home,
            "phones": self.phones_state(),
            "status": self.brain.status(),
            "signalKeys": [{"key": k, "name": name, "who": who} for k, name, who, _ in SIGNALS],
            "map": {"common": {k: a["signals"].get(k) for k in SIGNAL_KEYS},
                    "robots": {rid: (self.cfg["robots"][rid].get("io") or {}).get("signals") or {} for rid in ids}},
            "robots": robots,
        }

    def apply_map(self, common, robots, cabin):
        self.cfg["asIo"]["signals"] = common
        for rid, own in robots.items():
            if own:
                self.cfg["robots"][rid]["io"] = {"signals": own}
            else:
                self.cfg["robots"][rid].pop("io", None)
        for rid, v in cabin.items():
            self.cfg["robots"][rid]["cabinSeconds"] = v
        save_settings(self.settings_path, self.cfg)
        self.refresh_blocked()
        log("Robot panel: IO map saved")
        # a robot that stopped on a signal without a number gets a fresh start with the new ones
        for rid, link in list(self.links.items()):
            if isinstance(link, AsRobotLink) and link.move_fault:
                self.disconnect(rid)
                self.connect(rid)

    def stop_all(self, home=None):
        """
        Stop all: the brain sends nothing more, moves not started are forgotten, both Tilts and Quick speed go off.
        home True: Go home is switched on at every robot as well (they go to the home safe position and stay there).
        """
        self.stopped = True
        self.brain.stopped = True
        if home is not None:
            self.home = bool(home)
        self.brain.note("GO HOME pressed: every robot goes to its home position" if home
                        else "STOP ALL pressed: nothing is sent to the robots")
        for link in self.links.values():
            if isinstance(link, AsRobotLink):
                link.halt(home)

    def start_again(self):
        """after Stop all / Go home: every robot is connected afresh (Go home off), goes to steady and the game starts"""
        self.stopped = False
        self.home = False
        self.brain.reset()
        self.brain.stopped = False
        self.brain.note("Started again: robots go to steady")
        for rid in list(self.links):
            self.disconnect(rid)
            self.connect(rid)

    async def set_by_hand(self, rid, key, on):
        """one signal on one robot, from the panel's action buttons (only while stopped)"""
        if rid not in self.cfg["robots"]:
            raise ValueError("unknown robot")
        if key not in SET_KEYS:
            raise ValueError("unknown signal, or one the robot switches itself")
        if not self.stopped:
            raise ValueError("Press Stop all first: a signal is only switched by hand while the game is stopped.")
        link = self.links.get(rid)
        if not isinstance(link, AsRobotLink) or link.info()["state"] != "connected":
            raise ValueError("%s is not connected" % rid)
        await asyncio.wait_for(asyncio.wrap_future(link.set_key(key, bool(on))), 10)
        log("Robot panel: %s %s on %s" % (SIGNAL_NAME[key], "ON" if on else "OFF", rid))

    async def panel(self, method, p, b, headers):
        ok = self.pin_ok(headers)
        if ok is not True:
            return ok
        if method == "GET" and p == "state":
            return self.json(200, self.panel_state())
        if method != "POST":
            return 404, "text/plain", b"not found"
        if p == "map":
            common, robots, cabin, errors = validate_map(b(), self.cfg)
            if errors:
                return self.json(400, {"errors": errors})
            self.apply_map(common, robots, cabin)
        elif p == "stop":
            if b().get("on"):
                self.stop_all()
            elif self.stopped:
                self.start_again()
        elif p == "home":
            self.stop_all(home=True)
        elif p == "signal":
            m = b()
            await self.set_by_hand(m.get("robot"), m.get("key"), m.get("on"))
            await asyncio.sleep(0.25)              # the answer shows the signal as the robot now has it
        elif p == "shutdown":
            log("Stop command: releasing the robots and stopping")
            self.stopping = True
            return self.json(200, {"stopping": True})
        elif p == "phones":
            self.phones_on = bool(b().get("on"))
            log("Robot panel: phone server %s" % ("started" if self.phones_on else "stopped"))
        elif p == "logo":
            if not self.brain.set_logo(b().get("word")):
                return self.json(400, {"errors": ["unknown logo"]})
            save_settings(self.settings_path, self.cfg)
        elif p == "robots":
            robots, errors = validate_robots(b().get("robots"), list(self.cfg["robots"]))
            if errors:
                return self.json(400, {"errors": errors})
            self.apply_robots(robots)
        elif p == "reconnect":
            rid = b().get("robot")
            if rid not in self.cfg["robots"]:
                return self.json(400, {"errors": ["unknown robot"]})
            self.disconnect(rid)
            self.connect(rid)
        else:
            return 404, "text/plain", b"not found"
        return self.json(200, self.panel_state())

    # ------------------------------------------------------------------ the IO panel
    def master_logln(self, msg):
        self.master_log.append("%s  %s" % (time.strftime("%H:%M:%S"), msg))
        log("IO panel: %s" % msg)

    def as_link_of(self, rid):
        if rid not in self.cfg["robots"]:
            raise ValueError("%s: unknown robot" % rid)
        link = self.links.get(rid)
        if not isinstance(link, AsRobotLink):
            raise ValueError("%s: not a Kawasaki AS robot" % rid)
        return link

    def io_state(self):
        robots = {}
        for rid in self.cfg["robots"]:
            link = self.links.get(rid)
            if isinstance(link, AsRobotLink):
                st = link.get_state()
                robots[rid] = dict(link.info(), available=True, count=link.count,
                                   signals={str(n): st.get(n) for n in link.output_nums()},
                                   log=list(link.log)[-40:])
            else:
                robots[rid] = {"available": False, "state": self.link_info(rid)["state"]}
        return {"robots": robots, "log": list(self.master_log)[-60:], "phone": self.phone_info}

    def as_ids(self):
        return [rid for rid in self.cfg["robots"] if isinstance(self.links.get(rid), AsRobotLink)]

    async def each_robot(self, ids, fn):
        """the same action on several robots at once (no robots given: every AS robot); each answers for itself"""
        if ids is None:
            ids = self.as_ids()
        if not isinstance(ids, list) or not ids:
            raise ValueError("no robots selected")

        async def one(rid):
            try:
                fut = fn(self.as_link_of(rid))
                return rid, {"ok": True, "value": await asyncio.wait_for(asyncio.wrap_future(fut), 15)}
            except asyncio.TimeoutError:
                return rid, {"ok": False, "error": "no answer from the robot"}
            except Exception as e:                 # noqa: BLE001
                return rid, {"ok": False, "error": str(e) or e.__class__.__name__}

        return dict(await asyncio.gather(*(one(str(rid)) for rid in ids)))

    def _summary(self, results):
        sent = [rid for rid, r in results.items() if r["ok"]]
        skipped = ["%s (%s)" % (rid, r["error"]) for rid, r in results.items() if not r["ok"]]
        return "sent: %s%s" % (", ".join(sent) or "(none)", "  skipped: " + ", ".join(skipped) if skipped else "")

    async def phone_start(self, port):
        links = [self.links[rid] for rid in self.as_ids()]
        if not links:
            raise ValueError("no Kawasaki AS robots")
        link = links[0]
        if self.phone is not None:
            await self.phone_stop()
        token = "%04d" % random.randint(0, 9999)
        outputs = list(range(1, max(l.count for l in links) + 1))
        web = IoWebServer(PhoneTarget(self), outputs, port=port, token=token, title="All robots IO")
        try:
            web.start()
        except Exception as e:                     # noqa: BLE001
            self.master_logln("web server failed: %s" % e)
            raise ValueError("phone server failed: %s" % e)
        self.phone = web
        urls = ["http://%s:%d/" % (ip, port) for ip in local_ips(link.host)]
        self.phone_info = {"robot": "all robots", "port": port, "pin": token,
                           "urls": urls or ["http://<this-pc-ip>:%d/" % port]}
        self.master_logln("phone server on :%d controls all robots  token=%s" % (port, token))

    async def phone_stop(self):
        web, self.phone, self.phone_info = self.phone, None, None
        if web is not None:
            await self.loop.run_in_executor(None, web.stop)
            self.master_logln("phone server stopped")

    # ------------------------------------------------------------------ http
    async def route(self, method, path, body, headers=None):
        p = re.sub(r"^/tunnel(?=/|$)", "", path) or "/"
        b = lambda: json.loads(body.decode("utf-8") or "{}") if body else {}      # noqa: E731
        if method == "GET" and p == "/api/phones":
            return self.json(200, {"on": self.phones_on})       # the staff phone page asks this (no PIN)
        if p.startswith("/api/panel/"):
            return await self.panel(method, p[len("/api/panel/"):], b, headers or {})
        if method == "GET" and p in ("/", "/status"):
            return 200, "text/html; charset=utf-8", STATUS_HTML.encode("utf-8")
        if method == "GET" and p == "/signals":
            return 200, "text/html; charset=utf-8", SIGNALS_HTML.encode("utf-8")
        if method == "GET" and p == "/api/signals":
            q = parse_qs((headers or {}).get("x-query", ""))
            return self.json(200, self.signals_state(whole((q.get("since") or ["0"])[0]) or 0))
        if method == "GET" and p == "/api/robots":
            return self.json(200, {"robots": self.robot_settings()})
        if method == "POST" and p == "/api/robots":
            robots, errors = validate_robots(b().get("robots"), list(self.cfg["robots"]))
            if errors:
                return self.json(400, {"errors": errors})
            changed = self.apply_robots(robots)
            return self.json(200, {"changed": changed, "robots": self.robot_settings()})
        if method == "POST" and p == "/api/logo":
            word = b().get("word")
            if not self.brain.set_logo(word):
                return self.json(400, {"errors": ["unknown logo"]})
            save_settings(self.settings_path, self.cfg)
            return self.json(200, {"logo": word})
        if method == "POST" and p == "/api/reconnect":
            rid = b().get("robot")
            if rid not in self.cfg["robots"]:
                return self.json(400, {"errors": ["unknown robot"]})
            self.disconnect(rid)
            self.connect(rid)
            return self.json(200, {"ok": True})
        if method == "GET" and p == "/api/io":
            return self.json(200, self.io_state())
        if method == "POST" and p == "/api/io/set":
            m = b()
            n = signal_number(m.get("n"))
            on = bool(m.get("on"))
            results = await self.each_robot(m.get("robots"), lambda link: link.set_signal(n, on))
            self.master_logln("signal %d -> %s | %s" % (n, "ON" if on else "OFF", self._summary(results)))
            return self.json(200, {"results": results})
        if method == "POST" and p == "/api/io/read":
            m = b()
            n = signal_number(m.get("n"))
            return self.json(200, {"results": await self.each_robot(m.get("robots"),
                                                                    lambda link: link.read_signal(n))})
        if method == "POST" and p == "/api/io/alloff":
            results = await self.each_robot(b().get("robots"), lambda link: link.all_off())
            self.master_logln("ALL OFF -> %s" % self._summary(results))
            return self.json(200, {"results": results})
        if method == "POST" and p == "/api/io/connect":
            # Connect ALL / Disconnect ALL (or the robots given): disconnect, and connect again when on
            m = b()
            ids = [rid for rid in (m.get("robots") if isinstance(m.get("robots"), list) else [])
                   if rid in self.cfg["robots"]]
            for rid in ids:
                self.disconnect(rid)
                if m.get("on"):
                    self.connect(rid)
            self.master_logln("%s %s requested" % ("connect" if m.get("on") else "disconnect",
                                                   "ALL" if len(ids) == len(self.cfg["robots"]) else ", ".join(ids)))
            return self.json(200, {"ok": True})
        if method == "POST" and p == "/api/io/count":
            m = b()
            link = self.as_link_of(m.get("robot"))
            n = whole(m.get("count"))
            if n is None or not 1 <= n <= 64:
                raise ValueError("output count must be a whole number from 1 to 64")
            link.set_count(n)
            self.cfg["robots"][link.id]["count"] = n
            save_settings(self.settings_path, self.cfg)
            self.master_logln("%s: %d outputs on the panel" % (link.id, n))
            return self.json(200, {"ok": True})
        if method == "POST" and p == "/api/io/phone":
            m = b()
            if m.get("on"):
                port = whole(m.get("port"))
                if port is None or not 1 <= port <= 65535:
                    raise ValueError("port must be a whole number from 1 to 65535")
                await self.phone_start(port)
            else:
                await self.phone_stop()
            return self.json(200, {"phone": self.phone_info})
        return 404, "text/plain", b"not found"

    @staticmethod
    def json(code, obj):
        return code, "application/json", json.dumps(obj).encode("utf-8")

    async def handle(self, reader, writer):
        """one connection: an HTTP request, or a WebSocket that stays open"""
        try:
            try:
                head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 15)
            except (asyncio.TimeoutError, asyncio.IncompleteReadError, asyncio.LimitOverrunError, ConnectionError):
                return
            lines = head.decode("latin1").split("\r\n")
            first = lines[0].split(" ")
            if len(first) < 2:
                return
            method, target = first[0].upper(), first[1]
            headers = {}
            for line in lines[1:]:
                if ":" in line:
                    k, v = line.split(":", 1)
                    headers[k.strip().lower()] = v.strip()
            path = urlparse(target).path
            headers["x-query"] = urlparse(target).query
            if headers.get("upgrade", "").lower() == "websocket":
                key = headers.get("sec-websocket-key")
                if path not in ("/tunnel/ws", "/ws") or not key:
                    return
                accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode("ascii")).digest()).decode("ascii")
                writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                              "Sec-WebSocket-Accept: %s\r\n\r\n" % accept).encode("ascii"))
                sock = writer.get_extra_info("socket")
                if sock is not None:
                    sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
                await self.ws_session(WsConn(reader, writer))
                return
            n = whole(headers.get("content-length")) or 0
            if n > 64 * 1024:
                code, ctype, payload = self.json(413, {"errors": ["too large"]})
            else:
                body = await asyncio.wait_for(reader.readexactly(n), 15) if n > 0 else b""
                try:
                    code, ctype, payload = await self.route(method, path, body, headers)
                except Exception as e:             # noqa: BLE001
                    code, ctype, payload = self.json(400, {"errors": [str(e) or e.__class__.__name__]})
            writer.write(("HTTP/1.1 %d %s\r\nContent-Type: %s\r\nContent-Length: %d\r\nCache-Control: no-store\r\n"
                          "Connection: close\r\n\r\n" % (code, HTTPStatus(code).phrase, ctype, len(payload))
                          ).encode("latin1") + payload)
            await writer.drain()
        except (ConnectionError, asyncio.IncompleteReadError, asyncio.TimeoutError, OSError):
            pass
        finally:
            try:
                writer.close()
            except Exception:                      # noqa: BLE001
                pass

    # ------------------------------------------------------------------ websocket: screens, control panel, backend
    def to_backends(self, msg):
        text = json.dumps(msg, separators=(",", ":"))
        for ws, c in list(self.clients.items()):
            if c.role == "backend":
                ws.send_text(text)

    def backends_changed(self):
        """while the app's backend is connected, it ends each film (the pretend video length is for testing only)"""
        n = sum(1 for c in self.clients.values() if c.role == "backend")
        self.brain.auto_video_end = n == 0

    async def ws_session(self, ws):
        c = NS(role=None, screens=[])
        self.clients[ws] = c
        brain = self.brain
        try:
            async for text in ws.messages():
                try:
                    m = json.loads(text)
                except ValueError:
                    continue
                if not isinstance(m, dict):
                    continue
                kind = m.get("type")
                if kind == "hello":
                    role = m.get("role")
                    if role == "screen":
                        for sid in c.screens:
                            brain.screen_bye(sid)
                        wanted = m.get("screens") if isinstance(m.get("screens"), list) else []
                        c.screens = [sid for sid in wanted if brain.screen_hello(sid)]
                        c.role = "screen"
                        log("Screen window connected: %s" % (" ".join(c.screens) or "(none of ours)"))
                        ws.send_json({"type": "welcome", "screens": c.screens})
                    elif role == "backend":
                        c.role = "backend"
                        self.backends_changed()
                        log("App backend connected")
                        ws.send_json({"type": "robots", "positions": brain.positions()})
                    else:
                        c.role = "status"
                        ws.send_json({"type": "status", "status": brain.status(), "robots": self.robot_settings()})
                elif kind == "present":
                    ws.send_json(dict({"type": "present-result", "id": m.get("id"), "screen": m.get("screen")},
                                      **brain.present(m.get("screen"))))
                elif kind == "video-done":
                    brain.video_done(m.get("screen"))
                elif kind == "pretend":
                    self.pretend.tool(m.get("robot"), m.get("action"))
        except (asyncio.IncompleteReadError, ConnectionError, OSError):
            pass
        finally:
            self.clients.pop(ws, None)
            ws.close()
            if c.role == "screen":
                for sid in c.screens:
                    brain.screen_bye(sid)
                log("Screen window closed: %s" % " ".join(c.screens))
            elif c.role == "backend":
                self.backends_changed()
                log("App backend disconnected")

    # ------------------------------------------------------------------ the clock
    async def clock(self):
        period = 1 / 60.0
        last = time.perf_counter()
        nxt = last
        n = 0
        while not self.stopping:
            nxt += period
            delay = nxt - time.perf_counter()
            if delay > 0:
                await asyncio.sleep(delay)
            else:
                nxt = time.perf_counter()          # fell behind: do not try to catch up
                await asyncio.sleep(0)
            now = time.perf_counter()
            dt = min(0.1, now - last)
            last = now
            try:
                steps = max(1, int(math.ceil(dt / (1 / 120.0))))
                for _ in range(steps):
                    self.pretend.tick(dt / steps)
                    self.brain.tick(dt / steps)
                n += 1
                frame = json.dumps(dict({"type": "frame"}, **self.brain.frame()), separators=(",", ":"))
                status = None
                if n % 15 == 0:
                    status = json.dumps({"type": "status", "status": self.brain.status(),
                                         "robots": self.robot_settings()}, separators=(",", ":"))
                for ws, c in list(self.clients.items()):
                    if c.role == "screen":
                        ws.send_text(frame)
                    elif c.role == "status":
                        if n % 2 == 0:
                            ws.send_text(frame)
                        if status:
                            ws.send_text(status)
            except Exception:                      # noqa: BLE001 - one bad tick never stops the show
                log("clock error:\n" + traceback.format_exc())

    async def run(self, ready=None):
        self.loop = asyncio.get_running_loop()
        for rid in self.cfg["robots"]:
            self.connect(rid)
        self.server = await asyncio.start_server(self.handle, None, self.cfg["port"])
        port = self.server.sockets[0].getsockname()[1]
        log("Tunnel show controller on port %d (settings: %s)" % (port, self.settings_path))
        log("  robot panel PIN (staff app, Robots tab): %s" % self.cfg["panelPin"])
        for ip in local_ips():
            log("  control panel: http://%s:%d/" % (ip, port))
        if ready:
            ready(port)
        try:
            await self.clock()
        finally:
            await self.shutdown()

    def release_robots(self, timeout=3.0):
        """turn off every signal this PC switched, on every Kawasaki robot, before the robot brain stops"""
        if getattr(self, "_released", False):
            return
        self._released = True
        futs = [(rid, link.release()) for rid, link in list(self.links.items())
                if isinstance(link, AsRobotLink) and link.state == "connected"]
        end = time.time() + timeout
        for rid, f in futs:
            try:
                f.result(max(0.1, end - time.time()))
            except Exception as e:                 # noqa: BLE001
                log("%s: signals not released (%s)" % (rid, str(e) or e.__class__.__name__))
        if futs:
            log("Robots released: %d" % len(futs))

    async def shutdown(self):
        await asyncio.get_running_loop().run_in_executor(None, self.release_robots)
        if self.phone is not None:
            try:
                await self.phone_stop()
            except Exception:                      # noqa: BLE001
                pass
        for rid in list(self.links):
            link = self.links.pop(rid)
            link.close()
        for ws in list(self.clients):
            ws.close()
        if self.server is not None:
            self.server.close()


def signal_number(v):
    n = whole(v)
    if n is None or not 1 <= n <= 2960:
        raise ValueError("signal number must be a whole number from 1 to 2960")
    return n


# ======================================================================
# The control panel page
# ======================================================================
STATUS_HTML = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tunnel show controller</title>
<style>
  :root { --bg:#0d0b0d; --card:rgba(255,255,255,.045); --line:rgba(255,255,255,.12); --ink:#f3efed; --dim:#9ca4a6;
          --green:#5fd0a8; --blue:#7fb8db; --red:#e2604f; --amber:#ffd36b; --teal:#335a64; }
  * { box-sizing:border-box }
  body { margin:0; background:radial-gradient(ellipse at 50% 0%, #335a6444 0%, var(--bg) 60%) fixed; color:var(--ink);
         font:15px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width:980px; margin:0 auto; padding:16px; }
  h1 { font-size:20px; margin:4px 0 2px } h2 { font-size:15px; margin:24px 0 8px; color:var(--dim); text-transform:uppercase; letter-spacing:.12em }
  .sub { color:var(--dim); font-size:13px }
  .dot { display:inline-block; width:9px; height:9px; border-radius:50%; margin-right:6px; vertical-align:middle }
  .bar { display:flex; gap:10px; flex-wrap:wrap; margin-top:12px }
  .stat { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:8px 12px; min-width:110px }
  .stat b { display:block; font-size:18px } .stat span { color:var(--dim); font-size:12px }
  #tunnel { width:100%; height:110px; display:block; background:#120f12; border:1px solid var(--line); border-radius:10px; margin-top:12px }
  .robots { display:grid; grid-template-columns:repeat(auto-fill,minmax(170px,1fr)); gap:10px }
  .robot { background:var(--card); border:1px solid var(--line); border-left:4px solid var(--dim); border-radius:10px; padding:10px 12px }
  .robot.game { border-left-color:var(--green) } .robot.present { border-left-color:var(--blue) } .robot.bad { border-left-color:var(--red) }
  .robot .id { font-weight:700; font-size:16px } .robot .what { font-size:13px; color:var(--dim); min-height:38px }
  button { font:inherit; font-size:13px; color:var(--ink); background:#ffffff14; border:1px solid var(--line); border-radius:8px; padding:6px 10px; cursor:pointer }
  button:hover { background:#ffffff22 } button.primary { background:var(--teal); border-color:#5c8d99 }
  button:disabled { opacity:.4; cursor:default }
  .tools { display:flex; gap:6px; flex-wrap:wrap; margin-top:8px }
  .tools .small { font-size:11px; padding:3px 7px }
  table { width:100%; border-collapse:collapse; background:var(--card); border:1px solid var(--line); border-radius:10px; overflow:hidden }
  th, td { text-align:left; padding:8px 10px; border-bottom:1px solid var(--line); font-size:14px; vertical-align:middle }
  th { color:var(--dim); font-weight:600; font-size:12px; text-transform:uppercase; letter-spacing:.08em }
  input[type=text], input[type=number] { font:inherit; color:var(--ink); background:#00000055; border:1px solid var(--line); border-radius:6px; padding:6px 8px; width:100% }
  input.ip { min-width:130px } input.port { width:90px }
  input.bad { border-color:var(--red) }
  .link { font-size:13px } .err { color:var(--red); font-size:12px }
  .msg { margin-top:10px; font-size:14px } .msg.ok { color:var(--green) } .msg.no { color:var(--red) }
  #log { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:8px 12px; font:12px/1.6 ui-monospace, monospace; max-height:280px; overflow:auto }
  #log time { color:var(--dim); margin-right:8px }
  .note { color:var(--dim); font-size:12px; margin-top:6px }
  select { font:inherit; font-size:13px; color:var(--ink); background:#00000055; border:1px solid var(--line); border-radius:6px; padding:6px 8px }
  .panel { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:10px 12px; margin-bottom:10px }
  .panel h3 { font-size:14px; margin:0 0 8px; display:flex; align-items:center; gap:8px }
  .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-top:6px }
  .row label { display:inline-flex; gap:5px; align-items:center; font-size:14px }
  input.sig { width:90px }
  .ios { display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:10px }
  .outs { display:grid; grid-template-columns:repeat(4,1fr); gap:5px; margin-top:6px }
  .outs button { padding:8px 4px; line-height:1.2 } .outs button small { display:block; font-size:11px; color:var(--dim) }
  .outs button.on { background:#2f7d5c; border-color:var(--green) } .outs button.on small { color:var(--ink) }
  .outs button.unknown { color:var(--dim) }
  button.danger { background:#7a2a22; border-color:var(--red) }
  .result { font-size:13px; color:var(--dim) }
  .panel h4 { font-size:12px; margin:14px 0 4px; color:var(--dim); text-transform:uppercase; letter-spacing:.08em; font-weight:600 }
  .chip { display:inline-flex; align-items:center; font-size:14px; margin-right:10px }
  .iolog { font:12px/1.5 ui-monospace, monospace; background:#00000040; border:1px solid var(--line); border-radius:8px;
           padding:6px 8px; max-height:130px; overflow:auto; margin-top:8px; white-space:pre-wrap; color:var(--dim) }
  input.count { width:70px }
</style>
</head>
<body>
<main>
  <h1><span class="dot" id="conn"></span>Tunnel show controller</h1>
  <div class="sub" id="connText">Connecting…</div>

  <div class="bar">
    <div class="stat"><b id="sBall">–</b><span>ball</span></div>
    <div class="stat"><b id="sUp">–</b><span>robots in the game</span></div>
    <div class="stat"><b id="sDir">–</b><span>direction</span></div>
    <div class="stat"><b id="sPasses">–</b><span>passes / throws</span></div>
  </div>
  <canvas id="tunnel"></canvas>

  <div class="note" id="panelLink" style="margin-top:12px"></div>

  <h2>Logo</h2>
  <div class="row">
    <button data-logo="effica">effica</button>
    <button data-logo="nebula">Nebula</button>
    <button data-logo="both">Both, one after the other</button>
  </div>
  <div class="note">A button plays that logo on every screen now, once through (the ball is put away, then comes back). The chosen logo also plays by itself while every monitor is up.</div>

  <h2>Robots</h2>
  <div class="robots" id="robots"></div>
  <div class="note">Green: in the game · Blue: presenting to a visitor · Red: needs help · Grey: starting.
    “Visitor button” does what the team member's button will do.</div>

  <h2>Robot network settings</h2>
  <table>
    <thead><tr><th>Robot</th><th>IP address</th><th>Port</th><th>Type</th><th>Connection</th><th></th></tr></thead>
    <tbody id="ipRows"></tbody>
  </table>
  <div class="tools" style="margin-top:10px"><button class="primary" id="save">Save and connect</button><button id="undo">Undo changes</button></div>
  <div class="msg" id="saveMsg"></div>
  <div class="note">Each robot controller listens on its IP and port; this PC connects to it over the LAN.
    “Robot program”: the robot runs the tunnel program (moves as text, normally port 10000).
    “Kawasaki AS”: this PC drives the robot through its AS terminal (telnet, normally port 23) with the signals
    of the robot panel's IO map.</div>

  <h2>Robot IO (Kawasaki AS)</h2>
  <div class="panel">
    <h3>MASTER</h3>
    <h4>All robots</h4>
    <div class="row"><button id="ioConnectAll">Connect ALL</button><button id="ioDisconnectAll">Disconnect ALL</button></div>
    <div class="row" id="ioStrip"></div>
    <h4>Common signal → all robots</h4>
    <div class="row"><label>signal # <input type="number" class="sig" id="ioSig" min="1" max="2960" value="1"></label>
      <button class="primary" id="ioOn">Turn ON (all)</button><button id="ioOff">Turn OFF (all)</button></div>
    <div class="row"><button class="danger" id="ioAllOff">ALL OFF (all robots)</button></div>
    <div class="msg" id="ioMsg"></div>
    <div class="note">Outputs 1–960 and internals 2001–2960 can be switched; inputs 1001–1960 are read-only.
      Switching signals by hand while the game runs can stop a move: the robot then leaves the game (Reconnect brings it back).</div>
    <h4>Phone remote (all robots)</h4>
    <div class="row"><label>port <input type="number" class="sig" id="phPort" min="1" max="65535" value="8080"></label>
      <button id="phBtn">Start phone server</button></div>
    <div class="result" id="phInfo" style="margin-top:6px">stopped</div>
    <div class="iolog" id="ioLog"></div>
  </div>
  <div class="ios" id="ios"></div>

  <h2>Log</h2>
  <div id="log"></div>
</main>
<script>
(() => {
  const base = location.pathname.startsWith('/tunnel') ? '/tunnel' : '';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let ws = null, frame = null, robotsCfg = null, status = null, lastRobots = '';

  // ---------------------------------------------------------------- live connection
  function open() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/tunnel/ws`);
    ws.onopen = () => { ws.send(JSON.stringify({ type: 'hello', role: 'status' })); setConn(true); };
    ws.onclose = () => { setConn(false); setTimeout(open, 1500); };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'frame') frame = m;
      else if (m.type === 'status') { status = m.status; renderStatus(); renderLinks(m.robots); }
      else if (m.type === 'present-result' && !m.ok) alert(`${m.screen}: ${m.reason}`);
    };
  }
  function setConn(on) {
    $('conn').style.background = on ? 'var(--green)' : 'var(--red)';
    $('connText').textContent = on ? 'Connected' : 'Not connected: retrying…';
  }
  const send = (m) => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));

  // ---------------------------------------------------------------- robots
  const WHAT = {
    out: ['Out of the game', 'bad'], starting: ['Going to Park', ''], game: ['In the game', 'game'],
    lower: ['Monitor coming down', 'present'], video: ['Playing the video', 'present'], raise: ['Monitor going up', 'present'],
  };
  function renderStatus() {
    const s = status;
    $('sBall').textContent = s.ball === 'none' ? 'not started' : s.ball;
    $('sUp').textContent = `${s.robots.filter((r) => r.mode === 'game').length} of ${s.robots.length}`;
    const first = s.robots[0]?.id || 'M1', last = s.robots[s.robots.length - 1]?.id || 'M6';
    $('sDir').textContent = s.show === 'logo' ? 'Logo show (all monitors up)' : s.dir === 'RIGHT' ? `${first} → ${last}` : `${last} → ${first}`;
    $('sPasses').textContent = `${s.stats.passes} / ${s.stats.throws}`;
    document.querySelectorAll('[data-logo]').forEach((b) => b.classList.toggle('primary', b.dataset.logo === (s.logo || 'both')));
    const html = s.robots.map((r) => {
      const [label, cls] = WHAT[r.mode] || [r.mode, ''];
      const why = !r.online ? 'Not answering' : r.fault ? 'Fault reported' : r.screens === 0 ? 'Its screen is not connected' : '';
      const pretend = robotsCfg && robotsCfg[r.id] && robotsCfg[r.id].pretend;
      return `<div class="robot ${r.fault || (!r.online && r.mode === 'out') ? 'bad' : cls}">
        <div class="id">${esc(r.id)} · ${r.steady ? 'Screen 2 · steady' : 'Screen ' + (Number(r.id.slice(1)) + 1) + ' · Phase ' + (Number(r.id.slice(1)) - 1)}</div>
        <div class="what">${esc(r.waiting ? 'Visitor waiting: passing the ball on' : label)}${why ? `<br><span class="err">${esc(why)}</span>` : ''}
          ${r.moves.length ? `<br>Move: ${esc(r.moves[0])}` : ''}</div>
        <div class="tools"><button data-present="${esc(r.id)}" ${r.mode === 'game' && !r.waiting && !r.steady ? '' : 'disabled'}>Visitor button</button></div>
        ${pretend ? `<div class="tools">${['unplug', 'plug', 'fault', 'clear'].map((a) => `<button class="small" data-tool="${a}" data-robot="${esc(r.id)}">${a}</button>`).join('')}</div>` : ''}
      </div>`;
    }).join('');
    if (html !== lastRobots) { $('robots').innerHTML = html; lastRobots = html; } // unchanged: keep the buttons (no lost clicks)
    $('log').innerHTML = s.log.map((l) => `<div><time>${l.t.toFixed(1)} s</time>${esc(l.msg)}</div>`).join('');
  }
  $('robots').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.present) send({ type: 'present', screen: b.dataset.present });
    if (b.dataset.tool) send({ type: 'pretend', robot: b.dataset.robot, action: b.dataset.tool });
  });

  // the robot panel (IO map, Stop all, Start phone server) is a page of the app, opened on the laptop
  $('panelLink').innerHTML = base
    ? '<a href="/robots" style="color:var(--green);font-size:15px">Open the robot panel</a>: IO map, Stop all, Start phone server (asks for the PIN).'
    : 'The robot panel (IO map, Stop all, Start phone server) is at <b>/robots</b> of the app, for example http://localhost:5173/robots.';
  document.querySelectorAll('[data-logo]').forEach((b) => b.addEventListener('click', async () => {
    const r = await fetch(`${base}/api/logo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ word: b.dataset.logo }) });
    if (!r.ok) alert('Could not change the logo.');
  }));

  // ---------------------------------------------------------------- the IP panel
  async function loadRobots() {
    const r = await fetch(`${base}/api/robots`, { cache: 'no-store' });
    robotsCfg = (await r.json()).robots;
    renderForm();
  }
  function renderForm() {
    $('ipRows').innerHTML = Object.entries(robotsCfg).map(([id, r]) => `<tr data-id="${esc(id)}">
      <td><b>${esc(id)}</b></td>
      <td><input type="text" class="ip" inputmode="decimal" value="${esc(r.ip)}" aria-label="${esc(id)} IP address"></td>
      <td><input type="number" class="port" min="1" max="65535" value="${esc(r.port)}" aria-label="${esc(id)} port"></td>
      <td><select class="proto" aria-label="${esc(id)} connection type">
        <option value="line" ${r.protocol !== 'as' ? 'selected' : ''}>Robot program</option>
        <option value="as" ${r.protocol === 'as' ? 'selected' : ''}>Kawasaki AS</option></select></td>
      <td class="link" data-link="${esc(id)}"></td>
      <td><button data-reconnect="${esc(id)}">Reconnect</button></td></tr>`).join('');
    renderLinks(robotsCfg);
  }
  function renderLinks(robots) {
    if (!robots) return;
    for (const [id, r] of Object.entries(robots)) {
      const cell = document.querySelector(`[data-link="${id}"]`);
      if (!cell) continue;
      const l = r.link || {};
      const text = { pretend: ['Pretend robot', 'var(--amber)'], connected: ['Connected', 'var(--green)'], connecting: ['Connecting…', 'var(--amber)'],
        waiting: ['Not reachable: retrying', 'var(--red)'], closed: ['Closed', 'var(--dim)'] }[l.state] || [l.state, 'var(--dim)'];
      cell.innerHTML = `<span class="dot" style="background:${text[1]}"></span>${esc(text[0])}${l.error && l.state !== 'connected' ? `<div class="err">${esc(l.error)}</div>` : ''}`;
    }
  }
  const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
  $('ipRows').addEventListener('input', (e) => {
    if (e.target.classList.contains('ip')) e.target.classList.toggle('bad', !IPV4.test(e.target.value.trim()));
  });
  $('ipRows').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-reconnect]');
    if (!b) return;
    await fetch(`${base}/api/reconnect`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ robot: b.dataset.reconnect }) });
  });
  $('undo').addEventListener('click', () => { renderForm(); $('saveMsg').textContent = ''; });
  $('save').addEventListener('click', async () => {
    const robots = {};
    document.querySelectorAll('#ipRows tr').forEach((tr) => {
      robots[tr.dataset.id] = { ip: tr.querySelector('.ip').value.trim(), port: Number(tr.querySelector('.port').value),
        protocol: tr.querySelector('.proto').value, pretend: false };
    });
    const msg = $('saveMsg');
    msg.className = 'msg';
    msg.textContent = 'Saving…';
    try {
      const r = await fetch(`${base}/api/robots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ robots }) });
      const out = await r.json();
      if (!r.ok) { msg.className = 'msg no'; msg.innerHTML = out.errors.map(esc).join('<br>'); return; }
      robotsCfg = out.robots;
      renderForm();
      msg.className = 'msg ok';
      msg.textContent = out.changed.length ? `Saved. Reconnecting ${out.changed.join(', ')}.` : 'Saved. Nothing changed.';
    } catch (err) {
      msg.className = 'msg no';
      msg.textContent = `Could not save: ${err.message}`;
    }
  });

  // ---------------------------------------------------------------- the IO panel (Kawasaki AS robots)
  let io = null, ioShape = '';
  const pending = {}; // "M1:3" -> { v, until }: show a click at once, until the robot confirms it
  const post = async (path, body) => {
    const r = await fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await r.json();
    if (!r.ok) throw new Error((out.errors || ['failed']).join(', '));
    return out;
  };
  const say = (el, text, ok) => { el.className = `msg ${ok ? 'ok' : 'no'}`; el.textContent = text; };
  const summary = (results, what) => Object.entries(results)
    .map(([id, r]) => `${id}: ${r.ok ? what(r.value) : r.error}`).join(' · ');
  const onOff = (v) => (v === true ? 'ON' : v === false ? 'OFF' : 'unknown');
  const asIds = () => (io ? Object.keys(io.robots).filter((id) => io.robots[id].available) : []);
  const allIds = () => (io ? Object.keys(io.robots) : []);
  const stateColor = (s) => (s === 'connected' ? 'var(--green)' : s === 'connecting' || s === 'pretend' ? 'var(--amber)' : 'var(--red)');
  function setLog(el, lines) {
    const t = (lines || []).join('\n');
    if (el.textContent === t) return;
    const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
    el.textContent = t;
    if (atEnd) el.scrollTop = el.scrollHeight;
  }

  async function pollIo() {
    try {
      const r = await fetch(`${base}/api/io`, { cache: 'no-store' });
      io = await r.json();
      renderIo();
    } catch { /* the page shows the connection state above */ }
    setTimeout(pollIo, 800);
  }
  function renderIo() {
    const ids = allIds();
    const shape = JSON.stringify(ids.map((id) => [io.robots[id].available, io.robots[id].count || 0]));
    if (shape !== ioShape) { // build once; afterwards only update (keeps typed numbers and selections)
      ioShape = shape;
      $('ioStrip').innerHTML = ids.map((id) => `<span class="chip"><span class="dot" data-dot="${esc(id)}"></span>${esc(id)}</span>`).join('');
      $('ios').innerHTML = ids.map((id) => {
        const r = io.robots[id];
        if (!r.available) return `<div class="panel"><h3><span class="dot" data-dot2="${esc(id)}"></span>${esc(id)}</h3><div class="result">Not a Kawasaki AS robot
          (Type in the network settings above).</div></div>`;
        const outs = Array.from({ length: r.count }, (_, k) => `<button data-out="${k + 1}">OUT ${k + 1}<small>–</small></button>`).join('');
        return `<div class="panel" data-io="${esc(id)}">
          <h3><span class="dot"></span>${esc(id)} <span class="result" data-state></span></h3>
          <div class="row"><label>outputs <input type="number" class="count" min="1" max="64" value="${r.count}"></label>
            <button class="danger" data-alloff="1">ALL OFF</button></div>
          <div class="outs">${outs}</div>
          <div class="row"><label>signal # <input type="number" class="sig" min="1" max="2960" value="1"></label>
            <button data-sig="on">ON</button><button data-sig="off">OFF</button><button data-sig="read">Read</button>
            <span class="result" data-sigres></span></div>
          <div class="iolog" data-log></div>
        </div>`;
      }).join('');
    }
    const now = Date.now();
    for (const id of ids) {
      const r = io.robots[id];
      const dot = document.querySelector(`[data-dot="${id}"]`);
      if (dot) dot.style.background = stateColor(r.state);
      const dot2 = document.querySelector(`[data-dot2="${id}"]`);
      if (dot2) dot2.style.background = stateColor(r.state);
      const card = document.querySelector(`[data-io="${id}"]`);
      if (!r.available || !card) continue;
      const live = r.state === 'connected';
      card.querySelector('.dot').style.background = stateColor(r.state);
      card.querySelector('[data-state]').textContent = live ? (r.move ? `move: ${r.move}` : 'connected') + (r.error ? ` · ${r.error}` : '')
        : (r.error || r.state);
      card.querySelectorAll('[data-out]').forEach((b) => {
        const n = b.dataset.out, key = `${id}:${n}`, p = pending[key];
        let v = live ? r.signals[n] : undefined;
        if (p && now < p.until && v !== p.v) v = p.v; else delete pending[key];
        b.className = v === true ? 'on' : v === false ? '' : 'unknown';
        b.querySelector('small').textContent = v === true ? 'ON' : v === false ? 'OFF' : '–';
        b.disabled = !live;
      });
      setLog(card.querySelector('[data-log]'), r.log);
    }
    setLog($('ioLog'), io.log);
    const p = io.phone;
    $('phBtn').textContent = p ? 'Stop phone server' : 'Start phone server';
    $('phInfo').innerHTML = p ? `Phone controls <b>${esc(p.robot)}</b>. On your phone (same network), open:<br>${p.urls.map(esc).join('<br>')}<br>(PIN for this session: <b>${esc(p.pin)}</b>)` : 'stopped';
  }
  $('ios').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const card = b.closest('[data-io]');
    if (!card) return;
    const id = card.dataset.io;
    try {
      if (b.dataset.out) {
        const n = Number(b.dataset.out), on = !b.classList.contains('on');
        pending[`${id}:${n}`] = { v: on, until: Date.now() + 3000 };
        renderIo();
        const out = await post('/api/io/set', { robots: [id], n, on });
        if (!out.results[id].ok) throw new Error(out.results[id].error);
      } else if (b.dataset.sig) {
        const n = Number(card.querySelector('.sig').value), res = card.querySelector('[data-sigres]');
        res.textContent = '…';
        const out = b.dataset.sig === 'read' ? await post('/api/io/read', { robots: [id], n })
          : await post('/api/io/set', { robots: [id], n, on: b.dataset.sig === 'on' });
        const r = out.results[id];
        res.textContent = r.ok ? `${n}: ${onOff(r.value)}` : r.error;
      } else if (b.dataset.alloff) {
        const out = await post('/api/io/alloff', { robots: [id] });
        if (!out.results[id].ok) throw new Error(out.results[id].error);
      }
    } catch (err) {
      card.querySelector('[data-sigres]').textContent = err.message;
    }
  });
  $('ios').addEventListener('change', async (e) => {
    if (!e.target.classList.contains('count')) return;
    const card = e.target.closest('[data-io]');
    try { await post('/api/io/count', { robot: card.dataset.io, count: Number(e.target.value) }); }
    catch (err) { card.querySelector('[data-sigres]').textContent = err.message; }
  });
  async function master(fn) {
    const ids = asIds();
    if (!ids.length) return say($('ioMsg'), 'No Kawasaki AS robots.', false);
    try { await fn(ids); } catch (err) { say($('ioMsg'), err.message, false); }
  }
  const broadcast = (on) => master(async (ids) => {
    const n = Number($('ioSig').value);
    const out = await post('/api/io/set', { robots: ids, n, on });
    say($('ioMsg'), `Signal ${n} ${on ? 'ON' : 'OFF'} → ${summary(out.results, onOff)}`, Object.values(out.results).every((r) => r.ok));
  });
  $('ioOn').addEventListener('click', () => broadcast(true));
  $('ioOff').addEventListener('click', () => broadcast(false));
  $('ioAllOff').addEventListener('click', () => master(async (ids) => {
    const out = await post('/api/io/alloff', { robots: ids });
    say($('ioMsg'), `ALL OFF → ${summary(out.results, () => 'done')}`, Object.values(out.results).every((r) => r.ok));
  }));
  async function connectAll(on) {
    const ids = allIds();
    if (!on && !confirm('Disconnect ALL robots? They leave the game until connected again.')) return;
    try {
      await post('/api/io/connect', { robots: ids, on });
      say($('ioMsg'), on ? 'Connecting ALL robots' : 'All robots disconnected', true);
    } catch (err) { say($('ioMsg'), err.message, false); }
  }
  $('ioConnectAll').addEventListener('click', () => connectAll(true));
  $('ioDisconnectAll').addEventListener('click', () => connectAll(false));
  $('phBtn').addEventListener('click', async () => {
    try {
      if (io && io.phone) await post('/api/io/phone', { on: false });
      else await post('/api/io/phone', { on: true, port: Number($('phPort').value) });
      const r = await fetch(`${base}/api/io`, { cache: 'no-store' });
      io = await r.json();
      renderIo();
    } catch (err) { $('phInfo').textContent = err.message; }
  });

  // ---------------------------------------------------------------- the tunnel screens, small
  const cv = $('tunnel'), ctx = cv.getContext('2d');
  const COL = { GAME: '#16252b', VIDEO: '#2a3f66', LOGO: '#2a1d22' };
  function draw() {
    const dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (frame) {
      const ids = Object.keys(frame.screens), n = ids.length, g = frame.geo;
      const gap = 10, sw = Math.min((W - gap * (n + 1)) / n, ((H - 30) * g.w) / g.h), sh = (sw * g.h) / g.w;
      const x0 = (W - (sw * n + gap * (n - 1))) / 2, y0 = 8, k = sw / g.w;
      ids.forEach((id, i) => {
        const s = frame.screens[id], x = x0 + i * (sw + gap);
        ctx.fillStyle = COL[s.mode] || '#222';
        ctx.fillRect(x, y0, sw, sh);
        ctx.fillStyle = '#9ca4a6';
        ctx.font = '600 11px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(`${id} · ${s.mode === 'VIDEO' ? (s.video === 'play' ? 'video' : 'coming down') : s.mode.toLowerCase()}`, x + sw / 2, y0 + sh + 15);
        ctx.save();
        ctx.beginPath(); ctx.rect(x, y0, sw, sh); ctx.clip();
        for (const b of s.balls) {
          ctx.fillStyle = '#ff7a55';
          ctx.beginPath(); ctx.arc(x + (b.x + g.w / 2) * k, y0 + sh - b.y * k, Math.max(3, g.r * k), 0, 7); ctx.fill();
        }
        ctx.restore();
      });
    }
    requestAnimationFrame(draw);
  }

  open();
  loadRobots();
  pollIo();
  requestAnimationFrame(draw);
})();
</script>
</body>
</html>
"""


SIGNALS_HTML = r"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Robot signals</title>
<style>
  :root{--bg:#0e0b0d;--card:#171417;--line:#2a2529;--txt:#e9e4e6;--dim:#8d868a;--sage:#8fb3a0;--on:#4ade80;--off:#3a3438;
        --out:#7cc4ff;--in:#f5b971;--bad:#f87171}
  *{box-sizing:border-box} body{margin:0;background:var(--bg);color:var(--txt);font:14px/1.4 system-ui,Segoe UI,sans-serif}
  header{display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:14px 18px;border-bottom:1px solid var(--line);
         position:sticky;top:0;background:var(--bg);z-index:2}
  h1{font-size:18px;margin:0 12px 0 0} .dot{width:10px;height:10px;border-radius:50%;display:inline-block;background:var(--bad)}
  .dot.ok{background:var(--on)} select,button{background:var(--card);color:var(--txt);border:1px solid var(--line);
         border-radius:8px;padding:6px 10px;font:inherit;cursor:pointer} button.on{border-color:var(--sage);color:var(--sage)}
  .legend{color:var(--dim);font-size:12px;margin-left:auto} .legend b.o{color:var(--out)} .legend b.i{color:var(--in)}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;padding:16px 18px}
  .card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px}
  .card.bad{border-color:#7f1d1d} .top{display:flex;align-items:baseline;gap:8px;margin-bottom:8px}
  .id{font-weight:700;font-size:16px} .role{color:var(--dim);font-size:12px} .st{margin-left:auto;font-size:12px}
  .cols{display:grid;grid-template-columns:1fr 1fr;gap:10px} .cols h3{margin:0 0 4px;font-size:11px;letter-spacing:.08em;
        text-transform:uppercase;font-weight:600} .cols h3.o{color:var(--out)} .cols h3.i{color:var(--in)}
  .sig{display:flex;align-items:center;gap:6px;font-size:12px;padding:2px 0} .sig .n{color:var(--dim);width:22px;text-align:right;
        font-family:ui-monospace,Consolas,monospace} .led{width:10px;height:10px;border-radius:50%;background:var(--off);flex:none}
  .led.on{background:var(--on);box-shadow:0 0 6px var(--on)} .led.unk{background:transparent;border:1px dashed var(--dim)}
  .note{color:var(--dim);font-size:12px;margin-top:6px} .move{font-family:ui-monospace,Consolas,monospace;font-size:12px;color:var(--sage)}
  .logwrap{padding:0 18px 24px} table{width:100%;border-collapse:collapse;font-size:13px}
  th{text-align:left;color:var(--dim);font-weight:500;padding:6px 8px;border-bottom:1px solid var(--line);position:sticky;top:58px;background:var(--bg)}
  td{padding:4px 8px;border-bottom:1px solid #1d191c;font-family:ui-monospace,Consolas,monospace;white-space:nowrap}
  td.why{color:var(--dim);font-family:inherit;white-space:normal} tr.out td.d{color:var(--out)} tr.in td.d{color:var(--in)}
  tr.sig td.k{color:var(--txt)} tr.mv td.k{color:var(--dim)} .onv{color:var(--on)} .offv{color:var(--dim)}
</style></head><body>
<header>
  <h1>Robot signals</h1><span class="dot" id="dot"></span><span id="conn" style="color:var(--dim);font-size:12px">connecting...</span>
  <select id="robot"><option value="">All robots</option></select>
  <select id="kind"><option value="">Signals + moves</option><option value="signal">Signals only</option><option value="move">Moves only</option></select>
  <button id="pause">Pause</button><button id="clear">Clear log</button>
  <span class="legend"><b class="o">&rarr; to robot</b> (this PC switches it) &nbsp; <b class="i">&larr; from robot</b> (the robot switches it)</span>
</header>
<div class="grid" id="cards"></div>
<div class="logwrap"><table><thead><tr><th>Time</th><th>Robot</th><th></th><th>Kind</th><th>Signal / move</th><th>Why</th></tr></thead>
<tbody id="log"></tbody></table></div>
<script>
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let seq = 0, paused = false, rows = [], filled = false;
const MAXROWS = 1500;
const role = (r) => r.steady ? 'steady (never comes down)' : 'Phase ' + (Number(r.id.slice(1)) - 1);
const fmt = (t) => { const d = new Date(t * 1000); return d.toLocaleTimeString([], {hour12:false}) + '.' + String(d.getMilliseconds()).padStart(3,'0'); };
function led(v){ return '<span class="led ' + (v === true ? 'on' : v === false ? '' : 'unk') + '"></span>'; }
function card(r){
  const bad = r.fault || !r.online;
  const sigs = (who) => r.signals.filter((s) => s.who === who).map((s) =>
    '<div class="sig">' + led(r.kind === 'as' ? s.on : null) + '<span class="n">' + (s.n ?? '-') + '</span>' + esc(s.name) + '</div>').join('');
  const link = r.link ? (r.link.state + (r.link.error ? ' - ' + r.link.error : '')) : (r.kind === 'pretend' ? 'pretend robot' : 'no link');
  return '<div class="card' + (bad ? ' bad' : '') + '"><div class="top"><span class="id">' + esc(r.id) + '</span><span class="role">' + esc(role(r)) +
    '</span><span class="st" style="color:' + (bad ? 'var(--bad)' : 'var(--sage)') + '">' + esc(r.mode) + (r.online ? '' : ' - offline') + (r.fault ? ' - FAULT' : '') + '</span></div>' +
    '<div class="cols"><div><h3 class="o">&rarr; to robot</h3>' + sigs('set') + '</div><div><h3 class="i">&larr; from robot</h3>' + sigs('read') + '</div></div>' +
    '<div class="note">' + esc(r.kind === 'as' ? 'Kawasaki AS ' + (r.ip || '') : r.kind === 'pretend' ? 'pretend robot: no signal hardware, moves only' : 'robot program (moves only)') +
    ' &middot; ' + esc(link) + '</div>' + (r.moves.length ? '<div class="move">waiting for READY: ' + esc(r.moves.join(', ')) + '</div>' : '') + '</div>';
}
function render(){
  const fr = $('robot').value, fk = $('kind').value;
  $('log').innerHTML = rows.filter((e) => (!fr || e.robot === fr) && (!fk || e.kind === fk)).slice(-500).reverse().map((e) => {
    const v = e.kind === 'signal' && e.n != null ? ' <span class="' + (e.on ? 'onv' : 'offv') + '">' + (e.on ? 'ON' : 'OFF') + '</span>' : '';
    const text = e.kind === 'signal' && e.n != null ? esc(e.n + '  ' + (e.text.split(' ').slice(1, -1).join(' '))) + v : esc(e.text);
    return '<tr class="' + (e.dir === 'out' ? 'out' : 'in') + ' ' + (e.kind === 'signal' ? 'sig' : 'mv') + '"><td>' + fmt(e.t) + '</td><td>' + esc(e.robot) +
      '</td><td class="d">' + (e.dir === 'out' ? '&rarr;' : '&larr;') + '</td><td class="k">' + esc(e.kind) + '</td><td>' + text + '</td><td class="why">' + esc(e.why || '') + '</td></tr>';
  }).join('');
}
async function poll(){
  try {
    const r = await fetch('api/signals?since=' + seq, {cache: 'no-store'});
    const d = await r.json();
    $('dot').className = 'dot ok'; $('conn').textContent = 'live';
    if (!filled) { for (const x of d.robots) $('robot').insertAdjacentHTML('beforeend', '<option>' + esc(x.id) + '</option>'); filled = true; }
    $('cards').innerHTML = d.robots.map(card).join('');
    if (d.events.length) { rows = rows.concat(d.events); if (rows.length > MAXROWS) rows = rows.slice(-MAXROWS); }
    seq = d.seq;
    if (!paused && d.events.length) render();
  } catch (e) { $('dot').className = 'dot'; $('conn').textContent = 'robot brain not reachable'; }
  setTimeout(poll, 300);
}
$('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Resume' : 'Pause'; $('pause').classList.toggle('on', paused); if (!paused) render(); };
$('clear').onclick = () => { rows = []; render(); };
$('robot').onchange = render; $('kind').onchange = render;
poll();
</script></body></html>
"""


def main():
    args = sys.argv[1:]
    path = os.path.join(HERE, "settings.json")
    if "--settings" in args:
        i = args.index("--settings")
        if i + 1 >= len(args):
            print("usage: python show_controller.py [--settings path/to/settings.json]")
            sys.exit(2)
        path = args[i + 1]
    path = os.path.abspath(path)
    global LOG_DIR
    LOG_DIR = os.path.join(os.path.dirname(path), "logs")
    log("log file: %s" % os.path.join(LOG_DIR, time.strftime("robot-brain-%Y-%m-%d.log")))
    win_timer = None
    if sys.platform == "win32":
        try:                                       # 1 ms timers on Windows, for a steady 60 frames a second
            import ctypes
            win_timer = ctypes.windll.winmm
            win_timer.timeBeginPeriod(1)
        except Exception:                          # noqa: BLE001
            win_timer = None
    app = ShowController(path)
    console_handler = None
    if sys.platform == "win32":
        try:                                       # the window's close button, log off, shut down: ~5 s to clean up
            import ctypes
            handler_type = ctypes.WINFUNCTYPE(ctypes.c_int, ctypes.c_uint)

            def on_console(event):
                if event in (2, 5, 6):
                    log("window closing: releasing the robots")
                    app.release_robots(3.0)
                return 0
            console_handler = handler_type(on_console)
            ctypes.windll.kernel32.SetConsoleCtrlHandler(console_handler, True)
        except Exception:                          # noqa: BLE001
            console_handler = None
    try:
        asyncio.run(app.run())
    except KeyboardInterrupt:
        log("stopped")
    finally:
        if win_timer is not None:
            win_timer.timeEndPeriod(1)


if __name__ == "__main__":
    main()
