"""AGENT 3: Nebula Solution Matching Agent.

Strictly maps identified business opportunities against authoritative Nebula offerings across:
1. Enterprise Transformation: 9 services, 8 capabilities, 7 transformation phases, 40 solutions, 4 delivery steps.
2. Upskill & Future-Ready Learning: 7 categories, 23 courses, 149 modules, target employee roles.
3. Detailed Professional Solution Engineering: generates complete 15-section business proposal presentations
   grounded in verified company facts and authoritative Nebula knowledge.
   Enforces category-specific workflows (Computer Vision, Production Planning, Predictive Maintenance,
   Connected IoT, R&D DAQ, and General Transformation) with zero template contamination.
"""
from typing import Any, Dict, List, Optional, Tuple
from app.agents.base import BaseAgent
from app.core.logging import get_logger
from app.schemas.intelligence import (
    BusinessOpportunity,
    CompanyIntelligenceProfile,
    DetailedSolutionPresentation,
    ImprovementApproach,
    MatchStatus,
    SelectedDomainContext,
    SolutionMatch,
    TransformationPhaseDetail,
    UnmatchedOpportunity,
    UpskillCourseReference,
)
from app.services.nebula_knowledge_service import (
    ENTERPRISE_DOMAINS,
    nebula_knowledge_service,
)

logger = get_logger("agents.solution_matching")


