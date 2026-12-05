/**
 * The master journey (six stages, captions only): the visitor's own business as a living landscape, travelled stage by
 * stage. Stage 1 arrives in the company's world (its verified name and logo, NEBULA × ECI) and passes through a gateway
 * into Phase 0 + 1; stages 2-6 are Phases 2-6, each with its own light, objective and visual demonstration, and each
 * ends at a gateway the camera travels through into the next (`gatewayCut`). Every visual event is keyed to the
 * caption that describes it (the captions carry word times, as narration once did). The company's world (worlds.ts) is the set of every level, regraded
 * in the level's light, so the visitor recognises their own business throughout. Drawn in code: no footage.
 */
import {
  W, H, FONT, E, Pt, clamp, lerp, rgba, mix, glow, neon, circ, rr, rng, tw, txt, label, font, mw, kin, icon, chip, motes,
  fitWrap, fitSize, vn, bez, trim, along, typed, iconFor, mark,
} from './core';
import { FilmAssets, FilmPlan, Pal, SceneCtx } from './types';
import { drawWorld, threads, WorldMode } from './worlds';
import { brandSubject } from './brand';
import { eciMark, evidenceTag, ECI, composer, userMessage, toolSteps, assistantText, eciSourceChip, workingIndicator, Step, mascot, sampleDoc, DocSpec, appWindow } from './eciUI';
import { nebulaLogo } from './scenes';
import { K3, mTank, mSystem, mMachine, mPump, mConveyor, mCarton, mPerson, EDGE_LIGHT, P3, mHaulTruck, mExcavator, mCrusher, mStockpile, mDrill } from './k3d';
import { drawDiorama, familyOf } from './dioramas';
import { industryIcon } from './industryKit';
import { SceneSpeech, spokenAt } from './speech';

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
  { name: 'Define AI Goals + Build the Digital Foundation', objective: 'Business outcomes first, then unify the data and standardise the work', col: '#6fd0c8', sky: ['#020809', '#06191e', '#0f3c42'], glow: '#4fb8b2', stars: 0.7, sun: -0.85, fog: '#0e2a2e' },
  { name: 'Create an Enterprise Knowledge Layer', objective: 'Free the knowledge trapped in documents', col: '#a898ff', sky: ['#04031a', '#0f0b31', '#2b2160'], glow: '#8a76f0', stars: 1, sun: -0.65, fog: '#1b1640' },
  { name: 'Deploy Internal AI Assistants', objective: 'Assistants before agents: trust is earned first', col: '#f2b8a6', sky: ['#08070f', '#1c1325', '#5b3346'], glow: '#e8a090', stars: 0.35, sun: -0.3, fog: '#382231' },
  { name: 'Agentic Workflows', objective: 'Agents that perform work, with a person approving', col: '#ffa36e', sky: ['#0b0809', '#28140f', '#8c3f21'], glow: '#ff9450', stars: 0.08, sun: -0.08, fog: '#45210f' },
  { name: 'The Multi-Agent Centre', objective: 'Agents collaborate, and escalate to people', col: '#a6dcc0', sky: ['#091017', '#1d3140', '#97764e'], glow: '#ffcf8f', stars: 0, sun: 0.16, fog: '#36404a' },
  { name: 'The Factory AI Layer', objective: 'Simulate digitally before changing anything physical', col: '#ffd68e', sky: ['#0c0a0d', '#3a2517', '#e6a24f'], glow: '#ffcf7a', stars: 0, sun: 0.4, fog: '#56381f' },
];
/** which level a scene draws: by its kind (the six-stage plan starts at level 1; the older plan had an arrival scene) */
const KIND_LEVEL: Record<string, number> = {
  enter_business: 0, understand_establish: 1, welcome_foundation: 1, phase1_foundation: 1, knowledge_flow: 2, phase3_assistant: 3,
  phase4_agents: 4, phase5_operations: 5, simulation_finale: 6,
};
export const levelAt = (plan: FilmPlan, idx: number) => KIND_LEVEL[plan.scenes[idx]?.kind] ?? clamp(idx, 0, 6);
export const levelOf = (s: SceneCtx) => KIND_LEVEL[s.scene.kind] ?? clamp(s.plan.scenes.indexOf(s.scene), 0, 6);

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
  logistics: { sky: ['#05070c', '#18202e', '#6a5a48'], glow: '#ffc27a', stars: 0.2, sun: -0.05, fog: '#2c2c30' }, // yards and ports
  mining: { sky: ['#0a0705', '#2a1c12', '#7a5634'], glow: '#ffb35c', stars: 0.15, sun: -0.05, fog: '#3a2a1c' }, // dust over the pit, low sun at twilight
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
    // the stage titles come from the plan (Phase 6 is "The Factory AI Layer" for manufacturing only); LEVELS holds the
    // reference titles for plans that do not carry their own
    const titled: Record<number, string> = {};
    for (const sc of plan.scenes || []) {
      const t = (sc.payload as any)?.stage_title;
      const k = KIND_LEVEL[sc.kind];
      if (t && k) titled[k] = String(t);
    }
    arr = LEVELS.map((L, i) => ({
      ...L,
      name: titled[i] || L.name,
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
/** the world's own layer: as many pixels as the canvas it is drawn for (not the full 1920 × 1080 design frame) */
const buf = (w: number, h: number) => {
  if (!worldBuf || worldBuf.width !== w || worldBuf.height !== h) worldBuf = Object.assign(document.createElement('canvas'), { width: w, height: h });
  return worldBuf;
};

const hintOf = (s: SceneCtx) => [s.plan.company.sub_industry, s.plan.company.industry_label].join(' ').toLowerCase();
/** the plan's visual family (its industry and sub-sector): the key into the industry kit */
const famOf = (s: SceneCtx) => familyOf(s.plan.direction.world || '', hintOf(s));

/** a slow camera move through the level: dolly in, a little drift, and a tilt that settles on the horizon */
function camera(t: number, D: number, o: Partial<Cam> & { push?: number; drift?: number } = {}): Cam {
  const p = E.sine(clamp(t / Math.max(1, D)));
  const drift = Math.sign(o.drift ?? 1) * Math.min(8, Math.abs(o.drift ?? 8));
  return { x: (o.x ?? 0) + Math.sin(p * Math.PI) * drift, y: o.y ?? 0, s: 1 };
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

/** the stars of a sky, placed once per seed */
const _stars = new Map<number, { x: number; y: number; rad: number; sp: number; base: number }[]>();
function starField(seed: number) {
  let f = _stars.get(seed);
  if (!f) {
    const r = rng(seed);
    f = [];
    for (let i = 0; i < 220; i++) {
      const x = r() * (W + 600) - 300;
      const y = r() * (HOR - 40) - 260;
      const z = r();
      f.push({ x, y, rad: 0.6 + z * 1.5, sp: 0.6 + z * 1.8, base: (0.25 + z * 0.75) * clamp(1 - (y + 260) / (HOR + 200)) ** 0.6 });
    }
    _stars.set(seed, f);
  }
  return f;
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
    const field = starField(seed + 77);
    const g0 = ctx.globalAlpha;
    ctx.fillStyle = mix('#ffffff', L.glow, 0.25);
    for (let i = 0; i < field.length; i++) {
      const s0 = field[i];
      const a = st * (0.55 + 0.45 * Math.sin(t * s0.sp + i)) * s0.base;
      if (a < 0.01) continue;
      ctx.globalAlpha = g0 * a;
      ctx.fillRect(s0.x, s0.y, s0.rad, s0.rad);
    }
    ctx.globalAlpha = g0;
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
  const b = buf(Math.min(W, ctx.canvas.width), Math.min(H, ctx.canvas.height));
  const g = b.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, b.width, b.height);
  g.setTransform(b.width / W, 0, 0, b.height / H, 0, 0);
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
  // (in buffer pixels, back to the design frame)
  const m = g.getTransform();
  const eL = (m.transformPoint(new DOMPoint(0, 880)).x * W) / b.width;
  const eR = (m.transformPoint(new DOMPoint(W, 880)).x * W) / b.width;
  const eB = (m.transformPoint(new DOMPoint(0, 880)).y * H) / b.height;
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
  ctx.drawImage(b, 0, 0, W, H);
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
  // the sector's illustrated world belongs to the stage's content: it clears with it before the gateway (Round 12)
  const anchors = s.bgOnly ? [] : world(ctx, s, L, k, o.cam, o);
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
  const at = s.at(re, -1, b.t0 - 0.3);
  return at >= b.t0 - 0.3 && at <= b.t1 + 0.3 ? at : est;
}

/** seconds the picture rests after the voice has ended (filmConductor TAIL): the gateway opens only in this rest */
const GATE_TAIL = 0.8;
/** when the scene's narration has ended, in scene time (scene length = lead + narration + rest) */
const voiceEnd = (s: SceneCtx) => s.D - GATE_TAIL;
/** the gateway opens only once the narration and its visual sequence are complete; the cut follows the rest */
function gateP(s: SceneCtx) {
  // Round 12: exit → clear → tunnel → reveal. The stage's content clears first (EXIT, after the last caption); only
  // then does the gateway open, on an empty stage
  return tw(s.t, voiceEnd(s) + EXIT, GATE_TAIL - EXIT - 0.05, E.outCubic);
}
/** the incoming gateway cut's length: a level's own titles wait until the previous picture has gone */
/** the level title's entrance (chapter()), shared by every level and every company: the big title holds, then shrinks
 *  into the corner while the eyebrow fades in and the compact headline types in character by character */
const CHAPTER = { hold: 1.3, shrink: 0.6, eyebrowIn: 0.2 + 0.5, headIn: 0.25, st: 0.02, charDur: 0.55 /* core.kin */ };
/** the opening headline of each level that has a card waiting for its title (one source for chapter() and the card) */
const HEAD_A: Record<number, string> = { 1: 'Outcomes first.', 4: 'From answers' };

/** when the level's title entrance has completely settled: the shrink, the eyebrow and the last character of the
 *  compact headline all finished. A card that follows the title starts here, never earlier. */
function titleSettled(s: SceneCtx, k: number) {
  const n = [...(HEAD_A[k] || '')].filter((c) => c.trim()).length;
  const typed = CHAPTER.headIn + Math.max(0, n - 1) * CHAPTER.st + CHAPTER.charDur;
  return arrivalT(s) + CHAPTER.hold + Math.max(CHAPTER.shrink, CHAPTER.eyebrowIn, typed);
}

/** when the big stage title has moved into its corner (the middle of the frame is free from here) */
function titleOut(s: SceneCtx) {
  return arrivalT(s) + CHAPTER.hold + CHAPTER.shrink * 0.8;
}

function arrivalT(s: SceneCtx) {
  if (s.arrive !== undefined) return s.arrive; // a part of a stage, arriving through the stage's own gateway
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
  mark(ctx, 'doc', 0, 0, 200, 260);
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
const _mono = new Map<string, [number, number]>();
function mono(ctx: Ctx, s: string, x: number, y: number, col: string, size = 16, a = 1, align: CanvasTextAlign = 'left', maxW = 0) {
  if (a <= 0.01 || !s) return 0;
  const up = s.toUpperCase();
  ctx.save();
  ctx.globalAlpha *= clamp(a);
  const key = `${up}|${size}|${Math.round(maxW)}`;
  let fit = _mono.get(key);
  let sz = fit ? fit[0] : size;
  const track = () => `${(sz * 0.18).toFixed(1)}px`;
  ctx.font = font(FONT.eciMono, sz, 500);
  (ctx as any).letterSpacing = track();
  if (!fit) {
    while (maxW && sz > 11 && ctx.measureText(up).width > maxW) {
      sz -= 1;
      ctx.font = font(FONT.eciMono, sz, 500);
      (ctx as any).letterSpacing = track();
    }
    fit = [sz, ctx.measureText(up).width];
    if (_mono.size > 3000) _mono.clear();
    _mono.set(key, fit);
  }
  const w = fit[1];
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
  mark(ctx, 'panel', x, y, w, h, a);
}

// ===================================================================== layout: objects never cover text (Round 12)

/** x, y, width, height in frame pixels (1920 × 1080) */
type Box = [number, number, number, number];
/** the frame area a moving object may use: inside the side margins, below the top line, above the progress line */
const SAFE: Box = [36, 84, W - 72, 1004 - 84];
/** the stage headline block (eyebrow, two-tone statement, its supporting line), left column */
const HEAD_BOX: Box = [M - 12, EYEBROW_Y - 34, 1100, HEAD_Y + 72 - (EYEBROW_Y - 34)];

/** overlap area of box `a`, grown by `pad` on every side, with box `b` */
function lap(a: Box, b: Box, pad = 0) {
  const w = Math.min(a[0] + a[2] + pad, b[0] + b[2]) - Math.max(a[0] - pad, b[0]);
  const h = Math.min(a[1] + a[3] + pad, b[1] + b[3]) - Math.max(a[1] - pad, b[1]);
  return w > 0 && h > 0 ? w * h : 0;
}

/** length of the segment p-q that lies inside box b */
function segIn(p: Pt, q: Pt, b: Box) {
  let t0 = 0;
  let t1 = 1;
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  const clip = (den: number, num: number) => {
    if (Math.abs(den) < 1e-9) return num >= 0;
    const r = num / den;
    if (den > 0) t1 = Math.min(t1, r);
    else t0 = Math.max(t0, r);
    return t0 <= t1;
  };
  if (!clip(-dx, p[0] - b[0]) || !clip(dx, b[0] + b[2] - p[0]) || !clip(-dy, p[1] - b[1]) || !clip(dy, b[1] + b[3] - p[1])) return 0;
  return (t1 - t0) * Math.hypot(dx, dy);
}

/** the box of w × h centred on c */
const boxAt = (c: Pt, w: number, h: number, dy = 0): Box => [c[0] - w / 2, c[1] - h / 2 + dy, w, h];

/**
 * Where an object (a document and its label, a mascot) clashes least with what is already on screen. Each candidate
 * centre costs the area of text, cards and figures it would cover (`boxes`), the length of links it would hide
 * (`segs`), any part outside the safe frame, and its distance from the first (preferred) candidate. `soft` (cost
 * units) blends candidates of similar cost, so an object that follows something moving glides from one clear place
 * to the next instead of jumping. Measured from the layout itself, at any screen size (the frame is always 1920 × 1080
 * design pixels, scaled as a whole).
 */
function clearSpot(cands: Pt[], w: number, h: number, boxes: Box[], o: { segs?: [Pt, Pt][]; pad?: number; soft?: number; dy?: number; far?: number } = {}): Pt {
  const pad = o.pad ?? 14;
  const far = o.far ?? 12;
  const costs = cands.map((c) => {
    const b = boxAt(c, w, h, o.dy ?? 0);
    let k = 0;
    for (const x of boxes) k += lap(b, x, pad);
    for (const [p, q] of o.segs || []) k += 60 * segIn(p, q, [b[0] - 4, b[1] - 4, b[2] + 8, b[3] + 8]);
    const inside = lap(b, SAFE);
    k += 4 * (w * h - inside);
    return k + far * Math.hypot(c[0] - cands[0][0], c[1] - cands[0][1]);
  });
  const best = Math.min(...costs);
  if (!o.soft) return cands[costs.indexOf(best)];
  let sx = 0;
  let sy = 0;
  let sw = 0;
  costs.forEach((k, i) => {
    const wgt = Math.exp(-(k - best) / o.soft!);
    sx += cands[i][0] * wgt;
    sy += cands[i][1] * wgt;
    sw += wgt;
  });
  return [sx / sw, sy / sw];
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
  // Round 14: Phase 0 and Phase 1 are independent slides; Phase 1's title enters when its own slide arrives
  const slide = s.slide;
  const off = slide === 'phase1' && s.slideAt !== undefined ? s.slideAt : arrivalT(s);
  const t = s.t - off;
  const hold = hold0;
  tB -= off;
  const L0 = lv(s.plan, k);
  const L = slide ? { ...L0, name: L0.name.split(' + ')[slide === 'phase1' ? 1 : 0] || L0.name } : L0;
  const phases = slide === 'phase0' ? 'Phase 0' : slide === 'phase1' ? 'Phase 1' : k === 1 ? 'Phase 0 + 1' : `Phase ${k}`;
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
    // a title too long for one line at a readable size is set on two, split at its "+" or nearest the middle
    let lines = [L.name];
    let size = fitSize(ctx, L.name, FONT.eci, 800, 132, W - 2 * M, 72);
    ctx.font = font(FONT.eci, size, 800);
    if (ctx.measureText(L.name).width > W - 2 * M || size < 96) {
      const ws = L.name.split(' ');
      const plus = ws.indexOf('+');
      let cut = plus > 0 ? plus : Math.ceil(ws.length / 2);
      if (plus < 0) {
        let best = 1e9;
        for (let j = 1; j < ws.length; j++) {
          const d = Math.abs(ws.slice(0, j).join(' ').length - ws.slice(j).join(' ').length);
          if (d < best) [best, cut] = [d, j];
        }
      }
      lines = [ws.slice(0, cut).join(' '), ws.slice(cut).join(' ')];
      size = Math.min(...lines.map((ln) => fitSize(ctx, ln, FONT.eci, 800, 120, W - 2 * M, 60)));
    }
    const up = (lines.length - 1) * size * 1.04;
    ctx.fillStyle = sh;
    ctx.fillRect(0, 300 - up, W, 300 + up);
    eyebrow(ctx, `Stage ${k}  ·  ${phases}`, M, 372 - up, L.col, 1, tw(t, 0.15, 0.7, E.outExpo));
    lines.forEach((ln, j) =>
      kin(ctx, ln, M - 4, 500 - (lines.length - 1 - j) * size * 1.04, t, { family: FONT.eci, size, weight: 800, t0: 0.2 + j * 0.3, fill: INK, st: 0.03 }),
    );
    txt(ctx, L.objective, M, 560, SANS(500, 30), DIM, 'left', tw(t, 0.6, 0.5));
    ctx.restore();
  }
  const ca = tw(t, hold + 0.2, 0.5);
  if (ca > 0.01) {
    eyebrow(ctx, `Stage ${k}  ·  ${phases}  ·  ${L.name}`, M, EYEBROW_Y, L.col, ca, tw(t, hold + 0.2, 0.6, E.outExpo));
    ctx.save();
    ctx.globalAlpha *= ca;
    const own = slide === 'phase0' ? ['greet', 'p0', 'what', 'o1'] : slide === 'phase1' ? ['chaos', 'lake', 's1'] : null;
    const sts: Statement[] = ((s.scene.payload.statements || []) as Statement[]).filter((st) => !own || own.includes(st.at));
    if (!sts.length) headline(ctx, t, a, b, M, HEAD_Y, 64, L.col, hold + CHAPTER.headIn, Math.max(hold + 0.6, tB), 1040);
    else {
      // the statement of the beat on screen now; the previous one gives way as the next is written
      const bs = beatsOf(s);
      const at = sts.map((st) => {
        const bt = beat(bs, st.at);
        return (has(bt) ? bt.t0 : 0) - off;
      });
      let i = 0;
      for (let j = 1; j < sts.length; j++) if (t >= at[j] - 0.15) i = j;
      const t0 = i === 0 ? hold + CHAPTER.headIn : at[i] + 0.2;
      if (i > 0) {
        const out = 1 - tw(t, at[i] - 0.15, 0.3);
        if (out > 0.01) {
          ctx.save();
          ctx.globalAlpha *= out;
          headline(ctx, t, sts[i - 1].a, sts[i - 1].b, M, HEAD_Y, 64, L.col, -99, -99, 900);
          statementSub(ctx, sts[i - 1].sub, 1);
          ctx.restore();
        }
      }
      if (i === 0 || t >= t0 - 0.05) {
        headline(ctx, t, sts[i].a, sts[i].b, M, HEAD_Y, 64, L.col, t0, t0 + 0.35, 900);
        statementSub(ctx, sts[i].sub, tw(t, t0 + 0.55, 0.5));
      }
    }
    ctx.restore();
  }
}

interface Statement { at: string; a: string; b: string; sub?: string }

/** level 2: the one line under a stage's statement that says why it matters (one line, sized to fit) */
function statementSub(ctx: Ctx, sub: string | undefined, a: number) {
  if (!sub || a <= 0.01) return;
  const size = fitSize(ctx, sub, FONT.eci, 500, 26, 900, 18);
  if (mw(ctx, sub, SANS(500, size)) <= 900) {
    txt(ctx, sub, M, HEAD_Y + 48, SANS(500, size), 'rgba(238,241,247,0.84)', 'left', a);
    return;
  }
  // Round 12: too long for one line even at the smallest size: two lines, never under what stands to the right
  const f2 = fitWrap(ctx, sub, FONT.eci, 500, 22, 900, 2, 17, 1.18);
  f2.lines.forEach((ln, j) => txt(ctx, ln, M, HEAD_Y + 44 + j * f2.lh, f2.f, 'rgba(238,241,247,0.84)', 'left', a));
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
  mark(ctx, 'label', bx, by, w, 42);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = rgba(col, 0.25 + 0.5 * fl);
  ctx.stroke();
  if (o.done) icon(ctx, 'check', bx + 23, by + 21, 17, col, 2.2);
  txt(ctx, ft.lines[0] || text, bx + (o.done ? 42 : 17), by + 28, ft.f, rgba(INK, 0.55 + 0.45 * fl));
  ctx.restore();
}

/** an example the narrator gives, on glass, labelled illustrative */
function note(s: SceneCtx, text: string, x: number, y: number, w: number, a: number, col: string, head: string, fromBottom = false) {
  if (!text || a <= 0.01 || (s.plan as any).delivery === 'captions') return;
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
  if (p <= 0.001 || s.noGate) return;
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
  const label = s.scene.payload?.part === 'phase0' ? `Phase 1  ·  ${L.name.split(' + ')[1] || L.name}` : k < 6 ? `Stage ${k + 1}  ·  ${N.name}` : '';
  mono(ctx, label, x, by + 56, rgba(mix(N.glow, '#ffffff', 0.4), 1), 17, tw(p, 0.55, 0.45), 'center', W - 2 * M);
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
  const tEnters = wordAt(s, bHook, /nebula enters|nebula/, 0.7);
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
  const push = 1; // the company's tile holds still (no zoom); it opens into the world as a window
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
    cam, world: 'scatter', worldA: tw(t, tWorld - 0.6, 1.4, E.linear) * 0.35 * (1 - tw(t, tWorld + 1.2, 1.2)), build: tw(t, tWorld - 0.4, 1.8, E.io), // the world is there as we arrive (quiet: the industry diorama carries the picture)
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

  // first, the welcome to NEBULA ECI itself (before the visitor's company is greeted)
  const bWel = beat(bs, 'welcome');
  if (has(bWel)) {
    const wa = tw(t, 0.9, 0.6) * (1 - tw(t, tTile - 0.3, 0.6));
    if (wa > 0.01) {
      ctx.save();
      ctx.globalAlpha *= wa;
      kin(ctx, 'Welcome to NEBULA ECI', W / 2, 500, t, { family: FONT.eci, size: 92, weight: 800, t0: 1.0, fill: INK, st: 0.03, align: 'center' });
      txt(ctx, 'Let’s explore how intelligent operations can transform your business.', W / 2, 580, SANS(500, 34), 'rgba(238,241,247,0.86)', 'center', tw(t, 1.9, 0.6));
      ctx.restore();
    }
  }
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
  // no approved logo (a new company, or none on record): the tile holds the company's exact name, never initials or
  // any other stand-in mark
  const named = greetName && name !== 'Welcome';
  const nameY = subj ? lerp(700, 392, move) : lerp(named ? TILE.y + TILE.h / 2 + 4 : 445, 300, move);
  if (subj) {
    const sc = lerp(0.8, 0.48, move);
    const w = subj.width * sc;
    const h = subj.height * sc;
    ctx.save();
    ctx.globalAlpha *= ca;
    ctx.drawImage(subj, left ? cx : cx - w / 2, logoY - h / 2, w, h);
    ctx.restore();
  }
  const nz = lerp(fitSize(ctx, name, FONT.eci, 800, 104, subj ? W - 2 * M : TILE0.w - 80, 40), fitSize(ctx, name, FONT.eci, 800, 64, 720, 36), move);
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
      // without a challenge card the products stay until NEBULA enters
      const a = tw(t, t0 + i * step, 0.5, E.outCubic) * (1 - tw(t, (pl.pain ? tPain : tEnters + 1) - 0.6, 0.5));
      if (left && px + ws[i] > M + 760) return;
      chip(ctx, p, px, py, { fill: rgba(col, 0.1), stroke: rgba(col, 0.45), text: INK, size: 20, alpha: a });
      px += ws[i] + 10;
    });
  }

  // the verified profile, in the company's own words (verified companies only), under its name and products
  if (pl.verified && pl.detail) {
    const da = tw(t, has(bDetail) ? bDetail.t0 + 0.2 : tWorld + 1, 0.6) * (1 - tw(t, tEnters - 0.6, 0.6)) * clamp(move * 2 - 1);
    if (da > 0.01) {
      const py0 = nameY + (pl.status_tag ? 130 : 92) + ((pl.products || []).length ? 62 : 0);
      const df = fitWrap(ctx, pl.detail, FONT.eci, 500, 24, 740, 3, 18, 1.32);
      df.lines.forEach((ln, j) => txt(ctx, ln, M, py0 + j * df.lh, df.f, 'rgba(238,241,247,0.86)', 'left', da));
    }
  }
  // ---- the company's world, brought to life: the sector's industry environment in 3D on the right (an industry
  // example, labelled so), how work flows in this kind of business along the bottom left; then, as NEBULA enters,
  // the information from every part of the work rises into ECI
  const bFlow = beat(bs, 'flow');
  const bHow = beat(bs, 'how');
  const tFlow = has(bFlow) ? bFlow.t0 : tWorld + 2.5;
  const tHow = has(bHow) ? bHow.t0 : tEnters + 3;
  const fam = familyOf(plan.direction.world || '', hintOf(s));
  const dA = tw(t, tWorld - 0.2, 1.0, E.outCubic);
  let workPts: Pt[] = [];
  if (dA > 0.01) {
    const rising = tw(t, tEnters - 0.2, 1.2, E.io);
    workPts = drawDiorama(ctx, fam, {
      a: dA, t, cx: 1330, cy: 600, accent: col, build: tw(t, tWorld - 0.2, 3.2, E.linear),
      labels: tw(t, tWorld + 1.6, 2.4, E.linear), dim: rising,
    });
    mono(ctx, pl.scene_label || 'Industry example', 1330, 940, DIM, 14, dA * (1 - rising), 'center');
  }
  // how work flows: the sector template's operations as one process line, a light travelling along it
  const flow: string[] = (pl.flow || []).slice(0, 4);
  const fA = tw(t, tFlow - 0.2, 0.6) * (1 - tw(t, tHow + 1.2, 0.8));
  if (flow.length > 1 && fA > 0.01) {
    const y = 760;
    const xs = flow.map((_, i) => M + 40 + (i * 680) / (flow.length - 1));
    ctx.save();
    ctx.globalAlpha *= fA;
    mono(ctx, pl.flow_label || 'How work flows · industry example', M, 668, col, 14);
    ctx.strokeStyle = rgba(col, 0.35);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xs[0], y);
    ctx.lineTo(xs[xs.length - 1], y);
    ctx.stroke();
    const run = (t - tFlow) * 0.28;
    const head = run - Math.floor(run);
    const hx = lerp(xs[0], xs[xs.length - 1], head);
    glow(ctx, hx, y, 26, AMBER, 0.9);
    flow.forEach((f, i) => {
      const a = tw(t, tFlow + i * 0.45, 0.5, E.outCubic);
      const lit = Math.abs(hx - xs[i]) < 40 ? 1 : 0;
      circ(ctx, xs[i], y, 30);
      ctx.fillStyle = rgba(mix(col, '#0d1418', 0.7), a);
      ctx.fill();
      ctx.strokeStyle = rgba(lit ? AMBER : col, (0.6 + 0.4 * lit) * a);
      ctx.lineWidth = 2;
      ctx.stroke();
      icon(ctx, industryIcon(f, fam), xs[i], y, 26, lit ? AMBER : mix(col, '#ffffff', 0.4), 1.8, a);
      const lf = fitWrap(ctx, f, FONT.eci, 650, 20, 210, 2, 16, 1.2);
      lf.lines.forEach((ln, j) => txt(ctx, ln, xs[i], y + 62 + j * lf.lh, lf.f, INK, 'center', a));
    });
    ctx.restore();
  }
  // as NEBULA enters: the information of every part of the work rises into ECI
  const up = tw(t, tEnters - 0.1, 1.0) * (1 - tw(t, tMeet + 2.5, 1.0));
  if (up > 0.01 && workPts.length) {
    const to: Pt = [W / 2 + 40, 150];
    workPts.forEach((p, i) => {
      const path = bez(p, [p[0], p[1] - 200], [to[0] + (p[0] - to[0]) * 0.3, to[1] + 160], to, 30);
      neon(ctx, () => trim(ctx, path, 0, tw(t, tEnters + i * 0.15, 0.9, E.io)), col, 1.6, 0.55 * up);
      for (let m = 0; m < 2; m++) {
        const ph = (t * 0.5 + i * 0.21 + m * 0.5) % 1;
        if (t > tEnters + 0.8) glow(ctx, ...along(path, ph), 16, AMBER, 0.85 * up * Math.sin(Math.PI * ph));
      }
    });
  }
  // what ECI is, written large as it is explained (the reference films' two-tone line)
  const hA = tw(t, tHow - 0.2, 0.6) * (1 - gateP(s));
  if (hA > 0.01) headline(ctx, t, 'Your own', 'central intelligence.', W / 2 + 120, 300, 58, col, tHow - 0.2, tHow + 0.4, 1200, 'center');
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
  if (papers.length) mono(ctx, 'The information behind the work', W - M, 262, DIM, 15, tw(t, tSrc, 0.5) * (1 - tw(t, tEnters, 0.6)), 'right');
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

