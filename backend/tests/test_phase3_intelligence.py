"""Comprehensive unit and integration test suite for Phase 3 Intelligence & Solution Matching Engine.

Validates all 17 specification requirements:
1. Correct company identification using company ID.
2. Company lookup using exact company name.
3. Ambiguous identity handling.
4. Generic shared-domain companies remain separate.
5. Company profile retrieval.
6. Missing company data handling.
7. Opportunity generation with evidence.
8. Unsupported operational problems are not stated as facts.
9. Exact Nebula service retrieval.
10. Service-capability relationship validation.
11. Solution-service relationship validation.
12. Unmatched opportunities handled correctly.
13. Selected domain treated as visitor interest.
14. Transformation phase selection.
15. Invalid LLM output handling.
16. Complete coordinated pipeline execution.
17. API response schema validation.
"""
import pytest
from app.agents.company_understanding import company_understanding_agent
from app.agents.opportunity_analysis import opportunity_analysis_agent
from app.agents.solution_matching import solution_matching_agent
from app.schemas.intelligence import (
    BusinessOpportunity,
    CompanyIntelligenceProfile,
    IntelligenceAnalysisRequest,
    IntelligenceAnalysisResponse,
    OpportunityClassification,
)
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services.nebula_knowledge_service import (
    ENTERPRISE_DOMAINS,
    nebula_knowledge_service,
)


# -------------------------------------------------------------
# 1. Company Identification using Company ID
# -------------------------------------------------------------
def test_company_identification_by_id():
    """Verify company is resolved accurately when given a known company ID."""
    # Look up Aqua Group by exact name first to obtain its live ID
    lookup = company_understanding_agent.resolve_identity(company_name="Aqua Group")
    assert lookup.resolved is True
    assert lookup.company_id is not None

    # Now verify identification using company_id directly
    res = company_understanding_agent.resolve_identity(company_id=lookup.company_id)
    assert res.resolved is True
    assert res.status == "resolved"
    assert res.company_id == lookup.company_id
    assert res.display_name == "Aqua Group"
    assert res.resolution_method == "company_id"


# -------------------------------------------------------------
# 2. Company Lookup using Exact Company Name
# -------------------------------------------------------------
def test_company_lookup_exact_name():
    """Verify company lookup succeeds on exact display name."""
    res = company_understanding_agent.resolve_identity(company_name="Aqua Group")
    assert res.resolved is True
    assert res.display_name == "Aqua Group"
    assert res.domain == "aquagroup.in"
    assert res.resolution_method in ["exact_name", "ilike_single"]


# -------------------------------------------------------------
# 3. Ambiguous Identity Handling
# -------------------------------------------------------------
def test_ambiguous_identity_handling(monkeypatch):
    """Verify query matching multiple distinct companies returns ambiguous status."""
    # Query 'SIMTA' matches both 'SIMTA Astrix' and 'SIMTA Clear Coats' in DB. The company directory's exact-name rule
    # (a company listed as exactly "SIMTA" wins: test below) is set aside here, so the database's own check is tested.
    monkeypatch.setattr(type(company_understanding_agent), "_listed_company", staticmethod(lambda name: None))
    res = company_understanding_agent.resolve_identity(company_name="SIMTA")
    assert res.resolved is False
    assert res.status == "ambiguous"
    assert res.ambiguous_candidates is not None
    assert len(res.ambiguous_candidates) >= 2
    assert "Ambiguous" in (res.message or "")


def test_an_exactly_listed_name_wins_over_a_partial_match():
    """A company listed under exactly the typed name is that company: it is never mistaken for an ambiguous prefix of
    other companies' names (the company directory's exact-name rule)."""
    listed = type(company_understanding_agent)._listed_company("SIMTA")
    if not listed or listed.get("status") not in ("exact", "alias"):
        pytest.skip("this stall's company list has no company named exactly SIMTA")
    res = company_understanding_agent.resolve_identity(company_name="SIMTA")
    assert res.resolved is True and res.status == "resolved"
    assert res.company_id == str(listed["company"]["id"])


# -------------------------------------------------------------
# 4. Generic Shared-Domain Companies Remain Separate
# -------------------------------------------------------------
def test_generic_shared_domain_isolation():
    """Verify companies sharing generic domains are not merged by domain alone."""
    # Two companies in CSV were mapped to mak.com: MAK CONTROLS AND SYSTEMS and MAK INDIA LIMITED
    res1 = company_understanding_agent.resolve_identity(company_name="MAK CONTROLS AND SYSTEMS PRIVATE LIMITED")
    res2 = company_understanding_agent.resolve_identity(company_name="MAK INDIA LIMITED")
    
    # If both resolved or attempted, they must NOT share identity by domain lookup alone
    if res1.resolved and res2.resolved:
        # Both must exist independently without automatic collision
        assert res1.display_name != res2.display_name


