"""CLI script to verify and correct a single company's logo.

Usage:
  python backend/scripts/verify_company_logo.py --company "CRI Pumps" --dry-run
  python backend/scripts/verify_company_logo.py --company "CRI Pumps" --apply
  python backend/scripts/verify_company_logo.py --company-id <uuid> --dry-run
"""

import argparse
import asyncio
import json
import sys
from pathlib import Path

# Add backend directory to path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.core.logging import get_logger
from app.services.logo_verifier import logo_verifier

logger = get_logger("scripts.verify_company_logo")


async def main() -> None:
    parser = argparse.ArgumentParser(description="Verify and correct a single company logo.")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--company", type=str, help="Company display name or legal name")
    group.add_argument("--company-id", type=str, help="Company UUID")

    parser.add_argument("--dry-run", action="store_true", default=True, help="Run without applying changes (default)")
    parser.add_argument("--apply", dest="dry_run", action="store_false", help="Apply verified changes to Supabase")
    parser.add_argument("--reference", type=str, default=None, help="Optional specific visual reference description")

    args = parser.parse_args()

    # Find company
    if args.company_id:
        company = logo_verifier.get_company_by_id(args.company_id)
    else:
        company = logo_verifier.get_company_by_name(args.company)

    if not company:
        print(f"\n[ERROR] Company not found in Supabase: {args.company or args.company_id}")
        sys.exit(1)

    print("\n" + "=" * 70)
    print(f"VERIFYING COMPANY: {company.get('display_name')} (ID: {company.get('id')})")
    print(f"Mode: {'DRY RUN (No database updates)' if args.dry_run else 'APPLY (Updating Supabase)'}")
    if args.reference:
        print(f"Visual Reference: {args.reference}")
    print("=" * 70 + "\n")

    result = await logo_verifier.verify_and_correct_company(
        company=company,
        dry_run=args.dry_run,
        reference_notes=args.reference,
    )

    print("\n" + "-" * 70)
    print("VERIFICATION RESULT")
    print("-" * 70)
    print(f"Status:            {result['status']}")
    print(f"Decision:          {result['decision']}")
    print(f"Confidence:        {result['confidence']}")
    print(f"Official Website:  {result.get('official_website')}")
    print(f"Previous Logo:     {result.get('previous_logo_path')}")
    print(f"New Logo:          {result.get('new_logo_path')}")
    print(f"New Source URL:    {result.get('new_source_url')}")
    print(f"Image Hash:        {result.get('image_hash')}")
    print(f"Changes Applied:   {result['applied']}")
    print(f"Reason:            {result['reason']}")
    print("-" * 70 + "\n")

    # Save single-item report
    logo_verifier.save_reports([result], dry_run=args.dry_run)
    print("Audit reports saved to output/logo_verification/\n")


if __name__ == "__main__":
    asyncio.run(main())
