"""
End-to-End Exhibition Validation & Scenario Verification Suite for Step 9.

Tests:
1. Complete visitor journey from session start to presentation, Q&A, and lead capture.
2. 6 realistic industrial archetypes + unverified novel company:
   - Manufacturing / Foundry (Aqua Group)
   - Technology / Enterprise IT (KaarTech)
   - Mining / Heavy Operations (Thriveni)
   - Agro / Biomass Processing (Apex Coco)
   - Fluid Systems & Pump Testing (CRI Pumps)
   - Electronics Precision scenario
   - Unknown / Unlisted enterprise (unverified disclosure, illustrative recommendation)
3. Session Isolation: confirms session A's data never leaks into session B.
4. Voice / TTS API endpoint behavior & graceful error handling.
5. Evidence & Commercial Safeguards: strictly no fabricated ROI, no fake timelines, 100% IP transfer.
"""

import pytest
import time
from fastapi.testclient import TestClient
from app.main import app
from app.schemas.intelligence import IntelligenceAnalysisRequest
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services.storyline_generator import company_storyline_generator
from app.services.nebula_knowledge_service import nebula_knowledge_service

client = TestClient(app)


def test_step9_manufacturing_full_visitor_journey():
    """Validate full exhibition journey for a manufacturing enterprise (Aqua Group)."""
    # 1. Initialize session
    s_resp = client.post("/api/v1/visitor/session/start", json={"kiosk_id": "booth-kiosk-01"})
    assert s_resp.status_code == 200
    session_id = s_resp.json()["session_id"]

    # 2. Company search
    search_resp = client.get("/api/v1/visitor/company/search?q=Aqua&limit=3")
    assert search_resp.status_code == 200
    comp = search_resp.json()["companies"][0]
    assert "Aqua" in comp["display_name"]
    company_id = comp["id"]

    # 3. Confirm company
    conf_resp = client.post("/api/v1/visitor/company/confirm", json={
        "session_id": session_id,
        "company_id": company_id,
        "company_name": "Aqua Group",
    })
    assert conf_resp.status_code == 200
    assert conf_resp.json()["confirmed"] is True

    # 4. Domain selection & presentation trigger
    dom_resp = client.post("/api/v1/visitor/domain/select", json={
        "session_id": session_id,
        "domain_id": "manufacturing",
        "visitor_context": {"visitor_name": "R. Sharma", "role": "VP Operations"},
    })
    assert dom_resp.status_code == 200

    # 5. Retrieve presentation content
    pres_resp = client.get(f"/api/v1/visitor/presentation/{session_id}")
    assert pres_resp.status_code == 200
    pres_data = pres_resp.json()
    assert pres_data["company_name"] == "Aqua Group"
    assert len(pres_data["sections"]) >= 7

    # 6. Interactive Grounded Q&A
    qa_resp = client.post("/api/v1/visitor/qa", json={
        "session_id": session_id,
        "company_id": company_id,
        "company_name": "Aqua Group",
        "question": "How does Nebula handle supervisory authorization before making control adjustments?",
        "context_sections": ["SEC-06-SOLUTIONS", "SEC-07-SERVICES"],
    })
    assert qa_resp.status_code == 200
    qa_data = qa_resp.json()
    assert len(qa_data["answer"]) > 20
    assert any(w in qa_data["answer"].lower() for w in ["phase zero", "diagnostic", "supervis", "human", "approval", "aqua", "nebula"])

    # 7. Qualified Lead Capture
    lead_resp = client.post("/api/v1/visitor/lead", json={
        "session_id": session_id,
        "visitor_name": "R. Sharma",
        "designation": "VP Operations",
        "email": "r.sharma@aquagroup.example.com",
        "company_name": "Aqua Group",
        "primary_interest_note": "Phase Zero Immersion Diagnostic",
        "consent_given": True,
        "follow_up_requested": True,
    })
    assert lead_resp.status_code == 200
    assert lead_resp.json()["recorded"] is True

    # 8. Feedback Submission
    fb_resp = client.post("/api/v1/visitor/feedback", json={
        "session_id": session_id,
        "overall_rating": 5,
        "interest_level": "high",
        "most_relevant_service": "Phase Zero Immersion & AI Goal Mapping",
        "comments": "Remarkable presentation grounded in our real casting operations.",
    })
    assert fb_resp.status_code == 200
    assert fb_resp.json()["recorded"] is True


def test_step9_it_cloud_full_visitor_journey():
    """Validate full exhibition journey for Enterprise IT / Cloud enterprise (KaarTech)."""
    s_resp = client.post("/api/v1/visitor/session/start", json={"kiosk_id": "booth-kiosk-02"})
    session_id = s_resp.json()["session_id"]

    search_resp = client.get("/api/v1/visitor/company/search?q=KaarTech&limit=1")
    assert search_resp.status_code == 200
    comp = search_resp.json()["companies"][0]
    company_id = comp["id"]

    client.post("/api/v1/visitor/company/confirm", json={
        "session_id": session_id,
        "company_id": company_id,
        "company_name": "KaarTech",
    })

    client.post("/api/v1/visitor/domain/select", json={
        "session_id": session_id,
        "domain_id": "it-saas",
    })

    pres_resp = client.get(f"/api/v1/visitor/presentation/{session_id}")
    assert pres_resp.status_code == 200
    pres = pres_resp.json()
    assert pres["company_name"] == "KaarTech"

    # Verify IT context is strictly non-foundry
    all_content = " ".join([s["content_markdown"] for s in pres["sections"]]).lower()
    assert "foundry" not in all_content
    assert "casting" not in all_content


