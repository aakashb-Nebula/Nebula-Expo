import type { FootageReel } from './footage';
/** Film plan produced by the backend Presentation Director (app/services/presentation_director). */

export interface PlanCamera {
  move: string;
  intensity?: number;
}

export interface PlanScene {
  scene_id: string;
  scene_number: number;
  kind: string;
  act: string;
  title: string;
  subtitle: string;
  purpose: string;
  narrative: string;
  visual_concept: string;
  composition: string;
  camera: PlanCamera;
  elements: string[];
  animation: string;
  typography: Record<string, any>;
  transition_out: { type: string; duration: number };
  narration: string;
  duration_hint: number;
  evidence_level: string;
  industry_context: string;
  phase_number?: number | null;
  payload: Record<string, any>;
  cues?: { at: number; type: string }[];
  keyframe?: { role: string; prompt?: string; url?: string };
}

export interface FilmDirection {
  world: string;
  world_label: string;
  reveal_style: string;
  signature_transition: string;
  music_mood: string;
  grade: { bg: string; primary: string; secondary: string; accent: string; ink: string };
  motifs: string[];
  seed: number;
  /** master template: extra words for footage choice (sector, sub-sector, footage tags) */
  hint?: string;
  /** master template: shot ids that suit the sector, used even outside the world's own shots */
  prefer?: string[];
}

/** One pain-point cluster with its NEBULA recommendation (master template, scenes 8-9). */
export interface FollowupCluster {
  id: string;
  title: string;
  explanation: string;
  keywords: string[];
  shown: boolean;
  roles: string[];
  recommendation: {
    offer: string;
    how: string;
    implementation: string;
    value: string;
    dependencies: string;
    services: { key: string; name: string; offer: string }[];
    eci: string[];
    phases: number[];
    solution_areas: string[];
  };
}

/** Interactive scenes 8-11 after the master-template film. */
export interface PlanFollowup {
  question: string;
  sector_question: string;
  sector_id: string;
  sector_name: string;
  subsector?: string | null;
  company_case: 'A' | 'B' | 'C';
  classification_status: string;
  identity_check?: string | null;
  clusters: FollowupCluster[];
  first_step: { name: string; offer: string; detail: string };
  phases: { n: number; title: string; output: string }[];
  demo: { title: string; service?: string; current: string[]; improved: string[]; integrations: string[]; approvals: string[]; value?: string; label: string; eci_capabilities: string[] };
  references: { key: string; title: string; year: number; kind: string; note: string }[];
  reference_note: string;
  does_not_imply: string;
  closing_line: string;
  evidence: Record<string, string>;
  contact: string;
}

export interface FilmPlan {
  version: string;
  company: {
    id: string;
    name: string;
    legal_name?: string;
    data_level: 'rich' | 'limited' | 'none';
    identity_verified: boolean;
    industry_label?: string;
    sub_industry?: string;
    hq_city?: string;
    logo_url?: string | null;
    case?: 'A' | 'B' | 'C';
    classification_status?: string;
    sector_id?: string;
    subsector?: string | null;
  };
  /** 'master' for the company-aware master template */
  template?: string;
  followup?: PlanFollowup;
  direction: FilmDirection;
  scenes: PlanScene[];
  total_duration_hint: number;
  qa?: { passed: boolean; issues: any[]; fixes: any[] };
}

/** Loaded media and derived brand colours shared by every frame. */
export interface FilmAssets {
  logo: HTMLImageElement | null;
  logoIsDark: boolean;
  /** an opaque logo's own background colour (brand.ts) */
  logoGround?: string;
  brand: string; // brand accent (from logo when available, else the world grade)
  nebula: HTMLImageElement | null;
  /** frontend/public/nebula-logo.png, the original NEBULA logo, drawn unmodified */
  nebulaLogo?: HTMLImageElement | null;
  plates: Record<string, HTMLImageElement>; // optional generated keyframes by scene_id
  eci?: EciAssets;
  /** real industry footage chosen for this company (footage.ts) */
  footage?: FootageReel;
}

/** Genuine ECI product imagery (public/eci): brand orb, app icon, lockup and pre-rendered mascot sprites. */
export interface EciAssets {
  orb: HTMLImageElement | null; // brand-orb.png (on light surfaces)
  orbLight: HTMLImageElement | null; // brand-orb-light.png (on dark surfaces)
  icon: HTMLImageElement | null; // eci-icon.png
  lockup: HTMLImageElement | null; // brand-light.png (lockup for dark backgrounds)
  mascot: Record<string, HTMLImageElement>; // idle, wave, thumbsup, yes, thinking, point, walking, cheer
}

export interface Pal {
  bg: string;
  primary: string;
  secondary: string;
  accent: string;
  ink: string;
  brand: string;
  dim: string;
}

/** scene time at which the narration says `what`; `fallback` when it is not spoken or no timings exist */
export type SpokenAt = (what: RegExp | string, fallback: number, after?: number) => number;

export interface SceneCtx {
  at: SpokenAt;
  ctx: CanvasRenderingContext2D;
  t: number; // seconds since scene start
  D: number; // scene duration in seconds
  p: number; // t / D, clamped
  scene: PlanScene;
  plan: FilmPlan;
  pal: Pal;
  assets: FilmAssets;
  seed: number;
  /** a part of a stage drawn by another renderer: when its picture has arrived (its own gateway), in its time */
  arrive?: number;
  /** Round 12 (exit → clear → tunnel → reveal): draw only the stage's background (sky, ranges, ground, world) */
  bgOnly?: boolean;
  /** the stage's gateway is drawn by the caller, over the cleared stage */
  noGate?: boolean;
  /** Round 14: every scene's speech and length (the Phase 0 and Phase 1 scenes draw their parts of one stage) */
  speechAll?: (import('./speech').SceneSpeech | undefined)[];
  durations?: number[];
  /** which independent slide of the first stage is on screen, and when it arrived (in the drawing's own time) */
  slide?: 'phase0' | 'phase1';
  slideAt?: number;
}