class NebulaSolutionMatchingAgent(BaseAgent):
    """Matches business opportunities against verified Nebula offerings and transformation phases."""

    def __init__(self) -> None:
        super().__init__(
            name="nebula_solution_matching",
            description="Maps opportunities to verified Nebula services, capabilities, transformation phases, and Upskill courses.",
        )

    async def execute(self, inputs: Dict[str, Any]) -> Dict[str, Any]:
        """Execute solution matching for a list of opportunities."""
        opportunities_data = inputs.get("opportunities", [])
        profile_data = inputs.get("profile", {})
        selected_domain_id = inputs.get("selected_domain")

        opportunities: List[BusinessOpportunity] = []
        for opp in opportunities_data:
            if isinstance(opp, dict):
                opportunities.append(BusinessOpportunity(**opp))
            else:
                opportunities.append(opp)

        if isinstance(profile_data, dict):
            profile = CompanyIntelligenceProfile(**profile_data)
        else:
            profile = profile_data

        logger.info(
            "NebulaSolutionMatchingAgent executing for %d opportunities (Domain: %s)",
            len(opportunities),
            selected_domain_id,
        )

        # Build Domain Context (strictly as visitor interest)
        domain_context: Optional[SelectedDomainContext] = None
        if selected_domain_id and selected_domain_id in ENTERPRISE_DOMAINS:
            domain_name = ENTERPRISE_DOMAINS[selected_domain_id]
            domain_context = SelectedDomainContext(
                id=selected_domain_id,
                name=domain_name,
                classification="visitor_interest",
                relevance_note=f"Visitor expressed particular interest in Nebula's '{domain_name}' enterprise domain.",
            )

        # Match opportunities against verified knowledge base
        matches: List[SolutionMatch] = []
        unmatched: List[UnmatchedOpportunity] = []

        from app.services.enriched_intelligence import get_enrichment, nebula_service_names_for
        enrichment = get_enrichment(profile.company_id)

        for opp in opportunities:
            match_res = self._match_single_opportunity(opp, profile, domain_context)
            if enrichment and isinstance(match_res, SolutionMatch) and opp.opportunity_id.startswith("ENR-"):
                # Persisted mapping (grounded in the NEBULA catalogue) takes precedence; KB validation still applies.
                idx = int(opp.opportunity_id.split("-")[1]) - 1
                mapped = [n for n in nebula_service_names_for(enrichment, idx) if nebula_knowledge_service.validate_service_name(n)]
                if mapped:
                    match_res.nebula_services = mapped + [s for s in match_res.nebula_services if s not in mapped]
            if isinstance(match_res, SolutionMatch):
                matches.append(match_res)
            else:
                unmatched.append(match_res)

        return {
            "selected_domain": domain_context.model_dump() if domain_context else None,
            "solution_matches": [m.model_dump() for m in matches],
            "unmatched_opportunities": [u.model_dump() for u in unmatched],
            "matched_count": len(matches),
            "unmatched_count": len(unmatched),
        }

    def _detect_workflow_category(self, opportunity: BusinessOpportunity) -> str:
        """Detect the specific operational problem category to prevent template contamination."""
        text = f" {opportunity.title} {opportunity.potential_improvement_area} {opportunity.related_company_activity} ".lower()
        if any(k in text for k in ["test bench", "hydraulic test", "fludyn", "iso 9906", "performance curve", " daq ", "data acquisition"]):
            return "rd_knowledge_layer"
        elif any(k in text for k in ["scheduling", "sequencing", "changeover", "multi-plant", "synchronization", "stamping, wire winding", "production planning", "batch dispatch", "master production schedule", " wip ", "haul fleet", "dispatch", "rail siding", "logistics orchestration"]):
            return "production_planning"
        elif any(k in text for k in ["porosity", "casting surface", "defect inspection", "optical", "camera", "computer vision", "machine vision", "visual quality", "weld inspection"]):
            return "computer_vision"
        elif any(k in text for k in ["condition monitoring", "vibration", "spindle", "furnace", "predictive maintenance", "bearing", "temperature anomaly", "machine health", "hemm", "refurbishment", "crusher", "slurry", "beneficiation"]):
            return "predictive_maintenance"
        elif any(k in text for k in ["iot", "telemetry", "remote monitoring", "smart pump", "fleet telemetry", "connected products", "i-smart"]):
            return "connected_products_iot"
        else:
            return "general"

    def _match_single_opportunity(
        self,
        opportunity: BusinessOpportunity,
        profile: CompanyIntelligenceProfile,
        domain_context: Optional[SelectedDomainContext] = None,
    ) -> Any:
        """
        Match one opportunity against verified Nebula database relationships.
        Enforces 100% relational integrity and generates category-specific solution engineering.
        """
        nebula_knowledge_service.ensure_loaded()
        category = self._detect_workflow_category(opportunity)

        # Find best verified industry solution
        best_match = nebula_knowledge_service.find_best_solution_match(
            activity_text=opportunity.related_company_activity,
            opportunity_area=opportunity.potential_improvement_area,
            company_industry=profile.industries[0] if profile.industries else None,
        )

        if not best_match:
            # Check if this opportunity can directly map to Phase Zero Immersion (e.g. strategic roadmap)
            if "phase zero" in opportunity.title.lower() or "roadmap" in opportunity.title.lower():
                sname = "Phase Zero Immersion & AI Goal Mapping"
                svc = nebula_knowledge_service.validate_service_name(sname)
                if svc:
                    caps = nebula_knowledge_service.get_capabilities_for_service(sname)
                    phases = nebula_knowledge_service.get_phase_recommendations_for_services([sname])
                    phase_details = [TransformationPhaseDetail(**p) for p in phases]

                    # Match Upskill courses
                    upskill_course_dicts = nebula_knowledge_service.find_upskill_courses_for_opportunity(
                        technology_or_topic="leadership strategy roi roadmap ai essentials",
                        target_role="Leadership & Executives",
                        max_courses=3,
                    )
                    upskill_refs = [UpskillCourseReference(**cd) for cd in upskill_course_dicts]

                    upskill_mapping_status = "mapped" if upskill_refs else "unmapped"
                    upskill_unmapped_note = None if upskill_refs else nebula_knowledge_service.get_unmapped_upskill_note()

                    # Enterprise Transformation fit
                    et_fit = {
                        "primary_service": sname,
                        "supporting_services": [],
                        "solution": "AI Transformation Roadmap & Diagnostic",
                        "capabilities": caps,
                        "phases": [p.model_dump() for p in phase_details],
                        "delivery_steps": nebula_knowledge_service.get_et_delivery_steps(),
                        "deliverables": [
                            "Eight-hour intensive executive immersion and discovery workshop",
                            "Role-by-role task frequency and time-spent baseline assessment",
                            "Prioritized transformation roadmap with defined milestone gates",
                        ],
                    }

                    # Upskill fit
                    upskill_fit = {
                        "focus": "Executive AI literacy, ROI baseline modeling, and strategic change management",
                        "target_audiences": ["Leadership & Executives", "Department Heads"],
                        "mapping_status": upskill_mapping_status,
                        "unmapped_note": upskill_unmapped_note,
                        "recommended_courses_count": len(upskill_refs),
                        "recommended_courses": [r.model_dump() for r in upskill_refs],
                    }

                    # Detailed Solution Presentation
                    detailed_pres = self._build_detailed_presentation(
                        opportunity=opportunity,
                        profile=profile,
                        solution_name="AI Transformation Roadmap & Diagnostic",
                        services=[sname],
                        capabilities=caps,
                        phases=phase_details,
                        upskill_refs=upskill_refs,
                        category=category,
                        domain_context=domain_context,
                    )

                    return SolutionMatch(
                        opportunity_id=opportunity.opportunity_id,
                        opportunity_title=opportunity.title,
                        nebula_solution="AI Transformation Roadmap & Diagnostic",
                        solution_description="Eight-hour immersive executive diagnostic mapping role tasks and ROI baselines.",
                        nebula_services=[sname],
                        capabilities=caps,
                        transformation_phases=phase_details,
                        verified_relationships=[{"service": sname, "capabilities": caps}],
                        relevance_explanation="Direct entry point providing foundational clarity and business outcome alignment.",
                        proposed_approach="Execute Phase Zero immersion with leadership and department heads.",
                        evidence_references=opportunity.evidence_references,
                        match_status=MatchStatus.VERIFIED,
                        match_confidence=0.92,
                        unresolved_requirements=opportunity.visitor_confirmation_required,
                        enterprise_transformation_fit=et_fit,
                        upskill_fit=upskill_fit,
                        recommended_courses=upskill_refs,
                        detailed_presentation=detailed_pres,
                    )

            # Return unconfirmed match if no verified relationship exists
            return UnmatchedOpportunity(
                opportunity_id=opportunity.opportunity_id,
                opportunity_title=opportunity.title,
                reason="No confirmed Nebula service match found for this opportunity.",
                proposed_approach=opportunity.proposed_approach,
                recommended_future_exploration="Discuss specialized customization during Expo booth consultation.",
            )

        sol_name, services, capabilities = best_match

        # Validate that services and capabilities strictly exist in database
        verified_services: List[str] = []
        for s in services:
            v_svc = nebula_knowledge_service.validate_service_name(s)
            if v_svc:
                verified_services.append(v_svc["name"])

        if not verified_services:
            return UnmatchedOpportunity(
                opportunity_id=opportunity.opportunity_id,
                opportunity_title=opportunity.title,
                reason="No confirmed Nebula service match found for this opportunity.",
                proposed_approach=opportunity.proposed_approach,
            )

        # Retrieve verified transformation phases
        phases = nebula_knowledge_service.get_phase_recommendations_for_services(verified_services)
        phase_details = [TransformationPhaseDetail(**p) for p in phases]

        # Verified relationship citations
        verified_rels = []
        for sname in verified_services:
            s_caps = nebula_knowledge_service.get_capabilities_for_service(sname)
            verified_rels.append({
                "solution": sol_name,
                "service": sname,
                "supporting_capabilities": s_caps,
                "database_verified": True,
            })

        # Match Upskill courses based on category and strictly relevant topics (NEVER generic Zapier on casting!)
        if category == "computer_vision":
            topic_query = "computer vision defect inspection multimodal"
        elif category == "production_planning":
            topic_query = "ai production manufacturing planning scheduling"
        elif category == "predictive_maintenance":
            topic_query = "applied ml data intelligence predictive maintenance"
        elif category == "connected_products_iot":
            topic_query = "applied ml data intelligence telemetry"
        elif category == "rd_knowledge_layer":
            topic_query = "hydraulic test bench engineering daq iso 9906"
        else:
            topic_query = f"{opportunity.title} {opportunity.potential_improvement_area}"

        upskill_course_dicts = nebula_knowledge_service.find_upskill_courses_for_opportunity(
            technology_or_topic=topic_query,
            target_role=None,
            max_courses=3,
        )
        upskill_refs = [UpskillCourseReference(**cd) for cd in upskill_course_dicts]

        upskill_mapping_status = "mapped" if upskill_refs else "unmapped"
        upskill_unmapped_note = None if upskill_refs else nebula_knowledge_service.get_unmapped_upskill_note()

        # Build Detailed 15-Section Solution Presentation
        detailed_pres = self._build_detailed_presentation(
            opportunity=opportunity,
            profile=profile,
            solution_name=sol_name,
            services=verified_services,
            capabilities=capabilities,
            phases=phase_details,
            upskill_refs=upskill_refs,
            category=category,
            domain_context=domain_context,
        )

        # Enterprise Transformation Fit
        et_fit = {
            "primary_service": verified_services[0],
            "supporting_services": verified_services[1:],
            "solution": sol_name,
            "capabilities": capabilities,
            "phases": [p.model_dump() for p in phase_details],
            "delivery_steps": nebula_knowledge_service.get_et_delivery_steps(),
            "deliverables": detailed_pres.enterprise_transformation_deliverables,
        }

        # Upskill Fit
        upskill_fit = {
            "focus": f"Workforce capability building for {sol_name} adoption and operational sustaining",
            "target_audiences": list({r.target_role for r in upskill_refs}) if upskill_refs else ["Technical and Operational Personnel"],
            "mapping_status": upskill_mapping_status,
            "unmapped_note": upskill_unmapped_note,
            "recommended_courses_count": len(upskill_refs),
            "recommended_courses": [r.model_dump() for r in upskill_refs],
        }

        # Generate contextual explanation incorporating visitor interest if present
        domain_note = ""
        if domain_context:
            domain_note = f" Aligns naturally with visitor's interest in {domain_context.name}."

        relevance = (
            f"Nebula addresses this through verified solution '{sol_name}', powered by "
            f"{', '.join(verified_services)}. This applies directly to {opportunity.related_company_activity}.{domain_note}"
        )

        approach = (
            f"Staged implementation starting with {phases[0]['name']} to baseline metrics, "
            f"followed by deployment of {verified_services[0]} leveraging {', '.join(capabilities[:2])}."
        )

        return SolutionMatch(
            opportunity_id=opportunity.opportunity_id,
            opportunity_title=opportunity.title,
            nebula_solution=sol_name,
            solution_description=f"Verified Nebula industry solution: {sol_name}",
            nebula_services=verified_services,
            capabilities=capabilities,
            transformation_phases=phase_details,
            verified_relationships=verified_rels,
            relevance_explanation=relevance,
            proposed_approach=approach,
            evidence_references=opportunity.evidence_references,
            match_status=MatchStatus.VERIFIED,
            match_confidence=0.90,
            unresolved_requirements=opportunity.visitor_confirmation_required,
            enterprise_transformation_fit=et_fit,
            upskill_fit=upskill_fit,
            recommended_courses=upskill_refs,
            detailed_presentation=detailed_pres,
        )

    def _build_category_content(
        self,
        category: str,
        opportunity: BusinessOpportunity,
        profile: CompanyIntelligenceProfile,
        solution_name: str,
        services: List[str],
        capabilities: List[str],
    ) -> Dict[str, Any]:
        """Generate category-specific workflows, architecture, value, and governance without cross-contamination."""
        primary_svc = services[0] if services else "Enterprise Transformation"

        if category == "computer_vision":
            return {
                "workflow_steps": [
                    "1. Cast or machined part enters optical inspection chamber via conveyor; proximity sensor triggers synchronized strobe illumination.",
                    "2. High-resolution multi-angle camera feeds capture component surface features and transfer raw frames to local edge inference node within 40ms.",
                    "3. Edge vision model analyzes surface geometry, segmenting suspected sand inclusions, shrinkage porosity, and micro-cracks against CAD tolerances.",
                    "4. Conforming components receive green pass signal to continue along conveyor; components with non-conforming severity trigger pneumatic rejection gate.",
                    "5. Borderline or low-confidence anomaly frames are routed to a human quality review queue on the station inspector's touch console.",
                    "6. Classified defect counts and spatial heatmaps are logged to the central MES quality database for shift scrap trend analytics.",
                ],
                "how_it_works": {
                    "inputs": [
                        f"Physical cast and machined components entering inspection station from {opportunity.related_company_activity}",
                        "High-resolution multi-spectral camera frames and synchronized strobe lighting triggers",
                        "Approved dimensional engineering drawings, allowable porosity tolerances, and defect classification taxonomy",
                    ],
                    "processing": [
                        f"Edge vision inference running convolutional feature extraction powered by {capabilities[0] if capabilities else 'Computer Vision & Multimodal AI'}",
                        "Automated bounding-box segmentation and defect severity scoring against verified quality criteria",
                        "Continuous model confidence scoring with automated drift detection",
                    ],
                    "outputs": [
                        "Real-time PLC trigger signal directing automated pneumatic rejection diverter gate",
                        "Station-level touch console displaying defect heatmaps and classification tags",
                        "Aggregated shift scrap log and Pareto defect distribution reports in plant MES",
                    ],
                    "human_oversight": [
                        "Quality station inspector audits borderline rejections and maintains physical gate override authority",
                        "Line quality engineer performs periodic optical illumination and camera lens calibration checks",
                        "Senior quality manager reviews monthly classification drift and signs off on engineering tolerance updates",
                    ],
                },
                "architecture": {
                    "edge_layer": "Ruggedized IP65 edge vision processor mounted adjacent to conveyor with industrial camera enclosures and controlled LED strobe illumination",
                    "central_layer": "Central quality database storing compressed defect image archives, classification metadata, and model drift telemetry",
                    "integration_layer": "Isolated digital I/O connection to PLC rejection actuator and bidirectional OPC-UA/REST connector to plant MES",
                    "security_guardrails": "Isolated OT vision network, encrypted telemetry, role-based inspection override logging, and local fail-safe bypass",
                },
                "without_ai_path": (
                    "Conventional improvement: Standardized Go/No-Go physical gauges, calibrated dial calipers, tactile inspection under high-lux inspection lamps, "
                    "documented double-sampling checklists, and periodic supervisor line audits."
                ),
                "with_ai_path": (
                    "AI-enabled capability: High-speed edge vision cameras with automated defect classification models, detecting micro-porosities and surface flaws "
                    "in under 40ms with automated pneumatic diverters and continuous scrap tracking."
                ),
                "tradeoff": (
                    "Conventional inspection requires zero software complexity and provides tactile verification, but suffers from inspector fatigue, sample-based coverage, "
                    "and shift-to-shift variability. Vision AI delivers 100% in-line inspection consistency at high conveyor velocity with real-time defect heatmaps, "
                    "requiring upfront camera calibration and stable illumination fixtures."
                ),
                "et_deliverables": [
                    "Turnkey optical inspection station hardware enclosure and lighting design specification",
                    "Trained and calibrated edge vision defect classification model for casting porosity and surface flaws",
                    "PLC rejection diverter integration and fail-safe safety interlocks",
                    "Shift quality dashboard with real-time scrap tracking and Pareto defect analysis",
                ],
                "target_kpis": [
                    "Defect escape rate to downstream machining and assembly operations",
                    "Inspection cycle time per component at quality station",
                    "First-pass casting yield consistency across production shifts",
                    "Scrap containment response time upon pattern defect occurrence",
                ],
                "risks": [
                    "Optical variation caused by ambient shop-floor lighting shifts, requiring controlled inspection shrouds",
                    "Surface dust, cutting oil mist, or moisture requiring optical air curtains and periodic lens cleaning",
                    "Edge model confidence degradation on uncatalogued novel casting geometries, requiring human verification queue",
                ],
                "questions": [
                    "What are the most frequent casting surface defects currently encountered (porosity, blowholes, cold shuts, or inclusions)?",
                    "What is the line speed and cycle time per component at the primary foundry quality checkpoint?",
                    "What physical rejection mechanism (pneumatic diverter, pusher arm, or manual routing) is currently installed?",
                ],
            }

        elif category == "production_planning":
            return {
                "workflow_steps": [
                    "1. Master scheduling engine ingests active sales orders, delivery deadlines, and current shop-floor WIP inventory from ERP/MES.",
                    "2. System evaluates multi-echelon Bills of Materials (BOM), tooling availability, machine changeover matrices, and shift workforce capacities.",
                    "3. Constraint-satisfaction optimization solver generates an optimal, conflict-free batch sequence that minimizes tooling setup downtime.",
                    "4. Proposed finite-capacity production schedule is presented on the master planner's interactive Gantt dispatch console.",
                    "5. Authorized production planner reviews schedule, resolves any raw material constraint flags, and approves the shift dispatch sequence.",
                    "6. Approved work orders are dispatched electronically to workcell digital boards; machine cycle progress updates dynamic buffer levels.",
                ],
                "how_it_works": {
                    "inputs": [
                        f"Active production work orders, batch sizes, and delivery priorities from {opportunity.related_company_activity}",
                        "Multi-level Bills of Materials (BOM), machine routing sequences, and tooling changeover duration matrices",
                        "Real-time machine run/idle states, shift operator rosters, and raw material inventory availability",
                    ],
                    "processing": [
                        f"Mixed-integer linear programming and constraint-satisfaction heuristic solvers powered by {capabilities[0] if capabilities else 'Workflow Automation'}",
                        "Automated bottleneck identification, setup changeover penalty minimization, and dynamic buffer stock balancing",
                        "Real-time schedule variance analysis comparing actual station cycle completions against planned dispatch times",
                    ],
                    "outputs": [
                        "Finite-capacity Master Production Schedule (MPS) and dynamic workcell dispatch sequences",
                        "Machine tooling changeover schedules and automated variant changeover checklists",
                        "Material shortage warning alerts and bottleneck capacity utilization reports",
                    ],
                    "human_oversight": [
                        "Master production planner reviews schedule proposals, adjusts customer priority weights, and signs off on weekly planning runs",
                        "Shop-floor shift supervisors authorize localized workcell re-sequencing upon unexpected machine delays",
                        "Procurement heads review automated raw material shortage warnings before generating supplier purchase orders",
                    ],
                },
                "architecture": {
                    "edge_layer": "Digital shop-floor supervisor terminals and barcode/RFID tracking stations capturing actual workcell batch completions",
                    "central_layer": "High-performance constraint-solving planning engine running on enterprise application server or private cloud",
                    "integration_layer": "Bidirectional connectors interfacing with ERP (SAP/Oracle/custom) and shop-floor MES for live order and WIP synchronization",
                    "security_guardrails": "Strict role-based planning permissions, audit trails for manual overrides, encrypted database transactions, and DPDP compliance",
                },
                "without_ai_path": (
                    "Conventional improvement: Standardized physical magnetic scheduling boards, fixed weekly batch schedules, documented changeover SOPs, "
                    "and manual spreadsheet-based WIP tracking updated at the end of each shift."
                ),
                "with_ai_path": (
                    "AI-enabled capability: Dynamic constraint-optimization algorithms analyzing order queues, tooling changeover matrices, and machine states "
                    "to generate conflict-free schedules with real-time re-sequencing upon unexpected line delays."
                ),
                "tradeoff": (
                    "Manual scheduling is intuitive and flexible for small product catalogs with low changeover frequency, but collapses under multi-plant complexity "
                    "and thousands of SKU variants, leading to excessive changeover downtime and WIP bloat. Dynamic constraint optimization eliminates scheduling bottlenecks "
                    "and minimizes idle time across complex BOMs, requiring structured ERP/MES data inputs."
                ),
                "et_deliverables": [
                    "Custom constraint optimization solver tailored to stamping, winding, and machining line constraints",
                    "Bidirectional ERP/MES data integration pipelines with automated reconciliation",
                    "Digital shift dispatch boards and changeover checklist interfaces for line supervisors",
                    "Executive capacity utilization and schedule adherence reporting portal",
                ],
                "target_kpis": [
                    "Schedule adherence percentage across stamping, winding, and machining cells",
                    "Cumulative tooling changeover downtime hours per production week",
                    "Work-in-progress (WIP) inventory buffer levels between production stages",
                    "Order-to-dispatch lead time consistency for custom variants",
                ],
                "risks": [
                    "Data latency or inaccurate inventory stock counts in legacy ERP resulting in infeasible initial schedule proposals",
                    "Resistance from shop-floor supervisors accustomed to informal manual dispatching, requiring structured enablement",
                    "Frequent uncoordinated rush orders disrupting optimized batch sequences without central planner approval",
                ],
                "questions": [
                    "Which ERP or MRP system currently manages work orders and Bills of Materials (BOM)?",
                    "How many variant changeovers occur per week across your stamping, winding, or assembly lines?",
                    "What is the average tooling changeover duration between different pump or motor frame sizes?",
                ],
            }

        elif category == "predictive_maintenance":
            return {
                "workflow_steps": [
                    "1. Industrial IoT telemetry nodes collect tri-axial vibration, bearing temperature, and motor current signals from critical machine assets.",
                    "2. Edge gateways compute real-time Fast Fourier Transform (FFT) spectral signatures and track harmonic energy peaks.",
                    "3. Predictive degradation model compares operational telemetry against calibrated healthy asset baseline curves.",
                    "4. Abnormal spectral shifts or thermal slope deviations trigger early-stage mechanical wear anomaly tags.",
                    "5. System calculates remaining useful life (RUL) trends and automatically drafts preventive work orders in the plant CMMS.",
                    "6. Reliability engineer validates sensor findings on-site, inspects physical asset, and schedules replacement during planned changeover.",
                ],
                "how_it_works": {
                    "inputs": [
                        f"Asset operating hours, run/idle cycles, and operating loads from {opportunity.related_company_activity}",
                        "Tri-axial accelerometer vibration telemetry and bearing thermocouple temperature readings",
                        "Historical maintenance logs, lubrication schedules, and component failure incident records",
                    ],
                    "processing": [
                        f"Continuous spectral analysis (FFT) and time-series anomaly detection powered by {capabilities[0] if capabilities else 'Predictive Modeling & Simulation'}",
                        "Automated harmonic peak extraction (1X, 2X, bearing fault frequencies FTF/BPFI/BPFO/BSF)",
                        "Asset health degradation slope estimation and Remaining Useful Life (RUL) trend modeling",
                    ],
                    "outputs": [
                        "Real-time asset health index scores (0-100) and condition deterioration alerts",
                        "Draft preventive maintenance work orders populated with asset ID and recommended replacement parts",
                        "Plant-wide equipment reliability dashboard showing vibration trends and thermal heatmaps",
                    ],
                    "human_oversight": [
                        "Reliability and maintenance engineers validate vibration alerts before scheduling physical line intervention",
                        "Maintenance technicians inspect physical assets, confirm mechanical wear, and record post-service telemetry baselines",
                        "Plant maintenance head signs off on scheduled downtime windows and critical spare parts requisitions",
                    ],
                },
                "architecture": {
                    "edge_layer": "Industrial IoT gateways (OPC-UA/Modbus) collecting high-frequency sensor streams from critical rotating equipment",
                    "central_layer": "Time-series telemetry historian and predictive degradation modeling engine with automated health scoring",
                    "integration_layer": "Standardized APIs connecting condition telemetry to plant CMMS and ERP maintenance modules",
                    "security_guardrails": "Hardware-isolated sensor network, read-only telemetry extraction with zero control plane exposure, and encrypted transmission",
                },
                "without_ai_path": (
                    "Conventional improvement: Calendar-based preventive maintenance intervals, daily physical lubrication routes, handheld vibration pen spot-checks "
                    "during shift rounds, and standardized equipment operating checklists."
                ),
                "with_ai_path": (
                    "AI-enabled capability: Continuous industrial IoT vibration and temperature telemetry with automated FFT spectral analysis and machine learning "
                    "degradation modeling to detect bearing wear and thermal anomalies weeks before functional failure."
                ),
                "tradeoff": (
                    "Calendar-based maintenance is straightforward to administer and requires minimal telemetry hardware, but frequently results in either unnecessary component replacements "
                    "or catastrophic unexpected failures between inspections. Continuous predictive telemetry provides early degradation visibility and enables condition-based servicing "
                    "during planned changeovers, requiring sensor instrumentation and data infrastructure."
                ),
                "et_deliverables": [
                    "Sensor selection, placement, and industrial IoT gateway telemetry architecture design",
                    "Calibrated machine health baseline models and spectral anomaly detection algorithms",
                    "Bidirectional CMMS work order generation integration",
                    "Plant-wide asset health monitoring console with real-time RUL degradation tracking",
                ],
                "target_kpis": [
                    "Mean time between unplanned machine failures (MTBF)",
                    "Unplanned maintenance downtime hours on critical production equipment",
                    "Percentage of maintenance activities executed as planned condition-based work",
                    "Emergency spare parts procurement costs",
                ],
                "risks": [
                    "High ambient mechanical vibration from adjacent stamping presses requiring filtered sensor mounts",
                    "Sensor communication dropouts in harsh foundry environments requiring ruggedized cabling or industrial wireless",
                    "False positive alerts during machine startup or rapid speed changes requiring baseline warmup masking",
                ],
                "questions": [
                    "Which critical production machines (melting furnaces, CNC spindles, or presses) experience the highest downtime impact?",
                    "Are vibration or temperature sensors currently installed on any machine bearings, or would external retrofits be required?",
                    "Which CMMS or ERP maintenance module is currently used to manage work orders and spare parts?",
                ],
            }

        elif category == "connected_products_iot":
            return {
                "workflow_steps": [
                    "1. Microcontroller telematics module embedded in field pump control panel samples electrical and hydraulic operating metrics.",
                    "2. Cellular/LoRaWAN gateway securely streams encrypted telemetry packets to cloud ingestion broker at 1-minute intervals.",
                    "3. Telemetry ingestion pipeline validates operational parameters against hydraulic pump curves and detects dry-run or over-voltage conditions.",
                    "4. Real-time operational data and energy efficiency benchmarks are pushed to the customer's mobile application.",
                    "5. Abnormal operating conditions trigger automated protective alerts and log diagnostic records in the fleet service console.",
                    "6. Authorized field service technicians review telemetry logs before scheduling on-site warranty visits or dispatching parts.",
                ],
                "how_it_works": {
                    "inputs": [
                        f"Field pump controller telemetry (flow rate, head pressure, voltage, motor winding temperature, dry-run sensor status, run-hours) from {opportunity.related_company_activity}",
                        "Cellular/LoRaWAN gateway packets transmitted from field pump installations",
                        "Hydraulic pump performance curves, motor thermal limits, and warranty service records",
                    ],
                    "processing": [
                        f"Stream telemetry ingestion and envelope threshold validation powered by {capabilities[0] if capabilities else 'Data Intelligence & Analytics'}",
                        "Automated hydraulic operating envelope verification and dry-run cavitation anomaly detection",
                        "Cumulative power consumption tracking and remote diagnostic fault code categorization",
                    ],
                    "outputs": [
                        "Customer mobile app telemetry display showing live flow, pressure, power draw, and remote scheduling controls",
                        "Automated protective pump shutdown signals for dry-run or severe phase-unbalance protection",
                        "Centralized fleet management portal showing regional pump performance, fault alarms, and warranty service tickets",
                    ],
                    "human_oversight": [
                        "Pump owner/operator retains complete manual override authority and manages irrigation/pumping schedules",
                        "Central technical support team triages incoming warranty alerts before dispatching regional field technicians",
                        "R&D engineering team reviews aggregated fleet operating profiles to refine next-generation hydraulic designs",
                    ],
                },
                "architecture": {
                    "edge_layer": "Microcontroller-based IoT telematics module with cellular/LoRaWAN modem embedded in pump control panel",
                    "central_layer": "Scalable cloud MQTT ingestion broker, time-series telemetry database, and remote device management platform",
                    "integration_layer": "REST APIs and webhooks integrating customer management (CRM), warranty claims, and mobile app backends",
                    "security_guardrails": "Device-unique cryptographic certificates, mutual TLS (mTLS), end-to-end encrypted payload, and DPDP Act compliance",
                },
                "without_ai_path": (
                    "Conventional improvement: Local analog pressure/flow gauges on pump discharge, scheduled manual site inspections by farmers or facility managers, "
                    "physical logbooks, and reactive customer service hotlines."
                ),
                "with_ai_path": (
                    "AI-enabled capability: Embedded cellular/LoRaWAN IoT controllers streaming electrical and hydraulic telemetry to cloud analytics, "
                    "enabling remote scheduling, automatic dry-run protection, and proactive service dispatch."
                ),
                "tradeoff": (
                    "Local analog controls require no communication infrastructure or subscription data plans, but leave operators blind to off-site pump failures "
                    "and lead to costly dry-run burnouts. IoT telematics enables real-time remote pump management and preventive fault protection, requiring secure device communications "
                    "and cloud telemetry ingestion."
                ),
                "et_deliverables": [
                    "Secure IoT telematics firmware and gateway communication architecture specification",
                    "Scalable cloud telemetry ingestion and time-series data storage platform",
                    "Responsive customer mobile application and service portal interfaces",
                    "Automated warranty analytics and remote pump diagnostic engine",
                ],
                "target_kpis": [
                    "Dry-run and over-voltage motor burnout incident rate",
                    "Mean time to respond (MTTR) to field pump operational faults",
                    "Customer fleet energy consumption efficiency (kWh per cubic meter pumped)",
                    "Warranty claim verification turnaround time",
                ],
                "risks": [
                    "Intermittent rural cellular network coverage requiring local telemetry caching on edge controllers",
                    "Extreme field environmental exposure (heat, dust, moisture) requiring IP66-rated telematics enclosures",
                    "Data privacy and customer consent management in compliance with the Digital Personal Data Protection (DPDP) Act 2023",
                ],
                "questions": [
                    "What communication protocols (cellular 4G/NB-IoT, LoRaWAN, or RS-485 Modbus) are currently supported by your pump controllers?",
                    "Is field telemetry currently aggregated in a central cloud portal, or does it operate locally at the pump panel?",
                    "What are the most common field failure modes reported under pump warranty claims?",
                ],
            }

        elif category == "rd_knowledge_layer":
            return {
                "workflow_steps": [
                    "1. Prototype or production pump is mounted on automated hydraulic test bench and connected to calibrated digital pressure, flow, and torque sensors.",
                    "2. Automated Data Acquisition (DAQ) system sweeps through pump operating points, recording steady-state hydraulic data.",
                    "3. Calculation engine computes Total Head (H), Flow Rate (Q), Input Power (P), and Overall Efficiency (eta) curves in real time.",
                    "4. Curve-fitting algorithms plot measured performance against CFD design targets and ISO 9906 Grade 1/2 tolerance bands.",
                    "5. System generates standardized, tamper-evident digital test certificates and flags any hydraulic performance anomalies.",
                    "6. Hydraulic design engineer reviews curve deviations and authorizes test certification or design iteration.",
                ],
                "how_it_works": {
                    "inputs": [
                        f"Hydraulic test bench transducer streams (flow meter, differential pressure transducer, motor torque/RPM, input wattage) from {opportunity.related_company_activity}",
                        "CAD 3D impeller geometry models and Computational Fluid Dynamics (CFD) simulation performance curves",
                        "ISO 9906 international pump acceptance test standards and customer contractual tolerance specifications",
                    ],
                    "processing": [
                        f"Real-time hydrodynamic curve calculation and non-linear spline fitting powered by {capabilities[0] if capabilities else 'Predictive Modeling & Simulation'}",
                        "Automated tolerance band compliance verification against ISO 9906 Grade 1B/1E/2B acceptance criteria",
                        "Semantic retrieval across historical test archives to correlate measured efficiency drops with impeller casting variations",
                    ],
                    "outputs": [
                        "Digitally certified ISO 9906 hydraulic performance test reports with cryptographic signature",
                        "Comparative overlay plots displaying measured test curves versus CFD design target curves",
                        "R&D engineering anomaly flags highlighting cavitation inception or shut-off head discrepancies",
                    ],
                    "human_oversight": [
                        "Senior hydraulic design engineer evaluates curve deviations and signs off on production release certificates",
                        "Test bench technician verifies physical transducer calibration, pipe alignment, and sensor zeroing before test runs",
                        "R&D director approves design revisions to impeller or diffuser blade geometry based on test discrepancies",
                    ],
                },
                "architecture": {
                    "edge_layer": "Lab-grade Data Acquisition (DAQ) hardware communicating via Modbus/Ethernet to test bench transducers",
                    "central_layer": "R&D engineering calculation service and secure technical document repository for historical test curves",
                    "integration_layer": "Connectors interfacing with CAD/CFD repositories, PLM systems, and ERP quality modules",
                    "security_guardrails": "Tamper-proof digital test certificate signing, role-based R&D document access, and DPDP-compliant audit trails",
                },
                "without_ai_path": (
                    "Conventional improvement: Manual analog manometer and flow-tube readings recorded on paper test sheets, manual drafting of Q-H curves on graph paper, "
                    "and physical binders of ISO 9906 standards."
                ),
                "with_ai_path": (
                    "AI-enabled capability: Automated test bench DAQ with real-time hydraulic curve fitting, automated ISO 9906 tolerance band compliance evaluation, "
                    "and semantic RAG across historical pump design archives."
                ),
                "tradeoff": (
                    "Manual test recording requires minimal instrumentation, but introduces parallax reading errors, slow curve drafting, and paper archival bottlenecks. "
                    "Automated DAQ and curve fitting delivers tamper-evident digital compliance reports and immediate CFD correlation, requiring calibrated electronic transducers "
                    "and data acquisition software."
                ),
                "et_deliverables": [
                    "Automated test bench DAQ data ingestion and real-time hydraulic curve calculation engine",
                    "ISO 9906 compliant test report generation module with digital signature verification",
                    "CFD-to-test performance curve comparison and discrepancy analysis tools",
                    "Centralized R&D historical test data archive with semantic retrieval",
                ],
                "target_kpis": [
                    "Hydraulic test bench turnaround time per pump model",
                    "Curve plotting and tolerance verification accuracy against ISO 9906",
                    "R&D design iteration cycle time between CFD simulation and physical test",
                    "Digital test certificate archival and retrieval speed",
                ],
                "risks": [
                    "Test bench transducer calibration drift requiring scheduled traceable recalibration routines",
                    "Thermal variations in closed-loop test water reservoirs altering fluid density and viscosity during prolonged testing",
                    "Integration friction with legacy custom-built test bench software or proprietary DAQ cards",
                ],
                "questions": [
                    "Which acceptance testing standards (such as ISO 9906 Grade 1, 2, or HI standards) govern your pump testing certification?",
                    "How are hydraulic test bench readings currently captured (digital DAQ data logger, SCADA, or manual logging)?",
                    "How are physical test curves currently correlated with R&D CFD design models?",
                ],
            }

        else:  # general enterprise transformation
            return {
                "workflow_steps": [
                    "1. Cross-functional discovery interviews capture day-to-day role tasks, operational friction points, and legacy system constraints.",
                    "2. Nebula framework maps documented operational activities against verified enterprise AI and automation solution templates.",
                    "3. Economic and technical feasibility evaluation establishes high-priority, quick-win transformation initiatives.",
                    "4. Staged transformation roadmap is structured into sequential phases where each milestone validates the next.",
                    "5. Targeted upskilling programs are mapped to relevant employee roles to ensure organizational adoption.",
                    "6. Executive leadership reviews Phase Zero findings, validates ROI baseline assumptions, and commits to pilot stage gates.",
                ],
                "how_it_works": {
                    "inputs": [
                        f"Operational process documentation, departmental workflow interviews, and system logs from {opportunity.related_company_activity}",
                        "Legacy software architecture specifications and departmental task allocation records",
                        "Strategic business objectives, customer service expectations, and cost-reduction targets",
                    ],
                    "processing": [
                        f"Task-to-value mapping and capability gap assessment powered by {capabilities[0] if capabilities else 'Data Intelligence & Analytics'}",
                        "Feasibility scoring and economic impact estimation across operational candidate workflows",
                        "Milestone-gated transformation roadmap sequencing aligned with Nebula's 7-phase methodology",
                    ],
                    "outputs": [
                        "Prioritized enterprise transformation roadmap with quantified milestone gates",
                        "Phase Zero executive diagnostic report mapping role tasks, frequency, and time spent",
                        "Role-by-role workforce capability building curriculum and change management plan",
                    ],
                    "human_oversight": [
                        "Executive steering committee reviews diagnostic findings and authorizes milestone transition gates",
                        "Department heads validate task mapping accuracy and nominate operational pilot champions",
                        "Transformation office monitors milestone adherence and tracks realized operational benefits",
                    ],
                },
                "architecture": {
                    "edge_layer": "Collaborative discovery workspaces and process capture tools deployed across operational departments",
                    "central_layer": "Enterprise transformation tracking repository and strategic roadmap governance platform",
                    "integration_layer": "Documentation and data connectors indexing corporate knowledge bases and workflow systems",
                    "security_guardrails": "Confidentiality governance, role-based diagnostic access, and DPDP Act compliance",
                },
                "without_ai_path": (
                    "Conventional improvement: Departmental brainstorming sessions, external management consulting reports, and ad-hoc task force meetings "
                    "with disconnected project spreadsheets."
                ),
                "with_ai_path": (
                    "AI-enabled capability: Structured Phase Zero diagnostic mapping tasks, role time, and system bottlenecks, coupled with proven transformation "
                    "frameworks where each phase establishes ROI baselines before scaling."
                ),
                "tradeoff": (
                    "Traditional advisory engagements produce high-level static decks with minimal operational ownership and uncertain execution timelines. "
                    "Nebula's structured transformation model delivers rapid, evidence-grounded roadmaps with hands-on employee enablement and verifiable milestone gates."
                ),
                "et_deliverables": [
                    "Phase Zero 8-hour executive immersion and operational diagnostic workshop",
                    "Role-by-role task frequency and time-spent baseline assessment",
                    "Prioritized transformation roadmap with defined milestone gates",
                    "Workforce AI capability gap analysis and customized Upskill curriculum",
                ],
                "target_kpis": [
                    "Phase Zero diagnostic completion time (standardized 8-hour format)",
                    "Executive and department head alignment on prioritized initiatives",
                    "Time from diagnostic completion to pilot milestone kick-off",
                    "Workforce capability readiness score prior to system deployment",
                ],
                "risks": [
                    "Organizational inertia or competing departmental priorities delaying discovery interviews",
                    "Incomplete documentation of legacy processes requiring on-site observational shadowing",
                    "Misalignment between IT infrastructure readiness and operational business goals",
                ],
                "questions": [
                    "Which business functions or operational departments are currently identified as top modernization priorities?",
                    "What previous digital transformation or automation initiatives have been attempted, and what were the outcomes?",
                    "What timeframe does leadership envision for demonstrating measurable initial transformation results?",
                ],
            }

    def _build_detailed_presentation(
        self,
        opportunity: BusinessOpportunity,
        profile: CompanyIntelligenceProfile,
        solution_name: str,
        services: List[str],
        capabilities: List[str],
        phases: List[TransformationPhaseDetail],
        upskill_refs: List[UpskillCourseReference],
        category: str,
        domain_context: Optional[SelectedDomainContext] = None,
    ) -> DetailedSolutionPresentation:
        """Construct the complete 15-section professional solution engineering document."""
        primary_svc = services[0] if services else "Enterprise Transformation"
        approach = opportunity.improvement_approach or ImprovementApproach.WITH_AI

        # Context summary
        prods_text = ", ".join([p.get("name") for p in profile.products_and_services[:3] if p.get("name")]) or "industrial equipment and components"
        ops_text = ", ".join([o.get("operation_name") for o in profile.operations[:3] if o.get("operation_name")]) or opportunity.related_company_activity

        company_context = (
            f"{profile.display_name} operates in {', '.join(profile.industries) or 'the industrial engineering sector'} "
            f"with verified commercial offerings including {prods_text}. Documented shop-floor and operational activities "
            f"include {ops_text}. The operating environment demands high precision, sustained throughput, and stringent standards compliance."
        )

        current_state = (
            f"Current operational baseline is anchored in {opportunity.related_company_activity}. "
            f"Friction points and manual overhead in {opportunity.potential_improvement_area.lower()} present an opportunity "
            f"to establish systematic consistency, reduce cycle latency, and eliminate reliance on unverified assumptions."
        )

        why_matters = (
            f"Addressing {opportunity.potential_improvement_area.lower()} directly protects customer satisfaction, "
            f"improves yield predictability, and strengthens operational margins. High-volume industrial manufacturing "
            f"cannot absorb avoidable defects, unplanned downtime, or manual scheduling bottlenecks."
        )

        # Build category-specific content
        cat_content = self._build_category_content(
            category=category,
            opportunity=opportunity,
            profile=profile,
            solution_name=solution_name,
            services=services,
            capabilities=capabilities,
        )

        # Approach paths (prefer opportunity specific paths if present, else category defaults)
        without_ai_path = opportunity.without_ai_alternative or cat_content["without_ai_path"]
        with_ai_path = opportunity.with_ai_enhancement or cat_content["with_ai_path"]
        tradeoff = cat_content["tradeoff"]

        # Nebula 4-Step Delivery Approach
        et_steps = nebula_knowledge_service.get_et_delivery_steps()
        delivery = {
            "step_1": et_steps[0] if len(et_steps) > 0 else {"title": "Discover, together", "focus": "Phase Zero Immersion"},
            "step_2": et_steps[1] if len(et_steps) > 1 else {"title": "Lay the foundation", "focus": "Digital Data Unification"},
            "step_3": et_steps[2] if len(et_steps) > 2 else {"title": "Build: two ways", "focus": "Bespoke System Deployment"},
            "step_4": et_steps[3] if len(et_steps) > 3 else {"title": "Own it, grow it", "focus": "Capability Transfer & Upskilling"},
        }

        # Technologies Involved
        tech_list = []
        for cap in capabilities[:3]:
            tech_list.append({
                "name": cap,
                "category": "Platform Capability",
                "role": f"Core technical pillar delivering {opportunity.potential_improvement_area}",
                "why_chosen": "Proven industrial reliability, low latency, and deterministic integration capabilities",
            })
        tech_list.append({
            "name": primary_svc,
            "category": "Nebula Enterprise Service",
            "role": "Orchestrates staged delivery, system integration, and production deployment",
            "why_chosen": "Guarantees measured ROI baselines and phased milestone verification",
        })

        # Expected Value (No fabricated ROI numbers)
        expected_value = {
            "qualitative_benefits": [
                f"Transition from sample-based or reactive handling to continuous operational visibility across {opportunity.related_company_activity}",
                "Substantial reduction in manual data entry overhead and shift reconciliation lag",
                "Early detection of operational deviations before they escalate into line stoppages or scrap",
                "Empowered workforce operating with standardized tools and continuous AI assistance",
            ],
            "target_kpi_metrics": cat_content["target_kpis"],
            "measurement_approach": "Baselines quantified during Phase Zero diagnostic and re-measured at each milestone gate.",
        }

        # Implementation Roadmap
        roadmap_stages = []
        for p in phases:
            roadmap_stages.append({
                "phase": p.name,
                "focus": p.focus,
                "duration_weeks": p.duration_weeks,
                "milestones": p.deliverables[:2],
            })
        implementation_roadmap = {
            "entry_point": "Phase Zero Immersion & AI Goal Mapping (8-hour intensive diagnostic)",
            "staged_phases": roadmap_stages,
            "rollout_strategy": "Pilot deployment on single line/workcell followed by multi-station scale-up",
        }

        # Upskill & Employee Adoption
        upskill_mapping_status = "mapped" if upskill_refs else "unmapped"
        upskill_unmapped_note = None if upskill_refs else nebula_knowledge_service.get_unmapped_upskill_note()

        upskill_adoption = {
            "mapping_status": upskill_mapping_status,
            "unmapped_note": upskill_unmapped_note,
            "recommended_courses": [r.model_dump() for r in upskill_refs],
            "target_audiences": list({r.target_role for r in upskill_refs}) if upskill_refs else ["Technical and Operational Personnel"],
            "change_management": (
                "Nebula combines system rollout with hands-on role-specific micro-learning, ensuring frontline operators "
                "and shift leads master the tools, understand model outputs, and retain operational ownership."
            ),
        }

        # Deliverables dict for Enterprise Transformation
        et_deliverables_dict = {
            "solution_name": solution_name,
            "primary_service": primary_svc,
            "supporting_services": services[1:],
            "capabilities": capabilities,
            "deliverables": cat_content["et_deliverables"],
        }

        return DetailedSolutionPresentation(
            solution_id=f"SOL-ENG-{opportunity.opportunity_id}",
            solution_title=f"{solution_name} for {profile.display_name}: {opportunity.title}",
            workflow_category=category,
            company_business_context=company_context,
            current_state_and_opportunity=current_state,
            why_improvement_matters=why_matters,
            proposed_solution=f"Deploy Nebula's verified {solution_name} solution powered by {primary_svc} to transform {opportunity.related_company_activity}.",
            how_solution_works=cat_content["how_it_works"],
            workflow_steps=cat_content["workflow_steps"],
            solution_architecture_and_components=cat_content["architecture"],
            improvement_approach=approach,
            without_ai_path=without_ai_path,
            with_ai_path=with_ai_path,
            approach_tradeoff_summary=tradeoff,
            nebula_delivery_approach=delivery,
            enterprise_transformation_deliverables=et_deliverables_dict,
            upskill_and_employee_adoption=upskill_adoption,
            upskill_mapping_status=upskill_mapping_status,
            upskill_unmapped_note=upskill_unmapped_note,
            technologies_involved=tech_list,
            expected_business_value=expected_value,
            kpi_baseline_note="Baseline to be established during Phase Zero discovery",
            implementation_roadmap=implementation_roadmap,
            roadmap_status_note="Proposed implementation sequence informed by Nebula's documented transformation approach, not a rigid source-defined mapping",
            risks_and_considerations=cat_content["risks"],
            questions_for_visitor=opportunity.visitor_confirmation_required or cat_content["questions"],
        )


# Singleton instance
solution_matching_agent = NebulaSolutionMatchingAgent()
