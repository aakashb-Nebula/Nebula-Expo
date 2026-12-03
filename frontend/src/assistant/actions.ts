/**
 * Neb's controlled action registry.
 *
 * Rules:
 *  - Only the actions listed here exist. Unknown ids are refused.
 *  - Every action declares its permission class, the screens it may run on, and its preconditions.
 *  - Actions run only on the visitor's own request (typed, spoken or a tapped suggestion). Neb's proactive
 *    reactions to app events never call runAction.
 *  - Each action calls a real app handler or a real API, and reports what it actually did. If the call fails,
 *    Neb says so; it never plays a success animation for work that did not happen.
 *  - No action edits or deletes company data. The only write was the visitor's own feedback (explicit rating); ratings
 *    are no longer collected (the contact form after the film replaces them)
 *    and confirming the organisation the visitor named (the same call as the Confirm button).
 */
import { visitorApi } from '../services/api';
import type { JourneyStep } from '../types/visitor';
import type { NebState } from '../mascot/neb';
import { assistantBus } from './assistantBus';
import { answerFromKnowledge } from './knowledge';
import { NEBULA } from '../content/nebulaContent';

export type Permission = 'navigate' | 'read' | 'lookup' | 'playback' | 'session' | 'submit';

export interface Chip {
  label: string;
  action: string;
  args?: Record<string, unknown>;
}

export interface ActionResult {
  ok: boolean;
  say: string;
  state: NebState;
  chips?: Chip[];
  /** what was really executed, shown in the activity log */
  did?: string;
  source?: string;
  /** keep a film paused after speaking? (default: resume what was playing) */
  holdFilm?: boolean;
}

interface ActionDef {
  id: string;
  label: string;
  permission: Permission;
  allowedOn: JourneyStep[] | 'any';
  needs?: 'film' | 'company' | 'session';
  run(args: Record<string, any>): Promise<ActionResult>;
}

const bridge = () => {
  const b = assistantBus.getBridge();
  if (!b) throw new Error('App bridge not ready');
  return b;
};

/**
 * Industry words, matched as whole words (a key may cover a word's own endings: "manufactur" -> manufacturer,
 * manufacturing). Substring matching sent "hospitality" to Healthcare ("hospital" is inside it) and "agritech" to IT
 * ("tech"); a word now belongs to one industry only.
 */
export const INDUSTRIES: { id: string; name: string; keys: string[] }[] = [
  { id: 'manufacturing', name: 'Manufacturing, Engineering & EPC', keys: ['manufactur\\w*', 'engineering', 'epc', 'factor(y|ies)', 'industrial'] },
  { id: 'it-saas', name: 'Financial Services, FinTech & IT', keys: ['finance', 'financial', 'fintech', 'banks?', 'banking', 'it', 'software', 'saas', 'tech', 'technology'] },
  { id: 'healthcare', name: 'Healthcare & Medtech', keys: ['health', 'healthcare', 'hospitals?', 'medical', 'medicine', 'medtech', 'pharma\\w*', 'clinics?'] },
  { id: 'agri', name: 'Agriculture and Agri-tech', keys: ['agri\\w*', 'farm\\w*', 'food'] },
  { id: 'logistics', name: 'Logistics, Supply Chain & Fleet', keys: ['logistics?', 'supply chain', 'fleet', 'transport\\w*', 'shipping'] },
  { id: 'hospitality', name: 'Hospitality, F&B & Retail', keys: ['hospitality', 'hotels?', 'retail', 'restaurants?', 'f&b'] },
  { id: 'agencies', name: 'Sales Agencies, Traders & Enterprise Sales', keys: ['sales', 'traders?', 'trading', 'agenc(y|ies)'] },
  { id: 'education', name: 'Education and Research Institutions', keys: ['education\\w*', 'schools?', 'colleges?', 'universit(y|ies)', 'research'] },
  { id: 'marketing', name: 'Marketing Communications and Digital Media Agencies', keys: ['marketing', 'media', 'advertis\\w*'] },
];

const INDUSTRY_RE = INDUSTRIES.map((d) => ({ d, re: new RegExp(`(^|[^a-z&])(${d.keys.join('|')})(?![a-z])`) }));

