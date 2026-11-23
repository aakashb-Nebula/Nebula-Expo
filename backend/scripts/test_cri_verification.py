import json
import sys
from pathlib import Path

# Add backend directory to sys.path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.core.config import settings
from google import genai
from google.genai import types

def test_cri():
    client = genai.Client(api_key=settings.GEMINI_API_KEY)
    logo_path = Path("output/test_cri_header_logo.gif")
    if not logo_path.exists():
        print("Logo file not found:", logo_path)
        return

    with open(logo_path, "rb") as f:
        img_bytes = f.read()

    prompt = (
        "Analyze this company logo candidate image carefully.\n"
        "Company being verified: C.R.I. Pumps (CRI Pumps Private Limited)\n"
        "Official reference description: Red background, white oval/circular border, white inner region, and CRI outlined lettering.\n\n"
        "Evaluate:\n"
        "1. What text is visible in this image?\n"
        "2. What are the colors, shapes, and design elements?\n"
        "3. Does this match the official C.R.I. Pumps logo (red background, white circular/oval border, white inner region, C.R.I. lettering)?\n"
        "4. Is this the primary official company logo, or is it a promotional banner/watermark/anniversary graphic?\n"
        "5. Confidence level: high, medium, low.\n\n"
        "Return ONLY a clean JSON object with this schema:\n"
        "{\n"
        '  "company_identity_match": true,\n'
        '  "detected_text": "...",\n'
        '  "visual_description": "...",\n'
        '  "logo_is_official": true,\n'
        '  "confidence": "high",\n'
        '  "decision": "VERIFIED_OFFICIAL",\n'
        '  "reason": "..."\n'
        "}"
    )

    resp = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=[
            types.Part.from_bytes(data=img_bytes, mime_type="image/gif"),
            prompt,
        ],
    )
    print("Response text:\n", resp.text)

if __name__ == "__main__":
    test_cri()
