/**
 * NEBULA KnowLab and ECI showcase content.
 *
 * Every NEBULA string here is quoted from the official site export
 * `backend/storage/source_documents/Nebula Website Redesign v1 copy.html` (hero, about,
 * services, JOURNEYS.general phases, EVENTS). Every ECI string is quoted from the
 * official ECI repository (README, chat UI labels, ORION system prompt).
 * Do not add claims, clients or figures that are not in those sources.
 */

export const NEBULA = {
  name: 'Nebula KnowLab',
  brandLine: 'Actionable Intelligence',
  hero: 'From AI curiosity to real capability.',
  heroSub:
    'We train people in AI, robotics and automation, and help organisations put AI to work, phase by phase.',
  aboutTitle: 'Technology, engineered for adoption.',
  about:
    'Nebula KnowLab helps organisations turn emerging technology into operational capability. We start with requirements discovery and use-case prioritisation, then engineer AI-enabled applications, intelligent automation and workflow solutions around real business needs.',
  aboutAdoption:
    'Every delivery ends with solution-specific, role-based enablement, so teams adopt what we build and sustain it on their own.',
  enterpriseIntro:
    'Nebula KnowLab is a future-skills company that turns AI from curiosity into working capability. We train your people on their own real work, map where AI fits, and build the systems with you, phase by phase, so each step pays for the next.',
  motto: 'LEARN. APPLY. TRANSFORM.',
  closing: 'Start with eight hours. Phase Zero, the immersion. A capability that compounds from there.',
  closingTags: ['Measured', 'Self-funding', 'Owned'],
  location: 'Lakshmi Mills Junction, Avinashi Road, Coimbatore',
  web: 'www.nebulaknowlab.com',
  email: 'contact@nebulaknowlab.com',
  phone: '+91 82209 95005',
  /** Enterprise section, "How we enable you · Four steps, built to last." (verbatim) */
  delivery: [
    { title: 'Discover, together', text: 'We sit with your team, set the AI goals and map the workflows worth automating first.' },
    { title: 'Lay the foundation', text: 'Your systems connected into one trusted layer, with guardrails from day one.' },
    { title: 'Build: two ways, your choice', text: 'On our base platform if you need one, or we train your team to build it themselves. Either way, we help.' },
    { title: 'Own it, grow it', text: 'Your team runs it, we stay on call, and it grows phase by phase into agents, orchestration and a digital twin.' },
  ],
  /** "How literacy becomes numbers" (verbatim steps and caveat) */
  roiMethod: {
    steps: ['Task', 'Frequency', 'Time', 'AI fit', 'Reduction', 'ROI baseline'],
    note: 'Real numbers come from your own Phase Zero data, task by task, and they fund Phase 1.',
  },
  tracks: [
    {
      id: 'upskill',
      audience: 'Individuals',
      title: 'Upskill',
      tagline: 'Learn. Apply. Transform. Minimal theory. Capability proved by work that ships.',
      points: ['Micro-learning, five domains', 'Proved by shipped work', 'Role-specific, multi-language'],
      outcome: 'Career-proof capability',
      steps: [
        { name: 'Learn', text: 'Hyper-personalised micro-learning, Multiple languages' },
        { name: 'Apply', text: 'Hands-on challenges, Simulations & industry scenarios' },
        { name: 'Transform', text: 'End-to-end capstone, Ship a real solution' },
      ],
    },
    {
      id: 'enterprise',
      audience: 'Organisations',
      title: 'Enterprise Transformation',
      tagline: 'Software built around your business, not your business bent around software.',
      points: [
        'Seven phases, 0 to 6',
        'Starts with a measured ROI baseline',
        'Ends in agentic ops + digital twin',
      ],
      outcome: 'A self-funding organisation',
      steps: [
        { name: 'Discover, together', text: '' },
        { name: 'Lay the foundation', text: '' },
        { name: 'Build: two ways, your choice', text: '' },
        { name: 'Own it, grow it', text: '' },
      ],
    },
  ],
  domains: ['Artificial Intelligence', 'Robotics', 'Physical AI', 'Digital Twin', 'Automation'],
  catalogue: [
    { value: '7', label: 'categories' },
    { value: '23', label: 'courses' },
    { value: '149', label: 'modules' },
  ],
  courseCategories: [
    'AI Foundations & Productivity',
    'Build & Create with AI',
    'Automation & AI Agents',
    'Applied AI & Intelligent Engineering',
    'Robotics & Autonomous Systems',
    'Education & Young Innovators',
    'Safety, Privacy & Compliance',
  ],
  industries: [
    'Education and Research Institutions',
    'Financial Services, FinTech & IT',
    'Manufacturing, Engineering & EPC',
    'Healthcare & Medtech',
    'Sales Agencies, Traders & Enterprise Sales',
    'Hospitality, F&B & Retail',
    'Logistics, Supply Chain & Fleet',
    'Agriculture and Agri-tech',
  ],
  inspiration: {
    name: 'Dr. G. R. Damodaran',
    role: 'Educationist · 1914–1986',
    quote: 'He was upskilling before it had a name.',
    carry:
      'Nebula KnowLab carries the same instinct into a new frontier: turning the fast-moving worlds of AI and robotics into capability people can actually use.',
    image: '/nebula/gr-damodaran.webp',
  },
  events: [
    { date: '13 Apr 2026', kind: 'Workshop', title: 'VibeCoding at GEDEE Metric School', image: '/nebula/grd-vibe-coding.jpeg' },
    { date: '31 Jan 2026', kind: 'Workshop', title: 'Nebula Talks — Vision Intelligence', image: '/nebula/nebula-talks.jpg' },
    { date: '24 Jan 2026', kind: 'Industry visit', title: 'Kawasaki Team Visit', image: '/nebula/kawasaki.webp' },
    { date: '16 Jan 2026', kind: 'Competition', title: 'ASME EFx® India', image: '/nebula/asme.webp' },
    { date: '29 Dec 2025', kind: 'Workshop', title: 'Nebula Winter Camp — AI & Robotics', image: '/nebula/winter-camp.webp' },
    { date: '14 Nov 2025', kind: 'Exhibition', title: 'CSTF 2.0 — Science & Technology Festival', image: '/nebula/cstf.webp' },
    { date: '9 Aug 2025', kind: 'Milestone', title: 'Nebula KnowLab — Soft Launch', image: '/nebula/soft-launch.webp' },
  ],
} as const;

