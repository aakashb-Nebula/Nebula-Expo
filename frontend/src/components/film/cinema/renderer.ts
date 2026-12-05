/**
 * Compositor: scene → camera → transition → HUD → post. One pure function, `renderFilmFrame`, drives the live
 * player, still contact sheets and video export, so what is inspected is what visitors see.
 */
import { W, H, E, FONT, clamp, lerp, rgba, mix, tw, label, chip, vignette, grain, circ, rng, font, txt, glow } from './core';
import { tunnelCut } from './tunnel';
import { LEVEL_SCENES, levelHud, gatewayCut, levelAt } from './levels';
import { FilmAssets, FilmPlan, Pal, SceneCtx } from './types';
import { drawScene, CLEAN_MARKS } from './scenes';
import { makePal, brandSubject } from './brand';
import { eciMark, setEciAssets } from './eciUI';
import { SceneSpeech, spokenAt } from './speech';

export const EVIDENCE_HUD: Record<string, [string, string]> = {
  // NEBULA palette: sage = sourced fact, blush = inference / NEBULA proposal, grey = context or example
  VERIFIED: ['From public records', '#bdd1cf'],
  CONFIRMED: ['Confirmed · public source', '#bdd1cf'],
  INFERRED: ['Inferred from public information', '#c7a699'],
  ILLUSTRATIVE: ['Illustrative', '#c9c1be'],
  UNKNOWN: ['To be discovered together', '#9ca4a6'],
  INDUSTRY_CONTEXT: ['Industry context', '#9ca4a6'],
  FRAMEWORK: ['NEBULA journey · example', '#9ca4a6'],
  UNVERIFIED: ['Identity not verified', '#9ca4a6'],
  NEBULA_SERVICES: ['NEBULA services · proposed', '#c7a699'],
  NEBULA_PRODUCT: ['A Nebula KnowLab product', '#bdd1cf'],
  // master template (company-aware presentation)
  CLASSIFIED: ['Verified classification · details not available', '#bdd1cf'],
  TENTATIVE: ['Tentative · to confirm', '#c7a699'],
  SECTOR_LEVEL: ['Sector-level · common industry challenge', '#9ca4a6'],
};

let bufA: HTMLCanvasElement | null = null;
let bufB: HTMLCanvasElement | null = null;
/** transition buffers, as large as the canvas they are drawn for (not the full 1920 × 1080 design frame) */
function buffers(w: number, h: number) {
  if (!bufA || bufA.width !== w || bufA.height !== h) {
    bufA = document.createElement('canvas');
    bufA.width = w;
    bufA.height = h;
    bufB = document.createElement('canvas');
    bufB.width = w;
    bufB.height = h;
  }
  return [bufA!, bufB!] as const;
}

function applyCamera(ctx: CanvasRenderingContext2D, move: string, p: number, intensity = 0.6) {
  const k = 0.5 + intensity;
  const e = E.sine(clamp(p));
  let s = 1;
  let x = 0;
  let y = 0;
  switch (move) {
    case 'push_in':
      s = 1 + 0.06 * k * e;
      break;
    case 'pull_back':
      s = 1 + 0.07 * k * (1 - e);
      break;
    case 'pan_left':
      x = lerp(26, -26, e) * k;
      s = 1.05;
      break;
    case 'pan_right':
      x = lerp(-26, 26, e) * k;
      s = 1.05;
      break;
    case 'crane_down':
      y = lerp(-22, 0, e) * k;
      s = 1.04;
      break;
    case 'crane_up':
      y = lerp(20, -10, e) * k;
      s = 1.04;
      break;
    case 'track_right':
      x = lerp(22, -22, e) * k;
      s = 1.03;
      break;
    case 'orbit':
      x = Math.sin(e * Math.PI) * 24 * k;
      y = -Math.sin(e * Math.PI) * 10 * k;
      s = 1.03 + 0.02 * e;
      break;
    case 'rack_focus':
      s = 1 + 0.03 * e;
      break;
    default:
      s = 1 + 0.012 * e;
  }
  ctx.translate(W / 2 + x, H / 2 + y);
  ctx.scale(s, s);
  ctx.translate(-W / 2, -H / 2);
}

function renderScene(ctx: CanvasRenderingContext2D, plan: FilmPlan, assets: FilmAssets, pal: Pal, idx: number, t: number, D: number, sp?: SceneSpeech, o?: FrameOpts) {
  const scene = plan.scenes[idx];
  if (!scene) return;
  const at: SceneCtx['at'] = (what, fallback, after) => spokenAt(sp, what, fallback, after);
  // every scene's speech and length are passed on: the Phase 0 and Phase 1 scenes draw their parts of one stage
  const sc: SceneCtx = { ctx, at, t, D, p: clamp(t / D), scene, plan, pal, assets, seed: plan.direction.seed + idx * 101,
    speechAll: o?.speech, durations: o?.durations };
  ctx.save();
  const level = plan.template === 'master' ? LEVEL_SCENES[scene.kind] : undefined;
  if (level) level(sc); // the master journey moves its own camera through each level
  else {
    applyCamera(ctx, scene.camera?.move || 'static_lock', t / D, scene.camera?.intensity ?? 0.6);
    drawScene(sc);
  }
  ctx.restore();
}

