"""FastAPI endpoints for Phase 4: Presentation & Interaction Engine."""
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, HTTPException, Query, Request, Response, WebSocket, status
from fastapi.responses import HTMLResponse, Response
from pydantic import BaseModel
from app.core.logging import get_logger
from app.schemas.visitor import (
    CompanyConfirmRequest,
    VisitorContactRequest,
    VisitorContactResponse,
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
    limit: int = Query(10, ge=1, le=500, description="Max candidate results"),
):
    """Search registered companies and aliases with high-speed in-memory indexing."""
    search_term = (q or query or "").strip()
    if search_term == "*":
        search_term = ""
    try:
        data = visitor_orchestrator.search_companies(query=search_term, limit=limit)
        return CompanySearchResponse(**data)
    except Exception as exc:
        logger.error("Search companies failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))


@router.get(
    "/company/resolve",
    summary="Which listed company a spoken, typed or read name refers to",
)
async def resolve_company(q: str = Query(..., min_length=1, max_length=200), source: str = Query("search")):
    """The single resolution rule for voice, manual search and camera: exact, alias, unique, partial, ambiguous or none
    (and, for speech, unclear: a greeting, filler or noise that names nothing)."""
    if source == "voice":
        from app.services.local_speech import interpret

        if interpret(q)["intent"] == "unclear":
            return dict(status="unclear", company=None, candidates=[], matched_on="", query=q, source=source)
    return visitor_orchestrator.resolve_company(q, source if source in ("voice", "search", "camera") else "search")


@router.get(
    "/company/profile",
    summary="What NEBULA can say about an identified company, at once, from verified sources (called at identification)",
)
async def company_profile(company_id: Optional[str] = Query(None), name: str = Query("", max_length=200)):
    """Directory record + NEBULA knowledge base (the same company record the presentation is built from) + the official
    website's own description when those do not say what the company does (fetched in the background: status
    'partial' means ask again shortly). Unknown companies get a generic, clearly unverified introduction."""
    from app.services.company_profile import build_profile

    try:
        return build_profile(company_id, name)
    except Exception as exc:  # noqa: BLE001 - the visitor flow never waits on this
        logger.error("Company profile failed for %s: %s", company_id or name, exc)
        from app.services.company_profile import generic_profile

        return generic_profile(name)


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
    """Proxies external logo images with safe fallback: public web addresses only (never this machine or the local
    network), no redirects, images only, at most 3 MB."""
    import asyncio
    import ipaddress
    import socket
    from urllib.parse import urlparse

    import requests

    parts = urlparse(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise HTTPException(status_code=400, detail="Invalid URL")

    def fetch() -> Response:
        try:
            infos = socket.getaddrinfo(parts.hostname, parts.port or (443 if parts.scheme == "https" else 80))
        except OSError:
            raise HTTPException(status_code=404, detail="Image could not be retrieved")
        if not infos or any(not ipaddress.ip_address(i[4][0].split("%")[0]).is_global for i in infos):
            raise HTTPException(status_code=400, detail="Address not allowed")
        resp = requests.get(url, timeout=5, allow_redirects=False, stream=True,
                            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
        content_type = resp.headers.get("Content-Type", "")
        if resp.status_code != 200 or not content_type.startswith("image/"):
            raise HTTPException(status_code=404, detail="Image could not be retrieved")
        data = resp.raw.read(3 * 1024 * 1024 + 1, decode_content=True)
        if len(data) > 3 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Image too large")
        return Response(content=data, media_type=content_type)

    try:
        return await asyncio.to_thread(fetch)
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Proxy logo failed for %s: %s", url, exc)
        raise HTTPException(status_code=404, detail="Image could not be retrieved")


_cached_domains_response: Optional[List[DomainChoice]] = None

@router.get("/industries", summary="Explore Industries: the ten industries with their sectors and sub-sectors")
async def list_industries():
    from app.services import industry_presentation

    return {"industries": industry_presentation.catalogue()}


@router.get("/industry-presentation", summary="Explore Industries: the eight-chapter presentation for a sector / sub-sector")
async def get_industry_presentation(sector: str = Query(..., max_length=60), subsector: Optional[str] = Query(None, max_length=60),
                                    company: str = Query("", max_length=80)):
    """Built only from the sector library, its playbooks and the official NEBULA site (see industry_presentation.py).
    `company` only personalises the wording; nothing about the company is stated."""
    from app.services import industry_presentation

    try:
        return industry_presentation.build(sector, subsector or None, company)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc).strip("'"))


@router.get(
    "/domains",
    response_model=List[DomainChoice],
    summary="Retrieve the 10 Enterprise domain choices from nebula.html",
)
async def get_enterprise_domains():
    """Retrieve the authoritative 10 Enterprise domains and film metadata."""
    global _cached_domains_response
    from app.services.presentation_director import nebula_site

    if _cached_domains_response is not None:
        return _cached_domains_response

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
            introduction=d["introduction"] or (nebula_site.sector(did) or {}).get("nebula_intro") or "",
            has_film=film_info.get("has_film", False),
            film_title=film_info.get("title"),
            fallback=film_info.get("fallback", False),
            solutions=d.get("solutions") or [dict(title=x["title"], description=x["description"]) for x in (nebula_site.sector(did) or {}).get("solutions") or []],
            audiences=d.get("audiences") or list((nebula_site.sector(did) or {}).get("audiences") or []),
            story=d.get("story"),
        ))
    _cached_domains_response = result
    return result


