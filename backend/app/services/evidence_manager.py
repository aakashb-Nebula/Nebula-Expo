"""Evidence and source tracking service for Nebula Intelligence Evolution."""
import hashlib
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from app.core.logging import get_logger
from app.database.supabase import supabase_manager

logger = get_logger("services.evidence_manager")

# Standardized evidence classifications
CLASSIFICATIONS = {
    "CONFIRMED": "Directly supported by official primary documentation or verified source.",
    "INFERRED": "Logically derived from verified facts with high confidence.",
    "ASSUMED": "Plausible assumption requiring further validation.",
    "RECOMMENDED": "Actionable proposal or recommendation based on analysis.",
    "UNKNOWN": "Information absent or unverified in available sources.",
}


class EvidenceManager:
    """Manages source documents, knowledge chunks, and evidence linking."""

    def __init__(self) -> None:
        self.supabase = supabase_manager

    @staticmethod
    def calculate_hash(content: str) -> str:
        """Calculate SHA-256 hash of content string."""
        return hashlib.sha256(content.encode("utf-8")).hexdigest()

    def record_source_document(
        self,
        domain: str,  # 'nebula' or 'company'
        source_url: str,
        title: str,
        source_type: str = "web_page",
        extracted_content: Optional[str] = None,
        company_id: Optional[str] = None,
        crawl_run_id: Optional[str] = None,
        raw_storage_path: Optional[str] = None,
        verification_status: str = "verified",
        extraction_status: str = "processed",
    ) -> str:
        """Record a source document in the source_documents table and return its ID."""
        now_iso = datetime.now(timezone.utc).isoformat()
        db_domain = "nebula" if "nebula" in domain.lower() else "company"
        content_hash = self.calculate_hash(extracted_content or title)

        try:
            client = self.supabase.get_client()
            # Check if source document with same content hash or URL already exists
            query = client.table("source_documents").select("id").eq("source_url", source_url)
            if company_id:
                query = query.eq("company_id", company_id)
            existing = query.limit(1).execute()

            if existing.data and len(existing.data) > 0:
                doc_id = existing.data[0]["id"]
                client.table("source_documents").update({
                    "title": title,
                    "extracted_content": extracted_content,
                    "content_hash": content_hash,
                    "fetched_at": now_iso,
                    "extraction_status": extraction_status,
                    "verification_status": verification_status,
                }).eq("id", doc_id).execute()
                return doc_id

            doc_payload = {
                "domain": db_domain,
                "company_id": company_id,
                "crawl_run_id": crawl_run_id,
                "source_url": source_url,
                "title": title,
                "source_type": source_type,
                "fetched_at": now_iso,
                "content_hash": content_hash,
                "raw_storage_path": raw_storage_path,
                "extraction_status": extraction_status,
                "verification_status": verification_status,
                "extracted_content": extracted_content,
            }

            res = client.table("source_documents").insert(doc_payload).execute()
            if res.data and len(res.data) > 0:
                return res.data[0]["id"]
        except Exception as exc:
            logger.warning("Supabase record_source_document failed (%s), saving locally.", exc)

        # Fallback to local source document record
        import json, os, uuid
        from app.core.config import settings
        local_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "source_documents_local")
        os.makedirs(local_dir, exist_ok=True)
        doc_id = f"local-doc-{uuid.uuid5(uuid.NAMESPACE_URL, source_url)}"
        local_file = os.path.join(local_dir, f"{doc_id}.json")
        with open(local_file, "w", encoding="utf-8") as f:
            json.dump({
                "id": doc_id,
                "domain": db_domain,
                "company_id": company_id,
                "source_url": source_url,
                "title": title,
                "source_type": source_type,
                "fetched_at": now_iso,
                "content_hash": content_hash,
                "verification_status": verification_status,
                "extraction_status": extraction_status,
            }, f, indent=2)
        return doc_id

    def create_knowledge_chunk(
        self,
        domain: str,  # 'nebula' or 'company'
        content: str,
        chunk_index: int,
        metadata: Dict[str, Any],
        source_document_id: Optional[str] = None,
        company_id: Optional[str] = None,
    ) -> str:
        """Create a knowledge chunk in knowledge_chunks table."""
        client = self.supabase.get_client()
        content_hash = self.calculate_hash(content)
        db_domain = "nebula" if "nebula" in domain.lower() else "company"

        # Check existing chunk
        query = client.table("knowledge_chunks").select("id").eq("domain", db_domain).eq("chunk_index", chunk_index)
        if source_document_id:
            query = query.eq("source_document_id", source_document_id)
        existing = query.limit(1).execute()

        if existing.data and len(existing.data) > 0:
            chunk_id = existing.data[0]["id"]
            client.table("knowledge_chunks").update({
                "content": content,
                "metadata": metadata,
                "content_hash": content_hash,
            }).eq("id", chunk_id).execute()
            return chunk_id

        payload = {
            "domain": db_domain,
            "company_id": company_id,
            "source_document_id": source_document_id,
            "chunk_index": chunk_index,
            "content": content,
            "metadata": metadata,
            "content_hash": content_hash,
        }
        res = client.table("knowledge_chunks").insert(payload).execute()
        return res.data[0]["id"]

    def link_nebula_source(
        self,
        source_document_id: str,
        entity_type: str,  # 'service', 'capability', 'phase', 'solution', 'project', 'profile'
        entity_id: str,
        evidence_note: str,
    ) -> str:
        """Link a source document to a Nebula entity."""
        client = self.supabase.get_client()
        valid_entity_types = {
            "nebula_service": "service",
            "service": "service",
            "nebula_capability": "capability",
            "capability": "capability",
            "transformation_phase": "phase",
            "phase": "phase",
            "industry_solution": "solution",
            "solution": "solution",
            "project": "project",
            "nebula_profile": "profile",
            "profile": "profile",
        }
        clean_type = valid_entity_types.get(entity_type, entity_type)

        existing = (
            client.table("nebula_source_links")
            .select("id")
            .eq("source_document_id", source_document_id)
            .eq("entity_type", clean_type)
            .eq("entity_id", entity_id)
            .limit(1)
            .execute()
        )
        if existing.data and len(existing.data) > 0:
            return existing.data[0]["id"]

        payload = {
            "source_document_id": source_document_id,
            "entity_type": clean_type,
            "entity_id": entity_id,
            "evidence_note": evidence_note,
        }
        res = client.table("nebula_source_links").insert(payload).execute()
        return res.data[0]["id"]


evidence_manager = EvidenceManager()
