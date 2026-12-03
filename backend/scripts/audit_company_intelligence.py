"""Company intelligence audit (read-only): every company in the NEBULA database, its profile, sector / subsector,
sources and official website, checked for completeness and consistency.

    cd backend
    .\\.venv\\Scripts\\python.exe scripts\\audit_company_intelligence.py            # with official-website checks
    .\\.venv\\Scripts\\python.exe scripts\\audit_company_intelligence.py --offline  # database only

Writes:
    docs/COMPANY_INTELLIGENCE_AUDIT.md                       the summary report
    storage/processed/company_intelligence_audit.json        one row per company, plus the consistency findings
    storage/processed/company_intelligence_corrections.json  proposed corrections (NOT applied)

Nothing in Supabase or the sector library is changed. Verification status per company:

    VERIFIED            official website reachable and identifies the company; sector + subsector classified
                        (classification VERIFIED); a description and at least one source document on record
    PARTIALLY_VERIFIED  classified, with some evidence (site, description or sources), but not all of the above
    UNVERIFIED          no source document, no description and no confirming website
    NEEDS_REVIEW        a conflict a person must look at: duplicate record / domain / alias, identity check,
                        unknown or general sector, website that does not identify the company, invalid website URL

Missing facts stay UNKNOWN; nothing is inferred or invented.
"""
from __future__ import annotations

import argparse
import asyncio
import collections
import html
import json
import os
import re
import sys
import time
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.config import settings  # noqa: E402
from app.database.supabase import supabase_manager  # noqa: E402
from app.services import sector_library as lib  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GENERIC = {"pvt", "private", "ltd", "limited", "llp", "inc", "co", "company", "corporation", "corp", "group", "india",
           "indian", "the", "and", "of", "industries", "industry", "enterprises", "solutions", "services", "technologies",
           "international", "global", "systems", "works", "products", "&"}
UA = "Mozilla/5.0 (compatible; NEBULA-company-audit/1.0)"


def fetch_all(table: str, cols: str) -> List[Dict[str, Any]]:
    c = supabase_manager.get_client()
    out, start = [], 0
    while True:
        r = c.table(table).select(cols).range(start, start + 999).execute()
        out += r.data or []
        if len(r.data or []) < 1000:
            return out
        start += 1000


def norm_name(s: str) -> str:
    s = re.sub(r"[^a-z0-9 ]", " ", (s or "").lower().replace("&", " and "))
    return " ".join(w for w in s.split() if w not in GENERIC)


def norm_domain(u: str) -> str:
    if not u:
        return ""
    host = urlparse(u if "://" in u else "https://" + u).netloc.lower()
    return host[4:] if host.startswith("www.") else host


def tokens(name: str) -> List[str]:
    return [w for w in norm_name(name).split() if len(w) >= 3]


def valid_url(u: str) -> bool:
    if not u:
        return False
    p = urlparse(u)
    return p.scheme in ("http", "https") and bool(re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}(:\d+)?", p.netloc.lower()))


