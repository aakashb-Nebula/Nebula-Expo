from app.core.config import settings
from google import genai
from google.genai import types
import json

with open('C:/Users/AAKASH/.gemini/antigravity/brain/f8be2d9f-bd87-4884-b2b3-548886901550/.user_uploaded/media_1794966935111_e4922b70.png', 'rb') as f:
    img_bytes = f.read()

print("API Key exists:", bool(settings.GEMINI_API_KEY), "Model:", settings.GEMINI_MODEL)
client = genai.Client(api_key=settings.GEMINI_API_KEY)
prompt = (
    "You are an AI assistant at an industrial business expo. "
    "Analyze this image of a visitor's conference badge, company t-shirt, or business card. "
    "Identify the prominent enterprise name (such as Thriveni, CRI Pumps, Aqua Group, Texmo, etc.). "
    "Respond with strict JSON containing:\n"
    "{\n"
    '  "company_name": "Extracted company name or null",\n'
    '  "detected_words": ["all", "visible", "text"],\n'
    '  "confidence": 0.0\n'
    "}\n"
    "Return ONLY the JSON object."
)

try:
    response = client.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=[
            types.Part.from_bytes(data=img_bytes, mime_type='image/png'),
            prompt
        ]
    )
    print("Response text:\n", response.text)
except Exception as e:
    print("Exception occurred:", type(e), e)
