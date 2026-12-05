"""Prepare every master-template presentation in advance, so a visitor's film starts at once.

  1. caches each listed company's verified facts (storage/processed/master_facts), read-only from Supabase;
  2. builds the master plan for every listed company and for every sector / sub-sector a visitor can choose;
  3. synthesises each distinct narration once with Kokoro (cached by text in storage/processed/tts_cache);
  4. writes a report with the measured duration of every scene narration (each 20-25 s, the film under 3 minutes).
     A wording that measures outside 20-25 s is replaced by the next candidate at the following round.

Usage (from the repo root):
  backend/.venv/Scripts/python.exe backend/scripts/prepare_presentations.py [--sectors-only] [--no-audio] [--limit N] [--count]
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


def record_caption_voice(plans) -> None:
    """Every caption line of every plan, spoken by the presentation narrator (cached by text in tts_cache), with a
    report of lines whose speech is longer than their caption slot (the film then starts the next line just after)."""
    from app.services.film_timeline_service import film_timeline_service as fts
    from app.services.presentation_director.master_template import caption_track

    t0 = time.time()
    clips: dict = {}
    rows = []
    for key, plan in plans:
        for i, sc in enumerate(plan["scenes"]):
            win = float(sc.get("caption_window") or sc.get("duration_hint") or 0)
            ph = caption_track(sc, win)
            for j, p in enumerate(ph):
                slot = (ph[j + 1]["start"] if j + 1 < len(ph) else win) - p["start"]
                ck = (p["text"], round(slot, 1))
                if ck not in clips:
                    try:
                        clips[ck] = fts.voice_clip(p["text"], slot=slot)
                    except ValueError:  # a script the English narrator cannot read: shown without voice
                        clips[ck] = dict(speech=0.0, speed=0.0, silent=True)
                    if len(clips) % 50 == 0:
                        print(f"  caption voice {len(clips)} lines ({time.time() - t0:.0f} s)", flush=True)
                rows.append(dict(plan=key, scene=i, line=j, text=p["text"], slot=round(slot, 2),
                                 speech=clips[ck]["speech"], speed=clips[ck]["speed"], silent=clips[ck].get("silent", False)))
    over = sorted((r for r in rows if r["speech"] > r["slot"]), key=lambda r: r["slot"] - r["speech"])
    faster = [r for r in rows if r["speed"] and r["speed"] > tts_speed() + 0.001]
    report = dict(voice=settings.FILM_NARRATION_VOICE, lines=len(rows), distinct=len(clips),
                  faster_lines=len(faster), max_speed=max((r["speed"] for r in rows), default=0),
                  silent_lines=sum(1 for r in rows if r["silent"]),
                  min_margin_s=round(min(r["slot"] - r["speech"] for r in rows), 2) if rows else None, over_slot=over)
    path = os.path.join(settings.STORAGE_PROCESSED_DIR, "presentation_voice_report.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1, ensure_ascii=False)
    print(f"caption voice: {len(clips)} distinct lines over {len(rows)} captions in {time.time() - t0:.0f} s; "
          f"{len(over)} longer than their slot (report {path})", flush=True)
    print(f"  {len(faster)} lines said faster than {tts_speed()} (max {report['max_speed']}); {report['silent_lines']} shown without voice")
    for r in over[:20]:
        line = f"  {r['plan'][:44]:44} s{r['scene']} #{r['line']} slot {r['slot']:.2f} speech {r['speech']:.2f}  {r['text'][:60]}"
        print(line.encode("ascii", "replace").decode())


def record_story_voice(make_plans, sectors_only: bool = False, count_only: bool = False) -> None:
    """The narration (the story told over the captions), spoken by the presentation narrator and cached by text.

    Round 15 (audit): the sector plans are shared by every visitor, so every wording of their lines is recorded (each
    plan then chooses the fullest wording that fits, from measured lengths). A listed company's plan differs only in
    its own lines (its name, its business); recording every alternative wording of those for ~400 companies (about
    4,800 clips in Round 14) recorded mostly lines that are never said. Each company plan now records only the lines
    it will say (master_template.measure_voice, the same step a visitor's preparation runs), re-planning until every
    line it says is measured. `count_only` reports what would be recorded, and records nothing."""
    from app.services.film_timeline_service import film_timeline_service as fts
    from app.services.presentation_director import narration
    from app.services.presentation_director.master_template import measure_voice

    t0 = time.time()

    def record(w: str) -> float:
        try:
            return fts.voice_clip(w)["speech"]
        except ValueError:  # a script the English narrator cannot read: never chosen with a voice
            return 99.0

    narration.reload()
    sector = list(sector_plans())
    lines = sorted({w for _, p in sector for sc in p["scenes"] for v in sc.get("voice_script") or [] for w in v["alternatives"]})
    new = [w for w in lines if not narration.is_measured(w)]
    print(f"sector plans: {len(sector)} plans, {len(lines)} wordings, {len(new)} to record", flush=True)
    companies = [] if sectors_only else list(company_plans(0))
    if count_only:
        todo = {v["text"] for _, p in companies for sc in p["scenes"] for v in sc.get("voice_script") or []
                if not narration.is_measured(v["text"])}
        print(f"company plans: {len(companies)} plans, about {len(todo)} lines to record (only the lines each plan "
              f"says; shorter wordings chosen after a measurement may add a few)", flush=True)
        return
    for i, w in enumerate(new):
        narration.save_measurements({w: record(w)})
        if (i + 1) % 100 == 0:
            print(f"  sector wordings {i + 1}/{len(new)} ({time.time() - t0:.0f} s)", flush=True)
    narration.reload()
    plans = list(sector_plans())
    done = 0
    for k, (key, plan) in enumerate(companies):
        done += measure_voice(plan, record)["recorded"]
        if (k + 1) % 25 == 0:
            print(f"  company plans {k + 1}/{len(companies)}: {done} lines recorded ({time.time() - t0:.0f} s)", flush=True)
    plans += companies
    rows = [dict(plan=k, scene=sc["kind"], beat=v["beat"], choice=v["choice"], options=v["options"], over=bool(v.get("over")),
                 measured=narration.is_measured(v["text"]), text=v["text"])
            for k, p in plans for sc in p["scenes"] for v in sc.get("voice_script") or []]
    full = sum(1 for r in rows if r["choice"] == 0)
    plain = sum(1 for r in rows if r["choice"] == r["options"] - 1 and r["options"] > 1)
    report = dict(voice=settings.FILM_NARRATION_VOICE, plans=len(plans), lines=len(rows), fullest=full, shorter=len(rows) - full - plain,
                  caption_wording=plain, over=sum(1 for r in rows if r["over"]), unmeasured=sum(1 for r in rows if not r["measured"]),
                  over_lines=[r for r in rows if r["over"]][:200])
    path = os.path.join(settings.STORAGE_PROCESSED_DIR, "presentation_story_report.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1, ensure_ascii=False)
    print(f"story: {len(rows)} lines over {len(plans)} plans; fullest wording {full}, shorter {report['shorter']}, caption wording "
          f"{plain}, still longer than their time {report['over']}, unmeasured {report['unmeasured']} ({time.time() - t0:.0f} s)", flush=True)


def tts_speed() -> float:
    from app.services.kokoro_tts_service import kokoro_tts_service as tts

    return tts.default_speed


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sectors-only", action="store_true")
    ap.add_argument("--no-audio", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--count", action="store_true", help="report how many narration lines would be recorded; record nothing")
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
        if all(p.get("delivery") == "captions" for _, p in plans):
            # the six-stage presentation: its captions keep their times and are spoken by the narrator (Round 12).
            # Record every distinct caption line once, so a visitor's film never waits for its voice, and check that
            # each line is said within the time its caption is on screen.
            if not a.no_audio or a.count:
                record_story_voice(None, sectors_only=a.sectors_only, count_only=a.count)
            if a.count:
                return  # a count changes nothing: no report is written
            break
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
