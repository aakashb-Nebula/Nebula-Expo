"""FastAPI application entry point for Nebula Intelligence Evolution."""
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.logging import setup_logging, get_logger
from app.api.v1.router import api_v1_router
from app.agents.registry import PLANNED_AGENTS

# Initialize logging
logger = setup_logging()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan manager handling startup and shutdown events."""
    logger.info("==================================================")
    logger.info("Starting %s v%s in %s mode", settings.APP_NAME, settings.APP_VERSION, settings.ENVIRONMENT)
    logger.info("Storage source dir: %s", settings.STORAGE_SOURCE_DOCUMENTS_DIR)
    logger.info("Gemini configured: %s", settings.is_gemini_configured)
    logger.info("Supabase configured: %s", settings.is_supabase_configured)
    logger.info("==================================================")
    yield
    logger.info("Shutting down %s", settings.APP_NAME)


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Intelligent agentic company research and solution recommendation platform for Expo intelligence.",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Open in development; tightened for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register API routes
app.include_router(api_v1_router, prefix="/api")

# Also mount intelligence and visitor routers directly under /api for specification compatibility
from app.api.v1.intelligence import router as intelligence_router_direct
from app.api.v1.visitor import router as visitor_router_direct
from fastapi.responses import Response
app.include_router(intelligence_router_direct, prefix="/api")
app.include_router(visitor_router_direct, prefix="/api")


@app.get("/audio/iron_stamp.mp3", tags=["Audio Fallback"])
async def root_iron_stamp_audio():
    """Satisfy domain film audio requests made relative to root."""
    return Response(status_code=204)


@app.get("/", tags=["Root"])
async def root():
    """Root endpoint returning service identity, status, and planned capabilities."""
    return {
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "environment": settings.ENVIRONMENT,
        "status": "operational",
        "documentation": "/docs",
        "health_check": "/api/v1/health",
        "system_inspection": "/api/v1/system/inspection",
        "planned_agents_count": len(PLANNED_AGENTS),
    }
