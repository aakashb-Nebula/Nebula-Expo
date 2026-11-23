"""Test Gemini structured extraction on scraped text."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.core.config import settings
from google import genai
import json

client = genai.Client(api_key=settings.GEMINI_API_KEY)

sample_text = """
Aqua Group (Texmo / Aquatex)
Coimbatore, Tamil Nadu, India. Founded in 1956.
Aqua Group is a leading manufacturer of agricultural, domestic, and industrial pumps and motors under the brand names Texmo and Aquatex.
Products: Submersible pumps, centrifugal monobloc pumps, solar pumping systems, electric motors, control panels.
Manufacturing & Operations: Foundry division with automated green sand moulding line, precision CNC machining centers, automated winding and testing stations, quality assurance laboratory with NABL accreditation.
Technologies: Induction motor design, CAD/CAM simulation, 3D laser scanning, automated coil insertion, SCADA-based pump testing rigs. ISO 9001 certified.
Headquarters: Thudiyalur Road, Coimbatore 641034, Tamil Nadu, India.
"""

prompt = f"""You are an enterprise company intelligence extraction agent.
Analyze the following company text and extract structured facts.
Return ONLY valid JSON (no markdown formatting, no code fences):

{{
  "legal_name": "Full legal name or string",
  "display_name": "Concise trade name",
  "description": "2-3 sentence overview of business",
  "founded_year": 1956,
  "company_type": "Manufacturing Enterprise",
  "headquarters_city": "Coimbatore",
  "headquarters_state": "Tamil Nadu",
  "headquarters_country": "India",
  "primary_industry_slug": "manufacturing",
  "products": [
    {{"name": "...", "description": "...", "category": "..."}}
  ],
  "operations": [
    {{"operation_name": "...", "description": "...", "department": "...", "evidence_status": "publicly_documented"}}
  ],
  "technologies": [
    {{"technology_name": "...", "description": "...", "evidence_status": "publicly_documented"}}
  ],
  "locations": [
    {{"location_name": "Headquarters", "city": "Coimbatore", "state": "Tamil Nadu", "country": "India"}}
  ],
  "aliases": ["Texmo", "Aquatex"]
}}

Input Text:
{sample_text}
"""

response = client.models.generate_content(
    model="gemini-2.5-flash",
    contents=prompt,
)
text = response.text.strip()
if text.startswith("```"):
    text = text.split("\n", 1)[1].rsplit("\n", 1)[0]
data = json.loads(text)
print("Extracted Data successfully:")
print("Display Name:", data.get("display_name"))
print("Products count:", len(data.get("products", [])))
print("Operations count:", len(data.get("operations", [])))
print("Technologies count:", len(data.get("technologies", [])))
print("Primary Industry:", data.get("primary_industry_slug"))
