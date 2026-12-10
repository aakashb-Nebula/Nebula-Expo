"""Comprehensive verification test suite for Phase 4.5 Intelligence Engine Enhancement.

Validates:
1. Reconciled Nebula Knowledge Base (Enterprise Transformation & Upskill dual paths)
2. Authoritative source change detection & provenance
3. All 10 Enterprise domains, 9 films + fallback, 9 services, 8 capabilities, 7 phases, 40 solutions
4. Upskill catalogue: exactly 7 categories, 23 courses, 149 modules, target audience mappings
5. Improvement approaches: without_ai, with_ai, and hybrid with anti-hallucination checks
6. Dual-path solution matching with verified Upskill course mappings
7. Complete 14-section Detailed Professional Solution Engineering presentation
8. Upgraded customer presentation narrative across all 10 presentation sections
9. Full backward compatibility with existing Phase 3 and Phase 4 contracts
"""
import hashlib
import json
import os
from pathlib import Path
import pytest

# the backend folder, wherever pytest is started from (backend/, as pytest.ini expects, or the repo root)
BACKEND = Path(__file__).resolve().parents[1]

from app.schemas.intelligence import (
    BusinessOpportunity,
    CompanyIntelligenceProfile,
    DetailedSolutionPresentation,
    ImprovementApproach,
    IntelligenceAnalysisResponse,
    MatchStatus,
    OpportunityClassification,
    SolutionMatch,
    TransformationPhaseDetail,
    UpskillCourseReference,
)
from app.schemas.visitor import (
    CustomerPresentationContent,
    PresentationSection,
)
from app.services.nebula_knowledge_service import (
    ENTERPRISE_DOMAINS,
    nebula_knowledge_service,
)
from app.agents.opportunity_analysis import opportunity_analysis_agent
from app.agents.solution_matching import solution_matching_agent
from app.services.presentation_generator import customer_presentation_generator


# -----------------------------------------------------------------------------
# 1. Source Reconciliation & Change Detection
# -----------------------------------------------------------------------------
def test_source_reconciliation_and_hashes():
    """Verify both HTML source files exist, have identical content hash, and track provenance."""
    html_1 = Path(BACKEND, "storage/source_documents/nebula.html")
    html_2 = Path(BACKEND, "storage/source_documents/Nebula Website Redesign v1 copy.html")

    assert html_1.exists(), f"Primary source {html_1} missing"
    assert html_2.exists(), f"Redesign copy {html_2} missing"

    with open(html_1, "rb") as f:
        hash_1 = hashlib.sha256(f.read()).hexdigest()
    with open(html_2, "rb") as f:
        hash_2 = hashlib.sha256(f.read()).hexdigest()

    assert hash_1 == hash_2, "Both source HTML files must have identical SHA-256 hash"
    assert hash_1 == "c6a3eb85cb1517dd2f69722235fe2e1c44f35b2dbff6ec4d6b10377de1c53256"

    # Source hashes change detection
    hashes = nebula_knowledge_service.compute_source_hashes()
    assert "nebula.html" in hashes
    assert hashes["nebula.html"] == hash_1


def test_source_comparison_artifacts_exist():
    """Verify source comparison and knowledge catalogue files exist in storage/processed."""
    comp_json = Path(BACKEND, "storage/processed/nebula_source_comparison.json")
    comp_md = Path(BACKEND, "storage/processed/nebula_source_comparison.md")
    catalogue_json = Path(BACKEND, "storage/processed/nebula_knowledge_catalogue.json")

    assert comp_json.exists(), "nebula_source_comparison.json must exist"
    assert comp_md.exists(), "nebula_source_comparison.md must exist"
    assert catalogue_json.exists(), "nebula_knowledge_catalogue.json must exist"

    with open(catalogue_json, "r", encoding="utf-8") as f:
        cat_data = json.load(f)

    assert "enterprise_transformation" in cat_data
    assert "upskill" in cat_data
    assert len(cat_data["upskill"]["courses"]) == 23
    assert len(cat_data["upskill"]["categories"]) == 7


