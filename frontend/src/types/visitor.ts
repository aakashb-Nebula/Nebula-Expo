// TypeScript definitions for Nebula Expo Experience Visitor Journey

export type JourneyStep =
  | 'WELCOME'
  | 'CAMERA_SCAN'
  | 'COMPANY_SEARCH'
  | 'COMPANY_CONFIRM'
  | 'DOMAIN_SELECT'
  | 'DOMAIN_FILM'
  | 'COMPANY_INTRO'
  | 'PRESENTATION'
  | 'ENGAGEMENT'
  | 'QA'
  | 'LEAD_CAPTURE'
  | 'THANK_YOU'
  // Exhibition home experiences (WELCOME renders the home page)
  | 'ABOUT_NEBULA'
  | 'DISCOVER_ECI'
  | 'EXPLORE_INDUSTRIES'
  | 'INDUSTRY_FILM'
  // Between company confirmation and the company film
  | 'FILM_PREP'
  // Master template: sector choice when the company's sector is unknown, and scenes 8-11 after the film
  | 'SECTOR_SELECT'
  | 'DISCOVERY'
  // Master template: the feedback form, opened as its own screen after scene 7
  | 'FEEDBACK';

/** A sector of the NEBULA content library (GET /visitor/sectors). */
export interface SectorChoice {
  id: string;
  name: string;
  group: 'existing' | 'proposed' | string;
  coverage: string;
  subsectors: { key: string; name: string }[];
}

/** POST /visitor/presentation/prepare */
export interface MasterPrepareResult {
  ready: boolean;
  needs_sector: boolean;
  case?: 'A' | 'B' | 'C';
  sector_id?: string;
  sector_name?: string;
  subsector?: string | null;
  classification_status?: string;
  classification?: { sector_label?: string; subsector_label?: string; status?: string; identity_check?: string } | null;
  company?: string;
  sectors?: SectorChoice[];
  message?: string;
  build_ms?: number;
}

export interface CompanySearchItem {
  id: string;
  display_name: string;
  legal_name?: string;
  website_domain?: string;
  website_url?: string;
  verification_status: 'verified' | 'unverified';
  industries: string[];
  logo_url?: string | null;
}

export interface LogoCandidateItem {
  company_id: string;
  display_name: string;
  website_domain?: string;
  logo_url?: string | null;
  confidence: number;
  match_reason: string;
}

export interface DomainChoice {
  id: string;
  name: string;
  short: string;
  introduction: string;
  has_film: boolean;
  film_title?: string;
  fallback: boolean;
  solutions?: Array<{ title: string; description?: string }>;
  audiences?: string[];
  story?: {
    centre?: string;
    depts?: string[];
    flows?: string[];
    systems?: string[];
    goals?: string;
    copy?: {
      eyebrow?: string;
      h?: string[];
      sub?: string;
      cta?: string;
    };
  };
}

export interface PresentationSection {
  section_id: string;
  title: string;
  subtitle?: string;
  content_markdown: string;
  structured_content?: Record<string, any>;
  data_points?: Record<string, any>;
  confidence?: 'CONFIRMED' | 'INFERRED' | 'ASSUMED' | 'RECOMMENDED' | 'UNKNOWN' | string;
  source_evidence?: string;
  requires_visitor_validation?: boolean;
}

export interface CinematicSceneCue {
  scene_id: string;
  beat_reference: number;
  environment: string;
  visual_subjects: string[];
  animation_events: string[];
  camera_movement: string;
  transition_in: string;
  transition_out: string;
  data_flows: string[];
  eci_interface_interaction: Record<string, any>;
  narration: string;
}

export interface StoryNarrativeBeat {
  beat_number: number;
  beat_id: string;
  title: string;
  narrative_goal: string;
  narration_text: string;
  visual_scene_description: string;
  cinematic_cues: CinematicSceneCue;
  phase_anchor?: number | null;
}

export interface CompanySpecificScenario {
  scenario_id: string;
  title: string;
  context_setting: string;
  focal_objects: string[];
  trigger_event: string;
  without_ai_flow: string;
  eci_interaction_flow: string;
  resolution_metric: string;
}

export interface AlignedTransformationPhase {
  phase_number: number;
  phase_name: string;
  official_focus: string;
  duration_weeks: number;
  transformation_objective: string;
  story_connection: string;
  company_specific_context: string;
  progression: string;
  eci_role: string;
  expected_outcome: string;
  narrative_continuity: string;
  scene_intent: string;
  official_explanation: string;
  official_deliverables: string[];
}

