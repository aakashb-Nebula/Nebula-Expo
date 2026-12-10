/**
 * Audio routing on a display window: every sound of this page plays through the speaker the admin chose for this
 * display (/audio page; saved by the backend, show/audio). Monitors 1-3 on Speaker A, 4-5 on Speaker B, 6 on the TV by
 * default. Each window routes only itself, so Monitor 1 and Monitor 4 play different sound at the same time on different
 * speakers, and windows sharing a speaker are mixed there by Windows.
 *
 * Every sound source of the page is covered, without changing how it plays:
 *   - <audio> / <video> and `new Audio()` (narration, phase videos, film footage): setSinkId when they start playing;
 *   - Web Audio (the film's sound engine): every AudioContext is created on the chosen device (AudioContext.setSinkId);
 *   - same-origin frames (the phase decks' narration): the same, inside the frame (adoptFrame).
 * A change of setting moves sounds that are already playing at once (no reload, no restart).
 *
 * A device is found by its name and its position among devices of the same name: Chrome gives every device another id
 * in every Chrome profile (each display window has its own), and several HDMI monitors often share one name. Names are
 * hidden until the page may use a microphone: the start scripts open the windows with --use-fake-ui-for-media-stream,
 * which grants that without a dialog. If anything fails (no setSinkId, names hidden, speaker unplugged) the window
 * plays on its default device as before and tells the admin page why; it never stops the show.
 */
import { backendApiUrl } from '../services/backendUrl';

// in every browser this runs in (Chrome); the project's TypeScript library setting predates it
declare class WeakRef<T extends object> {
  constructor(target: T);
  deref(): T | undefined;
}

export type OutputKey = 'speakerA' | 'speakerB' | 'tv';
export type Route = OutputKey | 'default';
export interface OutputDevice {
  label: string;
  /** position among the devices with this same name (0 = first) */
  n: number;
  /** the device id on the page that saved it (a hint: other Chrome profiles have other ids) */
  id: string;
}
export interface AudioRouting {
  outputs: Record<OutputKey, OutputDevice>;
  screens: Record<string, Route>;
  version: number;
}

export const OUTPUT_NAMES: Record<OutputKey, string> = { speakerA: 'Speaker A', speakerB: 'Speaker B', tv: 'TV' };
const SPECIAL = new Set(['default', 'communications']);

export const sinkSupported = (): boolean =>
  typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;

// ------------------------------------------------------------------ the page's sounds follow `sink`

let sink = ''; // '' = the default device
let onSinkError: ((e: unknown) => void) | null = null;
const media = new Set<WeakRef<HTMLMediaElement>>();
const contexts = new Set<WeakRef<AudioContext>>();
const known = new WeakSet<object>();
const patched = new WeakSet<Window>();

function remember<T extends object>(set: Set<WeakRef<T>>, x: T) {
  if (known.has(x)) return;
  known.add(x);
  set.add(new WeakRef(x));
}

function route(el: HTMLMediaElement) {
  remember(media, el);
  const cur = (el as any).sinkId ?? '';
  if (!('setSinkId' in el) || cur === sink) return;
  (el as any).setSinkId(sink).catch((e: unknown) => onSinkError?.(e));
}

function routeCtx(ctx: AudioContext) {
  remember(contexts, ctx);
  if (!('setSinkId' in ctx) || ctx.state === 'closed') return;
  const cur = (ctx as any).sinkId;
  if ((typeof cur === 'string' ? cur : '') === sink) return;
  (ctx as any).setSinkId(sink).catch((e: unknown) => onSinkError?.(e));
}

/** route every sound of this window (or of a same-origin frame's window); safe to call again */
export function install(win: Window = window) {
  if (patched.has(win)) return;
  patched.add(win);
  try {
    const W = win as any;
    const proto = W.HTMLMediaElement.prototype;
    const play = proto.play;
    proto.play = function (this: HTMLMediaElement, ...args: unknown[]) {
      try {
        route(this);
      } catch {
        /* routing never stops a sound */
      }
      return play.apply(this, args);
    };
    // media that starts by itself (the autoplay attribute) does not call play(): its play event is caught instead
    win.document.addEventListener('play', (e) => e.target instanceof W.HTMLMediaElement && route(e.target as HTMLMediaElement), true);
    win.document.querySelectorAll('audio,video').forEach((el) => route(el as HTMLMediaElement));
    for (const name of ['AudioContext', 'webkitAudioContext']) {
      const Orig = W[name];
      if (typeof Orig !== 'function') continue;
      const Routed = class extends Orig {
        constructor(...args: any[]) {
          super(...args);
          try {
            routeCtx(this as unknown as AudioContext);
          } catch {
            /* the context plays on the default device */
          }
        }
      };
      W[name] = Routed;
    }
  } catch {
    /* a window that cannot be patched keeps its default device */
  }
}

/** a same-origin frame (a phase deck) shown on a routed display: its sounds follow the window's speaker */
export function adoptFrame(win: Window | null | undefined) {
  if (!win || !patched.has(window)) return;
  try {
    install(win);
  } catch {
    /* another origin: left alone */
  }
}

function setSink(id: string) {
  sink = id;
  for (const r of media) {
    const el = r.deref();
    if (el) route(el);
    else media.delete(r);
  }
  for (const r of contexts) {
    const c = r.deref();
    if (c && c.state !== 'closed') routeCtx(c);
    else contexts.delete(r);
  }
}

// ------------------------------------------------------------------ finding the device

