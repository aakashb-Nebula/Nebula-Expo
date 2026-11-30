/**
 * The master journey (seven scenes): the visitor's own business as a living landscape, travelled level by level from
 * night to sunrise. Scene 1 arrives in the company's world at night and discovers its challenge; scenes 2-7 are six
 * transformation levels, each with its own light, objective and visual event, and each ends at a gateway the camera
 * travels through into the next (`gatewayCut`). The company's world (worlds.ts) is the set of every level, regraded
 * in the level's light, so the visitor recognises their own business throughout. Drawn in code: no footage.
 */
import {
  W, H, FONT, E, Pt, clamp, lerp, rgba, mix, glow, neon, circ, rr, rng, tw, txt, label, font, mw, kin, icon, chip, motes,
  fitWrap, fitSize, vn, bez, trim, along, typed,
} from './core';
import { FilmAssets, FilmPlan, Pal, SceneCtx } from './types';
import { drawWorld, threads, WorldMode } from './worlds';
import { brandSubject } from './brand';
import { eciMark, evidenceTag, ECI, composer, userMessage, toolSteps, assistantText, eciSourceChip, workingIndicator, Step, mascot, sampleDoc, DocSpec, appWindow } from './eciUI';
import { nebulaLogo } from './scenes';

type Ctx = CanvasRenderingContext2D;
type Renderer = (s: SceneCtx) => void;

// ===================================================================== the levels

export interface Level {
  name: string;
  objective: string;
  col: string; // the level's light, used for its UI
  sky: [string, string, string]; // zenith, middle, horizon
  glow: string; // horizon / sun glow
  stars: number;
  sun: number; // -1 far below the horizon ... 1 high
  fog: string;
}

/** the levels: name, objective and accent colour (the sky itself comes from the sector template's light, lv()) */
export const LEVELS: Level[] = [
  { name: 'Your world', objective: '', col: '', sky: ['#03040a', '#0a0d1d', '#1c1a33'], glow: '#6d7bb0', stars: 1, sun: -1, fog: '#151a30' },
  { name: 'Understand & establish', objective: 'Learn how the organisation works, then lay the ground', col: '#6fd0c8', sky: ['#020809', '#06191e', '#0f3c42'], glow: '#4fb8b2', stars: 0.7, sun: -0.85, fog: '#0e2a2e' },
  { name: 'Knowledge', objective: 'Turn scattered information into connected knowledge', col: '#a898ff', sky: ['#04031a', '#0f0b31', '#2b2160'], glow: '#8a76f0', stars: 1, sun: -0.65, fog: '#1b1640' },
  { name: 'Assistants', objective: 'Answer every question from approved knowledge', col: '#f2b8a6', sky: ['#08070f', '#1c1325', '#5b3346'], glow: '#e8a090', stars: 0.35, sun: -0.3, fog: '#382231' },
  { name: 'Agents', objective: 'Move work forward, with a person in control', col: '#ffa36e', sky: ['#0b0809', '#28140f', '#8c3f21'], glow: '#ff9450', stars: 0.08, sun: -0.08, fog: '#45210f' },
  { name: 'Operations', objective: 'Bring every team into one coordinated flow', col: '#a6dcc0', sky: ['#091017', '#1d3140', '#97764e'], glow: '#ffcf8f', stars: 0, sun: 0.16, fog: '#36404a' },
  { name: 'Simulation', objective: 'Explore tomorrow before committing to it', col: '#ffd68e', sky: ['#0c0a0d', '#3a2517', '#e6a24f'], glow: '#ffcf7a', stars: 0, sun: 0.4, fog: '#56381f' },
];
export const levelOf = (s: SceneCtx) => clamp(s.plan.scenes.indexOf(s.scene), 0, 6);

/**
 * Each sector template keeps its own light: one atmosphere per sector world (the plan's direction.world, chosen from
 * the sector/sub-sector mapping), held through all seven scenes; the levels differ in their accent colour and a
 * gentle lift, not in the time of day. [zenith, middle, horizon], glow, stars, sun, fog.
 */
type Amb = { sky: [string, string, string]; glow: string; stars: number; sun: number; fog: string };
const AMBIENCE: Record<string, Amb> = {
  machining: { sky: ['#07090d', '#141b24', '#3b4654'], glow: '#ffb46a', stars: 0.1, sun: -0.15, fog: '#262d36' }, // workshop steel, sodium light
  foundry: { sky: ['#0b0605', '#2a120a', '#7a3214'], glow: '#ff7a2e', stars: 0, sun: -0.1, fog: '#3d1c10' }, // molten metal
  fluid: { sky: ['#03080d', '#08202c', '#155262'], glow: '#5ec8e0', stars: 0.25, sun: -0.2, fog: '#0f2f3a' }, // water, pumps
  textile: { sky: ['#0c0a10', '#2a2133', '#8a6d78'], glow: '#f3c9a8', stars: 0.15, sun: -0.05, fog: '#3a2f3d' }, // cotton warmth, indigo
  electrical: { sky: ['#03060f', '#0b1a3a', '#1f4a8a'], glow: '#7fb6ff', stars: 0.3, sun: -0.25, fog: '#14264a' }, // electric blue
  healthcare: { sky: ['#06100f', '#12302e', '#4f8a84'], glow: '#bfeee6', stars: 0.1, sun: 0.05, fog: '#1e3e3b' }, // clean teal
  software: { sky: ['#05060d', '#121630', '#2e3a6e'], glow: '#8f9cff', stars: 0.5, sun: -0.3, fog: '#1a2040' }, // night city, screens
  enterprise: { sky: ['#06080c', '#161d27', '#45556a'], glow: '#c9d6e8', stars: 0.2, sun: -0.1, fog: '#253040' }, // offices, slate (finance, services)
  logistics: { sky: ['#05070c', '#18202e', '#6a5a48'], glow: '#ffc27a', stars: 0.2, sun: -0.05, fog: '#2c2c30' }, // yards and ports at twilight
  agri: { sky: ['#070a06', '#1d2a16', '#8a8a4a'], glow: '#f2d98a', stars: 0, sun: 0.15, fog: '#2f3a22' }, // fields, early light
  construction: { sky: ['#0a0907', '#2a241b', '#9a8360'], glow: '#ffd59a', stars: 0, sun: 0.2, fog: '#3d3527' }, // site daylight, dust (EPC, real estate)
  retail: { sky: ['#0c070b', '#2a1424', '#7a3a58'], glow: '#ffb0c8', stars: 0.1, sun: -0.1, fog: '#3a1e30' }, // shopfront warmth
  hospitality: { sky: ['#0c0806', '#2e1a10', '#9a5a2a'], glow: '#ffcf8a', stars: 0.15, sun: -0.05, fog: '#3d2616' }, // evening gold
  education: { sky: ['#05080c', '#122233', '#3a6a6a'], glow: '#bfe3c8', stars: 0.2, sun: 0, fog: '#1d3236' }, // calm campus
  agency: { sky: ['#08050e', '#22123a', '#6a2e7a'], glow: '#e59cff', stars: 0.3, sun: -0.2, fog: '#2a1840' }, // studio colour
};
const AMB_DEFAULT: Amb = { sky: ['#05060b', '#141826', '#3d4458'], glow: '#c9d0e8', stars: 0.3, sun: -0.15, fog: '#22283a' };
const levelCache = new WeakMap<object, Level[]>();
/** the level k as this sector template shows it: the sector's light, the level's accent */
function lv(plan: FilmPlan, k: number): Level {
  let arr = levelCache.get(plan);
  if (!arr) {
    const a = AMBIENCE[(plan.direction as any)?.world || ''] || AMB_DEFAULT;
    arr = LEVELS.map((L, i) => ({
      ...L,
      sky: [mix(a.sky[0], L.sky[0], 0.12), mix(a.sky[1], L.col || a.glow, 0.06 + i * 0.012), mix(a.sky[2], a.glow, i * 0.03)] as [string, string, string],
      glow: a.glow,
      stars: a.stars * (1 - i * 0.1),
      sun: a.sun + i * 0.03,
      fog: a.fog,
    }));
    levelCache.set(plan, arr);
  }
  return arr[clamp(k, 0, 6)];
}
const colOf = (k: number, pal: Pal) => (k ? LEVELS[k].col : mix(pal.brand, '#ffffff', 0.25));

/** the horizon line and the gateway every level ends at */
export const HOR = 690;
const GATE: Pt = [W / 2, HOR + 46];

// ===================================================================== the environment engine

interface Cam {
  x: number;
  y: number;
  s: number;
}

interface EnvOpts {
  cam: Cam;
  world?: WorldMode | 'none';
  worldA?: number;
  build?: number;
  wire?: number; // 0..1 crossfade from the drawn world to its blueprint
  by?: number; // where the world's ground line sits on screen
  bx?: number;
  ws?: number; // world scale
  dim?: number; // atmospheric haze over the world, 0..1
  sun?: number; // overrides the level's sun
  stars?: number;
  rays?: number;
}

let worldBuf: HTMLCanvasElement | null = null;
const buf = () => (worldBuf ||= Object.assign(document.createElement('canvas'), { width: W, height: H }));

const hintOf = (s: SceneCtx) => [s.plan.company.sub_industry, s.plan.company.industry_label].join(' ').toLowerCase();

/** a slow camera move through the level: dolly in, a little drift, and a tilt that settles on the horizon */
function camera(t: number, D: number, o: Partial<Cam> & { push?: number; drift?: number } = {}): Cam {
  const p = E.sine(clamp(t / Math.max(1, D)));
  return { x: (o.x ?? 0) + Math.sin(p * Math.PI) * (o.drift ?? 18), y: o.y ?? 0, s: (o.s ?? 1) + (o.push ?? 0.05) * p };
}

/** apply the camera to one layer: depth 0 = infinitely far (sky), 1 = the world */
function layer(ctx: Ctx, cam: Cam, depth: number) {
  ctx.translate(W / 2 + cam.x * depth, HOR + cam.y * depth);
  const k = 1 + (cam.s - 1) * depth;
  ctx.scale(k, k);
  ctx.translate(-W / 2, -HOR);
}

/** where a point of the world lands on screen (for labels that sit in the picture) */
function worldToScreen(p: Pt, cam: Cam, o: EnvOpts): Pt {
  const ws = o.ws ?? 0.9;
  const by = o.by ?? 900;
  const bx = o.bx ?? 0;
  const x = W / 2 + bx + (p[0] - W / 2) * ws;
  const y = by + (p[1] - 860) * ws;
  const k = cam.s;
  return [W / 2 + cam.x + (x - W / 2) * k, HOR + cam.y + (y - HOR) * k];
}

