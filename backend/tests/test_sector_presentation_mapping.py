"""Every sector / sub-sector gets its own presentation: the factory language of the reference is kept for manufacturing
only, assistants are named after the sector's own areas, a testing lab or trader that shares an industrial world's look
gets no shop-floor vocabulary, and no caption uses another sector's signature words (the audit script's rule)."""
import importlib.util
import json
import pathlib

import pytest

from app.services import sector_library as lib
from app.services.presentation_director.master_template import build_master_plan

ROOT = pathlib.Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("audit", ROOT / "scripts" / "audit_sector_presentations.py")
audit = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(audit)

COMBOS = [(sid, None) for sid in lib.sectors()] + [(sid, k) for sid, S in lib.sectors().items() for k in (S.get("subsectors") or {})]


def _plan(sid, sub, name="Test Organisation"):
    return build_master_plan({"name": name, "listed": False}, sector_id=sid, sub_key=sub, chosen_by_visitor=True)


@pytest.mark.parametrize("sid,sub", COMBOS)
def test_no_caption_uses_another_sectors_words(sid, sub):
    r = audit.audit_one(sid, sub, {})
    assert not r["foreign_words"], r["foreign_words"]


@pytest.mark.parametrize("sid,sub", COMBOS)
def test_factory_language_only_for_manufacturing(sid, sub):
    p = _plan(sid, sub)
    text = json.dumps(p["scenes"]).lower()
    if sid == "manufacturing" and p["direction"]["world"] in ("machining", "foundry", "fluid", "textile", "electrical", "construction"):
        return
    assert "factory" not in text, sid
    assert p["scenes"][-1]["title"] == "Simulation & Optimisation"
    assert p["scenes"][-1]["payload"]["stage_title"] == "Simulation & Optimisation"


@pytest.mark.parametrize("sid", ["healthcare", "education", "hospitality", "logistics", "tic", "agencies", "marketing"])
def test_assistants_are_the_sectors_own_areas(sid):
    p = _plan(sid, None)
    depts = [d["name"] for d in p["scenes"][3]["payload"]["departments"]]
    ops = [o.replace(" and ", " & ") for o in lib.sector(sid)["industry"]["operations"][:3]]
    assert depts[:3] == ops and depts[3] == "HR"
    assert "Engineering, quality, procurement" not in json.dumps(p["scenes"][3])


@pytest.mark.parametrize("sid,sub", [("tic", "tic"), ("agencies", "equipment_sales")])
def test_industrial_look_without_shop_floor_content(sid, sub):
    text = json.dumps(_plan(sid, sub))
    for w in ("Engineering drawing", "CNC", "abnormal vibration on a machine", "digital twin mirrors machines"):
        assert w not in text, w


def test_visitor_given_name_addresses_the_visitor_to_the_end():
    p = _plan("healthcare", "hospitals", "ABC Clinic")
    assert "ABC Clinic" in p["scenes"][0]["captions"][0]["text"]
    assert p["scenes"][6]["payload"]["name"] == "ABC Clinic"
    assert "for ABC Clinic" in p["scenes"][6]["captions"][-1]["text"]
    nameless = _plan("healthcare", "hospitals", "")
    assert nameless["scenes"][6]["payload"]["name"] == "Your organisation"


def test_every_combination_resolves_to_a_known_world_and_playbook_or_is_reported():
    rows = [audit.audit_one(sid, sub, {}) for sid, sub in COMBOS]
    no_playbook = sorted(f"{r['sector_id']}/{r['subsector']}" for r in rows if r["subsector"] and not r["playbooks"])
    assert no_playbook == ["manufacturing/other_manufacturing"]  # reported in docs/SECTOR_PRESENTATION_AUDIT.md
