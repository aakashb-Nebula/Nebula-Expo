"""Lead and Feedback management service for Phase 4.

Captures, validates, and persists visitor feedback and consent-backed contact leads locally.
Enforces strict consent checks and validation without creating unauthorized database tables.
"""
import os
import uuid
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from app.core.config import settings
from app.core.logging import get_logger
from app.schemas.visitor import (
    VisitorFeedbackRequest,
    VisitorFeedbackResponse,
    VisitorLeadRequest,
    VisitorLeadResponse,
    VisitorContactRequest,
)

logger = get_logger("services.lead_service")


class LeadService:
    """Manages booth feedback and qualified lead captures."""

    def __init__(self) -> None:
        self.leads_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "visitor_leads")
        self.feedback_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "visitor_feedback")
        os.makedirs(self.leads_dir, exist_ok=True)
        os.makedirs(self.feedback_dir, exist_ok=True)

    def record_feedback(self, request: VisitorFeedbackRequest) -> VisitorFeedbackResponse:
        """Record visitor feedback from presentation experience."""
        feedback_id = str(uuid.uuid4())
        data = {
            "feedback_id": feedback_id,
            "session_id": request.session_id,
            "overall_rating": request.overall_rating,
            "interest_level": request.interest_level,
            "most_relevant_service": request.most_relevant_service,
            "comments": request.comments,
            "submitted_at": datetime.now(timezone.utc).isoformat(),
        }

        fpath = os.path.join(self.feedback_dir, f"{feedback_id}.json")
        try:
            with open(fpath, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2)
            logger.info("Recorded visitor feedback %s for session %s (Rating: %d/5)", feedback_id, request.session_id, request.overall_rating)
            return VisitorFeedbackResponse(
                session_id=request.session_id,
                recorded=True,
                message="Thank you! Your feedback has been recorded.",
            )
        except Exception as exc:
            logger.error("Failed to write feedback to disk: %s", exc)
            return VisitorFeedbackResponse(
                session_id=request.session_id,
                recorded=False,
                message=f"Failed to record feedback: {str(exc)}",
            )

    def record_lead(self, request: VisitorLeadRequest) -> VisitorLeadResponse:
        """Record qualified visitor lead with explicit consent verification."""
        if not request.consent_given:
            raise ValueError("Visitor consent is required to record contact information.")

        if not request.visitor_name or not request.company_name:
            raise ValueError("Visitor name and company name are required.")

        lead_id = str(uuid.uuid4())
        data = {
            "lead_id": lead_id,
            "session_id": request.session_id,
            "visitor_name": request.visitor_name,
            "designation": request.designation,
            "company_name": request.company_name,
            "email": request.email,
            "phone": request.phone,
            "interested_services": request.interested_services,
            "selected_domain": request.selected_domain,
            "primary_interest_note": request.primary_interest_note,
            "consent_given": request.consent_given,
            "follow_up_requested": request.follow_up_requested,
            "captured_at": datetime.now(timezone.utc).isoformat(),
        }

        fpath = os.path.join(self.leads_dir, f"{lead_id}.json")
        try:
            with open(fpath, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2)
            logger.info("Recorded qualified lead %s for %s (%s)", lead_id, request.visitor_name, request.company_name)
            return VisitorLeadResponse(
                lead_id=lead_id,
                session_id=request.session_id,
                recorded=True,
                follow_up_scheduled=False,  # nothing is booked or emailed here; the request is saved
                follow_up_requested=request.follow_up_requested,
                message=f"Thank you, {request.visitor_name}. Your consultation request has been received.",
            )
        except Exception as exc:
            logger.error("Failed to write lead record to disk: %s", exc)
            return VisitorLeadResponse(
                lead_id=lead_id,
                session_id=request.session_id,
                recorded=False,
                follow_up_scheduled=False,
                message=f"Failed to record lead: {str(exc)}",
            )


    # ------------------------------------------------------------------ the visitor contact form

    @staticmethod
    def contact_id(session_id: str) -> str:
        """One contact record per visitor session: a stable id, so a repeated submission never duplicates it."""
        return str(uuid.uuid5(uuid.NAMESPACE_URL, f"nebula-exhibition-contact:{session_id}"))

    def record_contact(self, request: VisitorContactRequest, company_id: Optional[str] = None) -> tuple:
        """Save the 'Let's Stay Connected' form locally (visitor_leads/contact-<id>.json, alongside the existing
        leads, with the existing lead fields filled too). Returns (record, created). Raises when it cannot be saved:
        the caller must then not complete the visitor."""
        cid = self.contact_id(request.session_id)
        fpath = os.path.join(self.leads_dir, f"contact-{cid}.json")
        if os.path.exists(fpath):
            with open(fpath, "r", encoding="utf-8") as fh:
                return json.load(fh), False
        now = datetime.now(timezone.utc).isoformat()
        data = dict(
            id=cid, lead_id=cid, kind="exhibition_contact", session_id=request.session_id, visitor_id=request.session_id,
            company_id=company_id, full_name=request.full_name, company_name=request.company_name,
            designation=request.designation, work_email=request.work_email, mobile_number=request.mobile_number,
            area_of_interest=request.area_of_interest, additional_requirements=request.additional_requirements,
            consent_given=True, submitted_at=now, created_at=now,
            # the existing lead fields, so existing lead tooling reads it too
            visitor_name=request.full_name, email=request.work_email, phone=request.mobile_number,
            interested_services=[request.area_of_interest], primary_interest_note=request.additional_requirements,
            follow_up_requested=True, captured_at=now,
        )
        os.makedirs(self.leads_dir, exist_ok=True)
        tmp = fpath + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=2)
        os.replace(tmp, fpath)
        logger.info("Recorded visitor contact %s for session %s", cid, request.session_id)
        return data, True

    def contacts_for(self, session_ids: set) -> Dict[str, Dict[str, Any]]:
        """The contact records of these visitor sessions (admin history only)."""
        out: Dict[str, Dict[str, Any]] = {}
        if not os.path.isdir(self.leads_dir):
            return out
        for name in os.listdir(self.leads_dir):
            if not name.startswith("contact-") or not name.endswith(".json"):
                continue
            try:
                with open(os.path.join(self.leads_dir, name), "r", encoding="utf-8") as fh:
                    rec = json.load(fh)
            except Exception:  # noqa: BLE001
                continue
            if rec.get("session_id") in session_ids:
                out[rec["session_id"]] = rec
        return out


# Singleton instance
lead_service = LeadService()
