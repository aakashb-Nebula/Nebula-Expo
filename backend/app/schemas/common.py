"""Pydantic schemas for health, system status, and inspection."""
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class ServiceStatus(BaseModel):
    """Status details for an external integration (Gemini, Supabase)."""
    configured: bool
    connected: bool
    message: str
    details: Optional[Dict[str, Any]] = None


class HealthResponse(BaseModel):
    """System health check response."""
    status: str = Field(..., description="Overall system status: healthy, degraded, or unhealthy")
    app_name: str
    version: str
    environment: str
    timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    gemini: ServiceStatus
    supabase: ServiceStatus
    source_documents: Dict[str, Any]


class TableInspectionDetail(BaseModel):
    """Inspection status of a database table."""
    exists: bool
    record_count: Optional[int] = None
    columns_detected: Optional[List[str]] = None
    status: str
    error: Optional[str] = None


class SchemaInspectionResponse(BaseModel):
    """Comprehensive inspection report for the existing Supabase schema."""
    inspected_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    total_checked: int
    accessible_tables: int
    missing_or_error_tables: int
    tables: Dict[str, TableInspectionDetail]
    storage: Dict[str, Any]
    nebula_records_summary: Dict[str, Any]
