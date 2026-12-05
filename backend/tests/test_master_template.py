"""Master presentation template: sector library, classification, fallback cases, phases and the instant build."""
import json
import re
import time

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import sector_library as lib
from app.services.presentation_director.facts import CompanyFacts
from app.services.presentation_director.master_template import REFERENCE, STAGE_TITLES, build_master_plan, caption_track, words
from app.services.presentation_director.qa import review_plan

client = TestClient(app)
SIX = ["welcome_foundation", "phase1_foundation", "knowledge_flow", "phase3_assistant", "phase4_agents", "phase5_operations",
       "simulation_finale"]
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

def test_exactly_six_stages_in_the_fixed_order():
    for sid in lib.sectors():
        plan = _plan(sector=sid)
        assert plan["delivery"] == "captions"
        assert [s["kind"] for s in plan["scenes"]] == SIX, sid
        # Round 14: seven independent scenes: the laptop's Welcome + Phase 0, then Phases 1-6 one each
        assert [s.get("phase_number") for s in plan["scenes"]] == [0, 1, 2, 3, 4, 5, 6], sid
        assert plan["scenes"][0]["phase_numbers"] == [0] and plan["scenes"][1]["phase_numbers"] == [1]
        # Phase 6 is the factory AI layer for manufacturing; every other sector gets the site's own "Simulation" title
        assert [s["title"] for s in plan["scenes"]][:6] == STAGE_TITLES[0].split(" + ") + STAGE_TITLES[1:5]
        assert plan["scenes"][6]["title"] == ("The Factory AI Layer" if sid == "manufacturing" else "Simulation & Optimisation"), sid
        assert "this is the transformation nebula" in plan["scenes"][-1]["narration"].lower()
        # one continuous journey: every stage ends at a gateway into the next; the feedback form follows the last
        assert all(s["transition_out"]["type"] == "gateway" for s in plan["scenes"][:-1])
        assert plan["scenes"][-1]["transition_out"]["type"] == "none"


def test_stage_timing_gives_each_demonstration_time():
    plan = _plan(sector="manufacturing", sub="pumps")
    secs = [s["duration_hint"] for s in plan["scenes"]]
    assert secs == [26.0, 19.0, 27.0, 27.0, 27.0, 27.0, 27.0], secs  # Welcome + Phase 0, Phase 1, then 27 s each
    assert sum(secs) == 180.0 == plan["total_duration_hint"]  # 180 s, approved (configurable: FILM_*_SECONDS)
    for i, s in enumerate(plan["scenes"]):
        # the captions fill the stage between the conductor's lead-in and rest (filmConductor.ts leadOf / TAIL)
        lead = 0.3 if i == 0 else 0.85
        tail = 1.5 if i == len(plan["scenes"]) - 1 else 0.8
        assert abs(s["caption_window"] - (s["duration_hint"] - lead - tail)) < 0.01


def test_captions_are_timed_readable_and_follow_the_stage_beats():
    for sid in lib.sectors():
        for sub in [None, *(lib.sector(sid).get("subsectors") or {})]:
            plan = _plan(sector=sid, sub=sub)
            for s in plan["scenes"]:
                tr = caption_track(s, s["caption_window"])
                assert tr, (sid, sub, s["kind"])
                assert abs(tr[-1]["end"] - s["caption_window"]) < 0.05
                assert all(p["end"] - p["start"] >= 2.19 for p in tr), (sid, sub, s["kind"], [(p["text"], p["end"] - p["start"]) for p in tr])
                assert all(len(p["text"]) <= 130 for p in tr)
                # every caption word is on the track, in order, so the film keys its pictures to the captions
                said = " ".join(w["t"] for p in tr for w in p["words"])
                assert said == " ".join(b["text"] for b in s["captions"]).replace("  ", " ")
                # the first stage's two scenes key their pictures to both scenes' captions (one drawing timeline)
                both = " ".join(w["t"] for x in plan["scenes"][:2] for p in caption_track(x, x["caption_window"]) for w in p["words"])
                assert all(b["cue"] in (both if s["kind"] in ("welcome_foundation", "phase1_foundation") else said)
                           for b in s["payload"]["beats"])


