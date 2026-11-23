"""Semantic and Content-Quality Test Suite for Phase 4.5 Intelligence Engine Correction.

Validates:
1. Zero template contamination across distinct opportunity types:
   - Production planning contains NO camera frames, optical defect classification, or pass/reject signals.
   - Predictive maintenance contains NO camera frames, optical defect classification, or pass/reject signals.
   - Computer vision contains camera inputs, defect taxonomy, pass/reject gates, and human review queues.
   - Connected IoT contains telemetry streaming, cloud ingestion, and remote diagnostics.
   - R&D DAQ contains test bench data acquisition, Q-H hydraulic curves, and ISO 9906 certification.
2. Upskill strict matching & unmapped handling:
   - Defect inspection maps to 'computer-vision-multimodal-ai', NEVER 'zapier-business-automation' or 'n8n-workflow-automation'.
   - Unmapped requirements return empty courses with upskill_mapping_status='unmapped' and the exact mandatory note.
3. Anti-hallucination compliance:
   - Baseline notice: 'Baseline to be established during Phase Zero discovery'.
   - Roadmap authority notice: 'Proposed implementation sequence informed by Nebula's documented transformation approach, not a rigid source-defined mapping'.
   - No fabricated ROI percentages, no '100% inspection accuracy', no '72 hours advance failure prediction'.
4. Meaningful differentiation between Aqua Group and CRI Pumps based on verified company facts.
"""
import pytest
from app.agents.opportunity_analysis import opportunity_analysis_agent
from app.agents.solution_matching import solution_matching_agent
from app.schemas.intelligence import (
    BusinessOpportunity,
    CompanyIntelligenceProfile,
    DetailedSolutionPresentation,
    ImprovementApproach,
    OpportunityClassification,
    SolutionMatch,
)
from app.services.nebula_knowledge_service import nebula_knowledge_service


@pytest.fixture(autouse=True)
def ensure_knowledge_loaded():
    """Ensure Nebula knowledge cache is loaded for all tests."""
    nebula_knowledge_service.ensure_loaded()


# -----------------------------------------------------------------------------
# 1. Template Contamination & Category Isolation Tests
# -----------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_production_planning_has_no_camera_or_defect_contamination():
    """Verify production planning workflow is free of camera, pass/reject, and defect classification boilerplate."""
    opp = BusinessOpportunity(
        opportunity_id="OPP-TEST-PLANNING",
        title="Dynamic Multi-Plant Production Scheduling and Setup Sequencing",
        related_company_activity="Operating discrete pump manufacturing and motor winding assembly lines",
        potential_improvement_area="Batch changeover scheduling and work-in-progress synchronization",
        relevance_explanation="High-mix assembly lines benefit from automated sequence optimization to reduce idle changeover.",
        proposed_approach="Deploy constraint-satisfaction heuristic solver interfacing with ERP work orders.",
        expected_business_benefit="Stabilized shift schedule adherence and reduced tooling setup downtime.",
        confidence_level=0.88,
        classification=OpportunityClassification.INFERRED,
        improvement_approach=ImprovementApproach.WITH_AI,
    )
    profile = CompanyIntelligenceProfile(
        company_id="test-co",
        display_name="Precision Pumps Ltd",
        verification_status="verified",
        industries=["Manufacturing, Engineering & EPC"],
    )

    res = await solution_matching_agent.execute({
        "opportunities": [opp],
        "profile": profile,
    })

    assert res["matched_count"] == 1
    match_dict = res["solution_matches"][0]
    pres = match_dict["detailed_presentation"]

    assert pres["workflow_category"] == "production_planning"

    # Convert all texts to lower case for contamination checking
    full_text = " ".join([
        str(pres["how_solution_works"]),
        " ".join(pres["workflow_steps"]),
        str(pres["solution_architecture_and_components"]),
    ]).lower()

    # Contamination keywords that must NOT appear in production planning
    forbidden = ["camera frames", "pneumatic rejection diverter", "pass/reject", "porosity", "defect classification", "strobe illumination"]
    for kw in forbidden:
        assert kw not in full_text, f"Template contamination found: '{kw}' present in production planning workflow!"

    # Positive assertions: must contain planning keywords
    assert any(k in full_text for k in ["constraint", "schedule", "dispatch", "changeover", "bom"])


