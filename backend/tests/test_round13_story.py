"""The narration tells one connected story (Round 13, Round 14, Round 15). Only the narration and its timing change: the captions'
text, the pictures and the screens stay exactly as they were. Round 14: seven independent scenes (Phase 0 on the
laptop, Phase 1 on PC1), about 180 s, and each caption beat begins when the narrator begins its line."""
import json
import os
import re

from app.services.presentation_director import narration
from app.services.presentation_director.master_template import FILM_SECONDS, build_master_plan, caption_track

FIXTURE = os.path.join(os.path.dirname(__file__), "fixtures", "round13_captions.json")
BEFORE = json.load(open(FIXTURE, encoding="utf-8"))  # the 66 sector plans' captions before Round 14


def _plan(sector, sub=None, name=""):
    return build_master_plan(dict(id="", name=name, listed=False), sector, sub, chosen_by_visitor=True)


def test_captions_are_exactly_as_before_for_all_66_plans():
    assert len(BEFORE) == 66
    for slug, b in BEFORE.items():
        now = _plan(b["sector"], b["subsector"])
        assert [s["kind"] for s in now["scenes"]][:2] == ["welcome_foundation", "phase1_foundation"]
        caps = [[c["id"], c["text"]] for s in now["scenes"] for c in s["captions"]]
        assert caps == b["captions"], slug  # same captions, same words, same order
        assert FILM_SECONDS == sum(s["duration_hint"] for s in now["scenes"]) == 180.0


def test_each_beat_begins_when_the_narrator_begins_its_line():
    for sector, sub in [("manufacturing", "machining"), ("healthcare", "hospitals"), ("logistics", "warehousing"),
                        ("agri", "agro_processing"), ("general", None)]:
        plan = _plan(sector, sub)
        for sc in plan["scenes"]:
            vs = sc["voice_script"]
            ids = [v["beat"] for v in vs if v["beat"] != "_intro"]
            assert ids == [c["id"] for c in sc["captions"]]
            w = float(sc["caption_window"])
            prev_end = -1.0
            for v in vs:
                assert not v["over"], (sector, sc["kind"])
                assert v["start"] >= prev_end - 1e-6  # one line at a time, never two at once
                prev_end = v["start"] + v["speech"]
                if v["beat"] != "_intro" and not (sc["kind"] == "phase1_foundation" and v["beat"] == "chaos"):
                    assert abs(sc["beat_at"][v["beat"]] - v["start"]) < 1e-6  # the caption and its pictures begin with it
            assert prev_end <= w - narration.END_GAP + 1e-6  # the narrator finishes before the screen is released
            tr = caption_track(sc, w)
            assert abs(tr[-1]["end"] - w) < 0.05 and all(p["end"] - p["start"] >= 2.99 for p in tr)


def test_the_story_connects_the_phases():
    # Round 15: one guided journey, a personal welcome first; each phase picks up where the last one ended and the
    # close leads into the contact form ("Let's Stay Connected")
    plan = _plan("manufacturing", "machining", name="Zentrix Polymers")
    said = {(sc["kind"], v["beat"]): v["alternatives"][0] for sc in plan["scenes"] for v in sc["voice_script"]}
    assert said[("welcome_foundation", "greet")].startswith(
        "Welcome! It's wonderful to have the team from Zentrix Polymers with us today.")
    assert "how technology can help your business move forward" in said[("welcome_foundation", "greet")]
    assert said[("welcome_foundation", "p0")].startswith("You told us you work in Precision engineering")
    assert "What should this business become in five years?" in said[("welcome_foundation", "what")]
    assert said[("welcome_foundation", "o1")].startswith("Picture outcomes like self-optimising factories")
    assert ("phase1_foundation", "_intro") not in said  # Phase 1 opens on its own picture
    assert said[("phase1_foundation", "chaos")].startswith("Phase One builds the digital foundation.")
    assert "one customer, three addresses" in said[("phase1_foundation", "chaos")]
    assert said[("knowledge_flow", "gathered")].startswith("Phase Two starts with a challenge")
    assert said[("phase3_assistant", "start")].startswith("Phase Three puts that brain to work")
    assert said[("phase3_assistant", "next")].startswith("But an assistant only answers")
    assert said[("phase4_agents", "move")].startswith("That's Phase Four: from answers to action.")
    assert said[("phase5_operations", "view")].startswith("Phase Five shows how this works in practice.")
    assert said[("simulation_finale", "what")].startswith("Finally, Phase Six")
    assert said[("simulation_finale", "end")].startswith("This is the transformation NEBULA can enable for Zentrix Polymers")
    assert said[("simulation_finale", "end")].endswith("let's stay connected.")
    # without a name: a warm welcome that says what follows is industry context
    g = {v["beat"]: v["alternatives"] for v in _plan("healthcare", "hospitals")["scenes"][0]["voice_script"]}["greet"]
    assert g[0].startswith("Welcome! It's wonderful to have you with us today.") and "not a claim about you" in g[0]


def test_every_shorter_wording_is_still_a_story():
    # Round 15: every wording before the last resort is a told line (not the caption read aloud), for all 66 plans
    for b in BEFORE.values():
        plan = _plan(b["sector"], b["subsector"], name="Zentrix Polymers")
        for sc in plan["scenes"]:
            for v in sc["voice_script"]:
                cap = next(c["text"] for c in sc["captions"] if c["id"] == v["beat"])
                assert all(w != narration._say(cap) for w in v["alternatives"][:-1]), (sc["kind"], v["beat"])


def test_every_wording_keeps_its_captions_own_terms_and_ends_with_the_caption():
    # nothing invented: the sector or company terms of a caption are all said in its fullest wording; the caption
    # itself is the last wording
    generic = set(open(os.path.join(os.path.dirname(__file__), "fixtures", "round13_generic_words.txt"), encoding="utf-8").read().split())
    order = ["welcome_foundation"] * 4 + ["phase1_foundation"] * 3 + ["knowledge_flow"] * 6 + ["phase3_assistant"] * 5 +         ["phase4_agents"] * 5 + ["phase5_operations"] * 5 + ["simulation_finale"] * 5
    for b in BEFORE.values():
        assert len(b["captions"]) == len(order)
        for kind, (cid, text) in zip(order, b["captions"]):
            ws = narration.wordings(kind, cid, text, {})
            assert ws[-1] == narration._say(text)
            terms = set(re.findall(r"\b[a-z][a-z-]{3,}\b", text.lower().split(":", 1)[-1])) - generic
            for t in terms:
                assert t in ws[0].lower(), (kind, cid, t, ws[0])


def test_a_long_company_name_is_said_as_a_presenter_would():
    assert narration.spoken_name("SRIRAM AIR COMPRESSORS (CBE) PVT LTD") == "Sriram Air Compressors"
    assert narration.spoken_name("Greenlink Analytical and Research Laboratory (India) Private Limited") == \
        "Greenlink Analytical and Research Laboratory"
    assert narration.spoken_name("CRI Pumps") == "CRI Pumps"


def test_lines_are_never_sped_up_or_cut():
    # the schedule only chooses wordings and pauses; it never changes the pace
    src = open(narration.__file__, encoding="utf-8").read()
    assert "speed" not in re.sub(r"#.*|\"\"\"[\s\S]*?\"\"\"", "", src)
