/**
 * NEB — NEBULA KnowLab's guide robot.
 *
 * One pure Canvas2D renderer used everywhere the character appears: the on-screen assistant (NebulaMascot.tsx)
 * and the canvas company films (film/cinema/eciUI.ts → mascot()). Nothing here is stock art: the character is
 * drawn in code. The official NEBULA emblem (public/nebula/emblem-badge.png, cropped from the official
 * nebula-emblem.png without resampling its proportions) sits on a white chest badge, and the orbit ring around the
 * waist echoes the emblem's rings and colours.
 *
 * Coordinates: the character is designed in a 1000-unit-tall box. (x, y) passed to drawNeb is the ground point
 * under the character; h is the on-screen height of that box.
 */

export const MASCOT_NAME = 'Neb';

export type NebState =
  | 'idle'
  | 'greeting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'explaining'
  | 'pointing'
  | 'acknowledging'
  | 'discovering'
  | 'working'
  | 'success'
  | 'error'
  | 'goodbye';

export const NEB_STATES: NebState[] = [
  'idle', 'greeting', 'listening', 'thinking', 'speaking', 'explaining', 'pointing', 'acknowledging', 'discovering', 'working', 'success', 'error', 'goodbye',
];

type HandShape = 'mitt' | 'point' | 'thumb' | 'open';
interface Hand { x: number; y: number; r: number; s: number; shape: HandShape }

export interface NebPose {
  bob: number; // body lift (units, + = up)
  lean: number; // whole-body tilt (rad)
  headTilt: number; // rad
  headTurn: number; // -1..1 (features shift)
  headNod: number; // 0..1 (head pitched down)
  eyeOpen: number; // 0..1
  eyeHappy: number; // 0..1 (morph to smiling arcs)
  eyeSize: number;
  lookX: number; // -1..1
  lookY: number; // -1..1
  browL: number; // rad, + = inner end raised (worried)
  browR: number;
  browY: number; // units, + = raised
  mouthSmile: number; // -1..1
  mouthOpen: number; // 0..1
  ringSpin: number; // ring phase (rad)
  ringGlow: number; // 0..1
  antenna: number; // 0..1 light intensity
  antennaHue: 'copper' | 'teal' | 'amber' | 'mint';
  earGlow: number;
  scan: number; // -1 = off, 0..1 scan line position
  panel: number; // 0..1 working hologram panel
  blush: number;
  hl: Hand;
  hr: Hand;
}

// ------------------------------------------------------------------ palette (from the NEBULA emblem)

export const NEB_COLORS = {
  shellHi: '#fbfaf7',
  shell: '#e7e9e7',
  shellLo: '#a9b5b9',
  teal: '#335a64',
  tealDeep: '#22404a', // derived: teal #335a64 in shadow
  plum: '#592d58',
  copper: '#a63826',
  copperHi: '#c7a699',
  visor: '#0a151a',
  eye: '#e8fbf6',
  eyeGlow: 'rgba(189, 209, 207, 0.6)',
};

// ------------------------------------------------------------------ helpers

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** blink: 0 = open, 1 = closed. Irregular ~3–5 s rhythm, deterministic in t. */
function blinkAt(t: number) {
  const period = 4.2;
  const k = Math.floor(t / period);
  const start = k * period + hash(k) * 2.2;
  const d = t - start;
  if (d < 0 || d > 0.2) {
    // occasional double blink
    if (hash(k + 0.5) > 0.7) {
      const d2 = d - 0.28;
      if (d2 >= 0 && d2 <= 0.18) return Math.sin((d2 / 0.18) * Math.PI);
    }
    return 0;
  }
  return Math.sin((d / 0.2) * Math.PI);
}

const REST_L: Hand = { x: -226, y: -286, r: 0.2, s: 1, shape: 'mitt' };
const REST_R: Hand = { x: 226, y: -286, r: -0.2, s: 1, shape: 'mitt' };

/** 0→1→1→0: raise over `up`, hold, lower over `down`; a human gesture rather than an oscillation. */
function gesture(age: number, start: number, up: number, hold: number, down: number) {
  const d = age - start;
  if (d <= 0 || d >= up + hold + down) return 0;
  if (d < up) return ease(d / up);
  if (d < up + hold) return 1;
  return 1 - ease((d - up - hold) / down);
}

/** A small nod (0 = level, 1 = lowest point): down quickly, back up more slowly, once. */
function nodAt(age: number, start: number, depth = 1) {
  const d = age - start;
  if (d <= 0 || d > 0.75) return 0;
  return depth * (d < 0.26 ? ease(d / 0.26) : 1 - ease((d - 0.26) / 0.49));
}

/** Irregular speaking beats: roughly one calm hand movement every three seconds, still in between. */
function beatAt(t: number, offset: number) {
  const period = 3.1;
  const k = Math.floor((t + offset) / period);
  const start = hash(k + offset * 7.3) * 1.3;
  const size = 0.55 + hash(k * 1.7 + offset) * 0.45;
  return gesture(t + offset - k * period, start, 0.45, 0.3, 0.75) * size;
}

