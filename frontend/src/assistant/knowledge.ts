/**
 * Neb's answers about NEBULA KnowLab and ECI.
 *
 * Every sentence is built from src/content/nebulaContent.ts, which quotes the official site export and the
 * official ECI repository. When those sources do not cover a question, Neb says so instead of guessing.
 * Company questions go to the backend's grounded /qa endpoint (see actions.ts), never here.
 */
import { NEBULA, PHASES, TRANSFORMATION_INTRO, ECI } from '../content/nebulaContent';
import { MASCOT_NAME } from '../mascot/neb';

export interface KnowledgeAnswer {
  answer: string;
  source: string;
  /** suggested follow-up action ids */
  next?: { label: string; action: string; args?: Record<string, unknown> }[];
}

const has = (q: string, ...words: (string | RegExp)[]) =>
  words.some((w) => (typeof w === 'string' ? q.includes(w) : w.test(q)));

const SITE = 'NEBULA KnowLab website';
const REPO = 'ECI repository';

export function answerFromKnowledge(raw: string): KnowledgeAnswer | null {
  const q = ` ${raw.toLowerCase().replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ')} `;

  if (has(q, /\b(who|what) are you\b/, 'your name', 'who is neb', 'what is neb')) {
    return {
      answer: `I'm ${MASCOT_NAME}, NEBULA KnowLab's guide at this stand. I can find your organisation, play its film, explain each scene, and answer questions about NEBULA and ECI.`,
      source: 'Neb',
      next: [{ label: 'Find my organisation', action: 'identify.camera' }],
    };
  }
  if (has(q, ' eci stand', 'stands for', 'full form', 'acronym')) {
    return {
      answer: `ECI stands for ${ECI.name}, as the official ECI product names itself. In practice it is ${ECI.tagline.charAt(0).toLowerCase()}${ECI.tagline.slice(1)}`,
      source: REPO,
    };
  }
  if (has(q, 'price', 'cost', 'pricing', 'how much', 'fee')) {
    return {
      answer: `Pricing isn't in the material I have. The team can talk it through with you: ${NEBULA.email} or ${NEBULA.phone}.`,
      source: SITE,
      next: [{ label: 'Talk to the team', action: 'contact.open' }],
    };
  }
  const phaseNum = q.match(/phase\s*(zero|one|two|three|four|five|six|\d)/);
  if (phaseNum) {
    const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six'];
    const n = /\d/.test(phaseNum[1]) ? Number(phaseNum[1]) : words.indexOf(phaseNum[1]);
    const ph = PHASES[n];
    if (ph) {
      return {
        answer: `Phase ${ph.n}, ${ph.label}: ${ph.title}. ${ph.text}${n === 0 ? ` ${NEBULA.closing}` : ''}`,
        source: SITE,
      };
    }
  }
  if (has(q, 'orion', 'voice assistant', 'hands-free', 'hands free')) {
    const s = ECI.sections.find((x) => x.id === 'ORION')!;
    return { answer: `${ECI.orionIntro} ${s.text}`, source: REPO, next: [{ label: 'Discover ECI', action: 'navigate.eci' }] };
  }
  if (has(q, ' eci ', 'workbench', 'the product')) {
    const s = ECI.sections.map((x) => `${x.id}: ${x.text}`).join(' ');
    return {
      answer: `ECI, the ${ECI.name}, is ${ECI.tagline.charAt(0).toLowerCase()}${ECI.tagline.slice(1)} It has four sections. ${s}`,
      source: REPO,
      next: [{ label: 'Play the ECI film', action: 'navigate.eci' }],
    };
  }
  if (has(q, 'phases', 'roadmap', 'journey', 'how do you start', 'where do we start', 'how does it work', 'transformation', 'process')) {
    return {
      answer: `${TRANSFORMATION_INTRO} ${PHASES.map((p) => `${p.n}, ${p.label}`).join('; ')}. ${NEBULA.closing}`,
      source: SITE,
    };
  }
  if (has(q, 'course', 'training', 'train', 'upskill', 'learn', 'catalogue', 'module')) {
    const t = NEBULA.tracks[0];
    const cat = NEBULA.catalogue.map((c) => `${c.value} ${c.label}`).join(', ');
    return {
      answer: `${t.title}: ${t.tagline} The catalogue has ${cat}, across ${NEBULA.courseCategories.slice(0, 4).join(', ')} and more.`,
      source: SITE,
    };
  }
  if (has(q, 'what do you teach', 'domains', 'robotics', 'physical ai', 'digital twin', 'automation')) {
    return { answer: `NEBULA works across ${NEBULA.domains.join(', ')}.`, source: SITE };
  }
  if (has(q, 'industr', 'sector', 'which companies', 'who do you work with')) {
    return {
      answer: `NEBULA's material covers ${NEBULA.industries.length} industries, including ${NEBULA.industries.slice(0, 4).join(', ')}. You can watch a film for each one.`,
      source: SITE,
      next: [{ label: 'Explore industries', action: 'navigate.industries' }],
    };
  }
  if (has(q, 'where', 'location', 'address', 'office', 'based')) {
    return { answer: `NEBULA KnowLab is at ${NEBULA.location}. Online: ${NEBULA.web}.`, source: SITE };
  }
  if (has(q, 'contact', 'email', 'phone', 'call', 'reach', 'talk to')) {
    return {
      answer: `You can reach the team at ${NEBULA.email} or ${NEBULA.phone}.`,
      source: SITE,
      next: [{ label: 'Leave your details', action: 'contact.open' }],
    };
  }
  if (has(q, 'event', 'workshop', 'what have you done', 'recent')) {
    const ev = NEBULA.events.slice(0, 3).map((e) => `${e.title} (${e.date})`).join('; ');
    return { answer: `Recent from NEBULA: ${ev}.`, source: SITE, next: [{ label: 'Watch the introduction', action: 'navigate.about' }] };
  }
  if (has(q, 'damodaran', 'inspiration', 'founder')) {
    const i = NEBULA.inspiration;
    return { answer: `${i.name}, ${i.role}. "${i.quote}" ${i.carry}`, source: SITE };
  }
  if (has(q, 'nebula', 'who are they', 'your company', 'what do you do', 'what does nebula')) {
    return {
      answer: `${NEBULA.enterpriseIntro}`,
      source: SITE,
      next: [{ label: 'Watch the introduction', action: 'navigate.about' }],
    };
  }
  return null;
}
