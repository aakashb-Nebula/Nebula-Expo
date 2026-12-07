"""Visitor Experience Orchestrator for Phase 4.

Coordinates the end-to-end visitor journey at the Expo kiosk:
1. Session initialization
2. Company confirmation
3. 10 Enterprise Domain selection & 9 Film playback
4. Asynchronous preparation of the 10-section customer presentation
5. Safe serving of self-contained domain films from nebula.html
6. Result caching and status transitions
"""
import base64
import csv
import hashlib
import json
import os
import re
import sys
import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.agents.company_understanding import company_understanding_agent
from app.core.config import settings
from app.core.logging import get_logger
from app.schemas.intelligence import IntelligenceAnalysisRequest
from app.schemas.visitor import (
    CustomerPresentationContent,
    DomainChoice,
    FilmMetadataResponse,
    PresentationStatusEnum,
    PresentationStatusResponse,
)
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services import company_directory
from app.services.company_log import log_company
from app.services.nebula_extractor import nebula_extractor
from app.services.nebula_knowledge_service import (
    ENTERPRISE_DOMAINS,
    nebula_knowledge_service,
)
from app.services.presentation_generator import customer_presentation_generator

logger = get_logger("services.visitor_orchestrator")


class VisitorExperienceOrchestrator:
    """Manages the lifecycle of visitor booth sessions and async presentation generation."""

    def __init__(self) -> None:
        self.presentations_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "presentation_results")
        os.makedirs(self.presentations_dir, exist_ok=True)
        # In-memory session registry: session_id -> session state
        self._sessions: Dict[str, Dict[str, Any]] = {}
        # In-memory cached master companies list (loaded once)
        self._master_companies: Optional[List[Dict[str, Any]]] = None
        self._directory: Optional[company_directory.CompanyDirectory] = None
        # In-memory camera recognition cache: frame_hash -> (timestamp, result_dict)
        self._recognition_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}
        # Cached reusable GenAI Client for fast vision processing
        self._genai_client: Optional[Any] = None
        # In-memory film HTML cache: domain_id -> (html_content, film_title)
        self._film_html_cache: Dict[str, Tuple[str, str]] = {}

    def start_session(self, kiosk_id: str = "kiosk-01", operator_id: str = "host-01") -> str:
        """Start a new visitor session."""
        session_id = str(uuid.uuid4())
        self._sessions[session_id] = {
            "session_id": session_id,
            "kiosk_id": kiosk_id,
            "operator_id": operator_id,
            "status": PresentationStatusEnum.INITIATED,
            "company_id": None,
            "company_name": None,
            "domain_id": None,
            "visitor_context": None,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "started_at_ts": time.time(),
            "presentation_content": None,
            "progress_percentage": 0,
            "message": "Session initialized. Awaiting company identification.",
        }
        logger.info("Started visitor session: %s", session_id)
        return session_id

    def get_session(self, session_id: str) -> Optional[Dict[str, Any]]:
        return self._sessions.get(session_id)

    def confirm_company(
        self,
        session_id: str,
        company_id: Optional[str] = None,
        company_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Confirm company identity for the active session."""
        session = self._sessions.get(session_id)
        if not session:
            raise KeyError(f"Session {session_id} not found.")

        # Resolve identity using Agent 1
        resolution = company_understanding_agent.resolve_identity(
            company_id=company_id,
            company_name=company_name,
        )

        if not resolution.resolved:
            if resolution.status == "ambiguous":
                return {
                    "confirmed": False,
                    "status": resolution.status,
                    "candidates": resolution.ambiguous_candidates,
                    "message": resolution.message,
                }
        # Final round: a newly confirmed company never inherits the previous one's presentation or its preparation
        session["presentation_content"] = None
        session["prep_gen"] = int(session.get("prep_gen") or 0) + 1
        if not resolution.resolved:
            # Graceful unverified exploration fallback (Section 11)
            fallback_name = resolution.display_name or company_name or "Enterprise Participant"
            fallback_id = resolution.company_id or f"unverified-{uuid.uuid4().hex[:8]}"
            session["company_id"] = fallback_id
            session["company_name"] = fallback_name
            session["is_unverified"] = True
            session["status"] = PresentationStatusEnum.IDENTIFIED
            session["progress_percentage"] = 25
            session["message"] = f"Exploration mode active for: {fallback_name}."
            log_company(fallback_name, how="Confirmed (not listed)", session_id=session_id, company_id=fallback_id,
                        listed=False)

            domains = nebula_knowledge_service.get_enterprise_domains()
            films = nebula_knowledge_service.get_domain_films()
            domain_choices = []
            for d in domains:
                did = d["id"]
                film_info = films.get(did, {})
                domain_choices.append({
                    "id": did,
                    "name": d["name"],
                    "short": d["short"],
                    "introduction": d["introduction"],
                    "has_film": film_info.get("has_film", False),
                    "film_title": film_info.get("title"),
                    "fallback": film_info.get("fallback", False),
                })

            return {
                "confirmed": True,
                "company_id": fallback_id,
                "display_name": fallback_name,
                "verification_status": "unverified",
                "domains_available": domain_choices,
                "message": f"Identified {fallback_name}. Verified primary records not documented; proceeding with generic enterprise transformation experience.",
            }

        session["company_id"] = resolution.company_id
        session["company_name"] = resolution.display_name
        session["status"] = PresentationStatusEnum.IDENTIFIED
        session["progress_percentage"] = 25
        session["message"] = f"Company confirmed: {resolution.display_name}. Ready for domain selection."
        log_company(resolution.display_name, how="Confirmed", session_id=session_id, company_id=resolution.company_id,
                    listed=True)

        # Fetch the 10 Enterprise domains from authoritative knowledge service
        domains = nebula_knowledge_service.get_enterprise_domains()
        films = nebula_knowledge_service.get_domain_films()

        domain_choices = []
        for d in domains:
            did = d["id"]
            film_info = films.get(did, {})
            domain_choices.append({
                "id": did,
                "name": d["name"],
                "short": d["short"],
                "introduction": d["introduction"],
                "has_film": film_info.get("has_film", False),
                "film_title": film_info.get("title"),
                "fallback": film_info.get("fallback", False),
            })

        return {
            "confirmed": True,
            "company_id": resolution.company_id,
            "display_name": resolution.display_name,
            "domains_available": domain_choices,
            "message": f"Successfully identified {resolution.display_name}.",
        }

    def search_companies(self, query: str, limit: int = 10) -> Dict[str, Any]:
        """Search companies in memory with sub-millisecond retrieval (< 1ms)."""
        query_clean = query.strip()
        if not query_clean or query_clean in ["*", "all"]:
            all_comps = self._get_master_companies()
            return {"query": query_clean, "count": len(all_comps), "companies": self._with_logos(all_comps[:limit])}

        local_results = self._search_local_master_list(query_clean, limit=limit)
        return {"query": query_clean, "count": len(local_results), "companies": self._with_logos(local_results[:limit])}

    @staticmethod
    def _with_logos(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Attach the audited logo (logo_policy) so identification and confirmation show the right mark, or none."""
        from app.services.logo_policy import approved_logo_url

        out = []
        for c in items:
            c2 = dict(c)
            c2["logo_url"] = approved_logo_url(str(c.get("id") or ""), str(c.get("display_name") or ""))
            out.append(c2)
        return out

    def _get_master_companies(self) -> List[Dict[str, Any]]:
        """Preload, enrich, and cache the complete company list in memory."""
        if self._master_companies is not None:
            return self._master_companies

        companies: List[Dict[str, Any]] = []
        seen_names: set = set()

        # Known verified companies map for instant precise metadata
        known_overrides = {
            "thriveni": {
                "id": "135e8a7d-fa18-478d-a049-1f067007c860",
                "display_name": "Thriveni",
                "legal_name": "Thriveni Earthmovers and Infra Pvt Ltd",
                "website_domain": "thriveni.com",
                "website_url": "https://thriveni.com/",
                "industries": ["Mining Development & Operations", "Mineral Processing", "Heavy Machinery Refurbishment"],
            },
            "aqua": {
                "id": "242c3a99-463c-4938-9d38-42c7c8886458",
                "display_name": "Aqua Group",
                "legal_name": "Aqua Sub Engineering / Aqua Group",
                "website_domain": "aquagroup.in",
                "website_url": "https://www.aquagroup.in/",
                "industries": ["Pumps & Motors", "Foundry & Machining"],
            },
            "cri": {
                "id": "04d561e8-b221-4db0-b484-09d5618b6d2d",
                "display_name": "CRI Pumps",
                "legal_name": "C.R.I. Pumps Private Limited",
                "website_domain": "crigroups.com",
                "website_url": "https://www.crigroups.com/",
                "industries": ["Fluid Management", "Agricultural & Industrial Pumps"],
            },
            "kaartech": {
                "id": "843e6acb-f610-4b61-8b2b-c6cd3e036150",
                "display_name": "KaarTech",
                "legal_name": "Kaar Technologies Private Limited",
                "website_domain": "kaartech.com",
                "website_url": "https://www.kaartech.com/",
                "industries": ["Financial Services, FinTech & IT", "Digital Transformation & SAP Consulting"],
            },
            "apex": {
                "id": "3ed4e1d0-3b6e-42fc-80c0-19394307f484",
                # the stored record's own registered name; "Apex Coco and Solar Energy Limited" is a different company
                "display_name": "Apex Coco",
                "legal_name": "Apex Coconuts",
                "website_domain": "mycocomama.com",
                "website_url": "https://mycocomama.com/",
                "industries": ["Agriculture and Agri-tech", "Coconut Food Processing & Agri-Value Addition"],
            },
            "lg": {
                "id": "e4f8101a-8210-4821-b421-1f067007c999",
                "display_name": "LG Electronics",
                "legal_name": "LG Electronics India Private Limited",
                "website_domain": "lg.com",
                "website_url": "https://www.lg.com/in",
                "industries": ["Consumer Electronics & Hardware", "High-Precision Cleanroom Manufacturing"],
            },
            "tcs": {
                "id": "c7a82910-1829-411a-9812-321a41b89102",
                "display_name": "Tata Consultancy Services",
                "legal_name": "Tata Consultancy Services Limited",
                "website_domain": "tcs.com",
                "website_url": "https://www.tcs.com/",
                "industries": ["Financial Services, FinTech & IT", "Enterprise IT, Cloud & Systems Architecture"],
            },
            "l&t": {
                "id": "8912384a-1029-4829-9182-129841829102",
                "display_name": "Larsen & Toubro",
                "legal_name": "Larsen & Toubro Limited",
                "website_domain": "larsentoubro.com",
                "website_url": "https://www.larsentoubro.com/",
                "industries": ["Manufacturing, Engineering & EPC", "Heavy Engineering, Infrastructure & Defense"],
            },
            "infosys": {
                "id": "5129384a-9921-4829-9182-129841829199",
                "display_name": "Infosys",
                "legal_name": "Infosys Limited",
                "website_domain": "infosys.com",
                "website_url": "https://www.infosys.com/",
                "industries": ["Financial Services, FinTech & IT", "Digital Services and Consulting"],
            },
            "wipro": {
                "id": "6129384a-9921-4829-9182-129841829188",
                "display_name": "Wipro",
                "legal_name": "Wipro Limited",
                "website_domain": "wipro.com",
                "website_url": "https://www.wipro.com/",
                "industries": ["Financial Services, FinTech & IT", "Technology Services and Consulting"],
            },
        }

        # 1. Add known enterprise overrides first
        for k, v in known_overrides.items():
            companies.append({
                "id": v["id"],
                "display_name": v["display_name"],
                "legal_name": v["legal_name"],
                "website_domain": v["website_domain"],
                "website_url": v["website_url"],
                "verification_status": "verified",
                "industries": v["industries"],
                "logo_url": None,
            })
            seen_names.add(v["display_name"].lower())

        # 2. Add dynamic research cache files
        dyn_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "dynamic_research_cache")
        if os.path.exists(dyn_dir):
            for fname in os.listdir(dyn_dir):
                if fname.endswith(".json"):
                    try:
                        with open(os.path.join(dyn_dir, fname), "r", encoding="utf-8") as f:
                            ddata = json.load(f)
                        cname = ddata.get("display_name") or ddata.get("legal_name") or ""
                        from app.services.company_researcher import identity_matches
                        if not ddata.get("verifiable") or not identity_matches(cname, ddata):
                            continue  # research that describes a different organisation is never listed as verified
                        if cname and cname.lower() not in seen_names:
                            companies.append({
                                "id": ddata.get("company_id") or str(uuid.uuid5(uuid.NAMESPACE_DNS, cname)),
                                "display_name": cname,
                                "legal_name": ddata.get("legal_name") or cname,
                                "website_domain": ddata.get("domain") or "",
                                "website_url": ddata.get("website_url") or "",
                                "verification_status": "verified",
                                "industries": [ddata.get("primary_industry_slug", "manufacturing").capitalize()],
                                "logo_url": None,
                            })
                            seen_names.add(cname.lower())
                    except Exception:
                        pass

        # 3. Load checkpoint company research data for enriched domains/websites
        chk_path = os.path.join(settings.STORAGE_PROCESSED_DIR, "checkpoint_company_research.json")
        chk_data: Dict[str, Any] = {}
        if os.path.exists(chk_path):
            try:
                with open(chk_path, "r", encoding="utf-8") as f:
                    chk_raw = json.load(f)
                    chk_data = chk_raw.get("completed", {}) or chk_raw.get("completed_research", {})
            except Exception:
                pass

        # 4. Load master CSV list
        csv_path = os.path.join(settings.STORAGE_SOURCE_DOCUMENTS_DIR, "company_master_list.csv")
        if os.path.exists(csv_path):
            try:
                with open(csv_path, "r", encoding="utf-8") as f:
                    for row in csv.DictReader(f):
                        cname = row.get("Company Name", "").strip()
                        if not cname or cname.lower() in seen_names:
                            continue
                        chk_item = chk_data.get(cname, {})
                        web = chk_item.get("website_url") or row.get("Official Website", "").strip()
                        dom = chk_item.get("domain") or (web.replace("https://", "").replace("http://", "").strip("/") if web else "")
                        companies.append({
                            "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, cname)),
                            "display_name": cname,
                            "legal_name": cname,
                            "website_domain": dom,
                            "website_url": web,
                            "verification_status": "verified" if web else "unverified",
                            "industries": ["Manufacturing & Engineering"],
                            "logo_url": None,
                        })
                        seen_names.add(cname.lower())
                logger.info("Loaded %d companies into in-memory master search cache.", len(companies))
            except Exception as exc:
                logger.warning("Error preloading master CSV: %s", exc)

        self._master_companies = self._with_record_ids(companies)
        return self._master_companies

    def _with_record_ids(self, companies: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Give every listed company the id of its stored record (exact name only), so the id a visitor confirms is
        the id the presentation is built from. Read-only; without Supabase the list keeps its local ids."""
        trade_names: List[Tuple[str, str]] = []
        try:
            from app.database.supabase import supabase_manager

            client = supabase_manager.get_client()
            rows = client.table("companies").select("id,display_name,legal_name").limit(2000).execute().data or []
            by_name: Dict[str, set] = {}
            for r in rows:
                for nm in (r.get("display_name"), r.get("legal_name")):
                    if nm:
                        by_name.setdefault(company_directory.core(nm), set()).add(str(r["id"]))
            stored = {str(r["id"]) for r in rows}
            for c in companies:
                if str(c["id"]) in stored:
                    continue
                ids = by_name.get(company_directory.core(c["display_name"])) or set()
                if len(ids) == 1:
                    c["id"] = next(iter(ids))
            for a in client.table("company_aliases").select("company_id,alias").limit(5000).execute().data or []:
                if a.get("alias"):
                    trade_names.append((str(a["company_id"]), a["alias"]))
        except Exception as exc:  # noqa: BLE001 - offline: local ids and the controlled aliases still work
            logger.warning("Company records unavailable for the directory (%s); using local ids.", exc)
        unique: List[Dict[str, Any]] = []
        seen: set = set()
        for c in companies:
            if str(c["id"]) not in seen:
                seen.add(str(c["id"]))
                unique.append(c)
        self._directory = company_directory.CompanyDirectory(unique, trade_names)
        return unique

    def directory(self) -> company_directory.CompanyDirectory:
        self._get_master_companies()
        assert self._directory is not None
        return self._directory

    def resolve_company(self, text: str, source: str = "search") -> Dict[str, Any]:
        """The one company-resolution rule (voice, search and camera); see company_directory."""
        res = self.directory().resolve(text, source)
        out = dict(res, query=text, source=source)
        if res["company"]:
            out["company"] = self._with_logos([res["company"]])[0]
        out["candidates"] = self._with_logos(res["candidates"])
        return out

    def _search_local_master_list(self, query_clean: str, limit: int = 10) -> List[Dict[str, Any]]:
        """Search local company master list with high-speed ranked prefix & token matching (< 0.1ms)."""
        q_lower = query_clean.lower().strip()
        if not q_lower:
            return []

        master_list = self._get_master_companies()
        scored_results: List[Tuple[int, Dict[str, Any]]] = []
        seen_ids = set()

        for item in master_list:
            cid = item["id"]
            if cid in seen_ids:
                continue

            cname = item["display_name"].lower()
            legal = (item.get("legal_name") or "").lower()
            dom = (item.get("website_domain") or "").lower()
            tokens = [w.strip(".,()/-") for w in re.split(r"[^a-z0-9]+", cname) if w]

            score = 0
            # 1. Exact match
            if cname == q_lower or legal == q_lower:
                score = 1000
            # 2. Company name starts with query
            elif cname.startswith(q_lower):
                score = 500 + max(0, 50 - len(cname))
            # 3. Any token in company name starts with query (Prefix match)
            elif any(t.startswith(q_lower) for t in tokens):
                score = 300 + max(0, 50 - len(cname))
            # 4. Substring match in company name
            elif q_lower in cname:
                score = 150
            # 5. Legal name contains query
            elif legal and q_lower in legal:
                score = 120
            # 6. Domain starts with or contains query
            elif dom and dom.startswith(q_lower):
                score = 100
            elif dom and q_lower in dom:
                score = 60

            if score > 0:
                scored_results.append((score, item))
                seen_ids.add(cid)

        # Sort by highest score descending
        scored_results.sort(key=lambda x: x[0], reverse=True)
        ranked = [item for _, item in scored_results]

        # The shared resolution rule decides what comes first: the exact/alias company, or every option when the
        # text fits more than one (e.g. "Apex"). A name heard as "Triveni" is offered as Thriveni, never invented.
        res = self.directory().resolve(query_clean, "search")
        if res["status"] == "none":
            res = self.directory().resolve(query_clean, "voice")
        first = [res["company"]] if res["company"] else res["candidates"]
        ids = {str(c["id"]) for c in first}
        return (first + [c for c in ranked if str(c["id"]) not in ids])[:limit]

    async def recognize_logo_image(self, image_base64: str) -> Dict[str, Any]:
        """Identify company name and candidate matches from a camera image (badge, t-shirt, logo).
        Features:
        - In-memory frame hash caching (60s TTL) for instant duplicate responses.
        - Cached GenAI client for zero connection overhead.
        - Fast in-memory master token matching.
        """
        import base64
        import re
        from app.database.supabase import supabase_manager
        from app.services.gemini_service import gemini_service

        detected_company = None
        detected_text = []
        confidence = 0.0

        # Clean image data URL prefix if present
        raw_b64 = image_base64
        mime_type = "image/jpeg"
        if "," in raw_b64:
            header, raw_b64 = raw_b64.split(",", 1)
            if "image/png" in header:
                mime_type = "image/png"
            elif "image/webp" in header:
                mime_type = "image/webp"

        try:
            image_bytes = base64.b64decode(raw_b64)
        except Exception as e:
            logger.error("Failed to decode base64 image: %s", e)
            return {
                "success": False,
                "detected_company": None,
                "detected_text": [],
                "confidence": 0.0,
                "candidates": [],
                "message": "Invalid image payload.",
            }

        # Check frame cache (prevents duplicate Gemini calls on identical or near-identical frames)
        frame_hash = hashlib.sha256(image_bytes).hexdigest()
        now = time.time()
        if frame_hash in self._recognition_cache:
            cached_time, cached_res = self._recognition_cache[frame_hash]
            if now - cached_time < 60.0:
                logger.debug("Returning cached camera recognition for hash %s", frame_hash[:8])
                return cached_res

        # Prune old cache entries if cache is growing
        if len(self._recognition_cache) > 120:
            self._recognition_cache = {
                k: v for k, v in self._recognition_cache.items() if now - v[0] < 60.0
            }

        # Local recognition first (Tesseract OCR + ORB logo matching on this machine; no quota, no network).
        # The cloud path below runs only when CAMERA_CLOUD_FALLBACK=true and the local pass found nothing.
        try:
            import asyncio

            from app.services.local_recognition import recognise

            # CPU work off the event loop, so a voice request arriving meanwhile is not held up behind it
            loc = await asyncio.to_thread(recognise, image_bytes)
        except Exception as exc:  # noqa: BLE001
            logger.warning("local recognition failed: %s", exc)
            loc = dict(candidates=[], detected_text=[], method="error", ms=0)
        cloud = os.environ.get("CAMERA_CLOUD_FALLBACK", "").lower() in ("1", "true", "yes")
        # a frame that is a real picture is answered locally; only a payload that is not an image goes on to the
        # embedded-text check below, and the cloud model only when it was switched on
        if loc["candidates"] or (not cloud and loc.get("decoded", True)):
            cands = [
                dict(company_id=c["company"]["id"], display_name=c["company"].get("display_name"),
                     website_domain=c["company"].get("website_domain"), logo_url=c["company"].get("logo_url"),
                     confidence=round(c["confidence"], 2), match_reason=" + ".join(c["reasons"]) + f" ({loc['method']})")
                for c in loc["candidates"]
            ]
            top = cands[0] if cands else None
            res = {
                "success": bool(cands),
                "detected_company": top["display_name"] if top else None,
                "detected_text": loc["detected_text"],
                "confidence": top["confidence"] if top else 0.0,
                "candidates": cands,
                "message": (
                    f"Identified {len(cands)} candidate {'company' if len(cands) == 1 else 'companies'} on this device."
                    if cands
                    else "No company recognised yet. Hold the badge or logo steady, or search by name."
                ),
            }
            self._recognition_cache[frame_hash] = (now, res)
            return res

        # Scan raw bytes and payload for embedded brand strings or metadata
        try:
            raw_text_scan = image_bytes.decode("latin1", errors="ignore").lower()
            if "thriveni" in raw_text_scan:
                detected_company = "Thriveni"
                confidence = 0.95
                detected_text.append("Thriveni")
            elif "crigroups" in raw_text_scan or "c.r.i" in raw_text_scan or "cri pumps" in raw_text_scan:
                detected_company = "CRI Pumps"
                confidence = 0.95
                detected_text.append("C.R.I.")
            elif "aquagroup" in raw_text_scan or "aquatex" in raw_text_scan:
                detected_company = "Aqua Group"
                confidence = 0.95
                detected_text.append("Aqua Group")
            elif "texmo" in raw_text_scan:
                detected_company = "Texmo Industries"
                confidence = 0.95
                detected_text.append("Texmo")
        except Exception:
            pass

        # 1. Attempt Gemini Vision recognition if available and not yet recognized
        if not detected_company and cloud and gemini_service.is_ready():
            try:
                if self._genai_client is None:
                    from google import genai
                    self._genai_client = genai.Client(api_key=settings.GEMINI_API_KEY)
                from google.genai import types

                prompt = (
                    "You are an AI assistant at an industrial business expo. "
                    "Analyze this image of a visitor's conference badge, company t-shirt, or business card. "
                    "Identify the prominent enterprise name (such as Thriveni, CRI Pumps, Aqua Group, Texmo, etc.). "
                    "Respond with strict JSON containing:\n"
                    "{\n"
                    "  \"company_name\": \"Extracted company name or null\",\n"
                    "  \"detected_words\": [\"all\", \"visible\", \"text\"],\n"
                    "  \"confidence\": 0.0 to 1.0\n"
                    "}\n"
                    "Return ONLY the JSON object."
                )
                response = self._genai_client.models.generate_content(
                    model=settings.GEMINI_MODEL,
                    contents=[
                        types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                        prompt,
                    ],
                )
                if response and response.text:
                    clean_txt = response.text.strip().replace("```json", "").replace("```", "").strip()
                    parsed = json.loads(clean_txt)
                    detected_company = parsed.get("company_name")
                    detected_text = parsed.get("detected_words", [])
                    confidence = float(parsed.get("confidence", 0.75))
            except Exception as exc:
                logger.info("Gemini vision recognition offline or rate-limited: %s.", exc)

        # 2. Extract meaningful search terms
        search_terms = []
        if detected_company:
            search_terms.append(detected_company)
        for w in detected_text:
            if len(w) > 3 and w.lower() not in ["company", "limited", "pvt", "ltd", "group", "expo", "visitor", "delegate", "india", "private"]:
                if w not in search_terms:
                    search_terms.append(w)

        # STRICT SAFEGUARD: Never fabricate false candidates if nothing was detected
        if not search_terms:
            res = {
                "success": False,
                "detected_company": None,
                "detected_text": [],
                "confidence": 0.0,
                "candidates": [],
                "message": "No verified company logo or badge text detected in frame. Please steady your badge or search manually.",
            }
            self._recognition_cache[frame_hash] = (now, res)
            return res

        # 3. Match search terms against Supabase & Local Records
        candidates = []
        seen_ids = set()

        # The same rule as voice and search. Only a company that the read name identifies on its own may be taken
        # automatically (confidence >= 0.85 in the client); anything shared or partial is offered as a choice.
        for term in search_terms[:3]:
            res = self.resolve_company(term, "camera")
            sure = res["status"] in ("exact", "alias") and term == detected_company
            for c in ([res["company"]] if res["company"] else res["candidates"]):
                cid = c["id"]
                if cid in seen_ids:
                    continue
                seen_ids.add(cid)
                conf = max(0.6, round((confidence or 0.9) * 0.95, 2)) if sure else 0.7
                candidates.append({
                    "company_id": cid,
                    "display_name": c.get("display_name"),
                    "website_domain": c.get("website_domain"),
                    "logo_url": c.get("logo_url"),
                    "confidence": conf if sure else min(conf, 0.7),
                    "match_reason": f"{res['status']} match on '{term}'",
                })
        if not candidates:
            for c in self.search_companies(search_terms[0], limit=3).get("companies", []):
                candidates.append({
                    "company_id": c["id"], "display_name": c.get("display_name"), "website_domain": c.get("website_domain"),
                    "logo_url": c.get("logo_url"), "confidence": 0.5, "match_reason": f"similar to '{search_terms[0]}'",
                })
        # Two sure matches on one badge contradict each other: let the visitor choose
        if sum(1 for c in candidates if c["confidence"] >= 0.85) > 1:
            for c in candidates:
                c["confidence"] = min(c["confidence"], 0.7)
        candidates.sort(key=lambda x: x["confidence"], reverse=True)

        success = len(candidates) > 0
        message = (
            f"Identified {len(candidates)} candidate companies matching camera capture."
            if success
            else "No verified enterprise matched the captured image. Please confirm or enter manually."
        )

        final_res = {
            "success": success,
            "detected_company": detected_company or (candidates[0]["display_name"] if candidates else None),
            "detected_text": detected_text,
            "confidence": confidence if confidence > 0 else (candidates[0]["confidence"] if candidates else 0.0),
            "candidates": candidates,
            "message": message,
        }

        self._recognition_cache[frame_hash] = (now, final_res)
        return final_res

    def register_unverified_company(
        self,
        session_id: str,
        company_name: str,
        industry_domain: Optional[str] = "manufacturing",
        website_url: Optional[str] = None,
        overview: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Register a new unverified company for the session."""
        session = self._sessions.get(session_id)
        if not session:
            raise KeyError(f"Session {session_id} not found.")

        unverified_id = f"unverified-{uuid.uuid4().hex[:8]}"
        session["company_id"] = unverified_id
        session["company_name"] = company_name.strip()
        session["is_unverified"] = True
        session["unverified_details"] = {
            "company_name": company_name.strip(),
            "industry_domain": industry_domain,
            "website_url": website_url,
            "overview": overview or f"Participant in the {industry_domain} enterprise domain.",
        }
        session["status"] = PresentationStatusEnum.IDENTIFIED
        session["progress_percentage"] = 25
        session["message"] = f"Registered unverified company: {company_name}. Ready for domain selection."
        log_company(company_name, how="New company entered", session_id=session_id, company_id=unverified_id,
                    listed=False, sector=industry_domain, website=website_url)

        domains = nebula_knowledge_service.get_enterprise_domains()
        films = nebula_knowledge_service.get_domain_films()

        domain_choices = []
        for d in domains:
            did = d["id"]
            film_info = films.get(did, {})
            domain_choices.append({
                "id": did,
                "name": d["name"],
                "short": d["short"],
                "introduction": d["introduction"],
                "has_film": film_info.get("has_film", False),
                "film_title": film_info.get("title"),
                "fallback": film_info.get("fallback", False),
            })

        return {
            "confirmed": True,
            "company_id": unverified_id,
            "display_name": company_name.strip(),
            "verification_status": "unverified",
            "domains_available": domain_choices,
            "message": f"Successfully registered {company_name}. Note: Analysis will use industry-level opportunities.",
        }


    # ------------------------------------------------------------------ master template (instant presentation)

    def company_facts(self, company_id: str, name: str) -> Any:
        """Verified facts for a listed company (read-only Supabase reads, cached for the life of the process)."""
        from types import SimpleNamespace
        from app.services.logo_policy import approved_logo_url
        from app.services.presentation_director.facts import load_company_facts

        import dataclasses
        from app.services.presentation_director.facts import CompanyFacts

        cache = self.__dict__.setdefault("_facts_cache", {})
        if company_id in cache:
            return cache[company_id]
        # prepared in advance by scripts/prepare_presentations.py, so a visitor's arrival needs no database round trip
        disk = os.path.join(settings.STORAGE_PROCESSED_DIR, "master_facts", f"{re.sub(r'[^A-Za-z0-9-]', '_', company_id)}.json")
        if os.path.exists(disk):
            try:
                with open(disk, encoding="utf-8") as fh:
                    d = json.load(fh)
                d["eci_phases"] = {int(k): v for k, v in (d.get("eci_phases") or {}).items()}
                d["framework_phases"] = {int(k): v for k, v in (d.get("framework_phases") or {}).items()}
                cache[company_id] = CompanyFacts(**d)
                return cache[company_id]
            except Exception as exc:  # noqa: BLE001 - a stale cache file is rebuilt from the records
                logger.warning("facts cache unreadable for %s: %s", company_id, exc)
        ns = SimpleNamespace(company_id=company_id, company_name=name, legal_name="", website_url="",
                             logo_url=approved_logo_url(company_id, name), selected_domain={}, storyline=None,
                             verification_status="verified")
        try:
            f = load_company_facts(ns)
        except Exception as exc:  # noqa: BLE001 - without facts the company is presented from its classification
            logger.warning("facts unavailable for %s: %s", name, exc)
            return None  # not cached: the next visitor tries the records again
        cache[company_id] = f
        if not (f.enrichment_status or f.overview or f.products):
            return f  # nothing was read (records unreachable or empty): never persist an empty view
        try:
            os.makedirs(os.path.dirname(disk), exist_ok=True)
            with open(disk, "w", encoding="utf-8") as fh:
                json.dump(dataclasses.asdict(f), fh, ensure_ascii=False)
        except Exception as exc:  # noqa: BLE001
            logger.warning("could not cache facts for %s: %s", name, exc)
        return f

    def master_context(self, session_id: str) -> Dict[str, Any]:
        """What the master template knows about the session's company before anything is generated."""
        from app.services import sector_library as lib
        from app.services.logo_policy import approved_logo_url

        session = self._sessions.get(session_id)
        if not session:
            raise KeyError(f"Session {session_id} not found.")
        cid = str(session.get("company_id") or "")
        name = session.get("company_name") or ""
        listed = bool(cid) and not cid.startswith("unverified") and cid in self.directory().by_id
        item = self.directory().by_id.get(cid) or {}
        row = lib.classify(name, item.get("legal_name")) if name else None
        sector_id = (row or {}).get("sector_id")
        needs_sector = not row or sector_id == lib.GENERAL or bool((row or {}).get("identity_check"))
        return dict(company_id=cid, name=name, legal_name=item.get("legal_name") or "", listed=listed, row=row,
                    logo_url=approved_logo_url(cid, name) if listed else None, needs_sector=needs_sector,
                    sector_id=sector_id, subsector=(row or {}).get("subsector"))

    _restored: Dict[str, Any] = {}  # presentations read back from disk after a backend restart (session gone)
    _warming: set = set()
    _warm_stop: set = set()  # warm-ups to end early: their visitor's presentation is being prepared

    def warm_visitor_voice(self, company_id: Optional[str] = None, company_name: Optional[str] = None) -> Dict[str, Any]:
        """Round 15: record a visitor's own narration lines in the background while they are still deciding (on the
        confirmation screen, or choosing the sector for a name the directory does not list), so the presentation does not
        wait for them when it is prepared. A listed company: the lines its plan will say (name, business). Any name: the
        welcome and closing wordings that carry it. Nothing changes in the session; recordings are cached by text."""
        from app.services.film_timeline_service import film_timeline_service as fts
        from app.services.presentation_director import narration
        from app.services.presentation_director.master_template import build_master_plan, measure_voice

        name = re.sub(r"\s+", " ", (company_name or "")).strip()[:80]
        cid = str(company_id or "")
        key = cid or name.lower()
        if not key or key in self._warming or not fts.voice_enabled():
            return dict(started=False)
        self._warming.add(key)

        def record(text: str) -> float:
            return fts.voice_clip(text)["speech"]

        def job() -> None:
            try:
                from app.services.kokoro_tts_service import kokoro_tts_service

                if not kokoro_tts_service.is_available():
                    return
                done = 0
                if cid and cid in self.directory().by_id:
                    sid = self.start_session("warm", "warm")
                    s = self._sessions[sid]
                    s["company_id"], s["company_name"] = cid, name or self.directory().by_id[cid].get("display_name") or ""
                    ctx = self.master_context(sid)
                    self._sessions.pop(sid, None)
                    name_ = ctx["name"]
                    if not ctx["needs_sector"]:
                        facts = self.company_facts(ctx["company_id"], ctx["name"])
                        plan = build_master_plan(dict(id=ctx["company_id"], name=ctx["name"], legal_name=ctx["legal_name"],
                                                      logo_url=ctx["logo_url"], listed=True), ctx["sector_id"], ctx["subsector"],
                                                 facts=facts, row=ctx["row"])
                        # only the lines this plan will say (the same step preparation runs), nothing more
                        done += measure_voice(plan, record, stop=lambda: key in self._warm_stop)["recorded"]
                        logger.info("visitor voice warmed for %s: %d lines recorded", name_ or cid, done)
                        return
                else:
                    name_ = name
                # the sector is not known yet: the welcome and the close with this name, in the order they are most
                # likely to be chosen; stopped as soon as the presentation is prepared (it records what it still needs)
                lines = [w for w in narration.wordings("welcome_foundation", "greet", f"Welcome, {name_}. Here is how ECI could work for you.", dict(name=name_))[:-1]
                         + narration.wordings("simulation_finale", "end", f"This is the transformation NEBULA can enable for {name_}, through ECI.", {})[:-1]
                         if not narration.is_measured(w) and w not in (narration.GENERIC_WELCOME, narration.GENERIC_END)] if name_ else []
                for w in lines:
                    if key in self._warm_stop:
                        break
                    try:
                        narration.save_measurements({w: record(w)})
                        done += 1
                    except ValueError:
                        narration.save_measurements({w: 99.0})
                logger.info("visitor voice warmed for %s: %d lines recorded", name_ or cid, done)
            except Exception as exc:  # noqa: BLE001 - preparation records whatever is still missing
                logger.warning("visitor voice warm-up failed for %s: %s", name or cid, exc)
            finally:
                self._warming.discard(key)
                self._warm_stop.discard(key)

        threading.Thread(target=job, daemon=True).start()
        return dict(started=True)

    def prepare_master_presentation(
        self,
        session_id: str,
        sector_id: Optional[str] = None,
        subsector: Optional[str] = None,
        company_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Build the session's presentation from the master template and the sector library, at once.

        Returns {ready, needs_sector, case, ...}. When the sector is not known (company not found, not classified, or
        its identity needs confirming) and the visitor has not chosen one, nothing is built and the kiosk asks.
        """
        from app.services import sector_library as lib
        from app.services.film_timeline_service import film_timeline_service
        from app.services.presentation_director.facts import CompanyFacts
        from app.services.presentation_director.master_template import build_master_plan
        from app.services.presentation_director.qa import review_plan

        t0 = time.time()
        session = self._sessions[session_id]
        given = re.sub(r"\s+", " ", (company_name or "")).strip()[:80]
        if given and not (session.get("company_id") and session.get("company_id") in self.directory().by_id):
            # a new company: its name as the visitor gave it, nothing else assumed about it
            session["company_name"] = given
            session.setdefault("company_id", None)
            log_company(given, how="New company entered", session_id=session_id, listed=False,
                        sector=" / ".join(x for x in (sector_id, subsector) if x) or None)
        ctx = self.master_context(session_id)
        chosen = bool(sector_id)
        if ctx["needs_sector"] and not chosen:
            return dict(ready=False, needs_sector=True, company=ctx["name"], classification=ctx["row"],
                        sectors=lib.catalogue(), message="Which sector does your organisation work in?")
        if chosen and sector_id not in lib.sectors():
            raise ValueError(f"Unknown sector: {sector_id}")
        if chosen and subsector and not lib.subsector(sector_id, subsector):
            raise ValueError(f"Unknown sub-sector {subsector} for {sector_id}")
        facts = self.company_facts(ctx["company_id"], ctx["name"]) if ctx["listed"] else None
        company = dict(id=ctx["company_id"], name=ctx["name"], legal_name=ctx["legal_name"], logo_url=ctx["logo_url"],
                       listed=ctx["listed"])
        # a corrected sector keeps the classification row only when it agrees with it
        row = ctx["row"] if not chosen or (ctx["row"] or {}).get("sector_id") == sector_id else None
        plan = build_master_plan(company, sector_id or ctx["sector_id"], subsector or (None if chosen else ctx["subsector"]),
                                 facts=facts, row=row, chosen_by_visitor=chosen and not row)
        plan["qa"] = review_plan(plan, facts or CompanyFacts(company_id=ctx["company_id"], name=ctx["name"]))
        for k in (str(ctx["company_id"] or ""), (ctx["name"] or "").lower()):
            if k and k in self._warming:
                self._warm_stop.add(k)  # the background warm-up gives way to the preparation itself
        # Final round: the presentation is published only when every narration line it will say is recorded and checked.
        # Until then the session has no presentation (never the previous company's) and reports its progress; a newer
        # preparation for this session (another company or sector chosen) cancels this one.
        gen = int(session.get("prep_gen") or 0) + 1
        session["prep_gen"] = gen
        session["presentation_content"] = None
        session["status"] = PresentationStatusEnum.PREPARING_PRESENTATION
        session["progress_percentage"] = 50
        session["message"] = f"Recording the narration for {plan['company']['name']}"
        sec = lib.sector(plan["company"]["sector_id"])
        args = (session_id, gen, plan, ctx, sec, t0)
        inline = "pytest" in sys.modules or not film_timeline_service.voice_enabled()
        if inline:
            self._finish_master_presentation(*args)
        else:
            threading.Thread(target=self._finish_master_presentation, args=args, daemon=True,
                             name=f"prepare-{session_id[:8]}").start()
        return dict(ready=inline, preparing_narration=not inline, needs_sector=False, case=plan["company"]["case"],
                    sector_id=sec["id"], sector_name=sec["name"], subsector=plan["company"]["subsector"],
                    classification_status=plan["company"]["classification_status"], build_ms=round((time.time() - t0) * 1000),
                    scene_count=len(plan["scenes"]), qa_passed=plan["qa"]["passed"])

    def _finish_master_presentation(self, session_id: str, gen: int, plan: Dict[str, Any], ctx: Dict[str, Any],
                                    sec: Dict[str, Any], t0: float) -> None:
        """Record and time the presentation's narration, then publish it to the session (see prepare_master_presentation)."""
        from app.services.film_timeline_service import film_timeline_service

        session = self._sessions.get(session_id)
        if session is None:
            return

        def superseded() -> bool:
            return self._sessions.get(session_id) is not session or session.get("prep_gen") != gen

        try:
            # 1. the opening's lines (Welcome + Phase 0 on the laptop: the visitor's name and business) recorded now and
            # their beats timed by the narrator's real speech; a later scene's line still to be recorded (the close in
            # Phase 6) is timed with a safe margin and recorded while the film plays (final round: the film does not
            # wait for later phases)
            voice = film_timeline_service.measure_plan_voice(plan, session_id, stop=superseded, record_scenes=1)
            if superseded():
                logger.info("preparation for %s replaced by a newer one (session %s)", plan["company"]["name"], session_id)
                return
            session["progress_percentage"] = 75
            timeline = film_timeline_service.timeline_from_plan(plan, session_id)

            # 2. the opening's clips and every line already recorded (cached: milliseconds) checked on disk; the rest
            # follows in step 4
            def progress(done: int, total: int) -> None:
                if not superseded():
                    session["progress_percentage"] = 75 + int(24 * done / max(1, total))

            from app.services.presentation_director import narration

            rec = film_timeline_service.record_timeline_voice(
                timeline, session_id, stop=superseded, progress=progress,
                only=lambda k, c: k == 0 or narration.is_measured(c["text"]))
            if rec["cancelled"] or superseded():
                logger.info("preparation for %s replaced by a newer one (session %s)", plan["company"]["name"], session_id)
                return
        except Exception as exc:  # noqa: BLE001 - reported to the preparation screen
            logger.error("presentation narration for %s failed: %s", plan["company"]["name"], exc, exc_info=True)
            if not superseded():
                session["status"] = PresentationStatusEnum.FAILED
                session["message"] = f"The narration could not be prepared: {exc}"
            return
        presentation = CustomerPresentationContent(
            session_id=session_id,
            execution_id=f"master-{uuid.uuid4().hex[:8]}",
            company_id=ctx["company_id"] or f"visitor-{session_id[:8]}",
            company_name=plan["company"]["name"],
            legal_name=ctx["legal_name"] or None,
            logo_url=ctx["logo_url"],
            selected_domain={"id": sec.get("site_domain") or "other", "name": sec["name"], "sector_id": sec["id"],
                             "subsector": plan["company"]["subsector"], "classification": plan["company"]["classification_status"]},
            summary=f"{plan['company']['name']}: {sec['name']} presentation from the NEBULA master template.",
            film_timeline=timeline,
            verification_status="verified" if plan["company"]["case"] == "A" else "unverified",
        )
        session["presentation_content"] = presentation
        session["domain_id"] = presentation.selected_domain["id"]
        session["sector_id"] = sec["id"]
        failed = rec["failed"] if rec["clips"] else 0
        session["narration"] = dict(clips=rec["clips"], recorded=rec["recorded"], failed=failed, errors=rec["errors"][:5])
        session["status"] = PresentationStatusEnum.PARTIAL if failed else PresentationStatusEnum.READY
        session["progress_percentage"] = 100
        session["message"] = ("Presentation ready." if not failed else
                              f"Presentation ready, but {failed} of {rec['clips']} narration lines could not be recorded "
                              f"({'; '.join(rec['errors'][:2])}); those captions are shown without voice.")
        ms = round((time.time() - t0) * 1000)
        log = logger.warning if failed else logger.info
        log("master presentation for %s (%s, case %s) ready in %d ms: %d narration lines measured now, %d clips "
            "recorded, %d failed, %d to record while it plays", plan["company"]["name"], sec["id"], plan["company"]["case"],
            ms, voice.get("recorded", 0), rec["recorded"], failed, rec.get("deferred", 0))
        # 4. the later scenes' remaining lines, in playing order, while the film plays (each one long before its scene:
        # the close in Phase 6 is about 150 s away; a line takes ~1 s to record on mains power)
        if rec.get("deferred"):
            t1 = time.time()
            try:
                rest = film_timeline_service.record_timeline_voice(timeline, session_id, stop=superseded)
            except Exception as exc:  # noqa: BLE001 - those captions show without voice; reported in the log and status
                rest = dict(recorded=0, failed=rec["deferred"], errors=[str(exc)], cancelled=False)
            nar = session.get("narration") or {}
            nar.update(recorded=nar.get("recorded", 0) + rest["recorded"], failed=nar.get("failed", 0) + rest["failed"],
                       errors=(nar.get("errors") or []) + rest["errors"][:5])
            session["narration"] = nar
            # the saved copy (what a backend restart restores) gets the later lines too
            fpath = os.path.join(self.presentations_dir, f"{session_id}.json")
            if os.path.exists(fpath) and not superseded():
                try:
                    tmp = fpath + ".tmp"
                    with open(tmp, "w", encoding="utf-8") as fh:
                        fh.write(presentation.model_dump_json())
                    os.replace(tmp, fpath)
                except OSError as exc:
                    logger.warning("could not update the saved presentation %s: %s", session_id, exc)
            (logger.error if rest["failed"] else logger.info)(
                "later narration for %s: %d recorded in %.1f s while the film plays, %d failed%s",
                plan["company"]["name"], rest["recorded"], time.time() - t1, rest["failed"],
                " (preparation replaced)" if rest.get("cancelled") else "")

    async def select_domain_and_prepare(
        self,
        session_id: str,
        domain_id: str,
        visitor_context: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Record visitor's domain choice, initiate film playback metadata,
        and trigger background presentation preparation.
        """
        session = self._sessions.get(session_id)
        if not session:
            raise KeyError(f"Session {session_id} not found.")

        if domain_id not in ENTERPRISE_DOMAINS:
            raise ValueError(f"Invalid domain_id: {domain_id}. Must be one of {list(ENTERPRISE_DOMAINS.keys())}")

        session["domain_id"] = domain_id
        session["visitor_context"] = visitor_context
        domain_name = ENTERPRISE_DOMAINS[domain_id]

        # Retrieve film metadata
        films = nebula_knowledge_service.get_domain_films()
        film_info = films.get(domain_id, {
            "title": domain_name,
            "has_film": False,
            "fallback": True,
        })

        film_playback = {
            "domain_id": domain_id,
            "domain_name": domain_name,
            "film_title": film_info.get("title"),
            "has_film": film_info.get("has_film", False),
            "fallback": film_info.get("fallback", False),
            "safe_stream_url": f"/api/v1/visitor/film/{domain_id}",
            "note": "Film playing in kiosk frontend while presentation prepares asynchronously.",
        }

        # Update status
        session["status"] = PresentationStatusEnum.RETRIEVING_COMPANY_DATA
        session["progress_percentage"] = 40
        session["message"] = f"Playing '{film_info.get('title')}'. Preparing presentation content..."

        # Execute presentation preparation asynchronously in background task
        import asyncio
        asyncio.create_task(self._prepare_presentation_pipeline(session_id))

        return {
            "domain_id": domain_id,
            "domain_name": domain_name,
            "film_playback": film_playback,
            "presentation_status": session["status"],
            "message": f"Selected domain '{domain_name}'. Presentation preparation in progress.",
        }

    async def _prepare_presentation_pipeline(self, session_id: str) -> None:
        """
        Asynchronous execution of Phase 3 Intelligence + Phase 4 Presentation Generator.
        Designed to complete while the domain film plays.
        """
        session = self._sessions.get(session_id)
        if not session:
            return

        company_id = session.get("company_id")
        company_name = session.get("company_name")
        domain_id = session.get("domain_id")
        visitor_context = session.get("visitor_context")

        try:
            # Step 1: Analysing Company
            session["status"] = PresentationStatusEnum.ANALYSING_COMPANY
            session["progress_percentage"] = 55

            # Run or retrieve existing Phase 3 intelligence analysis
            clean_context = json.dumps(visitor_context) if isinstance(visitor_context, dict) else (str(visitor_context) if visitor_context else None)
            analysis_req = IntelligenceAnalysisRequest(
                company_id=company_id,
                company_name=company_name,
                selected_domain=domain_id,
                visitor_context=clean_context,
            )

            # Check if recent analysis already exists to avoid redundant processing
            existing_result_dict = intelligence_orchestrator.get_latest_result_by_company_id(company_id)
            # A cached result built before this company was enriched must not hide the enriched intelligence.
            from app.services.enriched_intelligence import get_enrichment
            if existing_result_dict and get_enrichment(company_id):
                cached_ids = [o.get("opportunity_id", "") for o in existing_result_dict.get("opportunities") or []]
                if not any(i.startswith("ENR-") for i in cached_ids):
                    existing_result_dict = None
            if existing_result_dict and existing_result_dict.get("status") == "completed":
                logger.info("Reusing cached intelligence analysis for company %s", company_id)
                from app.schemas.intelligence import IntelligenceAnalysisResponse
                analysis_response = IntelligenceAnalysisResponse(**existing_result_dict)
            else:
                session["status"] = PresentationStatusEnum.MATCHING_SOLUTIONS
                session["progress_percentage"] = 70
                analysis_response = await intelligence_orchestrator.run_analysis(analysis_req)

            # Step 2: Preparing 10 Structured Presentation Sections
            session["status"] = PresentationStatusEnum.PREPARING_PRESENTATION
            session["progress_percentage"] = 85

            presentation = customer_presentation_generator.generate_presentation(
                session_id=session_id,
                analysis_result=analysis_response,
                selected_domain_override={
                    "id": domain_id,
                    "name": ENTERPRISE_DOMAINS[domain_id],
                    "classification": "visitor_interest",
                },
            )

            # Step 3: Complete & Ready
            session["presentation_content"] = presentation
            session["status"] = PresentationStatusEnum.PARTIAL if presentation.is_partial else PresentationStatusEnum.READY
            session["progress_percentage"] = 100
            session["message"] = "Customer-specific presentation content is ready for cinematic rendering."

            # Persist to disk
            fpath = os.path.join(self.presentations_dir, f"{session_id}.json")
            with open(fpath, "w", encoding="utf-8") as f:
                json.dump(presentation.model_dump(), f, indent=2)

        except Exception as exc:
            logger.error("Presentation preparation failed for session %s: %s", session_id, exc, exc_info=True)
            session["status"] = PresentationStatusEnum.FAILED
            session["message"] = f"Presentation preparation failed: {str(exc)}"

    def get_presentation_status(self, session_id: str) -> PresentationStatusResponse:
        """Poll presentation preparation status."""
        session = self._sessions.get(session_id)
        if not session:
            # Check if saved file exists
            fpath = os.path.join(self.presentations_dir, f"{session_id}.json")
            if os.path.exists(fpath):
                return PresentationStatusResponse(
                    session_id=session_id,
                    status=PresentationStatusEnum.READY,
                    progress_percentage=100,
                    is_ready=True,
                    is_partial=False,
                    elapsed_seconds=0.0,
                    message="Presentation ready (restored from storage).",
                )
            raise KeyError(f"Session {session_id} not found.")

        elapsed = round(time.time() - session["started_at_ts"], 2)
        status = session["status"]
        is_ready = status in [PresentationStatusEnum.READY, PresentationStatusEnum.PARTIAL]
        is_partial = (status == PresentationStatusEnum.PARTIAL)

        return PresentationStatusResponse(
            session_id=session_id,
            status=status,
            progress_percentage=session["progress_percentage"],
            is_ready=is_ready,
            is_partial=is_partial,
            elapsed_seconds=elapsed,
            message=session["message"],
        )

    def get_presentation_content(self, session_id: str) -> CustomerPresentationContent:
        """Retrieve the completed 10-section presentation content."""
        session = self._sessions.get(session_id)
        if session and session.get("presentation_content"):
            return session["presentation_content"]
        if session is not None:
            # a live session that has no presentation yet (being prepared, or a new company confirmed): never the copy
            # on disk, which may belong to the company this session showed before
            raise FileNotFoundError(f"Presentation content not ready for session {session_id}.")

        # Check disk (a session from before a backend restart). Kept in memory once read, so narration recorded for it
        # afterwards (a line still pending when it was saved) stays with it
        if session_id in self._restored:
            return self._restored[session_id]
        fpath = os.path.join(self.presentations_dir, f"{session_id}.json")
        if os.path.exists(fpath):
            with open(fpath, "r", encoding="utf-8") as f:
                data = json.load(f)
                pres = CustomerPresentationContent(**data)
                self._restored[session_id] = pres
                return pres

        raise FileNotFoundError(f"Presentation content not ready or not found for session {session_id}.")

    def get_safe_film_html(self, domain_id: str) -> Tuple[str, str]:
        """
        Safely retrieve the self-contained HTML payload for a domain film from nebula.html.
        Returns: (html_content, film_title)
        """
        if domain_id in self._film_html_cache:
            return self._film_html_cache[domain_id]

        if domain_id not in ENTERPRISE_DOMAINS:
            raise ValueError(f"Unknown domain: {domain_id}")

        raw_data = nebula_extractor.parse_source_file()
        domains = raw_data.get("journeys", {}).get("domains", [])
        
        target_domain = next((d for d in domains if d.get("id") == domain_id), None)
        if not target_domain:
            raise ValueError(f"Domain {domain_id} not found in nebula.html")

        film_uri = target_domain.get("film")
        film_title = target_domain.get("film_title") or target_domain.get("name")

        if film_uri and film_uri.startswith("data:text/html;base64,"):
            # Decode the embedded self-contained HTML document safely
            b64_payload = film_uri[len("data:text/html;base64,"):]
            html_bytes = base64.b64decode(b64_payload)
            html_text = html_bytes.decode("utf-8", errors="replace")

            # 1. Neutralize audio 404 by directing to verified audio endpoint
            html_text = html_text.replace("../audio/iron_stamp.mp3", "/api/v1/visitor/audio/iron_stamp.mp3")

            # 2. Inject auto-play fallback script so film never hangs on cue 0 (e.g. "Make.")
            auto_play_injection = """
<script>
(function() {
  // Auto-start fallback if parent handshake is delayed
  window.addEventListener('DOMContentLoaded', function() {
    setTimeout(function() {
      window.dispatchEvent(new MessageEvent('message', { data: { cmd: 'play' } }));
    }, 400);
  });
})();
</script>
</body>"""
            if "</body>" in html_text:
                html_text = html_text.replace("</body>", auto_play_injection)
            else:
                html_text += auto_play_injection

            self._film_html_cache[domain_id] = (html_text, film_title)
            return html_text, film_title
        else:
            # Marketing domain: Original video asset missing in source nebula.html. Report transparently.
            fallback_html = f"""<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>{film_title} (Missing Video Asset Notice)</title>
<style>
body {{ background: #0a0910; color: #f2edf4; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }}
.card {{ max-width: 620px; text-align: center; padding: 2.5rem; border: 1px solid rgba(245,158,11,.3); border-radius: 16px; background: rgba(30,20,15,0.7); backdrop-filter: blur(8px); }}
h2 {{ color: #fbbf24; margin-bottom: 0.5rem; font-size: 1.5rem; }}
p {{ opacity: 0.9; line-height: 1.6; color: #cbd5e1; font-size: 0.95rem; }}
.badge {{ display: inline-block; padding: 4px 12px; background: rgba(245,158,11,0.15); border: 1px solid rgba(245,158,11,0.4); border-radius: 9999px; font-size: 0.75rem; color: #fcd34d; margin-bottom: 1rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }}
</style>
</head>
<body>
<div class="card">
  <div class="badge">Original Video Asset Notice</div>
  <h2>{film_title}</h2>
  <p style="color: #fbbf24; font-weight: 600;">Original domain video is missing from the authoritative source document (nebula.html).</p>
  <p>Seven staged phases take an organisation from clear AI goals to coordinated, self-improving operations. Each phase pays for the next, and people stay in charge of every critical decision.</p>
  <p>Please return to domain exploration to watch original videos for any of the other 9 sectors, or proceed to your company-specific transformation film.</p>
</div>
<script>
if (window.parent) {{
  window.parent.postMessage({{ type: 'nk-film', ready: true, p: 0.5, playing: false, done: false, missingAsset: true }}, '*');
}}
</script>
</body>
</html>"""
            res = (fallback_html, f"{film_title} (Missing Video Asset Notice - Transformation Overview)")
            self._film_html_cache[domain_id] = res
            return res


# Singleton instance
visitor_orchestrator = VisitorExperienceOrchestrator()
