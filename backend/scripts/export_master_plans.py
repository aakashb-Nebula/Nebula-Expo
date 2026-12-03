"""Export master-template plans to the film lab (frontend/film-lab/plans), for stills and engine checks.

usage: python backend/scripts/export_master_plans.py "CRI Pumps" "Nexora Careers and Global Education" sector:tic sector:agri/farming
A company name is planned the way the kiosk plans it (classification + cached verified facts); `sector:<id>[/<sub>]`
plans the presentation a visitor gets after choosing that sector.
"""
from __future__ import annotations

import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.chdir(ROOT)

import scripts.export_film_plans as efp  # noqa: E402
from app.services.presentation_director.facts import CompanyFacts  # noqa: E402
from app.services.presentation_director.master_template import build_master_plan, caption_track  # noqa: E402
from app.services.presentation_director.qa import review_plan  # noqa: E402
from app.services.visitor_orchestrator import visitor_orchestrator as vo  # noqa: E402

OUT = os.path.join(ROOT, "..", "frontend", "film-lab", "plans")


def plan_for(target: str):
    if target.startswith("sector:"):
        sid, _, sub = target[7:].partition("/")
        return build_master_plan(dict(id="", name="", listed=False), sid, sub or None, chosen_by_visitor=True), None
    res = vo.resolve_company(target)
    comp = res.get("company") or {}
    sess = vo.start_session("lab", "lab")
    s = vo.get_session(sess)
    s["company_id"], s["company_name"] = str(comp.get("id") or ""), comp.get("display_name") or target
    ctx = vo.master_context(sess)
    facts = vo.company_facts(ctx["company_id"], ctx["name"]) if ctx["listed"] else None
    logo = None
    if ctx["listed"]:
        efp.LOGO_DIR = os.path.join(os.path.dirname(os.path.abspath(OUT)), "logos")
        stub = efp.stub_presentation(ctx["company_id"], "manufacturing")
        logo = stub.logo_url if (stub.logo_url or "").startswith("/film-lab/") and ctx["logo_url"] else None
    company = dict(id=ctx["company_id"], name=ctx["name"], legal_name=ctx["legal_name"], logo_url=logo, listed=ctx["listed"])
    sector = None if not ctx["needs_sector"] else "manufacturing"
    return build_master_plan(company, sector or ctx["sector_id"], None if sector else ctx["subsector"], facts=facts,
                             row=ctx["row"], chosen_by_visitor=bool(sector) and not ctx["row"]), facts


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    ipath = os.path.join(OUT, "index.json")
    index = json.load(open(ipath, encoding="utf-8")) if os.path.exists(ipath) else []
    for target in sys.argv[1:]:
        plan, facts = plan_for(target)
        plan["qa"] = review_plan(plan, facts or CompanyFacts(company_id="", name=plan["company"]["name"]))
        if plan.get("delivery") == "captions":
            # the timed captions the kiosk shows, so the film lab times every picture as the kiosk does
            for sc in plan["scenes"]:
                sc["caption_phrases"] = caption_track(sc, sc["caption_window"])
        label = target if target.startswith("sector:") else plan["company"]["name"]
        slug = "master-" + re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-")[:40]
        with open(os.path.join(OUT, f"{slug}.json"), "w", encoding="utf-8") as fh:
            json.dump(plan, fh, indent=1, ensure_ascii=False)
        index = [x for x in index if x.get("slug") != slug] + [dict(
            slug=slug, name=plan["company"]["name"], level=plan["company"]["data_level"], world=plan["direction"]["world"],
            scenes=len(plan["scenes"]), duration=plan["total_duration_hint"], qa_passed=plan["qa"]["passed"])]
        print(f"{slug:44} case={plan['company']['case']} {plan['company']['sector_id']}/{plan['company']['subsector']} "
              f"scenes={len(plan['scenes'])} qa={'ok' if plan['qa']['passed'] else 'FAIL'} logo={bool(plan['company']['logo_url'])}")
    with open(ipath, "w", encoding="utf-8") as fh:
        json.dump(index, fh, indent=1)


if __name__ == "__main__":
    main()
