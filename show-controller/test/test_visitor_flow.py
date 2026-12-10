"""
Tests for the visitor flow (settings.json "showMode": "visitor"), run from the show-controller folder:

    python -m unittest discover -s test -p "test_*.py" -v

Pretend robots in simulated time: every robot dances (Nebula / EFFICA, changing over after danceSeconds) with its
company logo; the app's backend calls one robot for its visitor (present): it stops dancing, goes into the cabin and
reports "down"; the backend ends the phase (video-done): it comes back up and dances again.
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import show_controller as sc  # noqa: E402

IDS = ["M1", "M2", "M3", "M4", "M5", "M6"]
DT = 1 / 60.0


def rig(dance_seconds=30):
    cfg = {
        "showMode": "visitor",
        "robots": {rid: {"ip": "127.0.0.1", "port": 1, "pretend": True} for rid in IDS},
        "requireScreens": True, "heartbeatTimeoutSeconds": 3, "testVideoSeconds": 12, "normalTiltDeg": 10,
        "brakeDeg": 3.5, "restSeconds": 0.6,
        "pretend": {"dockSeconds": 1, "parkSeconds": 1, "lowerSeconds": 2, "raiseSeconds": 2,
                    "tiltDegPerSecond": 15, "quickTiltDegPerSecond": 40},
        "visitor": {"danceSeconds": dance_seconds, "videoTimeoutSeconds": 120},
    }
    sent, events, holder = [], [], {}

    def send(rid, line):
        sent.append((rid, line))
        holder["p"].command(rid, line)

    b = sc.VisitorShow(cfg, send, event=lambda rid, pos: events.append((rid, pos)))
    p = sc.PretendRobots(cfg, b.robot_line)
    holder["p"] = p
    for rid in IDS:
        p.add(rid)
        b.screen_hello(rid)

    def run(seconds):
        t = 0.0
        while t < seconds:
            p.tick(DT)
            b.tick(DT)
            t += DT

    def until(cond, mx=60):
        t = 0.0
        while t < mx:
            if cond():
                return True
            p.tick(DT)
            b.tick(DT)
            t += DT
        return cond()

    return b, run, until, sent, events


class VisitorFlowTests(unittest.TestCase):
    def test_a_long_phase_from_the_backend_is_not_cut_by_the_safety_limit(self):
        # slide timing: the backend says the phase plays 150 s (3 slides x 50 s), longer than videoTimeoutSeconds (120)
        b, run, until, sent, _ = rig(dance_seconds=0)
        m3 = b.robot("M3")
        self.assertTrue(until(lambda: m3.mode == "dance"))
        self.assertTrue(b.present("M3", 150)["ok"])
        self.assertTrue(until(lambda: m3.mode == "video"))
        self.assertEqual(b.video_limit(m3), 180.0, "the phase length plus 30 s")
        run(130)
        self.assertEqual(m3.mode, "video", "still in the cabin after the old 120 s limit")
        b.video_done("M3")
        self.assertTrue(until(lambda: m3.mode in ("raise", "hold", "dance")))

    def test_without_a_phase_length_the_safety_limit_stays_as_it_was(self):
        b, run, until, sent, _ = rig(dance_seconds=0)
        m3 = b.robot("M3")
        self.assertTrue(until(lambda: m3.mode == "dance"))
        self.assertTrue(b.present("M3")["ok"])
        self.assertTrue(until(lambda: m3.mode == "video"))
        self.assertEqual(b.video_limit(m3), 120.0)

    def test_every_robot_dances_with_its_logo_and_the_dance_changes_over(self):
        b, run, until, sent, _ = rig(dance_seconds=20)
        self.assertTrue(until(lambda: all(r.mode == "dance" and r.dance == "nebula" for r in b.robots)))
        f = b.frame()
        self.assertEqual(f["show"], "visitor")
        for rid in IDS:
            self.assertEqual(f["screens"][rid]["mode"], "LOGO")
            self.assertEqual(f["screens"][rid]["company"], "nebula")
        self.assertTrue(until(lambda: all(r.mode == "dance" and r.dance == "effica" for r in b.robots), 40))
        self.assertTrue(all(b.frame()["screens"][rid]["company"] == "effica" for rid in IDS))

    def test_a_called_robot_stops_dancing_goes_down_and_comes_back_when_the_phase_is_over(self):
        b, run, until, sent, events = rig()
        m2 = b.robot("M2")
        self.assertTrue(until(lambda: m2.mode == "dance"))
        self.assertEqual(b.present("M2"), {"ok": True})
        self.assertEqual(b.positions()["M2"], "lowering")
        self.assertTrue(until(lambda: m2.mode == "video"))
        self.assertIn(("M2", "down"), events)
        i = [k for k, x in enumerate(sent) if x == ("M2", "LOWER")][-1]
        self.assertEqual(sent[i - 1], ("M2", "PARK"), "the dance stops at Steady before the cabin call")
        s = b.frame()["screens"]["M2"]
        self.assertEqual((s["mode"], s["video"], s.get("app")), ("VIDEO", "play", True))
        # the others keep dancing
        self.assertTrue(all(r.mode == "dance" for r in b.robots if r.id != "M2"))
        run(5)
        self.assertEqual(m2.mode, "video", "it stays in the cabin until the app ends the phase")
        self.assertTrue(b.video_done("M2"))
        self.assertEqual(sent[-1], ("M2", "RAISE"))
        self.assertTrue(until(lambda: m2.mode == "dance"))
        self.assertEqual(events[-1][0], "M2")
        self.assertEqual(b.positions()["M2"], "up")

    def test_the_steady_robot_never_comes_down(self):
        b, run, until, *_ = rig()
        until(lambda: b.robot("M1").mode == "dance")
        self.assertFalse(b.present("M1")["ok"])

    def test_a_phase_ended_while_coming_down_raises_the_robot_once_it_is_down(self):
        b, run, until, sent, _ = rig()
        m3 = b.robot("M3")
        until(lambda: m3.mode == "dance")
        b.present("M3")
        run(0.2)
        self.assertTrue(b.video_done("M3"))
        self.assertTrue(until(lambda: m3.mode == "dance", 30))
        self.assertIn(("M3", "RAISE"), sent)

    def test_the_dance_changes_over_each_time_a_visitor_finishes_and_not_by_itself(self):
        b, run, until, sent, _ = rig(dance_seconds=0)
        self.assertTrue(until(lambda: all(r.mode == "dance" and r.dance == "nebula" for r in b.robots)))
        run(120)
        self.assertTrue(all(r.dance == "nebula" for r in b.robots), "no timer: Nebula for the whole cycle")
        b.visitor_done()
        self.assertTrue(until(lambda: all(r.mode == "dance" and r.dance == "effica" for r in b.robots)))
        self.assertTrue(all(b.frame()["screens"][rid]["company"] == "effica" for rid in IDS))
        b.visitor_done()
        self.assertTrue(until(lambda: all(r.mode == "dance" and r.dance == "nebula" for r in b.robots)))

    def test_a_robot_back_from_the_cabin_joins_the_current_dance(self):
        b, run, until, sent, _ = rig(dance_seconds=0)
        m2 = b.robot("M2")
        until(lambda: m2.mode == "dance")
        b.present("M2")
        until(lambda: m2.mode == "video")
        b.visitor_done()                    # the dance changes over while M2 is in the cabin
        self.assertTrue(until(lambda: all(r.dance == "effica" for r in b.robots if r.id != "M2")))
        self.assertEqual(m2.mode, "video", "the robot in the cabin is left alone")
        b.video_done("M2")
        self.assertTrue(until(lambda: m2.mode == "dance" and m2.dance == "effica"))

    def test_the_sequence_commands_are_refused(self):
        b, *_ = rig()
        self.assertIsInstance(b.start(), str)
        self.assertIsInstance(b.trigger(), str)


if __name__ == "__main__":
    unittest.main()
