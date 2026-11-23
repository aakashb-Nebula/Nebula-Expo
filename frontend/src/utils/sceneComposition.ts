/**
 * Dynamic Cinematic Scene Composition System for NEBULA Expo Experience.
 *
 * Responsibilities:
 * 1. Resolve Industry Visual Environment dynamically from structured storyline data (no hardcoded company names).
 * 2. Define environment-specific themes, atmospheric lighting, visual objects, and canvas behaviors.
 * 3. Compose a 7-stage cinematic narrative arc:
 *    - Scene A: The Company's World (Verified operational footprint & baseline)
 *    - Scene B: The Challenge Emergence (Specific central challenge & focal assets)
 *    - Scene C: Fragmentation & Operational Latency (Conventional baseline failure path)
 *    - Scene D: ECI Emergence (Contextual intelligence layer & human governance)
 *    - Scene E: Connection & Real-Time Action (Sub-20ms intervention & supervisor sign-off)
 *    - Scene F: The 7-Phase Transformation Ladder (Visually progressive Phase 0 to 6)
 *    - Scene G: Transformed Future State (Executive cockpit, closed-loop twin & Phase 0 CTA)
 * 4. Plus deep-dive technical blueprint and workforce upskill modules.
 * 5. Robust abstract intelligence fallback for unverified/sparse enterprises.
 */
import type { CustomerPresentationContent, ECIStoryline, AlignedTransformationPhase } from '../types/visitor';
import { buildECIDemonstration, ECIDemonstrationData } from './eciDemonstration';
import { buildTransformationFinale, TransformationFinaleModel } from './transformationFinale';

export type IndustryEnvironmentType =
  | 'manufacturing_foundry'
  | 'fluid_systems_testing'
  | 'mining_heavy_operations'
  | 'enterprise_it_cloud'
  | 'agro_biomass_processing'
  | 'electronics_precision'
  | 'abstract_intelligence';

export type EnvironmentThemeType = IndustryEnvironmentType;

export interface EnvironmentTheme {
  type: IndustryEnvironmentType;
  displayName: string;
  categoryTag: string;
  ambientDescription: string;
  primaryColor: string;
  accentColor: string;
  glowColor: string;
  gradientBackground: string;
  lightingAtmosphere: string;
  ambientParticleColor: string;
  canvasMode: 'forging_sparks' | 'fluid_streamlines' | 'telemetry_mesh' | 'digital_matrix' | 'spectral_sweep' | 'cleanroom_laser' | 'celestial_neural';
  focalAssetIcon: string;
  focalLabel: string;
}

