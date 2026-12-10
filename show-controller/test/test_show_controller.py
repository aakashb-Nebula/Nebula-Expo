"""
Tests for show_controller.py (run from the show-controller folder):

    python -m unittest discover -s test -p "test_*.py" -v

  * The game brain with pretend robots, in simulated time (hours run in seconds).
  * A Kawasaki AS robot against a fake AS terminal that also plays the robot's AS program as the signal sheet
    describes it (Tilt right / left, Quick speed, Go home, Cabin call in; Throw, Steady, At home, Start video out).
  * The whole script: the control panel's HTTP API, the phone remote, and the WebSocket the screens and the app's
    backend use (with the same websockets client the backend uses, if it is installed).
"""
import asyncio
import json
import math
import os
import random
import re
import shutil
import socket
import socketserver
import sys
import tempfile
import threading
import time
import unittest
import urllib.request
from types import SimpleNamespace as NS

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import show_controller as sc  # noqa: E402

IDS = ["M1", "M2", "M3", "M4", "M5"]
DT = 1 / 120.0


def rig(over=None, pretend_over=None):
    cfg = {
        "robots": {rid: {"ip": "127.0.0.1", "port": 1, "pretend": True} for rid in IDS},
        "requireScreens": True, "startWaitSeconds": 120, "normalTiltDeg": 10, "quickTiltDeg": 17, "brakeDeg": 3.5,
        "rockDeg": 6, "liftCm": 11, "rollGravity": 7.0, "rollFriction": 0.15,
        "restSeconds": 0.6, "throwSecondsPerCabinet": 0.8, "heartbeatTimeoutSeconds": 3, "testVideoSeconds": 12,
        "pretend": {"dockSeconds": 1, "parkSeconds": 1, "lowerSeconds": 2, "raiseSeconds": 2,
                    "tiltDegPerSecond": 15, "quickTiltDegPerSecond": 40},
    }
    cfg.update(over or {})
    cfg["pretend"] = dict(cfg["pretend"], **(pretend_over or {}))
    sent = []
    holder = {}

    def send(rid, line):
        sent.append("%s %s" % (rid, line))
        holder["p"].command(rid, line)

    brain = sc.Brain(cfg, send)
    pretend = sc.PretendRobots(cfg, brain.robot_line)
    holder["p"] = pretend
    for rid in cfg["robots"]:
        pretend.add(rid)
        brain.screen_hello(rid)

    def step():
        pretend.tick(DT)
        brain.tick(DT)

    def run(seconds, each=None):
        t = 0.0
        while t < seconds:
            step()
            if each:
                each(brain)
            t += DT

    def until(cond, mx=60):
        t = 0.0
        while t < mx:
            if cond(brain):
                return True
            step()
            t += DT
        return cond(brain)

    return NS(brain=brain, pretend=pretend, sent=sent, run=run, until=until, R=brain.robot)


def invariants(b):
    """the rules that must hold at every moment"""
    ball = b.ball
    if b.started:
        assert ball.mode in ("held", "flight", "parked", "stowed"), "ball is %s" % ball.mode
    if ball.mode == "stowed":
        assert b.logo_show(), "the ball is put away only during the logo show"
    if ball.mode == "held":
        r = b.robots[ball.at]
        assert r.mode == "game", "ball held on %s, which is %s" % (r.id, r.mode)
    for r in b.robots:
        if r.mode in ("lower", "video"):
            assert not (ball.mode == "held" and ball.at == r.i), "%s presenting with the ball" % r.id


def roll_time(pretend_over):
    """seconds from the passer's TILT to the ball leaving its screen, on the first pass"""
    g = rig({}, pretend_over)
    g.until(lambda b: b.started, 10)
    seen = {"tilt": None, "left": None}
    n0 = len(g.sent)

    def cond(b):
        if seen["tilt"] is None and any(l.startswith("M1 TILT") for l in g.sent[n0:]):
            seen["tilt"] = b.time
        if seen["tilt"] is not None and b.ball.mode == "flight":
            seen["left"] = b.time
        return seen["left"] is not None

    g.until(cond, 30)
    assert seen["tilt"] is not None and seen["left"] is not None
    return seen["left"] - seen["tilt"]


