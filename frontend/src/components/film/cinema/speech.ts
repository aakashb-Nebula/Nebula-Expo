/**
 * What is being said, and when: the voice model's own word times, used for captions and to place in-scene visuals
 * ("the rail lights when the narrator names the step"). No timing here is estimated.
 */
import { CaptionPhrase } from '../../../types/visitor';

export interface SceneSpeech {
  /** seconds of picture before the narration starts */
  lead: number;
  phrases: CaptionPhrase[];
}

interface Index {
  text: string; // lower-case words joined by single spaces, punctuation dropped
  at: number[]; // start time of the word at each character offset that begins a word
  offs: number[];
}

const cache = new WeakMap<CaptionPhrase[], Index>();

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9+ -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function indexOf(phrases: CaptionPhrase[]): Index {
  let ix = cache.get(phrases);
  if (!ix) {
    let text = '';
    const at: number[] = [];
    const offs: number[] = [];
    for (const p of phrases) {
      for (const w of p.words) {
        const t = plain(w.t);
        if (!t) continue;
        if (text) text += ' ';
        offs.push(text.length);
        at.push(w.s);
        text += t;
      }
    }
    ix = { text, at, offs };
    cache.set(phrases, ix);
  }
  return ix;
}

/**
 * Scene time (seconds since the scene appeared) at which the narration reaches `what`: a regular expression on the
 * spoken words (lower case, no punctuation) or a plain phrase. Returns `fallback` when it is not spoken or untimed.
 */
export function spokenAt(sp: SceneSpeech | undefined, what: RegExp | string, fallback: number, after?: number): number {
  if (!sp || !sp.phrases.length) return fallback;
  const ix = indexOf(sp.phrases);
  if (!ix.at.length) return fallback;
  // the answer never changes for a scene's words: renderers ask the same questions every frame, so each is worked
  // out once (a long scene asks dozens per frame; scanning its whole text each time cost frames on slower machines)
  const key = `${typeof what === 'string' ? 's:' + what : 'r:' + what.source + '/' + what.flags}|${after ?? ''}|${sp.lead}`;
  let memo = answers.get(ix);
  if (!memo) answers.set(ix, (memo = new Map()));
  const hit = memo.get(key);
  if (hit !== undefined) return Number.isNaN(hit) ? fallback : hit;
  const v = find(sp, ix, what, after);
  memo.set(key, v);
  return Number.isNaN(v) ? fallback : v;
}

const answers = new WeakMap<Index, Map<string, number>>();

/** the scene time of `what` (NaN when it is not in the words) */
function find(sp: SceneSpeech, ix: Index, what: RegExp | string, after?: number): number {
  const fallback = NaN;
  // `after` (scene time): only words from then on, so a word heard earlier in another sentence is not taken
  let from = 0;
  if (after !== undefined) {
    const w = ix.at.findIndex((x) => sp.lead + x >= after);
    if (w < 0) return fallback;
    from = ix.offs[w];
  }
  let pos = -1;
  if (typeof what === 'string') {
    const q = plain(what);
    if (q) pos = ix.text.indexOf(q, from);
  } else {
    const m = ix.text.slice(from).match(what);
    pos = m && m.index !== undefined ? m.index + from : -1;
  }
  if (pos < 0) return fallback;
  let i = 0;
  while (i + 1 < ix.offs.length && ix.offs[i + 1] <= pos) i++;
  return sp.lead + ix.at[i];
}

/** The caption phrase to show at narration time `at` (seconds into the audio), or null between phrases far apart. */
export function phraseAt(phrases: CaptionPhrase[], at: number): CaptionPhrase | null {
  let cur: CaptionPhrase | null = null;
  for (const p of phrases) {
    if (p.start - 0.12 <= at) cur = p;
    else break;
  }
  return cur;
}
