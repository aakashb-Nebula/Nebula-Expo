/**
 * Intelligent Engagement & Conversion Utility (Step 8)
 *
 * Authoritative Source of Truth:
 * Grounded directly in `backend/storage/source_documents/nebula.html` and
 * `backend/storage/processed/nebula_knowledge_catalogue.json`.
 *
 * Guarantees:
 * 1. Exactly the 9 authoritative Nebula Core Services with authentic descriptions.
 * 2. Exactly the authoritative 4-step delivery model.
 * 3. Exactly the authoritative 23-course Upskill catalogue across verified categories.
 * 4. Company-specific service recommendations explaining why each service is relevant,
 *    what capability it introduces, and its role in the transformation journey.
 * 5. Strict evidence integrity: no fabricated ROI figures, no fake pricing or timelines,
 *    clear illustrative disclosure for unverified enterprises, and 100% IP ownership guarantees.
 */

import type { CustomerPresentationContent, ECIStoryline } from '../types/visitor';

export interface AuthoritativeNebulaService {
  id: string;
  name: string;
  category: 'Enterprise AI' | 'Education & Capability' | 'Consulting & Strategy' | 'Engineering' | 'Automation';
  description: string;
  coreCapabilities: string[];
  transformationPhaseFit: string;
}

export interface AuthoritativeDeliveryStep {
  stepNumber: number;
  title: string;
  description: string;
}

export interface AuthoritativeUpskillCourse {
  id: string;
  category: 'ai-foundations' | 'ai-building' | 'automation' | 'applied-ai' | 'robotics' | 'education' | 'safety';
  categoryLabel: string;
  title: string;
  shortOverview: string;
  moduleCount: number;
  sampleModules: string[];
  targetedRoles: string[];
  capstoneOutcome: string;
}

export interface CompanyServiceRecommendation {
  service: AuthoritativeNebulaService;
  relevanceReason: string;
  capabilityIntroduced: string;
  transformationRole: string;
  isPrimaryAnchor: boolean;
}

export interface CompanyUpskillRecommendation {
  course: AuthoritativeUpskillCourse;
  roleAudience: string;
  whyRelevant: string;
  workforceEnablementRole: string;
}

export interface IntelligentEngagementModel {
  companyName: string;
  domainName: string;
  isIllustrative: boolean;
  confidenceStatus: 'CONFIRMED' | 'INFERRED' | 'UNVERIFIED';

  // Section 1: Natural transition
  transitionHeadline: string;
  transitionMessage: string;
  centralChallengeAnchor: string;

  // Section 2: Company-specific service recommendations (Top 3-4)
  recommendedServices: CompanyServiceRecommendation[];

  // Section 3: All 9 Core Services
  allServices: AuthoritativeNebulaService[];

  // Section 4: Relevant Upskill pathways
  recommendedUpskillCourses: CompanyUpskillRecommendation[];
  allUpskillCatalogue: AuthoritativeUpskillCourse[];

  // Section 5: Four-step delivery & sovereign guarantees
  deliverySteps: AuthoritativeDeliveryStep[];
  ipOwnershipGuarantee: string;
  phaseZeroImmersionSummary: string;
}

