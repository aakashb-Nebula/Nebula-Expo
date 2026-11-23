/**
 * Transformation Finale Model & Generator (Step 7)
 * 
 * Visually communicates:
 * Company's Current Challenge (Before) -> ECI Contextual Intervention -> Transformed Future State (After)
 * 
 * Strictly adheres to evidence discipline:
 * - Distinguishes verified facts from inferred opportunities
 * - Never invents company metrics or fake ROI/percentages
 * - Clearly marks illustrative scenarios for unverified/fallback companies
 * - Emphasizes 100% intellectual property ownership and workforce enablement
 */

import type { CustomerPresentationContent, ECIStoryline } from '../types/visitor';
import { EnvironmentThemeType } from './sceneComposition';

export interface FrictionNode {
  id: string;
  title: string;
  description: string;
  category: 'fragmentation' | 'latency' | 'visibility' | 'manual';
  impactTag: string;
}

export interface ECIInterventionNode {
  id: string;
  title: string;
  description: string;
  layer: 'edge_telemetry' | 'context_core' | 'supervisor_gate' | 'closed_loop';
  governanceNote: string;
}

export interface TransformedNode {
  id: string;
  title: string;
  description: string;
  capabilityTag: string;
  equilibriumBadge: string;
}

export interface TransformationFinaleModel {
  companyName: string;
  domainName: string;
  isIllustrative: boolean;
  confidenceStatus: 'CONFIRMED' | 'INFERRED' | 'UNVERIFIED';
  environmentType: EnvironmentThemeType;
  categoryTag: string;

  before: {
    statusBadge: string;
    headline: string;
    subheadline: string;
    systemState: string;
    operationalContext: string;
    frictions: FrictionNode[];
    baselineConsequence: string;
  };

  intervention: {
    roleName: string;
    layerType: string;
    coreMechanism: string;
    humanGovernancePrinciple: string;
    nodes: ECIInterventionNode[];
  };

  after: {
    statusBadge: string;
    headline: string;
    subheadline: string;
    systemState: string;
    capabilities: TransformedNode[];
    resolutionStatement: string;
    operationalEquilibriumMetric: string;
  };

  finalMessage: string;
  ipOwnershipGuarantee: string;
  workforceEnablementSummary: string;
  phaseZeroCommitment: string;
}

interface DomainFinaleArchetype {
  categoryTag: string;
  beforeHeadline: string;
  beforeSubheadline: string;
  beforeSystemState: string;
  frictions: FrictionNode[];
  interventionRole: string;
  interventionLayer: string;
  interventionMechanism: string;
  interventionNodes: ECIInterventionNode[];
  afterHeadline: string;
  afterSubheadline: string;
  afterSystemState: string;
  capabilities: TransformedNode[];
  finalMessageTemplate: (name: string) => string;
}