# -----------------------------------------------------------------------------
# 2. Complete Authoritative Knowledge Base Verification
# -----------------------------------------------------------------------------
def test_enterprise_transformation_catalogue():
    """Verify complete Enterprise Transformation catalogue in nebula_knowledge_service."""
    nebula_knowledge_service.ensure_loaded()

    # 10 Enterprise Domains
    domains = nebula_knowledge_service.get_enterprise_domains()
    assert len(domains) == 10
    domain_ids = [d["id"] for d in domains]
    assert "it-saas" in domain_ids
    assert "other" in domain_ids
    assert "marketing" in domain_ids
    assert "general" not in domain_ids

    # 9 Films + Fallback
    films = nebula_knowledge_service.get_domain_films()
    assert len(films) == 10
    assert films["marketing"]["fallback"] is True
    assert films["other"]["has_film"] is True

    # 9 Services
    services = nebula_knowledge_service.get_services()
    assert len(services) == 9
    service_names = [s["name"] for s in services]
    assert "Enterprise Transformation" in service_names
    assert "Upskill & Future-Ready Learning" in service_names
    assert "Phase Zero Immersion & AI Goal Mapping" in service_names

    # 8 Capabilities
    capabilities = nebula_knowledge_service.get_capabilities()
    assert len(capabilities) == 8
    cap_names = [c["name"] for c in capabilities]
    assert "Computer Vision & Multimodal AI" in cap_names
    assert "Multi-Agent Orchestration & Enterprise Workflows" in cap_names
    assert "Data Privacy, Compliance & Responsible AI (DPDP)" in cap_names

    # 7 Transformation Phases (0 to 6)
    phases = nebula_knowledge_service.get_transformation_phases()
    assert len(phases) == 7
    assert 0 in phases
    assert 6 in phases

    # 40 Solutions
    solutions = nebula_knowledge_service.get_solutions()
    assert len(solutions) == 40

    # 4 Delivery Steps
    steps = nebula_knowledge_service.get_et_delivery_steps()
    assert len(steps) == 4
    assert steps[0]["title"] == "Discover, together"
    assert steps[3]["title"] == "Own it, grow it"


def test_upskill_catalogue_structure():
    """Verify exactly 7 categories, 23 courses, 149 modules in Upskill catalogue."""
    nebula_knowledge_service.ensure_loaded()

    categories = nebula_knowledge_service.get_upskill_categories()
    assert len(categories) == 7
    cat_ids = [c["id"] for c in categories]
    assert cat_ids == [
        "ai-foundations",
        "ai-building",
        "automation",
        "applied-ai",
        "robotics",
        "education",
        "safety",
    ]

    courses = nebula_knowledge_service.get_upskill_courses()
    assert len(courses) == 23

    # Total modules across all courses must equal exactly 149
    total_modules = sum(len(c.get("modules", [])) for c in courses)
    assert total_modules == 149

    # Check key specific courses
    cv_course = nebula_knowledge_service.get_upskill_course("computer-vision-multimodal-ai")
    assert cv_course is not None
    assert cv_course["category"] == "applied-ai"
    assert len(cv_course["modules"]) == 7

    n8n_course = nebula_knowledge_service.get_upskill_course("n8n-workflow-automation")
    assert n8n_course is not None
    assert n8n_course["category"] == "automation"
    assert len(n8n_course["modules"]) == 7

    ros2_course = nebula_knowledge_service.get_upskill_course("ros2-connected-robotics")
    assert ros2_course is not None
    assert ros2_course["category"] == "robotics"
    assert len(ros2_course["modules"]) == 6

    dpdp_course = nebula_knowledge_service.get_upskill_course("dpdp-data-privacy")
    assert dpdp_course is not None
    assert dpdp_course["category"] == "safety"
    assert len(dpdp_course["modules"]) == 5


