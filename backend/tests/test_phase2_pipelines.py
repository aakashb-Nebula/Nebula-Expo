"""Unit tests for Phase 2: Knowledge & Data Intelligence Pipeline."""
import pytest
from app.services.nebula_extractor import nebula_extractor
from app.services.logo_service import logo_service
from app.services.company_researcher import company_researcher
from app.services.orchestrator import pipeline_orchestrator


def test_nebula_source_parsing():
    """Verify nebula.html can be read and parsed into structured data."""
    data = nebula_extractor.parse_source_file()
    assert data["title"] is not None
    assert "journeys" in data
    assert len(data["journeys"].get("general", {}).get("phases", [])) == 7
    assert len(data["events"]) == 7


def test_logo_candidate_discovery():
    """Verify logo discovery heuristic finds image logos from HTML."""
    sample_html = """
    <html>
      <head><title>Test Co</title></head>
      <body>
        <header>
          <img class="site-logo" src="/assets/logo.png" alt="Test Co Logo" />
        </header>
      </body>
    </html>
    """
    candidates = logo_service.discover_logo_candidates("https://test.com", sample_html)
    assert len(candidates) >= 1
    assert candidates[0] == "https://test.com/assets/logo.png"


def test_deterministic_company_extraction():
    """Verify deterministic extraction produces expected schema."""
    sample_html = """
    <html>
      <head>
        <title>Precision Engineering Ltd</title>
        <meta name="description" content="Leading manufacturer of CNC machined components and pump castings in Coimbatore." />
      </head>
      <body>
        <section class="products">
          <ul>
            <li>Submersible Pumps</li>
            <li>CNC Machined Castings</li>
          </ul>
        </section>
        <p>Our facility is equipped with VMC, CNC machines and is ISO 9001 certified in Coimbatore, Tamil Nadu.</p>
      </body>
    </html>
    """
    facts = company_researcher.extract_deterministic_intelligence(
        "Precision Engineering Ltd",
        "https://precision.example.com",
        sample_html,
        "Leading manufacturer of CNC machined components and pump castings in Coimbatore.",
    )
    assert facts["display_name"] == "Precision Engineering Ltd"
    assert facts["primary_industry_slug"] == "manufacturing"
    assert facts["headquarters_city"] == "Coimbatore"
    assert len(facts["products"]) >= 1
    assert any("ISO" in t["technology_name"] for t in facts["technologies"])


def test_orchestrator_status_retrieval():
    """Verify orchestrator retrieves live metrics from database."""
    status = pipeline_orchestrator.get_overall_status()
    assert "nebula_intelligence" in status
    assert "company_intelligence" in status
    assert status["nebula_intelligence"]["phases_count"] == 7
    assert status["company_intelligence"]["total_companies_in_db"] > 300
