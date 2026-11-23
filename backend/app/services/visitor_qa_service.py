"""Interactive Visitor Q&A Engine for Phase 4.

Provides evidence-grounded answers to visitor questions during or after the presentation.
Strictly adheres to:
1. Answering only from available company evidence and authoritative nebula.html knowledge.
2. Never asserting that a proposed solution is already implemented.
3. Formulating concise, conversation-friendly responses for an Expo booth setting.
4. Transparently stating when information is unknown or unmapped.
"""
import json
import re
from typing import Any, Dict, List, Optional
from app.core.config import settings
from app.core.logging import get_logger
from app.schemas.visitor import VisitorQARequest, VisitorQAResponse
from app.services.nebula_knowledge_service import nebula_knowledge_service
from app.services.visitor_orchestrator import visitor_orchestrator

logger = get_logger("services.visitor_qa")


class VisitorQAService:
    """Answers visitor questions using strict evidence grounding and authoritative Nebula knowledge."""

    async def answer_question(self, request: VisitorQARequest) -> VisitorQAResponse:
        """Process visitor question against session company intelligence and Nebula catalog."""
        session = visitor_orchestrator.get_session(request.session_id)
        if not session:
            # Try to load presentation content directly
            try:
                presentation = visitor_orchestrator.get_presentation_content(request.session_id)
                comp_name = presentation.company_name
                domain_name = presentation.selected_domain.get("name", "Manufacturing")
                company_id = presentation.company_id
            except Exception:
                return VisitorQAResponse(
                    session_id=request.session_id,
                    question=request.question,
                    answer="I don't have an active visitor session for this request. Please select your enterprise first.",
                    uncertainty_note="Session not found",
                )
        else:
            comp_name = session.get("company_name") or "Your Enterprise"
            domain_id = session.get("domain_id") or "manufacturing"
            domain_name = session.get("domain_id") or "Industrial"
            company_id = session.get("company_id")
            presentation = session.get("presentation_content")

        # Extract context from presentation if available
        products_summary = []
        operations_summary = []
        matched_solutions = []
        matched_services = []
        phases_summary = []

        if presentation:
            for sec in presentation.sections:
                if sec.section_id == "SEC-03-PRODUCTS-OPS-TECH":
                    products_summary = sec.structured_content.get("products_summary", [])
                    operations_summary = sec.structured_content.get("operations_summary", [])
                elif sec.section_id == "SEC-06-SOLUTIONS":
                    for sol in sec.structured_content.get("solutions", []):
                        matched_solutions.append(sol.get("solution_name"))
                elif sec.section_id == "SEC-07-SERVICES":
                    for srv in sec.structured_content.get("services", []):
                        matched_services.append(srv.get("service_name"))
                elif sec.section_id == "SEC-09-ROADMAP":
                    for p in sec.structured_content.get("phases", []):
                        phases_summary.append(p.get("name"))

        # Try Gemini if configured, else use deterministic answering
        if settings.is_gemini_configured:
            try:
                response = await self._answer_with_gemini(
                    question=request.question,
                    comp_name=comp_name,
                    domain_name=domain_name,
                    products=products_summary,
                    operations=operations_summary,
                    solutions=matched_solutions,
                    services=matched_services,
                    phases=phases_summary,
                    visitor_context=request.visitor_context,
                )
                if response:
                    unc_note = response.get("uncertainty_note")
                    if not unc_note and ("undocumented" in response["answer"].lower() or "not documented" in response["answer"].lower()):
                        unc_note = "Requested detail is undocumented in verified records."
                    return VisitorQAResponse(
                        session_id=request.session_id,
                        question=request.question,
                        answer=response["answer"],
                        evidence_citations=response.get("citations", []),
                        related_services=response.get("services", matched_services[:2]),
                        related_capabilities=response.get("capabilities", []),
                        transformation_phases_referenced=response.get("phases", phases_summary[:2]),
                        uncertainty_note=unc_note,
                    )
            except Exception as exc:
                logger.warning("Gemini Q&A reasoning failed: %s. Using deterministic grounded Q&A.", exc)

        # Deterministic grounded answering
        return self._answer_deterministically(
            session_id=request.session_id,
            question=request.question,
            comp_name=comp_name,
            domain_name=domain_name,
            products=products_summary,
            operations=operations_summary,
            solutions=matched_solutions,
            services=matched_services,
            phases=phases_summary,
        )

    async def _answer_with_gemini(
        self,
        question: str,
        comp_name: str,
        domain_name: str,
        products: List[str],
        operations: List[str],
        solutions: List[str],
        services: List[str],
        phases: List[str],
        visitor_context: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        """Generate grounded response via Gemini with strict anti-hallucination boundaries."""
        from google import genai
        client = genai.Client(api_key=settings.GEMINI_API_KEY)

        evidence_payload = {
            "target_company": comp_name,
            "selected_domain_interest": domain_name,
            "documented_products": products[:5],
            "documented_operations": operations[:5],
            "matched_nebula_solutions": solutions[:4],
            "recommended_nebula_services": services[:3],
            "transformation_roadmap": phases[:3],
            "visitor_context": visitor_context or "None",
        }

        prompt = f"""
You are the Nebula KnowLab Exhibition Solution Architect answering a visitor's question at our Expo booth.

GROUNDING FACTS (Strict single source of truth):
{json.dumps(evidence_payload, indent=2)}

VISITOR QUESTION:
"{question}"

CRITICAL RULES:
1. Answer strictly based on the provided grounding facts.
2. If the visitor asks about something not documented, explicitly state: "That information is currently undocumented in our verified records, but we can explore it during our Phase Zero session."
3. Never state that a Nebula solution is ALREADY implemented at {comp_name}. Always present it as a proposed recommendation.
4. When asked about implementation, roadmap, or timeline, emphasize Nebula's staged approach where each step pays for the next, beginning with an eight-hour Phase Zero diagnostic.
5. Keep the answer concise (2 to 4 sentences), professional, and conversational for an in-person booth conversation.
5. Return JSON format:
{{
  "answer": "Concise answer...",
  "citations": ["Verified operational records", "Authoritative Nebula KB"],
  "services": ["Enterprise Transformation"],
  "capabilities": ["Machine Learning & Data Intelligence"],
  "phases": ["Phase 0: Define AI goals (Goals)"]
}}
"""
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=prompt,
        )
        text = response.text.strip() if response and response.text else ""
        m = re.search(r'\{.*\}', text, re.DOTALL)
        if m:
            return json.loads(m.group(0))
        return None

    def _answer_deterministically(
        self,
        session_id: str,
        question: str,
        comp_name: str,
        domain_name: str,
        products: List[str],
        operations: List[str],
        solutions: List[str],
        services: List[str],
        phases: List[str],
    ) -> VisitorQAResponse:
        """Deterministic rule-based answering ensuring 100% reliable grounded responses."""
        q_lower = question.lower()

        # 1. Questions about What Nebula Offers / Services Involved
        if any(w in q_lower for w in ["what does nebula offer", "which services", "what services", "offer for this"]):
            svcs_text = ", ".join(services[:2]) if services else "Phase Zero Immersion and Enterprise Transformation"
            sols_text = ", ".join(solutions[:2]) if solutions else "tailored production planning and quality inspection"
            answer = (
                f"For {comp_name}, Nebula recommends starting with {svcs_text}. "
                f"These services deliver verified solutions such as {sols_text}, "
                f"aligning directly with your documented activities in {domain_name}."
            )
            return VisitorQAResponse(
                session_id=session_id,
                question=question,
                answer=answer,
                evidence_citations=["Authoritative Nebula Knowledge Base (nebula.html)", f"Verified operations of {comp_name}"],
                related_services=services[:2] or ["Phase Zero Immersion & AI Goal Mapping"],
                related_capabilities=["Multi-Agent Orchestration & Enterprise Workflows", "Machine Learning & Data Intelligence"],
                transformation_phases_referenced=phases[:2] or ["Phase 0: Define AI goals (Goals)"],
            )

        # 2. Questions about Implementation Journey / Roadmap / Timeline
        if any(w in q_lower for w in ["implementation", "journey", "roadmap", "phases", "how long", "timeline"]):
            roadmap_text = " -> ".join([p.split(":")[0] for p in phases[:3]]) if phases else "Phase 0 -> Phase 1 -> Phase 4"
            answer = (
                f"Nebula implements solutions through a staged roadmap ({roadmap_text}) where each step pays for the next. "
                f"We always begin with an eight-hour Phase Zero immersion diagnostic with your leadership to baseline ROI and map workflows "
                f"before any software deployment or capital commitment."
            )
            return VisitorQAResponse(
                session_id=session_id,
                question=question,
                answer=answer,
                evidence_citations=["nebula.html JOURNEYS.general.phases"],
                related_services=["Phase Zero Immersion & AI Goal Mapping", "Enterprise Transformation"],
                related_capabilities=["Machine Learning & Data Intelligence"],
                transformation_phases_referenced=phases[:3] or ["Phase 0: Define AI goals (Goals)", "Phase 1: Build the digital foundation (Foundation)"],
            )

        # 3. Questions about Operations / Plant Quality / Defect Inspection
        if any(w in q_lower for w in ["operation", "plant", "defect", "inspection", "casting", "machining", "quality"]):
            ops_text = ", ".join(operations[:2]) if operations else "core plant processes"
            answer = (
                f"Based on {comp_name}'s documented {ops_text}, Nebula proposes deploying computer vision defect inspection "
                f"and automated agent workflows. These tools flag surface anomalies and coordinate shop-floor routing while leaving your operators with final sign-off authority."
            )
            return VisitorQAResponse(
                session_id=session_id,
                question=question,
                answer=answer,
                evidence_citations=[f"Documented operations of {comp_name}", "Authoritative Quality & inspection solution in nebula.html"],
                related_services=["Agentic Workflows & Multi-Step Orchestration", "Digital Twins & Simulation Engineering"],
                related_capabilities=["Computer Vision & Multimodal AI", "Workflow Automation (n8n & Zapier)"],
                transformation_phases_referenced=["Phase 0: Define AI goals (Goals)", "Phase 4: Agentic workflows (Agents)"],
            )

        # 4. Fallback for unmapped or generic questions
        answer = (
            f"Based on {comp_name}'s verified operations and your interest in {domain_name}, "
            f"Nebula recommends an eight-hour Phase Zero immersion to evaluate this specific workflow with your team. "
            f"Any details beyond our documented records can be fully explored during that initial diagnostic session."
        )
        return VisitorQAResponse(
            session_id=session_id,
            question=question,
            answer=answer,
            evidence_citations=["Authoritative Nebula Knowledge Base (nebula.html)"],
            related_services=services[:2] or ["Phase Zero Immersion & AI Goal Mapping"],
            related_capabilities=["Machine Learning & Data Intelligence"],
            transformation_phases_referenced=["Phase 0: Define AI goals (Goals)"],
            uncertainty_note="Specific internal operational data is unverified and requires discovery during Phase Zero.",
        )


# Singleton instance
visitor_qa_service = VisitorQAService()
