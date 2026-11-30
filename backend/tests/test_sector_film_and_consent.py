"""Industry films use only official site content; consent is never assumed; narration pace is one setting."""
import os
import re
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.schemas.visitor import VisitorLeadRequest  # noqa: E402
from app.services.kokoro_tts_service import DEFAULT_SPEED, kokoro_tts_service  # noqa: E402
from app.services.lead_service import lead_service  # noqa: E402
from app.services.presentation_director import nebula_site, sector_film  # noqa: E402

DOMAINS = [dict(id=i, name=n, short=s) for i, n, s in [
    ("manufacturing", "Manufacturing, Engineering & EPC", "Plants."), ("it-saas", "Financial Services, FinTech & IT", "Banks."),
    ("healthcare", "Healthcare & Medtech", "Clinics."), ("agri", "Agriculture and Agri-tech", "Farms."),
    ("logistics", "Logistics, Supply Chain & Fleet", "Fleets."), ("hospitality", "Hospitality, F&B & Retail", "Hotels."),
    ("agencies", "Sales Agencies, Traders & Enterprise Sales", "Sales."), ("education", "Education and Research Institutions", "Schools."),
    ("marketing", "Marketing Communications and Digital Media Agencies", "Ad, PR, content and digital media agencies."), ("other", "Other", "General."),
]]


@pytest.mark.parametrize("domain", DOMAINS, ids=lambda d: d["id"])
def test_sector_plan_is_official_content(domain):
    plan = sector_film.sector_plan(domain)
    kinds = [s["kind"] for s in plan["scenes"]]
    assert kinds[0] == "sector_open" and kinds[-1] == "sector_close" and 3 <= len(kinds) <= 5
    site = nebula_site.sector(domain["id"]) or {}
    sols = next((s["payload"]["solutions"] for s in plan["scenes"] if s["kind"] == "sector_solutions"), [])
    assert [x["title"] for x in sols] == [x["title"] for x in (site.get("solutions") or [])[:5]]
    said = " ".join(s["narration"] for s in plan["scenes"])
    assert "%" not in said and not re.search(r"\b\d+\s?(ms|percent|hours saved)\b", said)
    assert all(s["narration"].strip() and s["scene_id"] for s in plan["scenes"])


def test_unknown_sector_has_no_film():
    assert sector_film.sector_plan(dict(id="nope", name="Nope")) is None


def test_consent_is_never_assumed(tmp_path, monkeypatch):
    monkeypatch.setattr(lead_service, "leads_dir", str(tmp_path))
    req = VisitorLeadRequest(session_id="s", visitor_name="A", company_name="B", email="a@example.com")
    assert req.consent_given is False
    with pytest.raises(ValueError):
        lead_service.record_lead(req)
    assert os.listdir(tmp_path) == []  # nothing stored without consent


def test_request_is_received_not_scheduled(tmp_path, monkeypatch):
    monkeypatch.setattr(lead_service, "leads_dir", str(tmp_path))
    r = lead_service.record_lead(VisitorLeadRequest(session_id="s", visitor_name="A", company_name="B", email="a@example.com", consent_given=True))
    assert r.recorded and r.follow_up_requested and not r.follow_up_scheduled
    assert "received" in r.message and "scheduled" not in r.message.lower() and len(os.listdir(tmp_path)) == 1


def test_feedback_needs_no_consent(tmp_path, monkeypatch):
    from app.schemas.visitor import VisitorFeedbackRequest

    monkeypatch.setattr(lead_service, "feedback_dir", str(tmp_path))
    assert lead_service.record_feedback(VisitorFeedbackRequest(session_id="s", overall_rating=5, interest_level="high")).recorded


def test_one_narration_pace():
    assert kokoro_tts_service.default_speed == DEFAULT_SPEED and 1.08 < DEFAULT_SPEED <= 1.2
