"""Pydantic schemas for Phase 3 Intelligence & Solution Matching Engine."""
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class OpportunityClassification(str, Enum):
    """Evidence grounding classification for identified opportunities."""
    CONFIRMED = "CONFIRMED"
    INFERRED = "INFERRED"
    ASSUMED = "ASSUMED"
    RECOMMENDED = "RECOMMENDED"
    UNKNOWN = "UNKNOWN"


class ImprovementApproach(str, Enum):
    """Categorisation of how an operational improvement is approached."""
    WITHOUT_AI = "without_ai"   # Conventional: standardisation, digitisation, structured records, dashboards, SOPs
    WITH_AI = "with_ai"         # AI-enabled: computer vision, predictive ML, NLP, multi-agent workflows, robotics, digital twins
    HYBRID = "hybrid"           # Conventional digital foundation as prerequisite to AI enhancement


class MatchStatus(str, Enum):
    """Status of solution matching against verified Nebula catalog."""
    VERIFIED = "verified"
    UNMATCHED = "unmatched"
    NEEDS_REVIEW = "needs_review"


class CompanyIdentityResolution(BaseModel):
    """Result of resolving company identity from inputs."""
    resolved: bool
    status: str = Field(..., description="'resolved', 'ambiguous', or 'not_found'")
    company_id: Optional[str] = None
    display_name: Optional[str] = None
    legal_name: Optional[str] = None
    domain: Optional[str] = None
    website_url: Optional[str] = None
    resolution_method: str = Field(..., description="e.g. 'company_id', 'exact_name', 'alias', 'ilike'")
    ambiguous_candidates: Optional[List[Dict[str, Any]]] = None
    message: Optional[str] = None


class CompanyIntelligenceProfile(BaseModel):
    """Structured understanding of a target enterprise assembled by Agent 1."""
    company_id: str
    display_name: str
    legal_name: Optional[str] = None
    website_url: Optional[str] = None
    website_domain: Optional[str] = None
    overview: str = Field(default="UNKNOWN", description="Company business summary")
    verification_status: str
    confidence_score: float = 0.0
    
    # Structural dimensions
    industries: List[str] = Field(default_factory=list)
    locations: List[Dict[str, Any]] = Field(default_factory=list)
    products_and_services: List[Dict[str, Any]] = Field(default_factory=list)
    operations: List[Dict[str, Any]] = Field(default_factory=list)
    manufacturing_processes: List[str] = Field(default_factory=list)
    technologies_and_standards: List[Dict[str, Any]] = Field(default_factory=list)
    markets_and_segments: List[str] = Field(default_factory=list)
    
    # Assets & Evidence
    logos: List[Dict[str, Any]] = Field(default_factory=list)
    evidence_sources: List[Dict[str, Any]] = Field(default_factory=list)
    
    # Explicit gaps & unknowns
    missing_information: List[str] = Field(default_factory=list)
    data_quality_flags: List[str] = Field(default_factory=list)


class BusinessOpportunity(BaseModel):
    """Opportunity identified by Agent 2 based on documented operations."""
    opportunity_id: str = Field(..., description="Unique ID, e.g. OPP-001")
    title: str = Field(..., description="Clear opportunity title")
    related_company_activity: str = Field(..., description="Documented operation or product providing the basis")
    supporting_evidence: List[str] = Field(default_factory=list, description="Specific documented facts from company profile")
    potential_improvement_area: str = Field(..., description="e.g. Quality inspection, Predictive maintenance, Process automation")
    relevance_explanation: str = Field(..., description="Why this opportunity is relevant to the company's verified activities")
    proposed_approach: str = Field(..., description="Technical AI/automation approach")
    expected_business_benefit: str = Field(..., description="Qualitative business outcome without fabricated numbers")
    visitor_confirmation_required: List[str] = Field(default_factory=list, description="Questions/assumptions requiring visitor input")
    confidence_level: float = Field(default=0.8, ge=0.0, le=1.0)
    classification: OpportunityClassification = Field(default=OpportunityClassification.INFERRED)
    evidence_references: List[str] = Field(default_factory=list, description="URLs or content hashes")
    
    # Phase 4.5 Enhancement: Improvement Approach & Feasibility
    improvement_approach: ImprovementApproach = Field(
        default=ImprovementApproach.WITH_AI,
        description="Categorisation: 'without_ai' (conventional), 'with_ai' (AI-enabled), or 'hybrid'"
    )
    without_ai_alternative: Optional[str] = Field(
        default=None,
        description="Conventional improvement path: standardisation, digitisation, structured logs, SOPs, checklists"
    )
    with_ai_enhancement: Optional[str] = Field(
        default=None,
        description="How AI elevates or accelerates this beyond conventional methods (CV, agents, ML, digital twins)"
    )
    prerequisites_and_dependencies: List[str] = Field(
        default_factory=list,
        description="Required data assets, systems, instrumentation, or process stability before rollout"
    )
    priority_score: float = Field(default=0.8, ge=0.0, le=1.0, description="Overall feasibility and impact score")
    feasibility: str = Field(default="HIGH", description="'HIGH', 'MEDIUM', or 'FOUNDATIONAL'")


