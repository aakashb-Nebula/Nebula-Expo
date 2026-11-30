/**
 * Adaptive Visual Theme & Industry Environmental System for NEBULA ECI Showreel.
 * 
 * Dynamically tailors visual composition, color palettes, atmospheric grids,
 * operational workstation topologies, and phase visuals to the company's
 * verified industry, operations, products, and business context.
 * 
 * Strictly preserves the ECI framework and Phase 0-6 sequence while eliminating
 * generic or hardcoded visual representations.
 */

import { ECIStoryline } from '../../../types/visitor';

export type IndustryArchetype =
  | 'manufacturing'
  | 'it_software'
  | 'logistics'
  | 'healthcare'
  | 'agri'
  | 'retail_hospitality'
  | 'finance'
  | 'universal';

export interface OperationalCell {
  stage: string;
  name: string;
  metric: string;
  status: string;
}

export interface AdaptiveTheme {
  archetype: IndustryArchetype;
  industryLabel: string;
  subLabel: string;
  palette: {
    primary: string; // e.g. text & main accents
    secondary: string;
    accent: string;
    border: string;
    borderHover: string;
    bgSubtle: string;
    badgeBg: string;
    badgeText: string;
    glow: string;
    heroGradient: string;
  };
  atmosphere: {
    backgroundGrid: string;
    vignetteGlow: string;
    scanlineColor: string;
    iconSet: 'industrial' | 'digital' | 'logistics' | 'clinical' | 'canopy';
  };
  operationalCells: OperationalCell[];
  painPoint: {
    title: string;
    operationalDomain: string;
    frictionPoints: string[];
    riskColor: string;
  };
  phaseContext: {
    phase0Focus: string;
    phase1Sources: string[];
    phase2KnowledgeEntities: string[];
    phase3AssistantRole: string;
    phase4GovernedTask: string;
    phase5CockpitTitle: string;
    phase6TwinScenario: string;
  };
  transformationImpact: {
    headline: string;
    metric1: { label: string; value: string };
    metric2: { label: string; value: string };
    metric3: { label: string; value: string };
  };
}

