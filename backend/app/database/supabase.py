"""Supabase client management and schema inspection service."""
from typing import Any, Dict, List, Optional
from supabase import create_client, Client
from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("database.supabase")

# Reference tables provided in Phase 1 specifications
KNOWN_TABLES = [
    "companies",
    "company_aliases",
    "company_industries",
    "company_locations",
    "company_logos",
    "company_operations",
    "company_products",
    "company_technologies",
    "crawl_runs",
    "events",
    "industries",
    "industry_solutions",
    "knowledge_chunks",
    "nebula_capabilities",
    "nebula_profile",
    "nebula_service_capabilities",
    "nebula_service_industries",
    "nebula_services",
    "nebula_source_links",
    "projects",
    "solution_service_links",
    "source_documents",
    "transformation_phases",
]

KNOWN_BUCKETS = [
    "company-logos",
    "knowledge-documents",
]


class SupabaseManager:
    """Manages the Supabase connection and read-only schema/storage inspection."""

    def __init__(self) -> None:
        self._client: Optional[Client] = None

    def get_client(self) -> Client:
        """Get or initialize the Supabase client."""
        if self._client is not None:
            return self._client

        if not settings.is_supabase_configured:
            raise ValueError(
                "Supabase is not configured. Please supply SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
            )

        logger.info(
            "Connecting to Supabase at %s with Service Role Key (%s)",
            settings.SUPABASE_URL,
            settings.get_masked_supabase_key(),
        )
        try:
            self._client = create_client(
                supabase_url=settings.SUPABASE_URL,
                supabase_key=settings.SUPABASE_SERVICE_ROLE_KEY,
            )
            return self._client
        except Exception as exc:
            logger.error("Failed to initialize Supabase client: %s", exc)
            raise ConnectionError(f"Failed to initialize Supabase client: {exc}") from exc

    def test_connection(self) -> Dict[str, Any]:
        """Test Supabase connectivity and basic read access."""
        if not settings.is_supabase_configured:
            return {
                "connected": False,
                "message": "Supabase credentials are not configured in backend/.env.",
                "url": settings.SUPABASE_URL or None,
            }

        try:
            client = self.get_client()
            # Perform a lightweight read-only query against a known table or storage
            # Testing bucket listing first as a reliable sanity check
            buckets_response = client.storage.list_buckets()
            bucket_names = [b.name for b in buckets_response] if buckets_response else []

            return {
                "connected": True,
                "message": "Successfully connected to Supabase project.",
                "url": settings.SUPABASE_URL,
                "buckets_detected": bucket_names,
            }
        except Exception as exc:
            logger.error("Supabase connection check failed: %s", exc)
            return {
                "connected": False,
                "message": f"Connection check failed: {str(exc)}",
                "url": settings.SUPABASE_URL,
            }

    def inspect_tables(self) -> Dict[str, Any]:
        """Perform a safe, read-only inspection of known and existing database tables."""
        if not settings.is_supabase_configured:
            return {
                "inspected": False,
                "error": "Supabase credentials are not configured.",
                "tables": {},
            }

        client = self.get_client()
        inspection_results: Dict[str, Dict[str, Any]] = {}
        reachable_count = 0
        missing_count = 0

        # Fetch OpenAPI definitions to discover exact schema columns even when tables are empty
        openapi_defs: Dict[str, Any] = {}
        try:
            import httpx
            api_url = f"{settings.SUPABASE_URL}/rest/v1/"
            headers = {
                "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
                "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
            }
            resp = httpx.get(api_url, headers=headers, timeout=10.0)
            if resp.status_code == 200:
                openapi_defs = resp.json().get("definitions", {})
        except Exception as exc:
            logger.warning("Could not fetch OpenAPI definitions: %s", exc)

        for table_name in KNOWN_TABLES:
            try:
                # Query 1 record to check table existence and count
                res = client.table(table_name).select("*", count="exact").limit(1).execute()
                sample_record = res.data[0] if (res.data and len(res.data) > 0) else None
                sample_columns = list(sample_record.keys()) if sample_record else []
                total_count = res.count if res.count is not None else len(res.data or [])

                # Fallback to OpenAPI columns if table has 0 rows
                if not sample_columns and table_name in openapi_defs:
                    sample_columns = list(openapi_defs[table_name].get("properties", {}).keys())

                inspection_results[table_name] = {
                    "exists": True,
                    "record_count": total_count,
                    "columns_detected": sample_columns,
                    "status": "Accessible",
                }
                reachable_count += 1
            except Exception as exc:
                err_msg = str(exc)
                inspection_results[table_name] = {
                    "exists": False,
                    "error": err_msg,
                    "status": "Inaccessible or Not Found",
                }
                missing_count += 1

        return {
            "inspected": True,
            "total_checked": len(KNOWN_TABLES),
            "accessible_tables": reachable_count,
            "missing_or_error_tables": missing_count,
            "tables": inspection_results,
        }

    def inspect_storage_buckets(self) -> Dict[str, Any]:
        """Perform a safe, read-only inspection of Supabase storage buckets."""
        if not settings.is_supabase_configured:
            return {
                "inspected": False,
                "error": "Supabase credentials are not configured.",
                "buckets": [],
            }

        client = self.get_client()
        try:
            buckets = client.storage.list_buckets()
            bucket_list = []
            for b in buckets:
                bucket_list.append({
                    "id": getattr(b, "id", None),
                    "name": getattr(b, "name", None),
                    "public": getattr(b, "public", False),
                    "created_at": str(getattr(b, "created_at", "")),
                })
            
            existing_names = {b["name"] for b in bucket_list if b.get("name")}
            known_bucket_status = {
                name: (name in existing_names) for name in KNOWN_BUCKETS
            }

            return {
                "inspected": True,
                "total_buckets": len(bucket_list),
                "buckets": bucket_list,
                "known_buckets_verification": known_bucket_status,
            }
        except Exception as exc:
            logger.error("Failed to list storage buckets: %s", exc)
            return {
                "inspected": False,
                "error": str(exc),
                "buckets": [],
            }

    def inspect_nebula_records(self) -> Dict[str, Any]:
        """Inspect existing Nebula-specific profile and intelligence records."""
        if not settings.is_supabase_configured:
            return {"inspected": False, "error": "Supabase not configured."}

        client = self.get_client()
        nebula_data: Dict[str, Any] = {}
        nebula_tables = [
            "nebula_profile",
            "nebula_services",
            "nebula_capabilities",
            "nebula_service_capabilities",
            "nebula_service_industries",
            "nebula_source_links",
            "companies",
            "industries",
            "source_documents",
            "knowledge_chunks",
        ]

        for table in nebula_tables:
            try:
                res = client.table(table).select("*", count="exact").limit(5).execute()
                nebula_data[table] = {
                    "count": res.count if res.count is not None else len(res.data or []),
                    "sample_records": res.data if res.data else [],
                }
            except Exception as exc:
                nebula_data[table] = {
                    "count": 0,
                    "error": str(exc),
                }

        return {
            "inspected": True,
            "nebula_records": nebula_data,
        }


# Singleton instance
supabase_manager = SupabaseManager()