# -----------------------------------------------------------------------------
# 3. Improvement Opportunity Analysis (without_ai, with_ai, hybrid)
# -----------------------------------------------------------------------------
def test_opportunity_improvement_approaches():
    """Verify Agent 2 generates opportunities with without_ai, with_ai, and hybrid approaches."""
    profile = CompanyIntelligenceProfile(
        company_id="comp-mfg-01",
        display_name="Apex Precision Engineering",
        verification_status="verified",
        industries=["Manufacturing, Engineering & EPC"],
        manufacturing_processes=["Foundry Casting", "Precision CNC Machining"],
        products_and_services=[
            {"name": "Hydraulic Submersible Pumps", "category": "Industrial Equipment"},
            {"name": "Cast Iron Impellers", "category": "Castings"},
        ],
        operations=[
            {"operation_name": "Foundry Casting", "department": "Production"},
            {"operation_name": "CNC Machining", "department": "Machining"},
            {"operation_name": "Preventive Maintenance", "department": "Maintenance"},
        ],
        technologies_and_standards=[
            {"technology_name": "5-Axis CNC Milling Centers"},
            {"technology_name": "Induction Melting Furnaces"},
        ],
    )

    opps = opportunity_analysis_agent._generate_deterministic_opportunities(profile)
    assert len(opps) >= 2

    # Check first opportunity (CV Defect Inspection)
    opp1 = opps[0]
    assert opp1.improvement_approach == ImprovementApproach.WITH_AI
    assert opp1.without_ai_alternative is not None
    assert len(opp1.without_ai_alternative) > 20
    assert opp1.with_ai_enhancement is not None
    assert len(opp1.prerequisites_and_dependencies) >= 1
    assert opp1.priority_score > 0.8
    assert opp1.feasibility in ["HIGH", "MEDIUM", "FOUNDATIONAL"]

    # Check second opportunity (Production Planning)
    opp2 = opps[1]
    assert opp2.improvement_approach == ImprovementApproach.HYBRID
    assert opp2.without_ai_alternative is not None
    assert opp2.with_ai_enhancement is not None

    # Anti-hallucination checks: no fabricated ROI percentages or dollar figures
    for opp in opps:
        benefit_text = opp.expected_business_benefit.lower()
        assert "%" not in benefit_text, f"Fabricated percentage found in: {benefit_text}"
        assert "$" not in benefit_text, f"Fabricated dollar amount found in: {benefit_text}"
        assert "crore" not in benefit_text, f"Fabricated financial claim found in: {benefit_text}"


# -----------------------------------------------------------------------------
# 4. Upskill Course Matching for Opportunities
# -----------------------------------------------------------------------------
def test_upskill_course_opportunity_matching():
    """Verify find_upskill_courses_for_opportunity maps appropriate courses."""
    nebula_knowledge_service.ensure_loaded()

    # Computer Vision / Defect Inspection
    cv_matches = nebula_knowledge_service.find_upskill_courses_for_opportunity(
        "Computer Vision defect inspection in casting",
        target_role="Operations & Engineers",
    )
    assert len(cv_matches) > 0
    assert any(c["course_id"] == "computer-vision-multimodal-ai" for c in cv_matches)

    # Workflow Automation
    auto_matches = nebula_knowledge_service.find_upskill_courses_for_opportunity(
        "n8n workflow automation and ERP synchronization",
        target_role="Operations & IT",
    )
    assert len(auto_matches) > 0
    assert any(c["course_id"] == "n8n-workflow-automation" for c in auto_matches)

    # Robotics
    robot_matches = nebula_knowledge_service.find_upskill_courses_for_opportunity(
        "Industrial robotic arm programming ROS 2",
        target_role="Engineers",
    )
    assert len(robot_matches) > 0
    assert any(c["course_id"] == "ros2-connected-robotics" for c in robot_matches)

    # DPDP Compliance
    privacy_matches = nebula_knowledge_service.find_upskill_courses_for_opportunity(
        "Data privacy governance and DPDP Act compliance",
        target_role="Leadership & IT",
    )
    assert len(privacy_matches) > 0
    assert any(c["course_id"] == "dpdp-data-privacy" for c in privacy_matches)