class TransformationPhaseDetail(BaseModel):
    """Relevant transformation phase recommendation."""
    phase_number: int
    name: str
    focus: str
    duration_weeks: Optional[int] = None
    objectives: List[str] = Field(default_factory=list)
    deliverables: List[str] = Field(default_factory=list)
    relevance_justification: str


class UpskillCourseReference(BaseModel):
    """Reference to an authoritative Nebula Upskill course mapped to an opportunity or role."""
    course_id: str = Field(..., description="e.g. 'genai-prompting', 'cv-inspection'")
    course_title: str = Field(..., description="Title from authoritative 23-course catalogue")
    category: str = Field(..., description="One of 7 categories, e.g. 'ai-foundations', 'automation'")
    target_role: str = Field(..., description="Target employee audience: Leadership, Operations, Engineers, Analysts, etc.")
    modules_count: int = Field(default=0, description="Total modules in this course")
    relevant_modules: List[str] = Field(default_factory=list, description="Specific relevant module titles from the 149 modules")
    learning_outcome: str = Field(default="", description="Practical workplace capability delivered by course")


class DetailedSolutionPresentation(BaseModel):
    """Comprehensive 15-section professional solution engineering presentation for an opportunity."""
    # 1. Solution Identity
    solution_id: str = Field(..., description="Unique solution ID, e.g. SOL-ENG-001")
    solution_title: str = Field(..., description="Clear, professional solution title")
    workflow_category: Optional[str] = Field(
        default=None,
        description="'computer_vision', 'production_planning', 'predictive_maintenance', 'connected_products_iot', 'rd_knowledge_layer', 'workflow_automation', 'general'"
    )
    
    # 2. Company Business Context
    company_business_context: str = Field(
        ...,
        description="Understanding of company's verified business activities, products, operations and operating environment"
    )
    
    # 3. Current State & Improvement Opportunity
    current_state_and_opportunity: str = Field(
        ...,
        description="Operational baseline, friction points, manual overhead, and potential improvement area"
    )
    
    # 4. Why Improvement Matters
    why_improvement_matters: str = Field(
        ...,
        description="Strategic and operational importance: cycle time, consistency, yield, compliance, customer trust"
    )
    
    # 5. Proposed Solution
    proposed_solution: str = Field(
        ...,
        description="Clear, actionable solution design specifying end-to-end operational workflow"
    )
    
    # 6. How the Solution Works (Operational Mechanics & Step-by-Step Workflow)
    how_solution_works: Dict[str, Any] = Field(
        default_factory=dict,
        description="Operational flow: inputs, core processing, outputs, human involvement/oversight"
    )
    workflow_steps: List[str] = Field(
        default_factory=list,
        description="Numbered, logical end-to-end operational steps"
    )
    
    # 7. Solution Architecture & Technical Components
    solution_architecture_and_components: Dict[str, Any] = Field(
        default_factory=dict,
        description="Components, edge/devices, central services, data layer, integration connectors (ERP/MES/SCADA), human approval"
    )
    
    # 8. Improvement Approach Comparison (Without AI / With AI / Hybrid)
    improvement_approach: ImprovementApproach = Field(..., description="without_ai, with_ai, or hybrid")
    without_ai_path: Optional[str] = Field(
        default=None,
        description="How this is addressed conventionally (digitised checklists, standardised forms, SOPs, manual review)"
    )
    with_ai_path: Optional[str] = Field(
        default=None,
        description="How AI powers or automates the capability (vision models, predictive ML, LLM agents, simulation)"
    )
    approach_tradeoff_summary: Optional[str] = Field(
        default=None,
        description="Objective comparison: conventional foundation vs AI automation tradeoffs"
    )
    
    # 9. Nebula Enterprise Transformation Pathway
    nebula_delivery_approach: Dict[str, Any] = Field(
        default_factory=dict,
        description="Nebula 4-step delivery: Discover together, Lay foundation, Build your way, Own & grow"
    )
    enterprise_transformation_deliverables: Optional[Dict[str, Any]] = Field(
        default=None,
        description="Specific verified services, capabilities, and deliverables delivered by Nebula"
    )
    
    # 10. Nebula Upskill Pathway
    upskill_and_employee_adoption: Dict[str, Any] = Field(
        default_factory=dict,
        description="Target employee roles, recommended courses from 23 Upskill catalog, change management"
    )
    upskill_mapping_status: Optional[str] = Field(
        default="mapped",
        description="'mapped' or 'unmapped'"
    )
    upskill_unmapped_note: Optional[str] = Field(
        default=None,
        description="Note if no verified course maps: 'No directly verified Upskill course or module mapping was found for this requirement.'"
    )
    
    # 11. Technologies Involved
    technologies_involved: List[Dict[str, str]] = Field(
        default_factory=list,
        description="Verified technologies: name, category, role in solution, why chosen"
    )
    
    # 12. Expected Business Value & Measurable KPIs
    expected_business_value: Dict[str, Any] = Field(
        default_factory=dict,
        description="Qualitative operational benefits, KPI targets without fabricated financial ROI"
    )
    kpi_baseline_note: Optional[str] = Field(
        default="Baseline to be established during Phase Zero discovery",
        description="Anti-hallucination baseline notice"
    )
    
    # 13. Implementation Roadmap
    implementation_roadmap: Dict[str, Any] = Field(
        default_factory=dict,
        description="Phased rollout: entry diagnostic, foundation, pilot, full scale, review"
    )
    roadmap_status_note: Optional[str] = Field(
        default="Proposed implementation sequence informed by Nebula's documented transformation approach, not a rigid source-defined mapping",
        description="Explicit clarification of roadmap authority"
    )
    
    # 14. Governance, Risks & Prerequisites
    risks_and_considerations: List[str] = Field(
        default_factory=list,
        description="Technical, operational, and data governance considerations (e.g. lighting variation, DPDP compliance)"
    )
    
    # 15. Visitor Discovery Questions
    questions_for_visitor: List[str] = Field(
        default_factory=list,
        description="Specific clarifying questions to confirm with the visitor at the Expo booth before treating as requirement"
    )


