"""CLI script to audit and verify company logos in bulk across the entire dataset.

Usage:
  python backend/scripts/verify_company_logos.py --all --dry-run
  python backend/scripts/verify_company_logos.py --all --apply --confidence high
  python backend/scripts/verify_company_logos.py --limit 20 --dry-run
  python backend/scripts/verify_company_logos.py --resume
"""

import argparse
import asyncio
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

# Add backend directory to path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.core.config import settings
from app.core.logging import get_logger
from app.services.logo_verifier import logo_verifier

logger = get_logger("scripts.verify_company_logos")
CHECKPOINT_PATH = settings.STORAGE_PROCESSED_DIR / "checkpoint_logo_verification.json"


def load_checkpoint() -> Dict[str, Any]:
    """Load persistent progress checkpoint."""
    if CHECKPOINT_PATH.exists():
        try:
            with open(CHECKPOINT_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            logger.warning("Failed to load checkpoint file %s: %s", CHECKPOINT_PATH, e)
    return {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "last_updated": datetime.now(timezone.utc).isoformat(),
        "processed_ids": {},
        "results": [],
    }


def save_checkpoint(checkpoint: Dict[str, Any]) -> None:
    """Save progress checkpoint to disk."""
    CHECKPOINT_PATH.parent.mkdir(parents=True, exist_ok=True)
    checkpoint["last_updated"] = datetime.now(timezone.utc).isoformat()
    checkpoint["total_processed"] = len(checkpoint.get("processed_ids", {}))
    with open(CHECKPOINT_PATH, "w", encoding="utf-8") as f:
        json.dump(checkpoint, f, indent=2, default=str)


async def main() -> None:
    parser = argparse.ArgumentParser(description="Audit and verify company logos in bulk.")
    parser.add_argument("--all", action="store_true", help="Process all companies from Supabase")
    parser.add_argument("--limit", type=int, default=None, help="Process at most N companies")
    parser.add_argument("--batch-size", type=int, default=10, help="Batch size for processing (default: 10)")
    parser.add_argument("--dry-run", action="store_true", default=True, help="Run without applying changes (default)")
    parser.add_argument("--apply", dest="dry_run", action="store_false", help="Apply verified changes to Supabase")
    parser.add_argument("--confidence", type=str, default="high", choices=["high", "medium"], help="Minimum confidence to apply (default: high)")
    parser.add_argument("--resume", action="store_true", help="Resume from previous checkpoint")
    parser.add_argument("--reset-checkpoint", action="store_true", help="Clear previous checkpoint before running")

    args = parser.parse_args()

    if args.reset_checkpoint and CHECKPOINT_PATH.exists():
        CHECKPOINT_PATH.unlink()
        print("Cleared previous checkpoint.")

    checkpoint = load_checkpoint() if args.resume else {"processed_ids": {}, "results": []}
    processed_ids = checkpoint.get("processed_ids", {})
    all_results: List[Dict[str, Any]] = checkpoint.get("results", [])

    print("\n" + "=" * 70)
    print("NEBULA BULK COMPANY LOGO VERIFICATION ENGINE")
    print(f"Mode:            {'DRY RUN (No database updates)' if args.dry_run else 'APPLY MODE (Updating Supabase)'}")
    print(f"Batch Size:      {args.batch_size}")
    print(f"Min Confidence:  {args.confidence}")
    print(f"Resume:          {args.resume} (Previously processed: {len(processed_ids)})")
    print("=" * 70 + "\n")

    # Fetch companies dynamically from Supabase
    companies = logo_verifier.get_all_companies(limit=args.limit)
    print(f"Total companies fetched from database: {len(companies)}")

    # Filter out already processed companies if resuming
    pending = [c for c in companies if c["id"] not in processed_ids]
    print(f"Pending companies to process: {len(pending)}\n")

    # Process in batches
    batch_size = args.batch_size
    for i in range(0, len(pending), batch_size):
        batch = pending[i : i + batch_size]
        print(f"--- Processing Batch {i // batch_size + 1} ({len(batch)} companies) ---")

        for company in batch:
            cid = company["id"]
            cname = company.get("display_name") or company.get("legal_name")
            print(f"  -> Verifying: {cname} (ID: {cid})...", end="", flush=True)

            try:
                res = await logo_verifier.verify_and_correct_company(
                    company=company,
                    dry_run=args.dry_run,
                )
                print(f" [{res['status']} | {res['confidence']}]")
            except Exception as exc:
                logger.error("Error processing company %s: %s", cname, exc)
                print(f" [FAILED: {exc}]")
                res = {
                    "company_id": cid,
                    "company_name": cname,
                    "status": "FAILED",
                    "previous_logo_path": None,
                    "new_logo_path": None,
                    "previous_source_url": None,
                    "new_source_url": None,
                    "official_website": company.get("website_url"),
                    "candidate_url": None,
                    "confidence": "low",
                    "decision": "REJECTED",
                    "reason": f"Unhandled execution error: {exc}",
                    "image_hash": None,
                    "applied": False,
                }

            processed_ids[cid] = True
            all_results.append(res)
            # Gentle rate limit pacing between companies
            await asyncio.sleep(0.5)

        # Update checkpoint and save progressive reports at end of each batch
        checkpoint["processed_ids"] = processed_ids
        checkpoint["results"] = all_results
        save_checkpoint(checkpoint)
        logo_verifier.save_reports(all_results, dry_run=args.dry_run)
        print(f"Batch {i // batch_size + 1} completed. Reports updated. Total processed: {len(all_results)}\n")

    print("\n" + "=" * 70)
    print("BULK LOGO VERIFICATION COMPLETE")
    print(f"Total Companies Processed: {len(all_results)}")

    status_counts: Dict[str, int] = {}
    for r in all_results:
        st = r.get("status", "UNKNOWN")
        status_counts[st] = status_counts.get(st, 0) + 1

    for st, count in sorted(status_counts.items()):
        print(f"  {st:25s}: {count}")

    print("=" * 70)
    print("Reports available in output/logo_verification/\n")


if __name__ == "__main__":
    asyncio.run(main())
