"""Prototype company research on Aqua Group."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import httpx
from bs4 import BeautifulSoup
from app.services.logo_service import logo_service
import asyncio

async def test_company():
    url = "https://www.aquagroup.in/"
    print("Testing fetch on", url)
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/122.0.0.0 Safari/537.36"}
    
    async with httpx.AsyncClient(timeout=10.0, follow_redirects=True, verify=False) as client:
        resp = await client.get(url, headers=headers)
        print("Status code:", resp.status_code)
        html = resp.text
        
        soup = BeautifulSoup(html, "html.parser")
        title = soup.title.string.strip() if soup.title else ""
        print("Title:", title)
        
        # Test logo candidates
        candidates = logo_service.discover_logo_candidates(url, html)
        print(f"Found {len(candidates)} logo candidates:", candidates[:3])
        
        # Validate first candidate
        if candidates:
            validated = await logo_service.fetch_and_validate_logo(candidates[0])
            if validated:
                print("Validated logo candidate:", validated["mime_type"], validated["size_bytes"], "bytes")
                # Test upload to Supabase bucket
                path = logo_service.upload_logo_to_storage("aqua-group", validated)
                print("Uploaded logo storage path:", path)

asyncio.run(test_company())
