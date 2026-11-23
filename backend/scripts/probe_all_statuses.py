"""Probe verification and status constraints on all tables."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.database.supabase import supabase_manager
client = supabase_manager.get_client()

status_candidates = ["unverified", "verified", "rejected", "needs_review", "CONFIRMED", "confirmed", "in_progress", "completed", "processed", "pending", "failed"]

# 1. source_documents
print("=== source_documents ===")
print("  domain: 'nebula', 'company'")
print("  extraction_status: 'pending', 'processed', 'failed'")
print("  verification_status: 'unverified', 'verified', 'rejected'")

# 2. transformation_phases
print("\n=== transformation_phases ===")
for st in status_candidates:
    try:
        r = client.table("transformation_phases").insert({
            "phase_number": 99,
            "name": "Test Phase",
            "verification_status": st
        }).execute()
        print(f"  verification_status '{st}': ALLOWED")
        client.table("transformation_phases").delete().eq("id", r.data[0]["id"]).execute()
    except Exception as e:
        pass

# 3. nebula_capabilities
print("\n=== nebula_capabilities ===")
for st in status_candidates:
    try:
        r = client.table("nebula_capabilities").insert({
            "name": f"Test Cap {st}",
            "verification_status": st
        }).execute()
        print(f"  verification_status '{st}': ALLOWED")
        client.table("nebula_capabilities").delete().eq("id", r.data[0]["id"]).execute()
    except Exception as e:
        pass

# 4. nebula_services
print("\n=== nebula_services ===")
for st in status_candidates:
    try:
        r = client.table("nebula_services").insert({
            "name": f"Test Srv {st}",
            "verification_status": st,
            "is_active": True
        }).execute()
        print(f"  verification_status '{st}': ALLOWED")
        client.table("nebula_services").delete().eq("id", r.data[0]["id"]).execute()
    except Exception as e:
        pass

# 5. events
print("\n=== events ===")
for st in status_candidates:
    try:
        r = client.table("events").insert({
            "event_name": f"Test Ev {st}",
            "verification_status": st
        }).execute()
        print(f"  verification_status '{st}': ALLOWED")
        client.table("events").delete().eq("id", r.data[0]["id"]).execute()
    except Exception as e:
        pass
