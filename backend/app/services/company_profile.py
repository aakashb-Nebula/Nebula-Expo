"""Company profile at identification: what NEBULA can say about a visitor's company, at once, from verified sources.

Called as soon as a company is identified (camera, voice or search), before the visitor confirms it, so the profile
is ready while the visitor confirms and watches the introduction. Sources, in priority order:

1. the NEBULA company directory (the identified company's own record: legal name, website, industries);
2. the NEBULA knowledge base / Supabase company records (overview, industry, products, operations, technologies,
   locations, NEBULA's analysed opportunities and services) - the same CompanyFacts the presentation is built from,
   so the profile and every phase of the film share one company context;
3. the company's official website (the one in its directory record): only its own published description
   (<meta name="description"> / og:description), fetched in the background when 1-2 do not say what the company does,
   cached on disk, never paraphrased or extended.

Nothing is generated: every sentence is assembled from these fields, each field says where it came from, and
NEBULA's opportunities are labelled as NEBULA's analysis, not as facts about the company. A company that is not in the
directory gets a generic introduction marked unverified.
"""
from __future__ import annotations

import html
import json
import os
import re
import threading
import time
from typing import Any, Dict, List, Optional

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("services.company_profile")

CACHE_DIR = os.path.join(str(settings.STORAGE_PROCESSED_DIR), "company_profiles")
WEBSITE_TIMEOUT = 5.0
_inflight: set = set()
_lock = threading.Lock()

SRC_DIRECTORY = dict(kind="directory", label="NEBULA company directory", verified=True)
SRC_RECORDS = dict(kind="knowledge_base", label="NEBULA knowledge base (company records)", verified=True)
SRC_WEBSITE = "official_website"


def _first_sentence(text: str, limit: int = 220) -> str:
    text = re.sub(r"\s+", " ", text or "").strip()
    if not text:
        return ""
    # a sentence ends after a word of 2+ letters (so "C.R.I. Pumps" or "Pvt. Ltd" do not end it)
    m = re.match(r"(.+?[a-z0-9)\]]{2}[.!?])(\s+[A-Z(\"]|$)", text)
    out = m.group(1) if m else text
    return out if len(out) <= limit else out[: limit - 1].rsplit(" ", 1)[0] + "…"


def _lower_phrase(label: str) -> str:
    """'Consumer Electronics & Hardware' -> 'consumer electronics & hardware' (acronyms such as IT, AI kept)."""
    def low(part: str) -> str:
        # acronyms (IT, AI) and mixed-case names (FinTech) stay as written; "Consumer" -> "consumer"
        return part if (len(part) > 1 and any(ch.isupper() for ch in part[1:])) else part[:1].lower() + part[1:]

    return " ".join("-".join(low(p) for p in w.split("-")) for w in label.split())


def _join(items: List[str]) -> str:
    items = [i for i in items if i]
    if len(items) <= 1:
        return "".join(items)
    return ", ".join(items[:-1]) + " and " + items[-1]


# ------------------------------------------------------------------ official website (background, cached)

def _cache_path(company_id: str) -> str:
    return os.path.join(CACHE_DIR, re.sub(r"[^\w.-]", "_", company_id) + ".json")