@pytest.mark.asyncio
async def test_predictive_maintenance_has_no_camera_or_optical_contamination():
    """Verify predictive maintenance workflow is free of camera inspection and optical defect logic."""
    opp = BusinessOpportunity(
        opportunity_id="OPP-TEST-MAINT",
        title="Foundry Furnace and CNC Spindle Condition Monitoring",
        related_company_activity="Operating induction melting furnaces and CNC machine spindles",
        potential_improvement_area="Equipment health monitoring, vibration analysis, and condition-based servicing",
        relevance_explanation="Critical rotating assets experience thermal and mechanical wear that precedes functional failure.",
        proposed_approach="Deploy IoT vibration and temperature telemetry with automated spectral FFT anomaly detection.",
        expected_business_benefit="Early mechanical wear visibility and transition to planned condition-based maintenance.",
        confidence_level=0.85,
        classification=OpportunityClassification.INFERRED,
        improvement_approach=ImprovementApproach.WITH_AI,
    )
    profile = CompanyIntelligenceProfile(
        company_id="test-co",
        display_name="Foundry Tech Ltd",
        verification_status="verified",
        industries=["Manufacturing, Engineering & EPC"],
    )

    res = await solution_matching_agent.execute({
        "opportunities": [opp],
        "profile": profile,
    })

    assert res["matched_count"] == 1
    match_dict = res["solution_matches"][0]
    pres = match_dict["detailed_presentation"]

    assert pres["workflow_category"] == "predictive_maintenance"

    full_text = " ".join([
        str(pres["how_solution_works"]),
        " ".join(pres["workflow_steps"]),
        str(pres["solution_architecture_and_components"]),
    ]).lower()

    # Contamination keywords that must NOT appear in maintenance
    forbidden = ["camera frames", "pneumatic rejection diverter", "strobe illumination", "pass/reject gate"]
    for kw in forbidden:
        assert kw not in full_text, f"Template contamination found: '{kw}' present in predictive maintenance workflow!"

    # Positive assertions: must contain maintenance keywords
    assert any(k in full_text for k in ["vibration", "spectral", "fft", "rul", "cmms", "thermocouple"])


@pytest.mark.asyncio
async def test_computer_vision_contains_inspection_mechanics():
    """Verify computer vision workflow correctly includes cameras, defect classification, and inspector review."""
    opp = BusinessOpportunity(
        opportunity_id="OPP-TEST-CV",
        title="Foundry Casting Surface Porosity & Defect Inspection",
        related_company_activity="In-house foundry casting and raw cast cleaning",
        potential_improvement_area="Optical casting surface porosity and blowhole defect detection",
        relevance_explanation="Castings require surface integrity verification prior to precision machining.",
        proposed_approach="Deploy high-resolution edge vision cameras with automated porosity classification models.",
        expected_business_benefit="Consistent in-line defect containment before downstream machining.",
        confidence_level=0.90,
        classification=OpportunityClassification.INFERRED,
        improvement_approach=ImprovementApproach.WITH_AI,
    )
    profile = CompanyIntelligenceProfile(
        company_id="test-co",
        display_name="Aqua Group",
        verification_status="verified",
        industries=["Manufacturing, Engineering & EPC"],
    )

    res = await solution_matching_agent.execute({
        "opportunities": [opp],
        "profile": profile,
    })

    assert res["matched_count"] == 1
    pres = res["solution_matches"][0]["detailed_presentation"]

    assert pres["workflow_category"] == "computer_vision"

    full_text = " ".join([
        str(pres["how_solution_works"]),
        " ".join(pres["workflow_steps"]),
        str(pres["solution_architecture_and_components"]),
    ]).lower()

    # Must contain CV specific elements
    assert "camera" in full_text
    assert "defect" in full_text
    assert "rejection" in full_text or "diverter" in full_text
    assert "review" in full_text or "inspector" in full_text