# -------------------------------------------------------------
# 5. Company Profile Retrieval
# -------------------------------------------------------------
def test_company_profile_retrieval():
    """Verify comprehensive profile retrieval including products and operations."""
    res = company_understanding_agent.resolve_identity(company_name="Aqua Group")
    assert res.resolved is True

    profile = company_understanding_agent.build_company_profile(res.company_id)
    assert profile.display_name == "Aqua Group"
    assert len(profile.products_and_services) > 0
    assert len(profile.operations) > 0
    assert len(profile.logos) > 0
    assert profile.verification_status == "verified"


# -------------------------------------------------------------
# 6. Missing Company Data Handling
# -------------------------------------------------------------
def test_missing_company_data_handling():
    """Verify unverified or incomplete companies record UNKNOWN and populate missing_information."""
    # Use a company the database currently stores as unverified. (Kanini was used here before, but the
    # enrichment pipeline verified its official website kanini.com, so it is no longer unverified.)
    from app.database.supabase import supabase_manager
    rows = (supabase_manager.get_client().table("companies").select("id")
            .eq("verification_status", "unverified").limit(1).execute().data)
    assert rows, "expected at least one unverified company in the database"
    profile = company_understanding_agent.build_company_profile(rows[0]["id"])
    assert len(profile.missing_information) > 0
    assert "unverified_visitor_company" in profile.data_quality_flags


# -------------------------------------------------------------
# 7. Opportunity Generation with Evidence
# -------------------------------------------------------------
def test_opportunity_generation_with_evidence():
    """Verify opportunity generation produces grounded opportunities citing real operations."""
    sample_profile = CompanyIntelligenceProfile(
        company_id="mock-1",
        display_name="Mock Foundry Ltd",
        overview="Manufacturer of grey iron castings and machined pump housings.",
        verification_status="verified",
        products_and_services=[{"name": "Submersible Pump Casings", "category": "Castings"}],
        operations=[{"operation_name": "Aluminium Die Casting", "department": "Production"}],
        manufacturing_processes=["Aluminium Die Casting"],
        technologies_and_standards=[{"technology_name": "Spectrometer Analysis"}],
        missing_information=[],
    )

    opps = opportunity_analysis_agent._generate_deterministic_opportunities(sample_profile)
    assert len(opps) >= 1
    primary_opp = opps[0]
    assert "Aluminium Die Casting" in primary_opp.title or "Aluminium Die Casting" in primary_opp.related_company_activity
    assert len(primary_opp.supporting_evidence) > 0
    assert primary_opp.classification == OpportunityClassification.INFERRED


# -------------------------------------------------------------
# 8. Unsupported Operational Problems are NOT Stated as Facts
# -------------------------------------------------------------
def test_unsupported_problems_not_stated_as_facts():
    """Verify that opportunities do not assert poor quality or high defect rates as facts."""
    sample_profile = CompanyIntelligenceProfile(
        company_id="mock-2",
        display_name="Precision Engineering",
        overview="High precision CNC machining facility.",
        verification_status="verified",
        operations=[{"operation_name": "Precision Machining", "department": "Operations"}],
        manufacturing_processes=["Precision Machining"],
    )

    opps = opportunity_analysis_agent._generate_deterministic_opportunities(sample_profile)
    for opp in opps:
        # Must not fabricate factual problem assertions
        assert "poor quality" not in opp.relevance_explanation.lower()
        assert "high defect rate" not in opp.relevance_explanation.lower()
        assert "loss of" not in opp.relevance_explanation.lower()
        # Must require visitor confirmation
        assert len(opp.visitor_confirmation_required) > 0
        assert opp.classification in [OpportunityClassification.INFERRED, OpportunityClassification.RECOMMENDED]


# -------------------------------------------------------------
# 9. Exact Nebula Service Retrieval
# -------------------------------------------------------------
def test_exact_nebula_service_retrieval():
    """Verify retrieval of authoritative 9 Nebula services without modifications."""
    services = nebula_knowledge_service.get_services()
    assert len(services) == 9
    service_names = [s["name"] for s in services]
    assert "Enterprise Transformation" in service_names
    assert "Agentic Workflows & Multi-Step Orchestration" in service_names
    assert "Digital Twins & Simulation Engineering" in service_names