// ===================================================================== the five-second opening

/** the opening's still layer (deep navy into teal, a floor grid for depth, a vignette), drawn once per size */
let openBg: HTMLCanvasElement | null = null;
function openingBackdrop(w: number, h: number, col: string) {
  if (openBg && openBg.width === w && openBg.height === h && openBg.dataset.col === col) return openBg;
  openBg = Object.assign(document.createElement('canvas'), { width: w, height: h });
  openBg.dataset.col = col;
  const g = openBg.getContext('2d')!;
  g.scale(w / W, h / H);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#040a14');
  bg.addColorStop(0.55, '#06182a');
  bg.addColorStop(1, '#072a32');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // the floor: a perspective grid that recedes to the horizon behind the company card
  const hz = 640;
  g.strokeStyle = rgba(mix(col, '#2fb5c4', 0.5), 0.13);
  g.lineWidth = 1;
  for (let i = -14; i <= 14; i++) {
    g.beginPath();
    g.moveTo(W / 2 + i * 40, hz);
    g.lineTo(W / 2 + i * 260, H + 40);
    g.stroke();
  }
  for (let j = 1; j < 11; j++) {
    const y = hz + (H - hz) * (j / 10) ** 1.8;
    g.globalAlpha = 0.25 + 0.75 * (j / 10);
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  g.globalAlpha = 1;
  const hzG = g.createLinearGradient(0, hz - 80, 0, hz + 120);
  hzG.addColorStop(0, 'rgba(47,181,196,0)');
  hzG.addColorStop(0.45, 'rgba(47,181,196,0.10)');
  hzG.addColorStop(1, 'rgba(47,181,196,0)');
  g.fillStyle = hzG;
  g.fillRect(0, hz - 80, W, 200);
  const v = g.createRadialGradient(W / 2, H * 0.48, 300, W / 2, H * 0.5, 1150);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.6)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  return openBg;
}

/** Stage 1, 0-5 s: "Welcome to NEBULA ECI", its supporting line and the visitor's company (approved logo and exact
 *  name, or the exact name alone) on one composition, over deep navy with slow light and a floor for depth. It is the
 *  whole introduction: the gateway into Phase 0 follows at once. */
const opening: Renderer = (s) => {
  const { ctx, t, pal, plan, assets } = s;
  const pl = s.scene.payload;
  const col = colOf(0, pal);
  const sc = ctx.getTransform();
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(openingBackdrop(ctx.canvas.width, ctx.canvas.height, col), 0, 0);
  ctx.restore();
  ctx.setTransform(sc);
  // slow light: two soft beams drifting across, and a breathing glow behind the company card
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  [[0.08, -0.35, '#2fb5c4'], [0.05, 0.15, col]].forEach(([sp, ph, c], i) => {
    const x = lerp(-400, W + 400, ((t * (sp as number) + (ph as number) + 1) % 1.6) / 1.6);
    const g = ctx.createLinearGradient(x - 260, 0, x + 260, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, rgba(c as string, 0.07 + 0.03 * i));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(x, 0);
    ctx.transform(1, 0, -0.35, 1, 0, 0);
    ctx.translate(-x, 0);
    ctx.fillStyle = g;
    ctx.fillRect(x - 260, 0, 520, H);
    ctx.restore();
  });
  ctx.restore();
  glow(ctx, 1480, 640, 560, col, 0.12 + 0.03 * Math.sin(t * 1.4));
  if (s.bgOnly) return; // Round 12: the background layer ends here
  // NEBULA × ECI, held at the top from the first frame
  const ia = tw(t, 0, 0.35, E.outCubic);
  const lh = 56;
  const ly = 128;
  const gap = 34;
  const nebW = assets.nebulaLogo?.naturalWidth ? (assets.nebulaLogo.naturalWidth / assets.nebulaLogo.naturalHeight) * lh + lh * 0.56 : lh * 4;
  const x0 = W / 2 - (nebW + gap + lh * 2.25) / 2;
  nebulaLogo(ctx, assets.nebulaLogo, x0 + nebW / 2, ly, lh, ia);
  ctx.fillStyle = rgba(INK, 0.35 * ia);
  ctx.fillRect(x0 + nebW + gap / 2 - 1, ly - lh * 0.45, 2, lh * 0.9);
  eciMark(ctx, x0 + nebW + gap + lh * 0.5, ly, lh * 0.46, pal, t, ia, false);
  txt(ctx, 'ECI', x0 + nebW + gap + lh * 1.08, ly + lh * 0.3, SANS(800, lh * 0.82), INK, 'left', ia);
  // the industry environment on the right: the sector's own scene (an industry example, labelled so), built bottom-up
  const dA = tw(t, 0.35, 0.7, E.outCubic);
  if (dA > 0.01) {
    drawDiorama(ctx, familyOf(plan.direction.world || '', hintOf(s)), {
      a: dA, t, cx: 1480, cy: 640, accent: col, build: tw(t, 0.35, 1.8, E.linear), labels: tw(t, 1.6, 1.0, E.linear), dim: 0,
    });
    mono(ctx, `Industry example  ·  ${pl.kicker || pl.sector || ''}`.replace(/\s+·\s+$/, ''), 1480, 960, DIM, 15, tw(t, 1.4, 0.5), 'center', 640);
  }
  // level 1 + 2 text, left: the welcome and its supporting line
  kin(ctx, 'Welcome to NEBULA ECI', M, 330, t, { family: FONT.eci, size: 84, weight: 800, t0: 0.2, fill: INK, st: 0.022 });
  txt(ctx, 'Let’s explore how intelligent operations can transform your business.', M, 392 + (1 - tw(t, 0.7, 0.5)) * 10, SANS(500, 28), 'rgba(238,241,247,0.88)', 'left', tw(t, 0.7, 0.5));
  // the company card, under it: approved logo, exact name (or the sector when no name was given), verified industry
  // and place, one verified line, the evidence tag. Unverified names are labelled by the tag; nothing is invented.
  const ca = tw(t, 1.0, 0.6, E.outCubic);
  if (ca > 0.01) {
    const greetName = pl.verified || pl.name !== 'Welcome';
    const name = greetName ? pl.name : pl.kicker || '';
    const subj = assets.logo && greetName ? brandSubject(plan, assets, pal, 320, 110) : null;
    const kick = (greetName ? [pl.kicker, pl.place] : [pl.place]).filter(Boolean).join('  ·  ');
    const detail = pl.verified && pl.detail ? pl.detail : '';
    const cw = 800;
    const tw0 = cw - 96;
    // the name on one line, as large as fits (down to 34 px); only a name too long for that wraps onto two lines
    // (Round 12: long sector names ran out of the card into the industry scene)
    const nz1 = name ? fitSize(ctx, name, FONT.eci, 800, 64, tw0, 34) : 0;
    const nameLines = !name ? [] : mw(ctx, name, SANS(800, nz1)) <= tw0 ? [name] : fitWrap(ctx, name, FONT.eci, 800, 46, tw0, 2, 30, 1.1).lines;
    const nzz = nameLines.length > 1 ? fitWrap(ctx, name, FONT.eci, 800, 46, tw0, 2, 30, 1.1).size : nz1;
    const extra = nameLines.length > 1 ? Math.round(nzz * 1.1) : 0;
    const ch = 150 + extra + (subj ? 120 : 0) + (detail ? 40 : 0) + (pl.status_tag ? 40 : 0);
    const cx0 = M;
    const cy0 = 452 + (1 - ca) * 24;
    glass(ctx, cx0, cy0, cw, ch, ca, col);
    ctx.save();
    ctx.globalAlpha *= ca;
    ctx.fillStyle = col;
    ctx.fillRect(cx0, cy0 + 28, 4, ch - 56);
    const tx = cx0 + 48;
    let y = cy0 + 40;
    if (subj) {
      const k = Math.min(1, 320 / subj.width, 110 / subj.height);
      ctx.drawImage(subj, tx, y, subj.width * k, subj.height * k);
      y += 120;
    }
    if (name) {
      nameLines.forEach((ln, j) => kin(ctx, ln, tx, y + 48 + j * Math.round(nzz * 1.1), t, { family: FONT.eci, size: nzz, weight: 800, t0: 1.05 + j * 0.25, fill: INK, st: 0.015 }));
      y += 66 + extra;
    }
    if (kick) {
      mono(ctx, kick, tx, y + 22, mix(col, '#ffffff', 0.25), 17, tw(t, 1.4, 0.5), 'left', tw0);
      y += 40;
    }
    if (detail) {
      const df = fitWrap(ctx, detail, FONT.eci, 500, 21, tw0, 1, 16, 1.3);
      txt(ctx, df.lines[0] + (df.lines.length > 1 ? '…' : ''), tx, y + 24, df.f, 'rgba(238,241,247,0.86)', 'left', tw(t, 1.6, 0.5));
      y += 40;
    }
    ctx.restore();
    if (pl.status_tag) evidenceTag(ctx, s.scene.evidence_level || 'UNKNOWN', pl.status_tag, tx, y + 22, pal, ca * tw(t, 1.6, 0.5), 'left');
    // one slow light sweep across the card as the company is named
    const sw = tw(t, 1.5, 1.6, E.io);
    if (sw > 0 && sw < 1) {
      ctx.save();
      rr(ctx, cx0, cy0, cw, ch, 22);
      ctx.clip();
      const sx = lerp(cx0 - 260, cx0 + cw + 260, sw);
      const g = ctx.createLinearGradient(sx - 160, 0, sx + 160, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, rgba(AMBER, 0.14));
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx0, cy0, cw, ch);
      ctx.restore();
    }
  }
};