function hud(ctx: CanvasRenderingContext2D, plan: FilmPlan, assets: FilmAssets, pal: Pal, idx: number, t: number) {
  const scene = plan.scenes[idx];
  const kind = scene.kind;
  if (plan.template === 'master' && LEVEL_SCENES[kind]) {
    levelHud(ctx, plan, assets, pal, idx, t, EVIDENCE_HUD[scene.evidence_level]);
    return;
  }
  if (['identity_reveal', 'final_lockup', 'sector_open', 'sector_close'].includes(kind)) return;
  const sector = plan.company.id?.startsWith('sector:');
  const a = tw(t, 0.3, 0.6) * 0.9;
  // brand mark + "ECI · Company"
  if (assets.logo) {
    const subj = brandSubject(plan, assets, pal, 120, 40);
    const h = 30;
    const w = (subj.width / subj.height) * h;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.drawImage(subj, 60, 40, w, h);
    ctx.restore();
    label(ctx, 'ECI  ·  ' + plan.company.name, 60 + w + 16, 61, rgba(pal.ink, 0.8), 15, a);
  } else if (sector) {
    label(ctx, 'NEBULA  ·  ' + plan.company.name, 60, 61, rgba(pal.ink, 0.8), 15, a);
  } else {
    eciMark(ctx, 74, 55, 10, pal, t, a, false);
    label(ctx, 'ECI  ·  ' + plan.company.name, 96, 61, rgba(pal.ink, 0.8), 15, a);
  }
  if (scene.act) label(ctx, scene.act, W - 60, 61, rgba(pal.ink, 0.6), 15, a, 'right');
  const ev = EVIDENCE_HUD[scene.evidence_level];
  if (ev) chip(ctx, ev[0].toUpperCase(), W - 60, H - 46, { fill: rgba(ev[1], 0.1), stroke: rgba(ev[1], 0.45), text: ev[1], size: 14, mono: true, alpha: a, align: 'right', dot: ev[1] });
}

// ------------------------------------------------------------------ transitions

/** plan names of the earlier illustrated transitions → the way the cut is made now */
const CUT: Record<string, 'dissolve' | 'push' | 'dip' | 'light' | 'cross'> = {
  dissolve: 'dissolve',
  match_cut: 'push',
  push_left: 'cross',
  dip_to_black: 'dip',
  converge: 'push',
  iris: 'dip',
  soft_iris: 'dissolve',
  liquid_wipe: 'cross',
  heat_flash: 'light',
  shutter_cut: 'push',
  weave_wipe: 'cross',
  spark_cut: 'light',
  light_sweep: 'light',
  glitch_slice: 'push',
  route_swipe: 'cross',
  leaf_dissolve: 'dissolve',
  grid_build: 'cross',
};

function scaled(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, k: number, dx = 0) {
  ctx.drawImage(img, W / 2 - (W * k) / 2 + dx, H / 2 - (H * k) / 2, W * k, H * k);
}