/** Gaze: holds on the visitor, with a short natural glance away every few seconds (fast move, then stillness). */
function gazeAt(t: number) {
  const period = 5.2;
  const k = Math.floor(t / period);
  const start = 1.4 + hash(k + 11) * 2.2;
  const len = 0.5 + hash(k + 23) * 0.5;
  const g = gesture(t - k * period, start, 0.12, len, 0.16);
  return { x: (hash(k + 37) - 0.5) * 0.8 * g, y: (hash(k + 41) - 0.4) * 0.4 * g };
}

/** Standing at ease: breathing (about 14 a minute), blinking and natural eye movement. Nothing else moves. */
function base(t: number): NebPose {
  const breathe = Math.sin(t * 1.45);
  const gaze = gazeAt(t);
  return {
    bob: 10 + breathe * 2.4,
    lean: 0,
    headTilt: Math.sin(t * 0.31) * 0.008,
    headTurn: Math.sin(t * 0.23) * 0.04 + gaze.x * 0.12,
    headNod: 0,
    eyeOpen: 1 - blinkAt(t),
    eyeHappy: 0,
    eyeSize: 1,
    lookX: gaze.x,
    lookY: gaze.y,
    browL: 0,
    browR: 0,
    browY: 0,
    mouthSmile: 0.3,
    mouthOpen: 0,
    ringSpin: t * 0.22,
    ringGlow: 0.18,
    antenna: 0.3,
    antennaHue: 'copper',
    earGlow: 0.12,
    scan: -1,
    panel: 0,
    blush: 0,
    hl: { ...REST_L, y: REST_L.y + breathe * 1.6 },
    hr: { ...REST_R, y: REST_R.y + breathe * 1.6 },
  };
}

/** Hands travel on a slight arc, not a straight line. */
const toward = (from: Hand, to: Hand, w: number): Hand => ({
  x: lerp(from.x, to.x, w),
  y: lerp(from.y, to.y, w) - Math.sin(clamp(w) * Math.PI) * 16,
  r: lerp(from.r, to.r, w),
  s: lerp(from.s, to.s, w),
  shape: w < 0.35 ? from.shape : to.shape,
});

/**
 * Target pose for a state. `t` is the running clock, `talk` (0..1) the loudness of the voice that is audible and
 * `age` the seconds since the state began: gestures are made once and then rest, they do not repeat.
 */