/** the audio outputs with their names (asks for the names once if they are hidden) */
export async function listOutputs(askForNames = true): Promise<{ devices: MediaDeviceInfo[]; labels: boolean }> {
  const md = navigator.mediaDevices;
  if (!md?.enumerateDevices) return { devices: [], labels: false };
  const outs = async () => (await md.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
  let devices = await outs();
  if (askForNames && devices.some((d) => !d.label) && md.getUserMedia) {
    // names are shown only to a page that may use a microphone; the stream is closed at once
    try {
      const s = await md.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
    } catch {
      /* no microphone or not allowed: names stay hidden */
    }
    devices = await outs();
  }
  return { devices, labels: devices.length > 0 && devices.every((d) => !!d.label) };
}

/** the real devices (not Chrome's "Default" / "Communications" entries), each with its position among equal names */
export function numbered(devices: MediaDeviceInfo[]) {
  const seen: Record<string, number> = {};
  return devices
    .filter((d) => !SPECIAL.has(d.deviceId))
    .map((d) => {
      const n = seen[d.label] ?? 0;
      seen[d.label] = n + 1;
      return { device: d, label: d.label, n, id: d.deviceId };
    });
}

export function findDevice(devices: MediaDeviceInfo[], want: OutputDevice): MediaDeviceInfo | null {
  const list = numbered(devices);
  return (list.find((x) => x.label === want.label && x.n === want.n) ?? list.find((x) => want.id && x.id === want.id))?.device ?? null;
}

export interface RouteReport {
  screen: string;
  route: Route;
  wanted: string;
  device: string;
  ok: boolean;
  error: string;
  supported: boolean;
  labels: boolean;
  version: number;
}

/** pick this display's device from the setting and move every sound of the page to it */
export async function applyRouting(cfg: AudioRouting | null | undefined, screen: string): Promise<RouteReport> {
  const r: Route = (cfg?.screens?.[screen] as Route) || 'default';
  const want = r !== 'default' ? cfg?.outputs?.[r] : undefined;
  const rep: RouteReport = {
    screen, route: r, wanted: want?.label ? `${want.label}${want.n ? ` #${want.n + 1}` : ''}` : '', device: '',
    ok: true, error: '', supported: sinkSupported(), labels: true, version: cfg?.version ?? 0,
  };
  let target = '';
  onSinkError = (e) => void report({ ...rep, ok: false, error: `Chrome refused the device: ${String((e as any)?.name || e)}` });
  try {
    if (!want || !want.label) {
      rep.device = 'Windows default device';
      if (r !== 'default') rep.error = `${OUTPUT_NAMES[r]} has no device chosen yet: the default device plays`;
    } else if (!rep.supported) {
      rep.ok = false;
      rep.error = 'This browser cannot choose a speaker (setSinkId): use Chrome';
    } else {
      const { devices, labels } = await listOutputs(true);
      rep.labels = labels;
      const d = findDevice(devices, want);
      if (d) {
        target = d.deviceId;
        rep.device = d.label;
      } else {
        rep.ok = false;
        rep.device = 'Windows default device';
        rep.error = labels
          ? `${OUTPUT_NAMES[r as OutputKey]} (${rep.wanted}) is not connected: the default device plays`
          : 'Device names are hidden from this window: start it with the start scripts (--use-fake-ui-for-media-stream)';
      }
    }
  } catch (e) {
    rep.ok = false;
    rep.error = String((e as any)?.message || e);
  }
  setSink(target);
  void report(rep);
  return rep;
}

async function report(rep: RouteReport) {
  try {
    await fetch(backendApiUrl('/api/v1/show/audio/report'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rep),
    });
  } catch {
    /* the admin page just shows no report */
  }
}

// ------------------------------------------------------------------ the test sound

/**
 * A short test sound on a device: `beeps` beeps at `freq` Hz (Monitor k beeps k times at its own pitch, so two monitors
 * played together can be told apart by ear). With no device: through this window's routing (an AudioContext created
 * here is routed like every other).
 */
export async function testTone(beeps: number, freq: number, deviceId?: string): Promise<void> {
  const C = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext;
  const ctx = new C();
  try {
    if (deviceId !== undefined && 'setSinkId' in ctx) await (ctx as any).setSinkId(deviceId === 'default' ? '' : deviceId);
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    const t0 = ctx.currentTime + 0.05;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(ctx.destination);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    o.connect(g);
    for (let i = 0; i < beeps; i++) {
      const a = t0 + i * 0.4;
      g.gain.setValueAtTime(0, a);
      g.gain.linearRampToValueAtTime(0.35, a + 0.02);
      g.gain.setValueAtTime(0.35, a + 0.22);
      g.gain.linearRampToValueAtTime(0, a + 0.26);
    }
    o.start(t0);
    o.stop(t0 + beeps * 0.4 + 0.1);
    await new Promise((res) => (o.onended = res));
  } finally {
    void ctx.close().catch(() => {});
  }
}

/** the test sound of a display: Monitor k (phase-k) beeps k times, each display at its own pitch */
export function screenTone(screen: string): { beeps: number; freq: number } {
  const order = ['phase-0', 'phase-1', 'phase-2', 'phase-3', 'phase-4', 'phase-5', 'phase-6', 'steady'];
  const i = Math.max(0, order.indexOf(screen));
  const k = Number(screen.match(/^phase-(\d)$/)?.[1] ?? 1);
  return { beeps: Math.max(1, k), freq: 440 * Math.pow(2, (i * 3) / 12) };
}