@router.get(
    "/sector-film/{domain_id}",
    summary="Cinematic industry film: plan, narration and word times (content from the official NEBULA site)",
)
def get_sector_film(domain_id: str):
    from app.services.presentation_director.sector_film import sector_film

    nebula_knowledge_service.ensure_loaded()
    domain = next((d for d in nebula_knowledge_service.get_enterprise_domains() if d["id"] == domain_id), None)
    film = sector_film(domain) if domain else None
    if not film:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unknown industry")
    return film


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


class MasterPrepareRequest(BaseModel):
    session_id: str
    sector_id: Optional[str] = None
    subsector: Optional[str] = None
    # a company that is not listed: the name as the visitor gave it (shown on screen, labelled; never spoken)
    company_name: Optional[str] = None


@router.post("/voice/transcribe", summary="Local speech recognition: one utterance in, words and meaning out")
async def transcribe_voice(request: Request):
    """The kiosk posts one recorded utterance (webm/ogg/wav). Whisper runs on this machine; no cloud service.
    Returns the words, the intent (navigation, yes/no, or a company name) and, for a name, the resolved company."""
    import asyncio

    from app.services.local_speech import interpret, local_speech

    audio = await request.body()
    if not audio or len(audio) < 800:
        return {"text": "", "intent": "none", "query": "", "status": "none", "company": None, "candidates": []}
    if len(audio) > 6_000_000:
        raise HTTPException(status_code=413, detail="audio too long")
    mime = request.headers.get("content-type", "audio/webm")
    try:
        heard = await asyncio.get_running_loop().run_in_executor(None, local_speech.transcribe, audio, mime)
    except Exception as exc:  # noqa: BLE001
        logger.warning("local speech failed: %s", exc)
        raise HTTPException(status_code=503, detail="local speech recognition unavailable")
    out = voice_result(heard["text"])
    out.update(ms=heard["ms"], seconds=heard["seconds"])
    return out


def voice_result(text: str) -> Dict[str, Any]:
    """What was heard -> what was meant -> which company (one rule for local Whisper and online streaming)."""
    from app.services.local_speech import interpret

    meaning = interpret(text)
    out: Dict[str, Any] = dict(text=text, **meaning, status="none", company=None, candidates=[])
    if meaning["intent"] == "unclear":
        # greetings, fillers or noise: nothing that names a company - the kiosk asks the visitor to say it again
        out["status"] = "unclear"
        return out
    if meaning["intent"] == "company" and meaning["query"]:
        res = visitor_orchestrator.resolve_company(meaning["query"], "voice")
        out.update(status=res["status"], company=res.get("company"), candidates=res.get("candidates") or [])
        if not res.get("company") and not res.get("candidates"):
            # heard, but not as any listed name: offer the names that sound closest, for the visitor to confirm
            from app.services.local_speech import sounds_like

            out.update(status="sounds_like", candidates=sounds_like(meaning["query"]))
    return out