/** The seven phases, verbatim from JOURNEYS.general in the official site export. */
export const TRANSFORMATION_INTRO =
  'Seven staged phases take an organisation from clear AI goals to coordinated, self-improving operations. Each phase pays for the next, and people stay in charge of every critical decision.';

export const PHASES = [
  { n: 0, label: 'Goals', title: 'Define AI goals', text: 'Business outcomes first, technology second. Everyone gets hands-on AI literacy while we map tasks, frequency and time by role to find where AI fits and what it is worth.' },
  { n: 1, label: 'Foundation', title: 'Build the digital foundation', text: 'Unify the data and standardise the work. AI is only as good as the records and processes underneath it.' },
  { n: 2, label: 'Knowledge', title: 'Create a knowledge layer', text: "Free what is trapped in documents, emails and people's heads. It becomes the searchable memory that assistants and agents draw on." },
  { n: 3, label: 'Assistants', title: 'Deploy internal assistants', text: 'Assistants before agents. An assistant answers and drafts; a person decides and acts.' },
  { n: 4, label: 'Agents', title: 'Agentic workflows', text: 'Agents that carry out multi-step work across systems. A human approves every critical action.' },
  { n: 5, label: 'Operations', title: 'Coordinated operations', text: 'Several agents work together on trade-offs across teams, in one operations view. Humans hold the final call.' },
  { n: 6, label: 'Simulation', title: 'Simulation and optimisation', text: 'Model the organisation and test changes before making them. The cheapest mistake is the one made in the model.' },
] as const;

/** ECI, as described by the official ECI repository. */
export const ECI = {
  /** From the official ECI login screen: "ECI, the Enterprise Chat Interface". */
  name: 'Enterprise Chat Interface',
  tagline: 'An organisation-internal AI workbench.',
  sections: [
    { id: 'WORK', text: 'Your day, board, schedule, tickets, mail and calendar in one place.' },
    { id: 'ECI', text: 'Chat with an engine-backed assistant that works from your organisation’s own knowledge.' },
    { id: 'LEARN', text: 'Courses and learning inside the same workspace.' },
    { id: 'ORION', text: 'A hands-free voice HUD that paints over whatever was open.' },
  ],
  sidebar: ['New chat', 'My Applications', 'My Folders', 'My Skills', 'My Tasks', 'Scheduled Tasks', 'Suggestions'],
  composer: ['Build Mode', 'Capture this solution as a reusable Skill'],
  orionIntro: 'Orion, the organization’s assistant.',
  palette: {
    primary: '#335a64',
    secondary: '#592d58',
    accent: '#7a232e',
    ambient: ['#3f6e7e', '#8fc9de', '#d79a90'],
    orionBg: '#04080a',
    orionAccent: '#8fc9de',
    orionDim: '#7a68c9',
  },
  assets: {
    lockup: '/eci/brand-light.png',
    orb: '/eci/brand-orb-light.png',
    icon: '/eci/eci-icon.png',
    mascot: (pose: string) => `/eci/mascot/${pose}.png`,
    video: '/eci.mp4',
  },
} as const;
