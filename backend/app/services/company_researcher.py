"""Company Intelligence Research Pipeline with website verification, logo extraction, and direct Supabase ingestion."""
import asyncio
import csv
import json
import re
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse, urljoin

import httpx
from bs4 import BeautifulSoup
from google import genai
from google.genai import types

from app.core.config import settings
from app.core.logging import get_logger
from app.database.supabase import supabase_manager
from app.services.evidence_manager import evidence_manager
from app.services.ingestion_service import ingestion_service, slugify
from app.services.logo_service import logo_service

logger = get_logger("services.company_researcher")

VALID_INDUSTRY_SLUGS = {
    "manufacturing",
    "hospitality",
    "agencies",
    "education",
    "healthcare",
    "it-saas",
    "logistics",
    "agri",
    "marketing",
    "general",
}

KNOWN_CANONICAL_ENTITIES: Dict[str, str] = {
    "lg": "LG Electronics",
    "lge": "LG Electronics",
    "lg electronics": "LG Electronics",
    "tcs": "Tata Consultancy Services",
    "ibm": "IBM",
    "abb": "ABB Group",
    "bhel": "Bharat Heavy Electricals Limited",
    "l&t": "Larsen & Toubro",
    "lt": "Larsen & Toubro",
    "siemens": "Siemens AG",
    "bosch": "Robert Bosch GmbH",
    "cisco": "Cisco Systems",
    "infosys": "Infosys",
    "wipro": "Wipro",
    "hcl": "HCL Technologies",
    "texmo": "Texmo Industries",
    "cri": "CRI Pumps",
    "aqua": "Aqua Group",
    "thriveni": "Thriveni Earthmovers",
}


# Words that do not identify a company on their own (a match on these alone is not the same organisation).
_GENERIC_NAME_WORDS = {
    "india", "indian", "group", "groups", "company", "companies", "corp", "corporation", "private", "limited", "ltd",
    "pvt", "llp", "inc", "industries", "industry", "enterprise", "enterprises", "systems", "system", "solutions",
    "services", "technologies", "technology", "tech", "global", "international", "the", "and", "works",
}


