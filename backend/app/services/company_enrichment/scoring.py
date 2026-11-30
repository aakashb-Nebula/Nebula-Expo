"""Explainable company-profile quality score (0-100) and classification.

Every component returns (points, max, reason) so a score can always be explained from
actual profile content. Generic text earns nothing: navigation-text "products",
boilerplate overviews and uncited facts are excluded before counting.
"""
from typing import Any, Dict, List, Tuple

from .config import CHUNK_ECI, CHUNK_KINDS, CHUNK_NEBULA, CHUNK_OPPORTUNITIES, CHUNK_PROFILE
from .text_utils import is_meaningful_item, overview_quality

CLASSIFICATIONS = ["COMPLETE", "PARTIAL", "WEAK", "UNVERIFIED", "NEEDS_ENRICHMENT"]
OFFICIAL_SOURCE_TYPES = {"website", "html"}
EXTERNAL_SOURCE_TYPES = {"news", "directory", "report", "pdf", "other"}


def build_view(company: Dict[str, Any], related: Dict[str, List[Dict[str, Any]]], industries: Dict[str, Any]) -> Dict[str, Any]:
    chunks = {CHUNK_KINDS[c["chunk_index"]]: (c.get("metadata") or {}) for c in related.get("chunks", [])}
    inds = []
    for ci in related.get("company_industries", []):
        ind = industries.get(ci["industry_id"]) or {}
        inds.append({"slug": ind.get("slug"), "is_primary": ci.get("is_primary")})
    return {
        "company": company,
        "aliases": related.get("company_aliases", []),
        "industries": inds,
        "locations": related.get("company_locations", []),
        "logos": related.get("company_logos", []),
        "products": related.get("company_products", []),
        "operations": related.get("company_operations", []),
        "technologies": related.get("company_technologies", []),
        "sources": related.get("source_documents", []),
        "profile": chunks.get("enrichment_profile"),
        "opportunities": chunks.get("opportunities"),
        "nebula": chunks.get("nebula_mapping"),
        "eci": chunks.get("eci_phase_mapping"),
    }


def facts(view: Dict[str, Any]) -> Dict[str, Any]:
    """Derived counts used by both scoring and dataset validation."""
    c = view["company"]
    prof = view.get("profile") or {}
    ident = prof.get("identity") or {}
    products = [p for p in view["products"] if is_meaningful_item(p.get("name"))]
    ops = [o for o in view["operations"] if is_meaningful_item(o.get("operation_name"))]
    documented_ops = [o for o in ops if o.get("evidence_status") == "publicly_documented"]
    official = [s for s in view["sources"] if s.get("source_type") in OFFICIAL_SOURCE_TYPES and s.get("verification_status") == "verified"]
    external = [s for s in view["sources"] if s.get("source_type") in EXTERNAL_SOURCE_TYPES]
    if prof:
        identity_verified = bool(ident.get("website_verified") or ident.get("external_identity_confirmed"))
        website_verified = bool(ident.get("website_verified"))
        identity_basis = "re-verified by enrichment"
    else:
        identity_verified = c.get("verification_status") == "verified" and bool(c.get("website_url"))
        website_verified = False   # never verified against page content before enrichment
        identity_basis = "stored flag only (not re-verified)"
    opp = view.get("opportunities") or {}
    opps = opp.get("opportunities") or []
    primary = next((o for o in opps if o.get("is_primary")), opps[0] if opps else None)
    eci_phases = (view.get("eci") or {}).get("phases") or []
    eci_specific = [p for p in eci_phases if (p.get("company_specific_examples") or [])]
    nebula = (view.get("nebula") or {}).get("services") or []
    return {
        "identity_verified": identity_verified,
        "identity_basis": identity_basis,
        "website_verified": website_verified,
        "has_website": bool(c.get("website_url")),
        "overview_quality": overview_quality(c.get("description")),
        "meaningful_products": len(products),
        "products_with_description": sum(1 for p in products if len((p.get("description") or "").strip()) >= 20),
        "product_categories": len({(p.get("category") or "").strip().lower() for p in products if p.get("category")}),
        "operations": len(ops),
        "documented_operations": len(documented_ops),
        "operations_with_description": sum(1 for o in documented_ops if len((o.get("description") or "").strip()) >= 30),
        "operation_functions": len({(o.get("operation_category") or o.get("department") or "").lower() for o in documented_ops} - {""}),
        "technologies": len([t for t in view["technologies"] if is_meaningful_item(t.get("technology_name"))]),
        "locations": len(view["locations"]),
        "aliases": len(view["aliases"]),
        "official_sources": len(official),
        "external_sources": len(external),
        "sources": len(view["sources"]),
        "primary_industry": next((i["slug"] for i in view["industries"] if i.get("is_primary")), None),
        "sub_industry": prof.get("sub_industry"),
        "citation_rate": prof.get("fact_citation_rate"),
        "enrichment_status": prof.get("status"),
        "research_version": prof.get("research_version"),
        "opportunity_count": len(opps),
        "primary_opportunity_class": (primary or {}).get("evidence_classification"),
        "primary_has_support": bool((primary or {}).get("supporting_facts")),
        "evidence_classes": [o.get("evidence_classification") for o in opps],
        "nebula_services": len(nebula),
        "nebula_with_capabilities": sum(1 for s in nebula if s.get("capability_ids")),
        "eci_phases": len(eci_phases),
        "eci_specific_phases": len(eci_specific),
    }


