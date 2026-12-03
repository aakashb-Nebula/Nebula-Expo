/**
 * What the ECI workbench shows inside each company's film.
 *
 * The ECI product (switcher, sidebar labels, composer, cards, Orion) is constant. The CONTENT adapts:
 *  1. company facts first: product names and operations from the plan (only when the identity is verified);
 *  2. industry context second: typical folders, skills and documents for the visual world. These are never
 *     company facts. On screen they sit under "e.g." / "Industry context" labels, and every document, file,
 *     dashboard, deck or mail draft is marked SAMPLE — FOR DEMONSTRATION. No values, metrics or integrations
 *     are invented: dashboards show labelled empty fields, never numbers.
 */
import { FilmPlan } from './types';

export interface WorkbenchContent {
  /** "My Folders" (document collections typical of the industry) */
  folders: string[];
  /** "From your organization" skill cards: typical skills a team might capture */
  skills: { title: string; desc: string }[];
  /** recent chat titles */
  recents: string[];
  /** the file ECI reads / returns (FileCard) */
  file: { name: string; kind: string; desc: string };
  research: { topic: string; steps: string[] };
  dashboard: { title: string; tiles: string[]; chart: string };
  deck: { title: string; slides: string[] };
  mail: { to: string; subject: string };
  /** the reusable skill captured in the agent phase */
  captured: string;
  /** Orion side panels: what a hands-free briefing would cover (labels only) */
  orion: { panels: [string, string[]][]; cards: { title: string; detail: string }[] };
}

/** company facts the workbench may name (verified identities only) */
export interface WorkbenchFacts {
  company: string;
  product: string; // first verified product, else a neutral industry noun
  products: string[];
  stages: string[];
  verified: boolean;
  worldLabel: string;
}

type Spec = Omit<WorkbenchContent, 'orion'> & { orion?: WorkbenchContent['orion']; noun: string };

const S = (title: string, desc: string) => ({ title, desc });

