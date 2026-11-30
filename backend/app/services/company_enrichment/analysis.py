"""Phases 4-6: opportunity analysis, NEBULA capability mapping and ECI phase mapping.

The LLM proposes; this module enforces the rules:
* service/capability ids must exist in the NEBULA catalogue (Supabase), names come from the catalogue;
* the ECI framework is fixed: exactly phases 0-6 with catalogue names, only examples vary;
* CONFIRMED requires a cited source that reports a challenge/initiative for this company;
  INFERRED requires supporting company facts; otherwise it is downgraded to ILLUSTRATIVE;
* sentences containing figures (%, currency, hours, multipliers) absent from the sources are removed.
"""
import json
import re
from typing import Any, Dict, List

from .llm import GeminiResearchClient

EVIDENCE = ["CONFIRMED", "INFERRED", "ILLUSTRATIVE", "UNKNOWN"]
BUSINESS_FUNCTIONS = ["operations", "manufacturing", "quality", "supply_chain", "engineering", "maintenance",
                      "sales_customer", "service_delivery", "knowledge_management", "finance_admin", "hr_training",
                      "project_management", "compliance", "leadership_strategy"]

ANALYSIS_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "opportunities": {"type": "array", "items": {"type": "object", "properties": {
            "title": {"type": "string"},
            "description": {"type": "string"},
            "why_relevant": {"type": "string"},
            "evidence_reasoning": {"type": "string"},
            "evidence_classification": {"type": "string", "enum": EVIDENCE},
            "supporting_facts": {"type": "array", "items": {"type": "string"}},
            "supporting_source_ids": {"type": "array", "items": {"type": "string"}},
            "confidence": {"type": "number"},
            "business_function": {"type": "string", "enum": BUSINESS_FUNCTIONS},
            "nebula_service_ids": {"type": "array", "items": {"type": "string"}},
            "nebula_capability_ids": {"type": "array", "items": {"type": "string"}},
            "eci_phases": {"type": "array", "items": {"type": "integer"}},
            "is_primary": {"type": "boolean"},
            "presentation_framing": {"type": "string"},
        }, "required": ["title", "description", "why_relevant", "evidence_reasoning", "evidence_classification",
                        "supporting_facts", "supporting_source_ids", "confidence", "business_function",
                        "nebula_service_ids", "nebula_capability_ids", "eci_phases", "is_primary", "presentation_framing"]}},
        "nebula_mapping": {"type": "array", "items": {"type": "object", "properties": {
            "service_id": {"type": "string"},
            "why_relevant": {"type": "string"},
            "business_function": {"type": "string", "enum": BUSINESS_FUNCTIONS},
            "potential_application": {"type": "string"},
            "eci_phases": {"type": "array", "items": {"type": "integer"}},
            "capability_ids": {"type": "array", "items": {"type": "string"}},
        }, "required": ["service_id", "why_relevant", "business_function", "potential_application", "eci_phases", "capability_ids"]}},
        "eci_phases": {"type": "array", "items": {"type": "object", "properties": {
            "phase_number": {"type": "integer"},
            "company_specific_focus": {"type": "string"},
            "company_specific_examples": {"type": "array", "items": {"type": "string"}},
            "workflows": {"type": "array", "items": {"type": "string"}},
            "use_cases": {"type": "array", "items": {"type": "string"}},
            "grounded_in": {"type": "array", "items": {"type": "string"}},
            "evidence_classification": {"type": "string", "enum": ["INFERRED", "ILLUSTRATIVE"]},
            "nebula_service_ids": {"type": "array", "items": {"type": "string"}},
        }, "required": ["phase_number", "company_specific_focus", "company_specific_examples", "workflows",
                        "use_cases", "grounded_in", "evidence_classification", "nebula_service_ids"]}},
    },
    "required": ["opportunities", "nebula_mapping", "eci_phases"],
}


def compact_profile(company: Dict[str, Any], ex: Dict[str, Any]) -> Dict[str, Any]:
    def names(items, key="name", extra=None):
        out = []
        for it in items or []:
            s = it.get(key, "")
            if extra and it.get(extra):
                s += f" — {it[extra]}"
            out.append(f"{s} [{', '.join(it.get('sources', []))}]")
        return out
    bi = ex.get("business_intelligence") or {}
    return {
        "name": company.get("display_name"),
        "overview": (ex.get("overview") or {}).get("text", ""),
        "business_model": (ex.get("business_model") or {}).get("text", ""),
        "industry": ex.get("industry") or {},
        "headquarters": (ex.get("identity") or {}).get("headquarters") or {},
        "markets_served": names(ex.get("markets_served")),
        "customer_segments": names(ex.get("customer_segments")),
        "products_and_services": names(ex.get("products"), extra="description"),
        "operations": [f"{o['name']} ({o.get('function')}) — {o.get('description', '')} [{', '.join(o['sources'])}]" for o in ex.get("operations") or []],
        "locations": [f"{l.get('location_type')}: {l.get('city')}, {l.get('state', '')} [{', '.join(l['sources'])}]" for l in ex.get("locations") or []],
        "technologies": names(ex.get("technologies"), extra="description"),
        "public_challenges": names(bi.get("public_challenges"), key="text"),
        "transformation_initiatives": names(bi.get("transformation_initiatives"), key="text"),
        "operational_complexity": names(bi.get("operational_complexity"), key="text"),
        "news": names(bi.get("news"), key="headline"),
    }


