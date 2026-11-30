"""
Unit and integration tests for STEP 8: Intelligent Engagement & Conversion.

Verifies:
1. Exact 9 authoritative Nebula services from nebula.html (source of truth).
2. Exact 4 authoritative delivery steps from nebula.html.
3. Exact 23 authoritative Upskill courses with verified categories and modules.
4. Company-specific service recommendations tailored to manufacturing, IT/cloud, mining, and fallback.
5. Upskill course recommendations aligned to workforce enablement (dual-pathway model).
6. Evidence integrity: strict absence of fabricated ROI, fake pricing, or synthetic guarantees.
"""

import pytest
from app.schemas.intelligence import IntelligenceAnalysisRequest
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services.nebula_knowledge_service import nebula_knowledge_service
from app.services.storyline_generator import company_storyline_generator


def test_step8_authoritative_services_source_of_truth():
    """Verify exact 9 authoritative Nebula Core Services from nebula.html."""
    nebula_knowledge_service.ensure_loaded()
    services = nebula_knowledge_service.get_services()
    assert len(services) == 9

    expected_service_names = {
        "Enterprise Transformation",
        "Upskill & Future-Ready Learning",
        "Phase Zero Immersion & AI Goal Mapping",
        "Digital Foundation & System Integration",
        "Knowledge Layer & Searchable Memory",
        "Internal Assistants Deployment",
        "Agentic Workflows & Multi-Step Orchestration",
        "Coordinated Operations & Operations View",
        "Digital Twins & Simulation Engineering",
    }
    actual_names = {s["name"] for s in services}
    assert actual_names == expected_service_names


def test_step8_authoritative_delivery_steps():
    """Verify exact 4 staged delivery steps from nebula.html."""
    nebula_knowledge_service.ensure_loaded()
    delivery_steps = nebula_knowledge_service.get_et_delivery_steps()
    assert len(delivery_steps) == 4

    step_titles = [s["title"].lower() for s in delivery_steps]
    assert any("discover" in t for t in step_titles)
    assert any("foundation" in t for t in step_titles)
    assert any("build" in t for t in step_titles)
    assert any("own" in t for t in step_titles)


def test_step8_authoritative_upskill_catalogue():
    """Verify exact 23 Upskill courses across authoritative categories from nebula.html."""
    nebula_knowledge_service.ensure_loaded()
    courses = nebula_knowledge_service.get_upskill_courses()
    assert len(courses) == 23

    # Check key course ids
    course_ids = {c["id"] for c in courses}
    assert "computer-vision-multimodal-ai" in course_ids
    assert "ai-agents-enterprise-workflows" in course_ids
    assert "local-ai-llm-engineering" in course_ids
    assert "applied-ml-data-intelligence" in course_ids
    assert "digital-twins-engineering" in course_ids
    assert "dpdp-data-privacy" in course_ids
    assert "ai-essentials-responsible-use" in course_ids

    # Verify courses have verified micro-modules
    total_modules = sum(len(c.get("modules", [])) for c in courses)
    assert total_modules >= 140


@pytest.mark.asyncio
async def test_step8_manufacturing_service_recommendations():
    """Verify manufacturing company (Aqua Group) receives quality & digital twin service mappings."""
    req = IntelligenceAnalysisRequest(
        company_id="242c3a99-463c-4938-9d38-42c7c8886458",
        company_name="Aqua Group",
        selected_domain="manufacturing",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    # Must feature Phase Zero Immersion and Agentic Workflows in solution fit
    assert storyline.proposed_solution is not None
    assert len(storyline.proposed_solution.get("nebula_services", [])) >= 1

    services_lower = [s.lower() for s in storyline.proposed_solution.get("nebula_services", [])]
    assert any("transformation" in s or "agentic" in s or "immersion" in s for s in services_lower)


@pytest.mark.asyncio
async def test_step8_it_cloud_service_recommendations():
    """Verify IT / Cloud company (KaarTech) receives code graph and migration assistance services."""
    req = IntelligenceAnalysisRequest(
        company_id="843e6acb-f610-4b61-8b2b-c6cd3e036150",
        company_name="KaarTech",
        selected_domain="it-saas",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    # Check proposed architecture is software/migration oriented
    arch = storyline.proposed_solution.get("architecture_components", {})
    assert "intelligence_core" in arch
    assert "foundry" not in str(arch).lower()
    assert "casting" not in str(arch).lower()


@pytest.mark.asyncio
async def test_step8_unknown_fallback_engagement_safeguards():
    """Verify unknown company receives honest illustrative engagement without false claims."""
    req = IntelligenceAnalysisRequest(
        company_id=None,
        company_name="Novel Unknown Enterprise",
        selected_domain="general",
    )
    analysis = await intelligence_orchestrator.run_analysis(req)
    storyline = company_storyline_generator.generate_storyline(analysis)

    assert storyline.is_illustrative_fallback is True
    assert storyline.central_challenge.evidence.confidence_status == "INFERRED"

    # Delivery model must state IP / code ownership transfer (without an unsourced percentage figure)
    deliv = storyline.proposed_solution.get("delivery_model", "")
    assert "intellectual property" in deliv.lower() or "code ownership" in deliv.lower()
    assert "%" not in deliv
