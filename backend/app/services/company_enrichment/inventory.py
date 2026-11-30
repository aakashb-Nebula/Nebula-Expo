"""Phase 1 inventory and Phase 11 dataset validation, computed directly from Supabase."""
import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List

from .config import REPORTS_DIR
from .db import load_snapshot
from .scoring import build_view, score_view
from .text_utils import domain_of, normalize_name

SHARED_DOMAINS = {
    "google.com", "facebook.com", "linkedin.com", "indiamart.com", "justdial.com",
    "instagram.com", "youtube.com", "twitter.com", "x.com", "wikipedia.org", "tradeindia.com",
}


def find_duplicates(companies: List[Dict[str, Any]]) -> Dict[str, Any]:
    by_name, by_domain, by_legal = defaultdict(list), defaultdict(list), defaultdict(list)
    for c in companies:
        n = normalize_name(c.get("display_name") or c.get("legal_name") or "")
        if n:
            by_name[n].append(c)
        ln = normalize_name(c.get("legal_name") or "")
        if len(ln) >= 4:
            by_legal[ln].append(c)
        d = (c.get("website_domain") or domain_of(c.get("website_url"))).lower()
        if d and d not in SHARED_DOMAINS:
            by_domain[d].append(c)
    fmt = lambda grp: [{"id": x["id"], "display_name": x["display_name"], "website": x.get("website_url")} for x in grp]
    name_dups = {k: fmt(v) for k, v in by_name.items() if len(v) > 1}
    domain_dups = {k: fmt(v) for k, v in by_domain.items() if len(v) > 1}
    legal_dups = {k: fmt(v) for k, v in by_legal.items() if len(v) > 1}
    return {
        "same_normalized_name": name_dups,
        "same_website_domain": domain_dups,
        "same_legal_name": legal_dups,
        "records_in_name_duplicate_groups": sum(len(v) for v in name_dups.values()),
        "records_in_domain_groups": sum(len(v) for v in domain_dups.values()),
    }


def run_inventory(label: str = "inventory", write: bool = True) -> Dict[str, Any]:
    snap = load_snapshot()
    companies = snap["companies"]
    rows = []
    for c in companies:
        view = build_view(c, snap["related"].get(c["id"], {}), snap["industries"])
        s = score_view(view)
        f = s["facts"]
        rows.append({
            "id": c["id"],
            "display_name": c["display_name"],
            "website_url": c.get("website_url"),
            "verification_status": c.get("verification_status"),
            "score": s["score"],
            "classification": s["classification"],
            "facts": f,
            "breakdown": s["breakdown"],
        })

    n = len(rows)
    F = lambda pred: sum(1 for r in rows if pred(r["facts"]))
    ev_primary = Counter(r["facts"]["primary_opportunity_class"] or "NONE" for r in rows)
    ev_all = Counter(cls for r in rows for cls in r["facts"]["evidence_classes"])
    status = Counter(r["facts"]["enrichment_status"] or "NOT_ENRICHED" for r in rows)
    dups = find_duplicates(companies)

    summary = {
        "label": label,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total_company_records": n,
        "unique_companies_by_normalized_name": n - sum(len(v) - 1 for v in dups["same_normalized_name"].values()),
        "duplicates": {
            "normalized_name_groups": len(dups["same_normalized_name"]),
            "website_domain_groups": len(dups["same_website_domain"]),
            "legal_name_groups": len(dups["same_legal_name"]),
        },
        "verification_status_field": dict(Counter(r["verification_status"] for r in rows)),
        "with_website_on_record": F(lambda f: f["has_website"]),
        "with_content_verified_website": F(lambda f: f["website_verified"]),
        "identity_verified": F(lambda f: f["identity_verified"]),
        "overview_quality": dict(Counter(r["facts"]["overview_quality"] for r in rows)),
        "with_usable_overview": F(lambda f: f["overview_quality"] in ("usable", "detailed")),
        "with_detailed_overview": F(lambda f: f["overview_quality"] == "detailed"),
        "with_any_product_rows": sum(1 for c in companies if snap["related"].get(c["id"], {}).get("company_products")),
        "with_meaningful_products": F(lambda f: f["meaningful_products"] >= 1),
        "with_2plus_described_products": F(lambda f: f["products_with_description"] >= 2),
        "with_any_operation_rows": F(lambda f: f["operations"] >= 1),
        "with_described_documented_operations": F(lambda f: f["operations_with_description"] >= 1),
        "with_technologies": F(lambda f: f["technologies"] >= 1),
        "with_locations": F(lambda f: f["locations"] >= 1),
        "with_aliases": F(lambda f: f["aliases"] >= 1),
        "with_any_sources": F(lambda f: f["sources"] >= 1),
        "with_external_sources": F(lambda f: f["external_sources"] >= 1),
        "with_primary_industry": F(lambda f: bool(f["primary_industry"])),
        "with_sub_industry": F(lambda f: bool(f["sub_industry"])),
        "with_pain_point_classification": F(lambda f: f["opportunity_count"] >= 1),
        "with_evidence_backed_pain_point": F(lambda f: "CONFIRMED" in f["evidence_classes"]),
        "with_inferred_opportunity": F(lambda f: "INFERRED" in f["evidence_classes"]),
        "with_nebula_mapping": F(lambda f: f["nebula_services"] >= 1),
        "with_complete_nebula_mapping": F(lambda f: f["nebula_services"] >= 2 and f["nebula_with_capabilities"] >= 1),
        "with_eci_mapping": F(lambda f: f["eci_phases"] >= 1),
        "with_complete_eci_mapping": F(lambda f: f["eci_specific_phases"] == 7),
        "enrichment_status": dict(status),
        "quality_distribution": dict(Counter(r["classification"] for r in rows)),
        "mean_quality_score": round(sum(r["score"] for r in rows) / n, 1) if n else 0,
        "primary_pain_point_evidence": dict(ev_primary),
        "all_opportunity_evidence": dict(ev_all),
    }
    report = {"summary": summary, "duplicates": dups, "companies": rows}
    if write:
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        path = REPORTS_DIR / f"{label}_{stamp}.json"
        path.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
        (REPORTS_DIR / f"{label}_latest.json").write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
        report["path"] = str(path)
    return report
