"""Phase 7: safe, idempotent persistence into the existing Supabase schema.

Write order (PostgREST has no multi-statement transactions):
  sources -> company -> aliases/industry/locations/products/operations/technologies
  -> opportunities / NEBULA / ECI chunks -> enrichment_profile chunk (commit marker, written last).
Every write is an idempotent upsert keyed on natural keys, so an interrupted company is simply
re-run; it only counts as enriched once the commit marker carries the current RESEARCH_VERSION.
"""
import hashlib
import json
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.core.logging import get_logger

from .config import (CHUNK_ECI, CHUNK_KINDS, CHUNK_NEBULA, CHUNK_OPPORTUNITIES, CHUNK_PROFILE,
                     RESEARCH_VERSION, SOURCE_TYPES)
from .db import CHILD_TABLES, client
from .scoring import build_view, score_view
from .text_utils import domain_of, overview_quality

logger = get_logger("enrichment.persistence")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _norm(s: Optional[str]) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def _hash(s: str) -> str:
    return hashlib.sha256((s or "").encode("utf-8")).hexdigest()


_OTHER_NAMES: Dict[str, List[tuple]] = {}


def alias_conflicts(norm_alias: str, company_id: str) -> bool:
    """True if the alias equals or is a leading part of another company's display/legal name."""
    if not _OTHER_NAMES:
        for r in client().table("companies").select("id,display_name,legal_name").execute().data or []:
            _OTHER_NAMES.setdefault("all", []).append((r["id"], _norm(r.get("display_name")), _norm(r.get("legal_name"))))
    for cid, dn, ln in _OTHER_NAMES.get("all", []):
        if cid == company_id:
            continue
        if any(x and (x == norm_alias or x.startswith(norm_alias)) for x in (dn, ln)):
            return True
    return False


def upsert_chunk(company_id: str, chunk_index: int, content: str, metadata: Dict[str, Any],
                 source_document_id: Optional[str] = None) -> None:
    c = client()
    metadata = {**metadata, "kind": CHUNK_KINDS[chunk_index]}
    payload = {"domain": "company", "company_id": company_id, "chunk_index": chunk_index, "content": content[:20000],
               "metadata": json.loads(json.dumps(metadata, default=str)), "content_hash": _hash(content),
               "source_document_id": source_document_id}
    ex = c.table("knowledge_chunks").select("id").eq("domain", "company").eq("company_id", company_id).eq("chunk_index", chunk_index).execute().data
    if ex:
        c.table("knowledge_chunks").update(payload).eq("id", ex[0]["id"]).execute()
        for dup in ex[1:]:  # self-heal accidental duplicates
            c.table("knowledge_chunks").delete().eq("id", dup["id"]).execute()
    else:
        c.table("knowledge_chunks").insert(payload).execute()


def load_company_related(company_id: str) -> Dict[str, Any]:
    c = client()
    rel: Dict[str, List[Dict[str, Any]]] = {}
    for t in CHILD_TABLES:
        rel[t] = c.table(t).select("*").eq("company_id", company_id).execute().data or []
    rel["source_documents"] = c.table("source_documents").select(
        "id,company_id,source_url,source_type,verification_status,fetched_at,title,crawl_run_id").eq("company_id", company_id).execute().data or []
    rel["chunks"] = [r for r in (c.table("knowledge_chunks").select("id,company_id,chunk_index,metadata").eq("domain", "company")
                                 .eq("company_id", company_id).execute().data or []) if r["chunk_index"] in CHUNK_KINDS]
    company = c.table("companies").select("*").eq("id", company_id).execute().data[0]
    return {"company": company, "related": rel}


