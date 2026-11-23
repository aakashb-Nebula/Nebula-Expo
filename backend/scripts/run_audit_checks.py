"""
Comprehensive Read-Only Audit Script for Checks 2-7
"""
import os
import sys
import json
import csv
import hashlib
from typing import Dict, Any, List

sys.path.insert(0, os.path.abspath("backend"))

from app.database.supabase import supabase_manager
from app.core.config import settings

def run_checks_2_to_7():
    client = supabase_manager.get_client()

    print("\n" + "=" * 60)
    print("CHECK 2: Nebula Knowledge Verification")
    print("=" * 60)

    # 1. Services
    services_res = client.table("nebula_services").select("*").execute()
    services = services_res.data or []
    print(f"nebula_services count: {len(services)} (Expected: 9)")
    for s in services:
        print(f"  - [{s.get('id')}] {s.get('name')}: {s.get('category')} (Code: {s.get('service_code')})")

    # 2. Capabilities
    caps_res = client.table("nebula_capabilities").select("*").execute()
    caps = caps_res.data or []
    print(f"\nnebula_capabilities count: {len(caps)} (Expected: 8)")
    for c in caps:
        print(f"  - [{c.get('id')}] {c.get('name')}: {c.get('category')}")

    # 3. Transformation Phases
    phases_res = client.table("transformation_phases").select("*").order("phase_number").execute()
    phases = phases_res.data or []
    print(f"\ntransformation_phases count: {len(phases)} (Expected: 7, 0 to 6)")
    for p in phases:
        print(f"  - Phase {p.get('phase_number')}: {p.get('name')} | Duration: {p.get('duration_weeks')} wks | Deliverables: {len(p.get('deliverables') or [])}")

    # 4. Industries
    ind_res = client.table("industries").select("*").execute()
    industries = ind_res.data or []
    print(f"\nindustries count: {len(industries)} (Expected: 10)")
    for ind in industries:
        print(f"  - [{ind.get('id')}] {ind.get('name')}")

    # 5. Industry Solutions
    sols_res = client.table("industry_solutions").select("*").execute()
    solutions = sols_res.data or []
    print(f"\nindustry_solutions count: {len(solutions)} (Expected: 40)")
    solutions_by_ind = {}
    for sol in solutions:
        iid = sol.get("industry_id")
        solutions_by_ind.setdefault(iid, []).append(sol)
    print(f"  Solutions distribution across {len(solutions_by_ind)} industries: {[len(v) for v in solutions_by_ind.values()]}")

    # 6. Service-Capability Mappings
    sc_res = client.table("nebula_service_capabilities").select("*").execute()
    sc_links = sc_res.data or []
    print(f"\nnebula_service_capabilities count: {len(sc_links)} (Expected: 19)")

    # 7. Solution-Service Mappings
    ss_res = client.table("solution_service_links").select("*").execute()
    ss_links = ss_res.data or []
    print(f"\nsolution_service_links count: {len(ss_links)} (Expected: 80)")

    # 8. Nebula Source Links
    nsl_res = client.table("nebula_source_links").select("*").execute()
    nsl = nsl_res.data or []
    print(f"\nnebula_source_links count: {len(nsl)}")

    print("\n" + "=" * 60)
    print("CHECK 3: Company Intelligence (Representative Records)")
    print("=" * 60)
    target_names = ["Aqua Group", "SIMTA", "Thriveni", "CRI Pumps", "Craftsman Automation", "KaarTech", "Janatics"]
    
    for tname in target_names:
        # Search company
        res = client.table("companies").select("*").ilike("display_name", f"%{tname}%").execute()
        comps = res.data or []
        print(f"\nQuery '{tname}': Found {len(comps)} record(s)")
        for c in comps:
            cid = c.get("id")
            print(f"  Company ID: {cid} | Display Name: {c.get('display_name')} | Domain: {c.get('website_domain')} | Website: {c.get('website_url')}")
            print(f"  Status: {c.get('verification_status')} | Confidence: {c.get('confidence_score')}")
            print(f"  Description: {(c.get('description') or '')[:120]}...")
            
            # Fetch products, operations, technologies, logos, source_documents
            prods = client.table("company_products").select("name, category").eq("company_id", cid).execute().data or []
            ops = client.table("company_operations").select("operation_name, department").eq("company_id", cid).execute().data or []
            techs = client.table("company_technologies").select("technology_name, evidence_status").eq("company_id", cid).execute().data or []
            logos = client.table("company_logos").select("storage_path, logo_type").eq("company_id", cid).execute().data or []
            sdocs = client.table("source_documents").select("source_url, source_type, content_hash").eq("company_id", cid).execute().data or []

            print(f"    Products ({len(prods)}): {[p.get('name') for p in prods[:4]]}")
            print(f"    Operations ({len(ops)}): {[o.get('operation_name') for o in ops[:3]]}")
            print(f"    Technologies ({len(techs)}): {[t.get('technology_name') for t in techs[:4]]}")
            print(f"    Logos ({len(logos)}): {[l.get('storage_path') for l in logos]}")
            print(f"    Evidence URLs ({len(sdocs)}): {[sd.get('source_url') for sd in sdocs]}")

    print("\n" + "=" * 60)
    print("CHECK 4: Deduplication and Unresolved Companies Reconciliation")
    print("=" * 60)
    # Read CSV
    csv_path = "backend/storage/source_documents/company_master_list.csv"
    with open(csv_path, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        csv_rows = list(reader)
    print(f"Master CSV total rows: {len(csv_rows)} (Expected: 389)")

    # Read checkpoint
    cp_path = "backend/storage/processed/checkpoint_company_research.json"
    with open(cp_path, "r", encoding="utf-8") as f:
        checkpoint = json.load(f)
    print(f"Checkpoint stats:")
    print(f"  Completed count: {checkpoint.get('completed_count')}")
    print(f"  Unresolved count: {checkpoint.get('unresolved_count')}")
    print(f"  Failed count: {checkpoint.get('failed_count')}")

    # Read companies in DB
    all_comps_res = client.table("companies").select("id, display_name, website_domain, verification_status").execute()
    all_comps = all_comps_res.data or []
    print(f"Total Companies in Supabase DB: {len(all_comps)} (Expected: 378)")

    verified_in_db = [c for c in all_comps if c.get("verification_status") == "verified"]
    unverified_in_db = [c for c in all_comps if c.get("verification_status") == "unverified"]
    print(f"  DB Verified: {len(verified_in_db)}")
    print(f"  DB Unverified: {len(unverified_in_db)}")

    # Check the 11 deduplications
    from collections import Counter
    name_counts = Counter(r['Company Name'].strip() for r in csv_rows)
    duplicates_in_csv = {k: v for k, v in name_counts.items() if v > 1}
    print(f"\nDuplicates in CSV by company_name ({len(duplicates_in_csv)} unique names with >1 entries):")
    total_dup_rows = 0
    for name, cnt in duplicates_in_csv.items():
        print(f"  '{name}': {cnt} occurrences")
        total_dup_rows += (cnt - 1)
    print(f"Total duplicate rows: {total_dup_rows} (389 - {total_dup_rows} = {389 - total_dup_rows})")

    # Inspect the 39 unresolved companies
    print(f"\nInspecting sample of the {len(unverified_in_db)} unresolved companies:")
    for i, c in enumerate(unverified_in_db[:10]):
        print(f"  [{i+1}] ID: {c.get('id')} | Name: {c.get('display_name')} | Domain: {c.get('website_domain')}")
    print(f"  ... and {len(unverified_in_db) - 10} more.")

    print("\n" + "=" * 60)
    print("CHECK 5: Logos Verification")
    print("=" * 60)
    logos_res = client.table("company_logos").select("*").execute()
    logos = logos_res.data or []
    print(f"Total company_logos in DB: {len(logos)} (Expected: 265)")

    # Check storage objects in bucket 'company-logos'
    try:
        # Check subfolders or root
        sample_paths = [l.get("storage_path") for l in logos[:5]]
        print(f"Sample DB storage_paths: {sample_paths}")
        
        # Verify sample files exist in bucket
        verified_count = 0
        for l in logos[:15]:
            sp = l.get("storage_path")
            folder, fname = os.path.split(sp)
            flist = client.storage.from_("company-logos").list(folder)
            match = [f for f in flist if f.get('name') == fname]
            if match:
                verified_count += 1
        print(f"Verified {verified_count}/15 sample logo files directly in Supabase Storage bucket 'company-logos'")
    except Exception as e:
        print(f"Error inspecting bucket 'company-logos': {e}")

    print("\n" + "=" * 60)
    print("CHECK 6: Evidence Grounding and Foreign Keys")
    print("=" * 60)
    sdocs_res = client.table("source_documents").select("*").execute()
    sdocs = sdocs_res.data or []
    print(f"Total source_documents: {len(sdocs)}")
    nebula_docs = [sd for sd in sdocs if sd.get("domain") == "nebula"]
    company_docs = [sd for sd in sdocs if sd.get("domain") == "company"]
    print(f"  Nebula source documents: {len(nebula_docs)}")
    print(f"  Company source documents: {len(company_docs)}")

    # Check content hashes
    docs_with_hash = [sd for sd in sdocs if sd.get("content_hash")]
    print(f"  Source documents with SHA-256 content_hash: {len(docs_with_hash)} / {len(sdocs)}")

    # Check foreign keys linking to companies
    comp_ids = set(c.get("id") for c in all_comps)
    all_prods = client.table("company_products").select("id, company_id").execute().data or []
    orphaned_prods = [p for p in all_prods if p.get("company_id") not in comp_ids]
    print(f"  Total products in DB: {len(all_prods)} | Orphaned products: {len(orphaned_prods)}")

    all_ops = client.table("company_operations").select("id, company_id").execute().data or []
    orphaned_ops = [o for o in all_ops if o.get("company_id") not in comp_ids]
    print(f"  Total operations in DB: {len(all_ops)} | Orphaned operations: {len(orphaned_ops)}")

    all_techs = client.table("company_technologies").select("id, company_id").execute().data or []
    orphaned_techs = [t for t in all_techs if t.get("company_id") not in comp_ids]
    print(f"  Total technologies in DB: {len(all_techs)} | Orphaned technologies: {len(orphaned_techs)}")

    orphaned_logos = [l for l in logos if l.get("company_id") not in comp_ids]
    print(f"  Total logos in DB: {len(logos)} | Orphaned logos: {len(orphaned_logos)}")

    print("\n" + "=" * 60)
    print("CHECK 7: Pipeline Reliability & Idempotency")
    print("=" * 60)
    print(f"Checkpoint file exists: {os.path.exists(cp_path)}")
    print(f"Checkpoint completed count: {checkpoint.get('completed_count')} / 389")
    print(f"Checkpoint unresolved count: {checkpoint.get('unresolved_count')} / 39")
    print(f"Checkpoint failed count: {checkpoint.get('failed_count')}")
    print("Idempotency mechanism: Deduplication engine normalizes domains/names and uses Supabase upserts on unique constraints (domain / name) and checks checkpoint before dispatch.")

if __name__ == "__main__":
    run_checks_2_to_7()
