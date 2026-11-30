"""Master presentation template: sector library, classification, fallback cases, phases and the instant build."""
import re
import time

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import sector_library as lib
from app.services.presentation_director.facts import CompanyFacts
from app.services.presentation_director.master_template import build_master_plan, words
from app.services.presentation_director.qa import review_plan

client = TestClient(app)
SEVEN = ["enter_business", "understand_establish", "knowledge_flow", "phase3_assistant", "phase4_agents",
         "phase5_operations", "simulation_finale"]
ALLOWED_SERVICES = {"phase_zero", "enterprise", "build", "upskill", "eci"}


def _plan(name="Test Co", sector=None, sub=None, **kw):
    return build_master_plan({"id": "t", "name": name, "listed": True}, sector, sub, **kw)


# ------------------------------------------------------------------ library and classification

def test_library_covers_every_classified_sector_and_subsector():
    rows = lib.classification_rows()
    assert len(rows) == 382
    by = {}
    for r in rows:
        by[r["status"]] = by.get(r["status"], 0) + 1
        assert r["sector_id"] in lib.sectors()
        if r["subsector"]:
            assert lib.subsector(r["sector_id"], r["subsector"]), r
    # Section C: 38 companies, all tentative or unknown (discovery-first)
    assert by.get("TENTATIVE", 0) + by.get("UNKNOWN", 0) == 38
    assert sum(1 for r in rows if r["section"] == "C") == 38


def test_every_sector_is_complete_and_uses_only_approved_services():
    for sid, S in lib.sectors().items():
        assert S["industry"]["narration"] and S["practical_example"]["narration"], sid
        assert sorted(S["phases"]) == list(range(7)), sid
        for pp in S["pain_points"]:
            for k in ("title", "explanation", "why", "root_causes", "operational_impact", "example", "roles",
                      "services", "eci", "phases", "narration", "solution", "keywords"):
                assert pp.get(k), (sid, pp["id"], k)
            assert set(pp["services"]) <= ALLOWED_SERVICES, (sid, pp["id"])
            for k in ("offer", "how", "implementation", "value", "dependencies"):
                assert pp["solution"].get(k), (sid, pp["id"], k)


def test_no_text_is_split_at_commas_by_yaml_flow_collections():
    frags = []

    def walk(x, path):
        if isinstance(x, dict):
            for k, v in x.items():
                if v is None:
                    frags.append((path, k))
                walk(v, path + [k])
        elif isinstance(x, list):
            up = bool(x) and isinstance(x[0], str) and x[0][:1].isupper()
            for i, v in enumerate(x):
                if up and isinstance(v, str) and v[:1].islower():
                    frags.append((path, v))
                walk(v, path + [i])

    walk(lib.common(), ["common"])
    walk(lib.sectors(), ["sectors"])
    assert not frags, frags[:5]
    assert "skilled labour" in lib.common()["references"]["sidbi"]["note"]
    assert "The operations view shows owner, status and the part dependency" in lib.sector("manufacturing")["practical_example"]["improved"]


def test_classification_lookup_by_name_and_alias():
    assert lib.classify("CRI Pumps")["subsector"] == "pumps"
    assert lib.classify("C.R.I. Pumps Pvt Ltd")["sector_id"] == "manufacturing"  # alias from the document
    assert lib.classify("Meiyappan Mohan")["identity_check"]
    assert lib.classify("Nexora Careers and Global Education")["status"] == "TENTATIVE"
    assert lib.classify("Hanger Crew")["sector_id"] == lib.GENERAL


# ------------------------------------------------------------------ template structure

def test_exactly_seven_scenes_in_the_fixed_order():
    for sid in lib.sectors():
        plan = _plan(sector=sid)
        assert [s["kind"] for s in plan["scenes"]] == SEVEN, sid
        # Phase 0 and 1 together in scene 2; Phases 2-5 one each; Phase 6 with the conclusion in scene 7
        assert [s.get("phase_number") for s in plan["scenes"]] == [None, 0, 2, 3, 4, 5, 6], sid
        assert plan["scenes"][1]["phase_numbers"] == [0, 1]
        assert "this is the transformation nebula enables" in plan["scenes"][-1]["narration"].lower()
        # one continuous journey: every level ends at a gateway into the next
        assert all(s["transition_out"]["type"] == "gateway" for s in plan["scenes"][:-1])
        assert plan["scenes"][-1]["transition_out"]["type"] == "none"


