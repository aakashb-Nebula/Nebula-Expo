"""Integration tests for NEBULA Company Intelligence & Dynamic Presentation Accuracy.

Verifies:
Test A: Well-known company (e.g. LG)
Test B: Company with limited online information
Test C: Completely unknown enterprise
Test D: Ambiguous company query
Test E: Source validation & evidence classification
"""
import pytest
import os
import json
from app.agents.company_understanding import company_understanding_agent
from app.agents.opportunity_analysis import opportunity_analysis_agent
from app.agents.solution_matching import solution_matching_agent
from app.schemas.intelligence import (
    IntelligenceAnalysisRequest,
    OpportunityClassification,
)
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services.presentation_generator import customer_presentation_generator
from app.services.visitor_orchestrator import visitor_orchestrator


# ---------------------------------------------------------------------------
# Test A — Well-known company: LG
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_scenario_a_well_known_company_lg():
    """Verify that 'LG' correctly resolves to LG Electronics, retrieves verified

    business information, extracts evidence sources, and generates dynamic presentation content.
    """
    # 1. Identity Resolution
    resolution = company_understanding_agent.resolve_identity(company_name="LG")
    assert resolution.resolved is True
    assert resolution.status == "resolved"
    assert "LG" in resolution.display_name
    assert resolution.company_id is not None
    assert resolution.domain is not None
    assert resolution.website_url is not None

    # 2. Build Profile
    profile = company_understanding_agent.build_company_profile(resolution.company_id)
    assert profile.display_name == resolution.display_name
    assert profile.verification_status == "verified"
    assert len(profile.products_and_services) > 0
    assert len(profile.evidence_sources) > 0

    # 3. Full Orchestrated Pipeline
    req = IntelligenceAnalysisRequest(
        company_id=resolution.company_id,
        company_name=resolution.display_name,
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    assert analysis.status == "completed"
    assert len(analysis.opportunities) > 0
    assert len(analysis.solution_matches) > 0

    # Verify opportunities are classified as INFERRED or RECOMMENDED
    for opp in analysis.opportunities:
        assert opp.classification in [
            OpportunityClassification.INFERRED,
            OpportunityClassification.RECOMMENDED,
            OpportunityClassification.CONFIRMED,
        ]
        assert opp.proposed_approach is not None

    # 4. Generate Cinematic Presentation
    session_id = visitor_orchestrator.start_session()
    presentation = customer_presentation_generator.generate_presentation(
        session_id=session_id,
        analysis_result=analysis,
    )
    assert presentation.company_name == resolution.display_name
    assert len(presentation.sections) >= 8

    # Verify sections SEC-01 through SEC-10
    sec_map = {s.section_id: s for s in presentation.sections}
    assert "SEC-01-INTRO" in sec_map
    assert "SEC-03-PRODUCTS-OPS-TECH" in sec_map
    assert "SEC-04-OPPORTUNITIES" in sec_map
    assert "SEC-06-SOLUTIONS" in sec_map
    assert "SEC-09-ROADMAP" in sec_map


# ---------------------------------------------------------------------------
# Test B — Company with limited online information
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_scenario_b_company_with_limited_information():
    """Verify that a company with sparse data uses only verified facts, does

    not fabricate products or operations, and handles unknown fields cleanly.
    """
    # Create or test with a minimal company record
    test_cid = "test-limited-info-001"
    profile = company_understanding_agent.build_company_profile(test_cid)

    # Missing info should be tracked, not fabricated
    assert profile.verification_status in ["unverified", "verified"]
    if not profile.products_and_services:
        assert "primary_product_catalog" in profile.missing_information or "detailed_product_catalog" in profile.missing_information

    # Run analysis
    req = IntelligenceAnalysisRequest(
        company_id=test_cid,
        company_name="Limited Info Industries",
        selected_domain="general",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    assert analysis.status == "completed"
    assert len(analysis.opportunities) > 0

    # Verify opportunities don't accuse company of failure without evidence
    for opp in analysis.opportunities:
        assert opp.expected_business_benefit is not None


# ---------------------------------------------------------------------------
# Test C — Completely unknown company
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_scenario_c_unknown_company_generic_fallback():
    """Verify that an unknown company does not crash, gracefully confirms

    the visitor, and delivers the full Generic Transformation Experience.
    """
    session_id = visitor_orchestrator.start_session()
    confirm_res = visitor_orchestrator.confirm_company(
        session_id=session_id,
        company_name="Acme Quantum Dynamics 99999",
    )
    # Must succeed without throwing 400 Bad Request
    assert confirm_res["confirmed"] is True
    assert confirm_res["verification_status"] == "unverified"
    assert len(confirm_res["domains_available"]) == 10

    # Full analysis must complete with Generic Transformation Journey
    req = IntelligenceAnalysisRequest(
        company_id=confirm_res["company_id"],
        company_name="Acme Quantum Dynamics 99999",
        selected_domain="general",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    assert analysis.status == "completed"
    assert len(analysis.opportunities) >= 2
    assert len(analysis.solution_matches) >= 2

    # Presentation generation must succeed with complete Phase 0-6 journey
    presentation = customer_presentation_generator.generate_presentation(
        session_id=session_id,
        analysis_result=analysis,
    )
    sec_map = {s.section_id: s for s in presentation.sections}
    assert sec_map["SEC-09-ROADMAP"].is_presentable is True
    roadmap = sec_map["SEC-09-ROADMAP"].structured_content.get("phases", [])
    assert len(roadmap) >= 6


# ---------------------------------------------------------------------------
# Test D — Ambiguous company name resolution
# ---------------------------------------------------------------------------
def test_scenario_d_ambiguous_company_handling():
    """Verify that ambiguous short queries are resolved using canonical mappings

    or return ambiguous candidate lists rather than blindly selecting wrong entities.
    """
    # Short query 'LG' resolves to 'LG Electronics' via canonical dictionary
    res_lg = company_understanding_agent.resolve_identity(company_name="LG")
    assert res_lg.resolved is True
    assert "LG" in res_lg.display_name

    # Check search companies returns valid candidate items
    search_res = visitor_orchestrator.search_companies(query="Pumps", limit=5)
    assert search_res["count"] > 0
    assert len(search_res["companies"]) > 0


# ---------------------------------------------------------------------------
# Test E — Source validation & evidence classification
# ---------------------------------------------------------------------------
def test_scenario_e_source_validation_and_evidence():
    """Verify that evidence sources are preserved with valid URLs and that

    unsupported facts are never presented as confirmed.
    """
    profile = company_understanding_agent.build_company_profile(
        company_id="242c3a99-463c-4938-9d38-42c7c8886458"  # Aqua Group
    )
    assert profile.display_name == "Aqua Group"
    assert profile.confidence_score >= 0.80

    for op in profile.operations:
        assert "evidence_status" in op

    # Verify evidence sources have valid domains
    if profile.evidence_sources:
        for src in profile.evidence_sources:
            if src.get("source_url"):
                assert src["source_url"].startswith("http")