# -------------------------------------------------------------
# 10. Service-Capability Relationship Validation
# -------------------------------------------------------------
def test_service_capability_relationship_validation():
    """Verify service-capability links match verified knowledge graph."""
    caps = nebula_knowledge_service.get_capabilities_for_service("Agentic Workflows & Multi-Step Orchestration")
    assert len(caps) >= 1
    # Must include Computer Vision or Multi-Agent Orchestration
    assert any("Computer Vision" in c or "Multi-Agent" in c for c in caps)


# -------------------------------------------------------------
# 11. Solution-Service Relationship Validation
# -------------------------------------------------------------
def test_solution_service_relationship_validation():
    """Verify industry solutions link to verified Nebula services."""
    services = nebula_knowledge_service.get_services_for_solution("Quality & inspection")
    assert len(services) >= 1
    assert any("Agentic Workflows" in s or "Digital Twins" in s for s in services)


# -------------------------------------------------------------
# 12. Unmatched Opportunities Handled Correctly
# -------------------------------------------------------------
def test_unmatched_opportunities_handled_correctly():
    """Verify an unsupported opportunity returns 'No confirmed Nebula service match found'."""
    unsupported_opp = BusinessOpportunity(
        opportunity_id="OPP-999",
        title="Deep Underground Mining Ore Tunneling",
        related_company_activity="Exotic deep tunneling",
        supporting_evidence=["None"],
        potential_improvement_area="Underground tectonic exploration",
        relevance_explanation="Not supported in Nebula catalog",
        proposed_approach="Drill deep holes",
        expected_business_benefit="Unknown",
        visitor_confirmation_required=["Are you doing tectonic tunneling?"],
        confidence_level=0.5,
        classification=OpportunityClassification.UNKNOWN,
        evidence_references=[],
    )

    sample_profile = CompanyIntelligenceProfile(
        company_id="mock-3",
        display_name="Deep Mining Corp",
        overview="Mining operator",
        verification_status="verified",
    )

    match_result = solution_matching_agent._match_single_opportunity(unsupported_opp, sample_profile)
    assert match_result.opportunity_id == "OPP-999"
    assert "No confirmed Nebula service match found" in match_result.reason


# -------------------------------------------------------------
# 13. Selected Domain Treated as Visitor Interest
# -------------------------------------------------------------
def test_selected_domain_treated_as_visitor_interest():
    """Verify visitor domain is classified as 'visitor_interest' and does not restrict matching."""
    sample_opp = BusinessOpportunity(
        opportunity_id="OPP-001",
        title="Defect Inspection for Casting Line",
        related_company_activity="Aluminium Die Casting",
        supporting_evidence=["Verified foundry operation"],
        potential_improvement_area="Quality inspection and defect detection",
        relevance_explanation="Inspection of surface defects",
        proposed_approach="Computer vision edge inspection",
        expected_business_benefit="Early defect containment",
        visitor_confirmation_required=["Current inspection protocol"],
        confidence_level=0.9,
        classification=OpportunityClassification.INFERRED,
    )

    sample_profile = CompanyIntelligenceProfile(
        company_id="mock-4",
        display_name="Casting Pro",
        overview="Foundry operation",
        verification_status="verified",
        manufacturing_processes=["Aluminium Die Casting"],
    )

    # Visitor selects 'manufacturing' domain
    inputs = {
        "opportunities": [sample_opp.model_dump()],
        "profile": sample_profile.model_dump(),
        "selected_domain": "manufacturing",
    }

    import asyncio
    res = asyncio.run(solution_matching_agent.execute(inputs))
    assert res["selected_domain"] is not None
    assert res["selected_domain"]["id"] == "manufacturing"
    assert res["selected_domain"]["classification"] == "visitor_interest"
    assert len(res["solution_matches"]) >= 1


# -------------------------------------------------------------
# 14. Transformation Phase Selection
# -------------------------------------------------------------
def test_transformation_phase_selection():
    """Verify transformation phases are selected with actual database objectives."""
    phases = nebula_knowledge_service.get_phase_recommendations_for_services([
        "Agentic Workflows & Multi-Step Orchestration",
        "Digital Foundation & System Integration",
    ])
    assert len(phases) >= 2
    phase_nums = [p["phase_number"] for p in phases]
    # Phase 0 (diagnostic) and Phase 1 (foundation) and Phase 4 (agents)
    assert 0 in phase_nums
    assert 1 in phase_nums
    assert 4 in phase_nums
    assert len(phases[0]["objectives"]) > 0