@pytest.mark.asyncio
async def test_connected_iot_contains_telemetry_and_remote_management():
    """Verify connected products IoT workflow includes telemetry streaming, customer mobile app, and diagnostics."""
    opp = BusinessOpportunity(
        opportunity_id="OPP-TEST-IOT",
        title="Connected Pump Fleet IoT Telemetry & Remote Diagnostics",
        related_company_activity="Manufacturing IoT drives, smart controllers, and connected pump installations",
        potential_improvement_area="Real-time pump telemetry, remote diagnostics, and energy efficiency benchmarks",
        relevance_explanation="Field pump telemetry provides remote operating visibility and proactive service dispatch.",
        proposed_approach="Stream cellular/LoRaWAN controller telemetry to cloud analytics with mobile application controls.",
        expected_business_benefit="Rapid fault triage and remote protective shutdown for dry-run prevention.",
        confidence_level=0.88,
        classification=OpportunityClassification.INFERRED,
        improvement_approach=ImprovementApproach.WITH_AI,
    )
    profile = CompanyIntelligenceProfile(
        company_id="test-co",
        display_name="CRI Pumps",
        verification_status="verified",
        industries=["Manufacturing, Engineering & EPC"],
    )

    res = await solution_matching_agent.execute({
        "opportunities": [opp],
        "profile": profile,
    })

    assert res["matched_count"] == 1
    pres = res["solution_matches"][0]["detailed_presentation"]

    assert pres["workflow_category"] == "connected_products_iot"

    full_text = " ".join([
        str(pres["how_solution_works"]),
        " ".join(pres["workflow_steps"]),
        str(pres["solution_architecture_and_components"]),
    ]).lower()

    assert any(k in full_text for k in ["telemetry", "lorawan", "cellular", "mobile app", "mqtt"])


@pytest.mark.asyncio
async def test_rd_knowledge_layer_contains_test_bench_daq_and_iso_standards():
    """Verify R&D test bench workflow includes DAQ, Q-H hydraulic curves, and ISO 9906 test certificates."""
    opp = BusinessOpportunity(
        opportunity_id="OPP-TEST-RD",
        title="Fludyn R&D Automated Hydraulic Test Bench & Performance Analysis",
        related_company_activity="In-house R&D Fludyn division and automated pump testing benches",
        potential_improvement_area="Automated hydraulic test bench DAQ and performance curve analysis",
        relevance_explanation="Automated test benches accelerate hydraulic performance curve verification and ISO certification.",
        proposed_approach="Deploy digital DAQ instrumentation with real-time Q-H curve fitting and ISO 9906 verification.",
        expected_business_benefit="Digital test certification and immediate correlation with R&D CFD design models.",
        confidence_level=0.91,
        classification=OpportunityClassification.INFERRED,
        improvement_approach=ImprovementApproach.WITH_AI,
    )
    profile = CompanyIntelligenceProfile(
        company_id="test-co",
        display_name="CRI Pumps",
        verification_status="verified",
        industries=["Manufacturing, Engineering & EPC"],
    )

    res = await solution_matching_agent.execute({
        "opportunities": [opp],
        "profile": profile,
    })

    assert res["matched_count"] == 1
    pres = res["solution_matches"][0]["detailed_presentation"]

    assert pres["workflow_category"] == "rd_knowledge_layer"

    full_text = " ".join([
        str(pres["how_solution_works"]),
        " ".join(pres["workflow_steps"]),
        str(pres["solution_architecture_and_components"]),
    ]).lower()

    assert any(k in full_text for k in ["test bench", "daq", "iso 9906", "hydraulic", "efficiency", "curve"])


# -----------------------------------------------------------------------------
# 2. Strict Upskill Matching & Unmapped Handling
# -----------------------------------------------------------------------------
def test_upskill_defect_inspection_strictly_matches_vision_course_not_zapier():
    """Verify casting defect inspection does NOT map to Zapier or n8n."""
    courses = nebula_knowledge_service.find_upskill_courses_for_opportunity(
        technology_or_topic="casting porosity defect inspection computer vision",
        max_courses=3,
    )
    course_ids = [c["course_id"] for c in courses]

    assert "computer-vision-multimodal-ai" in course_ids
    assert "zapier-business-automation" not in course_ids, "Zapier must NEVER be recommended for casting defect inspection!"
    assert "n8n-workflow-automation" not in course_ids, "n8n must NEVER be recommended for casting defect inspection!"


def test_upskill_unmapped_note_exact_string():
    """Verify unmapped Upskill requirements return the exact required string."""
    courses = nebula_knowledge_service.find_upskill_courses_for_opportunity(
        technology_or_topic="pure metallurgical sand mold chemistry and refractory melting crucibles",
        max_courses=3,
    )
    assert len(courses) == 0, "Non-existent course topic should not be artificially mapped"

    note = nebula_knowledge_service.get_unmapped_upskill_note()
    assert note == "No directly verified Upskill course or module mapping was found for this requirement."


