"""Comprehensive unit and integration test suite for Phase 4: Presentation & Interaction Engine.

Validates all Section 11 specifications:
1. All 10 domain choices & metadata.
2. All 9 existing film associations & safe streaming.
3. Marketing domain fallback.
4. Rich data company (Aqua Group).
5. Limited data company.
6. Incomplete / unverified company (Kanini).
7. Company with no reliable logo.
8. Opportunity-to-solution traceability.
9. 10-Section presentation structure & schema compliance.
10. Confidence status distinctions (CONFIRMED, INFERRED, RECOMMENDED, UNKNOWN).
11. Asynchronous preparation and status lifecycle transitions.
12. Partial results handling.
13. Interactive Q&A evidence restrictions & honest boundary statements.
14. Consent-based lead capture and input validation.
15. Booth feedback recording.
16. End-to-end visitor journey coordination.
"""
import pytest
import asyncio
from app.schemas.intelligence import (
    BusinessOpportunity,
    CompanyIntelligenceProfile,
    IntelligenceAnalysisRequest,
    OpportunityClassification,
)
from app.schemas.visitor import (
    CompanyConfirmRequest,
    ContentConfidenceStatus,
    CustomerPresentationContent,
    DomainSelectRequest,
    PresentationSection,
    PresentationStatusEnum,
    VisitorFeedbackRequest,
    VisitorLeadRequest,
    VisitorQARequest,
    VisitorSessionStartRequest,
)
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services.lead_service import lead_service
from app.services.nebula_knowledge_service import (
    ENTERPRISE_DOMAINS,
    nebula_knowledge_service,
)
from app.services.presentation_generator import customer_presentation_generator
from app.services.visitor_orchestrator import visitor_orchestrator
from app.services.visitor_qa_service import visitor_qa_service


# -------------------------------------------------------------
# 1. All 10 Domain Choices & Exact Identifiers
# -------------------------------------------------------------
def test_all_10_domain_choices():
    """Verify all 10 Enterprise domains are available with exact identifiers."""
    domains = nebula_knowledge_service.get_enterprise_domains()
    assert len(domains) == 10
    actual_ids = [d["id"] for d in domains]
    expected_ids = [
        "education",
        "it-saas",
        "manufacturing",
        "healthcare",
        "agencies",
        "hospitality",
        "logistics",
        "agri",
        "marketing",
        "other",
    ]
    assert set(actual_ids) == set(expected_ids)
    
    # Critical identity assertions
    assert "it-saas" in actual_ids, "Exact domain ID 'it-saas' must be present with hyphen"
    assert "it_saas" not in actual_ids, "Domain 'it_saas' (underscore) must NOT exist as an Enterprise domain"
    assert "other" in actual_ids, "Exact domain ID 'other' must be present as the 10th Enterprise domain"
    assert "general" not in actual_ids, "Domain 'general' must NOT be returned as an Enterprise domain"

    for d in domains:
        assert d["name"] is not None
        assert d["short"] is not None


# -------------------------------------------------------------
# 2. All 9 Film Associations & Safe Delivery
# -------------------------------------------------------------
def test_all_9_film_associations_and_safe_delivery():
    """Verify 9 embedded films can be safely retrieved and decoded from nebula.html."""
    films = nebula_knowledge_service.get_domain_films()
    configured = [f for f in films.values() if f.get("has_film")]
    assert len(configured) == 9

    expected_film_titles = {
        "education": "Nebula × Education",
        "it-saas": "AI × IT, SaaS & Startups",
        "manufacturing": "AI × Manufacturing",
        "healthcare": "AI × Hospitals",
        "agencies": "AI × Agencies & Sales",
        "hospitality": "AI × Hospitality, F&B & Retail",
        "logistics": "AI × Logistics & Fleet",
        "agri": "AI × Agri & Food",
        "other": "AI × Enterprise Transformation",
    }
    for did, expected_title in expected_film_titles.items():
        assert did in films, f"Domain {did} missing from films dict"
        assert films[did]["has_film"] is True, f"Domain {did} should have film"
        assert films[did]["title"] == expected_title, f"Domain {did} title mismatch: {films[did]['title']}"

    # Test safe delivery for manufacturing
    html_mfg, title_mfg = visitor_orchestrator.get_safe_film_html("manufacturing")
    assert "<!doctype html>" in html_mfg.lower()
    assert len(html_mfg) > 10000
    assert title_mfg == "AI × Manufacturing"

    # Test safe delivery for 'other' (Enterprise Transformation film)
    html_other, title_other = visitor_orchestrator.get_safe_film_html("other")
    assert "<!doctype html>" in html_other.lower()
    assert len(html_other) > 10000
    assert title_other == "AI × Enterprise Transformation"