/** Camera-like transitions: the outgoing picture keeps moving the way it was going and the next one takes over. */
function transition(ctx: CanvasRenderingContext2D, type: string, q: number, A: HTMLCanvasElement, B: HTMLCanvasElement, pal: Pal) {
  const e = E.io(clamp(q));
  const over = (a: number, draw: () => void) => {
    ctx.save();
    ctx.globalAlpha = a;
    draw();
    ctx.restore();
  };
  switch (CUT[type] || 'dissolve') {
    case 'push':
      scaled(ctx, A, 1 + 0.09 * e);
      over(E.sine(clamp((q - 0.18) / 0.64)), () => scaled(ctx, B, lerp(1.06, 1, e)));
      break;
    case 'cross': {
      // a slow tracking move carries one picture into the next behind a wide soft edge
      scaled(ctx, A, 1.02, -70 * e);
      const m = maskB();
      const g = m.getContext('2d')!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, W, H);
      g.drawImage(B, lerp(70, 0, e), 0);
      g.globalCompositeOperation = 'destination-in';
      const x = lerp(W * 1.35, -W * 0.35, e);
      const lg = g.createLinearGradient(x - W * 0.3, 0, x + W * 0.3, 0);
      lg.addColorStop(0, 'rgba(0,0,0,0)');
      lg.addColorStop(1, 'rgba(0,0,0,1)');
      g.fillStyle = lg;
      g.fillRect(0, 0, W, H);
      ctx.drawImage(m, 0, 0);
      break;
    }
    case 'dip':
      if (q < 0.5) scaled(ctx, A, 1 + 0.03 * e);
      else scaled(ctx, B, lerp(1.03, 1, e));
      over(1, () => {
        ctx.fillStyle = `rgba(6,5,6,${1 - Math.abs(q - 0.5) * 2})`;
        ctx.fillRect(0, 0, W, H);
      });
      break;
    case 'light': {
      scaled(ctx, A, 1 + 0.05 * e);
      over(E.sine(clamp((q - 0.25) / 0.5)), () => scaled(ctx, B, lerp(1.04, 1, e)));
      const f = Math.sin(Math.PI * clamp(q));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const lx = lerp(-0.1, 1.1, e) * W;
      const g = ctx.createRadialGradient(lx, H * 0.42, 0, lx, H * 0.42, W * 0.5);
      g.addColorStop(0, rgba(mix(pal.accent, '#f1e7dc', 0.6), 0.3 * f));
      g.addColorStop(1, rgba(pal.accent, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }
    default:
      scaled(ctx, A, 1 + 0.03 * e);
      over(e, () => scaled(ctx, B, lerp(1.02, 1, e)));
  }
}

let bufM: HTMLCanvasElement | null = null;
function maskB() {
  if (!bufM) bufM = Object.assign(document.createElement('canvas'), { width: W, height: H });
  return bufM;
}

export interface FrameOpts {
  durations: number[]; // seconds per scene
  speech?: (SceneSpeech | undefined)[]; // what is said in each scene, and when (live film only)
  post?: boolean;
}

/** Render scene `idx` at scene time `t` (seconds), including the incoming transition from the previous scene. */
export function renderFilmFrame(ctx: CanvasRenderingContext2D, plan: FilmPlan, assets: FilmAssets, idx: number, t: number, o: FrameOpts) {
  const pal = makePal(plan, assets);
  setEciAssets(assets.eci);
  assets.footage?.beginFrame();
  const D = Math.max(3, o.durations[idx] || plan.scenes[idx]?.duration_hint || 10);
  CLEAN_MARKS.length = 0;
  const prev = plan.scenes[idx - 1];
  const tr = prev?.transition_out;
  const tdur = tr && tr.type !== 'none' ? Math.max(0.3, tr.duration || 0.6) : 0;
  ctx.save();
  ctx.setTransform(ctx.canvas.width / W, 0, 0, ctx.canvas.height / H, 0, 0);
  if (prev && tdur && t < tdur) {
    const [A, B] = buffers(Math.min(W, ctx.canvas.width), Math.min(H, ctx.canvas.height));
    const ga = A.getContext('2d')!;
    const gb = B.getContext('2d')!;
    const Dp = Math.max(3, o.durations[idx - 1] || prev.duration_hint || 10);
    ga.setTransform(A.width / W, 0, 0, A.height / H, 0, 0);
    gb.setTransform(B.width / W, 0, 0, B.height / H, 0, 0);
    renderScene(ga, plan, assets, pal, idx - 1, Dp + t, Dp, o.speech?.[idx - 1], o);
    hud(ga, plan, assets, pal, idx - 1, Dp + t);
    renderScene(gb, plan, assets, pal, idx, t, D, o.speech?.[idx], o);
    hud(gb, plan, assets, pal, idx, t);
    if (tr!.type === 'gateway') gatewayCut(ctx, t / tdur, A, B, levelAt(plan, idx - 1), levelAt(plan, idx), plan);
    else if (tr!.type === 'tunnel') tunnelCut(ctx, t / tdur, A, B, pal, idx - 1, idx, t);
    else transition(ctx, tr!.type, t / tdur, A, B, pal);
    CLEAN_MARKS.length = 0; // marks drawn into transition buffers stay inside the transition
  } else {
    renderScene(ctx, plan, assets, pal, idx, t, D, o.speech?.[idx], o);
    hud(ctx, plan, assets, pal, idx, t);
  }
  if (o.post !== false) {
    vignette(ctx, 0.2);
    grain(ctx, t + idx * 7.3, 0.05);
    // the NEBULA logo is shown exactly as supplied: redraw it on top of the vignette and grain
    for (const mk of CLEAN_MARKS) {
      ctx.save();
      ctx.setTransform(mk.m);
      ctx.globalAlpha = mk.alpha;
      mk.draw(ctx);
      ctx.restore();
    }
  }
  CLEAN_MARKS.length = 0;
  ctx.restore();
  assets.footage?.endFrame();
}

/** contact-sheet helper used by the film lab: a labelled thumbnail grid of frames */
export function captionFrame(ctx: CanvasRenderingContext2D, text: string) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(0, ctx.canvas.height - 34, ctx.canvas.width, 34);
  txt(ctx, text, 12, ctx.canvas.height - 11, font(FONT.mono, 15, 500), '#e5e7eb');
  ctx.restore();
}
