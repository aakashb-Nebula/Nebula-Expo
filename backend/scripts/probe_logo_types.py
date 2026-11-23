"""Probe company_logos.logo_type check constraint."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.database.supabase import supabase_manager
client = supabase_manager.get_client()

# Create dummy company
c_res = client.table("companies").insert({"display_name": "Logo Test Co", "verification_status": "unverified"}).execute()
cid = c_res.data[0]["id"]

candidates = [
    "primary", "secondary", "icon", "favicon", "symbol", "mark", "wordmark", "logo", 
    "official", "brand", "header", "square", "horizontal", "vector", "raster", "main", "default"
]

allowed = []
for lt in candidates:
    try:
        r = client.table("company_logos").insert({
            "company_id": cid,
            "logo_type": lt,
            "storage_path": f"test/{lt}.png",
            "is_primary": True,
            "verification_status": "verified"
        }).execute()
        allowed.append(lt)
        client.table("company_logos").delete().eq("id", r.data[0]["id"]).execute()
    except Exception as e:
        pass

client.table("companies").delete().eq("id", cid).execute()
print(f"Allowed logo_types: {allowed}")