/** The industry a sentence names, or null; when several are named, the first one said wins (never a guess). */
export function matchIndustry(text: string) {
  const q = text.toLowerCase();
  let best: { d: (typeof INDUSTRIES)[number]; at: number } | null = null;
  for (const { d, re } of INDUSTRY_RE) {
    const m = re.exec(q);
    if (m && (!best || m.index < best.at)) best = { d, at: m.index };
  }
  return best ? best.d : null;
}

const nav = (id: string, label: string, step: JourneyStep, say: string): ActionDef => ({
  id,
  label,
  permission: 'navigate',
  allowedOn: 'any',
  async run() {
    bridge().go(step);
    return { ok: true, say, state: 'explaining', did: `Opened ${label}` };
  },
});

const film = () => assistantBus.getFilm();

const ACTIONS: ActionDef[] = [
  nav('navigate.home', 'Home', 'WELCOME', 'Back to the start.'),
  nav('navigate.about', 'About NEBULA', 'ABOUT_NEBULA', "Here's NEBULA KnowLab, who we are, what we do, and how we can help you."),
  nav('navigate.eci', 'Discover ECI', 'DISCOVER_ECI', "This is ECI. The film plays first, then you can look around the workbench."),
  nav('navigate.industries', 'Explore industries', 'EXPLORE_INDUSTRIES', 'Pick any of the industries to watch its film.'),
  nav('navigate.search', 'Company search', 'COMPANY_SEARCH', 'Type your organisation’s name and choose it from the list.'),
  {
    id: 'identify.camera',
    label: 'Scan a badge',
    permission: 'navigate',
    allowedOn: 'any',
    async run() {
      bridge().go('CAMERA_SCAN');
      return { ok: true, say: 'Hold your badge or business card up to the camera. I’ll read the logo.', state: 'discovering', did: 'Opened camera identification' };
    },
  },
  {
    id: 'identify.voice',
    label: 'Say the company name',
    permission: 'navigate',
    allowedOn: 'any',
    async run() {
      bridge().openVoice();
      return { ok: true, say: 'Go ahead, say your organisation’s name.', state: 'listening', did: 'Opened voice identification' };
    },
  },
  {
    id: 'company.lookup',
    label: 'Find an organisation',
    permission: 'lookup',
    allowedOn: 'any',
    async run({ query }) {
      const q = String(query || '').trim();
      if (q.length < 2) return { ok: false, say: 'Which organisation should I look for?', state: 'listening' };
      let items;
      try {
        items = await visitorApi.searchCompanies(q, 5);
      } catch {
        return { ok: false, say: 'The company directory didn’t respond. You can try the search screen.', state: 'error', did: `Search failed: GET /company/search?q=${q}`, chips: [{ label: 'Open search', action: 'navigate.search' }] };
      }
      const did = `Searched the company directory for “${q}” → ${items.length} result${items.length === 1 ? '' : 's'}`;
      if (!items.length) {
        return {
          ok: false,
          say: `I couldn’t find “${q}” in the directory. You can search with a different spelling or add it as a new organisation.`,
          state: 'error',
          did,
          chips: [{ label: 'Open search', action: 'navigate.search' }],
        };
      }
      const exact = items.find((c) => c.display_name.toLowerCase() === q.toLowerCase()) || (items.length === 1 ? items[0] : null);
      if (exact) {
        bridge().selectCompany({ id: exact.id, name: exact.display_name });
        return { ok: true, say: `I found ${exact.display_name}. Please check it’s right and confirm.`, state: 'success', did: `${did}; opened confirmation for ${exact.display_name}` };
      }
      return {
        ok: true,
        say: `I found ${items.length} possible matches. Which one is yours?`,
        state: 'explaining',
        did,
        chips: items.slice(0, 4).map((c) => ({ label: c.display_name, action: 'company.select', args: { id: c.id, name: c.display_name } })),
      };
    },
  },
  {
    id: 'company.select',
    label: 'Choose an organisation',
    permission: 'lookup',
    allowedOn: 'any',
    async run({ id, name }) {
      if (!id || !name) return { ok: false, say: 'Which organisation?', state: 'listening' };
      bridge().selectCompany({ id: String(id), name: String(name) });
      return { ok: true, say: `${name}. Please check it’s right and confirm.`, state: 'success', did: `Opened confirmation for ${name}` };
    },
  },
  {
    id: 'company.confirm',
    label: 'Confirm and play the film',
    permission: 'session',
    allowedOn: ['COMPANY_CONFIRM'],
    needs: 'company',
    async run() {
      const name = bridge().getContext().company?.name;
      await bridge().confirmCompany();
      return { ok: true, say: `Confirmed. I’m preparing the film for ${name}.`, state: 'working', did: `Confirmed ${name} and requested its film (POST /company/confirm, /domain/select)` };
    },
  },
  {
    id: 'industry.open',
    label: 'Play an industry film',
    permission: 'navigate',
    allowedOn: 'any',
    async run({ id, text }) {
      const d = INDUSTRIES.find((x) => x.id === id) || matchIndustry(String(text || ''));
      if (!d) {
        bridge().go('EXPLORE_INDUSTRIES');
        return { ok: true, say: 'Here are the industries. Which one would you like?', state: 'explaining', did: 'Opened Explore industries' };
      }
      bridge().openIndustry(d.id, d.name);
      return { ok: true, say: `Playing the ${d.name} film.`, state: 'explaining', did: `Opened the ${d.name} film` };
    },
  },
  ...(['play', 'pause', 'next', 'prev', 'restart'] as const).map(
    (op): ActionDef => ({
      id: `film.${op}`,
      label: { play: 'Resume', pause: 'Pause', next: 'Next scene', prev: 'Previous scene', restart: 'Replay' }[op],
      permission: 'playback',
      allowedOn: ['PRESENTATION'],
      needs: 'film',
      async run() {
        film()![op]();
        const say = { play: 'Resuming.', pause: 'Paused. Ask me anything about this scene.', next: 'Next scene.', prev: 'Going back one scene.', restart: 'From the top.' }[op];
        return { ok: true, say, state: 'working', did: `Film: ${op}`, holdFilm: op === 'pause' };
      },
    }),
  ),
  {
    id: 'film.goto',
    label: 'Go to scene',
    permission: 'playback',
    allowedOn: ['PRESENTATION'],
    needs: 'film',
    async run({ index }) {
      const total = film()!.current()?.total || 0;
      const i = Number(index);
      if (!Number.isFinite(i) || i < 0 || (total && i >= total)) return { ok: false, say: `This film has ${total} scenes.`, state: 'error' };
      film()!.goto(i);
      return { ok: true, say: `Scene ${i + 1}.`, state: 'working', did: `Film: go to scene ${i + 1}` };
    },
  },
  {
    id: 'film.explain',
    label: 'Explain this scene',
    permission: 'read',
    allowedOn: ['PRESENTATION'],
    needs: 'film',
    async run() {
      const s = film()!.current() || assistantBus.lastScene;
      if (!s) return { ok: false, say: 'The film hasn’t started yet.', state: 'thinking' };
      const ev = s.evidence ? ` On screen this is marked “${s.evidence}”.` : '';
      return {
        ok: true,
        say: `Scene ${s.index + 1} of ${s.total}: ${s.title}.${ev} ${s.text}`,
        state: 'explaining',
        did: `Read scene ${s.index + 1} from the film plan`,
        source: 'Film plan',
        holdFilm: true,
        chips: [
          { label: 'Resume film', action: 'film.play' },
          { label: 'Next scene', action: 'film.next' },
        ],
      };
    },
  },
  {
    id: 'ask',
    label: 'Answer a question',
    permission: 'read',
    allowedOn: 'any',
    async run({ question }) {
      const q = String(question || '').trim();
      const local = answerFromKnowledge(q);
      const ctx = bridge().getContext();
      const aboutCompany = ctx.company && new RegExp(`\\b(${escapeRe(ctx.company.name.split(' ')[0])}|our|we|us|my company|this company)\\b`, 'i').test(q);
      if (local && !aboutCompany) {
        return { ok: true, say: local.answer, state: 'explaining', source: local.source, did: `Answered from ${local.source}`, chips: local.next?.map((n) => ({ label: n.label, action: n.action, args: n.args })) };
      }
      if (ctx.company && ctx.confirmed && ctx.sessionId) {
        try {
          const r = await visitorApi.askQuestion(ctx.sessionId, ctx.company.id, q, ctx.domainId);
          const note = r.uncertainty_note ? ` (${r.uncertainty_note})` : '';
          return { ok: true, say: `${r.answer}${note}`, state: 'explaining', source: 'Grounded Q&A for this session', did: 'Asked the grounded Q&A service (POST /qa)' };
        } catch {
          return { ok: false, say: 'The question service didn’t answer just now. You can ask the team at the stand.', state: 'error', did: 'POST /qa failed' };
        }
      }
      if (local) return { ok: true, say: local.answer, state: 'explaining', source: local.source, did: `Answered from ${local.source}` };
      return {
        ok: false,
        say: 'I can answer about NEBULA and ECI now. Once you choose your organisation, I can answer about it too.',
        state: 'thinking',
        chips: [
          { label: `Find “${q.slice(0, 24)}”`, action: 'company.lookup', args: { query: q } },
          { label: 'What is ECI?', action: 'ask', args: { question: 'What is ECI?' } },
        ],
      };
    },
  },
  {
    id: 'engagement.open',
    label: 'What could ECI do for us',
    permission: 'navigate',
    allowedOn: 'any',
    needs: 'company',
    async run() {
      bridge().go('ENGAGEMENT');
      return { ok: true, say: 'Here’s where ECI could start for your organisation.', state: 'explaining', did: 'Opened the engagement screen' };
    },
  },
  {
    id: 'contact.open',
    label: 'Talk to the team',
    permission: 'navigate',
    allowedOn: 'any',
    async run() {
      if (bridge().getContext().company) {
        bridge().go('LEAD_CAPTURE');
        return { ok: true, say: 'Leave your details and the team will follow up. Nothing is sent until you submit.', state: 'explaining', did: 'Opened the follow-up form' };
      }
      return { ok: true, say: `You can reach the team at ${NEBULA.email} or ${NEBULA.phone}. Choose your organisation first if you’d like a tailored follow-up.`, state: 'explaining', source: 'NEBULA KnowLab website' };
    },
  },
  {
    id: 'feedback.submit',
    label: 'Send feedback',
    permission: 'submit',
    allowedOn: 'any',
    needs: 'session',
    // star ratings are no longer collected: the visitor leaves their details in the contact form after the film
    async run() {
      return { ok: true, say: 'Thank you. After the presentation you can leave your details in the contact form, and our team will follow up.', state: 'explaining', did: 'Pointed to the contact form (ratings are not collected)' };
    },
  },
];

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const REGISTRY = new Map(ACTIONS.map((a) => [a.id, a]));

