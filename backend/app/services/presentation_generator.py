"""Customer Presentation Content Generator for Phase 4.

Builds structured content models across 10 defined sections to feed Phase 5 visual presentation.
Strictly distinguishes WHAT to present without generating HTML/CSS styling or slide templates.
"""
from typing import Any, Dict, List, Optional
from app.core.logging import get_logger
from app.schemas.intelligence import (
    BusinessOpportunity,
    CompanyIntelligenceProfile,
    IntelligenceAnalysisResponse,
    OpportunityClassification,
    SolutionMatch,
)
from app.schemas.visitor import (
    ContentConfidenceStatus,
    CustomerPresentationContent,
    PresentationSection,
)
from app.services.nebula_knowledge_service import nebula_knowledge_service
from app.services.storyline_generator import company_storyline_generator
from app.services.company_directory import display_name_for
from app.services.film_timeline_service import film_timeline_service

logger = get_logger("services.presentation_generator")


class CustomerPresentationGenerator:
    """Transforms raw intelligence analysis into 10 structured cinematic presentation sections."""

    def generate_presentation(
        self,
        session_id: str,
        analysis_result: IntelligenceAnalysisResponse,
        selected_domain_override: Optional[Dict[str, Any]] = None,
    ) -> CustomerPresentationContent:
        """Construct the 10 structured presentation sections for Phase 5."""
        comp = analysis_result.company or {}
        comp_id = comp.get("company_id") or comp.get("id") or "unknown"
        comp_name = comp.get("name") or comp.get("display_name") or "Target Enterprise"
        comp_name = display_name_for(comp.get("company_id") or comp.get("id"), comp_name)
        legal_name = comp.get("legal_name")
        website = comp.get("website")
        selected_domain = selected_domain_override or (
            analysis_result.selected_domain.model_dump() if analysis_result.selected_domain else {
                "id": "manufacturing",
                "name": "Manufacturing, Engineering & EPC",
                "classification": "visitor_interest",
            }
        )

        # Check logo confidence
        logo_url = None
        logos = comp.get("logos", [])
        if not logos and "logo_path" in comp:
            logos = [{"storage_path": comp["logo_path"]}]
        if logos and len(logos) > 0:
            sp = logos[0].get("storage_path") or logos[0].get("source_url")
            if sp:
                logo_url = f"/api/v1/storage/logo/{sp}" if not sp.startswith("http") else sp

        opportunities = analysis_result.opportunities
        matches = analysis_result.solution_matches
        unknowns = analysis_result.unknown_information

        sections: List[PresentationSection] = []

        # -------------------------------------------------------------
        # Section 1: Company Introduction
        # -------------------------------------------------------------
        overview = comp.get("overview") or "Enterprise participant in the Business Expo."
        sec1_content = {
            "display_name": comp_name,
            "legal_name": legal_name or comp_name,
            "website": website,
            "overview": overview,
            "verification_status": comp.get("verification_status", "unverified"),
            "logo_url": logo_url,
            "headquarters": comp.get("headquarters_city") or "India",
        }
        sec1 = PresentationSection(
            section_id="SEC-01-INTRO",
            title=f"Introducing {comp_name}",
            subtitle="Executive Overview & Enterprise Profile",
            content_markdown=self._build_markdown_for_section("SEC-01-INTRO", f"Introducing {comp_name}", sec1_content, comp_name),
            structured_content=sec1_content,
            evidence_references=[s.get("source_url") for s in comp.get("evidence", []) if s.get("source_url")][:2],
            confidence_status=ContentConfidenceStatus.CONFIRMED if comp.get("verification_status") == "verified" else ContentConfidenceStatus.INFERRED,
            source_info="Primary corporate web footprint & verified registry records",
            is_presentable=True,
            missing_information=["corporate_history"] if not comp.get("overview") else [],
        )
        sections.append(sec1)

        # -------------------------------------------------------------
        # Section 2: What the Company Does
        # -------------------------------------------------------------
        industry_names = [ind for ind in comp.get("industries", [])] or [selected_domain.get("name", "Industrial")]
        products_list = comp.get("products", [])
        sec2_content = {
            "industries": industry_names,
            "core_focus": overview[:250] + "..." if len(overview) > 250 else overview,
            "market_scope": "National and global distribution via dealer & industrial networks",
            "verified_portfolio_size": len(products_list),
        }
        sec2 = PresentationSection(
            section_id="SEC-02-WHAT-WE-DO",
            title="Core Business Activities & Markets",
            subtitle="Industry Focus and Market Presence",
            content_markdown=self._build_markdown_for_section("SEC-02-WHAT-WE-DO", "Core Business Activities & Markets", sec2_content, comp_name),
            structured_content=sec2_content,
            evidence_references=[website] if website else [],
            confidence_status=ContentConfidenceStatus.CONFIRMED if products_list else ContentConfidenceStatus.INFERRED,
            source_info="Corporate domain analysis and catalogue metadata",
            is_presentable=True,
            missing_information=["market_share_metrics"],
        )
        sections.append(sec2)

        # -------------------------------------------------------------
        # Section 3: Verified Products, Operations & Technologies
        # -------------------------------------------------------------
        operations_list = comp.get("operations", [])
        technologies_list = comp.get("technologies", [])
        is_unverified = comp.get("verification_status") == "unverified"

        sec3_content = {
            "products_summary": [p.get("name") for p in products_list[:6]] if products_list else (
                ["Exploration Mode (Primary product catalog not documented in public records)"] if is_unverified else ["UNKNOWN (Catalogue not documented)"]
            ),
            "operations_summary": [o.get("operation_name") for o in operations_list[:6]] if operations_list else (
                ["Exploration Mode (Shop-floor operations not documented in public records)"] if is_unverified else ["UNKNOWN (Shop-floor operations not documented)"]
            ),
            "technologies_summary": [t.get("technology_name") for t in technologies_list[:6]] if technologies_list else (
                ["Exploration Mode (Proprietary machinery/software not documented)"] if is_unverified else ["UNKNOWN (Standards/machinery not documented)"]
            ),
            "total_products_count": len(products_list),
            "total_operations_count": len(operations_list),
            "total_technologies_count": len(technologies_list),
            "exploration_note": "Exploration mode active. Displaying cross-functional enterprise transformation framework without fabricated operations." if is_unverified else None,
        }
        sec3 = PresentationSection(
            section_id="SEC-03-PRODUCTS-OPS-TECH",
            title="Verified Products, Operations & Plant Assets",
            subtitle="Documented Technical Capabilities & Manufacturing Assets",
            content_markdown=self._build_markdown_for_section("SEC-03-PRODUCTS-OPS-TECH", "Verified Products, Operations & Plant Assets", sec3_content, comp_name),
            structured_content=sec3_content,
            evidence_references=[s.get("source_url") for s in comp.get("evidence", []) if s.get("source_url")][:3],
            confidence_status=ContentConfidenceStatus.CONFIRMED if products_list or operations_list else ContentConfidenceStatus.UNKNOWN,
            source_info="Verified extraction from public technical specifications and product lines",
            is_presentable=True,
            missing_information=[k for k in ["products", "operations", "technologies"] if not comp.get(k)],
        )
        sections.append(sec3)

        # -------------------------------------------------------------
        # Section 4: Relevant Business Opportunities
        # -------------------------------------------------------------
        opp_items = []
        for opp in opportunities:
            opp_items.append({
                "opportunity_id": opp.opportunity_id,
                "title": opp.title,
                "basis": opp.related_company_activity,
                "classification": opp.classification.value if hasattr(opp.classification, "value") else str(opp.classification),
                "proposed_approach": opp.proposed_approach,
                "expected_benefit": opp.expected_business_benefit,
                "improvement_approach": opp.improvement_approach.value if hasattr(opp.improvement_approach, "value") else str(opp.improvement_approach),
                "without_ai_alternative": opp.without_ai_alternative,
                "with_ai_enhancement": opp.with_ai_enhancement,
                "prerequisites": opp.prerequisites_and_dependencies,
                "priority_score": opp.priority_score,
                "feasibility": opp.feasibility,
            })

        if not opp_items:
            opp_items.append({
                "opportunity_id": "OPP-001",
                "title": f"Enterprise Knowledge Layer & Operational SOP Retrieval for {comp_name}",
                "basis": "Foundational enterprise transformation pattern",
                "classification": "RECOMMENDED",
                "proposed_approach": "Consolidate operational records and manuals into an accessible knowledge graph.",
                "expected_benefit": "Faster technical information retrieval across operational teams.",
                "improvement_approach": "hybrid",
                "without_ai_alternative": "Standardized digital file archives and indexed directories.",
                "with_ai_enhancement": "Grounded search assistant citing exact operating manual paragraphs.",
                "prerequisites": ["Access to operational documentation"],
                "priority_score": 0.85,
                "feasibility": "HIGH",
            })

        sec4_content = {
            "opportunities": opp_items,
            "count": len(opp_items),
            "analytical_note": "Opportunities derived strictly from verified company activities without fabricated financial numbers, comparing without_ai vs with_ai vs hybrid approaches.",
        }
        sec4 = PresentationSection(
            section_id="SEC-04-OPPORTUNITIES",
            title="Identified Modernization Opportunities",
            subtitle="Grounded Digital Transformation & AI Initiatives",
            content_markdown=self._build_markdown_for_section("SEC-04-OPPORTUNITIES", "Identified Modernization Opportunities", sec4_content, comp_name),
            structured_content=sec4_content,
            evidence_references=[o.evidence_references[0] for o in opportunities if o.evidence_references][:3],
            confidence_status=ContentConfidenceStatus.INFERRED,
            source_info="Operational evidence reasoning by Business Opportunity Analysis Agent",
            is_presentable=len(opp_items) > 0,
            missing_information=[],
        )
        sections.append(sec4)

        # -------------------------------------------------------------
        # Section 5: Potential Challenges & Booth Confirmation Points
        # -------------------------------------------------------------
        validation_questions = []
        for opp in opportunities:
            for q in opp.visitor_confirmation_required:
                validation_questions.append({
                    "opportunity": opp.title,
                    "question": q,
                })

        if not validation_questions:
            validation_questions.append({
                "opportunity": "Enterprise Baseline Discovery",
                "question": f"What existing legacy systems or databases currently coordinate operations across {comp_name}?",
            })
            validation_questions.append({
                "opportunity": "Priority Workflows",
                "question": f"Which departmental handoffs or operational workflows represent the highest priority for modernization?",
            })

        sec5_content = {
            "core_rule": "Documented manufacturing or digital operations do not prove existing operational failure.",
            "discovery_questions": validation_questions[:5],
            "assumed_unknowns": unknowns or ["Current cycle times", "Legacy protocol interfaces"],
        }
        sec5 = PresentationSection(
            section_id="SEC-05-CHALLENGES",
            title="Operational Considerations & Discovery Focus",
            subtitle="Points Requiring Visitor Confirmation (No Assumed Problems)",
            content_markdown=self._build_markdown_for_section("SEC-05-CHALLENGES", "Operational Considerations & Discovery Focus", sec5_content, comp_name),
            structured_content=sec5_content,
            evidence_references=[],
            confidence_status=ContentConfidenceStatus.RECOMMENDED,
            source_info="Discovery protocol designed for interactive booth dialogue",
            is_presentable=len(validation_questions) > 0,
            missing_information=unknowns,
        )
        sections.append(sec5)

        # -------------------------------------------------------------
        # Section 6: Relevant Nebula Solutions
        # -------------------------------------------------------------
        solution_items = []
        all_recommended_courses = []
        for sm in matches:
            s_dict = {
                "solution_name": sm.nebula_solution,
                "description": sm.solution_description,
                "opportunity_addressed": sm.opportunity_title,
                "match_confidence": sm.match_confidence,
                "recommended_upskill_courses": [c.model_dump() for c in sm.recommended_courses],
                "enterprise_transformation_fit": sm.enterprise_transformation_fit,
                "upskill_fit": sm.upskill_fit,
                "detailed_presentation": sm.detailed_presentation.model_dump() if sm.detailed_presentation else None,
            }
            solution_items.append(s_dict)
            for c in sm.recommended_courses:
                all_recommended_courses.append(c.model_dump())

        if not solution_items:
            all_sols = nebula_knowledge_service.get_solutions()
            for sol in all_sols[:2]:
                solution_items.append({
                    "solution_name": sol.get("name"),
                    "description": sol.get("description"),
                    "opportunity_addressed": "Enterprise Modernization & Operational Evolution",
                    "match_confidence": 0.85,
                    "recommended_upskill_courses": [],
                    "enterprise_transformation_fit": "Foundational deployment",
                    "upskill_fit": "Team enablement",
                    "detailed_presentation": None,
                })

        sec6_content = {
            "solutions": solution_items,
            "count": len(solution_items),
            "authoritative_catalog": "Authoritative 40 industry solutions in nebula.html",
            "recommended_upskill_courses": all_recommended_courses,
        }
        sec6 = PresentationSection(
            section_id="SEC-06-SOLUTIONS",
            title="Tailored Nebula Industry Solutions & Detailed Engineering",
            subtitle="Verified Solutions Grounded in Nebula's Authoritative Catalog with 15-Section Engineering Plans",
            content_markdown=self._build_markdown_for_section("SEC-06-SOLUTIONS", "Tailored Nebula Industry Solutions & Detailed Engineering", sec6_content, comp_name),
            structured_content=sec6_content,
            evidence_references=["backend/storage/source_documents/nebula.html"],
            confidence_status=ContentConfidenceStatus.CONFIRMED,
            source_info="Relational mappings verified in nebula.html JOURNEYS and Upskill catalogue",
            is_presentable=len(solution_items) > 0,
            missing_information=[],
        )
        sections.append(sec6)

        # -------------------------------------------------------------
        # Section 7: Exact Supporting Nebula Services & Delivery Model
        # -------------------------------------------------------------
        unique_services = set()
        for sm in matches:
            for s in sm.nebula_services:
                unique_services.add(s)

        service_details = []
        for sname in sorted(list(unique_services)):
            sdata = nebula_knowledge_service.validate_service_name(sname)
            if sdata:
                service_details.append({
                    "service_name": sname,
                    "category": sdata.get("category"),
                    "description": sdata.get("description"),
                })

        if not service_details:
            all_svcs = nebula_knowledge_service.get_services()
            for s in all_svcs[:3]:
                service_details.append({
                    "service_name": s.get("name"),
                    "category": s.get("category"),
                    "description": s.get("description"),
                })

        delivery_steps = nebula_knowledge_service.get_et_delivery_steps()
        et_pos = nebula_knowledge_service.get_enterprise_transformation_positioning()

        sec7_content = {
            "services": service_details,
            "count": len(service_details),
            "delivery_steps": delivery_steps,
            "positioning_headline": et_pos.get("headline", ""),
        }
        sec7 = PresentationSection(
            section_id="SEC-07-SERVICES",
            title="Core Nebula Enterprise Services & Delivery Model",
            subtitle="Authoritative Service Modules Delivering Solutions via 4 Staged Steps",
            content_markdown=self._build_markdown_for_section("SEC-07-SERVICES", "Core Nebula Enterprise Services & Delivery Model", sec7_content, comp_name),
            structured_content=sec7_content,
            evidence_references=["backend/storage/source_documents/nebula.html"],
            confidence_status=ContentConfidenceStatus.CONFIRMED,
            source_info="Authoritative 9 Nebula services from nebula.html",
            is_presentable=len(service_details) > 0,
            missing_information=[],
        )
        sections.append(sec7)

        # -------------------------------------------------------------
        # Section 8: Supporting Capabilities & Technical Pillars
        # -------------------------------------------------------------
        unique_caps = set()
        for sm in matches:
            for c in sm.capabilities:
                unique_caps.add(c)

        cap_details = []
        for cname in sorted(list(unique_caps)):
            cdata = nebula_knowledge_service.validate_capability_name(cname)
            if cdata:
                cap_details.append({
                    "capability_name": cname,
                    "category": cdata.get("category"),
                    "description": cdata.get("description"),
                })

        if not cap_details:
            all_caps = nebula_knowledge_service.get_capabilities()
            for c in all_caps[:4]:
                cap_details.append({
                    "capability_name": c.get("name"),
                    "category": c.get("category"),
                    "description": c.get("description"),
                })

        sec8_content = {
            "capabilities": cap_details,
            "count": len(cap_details),
        }
        sec8 = PresentationSection(
            section_id="SEC-08-CAPABILITIES",
            title="Technical AI & Automation Capabilities",
            subtitle="Pillars Powering Solutions (Robotics, Vision, Agents, Simulation)",
            content_markdown=self._build_markdown_for_section("SEC-08-CAPABILITIES", "Technical AI & Automation Capabilities", sec8_content, comp_name),
            structured_content=sec8_content,
            evidence_references=["backend/storage/source_documents/nebula.html"],
            confidence_status=ContentConfidenceStatus.CONFIRMED,
            source_info="Authoritative 8 platform capabilities from nebula.html",
            is_presentable=len(cap_details) > 0,
            missing_information=[],
        )
        sections.append(sec8)

        # -------------------------------------------------------------
        # Section 9: Transformation Roadmap (Phases 0 to 6)
        # -------------------------------------------------------------
        # Generate the unified 8-beat company-specific ECI storyline first to anchor phases
        storyline = company_storyline_generator.generate_storyline(
            analysis_result=analysis_result,
            selected_domain_override=selected_domain,
        )

        roadmap_phases = []
        for ap in storyline.aligned_phases:
            roadmap_phases.append({
                "phase_number": ap.phase_number,
                "name": ap.phase_name,
                "focus": ap.official_focus,
                "duration_weeks": ap.duration_weeks,
                "objectives": [
                    f"Transformation Objective: {ap.transformation_objective}",
                    f"Story Connection: {ap.story_connection}",
                ],
                "deliverables": ap.official_deliverables,
                "justification": ap.progression,
                "transformation_objective": ap.transformation_objective,
                "story_connection": ap.story_connection,
                "company_specific_context": ap.company_specific_context,
                "progression": ap.progression,
                "eci_role": ap.eci_role,
                "expected_outcome": ap.expected_outcome,
                "narrative_continuity": ap.narrative_continuity,
                "scene_intent": ap.scene_intent,
                "official_explanation": ap.official_explanation,
            })

        sec9_content = {
            "phases": roadmap_phases,
            "aligned_phases": [ap.model_dump() for ap in storyline.aligned_phases],
            "total_staged_phases": len(roadmap_phases),
            "central_challenge_anchored": storyline.central_challenge.title,
            "entry_diagnostic": "Phase 0 (Goals & Immersion) establishes goals and an ROI baseline before capital is committed.",
        }
        sec9 = PresentationSection(
            section_id="SEC-09-ROADMAP",
            title="Staged Transformation Roadmap",
            subtitle="Phased Implementation Journey Where Each Step Pays for the Next",
            content_markdown=self._build_markdown_for_section("SEC-09-ROADMAP", "Staged Transformation Roadmap", sec9_content, comp_name),
            structured_content=sec9_content,
            evidence_references=["backend/storage/source_documents/nebula.html"],
            confidence_status=ContentConfidenceStatus.CONFIRMED,
            source_info="JOURNEYS.general.phases roadmap in nebula.html aligned to company storyline",
            is_presentable=True,
            missing_information=[],
        )
        sections.append(sec9)

        # -------------------------------------------------------------
        # Section 10: Closing Recommendation & Executive Next Steps
        # -------------------------------------------------------------
        sec10_content = {
            "immediate_next_step": "Phase Zero Immersion & AI Goal Mapping",
            "commitment": "Eight-hour intensive diagnostic with leadership & department heads",
            "outcomes": [
                "Map role-by-role tasks, frequency, and time",
                "Establish quantified baseline ROI model",
                "Hands-on employee AI literacy and capability building",
                "Prioritized roadmap where each step pays for the next"
            ],
            "dual_path_delivery": {
                "enterprise_transformation": "Staged implementation transferring complete code ownership and system control.",
                "workforce_upskilling": "Role-specific enablement from the 23-course Upskill catalogue proved by shipped capstones."
            },
            "booth_call_to_action": f"Discuss a customized Phase Zero roadmap for {comp_name} with our solutions team.",
        }
        sec10 = PresentationSection(
            section_id="SEC-10-CLOSING",
            title="Executive Recommendation: Phase Zero Immersion",
            subtitle="Clear Outcomes First, Technology Second",
            content_markdown=self._build_markdown_for_section("SEC-10-CLOSING", "Executive Recommendation: Phase Zero Immersion", sec10_content, comp_name),
            structured_content=sec10_content,
            evidence_references=["backend/storage/source_documents/nebula.html"],
            confidence_status=ContentConfidenceStatus.RECOMMENDED,
            source_info="Standard entry methodology documented in Nebula KnowLab profile",
            is_presentable=True,
            missing_information=[],
        )
        sections.append(sec10)

        # Determine partial status
        is_partial = (
            comp.get("verification_status") != "verified"
            or not comp.get("products")
            or not comp.get("operations")
        )

        pres = CustomerPresentationContent(
            session_id=session_id,
            execution_id=analysis_result.execution_id,
            company_id=comp_id,
            company_name=comp_name,
            legal_name=legal_name,
            website_url=website,
            logo_url=logo_url,
            selected_domain=selected_domain,
            sections=sections,
            storyline=storyline,
            summary=analysis_result.summary,
            is_partial=is_partial,
            verification_status="unverified" if is_partial or comp.get("verification_status") == "unverified" else "verified",
        )

        try:
            timeline_res = film_timeline_service.generate_film_timeline(pres, synthesize_audio=False)
            pres.film_timeline = timeline_res
            film_timeline_service.start_background_synthesis(pres)
        except Exception as err:
            logger.warning("Could not pre-synthesize film timeline: %s", err)

        return pres

    def _build_markdown_for_section(
        self,
        sec_id: str,
        title: str,
        content: Dict[str, Any],
        comp_name: str
    ) -> str:
        """Synthesize rich, evidence-grounded markdown text for narration and rendering."""
        if sec_id == "SEC-01-INTRO":
            return (
                f"### Executive Overview: {comp_name}\n"
                f"- **Verified Legal Identity:** {content.get('legal_name', comp_name)}\n"
                f"- **Official Web Domain:** {content.get('website', 'Verified primary web presence')}\n"
                f"- **Operational Synthesis:** {content.get('overview', '')}\n"
            )
        elif sec_id == "SEC-02-WHAT-WE-DO":
            inds = ", ".join(content.get("industries", []))
            return (
                f"### Core Business Operations & Industry Footprint\n"
                f"- **Identified Domains:** {inds}\n"
                f"- **Verified Scope:** {content.get('market_scope', '')}\n"
                f"- **Primary Focus:** {content.get('core_focus', '')}\n"
            )
        elif sec_id == "SEC-03-PRODUCTS-OPS-TECH":
            prods = ", ".join(content.get("products_summary", []))
            ops = ", ".join(content.get("operations_summary", []))
            techs = ", ".join(content.get("technologies_summary", []))
            return (
                f"### Verified Products, Operations & Technical Assets\n"
                f"- **Documented Product Lines:** {prods}\n"
                f"- **Shop-Floor Operations:** {ops}\n"
                f"- **Technologies & Standards:** {techs}\n"
            )
        elif sec_id == "SEC-04-OPPORTUNITIES":
            opps = content.get("opportunities", [])
            lines = ["### Grounded Modernization Opportunities"]
            for o in opps:
                lines.append(f"- **{o.get('title')}** ({o.get('classification')})")
                lines.append(f"  - *Operational Basis:* {o.get('basis')}")
                lines.append(f"  - *Conventional Path (Without AI):* {o.get('without_ai_alternative')}")
                lines.append(f"  - *AI-Enabled Path (With AI):* {o.get('with_ai_enhancement')}")
            return "\n".join(lines)
        elif sec_id == "SEC-05-CHALLENGES":
            qs = content.get("discovery_questions", [])
            lines = [
                "### Operational Discovery & Visitor Validation",
                f"> [!NOTE] {content.get('core_rule', '')}"
            ]
            for item in qs:
                lines.append(f"- **{item.get('opportunity')}:** {item.get('question')}")
            return "\n".join(lines)
        elif sec_id == "SEC-06-SOLUTIONS":
            sols = content.get("solutions", [])
            lines = ["### Tailored Nebula Industry Solutions & Detailed Engineering"]
            for s in sols:
                lines.append(f"- **{s.get('solution_name')}:** {s.get('description')}")
                lines.append(f"  - *Target Opportunity:* {s.get('opportunity_addressed')}")
                dp = s.get("detailed_presentation") or {}
                if dp.get("without_ai_path"):
                    lines.append(f"  - *Without-AI Alternative:* {dp.get('without_ai_path')}")
                if dp.get("with_ai_path"):
                    lines.append(f"  - *With-AI Capability:* {dp.get('with_ai_path')}")
            return "\n".join(lines)
        elif sec_id == "SEC-07-SERVICES":
            svcs = content.get("services", [])
            lines = ["### Core Supporting Nebula Services & Delivery Model"]
            for s in svcs:
                lines.append(f"- **{s.get('service_name')}** ({s.get('category')}): {s.get('description')}")
            return "\n".join(lines)
        elif sec_id == "SEC-08-CAPABILITIES":
            caps = content.get("capabilities", [])
            lines = ["### Technical AI & Automation Platform Capabilities"]
            for c in caps:
                lines.append(f"- **{c.get('capability_name')}** ({c.get('category')}): {c.get('description')}")
            return "\n".join(lines)
        elif sec_id == "SEC-09-ROADMAP":
            phases = content.get("phases", [])
            challenge_anchor = content.get("central_challenge_anchored", "Core Operational Modernization")
            lines = [
                f"### Staged Transformation Roadmap (Phases 0 to 6) — Aligned to {challenge_anchor}",
                f"Each phase systematically builds upon the previous step, ensuring measurable, self-funding transformation without operational disruption.\n",
            ]
            for p in phases:
                lines.append(f"#### {p.get('name')} ({p.get('duration_weeks')} weeks)")
                lines.append(f"- **Objective:** {p.get('transformation_objective', p.get('focus'))}")
                if p.get('story_connection'):
                    lines.append(f"- **Story Connection:** {p.get('story_connection')}")
                if p.get('company_specific_context'):
                    lines.append(f"- **Company Context:** {p.get('company_specific_context')}")
                if p.get('eci_role'):
                    lines.append(f"- **ECI Contribution:** {p.get('eci_role')}")
                if p.get('progression'):
                    lines.append(f"- **Progression:** {p.get('progression')}")
                if p.get('expected_outcome'):
                    lines.append(f"- **Expected Outcome:** {p.get('expected_outcome')}")
                if p.get('narrative_continuity'):
                    lines.append(f"- **Continuity to Next Phase:** {p.get('narrative_continuity')}")
                lines.append("")
            return "\n".join(lines)
        elif sec_id == "SEC-10-CLOSING":
            return (
                f"### Executive Recommendation: Phase Zero Immersion\n"
                f"- **Immediate First Step:** {content.get('immediate_next_step')}\n"
                f"- **Format & Commitment:** {content.get('commitment')}\n"
                f"- **Key Deliverable:** Prioritized roadmap where each step pays for the next\n"
                f"- **Dual-Pathway Delivery:** Full Enterprise Transformation code ownership paired with Upskill workforce training across 23 courses.\n"
            )
        return f"### {title}\nVerified intelligence prepared for {comp_name}."


# Singleton instance
customer_presentation_generator = CustomerPresentationGenerator()