def test_no_presentation_audio_is_recorded_for_caption_stages():
    sid = client.post("/api/v1/visitor/session/start", json={}).json()["session_id"]
    comp = client.get("/api/v1/visitor/company/resolve", params={"q": "CRI Pumps"}).json().get("company") or {}
    client.post("/api/v1/visitor/company/confirm", json={"session_id": sid, "company_id": comp.get("id"), "company_name": "CRI Pumps"})
    assert client.post("/api/v1/visitor/presentation/prepare", json={"session_id": sid}).json()["ready"]
    tl = client.get(f"/api/v1/visitor/film-timeline/{sid}").json()
    assert len(tl["scenes"]) == 7
    for sc in tl["scenes"]:
        assert sc["validation_status"] == "CAPTIONS" and not sc["audio_url"] and sc["phrases"]
    assert [sc["stage_seconds"] for sc in tl["scenes"]] == [26.0, 19.0, 27.0, 27.0, 27.0, 27.0, 27.0]


def test_reference_phase_content_is_used():
    plan = _plan(sector="manufacturing", sub="pumps")
    s = {x["kind"]: x for x in plan["scenes"]}
    text = lambda k: s[k]["narration"]  # noqa: E731
    # the reference's phase titles and lines are on screen (chapter titles and statements); captions explain the picture
    shown = lambda k: json.dumps(s[k]["payload"], ensure_ascii=False)  # noqa: E731
    lvl = s["welcome_foundation"]["payload"]["level"]
    assert lvl["p0"]["title"] == "Define AI goals." and lvl["p1"]["title"] == "Build the digital foundation."
    assert "AI hates process chaos" in shown("welcome_foundation")
    assert "The objective is business value, not AI adoption." in shown("welcome_foundation")
    # the five-year question is the on-screen headline (exact HTML wording); the caption does not repeat it verbatim
    assert s["welcome_foundation"]["payload"]["level"]["p0"]["question"] == "What should this business become in five years?"
    assert "What should this business become in five years?" not in text("welcome_foundation")
    assert "Every machine connected" in shown("knowledge_flow") and "machines" in text("knowledge_flow")
    assert all(d["ask"] and d["answer"] for d in s["phase3_assistant"]["payload"]["departments"])
    assert {a["approve"] for a in s["phase4_agents"]["payload"]["agents"][1:]} == {"Procurement", "Quality lead", "Planner"}
    assert s["phase5_operations"]["payload"]["network"][:2] == ["Production", "Maintenance"]
    assert s["welcome_foundation"]["payload"]["level"]["sources"] == REFERENCE[1]["sources"]
    assert s["knowledge_flow"]["title"] == "Create an Enterprise Knowledge Layer"
    assert s["knowledge_flow"]["payload"]["steps"][:3] == REFERENCE[2]["results"][:3]
    assert s["phase3_assistant"]["title"] == "Deploy Internal AI Assistants"
    assert "An assistant answers." in shown("phase3_assistant")
    assert [d["name"] for d in s["phase3_assistant"]["payload"]["departments"]] == ["Engineering", "Quality", "Procurement", "HR"]
    assert s["phase4_agents"]["title"] == "Agentic Workflows" and "a person approves" in text("phase4_agents")
    assert "A human still approves every critical action." in shown("phase4_agents")
    assert s["phase4_agents"]["payload"]["steps"] == REFERENCE[4]["agents"][0]["actions"]
    assert s["phase5_operations"]["title"] == "The Multi-Agent Centre" and "People decide." in shown("phase5_operations")
    assert len(s["phase5_operations"]["payload"]["agents"]) == 6
    assert s["simulation_finale"]["title"] == "The Factory AI Layer" and "NEBULA" in text("simulation_finale")
    assert [x["name"] for x in s["simulation_finale"]["payload"]["sims"]] == [a for a, _ in REFERENCE[6]["simulate"]]


def test_stage_one_shows_no_phase_two_documents_and_no_pain_claim():
    plan = _plan("Alpha Works", "manufacturing", "textiles")
    arrival = plan["scenes"][0]["payload"]["arrival"]
    pb = lib.playbooks()["3.2"]
    assert arrival["papers"] == [] and not arrival["pain"]  # the documents belong to stage 2
    kn = next(s for s in plan["scenes"] if s["kind"] == "knowledge_flow")
    assert kn["payload"]["fields"] == pb["structured"][:10] and kn["payload"]["sources"] == pb["unstructured"][:8]