// ============================================================================
// 1. AUTHORITATIVE 9 NEBULA CORE SERVICES (nebula.html Source of Truth)
// ============================================================================
export const NEBULA_AUTHORITATIVE_SERVICES: AuthoritativeNebulaService[] = [
  {
    id: 'svc-trans',
    name: 'Enterprise Transformation',
    category: 'Enterprise AI',
    description: 'End-to-end staged transformation taking organizations from measured ROI baselines to agentic ops and digital twins.',
    coreCapabilities: ['Machine Learning & Data Intelligence', 'Multi-Agent Orchestration', 'Physical AI & Digital Twins'],
    transformationPhaseFit: 'Phases 0 to 6 · Holistic Staged Program',
  },
  {
    id: 'svc-upskill',
    name: 'Upskill & Future-Ready Learning',
    category: 'Education & Capability',
    description: 'Role-specific, multi-language micro-learning across 7 categories and 23 comprehensive courses proved by shipped capstone work.',
    coreCapabilities: ['Workflow Automation', 'Robotics', 'Responsible AI Governance', 'Hands-on Prototyping'],
    transformationPhaseFit: 'Continuous Workforce Enablement Across All Phases',
  },
  {
    id: 'svc-phase0',
    name: 'Phase Zero Immersion & AI Goal Mapping',
    category: 'Consulting & Strategy',
    description: 'An eight-hour immersive diagnostic that trains leadership and teams, maps workflows by role, and establishes a quantified ROI baseline.',
    coreCapabilities: ['Task Inventory Scoring', 'Baseline ROI Modeling', 'Executive Literacy', 'Phase 1 Funding Plan'],
    transformationPhaseFit: 'Phase 0 · Strategic Diagnostic Gate',
  },
  {
    id: 'svc-found',
    name: 'Digital Foundation & System Integration',
    category: 'Engineering',
    description: 'Connects fragmented operational records into one trusted data layer with enterprise guardrails from day one.',
    coreCapabilities: ['Workflow Automation (n8n & Zapier)', 'Data Privacy & Compliance (DPDP)', 'Telemetry Normalization'],
    transformationPhaseFit: 'Phase 1 · Foundation Layer',
  },
  {
    id: 'svc-know',
    name: 'Knowledge Layer & Searchable Memory',
    category: 'Enterprise AI',
    description: 'Indexes enterprise knowledge trapped in documents, emails, and staff know-how into a searchable memory layer for AI assistants.',
    coreCapabilities: ['Natural Language Processing', 'Semantic Knowledge Graph', 'Prompt Optimization'],
    transformationPhaseFit: 'Phase 2 · Knowledge Fabric',
  },
  {
    id: 'svc-assist',
    name: 'Internal Assistants Deployment',
    category: 'Enterprise AI',
    description: 'Deploys secure, role-based conversational assistants that draft, search, and calculate while staff retain final approval.',
    coreCapabilities: ['Natural Language Processing', 'Machine Learning', 'Role-Based Access Control'],
    transformationPhaseFit: 'Phase 3 · Assistive Copilots',
  },
  {
    id: 'svc-agent',
    name: 'Agentic Workflows & Multi-Step Orchestration',
    category: 'Automation',
    description: 'Deploys autonomous agents that execute multi-step work across ERP, CRM, and communication platforms with human sign-offs.',
    coreCapabilities: ['Multi-Agent Orchestration', 'Workflow Automation', 'Human-in-the-Loop Validation'],
    transformationPhaseFit: 'Phase 4 · Agentic Orchestration',
  },
  {
    id: 'svc-ops',
    name: 'Coordinated Operations & Operations View',
    category: 'Enterprise AI',
    description: 'Orchestrates multi-agent collaboration across manufacturing, supply chain, and sales with unified operational visibility.',
    coreCapabilities: ['Multi-Agent Orchestration', 'Physical AI & Telemetry', 'Cross-Department Visibility'],
    transformationPhaseFit: 'Phase 5 · Integrated Operations',
  },
  {
    id: 'svc-twins',
    name: 'Digital Twins & Simulation Engineering',
    category: 'Engineering',
    description: 'Builds simulation models of plant processes and workflows to test operational changes before committing capital.',
    coreCapabilities: ['Physical AI & Digital Twins', 'Industrial Robotics (ROS 2)', 'Virtual Parameter Stress-Testing'],
    transformationPhaseFit: 'Phase 6 · Digital Twin Simulation',
  },
];

// ============================================================================
// 2. AUTHORITATIVE 4-STEP DELIVERY MODEL (nebula.html Source of Truth)
// ============================================================================
export const NEBULA_DELIVERY_STEPS: AuthoritativeDeliveryStep[] = [
  {
    stepNumber: 1,
    title: 'Discover, together',
    description: 'Start with an eight-hour immersion where your team and our solutions architects map tasks, score automation potential, and establish a baseline ROI.',
  },
  {
    stepNumber: 2,
    title: 'Lay the foundation',
    description: 'Unify fragmented spreadsheets, paper forms, and disconnected databases into one trusted operational data layer with enterprise security.',
  },
  {
    stepNumber: 3,
    title: 'Build: two ways, your choice',
    description: 'Deploy bespoke agentic workflows, conversational assistants, and computer vision systems tailored to your shop-floor or office operations.',
  },
  {
    stepNumber: 4,
    title: 'Own it, grow it',
    description: 'Transfer complete system ownership and code to your internal team while upskilling your workforce to maintain and extend the solutions.',
  },
];

