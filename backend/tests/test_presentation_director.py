"""Presentation Director: film plans adapt to company data quality, stay evidence-honest, and reach the visitor API."""
import re
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.presentation_director import presentation_director
from app.services.presentation_director.facts import display_name, load_company_facts

RICH_CRI = "04d561e8-b221-4db0-b484-09d5618b6d2d"      # CRI Pumps: ENRICHED, CONFIRMED primary opportunity
RICH_BKS = "f74b00cb-5fdd-45b3-8e73-b12c3febfcbe"      # BKS Fabrics: ENRICHED textile
RICH_HOSP = "0edb302d-817b-4fa9-9819-50ed9b363d94"     # Gunam hospital: ENRICHED healthcare
LIMITED = "028e6918-7105-45b0-bcdc-720786349a34"       # Freedom Software: LIMITED (identity not verified)
NO_INFO = "cb237327-2916-4f98-bd74-8fce8b1e65ed"       # Raksha Kavach: NO_PUBLIC_INFORMATION


def plan_for(cid: str, name: str, domain: str = "manufacturing"):
    pres = SimpleNamespace(company_id=cid, company_name=name, legal_name=None, website_url=None, logo_url=None,
                           selected_domain={"id": domain, "name": domain}, verification_status="verified",
                           storyline=None)
    return presentation_director.plan(load_company_facts(pres))


def kinds(plan):
    return [s["kind"] for s in plan["scenes"]]


def test_display_name_cleans_legal_names():
    assert display_name("GUNAM SUPER SPECIALITY HOSPITAL (A UNIT OF HOSUR SUPER SPECIALITY HOSPITALS PVT LTD.,)") == \
        "Gunam Super Speciality Hospital"
    assert display_name("TRAVEVO PRIVATE LIMITED") == "Travevo"
    assert display_name("CRI Pumps") == "CRI Pumps"


def test_rich_company_gets_full_film_with_confirmed_framing():
    plan = plan_for(RICH_CRI, "CRI Pumps")
    k = kinds(plan)
    assert plan["company"]["data_level"] == "rich"
    assert k[0] == "identity_reveal" and k[-1] == "final_lockup"
    assert "business_in_motion" in k and "transformation_finale" in k
    assert all(f"phase{n}_" in " ".join(k) for n in range(7))  # one distinct scene per phase
    opp = next(s for s in plan["scenes"] if s["kind"] == "opportunity")
    assert opp["evidence_level"] == "CONFIRMED"
    assert opp["narration"].lower().startswith("on the public record")
    assert plan["qa"]["passed"], plan["qa"]["issues"]
    assert plan["direction"]["world"] == "fluid"


def test_worlds_differ_by_industry():
    worlds = {plan_for(c, n)["direction"]["world"] for c, n in
              [(RICH_CRI, "CRI Pumps"), (RICH_BKS, "BKS Fabrics"), (RICH_HOSP, "Gunam Hospital")]}
    assert worlds == {"fluid", "textile", "healthcare"}


def test_limited_company_is_illustrative_never_verified():
    plan = plan_for(LIMITED, "Freedom Software Solutions Pvt Ltd", "it-saas")
    assert plan["company"]["data_level"] == "limited"
    assert not any(s["evidence_level"] in ("VERIFIED", "CONFIRMED", "INFERRED") for s in plan["scenes"])
    assert "business_in_motion" not in kinds(plan)
    opp = next(s for s in plan["scenes"] if s["kind"] == "opportunity")
    assert "illustrative" in opp["narration"].lower()
    world = next(s for s in plan["scenes"] if s["kind"] == "their_world")
    assert world["payload"]["context_label"]  # labelled as industry context on screen
    assert plan["qa"]["passed"], plan["qa"]["issues"]


def test_no_information_company_gets_short_honest_film():
    plan = plan_for(NO_INFO, "Raksha Kavach Private ltd")
    k = kinds(plan)
    assert plan["company"]["data_level"] == "none"
    # The full Phase 0-6 journey is always explained (official NEBULA wording), but with nothing to say about
    # this company every phase is framed as NEBULA's journey example, never as company evidence.
    phases = [s for s in plan["scenes"] if s["kind"].startswith("phase") and s["kind"] != "phase_path"]
    assert len(phases) == 7
    assert all(s["evidence_level"] == "FRAMEWORK" for s in phases)
    assert all("Raksha" not in " ".join(s["payload"].get("examples") or []) for s in phases)
    for absent in ("business_in_motion", "transformation_finale"):
        assert absent not in k
    opp = next(s for s in plan["scenes"] if s["kind"] == "opportunity")
    assert opp["evidence_level"] == "UNKNOWN"
    assert len(k) < len(kinds(plan_for(RICH_CRI, "CRI Pumps")))


@pytest.mark.parametrize("cid,name", [(RICH_CRI, "CRI Pumps"), (RICH_HOSP, "Gunam Hospital"), (LIMITED, "Freedom"),
                                      (NO_INFO, "Raksha Kavach")])
def test_narration_has_no_invented_figures_or_absolutes(cid, name):
    plan = plan_for(cid, name)
    for s in plan["scenes"]:
        n = s["narration"]
        assert "%" not in n
        assert not re.search(r"\b(guarantee|zero risk|instantly|definitively|100)\b", n, re.I), n
    assert not plan["qa"]["issues"] or plan["qa"]["passed"]


def test_visitor_api_presentation_carries_director_plan_and_logo_route():
    client = TestClient(app)
    sid = client.post("/api/v1/visitor/session/start", json={"kiosk_id": "film-test"}).json()["session_id"]
    client.post("/api/v1/visitor/company/confirm", json={"session_id": sid, "company_id": RICH_CRI, "company_name": "CRI Pumps"})
    client.post("/api/v1/visitor/domain/select", json={"session_id": sid, "domain_id": "manufacturing"})
    pres = client.get(f"/api/v1/visitor/presentation/{sid}").json()
    tl = pres.get("film_timeline") or {}
    plan = tl.get("plan")
    assert plan and len(plan["scenes"]) == len(tl["scenes"])
    assert [s["kind"] for s in tl["scenes"]] == [s["kind"] for s in plan["scenes"]]
    assert tl["scenes"][0]["text"] == plan["scenes"][0]["narration"]
    if pres.get("logo_url"):
        r = client.get(pres["logo_url"])
        assert r.status_code == 200 and r.headers["content-type"].startswith("image/")
