"""Targeted tests for NEBULA Phase 1 Stability, Error Handling, and Failure Scenarios.

Verifies:
1. Gemini unavailable / rate-limited (429) fallback
2. Supabase unavailable fallback to local master index
3. Company not found / exploration mode
4. Ambiguous company name resolution
5. Missing logo handling
6. Completely empty intelligence analysis presentation resilience
7. Short query token disambiguation (e.g., "LG")
8. Camera corrupt payload rejection
"""
import pytest
from unittest.mock import patch, MagicMock
from app.agents.company_understanding import company_understanding_agent
from app.agents.opportunity_analysis import opportunity_analysis_agent
from app.agents.solution_matching import solution_matching_agent
from app.schemas.intelligence import (
    IntelligenceAnalysisRequest,
    IntelligenceAnalysisResponse,
)
from app.schemas.visitor import ContentConfidenceStatus
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services.presentation_generator import customer_presentation_generator
from app.services.visitor_orchestrator import visitor_orchestrator


# -------------------------------------------------------------
# 1. Gemini Unavailable / Rate-Limited (429)
# -------------------------------------------------------------
@pytest.mark.asyncio
async def test_gemini_rate_limited_fallback():
    """Verify that when Gemini throws 429 Resource Exhausted, deterministic synthesis takes over."""
    profile = company_understanding_agent.build_company_profile("242c3a99-463c-4938-9d38-42c7c8886458")  # Aqua Group

    with patch.object(
        opportunity_analysis_agent,
        "_generate_opportunities_with_gemini",
        side_effect=Exception("429 RESOURCE_EXHAUSTED: Quota exceeded"),
    ):
        # Must not crash; must fall back to deterministic synthesis
        opportunities = await opportunity_analysis_agent.execute({
            "profile": profile.model_dump(),
            "visitor_context": None,
        })
        opps = opportunities.get("opportunities", [])
        assert len(opps) >= 2
        for opp in opps:
            assert opp.get("title") is not None
            assert opp.get("without_ai_alternative") is not None
            assert opp.get("with_ai_enhancement") is not None


# -------------------------------------------------------------
# 2. Supabase Unavailable Fallback
# -------------------------------------------------------------
def test_supabase_unavailable_search_fallback():
    """Verify that when Supabase fails or is blocked, search_companies seamlessly uses local cache."""
    with patch("app.database.supabase.supabase_manager.get_client", side_effect=ConnectionError("Supabase unreachable")):
        res = visitor_orchestrator.search_companies(query="Aqua", limit=5)
        assert res["count"] > 0
        assert any("Aqua" in c["display_name"] for c in res["companies"])


# -------------------------------------------------------------
# 3. Company Not Found / Exploration Mode
# -------------------------------------------------------------
def test_company_not_found_exploration_mode():
    """Verify that an unknown company name enters exploration mode without 400 or 500 error."""
    session_id = visitor_orchestrator.start_session()
    result = visitor_orchestrator.confirm_company(
        session_id=session_id,
        company_name="Completely Unknown Enterprise 12345",
    )
    assert result["confirmed"] is True
    assert result["verification_status"] == "unverified"
    assert "Completely Unknown Enterprise 12345" in result["display_name"]
    assert len(result["domains_available"]) == 10


# -------------------------------------------------------------
# 4. Ambiguous Company Name Handling
# -------------------------------------------------------------
def test_ambiguous_company_name_candidates():
    """Verify that ambiguous queries return candidate lists for visitor disambiguation."""
    # When query matches multiple candidates without exact canonical alias
    res = company_understanding_agent.resolve_identity(company_name="Pumps")
    assert res.resolved is False
    assert res.status == "ambiguous"
    assert len(res.ambiguous_candidates) > 1


# -------------------------------------------------------------
# 5. Missing Logo Handling
# -------------------------------------------------------------
def test_missing_logo_safe_omission():
    """Verify that a company with no logo in database or storage has logo_url=None."""
    session_id = visitor_orchestrator.start_session()
    mock_analysis = IntelligenceAnalysisResponse(
        execution_id="mock-exec-no-logo",
        status="completed",
        company={
            "company_id": "no-logo-id",
            "name": "No Logo Enterprise",
            "verification_status": "unverified",
            "logos": [],
        },
        selected_domain=None,
        opportunities=[],
        solution_matches=[],
        unmatched_opportunities=[],
        unknown_information=["logo"],
        summary="No logo company test.",
        execution_metrics={"elapsed_seconds": 0.01},
    )
    presentation = customer_presentation_generator.generate_presentation(
        session_id=session_id,
        analysis_result=mock_analysis,
    )
    assert presentation.logo_url is None
    sec1 = next(s for s in presentation.sections if s.section_id == "SEC-01-INTRO")
    assert sec1.structured_content.get("logo_url") is None


# -------------------------------------------------------------
# 6. Completely Empty Analysis Presentation Resilience
# -------------------------------------------------------------
def test_empty_analysis_presentation_resilience():
    """Verify that presentation generator never crashes or outputs unpresentable sections even with empty analysis."""
    session_id = visitor_orchestrator.start_session()
    empty_analysis = IntelligenceAnalysisResponse(
        execution_id="empty-analysis-exec",
        status="completed",
        company={
            "company_id": "empty-id",
            "name": "Empty Enterprise",
            "verification_status": "unverified",
            "products": [],
            "operations": [],
            "technologies": [],
        },
        selected_domain=None,
        opportunities=[],
        solution_matches=[],
        unmatched_opportunities=[],
        unknown_information=[],
        summary="Empty analysis summary.",
        execution_metrics={"elapsed_seconds": 0.005},
    )
    presentation = customer_presentation_generator.generate_presentation(
        session_id=session_id,
        analysis_result=empty_analysis,
    )
    # Must have 10 sections
    assert len(presentation.sections) == 10
    # Every section must be presentable
    for sec in presentation.sections:
        assert sec.is_presentable is True, f"Section {sec.section_id} failed is_presentable"

    # Section 9 Roadmap must have all phases 0 through 6
    sec9 = next(s for s in presentation.sections if s.section_id == "SEC-09-ROADMAP")
    phases = sec9.structured_content.get("phases", [])
    assert len(phases) >= 6


# -------------------------------------------------------------
# 7. Short Query Token Disambiguation (e.g. "LG")
# -------------------------------------------------------------
def test_short_query_token_disambiguation():
    """Verify that short query 'LG' does not falsely match words containing 'lg' like 'Elgi'."""
    results = visitor_orchestrator._search_local_master_list(query_clean="LG", limit=10)
    # None of the results should be "Elgi Equipments Limited" because "Elgi" is not token "LG"
    for r in results:
        disp = r["display_name"].lower()
        if "elgi" in disp:
            # If Elgi is matched, it should only be if "lg" is an isolated word token
            tokens = [t.strip(".,()/-") for t in disp.split()]
            assert "lg" in tokens or disp.startswith("lg ") or disp == "lg"


# -------------------------------------------------------------
# 8. Camera Corrupt Base64 Payload Rejection
# -------------------------------------------------------------
@pytest.mark.asyncio
async def test_corrupt_camera_payload_handled_safely():
    """Verify that corrupt or invalid base64 payload returns safe error structure without crashing."""
    corrupt_payload = "not-a-valid-base64-string!@#$%"
    result = await visitor_orchestrator.recognize_logo_image(corrupt_payload)
    assert result["success"] is False
    assert result["confidence"] == 0.0
    assert result["candidates"] == []
    assert "Invalid image payload" in result["message"] or "No verified company logo" in result["message"]