# -----------------------------------------------------------------------------
# 5. Dual-Path Solution Matching & 14-Section Detailed Presentation
# -----------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_solution_matching_with_detailed_14_section_presentation():
    """Verify Agent 3 generates verified Enterprise Transformation, Upskill, and 14-section plans."""
    opp = BusinessOpportunity(
        opportunity_id="OPP-001",
        title="Computer Vision-Based Defect Inspection for Foundry Casting",
        related_company_activity="Foundry casting and surface finishing",
        supporting_evidence=["Documented induction furnaces and casting lines."],
        potential_improvement_area="Quality inspection and defect detection",
        relevance_explanation="Surface porosity in castings must be caught early.",
        proposed_approach="Deploy high-speed edge computer vision cameras.",
        expected_business_benefit="Early defect containment and reduced rework.",
        visitor_confirmation_required=["What is current inspection line speed?"],
        confidence_level=0.90,
        classification=OpportunityClassification.INFERRED,
        improvement_approach=ImprovementApproach.WITH_AI,
        without_ai_alternative="Physical Go/No-Go templates and double-operator inspection.",
        with_ai_enhancement="Real-time multi-angle edge vision models.",
        prerequisites_and_dependencies=["Calibrated line lighting"],
        priority_score=0.92,
        feasibility="HIGH",
    )

    profile = CompanyIntelligenceProfile(
        company_id="comp-cri-pumps",
        display_name="C.R.I. Pumps Private Limited",
        verification_status="verified",
        industries=["Manufacturing, Engineering & EPC"],
        manufacturing_processes=["Foundry Casting", "Machining"],
        products_and_services=[{"name": "Submersible Pumps", "category": "Pumps"}],
        operations=[{"operation_name": "Foundry Casting", "department": "Manufacturing"}],
    )

    result = await solution_matching_agent.execute({
        "opportunities": [opp.model_dump()],
        "profile": profile.model_dump(),
        "selected_domain": "manufacturing",
    })

    assert result["matched_count"] == 1
    match_dict = result["solution_matches"][0]

    # Verify Enterprise Transformation fit
    assert match_dict["enterprise_transformation_fit"] is not None
    assert match_dict["nebula_solution"] == "Quality & inspection"
    assert len(match_dict["nebula_services"]) > 0

    # Verify Upskill fit
    assert match_dict["upskill_fit"] is not None
    assert len(match_dict["recommended_courses"]) > 0
    first_course = match_dict["recommended_courses"][0]
    assert first_course["course_id"] == "computer-vision-multimodal-ai"
    assert first_course["modules_count"] == 7

    # Verify Detailed 14-Section Solution Presentation
    detailed = match_dict["detailed_presentation"]
    assert detailed is not None

    # Section 1: Solution Identity
    assert detailed["solution_id"] == "SOL-ENG-OPP-001"
    assert "Quality & inspection" in detailed["solution_title"]

    # Section 2: Company Business Context
    assert "C.R.I. Pumps Private Limited" in detailed["company_business_context"]

    # Section 3: Current State & Opportunity
    assert len(detailed["current_state_and_opportunity"]) > 20

    # Section 4: Why Improvement Matters
    assert len(detailed["why_improvement_matters"]) > 20

    # Section 5: Improvement Approach Comparison
    assert detailed["improvement_approach"] == "with_ai"
    assert detailed["without_ai_path"] is not None
    assert detailed["with_ai_path"] is not None
    assert detailed["approach_tradeoff_summary"] is not None

    # Section 6: Proposed Solution
    assert "Quality & inspection" in detailed["proposed_solution"]

    # Section 7: How the Solution Works (Operational Mechanics)
    how = detailed["how_solution_works"]
    assert len(how["inputs"]) >= 2
    assert len(how["processing"]) >= 2
    assert len(how["outputs"]) >= 2
    assert len(how["human_oversight"]) >= 2

    # Section 8: Solution Architecture & Technical Components
    arch = detailed["solution_architecture_and_components"]
    assert "edge_layer" in arch
    assert "central_layer" in arch
    assert "integration_layer" in arch
    assert "security_guardrails" in arch

    # Section 9: Nebula Staged Delivery Approach
    deliv = detailed["nebula_delivery_approach"]
    assert "step_1" in deliv
    assert "step_4" in deliv

    # Section 10: Technologies Involved
    assert len(detailed["technologies_involved"]) >= 2

    # Section 11: Expected Business Value (No fabricated ROI)
    val = detailed["expected_business_value"]
    assert len(val["qualitative_benefits"]) >= 2
    assert len(val["target_kpi_metrics"]) >= 2
    for b in val["qualitative_benefits"]:
        assert "%" not in b and "$" not in b

    # Section 12: Implementation Roadmap
    roadmap = detailed["implementation_roadmap"]
    assert "Phase Zero" in roadmap["entry_point"]
    assert len(roadmap["staged_phases"]) >= 1

    # Section 13: Upskill & Employee Adoption
    upskill = detailed["upskill_and_employee_adoption"]
    assert len(upskill["recommended_courses"]) >= 1
    assert "change_management" in upskill

    # Section 14: Risks & Visitor Questions
    assert len(detailed["risks_and_considerations"]) >= 2
    assert len(detailed["questions_for_visitor"]) >= 1