class Persister:
    def __init__(self, catalogue: Dict[str, Any], industries_by_id: Dict[str, Any]) -> None:
        self.catalogue = catalogue
        self.industries_by_id = industries_by_id
        self.industry_by_slug = {i["slug"]: i["id"] for i in catalogue["industries"]}

    # ---------- sources ----------
    def _upsert_source(self, company_id: str, url: str, title: str, source_type: str, verification: str,
                       content: Optional[str], crawl_run_id: Optional[str], existing: List[Dict[str, Any]]) -> str:
        c = client()
        source_type = source_type if source_type in SOURCE_TYPES else "other"
        payload = {"domain": "company", "company_id": company_id, "source_url": url[:2000], "canonical_url": url.split("#")[0][:2000],
                   "title": (title or "")[:500], "publisher": domain_of(url), "source_type": source_type,
                   "fetched_at": _now(), "extraction_status": "processed", "verification_status": verification,
                   "crawl_run_id": crawl_run_id}
        if content is not None:
            payload["extracted_content"] = content[:15000]
            payload["content_hash"] = _hash(content)
        match = next((s for s in existing if s.get("source_url") == url), None)
        if match:
            # never downgrade a verified source to unverified
            if match.get("verification_status") == "verified" and verification != "verified":
                payload["verification_status"] = "verified"
            c.table("source_documents").update(payload).eq("id", match["id"]).execute()
            return match["id"]
        return c.table("source_documents").insert(payload).execute().data[0]["id"]

    # ---------- main ----------
    def persist(self, company: Dict[str, Any], related: Dict[str, List[Dict[str, Any]]], research: Dict[str, Any],
                analysis: Dict[str, Any], crawl_run_id: Optional[str], status: str) -> Dict[str, Any]:
        cid = company["id"]
        c = client()
        identity_verified = bool(research.get("website_verified") or research.get("external_identity_confirmed"))
        # Facts about an unverified identity may describe a same-name company: they are kept in the
        # profile chunk for manual review but never written into the core company tables.
        full = research.get("extracted") or {}
        ex = full if identity_verified else {}
        written = {"sources": 0, "aliases": 0, "industries": 0, "locations": 0, "products_new": 0, "products_updated": 0,
                   "operations_new": 0, "operations_updated": 0, "technologies_new": 0, "technologies_updated": 0,
                   "chunks": 0, "company_fields": []}
        previous: Dict[str, Any] = {}

        # 1. Sources -> id map
        src_doc: Dict[str, str] = {}
        existing_src = related.get("source_documents", [])
        if research.get("website_verdict") == "yes":
            ver = "verified" if research.get("website_verified") else "unverified"
            for p in research.get("pages") or []:
                src_doc[p["id"]] = self._upsert_source(cid, p["url"], p.get("title") or "Official website", "website", ver,
                                                       f"{p.get('meta_description', '')}\n{p.get('text', '')}", crawl_run_id, existing_src)
                written["sources"] += 1
        target_ext = set(research.get("external_about_target") or [])
        for e in research.get("external") or []:
            if e["id"] in target_ext and e["url"].startswith("http") and "vertexaisearch" not in e["url"]:
                src_doc[e["id"]] = self._upsert_source(cid, e["url"], e.get("title") or e["domain"], e["source_type"],
                                                       "unverified", None, crawl_run_id, existing_src)
                written["sources"] += 1

        def doc_for(srcs: List[str]) -> Optional[str]:
            for s in srcs or []:
                if s in src_doc:
                    return src_doc[s]
            return None

        # 2. Company core fields — only replace with stronger, cited evidence.
        ident = ex.get("identity") or {}
        upd: Dict[str, Any] = {}
        if research.get("website_verified") and research.get("official_url"):
            url = research["official_url"]
            if company.get("website_url") != url:
                previous["website_url"] = company.get("website_url")
                upd["website_url"] = url
            upd["website_domain"] = domain_of(url)
        ov = (ex.get("overview") or {}).get("text", "").strip()
        if ov and overview_quality(ov) in ("usable", "detailed"):
            old_q = overview_quality(company.get("description"))
            old_prof = next((r for r in related.get("chunks", []) if r["chunk_index"] == CHUNK_PROFILE), None)
            old_cited = bool(old_prof and (old_prof.get("metadata") or {}).get("overview_sources"))
            # replace uncited legacy text; replace earlier cited text only with an equally detailed cited one
            if not old_cited or overview_quality(ov) == "detailed" or old_q != "detailed":
                if company.get("description") != ov:
                    previous["description"] = company.get("description")
                    upd["description"] = ov
        if ident.get("official_name") and _norm(ident["official_name"]) != _norm(company.get("legal_name")):
            previous["legal_name"] = company.get("legal_name")
            upd["legal_name"] = ident["official_name"]
        hq = ident.get("headquarters") or {}
        if hq.get("city"):
            for k_src, k_db in (("city", "headquarters_city"), ("state", "headquarters_state"), ("country", "headquarters_country")):
                if hq.get(k_src) and hq[k_src] != company.get(k_db):
                    previous[k_db] = company.get(k_db)
                    upd[k_db] = hq[k_src]
        if ident.get("founded_year") and ident["founded_year"] != company.get("founded_year"):
            previous["founded_year"] = company.get("founded_year")
            upd["founded_year"] = int(ident["founded_year"])
        if ident.get("company_type") and not company.get("company_type"):
            upd["company_type"] = ident["company_type"][:120]
        new_status = "verified" if identity_verified else "unverified"
        if new_status != company.get("verification_status"):
            previous["verification_status"] = company.get("verification_status")
        upd["verification_status"] = new_status
        upd["last_verified_at"] = _now()
        upd["updated_at"] = _now()
        c.table("companies").update(upd).eq("id", cid).execute()
        written["company_fields"] = sorted(k for k in upd if k not in ("last_verified_at", "updated_at"))

        # 3. Aliases (never one that collides with / prefixes ANOTHER company's name: it would hijack resolution)
        have = {_norm(a["alias"]) for a in related.get("company_aliases", [])} | {_norm(company.get("display_name"))}
        for a in ident.get("alternate_names") or []:
            n = _norm(a["name"])
            if n and n not in have and not alias_conflicts(n, cid):
                c.table("company_aliases").insert({"company_id": cid, "alias": a["name"][:200],
                                                   "normalized_alias": re.sub(r"[^a-z0-9]+", "-", a["name"].lower()).strip("-"),
                                                   "alias_type": a.get("alias_type") or "other"}).execute()
                have.add(n)
                written["aliases"] += 1

        # 4. Industry (primary link)
        ind = ex.get("industry") or {}
        ind_id = self.industry_by_slug.get(ind.get("primary_slug"))
        if ind_id:
            links = related.get("company_industries", [])
            for l in links:
                if l["industry_id"] != ind_id and l.get("is_primary"):
                    c.table("company_industries").update({"is_primary": False}).eq("id", l["id"]).execute()
            mine = next((l for l in links if l["industry_id"] == ind_id), None)
            if mine:
                c.table("company_industries").update({"is_primary": True, "confidence_score": 0.9}).eq("id", mine["id"]).execute()
            else:
                c.table("company_industries").insert({"company_id": cid, "industry_id": ind_id, "is_primary": True, "confidence_score": 0.9}).execute()
            written["industries"] = 1

        # 5. Locations
        have_loc = {(_norm(l.get("city")), l.get("location_type")) for l in related.get("company_locations", [])}
        for l in ex.get("locations") or []:
            key = (_norm(l.get("city")), l.get("location_type"))
            if key[0] and key not in have_loc:
                c.table("company_locations").insert({
                    "company_id": cid, "location_name": (l.get("name") or l.get("location_type", "")).strip()[:200] or None,
                    "location_type": l.get("location_type") or "other", "address": (l.get("address") or None),
                    "city": l.get("city"), "state": l.get("state") or None, "country": l.get("country") or "India",
                    "source_document_id": doc_for(l.get("sources"))}).execute()
                have_loc.add(key)
                written["locations"] += 1

        # 6-8. Products / operations / technologies: add new, fill gaps in existing, never blank out data.
        def merge(table: str, name_col: str, items: List[Dict[str, Any]], build) -> None:
            existing = {_norm(r[name_col]): r for r in related.get(table, [])}
            for it in items:
                row = build(it)
                old = existing.get(_norm(row[name_col]))
                if old:
                    patch = {k: v for k, v in row.items() if v and not old.get(k) and k != name_col}
                    if old.get("evidence_status") and row.get("evidence_status") == "publicly_documented" and old["evidence_status"] != "publicly_documented":
                        patch["evidence_status"] = "publicly_documented"
                    if patch:
                        c.table(table).update(patch).eq("id", old["id"]).execute()
                        written[f"{table.split('_')[1]}_updated"] += 1
                else:
                    c.table(table).insert({"company_id": cid, **row}).execute()
                    existing[_norm(row[name_col])] = row
                    written[f"{table.split('_')[1]}_new"] += 1

        merge("company_products", "name", ex.get("products") or [], lambda p: {
            "name": p["name"][:200], "description": (p.get("description") or None),
            "category": (p.get("category") or p.get("kind", "").replace("_", " ").title() or None),
            "product_url": p.get("url") if (p.get("url") or "").startswith("http") else None,
            "source_document_id": doc_for(p.get("sources"))})
        merge("company_operations", "operation_name", ex.get("operations") or [], lambda o: {
            "operation_name": o["name"][:200], "description": o.get("description") or None,
            "department": (o.get("function") or "").replace("_", " ").title() or None,
            "operation_category": o.get("function") or None, "evidence_status": "publicly_documented",
            "source_document_id": doc_for(o.get("sources"))})
        merge("company_technologies", "technology_name", ex.get("technologies") or [], lambda t: {
            "technology_name": t["name"][:200], "description": t.get("description") or None,
            "evidence_status": "publicly_documented", "source_document_id": doc_for(t.get("sources"))})

        # 9. Analysis chunks
        opps = analysis.get("opportunities") or []
        primary = next((o for o in opps if o.get("is_primary")), None)
        upsert_chunk(cid, CHUNK_OPPORTUNITIES,
                     "\n".join(f"[{o['evidence_classification']}] {o['title']}: {o['description']}" for o in opps),
                     {"research_version": RESEARCH_VERSION, "generated_at": _now(), "opportunities": opps,
                      "primary_title": (primary or {}).get("title"), "source_doc_ids": src_doc,
                      "validation_issues": analysis.get("validation_issues", [])})
        upsert_chunk(cid, CHUNK_NEBULA,
                     "\n".join(f"{m['service_name']}: {m['potential_application']}" for m in analysis.get("nebula_mapping") or []),
                     {"research_version": RESEARCH_VERSION, "generated_at": _now(), "services": analysis.get("nebula_mapping") or []})
        upsert_chunk(cid, CHUNK_ECI,
                     "\n".join(f"Phase {p['phase_number']}: {p['company_specific_focus']} | " + "; ".join(p["company_specific_examples"]) for p in analysis.get("eci_phases") or []),
                     {"research_version": RESEARCH_VERSION, "generated_at": _now(), "phases": analysis.get("eci_phases") or []})
        written["chunks"] = 3

        # 10. Commit marker with profile + quality score computed from what is now actually in the DB.
        profile_meta = self._profile_meta(company, research, full, status, src_doc, previous, written)
        profile_meta["core_tables_updated"] = identity_verified
        upsert_chunk(cid, CHUNK_PROFILE, self._profile_text(company, full), profile_meta, doc_for(["W1"]))
        fresh = load_company_related(cid)
        q = score_view(build_view(fresh["company"], fresh["related"], self.industries_by_id))
        profile_meta["quality"] = {k: q[k] for k in ("score", "classification", "breakdown")}
        profile_meta["needs_manual_review"] = bool(profile_meta["needs_manual_review"] or q["classification"] in ("UNVERIFIED", "NEEDS_ENRICHMENT"))
        upsert_chunk(cid, CHUNK_PROFILE, self._profile_text(company, full), profile_meta, doc_for(["W1"]))
        c.table("companies").update({"confidence_score": round(q["score"] / 100, 3)}).eq("id", cid).execute()
        written["chunks"] = 4
        return {"written": written, "quality": profile_meta["quality"], "previous": previous}

    def _profile_meta(self, company, research, ex, status, src_doc, previous, written) -> Dict[str, Any]:
        bi = ex.get("business_intelligence") or {}
        attempts = research.get("website_attempts") or []
        website_issue = None
        if company.get("website_url") and not research.get("website_verified"):
            website_issue = next((a["verdict"] for a in attempts if a.get("url") == company.get("website_url")), "not_confirmed")
        return {
            "status": status,
            "research_version": RESEARCH_VERSION,
            "enriched_at": _now(),
            "identity": {
                "website_verified": bool(research.get("website_verified")),
                "website_verdict": research.get("website_verdict"),
                "official_url": research.get("official_url"),
                "name_match": research.get("name_match"),
                "external_identity_confirmed": bool(research.get("external_identity_confirmed")),
                "website_attempts": attempts,
                "website_issue": website_issue,
                "identity_reasoning": (ex.get("identity") or {}).get("identity_reasoning"),
            },
            "hq_cited": bool((ex.get("identity") or {}).get("headquarters")),
            "official_name": (ex.get("identity") or {}).get("official_name"),
            "parent_company": (ex.get("identity") or {}).get("parent_company"),
            "alternate_names": [a["name"] for a in (ex.get("identity") or {}).get("alternate_names") or []],
            "overview_sources": (ex.get("overview") or {}).get("sources", []),
            "business_model": ex.get("business_model") or {},
            "industry_label": (ex.get("industry") or {}).get("industry_label"),
            "sub_industry": (ex.get("industry") or {}).get("sub_industry") or None,
            "markets_served": ex.get("markets_served") or [],
            "customer_segments": ex.get("customer_segments") or [],
            "brands": [p["name"] for p in ex.get("products") or [] if p.get("kind") == "brand"],
            "services": [p["name"] for p in ex.get("products") or [] if p.get("kind") == "service"],
            "business_intelligence": bi,
            "unknown_fields": ex.get("unknown_fields") or [],
            "fact_citation_rate": ex.get("fact_citation_rate"),
            "citation_stats": ex.get("citation_stats"),
            "sources": {
                "official_pages": [p["url"] for p in research.get("pages") or []] if research.get("website_verdict") == "yes" else [],
                "external": [{"id": e["id"], "url": e["url"], "type": e["source_type"], "about_target": e["id"] in (research.get("external_about_target") or [])}
                             for e in research.get("external") or []],
                "search_queries": (research.get("grounding") or {}).get("queries", []),
                "source_doc_ids": src_doc,
            },
            "previous_values": previous,
            "written": written,
            "needs_manual_review": status != "ENRICHED" or bool(website_issue),
        }

    @staticmethod
    def _profile_text(company, ex) -> str:
        parts = [company.get("display_name") or "", (ex.get("overview") or {}).get("text", ""),
                 (ex.get("business_model") or {}).get("text", ""),
                 "Products: " + ", ".join(p["name"] for p in ex.get("products") or []),
                 "Operations: " + ", ".join(o["name"] for o in ex.get("operations") or [])]
        return "\n".join(p for p in parts if p)

    def persist_failure(self, company: Dict[str, Any], related: Dict[str, List[Dict[str, Any]]], error: str, attempts: int) -> None:
        """Record a failure in the DB without touching existing data (only if no successful profile exists)."""
        prof = next((r for r in related.get("chunks", []) if r["chunk_index"] == CHUNK_PROFILE), None)
        if prof and (prof.get("metadata") or {}).get("status") in ("ENRICHED", "LIMITED", "NO_PUBLIC_INFORMATION"):
            return
        upsert_chunk(company["id"], CHUNK_PROFILE, f"{company.get('display_name')} - enrichment failed",
                     {"status": "FAILED", "research_version": RESEARCH_VERSION, "failed_at": _now(),
                      "error": error[:2000], "attempts": attempts, "needs_manual_review": True})
