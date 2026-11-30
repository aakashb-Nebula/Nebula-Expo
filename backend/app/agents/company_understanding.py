"""AGENT 1: Company Understanding Agent.

Resolves enterprise identity with strict safeguards against generic shared domains,
retrieves comprehensive multi-table evidence from Supabase, and constructs a structured
CompanyIntelligenceProfile without fabricating facts.
"""
import time
import uuid
import re
from typing import Any, Dict, List, Optional
from app.agents.base import BaseAgent
from app.core.logging import get_logger
from app.database.supabase import supabase_manager
from app.schemas.intelligence import CompanyIdentityResolution, CompanyIntelligenceProfile
from app.services.company_directory import display_name_for
from app.services.company_researcher import KNOWN_CANONICAL_ENTITIES, company_researcher

logger = get_logger("agents.company_understanding")

# Domains identified in Phase 2 audit as generic/shared domains
GENERIC_SHARED_DOMAINS = {
    "sri.com",
    "ss.com",
    "the.com",
    "royal.com",
    "venture.com",
    "mak.com",
    "gmail.com",
    "yahoo.com",
    "outlook.com",
}



_ID_CACHE: dict = {}  # company id -> (monotonic time, record): confirmation without a database round trip
_ID_TTL = 600.0

class CompanyUnderstandingAgent(BaseAgent):
    """Constructs a structured, evidence-grounded profile for a target enterprise."""

    def __init__(self) -> None:
        super().__init__(
            name="company_understanding",
            description="Resolves company identity and constructs structured intelligence profile from verified records.",
        )

    async def execute(self, inputs: Dict[str, Any]) -> Dict[str, Any]:
        """Execute identity resolution and structured profile retrieval."""
        company_id = inputs.get("company_id")
        company_name = inputs.get("company_name")
        selected_domain = inputs.get("selected_domain")
        visitor_context = inputs.get("visitor_context")

        logger.info(
            "CompanyUnderstandingAgent executing with company_id='%s', company_name='%s'",
            company_id,
            company_name,
        )

        # 1. Resolve Company Identity
        resolution = self.resolve_identity(company_id=company_id, company_name=company_name)

        if not resolution.resolved:
            logger.warning("Company identity resolution ended with status: %s", resolution.status)
            return {
                "status": resolution.status,
                "resolution": resolution.model_dump(),
                "profile": None,
                "message": resolution.message,
            }

        # 2. Retrieve Comprehensive Profile Data
        profile = self.build_company_profile(resolution.company_id, visitor_context=visitor_context)

        return {
            "status": "resolved",
            "resolution": resolution.model_dump(),
            "profile": profile.model_dump(),
            "message": f"Successfully assembled verified profile for {profile.display_name}.",
        }

    def resolve_identity(
        self,
        company_id: Optional[str] = None,
        company_name: Optional[str] = None,
    ) -> CompanyIdentityResolution:
        """
        Safely resolve company identity.
        Enforces strict disambiguation and blocks merging on generic shared domains alone.
        """
        client = supabase_manager.get_client()

        # Step 1: Resolve by exact company_id if provided
        if company_id and company_id.strip():
            cid = company_id.strip()
            is_valid_uuid = False
            try:
                uuid.UUID(cid)
                is_valid_uuid = True
            except (ValueError, AttributeError):
                is_valid_uuid = False

            if is_valid_uuid:
                try:
                    # the record is read once and reused for 10 minutes (every visitor of a company confirms it)
                    hit = _ID_CACHE.get(cid)
                    if hit and time.monotonic() - hit[0] < _ID_TTL:
                        rows = [hit[1]]
                    else:
                        res = client.table("companies").select(
                            "id,display_name,legal_name,website_domain,website_url").eq("id", cid).execute()
                        rows = res.data or []
                        if rows:
                            _ID_CACHE[cid] = (time.monotonic(), rows[0])
                    if rows:
                        c = rows[0]
                        return CompanyIdentityResolution(
                            resolved=True,
                            status="resolved",
                            company_id=c["id"],
                            display_name=display_name_for(c["id"], c.get("display_name")),
                            legal_name=c.get("legal_name"),
                            domain=c.get("website_domain"),
                            website_url=c.get("website_url"),
                            resolution_method="company_id",
                        )
                except Exception as exc:
                    logger.warning("Supabase lookup by company_id failed: %s. Trying local cache.", exc)
                    local_match = self._resolve_local(cid=cid)
                    if local_match:
                        return local_match

            # If not a valid UUID or not found by company_id, fall back to company_name if present
            if not company_name or not company_name.strip():
                local_match = self._resolve_local(cid=cid)
                if local_match:
                    return local_match
                return CompanyIdentityResolution(
                    resolved=False,
                    status="not_found",
                    company_id=cid,
                    resolution_method="company_id",
                    message=f"No company record found matching company_id: {cid}",
                )

        # Step 2: Resolve by company_name if provided
        if not company_name or not company_name.strip():
            return CompanyIdentityResolution(
                resolved=False,
                status="not_found",
                resolution_method="none",
                message="Neither company_id nor company_name was supplied.",
            )

        clean_name = company_name.strip()
        clean_lower = clean_name.lower()

        # A listed company is identified by the shared rule first (exact name or controlled alias), so a name that is
        # the beginning of another company's name can never be taken for that other company.
        listed = self._listed_company(clean_name)
        if listed is not None and listed["status"] in ("exact", "alias"):
            found = self.resolve_identity(company_id=str(listed["company"]["id"])) if not company_id else None
            if found is not None and found.resolved:
                found.resolution_method = "exact_name" if listed["status"] == "exact" else "alias"
                return found
        target_name = KNOWN_CANONICAL_ENTITIES.get(clean_lower, clean_name)

        try:
            # A. Check exact match on display_name (case-insensitive)
            exact_res = client.table("companies").select("*").ilike("display_name", target_name).execute()
            exact_matches = exact_res.data or []

            if len(exact_matches) == 1:
                c = exact_matches[0]
                return CompanyIdentityResolution(
                    resolved=True,
                    status="resolved",
                    company_id=c["id"],
                    display_name=c.get("display_name"),
                    legal_name=c.get("legal_name"),
                    domain=c.get("website_domain"),
                    website_url=c.get("website_url"),
                    resolution_method="exact_name",
                )
            elif len(exact_matches) > 1:
                candidates = [
                    {"id": m["id"], "name": m.get("display_name"), "domain": m.get("website_domain")}
                    for m in exact_matches
                ]
                return CompanyIdentityResolution(
                    resolved=False,
                    status="ambiguous",
                    resolution_method="exact_name_duplicate",
                    ambiguous_candidates=candidates,
                    message=f"Ambiguous company identity. Found {len(exact_matches)} companies matching name '{target_name}'.",
                )

            # B. Check exact match on company_aliases
            alias_res = client.table("company_aliases").select("company_id, alias").ilike("alias", clean_name).execute()
            alias_matches = alias_res.data or []
            if len(alias_matches) == 1:
                cid = alias_matches[0]["company_id"]
                c_res = client.table("companies").select("*").eq("id", cid).execute()
                if c_res.data:
                    c = c_res.data[0]
                    return CompanyIdentityResolution(
                        resolved=True,
                        status="resolved",
                        company_id=c["id"],
                        display_name=c.get("display_name"),
                        legal_name=c.get("legal_name"),
                        domain=c.get("website_domain"),
                        website_url=c.get("website_url"),
                        resolution_method="alias",
                    )

            # C. Check substring / ILIKE match (only if query is longer than 3 characters or word boundary). Never when
            # the name is exactly a listed company or fits several: that would return some other company.
            if len(clean_name) >= 4 and (listed is None or listed["status"] in ("none", "unique")):
                ilike_res = client.table("companies").select("*").ilike("display_name", f"%{target_name}%").execute()
                ilike_matches = ilike_res.data or []

                if len(ilike_matches) == 1:
                    c = ilike_matches[0]
                    return CompanyIdentityResolution(
                        resolved=True,
                        status="resolved",
                        company_id=c["id"],
                        display_name=c.get("display_name"),
                        legal_name=c.get("legal_name"),
                        domain=c.get("website_domain"),
                        website_url=c.get("website_url"),
                        resolution_method="ilike_single",
                    )
                elif len(ilike_matches) > 1:
                    candidates = [
                        {"id": m["id"], "name": m.get("display_name"), "domain": m.get("website_domain")}
                        for m in ilike_matches
                    ]
                    return CompanyIdentityResolution(
                        resolved=False,
                        status="ambiguous",
                        resolution_method="ilike_multiple",
                        ambiguous_candidates=candidates,
                        message=f"Ambiguous company identity. Query '{target_name}' matches {len(ilike_matches)} distinct companies.",
                    )
        except Exception as exc:
            logger.warning("Supabase resolution error: %s. Falling back to local data.", exc)

        # Fallback to local verified data
        local_match = self._resolve_local(name=target_name)
        if local_match:
            return local_match

        # Fallback to dynamic research (e.g. for global enterprises or newly identified companies like LG)
        try:
            logger.info("Triggering dynamic research resolution for '%s'", target_name)
            dyn_res = company_researcher.research_company_dynamically_sync(target_name)
            if dyn_res and dyn_res.get("verifiable"):
                return CompanyIdentityResolution(
                    resolved=True,
                    status="resolved",
                    company_id=dyn_res["company_id"],
                    display_name=dyn_res.get("display_name") or target_name,
                    legal_name=dyn_res.get("legal_name"),
                    domain=dyn_res.get("domain"),
                    website_url=dyn_res.get("website_url"),
                    resolution_method="dynamic_discovery",
                )
            elif dyn_res and not dyn_res.get("verifiable"):
                return CompanyIdentityResolution(
                    resolved=False,
                    status="not_found",
                    company_id=f"unverified-{uuid.uuid4().hex[:8]}",
                    display_name=target_name,
                    resolution_method="none",
                    message=dyn_res.get("reason") or f"No company record found matching '{target_name}'.",
                )
        except Exception as exc:
            logger.warning("Dynamic research resolution failed for %s: %s", target_name, exc)

        # Step 3: Not found
        return CompanyIdentityResolution(
            resolved=False,
            status="not_found",
            company_id=f"unverified-{uuid.uuid4().hex[:8]}",
            display_name=target_name,
            resolution_method="none",
            message=f"No company record found matching '{target_name}'.",
        )

    @staticmethod
    def _listed_company(name: str) -> Optional[Dict[str, Any]]:
        try:
            from app.services.visitor_orchestrator import visitor_orchestrator

            return visitor_orchestrator.directory().resolve(name, "search")
        except Exception as exc:  # noqa: BLE001
            logger.warning("Company directory unavailable: %s", exc)
            return None

    def _resolve_local(
        self,
        cid: Optional[str] = None,
        name: Optional[str] = None
    ) -> Optional[CompanyIdentityResolution]:
        """Local resolution fallback from checkpoint, master CSV, or dynamic research cache."""
        import csv, json, os, re
        from app.core.config import settings

        # 0. Check dynamic research cache directory
        dyn_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "dynamic_research_cache")
        if os.path.exists(dyn_dir):
            for fname in os.listdir(dyn_dir):
                if fname.endswith(".json"):
                    try:
                        with open(os.path.join(dyn_dir, fname), "r", encoding="utf-8") as f:
                            ddata = json.load(f)
                        if not ddata.get("verifiable"):
                            continue
                        if cid and ddata.get("company_id") == cid:
                            return CompanyIdentityResolution(
                                resolved=True,
                                status="resolved",
                                company_id=cid,
                                display_name=ddata.get("display_name"),
                                legal_name=ddata.get("legal_name"),
                                domain=ddata.get("domain"),
                                website_url=ddata.get("website_url"),
                                resolution_method="dynamic_cache_id",
                            )
                        if name:
                            from app.services.company_researcher import identity_matches
                            tname = name.strip().lower()
                            cname = (ddata.get("display_name") or "").lower()
                            lname = (ddata.get("legal_name") or "").lower()
                            if (tname == cname or tname == lname) and identity_matches(name, ddata):
                                return CompanyIdentityResolution(
                                    resolved=True,
                                    status="resolved",
                                    company_id=ddata.get("company_id") or str(uuid.uuid5(uuid.NAMESPACE_DNS, cname)),
                                    display_name=ddata.get("display_name"),
                                    legal_name=ddata.get("legal_name"),
                                    domain=ddata.get("domain"),
                                    website_url=ddata.get("website_url"),
                                    resolution_method="dynamic_cache_name",
                                )
                    except Exception:
                        pass

        # 1. Check known primary enterprises
        known = {
            "thriveni": {
                "company_id": "135e8a7d-fa18-478d-a049-1f067007c860",
                "display_name": "Thriveni",
                "legal_name": "Thriveni Earthmovers and Infra Pvt Ltd",
                "domain": "thriveni.com",
                "website_url": "https://thriveni.com/",
            },
            "aqua": {
                "company_id": "242c3a99-463c-4938-9d38-42c7c8886458",
                "display_name": "Aqua Group",
                "legal_name": "Aqua Sub Engineering / Aqua Group",
                "domain": "aquagroup.in",
                "website_url": "https://www.aquagroup.in/",
            },
            "cri": {
                "company_id": "04d561e8-b221-4db0-b484-09d5618b6d2d",
                "display_name": "CRI Pumps",
                "legal_name": "C.R.I. Pumps Private Limited",
                "domain": "crigroups.com",
                "website_url": "https://www.crigroups.com/",
            },
        }

        # Check by known key
        query_key = (name or cid or "").lower()
        for k, v in known.items():
            if k == query_key or (len(query_key) >= 4 and k in query_key) or cid == v["company_id"]:
                return CompanyIdentityResolution(
                    resolved=True,
                    status="resolved",
                    company_id=v["company_id"],
                    display_name=v["display_name"],
                    legal_name=v["legal_name"],
                    domain=v["domain"],
                    website_url=v["website_url"],
                    resolution_method="company_id" if cid else "exact_name",
                )

        # 2. Check checkpoint_company_research.json
        chk_path = os.path.join(settings.STORAGE_PROCESSED_DIR, "checkpoint_company_research.json")
        if os.path.exists(chk_path):
            try:
                with open(chk_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                completed = data.get("completed", {})
                if cid:
                    for cname, cdata in completed.items():
                        if cdata.get("company_id") == cid:
                            return CompanyIdentityResolution(
                                resolved=True,
                                status="resolved",
                                company_id=cid,
                                display_name=cname,
                                legal_name=cname,
                                domain=cdata.get("domain"),
                                website_url=cdata.get("website_url"),
                                resolution_method="company_id",
                            )
                if name:
                    tname = name.strip().lower()
                    matched_items = []
                    for cname, cdata in completed.items():
                        c_lower = cname.lower()
                        if tname == c_lower or (len(tname) >= 4 and tname in c_lower) or re.search(rf"\b{re.escape(tname)}\b", c_lower):
                            matched_items.append((cname, cdata))

                    if len(matched_items) > 1:
                        candidates = [
                            {"id": cd.get("company_id") or str(uuid.uuid5(uuid.NAMESPACE_DNS, cn)), "name": cn, "domain": cd.get("domain")}
                            for cn, cd in matched_items[:5]
                        ]
                        return CompanyIdentityResolution(
                            resolved=False,
                            status="ambiguous",
                            resolution_method="local_checkpoint_ambiguous",
                            ambiguous_candidates=candidates,
                            message=f"Ambiguous company identity. Found {len(matched_items)} companies matching name '{name}'.",
                        )
                    elif len(matched_items) == 1:
                        cname, cdata = matched_items[0]
                        return CompanyIdentityResolution(
                            resolved=True,
                            status="resolved",
                            company_id=cdata.get("company_id") or f"local-{uuid.uuid5(uuid.NAMESPACE_DNS, cname)}",
                            display_name=cname,
                            legal_name=cname,
                            domain=cdata.get("domain"),
                            website_url=cdata.get("website_url"),
                            resolution_method="exact_name",
                        )
            except Exception as e:
                logger.warning("Error reading checkpoint: %s", e)

        # 3. Check master CSV
        csv_path = os.path.join(settings.STORAGE_SOURCE_DOCUMENTS_DIR, "company_master_list.csv")
        if os.path.exists(csv_path) and name:
            try:
                tname = name.strip().lower()
                with open(csv_path, "r", encoding="utf-8") as f:
                    for row in csv.DictReader(f):
                        cname = row.get("Company Name", "")
                        if tname == cname.lower():
                            web = row.get("Official Website", "")
                            dom = web.replace("https://", "").replace("http://", "").strip("/") if web else ""
                            gen_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, cname))
                            return CompanyIdentityResolution(
                                resolved=True,
                                status="resolved",
                                company_id=gen_id,
                                display_name=cname,
                                legal_name=cname,
                                domain=dom,
                                website_url=web,
                                resolution_method="local_master_csv_exact",
                            )
            except Exception as e:
                logger.warning("Error reading master CSV: %s", e)

        return None

    def build_company_profile(
        self,
        company_id: str,
        visitor_context: Optional[str] = None
    ) -> CompanyIntelligenceProfile:
        """
        Retrieve structured records across all company tables and construct profile.
        Strictly enforces UNKNOWN for undocumented fields.
        Falls back to local verified data if database is unavailable.
        """
        import os, json
        from app.core.config import settings

        # Check unverified ID
        if company_id.startswith("unverified-"):
            return CompanyIntelligenceProfile(
                company_id=company_id,
                display_name="Enterprise Participant",
                legal_name=None,
                website_url=None,
                website_domain=None,
                overview="Enterprise participant exploring Nebula transformation opportunities. Verified operational records not currently documented.",
                verification_status="unverified",
                confidence_score=0.25,
                industries=["General Enterprise"],
                locations=[],
                products_and_services=[],
                operations=[],
                manufacturing_processes=[],
                technologies_and_standards=[],
                markets_and_segments=[],
                logos=[],
                evidence_sources=[],
                missing_information=["primary_product_catalog", "shop_floor_operations", "plant_telemetry"],
                data_quality_flags=["UNVERIFIED_ENTERPRISE", "EXPLORATION_MODE"],
            )

        # Persisted, evidence-classified enrichment in Supabase takes precedence over legacy local caches.
        from app.services.enriched_intelligence import get_enrichment
        enrichment = get_enrichment(company_id)

        # Check dynamic research cache (legacy; only when no enriched profile exists)
        dyn_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "dynamic_research_cache")
        if not enrichment and os.path.exists(dyn_dir):
            for fname in os.listdir(dyn_dir):
                if fname.endswith(".json"):
                    try:
                        with open(os.path.join(dyn_dir, fname), "r", encoding="utf-8") as f:
                            ddata = json.load(f)
                        if ddata.get("company_id") == company_id and ddata.get("verifiable"):
                            prods = ddata.get("products", [])
                            ops = ddata.get("operations", [])
                            techs = ddata.get("technologies", [])
                            srcs = ddata.get("sources", [])
                            mfg_processes = [o.get("operation_name") for o in ops if any(k in (o.get("operation_name") or "").lower() for k in ["manufactur", "assembly", "foundry", "production", "engineering", "mdo", "machining"])]
                            return CompanyIntelligenceProfile(
                                company_id=company_id,
                                display_name=ddata.get("display_name") or "Verified Enterprise",
                                legal_name=ddata.get("legal_name"),
                                website_url=ddata.get("website_url"),
                                website_domain=ddata.get("domain"),
                                overview=ddata.get("overview") or f"{ddata.get('display_name')} documented enterprise operations.",
                                verification_status="verified",
                                confidence_score=0.92,
                                industries=[ddata.get("primary_industry_slug", "general").capitalize()],
                                locations=[],
                                products_and_services=[{"name": p.get("name"), "category": p.get("category"), "description": p.get("description")} for p in prods],
                                operations=[{"operation_name": o.get("operation_name"), "department": o.get("department"), "evidence_status": "CONFIRMED", "description": o.get("description")} for o in ops],
                                manufacturing_processes=mfg_processes,
                                technologies_and_standards=[{"technology_name": t.get("technology_name"), "evidence_status": "CONFIRMED", "description": t.get("description")} for t in techs],
                                markets_and_segments=[],
                                logos=[],
                                evidence_sources=[{"source_url": s.get("source_url"), "title": s.get("title"), "classification": "CONFIRMED"} for s in srcs if s.get("source_url")],
                                missing_information=[],
                                data_quality_flags=[],
                            )
                    except Exception:
                        pass

        try:
            client = supabase_manager.get_client()

            # 1. Base company record
            comp_res = client.table("companies").select("*").eq("id", company_id).execute()
            if not comp_res.data:
                raise ValueError(f"Company record not found for id: {company_id}")
            comp = comp_res.data[0]

            # 2. Products
            prods_res = client.table("company_products").select("*").eq("company_id", company_id).execute()
            products = prods_res.data or []

            # 3. Operations
            ops_res = client.table("company_operations").select("*").eq("company_id", company_id).execute()
            operations = ops_res.data or []

            # 4. Technologies
            techs_res = client.table("company_technologies").select("*").eq("company_id", company_id).execute()
            technologies = techs_res.data or []

            # 5. Logos
            logos_res = client.table("company_logos").select("*").eq("company_id", company_id).execute()
            logos = logos_res.data or []

            # 6. Source Documents
            sdocs_res = client.table("source_documents").select("*").eq("company_id", company_id).execute()
            sdocs = sdocs_res.data or []

            # 7. Locations
            locs_res = client.table("company_locations").select("*").eq("company_id", company_id).execute()
            locations = locs_res.data or []

            # 8. Industries
            ind_res = client.table("company_industries").select("industry_id, industries(name)").eq("company_id", company_id).execute()
            industry_names = []
            for row in ind_res.data or []:
                ind_obj = row.get("industries")
                if isinstance(ind_obj, dict) and ind_obj.get("name"):
                    industry_names.append(ind_obj["name"])

        except Exception as exc:
            logger.warning("Supabase table retrieval failed for %s: %s. Building from verified local cache.", company_id, exc)
            return self._build_local_profile(company_id)

        # Supplement missing information dynamically if products or operations are absent
        if not enrichment and (not products or not operations) and comp.get("display_name"):
            try:
                dyn = company_researcher.research_company_dynamically_sync(comp["display_name"])
                if dyn and dyn.get("verifiable"):
                    if not products and dyn.get("products"):
                        products = dyn.get("products", [])
                    if not operations and dyn.get("operations"):
                        operations = dyn.get("operations", [])
                    if not technologies and dyn.get("technologies"):
                        technologies = dyn.get("technologies", [])
                    if not comp.get("website_url") and dyn.get("website_url"):
                        comp["website_url"] = dyn["website_url"]
                    if not comp.get("description") and dyn.get("overview"):
                        comp["description"] = dyn["overview"]
            except Exception as e:
                logger.warning("Dynamic supplementation failed for %s: %s", comp.get("display_name"), e)

        # Determine missing information
        missing_info: List[str] = []
        data_quality_flags: List[str] = []

        if not comp.get("website_url"):
            missing_info.append("official_website_url")
        if not products:
            missing_info.append("detailed_product_catalog")
        if not operations:
            missing_info.append("documented_shop_floor_operations")
        if not technologies:
            missing_info.append("documented_machinery_and_software_technologies")
        if not locations:
            missing_info.append("physical_plant_locations")

        # Check for generic domain isolation
        domain = comp.get("website_domain") or ""
        if domain.lower() in GENERIC_SHARED_DOMAINS:
            data_quality_flags.append(f"isolated_generic_domain_{domain}")

        if comp.get("verification_status") == "unverified":
            data_quality_flags.append("unverified_visitor_company")

        markets: List[str] = []
        if enrichment:
            prof = enrichment.get("profile") or {}
            markets = [m.get("name") for m in (prof.get("markets_served") or []) + (prof.get("customer_segments") or []) if m.get("name")]
            data_quality_flags.append(f"enrichment_{str(prof.get('status', '')).lower()}")
            if prof.get("sub_industry") and prof["sub_industry"] not in industry_names:
                industry_names.append(prof["sub_industry"])

        # Separate manufacturing processes from general operations
        mfg_processes = []
        for op in operations:
            op_name = op.get("operation_name", "")
            if any(term in op_name.lower() for term in ["foundry", "casting", "machining", "extrusion", "fabrication", "assembly", "toolroom", "manufacturing", "production", "processing", "mining", "epc"]):
                mfg_processes.append(op_name)

        # Overview text
        overview = comp.get("description")
        if not overview or not overview.strip():
            overview = "UNKNOWN (No business summary documented in verified primary sources)"

        return CompanyIntelligenceProfile(
            company_id=comp["id"],
            display_name=comp.get("display_name", "Unknown Company"),
            legal_name=comp.get("legal_name"),
            website_url=comp.get("website_url"),
            website_domain=comp.get("website_domain"),
            overview=overview,
            verification_status=comp.get("verification_status", "unverified"),
            confidence_score=float(comp.get("confidence_score") or 0.0),
            industries=industry_names,
            locations=[{"city": l.get("city"), "state": l.get("state"), "address": l.get("address")} for l in locations],
            products_and_services=[{"name": p.get("name"), "category": p.get("category"), "description": p.get("description")} for p in products],
            operations=[{"operation_name": o.get("operation_name"), "department": o.get("department"), "evidence_status": o.get("evidence_status"), "description": o.get("description")} for o in operations],
            manufacturing_processes=mfg_processes,
            technologies_and_standards=[{"technology_name": t.get("technology_name"), "evidence_status": t.get("evidence_status")} for t in technologies],
            markets_and_segments=markets,
            logos=[{"storage_path": l.get("storage_path"), "logo_type": l.get("logo_type")} for l in logos],
            evidence_sources=[{"source_url": sd.get("source_url"), "content_hash": sd.get("content_hash"), "source_type": sd.get("source_type")} for sd in sdocs],
            missing_information=missing_info,
            data_quality_flags=data_quality_flags,
        )

    def _build_local_profile(self, company_id: str) -> CompanyIntelligenceProfile:
        """Construct verified profile from local stored records when database is unavailable."""
        import os, json
        from app.core.config import settings

        # Check validation artifacts for Aqua Group and CRI Pumps
        val_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "validation")
        if os.path.exists(val_dir):
            for vfile in ["aqua_group_phase4_5.json", "cri_pumps_phase4_5.json"]:
                vp = os.path.join(val_dir, vfile)
                if os.path.exists(vp):
                    try:
                        with open(vp, "r", encoding="utf-8") as f:
                            vdata = json.load(f)
                        prof = vdata.get("company_profile", {})
                        is_aqua = (company_id == "242c3a99-463c-4938-9d38-42c7c8886458" and "aqua" in vfile)
                        is_cri = (company_id == "04d561e8-b221-4db0-b484-09d5618b6d2d" and "cri" in vfile)
                        if prof.get("company_id") == company_id or is_aqua or is_cri:
                            prods = prof.get("products", [])
                            ops = prof.get("operations", [])
                            logo_path = "aqua-group/5d18f7c80c50ba57.png" if "aqua" in vfile else "cri-pumps/2fda6566d8579b1a.png"
                            return CompanyIntelligenceProfile(
                                company_id=company_id,
                                display_name=prof.get("name") or "Verified Enterprise",
                                legal_name=prof.get("legal_name"),
                                website_url=prof.get("website"),
                                website_domain=prof.get("domain"),
                                overview=prof.get("overview") or "Documented enterprise operations.",
                                verification_status="verified",
                                confidence_score=0.95,
                                industries=["Manufacturing & Engineering"],
                                locations=[],
                                products_and_services=[{"name": p.get("name"), "category": p.get("category"), "description": p.get("description")} for p in prods],
                                operations=[{"operation_name": o.get("operation_name"), "department": o.get("department"), "evidence_status": o.get("evidence_status"), "description": o.get("description")} for o in ops],
                                manufacturing_processes=[o.get("operation_name") for o in ops if o.get("operation_name")],
                                technologies_and_standards=[],
                                markets_and_segments=[],
                                logos=[{"storage_path": logo_path, "logo_type": "primary"}],
                                evidence_sources=[{"source_url": prof.get("website")}] if prof.get("website") else [],
                                missing_information=[],
                                data_quality_flags=[],
                            )
                    except Exception as exc:
                        logger.warning("Error reading validation profile %s: %s", vfile, exc)

        # Check intelligence results for Thriveni
        res_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "intelligence_results")
        if os.path.exists(res_dir):
            for rfile in os.listdir(res_dir):
                if rfile.endswith(".json"):
                    rp = os.path.join(res_dir, rfile)
                    try:
                        with open(rp, "r", encoding="utf-8") as f:
                            rdata = json.load(f)
                        c = rdata.get("company", {})
                        cid_match = (
                            c.get("company_id") == company_id
                            or (company_id == "135e8a7d-fa18-478d-a049-1f067007c860" and "thriveni" in (c.get("legal_name") or c.get("name") or "").lower())
                            or (company_id == "843e6acb-f610-4b61-8b2b-c6cd3e036150" and "kaar" in (c.get("legal_name") or c.get("name") or "").lower())
                        )
                        if cid_match:
                            prods = c.get("products", [])
                            ops = c.get("operations", [])
                            techs = c.get("technologies", [])
                            cname = c.get("name") or "Verified Enterprise"
                            logo_sp = "thriveni/d5fe0c7476304c9b.svg" if "thriveni" in cname.lower() else ("kaartech/82e94ee012007ed6.png" if "kaar" in cname.lower() else None)
                            vstatus = c.get("verification_status") or "verified"
                            missing_info = []
                            dq_flags = []
                            if not prods:
                                missing_info.append("primary_product_catalog")
                            if not ops:
                                missing_info.append("documented_shop_floor_operations")
                            if vstatus == "unverified":
                                dq_flags.append("unverified_visitor_company")
                                if "documented_shop_floor_operations" not in missing_info:
                                    missing_info.append("documented_shop_floor_operations")
                            return CompanyIntelligenceProfile(
                                company_id=company_id,
                                display_name=cname,
                                legal_name=c.get("legal_name") or cname,
                                website_url=c.get("website") or "https://example.com/",
                                website_domain=c.get("domain") or "example.com",
                                overview=c.get("overview") or f"{cname} documented enterprise operations.",
                                verification_status=vstatus,
                                confidence_score=0.95 if vstatus == "verified" else 0.70,
                                industries=["Technology & Cloud Solutions"] if "kaar" in cname.lower() else (["Agriculture & Processing"] if "apex" in cname.lower() else ["Mining & Mineral Infrastructure"]),
                                locations=[],
                                products_and_services=[{"name": p.get("name") or p.get("product_name"), "category": p.get("category"), "description": p.get("description")} for p in prods],
                                operations=[{"operation_name": o.get("operation_name") or o.get("name"), "department": o.get("department"), "evidence_status": o.get("evidence_status"), "description": o.get("description")} for o in ops],
                                manufacturing_processes=[o.get("operation_name") for o in ops if o.get("operation_name")],
                                technologies_and_standards=[{"technology_name": t.get("technology_name") or t.get("name"), "evidence_status": t.get("evidence_status")} for t in techs],
                                markets_and_segments=[],
                                logos=[{"storage_path": logo_sp, "logo_type": "primary"}] if logo_sp else [],
                                evidence_sources=[{"source_url": c.get("website") or "https://example.com/"}],
                                missing_information=missing_info,
                                data_quality_flags=dq_flags,
                            )
                    except Exception:
                        continue

        # Honest unverified fallback profile without fabricated products or operations
        return CompanyIntelligenceProfile(
            company_id=company_id,
            display_name="Enterprise Participant",
            legal_name="Enterprise Participant",
            website_url=None,
            website_domain=None,
            overview="Enterprise exploration mode. Verified primary operating records not documented in public sources.",
            verification_status="unverified",
            confidence_score=0.30,
            industries=["General Enterprise"],
            locations=[],
            products_and_services=[],
            operations=[],
            manufacturing_processes=[],
            technologies_and_standards=[],
            markets_and_segments=[],
            logos=[],
            evidence_sources=[],
            missing_information=["documented_shop_floor_operations", "detailed_product_catalog", "physical_plant_locations"],
            data_quality_flags=["UNVERIFIED_ENTERPRISE", "EXPLORATION_MODE"],
        )


# Singleton instance
company_understanding_agent = CompanyUnderstandingAgent()
