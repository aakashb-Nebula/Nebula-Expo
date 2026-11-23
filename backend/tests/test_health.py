"""Unit and integration tests for application health and configuration."""
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings

client = TestClient(app)


def test_root_endpoint():
    """Verify root endpoint returns 200 and valid service metadata."""
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["service"] == settings.APP_NAME
    assert data["version"] == settings.APP_VERSION
    assert "documentation" in data
    assert "health_check" in data


def test_health_endpoint_structure():
    """Verify /api/v1/health returns 200 and standard schema fields."""
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert "status" in data
    assert "gemini" in data
    assert "supabase" in data
    assert "source_documents" in data
    assert data["app_name"] == settings.APP_NAME


def test_config_masking():
    """Verify secrets are never exposed in masked helper methods."""
    masked_gemini = settings.get_masked_gemini_key()
    masked_supabase = settings.get_masked_supabase_key()

    assert not masked_gemini.startswith("AIza") or "..." in masked_gemini or masked_gemini == "NOT_CONFIGURED"
    assert "..." in masked_supabase or masked_supabase in ["NOT_CONFIGURED", "***"]