export function listActions() {
  return ACTIONS.map(({ id, label, permission, allowedOn, needs }) => ({ id, label, permission, allowedOn, needs }));
}

/** Can this action run right now? Returns a reason when it cannot. */
export function checkAction(id: string): string | null {
  const a = REGISTRY.get(id);
  if (!a) return 'unknown action';
  const b = assistantBus.getBridge();
  if (!b) return 'app not ready';
  const ctx = b.getContext();
  if (a.allowedOn !== 'any' && !a.allowedOn.includes(ctx.step)) return 'not on this screen';
  if (a.needs === 'film' && !assistantBus.getFilm()) return 'no film is playing';
  if (a.needs === 'company' && !ctx.company) return 'no organisation chosen yet';
  if (a.needs === 'session' && !ctx.sessionId) return 'no visitor session';
  return null;
}

const WHY: Record<string, string> = {
  'not on this screen': 'I can do that from the right screen.',
  'no film is playing': 'That works once your film is playing.',
  'no organisation chosen yet': 'Let’s find your organisation first.',
  'no visitor session': 'The visitor session isn’t ready yet.',
};

/** Run an action on the visitor's request. */
export async function runAction(id: string, args: Record<string, unknown> = {}): Promise<ActionResult & { id: string }> {
  const reason = checkAction(id);
  if (reason) {
    const chips: Chip[] = reason === 'no organisation chosen yet' ? [{ label: 'Scan my badge', action: 'identify.camera' }, { label: 'Search', action: 'navigate.search' }] : [];
    return { id, ok: false, say: WHY[reason] || 'I can’t do that here.', state: 'thinking', chips };
  }
  try {
    const r = await REGISTRY.get(id)!.run(args as Record<string, any>);
    return { id, ...r };
  } catch (err) {
    console.warn('[Neb] action failed', id, err);
    return { id, ok: false, say: 'Something went wrong there. You can use the buttons on screen.', state: 'error', did: `${id} failed` };
  }
}
