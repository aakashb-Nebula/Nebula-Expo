from app.core.config import settings
from google import genai
from google.genai import types

client = genai.Client(api_key=settings.GEMINI_API_KEY)
with open('C:/Users/AAKASH/.gemini/antigravity/brain/f8be2d9f-bd87-4884-b2b3-548886901550/.user_uploaded/media_1794966935111_e4922b70.png', 'rb') as f:
    img_bytes = f.read()

prompt = "Identify all text and company names visible in this image. Return JSON: {\"company_name\": \"...\", \"detected_words\": [\"...\"]}"

try:
    resp = client.models.generate_content(
        model='gemini-3.1-flash-lite',
        contents=[
            types.Part.from_bytes(data=img_bytes, mime_type='image/png'),
            prompt
        ]
    )
    print("SUCCESS! Response text:\n", resp.text)
except Exception as e:
    print("Error:", e)
