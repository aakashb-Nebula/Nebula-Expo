"""Prepare every master-template presentation in advance, so a visitor's film starts at once.

  1. caches each listed company's verified facts (storage/processed/master_facts), read-only from Supabase;
  2. builds the master plan for every listed company and for every sector / sub-sector a visitor can choose;
  3. synthesises each distinct narration once with Kokoro (cached by text in storage/processed/tts_cache);
  4. writes a report with the measured duration of every scene narration (each 20-25 s, the film under 3 minutes).
     A wording that measures outside 20-25 s is replaced by the next candidate at the following round.

Usage (from the repo root):
  backend/.venv/Scripts/python.exe backend/scripts/prepare_presentations.py [--sectors-only] [--no-audio] [--limit N]
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.chdir(ROOT)

from app.core.config import settings  # noqa: E402
from app.services import narration_timing, sector_library as lib  # noqa: E402
from app.services.presentation_director.master_template import build_master_plan  # noqa: E402
from app.services.visitor_orchestrator import visitor_orchestrator as vo  # noqa: E402


def company_plans(limit: int):
    items = vo.directory().items
    if limit:
        items = items[:limit]
    for i, it in enumerate(items):
        sid = vo.start_session("prepare", "prepare")
        s = vo.get_session(sid)
        s["company_id"], s["company_name"] = str(it["id"]), it["display_name"]
        ctx = vo.master_context(sid)
        vo._sessions.pop(sid, None)
        if ctx["needs_sector"]:
            continue  # the visitor chooses the sector; the sector scenes are prepared below
        facts = vo.company_facts(ctx["company_id"], ctx["name"])
        company = dict(id=ctx["company_id"], name=ctx["name"], legal_name=ctx["legal_name"], logo_url=ctx["logo_url"], listed=True)
        yield f"company:{ctx['name']}", build_master_plan(company, ctx["sector_id"], ctx["subsector"], facts=facts, row=ctx["row"])
        if (i + 1) % 50 == 0:
            print(f"  planned {i + 1}/{len(items)} companies", flush=True)


def sector_plans():
    for sid, S in lib.sectors().items():
        for sub in [None, *(S.get("subsectors") or {}).keys()]:
            yield f"sector:{sid}/{sub or '-'}", build_master_plan(dict(id="", name="", listed=False), sid, sub, chosen_by_visitor=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sectors-only", action="store_true")
    ap.add_argument("--no-audio", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args()

    from app.services.presentation_director import master_template as mt

    measured = json.loads(mt._MEASURED_PATH.read_text(encoding="utf-8")) if mt._MEASURED_PATH.exists() else {}
    durations: dict = {}
    # Phase narrations are chosen against the measured length of their recording, so plan, record, and plan again
    # until every phase narration in use has been recorded (usually two rounds).
    for rnd in range(8):
        mt.reload_measurements()
        texts: dict = {}
        phase_texts = defaultdict(set)
        plans = list(sector_plans())
        if not a.sectors_only:
            plans += list(company_plans(a.limit))
        for key, plan in plans:
            for sc in plan["scenes"]:
                texts.setdefault(sc["narration"], key)
                phase_texts[(sc["kind"], sc["act"])].add(sc["narration"])
        print(f"round {rnd + 1}: {len(plans)} plans, {len(texts)} distinct narrations", flush=True)
        if a.no_audio:
            break
        from app.services.film_timeline_service import film_timeline_service as fts
        from app.services.kokoro_tts_service import kokoro_tts_service as tts

        t0 = time.time()
        fresh = 0
        for i, text in enumerate(texts):
            r = tts.synthesize_timed(narration_timing.tokens_for(text, fts.apply_pronunciation_overrides),
                                     voice="af_sarah", speed=tts.default_speed)
            durations[text] = round(float(r["duration"]), 2)
            measured[mt.narration_key(text)] = durations[text]
            fresh += 0 if r.get("cached") else 1
            if (i + 1) % 25 == 0:
                print(f"  narration {i + 1}/{len(texts)}  ({fresh} new, {time.time() - t0:.0f} s)", flush=True)
        print(f"narration ready: {len(texts)} clips, {fresh} newly synthesised in {time.time() - t0:.0f} s", flush=True)
        mt._MEASURED_PATH.write_text(json.dumps(measured, indent=0, sort_keys=True), encoding="utf-8")
        if fresh == 0:
            break

    report = {"plans": len(plans), "narrations": len(texts), "scenes": {}}
    out_of_range = []
    for (kind, act), group in sorted(phase_texts.items(), key=lambda x: x[0][1]):
        ds = [durations[t] for t in group if t in durations]
        report["scenes"][act] = dict(kind=kind, variants=len(group), min_s=min(ds) if ds else None, max_s=max(ds) if ds else None)
        for t in group:
            d = durations.get(t)
            if d is not None and not (20.0 <= d <= 25.0):  # every scene 20-25 s
                out_of_range.append(dict(scene=act, seconds=d, text=t))
    report["out_of_range"] = out_of_range
    totals = [sum(durations.get(sc["narration"], 0) for sc in plan["scenes"]) for _, plan in plans]
    report["total_min_s"], report["total_max_s"] = round(min(totals), 1), round(max(totals), 1)
    path = os.path.join(settings.STORAGE_PROCESSED_DIR, "master_presentation_report.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1, ensure_ascii=False)
    print(f"report: {path}  ({len(out_of_range)} scene narrations outside 20-25 s)")
    print(f"film narration: {report['total_min_s']}-{report['total_max_s']} s (limit 180 s)")
    for act, r in report["scenes"].items():
        print(f"  {act:36} {r['variants']:4} variants  {r['min_s']}-{r['max_s']} s")


if __name__ == "__main__":
    main()