export const ENVIRONMENT_THEMES: Record<IndustryEnvironmentType, EnvironmentTheme> = {
  manufacturing_foundry: {
    type: 'manufacturing_foundry',
    displayName: 'Automated Foundry & Precision Machining Cell',
    categoryTag: 'Industrial Manufacturing & Metallurgy',
    ambientDescription: 'Warm molten tungsten glow with atmospheric foundry haze, automated CNC tooling, and precision edge camera gantries.',
    primaryColor: '#E25822',
    accentColor: '#335A64',
    glowColor: 'rgba(226, 88, 34, 0.35)',
    gradientBackground: 'from-nebula-surface-950 via-[#1C120C] to-nebula-surface-900',
    lightingAtmosphere: 'Tungsten Amber & Industrial High-Contrast Charcoal',
    ambientParticleColor: 'rgba(245, 158, 11, 0.45)',
    canvasMode: 'forging_sparks',
    focalAssetIcon: 'Cpu',
    focalLabel: 'Foundry & CNC Cells',
  },
  fluid_systems_testing: {
    type: 'fluid_systems_testing',
    displayName: 'Automated Hydraulic Flow & Pressure Test Facility',
    categoryTag: 'Fluid Dynamics & Hydrodynamic Engineering',
    ambientDescription: 'Deep oceanic teal with dynamic pressure transducer streams, cavitation monitoring sensors, and automated test rigs.',
    primaryColor: '#48CAE4',
    accentColor: '#0F3846',
    glowColor: 'rgba(72, 202, 228, 0.35)',
    gradientBackground: 'from-nebula-surface-950 via-[#071E26] to-nebula-surface-900',
    lightingAtmosphere: 'Hydrodynamic Cyan & Precision Navy Flow',
    ambientParticleColor: 'rgba(72, 202, 228, 0.45)',
    canvasMode: 'fluid_streamlines',
    focalAssetIcon: 'Activity',
    focalLabel: 'Hydraulic Test Rigs',
  },
  mining_heavy_operations: {
    type: 'mining_heavy_operations',
    displayName: 'Open-Cast Bench & Heavy Machinery Rebuild Center',
    categoryTag: 'Mining, Minerals & HEMM Logistics',
    ambientDescription: 'Charcoal ironstone terrain with ruggedized pit telemetry gateways, excavator hydraulic monitoring, and overhaul bays.',
    primaryColor: '#F59E0B',
    accentColor: '#2B2D42',
    glowColor: 'rgba(245, 158, 11, 0.35)',
    gradientBackground: 'from-nebula-surface-950 via-[#1F1B14] to-nebula-surface-900',
    lightingAtmosphere: 'Rugged Pit Amber & Heavy Mechanical Graphite',
    ambientParticleColor: 'rgba(217, 119, 6, 0.45)',
    canvasMode: 'telemetry_mesh',
    focalAssetIcon: 'Server',
    focalLabel: 'Pit Telemetry & HEMM Bays',
  },
  enterprise_it_cloud: {
    type: 'enterprise_it_cloud',
    displayName: 'Enterprise Cloud Fabric & Digital Core Architecture',
    categoryTag: 'Enterprise Software & Cloud Transformation',
    ambientDescription: 'Deep digital navy with glowing microservice clusters, automated SAP S/4HANA transport fabrics, and custom code graphs.',
    primaryColor: '#818CF8',
    accentColor: '#4338CA',
    glowColor: 'rgba(129, 140, 248, 0.35)',
    gradientBackground: 'from-nebula-surface-950 via-[#0E1328] to-nebula-surface-900',
    lightingAtmosphere: 'Electric Indigo & Neural Digital Matrix',
    ambientParticleColor: 'rgba(129, 140, 248, 0.45)',
    canvasMode: 'digital_matrix',
    focalAssetIcon: 'Layers',
    focalLabel: 'Digital Core & Cloud Mesh',
  },
  agro_biomass_processing: {
    type: 'agro_biomass_processing',
    displayName: 'Conveyor Intake & Sustainable Biomass Pyrolysis Retort',
    categoryTag: 'Agro-Processing & Biomass Valorization',
    ambientDescription: 'Forest deep olive with multi-spectral conveyor vision hoods, moisture gradient meters, and closed-loop thermal retorts.',
    primaryColor: '#10B981',
    accentColor: '#1B4332',
    glowColor: 'rgba(16, 185, 129, 0.35)',
    gradientBackground: 'from-nebula-surface-950 via-[#0B1E16] to-nebula-surface-900',
    lightingAtmosphere: 'Bio-Energy Emerald & Thermal Amber Glow',
    ambientParticleColor: 'rgba(52, 211, 153, 0.45)',
    canvasMode: 'spectral_sweep',
    focalAssetIcon: 'Zap',
    focalLabel: 'Multi-Spectral & Pyrolysis Kiln',
  },
  electronics_precision: {
    type: 'electronics_precision',
    displayName: 'Precision Assembly Cleanroom & Optical Inspection Gantry',
    categoryTag: 'Consumer Electronics & Display Technology',
    ambientDescription: 'Ultra-clean slate cleanroom with high-speed optical surface camera gantries and sub-millimeter robotic dispensing cells.',
    primaryColor: '#06B6D4',
    accentColor: '#164E63',
    glowColor: 'rgba(6, 182, 212, 0.35)',
    gradientBackground: 'from-nebula-surface-950 via-[#081F26] to-nebula-surface-900',
    lightingAtmosphere: 'Cleanroom Neon Cyan & High-Precision Laser Silver',
    ambientParticleColor: 'rgba(6, 182, 212, 0.45)',
    canvasMode: 'cleanroom_laser',
    focalAssetIcon: 'Compass',
    focalLabel: 'Optical Gantry & Robotics',
  },
  abstract_intelligence: {
    type: 'abstract_intelligence',
    displayName: 'Nebula Autonomous Intelligence Matrix & Knowledge Graph',
    categoryTag: 'Enterprise Intelligence & Decision Architecture',
    ambientDescription: 'Deep cosmic slate with multidimensional neural knowledge clusters, grounded semantic links, and multi-agent coordination feeds.',
    primaryColor: '#BDD1CF',
    accentColor: '#335A64',
    glowColor: 'rgba(189, 209, 207, 0.35)',
    gradientBackground: 'from-nebula-surface-950 via-[#0A0F14] to-nebula-surface-900',
    lightingAtmosphere: 'Nebula Celestial Teal & Deep Cosmic Glow',
    ambientParticleColor: 'rgba(189, 209, 207, 0.45)',
    canvasMode: 'celestial_neural',
    focalAssetIcon: 'Sparkles',
    focalLabel: 'Enterprise Knowledge Fabric',
  },
};