// ===================================================================== level 1: understand, then lay the ground

/** an icon for an outcome worth naming (reference and general outcomes) */
function outcomeIcon(name: string) {
  const n = name.toLowerCase();
  return /optimis/.test(n) ? 'gear' : /downtime/.test(n) ? 'wrench' : /supply/.test(n) ? 'truck' : /product dev/.test(n) ? 'spark'
    : /connected/.test(n) ? 'globe' : /decision/.test(n) ? 'chart' : /visib/.test(n) ? 'gauge' : /search/.test(n) ? 'clock'
      : /service/.test(n) ? 'people' : /knowledge/.test(n) ? 'db' : 'check';
}

/** what kind of application a data source is, so its window shows what that application looks like */
function sysKind(name: string) {
  const n = name.toLowerCase();
  return /erp|sap/.test(n) ? 'erp' : /crm|sales/.test(n) ? 'crm' : /financ|account|billing|tally/.test(n) ? 'fin'
    : /inventor|stock|wms|warehouse/.test(n) ? 'inv' : /quality|qms|lims/.test(n) ? 'qual' : /excel|sheet/.test(n) ? 'xls'
      : /mail/.test(n) ? 'mail' : /ticket|helpdesk|service desk/.test(n) ? 'ticket' : /fleet|tms|transport|gps/.test(n) ? 'fleet'
        : /maint|cmms/.test(n) ? 'wo' : /repo|code|ci\/cd|git/.test(n) ? 'code' : /weigh/.test(n) ? 'weigh'
          : /telemetry|iot|machine|sensor|scada|plant|mes|control/.test(n) ? 'live' : /wiki|doc|portal/.test(n) ? 'doc' : 'erp';
}
const SYS_ICON: Record<string, string> = { erp: 'db', crm: 'people', fin: 'coin', inv: 'box', qual: 'check', xls: 'chart', mail: 'mail', ticket: 'chat', fleet: 'truck', wo: 'wrench', code: 'code', weigh: 'gauge', live: 'gauge', doc: 'doc' };
const REC_VER = ['12 Park Road', '12, Park Rd.', 'Plot 12, Park Rd'];
const VER_COL = ['#d08a3c', '#b25bd0', '#c9c35a'];

/** one application window: title bar, a body that looks like that application, and the shared record's row */
function sysWindow(ctx: Ctx, x: number, y: number, w: number, h: number, name: string, col: string, t: number, a: number, ver: number, agreed: number) {
  if (a <= 0.01) return;
  const kind = sysKind(name);
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(13,17,25,0.95)';
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = rgba(col, 0.32);
  ctx.lineWidth = 1;
  rr(ctx, x, y, w, h, 12);
  ctx.stroke();
  // title bar
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  ctx.fillRect(x + 1, y + 1, w - 2, 30);
  [0, 1, 2].forEach((k) => {
    circ(ctx, x + 16 + k * 12, y + 16, 3.2);
    ctx.fillStyle = 'rgba(238,241,247,0.22)';
    ctx.fill();
  });
  const own = industryIcon(name);
  icon(ctx, own !== 'spark' && own !== 'db' ? own : SYS_ICON[kind] || 'db', x + 62, y + 16, 15, mix(col, '#ffffff', 0.4), 1.4);
  txt(ctx, name, x + 78, y + 21, SANS(650, 14), 'rgba(238,241,247,0.9)');
  // the body: what this application looks like (muted, so the record reads first)
  const bx = x + 14;
  const by = y + 42;
  const bw = w - 28;
  const bh = h - 42 - 52;
  const ink = (k: number) => `rgba(238,241,247,${k})`;
  ctx.fillStyle = ink(0.14);
  if (kind === 'erp' || kind === 'xls' || kind === 'wo' || kind === 'doc') {
    const rows = Math.max(2, Math.floor(bh / 18));
    ctx.fillStyle = ink(0.1);
    ctx.fillRect(bx, by, bw, 12);
    for (let r = 0; r < rows - 1; r++) {
      const yy = by + 18 + r * 18;
      ctx.fillStyle = ink(0.16);
      ctx.fillRect(bx, yy, bw * 0.3, 6);
      ctx.fillRect(bx + bw * 0.36, yy, bw * 0.28, 6);
      if (kind === 'wo') {
        rr(ctx, bx + bw * 0.74, yy - 3, bw * 0.24, 12, 6);
        ctx.fillStyle = rgba(r % 3 === 0 ? AMBER : col, 0.35);
        ctx.fill();
      } else ctx.fillRect(bx + bw * 0.7, yy, bw * 0.22, 6);
      if (kind === 'xls') {
        ctx.fillStyle = ink(0.06);
        ctx.fillRect(bx, yy + 9, bw, 1);
      }
    }
  } else if (kind === 'crm') {
    circ(ctx, bx + 18, by + 18, 16);
    ctx.fillStyle = ink(0.16);
    ctx.fill();
    ctx.fillRect(bx + 44, by + 8, bw * 0.4, 8);
    ctx.fillRect(bx + 44, by + 22, bw * 0.25, 6);
    for (let r = 0; r < 2; r++) ctx.fillRect(bx, by + 46 + r * 14, bw * (0.8 - r * 0.2), 6);
  } else if (kind === 'fin' || kind === 'weigh') {
    const n = 8;
    for (let k = 0; k < n; k++) {
      const hh = (0.3 + 0.6 * vn(k * 1.7, 4)) * (bh - 6);
      ctx.fillStyle = rgba(col, 0.32);
      ctx.fillRect(bx + (k * bw) / n + 3, by + bh - hh, bw / n - 8, hh);
    }
  } else if (kind === 'inv') {
    for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) {
      const cw2 = bw / 6 - 6;
      const lvlv = vn(r * 7 + k, 2);
      ctx.fillStyle = ink(0.08);
      ctx.fillRect(bx + k * (cw2 + 6), by + r * (bh / 2), cw2, bh / 2 - 6);
      ctx.fillStyle = rgba(lvlv < 0.25 ? AMBER : col, 0.4);
      ctx.fillRect(bx + k * (cw2 + 6), by + r * (bh / 2) + (bh / 2 - 6) * (1 - lvlv), cw2, (bh / 2 - 6) * lvlv);
    }
  } else if (kind === 'qual' || kind === 'live') {
    ctx.strokeStyle = ink(0.12);
    ctx.setLineDash([4, 5]);
    [0.2, 0.8].forEach((q) => {
      ctx.beginPath();
      ctx.moveTo(bx, by + bh * q);
      ctx.lineTo(bx + bw, by + bh * q);
      ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.strokeStyle = rgba(col, 0.7);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let k = 0; k <= 30; k++) {
      const u = k / 30;
      const v = kind === 'live' ? 0.5 + 0.28 * Math.sin(u * 14 + t * 2.4) * Math.cos(u * 5) : 0.5 + 0.25 * (vn(k * 0.9, 6) - 0.5) * 2;
      if (k) ctx.lineTo(bx + u * bw, by + bh * v);
      else ctx.moveTo(bx + u * bw, by + bh * v);
    }
    ctx.stroke();
  } else if (kind === 'mail' || kind === 'ticket') {
    const rows = Math.max(2, Math.floor(bh / 20));
    for (let r = 0; r < rows; r++) {
      const yy = by + r * 20;
      circ(ctx, bx + 5, yy + 5, 3.5);
      ctx.fillStyle = r === 0 ? rgba(col, 0.8) : ink(0.2);
      ctx.fill();
      ctx.fillStyle = ink(0.16);
      ctx.fillRect(bx + 16, yy + 2, bw * 0.3, 6);
      ctx.fillRect(bx + 16 + bw * 0.34, yy + 2, bw * 0.5, 6);
    }
  } else if (kind === 'fleet') {
    ctx.strokeStyle = rgba(col, 0.35);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bx, by + bh * 0.8);
    ctx.bezierCurveTo(bx + bw * 0.3, by, bx + bw * 0.6, by + bh, bx + bw, by + bh * 0.2);
    ctx.stroke();
    for (let k = 0; k < 3; k++) {
      const u = (t * 0.06 + k / 3) % 1;
      const p = [bx + u * bw, by + bh * (0.8 - 0.6 * u) + Math.sin(u * 6) * 8];
      circ(ctx, p[0], p[1], 4);
      ctx.fillStyle = AMBER;
      ctx.fill();
    }
  } else if (kind === 'code') {
    const rows = Math.max(2, Math.floor(bh / 14));
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = r % 3 === 0 ? rgba(col, 0.45) : ink(0.16);
      ctx.fillRect(bx + (r % 4) * 12, by + r * 14, bw * (0.25 + 0.5 * vn(r, 8)), 5);
    }
  }
  // the shared record: "Customer · address", in this application's own version
  const ry = y + h - 44;
  const vc = agreed > 0.5 ? '#2ea06e' : VER_COL[ver % 3];
  rr(ctx, x + 10, ry, w - 20, 34, 8);
  ctx.fillStyle = rgba(vc, 0.12);
  ctx.fill();
  ctx.strokeStyle = rgba(vc, 0.7);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  mono(ctx, 'CUSTOMER · ADDRESS', x + 22, ry + 22, 'rgba(238,241,247,0.6)', 12);
  const val = agreed > 0.5 ? REC_VER[0] : REC_VER[ver % 3];
  txt(ctx, val, x + w - 22, ry + 24, SANS(700, 18), agreed > 0.5 ? '#bfeeda' : '#fff4e0', 'right');
  ctx.restore();
}

/** Phase 1: application windows in conflict, then fed into a layered data platform (isometric planes) */
function systemsShot(ctx: Ctx, t: number, col: string, srcs: string[], tP1: number, tUnify: number, tLake: number, platform: string) {
  const n = srcs.length;
  const m = E.io(tw(t, tUnify, 1.0, E.linear)); // 0: the systems side by side, 1: aside, feeding the platform
  const cx = 960;
  const baseY = 770;
  // grid while in conflict → two columns beside the platform
  const slot = (i: number) => {
    const g = { x: 150 + (i % 3) * 600, y: 360 + Math.floor(i / 3) * 290, w: 420, h: 236 };
    const side = i % 2;
    const row = Math.floor(i / 2);
    const c = { x: side ? W - 120 - 330 : 120, y: 330 + row * 200, w: 330, h: 180 };
    return { x: lerp(g.x, c.x, m), y: lerp(g.y, c.y, m), w: lerp(g.w, c.w, m), h: lerp(g.h, c.h, m) };
  };
  const agreed = tw(t, tLake + 1.2, 0.4);
  const boxes = srcs.map((_, i) => slot(i));
  // the conflict: dashed links between windows holding different versions, flickering; one question
  const conflict = tw(t, tP1 + 0.9, 0.5) * (1 - m);
  if (conflict > 0.01) {
    const pairs = ([[0, 1], [1, 2], [3, 4], [4, 5], [0, 4], [2, 4]] as [number, number][]).filter(([a2, b2]) => a2 < n && b2 < n);
    pairs.forEach(([a2, b2], k) => {
      const A = boxes[a2];
      const B = boxes[b2];
      const p: Pt = [A.x + A.w / 2, A.y + A.h - 26];
      const q: Pt = [B.x + B.w / 2, B.y + B.h - 26];
      const w = 0.35 + 0.65 * Math.abs(Math.sin(t * 2.1 + k * 1.3));
      ctx.save();
      ctx.strokeStyle = rgba('#ff8a7a', 0.5 * conflict * w);
      ctx.setLineDash([6, 8]);
      ctx.lineDashOffset = -t * 20;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.quadraticCurveTo((p[0] + q[0]) / 2, Math.min(p[1], q[1]) - 50, q[0], q[1]);
      ctx.stroke();
      ctx.restore();
      const mx = (p[0] + q[0]) / 2;
      const my = (p[1] + q[1]) / 2 - 25;
      circ(ctx, mx, my, 12);
      ctx.fillStyle = rgba('#2a1414', 0.95 * conflict);
      ctx.fill();
      ctx.strokeStyle = rgba('#ff8a7a', 0.8 * conflict);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      txt(ctx, '≠', mx, my + 6, SANS(800, 17), rgba('#ffb4a8', conflict), 'center');
    });
    txt(ctx, 'One customer  ·  three addresses  ·  which one is right?', W / 2, 960, SANS(650, 24), rgba('#ffb4a8', conflict), 'center');
  }
  // the platform: four translucent planes stacked bottom-up, each a layer of the foundation
  const LAYERS = ['Ingest', 'Clean & match', 'Govern & secure', 'Serve'];
  const LCOL = [col, '#5aa9e6', '#7fe0b0', AMBER];
  const pw = 250;
  const pd = 105;
  const plane = (y: number, a: number, c: string, label: string, i: number) => {
    if (a <= 0.01) return;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.beginPath();
    ctx.moveTo(cx - pw, y);
    ctx.lineTo(cx, y - pd);
    ctx.lineTo(cx + pw, y);
    ctx.lineTo(cx, y + pd);
    ctx.closePath();
    ctx.fillStyle = rgba(c, 0.12);
    ctx.fill();
    ctx.strokeStyle = rgba(c, 0.85);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // the plane's grid: it holds structured data
    ctx.strokeStyle = rgba(c, 0.16);
    ctx.lineWidth = 1;
    for (let k = 1; k < 4; k++) {
      const u = k / 4;
      ctx.beginPath();
      ctx.moveTo(lerp(cx - pw, cx, u), lerp(y, y - pd, u));
      ctx.lineTo(lerp(cx, cx + pw, u), lerp(y + pd, y, u));
      ctx.moveTo(lerp(cx - pw, cx, u), lerp(y, y + pd, u));
      ctx.lineTo(lerp(cx, cx + pw, u), lerp(y - pd, y, u));
      ctx.stroke();
    }
    ctx.restore();
    mono(ctx, label.toUpperCase(), cx + pw + 18, y + 5, rgba(c, a), 13, 1, 'left');
    void i;
  };
  const pa = (i: number) => tw(t, tUnify + 0.35 + i * 0.22, 0.5, E.outCubic);
  for (let i = 0; i < 4; i++) plane(baseY - i * 64 - (1 - pa(i)) * 20, pa(i), LCOL[i], LAYERS[i], i);
  const stackA = pa(0);
  if (stackA > 0.01) {
    txt(ctx, platform, cx, baseY + pd + 52, SANS(800, 34), rgba(INK, stackA), 'center');
    // data moves up through the layers
    const beam = tw(t, tUnify + 1.2, 0.6);
    if (beam > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createLinearGradient(0, baseY, 0, baseY - 3 * 64);
      g.addColorStop(0, rgba(col, 0));
      g.addColorStop(1, rgba(mix(col, '#ffffff', 0.4), 0.6 * beam));
      ctx.fillStyle = g;
      ctx.fillRect(cx - 2, baseY - 3 * 64, 4, 3 * 64);
      ctx.restore();
      for (let k = 0; k < 3; k++) {
        const ph = (t * 0.6 + k / 3) % 1;
        glow(ctx, cx, baseY - ph * 3 * 64, 12, AMBER, 0.8 * beam * Math.sin(Math.PI * ph));
      }
    }
  }
  // every system feeds the platform: a channel from each window into the bottom layer, data moving along it
  if (m > 0.05) {
    boxes.forEach((B, i) => {
      const left = i % 2 === 0;
      const p: Pt = [left ? B.x + B.w : B.x, B.y + B.h / 2];
      const q: Pt = [cx + (left ? -pw * 0.55 : pw * 0.55), baseY - 10];
      const path = bez(p, [p[0] + (left ? 120 : -120), p[1]], [q[0] + (left ? -80 : 80), q[1] - 60], q, 24);
      neon(ctx, () => trim(ctx, path, 0, tw(t, tUnify + 0.5 + i * 0.08, 0.6, E.io)), col, 1.4, 0.55 * m);
      if (t > tUnify + 1.0) for (let k = 0; k < 2; k++) {
        const ph = (t * 0.5 + i * 0.17 + k * 0.5) % 1;
        glow(ctx, ...along(path, ph), 11, AMBER, 0.85 * m * Math.sin(Math.PI * ph));
      }
    });
  }
  // the windows, on top of their channels
  srcs.forEach((src, i) => {
    const B = boxes[i];
    const a = tw(t, tP1 + i * 0.12, 0.45, E.outCubic);
    sysWindow(ctx, B.x, B.y + (1 - a) * 16, B.w, B.h, src, col, t, a, i, agreed);
  });
  // one agreed record comes out of the top of the platform
  const gr = tw(t, tLake + 0.8, 0.5, E.outBack);
  if (gr > 0.01) {
    const gy = baseY - 3 * 64 - pd - 46;
    const r = chip(ctx, `Customer  ·  ${REC_VER[0]}  ·  one agreed version`, cx, gy, { fill: 'rgba(46,160,110,0.16)', stroke: 'rgba(46,160,110,0.8)', text: '#bfeeda', size: 19, alpha: gr, align: 'center', dot: '#2ea06e' });
    void r;
  }
}

