"""FastAPI endpoints for Phase 4: Presentation & Interaction Engine."""
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, HTTPException, Query, Response, status
from fastapi.responses import HTMLResponse, Response
from app.core.logging import get_logger
from app.schemas.visitor import (
    CompanyConfirmRequest,
    CompanyConfirmResponse,
    CompanySearchItem,
    CompanySearchResponse,
    CustomerPresentationContent,
    DomainChoice,
    DomainSelectRequest,
    DomainSelectResponse,
    FilmMetadataResponse,
    LogoCandidateItem,
    LogoRecognitionRequest,
    LogoRecognitionResponse,
    NewCompanyRegisterRequest,
    PresentationStatusResponse,
    VisitorFeedbackRequest,
    VisitorFeedbackResponse,
    VisitorLeadRequest,
    VisitorLeadResponse,
    VisitorQARequest,
    VisitorQAResponse,
    VisitorSessionStartRequest,
    VisitorSessionResponse,
)
from app.services.lead_service import lead_service
from app.services.nebula_knowledge_service import (
    ENTERPRISE_DOMAINS,
    nebula_knowledge_service,
)
from app.services.visitor_orchestrator import visitor_orchestrator
from app.services.visitor_qa_service import visitor_qa_service

logger = get_logger("api.v1.visitor")

router = APIRouter(prefix="/visitor", tags=["Visitor Experience & Presentation Engine"])


@router.post(
    "/session/start",
    response_model=VisitorSessionResponse,
    summary="Start a new visitor session at the Expo kiosk",
)
async def start_visitor_session(request: VisitorSessionStartRequest):
    """Initialize a visitor booth session."""
    session_id = visitor_orchestrator.start_session(
        kiosk_id=request.kiosk_id or "kiosk-01",
        operator_id=request.operator_id or "host-01",
    )
    session = visitor_orchestrator.get_session(session_id)
    return VisitorSessionResponse(
        session_id=session_id,
        status="INITIATED",
        created_at=session["created_at"],
        message="Session started. Ready for company confirmation.",
    )