const LIB: Record<string, Spec> = {
  fluid: {
    noun: 'the pump range',
    folders: ['Pump curves', 'Datasheets', 'Impeller & casing drawings', 'Service manuals'],
    skills: [
      S('Pump selection from a duty point', 'Match an enquiry to a model using the published curves'),
      S('Service manual lookup', 'Find the right procedure and cite the page'),
      S('Dealer enquiry reply', 'Draft a reply with the datasheet attached'),
    ],
    recents: ['{p} · datasheet questions', 'Casing drawing revision check', 'Seal replacement procedure'],
    file: { name: '{p} datasheet.pdf', kind: 'PDF', desc: 'Performance curve · materials · installation notes' },
    research: { topic: 'Selection notes for {p} enquiries', steps: ['Searched My Folders · Pump curves', 'Read Datasheets · {p}', 'Compared Service manuals'] },
    dashboard: { title: '{p} · enquiries and service', tiles: ['Open enquiries', 'Quotes sent', 'Service tickets'], chart: 'Enquiries over time' },
    deck: { title: '{p} · dealer briefing', slides: ['Range overview', 'Selection guide', 'Service & spares'] },
    mail: { to: 'Dealer (sample)', subject: 'Datasheet and selection notes for {p}' },
    captured: 'Pump selection from a duty point',
    orion: {
      panels: [['Service', ['Open service tickets', 'Manuals in use']], ['Enquiries', ['Dealer enquiries today', 'Datasheets requested']]],
      cards: [{ title: 'Service', detail: 'Tickets waiting for a manual reference' }, { title: 'Dealers', detail: 'Enquiries asking for curves' }],
    },
  },
  textile: {
    noun: 'the fabric order',
    folders: ['Fabric specs', 'Yarn count sheets', 'Loom & weaving plans', 'QC reports'],
    skills: [
      S('Fabric spec check', 'Compare a buyer tech pack with the fabric spec'),
      S('Yarn count lookup', 'Find the count and blend used on a past order'),
      S('QC report summary', 'Summarise a QC report for the buyer'),
    ],
    recents: ['{p} · buyer construction notes', 'Loom plan for next week', 'QC findings to share'],
    file: { name: '{p} fabric spec.pdf', kind: 'PDF', desc: 'Construction · yarn count · finish · QC points' },
    research: { topic: 'Construction notes for {p}', steps: ['Searched My Folders · Fabric specs', 'Read Yarn count sheets', 'Compared QC reports'] },
    dashboard: { title: '{p} · weaving and QC', tiles: ['Orders on looms', 'QC holds', 'Shipments due'], chart: 'Loom plan by week' },
    deck: { title: 'Buyer review · {p}', slides: ['Fabric & construction', 'QC findings', 'Shipment plan'] },
    mail: { to: 'Buyer merchandiser (sample)', subject: 'Fabric spec confirmation for {p}' },
    captured: 'Fabric spec check against the tech pack',
  },
  healthcare: {
    noun: 'the front desk',
    folders: ['SOPs', 'Patient intake forms', 'Admin workflows', 'Patient education sheets'],
    skills: [
      S('Intake form checklist', 'List the forms a visit type needs at the front desk'),
      S('SOP finder', 'Find the current admin SOP and its owner'),
      S('Appointment reminder draft', 'Draft a reminder in the approved wording'),
    ],
    recents: ['{p} · intake checklist', 'Admin SOP: records request', 'Reminder wording review'],
    file: { name: 'Front-desk intake SOP.pdf', kind: 'PDF', desc: 'Admin workflow · forms · hand-offs (non-clinical)' },
    research: { topic: 'Intake steps for {p} visits', steps: ['Searched My Folders · SOPs', 'Read Patient intake forms', 'Compared Admin workflows'] },
    dashboard: { title: 'Front-desk workload', tiles: ['Appointments booked', 'Forms pending', 'Follow-ups due'], chart: 'Visits by day' },
    deck: { title: 'Front-desk SOP refresh', slides: ['Intake steps', 'Records requests', 'Follow-up reminders'] },
    mail: { to: 'Patient services team (sample)', subject: 'Updated intake checklist' },
    captured: 'Intake form checklist',
  },
  mining: {
    noun: 'the shift',
    folders: ['Shift reports', 'Equipment logs', 'Blast plans', 'Site procedures'],
    skills: [
      S('Shift handover', 'Summarise open equipment issues for the next shift'),
      S('Work order lookup', 'Find the open work orders for a machine'),
      S('Procedure finder', 'Find the site procedure for a task'),
    ],
    recents: ['{p} · shift handover', 'Haul truck work orders', 'Site procedure: pre-start checks'],
    file: { name: 'Shift handover report.pdf', kind: 'PDF', desc: 'Production · equipment status · open work orders · safety' },
    research: { topic: 'Open equipment issues for {p}', steps: ['Searched My Folders · Equipment logs', 'Read Shift reports', 'Checked Site procedures'] },
    dashboard: { title: 'Equipment availability', tiles: ['Running', 'Under maintenance', 'Waiting for parts'], chart: 'Tonnes moved by shift' },
    deck: { title: 'Shift review · {p}', slides: ['Production', 'Equipment issues', 'Actions for next shift'] },
    mail: { to: 'Next shift supervisor (sample)', subject: 'Handover for {p}' },
    captured: 'Shift handover',
  },
  logistics: {
    noun: 'the shipment',
    folders: ['Shipments', 'Proof of delivery', 'Inventory sheets', 'Warehouse SOPs'],
    skills: [
      S('POD lookup', 'Find the proof of delivery for a consignment'),
      S('Shipment status reply', 'Draft a customer update from the booking'),
      S('Warehouse SOP finder', 'Find the handling SOP for a cargo type'),
    ],
    recents: ['{p} · customer update', 'Missing POD follow-up', 'Warehouse SOP: returns'],
    file: { name: 'Shipment manifest.pdf', kind: 'PDF', desc: 'Consignment · route · handling notes · POD' },
    research: { topic: 'Status of {p} bookings', steps: ['Searched My Folders · Shipments', 'Read Proof of delivery', 'Checked Inventory sheets'] },
    dashboard: { title: 'Shipments by lane', tiles: ['In transit', 'PODs pending', 'Stock holds'], chart: 'Bookings by week' },
    deck: { title: 'Customer review · {p}', slides: ['Lanes & volumes', 'Delivery exceptions', 'Next steps'] },
    mail: { to: 'Customer (sample)', subject: 'Shipment update for {p}' },
    captured: 'Shipment status reply',
  },
  foundry: {
    noun: 'the casting order',
    folders: ['Heat records', 'Pattern drawings', 'Spectro results', 'Inspection reports'],
    skills: [S('Customer spec check', 'Compare a customer spec with the casting drawing'), S('Heat record lookup', 'Find the heat and its chemistry record'), S('Inspection summary', 'Summarise an inspection report')],
    recents: ['{p} · inspection plan', 'Pattern drawing revision', 'Customer spec query'],
    file: { name: '{p} casting drawing.pdf', kind: 'PDF', desc: 'Material spec · critical dimensions · inspection plan' },
    research: { topic: 'Inspection requirements for {p}', steps: ['Searched My Folders · Pattern drawings', 'Read Inspection reports', 'Compared Spectro results'] },
    dashboard: { title: '{p} · melt to dispatch', tiles: ['Heats planned', 'Inspection holds', 'Dispatches due'], chart: 'Heats by shift' },
    deck: { title: 'Customer review · {p}', slides: ['Specification', 'Inspection findings', 'Dispatch plan'] },
    mail: { to: 'Customer quality (sample)', subject: 'Inspection plan for {p}' },
    captured: 'Customer spec check',
  },
  machining: {
    noun: 'the part',
    folders: ['Drawings', 'CNC programs', 'Tool logs', 'Inspection reports'],
    skills: [S('Drawing revision check', 'Confirm which revision is approved'), S('Inspection plan lookup', 'Find the plan for a part number'), S('Work instruction draft', 'Draft a work instruction from the drawing')],
    recents: ['{p} · approved revision', 'Tool life notes', 'Inspection plan query'],
    file: { name: '{p} drawing.pdf', kind: 'PDF', desc: 'Material · critical features · tolerancing notes' },
    research: { topic: 'Approved revision for {p}', steps: ['Searched My Folders · Drawings', 'Read Inspection reports', 'Checked Tool logs'] },
    dashboard: { title: '{p} · cell plan', tiles: ['Jobs planned', 'Inspection holds', 'Dispatches due'], chart: 'Jobs by cell' },
    deck: { title: 'Customer review · {p}', slides: ['Drawing & revision', 'Inspection', 'Delivery plan'] },
    mail: { to: 'Customer (sample)', subject: 'Drawing revision for {p}' },
    captured: 'Drawing revision check',
  },
  electrical: {
    noun: 'the product line',
    folders: ['Datasheets', 'Test certificates', 'BOMs', 'Compliance files'],
    skills: [S('Test standard lookup', 'Find the standard and certificate for a product'), S('BOM compare', 'Compare two BOM revisions'), S('Certificate finder', 'Locate a test certificate')],
    recents: ['{p} · test certificate', 'BOM revision compare', 'Wiring notes query'],
    file: { name: '{p} technical datasheet.pdf', kind: 'PDF', desc: 'Ratings · construction · test standards' },
    research: { topic: 'Test standards for {p}', steps: ['Searched My Folders · Datasheets', 'Read Test certificates', 'Compared Compliance files'] },
    dashboard: { title: '{p} · assembly and test', tiles: ['Units in test', 'Certificates pending', 'Service reports'], chart: 'Tests by week' },
    deck: { title: 'Customer review · {p}', slides: ['Ratings', 'Test results', 'Ordering'] },
    mail: { to: 'Customer (sample)', subject: 'Certificate and datasheet for {p}' },
    captured: 'Test standard lookup',
  },
  software: {
    noun: 'the platform',
    folders: ['Architecture docs', 'Runbooks', 'Release notes', 'Client SOWs'],
    skills: [S('Runbook finder', 'Find the runbook for an incident type'), S('Release note draft', 'Draft release notes from merged tickets'), S('Proposal reuse', 'Find past proposals for a similar scope')],
    recents: ['{p} · open design decisions', 'Runbook: failover', 'Release notes draft'],
    file: { name: '{p} solution design.docx', kind: 'DOCX', desc: 'Scope · architecture · integrations · open decisions' },
    research: { topic: 'Past projects similar to {p}', steps: ['Searched My Folders · Architecture docs', 'Read Runbooks', 'Compared Client SOWs'] },
    dashboard: { title: '{p} · delivery view', tiles: ['Open tickets', 'Releases planned', 'Runbooks updated'], chart: 'Tickets by week' },
    deck: { title: 'Client review · {p}', slides: ['Scope', 'Architecture', 'Roadmap'] },
    mail: { to: 'Client lead (sample)', subject: 'Design decisions for {p}' },
    captured: 'Runbook finder',
  },
  agri: {
    noun: 'the batch',
    folders: ['Crop calendars', 'Grower records', 'Batch records', 'Quality tests'],
    skills: [S('Batch QC check', 'List the quality checks for a batch'), S('Crop calendar lookup', 'Find this month’s field plan'), S('Buyer spec match', 'Compare a batch with a buyer spec')],
    recents: ['{p} · batch quality checks', 'Crop calendar this month', 'Buyer spec query'],
    file: { name: '{p} batch record.pdf', kind: 'PDF', desc: 'Source & lot · process steps · quality checks' },
    research: { topic: 'Quality checks for {p}', steps: ['Searched My Folders · Batch records', 'Read Quality tests', 'Compared Grower records'] },
    dashboard: { title: '{p} · crop to customer', tiles: ['Batches in process', 'QC holds', 'Dispatches due'], chart: 'Batches by week' },
    deck: { title: 'Buyer review · {p}', slides: ['Sourcing', 'Quality', 'Dispatch'] },
    mail: { to: 'Buyer (sample)', subject: 'Batch quality notes for {p}' },
    captured: 'Batch QC check',
  },
  construction: {
    noun: 'the project',
    folders: ['Drawings register', 'BOQs', 'Site diaries', 'RFIs'],
    skills: [S('Drawing revision check', 'Confirm which revision applies'), S('RFI draft', 'Draft an RFI from a site note'), S('Snag list summary', 'Summarise open snags')],
    recents: ['{p} · drawing revision', 'Material approval status', 'Snag list review'],
    file: { name: '{p} construction drawing.pdf', kind: 'PDF', desc: 'Scope · specifications · details · revisions' },
    research: { topic: 'Open items for {p}', steps: ['Searched My Folders · Drawings register', 'Read Site diaries', 'Compared RFIs'] },
    dashboard: { title: '{p} · site view', tiles: ['Open RFIs', 'Approvals pending', 'Snags open'], chart: 'Progress by week' },
    deck: { title: 'Client review · {p}', slides: ['Progress', 'Approvals', 'Next milestones'] },
    mail: { to: 'Client PM (sample)', subject: 'Material approvals for {p}' },
    captured: 'RFI draft',
  },
  retail: {
    noun: 'the catalogue',
    folders: ['Catalogue', 'Stock sheets', 'Supplier invoices', 'Customer queries'],
    skills: [S('Product Q&A', 'Answer a customer question from the catalogue'), S('Stock note lookup', 'Find stock notes for a product'), S('Return reply draft', 'Draft a reply to a return request')],
    recents: ['{p} · customer questions', 'Stock notes', 'Supplier invoice query'],
    file: { name: '{p} catalogue entry.pdf', kind: 'PDF', desc: 'Product · materials & care · variants' },
    research: { topic: 'Common questions about {p}', steps: ['Searched My Folders · Catalogue', 'Read Customer queries', 'Checked Stock sheets'] },
    dashboard: { title: '{p} · store view', tiles: ['Orders open', 'Returns pending', 'Low-stock notes'], chart: 'Orders by week' },
    deck: { title: 'Range review · {p}', slides: ['Range', 'Customer feedback', 'Next season'] },
    mail: { to: 'Customer (sample)', subject: 'Your question about {p}' },
    captured: 'Product Q&A',
  },
  hospitality: {
    noun: 'the property',
    folders: ['SOPs', 'Menus & recipes', 'Event sheets', 'Guest feedback'],
    skills: [S('SOP finder', 'Find the service SOP for a request'), S('Event sheet summary', 'Summarise today’s event sheet'), S('Guest reply draft', 'Draft a reply to guest feedback')],
    recents: ['{p} · event sheet', 'Service SOP query', 'Guest feedback reply'],
    file: { name: 'Service SOP.pdf', kind: 'PDF', desc: 'Scope · steps · standards · escalation' },
    research: { topic: 'Service standards for {p}', steps: ['Searched My Folders · SOPs', 'Read Event sheets', 'Compared Guest feedback'] },
    dashboard: { title: '{p} · guest view', tiles: ['Events today', 'Requests open', 'Feedback to answer'], chart: 'Bookings by week' },
    deck: { title: 'Team briefing · {p}', slides: ['Today', 'Standards', 'Feedback'] },
    mail: { to: 'Guest (sample)', subject: 'Thank you for your feedback' },
    captured: 'SOP finder',
  },
  education: {
    noun: 'the programme',
    folders: ['Syllabi', 'Timetables', 'Assessments', 'Circulars'],
    skills: [S('Syllabus mapper', 'Map units to this term’s assessments'), S('Circular draft', 'Draft a circular in the approved format'), S('Timetable lookup', 'Find this week’s timetable')],
    recents: ['{p} · assessment mapping', 'Circular draft', 'Timetable query'],
    file: { name: '{p} syllabus.pdf', kind: 'PDF', desc: 'Outcomes · units · assessments · policies' },
    research: { topic: 'Assessment plan for {p}', steps: ['Searched My Folders · Syllabi', 'Read Assessments', 'Checked Timetables'] },
    dashboard: { title: '{p} · term view', tiles: ['Assessments due', 'Circulars sent', 'Queries open'], chart: 'Assessments by week' },
    deck: { title: 'Term review · {p}', slides: ['Outcomes', 'Assessments', 'Next term'] },
    mail: { to: 'Parents (sample)', subject: 'Term update for {p}' },
    captured: 'Syllabus mapper',
  },
  agency: {
    noun: 'the account',
    folders: ['Briefs', 'Brand guides', 'Proposals', 'Reports'],
    skills: [S('Brief summary', 'Summarise a client brief'), S('Proposal reuse', 'Find past proposals for a similar brief'), S('Report draft', 'Draft a client report')],
    recents: ['{p} · brief deliverables', 'Proposal reuse', 'Client report draft'],
    file: { name: '{p} client brief.pdf', kind: 'PDF', desc: 'Objective · audience · deliverables · timeline' },
    research: { topic: 'Deliverables for {p}', steps: ['Searched My Folders · Briefs', 'Read Brand guides', 'Compared Proposals'] },
    dashboard: { title: '{p} · delivery view', tiles: ['Deliverables due', 'Approvals pending', 'Reports sent'], chart: 'Deliverables by week' },
    deck: { title: 'Client review · {p}', slides: ['Objective', 'Work delivered', 'Next steps'] },
    mail: { to: 'Client (sample)', subject: 'Next steps for {p}' },
    captured: 'Brief summary',
  },
  enterprise: {
    noun: 'the process',
    folders: ['Policies', 'Reports', 'Contracts', 'Meeting notes'],
    skills: [S('Policy finder', 'Find the current policy and its owner'), S('Meeting summary', 'Summarise notes into actions'), S('Contract lookup', 'Find a clause in a contract')],
    recents: ['{p} · current process', 'Meeting notes summary', 'Contract clause query'],
    file: { name: '{p} process document.pdf', kind: 'PDF', desc: 'Purpose · scope · steps · owners' },
    research: { topic: 'Current process for {p}', steps: ['Searched My Folders · Policies', 'Read Reports', 'Compared Meeting notes'] },
    dashboard: { title: '{p} · team view', tiles: ['Requests open', 'Approvals pending', 'Reviews due'], chart: 'Requests by week' },
    deck: { title: 'Leadership update · {p}', slides: ['Where we are', 'Decisions needed', 'Next steps'] },
    mail: { to: 'Team (sample)', subject: 'Update on {p}' },
    captured: 'Policy finder',
  },
};