@router.websocket("/voice/stream")
async def voice_stream(ws: WebSocket):
    """Online voice: the kiosk streams its microphone here; Deepgram Nova-3 (key held by the server) returns partial
    and final transcripts; finals are resolved like the local path. Without DEEPGRAM_API_KEY it says so and closes."""
    from app.core.config import settings
    from app.services.deepgram_stream import relay

    # browsers do not apply CORS to WebSockets: a page from another site must not use the (metered) voice relay
    origin = ws.headers.get("origin")
    allowed = {o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()}
    if origin and origin not in allowed:
        await ws.close(code=1008)
        return
    await ws.accept()
    await relay(ws, voice_result)


@router.get("/voice/status", summary="Whether local speech recognition is ready on this machine")
async def voice_status():
    from app.services.local_speech import MODEL, local_speech

    from app.services.deepgram_stream import available

    return {"engine": "local-whisper", "model": MODEL, "ready": local_speech._model is not None, "error": local_speech.error,
            "stream": "deepgram-nova-3" if available() else None}


@router.get("/sectors", summary="Sectors and sub-sectors of the NEBULA content library (visitor sector picker)")
async def list_sectors():
    from app.services import sector_library

    return {"sectors": sector_library.catalogue()}


class VoiceWarmRequest(BaseModel):
    company_id: Optional[str] = None
    company_name: Optional[str] = None


@router.post("/voice/warm", summary="Record a visitor's own narration lines in the background before the presentation")
async def warm_visitor_voice(request: VoiceWarmRequest):
    """Round 15: called when a company is identified (confirmation screen) or a new name is given (sector choice). The
    lines that carry the visitor's name and business are recorded while they decide, so the presentation is ready
    without waiting for them. Returns at once."""
    return visitor_orchestrator.warm_visitor_voice(request.company_id, request.company_name)


@router.post(
    "/presentation/prepare",
    summary="Build the session's presentation from the master template (instant; asks for a sector when unknown)",
)
async def prepare_master_presentation(request: MasterPrepareRequest):
    from starlette.concurrency import run_in_threadpool

    try:
        # Round 15: preparation may record a visitor's own narration lines (a few seconds of the voice engine): it runs
        # on a worker thread so the server keeps answering every other screen and visitor meanwhile
        return await run_in_threadpool(visitor_orchestrator.prepare_master_presentation, request.session_id,
                                       request.sector_id, request.subsector, company_name=request.company_name)
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        logger.error("Master presentation failed: %s", exc, exc_info=True)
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
async def get_film_timeline(session_id: str, narration_only: bool = False):
    """Retrieve or generate the 14-scene cinematic film narration timeline."""
    # Final round: a visitor restored after a backend restart (the show recovers it from disk) has no live session; its
    # presentation comes from the saved copy, so the display PCs can still read (and complete) its narration
    try:
        pres = visitor_orchestrator.get_presentation_content(session_id)
    except FileNotFoundError:
        pres = None
    if not pres:
        if not visitor_orchestrator.get_session(session_id):
            raise HTTPException(status_code=404, detail="Session not found")
        raise HTTPException(status_code=404, detail="Presentation not ready for session")

    from app.services.film_timeline_service import film_timeline_service

    if pres.film_timeline:
        film_timeline_service.touch(pres)
        return film_timeline_service.narration_view(pres.film_timeline) if narration_only else pres.film_timeline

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
    "/contact",
    summary="Visitor contact form (single-screen kiosk): validated on the server and saved locally",
)
async def submit_contact(request: VisitorContactRequest):
    """'Let's Stay Connected' after the film on the single-screen kiosk. (On the exhibition's PC6 the form goes to
    /api/v1/show/contact, which also completes the visitor's journey.) One record per session."""
    try:
        record, created = lead_service.record_contact(request)
    except Exception as exc:  # noqa: BLE001
        logger.error("Contact not saved: %s", exc)
        raise HTTPException(status_code=500, detail="Your details could not be saved. Please try again.")
    return VisitorContactResponse(contact_id=record["id"], session_id=request.session_id, saved=True,
                                  duplicate=not created, completed=False, message="Thank you. Our team will be in touch.")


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