def _c(points: float, mx: int, reason: str) -> Tuple[float, int, str]:
    return (round(min(points, mx), 1), mx, reason)


def score_view(view: Dict[str, Any]) -> Dict[str, Any]:
    f = facts(view)
    b: Dict[str, Tuple[float, int, str]] = {}

    # 1. Identity verification (15)
    if f["website_verified"]:
        pts, why = 10, "official website fetched and matched to company"
    elif f["identity_verified"] and view.get("profile"):
        pts, why = 7, "identity confirmed by credible external sources (no verified website)"
    elif f["identity_verified"]:
        pts, why = 5, "website on record, marked verified by earlier pipeline but never content-checked"
    else:
        pts, why = 0, "identity not verified"
    c = view["company"]
    if f["identity_verified"] and c.get("headquarters_city") and (view.get("profile") or {}).get("hq_cited"):
        pts += 3; why += "; HQ cited"
    if f["aliases"]:
        pts += 2; why += "; alternate names"
    b["identity"] = _c(pts, 15, why)

    # 2. Overview (10)
    oq = f["overview_quality"]
    b["overview"] = _c({"detailed": 10, "usable": 6, "short": 2}.get(oq, 0), 10, f"overview {oq}")

    # 3. Industry specificity (8)
    pts = 0
    if f["primary_industry"] and f["primary_industry"] != "other":
        pts += 4 if view.get("profile") else 2
    if f["sub_industry"]:
        pts += 4
    b["industry"] = _c(pts, 8, f"industry={f['primary_industry']}, sub_industry={f['sub_industry'] or '-'}")

    # 4. Operational understanding (15)
    pts = f["operations_with_description"] * 3 + (f["documented_operations"] - f["operations_with_description"]) * 1
    pts = min(pts, 12) + (3 if f["operation_functions"] >= 2 else 0)
    b["operations"] = _c(pts, 15, f"{f['documented_operations']} documented ops ({f['operations_with_description']} described), {f['operation_functions']} functions")

    # 5. Products / services (12)
    pts = f["products_with_description"] * 2 + (f["meaningful_products"] - f["products_with_description"]) * 1
    pts = min(pts, 10) + (2 if f["product_categories"] >= 2 else 0)
    b["products"] = _c(pts, 12, f"{f['meaningful_products']} meaningful products ({f['products_with_description']} described)")

    # 6. Source quality (12)
    pts = min(f["official_sources"] * 2, 8) + min(f["external_sources"], 4)
    b["sources"] = _c(pts, 12, f"{f['official_sources']} official pages, {f['external_sources']} external sources")

    # 7. Evidence quality (8)
    if f["citation_rate"] is not None:
        pts = 8 * float(f["citation_rate"])
        why = f"{round(100 * float(f['citation_rate']))}% of extracted facts cite a source"
    else:
        linked = [r for r in view["products"] + view["operations"] if r.get("source_document_id")]
        total = len(view["products"]) + len(view["operations"])
        pts = 3 * (len(linked) / total) if total else 0
        why = "pre-enrichment: rows linked to a homepage snapshot only"
    b["evidence"] = _c(pts, 8, why)

    # 8. Pain-point relevance (10)
    cls = f["primary_opportunity_class"]
    pts = 0
    if f["opportunity_count"]:
        pts = 3 + {"CONFIRMED": 4, "INFERRED": 3, "ILLUSTRATIVE": 1}.get(cls or "", 0) + (3 if f["primary_has_support"] else 0)
    b["pain_points"] = _c(pts, 10, f"{f['opportunity_count']} opportunities, primary={cls or '-'}")

    # 9. NEBULA mapping (5)
    pts = 4 * min(f["nebula_services"], 3) / 3 + (1 if f["nebula_with_capabilities"] else 0)
    b["nebula_mapping"] = _c(pts, 5, f"{f['nebula_services']} catalogue services mapped")

    # 10. ECI completeness (5)
    b["eci_mapping"] = _c(5 * f["eci_specific_phases"] / 7, 5, f"{f['eci_specific_phases']}/7 phases with company-specific examples")

    score = round(sum(v[0] for v in b.values()), 1)

    if not f["identity_verified"]:
        cls_out = "UNVERIFIED"
    elif (score >= 75 and f["documented_operations"] >= 2 and f["meaningful_products"] >= 2
          and f["overview_quality"] in ("detailed", "usable")
          and f["primary_opportunity_class"] in ("CONFIRMED", "INFERRED")
          and f["eci_specific_phases"] == 7 and f["nebula_services"] >= 2):
        cls_out = "COMPLETE"
    elif score >= 50:
        cls_out = "PARTIAL"
    elif score >= 30:
        cls_out = "WEAK"
    else:
        cls_out = "NEEDS_ENRICHMENT"

    return {
        "score": score,
        "classification": cls_out,
        "breakdown": {k: {"points": v[0], "max": v[1], "reason": v[2]} for k, v in b.items()},
        "facts": f,
    }