export function poseFor(state: NebState, t: number, talk = 0, age = 1.1): NebPose {
  const p = base(t);
  const speakMouth = () => {
    p.mouthOpen = clamp(talk * 0.8);
    p.lookX *= 0.5; // speaks to the visitor
    p.lookY *= 0.5;
    p.browY = clamp(talk) * 3;
  };
  switch (state) {
    case 'idle':
      break;
    case 'greeting': {
      // an open hand at shoulder height, a slight turn of the palm and a nod; then back to rest
      const g = gesture(age, 0.1, 0.6, 1.3, 0.8);
      const palm = Math.sin(clamp((age - 0.7) / 1.2) * Math.PI * 2) * 0.1 * g;
      p.hr = toward(p.hr, { x: 288, y: -486, r: -0.16 + palm, s: 1, shape: 'open' }, g);
      p.headNod = nodAt(age, 0.45, 0.6);
      p.headTilt += 0.03 * g;
      p.mouthSmile = 0.5;
      p.mouthOpen = clamp(talk * 0.8);
      break;
    }
    case 'listening': {
      // turns to the visitor, stays still, and acknowledges with a slight nod now and then
      const g = ease(age / 0.5);
      p.headTurn = 0.14 * g;
      p.headTilt = 0.05 * g;
      p.lookX = 0.16 * g;
      p.lookY = 0;
      p.browY = 5 * g;
      p.headNod = nodAt(age, 0.9, 0.45) + nodAt(age % 6.5, 5.1, 0.35);
      p.earGlow = 0.12 + 0.25 * g;
      break;
    }
    case 'thinking': {
      const g = ease(age / 0.7);
      const k = Math.floor(age / 2.4);
      p.hr = toward(p.hr, { x: 96, y: -500, r: -0.7, s: 0.95, shape: 'mitt' }, g);
      p.lookX = (0.42 - (k % 3 === 2 ? 0.5 : 0)) * g;
      p.lookY = -0.42 * g;
      p.headTilt = -0.04 * g;
      p.browR = -0.04 * g;
      p.browL = 0.1 * g;
      p.mouthSmile = 0.05;
      p.ringSpin = t * 0.6;
      p.ringGlow = 0.4;
      p.antenna = 0.55;
      p.antennaHue = 'teal';
      break;
    }
    case 'speaking': {
      speakMouth();
      const l = beatAt(t, 0);
      const r = beatAt(t, 1.7);
      p.hl = toward(p.hl, { x: -214, y: -352, r: 0.42, s: 1, shape: 'mitt' }, l);
      p.hr = toward(p.hr, { x: 214, y: -356, r: -0.42, s: 1, shape: 'mitt' }, r);
      p.headNod = (l + r) * 0.12;
      p.headTilt += (l - r) * 0.012;
      break;
    }
    case 'explaining': {
      // one open hand presents, the other marks the beats of the sentence
      speakMouth();
      const g = ease(age / 0.8);
      const l = beatAt(t, 0.6);
      const r = beatAt(t, 2.2);
      p.hl = toward(p.hl, { x: -286, y: -404 - l * 22, r: 0.86, s: 1, shape: 'open' }, g);
      p.hr = toward(p.hr, { x: 206, y: -356, r: -0.45, s: 1, shape: 'mitt' }, r);
      p.headTurn = -0.12 * g + r * 0.08;
      p.lookX = -0.14 * g + (l > 0.5 ? -0.18 : 0);
      p.headNod = r * 0.14;
      break;
    }
    case 'pointing': {
      // looks at the element, points to it once, then turns back to the visitor as the hand comes down
      speakMouth();
      const g = gesture(age, 0.1, 0.7, 2.6, 0.9);
      const look = gesture(age, 0, 0.35, 1.6, 0.5);
      p.hl = toward(p.hl, { x: -300, y: -470, r: -0.95, s: 1, shape: 'point' }, g);
      p.headTurn = -0.24 * look;
      p.lookX = -0.55 * look;
      p.lookY = -0.12 * look;
      break;
    }
    case 'acknowledging': {
      speakMouth();
      p.headNod = nodAt(age, 0.15, 0.9) + nodAt(age, 0.95, 0.4);
      p.eyeHappy = 0.18 * gesture(age, 0.2, 0.3, 0.8, 0.5);
      p.mouthSmile = 0.42;
      break;
    }
    case 'discovering': {
      // attentive: reads across slowly, hands at rest
      const sweep = Math.sin(age * 0.7);
      p.lookX = sweep * 0.5;
      p.lookY = 0.04;
      p.headTurn = sweep * 0.1;
      p.browY = -2;
      p.scan = (t * 0.22) % 1;
      p.ringSpin = t * 0.5;
      p.ringGlow = 0.35;
      p.antenna = 0.5;
      p.antennaHue = 'teal';
      p.mouthSmile = 0.15;
      break;
    }
    case 'working': {
      // focused on the panel: steady hands, an occasional key, eyes moving along the lines
      const g = ease(age / 0.6);
      const kl = gesture(t % 2.3, 0.4 + hash(Math.floor(t / 2.3)) * 1.2, 0.12, 0.06, 0.2);
      const kr = gesture(t % 1.9, 0.3 + hash(Math.floor(t / 1.9) + 5) * 1.0, 0.12, 0.06, 0.2);
      p.hl = toward(p.hl, { x: -112, y: -208 - kl * 9, r: 0.14, s: 0.86, shape: 'mitt' }, g);
      p.hr = toward(p.hr, { x: 112, y: -208 - kr * 9, r: -0.14, s: 0.86, shape: 'mitt' }, g);
      p.panel = g;
      p.lookY = 0.55 * g;
      p.lookX = (((t * 0.45) % 1) - 0.5) * 0.5 * g;
      p.headNod = 0.3 * g;
      p.browL = -0.06 * g;
      p.browR = -0.06 * g;
      p.eyeOpen = Math.min(p.eyeOpen, 1 - 0.16 * g);
      p.ringSpin = t * 0.7;
      p.ringGlow = 0.4;
      p.antenna = 0.55;
      p.antennaHue = 'teal';
      p.mouthSmile = 0.12;
      break;
    }
    case 'success': {
      // a composed, positive acknowledgement: one nod, a soft smile, an open hand for a moment
      const g = gesture(age, 0.1, 0.5, 1.0, 0.8);
      p.hr = toward(p.hr, { x: 218, y: -372, r: -0.6, s: 1, shape: 'open' }, g);
      p.headNod = nodAt(age, 0.3, 0.8);
      p.eyeHappy = 0.24;
      p.mouthSmile = 0.62;
      p.mouthOpen = clamp(talk * 0.8);
      p.ringGlow = 0.35;
      p.antenna = 0.6;
      p.antennaHue = 'mint';
      break;
    }
    case 'error': {
      const g = ease(age / 0.6);
      const h = gesture(age, 0.2, 0.5, 1.6, 0.9);
      p.hl = toward(p.hl, { x: -246, y: -302, r: 0.9, s: 1, shape: 'open' }, h);
      p.hr = toward(p.hr, { x: 246, y: -302, r: -0.9, s: 1, shape: 'open' }, h);
      p.browL = 0.2 * g;
      p.browR = 0.2 * g;
      p.browY = 3;
      p.lookX *= 0.4;
      p.mouthSmile = -0.22 * g;
      p.mouthOpen = clamp(talk * 0.7);
      p.headTilt = -0.05 * g;
      p.antenna = 0.65;
      p.antennaHue = 'amber';
      break;
    }
    case 'goodbye': {
      const g = gesture(age, 0.2, 0.7, 1.1, 0.9);
      p.hr = toward(p.hr, { x: 284, y: -474, r: -0.18, s: 1, shape: 'open' }, g);
      p.headNod = nodAt(age, 0.5, 0.85);
      p.mouthSmile = 0.5;
      p.eyeHappy = 0.15;
      p.mouthOpen = clamp(talk * 0.8);
      break;
    }
  }
  return p;
}