export interface ECIStoryline {
  storyline_id: string;
  story_title: string;
  company_name: string;
  industry_environment: string;
  company_context: {
    display_name: string;
    legal_name?: string;
    domain_name: string;
    industry_environment: string;
    operational_scale: string;
    verified_products: string[];
    verified_operations: string[];
    verified_technologies: string[];
    operational_baseline: string;
  };
  central_challenge: {
    challenge_id: string;
    title: string;
    operational_domain: string;
    description: string;
    friction_points: string[];
    business_impact: string;
    without_ai_baseline: string;
    with_ai_potential: string;
    evidence: {
      supporting_evidence: string[];
      confidence_status: string;
      confidence_score: number;
      is_inferred_opportunity: boolean;
      evidence_sources: string[];
      visitor_confirmation_points: string[];
    };
  };
  transformation_objective: string;
  eci_role: {
    name: string;
    layer_type: string;
    core_focus: string;
    contextual_data_sources: string[];
    agentic_capabilities: string[];
    human_in_the_loop_governance: string;
  };
  proposed_solution: Record<string, any>;
  narrative_progression: StoryNarrativeBeat[];
  aligned_phases?: AlignedTransformationPhase[];
  company_specific_scenarios: CompanySpecificScenario[];
  relevant_eci_interactions: Record<string, any>[];
  transformation_outcome: Record<string, any>;
  future_state_reveal: Record<string, any>;
  cinematic_scene_cues: CinematicSceneCue[];
  is_illustrative_fallback: boolean;
  generated_at: string;
}

/** Result of the shared company-resolution rule (backend company_directory). */
export interface CompanyResolution {
  /** partial: only the beginning of one name was heard (offered, never selected); unclear: speech named nothing */
  status: 'exact' | 'alias' | 'unique' | 'partial' | 'ambiguous' | 'sounds_like' | 'unclear' | 'none';
  company: CompanySearchItem | null;
  candidates: CompanySearchItem[];
  query: string;
}

/** Spoken matches strong enough to propose a company by themselves (the visitor still confirms it). */
export const SPOKEN_MATCH = ['exact', 'alias'];

/**
 * How a company was identified, kept apart from the company itself so the confirmation screen can show what the
 * visitor actually said (or what the camera read) next to what the system matched. `certain`: the visitor picked
 * the company themselves (typed search, a tapped choice); voice and camera matches are proposals to confirm.
 */
export interface IdentifiedBy {
  source: 'voice' | 'camera' | 'search' | 'tap';
  heard?: string;
  certain: boolean;
}

/** A caption phrase with the time it is spoken (seconds into the scene's narration), from the voice model itself. */
export interface CaptionPhrase {
  text: string;
  start: number;
  end: number;
  sentence: number;
  /** word times are reliable enough to highlight; otherwise the phrase is shown whole */
  exact: boolean;
  words: { t: string; s: number; e: number }[];
}

export interface FilmTimelineScene {
  caption?: string; // narration as read on screen
  phrases?: CaptionPhrase[];
  scene_id: string;
  narration_id: string;
  scene_number: number;
  phase_number: number | null;
  title: string;
  subtitle: string;
  text: string;
  spoken_text: string;
  audio_url: string;
  audio_file: string;
  start_time: number;
  duration: number;
  validation_status: string;
  cue_intent: string;
  kind?: string; // director scene kind (canvas film)
  /** the captions spoken by the exhibition narrator (Kokoro af_sarah): one clip per caption line, from its start */
  voice?: VoiceClip[];
  /** PENDING while the clips are recorded; READY, PARTIAL, FAILED, UNAVAILABLE or OFF afterwards */
  voice_status?: string;
}

/** One caption line, spoken. Times are seconds into the scene's caption window (as CaptionPhrase.start). */
export interface VoiceClip {
  start: number;
  end: number;
  text: string;
  audio_url: string;
  duration: number;
  speech?: number;
  voice?: string;
  failed?: boolean;
}

export interface FilmTimeline {
  session_id: string;
  company_id: string;
  company_name: string;
  scene_count: number;
  total_duration: number;
  scenes: FilmTimelineScene[];
  validation_report: string;
  all_validated: boolean;
  plan?: any; // Presentation Director plan (see components/film/cinema/types.ts)
}

export interface CustomerPresentationContent {
  session_id: string;
  company_name: string;
  verified_status?: string;
  verification_status?: string;
  is_partial?: boolean;
  selected_domain: string;
  domain_name: string;
  generated_at: string;
  sections: PresentationSection[];
  storyline?: ECIStoryline;
  film_timeline?: FilmTimeline;
  executive_summary?: string;
  overall_confidence?: string;
}

export interface PresentationStatus {
  session_id: string;
  status: 'INITIATED' | 'IDENTIFIED' | 'RETRIEVING_COMPANY_DATA' | 'ANALYSING_COMPANY' | 'MATCHING_SOLUTIONS' | 'PREPARING_PRESENTATION' | 'READY' | 'PARTIAL' | 'FAILED';
  progress_percentage: number;
  current_step_description: string;
  is_ready: boolean;
  sections_completed: number;
  total_sections: number;
  error_message?: string;
}

export interface QAMessage {
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  groundingNotice?: string;
  suggestedFollowUps?: string[];
}

export interface LeadSubmissionData {
  session_id: string;
  visitor_name: string;
  designation?: string;
  company_name: string;
  work_email: string;
  phone?: string;
  interested_services?: string[];
  selected_domain?: string;
  primary_interest_note?: string;
  consent_given: boolean;
  follow_up_requested: boolean;
}
