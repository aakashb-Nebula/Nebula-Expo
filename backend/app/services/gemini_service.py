"""Google Gemini API service and connectivity verification."""
from typing import Any, Dict, Optional
from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("services.gemini")


class GeminiService:
    """Manages Gemini API integration, model initialization, and connectivity verification."""

    def __init__(self) -> None:
        self._initialized = False

    def is_ready(self) -> bool:
        """Check if Gemini API key is configured."""
        return settings.is_gemini_configured

    def test_connection(self) -> Dict[str, Any]:
        """Test Gemini API connectivity using configured API key.

        Supports both `google-genai` and `google-generativeai` SDKs.
        """
        if not settings.is_gemini_configured:
            return {
                "connected": False,
                "message": "Gemini API key is not configured in backend/.env.",
                "model": settings.GEMINI_MODEL,
            }

        logger.info(
            "Verifying Gemini API connectivity with model: %s (Key: %s)",
            settings.GEMINI_MODEL,
            settings.get_masked_gemini_key(),
        )

        # Attempt verification using google.genai or google.generativeai
        try:
            # Try google-genai (modern SDK)
            try:
                from google import genai
                client = genai.Client(api_key=settings.GEMINI_API_KEY)
                # Quick test prompt
                response = client.models.generate_content(
                    model=settings.GEMINI_MODEL,
                    contents="Ping. Respond with 'Pong' and nothing else.",
                )
                text = response.text.strip() if response and response.text else "OK"
                logger.info("Gemini test successful via google-genai. Response: %s", text[:20])
                return {
                    "connected": True,
                    "sdk": "google-genai",
                    "model": settings.GEMINI_MODEL,
                    "response": text,
                    "message": "Successfully verified Gemini API connectivity.",
                }
            except ImportError:
                pass

            # Fallback to google.generativeai
            try:
                import google.generativeai as genai_legacy
                genai_legacy.configure(api_key=settings.GEMINI_API_KEY)
                model = genai_legacy.GenerativeModel(settings.GEMINI_MODEL)
                response = model.generate_content("Ping. Respond with 'Pong' and nothing else.")
                text = response.text.strip() if response and response.text else "OK"
                logger.info("Gemini test successful via google-generativeai. Response: %s", text[:20])
                return {
                    "connected": True,
                    "sdk": "google-generativeai",
                    "model": settings.GEMINI_MODEL,
                    "response": text,
                    "message": "Successfully verified Gemini API connectivity.",
                }
            except ImportError as imp_err:
                return {
                    "connected": False,
                    "message": f"Neither 'google-genai' nor 'google-generativeai' package is installed: {imp_err}",
                    "model": settings.GEMINI_MODEL,
                }

        except Exception as exc:
            err_msg = str(exc)
            logger.error("Gemini connection test failed: %s", err_msg)
            return {
                "connected": False,
                "message": f"Gemini connection failed: {err_msg}",
                "model": settings.GEMINI_MODEL,
            }


# Singleton instance
gemini_service = GeminiService()
