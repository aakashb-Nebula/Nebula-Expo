/**
 * Industry visual kit (Round 10): one configuration that gives every industry and sub-sector its own graphical
 * vocabulary inside the shared presentation design. Nothing here is company-specific and nothing is invented: an icon is
 * chosen from the words the plan already carries (the sector library's operations, the lexicon's systems, the
 * playbook's records), and only falls back to the industry's own symbol when no word matches.
 *
 * Layers (each renderer reads, none hard-codes an industry):
 *   ICON_RULES      words → glyph (core.ts icon set, one stroke style)
 *   FAMILY_KIT      per visual family: its symbol, and the kind of work it shows
 *   industryIcon()  the glyph for a process / system / department / agent name in a given family
 * The family comes from the plan's visual world and its sector / sub-sector wording (dioramas.familyOf), so changing
 * the industry or sub-sector changes the objects while layout, type, colour and timing stay the same.
 */
import type { Family } from './dioramas';

/** ordered: the most specific wording first */
export const ICON_RULES: [RegExp, string][] = [
  // healthcare
  [/appoint|front desk|reception|booking/, 'calendar'],
  [/clinical record|patient record|medical record|\behr\b|\bemr\b|case sheet|health record/, 'record'],
  [/\bward|\bbed\b|inpatient|nursing/, 'bed'],
  [/diagnos|patholog|radiolog|imaging|medical lab|clinical lab/, 'ecg'],
  [/pharma(cy)?|drug|medicine|dispens/, 'pill'],
  [/procedure|surgery|treatment|clinical|consult(ation)? room|patient/, 'stethoscope'],
  // finance and professional work
  [/\bbank|branch|core banking|deposit/, 'bank'],
  [/transaction|payment|\bcard\b|\bupi\b|settlement/, 'card'],
  [/\brisk|compliance|\bkyc\b|\baml\b|audit|regulat/, 'scale'],
  [/billing|invoice|claims|\btax\b|gst|receivable|payable/, 'invoice'],
  [/approv|sign-?off|review/, 'stamp'],
  [/onboard|enrol|admission|intake|registration|project|delivery/, 'clipboard'],
  [/client|engagement|account manag|crm/, 'briefcase'],
  [/knowledge|wiki|shared drive|document|sop|manual|policy|file/, 'folder'],
  [/portfolio|wealth|invest|advis|analytic|report|dashboard|\bbi\b/, 'chart'],
  // logistics and trade
  [/shipment|\broute|dispatch|last mile|delivery (route|tracking)|logistics/, 'route'],
  [/\bgps|tracking|location|telematics/, 'pin'],
  [/container|freight|cargo|\bport\b|customs/, 'container'],
  [/warehous|\bwms\b|storage|pallet|picking/, 'pallet'],
  [/fleet|transport|truck|vehicle|\btms\b|haulage/, 'truck'],
  // production
  [/\bcnc|machining|turning|lathe|milling/, 'lathe'],
  [/sensor|\biot\b|telemetry|scada|machine|plc/, 'sensor'],
  [/robot|automation/, 'robot'],
  [/production|assembl|shop-?floor|\bmes\b|line\b|conveyor|packag/, 'conveyor'],
  [/quality|inspect|test|qms|calibrat|\blab\b|lims/, 'search'],
  [/maint|cmms|repair|breakdown|service desk|equipment/, 'wrench'],
  [/engineer|design|\bcad\b|drawing/, 'pen'],
  // mining, energy, environment, construction
  [/\bmine|\bpit\b|excavat|blast|drill|haul/, 'excavator'],
  [/safety|\bhse\b|incident|site operation|shift/, 'helmet'],
  [/crusher|beneficiation|plant operation/, 'conveyor'],
  [/weigh/, 'gauge'],
  [/solar|wind|turbine|generation|renewable/, 'turbine'],
  [/\bgrid|substation|power|electric/, 'bolt'],
  [/recycl|waste|scrap|environment/, 'recycle'],
  [/construct|\bsite\b|\bepc\b|structure|crane/, 'crane'],
  [/property|real estate|lease|tenant|facility/, 'home'],
  // education, hospitality, retail, agriculture
  [/class|course|teach|exam|student|learn|lms|assessment/, 'cap'],
  [/reservation|room|front office|guest|housekeep/, 'key'],
  [/kitchen|food|restaurant|f&b|menu|catering/, 'fork'],
  [/store|retail|\bpos\b|checkout|merchandis|showroom/, 'bag'],
  [/farm|field|crop|harvest|plantation|agri/, 'leaf'],
  [/\btractor|farm implement/, 'tractor'],
  // common enterprise
  [/\bhr\b|people|staff|employee|recruit|training|payroll/, 'people'],
  [/procure|purchas|supplier|vendor|sourcing/, 'cart'],
  [/inventor|stock|material/, 'box'],
  [/e-?mail|mail\b/, 'mail'],
  [/excel|spreadsheet/, 'chart'],
  [/support|helpdesk|ticket|customer service/, 'chat'],
  [/release|change|deploy|code|software|develop/, 'code'],
  [/finance|account|ledger|tally/, 'coin'],
  [/\berp\b|\bsap\b|system|database|records?/, 'db'],
];

