"""Health and connectivity check endpoints."""
from fastapi import APIRouter
from app.core.config import settings
from app.services.gemini_service import gemini_service
from app.database.supabase import supabase_manager
from app.utils.storage_check import check_source_documents
from app.schemas.common import HealthResponse, ServiceStatus

router = APIRouter(prefix="/health", tags=["Health & Connectivity"])


@router.get("", response_model=HealthResponse)
async def get_system_health() -> HealthResponse:
    """Comprehensive system health check including Gemini and Supabase verification."""
    gemini_test = gemini_service.test_connection()
    supabase_test = supabase_manager.test_connection()
    docs_test = check_source_documents()

    gemini_status = ServiceStatus(
        configured=settings.is_gemini_configured,
        connected=gemini_test.get("connected", False),
        message=gemini_test.get("message", "Unknown status"),
        details={
            "model": settings.GEMINI_MODEL,
            "masked_key": settings.get_masked_gemini_key(),
            "sdk": gemini_test.get("sdk"),
        },
    )

    supabase_status = ServiceStatus(
        configured=settings.is_supabase_configured,
        connected=supabase_test.get("connected", False),
        message=supabase_test.get("message", "Unknown status"),
        details={
            "url": settings.SUPABASE_URL,
            "masked_service_key": settings.get_masked_supabase_key(),
            "buckets_detected": supabase_test.get("buckets_detected", []),
        },
    )

    # Determine overall status
    if gemini_status.connected and supabase_status.connected:
        overall = "healthy"
    elif gemini_status.connected or supabase_status.connected:
        overall = "degraded"
    else:
        overall = "unhealthy"

    return HealthResponse(
        status=overall,
        app_name=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.ENVIRONMENT,
        gemini=gemini_status,
        supabase=supabase_status,
        source_documents=docs_test,
    )


@router.get("/gemini")
async def get_gemini_health():
    """Verify Gemini API connectivity."""
    return gemini_service.test_connection()


@router.get("/supabase")
async def get_supabase_health():
    """Verify Supabase database and storage connectivity."""
    return supabase_manager.test_connection()