function sceneOf(plan: FilmPlan, kind: string) {
  return plan.scenes.find((s) => s.kind === kind);
}

export function workbenchFacts(plan: FilmPlan): WorkbenchFacts {
  const world = sceneOf(plan, 'their_world')?.payload || {};
  const motion = sceneOf(plan, 'business_in_motion')?.payload || {};
  const verified = !!plan.company.identity_verified && !!world.verified;
  const spec = LIB[plan.direction.world] || LIB.enterprise;
  const products: string[] = verified ? (world.items || []).filter((x: string) => x && x.length <= 34) : [];
  const stages: string[] = verified ? (motion.stages || []).map((s: any) => s.name).filter(Boolean) : [];
  return {
    company: plan.company.name,
    product: products[0] || spec.noun,
    products,
    stages,
    verified,
    worldLabel: plan.direction.world_label || 'your industry',
  };
}

const fill = (s: string, p: string) => {
  const out = s.replace(/\{p\}/g, p);
  return out.charAt(0).toUpperCase() + out.slice(1);
};

export function workbenchContent(plan: FilmPlan): WorkbenchContent {
  const f = workbenchFacts(plan);
  const spec = LIB[plan.direction.world] || LIB.enterprise;
  const p = f.product;
  const products = f.products;
  // company facts first: recents that name real products when there are several
  const recents = spec.recents.map((r, i) => fill(r, products[i] || p));
  const orion = spec.orion || {
    panels: [
      [spec.folders[0], ['Updated this week', 'Waiting for review']],
      [spec.folders[3] || spec.folders[1], ['Open items', 'Owners to confirm']],
    ] as [string, string[]][],
    cards: [
      { title: spec.folders[0], detail: 'Items waiting for a person' },
      { title: spec.folders[2] || spec.folders[1], detail: 'Updates since yesterday' },
    ],
  };
  return {
    folders: spec.folders,
    skills: spec.skills,
    recents,
    file: { ...spec.file, name: fill(spec.file.name, p) },
    research: { topic: fill(spec.research.topic, p), steps: spec.research.steps.map((s) => fill(s, p)) },
    dashboard: { ...spec.dashboard, title: fill(spec.dashboard.title, p) },
    deck: { ...spec.deck, title: fill(spec.deck.title, p) },
    mail: { ...spec.mail, subject: fill(spec.mail.subject, p) },
    captured: spec.captured,
    orion,
  };
}
