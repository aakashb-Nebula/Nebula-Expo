"""
virtual_robots.py -- test the tunnel with fewer than six real robots.

    python virtual_robots.py on            every robot that is NOT connected becomes a virtual robot
    python virtual_robots.py on M2 M3      only these become virtual
    python virtual_robots.py off           every robot is a real robot again
    python virtual_robots.py               only show what each robot is now

A virtual robot lives inside the robot brain (the "pretend" robot): it tilts, goes into its cabin and comes back like
a real one, so its screen plays the game and the films. Real robots are not touched. The robot brain must be running
(Start-Laptop.bat); nothing is restarted. The choice is saved in settings.json, so run "off" before the exhibition.
"""

import json
import os
import sys
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    args = sys.argv[1:]
    mode = args[0].lower() if args else "show"
    if mode not in ("on", "off", "show"):
        print(__doc__)
        return 2
    with open(os.path.join(HERE, "settings.json"), "r", encoding="utf-8") as fh:
        cfg = json.load(fh)
    base = "http://127.0.0.1:%s/tunnel/api/panel/" % cfg.get("port", 8787)

    def call(path, body=None):
        req = urllib.request.Request(base + path, data=None if body is None else json.dumps(body).encode("utf-8"),
                                     headers={"x-tunnel-pin": str(cfg.get("panelPin", "")),
                                              "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=15) as res:
                return json.loads(res.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            print("The robot brain said no: %s" % exc.read().decode("utf-8", "replace"))
        except OSError as exc:
            print("The robot brain is not running (start Start-Laptop.bat first): %s" % exc)
        sys.exit(1)

    robots = call("state")["robots"]
    if mode != "show":
        wanted = [a.upper() for a in args[1:]]
        unknown = [w for w in wanted if w not in robots]
        if unknown:
            print("Unknown robot: %s (robots are %s)" % (", ".join(unknown), ", ".join(robots)))
            return 2
        nxt = {}
        for rid, r in robots.items():
            if mode == "off":
                pretend = False
            elif wanted:
                pretend = r["pretend"] or rid in wanted
            else:
                pretend = r["pretend"] or r["link"]["state"] != "connected"
            nxt[rid] = {"ip": r["ip"], "port": r["port"], "protocol": r["protocol"], "pretend": pretend}
        robots = call("robots", {"robots": nxt})["robots"]
    for rid, r in robots.items():
        what = "VIRTUAL robot" if r["pretend"] else "real robot %s - %s" % (r["ip"], r["link"]["state"])
        print("  %s  %s" % (rid, what))
    return 0


if __name__ == "__main__":
    sys.exit(main())
