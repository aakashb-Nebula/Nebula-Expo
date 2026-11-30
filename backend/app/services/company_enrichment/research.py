"""Phase 3: per-company research, website verification and cited fact extraction."""
import asyncio
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.core.logging import get_logger

from .config import ALIAS_TYPES, LOCATION_TYPES, VALID_INDUSTRY_SLUGS, EnrichmentConfig
from .llm import GeminiResearchClient
from .text_utils import (distinctive_tokens, domain_of, is_meaningful_item, looks_parked, name_matches_text,
                         registrable)
from .web import WebFetcher

logger = get_logger("enrichment.research")

DIRECTORY_DOMAINS = {"zaubacorp.com", "tofler.in", "thecompanycheck.com", "indiamart.com", "justdial.com",
                     "tradeindia.com", "falconebiz.com", "instafinancials.com", "crunchbase.com", "zoominfo.com",
                     "linkedin.com", "dnb.com", "ambitionbox.com", "glassdoor.co.in", "glassdoor.com",
                     "exportersindia.com", "tracxn.com", "screener.in", "moneycontrol.com", "bseindia.com",
                     "nseindia.com", "wikipedia.org", "pitchbook.com"}
# Legal / financial-distress statements are never used as exhibition pain points.
SENSITIVE_RE = re.compile(r"\b(court|case[s]?\b|litigation|lawsuit|petition|tribunal|nclt|insolven|bankrupt|"
                          r"debt|loan|charges? (of|on)|open charges|default|npa|credit rating|penalt|fraud|arrest|raid)", re.I)
MAX_LOCATIONS = 12
NEWS_HINTS = ("news", "times", "hindu", "economictimes", "business-standard", "livemint", "financialexpress",
              "thehindubusinessline", "moneycontrol", "deccan", "dtnext", "newindianexpress", "reuters", "pti")
OPERATION_FUNCTIONS = ["manufacturing", "engineering", "quality", "supply_chain", "distribution_logistics",
                       "service_delivery", "sales_customer", "research_development", "maintenance",
                       "project_execution", "administration", "other"]


def grounded_prompt(c: Dict[str, Any]) -> str:
    return f"""Research this specific company using web search. Accuracy matters more than completeness.

Company name on record: {c.get('display_name')}
Legal name on record: {c.get('legal_name') or 'unknown'}
Website on record (may be wrong or missing): {c.get('website_url') or 'none'}
Context: the record comes from an exhibition visitor list compiled in Coimbatore, Tamil Nadu, India. Many companies
are South Indian SMEs, but do not assume location. Several unrelated companies can share a name: identify which entity
matches the website on record (if any) and say so; list other same-name entities separately.

Report ONLY facts you found in search results about THIS company. Write "UNKNOWN" where nothing reliable exists.
Do not estimate revenues, defects, downtime, costs, productivity or technology stacks that are not publicly stated.

Use exactly these headings:
OFFICIAL_WEBSITE: <single URL or UNKNOWN>
OTHER_SAME_NAME_ENTITIES: <list or NONE>
IDENTITY: legal name, alternate/brand names, parent group, founding year, headquarters city/state/country, other locations
BUSINESS: what the company does, business model, industry and sub-industry, markets/geographies served, customer segments
PRODUCTS_AND_SERVICES: named products, product lines, services, brands
OPERATIONS: publicly described facilities, manufacturing processes, engineering, quality, supply chain, logistics, project delivery
TECHNOLOGY: publicly documented technologies, certifications (ISO etc.), digital/automation initiatives
NEWS_AND_INITIATIVES: dated news, expansions, investments, partnerships, transformation initiatives
PUBLIC_CHALLENGES: challenges explicitly reported for THIS company (e.g. in news or filings), else UNKNOWN
"""