def code_maps(catalogue: Dict[str, Any]) -> Dict[str, str]:
    """Short codes (S1.., C1..) are far less error-prone for the model than UUIDs."""
    m = {f"S{i + 1}": s["id"] for i, s in enumerate(catalogue["services"])}
    m.update({f"C{i + 1}": c["id"] for i, c in enumerate(catalogue["capabilities"])})
    return m


def _decode(ids: Any, codes: Dict[str, str]) -> List[str]:
    valid = set(codes.values())
    out = []
    for x in ids or []:
        x = str(x).strip().upper().strip("[]")
        u = codes.get(x) or (x.lower() if x.lower() in valid else None)
        if u and u not in out:
            out.append(u)
    return out


def decode_raw(raw: Dict[str, Any], codes: Dict[str, str]) -> Dict[str, Any]:
    for o in raw.get("opportunities") or []:
        o["nebula_service_ids"] = _decode(o.get("nebula_service_ids"), codes)
        o["nebula_capability_ids"] = _decode(o.get("nebula_capability_ids"), codes)
    for m in raw.get("nebula_mapping") or []:
        sid = _decode([m.get("service_id")], codes)
        m["service_id"] = sid[0] if sid else m.get("service_id")
        m["capability_ids"] = _decode(m.get("capability_ids"), codes)
    for p in raw.get("eci_phases") or []:
        p["nebula_service_ids"] = _decode(p.get("nebula_service_ids"), codes)
    return raw


def analysis_prompt(profile: Dict[str, Any], catalogue: Dict[str, Any], limited: bool) -> str:
    svc = "\n".join(f"- S{i + 1} | {s['name']} | {s['description']}" for i, s in enumerate(catalogue["services"]))
    caps = "\n".join(f"- C{i + 1} | {c['name']} | {c['description']}" for i, c in enumerate(catalogue["capabilities"]))
    phases = "\n".join(f"- Phase {p['phase_number']}: {p['name']} — {p['description']}" for p in catalogue["phases"])
    limited_note = (
        "\nTHIS PROFILE IS LIMITED / UNVERIFIED: every opportunity must be ILLUSTRATIVE (or UNKNOWN if nothing is known) "
        "and every ECI phase ILLUSTRATIVE. Phrase them as hypothetical examples.\n" if limited else "")
    return f"""You advise NEBULA KnowLab (Coimbatore), an enterprise-AI transformation and future-skills company, on what it
could credibly offer the company below. Work ONLY from the profile facts (with their [source ids]).
{limited_note}
COMPANY PROFILE (facts with source ids)
{json.dumps(profile, indent=1, ensure_ascii=False)}

NEBULA SERVICE CATALOGUE (code | name | description) — refer to services ONLY by these codes (S1, S2, ...)
{svc}

NEBULA CAPABILITIES (code | name | description) — refer to capabilities ONLY by these codes (C1, C2, ...)
{caps}

ECI TRANSFORMATION FRAMEWORK (fixed; identical for every company)
{phases}

TASK
1. opportunities: 2-4 pain points / opportunities, exactly one with is_primary=true (the most company-specific and
   compelling one for an exhibition presentation). For each:
   - evidence_classification:
     CONFIRMED  = a profile fact from public_challenges / transformation_initiatives / news explicitly supports it
                  (cite those source ids in supporting_source_ids);
     INFERRED   = reasonable opportunity derived from the company's documented operations/products
                  (supporting_facts must quote those profile facts);
     ILLUSTRATIVE = hypothetical example of potential value when operations are not documented;
     UNKNOWN    = not enough information.
   - Industry-wide challenges are NEVER CONFIRMED for this company. Problems the company solves for its own
     clients (marketing copy) are NOT the company's challenges.
   - Never base an opportunity on litigation, debts, financial or legal matters, or anything that would embarrass
     the company if shown to its own staff at an exhibition.
   - NEVER invent internal failures, defects, losses, downtime, inefficiencies, costs, ROI, percentages,
     productivity figures, internal systems, AI deployments or initiatives. Describe opportunities as potential,
     e.g. "could", "may", "an opportunity to". No numbers that are not in the profile.
   - presentation_framing: one visitor-facing sentence using language appropriate to the classification
     (CONFIRMED: "You have publicly announced..."; INFERRED: "Operations like your X typically involve...";
     ILLUSTRATIVE: "For example, a company in your sector could...").
   - confidence 0-1 reflecting evidence strength (ILLUSTRATIVE <= 0.4, INFERRED <= 0.75).
2. nebula_mapping: 2-5 catalogue services most relevant to THIS company, each with why_relevant tied to profile
   facts, the business function, a concrete potential_application, related ECI phases and capability ids.
3. eci_phases: exactly 7 entries, phase_number 0..6. For each phase give company_specific_focus and 2-3
   company_specific_examples / workflows / use_cases that reference this company's actual products, operations,
   markets or initiatives (grounded_in lists the profile facts used). Use INFERRED when grounded in documented
   facts, ILLUSTRATIVE otherwise.
"""


