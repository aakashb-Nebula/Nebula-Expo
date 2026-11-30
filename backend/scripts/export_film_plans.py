"""Export Presentation Director film plans for a set of companies (no TTS, no visitor session needed).

usage: python scripts/export_film_plans.py [--out ../frontend/film-lab/plans] [company_id ...]
Without ids, exports the reference set used to validate the cinematic engine across data-quality levels
and industries. Each plan is written as <slug>.json plus an index.json listing them.
"""
import argparse
import json
import os
import re
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.database.supabase import supabase_manager  # noqa: E402
from app.services.presentation_director import presentation_director  # noqa: E402

LOGO_DIR = ""

REFERENCE_SET = {
    # rich, verified
    "04d561e8-b221-4db0-b484-09d5618b6d2d": "manufacturing",   # CRI Pumps (fluid)
    "f74b00cb-5fdd-45b3-8e73-b12c3febfcbe": "manufacturing",   # BKS Fabrics (textile)
    "0edb302d-817b-4fa9-9819-50ed9b363d94": "healthcare",      # Gunam hospital
    "843e6acb-f610-4b61-8b2b-c6cd3e036150": "it-saas",         # KaarTech (software)
    "b27ebc63-0ba7-4c5c-b7fe-03e80647298d": "logistics",       # Travevo (logistics)
    "3ed4e1d0-3b6e-42fc-80c0-19394307f484": "agri",            # Coco Mama (agri)
    "7fe2f085-0c48-4564-941d-be734608041b": "manufacturing",   # Ammarun Foundries
    # limited / unverified
    "028e6918-7105-45b0-bcdc-720786349a34": "it-saas",         # Freedom Software (LIMITED)
    # no public information
    "cb237327-2916-4f98-bd74-8fce8b1e65ed": "manufacturing",   # Raksha Kavach (NO_PUBLIC_INFORMATION)
}


def stub_presentation(company_id: str, domain: str) -> SimpleNamespace:
    c = supabase_manager.get_client()
    co = (c.table("companies").select("id,display_name,legal_name,website_url,verification_status")
          .eq("id", company_id).limit(1).execute().data or [{}])[0]
    logo = (c.table("company_logos").select("storage_path,is_primary").eq("company_id", company_id)
            .order("is_primary", desc=True).limit(1).execute().data or [{}])[0]
    sp = logo.get("storage_path")
    if sp and LOGO_DIR:
        # the film lab runs without the API: cache the logo next to the plans and point the plan at it
        local = os.path.join(LOGO_DIR, sp.replace("/", "__"))
        if not os.path.exists(local):
            try:
                data = c.storage.from_("company-logos").download(sp)
                os.makedirs(LOGO_DIR, exist_ok=True)
                with open(local, "wb") as fh:
                    fh.write(data)
            except Exception as exc:  # noqa: BLE001
                print(f"    logo download failed for {sp}: {exc}")
                local = None
        if local:
            sp_url = "/film-lab/logos/" + os.path.basename(local)
            return SimpleNamespace(
                session_id="film-lab", company_id=company_id, company_name=co.get("display_name") or company_id,
                legal_name=co.get("legal_name"), website_url=co.get("website_url"), logo_url=sp_url,
                selected_domain={"id": domain, "name": domain}, verification_status=co.get("verification_status"),
                storyline=None,
            )
    return SimpleNamespace(
        session_id="film-lab", company_id=company_id, company_name=co.get("display_name") or company_id,
        legal_name=co.get("legal_name"), website_url=co.get("website_url"),
        logo_url=(f"/api/v1/storage/logo/{sp}" if sp else None),
        selected_domain={"id": domain, "name": domain}, verification_status=co.get("verification_status"),
        storyline=None,
    )


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "film-lab", "plans"))
    ap.add_argument("ids", nargs="*")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    global LOGO_DIR
    LOGO_DIR = os.path.join(os.path.dirname(os.path.abspath(a.out)), "logos")
    targets = {i: "manufacturing" for i in a.ids} if a.ids else REFERENCE_SET
    index = []
    for cid, dom in targets.items():
        plan = presentation_director.plan(__import__("app.services.presentation_director.facts", fromlist=["x"])
                                          .load_company_facts(stub_presentation(cid, dom)))
        slug = re.sub(r"[^a-z0-9]+", "-", plan["company"]["name"].lower()).strip("-")[:40]
        with open(os.path.join(a.out, f"{slug}.json"), "w", encoding="utf-8") as fh:
            json.dump(plan, fh, indent=1, ensure_ascii=False)
        q = plan["qa"]
        index.append(dict(slug=slug, name=plan["company"]["name"], level=plan["company"]["data_level"],
                          world=plan["direction"]["world"], scenes=len(plan["scenes"]),
                          duration=plan["total_duration_hint"], qa_passed=q["passed"]))
        print(f"{plan['company']['name'][:34]:34} {plan['company']['data_level']:8} {plan['direction']['world']:11} "
              f"scenes={len(plan['scenes']):2} ~{plan['total_duration_hint']:5.0f}s qa={'ok' if q['passed'] else 'FAIL'} "
              f"issues={len(q['issues'])} fixes={len(q['fixes'])}")
        for i in q["issues"]:
            print("    !", i)
        for fx in q["fixes"]:
            print("    ~", fx)
    with open(os.path.join(a.out, "index.json"), "w", encoding="utf-8") as fh:
        json.dump(index, fh, indent=1)


if __name__ == "__main__":
    main()
