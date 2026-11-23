import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.core.config import settings
from google import genai
from google.genai import types

client = genai.Client(api_key=settings.GEMINI_API_KEY, http_options={"api_version": "v1beta"})
response = client.models.generate_content(
    model="gemini-2.5-flash",
    contents="Find the official website URL of the company: PREMIER POLYMERS & PIPES PVT LTD Coimbatore. Return JSON: {\"official_website\": \"...\", \"confidence\": \"...\"}",
    config=types.GenerateContentConfig(
        tools=[types.Tool(google_search=types.GoogleSearch())]
    )
)
print("Response text:\n", response.text)
