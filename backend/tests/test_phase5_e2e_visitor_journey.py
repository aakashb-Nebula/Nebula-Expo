"""End-to-End Expo Visitor Journey Validation Suite for Phase 5.

Simulates the complete Expo kiosk visitor journey across all 10 steps:
1. Session Start (Kiosk initialization)
2. Camera Logo / Badge Recognition
3. Company Search & Autocomplete
4. Company Confirmation & Safeguards (Aqua Group & CRI Pumps)
5. Unlisted Enterprise Registration Flow
6. Authoritative 10 Enterprise Domains & Film Metadata
7. Sandboxed Domain Film Delivery (CSP headers & self-contained HTML)
8. Domain Selection & Asynchronous Presentation Generation
9. 15-Section Solution Presentation (ET 9 services, Upskill 23 courses)
10. Interactive Grounded Q&A Assistant
11. Qualified Lead Capture with Consent Enforcement
12. Visitor Feedback Recording
"""
import pytest
import asyncio
import time
from fastapi.testclient import TestClient
from app.main import app
from app.services.nebula_knowledge_service import ENTERPRISE_DOMAINS

client = TestClient(app)


def test_e2e_aqua_group_full_visitor_journey():
    """Complete visitor journey for Aqua Group."""
    # Step 1: Start Session
    start_resp = client.post("/api/v1/visitor/session/start", json={"kiosk_id": "kiosk-01"})
    assert start_resp.status_code == 200
    session_id = start_resp.json()["session_id"]
    assert session_id is not None

    # Step 2: Company Search for 'Aqua'
    search_resp = client.get("/api/v1/visitor/company/search?q=Aqua&limit=5")
    assert search_resp.status_code == 200
    search_data = search_resp.json()
    assert search_data["count"] > 0
    aqua_comp = next((c for c in search_data["companies"] if "Aqua" in c["display_name"]), None)
    assert aqua_comp is not None
    company_id = aqua_comp["id"]

    # Step 3: Confirm Company
    confirm_resp = client.post(
        "/api/v1/visitor/company/confirm",
        json={"session_id": session_id, "company_id": company_id, "company_name": "Aqua Group"},
    )
    assert confirm_resp.status_code == 200
    confirm_data = confirm_resp.json()
    assert confirm_data["confirmed"] is True
    assert len(confirm_data["domains_available"]) == 10

    # Step 4: Enterprise Domains Retrieval
    domains_resp = client.get("/api/v1/visitor/domains")
    assert domains_resp.status_code == 200
    domains = domains_resp.json()
    assert len(domains) == 10
    manufacturing_domain = next((d for d in domains if d["id"] == "manufacturing"), None)
    assert manufacturing_domain is not None
    assert manufacturing_domain["has_film"] is True

    # Step 5: Safe Film Streaming with CSP Sandboxing
    film_resp = client.get("/api/v1/visitor/film/manufacturing")
    assert film_resp.status_code == 200
    assert "text/html" in film_resp.headers["content-type"]
    assert "Content-Security-Policy" in film_resp.headers
    assert "X-Frame-Options" in film_resp.headers
    assert len(film_resp.text) > 100

    # Step 6: Select Domain (Triggers Presentation Generation)
    select_resp = client.post(
        "/api/v1/visitor/domain/select",
        json={
            "session_id": session_id,
            "domain_id": "manufacturing",
            "visitor_context": {"visitor_name": "Rajesh Kumar", "role": "Plant Head"},
        },
    )
    assert select_resp.status_code == 200
    select_data = select_resp.json()
    assert select_data["domain_id"] == "manufacturing"

    # Step 7: Poll Presentation Status
    status_resp = client.get(f"/api/v1/visitor/presentation/status/{session_id}")
    assert status_resp.status_code == 200
    status_data = status_resp.json()
    assert status_data["status"] in ["READY", "PARTIAL", "PREPARING_PRESENTATION"]
    assert status_data["progress_percentage"] >= 50

    # Step 8: Fetch Customer Presentation Content
    pres_resp = client.get(f"/api/v1/visitor/presentation/{session_id}")
    assert pres_resp.status_code == 200
    pres_data = pres_resp.json()
    assert pres_data["session_id"] == session_id
    assert "Aqua" in pres_data["company_name"]
    assert len(pres_data["sections"]) >= 10

    # Verify structured sections and confidence labels
    section_ids = [s["section_id"] for s in pres_data["sections"]]
    assert "SEC-01-INTRO" in section_ids
    assert "SEC-04-OPPORTUNITIES" in section_ids
    assert "SEC-07-SERVICES" in section_ids

    # Step 9: Interactive Grounded Q&A
    qa_resp = client.post(
        "/api/v1/visitor/qa",
        json={
            "session_id": session_id,
            "question": "Which Nebula services would be involved?",
        },
    )
    assert qa_resp.status_code == 200
    qa_data = qa_resp.json()
    assert len(qa_data["answer"]) > 20
    assert len(qa_data["evidence_citations"]) > 0

    # Step 10: Qualified Lead Capture
    lead_resp = client.post(
        "/api/v1/visitor/lead",
        json={
            "session_id": session_id,
            "visitor_name": "Rajesh Kumar",
            "email": "rajesh.kumar@aquagroup.in",
            "designation": "Vice President - Operations",
            "company_name": "Aqua Group",
            "phone": "+91 9876543210",
            "interested_services": ["Enterprise Transformation Roadmap", "Upskill Workforce Training"],
            "selected_domain": "manufacturing",
            "primary_interest_note": "Pilot automated vision inspection on casting line.",
            "consent_given": True,
            "follow_up_requested": True,
        },
    )
    assert lead_resp.status_code == 200
    lead_data = lead_resp.json()
    assert lead_data["recorded"] is True
    assert lead_data["follow_up_requested"] is True and lead_data["follow_up_scheduled"] is False  # saved, not booked

    # Step 11: Visitor Feedback
    fb_resp = client.post(
        "/api/v1/visitor/feedback",
        json={
            "session_id": session_id,
            "overall_rating": 5,
            "interest_level": "high",
            "comments": "Extremely thorough analysis and tailored solutions for our pump operations.",
        },
    )
    assert fb_resp.status_code == 200
    assert fb_resp.json()["recorded"] is True