const level1: Renderer = (s) => {
  const { ctx, t, D } = s;
  const pl = s.scene.payload;
  const k = 1;
  const L = lv(s.plan, k);
  const bs = beatsOf(s);
  // three shots: Phase 0 (goals), Phase 1 (one data platform), the ladder from standardising to agents
  const bP0 = beat(bs, 'p0');
  const bQ = beat(bs, 'p0q');
  const bP1 = beat(bs, 'p1');
  const bLad = beat(bs, 'ladder');
  const bCh1 = beat(bs, 'chaos');
  const bS1 = beat(bs, 's1');
  const tP0 = has(bP0) ? bP0.t0 : 0.4;
  // the plan's own captions (Round 10): when the older per-idea beats are absent, every idea waits for its caption
  const bWhat = beat(bs, 'what');
  const bOut = beat(bs, 'o1');
  const paced = !has(bQ) && has(bWhat);
  const tQ = has(bQ) ? bQ.t0 : paced ? bWhat.t0 + 0.2 : Math.max(tP0 + 0.15, arrivalT(s) + CHAPTER.hold + CHAPTER.shrink * 0.6);
  const tP1 = has(bP1) ? bP1.t0 : has(bCh1) ? bCh1.t0 : D * 0.5;
  const tLad = has(bLad) ? bLad.t0 : has(bS1) ? bS1.t0 - 0.35 : D * 0.78;
  const bJoin = beat(bs, 'lake');
  const tUnify = has(bJoin) ? bJoin.t0 - 0.2 : wordAt(s, bP1, /unify/, 0.45);
  const tNot = paced ? tQ + 2.2 : Math.max(wordAt(s, bQ, /\bnot\b/, 0.3), tQ + 0.7);
  const tBut = paced ? tNot + 1.1 : Math.max(wordAt(s, bQ, /measurable/, 0.65), tNot + 0.75);
  const real = 0; // the world stays a quiet drawing behind the 3D shots
  const gp = gateP(s);
  const cam = camera(t, D, { drift: 6 });
  const by = 800;
  environment(s, k, {
    cam, world: 'real', wire: 1 - real, build: tw(t, 0.3, Math.max(2, tP1 - 0.3), E.io), by, ws: 0.84, dim: 0.42 - real * 0.12,
  });
  if (s.bgOnly) return; // Round 12: the background layer ends here
  void titleSettled;

  // ---- shot 1: Phase 0 · define AI goals. A horizon from today to five years out is drawn; the five-year question is
  // written across it; "an AI-powered company" is struck out for measurable outcomes; then the outcomes worth naming
  // (examples, not claims about the visitor) light up along the road, one by one
  const bObj = beat(bs, 'p0obj');
  // one caption for all outcomes: they rise one after another on it and then stand together (no hopping focus)
  const oneOut = paced && has(bOut) && !has(beat(bs, 'o2'));
  const tObj = has(bObj) ? bObj.t0 : oneOut ? bOut.t0 + 0.3 + 5 * 0.45 + 0.4 : tP1 - 1.2;
  const p0A = tw(t, tP0 - 0.2, 0.6, E.outCubic) * (1 - tw(t, tP1 - 0.4, 0.6));
  if (p0A > 0.01) {
    ctx.save();
    ctx.globalAlpha *= p0A;
    // the road: today (left, low) → five years (right, high)
    const road = bez([M + 40, 968], [640, 972], [1200, 930], [W - M - 40, 820], 64);
    const draw = tw(t, tP0 + 0.1, 1.0, E.io);
    neon(ctx, () => trim(ctx, road, 0, draw), L.col, 2.2, 0.75);
    if (draw > 0.02) glow(ctx, ...along(road, draw), 30, mix(L.col, '#ffffff', 0.4), 0.6 * (1 - tw(t, tP0 + 1.2, 0.5)));
    mono(ctx, 'Today', M + 40, 1004, DIM, 15, tw(t, tP0 + 0.2, 0.5));
    mono(ctx, 'In five years', W - M - 40, 860, L.col, 15, tw(t, tP0 + 0.9, 0.4), 'right');
    // the question, written large across the sky
    const q = pl.p0?.question || '';
    const qf = fitWrap(ctx, `“${q}”`, FONT.eci, 800, 64, 1640, 2, 40, 1.12);
    const qy = 372;
    qf.lines.forEach((ln, j) =>
      kin(ctx, ln, W / 2, qy + j * qf.lh, t, { family: FONT.eci, size: qf.size, weight: 800, t0: Math.max(tQ - 0.1, tP0 + 0.6) + j * 0.45, fill: INK, st: 0.016, align: 'center' }));
    // not … but …
    const yN = qy + qf.lines.length * qf.lh + 30;
    const notS = pl.p0?.not_ || 'An “AI-powered company”';
    const fN = SANS(600, 34);
    const na = tw(t, tNot - 0.1, 0.4);
    const strike = tw(t, tNot + 0.5, 0.6, E.outCubic);
    const wN = mw(ctx, notS, fN);
    const xN = W / 2 - wN / 2 + 40;
    mono(ctx, 'NOT', xN - 30, yN, DIM, 18, na, 'right');
    txt(ctx, notS, xN, yN + 4, fN, DIM, 'left', na * (1 - 0.45 * strike));
    if (strike > 0) {
      ctx.fillStyle = rgba('#ff8a7a', 0.85 * na);
      ctx.fillRect(xN - 6, yN - 7, (wN + 12) * strike, 3);
    }
    const butS = pl.p0?.but || 'Measurable business outcomes that create lasting value';
    const fB = SANS(700, 40);
    const ba = tw(t, tBut - 0.1, 0.5, E.outCubic);
    const wB = mw(ctx, butS, fB);
    const xB = W / 2 - Math.min(wB, 1400) / 2 + 40;
    mono(ctx, 'BUT', xB - 30, yN + 68, AMBER, 18, ba, 'right');
    txt(ctx, butS, xB, yN + 72 + (1 - ba) * 10, fB, AMBER, 'left', ba);
    // the outcomes worth naming, rising from the road as milestones (labelled as examples); each is brought forward
    // while its own caption explains it, then all five stand together for "the objective is business value"
    const items: string[] = (pl.understand || []).slice(0, 5);
    const oB = items.map((_, i) => beat(bs, `o${i + 1}`));
    const i0 = tBut + 0.9;
    const i1 = Math.max(i0 + 2.4, tObj - 0.4);
    const oAt = (i: number) => (oneOut ? bOut.t0 + 0.3 + i * 0.45 : has(oB[i]) ? oB[i].t0 : lerp(i0, i1, items.length > 1 ? i / (items.length - 1) : 0));
    mono(ctx, pl.understand_label || 'Outcomes worth naming · examples', M + 150, 1004, L.col, 15, tw(t, oAt(0) - 0.4, 0.5));
    const allLit = tw(t, tObj - 0.2, 0.6);
    items.forEach((it, i) => {
      const u = 0.1 + (i / Math.max(1, items.length - 1)) * 0.74;
      const at = oAt(i) - 0.15;
      const a = tw(t, at, 0.5, E.outCubic);
      if (a <= 0.01) return;
      const next = i + 1 < items.length ? oAt(i + 1) - 0.25 : tObj - 0.2;
      const focus = oneOut ? 0 : tw(t, at, 0.35) * (1 - tw(t, next, 0.35));
      const hot = focus > 0.5;
      const [px, py] = along(road, u);
      const stem = 150 + (i % 2) * 80;
      const top = py - stem * a;
      // the stem and the milestone on the road
      ctx.strokeStyle = rgba(hot ? AMBER : L.col, 0.55 * a);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px, py - 8);
      ctx.lineTo(px, top + 34);
      ctx.stroke();
      circ(ctx, px, py, 6);
      ctx.fillStyle = rgba(hot ? AMBER : mix(L.col, '#ffffff', 0.4), a);
      ctx.fill();
      circ(ctx, px, py, 12 + 3 * focus);
      ctx.strokeStyle = rgba(hot ? AMBER : L.col, 0.5 * a);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (hot) glow(ctx, px, py, 26, AMBER, 0.45 * focus);
      // the icon tile: glass, thin line icon, its index
      const lvl = Math.max(focus, allLit, 0.55);
      const tsz = 74;
      ctx.save();
      ctx.globalAlpha *= a * lvl;
      rr(ctx, px - tsz / 2, top - tsz / 2 + 4, tsz, tsz, 14);
      ctx.fillStyle = 'rgba(12,16,24,0.86)';
      ctx.fill();
      ctx.strokeStyle = rgba(hot ? AMBER : L.col, hot ? 0.9 : 0.45);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
      icon(ctx, outcomeIcon(it), px, top + 4, 36, hot ? '#ffd9a0' : mix(L.col, '#ffffff', 0.45), 1.6, a * lvl);
      mono(ctx, String(i + 1).padStart(2, '0'), px, top - tsz / 2 - 10, hot ? AMBER : DIM, 14, a * lvl, 'center');
      const f = fitWrap(ctx, it.split(' — ')[0], FONT.eci, 700, 25, 270, 2, 18, 1.2);
      f.lines.forEach((ln, j) => txt(ctx, ln, px, top + tsz / 2 + 32 + j * f.lh, f.f, hot ? '#fff4e0' : INK, 'center', a * lvl));
    });
    ctx.restore();
  }

  // ---- shot 2: Phase 1 · the systems where the data lives, as the applications they are, each holding its own version
  // of the same record (the conflict is shown, not described); then every system feeds one layered data platform and
  // one agreed version of the record comes out of it
  const srcs: string[] = (pl.sources || []).slice(0, 6);
  const bLake = beat(bs, 'lake');
  const bStd = beat(bs, 'std');
  const tLake = has(bLake) && bLake.t0 > tUnify + 1.5 ? bLake.t0 : tUnify + 2.2;
  const tStd = has(bStd) ? bStd.t0 : tLad;
  const p1A = tw(t, tP1 - 0.2, 0.5) * (1 - tw(t, tStd - 0.35, 0.45)) * (1 - gp);
  if (srcs.length && p1A > 0.01) {
    ctx.save();
    ctx.globalAlpha *= p1A;
    systemsShot(ctx, t, L.col, srcs, tP1, tUnify, tLake, pl.platform || 'Unified data platform');
    ctx.restore();
  }

  // ---- shot 3a: "a process that varies by person cannot be automated": each department's process runs differently
  // for each person (wavering tracks, out of step); standardised, the tracks line up and move together
  const procs: string[] = (pl.processes || []).slice(0, 5);
  const tiles: string[] = pl.foundation || [];
  const sB = tiles.map((_, i) => beat(bs, `s${i + 1}`));
  const tS1 = has(sB[0]) ? sB[0].t0 : tLad + 3;
  const p3A = tw(t, tStd - 0.2, 0.7) * (1 - tw(t, tLad - 0.2, 0.7)) * (1 - gp);
  if (p3A > 0.01) {
    ctx.save();
    ctx.globalAlpha *= p3A;
    const tFix = wordAt(s, bStd, /cannot|automated|standardise first/, 0.6);
    const straight = tw(t, tFix + 0.3, 1.6, E.io);
    const x0 = 560;
    const x1 = 1640;
    txt(ctx, straight > 0.5 ? 'One shared process' : 'The same process, run differently by each person', W / 2, 452, SANS(700, 34), straight > 0.5 ? mix(L.col, '#ffffff', 0.3) : INK, 'center');
    procs.forEach((p, i) => {
      const y = 540 + i * 100;
      const a = tw(t, tStd + i * 0.18, 0.5);
      txt(ctx, p, x0 - 30, y + 8, SANS(650, 24), INK, 'right', a);
      for (let r = 0; r < 3; r++) {
        ctx.beginPath();
        for (let q = 0; q <= 40; q++) {
          const u = q / 40;
          const x = lerp(x0, x1, u);
          const wob = Math.sin(u * (5 + r * 2.3) + i * 1.7 + r) * (14 + r * 5) * (1 - straight);
          const yy = y + (r - 1) * 12 * (1 - straight) + wob;
          if (q === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.strokeStyle = straight > 0.5 ? rgba(L.col, 0.8 * a) : rgba(['#d08a3c', '#b25bd0', '#c9c35a'][r], 0.6 * a);
        ctx.lineWidth = 2.2;
        ctx.stroke();
        const sp = straight > 0.5 ? 0.14 : 0.08 + r * 0.05;
        const ph = (t * sp + r * 0.31 * (1 - straight) + i * 0.13) % 1;
        const xx = lerp(x0, x1, ph);
        const yy = y + (r - 1) * 12 * (1 - straight) + Math.sin(ph * (5 + r * 2.3) + i * 1.7 + r) * (14 + r * 5) * (1 - straight);
        glow(ctx, xx, yy, 16, straight > 0.5 ? AMBER : '#ff9a7a', 0.85 * a);
      }
    });
    ctx.restore();
  }

  // ---- shot 3b: the foundation, step by step. One process is shown changing at every step: simplified (steps that
  // add nothing are removed), standardised (three ways become one), digitised (paper becomes data), automated (it runs
  // by itself), agentified (an agent runs it and a person approves the critical step). A rail names the five steps.
  const jA = tw(t, tLad - 0.1, 0.7) * (1 - gp);
  if (tiles.length === 5 && jA > 0.01) {
    ctx.save();
    ctx.globalAlpha *= jA;
    // steps without their own caption share the time left in the stage (one caption now introduces all five)
    const compact = !has(sB[1]);
    const lit0 = tLad + 0.9;
    const litGap = Math.max(0.7, Math.min(1.1, (D - 1.4 - lit0) / Math.max(1, tiles.length - 1)));
    const gap = Math.max(1.2, Math.min(3.2, (D - 1.2 - tS1) / Math.max(1, tiles.length - 1)));
    const sAt = (i: number) => (compact ? lit0 + i * litGap : has(sB[i]) ? sB[i].t0 : tS1 + i * gap);
    const step = t < sAt(0) - 0.2 ? -1 : [0, 1, 2, 3, 4].filter((i) => t >= sAt(i) - 0.2).pop()!;
    const u = (i: number) => tw(t, sAt(i), 1.8, E.io);
    // the rail: five stations, the current one lit
    const rx0 = 360;
    const rx1 = W - 360;
    const ry = 330;
    ctx.strokeStyle = rgba(L.col, 0.3);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rx0, ry);
    ctx.lineTo(rx1, ry);
    ctx.stroke();
    const prog = step < 0 ? tw(t, tLad, 1.5) * 0.04 : (step + Math.min(1, (t - sAt(step)) / 2.5)) / 4;
    ctx.strokeStyle = rgba(AMBER, 0.85);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(rx0, ry);
    ctx.lineTo(lerp(rx0, rx1, clamp(prog)), ry);
    ctx.stroke();
    tiles.forEach((tl, i) => {
      const x = lerp(rx0, rx1, i / 4);
      const a = tw(t, tLad + i * 0.25, 0.5, E.outCubic);
      const on = i === step;
      const done = step > i;
      circ(ctx, x, ry, on ? 16 : 11);
      ctx.fillStyle = on ? AMBER : done ? L.col : 'rgba(20,28,32,0.95)';
      ctx.globalAlpha *= a;
      ctx.fill();
      ctx.strokeStyle = on ? '#fff4e0' : rgba(L.col, 0.8);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.globalAlpha /= a || 1;
      if (done) icon(ctx, 'check', x, ry, 14, '#0d1418', 2.4, a);
      if (on) glow(ctx, x, ry, 60, AMBER, 0.6);
      txt(ctx, tl, x, ry + 48, SANS(on ? 800 : 650, on ? 28 : 22), on ? '#fff4e0' : done ? mix(L.col, '#ffffff', 0.4) : DIM, 'center', a);
    });
    if (compact) {
      // the order of the work, said once under the rail while the stations light in turn
      txt(ctx, pl.foundation_label || 'Standardise first, then agentify', W / 2, 520, SANS(800, 46), INK, 'center', tw(t, tLad + 0.3, 0.6));
      txt(ctx, 'Each step builds on the one before', W / 2, 572, SANS(500, 26), mix(L.col, '#ffffff', 0.45), 'center', tw(t, tLad + 0.6, 0.6));
    }
    // the process itself, on a line across the frame
    const py = 680;
    const X = (k: number, n: number) => lerp(300, W - 300, n > 1 ? k / (n - 1) : 0.5);
    const node = (x: number, y: number, ic: string, col: string, a: number, r = 30) => {
      if (a <= 0.01) return;
      circ(ctx, x, y, r);
      ctx.fillStyle = rgba(mix(col, '#0d1418', 0.72), 0.95 * a);
      ctx.fill();
      ctx.strokeStyle = rgba(col, 0.9 * a);
      ctx.lineWidth = 2;
      ctx.stroke();
      icon(ctx, ic, x, y, r * 0.9, mix(col, '#ffffff', 0.35), 1.8, a);
    };
    const line = (pts: Pt[], col: string, a: number, w = 2.4) => {
      if (a <= 0.01 || pts.length < 2) return;
      ctx.strokeStyle = rgba(col, a);
      ctx.lineWidth = w;
      ctx.beginPath();
      pts.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.stroke();
    };
    const say = (head: string, sub: string, a: number) => {
      txt(ctx, head, W / 2, 486, SANS(800, 48), INK, 'center', a);
      txt(ctx, sub, W / 2, 536, SANS(500, 26), mix(L.col, '#ffffff', 0.45), 'center', a);
    };
    // what changes at this step, said plainly under the process (level 3: the label on the action)
    const change = (s0: string, s1: string, at: number) => {
      const a = tw(t, at, 0.5, E.outCubic);
      if (a <= 0.01) return;
      const f1 = SANS(700, 26);
      const w0 = mw(ctx, s0, f1);
      const w1 = mw(ctx, s1, f1);
      const x0 = W / 2 - (w0 + 70 + w1) / 2;
      txt(ctx, s0, x0, py + 190, f1, 'rgba(238,241,247,0.55)', 'left', a);
      const ax = x0 + w0 + 35;
      ctx.save();
      ctx.globalAlpha *= a;
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax - 16, py + 181);
      ctx.lineTo(ax + 14, py + 181);
      ctx.moveTo(ax + 5, py + 172);
      ctx.lineTo(ax + 14, py + 181);
      ctx.lineTo(ax + 5, py + 190);
      ctx.stroke();
      ctx.restore();
      txt(ctx, s1, x0 + w0 + 70, py + 190, f1, '#fff4e0', 'left', a);
    };
    // the five steps of the one process, named under their nodes once it is down to five
    const STEPS = ['Request', 'Check', 'Approve', 'Record', 'Close'];
    const names = (xs: number[], a: number) => xs.forEach((x, k) => txt(ctx, STEPS[k], x, py + 66, SANS(600, 19), DIM, 'center', a));
    const s1u = u(0);
    // 1 · simplify: nine tangled steps; four that add nothing are struck out; five remain, in a straight line
    const KEEP = [0, 1, 3, 6, 8];
    if (!compact && step <= 0) {
      const ia = step === 0 ? 1 : tw(t, tLad, 0.45);
      say('Simplify', 'remove what adds no value', step === 0 ? tw(t, sAt(0) - 0.2, 0.5) : 0);
      const pts: Pt[] = [];
      for (let k = 0; k < 9; k++) {
        const kept = KEEP.indexOf(k);
        const x0 = X(k, 9);
        const y0 = py + [0, -90, 60, -40, 110, -110, 30, -60, 0][k];
        const gone = kept < 0 ? tw(t, sAt(0) + 0.4 + k * 0.08, 0.6) : 0;
        const x = kept >= 0 ? lerp(x0, X(kept, 5), tw(t, sAt(0) + 1.2, 1.0, E.io)) : x0;
        const y = kept >= 0 ? lerp(y0, py, tw(t, sAt(0) + 1.2, 1.0, E.io)) : y0;
        if (kept >= 0 || gone < 1) pts.push([x, y]);
        if (kept < 0) {
          node(x, y, 'doc', '#ff8a7a', ia * (1 - gone), 26);
          if (step === 0 && gone > 0 && gone < 1) {
            ctx.strokeStyle = rgba('#ff8a7a', 0.9 * (1 - gone));
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(x - 20, y - 20);
            ctx.lineTo(x + 20, y + 20);
            ctx.stroke();
          }
        }
      }
      line(pts, L.col, 0.6 * ia);
      if (step === 0) {
        names([0, 1, 2, 3, 4].map((k) => X(k, 5)), tw(t, sAt(0) + 2.0, 0.5));
        change('9 steps', '5 steps that add value', sAt(0) + 1.4);
      }
      KEEP.forEach((k, j) => {
        const x = lerp(X(k, 9), X(j, 5), tw(t, sAt(0) + 1.2, 1.0, E.io));
        const y = lerp(py + [0, -90, 60, -40, 110, -110, 30, -60, 0][k], py, tw(t, sAt(0) + 1.2, 1.0, E.io));
        node(x, y, 'doc', L.col, ia);
      });
    }
    const five = [0, 1, 2, 3, 4].map((k) => X(k, 5));
    // 2 · standardise: the process exists in three versions (one per person); they converge on one
    if (!compact && step === 1) {
      say('Standardise', 'one agreed way of working', tw(t, sAt(1) - 0.2, 0.5));
      const c = u(1);
      [0, 1, 2].forEach((r) => {
        const off = (r - 1) * 120 * (1 - c);
        const pts = five.map((x, k): Pt => [x + (r - 1) * 30 * Math.sin(k * 1.7 + r) * (1 - c), py + off + Math.sin(k * 2 + r) * 26 * (1 - c)]);
        line(pts, c > 0.95 ? L.col : ['#d08a3c', '#b25bd0', '#c9c35a'][r], 0.75);
        const team = (procs[r] || ['Team A', 'Team B', 'Team C'][r]);
        txt(ctx, c > 0.95 ? (r === 1 ? 'Every team' : '') : team, pts[0][0] - 44, pts[0][1] + 7, SANS(650, 18), c > 0.95 ? mix(L.col, '#ffffff', 0.4) : ['#d08a3c', '#b25bd0', '#c9c35a'][r], 'right', 1);
        pts.forEach((p) => node(p[0], p[1], 'doc', c > 0.95 ? L.col : ['#d08a3c', '#b25bd0', '#c9c35a'][r], r === 1 || c < 0.95 ? 1 : 0));
      });
      names(five, tw(t, sAt(1) + 1.6, 0.4));
      change('3 team workflows', '1 agreed process', sAt(1) + 1.2);
    }
    // 3 · digitise: each step's paper turns into data; data begins to move along the process
    if (!compact && step === 2) {
      say('Digitise', 'paper and spreadsheets become shared data', tw(t, sAt(2) - 0.2, 0.5));
      line(five.map((x): Pt => [x, py]), L.col, 0.7);
      five.forEach((x, k) => {
        const flip = tw(t, sAt(2) + 0.3 + k * 0.3, 0.45);
        ctx.save();
        ctx.translate(x, py);
        ctx.scale(Math.abs(Math.cos(flip * Math.PI)) || 0.02, 1);
        node(0, 0, flip < 0.5 ? 'doc' : 'db', flip < 0.5 ? '#d8cfb4' : L.col, 1);
        ctx.restore();
      });
      names(five, 1);
      change('Paper & spreadsheets', 'shared, structured data', sAt(2) + 1.0);
      if (t > sAt(2) + 2.0) for (let m = 0; m < 6; m++) {
        const ph = (t * 0.3 + m / 6) % 1;
        glow(ctx, lerp(five[0], five[4], ph), py, 12, mix(L.col, '#ffffff', 0.4), 0.9);
      }
    }
    // 4 · automate: the work item runs the whole process by itself, again and again; each step turns as it passes
    if (!compact && step === 3) {
      say('Automate', 'routine steps run by themselves', tw(t, sAt(3) - 0.2, 0.5));
      line(five.map((x): Pt => [x, py]), L.col, 0.8, 3);
      const ph = ((t - sAt(3)) * 0.42) % 1;
      const hx = lerp(five[0], five[4], ph);
      five.forEach((x) => {
        const near = Math.abs(hx - x) < 60;
        ctx.save();
        ctx.translate(x, py);
        ctx.rotate(near ? t * 4 : 0);
        node(0, 0, 'gear', near ? AMBER : L.col, 1);
        ctx.restore();
      });
      glow(ctx, hx, py, 40, AMBER, 0.95);
      circ(ctx, hx, py - 54, 10);
      ctx.fillStyle = AMBER;
      ctx.fill();
      names(five, 1);
      change('Manual hand-offs', 'routine steps run themselves', sAt(3) + 0.8);
    }
    // 5 · agentify: an agent carries the work; at the critical step it stops for a person, who approves; it goes on
    if (!compact && step === 4) {
      say('Agentify', 'agents carry out the work · people approve', tw(t, sAt(4) - 0.2, 0.5));
      line(five.map((x): Pt => [x, py]), L.col, 0.8, 3);
      const t0 = sAt(4) + 0.3;
      const ask = t0 + 1.2;
      const ok = ask + 0.9;
      const pos = t < ask ? lerp(five[0], five[2], E.io(clamp((t - t0) / 1.2))) : t < ok ? five[2] : lerp(five[2], five[4], E.io(clamp((t - ok) / 1.4)));
      five.forEach((x, k) => node(x, py, k === 2 ? 'shield' : 'spark', k === 2 ? (t >= ok ? '#2ea06e' : AMBER) : L.col, 1));
      // the person, above the critical step
      const pa = tw(t, ask - 0.4, 0.4);
      node(five[2], py + 150, 'user', t >= ok ? '#2ea06e' : AMBER, pa, 28);
      ctx.strokeStyle = rgba(t >= ok ? '#2ea06e' : AMBER, 0.6 * pa);
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(five[2], py + 120);
      ctx.lineTo(five[2], py + 34);
      ctx.stroke();
      ctx.setLineDash([]);
      txt(ctx, t < ok ? 'Waiting for a person to approve' : 'Approved · the agent continues', five[2], py + 222, SANS(700, 22), t < ok ? AMBER : '#7fe0b0', 'center', pa);
      [0, 1, 3, 4].forEach((k) => txt(ctx, STEPS[k], five[k], py + 66, SANS(600, 19), DIM, 'center', 1));
      glow(ctx, pos, py, 54, mix(L.col, '#ffffff', 0.3), 0.95);
      circ(ctx, pos, py, 14);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      mono(ctx, 'AI agent', pos, py - 50, INK, 15, 1, 'center');
    }
    if (!compact && step < 0) say('Five steps', 'each builds on the last', tw(t, tLad, 0.5) * (1 - tw(t, sAt(0) - 0.4, 0.3)));
    void s1u;
    ctx.restore();
  }
  chapter(s, k, HEAD_A[1], 'Then the foundation.', tP1);
  gateway(s, k, gp);
};

