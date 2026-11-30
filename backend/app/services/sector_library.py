"""Reusable sector content library and company classification (no LLM, no network).

Content lives in app/content/library (YAML, written from the two NEBULA documents and the official site):
  common.yaml            Phase 0-6 definitions, approved services, evidence labels, references
  sectors/*.yaml         one entry per sector: industry profile, pain-point clusters, service mapping,
                         Phase 0-6 sector narration and examples, practical example, sub-sectors
Company classification lives in app/content/classification.json (built by scripts/build_classification.py from
NEBULA_Company_Classification_Reverified.pdf). Section A/B rows are VERIFIED classifications, Section C rows are
TENTATIVE, unclassified rows are UNKNOWN and go discovery-first.

Every company in the same sector and sub-sector gets the same content. Nothing here is company-specific.
"""
from __future__ import annotations

import json
import pathlib
import re
import threading
from typing import Any, Dict, List, Optional

import yaml

from app.core.logging import get_logger

logger = get_logger("services.sector_library")

CONTENT = pathlib.Path(__file__).resolve().parents[1] / "content"
LIB = CONTENT / "library"
GENERAL = "general"

_LOCK = threading.Lock()
_STATE: Dict[str, Any] = {}

_LEGAL = re.compile(r"\b(private|pvt|limited|ltd|llp|inc|incorporated|opc|india|p)\b")


def name_key(text: str) -> str:
    """Comparable company name: no parentheticals or brackets, '&' = 'and', no legal suffixes or punctuation."""
    t = re.sub(r"\[[^\]]*\]|\([^)]*\)|\([^)]*$", " ", text or "")
    t = t.lower().replace("&", " and ")
    t = re.sub(r"['’.]", "", t)
    t = re.sub(r"[^a-z0-9]+", " ", t)
    t = _LEGAL.sub(" ", t)
    return re.sub(r"\s+", " ", t).strip()


def _mend(x: Any) -> Any:
    """Re-join text that YAML flow collections split at commas.

    The library uses inline lists and maps ("[Current, approved answers]", "{detail: a, b and c}"). YAML ends an item at
    every comma, so a sentence with commas arrives in pieces: inside a list of capitalised items, an item that starts in
    lower case is the tail of the one before it; inside a map, a key with no value that follows a text value is the
    tail of that value. Lists that are lower case by design (keywords, service keys) are left alone."""
    if isinstance(x, list):
        out: List[Any] = []
        lead_upper = bool(x) and isinstance(x[0], str) and x[0][:1].isupper()
        for v in x:
            if lead_upper and out and isinstance(v, str) and isinstance(out[-1], str) and v[:1].islower():
                out[-1] = f"{out[-1]}, {v}"
            else:
                out.append(_mend(v))
        return out
    if isinstance(x, dict):
        out_d: Dict[Any, Any] = {}
        last = None
        for k, v in x.items():
            if v is None and isinstance(k, str) and last is not None and isinstance(out_d.get(last), str):
                out_d[last] = f"{out_d[last]}, {k}"
                continue
            out_d[k] = _mend(v)
            last = k
        return out_d
    return x


def _load() -> Dict[str, Any]:
    with _LOCK:
        if _STATE:
            return _STATE
        common = _mend(yaml.safe_load((LIB / "common.yaml").read_text(encoding="utf-8")))
        sectors: Dict[str, Dict[str, Any]] = {}
        for p in sorted((LIB / "sectors").glob("*.yaml")):
            data = _mend(yaml.safe_load(p.read_text(encoding="utf-8")))
            for s in data if isinstance(data, list) else [data]:
                s["phases"] = {int(k): v for k, v in (s.get("phases") or {}).items()}
                pe = s.get("practical_example") or {}
                pe["contributions"] = {int(k): v for k, v in (pe.get("contributions") or {}).items()}
                sectors[s["id"]] = s
        rows: List[Dict[str, Any]] = []
        cpath = CONTENT / "classification.json"
        if cpath.exists():
            rows = json.loads(cpath.read_text(encoding="utf-8")).get("rows") or []
        index: Dict[str, Dict[str, Any]] = {}
        for r in rows:
            for nm in [r["name"], *r.get("aliases", [])]:
                k = name_key(nm)
                if k and k not in index:
                    index[k] = r
        _STATE.update(common=common, sectors=sectors, rows=rows, index=index)
        logger.info("sector library: %d sectors, %d classified companies", len(sectors), len(rows))
        return _STATE


def common() -> Dict[str, Any]:
    return _load()["common"]


def sectors() -> Dict[str, Dict[str, Any]]:
    return _load()["sectors"]


def sector(sector_id: Optional[str]) -> Dict[str, Any]:
    s = sectors()
    return s.get(sector_id or "") or s[GENERAL]


def subsector(sector_id: Optional[str], key: Optional[str]) -> Optional[Dict[str, Any]]:
    if not key:
        return None
    sub = (sector(sector_id).get("subsectors") or {}).get(key)
    return dict(sub, key=key) if sub else None


def service(key: str) -> Dict[str, Any]:
    return common()["services"][key]


def phase_definition(n: int) -> Dict[str, Any]:
    return common()["phases"][n]


def classification_rows() -> List[Dict[str, Any]]:
    return list(_load()["rows"])


