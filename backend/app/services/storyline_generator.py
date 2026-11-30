"""Company-Specific ECI Storyline Generator for Phase 4 / Phase 5.

Transforms verified company intelligence into a cohesive, 8-beat cinematic
narrative inspired by industrial ECI reference experiences.

Ensures:
1. The single central challenge identified by intelligence anchors the entire storyline.
2. ECI (Enterprise Chat Interface) is introduced as the purposeful intelligence layer.
3. Scenarios are genuinely company-specific and connected to verified operational assets.
4. Narrative progresses logically through 8 chronological beats.
5. Generates concrete cinematic scene cues (camera movements, animation events, HUD interactions, data flows).
6. Resilient fallback for unverified enterprises with clear illustrative qualification.
"""
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.core.logging import get_logger
from app.schemas.intelligence import (
    BusinessOpportunity,
    IntelligenceAnalysisResponse,
    OpportunityClassification,
    SolutionMatch,
)
from app.schemas.storyline import (
    AlignedTransformationPhase,
    CentralChallenge,
    ChallengeEvidence,
    CinematicSceneCue,
    CompanyContext,
    CompanySpecificScenario,
    ECIRole,
    ECIStoryline,
    NarrativeBeatType,
    StoryNarrativeBeat,
)
from app.services.nebula_knowledge_service import nebula_knowledge_service

logger = get_logger("services.storyline_generator")