class BrainTests(unittest.TestCase):
    def test_starts_and_passes_along_the_line_and_back(self):
        g = rig()
        self.assertTrue(g.until(lambda b: b.started, 10), "game started")
        self.assertEqual(g.brain.ball.at, 0)
        visited = set()

        def each(b):
            invariants(b)
            if b.ball.mode == "held":
                visited.add(b.ball.at)

        g.run(120, each)
        self.assertEqual(sorted(visited), [0, 1, 2, 3, 4], "the ball reached every screen")
        self.assertGreaterEqual(g.brain.stats["passes"], 8)
        self.assertEqual(g.brain.stats["throws"], 0, "neighbours always roll, never throw")

    def test_normal_pass_dock_then_tilt_then_brake(self):
        g = rig()
        g.until(lambda b: b.started, 10)
        g.until(lambda b: b.ball.mode == "held" and b.ball.at == 1, 30)
        self.assertIn("M1 DOCK RIGHT LIFT", g.sent)
        self.assertIn("M2 DOCK LEFT", g.sent)
        i_dock = g.sent.index("M2 DOCK LEFT")
        i_tilt = next(i for i, l in enumerate(g.sent) if l.startswith("M1 TILT RIGHT 10"))
        self.assertGreater(i_tilt, i_dock, "tilt is sent after docking")
        self.assertIn("M2 BRAKE LEFT", g.sent[i_tilt:], "receiver brakes")

    def test_visitor_at_the_robot_with_the_ball(self):
        g = rig()
        b, R = g.brain, g.R
        g.until(lambda x: x.started, 10)
        g.until(lambda x: x.ball.mode == "held" and x.ball.at == 2 and not x.pass_, 60)
        self.assertEqual(b.present("M3"), {"ok": True})
        self.assertTrue(g.until(lambda x: R("M3").mode == "lower", 10), "M3 comes down")
        self.assertFalse(b.ball.mode == "held" and b.ball.at == 2, "the ball left M3 first")
        self.assertTrue(any(re.match(r"^M3 (TILT \w+ 17|THROW)", l) for l in g.sent), "quick pass")
        self.assertEqual(b.frame()["screens"]["M3"]["mode"], "VIDEO")
        self.assertEqual(b.frame()["screens"]["M3"]["video"], "hold")
        self.assertTrue(g.until(lambda x: R("M3").mode == "video", 5))
        self.assertEqual(b.frame()["screens"]["M3"]["video"], "play")
        self.assertTrue(g.until(lambda x: R("M3").mode == "raise", 15), "video done -> raise")
        self.assertEqual(b.frame()["screens"]["M3"]["mode"], "GAME")
        self.assertTrue(g.until(lambda x: R("M3").mode == "game", 5), "rejoins the game")
        g.run(30, invariants)

    def test_visitor_at_another_robot_leaves_at_once(self):
        g = rig()
        g.until(lambda b: b.started, 10)
        g.until(lambda b: b.ball.mode == "held" and b.ball.at == 0, 5)
        g.brain.present("M5")
        self.assertEqual(g.brain.ball.at, 0)
        g.brain.tick(0.001)
        self.assertEqual(g.R("M5").mode, "lower")

    def test_over_a_gap_the_ball_is_thrown(self):
        g = rig({"testVideoSeconds": 0})
        g.until(lambda b: b.started, 10)
        g.until(lambda b: b.ball.mode == "held" and b.ball.at == 0 and not b.pass_, 10)
        g.brain.present("M3")
        self.assertTrue(g.until(lambda b: b.stats["throws"] > 0, 60), "a throw happened")

    def test_all_presenting_ball_parked_then_back(self):
        g = rig({"testVideoSeconds": 0})
        g.until(lambda b: b.started, 10)
        for rid in IDS:
            g.brain.present(rid)
        self.assertTrue(g.until(lambda b: b.ball.mode == "parked", 30), "ball parked")
        self.assertTrue(g.until(lambda b: all(g.R(i).mode == "video" for i in IDS), 30))
        g.brain.video_done("M4")
        self.assertTrue(g.until(lambda b: b.ball.mode == "held", 10))
        self.assertEqual(g.brain.ball.at, 3, "ball restored on M4")

    def test_silent_robot_leaves_and_comes_back(self):
        g = rig()
        g.until(lambda b: b.started, 10)
        g.until(lambda b: b.ball.mode == "held" and b.ball.at == 1, 30)
        g.pretend.tool("M2", "unplug")
        self.assertTrue(g.until(lambda b: g.R("M2").mode == "out", 5))
        self.assertTrue(g.brain.ball.mode == "held" and g.brain.ball.at != 1, "ball moved off M2")
        # its screen keeps the ball game scene (no placeholder logo); the ball is not on it
        self.assertEqual(g.brain.frame()["screens"]["M2"]["mode"], "GAME")
        self.assertEqual(g.brain.frame()["screens"]["M2"]["balls"], [])
        g.run(20, invariants)
        g.pretend.tool("M2", "plug")
        self.assertTrue(g.until(lambda b: g.R("M2").mode == "game", 10), "M2 back in the game")

    def test_screen_not_connected_keeps_robot_out(self):
        g = rig()
        g.brain.screen_bye("M4")
        g.until(lambda b: b.started, 130)
        self.assertEqual(g.R("M4").mode, "out")
        g.brain.screen_hello("M4")
        self.assertTrue(g.until(lambda b: g.R("M4").mode == "game", 5))

    def test_two_simulated_hours_with_random_visitors(self):
        g = rig()
        seed = [7]

        def rnd():
            seed[0] = (seed[0] * 16807) % 2147483647
            return seed[0] / 2147483647

        def each(b):
            invariants(b)
            if rnd() < (1 / 120) / 9:
                b.present(IDS[int(math.floor(rnd() * 5))])

        g.run(2 * 3600, each)
        self.assertGreater(g.brain.stats["passes"], 300)
        self.assertGreater(g.brain.stats["presents"], 300)
        self.assertEqual(g.brain.stats["rescues"], 0, "never had to rescue the ball")

    def test_ip_settings_validation(self):
        good, errors = sc.validate_robots({rid: {"ip": "192.168.10.%d" % (11 + i), "port": 10000}
                                           for i, rid in enumerate(IDS)}, IDS)
        self.assertEqual(errors, [])
        bad_in = {rid: {"ip": "192.168.10.11", "port": 10000} for rid in IDS}
        bad_in["M1"] = {"ip": "300.1.1.1", "port": 0}
        _, errors = sc.validate_robots(bad_in, IDS)
        self.assertTrue(any(e.startswith("M1:") and "not an IP" in e for e in errors))
        self.assertTrue(any("port" in e for e in errors))
        self.assertTrue(any("same address" in e for e in errors))
        robots, _ = sc.validate_robots({rid: {"ip": "10.0.0.%d" % (i + 1), "port": 23, "protocol": "as"}
                                        for i, rid in enumerate(IDS)}, IDS)
        self.assertEqual(robots["M1"]["protocol"], "as")

    def test_the_ball_follows_the_robot(self):
        slow = roll_time({"tiltDegPerSecond": 4})
        fast = roll_time({"tiltDegPerSecond": 40})
        self.assertGreater(slow, fast + 0.4, "slow %.2f s vs fast %.2f s" % (slow, fast))

    def test_ball_does_not_move_before_the_tilt(self):
        g = rig()
        g.until(lambda b: b.started, 10)
        g.until(lambda b: b.pass_ and b.pass_.type == "roll" and not b.pass_.go, 10)
        x = g.brain.ball.x
        g.until(lambda b: b.pass_ and b.pass_.go, 10)
        self.assertLess(abs(g.brain.ball.x - x), 0.03)
        self.assertTrue(any(l.startswith("M1 TILT") for l in g.sent))

    def test_robot_without_angle_reports_still_passes(self):
        g = rig({}, {"reportAngle": False})
        g.run(60, invariants)
        self.assertGreaterEqual(g.brain.stats["passes"], 4)

    def test_throw_leaves_when_the_swing_is_finished(self):
        g = rig({"testVideoSeconds": 0}, {"throwSeconds": 2.5})
        g.until(lambda b: b.started, 10)
        g.until(lambda b: b.ball.mode == "held" and b.ball.at == 0 and not b.pass_, 10)
        g.brain.present("M2")
        self.assertTrue(g.until(lambda b: any(l.startswith("M1 THROW") for l in g.sent), 30))
        swing_at = g.brain.time
        self.assertTrue(g.until(lambda b: b.ball.mode == "flight", 10))
        self.assertGreaterEqual(g.brain.time - swing_at, 2.4)

    def test_the_ball_bounces_where_it_drops(self):
        g = rig()
        g.until(lambda b: b.started, 10)
        g.until(lambda b: b.ball.mode == "held" and b.ball.at == 1, 30)
        top = [0.0]

        def cond(b):
            top[0] = max(top[0], getattr(b.ball, "y", 0) or 0)
            return (b.time > 0 and b.ball.mode == "held" and b.ball.at == 1 and b.ball.y == 0 and b.ball.vy == 0
                    and top[0] > 0)

        g.until(cond, 3)
        self.assertTrue(0.002 < top[0] < 0.05, "bounce %s" % top[0])

    def test_no_letters_in_the_ball_game(self):
        g = rig()
        g.until(lambda b: b.started, 10)
        seen = set()

        def cond(b):
            f = b.frame()
            self.assertEqual(f["show"], "game")
            seen.update(f["screens"][rid]["word"] for rid in b.ids)
            return b.stats["passes"] >= 8

        self.assertTrue(g.until(cond, 120), "the ball is passed along")
        self.assertEqual(seen, {None}, "no screen shows a logo letter while the ball game plays")

    def test_ball_stays_on_one_robot(self):
        g = rig({"ballStaysOn": "M1", "logoWhenAllUp": True})
        g.until(lambda b: b.started, 10)
        seen = set()

        def cond(b):
            f = b.frame()
            seen.update(rid for rid in b.ids if f["screens"][rid]["balls"])
            self.assertEqual(f["show"], "game")
            return b.time > 40

        g.until(cond, 60)
        self.assertEqual(seen, {"M1"}, "the ball is only ever on M1's screen")
        self.assertEqual(g.brain.stats["passes"], 0)
        self.assertTrue(g.brain.present("M1")["ok"])
        self.assertTrue(g.until(lambda b: b.robot("M1").mode == "video", 30), "Start still brings M1 down")
        self.assertEqual(g.brain.ball.mode, "parked")
        self.assertTrue(g.until(lambda b: b.robot("M1").mode == "game" and b.ball.mode == "held" and b.ball.at == 0, 60),
                        "back up: the ball is on M1 again")

    def test_six_screens_all_up_only_the_logo_show(self):
        six = {rid: {"ip": "127.0.0.1", "port": 1, "pretend": True} for rid in IDS + ["M6"]}
        g = rig({"robots": six, "logoWhenAllUp": True})
        g.until(lambda b: b.started, 10)
        self.assertTrue(g.until(lambda b: b.ball.mode == "stowed", 30), "the ball is put away")
        passes = g.brain.stats["passes"]
        seen = []

        def each(b):
            invariants(b)
            f = b.frame()
            assert f["show"] == "logo"
            for rid in b.ids:
                assert len(f["screens"][rid]["balls"]) == 0, "no ball on any screen"
            w = "".join((f["screens"][rid]["word"] or "-")[0] for rid in b.ids)
            if not seen or seen[-1] != w:
                seen.append(w)

        g.run(60, each)
        self.assertEqual(g.brain.stats["passes"], passes, "no passes during the logo show")
        for w in ["eeeeee", "eeeeen", "eeeenn", "nnnnnn", "ennnnn", "eeeeee"]:
            self.assertIn(w, seen)

    def test_logo_buttons_only_the_chosen_logo(self):
        six = {rid: {"ip": "127.0.0.1", "port": 1, "pretend": True} for rid in IDS + ["M6"]}
        g = rig({"robots": six, "logoWhenAllUp": True})
        g.until(lambda b: b.started, 10)
        self.assertTrue(g.until(lambda b: b.ball.mode == "stowed", 30))
        self.assertFalse(g.brain.set_logo("other"))
        for word in ("nebula", "effica"):
            self.assertTrue(g.brain.set_logo(word))
            self.assertEqual(g.brain.status()["logo"], word)
            g.run(12, lambda b: None)    # the old logo makes way
            seen = []

            def each(b):
                f = b.frame()
                assert f["show"] == "logo"
                w = "".join((f["screens"][rid]["word"] or "-")[0] for rid in b.ids)
                assert set(w) <= {word[0], "-"}, w
                if not seen or seen[-1] != w:
                    seen.append(w)

            g.run(50, each)
            full = word[0] * 6
            self.assertIn(full, seen)
            self.assertIn("------", seen, "rubbed out")
            self.assertGreaterEqual(seen.count(full), 2, "and written again")
        g.brain.set_logo("both")
        self.assertEqual(g.brain.status()["logo"], "both")

    def test_a_robot_silent_while_coming_down_still_gets_its_film(self):
        """the Kawasaki controllers often say nothing for several seconds while they move into the cabin: the robot
        stays on the visitor's move, and its Start video still starts the film; only a long silence drops it"""
        g = rig({"robots": SIX, "steadyRobot": "M1", "logoWhenAllUp": False, "visitorSilentSeconds": 30},
                pretend_over={"lowerSeconds": 8})
        g.brain.auto_video_end = False
        self.assertTrue(g.until(lambda b: b.started, 20))
        self.assertTrue(g.brain.present("M5")["ok"])
        self.assertTrue(g.until(lambda b: b.robot("M5").mode == "lower", 20))
        deliver, mute = g.pretend.deliver, {"on": True}
        # the robot carries on moving but says nothing (its lines are lost), like a busy Kawasaki controller
        g.pretend.deliver = lambda rid, line: None if (rid == "M5" and mute["on"]) else deliver(rid, line)
        g.run(5)                                          # silent longer than heartbeatTimeoutSeconds (3)
        self.assertFalse(g.R("M5").online)
        self.assertEqual(g.R("M5").mode, "lower", "not dropped while coming down")
        mute["on"] = False
        self.assertTrue(g.until(lambda b: b.robot("M5").mode == "video", 30), "its Start video starts the film")
        # a robot that stays silent much longer does leave the visitor's move
        g.pretend.tool("M5", "unplug")
        self.assertTrue(g.until(lambda b: b.robot("M5").mode == "out", 40), "gone for good: out")

    def test_a_logo_button_plays_that_logo_now_even_in_the_ball_game(self):
        """not every monitor is up (a visitor's film plays): a logo button still plays its logo now, once through, then
        the ball game goes on; each button plays its own logo"""
        g = rig({"robots": SIX, "steadyRobot": "M1", "logoWhenAllUp": True, "logoStepSeconds": 0.2,
                 "logoHoldSeconds": 0.5}, )
        g.brain.auto_video_end = False
        self.assertTrue(g.until(lambda b: b.started, 20))
        self.assertTrue(g.brain.present("M6")["ok"])
        self.assertTrue(g.until(lambda b: b.robot("M6").mode == "video" and b.ball.mode in ("held", "flight"), 40))
        for word in ("effica", "nebula", "both"):
            self.assertTrue(g.until(lambda b: b.ball.mode == "held", 20))
            self.assertTrue(g.brain.set_logo(word))
            self.assertTrue(g.until(lambda b: b.ball.mode == "stowed", 15), "%s: the ball is put away" % word)
            seen = set()

            def each(b):
                for s in b.frame()["screens"].values():
                    if s["word"]:
                        seen.add(s["word"])
                return b.ball.mode in ("held", "flight", "parked")
            self.assertTrue(g.until(each, 30), "%s: then the ball game again" % word)
            self.assertEqual(seen, {"effica", "nebula"} if word == "both" else {word})
        self.assertEqual(g.brain.robot("M6").mode, "video")

    def test_six_screens_monitor_down_ball_game_then_logo_again(self):
        six = {rid: {"ip": "127.0.0.1", "port": 1, "pretend": True} for rid in IDS + ["M6"]}
        g = rig({"robots": six, "logoWhenAllUp": True, "testVideoSeconds": 0})
        g.until(lambda b: b.started, 10)
        g.until(lambda b: b.ball.mode == "stowed", 30)
        self.assertTrue(g.brain.present("M3")["ok"])
        self.assertTrue(g.until(lambda b: b.robot("M3").mode == "video", 20), "M3 down")
        passes = g.brain.stats["passes"]

        def each(b):
            invariants(b)
            assert b.ball.mode != "stowed"

        g.run(30, each)
        self.assertGreaterEqual(g.brain.stats["passes"], passes + 3)
        g.brain.video_done("M3")
        self.assertTrue(g.until(lambda b: b.robot("M3").mode == "game", 20), "M3 back up")
        self.assertTrue(g.until(lambda b: b.ball.mode == "stowed", 30), "logo show again")
        self.assertEqual(g.brain.frame()["show"], "logo")


SIX = {rid: {"ip": "127.0.0.1", "port": 1, "pretend": True} for rid in IDS + ["M6"]}