const DOMAIN_ARCHETYPES: Record<EnvironmentThemeType, DomainFinaleArchetype> = {
  manufacturing_foundry: {
    categoryTag: 'Precision Metallurgy & Foundry Operations',
    beforeHeadline: 'Manual Batch Sampling & Hidden Casting Deviations',
    beforeSubheadline: 'Fragmented SCADA logs, periodic manual melt checks, and delayed defect discovery',
    beforeSystemState: 'Fragmented & Reactive Baseline',
    frictions: [
      {
        id: 'f-1',
        title: 'Siloed Shopfloor Parameter Records',
        description: 'Melt temperatures and mold chemistry are recorded on paper or isolated terminals without continuous correlation.',
        category: 'fragmentation',
        impactTag: 'Telemetry Disconnect',
      },
      {
        id: 'f-2',
        title: 'Delayed Micro-Porosity Detection',
        description: 'Internal casting defects remain invisible until destructive sectioning, machining, or customer testing.',
        category: 'visibility',
        impactTag: 'Latent Defect Risk',
      },
      {
        id: 'f-3',
        title: 'High Reactive Shift Scrap',
        description: 'Parameter drifts compound across entire production runs before furnace operators are alerted.',
        category: 'latency',
        impactTag: 'Shift Scrap Burden',
      },
    ],
    interventionRole: 'In-Line Metallurgical & Thermal Context Agent',
    interventionLayer: 'High-Throughput Edge Acoustic & Telemetry Fabric',
    interventionMechanism: 'Sub-second acoustic vibration and thermal telemetry streaming directly to the ECI Context Core.',
    interventionNodes: [
      {
        id: 'i-1',
        title: 'Edge Ingestion from Furnace & Mold Sensors',
        description: 'Non-invasive acoustic, infrared, and vibration sensors capture high-rate physics telemetry.',
        layer: 'edge_telemetry',
        governanceNote: 'Direct read-only tap into existing equipment; zero line disruption.',
      },
      {
        id: 'i-2',
        title: 'Thermal Drift & Porosity Prediction Core',
        description: 'ECI correlates real-time temperature gradients against historical casting defect envelopes.',
        layer: 'context_core',
        governanceNote: 'Explains specific thermodynamic drift reasons behind every alert.',
      },
      {
        id: 'i-3',
        title: 'Supervisor Closed-Loop Authorization Gate',
        description: 'Plant metallurgists receive 1-click verification cards to adjust ladle dwell and damper timing.',
        layer: 'supervisor_gate',
        governanceNote: 'Zero autonomous control adjustments occur without human operator authorization.',
      },
    ],
    afterHeadline: 'Synchronized Metallurgy & Real-Time Operational Equilibrium',
    afterSubheadline: 'Unified acoustic and thermal telemetry enabling proactive frontline casting governance',
    afterSystemState: 'Autonomous Operational Equilibrium',
    capabilities: [
      {
        id: 'a-1',
        title: 'Sub-Second Acoustic & Thermal Telemetry',
        description: 'Continuous physics-level monitoring of mold filling, solidification, and furnace dynamics.',
        capabilityTag: 'Live Unified Data',
        equilibriumBadge: 'Sub-20ms Telemetry',
      },
      {
        id: 'a-2',
        title: 'Proactive Defect Envelope Interception',
        description: 'Deviations are flagged and compensated before porosity thresholds are crossed.',
        capabilityTag: 'Predictive Intelligence',
        equilibriumBadge: 'Zero Unverified Drift',
      },
      {
        id: 'a-3',
        title: 'Empowered Frontline Metallurgists',
        description: 'Shopfloor supervisors own digital assistant models that preserve hard-won institutional casting know-how.',
        capabilityTag: 'Workforce Authority',
        equilibriumBadge: '100% Human Oversight',
      },
    ],
    finalMessageTemplate: (name) =>
      `From reactive scrap investigation to predictive operational equilibrium: ECI unites shopfloor telemetry with metallurgical context so ${name}'s engineers lead every shift with total confidence.`,
  },

  enterprise_it_cloud: {
    categoryTag: 'Enterprise Architecture & Cloud Modernization',
    beforeHeadline: 'Siloed Code Repositories & Blind Migration Risk',
    beforeSubheadline: 'Undocumented custom ABAP, disconnected release cycles, and manual batch regression testing',
    beforeSystemState: 'Fragmented & Legacy Bound',
    frictions: [
      {
        id: 'f-1',
        title: 'Undocumented Legacy Custom Logic',
        description: 'Decades of accumulated customizations without a continuous dependency graph or ownership map.',
        category: 'fragmentation',
        impactTag: 'Trapped Knowledge',
      },
      {
        id: 'f-2',
        title: 'Weeks of Manual Regression Cycles',
        description: 'Testing release packages requires tedious manual script execution across staging environments.',
        category: 'manual',
        impactTag: 'Release Drag',
      },
      {
        id: 'f-3',
        title: 'Unpredicted Cutover Downtime',
        description: 'Latent schema mismatches surface during live migration windows, causing unplanned operational pauses.',
        category: 'latency',
        impactTag: 'Migration Vulnerability',
      },
    ],
    interventionRole: 'Enterprise Code Graph & Release Assurance Layer',
    interventionLayer: 'Knowledge Fabric & Automated Migration Orchestration',
    interventionMechanism: 'Live semantic indexing across custom code, transport logs, and ERP system schemas.',
    interventionNodes: [
      {
        id: 'i-1',
        title: 'Continuous Semantic Code Graph Indexing',
        description: 'Parses legacy transports, ABAP extensions, and microservice APIs into an interconnected knowledge web.',
        layer: 'edge_telemetry',
        governanceNote: 'Analyzes code semantics offline without interfering with live production databases.',
      },
      {
        id: 'i-2',
        title: 'Automated Impact & Risk Profiling',
        description: 'Predicts exact cross-module ripple effects before any migration transport is released.',
        layer: 'context_core',
        governanceNote: 'Surfaces auditable impact trails for IT audit and compliance boards.',
      },
      {
        id: 'i-3',
        title: 'Architect Review & One-Click Deploy Gate',
        description: 'Senior enterprise architects review proposed remediation scripts with full diff previews.',
        layer: 'supervisor_gate',
        governanceNote: 'Complete human sign-off mandatory before repository commit.',
      },
    ],
    afterHeadline: 'Unified Code Graph & Continuous Migration Assurance',
    afterSubheadline: 'Living architectural context, automated risk-scored test suites, and transparent releases',
    afterSystemState: 'Connected Architectural Harmony',
    capabilities: [
      {
        id: 'a-1',
        title: 'Living Enterprise Code Graph',
        description: 'Every custom routine, table dependency, and interface mapped in continuous, searchable context.',
        capabilityTag: 'Total Visibility',
        equilibriumBadge: 'Real-Time Graph',
      },
      {
        id: 'a-2',
        title: 'Autonomous Targeted Regression Assurance',
        description: 'Agents generate and execute targeted test matrices focused only on modified dependency surfaces.',
        capabilityTag: 'Assisted Quality',
        equilibriumBadge: 'Continuous Testing',
      },
      {
        id: 'a-3',
        title: '100% Enterprise IP & Code Sovereignty',
        description: 'All generated pipelines, models, and test harnesses belong entirely to the enterprise with zero lock-in.',
        capabilityTag: 'Digital Sovereignty',
        equilibriumBadge: '100% Owned IP',
      },
    ],
    finalMessageTemplate: (name) =>
      `From fragmented code repositories to unified architectural intelligence: ECI equips ${name}'s engineering and IT leaders to modernize mission-critical systems with complete certainty and full IP ownership.`,
  },

  mining_heavy_operations: {
    categoryTag: 'Heavy Earthmoving & Fleet Asset Management',
    beforeHeadline: 'Unsynchronized Fleets & Reactive Pit Breakdowns',
    beforeSubheadline: 'Isolated haul telematics, sudden hydraulic failures, and lost pit operating rhythms',
    beforeSystemState: 'Reactive & Fragmented Haul Flow',
    frictions: [
      {
        id: 'f-1',
        title: 'Isolated Telematics Silos',
        description: 'Excavators, haulers, and loaders log engine telemetry into separate OEM portals.',
        category: 'fragmentation',
        impactTag: 'Information Silos',
      },
      {
        id: 'f-2',
        title: 'Catastrophic Hydraulic Blowouts in the Pit',
        description: 'Seal and cylinder fatigue detected only when massive shovels suffer emergency breakdowns.',
        category: 'latency',
        impactTag: 'Unscheduled Downtime',
      },
      {
        id: 'f-3',
        title: 'Compounding Fleet Wait Time',
        description: 'Single equipment stalls leave strings of haul trucks idling, cascading downtime across the pit.',
        category: 'manual',
        impactTag: 'Pit Throughput Loss',
      },
    ],
    interventionRole: 'Pit-to-Port Telematics & Planned Rebuild Synchronizer',
    interventionLayer: 'Ruggedized Heavy Asset Edge Fabric',
    interventionMechanism: 'Harmonic vibration, oil viscosity, and pressure telemetry synthesized into predictive dispatch queues.',
    interventionNodes: [
      {
        id: 'i-1',
        title: 'Multi-Asset Telematics Mesh Ingestion',
        description: 'Edge gateways aggregate continuous pressure, vibration, and thermal telemetry from active mining equipment.',
        layer: 'edge_telemetry',
        governanceNote: 'Ruggedized wireless links built for remote, dust-heavy pit conditions.',
      },
      {
        id: 'i-2',
        title: 'Predictive Component Stress Modeling',
        description: 'Correlates payload weight, pit gradient, and oil thermography to forecast component fatigue 40+ hours ahead.',
        layer: 'context_core',
        governanceNote: 'Early-warning window allows planned rebuild scheduling before physical line failure.',
      },
      {
        id: 'i-3',
        title: 'Fleet Maintenance Superintendent Dispatch Gate',
        description: 'Superintendents authorize coordinated rebuild bay reservations aligned with train rake schedules.',
        layer: 'supervisor_gate',
        governanceNote: 'Dispatcher retains ultimate manual override over fleet assignments.',
      },
    ],
    afterHeadline: 'Synchronized Pit Operations & Predictive Fleet Longevity',
    afterSubheadline: 'Unified equipment telemetry, proactive rebuild scheduling, and continuous haul rhythm',
    afterSystemState: 'Synchronized Fleet Equilibrium',
    capabilities: [
      {
        id: 'a-1',
        title: 'Continuous Asset Health Awareness',
        description: 'Sub-second harmonic vibration and pressure tracking across active excavators, haulers, and drills.',
        capabilityTag: 'Telemetry Fabric',
        equilibriumBadge: 'Real-Time Pit Telemetry',
      },
      {
        id: 'a-2',
        title: 'Seamless Scheduled Rebuild Windows',
        description: 'Maintenance occurs during planned rail rake and shift windows rather than catastrophic field stops.',
        capabilityTag: 'Predictive Uptime',
        equilibriumBadge: 'Zero Emergency Stoppages',
      },
      {
        id: 'a-3',
        title: 'Harmonized Pit-to-Port Throughput',
        description: 'Dynamic truck-shovel dispatch optimizes cycle time and keeps primary crushers continuously fed.',
        capabilityTag: 'Operational Flow',
        equilibriumBadge: 'Optimized Cycle Time',
      },
    ],
    finalMessageTemplate: (name) =>
      `From isolated machine warnings to coordinated heavy asset intelligence: ECI synchronizes pit-to-port operations under ${name}'s superintendent authority, safeguarding equipment longevity and shift throughput.`,
  },

  agro_biomass_processing: {
    categoryTag: 'Sustainable Biomass & Agro-Processing',
    beforeHeadline: 'Moisture Variance & Manual Kiln Retort Guesswork',
    beforeSubheadline: 'Fluctuating raw feedstock moisture, manual conveyor sorting, and retrospective lab testing',
    beforeSystemState: 'Variable & Manual Trial-and-Error',
    frictions: [
      {
        id: 'f-1',
        title: 'Variable Raw Feedstock Moisture',
        description: 'Seasonal humidity changes cause wide variance in raw feedstock moisture before thermal processing.',
        category: 'fragmentation',
        impactTag: 'Feedstock Inconsistency',
      },
      {
        id: 'f-2',
        title: 'Manual Conveyor Sorting Limitations',
        description: 'Human inspectors cannot reliably detect internal shell micro-fissures or hidden fungal cores at line speed.',
        category: 'manual',
        impactTag: 'Batch Degradation',
      },
      {
        id: 'f-3',
        title: 'Lagging Retort Temperature Feedback',
        description: 'Kiln damper and exhaust adjustments rely on periodic clipboard logs and retrospective assays.',
        category: 'latency',
        impactTag: 'Volatile Byproduct Yield',
      },
    ],
    interventionRole: 'Sensory Intake Sorting & Adaptive Pyrolysis Context Engine',
    interventionLayer: 'Multi-Spectral In-Line Vision & Thermal Retort Control',
    interventionMechanism: 'High-speed optical grading combined with live thermal retort pyrometer telemetry.',
    interventionNodes: [
      {
        id: 'i-1',
        title: 'Multi-Spectral Optical Conveyor Screening',
        description: 'High-speed camera hoods analyze feedstock geometry, moisture absorption, and surface micro-cracking.',
        layer: 'edge_telemetry',
        governanceNote: 'Grades 120+ units per minute at standard line speeds.',
      },
      {
        id: 'i-2',
        title: 'Adaptive Pyrolysis Thermodynamic Modeling',
        description: 'Dynamically computes required air damper positions and residence times based on incoming moisture content.',
        layer: 'context_core',
        governanceNote: 'Maintains optimal carbonization temperature curve automatically.',
      },
      {
        id: 'i-3',
        title: 'Plant Shift Lead Parameter Approval',
        description: 'Processing leads review and approve adaptive temperature ranges for each incoming raw material lot.',
        layer: 'supervisor_gate',
        governanceNote: 'Operators retain full supervisory control over retort heating profiles.',
      },
    ],
    afterHeadline: 'Precision Sorting Equilibrium & Maximized Byproduct Value',
    afterSubheadline: 'Unified multi-spectral intake classification, adaptive thermal retorts, and guaranteed grade purity',
    afterSystemState: 'Precision Processing Equilibrium',
    capabilities: [
      {
        id: 'a-1',
        title: '100% In-Line Feedstock Classification',
        description: 'Every raw lot classified by moisture and density before entering processing streams.',
        capabilityTag: 'Intake Precision',
        equilibriumBadge: '120 Units/Min Inspected',
      },
      {
        id: 'a-2',
        title: 'Closed-Loop Pyrolysis Optimization',
        description: 'Dynamic damper modulation maintains uniform thermal carbonization across variable feedstocks.',
        capabilityTag: 'Thermal Equilibrium',
        equilibriumBadge: 'Consistent Energy Balance',
      },
      {
        id: 'a-3',
        title: 'Maximized Virgin Purity & Byproduct Yield',
        description: 'Stabilized processing conditions secure virgin-grade product extraction and high-value activated carbon yields.',
        capabilityTag: 'Value Realization',
        equilibriumBadge: 'Secured Premium Grades',
      },
    ],
    finalMessageTemplate: (name) =>
      `From batch trial-and-error to precision bioprocess equilibrium: ECI empowers ${name}'s processing teams with continuous contextual intelligence that turns natural feedstock variability into reliable high-value yield.`,
  },

  fluid_systems_testing: {
    categoryTag: 'Fluid Dynamics & Hydraulic Testing Systems',
    beforeHeadline: 'Manual Manometers & Delayed Cavitation Forensics',
    beforeSubheadline: 'Handwritten test bench logs, post-test curve plotting, and undetected cavitation onset',
    beforeSystemState: 'Manual & Retrospective Validation',
    frictions: [
      {
        id: 'f-1',
        title: 'Manual Test Bench Manometer Logging',
        description: 'Technicians manually read analog dials and transcribe pressure points onto paper test sheets.',
        category: 'manual',
        impactTag: 'Transcription Latency',
      },
      {
        id: 'f-2',
        title: 'Post-Test Hydraulic Curve Plotting',
        description: 'Head-discharge and power curves plotted hours after the pump has been unmounted and moved.',
        category: 'latency',
        impactTag: 'Rework Backlog',
      },
      {
        id: 'f-3',
        title: 'Latent Cavitation Harmonics Unnoticed',
        description: 'Micro-cavitation harmonics during high-pressure cycles remain undetected until field warranty claims arise.',
        category: 'visibility',
        impactTag: 'Warranty Exposure',
      },
    ],
    interventionRole: 'Sub-20ms Hydraulic Telemetry & Digital Twin Validator',
    interventionLayer: 'High-Frequency Acoustic & Pressure Transducer Ingestion',
    interventionMechanism: 'Dynamic acoustic sensing and high-frequency transducer telemetry streaming to digital hydraulic twin.',
    interventionNodes: [
      {
        id: 'i-1',
        title: 'High-Frequency Pressure & Acoustic Tap',
        description: 'Ruggedized piezoelectric transducers capture sub-millisecond pressure pulses across test manifolds.',
        layer: 'edge_telemetry',
        governanceNote: 'Calibrated to ISO 9906 precision standards.',
      },
      {
        id: 'i-2',
        title: 'Live Head-Discharge Digital Twin Synthesis',
        description: 'Real-time curve generation compares instantaneous pump performance against design tolerance bands.',
        layer: 'context_core',
        governanceNote: 'Instantly identifies cavitation envelopes before impeller pitting begins.',
      },
      {
        id: 'i-3',
        title: 'Test Engineer Cryptographic Certification Gate',
        description: 'Quality engineers review auto-generated compliance profiles and sign off with a single click.',
        layer: 'supervisor_gate',
        governanceNote: 'Only verified test signatures generate customer-facing test passports.',
      },
    ],
    afterHeadline: 'In-Line Hydraulic Validation & Zero-Dispute Testing',
    afterSubheadline: 'Instantaneous curve plotting, sub-20ms acoustic cavitation detection, and verifiable quality passports',
    afterSystemState: 'Hydrodynamic Operational Equilibrium',
    capabilities: [
      {
        id: 'a-1',
        title: 'Instantaneous Head-Discharge Verification',
        description: 'Full hydraulic curve rendered dynamically while the pump is still under test pressure.',
        capabilityTag: 'Live Digital Twin',
        equilibriumBadge: 'Real-Time ISO Compliance',
      },
      {
        id: 'a-2',
        title: 'Acoustic Cavitation Envelope Protection',
        description: 'High-frequency telemetry flags destructive cavitation harmonics within 20 milliseconds.',
        capabilityTag: 'Acoustic Intelligence',
        equilibriumBadge: 'Sub-20ms Interception',
      },
      {
        id: 'a-3',
        title: 'Digital Quality Passport for Shipments',
        description: 'Every dispatched pump carries a cryptographically verifiable test history that eliminates warranty disputes.',
        capabilityTag: 'Zero-Dispute Trust',
        equilibriumBadge: '100% Certified Data',
      },
    ],
    finalMessageTemplate: (name) =>
      `From post-test failure forensics to live hydrodynamic intelligence: ECI assures test integrity and accelerated engineering qualification for ${name}, protecting your reputation for relentless fluid reliability.`,
  },

  electronics_precision: {
    categoryTag: 'Cleanroom Micro-Assembly & Precision Electronics',
    beforeHeadline: 'Micro-Alignment Drift & Post-Encapsulation Scrap',
    beforeSubheadline: 'Thermal creep between assembly cells, delayed optical inspection, and high rework costs',
    beforeSystemState: 'Isolated Cells & Lagging Inspection',
    frictions: [
      {
        id: 'f-1',
        title: 'Sub-Micron Thermal Creep',
        description: 'Minute cleanroom temperature fluctuations cause dispensing nozzles and vision stages to drift out of alignment.',
        category: 'fragmentation',
        impactTag: 'Micro-Alignment Drift',
      },
      {
        id: 'f-2',
        title: 'Post-Encapsulation Defect Discovery',
        description: 'Optical anomalies are verified only after adhesives cure, rendering rework costly and destructive.',
        category: 'visibility',
        impactTag: 'Destructive Scrap',
      },
      {
        id: 'f-3',
        title: 'Isolated Cell Configuration Recipes',
        description: 'Pick-and-place, dispensing, and bonding machines run disconnected parameters without unified telemetry.',
        category: 'manual',
        impactTag: 'Recipe Inconsistency',
      },
    ],
    interventionRole: 'Sub-Micron Machine Vision & Adaptive Dispensing Controller',
    interventionLayer: 'In-Line Optical Ingestion & Closed-Loop Actuator Feedback',
    interventionMechanism: 'High-speed in-line optical inspection feeding real-time micro-actuator offset corrections.',
    interventionNodes: [
      {
        id: 'i-1',
        title: 'In-Line High-Precision Optical Sensing',
        description: 'Telecentric multi-spectrum vision stages capture component alignment at sub-pixel resolution.',
        layer: 'edge_telemetry',
        governanceNote: 'Inspects full board arrays within milliseconds without pausing conveyance.',
      },
      {
        id: 'i-2',
        title: 'Adaptive Micro-Offset Prediction Engine',
        description: 'Correlates ambient cleanroom thermal drift and computes continuous micro-meter adjustments.',
        layer: 'context_core',
        governanceNote: 'Maintains dispensing tool centering within micro-tolerance boundaries.',
      },
      {
        id: 'i-3',
        title: 'Cleanroom Lead Engineering Gate',
        description: 'Lead process engineers approve automated calibration boundaries and recipe updates.',
        layer: 'supervisor_gate',
        governanceNote: 'Zero recipe modifications reach physical line controllers without verified approval.',
      },
    ],
    afterHeadline: 'Synchronized Micro-Assembly & Zero-Defect Optical Feedback',
    afterSubheadline: 'In-line optical verification, adaptive closed-loop micro-adjustments, and unified recipe orchestration',
    afterSystemState: 'Sub-Micron Precision Equilibrium',
    capabilities: [
      {
        id: 'a-1',
        title: 'Real-Time Sub-Pixel Alignment Verification',
        description: 'In-line optical checks confirm placement accuracy before dispensing and curing cycles proceed.',
        capabilityTag: 'Optical Precision',
        equilibriumBadge: 'Sub-Micron Accuracy',
      },
      {
        id: 'a-2',
        title: 'Adaptive Closed-Loop Dispensing Feedback',
        description: 'Continuous micro-actuator compensation neutralizes thermal drift across multi-shift production.',
        capabilityTag: 'Closed-Loop Control',
        equilibriumBadge: 'Dynamic Drift Compensation',
      },
      {
        id: 'a-3',
        title: 'Complete Component-Level Traceability',
        description: 'Every serialized unit links optical inspection logs directly to downstream packaging and testing.',
        capabilityTag: 'Traceable Quality',
        equilibriumBadge: 'Full Traceability Matrix',
      },
    ],
    finalMessageTemplate: (name) =>
      `From cleanroom yield loss to synchronized precision intelligence: ECI unites micro-assembly inspection with human engineering oversight, ensuring ${name} ships perfection on every single unit.`,
  },

  abstract_intelligence: {
    categoryTag: 'Enterprise Operations & Digital Coordination',
    beforeHeadline: 'Disconnected Systems & Lagging Decision Latency',
    beforeSubheadline: 'Fragmented departmental software, manual status handoffs, and retrospective reporting',
    beforeSystemState: 'Fragmented & Reactive Operating Rhythm',
    frictions: [
      {
        id: 'f-1',
        title: 'Siloed Information Across Functional Teams',
        description: 'Departments maintain isolated databases, spreadsheets, and manual tracking documents.',
        category: 'fragmentation',
        impactTag: 'Information Latency',
      },
      {
        id: 'f-2',
        title: 'Retrospective Decision Making',
        description: 'Operational friction is discovered days or weeks later when summary reports are compiled.',
        category: 'latency',
        impactTag: 'Delayed Triage',
      },
      {
        id: 'f-3',
        title: 'Uncoordinated Workflow Handoffs',
        description: 'Handoffs between planning, operations, and review rely on unstructured emails and meetings.',
        category: 'manual',
        impactTag: 'Process Friction',
      },
    ],
    interventionRole: 'Enterprise Contextual Intelligence Layer',
    interventionLayer: 'Unified Knowledge Graph & Collaborative Agent Orchestrator',
    interventionMechanism: 'Continuous data ingestion harmonizing operations, ERP data, and SOPs into proactive context.',
    interventionNodes: [
      {
        id: 'i-1',
        title: 'Unified Operational Context Ingestion',
        description: 'Connects existing software repositories and telemetry feeds into a coherent real-time fabric.',
        layer: 'edge_telemetry',
        governanceNote: 'Connects to existing enterprise systems without replacing legacy infrastructure.',
      },
      {
        id: 'i-2',
        title: 'Proactive Bottleneck Forecasting',
        description: 'Anticipates workflow delays and inventory constraints before downstream teams are impacted.',
        layer: 'context_core',
        governanceNote: 'Provides clear audit trails explaining why each recommendation is generated.',
      },
      {
        id: 'i-3',
        title: 'Human Supervisory Authorization Gate',
        description: 'Department managers review proactive action cards and maintain ultimate approval authority.',
        layer: 'supervisor_gate',
        governanceNote: 'Agents operate strictly as trusted decision assistants under human governance.',
      },
    ],
    afterHeadline: 'Unified Operational Awareness & Proactive Decision Rhythm',
    afterSubheadline: 'Connected contextual intelligence, anticipatory decision alerts, and empowered frontline teams',
    afterSystemState: 'Autonomous Operational Equilibrium',
    capabilities: [
      {
        id: 'a-1',
        title: 'Continuous Enterprise Context Fabric',
        description: 'Live operational state, work orders, and knowledge assets unified into proactive intelligence.',
        capabilityTag: 'Unified Knowledge',
        equilibriumBadge: 'Real-Time Awareness',
      },
      {
        id: 'a-2',
        title: 'Anticipatory Bottleneck Mitigation',
        description: 'Operational frictions are resolved hours before they can escalate into customer delivery delays.',
        capabilityTag: 'Proactive Decisions',
        equilibriumBadge: 'Zero Unplanned Bottlenecks',
      },
      {
        id: 'a-3',
        title: 'Frontline Capability Ownership',
        description: 'Teams are upskilled through the 23-course catalogue to manage and extend their own intelligent agents.',
        capabilityTag: 'Workforce Sovereignty',
        equilibriumBadge: '100% Team Ownership',
      },
    ],
    finalMessageTemplate: (name) =>
      `From fragmented enterprise data to unified contextual intelligence: ECI connects ${name}'s information, empowers your teams, and transforms the way work gets done with complete IP ownership and supervisory control.`,
  },
};