// ===================================================================== stage 1: the welcome, then Phase 0 + Phase 1

let s1A: HTMLCanvasElement | null = null;
let s1B: HTMLCanvasElement | null = null;
const s1Buffers = (w: number, h: number) => {
  if (!s1A || s1A.width !== w || s1A.height !== h) {
    s1A = Object.assign(document.createElement('canvas'), { width: w, height: h });
    s1B = Object.assign(document.createElement('canvas'), { width: w, height: h });
  }
  return [s1A, s1B!] as const;
};
const S1_CUT = 0.6;

// ===================================================================== Round 12: exit → clear → tunnel → reveal
/** seconds a stage's content (headings, cards, documents, graphics) takes to clear after its last caption */
const EXIT = 0.35;
/** seconds the next stage's content takes to appear once the gateway cut has completed */
const REVEAL = 0.35;
const _layers: HTMLCanvasElement[] = [];
let _depth = 0;

/**
 * Draw renderer `r` as two layers: its background (sky, ranges, ground, world: `bgOnly`) and its content at alpha
 * `a`. The content goes through a buffer the size of the target, so everything in it fades together (no element can
 * stay behind). At a = 1 it is a single ordinary draw.
 */
function layered(s: SceneCtx, r: Renderer, a: number) {
  if (s.bgOnly || a >= 0.999) return r(s);
  r({ ...s, bgOnly: true });
  if (a <= 0.002) return;
  const ctx = s.ctx;
  const d = _depth++;
  try {
    let buf = _layers[d];
    if (!buf) buf = _layers[d] = document.createElement('canvas');
    if (buf.width !== ctx.canvas.width || buf.height !== ctx.canvas.height) {
      buf.width = ctx.canvas.width;
      buf.height = ctx.canvas.height;
    }
    const g = buf.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, buf.width, buf.height);
    g.setTransform(ctx.getTransform());
    r({ ...s, ctx: g, noGate: true });
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha *= a;
    ctx.drawImage(buf, 0, 0);
    ctx.restore();
  } finally {
    _depth--;
  }
}

/**
 * A stage of the presentation with the coordinated hand-over: (1) its content plays to the end of its last caption,
 * (2) everything on it clears (EXIT), (3) only then the gateway opens on the empty stage and (4) the gateway cut carries
 * the camera into the next stage, whose content (5) appears once the cut has completed (REVEAL). No timing changes:
 * the clearing and the gateway use the stage's existing rest after its last caption, the reveal its existing lead.
 */
function staged(r: Renderer): Renderer {
  return (s) => {
    const i = s.plan.scenes.indexOf(s.scene);
    const last = i >= s.plan.scenes.length - 1;
    const prev = i > 0 ? s.plan.scenes[i - 1]?.transition_out : undefined;
    const tin = prev && prev.type !== 'none' ? Math.max(0.3, prev.duration || 0.6) : 0;
    const out = last ? 0 : tw(s.t, voiceEnd(s), EXIT, E.io);
    const inn = tin ? tw(s.t, tin, REVEAL, E.outCubic) : 1;
    layered({ ...s, noGate: !last }, r, (1 - out) * inn);
    if (!last && !s.bgOnly) gateway(s, levelOf(s), gateP(s));
  };
}

/** a part of a scene drawn by another renderer: its own payload, its time from `off`, its own length */
function part(s: SceneCtx, ctx: Ctx, payload: any, off: number, D: number, arrive: number): SceneCtx {
  const t = s.t - off;
  return {
    ...s, ctx, t, D, p: clamp(t / D), arrive, slideAt: s.slideAt === undefined ? undefined : s.slideAt - off,
    scene: { ...s.scene, payload },
    at: (what, fallback, after) => {
      const v = s.at(what, -1, after === undefined ? undefined : after + off);
      return v < 0 ? fallback : v - off;
    },
  };
}

/** Stage 1 (25 s): the visitor's company in its own world with NEBULA × ECI (the arrival), then, through a gateway,
 *  Phase 0 and Phase 1 together. Both halves are the existing renderers; the split follows the Phase 0 caption. */
const stage1: Renderer = (s) => {
  const pl = s.scene.payload;
  const b0 = beat(beatsOf(s), 'p0');
  const tSplit = clamp(has(b0) ? b0.t0 - S1_CUT : 4.4, 3, s.D - 6);
  // Round 12: the Welcome clears before the gateway; Phase 0 appears once the gateway has passed
  const A = (ctx: Ctx) => layered(part(s, ctx, pl.arrival || pl, 0, tSplit, 0), opening, 1 - tw(s.t, tSplit - EXIT, EXIT, E.io));
  const B = (ctx: Ctx) => layered(part(s, ctx, pl.level || pl, tSplit, s.D - tSplit, S1_CUT * 0.62), level1, tw(s.t, tSplit + S1_CUT, REVEAL, E.outCubic));
  if (s.t < tSplit) return A(s.ctx);
  if (s.t >= tSplit + S1_CUT) return B(s.ctx);
  const [ba, bb] = s1Buffers(Math.min(W, s.ctx.canvas.width), Math.min(H, s.ctx.canvas.height));
  const ga = ba.getContext('2d')!;
  const gb = bb.getContext('2d')!;
  for (const g of [ga, gb]) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, ba.width, ba.height);
    g.setTransform(ba.width / W, 0, 0, ba.height / H, 0, 0);
  }
  A(ga);
  B(gb);
  gatewayCut(s.ctx, (s.t - tSplit) / S1_CUT, ba, bb, 0, 1, s.plan);
};

/**
 * Round 14: Phase 0 (laptop) and Phase 1 (PC1) are independent scenes, each with its own captions, narration, gateway
 * and length, but they show their own parts of the same first stage, drawn exactly as before: one drawing timeline
 * runs through both (the Phase 1 scene continues where the Phase 0 scene ended), with both scenes' speech on it, so
 * every picture of either part appears exactly when it did. The Phase 1 scene brings its own title in on arrival.
 */
const _comp = new WeakMap<object, { p1: object; shift: number; sp: SceneSpeech }>();
const stageOneSlide: Renderer = (s) => {
  const scenes = s.plan.scenes;
  const part = s.scene.payload?.part as 'phase0' | 'phase1' | undefined;
  const i0 = scenes.findIndex((x) => x.payload?.part === 'phase0');
  const i1 = scenes.findIndex((x) => x.payload?.part === 'phase1');
  if (!part || i0 < 0 || i1 < 0 || !s.durations) return stage1(s); // a plan with one first stage (before Round 14)
  const D0 = Math.max(3, s.durations[i0] || scenes[i0].duration_hint || 20);
  const D1 = Math.max(3, s.durations[i1] || scenes[i1].duration_hint || 15);
  const sp0 = s.speechAll?.[i0];
  const sp1 = s.speechAll?.[i1];
  const lead0 = sp0?.lead ?? 0.3;
  const lead1 = sp1?.lead ?? 0.85;
  // Phase 1's speech on the drawing timeline: its scene starts where the Phase 0 scene ends
  const shift = D0 + lead1 - lead0;
  const p0s = sp0?.phrases || [];
  const p1s = sp1?.phrases || [];
  let c = _comp.get(p0s);
  if (!c || c.p1 !== p1s || c.shift !== shift) {
    const moved = p1s.map((p) => ({ ...p, start: p.start + shift, end: p.end + shift, words: p.words.map((w) => ({ ...w, s: w.s + shift, e: w.e + shift })) }));
    c = { p1: p1s, shift, sp: { lead: lead0, phrases: [...p0s, ...moved] } };
    _comp.set(p0s, c);
  }
  const sp = c.sp;
  const t = part === 'phase1' ? D0 + s.t : s.t;
  const D = D0 + D1;
  return stage1({
    ...s, t, D, p: clamp(t / D), scene: scenes[i0], slide: part,
    slideAt: undefined, // Phase 1 opens on its pictures (as PC1 always showed them), named by its eyebrow and the narrator
    at: (what, fallback, after) => spokenAt(sp, what, fallback, after),
  });
};

// ===================================================================== level 2: scattered information becomes connected knowledge

/** where the structured fields shine in the sky: a constellation around ECI */
const STARS: Pt[] = [
  [600, 366], [800, 316], [1120, 316], [1320, 366], [520, 490], [1400, 490], [720, 556], [1200, 556],
];

/**
 * Round 12: where the traced source document sits in Phase 2. Measured from the graph as drawn: every field's dot
 * and name, every system node and its name, the links between them, ECI and its label, the headline and the step line
 * at the foot. The nearest place where the page and its "Source" line cover none of them, and the trace from it to
 * the field crosses no name. Fixed for the stage (worked out once).
 */