async def check_sites(companies: List[Dict[str, Any]], concurrency: int = 12) -> Dict[str, Dict[str, Any]]:
    import httpx

    sem = asyncio.Semaphore(concurrency)
    out: Dict[str, Dict[str, Any]] = {}

    async def one(c: Dict[str, Any], client: "httpx.AsyncClient") -> None:
        url = c.get("website_url") or (f"https://{c['website_domain']}" if c.get("website_domain") else "")
        if not valid_url(url):
            out[c["id"]] = dict(checked=False, reason="no valid website URL")
            return
        async with sem:
            rec: Dict[str, Any] = dict(checked=True, url=url)
            try:
                r = await client.get(url)
                rec.update(status=r.status_code, final_url=str(r.url))
                if r.status_code < 400 and "html" in r.headers.get("content-type", "html"):
                    page = r.text[:300_000]
                    m = re.search(r"<title[^>]*>(.*?)</title>", page, re.I | re.S)
                    rec["title"] = html.unescape(re.sub(r"\s+", " ", m.group(1))).strip()[:200] if m else ""
                    d = (re.search(r'<meta[^>]+name=["\']description["\'][^>]*content=["\']([^"\']{10,600})', page, re.I)
                         or re.search(r'<meta[^>]+property=["\']og:description["\'][^>]*content=["\']([^"\']{10,600})', page, re.I))
                    rec["description"] = html.unescape(d.group(1)).strip()[:300] if d else ""
                    hay = " ".join([rec["title"], rec["description"], norm_domain(str(r.url))]).lower()
                    rec["text_sample"] = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", page[:60_000])).lower()[:20_000]
                    want = tokens(c.get("display_name") or "") + tokens(c.get("legal_name") or "")
                    rec["name_on_site"] = bool(want) and any(t in hay or t in rec["text_sample"] for t in want)
                    rec["domain_matches"] = norm_domain(str(r.url)).split(".")[0] in norm_domain(url) or \
                        norm_domain(url).split(".")[0] in norm_domain(str(r.url))
            except Exception as exc:  # noqa: BLE001
                rec.update(status=None, error=type(exc).__name__)
            rec.pop("text_sample", None)
            out[c["id"]] = rec

    async with httpx.AsyncClient(timeout=12.0, follow_redirects=True, headers={"User-Agent": UA}, verify=False) as client:
        await asyncio.gather(*(one(c, client) for c in companies))
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true", help="skip the official-website checks")
    args = ap.parse_args()
    t0 = time.time()
    companies = fetch_all("companies", "id,legal_name,display_name,website_url,website_domain,description,verification_status,"
                                       "confidence_score,headquarters_city,headquarters_country,last_verified_at")
    aliases = fetch_all("company_aliases", "company_id,alias,normalized_alias")
    cind = fetch_all("company_industries", "company_id,industry_id,is_primary")
    inds = {i["id"]: i for i in fetch_all("industries", "id,name,slug,parent_industry_id")}
    logos = fetch_all("company_logos", "company_id,is_primary,verification_status,source_url")
    docs = fetch_all("source_documents", "id,company_id,source_url,verification_status")
    prods = fetch_all("company_products", "company_id,source_document_id")
    ops = fetch_all("company_operations", "company_id,source_document_id")
    techs = fetch_all("company_technologies", "company_id,source_document_id")
    locs = fetch_all("company_locations", "company_id,source_document_id")
    print(f"read {len(companies)} companies from Supabase in {time.time() - t0:.1f}s")
    sites = {} if args.offline else asyncio.run(check_sites(companies))
    if sites:
        print(f"checked {sum(1 for s in sites.values() if s.get('checked'))} official websites")

    by_company: Dict[str, Dict[str, list]] = collections.defaultdict(lambda: collections.defaultdict(list))
    for name, rows in (("aliases", aliases), ("industries", cind), ("logos", logos), ("docs", docs), ("products", prods),
                       ("operations", ops), ("technologies", techs), ("locations", locs)):
        for r in rows:
            by_company[r.get("company_id")][name].append(r)
    ids = {c["id"] for c in companies}

    # ---- duplicates
    names = collections.defaultdict(list)
    domains = collections.defaultdict(list)
    for c in companies:
        names[norm_name(c.get("display_name") or c.get("legal_name"))].append(c["id"])
        d = norm_domain(c.get("website_url") or c.get("website_domain") or "")
        if d:
            domains[d].append(c["id"])
    dup_names = {k: v for k, v in names.items() if k and len(v) > 1}
    dup_domains = {k: v for k, v in domains.items() if len(v) > 1}
    alias_owner = collections.defaultdict(set)
    for a in aliases:
        alias_owner[norm_name(a.get("alias") or "")].add(a["company_id"])
    for c in companies:
        alias_owner[norm_name(c.get("display_name") or "")].add(c["id"])
    dup_aliases = {k: sorted(v) for k, v in alias_owner.items() if k and len(v) > 1}
    in_dup = collections.defaultdict(list)
    for kind, groups in (("same name", dup_names), ("same website domain", dup_domains), ("shared alias", dup_aliases)):
        for key, members in groups.items():
            for cid in members:
                in_dup[cid].append(f"{kind}: {key} ({len(members)} records)")

    # ---- industries: inconsistent spellings, companies without one
    ind_norm = collections.defaultdict(list)
    for i in inds.values():
        ind_norm[norm_name(i["name"])].append(i["name"])
    ind_variants = {k: v for k, v in ind_norm.items() if len(set(v)) > 1}

    # ---- the sector library (sector / subsector taxonomy), matched to the database
    lib_rows = lib.classification_rows()
    matched_lib = set()
    rows: List[Dict[str, Any]] = []
    corrections: List[Dict[str, Any]] = []
    for c in companies:
        cid = c["id"]
        name = c.get("display_name") or c.get("legal_name") or ""
        b = by_company[cid]
        row = lib.classify(name, c.get("legal_name")) or {}
        if row:
            matched_lib.add(row.get("no"))
        sector, sub, cls = row.get("sector_id"), row.get("subsector"), row.get("status") or "UNCLASSIFIED"
        if sector and sector not in lib.sectors():
            corrections.append(dict(company_id=cid, company=name, field="sector", issue=f"unknown sector id {sector}"))
        if sector and sub and not lib.subsector(sector, sub):
            corrections.append(dict(company_id=cid, company=name, field="subsector", issue=f"unknown subsector {sub} for {sector}"))
        site = sites.get(cid, {})
        url = c.get("website_url") or (f"https://{c['website_domain']}" if c.get("website_domain") else "")
        url_ok = valid_url(url)
        if c.get("website_url") and c.get("website_domain") and norm_domain(c["website_url"]) != norm_domain(c["website_domain"]):
            corrections.append(dict(company_id=cid, company=name, field="website_domain",
                                    issue=f"website_url host {norm_domain(c['website_url'])} differs from website_domain "
                                          f"{norm_domain(c['website_domain'])}", proposal="review which is official"))
        reachable = bool(site.get("status")) and site["status"] < 400
        site_confirms = reachable and site.get("name_on_site")
        industries = [inds[x["industry_id"]]["name"] for x in b["industries"] if x.get("industry_id") in inds]
        primaries = [x for x in b["industries"] if x.get("is_primary")]
        primary_logos = [x for x in b["logos"] if x.get("is_primary")]
        unsourced = sum(1 for k in ("products", "operations", "technologies", "locations") for x in b[k] if not x.get("source_document_id"))
        source_urls = sorted({d["source_url"] for d in b["docs"] if d.get("source_url")})
        reasons: List[str] = []
        if in_dup.get(cid):
            reasons += in_dup[cid]
        if row.get("identity_check"):
            reasons.append(f"identity check: {row['identity_check']}")
        if cls in ("UNKNOWN", "UNCLASSIFIED") or not sector:
            reasons.append("sector unknown")
        elif sector == lib.GENERAL:
            reasons.append("classified only as general")
        if url and not url_ok:
            reasons.append(f"invalid website URL: {url}")
        if reachable and site.get("name_on_site") is False:
            reasons.append("the official website does not show the company's name")
        if len(primaries) > 1:
            reasons.append(f"{len(primaries)} primary industries")
        if len(primary_logos) > 1:
            reasons.append(f"{len(primary_logos)} primary logos")
        evidence = sum([bool(c.get("description")), bool(b["docs"]), bool(site_confirms)])
        if reasons:
            status = "NEEDS_REVIEW"
        elif site_confirms and sector and sub and cls == "VERIFIED" and c.get("description") and b["docs"]:
            status = "VERIFIED"
        elif evidence == 0:
            status = "UNVERIFIED"
        else:
            status = "PARTIALLY_VERIFIED"
        if not sub and sector and sector != lib.GENERAL:
            default = lib.default_subsector(sector) if hasattr(lib, "default_subsector") else None
            corrections.append(dict(company_id=cid, company=name, field="subsector", issue="subsector missing",
                                    proposal=f"review; sector default would be {default}" if default else "review"))
        rows.append(dict(
            company_id=cid, name=name, legal_name=c.get("legal_name"), website=url or None, website_valid=url_ok,
            website_status=site.get("status"), website_error=site.get("error") or site.get("reason"),
            website_title=site.get("title"), website_description=site.get("description"),
            name_on_site=site.get("name_on_site"), description=bool(c.get("description")),
            db_verification=c.get("verification_status"), sector=sector or "UNKNOWN", subsector=sub or "UNKNOWN",
            sector_label=row.get("sector_label"), subsector_label=row.get("subsector_label"), classification=cls,
            industries=industries or ["UNKNOWN"], products=len(b["products"]), operations=len(b["operations"]),
            technologies=len(b["technologies"]), locations=len(b["locations"]), source_documents=len(b["docs"]),
            source_urls=source_urls[:5], facts_without_source=unsourced, logos=len(b["logos"]),
            primary_logo_verified=any(x.get("verification_status") in ("verified", "VERIFIED", "approved") for x in primary_logos),
            status=status, review_reasons=reasons))

    orphans = {k: sum(len(v) for v in d.values()) for k, d in by_company.items() if k not in ids and k is not None}
    lib_unmatched = [r["name"] for r in lib_rows if r.get("no") not in matched_lib]
    counts = collections.Counter(r["status"] for r in rows)
    out = dict(generated_at=time.strftime("%Y-%m-%d %H:%M"), websites_checked=not args.offline, totals=dict(counts),
               companies=rows, duplicates=dict(names=dup_names, domains=dup_domains, aliases=dup_aliases),
               industry_spelling_variants=ind_variants, orphan_records=orphans, library_without_company=lib_unmatched)
    with open(os.path.join(str(settings.STORAGE_PROCESSED_DIR), "company_intelligence_audit.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=1, ensure_ascii=False)
    with open(os.path.join(str(settings.STORAGE_PROCESSED_DIR), "company_intelligence_corrections.json"), "w", encoding="utf-8") as fh:
        json.dump(corrections, fh, indent=1, ensure_ascii=False)
    write_report(out, corrections)
    print(json.dumps(out["totals"]), f"{len(corrections)} proposed corrections", f"{time.time() - t0:.0f}s")


def write_report(a: Dict[str, Any], corrections: List[Dict[str, Any]]) -> None:
    rows = a["companies"]
    t = a["totals"]
    miss_sector = [r for r in rows if r["sector"] == "UNKNOWN"]
    miss_sub = [r for r in rows if r["subsector"] == "UNKNOWN" and r["sector"] != "UNKNOWN"]
    review = [r for r in rows if r["status"] == "NEEDS_REVIEW"]
    no_site = [r for r in rows if not r["website"]]
    unreachable = [r for r in rows if r["website"] and a["websites_checked"] and not (r["website_status"] and r["website_status"] < 400)]
    reason_count = collections.Counter(x.split(":")[0] for r in review for x in r["review_reasons"])
    lines = [
        "# Company intelligence audit", "",
        f"Generated {a['generated_at']} by `backend/scripts/audit_company_intelligence.py` (read-only: nothing in Supabase or "
        f"the sector library was changed). Official websites {'were' if a['websites_checked'] else 'were NOT'} checked.", "",
        "## Totals", "",
        "| | Companies |", "|---|---:|",
        f"| Reviewed | {len(rows)} |",
        f"| VERIFIED | {t.get('VERIFIED', 0)} |",
        f"| PARTIALLY_VERIFIED | {t.get('PARTIALLY_VERIFIED', 0)} |",
        f"| UNVERIFIED | {t.get('UNVERIFIED', 0)} |",
        f"| NEEDS_REVIEW | {t.get('NEEDS_REVIEW', 0)} |",
        f"| Missing sector | {len(miss_sector)} |",
        f"| Missing subsector | {len(miss_sub)} |",
        f"| In a duplicate group (name / domain / alias) | {sum(1 for r in rows if any(x.startswith(('same name', 'same website', 'shared alias')) for x in r['review_reasons']))} |",
        f"| No website on record | {len(no_site)} |",
        f"| Website unreachable or blocking automated checks | {len(unreachable)} |",
        f"| Facts (products, operations, technologies, locations) without a source document | {sum(r['facts_without_source'] for r in rows)} |",
        "",
        "## Why records need review", "",
        "| Reason | Companies |", "|---|---:|",
        *[f"| {k} | {v} |" for k, v in reason_count.most_common()],
        "",
        "## Status rules", "",
        "- **VERIFIED**: official website reachable and showing the company's name; sector and subsector classified "
        "(classification VERIFIED); a description and at least one source document on record.",
        "- **PARTIALLY_VERIFIED**: classified, with some evidence (website, description or sources) but not all of it.",
        "- **UNVERIFIED**: no source document, no description and no confirming website.",
        "- **NEEDS_REVIEW**: a conflict for a person to resolve (listed per company in the JSON).",
        "- Unknown facts stay `UNKNOWN`; nothing was inferred.", "",
        "## Duplicates", "",
        f"- Same normalised name: {len(a['duplicates']['names'])} groups",
        f"- Same website domain: {len(a['duplicates']['domains'])} groups",
        f"- Alias shared between companies: {len(a['duplicates']['aliases'])} groups",
        *[f"  - `{k}`: {len(v)} records" for k, v in list(a['duplicates']['domains'].items())[:15]],
        "",
        "## Taxonomy consistency", "",
        f"- Industry names with spelling variants: {len(a['industry_spelling_variants'])}"
        + ("".join(f"\n  - {v}" for v in a["industry_spelling_variants"].values())),
        f"- Sector-library entries with no matching company in Supabase: {len(a['library_without_company'])}"
        + ("".join(f"\n  - {n}" for n in a["library_without_company"][:20])),
        f"- Records pointing to a company that does not exist (orphans): {len(a['orphan_records'])}",
        "",
        "## Proposed corrections (not applied)", "",
        f"{len(corrections)} proposals in `storage/processed/company_intelligence_corrections.json`. None was applied: "
        "each needs a person to confirm it against the official website.", "",
        *[f"- {c['company']}: {c['field']} — {c['issue']}" for c in corrections[:30]],
        "",
        "## Records needing review (first 60)", "",
        "| Company | Sector / subsector | Reasons |", "|---|---|---|",
        *[f"| {r['name']} | {r['sector']} / {r['subsector']} | {'; '.join(r['review_reasons'])} |" for r in review[:60]],
        "",
        "Full per-company detail (website status, title, sources, counts) is in "
        "`backend/storage/processed/company_intelligence_audit.json`.",
    ]
    with open(os.path.join(ROOT, "docs", "COMPANY_INTELLIGENCE_AUDIT.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