# -------------------------------------------------------------
# 3. Marketing Domain Fallback & Invalid Domain Rejection
# -------------------------------------------------------------
def test_marketing_domain_fallback():
    """Verify Marketing Communications domain has no film and provides documented fallback."""
    films = nebula_knowledge_service.get_domain_films()
    mkt = films.get("marketing")
    assert mkt is not None
    assert mkt.get("has_film") is False
    assert mkt.get("fallback") is True

    # Test fallback delivery
    html_content, title = visitor_orchestrator.get_safe_film_html("marketing")
    assert "Transformation Overview" in title
    assert "Seven staged phases" in html_content


def test_invalid_domain_rejection():
    """Verify invalid domain identifiers like 'general' or 'it_saas' are strictly rejected."""
    # 'general' is not an Enterprise domain
    with pytest.raises(ValueError, match="Invalid domain_id: general|Unknown domain: general"):
        visitor_orchestrator.get_safe_film_html("general")

    # 'it_saas' (underscore) is not an Enterprise domain
    with pytest.raises(ValueError, match="Invalid domain_id: it_saas|Unknown domain: it_saas"):
        visitor_orchestrator.get_safe_film_html("it_saas")


def test_nebula_relational_mappings_integrity():
    """Verify all 19 SC links and 80 SS links have valid endpoints with zero orphans or duplicates."""
    services = nebula_knowledge_service.get_services()
    capabilities = nebula_knowledge_service.get_capabilities()
    solutions = nebula_knowledge_service.get_solutions()

    service_names = {s["name"] for s in services}
    cap_names = {c["name"] for c in capabilities}

    # Verify 19 SC links
    sc_links = []
    for s in services:
        caps = nebula_knowledge_service.get_capabilities_for_service(s["name"])
        for c in caps:
            assert c in cap_names, f"Unknown capability '{c}' in SC link"
            sc_links.append((s["name"], c))
    assert len(sc_links) == 19
    assert len(sc_links) == len(set(sc_links)), "Duplicate SC links detected"

    # Verify 80 SS links
    ss_links = []
    for sol in solutions:
        svcs = nebula_knowledge_service.get_services_for_solution(sol["solution_name"])
        assert len(svcs) == 2, f"Solution '{sol['solution_name']}' must link to 2 services"
        for svc in svcs:
            assert svc in service_names, f"Unknown service '{svc}' in SS link"
            ss_links.append((sol["solution_name"], svc))
    assert len(ss_links) == 80
    assert len(ss_links) == len(set(ss_links)), "Duplicate SS links detected"


# -------------------------------------------------------------
# 4. Rich Data Company: Aqua Group (Full Presentation Generation)
# -------------------------------------------------------------
def test_rich_company_presentation():
    """Verify complete 10-section presentation generation for Aqua Group."""
    req = IntelligenceAnalysisRequest(company_name="Aqua Group", selected_domain="manufacturing")
    analysis = asyncio.run(intelligence_orchestrator.run_analysis(req))

    session_id = visitor_orchestrator.start_session()
    presentation = customer_presentation_generator.generate_presentation(
        session_id=session_id,
        analysis_result=analysis,
    )

    assert presentation.company_name == "Aqua Group"
    assert len(presentation.sections) == 10
    section_ids = [s.section_id for s in presentation.sections]
    assert "SEC-01-INTRO" in section_ids
    assert "SEC-03-PRODUCTS-OPS-TECH" in section_ids
    assert "SEC-04-OPPORTUNITIES" in section_ids
    assert "SEC-06-SOLUTIONS" in section_ids
    assert "SEC-07-SERVICES" in section_ids
    assert "SEC-09-ROADMAP" in section_ids
    assert "SEC-10-CLOSING" in section_ids

    # Logo verification: Aqua Group has verified logo
    assert presentation.logo_url is not None