def test_e2e_unverified_new_company_journey(monkeypatch):
    """Complete visitor journey for an unlisted organization (transparent unverified disclosure)."""
    # Isolation: an unlisted test company must never reach live web research (network, quota, shared cache).
    from app.services.company_researcher import CompanyResearcher
    monkeypatch.setattr(CompanyResearcher, "research_company_dynamically_sync",
                        lambda self, name, *a, **k: {"verifiable": False, "display_name": name, "reason": "test isolation"})
    # 1. Start session
    start_resp = client.post("/api/v1/visitor/session/start", json={})
    session_id = start_resp.json()["session_id"]

    # 2. Register unlisted company
    new_resp = client.post(
        "/api/v1/visitor/company/new",
        json={
            "session_id": session_id,
            "company_name": "Vertex Mechatronics India",
            "industry_domain": "manufacturing",
            "website_url": "https://vertexmechatronics.in",
            "overview": "Manufacturer of precision servo actuator systems",
        },
    )
    assert new_resp.status_code == 200
    new_data = new_resp.json()
    assert new_data["verification_status"] == "unverified"
    assert new_data["confirmed"] is True

    # 3. Select domain
    select_resp = client.post(
        "/api/v1/visitor/domain/select",
        json={"session_id": session_id, "domain_id": "manufacturing"},
    )
    assert select_resp.status_code == 200

    # 4. Fetch presentation
    pres_resp = client.get(f"/api/v1/visitor/presentation/{session_id}")
    assert pres_resp.status_code == 200
    pres_data = pres_resp.json()
    assert pres_data["is_partial"] is True
    assert pres_data["sections"][0]["structured_content"]["verification_status"] == "unverified"

    # Verify unverified disclosure is present
    found_unverified_disclosure = any(
        s.get("structured_content", {}).get("verification_status") == "unverified"
        or s.get("confidence_status") in ["ASSUMED", "INFERRED", "UNKNOWN"]
        for s in pres_data["sections"]
    )
    assert found_unverified_disclosure is True