EXTRACTION_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "identity": {
            "type": "object",
            "properties": {
                "official_name": {"type": "string"},
                "official_name_sources": {"type": "array", "items": {"type": "string"}},
                "alternate_names": {"type": "array", "items": {"type": "object", "properties": {
                    "name": {"type": "string"}, "alias_type": {"type": "string", "enum": ALIAS_TYPES},
                    "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["name", "alias_type", "sources"]}},
                "parent_company": {"type": "string"},
                "parent_company_sources": {"type": "array", "items": {"type": "string"}},
                "founded_year": {"type": "integer"},
                "founded_year_sources": {"type": "array", "items": {"type": "string"}},
                "company_type": {"type": "string"},
                "headquarters": {"type": "object", "properties": {
                    "city": {"type": "string"}, "state": {"type": "string"}, "country": {"type": "string"},
                    "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["city", "state", "country", "sources"]},
                "website_belongs_to_company": {"type": "string", "enum": ["yes", "no", "uncertain", "no_website"]},
                "identity_reasoning": {"type": "string"},
                "external_sources_about_target": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["official_name", "official_name_sources", "alternate_names", "headquarters",
                         "website_belongs_to_company", "identity_reasoning", "external_sources_about_target"],
        },
        "overview": {"type": "object", "properties": {"text": {"type": "string"}, "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["text", "sources"]},
        "business_model": {"type": "object", "properties": {"text": {"type": "string"}, "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["text", "sources"]},
        "industry": {"type": "object", "properties": {
            "primary_slug": {"type": "string", "enum": VALID_INDUSTRY_SLUGS},
            "industry_label": {"type": "string"}, "sub_industry": {"type": "string"},
            "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["primary_slug", "industry_label", "sub_industry", "sources"]},
        "markets_served": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["name", "sources"]}},
        "customer_segments": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["name", "sources"]}},
        "products": {"type": "array", "items": {"type": "object", "properties": {
            "name": {"type": "string"}, "kind": {"type": "string", "enum": ["product", "product_line", "service", "brand"]},
            "category": {"type": "string"}, "description": {"type": "string"}, "url": {"type": "string"},
            "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["name", "kind", "category", "description", "sources"]}},
        "operations": {"type": "array", "items": {"type": "object", "properties": {
            "name": {"type": "string"}, "function": {"type": "string", "enum": OPERATION_FUNCTIONS},
            "description": {"type": "string"}, "sources": {"type": "array", "items": {"type": "string"}}},
            "required": ["name", "function", "description", "sources"]}},
        "locations": {"type": "array", "items": {"type": "object", "properties": {
            "name": {"type": "string"}, "location_type": {"type": "string", "enum": LOCATION_TYPES},
            "address": {"type": "string"}, "city": {"type": "string"}, "state": {"type": "string"}, "country": {"type": "string"},
            "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["location_type", "city", "country", "sources"]}},
        "technologies": {"type": "array", "items": {"type": "object", "properties": {
            "name": {"type": "string"}, "description": {"type": "string"}, "sources": {"type": "array", "items": {"type": "string"}}},
            "required": ["name", "description", "sources"]}},
        "business_intelligence": {"type": "object", "properties": {
            "public_challenges": {"type": "array", "items": {"type": "object", "properties": {"text": {"type": "string"}, "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["text", "sources"]}},
            "transformation_initiatives": {"type": "array", "items": {"type": "object", "properties": {"text": {"type": "string"}, "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["text", "sources"]}},
            "operational_complexity": {"type": "array", "items": {"type": "object", "properties": {"text": {"type": "string"}, "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["text", "sources"]}},
            "news": {"type": "array", "items": {"type": "object", "properties": {"headline": {"type": "string"}, "date": {"type": "string"}, "sources": {"type": "array", "items": {"type": "string"}}}, "required": ["headline", "sources"]}},
        }, "required": ["public_challenges", "transformation_initiatives", "operational_complexity", "news"]},
        "unknown_fields": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["identity", "overview", "business_model", "industry", "markets_served", "customer_segments",
                 "products", "operations", "locations", "technologies", "business_intelligence", "unknown_fields"],
}


def extraction_prompt(c: Dict[str, Any], source_block: str, evidence_block: str, website_note: str) -> str:
    return f"""You are a meticulous company-intelligence analyst. Build a factual profile of ONE company from the
numbered sources below. Every fact must cite the source ids (e.g. "W1", "E3") that explicitly state it.

TARGET COMPANY: {c.get('display_name')} (legal name on record: {c.get('legal_name') or 'unknown'})
WEBSITE STATUS: {website_note}

STRICT RULES
- Use ONLY the sources below. Never use background knowledge. If a fact is not stated, omit it / use "" and list
  the field in unknown_fields. An empty array is a correct answer.
- W-sources are pages fetched from the candidate official website. E-sources are web-search evidence snippets that
  may describe a DIFFERENT company with a similar name: list in identity.external_sources_about_target only the
  E-ids consistent with the target (same website/location/business); never cite other E-ids.
- identity.website_belongs_to_company: "yes" only if the W pages clearly present the target company's business;
  "no" if they belong to another entity/are parked/irrelevant; "no_website" if there are no W sources.
- products: real named products, product lines, services or brands. Skip navigation labels, generic words,
  phone numbers, client logos. description = what the source says (<= 35 words).
- operations: activities the company itself publicly describes performing (facilities, processes, machining,
  testing, project execution, logistics, service delivery...). Do NOT list generic operations every company has
  unless a source describes them. Use the source's specifics.
- technologies: only technologies, equipment, software, certifications or standards a source names.
- business_intelligence.public_challenges: only challenges a source explicitly reports that THIS company itself
  faces (e.g. a news report of a capacity constraint or raw-material shortage at the company). Marketing copy about
  problems the company solves FOR ITS CLIENTS is NOT a challenge of the company - never include it. Never include
  litigation, court cases, debts, charges, loans, credit ratings, insolvency or other financial/legal distress.
  transformation_initiatives: only initiatives a source reports (expansion, automation, digital, ERP, new plant...).
  operational_complexity: factual complexity signals from sources (multi-plant, export markets, product variety,
  regulated processes...). No speculation and no industry generalisations.
- overview.text: 3-5 factual sentences (60-120 words) on what the company does, for whom, where and at what scale,
  using only cited facts. No marketing adjectives ("leading", "premier") unless attributed.
- Never invent numbers (capacity, revenue, employees, %, years) that are not in the sources.
- industry.primary_slug must be one of: {', '.join(VALID_INDUSTRY_SLUGS)}
  (manufacturing = manufacturing, engineering, EPC, construction, energy; it-saas = IT, software, finance/fintech;
  agencies = trading, distribution, sales agencies; hospitality = hotels, F&B, retail; agri = agriculture/agri-processing;
  marketing = marketing/media agencies; other = none fit).

SOURCES
{source_block}

WEB SEARCH EVIDENCE (each line is a search-grounded statement with the E-sources supporting it)
{evidence_block}
"""


def _clean_sources(ids: Any, valid: set) -> List[str]:
    if not isinstance(ids, list):
        return []
    out = []
    for i in ids:
        s = str(i).strip().upper().strip("[]")
        if s in valid and s not in out:
            out.append(s)
    return out


def validate_extraction(raw: Dict[str, Any], valid_ids: set, allowed_external: set) -> Dict[str, Any]:
    """Drop every fact without a valid citation; external citations only count for target-matching sources."""
    official_ids = {i for i in valid_ids if i.startswith("W")}
    usable = official_ids | allowed_external
    stats = {"facts_returned": 0, "facts_kept": 0}

    def keep_list(items: Any, name_key: str) -> List[Dict[str, Any]]:
        out = []
        for it in items or []:
            if not isinstance(it, dict):
                continue
            stats["facts_returned"] += 1
            srcs = _clean_sources(it.get("sources"), usable)
            nm = (it.get(name_key) or "").strip()
            if not srcs or not nm:
                continue
            if name_key == "name" and not is_meaningful_item(nm):
                continue
            it["sources"] = srcs
            out.append(it)
            stats["facts_kept"] += 1
        return out

    def keep_obj(obj: Any, text_key: str = "text") -> Dict[str, Any]:
        if not isinstance(obj, dict):
            return {}
        if (obj.get(text_key) or "").strip():
            stats["facts_returned"] += 1
        srcs = _clean_sources(obj.get("sources"), usable)
        if not srcs or not (obj.get(text_key) or "").strip():
            return {}
        stats["facts_kept"] += 1
        return {**obj, "sources": srcs}

    ident = raw.get("identity") or {}
    hq = ident.get("headquarters") or {}
    hq_src = _clean_sources(hq.get("sources"), usable)
    out = {
        "identity": {
            "official_name": ident.get("official_name") if _clean_sources(ident.get("official_name_sources"), usable) else "",
            "alternate_names": keep_list(ident.get("alternate_names"), "name"),
            "parent_company": ident.get("parent_company") if _clean_sources(ident.get("parent_company_sources"), usable) else "",
            "founded_year": ident.get("founded_year") if _clean_sources(ident.get("founded_year_sources"), usable) else None,
            "company_type": ident.get("company_type") or "",
            "headquarters": {**hq, "sources": hq_src} if hq_src and hq.get("city") else {},
            "website_belongs_to_company": ident.get("website_belongs_to_company"),
            "identity_reasoning": ident.get("identity_reasoning", ""),
        },
        "overview": keep_obj(raw.get("overview")),
        "business_model": keep_obj(raw.get("business_model")),
        "industry": {},
        "markets_served": keep_list(raw.get("markets_served"), "name"),
        "customer_segments": keep_list(raw.get("customer_segments"), "name"),
        "products": keep_list(raw.get("products"), "name"),
        "operations": keep_list(raw.get("operations"), "name"),
        "locations": keep_list(raw.get("locations"), "city"),
        "technologies": keep_list(raw.get("technologies"), "name"),
        "business_intelligence": {},
        "unknown_fields": raw.get("unknown_fields") or [],
    }
    ind = raw.get("industry") or {}
    ind_src = _clean_sources(ind.get("sources"), usable)
    if ind_src and ind.get("primary_slug") in VALID_INDUSTRY_SLUGS:
        out["industry"] = {**ind, "sources": ind_src}
    bi = raw.get("business_intelligence") or {}
    for k in ("public_challenges", "transformation_initiatives", "operational_complexity"):
        out["business_intelligence"][k] = keep_list(bi.get(k), "text")
    out["business_intelligence"]["news"] = keep_list(bi.get("news"), "headline")
    removed = 0
    for k, key in (("public_challenges", "text"), ("transformation_initiatives", "text"),
                   ("operational_complexity", "text"), ("news", "headline")):
        items = out["business_intelligence"][k]
        out["business_intelligence"][k] = [it for it in items if not SENSITIVE_RE.search(it.get(key, ""))]
        removed += len(items) - len(out["business_intelligence"][k])
    stats["sensitive_items_removed"] = removed
    # Keep the most informative locations (HQ / factories first); dealer lists are not company sites.
    order = {"headquarters": 0, "factory": 1, "warehouse": 2, "office": 3, "branch": 4, "other": 5}
    out["locations"] = sorted(out["locations"], key=lambda l: order.get(l.get("location_type"), 9))[:MAX_LOCATIONS]
    if out["identity"]["founded_year"] and not (1800 <= int(out["identity"]["founded_year"]) <= 2026):
        out["identity"]["founded_year"] = None
    out["citation_stats"] = stats
    out["fact_citation_rate"] = round(stats["facts_kept"] / stats["facts_returned"], 3) if stats["facts_returned"] else None
    return out


def load_hints(cid: str) -> Optional[Dict[str, Any]]:
    """Search hints written by web-search agents: {official_website, sources:[{url,title}], queries, notes}."""
    import json
    from .config import HINTS_DIR
    p = HINTS_DIR / f"{cid}.json"
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return None


def _source_type_for(domain: str) -> str:
    reg = registrable(domain)
    if reg in DIRECTORY_DOMAINS or domain in DIRECTORY_DOMAINS:
        return "directory"
    if any(h in domain for h in NEWS_HINTS):
        return "news"
    return "other"


def _parse_official_website(text: str) -> Optional[str]:
    m = re.search(r"OFFICIAL_WEBSITE:\s*\**\s*(\S+)", text or "")
    if not m:
        return None
    url = m.group(1).strip("`*<>()[],.")
    if url.upper().startswith("UNKNOWN") or "." not in url:
        return None
    return url if url.startswith("http") else "https://" + url


async def verify_candidate(fetcher: WebFetcher, url: str, company: Dict[str, Any]) -> Dict[str, Any]:
    res = await fetcher.fetch(url)
    if not res.get("ok"):
        return {"url": url, "verdict": "unreachable", "error": res.get("error")}
    parsed = fetcher.parse(res["html"], res["final_url"], 8000)
    hay = " ".join([parsed["title"], parsed["meta_description"], parsed["text"]])
    if looks_parked(hay) or parsed["full_len"] < 150:
        return {"url": url, "final_url": res["final_url"], "verdict": "parked_or_empty", "home": res}
    dom = domain_of(res["final_url"])
    score = max(name_matches_text(company.get("display_name") or "", hay, dom),
                name_matches_text(company.get("legal_name") or "", hay, dom))
    toks = distinctive_tokens(company.get("display_name") or "")
    verdict = "match" if score >= 0.5 or (len(toks) >= 3 and score >= 0.34) else "name_mismatch"
    return {"url": url, "final_url": res["final_url"], "verdict": verdict, "name_match": round(score, 2), "home": res}


async def research_company(company: Dict[str, Any], cfg: EnrichmentConfig, llm: GeminiResearchClient,
                           fetcher: WebFetcher) -> Dict[str, Any]:
    cid = company["id"]
    started = datetime.now(timezone.utc).isoformat()

    # 1. Web search. grounded: Google Search via Gemini grounding (paid quota).
    #    hints (free): search results supplied by the session's web-search agents (search_hints/<id>.json);
    #    the pipeline itself fetches and verifies every hinted URL - hint text is never used as evidence.
    hints = load_hints(cid)
    if cfg.search_mode == "grounded":
        g_text, g_meta = await llm.grounded_research(cid, grounded_prompt(company))
        suggested = _parse_official_website(g_text)
    else:
        g_text = ""
        g_meta = {"queries": (hints or {}).get("queries", []), "chunks": [], "supports": []}
        suggested = (hints or {}).get("official_website") or None

    # 2. Official-website verification: never trust the record or the first search result blindly.
    candidates: List[str] = []
    for u in (company.get("website_url"), suggested):
        if u and registrable(domain_of(u)) not in {registrable(domain_of(x)) for x in candidates}:
            candidates.append(u)
    attempts, checked = [], []
    chosen = None
    for u in candidates:
        v = await verify_candidate(fetcher, u, company)
        checked.append(v)
        attempts.append({k: v.get(k) for k in ("url", "final_url", "verdict", "name_match", "error")})
        if v["verdict"] == "match":
            chosen = v
            break

    # 3. Crawl the verified official site. A reachable site whose automated name check was inconclusive is
    #    still crawled so the extraction step can give an identity verdict from its content.
    pages: List[Dict[str, Any]] = []
    site_for_llm = chosen or next((v for v in checked if v["verdict"] == "name_mismatch"), None)
    if site_for_llm and site_for_llm.get("home"):
        pages = await fetcher.crawl_site(site_for_llm["home"], cfg.max_site_pages)

    # Free mode: no verified site and no search hints yet -> queue for the web-search agents, write nothing.
    if cfg.search_mode != "grounded" and not chosen and hints is None:
        return {"company_id": cid, "started_at": started, "status": "NEEDS_SEARCH", "website_attempts": attempts,
                "pages": [], "external": [], "extracted": None}

    # 4. External evidence. grounded: resolve grounding redirect URLs. hints: fetch hinted pages ourselves.
    external = []
    if cfg.search_mode == "grounded":
        chunk_urls = await asyncio.gather(*(fetcher.resolve_redirect(ch["uri"]) for ch in g_meta["chunks"][:15]))
        for i, (ch, real) in enumerate(zip(g_meta["chunks"][:15], chunk_urls)):
            dom = domain_of(real) or ch["title"]
            external.append({"id": f"E{i + 1}", "url": real, "domain": dom, "title": ch["title"],
                             "source_type": _source_type_for(dom)})
    elif hints and not chosen:
        site_reg = registrable(domain_of(pages[0]["url"])) if pages else ""
        urls = [s["url"] for s in hints.get("sources", []) if s.get("url", "").startswith("http")
                and registrable(domain_of(s["url"])) != site_reg][:6]
        fetched = await asyncio.gather(*(fetcher.fetch(u, attempts=1) for u in urls))
        for u, res in zip(urls, fetched):
            if not res.get("ok"):
                continue
            pp = fetcher.parse(res["html"], res["final_url"], 3500)
            if len(pp["text"]) < 150 or looks_parked(pp["text"]):
                continue
            dom = domain_of(res["final_url"])
            external.append({"id": f"E{len(external) + 1}", "url": res["final_url"], "domain": dom,
                             "title": pp["title"][:200], "source_type": _source_type_for(dom),
                             "text": f"TITLE: {pp['title']}\nMETA: {pp['meta_description']}\n{pp['text']}"})
    official_reg = registrable(domain_of((chosen or {}).get("final_url") or ""))
    for e in external:
        if official_reg and registrable(e["domain"]) == official_reg:
            e["source_type"] = "website"

    # 5. Build the numbered source block for cited extraction.
    src_lines, valid = [], set()
    for i, p in enumerate(pages):
        sid = f"W{i + 1}"
        p["id"] = sid
        valid.add(sid)
        src_lines.append(f"[{sid}] {p['url']}\nTITLE: {p['title']}\nMETA: {p['meta_description']}\n{p['text']}\n")
    for e in external:
        valid.add(e["id"])
        if e.get("text"):  # fetched third-party page (free mode)
            src_lines.append(f"[{e['id']}] (third-party: {e['domain']}) {e['url']}\n{e['text']}\n")
    ev_lines = []
    for s in g_meta["supports"]:
        ids = [f"E{i + 1}" for i in s["chunks"] if i < len(external)]
        if ids:
            ev_lines.append(f"- {s['text'].strip()} [{', '.join(ids)}]")
    src_index = "\n".join(f"[{e['id']}] {e['domain']} - {e['url'][:150]}" for e in external)

    if chosen:
        website_note = f"candidate {chosen['final_url']} passed an automated name check (match {chosen.get('name_match')}); confirm from W pages."
    elif pages:
        website_note = f"candidate {pages[0]['url']} did NOT pass the automated name check; decide from W pages whether it is the company's site."
    else:
        website_note = "no reachable official website (" + "; ".join(f"{a['url']}: {a['verdict']}" for a in attempts) + ")" if attempts else "no website found"

    if not pages and not ev_lines and not any(e.get("text") for e in external):
        return {"company_id": cid, "started_at": started, "status": "NO_PUBLIC_INFORMATION", "website_attempts": attempts,
                "grounded_text": g_text, "grounding": g_meta, "pages": [], "external": external, "extracted": None}

    prompt = extraction_prompt(
        company,
        "\n".join(src_lines) or "(no official website pages)",
        ("\n".join(ev_lines) or "(no grounded evidence)") + "\n\nE-SOURCE INDEX\n" + (src_index or "(none)"),
        website_note,
    )
    raw = await llm.json_call(cid, "extraction", prompt, EXTRACTION_SCHEMA, thinking_budget=1024)
    allowed_external = set(_clean_sources((raw.get("identity") or {}).get("external_sources_about_target"), valid))
    verdict = (raw.get("identity") or {}).get("website_belongs_to_company")
    if cfg.search_mode != "grounded" and hints is None and verdict != "yes":
        # The site on record is not the company's (parked, unrelated, personal...): search before concluding.
        return {"company_id": cid, "started_at": started, "status": "NEEDS_SEARCH",
                "website_attempts": attempts + [{"url": pages[0]["url"] if pages else None, "verdict": f"content_check_{verdict}",
                                                 "reason": (raw.get("identity") or {}).get("identity_reasoning", "")[:300]}],
                "pages": [], "external": [], "extracted": None}
    # Pages of a site judged not to be the company's can never support a fact.
    valid_for_facts = valid if verdict == "yes" else {v for v in valid if not v.startswith("W")}
    extracted = validate_extraction(raw, valid_for_facts, allowed_external)

    # Verified = page content judged to be the company's AND an independent signal agrees
    # (automated name match on the page, or web search independently names the same domain).
    site_reg = registrable(domain_of(pages[0]["url"])) if pages else ""
    independent = chosen is not None or (suggested and registrable(domain_of(suggested)) == site_reg)
    website_verified = bool(pages) and verdict == "yes" and bool(independent)
    official_url = pages[0]["url"] if website_verified else None
    # Identity confirmed externally: at least 2 target-consistent external sources, or 1 registry/directory hit.
    ext_ok = [e for e in external if e["id"] in allowed_external]
    external_identity = len(ext_ok) >= 2 or any(e["source_type"] == "directory" for e in ext_ok)

    return {
        "company_id": cid,
        "started_at": started,
        "status": "RESEARCHED",
        "website_attempts": attempts,
        "website_verdict": verdict,
        "website_verified": website_verified,
        "official_url": official_url,
        "name_match": (chosen or {}).get("name_match"),
        "external_identity_confirmed": external_identity,
        "grounded_text": g_text,
        "grounding": g_meta,
        "pages": pages,
        "external": external,
        "external_about_target": sorted(allowed_external),
        "extracted": extracted,
    }
