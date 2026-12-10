"""
LOCAL TEST ONLY - the translation layer between the real robot addresses and the dummy robots.

Python imports `sitecustomize` by itself at start-up when this folder is on PYTHONPATH. Only local-sim's launchers
(Test-Nebula.bat, Start-Sim.bat) put it there, so it exists only in the processes they start: the robot brain still
reads the real show-controller/settings.json and connects to the real addresses (192.168.0.x:23), and this layer
turns exactly those connections to the dummy robots. Nothing in the project, the venv or the network settings is
changed; any other address goes out untouched.

The rule (the same in sim_robots.py): robot number k in settings.json (M1 = 1 ...) -> 127.0.10.k, same port.
It is worked out again from settings.json on every connection, so a robot address changed on the robot panel is
redirected too. Fail-safe: in a process started by the test launchers a robot address is ALWAYS redirected; with no
dummy robots running the connection is simply refused - it never reaches a real robot.
"""
import json
import os
import socket
import sys

_SETTINGS = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..",
                                          "show-controller", "settings.json"))
SIM_NET = "127.0.10.%d"
_cache = {"mtime": None, "table": {}}


def table():
    """(real host, port) -> (dummy host, port), from the real settings"""
    try:
        m = os.path.getmtime(_SETTINGS)
    except OSError:
        return _cache["table"]
    if m != _cache["mtime"]:
        try:
            with open(_SETTINGS, "r", encoding="utf-8") as fh:
                robots = json.load(fh).get("robots") or {}
            t = {}
            for i, r in enumerate(robots.values(), start=1):
                port = int(r.get("port") or 23)
                t[(str(r.get("ip")), port)] = (SIM_NET % i, port)
            _cache["table"] = t
            _cache["mtime"] = m
        except (OSError, ValueError, TypeError, AttributeError):
            pass
    return _cache["table"]


def _install():
    real_create = socket.create_connection

    def create_connection(address, *args, **kwargs):
        try:
            key = (str(address[0]), int(address[1]))
        except (TypeError, ValueError, IndexError):
            key = None
        to = table().get(key) if key else None
        return real_create(to if to is not None else address, *args, **kwargs)

    socket.create_connection = create_connection
    t = table()
    sys.stderr.write("[SIM] LOCAL TEST: robot addresses go to the dummy robots: %s\n"
                     % (", ".join("%s:%d->%s:%d" % (k + v) for k, v in sorted(t.items())) or "(no robots in settings.json)"))


_install()