class OrchestrationTests(unittest.TestCase):
    """who gets the ball next: the first robot that is up, however many are down in between"""

    def throws(self, g, seconds):
        seen = set()

        def each(b):
            invariants(b)
            if b.ball.mode == "flight" and b.ball.type == "throw":
                seen.add((b.ball.frm, b.ball.to))
        g.run(seconds, each)
        return seen

    def test_the_ball_is_thrown_over_two_and_over_three_robots(self):
        for down in (["M2", "M3"], ["M2", "M3", "M4"]):
            g = rig({"robots": SIX, "testVideoSeconds": 0})
            g.until(lambda b: b.started, 10)
            for rid in down:
                self.assertTrue(g.brain.present(rid)["ok"])
            self.assertTrue(g.until(lambda b: all(b.robot(rid).mode == "video" for rid in down), 60), down)
            seen = self.throws(g, 60)
            far = len(down) + 1                           # M1 <-> the first robot after the ones that are down
            self.assertIn((0, far), seen, "thrown over %d robots" % len(down))
            self.assertIn((far, 0), seen, "and back")
            for frm, to in seen:
                for rid in down:
                    self.assertNotEqual(g.brain.ids[to], rid, "never thrown to a robot that is down")

    def test_the_steady_robot_never_comes_down_and_follows_the_others(self):
        """Screen 2 (M1, steadyRobot): never called to the cabin; it plays the ball game while a visitor's monitor
        (M2-M6) is down and the effica / nebula text when every monitor is up"""
        g = rig({"robots": SIX, "steadyRobot": "M1", "logoWhenAllUp": True, "logoStepSeconds": 0.2,
                 "logoHoldSeconds": 0.5, "testVideoSeconds": 6})
        self.assertTrue(g.until(lambda b: b.started and b.logo_on(), 20), "all up: the logo show")
        res = g.brain.present("M1")
        self.assertFalse(res["ok"])
        self.assertIn("steady", res["reason"])
        g.run(3)
        self.assertEqual(g.brain.robot("M1").mode, "game")
        self.assertFalse([l for l in g.sent if l.startswith("M1 LOWER")], "M1 is never sent down")
        self.assertTrue(g.brain.present("M6")["ok"])        # Phase 5's robot: the ball game starts, M1 takes part
        self.assertTrue(g.until(lambda b: b.robot("M6").mode == "video", 30))
        self.assertFalse(g.brain.logo_on())
        seen = set()
        g.run(20, lambda b: seen.add(b.ball.at) if b.ball.mode == "held" else None)
        self.assertIn(0, seen, "the ball comes to the steady robot's screen")
        self.assertTrue(g.until(lambda b: b.robot("M6").mode == "game" and b.logo_on(), 60), "all up again: the logo")
        self.assertTrue(g.brain.status()["robots"][0]["steady"])

    def test_letters_only_when_all_six_are_up_by_their_signals(self):
        """effica / nebula only while every monitor is up by its own signals; one robot out, or one whose signals say
        it is down (Cabin call / Go home / At home), keeps the ball game on - and the ball game shows no letters"""
        g = rig({"robots": SIX, "steadyRobot": "M1", "logoWhenAllUp": True, "logoStepSeconds": 0.2,
                 "logoHoldSeconds": 0.5})
        self.assertTrue(g.until(lambda b: b.started and b.logo_on(), 20), "all six up: the letters")
        # M3 says it is down (its Cabin call / Go home is on): not up any more -> the ball game, no letters
        g.brain.robot_line("M3", "STATE DOWN 1")
        self.assertTrue(g.until(lambda b: not b.logo_on() and b.ball.mode in ("held", "flight"), 10))
        g.run(5)
        self.assertFalse(g.brain.logo_show(), "a robot down by signal: no letters")
        frame = g.brain.frame()
        self.assertEqual(frame["show"], "game")
        self.assertTrue(all(s["word"] is None for s in frame["screens"].values()), "no letters in the ball game")
        # its signals say it is back up: the letters again
        g.brain.robot_line("M3", "STATE DOWN 0")
        self.assertTrue(g.until(lambda b: b.logo_on(), 60), "all six up again: the letters")
        # a robot that stops answering is not confirmed up: the letters wait logoGraceSeconds for it, then the ball game
        g.pretend.tool("M5", "unplug")
        self.assertTrue(g.until(lambda b: g.R("M5").mode == "out", 10))
        self.assertTrue(g.brain.logo_on(), "a blip does not stop the letters at once")
        self.assertTrue(g.until(lambda b: not b.logo_on(), 20), "gone longer than the grace: the ball game")
        self.assertFalse(g.brain.logo_show(), "a robot out is not up: no letters")

    def test_the_letters_carry_on_through_a_brief_blip(self):
        """a robot that stops answering for a moment (or reports a fault) and comes back does not stop the logo show;
        a visitor's Start (a monitor really going down) stops it at once"""
        g = rig({"robots": SIX, "steadyRobot": "M1", "logoWhenAllUp": True, "logoStepSeconds": 0.2,
                 "logoHoldSeconds": 0.5, "testVideoSeconds": 0})
        self.assertTrue(g.until(lambda b: b.started and b.ball.mode == "stowed", 30), "all six up: the letters")
        g.pretend.tool("M4", "unplug")
        self.assertTrue(g.until(lambda b: g.R("M4").mode == "out", 10))
        g.pretend.tool("M4", "plug")

        def back(b):
            assert b.ball.mode == "stowed", "the letters stop for a robot that is only briefly gone"
            return g.R("M4").mode == "game"
        self.assertTrue(g.until(back, 15), "M4 back in the game")
        self.assertIsNone(g.R("M4").logoLost)
        self.assertTrue(g.brain.present("M3")["ok"])
        self.assertTrue(g.until(lambda b: b.ball.mode in ("held", "flight"), 5), "a monitor going down: the ball game")

    def test_a_pass_drives_the_robots_and_waits_for_their_signals(self):
        """the ball game sends the moves (inputs 11/12 + 15/16 on the sheet) and the ball only moves on when the robots
        answer READY (outputs 31/32, 35/36, 33)"""
        g = rig({"robots": SIX, "steadyRobot": "M1", "logoWhenAllUp": False})
        self.assertTrue(g.until(lambda b: b.started, 20))
        self.assertTrue(g.until(lambda b: b.pass_ is not None, 20), "a pass is planned")
        p = g.brain.pass_
        catcher, thrower = g.brain.robots[p.to], g.brain.robots[p.frm]
        self.assertTrue(any(l.startswith(catcher.id + " ") for l in g.sent), "the catcher is told to get ready first")
        self.assertFalse(p.go or p.thrown, "the thrower waits for the catcher's READY")
        self.assertTrue(g.until(lambda b: b.ball.mode == "flight", 20), "the ball leaves once both robots are READY")
        self.assertTrue(any(l.startswith(thrower.id + " TILT") or l.startswith(thrower.id + " THROW")
                            for l in g.sent), "the thrower was told to tilt / throw")

    def test_a_robot_that_says_it_is_in_the_tunnel_is_not_passed_to(self):
        g = rig({"robots": SIX})
        g.until(lambda b: b.started, 10)
        g.brain.present("M5")                             # one visitor: the ball game runs, not the logo show
        g.brain.auto_video_end = False
        g.brain.robot_line("M3", "STATE DOWN 1")          # lowered by hand: the brain did not send it down
        self.assertTrue(g.until(lambda b: b.robot("M3").mode == "out", 5))
        sent = len(g.sent)

        def each(b):
            invariants(b)
            assert not (b.ball.mode == "held" and b.ball.at == 2), "ball on M3"
            assert not (b.ball.mode == "flight" and b.ball.to == 2), "ball sent to M3"
        passes = g.brain.stats["passes"] + g.brain.stats["throws"]
        g.run(40, each)
        self.assertGreater(g.brain.stats["passes"] + g.brain.stats["throws"], passes + 3, "the game goes on round it")
        self.assertFalse([l for l in g.sent[sent:] if l.startswith("M3 ")], "nothing is sent to it meanwhile")
        g.brain.robot_line("M3", "STATE DOWN 0")
        self.assertTrue(g.until(lambda b: b.robot("M3").mode == "game", 10), "back when it says it is up")

    def test_the_target_goes_down_just_before_the_ball_leaves(self):
        g = rig({"robots": SIX})
        g.until(lambda b: b.started, 10)
        g.brain.present("M6")
        g.brain.auto_video_end = False
        self.assertTrue(g.until(lambda b: b.pass_ is not None and b.pass_.to == 1, 30), "a pass to M2 is prepared")
        g.brain.robot_line("M2", "STATE DOWN 1")
        self.assertTrue(g.until(lambda b: b.robot("M2").mode == "out", 5))

        def each(b):
            invariants(b)
            assert not (b.ball.mode == "held" and b.ball.at == 1), "ball on M2"
            assert not (b.ball.mode == "flight" and b.ball.to == 1), "ball sent to M2"
        g.run(30, each)
        self.assertIn(g.brain.ball.mode, ("held", "flight"), "the ball was not lost")
        self.assertGreater(g.brain.stats["throws"], 0, "it is thrown over M2 instead")

    def test_up_signal_off_while_waiting_takes_the_robot_out(self):
        g = rig({"robots": SIX})
        g.until(lambda b: b.started, 10)
        g.brain.robot_line("M4", "STATE UP 1")
        g.run(3)
        self.assertEqual(g.R("M4").mode, "game")
        g.brain.robot_line("M4", "STATE UP 0")
        self.assertTrue(g.until(lambda b: b.robot("M4").mode == "out", 20))
        g.brain.robot_line("M4", "STATE UP ?")            # not known (signal not mapped): the brain's own view counts
        self.assertTrue(g.until(lambda b: b.robot("M4").mode == "game", 10))

    def test_a_robot_without_its_io_map_stays_out(self):
        g = rig({"robots": SIX})
        g.brain.blocked = {"M2": "IO map: 3 moves not filled in"}
        g.until(lambda b: b.started, 10)
        g.run(20)
        self.assertEqual(g.R("M2").mode, "out")
        self.assertFalse([l for l in g.sent if l.startswith("M2 ")], "no move is sent to it")
        g.brain.blocked = {}
        self.assertTrue(g.until(lambda b: b.robot("M2").mode == "game", 10))

    def test_a_robot_with_only_its_coming_down_signal_comes_down_on_start(self):
        g = rig({"robots": SIX, "testVideoSeconds": 0})
        g.brain.blocked = {rid: "IO map: 19 moves not filled in" for rid in g.brain.ids}
        g.brain.lower_only = set(g.brain.ids)
        g.run(5)
        self.assertTrue(all(r.mode == "standby" for r in g.brain.robots))
        self.assertEqual(g.sent, [], "no ball game: nothing is sent")
        self.assertEqual(g.brain.positions()["M3"], "up", "the app sees the monitor as up: Start is offered")
        f = g.brain.frame()
        self.assertEqual(f["show"], "logo")
        self.assertEqual(f["screens"]["M1"]["mode"], "GAME")
        g.run(30)
        self.assertEqual(set(g.brain.words.values()) - {None}, {"effica", "nebula"} & set(g.brain.words.values()),
                         "the logo animation plays meanwhile")
        self.assertTrue(g.brain.words, "letters are written")
        # Start for phase 3
        self.assertTrue(g.brain.present("M3")["ok"])
        self.assertEqual(g.sent, ["M3 LOWER"], "it comes down at once, with no Park and no ball")
        self.assertTrue(g.until(lambda b: b.robot("M3").mode == "video", 10))
        self.assertEqual(g.brain.frame()["screens"]["M3"], dict(g.brain.frame()["screens"]["M3"], mode="VIDEO", video="play"))
        self.assertFalse(g.brain.present("M3")["ok"], "already down")
        self.assertTrue(g.brain.present("M5")["ok"], "another phase can start meanwhile")
        g.brain.video_done("M3")
        self.assertTrue(g.until(lambda b: b.robot("M3").mode == "standby", 10), "up again, ready for the next visitor")
        self.assertEqual([l for l in g.sent if l.startswith("M3")], ["M3 LOWER", "M3 RAISE"])
        # once its IO map is complete it joins the ball game the normal way
        g.brain.video_done("M5")
        g.until(lambda b: b.robot("M5").mode == "standby", 10)
        g.brain.blocked, g.brain.lower_only = {}, set()
        self.assertTrue(g.until(lambda b: b.started and all(r.mode == "game" for r in b.robots), 30))

    def test_stop_all_and_start_again(self):
        g = rig({"robots": SIX})
        g.until(lambda b: b.started, 10)
        g.brain.present("M3")
        g.run(5)
        g.brain.stopped = True
        sent = len(g.sent)
        g.run(10)
        self.assertEqual(len(g.sent), sent, "nothing is sent while stopped")
        self.assertFalse(g.brain.present("M2")["ok"])
        g.brain.reset()
        g.brain.stopped = False
        self.assertTrue(g.until(lambda b: b.started and all(r.mode == "game" for r in b.robots), 30))
        self.assertTrue(all(l.split()[1] == "PARK" for l in g.sent[sent:sent + 6]), "every robot goes to Park first")

    def test_signal_numbers_for_all_robots_and_for_one(self):
        cfg = {"robots": {"M1": {}, "M2": {"io": {"signals": {"tiltRight": 77, "steady": 1500}}}, "M3": {}},
               "asIo": {"signals": dict(sc.SIGNAL_DEFAULT, atHome=None)}}
        self.assertEqual(sc.io_map(cfg, "M1")["tiltRight"], 11)
        self.assertEqual(sc.io_map(cfg, "M2")["tiltRight"], 77, "its own number")
        self.assertEqual(sc.io_map(cfg, "M2")["tiltLeft"], 12, "the common number")
        self.assertEqual(sc.io_map(cfg, "M2")["steady"], 1500)
        self.assertEqual(sc.map_missing(cfg, "M1"), ["atHome"])
        self.assertEqual(sc.SIGNAL_DEFAULT, {"cabin": 1, "tiltRight": 11, "tiltLeft": 12, "lightRight": 15,
                                             "lightLeft": 16, "quick": 13, "home": 14, "throwRight": 31,
                                             "throwLeft": 32, "steady": 33, "atHome": 34, "atLightRight": 35,
                                             "atLightLeft": 36, "video": 6,
                                             # the five-robot sequence: not on the signal sheet yet (no number)
                                             "nebulaDance": None, "efficaDance": None, "dancing": None, "estop": None,
                                             "cycleStart": None},
                         "the numbers of the signal sheet")
        old = {"robots": {"M1": {}}, "asIo": {"signals": dict(sc.SIGNAL_DEFAULT, **{k: None for k in sc.OPTIONAL_KEYS})}}
        self.assertEqual(sc.map_missing(old, "M1"), [], "a map from before the light tilt still plays the game")

    def test_settings_start_with_the_sheet_numbers(self):
        d = tempfile.mkdtemp()
        try:
            path = os.path.join(d, "s.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"robots": {"M1": "192.168.10.11"},
                           "asIo": {"moves": {"LOWER": {"start": 1, "done": None}}, "states": {"down": None}}}, f)
            cfg = sc.load_settings(path)
            self.assertEqual(cfg["asIo"]["signals"], sc.SIGNAL_DEFAULT)
            self.assertNotIn("moves", cfg["asIo"], "the old move map is gone")
            self.assertNotIn("states", cfg["asIo"])
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"robots": {"M1": "192.168.10.11"}, "asIo": {"signals": {"cabin": 5, "video": None}}}, f)
            cfg = sc.load_settings(path)
            self.assertEqual(cfg["asIo"]["signals"]["cabin"], 5, "numbers changed on the panel are kept")
            self.assertIsNone(cfg["asIo"]["signals"]["video"])
            self.assertIsNone(cfg["asIo"]["signals"]["steady"])
        finally:
            shutil.rmtree(d, ignore_errors=True)

    def test_signal_map_is_checked(self):
        cfg = {"robots": {"M1": {}, "M2": {}}}
        common, robots, cabin, errors = sc.validate_map({
            "common": dict(sc.SIGNAL_DEFAULT, steady="1033", atHome=""),
            "robots": {"M2": {"tiltRight": 2050}},
            "cabinSeconds": {"M1": 33, "M2": "25"}}, cfg)
        self.assertEqual(errors, [])
        self.assertEqual(common["steady"], 1033)
        self.assertIsNone(common["atHome"])
        self.assertEqual(robots, {"M1": {}, "M2": {"tiltRight": 2050}})
        self.assertEqual(cabin, {"M1": 33, "M2": 25})
        for key, bad in (("tiltRight", 1011), ("cabin", 961), ("steady", 3000), ("video", "x"), ("home", 0)):
            errors = sc.validate_map({"common": dict(sc.SIGNAL_DEFAULT, **{key: bad})}, cfg)[3]
            self.assertEqual(len(errors), 1, (key, bad, errors))
        errors = sc.validate_map({"common": dict(sc.SIGNAL_DEFAULT, tiltLeft=11)}, cfg)[3]
        self.assertTrue(errors and "both have number 11" in errors[0], "one number for two signals is refused")
        errors = sc.validate_map({"common": sc.SIGNAL_DEFAULT, "cabinSeconds": {"M1": 0}}, cfg)[3]
        self.assertEqual(len(errors), 1)

    def test_time_in_the_cabin(self):
        cfg = {"robots": {"M1": {}, "M6": {"cabinSeconds": 25}}, "asIo": {"cabinSeconds": 33}}
        self.assertEqual(sc.cabin_seconds(cfg, "M1"), 33)
        self.assertEqual(sc.cabin_seconds(cfg, "M6"), 25)
        # a Kawasaki robot goes up when its time in the cabin is over; the app telling "film finished" does not end it
        robots = {rid: {"ip": "127.0.0.1", "port": 23, "pretend": False, "protocol": "as"} for rid in SIX}
        robots["M6"]["cabinSeconds"] = 5
        g = rig({"robots": robots, "asIo": {"cabinSeconds": 9}, "testVideoSeconds": 0})
        g.brain.auto_video_end = False
        g.until(lambda b: b.started, 10)
        for rid, stay in (("M6", 5), ("M2", 9)):
            g.brain.present(rid)
            self.assertTrue(g.until(lambda b: b.robot(rid).mode == "video", 60))
            t0 = g.brain.time
            self.assertFalse(g.brain.video_done(rid), "the film's end does not take the robot up early")
            self.assertEqual(g.R(rid).mode, "video")
            self.assertTrue(g.until(lambda b: b.robot(rid).mode == "raise", 30))
            self.assertAlmostEqual(g.brain.time - t0, stay, delta=0.1)
            self.assertTrue(g.until(lambda b: b.robot(rid).mode == "game", 10))

    def test_the_app_hears_when_a_robot_joins_the_game(self):
        """a robot that connects after the app did: the app must learn it is up, or Start stays greyed out"""
        g = rig({"robots": SIX})
        events = []
        g.brain.event_out = lambda rid, pos: events.append((rid, pos))
        g.until(lambda b: b.started and all(r.mode == "game" for r in b.robots), 20)
        self.assertEqual({rid for rid, pos in events if pos == "up"}, set(SIX))
        g.pretend.tool("M2", "unplug")
        self.assertTrue(g.until(lambda b: b.robot("M2").mode == "out", 20))
        self.assertEqual(events[-1], ("M2", "out"))
        g.pretend.tool("M2", "plug")
        self.assertTrue(g.until(lambda b: b.robot("M2").mode == "game", 20))
        self.assertEqual(events[-1], ("M2", "up"))

    def test_a_fast_throw_is_told_to_the_robot(self):
        g = rig({"robots": SIX})
        g.until(lambda b: b.started, 10)
        g.until(lambda b: b.ball.mode == "held" and b.ball.at == 2 and not b.pass_, 60)
        g.brain.present("M3")
        self.assertTrue(g.until(lambda b: b.robot("M3").mode == "lower", 10))
        self.assertIn("M3 THROW RIGHT QUICK", g.sent)
        self.assertFalse(any(l.endswith("QUICK") and not l.startswith("M3") for l in g.sent), "only the robot in a hurry")


