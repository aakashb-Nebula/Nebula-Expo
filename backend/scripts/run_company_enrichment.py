"""NEBULA company-intelligence enrichment pipeline (standalone; does not block the exhibition app).

Usage (from backend/):
  .venv\\Scripts\\python.exe scripts\\run_company_enrichment.py inventory            # Phase 1 inventory (read-only)
  .venv\\Scripts\\python.exe scripts\\run_company_enrichment.py run [options]        # research + persist (resumable)
  .venv\\Scripts\\python.exe scripts\\run_company_enrichment.py status               # live progress dashboard
  .venv\\Scripts\\python.exe scripts\\run_company_enrichment.py validate             # Phase 11 dataset audit
  .venv\\Scripts\\python.exe scripts\\run_company_enrichment.py retry-failed         # re-run failed / parked companies

  .venv\\Scripts\\python.exe scripts\\run_company_enrichment.py export-search-queue  # companies needing web search

run options:
  --batch-size N (20)  --concurrency N (4)  --rpm N (40)  --limit N  --ids id1,id2  --force  --dry-run
  --search-mode hints|grounded (hints = free)   --models m1,m2 (structuring model fallback chain)
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.services.company_enrichment.config import STATUS_FILE, EnrichmentConfig  # noqa: E402
from app.services.company_enrichment.inventory import run_inventory  # noqa: E402
from app.services.company_enrichment.llm import UsageLedger  # noqa: E402


def cmd_inventory(label: str) -> None:
    r = run_inventory(label)
    print(json.dumps(r["summary"], indent=2))
    print(f"\nfull report: {r['path']}")


def cmd_status() -> None:
    if not STATUS_FILE.exists():
        print("no run has written status yet")
        return
    s = json.loads(STATUS_FILE.read_text(encoding="utf-8"))
    ck = s.get("checkpoint_status_counts", {})
    print(f"run {s['run_id']}  [{s['phase']}]  updated {s['updated_at']}  version {s['research_version']}")
    print(f"companies total={s['total_companies']} completed={ck.get('completed', 0)} in_progress={len(s['in_progress'])} "
          f"pending={ck.get('pending', 0)} failed={ck.get('failed', 0)}")
    print(f"batch {s['batch_progress']['batch']}/{s['batch_progress']['of']}  this run: {s['this_run']}")
    print(f"retry queue: {len(s['retry_queue'])}  needs manual review: {len(s['needs_manual_review'])}")
    print(f"quality this run: {s['quality_this_run']}")
    print(f"sources: {s['research_source_counts']}")
    print(f"api usage: {s['api_usage']}")
    print(f"estimated cost (USD): {s['estimated_cost_usd']}")
    print(f"duration: {s['duration_s']}s  avg/company: {s['avg_s_per_company']}s")


def cmd_search_queue() -> None:
    """Companies with no verifiable website: written for the web-search agents, which create search_hints/<id>.json."""
    from app.services.company_enrichment.config import CHECKPOINT_FILE, ENRICHMENT_DIR, HINTS_DIR
    from app.services.company_enrichment.db import fetch_all
    ck = json.loads(CHECKPOINT_FILE.read_text(encoding="utf-8"))["companies"]
    rows = {r["id"]: r for r in fetch_all("companies", "id,display_name,legal_name,website_url,headquarters_city")}
    queue = [{"id": cid, "display_name": rows[cid]["display_name"], "legal_name": rows[cid]["legal_name"],
              "website_on_record": rows[cid]["website_url"], "website_attempts": v.get("website_attempts"),
              "hint_file": str(HINTS_DIR / f"{cid}.json")}
             for cid, v in ck.items()
             if (v.get("status") == "needs_search" or v.get("enrichment_status") in ("LIMITED", "NO_PUBLIC_INFORMATION"))
             and cid in rows and not (HINTS_DIR / f"{cid}.json").exists()]
    path = ENRICHMENT_DIR / "search_queue.json"
    path.write_text(json.dumps(queue, indent=1), encoding="utf-8")
    print(f"{len(queue)} companies need web search -> {path}")


def cmd_run(a, retry_failed: bool = False) -> None:
    from app.services.company_enrichment.runner import EnrichmentRunner
    cfg = EnrichmentConfig(batch_size=a.batch_size, concurrency=a.concurrency, llm_requests_per_minute=a.rpm,
                           force=a.force, limit=a.limit, dry_run=a.dry_run, search_mode=a.search_mode,
                           only_ids=[x.strip() for x in (a.ids or "").split(",") if x.strip()])
    if a.models:
        cfg.llm_models = [m.strip() for m in a.models.split(",") if m.strip()]
    res = asyncio.run(EnrichmentRunner(cfg, retry_failed=retry_failed).run())
    print(json.dumps(res, indent=2))


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    inv = sub.add_parser("inventory"); inv.add_argument("--label", default="inventory")
    sub.add_parser("status")
    sub.add_parser("validate")
    sub.add_parser("export-search-queue")
    for name in ("run", "retry-failed"):
        r = sub.add_parser(name)
        r.add_argument("--search-mode", choices=["hints", "grounded"], default="hints")
        r.add_argument("--models", default="", help="comma-separated structuring model chain")
        r.add_argument("--batch-size", type=int, default=20)
        r.add_argument("--concurrency", type=int, default=4)
        r.add_argument("--rpm", type=int, default=40)
        r.add_argument("--limit", type=int, default=0)
        r.add_argument("--ids", default="")
        r.add_argument("--force", action="store_true")
        r.add_argument("--dry-run", action="store_true")
    a = p.parse_args()
    if a.cmd == "inventory":
        cmd_inventory(a.label)
    elif a.cmd == "validate":
        cmd_inventory("validation")
    elif a.cmd == "status":
        cmd_status()
    elif a.cmd == "export-search-queue":
        cmd_search_queue()
    elif a.cmd == "run":
        cmd_run(a)
    elif a.cmd == "retry-failed":
        cmd_run(a, retry_failed=True)


if __name__ == "__main__":
    main()
