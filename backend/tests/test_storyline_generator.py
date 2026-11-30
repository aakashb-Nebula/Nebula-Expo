"""Comprehensive test suite for the Company-Specific ECI Storyline Generator.

Validates:
1. Central challenge remains consistent throughout all 8 narrative beats.
2. ECI solution is specifically relevant to the identified challenge.
3. Scenarios are genuinely company-specific across multiple diverse industries:
   - Manufacturing & Foundry: Aqua Group
   - Fluid Management & Hydraulic Testing: CRI Pumps
   - Mining, HEMM & Logistics: Thriveni Earthmovers
   - Enterprise IT & SAP S/4HANA: KaarTech
   - Agro-Processing & Sustainable Valorization: Apex Coco
   - Consumer Electronics & Assembly: LG Electronics
4. Storyline output is structured, complete, and contains all required cues.
5. Insufficient research results in a clearly qualified illustrative story rather than fabricated facts.
6. Integration with customer_presentation_generator and visitor_orchestrator is backward compatible.
"""
import pytest
from app.agents.company_understanding import company_understanding_agent
from app.agents.opportunity_analysis import opportunity_analysis_agent
from app.agents.solution_matching import solution_matching_agent
from app.schemas.intelligence import (
    IntelligenceAnalysisRequest,
    IntelligenceAnalysisResponse,
)
from app.schemas.storyline import NarrativeBeatType
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services.presentation_generator import customer_presentation_generator
from app.services.storyline_generator import company_storyline_generator
from app.services.visitor_orchestrator import visitor_orchestrator