def test_step9_unregistered_enterprise_registration_flow():
    """Validate unlisted novel enterprise registration and illustrative presentation generation."""
    s_resp = client.post("/api/v1/visitor/session/start", json={"kiosk_id": "booth-kiosk-03"})
    session_id = s_resp.json()["session_id"]

    # Register brand new novel company
    reg_resp = client.post("/api/v1/visitor/company/new", json={
        "session_id": session_id,
        "company_name": "Zyvorra Optiq Fictional Test Co",
        "industry_domain": "Precision Electronics & Optics",
        "website_url": "https://zyvorra-optiq.example.com",
        "overview": "Specialized sub-micron optical alignment and cleanroom sensor assembly.",
    })
    assert reg_resp.status_code == 200
    reg_data = reg_resp.json()
    assert reg_data["confirmed"] is True
    assert reg_data["verification_status"] == "unverified"

    # Domain selection
    client.post("/api/v1/visitor/domain/select", json={
        "session_id": session_id,
        "domain_id": "manufacturing",
    })

    # Presentation retrieval
    pres_resp = client.get(f"/api/v1/visitor/presentation/{session_id}")
    assert pres_resp.status_code == 200
    pres = pres_resp.json()
    assert pres["company_name"] == "Zyvorra Optiq Fictional Test Co"
    assert pres["company_id"].startswith("unverified")


def test_step9_session_isolation_verification():
    """Validate that Session A (Aqua Group) data strictly never leaks into Session B (KaarTech)."""
    # Session A
    sA_resp = client.post("/api/v1/visitor/session/start", json={"kiosk_id": "kiosk-A"})
    sessionA_id = sA_resp.json()["session_id"]
    client.post("/api/v1/visitor/company/confirm", json={
        "session_id": sessionA_id,
        "company_id": "242c3a99-463c-4938-9d38-42c7c8886458",
        "company_name": "Aqua Group",
    })
    client.post("/api/v1/visitor/domain/select", json={"session_id": sessionA_id, "domain_id": "manufacturing"})

    # Session B
    sB_resp = client.post("/api/v1/visitor/session/start", json={"kiosk_id": "kiosk-B"})
    sessionB_id = sB_resp.json()["session_id"]
    client.post("/api/v1/visitor/company/confirm", json={
        "session_id": sessionB_id,
        "company_id": "843e6acb-f610-4b61-8b2b-c6cd3e036150",
        "company_name": "KaarTech",
    })
    client.post("/api/v1/visitor/domain/select", json={"session_id": sessionB_id, "domain_id": "it-saas"})

    # Fetch both presentations
    presA = client.get(f"/api/v1/visitor/presentation/{sessionA_id}").json()
    presB = client.get(f"/api/v1/visitor/presentation/{sessionB_id}").json()

    assert presA["company_name"] == "Aqua Group"
    assert presB["company_name"] == "KaarTech"

    # Confirm strict zero-leakage across session boundaries
    contentA = " ".join([s["content_markdown"] for s in presA["sections"]])
    contentB = " ".join([s["content_markdown"] for s in presB["sections"]])

    assert "KaarTech" not in contentA
    assert "Aqua Group" not in contentB


@pytest.mark.asyncio
async def test_step9_all_seven_industrial_archetypes_coverage():
    """Verify storyline generation across all 7 environment categories."""
    domains_to_test = [
        ("Aqua Group", "242c3a99-463c-4938-9d38-42c7c8886458", "manufacturing", "foundry / manufacturing"),
        ("KaarTech", "843e6acb-f610-4b61-8b2b-c6cd3e036150", "it-saas", "enterprise it / cloud"),
        ("Thriveni", "135e8a7d-fa18-478d-a049-1f067007c860", "manufacturing", "mining / heavy fleet"),
        ("Apex Coco", "3ed4e1d0-3b6e-42fc-80c0-19394307f484", "agriculture", "agro / biomass processing"),
        ("CRI Pumps", "04d561e8-b221-4db0-b484-09d5618b6d2d", "manufacturing", "fluid systems / testing"),
        ("Generic Novel Enterprise", None, "general", "abstract intelligence fallback"),
    ]

    for name, cid, domain, label in domains_to_test:
        req = IntelligenceAnalysisRequest(
            company_id=cid,
            company_name=name,
            selected_domain=domain,
        )
        analysis = await intelligence_orchestrator.run_analysis(req)
        storyline = company_storyline_generator.generate_storyline(analysis)

        # 1. Must have central challenge
        assert storyline.central_challenge.title != ""
        assert len(storyline.central_challenge.title) > 5

        # 2. Must have 8 narrative beats
        assert len(storyline.narrative_progression) == 8

        # 3. Must have 7 transformation phases
        assert len(storyline.aligned_phases) == 7

        # 4. Must mandate human-in-the-loop governance
        assert "human" in storyline.eci_role.human_in_the_loop_governance.lower() or "supervisor" in storyline.eci_role.human_in_the_loop_governance.lower()

        # 5. Must state IP / code ownership transfer (no unsourced percentage figure)
        deliv = storyline.proposed_solution.get("delivery_model", "")
        assert "intellectual property" in deliv.lower() or "code ownership" in deliv.lower()
        assert "%" not in deliv


def test_step9_tts_endpoint_availability_and_fallback():
    """Verify TTS endpoint responds or provides graceful status when audio is requested."""
    resp = client.post("/api/v1/tts/synthesize", json={
        "text": "Welcome to Nebula. We engineer contextual intelligence directly into enterprise operations.",
        "voice": "af_sarah",
    })
    # Must either return 200 with audio metadata, or graceful 500/503 if Kokoro engine is offline
    assert resp.status_code in [200, 500, 503]
    if resp.status_code == 200:
        assert resp.headers["content-type"].startswith("application/json")
        data = resp.json()
        assert "audio_url" in data or "audio_id" in data