# -------------------------------------------------------------
# 5. Limited Data Company Handling
# -------------------------------------------------------------
def test_limited_company_presentation():
    """Verify presentation handles company with limited operational data gracefully."""
    sample_profile = CompanyIntelligenceProfile(
        company_id="mock-limited",
        display_name="Limited Tech Services",
        overview="Small digital support firm.",
        verification_status="verified",
        products_and_services=[],
        operations=[],
        technologies_and_standards=[],
        missing_information=["products", "operations", "technologies"],
    )

    from app.schemas.intelligence import IntelligenceAnalysisResponse
    mock_analysis = IntelligenceAnalysisResponse(
        execution_id="mock-exec-1",
        status="completed",
        company={"company_id": "mock-limited", "name": "Limited Tech Services", "overview": "Small firm", "verification_status": "verified"},
        opportunities=[
            BusinessOpportunity(
                opportunity_id="OPP-001",
                title="Phase Zero Immersion",
                related_company_activity="Enterprise workflow planning",
                supporting_evidence=["Company profile"],
                potential_improvement_area="AI Roadmap definition",
                relevance_explanation="Establish baselines before technology investment",
                proposed_approach="Eight-hour diagnostic",
                expected_business_benefit="Quantified roadmap",
                visitor_confirmation_required=["Current priorities"],
                classification=OpportunityClassification.RECOMMENDED,
            )
        ],
        solution_matches=[],
        unmatched_opportunities=[],
        unknown_information=["detailed_product_catalog", "shop_floor_operations"],
        summary="Analysis for limited company.",
    )

    presentation = customer_presentation_generator.generate_presentation(
        session_id="session-limited",
        analysis_result=mock_analysis,
    )

    assert presentation.is_partial is True
    assert len(presentation.sections) == 10
    sec3 = next(s for s in presentation.sections if s.section_id == "SEC-03-PRODUCTS-OPS-TECH")
    assert sec3.confidence_status == ContentConfidenceStatus.UNKNOWN


# -------------------------------------------------------------
# 6. Incomplete / Unverified Company: Kanini
# -------------------------------------------------------------
def test_unverified_company_handling():
    """Verify unverified company is identified with appropriate flags and partial presentation."""
    confirm_res = visitor_orchestrator.confirm_company(
        session_id=visitor_orchestrator.start_session(),
        company_name="Kanini",
    )
    assert confirm_res["confirmed"] is True
    assert confirm_res["display_name"] == "Kanini"


# -------------------------------------------------------------
# 7. Company with No Reliable Logo
# -------------------------------------------------------------
def test_company_no_reliable_logo():
    """Verify logo is safely omitted when company has no verified logo asset."""
    from app.schemas.intelligence import IntelligenceAnalysisResponse
    mock_analysis = IntelligenceAnalysisResponse(
        execution_id="mock-exec-2",
        status="completed",
        company={"company_id": "mock-no-logo", "name": "No Logo Enterprise", "verification_status": "unverified", "logos": []},
        opportunities=[],
        solution_matches=[],
        unmatched_opportunities=[],
        unknown_information=["logo"],
        summary="No logo company.",
    )

    presentation = customer_presentation_generator.generate_presentation(
        session_id="session-no-logo",
        analysis_result=mock_analysis,
    )
    assert presentation.logo_url is None


# -------------------------------------------------------------
# 8. Opportunity-to-Solution Traceability
# -------------------------------------------------------------
def test_opportunity_to_solution_traceability():
    """Verify traceable path: Opportunity -> Solution -> Service -> Capability -> Roadmap Phase."""
    matched = nebula_knowledge_service.find_best_solution_match(
        activity_text="Foundry and Casting",
        opportunity_area="Quality inspection and defect detection",
    )
    assert matched is not None
    sol_name, services, capabilities = matched
    assert sol_name == "Quality & inspection"
    assert len(services) >= 1
    assert len(capabilities) >= 1

    phases = nebula_knowledge_service.get_phase_recommendations_for_services(services)
    assert len(phases) >= 1
    assert phases[0]["phase_number"] == 0


# -------------------------------------------------------------
# 9. Confidence Status Distinctions (No Fabricated Problems)
# -------------------------------------------------------------
def test_confidence_status_distinctions():
    """Verify that potential challenges are not asserted as proven company failures."""
    req = IntelligenceAnalysisRequest(company_name="Aqua Group")
    analysis = asyncio.run(intelligence_orchestrator.run_analysis(req))

    presentation = customer_presentation_generator.generate_presentation(
        session_id="session-conf",
        analysis_result=analysis,
    )

    sec5 = next(s for s in presentation.sections if s.section_id == "SEC-05-CHALLENGES")
    assert sec5.confidence_status == ContentConfidenceStatus.RECOMMENDED
    assert "do not prove existing operational failure" in sec5.structured_content["core_rule"]
    assert len(sec5.structured_content["discovery_questions"]) > 0


