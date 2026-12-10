"""
Tests for the master flow (settings.json "showMode": "master", started by start/Master.bat), run from the
show-controller folder:

    python -m unittest discover -s test -p "test_*.py" -v

Five robots (M2..M6 = Phase 1..5) and no steady robot. A robot that is not presenting waits at Steady and its monitor
shows the Nebula and EFFICA logos in turn; no dance signal is ever switched on. For a visitor's phase the only signal
switched on is Cabin call; the phase's deck appears only once the robot's Start video signal says the monitor is down.
"""
import os
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import show_controller as sc  # noqa: E402
from test_show_controller import SheetRobot, wait_for  # noqa: E402

IDS = ["M1", "M2", "M3", "M4", "M5", "M6"]
FIVE = IDS[1:]
DT = 1 / 60.0


def rig(master=None, lower_seconds=2):
    cfg = {
        "showMode": "master",
        "robots": {rid: {"ip": "127.0.0.1", "port": 1, "pretend": True} for rid in IDS},
        "requireScreens": True, "heartbeatTimeoutSeconds": 3, "testVideoSeconds": 12, "normalTiltDeg": 10,
        "brakeDeg": 3.5, "restSeconds": 0.6,
        "pretend": {"dockSeconds": 1, "parkSeconds": 1, "lowerSeconds": lower_seconds, "raiseSeconds": 2,
                    "tiltDegPerSecond": 15, "quickTiltDegPerSecond": 40},
        "visitor": {"danceSeconds": 0, "videoTimeoutSeconds": 120},
        "master": dict({"logoSeconds": 8}, **(master or {})),
    }
    sent, events, holder = [], [], {}

    def send(rid, line):
        sent.append((rid, line))
        holder["p"].command(rid, line)

    b = sc.MasterShow(cfg, send, event=lambda rid, pos: events.append((rid, pos)))
    p = sc.PretendRobots(cfg, b.robot_line)
    holder["p"] = p
    for rid in FIVE:                       # as the robot brain does: M1 is not one of the five, it is not connected
        p.add(rid)
        b.screen_hello(rid)

    def run(seconds, each=None):
        t = 0.0
        while t < seconds:
            p.tick(DT)
            b.tick(DT)
            if each:
                each()
            t += DT

    def until(cond, mx=60, each=None):
        t = 0.0
        while t < mx:
            if cond():
                return True
            p.tick(DT)
            b.tick(DT)
            if each:
                each()
            t += DT
        return cond()

    return b, run, until, sent, events


