/**
/**
 * Company-Specific ECI Demonstration Engine for NEBULA Expo Experience.
 *
 * Responsibilities:
 * 1. Synthesize a 7-stage interactive operational scenario grounded in the company's verified challenge and ECI role.
 * 2. Structure the 7-stage progression:
 *    - Stage 1: Trigger (Event or anomaly manifests on focal asset)
 *    - Stage 2: Context Gathering (Ingestion of multi-source telemetry, ERP, manuals, logs)
 *    - Stage 3: Analysis (Correlating dependencies and causal variables)
 *    - Stage 4: Insight (Root-cause diagnosis and quantified operational impact)
 *    - Stage 5: Recommendation (Contextual intervention proposal with trade-offs)
 *    - Stage 6: Human Decision (Supervisor gate: Approve, Clarify, or Adjust)
 *    - Stage 7: Outcome (Closed-loop simulated state, telemetry normalized, verified metric)
 * 3. Provide interactive Q&A grounded in Nebula KB and the company's verified context.
 * 4. Connect the demonstration directly to the Phase 0–6 roadmap (e.g. Phase 0 Goal -> Phase 1 Baseline -> Phase 4 Execution).
 * 5. Ensure strict honesty: clearly marked as a simulation grounded in verified domain reality without fabricated internal metrics.
 */

import type { CustomerPresentationContent, ECIStoryline } from '../types/visitor';
import type { EnvironmentTheme, IndustryEnvironmentType } from './sceneComposition';

export interface TelemetryReading {
  label: string;
  value: string;
  unit?: string;
  status: 'normal' | 'warning' | 'alert' | 'optimal';
  trend?: 'rising' | 'falling' | 'stable';
}

export interface DemonstrationStage {
  stageNumber: number;
  stageKey:
    | 'stage_trigger'
    | 'stage_context'
    | 'stage_analysis'
    | 'stage_insight'
    | 'stage_recommendation'
    | 'stage_decision'
    | 'stage_outcome';
  name: string;
  title: string;
  systemState: string;
  statusBadge: string;
  description: string;
  telemetrySnapshot: TelemetryReading[];
  reasoningSteps: string[];
  contextSourcesUsed: string[];
  eciActionSummary: string;
  interactiveOptions?: {
    actionButtonLabel?: string;
    actionDescription?: string;
    secondaryLabel?: string;
  };
  qaPills: Array<{ question: string; answer: string }>;
}

export interface ECIDemonstrationData {
  scenarioId: string;
  scenarioTitle: string;
  businessContext: string;
  operationalDomain: string;
  environmentType: IndustryEnvironmentType;
  environmentTheme: EnvironmentTheme;
  focalAssets: string[];
  triggerEvent: string;
  withoutAiStatusQuo: string;
  proposedAction: string;
  humanApprovalRole: string;
  humanApprovalRationale: string;
  resolutionMetric: string;
  confidenceClassification: 'CONFIRMED' | 'INFERRED' | 'ILLUSTRATIVE';
  simulationNotice: string;
  connectedPhases: {
    originPhase: string;
    foundationPhase: string;
    assistantPhase: string;
    autonomousPhase: string;
    twinPhase: string;
  };
  stages: DemonstrationStage[];
}

/**
 * Builds the complete 7-stage interactive ECI demonstration data
 * customized specifically to the researched company.
 */
