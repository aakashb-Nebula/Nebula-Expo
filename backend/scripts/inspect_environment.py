"""Comprehensive verification and inspection script for Nebula Intelligence Evolution."""
import json
import sys
from pathlib import Path

# Add backend directory to sys.path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.core.config import settings
from app.services.gemini_service import gemini_service
from app.database.supabase import supabase_manager
from app.utils.storage_check import check_source_documents


def main():
    print("=" * 60)
    print("NEBULA INTELLIGENCE EVOLUTION - PHASE 1 ENVIRONMENT VERIFICATION")
    print("=" * 60)
    print(f"Environment: {settings.ENVIRONMENT}")
    print(f"Gemini Configured: {settings.is_gemini_configured} (Key: {settings.get_masked_gemini_key()})")
    print(f"Supabase Configured: {settings.is_supabase_configured} (URL: {settings.SUPABASE_URL})")
    print("-" * 60)

    # 1. Source Documents
    print("\n[1/4] Verifying Source Documents...")
    docs_result = check_source_documents()
    print(f"  - Nebula HTML: {'OK' if docs_result['nebula_html']['readable'] else 'FAILED'}")
    print(f"    Size: {docs_result['nebula_html']['size_bytes']} bytes")
    print(f"  - Company Master List: {'OK' if docs_result['company_master_list']['readable'] else 'FAILED'}")
    print(f"    Rows: {docs_result['company_master_list']['row_count']} companies")

    # 2. Gemini API Connection
    print("\n[2/4] Verifying Gemini API Connection...")
    gemini_result = gemini_service.test_connection()
    print(f"  - Status: {'CONNECTED' if gemini_result.get('connected') else 'FAILED'}")
    print(f"  - Message: {gemini_result.get('message')}")
    if gemini_result.get("response"):
        print(f"  - Response: {gemini_result.get('response')}")

    # 3. Supabase Connection & Storage
    print("\n[3/4] Verifying Supabase Connectivity & Storage...")
    supabase_test = supabase_manager.test_connection()
    print(f"  - Status: {'CONNECTED' if supabase_test.get('connected') else 'FAILED'}")
    print(f"  - Message: {supabase_test.get('message')}")
    buckets_result = supabase_manager.inspect_storage_buckets()
    print(f"  - Storage Buckets Detected: {buckets_result.get('total_buckets', 0)}")
    for b in buckets_result.get("buckets", []):
        print(f"    * {b.get('name')} (Public: {b.get('public')})")

    # 4. Supabase Schema Inspection (Read-Only)
    print("\n[4/4] Performing Read-Only Supabase Schema Inspection...")
    tables_result = supabase_manager.inspect_tables()
    print(f"  - Total Tables Checked: {tables_result.get('total_checked', 0)}")
    print(f"  - Accessible Tables: {tables_result.get('accessible_tables', 0)}")
    print(f"  - Missing/Inaccessible: {tables_result.get('missing_or_error_tables', 0)}")
    print("\n  Table Details:")
    for tbl, info in tables_result.get("tables", {}).items():
        status = info.get("status")
        count = info.get("record_count", 0)
        cols = len(info.get("columns_detected") or [])
        err = f" - Error: {info.get('error')}" if info.get("error") else ""
        print(f"    - {tbl:<30}: {status} | Records: {count} | Columns: {cols}{err}")

    # 5. Nebula Records Check
    print("\n[5/5] Checking Existing Records Relevant to Nebula...")
    nebula_records = supabase_manager.inspect_nebula_records()
    for tbl, data in nebula_records.get("nebula_records", {}).items():
        print(f"    - {tbl:<30}: {data.get('count', 0)} existing records")

    # Save full report to file
    full_report = {
        "source_documents": docs_result,
        "gemini": gemini_result,
        "supabase_connection": supabase_test,
        "storage_buckets": buckets_result,
        "schema_tables": tables_result,
        "nebula_records": nebula_records,
    }
    report_file = backend_dir / "storage" / "processed" / "phase1_inspection_report.json"
    with open(report_file, "w", encoding="utf-8") as f:
        json.dump(full_report, f, indent=2, default=str)
    print(f"\nSaved full inspection report to {report_file}")


if __name__ == "__main__":
    main()