const lerpHand = (a: Hand, b: Hand, w: number): Hand => ({
  x: lerp(a.x, b.x, w),
  y: lerp(a.y, b.y, w),
  r: lerp(a.r, b.r, w),
  s: lerp(a.s, b.s, w),
  shape: w < 0.5 ? a.shape : b.shape,
});

export function blendPose(a: NebPose, b: NebPose, w: number): NebPose {
  if (w >= 1) return b;
  if (w <= 0) return a;
  const out: any = {};
  for (const k of Object.keys(b) as (keyof NebPose)[]) {
    const va = a[k] as any;
    const vb = b[k] as any;
    if (typeof vb === 'number') out[k] = k === 'scan' ? (va < 0 || vb < 0 ? (w < 0.5 ? va : vb) : lerp(va, vb, w)) : lerp(va, vb, w);
    else if (k === 'hl' || k === 'hr') out[k] = lerpHand(va, vb, ease(w));
    else out[k] = w < 0.5 ? va : vb;
  }
  return out as NebPose;
}

/**
 * Smooth state machine for live use: each state change cross-blends from the pose being shown over ~0.6 s.
 * `talk` is the live speech level (0..1) used for lip sync.
 */
export class NebController {
  private state: NebState = 'idle';
  private prev: NebState = 'idle';
  private since = -10;
  private frozen: NebPose | null = null;
  constructor(public blendSec = 0.6) {}
  getState() {
    return this.state;
  }
  set(state: NebState, now: number) {
    if (state === this.state) return;
    // freeze what is on screen now so a change mid-blend is still continuous
    this.frozen = this.pose(now, 0);
    this.prev = this.state;
    this.state = state;
    this.since = now;
  }
  pose(now: number, talk: number): NebPose {
    const target = poseFor(this.state, now, talk, now - this.since);
    const w = ease((now - this.since) / this.blendSec);
    if (w >= 1 || !this.frozen) return target;
    return blendPose(this.frozen, target, w);
  }
  get previous() {
    return this.prev;
  }
}

// ------------------------------------------------------------------ assets

let EMBLEM: HTMLImageElement | null = null;
let emblemRequested = false;
const emblemWaiters: (() => void)[] = [];
/** Loads the official emblem used on the chest badge (once). Calls back when ready so hosts can redraw. */
export function loadNebAssets(onReady?: () => void) {
  if (EMBLEM?.complete && EMBLEM.naturalWidth) {
    onReady?.();
    return;
  }
  if (onReady) emblemWaiters.push(onReady);
  if (emblemRequested || typeof Image === 'undefined') return;
  emblemRequested = true;
  const img = new Image();
  img.onload = () => {
    EMBLEM = img;
    emblemWaiters.splice(0).forEach((f) => f());
  };
  img.src = '/nebula/emblem-badge.png';
}

// ------------------------------------------------------------------ drawing

type Ctx = CanvasRenderingContext2D;

function superellipse(ctx: Ctx, cx: number, cy: number, w: number, h: number, n = 4, topScale = 1, botScale = 1) {
  const a = w / 2;
  const b = h / 2;
  const N = 72;
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * Math.PI * 2;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const y = Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * b;
    const k = lerp(topScale, botScale, (y + b) / (2 * b));
    const x = Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * a * k;
    if (i === 0) ctx.moveTo(cx + x, cy + y);
    else ctx.lineTo(cx + x, cy + y);
  }
  ctx.closePath();
}