def classify(*names: Optional[str]) -> Optional[Dict[str, Any]]:
    """The classification row for a company, by its display name, legal name or a listed alias."""
    idx = _load()["index"]
    for nm in names:
        k = name_key(nm or "")
        if k and k in idx:
            return dict(idx[k])
    return None


def catalogue() -> List[Dict[str, Any]]:
    """Sector picker for visitors whose company is not found or not classified (Case C)."""
    out = []
    for s in sectors().values():
        if s["id"] == GENERAL:
            continue
        subs = [dict(key=k, name=v["name"]) for k, v in (s.get("subsectors") or {}).items()]
        if len(subs) == 1:
            subs = []  # one sub-sector is the sector itself: no second question
        out.append(dict(id=s["id"], name=s["name"], group=s.get("group", "existing"), coverage=s.get("coverage", ""),
                        subsectors=subs))
    out.sort(key=lambda x: (x["group"] != "existing", x["name"]))
    return out


def default_subsector(sector_id: str) -> Optional[str]:
    subs = list((sector(sector_id).get("subsectors") or {}).keys())
    return subs[0] if len(subs) == 1 else None


def ranked_pain_points(sector_id: str, sub_key: Optional[str] = None, corpus: str = "", limit: int = 3) -> List[Dict[str, Any]]:
    """Pain-point clusters in presentation order: sub-sector examples first, then keyword overlap with the
    company's own verified text (only used to order sector-level challenges, never to claim them)."""
    s = sector(sector_id)
    sub = subsector(sector_id, sub_key) or {}
    examples = sub.get("examples") or {}
    text = (corpus or "").lower()
    scored = []
    for i, pp in enumerate(s.get("pain_points") or []):
        hits = sum(1 for k in pp.get("keywords") or [] if k.lower() in text) if text else 0
        score = (2 if pp["id"] in examples else 0) + min(hits, 3)
        scored.append((-score, i, pp))
    scored.sort(key=lambda x: (x[0], x[1]))
    out = []
    for _, _, pp in scored[:limit]:
        q = dict(pp)
        if pp["id"] in examples:
            q["subsector_example"] = examples[pp["id"]]
        out.append(q)
    return out


def _playbook_data() -> Dict[str, Any]:
    st = _load()
    if "playbooks" not in st:
        with _LOCK:
            st["playbooks"] = {str(k): v for k, v in (yaml.safe_load((LIB / "playbooks.yaml").read_text(encoding="utf-8")) or {}).items()}
            st["playbook_map"] = yaml.safe_load((LIB / "playbook_map.yaml").read_text(encoding="utf-8")) or {}
    return st


def playbooks() -> Dict[str, Dict[str, Any]]:
    """The 58 sub-sector pain-point playbooks (NEBULA_ECI_Subsector_Level_Painpoint_Mappings.pdf), by id ('3.6')."""
    return _playbook_data()["playbooks"]


def playbook_mapping(sector_id: str, sub_key: Optional[str]) -> Dict[str, Any]:
    return dict((_playbook_data()["playbook_map"].get(sector_id) or {}).get(sub_key or "") or {})


def playbooks_for(sector_id: str, sub_key: Optional[str], name: str = "") -> List[Dict[str, Any]]:
    """The playbooks for a sub-sector, the one that fits the company best first.

    A sub-sector of the classification can group several playbook sub-sectors (e.g. 'Schools, colleges &
    universities' -> Schools, Colleges and universities). Name keywords listed in playbook_map.yaml choose among that
    sub-sector's own candidates only; they never move a company to another sub-sector. When only the sector is known,
    every playbook of the sector's sub-sectors is a candidate, in order."""
    pb = playbooks()
    if sub_key:
        m = playbook_mapping(sector_id, sub_key)
        ids = list(m.get("playbooks") or [])
        low = f" {(name or '').lower()} "
        for kw, pid in (m.get("pick") or {}).items():
            if kw.lower() in low and pid in ids:
                ids.remove(pid)
                ids.insert(0, pid)
                break
        out = []
        for i in ids:
            if i in pb:
                out.append(dict(pb[i], id=i, match=m.get("match", "exact"), note=m.get("note")))
        return out
    seen, out = set(), []
    for key in (sector(sector_id).get("subsectors") or {}):
        for p in playbooks_for(sector_id, key, name):
            if p["id"] not in seen:
                seen.add(p["id"])
                out.append(p)
    return out


def match_pain_point(sector_id: str, text: str) -> Optional[Dict[str, Any]]:
    """Which cluster a visitor's spoken or typed answer refers to (keyword and title-word overlap)."""
    t = " " + re.sub(r"[^a-z0-9]+", " ", (text or "").lower()) + " "
    best, best_score = None, 0
    for pp in sector(sector_id).get("pain_points") or []:
        words = set(re.findall(r"[a-z]{4,}", pp["title"].lower()))
        score = sum(2 for k in pp.get("keywords") or [] if f" {k.lower()} " in t or f" {k.lower()}s " in t)
        score += sum(1 for w in words if f" {w}" in t)
        if score > best_score:
            best, best_score = pp, score
    return best


__all__ = [
    "name_key", "common", "sectors", "sector", "subsector", "service", "phase_definition", "classify",
    "classification_rows", "catalogue", "default_subsector", "ranked_pain_points", "match_pain_point", "GENERAL",
    "playbooks", "playbooks_for", "playbook_mapping",
]