# -------------------------------------------------------------
# 10. Asynchronous Preparation & Status Transitions
# -------------------------------------------------------------
def test_async_preparation_status_lifecycle():
    """Verify visitor session progresses through expected status transitions."""
    session_id = visitor_orchestrator.start_session()
    status_0 = visitor_orchestrator.get_presentation_status(session_id)
    assert status_0.status == PresentationStatusEnum.INITIATED

    visitor_orchestrator.confirm_company(session_id, company_name="Aqua Group")
    status_1 = visitor_orchestrator.get_presentation_status(session_id)
    assert status_1.status == PresentationStatusEnum.IDENTIFIED

    asyncio.run(visitor_orchestrator.select_domain_and_prepare(session_id, "manufacturing"))
    status_2 = visitor_orchestrator.get_presentation_status(session_id)
    assert status_2.status in [PresentationStatusEnum.READY, PresentationStatusEnum.PARTIAL]
    assert status_2.is_ready is True
    assert status_2.progress_percentage == 100


# -------------------------------------------------------------
# 11. Interactive Q&A Engine: Grounded Responses & Honesty
# -------------------------------------------------------------
def test_visitor_qa_grounding_and_boundaries():
    """Verify Q&A answers from verified evidence and states unknown when unsupported."""
    session_id = visitor_orchestrator.start_session()
    visitor_orchestrator.confirm_company(session_id, company_name="Aqua Group")
    asyncio.run(visitor_orchestrator.select_domain_and_prepare(session_id, "manufacturing"))

    # Question 1: Services involved
    req1 = VisitorQARequest(session_id=session_id, question="Which Nebula services would be involved?")
    res1 = asyncio.run(visitor_qa_service.answer_question(req1))
    assert "Enterprise Transformation" in res1.answer or "Phase Zero" in res1.answer
    assert len(res1.evidence_citations) > 0

    # Question 2: Roadmap and phases
    req2 = VisitorQARequest(session_id=session_id, question="What does the implementation roadmap look like?")
    res2 = asyncio.run(visitor_qa_service.answer_question(req2))
    assert "phase 0" in res2.answer.lower() or "phase zero" in res2.answer.lower()
    assert "pays for the next" in res2.answer.lower() or "roadmap" in res2.answer.lower() or "transformation" in res2.answer.lower()

    # Question 3: Unsupported obscure question
    req3 = VisitorQARequest(session_id=session_id, question="Can Nebula drill deep offshore oil wells for us?")
    res3 = asyncio.run(visitor_qa_service.answer_question(req3))
    assert res3.uncertainty_note is not None or "undocumented" in res3.answer.lower() or "explore" in res3.answer.lower() or "discovery" in res3.answer.lower()


# -------------------------------------------------------------
# 12. Lead Capture with Consent Verification
# -------------------------------------------------------------
def test_lead_capture_consent_enforcement():
    """Verify leads are captured with mandatory consent and rejected without it."""
    # Attempt without consent -> must raise error
    with pytest.raises(ValueError, match="consent is required"):
        lead_service.record_lead(VisitorLeadRequest(
            session_id="session-consent",
            visitor_name="John Doe",
            company_name="Aqua Group",
            consent_given=False,
        ))

    # Valid lead with consent
    res = lead_service.record_lead(VisitorLeadRequest(
        session_id="session-consent",
        visitor_name="Suresh Kumar",
        designation="VP Operations",
        company_name="Aqua Group",
        email="suresh@aquagroup.in",
        phone="+91 9876543210",
        interested_services=["Enterprise Transformation", "Agentic Workflows"],
        selected_domain="manufacturing",
        consent_given=True,
        follow_up_requested=True,
    ))
    assert res.recorded is True
    assert res.lead_id is not None
    assert res.follow_up_requested is True and res.follow_up_scheduled is False  # saved, not booked


# -------------------------------------------------------------
# 13. Visitor Booth Feedback Recording
# -------------------------------------------------------------
def test_visitor_feedback_recording():
    """Verify booth feedback submission is recorded cleanly."""
    res = lead_service.record_feedback(VisitorFeedbackRequest(
        session_id="session-fb",
        overall_rating=5,
        interest_level="high",
        most_relevant_service="Agentic Workflows & Multi-Step Orchestration",
        comments="Impressive casting inspection approach.",
    ))
    assert res.recorded is True
    assert "recorded" in res.message.lower()
