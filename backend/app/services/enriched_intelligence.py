"""Read-side access to persisted company enrichment (knowledge_chunks 9001-9004) for the exhibition app.

The enrichment pipeline (app/services/company_enrichment) stores structured, evidence-classified intelligence.
This module lets the visitor pipeline prefer it over runtime-generated or template content. Quality scores
are kept internal: nothing here is meant to be shown to visitors verbatim except visitor-facing framings.
"""
import time
from typing import Any, Dict, List, Optional

from app.core.logging import get_logger
from app.database.supabase import supabase_manager

logger = get_logger("services.enriched_intelligence")

KINDS = {9001: "profile", 9002: "opportunities", 9003: "nebula", 9004: "eci"}
USABLE_STATUSES = {"ENRICHED", "LIMITED", "NO_PUBLIC_INFORMATION"}
_CACHE: Dict[str, Any] = {}
_TTL_S = 300

# Evidence classification -> existing OpportunityClassification enum (ILLUSTRATIVE has no direct equivalent).
CLASS_MAP = {"CONFIRMED": "CONFIRMED", "INFERRED": "INFERRED", "ILLUSTRATIVE": "ASSUMED", "UNKNOWN": "UNKNOWN"}


def get_enrichment(company_id: Optional[str]) -> Optional[Dict[str, Any]]:
    """Return {'profile','opportunities','nebula','eci'} metadata for a company, or None if not enriched."""
    if not company_id or company_id.startswith("unverified-"):
        return None
    hit = _CACHE.get(company_id)
    if hit and time.monotonic() - hit[0] < _TTL_S:
        return hit[1]
    out: Optional[Dict[str, Any]] = None
    try:
        rows = (supabase_manager.get_client().table("knowledge_chunks").select("chunk_index,metadata")
                .eq("domain", "company").eq("company_id", company_id).in_("chunk_index", list(KINDS)).execute().data) or []
        data = {KINDS[r["chunk_index"]]: r.get("metadata") or {} for r in rows}
        if (data.get("profile") or {}).get("status") in USABLE_STATUSES:
            out = data
    except Exception as exc:  # noqa: BLE001 - never break the visitor flow
        logger.warning("could not read enrichment for %s: %s", company_id, exc)
        return None
    _CACHE[company_id] = (time.monotonic(), out)
    return out


def enriched_at(company_id: Optional[str]) -> Optional[str]:
    e = get_enrichment(company_id)
    return (e or {}).get("profile", {}).get("enriched_at")


def to_business_opportunities(enr: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Map persisted opportunities to BusinessOpportunity dicts, primary first."""
    opps = (enr.get("opportunities") or {}).get("opportunities") or []
    srcs = (enr.get("profile") or {}).get("sources") or {}
    url_by_id = {f"W{i + 1}": u for i, u in enumerate(srcs.get("official_pages") or [])}
    url_by_id.update({e["id"]: e["url"] for e in srcs.get("external") or [] if e.get("about_target")})
    nebula = {m["service_id"]: m for m in (enr.get("nebula") or {}).get("services") or []}
    phases = {p["phase_number"]: p for p in (enr.get("eci") or {}).get("phases") or []}
    # Conventional (non-AI) path = the company's Phase 1 foundation work; AI path = mapped NEBULA application.
    p1 = phases.get(1) or {}
    foundation = "; ".join(p1.get("company_specific_examples") or []) or p1.get("company_specific_focus") or None
    out = []
    ranked = [o for o in sorted(opps, key=lambda x: x.get("priority_rank", 99)) if o.get("evidence_classification") != "UNKNOWN"]
    for i, o in enumerate(ranked):  # same ordering as nebula_service_names_for()
        cls = o.get("evidence_classification", "UNKNOWN")
        apps = [nebula[s]["potential_application"] for s in o.get("nebula_service_ids") or [] if s in nebula]
        refs = [url_by_id[s] for s in o.get("supporting_source_ids") or [] if s in url_by_id]
        out.append({
            "opportunity_id": f"ENR-{i + 1:03d}",
            "title": o.get("title", ""),
            "related_company_activity": (o.get("supporting_facts") or [o.get("description", "")])[0][:400],
            "supporting_evidence": list(o.get("supporting_facts") or [])[:5],
            "potential_improvement_area": (o.get("business_function") or "operations").replace("_", " "),
            "relevance_explanation": o.get("why_relevant") or o.get("description", ""),
            "proposed_approach": apps[0] if apps else o.get("description", ""),
            "expected_business_benefit": o.get("presentation_framing") or o.get("description", ""),
            "visitor_confirmation_required": ([] if cls == "CONFIRMED" else
                                              [f"Does '{o.get('title', '')}' reflect a current priority for your team?"]),
            "confidence_level": float(o.get("confidence") or 0.0),
            "classification": CLASS_MAP.get(cls, "UNKNOWN"),
            "evidence_references": refs or (srcs.get("official_pages") or [])[:1],
            "improvement_approach": "hybrid" if foundation else "with_ai",
            "without_ai_alternative": foundation or "Standardise and digitise the underlying records and workflow first.",
            "with_ai_enhancement": apps[0] if apps else o.get("description", ""),
            "prerequisites_and_dependencies": ["Digital foundation (ECI Phase 1)", "Visitor confirmation of priority"]
                                              if cls != "CONFIRMED" else ["Digital foundation (ECI Phase 1)"],
            "priority_score": round(max(0.1, 1.0 - 0.1 * i), 2),
            "feasibility": "HIGH" if cls in ("CONFIRMED", "INFERRED") else "FOUNDATIONAL",
        })
    return out


def nebula_service_names_for(enr: Dict[str, Any], opportunity_index: int) -> List[str]:
    """Catalogue service names the enrichment mapped to the n-th (priority-ordered) opportunity."""
    opps = sorted((enr.get("opportunities") or {}).get("opportunities") or [], key=lambda x: x.get("priority_rank", 99))
    opps = [o for o in opps if o.get("evidence_classification") != "UNKNOWN"]
    if opportunity_index >= len(opps):
        return []
    return list(opps[opportunity_index].get("nebula_service_names") or [])


def eci_phase_context(enr: Dict[str, Any]) -> Dict[int, Dict[str, Any]]:
    """phase_number -> {focus, examples, classification} for phases with company-specific content."""
    out = {}
    for p in (enr.get("eci") or {}).get("phases") or []:
        if p.get("company_specific_examples"):
            out[int(p["phase_number"])] = {"focus": p.get("company_specific_focus", ""),
                                           "examples": p["company_specific_examples"],
                                           "classification": p.get("evidence_classification", "ILLUSTRATIVE")}
    return out
