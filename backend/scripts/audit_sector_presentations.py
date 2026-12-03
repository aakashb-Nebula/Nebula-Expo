"""Read-only audit: every sector / subsector of the sector library and the presentation it produces.

For each combination it builds the visitor presentation exactly as the app does for a visitor who chose that sector
and subsector (Case C, the name "Test Organisation") and checks:
  - the visual world, lexicon and NEBULA site sector the presentation uses;
  - the pain-point playbook(s) and how they were matched (exact / grouped / closest / none);
  - pain points and the NEBULA services recommended in the follow-up;
  - whether any caption uses vocabulary that belongs to a different sector (wrong-sector content);
  - whether generic fallback content is shown (no playbook, "any organisation", enterprise world for a named sector);
  - how many classified companies use the combination.

Nothing is written to the library or the company data. Output: docs/SECTOR_PRESENTATION_AUDIT.md and
storage/processed/sector_presentation_audit.json.

    cd backend; .venv\\Scripts\\python.exe scripts\\audit_sector_presentations.py
"""
from __future__ import annotations

import collections
import json
import logging
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
logging.disable(logging.INFO)

from app.services import sector_library as lib  # noqa: E402
from app.services.presentation_director import nebula_site  # noqa: E402
from app.services.presentation_director.lexicon import LEXICON  # noqa: E402
from app.services.presentation_director.master_template import build_master_plan  # noqa: E402
from app.services.presentation_director.worlds import WORLD_DIRECTION  # noqa: E402

# Words that belong unmistakably to one sector. A caption that uses another sector's word is flagged unless the
# sector's own library entry uses that word too (then it is part of that sector's own content).
SIGNATURE = {
    "healthcare": ["patient", "clinic", "hospital", "ward", "clinical", "doctor", "pharmacy"],
    "education": ["student", "school", "campus", "admission", "faculty", "classroom", "exam"],
    "hospitality": ["guest", "hotel", "restaurant", "menu", "reservation", "kitchen"],
    "logistics": ["shipment", "fleet", "consignment", "freight", "trip sheet"],
    "agri": ["farm", "crop", "grower", "harvest", "farmer"],
    "manufacturing": ["shop floor", "machine shop", "melt shop", "cnc", "production line", "casting", "work order", "factory"],
    "software": ["sprint", "codebase", "release notes", "pull request"],
    "marketing": ["campaign", "creative brief", "media plan"],
    "mining": ["mine", "haul", "overburden", "blast"],
}




def diorama_family(world: str, plan: dict) -> str:
    """The opening scene the film draws (frontend cinema/dioramas.ts familyOf, the same rule for these two worlds):
    financial and professional firms get their own work floor instead of the generic office."""
    import re
    co = plan.get("company") or {}
    h = f"{co.get('sub_industry') or ''} {co.get('industry_label') or ''}".lower()
    if world in ("software", "enterprise") and not re.search(r"software|cloud|saas|it services|erp|cad|tally", h):
        if re.search(r"financ|bank|wealth|insur|tax|account|audit|nbfc|invest|fintech|credit|loan", h):
            return "finance"
        if re.search(r"professional|consult|legal|law firm|advis|business services", h):
            return "professional"
    return "office" if world in ("software", "enterprise") else world
def strings(x) -> list:
    if isinstance(x, str):
        return [x]
    if isinstance(x, dict):
        return [s for k, v in x.items() if k not in ("id", "scene_id", "kind", "world", "reveal", "grade") for s in strings(v)]
    if isinstance(x, list):
        return [s for v in x for s in strings(v)]
    return []


def captions(plan) -> list:
    out = []
    for sc in plan["scenes"]:
        for c in sc.get("captions") or sc.get("beats") or []:
            out.extend(strings(c))
        out.extend(strings(sc.get("statements") or []))
        out.extend(strings(sc.get("payload") or {}))
    return [s for s in out if len(s) > 3]


def word_in(word: str, text: str) -> bool:
    return re.search(r"\b" + re.escape(word) + r"s?\b", text) is not None


