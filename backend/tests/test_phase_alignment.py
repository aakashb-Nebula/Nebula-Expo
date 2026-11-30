"""Comprehensive test suite for STEP 2: Align ECI Phase 0-6 with Company-Specific Storyline.

Validates:
1. All seven phases (Phase 0 through 6) are present and in strict chronological order.
2. Official phase definitions, names, focuses, durations, and deliverables from Nebula KB remain intact.
3. Every phase explicitly connects to the company's central challenge and storyline anchor.
4. Transformation progresses logically from Phase 0 (Goals) to Phase 6 (Simulation) without sudden jumps.
5. All 9 required dimensions are established for every phase:
   - Phase identity
   - Transformation objective
   - Story connection
   - Company-specific context
   - Progression from prior phase
   - ECI's role
   - Expected outcome
   - Narrative continuity to next phase
   - Scene intent
6. Grounding: no fabricated facts, systems, or metrics are introduced; unverified companies
   receive a coherent illustrative journey with explicit simulation labeling.
7. Seamless integration into CustomerPresentationContent (Section 9 SEC-09-ROADMAP and storyline).
"""
import pytest
from app.schemas.intelligence import (
    IntelligenceAnalysisRequest,
)
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services.nebula_knowledge_service import nebula_knowledge_service
from app.services.presentation_generator import customer_presentation_generator
from app.services.storyline_generator import company_storyline_generator