const _trace = new WeakMap<object, Pt>();
function traceSpot(ctx: Ctx, s: SceneCtx, fields: string[], gnodes: { kind: string; name: string }[], hub: Pt, src: string): Pt {
  const hit = _trace.get(s.scene);
  if (hit) return hit;
  const star = STARS[1];
  const NODE_AT: Pt[] = [[200, 330], [1720, 330], [230, 610], [1690, 610]];
  const labels: Box[] = [];
  const boxes: Box[] = [HEAD_BOX, [0, 950, W, 60], [hub[0] - 90, hub[1] - 90, 180, 240], [hub[0] + 340, hub[1] - 170, 260, 40]];
  const segs: [Pt, Pt][] = [];
  fields.forEach((fd, i) => {
    const p = STARS[i];
    const f = fitWrap(ctx, fd, FONT.eci, 650, 23, 280, 1, 16);
    const tw0 = mw(ctx, f.lines[0] || fd, f.f);
    const lb: Box = p[0] >= hub[0] ? [p[0] + 14, p[1] - 16, tw0 + 8, 32] : [p[0] - 22 - tw0, p[1] - 16, tw0 + 8, 32];
    labels.push(lb);
    boxes.push(lb, [p[0] - 16, p[1] - 16, 32, 32]);
    segs.push([hub, p]);
    if (i > 0) segs.push([STARS[i - 1], p]);
  });
  gnodes.forEach((nd, i) => {
    const p = NODE_AT[i];
    const lw = Math.min(270, nd.name.length * 11.4 + 10);
    const lb: Box = [p[0] - lw / 2, p[1] + 48, lw, 22];
    labels.push(lb);
    boxes.push([p[0] - 36, p[1] - 36, 72, 72], lb);
    segs.push([p, STARS[[0, 3, 4, 5][i]]]);
  });
  const lw = Math.min(320, (src.length + 9) * 11);
  const gw = Math.max(84, lw);
  const cands: Pt[] = [[star[0] - 250, star[1] - 30]];
  for (let y = 330; y <= 900; y += 30) for (let x = 240; x <= W - 240; x += 40) cands.push([x, y]);
  let best: Pt = cands[0];
  let bestK = Infinity;
  for (const c of cands) {
    const b = boxAt(c, gw, 110, 11);
    let k = 0;
    for (const x of boxes) k += lap(b, x, 14);
    for (const [p, q] of segs) k += 60 * segIn(p, q, b);
    // the trace from the page to its field must not run through a name
    for (const lb of labels) k += 400 * segIn([c[0] + 40, c[1]], star, lb);
    k += 4 * (gw * 110 - lap(b, SAFE));
    k += 3 * Math.hypot(c[0] - star[0], c[1] - star[1]);
    if (k < bestK) {
      bestK = k;
      best = c;
    }
  }
  _trace.set(s.scene, best);
  return best;
}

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
  const bLink = beat(bs, 'link');
  const bTrace = beat(bs, 'trace');
  const tEci = has(bEci) ? bEci.t0 : D * 0.5;
  const tExtract = wordAt(s, bEci, /index|extract/, 0.4);
  const tLink = has(bLink) ? wordAt(s, bLink, /connected/, 0.3) : wordAt(s, bEci, /link/, 0.5);
  const tTrace = has(bTrace) ? wordAt(s, bTrace, /traceable|trac/, 0.3) : wordAt(s, bEci, /trac/, 0.68);
  const tPerm = has(bTrace) ? wordAt(s, bTrace, /permissions/, 0.8) : wordAt(s, bEci, /permissions/, 0.9);
  const lit = tw(t, tPerm, 1.8, E.io);
  const cam = camera(t, D, { push: 0.04, drift: 20 });
  const anchors = environment(s, k, { cam, world: lit > 0.98 ? 'real' : 'scatter', by: 1010, ws: 0.6, dim: 0.35 - lit * 0.15 });
  if (s.bgOnly) return; // Round 12: the background layer ends here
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
      // small soon after it leaves its place (Round 12: full-size pages crossed the field names on the way in)
      const wd = lerp(150, 26, E.outCubic(go));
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
  // "every machine connected, every process linked": machines and processes join the graph at its edges
  const gnodes = ((pl.nodes || []) as { kind: string; name: string }[]).slice(0, 4);
  const NODE_AT: Pt[] = [[200, 330], [1720, 330], [230, 610], [1690, 610]];
  gnodes.forEach((nd, i) => {
    const at = tLink + (nd.kind === 'process' ? 0.7 : 0) + (i % 2) * 0.25;
    const a = tw(t, at, 0.5, E.outCubic) * (1 - gateP(s));
    if (a <= 0.01) return;
    const p = NODE_AT[i];
    const star = STARS[[0, 3, 4, 5][i]];
    ctx.save();
    ctx.setLineDash([5, 7]);
    ctx.lineDashOffset = -t * 24;
    ctx.strokeStyle = rgba(L.col, 0.55 * a);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(lerp(p[0], star[0], tw(t, at, 0.8, E.io)), lerp(p[1], star[1], tw(t, at, 0.8, E.io)));
    ctx.stroke();
    ctx.restore();
    glass(ctx, p[0] - 34, p[1] - 34, 68, 68, a, nd.kind === 'process' ? AMBER : L.col);
    icon(ctx, industryIcon(nd.name, famOf(s)), p[0], p[1], 26, nd.kind === 'process' ? AMBER : mix(L.col, '#ffffff', 0.3), 2, a);
    mono(ctx, nd.name, p[0], p[1] + 62, INK, 14, a, 'center', 260);
    if (a > 0.98) activate(ctx, p[0] - 34, p[1] - 34, 68, 68, t, at + 0.4, 12);
  });
  if (pl.graph) mono(ctx, pl.graph, hub[0], hub[1] + 132, mix(L.col, '#ffffff', 0.3), 16, tw(t, tLink + 0.6, 0.6), 'center');
  // "tracing every answer to its source": one field traced back down to where it came from
  const tr = tw(t, tTrace, 0.9, E.io) * (1 - tw(t, tPerm + 1.4, 0.6));
  if (tr > 0.01 && fields.length && sources.length) {
    const star = STARS[1];
    const node = traceSpot(ctx, s, fields, gnodes, hub, sources[0]);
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
  const stepAt = has(bLink) ? [tExtract, tLink, tLink + 0.7, tTrace, tPerm] : [tEci, tExtract, tLink, tTrace, tPerm];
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
  const bDepts = beat(bs, 'depts');
  const depts = ((pl.departments || []) as { name: string; topics: string[]; ask?: string; answer?: string }[]).slice(0, 4);
  const rosterA = depts.length && has(bDepts) ? tw(t, bDepts.t0 - 0.1, 0.5, E.outCubic) : 0;
  const tAsk = has(bStart) ? Math.min(wordAt(s, bStart, /start asking/, 0.35), bStart.t0 + 1.6) : 1.6;
  const tSend = has(bHow) ? bHow.t0 : D * 0.3;
  const tShown = wordAt(s, bHow, /every source shown/, 0.8);
  const tOpened = has(bTrust) ? wordAt(s, bTrust, /every source opened|opened/, 0.85) : tShown + 3;
  const tOut = has(bNext) ? bNext.t0 : D - 1.6;
  const cam = camera(t, D, { push: 0.06, drift: -16 });
  const anchors = environment(s, k, { cam, world: 'real', by: 900, bx: -330, ws: 0.88, dim: 0.22 });
  if (s.bgOnly) return; // Round 12: the background layer ends here
  const out = tw(t, tOut - 0.2, 0.7);
  // the person asking, somewhere in the business
  const who0 = pick(anchors, 0, [520, 700]);
  const who: Pt = [clamp(who0[0], M + 80, 760), clamp(who0[1], 520, 820)];
  // the person appears once the stage title has stepped aside (their label never sits on the big title)
  const ra = tw(t, Math.max(has(bStart) ? bStart.t0 + 0.3 : 0.6, titleOut(s)), 0.5) * (1 - out * 0.6);
  // Round 12: the document ECI reads (left of the workspace, 540 × 600) is placed clear of this person's label,
  // measured as `beacon` draws it; when no place is clear, the label steps back while the page is read
  const whoText = pl.role || 'A colleague';
  const wl = fitWrap(ctx, whoText, FONT.eci, 650, 21, 320, 1, 16);
  const ww = mw(ctx, wl.lines[0] || whoText, wl.f) + 34;
  const whoBox: Box = [clamp(who[0] - ww / 2, 40, W - 40 - ww), who[1] - 106, ww, 128];
  const readX = [200, 120, 476, 290, 380].find((x) => lap([x, 300, 540, 630], whoBox, 16) === 0);
  const docX0 = readX ?? 200;
  const rd0 = tSend + 0.35;
  const reading = readX === undefined ? tw(t, rd0 - 0.3, 0.4) * (1 - tw(t, Math.max(rd0 + 2.4, tShown - 0.1) + 0.4, 0.5)) : 0;
  beacon(ctx, who, whoText, L.col, ra * (1 - rosterA) * (1 - reading), t, 0, { above: 60 });
  // the ECI assistant, as the product looks: the question is typed while "start asking" is said, sent on the next
  // sentence, answered with its sources as "every source shown" is said
  const px = 1040;
  const py = 150;
  const pw = W - M - px;
  const ph = 620;
  // the workspace opens as the stage title steps aside (never underneath it)
  const pa = tw(t, Math.max(has(bStart) ? bStart.t0 + 0.6 : 1, arrivalT(s) + CHAPTER.hold + 0.25), 0.5, E.outCubic) * (1 - out);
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
    mark(ctx, 'window', px, py, pw, ph);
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
      // the workspace is complete before anything is typed: the assistants by team, a greeting, the empty composer
      const teams = ((pl.departments || []) as { name: string }[]).slice(0, 4).map((d) => d.name);
      // the team chips always fit the workspace: a slightly smaller size first, then a second row (Round 12: long team
      // names ran past the window and off the screen)
      const labels = teams.map((nm) => `${nm} assistant`);
      const chipW = (sz: number, sv: string) => mw(ctx, sv, font(FONT.ui, sz, 550)) + sz * 1.7;
      let csz = 15;
      while (csz > 12 && labels.reduce((acc, sv) => acc + chipW(csz, sv) + 8, -8) > cw) csz--;
      let tx2 = cx;
      let row = 0;
      labels.forEach((sv, i) => {
        if (tx2 > cx && tx2 + chipW(csz, sv) > cx + cw) {
          row++;
          tx2 = cx;
        }
        const r = chip(ctx, sv, tx2, y - 6 + row * (csz * 2 + 8), { fill: i === 0 ? ECI.primary : '#ffffff', stroke: i === 0 ? ECI.primary : ECI.line, text: i === 0 ? '#ffffff' : ECI.text, size: csz });
        tx2 += r.w + 8;
      });
      assistantText(ctx, 'Ask about approved company knowledge. Every answer shows its sources.', cx, y + 64 + row * (csz * 2 + 8), cw, t, -99, 21, 999);
      const typing = t >= tType;
      composer(ctx, cx, py + ph - 100, cw, typing
        ? { text: typed(q, t, tType, Math.max(28, q.length / Math.max(0.8, tSend - tType - 0.2))), caret: true, t }
        : { placeholder: 'Ask a question about company knowledge…', t });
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
    // Neb, the assistant itself, lives inside the workspace (Round 12: it used to float beside the window). While the
    // workspace is empty it stands in the conversation area and waves as the assistant opens; when the question is
    // sent it shrinks into the assistant's reply line and the answer takes its place. Clipped to the window.
    {
      const tOpen = has(bStart) ? bStart.t0 + 0.6 : 1;
      const go = tw(t, tSend - 0.15, 0.75, E.io);
      const na = 1 - tw(go, 0.55, 0.45);
      if (na > 0.01) {
        const home: Pt = [px + pw / 2, py + ph - 158];
        const avatar: Pt = [cx + 16, py + 250];
        ctx.save();
        rr(ctx, px, py, pw, ph, 22);
        ctx.clip();
        guide(s, lerp(home[0], avatar[0], go), lerp(home[1], avatar[1], go), lerp(168, 40, go), [[tOpen, 'wave']], na * (1 - rosterA));
        ctx.restore();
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
        const x0 = docX0;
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
    const ta = tw(t, tOpened - 0.4, 1.0, E.io) * pa * (1 - rosterA);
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
  if (rosterA > 0.01) {
    const bAsks = beat(bs, 'asks');
    const rx = M;
    const ry = 300;
    const rw = 860;
    const gap = 18;
    const cw = (rw - 48 - gap) / 2;
    const cellH = 214;
    const rh = 70 + 2 * cellH + gap + 92;
    ctx.save();
    ctx.translate(0, (1 - rosterA) * 18);
    glass(ctx, rx, ry, rw, rh, rosterA, L.col);
    ctx.globalAlpha *= rosterA;
    mono(ctx, pl.departments_label || 'Internal assistants', rx + 24, ry + 42, L.col, 14);
    ctx.restore();
    depts.forEach((d, i) => {
      const at = wordAt(s, bDepts, new RegExp(d.name.toLowerCase().split(' ')[0]), 0.1 + i * 0.16);
      const a = tw(t, at - 0.05, 0.4, E.outCubic) * rosterA;
      if (a <= 0.01) return;
      const x = rx + 24 + (i % 2) * (cw + gap);
      const y = ry + 64 + Math.floor(i / 2) * (cellH + gap) + (1 - rosterA) * 18;
      ctx.save();
      ctx.globalAlpha *= a;
      rr(ctx, x, y, cw, cellH, 12);
      ctx.fillStyle = rgba(L.col, 0.07);
      ctx.fill();
      ctx.strokeStyle = rgba(L.col, 0.35);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      icon(ctx, industryIcon(d.name, famOf(s)), x + 30, y + 34, 20, L.col, 1.8);
      // the team's name fits its own card (long names such as "Appointments & front desk" shrink, never overlap)
      const tt = fitWrap(ctx, `${d.name} assistant`, FONT.eci, 700, 24, cw - 76, 1, 15);
      txt(ctx, tt.lines[0] || '', x + 56, y + 42, tt.f, INK);
      const tf = fitWrap(ctx, d.topics.join('  ·  '), FONT.eci, 500, 17, cw - 40, 2, 14, 1.3);
      tf.lines.forEach((ln, j) => txt(ctx, ln, x + 20, y + 74 + j * tf.lh, tf.f, DIM));
      ctx.restore();
      activate(ctx, x, y, cw, cellH, t, at + 0.2, 12, a);
      // the team asks; the assistant answers from approved sources (one team after another)
      if (d.ask && has(bAsks)) {
        const span = Math.max(2, bAsks.t1 - bAsks.t0 - 0.6);
        const tq = bAsks.t0 + (i * span) / depts.length;
        const qa = tw(t, tq, 0.35) * a;
        if (qa > 0.01) {
          const qy = y + 140;
          const qf = fitWrap(ctx, d.ask, FONT.eci, 600, 17, cw - 64, 1, 13);
          const qw = Math.min(cw - 40, mw(ctx, qf.lines[0] || d.ask, qf.f) + 28);
          ctx.save();
          ctx.globalAlpha *= qa;
          rr(ctx, x + cw - 20 - qw, qy - 20, qw, 34, 12);
          ctx.fillStyle = rgba(L.col, 0.2);
          ctx.fill();
          txt(ctx, typed(qf.lines[0] || d.ask, t, tq, 34), x + cw - 6 - qw, qy + 2, qf.f, INK);
          ctx.restore();
          const aa = tw(t, tq + Math.min(1.4, span / depts.length - 0.2), 0.4) * a;
          if (aa > 0.01) {
            icon(ctx, 'check', x + 30, qy + 50, 15, '#2ea06e', 2.4, aa);
            const af = fitWrap(ctx, d.answer || '', FONT.eci, 600, 17, cw - 70, 1, 13);
            txt(ctx, af.lines[0] || '', x + 50, qy + 56, af.f, '#bfeeda', 'left', aa);
          }
        }
      }
    });
    // "an assistant answers; an agent acts": the two, side by side (the next stage is the agent's)
    const wa = has(bNext) ? tw(t, bNext.t0 + 0.2, 0.5) * rosterA : 0;
    if (wa > 0.01) {
      const yy = ry + rh - 46;
      const r1 = chip(ctx, 'Assistant  →  answers  ·  a person decides', rx + 24, yy, { fill: rgba(L.col, 0.14), stroke: rgba(L.col, 0.6), text: INK, size: 18, alpha: wa, dot: L.col });
      chip(ctx, 'Agent  →  acts  ·  Stage 4', rx + 24 + r1.w + 16, yy, { fill: rgba(AMBER, 0.12), stroke: rgba(AMBER, 0.6), text: AMBER, size: 18, alpha: tw(t, bNext.t0 + 0.9, 0.5) * rosterA, dot: AMBER });
    }
  }
  chapter(s, k, 'Stop searching.', 'Start asking.', tAsk);
  gateway(s, k, gateP(s));
};

// ===================================================================== level 4: from answers to governed action

const ROUTE = bez([60, 990], [620, 700], [1240, 1080], [1860, 780], 90);
const STOP_U = [0.12, 0.33, 0.68, 0.9];
const GATE_U = 0.5;
/** width of the work document while it rides with the agent (Round 12: 120 left no room beside the station cards) */
const RIDE_W = 104;

/** where a station's card is drawn (one rule for the card and for anything that must stay clear of it) */
function stationBox(ctx: Ctx, p: Pt, text: string, system: string, up: number) {
  const ft = fitWrap(ctx, text, FONT.eci, 600, 21, 300, 4, 16, 1.26);
  const w = 370;
  const h = 36 + ft.lines.length * ft.lh + (system ? 26 : 0);
  const box: Box = [clamp(p[0] - w / 2, 40, W - 40 - w), p[1] - up - h, w, h];
  return { ft, box };
}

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
  const { ft, box } = stationBox(ctx, p, text, system, up);
  const [bx, by, w, h] = box;
  glass(ctx, bx, by, w, h, a, done ? col : undefined);
  ctx.save();
  ctx.globalAlpha *= a;
  const sysIc = industryIcon(system || text);
  if (done) icon(ctx, 'check', bx + 26, by + 32, 18, col, 2.2);
  else if (sysIc !== 'spark') icon(ctx, sysIc, bx + 26, by + 32, 18, 'rgba(238,241,247,0.75)', 1.8);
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
  // industrial templates show the agent's plant in 3D; the drawn world steps back
  const plant = !!(pl.agents && pl.agents.length) && /maintenance/i.test(pl.gate || '');
  environment(s, k, { cam, world: plant ? 'none' : 'real', by: 720, ws: 0.62, dim: 0.42 });
  if (s.bgOnly) return; // Round 12: the background layer ends here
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
  // Round 12: the work document rides beside the agent where nothing is written. Its place is measured against the
  // station cards (the same boxes `station` draws), the approval checkpoint and its stamp, the plant's readings and
  // the agents column, and it glides between clear places as the agent moves (it never covers a card's text).
  const rideSpot = (pp: Pt): Pt => {
    const stepsR: string[] = (pl.steps || []).slice(0, 4);
    const clear: Box[] = stepsR.map((st, i) => stationBox(ctx, along(ROUTE, STOP_U[i]), st, (pl.systems || [])[i] || '', i % 2 ? 150 : 250).box);
    const gp = along(ROUTE, GATE_U);
    clear.push(HEAD_BOX, [gp[0] - 90, gp[1] - 135, 270, 165], [gp[0] - 220, gp[1] + 42, 440, 32], [gp[0] - 135, gp[1] - 268, 270, 76]);
    if (plant) clear.push([96, 286, 340, 236], [440, 326, 520, 268]);
    // the Stage 3 answer card while it is on screen (it gives way at the approval checkpoint)
    if (t < tGate + 0.4) clear.push([808, 306, 544, 200]);
    // the right column (the example note, the agents that perform work, the activity log) once any of it is shown
    const colAt = Math.min(has(bEx) ? bEx.t0 : 99, has(bLog) ? bLog.t0 : 99);
    if (t >= colAt - 0.6) clear.push([COL_X - 12, 116, COL_W + 24, 470]);
    const base: Pt = [clamp(pp[0] + 4, 140, W - 140), pp[1] - 118];
    const cands: Pt[] = [base];
    for (let dy = -300; dy <= 200; dy += 25) for (let dx = -320; dx <= 320; dx += 40) if (dx || dy) cands.push([base[0] + dx, base[1] + dy]);
    // the route itself stays visible too
    const segs: [Pt, Pt][] = [];
    for (let i = 0; i + 6 < ROUTE.length; i += 6) segs.push([ROUTE[i], ROUTE[i + 6]]);
    // the document (RIDE_W × 1.3 RIDE_W) with its status line under it
    return clearSpot(cands, 220, RIDE_W * 0.65 + 92, clear, { soft: 700, dy: 12, far: 5, pad: 10, segs });
  };
  // anything that moves across the stage passes behind the station cards and the answer card, never over their text
  const behindCards = (draw: () => void) => {
    const stepsB: string[] = (pl.steps || []).slice(0, 4);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    stepsB.forEach((st, i) => {
      const b = stationBox(ctx, along(ROUTE, STOP_U[i]), st, (pl.systems || [])[i] || '', i % 2 ? 150 : 250).box;
      if (t >= (reachedAt[i] >= 0 ? Math.max(t0 - 0.4 + i * 0.2, reachedAt[i] - 1.3) : tEnd)) ctx.rect(b[0], b[1], b[2], b[3]);
    });
    if (t < tGate + 0.4) ctx.rect(820, 318, 520, 176);
    ctx.clip('evenodd');
    draw();
    ctx.restore();
  };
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
    const ans: string = pl.handover || (pl.steps || [])[0] || 'The approved procedure, with its source cited';
    const tAns = has(bMove) ? bMove.t0 : 0.8;
    const tMoveW0 = wordAt(s, bMove, /move/, 0.25);
    // the handover card follows the title introduction at once; it carries the Level 3 answer before agents are explained
    const tCard = titleSettled(s, 4);
    // "work begins" on the word, but never before the answer has been readable for a moment
    const tMoveW = Math.max(tMoveW0, tCard + 0.65);
    // with the agents' example in the right column, the handover card gives way as the example begins
    const exOff = pl.agents && has(bEx) ? 1 - tw(t, bEx.t0 - 0.4, 0.4) : 1;
    const aA = tw(t, tCard, 0.4, E.outCubic) * (1 - tw(t, tGate - 0.3, 0.6)) * exOff;
    const ax = 820;
    const ay = 318; // below the stage subtitle (y ~262), which runs past x = 820 on long lines
    const aw = 520;
    const ah = 176;
    if (aA > 0.01) {
      ctx.save();
      ctx.translate(0, (1 - tw(t, tCard, 0.4, E.outCubic)) * 16);
      glass(ctx, ax, ay, aw, ah, aA, LEVELS[3].col);
      ctx.globalAlpha *= aA;
      mono(ctx, 'From Stage 3  ·  the answer', ax + 24, ay + 34, LEVELS[3].col, 13);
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
      const p0: Pt = [ax + aw - 70, ay + ah + 84]; // below the card, clear of its chip (Round 12)
      const p1 = rideSpot(along(ROUTE, uAt(t0)));
      const k3 = E.io(clamp((t - tMoveW) / Math.max(0.6, t0 - tMoveW)));
      const da = tw(t, Math.max(tAns + 0.8, tCard + 0.3), 0.35, E.outCubic);
      if (da > 0.01) behindCards(() => bizDoc(ctx, doc, lerp(p0[0], p1[0], k3), lerp(p0[1], p1[1], k3), lerp(100, RIDE_W, k3), da, Math.sin(t * 1.3) * 0.015, { seed: 41 }));
    }
  }
  // the maintenance agent's world, in 3D (industrial templates): the pump set it watches, its sensor readings (vibration,
  // temperature) climbing into the red as the anomaly is detected; after approval the scheduled technician walks to the
  // set and the ordered spare parts arrive; the readings settle. Every event is timed to the agent's steps on the route.
  if (plant) {
    const tDetect = reachedAt[0] >= 0 ? reachedAt[0] : tTasks + 1;
    const tTech = reachedAt[2] >= 0 ? reachedAt[2] : tEnd - 2;
    const tParts = reachedAt[3] >= 0 ? reachedAt[3] : tEnd - 0.5;
    const tFixed = Math.max(tTech + 3.2, tParts + 1.6);
    // the plant and its readings come in as the stage title steps aside (never under the big title)
    const pa = tw(t, titleOut(s), 0.8);
    const rise = tw(t, tDetect - 2.4, 2.4, E.io);
    const alarm = tw(t, tDetect - 0.3, 0.4) * (1 - tw(t, tFixed, 1.2));
    const k3 = K3(ctx, { yaw: 0.32, pitch: 0.36, dist: 84, f: 1250, ty: 3, cx: 640, cy: 470 });
    ctx.save();
    ctx.globalAlpha *= pa;
    k3.grid(24, 4, rgba(L.col, 0.08), 1, 0, 1);
    if (s.plan.direction.world === 'mining') {
      const sh = alarm * 0.25 * Math.sin(t * 47);
      mHaulTruck(k3, { x: -4, z: sh }, { load: 1 });
      if (alarm > 0.05) k3.light([-1, 4, 2.4], 3 + 2 * Math.sin(t * 9) ** 2, '#ff5a4e', 0.75 * alarm);
      mExcavator(k3, { x: 14, z: -9, s: 0.9 }, { swing: Math.sin(t * 0.6) * 0.6, dig: (Math.sin(t * 1.2) + 1) / 2 });
    } else {
      mPump(k3, { x: -4, z: 0 }, { alarm, shake: alarm * 1.2, time: t });
      mMachine(k3, { x: 14, z: -9, s: 0.9 }, { on: 1, time: t });
    }
    // the technician: walks in once scheduled, then works at the pump
    const walk = tw(t, tTech + 0.4, 2.6, E.io);
    if (walk > 0) mPerson(k3, { x: lerp(-26, -10, walk), z: 6, s: 1.35, ry: walk < 1 ? Math.PI / 2 : 0.4, a: tw(t, tTech + 0.2, 0.4) }, { walk: walk < 1 ? t * 7 : 0, col: '#3f7fbf' });
    // the spare parts: a carton rides in on a short conveyor
    const ride = tw(t, tParts + 0.2, 2.2, E.io);
    mConveyor(k3, { x: 4, z: 10 }, { len: 22, wid: 3.6, h: 2.2, off: ride * 9 });
    if (ride > 0) mCarton(k3, lerp(15, 0, ride), 2.2, 10, 0.9);
    // sensors on the motor
    k3.light([-6, 6.4, 0], 2.2, alarm > 0.3 ? '#ff5a4e' : L.col, 0.6 + 0.3 * Math.sin(t * 6));
    k3.flush();
    // the readings: two gauges beside the set (no figures: the needle and the zone tell the story)
    const read = (base: number, i: number) => clamp(base + 0.04 * Math.sin(t * (3.1 + i) + i) + rise * 0.55 * (1 - tw(t, tFixed, 1.2)));
    [['Vibration', read(0.24, 0)], ['Temperature', read(0.3, 1)]].forEach(([name, v], i) => {
      const gx = 168 + i * 136;
      const gy = 448;
      const r = 42;
      ctx.save();
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(238,241,247,0.14)';
      ctx.beginPath();
      ctx.arc(gx, gy, r, Math.PI * 0.8, Math.PI * 2.2);
      ctx.stroke();
      ctx.strokeStyle = rgba('#ff5a4e', 0.75);
      ctx.beginPath();
      ctx.arc(gx, gy, r, Math.PI * 1.85, Math.PI * 2.2);
      ctx.stroke();
      const a = Math.PI * 0.8 + (v as number) * Math.PI * 1.4;
      const hot = (v as number) > 0.75;
      ctx.strokeStyle = hot ? '#ff7a6e' : INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + Math.cos(a) * (r - 10), gy + Math.sin(a) * (r - 10));
      ctx.stroke();
      if (hot) glow(ctx, gx, gy, 70, '#ff5a4e', 0.35 * (0.6 + 0.4 * Math.sin(t * 8)));
      ctx.restore();
      mono(ctx, name as string, gx, gy + 40, hot ? '#ff9a8e' : DIM, 13, 1, 'center');
    });
    const state = t < tDetect - 0.3 ? ['Normal  ·  watching sensor data', DIM]
      : t < tAppr ? ['Anomaly detected  ·  work order raised', '#ff9a8e']
        : t < tTech + 0.4 ? ['Approved  ·  scheduling a technician', L.col]
          : t < tFixed ? ['Technician on site  ·  spare parts ordered', AMBER]
            : ['Back to normal', L.col];
    mono(ctx, 'Maintenance agent  ·  sensor data', 120, 312, L.col, 14);
    const sf = fitWrap(ctx, state[0], FONT.eci, 700, 24, 300, 2, 17, 1.2);
    sf.lines.forEach((ln, j) => txt(ctx, ln, 120, 350 + j * sf.lh, sf.f, state[1], 'left'));
    ctx.restore();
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
    const dp = rideSpot(p);
    // a thin tether keeps the document visibly with its agent wherever it rides
    ctx.save();
    ctx.globalAlpha *= 0.5 * tw(t, t0, 0.5);
    ctx.strokeStyle = rgba(L.col, 0.7);
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 6]);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1] - 12);
    ctx.lineTo(dp[0], dp[1] + (dp[1] < p[1] ? RIDE_W * 0.65 : -RIDE_W * 0.65));
    ctx.stroke();
    ctx.restore();
    behindCards(() => bizDoc(ctx, doc, dp[0], dp[1], RIDE_W, 1, Math.sin(t * 1.3) * 0.015, { seed: 41, stamp, stampCol: t < tAppr ? AMBER : '#2ea06e', glowCol: t >= tAppr && t < tAppr + 1.2 ? '#2ea06e' : undefined }));
    mono(ctx, st, dp[0], dp[1] + RIDE_W * 0.65 + 16, scol, 12, tw(t, t0, 0.5), 'center', 260);
  }
  // the agents that perform work (reference examples): the demonstrated one first, the others as they are named
  const agents = ((pl.agents || []) as { name: string; watch: string[]; actions: string[] }[]).slice(0, 4);
  if (agents.length) {
    note(s, bEx.text, COL_X, 128, COL_W, has(bEx) ? tw(t, bEx.t0 - 0.1, 0.5) * (1 - tw(t, bEx.t1 - 0.1, 0.4)) : 0, L.col, exHead(s));
    const ra = has(bLog) ? tw(t, bLog.t0 - 0.1, 0.5, E.outCubic) : 0;
    if (ra > 0.01) {
      const rowH = 82;
      const h = 66 + agents.length * rowH;
      ctx.save();
      ctx.translate(0, (1 - ra) * 16);
      glass(ctx, COL_X, 128, COL_W, h, ra, L.col);
      ctx.globalAlpha *= ra;
      mono(ctx, pl.agents_label || 'Agents that perform work', COL_X + 28, 128 + 42, L.col, 14);
      agents.forEach((ag, i) => {
        const at = i === 0 ? bLog.t0 : wordAt(s, bLog, new RegExp(ag.name.toLowerCase().split(' ')[0]), 0.1 + i * 0.2);
        const a = tw(t, at - 0.05, 0.4);
        const y = 128 + 70 + i * rowH;
        ctx.save();
        ctx.globalAlpha *= a;
        circ(ctx, COL_X + 36, y + 20, 7);
        ctx.fillStyle = i === 0 ? AMBER : L.col;
        ctx.fill();
        txt(ctx, ag.name, COL_X + 58, y + 28, SANS(700, 22), INK);
        if (i === 0) mono(ctx, 'on the route', COL_X + COL_W - 24, y + 26, DIM, 11, 1, 'right', 240);
        // its steps, carried out one after another (the maintenance agent's are on the route)
        let sx = COL_X + 58;
        const sf = SANS(600, 16);
        ag.actions.slice(0, 3).forEach((act, j) => {
          const done = i === 0 ? true : t >= at + 0.6 + j * 0.55;
          const sw = mw(ctx, act, sf);
          if (sx + sw > COL_X + COL_W - 24) return;
          txt(ctx, act, sx, y + 58, sf, done ? INK : 'rgba(238,241,247,0.35)');
          if (done && i > 0 && t < at + 0.6 + j * 0.55 + 0.7) glow(ctx, sx + sw / 2, y + 52, 40, AMBER, 0.6);
          sx += sw + 10;
          if (j < Math.min(3, ag.actions.length) - 1) {
            txt(ctx, '→', sx, y + 58, sf, DIM);
            sx += mw(ctx, '→', sf) + 10;
          }
        });
        // the critical action waits for a person, then is approved
        if (i > 0 && (ag as any).approve) {
          const ta = at + 0.6 + Math.min(3, ag.actions.length) * 0.55;
          const ok = t >= ta + 0.9;
          chip(ctx, ok ? `Approved  ·  ${(ag as any).approve}` : `Waiting  ·  ${(ag as any).approve}`, COL_X + COL_W - 24, y + 20, { align: 'right', fill: ok ? 'rgba(46,160,110,0.14)' : rgba(AMBER, 0.12), stroke: ok ? 'rgba(46,160,110,0.6)' : rgba(AMBER, 0.6), text: ok ? '#bfeeda' : AMBER, size: 13, dot: ok ? '#2ea06e' : AMBER, alpha: tw(t, ta, 0.3) });
        }
        ctx.restore();
      });
      ctx.restore();
    }
  }
  // "every step is recorded": the activity log fills in, in the right column
  let ny = 128;
  if (has(bLog) && !agents.length) {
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
  if (!agents.length) note(s, bEx.text.replace(/E C I/g, 'ECI'), COL_X, ny, COL_W, has(bEx) ? tw(t, bEx.t0 - 0.1, 0.5) * (1 - tw(t, bEx.t1 - 0.1, 0.4)) : 0, L.col, exHead(s));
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
  const bTalk = beat(bs, 'talk');
  const bTrade = beat(bs, 'trade');
  const tView = has(bView) ? bView.t0 : 0.4;
  const tKeep = has(bKeep) ? bKeep.t0 : D * 0.65;
  const tReplace = wordAt(s, bKeep, /does not replace/, 0.75);
  const cam = camera(t, D, { s: 1.04, push: -0.05, drift: 10 });
  environment(s, k, { cam, world: 'real', by: 740, ws: 0.56, dim: 0.3, sun: lerp(lv(s.plan, 5).sun, lv(s.plan, 5).sun + 0.12, has(bNext) ? tw(t, bNext.t0, 2) : 0) });
  if (s.bgOnly) return; // Round 12: the background layer ends here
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
  const rows5 = ((pl.agents || []) as { name: string; line: string }[]).length
    ? (pl.agents as { name: string; line: string }[]).slice(0, 6)
    : lanes.map((x) => ({ name: x, line: '' }));
  const pitch = rows5.length > 4 ? 52 : 62;
  if (winA > 0.01) {
    const wx = M;
    const wy = 300;
    const ww = 820;
    const wh = Math.max(420, 116 + 46 + rows5.length * pitch + 8);
    const main = appWindow(ctx, { x: wx, y: wy, w: ww, h: wh, company: s.plan.company.name || '', pal: s.pal, alpha: winA, section: 'WORK', nav: 'My Tasks', compact: true });
    ctx.save();
    ctx.globalAlpha *= winA;
    const keepOn = tw(t, tKeep - 0.1, 0.5);
    // operations view
    const va = 1 - keepOn;
    if (va > 0.01) {
      ctx.save();
      ctx.globalAlpha *= va;
      txt(ctx, pl.centre || 'Operations  ·  one flow', main.x, main.y + 6, SANS(700, 20), ECI.text);
      const tOwn = wordAt(s, bVis, /owners/, 0.15);
      const tApp = wordAt(s, bVis, /approvals/, 0.3);
      const tHo = wordAt(s, bVis, /hand ?offs?/, 0.45);
      const tExc = /exception/i.test(bVis.text) ? wordAt(s, bVis, /exceptions/, 0.6) : -1;
      rows5.forEach((row, i) => {
        const ln = row.name;
        const rh5 = pitch - 10;
        const ra = tw(t, tWin + 0.3 + i * 0.2, 0.4);
        const yy = main.y + 46 + i * pitch;
        ctx.save();
        ctx.globalAlpha *= ra;
        rr(ctx, main.x, yy, main.w, rh5, 10);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = ECI.line;
        ctx.lineWidth = 1;
        ctx.stroke();
        const ft = fitWrap(ctx, ln, FONT.eci, 650, 17, main.w * 0.45, 1, 12);
        txt(ctx, ft.lines[0] || ln, main.x + 16, yy + (row.line ? 19 : 32), ft.f, ECI.text);
        if (row.line) txt(ctx, row.line, main.x + 16, yy + 36, font(FONT.eciMono, 11, 500), ECI.muted);
        if (has(bVis) && t >= tOwn) {
          const oa = tw(t, tOwn + i * 0.12, 0.35);
          ctx.save();
          ctx.globalAlpha *= oa;
          circ(ctx, main.x + main.w * 0.52, yy + rh5 / 2, 12);
          ctx.fillStyle = ECI.subtle;
          ctx.fill();
          icon(ctx, 'user', main.x + main.w * 0.52, yy + rh5 / 2, 14, ECI.primary, 1.8);
          txt(ctx, 'Owner', main.x + main.w * 0.52 + 20, yy + rh5 / 2 + 5, font(FONT.eciMono, 12, 500), ECI.muted);
          ctx.restore();
        }
        // an exception is escalated to a person ("agents escalate to humans")
        const tEsc = wordAt(s, bVis, /escalate/, 0.85);
        const st = i === 1 && tApp >= 0 && t >= tApp ? (t >= tHo && tHo >= 0 ? 'Hand-off  →' : 'Awaiting approval') : i === 2 && t >= tHo && tHo >= 0 ? 'Received' : i === 3 && tExc >= 0 && t >= tExc ? (tEsc >= 0 && t >= tEsc ? 'Escalated to a person' : 'Exception') : 'On track';
        const sc = st === 'On track' || st === 'Received' ? ECI.ok : st === 'Exception' || st === 'Escalated to a person' ? ECI.accent : '#b06a12';
        chip(ctx, st, main.x + main.w - 14, yy + rh5 / 2, { fill: rgba(sc, 0.1), stroke: rgba(sc, 0.4), text: sc, size: 13, align: 'right', dot: sc });
        ctx.restore();
        if (st !== 'On track') activate(ctx, main.x, yy, main.w, rh5, t, st === 'Awaiting approval' ? tApp : st === 'Exception' ? tExc : st === 'Escalated to a person' ? tEsc : tHo, 10, ra * va);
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
    // Round 12: the moving piece of work and its label keep clear of the tags on the lanes, the owners, the team names
    // along the foot and the agents' network (measured as they are drawn)
    const handClear: Box[] = [[0, 930, W, 90]];
    tags.forEach((tg, i) => {
      const p = along(paths[i % paths.length], 0.42 + (i % 2) * 0.14);
      handClear.push([p[0] + 24, p[1] - 49, mw(ctx, tg, font(FONT.ui, 19, 550)) + 19 * 1.7 + 17, 38]);
    });
    paths.forEach((path) => {
      const p = along(path, uAbove(path, 905));
      handClear.push([p[0] - 26, p[1] - 26, 52, 52]);
    });
    if ((pl.network || []).length >= 3) handClear.push([1440 - 290 - 110, 520 - 180 - 50, 2 * 290 + 220, 2 * 180 + 200]);
    // the operations window: the work passes behind it (and behind the tags and owners), its label never runs over it
    const winBox: Box | null = winA > 0.01 ? [M, 300, 820, Math.max(420, 116 + 46 + rows5.length * pitch + 8)] : null;
    if (winBox) handClear.push([winBox[0] - 10, winBox[1] - 10, winBox[2] + 20, winBox[3] + 20]);
    const behind = handClear.slice(1, 1 + tags.length + paths.length).concat(winBox ? [winBox] : []);
    for (let h = 0; h + 1 < Math.min(3, paths.length); h++) {
      const p = clamp((t - tHand - h * 1.5) / 1.4);
      const end = 1 - tw(t, tKeep + 0.4, 0.5);
      if (p <= 0 || end <= 0.01) continue;
      const q = p < 0.5 ? along(paths[h], lerp(uAbove(paths[h], 905), 1, E.io(p * 2))) : along(paths[h + 1], lerp(1, uAbove(paths[h + 1], 905), E.io((p - 0.5) * 2)));
      glow(ctx, q[0], q[1], 48, AMBER, 0.9 * end);
      ctx.save();
      ctx.globalAlpha *= end;
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      for (const b of behind) ctx.rect(b[0], b[1], b[2], b[3]);
      ctx.clip('evenodd');
      bizDoc(ctx, docsOf(s)[h + 1] || docsOf(s)[0] || 'Document', q[0], q[1] - 30, 54, end, 0.08, { seed: 60 + h });
      ctx.restore();
      const hd = docsOf(s)[h + 1] || docsOf(s)[0] || '';
      if (hd) {
        const lbl = `${hd}  ·  to ${lanes[h + 1] || 'the next team'}`;
        const lw = Math.min(420, lbl.length * 10.6);
        // beside the work: right of it, left of it, above it, below it, whichever is clear (it glides between them)
        const R = q[0] + 26 + lw / 2;
        const Lx = q[0] - 26 - lw / 2;
        const c = clearSpot([[R, q[1] - 26], [Lx, q[1] - 26], [q[0], q[1] - 82], [q[0], q[1] + 30], [R, q[1] - 70], [Lx, q[1] - 70], [R, q[1] + 22], [Lx, q[1] + 22], [q[0], q[1] - 120]], lw, 22, handClear.concat([[q[0] - 30, q[1] - 66, 60, 74]]), { soft: 120, far: 1.5, pad: 8 });
        mono(ctx, lbl, c[0], c[1] + 5, INK, 13, end * (1 - tw(p, 0.9, 0.1)), 'center', 420);
      }
      if (p >= 1) {
        const d = along(paths[h + 1], uAbove(paths[h + 1], 905));
        glow(ctx, d[0], d[1], 70, AMBER, 0.8 * Math.exp(-(t - tHand - h * 1.5 - 1.4) * 2.2) * end);
      }
    }
  }
  // a trade-off where two lanes meet, decided by a person, as "who owns the next action" / "what comes next" is said
  // the multi-agent centre itself: a network of agents around one operations centre
  const net: string[] = (pl.network || []).slice(0, 6);
  if (net.length >= 3) {
    const c0: Pt = [1440, 520];
    const rx5 = 290;
    const ry5 = 180;
    // the network comes in once the stage title has stepped aside (never under the big title)
    const na = tw(t, Math.max(tView + 0.6, titleOut(s)), 0.6) * (1 - gateP(s));
    const pos = net.map((_, i): Pt => {
      const th = -Math.PI / 2 + (i * 2 * Math.PI) / net.length;
      return [c0[0] + Math.cos(th) * rx5, c0[1] + Math.sin(th) * ry5];
    });
    const tTalk = has(bTalk) ? bTalk.t0 : tView + 3;
    const tEsc = wordAt(s, bVis, /escalated|escalate/, 0.8);
    const tTr = has(bTrade) ? bTrade.t0 + 0.3 : tKeep - 3;
    const trI = net.indexOf((pl.tradeoff || [])[0]);
    const trJ = net.indexOf((pl.tradeoff || [])[1]);
    const escI = net.indexOf(pl.escalate);
    if (na > 0.01) {
      ctx.save();
      ctx.globalAlpha *= na;
      // links: every agent to the centre and to its neighbours
      pos.forEach((p, i) => {
        const q = pos[(i + 1) % pos.length];
        ctx.strokeStyle = rgba(L.col, 0.22);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(c0[0], c0[1]);
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(q[0], q[1]);
        ctx.stroke();
      });
      // information exchanged: messages travel between agents through the centre once they "share what they see"
      if (t > tTalk) {
        const ta = tw(t, tTalk, 0.6);
        for (let m = 0; m < 6; m++) {
          const ph = (t * 0.34 + m / 6) % 1;
          const a0 = pos[m % pos.length];
          const b0 = pos[(m * 2 + 3) % pos.length];
          const pt: Pt = ph < 0.5 ? [lerp(a0[0], c0[0], ph * 2), lerp(a0[1], c0[1], ph * 2)] : [lerp(c0[0], b0[0], (ph - 0.5) * 2), lerp(c0[1], b0[1], (ph - 0.5) * 2)];
          glow(ctx, pt[0], pt[1], 18, mix(L.col, '#ffffff', 0.4), 0.9 * ta * Math.sin(Math.PI * ph));
        }
      }
      // the operations centre
      glass(ctx, c0[0] - 92, c0[1] - 36, 184, 72, 1, L.col);
      txt(ctx, 'Operations', c0[0], c0[1] - 2, SANS(700, 20), INK, 'center');
      mono(ctx, 'centre', c0[0], c0[1] + 22, L.col, 12, 1, 'center');
      // the trade-off two agents negotiate, decided by a person
      if (trI >= 0 && trJ >= 0 && t > tTr - 0.2) {
        const ta = tw(t, tTr - 0.2, 0.5);
        const [p, q] = [pos[trI], pos[trJ]];
        const mid: Pt = [c0[0] - 117, c0[1] + 84];
        ctx.save();
        ctx.strokeStyle = rgba(AMBER, 0.85 * ta);
        ctx.lineWidth = 2.4;
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = -t * 30;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.quadraticCurveTo(c0[0] + rx5 * 0.9, c0[1] - ry5 * 0.9, q[0], q[1]);
        ctx.stroke();
        ctx.restore();
        const decided = t >= tTr + 1.6;
        glass(ctx, mid[0] + 10, mid[1] - 26, 214, 52, ta, decided ? '#2ea06e' : AMBER);
        icon(ctx, 'user', mid[0] + 36, mid[1], 20, decided ? '#2ea06e' : AMBER, 2, ta);
        txt(ctx, decided ? 'A person decides' : 'Trade-off', mid[0] + 56, mid[1] + 7, SANS(650, 18), INK, 'left', ta);
        if (decided) activate(ctx, mid[0] + 10, mid[1] - 26, 214, 52, t, tTr + 1.7, 12, ta);
      }
      // an exception escalated to a person
      if (escI >= 0 && tEsc >= 0 && t > tEsc - 0.2) {
        const ea = tw(t, tEsc - 0.2, 0.5);
        const p = pos[escI];
        const person: Pt = [c0[0] + 260, c0[1] + ry5 + 90];
        glow(ctx, p[0], p[1], 70, AMBER, 0.6 * ea * (0.6 + 0.4 * Math.sin(t * 4)));
        neon(ctx, () => trim(ctx, bez(p, [p[0] + 80, p[1] + 40], [person[0] - 60, person[1] - 40], person, 20), 0, tw(t, tEsc, 0.8, E.io)), AMBER, 2, ea);
        icon(ctx, 'user', person[0], person[1], 26, AMBER, 2.2, ea);
        mono(ctx, 'Escalated  ·  a person takes it', person[0] - 34, person[1] + 6, AMBER, 13, tw(t, tEsc + 0.6, 0.4), 'right', 360);
      }
      ctx.restore();
    }
    // the agents themselves (drawn last, over their links)
    pos.forEach((p, i) => {
      const a = tw(t, tView + 0.6 + i * 0.15, 0.4, E.outCubic) * na;
      if (a <= 0.01) return;
      const hot = (i === escI && tEsc >= 0 && t > tEsc) || ((i === trI || i === trJ) && t > tTr - 0.2 && t < tTr + 1.6);
      circ(ctx, p[0], p[1], 30);
      ctx.fillStyle = `rgba(14,18,26,${0.92 * a})`;
      ctx.fill();
      ctx.strokeStyle = rgba(hot ? AMBER : L.col, 0.85 * a);
      ctx.lineWidth = 2;
      ctx.stroke();
      icon(ctx, industryIcon(net[i], famOf(s)), p[0], p[1], 22, hot ? AMBER : mix(L.col, '#ffffff', 0.3), 1.8, a);
      mono(ctx, net[i], p[0], p[1] + 52, INK, 13, a, 'center', 200);
    });
    mono(ctx, 'Agents coordinate  ·  people decide', c0[0] - 60, c0[1] + ry5 + 160, DIM, 14, na, 'center');
  }
  if (paths.length > 1 && has(bVis) && !net.length) {
    const at = wordAt(s, bVis, /next action|what comes next|become visible|escalate/, 0.7);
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
  const sims = ((pl.sims || []) as { name: string; line: string }[]).slice(0, 3);
  const simName = (i: number) => (sims.length === 3 ? sims[i].name : ['As today', 'The change tested', 'Another option'][i]);
  const simLine = (i: number) => (sims.length === 3 ? sims[i].line : ['As today', 'The change tested', 'Another option'][i]);
  const rise = tw(t, tRecap - 0.3, Math.max(2, tLock - tRecap), E.io);
  const lockA = tw(t, tLock - 0.2, 0.8, E.io);
  const cam = camera(t, D, { push: 0.05, drift: 12, y: -rise * 40 });
  const sun = lerp(L.sun, L.sun + 0.35, rise);
  // while the 3D twin is on screen the drawn world gives way to it; it returns for the recap
  const twin3d = (pl.twin_layers || []).length ? tw(t, tWhatIf - 0.8, 0.9) * (1 - tw(t, tRecap - 0.8, 1.0)) : 0;
  const anchors = environment(s, k, { cam, world: 'real', worldA: 1 - 0.85 * twin3d, by: 905, ws: 0.9, dim: 0.3 - rise * 0.22, sun, rays: 1 + rise });
  if (s.bgOnly) return; // Round 12: the background layer ends here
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
    if (!(pl.twin_layers || []).length) world(ctx, s, L, k, { x: cam.x, y: cam.y, s: cam.s }, { cam, world: 'wire', by: 470, ws: 0.42, bx: -440, dim: 0 });
    ctx.restore();
    const layers = ((pl.twin_layers || []) as { name: string; line: string }[]).slice(0, 4);
    const mine = s.plan.direction.world === 'mining';
    if (!layers.length) mono(ctx, `Digital twin${pl.twin ? `  ·  ${pl.twin}` : ''}  ·  only with suitable data`, 540, 300, DIM, 14, twin, 'center', 820);
    if (layers.length) {
      // the factory digital twin, in 3D: machines on a line, work in progress moving between them, each machine's
      // energy load as a live column. Then the three simulations from the reference are run inside it, each while
      // its sentence is read: a new product modelled before tooling is bought; the bottleneck found without stopping
      // the line; a demand scenario tested before committing. Shapes only: no figures are invented.
      const tA = has(bEx) ? wordAt(s, bEx, /new product|model/, 0.05) : tWhatIf + 2;
      const tB = has(bEx) ? wordAt(s, bEx, /bottleneck/, 0.4) : tA + 4;
      const tC = has(bEx) ? wordAt(s, bEx, /demand/, 0.72) : tB + 4;
      const simEnd = has(bGuard) ? bGuard.t1 : tC + 5;
      const ghostA = tw(t, tA + 0.2, 1.2, E.outCubic);
      const queue = tw(t, tB, 1.6) * (1 - tw(t, tB + 2.6, 1.6));
      const second = tw(t, tB + 2.0, 1.0, E.outCubic);
      const demand = tw(t, tC + 0.2, 2.2, E.io);
      const commit = tw(t, tC + 2.8, 0.5);
      const speed = 1 + demand * 0.7;
      const k3 = K3(ctx, { yaw: 0.4, pitch: 0.4, dist: 100, f: 1500, ty: 2, tx: 6, cx: 900, cy: 640 });
      ctx.save();
      ctx.globalAlpha *= twin;
      k3.grid(44, 4, rgba(L.col, 0.08), 1, 0, 1);
      const xs = [-27, -11, 5, 21];
      // the line: a conveyor through every station, slats running with production
      mConveyor(k3, { x: 1, z: 8 }, { len: 66, wid: 4, h: 2.4, off: t * 2.2 * speed });
      xs.forEach((x, m) => {
        const ma = tw(t, tWhatIf - 0.3 + m * 0.2, 0.5);
        const hot = m === 2 ? queue * (1 - second) : 0;
        if (mine) {
          if (m === 0) mExcavator(k3, { x, z: 0, s: 0.8, a: ma }, { swing: Math.sin(t * 0.7) * 0.7, dig: (Math.sin(t * 1.3) + 1) / 2 });
          else if (m === 1) mDrill(k3, { x, z: 0, s: 0.8, a: ma });
          else if (m === 2) mCrusher(k3, { x, z: 0, s: 0.8, a: ma });
          else mStockpile(k3, { x, z: 0, a: ma }, { h: 5 + demand * 2 });
          if (hot > 0.3) k3.light([x, 8, 2], 5, AMBER, 0.6 * hot);
        } else mMachine(k3, { x, z: 0, s: 0.78, a: ma }, { on: 1, alarm: 0, time: t, accent: hot > 0.3 ? AMBER : undefined });
        if (hot > 0.05) k3.light([x, 5, 3], 6, AMBER, 0.6 * hot);
        // energy: a live load column behind each machine
        const ld = 0.3 + 0.45 * vn(t * 0.7 + m * 3.1, 9) + demand * 0.25;
        k3.box(x + 4.6, 0, -4.5, 1.1, 1 + 7 * ld, 1.1, L.col, { glow: 0.7, a: ma * 0.9 });
      });
      // line balancing: a modelled second station beside the bottleneck (machine 3)
      if (second > 0.01) {
        if (mine) mCrusher(k3, { x: 5, z: -11, s: 0.7, a: 0.45 * second });
        else mMachine(k3, { x: 5, z: -11, s: 0.7, a: 0.45 * second }, { on: 1, time: t, col: '#8fb5bd' });
      }
      // on a mine site the queue is loaded trucks waiting at the crusher
      if (mine) for (let q = 0; q < 3; q++) {
        const wait = queue * (1 - second) > 0.3 && q < 3;
        const ph = (t * 0.07 + q / 3) % 1;
        const tx = wait ? -2 - q * 6.5 : lerp(-30, 2, ph);
        mHaulTruck(k3, { x: tx, z: 15, s: 0.65 }, { load: 1 });
      }
      // new product introduction: a modelled station at the end of the line (not yet bought)
      if (ghostA > 0.01) {
        if (mine) mCrusher(k3, { x: 37, z: 0, y: (1 - ghostA) * 6, s: 0.7, a: 0.42 * ghostA });
        else mMachine(k3, { x: 37, z: 0, y: (1 - ghostA) * 6, s: 0.78, a: 0.42 * ghostA }, { on: 1, time: t, col: '#a9c9ff' });
      }
      // work in progress along the line; while the bottleneck builds, cartons wait in front of machine 3
      const n = 11;
      for (let w = 0; w < n; w++) {
        const ph = (t * 0.06 * speed + w / n) % 1;
        let x = lerp(-33, ghostA > 0.5 ? 40 : 32, ph);
        const stuck = queue * (1 - second);
        if (stuck > 0.05 && x > -5 && x < 5) x = lerp(x, 1 - (w % 4) * 2.4, stuck);
        const isNew = ghostA > 0.5 && w % 3 === 0;
        mCarton(k3, x, 2.4, 8, 0.8, mine ? (isNew ? '#b39a7a' : '#9a7a58') : isNew ? '#6f93c9' : undefined);
      }
      // capacity planning: the demand being tested rises on the right of the line
      if (demand > 0.01 || commit > 0) {
        k3.box(46, 0, 8, 2.2, 2 + 10 * demand, 2.2, AMBER, { glow: 0.6, a: tw(t, tC, 0.5) });
      }
      k3.flush();
      // labels on the twin
      const lab = (v: [number, number, number], text: string, col: string, a: number, size = 15) => {
        const p = k3.screen(v);
        if (p && a > 0.01) mono(ctx, text, p[0], p[1], col, size, a, 'center');
      };
      // (labels at 17 px: readable at kiosk distance)
      lab([5, 9.5, 0], 'Bottleneck', AMBER, queue * (1 - second), 17);
      lab([5, 8.5, -11], 'Modelled second station', mix(L.col, '#ffffff', 0.3), second * (1 - tw(t, tC - 0.2, 0.5)), 17);
      lab([37, 9.5, 0], 'Modelled · not yet bought', '#bcd3ff', ghostA * (1 - tw(t, tB - 0.2, 0.5)), 17);
      lab([46, 15, 8], commit > 0.5 ? 'Tested · then commit' : 'Demand scenario', AMBER, tw(t, tC, 0.5), 17);
      // the simulation being run, named large (from the reference), with its line
      const cur = t < tB - 0.3 ? 0 : t < tC - 0.3 ? 1 : 2;
      const ca = tw(t, tA, 0.5) * (1 - tw(t, simEnd, 0.5));
      if (ca > 0.01 && sims.length === 3) {
        mono(ctx, `What AI can then simulate  ·  ${cur + 1} of 3`, M, 330, L.col, 14, ca);
        const sw = tw(t, [tA, tB, tC][cur] - 0.3, 0.5);
        txt(ctx, simName(cur), M, 384 + (1 - sw) * 8, SANS(800, 44), INK, 'left', ca * sw);
        txt(ctx, simLine(cur), M, 424 + (1 - sw) * 8, SANS(600, 22), DIM, 'left', ca * sw);
      }
      // the twin's layers, named across the bottom (Machines · Material flow · Production · Energy)
      const lf = SANS(650, 18);
      const lws = layers.map((l) => mw(ctx, l.name, lf) + 40);
      let lx = 760 - (lws.reduce((a, b) => a + b, 0) + 12 * (layers.length - 1)) / 2;
      layers.forEach((l, i) => {
        chip(ctx, l.name, lx, 930, { fill: 'rgba(20,24,33,0.86)', stroke: rgba(L.col, 0.55), text: INK, size: 18, alpha: twin * tw(t, tWhatIf - 0.2 + i * 0.25, 0.4), dot: L.col });
        lx += lws[i] + 12;
      });
      ctx.restore();
    }
    // without the factory layers (other sectors): branching paths and the ECI workspace that compares them
    if (!layers.length) {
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
        const nf = fitWrap(ctx, sims.length === 3 ? simName(i) : `Scenario ${'ABC'[i]}`, FONT.eci, 650, 22, 270, 1, 15);
        txt(ctx, nf.lines[0] || '', e2[0] + 24, e2[1] + 2, nf.f, INK, 'left', twin);
        mono(ctx, simLine(i), e2[0] + 24, e2[1] + 28, DIM, 12, twin, 'left', 270);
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
        [0, 1, 2].map(simName).forEach((lab, i) => {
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
    }
    // "without that data, it remains a guided discussion": the guardrail, lit as it is said
    if (pl.guardrail) evidenceTag(ctx, 'ILLUSTRATIVE', pl.guardrail, layers.length ? W - M : 540, layers.length ? 330 : 870, pal, twin * (0.5 + 0.5 * guided), layers.length ? 'right' : 'center');
  }
  // 2. sunrise: the whole business connected; each level lights as the narrator names it
  const ca = tw(t, tRecap, 0.8) * (1 - lockA);
  if (ca > 0.01) {
    threads(ctx, anchors, { ...pal, brand: L.glow }, t, tw(t, tRecap + 0.3, Math.max(1.5, tLock - tRecap - 0.5), E.io));
    ctx.save();
    ctx.globalAlpha *= ca;
    mono(ctx, 'The six stages  ·  each builds on the last', W / 2, 196, L.col, 16, tw(t, tRecap, 0.5), 'center', W - 2 * M);
    headline(ctx, t, 'Your organisation,', 'connected.', W / 2, 280, 80, L.col, tRecap + 0.1, tRecap + 0.6, W - 2 * M, 'center');
    // the conclusion: the capabilities each level demonstrated (nothing beyond them), lit as the recap is spoken
    const caps: [number, string, string, RegExp][] = [
      [1, 'AI goals & digital foundation', 'Business outcomes first, data unified', /ai goals|understanding/],
      [2, 'Enterprise knowledge layer', 'Documents indexed, linked and traceable', /knowledge layer|connected knowledge/],
      [3, 'Internal AI assistants', 'One per team, answers with sources', /assistants|assistance/],
      [4, 'Agentic workflows', 'Agents act; a person approves', /agentic|governed action/],
      [5, 'The multi-agent centre', 'Agents coordinate, people decide', /multi.?agent|coordinated operations/],
      [6, lv(s.plan, 6).name === 'The Factory AI Layer' ? 'The factory AI layer' : lv(s.plan, 6).name, 'Simulate first, then commit', /every stage|every level/],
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
      mono(ctx, `Stage ${lvN}`, x + cw - 24, y + 36, c, 13, 1, 'right');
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
  welcome_foundation: staged(stageOneSlide),
  phase1_foundation: staged(stageOneSlide),
  enter_business: arrival,
  understand_establish: level1,
  knowledge_flow: staged(level2),
  phase3_assistant: staged(level3),
  phase4_agents: staged(level4),
  phase5_operations: staged(level5),
  simulation_finale: staged(level6),
};

// ===================================================================== HUD and transitions

/** the master HUD (ECI template): company mark and "ECI · Company" top left (from stage 2 on), the journey's stops
 *  along the bottom (one per stage, the current one lit), the evidence chip bottom right */
export function levelHud(ctx: Ctx, plan: FilmPlan, assets: FilmAssets, pal: Pal, idx: number, t: number, ev?: [string, string]) {
  const a = tw(t, 0.3, 0.6) * 0.95;
  const k = levelAt(plan, idx);
  const n = plan.scenes.length;
  const stages = levelAt(plan, 0) === 1; // the six-stage plan (no separate arrival scene)
  if (stages ? k > 1 : idx > 0) {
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
  for (let i = 0; i < n; i++) {
    const ki = levelAt(plan, i);
    const x = x0 + i * step;
    const c = ki ? LEVELS[ki].col : mix(pal.brand, '#ffffff', 0.25);
    if (i < n - 1) {
      ctx.fillStyle = i < idx ? rgba(LEVELS[levelAt(plan, i + 1)].col, 0.7) : 'rgba(238,241,247,0.18)';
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
  const word = stages ? 'Stage' : 'Level';
  // the phase on screen: stage 1 is Phase 0 (laptop) then Phase 1 (PC1); stage k >= 2 is Phase k
  const p1At = Number(plan.scenes[0]?.payload?.phase1_at ?? 20);
  const part = plan.scenes[idx]?.payload?.part;
  const ph1 = part ? part === 'phase1' : t >= p1At;
  const what = !stages || !k ? null : k === 1 ? (ph1 ? 'Phase 1  ·  Build the digital foundation' : 'Phase 0  ·  Define AI goals') : `Phase ${k}  ·  ${lv(plan, k).name}`;
  mono(ctx, what || (k ? `${word} ${k} of 6  ·  ${lv(plan, k).name}` : 'Your world'), x0 + (n - 1) * step + 34, y + 6, DIM, 14, a, 'left', 1100);
  if (ev) chip(ctx, ev[0].toUpperCase(), W - 60, H - 46, { fill: rgba(ev[1], 0.1), stroke: rgba(ev[1], 0.45), text: ev[1], size: 14, mono: true, alpha: a, align: 'right', dot: ev[1] });
}

/** through the gateway: the camera flies into the arch of light and comes out in the next level */
export function gatewayCut(ctx: Ctx, q: number, A: HTMLCanvasElement, B: HTMLCanvasElement, kA: number, kB: number, plan?: FilmPlan) {
  const N = plan ? lv(plan, kB) : LEVELS[clamp(kB, 0, 6)];
  const [gx, gy] = [GATE[0], GATE[1] - 150];
  // the next stage is already in place; the open gateway's light swells and the previous picture dissolves into it
  ctx.drawImage(B, 0, 0, W, H);
  const fa = 1 - E.sine(clamp(q / 0.8));
  if (fa > 0.001) {
    ctx.save();
    ctx.globalAlpha = fa;
    ctx.drawImage(A, 0, 0, W, H);
    ctx.restore();
  }
  const f = Math.sin(Math.PI * clamp(q / 0.9));
  glow(ctx, gx, gy, lerp(520, 1300, E.sine(clamp(q))), mix(N.glow, '#ffffff', 0.45), 0.42 * f);
  void kA;
}
