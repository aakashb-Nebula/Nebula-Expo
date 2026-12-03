"""API v1 router aggregating all endpoints."""
from fastapi import APIRouter
from app.api.v1.health import router as health_router
from app.api.v1.inspection import router as inspection_router
from app.api.v1.intelligence import router as intelligence_router
from app.api.v1.visitor import router as visitor_router
from app.api.v1.tts import router as tts_router
from app.api.v1.media import router as media_router
from app.api.v1.show import router as show_router

api_v1_router = APIRouter(prefix="/v1")
api_v1_router.include_router(media_router)
api_v1_router.include_router(health_router)
api_v1_router.include_router(inspection_router)
api_v1_router.include_router(intelligence_router)
api_v1_router.include_router(visitor_router)
api_v1_router.include_router(tts_router)
api_v1_router.include_router(show_router)  # multi-screen exhibition (opt-in: /controller and /display/phase-N pages)
