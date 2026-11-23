"""CLI runner for Nebula Intelligence Evolution pipelines."""
import argparse
import asyncio
import json
import sys
from pathlib import Path

# Add backend directory to sys.path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.services.orchestrator import pipeline_orchestrator


def print_header(title: str):
    print("\n" + "=" * 65)
    print(f" {title}")
    print("=" * 65)


async def main():
    parser = argparse.ArgumentParser(description="Run Nebula Intelligence Evolution Pipelines")
    parser.add_argument("--pipeline-a", action="store_true", help="Run Pipeline A: Nebula Knowledge Extraction")
    parser.add_argument("--pipeline-b", action="store_true", help="Run Pipeline B: Company Intelligence Research")
    parser.add_argument("--status", action="store_true", help="Display overall system and ingestion status")
    parser.add_argument("--verify", action="store_true", help="Run retrieval verification")
    parser.add_argument("--batch-size", type=int, default=None, help="Batch size for company research")
    parser.add_argument("--max-companies", type=int, default=None, help="Maximum companies to process")

    args = parser.parse_args()

    if not any([args.pipeline_a, args.pipeline_b, args.status, args.verify]):
        parser.print_help()
        return

    # Pipeline A
    if args.pipeline_a:
        print_header("RUNNING PIPELINE A: NEBULA KNOWLEDGE EXTRACTION")
        res_a = pipeline_orchestrator.run_nebula_pipeline()
        print(json.dumps(res_a, indent=2, default=str))

    # Pipeline B
    if args.pipeline_b:
        print_header("RUNNING PIPELINE B: COMPANY INTELLIGENCE RESEARCH")
        print(f"Batch Size: {args.batch_size} | Max Companies: {args.max_companies}")
        res_b = await pipeline_orchestrator.run_company_research(
            batch_size=args.batch_size,
            max_companies=args.max_companies,
        )
        print("\nPipeline B Execution Summary:")
        print(json.dumps(res_b, indent=2, default=str))

    # Retrieval Verification
    if args.verify:
        print_header("RUNNING DATABASE RETRIEVAL VERIFICATION")
        v_res = pipeline_orchestrator.verify_retrieval()
        print(json.dumps(v_res, indent=2, default=str))

    # Status
    if args.status:
        print_header("OVERALL PIPELINE & SUPABASE INGESTION STATUS")
        status = pipeline_orchestrator.get_overall_status()
        print(json.dumps(status, indent=2, default=str))


if __name__ == "__main__":
    asyncio.run(main())
