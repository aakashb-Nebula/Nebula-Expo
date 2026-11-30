/**
 * Turns what the visitor typed or said into one registry action. Rule-based and predictable on purpose:
 * anything it does not recognise becomes a question (`ask`), never an action.
 */
import type { JourneyStep } from '../types/visitor';
import { matchIndustry } from './actions';

export interface Intent {
  action: string;
  args?: Record<string, unknown>;
  farewell?: boolean;
}

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

export function parseIntent(raw: string, step: JourneyStep): Intent {
  const text = raw.trim().replace(/\s+/g, ' ');
  const q = text.toLowerCase().replace(/[!.]+$/g, '');
  const inFilm = step === 'PRESENTATION';

  if (/^(bye|goodbye|good bye|see you|thanks?,? bye|that'?s all|i'?m done)\b/.test(q)) return { action: 'contact.open', farewell: true };

  // presentation control
  if (inFilm) {
    if (/^(pause|stop|hold on|wait)\b/.test(q)) return { action: 'film.pause' };
    if (/^(resume|continue|play|carry on|go on|keep going)\b/.test(q)) return { action: 'film.play' };
    if (/^(next|skip|forward)\b|next scene/.test(q)) return { action: 'film.next' };
    if (/^(previous|back|go back|rewind)\b|previous scene|last scene/.test(q)) return { action: 'film.prev' };
    if (/^(restart|replay|start again|from the (top|start|beginning))\b/.test(q)) return { action: 'film.restart' };
    const sc = q.match(/(?:go to |show )?scene (\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)/);
    if (sc) return { action: 'film.goto', args: { index: (Number(sc[1]) || NUM[sc[1]]) - 1 } };
    if (/(explain|what('?s| is) (this|happening|that)|what am i (looking at|seeing)|what does this (scene|mean)|tell me about this)/.test(q))
      return { action: 'film.explain' };
  }

  // confirmation
  if (step === 'COMPANY_CONFIRM' && /^(yes|yeah|yep|confirm|correct|that'?s (us|right|correct|it|my company)|right|play (it|the film)|go ahead)\b/.test(q))
    return { action: 'company.confirm' };

  // navigation
  if (/^(home|go home|main menu|start over|back to (the )?(start|home))\b/.test(q)) return { action: 'navigate.home' };
  if (/(scan|camera|badge|business card|visiting card)/.test(q) && !/\?$/.test(q)) return { action: 'identify.camera' };
  if (/^(open )?(search|type)( screen| it)?$|^search (for )?(my|our) (company|organi[sz]ation)$/.test(q)) return { action: 'navigate.search' };
  if (/^(say|speak|voice)\b|by voice/.test(q)) return { action: 'identify.voice' };
  if (/(show|open|play|watch|take me to|start) .*(about|intro).*nebula|^about nebula|nebula (intro|introduction|film)/.test(q)) return { action: 'navigate.about' };
  if (/(show|open|play|watch|discover|take me to) .*\beci\b|^discover eci|eci (film|video)/.test(q)) return { action: 'navigate.eci' };
  if (/(industr(y|ies)|domain|sector)/.test(q) && /(show|open|play|watch|explore|see|take me)/.test(q)) {
    const d = matchIndustry(q);
    return d ? { action: 'industry.open', args: { id: d.id } } : { action: 'navigate.industries' };
  }
  if (/\b(play|show|watch|open)\b.*\b(film|video)s?\b/.test(q)) {
    const d = matchIndustry(q);
    if (d) return { action: 'industry.open', args: { id: d.id } };
  }
  if (/(talk to (someone|a person|sales|the team)|follow.?up|book (a )?(meeting|call|visit)|leave my details|get in touch)/.test(q)) return { action: 'contact.open' };
  if (/(what could eci do for us|how (can|could) (eci|you) help us|next steps for us)/.test(q)) return { action: 'engagement.open' };

  // company lookup: explicit phrasing only
  const m = text.match(/^(?:i'?m from|i am from|i work (?:at|for|with)|we are|we're|my company is|our company is|my organi[sz]ation is|find|look up|lookup|search for|search)\s+(.+?)[.?!]*$/i);
  if (m && m[1].length >= 2 && !/^(my|our) company$/i.test(m[1])) return { action: 'company.lookup', args: { query: m[1].replace(/^(the)\s+/i, '') } };

  return { action: 'ask', args: { question: text } };
}
