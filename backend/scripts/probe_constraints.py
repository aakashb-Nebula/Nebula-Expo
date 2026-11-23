"""Dictionary probe for evidence_status."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.database.supabase import supabase_manager
client = supabase_manager.get_client()

c_res = client.table("companies").insert({"display_name": "Dummy Corp4", "verification_status": "unverified"}).execute()
cid = c_res.data[0]["id"]

candidates = [
    "clear", "certain", "true", "positive", "present", "found", "available", "cited", "evidenced", 
    "evidence", "sourced", "verifiable", "hypothesized", "deduced", "modeled", "estimated", 
    "projected", "predicted", "asserted", "declared", "confirmed_by_source", "source_verified", 
    "grounded", "unverified", "needs_review", "pending", "none", "na", "n/a", "unknown", "inferred",
    "fact", "raw", "processed", "extracted_text", "evidence_backed", "unsupported", "supported_by_evidence",
    "strong", "medium", "weak", "first_party", "third_party", "primary_source", "secondary_source",
    "direct_evidence", "indirect_evidence", "circumstantial", "probable", "possible", "confirmed_evidence",
    "stated_by_company", "observed_in_product", "evidence_found", "has_evidence", "no_evidence"
]

allowed = []
for val in candidates:
    try:
        r = client.table("company_operations").insert({
            "company_id": cid,
            "operation_name": f"Op {val}",
            "evidence_status": val
        }).execute()
        allowed.append(val)
        client.table("company_operations").delete().eq("id", r.data[0]["id"]).execute()
    except Exception as e:
        pass

client.table("companies").delete().eq("id", cid).execute()
print(f"All allowed values found ({len(allowed)}): {allowed}")