def test_every_scene_narration_is_20_to_25_seconds_and_the_film_under_three_minutes():
    from app.services.presentation_director.master_template import spoken_seconds

    for sid in lib.sectors():
        for sub in [None, *(lib.sector(sid).get("subsectors") or {})]:
            plan = _plan(sector=sid, sub=sub)
            secs = [spoken_seconds(s["narration"]) for s in plan["scenes"]]
            assert all(20.0 <= x <= 25.0 for x in secs), (sid, sub, [round(x, 1) for x in secs])
            assert sum(secs) < 180, (sid, sub, sum(secs))


def test_every_listed_company_maps_to_its_subsector_playbook():
    pb = lib.playbooks()
    assert len(pb) == 58
    for sid, S in lib.sectors().items():
        for key in S.get("subsectors") or {}:
            m = lib.playbook_mapping(sid, key)
            assert m and m["match"] in ("exact", "grouped", "closest", "none"), (sid, key)
            assert all(i in pb for i in m["playbooks"]), (sid, key)
            assert m["match"] in ("exact", "grouped") or m.get("note"), (sid, key)  # gaps are flagged
    no_pb = [r for r in lib.classification_rows() if not lib.playbooks_for(r["sector_id"], r.get("subsector"), r["name"])]
    assert all(r["sector_id"] == lib.GENERAL or r.get("subsector") == "other_manufacturing" for r in no_pb)
    # sub-sector specific: different manufacturing sub-sectors get different stories
    assert lib.playbooks_for("manufacturing", "pumps")[0]["id"] == "3.6"
    assert lib.playbooks_for("manufacturing", "textiles")[0]["id"] == "3.2"
    assert lib.playbooks_for("manufacturing", "machining")[0]["id"] == "3.3"
    r = lib.classify("Visvasa Logistics and Industrial Parks LLP")
    assert lib.playbooks_for(r["sector_id"], r["subsector"], r["name"])[0]["id"] == "7.2"


def test_scene_one_uses_the_playbook_pain_as_industry_context():
    plan = _plan("Alpha Works", "manufacturing", "textiles")
    s1 = plan["scenes"][0]
    pb = lib.playbooks()["3.2"]
    assert s1["payload"]["pain"] == pb["pain"] and s1["payload"]["papers"] == pb["unstructured"][:8]
    assert "a common challenge looks like this" in s1["narration"]
    assert "not confirmed" in s1["payload"]["pain_tag"]
    kn = plan["scenes"][2]
    assert kn["payload"]["fields"] == pb["structured"][:10] and kn["payload"]["sources"] == pb["unstructured"][:8]


def test_same_subsector_gets_identical_sector_content_for_different_companies():
    a = _plan("Alpha Works", "manufacturing", "pumps")
    b = _plan("Beta Industries", "manufacturing", "pumps")
    for x, y in list(zip(a["scenes"], b["scenes"]))[1:-1]:
        assert x["narration"] == y["narration"], x["kind"]
        assert "Alpha" not in x["narration"]


def test_every_plan_passes_cinematic_qa():
    for sid in lib.sectors():
        for sub in [None, *(lib.sector(sid).get("subsectors") or {})]:
            plan = _plan(sector=sid, sub=sub)
            assert review_plan(plan, CompanyFacts(company_id="t", name="Test Co"))["passed"], (sid, sub)
            assert "ECI" not in " ".join(s["narration"] for s in plan["scenes"])  # spoken as E C I


def test_voice_commands_and_names_are_interpreted_locally():
    from app.services.local_speech import interpret

    assert interpret("Continue.")["intent"] == "next"
    assert interpret("Go back")["intent"] == "back"
    assert interpret("Yes")["intent"] == "confirm"
    assert interpret("Show LG.") == {"intent": "company", "query": "lg"}
    assert interpret("We are from Kanini.")["query"] == "kanini"


# ------------------------------------------------------------------ fallback cases

def test_case_a_verified_company_shows_its_verified_description():
    f = CompanyFacts(company_id="t", name="Acme Pumps", identity_verified=True,
                     overview="Acme Pumps makes submersible pumps in Coimbatore. More text.",
                     products=[{"name": "Submersible pumps", "description": "", "category": ""}])
    plan = build_master_plan({"id": "t", "name": "Acme Pumps", "listed": True}, "manufacturing", "pumps", facts=f, row=None)
    assert plan["company"]["case"] == "A"
    prof = plan["scenes"][0]
    assert prof["evidence_level"] == "VERIFIED" and "submersible pumps" in prof["narration"].lower()
    assert prof["payload"]["products"] == ["Submersible pumps"]


