"""Company Intelligence Interpretation: one evidence-aware view of everything the film may say about a company.

Rules that shape this module:
- Facts about an identity we could not verify never become visual "facts" (products/operations stay empty).
- Opportunities keep their evidence classification; nothing here upgrades evidence.
- Every list is de-duplicated and trimmed so scenes never have to guess what is presentable.
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from app.services.logo_policy import filter_logo_url
from app.core.logging import get_logger
from app.database.supabase import supabase_manager
from app.services.enriched_intelligence import get_enrichment

logger = get_logger("services.presentation_director.facts")

_PHASE_CACHE: Dict[str, Any] = {}
_CITE_RE = re.compile(r"\s*\[(?:[WE]\d+(?:,\s*)?)+\]")


def clean(text: Any, limit: int = 0) -> str:
    """Strip citation markers and whitespace; optionally cut at a word boundary."""
    s = _CITE_RE.sub("", str(text or "")).strip()
    s = re.sub(r"\s+", " ", s)
    if limit and len(s) > limit:
        s = s[:limit].rsplit(" ", 1)[0].rstrip(",;:-") + "…"
    return s


def first_sentence(text: Any, limit: int = 220) -> str:
    s = clean(text)
    m = re.match(r"(.+?[.!?])(\s|$)", s)
    s = m.group(1) if m else s
    return clean(s, limit)


_SUFFIX_RE = re.compile(r"[\s,.]*\b(private limited|pvt\.?\s*ltd\.?|pvt\.?|private|limited|ltd\.?|llp|opc|inc\.?)\s*$", re.I)
_SMALL = {"and", "of", "the", "for", "in", "on", "at", "a", "an", "&"}


def display_name(name: Any) -> str:
    """Film-friendly company name: no legal suffix or parenthetical, title case for ALL-CAPS names.

    'GUNAM SUPER SPECIALITY HOSPITAL (A UNIT OF ...)' -> 'Gunam Super Speciality Hospital';
    'TRAVEVO PRIVATE LIMITED' -> 'Travevo'; short acronyms such as 'CRI' or 'BKS' stay upper-case.
    """
    s = clean(name)
    s = re.sub(r"\(.*?\)|\(.*$", "", s).strip(" ,.-")
    for _ in range(3):
        s2 = _SUFFIX_RE.sub("", s).strip(" ,.-")
        if s2 == s or not s2:
            break
        s = s2
    letters = [c for c in s if c.isalpha()]
    if letters and sum(c.isupper() for c in letters) / len(letters) > 0.8:
        words = []
        for i, w in enumerate(s.split()):
            lw = w.lower()
            if i and lw in _SMALL:
                words.append(lw)
            elif len(w.strip(".")) <= 3 and w.isalpha():
                words.append(w)  # likely an acronym (CRI, BKS, URC)
            else:
                words.append(lw[:1].upper() + lw[1:])
        s = " ".join(words)
    return s or clean(name)


def possessive(name: str) -> str:
    return name + ("'" if name.endswith("s") else "'s")


def phrase(s: Any) -> str:
    """Lower-case a label for use mid-sentence, keeping acronyms ('R&D', 'ERP') and '&' -> 'and'."""
    out = []
    for w in re.sub(r"(?<![A-Z])&|&(?![A-Z])", " and ", clean(s)).split():  # "R&D" stays, "a & b" -> "a and b"
        acronym = any(p.isupper() and len(p) > 1 for p in re.split(r"[-/]", w.strip("().,;:")))  # "ERP", "AI-driven", "R&D"
        out.append(w if acronym or any(ch.isdigit() for ch in w) or re.search(r"[a-z][A-Z]|\.[A-Z]", w) else w.lower())
    return " ".join(out)


def short_label(name: Any, limit: int = 42) -> str:
    """Product/operation names drop the em-dash description tail used by the enrichment pipeline."""
    s = clean(name).split(" — ")[0].split(" (")[0]
    return clean(s, limit)


@dataclass
class CompanyFacts:
    company_id: str
    name: str
    legal_name: str = ""
    data_level: str = "none"  # rich | limited | none
    identity_verified: bool = False
    enrichment_status: str = ""
    industry_slug: str = ""
    industry_label: str = ""
    sub_industry: str = ""
    overview: str = ""
    business_model: str = ""
    hq_city: str = ""
    hq_country: str = ""
    website: str = ""
    logo_url: Optional[str] = None
    selected_domain_id: str = ""
    selected_domain_name: str = ""
    products: List[Dict[str, str]] = field(default_factory=list)
    operations: List[Dict[str, str]] = field(default_factory=list)
    technologies: List[str] = field(default_factory=list)
    locations: List[Dict[str, str]] = field(default_factory=list)
    customer_segments: List[str] = field(default_factory=list)
    markets: List[str] = field(default_factory=list)
    opportunities: List[Dict[str, Any]] = field(default_factory=list)
    nebula_services: List[Dict[str, Any]] = field(default_factory=list)
    eci_phases: Dict[int, Dict[str, Any]] = field(default_factory=dict)
    framework_phases: Dict[int, Dict[str, str]] = field(default_factory=dict)
    visitor_described: str = ""  # what a visitor typed when registering an unlisted company

    @property
    def primary(self) -> Optional[Dict[str, Any]]:
        return self.opportunities[0] if self.opportunities else None

    @property
    def primary_class(self) -> str:
        return (self.primary or {}).get("evidence_classification", "UNKNOWN")

    def corpus(self) -> str:
        """Text used for visual-world selection (identity facts first, domain choice last)."""
        parts = [self.industry_label, self.sub_industry, self.overview[:500], self.business_model[:300],
                 " ".join(p["name"] for p in self.products[:12]),
                 " ".join(o["name"] for o in self.operations[:12]),
                 " ".join(self.technologies[:8]), self.visitor_described]
        return " ".join(p for p in parts if p).lower()


def _rows(table: str, cols: str, company_id: str, limit: int = 40) -> List[Dict[str, Any]]:
    try:
        return (supabase_manager.get_client().table(table).select(cols)
                .eq("company_id", company_id).limit(limit).execute().data) or []
    except Exception as exc:  # noqa: BLE001 - a missing table row must never break the film
        logger.warning("director: could not read %s for %s: %s", table, company_id, exc)
        return []


def framework_phases() -> Dict[int, Dict[str, str]]:
    """Official ECI Phase 0-6 framework (same for every company), cached for 10 minutes."""
    hit = _PHASE_CACHE.get("phases")
    if hit and time.monotonic() - hit[0] < 600:
        return hit[1]
    out: Dict[int, Dict[str, str]] = {}
    try:
        rows = (supabase_manager.get_client().table("transformation_phases")
                .select("phase_number,name,description").order("phase_number").execute().data) or []
        for r in rows:
            out[int(r["phase_number"])] = {"name": clean(r.get("name")), "description": clean(r.get("description"))}
    except Exception as exc:  # noqa: BLE001
        logger.warning("director: transformation_phases unavailable: %s", exc)
    _PHASE_CACHE["phases"] = (time.monotonic(), out)
    return out


_NOT_A_THING = re.compile(
    r"\b(culture|memorable|vision|mission|values|testimonial|why choose|about us|quality policy|our team|"
    r"happy (clients|customers)|years of|awards?|achievements?|contact|enquir|career|blog|gallery|price|pricing|affordable|excellence|signature)\b", re.I)
_GENERIC = {"customer support", "support", "services", "products", "solutions", "service", "product", "others",
            "home", "more", "quality", "infrastructure"}


def presentable(name: str) -> bool:
    """Reject marketing slogans and site-navigation labels that the extractor saved as products/operations."""
    n = clean(name)
    if len(n) < 3 or n[0] in "+0123456789" or n.lower() in _GENERIC:
        return False
    return not _NOT_A_THING.search(n)


def _dedupe(items: List[Dict[str, str]], key: str = "name") -> List[Dict[str, str]]:
    seen, out = set(), []
    for it in items:
        if not presentable(it.get(key, "")):
            continue
        k = re.sub(r"[^a-z0-9]", "", it.get(key, "").lower())[:40]
        if k and k not in seen:
            seen.add(k)
            out.append(it)
    return out


def load_company_facts(presentation: Any) -> CompanyFacts:
    """Build CompanyFacts from the presentation, persisted enrichment and the core company tables."""
    sl = getattr(presentation, "storyline", None)
    ctx = getattr(sl, "company_context", None) if sl else None
    dom = getattr(presentation, "selected_domain", None) or {}
    raw_name = clean(getattr(presentation, "company_name", "") or "Your organisation")
    f = CompanyFacts(
        company_id=str(getattr(presentation, "company_id", "") or ""),
        name=display_name(raw_name),
        legal_name=clean(getattr(presentation, "legal_name", "") or "") or (raw_name if display_name(raw_name) != raw_name else ""),
        website=str(getattr(presentation, "website_url", "") or ""),
        # only an audited logo is shown (logo_policy); otherwise the film uses the company-name treatment
        logo_url=filter_logo_url(getattr(presentation, "logo_url", None),
                                 str(getattr(presentation, "company_id", "") or ""), raw_name),
        selected_domain_id=str((dom.get("id") if isinstance(dom, dict) else dom) or ""),
        selected_domain_name=str((dom.get("name") if isinstance(dom, dict) else "") or ""),
    )
    f.framework_phases = framework_phases()

    enr = get_enrichment(f.company_id) or {}
    prof = enr.get("profile") or {}
    f.enrichment_status = prof.get("status") or ""
    f.identity_verified = f.enrichment_status == "ENRICHED" or (
        not f.enrichment_status and getattr(presentation, "verification_status", "") == "verified"
        and not f.company_id.startswith("unverified"))

    f.industry_label = clean(prof.get("industry_label") or "")
    f.sub_industry = clean(prof.get("sub_industry") or "")
    bm = prof.get("business_model") or {}
    f.business_model = clean(bm.get("text") if isinstance(bm, dict) else bm)
    f.customer_segments = [clean(s.get("name") if isinstance(s, dict) else s, 40)
                           for s in prof.get("customer_segments") or []][:6]
    f.markets = [clean(m.get("name") if isinstance(m, dict) else m, 40) for m in prof.get("markets_served") or []][:6]

    if f.company_id and not f.company_id.startswith("unverified"):
        try:
            co = (supabase_manager.get_client().table("companies")
                  .select("description,headquarters_city,headquarters_country,legal_name")
                  .eq("id", f.company_id).limit(1).execute().data) or [{}]
            co = co[0]
        except Exception:  # noqa: BLE001
            co = {}
        if f.identity_verified:
            f.overview = clean(co.get("description"))
            f.hq_city = clean(co.get("headquarters_city"))
            f.hq_country = clean(co.get("headquarters_country"))
            f.legal_name = f.legal_name or clean(co.get("legal_name"))
            f.products = _dedupe([
                {"name": short_label(r.get("name")), "description": first_sentence(r.get("description"), 160),
                 "category": clean(r.get("category"), 40)}
                for r in _rows("company_products", "name,description,category", f.company_id)
                if r.get("name")])[:12]
            f.operations = _dedupe([
                {"name": short_label(r.get("operation_name")), "description": first_sentence(r.get("description"), 160),
                 "department": clean(r.get("department"), 30)}
                for r in _rows("company_operations", "operation_name,description,department,evidence_status", f.company_id)
                if r.get("operation_name") and r.get("evidence_status") != "unknown"])[:10]
            f.technologies = [short_label(r.get("technology_name"), 34)
                              for r in _rows("company_technologies", "technology_name,evidence_status", f.company_id)
                              if r.get("technology_name") and r.get("evidence_status") == "publicly_documented"][:8]
            f.locations = _dedupe([
                {"name": clean(r.get("city") or r.get("location_name"), 30), "type": r.get("location_type") or "other"}
                for r in _rows("company_locations", "city,location_name,location_type", f.company_id)
                if r.get("city") or r.get("location_name")])[:8]

    if not f.identity_verified and ctx is not None and f.company_id.startswith("unverified"):
        # A visitor-registered company: keep what they told us, clearly attributed, never as verified fact.
        f.visitor_described = clean(getattr(ctx, "industry_environment", "") or "", 160)

    # Opportunities in priority order; UNKNOWN placeholders are kept separately (they carry no story).
    opps = sorted((enr.get("opportunities") or {}).get("opportunities") or [], key=lambda o: o.get("priority_rank", 99))
    f.opportunities = [o for o in opps if o.get("evidence_classification") != "UNKNOWN" and o.get("title")]
    if not f.identity_verified:
        # Unverified identity: every opportunity is a scenario to confirm, whatever the analysis said.
        for o in f.opportunities:
            if o.get("evidence_classification") in ("CONFIRMED", "INFERRED"):
                o["evidence_classification"] = "ILLUSTRATIVE"
    f.nebula_services = list((enr.get("nebula") or {}).get("services") or [])
    for p in (enr.get("eci") or {}).get("phases") or []:
        f.eci_phases[int(p.get("phase_number", -1))] = p

    # Storyline fallback for companies without persisted enrichment (keeps legacy companies presentable).
    if not enr and ctx is not None and f.identity_verified:
        f.products = f.products or [{"name": short_label(p), "description": "", "category": ""}
                                    for p in (getattr(ctx, "verified_products", None) or [])[:8]]
        f.operations = f.operations or [{"name": short_label(o), "description": "", "department": ""}
                                        for o in (getattr(ctx, "verified_operations", None) or [])[:8]]
        f.technologies = f.technologies or [short_label(t, 34) for t in (getattr(ctx, "verified_technologies", None) or [])[:6]]
        f.industry_label = f.industry_label or clean(getattr(ctx, "industry_environment", ""), 60)

    n_facts = len(f.products) + len(f.operations)
    if f.identity_verified and n_facts >= 3 and f.opportunities:
        f.data_level = "rich"
    elif f.identity_verified or f.opportunities or f.enrichment_status == "LIMITED":
        f.data_level = "limited"
    else:
        f.data_level = "none"
    return f