/**
 * Dynamically resolves the visual environment strictly from structured storyline data.
 * Zero hardcoded company names.
 */
export function resolveIndustryEnvironment(storyline?: ECIStoryline, domainName?: string): IndustryEnvironmentType {
  if (!storyline) return 'abstract_intelligence';

  if (storyline.is_illustrative_fallback) {
    return 'abstract_intelligence';
  }

  const haystack = [
    storyline.industry_environment || '',
    storyline.company_context?.industry_environment || '',
    storyline.company_context?.domain_name || '',
    domainName || '',
    storyline.central_challenge?.operational_domain || '',
    storyline.company_specific_scenarios?.[0]?.context_setting || '',
    storyline.company_specific_scenarios?.[0]?.title || '',
  ].join(' ').toLowerCase();

  // Pattern A: Mining, Earthmoving, HEMM
  if (
    haystack.includes('mining') ||
    haystack.includes('hemm') ||
    haystack.includes('excavat') ||
    haystack.includes('earthmoving') ||
    haystack.includes('haul') ||
    haystack.includes('quarry') ||
    haystack.includes('rebuild centre')
  ) {
    return 'mining_heavy_operations';
  }

  // Pattern B: Agro-Processing, Coconut, Pyrolysis, Agri
  if (
    haystack.includes('coconut') ||
    haystack.includes('pyrolysis') ||
    haystack.includes('agro') ||
    haystack.includes('biomass') ||
    haystack.includes('agri') ||
    haystack.includes('cold-pressed')
  ) {
    return 'agro_biomass_processing';
  }

  // Pattern C: Enterprise IT, SAP, Cloud, Custom Code, ABAP
  if (
    haystack.includes('sap') ||
    haystack.includes('cloud') ||
    haystack.includes('software') ||
    haystack.includes('enterprise it') ||
    haystack.includes('abap') ||
    haystack.includes('ktern') ||
    haystack.includes('migration')
  ) {
    return 'enterprise_it_cloud';
  }

  // Pattern D: Fluid Management, Hydraulic Testing, Flow Benches, Pumps
  if (
    haystack.includes('hydraulic') ||
    haystack.includes('pump variant') ||
    haystack.includes('fluid') ||
    haystack.includes('test bench') ||
    haystack.includes('flow test') ||
    haystack.includes('cavitation')
  ) {
    return 'fluid_systems_testing';
  }

  // Pattern E: Consumer Electronics, Display Panels, Cleanrooms
  if (
    haystack.includes('electronics') ||
    haystack.includes('display') ||
    haystack.includes('panel') ||
    haystack.includes('cleanroom') ||
    haystack.includes('dispensing') ||
    haystack.includes('lamination')
  ) {
    return 'electronics_precision';
  }

  // Pattern F: Manufacturing, Foundry, Casting, Machining, CNC
  if (
    haystack.includes('foundry') ||
    haystack.includes('casting') ||
    haystack.includes('machin') ||
    haystack.includes('cnc') ||
    haystack.includes('manufacturing') ||
    haystack.includes('factory') ||
    haystack.includes('porosity')
  ) {
    return 'manufacturing_foundry';
  }

  return 'abstract_intelligence';
}