# ----------------------------------------------------------------------------------------------- fake AS terminal
class FakeController:
    """the Kawasaki AS terminal (login, SIGNAL, TYPE SIG, TYPE BITS) and the robot's AS program (start -> done)"""

    def __init__(self, moves=None, login=True, move_s=0.06, auto_done=True, banner_delay=0.0):     # moves: old program
        self.sig = {}
        self.commands = []
        self.conns = []
        self.done_of = {m["start"]: m["done"] for m in (moves or {}).values()}
        self.login = login
        self.banner_delay = banner_delay           # seconds before the login prompt (robot M1 takes about one)
        self.move_s = move_s
        self.auto_done = auto_done
        fake = self

        class Handler(socketserver.BaseRequestHandler):
            def handle(self):
                s = self.request
                fake.conns.append(s)
                time.sleep(fake.banner_delay)
                s.sendall(bytes([0xFF, 0xFB, 0x01]))    # telnet negotiation, to be skipped
                s.sendall(b"login: " if fake.login else b">")
                logged = not fake.login
                buf = b""
                while True:
                    try:
                        d = s.recv(4096)
                    except OSError:
                        return
                    if not d:
                        return
                    buf += d
                    while b"\r\n" in buf:
                        line, buf = buf.split(b"\r\n", 1)
                        line = line.decode("latin1")
                        if not logged:
                            logged = line == "as"
                            s.sendall(b"\r\n>")
                            continue
                        fake.commands.append(line)
                        s.sendall(("%s\r\n%s>" % (line, fake.answer(line))).encode("latin1"))

        socketserver.ThreadingTCPServer.allow_reuse_address = True
        self.server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def answer(self, line):
        m = re.match(r"^SIGNAL (-?\d+)$", line)
        if m:
            v = int(m.group(1))
            n = abs(v)
            if 1001 <= n <= 1960:
                return "(E1078) cannot set input\r\n"
            self.sig[n] = v > 0
            done = self.done_of.get(n)
            if done and self.auto_done:
                if v > 0:
                    threading.Timer(self.move_s, lambda: self.sig.__setitem__(done, True)).start()
                else:
                    self.sig[done] = False
            return ""
        m = re.match(r"^TYPE SIG\((\d+)\)$", line)
        if m:
            return "%d\r\n" % (-1 if self.sig.get(int(m.group(1))) else 0)
        m = re.match(r"^TYPE BITS\((\d+),(\d+)\)$", line)
        if m:
            lo, cnt = int(m.group(1)), int(m.group(2))
            v = sum(1 << i for i in range(cnt) if self.sig.get(lo + i))
            return " %d\r\n" % v
        return ""

    def close(self):
        self.server.shutdown()
        self.server.server_close()
        for s in self.conns:                     # the cable is pulled: open sessions drop too
            try:
                s.shutdown(socket.SHUT_RDWR)
                s.close()
            except OSError:
                pass