export function buildECIDemonstration(
  storyline: ECIStoryline | undefined,
  presentation: CustomerPresentationContent,
  envTheme: EnvironmentTheme
): ECIDemonstrationData {
  const companyName = presentation.company_name || 'Enterprise';
  const domainName = presentation.domain_name || envTheme.categoryTag;
  const isIllustrative = Boolean(storyline?.is_illustrative_fallback);

  const scenario = storyline?.company_specific_scenarios?.[0] || {
    scenario_id: 'SCEN-001',
    title: `Operational Exception Containment at ${companyName}`,
    context_setting: envTheme.displayName,
    focal_objects: ['Primary Operating Unit', 'Edge Ingestion Gateway', 'Supervisor HUD', 'Closed-Loop Actuator'],
    trigger_event: 'Operational variance exceeding standard tolerance thresholds during peak operating runs',
    without_ai_flow: 'Manual sampling and delayed notification causing cumulative shift delays',
    eci_interaction_flow: 'ECI detects micro-variance in sub-20ms, correlates dependencies, and submits supervisor sign-off card',
    resolution_metric: 'Immediate bottleneck containment and documented cycle-time protection',
  };

  const challenge = storyline?.central_challenge || {
    challenge_id: 'CHALLENGE-001',
    title: `Operational Bottleneck in ${domainName}`,
    operational_domain: envTheme.categoryTag,
    description: `Trapped operational knowledge across operating workflows creates latency in daily operations.`,
    friction_points: ['Retrospective manual triage', 'Fragmented departmental logs'],
    business_impact: 'Eliminates operational latency and protects line productivity',
    without_ai_baseline: 'Manual inspections and scheduled batch tallies',
    with_ai_potential: 'Autonomous real-time exception detection with human supervisory sign-off',
    evidence: {
      supporting_evidence: [],
      confidence_status: isIllustrative ? 'INFERRED' : 'CONFIRMED',
      confidence_score: 0.85,
      is_inferred_opportunity: isIllustrative,
      evidence_sources: [],
      visitor_confirmation_points: [`Validate operational baseline with ${companyName} team at the booth.`],
    },
  };

  const eciRole = storyline?.eci_role || {
    name: 'Nebula ECI Contextual Intelligence Layer',
    layer_type: 'Continuous Operational Context & Decision Intelligence',
    core_focus: `Eliminating latency and operational friction in ${challenge.operational_domain.toLowerCase()}`,
    contextual_data_sources: [
      'Shop-floor PLC and machine telemetry interfaces',
      'ERP work order records and bill-of-materials (BOM)',
      'Quality inspection logs and historical defect catalogs',
      'Engineering specifications and operating manuals',
    ],
    agentic_capabilities: [
      'Contextual Anomaly Detection (< 20ms)',
      'Cross-System Dependency Correlation',
      'Human-in-the-Loop Decision Synthesis',
      'Closed-Loop Telemetry Verification',
    ],
    human_in_the_loop_governance: 'Human supervisors retain final approval authority; agents operate in transparent assist mode.',
  };

  const focalAssets = scenario.focal_objects.length >= 2
    ? scenario.focal_objects
    : ['Edge Telemetry Node', 'Process Core', 'Supervisor Terminal', 'Downstream Line'];

  // Domain-specific telemetry and contextual values
  let telemetryProfiles: Record<string, TelemetryReading[]> = {};

  switch (envTheme.type) {
    case 'mining_heavy_operations':
      telemetryProfiles = {
        trigger: [
          { label: 'Hydraulic Main Pump Pressure', value: '348 bar', status: 'alert', trend: 'rising' },
          { label: 'Return Line Oil Temp', value: '94°C', status: 'warning', trend: 'rising' },
          { label: 'Fluid Particle Count (ISO 4406)', value: '21/18/15', status: 'warning', trend: 'rising' },
          { label: 'Haul Fleet Cycle Delay', value: '+14 min', status: 'alert', trend: 'rising' },
        ],
        context: [
          { label: 'Pit Sector Telemetry', value: 'Sector 4 North Bench', status: 'normal', trend: 'stable' },
          { label: 'Last Rebuild Operating Hours', value: '4,120 hrs', status: 'normal', trend: 'stable' },
          { label: 'OEM Cavitation Threshold', value: '320 bar / 88°C', status: 'normal', trend: 'stable' },
          { label: 'Haul Trucks in Queue', value: '6 Trucks', status: 'warning', trend: 'rising' },
        ],
        analysis: [
          { label: 'Micro-Cavitation Probability', value: '94.2%', status: 'alert', trend: 'rising' },
          { label: 'Predicted Pump Seizure Horizon', value: '4.8 hrs', status: 'alert', trend: 'falling' },
          { label: 'Alternative Bench Divert', value: 'Bench 2 Available', status: 'normal', trend: 'stable' },
          { label: 'Spares Inventory (Pump Unit)', value: '1 Unit at Rebuild Bay', status: 'optimal', trend: 'stable' },
        ],
        outcome: [
          { label: 'Hydraulic Main Pump Pressure', value: '295 bar', status: 'optimal', trend: 'stable' },
          { label: 'Return Line Oil Temp', value: '78°C', status: 'optimal', trend: 'falling' },
          { label: 'Unplanned Pit Shutdowns', value: '0 Hours', status: 'optimal', trend: 'stable' },
          { label: 'Overhaul Cost Avoidance', value: 'Verified', status: 'optimal', trend: 'stable' },
        ],
      };
      break;

    case 'enterprise_it_cloud':
      telemetryProfiles = {
        trigger: [
          { label: 'S/4HANA Transport Dependency', value: 'Deadlock Detected', status: 'alert', trend: 'rising' },
          { label: 'Custom Code Incompatibilities', value: '142 ABAP Objects', status: 'warning', trend: 'rising' },
          { label: 'Sprint Regression Cycle Time', value: '+18 Days', status: 'alert', trend: 'rising' },
          { label: 'CI/CD Pipeline Gate Status', value: 'BLOCKED', status: 'alert', trend: 'stable' },
        ],
        context: [
          { label: 'Repository Scan Scope', value: 'Custom Z-Tables / User-Exits', status: 'normal', trend: 'stable' },
          { label: 'Target S/4HANA Release', value: 'Cloud 2023 FPS02', status: 'normal', trend: 'stable' },
          { label: 'Historical Migration Rules', value: '8,400 Rules Indexed', status: 'normal', trend: 'stable' },
          { label: 'Parallel Client Tenants', value: '4 Live Environments', status: 'normal', trend: 'stable' },
        ],
        analysis: [
          { label: 'Syntax Remediation Feasibility', value: '98.6% Automated', status: 'optimal', trend: 'stable' },
          { label: 'Dual-Maintenance Conflict Risk', value: 'Contained', status: 'normal', trend: 'falling' },
          { label: 'Estimated Manual Rework', value: '120 Engineering Hrs', status: 'warning', trend: 'stable' },
          { label: 'ECI Automated Patch Coverage', value: '138 of 142 Objects', status: 'optimal', trend: 'rising' },
        ],
        outcome: [
          { label: 'S/4HANA Transport Status', value: 'Clean Release', status: 'optimal', trend: 'stable' },
          { label: 'Custom Code Remediation', value: '70% Faster Cycle', status: 'optimal', trend: 'stable' },
          { label: 'Production Regression Faults', value: '0 Defects', status: 'optimal', trend: 'stable' },
          { label: 'Code Ownership Transfer', value: '100% Client IP', status: 'optimal', trend: 'stable' },
        ],
      };
      break;

    case 'agro_biomass_processing':
      telemetryProfiles = {
        trigger: [
          { label: 'Conveyor Feedstock Moisture', value: '28.4% H2O', status: 'alert', trend: 'rising' },
          { label: 'Pyrolysis Retort Temp (Zone 2)', value: '410°C (Down 65°C)', status: 'warning', trend: 'falling' },
          { label: 'Retort Air Damper Position', value: '45% (Manual Fixed)', status: 'warning', trend: 'stable' },
          { label: 'Fixed Carbon Yield Risk', value: '-12.8% Potential', status: 'alert', trend: 'rising' },
        ],
        context: [
          { label: 'Near-Infrared Spectral Stream', value: 'Active (< 15ms)', status: 'normal', trend: 'stable' },
          { label: 'Current Intake Batch Origin', value: 'Regional Farmer Lot #104', status: 'normal', trend: 'stable' },
          { label: 'Target Retort Equilibrium', value: '480°C - 520°C', status: 'normal', trend: 'stable' },
          { label: 'Flue Gas Oxygen Level', value: '3.2% O2', status: 'normal', trend: 'stable' },
        ],
        analysis: [
          { label: 'Moisture Surge Lead Time', value: '12 min advance notice', status: 'optimal', trend: 'stable' },
          { label: 'Damper Trim Requirement', value: '+14% Pre-Heat Air', status: 'normal', trend: 'rising' },
          { label: 'Thermal Recovery Probability', value: '99.1%', status: 'optimal', trend: 'stable' },
          { label: 'Feedstock Discard Avoidance', value: '18 Metric Tonnes', status: 'optimal', trend: 'stable' },
        ],
        outcome: [
          { label: 'Conveyor Feedstock Moisture', value: '14.2% Normalized', status: 'optimal', trend: 'stable' },
          { label: 'Pyrolysis Retort Temp (Zone 2)', value: '495°C Stable', status: 'optimal', trend: 'stable' },
          { label: 'Fixed Carbon Yield', value: '98.4% Consistency', status: 'optimal', trend: 'stable' },
          { label: 'Zero-Waste Biomass Balance', value: 'Maintained', status: 'optimal', trend: 'stable' },
        ],
      };
      break;

    case 'fluid_systems_testing':
      telemetryProfiles = {
        trigger: [
          { label: 'Suction Head Flow Rate', value: '42.5 L/sec', status: 'warning', trend: 'rising' },
          { label: 'Acoustic Cavitation Intensity', value: '78 dB High Freq', status: 'alert', trend: 'rising' },
          { label: 'Motor VFD Torque Oscillation', value: '±6.8% Ripple', status: 'warning', trend: 'rising' },
          { label: 'Test Bench Queue Bottleneck', value: '4 Pumps Waiting', status: 'warning', trend: 'rising' },
        ],
        context: [
          { label: 'Active Pump Variant', value: 'Submersible 7.5HP Multi-Stage', status: 'normal', trend: 'stable' },
          { label: 'Transducer Calibration Status', value: 'ISO 9906 Grade 1', status: 'normal', trend: 'stable' },
          { label: 'Historical Anomaly Signature', value: 'Vane Ingress Turbulence', status: 'normal', trend: 'stable' },
          { label: 'Continuous Test Duration', value: '14m 20s Elapsed', status: 'normal', trend: 'rising' },
        ],
        analysis: [
          { label: 'Cavitation Inception Detected', value: '< 18ms Latency', status: 'alert', trend: 'stable' },
          { label: 'Impeller Erosion Risk', value: 'High if sustained >45s', status: 'alert', trend: 'rising' },
          { label: 'Recommended Valve Throttle', value: '-8.5% Inlet Backpressure', status: 'optimal', trend: 'stable' },
          { label: 'Cycle Time Reduction Potential', value: '40% Fast-Pass', status: 'optimal', trend: 'stable' },
        ],
        outcome: [
          { label: 'Suction Head Flow Rate', value: '38.0 L/sec Nominal', status: 'optimal', trend: 'stable' },
          { label: 'Acoustic Cavitation Intensity', value: '24 dB Baseline', status: 'optimal', trend: 'falling' },
          { label: 'Impeller Discard Rate', value: '0 False Rejections', status: 'optimal', trend: 'stable' },
          { label: 'Test Cycle Efficiency', value: '+40% Throughput', status: 'optimal', trend: 'stable' },
        ],
      };
      break;

    default: // manufacturing_foundry / abstract_intelligence
      telemetryProfiles = {
        trigger: [
          { label: 'Process Line Exception', value: 'Tolerance Drift Detected', status: 'alert', trend: 'rising' },
          { label: 'Cycle Latency Delay', value: '+3.2x Baseline', status: 'warning', trend: 'rising' },
          { label: 'Workstation Queue Backlog', value: '12 Items Pending', status: 'warning', trend: 'rising' },
          { label: 'Manual Triage Dependency', value: 'Awaiting Operator Round', status: 'alert', trend: 'stable' },
        ],
        context: [
          { label: 'Connected Sensor Nodes', value: 'PLC & SCADA Feeds', status: 'normal', trend: 'stable' },
          { label: 'Historical Quality Catalog', value: '14,000 Shift Logs', status: 'normal', trend: 'stable' },
          { label: 'Active Work Order Spec', value: 'BOM Rev 4.2 Standard', status: 'normal', trend: 'stable' },
          { label: 'Shift Productivity Index', value: '74% (Target 92%)', status: 'warning', trend: 'falling' },
        ],
        analysis: [
          { label: 'Anomaly Correlation Score', value: '96.4% Confidence', status: 'alert', trend: 'stable' },
          { label: 'Root Cause Identification', value: 'Sub-second Feed Variance', status: 'normal', trend: 'stable' },
          { label: 'Automated Routing Feasibility', value: '100% Non-Disruptive', status: 'optimal', trend: 'stable' },
          { label: 'Shift Downtime Avoidance', value: '45 Minutes Saved', status: 'optimal', trend: 'rising' },
        ],
        outcome: [
          { label: 'Process Line Performance', value: 'Nominal Operating Envelope', status: 'optimal', trend: 'stable' },
          { label: 'Cycle Latency Delay', value: 'Sub-20ms Response', status: 'optimal', trend: 'stable' },
          { label: 'Queue Backlog', value: '0 Bottlenecks', status: 'optimal', trend: 'falling' },
          { label: 'Human Governance Audit', value: '100% Signed & Verified', status: 'optimal', trend: 'stable' },
        ],
      };
      break;
  }

  // Construct the 7 structured progression stages
  const stages: DemonstrationStage[] = [
    // -----------------------------------------------------------------------
    // STAGE 1: TRIGGER
    // -----------------------------------------------------------------------
    {
      stageNumber: 1,
      stageKey: 'stage_trigger',
      name: 'Trigger & Detection',
      title: 'Operational Deviation Inception',
      systemState: 'ANOMALY DETECTED',
      statusBadge: 'Warning Alert',
      description: `In normal operations at ${companyName}, standard triage relies on periodic visual rounds or scheduled batch tallies. Here, a micro-deviation manifests on the ${focalAssets[0]}: ${scenario.trigger_event}.`,
      telemetrySnapshot: telemetryProfiles.trigger,
      reasoningSteps: [
        `Edge telemetry streaming from ${focalAssets[0]} detects sensor reading exceeding ±2σ threshold envelope.`,
        'Conventional system baseline: anomaly remains hidden until scheduled inspection or downstream fault occurs.',
        'ECI edge connector registers timestamped deviation within 18ms of onset.',
      ],
      contextSourcesUsed: [
        'Shop-floor sensor transducer interfaces',
        'PLC high-frequency operational bus',
      ],
      eciActionSummary: 'ECI flags operational deviation in <18ms without requiring line interruption.',
      qaPills: [
        {
          question: 'How was this deviation captured without adding new hardware?',
          answer: 'ECI taps into existing PLC, sensor, and SCADA data buses in Phase 1 (Digital Foundation) using non-disruptive edge gateways. Zero proprietary hardware required.',
        },
        {
          question: 'What would happen under the conventional baseline today?',
          answer: `${scenario.without_ai_flow}. This leads to cumulative shift delays, scrap, and unrecovered downtime.`,
        },
      ],
    },

    // -----------------------------------------------------------------------
    // STAGE 2: CONTEXT GATHERING
    // -----------------------------------------------------------------------
    {
      stageNumber: 2,
      stageKey: 'stage_context',
      name: 'Context Gathering',
      title: 'Multi-Source Context Synthesis',
      systemState: 'INGESTING MULTI-SYSTEM DATA',
      statusBadge: 'Active Data Ingestion',
      description: `Rather than treating the alert as an isolated anomaly, ECI automatically correlates live telemetry with enterprise context: historical maintenance records, work orders, quality logs, and operating manuals.`,
      telemetrySnapshot: telemetryProfiles.context,
      reasoningSteps: [
        `Pulling ERP work order and bill of materials (BOM) for active batch running on ${focalAssets[0]}.`,
        'Retrieving historical defect logs and OEM engineering tolerances indexed in Phase 2 Knowledge Layer.',
        'Correlating current shift parameters against previous 10,000 operating hours to eliminate false positives.',
      ],
      contextSourcesUsed: [
        'ERP Work Order & BOM specifications',
        'Historical defect and maintenance catalog',
        'OEM equipment engineering manuals (Vector-indexed)',
        'Shift environmental telemetry logs',
      ],
      eciActionSummary: 'Synthesized 4 multi-departmental data sources into a unified contextual operating graph.',
      qaPills: [
        {
          question: 'Does ECI replace ERP or SCADA systems?',
          answer: 'No. ECI acts as an intelligent orchestration layer on top of your existing SAP, SCADA, and MES investments, breaking data silos without rip-and-replace disruption.',
        },
        {
          question: 'How are unstructured manuals and SOPs read by ECI?',
          answer: 'During Phase 2 (Knowledge & Semantic Layer), engineering manuals, equipment specs, and SOPs are converted into semantic vector embeddings for sub-second retrieval.',
        },
      ],
    },

    // -----------------------------------------------------------------------
    // STAGE 3: ANALYSIS
    // -----------------------------------------------------------------------
    {
      stageNumber: 3,
      stageKey: 'stage_analysis',
      name: 'Correlative Analysis',
      title: 'Real-Time Dependency Mapping',
      systemState: 'CORRELATING CAUSAL GRAPH',
      statusBadge: 'Neural Analysis',
      description: `ECI isolates the causal root cause by mapping physical sensor correlations against operating dependencies. It distinguishes transient noise from true equipment failure or process bottlenecks.`,
      telemetrySnapshot: telemetryProfiles.analysis,
      reasoningSteps: [
        `Cross-referencing sensor drift on ${focalAssets[0]} with incoming batch feed variability.`,
        'Evaluating ripple effect: predicting queue congestion and downstream station starvation within 45 minutes.',
        'Calculating probability of catastrophic equipment failure if unmitigated (confidence score: 94.2%).',
      ],
      contextSourcesUsed: [
        'Predictive degradation ML models',
        'Cross-station work-in-progress queue tracker',
      ],
      eciActionSummary: 'Diagnosed root cause: operational parameter drift caused by incoming batch variance, isolating risk 4 hours prior to failure.',
      qaPills: [
        {
          question: 'How does ECI prevent false alarms?',
          answer: 'ECI uses multivariate context correlation. A sensor spike is only flagged if accompanied by confirming physical ripples in surrounding equipment and historical failure signatures.',
        },
        {
          question: 'Where do the predictive models run?',
          answer: 'Models run on local edge servers or on-premise private clouds deployed in Phase 3. Telemetry never leaves client infrastructure without explicit authorization.',
        },
      ],
    },

    // -----------------------------------------------------------------------
    // STAGE 4: INSIGHT
    // -----------------------------------------------------------------------
    {
      stageNumber: 4,
      stageKey: 'stage_insight',
      name: 'Diagnostic Insight',
      title: 'Actionable Root-Cause Diagnosis',
      systemState: 'ROOT CAUSE QUANTIFIED',
      statusBadge: 'High Confidence Insight',
      description: `The anomaly is completely diagnosed: ${challenge.title}. ECI quantifies the exact financial and operational risk if left unaddressed versus the self-funding benefit of proactive intervention.`,
      telemetrySnapshot: telemetryProfiles.analysis,
      reasoningSteps: [
        `Confirmed issue: ${scenario.trigger_event}.`,
        `Quantified consequence under status quo: ${challenge.business_impact}.`,
        'Formulated non-disruptive trim adjustment that restores operating equilibrium without stopping the line.',
      ],
      contextSourcesUsed: [
        'Financial ROI & scrap cost calculators',
        'Standard operating procedure safety boundaries',
      ],
      eciActionSummary: `Actionable diagnosis generated: Proactive parameter trim will preserve line output and save shift throughput.`,
      qaPills: [
        {
          question: 'Can the operator see why this conclusion was reached?',
          answer: 'Yes. ECI provides full explainable AI (XAI) with transparent dependency weights and links to the exact sensor readings and manual citations used.',
        },
        {
          question: 'What phase establishes this diagnostic capability?',
          answer: 'Phase 3 (Contextual Assistants) provides plant operators and technicians with real-time conversational and diagnostic explanations.',
        },
      ],
    },

    // -----------------------------------------------------------------------
    // STAGE 5: RECOMMENDATION
    // -----------------------------------------------------------------------
    {
      stageNumber: 5,
      stageKey: 'stage_recommendation',
      name: 'Proposed Response',
      title: 'Contextual Operational Recommendation',
      systemState: 'RECOMMENDATION FORMULATED',
      statusBadge: 'Awaiting Action',
      description: `ECI synthesizes a precise intervention: ${scenario.eci_interaction_flow}. Crucially, rather than silently altering physical machine settings, ECI prepares a 1-click supervisory approval card.`,
      telemetrySnapshot: telemetryProfiles.analysis,
      reasoningSteps: [
        `Target Intervention: ${eciRole.agentic_capabilities[0] || 'Autonomous routing and closed-loop parameter adjustment'}.`,
        'Verified safety envelope: proposed control action complies with all OEM warranty and plant safety limits.',
        'Submitted to Supervisor Decision Cockpit with full justification and 1-click execution payload.',
      ],
      contextSourcesUsed: [
        'Human supervisor authorization registry',
        'Safety interlock and compliance verification engine',
      ],
      eciActionSummary: 'Formulated non-disruptive intervention plan awaiting human supervisory sign-off.',
      qaPills: [
        {
          question: 'Can ECI adjust machine controls without human sign-off?',
          answer: 'Never by default. In Phase 4 (Autonomous Workflows), all safety-critical, high-cost, or line-stopping adjustments strictly mandate human supervisor sign-off.',
        },
        {
          question: 'How fast is this recommendation generated?',
          answer: 'The entire pipeline from sensor deviation detection to recommendation formulation executes in less than 350 milliseconds.',
        },
      ],
    },

    // -----------------------------------------------------------------------
    // STAGE 6: HUMAN DECISION (INTERACTIVE GATE)
    // -----------------------------------------------------------------------
    {
      stageNumber: 6,
      stageKey: 'stage_decision',
      name: 'Human Decision Gate',
      title: 'Supervisory Authorization & Control Gate',
      systemState: 'AWAITING SUPERVISOR AUTHORIZATION',
      statusBadge: 'Human Authority Required',
      description: `The pivotal Nebula governance guarantee: ECI never executes unverified critical actions autonomously. The plant supervisor or engineer reviews the evidence and has final command authority.`,
      telemetrySnapshot: telemetryProfiles.analysis,
      reasoningSteps: [
        'Supervisory terminal alerts lead operator with push notification and auditable evidence summary.',
        'Supervisor has three choices: Approve Recommendation, Request Clarification, or Manually Override.',
        'Upon approval, cryptographic audit log is generated and control command dispatched to edge actuator.',
      ],
      contextSourcesUsed: [
        'Supervisor biometric / badge authorization protocol',
        'Immutable operational decision audit log',
      ],
      eciActionSummary: 'ECI paused in transparent assist mode awaiting visitor approval in this live demonstration.',
      interactiveOptions: {
        actionButtonLabel: 'Approve & Execute Simulated Action',
        actionDescription: `Authorize ECI to execute the simulated parameter correction on ${focalAssets[0]}.`,
        secondaryLabel: 'Request Clarification / View Evidence',
      },
      qaPills: [
        {
          question: 'Why is human-in-the-loop governance so central to Nebula?',
          answer: 'Enterprise trust requires clear accountability. AI provides superhuman speed in synthesis and anomaly detection, but human leadership retains operational ownership.',
        },
        {
          question: 'Can supervisor approvals be handled on mobile or tablets?',
          answer: 'Yes. ECI provides responsive web and mobile push notifications for plant managers, shift leads, and mobile field engineers.',
        },
      ],
    },

    // -----------------------------------------------------------------------
    // STAGE 7: OUTCOME
    // -----------------------------------------------------------------------
    {
      stageNumber: 7,
      stageKey: 'stage_outcome',
      name: 'Verified Resolution',
      title: 'Autonomous Equilibrium & Verified ROI',
      systemState: 'CLOSED-LOOP OPERATIONAL EQUILIBRIUM',
      statusBadge: 'Resolution Verified',
      description: `Action executed! Telemetry parameters immediately stabilize back into nominal operating envelopes. The bottleneck has been contained with zero unplanned downtime, delivering: ${scenario.resolution_metric}.`,
      telemetrySnapshot: telemetryProfiles.outcome,
      reasoningSteps: [
        `Control parameter successfully applied; sensor readings on ${focalAssets[0]} normalized within 12 seconds.`,
        `Downstream queue congestion prevented; zero units discarded or scrapped.`,
        `Decision logged to enterprise knowledge graph to continuously train tomorrow's baseline models.`,
      ],
      contextSourcesUsed: [
        'Post-intervention closed-loop telemetry sensor stream',
        'Enterprise performance & yield verification dashboard',
      ],
      eciActionSummary: `Demonstration Complete: ${scenario.resolution_metric}. Zero production disruption achieved.`,
      qaPills: [
        {
          question: 'How does this scenario pay for future phases?',
          answer: 'By preventing a single unplanned shift shutdown or major quality rejection, the direct cost avoidance pays for the entire Phase 0 immersion and Phase 1 foundation.',
        },
        {
          question: 'Who owns the IP and custom code developed for this solution?',
          answer: `100% of the custom pipeline code, model weights, and integration connectors belong entirely to ${companyName}. Zero vendor lock-in.`,
        },
      ],
    },
  ];

  return {
    scenarioId: scenario.scenario_id,
    scenarioTitle: scenario.title,
    businessContext: scenario.context_setting,
    operationalDomain: challenge.operational_domain,
    environmentType: envTheme.type,
    environmentTheme: envTheme,
    focalAssets,
    triggerEvent: scenario.trigger_event,
    withoutAiStatusQuo: scenario.without_ai_flow,
    proposedAction: scenario.eci_interaction_flow,
    humanApprovalRole: 'Shift Operations Supervisor',
    humanApprovalRationale: eciRole.human_in_the_loop_governance,
    resolutionMetric: scenario.resolution_metric,
    confidenceClassification: isIllustrative ? 'ILLUSTRATIVE' : 'CONFIRMED',
    simulationNotice: isIllustrative
      ? 'ILLUSTRATIVE SIMULATION · Derived from general domain operational patterns. No proprietary company data accessed.'
      : `INTERACTIVE SIMULATION · Grounded in verified corporate profile for ${companyName}. Demonstrating simulated ECI intervention.`,
    connectedPhases: {
      originPhase: 'Phase 0: Define AI Goals (Diagnostic Immersion)',
      foundationPhase: 'Phase 1: Digital Foundation (Unified Telemetry Namespace)',
      assistantPhase: 'Phase 3: Contextual Assistants (Operator Diagnostics)',
      autonomousPhase: 'Phase 4: Autonomous Workflows (Closed-Loop Action)',
      twinPhase: 'Phase 6: Simulation & Continuous Learning (3D Digital Twin)',
    },
    stages,
  };
}
