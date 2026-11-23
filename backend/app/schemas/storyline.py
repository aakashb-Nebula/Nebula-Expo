"""Structured Pydantic schemas for the Company-Specific ECI Storyline Generator.

Translates company intelligence into a coherent, 8-beat cinematic narrative
suitable for driving dynamically rendered React/HTML animations.
"""
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class NarrativeBeatType(str, Enum):
    """The 8 chronological narrative beats defining the ECI transformation storyline."""
    BEAT_1_COMPANY_ESTABLISHMENT = "beat_1_company_establishment"
    BEAT_2_CHALLENGE_EMERGENCE = "beat_2_challenge_emergence"
    BEAT_3_CHALLENGE_SIGNIFICANCE = "beat_3_challenge_significance"
    BEAT_4_ECI_INTELLIGENCE_LAYER = "beat_4_eci_intelligence_layer"
    BEAT_5_ECI_OPERATIONAL_INTERACTION = "beat_5_eci_operational_interaction"
    BEAT_6_PHASE_PROGRESSION = "beat_6_phase_progression"
    BEAT_7_CHALLENGE_RESOLUTION = "beat_7_challenge_resolution"
    BEAT_8_FUTURE_STATE_REVEAL = "beat_8_future_state_reveal"


class ChallengeEvidence(BaseModel):
    """Evidence grounding metadata for the central challenge."""
    supporting_evidence: List[str] = Field(default_factory=list, description="Documented operational facts")
    confidence_status: str = Field(default="INFERRED", description="'CONFIRMED', 'INFERRED', or 'RECOMMENDED'")
    confidence_score: float = Field(default=0.85, ge=0.0, le=1.0)
    is_inferred_opportunity: bool = Field(default=True, description="True if derived architecturally rather than explicitly stated failure")
    evidence_sources: List[str] = Field(default_factory=list, description="URLs or database document references")
    visitor_confirmation_points: List[str] = Field(default_factory=list, description="Points to validate at the Expo booth")


class CompanyContext(BaseModel):
    """Company operational and environmental context."""
    display_name: str
    legal_name: Optional[str] = None
    domain_name: str
    industry_environment: str
    operational_scale: str
    verified_products: List[str] = Field(default_factory=list)
    verified_operations: List[str] = Field(default_factory=list)
    verified_technologies: List[str] = Field(default_factory=list)
    operational_baseline: str


class CentralChallenge(BaseModel):
    """The single primary challenge/opportunity anchoring the entire storyline."""
    challenge_id: str
    title: str
    operational_domain: str
    description: str
    friction_points: List[str] = Field(default_factory=list, description="Operational friction under current baseline")
    business_impact: str = Field(..., description="Why this challenge matters strategically")
    without_ai_baseline: str = Field(..., description="Conventional manual/process path")
    with_ai_potential: str = Field(..., description="AI/ECI-enabled target state")
    evidence: ChallengeEvidence


class ECIRole(BaseModel):
    """Role and architectural position of ECI (Enterprise Contextual Intelligence)."""
    name: str = Field(default="Nebula ECI Contextual Intelligence Layer")
    layer_type: str = Field(default="Autonomous Orchestration & Telemetry Synthesis")
    core_focus: str
    contextual_data_sources: List[str] = Field(default_factory=list, description="Assets connected into ECI")
    agentic_capabilities: List[str] = Field(default_factory=list, description="Specific autonomous agents deployed")
    human_in_the_loop_governance: str = Field(
        default="Human supervisors retain final approval authority; agents operate in transparent assist mode"
    )


class CompanySpecificScenario(BaseModel):
    """A concrete, company-relevant operational scenario demonstrating the challenge and resolution."""
    scenario_id: str
    title: str
    context_setting: str = Field(..., description="Specific physical or digital workspace setting")
    focal_objects: List[str] = Field(default_factory=list, description="Visual subjects (machines, queues, terminals)")
    trigger_event: str = Field(..., description="The event that creates operational friction or demand")
    without_ai_flow: str = Field(..., description="What happens today without ECI (latency, manual triage, scrap)")
    eci_interaction_flow: str = Field(..., description="How ECI intervenes in real time")
    resolution_metric: str = Field(..., description="Direct qualitative outcome")


