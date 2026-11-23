import sys
from pathlib import Path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.core.config import settings
from google import genai
from google.genai import types

client = genai.Client(api_key=settings.GEMINI_API_KEY, http_options={"api_version": "v1beta"})
prompt = """
Search for the official company logo of C.R.I. Pumps (CRI Pumps Private Limited, Coimbatore, Tamil Nadu, India).
The user specifically describes the reference logo appearance as:
'Red background, white oval/circular border, white inner region, and CRI outlined lettering.'

Find the exact direct image URLs (PNG, JPG, SVG, WebP) of this logo from the web (official website www.crigroups.com, brand directories, Indian corporate databases, etc.).
List 3 to 5 direct URLs to images matching this description.
"""

resp = client.models.generate_content(
    model="gemini-2.5-flash",
    contents=prompt,
    config=types.GenerateContentConfig(
        tools=[types.Tool(google_search=types.GoogleSearch())]
    )
)
print(resp.text)