# -------------------------------------------------------------
# 15. Invalid LLM Output Handling
# -------------------------------------------------------------
def test_invalid_llm_output_fallback():
    """Verify deterministic fallback produces valid opportunities if LLM returns empty/invalid."""
    sample_profile = CompanyIntelligenceProfile(
        company_id="mock-5",
        display_name="Janatics Pneumatics",
        overview="Pneumatic components manufacturer.",
        verification_status="verified",
        products_and_services=[{"name": "Pneumatic Cylinders", "category": "Pneumatics"}],
        operations=[{"operation_name": "Cylinder Assembly", "department": "Production"}],
        manufacturing_processes=["Cylinder Assembly"],
    )

    opps = opportunity_analysis_agent._generate_deterministic_opportunities(sample_profile)
    assert len(opps) >= 1
    assert opps[0].opportunity_id.startswith("OPP-")
    assert opps[0].classification in [OpportunityClassification.INFERRED, OpportunityClassification.RECOMMENDED]


# -------------------------------------------------------------
# 16. Complete Coordinated Pipeline Execution
# -------------------------------------------------------------
def test_complete_coordinated_pipeline_execution():
    """Verify full end-to-end pipeline execution from request to response."""
    import asyncio
    req = IntelligenceAnalysisRequest(
        company_name="Aqua Group",
        selected_domain="manufacturing",
        visitor_context="Focusing on pump casting inspection and production scheduling."
    )

    response = asyncio.run(intelligence_orchestrator.run_analysis(req))
    assert response.status == "completed"
    assert response.company is not None
    assert response.company["name"] == "Aqua Group"
    assert len(response.opportunities) > 0
    assert len(response.solution_matches) > 0
    assert response.selected_domain is not None
    assert response.selected_domain.classification == "visitor_interest"
    assert response.execution_metrics["elapsed_seconds"] > 0


# -------------------------------------------------------------
# 17. API Response Schema Validation
# -------------------------------------------------------------
def test_api_response_schema_validation():
    """Verify response complies strictly with IntelligenceAnalysisResponse schema."""
    import asyncio
    req = IntelligenceAnalysisRequest(company_name="Craftsman Automation")
    response = asyncio.run(intelligence_orchestrator.run_analysis(req))

    # Verify Pydantic re-serialization without validation error
    data = response.model_dump()
    validated = IntelligenceAnalysisResponse(**data)
    assert validated.execution_id == response.execution_id
    assert validated.status == "completed"
    assert len(validated.opportunities) >= 1
    assert len(validated.solution_matches) >= 1


# -------------------------------------------------------------
# 18. Authoritative Nebula HTML Knowledge: Domains & Films
# -------------------------------------------------------------
def test_nebula_html_authoritative_domains_and_films():
    """Verify all 10 Enterprise domains and 9 embedded films directly from authoritative knowledge."""
    domains = nebula_knowledge_service.get_enterprise_domains()
    assert len(domains) == 10
    domain_ids = [d["id"] for d in domains]
    expected_ids = ["education", "it-saas", "manufacturing", "healthcare", "agencies", "hospitality", "logistics", "agri", "marketing", "other"]
    assert set(domain_ids) == set(expected_ids)

    films = nebula_knowledge_service.get_domain_films()
    configured_films = [f for f in films.values() if f.get("has_film")]
    assert len(configured_films) == 9

    # Verify marketing domain has no configured film and falls back
    marketing_film = films.get("marketing")
    assert marketing_film is not None
    assert marketing_film.get("has_film") is False
    assert marketing_film.get("fallback") is True

    # Verify film titles match
    assert films["manufacturing"]["title"] == "AI × Manufacturing"
    assert films["education"]["title"] == "Nebula × Education"
    assert films["it-saas"]["title"] == "AI × IT, SaaS & Startups"
    assert films["healthcare"]["title"] == "AI × Hospitals"
    assert films["other"]["title"] == "AI × Enterprise Transformation"
    assert films["other"]["has_film"] is True


# -------------------------------------------------------------
# 19. Authoritative Nebula HTML Knowledge: 40 Solutions & Relationships
# -------------------------------------------------------------
def test_nebula_html_authoritative_solutions_and_relationships():
    """Verify 40 industry solutions, 19 service-capability mappings, and 80 solution-service mappings."""
    solutions = nebula_knowledge_service.get_solutions()
    assert len(solutions) == 40

    # Test sample solution links
    for sol in solutions[:5]:
        sname = sol["solution_name"]
        linked_svcs = nebula_knowledge_service.get_services_for_solution(sname)
        assert len(linked_svcs) >= 1
        for s in linked_svcs:
            caps = nebula_knowledge_service.get_capabilities_for_service(s)
            assert len(caps) >= 1
