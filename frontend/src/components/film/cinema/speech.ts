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
export function spokenAt(sp: SceneSpeech | undefined, what: RegExp | string, fallback: number): number {
  if (!sp || !sp.phrases.length) return fallback;
  const ix = indexOf(sp.phrases);
  if (!ix.at.length) return fallback;
  let pos = -1;
  if (typeof what === 'string') {
    const q = plain(what);
    if (q) pos = ix.text.indexOf(q);
  } else {
    const m = ix.text.match(what);
    pos = m && m.index !== undefined ? m.index : -1;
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