/** Pearl shell shading inside the current path: base gradient, key light, rim light, occlusion. */
function shadeShell(ctx: Ctx, cx: number, cy: number, w: number, h: number, opts: { rim?: number } = {}) {
  ctx.save();
  ctx.clip();
  const g = ctx.createLinearGradient(cx - w * 0.5, cy - h * 0.5, cx + w * 0.45, cy + h * 0.55);
  g.addColorStop(0, NEB_COLORS.shellHi);
  g.addColorStop(0.45, NEB_COLORS.shell);
  g.addColorStop(1, NEB_COLORS.shellLo);
  ctx.fillStyle = g;
  ctx.fillRect(cx - w, cy - h, w * 2, h * 2);
  // key light
  const k = ctx.createRadialGradient(cx - w * 0.22, cy - h * 0.3, 0, cx - w * 0.22, cy - h * 0.3, Math.max(w, h) * 0.55);
  k.addColorStop(0, 'rgba(255,255,255,0.85)');
  k.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = k;
  ctx.fillRect(cx - w, cy - h, w * 2, h * 2);
  // occlusion at the bottom
  const o = ctx.createLinearGradient(0, cy + h * 0.1, 0, cy + h * 0.55);
  o.addColorStop(0, 'rgba(40,55,60,0)');
  o.addColorStop(1, 'rgba(40,55,60,0.38)');
  ctx.fillStyle = o;
  ctx.fillRect(cx - w, cy - h, w * 2, h * 2);
  // warm rim light from the right (matches the dark-warm stage glow)
  const r = ctx.createLinearGradient(cx + w * 0.28, 0, cx + w * 0.52, 0);
  r.addColorStop(0, 'rgba(199,166,153,0)');
  r.addColorStop(1, `rgba(199,166,153,${0.32 * (opts.rim ?? 1)})`);
  ctx.fillStyle = r;
  ctx.fillRect(cx - w, cy - h, w * 2, h * 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(20,34,40,0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();
}

function capsule(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, r: number) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.arc(x1, y1, r, a + Math.PI / 2, a - Math.PI / 2);
  ctx.arc(x2, y2, r, a - Math.PI / 2, a + Math.PI / 2);
  ctx.closePath();
}

function drawHand(ctx: Ctx, hand: Hand, mirror: boolean) {
  ctx.save();
  ctx.translate(hand.x, hand.y);
  ctx.rotate(hand.r);
  ctx.scale((mirror ? -1 : 1) * hand.s, hand.s);
  // soft cast shadow
  ctx.save();
  ctx.translate(10, 14);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(0, -6, 46, 56, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const shell = (draw: () => void, cx: number, cy: number, w: number, h: number) => {
    draw();
    shadeShell(ctx, cx, cy, w, h, { rim: 0.7 });
  };
  switch (hand.shape) {
    case 'point':
      shell(() => capsule(ctx, 10, -48, 10, -128, 15), 10, -88, 34, 110);
      shell(() => {
        ctx.beginPath();
        ctx.ellipse(0, -14, 44, 46, 0, 0, Math.PI * 2);
      }, 0, -14, 90, 92);
      break;
    case 'thumb':
      shell(() => capsule(ctx, -30, -40, -30, -104, 17), -30, -72, 36, 100);
      shell(() => {
        ctx.beginPath();
        ctx.ellipse(6, -10, 46, 48, 0, 0, Math.PI * 2);
      }, 6, -10, 92, 96);
      // knuckle line
      ctx.strokeStyle = 'rgba(40,60,66,0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-10, -22);
      ctx.quadraticCurveTo(14, -30, 40, -22);
      ctx.stroke();
      break;
    case 'open':
      for (const [fx, fr] of [[-28, -0.28], [0, -0.05], [28, 0.2]] as const) {
        const ex = fx + Math.sin(fr) * 70;
        const ey = -60 - Math.cos(fr) * 70;
        shell(() => capsule(ctx, fx, -50, ex, ey, 14), (fx + ex) / 2, (ey - 50) / 2, 40, 90);
      }
      shell(() => capsule(ctx, -42, -10, -78, -48, 14), -60, -30, 70, 60);
      shell(() => {
        ctx.beginPath();
        ctx.ellipse(0, -12, 46, 44, 0, 0, Math.PI * 2);
      }, 0, -12, 92, 88);
      break;
    default:
      shell(() => {
        ctx.beginPath();
        ctx.ellipse(-40, -8, 17, 30, -0.45, 0, Math.PI * 2);
      }, -40, -8, 36, 60);
      shell(() => {
        ctx.beginPath();
        ctx.ellipse(4, -18, 44, 54, 0, 0, Math.PI * 2);
      }, 4, -18, 88, 108);
  }
  // teal cuff
  ctx.beginPath();
  ctx.ellipse(0, 36, 34, 13, 0, 0, Math.PI * 2);
  const cg = ctx.createLinearGradient(-34, 0, 34, 0);
  cg.addColorStop(0, '#3f6874');
  cg.addColorStop(1, NEB_COLORS.tealDeep);
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(199,166,153,0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(0, 36, 34, 13, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  ctx.restore();
}

function ringPath(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, tilt: number, from: number, to: number) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, tilt, from, to);
}

/** The waist orbit ring, drawn in two halves so the body sits inside it. */
function drawRing(ctx: Ctx, p: NebPose, half: 'back' | 'front', cy: number) {
  const rx = 268;
  const ry = 62;
  const tilt = -0.1;
  const from = half === 'back' ? Math.PI : 0;
  const to = half === 'back' ? Math.PI * 2 : Math.PI;
  const g = ctx.createLinearGradient(-rx, 0, rx, 0);
  g.addColorStop(0, NEB_COLORS.teal);
  g.addColorStop(0.45, NEB_COLORS.plum);
  g.addColorStop(0.8, NEB_COLORS.copper);
  g.addColorStop(1, NEB_COLORS.teal);
  ctx.save();
  ctx.globalAlpha *= half === 'back' ? 0.55 : 1;
  ctx.lineCap = 'round';
  ringPath(ctx, 0, cy, rx, ry, tilt, from, to);
  ctx.strokeStyle = g;
  ctx.lineWidth = half === 'back' ? 9 : 12;
  ctx.stroke();
  // fine highlight on the front half
  if (half === 'front') {
    ringPath(ctx, 0, cy - 3, rx, ry, tilt, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  // the travelling node
  const ang = p.ringSpin % (Math.PI * 2);
  const a = ang < 0 ? ang + Math.PI * 2 : ang;
  const onFront = a < Math.PI;
  if ((half === 'front') === onFront) {
    const cx0 = Math.cos(a) * rx;
    const cy0 = Math.sin(a) * ry;
    const nx = cx0 * Math.cos(tilt) - cy0 * Math.sin(tilt);
    const ny = cy + cx0 * Math.sin(tilt) + cy0 * Math.cos(tilt);
    const r = 11 + p.ringGlow * 4;
    const glow = ctx.createRadialGradient(nx, ny, 0, nx, ny, r * 3.2);
    glow.addColorStop(0, `rgba(199,166,153,${0.55 * p.ringGlow + 0.2})`);
    glow.addColorStop(1, 'rgba(199,166,153,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(nx - r * 4, ny - r * 4, r * 8, r * 8);
    ctx.fillStyle = onFront ? '#c9c1be' : '#7a232e';
    ctx.beginPath();
    ctx.arc(nx, ny, r * (onFront ? 1 : 0.8), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawEye(ctx: Ctx, ex: number, ey: number, p: NebPose, side: -1 | 1) {
  const w = 58 * p.eyeSize;
  const h = 86 * p.eyeSize;
  const open = clamp(p.eyeOpen);
  ctx.save();
  ctx.shadowColor = NEB_COLORS.eyeGlow;
  ctx.shadowBlur = 26;
  ctx.fillStyle = NEB_COLORS.eye;
  ctx.strokeStyle = NEB_COLORS.eye;
  if (p.eyeHappy > 0.5) {
    // smiling arcs
    const k = (p.eyeHappy - 0.5) * 2;
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - w * 0.55, ey + 10);
    ctx.quadraticCurveTo(ex, ey - 44 * k - 6, ex + w * 0.55, ey + 10);
    ctx.stroke();
  } else {
    const squash = 1 - p.eyeHappy * 1.2;
    const hh = Math.max(7, h * open * Math.max(0.3, squash));
    const rr = Math.min(w / 2, hh / 2);
    ctx.beginPath();
    ctx.roundRect(ex - w / 2, ey - hh / 2, w, hh, rr);
    ctx.fill();
    if (open > 0.4) {
      // catch-light shows where the eye is looking
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(29,59,67,0.85)';
      const px = ex + p.lookX * 9;
      const py = ey + p.lookY * 14;
      ctx.beginPath();
      ctx.ellipse(px, py, 15 * p.eyeSize, Math.min(22, hh * 0.28) * p.eyeSize, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.arc(px - 6 + side * 1, py - 8, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function antennaColor(h: NebPose['antennaHue']) {
  return h === 'teal' ? [189, 209, 207] : h === 'amber' ? [199, 166, 153] : h === 'mint' ? [189, 209, 207] : [166, 56, 38];
}

export interface DrawNebOptions {
  alpha?: number;
  flip?: boolean;
  /** draw only the head (for compact avatars) */
  headOnly?: boolean;
  shadow?: boolean;
}

/** Draws Neb with its ground point at (x, y) and the 1000-unit design box scaled to h pixels. */
export function drawNeb(ctx: Ctx, x: number, y: number, h: number, p: NebPose, o: DrawNebOptions = {}) {
  const a = o.alpha ?? 1;
  if (a <= 0.001) return;
  if (!EMBLEM) loadNebAssets();
  const u = h / 1000;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(x, y);
  ctx.scale(o.flip ? -u : u, u);

  const lift = p.bob;
  // ground shadow
  if (o.shadow !== false && !o.headOnly) {
    const k = 1 - clamp(lift / 120, 0, 0.5);
    ctx.save();
    ctx.scale(1, 0.18);
    const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, 230 * k);
    sg.addColorStop(0, 'rgba(0,0,0,0.5)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(-260, -260, 520, 520);
    ctx.restore();
  }

  if (o.headOnly) {
    // centre the head in the box
    ctx.translate(0, 700);
  }

  ctx.translate(0, -lift);
  ctx.rotate(p.lean);

  if (!o.headOnly) {
    // hover emitter glow (soft, not neon)
    const eg = ctx.createRadialGradient(0, -150, 0, 0, -150, 120);
    eg.addColorStop(0, 'rgba(189,209,207,0.30)');
    eg.addColorStop(1, 'rgba(189,209,207,0)');
    ctx.fillStyle = eg;
    ctx.fillRect(-140, -280, 280, 260);

    drawRing(ctx, p, 'back', -262);

    // hands behind the body when they are low and close in? keep them in front for readability
    // emitter cap
    ctx.beginPath();
    ctx.ellipse(0, -172, 72, 26, 0, 0, Math.PI * 2);
    ctx.fillStyle = NEB_COLORS.tealDeep;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -166, 40, 11, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(189,209,207,0.75)';
    ctx.fill();

    // torso pod (wider at the shoulders)
    superellipse(ctx, 0, -335, 372, 330, 3.2, 1, 0.72);
    shadeShell(ctx, 0, -335, 372, 330);
    // teal waist band
    ctx.save();
    superellipse(ctx, 0, -335, 372, 330, 3.2, 1, 0.72);
    ctx.clip();
    const wb = ctx.createLinearGradient(0, -230, 0, -195);
    wb.addColorStop(0, '#3f6874');
    wb.addColorStop(1, NEB_COLORS.tealDeep);
    ctx.fillStyle = wb;
    ctx.fillRect(-200, -232, 400, 70);
    ctx.fillStyle = 'rgba(199,166,153,0.8)';
    ctx.fillRect(-200, -234, 400, 4);
    ctx.restore();

    // chest badge: white disc with the official emblem
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, -352, 80, 0, Math.PI * 2);
    ctx.fillStyle = NEB_COLORS.tealDeep;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -352, 72, 0, Math.PI * 2);
    const bg = ctx.createRadialGradient(-20, -375, 4, 0, -352, 76);
    bg.addColorStop(0, '#ffffff');
    bg.addColorStop(1, '#eef1f1');
    ctx.fillStyle = bg;
    ctx.fill();
    if (EMBLEM) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, -352, 70, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(EMBLEM, -58, -410, 116, 116);
      ctx.restore();
    }
    // glass sheen over the badge
    ctx.beginPath();
    ctx.ellipse(-18, -386, 44, 20, -0.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();
    ctx.restore();

    drawRing(ctx, p, 'front', -262);

    // working hologram panel (in front of the body)
    if (p.panel > 0.01) {
      ctx.save();
      ctx.globalAlpha *= p.panel * 0.9;
      ctx.translate(0, -215);
      ctx.beginPath();
      ctx.roundRect(-150, -26, 300, 52, 12);
      ctx.fillStyle = 'rgba(47,95,107,0.42)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(189,209,207,0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(201,193,190,0.7)';
      for (let i = 0; i < 3; i++) {
        const lw = 70 + ((i * 53) % 90);
        ctx.fillRect(-130, -14 + i * 12, lw, 4);
      }
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------- head
  ctx.save();
  ctx.translate(0, -498);
  ctx.rotate(p.headTilt);
  ctx.translate(0, 498 + p.headNod * 12);

  // neck
  ctx.beginPath();
  ctx.ellipse(0, -500, 62, 22, 0, 0, Math.PI * 2);
  ctx.fillStyle = NEB_COLORS.tealDeep;
  ctx.fill();

  const turn = p.headTurn;
  const hx = turn * 10;
  // antenna
  ctx.strokeStyle = NEB_COLORS.tealDeep;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hx + 30, -852);
  ctx.quadraticCurveTo(hx + 40, -905, hx + 62, -930);
  ctx.stroke();
  const [ar, ag, ab] = antennaColor(p.antennaHue);
  const al = clamp(p.antenna);
  const aglow = ctx.createRadialGradient(hx + 64, -934, 0, hx + 64, -934, 60);
  aglow.addColorStop(0, `rgba(${ar},${ag},${ab},${0.55 * al})`);
  aglow.addColorStop(1, `rgba(${ar},${ag},${ab},0)`);
  ctx.fillStyle = aglow;
  ctx.fillRect(hx, -1000, 130, 130);
  ctx.beginPath();
  ctx.arc(hx + 64, -934, 19, 0, Math.PI * 2);
  ctx.fillStyle = `rgb(${Math.round(lerp(150, ar, al))},${Math.round(lerp(110, ag, al))},${Math.round(lerp(95, ab, al))})`;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(hx + 58, -940, 6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fill();

  // ear pods (the far one shrinks as the head turns)
  for (const side of [-1, 1] as const) {
    const ex = side * 262 + turn * 22;
    const k = 1 - Math.max(0, side * -turn) * 0.35;
    ctx.save();
    ctx.translate(ex, -680);
    ctx.scale(k, 1);
    ctx.beginPath();
    ctx.ellipse(0, 0, 44, 62, 0, 0, Math.PI * 2);
    ctx.fillStyle = NEB_COLORS.tealDeep;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(side * 6, 0, 30, 46, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#3f6874';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(side * 6, 0, 16, 28, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(166,56,38,${0.45 + p.earGlow * 0.55})`;
    ctx.fill();
    if (p.earGlow > 0.3) {
      const eg2 = ctx.createRadialGradient(side * 6, 0, 0, side * 6, 0, 70);
      eg2.addColorStop(0, `rgba(199,166,153,${(p.earGlow - 0.3) * 0.6})`);
      eg2.addColorStop(1, 'rgba(199,166,153,0)');
      ctx.fillStyle = eg2;
      ctx.fillRect(-80, -80, 160, 160);
    }
    ctx.restore();
  }

  // head shell (squircle)
  superellipse(ctx, hx, -680, 520, 350, 4.2);
  shadeShell(ctx, hx, -680, 520, 350);
  // specular streak (glossy shell)
  ctx.save();
  superellipse(ctx, hx, -680, 520, 350, 4.2);
  ctx.clip();
  const sp = ctx.createLinearGradient(hx - 200, -850, hx - 120, -790);
  sp.addColorStop(0, 'rgba(255,255,255,0)');
  sp.addColorStop(0.5, 'rgba(255,255,255,0.75)');
  sp.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sp;
  ctx.beginPath();
  ctx.ellipse(hx - 150, -822, 120, 18, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // seam line on the brow
  ctx.strokeStyle = 'rgba(47,95,107,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(hx, -680, 250, 168, 0, Math.PI * 1.2, Math.PI * 1.8);
  ctx.stroke();

  // visor
  const vx = hx + turn * 26;
  superellipse(ctx, vx, -668, 430, 252, 4.6);
  const vg = ctx.createLinearGradient(0, -794, 0, -542);
  vg.addColorStop(0, '#13252c');
  vg.addColorStop(1, NEB_COLORS.visor);
  ctx.fillStyle = vg;
  ctx.fill();
  ctx.strokeStyle = NEB_COLORS.tealDeep;
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.save();
  superellipse(ctx, vx, -668, 430, 252, 4.6);
  ctx.clip();
  // discovering: scan line sweeps the visor
  if (p.scan >= 0) {
    const sx = vx - 215 + p.scan * 430;
    const sg = ctx.createLinearGradient(sx - 40, 0, sx + 40, 0);
    sg.addColorStop(0, 'rgba(189,209,207,0)');
    sg.addColorStop(0.5, 'rgba(189,209,207,0.35)');
    sg.addColorStop(1, 'rgba(189,209,207,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(sx - 40, -800, 80, 270);
  }
  // features follow the gaze a little
  const fx = vx + p.lookX * 18 + turn * 18;
  const fy = -676 + p.lookY * 10 + p.headNod * 16;
  // blush
  if (p.blush > 0.01) {
    for (const side of [-1, 1]) {
      const bgd = ctx.createRadialGradient(fx + side * 132, fy + 58, 0, fx + side * 132, fy + 58, 46);
      bgd.addColorStop(0, `rgba(199,166,153,${0.38 * p.blush})`);
      bgd.addColorStop(1, 'rgba(199,166,153,0)');
      ctx.fillStyle = bgd;
      ctx.fillRect(fx + side * 132 - 50, fy + 8, 100, 100);
    }
  }
  // brows
  ctx.strokeStyle = 'rgba(200,236,230,0.75)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  for (const side of [-1, 1] as const) {
    const bx = fx + side * 92;
    const by = fy - 70 - p.browY - (p.eyeSize - 1) * 40;
    const ang = (side === -1 ? p.browL : p.browR) * side * -1;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(-26, 2);
    ctx.quadraticCurveTo(0, -6, 26, 2);
    ctx.stroke();
    ctx.restore();
  }
  drawEye(ctx, fx - 92, fy, p, -1);
  drawEye(ctx, fx + 92, fy, p, 1);
  // mouth
  ctx.save();
  ctx.shadowColor = NEB_COLORS.eyeGlow;
  ctx.shadowBlur = 14;
  const mx = fx;
  const my = fy + 76;
  const mw = 44 + p.mouthSmile * 6;
  const open = clamp(p.mouthOpen);
  if (open > 0.06) {
    const mh = 10 + open * 52;
    ctx.fillStyle = NEB_COLORS.eye;
    ctx.beginPath();
    ctx.moveTo(mx - mw, my - p.mouthSmile * 4);
    ctx.quadraticCurveTo(mx, my + mh * (0.9 + Math.max(0, p.mouthSmile) * 0.3), mx + mw, my - p.mouthSmile * 4);
    ctx.quadraticCurveTo(mx, my - mh * 0.25, mx - mw, my - p.mouthSmile * 4);
    ctx.fill();
  } else {
    ctx.strokeStyle = NEB_COLORS.eye;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mx - mw * 0.8, my);
    ctx.quadraticCurveTo(mx, my + p.mouthSmile * 26, mx + mw * 0.8, my);
    ctx.stroke();
  }
  ctx.restore();
  // visor reflection
  ctx.beginPath();
  ctx.ellipse(vx - 110, -760, 120, 26, -0.18, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fill();
  ctx.restore();
  ctx.restore(); // head

  if (!o.headOnly) {
    drawHand(ctx, p.hl, false);
    drawHand(ctx, p.hr, true);
  }
  ctx.restore();
}
