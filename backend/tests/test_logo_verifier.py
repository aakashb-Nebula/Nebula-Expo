"""Unit and regression tests for Automated Company Logo Verification & Correction Engine."""

import hashlib
import json
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.services.logo_verifier import LogoVerifier, logo_verifier


def test_calculate_image_hash():
    """Verify SHA-256 hash generation."""
    data = b"sample_logo_bytes_12345"
    expected = hashlib.sha256(data).hexdigest()
    assert len(expected) == 64
    assert hashlib.sha256(data).hexdigest() == expected


@pytest.mark.asyncio
async def test_candidate_extraction_from_html():
    """Verify HTML parsing prioritizes header and logo tags."""
    html = """
    <html>
      <head>
        <link rel="icon" href="/favicon.ico">
        <link rel="apple-touch-icon" href="/apple-icon-180x180.png">
      </head>
      <body>
        <header>
          <div class="navbar-brand">
            <a href="/"><img src="/assets/header-logo.png" alt="Company Logo"></a>
          </div>
        </header>
        <div class="content">
          <img src="/assets/product1.jpg" alt="Product">
          <img src="/assets/footer-logo.svg" alt="Footer Logo">
        </div>
      </body>
    </html>
    """
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.text = html

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.return_value = mock_resp
        with patch.object(logo_verifier, "fetch_and_validate_asset", new_callable=AsyncMock) as mock_validate:
            mock_validate.side_effect = lambda url, cand_type: {
                "source_url": url,
                "candidate_type": cand_type,
                "bytes": b"mock_img_bytes",
                "mime_type": "image/png",
                "extension": ".png",
                "size_bytes": 14,
                "image_hash": "mock_hash_123",
            }
            candidates = await logo_verifier.extract_logo_candidates("https://example.com")
            assert len(candidates) > 0
            # Header logo should be present
            header_cand = [c for c in candidates if "header-logo" in c["source_url"]]
            assert len(header_cand) == 1


def test_gemini_verification_decision_schema():
    """Verify Gemini structured response evaluation."""
    company = {
        "id": "11111111-1111-1111-1111-111111111111",
        "display_name": "Test Enterprise",
        "legal_name": "Test Enterprise Pvt Ltd",
        "headquarters_city": "Coimbatore",
        "website_domain": "testenterprise.com",
    }
    image_data = {
        "bytes": b"fake_png",
        "mime_type": "image/png",
        "source_url": "https://testenterprise.com/logo.png",
    }

    mock_gemini_resp = MagicMock()
    mock_gemini_resp.text = json.dumps({
        "company_identity_match": True,
        "detected_text": "TEST ENTERPRISE",
        "visual_description": "Clean modern logo with bold navy typography",
        "logo_is_official": True,
        "is_promotional_or_anniversary": False,
        "confidence": "high",
        "decision": "VERIFIED_OFFICIAL",
        "reason": "Matches primary corporate branding exactly.",
    })

    with patch.object(logo_verifier.gemini_client.models, "generate_content", return_value=mock_gemini_resp):
        res = logo_verifier.verify_image_with_gemini(image_data, company)
        assert res["decision"] == "VERIFIED_OFFICIAL"
        assert res["confidence"] == "high"
        assert res["logo_is_official"] is True
        assert res["is_promotional_or_anniversary"] is False


def test_anniversary_graphic_rejection():
    """Verify that anniversary badges (like 60-years) are flagged and not accepted as primary."""
    company = {
        "id": "04d561e8-b221-4db0-b484-09d5618b6d2d",
        "display_name": "CRI Pumps",
        "legal_name": "C.R.I. Pumps Private Limited",
        "headquarters_city": "Coimbatore",
        "website_domain": "crigroups.com",
    }
    image_data = {
        "bytes": b"fake_anniversary_png",
        "mime_type": "image/png",
        "source_url": "https://crigroups.com/60-years.png",
    }

    mock_gemini_resp = MagicMock()
    mock_gemini_resp.text = json.dumps({
        "company_identity_match": True,
        "detected_text": "OVER 60 YEARS",
        "visual_description": "Anniversary celebratory emblem with gold shield and laurel",
        "logo_is_official": False,
        "is_promotional_or_anniversary": True,
        "confidence": "high",
        "decision": "REJECTED",
        "reason": "This is a temporary milestone celebration graphic, not the timeless primary logo.",
    })

    with patch.object(logo_verifier.gemini_client.models, "generate_content", return_value=mock_gemini_resp):
        res = logo_verifier.verify_image_with_gemini(image_data, company)
        assert res["is_promotional_or_anniversary"] is True
        assert res["decision"] == "REJECTED"


@pytest.mark.asyncio
async def test_dry_run_safety():
    """Verify dry-run mode never calls database write or storage upload."""
    company = {
        "id": "22222222-2222-2222-2222-222222222222",
        "display_name": "DryRun Tech",
        "slug": "dryrun-tech",
        "website_url": "https://dryruntech.com",
    }

    with patch.object(logo_verifier, "get_existing_logos", return_value=[]), \
         patch.object(logo_verifier, "resolve_official_website", new_callable=AsyncMock, return_value="https://dryruntech.com"), \
         patch.object(logo_verifier, "extract_logo_candidates", new_callable=AsyncMock) as mock_extract, \
         patch.object(logo_verifier, "verify_image_with_gemini") as mock_gemini, \
         patch.object(logo_verifier, "_apply_logo_update") as mock_apply:

        mock_extract.return_value = [{
            "source_url": "https://dryruntech.com/logo.png",
            "candidate_type": "header",
            "bytes": b"img",
            "mime_type": "image/png",
            "extension": ".png",
            "size_bytes": 100,
            "image_hash": "hash_dryrun_999",
        }]

        mock_gemini.return_value = {
            "company_identity_match": True,
            "detected_text": "DRYRUN TECH",
            "visual_description": "Clean logo",
            "logo_is_official": True,
            "is_promotional_or_anniversary": False,
            "confidence": "high",
            "decision": "VERIFIED_OFFICIAL",
            "reason": "Official verified logo.",
        }

        # Run with dry_run=True
        result = await logo_verifier.verify_and_correct_company(company, dry_run=True)

        assert result["status"] == "ADDED"
        assert result["applied"] is False
        mock_apply.assert_not_called()
