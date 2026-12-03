"""Identification confidence: a word that only begins a company's name, a greeting, a filler or room noise never
identifies a company (and so never sets its sector); only a whole name or a controlled alias proposes one, and the
kiosk still asks the visitor to confirm it. The sector shown at confirmation comes with the company's profile."""
import pytest
from fastapi.testclient import TestClient

from app.api.v1.visitor import voice_result
from app.main import app
from app.services import sector_library as lib
from app.services.local_speech import interpret
from app.services.visitor_orchestrator import visitor_orchestrator as vo

client = TestClient(app)


# The words that used to pick a Healthcare company (and its "Hospitals" presentation) by themselves
@pytest.mark.parametrize("heard", ["Cauvery", "lime", "venus", "Sathyan", "Gunam", "Mahathma", "Kovai", "Hasyam", "caldor"])
def test_part_of_a_name_is_offered_never_selected(heard):
    r = voice_result(heard)
    assert r["status"] == "partial" and r["company"] is None, r
    assert r["candidates"], "the company it could be is offered for the visitor to choose"


@pytest.mark.parametrize("heard", ["Thank you.", "you", "Thanks for watching!", "hello", "hmm", "um", "okay okay",
                                   "good morning", "can you hear me", "test test", "sorry what", ""])
def test_greetings_fillers_and_noise_name_nothing(heard):
    r = voice_result(heard)
    assert r["company"] is None and not r["candidates"]
    assert r["status"] in ("unclear", "none")
    if heard:
        assert interpret(heard)["intent"] in ("unclear", "confirm", "reject", "none")


@pytest.mark.parametrize("heard", ["hospital", "hospitals", "we are a hospital", "medical", "health care", "eye care"])
def test_sector_words_alone_do_not_identify_a_healthcare_company(heard):
    r = voice_result(heard)
    assert r["company"] is None
    for c in r["candidates"]:  # anything offered is a choice, never selected
        assert c.get("id")


@pytest.mark.parametrize("heard,name", [("I am from Cauvery Nature Cure Centre", "Cauvery Nature Cure Centre"),
                                        ("Thriveni", "Thriveni"), ("Triveni", "Thriveni"), ("we are from LG", "LG Electronics"),
                                        ("good morning, we are from KaarTech", "KaarTech")])
def test_whole_names_and_aliases_still_propose_the_company(heard, name):
    r = voice_result(heard)
    assert r["status"] in ("exact", "alias") and r["company"]["display_name"] == name


def test_typed_search_keeps_unique_beginnings():
    # typed text is the visitor's own deliberate input: a unique beginning is still found (and confirmed on screen)
    r = vo.resolve_company("Cauvery", "search")
    assert r["company"] and r["company"]["display_name"] == "Cauvery Nature Cure Centre"


def test_resolve_endpoint_reports_unclear_speech():
    r = client.get("/api/v1/visitor/company/resolve", params={"q": "thank you", "source": "voice"}).json()
    assert r["status"] == "unclear" and r["company"] is None
    r = client.get("/api/v1/visitor/company/resolve", params={"q": "lime", "source": "voice"}).json()
    assert r["status"] == "partial" and r["company"] is None and r["candidates"]


def test_profile_shows_sector_and_subsector_for_confirmation():
    item = next(i for i in vo.directory().by_id.values() if i.get("display_name") == "CRI Pumps")
    p = client.get("/api/v1/visitor/company/profile", params={"company_id": item["id"], "name": "CRI Pumps"}).json()
    row = lib.classify("CRI Pumps")
    assert p["sector"]["id"] == row["sector_id"]
    assert p["subsector"]["key"] == row["subsector"]
    assert p["classification_status"] == row["status"]
    g = client.get("/api/v1/visitor/company/profile", params={"name": "ABC Industries"}).json()
    assert g["sector"] is None and g["subsector"] is None and g["classification_status"] == "UNKNOWN"


def test_unknown_company_gets_its_chosen_sector_and_its_name_but_no_record():
    before = len(vo._get_master_companies())
    sid = vo.start_session()
    r = vo.prepare_master_presentation(sid, "manufacturing", "automotive_components", company_name="ABC Industries")
    assert r["ready"] and r["case"] == "C" and r["sector_id"] == "manufacturing" and r["subsector"] == "automotive_components"
    plan = vo.get_session(sid)["presentation_content"].film_timeline
    text = str(plan)
    assert "ABC Industries" in text
    assert len(vo._get_master_companies()) == before  # never added to the company records