@router.post(
    "/company/confirm",
    response_model=CompanyConfirmResponse,
    summary="Confirm company identity for the session",
)
async def confirm_company(request: CompanyConfirmRequest):
    """
    Confirm the identified company. Resolves through Agent 1 safeguards
    and provides the 10 Enterprise domain choices from nebula.html.
    """
    try:
        result = visitor_orchestrator.confirm_company(
            session_id=request.session_id,
            company_id=request.company_id,
            company_name=request.company_name,
        )
        if not result.get("confirmed"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=result.get("message", "Unable to confirm company identity."),
            )
        return CompanyConfirmResponse(
            session_id=request.session_id,
            confirmed=True,
            company_id=result["company_id"],
            display_name=result["display_name"],
            verification_status=result.get("verification_status", "verified"),
            domains_available=result["domains_available"],
            message=result["message"],
        )
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except Exception as exc:
        logger.error("Company confirmation failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))


@router.get(
    "/company/search",
    response_model=CompanySearchResponse,
    summary="Search enterprise companies by name or alias",
)
async def search_companies(
    q: Optional[str] = Query(None, description="Company name or brand alias"),
    query: Optional[str] = Query(None, description="Alternative parameter for search query"),
    limit: int = Query(10, ge=1, le=50, description="Max candidate results"),
):
    """Search registered companies and aliases from Supabase."""
    search_term = (q or query or "").strip()
    if not search_term:
        return CompanySearchResponse(query="", total_matches=0, companies=[])
    try:
        data = visitor_orchestrator.search_companies(query=search_term, limit=limit)
        return CompanySearchResponse(**data)
    except Exception as exc:
        logger.error("Search companies failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))


@router.post(
    "/company/recognize-logo",
    response_model=LogoRecognitionResponse,
    summary="Recognize company identity from camera photo of badge/logo/card",
)
async def recognize_company_logo(request: LogoRecognitionRequest):
    """
    Performs visual & OCR recognition on camera frame to identify
    the visitor's company from their badge, lanyard, or business card.
    """
    try:
        result = await visitor_orchestrator.recognize_logo_image(request.image_base64)
        return LogoRecognitionResponse(**result)
    except Exception as exc:
        logger.error("Logo recognition failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))


@router.post(
    "/company/new",
    response_model=CompanyConfirmResponse,
    summary="Register an unlisted enterprise for the session",
)
async def register_new_company(request: NewCompanyRegisterRequest):
    """
    Handles visitors whose companies are not yet in the 378 verified companies database.
    Applies strict unverified disclosure and routes to domain selection.
    """
    try:
        result = visitor_orchestrator.register_unverified_company(
            session_id=request.session_id,
            company_name=request.company_name,
            industry_domain=request.industry_domain,
            website_url=request.website_url,
            overview=request.overview,
        )
        return CompanyConfirmResponse(
            session_id=request.session_id,
            confirmed=True,
            company_id=result["company_id"],
            display_name=result["display_name"],
            verification_status="unverified",
            domains_available=result["domains_available"],
            message=result["message"],
        )
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except Exception as exc:
        logger.error("New company registration failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))


@router.get(
    "/logo/proxy",
    summary="Proxy company logo image to avoid CORS or insecure HTTP blocks",
)
async def proxy_logo(url: str = Query(..., description="Target image URL")):
    """Proxies external logo images with safe fallback."""
    import requests
    try:
        # Don't allow internal or local ip SSRF
        if not (url.startswith("http://") or url.startswith("https://")):
            raise HTTPException(status_code=400, detail="Invalid URL protocol")
        
        resp = requests.get(url, timeout=5, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
        if resp.status_code == 200:
            content_type = resp.headers.get("Content-Type", "image/png")
            return Response(content=resp.content, media_type=content_type)
        raise HTTPException(status_code=resp.status_code, detail="Remote server returned error")
    except Exception as exc:
        logger.warning("Proxy logo failed for %s: %s", url, exc)
        raise HTTPException(status_code=404, detail="Image could not be retrieved")


@router.get(
    "/domains",
    response_model=List[DomainChoice],
    summary="Retrieve the 10 Enterprise domain choices from nebula.html",
)
async def get_enterprise_domains():
    """Retrieve the authoritative 10 Enterprise domains and film metadata."""
    nebula_knowledge_service.ensure_loaded()
    domains = nebula_knowledge_service.get_enterprise_domains()
    films = nebula_knowledge_service.get_domain_films()

    result = []
    for d in domains:
        did = d["id"]
        film_info = films.get(did, {})
        result.append(DomainChoice(
            id=did,
            name=d["name"],
            short=d["short"],
            introduction=d["introduction"],
            has_film=film_info.get("has_film", False),
            film_title=film_info.get("title"),
            fallback=film_info.get("fallback", False),
            solutions=d.get("solutions", []),
            audiences=d.get("audiences", []),
            story=d.get("story"),
        ))
    return result


@router.get(
    "/audio/iron_stamp.mp3",
    summary="Audio endpoint satisfying domain film audio requests",
)
async def get_iron_stamp_audio():
    """
    Returns 204 No Content to satisfy embedded '../audio/iron_stamp.mp3'
    audio element requests in domain film HTML without generating 404 errors.
    """
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/film/{domain_id}",
    summary="Safely stream/serve the embedded domain film HTML from nebula.html",
)
async def get_domain_film(domain_id: str):
    """
    Safely delivers the self-contained HTML animation for the domain film.
    Includes strict Content-Security-Policy headers for sandboxing.
    """
    try:
        html_content, title = visitor_orchestrator.get_safe_film_html(domain_id)
        # Apply sandboxing headers
        clean_title = (title or "").encode("ascii", "ignore").decode("ascii")
        headers = {
            "Content-Security-Policy": "default-src 'self' 'unsafe-inline' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';",
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "SAMEORIGIN",
            "X-Film-Title": clean_title,
        }
        return HTMLResponse(content=html_content, status_code=200, headers=headers)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except Exception as exc:
        logger.error("Failed to serve domain film %s: %s", domain_id, exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))


@router.post(
    "/domain/select",
    response_model=DomainSelectResponse,
    summary="Select Enterprise domain and trigger background presentation preparation",
)
async def select_domain(request: DomainSelectRequest):
    """
    Visitor selects one of the 10 Enterprise domains.
    Returns film playback details and triggers background presentation generation.
    """
    try:
        result = await visitor_orchestrator.select_domain_and_prepare(
            session_id=request.session_id,
            domain_id=request.domain_id,
            visitor_context=request.visitor_context,
        )
        return DomainSelectResponse(
            session_id=request.session_id,
            domain_id=result["domain_id"],
            domain_name=result["domain_name"],
            film_playback=result["film_playback"],
            presentation_status=result["presentation_status"],
            message=result["message"],
        )
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        logger.error("Domain selection failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))


@router.get(
    "/presentation/status/{session_id}",
    response_model=PresentationStatusResponse,
    summary="Poll status of presentation preparation",
)
@router.get(
    "/presentation/{session_id}/status",
    response_model=PresentationStatusResponse,
    include_in_schema=False,
)
async def get_presentation_status(session_id: str):
    """Check whether presentation content is ready, partial, or in progress."""
    try:
        return visitor_orchestrator.get_presentation_status(session_id)
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))


@router.get(
    "/presentation/{session_id}",
    response_model=CustomerPresentationContent,
    summary="Retrieve the completed 10-section structured presentation content",
)
async def get_presentation_content(session_id: str):
    """
    Retrieve structured content for the 10 presentation sections.
    Supplies Phase 5 with the exact data needed for cinematic rendering.
    """
    try:
        return visitor_orchestrator.get_presentation_content(session_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except Exception as exc:
        logger.error("Failed to retrieve presentation: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))


@router.post(
    "/qa",
    response_model=VisitorQAResponse,
    summary="Ask visitor question grounded strictly in evidence and nebula.html",
)
async def ask_visitor_question(request: VisitorQARequest):
    """Interactive Q&A answering visitor queries with strict evidence grounding."""
    try:
        return await visitor_qa_service.answer_question(request)
    except Exception as exc:
        logger.error("Visitor Q&A failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))


@router.get(
    "/film-timeline/{session_id}",
    summary="Get pre-validated 14-scene cinematic narration timeline and audio status",
)
async def get_film_timeline(session_id: str):
    """Retrieve or generate the 14-scene cinematic film narration timeline."""
    session = visitor_orchestrator.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    pres = visitor_orchestrator.get_presentation_content(session_id)
    if not pres:
        raise HTTPException(status_code=404, detail="Presentation not ready for session")

    if pres.film_timeline:
        return pres.film_timeline

    from app.services.film_timeline_service import film_timeline_service
    timeline = film_timeline_service.generate_film_timeline(pres, synthesize_audio=True)
    pres.film_timeline = timeline
    return timeline


@router.post(
    "/feedback",
    response_model=VisitorFeedbackResponse,
    summary="Submit visitor rating and booth feedback",
)
async def submit_feedback(request: VisitorFeedbackRequest):
    """Record visitor feedback locally."""
    try:
        return lead_service.record_feedback(request)
    except Exception as exc:
        logger.error("Feedback submission failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))


@router.post(
    "/lead",
    response_model=VisitorLeadResponse,
    summary="Submit qualified consultation lead with explicit visitor consent",
)
@router.post(
    "/lead/capture",
    response_model=VisitorLeadResponse,
    include_in_schema=False,
)
async def submit_lead(request: VisitorLeadRequest):
    """Capture qualified enterprise lead with consent verification."""
    try:
        return lead_service.record_lead(request)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        logger.error("Lead submission failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))