class SheetRobot(FakeController):
    """
    The AS terminal plus a robot program that does what the signal sheet says:
      Tilt right / left on  -> goes to that tilt point, then Throw right / left on; off again when the tilt goes off
      Light tilt right / left on -> goes to that small tilt, then Light tilted right / left on
      Go home on            -> goes home, then At home on
      none of them on       -> goes to steady, then Steady on
      Cabin call on         -> goes into the cabin, Start video on for a while; stays `stay_s` (None: until Cabin call
                               is switched off), goes back to steady and switches Cabin call off itself
    `broken`: signals the robot never switches on.
    """

    def __init__(self, move_s=0.08, cabin_s=0.25, video_s=0.4, stay_s=None, broken=(), numbers=None, login=True,
                 banner_delay=0.0):
        super().__init__(login=login, banner_delay=banner_delay)
        self.n = dict(sc.SIGNAL_DEFAULT, **(numbers or {}))
        self.move_s, self.cabin_s, self.video_s, self.stay_s, self.broken = move_s, cabin_s, video_s, stay_s, set(broken)
        self.at = self.to = "steady"
        self.arrive = self.since = 0.0
        self.moving = self.leaving = False
        self.together = []                       # moments when more than one of Tilt right / Tilt left / Go home was on
        self.visits = 0
        self.put("steady", True)
        self.alive = True
        threading.Thread(target=self.program, daemon=True).start()

    def get(self, key):
        return bool(self.sig.get(self.n[key]))

    def put(self, key, on):
        self.sig[self.n[key]] = bool(on) and key not in self.broken

    def answer(self, line):
        out = super().answer(line)
        on = [k for k in sc.ONE_AT_A_TIME if self.get(k)]
        if len(on) > 1:
            self.together.append(on)
        return out

    def program(self):
        while self.alive:
            time.sleep(0.005)
            now = time.time()
            if self.at == "cabin" and not self.moving:
                if now - self.since > self.video_s:
                    self.put("video", False)
                if not self.get("cabin") or (self.stay_s is not None and now - self.since > self.stay_s):
                    self.leaving = True
            want = ("steady" if self.leaving else "cabin" if self.get("cabin") else "home" if self.get("home")
                    else "right" if self.get("tiltRight") else "left" if self.get("tiltLeft")
                    else "lightRight" if self.get("lightRight") else "lightLeft" if self.get("lightLeft") else "steady")
            if want != self.to:
                self.arrive = now + (self.cabin_s if "cabin" in (want, self.at) else self.move_s)
                self.to, self.moving = want, True
                for k in ("throwRight", "throwLeft", "steady", "atHome", "atLightRight", "atLightLeft", "video"):
                    self.put(k, False)
            if self.moving and now >= self.arrive:
                self.moving, self.at, self.since = False, self.to, now
                if self.at == "cabin":
                    self.visits += 1
                    self.put("video", True)
                else:
                    self.put({"right": "throwRight", "left": "throwLeft", "home": "atHome", "steady": "steady",
                              "lightRight": "atLightRight", "lightLeft": "atLightLeft"}[self.at], True)
                if self.leaving:
                    self.leaving = False
                    self.put("cabin", False)       # the robot switches Cabin call off after returning to steady

    def sent(self, key, on=True):
        return ("SIGNAL %d" if on else "SIGNAL -%d") % self.n[key] in self.commands

    def close(self):
        self.alive = False
        super().close()


def wait_for(cond, seconds=6.0):
    end = time.time() + seconds
    while time.time() < end:
        if cond():
            return True
        time.sleep(0.01)
    return cond()


def link_to(port, signals=None, **extra):
    lines, logs = [], []
    asio = dict({"outputCount": 16, "pollMs": 20, "ioPollMs": 100, "moveTimeoutSeconds": 2, "cabinTimeoutSeconds": 3,
                 "signals": dict(sc.SIGNAL_DEFAULT, **(signals or {}))}, **extra)
    cfg = {"normalTiltDeg": 10, "robots": {"M1": {}}, "asIo": asio}
    io = NS(line=lambda i, l: lines.append(l), gone=lambda i: lines.append("GONE"), log=logs.append)
    link = sc.AsRobotLink("M1", {"ip": "127.0.0.1", "port": port}, io, cfg)
    return link, lines, logs


