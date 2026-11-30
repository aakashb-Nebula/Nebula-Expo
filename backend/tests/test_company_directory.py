"""One resolution rule for voice, search and camera: exact names and controlled aliases only, never a lucky substring."""
import asyncio
import base64
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.services import company_directory as cd  # noqa: E402
from app.services.visitor_orchestrator import visitor_orchestrator as vo  # noqa: E402

SOURCES = ["voice", "search", "camera"]


def rid(text, source="search"):
    r = vo.resolve_company(text, source)
    return r["status"], (r["company"] or {}).get("id"), [c["id"] for c in r["candidates"]]


@pytest.mark.parametrize("source", SOURCES)
@pytest.mark.parametrize("text", ["Apex Coco", "APEX COCO", "apex  coco."])
def test_apex_coco_is_itself(text, source):
    status, cid, _ = rid(text, source)
    assert cid == cd.APEX_COCO and status in ("exact", "alias")


@pytest.mark.parametrize("source", SOURCES)
@pytest.mark.parametrize("text", ["Apex Coco & Solar", "Apex Coco and Solar", "Apex Coco and Solar Energy",
                                  "Apex Coco and Solar Energy Limited", "apex coco & solar energy ltd"])
def test_apex_coco_and_solar_is_itself(text, source):
    status, cid, _ = rid(text, source)
    assert cid == cd.APEX_COCO_SOLAR and status in ("exact", "alias")


@pytest.mark.parametrize("source", SOURCES)
@pytest.mark.parametrize("text", ["Apex", "Apex Coconuts"])
def test_shared_names_are_asked(text, source):
    status, cid, cands = rid(text, source)
    assert status == "ambiguous" and cid is None
    assert {cd.APEX_COCO, cd.APEX_COCO_SOLAR} <= set(cands)


def test_spoken_sentence_uses_the_longest_name():
    assert rid("we are from Apex Coco and Solar Energy Limited", "voice")[1] == cd.APEX_COCO_SOLAR
    assert rid("I am from Apex Coco", "voice")[1] == cd.APEX_COCO


@pytest.mark.parametrize("heard", ["Apex Coco, and Solr.", "Apex Google", "Apex Kogo", "Apex, Google, and Solar."])
def test_misheard_apex_is_asked_never_guessed(heard):
    """Phrases an independent recogniser really produced for the two names."""
    status, cid, cands = rid(heard, "voice")
    assert status == "ambiguous" and cid is None and {cd.APEX_COCO, cd.APEX_COCO_SOLAR} <= set(cands)


def test_heard_cocoa_is_coco():
    assert rid("Apex Cocoa and Solar.", "voice")[1] == cd.APEX_COCO_SOLAR


def test_the_two_apex_records_stay_apart_in_the_directory():
    items = {str(c["id"]): c for c in vo._get_master_companies()}
    assert items[cd.APEX_COCO]["display_name"] == "Apex Coco"
    assert items[cd.APEX_COCO_SOLAR]["display_name"] == "Apex Coco and Solar Energy Limited"
    assert items[cd.APEX_COCO]["legal_name"] != items[cd.APEX_COCO_SOLAR]["legal_name"]
    names = [c["display_name"].lower() for c in items.values()]
    assert len(items) == len(vo._get_master_companies()) and names.count("apex coco") == 1


def test_manual_search_offers_both_and_ranks_the_exact_one_first():
    ids = [c["id"] for c in vo.search_companies("Apex Coco", limit=5)["companies"]]
    assert ids[0] == cd.APEX_COCO and cd.APEX_COCO_SOLAR in ids
    ids = [c["id"] for c in vo.search_companies("Apex Coco & Solar", limit=5)["companies"]]
    assert ids[0] == cd.APEX_COCO_SOLAR


@pytest.mark.parametrize("heard", ["Thriveni", "Triveni", "triveni.", "tri veni", "I am from Triveni", "we are from Thriveni",
                                   "my company is Triveni", "Triveni Earthmovers", "Tree Veni", "Treveni."])
def test_thriveni_heard(heard):
    status, cid, _ = rid(heard, "voice")
    assert cid == cd.THRIVENI and status in ("exact", "alias")
    assert vo.resolve_company(heard, "voice")["company"]["display_name"] == "Thriveni"


