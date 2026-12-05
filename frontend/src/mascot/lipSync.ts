/**
 * Lip sync for Neb from the narration that is actually playing.
 *
 * The global audio manager plays every Kokoro sentence and every film narration through one HTMLAudioElement.
 * We never re-route that element (a suspended WebAudio graph would silence it). Instead the same file is fetched
 * (it is already cached / a blob URL), decoded offline into a 20 ms loudness envelope, and sampled at the element's
 * currentTime. Films decode the next narration ahead of time (primeLipSync). Only the browser's Web Speech fallback,
 * which exposes no audio, uses a procedural rhythm, and only while it is really speaking.
 */
import { globalAudioManager } from '../services/globalAudioManager';
import { backendApiUrl } from '../services/backendUrl';

const FRAME = 0.02;
const envelopes = new Map<string, Float32Array | 'pending' | 'failed'>();

async function decodeEnvelope(src: string) {
  envelopes.set(src, 'pending');
  try {
    const buf = await (await fetch(backendApiUrl(src))).arrayBuffer();
    const Ctx: typeof OfflineAudioContext | undefined =
      (window as any).OfflineAudioContext || (window as any).webkitOfflineAudioContext;
    if (!Ctx) throw new Error('no offline audio');
    const audio = await new Ctx(1, 1, 22050).decodeAudioData(buf);
    const data = audio.getChannelData(0);
    const step = Math.max(1, Math.round(audio.sampleRate * FRAME));
    const n = Math.ceil(data.length / step);
    const env = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      const end = Math.min(data.length, (i + 1) * step);
      for (let j = i * step; j < end; j++) sum += data[j] * data[j];
      env[i] = Math.sqrt(sum / Math.max(1, end - i * step));
    }
    const sorted = Array.from(env).sort((a, b) => a - b);
    const ref = sorted[Math.floor(sorted.length * 0.92)] || 1;
    for (let i = 0; i < n; i++) env[i] = Math.min(1, env[i] / ref);
    envelopes.set(src, env);
    if (envelopes.size > 40) envelopes.delete(envelopes.keys().next().value as string);
  } catch {
    envelopes.set(src, 'failed');
  }
}

/** Decode a file's loudness ahead of time so the mouth follows from its first word. */
export function primeLipSync(src: string) {
  if (src && !envelopes.has(src)) void decodeEnvelope(src);
}

/** Is any narration or spoken reply audible right now? */
export function isVoicePlaying() {
  return globalAudioManager.getState() === 'PLAYING' && !globalAudioManager.isMuteActive();
}

/** Current mouth openness 0..1 for the voice that is playing (0 when silent). */
export function speechLevel(now: number): number {
  if (!isVoicePlaying()) return 0;
  const el = globalAudioManager.getActiveAudioElement();
  // only the browser's own speech has no audio we can read: a gentle rhythm stands in while it is speaking
  if (!el || !el.src) return 0.25 + 0.5 * Math.abs(Math.sin(now * 13)) * (0.6 + 0.4 * Math.sin(now * 3.1));
  if (el.paused || el.ended) return 0;
  const env = envelopes.get(el.src);
  if (env === undefined) {
    void decodeEnvelope(el.src);
    return 0;
  }
  if (env === 'pending' || env === 'failed') return 0; // never invent mouth movement for audio that can be read
  const i = Math.floor(el.currentTime / FRAME);
  return env[Math.min(env.length - 1, Math.max(0, i))] || 0;
}