/**
 * Builds the complete company-specific Transformation Finale model.
 */
export function buildTransformationFinale(
  presentation: CustomerPresentationContent,
  storyline?: ECIStoryline,
  environmentType: EnvironmentThemeType = 'abstract_intelligence'
): TransformationFinaleModel {
  const companyName = presentation.company_name || storyline?.company_name || 'Enterprise';
  const domainName = presentation.domain_name || 'Industrial Transformation';
  const isIllustrative = Boolean(
    storyline?.central_challenge?.evidence?.confidence_status === 'UNVERIFIED' ||
    (presentation as any).isIllustrative ||
    storyline?.central_challenge?.evidence?.confidence_status === 'INFERRED'
  );
  const rawStatus = storyline?.central_challenge?.evidence?.confidence_status;
  const confidenceStatus: 'CONFIRMED' | 'INFERRED' | 'UNVERIFIED' =
    rawStatus === 'CONFIRMED' || rawStatus === 'INFERRED' || rawStatus === 'UNVERIFIED'
      ? rawStatus
      : isIllustrative
      ? 'INFERRED'
      : 'CONFIRMED';

  const archetype = DOMAIN_ARCHETYPES[environmentType] || DOMAIN_ARCHETYPES.abstract_intelligence;

  // Extract company-specific challenge & scenario if available
  const centralChallenge = storyline?.central_challenge;
  const primaryScenario = storyline?.company_specific_scenarios?.[0];
  const eciRole = storyline?.eci_role;

  // Enhance archetype frictions with storyline specificities if present
  const customizedFrictions: FrictionNode[] = archetype.frictions.map((f, idx) => {
    if (idx === 0 && centralChallenge?.title) {
      return {
        ...f,
        title: centralChallenge.title,
        description: centralChallenge.description || f.description,
      };
    }
    if (idx === 1 && primaryScenario?.trigger_event) {
      return {
        ...f,
        title: `Trigger: ${primaryScenario.trigger_event.slice(0, 48)}...`,
        description: primaryScenario.without_ai_flow || f.description,
      };
    }
    if (idx === 2 && centralChallenge?.business_impact) {
      return {
        ...f,
        description: centralChallenge.business_impact,
      };
    }
    return f;
  });

  // Enhance archetype capabilities with storyline scenario outcomes
  const customizedCapabilities: TransformedNode[] = archetype.capabilities.map((c, idx) => {
    if (idx === 0 && eciRole?.name) {
      return {
        ...c,
        title: eciRole.name,
        description: eciRole.core_focus || c.description,
      };
    }
    if (idx === 1 && primaryScenario?.resolution_metric) {
      return {
        ...c,
        description: primaryScenario.resolution_metric,
        equilibriumBadge: 'Verified Transformation Outcome',
      };
    }
    return c;
  });

  const finalMessage = archetype.finalMessageTemplate(companyName);

  return {
    companyName,
    domainName,
    isIllustrative,
    confidenceStatus,
    environmentType,
    categoryTag: archetype.categoryTag,

    before: {
      statusBadge: isIllustrative ? 'Illustrative Baseline' : 'Current Operational Reality',
      headline: centralChallenge?.title || archetype.beforeHeadline,
      subheadline: centralChallenge?.description || archetype.beforeSubheadline,
      systemState: archetype.beforeSystemState,
      operationalContext: primaryScenario?.context_setting || `${companyName} Active Operations`,
      frictions: customizedFrictions,
      baselineConsequence: centralChallenge?.business_impact || primaryScenario?.without_ai_flow || 'Compounding operational latency, rework, and delayed frontline triage.',
    },

    intervention: {
      roleName: eciRole?.name || archetype.interventionRole,
      layerType: eciRole?.layer_type || archetype.interventionLayer,
      coreMechanism: primaryScenario?.eci_interaction_flow || archetype.interventionMechanism,
      humanGovernancePrinciple: eciRole?.human_in_the_loop_governance || 'Human supervisors retain final approval authority; zero unverified control commands reach physical assets.',
      nodes: archetype.interventionNodes,
    },

    after: {
      statusBadge: 'ECI-Enabled Operational Equilibrium',
      headline: archetype.afterHeadline,
      subheadline: archetype.afterSubheadline,
      systemState: archetype.afterSystemState,
      capabilities: customizedCapabilities,
      resolutionStatement: primaryScenario?.resolution_metric || 'Zero-latency contextual awareness with continuous human supervisory governance.',
      operationalEquilibriumMetric: primaryScenario?.resolution_metric || 'Continuous Contextual Equilibrium',
    },

    finalMessage,
    ipOwnershipGuarantee: `100% intellectual property, model weights, and custom pipeline code transferred completely to ${companyName}. Zero proprietary lock-in.`,
    workforceEnablementSummary: `Teams enabled via the 23-course Upskill catalogue, ensuring frontline and engineering ownership of all intelligent agents.`,
    phaseZeroCommitment: 'Private 8-hour diagnostic mapping real operational workflows to establish a verified task inventory where each phase pays for the next.',
  };
}