def _cached_website(company_id: str) -> Optional[Dict[str, Any]]:
    try:
        with open(_cache_path(company_id), "r", encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:  # noqa: BLE001 - not fetched yet
        return None


def _extract_description(page: str) -> str:
    for pat in (r'<meta[^>]+name=["\']description["\'][^>]*content=["\']([^"\']{20,600})',
                r'<meta[^>]+content=["\']([^"\']{20,600})["\'][^>]*name=["\']description["\']',
                r'<meta[^>]+property=["\']og:description["\'][^>]*content=["\']([^"\']{20,600})',
                r'<meta[^>]+content=["\']([^"\']{20,600})["\'][^>]*property=["\']og:description["\']'):
        m = re.search(pat, page, re.I)
        if m:
            return re.sub(r"\s+", " ", html.unescape(m.group(1))).strip()
    return ""


def fetch_website(company_id: str, url: str) -> Dict[str, Any]:
    """The official website's own description (blocking; run in the background)."""
    import httpx

    rec: Dict[str, Any] = dict(url=url, description="", fetched_at=time.time(), ok=False)
    try:
        with httpx.Client(timeout=WEBSITE_TIMEOUT, follow_redirects=True,
                          headers={"User-Agent": "Mozilla/5.0 (compatible; NEBULA-ECI-kiosk/1.0)"}) as c:
            r = c.get(url)
            if r.status_code < 400 and "html" in r.headers.get("content-type", "html"):
                rec["description"] = _extract_description(r.text[:400_000])
                rec["ok"] = bool(rec["description"])
                rec["final_url"] = str(r.url)
            rec["status"] = r.status_code
    except Exception as exc:  # noqa: BLE001 - offline, blocked or slow: the profile stays on stored sources
        rec["error"] = type(exc).__name__
    try:
        os.makedirs(CACHE_DIR, exist_ok=True)
        with open(_cache_path(company_id), "w", encoding="utf-8") as fh:
            json.dump(rec, fh, ensure_ascii=False)
    except Exception as exc:  # noqa: BLE001
        logger.warning("company profile cache not written for %s: %s", company_id, exc)
    logger.info("official website description for %s: %s", company_id, "found" if rec["ok"] else rec.get("error") or "none")
    return rec


def _fetch_in_background(company_id: str, url: str) -> None:
    with _lock:
        if company_id in _inflight:
            return
        _inflight.add(company_id)

    def run():
        try:
            fetch_website(company_id, url)
        finally:
            with _lock:
                _inflight.discard(company_id)

    threading.Thread(target=run, name=f"profile-{company_id[:8]}", daemon=True).start()


# ------------------------------------------------------------------ the profile

def generic_profile(name: str) -> Dict[str, Any]:
    name = (name or "your organisation").strip()
    return dict(company_id=None, name=name, verified=False, generic=True, status="ready", data_level="none",
                summary=f"We do not have verified information about {name} yet.",
                greeting=f"Welcome, {name}. We will show what ECI could do in your sector.",
                what_it_does="", industry="", sub_industry="", products=[], services=[], technologies=[],
                operations=[], locations=[], activities=[], opportunities=[], nebula_services=[], sector=None,
                subsector=None, classification_status="UNKNOWN",
                sources=[], notice="Not verified: the presentation uses sector-level content, labelled as illustrative.")


def build_profile(company_id: Optional[str], name: str = "", fetch_website_if_needed: bool = True) -> Dict[str, Any]:
    from app.services import sector_library as lib
    from app.services.visitor_orchestrator import visitor_orchestrator as vo

    item = vo.directory().by_id.get(company_id or "") if company_id else None
    if not item:
        return generic_profile(name)
    name = item.get("display_name") or name
    sources: List[Dict[str, Any]] = [SRC_DIRECTORY]
    facts = None
    try:
        facts = vo.company_facts(company_id, name)
    except Exception as exc:  # noqa: BLE001 - Supabase unreachable: the directory record still answers
        logger.warning("company facts unavailable for %s: %s", name, exc)
    rich = bool(facts and (facts.overview or facts.industry_label or facts.products))
    if rich:
        sources.append(SRC_RECORDS)

    industries = [i for i in (item.get("industries") or []) if i]
    industry = (facts.industry_label if facts and facts.industry_label else "") or (industries[0] if industries else "")
    sub_industry = (facts.sub_industry if facts else "") or (industries[1] if len(industries) > 1 else "")
    what = _first_sentence(facts.overview) if facts and facts.overview else ""

    status = "ready"
    website_url = item.get("website_url") or (f"https://{item['website_domain']}" if item.get("website_domain") else "")
    if not what and website_url:
        web = _cached_website(company_id)
        if web and web.get("ok"):
            what = _first_sentence(web["description"], 260)
            sources.append(dict(kind=SRC_WEBSITE, label=f"Official website ({item.get('website_domain') or website_url})",
                                verified=True, url=web.get("final_url") or website_url))
        elif web is None and fetch_website_if_needed:
            _fetch_in_background(company_id, website_url)
            status = "partial"  # the official description is being fetched; ask again in a moment
        elif web is None:
            status = "partial"

    products = [p.get("name") for p in (facts.products if facts else []) if p.get("name")][:6]
    ops = [o.get("name") for o in (facts.operations if facts else []) if o.get("name")][:5]
    services = [o.get("name") for o in (facts.operations if facts else [])
                if o.get("name") and re.search(r"servic|consult|support|engineer|procure|construct", o.get("name", ""), re.I)][:4]
    locations = [f"{l.get('name')}" + (f" ({l.get('type')})" if l.get("type") else "")
                 for l in (facts.locations if facts else []) if l.get("name")][:5]
    if facts and facts.hq_city and not locations:
        locations = [f"{facts.hq_city}{', ' + facts.hq_country if facts.hq_country else ''} (headquarters)"]
    activities = list(dict.fromkeys([*(facts.markets if facts else []), *(facts.customer_segments if facts else [])]))[:6]
    opportunities = [dict(title=o.get("title"), phases=o.get("eci_phases") or [],
                          label="NEBULA's analysis · not confirmed by the company")
                     for o in (facts.opportunities if facts else []) if o.get("title")][:4]
    nebula_services = list(dict.fromkeys(s.get("service_name") for s in (facts.nebula_services if facts else [])
                                         if s.get("service_name")))[:4]
    row = lib.classify(name, item.get("legal_name")) or {}
    sec = lib.sector(row["sector_id"]) if row.get("sector_id") and row["sector_id"] in lib.sectors() else None
    sub = lib.subsector(sec["id"], row.get("subsector")) if sec else None

    if industry:
        phrase = _lower_phrase(industry)
        if not facts or not facts.industry_label:
            phrase = _join([_lower_phrase(i) for i in industries[:2]])
        summary = f"{name} operates in {phrase}"
        if products:
            summary += f", with businesses across {_join([_lower_phrase(p) for p in products[:3]])}"
        summary += "."
    elif what:
        summary = what
    else:
        summary = f"{name} is listed in the NEBULA company directory."
    greeting = f"Welcome! You're from {name}. {summary}"
    return dict(
        company_id=company_id, name=name, legal_name=item.get("legal_name") or (facts.legal_name if facts else ""),
        verified=item.get("verification_status") == "verified" or bool(facts and facts.identity_verified),
        generic=False, status=status, data_level=(facts.data_level if facts else "none"),
        summary=summary, greeting=greeting, what_it_does=what, industry=industry, sub_industry=sub_industry,
        products=products, services=services, technologies=(facts.technologies if facts else [])[:6], operations=ops,
        locations=locations, activities=activities, opportunities=opportunities, nebula_services=nebula_services,
        sector=dict(id=sec["id"], name=sec["name"]) if sec else None,
        # the classification the presentation will use, shown at confirmation so the visitor can correct it
        subsector=dict(key=sub["key"], name=sub["name"]) if sub else None,
        classification_status=row.get("status") or ("UNKNOWN" if not sec else ""),
        website=website_url, sources=sources,
        notice="" if rich or what else "Limited information: the presentation uses sector-level content, labelled as illustrative.",
    )
