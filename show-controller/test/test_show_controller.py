"""
Tests for show_controller.py (run from the show-controller folder):

    python -m unittest discover -s test -p "test_*.py" -v

  * The game brain with pretend robots, in simulated time (hours run in seconds).
  * A Kawasaki AS robot against a fake AS terminal that also plays the robot's AS program: when a move's start
    signal goes on it finishes the move (done on); when start goes off, done goes off again.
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
        self.assertEqual(g.brain.frame()["screens"]["M2"]["mode"], "LOGO")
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

    def test_words_effica_then_nebula(self):
        g = rig()
        g.until(lambda b: b.started, 10)

        def words():
            f = g.brain.frame()
            return [f["screens"][rid]["word"] or "" for rid in g.brain.ids]

        seen = []

        def cond(b):
            w = ",".join(words())
            if not seen or seen[-1] != w:
                seen.append(w)
            return all(x == "nebula" for x in words())

        g.until(cond, 120)
        E, N, _ = "effica", "nebula", ""
        row = lambda *a: ",".join(a)      # noqa: E731
        expect = [
            row(_, _, _, _, _),
            row(E, _, _, _, _), row(E, E, _, _, _), row(E, E, E, _, _), row(E, E, E, E, _), row(E, E, E, E, E),
            row(E, E, E, E, N), row(E, E, E, N, N), row(E, E, N, N, N), row(E, N, N, N, N), row(N, N, N, N, N),
        ]
        self.assertEqual(seen, expect)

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
        cfg = {"robots": {"M1": {}, "M2": {"io": {"moves": {"PARK": {"start": 77, "done": None}},
                                                  "states": {"down": 1500}}}, "M3": {}},
               "asIo": {"moves": {"PARK": {"start": 5, "done": 1005}}, "states": {"down": 1010, "up": None}}}
        self.assertEqual(sc.io_map(cfg, "M1")["moves"]["PARK"], {"start": 5, "done": 1005})
        self.assertEqual(sc.io_map(cfg, "M2")["moves"]["PARK"], {"start": 77, "done": 1005}, "its own start, the common done")
        self.assertEqual(sc.io_map(cfg, "M2")["states"]["down"], 1500)
        self.assertEqual(sc.io_map(cfg, "M3")["states"], {"down": 1010, "up": None, "fault": None})
        self.assertNotIn("DOCK LEFT", sc.keys_for(0, 3), "the first robot has no left neighbour")
        self.assertIn("TILT LEFT ROCK", sc.keys_for(0, 3), "but it rocks the ball both ways")
        self.assertNotIn("THROW RIGHT", sc.keys_for(2, 3))
        self.assertIn("THROW RIGHT", sc.keys_for(1, 3))
        self.assertNotIn("LEVEL", sc.keys_for(1, 3))
        self.assertIn("LOWER", sc.map_missing(cfg, "M1"))
        self.assertNotIn("PARK", sc.map_missing(cfg, "M1"))

    def test_signal_map_is_checked(self):
        cfg = {"robots": {"M1": {}, "M2": {}}}
        common, robots, errors = sc.validate_map({
            "common": {"moves": {"PARK": {"start": 12, "done": 1012}, "LOWER": {"start": "", "done": None}},
                       "states": {"down": "1100", "up": ""}},
            "robots": {"M2": {"moves": {"PARK": {"start": 2050}}}}}, cfg)
        self.assertEqual(errors, [])
        self.assertEqual(common["moves"]["PARK"], {"start": 12, "done": 1012})
        self.assertEqual(common["moves"]["LOWER"], {"start": None, "done": None})
        self.assertEqual(common["states"], {"down": 1100, "up": None, "fault": None})
        self.assertEqual(robots["M2"], {"moves": {"PARK": {"start": 2050, "done": None}}, "states": {}})
        self.assertEqual(robots["M1"], {"moves": {}, "states": {}})
        for bad in ({"start": 1001}, {"start": 961}, {"done": 3000}, {"done": "x"}, {"start": 0}):
            errors = sc.validate_map({"common": {"moves": {"PARK": bad}}}, cfg)[2]
            self.assertEqual(len(errors), 1, bad)


# ----------------------------------------------------------------------------------------------- fake AS terminal
class FakeController:
    """the Kawasaki AS terminal (login, SIGNAL, TYPE SIG, TYPE BITS) and the robot's AS program (start -> done)"""

    def __init__(self, moves=None, login=True, move_s=0.06, auto_done=True):
        self.sig = {}
        self.commands = []
        self.conns = []
        self.done_of = {m["start"]: m["done"] for m in (moves or {}).values()}
        self.login = login
        self.move_s = move_s
        self.auto_done = auto_done
        fake = self

        class Handler(socketserver.BaseRequestHandler):
            def handle(self):
                s = self.request
                fake.conns.append(s)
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