FIGURE_RE = re.compile(r"(\d[\d,.]*\s*(%|percent|x\b|×|crore|lakh|hours?|hrs|days?|weeks?|minutes?|mins?)|(₹|rs\.?|inr|\$|usd)\s*\d[\d,.]*)", re.I)


def _strip_unsupported_figures(text: str, corpus: str) -> str:
    if not text or not FIGURE_RE.search(text):
        return text
    kept = []
    for sent in re.split(r"(?<=[.!?])\s+", text):
        figs = [m.group(0) for m in FIGURE_RE.finditer(sent)]
        if all(re.sub(r"\s+", "", f).lower() in corpus for f in figs):
            kept.append(sent)
    return " ".join(kept)


def validate_analysis(raw: Dict[str, Any], catalogue: Dict[str, Any], extracted: Dict[str, Any],
                      corpus: str, limited: bool) -> Dict[str, Any]:
    svc = {s["id"]: s for s in catalogue["services"]}
    caps = {c["id"]: c for c in catalogue["capabilities"]}
    phases = {p["phase_number"]: p for p in catalogue["phases"]}
    corpus_n = re.sub(r"\s+", "", corpus.lower())
    bi = extracted.get("business_intelligence") or {}
    challenge_srcs = {s for k in ("public_challenges", "transformation_initiatives", "news") for it in bi.get(k) or [] for s in it.get("sources", [])}
    has_docs = bool(extracted.get("operations") or extracted.get("products"))
    issues: List[str] = []

    from .research import SENSITIVE_RE
    opps = []
    for o in raw.get("opportunities") or []:
        if SENSITIVE_RE.search(" ".join([o.get("title", ""), o.get("description", "")] + list(o.get("supporting_facts") or []))):
            issues.append(f"dropped sensitive opportunity '{o.get('title')}'")
            continue
        cls =o.get("evidence_classification") if o.get("evidence_classification") in EVIDENCE else "UNKNOWN"
        srcs = [s for s in o.get("supporting_source_ids") or [] if s in challenge_srcs]
        if limited and cls in ("CONFIRMED", "INFERRED"):
            cls = "ILLUSTRATIVE"; issues.append(f"downgraded '{o.get('title')}' to ILLUSTRATIVE (limited profile)")
        if cls == "CONFIRMED" and not srcs:
            cls = "INFERRED"; issues.append(f"downgraded '{o.get('title')}' CONFIRMED->INFERRED (no challenge/initiative source)")
        if cls == "INFERRED" and not (o.get("supporting_facts") and has_docs):
            cls = "ILLUSTRATIVE"; issues.append(f"downgraded '{o.get('title')}' INFERRED->ILLUSTRATIVE (no documented facts)")
        cap = {"CONFIRMED": 0.95, "INFERRED": 0.75, "ILLUSTRATIVE": 0.4, "UNKNOWN": 0.1}[cls]
        for k in ("description", "why_relevant", "presentation_framing", "evidence_reasoning"):
            before = o.get(k) or ""
            o[k] = _strip_unsupported_figures(before, corpus_n)
            if o[k] != before:
                issues.append(f"removed unsupported figure from opportunity '{o.get('title')}'.{k}")
        opps.append({
            **o,
            "evidence_classification": cls,
            "supporting_source_ids": srcs if cls == "CONFIRMED" else o.get("supporting_source_ids") or [],
            "confidence": round(min(float(o.get("confidence") or 0), cap), 2),
            "nebula_service_ids": [s for s in o.get("nebula_service_ids") or [] if s in svc],
            "nebula_service_names": [svc[s]["name"] for s in o.get("nebula_service_ids") or [] if s in svc],
            "nebula_capability_ids": [c for c in o.get("nebula_capability_ids") or [] if c in caps],
            "eci_phases": sorted({p for p in o.get("eci_phases") or [] if p in phases}),
        })
    rank = {"CONFIRMED": 0, "INFERRED": 1, "ILLUSTRATIVE": 2, "UNKNOWN": 3}
    if opps:
        primaries = [o for o in opps if o.get("is_primary")]
        best = min(primaries or opps, key=lambda o: (rank[o["evidence_classification"]], -o["confidence"]))
        for o in opps:
            o["is_primary"] = o is best
        opps.sort(key=lambda o: (not o["is_primary"], rank[o["evidence_classification"]], -o["confidence"]))
        for i, o in enumerate(opps):
            o["priority_rank"] = i + 1

    mapping = []
    for m in raw.get("nebula_mapping") or []:
        if m.get("service_id") not in svc:
            issues.append(f"dropped unknown service id {m.get('service_id')}")
            continue
        if any(x["service_id"] == m["service_id"] for x in mapping):
            continue
        mapping.append({**m, "service_name": svc[m["service_id"]]["name"],
                        "capability_ids": [c for c in m.get("capability_ids") or [] if c in caps],
                        "capability_names": [caps[c]["name"] for c in m.get("capability_ids") or [] if c in caps],
                        "eci_phases": sorted({p for p in m.get("eci_phases") or [] if p in phases}),
                        "potential_application": _strip_unsupported_figures(m.get("potential_application", ""), corpus_n)})

    by_num = {p.get("phase_number"): p for p in raw.get("eci_phases") or [] if isinstance(p.get("phase_number"), int)}
    eci = []
    for n in sorted(phases):
        p = by_num.get(n) or {}
        cls = p.get("evidence_classification") if p.get("evidence_classification") in ("INFERRED", "ILLUSTRATIVE") else "ILLUSTRATIVE"
        if limited or not has_docs:
            cls = "ILLUSTRATIVE"
        clean = lambda xs: [x for x in (_strip_unsupported_figures(s, corpus_n) for s in xs or []) if x]
        eci.append({
            "phase_number": n,
            "phase_name": phases[n]["name"],               # framework text always from catalogue
            "framework_description": phases[n]["description"],
            "company_specific_focus": _strip_unsupported_figures(p.get("company_specific_focus", ""), corpus_n),
            "company_specific_examples": clean(p.get("company_specific_examples")),
            "workflows": clean(p.get("workflows")),
            "use_cases": clean(p.get("use_cases")),
            "grounded_in": p.get("grounded_in") or [],
            "evidence_classification": cls,
            "nebula_service_ids": [s for s in p.get("nebula_service_ids") or [] if s in svc],
        })
        if not p:
            issues.append(f"phase {n} missing from model output")

    return {"opportunities": opps, "nebula_mapping": mapping, "eci_phases": eci, "validation_issues": issues}


