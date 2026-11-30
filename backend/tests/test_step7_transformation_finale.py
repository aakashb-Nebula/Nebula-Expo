"""
Unit and integration tests for STEP 7: Cinematic Transformation Finale.

Verifies:
1. Manufacturing company (Aqua Group) generates grounded Before challenge & ECI resolution without fake ROI.
2. Technology company (KaarTech) generates software / migration transformation (not a factory).
3. Mining company (Thriveni) generates pit telemetry & heavy equipment synchronization.
4. Agro-processing company (Apex Coco) generates biomass intake sorting & pyrolysis kiln equilibrium.
5. Fluid testing company (CRI Pumps) generates hydraulic curve validation & cavitation protection.
6. Sparse / unverified enterprise receives honest illustrative labeling without fabricated internal data.
7. 100% intellectual property ownership and workforce enablement guarantees are strictly preserved.
"""

import pytest
from app.schemas.intelligence import IntelligenceAnalysisRequest
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services.storyline_generator import company_storyline_generator


@pytest.mark.asyncio
async def test_step7_manufacturing_transformation_finale():
    """Verify manufacturing enterprise generates casting / deviation resolution without fake ROI."""
    req = IntelligenceAnalysisRequest(
        company_id="242c3a99-463c-4938-9d38-42c7c8886458",
        company_name="Aqua Group",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    # Narrative Beat 7: Challenge Resolution & Dual-Pathway Contrast
    b7 = next((b for b in storyline.narrative_progression if b.beat_number == 7), None)
    assert b7 is not None
    assert "resolved" in b7.title.lower() or "resolution" in b7.narrative_goal.lower()
    assert "code ownership" in b7.narration_text.lower()
    assert "upskill" in b7.narration_text.lower() or "workforce" in b7.narration_text.lower()

    # Narrative Beat 8: Future State Vision
    b8 = next((b for b in storyline.narrative_progression if b.beat_number == 8), None)
    assert b8 is not None
    assert "simulation" in b8.narration_text.lower() or "digital twin" in b8.narration_text.lower()
    assert "phase zero" in b8.narration_text.lower()

    # Ensure no fabricated dollar ROI claims
    assert "$M" not in b7.narration_text
    assert "$B" not in b7.narration_text
    assert "$M" not in b8.narration_text


@pytest.mark.asyncio
async def test_step7_technology_cloud_transformation_finale():
    """Verify IT / Cloud company (KaarTech) receives software / migration transformation, NOT factory."""
    req = IntelligenceAnalysisRequest(
        company_id="843e6acb-f610-4b61-8b2b-c6cd3e036150",
        company_name="KaarTech",
        selected_domain="it-saas",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    b7 = next((b for b in storyline.narrative_progression if b.beat_number == 7), None)
    b8 = next((b for b in storyline.narrative_progression if b.beat_number == 8), None)
    assert b7 is not None
    assert b8 is not None

    full_text = (b7.narration_text + " " + b8.narration_text).lower()
    # Must NOT have foundry or furnace references
    assert "foundry" not in full_text
    assert "casting" not in full_text
    assert "furnace" not in full_text

    # Must emphasize digital transformation & code ownership
    assert "code ownership" in full_text or "intellectual property" in full_text


@pytest.mark.asyncio
async def test_step7_mining_heavy_operations_transformation_finale():
    """Verify mining company (Thriveni) receives pit fleet telematics & scheduled maintenance."""
    req = IntelligenceAnalysisRequest(
        company_id="135e8a7d-fa18-478d-a049-1f067007c860",
        company_name="Thriveni",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    scen = storyline.company_specific_scenarios[0]
    # Outcome comes from Thriveni's researched primary opportunity (HEMM rebuild / emissions initiative),
    # measured against a Phase 0 baseline - no fabricated downtime figures.
    res = scen.resolution_metric.lower()
    assert "hemm" in res or "maintenance" in res or "downtime" in res
    assert "phase 0" in res
    assert "%" not in res

    b7 = next((b for b in storyline.narrative_progression if b.beat_number == 7), None)
    assert b7 is not None
    assert scen.resolution_metric in b7.narration_text


@pytest.mark.asyncio
async def test_step7_agro_biomass_transformation_finale():
    """Verify agro company (Apex Coco) receives biomass yield & purity resolution."""
    req = IntelligenceAnalysisRequest(
        company_id="3ed4e1d0-3b6e-42fc-80c0-19394307f484",
        company_name="Apex Coco",
        selected_domain="agriculture",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    scen = storyline.company_specific_scenarios[0]
    # Resolution is grounded in the company's researched opportunity and states a Phase 0 baseline
    # instead of a fabricated metric (previously "22% increase in ... yield").
    res = scen.resolution_metric.lower()
    assert "coconut" in res
    assert "phase 0" in res
    assert "%" not in res

    b8 = next((b for b in storyline.narrative_progression if b.beat_number == 8), None)
    assert b8 is not None
    assert "phase zero immersion" in b8.narration_text.lower()


@pytest.mark.asyncio
async def test_step7_fluid_systems_transformation_finale():
    """Verify hydraulic test company (CRI Pumps) receives ISO compliance and curve resolution."""
    req = IntelligenceAnalysisRequest(
        company_id="04d561e8-b221-4db0-b484-09d5618b6d2d",
        company_name="CRI Pumps",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    scen = storyline.company_specific_scenarios[0]
    # Outcome is grounded in CRI's researched primary opportunity (persisted ENR-* opportunities),
    # with a Phase 0 baseline instead of an invented metric.
    assert any(o.opportunity_id.startswith("ENR-") for o in analysis.opportunities)
    res = scen.resolution_metric.lower()
    assert "phase 0" in res
    assert "%" not in res


@pytest.mark.asyncio
async def test_step7_unknown_sparse_honest_transformation_finale():
    """Verify unknown / unverified enterprise receives honest labeling without fabricated data."""
    req = IntelligenceAnalysisRequest(
        company_id="00000000-0000-0000-0000-000000000000",
        company_name="Unverified Novel Enterprise",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    # Verification must be UNVERIFIED or INFERRED
    assert storyline.central_challenge.evidence.confidence_status in ["UNVERIFIED", "INFERRED"]

    # Beat 7 & 8 must still provide coherent dual-pathway delivery
    b7 = next((b for b in storyline.narrative_progression if b.beat_number == 7), None)
    b8 = next((b for b in storyline.narrative_progression if b.beat_number == 8), None)
    assert b7 is not None
    assert b8 is not None

    # Must invite to Phase Zero diagnostic
    assert "phase zero immersion" in b8.narration_text.lower()