class SolutionMatch(BaseModel):
    """Verified mapping of an opportunity to Nebula offerings by Agent 3."""
    opportunity_id: str
    opportunity_title: str
    nebula_solution: Optional[str] = None
    solution_description: Optional[str] = None
    nebula_services: List[str] = Field(default_factory=list)
    capabilities: List[str] = Field(default_factory=list)
    transformation_phases: List[TransformationPhaseDetail] = Field(default_factory=list)
    verified_relationships: List[Dict[str, Any]] = Field(default_factory=list)
    relevance_explanation: str
    proposed_approach: str
    evidence_references: List[str] = Field(default_factory=list)
    match_status: MatchStatus = Field(default=MatchStatus.VERIFIED)
    match_confidence: float = Field(default=0.9, ge=0.0, le=1.0)
    unresolved_requirements: List[str] = Field(default_factory=list)
    
    # Phase 4.5 Enhancement: Enterprise Transformation & Upskill dual paths + Detailed Solution Engineering
    enterprise_transformation_fit: Optional[Dict[str, Any]] = Field(
        default=None,
        description="Enterprise Transformation path mapping: service, solution, capability, phases, delivery steps"
    )
    upskill_fit: Optional[Dict[str, Any]] = Field(
        default=None,
        description="Upskill path mapping: target audiences, recommended courses from 23-course catalogue, modules"
    )
    recommended_courses: List[UpskillCourseReference] = Field(
        default_factory=list,
        description="Specific verified Upskill courses recommended for workforce enablement"
    )
    detailed_presentation: Optional[DetailedSolutionPresentation] = Field(
        default=None,
        description="Complete 14-section solution engineering document for this opportunity"
    )


class UnmatchedOpportunity(BaseModel):
    """Opportunity with no verified match in Nebula catalog."""
    opportunity_id: str
    opportunity_title: str
    reason: str = "No confirmed Nebula service match found for this opportunity."
    proposed_approach: str
    recommended_future_exploration: Optional[str] = None


class SelectedDomainContext(BaseModel):
    """Visitor-selected domain treated strictly as visitor interest."""
    id: str
    name: str
    classification: str = "visitor_interest"
    relevance_note: Optional[str] = None


class IntelligenceAnalysisRequest(BaseModel):
    """Input payload to analyze a target company."""
    company_id: Optional[str] = None
    company_name: Optional[str] = None
    selected_domain: Optional[str] = Field(None, description="One of 10 Enterprise domain IDs from nebula.html")
    visitor_context: Optional[str] = Field(None, description="Optional context or focus areas shared by visitor")


class IntelligenceAnalysisResponse(BaseModel):
    """Complete, structured output of the 3-agent intelligence pipeline."""
    execution_id: str
    status: str = Field(..., description="'completed', 'ambiguous', 'not_found', or 'failed'")
    company: Optional[Dict[str, Any]] = None
    selected_domain: Optional[SelectedDomainContext] = None
    opportunities: List[BusinessOpportunity] = Field(default_factory=list)
    solution_matches: List[SolutionMatch] = Field(default_factory=list)
    unmatched_opportunities: List[UnmatchedOpportunity] = Field(default_factory=list)
    unknown_information: List[str] = Field(default_factory=list)
    summary: str
    execution_metrics: Optional[Dict[str, Any]] = None
