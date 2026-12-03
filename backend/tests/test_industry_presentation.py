"""Explore Industries: one eight-chapter framework for every industry, sector and sub-sector (66 combinations), filled
only from the sector library, its playbooks and the official NEBULA site; the visitor's company name personalises the
wording and is never the subject of a claim."""
import json

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import industry_presentation as ip
from app.services import sector_library as lib

COMBOS = ip.combinations()
CHAPTERS = ["intro", "operations", "challenges", "opportunities", "solutions", "visualization", "impact", "closing"]


def test_ten_industries_and_every_library_combination():
    cat = ip.catalogue()
    assert len(cat) == 10 and [c["id"] for c in cat] == ip.SITE_ORDER
    assert len(COMBOS) == 66
    expected = {(s, None) for s in lib.sectors()} | {(s, k) for s, S in lib.sectors().items() for k in (S.get("subsectors") or {})}
    assert set(COMBOS) == expected


@pytest.mark.parametrize("sid,sub", COMBOS)
def test_same_eight_chapters_with_content_from_the_library(sid, sub):
    d = ip.build(sid, sub)
    assert [c["id"] for c in d["chapters"]] == CHAPTERS
    S = lib.sector(sid)
    ch = {c["id"]: c for c in d["chapters"]}
    assert ch["intro"]["lead"]
    assert ch["operations"]["flow"] and all(w["name"] for w in ch["operations"]["flow"])
    titles = {p["title"] for p in S["pain_points"]}
    assert ch["challenges"]["items"] and {x["title"] for x in ch["challenges"]["items"]} <= titles
    assert all(x["how"] or x["offer"] for x in ch["solutions"]["items"])
    assert ch["visualization"]["before"] and ch["visualization"]["after"]
    assert all(x["potential"] for x in ch["impact"]["items"])
    assert "not verified" in ch["impact"]["note"]
    # no other sector's factory language
    if sid != "manufacturing":
        assert "factory" not in json.dumps(d).lower()


def test_subsector_examples_come_first():
    d = ip.build("healthcare", "hospitals")
    first = d["chapters"][2]["items"][0]
    assert first["example"] == lib.subsector("healthcare", "hospitals")["examples"][first["id"]]


def test_company_name_only_personalises():
    a = ip.build("manufacturing", "pumps", "ABC Industries")
    b = ip.build("manufacturing", "pumps")
    assert a["chapters"][0]["company"] == "ABC Industries"
    assert "not confirmed problems of ABC Industries" in a["chapters"][2]["note"]
    assert a["chapters"][7]["title"] == "Where ABC Industries could start"
    # the industry content itself is the same with or without a name (only the labels address the company)
    A = {c["id"]: c for c in a["chapters"]}
    B = {c["id"]: c for c in b["chapters"]}
    for cid in ("operations", "opportunities", "solutions", "visualization"):
        assert A[cid] == B[cid], cid
    assert A["challenges"]["items"] == B["challenges"]["items"]
    assert A["impact"]["items"] == B["impact"]["items"]


def test_limitations_are_reported_not_filled_in():
    assert any("No pain-point playbook" in l for l in ip.build("manufacturing", "other_manufacturing")["limitations"])
    assert any("closest playbook" in l for l in ip.build("manufacturing", "printing")["limitations"])
    assert any("no solution areas" in l for l in ip.build("tic", "tic")["limitations"])
    assert not ip.build("healthcare", "hospitals")["limitations"]


def test_api():
    c = TestClient(app)
    assert len(c.get("/api/v1/visitor/industries").json()["industries"]) == 10
    r = c.get("/api/v1/visitor/industry-presentation", params={"sector": "logistics", "subsector": "warehousing", "company": "ABC"})
    assert r.status_code == 200 and r.json()["company"] == "ABC"
    assert c.get("/api/v1/visitor/industry-presentation", params={"sector": "nope"}).status_code == 404
    assert c.get("/api/v1/visitor/industry-presentation", params={"sector": "healthcare", "subsector": "nope"}).status_code == 404
