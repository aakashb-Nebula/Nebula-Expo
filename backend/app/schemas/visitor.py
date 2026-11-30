"""Pydantic schemas for Phase 4: Presentation & Interaction Engine."""
from enum import Enum
from typing import Any, Dict, List, Optional
from datetime import datetime, timezone
from pydantic import BaseModel, EmailStr, Field

from app.schemas.storyline import ECIStoryline


class PresentationStatusEnum(str, Enum):
    """Lifecycle status of presentation preparation."""
    INITIATED = "INITIATED"
    IDENTIFIED = "IDENTIFIED"
    RETRIEVING_COMPANY_DATA = "RETRIEVING_COMPANY_DATA"
    ANALYSING_COMPANY = "ANALYSING_COMPANY"
    MATCHING_SOLUTIONS = "MATCHING_SOLUTIONS"
    PREPARING_PRESENTATION = "PREPARING_PRESENTATION"
    READY = "READY"
    PARTIAL = "PARTIAL"
    FAILED = "FAILED"


class ContentConfidenceStatus(str, Enum):
    """Confidence classification for presentation content sections."""
    CONFIRMED = "CONFIRMED"
    INFERRED = "INFERRED"
    ASSUMED = "ASSUMED"
    RECOMMENDED = "RECOMMENDED"
    UNKNOWN = "UNKNOWN"


# -------------------------------------------------------------
# Visitor Session Schemas
# -------------------------------------------------------------
class VisitorSessionStartRequest(BaseModel):
    """Request to initialize a visitor session at the Expo kiosk."""
    kiosk_id: Optional[str] = "kiosk-01"
    operator_id: Optional[str] = "host-01"
    initial_visitor_name: Optional[str] = None


class VisitorSessionResponse(BaseModel):
    """Session state and unique session ID."""
    session_id: str
    status: str
    created_at: str
    message: str


class CompanyConfirmRequest(BaseModel):
    """Request to confirm identified target enterprise."""
    session_id: str = Field(..., max_length=80)
    company_id: Optional[str] = Field(default=None, max_length=80)
    company_name: Optional[str] = Field(default=None, max_length=160)


class CompanyConfirmResponse(BaseModel):
    """Result of confirming company identity."""
    session_id: str
    confirmed: bool
    company_id: str
    display_name: str
    verification_status: str
    domains_available: List[Dict[str, Any]]
    message: str


# -------------------------------------------------------------
# Domain & Film Schemas
# -------------------------------------------------------------
class DomainChoice(BaseModel):
    """One of the 10 Enterprise domains from nebula.html."""
    id: str
    name: str
    short: str
    introduction: str
    has_film: bool
    film_title: Optional[str] = None
    fallback: bool = False
    solutions: List[Dict[str, Any]] = Field(default_factory=list)
    audiences: List[str] = Field(default_factory=list)
    story: Optional[Dict[str, Any]] = None


class DomainSelectRequest(BaseModel):
    """Request when visitor selects an Enterprise domain."""
    session_id: str
    domain_id: str
    visitor_context: Optional[Any] = None


class DomainSelectResponse(BaseModel):
    """Response initiating domain film playback and triggering background presentation generation."""
    session_id: str
    domain_id: str
    domain_name: str
    film_playback: Dict[str, Any]
    presentation_status: PresentationStatusEnum
    message: str


class FilmMetadataResponse(BaseModel):
    """Safe metadata describing an embedded domain film from nebula.html."""
    domain_id: str
    domain_name: str
    film_title: str
    has_film: bool
    fallback: bool = False
    content_type: str = "text/html"
    is_safe_sandbox: bool = True
    safe_view_url: str


# -------------------------------------------------------------
# Presentation Content Schemas (The 10 Sections)
# -------------------------------------------------------------
class PresentationSection(BaseModel):
    """One of the 10 structured sections prepared for Phase 5 cinematic presentation."""
    section_id: str = Field(..., description="e.g. SEC-01-INTRO, SEC-04-OPPORTUNITIES")
    title: str = Field(..., description="Section title")
    subtitle: Optional[str] = None
    content_markdown: str = Field(default="", description="Markdown representation for cinematic narration and rendering")
    structured_content: Dict[str, Any] = Field(default_factory=dict)
    evidence_references: List[str] = Field(default_factory=list)
    confidence_status: ContentConfidenceStatus = Field(default=ContentConfidenceStatus.INFERRED)
    source_info: str = Field(default="Verified company records & authoritative Nebula KB")
    is_presentable: bool = Field(default=True, description="Whether section has sufficient content to display")
    missing_information: List[str] = Field(default_factory=list)