def test_case_b_name_only_shows_no_invented_activities():
    row = lib.classify("CRI Pumps")
    plan = build_master_plan({"id": "t", "name": "CRI Pumps", "listed": True}, facts=None, row=row)
    assert plan["company"]["case"] == "B"
    prof = plan["scenes"][0]
    assert prof["evidence_level"] == "CLASSIFIED" and "will not describe them" in prof["narration"]
    assert prof["payload"]["products"] == [] and not prof["payload"]["detail"]


def test_tentative_company_is_never_shown_with_company_details():
    row = lib.classify("Nexora Careers and Global Education")
    f = CompanyFacts(company_id="t", name="Nexora", identity_verified=True, overview="Nexora distributes technology.")
    plan = build_master_plan({"id": "t", "name": "Nexora Careers and Global Education", "listed": True}, facts=f, row=row)
    assert plan["company"]["case"] == "B"
    assert plan["scenes"][0]["evidence_level"] == "TENTATIVE"
    assert "distributes" not in " ".join(s["narration"] for s in plan["scenes"])


def test_identity_check_company_is_not_greeted_as_an_organisation():
    row = lib.classify("Meiyappan Mohan")
    plan = build_master_plan({"id": "t", "name": "Meiyappan Mohan", "listed": True}, facts=None, row=row)
    assert not plan["scenes"][0]["narration"].startswith("Welcome, Meiyappan")
    assert "confirm which organisation" in plan["scenes"][0]["narration"]


def test_case_c_unknown_company_gets_generic_welcome_and_sector_content():
    plan = build_master_plan({"id": "", "name": "", "listed": False}, "agri", "farming", chosen_by_visitor=True)
    assert plan["company"]["case"] == "C"
    assert plan["scenes"][0]["narration"].startswith("Welcome to Nebula KnowLab")
    assert plan["scenes"][0]["evidence_level"] == "SECTOR_LEVEL"


def test_followup_payload_supports_discovery_recommendation_and_references():
    fu = _plan(sector="it-saas")["followup"]
    assert fu["question"] == "Which of these challenges is most relevant to your organisation?"
    assert len(fu["clusters"]) == len(lib.sector("it-saas")["pain_points"])
    assert all(c["recommendation"]["dependencies"] for c in fu["clusters"])
    assert fu["references"] and "do not prove" in fu["reference_note"]
    assert lib.match_pain_point("it-saas", "our support tickets keep piling up")


# ------------------------------------------------------------------ API: instant build for every entry route

@pytest.mark.parametrize("name, expect_case", [("CRI Pumps", None), ("Hanger Crew", "needs_sector"), ("Zzyzx Nowhere Ltd", "needs_sector")])
def test_prepare_endpoint_is_immediate_and_asks_for_a_sector_when_unknown(name, expect_case):
    sid = client.post("/api/v1/visitor/session/start", json={}).json()["session_id"]
    res = client.get("/api/v1/visitor/company/resolve", params={"q": name}).json()
    comp = res.get("company") or {}
    client.post("/api/v1/visitor/company/confirm", json={"session_id": sid, "company_id": comp.get("id"), "company_name": comp.get("display_name") or name})
    t = time.time()
    p = client.post("/api/v1/visitor/presentation/prepare", json={"session_id": sid}).json()
    if expect_case == "needs_sector":
        assert p["needs_sector"] and p["sectors"]
        t = time.time()
        p = client.post("/api/v1/visitor/presentation/prepare", json={"session_id": sid, "sector_id": "agri", "subsector": "farming"}).json()
    assert p["ready"] and p["qa_passed"]
    assert time.time() - t < 3.0  # no generation at arrival: library + cached facts only
    tl = client.get(f"/api/v1/visitor/film-timeline/{sid}").json()
    assert tl["plan"]["template"] == "master" and len(tl["scenes"]) == len(tl["plan"]["scenes"])


def test_sector_catalogue_endpoint():
    secs = client.get("/api/v1/visitor/sectors").json()["sectors"]
    ids = {s["id"] for s in secs}
    assert {"manufacturing", "tic", "mining", "professional-services"} <= ids and lib.GENERAL not in ids
    bad = client.post("/api/v1/visitor/presentation/prepare", json={"session_id": client.post("/api/v1/visitor/session/start", json={}).json()["session_id"], "sector_id": "nope"})
    assert bad.status_code == 400