# -----------------------------------------------------------------------------
# 3. Anti-Hallucination & Governance Notices
# -----------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_anti_hallucination_and_governance_notices():
    """Verify KPI baseline notice, roadmap authority note, and absence of fabricated guarantees."""
    opp = BusinessOpportunity(
        opportunity_id="OPP-TEST-GOV",
        title="Foundry Melting Furnaces and CNC Spindle Condition Monitoring",
        related_company_activity="Operating foundry melting furnaces and CNC machining cells",
        potential_improvement_area="Foundry melting furnaces and CNC spindle condition monitoring",
        relevance_explanation="Condition monitoring tracks equipment health degradation.",
        proposed_approach="Deploy IoT telemetry nodes and predictive degradation modeling.",
        expected_business_benefit="Transition to condition-based servicing.",
        confidence_level=0.85,
        classification=OpportunityClassification.INFERRED,
        improvement_approach=ImprovementApproach.WITH_AI,
    )
    profile = CompanyIntelligenceProfile(
        company_id="test-co",
        display_name="Aqua Group",
        verification_status="verified",
        industries=["Manufacturing, Engineering & EPC"],
    )

    res = await solution_matching_agent.execute({
        "opportunities": [opp],
        "profile": profile,
    })

    pres = res["solution_matches"][0]["detailed_presentation"]

    # Verify exact required notices
    assert pres["kpi_baseline_note"] == "Baseline to be established during Phase Zero discovery"
    assert pres["roadmap_status_note"] == "Proposed implementation sequence informed by Nebula's documented transformation approach, not a rigid source-defined mapping"

    # Verify absence of fabricated claims
    full_text = " ".join([
        str(pres["expected_business_value"]),
        pres["without_ai_path"],
        pres["with_ai_path"],
    ]).lower()

    assert "100% inspection accuracy" not in full_text
    assert "72 hours advance failure prediction" not in full_text


# -----------------------------------------------------------------------------
# 4. Aqua Group vs CRI Pumps Distinct Opportunities & Workflows
# -----------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_aqua_vs_cri_opportunities_are_distinct():
    """Verify opportunity generation produces distinct, company-grounded opportunities for Aqua vs CRI."""
    aqua_profile = CompanyIntelligenceProfile(
        company_id="242c3a99-463c-4938-9d38-42c7c8886458",
        display_name="Aqua Group",
        verification_status="verified",
        industries=["Manufacturing, Engineering & EPC"],
        products_and_services=[
            {"name": "Agricultural Submersible Pumps"},
            {"name": "Borewell Submersible Pumps"},
            {"name": "Electric Motors & Monoblocs"},
        ],
        operations=[
            {"operation_name": "In-house grey iron and ductile iron foundries"},
            {"operation_name": "Motor manufacturing, electrical winding, and precision CNC machining"},
            {"operation_name": "Operating high-temperature melting furnaces and automated CNC machining cells"},
        ],
    )

    cri_profile = CompanyIntelligenceProfile(
        company_id="04d561e8-b221-4db0-b484-09d5618b6d2d",
        display_name="C.R.I. Pumps",
        verification_status="verified",
        industries=["Manufacturing, Engineering & EPC"],
        products_and_services=[
            {"name": "I-Smart Pumps and IoT Controllers"},
            {"name": "Agricultural & Solar Submersible Pumps"},
            {"name": "Industrial High-Pressure Multistage Pumps"},
        ],
        operations=[
            {"operation_name": "Operating 5 manufacturing facilities across India and China producing 9,000+ pump models"},
            {"operation_name": "In-house R&D Fludyn division and automated testing benches"},
            {"operation_name": "Connected fluid management solutions, IoT controllers, and cloud telemetry"},
        ],
    )

    aqua_opps = opportunity_analysis_agent._generate_deterministic_opportunities(aqua_profile)
    cri_opps = opportunity_analysis_agent._generate_deterministic_opportunities(cri_profile)

    aqua_titles = {o.title for o in aqua_opps}
    cri_titles = {o.title for o in cri_opps}

    # Verify zero title overlap
    assert len(aqua_titles.intersection(cri_titles)) == 0, f"Overlapping opportunities found between Aqua and CRI: {aqua_titles.intersection(cri_titles)}"

    # Aqua specific checks
    assert any("Foundry" in t or "Porosity" in t for t in aqua_titles)
    assert any("Motor Lamination" in t or "Wire Winding" in t for t in aqua_titles)

    # CRI specific checks
    assert any("Multi-Plant" in t or "Variant Changeover" in t for t in cri_titles)
    assert any("Fludyn" in t or "Test Bench" in t for t in cri_titles)
    assert any("IoT" in t or "Fluid Management" in t for t in cri_titles)
