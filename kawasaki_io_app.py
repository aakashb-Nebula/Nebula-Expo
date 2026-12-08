"""
kawasaki_io_app.py -- MULTI-ROBOT Kawasaki IO panel (Route A: AS telnet).

Five robots, each on its own IP, each with an independent telnet session on a
background thread. One app, one window:

    python kawasaki_io_app.py

  * One tab per robot: Connect/disconnect, output toggle grid, any-signal R/W.
  * MASTER tab: connect/disconnect all, select which robots, and drive ONE
    common signal (ON/OFF) or ALL-OFF across the selected robots at once.
  * Phone remote: embedded web server, retargetable to a chosen robot.
  * Robot list (names/IPs/port/output count) persists to kawasaki_io_multi.json.

Stable by design: every telnet op runs on that robot's background QThread, so
the UI never blocks; state is polled in BITS calls; the phone is served from a
cache.

Signals: SIGNAL n/-n drives OUTPUTS (1-960) and INTERNALS (2001+). INPUTS
(1001+) are read-only (controller returns E1078).
"""

import json
import os
import queue
import random
import re
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from PyQt5.QtCore import Qt, QThread, pyqtSignal
from PyQt5.QtWidgets import (QApplication, QCheckBox, QComboBox, QGridLayout,
                             QGroupBox, QHBoxLayout, QLabel, QLineEdit,
                             QMainWindow, QPushButton, QSpinBox, QTabWidget,
                             QTextEdit, QVBoxLayout, QWidget)

# ======================================================================
# AS telnet client
# ======================================================================
DEFAULT_HOST = "192.168.0.1"
DEFAULT_PORT = 23
CRLF = b"\r\n"
OUT_LO, OUT_HI = 1, 960
IN_LO, IN_HI = 1001, 1960
INT_LO, INT_HI = 2001, 2960

CONFIG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                           "kawasaki_io_multi.json")

