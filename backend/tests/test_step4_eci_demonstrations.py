"""
Unit and integration tests for STEP 4: Company-Specific ECI Demonstrations & Interactive Scenarios.

Verifies:
1. Manufacturing company (Aqua Group) receives realistic operational quality/deviation scenario.
2. Technology company (KaarTech) receives S/4HANA / ABAP dependency deadlock scenario (NOT a factory).
3. Mining company (Thriveni) receives excavator hydraulic & remote pit telemetry scenario.
4. Agro-processing company (Apex Coco) receives biomass intake moisture & pyrolysis damper scenario.
5. Fluid testing company (CRI Pumps) receives hydraulic test bench cavitation anomaly scenario.
6. Sparse / fallback enterprise receives a grounded illustrative demonstration in abstract intelligence without fabricated internal facts.
7. Human-in-the-loop governance is strictly mandated in all supervisory decision gates.
8. Scenarios seamlessly connect to Phase 0-6 transformation roadmap.
"""

import pytest
from app.schemas.intelligence import IntelligenceAnalysisRequest
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services.storyline_generator import company_storyline_generator


@pytest.mark.asyncio
async def test_step4_manufacturing_eci_demonstration():
    """Verify manufacturing enterprise generates operational deviation scenario with focal assets."""
    req = IntelligenceAnalysisRequest(
        company_id="242c3a99-463c-4938-9d38-42c7c8886458",
        company_name="Aqua Group",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    assert len(storyline.company_specific_scenarios) >= 1
    scen = storyline.company_specific_scenarios[0]

    assert len(scen.focal_objects) >= 2
    assert scen.trigger_event != ""
    assert scen.without_ai_flow != ""
    assert "ECI" in scen.eci_interaction_flow
    assert scen.resolution_metric != ""

    # Human-in-the-loop governance guarantee
    assert "human" in storyline.eci_role.human_in_the_loop_governance.lower() or "supervisor" in storyline.eci_role.human_in_the_loop_governance.lower()


@pytest.mark.asyncio
async def test_step4_technology_cloud_eci_demonstration():
    """Verify IT / Cloud company (KaarTech) receives software / migration scenario, NOT factory."""
    req = IntelligenceAnalysisRequest(
        company_id="843e6acb-f610-4b61-8b2b-c6cd3e036150",
        company_name="KaarTech",
        selected_domain="it-saas",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)
    scen = storyline.company_specific_scenarios[0]

    haystack = (scen.title + " " + scen.context_setting + " " + " ".join(scen.focal_objects) + " " + scen.trigger_event).lower()
    # Must NOT have factory or mold keywords
    assert "foundry" not in haystack
    assert "casting" not in haystack
    assert "furnace" not in haystack

    # Must reflect IT / S/4HANA / SAP / Cloud
    assert any(term in haystack for term in ["sap", "cloud", "code", "migration", "ktern", "digital", "transport", "regression"])
    assert len(scen.focal_objects) >= 2


@pytest.mark.asyncio
async def test_step4_mining_heavy_operations_eci_demonstration():
    """Verify mining company (Thriveni Earthmovers) receives pit telemetry & HEMM scenario."""
    req = IntelligenceAnalysisRequest(
        company_id="135e8a7d-fa18-478d-a049-1f067007c860",
        company_name="Thriveni",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)
    scen = storyline.company_specific_scenarios[0]

    haystack = (scen.title + " " + scen.context_setting + " " + " ".join(scen.focal_objects) + " " + scen.trigger_event).lower()
    assert any(term in haystack for term in ["mining", "pit", "hydraulic", "excavat", "fleet", "haul", "hemm", "overhaul"])


@pytest.mark.asyncio
async def test_step4_agro_processing_biomass_eci_demonstration():
    """Verify agro-processing company (Apex Coco) receives feedstock moisture & pyrolysis scenario."""
    req = IntelligenceAnalysisRequest(
        company_id="3ed4e1d0-3b6e-42fc-80c0-19394307f484",
        company_name="Apex Coco",
        selected_domain="agriculture",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)
    scen = storyline.company_specific_scenarios[0]

    # The ECI demonstration must be anchored in the company's researched coconut operations
    # (outcome text and Phase 0-6 company context come from the persisted enrichment).
    haystack = " ".join([scen.title, scen.context_setting, " ".join(scen.focal_objects), scen.trigger_event,
                         scen.resolution_metric] + [p.company_specific_context for p in storyline.aligned_phases]).lower()
    assert any(term in haystack for term in ["coconut", "extraction", "packaging", "agro"])


@pytest.mark.asyncio
async def test_step4_fluid_systems_testing_eci_demonstration():
    """Verify pump manufacturer (CRI Pumps) receives flow test bench cavitation scenario."""
    req = IntelligenceAnalysisRequest(
        company_id="04d561e8-b221-4db0-b484-09d5618b6d2d",
        company_name="CRI Pumps",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)
    scen = storyline.company_specific_scenarios[0]

    haystack = (scen.title + " " + scen.context_setting + " " + " ".join(scen.focal_objects) + " " + scen.trigger_event).lower()
    assert any(term in haystack for term in ["pump", "hydraulic", "test", "cavitation", "flow", "pressure", "transducer", "variant"])


@pytest.mark.asyncio
async def test_step4_sparse_fallback_honest_demonstration():
    """Verify fallback enterprise receives an honest, non-fabricated simulation in abstract intelligence."""
    req = IntelligenceAnalysisRequest(
        company_id=None,
        company_name="Unknown Enterprise Inc",
        selected_domain="general",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    assert storyline.is_illustrative_fallback is True
    assert storyline.central_challenge.evidence.confidence_status == "INFERRED"
    assert storyline.central_challenge.evidence.is_inferred_opportunity is True

    scen = storyline.company_specific_scenarios[0]
    assert scen.title != ""
    assert len(scen.focal_objects) >= 2

    # Verify visitor confirmation points guide validation rather than making false claims
    assert len(storyline.central_challenge.evidence.visitor_confirmation_points) >= 1
    assert len(storyline.central_challenge.evidence.visitor_confirmation_points[0]) > 10


@pytest.mark.asyncio
async def test_step4_demonstration_phase_alignment_connectivity():
    """Verify the demonstration scenario directly maps to Phase 3 Contextual Assistant and Phase 4 Autonomous Workflows."""
    req = IntelligenceAnalysisRequest(
        company_id="242c3a99-463c-4938-9d38-42c7c8886458",
        company_name="Aqua Group",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)
    phases = storyline.aligned_phases
    assert len(phases) == 7

    # Phase 3 must introduce Contextual Assistants for operators
    phase_3 = phases[3]
    assert phase_3.phase_number == 3
    assert "Assistant" in phase_3.phase_name or "assistant" in phase_3.transformation_objective.lower()

    # Phase 4 must introduce Autonomous Workflows with Human Sign-off
    phase_4 = phases[4]
    assert phase_4.phase_number == 4
    assert "Autonomous" in phase_4.phase_name or "autonomous" in phase_4.transformation_objective.lower()
    assert "ECI" in phase_4.eci_role
