"""Explore Industries (homepage): one eight-chapter presentation framework for every industry, sector and sub-sector.

The ten industries are the official NEBULA site's sector list (JOURNEYS.domains). Each groups the sector-library
sectors that map to it (`site_domain`); "Other" groups the proposed sectors. Every sector and sub-sector of the library
(66 combinations) gets the same eight chapters, filled only from verified sources:

  1 Introduction      library `industry.what`, sub-sector profile, NEBULA's own sector introduction (site)
  2 Operations        library `industry.operations` / `workflows`, sub-sector workflows
  3 Challenges        library pain points (sub-sector examples first) - common industry challenges, never a claim
                      about the visitor's company
  4 Opportunities     where ECI/AI applies to each challenge (library `eci`), records -> structured fields (playbook)
  5 NEBULA solutions  each challenge's documented solution (offer / how / implementation) and NEBULA services; the
                      site's solution areas for the industry where the site lists them
  6 Visualization     the sector's worked example: today's steps -> with ECI, its integrations and approvals
  7 Impact            each challenge's operational impact today -> its documented potential value (labelled potential)
  8 Closing           the first step (Phase Zero) and what comes next

Nothing is generated: when a source has nothing for a field, the field is empty and the limitation is listed in
`limitations` (e.g. a sub-sector whose playbook is the closest match, or an industry without site solution areas).
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from app.services import sector_library as lib
from app.services.presentation_director import nebula_site

# The site's industry order, and which library sectors belong to each (by their own `site_domain`).
SITE_ORDER = ["manufacturing", "healthcare", "it-saas", "education", "hospitality", "logistics", "agri", "agencies",
              "marketing", "other"]
OTHER = "other"


def _site_domains() -> Dict[str, Dict[str, Any]]:
    out: Dict[str, Dict[str, Any]] = {}
    for d in (nebula_site._site().get("journeys") or {}).get("domains", []):
        out[d["id"]] = d
    return out


def _sectors_for(domain_id: str) -> List[Dict[str, Any]]:
    secs = [s for s in lib.sectors().values() if (s.get("site_domain") or OTHER) == domain_id]
    # the cross-sector "general" entry closes the "Other" industry (for an organisation that fits no listed sector)
    secs.sort(key=lambda s: (s["id"] == lib.GENERAL, s.get("group") != "existing", s["name"]))
    return secs


def catalogue() -> List[Dict[str, Any]]:
    """The ten industries, each with its sectors and sub-sectors (the presentation's choices)."""
    site = _site_domains()
    out = []
    for did in SITE_ORDER:
        d = site.get(did) or {}
        secs = _sectors_for(did)
        if not secs:
            continue
        out.append(dict(
            id=did, name=d.get("name") or secs[0]["name"], short=d.get("short") or "",
            has_site_solutions=bool(d.get("solutions")),
            sectors=[dict(id=s["id"], name="Any organisation (cross-sector)" if s["id"] == lib.GENERAL else s["name"],
                          coverage=s.get("coverage") or "",
                          subsectors=[dict(key=k, name=v["name"]) for k, v in (s.get("subsectors") or {}).items()])
                     for s in secs],
        ))
    return out


def combinations() -> List[tuple]:
    """Every (sector, sub-sector or None) the presentation can be shown for."""
    out = []
    for ind in catalogue():
        for s in ind["sectors"]:
            out.append((s["id"], None))
            out += [(s["id"], x["key"]) for x in s["subsectors"]]
    return out


def _amp(t: str) -> str:
    return (t or "").replace(" and ", " & ")


def build(sector_id: str, sub_key: Optional[str] = None, company: str = "") -> Dict[str, Any]:
    if sector_id not in lib.sectors():
        raise KeyError(f"Unknown sector: {sector_id}")
    S = lib.sector(sector_id)
    sub = lib.subsector(sector_id, sub_key) if sub_key else None
    if sub_key and not sub:
        raise KeyError(f"Unknown sub-sector {sub_key} for {sector_id}")
    company = " ".join((company or "").split())[:60]
    domain_id = S.get("site_domain") or OTHER
    site = _site_domains().get(domain_id) or {}
    industry = S.get("industry") or {}
    pains = lib.ranked_pain_points(sector_id, sub_key if sub else None, "", 4 if len(S.get("pain_points") or []) >= 4 else 3)
    pbs = lib.playbooks_for(sector_id, sub_key if sub else None, company)
    pb = pbs[0] if pbs else None
    mapping = lib.playbook_mapping(sector_id, sub_key) if sub else {}
    pe = S.get("practical_example") or {}
    services = lib.common()["services"]
    limitations: List[str] = []
    if sub and not pbs:
        limitations.append(f"No pain-point playbook for {sub['name']}: its records and examples are the sector's.")
    elif sub and mapping.get("match") == "closest":
        limitations.append(f"{sub['name']} uses the closest playbook ({pb['name'] if pb else '—'}), not one of its own.")
    if not site.get("solutions"):
        limitations.append("The NEBULA site lists no solution areas for this industry: solutions come from the sector library.")

    who = company or "your organisation"
    title = sub["name"] if sub else S["name"]

    ch: List[Dict[str, Any]] = []
    # 1 Introduction
    ch.append(dict(
        id="intro", label="Introduction", kicker=S["name"] + (f" · {sub['name']}" if sub else ""),
        title=title, company=company,
        lead=(sub or {}).get("profile") or industry.get("what") or S.get("coverage") or "",
        body=industry.get("what") if sub and sub.get("profile") else "",
        nebula=(site.get("nebula_intro") or "") if site.get("solutions") or site.get("nebula_intro") else "",
        audiences=list(site.get("audiences") or [])[:4],
        narration=f"{title}. {(sub or {}).get('profile') or industry.get('what') or ''}",
    ))
    # 2 Operations
    sub_wf = list((sub or {}).get("workflows") or [])
    wf = [dict(name=w["name"], detail=w.get("detail", "")) for w in industry.get("workflows") or []]
    if sub_wf:  # the sub-sector's own flow, with the sector's details where the names agree
        details = {w["name"].lower(): w["detail"] for w in wf}
        wf = [dict(name=n, detail=details.get(n.lower(), "")) for n in sub_wf]
    if not all(w["detail"] for w in wf):  # details on every step or on none (a flow reads as one)
        wf = [dict(name=w["name"], detail="") for w in wf]
    ch.append(dict(
        id="operations", label="Operations", kicker="How the work flows", title="Business operations",
        flow=wf[:6], areas=[_amp(o) for o in industry.get("operations") or []][:5],
        requirements=list(industry.get("requirements") or [])[:4],
        narration=f"How the work flows: {', '.join(w['name'].lower() for w in wf[:5])}.",
    ))
    # 3 Challenges
    ch.append(dict(
        id="challenges", label="Challenges", kicker="Common challenges in this industry", title="Where work gets stuck",
        note=f"Common industry challenges — not confirmed problems of {company}." if company else
             "Common industry challenges — not a claim about any one organisation.",
        items=[dict(id=p["id"], title=p["title"], text=p.get("explanation") or p.get("source") or "",
                    causes=list(p.get("root_causes") or [])[:3], example=p.get("subsector_example") or p.get("example") or "")
               for p in pains],
        narration=" ".join(f"{p['title']}." for p in pains),
    ))
    # 4 Technology opportunities
    ch.append(dict(
        id="opportunities", label="Opportunities", kicker="Where technology helps", title="Technology opportunities",
        items=[dict(challenge=p["title"], uses=list(p.get("eci") or [])[:3], phases=list(p.get("phases") or []))
               for p in pains],
        records=list((pb or {}).get("unstructured") or [])[:6],
        fields=list((pb or {}).get("structured") or [])[:6],
        playbook=(pb or {}).get("name") or "",
        narration="Where technology helps: scattered records become structured, searchable data, and repeated work "
                  "becomes assisted and automated, with people approving.",
    ))
    # 5 NEBULA solutions
    ch.append(dict(
        id="solutions", label="NEBULA solutions", kicker="What NEBULA brings", title="NEBULA solutions",
        items=[dict(challenge=p["title"], offer=(p.get("solution") or {}).get("offer") or "",
                    how=(p.get("solution") or {}).get("how") or "",
                    implementation=(p.get("solution") or {}).get("implementation") or "",
                    services=[services[k]["name"] for k in p.get("services") or [] if k in services],
                    areas=list(p.get("solution_areas") or [])[:3])
               for p in pains],
        site_solutions=[dict(title=x["title"], description=x.get("description", "")) for x in (site.get("solutions") or [])[:5]],
        narration=" ".join(f"For {p['title'].lower()}: {(p.get('solution') or {}).get('offer') or ''}" for p in pains[:2]),
    ))
    # 6 Solution visualization (the sector's worked example)
    contrib = pe.get("contributions") or {}
    ch.append(dict(
        id="visualization", label="In practice", kicker="One workflow, before and after", title=pe.get("title") or "In practice",
        before=list(pe.get("current") or []), after=list(pe.get("improved") or []),
        phases=[dict(n=int(k), text=v) for k, v in sorted(contrib.items(), key=lambda kv: int(kv[0]))],
        integrations=list(pe.get("integrations") or []), approvals=list(pe.get("approvals") or []),
        service=pe.get("service") or "",
        narration=pe.get("narration") or "",
    ))
    # 7 Impact
    ch.append(dict(
        id="impact", label="Impact", kicker="Potential impact", title="Business impact",
        note="Potential outcomes from the sector library — not verified results" + (f" for {company}." if company else "."),
        items=[dict(challenge=p["title"], today=p.get("operational_impact") or "", cost=p.get("business_impact") or "",
                    potential=(p.get("solution") or {}).get("value") or "") for p in pains],
        value=pe.get("value") or "",
        narration=pe.get("value") or "",
    ))
    # 8 Closing
    pz = services["phase_zero"]
    ch.append(dict(
        id="closing", label="Next step", kicker=f"For {company}" if company else "Next step",
        title=f"Where {who} could start" if company else "Where to start",
        first_step=dict(name=pz["name"], offer=pz["offer"]),
        capabilities=[dict(name=services[k]["name"], offer=services[k]["offer"]) for k in ("enterprise", "eci", "upskill")],
        summary=S.get("problem") or "",
        line=lib.common().get("closing_line") or "",
        narration=f"{pz['name']}. {pz['offer']}",
    ))
    return dict(
        version="industry-1",
        industry=dict(id=domain_id, name=site.get("name") or S["name"]),
        sector=dict(id=S["id"], name=S["name"]), subsector=dict(key=sub["key"], name=sub["name"]) if sub else None,
        company=company, playbook=(pb or {}).get("id"), playbook_match=mapping.get("match") if sub else None,
        chapters=ch, limitations=limitations,
    )


__all__ = ["catalogue", "combinations", "build", "SITE_ORDER"]