class MasterFlowTests(unittest.TestCase):
    def test_the_five_robots_wait_at_steady_and_no_dance_is_ever_sent(self):
        b, run, until, sent, _ = rig()
        self.assertTrue(until(lambda: all(b.robot(rid).mode == "hold" for rid in FIVE)))
        run(40)
        self.assertEqual([x for x in sent if x[1].startswith("DANCE")], [], "no dance signal in the master flow")
        self.assertEqual([x for x in sent if x[0] == "M1"], [], "nothing is ever sent to M1")
        self.assertIsNone(b.role(b.robot("M1")))
        self.assertEqual([b.robo(b.robot(rid)) for rid in FIVE], [1, 2, 3, 4, 5], "Robot k = Phase k")

    def test_the_idle_monitors_show_the_two_logos_in_turn_all_together(self):
        b, run, until, _, _ = rig()
        self.assertTrue(until(lambda: all(b.robot(rid).mode == "hold" for rid in FIVE)))
        seen = []

        def look():
            s = b.frame()["screens"]
            companies = {s[rid]["company"] for rid in FIVE}
            self.assertEqual({s[rid]["mode"] for rid in FIVE}, {"LOGO"})
            self.assertEqual(len(companies), 1, "every idle monitor shows the same logo")
            c = companies.pop()
            if not seen or seen[-1] != c:
                seen.append(c)
        run(34, look)
        self.assertGreaterEqual(len(seen), 4, seen)
        self.assertTrue(all(a != z for a, z in zip(seen, seen[1:])), seen)
        self.assertEqual(set(seen), {"nebula", "effica"})
        self.assertEqual(b.frame()["show"], "visitor", "the display pages need no change")

    def test_a_phase_is_cabin_call_only_and_the_deck_shows_only_once_the_monitor_is_down(self):
        b, run, until, sent, events = rig(lower_seconds=3)
        m2 = b.robot("M2")
        self.assertTrue(until(lambda: m2.mode == "hold"))
        del sent[:]
        modes = []

        def look():
            s = b.frame()["screens"]["M2"]
            modes.append((m2.mode, s["mode"]))
            if m2.mode != "video":
                self.assertEqual(s["mode"], "LOGO", "never the deck (not even its first frame) while the monitor moves")
        self.assertEqual(b.present("M2", 90), {"ok": True})
        self.assertTrue(until(lambda: m2.mode == "video", each=look))
        self.assertEqual([x for x in sent if x[0] == "M2"], [("M2", "PARK"), ("M2", "LOWER")],
                         "at Steady, then Cabin call: nothing else")
        self.assertIn(("lower", "LOGO"), modes)
        self.assertIn(("M2", "down"), events)
        s = b.frame()["screens"]["M2"]
        self.assertEqual((s["mode"], s["video"], s.get("app")), ("VIDEO", "play", True))
        # the other four keep their logos and are sent nothing
        self.assertTrue(all(b.frame()["screens"][rid]["mode"] == "LOGO" for rid in FIVE if rid != "M2"))
        self.assertEqual([x for x in sent if x[0] != "M2"], [])
        run(30)
        self.assertEqual(m2.mode, "video", "it stays down until the app says the deck is over")
        self.assertTrue(b.video_done("M2"))
        self.assertEqual(sent[-1], ("M2", "RAISE"))
        self.assertEqual(b.frame()["screens"]["M2"]["mode"], "LOGO", "going back up: the logo again")
        self.assertTrue(until(lambda: m2.mode == "hold"))
        self.assertEqual(b.positions()["M2"], "up")

    def test_five_phases_one_after_the_other_each_on_its_own_robot(self):
        b, run, until, sent, events = rig()
        self.assertTrue(until(lambda: all(b.robot(rid).mode == "hold" for rid in FIVE)))
        del sent[:]
        down = []
        for k, rid in enumerate(FIVE, start=1):
            r = b.robot(rid)
            self.assertTrue(b.present(rid, 30)["ok"])
            if k > 1:
                b.video_done(FIVE[k - 2])          # the phase before is over at the same moment
            self.assertTrue(until(lambda: r.mode == "video"))
            playing = [x for x in FIVE if b.frame()["screens"][x]["mode"] == "VIDEO"]
            self.assertEqual(playing, [rid], "only Phase %d's monitor plays" % k)
            down.append(rid)
            run(5)
        b.video_done(FIVE[-1])
        self.assertTrue(until(lambda: all(b.robot(rid).mode == "hold" for rid in FIVE)))
        b.visitor_done()
        self.assertEqual(b.done_cycles, 1)
        self.assertEqual([x for x in events if x[1] == "down"], [(rid, "down") for rid in FIVE])
        self.assertEqual({line for _, line in sent}, {"PARK", "LOWER", "RAISE"})

    def test_the_dance_option_keeps_the_dances_but_still_no_deck_before_the_monitor_is_down(self):
        b, run, until, sent, _ = rig(master={"idle": "dance"})
        m3 = b.robot("M3")
        self.assertTrue(until(lambda: all(b.robot(rid).mode == "dance" for rid in FIVE)))
        self.assertEqual([x for x in sent if x[0] == "M1"], [])
        self.assertTrue(b.present("M3")["ok"])
        self.assertTrue(until(lambda: m3.mode == "lower"))
        self.assertEqual(b.frame()["screens"]["M3"]["mode"], "LOGO")
        self.assertTrue(until(lambda: m3.mode == "video"))
        self.assertEqual(b.frame()["screens"]["M3"]["mode"], "VIDEO")

    def test_a_robot_that_goes_back_up_by_itself_during_the_deck_is_reported_once(self):
        b, run, until, _, _ = rig()
        m4 = b.robot("M4")
        self.assertTrue(until(lambda: m4.mode == "hold"))
        b.present("M4", 90)
        self.assertTrue(until(lambda: m4.mode == "video"))
        b.robot_line("M4", "STATE DOWN 1")         # the robot reads back: Cabin call on
        run(5)
        self.assertEqual([f for f in b.faults if "by itself" in f["text"]], [])
        b.robot_line("M4", "STATE DOWN 0")         # its own program switched Cabin call off and went back up
        run(5)
        told = [f for f in b.faults if "by itself" in f["text"]]
        self.assertEqual(len(told), 1, "said once")
        self.assertEqual(told[0]["level"], "warning")
        self.assertEqual(m4.mode, "video", "the deck is not cut short; the operator is told")

    def test_settings_are_checked(self):
        self.assertEqual(sc.master_settings({}), sc.MASTER_DEFAULTS)
        self.assertEqual(sc.master_settings({"master": {"idle": "x", "logoSeconds": 1, "startLogo": "y"}}), sc.MASTER_DEFAULTS)
        got = sc.master_settings({"master": {"idle": "dance", "logoSeconds": 5, "startLogo": "effica"}})
        self.assertEqual(got, {"idle": "dance", "logoSeconds": 5.0, "startLogo": "effica"})
        self.assertIn("master", sc.SHOW_MODES)


