"""NEBULA's own offer, read from the official site export (the single source of truth for NEBULA).

`backend/storage/source_documents/Nebula Website Redesign v1 copy.html` carries:
  - JOURNEYS (a JSON object in its script): the general seven-phase journey, and for each sector NEBULA's own
    intro, the solution areas NEBULA builds for that sector, and (for manufacturing) a sector-specific journey;
  - the Enterprise section's four delivery steps ("Discover, together" … "Own it, grow it");
  - the Contact section's first step ("A clear first step: Phase Zero …").

Nothing here is written by hand: every string returned comes from that file. If the file cannot be read, the
helpers return empty values and the director falls back to its existing wording.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.core.logging import get_logger

logger = get_logger("services.presentation_director.nebula_site")

SITE_FILE = Path(__file__).resolve().parents[3] / "storage" / "source_documents" / "Nebula Website Redesign v1 copy.html"

# Director visual worlds -> the site's sector ids (JOURNEYS.domains[].id)
WORLD_TO_SECTOR = {
    "fluid": "manufacturing", "foundry": "manufacturing", "machining": "manufacturing", "textile": "manufacturing",
    "electrical": "manufacturing", "construction": "manufacturing",
    "healthcare": "healthcare", "software": "it-saas", "logistics": "logistics", "agri": "agri",
    "retail": "hospitality", "hospitality": "hospitality", "education": "education", "agency": "agencies",
}


def _strip_tags(html: str) -> List[str]:
    text = re.sub(r"<script.*?</script>|<style.*?</style>", " ", html, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", "\n", text)
    text = text.replace("&amp;", "&").replace("&nbsp;", " ").replace("&rsquo;", "’").replace("&#39;", "'")
    return [ln.strip() for ln in text.split("\n") if ln.strip()]


@lru_cache(maxsize=1)
def _site() -> Dict[str, Any]:
    try:
        html = SITE_FILE.read_text(encoding="utf-8")
    except OSError as exc:
        logger.warning("nebula_site: cannot read %s: %s", SITE_FILE, exc)
        return {}
    out: Dict[str, Any] = {}
    m = re.search(r"const JOURNEYS=(\{.*?\});\s*\n", html, re.S)
    if m:
        try:
            out["journeys"] = json.loads(m.group(1))
        except ValueError as exc:
            logger.warning("nebula_site: JOURNEYS not parseable: %s", exc)
    # Enterprise section: "How we enable you / Four steps, built to last." then "N of 4", N, title, description
    sec = re.search(r'<section[^>]*id="enterprise".*?(?=<section[^>]*id="domain")', html, re.S)
    lines = _strip_tags(sec.group(0)) if sec else []
    steps = []
    for i, ln in enumerate(lines):
        if re.fullmatch(r"\d of 4", ln) and i + 3 < len(lines):
            steps.append({"title": lines[i + 2], "text": lines[i + 3]})
    out["delivery_steps"] = steps[:4]
    con = re.search(r'<section[^>]*id="contact".*?</section>', html, re.S)
    clines = _strip_tags(con.group(0)) if con else []
    expect = {}
    for i, ln in enumerate(clines):
        if ln in ("A clear first step: Phase Zero", "Capability you own", "A conversation about your work") and i + 1 < len(clines):
            expect[ln] = clines[i + 1]
    out["contact_expect"] = expect
    return out


def general_journey() -> Dict[str, Any]:
    return (_site().get("journeys") or {}).get("general") or {}


def sector(sector_id: str) -> Optional[Dict[str, Any]]:
    for d in (_site().get("journeys") or {}).get("domains", []):
        if d.get("id") == sector_id:
            return d
    return None


def sector_for(world: str, selected_domain_id: str = "") -> Optional[Dict[str, Any]]:
    """The site's sector entry for a company: from its visual world, else the visitor-selected domain."""
    sid = WORLD_TO_SECTOR.get(world) or selected_domain_id
    d = sector(sid) if sid else None
    if d and (d.get("solutions") or d.get("nebula_intro")):
        return d
    return None


def phases_for(sec: Optional[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Sector-specific journey phases when the site has them (manufacturing), else the general journey."""
    if sec and sec.get("journey") and sec["journey"].get("phases"):
        return sec["journey"]["phases"]
    return general_journey().get("phases") or []


def journey_intro(sec: Optional[Dict[str, Any]]) -> str:
    if sec and sec.get("journey") and sec["journey"].get("introduction"):
        return sec["journey"]["introduction"]
    return general_journey().get("introduction") or ""


def delivery_steps() -> List[Dict[str, str]]:
    return _site().get("delivery_steps") or []


def first_step_line() -> str:
    return (_site().get("contact_expect") or {}).get("A clear first step: Phase Zero", "")


_STOP = {"and", "the", "for", "with", "from", "into", "your", "their", "every", "each", "one", "of", "to", "in", "on",
         "a", "an", "by", "at", "as", "or", "management", "tracking", "system", "systems"}


def _tokens(s: str) -> set:
    return {w[:6] for w in re.findall(r"[a-z]{4,}", (s or "").lower()) if w not in _STOP}


def relevant_solutions(sec: Optional[Dict[str, Any]], corpus: str, operations: List[Dict[str, str]], n: int = 3) -> List[Dict[str, Any]]:
    """Pick the site's solution areas for this sector that overlap most with what the company does.

    Each result keeps the site's own title/description; `alongside` names a documented company operation that
    shares vocabulary with the solution (so the link shown on screen is traceable), else None.
    """
    sols = list((sec or {}).get("solutions") or [])
    if not sols:
        return []
    ctoks = _tokens(corpus)
    scored = []
    for i, s in enumerate(sols):
        st = _tokens(s.get("title", "") + " " + s.get("description", ""))
        scored.append((len(st & ctoks), -i, s, st))
    # re-rank only on meaningful overlap (two or more shared terms); otherwise keep the site's own order
    scored.sort(key=lambda x: (x[0] if x[0] >= 2 else 0, x[1]), reverse=True)
    out = []
    for score, _, s, st in scored[:n]:
        along = None
        for o in operations:
            if _tokens(o.get("name", "")) & st:
                along = o.get("name")
                break
        out.append({"title": s.get("title", ""), "description": s.get("description", ""), "matched": score >= 2,
                    "alongside": along})
    return out