class CompanyStorylineGenerator:
    """Generates structured, coherent, company-specific ECI storylines from company intelligence."""

    def generate_storyline(
        self,
        analysis_result: IntelligenceAnalysisResponse,
        selected_domain_override: Optional[Dict[str, Any]] = None,
    ) -> ECIStoryline:
        """Construct the complete 8-beat company-specific ECI transformation storyline."""
        comp = analysis_result.company or {}
        comp_id = comp.get("company_id") or comp.get("id") or "unknown"
        comp_name = comp.get("name") or comp.get("display_name") or "Target Enterprise"
        legal_name = comp.get("legal_name") or comp_name
        overview = comp.get("overview") or f"{comp_name} enterprise operations."
        verification_status = comp.get("verification_status", "unverified")
        is_verified = (verification_status == "verified")

        # Resolve domain
        domain_dict = selected_domain_override or (
            analysis_result.selected_domain.model_dump()
            if analysis_result.selected_domain
            else {
                "id": "manufacturing",
                "name": "Manufacturing, Engineering & EPC",
                "classification": "visitor_interest",
            }
        )
        domain_name = domain_dict.get("name", "Manufacturing, Engineering & EPC")

        # Extract verified operating assets
        raw_prods = comp.get("products", [])
        verified_products = [
            p.get("name") if isinstance(p, dict) else str(p)
            for p in raw_prods
            if (p.get("name") if isinstance(p, dict) else str(p))
        ]
        raw_ops = comp.get("operations", [])
        verified_operations = [
            o.get("operation_name") if isinstance(o, dict) else str(o)
            for o in raw_ops
            if (o.get("operation_name") if isinstance(o, dict) else str(o))
        ]
        raw_techs = comp.get("technologies", [])
        verified_technologies = [
            t.get("technology_name") if isinstance(t, dict) else str(t)
            for t in raw_techs
            if (t.get("technology_name") if isinstance(t, dict) else str(t))
        ]

        is_illustrative = (not is_verified or len(verified_operations) == 0)

        # -----------------------------------------------------------------
        # 1. Resolve Company Context
        # -----------------------------------------------------------------
        operational_scale = (
            f"Global multi-plant enterprise operating across {len(verified_products)} product lines"
            if len(verified_products) >= 6
            else f"Specialized industrial enterprise with {len(verified_operations)} documented plant operations"
        )
        operational_baseline = overview[:300] + ("..." if len(overview) > 300 else "")

        company_context = CompanyContext(
            display_name=comp_name,
            legal_name=legal_name,
            domain_name=domain_name,
            industry_environment=self._classify_environment(comp_name, domain_name, verified_operations),
            operational_scale=operational_scale,
            verified_products=verified_products[:6],
            verified_operations=verified_operations[:6],
            verified_technologies=verified_technologies[:6],
            operational_baseline=operational_baseline,
        )

        # -----------------------------------------------------------------
        # 2. Resolve the Single Primary Central Challenge
        # -----------------------------------------------------------------
        primary_opp, solution_match = self._resolve_primary_challenge_and_solution(
            analysis_result, comp_name, domain_name
        )
        central_challenge = self._build_central_challenge(comp_name, primary_opp, comp.get("evidence", []))

        # -----------------------------------------------------------------
        # 3. Resolve ECI Role & Proposed Solution
        # -----------------------------------------------------------------
        eci_role, proposed_solution = self._build_eci_role_and_solution(
            comp_name, central_challenge, solution_match, company_context
        )

        # -----------------------------------------------------------------
        # 4. Generate Company-Specific Scenario
        # -----------------------------------------------------------------
        scenario = self._generate_company_specific_scenario(
            comp_name, central_challenge, company_context, eci_role
        )
        # Ground the spoken outcome in the company's own researched primary opportunity when available.
        from app.services.enriched_intelligence import get_enrichment as _get_enr
        _enr = _get_enr(comp_id)
        if _enr:
            _opps = sorted((_enr.get("opportunities") or {}).get("opportunities") or [], key=lambda o: o.get("priority_rank", 99))
            _primary = next((o for o in _opps if o.get("evidence_classification") in ("CONFIRMED", "INFERRED", "ILLUSTRATIVE")), None)
            if _primary and _primary.get("presentation_framing"):
                _label = "Illustrative example: " if _primary["evidence_classification"] == "ILLUSTRATIVE" else ""
                scenario.resolution_metric = (f"{_label}{_primary['presentation_framing']} "
                                              f"Impact would be measured against a baseline set in Phase 0.")

        # -----------------------------------------------------------------
        # 5. Build 8 Coherent Narrative Beats & Cinematic Cues
        # -----------------------------------------------------------------
        beats, scene_cues = self._build_narrative_beats(
            comp_name=comp_name,
            context=company_context,
            challenge=central_challenge,
            eci=eci_role,
            solution=proposed_solution,
            scenario=scenario,
            solution_match=solution_match,
            is_illustrative=is_illustrative,
        )

        # -----------------------------------------------------------------
        # 5b. Build Aligned Phase 0-6 Transformation Journey
        # -----------------------------------------------------------------
        aligned_phases = self._build_aligned_transformation_phases(
            comp_name=comp_name,
            challenge=central_challenge,
            context=company_context,
            eci=eci_role,
            scenario=scenario,
            is_illustrative=is_illustrative,
        )

        # Persisted ECI mapping (same Phase 0-6 framework, company-specific examples) overrides templated context.
        from app.services.enriched_intelligence import eci_phase_context, get_enrichment
        enrichment = get_enrichment(comp_id)
        if enrichment:
            ctx = eci_phase_context(enrichment)
            for ph in aligned_phases:
                c = ctx.get(ph.phase_number)
                if c:
                    examples = "; ".join(c["examples"][:3])
                    prefix = "For example, " if c["classification"] == "ILLUSTRATIVE" else ""
                    ph.company_specific_context = f"For {comp_name}: {c['focus']} {prefix}{examples}".strip()

        # -----------------------------------------------------------------
        # 6. Synthesize Transformation Outcome & Future-State Reveal
        # -----------------------------------------------------------------
        transformation_outcome = {
            "central_challenge_resolved": central_challenge.title,
            "core_metric_impact": scenario.resolution_metric,
            "operating_contrast": {
                "before_eci_without_ai": central_challenge.without_ai_baseline,
                "after_eci_with_ai": central_challenge.with_ai_potential,
            },
            "code_ownership": f"Intellectual property, model weights, and pipeline code transferred to {comp_name}",
            "workforce_enablement": "Frontline and engineering teams enabled via the 23-course Upskill catalogue",
        }

        future_state_reveal = {
            "vision": f"A self-optimizing, closed-loop operational fabric where {comp_name}'s shop-floor and data streams continuously inform proactive leadership decisions.",
            "operational_cockpit_features": [
                "Real-time telemetry and cross-plant visibility",
                "Proactive bottleneck and anomaly alerting with auditable decision logs",
                "Automated workflow routing with human supervisory sign-off",
                "Continuous scenario forecasting and digital twin simulation",
            ],
            "immediate_next_step": "Phase Zero Immersion & AI Goal Mapping (8-hour on-site executive diagnostic)",
        }

        # ECI interactions summary
        relevant_eci_interactions = [
            {
                "interaction_name": "Telemetry & Stream Ingestion",
                "description": f"Ingesting real-time signals from {', '.join(eci_role.contextual_data_sources[:2]) or 'operational assets'}",
                "latency_target": "Defined during Phase 1 (Foundation)",
            },
            {
                "interaction_name": "Agentic Anomaly Detection & Reasoning",
                "description": f"Continuous model evaluation against {central_challenge.operational_domain} constraints",
                "governance": "Human-in-the-loop sign-off required for dispatch adjustments",
            },
            {
                "interaction_name": "Executive Visibility Cockpit",
                "description": "Unified dashboard streaming proactive alerts and KPI benchmark trends",
                "impact": scenario.resolution_metric,
            },
        ]

        story_title = f"{comp_name}: The Intelligent Enterprise Evolution"

        return ECIStoryline(
            storyline_id=f"story-{uuid.uuid4().hex[:12]}",
            story_title=story_title,
            company_name=comp_name,
            industry_environment=company_context.industry_environment,
            company_context=company_context,
            central_challenge=central_challenge,
            transformation_objective=f"Transform {central_challenge.operational_domain.lower()} from reactive manual triage into an autonomous, proactive ECI intelligence loop.",
            eci_role=eci_role,
            proposed_solution=proposed_solution,
            narrative_progression=beats,
            aligned_phases=aligned_phases,
            company_specific_scenarios=[scenario],
            relevant_eci_interactions=relevant_eci_interactions,
            transformation_outcome=transformation_outcome,
            future_state_reveal=future_state_reveal,
            cinematic_scene_cues=scene_cues,
            is_illustrative_fallback=is_illustrative,
            generated_at=datetime.now(timezone.utc).isoformat(),
        )

    # -------------------------------------------------------------------------
    # Helper: Classify Operating Environment
    # -------------------------------------------------------------------------
    def _classify_environment(self, name: str, domain: str, operations: List[str]) -> str:
        name_lower = name.lower()
        ops_lower = " ".join(operations).lower()
        if "thriveni" in name_lower or any(k in ops_lower for k in ["mining", "earthmoving", "quarry", "mdo", "mineral"]):
            return "Heavy Mineral Extraction, Open-Cast Mining & HEMM Rebuild Complex"
        elif "aqua" in name_lower or any(k in ops_lower for k in ["foundry", "casting", "pump", "machining", "wire drawing"]):
            return "Precision Foundry Casting, Submersible Pump Assembly & Component Fabrication"
        elif "cri" in name_lower or any(k in ops_lower for k in ["hydraulic", "pump", "fludyn", "fluid"]):
            return "Global Fluid Management, Hydraulic R&D Testing & Multi-Plant Assembly"
        elif "kaar" in name_lower or any(k in ops_lower for k in ["sap", "cloud", "software", "ktern", "digital"]):
            return "Enterprise Cloud Infrastructure, SAP S/4HANA Migration & Systems Engineering"
        elif any(k in ops_lower for k in ["coconut", "agri", "pyrolysis", "charcoal", "oil"]):
            return "Agro-Industrial Food Processing, Virgin Oil Extraction & Thermal Biomass Pyrolysis"
        elif "lg" in name_lower or any(k in ops_lower for k in ["electronics", "display", "appliance"]):
            return "Smart Consumer Electronics, Automated Optical Assembly & Robotic Production"
        elif "manufacturing" in domain.lower():
            return "Precision Engineering, Production Assembly & Industrial Operations"
        return f"{domain} Operational Infrastructure"

    # -------------------------------------------------------------------------
    # Helper: Resolve Primary Challenge & Solution Match
    # -------------------------------------------------------------------------
    def _resolve_primary_challenge_and_solution(
        self,
        analysis_result: IntelligenceAnalysisResponse,
        comp_name: str,
        domain_name: str,
    ) -> Tuple[BusinessOpportunity, Optional[SolutionMatch]]:
        opps = analysis_result.opportunities
        matches = analysis_result.solution_matches

        if opps:
            primary_opp = opps[0]
            # Find matching solution if exists
            matched_sol = None
            for m in matches:
                if m.opportunity_id == primary_opp.opportunity_id:
                    matched_sol = m
                    break
            if not matched_sol and matches:
                matched_sol = matches[0]
            return primary_opp, matched_sol

        # Fallback to foundational Knowledge Layer opportunity
        fallback_opp = BusinessOpportunity(
            opportunity_id="OPP-001",
            title=f"Operational Knowledge Layer & Real-Time Coordination for {comp_name}",
            related_company_activity=f"Documented enterprise business operations in {domain_name}",
            supporting_evidence=[f"Operational focus: {comp_name} workflow and knowledge preservation."],
            potential_improvement_area="Knowledge management, operational data architecture, and workflow orchestration",
            relevance_explanation=f"Trapped institutional knowledge across unstructured manuals, records, and departmental handoffs creates friction in daily operations.",
            proposed_approach="Index operational documents into a searchable enterprise knowledge graph accessible through grounded AI agents.",
            expected_business_benefit="Instant retrieval of technical specifications and operating procedures, reducing resolution turnaround.",
            visitor_confirmation_required=[
                f"What format does {comp_name} currently use for operational manuals and SOPs?",
                "Where do cross-departmental communication lags most frequently occur?",
            ],
            confidence_level=0.80,
            classification=OpportunityClassification.RECOMMENDED,
            without_ai_alternative="Standardised central intranet folders, document naming conventions, and weekly manual handbook syncs.",
            with_ai_enhancement="Grounded retrieval-augmented assistant that answers operational queries with direct paragraph citations.",
            prerequisites_and_dependencies=["Digital access to core operational procedures"],
            priority_score=0.85,
            feasibility="HIGH",
        )
        return fallback_opp, (matches[0] if matches else None)

    # -------------------------------------------------------------------------
    # Helper: Build Central Challenge
    # -------------------------------------------------------------------------
    def _build_central_challenge(
        self,
        comp_name: str,
        opp: BusinessOpportunity,
        evidence_list: List[Dict[str, Any]],
    ) -> CentralChallenge:
        classification_val = (
            opp.classification.value if hasattr(opp.classification, "value") else str(opp.classification)
        )
        is_inferred = (classification_val != "CONFIRMED")

        src_refs = [
            e.get("source_url") for e in evidence_list if e.get("source_url")
        ] or opp.evidence_references

        evidence = ChallengeEvidence(
            supporting_evidence=opp.supporting_evidence or [f"Operational activity: {opp.related_company_activity}"],
            confidence_status=classification_val,
            confidence_score=opp.confidence_level,
            is_inferred_opportunity=is_inferred,
            evidence_sources=src_refs[:3],
            visitor_confirmation_points=opp.visitor_confirmation_required or [
                f"Confirm current baseline performance metrics with {comp_name} leadership at the booth."
            ],
        )

        friction_points = []
        if opp.without_ai_alternative:
            friction_points.append(f"Current manual/conventional path: {opp.without_ai_alternative}")
        friction_points.append(
            f"Operational dependency: {', '.join(opp.prerequisites_and_dependencies) if opp.prerequisites_and_dependencies else 'Structured operational records'}"
        )

        return CentralChallenge(
            challenge_id=opp.opportunity_id,
            title=opp.title,
            operational_domain=opp.potential_improvement_area,
            description=opp.relevance_explanation,
            friction_points=friction_points,
            business_impact=opp.expected_business_benefit,
            without_ai_baseline=opp.without_ai_alternative or "Manual visual inspection rounds, paper checklists, and scheduled batch tallies.",
            with_ai_potential=opp.with_ai_enhancement or opp.proposed_approach,
            evidence=evidence,
        )

    # -------------------------------------------------------------------------
    # Helper: Build ECI Role and Solution
    # -------------------------------------------------------------------------
    def _build_eci_role_and_solution(
        self,
        comp_name: str,
        challenge: CentralChallenge,
        solution_match: Optional[SolutionMatch],
        context: CompanyContext,
    ) -> Tuple[ECIRole, Dict[str, Any]]:
        sol_name = solution_match.nebula_solution if solution_match and solution_match.nebula_solution else "ECI Autonomous Operational Intelligence"
        sol_desc = solution_match.solution_description if solution_match and solution_match.solution_description else f"Contextual AI intelligence layer engineered for {comp_name}."
        svcs = solution_match.nebula_services if solution_match else ["Full AI Strategy & Implementation", "Enterprise Data Layer & Knowledge Architecture"]
        caps = solution_match.capabilities if solution_match else ["Computer Vision & Multimodal AI", "Workflow Automation & Multi-Agent Systems"]

        data_sources = [
            "Shop-floor PLC and machine telemetry interfaces",
            "ERP work order records and bill-of-materials (BOM)",
            "Quality inspection logs and historical defect catalogs",
            "Engineering specifications and operating manuals",
        ]

        agentic_caps = [
            f"Contextual Anomaly Detection tuned to {challenge.operational_domain.lower()}",
            "Autonomous Task Routing and Priority Exception Flagging",
            "Real-Time Human-in-the-Loop Supervisory Notification",
            "Closed-Loop Decision Audit Logging and Telemetry Synthesis",
        ]

        eci_role = ECIRole(
            name="Nebula ECI (Enterprise Chat Interface) Layer",
            layer_type="Continuous Real-Time Operational Context & Decision Intelligence",
            core_focus=f"Eliminating latency and operational friction in {challenge.operational_domain.lower()}",
            contextual_data_sources=data_sources,
            agentic_capabilities=agentic_caps,
            human_in_the_loop_governance="Every agent recommendation requires human supervisor authorization before critical control adjustments take effect.",
        )

        proposed_solution = {
            "solution_name": sol_name,
            "description": sol_desc,
            "nebula_services": svcs,
            "nebula_capabilities": caps,
            "architecture_components": {
                "edge_layer": "Ruggedized IoT edge gateways with embedded lightweight inference",
                "intelligence_core": "ECI Contextual Knowledge Graph & Agent Orchestrator",
                "integration_fabric": "Secure REST & Webhook connectors to ERP/SCADA/MES",
                "governance_console": "Unified Supervisor Operations Cockpit with one-click approval",
            },
            "delivery_model": "Staged 4-step deployment transferring intellectual property and code ownership to the enterprise.",
        }

        return eci_role, proposed_solution

    # -------------------------------------------------------------------------
    # Helper: Generate Company-Specific Scenario
    # -------------------------------------------------------------------------
    def _generate_company_specific_scenario(
        self,
        name: str,
        challenge: CentralChallenge,
        context: CompanyContext,
        eci: ECIRole,
    ) -> CompanySpecificScenario:
        name_lower = name.lower()
        title_lower = challenge.title.lower()
        domain_lower = challenge.operational_domain.lower()

        # Priority 1: Agro-Processing & Biomass Pyrolysis (Apex Coco style)
        if any(k in domain_lower for k in ["coconut", "agri", "pyrolysis", "agro"]):
            return CompanySpecificScenario(
                scenario_id="SCEN-005",
                title="Multi-Angle Raw Coconut Intake Sorting and Closed-Loop Pyrolysis Kiln Optimization",
                context_setting=f"Raw intake receiving bay and sustainable biomass pyrolysis kiln facility at {name}",
                focal_objects=["Intake Sorting Conveyor", "Multi-Spectral Vision Camera Hood", "Thermal Pyrolysis Retort", "Energy Management Dashboard"],
                trigger_event="High variance in coconut husk moisture and shell cracking threatening extraction batch purity and kiln charcoal yield",
                without_ai_flow="Manual visual inspection on sorting tables misses micro-cracks; operators manually adjust kiln dampers using guesswork on clipboards.",
                eci_interaction_flow="ECI multi-spectral cameras grade incoming coconuts on the conveyor; simultaneously, kiln thermal telemetry helps operators adjust air dampers toward the target carbonization temperature.",
                resolution_metric="Illustrative outcome: more consistent oil grade purity and better visibility of charcoal byproduct yield, measured against a baseline set in Phase 0.",
            )

        # Priority 2: Heavy Machinery Telemetry & Scheduled Rebuild (Thriveni style)
        if "thriveni" in name_lower or any(k in domain_lower for k in ["mining", "hemm", "telemetry", "fleet", "haul"]):
            return CompanySpecificScenario(
                scenario_id="SCEN-002",
                title="HEMM Excavator Hydraulic Stress Anomaly & Planned Rebuild Synchronization",
                context_setting=f"Open-cast mining bench and Jamshedpur Heavy Machinery Rebuild Centre",
                focal_objects=["500-Tonne Hydraulic Shovel Excavator", "Ruggedized Pit Telemetry Gateway", "Vibration & Thermography Sensor Mesh", "Fleet Maintenance Dispatch HUD"],
                trigger_event="Sustained thermal spike and pressure harmonic deviation detected on main boom hydraulic cylinder seal during heavy overburden excavation",
                without_ai_flow="Wear signals go unnoticed until a hydraulic seal fails in the active pit, and haul trucks wait while field mechanics are mobilised.",
                eci_interaction_flow="ECI telemetry agent correlates oil viscosity, pressure harmonics, and ambient pit dust to flag early signs of seal fatigue, then proposes a rebuild-bay slot and planned maintenance window for supervisor approval.",
                resolution_metric="Illustrative outcome: maintenance planned ahead of failure rather than after it, with downtime tracked against a Phase 0 baseline.",
            )

        # Priority 3: Hydraulic Testing & Connected IoT (CRI Pumps style)
        if "cri" in name_lower or any(k in domain_lower for k in ["hydraulic", "test bench", "pump variant", "fludyn"]):
            return CompanySpecificScenario(
                scenario_id="SCEN-003",
                title="Automated Hydraulic Curve Verification on High-Pressure Test Benches",
                context_setting=f"Centralized R&D Flow Testing Facility and Multi-Plant Production Assembly at {name}",
                focal_objects=["Multi-Stage Industrial Pump", "Automated Hydraulic Test Rig", "High-Precision Pressure Transducers & Flowmeters", "ECI Test Cockpit"],
                trigger_event="Minor impeller trim variance causing head-discharge curve to drift outside ISO 9906 Grade 2B tolerance band during batch validation",
                without_ai_flow="Manual manometer readings logged on paper; batch packaged and shipped before offline curve plotting, resulting in costly post-delivery field warranty disputes.",
                eci_interaction_flow="ECI automated telemetry ingests dynamic pressure, flow, and motor power curves in real time, overlays against CFD hydrodynamic specifications, flags cavitation drift, and logs a cryptographic quality certificate before release.",
                resolution_metric="Illustrative outcome: curve compliance checked before dispatch instead of after, with warranty trends tracked against a Phase 0 baseline.",
            )

        # Priority 4: Enterprise IT / SAP Migration & Code Orchestration (KaarTech style)
        if "kaar" in name_lower or any(k in domain_lower for k in ["sap", "cloud", "software", "ticket", "abap", "ktern"]):
            return CompanySpecificScenario(
                scenario_id="SCEN-004",
                title="Automated Custom ABAP Remediation and S/4HANA Transport Reconciliation",
                context_setting=f"Global Enterprise SAP S/4HANA Digital Core and KTern.AI Architecture",
                focal_objects=["Legacy SAP ECC 6.0 System", "KTern.AI Assessment Engine", "KEOS Agent Mesh", "Executive Migration Cockpit"],
                trigger_event="Thousands of deprecated database syntax calls and custom table dependencies detected during greenfield migration cutover",
                without_ai_flow="Manual line-by-line developer code reviews over a long migration programme, with regression risk concentrated in the live cutover window.",
                eci_interaction_flow="ECI contextual agents parse custom code repositories, propose HANA-optimized code replacements, validate transport dependencies, and present audited change batches for lead architect review.",
                resolution_metric="Illustrative outcome: shorter remediation cycles and fewer cutover surprises, measured against a Phase 0 baseline.",
            )

        # Priority 5: Consumer Electronics & High-Precision Assembly (LG style)
        if "lg" in name_lower or any(k in domain_lower for k in ["electronics", "display", "appliance"]):
            return CompanySpecificScenario(
                scenario_id="SCEN-006",
                title="In-Line Optical Surface Inspection & Robotic Dispensing Recalibration",
                context_setting=f"Automated smart electronics manufacturing line and high-speed robotic assembly cell at {name}",
                focal_objects=["Display Panel Assembly", "High-Speed Optical Camera Gantry", "Precision Dispensing Robot", "ECI Line Control Terminal"],
                trigger_event="Micro-void variance and optical seal drift occurring during high-speed display lamination",
                without_ai_flow="Micro-voids remain undetected until post-assembly packaging or end-user burn-in, resulting in entire module scrap.",
                eci_interaction_flow="ECI edge vision models inspect panels in-line, classify micro-voids at conveyor speed, correlate thermal drift with ambient factory sensors, and recommend robot dispensing recalibration for operator approval.",
                resolution_metric="Illustrative outcome: micro-voids caught in-line before packaging, with scrap tracked against a Phase 0 baseline.",
            )

        # Priority 6: Foundry, Casting & Machining Defect Containment (Aqua Group style)
        if "aqua" in name_lower or any(k in domain_lower for k in ["quality", "defect", "inspection", "casting", "foundry"]):
            return CompanySpecificScenario(
                scenario_id="SCEN-001",
                title="In-Line Raw Casting Porosity Detection & Automated Diverter Containment",
                context_setting=f"High-volume casting foundry and CNC machining cell at {name}'s manufacturing facility",
                focal_objects=["Raw Cast Pump Impeller", "Multi-Angle Optical Camera Rig", "Automated Pneumatic Diverter", "Operator Quality Terminal"],
                trigger_event="Sub-surface sand inclusion and casting porosity emerging on pump casing batches after mold breakout",
                without_ai_flow="A defect can pass manual sampling and reach the CNC machining cell, where a hidden void risks tool damage and interrupts the line.",
                eci_interaction_flow="ECI Edge Vision analyzes high-resolution surface captures, classifies porosity signatures against the defect library, diverts suspect castings before machining, and alerts the foundry supervisor to mould-cooling adjustments.",
                resolution_metric="Illustrative outcome: suspect castings stopped before precision machining, with containment tracked against a Phase 0 baseline.",
            )

        # Pattern 7: General Enterprise / Knowledge Layer (Universal Fallback)
        return CompanySpecificScenario(
            scenario_id="SCEN-007",
            title="Trapped Institutional Knowledge & Cross-Functional Work Order Coordination",
            context_setting=f"Central enterprise operations center and cross-department digital workspace at {name}",
            focal_objects=["Legacy Engineering Manuals & SOP Archives", "ERP / Ticketing Stream", "ECI Grounded Assistant HUD", "Executive Operations Cockpit"],
            trigger_event="Urgent operational exception requiring instant verification across legacy design specs, safety compliance manuals, and active work orders",
            without_ai_flow="Engineers spend hours hunting through scattered PDFs and shared drives while assembly waits for approval.",
            eci_interaction_flow="ECI grounded knowledge graph indexes operational documents, retrieves exact paragraph and diagram citations in seconds, drafts verified work order routing, and requests supervisor approval.",
            resolution_metric="Illustrative outcome: answers found from cited source documents instead of manual searching, with turnaround measured against a Phase 0 baseline and every answer traceable to its source.",
        )

    # -------------------------------------------------------------------------
    # Helper: Build 8 Coherent Narrative Beats & Cinematic Scene Cues
    # -------------------------------------------------------------------------
    def _build_narrative_beats(
        self,
        comp_name: str,
        context: CompanyContext,
        challenge: CentralChallenge,
        eci: ECIRole,
        solution: Dict[str, Any],
        scenario: CompanySpecificScenario,
        solution_match: Optional[SolutionMatch],
        is_illustrative: bool,
    ) -> Tuple[List[StoryNarrativeBeat], List[CinematicSceneCue]]:
        beats: List[StoryNarrativeBeat] = []
        cues: List[CinematicSceneCue] = []

        grounding_prefix = (
            "Based on verified primary evidence, "
            if not is_illustrative
            else "In this illustrative enterprise exploration, "
        )

        challenge_qualification = (
            "a confirmed operational priority"
            if challenge.evidence.confidence_status == "CONFIRMED"
            else "a high-leverage modernization opportunity identified for confirmation during your booth visit"
        )

        prods_str = ", ".join(context.verified_products[:3]) or "core offerings"
        ops_str = ", ".join(context.verified_operations[:3]) or "established operations"

        # ---------------------------------------------------------------------
        # Beat 1: The Company (Scene 1)
        # ---------------------------------------------------------------------
        if is_illustrative:
            b1_text = (
                f"Welcome to this exploration for {comp_name}. In this illustrative enterprise exploration across {context.industry_environment}, "
                f"every operation depends on specialized workflows and precision coordination."
            )
        else:
            b1_text = (
                f"Welcome to {comp_name}. Across {context.industry_environment}, your organisation has established a distinguished operational footprint, "
                f"delivering {prods_str} with verified precision at industrial scale."
            )
        c1 = CinematicSceneCue(
            scene_id="CUE-01",
            beat_reference=1,
            environment=f"Cinematic wide establishing shot of {context.industry_environment}. Volumetric lighting, environmental depth, and premium architectural atmosphere.",
            visual_subjects=[comp_name, context.industry_environment, "Enterprise Identity", "Operational Scope"],
            animation_events=[
                "Volumetric push-in through architectural threshold into the company's world",
                "Subtle holographic footprint map illuminating core operational facilities",
                "Executive brand identity lockup with verified badge indicator",
            ],
            camera_movement="Slow forward tracking shot descending from panoramic aerial view to operational facility entrance.",
            transition_in="fade_from_black",
            transition_out="smooth_zoom_into_facility",
            data_flows=["Enterprise facility status indicators streaming baseline operational health"],
            eci_interface_interaction={"mode": "ambient_footprint", "hud_elements": ["Enterprise Identity", "Operational Scope", "Industry World"]},
            narration=b1_text,
        )
        beats.append(StoryNarrativeBeat(
            beat_number=1,
            beat_id=NarrativeBeatType.BEAT_1_COMPANY_ESTABLISHMENT,
            title=f"The Company: {comp_name}",
            narrative_goal="Ground the company in its authentic operational world through visuals and narration without slides.",
            narration_text=b1_text,
            visual_scene_description=f"Panoramic cinematic visualization of {comp_name}'s operating environment.",
            cinematic_cues=c1,
            phase_anchor=None,
        ))
        cues.append(c1)

        # ---------------------------------------------------------------------
        # Beat 2: The Business in Motion (Scene 2)
        # ---------------------------------------------------------------------
        b2_text = (
            f"Inside {comp_name}'s operational rhythms, {ops_str} run in continuous synchronization. "
            f"Every workflow across {challenge.operational_domain} depends on systems, equipment, and frontline teams operating in seamless harmony. "
            f"Maintaining this operational momentum at scale requires thousands of synchronized decisions every single shift."
        )
        c2 = CinematicSceneCue(
            scene_id="CUE-02",
            beat_reference=2,
            environment=f"Dynamic animated operating world: {scenario.context_setting}. Moving conveyors, flowing telemetry, machines operating in rhythm.",
            visual_subjects=[scenario.context_setting, scenario.focal_objects[0], "Operational Flow", "Moving Telemetry"],
            animation_events=[
                "Continuous motion of machinery, digital packets, and material conveyors running in rhythm",
                "Subtle particle flow lines visualising data and physical movement across work stations",
                "Camera pans dynamically alongside moving operations showing interconnected assets",
            ],
            camera_movement="Continuous smooth lateral tracking shot following the operational flow through active stations.",
            transition_in="smooth_pan_in",
            transition_out="focus_pull_to_station",
            data_flows=["Continuous real-time telemetry streams flowing across healthy operating baselines"],
            eci_interface_interaction={"mode": "operations_in_motion", "hud_elements": ["Live Flow Rate", "Active Line Speed", "Operational Status"]},
            narration=b2_text,
        )
        beats.append(StoryNarrativeBeat(
            beat_number=2,
            beat_id=NarrativeBeatType.BEAT_2_CHALLENGE_EMERGENCE,
            title="The Business in Motion",
            narrative_goal="Show the company's business operating dynamically with continuous motion and camera movement.",
            narration_text=b2_text,
            visual_scene_description=f"Active animated operational world of {comp_name} showing interconnected workflows.",
            cinematic_cues=c2,
            phase_anchor=0,
        ))
        cues.append(c2)

        # ---------------------------------------------------------------------
        # Beat 3: The Pain Point Emerges (Scene 3)
        # ---------------------------------------------------------------------
        b3_text = (
            f"Yet, inside this operating environment, a critical bottleneck emerges: {challenge.title}. "
            f"When {scenario.trigger_event}, conventional operating baselines encounter friction. "
            f"{scenario.without_ai_flow} "
            f"Because this challenge occurs at a pivotal operational junction, it directly threatens {challenge.description}."
        )
        c3 = CinematicSceneCue(
            scene_id="CUE-03",
            beat_reference=3,
            environment=f"Focused operational tension at {scenario.context_setting}. Amber warning pulses and high-contrast shadow at the bottleneck station.",
            visual_subjects=[scenario.focal_objects[0], scenario.focal_objects[1], "Bottleneck Pulse", "Friction Callout"],
            animation_events=[
                "Camera converges tightly on the single critical bottleneck station as an anomaly occurs",
                "Amber holographic friction pulse highlights the stalled flow and manual latency",
                "Visual indication of the specific defect or data gap halting continuous movement",
            ],
            camera_movement="Tension-building push-in zooming tightly into the exact point where the problem manifests.",
            transition_in="cross_dissolve_focused",
            transition_out="slow_zoom_pullback",
            data_flows=["Warning telemetry waveform diverging outside acceptable tolerance threshold"],
            eci_interface_interaction={"mode": "challenge_diagnostic", "hud_elements": ["Bottleneck Indicator", "Anomaly Waveform", "Friction Status"]},
            narration=b3_text,
        )
        beats.append(StoryNarrativeBeat(
            beat_number=3,
            beat_id=NarrativeBeatType.BEAT_3_CHALLENGE_SIGNIFICANCE,
            title=f"The Pain Point Emerges: {challenge.title}",
            narrative_goal="Visually and narratively introduce the ONE primary pain point at its exact operational location.",
            narration_text=b3_text,
            visual_scene_description=f"Visual representation of the specific friction point at {scenario.context_setting}.",
            cinematic_cues=c3,
            phase_anchor=1,
        ))
        cues.append(c3)

        # ---------------------------------------------------------------------
        # Beat 4: The Consequence (Scene 4)
        # ---------------------------------------------------------------------
        b4_text = (
            f"Without connected intelligence, the consequences compound across the organization. "
            f"Teams experience {challenge.business_impact.lower()} "
            f"Downstream stations pause, manual intervention queues grow, and decisions lag behind physical reality. "
            f"This is where conventional operations encounter their ceiling: trapped knowledge, delayed visibility, and preventable friction."
        )
        c4 = CinematicSceneCue(
            scene_id="CUE-04",
            beat_reference=4,
            environment="Compounding friction visualized in the animated world. Diminishing light, stalling downstream stations, amber backlog queues.",
            visual_subjects=[scenario.focal_objects[0], scenario.focal_objects[2] if len(scenario.focal_objects) > 2 else "Backlog Queue", "Downstream Stoppage", "Latency Waveform"],
            animation_events=[
                "Downstream work stations slow to a halt as the bottleneck starves subsequent steps",
                "Amber backlog signals stack up visually, showing queue depth and lost momentum",
                "Ripple effect pulses through connected departments, showing compounding operational drag",
            ],
            camera_movement="Slow 180-degree lateral arc panning across stalled downstream lines and accumulating queues.",
            transition_in="slow_fade_tension",
            transition_out="snap_to_black_center",
            data_flows=["Downstream queue backlog signals pulsating with operational latency"],
            eci_interface_interaction={"mode": "consequence_ripple", "hud_elements": ["Queue Latency", "Visibility Gap", "Downstream Ripple"]},
            narration=b4_text,
        )
        beats.append(StoryNarrativeBeat(
            beat_number=4,
            beat_id=NarrativeBeatType.BEAT_4_ECI_INTELLIGENCE_LAYER,
            title="The Operational Consequence",
            narrative_goal="Show the consequence through the animated environment itself without fake metrics or cards.",
            narration_text=b4_text,
            visual_scene_description="Visual manifestation of compounding operational friction and downstream waiting.",
            cinematic_cues=c4,
            phase_anchor=2,
        ))
        cues.append(c4)

        # ---------------------------------------------------------------------
        # Beat 5: ECI Enters (Scene 5)
        # ---------------------------------------------------------------------
        b5_text = (
            f"This is where ECI enters. Enterprise Chat Interface is an organisation-internal AI workbench "
            f"designed to weave directly into {comp_name}'s existing machines, digital systems, and workflows. "
            f"By bridging {', '.join(eci.contextual_data_sources[:2])}, ECI transforms isolated silos into a unified, living intelligence layer."
        )
        c5 = CinematicSceneCue(
            scene_id="CUE-05",
            beat_reference=5,
            environment="Dark, hyper-refined cinematic space. Radiant cyan and emerald neural filaments shoot across the environment, connecting isolated silos.",
            visual_subjects=["ECI Intelligence Core", "Connected Machine Mesh", "Unified Work Layer", "Contextual Neural Lattice"],
            animation_events=[
                "Glowing ECI sphere descends and expands, radiating luminous turquoise neural connections",
                "Fragmented machines and data silos illuminate as they connect to the central ECI fabric",
                "The chaotic amber environment dissolves into clean, futuristic, harmonious intelligence",
            ],
            camera_movement="Dramatic upward sweeping crane shot rising as ECI illuminates the entire facility from above.",
            transition_in="neural_burst_illuminate",
            transition_out="focus_snap_to_action",
            data_flows=["High-speed telemetry packets streaming harmoniously into the unified ECI workbench"],
            eci_interface_interaction={"mode": "eci_entrance", "hud_elements": ["ECI Core Workbench", "Connected Systems", "Unified Intelligence Fabric"]},
            narration=b5_text,
        )
        beats.append(StoryNarrativeBeat(
            beat_number=5,
            beat_id=NarrativeBeatType.BEAT_5_ECI_OPERATIONAL_INTERACTION,
            title="ECI Enters: The Connected Intelligence Layer",
            narrative_goal="Introduce ECI as an organization-internal AI workbench that weaves clean intelligence into the company's world.",
            narration_text=b5_text,
            visual_scene_description="Cinematic birth of ECI weaving clean intelligence threads across the previously fragmented facility.",
            cinematic_cues=c5,
            phase_anchor=3,
        ))
        cues.append(c5)

        # ---------------------------------------------------------------------
        # Beat 6: How ECI Solves the Specific Pain Point (Scene 6)
        # ---------------------------------------------------------------------
        b6_text = (
            f"Watch ECI resolve this exact challenge in real time. {scenario.eci_interaction_flow} "
            f"Notice how the intelligence operates: autonomous agents detect anomalies and coordinate workflows in milliseconds, "
            f"while {eci.human_in_the_loop_governance.lower()} "
            f"The bottleneck is intercepted before it creates downtime."
        )
        c6 = CinematicSceneCue(
            scene_id="CUE-06",
            beat_reference=6,
            environment=f"High-energy real-time resolution at {scenario.context_setting}. Crisp cyan diagnostic overlays and live intervention.",
            visual_subjects=[scenario.focal_objects[0], scenario.focal_objects[1], "ECI Live Intervention HUD", "Supervisor Sign-Off Card"],
            animation_events=[
                "Workpiece or data batch passes the bottleneck station at full speed under ECI guidance",
                "Real-time diagnostic classification highlights the anomaly in milliseconds",
                "Automated routing or diverter executes with robotic precision",
                "Clean supervisory authorization badge validates the intervention with complete audit traceability",
            ],
            camera_movement="Macro precision tracking shot focusing on the exact moment ECI intervenes and clears the flow.",
            transition_in="hud_focus_lock",
            transition_out="smooth_drift_to_transformed",
            data_flows=["Millisecond telemetry stream, anomaly classification, and supervisory approval handshake"],
            eci_interface_interaction={"mode": "live_solution", "hud_elements": ["Intervention Active", "Autonomous Agent", "Supervisor Sign-Off"]},
            narration=b6_text,
        )
        beats.append(StoryNarrativeBeat(
            beat_number=6,
            beat_id=NarrativeBeatType.BEAT_6_PHASE_PROGRESSION,
            title=f"How ECI Solves {challenge.title}",
            narrative_goal="Demonstrate the exact 1-to-1 connection: Pain Point -> ECI Capability -> How It Works -> Result.",
            narration_text=b6_text,
            visual_scene_description=f"Action demonstration of ECI resolving the specific bottleneck with supervisory sign-off.",
            cinematic_cues=c6,
            phase_anchor=4,
        ))
        cues.append(c6)

        # ---------------------------------------------------------------------
        # Beat 7: The Transformation (Scene 7)
        # ---------------------------------------------------------------------
        b7_text = (
            f"Returning to the same operating environment, the transformation is immediate and visible. "
            f"With ECI active, {challenge.title} becomes manageable. {scenario.resolution_metric} "
            f"Crucially, your workforce is empowered and your enterprise retains full code ownership. "
            f"What was previously fragmented and delayed now operates with continuous, self-optimizing flow."
        )
        c7 = CinematicSceneCue(
            scene_id="CUE-07",
            beat_reference=7,
            environment=f"The same operational setting {scenario.context_setting}, now running in fluid harmony. Emerald and teal radiant glow, smooth continuous throughput.",
            visual_subjects=["Transformed Operational Flow", scenario.focal_objects[0], "Continuous Throughput Mesh", "Zero-Bottleneck Horizon"],
            animation_events=[
                "Seamless transition from the stalled Before state into the luminous, fluid After state in the same physical space",
                "Lines and conveyors run continuously without stoppage, backlogs dissolve, and status indicators turn steady emerald",
                "Harmonious visual flow lines connect equipment, data feeds, and operators",
            ],
            camera_movement="Expansive sweeping lateral pan across the transformed line showing uninterrupted flow from start to finish.",
            transition_in="transformation_wipe_emerald",
            transition_out="grand_pan_to_horizon",
            data_flows=["Continuous throughput telemetry streaming in harmonious emerald state"],
            eci_interface_interaction={"mode": "transformed_state", "hud_elements": ["Continuous Flow", "Zero Friction", "Transformed Baseline"]},
            narration=b7_text,
        )
        beats.append(StoryNarrativeBeat(
            beat_number=7,
            beat_id=NarrativeBeatType.BEAT_7_CHALLENGE_RESOLUTION,
            title="The Transformation: Challenge Resolved",
            narrative_goal="Demonstrate the definitive resolution of the central challenge through the transformed environment: Before -> ECI -> After.",
            narration_text=b7_text,
            visual_scene_description="Visual proof of the transformed operating environment running with continuous flow.",
            cinematic_cues=c7,
            phase_anchor=5,
        ))
        cues.append(c7)

        # ---------------------------------------------------------------------
        # Beat 8: The Final Reveal (Scene 8)
        # ---------------------------------------------------------------------
        b8_text = (
            f"Imagine what your organisation could do when its knowledge, systems, people, and workflows work together as one. "
            f"From digital twin simulation to an eight-hour Phase Zero immersion diagnostic, this is ECI: intelligence connected to the way your organisation works."
        )
        c8 = CinematicSceneCue(
            scene_id="CUE-08",
            beat_reference=8,
            environment="Panoramic future state horizon with the ECI celestial emblem glowing serenely above the connected enterprise world.",
            visual_subjects=["ECI Final Lockup", comp_name, "Celestial Ribbon Emblem", "Transformed Horizon"],
            animation_events=[
                "Camera pulls back into a grand cinematic vista of the transformed enterprise world",
                "The celestial ECI emblem forms at center with elegant ambient particle trails",
                "Final brand tagline appears: 'ECI — Intelligence connected to the way your organisation works'",
            ],
            camera_movement="Slow majestic pullback from the operational facility out to the cinematic horizon, revealing the ECI signature.",
            transition_in="grand_celestial_dissolve",
            transition_out="fade_to_engagement_screen",
            data_flows=["Global harmonious pulse connecting all enterprise intelligence channels"],
            eci_interface_interaction={"mode": "final_reveal", "hud_elements": ["ECI Signature", "Enterprise Connected", "Intelligent Future"]},
            narration=b8_text,
        )
        beats.append(StoryNarrativeBeat(
            beat_number=8,
            beat_id=NarrativeBeatType.BEAT_8_FUTURE_STATE_REVEAL,
            title="The Final Reveal: ECI",
            narrative_goal="End with the poetic takeaway and official ECI signature lockup, transitioning to engagement.",
            narration_text=b8_text,
            visual_scene_description="Grand reveal of the transformed enterprise world and official ECI brand statement.",
            cinematic_cues=c8,
            phase_anchor=6,
        ))
        cues.append(c8)

        return beats, cues

    # -------------------------------------------------------------------------
    # Helper: Build Aligned Transformation Phases (Phase 0 to 6)
    # -------------------------------------------------------------------------
    def _build_aligned_transformation_phases(
        self,
        comp_name: str,
        challenge: CentralChallenge,
        context: CompanyContext,
        eci: ECIRole,
        scenario: CompanySpecificScenario,
        is_illustrative: bool,
    ) -> List[AlignedTransformationPhase]:
        """
        Build the authoritative 7-Phase Transformation Ladder (Phase 0 to 6)
        aligned seamlessly with the company-specific central challenge and storyline.
        Preserves official Nebula KB definitions, durations, focuses, and deliverables.
        """
        auth_phases = nebula_knowledge_service.get_transformation_phases()

        # Fallback dictionary if KB is not yet loaded
        default_phases = {
            0: {
                "name": "Phase 0: Define AI goals (Goals)",
                "focus": "Goals",
                "duration_weeks": 1,
                "explanation": "Business outcomes first, technology second. Everyone gets hands-on AI literacy while we map tasks, frequency and time by role to find where AI fits and what it is worth.",
                "deliverables": [
                    "A ranked, quantified list of AI opportunities",
                    "An ROI baseline that funds Phase 1",
                ],
            },
            1: {
                "name": "Phase 1: Build the digital foundation (Foundation)",
                "focus": "Foundation",
                "duration_weeks": 4,
                "explanation": "Unify the data and standardise the work. AI is only as good as the records and processes underneath it.",
                "deliverables": [
                    "One trusted source for core operational data",
                    "Repeatable processes that can be measured",
                ],
            },
            2: {
                "name": "Phase 2: Create a knowledge layer (Knowledge)",
                "focus": "Knowledge",
                "duration_weeks": 4,
                "explanation": "Free what is trapped in documents, emails and people's heads. It becomes the searchable memory that assistants and agents draw on.",
                "deliverables": [
                    "Answers found in seconds instead of hours",
                    "Know-how that stays when people move on",
                ],
            },
            3: {
                "name": "Phase 3: Deploy internal assistants (Assistants)",
                "focus": "Assistants",
                "duration_weeks": 6,
                "explanation": "Assistants before agents. An assistant answers and drafts; a person decides and acts.",
                "deliverables": [
                    "Hours saved every week on routine writing and searching",
                    "Staff confident using AI on approved tools",
                ],
            },
            4: {
                "name": "Phase 4: Agentic workflows (Agents)",
                "focus": "Agents",
                "duration_weeks": 8,
                "explanation": "Agents that carry out multi-step work across systems. A human approves every critical action.",
                "deliverables": [
                    "Routine workflows completed with human approval at key steps",
                    "Measured cycle-time reduction on selected processes",
                ],
            },
            5: {
                "name": "Phase 5: Coordinated operations (Operations)",
                "focus": "Operations",
                "duration_weeks": 10,
                "explanation": "Several agents work together on trade-offs across teams, in one operations view. Humans hold the final call.",
                "deliverables": [
                    "Faster cross-team decisions with a clear audit trail",
                    "Bottlenecks surfaced before they cause delays",
                ],
            },
            6: {
                "name": "Phase 6: Simulation and optimisation (Simulation)",
                "focus": "Simulation",
                "duration_weeks": 12,
                "explanation": "Model the organisation and test changes before making them. The cheapest mistake is the one made in the model.",
                "deliverables": [
                    "Decisions backed by tested scenarios",
                    "A self-improving loop between operations and planning",
                ],
            },
        }

        def get_kb(pnum: int, key: str, default_val: Any) -> Any:
            p = auth_phases.get(pnum) or auth_phases.get(str(pnum))
            if p and key in p:
                return p[key]
            return default_phases.get(pnum, {}).get(key, default_val)

        focal_obj = scenario.focal_objects[0] if scenario.focal_objects else "core operating assets"
        focal_objs_str = ", ".join(scenario.focal_objects[:3]) if scenario.focal_objects else "operational systems and telemetry interfaces"
        simulation_tag = " [Illustrative Simulation Model]" if is_illustrative else ""

        phases: List[AlignedTransformationPhase] = []

        # -------------------------------------------------------------
        # Phase 0: Define AI Goals (Goals)
        # -------------------------------------------------------------
        p0 = AlignedTransformationPhase(
            phase_number=0,
            phase_name=get_kb(0, "name", "Phase 0: Define AI goals (Goals)"),
            official_focus=get_kb(0, "focus", "Goals"),
            duration_weeks=get_kb(0, "duration_weeks", 1),
            transformation_objective=f"Conduct an intensive 8-hour diagnostic immersion with {comp_name} leadership and engineering teams to map role-by-role tasks, quantify the baseline operational friction of {challenge.title}, and establish a verified ROI hurdle that funds Phase 1.",
            story_connection=f"Directly anchors to the primary challenge: '{challenge.title}' in {challenge.operational_domain}. Measures current manual latency and scrap without capital expenditure or operational disruption.",
            company_specific_context=f"Executed on-site at {comp_name}'s {scenario.context_setting}. Diagnoses the root triggers behind why {scenario.trigger_event} impacts daily operations under conventional baselines.",
            progression=f"Transformation starting point: replaces subjective guesswork and unmeasured operational friction with an auditable baseline and leadership alignment across {comp_name}.",
            eci_role=f"ECI deploys non-invasive diagnostic telemetry mapping and role-frequency modeling to quantify friction around {focal_obj} without altering active operations.",
            expected_outcome=f"A ranked, quantified transformation roadmap and validated baseline metrics proving how addressing {challenge.title} self-funds subsequent implementation phases.",
            narrative_continuity=f"Quantifying where and why operational friction occurs reveals the root dependency: {comp_name} cannot automate or prevent defects until disconnected machine logs and paper records are unified into a single data layer in Phase 1.",
            scene_intent=f"Visualizes {comp_name} leadership and frontline engineers engaged in the 8-hour Phase Zero diagnostic immersion, mapping task frequencies and pinpointing the exact operational root causes of {challenge.title}.",
            official_explanation=get_kb(0, "explanation", default_phases[0]["explanation"]),
            official_deliverables=get_kb(0, "deliverables", default_phases[0]["deliverables"]),
        )
        phases.append(p0)

        # -------------------------------------------------------------
        # Phase 1: Build the Digital Foundation (Foundation)
        # -------------------------------------------------------------
        p1 = AlignedTransformationPhase(
            phase_number=1,
            phase_name=get_kb(1, "name", "Phase 1: Build the digital foundation (Foundation)"),
            official_focus=get_kb(1, "focus", "Foundation"),
            duration_weeks=get_kb(1, "duration_weeks", 4),
            transformation_objective=f"Unify fragmented operational telemetry, machine logs, and manual work records into one trusted, high-integrity data layer with enterprise governance and data privacy from day one.",
            story_connection=f"Eliminates the operational blind spots surrounding {challenge.title}, ensuring that signals from {focal_objs_str} are digitized and continuously accessible.",
            company_specific_context=f"Standardizes sensor data feeds, PLC registers, ERP work orders, and quality logs across {comp_name}'s {scenario.context_setting}.",
            progression=f"Builds on Phase 0's quantified workflow map: replaces paper clipboards, siloed spreadsheets, and isolated machine registers with real-time synchronized data pipelines.",
            eci_role=f"ECI configures edge telemetry connectors and schema adapters, normalizing high-frequency sensor readings, inspection feeds, and work orders into unified ECI streaming topics.",
            expected_outcome=f"One trusted source for operational data and repeatable process protocols surrounding {challenge.title}, establishing measurable baselines.",
            narrative_continuity=f"Having a clean live telemetry stream tells us what is happening right now, but cannot explain why anomalies occur without deep institutional context, engineering drawings, and historical defect catalogs — requiring Phase 2.",
            scene_intent=f"Visualizes isolated machines, terminals, and inspection rigs at {comp_name} lighting up with synchronized cyan data pipelines streaming into a unified digital foundation.",
            official_explanation=get_kb(1, "explanation", default_phases[1]["explanation"]),
            official_deliverables=get_kb(1, "deliverables", default_phases[1]["deliverables"]),
        )
        phases.append(p1)

        # -------------------------------------------------------------
        # Phase 2: Create a Knowledge Layer (Knowledge)
        # -------------------------------------------------------------
        p2 = AlignedTransformationPhase(
            phase_number=2,
            phase_name=get_kb(2, "name", "Phase 2: Create a knowledge layer (Knowledge)"),
            official_focus=get_kb(2, "focus", "Knowledge"),
            duration_weeks=get_kb(2, "duration_weeks", 4),
            transformation_objective=f"Liberate institutional knowledge trapped in equipment manuals, historical maintenance logs, engineering drawings, and veteran staff expertise into an indexed, searchable semantic knowledge graph.",
            story_connection=f"Provides the foundational domain intelligence needed to resolve {challenge.title}: indexing exact engineering tolerances, defect classifications, and operating procedures.",
            company_specific_context=f"Indexes {comp_name}'s proprietary maintenance archives, technical specs, safety guidelines, and historical quality inspection catalogs governing {challenge.operational_domain}.",
            progression=f"Elevates Phase 1's live numeric telemetry into contextual domain intelligence: transforming raw machine parameters into semantically linked operational concepts with verifiable citations.",
            eci_role=f"ECI indexes unstructured manuals and records into a grounded vector knowledge graph, enabling sub-second retrieval of technical procedures with paragraph-level source provenance.",
            expected_outcome=f"Instantaneous access to operational specifications and troubleshooting procedures, permanently preserving {comp_name}'s institutional know-how against staff turnover.",
            narrative_continuity=f"With real-time data connected (Phase 1) and institutional memory indexed (Phase 2), the system can now empower frontline human technicians with intelligent advisory assistants before introducing autonomous agents — requiring Phase 3.",
            scene_intent=f"Visualizes dense physical documentation, CAD blueprints, and past repair logs at {comp_name} transforming into a glowing 3D semantic neural graph linked to {focal_obj}.",
            official_explanation=get_kb(2, "explanation", default_phases[2]["explanation"]),
            official_deliverables=get_kb(2, "deliverables", default_phases[2]["deliverables"]),
        )
        phases.append(p2)

        # -------------------------------------------------------------
        # Phase 3: Deploy Internal Assistants (Assistants)
        # -------------------------------------------------------------
        p3 = AlignedTransformationPhase(
            phase_number=3,
            phase_name=get_kb(3, "name", "Phase 3: Deploy internal assistants (Assistants)"),
            official_focus=get_kb(3, "focus", "Assistants"),
            duration_weeks=get_kb(3, "duration_weeks", 6),
            transformation_objective=f"Deploy secure, role-based conversational AI assistants that empower frontline operators, maintenance technicians, and supervisors by answering diagnostic queries and drafting work orders while humans retain final decision authority.",
            story_connection=f"Equips technicians at the point of friction with instant diagnostic guidance addressing '{challenge.title}' whenever {scenario.trigger_event} is observed, eliminating guesswork and resolution lag.",
            company_specific_context=f"Deployed on ruggedized tablets, operator terminals, and supervisor desks across {comp_name}'s {scenario.context_setting}.",
            progression=f"Transitions the knowledge graph from passive reference into active daily operational guidance: frontline staff interactively query AI copilots on approved enterprise devices.",
            eci_role=f"ECI operates in assistive mode, evaluating real-time machine readings against the Phase 2 knowledge graph to suggest verified diagnostic steps and draft shift reports with full source attribution.",
            expected_outcome=f"Hours saved weekly on routine troubleshooting and technical search; workforce gains confidence and fluency using AI on verified, low-risk tools.",
            narrative_continuity=f"While assistants provide fast guidance for human execution, high-frequency, time-critical line bottlenecks still suffer from human reaction delays — requiring autonomous, closed-loop agentic workflows in Phase 4.",
            scene_intent=f"Visualizes a frontline technician at {comp_name} querying an ECI assistant on a mobile terminal, receiving an immediate, citation-backed troubleshooting plan for an emerging anomaly, and approving the action with one tap.",
            official_explanation=get_kb(3, "explanation", default_phases[3]["explanation"]),
            official_deliverables=get_kb(3, "deliverables", default_phases[3]["deliverables"]),
        )
        phases.append(p3)

        # -------------------------------------------------------------
        # Phase 4: Agentic Workflows (Agents)
        # -------------------------------------------------------------
        p4 = AlignedTransformationPhase(
            phase_number=4,
            phase_name=get_kb(4, "name", "Phase 4: Agentic workflows (Agents)"),
            official_focus=get_kb(4, "focus", "Agents"),
            duration_weeks=get_kb(4, "duration_weeks", 8),
            transformation_objective=f"Deploy autonomous multi-agent pipelines that execute multi-step operational tasks across enterprise systems — from real-time anomaly detection to automated routing and work order staging — with mandatory human approval at key control gates.",
            story_connection=f"Enacts the operational breakthrough resolving '{challenge.title}' as demonstrated in the storyline scenario: {scenario.eci_interaction_flow}.",
            company_specific_context=f"Orchestrates end-to-end exception handling across {comp_name}'s physical line controllers and enterprise management software, directly avoiding {scenario.without_ai_flow}.",
            progression=f"Advances beyond interactive human-prompted copilots in Phase 3 to event-driven autonomous execution: agents detect deviations, correlate dependencies, and execute multi-step remedies under supervisory guardrails.",
            eci_role=f"ECI orchestrates specialized agent swarms that analyze telemetry in milliseconds, trigger physical diverters or notifications, and generate one-click supervisory sign-off cards with transparent reasoning traces.",
            expected_outcome=f"Measured cycle-time reduction on selected workflows against the Phase 0 baseline, with a human approving every critical action. {scenario.resolution_metric}",
            narrative_continuity=f"Automating a single workstation or production line solves localized bottlenecks, but can create unintended upstream or downstream imbalances; enterprise harmony requires coordinating operations plant-wide in Phase 5.",
            scene_intent=f"Visualizes an autonomous ECI agent detecting an anomaly at line speed, classifying the defect, signaling a physical diverter, and pinging the supervisor's tablet for instantaneous authorization.",
            official_explanation=get_kb(4, "explanation", default_phases[4]["explanation"]),
            official_deliverables=get_kb(4, "deliverables", default_phases[4]["deliverables"]),
        )
        phases.append(p4)

        # -------------------------------------------------------------
        # Phase 5: Coordinated Operations (Operations)
        # -------------------------------------------------------------
        p5 = AlignedTransformationPhase(
            phase_number=5,
            phase_name=get_kb(5, "name", "Phase 5: Coordinated operations (Operations)"),
            official_focus=get_kb(5, "focus", "Operations"),
            duration_weeks=get_kb(5, "duration_weeks", 10),
            transformation_objective=f"Unite specialized agentic workflows into a synchronized enterprise operations cockpit, optimizing global trade-offs across production lines, supply chain, maintenance schedules, and quality assurance while humans hold the final call.",
            story_connection=f"Scales the resolution of {challenge.title} across {comp_name}'s broader enterprise ecosystem, preventing localized speedups from causing secondary bottlenecks in related operational departments.",
            company_specific_context=f"Integrates {comp_name}'s production cells with upstream inventory, tooling replenishment, maintenance scheduling, and delivery logistics into a unified operations view.",
            progression=f"Broadens scope from single-line agentic automation in Phase 4 to plant-wide multi-agent collaboration: autonomous agents across departments communicate and negotiate trade-offs in real time.",
            eci_role=f"ECI acts as the central context broker and decision arbitrator, balancing line throughput against quality constraints and surfacing proactive bottleneck alerts with an auditable decision trail.",
            expected_outcome=f"Elimination of cross-departmental friction and communication lag; plant supervisors gain real-time holistic visibility and early warning before minor issues escalate into line stoppages.",
            narrative_continuity=f"Real-time operational coordination optimizes active day-to-day operations, but evaluating strategic reconfigurations, seasonal surges, or new product introductions without physical downtime requires virtual digital twin simulation in Phase 6.",
            scene_intent=f"Visualizes a unified operations cockpit at {comp_name} where multiple agents negotiate line balancing, maintenance windows, and dispatch orders in real time, presenting an auditable summary to plant leadership.",
            official_explanation=get_kb(5, "explanation", default_phases[5]["explanation"]),
            official_deliverables=get_kb(5, "deliverables", default_phases[5]["deliverables"]),
        )
        phases.append(p5)

        # -------------------------------------------------------------
        # Phase 6: Simulation and Optimisation (Simulation)
        # -------------------------------------------------------------
        p6 = AlignedTransformationPhase(
            phase_number=6,
            phase_name=get_kb(6, "name", "Phase 6: Simulation and optimisation (Simulation)"),
            official_focus=get_kb(6, "focus", "Simulation"),
            duration_weeks=get_kb(6, "duration_weeks", 12),
            transformation_objective=f"Construct a high-fidelity digital twin of {comp_name}'s operating environment to model complex operational scenarios, stress-test process changes virtually, and run continuous closed-loop parameter optimization with zero physical risk.",
            story_connection=f"Directly connects to the storyline's Beat 8 Future-State Reveal: turning the resolution of {challenge.title} into a self-improving, proprietary operational advantage that compounds with every production cycle.",
            company_specific_context=f"Simulates {comp_name}'s production cells, equipment wear profiles, and material flow dynamics under variable operating parameters and stress conditions{simulation_tag}.",
            progression=f"Achieves the apex of industrial AI maturity: transitions {comp_name} from reactive and proactive operational management into predictive, risk-free virtual stress-testing and automated closed-loop parameter tuning.",
            eci_role=f"ECI powers the digital twin simulation core, feeding historical Phase 1-5 operational data into physics and workflow models to forecast outcomes and test 'what-if' configurations before physical capital commitments.",
            expected_outcome=f"Decisions backed by rigorous simulated scenarios; capital expenditures protected from costly errors; continuous self-improving loop established between operations and planning.",
            narrative_continuity=f"Completes the 7-phase transformation journey, establishing the perpetual future-state operating model envisioned in Beat 8, ready to be initiated at Phase Zero.",
            scene_intent=f"Visualizes a complete 3D holographic digital twin of {comp_name}'s entire enterprise running accelerated scenario simulations, testing extreme edge cases in the virtual twin with zero risk to physical production.",
            official_explanation=get_kb(6, "explanation", default_phases[6]["explanation"]),
            official_deliverables=get_kb(6, "deliverables", default_phases[6]["deliverables"]),
        )
        phases.append(p6)

        return sorted(phases, key=lambda x: x.phase_number)


# Singleton instance
company_storyline_generator = CompanyStorylineGenerator()