export interface FamilyKit {
  /** the industry's own symbol, used when no word of a name matches */
  symbol: string;
  /** what its visuals show (for the audit and the report) */
  shows: string;
}

export const FAMILY_KIT: Record<Family, FamilyKit> = {
  machining: { symbol: 'lathe', shows: 'machining, assembly, inspection, dispatch' },
  fluid: { symbol: 'drop', shows: 'pump assembly, performance testing, dispatch' },
  foundry: { symbol: 'gear', shows: 'melting, moulding, fettling, dispatch' },
  textile: { symbol: 'gear', shows: 'spinning, weaving, inspection, dispatch' },
  electrical: { symbol: 'bolt', shows: 'winding, assembly, testing, dispatch' },
  energy: { symbol: 'turbine', shows: 'generation, substations, the grid' },
  office: { symbol: 'briefcase', shows: 'teams, service desk, systems, delivery' },
  agency: { symbol: 'pen', shows: 'studio, client review, campaign data' },
  logistics: { symbol: 'truck', shows: 'stock, picking, dispatch, tracking' },
  agri: { symbol: 'leaf', shows: 'fields, harvest, storage, market' },
  construction: { symbol: 'crane', shows: 'site, structure, materials, handover' },
  healthcare: { symbol: 'stethoscope', shows: 'reception, wards, diagnostics, pharmacy' },
  retail: { symbol: 'bag', shows: 'store floor, stock, checkout, delivery' },
  hospitality: { symbol: 'key', shows: 'reception, rooms, kitchen, guests' },
  education: { symbol: 'cap', shows: 'classrooms, admissions, exams, campus' },
  mining: { symbol: 'excavator', shows: 'drill and blast, load and haul, crushing, dispatch' },
  trading: { symbol: 'box', shows: 'enquiries, orders, dispatch, delivery tracking' },
  recycling: { symbol: 'recycle', shows: 'collection, sorting, processing, compliance' },
  finance: { symbol: 'bank', shows: 'onboarding and KYC, transactions, risk and compliance, reports' },
  professional: { symbol: 'briefcase', shows: 'client engagement, analysis, review and approval, deliverables' },
};

/** the glyph for a name (a process, system, department, agent) in this industry; the industry's symbol otherwise */
export function industryIcon(name: string, family?: Family | null): string {
  const s = ` ${(name || '').toLowerCase()} `;
  for (const [re, ic] of ICON_RULES) if (re.test(s)) return ic;
  return family ? FAMILY_KIT[family]?.symbol || 'spark' : 'spark';
}
