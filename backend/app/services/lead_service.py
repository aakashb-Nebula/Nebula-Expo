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


# Singleton instance
lead_service = LeadService()