# -----------------------------------------------------------------------------
# 6. Customer Presentation Narrative (Upgraded 10 Sections)
# -----------------------------------------------------------------------------
def test_upgraded_customer_presentation_sections():
    """Verify CustomerPresentationGenerator incorporates Phase 4.5 improvements across 10 sections."""
    opp = BusinessOpportunity(
        opportunity_id="OPP-001",
        title="Predictive Maintenance for Heavy Earthmoving Fleets",
        related_company_activity="Heavy equipment fleet management and mining operations",
        supporting_evidence=["Verified fleet of continuous haulers and excavators."],
        potential_improvement_area="Predictive maintenance",
        relevance_explanation="Preventive machinery servicing prevents unplanned stoppage.",
        proposed_approach="Deploy IoT vibration and temperature telemetry.",
        expected_business_benefit="Transition from reactive breakdown to predictive servicing.",
        visitor_confirmation_required=["Are machines fitted with telemetry sensors?"],
        confidence_level=0.88,
        classification=OpportunityClassification.INFERRED,
        improvement_approach=ImprovementApproach.WITH_AI,
        without_ai_alternative="Calendar-based servicing logbooks and operator daily fluid inspections.",
        with_ai_enhancement="Real-time predictive telemetry anomaly detection.",
        prerequisites_and_dependencies=["CAN-bus sensor interfaces"],
        priority_score=0.85,
        feasibility="MEDIUM",
    )

    phase_detail = TransformationPhaseDetail(
        phase_number=0,
        name="Phase 0: Define AI goals & ROI baselines",
        focus="Define AI goals & ROI baselines",
        duration_weeks=1,
        objectives=["Establish ROI baseline"],
        deliverables=["Executive AI Goal Matrix"],
        relevance_justification="Diagnostic entry point",
    )

    upskill_ref = UpskillCourseReference(
        course_id="ai-production-manufacturing",
        course_title="AI for Production & Manufacturing",
        category="applied-ai",
        target_role="Operations & Plant Managers",
        modules_count=6,
        relevant_modules=["Predictive Maintenance & Asset Health"],
        learning_outcome="Enables plant teams to interpret predictive health telemetry.",
    )

    match = SolutionMatch(
        opportunity_id="OPP-001",
        opportunity_title=opp.title,
        nebula_solution="Maintenance",
        solution_description="Industrial equipment telemetry and maintenance.",
        nebula_services=["Enterprise Transformation", "Agentic Workflows & Multi-Step Orchestration"],
        capabilities=["Machine Learning & Data Intelligence", "Multi-Agent Orchestration & Enterprise Workflows"],
        transformation_phases=[phase_detail],
        verified_relationships=[{"service": "Enterprise Transformation", "database_verified": True}],
        relevance_explanation="Applies directly to heavy mining fleets.",
        proposed_approach="Staged telemetry rollout.",
        match_status=MatchStatus.VERIFIED,
        match_confidence=0.92,
        unresolved_requirements=opp.visitor_confirmation_required,
        enterprise_transformation_fit={"primary_service": "Enterprise Transformation"},
        upskill_fit={"focus": "Plant operations training"},
        recommended_courses=[upskill_ref],
    )

    analysis_res = IntelligenceAnalysisResponse(
        execution_id="exec-test-01",
        status="completed",
        company={
            "company_id": "comp-thriveni",
            "name": "Thriveni Earthmovers Private Limited",
            "verification_status": "verified",
            "overview": "India's largest mining MDO company operating heavy fleets.",
            "industries": ["Manufacturing, Engineering & EPC"],
            "products": [{"name": "Contract Mining Operations"}],
            "operations": [{"operation_name": "Fleet Maintenance"}],
        },
        selected_domain={"id": "manufacturing", "name": "Manufacturing, Engineering & EPC"},
        opportunities=[opp],
        solution_matches=[match],
        unmatched_opportunities=[],
        unknown_information=[],
        summary="Thriveni fleet intelligence analysis.",
    )

    pres = customer_presentation_generator.generate_presentation(
        session_id="sess-test-45",
        analysis_result=analysis_res,
    )

    assert len(pres.sections) == 10

    # Section 4: Opportunities contains improvement_approach
    sec4 = next(s for s in pres.sections if s.section_id == "SEC-04-OPPORTUNITIES")
    opp_item = sec4.structured_content["opportunities"][0]
    assert opp_item["improvement_approach"] == "with_ai"
    assert opp_item["without_ai_alternative"] is not None
    assert opp_item["with_ai_enhancement"] is not None

    # Section 6: Solutions contains recommended upskill courses
    sec6 = next(s for s in pres.sections if s.section_id == "SEC-06-SOLUTIONS")
    assert len(sec6.structured_content["recommended_upskill_courses"]) >= 1

    # Section 7: Services contains 4-step delivery
    sec7 = next(s for s in pres.sections if s.section_id == "SEC-07-SERVICES")
    assert "delivery_steps" in sec7.structured_content
    assert len(sec7.structured_content["delivery_steps"]) == 4

    # Section 10: Closing contains dual path delivery commitment
    sec10 = next(s for s in pres.sections if s.section_id == "SEC-10-CLOSING")
    assert "dual_path_delivery" in sec10.structured_content
    assert "enterprise_transformation" in sec10.structured_content["dual_path_delivery"]
    assert "workforce_upskilling" in sec10.structured_content["dual_path_delivery"]