MOVES = {
    "PARK": {"start": 2001, "done": 1001},
    "DOCK RIGHT LIFT": {"start": 2002, "done": 1002},
    "TILT RIGHT QUICK": {"start": 2003, "done": 1003},
}


def wait_for(cond, seconds=6.0):
    end = time.time() + seconds
    while time.time() < end:
        if cond():
            return True
        time.sleep(0.01)
    return cond()


def link_to(port, moves=MOVES, **extra):
    lines, logs = [], []
    asio = dict({"outputCount": 16, "pollMs": 20, "ioPollMs": 100, "moveTimeoutSeconds": 2, "moves": moves}, **extra)
    cfg = {"normalTiltDeg": 10, "asIo": asio}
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

    def test_move_keys(self):
        cfg = {"normalTiltDeg": 10}
        self.assertEqual(sc.move_key("TILT RIGHT 10", cfg), "TILT RIGHT")
        self.assertEqual(sc.move_key("TILT LEFT 17", cfg), "TILT LEFT QUICK")
        self.assertEqual(sc.move_key("TILT RIGHT 6", cfg), "TILT RIGHT ROCK")
        self.assertEqual(sc.move_key("DOCK LEFT LIFT", cfg), "DOCK LEFT LIFT")
        self.assertEqual(sc.move_key("park", cfg), "PARK")

    def test_a_move_handshake_and_moves_in_order(self):
        f = FakeController(MOVES)
        link, lines, _ = link_to(f.port)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("DOCK RIGHT LIFT")
            link.send("TILT RIGHT 17")
            link.send("PARK")
            ready = lambda: [l for l in lines if l.startswith("READY")]      # noqa: E731
            self.assertTrue(wait_for(lambda: len(ready()) == 3), lines)
            self.assertEqual(ready(), ["READY DOCK", "READY TILT", "READY PARK"])
            self.assertFalse(f.sig.get(2002))
            self.assertFalse(f.sig.get(2003))
            on = [c for c in f.commands if re.match(r"^SIGNAL 200\d$", c)]
            self.assertEqual(on, ["SIGNAL 2002", "SIGNAL 2003", "SIGNAL 2001"], "each starts after the last is done")
            self.assertTrue(wait_for(lambda: "ALIVE" in lines, 3))
        finally:
            link.close()
            f.close()

    def test_a_move_with_no_signals_is_a_fault(self):
        f = FakeController(MOVES)
        link, lines, logs = link_to(f.port, dict(MOVES, LOWER={"start": None, "done": None}))
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("LOWER")
            self.assertTrue(wait_for(lambda: "FAULT" in lines))
            self.assertTrue(any('"LOWER"' in m for m in logs))
        finally:
            link.close()
            f.close()

    def test_only_the_coming_down_signal_is_known(self):
        only = {"LOWER": {"start": 1, "done": None}}
        f = FakeController(only, auto_done=False)
        link, lines, logs = link_to(f.port, only, simpleMoveSeconds=0.4)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("LOWER")
            self.assertTrue(wait_for(lambda: f.sig.get(1) is True, 3), "output 1 goes on")
            self.assertNotIn("READY LOWER", lines, "not counted as down at once")
            self.assertTrue(wait_for(lambda: "READY LOWER" in lines, 3), "counted as down after the set time")
            time.sleep(0.3)
            self.assertTrue(f.sig.get(1), "output 1 stays on while the monitor is down")
            link.send("RAISE")
            self.assertTrue(wait_for(lambda: f.sig.get(1) is False, 3), "output 1 goes off: the monitor goes up")
            self.assertTrue(wait_for(lambda: "READY RAISE" in lines, 3))
            self.assertNotIn("FAULT", lines)
            link.send("PARK")                       # any other move still has no numbers: a fault, as before
            self.assertTrue(wait_for(lambda: "FAULT" in lines, 3))
        finally:
            link.close()
            f.close()

    def test_no_done_signal_is_a_fault_after_the_timeout(self):
        f = FakeController(MOVES, auto_done=False)
        link, lines, _ = link_to(f.port, MOVES, moveTimeoutSeconds=0.3)
        try:
            self.assertTrue(wait_for(lambda: "HELLO" in lines))
            link.send("PARK")
            self.assertTrue(wait_for(lambda: "FAULT" in lines))
            self.assertFalse(f.sig.get(2001), "start switched off again")
        finally:
            link.close()
            f.close()

    def test_io_panel_through_the_same_connection(self):
        f = FakeController(MOVES, login=False)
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
        f = FakeController(MOVES)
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
        moves = {k: {"start": 2001 + i, "done": 1001 + i} for i, k in enumerate(sc.MOVE_KEYS)}
        cls.fake = FakeController(moves, move_s=0.15)
        cls.tmp = tempfile.mkdtemp()
        here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(here, "settings.json"), encoding="utf-8") as f:
            cfg = json.load(f)
        cls.port = free_port()
        cfg["port"] = cls.port
        cfg["robots"] = {rid: {"ip": "192.168.10.%d" % (11 + i), "port": 10000, "pretend": True, "protocol": "line"}
                         for i, rid in enumerate(IDS)}
        cfg["robots"]["M1"] = {"ip": "127.0.0.1", "port": cls.fake.port, "pretend": False, "protocol": "as"}
        cfg["requireScreens"] = False
        cfg["startWaitSeconds"] = 3
        cfg["logoWhenAllUp"] = False             # play the ball game even while every monitor is up
        cfg["asIo"]["moves"] = moves
        cfg["asIo"]["pollMs"] = 30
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
        cls.fake.close()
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
        for words in ("Robot IO (Kawasaki AS)", "Connect ALL", "Apply to which robots", "Phone remote"):
            self.assertIn(words, page)
        code, page = self.http("/tunnel/")           # the same page through the app's /tunnel proxy
        self.assertEqual(code, 200)
        code, out = self.http("/api/robots")
        self.assertEqual(out["robots"]["M1"]["protocol"], "as")
        self.assertEqual(out["robots"]["M2"]["link"]["state"], "pretend")
        code, out = self.http("/api/robots", {"robots": {"M1": {"ip": "999.1.1.1", "port": 23}}})
        self.assertEqual(code, 400)
        self.assertTrue(any("not an IP" in e for e in out["errors"]))

    def test_2_the_as_robot_plays_the_ball_game(self):
        self.assertTrue(wait_for(lambda: self.app.brain.robot("M1").mode == "game", 15), "M1 joined the game")
        self.assertTrue(wait_for(lambda: self.app.brain.stats["passes"] >= 1, 20), "a pass happened")
        starts = {c for c in self.fake.commands if re.match(r"^SIGNAL \d+$", c)}
        park = "SIGNAL %d" % self.app.cfg["asIo"]["moves"]["PARK"]["start"]
        dock = "SIGNAL %d" % self.app.cfg["asIo"]["moves"]["DOCK RIGHT LIFT"]["start"]
        self.assertIn(park, starts)
        self.assertIn(dock, starts, "M1 docked with M2 through its signals")

    def test_3_io_panel(self):
        self.assertTrue(wait_for(lambda: self.http("/api/io")[1]["robots"]["M1"].get("state") == "connected", 10))
        code, out = self.http("/api/io/set", {"robots": ["M1", "M2"], "n": 300, "on": True})
        self.assertEqual(code, 200)
        self.assertEqual(out["results"]["M1"], {"ok": True, "value": True})
        self.assertFalse(out["results"]["M2"]["ok"])
        code, out = self.http("/api/io/read", {"robots": ["M1"], "n": 300})
        self.assertIs(out["results"]["M1"]["value"], True)
        code, out = self.http("/api/io/set", {"robots": ["M1"], "n": 1005, "on": True})
        self.assertIn("INPUT", out["results"]["M1"]["error"])
        code, out = self.http("/api/io/count", {"robot": "M1", "count": 8})
        self.assertEqual(code, 200)
        code, io = self.http("/api/io")
        self.assertEqual(io["robots"]["M1"]["count"], 8)
        self.assertEqual(len(io["robots"]["M1"]["signals"]), 8)
        self.assertFalse(io["robots"]["M2"]["available"])
        self.assertTrue(any("signal 300 -> ON" in l for l in io["log"]), io["log"])
        code, out = self.http("/api/io/alloff", {"robots": ["M1"]})
        self.assertTrue(out["results"]["M1"]["ok"])
        with open(self.settings, encoding="utf-8") as f:
            self.assertEqual(json.load(f)["robots"]["M1"]["count"], 8, "output count saved")

    def test_4_phone_remote(self):
        self.assertTrue(wait_for(lambda: self.http("/api/io")[1]["robots"]["M1"].get("state") == "connected", 10))
        port = free_port()
        code, out = self.http("/api/io/phone", {"on": True, "robot": "M1", "port": port})
        self.assertEqual(code, 200, out)
        pin = out["phone"]["pin"]
        code, page = self.http("/", port=port)
        self.assertIn("M1 IO", page)
        code, out = self.http("/api/set?n=3&v=1&t=0000x", port=port)
        self.assertEqual(code, 403, "wrong PIN refused")
        self.http("/api/set?n=3&v=1&t=%s" % pin, port=port)
        self.assertTrue(wait_for(lambda: self.http("/api/state", port=port)[1]["state"].get("3") is True, 5))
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

    def test_6_robot_panel_pin_map_stop_and_test(self):
        with open(self.settings, encoding="utf-8") as f:
            pin = json.load(f)["panelPin"]
        self.assertRegex(pin, r"^\d{4}$", "a PIN is made and saved")
        self.assertEqual(self.panel("state")[0], 401, "no PIN")
        self.assertEqual(self.panel("state", pin="x" + pin)[0], 401, "wrong PIN")
        self.assertEqual(self.panel("stop", {"on": True}, pin="99999")[0], 401)
        self.assertFalse(self.app.stopped)
        code, st = self.panel("state", pin=pin)
        self.assertEqual(code, 200)
        self.assertTrue(st["robots"]["M1"]["usesMap"])
        self.assertEqual(st["robots"]["M1"]["missing"], [])
        self.assertFalse(st["robots"]["M2"]["usesMap"])
        self.assertNotIn("LEVEL", st["moveKeys"])
        self.assertNotIn("DOCK LEFT", st["robots"]["M1"]["keys"])

        # the map: a wrong number is refused and nothing changes; a robot's own number and a state signal are saved
        m = st["map"]
        bad = json.loads(json.dumps(m))
        bad["common"]["moves"]["PARK"]["start"] = 1001
        code, out = self.panel("map", bad, pin=pin)
        self.assertEqual(code, 400)
        self.assertIn("input", out["errors"][0])
        good = json.loads(json.dumps(m))
        good["common"]["states"]["down"] = 1900
        good["robots"]["M1"] = {"moves": {"RAISE": {"start": 2500, "done": ""}}, "states": {}}
        code, out = self.panel("map", good, pin=pin)
        self.assertEqual(code, 200, out)
        with open(self.settings, encoding="utf-8") as f:
            saved = json.load(f)
        self.assertEqual(saved["asIo"]["states"]["down"], 1900)
        self.assertEqual(saved["robots"]["M1"]["io"]["moves"]["RAISE"], {"start": 2500, "done": None})
        self.assertEqual(sc.io_map(self.app.cfg, "M1")["moves"]["RAISE"]["start"], 2500)
        self.assertTrue(wait_for(lambda: self.panel("state", pin=pin)[1]["robots"]["M1"]["signals"].get("down") is False, 5),
                        "the state signal is read from the robot")
        # the robot says it is in the tunnel: the brain takes it out of the game
        self.fake.sig[1900] = True
        self.assertTrue(wait_for(lambda: self.app.brain.robot("M1").mode == "out", 6))
        self.fake.sig[1900] = False
        self.assertTrue(wait_for(lambda: self.app.brain.robot("M1").mode == "game", 10))

        # a test move is refused while the game runs; after Stop all it is sent, and nothing else is
        code, out = self.panel("test", {"robot": "M1", "key": "CATCH RIGHT"}, pin=pin)
        self.assertEqual(code, 400)
        self.assertIn("Stop all", out["errors"][0])
        code, out = self.panel("stop", {"on": True}, pin=pin)
        self.assertTrue(out["stopped"])
        time.sleep(0.6)
        n = len(self.fake.commands)
        catch = self.app.cfg["asIo"]["moves"]["CATCH RIGHT"]
        code, out = self.panel("test", {"robot": "M1", "key": "CATCH RIGHT"}, pin=pin)
        self.assertEqual(code, 200, out)
        self.assertTrue(wait_for(lambda: "SIGNAL %d" % catch["start"] in self.fake.commands[n:], 5))
        self.assertTrue(wait_for(lambda: "SIGNAL -%d" % catch["start"] in self.fake.commands[n:], 5), "and off when done")
        time.sleep(1.0)
        on = [c for c in self.fake.commands[n:] if re.match(r"^SIGNAL \d+$", c)]
        self.assertEqual(on, ["SIGNAL %d" % catch["start"]], "only the test move was started")
        # started again: every robot goes to Park and the game runs
        code, out = self.panel("stop", {"on": False}, pin=pin)
        self.assertFalse(out["stopped"])
        self.assertTrue(wait_for(lambda: self.app.brain.started and self.app.brain.robot("M1").mode == "game", 15))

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