// ============================================================================
// 3. AUTHORITATIVE 23-COURSE UPSKILL CATALOGUE (nebula.html Source of Truth)
// ============================================================================
export const NEBULA_UPSKILL_CATALOGUE: AuthoritativeUpskillCourse[] = [
  {
    id: 'ai-essentials-responsible-use',
    category: 'ai-foundations',
    categoryLabel: 'AI Foundations',
    title: 'AI Essentials & Responsible Use',
    shortOverview: 'Foundational literacy across AI capabilities, ethical guardrails, and secure everyday application.',
    moduleCount: 6,
    sampleModules: ['Understanding LLMs & Generative Models', 'Data Privacy & Intellectual Property Safeguards', 'Responsible AI Frameworks'],
    targetedRoles: ['Leadership & Executives', 'Frontline Workforce', 'All Teams'],
    capstoneOutcome: 'Enterprise AI safety protocol and daily use guidelines.',
  },
  {
    id: 'prompt-engineering-smart-research',
    category: 'ai-foundations',
    categoryLabel: 'AI Foundations',
    title: 'Prompt Engineering & Smart Research',
    shortOverview: 'Structure structured prompt sequences, chain-of-thought analysis, and grounded fact-checked research.',
    moduleCount: 6,
    sampleModules: ['Prompt refinement and evaluation', 'AI-assisted research with source attribution', 'Evidence synthesis'],
    targetedRoles: ['Analysts & Specialists', 'Engineers', 'Operations Managers'],
    capstoneOutcome: 'Grounded research repository with verifiable source citations.',
  },
  {
    id: 'ai-productivity-knowledge-work',
    category: 'ai-foundations',
    categoryLabel: 'AI Foundations',
    title: 'AI Productivity & Knowledge Work',
    shortOverview: 'Create connected personal workspaces for documents, meetings, and repeatable knowledge tasks.',
    moduleCount: 7,
    sampleModules: ['ChatGPT and Claude for daily work', 'NotebookLM for grounded knowledge', 'Personal productivity systems'],
    targetedRoles: ['Frontline Workforce', 'Department Coordinators', 'Knowledge Workers'],
    capstoneOutcome: 'Automated personal knowledge workspace saving 5+ hours weekly.',
  },
  {
    id: 'vibe-coding-ai-apps',
    category: 'ai-building',
    categoryLabel: 'AI Building',
    title: 'Vibe Coding & AI App Development',
    shortOverview: 'Move from an idea to a working AI-enabled application using conversational development tools.',
    moduleCount: 7,
    sampleModules: ['Building with Cursor', 'Rapid interfaces with Lovable and v0', 'Connecting AI APIs'],
    targetedRoles: ['Software Engineers', 'Product Designers', 'Technical Leads'],
    capstoneOutcome: 'Deployed internal web app prototype connected to live APIs.',
  },
  {
    id: 'creative-ai-media',
    category: 'ai-building',
    categoryLabel: 'AI Building',
    title: 'Creative AI for Image, Audio & Video',
    shortOverview: 'Generate high-fidelity assets, visual documentation, and brand-consistent digital media.',
    moduleCount: 6,
    sampleModules: ['Image generation workflows', 'Audio & voice cloning pipelines', 'Video synthesis for enterprise demoing'],
    targetedRoles: ['Marketing Leads', 'Product Teams', 'Documentation Specialists'],
    capstoneOutcome: 'Complete multimedia product tour asset kit.',
  },
  {
    id: 'local-ai-llm-engineering',
    category: 'ai-building',
    categoryLabel: 'AI Building',
    title: 'Local AI & LLM Engineering',
    shortOverview: 'Run, fine-tune, and orchestrate private open-weights models entirely within enterprise firewalls.',
    moduleCount: 7,
    sampleModules: ['Local model deployment (Ollama / vLLM)', 'RAG architecture on private documents', 'Quantization & latency tuning'],
    targetedRoles: ['Enterprise Architects', 'DevOps & Infrastructure Leads', 'AI Engineers'],
    capstoneOutcome: 'Self-hosted air-gapped LLM inference cluster with zero cloud data egress.',
  },
  {
    id: 'n8n-workflow-automation',
    category: 'automation',
    categoryLabel: 'Intelligent Automation',
    title: 'n8n Workflow Automation',
    shortOverview: 'Build reliable multi-system integration pipelines connecting ERPs, databases, webhooks, and AI nodes.',
    moduleCount: 7,
    sampleModules: ['Webhook & API trigger design', 'Conditional routing & error handling', 'AI agent nodes in n8n'],
    targetedRoles: ['Operations Managers', 'IT Integrators', 'Workflow Analysts'],
    capstoneOutcome: 'End-to-end automated dispatch pipeline with fallback error handling.',
  },
  {
    id: 'zapier-business-automation',
    category: 'automation',
    categoryLabel: 'Intelligent Automation',
    title: 'Zapier for Business Automation',
    shortOverview: 'Connect SaaS tools, automate repetitive communication, and trigger multi-step business routines.',
    moduleCount: 6,
    sampleModules: ['Multi-step Zaps with filters', 'Webhooks & custom code steps', 'CRM-to-spreadsheet synchronization'],
    targetedRoles: ['Operations Coordinators', 'Sales & Support Leads'],
    capstoneOutcome: 'Multi-platform customer lead routing and notification mesh.',
  },
  {
    id: 'ai-agents-enterprise-workflows',
    category: 'automation',
    categoryLabel: 'Intelligent Automation',
    title: 'AI Agents & Enterprise Workflows',
    shortOverview: 'Orchestrate autonomous multi-agent teams with tool execution, memory, and human approval gates.',
    moduleCount: 8,
    sampleModules: ['Agent architecture & tool binding', 'Supervisor-worker coordination', 'Human-in-the-loop sign-off cards'],
    targetedRoles: ['Senior Engineers', 'Process Architects', 'Operations Leads'],
    capstoneOutcome: 'Production-ready multi-agent triage system with supervisor sign-off.',
  },
  {
    id: 'applied-ml-data-intelligence',
    category: 'applied-ai',
    categoryLabel: 'Applied Intelligence',
    title: 'Applied Machine Learning & Data Intelligence',
    shortOverview: 'Clean, structure, and model operational data to build predictive forecasting and classification engines.',
    moduleCount: 7,
    sampleModules: ['Data cleaning & telemetry structuring', 'Feature engineering for predictive maintenance', 'Model evaluation & drift detection'],
    targetedRoles: ['Data Specialists', 'Quality Engineers', 'Operations Analysts'],
    capstoneOutcome: 'Predictive equipment failure warning model trained on real sensor logs.',
  },
  {
    id: 'computer-vision-multimodal-ai',
    category: 'applied-ai',
    categoryLabel: 'Applied Intelligence',
    title: 'Computer Vision & Multimodal AI',
    shortOverview: 'Deploy camera inspection systems for in-line defect detection, dimension checking, and safety monitoring.',
    moduleCount: 7,
    sampleModules: ['Object detection & segmentation (YOLO)', 'Optical defect classification', 'Edge camera integration on production lines'],
    targetedRoles: ['Plant Managers', 'Quality Assurance Leads', 'Automation Engineers'],
    capstoneOutcome: 'Sub-second visual inspection pipeline running on shopfloor edge camera.',
  },
  {
    id: 'ai-production-manufacturing',
    category: 'applied-ai',
    categoryLabel: 'Applied Intelligence',
    title: 'AI for Production & Manufacturing',
    shortOverview: 'Integrate AI into scheduling, yield optimization, scrap reduction, and overall equipment effectiveness (OEE).',
    moduleCount: 7,
    sampleModules: ['OEE tracking and bottleneck prediction', 'Dynamic batch scheduling', 'Closed-loop process parameter tuning'],
    targetedRoles: ['Plant Heads', 'Foundry Supervisors', 'Production Planners'],
    capstoneOutcome: 'Dynamic production scheduling and scrap reduction cockpit.',
  },
  {
    id: 'ai-healthcare',
    category: 'applied-ai',
    categoryLabel: 'Applied Intelligence',
    title: 'AI in Healthcare',
    shortOverview: 'Assistive clinical documentation, medical record synthesis, and diagnostic triage within HIPAA/DPDP bounds.',
    moduleCount: 6,
    sampleModules: ['Clinical record summarization', 'Medical imaging assist protocols', 'Regulatory patient data governance'],
    targetedRoles: ['Healthcare Informaticists', 'Clinical Administrators'],
    capstoneOutcome: 'HIPAA-compliant patient discharge summary assistant.',
  },
  {
    id: 'digital-twins-engineering',
    category: 'applied-ai',
    categoryLabel: 'Applied Intelligence',
    title: 'Digital Twins & Intelligent Engineering',
    shortOverview: 'Build physics-grounded simulation models to test line modifications, flow dynamics, and thermal curves virtually.',
    moduleCount: 7,
    sampleModules: ['Simulation modeling with real sensor telemetry', 'Virtual stress testing and what-if analysis', 'Closed-loop calibration'],
    targetedRoles: ['R&D Engineers', 'Test Bench Leads', 'Simulation Architects'],
    capstoneOutcome: 'Interactive 3D digital twin calibrated against live telemetry test runs.',
  },
  {
    id: 'robotics-foundations-kinematics',
    category: 'robotics',
    categoryLabel: 'Robotics Engineering',
    title: 'Robotics Foundations & Kinematics',
    shortOverview: 'Master coordinate frames, forward/inverse kinematics, and motion trajectories for robotic manipulators.',
    moduleCount: 6,
    sampleModules: ['Kinematic transformations', 'Trajectory generation & collision avoidance', 'Actuator torque profiles'],
    targetedRoles: ['Robotics Engineers', 'Mechatronics Leads'],
    capstoneOutcome: 'Kinematic trajectory planner for multi-axis pick-and-place manipulator.',
  },
  {
    id: 'robot-control-programming',
    category: 'robotics',
    categoryLabel: 'Robotics Engineering',
    title: 'Robot Control, Programming & Manipulation',
    shortOverview: 'Program industrial robotic arms, gripper feedback loops, and vision-guided part handling routines.',
    moduleCount: 7,
    sampleModules: ['Industrial robot programming standards', 'Force-torque sensor feedback', 'Vision-guided grasping'],
    targetedRoles: ['Plant Automation Engineers', 'Maintenance Technicians'],
    capstoneOutcome: 'Vision-guided robotic sorting workcell routine.',
  },
  {
    id: 'ros2-connected-robotics',
    category: 'robotics',
    categoryLabel: 'Robotics Engineering',
    title: 'ROS 2 & Connected Robotics',
    shortOverview: 'Architect modern distributed robotics stacks using ROS 2 nodes, topics, actions, and hardware interfaces.',
    moduleCount: 8,
    sampleModules: ['ROS 2 architecture & DDS communication', 'Nav2 navigation & SLAM mapping', 'Hardware interface drivers'],
    targetedRoles: ['Autonomous Systems Engineers', 'R&D Mechatronics Leads'],
    capstoneOutcome: 'Complete ROS 2 robot stack with SLAM navigation and sensor fusion.',
  },
  {
    id: 'mobile-industrial-robotics',
    category: 'robotics',
    categoryLabel: 'Robotics Engineering',
    title: 'Mobile & Industrial Robotics',
    shortOverview: 'Deploy and coordinate Automated Guided Vehicles (AGVs) and Autonomous Mobile Robots (AMRs) across facility floors.',
    moduleCount: 7,
    sampleModules: ['Fleet traffic management', 'Docking and material transfer mechanisms', 'Safety laser scanner protocols'],
    targetedRoles: ['Logistics Engineers', 'Plant Operations Supervisors'],
    capstoneOutcome: 'AMR fleet dispatch and route management plan for multi-bay facility.',
  },
  {
    id: 'ai-for-teens',
    category: 'education',
    categoryLabel: 'Education & Future Skills',
    title: 'AI for Teens',
    shortOverview: 'Inspiring young creators with hands-on coding, prompt exploration, and ethical technology creation.',
    moduleCount: 6,
    sampleModules: ['Building creative AI games', 'Ethics of smart machines', 'First web apps with AI assist'],
    targetedRoles: ['Students & Young Creators'],
    capstoneOutcome: 'Published interactive web mini-game powered by AI.',
  },
  {
    id: 'robotics-for-teens',
    category: 'education',
    categoryLabel: 'Education & Future Skills',
    title: 'Robotics for Teens',
    shortOverview: 'Hands-on micro-controller coding, sensor wiring, and basic autonomous vehicle navigation.',
    moduleCount: 6,
    sampleModules: ['Micro-controller basics (Arduino/ESP32)', 'Motor control & obstacle avoidance', 'Line follower robotics'],
    targetedRoles: ['Students & STEM Enthusiasts'],
    capstoneOutcome: 'Assembled and coded obstacle-avoiding mobile rover.',
  },
  {
    id: 'ai-powered-teaching',
    category: 'education',
    categoryLabel: 'Education & Future Skills',
    title: 'AI-Powered Teaching Practice',
    shortOverview: 'Empower educators to design differentiated lesson plans, interactive grading rubrics, and personalized study aids.',
    moduleCount: 6,
    sampleModules: ['Automated lesson plan generation', 'Personalized assessment rubrics', 'Student literacy & academic honesty'],
    targetedRoles: ['Educators', 'Academic Leaders', 'Training Instructors'],
    capstoneOutcome: 'Curriculum unit plan with AI-enhanced personalized student activities.',
  },
  {
    id: 'dpdp-data-privacy',
    category: 'safety',
    categoryLabel: 'Responsible AI & Governance',
    title: 'DPDP & Responsible Data Practice',
    shortOverview: 'Ensure organizational data architectures comply strictly with India’s Digital Personal Data Protection (DPDP) Act.',
    moduleCount: 6,
    sampleModules: ['DPDP Act requirements & consent architecture', 'Data principal rights and grievance mechanisms', 'Auditable AI data workflows'],
    targetedRoles: ['Compliance Officers', 'Legal Counsel', 'CIOs & CTOs'],
    capstoneOutcome: 'DPDP enterprise compliance audit checklist and data flow map.',
  },
  {
    id: 'hbot-safety',
    category: 'safety',
    categoryLabel: 'Responsible AI & Governance',
    title: 'Hyperbaric Oxygen Therapy Safety',
    shortOverview: 'Rigorous operating protocols, chamber safety engineering, and pressurized oxygen environment management.',
    moduleCount: 6,
    sampleModules: ['Chamber pressure regulation protocols', 'Fire safety and static electricity mitigation', 'Emergency decompression procedures'],
    targetedRoles: ['Safety Officers', 'Specialized Facility Technicians'],
    capstoneOutcome: 'Hyperbaric operating chamber pre-flight checklist and safety log protocol.',
  },
];