# ---------------------------------------------------------------------------
# Test 1: Manufacturing Company (Aqua Group)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_phase_alignment_manufacturing_aqua_group():
    """Verify full 7-phase alignment for a manufacturing company anchored on foundry/machining defect containment."""
    req = IntelligenceAnalysisRequest(
        company_id="242c3a99-463c-4938-9d38-42c7c8886458",
        company_name="Aqua Group",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    assert analysis.status == "completed"

    storyline = company_storyline_generator.generate_storyline(analysis)
    assert storyline.company_name == "Aqua Group"
    assert storyline.aligned_phases is not None
    assert len(storyline.aligned_phases) == 7

    central_chal = storyline.central_challenge.title

    for i, phase in enumerate(storyline.aligned_phases):
        assert phase.phase_number == i
        assert f"Phase {i}" in phase.phase_name
        # 1. Official Nebula KB fields preserved
        assert len(phase.official_focus) > 0
        assert phase.duration_weeks in [1, 4, 6, 8, 10, 12]
        assert len(phase.official_explanation) > 0
        assert len(phase.official_deliverables) >= 2

        # 2. Required 9 storyline alignment dimensions
        assert len(phase.transformation_objective) > 10
        assert central_chal.lower() in phase.story_connection.lower() or "challenge" in phase.story_connection.lower()
        assert "Aqua Group" in phase.company_specific_context or "foundry" in phase.company_specific_context.lower()
        assert len(phase.progression) > 10
        assert "ECI" in phase.eci_role or "telemetry" in phase.eci_role.lower() or "agent" in phase.eci_role.lower()
        assert len(phase.expected_outcome) > 10
        assert len(phase.narrative_continuity) > 10
        assert len(phase.scene_intent) > 10

    # Verify chronological continuity anchors
    p0 = storyline.aligned_phases[0]
    p1 = storyline.aligned_phases[1]
    p4 = storyline.aligned_phases[4]
    p6 = storyline.aligned_phases[6]

    assert "Phase 0" in p0.phase_name and "Goals" in p0.official_focus
    assert "8-hour" in p0.transformation_objective or "diagnostic" in p0.transformation_objective
    assert "Phase 1" in p1.phase_name and "Foundation" in p1.official_focus
    assert "Phase 4" in p4.phase_name and "Agents" in p4.official_focus
    assert "Phase 6" in p6.phase_name and "Simulation" in p6.official_focus
    assert "digital twin" in p6.transformation_objective.lower() or "model" in p6.transformation_objective.lower()


# ---------------------------------------------------------------------------
# Test 2: Technology / Services Company (KaarTech)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_phase_alignment_technology_kaartech():
    """Verify 7-phase alignment for enterprise IT services company anchored on SAP / custom code migration."""
    req = IntelligenceAnalysisRequest(
        company_id="86fd6b03-f111-40be-bd75-8025211b6fa2",
        company_name="KaarTech",
        selected_domain="enterprise_ai",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    assert "Kaar" in storyline.company_name
    assert len(storyline.aligned_phases) == 7

    # Check that phases specifically ground in KaarTech's digital core context
    p2 = storyline.aligned_phases[2]  # Knowledge
    p4 = storyline.aligned_phases[4]  # Agents
    assert p2.phase_number == 2
    assert "knowledge" in p2.official_focus.lower()
    assert "KaarTech" in p2.company_specific_context
    assert p4.phase_number == 4
    assert "agents" in p4.official_focus.lower()
    assert "autonomous" in p4.transformation_objective.lower() or "agent" in p4.transformation_objective.lower()


# ---------------------------------------------------------------------------
# Test 3: Heavy Equipment & Mining (Thriveni Earthmovers)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_phase_alignment_mining_thriveni():
    """Verify 7-phase alignment for mining and heavy equipment operations."""
    req = IntelligenceAnalysisRequest(
        company_id="294f50cf-e5c7-43ec-86f3-33e146e4ea47",
        company_name="Thriveni Earthmovers",
        selected_domain="mining",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    assert "Thriveni" in storyline.company_name
    assert len(storyline.aligned_phases) == 7

    # Ensure central challenge is maintained across all phases
    central_chal = storyline.central_challenge.title
    for phase in storyline.aligned_phases:
        assert phase.story_connection is not None
        assert len(phase.story_connection) > 0
        assert "Thriveni" in phase.company_specific_context or "mining" in phase.company_specific_context.lower() or "pit" in phase.company_specific_context.lower()


# ---------------------------------------------------------------------------
# Test 4: Agro-Processing (Apex Coco)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_phase_alignment_agro_processing_apex_coco():
    """Verify 7-phase alignment for agro-processing and sustainable biomass pyrolysis."""
    req = IntelligenceAnalysisRequest(
        company_id="3ed4e1d0-3b6e-42fc-80c0-19394307f484",
        company_name="Apex Coco",
        selected_domain="agriculture",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    # Record 3ed4e1d0 is "Coco Mama" (legal name Apex Coconuts) in Supabase; the enriched, website-verified
    # profile is coconut beverages/milk/oil - the storyline must use the stored identity, not a legacy cache.
    assert storyline.company_name == "Coco Mama"
    assert "Apex" in (analysis.company or {}).get("legal_name", "")
    assert len(storyline.aligned_phases) == 7

    # Phase 1: Foundation context names the company and is grounded in its coconut operations
    p1 = storyline.aligned_phases[1]
    assert "Coco Mama" in p1.company_specific_context
    assert "coconut" in p1.company_specific_context.lower()
    assert "Phase 1" in p1.phase_name


# ---------------------------------------------------------------------------
# Test 5: Unverified / Sparse Company (Illustrative Fallback Scenario)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_phase_alignment_unverified_sparse_company(monkeypatch):
    """Verify unverified sparse companies receive a coherent, grounded journey without fabricated facts."""
    # Isolation: the fictional test company must never reach live web research (network, quota, shared cache).
    from app.services.company_researcher import CompanyResearcher
    monkeypatch.setattr(CompanyResearcher, "research_company_dynamically_sync",
                        lambda self, name, *a, **k: {"verifiable": False, "display_name": name, "reason": "test isolation"})
    req = IntelligenceAnalysisRequest(
        company_id=None,
        company_name="Vanguard Testing Corp",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    assert storyline.is_illustrative_fallback is True
    assert len(storyline.aligned_phases) == 7

    # Verify that all 7 phases exist and explicitly note exploratory / simulation context
    p6 = storyline.aligned_phases[6]
    assert p6.phase_number == 6
    assert "Simulation" in p6.official_focus
    assert "Illustrative Simulation" in p6.company_specific_context or "simulation" in p6.company_specific_context.lower()

    # Grounding check: no fabricated financial numbers in expected outcomes
    for p in storyline.aligned_phases:
        assert "$" not in p.expected_outcome
        assert "rupees" not in p.expected_outcome.lower()
        assert len(p.transformation_objective) > 10


# ---------------------------------------------------------------------------
# Test 6: Presentation Generator & Section 9 Integration
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_phase_alignment_presentation_generator_integration():
    """Verify that CustomerPresentationGenerator SEC-09-ROADMAP correctly incorporates aligned phases."""
    req = IntelligenceAnalysisRequest(
        company_id="242c3a99-463c-4938-9d38-42c7c8886458",
        company_name="Aqua Group",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    presentation = customer_presentation_generator.generate_presentation(
        session_id="test-session-alignment",
        analysis_result=analysis,
    )

    # 1. Verify storyline attached to presentation
    assert presentation.storyline is not None
    assert len(presentation.storyline.aligned_phases) == 7

    # 2. Verify Section 9 (SEC-09-ROADMAP)
    sec9 = next((s for s in presentation.sections if s.section_id == "SEC-09-ROADMAP"), None)
    assert sec9 is not None
    assert sec9.structured_content is not None
    assert "phases" in sec9.structured_content
    assert len(sec9.structured_content["phases"]) == 7
    assert "aligned_phases" in sec9.structured_content
    assert len(sec9.structured_content["aligned_phases"]) == 7

    # 3. Verify SEC-09 markdown contains aligned storyline details
    md = sec9.content_markdown
    assert "Phase 0" in md
    assert "Phase 6" in md
    assert "Story Connection:" in md
    assert "ECI Contribution:" in md
    assert "Continuity to Next Phase:" in md


# ---------------------------------------------------------------------------
# Test 7: Authoritative Nebula Knowledge Base Fidelity
# ---------------------------------------------------------------------------
def test_authoritative_kb_phase_fidelity():
    """Verify that the official Nebula KB phase definitions, durations, and deliverables match authoritative data."""
    auth_phases = nebula_knowledge_service.get_transformation_phases()
    assert len(auth_phases) == 7

    expected_focuses = ["Goals", "Foundation", "Knowledge", "Assistants", "Agents", "Operations", "Simulation"]
    expected_durations = [1, 4, 4, 6, 8, 10, 12]

    for i in range(7):
        p = auth_phases.get(i) or auth_phases.get(str(i))
        assert p is not None
        assert p["focus"] == expected_focuses[i]
        assert p["duration_weeks"] == expected_durations[i]
        assert len(p["deliverables"]) >= 2
        assert len(p["explanation"]) > 20