async def analyse(company: Dict[str, Any], extracted: Dict[str, Any], catalogue: Dict[str, Any],
                  llm: GeminiResearchClient, corpus: str, limited: bool) -> Dict[str, Any]:
    profile = compact_profile(company, extracted)
    raw = await llm.json_call(company["id"], "analysis", analysis_prompt(profile, catalogue, limited), ANALYSIS_SCHEMA, thinking_budget=2048)
    return validate_analysis(decode_raw(raw, code_maps(catalogue)), catalogue, extracted, corpus, limited)


def unknown_analysis(catalogue: Dict[str, Any]) -> Dict[str, Any]:
    """For companies with no verifiable public information: framework only, nothing company-specific."""
    return {
        "opportunities": [{
            "title": "Insufficient public information", "description": "No verifiable public information was found to assess this company's operations.",
            "why_relevant": "", "evidence_reasoning": "No official website or credible external source could be verified.",
            "evidence_classification": "UNKNOWN", "supporting_facts": [], "supporting_source_ids": [], "confidence": 0.0,
            "business_function": "leadership_strategy", "nebula_service_ids": [], "nebula_service_names": [],
            "nebula_capability_ids": [], "eci_phases": [0], "is_primary": True, "priority_rank": 1,
            "presentation_framing": "Let's start by understanding your business goals together.",
        }],
        "nebula_mapping": [],
        "eci_phases": [{"phase_number": p["phase_number"], "phase_name": p["name"], "framework_description": p["description"],
                        "company_specific_focus": "", "company_specific_examples": [], "workflows": [], "use_cases": [],
                        "grounded_in": [], "evidence_classification": "ILLUSTRATIVE", "nebula_service_ids": []}
                       for p in catalogue["phases"]],
        "validation_issues": ["no public information - analysis not generated"],
    }