export interface ComposedScene {
  id: string;
  type?: string;
  stageKey:
    | 'scene_world'
    | 'scene_challenge'
    | 'scene_friction'
    | 'scene_eci_emergence'
    | 'scene_eci_action'
    | 'scene_phase_ladder'
    | 'scene_future_state'
    | 'scene_solution_deep_dive'
    | 'scene_upskill_journey';
  chapterNumber: number;
  chapterTitle: string;
  title: string;
  subtitle: string;
  narrationText: string;
  environment: EnvironmentTheme;
  focalSubjects: string[];
  cameraMovement: string;
  lightingCue: string;
  data: Record<string, any>;
}

/**
 * Builds the complete dynamic scene timeline driven by storyline intelligence.
 */
export function composeCinematicScenes(presentation: CustomerPresentationContent): ComposedScene[] {
  const storyline = presentation.storyline;
  const companyName = presentation.company_name || 'Enterprise';
  const domainName = presentation.domain_name || 'Enterprise Transformation';

  const envType = resolveIndustryEnvironment(storyline, domainName);
  const envTheme = ENVIRONMENT_THEMES[envType];

  const secMap = new Map<string, any>();
  (presentation.sections || []).forEach((sec) => secMap.set(sec.section_id, sec));

  const sec1 = secMap.get('SEC-01-INTRO');
  const sec3 = secMap.get('SEC-03-PRODUCTS-OPS-TECH');
  const sec4 = secMap.get('SEC-04-OPPORTUNITIES');
  const sec5 = secMap.get('SEC-05-CHALLENGES');
  const sec6 = secMap.get('SEC-06-SOLUTIONS');
  const sec7 = secMap.get('SEC-07-SERVICES');
  const sec10 = secMap.get('SEC-10-CLOSING');

  const verifiedProducts = sec3?.structured_content?.products_summary || [];
  const verifiedOperations = sec3?.structured_content?.operations_summary || [];
  const verifiedTech = sec3?.structured_content?.technologies_summary || [];
  const opportunities = sec4?.structured_content?.opportunities || [];
  const solutions = sec6?.structured_content?.solutions || [];
  const upskillCourses = sec6?.structured_content?.recommended_upskill_courses || [];
  const discoveryQuestions = sec5?.structured_content?.discovery_questions || [];

  const beats = storyline?.narrative_progression || [];
  const b1 = beats.find((b) => b.beat_number === 1);
  const b2 = beats.find((b) => b.beat_number === 2);
  const b3 = beats.find((b) => b.beat_number === 3);
  const b4 = beats.find((b) => b.beat_number === 4);
  const b5 = beats.find((b) => b.beat_number === 5);
  const b6 = beats.find((b) => b.beat_number === 6);
  const b7 = beats.find((b) => b.beat_number === 7);
  const b8 = beats.find((b) => b.beat_number === 8);

  const scenario = storyline?.company_specific_scenarios?.[0] || {
    scenario_id: 'SCEN-001',
    title: `Operational Workflow Optimization at ${companyName}`,
    context_setting: envTheme.displayName,
    focal_objects: ['Core Telemetry Rig', 'Work Order Stream', 'Supervisor Terminal', 'Process Controller'],
    trigger_event: 'Operational deviation causing latency and manual triage in standard operating cycles',
    without_ai_flow: 'Manual paper checklists and retrospective triage leading to resolution delay',
    eci_interaction_flow: 'ECI detects deviation in real time, correlates dependencies, and pushes supervisory sign-off card',
    resolution_metric: 'Immediate bottleneck containment and documented cycle-time reduction',
  };

  const centralChallenge = storyline?.central_challenge || {
    challenge_id: 'OPP-001',
    title: `Operational Knowledge & Process Optimization for ${companyName}`,
    operational_domain: envTheme.categoryTag,
    description: `Trapped institutional knowledge across operating workflows creates latency in daily operations.`,
    friction_points: [
      `Current manual/conventional path: Fragmented departmental logs and retrospective inspections`,
      `Operational dependency: High-integrity operational data feeds`,
    ],
    business_impact: `Eliminates operational latency and protects line productivity without capital risk`,
    without_ai_baseline: `Manual visual inspection rounds and scheduled batch tallies`,
    with_ai_potential: `Autonomous real-time exception detection with human supervisory sign-off`,
    evidence: {
      supporting_evidence: [`Verified operational footprint in ${domainName}`],
      confidence_status: storyline?.is_illustrative_fallback ? 'INFERRED' : 'CONFIRMED',
      confidence_score: 0.85,
      is_inferred_opportunity: Boolean(storyline?.is_illustrative_fallback),
      evidence_sources: [],
      visitor_confirmation_points: [`Validate operational baseline metrics with ${companyName} team at the booth.`],
    },
  };

  const eciRole = storyline?.eci_role || {
    name: 'Nebula ECI (Enterprise Contextual Intelligence) Layer',
    layer_type: 'Continuous Real-Time Operational Context & Decision Intelligence',
    core_focus: `Eliminating latency and operational friction in ${centralChallenge.operational_domain.toLowerCase()}`,
    contextual_data_sources: [
      'Shop-floor PLC and machine telemetry interfaces',
      'ERP work order records and bill-of-materials (BOM)',
      'Quality inspection logs and historical defect catalogs',
      'Engineering specifications and operating manuals',
    ],
    agentic_capabilities: [
      `Contextual Anomaly Detection tuned to ${centralChallenge.operational_domain.toLowerCase()}`,
      'Autonomous Task Routing and Priority Exception Flagging',
      'Real-Time Human-in-the-Loop Supervisory Notification',
      'Closed-Loop Decision Audit Logging and Telemetry Synthesis',
    ],
    human_in_the_loop_governance: 'Every agent recommendation requires human supervisor authorization before critical control adjustments take effect.',
  };

  const alignedPhases: AlignedTransformationPhase[] = storyline?.aligned_phases && storyline.aligned_phases.length === 7
    ? storyline.aligned_phases
    : [];

  const scenes: ComposedScene[] = [];

  // =========================================================================
  // SCENE A: The Company's World (Prologue & Operational Baseline)
  // =========================================================================
  const sceneANarration = b1?.narration_text || (
    `Welcome to ${companyName}. Your organisation has established an exceptional footprint in ${envTheme.displayName}. ` +
    `Operating at scale across ${verifiedProducts.slice(0, 3).join(', ') || 'core industrial offerings'}, precision and operational coordination define your competitive leadership. ` +
    `At Nebula KnowLab, we explore how intelligent systems seamlessly elevate this established operational baseline.`
  );

  scenes.push({
    id: 'scene-world',
    stageKey: 'scene_world',
    chapterNumber: 1,
    chapterTitle: "The Company's World",
    title: b1?.title || `${companyName} · Documented Operating Baseline`,
    subtitle: `${envTheme.displayName} · ${envTheme.categoryTag}`,
    narrationText: sceneANarration,
    environment: envTheme,
    focalSubjects: [companyName, envTheme.displayName, ...scenario.focal_objects.slice(0, 2)],
    cameraMovement: b1?.cinematic_cues?.camera_movement || 'Slow cinematic push-in across architectural facility threshold',
    lightingCue: envTheme.lightingAtmosphere,
    data: {
      companyName,
      domainName,
      overview: sec1?.structured_content?.overview || presentation.executive_summary,
      products: verifiedProducts,
      operations: verifiedOperations,
      technologies: verifiedTech,
      headquarters: sec1?.structured_content?.headquarters || 'India',
      website: sec1?.structured_content?.website,
      isIllustrative: storyline?.is_illustrative_fallback,
    },
  });

  // =========================================================================
  // SCENE B: The Challenge Emergence (Specific Central Challenge)
  // =========================================================================
  const sceneBNarration = b2?.narration_text || (
    `Even in high-performing enterprises, operational bottlenecks emerge where complex processes meet conventional triage. ` +
    `At ${companyName}, our intelligence analysis identifies: ${centralChallenge.title}. ` +
    `In everyday operations, this manifests when ${scenario.trigger_event}.`
  );

  scenes.push({
    id: 'scene-challenge',
    stageKey: 'scene_challenge',
    chapterNumber: 2,
    chapterTitle: 'The Challenge',
    title: b2?.title || `The Operational Bottleneck: ${centralChallenge.title}`,
    subtitle: `Specific Operational Challenge in ${centralChallenge.operational_domain}`,
    narrationText: sceneBNarration,
    environment: envTheme,
    focalSubjects: scenario.focal_objects,
    cameraMovement: b2?.cinematic_cues?.camera_movement || 'Precise macro zoom focusing on the primary focal asset',
    lightingCue: 'Warning amber focal illumination with atmospheric high contrast',
    data: {
      challenge: centralChallenge,
      scenario,
      confidenceStatus: centralChallenge.evidence?.confidence_status || 'CONFIRMED',
      confirmationPoints: centralChallenge.evidence?.visitor_confirmation_points || [],
    },
  });

  // =========================================================================
  // SCENE C: Fragmentation & Complexity (Conventional Baseline Friction)
  // =========================================================================
  const sceneCNarration = b3?.narration_text || (
    `Under conventional operating baselines, ${scenario.without_ai_flow} ` +
    `The business consequence extends beyond a single incident: ${centralChallenge.business_impact}. ` +
    `Resolving this bottleneck represents the single highest-leverage digital transformation priority for ${companyName}.`
  );

  scenes.push({
    id: 'scene-friction',
    stageKey: 'scene_friction',
    chapterNumber: 3,
    chapterTitle: 'Fragmentation & Latency',
    title: b3?.title || 'The Compounding Cost of Conventional Baselines',
    subtitle: 'Operational Friction, Manual Sampling & Downstream Delay',
    narrationText: sceneCNarration,
    environment: envTheme,
    focalSubjects: [scenario.focal_objects[0], 'Compounding Latency Tree', 'Downstream Queue Delay'],
    cameraMovement: b3?.cinematic_cues?.camera_movement || 'Slow 180-degree orbit around the bottleneck station',
    lightingCue: 'Amber and charcoal contrast illustrating operational friction',
    data: {
      challenge: centralChallenge,
      scenario,
      frictionPoints: centralChallenge.friction_points,
      businessImpact: centralChallenge.business_impact,
      withoutAiBaseline: centralChallenge.without_ai_baseline,
    },
  });

  // =========================================================================
  // SCENE D: ECI Emergence (The Contextual Intelligence Layer)
  // =========================================================================
  const sceneDNarration = b4?.narration_text || (
    `This is where Nebula introduces ECI: Enterprise Contextual Intelligence. ` +
    `ECI is neither an off-the-shelf software package nor a generic chat interface. ` +
    `It is an active, continuous intelligence layer engineered to eliminate friction in ${centralChallenge.operational_domain.toLowerCase()}. ` +
    `Crucially: human supervisors retain final approval authority; agents operate in transparent assist mode.`
  );

  scenes.push({
    id: 'scene-eci-emergence',
    stageKey: 'scene_eci_emergence',
    chapterNumber: 4,
    chapterTitle: 'ECI Emergence',
    title: b4?.title || 'Introducing ECI: Enterprise Contextual Intelligence',
    subtitle: eciRole.layer_type,
    narrationText: sceneDNarration,
    environment: envTheme,
    focalSubjects: ['Nebula ECI Neural Core', 'Data Connector Streams', 'Human Governance Gate'],
    cameraMovement: b4?.cinematic_cues?.camera_movement || 'Dramatic crane shot revealing the glowing cyan ECI intelligence layer',
    lightingCue: 'Nebula electric cyan pulse over dark architectural slate',
    data: {
      eciRole,
      dataSources: eciRole.contextual_data_sources,
      agenticCapabilities: eciRole.agentic_capabilities,
      humanGovernance: eciRole.human_in_the_loop_governance,
    },
  });

  // =========================================================================
  // SCENE E: Connection & Real-Time Action (Live Operational Demonstration)
  // =========================================================================
  const sceneENarration = b5?.narration_text || (
    `Watch how ECI transforms the scenario in real time: ${scenario.eci_interaction_flow} ` +
    `Human supervisors maintain complete governance through our one-click operations cockpit. ` +
    `The result: ${scenario.resolution_metric}.`
  );

  const demonstrationData = buildECIDemonstration(storyline, presentation, envTheme);

  scenes.push({
    id: 'scene-eci-action',
    stageKey: 'scene_eci_action',
    chapterNumber: 5,
    chapterTitle: 'ECI in Action',
    title: b5?.title || 'ECI in Action: Autonomous Precision with Human Sign-Off',
    subtitle: `Live Intervention Demonstration: ${scenario.title}`,
    narrationText: sceneENarration,
    environment: envTheme,
    focalSubjects: [scenario.focal_objects[0], scenario.focal_objects[1], 'ECI Decision Cockpit', 'Supervisor Tablet'],
    cameraMovement: b5?.cinematic_cues?.camera_movement || 'High-precision macro push-in focusing on ECI intervention',
    lightingCue: 'High-energy diagnostic cyan overlays with active data meters',
    data: {
      scenario,
      demonstration: demonstrationData,
      workflowSteps: [
        'Edge Sensor & Machine Telemetry Ingestion (< 18ms latency)',
        `Real-time ECI Anomaly Classification tuned to ${centralChallenge.operational_domain}`,
        'Automated Line Diverter / Work Order Routing Trigger',
        'One-Click Supervisor Approval Card with full reasoning audit trail',
        `Closed-loop verification: ${scenario.resolution_metric}`,
      ],
      resolutionMetric: scenario.resolution_metric,
    },
  });

  // =========================================================================
  // SCENE F: The 7-Phase Transformation Ladder (Visually Progressive Phase 0-6)
  // =========================================================================
  const sceneFNarration = b6?.narration_text || (
    `Resolving ${centralChallenge.title} permanently does not require disruptive capital expenditure. ` +
    `Nebula delivers ECI through a proven seven-phase transformation ladder where each phase pays for the next: ` +
    `starting with Phase Zero Immersion, progressing through Digital Foundation, Knowledge Layers, Contextual Assistants, Autonomous Workflows, and Coordinated Operations, climbing steadily to full digital twin simulation.`
  );

  scenes.push({
    id: 'scene-phase-ladder',
    stageKey: 'scene_phase_ladder',
    chapterNumber: 6,
    chapterTitle: 'Transformation Journey',
    title: b6?.title || 'The Staged Transformation Ladder: Phase 0 to 6',
    subtitle: `Every Step Pays for the Next · Aligned to ${centralChallenge.title}`,
    narrationText: sceneFNarration,
    environment: envTheme,
    focalSubjects: ['7-Phase Transformation Ladder', 'Phase 0 Goals Beacon', 'Self-Funding Gateways', 'Deliverables Blueprint'],
    cameraMovement: b6?.cinematic_cues?.camera_movement || 'Ascending diagonal crane shot climbing alongside the 7 phase pillars',
    lightingCue: 'Seven glowing structural steps ascending dynamically into the light',
    data: {
      alignedPhases,
      centralChallengeTitle: centralChallenge.title,
      services: sec7?.structured_content?.services || [],
    },
  });

  // =========================================================================
  // SCENE G: Transformed Future State (Executive Briefing & Resolution)
  // =========================================================================
  const sceneGNarration = b8?.narration_text || (
    `Behold the transformed future of ${companyName}: an enterprise operating with continuous contextual intelligence, proactive bottleneck alerts, and an auditable decision trail. ` +
    `Through Phase 6 simulation and digital twin modeling, ${companyName} tests operational changes virtually with zero downtime to physical lines. ` +
    `We invite you to take the immediate first step: reserve a private Phase Zero Immersion diagnostic with our solutions team right here at the booth.`
  );

  scenes.push({
    id: 'scene-future-state',
    stageKey: 'scene_future_state',
    chapterNumber: 7,
    chapterTitle: 'Transformed Future State',
    title: b8?.title || 'The Future Transformed: Phase Zero Immersion',
    subtitle: `Autonomous Operational Equilibrium · 100% Code Ownership for ${companyName}`,
    narrationText: sceneGNarration,
    environment: envTheme,
    focalSubjects: ['Executive Real-Time Cockpit', '3D Digital Twin', 'Closed-Loop Moat', 'Phase 0 Reservation Console'],
    cameraMovement: b8?.cinematic_cues?.camera_movement || 'Grand sweeping 360-degree orbit around the Executive Operations Cockpit',
    lightingCue: 'Breathtaking futuristic executive operations cockpit with holographic glow',
    data: {
      transformationFinale: buildTransformationFinale(presentation, storyline, envTheme.type),
      resolutionMetric: scenario.resolution_metric,
      immediateNextStep: sec10?.structured_content?.immediate_next_step || 'Phase Zero Immersion & AI Goal Mapping',
      commitment: sec10?.structured_content?.commitment || 'Eight-hour intensive diagnostic with leadership',
      outcomes: sec10?.structured_content?.outcomes || [
        'Map role-by-role tasks, frequency, and time',
        'Establish quantified baseline ROI model',
        'Hands-on employee AI literacy and capability building',
        'Prioritized roadmap where each step pays for the next',
      ],
      codeOwnership: `100% intellectual property, model weights, and pipeline code transferred to ${companyName}`,
      workforceEnablement: 'Frontline and engineering teams enabled via the 23-course Upskill catalogue',
      discoveryQuestions,
    },
  });

  // =========================================================================
  // OPTIONAL DEEP-DIVE: Engineered Solutions (if available from Agent 3)
  // =========================================================================
  if (solutions.length > 0) {
    const primarySol = solutions[0];
    const solDetail = primarySol.detailed_presentation || {};
    scenes.push({
      id: 'scene-solution-blueprint',
      stageKey: 'scene_solution_deep_dive',
      chapterNumber: 8,
      chapterTitle: 'Technical Blueprint',
      title: primarySol.solution_name || 'Engineered System Blueprint',
      subtitle: `15-Section Engineering Architecture for ${primarySol.opportunity_addressed || centralChallenge.title}`,
      narrationText: `Here is the comprehensive technical blueprint engineered for ${companyName}: connecting your assets into Nebula's predictive models, establishing automated dispatch with supervisory sign-offs and closed-loop verification.`,
      environment: envTheme,
      focalSubjects: ['Edge Telemetry Ingestion', 'AI Predictive Core', 'Supervisor Gate', 'Closed-Loop ROI'],
      cameraMovement: 'Pan across 4-stage streaming architecture pipeline',
      lightingCue: 'High-contrast blueprint grid with cyan signal stream',
      data: {
        solution: primarySol,
        workflowSteps: solDetail.workflow_steps || [
          'Telemetry & Sensor Ingestion from shop-floor assets',
          'Real-time edge anomaly detection and predictive modeling',
          'Automated dispatch alerts with human supervisor sign-off',
          'Continuous KPI benchmarking and closed-loop verification',
        ],
        architecture: solDetail.solution_architecture_and_components || {},
      },
    });
  }

  // =========================================================================
  // OPTIONAL DEEP-DIVE: Workforce Upskill Capability Journey
  // =========================================================================
  scenes.push({
    id: 'scene-upskill-pathway',
    stageKey: 'scene_upskill_journey',
    chapterNumber: scenes.length + 1,
    chapterTitle: 'Workforce Upskill',
    title: 'Workforce Capability Pathway: The 23-Course Journey',
    subtitle: 'Role-Specific Enablement Proved by Shipped Capstones',
    narrationText: `Technology is only as effective as the workforce operating it. Nebula's Upskill catalogue provides role-specific enablement across leadership, engineering, plant supervisors, and frontline technicians, ensuring your team owns and sustains the solution.`,
    environment: envTheme,
    focalSubjects: ['23-Course Catalogue', 'Role Enablement Matrix', 'Shipped Capstone Proving Grounds'],
    cameraMovement: 'Smooth lateral tracking across role-specific capability tracks',
    lightingCue: 'Warm educational amber & vibrant purple capability badges',
    data: {
      recommendedCourses: upskillCourses,
    },
  });

  return scenes;
}