def master_link(port, **extra):
    lines, logs = [], []
    asio = dict({"outputCount": 16, "pollMs": 20, "ioPollMs": 100, "moveTimeoutSeconds": 2, "cabinTimeoutSeconds": 3,
                 "signals": dict(sc.SIGNAL_DEFAULT, nebulaDance=43, efficaDance=41)}, **extra)
    cfg = {"showMode": "master", "normalTiltDeg": 10, "robots": {"M2": {}}, "asIo": asio}
    io = sc.NS(line=lambda i, l: lines.append(l), gone=lambda i: lines.append("GONE"), log=logs.append)
    return sc.AsRobotLink("M2", {"ip": "127.0.0.1", "port": port}, io, cfg), lines, logs


class MasterSignalTests(unittest.TestCase):
    """a real Kawasaki AS terminal (fake controller + a robot program that follows the signal sheet)"""

    def test_a_phase_switches_nothing_but_cabin_call(self):
        robot = SheetRobot(cabin_s=0.3, video_s=5)
        link, lines, _ = master_link(robot.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            time.sleep(0.2)
            del robot.commands[:]
            link.send("PARK")
            link.send("LOWER")
            self.assertTrue(wait_for(lambda: "READY LOWER" in lines))
            self.assertLess(lines.index("READY PARK"), lines.index("READY LOWER"))
            link.send("RAISE")
            self.assertTrue(wait_for(lambda: "READY RAISE" in lines))
            switched = [c for c in robot.commands if c.startswith("SIGNAL")]
            self.assertEqual(switched, ["SIGNAL 1", "SIGNAL -1"], "Cabin call on, Cabin call off: no other signal")
            self.assertEqual(robot.visits, 1)
        finally:
            link.close()
            robot.close()

    def test_the_deck_waits_for_a_start_video_that_comes_after_the_cabin_call(self):
        robot = SheetRobot(cabin_s=0.6, video_s=5)
        link, lines, logs = master_link(robot.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            robot.sig[robot.n["video"]] = True         # left on from the visit before
            time.sleep(0.2)
            t0 = time.time()
            link.send("LOWER")
            self.assertTrue(wait_for(lambda: "READY LOWER" in lines))
            self.assertGreaterEqual(time.time() - t0, 0.5, "not on the old Start video: only when the robot is down")
            self.assertEqual(robot.at, "cabin")
            self.assertTrue(any("already on" in x for x in logs))
        finally:
            link.close()
            robot.close()

    def test_a_robot_that_never_reports_start_video_never_gets_its_deck(self):
        robot = SheetRobot(cabin_s=0.2, broken=("video",))
        link, lines, logs = master_link(robot.port, cabinTimeoutSeconds=1)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            time.sleep(0.2)
            link.send("LOWER")
            self.assertTrue(wait_for(lambda: "FAULT" in lines, 5))
            self.assertNotIn("READY LOWER", lines, "no Start video: the deck is never started")
            self.assertTrue(wait_for(lambda: robot.sent("cabin", False)), "Cabin call is switched off again")
        finally:
            link.close()
            robot.close()

    def test_steady_must_hold_before_the_cabin_call(self):
        robot = SheetRobot(move_s=0.1)
        link, lines, _ = master_link(robot.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            time.sleep(0.2)
            t0 = time.time()
            link.send("PARK")
            self.assertTrue(wait_for(lambda: "READY PARK" in lines))
            self.assertGreaterEqual(time.time() - t0, 0.3)
        finally:
            link.close()
            robot.close()


if __name__ == "__main__":
    unittest.main()
