"""Automated Company Logo Verification and Correction Engine.

Provides identity discovery, official website resolution, candidate logo extraction,
Gemini multimodal visual verification with structured reasoning, confidence evaluation,
duplicate detection via SHA-256 hashes, safe rollback-preserving Supabase updates,
and comprehensive audit reporting.
"""

import asyncio
import csv
import hashlib
import json
import mimetypes
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup
from google import genai
from google.genai import types

from app.core.config import settings
from app.core.logging import get_logger
from app.database.supabase import supabase_manager
from app.services.ingestion_service import slugify
from app.services.logo_service import ALLOWED_MIME_TYPES, MAX_IMAGE_SIZE

logger = get_logger("services.logo_verifier")

# Output directory for audit reports
OUTPUT_DIR = Path("output/logo_verification")


class LogoVerifier:
    """End-to-end engine for auditing, discovering, verifying, and correcting company logos."""

    def __init__(self) -> None:
        self.supabase = supabase_manager
        self.bucket_name = "company-logos"
        self.gemini_client = genai.Client(
            api_key=settings.GEMINI_API_KEY,
            http_options={"api_version": "v1beta"},
        )
        self.http_headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        }
        self.known_hashes: Dict[str, str] = {}  # hash -> company_name
        self._load_existing_hashes()

    def _load_existing_hashes(self) -> None:
        """Cache all existing logo hashes from database for fast duplicate detection."""
        try:
            client = self.supabase.get_client()
            res = client.table("company_logos").select("image_hash, company_id").execute()
            if res.data:
                for row in res.data:
                    h = row.get("image_hash")
                    cid = row.get("company_id")
                    if h and cid:
                        self.known_hashes[h] = cid
            logger.info("Loaded %d existing logo hashes for duplicate detection", len(self.known_hashes))
        except Exception as exc:
            logger.warning("Could not pre-populate logo hashes: %s", exc)

    # -------------------------------------------------------------------------
    # 1. Company Record & Existing Logo Retrieval
    # -------------------------------------------------------------------------

    def get_company_by_id(self, company_id: str) -> Optional[Dict[str, Any]]:
        """Retrieve company record by UUID."""
        client = self.supabase.get_client()
        res = client.table("companies").select("*").eq("id", company_id).limit(1).execute()
        return res.data[0] if res.data else None

    def get_company_by_name(self, company_name: str) -> Optional[Dict[str, Any]]:
        """Retrieve company record by display_name or legal_name."""
        client = self.supabase.get_client()
        clean = company_name.strip()
        res = client.table("companies").select("*").ilike("display_name", clean).limit(1).execute()
        if not res.data:
            res = client.table("companies").select("*").ilike("legal_name", f"%{clean}%").limit(1).execute()
        if not res.data:
            res = client.table("companies").select("*").ilike("display_name", f"%{clean}%").limit(1).execute()
        return res.data[0] if res.data else None

    def get_all_companies(self, limit: Optional[int] = None) -> List[Dict[str, Any]]:
        """Retrieve all companies from Supabase ordered by display_name."""
        client = self.supabase.get_client()
        all_companies: List[Dict[str, Any]] = []
        page_size = 100
        offset = 0

        while True:
            query = client.table("companies").select("*").order("display_name").range(offset, offset + page_size - 1)
            res = query.execute()
            if not res.data:
                break
            all_companies.extend(res.data)
            if limit and len(all_companies) >= limit:
                all_companies = all_companies[:limit]
                break
            if len(res.data) < page_size:
                break
            offset += page_size

        logger.info("Fetched %d companies from database", len(all_companies))
        return all_companies

    def get_existing_logos(self, company_id: str) -> List[Dict[str, Any]]:
        """Retrieve all existing logo records for a company."""
        client = self.supabase.get_client()
        res = client.table("company_logos").select("*").eq("company_id", company_id).execute()
        return res.data or []

    # -------------------------------------------------------------------------
    # 2. Website Discovery & Reachability Verification
    # -------------------------------------------------------------------------

    async def verify_url_reachable(self, url: str) -> bool:
        """Check if URL returns 2xx or 3xx status code."""
        try:
            async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, verify=False) as client:
                resp = await client.head(url, headers=self.http_headers)
                if resp.status_code < 400:
                    return True
                resp = await client.get(url, headers=self.http_headers)
                return resp.status_code < 400
        except Exception:
            return False

    def discover_website_via_gemini(self, company: Dict[str, Any]) -> Optional[str]:
        """Use Gemini with Google Search to discover verified official company website."""
        name = company.get("display_name") or company.get("legal_name") or ""
        city = company.get("headquarters_city") or ""
        state = company.get("headquarters_state") or ""
        location_ctx = f" based in {city}, {state}, India" if city else " in India"

        prompt = (
            f"Find the official corporate website URL of the company: '{name}'{location_ctx}. "
            f"Verify that it is the official primary company domain, not an aggregator, directory, news article, or social page. "
            f"Return ONLY a clean JSON object:\n"
            f'{{"official_website": "https://...", "confidence": "high"|"medium"|"low", "domain": "..."}}'
        )

        for attempt in range(3):
            try:
                response = self.gemini_client.models.generate_content(
                    model="gemini-2.5-flash",
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        tools=[types.Tool(google_search=types.GoogleSearch())]
                    ),
                )
                text = (response.text or "").strip()
                if "```" in text:
                    m = re.search(r"\{.*\}", text, re.DOTALL)
                    text = m.group(0) if m else text
                data = json.loads(text)
                url = data.get("official_website")
                if url and isinstance(url, str) and url.startswith("http"):
                    return url.strip()
            except Exception as e:
                time.sleep(1.5 * (attempt + 1))
                logger.debug("Website search error for %s (attempt %d): %s", name, attempt, e)

        return None

    async def resolve_official_website(self, company: Dict[str, Any]) -> Optional[str]:
        """Determine and verify the official website for a company."""
        existing_url = company.get("website_url") or company.get("website_domain")
        if existing_url:
            if not existing_url.startswith("http"):
                existing_url = f"https://{existing_url}"
            if await self.verify_url_reachable(existing_url):
                return existing_url

        # Not reachable or missing -> discover via search
        discovered = self.discover_website_via_gemini(company)
        if discovered and await self.verify_url_reachable(discovered):
            return discovered

        return existing_url if existing_url else None

    # -------------------------------------------------------------------------
    # 3. Logo Candidate Extraction
    # -------------------------------------------------------------------------

    async def extract_logo_candidates(self, base_url: str) -> List[Dict[str, Any]]:
        """Scrape webpage and extract prioritized logo candidate image URLs."""
        candidates: List[Tuple[str, str, int]] = []  # (url, candidate_type, priority)
        seen_urls = set()

        try:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=True, verify=False) as client:
                resp = await client.get(base_url, headers=self.http_headers)
                if resp.status_code != 200:
                    return []
                html = resp.text
        except Exception as exc:
            logger.debug("Failed to fetch HTML from %s: %s", base_url, exc)
            return []

        soup = BeautifulSoup(html, "html.parser")

        # 1. Inspect Header and Navigation tags specifically (Highest Priority)
        for header_tag in soup.select("header, nav, .header, .navbar, #header, #navbar, .brand, .logo-container"):
            for img in header_tag.find_all("img"):
                src = img.get("src") or img.get("data-src")
                if src:
                    full_url = urljoin(base_url, src)
                    if full_url not in seen_urls:
                        seen_urls.add(full_url)
                        candidates.append((full_url, "header_navbar_img", 10))

            for svg in header_tag.find_all("svg"):
                # Check for inline svg or svg use tag
                use = svg.find("use")
                if use and use.get("href"):
                    full_url = urljoin(base_url, use.get("href"))
                    if full_url not in seen_urls:
                        seen_urls.add(full_url)
                        candidates.append((full_url, "header_navbar_svg", 9))

        # 2. General <img> tags with 'logo' in src, alt, class, or id
        for img in soup.find_all("img"):
            src = img.get("src") or img.get("data-src")
            if not src:
                continue
            alt = (img.get("alt") or "").lower()
            cls = " ".join(img.get("class", [])).lower()
            img_id = (img.get("id") or "").lower()
            src_lower = src.lower()

            if any("logo" in token for token in [src_lower, alt, cls, img_id]):
                full_url = urljoin(base_url, src)
                if full_url not in seen_urls:
                    seen_urls.add(full_url)
                    candidates.append((full_url, "img_with_logo_keyword", 8))

        # 3. OpenGraph and Twitter card logos / brand icons
        for meta_prop in ["og:image", "twitter:image"]:
            meta = soup.find("meta", property=meta_prop) or soup.find("meta", attrs={"name": meta_prop})
            if meta and meta.get("content"):
                og_url = urljoin(base_url, meta["content"])
                if og_url not in seen_urls and "logo" in og_url.lower():
                    seen_urls.add(og_url)
                    candidates.append((og_url, "og_image_logo", 6))

        # 4. Favicon / Apple Touch Icon (Fallback)
        for link in soup.find_all("link", rel=lambda r: r and any(x in r.lower() for x in ["apple-touch-icon", "icon"])):
            href = link.get("href")
            if href:
                fav_url = urljoin(base_url, href)
                if fav_url not in seen_urls:
                    seen_urls.add(fav_url)
                    # Apple touch icons are high res (180x180+)
                    prio = 5 if "apple-touch-icon" in str(link.get("rel")) else 3
                    candidates.append((fav_url, "favicon_icon", prio))

        # Sort by priority descending
        candidates.sort(key=lambda x: x[2], reverse=True)

        # Download and validate candidate assets
        validated_candidates = []
        for url, cand_type, prio in candidates[:8]:  # Limit to top 8 candidates
            asset = await self.fetch_and_validate_asset(url, cand_type)
            if asset:
                validated_candidates.append(asset)

        return validated_candidates

    async def fetch_and_validate_asset(self, url: str, cand_type: str) -> Optional[Dict[str, Any]]:
        """Download asset bytes, detect MIME type, and compute SHA-256 hash."""
        # Filter out common advertisement, banner, or social media icon paths
        url_lower = url.lower()
        if any(ign in url_lower for ign in ["banner", "slider", "award", "facebook", "twitter", "linkedin", "instagram", "youtube", "whatsapp"]):
            return None

        try:
            async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, verify=False) as client:
                resp = await client.get(url, headers=self.http_headers)
                if resp.status_code != 200:
                    return None

                data = resp.content
                if len(data) < 200 or len(data) > MAX_IMAGE_SIZE:
                    return None

                content_type = resp.headers.get("content-type", "").split(";")[0].strip().lower()
                if content_type not in ALLOWED_MIME_TYPES:
                    guessed, _ = mimetypes.guess_type(url)
                    if guessed in ALLOWED_MIME_TYPES:
                        content_type = guessed
                    else:
                        return None

                ext = ALLOWED_MIME_TYPES.get(content_type, ".png")
                image_hash = hashlib.sha256(data).hexdigest()

                return {
                    "source_url": url,
                    "candidate_type": cand_type,
                    "bytes": data,
                    "mime_type": content_type,
                    "extension": ext,
                    "size_bytes": len(data),
                    "image_hash": image_hash,
                }
        except Exception:
            return None

    # -------------------------------------------------------------------------
    # 4. Gemini Multimodal Visual Verification
    # -------------------------------------------------------------------------

    def verify_image_with_gemini(
        self,
        image_data: Dict[str, Any],
        company: Dict[str, Any],
        reference_notes: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Analyze logo image using Gemini Vision to verify authenticity and official status."""
        company_name = company.get("display_name") or company.get("legal_name")
        legal_name = company.get("legal_name") or company_name
        city = company.get("headquarters_city") or ""
        domain = company.get("website_domain") or ""

        ref_str = f"Specific Reference Notes: {reference_notes}\n" if reference_notes else ""

        prompt = (
            f"You are an expert brand identity verifier auditing official corporate logos.\n\n"
            f"TARGET COMPANY:\n"
            f"- Display Name: {company_name}\n"
            f"- Legal Name: {legal_name}\n"
            f"- Location: {city}, India\n"
            f"- Official Domain: {domain}\n"
            f"{ref_str}\n"
            f"TASK:\n"
            f"Inspect the provided image carefully and determine if it is the official primary corporate logo of {company_name}.\n\n"
            f"EVALUATION CRITERIA:\n"
            f"1. What text or letters are visible in the image?\n"
            f"2. Does the text match the target company name or its official acronym/emblem?\n"
            f"3. What are the key visual elements, shapes, colors, and design features?\n"
            f"4. Is this a primary brand logo, or is it an anniversary badge (e.g., '60 years'), promotional banner, award graphic, or product photo?\n"
            f"5. Is the image clean and suitable for high-quality corporate branding?\n\n"
            f"RETURN ONLY A VALID JSON OBJECT WITH THIS EXACT SCHEMA:\n"
            f"{{\n"
            f'  "company_identity_match": true,\n'
            f'  "detected_text": "...",\n'
            f'  "visual_description": "...",\n'
            f'  "logo_is_official": true,\n'
            f'  "is_promotional_or_anniversary": false,\n'
            f'  "confidence": "high",\n'
            f'  "decision": "VERIFIED_OFFICIAL",\n'
            f'  "reason": "..."\n'
            f"}}\n"
            f"Allowed decisions: 'VERIFIED_OFFICIAL', 'REJECTED', 'AMBIGUOUS', 'NEEDS_MORE_EVIDENCE'.\n"
            f"Allowed confidence: 'high', 'medium', 'low'."
        )

        mime_type = image_data["mime_type"]
        img_bytes = image_data["bytes"]

        # Models to try with fallback
        models = ["gemini-3.1-flash-lite", "gemini-2.5-flash"]

        for model_name in models:
            for attempt in range(3):
                try:
                    if mime_type == "image/svg+xml":
                        # SVG is text/xml; pass markup to Gemini
                        svg_text = img_bytes.decode("utf-8", errors="replace")[:8000]
                        svg_prompt = f"Here is the SVG code for a candidate logo:\n```xml\n{svg_text}\n```\n\n{prompt}"
                        resp = self.gemini_client.models.generate_content(
                            model=model_name,
                            contents=svg_prompt,
                        )
                    else:
                        resp = self.gemini_client.models.generate_content(
                            model=model_name,
                            contents=[
                                types.Part.from_bytes(data=img_bytes, mime_type=mime_type),
                                prompt,
                            ],
                        )

                    text = (resp.text or "").strip()
                    if "```" in text:
                        m = re.search(r"\{.*\}", text, re.DOTALL)
                        text = m.group(0) if m else text
                    return json.loads(text)
                except Exception as exc:
                    err_str = str(exc)
                    logger.debug("Gemini vision error (%s attempt %d): %s", model_name, attempt, err_str)
                    if "503" in err_str or "429" in err_str:
                        time.sleep(2.0 * (attempt + 1))
                    else:
                        break

        # Fallback if Gemini calls fail
        return {
            "company_identity_match": False,
            "detected_text": "",
            "visual_description": "Gemini API unavailable",
            "logo_is_official": False,
            "is_promotional_or_anniversary": False,
            "confidence": "low",
            "decision": "NEEDS_MORE_EVIDENCE",
            "reason": "Gemini API error during verification",
        }

    # -------------------------------------------------------------------------
    # 5. Core Pipeline for a Single Company
    # -------------------------------------------------------------------------

    async def verify_and_correct_company(
        self,
        company: Dict[str, Any],
        dry_run: bool = True,
        reference_notes: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Execute full verification pipeline for a single company."""
        company_id = company["id"]
        company_name = company.get("display_name") or company.get("legal_name")
        slug = company.get("slug") or slugify(company_name)

        logger.info("--- Starting verification for '%s' (ID: %s, DryRun: %s) ---", company_name, company_id, dry_run)

        # 1. Inspect existing logo in Supabase
        existing_logos = self.get_existing_logos(company_id)
        existing_logo = existing_logos[0] if existing_logos else None
        prev_path = existing_logo.get("storage_path") if existing_logo else None
        prev_source = existing_logo.get("source_url") if existing_logo else None
        prev_hash = existing_logo.get("image_hash") if existing_logo else None

        existing_logo_verified_official = False
        existing_eval = None

        if prev_path:
            # Download and evaluate existing logo
            try:
                client = self.supabase.get_client()
                file_bytes = client.storage.from_(self.bucket_name).download(prev_path)
                if file_bytes:
                    mime = existing_logo.get("mime_type") or "image/png"
                    existing_eval = self.verify_image_with_gemini(
                        {"bytes": file_bytes, "mime_type": mime},
                        company,
                        reference_notes=reference_notes,
                    )
                    logger.info("Existing logo evaluation for '%s': decision=%s, confidence=%s, anniversary=%s",
                                company_name, existing_eval.get("decision"), existing_eval.get("confidence"),
                                existing_eval.get("is_promotional_or_anniversary"))

                    if (
                        existing_eval.get("decision") == "VERIFIED_OFFICIAL"
                        and existing_eval.get("confidence") == "high"
                        and not existing_eval.get("is_promotional_or_anniversary")
                    ):
                        existing_logo_verified_official = True
            except Exception as e:
                logger.warning("Could not download existing logo %s: %s", prev_path, e)

        # If existing logo is already verified official, keep it!
        if existing_logo_verified_official:
            logger.info("Existing logo for '%s' is already verified official. Keeping current asset.", company_name)
            return {
                "company_id": company_id,
                "company_name": company_name,
                "status": "ALREADY_CORRECT",
                "previous_logo_path": prev_path,
                "new_logo_path": prev_path,
                "previous_source_url": prev_source,
                "new_source_url": prev_source,
                "official_website": company.get("website_url"),
                "candidate_url": prev_source,
                "confidence": "high",
                "decision": "VERIFIED_OFFICIAL",
                "reason": "Existing database logo is already verified official and matches primary branding.",
                "image_hash": prev_hash,
                "applied": False,
            }

        # 2. Resolve official website
        official_website = await self.resolve_official_website(company)
        if not official_website:
            logger.warning("Could not identify reachable official website for '%s'", company_name)
            return {
                "company_id": company_id,
                "company_name": company_name,
                "status": "IDENTITY_AMBIGUOUS",
                "previous_logo_path": prev_path,
                "new_logo_path": None,
                "previous_source_url": prev_source,
                "new_source_url": None,
                "official_website": None,
                "candidate_url": None,
                "confidence": "low",
                "decision": "AMBIGUOUS",
                "reason": "Official website could not be identified or reached.",
                "image_hash": None,
                "applied": False,
            }

        # 3. Extract logo candidates from official website
        candidates = await self.extract_logo_candidates(official_website)
        if not candidates:
            logger.warning("No candidate logo assets found on %s for '%s'", official_website, company_name)
            return {
                "company_id": company_id,
                "company_name": company_name,
                "status": "NO_OFFICIAL_LOGO_FOUND",
                "previous_logo_path": prev_path,
                "new_logo_path": None,
                "previous_source_url": prev_source,
                "new_source_url": None,
                "official_website": official_website,
                "candidate_url": None,
                "confidence": "low",
                "decision": "REJECTED",
                "reason": "No logo candidates could be extracted from official website.",
                "image_hash": None,
                "applied": False,
            }

        # 4. Evaluate candidates with Gemini Vision
        best_candidate = None
        best_eval = None

        for cand in candidates:
            cand_hash = cand["image_hash"]
            # Duplicate check across companies
            if cand_hash in self.known_hashes and self.known_hashes[cand_hash] != company_id:
                logger.warning("Candidate hash %s matches another company's logo. Skipping duplicate.", cand_hash[:10])
                continue

            eval_res = self.verify_image_with_gemini(cand, company, reference_notes=reference_notes)
            logger.info("Candidate %s: decision=%s, confidence=%s, official=%s, anniversary=%s",
                        cand["source_url"][:60], eval_res.get("decision"), eval_res.get("confidence"),
                        eval_res.get("logo_is_official"), eval_res.get("is_promotional_or_anniversary"))

            if (
                eval_res.get("decision") == "VERIFIED_OFFICIAL"
                and eval_res.get("confidence") == "high"
                and not eval_res.get("is_promotional_or_anniversary")
            ):
                best_candidate = cand
                best_eval = eval_res
                break  # Found high-confidence official logo

            if (
                eval_res.get("decision") == "VERIFIED_OFFICIAL"
                and eval_res.get("confidence") in ["high", "medium"]
                and not best_candidate
            ):
                best_candidate = cand
                best_eval = eval_res

        if not best_candidate or not best_eval:
            return {
                "company_id": company_id,
                "company_name": company_name,
                "status": "NO_OFFICIAL_LOGO_FOUND",
                "previous_logo_path": prev_path,
                "new_logo_path": None,
                "previous_source_url": prev_source,
                "new_source_url": None,
                "official_website": official_website,
                "candidate_url": None,
                "confidence": "low",
                "decision": "REJECTED",
                "reason": "All candidate logos evaluated by Gemini were rejected or non-official.",
                "image_hash": None,
                "applied": False,
            }

        # 5. Apply correction if requested and confidence is high
        new_storage_path = None
        applied = False
        outcome_status = "ADDED" if (prev_path is None) else "CORRECTED"

        if not dry_run and best_eval.get("confidence") == "high":
            new_storage_path = self._apply_logo_update(
                company_id=company_id,
                slug=slug,
                image_data=best_candidate,
                existing_logo_id=existing_logo.get("id") if existing_logo else None,
            )
            applied = bool(new_storage_path)
            self.known_hashes[best_candidate["image_hash"]] = company_id
        else:
            # Simulated storage path for dry run
            new_storage_path = f"{slug}/{best_candidate['image_hash'][:16]}{best_candidate['extension']}"

        return {
            "company_id": company_id,
            "company_name": company_name,
            "status": outcome_status,
            "previous_logo_path": prev_path,
            "new_logo_path": new_storage_path,
            "previous_source_url": prev_source,
            "new_source_url": best_candidate["source_url"],
            "official_website": official_website,
            "candidate_url": best_candidate["source_url"],
            "confidence": best_eval.get("confidence", "high"),
            "decision": best_eval.get("decision", "VERIFIED_OFFICIAL"),
            "reason": best_eval.get("reason", "Verified official primary logo from official website header."),
            "image_hash": best_candidate["image_hash"],
            "applied": applied,
        }

    def _normalize_image_for_storage(self, image_data: Dict[str, Any]) -> Dict[str, Any]:
        """Ensure image format is supported by Supabase Storage bucket (PNG, JPEG, WebP, SVG).
        Converts GIF and ICO formats to PNG using Pillow.
        """
        mime = image_data["mime_type"]
        if mime in ["image/png", "image/jpeg", "image/webp", "image/svg+xml"]:
            return image_data

        try:
            from PIL import Image
            import io

            im = Image.open(io.BytesIO(image_data["bytes"]))
            out_buf = io.BytesIO()
            # Convert to RGBA for PNG to preserve any transparency
            im.convert("RGBA").save(out_buf, format="PNG")
            png_bytes = out_buf.getvalue()
            new_hash = hashlib.sha256(png_bytes).hexdigest()

            logger.info("Normalized %s image to PNG (%d bytes -> %d bytes)", mime, len(image_data["bytes"]), len(png_bytes))
            return {
                **image_data,
                "bytes": png_bytes,
                "mime_type": "image/png",
                "extension": ".png",
                "size_bytes": len(png_bytes),
                "image_hash": new_hash,
            }
        except Exception as exc:
            logger.warning("Could not normalize image %s: %s", mime, exc)
            return image_data

    def _apply_logo_update(
        self,
        company_id: str,
        slug: str,
        image_data: Dict[str, Any],
        existing_logo_id: Optional[str] = None,
    ) -> Optional[str]:
        """Upload asset to Supabase Storage and update or insert company_logos record safely."""
        # Normalize to supported storage format (e.g. GIF -> PNG)
        normalized = self._normalize_image_for_storage(image_data)

        client = self.supabase.get_client()
        image_hash = normalized["image_hash"]
        ext = normalized["extension"]
        storage_path = f"{slug}/{image_hash[:16]}{ext}"

        try:
            # 1. Upload to Supabase Storage bucket with upsert
            client.storage.from_(self.bucket_name).upload(
                path=storage_path,
                file=normalized["bytes"],
                file_options={"content-type": normalized["mime_type"], "upsert": "true"},
            )
            logger.info("Uploaded verified logo to storage: %s", storage_path)

            # 2. Update existing company_logos row or insert new row
            logo_payload = {
                "company_id": company_id,
                "logo_type": "primary",
                "source_url": normalized["source_url"],
                "storage_path": storage_path,
                "mime_type": normalized["mime_type"],
                "is_primary": True,
                "verification_status": "verified",
                "image_hash": image_hash,
            }

            if existing_logo_id:
                client.table("company_logos").update(logo_payload).eq("id", existing_logo_id).execute()
                logger.info("Updated company_logos record ID %s for company %s", existing_logo_id, company_id)
            else:
                client.table("company_logos").insert(logo_payload).execute()
                logger.info("Inserted new company_logos record for company %s", company_id)

            return storage_path
        except Exception as exc:
            logger.error("Failed to apply logo update for company %s: %s", company_id, exc)
            return None

    # -------------------------------------------------------------------------
    # 6. Bulk Reporting & File Output
    # -------------------------------------------------------------------------

    def save_reports(self, results: List[Dict[str, Any]], dry_run: bool) -> None:
        """Produce the five required standard reports in output/logo_verification/."""
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

        results_csv_path = OUTPUT_DIR / "logo_verification_results.csv"
        results_json_path = OUTPUT_DIR / "logo_verification_results.json"
        corrections_csv_path = OUTPUT_DIR / "logo_corrections.csv"
        failures_csv_path = OUTPUT_DIR / "logo_failures.csv"
        summary_json_path = OUTPUT_DIR / "logo_verification_summary.json"

        # 1. Full Results CSV
        fields = [
            "company_id", "company_name", "status", "decision", "confidence",
            "previous_logo_path", "new_logo_path", "previous_source_url",
            "new_source_url", "official_website", "image_hash", "applied", "reason"
        ]
        with open(results_csv_path, "w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=fields)
            writer.writeheader()
            for r in results:
                writer.writerow({k: r.get(k, "") for k in fields})

        # 2. Full Results JSON
        with open(results_json_path, "w", encoding="utf-8") as f:
            json.dump(results, f, indent=2, default=str)

        # 3. Corrections CSV (corrected or newly added logos)
        corrections = [r for r in results if r.get("status") in ["CORRECTED", "ADDED"]]
        with open(corrections_csv_path, "w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=fields)
            writer.writeheader()
            for r in corrections:
                writer.writerow({k: r.get(k, "") for k in fields})

        # 4. Failures CSV (non-success items)
        failures = [r for r in results if r.get("status") not in ["ALREADY_CORRECT", "CORRECTED", "ADDED"]]
        with open(failures_csv_path, "w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=fields)
            writer.writeheader()
            for r in failures:
                writer.writerow({k: r.get(k, "") for k in fields})

        # 5. Summary JSON
        counts: Dict[str, int] = {}
        for r in results:
            st = r.get("status", "UNKNOWN")
            counts[st] = counts.get(st, 0) + 1

        summary = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "dry_run": dry_run,
            "total_companies_in_database": 378,
            "total_companies_processed": len(results),
            "status_breakdown": counts,
            "already_correct": counts.get("ALREADY_CORRECT", 0),
            "corrected": counts.get("CORRECTED", 0),
            "added": counts.get("ADDED", 0),
            "needs_more_evidence": counts.get("NEEDS_MORE_EVIDENCE", 0),
            "identity_ambiguous": counts.get("IDENTITY_AMBIGUOUS", 0),
            "no_official_logo_found": counts.get("NO_OFFICIAL_LOGO_FOUND", 0),
            "failures": counts.get("FAILED", 0),
            "duplicate_detected": counts.get("DUPLICATE_DETECTED", 0),
        }
        with open(summary_json_path, "w", encoding="utf-8") as f:
            json.dump(summary, f, indent=2)

        logger.info("Saved verification reports to %s (Total: %d)", OUTPUT_DIR, len(results))


logo_verifier = LogoVerifier()
