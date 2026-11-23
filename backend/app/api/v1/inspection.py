"""Supabase schema and storage inspection endpoints."""
from fastapi import APIRouter
from app.database.supabase import supabase_manager
from app.schemas.common import SchemaInspectionResponse, TableInspectionDetail

router = APIRouter(prefix="/system", tags=["System Inspection"])


@router.get("/inspection", response_model=SchemaInspectionResponse)
async def run_schema_inspection() -> SchemaInspectionResponse:
    """Run a safe, read-only inspection of the existing Supabase schema and storage buckets."""
    tables_res = supabase_manager.inspect_tables()
    storage_res = supabase_manager.inspect_storage_buckets()
    nebula_res = supabase_manager.inspect_nebula_records()

    table_details = {}
    for tbl, data in tables_res.get("tables", {}).items():
        table_details[tbl] = TableInspectionDetail(
            exists=data.get("exists", False),
            record_count=data.get("record_count"),
            columns_detected=data.get("columns_detected"),
            status=data.get("status", "Unknown"),
            error=data.get("error"),
        )

    return SchemaInspectionResponse(
        total_checked=tables_res.get("total_checked", 0),
        accessible_tables=tables_res.get("accessible_tables", 0),
        missing_or_error_tables=tables_res.get("missing_or_error_tables", 0),
        tables=table_details,
        storage=storage_res,
        nebula_records_summary=nebula_res,
    )