export function getAdaptiveTheme(
  companyName: string,
  domainId?: string | { id?: string; name?: string } | any,
  storyline?: ECIStoryline,
  isVerified: boolean = false
): AdaptiveTheme {
  const nameLower = (typeof companyName === 'string' ? companyName : String(companyName || '')).toLowerCase();

  let resolvedDomain = '';
  if (typeof domainId === 'string') {
    resolvedDomain = domainId;
  } else if (domainId && typeof domainId === 'object') {
    resolvedDomain = (domainId as any).id || (domainId as any).name || '';
  } else if (storyline?.company_context?.domain_name) {
    resolvedDomain = typeof storyline.company_context.domain_name === 'string'
      ? storyline.company_context.domain_name
      : (storyline.company_context.domain_name as any)?.name || (storyline.company_context.domain_name as any)?.id || '';
  }

  const domLower = String(resolvedDomain || '').toLowerCase();
  const envLower = String(storyline?.industry_environment || '').toLowerCase();

  // 1. Determine Archetype
  let archetype: IndustryArchetype = 'universal';

  if (
    domLower.includes('it-saas') ||
    domLower.includes('software') ||
    nameLower.includes('tech') ||
    nameLower.includes('cloud') ||
    nameLower.includes('info') ||
    nameLower.includes('sys') ||
    envLower.includes('sap') ||
    envLower.includes('software')
  ) {
    archetype = 'it_software';
  } else if (
    domLower.includes('logistics') ||
    domLower.includes('supply') ||
    domLower.includes('fleet') ||
    nameLower.includes('logistics') ||
    nameLower.includes('freight') ||
    nameLower.includes('transport')
  ) {
    archetype = 'logistics';
  } else if (
    domLower.includes('healthcare') ||
    domLower.includes('medtech') ||
    nameLower.includes('health') ||
    nameLower.includes('hospital') ||
    nameLower.includes('medical')
  ) {
    archetype = 'healthcare';
  } else if (
    domLower.includes('agri') ||
    nameLower.includes('apex') ||
    nameLower.includes('coco') ||
    nameLower.includes('bio') ||
    envLower.includes('biomass') ||
    envLower.includes('crop')
  ) {
    archetype = 'agri';
  } else if (
    domLower.includes('hospitality') ||
    domLower.includes('retail') ||
    nameLower.includes('retail') ||
    nameLower.includes('hotel') ||
    nameLower.includes('store')
  ) {
    archetype = 'retail_hospitality';
  } else if (
    domLower.includes('manufacturing') ||
    domLower.includes('epc') ||
    nameLower.includes('aqua') ||
    nameLower.includes('cri') ||
    nameLower.includes('craftsman') ||
    nameLower.includes('thriveni') ||
    nameLower.includes('machin') ||
    nameLower.includes('pump') ||
    nameLower.includes('forge')
  ) {
    archetype = 'manufacturing';
  }

  // 2. Build Company-Specific Operational Workstations
  const rawOps = storyline?.company_context?.verified_operations || [];
  const rawProds = storyline?.company_context?.verified_products || [];

  let operationalCells: OperationalCell[] = [];

  if (Array.isArray(rawOps) && rawOps.length >= 2) {
    operationalCells = rawOps.slice(0, 4).map((op: any, idx: number) => {
      const opName = typeof op === 'string' ? op : (op?.operation_name || op?.name || String(op || ''));
      return {
        stage: `STAGE 0${idx + 1}`,
        name: opName,
        metric: 'Continuous Verified Flow',
        status: 'Synchronized',
      };
    });
  } else if (Array.isArray(rawProds) && rawProds.length >= 2) {
    operationalCells = rawProds.slice(0, 4).map((prod: any, idx: number) => {
      const prodName = typeof prod === 'string' ? prod : (prod?.name || prod?.product_name || String(prod || ''));
      return {
        stage: `PRODUCT LINE 0${idx + 1}`,
        name: prodName,
        metric: 'Active Production Stream',
        status: 'Operational',
      };
    });
  }

  // Fallback operational cells tailored to archetype
  if (operationalCells.length < 4) {
    switch (archetype) {
      case 'it_software':
        operationalCells = [
          { stage: 'STAGE 01', name: 'Enterprise Cloud Ingestion', metric: 'Real-Time Telemetry', status: 'Optimal' },
          { stage: 'STAGE 02', name: 'Microservices & API Bus', metric: '99.98% SLA Availability', status: 'Continuous' },
          { stage: 'STAGE 03', name: 'Automated CI/CD Validation', metric: 'Zero-Downtime Pipeline', status: 'Synchronized' },
          { stage: 'STAGE 04', name: 'DPDP Security & Audit Enclave', metric: '256-Bit Cryptographic Logs', status: 'Active' },
        ];
        break;
      case 'logistics':
        operationalCells = [
          { stage: 'STAGE 01', name: 'Multi-Modal Route Dispatch', metric: 'Dynamic Telematics', status: 'Optimal' },
          { stage: 'STAGE 02', name: 'Automated Hub Cross-Docking', metric: '98.5% Sort Accuracy', status: 'Continuous' },
          { stage: 'STAGE 03', name: 'Cold-Chain & Sensor Monitoring', metric: '±0.5°C Ambient Monitored', status: 'Synchronized' },
          { stage: 'STAGE 04', name: 'Last-Mile SLA Reconciliation', metric: 'Real-Time Geofence', status: 'Active' },
        ];
        break;
      case 'healthcare':
        operationalCells = [
          { stage: 'STAGE 01', name: 'Clinical EHR Integration', metric: 'FHIR / HL7 Governed', status: 'Optimal' },
          { stage: 'STAGE 02', name: 'Diagnostic Imaging Routing', metric: 'Sub-Second DICOM Relay', status: 'Continuous' },
          { stage: 'STAGE 03', name: 'Care Protocol Coordination', metric: '100% Policy Compliant', status: 'Synchronized' },
          { stage: 'STAGE 04', name: 'Patient Data Privacy Vault', metric: 'HIPAA & DPDP Enforced', status: 'Active' },
        ];
        break;
      case 'agri':
        operationalCells = [
          { stage: 'STAGE 01', name: 'Canopy & Soil Micro-Telemetry', metric: 'Multi-Zone Sensor Mesh', status: 'Optimal' },
          { stage: 'STAGE 02', name: 'Automated Grading & Sortation', metric: 'Spectral Vision Analysis', status: 'Continuous' },
          { stage: 'STAGE 03', name: 'Batch Cold-Chain Storage', metric: 'Controlled Humidity Regulated', status: 'Synchronized' },
          { stage: 'STAGE 04', name: 'Traceable Farm-to-Gate Dispatch', metric: 'End-to-End Batch Trace', status: 'Active' },
        ];
        break;
      case 'retail_hospitality':
        operationalCells = [
          { stage: 'STAGE 01', name: 'Omnichannel Order Ingestion', metric: 'Sub-Second Sync', status: 'Optimal' },
          { stage: 'STAGE 02', name: 'Real-Time Inventory Balancing', metric: 'Dynamic Stock Allocation', status: 'Continuous' },
          { stage: 'STAGE 03', name: 'Point-of-Sale Event Stream', metric: '99.99% Uptime', status: 'Synchronized' },
          { stage: 'STAGE 04', name: 'Fulfillment & Return Triage', metric: 'Automated Routing', status: 'Active' },
        ];
        break;
      case 'manufacturing':
      default:
        operationalCells = [
          { stage: 'STAGE 01', name: 'Precision Engineering & Tooling', metric: '±0.02mm Tolerances', status: 'Optimal' },
          { stage: 'STAGE 02', name: 'Automated Assembly Workcells', metric: 'Continuous Cycle Execution', status: 'Continuous' },
          { stage: 'STAGE 03', name: 'Automated Quality Inspection', metric: '100% Parameter Verified', status: 'Synchronized' },
          { stage: 'STAGE 04', name: 'Packaging & Warehouse Logistics', metric: 'Dynamic ERP Dispatch', status: 'Active' },
        ];
        break;
    }
  }

  // 3. Define Palettes & Atmosphere by Archetype
  switch (archetype) {
    case 'it_software':
      return {
        archetype,
        industryLabel: 'ENTERPRISE SOFTWARE & CLOUD ARCHITECTURE',
        subLabel: `${companyName} · Distributed Digital Infrastructure`,
        palette: {
          primary: '#818cf8', // Indigo
          secondary: '#38bdf8', // Light sky
          accent: '#c084fc', // Purple
          border: 'border-indigo-500/30',
          borderHover: 'hover:border-indigo-400/60',
          bgSubtle: 'bg-indigo-950/40',
          badgeBg: 'bg-indigo-950/70',
          badgeText: 'text-indigo-300',
          glow: 'rgba(99, 102, 241, 0.25)',
          heroGradient: 'from-indigo-400 via-sky-300 to-cyan-300',
        },
        atmosphere: {
          backgroundGrid:
            'radial-gradient(circle at 50% 50%, rgba(99,102,241,0.18) 0%, transparent 70%), linear-gradient(to right, rgba(20,25,55,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(20,25,55,0.6) 1px, transparent 1px)',
          vignetteGlow: 'radial-gradient(ellipse at center, rgba(30,27,75,0.4) 0%, rgba(2,6,15,0.95) 100%)',
          scanlineColor: 'rgba(129, 140, 248, 0.08)',
          iconSet: 'digital',
        },
        operationalCells,
        painPoint: {
          title: storyline?.central_challenge?.title || 'Complex Multi-System Cross-Platform Data Latency',
          operationalDomain: storyline?.central_challenge?.operational_domain || 'Enterprise Cloud Systems',
          frictionPoints: storyline?.central_challenge?.friction_points || [
            'Asynchronous API bottlenecks across multi-vendor software stacks',
            'Manual triage queues between operational teams during system upgrades',
            'Fragmented enterprise operational visibility across hybrid deployments',
          ],
          riskColor: '#f43f5e',
        },
        phaseContext: {
          phase0Focus: `8-Hour Workflow Mapping across ${companyName}'s engineering and customer delivery teams`,
          phase1Sources: ['Cloud Repositories', 'API Gateways', 'Jira / ServiceNow', 'Enterprise ERP / CRM', 'Identity Logs'],
          phase2KnowledgeEntities: ['System Architecture Blueprints', 'Operational Runbooks', 'Technical SOPs', 'Deployment Protocols'],
          phase3AssistantRole: 'Enterprise Architecture & Operations Copilot',
          phase4GovernedTask: 'Automated Multi-System Regression & Release Gates with Human Sign-off',
          phase5CockpitTitle: 'Unified Cloud Operations & Throughput View',
          phase6TwinScenario: 'Virtual System Load & Architecture Simulation',
        },
        transformationImpact: {
          headline: `Continuous Synchronized Flow Across ${companyName}'s Digital World`,
          metric1: { label: 'Triage Latency', value: '-84% Cycle Time' },
          metric2: { label: 'Architecture Visibility', value: '100% Single Source' },
          metric3: { label: 'Governed Workflow Sign-off', value: 'Zero Risk Assurance' },
        },
      };

    case 'logistics':
      return {
        archetype,
        industryLabel: 'MULTI-MODAL LOGISTICS & SUPPLY CHAIN INFRASTRUCTURE',
        subLabel: `${companyName} · Fleet & Distribution Ecosystem`,
        palette: {
          primary: '#34d399', // Emerald
          secondary: '#38bdf8', // Sky
          accent: '#fb923c', // Amber orange
          border: 'border-emerald-500/30',
          borderHover: 'hover:border-emerald-400/60',
          bgSubtle: 'bg-emerald-950/40',
          badgeBg: 'bg-emerald-950/70',
          badgeText: 'text-emerald-300',
          glow: 'rgba(16, 185, 129, 0.25)',
          heroGradient: 'from-emerald-400 via-teal-300 to-cyan-300',
        },
        atmosphere: {
          backgroundGrid:
            'radial-gradient(circle at 50% 50%, rgba(16,185,129,0.18) 0%, transparent 70%), linear-gradient(to right, rgba(10,35,25,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(10,35,25,0.6) 1px, transparent 1px)',
          vignetteGlow: 'radial-gradient(ellipse at center, rgba(6,44,30,0.4) 0%, rgba(2,10,6,0.95) 100%)',
          scanlineColor: 'rgba(52, 211, 153, 0.08)',
          iconSet: 'logistics',
        },
        operationalCells,
        painPoint: {
          title: storyline?.central_challenge?.title || 'Route Telematics & Multi-Hub Transfer Latency',
          operationalDomain: storyline?.central_challenge?.operational_domain || 'Supply Chain Operations',
          frictionPoints: storyline?.central_challenge?.friction_points || [
            'Disconnected manifest handoffs between regional sorting hubs',
            'Manual variance reconciliation across freight carriers and dock managers',
            'Unanticipated transit exceptions delaying downstream delivery commitments',
          ],
          riskColor: '#f59e0b',
        },
        phaseContext: {
          phase0Focus: `Friction Mapping across dispatchers, fleet coordinators, and warehouse leads at ${companyName}`,
          phase1Sources: ['Fleet GPS Telematics', 'WMS Inventory Logs', 'Carrier Portals', 'Manifest Databases', 'Dock Schedules'],
          phase2KnowledgeEntities: ['Route Optimization Guidelines', 'Hazmat / Cold-Chain SOPs', 'Carrier Agreements', 'Hub Topology Maps'],
          phase3AssistantRole: 'Fleet Dispatch & Exception Resolution Assistant',
          phase4GovernedTask: 'Automated Cross-Dock Re-routing with Dispatcher Gate Approval',
          phase5CockpitTitle: 'Global Fleet Telemetry & Multi-Hub Cockpit',
          phase6TwinScenario: 'Weather & Congestion Route Modeling Simulation',
        },
        transformationImpact: {
          headline: `Synchronized Route Throughput Across ${companyName}'s Supply Network`,
          metric1: { label: 'Cross-Dock Dwell', value: '-62% Wait Time' },
          metric2: { label: 'Fleet Asset Visibility', value: '100% Real-Time' },
          metric3: { label: 'Dispatch Accuracy', value: 'Zero Unverified Reroutes' },
        },
      };

    case 'healthcare':
      return {
        archetype,
        industryLabel: 'HEALTHCARE, CLINICAL & GOVERNED MEDTECH',
        subLabel: `${companyName} · Clinical Care & Operational Workflows`,
        palette: {
          primary: '#38bdf8', // Sky Blue
          secondary: '#2dd4bf', // Teal
          accent: '#f43f5e', // Rose
          border: 'border-sky-500/30',
          borderHover: 'hover:border-sky-400/60',
          bgSubtle: 'bg-sky-950/40',
          badgeBg: 'bg-sky-950/70',
          badgeText: 'text-sky-300',
          glow: 'rgba(14, 165, 233, 0.25)',
          heroGradient: 'from-sky-400 via-teal-300 to-cyan-200',
        },
        atmosphere: {
          backgroundGrid:
            'radial-gradient(circle at 50% 50%, rgba(14,165,233,0.18) 0%, transparent 70%), linear-gradient(to right, rgba(12,30,45,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(12,30,45,0.6) 1px, transparent 1px)',
          vignetteGlow: 'radial-gradient(ellipse at center, rgba(8,35,55,0.4) 0%, rgba(2,6,12,0.95) 100%)',
          scanlineColor: 'rgba(56, 189, 248, 0.08)',
          iconSet: 'clinical',
        },
        operationalCells,
        painPoint: {
          title: storyline?.central_challenge?.title || 'Clinical Care Coordination & Protocol Friction',
          operationalDomain: storyline?.central_challenge?.operational_domain || 'Clinical Operations',
          frictionPoints: storyline?.central_challenge?.friction_points || [
            'Siloed medical records between departmental diagnostic units',
            'Administrative triage burdens pulling clinicians away from direct patient focus',
            'Complex regulatory compliance documentation across DPDP and clinical standards',
          ],
          riskColor: '#f43f5e',
        },
        phaseContext: {
          phase0Focus: `Clinical Task Diagnostic at ${companyName} to eliminate documentation friction without patient disruption`,
          phase1Sources: ['EHR / EMR Records', 'Diagnostic Lab Telemetry', 'Pharmacy Information Systems', 'Scheduling Logs', 'Compliance Vaults'],
          phase2KnowledgeEntities: ['Clinical Practice Guidelines', 'Diagnostic Manuals', 'Institutional SOPs', 'DPDP Data Governance Rules'],
          phase3AssistantRole: 'Clinical Staff Support & Protocol Assistant',
          phase4GovernedTask: 'Governed Diagnostic Routing with Attending Physician Authorization',
          phase5CockpitTitle: 'Departmental Patient Flow & Capacity Cockpit',
          phase6TwinScenario: 'Emergency Surge & Bed Capacity Twin Modeling',
        },
        transformationImpact: {
          headline: `Empowered Clinical Workflows Across ${companyName}`,
          metric1: { label: 'Admin Documentation', value: '-70% Triage Burden' },
          metric2: { label: 'Protocol Adherence', value: '100% Policy-Grounded' },
          metric3: { label: 'Physician Authorization', value: 'Strict Human-in-the-Loop' },
        },
      };

    case 'agri':
      return {
        archetype,
        industryLabel: 'AGRICULTURE, BIOMASS & SUSTAINABLE AGRI-TECH',
        subLabel: `${companyName} · Agro-Processing & Supply Chain`,
        palette: {
          primary: '#4ade80', // Green
          secondary: '#facc15', // Gold
          accent: '#38bdf8', // Sky
          border: 'border-emerald-500/30',
          borderHover: 'hover:border-emerald-400/60',
          bgSubtle: 'bg-emerald-950/40',
          badgeBg: 'bg-emerald-950/70',
          badgeText: 'text-emerald-300',
          glow: 'rgba(74, 222, 128, 0.25)',
          heroGradient: 'from-green-400 via-emerald-300 to-amber-300',
        },
        atmosphere: {
          backgroundGrid:
            'radial-gradient(circle at 50% 50%, rgba(74,222,128,0.18) 0%, transparent 70%), linear-gradient(to right, rgba(15,35,20,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,35,20,0.6) 1px, transparent 1px)',
          vignetteGlow: 'radial-gradient(ellipse at center, rgba(10,40,20,0.4) 0%, rgba(2,8,4,0.95) 100%)',
          scanlineColor: 'rgba(74, 222, 128, 0.08)',
          iconSet: 'canopy',
        },
        operationalCells,
        painPoint: {
          title: storyline?.central_challenge?.title || 'Seasonal Harvest Quality Grading & Moisture Variance',
          operationalDomain: storyline?.central_challenge?.operational_domain || 'Processing & Cold Storage',
          frictionPoints: storyline?.central_challenge?.friction_points || [
            'Manual batch testing creating procurement queues at collection gates',
            'Moisture and humidity fluctuations risking post-harvest degradation',
            'Fragmented visibility between field collection and industrial processing lines',
          ],
          riskColor: '#f59e0b',
        },
        phaseContext: {
          phase0Focus: `Processing Floor Diagnostic at ${companyName} mapping procurement, grading, and storage`,
          phase1Sources: ['Procurement Inward Logs', 'Moisture & Sensor Telemetry', 'Batch Quality Records', 'Cold Room Metrics', 'ERP Shipments'],
          phase2KnowledgeEntities: ['Crop Grading Standards', 'Storage Temperature Manuals', 'Organic Certification SOPs', 'Processing Guidelines'],
          phase3AssistantRole: 'Agronomy & Quality Inspection Assistant',
          phase4GovernedTask: 'Automated Batch Quality Grading with Lab Supervisor Sign-off',
          phase5CockpitTitle: 'Plant Processing & Storage Telemetry Cockpit',
          phase6TwinScenario: 'Yield & Ambient Temperature Variation Simulation',
        },
        transformationImpact: {
          headline: `Continuous Quality & Yield Integrity Across ${companyName}`,
          metric1: { label: 'Procurement Gate Delay', value: '-55% Turnaround' },
          metric2: { label: 'Quality Verification', value: '100% Sensor Grounded' },
          metric3: { label: 'Storage Spoilage Risk', value: 'Minimized via Twin Alerts' },
        },
      };

    case 'manufacturing':
    default:
      return {
        archetype,
        industryLabel: 'PRECISION MANUFACTURING & INDUSTRIAL SYSTEMS',
        subLabel: `${companyName} · Production Operations at Scale`,
        palette: {
          primary: '#22d3ee', // Cyan
          secondary: '#38bdf8', // Light sky
          accent: '#fbbf24', // Amber
          border: 'border-cyan-500/30',
          borderHover: 'hover:border-cyan-400/60',
          bgSubtle: 'bg-cyan-950/40',
          badgeBg: 'bg-cyan-950/70',
          badgeText: 'text-cyan-300',
          glow: 'rgba(6, 182, 212, 0.25)',
          heroGradient: 'from-cyan-400 via-teal-300 to-amber-300',
        },
        atmosphere: {
          backgroundGrid:
            'radial-gradient(circle at 50% 50%, rgba(6,182,212,0.18) 0%, transparent 65%), linear-gradient(to right, rgba(14,30,45,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(14,30,45,0.6) 1px, transparent 1px)',
          vignetteGlow: 'radial-gradient(ellipse at center, rgba(10,35,50,0.4) 0%, rgba(3,6,9,0.95) 100%)',
          scanlineColor: 'rgba(34, 211, 238, 0.08)',
          iconSet: 'industrial',
        },
        operationalCells,
        painPoint: {
          title: storyline?.central_challenge?.title || 'Workcell Inspection Bottlenecks & Surface Quality Control',
          operationalDomain: storyline?.central_challenge?.operational_domain || 'Shop Floor Production',
          frictionPoints: storyline?.central_challenge?.friction_points || [
            'Manual inspection queues creating staging delays between machining and assembly',
            'Isolated machine telemetry leading to lagging root-cause identification',
            'Unplanned tooling wear introducing operational variances downstream',
          ],
          riskColor: '#f59e0b',
        },
        phaseContext: {
          phase0Focus: `Shopfloor Immersion at ${companyName} to observe workstations, CNC queues, and inspection gates`,
          phase1Sources: ['PLC & SCADA Machine Feeds', 'Shop Floor Work Orders', 'Inspection Telemetry', 'MES Dispatch Logs', 'Enterprise ERP'],
          phase2KnowledgeEntities: ['Machine Maintenance Manuals', 'Engineering Blueprints', 'Calibration Protocols', 'Tooling Specs'],
          phase3AssistantRole: 'Shopfloor Operator & Quality Inspection Copilot',
          phase4GovernedTask: 'Automated Machine Parameter Recalibration with Shift Supervisor Authorization',
          phase5CockpitTitle: 'Plant-Wide Production & Line Visibility Cockpit',
          phase6TwinScenario: 'Production Line Parameter & Cycle Time Digital Twin',
        },
        transformationImpact: {
          headline: `Continuous Flow & Zero Staging Friction Across ${companyName}`,
          metric1: { label: 'Triage & Staging Delay', value: '-78% Cycle Time' },
          metric2: { label: 'Operational Telemetry', value: '100% Unified Trust' },
          metric3: { label: 'Supervisory Authorization', value: 'Strict Human Gates' },
        },
      };
  }
}