DEFAULT_ROBOTS = [
    {"name": "Robot 1", "host": "192.168.0.1", "port": 23, "count": 16},
    {"name": "Robot 2", "host": "192.168.0.2", "port": 23, "count": 16},
    {"name": "Robot 3", "host": "192.168.0.3", "port": 23, "count": 16},
    {"name": "Robot 4", "host": "192.168.0.4", "port": 23, "count": 16},
    {"name": "Robot 5", "host": "192.168.0.5", "port": 23, "count": 16},
]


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
# Background worker (QThread) -- the only owner of ONE robot's telnet session
# ======================================================================
class IoWorker(QThread):
    sig_state = pyqtSignal(dict)
    sig_conn = pyqtSignal(bool, str)
    sig_log = pyqtSignal(str)
    sig_single = pyqtSignal(int, object)

    def __init__(self, poll_ms=500):
        super().__init__()
        self._q = queue.Queue()
        self._running = True
        self._ctrl = None
        self._monitor = []
        self._cache = {}
        self._cache_lock = threading.Lock()
        self.poll_ms = poll_ms

    def post(self, job):
        self._q.put(job)

    def post_connect(self, host, port):
        self.post(("connect", host, port))

    def post_disconnect(self):
        self.post(("disconnect",))

    def post_set(self, n, on):
        self.post(("set", int(n), bool(on)))

    def post_alloff(self):
        self.post(("alloff",))

    def post_read(self, n):
        self.post(("read", int(n)))

    def set_monitor(self, nums):
        self._monitor = sorted(set(int(x) for x in nums))

    def get_state(self):
        with self._cache_lock:
            return dict(self._cache)

    def stop(self):
        self._running = False
        self.post(("quit",))

    def run(self):
        last = 0.0
        while self._running:
            try:
                job = self._q.get(timeout=0.1)
            except queue.Empty:
                job = None
            if job is not None:
                self._handle(job)
            if self._ctrl is not None and (time.time() - last) * 1000 >= self.poll_ms:
                self._poll()
                last = time.time()

    def _handle(self, job):
        kind = job[0]
        if kind == "connect":
            self._do_connect(job[1], job[2])
        elif kind == "disconnect":
            self._do_disconnect()
        elif kind == "set":
            self._do_set(job[1], job[2])
        elif kind == "alloff":
            self._do_alloff()
        elif kind == "read":
            self._do_read(job[1])
        elif kind == "quit":
            self._do_disconnect(quiet=True)

    def _do_connect(self, host, port):
        try:
            c = IoController(host, port)
            c.connect()
            self._ctrl = c
            self.sig_conn.emit(True, "%s:%d" % (host, port))
            self.sig_log.emit("connected %s:%d" % (host, port))
            self._poll()
        except Exception as e:                 # noqa: BLE001
            self._ctrl = None
            self.sig_conn.emit(False, str(e))
            self.sig_log.emit("connect failed: %s" % e)

    def _do_disconnect(self, quiet=False):
        if self._ctrl is not None:
            try:
                self._ctrl.disconnect()
            except Exception:                  # noqa: BLE001
                pass
        self._ctrl = None
        with self._cache_lock:
            self._cache = {}
        if not quiet:
            self.sig_conn.emit(False, "disconnected")
            self.sig_log.emit("disconnected")

    def _do_set(self, n, on):
        if self._ctrl is None:
            return
        try:
            st = self._ctrl.set_output(n, on)
            self._update_cache({n: st})
            self.sig_state.emit(self.get_state())
            self.sig_log.emit("OUT %d -> %s" % (n, "ON" if on else "OFF"))
        except SignalError as e:
            self.sig_log.emit("signal %d refused: %s" % (n, e))
        except Exception as e:                 # noqa: BLE001
            self.sig_log.emit("set %d error: %s" % (n, e))

    def _do_alloff(self):
        if self._ctrl is None:
            return
        try:
            st = self._ctrl.all_off(self._monitor)
            self._update_cache(st)
            self.sig_state.emit(self.get_state())
            self.sig_log.emit("ALL OFF")
        except Exception as e:                 # noqa: BLE001
            self.sig_log.emit("all-off error: %s" % e)

    def _do_read(self, n):
        if self._ctrl is None:
            self.sig_single.emit(n, None)
            return
        try:
            self.sig_single.emit(n, self._ctrl.read_signal(n))
        except Exception as e:                 # noqa: BLE001
            self.sig_log.emit("read %d error: %s" % (n, e))
            self.sig_single.emit(n, None)

    def _poll(self):
        if self._ctrl is None or not self._monitor:
            return
        lo, hi = self._monitor[0], self._monitor[-1]
        try:
            block = self._ctrl.read_block(lo, hi - lo + 1)
        except Exception as e:                 # noqa: BLE001
            self.sig_log.emit("poll error: %s" % e)
            return
        st = {n: block.get(n) for n in self._monitor}
        self._update_cache(st)
        self.sig_state.emit(dict(st))

    def _update_cache(self, d):
        with self._cache_lock:
            self._cache.update(d)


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
# Config persistence
# ======================================================================
def load_config():
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        robots = data.get("robots")
        if isinstance(robots, list) and robots:
            out = []
            for r in robots:
                out.append({
                    "name": str(r.get("name", "Robot")),
                    "host": str(r.get("host", "192.168.0.1")),
                    "port": int(r.get("port", 23)),
                    "count": int(r.get("count", 16)),
                })
            return out
    except Exception:                          # noqa: BLE001
        pass
    return [dict(r) for r in DEFAULT_ROBOTS]


def save_config(robots):
    try:
        with open(CONFIG_PATH, "w", encoding="utf-8") as f:
            json.dump({"robots": robots}, f, indent=2)
    except Exception:                          # noqa: BLE001
        pass


