"""Normalisation and content-quality heuristics shared by inventory, scoring and research."""
import re
from typing import Iterable, List, Optional
from urllib.parse import urlparse

LEGAL_SUFFIXES = r"\b(private|pvt|limited|ltd|llp|opc|inc|corp|corporation|company|co)\b\.?"
GENERIC_NAME_TOKENS = {
    "the", "and", "of", "india", "indian", "group", "industries", "industry", "enterprises",
    "solutions", "technologies", "technology", "systems", "services", "global", "international",
    "engineering", "engineers", "associates", "products", "company", "works", "mills", "tech",
}

# Text produced by earlier pipelines that carries no company-specific information.
BOILERPLATE_PATTERNS = [
    r"is an established enterprise operating in india with operations published on",
    r"official website could not be resolved",
    r"^unknown\b",
    r"enterprise exploration mode",
    r"verified primary operating records not documented",
    r"^welcome to\b",
    r"^home\s*[|\-]",
    r"lorem ipsum",
]

NAV_WORDS = {
    "home", "about", "about us", "contact", "contact us", "read more", "view all", "click here",
    "learn more", "privacy policy", "terms", "careers", "blog", "news", "gallery", "login",
    "sign in", "menu", "products", "services", "our products", "our services", "solutions",
    "enquiry", "enquire now", "know more", "downloads", "faq", "sitemap", "search", "more",
}

PARKED_MARKERS = [
    "domain is for sale", "buy this domain", "this domain may be for sale", "parked free", "is for sale",
    "domain for sale", "make an offer", "inquire about this domain", "afternic", "dan.com",
    "domain parking", "hugedomains", "sedo.com", "account suspended", "website is under construction",
    "coming soon", "default web site page", "index of /", "it works!",
]


def normalize_name(name: str) -> str:
    s = (name or "").lower().replace("&", " and ")
    s = re.sub(LEGAL_SUFFIXES, " ", s)
    return re.sub(r"[^a-z0-9]", "", s)


def distinctive_tokens(name: str) -> List[str]:
    s = (name or "").lower().replace("&", " ")
    s = re.sub(LEGAL_SUFFIXES, " ", s)
    toks = [t for t in re.split(r"[^a-z0-9]+", s) if t]
    out = [t for t in toks if t not in GENERIC_NAME_TOKENS and len(t) >= 3]
    return out or [t for t in toks if len(t) >= 2]


def domain_of(url: Optional[str]) -> str:
    if not url:
        return ""
    if "://" not in url:
        url = "https://" + url
    host = (urlparse(url).netloc or "").lower().split("@")[-1].split(":")[0]
    return host[4:] if host.startswith("www.") else host


def registrable(host: str) -> str:
    parts = host.split(".")
    if len(parts) >= 3 and parts[-2] in {"co", "com", "org", "net", "gov", "ac", "edu", "nic"} and len(parts[-1]) == 2:
        return ".".join(parts[-3:])
    return ".".join(parts[-2:])


def is_boilerplate(text: Optional[str]) -> bool:
    t = (text or "").strip().lower()
    if not t:
        return True
    return any(re.search(p, t) for p in BOILERPLATE_PATTERNS)


def overview_quality(text: Optional[str]) -> str:
    """'none' | 'boilerplate' | 'short' | 'usable' | 'detailed'"""
    t = (text or "").strip()
    if not t:
        return "none"
    if is_boilerplate(t):
        return "boilerplate"
    words = len(t.split())
    if len(t) >= 250 and words >= 40:
        return "detailed"
    if len(t) >= 100 and words >= 15:
        return "usable"
    return "short"


def is_meaningful_item(name: Optional[str]) -> bool:
    """Filter navigation text, phone numbers and fragments mis-captured as products/operations."""
    n = (name or "").strip()
    if not (3 <= len(n) <= 120):
        return False
    low = n.lower().strip(" :|-»>")
    if low in NAV_WORDS:
        return False
    if re.fullmatch(r"[\d\s+().\-/]+", n):          # phone numbers / numeric junk
        return False
    if "@" in n or low.startswith(("http", "www.")):
        return False
    if not re.search(r"[a-zA-Z]{3,}", n):
        return False
    return True


def looks_parked(text: str) -> bool:
    low = (text or "").lower()
    return any(m in low for m in PARKED_MARKERS) and len(low) < 4000


def name_matches_text(name: str, text: str, domain: str = "") -> float:
    """Share of the company's distinctive name tokens found in page text/domain (0-1)."""
    toks = distinctive_tokens(name)
    if not toks:
        return 0.0
    hay = (text or "").lower()
    dom = (domain or "").lower().replace("-", "")
    hits = sum(1 for t in toks if re.search(r"\b" + re.escape(t) + r"\b", hay) or t in dom)
    return hits / len(toks)


def dedupe_by(items: Iterable[dict], key: str) -> List[dict]:
    seen, out = set(), []
    for it in items:
        k = re.sub(r"\s+", " ", str(it.get(key) or "")).strip().lower()
        if k and k not in seen:
            seen.add(k)
            out.append(it)
    return out