// ============================================================================
// 4. INTELLIGENT RECOMMENDATION GENERATOR
// ============================================================================

/**
 * Builds prioritized Nebula service and Upskill recommendations strictly matching
 * the company's verified operational context, domain, and central challenge.
 */
export function buildIntelligentEngagement(
  presentation: CustomerPresentationContent,
  storyline?: ECIStoryline,
  selectedDomainId: string = 'manufacturing'
): IntelligentEngagementModel {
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

  const challengeTitle = storyline?.central_challenge?.title || 'Operational Coordination & Quality Optimization';
  const challengeDomain = storyline?.central_challenge?.operational_domain || domainName;

  // 1. Resolve Company-Specific Service Recommendations (Top 3-4)
  const recommendedServices: CompanyServiceRecommendation[] = [];
  const domainLower = (selectedDomainId + ' ' + challengeDomain).toLowerCase();

  // Manufacturing / Foundry / Machining
  if (domainLower.includes('foundry') || domainLower.includes('casting') || domainLower.includes('machin') || domainLower.includes('manufacturing')) {
    recommendedServices.push(
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-phase0')!,
        relevanceReason: `Establishes an 8-hour diagnostic with ${companyName}'s plant leads, mapping task frequency and casting defect latency into a quantified ROI baseline.`,
        capabilityIntroduced: 'Quantified task inventory and baseline ROI model that directly funds subsequent deployment phases.',
        transformationRole: 'Phase 0 Gateway: Discovers and prioritizes highest-leverage shopfloor interventions.',
        isPrimaryAnchor: true,
      },
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-agent')!,
        relevanceReason: `Deploys sub-second telemetry and in-line quality agents that flag mold temperature and acoustic deviations before scrap occurs.`,
        capabilityIntroduced: 'Multi-step autonomous anomaly detection coupled with human supervisor authorization gates.',
        transformationRole: 'Phase 4 Execution: Automates operational intervention under supervisory sign-off.',
        isPrimaryAnchor: false,
      },
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-twins')!,
        relevanceReason: `Creates physics-calibrated digital twin models of casting and machining workflows to test parameter tweaks with zero shopfloor downtime.`,
        capabilityIntroduced: 'Virtual what-if parameter stress-testing before committing capital or altering live production runs.',
        transformationRole: 'Phase 6 Mastery: Achieves predictive operational equilibrium through closed-loop simulation.',
        isPrimaryAnchor: false,
      },
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-found')!,
        relevanceReason: `Unifies legacy PLC telemetry, furnace logs, and ERP work orders into one secure operational data layer.`,
        capabilityIntroduced: 'Non-disruptive telemetry integration bridging legacy machinery to intelligent context.',
        transformationRole: 'Phase 1 Foundation: Establishes single source of truth across plant records.',
        isPrimaryAnchor: false,
      }
    );
  }
  // Enterprise IT / Cloud / Software
  else if (domainLower.includes('it') || domainLower.includes('cloud') || domainLower.includes('saas') || domainLower.includes('software')) {
    recommendedServices.push(
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-phase0')!,
        relevanceReason: `Conducts an 8-hour architecture diagnostic with IT leadership to map release bottlenecks, custom code dependencies, and regression costs.`,
        capabilityIntroduced: 'Scored migration impact surface and quantified baseline savings roadmap.',
        transformationRole: 'Phase 0 Gateway: Prioritizes critical release and migration milestones.',
        isPrimaryAnchor: true,
      },
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-agent')!,
        relevanceReason: `Automates cross-repository regression testing and migration dependency verification across staging environments.`,
        capabilityIntroduced: 'Autonomous multi-step test orchestration with architect-in-the-loop deployment gates.',
        transformationRole: 'Phase 4 Execution: Replaces manual testing batches with intelligent CI/CD guardrails.',
        isPrimaryAnchor: false,
      },
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-know')!,
        relevanceReason: `Indexes legacy custom code, transport logs, and schema documentation into a continuous enterprise knowledge graph.`,
        capabilityIntroduced: 'Searchable semantic memory connecting engineering documentation to live production repositories.',
        transformationRole: 'Phase 2 Knowledge: Surfaces trapped institutional architectural logic.',
        isPrimaryAnchor: false,
      },
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-assist')!,
        relevanceReason: `Deploys internal coding and migration copilots for developers while retaining 100% intellectual property ownership.`,
        capabilityIntroduced: 'Role-based assistive intelligence drafting code diffs under developer authority.',
        transformationRole: 'Phase 3 Copilots: Accelerates developer throughput with complete data privacy.',
        isPrimaryAnchor: false,
      }
    );
  }
  // Heavy Operations / Mining / Logistics
  else if (domainLower.includes('mining') || domainLower.includes('logistics') || domainLower.includes('heavy') || domainLower.includes('fleet')) {
    recommendedServices.push(
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-ops')!,
        relevanceReason: `Synchronizes pit-to-port telematics across haul fleets, excavators, and rail rakes for unified operational visibility.`,
        capabilityIntroduced: 'Cross-equipment coordination and live dispatch optimization under superintendent oversight.',
        transformationRole: 'Phase 5 Integration: Harmonizes asset rhythm across distributed operational sites.',
        isPrimaryAnchor: true,
      },
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-agent')!,
        relevanceReason: `Detects hydraulic pressure harmonic anomalies and automatically reserves rebuild centre bays before field blowouts occur.`,
        capabilityIntroduced: 'Predictive component maintenance dispatch with 1-click superintendent sign-off cards.',
        transformationRole: 'Phase 4 Execution: Converts emergency pit stalls into planned rebuilds.',
        isPrimaryAnchor: false,
      },
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-twins')!,
        relevanceReason: `Simulates pit gradient changes and haul truck payload stress virtually to optimize fleet fuel and component life.`,
        capabilityIntroduced: 'Physics-based heavy equipment simulation modeling.',
        transformationRole: 'Phase 6 Mastery: Predicts component fatigue envelopes under extreme operating conditions.',
        isPrimaryAnchor: false,
      },
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-phase0')!,
        relevanceReason: `Diagnostic immersion mapping equipment downtime costs and haul cycle bottlenecks to establish baseline ROI.`,
        capabilityIntroduced: 'Quantified fleet asset availability model.',
        transformationRole: 'Phase 0 Gateway: Grounds transformation in verified pit economics.',
        isPrimaryAnchor: false,
      }
    );
  }
  // Default / Abstract / Other
  else {
    recommendedServices.push(
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-phase0')!,
        relevanceReason: `The structured 8-hour diagnostic where ${companyName}'s leadership maps workflows, scores automation potential, and sets verified ROI baselines.`,
        capabilityIntroduced: 'Ranked, quantified AI opportunity roadmap where each phase pays for the next.',
        transformationRole: 'Phase 0 Gateway: The indispensable first step for every transformation.',
        isPrimaryAnchor: true,
      },
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-found')!,
        relevanceReason: `Unifies fragmented software records, spreadsheets, and databases into one trusted operational context layer.`,
        capabilityIntroduced: 'Enterprise data fabric with DPDP compliance and security guardrails from day one.',
        transformationRole: 'Phase 1 Foundation: Establishes dependable data memory.',
        isPrimaryAnchor: false,
      },
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-assist')!,
        relevanceReason: `Equips frontline and operational teams with secure conversational assistants while staff retain final approval authority.`,
        capabilityIntroduced: 'Role-based assistive intelligence that drafts, searches, and calculates safely.',
        transformationRole: 'Phase 3 Copilots: Augments workforce capability with zero capital risk.',
        isPrimaryAnchor: false,
      },
      {
        service: NEBULA_AUTHORITATIVE_SERVICES.find((s) => s.id === 'svc-agent')!,
        relevanceReason: `Deploys autonomous agents that execute multi-step workflows across systems with explicit human sign-offs.`,
        capabilityIntroduced: 'Governed multi-agent process orchestration.',
        transformationRole: 'Phase 4 Execution: Closes operational latency across departmental handoffs.',
        isPrimaryAnchor: false,
      }
    );
  }

  // 2. Resolve Company-Specific Upskill Course Recommendations (Top 3-4)
  const recommendedUpskillCourses: CompanyUpskillRecommendation[] = [];

  if (domainLower.includes('foundry') || domainLower.includes('manufacturing') || domainLower.includes('casting')) {
    recommendedUpskillCourses.push(
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'computer-vision-multimodal-ai')!,
        roleAudience: 'Plant Managers & Quality Assurance Leads',
        whyRelevant: `Enables plant teams to inspect, tune, and maintain in-line camera models that flag casting porosity and surface defects.`,
        workforceEnablementRole: 'Quality leads own and calibrate optical inspection models without vendor dependency.',
      },
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'ai-production-manufacturing')!,
        roleAudience: 'Production Heads & Shopfloor Supervisors',
        whyRelevant: `Connects AI to OEE tracking, scrap reduction, dynamic batch scheduling, and parameter tuning.`,
        workforceEnablementRole: 'Shopfloor supervisors lead AI-driven production rhythms and daily shift standups.',
      },
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'digital-twins-engineering')!,
        roleAudience: 'Engineering & R&D Leads',
        whyRelevant: `Teaches engineers to build simulation models calibrated against real plant sensor telemetry.`,
        workforceEnablementRole: 'R&D engineers test line reconfigurations virtually before committing capital.',
      },
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'ai-productivity-knowledge-work')!,
        roleAudience: 'Frontline Technicians & Department Coordinators',
        whyRelevant: `Provides immediate daily productivity tools for SOP search, shift handover logs, and equipment lookups.`,
        workforceEnablementRole: 'Frontline workers use grounded AI daily while retaining supervisory judgment.',
      }
    );
  } else if (domainLower.includes('it') || domainLower.includes('cloud') || domainLower.includes('saas') || domainLower.includes('software')) {
    recommendedUpskillCourses.push(
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'ai-agents-enterprise-workflows')!,
        roleAudience: 'Senior Engineers & IT Architects',
        whyRelevant: `Teaches internal engineering teams to build, govern, and monitor multi-agent workflows across enterprise software.`,
        workforceEnablementRole: 'Internal developers design and deploy autonomous migration and testing agents.',
      },
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'local-ai-llm-engineering')!,
        roleAudience: 'DevOps & Enterprise Security Leads',
        whyRelevant: `Equips infrastructure teams to run and fine-tune private open-weights models inside your firewall with zero cloud data egress.`,
        workforceEnablementRole: 'Security leads guarantee complete data sovereignty and air-gapped model serving.',
      },
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'vibe-coding-ai-apps')!,
        roleAudience: 'Product Managers & Application Developers',
        whyRelevant: `Accelerates internal tooling creation from natural-language specs to deployed web interfaces.`,
        workforceEnablementRole: 'Product teams prototype internal dashboards and utilities in hours rather than months.',
      },
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'dpdp-data-privacy')!,
        roleAudience: 'Compliance Officers & Legal Counsel',
        whyRelevant: `Ensures all enterprise AI deployments comply strictly with the DPDP Act and enterprise privacy principles.`,
        workforceEnablementRole: 'Legal and technical leads align on auditable compliance guardrails from day one.',
      }
    );
  } else if (domainLower.includes('mining') || domainLower.includes('heavy') || domainLower.includes('logistics')) {
    recommendedUpskillCourses.push(
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'applied-ml-data-intelligence')!,
        roleAudience: 'Reliability Engineers & Telemetry Analysts',
        whyRelevant: `Teaches teams to clean telemetry logs, engineer predictive maintenance features, and flag mechanical drift.`,
        workforceEnablementRole: 'Asset analysts build early-warning failure indicators from live machine sensor streams.',
      },
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'mobile-industrial-robotics')!,
        roleAudience: 'Fleet Operations Supervisors & Maintenance Leads',
        whyRelevant: `Teaches fleet dispatch coordination, autonomous mobile equipment navigation, and safety laser protocols.`,
        workforceEnablementRole: 'Supervisors coordinate mixed manned-and-autonomous equipment safely in the pit.',
      },
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'n8n-workflow-automation')!,
        roleAudience: 'Dispatch Coordinators & Systems Integrators',
        whyRelevant: `Builds automated notification and dispatch workflows connecting telemetry alerts to rebuild shop work orders.`,
        workforceEnablementRole: 'Maintenance teams automate work order generation without complex custom software.',
      },
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'digital-twins-engineering')!,
        roleAudience: 'Mechanical Engineers & Fleet Superintendents',
        whyRelevant: `Enables simulation of haul cycles, thermal stress, and component fatigue across variable pit terrains.`,
        workforceEnablementRole: 'Superintendents test operating speeds and maintenance schedules virtually.',
      }
    );
  } else {
    recommendedUpskillCourses.push(
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'ai-essentials-responsible-use')!,
        roleAudience: 'Leadership & All Organizational Teams',
        whyRelevant: `Establishes an organization-wide foundation in AI literacy, ethical boundaries, and safe productivity practices.`,
        workforceEnablementRole: 'Builds shared organizational fluency so teams actively champion AI initiatives.',
      },
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'prompt-engineering-smart-research')!,
        roleAudience: 'Analysts, Managers & Professional Staff',
        whyRelevant: `Teaches rigorous multi-step prompting, verification, and grounded information synthesis.`,
        workforceEnablementRole: 'Staff extract structured insights from internal reports with complete traceability.',
      },
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'n8n-workflow-automation')!,
        roleAudience: 'Operations Managers & Process Owners',
        whyRelevant: `Empowers department leads to connect disparate software tools and automate repetitive handoffs without writing code.`,
        workforceEnablementRole: 'Business units automate their own workflow handoffs without bottlenecking IT.',
      },
      {
        course: NEBULA_UPSKILL_CATALOGUE.find((c) => c.id === 'ai-productivity-knowledge-work')!,
        roleAudience: 'Frontline Knowledge Workers',
        whyRelevant: `Provides immediately applicable daily workflows for meeting summaries, drafting, and document analysis.`,
        workforceEnablementRole: 'Teams save hours each week while retaining strict human approval authority.',
      }
    );
  }

  // 3. Compose Transition Narrative
  const transitionHeadline = `How Nebula Implements the Transformation for ${companyName}`;
  const transitionMessage = isIllustrative
    ? `The cinematic transformation presented an illustrative exploration of how Enterprise Contextual Intelligence can resolve ${challengeTitle}. Nebula provides the real-world operational services, staged engineering delivery, and workforce learning to examine how this journey can be grounded in your actual enterprise reality.`
    : `The cinematic transformation illustrated the operational payoff of solving ${challengeTitle} for ${companyName}. Nebula delivers this transformation through our disciplined 7-phase ladder, transfer of 100% intellectual property ownership, and role-specific workforce upskilling.`;

  return {
    companyName,
    domainName,
    isIllustrative,
    confidenceStatus,
    transitionHeadline,
    transitionMessage,
    centralChallengeAnchor: challengeTitle,
    recommendedServices,
    allServices: NEBULA_AUTHORITATIVE_SERVICES,
    recommendedUpskillCourses,
    allUpskillCatalogue: NEBULA_UPSKILL_CATALOGUE,
    deliverySteps: NEBULA_DELIVERY_STEPS,
    ipOwnershipGuarantee: `100% intellectual property, model weights, and custom pipeline code are transferred completely to ${companyName}. Zero proprietary lock-in.`,
    phaseZeroImmersionSummary: `An intensive eight-hour diagnostic where ${companyName}'s leadership maps workflows, scores automation potential, and sets an ROI baseline that directly funds Phase 1.`,
  };
}