class CustomerPresentationContent(BaseModel):
    """Complete structured content model supplying Phase 5 visual presentation."""
    session_id: str
    execution_id: str
    company_id: str
    company_name: str
    legal_name: Optional[str] = None
    website_url: Optional[str] = None
    logo_url: Optional[str] = None
    selected_domain: Dict[str, Any]
    sections: List[PresentationSection] = Field(default_factory=list)
    storyline: Optional[ECIStoryline] = Field(default=None, description="Detailed 8-beat company-specific ECI cinematic storyline")
    film_timeline: Optional[Dict[str, Any]] = Field(default=None, description="Deterministic 14-scene cinematic film narration timeline with audio URLs and exact durations")
    summary: str
    is_partial: bool = False
    verification_status: str = "verified"
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class PresentationStatusResponse(BaseModel):
    """Status check for asynchronous presentation preparation."""
    session_id: str
    status: PresentationStatusEnum
    progress_percentage: int
    is_ready: bool
    is_partial: bool
    elapsed_seconds: float
    message: str


# -------------------------------------------------------------
# Q&A Engine Schemas
# -------------------------------------------------------------
class VisitorQARequest(BaseModel):
    """Visitor query posed during or after presentation."""
    session_id: str = Field(..., max_length=80)
    question: str = Field(..., min_length=1, max_length=600)
    visitor_context: Optional[str] = Field(default=None, max_length=2000)


class VisitorQAResponse(BaseModel):
    """Evidence-grounded answer to visitor question."""
    session_id: str
    question: str
    answer: str
    evidence_citations: List[str] = Field(default_factory=list)
    related_services: List[str] = Field(default_factory=list)
    related_capabilities: List[str] = Field(default_factory=list)
    transformation_phases_referenced: List[str] = Field(default_factory=list)
    uncertainty_note: Optional[str] = None


# -------------------------------------------------------------
# Lead & Feedback Schemas
# -------------------------------------------------------------
class VisitorFeedbackRequest(BaseModel):
    """Visitor feedback submitted at the kiosk."""
    session_id: str = Field(..., max_length=80)
    overall_rating: int = Field(..., ge=1, le=5, description="1 to 5 stars")
    interest_level: str = Field(..., max_length=20, description="'high', 'medium', 'exploratory'")
    most_relevant_service: Optional[str] = Field(default=None, max_length=200)
    comments: Optional[str] = Field(default=None, max_length=2000)


class VisitorFeedbackResponse(BaseModel):
    """Confirmation of feedback submission."""
    session_id: str
    recorded: bool
    message: str


class VisitorLeadRequest(BaseModel):
    """Lead capture submitted with visitor consent."""
    session_id: str = Field(..., max_length=80)
    visitor_name: str = Field(..., max_length=120)
    designation: Optional[str] = Field(default=None, max_length=120)
    company_name: str = Field(..., max_length=160)
    email: Optional[str] = Field(default=None, max_length=254)
    phone: Optional[str] = Field(default=None, max_length=32)
    interested_services: List[str] = Field(default_factory=list, max_length=20)
    selected_domain: Optional[str] = Field(default=None, max_length=80)
    primary_interest_note: Optional[str] = Field(default=None, max_length=2000)
    consent_given: bool = False  # never assumed: a request without consent is refused
    follow_up_requested: bool = True


class VisitorLeadResponse(BaseModel):
    """Lead capture confirmation."""
    lead_id: str
    session_id: str
    recorded: bool
    follow_up_scheduled: bool = False  # kept for API compatibility; the kiosk cannot book appointments
    follow_up_requested: bool = False
    message: str


# -------------------------------------------------------------
# Phase 5: Search & Recognition Schemas
# -------------------------------------------------------------
class CompanySearchItem(BaseModel):
    """Matching company summary returned by search."""
    id: str
    display_name: str
    legal_name: Optional[str] = None
    website_domain: Optional[str] = None
    website_url: Optional[str] = None
    verification_status: str = "verified"
    industries: List[str] = Field(default_factory=list)
    logo_url: Optional[str] = None


class CompanySearchResponse(BaseModel):
    """Search results containing candidate matching companies."""
    query: str
    count: int
    companies: List[CompanySearchItem] = Field(default_factory=list)


class LogoRecognitionRequest(BaseModel):
    """Camera capture image for logo/badge recognition."""
    image_base64: str = Field(..., max_length=15_000_000, description="Base64 image or data URL captured from camera")
    session_id: Optional[str] = Field(default=None, max_length=80)


class LogoCandidateItem(BaseModel):
    """Candidate company matched by visual or OCR logo recognition."""
    company_id: str
    display_name: str
    website_domain: Optional[str] = None
    logo_url: Optional[str] = None
    confidence: float
    match_reason: str


class LogoRecognitionResponse(BaseModel):
    """Result of camera logo recognition."""
    success: bool
    detected_company: Optional[str] = None
    detected_text: List[str] = Field(default_factory=list)
    confidence: float = 0.0
    candidates: List[LogoCandidateItem] = Field(default_factory=list)
    message: str


class NewCompanyRegisterRequest(BaseModel):
    """Visitor request to register a company not currently in the database."""
    session_id: str = Field(..., max_length=80)
    company_name: str = Field(..., min_length=1, max_length=160)
    industry_domain: Optional[str] = Field(default="manufacturing", max_length=80)
    website_url: Optional[str] = Field(default=None, max_length=300)
    overview: Optional[str] = Field(default=None, max_length=2000)