def audit_one(sid: str, sub_key, counts) -> dict:
    S = lib.sector(sid)
    sub = lib.subsector(sid, sub_key) if sub_key else None
    plan = build_master_plan({"name": "Test Organisation", "listed": False}, sector_id=sid, sub_key=sub_key, chosen_by_visitor=True)
    world = plan["direction"]["world"]
    pbs = lib.playbooks_for(sid, sub_key)  # sector level: every playbook of the sector
    mapping = lib.playbook_mapping(sid, sub_key) if sub_key else {}
    caps = captions(plan)
    text = " \n ".join(caps).lower()
    own = (json.dumps(S, ensure_ascii=False) + json.dumps([dict(p) for p in pbs], ensure_ascii=False)
           + json.dumps(LEXICON.get(world) or {}, ensure_ascii=False)).lower()
    foreign = []
    own_sector_key = {"it-saas": "software", "agencies": "logistics"}.get(sid, sid)
    for other, words in SIGNATURE.items():
        if other == own_sector_key or (other == "manufacturing" and sid == "manufacturing"):
            continue
        for w in words:
            if word_in(w, text) and not word_in(w, own):
                hit = next(c for c in caps if word_in(w, c.lower()))
                foreign.append(dict(word=w, belongs_to=other, caption=hit[:140]))
    site = nebula_site.sector(S.get("site_domain") or "") or {}
    follow = plan.get("followup") or {}
    services = sorted({s["name"] for pp in follow.get("pain_points") or [] for s in pp.get("services") or []})
    issues = []
    if world not in WORLD_DIRECTION:
        issues.append("unknown visual world")
    if world == "enterprise" and sid != lib.GENERAL and diorama_family(world, plan) == "office":
        issues.append("generic 'enterprise' visuals (no world for this sector)")
    if world not in LEXICON:
        issues.append("no lexicon for world (generic records/roles)")
    if sub_key and not lib.playbooks_for(sid, sub_key):
        issues.append("no pain-point playbook: generic sector-level content")
    elif sub_key and mapping.get("match") == "closest":
        issues.append(f"playbook is the closest match ({', '.join(p['id'] + ' ' + p.get('name', p.get('title', '')) for p in pbs)}), not this subsector's own")
    if not site.get("solutions"):
        issues.append("NEBULA site has no solution areas for this sector: services come from the library only")
    if "any organisation" in text and sid != lib.GENERAL:
        issues.append("caption says 'any organisation' (generic fallback)")
    if foreign:
        issues.append("wording from another sector: " + ", ".join(sorted({f"{f['word']} ({f['belongs_to']})" for f in foreign})))
    if not plan["company"]["sub_industry"] and sub_key:
        issues.append("subsector name missing from plan")
    return dict(
        sector_id=sid, sector=S["name"], group=S.get("group"), subsector=sub_key, subsector_name=(sub or {}).get("name") or "(sector level)",
        world=world, world_label=WORLD_DIRECTION.get(world, {}).get("label"), site_domain=S.get("site_domain"),
        site_solutions=[x["title"] for x in site.get("solutions") or []],
        playbooks=[f"{p['id']} {p.get('name') or p.get('title') or ''}".strip() for p in pbs], playbook_match=mapping.get("match"),
        pain_points=[p["title"] for p in plan["followup"].get("pain_points") or []] if plan.get("followup") else [],
        services=services, companies=counts.get((sid, sub_key), 0), foreign_words=foreign, issues=issues,
        status="OK" if not issues else ("REVIEW" if all(i.startswith(("playbook is the closest", "NEBULA site has no", "generic 'enterprise'")) for i in issues) else "ISSUE"),
        stage_captions=[sc.get("title", "") for sc in plan["scenes"]],
    )


def main() -> None:
    rows = lib.classification_rows()
    counts = collections.Counter((r.get("sector_id"), r.get("subsector")) for r in rows)
    out = []
    for sid, S in lib.sectors().items():
        subs = list((S.get("subsectors") or {}).keys())
        out.append(audit_one(sid, None, counts))
        for k in subs:
            out.append(audit_one(sid, k, counts))
    # classified companies whose sector/subsector the library cannot resolve
    unresolved = [dict(name=r["name"], sector_id=r.get("sector_id"), subsector=r.get("subsector"), status=r.get("status"))
                  for r in rows if r.get("sector_id") not in lib.sectors() or (r.get("subsector") and not lib.subsector(r["sector_id"], r["subsector"]))]
    no_sub = [dict(name=r["name"], sector_id=r.get("sector_id"), status=r.get("status")) for r in rows if not r.get("subsector")]
    st = collections.Counter(x["status"] for x in out)
    store = ROOT / "storage" / "processed" / "sector_presentation_audit.json"
    store.write_text(json.dumps(dict(summary=st, combinations=out, unresolved=unresolved, no_subsector=no_sub), indent=2, ensure_ascii=False), encoding="utf-8")
    md = ["# Sector / subsector presentation audit", "",
          "Generated by `backend/scripts/audit_sector_presentations.py` (read-only). Each row is the presentation a visitor gets "
          "for that sector and subsector, built by the same code the app uses.", "",
          f"Combinations: {len(out)} · OK {st.get('OK', 0)} · REVIEW {st.get('REVIEW', 0)} · ISSUE {st.get('ISSUE', 0)} · "
          f"classified companies {len(rows)} · unresolved classifications {len(unresolved)} · companies without a subsector {len(no_sub)}", "",
          "| Sector | Subsector | Companies | Visual world | Playbook (match) | NEBULA site solutions | Status | Notes |", "|---|---|---:|---|---|---|---|---|"]
    for x in out:
        md.append(f"| {x['sector']} | {x['subsector_name']} | {x['companies']} | {x['world_label']} | "
                  f"{'; '.join(x['playbooks']) or '—'} ({x['playbook_match'] or '—'}) | {len(x['site_solutions'])} | {x['status']} | {'; '.join(x['issues']) or '—'} |")
    if no_sub:
        md += ["", "## Companies without a subsector (sector-level presentation)", ""] + [f"- {r['name']} · {r['sector_id']} · {r['status']}" for r in no_sub]
    if unresolved:
        md += ["", "## Unresolved classifications", ""] + [f"- {r['name']} · {r['sector_id']} / {r['subsector']}" for r in unresolved]
    (ROOT.parent / "docs" / "SECTOR_PRESENTATION_AUDIT.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print(dict(st), "unresolved", len(unresolved), "no_sub", len(no_sub))
    for x in out:
        if x["status"] != "OK":
            print(f"  {x['status']:6s} {x['sector_id']}/{x['subsector']}: {'; '.join(x['issues'])}")


if __name__ == "__main__":
    main()