def _squash(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def identity_matches(requested_name: str, data: Dict[str, Any], domain_hint: Optional[str] = None) -> bool:
    """Does a research result describe the organisation the visitor named?

    The research prompt echoes the requested name back as `display_name`, so that field proves nothing. The
    result's own legal name, website and domain must carry every distinctive word of the requested name
    (e.g. "Vertex Mechatronics India" is NOT "Vertex Automation Systems"; "Vanguard Testing Corp" is NOT
    "Olympic Analytical, LLC dba Vanguard Laboratory"), and must not contradict a domain the visitor supplied.
    """
    if not isinstance(data, dict):
        return False
    target = " ".join([data.get("legal_name") or "", data.get("domain") or "", data.get("website_url") or ""])
    tsq = _squash(target)
    words = [w for w in re.findall(r"[a-z0-9]+", (requested_name or "").lower()) if w not in _GENERIC_NAME_WORDS]
    distinctive = [w for w in words if len(w) >= 3]
    if distinctive and not all(w in tsq for w in distinctive):
        # allow a joined brand form ("KaarTech" ~ "Kaar Technologies"): the squashed name inside the target
        if _squash(requested_name) not in tsq:
            return False
    if domain_hint:
        hint = _squash(re.sub(r"^https?://(www\.)?", "", domain_hint.lower()).split("/")[0])
        got = _squash((data.get("domain") or "").lower().replace("www.", ""))
        if hint and got and hint != got:
            return False
    return True


class CompanyResearcher:
    """Researches companies from master list, discovers/verifies websites, extracts logos, and ingests into Supabase."""

    def __init__(self) -> None:
        self.csv_path = settings.STORAGE_SOURCE_DOCUMENTS_DIR / "company_master_list.csv"
        self.checkpoint_path = settings.STORAGE_PROCESSED_DIR / "checkpoint_company_research.json"
        self.gemini_client = genai.Client(api_key=settings.GEMINI_API_KEY, http_options={"api_version": "v1beta"})
        self.http_headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        }
        self.industry_id_cache: Dict[str, str] = {}
        self._dynamic_cache: Dict[str, Dict[str, Any]] = {}

    def research_company_dynamically_sync(
        self,
        company_name: str,
        website_hint: Optional[str] = None,
        domain_hint: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        """
        Synchronously research a company on-demand with official website discovery,
        Google Search-grounded facts, evidence source preservation, and local caching.
        Enforces CONFIRMED classification for facts grounded in authoritative sources.
        """
        raw_name = (company_name or "").strip()
        if not raw_name:
            return None

        clean_key = raw_name.lower()
        target_name = KNOWN_CANONICAL_ENTITIES.get(clean_key, raw_name)
        target_key = target_name.lower()

        # 1. Check in-memory dynamic cache
        if clean_key in self._dynamic_cache:
            return self._dynamic_cache[clean_key]
        if target_key in self._dynamic_cache:
            return self._dynamic_cache[target_key]

        # 2. Check local disk cache in dynamic_research_cache
        cache_dir = settings.STORAGE_PROCESSED_DIR / "dynamic_research_cache"
        cache_dir.mkdir(parents=True, exist_ok=True)
        safe_slug = slugify(target_name)
        cache_file = cache_dir / f"{safe_slug}.json"
        if cache_file.exists():
            try:
                with open(cache_file, "r", encoding="utf-8") as f:
                    cached_data = json.load(f)
                    if cached_data.get("verifiable") and identity_matches(raw_name, cached_data, domain_hint or website_hint):
                        self._dynamic_cache[clean_key] = cached_data
                        self._dynamic_cache[target_key] = cached_data
                        return cached_data
            except Exception as e:
                logger.warning("Error reading dynamic cache %s: %s", cache_file, e)

        # 3. Disambiguate and research via Gemini with Google Search tool
        logger.info("Executing dynamic web research for '%s' (target: '%s')", raw_name, target_name)
        prompt = f"""You are an authoritative enterprise company intelligence researcher for an executive exhibition.
Verify and extract comprehensive business intelligence for the enterprise: '{target_name}'.
Rules:
1. If this is a real verifiable enterprise, identify its official website, registered legal entity name, industry domain, key products and services, evidenced operations/manufacturing workflows, public technology platforms, and verified sources.
2. Ground all facts in official or reputable search results. Do not fabricate products, operational processes, challenges, metrics, or financial figures.
3. If this company is completely fictional, unlisted, or unverifiable, return {{"verifiable": false, "display_name": "{target_name}", "reason": "No authoritative public sources found"}}.
4. Return ONLY a valid JSON object matching this schema:
{{
  "verifiable": true,
  "display_name": "{target_name}",
  "legal_name": "Full legal registered entity name",
  "website_url": "https://...",
  "domain": "example.com",
  "primary_industry_slug": "manufacturing",
  "overview": "Comprehensive 2-4 sentence executive business overview",
  "products": [
    {{"name": "...", "category": "...", "description": "..."}}
  ],
  "operations": [
    {{"operation_name": "...", "department": "...", "description": "...", "evidence_status": "CONFIRMED"}}
  ],
  "technologies": [
    {{"technology_name": "...", "description": "...", "evidence_status": "CONFIRMED"}}
  ],
  "sources": [
    {{"title": "...", "source_url": "..."}}
  ]
}}
"""
        extracted = None
        failure = None
        try:
            resp = self.gemini_client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    tools=[types.Tool(google_search=types.GoogleSearch())]
                ),
            )
            raw_text = (resp.text or "").strip()
            if "```" in raw_text:
                m = re.search(r"\{.*\}", raw_text, re.DOTALL)
                raw_text = m.group(0) if m else raw_text
            extracted = json.loads(raw_text)
        except Exception as exc:
            logger.warning("Dynamic search research failed for '%s': %s", target_name, exc)
            failure = exc

        if failure is not None:
            # the research service failed (quota, network, bad answer): that says nothing about the company, so it is
            # not reported as "no sources" and not cached - the next visitor of this company tries again
            text = str(failure)
            why = ("quota exhausted" if ("429" in text or "RESOURCE_EXHAUSTED" in text)
                   else failure.__class__.__name__)
            return {"verifiable": False, "unavailable": True, "display_name": target_name,
                    "reason": f"Live company research is unavailable right now ({why})"}

        if extracted and extracted.get("verifiable") and not identity_matches(raw_name, extracted, domain_hint or website_hint):
            logger.warning("Research for '%s' returned a different organisation (%s, %s); treating as unverified.",
                           raw_name, extracted.get("legal_name"), extracted.get("domain"))
            extracted = {"verifiable": False, "reason": "Public sources describe a different organisation with a similar name"}

        if not extracted or not extracted.get("verifiable", False):
            logger.info("Company '%s' is not verifiable via live public sources.", target_name)
            res = {
                "verifiable": False,
                "display_name": target_name,
                "reason": (extracted.get("reason") if isinstance(extracted, dict) else None) or "No authoritative public sources found",
            }
            self._dynamic_cache[clean_key] = res
            return res

        # Generate deterministic company ID based on domain or name
        extracted_domain = extracted.get("domain") or (urlparse(extracted.get("website_url", "")).netloc.lower().replace("www.", ""))
        cid = str(uuid.uuid5(uuid.NAMESPACE_DNS, extracted_domain or target_name))
        extracted["company_id"] = cid
        extracted["verification_status"] = "verified"
        extracted["domain"] = extracted_domain

        # Record sources in EvidenceManager
        sources = extracted.get("sources", [])
        for src in sources:
            s_url = src.get("source_url")
            s_title = src.get("title") or f"{target_name} Reference Source"
            if s_url and s_url.startswith("http"):
                try:
                    evidence_manager.record_source_document(
                        domain="company",
                        source_url=s_url,
                        title=s_title,
                        company_id=cid,
                        verification_status="verified",
                    )
                except Exception as e:
                    logger.debug("Could not record source doc: %s", e)

        # Cache in memory and disk
        self._dynamic_cache[clean_key] = extracted
        self._dynamic_cache[target_key] = extracted
        try:
            with open(cache_file, "w", encoding="utf-8") as f:
                json.dump(extracted, f, indent=2)
        except Exception as e:
            logger.warning("Could not persist dynamic cache file: %s", e)

        logger.info("Successfully completed dynamic research for '%s' (ID: %s)", target_name, cid)
        return extracted

    async def research_company_dynamically(
        self,
        company_name: str,
        website_hint: Optional[str] = None,
        domain_hint: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        """Async wrapper for dynamic research."""
        return self.research_company_dynamically_sync(company_name, website_hint, domain_hint)

    def load_checkpoint(self) -> Dict[str, Any]:
        """Load persistent progress checkpoint."""
        if self.checkpoint_path.exists():
            try:
                with open(self.checkpoint_path, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception as e:
                logger.warning("Failed to load checkpoint file %s: %s", self.checkpoint_path, e)
        return {
            "created_at": datetime.now(timezone.utc).isoformat(),
            "last_updated": datetime.now(timezone.utc).isoformat(),
            "completed": {},
            "failed": {},
            "unresolved_websites": {},
        }

    def save_checkpoint(self, checkpoint: Dict[str, Any]) -> None:
        """Save progress checkpoint to disk."""
        checkpoint["last_updated"] = datetime.now(timezone.utc).isoformat()
        checkpoint["completed_count"] = len(checkpoint.get("completed", {}))
        checkpoint["failed_count"] = len(checkpoint.get("failed", {}))
        checkpoint["unresolved_count"] = len(checkpoint.get("unresolved_websites", {}))
        with open(self.checkpoint_path, "w", encoding="utf-8") as f:
            json.dump(checkpoint, f, indent=2, default=str)

    def load_master_list(self) -> List[Dict[str, str]]:
        """Read all companies from master CSV file."""
        if not self.csv_path.exists():
            raise FileNotFoundError(f"Master company list CSV not found at {self.csv_path}")

        companies = []
        with open(self.csv_path, "r", encoding="utf-8", errors="replace") as f:
            reader = csv.DictReader(f)
            for row in reader:
                name = row.get("Company Name", "").strip()
                website = row.get("Official Website", "").strip()
                if name:
                    companies.append({"name": name, "website": website})
        return companies

    def get_industry_id(self, slug: str) -> Optional[str]:
        """Lookup industry ID by slug with caching."""
        if slug in self.industry_id_cache:
            return self.industry_id_cache[slug]

        client = supabase_manager.get_client()
        res = client.table("industries").select("id").eq("slug", slug).limit(1).execute()
        if res.data and len(res.data) > 0:
            ind_id = res.data[0]["id"]
            self.industry_id_cache[slug] = ind_id
            return ind_id
        return None

    def clean_url(self, raw_url: str) -> Optional[str]:
        """Normalize and validate a URL string."""
        url = raw_url.strip()
        if not url:
            return None
        if not (url.startswith("http://") or url.startswith("https://")):
            url = f"https://{url}"
        parsed = urlparse(url)
        if not parsed.netloc:
            return None
        return url

    async def verify_website_reachable(self, url: str) -> bool:
        """Check if URL responds with a 2xx or 3xx status code."""
        try:
            async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, verify=False) as client:
                resp = await client.get(url, headers=self.http_headers)
                return resp.status_code < 400
        except Exception:
            return False

    def generate_domain_candidates(self, company_name: str) -> List[str]:
        """Generate common candidate web domains for Indian enterprises."""
        clean = re.sub(
            r"\b(private|pvt|limited|ltd|llp|opc|india|industries|technologies|solutions|group|systems|engineering|enterprises|corporation|corp)\b",
            "",
            company_name,
            flags=re.IGNORECASE,
        )
        clean = re.sub(r"[^a-zA-Z0-9\s]", "", clean).strip()
        words = clean.split()
        if not words:
            return []

        base_slugs = ["".join(words).lower(), "-".join(words).lower()]
        if len(words) > 1:
            base_slugs.append(words[0].lower())

        candidates = []
        for s in base_slugs:
            for tld in [".com", ".in", ".co.in", ".net", ".org"]:
                candidates.append(f"https://www.{s}{tld}")
                candidates.append(f"https://{s}{tld}")
        return candidates

    async def discover_website(self, company_name: str) -> Optional[str]:
        """Discover official website using domain candidate probing first, then Gemini search."""
        # 1. Probing domain candidates via fast HTTP HEAD/GET
        candidates = self.generate_domain_candidates(company_name)
        async with httpx.AsyncClient(timeout=4.0, follow_redirects=True, verify=False) as client:
            for cand in candidates:
                try:
                    resp = await client.head(cand, headers=self.http_headers)
                    if resp.status_code < 400:
                        discovered = str(resp.url)
                        logger.info("Discovered live website for '%s' via domain probe: %s", company_name, discovered)
                        return discovered
                except Exception:
                    pass

        # 2. Fallback to Gemini with Google Search tool
        return self.discover_website_via_gemini(company_name)

    def discover_website_via_gemini(self, company_name: str) -> Optional[str]:
        """Use Gemini with Google Search grounding to discover the official company website."""
        prompt = (
            f"Find the official website URL of the Indian company: '{company_name}' (commonly located in Coimbatore or Tamil Nadu, India). "
            f"Return ONLY a clean JSON object with keys: official_website (string or null) and confidence (high/medium/low)."
        )
        try:
            response = self.gemini_client.models.generate_content(
                model=settings.GEMINI_MODEL,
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
            discovered = data.get("official_website")
            if discovered and isinstance(discovered, str) and discovered.startswith("http"):
                logger.info("Discovered website for '%s' via Google Search: %s", company_name, discovered)
                return discovered
        except Exception as e:
            logger.debug("Website discovery error for %s: %s", company_name, e)
        return None

    async def fetch_company_web_content(self, base_url: str) -> Dict[str, Any]:
        """Fetch homepage and up to 2 subpages (about/products/contact) for comprehensive intelligence."""
        pages_content = []
        html_markup = ""
        domain = urlparse(base_url).netloc.lower().replace("www.", "")

        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, verify=False) as client:
            try:
                resp = await client.get(base_url, headers=self.http_headers)
                if resp.status_code == 200:
                    html_markup = resp.text
                    soup = BeautifulSoup(html_markup, "html.parser")

                    # Extract title & meta description
                    title = soup.title.get_text(strip=True) if soup.title else ""
                    meta_desc = ""
                    meta_tag = soup.find("meta", attrs={"name": "description"}) or soup.find("meta", property="og:description")
                    if meta_tag and meta_tag.get("content"):
                        meta_desc = str(meta_tag["content"]).strip()

                    for tag in soup(["script", "style", "svg", "noscript"]):
                        tag.decompose()
                    clean_text = soup.get_text(separator=" ", strip=True)
                    pages_content.append(f"PAGE: Homepage ({title})\nMeta: {meta_desc}\n{clean_text[:5000]}")

                    # Find about or products links
                    subpage_urls = []
                    for a in soup.find_all("a", href=True):
                        href = a["href"].strip()
                        full_sub = urljoin(base_url, href)
                        parsed_sub = urlparse(full_sub)
                        if parsed_sub.netloc.lower().replace("www.", "") == domain:
                            path_lower = parsed_sub.path.lower()
                            if any(k in path_lower for k in ["about", "product", "service", "company", "contact"]):
                                if full_sub not in subpage_urls and full_sub != base_url:
                                    subpage_urls.append(full_sub)
                                    if len(subpage_urls) >= 2:
                                        break

                    # Fetch subpages
                    for sub_url in subpage_urls:
                        try:
                            s_resp = await client.get(sub_url, headers=self.http_headers)
                            if s_resp.status_code == 200:
                                s_soup = BeautifulSoup(s_resp.text, "html.parser")
                                for tag in s_soup(["script", "style", "svg", "noscript"]):
                                    tag.decompose()
                                s_text = s_soup.get_text(separator=" ", strip=True)
                                pages_content.append(f"PAGE: {sub_url}\n{s_text[:3500]}")
                        except Exception:
                            pass
            except Exception as e:
                logger.debug("Failed fetching %s: %s", base_url, e)

        combined_text = "\n\n".join(pages_content)
        return {
            "html": html_markup,
            "text": combined_text[:12000],
            "domain": domain,
        }

    def extract_deterministic_intelligence(
        self, company_name: str, website_url: str, html_markup: str, text_content: str
    ) -> Dict[str, Any]:
        """Extract structured company intelligence deterministically from HTML and text without consuming LLM quota."""
        soup = BeautifulSoup(html_markup, "html.parser")
        title = soup.title.get_text(strip=True) if soup.title else company_name

        # 1. Overview description from meta tags or lead text
        desc = ""
        for meta_name in ["description", "og:description", "twitter:description"]:
            tag = soup.find("meta", attrs={"name": meta_name}) or soup.find("meta", property=meta_name)
            if tag and tag.get("content"):
                desc = str(tag["content"]).strip()
                break
        if not desc:
            for p in soup.find_all("p"):
                p_text = p.get_text(strip=True)
                if len(p_text) > 40 and not any(k in p_text.lower() for k in ["cookie", "javascript", "browser", "enable"]):
                    desc = p_text[:400]
                    break
        if not desc:
            desc = f"{company_name} is an established enterprise operating in India with operations published on {website_url}."

        # 2. Industry classification
        industry_keywords = {
            "manufacturing": ["manufacturing", "manufacturer", "factory", "machinery", "engineering", "pump", "casting", "foundry", "textile", "polymer", "metal", "tools", "automation", "equipment", "industrial", "cnc", "plastic", "tubes", "pipes", "gears", "valves", "fabrication", "rubber"],
            "hospitality": ["hotel", "resort", "restaurant", "catering", "hospitality", "dining", "bakery", "food service", "kitchen"],
            "agencies": ["agency", "consulting", "marketing", "media", "creative", "branding", "public relations", "advisory"],
            "education": ["school", "college", "university", "academy", "institute", "education", "learning", "students", "campus"],
            "healthcare": ["health", "hospital", "clinic", "medical", "pharma", "care", "wellness", "diagnostic", "eye care"],
            "it-saas": ["software", "cloud", "saas", "tech", "technology", "platform", "digital", "app", "systems", "cyber", "it solutions"],
            "logistics": ["logistics", "freight", "transport", "cargo", "warehouse", "supply chain", "shipping", "fleet"],
            "agri": ["agro", "agri", "agriculture", "farm", "crop", "fertilizer", "plantation", "seeds", "coconut", "grain"],
        }
        text_lower = (title + " " + desc + " " + text_content[:5000]).lower()
        best_ind = "manufacturing"
        max_matches = 0
        for ind, kw_list in industry_keywords.items():
            matches = sum(1 for kw in kw_list if kw in text_lower)
            if matches > max_matches:
                max_matches = matches
                best_ind = ind

        # 3. Products & Services extraction
        products = []
        seen_prods = set()
        for sec in soup.find_all(["section", "div", "ul"], class_=lambda c: c and any(k in str(c).lower() for k in ["product", "service", "offering", "solution", "portfolio"])):
            for item in sec.find_all(["li", "h3", "h4", "a"]):
                it_text = item.get_text(strip=True)
                if 3 < len(it_text) < 60 and it_text.lower() not in seen_prods:
                    if not any(k in it_text.lower() for k in ["menu", "home", "contact", "about", "read more", "view all", "click", "privacy", "terms"]):
                        products.append({"name": it_text, "category": best_ind.title()})
                        seen_prods.add(it_text.lower())
                        if len(products) >= 6:
                            break
            if len(products) >= 6:
                break

        # 4. Technologies & Standards extraction
        technologies = []
        seen_tech = set()
        search_corpus = f"{text_content} {soup.get_text(separator=' ', strip=True)}"
        tech_patterns = [
            r"\bISO\s*\d{4,5}(?::\d{4})?\b", r"\bNABL\b", r"\bCE\s*Mark\b", r"\bBIS\b", r"\bCNC\b", r"\bVMC\b",
            r"\bSCADA\b", r"\bPLC\b", r"\bCAD/?CAM\b", r"\bERP\b", r"\bSAP\b", r"\bIoT\b", r"\bIndustry\s*4\.0\b",
            r"\bAutomation\b", r"\bRobotic[s]?\b", r"\bLaser\s*Cutting\b", r"\bInjection\s*Moulding\b", r"\bExtrusion\b"
        ]
        for pat in tech_patterns:
            for t in re.findall(pat, search_corpus, re.IGNORECASE):
                clean_t = t.strip().upper()
                if clean_t not in seen_tech:
                    technologies.append({"technology_name": clean_t, "evidence_status": "publicly_documented"})
                    seen_tech.add(clean_t)

        # 5. Operations extraction
        operations = []
        seen_ops = set()
        op_candidates = [
            "Foundry", "Machining", "Casting", "Fabrication", "Assembly", "Testing & Inspection",
            "Packaging", "Quality Control", "Design & Engineering", "Heat Treatment", "Surface Coating", "Dispatch & Logistics"
        ]
        for op in op_candidates:
            if op.lower() in text_lower and op not in seen_ops:
                operations.append({"operation_name": op, "department": "Operations", "evidence_status": "publicly_documented"})
                seen_ops.add(op)

        # 6. Headquarters city detection
        city = "Coimbatore"
        for c_cand in ["Coimbatore", "Chennai", "Tirupur", "Salem", "Erode", "Hosur", "Bengaluru", "Bangalore", "Madurai", "Mumbai", "Delhi", "Hyderabad"]:
            if re.search(r"\b" + c_cand + r"\b", text_content[:5000], re.I):
                city = c_cand
                break

        return {
            "display_name": company_name,
            "legal_name": company_name,
            "description": desc[:500],
            "headquarters_city": city,
            "headquarters_state": "Tamil Nadu" if city in ["Coimbatore", "Chennai", "Tirupur", "Salem", "Erode", "Hosur", "Madurai"] else "India",
            "headquarters_country": "India",
            "primary_industry_slug": best_ind,
            "products": products[:6],
            "operations": operations[:6],
            "technologies": technologies[:6],
            "locations": [{"location_name": "Main Office", "city": city, "state": "Tamil Nadu", "country": "India"}],
            "aliases": [],
        }

    def extract_structured_intelligence(
        self, company_name: str, website_url: str, text_content: str, html_markup: str = ""
    ) -> Dict[str, Any]:
        """Prompt Gemini to extract structured facts, with seamless fallback to deterministic HTML parsing."""
        prompt = f"""You are an enterprise company intelligence extraction agent.
Analyze the following official website text for the company '{company_name}' ({website_url}) and extract structured business facts.
Strict rules:
1. Ground facts strictly in the text. If an attribute is unknown, return null.
2. Select the closest primary_industry_slug from: ['manufacturing', 'hospitality', 'agencies', 'education', 'healthcare', 'it-saas', 'logistics', 'agri', 'marketing', 'general'].
3. Return ONLY a valid JSON object matching the schema below (no code fences, no extra text):

{{
  "legal_name": "Full legal registered name or '{company_name}'",
  "display_name": "{company_name}",
  "description": "2-3 sentence overview of business and capabilities",
  "founded_year": 2000,
  "company_type": "Private Limited Company / Enterprise / LLP",
  "headquarters_city": "City name e.g. Coimbatore",
  "headquarters_state": "State name e.g. Tamil Nadu",
  "headquarters_country": "India",
  "primary_industry_slug": "manufacturing",
  "products": [
    {{"name": "Product or Service Name", "description": "Brief description", "category": "Product Category"}}
  ],
  "operations": [
    {{"operation_name": "Operational or manufacturing activity", "description": "Details", "department": "Production/Quality/Operations", "evidence_status": "publicly_documented"}}
  ],
  "technologies": [
    {{"technology_name": "Technology, machinery or standard", "description": "Usage details", "evidence_status": "publicly_documented"}}
  ],
  "locations": [
    {{"location_name": "Headquarters or Plant", "city": "City", "state": "State", "country": "India"}}
  ],
  "aliases": ["Known brand names or acronyms"]
}}

Website text:
{text_content}
"""
        try:
            response = self.gemini_client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=prompt,
            )
            text = (response.text or "").strip()
            if text.startswith("```"):
                text = text.split("\n", 1)[1].rsplit("\n", 1)[0]
            data = json.loads(text)
            return data
        except Exception as e:
            logger.info("Using deterministic extraction for '%s' (Gemini fallback: %s)", company_name, str(e)[:60])
            return self.extract_deterministic_intelligence(company_name, website_url, html_markup, text_content)

    async def process_single_company(self, company_entry: Dict[str, str]) -> Dict[str, Any]:
        """Process one company: resolve website, fetch content, extract logo, extract facts, and store in Supabase."""
        company_name = company_entry["name"]
        raw_website = company_entry.get("website", "")
        clean_url = self.clean_url(raw_website) if raw_website else None

        logger.info("Processing company: '%s' (Input website: %s)", company_name, clean_url)

        # Step 1: Website Verification or Discovery
        is_reachable = False
        if clean_url:
            is_reachable = await self.verify_website_reachable(clean_url)

        if not is_reachable:
            # Fallback to domain candidate probe and Gemini search discovery
            discovered_url = await self.discover_website(company_name)
            if discovered_url:
                clean_url = self.clean_url(discovered_url)
                if clean_url:
                    is_reachable = await self.verify_website_reachable(clean_url)

        # If still no reachable website found, record unverified company entry
        if not is_reachable or not clean_url:
            logger.warning("Unresolved website for '%s'", company_name)
            cid = ingestion_service.upsert_company(
                display_name=company_name,
                legal_name=company_name,
                website_url=None,
                website_domain=None,
                description=f"Official website could not be resolved from available sources.",
                verification_status="unverified",
                confidence_score=0.2,
            )
            # Default to general manufacturing industry link if possible
            ind_id = self.get_industry_id("manufacturing")
            if ind_id:
                ingestion_service.link_company_industry(cid, ind_id, is_primary=True, confidence_score=0.3)

            return {
                "status": "unresolved_website",
                "company_id": cid,
                "company_name": company_name,
                "website_url": None,
                "logo_stored": False,
            }

        # Step 2: Content Retrieval
        domain = urlparse(clean_url).netloc.lower().replace("www.", "")
        content_res = await self.fetch_company_web_content(clean_url)
        web_text = content_res.get("text", "")
        html_markup = content_res.get("html", "")

        # Step 3: Structured Intelligence via Gemini (with deterministic HTML fallback)
        facts = self.extract_structured_intelligence(company_name, clean_url, web_text, html_markup=html_markup)

        # Step 4: Upsert Company first to obtain company_id (required by source_domain_company_check)
        cid = ingestion_service.upsert_company(
            display_name=facts.get("display_name") or company_name,
            legal_name=facts.get("legal_name") or company_name,
            website_url=clean_url,
            website_domain=domain,
            description=facts.get("description"),
            founded_year=facts.get("founded_year") if isinstance(facts.get("founded_year"), int) else None,
            company_type=facts.get("company_type"),
            headquarters_city=facts.get("headquarters_city") or "Coimbatore",
            headquarters_state=facts.get("headquarters_state") or "Tamil Nadu",
            headquarters_country=facts.get("headquarters_country") or "India",
            verification_status="verified",
            confidence_score=0.9,
        )

        # Step 5: Record Source Document in Supabase with company_id
        source_doc_id = evidence_manager.record_source_document(
            domain="company",
            source_url=clean_url,
            title=f"{company_name} - Official Web Presence",
            source_type="website",
            company_id=cid,
            extracted_content=web_text[:15000],
            verification_status="verified",
            extraction_status="processed",
        )

        # Step 6: Logo Discovery and Storage
        logo_stored = False
        logo_path = None
        if html_markup:
            logo_candidates = logo_service.discover_logo_candidates(clean_url, html_markup)
            for cand_url in logo_candidates[:3]:
                val_img = await logo_service.fetch_and_validate_logo(cand_url)
                if val_img:
                    comp_slug = slugify(company_name)
                    storage_path = logo_service.upload_logo_to_storage(comp_slug, val_img)
                    if storage_path:
                        logo_stored = True
                        logo_path = storage_path
                        val_img["storage_path"] = storage_path
                        val_img["source_url"] = cand_url
                        ingestion_service.upsert_company_logo(
                            company_id=cid,
                            source_url=cand_url,
                            storage_path=storage_path,
                            mime_type=val_img["mime_type"],
                            image_hash=val_img["image_hash"],
                            verification_status="verified",
                        )
                        break

        # Link Industry
        ind_slug = facts.get("primary_industry_slug") or "manufacturing"
        if ind_slug not in VALID_INDUSTRY_SLUGS:
            ind_slug = "manufacturing"
        ind_id = self.get_industry_id(ind_slug)
        if ind_id:
            ingestion_service.link_company_industry(cid, ind_id, is_primary=True, confidence_score=0.9)

        # Store Aliases
        for alias in facts.get("aliases", []):
            if alias and alias.lower() != company_name.lower():
                ingestion_service.upsert_company_alias(cid, alias, alias_type="trade_name")

        # Store Products
        for prod in facts.get("products", []):
            p_name = prod.get("name")
            if p_name:
                ingestion_service.upsert_company_product(
                    company_id=cid,
                    name=p_name,
                    description=prod.get("description"),
                    category=prod.get("category"),
                    source_document_id=source_doc_id,
                )

        # Store Operations
        for op in facts.get("operations", []):
            op_name = op.get("operation_name")
            if op_name:
                ingestion_service.upsert_company_operation(
                    company_id=cid,
                    operation_name=op_name,
                    description=op.get("description"),
                    department=op.get("department"),
                    evidence_status="publicly_documented",
                    source_document_id=source_doc_id,
                )

        # Store Technologies
        for tech in facts.get("technologies", []):
            t_name = tech.get("technology_name")
            if t_name:
                ingestion_service.upsert_company_technology(
                    company_id=cid,
                    technology_name=t_name,
                    description=tech.get("description"),
                    evidence_status="publicly_documented",
                    source_document_id=source_doc_id,
                )

        logger.info(
            "Successfully ingested '%s' [ID: %s] | Products: %d | Ops: %d | Tech: %d | Logo: %s",
            company_name,
            cid,
            len(facts.get("products", [])),
            len(facts.get("operations", [])),
            len(facts.get("technologies", [])),
            logo_stored,
        )

        return {
            "status": "completed",
            "company_id": cid,
            "company_name": company_name,
            "website_url": clean_url,
            "domain": domain,
            "logo_stored": logo_stored,
            "logo_path": logo_path,
            "products_count": len(facts.get("products", [])),
            "operations_count": len(facts.get("operations", [])),
            "technologies_count": len(facts.get("technologies", [])),
        }

    async def run_pipeline(
        self,
        batch_size: Optional[int] = None,
        max_companies: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Execute the company research pipeline in controlled batches with resumability."""
        logger.info("Starting Pipeline B: Company Intelligence Research...")
        companies = self.load_master_list()
        checkpoint = self.load_checkpoint()

        total = len(companies)
        target_list = companies[:max_companies] if max_companies else companies
        logger.info("Loaded %d companies from master list (Processing target: %d)", total, len(target_list))

        processed_this_run = 0
        success_count = 0
        unresolved_count = 0
        failed_count = 0

        for idx, entry in enumerate(target_list):
            name = entry["name"]

            # Resumability check
            if name in checkpoint.get("completed", {}):
                continue

            try:
                res = await self.process_single_company(entry)
                st = res.get("status")

                if st == "completed":
                    checkpoint["completed"][name] = res
                    success_count += 1
                elif st == "unresolved_website":
                    checkpoint["unresolved_websites"][name] = res
                    checkpoint["completed"][name] = res  # Recorded in DB as unverified company
                    unresolved_count += 1
                else:
                    checkpoint["failed"][name] = res
                    failed_count += 1

            except Exception as e:
                logger.error("Error processing company '%s': %s", name, e)
                checkpoint["failed"][name] = {"error": str(e), "timestamp": datetime.now(timezone.utc).isoformat()}
                failed_count += 1

            processed_this_run += 1
            self.save_checkpoint(checkpoint)

            # Polite pacing to respect rate limits
            await asyncio.sleep(0.5)

            if batch_size and processed_this_run >= batch_size:
                logger.info("Reached batch size limit (%d). Pausing pipeline.", batch_size)
                break

        summary = {
            "total_master_list": total,
            "processed_this_run": processed_this_run,
            "total_completed": len(checkpoint.get("completed", {})),
            "total_unresolved_websites": len(checkpoint.get("unresolved_websites", {})),
            "total_failed": len(checkpoint.get("failed", {})),
            "checkpoint_file": str(self.checkpoint_path),
        }
        logger.info("Pipeline B run summary: %s", summary)
        return summary


company_researcher = CompanyResearcher()
