"""Supabase Ingestion Service with idempotent upsert and relational integrity support."""
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import re
from app.core.logging import get_logger
from app.database.supabase import supabase_manager

logger = get_logger("services.ingestion")


def slugify(text: str) -> str:
    """Generate URL-safe slug from text."""
    text = text.lower().strip()
    text = re.sub(r"[^\w\s-]", "", text)
    return re.sub(r"[-\s]+", "-", text).strip("-")


class IngestionService:
    """Handles idempotent database operations for Nebula knowledge and company intelligence."""

    def __init__(self) -> None:
        self.supabase = supabase_manager

    # ==========================================
    # NEBULA KNOWLEDGE INGESTION
    # ==========================================

    def upsert_nebula_profile(
        self,
        company_name: str,
        description: str,
        website_url: str,
        location: str,
    ) -> Dict[str, Any]:
        """Upsert Nebula's company profile (singleton id=1)."""
        client = self.supabase.get_client()
        now_iso = datetime.now(timezone.utc).isoformat()
        payload = {
            "id": 1,
            "company_name": company_name,
            "description": description,
            "website_url": website_url,
            "location": location,
            "updated_at": now_iso,
        }
        res = client.table("nebula_profile").upsert(payload, on_conflict="id").execute()
        logger.info("Upserted Nebula Profile for %s", company_name)
        return res.data[0] if res.data else payload

    def upsert_transformation_phase(
        self,
        phase_number: int,
        name: str,
        description: str,
        objectives: Optional[List[str]] = None,
        activities: Optional[List[str]] = None,
        verification_status: str = "verified",
    ) -> str:
        """Upsert a transformation phase record."""
        client = self.supabase.get_client()
        existing = client.table("transformation_phases").select("id").eq("phase_number", phase_number).limit(1).execute()
        payload = {
            "phase_number": phase_number,
            "name": name,
            "description": description,
            "objectives": objectives or [],
            "activities": activities or [],
            "verification_status": verification_status,
        }
        if existing.data and len(existing.data) > 0:
            phase_id = existing.data[0]["id"]
            client.table("transformation_phases").update(payload).eq("id", phase_id).execute()
            return phase_id

        res = client.table("transformation_phases").insert(payload).execute()
        return res.data[0]["id"]

    def upsert_nebula_service(
        self,
        name: str,
        description: str,
        service_category: str = "Enterprise AI",
        target_audience: Optional[str] = None,
        is_active: bool = True,
        verification_status: str = "verified",
    ) -> str:
        """Upsert a Nebula service by name."""
        client = self.supabase.get_client()
        existing = client.table("nebula_services").select("id").eq("name", name).limit(1).execute()
        now_iso = datetime.now(timezone.utc).isoformat()
        payload = {
            "name": name,
            "description": description,
            "service_category": service_category,
            "target_audience": target_audience,
            "is_active": is_active,
            "verification_status": verification_status,
            "updated_at": now_iso,
        }
        if existing.data and len(existing.data) > 0:
            srv_id = existing.data[0]["id"]
            client.table("nebula_services").update(payload).eq("id", srv_id).execute()
            return srv_id

        res = client.table("nebula_services").insert(payload).execute()
        return res.data[0]["id"]

    def upsert_nebula_capability(
        self,
        name: str,
        description: str,
        capability_category: str = "Technical",
        verification_status: str = "verified",
    ) -> str:
        """Upsert a Nebula capability by name."""
        client = self.supabase.get_client()
        existing = client.table("nebula_capabilities").select("id").eq("name", name).limit(1).execute()
        payload = {
            "name": name,
            "description": description,
            "capability_category": capability_category,
            "verification_status": verification_status,
        }
        if existing.data and len(existing.data) > 0:
            cap_id = existing.data[0]["id"]
            client.table("nebula_capabilities").update(payload).eq("id", cap_id).execute()
            return cap_id

        res = client.table("nebula_capabilities").insert(payload).execute()
        return res.data[0]["id"]

    def link_service_to_capability(self, service_id: str, capability_id: str) -> None:
        """Link a service to a capability in nebula_service_capabilities."""
        client = self.supabase.get_client()
        existing = (
            client.table("nebula_service_capabilities")
            .select("service_id")
            .eq("service_id", service_id)
            .eq("capability_id", capability_id)
            .limit(1)
            .execute()
        )
        if not (existing.data and len(existing.data) > 0):
            client.table("nebula_service_capabilities").insert({
                "service_id": service_id,
                "capability_id": capability_id,
            }).execute()

    def upsert_industry(
        self,
        name: str,
        description: Optional[str] = None,
        slug: Optional[str] = None,
        parent_industry_id: Optional[str] = None,
    ) -> str:
        """Upsert an industry by slug/name."""
        client = self.supabase.get_client()
        industry_slug = slug or slugify(name)
        existing = client.table("industries").select("id").eq("slug", industry_slug).limit(1).execute()
        payload = {
            "name": name,
            "slug": industry_slug,
            "description": description or f"{name} sector and related industries.",
            "parent_industry_id": parent_industry_id,
        }
        if existing.data and len(existing.data) > 0:
            ind_id = existing.data[0]["id"]
            client.table("industries").update(payload).eq("id", ind_id).execute()
            return ind_id

        res = client.table("industries").insert(payload).execute()
        return res.data[0]["id"]

    def link_service_to_industry(self, service_id: str, industry_id: str) -> None:
        """Link a service to an industry in nebula_service_industries."""
        client = self.supabase.get_client()
        existing = (
            client.table("nebula_service_industries")
            .select("service_id")
            .eq("service_id", service_id)
            .eq("industry_id", industry_id)
            .limit(1)
            .execute()
        )
        if not (existing.data and len(existing.data) > 0):
            client.table("nebula_service_industries").insert({
                "service_id": service_id,
                "industry_id": industry_id,
            }).execute()

    def upsert_industry_solution(
        self,
        industry_id: str,
        solution_name: str,
        problem_statement: str,
        solution_description: str,
        implementation_approach: Optional[str] = None,
        expected_benefits: Optional[List[str]] = None,
        evidence_status: str = "proposed",
        verification_status: str = "verified",
    ) -> str:
        """Upsert an industry-specific solution."""
        client = self.supabase.get_client()
        existing = (
            client.table("industry_solutions")
            .select("id")
            .eq("industry_id", industry_id)
            .eq("solution_name", solution_name)
            .limit(1)
            .execute()
        )
        now_iso = datetime.now(timezone.utc).isoformat()
        payload = {
            "industry_id": industry_id,
            "solution_name": solution_name,
            "problem_statement": problem_statement,
            "solution_description": solution_description,
            "implementation_approach": implementation_approach,
            "expected_benefits": expected_benefits or [],
            "evidence_status": evidence_status,
            "verification_status": verification_status,
            "updated_at": now_iso,
        }
        if existing.data and len(existing.data) > 0:
            sol_id = existing.data[0]["id"]
            client.table("industry_solutions").update(payload).eq("id", sol_id).execute()
            return sol_id

        res = client.table("industry_solutions").insert(payload).execute()
        return res.data[0]["id"]

    def link_solution_to_service(self, solution_id: str, service_id: str) -> None:
        """Link an industry solution to a core Nebula service."""
        client = self.supabase.get_client()
        existing = (
            client.table("solution_service_links")
            .select("solution_id")
            .eq("solution_id", solution_id)
            .eq("service_id", service_id)
            .limit(1)
            .execute()
        )
        if not (existing.data and len(existing.data) > 0):
            client.table("solution_service_links").insert({
                "solution_id": solution_id,
                "service_id": service_id,
            }).execute()

    def upsert_event(
        self,
        event_name: str,
        event_date: str,
        location: str,
        description: str,
        event_type: str = "Workshop",
        source_document_id: Optional[str] = None,
        verification_status: str = "verified",
    ) -> str:
        """Upsert an event."""
        client = self.supabase.get_client()
        existing = client.table("events").select("id").eq("event_name", event_name).limit(1).execute()
        payload = {
            "event_name": event_name,
            "event_date": event_date,
            "location": location,
            "description": description,
            "event_type": event_type,
            "source_document_id": source_document_id,
            "verification_status": verification_status,
        }
        if existing.data and len(existing.data) > 0:
            ev_id = existing.data[0]["id"]
            client.table("events").update(payload).eq("id", ev_id).execute()
            return ev_id

        res = client.table("events").insert(payload).execute()
        return res.data[0]["id"]

    # ==========================================
    # COMPANY INTELLIGENCE INGESTION
    # ==========================================

    def upsert_company(
        self,
        display_name: str,
        legal_name: Optional[str] = None,
        website_url: Optional[str] = None,
        website_domain: Optional[str] = None,
        description: Optional[str] = None,
        founded_year: Optional[int] = None,
        company_type: Optional[str] = None,
        headquarters_city: Optional[str] = None,
        headquarters_state: Optional[str] = None,
        headquarters_country: Optional[str] = "India",
        verification_status: str = "unverified",
        confidence_score: float = 0.5,
    ) -> str:
        """Upsert a company record using display_name and website_domain deduplication."""
        client = self.supabase.get_client()
        now_iso = datetime.now(timezone.utc).isoformat()

        # Check existing by domain if available, else by exact display_name
        existing = None
        if website_domain:
            existing = client.table("companies").select("id").eq("website_domain", website_domain).limit(1).execute()
        if not (existing and existing.data and len(existing.data) > 0):
            existing = client.table("companies").select("id").eq("display_name", display_name).limit(1).execute()

        payload = {
            "display_name": display_name,
            "legal_name": legal_name or display_name,
            "website_url": website_url,
            "website_domain": website_domain,
            "description": description,
            "founded_year": founded_year,
            "company_type": company_type,
            "headquarters_city": headquarters_city,
            "headquarters_state": headquarters_state,
            "headquarters_country": headquarters_country,
            "verification_status": verification_status,
            "confidence_score": confidence_score,
            "last_verified_at": now_iso,
            "updated_at": now_iso,
        }

        if existing and existing.data and len(existing.data) > 0:
            cid = existing.data[0]["id"]
            client.table("companies").update(payload).eq("id", cid).execute()
            return cid

        payload["discovered_at"] = now_iso
        res = client.table("companies").insert(payload).execute()
        return res.data[0]["id"]

    def upsert_company_alias(
        self,
        company_id: str,
        alias: str,
        alias_type: str = "trade_name",
    ) -> None:
        """Upsert a company alias."""
        client = self.supabase.get_client()
        normalized = slugify(alias)
        existing = (
            client.table("company_aliases")
            .select("id")
            .eq("company_id", company_id)
            .eq("normalized_alias", normalized)
            .limit(1)
            .execute()
        )
        if not (existing.data and len(existing.data) > 0):
            client.table("company_aliases").insert({
                "company_id": company_id,
                "alias": alias,
                "normalized_alias": normalized,
                "alias_type": alias_type,
            }).execute()

    def link_company_industry(
        self,
        company_id: str,
        industry_id: str,
        is_primary: bool = True,
        confidence_score: float = 0.9,
    ) -> None:
        """Link a company to an industry."""
        client = self.supabase.get_client()
        existing = (
            client.table("company_industries")
            .select("id")
            .eq("company_id", company_id)
            .eq("industry_id", industry_id)
            .limit(1)
            .execute()
        )
        if existing.data and len(existing.data) > 0:
            client.table("company_industries").update({
                "is_primary": is_primary,
                "confidence_score": confidence_score,
            }).eq("id", existing.data[0]["id"]).execute()
        else:
            client.table("company_industries").insert({
                "company_id": company_id,
                "industry_id": industry_id,
                "is_primary": is_primary,
                "confidence_score": confidence_score,
            }).execute()

    def upsert_company_product(
        self,
        company_id: str,
        name: str,
        description: Optional[str] = None,
        category: Optional[str] = None,
        product_url: Optional[str] = None,
        source_document_id: Optional[str] = None,
    ) -> None:
        """Upsert a company product."""
        client = self.supabase.get_client()
        existing = (
            client.table("company_products")
            .select("id")
            .eq("company_id", company_id)
            .eq("name", name)
            .limit(1)
            .execute()
        )
        payload = {
            "company_id": company_id,
            "name": name,
            "description": description,
            "category": category,
            "product_url": product_url,
            "source_document_id": source_document_id,
        }
        if existing.data and len(existing.data) > 0:
            client.table("company_products").update(payload).eq("id", existing.data[0]["id"]).execute()
        else:
            client.table("company_products").insert(payload).execute()

    def upsert_company_operation(
        self,
        company_id: str,
        operation_name: str,
        description: Optional[str] = None,
        department: Optional[str] = None,
        operation_category: Optional[str] = None,
        evidence_status: str = "publicly_documented",
        source_document_id: Optional[str] = None,
    ) -> None:
        """Upsert a company operational activity."""
        client = self.supabase.get_client()
        clean_status = evidence_status if evidence_status in ["publicly_documented", "inferred", "unknown"] else "publicly_documented"
        existing = (
            client.table("company_operations")
            .select("id")
            .eq("company_id", company_id)
            .eq("operation_name", operation_name)
            .limit(1)
            .execute()
        )
        payload = {
            "company_id": company_id,
            "operation_name": operation_name,
            "description": description,
            "department": department,
            "operation_category": operation_category,
            "evidence_status": clean_status,
            "source_document_id": source_document_id,
        }
        if existing.data and len(existing.data) > 0:
            client.table("company_operations").update(payload).eq("id", existing.data[0]["id"]).execute()
        else:
            client.table("company_operations").insert(payload).execute()

    def upsert_company_technology(
        self,
        company_id: str,
        technology_name: str,
        description: Optional[str] = None,
        evidence_status: str = "publicly_documented",
        source_document_id: Optional[str] = None,
    ) -> None:
        """Upsert a company technology."""
        client = self.supabase.get_client()
        clean_status = evidence_status if evidence_status in ["publicly_documented", "inferred", "unknown"] else "publicly_documented"
        existing = (
            client.table("company_technologies")
            .select("id")
            .eq("company_id", company_id)
            .eq("technology_name", technology_name)
            .limit(1)
            .execute()
        )
        payload = {
            "company_id": company_id,
            "technology_name": technology_name,
            "description": description,
            "evidence_status": clean_status,
            "source_document_id": source_document_id,
        }
        if existing.data and len(existing.data) > 0:
            client.table("company_technologies").update(payload).eq("id", existing.data[0]["id"]).execute()
        else:
            client.table("company_technologies").insert(payload).execute()

    def upsert_company_logo(
        self,
        company_id: str,
        source_url: str,
        storage_path: str,
        mime_type: str,
        image_hash: str,
        logo_type: str = "primary",
        is_primary: bool = True,
        verification_status: str = "verified",
    ) -> None:
        """Upsert a company logo record in company_logos."""
        client = self.supabase.get_client()
        clean_status = verification_status if verification_status in ["verified", "unverified", "rejected"] else "verified"
        clean_type = logo_type if logo_type in ["primary", "secondary", "icon", "wordmark"] else "primary"
        existing = (
            client.table("company_logos")
            .select("id")
            .eq("company_id", company_id)
            .eq("storage_path", storage_path)
            .limit(1)
            .execute()
        )
        payload = {
            "company_id": company_id,
            "source_url": source_url,
            "storage_path": storage_path,
            "mime_type": mime_type,
            "image_hash": image_hash,
            "logo_type": clean_type,
            "is_primary": is_primary,
            "verification_status": clean_status,
        }
        if existing.data and len(existing.data) > 0:
            client.table("company_logos").update(payload).eq("id", existing.data[0]["id"]).execute()
        else:
            client.table("company_logos").insert(payload).execute()


ingestion_service = IngestionService()