function sky(ctx: Ctx, L: Level, t: number, cam: Cam, o: EnvOpts, seed: number) {
  const sun = o.sun ?? L.sun;
  ctx.save();
  layer(ctx, cam, 0.25);
  const g = ctx.createLinearGradient(0, -260, 0, HOR + 10);
  g.addColorStop(0, L.sky[0]);
  g.addColorStop(0.58, L.sky[1]);
  g.addColorStop(1, mix(L.sky[2], L.glow, clamp(sun + 0.4) * 0.35));
  ctx.fillStyle = g;
  ctx.fillRect(-400, -500, W + 800, HOR + 520);
  // stars, fading towards the horizon and with the day
  const st = (o.stars ?? L.stars) * clamp(1 - (sun + 0.2) * 1.4);
  if (st > 0.01) {
    const r = rng(seed + 77);
    for (let i = 0; i < 220; i++) {
      const x = r() * (W + 600) - 300;
      const y = r() * (HOR - 40) - 260;
      const z = r();
      const tw0 = 0.55 + 0.45 * Math.sin(t * (0.6 + z * 1.8) + i);
      const a = st * tw0 * (0.25 + z * 0.75) * clamp(1 - (y + 260) / (HOR + 200)) ** 0.6;
      ctx.fillStyle = rgba(mix('#ffffff', L.glow, 0.25), a);
      const rad = 0.6 + z * 1.5;
      ctx.fillRect(x, y, rad, rad);
    }
  }
  // the light on the horizon, and the sun once it rises
  const sx = W * 0.5 + 260;
  const sy = HOR - sun * 420;
  ctx.save();
  ctx.translate(sx, HOR);
  ctx.scale(1, 0.32);
  glow(ctx, 0, 0, 1300, L.glow, 0.22 + clamp(sun + 0.6) * 0.38);
  ctx.restore();
  if (sun > -0.25) {
    glow(ctx, sx, sy, 520, L.glow, 0.3 * clamp(sun + 0.25) * 1.4);
    circ(ctx, sx, sy, 62);
    ctx.fillStyle = rgba(mix(L.glow, '#fff6e6', 0.7), clamp((sun + 0.25) * 2));
    ctx.fill();
  }
  // god rays
  const ra = (o.rays ?? 1) * clamp(sun + 0.7) * 0.07;
  if (ra > 0.003) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) {
      const ang = -Math.PI / 2 + (i - 4) * 0.2 + Math.sin(t * 0.07 + i) * 0.05;
      const len = 1500;
      const w = 0.035 + (i % 3) * 0.015;
      const lg = ctx.createLinearGradient(sx, sy, sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
      lg.addColorStop(0, rgba(L.glow, ra * (0.6 + 0.4 * Math.sin(t * 0.3 + i * 1.7))));
      lg.addColorStop(1, rgba(L.glow, 0));
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(ang - w) * len, sy + Math.sin(ang - w) * len);
      ctx.lineTo(sx + Math.cos(ang + w) * len, sy + Math.sin(ang + w) * len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

/** distant ranges: three layers of terrain, each lit at its rim by the horizon light */
function ranges(ctx: Ctx, L: Level, cam: Cam, seed: number, sun: number) {
  const layers = [
    { d: 0.35, amp: 70, base: 40, f: 0.0032, c: 0.55 },
    { d: 0.55, amp: 95, base: 14, f: 0.0046, c: 0.72 },
    { d: 0.75, amp: 55, base: -6, f: 0.007, c: 0.86 },
  ];
  layers.forEach((ly, i) => {
    ctx.save();
    layer(ctx, cam, ly.d);
    const col = mix(mix(L.sky[1], L.sky[2], 0.35), '#000000', ly.c * 0.85);
    ctx.beginPath();
    ctx.moveTo(-500, HOR + 40);
    for (let x = -500; x <= W + 500; x += 18) {
      const y = HOR - ly.base - vn(x * ly.f, seed + i * 9) * ly.amp - vn(x * ly.f * 3.1, seed + i * 5) * ly.amp * 0.28;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 500, HOR + 40);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = rgba(L.glow, (0.1 + clamp(sun + 0.6) * 0.18) * (1 - i * 0.25));
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  });
}

function ground(ctx: Ctx, L: Level, cam: Cam, sun: number) {
  ctx.save();
  layer(ctx, cam, 0.9);
  const g = ctx.createLinearGradient(0, HOR, 0, H + 200);
  g.addColorStop(0, mix(mix(L.sky[2], '#000000', 0.55), L.glow, 0.04));
  g.addColorStop(0.35, mix(L.sky[1], '#000000', 0.7));
  g.addColorStop(1, '#030304');
  ctx.fillStyle = g;
  ctx.fillRect(-500, HOR, W + 1000, H + 400);
  // the sky's light reflected along the ground
  ctx.save();
  ctx.translate(W * 0.5 + 260, HOR + 8);
  ctx.scale(1, 0.12);
  glow(ctx, 0, 0, 1100, L.glow, 0.16 + clamp(sun + 0.5) * 0.22);
  ctx.restore();
  ctx.restore();
}

function fog(ctx: Ctx, L: Level, t: number, cam: Cam, a: number) {
  ctx.save();
  layer(ctx, cam, 0.8);
  for (let i = 0; i < 4; i++) {
    const x = ((i * 640 + t * (12 + i * 5)) % (W + 1400)) - 700;
    const y = HOR + 10 + i * 46;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.16);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 900);
    g.addColorStop(0, rgba(mix(L.fog, L.glow, 0.25), 0.35 * a));
    g.addColorStop(1, rgba(L.fog, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-900, -900, 1800, 1800);
    ctx.restore();
  }
  ctx.restore();
}

/** the company's world, regraded in the level's light and hazed by its atmosphere; returns its anchors on screen */
function world(ctx: Ctx, s: SceneCtx, L: Level, k: number, cam: Cam, o: EnvOpts): Pt[] {
  const mode = o.world ?? 'real';
  const a = o.worldA ?? 1;
  if (mode === 'none' || a <= 0.01) return [];
  const { t, pal, plan } = s;
  const lc = colOf(k, pal);
  const wpal: Pal = { ...pal, primary: lc, secondary: mix(lc, L.glow, 0.5), accent: L.glow, bg: mix(L.sky[1], '#000000', 0.25) };
  const b = buf();
  const g = b.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.save();
  layer(g, cam, 1);
  const ws = o.ws ?? 0.9;
  g.translate(W / 2 + (o.bx ?? 0), o.by ?? 900);
  g.scale(ws, ws);
  g.translate(-W / 2, -860);
  g.beginPath();
  g.rect(-3000, -3000, W + 6000, 3000 + 880);
  g.clip();
  const opts = { t, build: o.build ?? 1, pal: wpal, seed: s.seed, hint: hintOf(s), noGrid: true };
  let anchors: Pt[] = [];
  const wire = clamp(o.wire ?? 0);
  if (wire < 1) {
    g.save();
    g.globalAlpha = 1 - wire;
    anchors = drawWorld(g, plan.direction.world, { ...opts, mode });
    g.restore();
  }
  if (wire > 0) {
    g.save();
    g.globalAlpha = wire;
    anchors = drawWorld(g, plan.direction.world, { ...opts, mode: 'wire' });
    g.restore();
  }
  // where the world's drawing ends on screen (it is drawn smaller than the frame and cut at its ground line)
  const m = g.getTransform();
  const eL = m.transformPoint(new DOMPoint(0, 880)).x;
  const eR = m.transformPoint(new DOMPoint(W, 880)).x;
  const eB = m.transformPoint(new DOMPoint(0, 880)).y;
  g.restore();
  // The worlds fill their own ground across their own width; scaled down, that ground used to end in hard left,
  // right and bottom edges: a dark rectangle in the lower part of the frame. Feather those edges into the landscape.
  g.save();
  g.globalCompositeOperation = 'destination-out';
  const fb = 150 * clamp(ws, 0.4, 1);
  const gb = g.createLinearGradient(0, eB - fb, 0, eB);
  gb.addColorStop(0, 'rgba(0,0,0,0)');
  gb.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = gb;
  g.fillRect(0, eB - fb, W, fb + 2);
  const fs = 240 * clamp(ws, 0.4, 1);
  if (eL > -fs) {
    const gl = g.createLinearGradient(eL, 0, eL + fs, 0);
    gl.addColorStop(0, 'rgba(0,0,0,1)');
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gl;
    g.fillRect(Math.min(0, eL), 0, eL + fs - Math.min(0, eL), H);
  }
  if (eR < W + fs) {
    const gr = g.createLinearGradient(eR - fs, 0, eR, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = gr;
    g.fillRect(eR - fs, 0, Math.max(W, eR) - eR + fs, H);
  }
  g.restore();
  // atmospheric perspective: the world takes on the colour of the air
  const dim = o.dim ?? 0.25;
  if (dim > 0) {
    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = rgba(mix(L.fog, L.sky[2], 0.3), dim);
    g.fillRect(0, 0, W, H);
    g.restore();
  }
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.drawImage(b, 0, 0);
  ctx.restore();
  return anchors.map((p) => worldToScreen(p, cam, o));
}

/** the whole environment of a level; returns the world's anchors on screen */
function environment(s: SceneCtx, k: number, o: EnvOpts): Pt[] {
  const { ctx, t } = s;
  const L = lv(s.plan, k);
  const sun = o.sun ?? L.sun;
  sky(ctx, L, t, o.cam, o, s.seed);
  ranges(ctx, L, o.cam, s.seed + k * 13, sun);
  ground(ctx, L, o.cam, sun);
  fog(ctx, L, t, o.cam, 0.8);
  const anchors = world(ctx, s, L, k, o.cam, o);
  // ground haze in front of the world, and drifting particles in the level's light
  const g = ctx.createLinearGradient(0, H - 260, 0, H);
  g.addColorStop(0, rgba('#000000', 0));
  g.addColorStop(1, rgba(mix(L.sky[1], '#000000', 0.6), 0.75));
  ctx.fillStyle = g;
  ctx.fillRect(0, H - 260, W, 260);
  motes(ctx, t, s.seed + k, L.glow, 16, 0.16); // a little air, not decoration
  return anchors;
}

const pick = (anchors: Pt[], i: number, fallback: Pt): Pt => {
  if (!anchors.length) return fallback;
  const a = anchors[i % anchors.length];
  const lap = Math.floor(i / anchors.length);
  return [a[0] + lap * 150 * (i % 2 ? 1 : -1), a[1] - lap * 70];
};

// ===================================================================== narration beats: what is said, when

/**
 * Each scene's narration comes with its beats from the backend (`payload.beats`: sentence groups in spoken order, with
 * their first words). A beat starts when the narrator reaches it (word timings of the recording); without timings
 * (film lab, stills) it is placed in proportion to the text. Every visual event of a level is keyed to a beat or to
 * a spoken word, so the picture shows what the voice is saying.
 */
interface Beat {
  id: string;
  cue: string;
  text: string;
  t0: number;
  t1: number;
}

function beatsOf(s: SceneCtx): Beat[] {
  const list: { id: string; cue: string; text: string }[] = s.scene.payload.beats || [];
  const total = list.reduce((a, b) => a + b.text.length + 1, 0) || 1;
  const span = Math.max(2, s.D - 0.9);
  let acc = 0;
  const out: Beat[] = list.map((b) => {
    const est = 0.25 + (span * acc) / total;
    acc += b.text.length + 1;
    return { ...b, t0: s.at(b.cue.replace(/\bE C I\b/g, 'ECI'), est), t1: 0 }; // captions spell it "ECI"
  });
  for (let i = 1; i < out.length; i++) if (out[i].t0 <= out[i - 1].t0) out[i].t0 = out[i - 1].t0 + 0.4;
  out.forEach((b, i) => (b.t1 = i + 1 < out.length ? out[i + 1].t0 : s.D));
  return out;
}

const NONE: Beat = { id: '', cue: '', text: '', t0: -1, t1: -1 };
const beat = (bs: Beat[], id: string) => bs.find((b) => b.id === id) || NONE;
const has = (b: Beat) => b.t0 >= 0;

/** when a word inside a beat is spoken; else a point `frac` of the way through the beat */
function wordAt(s: SceneCtx, b: Beat, re: RegExp, frac: number) {
  const est = b.t0 + (b.t1 - b.t0) * frac;
  if (!has(b)) return -1;
  const at = s.at(re, -1);
  return at >= b.t0 - 0.3 && at <= b.t1 + 0.3 ? at : est;
}

/** seconds the picture rests after the voice has ended (filmConductor TAIL): the gateway opens only in this rest */
const GATE_TAIL = 0.8;
/** when the scene's narration has ended, in scene time (scene length = lead + narration + rest) */
const voiceEnd = (s: SceneCtx) => s.D - GATE_TAIL;
/** the gateway opens only once the narration and its visual sequence are complete; the cut follows the rest */
function gateP(s: SceneCtx) {
  return tw(s.t, voiceEnd(s) + 0.05, GATE_TAIL - 0.15, E.outCubic);
}
/** the incoming gateway cut's length: a level's own titles wait until the previous picture has gone */
/** the level title's entrance (chapter()), shared by every level and every company: the big title holds, then shrinks
 *  into the corner while the eyebrow fades in and the compact headline types in character by character */
const CHAPTER = { hold: 2.3, shrink: 0.6, eyebrowIn: 0.2 + 0.5, headIn: 0.25, st: 0.02, charDur: 0.55 /* core.kin */ };
/** the opening headline of each level that has a card waiting for its title (one source for chapter() and the card) */
const HEAD_A: Record<number, string> = { 1: 'Understand first.', 4: 'From answers' };

/** when the level's title entrance has completely settled: the shrink, the eyebrow and the last character of the
 *  compact headline all finished. A card that follows the title starts here, never earlier. */
function titleSettled(s: SceneCtx, k: number) {
  const n = [...(HEAD_A[k] || '')].filter((c) => c.trim()).length;
  const typed = CHAPTER.headIn + Math.max(0, n - 1) * CHAPTER.st + CHAPTER.charDur;
  return arrivalT(s) + CHAPTER.hold + Math.max(CHAPTER.shrink, CHAPTER.eyebrowIn, typed);
}

function arrivalT(s: SceneCtx) {
  const i = s.plan.scenes.indexOf(s.scene);
  const tr = i > 0 ? s.plan.scenes[i - 1].transition_out : undefined;
  return tr && tr.type !== 'none' ? Math.max(0.3, tr.duration || 0.6) * 0.62 : 0;
}

// ===================================================================== the reference films' amber: a feature activates

/** the reference films' highlight: a feature lights amber the moment it is named, then rests with a quiet rim */
const AMBER = '#ffb347';
function activate(ctx: Ctx, x: number, y: number, w: number, h: number, t: number, at: number, r = 14, a = 1) {
  if (at < 0 || t < at || a <= 0.01) return;
  const k = t - at;
  const flare = Math.exp(-k * 2.6) * (1 - Math.exp(-k * 18));
  const rest = 0.32 * tw(t, at, 0.5);
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.shadowColor = rgba(AMBER, 0.9);
  ctx.shadowBlur = 10 + 34 * flare;
  ctx.strokeStyle = rgba(AMBER, Math.min(1, rest + 0.8 * flare));
  ctx.lineWidth = 1.6 + 1.6 * flare;
  rr(ctx, x - 2, y - 2, w + 4, h + 4, r + 2);
  ctx.stroke();
  ctx.restore();
}

/** the sector template's own business documents (sector library records, never company facts) */
function docsOf(s: SceneCtx): string[] {
  const sc = s.plan.scenes;
  const out: string[] = [];
  for (const x of [...(sc[3]?.payload.sources || []), ...(sc[0]?.payload.papers || []), ...(sc[2]?.payload.sources || [])])
    if (x && !out.includes(x)) out.push(x);
  return out;
}

/** a business document as a card: page icon, its name, and where it stands (e.g. waiting for approval) */
function docCard(ctx: Ctx, x: number, y: number, title: string, status: string, scol: string, a: number) {
  if (a <= 0.01 || !title) return;
  const w = 300;
  const h = status ? 82 : 58;
  glass(ctx, x - w / 2, y - h / 2, w, h, a, scol);
  ctx.save();
  ctx.globalAlpha *= a;
  const px = x - w / 2 + 18;
  const py = y - h / 2 + 13;
  rr(ctx, px, py, 26, 32, 4);
  ctx.fillStyle = 'rgba(244,246,250,0.94)';
  ctx.fill();
  ctx.fillStyle = 'rgba(40,46,60,0.4)';
  for (let r = 0; r < 3; r++) ctx.fillRect(px + 5, py + 9 + r * 7, r === 2 ? 10 : 16, 2.5);
  const ft = fitWrap(ctx, title, FONT.eci, 650, 19, w - 76, 1, 14);
  txt(ctx, ft.lines[0] || title, px + 40, py + 21, ft.f, INK);
  ctx.restore();
  if (status) mono(ctx, status, px + 40, py + 50, scol, 12, a, 'left', w - 76);
}


// ===================================================================== business documents (sample, sector library names)

type DocKind = 'invoice' | 'order' | 'workorder' | 'drawing' | 'report' | 'schedule' | 'register' | 'spec' | 'doc';
/** the kind of document a sector record is, from its name (the layout follows the kind) */
function docKind(name: string): DocKind {
  const n = (name || '').toLowerCase();
  if (/invoice|bill|payment|receipt|ledger|statement|claim|voucher|gst|tax form|return|boq|quantit|bank/.test(n)) return 'invoice';
  if (/purchase|order|quotation|quote|enquir|rfq|indent|booking|contract|proposal|engagement letter/.test(n)) return 'order';
  if (/work order|job|ticket|service|maintenance|request|complaint|incident|case/.test(n)) return 'workorder';
  if (/drawing|design|cad|blueprint|layout|tech ?pack|sketch|bom/.test(n)) return 'drawing';
  if (/report|inspection|qc|quality|audit|test|lab|dip|certificate|compliance|permit|licen|approval|clearance/.test(n)) return 'report';
  if (/plan|schedule|roster|timeline|shift|calendar|programme/.test(n)) return 'schedule';
  if (/log|record|register|batch|history|note|file|minutes|workpaper|diar|title|lodger|card/.test(n)) return 'register';
  if (/catalog|datasheet|data sheet|spec|manual|sop|procedure|guide|policy|template|checklist/.test(n)) return 'spec';
  return 'register';
}
const KIND_COL: Record<DocKind, string> = {
  invoice: '#2f8f5b', order: '#2c6fb3', workorder: '#c4772a', drawing: '#3a6ea8', report: '#7b4fb0', schedule: '#1f8a8a',
  register: '#5b6475', spec: '#a0522d', doc: '#5b6475',
};
const KIND_LABEL: Record<DocKind, string> = {
  invoice: 'INVOICE', order: 'ORDER', workorder: 'WORK ORDER', drawing: 'DRAWING', report: 'REPORT', schedule: 'SCHEDULE',
  register: 'REGISTER', spec: 'SPECIFICATION', doc: 'DOCUMENT',
};

/**
 * A sample business document, `w` px wide (aspect 200:260), centred on (x, y), rotated by `rot`: paper, a coloured
 * header with the document's kind and name, a body laid out for its kind (line items and total, checklist, blueprint,
 * pass marks, gantt bars, register rows, spec table), "SAMPLE" in the footer. Values are drawn as bars, never figures.
 * `stamp` puts a status stamp across it (e.g. APPROVED), in `stampCol`.
 */
function bizDoc(ctx: Ctx, name: string, x: number, y: number, w: number, a = 1, rot = 0, o: { stamp?: string; stampCol?: string; glowCol?: string; seed?: number } = {}) {
  if (a <= 0.01 || !name) return;
  const k = docKind(name);
  const c = KIND_COL[k];
  const sc = w / 200;
  const r = rng(o.seed ?? name.length * 31 + name.charCodeAt(0));
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(sc, sc);
  ctx.translate(-100, -130);
  if (o.glowCol) glow(ctx, 100, 130, 190, o.glowCol, 0.45);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  rr(ctx, 0, 0, 200, 260, 7);
  ctx.fillStyle = '#f8f7f3';
  ctx.fill();
  ctx.restore();
  ctx.save();
  rr(ctx, 0, 0, 200, 260, 7);
  ctx.clip();
  ctx.fillStyle = c;
  ctx.fillRect(0, 0, 200, 6);
  // header: kind, name, reference
  txt(ctx, KIND_LABEL[k], 14, 26, font(FONT.eciMono, 9, 600), c);
  const ft = fitWrap(ctx, name, FONT.eci, 750, 15, 172, 2, 11, 1.15);
  ft.lines.forEach((ln, i) => txt(ctx, ln, 14, 46 + i * ft.lh, ft.f, '#1d2430'));
  const hy = 46 + ft.lines.length * ft.lh + 2;
  ctx.fillStyle = '#cfd4dc';
  ctx.fillRect(14, hy, 60, 3);
  ctx.fillRect(130, hy, 56, 3);
  const by = hy + 14;
  const bar = (bx: number, yy: number, bw: number, col = '#d8dce3', bh = 4) => { ctx.fillStyle = col; ctx.fillRect(bx, yy, bw, bh); };
  if (k === 'invoice' || k === 'order') {
    ctx.fillStyle = mix(c, '#ffffff', 0.85);
    ctx.fillRect(14, by, 172, 14);
    bar(18, by + 5, 40, mix(c, '#ffffff', 0.35));
    bar(120, by + 5, 22, mix(c, '#ffffff', 0.35));
    bar(156, by + 5, 26, mix(c, '#ffffff', 0.35));
    for (let i = 0; i < 5; i++) {
      const yy = by + 22 + i * 15;
      bar(18, yy, 70 + r() * 30);
      bar(122, yy, 16);
      bar(156, yy, 22 + r() * 6);
      ctx.fillStyle = '#eceef2';
      ctx.fillRect(14, yy + 9, 172, 1);
    }
    const ty = by + 22 + 5 * 15 + 6;
    ctx.fillStyle = '#1d2430';
    ctx.fillRect(110, ty, 76, 1.5);
    txt(ctx, k === 'invoice' ? 'TOTAL' : 'LINES', 112, ty + 15, font(FONT.eciMono, 8, 600), '#1d2430');
    bar(150, ty + 9, 34, c, 6);
  } else if (k === 'workorder') {
    for (let i = 0; i < 6; i++) {
      const yy = by + 4 + i * 18;
      ctx.strokeStyle = '#9aa3b2';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(16, yy, 9, 9);
      if (i < 3) icon(ctx, 'check', 20.5, yy + 4.5, 10, c, 2);
      bar(32, yy + 3, 90 + r() * 50);
    }
  } else if (k === 'drawing') {
    ctx.fillStyle = '#e9f0f8';
    ctx.fillRect(14, by, 172, 118);
    ctx.strokeStyle = 'rgba(58,110,168,0.18)';
    ctx.lineWidth = 1;
    for (let gx = 14; gx <= 186; gx += 14) { ctx.beginPath(); ctx.moveTo(gx, by); ctx.lineTo(gx, by + 118); ctx.stroke(); }
    for (let gy = by; gy <= by + 118; gy += 14) { ctx.beginPath(); ctx.moveTo(14, gy); ctx.lineTo(186, gy); ctx.stroke(); }
    ctx.strokeStyle = '#2d5d93';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(46, by + 26, 108, 64);
    ctx.beginPath();
    ctx.arc(100, by + 58, 18, 0, Math.PI * 2);
    ctx.moveTo(30, by + 100);
    ctx.lineTo(170, by + 100);
    ctx.stroke();
    ctx.fillStyle = '#2d5d93';
    ctx.fillRect(30, by + 97, 3, 6);
    ctx.fillRect(167, by + 97, 3, 6);
    ctx.strokeStyle = '#9aa3b2';
    ctx.strokeRect(120, by + 124, 66, 22);
    bar(124, by + 130, 40, '#c9ced8', 3);
    bar(124, by + 138, 28, '#c9ced8', 3);
  } else if (k === 'report') {
    for (let i = 0; i < 4; i++) {
      const yy = by + 4 + i * 17;
      bar(16, yy + 3, 80 + r() * 30);
      circ(ctx, 176, yy + 5, 5);
      ctx.fillStyle = i === 2 ? '#d48a2a' : '#2ea06e';
      ctx.fill();
    }
    const cy0 = by + 78;
    for (let i = 0; i < 7; i++) {
      const bh = 10 + r() * 34;
      ctx.fillStyle = mix(c, '#ffffff', i === 4 ? 0 : 0.45);
      ctx.fillRect(20 + i * 23, cy0 + 46 - bh, 14, bh);
    }
  } else if (k === 'schedule') {
    for (let i = 0; i < 6; i++) {
      const yy = by + 4 + i * 18;
      bar(14, yy + 3, 30, '#c9ced8');
      const s0 = 52 + r() * 70;
      ctx.fillStyle = mix(c, '#ffffff', i % 2 ? 0.45 : 0.1);
      rr(ctx, s0, yy, 30 + r() * 50, 10, 3);
      ctx.fill();
    }
  } else if (k === 'spec') {
    for (let i = 0; i < 3; i++) bar(14, by + 4 + i * 10, 172 - i * 30);
    for (let i = 0; i < 5; i++) {
      const yy = by + 44 + i * 15;
      ctx.fillStyle = i % 2 ? '#ffffff' : '#f0f2f5';
      ctx.fillRect(14, yy - 5, 172, 15);
      bar(18, yy, 50, '#b9c0cc');
      bar(110, yy, 40 + r() * 30);
    }
  } else {
    for (let i = 0; i < 7; i++) {
      const yy = by + 4 + i * 16;
      bar(16, yy, 30, '#b9c0cc');
      bar(54, yy, 80 + r() * 50);
    }
  }
  // footer
  ctx.fillStyle = '#efece5';
  ctx.fillRect(0, 238, 200, 22);
  txt(ctx, 'SAMPLE', 14, 253, font(FONT.eciMono, 8, 600), '#b45309');
  bar(150, 247, 36, '#d6d1c6', 3);
  ctx.restore();
  if (o.stamp) {
    const sc2 = o.stampCol || '#2ea06e';
    ctx.save();
    ctx.translate(100, 150);
    ctx.rotate(-0.22);
    ctx.font = font(FONT.eciMono, 18, 700);
    const tw2 = ctx.measureText(o.stamp).width + 22;
    rr(ctx, -tw2 / 2, -17, tw2, 34, 5);
    ctx.fillStyle = rgba(sc2, 0.1);
    ctx.fill();
    ctx.strokeStyle = sc2;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    txt(ctx, o.stamp, 0, 7, font(FONT.eciMono, 18, 700), sc2, 'center');
    ctx.restore();
  }
  ctx.restore();
}

/** the operations view: one panel with each team's lane, its owner and where its work stands (bars, no figures) */
function opsDashboard(ctx: Ctx, x: number, y: number, w: number, lanes: string[], t: number, t0: number, a: number, col: string) {
  if (a <= 0.01) return;
  const h = 70 + lanes.length * 40;
  glass(ctx, x, y, w, h, a, col);
  ctx.save();
  ctx.globalAlpha *= a;
  mono(ctx, 'Operations view  ·  one flow', x + 24, y + 36, col, 13, 1, 'left', w - 48);
  lanes.forEach((ln, i) => {
    const ra = tw(t, t0 + 0.2 + i * 0.25, 0.4);
    const yy = y + 66 + i * 40;
    ctx.globalAlpha = a * ra;
    circ(ctx, x + 34, yy, 9);
    ctx.fillStyle = 'rgba(238,241,247,0.12)';
    ctx.fill();
    icon(ctx, 'user', x + 34, yy, 12, INK, 1.6);
    const ft = fitWrap(ctx, ln, FONT.eci, 600, 16, w * 0.42, 1, 12);
    txt(ctx, ft.lines[0] || ln, x + 54, yy + 5, ft.f, INK);
    const bx = x + w * 0.58;
    const bw = w * 0.42 - 70;
    rr(ctx, bx, yy - 4, bw, 8, 4);
    ctx.fillStyle = 'rgba(238,241,247,0.1)';
    ctx.fill();
    const fill = (0.35 + ((i * 37) % 50) / 100) * tw(t, t0 + 0.4 + i * 0.25, 1.2, E.outCubic);
    rr(ctx, bx, yy - 4, bw * fill, 8, 4);
    ctx.fillStyle = i === 1 ? AMBER : col;
    ctx.fill();
    txt(ctx, i === 1 ? 'Hand-off' : 'On track', x + w - 24, yy + 5, font(FONT.eciMono, 11, 500), i === 1 ? AMBER : DIM, 'right');
  });
  ctx.restore();
}

// ===================================================================== the guide: Neb

/**
 * Neb, NEBULA KnowLab's own guide (src/mascot/neb.ts, drawn in code by eciUI.mascot; the same character as on the
 * kiosk screens and in Discover ECI). A gesture is made once, then Neb rests.
 */
const GESTURE_S = 1.8;
function guide(s: SceneCtx, x: number, feet: number, h: number, seq: [number, string][], a = 1) {
  if (a <= 0.01 || h <= 1) return;
  let cur: [number, string] = [0, 'idle'];
  for (const q of seq) if (s.t >= q[0]) cur = q;
  const pose = cur[1] !== 'idle' && s.t - cur[0] > GESTURE_S ? 'idle' : cur[1];
  mascot(s.ctx, pose, x, feet, h, { a, t: s.t });
}

// ===================================================================== the ECI template: type, panels, layout grid

/** layout grid (1920 × 1080): side margins, the headline block, the right column and the bottom line of cards */
const M = 120;
const EYEBROW_Y = 150;
const HEAD_Y = 222;
const COL_W = 560;
const COL_X = W - M - COL_W;
const BOTTOM = 958;

const SANS = (w: number, s: number) => font(FONT.eci, s, w);
const INK = '#eef1f7';
const DIM = 'rgba(238,241,247,0.62)';

/** DM Mono caps with even tracking (the template's labels) */
function mono(ctx: Ctx, s: string, x: number, y: number, col: string, size = 16, a = 1, align: CanvasTextAlign = 'left', maxW = 0) {
  if (a <= 0.01 || !s) return 0;
  const up = s.toUpperCase();
  let sz = size;
  ctx.save();
  ctx.globalAlpha *= clamp(a);
  const track = () => `${(sz * 0.18).toFixed(1)}px`;
  ctx.font = font(FONT.eciMono, sz, 500);
  (ctx as any).letterSpacing = track();
  while (maxW && sz > 11 && ctx.measureText(up).width > maxW) {
    sz -= 1;
    ctx.font = font(FONT.eciMono, sz, 500);
    (ctx as any).letterSpacing = track();
  }
  const w = ctx.measureText(up).width;
  ctx.fillStyle = col;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(up, align === 'center' ? x - w / 2 : align === 'right' ? x - w : x, y);
  ctx.restore();
  return w;
}

/** the template's eyebrow: an accent bar that draws out, then the label */
function eyebrow(ctx: Ctx, s: string, x: number, y: number, col: string, a: number, grow = 1) {
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.fillStyle = col;
  ctx.fillRect(x, y - 9, 56 * grow, 4);
  ctx.restore();
  mono(ctx, s, x + 72, y, col, 18, a, 'left', 900);
}

/** frosted panel: faint fill, hairline border, top highlight (the template's glass) */
function glass(ctx: Ctx, x: number, y: number, w: number, h: number, a = 1, accent?: string) {
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= a;
  rr(ctx, x, y, w, h, 18);
  ctx.fillStyle = 'rgba(20,24,33,0.84)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = accent ? rgba(accent, 0.5) : 'rgba(238,241,247,0.12)';
  ctx.stroke();
  const g = ctx.createLinearGradient(0, y, 0, y + 40);
  g.addColorStop(0, 'rgba(255,255,255,0.06)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  rr(ctx, x + 1, y + 1, w - 2, 40, 17);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

/** a two-tone headline: the first part in ink, the second in the level's light once the narrator gets there */
function headline(ctx: Ctx, t: number, a: string, b: string, x: number, y: number, size: number, col: string, tA: number, tB: number, maxW = 1060, align: CanvasTextAlign = 'left') {
  const sz = fitSize(ctx, b ? `${a} ${b}` : a, FONT.eci, 800, size, maxW, size * 0.6);
  const f = SANS(800, sz);
  const wa = mw(ctx, a + (b ? ' ' : ''), f);
  const wb = b ? mw(ctx, b, f) : 0;
  const x0 = align === 'center' ? x - (wa + wb) / 2 : x;
  kin(ctx, a, x0, y, t, { family: FONT.eci, size: sz, weight: 800, t0: tA, fill: INK, st: CHAPTER.st });
  if (b && t >= tB) kin(ctx, b, x0 + wa, y, t, { family: FONT.eci, size: sz, weight: 800, t0: tB, fill: col, st: 0.02 });
}

/** the level opening: the template's chapter head (bar, eyebrow, big title, objective), then the compact head with
 *  the level's two-tone line for the rest of the level */
function chapter(s: SceneCtx, k: number, a: string, b: string, tB: number, hold0 = CHAPTER.hold) {
  const { ctx } = s;
  // nothing of the new level is written while the gateway cut is still carrying the previous picture away
  const off = arrivalT(s);
  const t = s.t - off;
  const hold = hold0;
  tB -= off;
  const L = lv(s.plan, k);
  const phases = k === 1 ? 'Phase 0 + 1' : `Phase ${k}`;
  const big = tw(t, 0.05, 0.5) * (1 - tw(t, hold, 0.5, E.io));
  if (big > 0.01) {
    ctx.save();
    ctx.globalAlpha *= big;
    const kx = tw(t, hold, CHAPTER.shrink, E.io);
    const ksc = lerp(1, 0.5, kx);
    ctx.translate(M, 500 - kx * (500 - HEAD_Y));
    ctx.scale(ksc, ksc);
    ctx.translate(-M, -500);
    // a soft shade behind the title, so it reads over the world
    const sh = ctx.createLinearGradient(0, 0, W * 0.75, 0);
    sh.addColorStop(0, 'rgba(4,4,8,0.62)');
    sh.addColorStop(1, 'rgba(4,4,8,0)');
    ctx.fillStyle = sh;
    ctx.fillRect(0, 300, W, 300);
    eyebrow(ctx, `Level ${k}  ·  ${phases}`, M, 372, L.col, 1, tw(t, 0.15, 0.7, E.outExpo));
    const size = fitSize(ctx, L.name, FONT.eci, 800, 132, W - 2 * M, 72);
    kin(ctx, L.name, M - 4, 500, t, { family: FONT.eci, size, weight: 800, t0: 0.2, fill: INK, st: 0.03 });
    txt(ctx, L.objective, M, 560, SANS(500, 30), DIM, 'left', tw(t, 0.6, 0.5));
    ctx.restore();
  }
  const ca = tw(t, hold + 0.2, 0.5);
  if (ca > 0.01) {
    eyebrow(ctx, `Level ${k}  ·  ${phases}  ·  ${L.name}`, M, EYEBROW_Y, L.col, ca, tw(t, hold + 0.2, 0.6, E.outExpo));
    ctx.save();
    ctx.globalAlpha *= ca;
    headline(ctx, t, a, b, M, HEAD_Y, 64, L.col, hold + CHAPTER.headIn, Math.max(hold + 0.6, tB), 1040);
    ctx.restore();
  }
}

/** a place in the world: a pillar of light, a point, and (when named) a glass label */
function beacon(ctx: Ctx, p: Pt, text: string, col: string, a: number, t: number, i: number, o: { flicker?: number; done?: boolean; above?: number } = {}) {
  if (a <= 0.01) return;
  const fl = o.flicker ? 1 - o.flicker * (vn(t * 2.2 + i * 3, i) > 0.5 ? 0.85 : 0.1) : 1;
  const [x, y] = p;
  const up = o.above ?? 64;
  ctx.save();
  ctx.globalAlpha *= a;
  const lg = ctx.createLinearGradient(x, y, x, y - up);
  lg.addColorStop(0, rgba(col, 0.75 * fl));
  lg.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = lg;
  ctx.fillRect(x - 1.5, y - up, 3, up);
  glow(ctx, x, y, 30, col, 0.7 * fl);
  circ(ctx, x, y, 5);
  ctx.fillStyle = mix(col, '#ffffff', 0.6);
  ctx.fill();
  ctx.restore();
  if (!text) return;
  const ft = fitWrap(ctx, text, FONT.eci, 650, 21, 320, 1, 16);
  const w = mw(ctx, ft.lines[0] || text, ft.f) + (o.done ? 60 : 34);
  const bx = clamp(x - w / 2, 40, W - 40 - w);
  const by = y - up - 46;
  ctx.save();
  ctx.globalAlpha *= a;
  rr(ctx, bx, by, w, 42, 21);
  ctx.fillStyle = 'rgba(20,24,33,0.86)';
  ctx.fill();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = rgba(col, 0.25 + 0.5 * fl);
  ctx.stroke();
  if (o.done) icon(ctx, 'check', bx + 23, by + 21, 17, col, 2.2);
  txt(ctx, ft.lines[0] || text, bx + (o.done ? 42 : 17), by + 28, ft.f, rgba(INK, 0.55 + 0.45 * fl));
  ctx.restore();
}

/** an example the narrator gives, on glass, labelled illustrative */
function note(s: SceneCtx, text: string, x: number, y: number, w: number, a: number, col: string, head: string, fromBottom = false) {
  if (!text || a <= 0.01) return;
  const { ctx } = s;
  const ft = fitWrap(ctx, text, FONT.eci, 500, 25, w - 56, 6, 19, 1.34);
  const h = 84 + ft.lines.length * ft.lh;
  const y0 = fromBottom ? y - h : y;
  ctx.save();
  ctx.translate(0, (1 - a) * 16);
  glass(ctx, x, y0, w, h, a, col);
  ctx.globalAlpha *= a;
  mono(ctx, head, x + 28, y0 + 42, col, 14, 1, 'left', w - 56);
  ft.lines.forEach((l, i) => txt(ctx, l, x + 28, y0 + 80 + i * ft.lh, ft.f, INK));
  ctx.restore();
  evidenceTag(ctx, 'ILLUSTRATIVE', 'Illustrative example', x + w - 18, y0 - 18 + (1 - a) * 16, s.pal, a, 'right');
}

const exampleText = (s: SceneCtx) => (s.scene.payload.examples || [])[0] || '';
const exHead = (s: SceneCtx) => (s.plan.company.industry_label ? `Example · ${s.plan.company.industry_label}` : 'Example');

/** the gateway at the end of a level: an arch of light that opens onto the next level's sky */
function gateway(s: SceneCtx, k: number, p: number) {
  if (p <= 0.001) return;
  const { ctx, t } = s;
  const L = lv(s.plan, k);
  const N = lv(s.plan, Math.min(6, k + 1));
  const [x, by] = GATE;
  const h = 330 * lerp(0.6, 1, E.outCubic(p));
  const w = h * 0.5;
  const arch = () => {
    ctx.beginPath();
    ctx.moveTo(x - w / 2, by);
    ctx.lineTo(x - w / 2, by - h + w / 2);
    ctx.arc(x, by - h + w / 2, w / 2, Math.PI, 0);
    ctx.lineTo(x + w / 2, by);
  };
  ctx.save();
  ctx.save();
  ctx.translate(x, by);
  ctx.scale(1, 0.18);
  glow(ctx, 0, 0, 700 * p, N.glow, 0.5 * p);
  ctx.restore();
  ctx.save();
  arch();
  ctx.closePath();
  ctx.clip();
  const g = ctx.createLinearGradient(0, by - h, 0, by);
  g.addColorStop(0, rgba(N.sky[1], p));
  g.addColorStop(0.7, rgba(mix(N.sky[2], N.glow, 0.5), p));
  g.addColorStop(1, rgba(mix(N.glow, '#ffffff', 0.5), p));
  ctx.fillStyle = g;
  ctx.fillRect(x - w, by - h - 10, w * 2, h + 20);
  const r = rng(k * 71);
  for (let i = 0; i < 18; i++) {
    const ph = (r() + t * (0.12 + r() * 0.2)) % 1;
    ctx.fillStyle = rgba('#ffffff', 0.6 * p * Math.sin(Math.PI * ph));
    ctx.fillRect(x - w / 2 + r() * w, by - ph * h, 2, 2 + r() * 4);
  }
  ctx.restore();
  neon(ctx, () => arch(), mix(L.col || N.col, N.glow, 0.5), 3, p);
  glow(ctx, x, by - h * 0.45, h * 1.1, N.glow, 0.26 * p);
  ctx.restore();
  mono(ctx, k < 6 ? `Level ${k + 1}  ·  ${N.name}` : '', x, by + 56, rgba(mix(N.glow, '#ffffff', 0.4), 1), 17, tw(p, 0.55, 0.45), 'center');
}

// ===================================================================== scene 1: arrival in the visitor's world

const arrival: Renderer = (s) => {
  const { ctx, t, D, pal, plan, assets } = s;
  const pl = s.scene.payload;
  const col = colOf(0, pal);
  const bs = beatsOf(s);
  const bGreet = beat(bs, 'greet');
  const bDetail = beat(bs, 'detail');
  const bEnter = beat(bs, 'enter');
  const bCh = beat(bs, 'challenge');
  const bPain = beat(bs, 'pain');
  const bHook = beat(bs, 'hook');
  const tName = Math.max(0.9, (has(bGreet) ? bGreet.t0 : 0.3) + 0.25);
  // we step inside the world when the narrator says so, or as the challenge begins
  const tWorld = has(bEnter) ? bEnter.t0 : Math.max(tName + 2.2, (has(bCh) ? bCh.t0 : D * 0.35) - 0.4);
  const tPain = has(bPain) ? bPain.t0 : D * 0.55;
  const tHook = has(bHook) ? bHook.t0 : D - 4;
  const tEnters = wordAt(s, bHook, /nebula enters/, 0.7);
  // ECI's character arrives by the gateway at this moment (below); the challenge card has gone by then
  const tMeet = Math.min(tEnters + 0.5, voiceEnd(s) - 1.6);
  const tilt = 1 - E.io(tw(t, tWorld - 0.3, 1.8, E.linear));
  const cam = camera(t, D, { y: 300 * tilt, push: 0.05 });
  const flick = tw(t, tPain, 0.6) * (1 - tw(t, tHook, 0.8));
  // the company's own tile (the reference films' glowing brand tile) is a window onto its world; as the narrator
  // takes us in, the window opens to the whole frame and we are standing inside the business
  const tTile = Math.max(1.4, tName - 0.1);
  const tileA = tw(t, tTile, 0.8, E.outCubic);
  const po0 = (tt: number) => E.io(tw(tt, tWorld - 0.5, 1.5, E.linear));
  const po = po0(t);
  const push = 1 + 0.05 * E.io(tw(t, tTile, Math.max(1, tWorld - 0.5 - tTile), E.linear)) * (1 - po0(t));
  const TILE0 = { x: W / 2 - 390, y: 236, w: 780, h: 356 };
  const TILE = { x: W / 2 - (TILE0.w * push) / 2, y: TILE0.y + TILE0.h / 2 - (TILE0.h * push) / 2, w: TILE0.w * push, h: TILE0.h * push };
  const R = {
    x: lerp(TILE.x, -40, po), y: lerp(TILE.y, -40, po), w: lerp(TILE.w, W + 80, po), h: lerp(TILE.h, H + 80, po),
  };
  ctx.fillStyle = '#060509';
  ctx.fillRect(0, 0, W, H);
  glow(ctx, W / 2, TILE.y + TILE.h / 2, 760, col, 0.14 * tileA * (1 - po));
  ctx.save();
  if (po < 0.999) {
    rr(ctx, R.x, R.y, R.w, R.h, lerp(36, 0, po));
    ctx.clip();
  }
  ctx.globalAlpha *= po > 0.001 ? 1 : tileA;
  const anchors = environment(s, 0, {
    cam, world: 'scatter', worldA: tw(t, tWorld - 0.6, 1.4, E.linear), build: tw(t, tWorld - 0.4, 1.8, E.io), // the world is there as we arrive
    by: 905, ws: 0.92, dim: 0.35 + 0.15 * tilt,
  });
  if (po < 0.999) {
    // the window's glass: dark enough for the logo, lifting as it opens
    ctx.fillStyle = `rgba(10,9,14,${0.62 * (1 - po)})`;
    ctx.fillRect(R.x, R.y, R.w, R.h);
    // one slow light sweep across the tile as the company is named
    const sw = tw(t, tName + 0.3, 1.6, E.io);
    if (sw > 0 && sw < 1) {
      const sx = lerp(R.x - 260, R.x + R.w + 260, sw);
      const g = ctx.createLinearGradient(sx - 160, 0, sx + 160, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, rgba(AMBER, 0.16));
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(R.x, R.y, R.w, R.h);
    }
  }
  ctx.restore();
  if (po < 0.999 && tileA > 0.01) {
    ctx.save();
    ctx.globalAlpha *= tileA * (1 - po);
    ctx.shadowColor = rgba(AMBER, 0.75);
    ctx.shadowBlur = 46;
    ctx.strokeStyle = rgba(mix(AMBER, col, 0.35), 0.85);
    ctx.lineWidth = 2.2;
    rr(ctx, R.x, R.y, R.w, R.h, lerp(36, 0, po));
    ctx.stroke();
    ctx.restore();
  }

  // NEBULA × ECI: the opening mark, then held at the top of the frame for the whole scene
  const intro = tw(t, 0.05, 0.6, E.outCubic);
  const settle = E.io(tw(t, 0.8, 0.9, E.linear));
  const ly = lerp(320, 116, settle);
  const lh = lerp(104, 60, settle);
  const gap = lerp(64, 34, settle);
  const nebW = assets.nebulaLogo?.naturalWidth ? (assets.nebulaLogo.naturalWidth / assets.nebulaLogo.naturalHeight) * lh + lh * 0.56 : lh * 4;
  const eciW = lh * 2.25;
  const x0 = W / 2 - (nebW + gap + eciW) / 2;
  nebulaLogo(ctx, assets.nebulaLogo, x0 + nebW / 2, ly, lh, intro);
  ctx.fillStyle = rgba(INK, 0.35 * intro);
  ctx.fillRect(x0 + nebW + gap / 2 - 1, ly - lh * 0.45, 2, lh * 0.9);
  const ea = tw(t, 0.3, 0.6, E.outCubic);
  eciMark(ctx, x0 + nebW + gap + lh * 0.5, ly, lh * 0.46, pal, t, ea, false);
  txt(ctx, 'ECI', x0 + nebW + gap + lh * 1.08, ly + lh * 0.3, SANS(800, lh * 0.82), INK, 'left', ea);

  // the visitor's company, named as the narrator greets it; it steps aside as we enter its world
  const move = E.io(tw(t, tWorld - 0.4, 1.3, E.linear));
  const greetName = pl.verified || pl.name !== 'Welcome';
  const subj = assets.logo && greetName ? brandSubject(plan, assets, pal, 540, 200) : null;
  const ca = tw(t, tTile, 0.7, E.outCubic);
  const left = move > 0.5;
  const cx = lerp(W / 2, M, move);
  const name = pl.name || 'Welcome';
  // centred: logo in the tile (455), name 690 · aside (top-left grid): logo 250, name 392
  const logoY = lerp(TILE.y + TILE.h / 2, 250, move);
  // no logo (a new company, or the generic welcome): the tile holds the initials, the name sits below it as with a logo
  const named = greetName && name !== 'Welcome';
  const nameY = subj || named ? lerp(700, subj ? 392 : 300, move) : lerp(445, 300, move);
  if (!subj && named) {
    const ini = String(name).split(/\s+/).filter((w: string) => /^[A-Za-z0-9]/.test(w)).slice(0, 2).map((w: string) => w[0].toUpperCase()).join('');
    txt(ctx, ini, W / 2, TILE.y + TILE.h / 2 + 58, SANS(800, 168), rgba(mix(AMBER, col, 0.3), 0.92), 'center', ca * (1 - move));
  }
  if (subj) {
    const sc = lerp(0.8, 0.48, move);
    const w = subj.width * sc;
    const h = subj.height * sc;
    ctx.save();
    ctx.globalAlpha *= ca;
    ctx.drawImage(subj, left ? cx : cx - w / 2, logoY - h / 2, w, h);
    ctx.restore();
  }
  const nz = lerp(fitSize(ctx, name, FONT.eci, 800, 104, W - 2 * M, 54), fitSize(ctx, name, FONT.eci, 800, 64, 720, 36), move);
  kin(ctx, name, cx, nameY, t, { family: FONT.eci, size: nz, weight: 800, t0: tName, fill: INK, align: left ? 'left' : 'center', st: 0.02 });
  const sub = [pl.kicker, pl.place].filter(Boolean).join('  ·  ');
  mono(ctx, sub, cx, nameY + 48, col, 19, tw(t, tName + 0.5, 0.5), left ? 'left' : 'center', left ? 720 : W - 2 * M);
  if (pl.status_tag) evidenceTag(ctx, s.scene.evidence_level || 'UNKNOWN', pl.status_tag, cx, nameY + 86, pal, tw(t, tName + 0.8, 0.5), left ? 'left' : 'center');
  // what the company makes, as the narrator describes it (verified records only)
  const prods: string[] = (pl.products || []).slice(0, 4);
  if (prods.length) {
    const t0 = has(bDetail) ? bDetail.t0 + 0.4 : tWorld + 0.8;
    const step = has(bDetail) ? Math.max(0.3, (bDetail.t1 - bDetail.t0 - 0.9) / Math.max(1, prods.length)) : 0.25;
    const f = SANS(600, 20);
    const ws = prods.map((p) => mw(ctx, p, f) + 34);
    const total = ws.reduce((a, b) => a + b, 0) + (prods.length - 1) * 10;
    let px = left ? M : W / 2 - total / 2;
    const py = nameY + (pl.status_tag ? 130 : 92);
    prods.forEach((p, i) => {
      const a = tw(t, t0 + i * step, 0.5, E.outCubic) * (1 - tw(t, tPain - 0.6, 0.5));
      if (left && px + ws[i] > M + 760) return;
      chip(ctx, p, px, py, { fill: rgba(col, 0.1), stroke: rgba(col, 0.45), text: INK, size: 20, alpha: a });
      px += ws[i] + 10;
    });
  }

  // the information behind the work: places in the world, lit one by one, not yet connected
  const papers: string[] = (pl.papers || []).slice(0, 5);
  const tSrc = has(bCh) ? bCh.t0 : tWorld + 1;
  // an even grid over the right half of the world, so no two labels ever meet
  const spots: Pt[] = papers.map((_, i) => [lerp(1150, W - M - 90, papers.length > 1 ? i / (papers.length - 1) : 0.5), i % 2 ? 640 : 480]);
  void anchors;
  const srcStep = Math.max(0.35, ((has(bCh) ? bCh.t1 : tSrc + 2) - tSrc - 0.4) / Math.max(1, papers.length));
  papers.forEach((p, i) => {
    const pa0 = tw(t, tSrc + i * srcStep, 0.5, E.outCubic) * (1 - tw(t, tEnters + 1.4, 0.8));
    beacon(ctx, spots[i], '', col, pa0, t, i, { flicker: flick, above: 30 });
    // the document drops into place as the challenge is told; during the challenge it cannot be reached (dimmed)
    const fl = flick > 0 ? 1 - 0.35 * flick * (vn(t * 1.6 + i * 2.3, i) > 0.55 ? 1 : 0) : 1;
    bizDoc(ctx, p, spots[i][0], spots[i][1] - 30 - 78 - (1 - pa0) * 24, 118, pa0 * fl, (i % 2 ? 0.05 : -0.06) * (1 - 0.3 * pa0), { seed: i + 3 });
  });
  mono(ctx, 'The information behind the work', W - M, 262, DIM, 15, tw(t, tSrc, 0.5) * (1 - tw(t, tEnters, 0.6)), 'right');
  // the challenge: the connections between them try to form, and break
  if (flick > 0.01) {
    for (let i = 0; i + 1 < spots.length; i++) {
      const ph = (t * 0.7 + i * 0.37) % 1;
      const a = flick * Math.sin(Math.PI * ph) * 0.6;
      const [p, q] = [spots[i], spots[i + 1]];
      ctx.save();
      ctx.strokeStyle = rgba(col, a);
      ctx.setLineDash([6, 10]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(lerp(p[0], q[0], ph * 0.6), lerp(p[1], q[1], ph * 0.6));
      ctx.stroke();
      ctx.restore();
    }
  }
  // the pain, from the sub-sector playbook, while it is being said: industry context, never claimed
  const pa = tw(t, tPain - 0.2, 0.6, E.outCubic) * (1 - tw(t, Math.min(tEnters, tMeet - 0.9), 0.6));
  if (pa > 0.01 && pl.pain) {
    const bw = 900;
    const ft = fitWrap(ctx, pl.pain, FONT.eci, 600, 30, bw - 80, 4, 22, 1.34);
    const bh = 112 + ft.lines.length * ft.lh;
    const by = BOTTOM - bh;
    ctx.save();
    ctx.translate(0, (1 - pa) * 24);
    glass(ctx, M, by, bw, bh, pa, col);
    ctx.globalAlpha *= pa;
    ctx.fillStyle = col;
    ctx.fillRect(M, by + 26, 4, bh - 52);
    mono(ctx, pl.pain_label || 'A common challenge', M + 40, by + 50, col, 15, 1, 'left', bw - 80);
    const painEnd = Math.max(tPain + 1.5, (has(bPain) ? bPain.t1 : tPain + 4) - 0.6);
    ft.lines.forEach((l, i) => txt(ctx, l, M + 40, by + 98 + i * ft.lh, ft.f, INK, 'left', 0.25 + 0.75 * tw(t, tPain + ((painEnd - tPain) * i) / ft.lines.length, 0.5)));
    ctx.restore();
    evidenceTag(ctx, 'SECTOR_LEVEL', pl.pain_tag || 'Industry context · not confirmed for your organisation', M + bw, by - 18 + (1 - pa) * 24, pal, pa, 'right');
  }
  // the hook: "what if it could work together?" — the lights steady; then NEBULA enters through ECI
  const steady = tw(t, tHook, 0.8) * (1 - tw(t, tEnters + 1.2, 0.8));
  if (steady > 0.01) spots.forEach((p, i) => glow(ctx, p[0], p[1], 60, col, 0.5 * steady * (0.6 + 0.4 * Math.sin(t * 3 + i))));
  const beam = tw(t, tEnters - 0.1, 0.9, E.io);
  if (beam > 0) {
    const fade = 1 - tw(t, tEnters + 2.0, 0.8);
    const yEnd = lerp(ly + 30, GATE[1], beam);
    const lg = ctx.createLinearGradient(0, ly, 0, yEnd);
    lg.addColorStop(0, rgba(lv(s.plan, 1).glow, 0));
    lg.addColorStop(1, rgba(mix(lv(s.plan, 1).glow, '#ffffff', 0.4), 0.85 * fade));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = lg;
    ctx.fillRect(W / 2 - 3, ly + 30, 6, yEnd - ly - 30);
    glow(ctx, W / 2, yEnd, 160, lv(s.plan, 1).glow, 0.6 * fade);
    ctx.restore();
  }
  // ECI arrives: Neb steps into the light by the gateway and waves once, then waits
  guide(s, W / 2 + 225, GATE[1] + 40, 205, [[tMeet, 'wave']], tw(t, tMeet - 0.3, 0.5));
  gateway(s, 0, gateP(s));
};

// ===================================================================== level 1: understand, then lay the ground

const level1: Renderer = (s) => {
  const { ctx, t, D } = s;
  const pl = s.scene.payload;
  const k = 1;
  const L = lv(s.plan, k);
  const bs = beatsOf(s);
  const bLearn = beat(bs, 'learn');
  const bEx = beat(bs, 'example');
  const bFound = beat(bs, 'found');
  const tFound = has(bFound) ? bFound.t0 : D * 0.6;
  const tInteg = wordAt(s, bFound, /integration/, 0.85);
  const real = tw(t, tInteg, 1.6, E.io);
  const cam = camera(t, D, { push: 0.05, drift: 14 });
  const by = 800;
  const anchors = environment(s, k, {
    cam, world: 'real', wire: 1 - real, build: tw(t, 0.3, Math.max(2, (has(bLearn) ? bLearn.t1 : tFound) - 0.3), E.io),
    by, ws: 0.84, dim: 0.3 - real * 0.12,
  });
  void anchors;
  // the survey: a plane of light passes over the organisation as the narrator lists what NEBULA learns
  const items: string[] = pl.understand || [];
  const spoken = [/goals/, /people/, /workflows/, /systems/];
  const tItem = items.map((_, i) => {
    if (i < 4) return wordAt(s, bLearn, spoken[i], 0.55 + i * 0.1);
    const b = has(bEx) ? bEx : bLearn;
    return has(b) ? lerp(b.t0 + 0.4, Math.max(b.t0 + 1, b.t1 - 0.4), (i - 4) / 2) : D * 0.4;
  });
  const sx = (i: number) => lerp(M + 200, W - M - 200, i / Math.max(1, items.length - 1));
  // the organisation NEBULA is learning about, from the level's first second ("Level one"): who it is, and a status
  // that follows the narration: learning how it works, then establishing the foundation, then ready for what is next.
  // Each thing understood is linked to it as it is named, so the map of the organisation builds with the voice.
  {
    const { plan, assets, pal } = s;
    // the card follows the title introduction at once (title first, then who the level is about)
    const cA = tw(t, titleSettled(s, 1), 0.4, E.outCubic);
    const cx0 = 560;
    const cy0 = 250;
    const cw0 = 660;
    const ch0 = 150;
    const tiles0: string[] = pl.foundation || [];
    const tLearnW = wordAt(s, bLearn, /learns/, 0.3);
    const tileAt = tiles0.map((_, i) => (i < 4 ? wordAt(s, bFound, [/identity/, /access/, /governance/, /integration/][i], 0.45 + i * 0.12) : tInteg + 0.35 * (i - 3)));
    const nItems = items.filter((_, i) => t >= tItem[i]).length;
    const nTiles = tileAt.filter((x) => t >= x).length;
    const establishing = has(bFound) && t >= tFound;
    const ready = tiles0.length ? t >= tileAt[tileAt.length - 1] + 0.5 : t >= tInteg + 0.5;
    items.forEach((_, i) => {
      const la = tw(t, tItem[i] - 0.05, 0.35, E.outCubic) * (1 - real * 0.8) * cA;
      if (la <= 0.01) return;
      const to: Pt = [sx(i), (i % 2 ? 640 : 540) - (i % 2 ? 40 : 60) - 46];
      const from: Pt = [lerp(cx0 + 40, cx0 + cw0 - 40, i / Math.max(1, items.length - 1)), cy0 + ch0];
      ctx.save();
      ctx.globalAlpha *= la * 0.55;
      ctx.strokeStyle = rgba(L.col, 0.8);
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(from[0], from[1]);
      ctx.lineTo(lerp(from[0], to[0], la), lerp(from[1], to[1], la));
      ctx.stroke();
      ctx.restore();
    });
    if (cA > 0.01) {
      ctx.save();
      ctx.translate(0, (1 - cA) * 16);
      glass(ctx, cx0, cy0, cw0, ch0, cA, L.col);
      ctx.globalAlpha *= cA;
      // the logo when there is one (the wordmark fallback would only repeat the name written beside it)
      let nx = cx0 + 24;
      if (assets.logo) {
        const subj = brandSubject(plan, assets, pal, 260, 120);
        const sc = Math.min(170 / subj.width, 74 / subj.height);
        ctx.drawImage(subj, cx0 + 24, cy0 + 20, subj.width * sc, subj.height * sc);
        nx += subj.width * sc + 20;
      }
      const nm = fitWrap(ctx, plan.company.name || 'Your organisation', FONT.eci, 700, 34, cx0 + cw0 - 24 - nx, 1, 22);
      txt(ctx, nm.lines[0] || '', nx, cy0 + 54, nm.f, INK);
      const sub = plan.company.sub_industry || plan.company.industry_label || '';
      if (sub) mono(ctx, sub, nx, cy0 + 84, L.col, 15, 1, 'left', cx0 + cw0 - 24 - nx);
      const status = ready ? 'Ready for the next level' : establishing ? 'Establishing the foundation' : t >= tLearnW - 0.1 ? 'Learning how you really work' : 'Level 1  ·  your organisation first';
      const prog = ready ? 1 : establishing ? 0.5 + 0.5 * (nTiles / Math.max(1, tiles0.length)) : 0.5 * (nItems / Math.max(1, items.length));
      mono(ctx, status, cx0 + 24, cy0 + 126, establishing || ready ? AMBER : INK, 15, 1, 'left', 380);
      const bx2 = cx0 + 420;
      const bw2 = cw0 - 444;
      rr(ctx, bx2, cy0 + 119, bw2, 7, 3);
      ctx.fillStyle = 'rgba(238,241,247,0.12)';
      ctx.fill();
      rr(ctx, bx2, cy0 + 119, Math.max(7, bw2 * prog), 7, 3);
      ctx.fillStyle = establishing || ready ? AMBER : L.col;
      ctx.fill();
      ctx.restore();
    }
  }
  const s0 = has(bLearn) ? bLearn.t0 + 0.2 : 0.4;
  const s1 = Math.max(s0 + 2, tItem[items.length - 1] + 0.3);
  if (t > s0 && t < s1 + 0.4) {
    const u = clamp((t - s0) / (s1 - s0));
    const x = lerp(M, W - M, E.sine(u));
    const a = 1 - tw(t, s1, 0.4);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a;
    const g = ctx.createLinearGradient(x - 160, 0, x + 6, 0);
    g.addColorStop(0, rgba(L.col, 0));
    g.addColorStop(1, rgba(L.col, 0.2));
    ctx.fillStyle = g;
    ctx.fillRect(x - 160, 412, 166, by - 372); // below the organisation card
    ctx.fillStyle = rgba(mix(L.col, '#ffffff', 0.5), 0.8);
    ctx.fillRect(x, 412, 2, by - 372);
    ctx.restore();
  }
  items.forEach((it, i) => {
    const pt: Pt = [sx(i), i % 2 ? 640 : 540];
    // on the word: front-loaded so the label reads as the word is spoken (most of it visible within 0.1 s)
    const a = tw(t, tItem[i] - 0.05, 0.25, E.outCubic) * (1 - real * 0.8);
    beacon(ctx, pt, it, L.col, a, t, i, { done: t > tItem[i] + 0.5, above: i % 2 ? 40 : 60 });
  });
  // the example, while it is given
  note(s, exampleText(s), COL_X, 128, COL_W, has(bEx) ? tw(t, bEx.t0 - 0.1, 0.5) * (1 - tw(t, bEx.t1 - 0.2, 0.4)) : 0, L.col, exHead(s));
  // the foundation rises under it, each block as it is named
  const tiles: string[] = pl.foundation || [];
  const named = [/identity/, /access/, /governance/, /integration/];
  const n = Math.max(1, tiles.length);
  const tw0 = (W - 2 * M - (n - 1) * 16) / n;
  tiles.forEach((tl, i) => {
    const at = i < 4 ? wordAt(s, bFound, named[i], 0.45 + i * 0.12) : tInteg + 0.35 * (i - 3);
    const a = tw(t, at - 0.1, 0.6, E.outCubic);
    if (a <= 0.01) return;
    const x = M + i * (tw0 + 16);
    const y = by + 34 + (1 - a) * 60;
    ctx.save();
    ctx.globalAlpha *= a;
    const g = ctx.createLinearGradient(0, y, 0, y + 92);
    g.addColorStop(0, mix(L.sky[1], L.col, 0.26));
    g.addColorStop(1, mix(L.sky[0], '#000000', 0.4));
    rr(ctx, x, y, tw0, 92, 14);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(238,241,247,0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = rgba(mix(L.col, '#ffffff', 0.35), 0.9);
    ctx.fillRect(x + 14, y, tw0 - 28, 2);
    glow(ctx, x + tw0 / 2, y, tw0 * 0.5, L.col, 0.16);
    icon(ctx, ['user', 'lock', 'shield', 'db', 'box', 'shield'][i] || 'check', x + 36, y + 46, 22, L.col, 1.8);
    const ft = fitWrap(ctx, tl, FONT.eci, 650, 24, tw0 - 80, 1, 16);
    txt(ctx, ft.lines[0] || tl, x + 64, y + 54, ft.f, INK);
    ctx.restore();
    // the block locks into place as it is named: an amber edge that flares once, then rests
    if (a > 0.98) activate(ctx, x, y, tw0, 92, t, at + 0.45, 14);
  });
  if (tiles.length) mono(ctx, 'The foundation', M, by + 20, L.col, 14, tw(t, tFound, 0.5));
  chapter(s, k, HEAD_A[1], 'Then build the ground.', tFound);
  gateway(s, k, gateP(s));
};

// ===================================================================== level 2: scattered information becomes connected knowledge

/** where the structured fields shine in the sky: a constellation around ECI */
const STARS: Pt[] = [
  [600, 330], [800, 270], [1120, 270], [1320, 330], [520, 470], [1400, 470], [720, 540], [1200, 540],
];

const level2: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  const k = 2;
  const L = lv(s.plan, k);
  const bs = beatsOf(s);
  const bGat = beat(bs, 'gathered');
  const bMeans = beat(bs, 'means');
  const bAsk = beat(bs, 'ask');
  const bEci = beat(bs, 'eci');
  const tEci = has(bEci) ? bEci.t0 : D * 0.5;
  const tExtract = wordAt(s, bEci, /extract/, 0.3);
  const tLink = wordAt(s, bEci, /link/, 0.5);
  const tTrace = wordAt(s, bEci, /trac/, 0.68);
  const tPerm = wordAt(s, bEci, /permissions/, 0.9);
  const lit = tw(t, tPerm, 1.8, E.io);
  const cam = camera(t, D, { push: 0.04, drift: 20 });
  const anchors = environment(s, k, { cam, world: lit > 0.98 ? 'real' : 'scatter', by: 1010, ws: 0.6, dim: 0.35 - lit * 0.15 });
  if (lit > 0.02 && lit < 0.98) {
    ctx.save();
    ctx.globalAlpha = lit;
    world(ctx, s, L, k, cam, { cam, world: 'real', by: 1010, ws: 0.6, dim: 0.2 });
    ctx.restore();
  }
  const hub: Pt = [W / 2, 400];
  const sources: string[] = (pl.sources || []).slice(0, 6);
  const fields: string[] = (pl.fields || []).slice(0, 8);
  // the sources: scattered lights in the world as "documents, emails and systems" are said; named as the narrator names them
  const tScatter = has(bGat) ? wordAt(s, bGat, /documents/, 0.6) : 0.6;
  // evenly across the ground in two alternating rows, so no two names ever meet (world anchors can cluster)
  void anchors;
  // each document enters when the narration reaches it: a document the narrator names ("product catalogues,
  // datasheets and BOMs") on its own word; the others on "documents", "emails" and "systems" as the scatter is
  // described. Nothing is on screen before its words. Named and unnamed documents alternate across the ground.
  const saidAt = sources.map((src) => {
    const w = has(bMeans) ? s.at(src.toLowerCase().split(' ')[0], -1) : -1;
    return w >= 0 && w >= bMeans.t0 - 0.3 && w <= bMeans.t1 + 0.3 ? w : -1;
  });
  const scatterWords = has(bGat)
    ? [wordAt(s, bGat, /documents/, 0.6), wordAt(s, bGat, /emails/, 0.75), wordAt(s, bGat, /systems/, 0.9)]
    : [tScatter, tScatter + 0.4, tScatter + 0.8];
  let unnamed = 0;
  const enterAt = saidAt.map((w) => {
    if (w >= 0) return w - 0.05; // on the word: the card is there as it is said
    const j = unnamed++;
    // more unnamed documents than scatter words: the rest follow the last one, a little apart
    return j < scatterWords.length ? scatterWords[j] - 0.05 : scatterWords[scatterWords.length - 1] + 0.25 * (j - scatterWords.length + 1);
  });
  // places across the ground: named documents take the even places, the others the odd ones between them
  const n6 = sources.length;
  const places = [...Array(n6).keys()].filter((p) => p % 2 === 0).concat([...Array(n6).keys()].filter((p) => p % 2 === 1));
  const byKind = [...sources.keys()].filter((i) => saidAt[i] >= 0).concat([...sources.keys()].filter((i) => saidAt[i] < 0));
  const placeOf = new Map(byKind.map((i, j) => [i, places[j]] as [number, number]));
  const spots: Pt[] = sources.map((_, i) => {
    const p = placeOf.get(i) ?? i;
    return [lerp(M + 200, W - M - 200, n6 > 1 ? p / (n6 - 1) : 0.5), p % 2 ? 905 : 800];
  });
  // "your organisation has gathered years of valuable knowledge": from the level's first words, the knowledge sits in
  // small piles of pages where each document will come from; "scattered" loosens them; each pile gives way as its
  // document is named and comes forward. (Unlabelled pages: no document is named before the voice names it.)
  {
    const tGat0 = has(bGat) ? bGat.t0 : 0.6;
    const tKnow = wordAt(s, bGat, /knowledge/, 0.25);
    const tScat = wordAt(s, bGat, /scattered/, 0.45);
    const loose = tw(t, tScat - 0.05, 0.6, E.outCubic);
    sources.forEach((_, i) => {
      const fade = 1 - tw(t, enterAt[i] - 0.05, 0.3);
      const go0 = tw(t, tEci + 0.2 + i * 0.35, 0.6);
      for (let j = 0; j < 4; j++) {
        const q = i * 4 + j;
        const at0 = lerp(tGat0 + 0.1, Math.max(tGat0 + 0.6, tKnow), (q % 24) / 23);
        const a = tw(t, at0, 0.25, E.outCubic) * fade * (1 - go0);
        if (a <= 0.01) continue;
        const ang = (vn(q * 1.7, 3) - 0.5) * 2.4;
        const dx = (j - 1.5) * 9 + loose * Math.cos(ang + j) * (26 + j * 10);
        const dy = -j * 7 + loose * Math.sin(ang + j) * 18;
        const x = spots[i][0] + dx;
        const y = spots[i][1] - 70 + dy;
        ctx.save();
        ctx.globalAlpha *= a * (0.9 - loose * 0.25);
        ctx.translate(x, y);
        ctx.rotate((vn(q, 5) - 0.5) * 0.5 + loose * (j - 1.5) * 0.12);
        rr(ctx, -16, -21, 32, 42, 4);
        ctx.fillStyle = 'rgba(236,240,246,0.9)';
        ctx.fill();
        ctx.fillStyle = rgba(L.col, 0.7);
        ctx.fillRect(-10, -14, 14, 3);
        ctx.fillStyle = 'rgba(40,46,60,0.3)';
        for (let r = 0; r < 4; r++) ctx.fillRect(-10, -6 + r * 6, r === 3 ? 12 : 20, 2);
        ctx.restore();
      }
    });
  }
  sources.forEach((src, i) => {
    const said = saidAt[i];
    const tNamed = said >= 0 ? said : enterAt[i] + 0.1;
    const appear = tw(t, enterAt[i], 0.3, E.outCubic); // short and front-loaded: present on the word, settled 0.25 s later
    const go = tw(t, tEci + 0.2 + i * 0.35, 1.6, E.linear);
    const named = t >= tNamed && t < tEci - 0.1; // names give way as ECI gathers them
    if (go < 1) {
      beacon(ctx, spots[i], '', L.col, appear * (1 - go), t, i, { flicker: 0.5 * (1 - tw(t, tEci, 0.4)), above: 40 });
      // the document itself floats down into its place in the business as it is mentioned, then waits for ECI
      if (go <= 0 && appear > 0.001) {
        const drop = (1 - appear) * 22;
        bizDoc(ctx, src, spots[i][0], spots[i][1] - 34 - 98 - drop, 150 * lerp(0.95, 1, appear), appear, (i % 2 ? 0.04 : -0.05) * (1 - tw(t, tNamed + 0.3, 0.8)), { seed: i + 11, glowCol: said >= 0 && t >= tNamed && t < tNamed + 1.2 ? AMBER : undefined });
      }
    }
    if (go > 0 && go < 1) {
      // one coordinated inward spiral: every document turns the same way around ECI, closing in as it goes, and is
      // taken in at the centre (nothing ever travels back out)
      const start: Pt = [spots[i][0], spots[i][1] - 34 - 98];
      // an elliptical spiral (flattened like the ground plane): starts exactly at the card, ends at ECI's centre
      const SQ = 0.62;
      const a0 = Math.atan2((start[1] - hub[1]) / SQ, start[0] - hub[0]);
      const r0 = Math.hypot(start[0] - hub[0], (start[1] - hub[1]) / SQ);
      const at = (u: number): Pt => {
        const r = r0 * Math.pow(1 - u, 1.7);
        const th = a0 - 0.8 * Math.PI * E.io(u);
        return [hub[0] + Math.cos(th) * r, hub[1] + Math.sin(th) * r * SQ];
      };
      const trail: Pt[] = [];
      for (let j = 0; j <= 24; j++) trail.push(at(Math.max(0, go - 0.28) + (Math.min(go, 1) - Math.max(0, go - 0.28)) * (j / 24)));
      neon(ctx, () => trim(ctx, trail, 0, 1), L.col, 1.6, 0.55 * (1 - go * 0.5));
      const qd = at(go);
      const wd = lerp(150, 26, E.inCubic(go));
      bizDoc(ctx, src, qd[0], qd[1], wd, 1 - tw(go, 0.82, 0.18), -0.9 * E.io(go) + (i % 2 ? 0.04 : -0.05), { seed: i + 11 });
      glow(ctx, qd[0], qd[1], 30 + 30 * go, mix(L.col, '#ffffff', 0.4), 0.5 * go);
    }
    if (false) {
      const p = spots[i];
      const path = bez(p, [p[0], p[1] - 300], [hub[0] + (p[0] - hub[0]) * 0.3, hub[1] + 240], hub, 40);
      neon(ctx, () => trim(ctx, path, Math.max(0, go - 0.35), go), L.col, 2, 0.9);
      // the document itself travels up into ECI, getting smaller as it is taken in
      const q = along(path, go);
      const sc = lerp(1, 0.35, E.inCubic(go));
      glow(ctx, q[0], q[1], 40, mix(L.col, '#ffffff', 0.4), 0.7);
      ctx.save();
      ctx.translate(q[0], q[1]);
      ctx.rotate((i % 2 ? 0.12 : -0.1) * (1 - go));
      ctx.scale(sc, sc);
      rr(ctx, -24, -30, 48, 60, 6);
      ctx.fillStyle = 'rgba(244,246,250,0.94)';
      ctx.fill();
      ctx.fillStyle = rgba(L.col, 0.9);
      ctx.fillRect(-15, -19, 20, 4);
      ctx.fillStyle = 'rgba(40,46,60,0.35)';
      for (let r = 0; r < 4; r++) ctx.fillRect(-15, -8 + r * 9, r === 3 ? 18 : 30, 3);
      ctx.restore();
      // the document is named on its way in, so the visitor sees what is being organised
      mono(ctx, src, q[0] + 34 * sc + 8, q[1] + 5, INK, 13, 1 - tw(go, 0.6, 0.4), 'left', 280);
    }
    // taken in: one amber ring from ECI as each document arrives
    const tIn = tEci + 0.2 + i * 0.35 + 1.6;
    if (t > tIn && t < tIn + 0.9) {
      const k2 = (t - tIn) / 0.9;
      ctx.save();
      ctx.strokeStyle = rgba(AMBER, 0.7 * (1 - k2));
      ctx.lineWidth = 2;
      circ(ctx, hub[0], hub[1], 56 + k2 * 70);
      ctx.stroke();
      ctx.restore();
    }
  });
  // "what if this knowledge could finally work together?" — tentative links between the lights
  if (has(bAsk)) {
    const a = tw(t, bAsk.t0, 0.5) * (1 - tw(t, tEci, 0.4));
    const askSpan = Math.max(1, Math.min(tEci, bAsk.t1) - bAsk.t0 - 0.3);
    for (let i = 0; i + 1 < spots.length && a > 0.01; i++) {
      const [p, q] = [spots[i], spots[i + 1]];
      const li = tw(t, bAsk.t0 + (i * askSpan) / Math.max(1, spots.length - 1), 0.6, E.outCubic);
      if (li <= 0.01) continue;
      ctx.save();
      ctx.strokeStyle = rgba(L.col, 0.5 * a * li);
      ctx.setLineDash([5, 9]);
      ctx.lineDashOffset = -t * 30;
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.quadraticCurveTo((p[0] + q[0]) / 2, Math.min(p[1], q[1]) - 60, q[0], q[1]);
      ctx.stroke();
      ctx.restore();
    }
  }
  if (has(bAsk)) {
    const qa = tw(t, bAsk.t0, 0.4) * (1 - tw(t, tEci - 0.4, 0.4));
    if (qa > 0.01) {
      const q = bAsk.text.replace(/E C I/g, 'ECI');
      const qf = fitWrap(ctx, q, FONT.eci, 700, 46, W - 2 * M - 200, 2, 30, 1.2);
      ctx.save();
      ctx.globalAlpha *= qa;
      qf.lines.forEach((ln, j) => kin(ctx, ln, W / 2, 400 + j * qf.lh - ((qf.lines.length - 1) * qf.lh) / 2, t, { family: FONT.eci, size: qf.size, weight: 700, t0: bAsk.t0 + j * 0.6, fill: INK, align: 'center', st: 0.025 }));
      ctx.restore();
    }
  }
  // ECI in the sky; the fields it extracts shine out as stars; links draw as "linking" is said
  const ha = tw(t, tEci, 0.7, E.outCubic);
  glow(ctx, hub[0], hub[1], 320, L.glow, 0.28 * ha);
  eciMark(ctx, hub[0], hub[1], 48, pal, t, ha, true);
  fields.forEach((fd, i) => {
    const a = tw(t, tExtract + i * 0.22, 0.5, E.outCubic);
    if (a <= 0.01) return;
    const p = STARS[i];
    const la = tw(t, tLink + i * 0.12, 0.5);
    ctx.save();
    ctx.strokeStyle = rgba(L.col, 0.4 * la);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(hub[0], hub[1]);
    ctx.lineTo(lerp(hub[0], p[0], la), lerp(hub[1], p[1], la));
    ctx.stroke();
    if (i > 0 && la > 0.5) {
      const q = STARS[i - 1];
      ctx.strokeStyle = rgba(L.col, 0.2 * la);
      ctx.beginPath();
      ctx.moveTo(q[0], q[1]);
      ctx.lineTo(p[0], p[1]);
      ctx.stroke();
    }
    ctx.restore();
    // "linking": an amber pulse runs out along each link and the field it reaches flares once
    if (la > 0.02 && la < 1) glow(ctx, lerp(hub[0], p[0], la), lerp(hub[1], p[1], la), 26, AMBER, 0.95);
    const tl = tLink + i * 0.12 + 0.5;
    if (t > tl) glow(ctx, p[0], p[1], 60, AMBER, 0.85 * Math.exp(-(t - tl) * 2.4));
    glow(ctx, p[0], p[1], 42, mix(L.col, '#ffffff', 0.3), 0.8 * a);
    circ(ctx, p[0], p[1], 5);
    ctx.fillStyle = rgba('#ffffff', a);
    ctx.fill();
    const right = p[0] >= hub[0];
    const f = fitWrap(ctx, fd, FONT.eci, 650, 23, 280, 1, 16);
    txt(ctx, f.lines[0] || fd, p[0] + (right ? 18 : -18), p[1] + 8, f.f, INK, right ? 'left' : 'right', a);
  });
  // "tracing every answer to its source": one field traced back down to where it came from
  const tr = tw(t, tTrace, 0.9, E.io) * (1 - tw(t, tPerm + 1.4, 0.6));
  if (tr > 0.01 && fields.length && sources.length) {
    const star = STARS[1];
    const node: Pt = [star[0] - 250, star[1] - 30];
    const sa2 = tw(t, tTrace, 0.5, E.outCubic) * (1 - tw(t, tPerm + 1.4, 0.6));
    // the source sits at the edge of the network; its link draws inward to the field it answers
    ctx.save();
    ctx.setLineDash([6, 7]);
    neon(ctx, () => { ctx.beginPath(); ctx.moveTo(node[0] + 40, node[1]); ctx.lineTo(lerp(node[0] + 40, star[0], tr), lerp(node[1], star[1], tr)); }, AMBER, 2, 0.9 * sa2);
    ctx.restore();
    bizDoc(ctx, sources[0], node[0], node[1], 64, sa2, -0.05, { seed: 11, glowCol: AMBER });
    mono(ctx, `Source  ·  ${sources[0]}`, node[0], node[1] + 58, AMBER, 13, sa2, 'center', 320);
    if (tr >= 0.99) glow(ctx, star[0], star[1], 50, AMBER, 0.7 * sa2);
  }
  if (false) {
    const from = STARS[1];
    const to = spots[0];
    const path = bez(from, [from[0], from[1] + 200], [to[0], to[1] - 260], [to[0], to[1] - 10], 40);
    neon(ctx, () => trim(ctx, path, 0, tr), AMBER, 2, 0.9);
    glow(ctx, to[0], to[1], 50, AMBER, 0.6 * tr);
    // the answer's source: the original document, back in its place, outlined in amber
    const sa2 = tw(t, tTrace + 0.5, 0.5, E.outBack) * (1 - tw(t, tPerm + 1.4, 0.6));
    bizDoc(ctx, sources[0], to[0], to[1] - 34 - 98, 150, sa2, 0, { seed: 11, glowCol: AMBER });
    mono(ctx, `Source  ·  ${sources[0]}`, to[0] + 90, to[1] - 200, AMBER, 14, sa2, 'left', 420);
  }
  // "with the right permissions": a ring of access around the constellation
  const pr = tw(t, tPerm, 0.8, E.outCubic);
  if (pr > 0.01) {
    ctx.save();
    ctx.strokeStyle = rgba(L.col, 0.55 * pr);
    ctx.lineWidth = 2;
    ctx.setLineDash([2, 10]);
    ctx.beginPath();
    ctx.ellipse(hub[0], hub[1] + 20, 520 * pr, 220 * pr, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    icon(ctx, 'lock', hub[0] + 520 * pr * 0.7, hub[1] + 20 - 220 * pr * 0.71, 22, L.col, 2);
    mono(ctx, 'Permission-aware', hub[0] + 520 * 0.7 + 22, hub[1] + 20 - 220 * 0.71 + 6, L.col, 14, pr);
  }
  // what ECI does, each lit as it is said
  const steps: string[] = pl.steps || [];
  const stepAt = [tEci, tExtract, tLink, tTrace, tPerm];
  if (steps.length && has(bEci)) {
    const f = font(FONT.eciMono, 17, 500);
    const sep = 46;
    const ws = steps.map((x) => mw(ctx, x.toUpperCase(), f) + x.length * 3);
    let x = W / 2 - (ws.reduce((a, b) => a + b, 0) + sep * (steps.length - 1)) / 2;
    steps.forEach((st, i) => {
      const on = t >= (stepAt[i] ?? tEci);
      // along the foot of the frame, under the documents (at mid-height it ran through the cards still waiting)
      mono(ctx, st, x, 985, on ? L.col : 'rgba(238,241,247,0.35)', 17, tw(t, tEci - 0.2, 0.5));
      x += ws[i] + sep;
    });
  }
  chapter(s, k, 'Scattered information.', 'Connected knowledge.', tEci);
  gateway(s, k, gateP(s));
};

// ===================================================================== level 3: stop searching, start asking

const level3: Renderer = (s) => {
  const { ctx, t, D, pal, plan } = s;
  const pl = s.scene.payload;
  const k = 3;
  const L = lv(s.plan, k);
  const bs = beatsOf(s);
  const bStart = beat(bs, 'start');
  const bHow = beat(bs, 'how');
  const bEx = beat(bs, 'example');
  const bTrust = beat(bs, 'trust');
  const bNext = beat(bs, 'next');
  const tAsk = wordAt(s, bStart, /start asking/, 0.7);
  const tSend = has(bHow) ? bHow.t0 : D * 0.3;
  const tShown = wordAt(s, bHow, /every source shown/, 0.8);
  const tOpened = has(bTrust) ? wordAt(s, bTrust, /every source opened|opened/, 0.85) : tShown + 3;
  const tOut = has(bNext) ? bNext.t0 : D - 1.6;
  const cam = camera(t, D, { push: 0.06, drift: -16 });
  const anchors = environment(s, k, { cam, world: 'real', by: 900, bx: -330, ws: 0.88, dim: 0.22 });
  const out = tw(t, tOut - 0.2, 0.7);
  // the person asking, somewhere in the business
  const who0 = pick(anchors, 0, [520, 700]);
  const who: Pt = [clamp(who0[0], M + 80, 760), clamp(who0[1], 520, 820)];
  const ra = tw(t, has(bStart) ? bStart.t0 + 0.3 : 0.6, 0.5) * (1 - out * 0.6);
  beacon(ctx, who, pl.role || 'A colleague', L.col, ra, t, 0, { above: 60 });
  // the ECI assistant, as the product looks: the question is typed while "start asking" is said, sent on the next
  // sentence, answered with its sources as "every source shown" is said
  const px = 1040;
  const py = 150;
  const pw = W - M - px;
  const ph = 620;
  const pa = tw(t, has(bStart) ? bStart.t0 + 0.6 : 1, 0.6, E.outCubic) * (1 - out * 0.85);
  const q: string = pl.question || 'Where is the latest approved version, and what does it say?';
  if (pa > 0.01) {
    const qa = tw(t, tSend - 0.3, 0.7);
    if (qa > 0) {
      const path = bez([who[0], who[1] - 110], [who[0] + 200, who[1] - 420], [px - 300, py + 160], [px, py + 150], 40);
      neon(ctx, () => trim(ctx, path, 0, qa), L.col, 2, 0.7 * pa);
    }
    ctx.save();
    ctx.globalAlpha *= pa;
    ctx.translate(0, (1 - pa) * 30);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 60;
    ctx.shadowOffsetY = 24;
    rr(ctx, px, py, pw, ph, 22);
    ctx.fillStyle = ECI.bg;
    ctx.fill();
    ctx.restore();
    rr(ctx, px, py, pw, 64, 22);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = ECI.card;
    ctx.fillRect(px, py, pw, 64);
    ctx.restore();
    eciMark(ctx, px + 40, py + 32, 15, pal, t, 1, false);
    const head = fitWrap(ctx, `ECI  ·  ${plan.company.name}`, FONT.eci, 650, 20, pw - 260, 1, 14);
    txt(ctx, head.lines[0], px + 68, py + 40, head.f, ECI.text);
    mono(ctx, 'Sample workspace', px + pw - 28, py + 39, ECI.muted, 12, 1, 'right');
    const cx = px + 34;
    const cw = pw - 68;
    let y = py + 96;
    const tType = tAsk - 0.2;
    if (t < tSend) {
      const cps = Math.max(28, q.length / Math.max(0.8, tSend - tType - 0.2));
      composer(ctx, cx, py + ph - 100, cw, { text: typed(q, t, tType, cps), caret: true, t, a: tw(t, tType - 0.3, 0.3) });
    } else {
      composer(ctx, cx, py + ph - 100, cw, { t });
      y += userMessage(ctx, q, cx, y, cw, tw(t, tSend, 0.3)) + 16;
      const src: string[] = pl.sources || [];
      const think = Math.max(1.2, Math.min(2.4, (tShown - tSend) * 0.45));
      const steps: Step[] = [
        { verb: 'Searching', done: 'Searched', summary: 'Approved company knowledge', t0: tSend + 0.2, dur: think * 0.45 },
        { verb: 'Reading', done: 'Read', summary: src[0] || 'Source document', t0: tSend + 0.2 + think * 0.5, dur: think * 0.45 },
      ];
      y += toolSteps(ctx, steps, cx, y, cw, t) + 12;
      const ans0 = tSend + 0.3 + think;
      if (t < ans0) workingIndicator(ctx, cx + 6, y + 24, t, tw(t, tSend + 0.3, 0.3));
      else {
        const ans: string = pl.answer || '';
        const cps = Math.max(50, ans.length / Math.max(0.8, tShown - ans0));
        y += assistantText(ctx, ans, cx, y + 22, cw, t, ans0, 21, cps) + 24;
        let sxp = cx + 44;
        src.slice(0, 2).forEach((sname: string, i: number) => {
          const r = eciSourceChip(ctx, sname, sxp, y + 6, tw(t, tShown + i * 0.25, 0.4));
          // each cited source lights amber as "every source shown" is said
          if (r.w) activate(ctx, sxp, y + 6 - r.h / 2, r.w, r.h, t, tShown + i * 0.25 + 0.2, r.h / 2);
          sxp += r.w + 10;
        });
      }
    }
    ctx.restore();
    // the document check of the reference films: the sector template's own document (labelled SAMPLE) comes forward
    // as ECI reads it, a scan line passes, each section is checked as it is reached, and the page shrinks back into
    // the answer as its cited source when "every source shown" is said
    const dspec = pl.doc as { kind: string; title: string; sections: string[] } | undefined;
    if (dspec && dspec.sections?.length && has(bHow)) {
      const r0 = tSend + 0.35;
      const r1 = Math.max(r0 + 2.4, tShown - 0.1);
      const inA = tw(t, r0, 0.6, E.outCubic);
      const back = tw(t, r1, 0.8, E.io);
      if (inA > 0.01 && back < 0.999) {
        ctx.save();
        ctx.fillStyle = `rgba(5,6,10,${0.5 * inA * (1 - back)})`;
        ctx.fillRect(0, 0, px - 24, H);
        ctx.restore();
        const dw = 540;
        const dh = 600;
        const x0 = 200;
        const y0 = 318 + (1 - inA) * 30; // below the level's headline, clear of Neb
        const sc = lerp(1, 0.14, back);
        const tx = lerp(x0, px + 60, back);
        const ty = lerp(y0, py + ph - 200, back);
        const spec: DocSpec = { kind: dspec.kind, title: dspec.title, subject: plan.company.sub_industry || plan.company.industry_label || dspec.title, sections: dspec.sections.slice(0, 5) };
        ctx.save();
        ctx.globalAlpha *= inA * (1 - tw(back, 0.75, 0.25));
        ctx.translate(tx, ty);
        ctx.scale(sc, sc);
        const heads = sampleDoc(ctx, spec, 0, 0, dw, dh, pal, t, plan.company.case === 'C' ? '' : plan.company.name || '');
        const sp = clamp((t - r0 - 0.5) / Math.max(1.2, r1 - r0 - 0.9));
        heads.forEach((hy, i) => {
          const hp = (hy - 150) / (dh - 200);
          const k = clamp((sp - hp) / 0.08);
          if (k <= 0) return;
          ctx.fillStyle = `rgba(46,160,110,${0.16 * k})`;
          rr(ctx, 18, hy - 20, dw - 36, 28, 6);
          ctx.fill();
          ctx.fillStyle = `rgba(46,160,110,${0.9 * k})`;
          ctx.fillRect(18, hy - 20, 4, 28);
          icon(ctx, 'check', dw - 40, hy - 6, 16, '#2ea06e', 2.4);
          void i;
        });
        if (sp > 0 && sp < 1) {
          const yy = 150 + sp * (dh - 200);
          const g = ctx.createLinearGradient(0, yy - 40, 0, yy + 4);
          g.addColorStop(0, rgba(AMBER, 0));
          g.addColorStop(1, rgba(AMBER, 0.28));
          ctx.fillStyle = g;
          ctx.fillRect(0, yy - 40, dw, 44);
          ctx.fillStyle = rgba(AMBER, 0.95);
          ctx.fillRect(0, yy, dw, 2);
        }
        ctx.restore();
        const la = inA * (1 - back);
        mono(ctx, `ECI is reading  ·  ${dspec.title}`, x0, y0 - 22, AMBER, 14, la, 'left', dw);
      }
    }
    // Neb beside the ECI workspace: it waves as the assistant opens, rests while
    // the answer comes, and nods as the sources are shown
    const tOpen = has(bStart) ? bStart.t0 + 0.6 : 1;
    guide(s, px - 140, py + ph, 270, [[tOpen, 'wave'], [tShown + 0.25, 'yes']], pa);
    mono(ctx, 'The assistant answers  ·  a person decides', px, py + ph + 40, DIM, 14, pa, 'left', pw);
    if (has(bTrust)) {
      // the person reviews the cited answer and confirms it: the decision stays with people
      const tc = lerp(bTrust.t0, bTrust.t1, 0.55);
      const ca = tw(t, tc, 0.5, E.outBack) * pa;
      if (ca > 0.01) {
        const r = chip(ctx, `Confirmed by ${pl.role || 'a colleague'}`, px + pw - 34, py + ph - 128, { fill: 'rgba(46,160,110,0.14)', stroke: 'rgba(46,160,110,0.6)', text: '#bfeeda', size: 17, alpha: ca, align: 'right', dot: '#2ea06e' });
        activate(ctx, px + pw - 34 - r.w, py + ph - 128 - r.h / 2, r.w, r.h, t, tc + 0.2, r.h / 2, pa);
      }
    }
    // "every source opened": threads back to where that knowledge lives in the business
    const ta = tw(t, tOpened - 0.4, 1.0, E.io) * pa;
    if (ta > 0) {
      [1, 2].forEach((ai, j) => {
        const to0 = pick(anchors, ai, [300 + j * 200, 760]);
        const to: Pt = [clamp(to0[0], M + 40, 960), clamp(to0[1], 480, 860)];
        const from: Pt = [px, py + 420 + j * 40];
        const path = bez(from, [from[0] - 200, from[1]], [to[0] + 160, to[1] - 260], [to[0], to[1] - 20], 40);
        neon(ctx, () => trim(ctx, path, 0, ta), L.col, 1.6, 0.75);
        glow(ctx, to[0], to[1], 46, L.col, 0.6 * ta);
      });
    }
  }
  // the example the narrator gives, on the left under the headline
  note(s, exampleText(s), M, BOTTOM, 780, has(bEx) ? tw(t, bEx.t0 - 0.1, 0.5) * (1 - tw(t, (has(bTrust) ? bTrust.t1 : bEx.t1) - 0.2, 0.4)) : 0, L.col, exHead(s), true);
  chapter(s, k, 'Stop searching.', 'Start asking.', tAsk);
  gateway(s, k, gateP(s));
};

// ===================================================================== level 4: from answers to governed action

const ROUTE = bez([60, 990], [620, 700], [1240, 1080], [1860, 780], 90);
const STOP_U = [0.12, 0.33, 0.68, 0.9];
const GATE_U = 0.5;

/** a step of the agent's task at its station: a pillar of light up to a glass card, and the system it uses */
function station(ctx: Ctx, p: Pt, text: string, system: string, col: string, a: number, done: boolean, up: number) {
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= a;
  const lg = ctx.createLinearGradient(p[0], p[1], p[0], p[1] - up);
  lg.addColorStop(0, rgba(done ? col : '#eef1f7', 0.7));
  lg.addColorStop(1, rgba(done ? col : '#eef1f7', 0.05));
  ctx.fillStyle = lg;
  ctx.fillRect(p[0] - 1.5, p[1] - up, 3, up);
  glow(ctx, p[0], p[1], 40, done ? col : '#eef1f7', done ? 0.8 : 0.3);
  circ(ctx, p[0], p[1], 6);
  ctx.fillStyle = done ? mix(col, '#ffffff', 0.5) : 'rgba(238,241,247,0.7)';
  ctx.fill();
  ctx.restore();
  const ft = fitWrap(ctx, text, FONT.eci, 600, 21, 300, 4, 16, 1.26);
  const w = 370;
  const h = 36 + ft.lines.length * ft.lh + (system ? 26 : 0);
  const bx = clamp(p[0] - w / 2, 40, W - 40 - w);
  const by = p[1] - up - h;
  glass(ctx, bx, by, w, h, a, done ? col : undefined);
  ctx.save();
  ctx.globalAlpha *= a;
  if (done) icon(ctx, 'check', bx + 26, by + 32, 18, col, 2.2);
  ft.lines.forEach((l, i) => txt(ctx, l, bx + 50, by + 38 + i * ft.lh, ft.f, INK));
  if (system) mono(ctx, system, bx + 50, by + h - 16, done ? col : DIM, 13, 1, 'left', w - 70);
  ctx.restore();
}

const level4: Renderer = (s) => {
  const { ctx, t, D } = s;
  const pl = s.scene.payload;
  const k = 4;
  const L = lv(s.plan, k);
  const bs = beatsOf(s);
  const bMove = beat(bs, 'move');
  const bGate = beat(bs, 'gate');
  const bLog = beat(bs, 'log');
  const bEx = beat(bs, 'example');
  const bNext = beat(bs, 'next');
  const tTasks = wordAt(s, bMove, /multi.?step tasks/, 0.6);
  const tGate = has(bGate) ? bGate.t0 : D * 0.42;
  const tAppr = wordAt(s, bGate, /approves/, 0.85);
  const tEnd = Math.max(tAppr + 3, (has(bNext) ? bNext.t0 : D - 1.2) - 0.3);
  const cam = camera(t, D, { push: 0.04, drift: 26 });
  environment(s, k, { cam, world: 'real', by: 720, ws: 0.62, dim: 0.42 });
  // the agent travels the task's first steps while "multi-step tasks with approved tools" is said, reaches the
  // approval checkpoint as the narrator gets there, waits for the person, and completes the rest afterwards
  const t0 = Math.max(0.8, tTasks - 0.6);
  const reach = Math.max(t0 + 2, tGate + 0.3);
  const open = tAppr + 0.7;
  const uAt = (tt: number) =>
    tt < reach ? lerp(0.03, GATE_U, E.io(clamp((tt - t0) / (reach - t0)))) : tt < open ? GATE_U : lerp(GATE_U, 0.95, E.io(clamp((tt - open) / Math.max(1, tEnd - open))));
  const u = uAt(t);
  // when the agent reaches each step (u only grows with time): the step executes there
  const reachedAt = STOP_U.map((su) => {
    if (uAt(tEnd + 5) < su) return -1;
    let lo = t0;
    let hi = tEnd + 5;
    for (let j = 0; j < 22; j++) {
      const mid = (lo + hi) / 2;
      if (uAt(mid) >= su) hi = mid;
      else lo = mid;
    }
    return hi;
  });
  // the route is part of the level from its first frame (no bare background); it lights up as the agent sets off
  const ra = Math.max(0.55 * tw(t, 0.05, 0.4), tw(t, t0 - 0.6, 0.6));
  ctx.save();
  ctx.globalAlpha *= ra;
  ctx.strokeStyle = rgba(L.col, 0.18);
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ROUTE.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.stroke();
  ctx.restore();
  if (t > t0) neon(ctx, () => trim(ctx, ROUTE, 0, u), L.col, 3, 0.95);
  // "an organisation needs more than answers": the answer from Level 3 is on screen from the first second; "next, work
  // begins to move": the work item it leads to leaves the answer and goes to the start of the route, where the agent
  // picks it up (the same document then rides with the agent)
  {
    const ans: string = (pl.steps || [])[0] || 'The approved procedure, with its source cited';
    const tAns = has(bMove) ? bMove.t0 : 0.8;
    const tMoveW0 = wordAt(s, bMove, /move/, 0.25);
    // the handover card follows the title introduction at once; it carries the Level 3 answer before agents are explained
    const tCard = titleSettled(s, 4);
    // "work begins" on the word, but never before the answer has been readable for a moment
    const tMoveW = Math.max(tMoveW0, tCard + 0.65);
    const aA = tw(t, tCard, 0.4, E.outCubic) * (1 - tw(t, tGate - 0.3, 0.6));
    const ax = 820;
    const ay = 250;
    const aw = 520;
    const ah = 176;
    if (aA > 0.01) {
      ctx.save();
      ctx.translate(0, (1 - tw(t, tCard, 0.4, E.outCubic)) * 16);
      glass(ctx, ax, ay, aw, ah, aA, LEVELS[3].col);
      ctx.globalAlpha *= aA;
      mono(ctx, 'From Level 3  ·  the answer', ax + 24, ay + 34, LEVELS[3].col, 13);
      const af = fitWrap(ctx, ans, FONT.eci, 600, 22, aw - 48, 2, 17, 1.3);
      af.lines.forEach((ln, j) => txt(ctx, ln, ax + 24, ay + 72 + j * af.lh, af.f, INK));
      const moving = t >= tMoveW - 0.05;
      chip(ctx, moving ? 'Work begins' : 'An answer, not yet action', ax + 24, ay + ah - 30, { fill: moving ? rgba(AMBER, 0.14) : 'rgba(20,24,33,0.6)', stroke: moving ? rgba(AMBER, 0.6) : 'rgba(238,241,247,0.2)', text: moving ? AMBER : DIM, size: 14, dot: moving ? AMBER : undefined, alpha: tw(t, Math.max(tAns + 0.3, tCard + 0.2), 0.3) });
      ctx.restore();
      if (t >= tMoveW && aA > 0.95 && t < tMoveW + 1.4) activate(ctx, ax, ay, aw, ah, t, tMoveW + 0.1, 14, aA);
    }
    // the work item: rests at the answer, then travels to the agent's starting point as "work begins to move"
    if (t < t0) {
      const doc = docsOf(s)[0] || '';
      const p0: Pt = [ax + aw - 70, ay + ah + 40];
      const pa = along(ROUTE, uAt(t0));
      const p1: Pt = [clamp(pa[0] + 4, 140, W - 140), pa[1] - 130];
      const k3 = E.io(clamp((t - tMoveW) / Math.max(0.6, t0 - tMoveW)));
      const da = tw(t, Math.max(tAns + 0.8, tCard + 0.3), 0.35, E.outCubic);
      if (da > 0.01) bizDoc(ctx, doc, lerp(p0[0], p1[0], k3), lerp(p0[1], p1[1], k3), lerp(100, 120, k3), da, Math.sin(t * 1.3) * 0.015, { seed: 41 });
    }
  }
  const steps: string[] = (pl.steps || []).slice(0, 4);
  const systems: string[] = pl.systems || [];
  steps.forEach((st, i) => {
    const p = along(ROUTE, STOP_U[i]);
    // each step's place on the route is marked from the start; its card enters when the agent gets there
    ctx.save();
    ctx.globalAlpha *= 0.6 * tw(t, 0.1 + i * 0.06, 0.4);
    circ(ctx, p[0], p[1], 6);
    ctx.strokeStyle = rgba(L.col, 0.8);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    const enter = reachedAt[i] >= 0 ? Math.max(t0 - 0.4 + i * 0.2, reachedAt[i] - 1.3) : tEnd;
    station(ctx, p, st, systems[i] || '', L.col, tw(t, enter, 0.5, E.outCubic), u >= STOP_U[i], i % 2 ? 150 : 250);
    // executed: the step flares amber once as the agent carries it out with its approved tool
    const rt = reachedAt[i];
    if (rt >= 0 && t > rt) {
      const k2 = t - rt;
      glow(ctx, p[0], p[1], 90, AMBER, 0.9 * Math.exp(-k2 * 2.2));
      if (k2 < 0.8) {
        ctx.save();
        ctx.strokeStyle = rgba(AMBER, 0.8 * (1 - k2 / 0.8));
        ctx.lineWidth = 2;
        circ(ctx, p[0], p[1], 12 + k2 * 60);
        ctx.stroke();
        ctx.restore();
      }
    }
  });
  // the approval checkpoint: lit as the narrator gets to it; the person approves on the word; the barrier lifts
  const g = along(ROUTE, GATE_U);
  const ga = tw(t, t0, 0.5) * (0.45 + 0.55 * tw(t, tGate - 0.2, 0.5));
  const lift = tw(t, open - 0.3, 0.5, E.outCubic);
  const waiting = t >= reach - 0.2 && t < tAppr;
  // amber while the action waits for a person; the level's colour once it is approved
  const gcol = mix(AMBER, L.col, tw(t, tAppr, 0.4));
  ctx.save();
  ctx.globalAlpha *= ga;
  ctx.strokeStyle = rgba(mix(gcol, '#ffffff', 0.3), 0.9);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(g[0] - 70, g[1] + 20);
  ctx.lineTo(g[0] - 70, g[1] - 120);
  ctx.moveTo(g[0] + 70, g[1] + 20);
  ctx.lineTo(g[0] + 70, g[1] - 120);
  ctx.stroke();
  ctx.save();
  ctx.translate(g[0] - 70, g[1] - 60);
  ctx.rotate(-lift * 1.2);
  ctx.fillStyle = rgba(gcol, 0.9);
  ctx.fillRect(0, -5, 140, 10);
  ctx.restore();
  ctx.restore();
  glow(ctx, g[0] + 140, g[1] - 70, 70, gcol, (waiting ? 0.55 + 0.25 * Math.sin(t * 2.4) : 0.3) * ga);
  icon(ctx, 'user', g[0] + 140, g[1] - 70, 34, mix(gcol, '#ffffff', 0.4), 2.2);
  const gl = t < reach - 0.2 ? 'Approval' : t < tAppr ? 'Waiting for approval' : 'Approved';
  mono(ctx, `${gl}  ·  ${pl.gate || 'a person'}`, g[0], g[1] + 62, mix(gcol, '#ffffff', 0.3), 15, ga, 'center', 900);
  const stamp = tw(t, tAppr, 0.4, E.outBack);
  if (stamp > 0) {
    const fade = 1 - tw(t, open + 1.6, 0.6);
    ctx.save();
    ctx.translate(g[0], g[1] - 230);
    ctx.rotate(-0.12);
    const sc = lerp(2.2, 1, clamp(stamp));
    ctx.scale(sc, sc);
    ctx.globalAlpha *= clamp(stamp) * fade;
    rr(ctx, -116, -30, 232, 60, 10);
    ctx.strokeStyle = mix(L.col, '#ffffff', 0.3);
    ctx.lineWidth = 3;
    ctx.stroke();
    txt(ctx, 'APPROVED', 0, 12, font(FONT.eciMono, 30, 500), mix(L.col, '#ffffff', 0.3), 'center');
    ctx.restore();
  }
  if (t > t0) {
    const p = along(ROUTE, u);
    glow(ctx, p[0], p[1], 90, L.glow, 0.85);
    circ(ctx, p[0], p[1], 9);
    ctx.fillStyle = '#fff4ea';
    ctx.fill();
    mono(ctx, 'ECI agent', p[0], p[1] + 44, INK, 13, tw(t, t0, 0.5) * (1 - tw(t, reach, 0.5)), 'center');
    // the work itself: the sector's document rides with the agent, waits at the checkpoint, and is approved on the word
    const doc = docsOf(s)[0] || '';
    const st = t < reach - 0.2 ? 'In progress' : t < tAppr ? 'Waiting for approval' : t < tEnd ? 'Approved  ·  executing' : 'Completed';
    const scol = t < reach - 0.2 ? DIM : t < tAppr ? AMBER : L.col;
    const stamp = t < reach - 0.2 ? '' : t < tAppr ? 'AWAITING APPROVAL' : 'APPROVED';
    bizDoc(ctx, doc, clamp(p[0] + 4, 140, W - 140), p[1] - 130, 120, 1, Math.sin(t * 1.3) * 0.015, { seed: 41, stamp, stampCol: t < tAppr ? AMBER : '#2ea06e', glowCol: t >= tAppr && t < tAppr + 1.2 ? '#2ea06e' : undefined });
    mono(ctx, st, clamp(p[0] + 4, 140, W - 140), p[1] - 40, scol, 12, tw(t, t0, 0.5), 'center', 260);
  }
  // "every step is recorded": the activity log fills in, in the right column
  let ny = 128;
  if (has(bLog)) {
    const a = tw(t, bLog.t0 - 0.1, 0.5);
    const rows = steps.length ? steps : ['Request received', 'Checked against the rules', 'Approved', 'Completed'];
    const fits = rows.map((r) => fitWrap(ctx, r, FONT.eci, 500, 19, COL_W - 140, 2, 15, 1.25));
    const rowH = fits.map((f) => 18 + f.lines.length * f.lh);
    const h = 70 + rowH.reduce((x, y) => x + y, 0);
    glass(ctx, COL_X, ny, COL_W, h, a, L.col);
    mono(ctx, 'Activity log  ·  recorded', COL_X + 28, ny + 42, L.col, 14, a);
    let ry = ny + 84;
    rows.forEach((_, i) => {
      const ra2 = tw(t, bLog.t0 + 0.3 + i * 0.35, 0.4) * a;
      mono(ctx, `0${i + 1}`, COL_X + 28, ry, DIM, 13, ra2);
      fits[i].lines.forEach((l, j) => txt(ctx, l, COL_X + 70, ry + j * fits[i].lh, fits[i].f, INK, 'left', ra2));
      if (ra2 > 0.5) icon(ctx, 'check', COL_X + COL_W - 36, ry - 6, 16, L.col, 2);
      ry += rowH[i];
    });
    ny += h + 40;
  }
  // the example: the playbook's ECI journey for this sub-sector, while it is said
  note(s, bEx.text.replace(/E C I/g, 'ECI'), COL_X, ny, COL_W, has(bEx) ? tw(t, bEx.t0 - 0.1, 0.5) * (1 - tw(t, bEx.t1 - 0.1, 0.4)) : 0, L.col, exHead(s));
  chapter(s, k, HEAD_A[4], 'to governed action.', tGate);
  gateway(s, k, gateP(s));
};

// ===================================================================== level 5: every team, one flow

/** the first point of a lane (bottom-up) that is above height y */
function uAbove(path: Pt[], y: number) {
  let lo = 0;
  let hi = 1;
  for (let j = 0; j < 20; j++) {
    const m = (lo + hi) / 2;
    if (along(path, m)[1] > y) lo = m;
    else hi = m;
  }
  return hi;
}

const level5: Renderer = (s) => {
  const { ctx, t, D } = s;
  const pl = s.scene.payload;
  const k = 5;
  const L = lv(s.plan, k);
  const bs = beatsOf(s);
  const bView = beat(bs, 'view');
  const bVis = beat(bs, 'vis');
  const bEx = beat(bs, 'example');
  const bKeep = beat(bs, 'keep');
  const bNext = beat(bs, 'next');
  const tView = has(bView) ? bView.t0 : 0.4;
  const tKeep = has(bKeep) ? bKeep.t0 : D * 0.65;
  const tReplace = wordAt(s, bKeep, /does not replace/, 0.75);
  const cam = camera(t, D, { s: 1.04, push: -0.05, drift: 10 });
  environment(s, k, { cam, world: 'real', by: 740, ws: 0.56, dim: 0.3, sun: lerp(lv(s.plan, 5).sun, lv(s.plan, 5).sun + 0.12, has(bNext) ? tw(t, bNext.t0, 2) : 0) });
  const hub: Pt = [W / 2, 742];
  const lanes: string[] = (pl.lanes || []).slice(0, 4);
  const n = Math.max(1, lanes.length);
  // the teams' lanes draw in one by one as the whole organisation "comes into view"
  const viewSpan = Math.max(1.6, (has(bView) ? bView.t1 : tView + 3) - tView - 0.4);
  const paths: Pt[][] = lanes.map((_, i) => {
    const x = lerp(300, W - 300, n === 1 ? 0.5 : i / (n - 1));
    return bez([x, 1080], [x, 920], [lerp(x, hub[0], 0.7), 800], hub, 50);
  });
  paths.forEach((path, i) => {
    const t0 = tView + (i * viewSpan) / n;
    const la = tw(t, t0, 0.6);
    ctx.save();
    // the teams' lanes are laid down from the first frame; each lights up as the organisation "comes into view"
    ctx.globalAlpha *= Math.max(0.5 * tw(t, 0.05, 0.4), la);
    ctx.strokeStyle = rgba(L.col, 0.16);
    ctx.lineWidth = 18;
    ctx.beginPath();
    path.forEach((p, j) => (j ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
    ctx.restore();
    neon(ctx, () => trim(ctx, path, 0, tw(t, t0, 1.0, E.io)), L.col, 2, 0.8 * la);
    if (t > t0 + 1) {
      for (let j = 0; j < 2; j++) {
        const ph = (t * 0.16 + j / 2 + i * 0.13) % 1;
        const p = along(path, ph);
        glow(ctx, p[0], p[1], 30, L.glow, 0.75 * Math.sin(Math.PI * ph) * la);
      }
    }
    const ft = fitWrap(ctx, lanes[i], FONT.eci, 650, 23, 340, 2, 16, 1.2);
    const lx = clamp(path[0][0], 200, W - 200);
    // a quiet plate behind the team's name, so its lane line never runs through the words
    const lw = Math.max(...ft.lines.map((l) => mw(ctx, l, ft.f))) + 28;
    const top = 978 - (ft.lines.length - 1) * ft.lh - ft.size - 6;
    ctx.save();
    ctx.globalAlpha *= la * 0.82;
    rr(ctx, lx - lw / 2, top, lw, (ft.lines.length - 1) * ft.lh + ft.size + 18, 10);
    ctx.fillStyle = 'rgba(12,16,24,0.78)';
    ctx.fill();
    ctx.restore();
    ft.lines.forEach((l, j) => txt(ctx, l, lx, 978 - (ft.lines.length - 1 - j) * ft.lh, ft.f, INK, 'center', la));
  });
  glow(ctx, hub[0], hub[1], 150, L.glow, 0.5 * tw(t, tView, 0.8));
  // the one operations view the narrator describes: every team, its owner and where its work stands
  // the ECI application itself (the WORK window of the real product): its operations view opens as the organisation
  // "comes into view"; owners, approvals, hand-offs and exceptions appear in it as they are named; then the systems
  // it connects to, not replaces, are listed in the same window
  const tWin = Math.max(tView + 0.4, arrivalT(s) + 2.9);
  const winA = tw(t, tWin, 0.6, E.outCubic) * (1 - gateP(s));
  if (winA > 0.01) {
    const wx = M;
    const wy = 300;
    const ww = 820;
    const wh = 420;
    const main = appWindow(ctx, { x: wx, y: wy, w: ww, h: wh, company: s.plan.company.name || '', pal: s.pal, alpha: winA, section: 'WORK', nav: 'My Tasks', compact: true });
    ctx.save();
    ctx.globalAlpha *= winA;
    const keepOn = tw(t, tKeep - 0.1, 0.5);
    // operations view
    const va = 1 - keepOn;
    if (va > 0.01) {
      ctx.save();
      ctx.globalAlpha *= va;
      txt(ctx, 'Operations  ·  one flow', main.x, main.y + 6, SANS(700, 20), ECI.text);
      const tOwn = wordAt(s, bVis, /owners/, 0.15);
      const tApp = wordAt(s, bVis, /approvals/, 0.3);
      const tHo = wordAt(s, bVis, /hand ?offs?/, 0.45);
      const tExc = /exception/i.test(bVis.text) ? wordAt(s, bVis, /exceptions/, 0.6) : -1;
      lanes.forEach((ln, i) => {
        const ra = tw(t, tWin + 0.3 + i * 0.25, 0.4);
        const yy = main.y + 46 + i * 62;
        ctx.save();
        ctx.globalAlpha *= ra;
        rr(ctx, main.x, yy, main.w, 52, 10);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = ECI.line;
        ctx.lineWidth = 1;
        ctx.stroke();
        const ft = fitWrap(ctx, ln, FONT.eci, 650, 17, main.w * 0.45, 1, 12);
        txt(ctx, ft.lines[0] || ln, main.x + 16, yy + 32, ft.f, ECI.text);
        if (has(bVis) && t >= tOwn) {
          const oa = tw(t, tOwn + i * 0.12, 0.35);
          ctx.save();
          ctx.globalAlpha *= oa;
          circ(ctx, main.x + main.w * 0.52, yy + 26, 12);
          ctx.fillStyle = ECI.subtle;
          ctx.fill();
          icon(ctx, 'user', main.x + main.w * 0.52, yy + 26, 14, ECI.primary, 1.8);
          txt(ctx, 'Owner', main.x + main.w * 0.52 + 20, yy + 31, font(FONT.eciMono, 12, 500), ECI.muted);
          ctx.restore();
        }
        const st = i === 1 && tApp >= 0 && t >= tApp ? (t >= tHo && tHo >= 0 ? 'Hand-off  →' : 'Awaiting approval') : i === 2 && t >= tHo && tHo >= 0 ? 'Received' : i === 3 && tExc >= 0 && t >= tExc ? 'Exception' : 'On track';
        const sc = st === 'On track' || st === 'Received' ? ECI.ok : st === 'Exception' ? ECI.accent : '#b06a12';
        chip(ctx, st, main.x + main.w - 14, yy + 26, { fill: rgba(sc, 0.1), stroke: rgba(sc, 0.4), text: sc, size: 13, align: 'right', dot: sc });
        ctx.restore();
        if (st !== 'On track') activate(ctx, main.x, yy, main.w, 52, t, st === 'Awaiting approval' ? tApp : st === 'Exception' ? tExc : tHo, 10, ra * va);
      });
      ctx.restore();
    }
    // the systems they already use, connected and kept
    const systems5: string[] = (pl.systems || []).slice(0, 5);
    if (keepOn > 0.01 && systems5.length) {
      ctx.save();
      ctx.globalAlpha *= keepOn;
      txt(ctx, tReplace >= 0 && t >= tReplace ? 'Connected  ·  not replaced' : 'The systems you already use', main.x, main.y + 6, SANS(700, 20), ECI.text);
      systems5.forEach((sy, i) => {
        const a = tw(t, tKeep + i * 0.15, 0.4);
        const yy = main.y + 46 + i * 52;
        ctx.save();
        ctx.globalAlpha *= a;
        rr(ctx, main.x, yy, main.w, 42, 10);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = ECI.line;
        ctx.stroke();
        icon(ctx, 'db', main.x + 22, yy + 21, 16, ECI.primary, 1.8);
        const ft = fitWrap(ctx, sy, FONT.eci, 600, 17, main.w - 220, 1, 12);
        txt(ctx, ft.lines[0] || sy, main.x + 44, yy + 27, ft.f, ECI.text);
        if (tReplace >= 0 && t >= tReplace) chip(ctx, 'Connected', main.x + main.w - 14, yy + 21, { fill: rgba(ECI.ok, 0.1), stroke: rgba(ECI.ok, 0.4), text: ECI.ok, size: 13, align: 'right', dot: ECI.ok });
        ctx.restore();
        // each system linked to the shared flow
        ctx.save();
        ctx.globalAlpha *= a * 0.55;
        ctx.strokeStyle = rgba(L.col, 0.8);
        ctx.setLineDash([3, 6]);
        ctx.beginPath();
        ctx.moveTo(wx + ww, yy + 21);
        ctx.lineTo(hub[0], hub[1] - 20);
        ctx.stroke();
        ctx.restore();
      });
      ctx.restore();
    }
    ctx.restore();
  }
  // what becomes visible, each as it is named
  const tags = ['Owner', 'Approval', 'Hand-off', 'Exception'];
  const words = [/owners/, /approvals/, /hand ?offs?/, /exceptions/];
  const endVis = has(bVis) ? bVis.t1 : tKeep;
  tags.forEach((tg, i) => {
    if (!paths.length) return;
    if (i === 3 && !/exception/i.test(bVis.text)) return;
    const at = wordAt(s, bVis, words[i], 0.15 + i * 0.12);
    const a = tw(t, at - 0.1, 0.4) * (1 - tw(t, Math.max(endVis, tKeep) + 0.4, 0.5));
    const p = along(paths[i % paths.length], 0.42 + (i % 2) * 0.14);
    chip(ctx, tg, p[0] + 24, p[1] - 30, { fill: 'rgba(20,24,33,0.86)', stroke: rgba(L.col, 0.6), text: INK, size: 19, alpha: a, dot: L.col });
  });
  // "owners": each team's lane gets its owner
  if (paths.length && has(bVis)) {
    const tOwn = wordAt(s, bVis, /owners/, 0.15);
    paths.forEach((path, i) => {
      const a = tw(t, tOwn + i * 0.15, 0.4) * (1 - tw(t, tKeep + 0.4, 0.5));
      if (a <= 0.01) return;
      const p = along(path, uAbove(path, 905));
      ctx.save();
      ctx.globalAlpha *= a;
      circ(ctx, p[0], p[1], 22);
      ctx.fillStyle = 'rgba(20,24,33,0.92)';
      ctx.fill();
      ctx.strokeStyle = rgba(L.col, 0.7);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      icon(ctx, 'user', p[0], p[1], 22, mix(L.col, '#ffffff', 0.3), 2);
      ctx.restore();
      activate(ctx, p[0] - 22, p[1] - 22, 44, 44, t, tOwn + i * 0.15 + 0.2, 22, a);
    });
    // "hand-offs": a piece of work passes from one team to the next through the shared flow, in amber
    const tHand = wordAt(s, bVis, /hand ?offs?/, 0.4);
    for (let h = 0; h + 1 < Math.min(3, paths.length); h++) {
      const p = clamp((t - tHand - h * 1.5) / 1.4);
      const end = 1 - tw(t, tKeep + 0.4, 0.5);
      if (p <= 0 || end <= 0.01) continue;
      const q = p < 0.5 ? along(paths[h], lerp(uAbove(paths[h], 905), 1, E.io(p * 2))) : along(paths[h + 1], lerp(1, uAbove(paths[h + 1], 905), E.io((p - 0.5) * 2)));
      glow(ctx, q[0], q[1], 48, AMBER, 0.9 * end);
      ctx.save();
      ctx.globalAlpha *= end;
      ctx.restore();
      bizDoc(ctx, docsOf(s)[h + 1] || docsOf(s)[0] || 'Document', q[0], q[1] - 30, 54, end, 0.08, { seed: 60 + h });
      const hd = docsOf(s)[h + 1] || docsOf(s)[0] || '';
      if (hd) mono(ctx, `${hd}  ·  to ${lanes[h + 1] || 'the next team'}`, q[0] + 22, q[1] - 22, INK, 13, end * (1 - tw(p, 0.9, 0.1)), 'left', 420);
      if (p >= 1) {
        const d = along(paths[h + 1], uAbove(paths[h + 1], 905));
        glow(ctx, d[0], d[1], 70, AMBER, 0.8 * Math.exp(-(t - tHand - h * 1.5 - 1.4) * 2.2) * end);
      }
    }
  }
  // a trade-off where two lanes meet, decided by a person, as "who owns the next action" / "what comes next" is said
  if (paths.length > 1 && has(bVis)) {
    const at = wordAt(s, bVis, /next action|what comes next|become visible/, 0.7);
    const ta = tw(t, at, 0.5) * (1 - tw(t, tKeep + 0.4, 0.5));
    const p = along(paths[1], 0.72);
    ctx.save();
    ctx.globalAlpha *= ta;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    circ(ctx, p[0], p[1], 26 + 6 * Math.sin(t * 5));
    ctx.stroke();
    ctx.restore();
    icon(ctx, 'user', p[0] - 50, p[1] - 6, 26, '#ffffff', 2);
    mono(ctx, 'Trade-off  ·  a person decides', p[0] - 80, p[1] - 50, INK, 14, ta, 'right');
  }
  // the example, in the right column, while it is given
  note(s, exampleText(s), COL_X, 128, COL_W, has(bEx) ? tw(t, bEx.t0 - 0.1, 0.5) * (1 - tw(t, bEx.t1 - 0.1, 0.4)) : 0, L.col, exHead(s));
  // the systems they already use connect in; "it does not replace them": they stay, connected
  const systems: string[] = (pl.systems || []).slice(0, 5);
  const sa = 0; // now listed inside the ECI window above
  if (systems.length && sa > 0) {
    mono(ctx, tReplace >= 0 && t >= tReplace ? 'Connected  ·  not replaced' : 'The systems you already use', W / 2, 320, L.col, 16, sa, 'center');
    const f = SANS(600, 21);
    const ws = systems.map((x) => mw(ctx, x, f) + (t >= tReplace ? 66 : 40));
    const total = ws.reduce((a, b) => a + b, 0) + (systems.length - 1) * 14;
    let x = W / 2 - total / 2;
    systems.forEach((sy, i) => {
      const a = tw(t, tKeep + i * 0.15, 0.4);
      const r = chip(ctx, sy, x, 360, { fill: 'rgba(20,24,33,0.86)', stroke: rgba(L.col, 0.55), text: INK, size: 21, alpha: a, dot: t >= tReplace ? L.col : undefined });
      ctx.save();
      ctx.globalAlpha *= a * 0.6 * tw(t, tKeep + 0.4 + i * 0.15, 0.6);
      ctx.strokeStyle = rgba(L.col, 0.6);
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      ctx.moveTo(x + r.w / 2, 382);
      ctx.lineTo(hub[0], hub[1] - 20);
      ctx.stroke();
      ctx.restore();
      x += ws[i] + 14;
    });
  }
  chapter(s, k, 'Every team,', 'one flow.', has(bVis) ? bVis.t0 : D * 0.3);
  gateway(s, k, gateP(s));
};

// ===================================================================== level 6: explore tomorrow, then the connected organisation

const level6: Renderer = (s) => {
  const { ctx, t, D, pal, plan, assets } = s;
  const pl = s.scene.payload;
  const k = 6;
  const L = lv(s.plan, k);
  const bs = beatsOf(s);
  const bWhat = beat(bs, 'what');
  const bEx = beat(bs, 'example');
  const bGuard = beat(bs, 'guard');
  const bRecap = beat(bs, 'recap');
  const bEnd = beat(bs, 'end');
  const tWhatIf = wordAt(s, bWhat, /what.?if/, 0.6);
  const tRecap = has(bRecap) ? bRecap.t0 : D * 0.55;
  // the closing lock-up arrives on "NEBULA enables, through ECI"; until then the conclusion shows what ECI does
  const tLock = has(bEnd) ? wordAt(s, bEnd, /nebula/i, 0.35) : D - 3.6;
  const rise = tw(t, tRecap - 0.3, Math.max(2, tLock - tRecap), E.io);
  const lockA = tw(t, tLock - 0.2, 0.8, E.io);
  const cam = camera(t, D, { push: 0.05, drift: 12, y: -rise * 40 });
  const sun = lerp(L.sun, L.sun + 0.35, rise);
  const anchors = environment(s, k, { cam, world: 'real', by: 905, ws: 0.9, dim: 0.3 - rise * 0.22, sun, rays: 1 + rise });
  // 0. "finally, with suitable history and validated models": the organisation's own history (an unlabelled trend,
  // values from its data) and a validated-model check, from the first second; they give way to the twin at "what-if"
  {
    const tHist = wordAt(s, bWhat, /history/, 0.2);
    const tModel = wordAt(s, bWhat, /validated/, 0.35);
    const hA = tw(t, 0.2, 0.45, E.outCubic) * (1 - tw(t, tWhatIf - 0.5, 0.5));
    if (hA > 0.01) {
      const hx = 560;
      const hy = 640;
      const hw = 560;
      const hh = 220;
      ctx.save();
      ctx.translate(0, (1 - tw(t, 0.2, 0.45, E.outCubic)) * 16);
      glass(ctx, hx, hy, hw, hh, hA, L.col);
      ctx.globalAlpha *= hA;
      mono(ctx, 'Your history  ·  values from your data', hx + 24, hy + 34, L.col, 13);
      // the trend draws as "history" is said (shape only: no axis values, nothing invented)
      const gx = hx + 24;
      const gy = hy + 56;
      const gw = hw - 48;
      const gh = 96;
      ctx.strokeStyle = 'rgba(238,241,247,0.08)';
      ctx.lineWidth = 1;
      for (let r = 0; r <= 3; r++) {
        ctx.beginPath();
        ctx.moveTo(gx, gy + (r * gh) / 3);
        ctx.lineTo(gx + gw, gy + (r * gh) / 3);
        ctx.stroke();
      }
      const pts: Pt[] = [];
      for (let j = 0; j <= 40; j++) pts.push([gx + (j / 40) * gw, gy + gh * (0.55 + 0.3 * (vn(j * 0.35, 11) - 0.5) - 0.12 * Math.sin(j / 6))]);
      neon(ctx, () => trim(ctx, pts, 0, tw(t, tHist - 0.1, 1.0, E.io)), L.col, 2, 0.9);
      const ok = t >= tModel - 0.05;
      chip(ctx, ok ? 'Validated model' : 'Model', hx + 24, hy + hh - 30, { fill: ok ? rgba(AMBER, 0.14) : 'rgba(20,24,33,0.6)', stroke: ok ? rgba(AMBER, 0.6) : 'rgba(238,241,247,0.2)', text: ok ? AMBER : DIM, size: 14, dot: ok ? AMBER : undefined, alpha: tw(t, tModel - 0.3, 0.3) });
      ctx.restore();
      // one flare as the model is named, never on the way out
      if (ok && hA > 0.95 && t < tModel + 1.4) activate(ctx, hx, hy, hw, hh, t, tModel + 0.1, 14, hA);
    }
  }
  // 1. "explore what-if scenarios": a digital twin of the business above it, paths branching from today
  const twin = tw(t, tWhatIf - 0.4, 1.0) * (1 - tw(t, tRecap - 0.55, 0.6));
  const guided = has(bGuard) ? tw(t, bGuard.t0, 0.6) : 0;
  if (twin > 0.01) {
    ctx.save();
    ctx.globalAlpha = twin * 0.5;
    world(ctx, s, L, k, { x: cam.x, y: cam.y, s: cam.s }, { cam, world: 'wire', by: 470, ws: 0.42, bx: -440, dim: 0 });
    ctx.restore();
    mono(ctx, `Digital twin${pl.twin ? `  ·  ${pl.twin}` : ''}  ·  only with suitable data`, 540, 300, DIM, 14, twin, 'center', 820);
    const now: Pt = [230, 560];
    const ends: Pt[] = [[800, 430], [840, 560], [800, 690]];
    ends.forEach((e2, i) => {
      const p = tw(t, tWhatIf + i * 0.35, 1.2, E.io);
      const path = bez(now, [now[0] + 260, now[1]], [e2[0] - 300, e2[1]], e2, 40);
      ctx.save();
      if (guided > 0.5) ctx.setLineDash([8, 10]);
      neon(ctx, () => trim(ctx, path, 0, p), i === 1 ? L.glow : L.col, 2.4, twin * (0.9 - guided * 0.35));
      ctx.restore();
      if (p > 0.95) {
        glow(ctx, e2[0], e2[1], 36, L.glow, 0.8 * twin);
        txt(ctx, `Scenario ${'ABC'[i]}`, e2[0] + 24, e2[1] + 2, SANS(650, 22), INK, 'left', twin);
        mono(ctx, ['As today', 'The change tested', 'Another option'][i], e2[0] + 24, e2[1] + 28, DIM, 12, twin, 'left', 300);
      }
    });
    // the outcome of the change being explained: its path lights amber and is compared with today before committing
    const tOut2 = has(bEx) ? bEx.t0 + 0.6 : tWhatIf + 2.4;
    const oa = tw(t, tOut2, 0.6) * twin;
    if (oa > 0.01) {
      const e2: Pt = [840, 560];
      const path = bez(now, [now[0] + 260, now[1]], [e2[0] - 300, e2[1]], e2, 40);
      ctx.save();
      if (guided > 0.5) ctx.setLineDash([8, 10]);
      neon(ctx, () => trim(ctx, path, 0, tw(t, tOut2, 1.0, E.io)), AMBER, 3, oa);
      ctx.restore();
      glow(ctx, e2[0], e2[1], 70, AMBER, 0.7 * oa * Math.exp(-Math.max(0, t - tOut2 - 1) * 1.5) + 0.25 * oa);
      activate(ctx, e2[0] + 14, e2[1] - 26, 250, 66, t, tOut2 + 0.9, 12, oa);
      mono(ctx, 'Compared before committing', e2[0] + 24, e2[1] + 62, AMBER, 12, tw(t, tOut2 + 0.9, 0.5) * twin, 'left', 300);
    }
    glow(ctx, now[0], now[1], 36, '#ffffff', 0.7 * twin);
    mono(ctx, 'Today', now[0], now[1] + 42, INK, 14, twin, 'center');
    // the ECI workspace where the scenarios are explored: the request, the steps, and the comparison, each row
    // connected to its path; assumptions and outcomes come from the organisation's data (no figures invented)
    const wA = twin * tw(t, tWhatIf - 0.2, 0.6, E.outCubic);
    if (wA > 0.01) {
      const wx = 1120;
      const wy = 236;
      const ww = W - M - wx + 70;
      const wh = 664;
      const main = appWindow(ctx, { x: wx, y: wy, w: ww, h: wh, company: plan.company.name || '', pal, alpha: wA, section: 'ECI', nav: 'New chat', compact: true });
      ctx.save();
      ctx.globalAlpha *= wA;
      const req = pl.scenario || 'Compare these options before changing anything.';
      let y = main.y + 4;
      y += userMessage(ctx, req, main.x, y, main.w, tw(t, tWhatIf, 0.4)) + 12;
      const span = Math.max(1.6, (has(bEx) ? bEx.t0 : tWhatIf + 3) - tWhatIf - 0.2);
      const steps6: Step[] = [
        { verb: 'Reading', done: 'Read', summary: 'Suitable history and models', t0: tWhatIf + 0.3, dur: span * 0.3 },
        { verb: 'Building', done: 'Built', summary: 'Scenarios A · B · C', t0: tWhatIf + 0.3 + span * 0.33, dur: span * 0.3 },
        { verb: 'Comparing', done: 'Compared', summary: 'Each option with today', t0: tWhatIf + 0.3 + span * 0.66, dur: span * 0.3 },
      ];
      y += toolSteps(ctx, steps6, main.x, y, main.w, t) + 10;
      // the comparison: one row per scenario, connected to its path on the left
      const tCmp = has(bEx) ? bEx.t0 : tWhatIf + 3;
      const ca2 = tw(t, tCmp, 0.5, E.outCubic);
      if (ca2 > 0.01) {
        ctx.save();
        ctx.globalAlpha *= ca2;
        rr(ctx, main.x, y, main.w, 46 + 3 * 46, 12);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = ECI.line;
        ctx.stroke();
        txt(ctx, 'Scenario comparison', main.x + 16, y + 28, SANS(700, 16), ECI.text);
        txt(ctx, 'Assumptions', main.x + main.w * 0.5, y + 28, font(FONT.eciMono, 11, 500), ECI.muted);
        txt(ctx, 'Outcome', main.x + main.w * 0.78, y + 28, font(FONT.eciMono, 11, 500), ECI.muted);
        ['As today', 'The change tested', 'Another option'].forEach((lab, i) => {
          const ry = y + 46 + i * 46;
          const ra = tw(t, tCmp + 0.2 + i * 0.2, 0.4);
          ctx.save();
          ctx.globalAlpha *= ra;
          if (i === 1 && t >= tOut2) {
            rr(ctx, main.x + 6, ry + 2, main.w - 12, 40, 8);
            ctx.fillStyle = rgba(AMBER, 0.14 * tw(t, tOut2, 0.5));
            ctx.fill();
          }
          txt(ctx, `${'ABC'[i]}`, main.x + 18, ry + 28, SANS(800, 16), i === 1 ? '#b06a12' : ECI.primary);
          txt(ctx, lab, main.x + 40, ry + 28, SANS(600, 15), ECI.text);
          txt(ctx, 'From your data', main.x + main.w * 0.5, ry + 28, SANS(500, 13), ECI.muted);
          txt(ctx, '—', main.x + main.w * 0.78, ry + 28, SANS(700, 16), rgba(ECI.text, 0.45));
          ctx.restore();
          // connect the path's end to its row in ECI
          const e2 = ends[i];
          const la = ra * tw(t, tCmp + 0.4 + i * 0.2, 0.5);
          if (la > 0.01) {
            ctx.save();
            ctx.globalAlpha = wA * la * 0.7;
            ctx.strokeStyle = i === 1 && t >= tOut2 ? AMBER : rgba(L.col, 0.7);
            ctx.setLineDash([4, 6]);
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(e2[0] + 200, e2[1]);
            ctx.lineTo(wx, ry + 22);
            ctx.stroke();
            ctx.restore();
          }
        });
        txt(ctx, 'ILLUSTRATIVE  ·  VALUES FROM YOUR DATA', main.x + 16, y + 46 + 3 * 46 + 22, font(FONT.eciMono, 10, 500), ECI.muted);
        ctx.restore();
        if (t >= tOut2) activate(ctx, main.x + 6, y + 46 + 46 + 2, main.w - 12, 40, t, tOut2, 8, ca2);
      }
      // "without that data, it remains a guided discussion"
      if (has(bGuard)) {
        const ga = tw(t, bGuard.t0, 0.5);
        chip(ctx, 'Without suitable data: a guided discussion', main.x, main.y + main.h - 22, { fill: rgba('#b06a12', 0.1), stroke: rgba('#b06a12', 0.4), text: '#8a5310', size: 13, alpha: ga, dot: '#b06a12' });
      }
      ctx.restore();
    }
    // "without that data, it remains a guided discussion": the guardrail, lit as it is said
    if (pl.guardrail) evidenceTag(ctx, 'ILLUSTRATIVE', pl.guardrail, 540, 870, pal, twin * (0.5 + 0.5 * guided), 'center');
  }
  // 2. sunrise: the whole business connected; each level lights as the narrator names it
  const ca = tw(t, tRecap, 0.8) * (1 - lockA);
  if (ca > 0.01) {
    threads(ctx, anchors, { ...pal, brand: L.glow }, t, tw(t, tRecap + 0.3, Math.max(1.5, tLock - tRecap - 0.5), E.io));
    ctx.save();
    ctx.globalAlpha *= ca;
    mono(ctx, 'What ECI does  ·  shown in this presentation', W / 2, 196, L.col, 16, tw(t, tRecap, 0.5), 'center', W - 2 * M);
    headline(ctx, t, 'Your organisation,', 'connected.', W / 2, 280, 80, L.col, tRecap + 0.1, tRecap + 0.6, W - 2 * M, 'center');
    // the conclusion: the capabilities each level demonstrated (nothing beyond them), lit as the recap is spoken
    const caps: [number, string, string, RegExp][] = [
      [2, 'Information brought together', 'Documents, emails and systems in one place', /understanding/],
      [2, 'Connected knowledge', 'Linked, traced to its source, permission-aware', /connected knowledge/],
      [3, 'Context-aware assistants', 'Answers grounded in your own knowledge', /assistance/],
      [4, 'Governed agents & workflows', 'Checked against rules, approved and logged', /governed action/],
      [5, 'Operational visibility', 'Teams and systems coordinated in one view', /coordinated operations/],
      [6, 'Scenario simulation', 'Options compared first  ·  with suitable data', /every level/],
    ];
    const gap = 26;
    const cw = (W - 2 * M - 2 * gap) / 3;
    const chh = 150;
    let prevAt = -1;
    caps.forEach(([lvN, title, line, re], i) => {
      // in order, always: a word heard early (the short recap opens with "every level") never jumps the queue
      const at = Math.max(wordAt(s, bRecap, re, 0.04 + i * 0.13), prevAt + 0.15);
      prevAt = at;
      const a = clamp(tw(t, at - 0.1, 0.5, E.outCubic));
      if (a <= 0.01) return;
      const x = M + (i % 3) * (cw + gap);
      const y = 400 + Math.floor(i / 3) * (chh + 24);
      const c = LEVELS[lvN].col;
      ctx.save();
      ctx.translate(0, (1 - a) * 24);
      glass(ctx, x, y, cw, chh, a, c);
      ctx.globalAlpha *= a;
      ctx.fillStyle = c;
      rr(ctx, x, y + 22, 5, chh - 44, 3);
      ctx.fill();
      mono(ctx, `Level ${lvN}`, x + cw - 24, y + 36, c, 13, 1, 'right');
      const tf = fitWrap(ctx, title, FONT.eci, 700, 27, cw - 150, 1, 20);
      txt(ctx, tf.lines[0] || title, x + 30, y + 52, tf.f, INK, 'left');
      const lf = fitWrap(ctx, line, FONT.eci, 500, 20, cw - 60, 2, 16, 1.3);
      lf.lines.forEach((ln, j) => txt(ctx, ln, x + 30, y + 92 + j * lf.lh, lf.f, DIM, 'left'));
      ctx.restore();
      // one amber activation as each capability is named
      activate(ctx, x, y + (1 - a) * 24, cw, chh, t, at + 0.15, 14, a);
    });
    ctx.restore();
  }
  // 3. the close, in the ECI template: company | ECI, "Your own central intelligence.", ECI × Nebula KnowLab
  if (lockA > 0.01) {
    ctx.save();
    ctx.globalAlpha = lockA * 0.7;
    ctx.fillStyle = 'rgba(5,4,6,0.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha *= lockA;
    const T = Math.max(0, t - tLock);
    const come = tw(T, 0, 1.0, E.outExpo);
    const cy = 400;
    const subj = brandSubject(plan, assets, pal, assets.logo ? 460 : 640, assets.logo ? 190 : 120);
    const sc = Math.min(1, 500 / subj.width);
    const sw = subj.width * sc;
    const shh = subj.height * sc;
    ctx.drawImage(subj, W / 2 - 60 - sw - (1 - come) * 40, cy - shh / 2, sw, shh);
    ctx.fillStyle = 'rgba(238,241,247,0.3)';
    ctx.fillRect(W / 2 - 1, cy - 90, 2, 180);
    eciMark(ctx, W / 2 + 120 + (1 - come) * 40, cy, 56, pal, t, 1, false);
    txt(ctx, 'ECI', W / 2 + 200 + (1 - come) * 40, cy + 56, SANS(800, 160), 'rgba(238,241,247,0.88)', 'left');
    const sub = plan.company.sub_industry || plan.company.industry_label;
    if (sub) mono(ctx, `For ${sub}`, W / 2, cy + 160, L.col, 18, tw(T, 0.4, 0.5), 'center', W - 2 * M);
    headline(ctx, t, 'Your own', 'central intelligence.', W / 2, cy + 280, 72, L.col, tLock + 0.5, tLock + 0.9, W - 2 * M, 'center');
    const na = tw(T, 1.0, 0.5);
    mono(ctx, 'ECI  ×  Nebula KnowLab', W / 2, cy + 370, DIM, 18, na, 'center');
    nebulaLogo(ctx, assets.nebulaLogo, W / 2, cy + 440, 46, na);
    ctx.restore();
    // Neb beside the closing lock-up: one thumbs-up, then at rest
    guide(s, M + 170, 985, 290, [[tLock + 0.8, 'thumbsup']], lockA * tw(T, 0.5, 0.6));
  }
  if (t < 3.2) chapter(s, k, 'Explore tomorrow', 'before committing.', tWhatIf);
  else if (twin > 0.01) {
    ctx.save();
    ctx.globalAlpha *= twin;
    chapter(s, k, 'Explore tomorrow', 'before committing.', tWhatIf);
    ctx.restore();
  }
};

/** the seven master scenes by kind */
export const LEVEL_SCENES: Record<string, Renderer> = {
  enter_business: arrival,
  understand_establish: level1,
  knowledge_flow: level2,
  phase3_assistant: level3,
  phase4_agents: level4,
  phase5_operations: level5,
  simulation_finale: level6,
};

// ===================================================================== HUD and transitions

/** the master HUD (ECI template): company mark and "ECI · Company" top left (from level 1 on), the journey's seven
 *  stops along the bottom, the evidence chip bottom right */
export function levelHud(ctx: Ctx, plan: FilmPlan, assets: FilmAssets, pal: Pal, idx: number, t: number, ev?: [string, string]) {
  const a = tw(t, 0.3, 0.6) * 0.95;
  if (idx > 0) {
    let x = 60;
    if (assets.logo) {
      const subj = brandSubject(plan, assets, pal, 120, 40);
      const h = 30;
      const w = (subj.width / subj.height) * h;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.drawImage(subj, 60, 40, w, h);
      ctx.restore();
      x += w + 16;
    }
    mono(ctx, `ECI  ·  ${plan.company.name}`, x, 61, DIM, 15, a, 'left', 820);
  }
  const x0 = 70;
  const step = 70;
  const y = 1032;
  ctx.save();
  ctx.globalAlpha = a;
  for (let i = 0; i < 7; i++) {
    const x = x0 + i * step;
    const c = i ? LEVELS[i].col : mix(pal.brand, '#ffffff', 0.25);
    if (i < 6) {
      ctx.fillStyle = i < idx ? rgba(LEVELS[i + 1].col, 0.7) : 'rgba(238,241,247,0.18)';
      ctx.fillRect(x + 9, y - 1, step - 18, 2);
    }
    circ(ctx, x, y, i === idx ? 8 : 5);
    ctx.fillStyle = i <= idx ? c : 'rgba(238,241,247,0.25)';
    ctx.fill();
    if (i === idx) {
      ctx.strokeStyle = rgba(c, 0.6 + 0.3 * Math.sin(t * 3));
      ctx.lineWidth = 1.5;
      circ(ctx, x, y, 14);
      ctx.stroke();
    }
  }
  ctx.restore();
  mono(ctx, idx ? `Level ${idx} of 6  ·  ${LEVELS[idx].name}` : 'Your world', x0 + 6 * step + 34, y + 6, DIM, 14, a);
  if (ev) chip(ctx, ev[0].toUpperCase(), W - 60, H - 46, { fill: rgba(ev[1], 0.1), stroke: rgba(ev[1], 0.45), text: ev[1], size: 14, mono: true, alpha: a, align: 'right', dot: ev[1] });
}

/** through the gateway: the camera flies into the arch of light and comes out in the next level */
export function gatewayCut(ctx: Ctx, q: number, A: HTMLCanvasElement, B: HTMLCanvasElement, kA: number, kB: number, plan?: FilmPlan) {
  const N = plan ? lv(plan, kB) : LEVELS[clamp(kB, 0, 6)];
  const [gx, gy] = [GATE[0], GATE[1] - 150];
  const qb = E.outCubic(clamp((q - 0.3) / 0.7));
  const kb = lerp(1.22, 1, qb);
  ctx.drawImage(B, gx - gx * kb, gy - gy * kb, W * kb, H * kb);
  const qa = clamp(q / 0.62);
  if (qa < 1) {
    const ka = 1 + E.inCubic(qa) * 5.5;
    ctx.save();
    ctx.globalAlpha = 1 - E.inCubic(clamp((q - 0.2) / 0.42));
    ctx.drawImage(A, gx - gx * ka, gy - gy * ka, W * ka, H * ka);
    ctx.restore();
  }
  const f = Math.sin(Math.PI * clamp(q / 0.85));
  glow(ctx, gx, gy, lerp(300, 1800, q), mix(N.glow, '#ffffff', 0.45), 0.6 * f);
  void kA;
}
