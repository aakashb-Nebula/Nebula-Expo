"""
End-to-End Validation Script for CRI Pumps & Thriveni.
Runs the complete Phase 3 Intelligence Pipeline and saves results.
"""
import asyncio
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath("backend"))

from app.core.logging import get_logger
from app.schemas.intelligence import IntelligenceAnalysisRequest
from app.services.intelligence_orchestrator import intelligence_orchestrator
from app.services.nebula_knowledge_service import nebula_knowledge_service

logger = get_logger("validation.cri_thriveni")

async def run_company_validation(company_name: str, domain_id: str, output_file: str):
    print("=" * 80)
    print(f"RUNNING VALIDATION FOR: {company_name} (Domain interest: {domain_id})")
    print("=" * 80)

    # 1. Prepare request
    req = IntelligenceAnalysisRequest(
        company_name=company_name,
        selected_domain=domain_id,
        visitor_context=f"Validating {company_name} operational opportunities and Nebula solution fit."
    )

    # 2. Run analysis
    start_time = time.time()
    response = await intelligence_orchestrator.run_analysis(req)
    elapsed = round(time.time() - start_time, 2)

    print(f"Analysis status: {response.status} (Elapsed: {elapsed}s)")
    print(f"Execution ID: {response.execution_id}")

    # 3. Save result to target file
    out_dir = os.path.join("backend", "storage", "processed", "intelligence_results")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, output_file)

    dump_data = response.model_dump()
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(dump_data, f, indent=2, default=str)
    print(f"Saved validation output to {out_path}")

    # 4. Summary metrics
    comp = response.company or {}
    print(f"Company ID: {comp.get('company_id')}")
    print(f"Display Name: {comp.get('name')}")
    print(f"Legal Name: {comp.get('legal_name')}")
    print(f"Website: {comp.get('website')}")
    print(f"Verification Status: {comp.get('verification_status')}")
    print(f"Products count: {len(comp.get('products', []))}")
    print(f"Operations count: {len(comp.get('operations', []))}")
    print(f"Technologies count: {len(comp.get('technologies', []))}")
    print(f"Logos count: {len(comp.get('logos', []))}")
    print(f"Opportunities count: {len(response.opportunities)}")
    print(f"Solution matches count: {len(response.solution_matches)}")
    print(f"Unmatched count: {len(response.unmatched_opportunities)}")
    print(f"Unknown info count: {len(response.unknown_information)}")

    print("\n--- Opportunities Generated ---")
    for opp in response.opportunities:
        print(f"[{opp.opportunity_id}] ({opp.classification.value}) {opp.title}")
        print(f"   Activity: {opp.related_company_activity}")
        print(f"   Supporting evidence: {opp.supporting_evidence}")
        print(f"   Why relevant: {opp.relevance_explanation[:100]}...")
        print(f"   Proposed approach: {opp.proposed_approach[:100]}...")
        print(f"   Visitor questions: {opp.visitor_confirmation_required}")

    print("\n--- Solution Matches ---")
    for m in response.solution_matches:
        print(f"Match for [{m.opportunity_id}]: {m.nebula_solution}")
        print(f"   Services: {m.nebula_services}")
        print(f"   Capabilities: {m.capabilities}")
        print(f"   Roadmap Phases: {[p.name for p in m.transformation_phases]}")
        print(f"   Confidence: {m.match_confidence} | Match status: {m.match_status.value}")

    if response.unmatched_opportunities:
        print("\n--- Unmatched Opportunities ---")
        for u in response.unmatched_opportunities:
            print(f"[{u.opportunity_id}] {u.opportunity_title}: {u.reason}")

    return response

async def main():
    # Make sure authoritative knowledge is loaded
    nebula_knowledge_service.ensure_loaded()

    # Company 1: CRI Pumps
    cri_res = await run_company_validation(
        company_name="CRI Pumps",
        domain_id="manufacturing",
        output_file="cri_pumps_validation.json"
    )

    print("\n\n")

    # Company 2: Thriveni
    thriveni_res = await run_company_validation(
        company_name="Thriveni",
        domain_id="manufacturing",
        output_file="thriveni_validation.json"
    )

    print("\n" + "=" * 80)
    print("COMPLETED VALIDATION FOR BOTH COMPANIES")
    print("=" * 80)

if __name__ == "__main__":
    asyncio.run(main())