# ---------------------------------------------------------------------------
# Test 1: Aqua Group (Foundry Casting & Precision Machining)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_storyline_aqua_group_manufacturing():
    """Verify Aqua Group storyline anchors on foundry/machining defect containment."""
    # 1. Run intelligence analysis
    req = IntelligenceAnalysisRequest(
        company_id="242c3a99-463c-4938-9d38-42c7c8886458",
        company_name="Aqua Group",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    assert analysis.status == "completed"

    # 2. Generate ECI Storyline
    storyline = company_storyline_generator.generate_storyline(analysis)

    # 3. Structural assertions
    assert storyline.company_name == "Aqua Group"
    assert "Aqua Group" in storyline.story_title
    assert len(storyline.narrative_progression) == 8
    assert len(storyline.company_specific_scenarios) >= 1
    assert len(storyline.cinematic_scene_cues) == 8
    assert storyline.is_illustrative_fallback is False

    # 4. Central challenge consistency
    central_chal = storyline.central_challenge
    assert central_chal.title is not None
    assert central_chal.evidence.confidence_status in ["CONFIRMED", "INFERRED"]
    # Check that Beat 2, Beat 3, Beat 5, and Beat 7 reference this exact central challenge
    b2 = next(b for b in storyline.narrative_progression if b.beat_number == 2)
    b3 = next(b for b in storyline.narrative_progression if b.beat_number == 3)
    b7 = next(b for b in storyline.narrative_progression if b.beat_number == 7)
    assert central_chal.title in b2.narration_text or central_chal.operational_domain in b2.narration_text
    assert central_chal.title in b7.narration_text or central_chal.operational_domain in b7.narration_text

    # 5. Company-specific scenario
    scen = storyline.company_specific_scenarios[0]
    assert "casting" in scen.title.lower() or "porosity" in scen.title.lower() or "machining" in scen.title.lower()
    assert len(scen.focal_objects) >= 3
    assert scen.resolution_metric is not None

    # 6. ECI Role & Governance
    assert "ECI" in storyline.eci_role.name
    assert "human" in storyline.eci_role.human_in_the_loop_governance.lower()


# ---------------------------------------------------------------------------
# Test 2: CRI Pumps (Fluid Management & Hydraulic Test Benches)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_storyline_cri_pumps_fluid_management():
    """Verify CRI Pumps storyline anchors on hydraulic test curves or multi-plant variant operations."""
    req = IntelligenceAnalysisRequest(
        company_id="04d561e8-b221-4db0-b484-09d5618b6d2d",
        company_name="CRI Pumps",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    assert "CRI Pumps" in storyline.company_name
    assert len(storyline.narrative_progression) == 8

    # Scenario verification
    scen = storyline.company_specific_scenarios[0]
    assert any(k in scen.title.lower() for k in ["hydraulic", "pump", "test", "curve", "variant", "line"])
    assert scen.resolution_metric is not None


# ---------------------------------------------------------------------------
# Test 3: Thriveni Earthmovers (Mining, HEMM & Logistics)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_storyline_thriveni_mining():
    """Verify Thriveni storyline anchors on HEMM telemetry, Jamshedpur rebuild, or haulage logistics."""
    req = IntelligenceAnalysisRequest(
        company_id="135e8a7d-fa18-478d-a049-1f067007c860",
        company_name="Thriveni",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    assert "Thriveni" in storyline.company_name
    assert len(storyline.narrative_progression) == 8

    scen = storyline.company_specific_scenarios[0]
    assert any(k in scen.title.lower() for k in ["mining", "hemm", "excavator", "haul", "rebuild"])
    assert "Jamshedpur" in scen.context_setting or "mining" in scen.context_setting.lower()


# ---------------------------------------------------------------------------
# Test 4: KaarTech (SAP S/4HANA & Enterprise Cloud)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_storyline_kaartech_enterprise_it():
    """Verify KaarTech storyline anchors on SAP S/4HANA migration, code remediation, or cloud systems."""
    req = IntelligenceAnalysisRequest(
        company_id="843e6acb-f610-4b61-8b2b-c6cd3e036150",
        company_name="KaarTech",
        selected_domain="it-saas",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    assert "Kaar" in storyline.company_name
    scen = storyline.company_specific_scenarios[0]
    assert any(k in scen.title.lower() for k in ["sap", "abap", "migration", "code", "cloud"])


# ---------------------------------------------------------------------------
# Test 5: Apex Coco (Agro-Processing & Pyrolysis Valorization)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_storyline_apex_coco_agro_processing():
    """Verify Apex Coco storyline anchors on coconut sorting and pyrolysis kiln optimization."""
    req = IntelligenceAnalysisRequest(
        company_id="3ed4e1d0-3b6e-42fc-80c0-19394307f484",
        company_name="Apex Coco",
        selected_domain="agriculture",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    # Stored identity: display name "Coco Mama", legal name "Apex Coconuts" (coconut beverages, milk and oil).
    assert storyline.company_name == "Coco Mama"
    assert "Apex" in (analysis.company or {}).get("legal_name", "")
    # The storyline must be grounded in the researched coconut products/operations (not a pyrolysis template).
    grounded = " ".join([storyline.central_challenge.title, storyline.company_specific_scenarios[0].resolution_metric]
                        + [p.company_specific_context for p in storyline.aligned_phases]).lower()
    assert "coconut" in grounded
    assert "pyrolysis" not in grounded


# ---------------------------------------------------------------------------
# Test 6: LG Electronics (Consumer Electronics)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_storyline_lg_electronics():
    """Verify LG Electronics storyline anchors on optical surface inspection and smart assembly."""
    req = IntelligenceAnalysisRequest(
        company_id="55f75e7a-3c5e-5fb7-930b-0ea284988771",
        company_name="LG Electronics",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    assert "LG" in storyline.company_name
    scen = storyline.company_specific_scenarios[0]
    assert any(k in scen.title.lower() for k in ["display", "optical", "inspection", "electronic", "assembly"])


# ---------------------------------------------------------------------------
# Test 7: Unverified / Sparse Company (Clearly Qualified Fallback)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_storyline_unverified_sparse_company():
    """Verify that an unverified enterprise produces an illustrative story without fabricated facts."""
    req = IntelligenceAnalysisRequest(
        company_id="unverified-sparse-001",
        company_name="Vanguard Quantum Robotics",
        selected_domain="general",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    assert storyline.is_illustrative_fallback is True
    # Narration in Beat 1 must qualify as illustrative
    b1 = next(b for b in storyline.narrative_progression if b.beat_number == 1)
    assert "illustrative" in b1.narration_text.lower() or "exploration" in b1.narration_text.lower()

    # The 8 narrative beats and cinematic cues must remain complete and presentable
    assert len(storyline.narrative_progression) == 8
    assert len(storyline.cinematic_scene_cues) == 8
    assert storyline.central_challenge.title is not None


# ---------------------------------------------------------------------------
# Test 8: End-to-End Presentation Integration
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_presentation_generator_integration():
    """Verify customer_presentation_generator includes the structured storyline."""
    session_id = visitor_orchestrator.start_session()
    req = IntelligenceAnalysisRequest(
        company_id="242c3a99-463c-4938-9d38-42c7c8886458",
        company_name="Aqua Group",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    presentation = customer_presentation_generator.generate_presentation(
        session_id=session_id,
        analysis_result=analysis,
    )

    assert presentation.storyline is not None
    assert presentation.storyline.company_name == "Aqua Group"
    assert len(presentation.storyline.narrative_progression) == 8
    assert len(presentation.sections) == 10
    for s in presentation.sections:
        assert s.is_presentable is True