def test_same_subsector_gets_identical_sector_content_for_different_companies():
    a = _plan("Alpha Works", "manufacturing", "pumps")
    b = _plan("Beta Industries", "manufacturing", "pumps")
    for x, y in list(zip(a["scenes"], b["scenes"]))[1:]:
        # the same content; the closing line addresses each company by its own name
        assert x["narration"].replace("Alpha Works", "X") == y["narration"].replace("Beta Industries", "X"), x["kind"]
        assert "Alpha" not in x["narration"] or x["kind"] == "simulation_finale"
    # stage 1's phase content is shared too; only the welcome differs
    la, lb = a["scenes"][0]["payload"]["level"], b["scenes"][0]["payload"]["level"]
    assert la == lb
    # the closing lock-up names the company; nothing else in the template changes
    assert a["scenes"][-1]["payload"]["name"] == "Alpha Works" and b["scenes"][-1]["payload"]["name"] == "Beta Industries"


def test_every_plan_passes_cinematic_qa():
    for sid in lib.sectors():
        for sub in [None, *(lib.sector(sid).get("subsectors") or {})]:
            plan = _plan(sector=sid, sub=sub)
            q = review_plan(plan, CompanyFacts(company_id="t", name="Test Co"))
            assert q["passed"], (sid, sub)
            assert not q["fixes"], (sid, sub, q["fixes"])  # nothing in the shared captions needs repairing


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
    assert prof["evidence_level"] == "VERIFIED" and "submersible pumps" in prof["payload"]["arrival"]["detail"].lower()
    assert prof["captions"][0]["text"].startswith("Welcome, Acme Pumps.")
    assert prof["payload"]["arrival"]["products"] == ["Submersible pumps"]


def test_case_b_name_only_shows_no_invented_activities():
    row = lib.classify("CRI Pumps")
    plan = build_master_plan({"id": "t", "name": "CRI Pumps", "listed": True}, facts=None, row=row)
    assert plan["company"]["case"] == "B"
    prof = plan["scenes"][0]
    assert prof["evidence_level"] == "CLASSIFIED" and prof["payload"]["arrival"]["status_tag"]
    assert prof["captions"][0]["text"] == "Welcome, CRI Pumps. Here is how ECI could work for you."
    assert prof["payload"]["arrival"]["products"] == [] and not prof["payload"]["arrival"]["detail"]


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
    assert "Meiyappan" not in plan["scenes"][0]["captions"][0]["text"]
    assert "industry context" in plan["scenes"][0]["captions"][0]["text"]
    assert "not yet identified" in plan["scenes"][0]["payload"]["arrival"]["status_tag"]


def test_case_c_unknown_company_gets_generic_welcome_and_sector_content():
    plan = build_master_plan({"id": "", "name": "", "listed": False}, "agri", "farming", chosen_by_visitor=True)
    assert plan["company"]["case"] == "C"
    assert plan["scenes"][0]["captions"][0]["text"] == "Welcome. What follows is industry context, not a claim about you."
    assert plan["scenes"][0]["evidence_level"] == "SECTOR_LEVEL"


def test_new_company_is_named_exactly_as_given_never_abbreviated():
    plan = build_master_plan({"id": "", "name": "LEAO Green Energy", "listed": False}, "manufacturing", None,
                             chosen_by_visitor=True)
    s1 = plan["scenes"][0]
    assert plan["company"]["case"] == "C" and plan["company"]["name"] == "LEAO Green Energy"
    assert s1["captions"][0]["text"] == "Welcome, LEAO Green Energy. Here is how ECI could work for you."
    assert s1["payload"]["arrival"]["name"] == "LEAO Green Energy" and not s1["payload"]["arrival"]["logo_url"]
    assert "not verified" in s1["payload"]["arrival"]["status_tag"]
    assert not re.search(r"\bLG\b", " ".join(s["narration"] for s in plan["scenes"]))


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


def test_captions_are_not_repeated_by_example_cards():
    plan = _plan(sector="manufacturing", sub="pumps")
    kinds = {s["kind"]: [b["id"] for b in s["captions"]] for s in plan["scenes"]}
    assert "example" not in kinds["phase3_assistant"] and "example" not in kinds["phase5_operations"]


