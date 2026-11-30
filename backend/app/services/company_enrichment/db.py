"""Bulk read helpers over the existing Supabase schema."""
from collections import defaultdict
from typing import Any, Dict, List

from app.database.supabase import supabase_manager

from .config import CHUNK_KINDS

CHILD_TABLES = [
    "company_aliases", "company_industries", "company_locations", "company_logos",
    "company_operations", "company_products", "company_technologies",
]


def client():
    return supabase_manager.get_client()


def fetch_all(table: str, columns: str = "*", page: int = 1000, **eq) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    offset = 0
    while True:
        q = client().table(table).select(columns)
        for k, v in eq.items():
            q = q.eq(k, v)
        data = q.order("id").range(offset, offset + page - 1).execute().data or []
        rows.extend(data)
        if len(data) < page:
            return rows
        offset += page


def load_snapshot() -> Dict[str, Any]:
    """Load every company with all related rows, grouped by company_id."""
    companies = fetch_all("companies")
    grouped: Dict[str, Dict[str, List[Dict[str, Any]]]] = defaultdict(lambda: defaultdict(list))
    for t in CHILD_TABLES:
        for r in fetch_all(t):
            grouped[r["company_id"]][t].append(r)
    for r in fetch_all(
        "source_documents",
        "id,company_id,source_url,source_type,verification_status,fetched_at,title,crawl_run_id",
        domain="company",
    ):
        if r.get("company_id"):
            grouped[r["company_id"]]["source_documents"].append(r)
    for r in fetch_all("knowledge_chunks", "id,company_id,chunk_index,metadata,created_at", domain="company"):
        if r.get("company_id") and r.get("chunk_index") in CHUNK_KINDS:
            grouped[r["company_id"]]["chunks"].append(r)
    industries = {r["id"]: r for r in fetch_all("industries")}
    return {"companies": companies, "related": grouped, "industries": industries}


def load_catalogue() -> Dict[str, Any]:
    """The NEBULA knowledge base that mappings must be grounded in."""
    c = client()
    services = c.table("nebula_services").select("id,name,description,service_category").eq("is_active", True).execute().data
    caps = c.table("nebula_capabilities").select("id,name,description,capability_category").execute().data
    phases = c.table("transformation_phases").select("phase_number,name,description,activities").order("phase_number").execute().data
    svc_caps = c.table("nebula_service_capabilities").select("*").execute().data
    industries = c.table("industries").select("id,slug,name").execute().data
    return {
        "services": services,
        "capabilities": caps,
        "phases": phases,
        "service_capabilities": svc_caps,
        "industries": industries,
    }