# ======================================================================
# One robot's panel (own telnet worker)
# ======================================================================
class RobotPanel(QWidget):
    conn_changed = pyqtSignal(int, bool)       # (robot_index, connected)

    def __init__(self, index, cfg):
        super().__init__()
        self.index = index
        self.name = cfg["name"]
        self.connected = False
        self.out_buttons = {}

        self.worker = IoWorker(poll_ms=500)
        self.worker.sig_state.connect(self._on_state)
        self.worker.sig_conn.connect(self._on_conn)
        self.worker.sig_log.connect(self._logln)
        self.worker.sig_single.connect(self._on_single)
        self.worker.start()

        self._build_ui(cfg)
        self._push_monitor()

    # ---- UI ----
    def _build_ui(self, cfg):
        v = QVBoxLayout(self)

        conn = QGroupBox("Controller")
        ch = QHBoxLayout(conn)
        self.ed_name = QLineEdit(cfg["name"]); self.ed_name.setFixedWidth(90)
        self.ed_name.textChanged.connect(self._rename)
        self.ed_host = QLineEdit(cfg["host"]); self.ed_host.setFixedWidth(120)
        self.sp_port = QSpinBox(); self.sp_port.setRange(1, 65535); self.sp_port.setValue(cfg["port"])
        self.btn_conn = QPushButton("Connect"); self.btn_conn.clicked.connect(self._toggle_connect)
        self.lbl_conn = QLabel("disconnected")
        self.lbl_conn.setStyleSheet("color:#c0392b;font-weight:bold")
        ch.addWidget(QLabel("Name")); ch.addWidget(self.ed_name)
        ch.addWidget(QLabel("Host")); ch.addWidget(self.ed_host)
        ch.addWidget(QLabel("Port")); ch.addWidget(self.sp_port)
        ch.addWidget(self.btn_conn); ch.addWidget(self.lbl_conn); ch.addStretch(1)
        v.addWidget(conn)

        og = QGroupBox("Outputs (toggle)")
        ogv = QVBoxLayout(og)
        cfgrow = QHBoxLayout()
        cfgrow.addWidget(QLabel("count"))
        self.sp_count = QSpinBox(); self.sp_count.setRange(1, 64); self.sp_count.setValue(cfg["count"])
        self.sp_count.valueChanged.connect(self._rebuild_grid)
        cfgrow.addWidget(self.sp_count)
        self.btn_alloff = QPushButton("ALL OFF")
        self.btn_alloff.setStyleSheet("background:#8b2020;color:white;font-weight:bold")
        self.btn_alloff.clicked.connect(lambda: self.worker.post_alloff())
        cfgrow.addStretch(1); cfgrow.addWidget(self.btn_alloff)
        ogv.addLayout(cfgrow)
        self.grid_host = QWidget(); self.grid = QGridLayout(self.grid_host)
        ogv.addWidget(self.grid_host)
        v.addWidget(og)
        self._rebuild_grid()

        sg = QGroupBox("Any signal")
        sh = QHBoxLayout(sg)
        self.sp_sig = QSpinBox(); self.sp_sig.setRange(1, 2960); self.sp_sig.setValue(1)
        b_on = QPushButton("ON"); b_on.clicked.connect(lambda: self.worker.post_set(self.sp_sig.value(), True))
        b_off = QPushButton("OFF"); b_off.clicked.connect(lambda: self.worker.post_set(self.sp_sig.value(), False))
        b_rd = QPushButton("Read"); b_rd.clicked.connect(lambda: self.worker.post_read(self.sp_sig.value()))
        self.lbl_sig = QLabel("-")
        sh.addWidget(QLabel("signal #")); sh.addWidget(self.sp_sig)
        sh.addWidget(b_on); sh.addWidget(b_off); sh.addWidget(b_rd)
        sh.addWidget(self.lbl_sig); sh.addStretch(1)
        v.addWidget(sg)

        self.log = QTextEdit(); self.log.setReadOnly(True); self.log.setFixedHeight(90)
        v.addWidget(self.log)

    def _rename(self, text):
        self.name = text.strip() or ("Robot %d" % (self.index + 1))

    def _rebuild_grid(self):
        while self.grid.count():
            it = self.grid.takeAt(0)
            w = it.widget()
            if w:
                w.deleteLater()
        self.out_buttons.clear()
        n = self.sp_count.value()
        cols = 4
        for i in range(1, n + 1):
            b = QPushButton("OUT %d\n--" % i)
            b.setCheckable(True)
            b.setMinimumHeight(48)
            b.clicked.connect(lambda _c, k=i: self._toggle_output(k))
            self._style_button(b, None)
            self.grid.addWidget(b, (i - 1) // cols, (i - 1) % cols)
            self.out_buttons[i] = b
        self._push_monitor()

    def _push_monitor(self):
        self.worker.set_monitor(list(self.out_buttons.keys()))

    @staticmethod
    def _style_button(b, state):
        if state is True:
            b.setStyleSheet("background:#238636;color:white;font-weight:bold")
        elif state is False:
            b.setStyleSheet("")
        else:
            b.setStyleSheet("color:#888")

    def _logln(self, msg):
        self.log.append(msg)

    # ---- connection ----
    def connect_now(self):
        if self.connected:
            return
        self._push_monitor()
        self.lbl_conn.setText("connecting...")
        self.lbl_conn.setStyleSheet("color:#b8860b;font-weight:bold")
        self.worker.post_connect(self.ed_host.text().strip(), self.sp_port.value())

    def disconnect_now(self):
        self.worker.post_disconnect()
        self.btn_conn.setText("Connect")

    def _toggle_connect(self):
        if self.connected:
            self.disconnect_now()
        else:
            self.connect_now()

    def _toggle_output(self, n):
        want = self.out_buttons[n].isChecked()
        self._apply_button(n, want)
        self.worker.post_set(n, want)

    def _on_conn(self, ok, msg):
        self.connected = ok
        if ok:
            self.lbl_conn.setText("connected " + msg)
            self.lbl_conn.setStyleSheet("color:#1f8b4c;font-weight:bold")
            self.btn_conn.setText("Disconnect")
        else:
            self.lbl_conn.setText(msg)
            self.lbl_conn.setStyleSheet("color:#c0392b;font-weight:bold")
            self.btn_conn.setText("Connect")
            for n in self.out_buttons:
                self._apply_button(n, None)
        self.conn_changed.emit(self.index, ok)

    def _on_state(self, st):
        for n, s in st.items():
            self._apply_button(n, s)

    def _on_single(self, n, state):
        self.lbl_sig.setText("ON" if state is True else ("OFF" if state is False else "err"))

    def _apply_button(self, n, state):
        b = self.out_buttons.get(n)
        if not b:
            return
        b.blockSignals(True)
        b.setChecked(state is True)
        b.setText("OUT %d\n%s" % (n, "ON" if state is True else ("OFF" if state is False else "--")))
        self._style_button(b, state)
        b.blockSignals(False)

    # ---- master helpers ----
    def broadcast_set(self, n, on):
        """Send a signal from the master panel. Returns True if dispatched."""
        if not self.connected:
            return False
        self.worker.post_set(n, on)
        return True

    def broadcast_alloff(self):
        if not self.connected:
            return False
        self.worker.post_alloff()
        return True

    def output_nums(self):
        return list(self.out_buttons.keys())

    def host(self):
        return self.ed_host.text().strip()

    def as_cfg(self):
        return {"name": self.name, "host": self.host(),
                "port": self.sp_port.value(), "count": self.sp_count.value()}

    def stop(self):
        try:
            self.worker.stop()
            self.worker.wait(2000)
        except Exception:                      # noqa: BLE001
            pass


# ======================================================================
# Master panel: connect-all, select robots, broadcast one common signal
# ======================================================================
class MasterPanel(QWidget):
    def __init__(self, panels):
        super().__init__()
        self.panels = panels
        self.sel = {}
        self.dots = {}
        for p in panels:
            p.conn_changed.connect(self._on_panel_conn)
        self._build_ui()

    def _build_ui(self):
        v = QVBoxLayout(self)

        # ---- bulk connection ----
        cg = QGroupBox("All robots")
        cv = QVBoxLayout(cg)
        row = QHBoxLayout()
        b_call = QPushButton("Connect ALL"); b_call.clicked.connect(self._connect_all)
        b_dall = QPushButton("Disconnect ALL"); b_dall.clicked.connect(self._disconnect_all)
        row.addWidget(b_call); row.addWidget(b_dall); row.addStretch(1)
        cv.addLayout(row)
        # status strip
        strip = QHBoxLayout()
        for p in self.panels:
            box = QHBoxLayout()
            dot = QLabel(); dot.setFixedSize(14, 14)
            dot.setStyleSheet("background:#777;border-radius:7px;")
            self.dots[p.index] = dot
            lab = QLabel("%s" % p.name)
            box.addWidget(dot); box.addWidget(lab)
            w = QWidget(); w.setLayout(box)
            strip.addWidget(w)
        strip.addStretch(1)
        cv.addLayout(strip)
        v.addWidget(cg)

        # ---- selection ----
        sg = QGroupBox("Apply to which robots")
        sv = QVBoxLayout(sg)
        selrow = QHBoxLayout()
        for p in self.panels:
            chk = QCheckBox(p.name)
            chk.setChecked(True)
            self.sel[p.index] = chk
            selrow.addWidget(chk)
        selrow.addStretch(1)
        b_sa = QPushButton("Select all"); b_sa.clicked.connect(lambda: self._select(True))
        b_sn = QPushButton("Select none"); b_sn.clicked.connect(lambda: self._select(False))
        selrow.addWidget(b_sa); selrow.addWidget(b_sn)
        sv.addLayout(selrow)
        v.addWidget(sg)

        # ---- common signal broadcast ----
        bg = QGroupBox("Common signal -> selected robots")
        bv = QVBoxLayout(bg)
        brow = QHBoxLayout()
        brow.addWidget(QLabel("signal #"))
        self.sp_sig = QSpinBox(); self.sp_sig.setRange(1, 2960); self.sp_sig.setValue(1)
        brow.addWidget(self.sp_sig)
        b_on = QPushButton("Turn ON (selected)")
        b_on.setStyleSheet("background:#238636;color:white;font-weight:bold")
        b_on.clicked.connect(lambda: self._broadcast(True))
        b_off = QPushButton("Turn OFF (selected)")
        b_off.clicked.connect(lambda: self._broadcast(False))
        brow.addWidget(b_on); brow.addWidget(b_off); brow.addStretch(1)
        bv.addLayout(brow)
        arow = QHBoxLayout()
        b_alloff = QPushButton("ALL OFF (selected robots)")
        b_alloff.setStyleSheet("background:#8b2020;color:white;font-weight:bold")
        b_alloff.clicked.connect(self._broadcast_alloff)
        arow.addWidget(b_alloff); arow.addStretch(1)
        bv.addLayout(arow)
        hint = QLabel("outputs 1-960 and internals 2001-2960 are settable; "
                      "inputs 1001+ are read-only.")
        hint.setStyleSheet("color:#888;")
        bv.addWidget(hint)
        v.addWidget(bg)

        # ---- phone remote (one robot) ----
        wg = QGroupBox("Phone remote (one robot)")
        wv = QVBoxLayout(wg)
        wr = QHBoxLayout()
        wr.addWidget(QLabel("controls"))
        self.cmb_phone = QComboBox()
        for p in self.panels:
            self.cmb_phone.addItem(p.name, p.index)
        wr.addWidget(self.cmb_phone)
        wr.addWidget(QLabel("port"))
        self.sp_web = QSpinBox(); self.sp_web.setRange(1, 65535); self.sp_web.setValue(8080)
        wr.addWidget(self.sp_web)
        self.btn_web = QPushButton("Start phone server"); self.btn_web.clicked.connect(self._toggle_web)
        wr.addWidget(self.btn_web); wr.addStretch(1)
        wv.addLayout(wr)
        self.lbl_web = QLabel("stopped")
        self.lbl_web.setTextInteractionFlags(Qt.TextSelectableByMouse)
        self.lbl_web.setWordWrap(True)
        wv.addWidget(self.lbl_web)
        v.addWidget(wg)
        self.web = None

        self.log = QTextEdit(); self.log.setReadOnly(True); self.log.setFixedHeight(120)
        v.addWidget(self.log)
        v.addStretch(1)

    # ---- helpers ----
    def _logln(self, msg):
        self.log.append("%s  %s" % (time.strftime("%H:%M:%S"), msg))

    def _on_panel_conn(self, index, ok):
        dot = self.dots.get(index)
        if dot:
            dot.setStyleSheet("background:%s;border-radius:7px;" % ("#1f8b4c" if ok else "#8b2020"))
        # keep phone combo labels fresh
        for i, p in enumerate(self.panels):
            self.cmb_phone.setItemText(i, p.name)

    def _connect_all(self):
        for p in self.panels:
            p.connect_now()
        self._logln("connect ALL requested")

    def _disconnect_all(self):
        for p in self.panels:
            p.disconnect_now()
        self._logln("disconnect ALL requested")

    def _select(self, val):
        for chk in self.sel.values():
            chk.setChecked(val)

    def _selected_panels(self):
        return [p for p in self.panels if self.sel[p.index].isChecked()]

    def _broadcast(self, on):
        n = self.sp_sig.value()
        sent, skipped = [], []
        for p in self._selected_panels():
            if p.broadcast_set(n, on):
                sent.append(p.name)
            else:
                skipped.append(p.name)
        self._logln("signal %d -> %s | sent: %s%s" % (
            n, "ON" if on else "OFF",
            ", ".join(sent) or "(none)",
            "  skipped(not connected): " + ", ".join(skipped) if skipped else ""))

    def _broadcast_alloff(self):
        sent, skipped = [], []
        for p in self._selected_panels():
            if p.broadcast_alloff():
                sent.append(p.name)
            else:
                skipped.append(p.name)
        self._logln("ALL OFF -> sent: %s%s" % (
            ", ".join(sent) or "(none)",
            "  skipped: " + ", ".join(skipped) if skipped else ""))

    def _toggle_web(self):
        if self.web is not None:
            self.web.stop()
            self.web = None
            self.btn_web.setText("Start phone server")
            self.lbl_web.setText("stopped")
            self._logln("phone server stopped")
            return
        idx = self.cmb_phone.currentData()
        target = self.panels[idx]
        port = self.sp_web.value()
        token = "%04d" % random.randint(0, 9999)
        self.web = IoWebServer(target.worker, target.output_nums(),
                               port=port, token=token,
                               title="%s IO" % target.name)
        try:
            self.web.start()
        except Exception as e:                 # noqa: BLE001
            self.web = None
            self._logln("web server failed: %s" % e)
            self.lbl_web.setText("failed: %s" % e)
            return
        urls = ["http://%s:%d/" % (ip, port) for ip in local_ips(target.host())]
        self.btn_web.setText("Stop phone server")
        self.lbl_web.setText("Phone controls %s. On your phone (same network), open:\n  "
                             % target.name
                             + "\n  ".join(urls or ["http://<this-pc-ip>:%d/" % port])
                             + "\n(PIN for this session: %s)" % token)
        self._logln("phone server on :%d controls %s  token=%s" % (port, target.name, token))

    def stop_web(self):
        if self.web is not None:
            self.web.stop()
            self.web = None


# ======================================================================
# Main window
# ======================================================================
class MainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("Kawasaki multi-robot IO panel (5 robots)")
        robots = load_config()

        self.panels = []
        self.tabs = QTabWidget()
        for i, cfg in enumerate(robots):
            p = RobotPanel(i, cfg)
            self.panels.append(p)

        self.master = MasterPanel(self.panels)
        self.tabs.addTab(self.master, "MASTER")
        for p in self.panels:
            self.tabs.addTab(p, p.name)
        # keep tab titles in step with renames
        for p in self.panels:
            p.ed_name.textChanged.connect(self._sync_tab_titles)

        self.setCentralWidget(self.tabs)

    def _sync_tab_titles(self, *_):
        for i, p in enumerate(self.panels):
            self.tabs.setTabText(i + 1, p.name)
            for j in range(self.master.cmb_phone.count()):
                if self.master.cmb_phone.itemData(j) == p.index:
                    self.master.cmb_phone.setItemText(j, p.name)

    def closeEvent(self, ev):
        try:
            self.master.stop_web()
        except Exception:                      # noqa: BLE001
            pass
        try:
            save_config([p.as_cfg() for p in self.panels])
        except Exception:                      # noqa: BLE001
            pass
        for p in self.panels:
            p.stop()
        super().closeEvent(ev)


def main():
    app = QApplication(sys.argv)
    w = MainWindow()
    w.resize(760, 820)
    w.show()
    sys.exit(app.exec_())


if __name__ == "__main__":
    main()