def test_stage1_says_fewer_things_slowly():
    """Phase 0 and Phase 1 are 15 s each: three short statements each (who / what / goal; data / one platform / next),
    every one on screen long enough to read - less content, never faster playback."""
    from app.services.presentation_director.master_template import caption_track, caption_window
    for sector, sub in (("manufacturing", "pumps"), ("it-saas", None), ("agri", None), ("mining", None)):
        plan = _plan(sector=sector, sub=sub)
        st = plan["scenes"][0]
        assert [b["id"] for b in st["payload"]["level"]["beats"]] == ["p0", "what", "o1", "chaos", "lake", "s1"]
        for i in (0, 1):  # Round 14: Phase 0 (laptop) and Phase 1 (PC1) are their own scenes
            sc = plan["scenes"][i]
            track = caption_track(sc, caption_window(i, 7))
            assert min(p["end"] - p["start"] for p in track) >= 3.0, (sector, [(p["text"], p["end"] - p["start"]) for p in track])
            assert max(len(p["text"]) / (p["end"] - p["start"]) for p in track) <= 16.0
            assert len(track) <= 4

def test_non_factory_templates_keep_their_own_industry_in_stage1():
    plan = _plan(sector="it-saas")
    lvl = plan["scenes"][0]["payload"]["level"]
    assert lvl["processes"] and not {"Procurement", "Maintenance", "Engineering"} & set(lvl["processes"])
    assert lvl["platform"] == "Unified data platform"
    text = plan["scenes"][0]["narration"].lower()
    assert "factor" not in text and "industrial data lake" not in text and "downtime" not in text


def test_three_minute_structure_is_exact_for_every_template():
    """5 s welcome, Phase 0 from 5 s, Phase 1 from 20 s, stages 2-6 at 27 s: 170 s, every template, every caption
    readable (at least 3 s on screen, at most 17 characters a second) and keyed to its beat."""
    from app.services.presentation_director.master_template import FIRST_LEAD, LEAD
    for sid in lib.sectors():
        for sub in [None, *(lib.sector(sid).get("subsectors") or {})]:
            plan = _plan(sector=sid, sub=sub)
            assert sum(sc["duration_hint"] for sc in plan["scenes"]) == 180.0, (sid, sub)
            at = {}
            for i, lead in ((0, FIRST_LEAD), (1, LEAD)):
                sc = plan["scenes"][i]
                for p in caption_track(sc, sc["caption_window"]):
                    for b in sc["captions"]:
                        if p["text"] in b["text"] and b["id"] not in at:
                            at[b["id"]] = round(lead + p["start"], 2)
            # the Welcome opens the laptop's scene; Phase 0 follows the welcome line; Phase 1 opens PC1's scene
            assert at["greet"] == 0.3 and 3.0 < at["p0"] < 12.0 and at["chaos"] == 0.85, (sid, sub, at)
            s1 = plan["scenes"][0]
            assert [b["id"] for b in s1["payload"]["arrival"]["beats"]] == ["greet"]
            for i, sc in enumerate(plan["scenes"]):
                for p in caption_track(sc, sc["caption_window"]):
                    d = p["end"] - p["start"]
                    assert d >= 2.99 and len(p["text"]) / d <= 17.0, (sid, sub, i, p["text"], d)
                beats = {b["id"] for b in sc["payload"].get("beats", [])} | {b["id"] for b in sc["captions"]}
                sts = sc["payload"].get("statements") or sc["payload"].get("level", {}).get("statements") or []
                assert all(st["at"] in beats for st in sts), (sid, sub, i, [st["at"] for st in sts])
                assert all(len(st["a"]) + len(st["b"]) <= 36 for st in sts), (sid, sub, i)
            assert abs(LEAD - 0.85) < 1e-9


def test_mining_has_its_own_world_and_no_warehouse_content():
    plan = _plan(sector="mining")
    assert plan["direction"]["world"] == "mining"
    lvl = plan["scenes"][0]["payload"]["level"]
    assert "Fleet management" in lvl["sources"] and not {"TMS", "Warehouse records"} & set(lvl["sources"])
    assert not any("factor" in o.lower() for o in lvl["understand"])
    text = " ".join(s["narration"] for s in plan["scenes"]).lower()
    assert "warehouse" not in text and "manifest" not in text


def test_every_stage_has_on_screen_statements_keyed_to_its_beats():
    for sector in ("manufacturing", "it-saas", "mining", "logistics"):
        plan = _plan(sector=sector)
        for sc in plan["scenes"]:
            pl = sc["payload"].get("level", sc["payload"]) if sc["kind"] in ("welcome_foundation", "phase1_foundation") else sc["payload"]
            sts = pl["statements"]
            beats = {b["id"] for b in pl["beats"]} if pl.get("beats") else {b["id"] for b in sc["payload"]["beats"]}
            assert sts and all(st["at"] in beats for st in sts), (sector, sc["kind"])
            assert all(st["a"] and st["sub"] and len(st["sub"]) <= 110 for st in sts)