class CinematicSceneCue(BaseModel):
    """Detailed directives for dynamic React/HTML/Canvas cinematic rendering."""
    scene_id: str
    beat_reference: int
    environment: str = Field(..., description="Atmospheric setting, lighting, mood")
    visual_subjects: List[str] = Field(default_factory=list, description="Key foreground & background elements")
    animation_events: List[str] = Field(default_factory=list, description="Chronological animated visual events")
    camera_movement: str = Field(..., description="Push-in, pan, orbit, crane, lateral track")
    transition_in: str = Field(default="fade_zoom_in")
    transition_out: str = Field(default="dissolve_to_next")
    data_flows: List[str] = Field(default_factory=list, description="Animated data packets/streams")
    eci_interface_interaction: Dict[str, Any] = Field(default_factory=dict, description="Active HUD components & metrics")
    narration: str = Field(..., description="Voiceover narration line for this scene")


class StoryNarrativeBeat(BaseModel):
    """One of the 8 narrative beats that form the continuous storyline."""
    beat_number: int = Field(..., ge=1, le=8)
    beat_id: NarrativeBeatType
    title: str
    narrative_goal: str
    narration_text: str
    visual_scene_description: str
    cinematic_cues: CinematicSceneCue
    phase_anchor: Optional[int] = Field(default=None, description="Corresponding Nebula transformation phase (0-6)")


class AlignedTransformationPhase(BaseModel):
    """Authoritative Phase 0-6 aligned with company storyline and central challenge."""
    phase_number: int = Field(..., ge=0, le=6, description="Phase number 0 through 6")
    phase_name: str = Field(..., description="Official Phase name from Nebula KB (e.g. 'Phase 0: Define AI goals (Goals)')")
    official_focus: str = Field(..., description="Official focus tag from Nebula KB (e.g. 'Goals')")
    duration_weeks: int = Field(..., description="Authoritative duration in weeks")
    transformation_objective: str = Field(..., description="What this phase accomplishes in the company's transformation")
    story_connection: str = Field(..., description="How this phase connects to the original storyline and central challenge")
    company_specific_context: str = Field(..., description="How this phase applies to the researched company")
    progression: str = Field(..., description="What changes compared with the previous phase")
    eci_role: str = Field(..., description="What ECI contributes at this stage")
    expected_outcome: str = Field(..., description="Meaningful result of this phase without fabricated metrics")
    narrative_continuity: str = Field(..., description="Why the next phase becomes necessary")
    scene_intent: str = Field(..., description="What the audience should understand or visualize during this phase")
    official_explanation: str = Field(..., description="Authoritative description from Nebula KB")
    official_deliverables: List[str] = Field(default_factory=list, description="Authoritative deliverables from Nebula KB")


class ECIStoryline(BaseModel):
    """Complete, coherent company-specific ECI transformation story."""
    storyline_id: str
    story_title: str
    company_name: str
    industry_environment: str
    company_context: CompanyContext
    central_challenge: CentralChallenge
    transformation_objective: str
    eci_role: ECIRole
    proposed_solution: Dict[str, Any]
    narrative_progression: List[StoryNarrativeBeat] = Field(
        default_factory=list, description="The 8 chronological narrative beats"
    )
    aligned_phases: List[AlignedTransformationPhase] = Field(
        default_factory=list, description="The full 7-phase transformation journey aligned with the central challenge"
    )
    company_specific_scenarios: List[CompanySpecificScenario] = Field(
        default_factory=list, description="Concrete operational scenario instances"
    )
    relevant_eci_interactions: List[Dict[str, Any]] = Field(default_factory=list)
    transformation_outcome: Dict[str, Any]
    future_state_reveal: Dict[str, Any]
    cinematic_scene_cues: List[CinematicSceneCue] = Field(default_factory=list)
    is_illustrative_fallback: bool = Field(
        default=False, description="True if generated as an illustrative exploration due to sparse company records"
    )
    generated_at: str