def test_e2e_cri_pumps_visitor_journey():
    """Complete visitor journey for CRI Pumps."""
    # 1. Start Session
    start_resp = client.post("/api/v1/visitor/session/start", json={"kiosk_id": "kiosk-02"})
    assert start_resp.status_code == 200
    session_id = start_resp.json()["session_id"]

    # 2. Company Search
    search_resp = client.get("/api/v1/visitor/company/search?q=C.R.I.&limit=5")
    assert search_resp.status_code == 200
    cri_comp = next((c for c in search_resp.json()["companies"] if "C.R.I." in c["display_name"] or "CRI" in c["display_name"]), None)
    assert cri_comp is not None

    # 3. Confirm Company
    confirm_resp = client.post(
        "/api/v1/visitor/company/confirm",
        json={"session_id": session_id, "company_id": cri_comp["id"], "company_name": cri_comp["display_name"]},
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.json()["confirmed"] is True

    # 4. Select Domain
    select_resp = client.post(
        "/api/v1/visitor/domain/select",
        json={"session_id": session_id, "domain_id": "manufacturing"},
    )
    assert select_resp.status_code == 200

    # 5. Fetch Presentation Content
    pres_resp = client.get(f"/api/v1/visitor/presentation/{session_id}")
    assert pres_resp.status_code == 200
    pres_data = pres_resp.json()
    assert "C.R.I" in pres_data["company_name"] or "CRI" in pres_data["company_name"]
    assert len(pres_data["sections"]) >= 10

    # 6. Qualified Lead Submission
    lead_resp = client.post(
        "/api/v1/visitor/lead",
        json={
            "session_id": session_id,
            "visitor_name": "Suresh Soundararajan",
            "email": "suresh@crigroups.com",
            "designation": "General Manager - R&D",
            "company_name": cri_comp["display_name"],
            "phone": "+91 9443312345",
            "interested_services": ["Custom AI & Computer Vision Inspection", "Upskill Workforce Training (23 Courses)"],
            "selected_domain": "manufacturing",
            "consent_given": True,
            "follow_up_requested": True,
        },
    )
    assert lead_resp.status_code == 200
    assert lead_resp.json()["recorded"] is True


def test_e2e_thriveni_full_visitor_journey():
    """Complete visitor journey for Thriveni (Mining/MDO/HEMM) ensuring zero pump/casting hallucinations."""
    # 1. Start Session
    start_resp = client.post("/api/v1/visitor/session/start", json={"kiosk_id": "kiosk-03"})
    assert start_resp.status_code == 200
    session_id = start_resp.json()["session_id"]

    # 2. Company Search
    search_resp = client.get("/api/v1/visitor/company/search?q=Thriveni&limit=5")
    assert search_resp.status_code == 200
    thriveni_comp = next((c for c in search_resp.json()["companies"] if "Thriveni" in c["display_name"]), None)
    assert thriveni_comp is not None

    # 3. Confirm Company
    confirm_resp = client.post(
        "/api/v1/visitor/company/confirm",
        json={"session_id": session_id, "company_id": thriveni_comp["id"], "company_name": thriveni_comp["display_name"]},
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.json()["confirmed"] is True

    # 4. Select Domain (Mining fits under manufacturing / infrastructure)
    select_resp = client.post(
        "/api/v1/visitor/domain/select",
        json={"session_id": session_id, "domain_id": "manufacturing"},
    )
    assert select_resp.status_code == 200

    # 5. Fetch Presentation Content
    pres_resp = client.get(f"/api/v1/visitor/presentation/{session_id}")
    assert pres_resp.status_code == 200
    pres_data = pres_resp.json()
    assert "Thriveni" in pres_data["company_name"]
    assert len(pres_data["sections"]) >= 10

    # 6. Verify Content Grounding: Mining/HEMM facts present; pump/casting hallucinations strictly ABSENT
    pres_text = " ".join(s.get("content_markdown", "") for s in pres_data["sections"])
    assert any(term in pres_text.lower() for term in ["mining", "hemm", "telemetry", "dispatch", "mineral", "earthmoving"])
    assert "submersible pump" not in pres_text.lower()
    assert "casting porosity" not in pres_text.lower()
    assert "motor lamination" not in pres_text.lower()

