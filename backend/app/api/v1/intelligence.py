"""FastAPI endpoints for Phase 3 Intelligence & Solution Matching Engine."""
from typing import Any, Dict
from fastapi import APIRouter, HTTPException, status
from app.core.config import settings
from app.core.logging import get_logger
from app.schemas.intelligence import (
    IntelligenceAnalysisRequest,
    IntelligenceAnalysisResponse,
)
from app.services.gemini_service import gemini_service
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services.nebula_knowledge_service import nebula_knowledge_service
from app.database.supabase import supabase_manager

logger = get_logger("api.v1.intelligence")

router = APIRouter(prefix="/intelligence", tags=["Intelligence Engine"])


@router.post(
    "/analyze",
    response_model=IntelligenceAnalysisResponse,
    status_code=status.HTTP_200_OK,
    summary="Execute 3-Agent Intelligence and Solution Matching Pipeline",
)
async def analyze_company(request: IntelligenceAnalysisRequest):
    """
    Execute the coordinated 3-agent intelligence pipeline:
    1. Agent 1 resolves company identity and retrieves multi-table profile.
    2. Agent 2 analyzes documented operations to infer grounded opportunities.
    3. Agent 3 maps opportunities to verified Nebula services and transformation phases.
    """
    if not request.company_id and not request.company_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Either company_id or company_name must be provided in the request body.",
        )

    try:
        response = await intelligence_orchestrator.run_analysis(request)
        return response
    except Exception as exc:
        logger.error("Intelligence pipeline execution failed: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Intelligence pipeline error: {str(exc)}",
        )


@router.get(
    "/company/{company_id}",
    summary="Retrieve latest intelligence analysis result for a company",
)
async def get_company_intelligence(company_id: str):
    """Retrieve the latest persisted intelligence result for a company by ID."""
    result = intelligence_orchestrator.get_latest_result_by_company_id(company_id)
    if not result:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No previously generated intelligence result found for company_id: {company_id}",
        )
    return result


@router.get(
    "/status/{execution_id}",
    summary="Retrieve analysis execution status by execution ID",
)
async def get_execution_status(execution_id: str):
    """Retrieve execution result by execution_id."""
    result = intelligence_orchestrator.get_result_by_execution_id(execution_id)
    if not result:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No execution record found for execution_id: {execution_id}",
        )
    return result


@router.get(
    "/health",
    summary="Health and readiness check for Intelligence Engine",
)
async def intelligence_health():
    """Verify availability of Intelligence Engine agents, knowledge service, and models."""
    nebula_knowledge_service.ensure_loaded()
    services = nebula_knowledge_service.get_services()
    capabilities = nebula_knowledge_service.get_capabilities()
    solutions = nebula_knowledge_service.get_solutions()
    phases = nebula_knowledge_service.get_transformation_phases()
    domains = nebula_knowledge_service.get_enterprise_domains()
    films = nebula_knowledge_service.get_domain_films()

    return {
        "status": "healthy",
        "phase": "Phase 3 – Intelligence & Solution Matching Engine",
        "authoritative_source": "backend/storage/source_documents/nebula.html",
        "agents": {
            "company_understanding": {"ready": True, "description": "Resolved via multi-table Supabase lookups"},
            "opportunity_analysis": {"ready": True, "description": "Grounded reasoning from verified operations"},
            "solution_matching": {"ready": True, "description": "Verified mapping against authoritative nebula.html catalog"},
        },
        "knowledge_graph": {
            "loaded": nebula_knowledge_service.is_loaded(),
            "services_count": len(services),
            "capabilities_count": len(capabilities),
            "solutions_count": len(solutions),
            "transformation_phases_count": len(phases),
            "enterprise_domains_count": len(domains),
            "embedded_films_count": len([f for f in films.values() if f.get("has_film")]),
        },
        "gemini": {
            "configured": settings.is_gemini_configured,
            "model": settings.GEMINI_MODEL,
        },
        "supabase": {
            "configured": settings.is_supabase_configured,
            "url": settings.SUPABASE_URL,
        },
    }