# -----------------------------------------------------------------------------
# 7. Backward Compatibility
# -----------------------------------------------------------------------------
def test_schema_backward_compatibility():
    """Verify that models with or without Phase 4.5 fields parse without error."""
    # Legacy Phase 3 BusinessOpportunity payload without new fields
    legacy_opp_dict = {
        "opportunity_id": "OPP-LEGACY",
        "title": "Legacy Opportunity",
        "related_company_activity": "Casting",
        "supporting_evidence": ["Evidence 1"],
        "potential_improvement_area": "Quality",
        "relevance_explanation": "Relevant",
        "proposed_approach": "Approach",
        "expected_business_benefit": "Benefit",
        "visitor_confirmation_required": ["Q1"],
        "confidence_level": 0.8,
        "classification": "INFERRED",
        "evidence_references": ["http://example.com"],
    }
    opp = BusinessOpportunity(**legacy_opp_dict)
    assert opp.improvement_approach == ImprovementApproach.WITH_AI
    assert opp.priority_score == 0.8
    assert opp.feasibility == "HIGH"

    # Legacy SolutionMatch payload without new fields
    legacy_match_dict = {
        "opportunity_id": "OPP-LEGACY",
        "opportunity_title": "Legacy Opportunity",
        "nebula_solution": "Quality & inspection",
        "solution_description": "Quality solution",
        "nebula_services": ["Enterprise Transformation"],
        "capabilities": ["Computer Vision & Multimodal AI"],
        "transformation_phases": [],
        "verified_relationships": [],
        "relevance_explanation": "Relevance",
        "proposed_approach": "Approach",
        "evidence_references": [],
        "match_status": "verified",
        "match_confidence": 0.9,
        "unresolved_requirements": [],
    }
    match = SolutionMatch(**legacy_match_dict)
    assert match.enterprise_transformation_fit is None
    assert match.upskill_fit is None
    assert match.recommended_courses == []
    assert match.detailed_presentation is None