class KawasakiTests(unittest.TestCase):
    def test_the_kawasaki_code_is_the_same_as_in_kawasaki_io_app(self):
        here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        original = os.path.join(os.path.dirname(here), "kawasaki_io_app.py")
        if not os.path.exists(original):
            self.skipTest("kawasaki_io_app.py not found")
        with open(original, encoding="utf-8") as f:
            orig = f.read()
        with open(os.path.join(here, "show_controller.py"), encoding="utf-8") as f:
            mine = f.read()
        for name in ("class KawasakiAS", "class IoController", "def build_page", "class _Handler", "class IoWebServer",
                     "def local_ips", "def _strip_telnet", "def _parse_last_int", "def signal_kind"):
            a = re.search(r"^%s.*?(?=^\S)" % re.escape(name), orig, re.S | re.M).group(0).rstrip()
            b = re.search(r"^%s.*?(?=^\S)" % re.escape(name), mine, re.S | re.M).group(0).rstrip()
            self.assertEqual(a, b, name)

    def test_move_parts(self):
        cfg = {"normalTiltDeg": 10}
        self.assertEqual(sc.move_parts("TILT RIGHT 10", cfg), ("TILT", "RIGHT", False))
        self.assertEqual(sc.move_parts("TILT LEFT 17", cfg), ("TILT", "LEFT", True))
        self.assertEqual(sc.move_parts("TILT RIGHT 6", cfg), ("TILT", "RIGHT", False))
        self.assertEqual(sc.move_parts("THROW LEFT QUICK", cfg), ("THROW", "LEFT", True))
        self.assertEqual(sc.move_parts("dock left lift", cfg), ("DOCK", "LEFT", False))
        self.assertEqual(sc.move_parts("park", cfg), ("PARK", "", False))

    def ready(self, lines):
        return [l for l in lines if l.startswith("READY")]

    def test_tilt_holds_until_the_next_move_and_park_waits_for_steady(self):
        f = SheetRobot()
        link, lines, _ = link_to(f.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            self.assertLess(lines.index("STATE DOWN 0"), lines.index("HELLO"), "where the robot is, before HELLO")
            for key in ("tiltRight", "tiltLeft", "quick", "home"):
                self.assertTrue(f.sent(key, False), "%s is switched off when connecting" % key)
            self.assertTrue(f.sent("cabin", False), "Cabin call too: nothing left on from a killed robot brain")
            link.send("DOCK RIGHT LIFT")
            link.send("TILT RIGHT 10")
            self.assertTrue(wait_for(lambda: self.ready(lines) == ["READY DOCK", "READY TILT"]), lines)
            self.assertTrue(f.get("throwRight"), "READY only once the robot says Throw right")
            time.sleep(0.3)
            self.assertTrue(f.get("tiltRight"), "the tilt stays on while the ball rolls")
            self.assertFalse(f.get("quick"))
            link.send("PARK")
            self.assertTrue(wait_for(lambda: self.ready(lines)[-1] == "READY PARK"), lines)
            self.assertFalse(f.get("tiltRight"))
            self.assertTrue(f.get("steady"), "READY PARK only once the robot is at steady")
            link.send("WINDUP LEFT")
            link.send("CATCH LEFT")
            link.send("BRAKE LEFT")
            self.assertTrue(wait_for(lambda: self.ready(lines)[-3:] == ["READY WINDUP", "READY CATCH", "READY BRAKE"]))
            on = [c for c in f.commands if re.match(r"^SIGNAL \d+$", c)]
            self.assertEqual(on, ["SIGNAL 11", "SIGNAL 16"], "Tilt right to throw, Light tilt left to catch, nothing else")
            self.assertTrue(wait_for(lambda: "ALIVE" in lines, 3))
            self.assertNotIn("FAULT", lines)
        finally:
            link.close()
            f.close()

    def test_the_signal_panel_sees_every_signal_sent_and_received(self):
        """the journal behind the signal panel: Tilt right (11) ON goes to the robot, Throw right (31) ON comes back"""
        f = SheetRobot()
        link, lines, _ = link_to(f.port)
        seen = []
        link.io.signal = lambda rid, way, n, on, key, why: seen.append((way, n, on, key))
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("TILT RIGHT 10")
            self.assertTrue(wait_for(lambda: "READY TILT" in lines), lines)
            self.assertIn(("out", 11, True, "tiltRight"), seen, "Tilt right switched on, sent to the robot")
            self.assertTrue(wait_for(lambda: ("in", 31, True, "throwRight") in seen), seen)
            link.send("PARK")
            self.assertTrue(wait_for(lambda: "READY PARK" in lines), lines)
            self.assertIn(("out", 11, False, "tiltRight"), seen)
            self.assertTrue(wait_for(lambda: ("in", 31, False, "throwRight") in seen), "Throw right goes off again")
        finally:
            link.close()
            f.close()

    def test_signal_journal_numbers_and_since(self):
        j = sc.SignalJournal(size=3)
        for i in range(5):
            j.add("M2", "move", "out", "PARK %d" % i)
        seq, ev = j.since(0)
        self.assertEqual(seq, 5)
        self.assertEqual([e["text"] for e in ev], ["PARK 2", "PARK 3", "PARK 4"], "only the newest are kept")
        self.assertEqual(j.since(4)[1][0]["text"], "PARK 4")
        self.assertEqual(j.since(5)[1], [])

    def test_fast_pass_then_the_other_side_never_two_at_once(self):
        f = SheetRobot()
        link, lines, _ = link_to(f.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("THROW RIGHT QUICK")
            self.assertTrue(wait_for(lambda: self.ready(lines) == ["READY THROW"]), lines)
            self.assertTrue(f.get("quick") and f.get("tiltRight"))
            link.send("TILT LEFT 6")                       # rocking the ball alone: straight over to the other side
            self.assertTrue(wait_for(lambda: self.ready(lines) == ["READY THROW", "READY TILT"]), lines)
            self.assertTrue(f.get("tiltLeft") and f.get("throwLeft"))
            self.assertFalse(f.get("tiltRight") or f.get("quick"))
            link.send("TILT LEFT 17")                      # a visitor is waiting: the same tilt, now fast
            self.assertTrue(wait_for(lambda: len(self.ready(lines)) == 3), lines)
            self.assertTrue(f.get("quick") and f.get("tiltLeft"))
            link.send("PARK")
            self.assertTrue(wait_for(lambda: len(self.ready(lines)) == 4), lines)
            self.assertFalse(f.get("quick") or f.get("tiltLeft"))
            self.assertEqual(f.together, [], "Tilt right, Tilt left and Go home are never on together")
        finally:
            link.close()
            f.close()

    def test_cabin_call_video_signal_and_back(self):
        f = SheetRobot(cabin_s=0.4)
        link, lines, _ = link_to(f.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("TILT RIGHT 10")
            link.send("PARK")
            link.send("LOWER")
            self.assertTrue(wait_for(lambda: f.get("cabin"), 3))
            self.assertFalse(f.get("tiltRight"))
            self.assertNotIn("READY LOWER", lines, "not down before the robot says Start video")
            self.assertTrue(wait_for(lambda: "READY LOWER" in lines, 3))
            self.assertEqual(f.visits, 1)
            self.assertIn("STATE DOWN 1", lines)
            time.sleep(0.6)
            self.assertTrue(f.get("cabin"), "Cabin call stays on while the visitor watches")
            link.send("RAISE")
            self.assertTrue(wait_for(lambda: "READY RAISE" in lines, 3))
            self.assertTrue(f.get("steady") and not f.get("cabin"))
            self.assertEqual(lines[-2:], ["STATE DOWN 0", "READY RAISE"], lines[-4:])
            self.assertNotIn("FAULT", lines)
        finally:
            link.close()
            f.close()

    def test_the_robot_ends_its_cabin_visit_itself(self):
        f = SheetRobot(stay_s=0.5)
        link, lines, _ = link_to(f.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("LOWER")
            self.assertTrue(wait_for(lambda: "READY LOWER" in lines, 3))
            self.assertTrue(wait_for(lambda: f.at == "steady" and not f.get("cabin"), 3), "the robot went back by itself")
            link.send("RAISE")
            self.assertTrue(wait_for(lambda: "READY RAISE" in lines, 3))
            self.assertEqual(f.visits, 1, "switching Cabin call off again does not send it anywhere")
        finally:
            link.close()
            f.close()

    def test_the_receiving_robot_gets_a_light_tilt(self):
        f = SheetRobot()
        link, lines, logs = link_to(f.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("DOCK LEFT")                                   # the ball comes from the left
            self.assertTrue(wait_for(lambda: "READY DOCK" in lines), logs[-3:])
            self.assertTrue(f.get("lightLeft") and f.get("atLightLeft") and f.at == "lightLeft")
            self.assertFalse(f.sent("tiltLeft") or f.sent("tiltRight") or f.sent("lightRight"))
            link.send("BRAKE LEFT")
            self.assertTrue(wait_for(lambda: "READY BRAKE" in lines))
            link.send("PARK")
            self.assertTrue(wait_for(lambda: "READY PARK" in lines))
            self.assertTrue(f.at == "steady" and not f.get("lightLeft"))
            link.send("CATCH RIGHT")
            self.assertTrue(wait_for(lambda: "READY CATCH" in lines))
            self.assertTrue(f.at == "lightRight")
            link.send("TILT RIGHT 10")                               # now it throws: full tilt, light tilt off
            self.assertTrue(wait_for(lambda: "READY TILT" in lines))
            self.assertTrue(f.at == "right" and not f.get("lightRight"))
            link.send("DOCK RIGHT LIFT")                             # the throwing robot's own dock: no light tilt
            self.assertTrue(wait_for(lambda: lines.count("READY DOCK") == 2))
            self.assertEqual(f.at, "steady")
            self.assertEqual(f.together, [], "never two of the tilts / Go home on together")
            self.assertNotIn("FAULT", lines)
        finally:
            link.close()
            f.close()

    def test_without_light_tilt_numbers_it_catches_at_steady_as_before(self):
        f = SheetRobot()
        link, lines, logs = link_to(f.port, {k: None for k in sc.OPTIONAL_KEYS})
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            for move in ("DOCK LEFT", "CATCH RIGHT", "BRAKE LEFT"):
                link.send(move)
            self.assertTrue(wait_for(lambda: "READY BRAKE" in lines), logs[-3:])
            self.assertEqual(f.at, "steady")
            self.assertFalse(f.sent("lightLeft") or f.sent("lightRight"), "the light tilt is never switched")
            self.assertNotIn("FAULT", lines)
        finally:
            link.close()
            f.close()

    def test_a_signal_without_a_number_is_a_fault(self):
        f = SheetRobot()
        link, lines, logs = link_to(f.port, {"throwLeft": None})
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("TILT RIGHT 10")
            self.assertTrue(wait_for(lambda: "READY TILT" in lines))
            link.send("TILT LEFT 10")
            self.assertTrue(wait_for(lambda: "FAULT" in lines))
            self.assertTrue(any("no number for Throw left" in m for m in logs), logs[-3:])
            self.assertFalse(f.sent("tiltLeft"), "nothing was switched on")
        finally:
            link.close()
            f.close()

    def test_a_slow_login_prompt_is_waited_for(self):
        f = SheetRobot(banner_delay=1.2)               # robot M1 prints "login:" only after about a second
        link, lines, logs = link_to(f.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines, 8))
            self.assertTrue(wait_for(lambda: f.commands, 3), "logged in: the controller takes commands")
            self.assertNotIn("as", f.commands, "the login name was not sent as a command")
            self.assertTrue(wait_for(lambda: "ALIVE" in lines, 4), "it answers, so it is not silent")
        finally:
            link.close()
            f.close()

    def test_signals_left_on_are_cleared_and_released(self):
        f = SheetRobot()
        f.sig[1] = True                                # Cabin call left on by a robot brain that was killed
        f.sig[11] = True
        link, lines, logs = link_to(f.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            self.assertTrue(wait_for(lambda: not f.get("cabin") and not f.get("tiltRight"), 3), "cleared on connect")
            link.send("TILT RIGHT 10")
            self.assertTrue(wait_for(lambda: f.get("tiltRight"), 3))
            link.release().result(5)                  # the robot brain stops
            for key in ("cabin", "tiltRight", "tiltLeft", "quick", "home"):
                self.assertFalse(f.get(key), "%s off when the robot brain stops" % key)
            self.assertTrue(wait_for(lambda: link.state == "closed" or link._closed, 3))
            self.assertTrue(any("released" in m for m in logs), logs[-3:])
        finally:
            link.close()
            f.close()

    def test_a_robot_out_of_the_game_forgets_its_old_moves(self):
        """the brain dropped the robot (the ball went to another screen): the tilt under way stops and the moves it was
        given are not done any more"""
        f = SheetRobot(broken=("throwRight",))        # never answers the tilt: it stays under way
        link, lines, logs = link_to(f.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("TILT RIGHT 10")
            link.send("TILT LEFT 10")
            self.assertTrue(wait_for(lambda: f.get("tiltRight"), 3))
            link.cancel()
            self.assertTrue(wait_for(lambda: not f.get("tiltRight"), 3), "the tilt under way is stopped")
            time.sleep(0.6)
            self.assertFalse(f.get("tiltLeft"), "the next move of the old pass is not done")
            self.assertIsNone(link.info()["move"])
            self.assertTrue(any("move TILT RIGHT dropped" in m for m in logs), logs[-3:])
        finally:
            link.close()
            f.close()

    def test_no_film_without_a_start_video_number(self):
        f = SheetRobot()
        link, lines, logs = link_to(f.port, {"video": None})
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("LOWER")
            self.assertTrue(wait_for(lambda: "FAULT" in lines, 3))
            self.assertTrue(any("no number for Start video" in m for m in logs), logs[-3:])
            self.assertNotIn("READY LOWER", lines, "no timer stands in for the robot's Start video signal")
            self.assertFalse(f.sent("cabin"), "the robot is not called in")
        finally:
            link.close()
            f.close()

    def test_no_answer_from_the_robot(self):
        f = SheetRobot(broken=("throwRight", "video"))
        link, lines, logs = link_to(f.port, moveTimeoutSeconds=0.4, cabinTimeoutSeconds=0.6, rejoinSeconds=0.3)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("LOWER")
            self.assertTrue(wait_for(lambda: "FAULT" in lines, 3), "no Start video: the robot leaves the game")
            self.assertNotIn("READY LOWER", lines, "the film plays only on the robot's Start video signal")
            self.assertTrue(any("no Start video signal" in m for m in logs), logs[-3:])
            self.assertTrue(wait_for(lambda: not f.get("cabin"), 3), "Cabin call off again: the robot goes back")
            self.assertTrue(wait_for(lambda: "CLEAR" in lines[lines.index("FAULT"):], 3), "back at Steady, it rejoins")
            lines.clear()
            link.send("TILT RIGHT 10")
            self.assertTrue(wait_for(lambda: "FAULT" in lines, 3), "no Throw right: the robot leaves the game")
            self.assertFalse(f.get("tiltRight"), "and its tilt is switched off again")
            self.assertTrue(wait_for(lambda: "CLEAR" in lines[lines.index("FAULT"):], 3),
                            "back at Steady, it rejoins by itself")
            self.assertTrue(any("rejoins the game" in m for m in logs), logs[-3:])
        finally:
            link.close()
            f.close()

    def test_stop_go_home_and_signals_by_hand(self):
        f = SheetRobot()
        link, lines, _ = link_to(f.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("TILT RIGHT 17")
            self.assertTrue(wait_for(lambda: "READY TILT" in lines))
            link.send("LOWER")
            link.halt()
            self.assertTrue(wait_for(lambda: not f.get("tiltRight") and not f.get("quick")))
            time.sleep(0.3)
            self.assertFalse(f.get("cabin"), "the move not started yet was forgotten")
            link.halt(home=True)
            self.assertTrue(wait_for(lambda: f.get("atHome")))
            self.assertIn("STATE DOWN 1", lines, "a robot at home is not one to pass the ball to")
            self.assertTrue(wait_for(lambda: link.sig.get("atHome") is True))
            link.set_key("tiltLeft", True).result(5)
            self.assertFalse(f.get("home"), "Go home goes off before Tilt left goes on")
            self.assertTrue(wait_for(lambda: f.get("throwLeft")))
            link.set_key("tiltRight", True).result(5)
            self.assertFalse(f.get("tiltLeft"))
            with self.assertRaises(ValueError):
                link.set_key("steady", True).result(5)
            link.set_key("tiltRight", False).result(5)
            self.assertEqual(f.together, [])
        finally:
            link.close()
            f.close()

    def test_io_panel_through_the_same_connection(self):
        f = SheetRobot(login=False)
        link, lines, _ = link_to(f.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            self.assertIs(link.set_signal(5, True).result(5), True)
            self.assertIs(link.read_signal(5).result(5), True)
            with self.assertRaises(sc.SignalError):
                link.set_signal(1005, True).result(5)
            link.set_signal(7, True).result(5)
            after = link.all_off().result(5)
            self.assertIs(after[5], False)
            self.assertIs(after[7], False)
            self.assertTrue(wait_for(lambda: link.get_state().get(1) is False))
            link.set_count(4)
            self.assertEqual(link.output_nums(), [1, 2, 3, 4])
            self.assertTrue(any("ALL OFF" in l for l in link.log))
        finally:
            link.close()
            f.close()

    def test_connection_drop_tells_the_brain(self):
        f = SheetRobot()
        link, lines, _ = link_to(f.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            f.close()
            link._wake.set()
            # the server is gone; the next command fails and IoController's own reconnect fails too
            self.assertTrue(wait_for(lambda: "GONE" in lines, 10))
            self.assertNotEqual(link.info()["state"], "connected")
        finally:
            link.close()


# ----------------------------------------------------------------------------------------------- the whole script
def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


class WholeScriptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # M1..M5 are Kawasaki AS robots that behave as the signal sheet says; M6 is a pretend robot
        cls.fakes = {rid: SheetRobot(move_s=0.15, cabin_s=0.4, video_s=0.5) for rid in list(SIX)[:5]}
        cls.fake = cls.fakes["M1"]
        cls.tmp = tempfile.mkdtemp()
        here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(here, "settings.json"), encoding="utf-8") as f:
            cfg = json.load(f)
        cls.port = free_port()
        cfg["port"] = cls.port
        cfg["robots"] = {rid: {"ip": "127.0.0.1", "port": f.port, "pretend": False, "protocol": "as", "cabinSeconds": 2}
                         for rid, f in cls.fakes.items()}
        cfg["robots"]["M6"] = {"ip": "192.168.10.16", "port": 10000, "pretend": True, "protocol": "line"}
        cfg["requireScreens"] = False
        cfg["startWaitSeconds"] = 3
        cfg["logoWhenAllUp"] = False             # play the ball game even while every monitor is up
        cfg["showMode"] = "ballgame"             # these tests are the ball game (the sequence: test_sequence.py)
        cfg["asIo"] = {"pollMs": 30, "signals": dict(sc.SIGNAL_DEFAULT)}
        cfg.pop("panelPin", None)
        cls.settings = os.path.join(cls.tmp, "settings.json")
        with open(cls.settings, "w", encoding="utf-8") as f:
            json.dump(cfg, f)
        cls.app = sc.ShowController(cls.settings)
        ready = threading.Event()
        cls.loop = asyncio.new_event_loop()

        def serve():
            asyncio.set_event_loop(cls.loop)
            cls.task = cls.loop.create_task(cls.app.run(lambda p: ready.set()))
            try:
                cls.loop.run_until_complete(cls.task)
            except asyncio.CancelledError:
                pass

        cls.thread = threading.Thread(target=serve, daemon=True)
        cls.thread.start()
        assert ready.wait(10), "the script did not start"

    @classmethod
    def tearDownClass(cls):
        cls.loop.call_soon_threadsafe(cls.task.cancel)
        cls.thread.join(10)
        for f in cls.fakes.values():
            f.close()
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def http(self, path, body=None, port=None):
        url = "http://127.0.0.1:%d%s" % (port or self.port, path)
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                raw = r.read()
                code = r.status
        except urllib.error.HTTPError as e:
            raw, code = e.read(), e.code
        try:
            return code, json.loads(raw)
        except ValueError:
            return code, raw.decode("utf-8", "replace")

    def test_1_control_panel_page_and_robot_settings(self):
        code, page = self.http("/")
        self.assertEqual(code, 200)
        for words in ("Robot IO (Kawasaki AS)", "Connect ALL", "Common signal", "Phone remote (all robots)"):
            self.assertIn(words, page)
        code, page = self.http("/tunnel/")           # the same page through the app's /tunnel proxy
        self.assertEqual(code, 200)
        code, out = self.http("/api/robots")
        self.assertEqual(out["robots"]["M1"]["protocol"], "as")
        self.assertEqual(out["robots"]["M6"]["link"]["state"], "pretend")
        code, out = self.http("/api/robots", {"robots": {"M1": {"ip": "999.1.1.1", "port": 23}}})
        self.assertEqual(code, 400)
        self.assertTrue(any("not an IP" in e for e in out["errors"]))

    def on_loop(self, fn, *a):
        """call the brain on its own thread, as a message from the app's backend does"""
        done = threading.Event()
        box = []
        self.loop.call_soon_threadsafe(lambda: (box.append(fn(*a)), done.set()))
        self.assertTrue(done.wait(5))
        return box[0]

    def mode(self, rid):
        return self.app.brain.robot(rid).mode

    def test_2_the_robots_play_the_ball_game_with_the_sheet_signals(self):
        brain = self.app.brain
        self.assertTrue(wait_for(lambda: brain.started and all(r.mode == "game" for r in brain.robots), 20),
                        [(r.id, r.mode) for r in brain.robots])
        self.assertTrue(wait_for(lambda: brain.stats["passes"] >= 3, 40), "the ball is passed along the robots")
        self.assertTrue(self.fake.sent("tiltRight"), "M1 passed the ball with Tilt right")
        self.assertFalse(self.fake.sent("tiltLeft"), "M1, the first robot, has nobody on its left")
        self.assertTrue(self.fakes["M2"].sent("tiltRight"))
        for rid, f in self.fakes.items():
            self.assertEqual(f.together, [], "%s: Tilt right, Tilt left and Go home never on together" % rid)
            self.assertFalse(f.sent("cabin"), "%s: nobody was called into a cabin" % rid)
            self.assertFalse(f.sent("home"))

    def test_2b_start_for_a_visitor_end_to_end(self):
        """Start on the staff phone: ball passed on fast, robot into its cabin, film on its signal, back after its time"""
        brain = self.app.brain
        self.assertTrue(wait_for(lambda: brain.started and all(r.mode == "game" for r in brain.robots), 20))
        events = []
        brain_event = brain.event_out
        brain.event_out = lambda rid, pos: (events.append((rid, pos)), brain_event(rid, pos))
        try:
            # 1. Start at the robot that holds the ball
            self.assertTrue(wait_for(lambda: brain.ball.mode == "held" and brain.ball.at == 2 and not brain.pass_, 60))
            f = self.fakes["M3"]
            n = len(f.commands)
            self.assertEqual(self.on_loop(brain.present, "M3"), {"ok": True})
            self.assertTrue(wait_for(lambda: f.get("cabin"), 15), "Cabin call goes on")
            cmds = [c for c in f.commands[n:] if c.startswith("SIGNAL")]
            self.assertIn("SIGNAL 13", cmds, "Quick speed for the pass before the visitor goes in")
            self.assertLess(cmds.index("SIGNAL 13"), cmds.index("SIGNAL 1"), "the ball leaves first, then Cabin call")
            tilt = [c for c in cmds if c in ("SIGNAL 11", "SIGNAL 12")][0]
            self.assertLess(cmds.index(tilt.replace(" ", " -")), cmds.index("SIGNAL 1"), "tilt off before Cabin call")
            self.assertFalse(brain.ball.mode == "held" and brain.ball.at == 2, "the ball is not on M3 any more")
            self.assertEqual(self.mode("M3"), "lower")
            self.assertEqual(brain.frame()["screens"]["M3"]["video"], "hold", "no film before the robot is inside")
            # 2. the robot's Start video signal starts the film
            self.assertTrue(wait_for(lambda: self.mode("M3") == "video", 5))
            self.assertEqual(f.visits, 1)
            self.assertIn(("M3", "down"), events, "the app is told: the monitor is down, play the film")
            t_down = time.time()
            # 3. meanwhile the others throw the ball over M3; a second visitor can start as well
            throws = brain.stats["throws"]
            self.assertEqual(self.on_loop(brain.present, "M5"), {"ok": True})
            self.assertTrue(wait_for(lambda: self.mode("M5") in ("lower", "video"), 20))
            self.assertFalse(self.on_loop(brain.video_done, "M3"), "the film's end does not take the robot up early")
            # 4. after its time in the cabin (2 s here) Cabin call is off and the robot is back in the game
            self.assertTrue(wait_for(lambda: self.mode("M3") == "game", 10))
            self.assertGreaterEqual(time.time() - t_down, 1.9)
            self.assertFalse(f.get("cabin"))
            self.assertTrue(f.get("steady"))
            self.assertIn(("M3", "raising"), events)
            self.assertEqual(events[-1][1] if events[-1][0] == "M3" else "up", "up")
            self.assertTrue(wait_for(lambda: self.mode("M5") == "game", 15))
            self.assertTrue(wait_for(lambda: brain.stats["throws"] > throws or brain.stats["passes"] > 0, 5))
            self.assertEqual(self.fakes["M5"].visits, 1)
            self.assertEqual([f.together for f in self.fakes.values()], [[]] * 5)
            # 5. a robot called into its cabin by somebody else (not by Start) is not passed to
            self.fakes["M2"].sig[1] = True
            self.assertTrue(wait_for(lambda: self.mode("M2") == "out", 10))
            self.fakes["M2"].sig[1] = False
            self.assertTrue(wait_for(lambda: self.mode("M2") == "game", 15))
        finally:
            brain.event_out = brain_event

    def test_3_io_panel(self):
        self.assertTrue(wait_for(lambda: self.http("/api/io")[1]["robots"]["M1"].get("state") == "connected", 10))
        code, out = self.http("/api/io/set", {"robots": ["M1", "M6"], "n": 300, "on": True})
        self.assertEqual(code, 200)
        self.assertEqual(out["results"]["M1"], {"ok": True, "value": True})
        self.assertFalse(out["results"]["M6"]["ok"])
        code, out = self.http("/api/io/read", {"robots": ["M1"], "n": 300})
        self.assertIs(out["results"]["M1"]["value"], True)
        code, out = self.http("/api/io/set", {"robots": ["M1"], "n": 1005, "on": True})
        self.assertIn("INPUT", out["results"]["M1"]["error"])
        code, out = self.http("/api/io/count", {"robot": "M1", "count": 8})
        self.assertEqual(code, 200)
        code, io = self.http("/api/io")
        self.assertEqual(io["robots"]["M1"]["count"], 8)
        self.assertEqual(len(io["robots"]["M1"]["signals"]), 8)
        self.assertFalse(io["robots"]["M6"]["available"])
        self.assertTrue(any("signal 300 -> ON" in l for l in io["log"]), io["log"])
        code, out = self.http("/api/io/alloff", {"robots": ["M1"]})
        self.assertTrue(out["results"]["M1"]["ok"])
        with open(self.settings, encoding="utf-8") as f:
            self.assertEqual(json.load(f)["robots"]["M1"]["count"], 8, "output count saved")

    def test_4_phone_remote(self):
        self.assertTrue(wait_for(lambda: self.http("/api/io")[1]["robots"]["M1"].get("state") == "connected", 10))
        port = free_port()
        code, out = self.http("/api/io/phone", {"on": True, "port": port})
        self.assertEqual(code, 200, out)
        pin = out["phone"]["pin"]
        code, page = self.http("/", port=port)
        self.assertIn("All robots IO", page)
        code, out = self.http("/api/set?n=3&v=1&t=0000x", port=port)
        self.assertEqual(code, 403, "wrong PIN refused")
        self.http("/api/set?n=5&v=1&t=%s" % pin, port=port)
        self.assertTrue(wait_for(lambda: self.http("/api/state", port=port)[1]["state"].get("5") is True, 5))
        code, out = self.http("/api/io/phone", {"on": False})
        self.assertIsNone(out["phone"])

    def panel(self, path, body=None, pin=None):
        url = "http://127.0.0.1:%d/tunnel/api/panel/%s" % (self.port, path)
        data = json.dumps(body).encode() if body is not None else None
        headers = {"Content-Type": "application/json"}
        if pin is not None:
            headers["X-Tunnel-Pin"] = pin
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=10) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_6_robot_panel_pin_map_actions_stop_and_home(self):
        with open(self.settings, encoding="utf-8") as f:
            pin = json.load(f)["panelPin"]
        self.assertRegex(pin, r"^\d{4}$", "a PIN is made and saved")
        self.assertEqual(self.panel("state")[0], 401, "no PIN")
        self.assertEqual(self.panel("state", pin="x" + pin)[0], 401, "wrong PIN")
        self.assertEqual(self.panel("stop", {"on": True}, pin="99999")[0], 401)
        self.assertEqual(self.panel("home", {}, pin="99999")[0], 401)
        self.assertFalse(self.app.stopped)
        code, st = self.panel("state", pin=pin)
        self.assertEqual(code, 200)
        self.assertEqual([k["key"] for k in st["signalKeys"]], sc.SIGNAL_KEYS)
        self.assertEqual({k["key"] for k in st["signalKeys"] if k["who"] == "set"}, set(sc.SET_KEYS))
        self.assertTrue(st["robots"]["M1"]["usesMap"])
        self.assertEqual(st["robots"]["M1"]["missing"], [])
        self.assertEqual(st["robots"]["M1"]["numbers"], sc.SIGNAL_DEFAULT)
        self.assertEqual(st["robots"]["M1"]["cabinSeconds"], 2)
        self.assertFalse(st["robots"]["M6"]["usesMap"])
        self.assertEqual(st["map"]["common"], sc.SIGNAL_DEFAULT)
        self.assertTrue(wait_for(lambda: self.panel("state", pin=pin)[1]["robots"]["M4"]["signals"].get("steady") in (True, False), 5),
                        "the live signals are read from the robot")

        # the map: wrong numbers are refused and nothing changes; a robot's own number and its cabin time are saved
        m = {"common": st["map"]["common"], "robots": st["map"]["robots"]}
        bad = json.loads(json.dumps(m))
        bad["common"]["tiltRight"] = 1011
        code, out = self.panel("map", bad, pin=pin)
        self.assertEqual(code, 400)
        self.assertIn("input", out["errors"][0])
        bad = json.loads(json.dumps(m))
        bad["robots"]["M2"] = {"quick": 14}
        code, out = self.panel("map", bad, pin=pin)
        self.assertEqual(code, 400)
        self.assertIn("both have number 14", out["errors"][0])
        self.assertEqual(self.app.cfg["asIo"]["signals"], sc.SIGNAL_DEFAULT, "nothing changed")
        good = json.loads(json.dumps(m))
        good["robots"]["M4"] = {"quick": 2013, "home": ""}
        good["cabinSeconds"] = {"M4": 4}
        self.fakes["M4"].n["quick"] = 2013
        code, out = self.panel("map", good, pin=pin)
        self.assertEqual(code, 200, out)
        with open(self.settings, encoding="utf-8") as f:
            saved = json.load(f)
        self.assertEqual(saved["robots"]["M4"]["io"], {"signals": {"quick": 2013}})
        self.assertEqual(saved["robots"]["M4"]["cabinSeconds"], 4)
        self.assertEqual(saved["asIo"]["signals"], sc.SIGNAL_DEFAULT)
        self.assertEqual(out["robots"]["M4"]["numbers"]["quick"], 2013)
        self.assertEqual(out["robots"]["M4"]["numbers"]["home"], 14)
        self.assertEqual(out["robots"]["M1"]["numbers"]["quick"], 13)
        # a signal taken away: that robot leaves the ball game, with the reason shown; given back, it plays again
        hole = json.loads(json.dumps(good))
        hole["common"]["atHome"] = ""
        code, out = self.panel("map", hole, pin=pin)
        self.assertEqual(out["robots"]["M2"]["missing"], ["At home"])
        self.assertIn("1 signal not filled in", out["status"]["robots"][1]["blocked"])
        self.panel("map", good, pin=pin)
        self.assertTrue(wait_for(lambda: all(r.mode == "game" for r in self.app.brain.robots), 20))

        # a signal by hand is refused while the game runs
        code, out = self.panel("signal", {"robot": "M1", "key": "tiltRight", "on": True}, pin=pin)
        self.assertEqual(code, 400)
        self.assertIn("Stop all", out["errors"][0])
        # Stop all: every tilt goes off, nothing more is sent
        code, out = self.panel("stop", {"on": True}, pin=pin)
        self.assertTrue(out["stopped"])
        self.assertTrue(wait_for(lambda: all(f.at == "steady" and not f.moving for f in self.fakes.values()), 5),
                        "with nothing on, every robot waits at steady")
        time.sleep(0.5)
        counts = {rid: len([c for c in f.commands if c.startswith("SIGNAL")]) for rid, f in self.fakes.items()}
        time.sleep(1.0)
        self.assertEqual(counts, {rid: len([c for c in f.commands if c.startswith("SIGNAL")])
                                  for rid, f in self.fakes.items()}, "no signal is switched while stopped")
        # the action buttons: one signal on one robot; of Tilt right / Tilt left / Go home only one stays on
        f = self.fakes["M1"]
        code, out = self.panel("signal", {"robot": "M1", "key": "tiltRight", "on": True}, pin=pin)
        self.assertEqual(code, 200, out)
        self.assertTrue(f.get("tiltRight"))
        self.assertTrue(wait_for(lambda: self.panel("state", pin=pin)[1]["robots"]["M1"]["signals"]["throwRight"] is True, 5),
                        "the panel shows the robot's answer")
        self.panel("signal", {"robot": "M1", "key": "tiltLeft", "on": True}, pin=pin)
        self.assertTrue(f.get("tiltLeft") and not f.get("tiltRight"))
        self.assertEqual(self.panel("signal", {"robot": "M1", "key": "steady", "on": True}, pin=pin)[0], 400,
                         "a signal the robot switches cannot be switched from here")
        self.assertEqual(self.panel("signal", {"robot": "M6", "key": "home", "on": True}, pin=pin)[0], 400)
        self.panel("signal", {"robot": "M1", "key": "cabin", "on": True}, pin=pin)
        self.assertTrue(wait_for(lambda: f.at == "cabin", 5), "Cabin call by hand")
        self.panel("signal", {"robot": "M1", "key": "cabin", "on": False}, pin=pin)
        self.assertTrue(wait_for(lambda: f.at == "left", 5))
        self.panel("signal", {"robot": "M1", "key": "tiltLeft", "on": False}, pin=pin)
        self.assertFalse(self.fakes["M2"].get("tiltRight") or self.fakes["M2"].get("tiltLeft"), "only M1 was touched")
        # Go home: every robot is sent home and held there
        code, out = self.panel("home", {}, pin=pin)
        self.assertTrue(out["home"] and out["stopped"])
        self.assertTrue(wait_for(lambda: all(f.get("atHome") for f in self.fakes.values()), 5))
        self.assertTrue(wait_for(lambda: self.panel("state", pin=pin)[1]["robots"]["M3"]["signals"]["atHome"] is True, 5))
        # Start again: Go home off, robots back to steady, the game runs
        code, out = self.panel("stop", {"on": False}, pin=pin)
        self.assertFalse(out["stopped"] or out["home"])
        self.assertTrue(wait_for(lambda: self.app.brain.started and all(r.mode == "game" for r in self.app.brain.robots), 20))
        self.assertFalse(any(f.get("home") for f in self.fakes.values()))
        self.assertEqual([f.together for f in self.fakes.values()], [[]] * 5)

        # Start phone server: off until it is pressed; the staff phone page may ask without the PIN
        self.assertEqual(self.http("/tunnel/api/phones"), (200, {"on": False}))
        self.assertEqual(self.panel("phones", {"on": True})[0], 401, "only with the PIN")
        code, out = self.panel("phones", {"on": True}, pin=pin)
        self.assertTrue(out["phones"]["on"])
        self.assertIsInstance(out["phones"]["ips"], list)
        self.assertEqual(self.http("/api/phones")[1], {"on": True})
        self.panel("phones", {"on": False}, pin=pin)
        self.assertEqual(self.http("/api/phones")[1], {"on": False})

        # the logo buttons, and a wrong PIN many times locks the panel for a minute
        code, out = self.panel("logo", {"word": "nebula"}, pin=pin)
        self.assertEqual(out["status"]["logo"], "nebula")
        self.panel("logo", {"word": "both"}, pin=pin)
        for _ in range(8):
            self.panel("state", pin="0")
        self.assertEqual(self.panel("state", pin=pin)[0], 429)
        self.app.pin_fails.clear()

    def test_5_websocket_screens_and_backend(self):
        try:
            from websockets.asyncio.client import connect
        except ImportError:
            self.skipTest("websockets is not installed (only needed for this test)")
        url = "ws://127.0.0.1:%d/tunnel/ws" % self.port

        async def talk():
            async with connect(url, open_timeout=3, ping_interval=1, ping_timeout=2) as backend:
                await backend.send(json.dumps({"type": "hello", "role": "backend"}))
                m = json.loads(await asyncio.wait_for(backend.recv(), 3))
                self.assertEqual(m["type"], "robots")
                self.assertIn("M1", m["positions"])
                await backend.send(json.dumps({"type": "present", "id": 7, "screen": "M9"}))
                m = json.loads(await asyncio.wait_for(backend.recv(), 3))
                self.assertEqual((m["type"], m["id"], m["ok"]), ("present-result", 7, False))
                async with connect(url, open_timeout=3) as screen:
                    await screen.send(json.dumps({"type": "hello", "role": "screen", "screens": ["M2"]}))
                    m = json.loads(await asyncio.wait_for(screen.recv(), 3))
                    self.assertEqual(m, {"type": "welcome", "screens": ["M2"]})
                    t0, frames = time.time(), 0
                    while time.time() - t0 < 1.0:
                        f = json.loads(await asyncio.wait_for(screen.recv(), 3))
                        self.assertEqual(f["type"], "frame")
                        self.assertIn(f["show"], ("game", "logo"))
                        self.assertIn("M2", f["screens"])
                        frames += 1
                    self.assertGreater(frames, 40, "about 60 frames a second")
                await asyncio.sleep(2.5)                 # pings answered: the backend stays connected
                await backend.send(json.dumps({"type": "present", "id": 8, "screen": "M9"}))
                m = json.loads(await asyncio.wait_for(backend.recv(), 3))
                self.assertEqual(m["id"], 8)

        asyncio.run(talk())


if __name__ == "__main__":
    unittest.main(verbosity=2)