def test_triveni_is_a_speech_rule_not_a_general_one():
    # other companies with similar names are not swallowed
    assert rid("Triveni Turbines", "voice")[1] != cd.THRIVENI
    assert rid("Triveni Engineering and Industries", "voice")[1] != cd.THRIVENI
    assert rid("Thiruveni Textiles", "voice")[1] not in (None, cd.THRIVENI)
    assert rid("Krishnaveni Carbon Products", "voice")[1] not in (None, cd.THRIVENI)
    # printed text is read exactly: a badge saying "Triveni" is not taken for Thriveni automatically
    assert rid("Triveni", "camera")[0] == "none"
    # typed: offered as a choice, with the official name
    assert vo.search_companies("Triveni", limit=3)["companies"][0]["display_name"] == "Thriveni"


def test_no_triveni_record_is_created():
    vo.resolve_company("Triveni", "voice")
    assert not [c for c in vo._get_master_companies() if c["display_name"].lower() == "triveni"]


@pytest.mark.parametrize("text,name", [("LG", "LG Electronics"), ("cri", "CRI Pumps"), ("C.R.I. Pumps", "CRI Pumps"),
                                       ("car tech", "KaarTech"), ("CRI Pumps Private Limited", "CRI Pumps")])
def test_controlled_aliases(text, name):
    assert (vo.resolve_company(text, "voice")["company"] or {}).get("display_name") == name


@pytest.mark.parametrize("text", ["pumps", "group", "limited", "private limited", "solar", "coco", "ape", "a", "the company"])
def test_generic_words_never_identify_a_company(text):
    r = vo.resolve_company(text, "voice")
    assert r["company"] is None or text in r["company"]["display_name"].lower().split()[:1]


def test_confirm_keeps_each_id_and_name():
    for cid, sent, shown in [(cd.APEX_COCO, "Apex Coco", "Apex Coco"),
                             (cd.APEX_COCO_SOLAR, "Apex Coco and Solar Energy Limited", "Apex Coco and Solar Energy Limited"),
                             (cd.THRIVENI, "Thriveni", "Thriveni")]:
        sid = vo.start_session()
        r = vo.confirm_company(sid, company_id=cid, company_name=sent)
        assert r["confirmed"] and r["company_id"] == cid and r["display_name"] == shown
        assert vo.get_session(sid)["company_id"] == cid


def test_name_only_confirm_does_not_drift_to_the_other_company():
    from app.agents.company_understanding import company_understanding_agent as agent

    assert agent.resolve_identity(company_name="Apex Coco").company_id == cd.APEX_COCO
    assert agent.resolve_identity(company_name="Apex Coco and Solar Energy Limited").company_id == cd.APEX_COCO_SOLAR


@pytest.mark.parametrize("read,expect,auto", [
    ("Apex Coco", cd.APEX_COCO, True),
    ("Apex Coco and Solar Energy Limited", cd.APEX_COCO_SOLAR, True),
    ("Thriveni", cd.THRIVENI, True),
    ("Apex", None, False),
])
def test_camera_uses_the_same_rule(monkeypatch, read, expect, auto):
    """The vision model's reading is simulated; what is tested is how a reading becomes a company."""
    import json as _json

    from app.services.gemini_service import gemini_service

    class _Models:
        def generate_content(self, **_):
            return type("R", (), {"text": _json.dumps({"company_name": read, "detected_words": [read], "confidence": 0.95})})()

    monkeypatch.setenv("CAMERA_CLOUD_FALLBACK", "true")  # the cloud reading path is opt-in; local recognition runs first
    monkeypatch.setattr(gemini_service, "is_ready", lambda: True)
    monkeypatch.setattr(vo, "_genai_client", type("C", (), {"models": _Models()})())
    monkeypatch.setattr(vo, "_recognition_cache", {})
    b64 = base64.b64encode(b"\xff\xd8" + read.encode("utf-16") + os.urandom(40)).decode()
    res = asyncio.run(vo.recognize_logo_image(b64))
    top = res["candidates"][0]
    if auto:
        assert top["company_id"] == expect and top["confidence"] >= 0.85
        assert sum(1 for c in res["candidates"] if c["confidence"] >= 0.85) == 1
    else:
        assert all(c["confidence"] < 0.85 for c in res["candidates"])
        assert {cd.APEX_COCO, cd.APEX_COCO_SOLAR} <= {c["company_id"] for c in res["candidates"]}
