"""Tests for Phase 5 Visitor Frontend API endpoints and search/recognition engine."""
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services.visitor_orchestrator import visitor_orchestrator

client = TestClient(app)


def test_company_search_endpoint():
    """Verify company search returns verified companies matching query."""
    response = client.get("/api/v1/visitor/company/search?q=Aqua")
    assert response.status_code == 200
    data = response.json()
    assert data["query"] == "Aqua"
    assert data["count"] > 0
    match = next((c for c in data["companies"] if "Aqua" in c["display_name"]), None)
    assert match is not None
    assert match["verification_status"] == "verified"
    assert match["id"] is not None


def test_company_search_empty_or_limit():
    """Verify company search with limit."""
    response = client.get("/api/v1/visitor/company/search?q=Pumps&limit=3")
    assert response.status_code == 200
    data = response.json()
    assert len(data["companies"]) <= 3


def test_logo_recognition_fallback_and_handling():
    """Verify logo recognition handles blank/mock image safely without fabricating false matches."""
    # 1x1 transparent png in base64
    mock_b64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
    response = client.post("/api/v1/visitor/company/recognize-logo", json={"image_base64": mock_b64})
    assert response.status_code == 200
    data = response.json()
    assert "candidates" in data
    assert isinstance(data["candidates"], list)
    # A blank image must NEVER fabricate Aqua Group or other companies
    assert data["success"] is False
    assert len(data["candidates"]) == 0


def test_logo_recognition_thriveni_not_aqua():
    """Verify Thriveni is accurately identified and NEVER falsely identified as Aqua Group."""
    import base64
    # Mock image containing Thriveni token
    thriveni_payload = base64.b64encode(b"PNG...Thriveni Earthmovers...").decode("ascii")
    mock_b64 = f"data:image/png;base64,{thriveni_payload}"
    response = client.post("/api/v1/visitor/company/recognize-logo", json={"image_base64": mock_b64})
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "Thriveni" in (data["detected_company"] or "")
    # Strict negative check: Must NEVER be Aqua Group
    assert "Aqua" not in (data["detected_company"] or "")
    candidate_names = [c["display_name"] for c in data["candidates"]]
    assert any("Thriveni" in n for n in candidate_names)
    assert not any("Aqua" in n for n in candidate_names)


def test_audio_iron_stamp_endpoints():
    """Verify audio iron_stamp fallback endpoint responds with 204 No Content (no 404)."""
    resp1 = client.get("/api/v1/visitor/audio/iron_stamp.mp3")
    assert resp1.status_code == 204

    resp2 = client.get("/audio/iron_stamp.mp3")
    assert resp2.status_code == 204


def test_company_search_thriveni():
    """Verify Thriveni is located and retrieved via search endpoint."""
    response = client.get("/api/v1/visitor/company/search?q=Thriveni")
    assert response.status_code == 200
    data = response.json()
    assert data["count"] > 0
    match = next((c for c in data["companies"] if "Thriveni" in c["display_name"]), None)
    assert match is not None
    assert match["website_domain"] == "thriveni.com"
    assert "Mining" in match["industries"][0]


def test_film_sanitization_and_auto_start():
    """Verify domain film HTML delivers sanitized audio and auto-start script."""
    response = client.get("/api/v1/visitor/film/manufacturing")
    assert response.status_code == 200
    html = response.text
    # Audio is sanitized to absolute endpoint or eliminated
    assert "../audio/iron_stamp.mp3" not in html
    assert "/api/v1/visitor/audio/iron_stamp.mp3" in html
    # Auto-play script is injected
    assert "postMessage" in html or "DOMContentLoaded" in html


def test_register_new_unverified_company_endpoint():
    """Verify visitor can register an unverified company with full unverified disclosure."""
    session_id = visitor_orchestrator.start_session()
    response = client.post(
        "/api/v1/visitor/company/new",
        json={
            "session_id": session_id,
            "company_name": "Apex Precision Technologies",
            "industry_domain": "manufacturing",
            "website_url": "https://apexprecision.example.com",
            "overview": "Specialized precision CNC tooling manufacturer",
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["session_id"] == session_id
    assert data["confirmed"] is True
    assert data["verification_status"] == "unverified"
    assert "Apex Precision Technologies" in data["display_name"]
    assert len(data["domains_available"]) == 10
