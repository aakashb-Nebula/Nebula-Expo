/**
 * Scene library. One renderer per scene kind from the director's plan; each has its own composition,
 * motion and typography. `t` is scene-relative seconds, `D` the scene length (narration-driven).
 */
import {
  W, H, FONT, E, Pt, clamp, lerp, rgba, mix, glow, neon, circ, rr, rng, tw, env, txt, label, font, wrap, mw, kin,
  icon, iconFor, chip, atmosphere, motes, floorGrid, bez, trim, along, pathOf, fitSize, fitWrap, typed,
} from './core';
import { FilmAssets, SceneCtx } from './types';
import { FootageReel, Shot, creditLine } from './footage';
import { brandSubject, revealSubject } from './brand';
import { drawWorld, threads, WorldMode } from './worlds';
import { tunnel, stageColour, VP } from './tunnel';
import {
  appWindow, bubble, callout, eciMark, evidenceTag, sampleDoc, sourceChip, streamText, ECI, ORION, welcomeScreen, composer,
  userMessage, toolSteps, workingIndicator, assistantText, eciSourceChip, captureSkillAction, fileCard, researchCard, dashboardCard,
  deckCard, mailDraftCard, mascot, reactorOrb, orionPanel, briefingStrip, eciLockup, hasEciLockup, sectionSwitcher, OrbState, Step,
} from './eciUI';
import { workbenchContent, WorkbenchContent } from './eciContent';
import { FilmPlan } from './types';

const _wc = new WeakMap<FilmPlan, WorkbenchContent>();
/** per-company workbench content (company facts first, labelled industry context second) */
const wbc = (plan: FilmPlan) => {
  let c = _wc.get(plan);
  if (!c) {
    c = workbenchContent(plan);
    _wc.set(plan, c);
  }
  return c;
};
/** the "e.g." line that labels industry context inside the workbench */
const ctxLine = (plan: FilmPlan) => `e.g. for ${(plan.direction.world_label || 'your industry').toLowerCase()}  ·  sample workspace, for demonstration`;

type Ctx = CanvasRenderingContext2D;
type Renderer = (s: SceneCtx) => void;

const hint = (s: SceneCtx) =>
  [s.plan.company.sub_industry, s.plan.company.industry_label, ...(s.scene.payload.items || [])].join(' ').toLowerCase();

/** a block of wrapped text; returns height */
function para(ctx: Ctx, s: string, x: number, y: number, maxW: number, f: string, col: string, lh: number, a = 1, maxLines = 6) {
  const lines = wrap(ctx, s, f, maxW, maxLines);
  lines.forEach((l, i) => txt(ctx, l, x, y + i * lh, f, col, 'left', a));
  return lines.length * lh;
}

/** reveal lines of a paragraph one after another */
function paraIn(ctx: Ctx, s: string, x: number, y: number, maxW: number, f: string, col: string, lh: number, t: number, t0: number, maxLines = 6, step = 0.12) {
  const lines = wrap(ctx, s, f, maxW, maxLines);
  lines.forEach((l, i) => {
    const a = tw(t, t0 + i * step, 0.6, E.outCubic);
    txt(ctx, l, x, y + i * lh + (1 - a) * 14, f, col, 'left', a);
  });
  return lines.length * lh;
}

/** chapter treatment shared by phase scenes: label + title + outlined numeral watermark */
function phaseHeader(s: SceneCtx, n: number, x = 120, y = 220, numeralX = W - 140) {
  const { ctx, t, pal } = s;
  const pl = s.scene.payload;
  const a = tw(t, 0.05, 0.6);
  ctx.save();
  ctx.globalAlpha = 0.12 * a;
  ctx.font = font(FONT.display, 380, 700);
  ctx.textAlign = 'right';
  ctx.lineWidth = 2;
  ctx.strokeStyle = pal.brand;
  ctx.strokeText(String(n), numeralX, 420 + (1 - a) * 30);
  ctx.restore();
  label(ctx, `Phase ${n}  ·  ${pl.short || ''}`, x, y - 62, pal.brand, 18, a);
  kin(ctx, pl.title || '', x, y, t, { size: 62, t0: 0.15, fill: pal.ink, weight: 650 });
  // the approved phase meaning, always in full
  if (pl.line) fitPara(ctx, pl.line, x, y + 54, 900, FONT.ui, 400, 26, 3, rgba(pal.ink, 0.66), tw(t, 0.6, 0.6), 20);
}

/** a paragraph that is never cut: the font shrinks (to `min`) until it fits in maxLines; returns its height */
function fitPara(ctx: Ctx, s: string, x: number, y: number, maxW: number, family: string, weight: number, size: number, maxLines: number, col: string, a = 1, min = 17, align: CanvasTextAlign = 'left') {
  const { lines, f, lh } = fitWrap(ctx, s, family, weight, size, maxW, maxLines, min, 1.34);
  lines.forEach((l, i) => txt(ctx, l, x, y + i * lh, f, col, align, a));
  return lines.length * lh;
}

/** when the narrator starts the company example of a phase ("In practice…", "For example, at…", "For <company>…") */
function exampleAt(s: SceneCtx, fallback: number) {
  const said = s.at(/in practice that can mean|for example at|for example/, -1);
  if (said >= 0) return Math.max(0.6, said - 0.2);
  const own = s.at(`For ${s.plan.company.name}`, -1);
  return own >= 0 ? Math.max(0.6, own - 0.2) : fallback;
}

/** company-specific example card with its evidence tag */
function exampleCard(s: SceneCtx, x: number, y: number, w: number, t0: number, title = '') {
  const { ctx, t, pal } = s;
  const pl = s.scene.payload;
  const ex: string[] = pl.examples || [];
  if (!ex.length) return 0;
  const a = tw(t, t0, 0.7, E.outExpo);
  if (a <= 0) return 0;
  const { lines, f, lh } = fitWrap(ctx, ex[0], FONT.ui, 450, 23, w - 56, 6, 18, 1.36);
  const h = 84 + lines.length * lh;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(0, (1 - a) * 24);
  rr(ctx, x, y, w, h, 16);
  ctx.fillStyle = rgba('#0b090b', 0.72);
  ctx.fill();
  ctx.strokeStyle = rgba(pal.brand, 0.35);
  ctx.stroke();
  // a long sector name gives way to the plain label rather than shrinking out of reading size
  let head = title || pl.example_title || `For ${s.plan.company.name}`;
  if (mw(ctx, head.toUpperCase(), font(FONT.mono, 12, 500)) + 12 * 0.08 * head.length > w - 56) head = head.split(' · ')[0];
  label(ctx, head, x + 28, y + 42, rgba(pal.ink, 0.6), 14, 1, 'left', 0.22, w - 56);
  lines.forEach((l, i) => txt(ctx, l, x + 28, y + 78 + i * lh, f, pal.ink));
  ctx.restore();
  evidenceTag(ctx, pl.cls || 'ILLUSTRATIVE', pl.tag || 'Illustrative', x + w - 20, y, pal, a, 'right');
  return h;
}

// ===================================================================== footage helpers

const _film = new WeakMap<FootageReel, { opening: Shot[]; steps: Shot[]; pair: Shot[]; end: Shot | null; stepKey: string }>();
/** shots used by this film, chosen once so no scene repeats the one before it */
function filmShots(s: SceneCtx) {
  const reel = s.assets.footage;
  if (!reel?.available) return null;
  const stages = s.plan.scenes.find((x) => x.kind === 'business_in_motion')?.payload.stages || [];
  const key = stages.map((x: { name: string }) => x.name).join('|');
  let f = _film.get(reel);
  if (!f || f.stepKey !== key) {
    const opening = reel.sequence(4);
    const steps = reel.forSteps(stages, opening);
    const pair = reel.unused([...opening, ...steps], 2);
    const hero = reel.hero();
    f = { opening, steps, pair, end: hero || reel.unused([...opening, ...steps, ...pair], 1)[0] || opening[1] || opening[0], stepKey: key };
    _film.set(reel, f);
  }
  return { reel, ...f };
}

/** a linear shade for legibility */
function shade(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, col: string, a0: number, a1: number, mid = 0.5) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, rgba(col, a0));
  g.addColorStop(mid, rgba(col, a0 + (a1 - a0) * 0.62));
  g.addColorStop(1, rgba(col, a1));
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(-60, -60, W + 120, H + 120);
  ctx.restore();
}

/** out-of-focus footage behind an interface scene; a plain dark stage when there is none */
function stageBackdrop(s: SceneCtx, use: string, n: number, bg: string, key: string, dark = 0.84, o: { kx?: number; ky?: number; keyA?: number } = {}) {
  if (s.plan.template === 'master') return tunnel(s.ctx, s.t, Math.max(0, s.plan.scenes.indexOf(s.scene)), s.pal, { speed: 0.6, a: 0.8 });
  atmosphere(s.ctx, bg, key, s.t, { keyA: 0.12, ...o });
  const reel = s.assets.footage;
  if (!reel?.available) return;
  reel.soft(s.ctx, reel.pick(use, n), s.t, s.D, { a: tw(s.t, 0, 1.0, E.linear), dark, bg });
}

/**
 * The sector's own visual world, drawn in code (worlds.ts): engineering line work for manufacturing, wards for
 * healthcare, racks and routes for logistics, and so on. Used by the master presentation instead of footage.
 * box: draw the world scaled into a rectangle instead of the whole frame.
 */
function worldPlate(s: SceneCtx, mode: WorldMode, a: number, o: { build?: number; box?: [number, number, number, number]; drift?: number } = {}) {
  if (a <= 0.001) return;
  const { ctx, t, D, pal, plan } = s;
  const build = o.build ?? tw(t, 0, Math.min(2.4, D * 0.35), E.io);
  ctx.save();
  ctx.globalAlpha *= clamp(a);
  if (o.box) {
    const [bx, by, bw, bh] = o.box;
    ctx.beginPath();
    ctx.rect(bx, by, bw, bh);
    ctx.clip();
    ctx.translate(bx, by);
    ctx.scale(bw / W, bh / H);
  } else {
    // a slow push-in keeps the drawing alive without effects
    const k = 1 + (o.drift ?? 0.035) * (t / Math.max(1, D));
    ctx.translate(W / 2, H / 2);
    ctx.scale(k, k);
    ctx.translate(-W / 2, -H / 2);
  }
  drawWorld(ctx, plan.direction.world, { t, build, mode, pal, seed: s.seed, hint: hint(s) });
  ctx.restore();
}

/** true when the film has no footage (the master presentation): scenes draw their sector world instead */
const drawn = (s: SceneCtx) => !s.assets.footage?.available;

// ===================================================================== 01 identity

const identity_reveal: Renderer = (s) => {
  const { ctx, t, D, pal, plan, assets } = s;
  const pl = s.scene.payload;
  atmosphere(ctx, pal.bg, pal.brand, t, { kx: 0.5, ky: 0.42, keyA: 0.14, haze: 1 });
  const f = filmShots(s);
  if (f) f.reel.soft(ctx, f.reel.pick('hero', 0) || f.opening[0], t, D, { a: tw(t, 0, 1.6, E.linear), dark: 0.74, bg: pal.bg });
  else if (drawn(s)) {
    worldPlate(s, 'wire', 0.2 * tw(t, 0.2, 1.8, E.linear), { build: tw(t, 0.2, Math.min(3, D * 0.5), E.io) });
    shade(ctx, W / 2, 0, W / 2, H, pal.bg, 0.5, 0.75);
  }
  // horizon light bar
  const hb = tw(t, 0.1, 1.6, E.outExpo);
  const away = 1 - tw(t, Math.min(3.0, D * 0.42), 0.8, E.io); // the light leaves as the name arrives
  ctx.save();
  ctx.globalAlpha *= away;
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(W / 2 - 700 * hb, 0, W / 2 + 700 * hb, 0);
  g.addColorStop(0, rgba(pal.brand, 0));
  g.addColorStop(0.5, rgba(pal.brand, 0.45));
  g.addColorStop(1, rgba(pal.brand, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 668, W, 2);
  ctx.restore();
  glow(ctx, W / 2, 668, 520 * hb, pal.brand, 0.08 * away);

  const hasLogo = !!assets.logo;
  const subj = brandSubject(plan, assets, pal, hasLogo ? 640 : 1300, hasLogo ? 260 : 200);
  const rp = tw(t, 0.4, Math.min(2.2, D * 0.3), E.io);
  const lift = tw(t, Math.min(3.0, D * 0.42), 1.2, E.io);
  const cy = lerp(520, hasLogo ? 430 : 470, lift);
  revealSubject(ctx, subj, W / 2, cy, rp, pal);

  const t1 = Math.min(3.2, D * 0.45);
  let y = cy + subj.height / 2 + 74;
  if (hasLogo) {
    const z = fitSize(ctx, pl.name, FONT.display, 650, 64, 1500);
    kin(ctx, pl.name, W / 2, y, t, { size: z, t0: t1, fill: pal.ink, align: 'center', weight: 650 });
    y += 64;
  }
  if (pl.kicker) label(ctx, pl.kicker, W / 2, y + 8, rgba(pal.ink, 0.85), 21, tw(t, t1 + 0.5, 0.8), 'center');
  if (pl.place) {
    const a = tw(t, t1 + 0.9, 0.8);
    icon(ctx, 'globe', W / 2 - mw(ctx, pl.place, font(FONT.ui, 26, 450)) / 2 - 24, y + 56, 22, rgba(pal.brand, a), 1.6);
    txt(ctx, pl.place, W / 2 + 8, y + 64, font(FONT.ui, 26, 450), rgba(pal.ink, 0.78), 'center', a);
  }
  if (!pl.verified) evidenceTag(ctx, s.scene.evidence_level || 'UNKNOWN', pl.status_tag || 'Identity not verified · illustrative film', W / 2, y + 112, pal, tw(t, t1 + 1.2, 0.8), 'center');
};

// ===================================================================== 02 their world

const their_world: Renderer = (s) => {
  const { ctx, t, D, pal, plan, assets } = s;
  const pl = s.scene.payload;
  atmosphere(ctx, pal.bg, pal.primary, t, { kx: 0.7, ky: 0.3, keyA: 0.18, haze: 1 });
  const items: string[] = pl.items || [];
  const f = filmShots(s);
  const plate = assets.plates[s.scene.scene_id];
  if (f) {
    // a short documentary sequence of the industry; a cut lands where the narration moves on
    const n = D > 15 ? 4 : D > 9 ? 3 : 2;
    const shots = f.opening.slice(0, n);
    const starts = shots.map((_, i) => (i * (D + 0.4)) / n);
    const serves = s.at(/it serves|its work runs from/, -1);
    if (serves > starts[n - 1] - 3 && serves < D - 2.5 && n > 1) starts[n - 1] = serves - 0.2;
    f.reel.cut(ctx, shots, starts, t, D, 0.8);
  } else if (drawn(s)) {
    worldPlate(s, 'real', 0.5 * tw(t, 0, 1.2, E.linear));
    shade(ctx, 0, 0, 1200, 0, pal.bg, 0.6, 0, 0.6);
  } else if (plate) {
    const k = 1.06 + 0.04 * (t / D);
    ctx.save();
    ctx.globalAlpha = 0.6 * tw(t, 0, 1.2);
    ctx.drawImage(plate, W / 2 - (W * k) / 2, H / 2 - (H * k) / 2, W * k, H * k);
    ctx.restore();
  }
  shade(ctx, 0, 0, 1060, 0, pal.bg, 0.86, 0);
  shade(ctx, 0, H, 0, H * 0.52, pal.bg, 0.8, 0);
  if (items.length) shade(ctx, W, 0, W - 900, 0, pal.bg, 0.88, 0);

  label(ctx, pl.label || (pl.verified ? 'What they do' : 'Industry context'), 120, 190, pal.brand, 18, tw(t, 0.2, 0.6));
  const head = pl.heading || (pl.verified ? plan.company.name : plan.direction.world_label);
  const hs = fitSize(ctx, head, FONT.serif, 600, 84, 820, 44);
  kin(ctx, head, 120, 190 + hs * 1.05, t, { family: FONT.serif, size: hs, weight: 600, t0: 0.35, fill: pal.ink, st: 0.02 });
  let below = 190 + hs * 1.05 + 56;
  if (s.scene.subtitle) below += para(ctx, s.scene.subtitle, 122, below, 720, font(FONT.ui, 28, 400), rgba(pal.ink, 0.85), 36, tw(t, 1.0, 0.8), 2);
  // master template: the verified description, or why there is none
  if (pl.detail) below += 8 + paraIn(ctx, pl.detail, 122, below + 8, 760, font(FONT.ui, 24, 400), rgba(pal.ink, 0.78), 34, t, 1.4, 4);
  if (pl.context_label) evidenceTag(ctx, s.scene.evidence_level || 'UNKNOWN', pl.context_label, 120, Math.max(470, below + 24), pal, tw(t, 1.4, 0.6));

  // the real range, set like titles: each name arrives as the narrator says it
  const start = Math.min(2.2, D * 0.25);
  const step = Math.min(0.8, (D * 0.55) / Math.max(1, items.length));
  let lastNamed = start - step;
  const rows = items.slice(0, 6);
  const rowH = 78;
  const y0 = 560 - ((rows.length - 1) * rowH) / 2;
  rows.forEach((name, i) => {
    const said = s.at(name, -1);
    lastNamed = said >= 0 ? said - 0.15 : lastNamed + step;
    const a = tw(t, lastNamed, 0.7, E.outCubic);
    if (a <= 0) return;
    const y = y0 + i * rowH;
    const z = fitSize(ctx, name, FONT.display, 600, 36, 520, 22);
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.fillStyle = pal.brand;
    ctx.fillRect(W - 120 - 560 * a, y + 22, 560 * a, 1.5);
    txt(ctx, name, W - 120 + (1 - a) * 22, y, font(FONT.display, z, 600), pal.ink, 'right');
    ctx.restore();
  });
  const segs: string[] = pl.segments || [];
  const sites: string[] = pl.sites || [];
  const by = 985;
  if (segs.length) label(ctx, 'Serves  ·  ' + segs.join('  ·  '), 120, by - 40, rgba(pal.ink, 0.85), 16, tw(t, s.at(/it serves/, D * 0.6), 0.8));
  if (sites.length > 1) label(ctx, 'Sites  ·  ' + sites.join('  ·  '), 120, by, rgba(pal.ink, 0.85), 16, tw(t, s.at(/its work runs from/, D * 0.65), 0.8));
  if (f) f.reel.credits(ctx, pal, tw(t, 0.6, 0.6));
};

// ===================================================================== 03 business in motion

const business_in_motion: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  const stages: { name: string; detail: string }[] = (pl.stages || []).slice(0, 6);
  const n = Math.max(1, stages.length);
  // each step owns the picture from the moment the narrator names it; steps that are not named share the rest
  const starts: number[] = [];
  stages.forEach((st, i) => {
    const said = s.at(st.name, -1);
    const even = 0.2 + (i * (D * 0.8)) / n;
    const min = i ? starts[i - 1] + 1.2 : 0;
    starts.push(i === 0 ? 0 : Math.max(min, said >= 0 ? said - 0.25 : even));
  });
  const closing = Math.max(starts[n - 1] + 1.6, s.at(/each step creates/, D * 0.72) - 0.2);
  let cur = 0;
  starts.forEach((x, i) => {
    if (t >= x) cur = i;
  });
  atmosphere(ctx, pal.bg, pal.primary, t, { kx: 0.5, ky: 0.25, keyA: 0.14, haze: 1 });
  const f = filmShots(s);
  if (f) f.reel.cut(ctx, f.steps, starts, t, D, 0.6);
  else if (drawn(s)) {
    // the industry drawn as a wireframe that fills in step by step
    const b = clamp((cur + 0.4 + clamp((t - starts[cur]) / 2)) / n);
    worldPlate(s, 'wire', 0.55 * tw(t, 0, 1, E.linear), { build: b, drift: 0.05 });
    worldPlate(s, 'real', 0.35 * tw(t, closing, 1.4, E.io), { build: 1, drift: 0.05 });
  }
  shade(ctx, 0, H, 0, H * 0.3, pal.bg, 0.92, 0, 0.45);
  shade(ctx, 0, 0, 0, 360, pal.bg, 0.86, 0);

  label(ctx, pl.label || 'The business in motion', 120, 160, pal.brand, 18, tw(t, 0.1, 0.6));
  const headline = pl.headline || 'How the work flows';
  kin(ctx, headline, 120, 222, t, { size: fitSize(ctx, headline, FONT.display, 650, 54, 1300, 34), t0: 0.2, fill: pal.ink, weight: 650 });
  if (pl.intro) fitPara(ctx, pl.intro, 122, 276, 1150, FONT.ui, 400, 24, 3, rgba(pal.ink, 0.8), tw(t, 0.9, 0.8), 20);

  // the step on screen, as a lower third
  const st = stages[cur];
  if (st) {
    const a = tw(t, starts[cur] + (cur ? 0.1 : 0.5), 0.6, E.outCubic);
    const nf = font(FONT.display, 60, 650);
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.fillStyle = pal.brand;
    ctx.fillRect(120, 742, 4, 116 * a);
    label(ctx, `${String(cur + 1).padStart(2, '0')}  /  ${String(n).padStart(2, '0')}`, 148, 762, rgba(pal.ink, 0.7), 16);
    const nl = wrap(ctx, st.name, nf, 1150, 1);
    txt(ctx, nl[0] || st.name, 148 + (1 - a) * 18, 826, nf, pal.ink);
    if (st.detail) txt(ctx, wrap(ctx, st.detail, font(FONT.ui, 26, 400), 1150, 1)[0] || '', 148 + (1 - a) * 18, 872, font(FONT.ui, 26, 400), rgba(pal.ink, 0.8));
    ctx.restore();
  }

  // what the steps leave behind, counted up as the narrator says so
  const records: string[] = (pl.records || []).slice(0, 5);
  const ra = tw(t, closing, 0.8, E.outCubic);
  if (records.length && ra > 0) {
    const h = 96 + records.length * 52;
    const x = W - 560;
    const y = 520 - h / 2;
    ctx.save();
    ctx.globalAlpha *= ra;
    rr(ctx, x, y, 440, h, 18);
    ctx.fillStyle = rgba('#0b090b', 0.72);
    ctx.fill();
    ctx.strokeStyle = rgba(pal.ink, 0.16);
    ctx.stroke();
    label(ctx, pl.records_label || 'Every step leaves records behind', x + 30, y + 46, rgba(pal.ink, 0.75), 14);
    records.forEach((rec, i) => {
      const q = tw(t, closing + 0.25 + i * 0.22, 0.5);
      ctx.save();
      ctx.globalAlpha *= q;
      icon(ctx, 'doc', x + 46, y + 92 + i * 52, 22, rgba(pal.brand, 0.95), 1.6);
      txt(ctx, rec, x + 76 + (1 - q) * 10, y + 99 + i * 52, font(FONT.ui, 24, 450), pal.ink);
      ctx.restore();
    });
    ctx.restore();
  }

  // the chain of steps
  const rx0 = 120;
  const rx1 = W - 120;
  const ry = 944;
  const seg = (rx1 - rx0) / n;
  const into = clamp((t - starts[cur]) / Math.max(0.8, (starts[cur + 1] ?? closing + 1.2) - starts[cur]));
  ctx.save();
  ctx.globalAlpha *= tw(t, 0.4, 0.6);
  ctx.fillStyle = rgba(pal.ink, 0.22);
  ctx.fillRect(rx0, ry, rx1 - rx0, 2);
  ctx.fillStyle = pal.brand;
  ctx.fillRect(rx0, ry, seg * (cur + into), 2);
  stages.forEach((x, i) => {
    const on = i <= cur;
    txt(ctx, wrap(ctx, x.name, font(FONT.ui, 19, on ? 600 : 400), seg - 24, 1)[0] || x.name, rx0 + i * seg, ry + 34, font(FONT.ui, 19, on ? 600 : 400), rgba(pal.ink, on ? 0.95 : 0.5));
  });
  ctx.restore();
  if (f) f.reel.credits(ctx, pal, tw(t, 0.6, 0.6));
};

// ===================================================================== 04 opportunity

const opportunity: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  const cls: string = pl.cls || 'ILLUSTRATIVE';
  const f = filmShots(s);
  atmosphere(ctx, mix(pal.bg, '#000000', 0.25), pal.brand, t, { kx: 0.3, ky: 0.5, keyA: 0.14 });
  if (f) {
    // master template: each numbered challenge gets its own pair of shots, so three challenges never repeat one picture
    const k = Number(pl.index || 0);
    const pair = k ? [f.reel.pick('people', k - 1), f.reel.pick('process', k)].filter((x): x is Shot => !!x) : f.pair;
    f.reel.cut(ctx, pair.length ? pair : f.pair, [0, D * 0.55], t, D, 1.0);
    shade(ctx, W, 0, 0, 0, mix(pal.bg, '#000000', 0.35), 0.92, 0.3, 0.45);
    shade(ctx, 0, H, 0, H * 0.4, pal.bg, 0.6, 0);
  }
  const sealA = tw(t, Math.min(1.2, D * 0.16), 0.6, E.outCubic);
  const sealCol = cls === 'CONFIRMED' ? '#bdd1cf' : cls === 'INFERRED' ? '#c7a699' : cls === 'UNKNOWN' || cls === 'SECTOR_LEVEL' ? '#9ca4a6' : '#c9c1be';
  const fx = 430;
  const fy = 540;
  ctx.save();
  ctx.globalAlpha *= clamp(sealA);
  if (cls === 'INFERRED') ctx.setLineDash([10, 8]);
  if (cls === 'ILLUSTRATIVE' || cls === 'SECTOR_LEVEL') ctx.setLineDash([2, 10]);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = sealCol;
  circ(ctx, fx, fy, 112);
  ctx.stroke();
  ctx.setLineDash([]);
  circ(ctx, fx, fy, 92);
  ctx.fillStyle = rgba('#0b090b', 0.8);
  ctx.fill();
  if (cls === 'UNKNOWN') txt(ctx, '?', fx, fy + 36, font(FONT.serif, 110, 600), sealCol, 'center');
  else if (cls === 'SECTOR_LEVEL' && pl.index) txt(ctx, String(pl.index), fx, fy + 34, font(FONT.serif, 96, 600), sealCol, 'center');
  else icon(ctx, cls === 'CONFIRMED' ? 'check' : cls === 'INFERRED' ? 'chart' : 'spark', fx, fy, 76, sealCol, 2.2);
  ctx.restore();
  label(ctx, cls === 'CONFIRMED' ? 'On the public record' : cls === 'INFERRED' ? 'Our reading' : cls === 'UNKNOWN' ? 'Open question' : cls === 'SECTOR_LEVEL' ? 'Common in this industry' : 'Example scenario', fx, fy + 164, sealCol, 18, clamp(sealA), 'center');
  if (cls === 'SECTOR_LEVEL' && pl.of) label(ctx, `Challenge ${pl.index} of ${pl.of}`, fx, fy + 196, rgba(pal.ink, 0.6), 14, clamp(sealA), 'center');
  const roles: string[] = pl.roles || [];
  if (roles.length) {
    const ra = tw(t, D * 0.35, 0.8);
    label(ctx, 'Typically affects', fx, fy + 262, rgba(pal.ink, 0.55), 13, ra, 'center');
    roles.slice(0, 4).forEach((r, i) => txt(ctx, r, fx, fy + 300 + i * 34, font(FONT.ui, 22, 450), rgba(pal.ink, 0.85), 'center', tw(t, D * 0.35 + 0.15 * i, 0.6)));
  }

  // statement column
  const x = 900;
  evidenceTag(ctx, cls, pl.tag || cls, x, 250, pal, tw(t, 0.6, 0.5));
  const big = wrap(ctx, pl.title || '', font(FONT.serif, 66, 600), 900, 9).length <= 3;
  const tz = big ? 66 : 54;
  const tf = font(FONT.serif, tz, 600);
  const tl = wrap(ctx, pl.title || '', tf, 900, big ? 3 : 4);
  tl.forEach((l, i) => kin(ctx, l, x, 360 + i * (tz + 10), t, { family: FONT.serif, size: tz, weight: 600, t0: 0.8 + i * 0.25, fill: pal.ink, st: 0.02 }));
  let y = 360 + tl.length * (tz + 10) + 24;
  if (pl.framing) y += paraIn(ctx, pl.framing, x, y, 880, font(FONT.ui, 28, 400), rgba(pal.ink, 0.85), 40, t, Math.min(2.2, D * 0.3), 5) + 20;
  (pl.facts || []).forEach((fact: string, i: number) => {
    const a = tw(t, D * 0.5 + i * 0.6, 0.7);
    if (a <= 0) return;
    icon(ctx, 'doc', x + 10, y + 12, 20, rgba(pal.ink, 0.65 * a), 1.5);
    para(ctx, fact, x + 38, y + 19, 840, font(FONT.ui, 20, 400), rgba(pal.ink, 0.75), 28, a, 2);
    y += 70;
  });
  if (cls === 'UNKNOWN') label(ctx, 'To be discovered together in Phase 0', x, 900, rgba(pal.ink, 0.65), 14, tw(t, D * 0.5, 0.8));
  if (f) f.reel.credits(ctx, pal, tw(t, 0.6, 0.6));
};


// ===================================================================== 04 challenges (master template, one scene)

/**
 * Up to three common industry challenges together: each card has its title, a one-sentence explanation and its own
 * impact; the band below collects the combined business impact; the scene hands over to "How NEBULA solves them".
 * Everything here is sector-level and labelled so.
 */
const challenges: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  const items: { title: string; short: string; impact: string; roles: string[] }[] = (pl.items || []).slice(0, 3);
  const n = Math.max(1, items.length);
  const bg = mix(pal.bg, '#000000', 0.22);
  atmosphere(ctx, bg, pal.brand, t, { kx: 0.5, ky: 0.15, keyA: 0.12 });
  // the industry, drawn dim and disconnected: the same world as before, before ECI joins it up
  if (drawn(s)) {
    worldPlate(s, 'scatter', 0.5, { build: 1, drift: 0.03 });
    shade(ctx, 0, 0, 0, H, bg, 0.55, 0.9, 0.55);
  }

  // heading
  label(ctx, `${pl.label || 'Common challenges in this industry'}${pl.sector ? '  ·  ' + pl.sector : ''}`, 120, 150, pal.brand, 18, tw(t, 0.1, 0.6), 'left', 0.22, 1100);
  const head = n === 1 ? 'One challenge to look at' : n === 2 ? 'Two challenges to look at' : 'Three challenges to look at';
  kin(ctx, head, 120, 222, t, { family: FONT.serif, size: 58, weight: 600, t0: 0.25, fill: pal.ink, st: 0.02 });
  evidenceTag(ctx, 'SECTOR_LEVEL', pl.tag || 'Common industry challenges · not confirmed for your organisation', W - 120, 204, pal, tw(t, 0.6, 0.6), 'right');

  // when each challenge is named ("First, …", "Second, …", "Third, …"); evenly spread if the words are untimed
  const ord = ['first', 'second', 'third'];
  const startAll = s.at(/first|not confirmed problems of your organisation/, Math.min(3, D * 0.12));
  const at = items.map((_, i) => (n === 1 ? startAll : s.at(new RegExp(`\\b${ord[i]}\\b`), startAll + (i * D * 0.62) / n)));
  const tImpact = s.at(/together they mean|together/, D * 0.74);
  let cur = -1;
  at.forEach((x, i) => {
    if (t >= x - 0.2) cur = i;
  });
  if (t >= tImpact) cur = -1;

  // cards
  const gap = 36;
  const cw = (W - 240 - gap * (n - 1)) / n;
  const cy = 286;
  const chh = 488;
  items.forEach((it, i) => {
    const a = tw(t, at[i] - 0.35, 0.7, E.outExpo);
    if (a <= 0) return;
    const x = 120 + i * (cw + gap);
    const on = cur === i;
    const focus = tw(t, at[i] - 0.2, 0.4) * (on ? 1 : 0.0);
    const y = cy + (1 - a) * 28 - focus * 6;
    ctx.save();
    ctx.globalAlpha *= a * (cur === -1 || on ? 1 : 0.62);
    rr(ctx, x, y, cw, chh, 20);
    const g = ctx.createLinearGradient(x, y, x, y + chh);
    g.addColorStop(0, rgba(mix(pal.bg, '#ffffff', 0.06), 0.92));
    g.addColorStop(1, rgba('#0b090b', 0.9));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba(pal.brand, on ? 0.75 : 0.28);
    ctx.lineWidth = on ? 2 : 1.4;
    ctx.stroke();
    if (on) glow(ctx, x + cw / 2, y, cw * 0.6, pal.brand, 0.1);
    // number
    ctx.save();
    ctx.font = font(FONT.serif, 88, 600);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = rgba(pal.brand, 0.7);
    ctx.strokeText(String(i + 1).padStart(2, '0'), x + 34, y + 104);
    ctx.restore();
    label(ctx, `Challenge ${i + 1} of ${n}`, x + cw - 34, y + 48, rgba(pal.ink, 0.55), 13, 1, 'right');
    // title, explanation, impact: never cut, the type gives way instead
    const tt = fitWrap(ctx, it.title, FONT.display, 650, 30, cw - 68, 3, 22, 1.2);
    let ty = y + 162;
    tt.lines.forEach((l, k) => txt(ctx, l, x + 34, ty + k * tt.lh, tt.f, pal.ink));
    ty += (tt.lines.length - 1) * tt.lh + 44;
    const ex = fitWrap(ctx, it.short, FONT.ui, 400, 22, cw - 68, 5, 17, 1.38);
    ex.lines.forEach((l, k) => txt(ctx, l, x + 34, ty + k * ex.lh, ex.f, rgba(pal.ink, 0.82)));
    // impact, pinned to the foot of the card
    if (it.impact) {
      const im = fitWrap(ctx, it.impact, FONT.ui, 500, 19, cw - 68, 3, 15, 1.32);
      const iy = y + chh - 34 - (im.lines.length - 1) * im.lh;
      ctx.fillStyle = rgba(pal.ink, 0.1);
      ctx.fillRect(x + 34, iy - 58, cw - 68, 1);
      label(ctx, 'Business impact', x + 34, iy - 28, pal.brand, 12);
      im.lines.forEach((l, k) => txt(ctx, l, x + 34, iy + k * im.lh, im.f, '#e8d9cf'));
    }
    ctx.restore();
  });

  // combined business impact
  const impacts: string[] = pl.impacts || [];
  const ba = tw(t, tImpact - 0.2, 0.8, E.outCubic);
  if (impacts.length && ba > 0) {
    const by = 804;
    const bh = 146;
    ctx.save();
    ctx.globalAlpha *= ba;
    ctx.translate(0, (1 - ba) * 20);
    rr(ctx, 120, by, W - 240, bh, 18);
    ctx.fillStyle = rgba(mix(pal.bg, pal.brand, 0.12), 0.9);
    ctx.fill();
    ctx.strokeStyle = rgba(pal.brand, 0.5);
    ctx.stroke();
    label(ctx, pl.impact_label || 'Combined business impact', 154, by + 44, pal.brand, 15);
    const colW = (W - 240 - 68) / impacts.length;
    impacts.forEach((im, i) => {
      const q = tw(t, tImpact + i * 0.35, 0.5);
      const x = 154 + i * colW;
      const fw = fitWrap(ctx, im, FONT.ui, 500, 21, colW - 40, 2, 15, 1.3);
      ctx.save();
      ctx.globalAlpha *= q;
      circ(ctx, x + 6, by + 86, 5);
      ctx.fillStyle = pal.brand;
      ctx.fill();
      fw.lines.forEach((l, k) => txt(ctx, l, x + 24, by + 93 + k * fw.lh, fw.f, pal.ink));
      ctx.restore();
    });
    ctx.restore();
  }
  // hand-over to the next scene
  const na = tw(t, Math.max(tImpact + 1.5, D - 2.6), 0.6);
  label(ctx, 'Next  ·  how NEBULA solves these challenges  →', W - 120, 990, rgba(pal.ink, 0.7), 15, na, 'right');
};


// ===================================================================== 07 practical implementation (master template)

const implementation: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  stageBackdrop(s, 'process', 2, mix(pal.bg, '#000000', 0.3), pal.brand, 0.88, { kx: 0.8, ky: 0.2, keyA: 0.14 });
  if (drawn(s)) {
    worldPlate(s, 'wire', 0.14, { build: 1 });
    shade(ctx, 0, 0, W, 0, mix(pal.bg, '#000000', 0.3), 0.7, 0.55);
  }
  label(ctx, 'Practical implementation example', 120, 160, pal.brand, 18, tw(t, 0.1, 0.6));
  const tz = fitSize(ctx, pl.title || '', FONT.serif, 600, 58, 1300, 36);
  kin(ctx, pl.title || '', 120, 160 + tz * 1.15, t, { family: FONT.serif, size: tz, weight: 600, t0: 0.25, fill: pal.ink, st: 0.02 });
  evidenceTag(ctx, 'ILLUSTRATIVE', pl.label || 'Illustrative example', W - 120, 128, pal, tw(t, 0.5, 0.6), 'right');
  const cur: string[] = pl.current || [];
  const imp: string[] = pl.improved || [];
  const top = 300;
  const colW = 760;
  // today, on the left: quiet
  label(ctx, 'Today', 120, top, rgba(pal.ink, 0.6), 15, tw(t, 0.8, 0.7));
  cur.forEach((x, i) => {
    const a = tw(t, 1.0 + i * 0.3, 0.6);
    icon(ctx, 'doc', 136, top + 52 + i * 78, 20, rgba(pal.ink, 0.45 * a), 1.4);
    para(ctx, x, 166, top + 59 + i * 78, colW - 120, font(FONT.ui, 23, 400), rgba(pal.ink, 0.66), 30, a, 2);
  });
  // with ECI, on the right: each step lights as the narration reaches it
  const x2 = 120 + colW + 60;
  label(ctx, 'With ECI', x2, top, pal.brand, 15, tw(t, D * 0.18, 0.7));
  imp.forEach((x, i) => {
    const at = D * 0.2 + (i * D * 0.55) / Math.max(1, imp.length);
    const a = tw(t, at, 0.6, E.outCubic);
    if (a <= 0) return;
    const y = top + 30 + i * 96;
    ctx.save();
    ctx.globalAlpha *= a;
    rr(ctx, x2, y, W - 120 - x2, 84, 14);
    ctx.fillStyle = rgba('#0b090b', 0.74);
    ctx.fill();
    ctx.strokeStyle = rgba(pal.brand, 0.35);
    ctx.stroke();
    circ(ctx, x2 + 34, y + 42, 15);
    ctx.fillStyle = rgba(pal.brand, 0.9);
    ctx.fill();
    txt(ctx, String(i + 1), x2 + 34, y + 49, font(FONT.ui, 17, 700), '#0b090b', 'center');
    para(ctx, x, x2 + 64, y + 36, W - 120 - x2 - 84, font(FONT.ui, 21, 450), pal.ink, 28, 1, 2);
    ctx.restore();
  });
  // what each phase contributed, as a rail along the bottom
  const parts: { n: number; text: string }[] = pl.contributions || [];
  if (parts.length) {
    const seg = (W - 240) / parts.length;
    parts.forEach((c, i) => {
      const a = tw(t, D * 0.72 + i * 0.18, 0.5);
      const x = 120 + i * seg;
      label(ctx, `Phase ${c.n}`, x, 888, pal.brand, 14, a);
      fitPara(ctx, c.text, x, 920, seg - 24, FONT.ui, 400, 18, 3, rgba(pal.ink, 0.78), a, 15);
    });
  }
  const gate = (pl.approvals || [])[0];
  if (gate) label(ctx, `Approval · ${gate}`, 120, H - 46, rgba(pal.ink, 0.7), 13, tw(t, D * 0.5, 0.6));
};

// ===================================================================== NEBULA: what we bring

/** NEBULA palette (frontend/tailwind.config.js · nebula.*), used for NEBULA's own scenes */
const NB = { teal: '#335a64', sage: '#bdd1cf', warm: '#c9c1be', grey: '#9ca4a6', slate: '#686779', blush: '#c7a699', wine: '#592d58', plum: '#3f1932', crimson: '#7a232e', rust: '#a63826' };

/**
 * The official NEBULA logo (frontend/public/nebula-logo.png) drawn exactly as supplied: natural aspect ratio,
 * no recolouring, cropping or filters. It carries its own white ground, so it sits on a matching white plate.
 * (cx, cy) is the centre; h the logo height. Returns the drawn width.
 */
export function nebulaLogo(ctx: Ctx, img: HTMLImageElement | null | undefined, cx: number, cy: number, h: number, a = 1) {
  if (!img || a <= 0.001 || !img.naturalWidth) return 0;
  const w = (img.naturalWidth / img.naturalHeight) * h;
  const padX = h * 0.28;
  const padY = h * 0.2;
  const draw = (c: Ctx) => {
    rr(c, cx - w / 2 - padX, cy - h / 2 - padY, w + padX * 2, h + padY * 2, h * 0.22);
    c.fillStyle = '#ffffff';
    c.fill();
    c.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  };
  ctx.save();
  ctx.globalAlpha *= clamp(a);
  draw(ctx);
  // redrawn after the film's vignette and grain so the logo is never darkened or textured (renderer.ts)
  CLEAN_MARKS.push({ m: ctx.getTransform(), alpha: ctx.globalAlpha, draw });
  ctx.restore();
  return w + padX * 2;
}

/** marks (the NEBULA logo) re-drawn untouched after post-processing; see renderFilmFrame */
export const CLEAN_MARKS: { m: DOMMatrix; alpha: number; draw: (c: Ctx) => void }[] = [];

const nebula_brings: Renderer = (s) => {
  const { ctx, t, D, assets } = s;
  const pl = s.scene.payload;
  stageBackdrop(s, 'hero', 1, '#0e0b0c', NB.teal, 0.88, { kx: 0.18, ky: 0.2, keyA: 0.2 });
  glow(ctx, W * 0.86, H * 0.9, 520, NB.wine, 0.12);
  // logo + kicker
  const la = tw(t, 0.15, 0.8, E.outCubic);
  const lw = nebulaLogo(ctx, assets.nebulaLogo, 120 + 150, 150 + (1 - la) * 16, 76, la);
  if (!lw) txt(ctx, 'Nebula KnowLab', 120, 170, font(FONT.display, 44, 600), NB.warm, 'left', la);
  label(ctx, `What NEBULA brings${pl.sector ? '  ·  ' + pl.sector : ''}`, 120, 262, NB.blush, 17, tw(t, 0.5, 0.6));
  // two-tone headline from the site: "Software built around your business"
  const words = ['Software', 'built', 'around', 'your', 'business.'];
  kin(ctx, words.join(' '), 120, 330, t, { size: 56, t0: 0.6, weight: 650, fill: (i: number) => (i >= 19 ? NB.blush : '#ece6e1') });
  if (pl.intro) para(ctx, pl.intro, 120, 384, 1240, font(FONT.ui, 25, 400), rgba(NB.warm, 0.78), 34, tw(t, 1.3, 0.8), 2);

  // proposed solution areas (site's own titles/descriptions), linked to documented operations when traceable
  const sols: { title: string; description: string; alongside?: string | null; label?: string }[] = (pl.solutions || []).slice(0, 3);
  const cw = 540;
  const gap = 30;
  const x0 = 120;
  const y0 = pl.card_label ? 444 : 486;
  const ch = pl.card_label ? 372 : 214;
  const sol0 = s.at(/a first conversation|nebula typically builds|how nebula would approach/, Math.min(3.0, D * 0.22));
  let solAt = sol0 - 0.6;
  sols.forEach((so, i) => {
    const said = s.at(so.title, -1);
    solAt = said >= 0 ? said - 0.2 : solAt + Math.min(1.1, D * 0.07);
    const a = tw(t, solAt, 0.7, E.outExpo);
    if (a <= 0) return;
    const x = x0 + i * (cw + gap);
    const y = y0 + (1 - a) * 26;
    ctx.save();
    ctx.globalAlpha *= a;
    rr(ctx, x, y, cw, ch, 18);
    ctx.fillStyle = rgba('#16110f', 0.86);
    ctx.fill();
    ctx.strokeStyle = rgba(NB.blush, 0.32);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = NB.teal;
    ctx.fillRect(x, y + 18, 4, ch - 36);
    // eyebrow: the challenge number and the NEBULA service, kept inside its own card
    const eyebrow = so.label ? `${pl.card_label || 'NEBULA service'} · ${so.label}` : 'Proposed · NEBULA solution area';
    label(ctx, so.label ? `${pl.card_label || 'NEBULA service'}  ·  ${i + 1} of ${sols.length}` : eyebrow, x + 30, y + 40, rgba(NB.blush, 0.9), 14, 1, 'left', 0.22, cw - 60);
    const tt = fitWrap(ctx, so.title, FONT.display, 650, 29, cw - 60, 2, 23, 1.18);
    tt.lines.forEach((l, k) => txt(ctx, l, x + 30, y + 80 + k * tt.lh, tt.f, '#f1ece7'));
    let dy = y + 80 + (tt.lines.length - 1) * tt.lh + 22;
    if (so.label) {
      // the offer, as a quiet line under the title
      const off = fitWrap(ctx, so.label, FONT.ui, 600, 17, cw - 60, 2, 14, 1.3);
      off.lines.forEach((l, k) => txt(ctx, l, x + 30, dy + 12 + k * off.lh, off.f, rgba(NB.sage, 0.9)));
      dy += off.lines.length * off.lh + 8;
    }
    const room = Math.max(2, Math.floor((y + ch - 22 - dy - 12) / 26));
    fitPara(ctx, so.description, x + 30, dy + 22, cw - 60, FONT.ui, 400, 21, room, rgba(NB.warm, 0.85), 1, 16);
    if (so.alongside) label(ctx, `↳ alongside your ${so.alongside}`, x + 30, y + ch - 22, rgba(NB.sage, 0.85), 14);
    ctx.restore();
  });

  // how NEBULA delivers: the site's four steps
  const steps: { title: string; text: string }[] = (pl.steps || []).slice(0, 4);
  if (steps.length) {
    const ry = pl.card_label ? 880 : 812;
    const rx0 = 150;
    const rx1 = W - 150;
    // the rail lights step by step as the narrator says each one
    const rail0 = s.at(/we discover it together/, D * 0.52);
    const stepAt = [
      rail0,
      s.at(/lay the foundation/, rail0 + 0.45),
      s.at(/build it with your team/, rail0 + 0.9),
      s.at(/(and )?your team owns it/, rail0 + 1.35),
    ];
    const ra = lerp(0, 0.25, tw(t, stepAt[0], 0.5)) + 0.25 * tw(t, stepAt[1], 0.5) + 0.25 * tw(t, stepAt[2], 0.5) + 0.25 * tw(t, stepAt[3], 0.5);
    ctx.save();
    ctx.globalAlpha *= tw(t, rail0 - 0.3, 0.5);
    ctx.strokeStyle = rgba(NB.grey, 0.3);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rx0, ry);
    ctx.lineTo(rx1, ry);
    ctx.stroke();
    ctx.strokeStyle = NB.blush;
    ctx.beginPath();
    ctx.moveTo(rx0, ry);
    ctx.lineTo(lerp(rx0, rx1, ra), ry);
    ctx.stroke();
    ctx.restore();
    const seg = (rx1 - rx0) / steps.length;
    steps.forEach((st, i) => {
      const x = rx0 + i * seg;
      const a = tw(t, stepAt[i] ?? rail0 + i * 0.45, 0.5);
      ctx.save();
      ctx.globalAlpha *= clamp(a);
      circ(ctx, x, ry, 9);
      ctx.fillStyle = a > 0.5 ? NB.blush : rgba(NB.grey, 0.6);
      ctx.fill();
      ctx.restore();
      label(ctx, `${i + 1} of 4`, x + 22, ry - 18, rgba(NB.grey, 0.9), 14, a);
      txt(ctx, st.title, x, ry + 44, font(FONT.display, 25, 600), '#f1ece7', 'left', a);
      fitPara(ctx, st.text, x, ry + 74, seg - 40, FONT.ui, 400, 18, 2, rgba(NB.warm, 0.72), a, 15);
    });
  }
  label(ctx, pl.source || 'Nebula KnowLab · official site', 120, H - 46, rgba(NB.grey, 0.7), 13, tw(t, 1.5, 0.6));
};

// ===================================================================== 05 ECI enters

const eci_enters: Renderer = (s) => {
  const { ctx, t, D, pal, plan, assets } = s;
  const pl = s.scene.payload;
  stageBackdrop(s, 'establish', 1, mix(pal.bg, '#000000', 0.2), pal.brand, 0.84, { kx: 0.5, ky: 0.5, keyA: 0.18 });
  const frags: string[] = (pl.fragments || []).slice(0, 6);
  const cx = W / 2;
  const cy = 470;
  const leave = tw(t, s.at(/an organisation internal|an organisation-internal/, Math.min(5.2, D * 0.38)) - 0.6, 0.8, E.io);
  frags.forEach((name, i) => {
    const left = i % 2 === 0;
    const a = tw(t, 0.4 + i * 0.22, 0.8, E.outCubic) * (1 - leave);
    if (a <= 0) return;
    const y = 340 + Math.floor(i / 2) * 130;
    const x = left ? 520 : W - 520;
    ctx.save();
    ctx.globalAlpha *= a;
    txt(ctx, name, x + (left ? -1 : 1) * (1 - a) * 18, y, font(FONT.display, fitSize(ctx, name, FONT.display, 500, 30, 400, 20), 500), rgba(pal.ink, 0.85), left ? 'right' : 'left');
    ctx.strokeStyle = rgba(pal.brand, 0.5);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + (left ? 24 : -24), y - 10);
    ctx.lineTo(x + (left ? 24 : -24) + (left ? 1 : -1) * 210 * a, y - 10);
    ctx.stroke();
    ctx.restore();
  });
  const coreA = tw(t, Math.min(1.4, D * 0.14), 1.0, E.outCubic);
  // hold the ECI + NEBULA introduction for ~3 s before the workbench opens
  const openAt = s.at(/an organisation internal|an organisation-internal/, Math.min(5.2, D * 0.38));
  const open = tw(t, openAt, 1.1, E.outExpo);
  if (open < 1) {
    eciMark(ctx, cx, cy, 120 * clamp(coreA), pal, t, clamp(coreA) * (1 - open), true);
    // ECI is introduced as Nebula KnowLab's product, with the original NEBULA logo
    const na = clamp(coreA) * (1 - open);
    nebulaLogo(ctx, assets.nebulaLogo, cx, 150, 62, na);
    label(ctx, pl.by || 'A Nebula KnowLab product', cx, 232, rgba(pal.ink, 0.75), 16, na, 'center');
    label(ctx, 'Enterprise Chat Interface', cx, cy + 280, rgba(pal.ink, 0.8), 22, clamp(coreA) * (1 - open), 'center');
    txt(ctx, 'An organisation-internal AI workbench', cx, cy + 330, font(FONT.eci, 26, 500), rgba(pal.ink, 0.7), 'center', clamp(coreA) * (1 - open));
    glow(ctx, cx, cy, 400 * coreA, pal.brand, 0.25 * (1 - open));
  }
  if (open > 0) {
    const ww = lerp(240, 1460, open);
    const hh = lerp(140, 840, open);
    const wx = cx - ww / 2 - 110 * open;
    const wy = lerp(cy - 70, 132, open);
    if (open > 0.92) {
      // the genuine ECI workbench, opening on its welcome screen
      const wc = wbc(plan);
      const tOpen = openAt + 1.0;
      // ECI stays signed as a Nebula KnowLab product while the workbench is open
      const la = tw(t, tOpen, 0.6);
      const lw = nebulaLogo(ctx, assets.nebulaLogo, W / 2 - 120, 94, 30, la);
      if (lw) label(ctx, pl.by || 'A Nebula KnowLab product', W / 2 - 120 + lw / 2 + 18, 100, rgba(pal.ink, 0.7), 14, la);
      const c = appWindow(ctx, { x: wx, y: wy, w: ww, h: hh, company: plan.company.name, pal, nav: 'New chat', recents: wc.recents });
      welcomeScreen(ctx, c, { t, t0: tOpen, skills: wc.skills, context: ctxLine(plan) });
      // Neb steps in beside the workbench, greets the team once, then stands at ease
      const walk = tw(t, tOpen + 0.6, 1.2, E.outCubic);
      const mx = lerp(1750, 1690, walk);
      const waving = t > tOpen + 2.2 && t < tOpen + 5.4;
      const say = t > tOpen + 2.3;
      mascot(ctx, waving ? 'wave' : 'idle', mx, 1000, 270, {
        t,
        a: walk,
        say: say ? (plan.company.name.length <= 22 && plan.company.name !== 'Your organisation' ? `Hello, ${plan.company.name} team! I'm your guide to ECI.` : "Hello! I'm Neb, your guide to ECI.") : undefined,
        sayA: tw(t, tOpen + 2.3, 0.4),
        sayW: 300,
        above: true,
      });
    } else {
      ctx.save();
      ctx.globalAlpha = open;
      rr(ctx, wx, wy, ww, hh, 20);
      ctx.fillStyle = ECI.bg;
      ctx.fill();
      ctx.restore();
    }
  }
};

// ===================================================================== phase 0

const phase0_immersion: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  stageBackdrop(s, 'people', 0, pal.bg, pal.brand, 0.8, { kx: 0.75, ky: 0.2 });
  phaseHeader(s, 0);
  const roles: string[] = (pl.roles || []).slice(0, 5);
  const tasks: string[] = pl.tasks || [];
  const bx = 120;
  const by = 380;
  const bw = 1180;
  const rowH = 104;
  const colX = [bx + 250, bx + 640, bx + 820, bx + 1000];
  const ba = tw(t, 0.6, 0.8);
  ctx.save();
  ctx.globalAlpha = ba;
  rr(ctx, bx, by, bw, 60 + roles.length * rowH, 16);
  ctx.fillStyle = rgba('#0b090b', 0.6);
  ctx.fill();
  ctx.strokeStyle = rgba(pal.ink, 0.12);
  ctx.stroke();
  ['Role', 'Task', 'How often', 'Time spent', 'Where AI fits'].forEach((h, i) => label(ctx, h, i ? colX[i - 1] : bx + 28, by + 38, rgba(pal.ink, 0.6), 14));
  ctx.restore();
  roles.forEach((role, i) => {
    const y = by + 60 + i * rowH;
    const ra = tw(t, 1.0 + i * 0.3, 0.5);
    ctx.save();
    ctx.globalAlpha = ra;
    ctx.strokeStyle = rgba(pal.ink, 0.07);
    ctx.beginPath();
    ctx.moveTo(bx + 20, y);
    ctx.lineTo(bx + bw - 20, y);
    ctx.stroke();
    icon(ctx, iconFor(role), bx + 46, y + rowH / 2, 26, rgba(pal.brand, 0.9), 1.6);
    para(ctx, role, bx + 78, y + rowH / 2 + 7, 170, font(FONT.ui, 21, 550), pal.ink, 26, 1, 2);
    ctx.restore();
    const ca = tw(t, 1.6 + i * 0.45, 0.5, E.outBack);
    if (ca > 0) {
      const task = tasks[i] || 'Mapped together in the session';
      ctx.save();
      ctx.globalAlpha = clamp(ca);
      ctx.translate(colX[0], y + 14);
      ctx.rotate((i % 2 ? 1 : -1) * 0.012);
      rr(ctx, 0, 0, 360, rowH - 28, 10);
      ctx.fillStyle = mix(pal.bg, '#c7a699', 0.12);
      ctx.fill();
      para(ctx, task, 16, 30, 330, font(FONT.ui, 18, 450), rgba(pal.ink, 0.92), 23, 1, 2);
      ctx.restore();
      // how often / time spent are measured live in the immersion: open fields, never invented values
      const fa = tw(t, 1.9 + i * 0.45, 0.6);
      [colX[1], colX[2]].forEach((cx2) => {
        ctx.save();
        ctx.globalAlpha = fa;
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = rgba(pal.ink, 0.3);
        rr(ctx, cx2, y + rowH / 2 - 18, 150, 36, 8);
        ctx.stroke();
        ctx.restore();
        label(ctx, 'in session', cx2 + 75, y + rowH / 2 + 5, rgba(pal.ink, 0.45), 12, fa, 'center');
      });
      const fit = tw(t, D * 0.45 + i * 0.2, 0.5);
      circ(ctx, colX[3] + 40, y + rowH / 2, 12);
      ctx.strokeStyle = rgba(pal.brand, 0.7 * fa);
      ctx.lineWidth = 2;
      ctx.stroke();
      if (fit > 0) {
        glow(ctx, colX[3] + 40, y + rowH / 2, 40, pal.brand, 0.5 * fit);
        circ(ctx, colX[3] + 40, y + rowH / 2, 7 * fit);
        ctx.fillStyle = pal.brand;
        ctx.fill();
      }
    }
  });
  if (!pl.roles_are_company) label(ctx, 'Typical roles  ·  confirmed with your team during the immersion', bx, by + 60 + roles.length * rowH + 26, rgba(pal.ink, 0.55), 14, tw(t, 2.4, 0.6));
  // baseline ruler
  const ry = 1020;
  const rp = tw(t, D * 0.5, 1.4, E.io);
  ctx.save();
  ctx.strokeStyle = rgba(pal.brand, 0.9);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bx, ry);
  ctx.lineTo(bx + 1680 * rp, ry);
  ctx.stroke();
  for (let k = 0; k <= 40; k++) {
    if (k / 40 > rp) break;
    ctx.beginPath();
    ctx.moveTo(bx + k * 42, ry);
    ctx.lineTo(bx + k * 42, ry - (k % 5 ? 8 : 18));
    ctx.stroke();
  }
  ctx.restore();
  label(ctx, 'ROI baseline  ·  set from your own Phase 0 data', bx, ry + 32, pal.brand, 16, tw(t, D * 0.5 + 0.8, 0.6));
  chip(ctx, '8-hour immersion', 1300, 352, { fill: rgba(pal.brand, 0.14), stroke: rgba(pal.brand, 0.5), text: pal.ink, size: 16, alpha: tw(t, s.at(/eight[- ]hour/, D * 0.55), 0.6), align: 'right' });
  exampleCard(s, 1360, 380, 440, exampleAt(s, Math.min(2.6, D * 0.3)), 'Goal in focus');
  // the guide listens in on the immersion and nods as the fits are found
  const nod = t > D * 0.45 && t < D * 0.45 + 1.8;
  mascot(ctx, nod ? 'yes' : 'idle', 1700, 965, 220, { t, a: tw(t, 1.2, 0.6), say: nod ? 'Your goals first.' : undefined, sayA: tw(t, D * 0.45, 0.3) });
};

// ===================================================================== phase 1

const phase1_foundation: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  stageBackdrop(s, 'data', 0, pal.bg, pal.brand, 0.8, { kx: 0.5, ky: 0.85, keyA: 0.14 });
  phaseHeader(s, 1);
  const recs: string[] = (pl.records || []).slice(0, 6);
  const sx = 600;
  const sy = 470;
  const sw = 1200;
  const rowH = 62;
  // slab
  const slabA = tw(t, 0.4, 0.8);
  ctx.save();
  ctx.globalAlpha = slabA;
  rr(ctx, sx, sy, sw, 70 + recs.length * rowH, 14);
  ctx.fillStyle = rgba('#0b090b', 0.7);
  ctx.fill();
  ctx.strokeStyle = rgba(pal.brand, 0.35);
  ctx.stroke();
  ['Record', 'Source', 'Owner', 'Target state'].forEach((h, i) => label(ctx, h, sx + 30 + [0, 420, 700, 920][i], sy + 42, rgba(pal.ink, 0.55), 14));
  ctx.restore();
  recs.forEach((rec, i) => {
    const t0 = 0.9 + i * 0.45;
    const fall = tw(t, t0, 0.7, E.outCubic);
    const land = sy + 70 + i * rowH;
    if (fall < 1) {
      if (t < t0 - 0.3) return;
      ctx.save();
      ctx.globalAlpha *= fall;
      ctx.translate(sx + 30, land + 24 + (1 - fall) * 20);
      rr(ctx, 0, -26, 320, 52, 10);
      ctx.fillStyle = mix(pal.bg, '#ffffff', 0.12);
      ctx.fill();
      icon(ctx, 'doc', 26, 0, 22, rgba(pal.ink, 0.75), 1.5);
      txt(ctx, rec, 52, 8, font(FONT.ui, 21, 500), pal.ink);
      ctx.restore();
    } else {
      const a = tw(t, t0 + 1.0, 0.4);
      icon(ctx, 'doc', sx + 42, land + 24, 22, rgba(pal.brand, 0.9), 1.5);
      txt(ctx, rec, sx + 70, land + 32, font(FONT.ui, 22, 550), pal.ink);
      // Framework target state, not a claim about the company's current systems.
      txt(ctx, 'To connect', sx + 450, land + 32, font(FONT.ui, 20, 400), rgba(pal.ink, 0.65), 'left', a);
      txt(ctx, 'To assign', sx + 730, land + 32, font(FONT.ui, 20, 400), rgba(pal.ink, 0.65), 'left', a);
      icon(ctx, 'check', sx + 962, land + 24, 22, rgba('#bdd1cf', a * 0.6), 2);
      txt(ctx, 'One trusted source', sx + 986, land + 32, font(FONT.ui, 20, 550), rgba('#bdd1cf', 0.85 * a), 'left', a);
      ctx.strokeStyle = rgba(pal.ink, 0.06);
      ctx.beginPath();
      ctx.moveTo(sx + 20, land + rowH - 2);
      ctx.lineTo(sx + sw - 20, land + rowH - 2);
      ctx.stroke();
    }
  });
  // guardrails
  const ga = tw(t, D * 0.55, 0.9, E.outExpo);
  ['Access control', 'Data governance', 'One trusted source'].forEach((g, i) => {
    const y = sy - 44 - i * 0;
    const x = sx + i * 330;
    chip(ctx, g, x + (1 - ga) * -80, y, { fill: rgba(pal.brand, 0.12), stroke: rgba(pal.brand, 0.5), text: pal.ink, size: 19, alpha: ga, dot: pal.brand });
  });
  label(ctx, pl.records_label || 'Typical records', sx, sy + 70 + recs.length * rowH + 40, rgba(pal.ink, 0.55), 14, tw(t, 2, 0.6));
  exampleCard(s, 120, 470, 420, exampleAt(s, Math.min(2.4, D * 0.3)));
  // the guide points the records into place
  mascot(ctx, t > 1.0 && t < D * 0.6 ? 'point' : 'idle', 330, 1000, 200, { t, flip: true, a: tw(t, 0.8, 0.6) });
};

// ===================================================================== phase 2

const phase2_knowledge: Renderer = (s) => {
  const { ctx, t, D, pal, plan } = s;
  const pl = s.scene.payload;
  atmosphere(ctx, mix(pal.bg, '#000000', 0.15), pal.brand, t, { kx: 0.3, ky: 0.5, keyA: 0.12 });
  const doc = pl.document || { kind: 'policy', title: 'Process document', subject: 'Your work', sections: ['Purpose', 'Scope', 'Steps', 'Owners', 'Review'] };
  const dx = 170;
  const dy = 120;
  const dw = 640;
  const dh = 860;
  const da = tw(t, 0.1, 0.9, E.outExpo);
  ctx.save();
  ctx.globalAlpha = da;
  ctx.translate(dx + dw / 2, dy + dh / 2);
  ctx.transform(1, -0.02, 0.03, 1, 0, 0);
  ctx.scale(lerp(0.94, 1, da), lerp(0.94, 1, da));
  ctx.translate(-dw / 2, -dh / 2);
  const heads = sampleDoc(ctx, doc, 0, 0, dw, dh, pal, t, plan.company.name);
  // scan line
  const sp = tw(t, 0.9, Math.min(2.6, D * 0.3), E.io);
  if (sp > 0 && sp < 1) {
    const sy = 80 + sp * (dh - 120);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = rgba(pal.brand, 0.18);
    ctx.fillRect(0, 80, dw, sy - 80);
    ctx.restore();
    neon(ctx, () => {
      ctx.beginPath();
      ctx.moveTo(-20, sy);
      ctx.lineTo(dw + 20, sy);
    }, pal.brand, 2.5, 1);
  }
  ctx.restore();
  // callouts
  const calls: string[] = (pl.callouts || []).slice(0, 4);
  const t0 = Math.min(2.6, D * 0.3);
  const step = Math.min(1.1, (D * 0.5) / Math.max(1, calls.length));
  calls.forEach((c, i) => {
    const hy = heads[Math.min(heads.length - 1, i + (i >= 2 ? 1 : 0))] ?? 200 + i * 150;
    const anchor: Pt = [dx + dw - 40, dy + hy - 6];
    const box: Pt = [1010, 488 + i * 134];
    callout(ctx, anchor, box, c, i === 0 ? `Indexed  ·  linked to ${doc.subject}`.slice(0, 48) : 'Indexed  ·  searchable  ·  cited', pal, tw(t, t0 + i * step, 1.1, E.linear), 760);
  });
  // ECI's own tool step: reading the document (file name is a sample)
  const fileName = `${doc.title} · ${doc.subject}`.replace(/\s+/g, ' ');
  const readT0 = 0.9;
  const readDur = Math.min(2.6, D * 0.3);
  toolSteps(ctx, [{ verb: 'Reading', done: 'Read', summary: fileName + '.pdf', t0: readT0, dur: readDur }], 980, 362, 820, t);
  // the guide thinks while ECI reads, and nods once the knowledge is indexed
  const readDone = t > readT0 + readDur + 0.3;
  mascot(ctx, readDone ? (t < readT0 + readDur + 2.2 ? 'yes' : 'idle') : 'thinking', 900, 1004, 150, { t, a: tw(t, 0.6, 0.6) });
  // header on the right
  const { ctx: c2 } = s;
  const n = 2;
  label(c2, `Phase ${n}  ·  ${pl.short}`, 980, 150, pal.brand, 18, tw(t, 0.05, 0.6));
  const ttl = pl.title || 'Create a knowledge layer';
  kin(c2, ttl, 980, 214, t, { size: fitSize(c2, ttl, FONT.display, 650, 56, 800, 34), t0: 0.15, fill: pal.ink, weight: 650 });
  fitPara(c2, pl.line || '', 980, 262, 820, FONT.ui, 400, 23, 3, rgba(pal.ink, 0.66), tw(t, 0.6, 0.6), 18);
  evidenceTag(ctx, pl.cls || 'ILLUSTRATIVE', pl.tag || 'Illustrative', 1800, 950, pal, tw(t, 1.5, 0.6), 'right');
  label(ctx, 'Sample document  ·  for demonstration', 980, 1010, rgba(pal.ink, 0.55), 14, tw(t, 1.5, 0.6));
};

// ===================================================================== phase 3

const phase3_assistant: Renderer = (s) => {
  const { ctx, t, D, pal, plan } = s;
  const pl = s.scene.payload;
  const wc = wbc(plan);
  if (plan.template === 'master') tunnel(ctx, t, Math.max(0, plan.scenes.indexOf(s.scene)), pal, { speed: 0.5, a: 0.7 });
  else atmosphere(ctx, pal.bg, pal.brand, t, { kx: 0.6, ky: 0.2, keyA: 0.1 });
  label(ctx, `Phase 3  ·  ${pl.short}  —  ${pl.title || ''}`, W / 2, 116, pal.brand, 18, tw(t, 0, 0.5), 'center');
  const win = appWindow(ctx, {
    x: 80, y: 140, w: 1620, h: 836, company: plan.company.name, pal, alpha: tw(t, 0.1, 0.6),
    nav: undefined, recents: [pl.question || wc.recents[0], ...wc.recents.slice(1)], recentOn: 0,
  });
  const chatX = win.x;
  const chatW = 760;
  const q: string = pl.question || 'Where is the latest version of this document?';
  const sent = Math.min(2.1, D * 0.2);
  const compY = win.y + win.h - 122;
  if (t < sent) {
    composer(ctx, chatX, compY, chatW, { text: typed(q, t, 0.6, 45), caret: true, t, a: tw(t, 0.2, 0.4) });
    return;
  }
  composer(ctx, chatX, compY, chatW, { t });
  let y = win.y + 4;
  y += userMessage(ctx, q, chatX, y, chatW, tw(t, sent, 0.35)) + 18;
  // ECI tool steps: search the folders, read the file
  const steps: Step[] = [
    { verb: 'Searching', done: 'Searched', summary: `My Folders / ${wc.folders[1] || wc.folders[0]}`, t0: sent + 0.3, dur: 0.9 },
    { verb: 'Reading', done: 'Read', summary: wc.file.name, t0: sent + 1.2, dur: 1.0 },
  ];
  y += toolSteps(ctx, steps, chatX, y, chatW, t) + 14;
  const ans0 = sent + 2.4;
  if (t < ans0) workingIndicator(ctx, chatX + 6, y + 24, t, tw(t, sent + 0.4, 0.3));
  else {
    const ah = assistantText(ctx, pl.answer || '', chatX, y + 22, chatW, t, ans0, 21, 70);
    y += ah + 20;
    const srcT = ans0 + (pl.answer || '').length / 70 + 0.2;
    let sx = chatX + 44;
    (pl.sources || []).slice(0, 2).forEach((src: string, i: number) => {
      const r2 = eciSourceChip(ctx, src, sx, y + 6, tw(t, srcT + i * 0.25, 0.4));
      sx += r2.w + 10;
    });
    y += 52;
    const actT = srcT + 0.8;
    const press = tw(t, actT + 1.4, 0.3);
    captureSkillAction(ctx, chatX + 44, y + 8, tw(t, actT, 0.5), press);
    label(ctx, 'You decide  ·  the assistant drafts, a person acts', chatX + 44, y + 56, rgba(ECI.muted, 1), 15, tw(t, actT + 0.3, 0.5));
    // captured: a toast in ECI style
    const toastA = tw(t, actT + 1.7, 0.4, E.outBack);
    if (toastA > 0) {
      const tx = chatX + 44;
      const ty = y + 76;
      ctx.save();
      ctx.globalAlpha *= clamp(toastA);
      const ts = `Saved to My Skills  ·  ${wc.captured}`;
      const tf = font(FONT.eci, 19, 650);
      rr(ctx, tx, ty, Math.min(chatW - 44, mw(ctx, ts, tf) + 44), 52, 14);
      ctx.fillStyle = ECI.secondary;
      ctx.fill();
      txt(ctx, ts, tx + 22, ty + 33, tf, '#ffffff');
      ctx.restore();
    }
  }
  // right column: the result file + the source it cites
  const px = chatX + chatW + 44;
  const pw = win.x + win.w - px;
  fileCard(ctx, wc.file, px, win.y + 4, pw, tw(t, ans0 + 0.4, 0.6, E.outCubic));
  const pa = tw(t, ans0 + 0.8, 0.8);
  if (pa > 0) {
    ctx.save();
    ctx.globalAlpha = pa;
    const sc = Math.min(0.56, (pw - 140) / 640);
    ctx.translate(px, win.y + 252);
    ctx.scale(sc, sc);
    const src0 = (pl.sources || ['Document'])[0];
    const doc = { kind: 'policy', title: src0.split(' · ')[0], subject: src0.split(' · ')[1] || plan.company.name, sections: ['Overview', 'Details', 'Notes', 'References'] };
    const heads = sampleDoc(ctx, doc, 0, 0, 640, 760, pal, t, plan.company.name);
    const hy = heads[1] ?? 300;
    ctx.fillStyle = rgba(ECI.amb2, 0.3 + 0.1 * Math.sin(t * 3));
    ctx.fillRect(20, hy - 26, 600, 110);
    ctx.restore();
    label(ctx, 'Cited source  ·  sample', px, win.y + 240, rgba(ECI.muted, 1), 14, pa);
  }
  // the guide: thinks while ECI works, nods at the answer, acknowledges when the skill is captured
  const srcEnd = ans0 + (pl.answer || '').length / 70 + 1.0;
  const captured = t > srcEnd + 1.6;
  const pose = t < ans0 ? 'thinking' : captured ? 'success' : t < ans0 + 1.6 ? 'yes' : 'idle';
  mascot(ctx, pose, win.x + win.w + 112, win.y + win.h + 10, 190, { t, say: captured ? 'Skill saved for the whole team.' : undefined, sayA: tw(t, srcEnd + 1.6, 0.3), sayW: 170, above: true });
  const ex: string[] = pl.examples || [];
  if (ex.length) {
    const a = tw(t, exampleAt(s, D * 0.55), 0.6);
    txt(ctx, `For ${plan.company.name}:  ` + ex[0], 150, 1018, font(FONT.ui, 20, 450), rgba(pal.ink, 0.7), 'left', a);
  }
};

// ===================================================================== phase 4

const phase4_agents: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  stageBackdrop(s, 'process', 1, pal.bg, pal.brand, 0.82, { kx: 0.66, ky: 0.45 });
  phaseHeader(s, 4);
  const steps: string[] = (pl.steps || []).slice(0, 4);
  const systems: string[] = (pl.systems || []).slice(0, 4);
  const nodes = [...steps, pl.gate || 'Approval', 'Done'];
  const x0 = 250;
  const x1 = 1740;
  const ry = 600;
  const xs = nodes.map((_, i) => lerp(x0, x1, i / (nodes.length - 1)));
  const gateI = steps.length;
  // system lanes
  systems.forEach((sys, i) => {
    const y = 790 + i * 70;
    const a = tw(t, 0.4 + i * 0.1, 0.6);
    ctx.fillStyle = rgba('#ffffff', 0.035 * a);
    ctx.fillRect(x0 - 60, y - 28, x1 - x0 + 120, 56);
    label(ctx, sys, x0 - 40, y + 6, rgba(pal.ink, 0.6), 15, a);
  });
  // timeline
  const tGate = D * 0.55;
  const tStamp = D * 0.62;
  const prog = t < tGate ? clamp((t - 0.8) / (tGate - 0.8)) * (gateI / (nodes.length - 1)) : t < tStamp ? gateI / (nodes.length - 1) : lerp(gateI / (nodes.length - 1), 1, tw(t, tStamp + 0.2, 1.2, E.io));
  ctx.save();
  ctx.strokeStyle = rgba(pal.ink, 0.15);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0, ry);
  ctx.lineTo(x1, ry);
  ctx.stroke();
  ctx.restore();
  neon(ctx, () => {
    ctx.beginPath();
    ctx.moveTo(x0, ry);
    ctx.lineTo(lerp(x0, x1, prog), ry);
  }, pal.brand, 2.5, 1);
  glow(ctx, lerp(x0, x1, prog), ry, 60, pal.brand, 0.9);
  nodes.forEach((n, i) => {
    const x = xs[i];
    const done = prog >= i / (nodes.length - 1) - 0.001;
    const isGate = i === gateI;
    const a = tw(t, 0.3 + i * 0.12, 0.5);
    ctx.save();
    ctx.globalAlpha = a;
    if (isGate) {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = Math.PI / 6 + (k / 6) * Math.PI * 2;
        k ? ctx.lineTo(x + Math.cos(ang) * 54, ry + Math.sin(ang) * 54) : ctx.moveTo(x + Math.cos(ang) * 54, ry + Math.sin(ang) * 54);
      }
      ctx.closePath();
      ctx.fillStyle = rgba('#0b090b', 0.92);
      ctx.fill();
      ctx.strokeStyle = t >= tStamp ? '#bdd1cf' : '#c7a699';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      icon(ctx, 'user', x, ry, 34, t >= tStamp ? '#bdd1cf' : '#c7a699', 1.8);
    } else {
      circ(ctx, x, ry, 38);
      ctx.fillStyle = rgba('#0b090b', 0.9);
      ctx.fill();
      ctx.strokeStyle = done ? pal.brand : rgba(pal.ink, 0.25);
      ctx.lineWidth = 2;
      ctx.stroke();
      icon(ctx, i === nodes.length - 1 ? 'check' : 'gear', x, ry, 32, done ? pal.brand : rgba(pal.ink, 0.4), 1.7);
    }
    ctx.restore();
    const nw = fitWrap(ctx, n, FONT.ui, 550, 21, 262, 3, 16, 1.25);
    nw.lines.forEach((l, k) => txt(ctx, l, x, ry - 76 - (nw.lines.length - 1 - k) * nw.lh, nw.f, isGate ? '#c7a699' : pal.ink, 'center', a));
    // step touches a system lane
    if (!isGate && i < steps.length && done && systems.length) {
      const ly = 790 + (i % systems.length) * 70;
      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = rgba(pal.brand, 0.6);
      ctx.beginPath();
      ctx.moveTo(x, ry + 32);
      ctx.lineTo(x, ly);
      ctx.stroke();
      ctx.restore();
      glow(ctx, x, ly, 30, pal.brand, 0.8);
    }
  });
  // stamp
  if (t >= tStamp) {
    const sa = tw(t, tStamp, 0.35, E.outBack);
    ctx.save();
    ctx.translate(xs[gateI], ry - 194); // above the approver's label (up to three lines)
    ctx.rotate(-0.12);
    ctx.scale(lerp(2, 0.84, clamp(sa)), lerp(2, 0.84, clamp(sa)));
    ctx.globalAlpha = clamp(sa);
    rr(ctx, -110, -30, 220, 60, 8);
    ctx.strokeStyle = '#bdd1cf';
    ctx.lineWidth = 3;
    ctx.stroke();
    txt(ctx, 'APPROVED', 0, 12, font(FONT.display, 30, 700), '#bdd1cf', 'center');
    ctx.restore();
    label(ctx, 'A person signs off before the agent continues', xs[gateI], ry + 96, rgba(pal.ink, 0.7), 15, tw(t, tStamp + 0.4, 0.5), 'center');
  } else if (t >= tGate) {
    label(ctx, 'Waiting for approval', xs[gateI], ry + 96, '#c7a699', 15, 0.6 + 0.4 * Math.sin(t * 6), 'center');
  }
  exampleCard(s, 1300, 160, 500, exampleAt(s, Math.min(2.2, D * 0.25)));
  // the agent starts from the skill the team captured in the assistant phase
  const wc = wbc(s.plan);
  chip(ctx, `✦  Starts from the skill: ${wc.captured}`, 120, 400, { fill: rgba(ECI.secondary, 0.25), stroke: rgba('#c7a699', 0.6), text: pal.ink, size: 19, alpha: tw(t, 0.6, 0.5) });
  const ok = t >= tStamp;
  mascot(ctx, ok ? (t < tStamp + 2 ? 'yes' : 'idle') : t >= tGate ? 'thinking' : 'idle', 1800, 1004, 180, { t, a: tw(t, 0.8, 0.6) });
};

// ===================================================================== phase 5

const phase5_operations: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  stageBackdrop(s, 'establish', 0, mix(pal.bg, '#000000', 0.1), pal.brand, 0.84, { kx: 0.5, ky: 0.6, keyA: 0.1 });
  phaseHeader(s, 5);
  const lanes: string[] = (pl.lanes || []).slice(0, 4);
  const ly0 = 430;
  const lh = 124;
  const lx = 120;
  const lw = 1100;
  const r = rng(s.seed + 6);
  lanes.forEach((ln, i) => {
    const y = ly0 + i * lh;
    const a = tw(t, 0.4 + i * 0.15, 0.6);
    ctx.save();
    ctx.globalAlpha = a;
    rr(ctx, lx, y, lw, lh - 22, 12);
    ctx.fillStyle = rgba('#0b090b', 0.6);
    ctx.fill();
    ctx.strokeStyle = rgba(pal.ink, 0.08);
    ctx.stroke();
    icon(ctx, iconFor(ln), lx + 38, y + (lh - 22) / 2, 24, pal.brand, 1.6);
    const lt = fitWrap(ctx, ln, FONT.ui, 550, 21, 240, 2, 16, 1.2);
    lt.lines.forEach((l, k) => txt(ctx, l, lx + 70, y + (lh - 22) / 2 + 7 - ((lt.lines.length - 1) * lt.lh) / 2 + k * lt.lh, lt.f, pal.ink));
    ctx.restore();
    // work items flowing
    for (let k = 0; k < 9; k++) {
      const sp = 0.05 + r() * 0.04;
      const ph = (t * sp + k / 9 + i * 0.13) % 1;
      const x = lx + 320 + ph * (lw - 360);
      ctx.fillStyle = rgba(pal.ink, 0.35 * a);
      rr(ctx, x, y + (lh - 22) / 2 - 10, 34, 20, 5);
      ctx.fill();
    }
  });
  // two agents meet on a trade-off
  const meetT = exampleAt(s, D * 0.4);
  const ag = tw(t, 1.2, meetT - 1.2, E.io);
  const yA = lerp(ly0 + 40, ly0 + lh + 40, ag);
  const yB = lerp(ly0 + (lanes.length - 1) * lh + 40, ly0 + lh + 40, ag);
  const ax = lx + 760;
  [yA, yB].forEach((y, i) => {
    ctx.save();
    ctx.translate(ax + (i ? 26 : -26) * (1 - ag), y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = i ? pal.accent : pal.brand;
    ctx.fillRect(-10, -10, 20, 20);
    ctx.restore();
    glow(ctx, ax, y, 50, i ? pal.accent : pal.brand, 0.7);
  });
  label(ctx, 'Agents', ax, ly0 - 20, rgba(pal.ink, 0.5), 12, tw(t, 1.2, 0.5), 'center');
  // trade-off card
  const ca = tw(t, meetT, 0.8, E.outExpo);
  if (ca > 0) {
    const cx = 1290;
    const cy = 430;
    ctx.save();
    ctx.globalAlpha = ca;
    ctx.translate(0, (1 - ca) * 40);
    rr(ctx, cx, cy, 520, 450, 18);
    ctx.fillStyle = rgba('#0b090b', 0.88);
    ctx.fill();
    ctx.strokeStyle = rgba(pal.brand, 0.5);
    ctx.stroke();
    label(ctx, 'Trade-off surfaced', cx + 30, cy + 46, '#c7a699', 16);
    const ex: string[] = pl.examples || [];
    para(ctx, ex[0] || 'Two teams need the same capacity at the same time.', cx + 30, cy + 96, 460, font(FONT.ui, 23, 450), pal.ink, 31, 1, 4);
    ['Hold the current plan', 'Rebalance across teams'].forEach((o, i) => {
      const oy = cy + 250 + i * 56;
      rr(ctx, cx + 30, oy - 24, 440, 46, 10);
      ctx.fillStyle = rgba('#ffffff', 0.04);
      ctx.fill();
      ctx.strokeStyle = rgba(pal.ink, 0.12);
      ctx.stroke();
      txt(ctx, o, cx + 56, oy + 7, font(FONT.ui, 20, 450), rgba(pal.ink, 0.88));
    });
    ctx.restore();
    const da = tw(t, meetT + 1.6, 0.5, E.outBack);
    if (da > 0) {
      icon(ctx, 'check', cx + 470, cy + 281, 24, '#bdd1cf', 2.2);
      label(ctx, 'Decision  ·  made by a person', cx + 30, cy + 418, '#bdd1cf', 15, clamp(da));
    }
    evidenceTag(ctx, pl.cls || 'ILLUSTRATIVE', pl.tag || 'Illustrative', cx + 520, cy, pal, ca, 'right');
  }
  if (!pl.lanes_are_company) label(ctx, 'e.g. teams like these', lx, ly0 + lanes.length * lh + 20, rgba(pal.ink, 0.45), 12, tw(t, 1, 0.5));
};

// ===================================================================== phase 6

const phase6_simulation: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  atmosphere(ctx, mix(pal.bg, '#000000', 0.2), pal.primary, t, { kx: 0.35, ky: 0.55, keyA: 0.12 });
  // a place of the company's industry, as a survey-style twin
  const wa = tw(t, 0.2, 1.4);
  const tx0 = 80;
  const ty0 = 374;
  const twW = W * 0.56;
  const twH = H * 0.555;
  ctx.save();
  ctx.globalAlpha = wa;
  rr(ctx, tx0, ty0, twW, twH, 18);
  ctx.clip();
  ctx.fillStyle = '#0d1113';
  ctx.fillRect(tx0, ty0, twW, twH);
  const reel = s.assets.footage;
  const real = reel?.pick('establish', 0) || null;
  const built = tw(t, 1.0, Math.min(3.2, D * 0.25), E.io);
  if (drawn(s)) {
    worldPlate(s, 'real', 0.9 * (1 - built * 0.65), { build: 1, box: [tx0, ty0, twW, twH] });
    ctx.save();
    ctx.beginPath();
    ctx.rect(tx0, ty0, twW * built, twH);
    ctx.clip();
    ctx.fillStyle = rgba('#0d1113', 0.75);
    ctx.fillRect(tx0, ty0, twW, twH);
    worldPlate(s, 'wire', 1, { build: 1, box: [tx0, ty0, twW, twH] });
    ctx.restore();
    if (built > 0 && built < 1) {
      ctx.fillStyle = rgba(pal.primary, 0.8);
      ctx.fillRect(tx0 + twW * built - 1, ty0, 2, twH);
    }
  } else if (reel && reel.twin) {
    // the photograph gives way to its survey as the twin is built
    if (built < 1) reel.draw(ctx, real, t, D, { x: tx0, y: ty0, w: twW, h: twH, a: 0.75 });
    ctx.save();
    ctx.beginPath();
    ctx.rect(tx0, ty0, twW * built, twH);
    ctx.clip();
    reel.draw(ctx, reel.twin, t, D, { x: tx0, y: ty0, w: twW, h: twH });
    ctx.restore();
    if (built > 0 && built < 1) {
      ctx.fillStyle = rgba(pal.primary, 0.8);
      ctx.fillRect(tx0 + twW * built - 1, ty0, 2, twH);
    }
  }
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = wa;
  rr(ctx, tx0, ty0, twW, twH, 18);
  ctx.strokeStyle = rgba(pal.primary, 0.4);
  ctx.stroke();
  ctx.restore();
  label(ctx, `Digital twin  ·  ${pl.twin || 'operations'}`, 80, 356, rgba(pal.ink, 0.7), 15, wa);
  phaseHeader(s, 6, 120, 200);
  // scenario branches
  const ox = 1230;
  const oy = 580;
  const ends: [string, number][] = [['Current', 420], ['What-if A', 580], ['What-if B', 740]];
  const chosen = 2;
  const ba = tw(t, D * 0.25, 1.4, E.io);
  circ(ctx, ox, oy, 10);
  ctx.fillStyle = pal.primary;
  ctx.fill();
  ends.forEach(([name, ey], i) => {
    const pts = bez([ox, oy], [ox + 160, oy], [ox + 200, ey], [ox + 380, ey], 30);
    const sel = t > D * 0.62 && i === chosen;
    neon(ctx, () => trim(ctx, pts, 0, ba), sel ? pal.brand : pal.primary, sel ? 3 : 1.6, sel ? 1 : 0.6);
    if (ba > 0.95) {
      // unlabelled sparkline: the shape of an outcome, no invented values
      const sx = ox + 400;
      ctx.save();
      ctx.strokeStyle = rgba(sel ? pal.brand : pal.ink, sel ? 0.95 : 0.45);
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = 0; k <= 20; k++) {
        const u = k / 20;
        const yv = ey + Math.sin(u * 5 + i * 1.7) * 14 - u * (i - 0.5) * 26;
        k ? ctx.lineTo(sx + u * 160, yv) : ctx.moveTo(sx, yv);
      }
      ctx.stroke();
      ctx.restore();
      txt(ctx, name, sx, ey - 30, font(FONT.ui, 21, sel ? 650 : 450), sel ? pal.ink : rgba(pal.ink, 0.65));
      if (sel) chip(ctx, 'Chosen in the model first', sx, ey + 46, { fill: rgba(pal.brand, 0.14), stroke: rgba(pal.brand, 0.5), text: pal.ink, size: 14, alpha: tw(t, D * 0.62, 0.5) });
    }
  });
  if (pl.scenario) {
    const a = tw(t, exampleAt(s, D * 0.4), 0.8);
    const sc = fitWrap(ctx, pl.scenario, FONT.ui, 450, 21, 590, 3, 17, 1.3);
    const sh = 70 + sc.lines.length * sc.lh;
    rr(ctx, 1190, 1000 - sh, 640, sh, 14);
    ctx.fillStyle = rgba('#0b090b', 0.8 * a);
    ctx.fill();
    label(ctx, 'Scenario', 1216, 1000 - sh + 34, rgba(pal.ink, 0.55), 13, a);
    sc.lines.forEach((l, k) => txt(ctx, l, 1216, 1000 - sh + 68 + k * sc.lh, sc.f, pal.ink, 'left', a));
    evidenceTag(ctx, pl.cls || 'ILLUSTRATIVE', pl.tag || 'Illustrative', 1830, 1000 - sh, pal, a, 'right');
  }
  if (reel) reel.credits(ctx, pal, wa * 0.9);
};

// ===================================================================== merged path of phases

const phase_path: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  const phases: { n: number; short: string; title: string; line: string }[] = pl.phases || [];
  atmosphere(ctx, pal.bg, pal.brand, t, { kx: 0.8, ky: 0.15, keyA: 0.14 });
  label(ctx, 'The ECI path', 120, 160, pal.brand, 18, tw(t, 0, 0.5));
  kin(ctx, 'Each phase pays for the next', 120, 228, t, { size: 62, t0: 0.15, fill: pal.ink, weight: 650 });
  const path = bez([160, 900], [700, 880], [1100, 420], [1780, 300], 80);
  const pp = tw(t, 0.5, D * 0.75, E.io);
  ctx.save();
  ctx.strokeStyle = rgba(pal.ink, 0.12);
  ctx.lineWidth = 2;
  pathOf(ctx, path);
  ctx.stroke();
  ctx.restore();
  neon(ctx, () => trim(ctx, path, 0, pp), pal.brand, 2.5, 1);
  phases.forEach((ph, i) => {
    const u = (i + 0.5) / phases.length;
    const [x, y] = along(path, u);
    const on = pp >= u;
    const a = tw(t, 0.4 + i * 0.2, 0.5);
    glow(ctx, x, y, 80, pal.brand, (on ? 0.45 : 0.05) * a);
    circ(ctx, x, y, 34);
    ctx.fillStyle = rgba('#0b090b', 0.92 * a);
    ctx.fill();
    ctx.strokeStyle = on ? pal.brand : rgba(pal.ink, 0.3 * a);
    ctx.lineWidth = 2;
    ctx.stroke();
    txt(ctx, String(ph.n), x, y + 11, font(FONT.display, 30, 700), on ? pal.ink : rgba(pal.ink, 0.5), 'center', a);
    const above = i % 2 === 0;
    const ty = above ? y - 140 : y + 80;
    const ta = tw(t, 0.6 + (u * D * 0.75), 0.6);
    label(ctx, `Phase ${ph.n}  ·  ${ph.short}`, x - 160, ty, pal.brand, 15, ta);
    para(ctx, ph.line, x - 160, ty + 32, 330, font(FONT.ui, 20, 450), rgba(pal.ink, 0.85), 26, ta, 3);
  });
  label(ctx, 'ECI framework  ·  the same for every organisation', 120, 1030, rgba(pal.ink, 0.55), 15, tw(t, 1, 0.6));
};

// ===================================================================== connected intelligence

const connected_intelligence: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  atmosphere(ctx, pal.bg, pal.brand, t, { kx: 0.3, ky: 0.45, keyA: 0.14 });
  label(ctx, 'Connected intelligence', 120, 160, pal.brand, 18, tw(t, 0, 0.5));
  kin(ctx, 'One question. Every source.', 120, 228, t, { size: 62, t0: 0.15, fill: pal.ink, weight: 650 });
  const qx = 120;
  const qy = 340;
  const qa = tw(t, 0.4, 0.6);
  const qh = bubble(ctx, pl.question || 'Where is the latest answer?', qx, qy, 720, { mine: true, pal, who: 'Question', alpha: qa, size: 26 });
  const systems: string[] = (pl.systems || []).slice(0, 5);
  const ccx = 1080;
  const ccy = 560;
  const R = 560;
  const nodePos: Pt[] = systems.map((_, i) => {
    const ang = -0.95 + (i / Math.max(1, systems.length - 1)) * 1.9;
    return [ccx + Math.cos(ang) * R, ccy + Math.sin(ang) * R * 0.78];
  });
  const origin: Pt = [qx + 720, qy + qh / 2];
  const answerY = qy + qh + 44;
  systems.forEach((sys, i) => {
    const [x, y] = nodePos[i];
    const a = tw(t, 0.5 + i * 0.12, 0.5);
    const out0 = 1.2 + i * 0.35;
    const pts = bez(origin, [origin[0] + 200, origin[1]], [x - 200, y], [x, y], 30);
    ctx.save();
    ctx.strokeStyle = rgba(pal.ink, 0.1 * a);
    pathOf(ctx, pts);
    ctx.stroke();
    ctx.restore();
    const go = tw(t, out0, 0.8, E.io);
    if (go > 0 && go < 1) glow(ctx, ...along(pts, go), 26, pal.brand, 0.9);
    const back = tw(t, out0 + 0.9, 0.9, E.io);
    const lit = go >= 1;
    glow(ctx, x, y, 90, pal.brand, (lit ? 0.35 : 0.05) * a);
    circ(ctx, x, y, 44);
    ctx.fillStyle = rgba('#0b090b', 0.92 * a);
    ctx.fill();
    ctx.strokeStyle = lit ? pal.brand : rgba(pal.ink, 0.25 * a);
    ctx.lineWidth = 2;
    ctx.stroke();
    icon(ctx, ['db', 'doc', 'chart', 'mail', 'people'][i % 5], x, y, 34, lit ? pal.brand : rgba(pal.ink, 0.5 * a), 1.7);
    txt(ctx, sys, x + 64, y + 8, font(FONT.ui, 24, 550), rgba(pal.ink, a));
    if (back > 0 && back < 1) {
      const target: Pt = [qx + 40 + i * 140, answerY + 120];
      glow(ctx, lerp(x, target[0], back), lerp(y, target[1], back), 20, pal.accent, 0.9);
    }
  });
  label(ctx, pl.systems_label || 'e.g. systems like these', ccx + 120, 1040, rgba(pal.ink, 0.55), 15, tw(t, 1.2, 0.5));
  const ansT = 1.2 + systems.length * 0.35 + 1.6;
  // the answer comes back as ECI result cards (all samples): research, dashboard, deck, mail draft
  const wc = wbc(s.plan);
  label(ctx, 'Answer  ·  as ECI result cards  ·  samples', qx, answerY - 8, pal.brand, 15, tw(t, ansT - 0.3, 0.5));
  const cw = 450;
  const ch = 200;
  const g = 20;
  const cards: ((x: number, y: number, a: number) => void)[] = [
    (x, y, a) => researchCard(ctx, wc.research, x, y, cw, ch, t, ansT, a),
    (x, y, a) => dashboardCard(ctx, wc.dashboard, x, y, cw, ch, a),
    (x, y, a) => deckCard(ctx, wc.deck, x, y, cw, ch, a),
    (x, y, a) => mailDraftCard(ctx, wc.mail, x, y, cw, ch, a),
  ];
  cards.forEach((draw, i) => {
    const a = tw(t, ansT + i * 0.35, 0.6, E.outCubic);
    if (a <= 0) return;
    const x = qx + (i % 2) * (cw + g);
    const y = answerY + 14 + Math.floor(i / 2) * (ch + g) + (1 - a) * 20;
    draw(x, y, a);
  });
  const sa = tw(t, ansT + 1.6, 0.5);
  if (sa > 0) txt(ctx, 'Sources: ' + systems.join('  ·  '), qx, answerY + 14 + 2 * (ch + g) + 18, font(FONT.eci, 18, 500), rgba(pal.ink, 0.7), 'left', sa);
};

// ===================================================================== Orion voice

const voice_orion: Renderer = (s) => {
  const { ctx, t, D, pal, plan } = s;
  const pl = s.scene.payload;
  const wc = wbc(plan);
  atmosphere(ctx, pal.bg, pal.primary, t, { kx: 0.4, ky: 0.4, keyA: 0.14 });
  // the ECI workspace that was open; Orion "paints over whatever was open"
  const ox = W / 2;
  const oy = 400;
  const paint = tw(t, 0.7, 2.0, E.io);
  if (paint < 1) {
    const c = appWindow(ctx, { x: 150, y: 140, w: 1620, h: 836, company: plan.company.name, pal, nav: 'New chat', recents: wc.recents, section: t > 0.3 ? 'ORION' : 'ECI' });
    welcomeScreen(ctx, c, { t: 99, t0: 0, skills: wc.skills, context: ctxLine(plan) });
  }
  if (paint <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ox, oy, paint * 1250, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = ORION.bg;
  ctx.fillRect(0, 0, W, H);
  // faint HUD grid and rings
  ctx.strokeStyle = 'rgba(143,201,222,0.05)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx <= W; gx += 80) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 0; gy <= H; gy += 80) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }
  [260, 380].forEach((r) => {
    circ(ctx, ox, oy, r);
    ctx.strokeStyle = 'rgba(143,201,222,0.08)';
    ctx.stroke();
  });
  ctx.restore();
  const ha = tw(t, 1.4, 0.6);
  // the same window switcher, now on ORION
  sectionSwitcher(ctx, W / 2, 138, 'ORION', ha, true);
  txt(ctx, 'Orion', 110, 148, font(FONT.eci, 30, 800), ORION.text, 'left', ha);
  txt(ctx, "the organization's assistant  ·  hands-free", 110, 182, font(FONT.eci, 21, 500), ORION.textDim, 'left', ha);
  // voice states
  const speak0 = Math.max(1.6, s.at(/can simply ask/, 1.6) - 0.4);
  const speak1 = Math.max(speak0 + 2.2, Math.min(4.6, D * 0.38));
  const aT = Math.max(speak1 + 0.6, s.at(/answers from/, speak1 + 0.9));
  const ansLen = (pl.answer || '').length / 28;
  const state: OrbState = t < speak0 ? 'idle' : t < speak1 ? 'listening' : t < aT ? 'thinking' : t < aT + ansLen + 0.3 ? 'speaking' : 'idle';
  reactorOrb(ctx, ox, oy, 300, state, t, tw(t, 0.9, 0.7));
  // voice wave
  const live = state === 'listening' || state === 'speaking';
  for (let i = 0; i < 48; i++) {
    const x = ox - 240 + i * 10;
    const amp = live ? Math.abs(Math.sin(i * 0.55 + t * 9) * Math.sin(i * 0.13 + t * 2.3)) * 36 : 2;
    ctx.fillStyle = rgba(ORION.accent, 0.75 * ha);
    rr(ctx, x, 588 - amp / 2 - 2, 5, amp + 4, 2.5);
    ctx.fill();
  }
  label(ctx, state, ox, 646, ORION.accent, 17, ha, 'center');
  // transcript
  label(ctx, `${pl.role || 'Team member'}  ·  ${pl.place || 'at work'}`, ox, 694, ORION.textDim, 15, tw(t, speak0, 0.5), 'center');
  const words = (pl.question || '').split(' ');
  const shown = words.slice(0, Math.ceil(words.length * clamp((t - speak0) / (speak1 - speak0 - 0.3)))).join(' ');
  const qf = font(FONT.eci, 34, 600);
  wrap(ctx, shown ? `“${shown}${shown.length < (pl.question || '').length ? '' : '”'}` : '', qf, 1040, 2).forEach((l, i) =>
    txt(ctx, l, ox, 746 + i * 44, qf, ORION.text, 'center'),
  );
  // left: briefing panels (industry context, labels only)
  const panels = wc.orion.panels;
  let py = 236;
  panels.slice(0, 2).forEach(([title, rows], i) => {
    py += orionPanel(ctx, title, rows, 110, py, 420, tw(t, 1.8 + i * 0.25, 0.5), i === panels.length - 1 || i === 1 ? 'e.g. · labels only, no live data' : undefined) + 18;
  });
  // right: the spoken answer with its sources
  const aa = tw(t, aT, 0.5, E.outExpo);
  if (aa > 0) {
    const ax = 1390;
    const aw = 420;
    ctx.save();
    ctx.globalAlpha *= aa;
    rr(ctx, ax, 236, aw, 380, 14);
    ctx.fillStyle = ORION.panel;
    ctx.fill();
    ctx.strokeStyle = ORION.border;
    ctx.stroke();
    label(ctx, 'Answer', ax + 22, 276, ORION.accent, 15);
    ctx.restore();
    const af = font(FONT.eci, 21, 500);
    const shownA = typed(pl.answer || '', t, aT + 0.2, 28);
    wrap(ctx, shownA, af, aw - 44, 6).forEach((l, i) => txt(ctx, l, ax + 22, 322 + i * 31, af, ORION.text, 'left', aa));
    (pl.sources || []).slice(0, 2).forEach((src: string, i: number) => {
      chip(ctx, src, ax + 22, 540 + i * 44, { fill: 'rgba(143,201,222,0.08)', stroke: ORION.border, text: ORION.accent, size: 16, alpha: tw(t, Math.max(aT + 0.4, s.at(/(and )?shows its sources/, aT + ansLen * 0.6)) + i * 0.25, 0.4), dot: ORION.accent });
    });
  }
  // bottom: the briefing strip with the skills Orion can pick up
  briefingStrip(ctx, wc.skills.map((k) => k.title).slice(0, 3), wc.orion.cards, 110, 856, t, 2.2, 1100);
  const nCards = wc.orion.cards.length;
  const stripEnd = 110 + nCards * Math.min(400, (1100 - (nCards - 1) * 14) / nCards) + (nCards - 1) * 14;
  label(ctx, 'e.g.  ·  sample briefing', stripEnd + 28, 948, ORION.textDim, 14, tw(t, 2.6, 0.5));
};

// ===================================================================== platform

const platform_reveal: Renderer = (s) => {
  const { ctx, t, D, pal, plan } = s;
  const pl = s.scene.payload;
  atmosphere(ctx, mix(pal.bg, '#000000', 0.15), pal.brand, t, { kx: 0.45, ky: 0.55, keyA: 0.16 });
  label(ctx, 'The ECI platform', 120, 160, pal.brand, 18, tw(t, 0, 0.5));
  kin(ctx, 'One platform. Governed. Owned.', 120, 228, t, { size: 62, t0: 0.15, fill: pal.ink, weight: 650 });
  const layers: string[] = pl.layers || [];
  const cx = 720;
  const base = 900;
  const sep = lerp(8, 52, tw(t, 0.6, 1.4, E.io));
  layers.forEach((ly, i) => {
    const a = tw(t, 0.3 + i * 0.15, 0.6, E.outBack);
    if (a <= 0) return;
    const y = base - i * (34 + sep);
    const w = 300;
    const top: Pt[] = [[cx, y - 70], [cx + w, y], [cx, y + 70], [cx - w, y]];
    ctx.save();
    ctx.globalAlpha = clamp(a);
    ctx.beginPath();
    ctx.moveTo(top[3][0], top[3][1]);
    ctx.lineTo(top[2][0], top[2][1]);
    ctx.lineTo(top[1][0], top[1][1]);
    ctx.lineTo(top[1][0], top[1][1] + 22);
    ctx.lineTo(top[2][0], top[2][1] + 22);
    ctx.lineTo(top[3][0], top[3][1] + 22);
    ctx.closePath();
    ctx.fillStyle = mix(pal.bg, mix(pal.primary, pal.brand, 0.35), 0.16 + i * 0.03);
    ctx.fill();
    pathOf(ctx, [...top, top[0]]);
    ctx.fillStyle = mix(pal.bg, mix(pal.primary, pal.brand, 0.35), 0.26 + i * 0.05);
    ctx.fill();
    ctx.strokeStyle = rgba(pal.brand, 0.8);
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
    // leader + label on the left
    const la = tw(t, 1.2 + i * 0.15, 0.5);
    ctx.strokeStyle = rgba(pal.ink, 0.25 * la);
    ctx.beginPath();
    ctx.moveTo(cx - w, y);
    ctx.lineTo(220, y);
    ctx.stroke();
    txt(ctx, ly, 120, y + 8, font(FONT.ui, 24, 550), pal.ink, 'left', la);
  });
  // governance ring
  const gp = tw(t, D * 0.35, 1.4, E.io);
  const midY = base - ((layers.length - 1) * (34 + sep)) / 2;
  ctx.save();
  ctx.translate(cx, midY);
  ctx.scale(1, 0.5);
  neon(ctx, () => {
    ctx.beginPath();
    ctx.arc(0, 0, 420, -Math.PI / 2, -Math.PI / 2 + gp * Math.PI * 2);
  }, '#bdd1cf', 2.2, 0.9);
  ctx.restore();
  label(ctx, 'Governance', cx, midY - 236, '#bdd1cf', 16, gp, 'center');
  // principles
  const px = 1240;
  (pl.principles || []).forEach((p: string, i: number) => {
    const a = tw(t, D * 0.3 + i * 0.5, 0.6, E.outExpo);
    const y = 380 + i * 120;
    icon(ctx, i === 0 ? 'user' : i === 1 ? 'lock' : i === 2 ? 'people' : 'chart', px + 22, y - 8, 32, rgba(pal.brand, a), 1.8);
    para(ctx, p, px + 66, y, 560, font(FONT.ui, 27, 500), rgba(pal.ink, 0.94), 35, a, 2);
  });
  const mapped: string[] = pl.mapped_services || [];
  if (mapped.length) {
    const a = tw(t, D * 0.65, 0.6);
    label(ctx, `Mapped for ${plan.company.name}`, px, 900, rgba(pal.ink, 0.6), 14, a);
    let sx = px;
    let sy = 940;
    mapped.forEach((m) => {
      const w = mw(ctx, m, font(FONT.ui, 15, 550)) + 30;
      if (sx + w > W - 60) {
        sx = px;
        sy += 42;
      }
      chip(ctx, m, sx, sy, { fill: rgba(pal.brand, 0.1), stroke: rgba(pal.brand, 0.4), text: pal.ink, size: 15, alpha: a });
      sx += w + 10;
    });
  }
};

// ===================================================================== transformation finale

const transformation_finale: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  atmosphere(ctx, pal.bg, pal.primary, t, { kx: 0.7, ky: 0.3, keyA: 0.18, haze: 1 });
  const f = filmShots(s);
  const grow = tw(t, 0.6, Math.min(3.6, D * 0.4), E.io);
  if (f) {
    const same = f.opening[0];
    f.reel.cut(ctx, [same, f.end || same], [0, Math.max(5, D * 0.6)], t, D, 1.2);
    if (grow < 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'saturation';
      ctx.globalAlpha = 1 - grow;
      ctx.fillStyle = '#808080';
      ctx.fillRect(-60, -60, W + 120, H + 120);
      ctx.restore();
    }
    ctx.save();
    ctx.fillStyle = rgba(pal.bg, lerp(0.5, 0.16, grow));
    ctx.fillRect(-60, -60, W + 120, H + 120);
    ctx.restore();
    const light = ctx.createLinearGradient(W * (grow * 1.5 - 0.5), 0, W * (grow * 1.5 - 0.1), 0);
    light.addColorStop(0, rgba(pal.brand, 0));
    light.addColorStop(0.5, rgba(pal.brand, 0.16 * Math.sin(Math.PI * grow)));
    light.addColorStop(1, rgba(pal.brand, 0));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = light;
    ctx.fillRect(-60, -60, W + 120, H + 120);
    ctx.restore();
  }
  shade(ctx, 0, 0, 0, 470, pal.bg, 0.88, 0);
  shade(ctx, 0, H, 0, H - 260, pal.bg, 0.8, 0);
  const t1 = Math.min(3.6, D * 0.4);
  label(ctx, 'The same world', 120, 160, pal.brand, 18, tw(t, t1, 0.5));
  kin(ctx, 'Now connected.', 120, 246, t, { family: FONT.serif, size: 92, weight: 600, t0: t1 + 0.2, fill: pal.ink });
  if (pl.theme) {
    const a = tw(t, t1 + 1.0, 0.6);
    evidenceTag(ctx, pl.cls || 'ILLUSTRATIVE', pl.cls === 'CONFIRMED' ? 'From the public record' : 'Opportunity to confirm', 120, 306, pal, a);
    txt(ctx, pl.theme, 120, 366, font(FONT.ui, 30, 500), rgba(pal.ink, 0.9), 'left', a);
  }
  // baseline marker (no numbers)
  const ba = tw(t, s.at(/measured against/, D * 0.55), 1.0, E.io);
  const by = 985;
  ctx.save();
  ctx.globalAlpha = ba;
  ctx.strokeStyle = rgba(pal.ink, 0.35);
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.moveTo(120, by);
  ctx.lineTo(1800, by);
  ctx.stroke();
  ctx.setLineDash([]);
  circ(ctx, 120, by, 8);
  ctx.fillStyle = pal.brand;
  ctx.fill();
  ctx.restore();
  label(ctx, 'Phase 0 baseline  ·  progress measured from here', 146, by + 6, rgba(pal.ink, 0.8), 16, ba);
  // Orion, briefly: the same connected world, available hands-free
  const oa = tw(t, t1 + 1.4, 0.7) * (1 - tw(t, D - 1.2, 0.8));
  if (oa > 0) {
    ctx.save();
    ctx.globalAlpha *= oa;
    rr(ctx, 1490, 140, 330, 250, 18);
    ctx.fillStyle = 'rgba(4,8,10,0.82)';
    ctx.fill();
    ctx.strokeStyle = ORION.border;
    ctx.stroke();
    ctx.restore();
    reactorOrb(ctx, 1655, 250, 150, t < t1 + 4 ? 'speaking' : 'idle', t, oa);
    txt(ctx, 'Orion  ·  hands-free', 1655, 364, font(FONT.eci, 20, 650), ORION.text, 'center', oa);
  }
  // Neb presents the result: a nod, then explains
  const ma = tw(t, D * 0.55, 0.6);
  mascot(ctx, t < D * 0.55 + 2.2 ? 'success' : 'explain', 1690, 985, 220, { t, a: ma });
  if (f) f.reel.credits(ctx, pal, tw(t, 0.6, 0.6));
};

// ===================================================================== end card

const final_lockup: Renderer = (s) => {
  const { ctx, t, D, pal, plan, assets } = s;
  const pl = s.scene.payload;
  stageBackdrop(s, 'hero', 0, mix(pal.bg, '#000000', 0.3), pal.brand, 0.84, { kx: 0.5, ky: 0.42, keyA: 0.22 });
  const f = filmShots(s);
  if (f) label(ctx, creditLine([...f.opening, ...f.steps]), 60, H - 22, rgba(pal.ink, 0.45), 12, tw(t, 2.6, 0.8));
  const come = tw(t, 0.2, 1.4, E.outExpo);
  const subj = brandSubject(plan, assets, pal, assets.logo ? 420 : 640, assets.logo ? 200 : 130);
  const lx = lerp(360, 700, come);
  const rx = lerp(1560, 1250, come);
  const cy = 430;
  ctx.save();
  ctx.globalAlpha = come;
  const sc = Math.min(1, 520 / subj.width);
  ctx.drawImage(subj, lx - (subj.width * sc) / 2, cy - (subj.height * sc) / 2, subj.width * sc, subj.height * sc);
  ctx.restore();
  txt(ctx, '×', W / 2 + 20, cy + 24, font(FONT.display, 72, 300), rgba(pal.ink, 0.6), 'center', tw(t, 1.0, 0.6));
  eciMark(ctx, rx, cy - 30, 70, pal, t, come, true);
  glow(ctx, W / 2, cy, 700 * come, pal.brand, 0.12);
  const ta = tw(t, 1.6, 0.8);
  txt(ctx, pl.tagline || 'Intelligence connected to the way you work', W / 2, 640, font(FONT.serif, 44, 500), pal.ink, 'center', ta);
  const na = tw(t, 2.4, 0.8);
  const bf = font(FONT.ui, 24, 500);
  const bw = mw(ctx, 'Built with', bf);
  if (assets.nebulaLogo) {
    // the original NEBULA logo (frontend/public/nebula-logo.png), unmodified
    const lh = 52;
    const lw = (assets.nebulaLogo.naturalWidth / assets.nebulaLogo.naturalHeight) * lh + lh * 0.56;
    const x0 = W / 2 - (bw + 22 + lw) / 2;
    txt(ctx, 'Built with', x0, 736, bf, rgba(pal.ink, 0.75), 'left', na);
    nebulaLogo(ctx, assets.nebulaLogo, x0 + bw + 22 + lw / 2, 727, lh, na);
  } else if (hasEciLockup()) {
    const lockW = 54 * (694 / 158);
    const x0 = W / 2 - (bw + 18 + lockW) / 2;
    txt(ctx, 'Built with', x0, 736, bf, rgba(pal.ink, 0.75), 'left', na);
    eciLockup(ctx, x0 + bw + 18 + lockW / 2, 726, 54, na);
  } else {
    txt(ctx, 'Built with Nebula KnowLab', W / 2, 736, font(FONT.ui, 24, 500), rgba(pal.ink, 0.75), 'center', na);
  }
  const sa = tw(t, s.at(/the next step is/, 3.0), 0.8);
  if (pl.next_step) {
    label(ctx, 'Your next step  ·  Phase Zero', W / 2, 820, rgba(pal.ink, 0.6), 15, sa, 'center');
    txt(ctx, pl.next_step, W / 2, 862, font(FONT.ui, 27, 450), rgba(pal.ink, 0.88), 'center', sa);
  }
  const ca = tw(t, s.at(/phase zero/, 3.6), 0.7, E.outCubic);
  chip(ctx, pl.cta || 'Start with Phase Zero', W / 2, 935, { fill: '#a63826', text: '#fbf7f4', size: 24, alpha: clamp(ca), align: 'center', pad: 34 });
  if (pl.contact) label(ctx, pl.contact, W / 2, 1010, rgba(pal.ink, 0.6), 15, tw(t, s.at(/lets talk/, 4.2), 0.8), 'center');
  // a restrained goodbye
  mascot(ctx, t > D - 4.2 ? 'goodbye' : 'idle', 1700, 1000, 230, { t, a: tw(t, 2.8, 0.6) });
};

// ===================================================================== industry films (Explore Industries)

/** solutions and the shots that stand for them */
const _sector = new WeakMap<FootageReel, Shot[]>();

const sector_open: Renderer = (s) => {
  const { ctx, t, D, pal, assets } = s;
  const pl = s.scene.payload;
  atmosphere(ctx, pal.bg, pal.primary, t, { kx: 0.6, ky: 0.4, keyA: 0.14 });
  const f = filmShots(s);
  if (f) f.reel.cut(ctx, f.opening.slice(0, D > 9 ? 3 : 2), D > 9 ? [0, D * 0.36, D * 0.7] : [0, D * 0.5], t, D, 1.0);
  shade(ctx, 0, 0, 1250, 0, pal.bg, 0.82, 0);
  shade(ctx, 0, H, 0, H * 0.5, pal.bg, 0.8, 0);
  label(ctx, 'Industries  ·  Nebula KnowLab', 120, 400, NB.blush, 18, tw(t, 0.3, 0.6));
  const f1 = font(FONT.serif, 78, 600);
  wrap(ctx, pl.name || '', f1, 1080, 3).forEach((l, i) => kin(ctx, l, 120, 490 + i * 88, t, { family: FONT.serif, size: 78, weight: 600, t0: 0.5 + i * 0.2, fill: pal.ink, st: 0.02 }));
  const aud: string[] = pl.audiences || [];
  if (aud.length) label(ctx, aud.join('  ·  '), 120, 900, rgba(pal.ink, 0.85), 17, tw(t, 1.6, 0.8));
  nebulaLogo(ctx, assets.nebulaLogo, W - 240, 150, 56, tw(t, 0.6, 0.8));
  if (f) f.reel.credits(ctx, pal, tw(t, 0.6, 0.6));
};

const sector_people: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  atmosphere(ctx, pal.bg, pal.primary, t, { keyA: 0.14 });
  const reel = s.assets.footage;
  if (reel?.available) {
    reel.cut(ctx, [reel.pick('people', 0), reel.pick('process', 1)].filter(Boolean) as Shot[], [0, D * 0.52], t, D, 1.0);
    shade(ctx, 0, H, 0, H * 0.35, pal.bg, 0.94, 0, 0.5);
  }
  label(ctx, 'People first', 120, 716, NB.blush, 18, tw(t, 0.3, 0.6));
  const lf = font(FONT.serif, 46, 500);
  wrap(ctx, pl.line || '', lf, 1560, 3).forEach((l, i) => {
    const a = tw(t, 0.6 + i * 0.35, 0.8);
    txt(ctx, l, 120, 790 + i * 60 + (1 - a) * 14, lf, pal.ink, 'left', a);
  });
  reel?.credits(ctx, pal, tw(t, 0.6, 0.6));
};

const sector_solutions: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const sols: { title: string; description: string }[] = s.scene.payload.solutions || [];
  const n = Math.max(1, sols.length);
  const starts: number[] = [];
  sols.forEach((x, i) => {
    const said = s.at(x.title.replace(/&/g, 'and'), -1);
    const own = said >= 0 ? said : s.at(x.title, -1);
    starts.push(i === 0 ? 0 : Math.max(starts[i - 1] + 1.2, own >= 0 ? own - 0.3 : (i * D) / n));
  });
  let cur = 0;
  starts.forEach((x, i) => {
    if (t >= x) cur = i;
  });
  atmosphere(ctx, pal.bg, pal.primary, t, { keyA: 0.14 });
  const reel = s.assets.footage;
  if (reel?.available) {
    let shots = _sector.get(reel);
    if (!shots) {
      shots = reel.forSteps(sols.map((x) => ({ name: x.title, detail: x.description })), reel.sequence(1));
      _sector.set(reel, shots);
    }
    reel.cut(ctx, shots, starts, t, D, 0.7);
  }
  shade(ctx, 0, H, 0, H * 0.28, pal.bg, 0.94, 0, 0.45);
  shade(ctx, 0, 0, 0, 300, pal.bg, 0.7, 0);
  label(ctx, 'What NEBULA can build with your team', 120, 160, NB.blush, 18, tw(t, 0.2, 0.6));
  const so = sols[cur];
  if (so) {
    const a = tw(t, starts[cur] + (cur ? 0.1 : 0.5), 0.6, E.outCubic);
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.fillStyle = NB.rust;
    ctx.fillRect(120, 742, 4, 116 * a);
    label(ctx, `${String(cur + 1).padStart(2, '0')}  /  ${String(n).padStart(2, '0')}`, 148, 762, rgba(pal.ink, 0.7), 16);
    txt(ctx, so.title, 148 + (1 - a) * 18, 826, font(FONT.display, 58, 650), pal.ink);
    txt(ctx, wrap(ctx, so.description, font(FONT.ui, 28, 400), 1400, 1)[0] || '', 148 + (1 - a) * 18, 874, font(FONT.ui, 28, 400), rgba(pal.ink, 0.85));
    ctx.restore();
  }
  const seg = (W - 240) / n;
  ctx.save();
  ctx.globalAlpha *= tw(t, 0.4, 0.6);
  ctx.fillStyle = rgba(pal.ink, 0.22);
  ctx.fillRect(120, 944, W - 240, 2);
  ctx.fillStyle = NB.blush;
  ctx.fillRect(120, 944, seg * (cur + clamp((t - starts[cur]) / Math.max(1, (starts[cur + 1] ?? D) - starts[cur]))), 2);
  ctx.restore();
  reel?.credits(ctx, pal, tw(t, 0.6, 0.6));
};

const sector_delivery: Renderer = (s) => {
  const { ctx, t, D } = s;
  const steps: { title: string; text: string }[] = (s.scene.payload.steps || []).slice(0, 4);
  stageBackdrop(s, 'process', 0, '#0e0b0c', NB.teal, 0.72, { kx: 0.2, ky: 0.2, keyA: 0.2 });
  label(ctx, 'How NEBULA delivers', 120, 300, NB.blush, 18, tw(t, 0.2, 0.6));
  kin(ctx, 'Four steps, built to last.', 120, 384, t, { family: FONT.serif, size: 72, weight: 600, t0: 0.4, fill: '#f3efed' });
  const at = [s.at(/we discover it together/, 0.6), s.at(/lay the foundation/, D * 0.3), s.at(/build it with your team/, D * 0.5), s.at(/(and )?your team owns it/, D * 0.7)];
  const seg = (W - 240) / 4;
  steps.forEach((st, i) => {
    const a = tw(t, at[i] - 0.2, 0.7);
    if (a <= 0) return;
    const x = 120 + i * seg;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.fillStyle = NB.blush;
    ctx.fillRect(x, 540, (seg - 50) * a, 2);
    label(ctx, `0${i + 1}`, x, 590, rgba(NB.sage, 0.9), 18);
    const tf = font(FONT.display, 32, 600);
    const tl = wrap(ctx, st.title, tf, seg - 50, 2);
    tl.forEach((l, k) => txt(ctx, l, x, 640 + k * 40, tf, '#f3efed'));
    para(ctx, st.text, x, 648 + tl.length * 40, seg - 60, font(FONT.ui, 22, 400), rgba(NB.warm, 0.85), 31, 1, 6);
    ctx.restore();
  });
};

const sector_close: Renderer = (s) => {
  const { ctx, t, assets } = s;
  const pl = s.scene.payload;
  stageBackdrop(s, 'hero', 0, '#0e0b0c', NB.teal, 0.8, { kx: 0.5, ky: 0.4, keyA: 0.2 });
  nebulaLogo(ctx, assets.nebulaLogo, W / 2, 430, 110, tw(t, 0.3, 1.0));
  label(ctx, 'Phase Zero', W / 2, 600, NB.blush, 18, tw(t, 1.2, 0.6), 'center');
  const lf = font(FONT.serif, 40, 500);
  wrap(ctx, pl.line || '', lf, 1300, 3).forEach((l, i) => txt(ctx, l, W / 2, 664 + i * 54, lf, '#f3efed', 'center', tw(t, 1.5 + i * 0.25, 0.8)));
  if (assets.footage?.available) label(ctx, creditLine(assets.footage.sequence(8)), 60, H - 22, rgba('#f3efed', 0.45), 12, tw(t, 1.5, 0.8));
};

// ===================================================================== registry

// ===================================================================== master presentation: the seven-scene tunnel

const stageOf = (s: SceneCtx) => Math.max(0, s.plan.scenes.indexOf(s.scene));

/** two-tone headline set in large type: the first part in ink, the second in the stage colour */
function headline(s: SceneCtx, a: string, b: string, x: number, y: number, size: number, t0: number, t1: number, col: string, align: CanvasTextAlign = 'left') {
  const { ctx, t } = s;
  const fa = font(FONT.serif, size, 600);
  const wa = mw(ctx, a, fa);
  const wb = b ? mw(ctx, ' ' + b, fa) : 0;
  const x0 = align === 'center' ? x - (wa + wb) / 2 : x;
  kin(ctx, a, x0, y, t, { family: FONT.serif, size, weight: 600, t0, fill: s.pal.ink, st: 0.02 });
  if (b && t >= t1) kin(ctx, b, x0 + wa + mw(ctx, ' ', fa), y, t, { family: FONT.serif, size, weight: 600, t0: t1, fill: col, st: 0.02 });
}

/** a document card: the information a business already has */
function paperCard(ctx: Ctx, x: number, y: number, title: string, col: string, a: number, rot = 0, sc = 1) {
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= clamp(a);
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(sc, sc);
  const w = 300;
  const h = 112;
  rr(ctx, -w / 2, -h / 2, w, h, 12);
  ctx.fillStyle = '#efe9e3';
  ctx.fill();
  ctx.fillStyle = col;
  ctx.fillRect(-w / 2, -h / 2 + 14, 5, h - 28);
  icon(ctx, 'doc', -w / 2 + 34, -h / 2 + 36, 22, '#3b3437', 1.6);
  const ft = fitWrap(ctx, title, FONT.ui, 650, 23, w - 84, 2, 16, 1.2);
  ft.lines.forEach((l, i) => txt(ctx, l, -w / 2 + 58, -h / 2 + 44 + i * ft.lh, ft.f, '#1c1719'));
  ctx.fillStyle = 'rgba(28,23,25,0.16)';
  for (let i = 0; i < 2; i++) ctx.fillRect(-w / 2 + 58, h / 2 - 34 + i * 12, (w - 110) * (i ? 0.55 : 0.85), 5);
  ctx.restore();
}

// ---------------------------------------------------------------- scene 1: enter your business

const enter_business: Renderer = (s) => {
  const { ctx, t, D, pal, plan, assets } = s;
  const pl = s.scene.payload;
  const k = stageOf(s);
  const col = pal.brand;
  tunnel(ctx, t, k, pal, { speed: 0.8 });
  const tBehind = s.at(/behind every product/, Math.min(D * 0.38, 9));
  const tPain = s.at(/a common challenge/, D * 0.62);
  const move = tw(t, tBehind - 0.8, 1.4, E.io); // the greeting gives way to the business world

  // the business world in the mouth of the tunnel, with the information around it
  const wa = tw(t, tBehind - 1.2, 1.6, E.linear);
  if (wa > 0 && drawn(s)) {
    worldPlate(s, 'real', 0.75 * wa, { box: [600, 250, 1240, 700], build: tw(t, tBehind - 1, 2.6, E.io) });
    ctx.save();
    const g = ctx.createRadialGradient(1220, 600, 200, 1220, 600, 720);
    g.addColorStop(0, rgba(pal.bg, 0));
    g.addColorStop(1, rgba(mix(pal.bg, '#000000', 0.35), 0.95));
    ctx.fillStyle = g;
    ctx.fillRect(560, 210, 1360, 800);
    ctx.restore();
  }
  const papers: string[] = (pl.papers || []).slice(0, 8);
  const r = rng(s.seed + 3);
  const scatter = tw(t, tPain, 1.2, E.io); // at the challenge, the papers drift apart
  papers.forEach((p, i) => {
    const ang = (i / papers.length) * Math.PI * 2 + 0.4;
    const rx = 1220 + Math.cos(ang) * (430 + r() * 70) * (1 + scatter * 0.12);
    const ry = 610 + Math.sin(ang) * (270 + r() * 40) * (1 + scatter * 0.12);
    const at = tBehind + 0.6 + i * 0.35;
    const a = tw(t, at, 0.7, E.outCubic) * (1 - scatter * 0.45);
    const fly = 1 - tw(t, at, 0.9, E.outCubic);
    const bob = Math.sin(t * 0.9 + i) * 6;
    paperCard(ctx, rx + fly * (VP[0] - rx) * 0.6, ry + bob + fly * 60, p, col, a, (r() - 0.5) * 0.16, 0.92);
  });
  if (papers.length) label(ctx, 'The information behind the work', 1220, 236, rgba(pal.ink, 0.7), 16, tw(t, tBehind + 0.8, 0.6) * (1 - scatter * 0.5), 'center');

  // greeting: the name (or the logo) centre stage, then it moves to the left column
  const subj = assets.logo ? brandSubject(plan, assets, pal, 620, 230) : null;
  const gx = lerp(W / 2, 120, move);
  const gy = lerp(470, 196, move);
  const greet = pl.verified || pl.name !== 'Welcome';
  if (subj && greet) {
    const sc = lerp(1, 0.42, move);
    ctx.save();
    ctx.globalAlpha = tw(t, 0.2, 0.9);
    const w = subj.width * sc;
    const h = subj.height * sc;
    ctx.drawImage(subj, move > 0.5 ? gx - 46 * move : gx - w / 2, gy - h / 2 - lerp(60, 0, move), w, h);
    ctx.restore();
  }
  const nameY = subj && greet ? lerp(650, 356, move) : lerp(540, 300, move);
  const nz = lerp(fitSize(ctx, pl.name, FONT.serif, 600, 112, 1500, 60), fitSize(ctx, pl.name, FONT.serif, 600, 76, 460, 40), move);
  const nameX = lerp(W / 2, 120, move);
  kin(ctx, pl.name || 'Welcome', nameX, nameY, t, { family: FONT.serif, size: nz, weight: 600, t0: 0.5, fill: pal.ink, align: move > 0.5 ? 'left' : 'center', st: 0.02 });
  const ka = tw(t, 1.3, 0.7);
  label(ctx, pl.kicker || '', nameX, nameY + 56, col, 20, ka, move > 0.5 ? 'left' : 'center', 0.22, move > 0.5 ? 460 : 1400);
  if (pl.place && move > 0.5) txt(ctx, pl.place, 120, nameY + 100, font(FONT.ui, 26, 450), rgba(pal.ink, 0.75), 'left', ka);
  if (pl.status_tag) evidenceTag(ctx, s.scene.evidence_level || 'UNKNOWN', pl.status_tag, nameX, nameY + (move > 0.5 ? 150 : 110), pal, tw(t, 1.8, 0.6), move > 0.5 ? 'left' : 'center');

  // verified: what the company does, in its own words, and its range
  if (pl.verified && move > 0.6) {
    const da = tw(t, tBehind + 0.4, 0.8) * (1 - tw(t, tPain - 0.5, 0.6));
    if (pl.detail) fitPara(ctx, pl.detail, 120, 506, 420, FONT.ui, 400, 26, 5, rgba(pal.ink, 0.85), da, 20);
    (pl.products || []).slice(0, 6).forEach((p: string, i: number) =>
      chip(ctx, p, 120, 700 + i * 52, { fill: rgba(col, 0.12), stroke: rgba(col, 0.5), text: pal.ink, size: 20, alpha: da * tw(t, tBehind + 0.8 + i * 0.15, 0.5) }),
    );
  }

  // the sub-sector's challenge, from the playbook: industry context, not a claim
  const pa = tw(t, tPain - 0.3, 0.8, E.outCubic);
  if (pa > 0 && pl.pain) {
    const bx = 120;
    const bw = 980;
    const pf = fitWrap(ctx, pl.pain, FONT.ui, 500, 34, bw - 80, 5, 24, 1.32);
    const bh = 120 + pf.lines.length * pf.lh;
    const by = H - 70 - bh;
    ctx.save();
    ctx.globalAlpha *= pa;
    ctx.translate(0, (1 - pa) * 30);
    rr(ctx, bx, by, bw, bh, 22);
    ctx.fillStyle = rgba('#0c0a0b', 0.9);
    ctx.fill();
    ctx.strokeStyle = rgba(col, 0.55);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    label(ctx, pl.pain_label || 'A common challenge', bx + 40, by + 50, col, 17, 1, 'left', 0.22, bw - 80);
    pf.lines.forEach((l, i) => txt(ctx, l, bx + 40, by + 100 + i * pf.lh, pf.f, pal.ink));
    ctx.restore();
    evidenceTag(ctx, 'SECTOR_LEVEL', pl.pain_tag || 'Industry context · not confirmed for your organisation', bx + bw - 24, by + (1 - pa) * 30, pal, pa, 'right');
  }
};

// ---------------------------------------------------------------- scene 2: Phase 0 + Phase 1

const understand_establish: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  const k = stageOf(s);
  const col = stageColour(pal, k);
  tunnel(ctx, t, k, pal, { speed: 0.7 });
  const tP1 = s.at(/then we establish the foundation|establish the foundation/, D * 0.62);
  const tReady = s.at(/ready for the next stage/, D * 0.86);
  headline(s, 'Understand first.', 'Then build the foundation.', 120, 196, 74, 0.2, tP1 - 0.2, col);
  // phase badges
  const b0 = tw(t, 0.5, 0.6);
  const b1 = tw(t, tP1 - 0.3, 0.6);
  chip(ctx, `Phase 0  ·  ${pl.p0?.title || 'Goals & Immersion'}`, 120, 268, { fill: rgba(col, 0.16 * (1 - b1 * 0.6)), stroke: rgba(col, 0.6), text: pal.ink, size: 20, alpha: b0, dot: col });
  chip(ctx, `Phase 1  ·  ${pl.p1?.title || 'Foundation'}`, 560, 268, { fill: rgba(col, 0.16 * b1), stroke: rgba(col, 0.6 * b1 + 0.15), text: pal.ink, size: 20, alpha: b0 * (0.35 + 0.65 * b1), dot: col });

  // the organisation at the centre, understood item by item as a scan passes over it
  const cx = W / 2;
  const cy = 600;
  const items: string[] = pl.understand || [];
  const scanStart = 1.4;
  const scanEnd = Math.max(scanStart + 2, tP1 - 0.6);
  const rise = tw(t, tP1 - 0.2, 1.2, E.io); // the understood organisation lifts onto its foundation
  const oy = cy - rise * 70;
  eciMark(ctx, cx, oy, 64, pal, t, tw(t, 0.6, 0.8), true);
  const sweep = clamp((t - scanStart) / (scanEnd - scanStart));
  if (sweep > 0 && sweep < 1) {
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(cx, oy);
    const a0 = -Math.PI / 2 + sweep * Math.PI * 2;
    ctx.arc(cx, oy, 360, a0 - 0.35, a0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  items.forEach((it, i) => {
    const ang = -Math.PI / 2 + ((i + 0.5) / items.length) * Math.PI * 2;
    const x = cx + Math.cos(ang) * 470;
    const y = oy + Math.sin(ang) * 205;
    const a = tw(t, 0.9 + i * 0.12, 0.5);
    const done = sweep >= (i + 0.5) / items.length;
    ctx.save();
    ctx.globalAlpha *= a * (1 - rise * 0.25);
    ctx.strokeStyle = rgba(col, done ? 0.5 : 0.15);
    ctx.beginPath();
    ctx.moveTo(cx, oy);
    ctx.lineTo(x, y);
    ctx.stroke();
    const f = font(FONT.ui, 26, 600);
    const w = mw(ctx, it, f) + 76;
    rr(ctx, x - w / 2, y - 30, w, 60, 30);
    ctx.fillStyle = rgba('#0c0a0b', 0.88);
    ctx.fill();
    ctx.strokeStyle = rgba(col, done ? 0.85 : 0.25);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (done) icon(ctx, 'check', x - w / 2 + 30, y, 22, col, 2.2);
    else {
      circ(ctx, x - w / 2 + 30, y, 7);
      ctx.fillStyle = rgba(pal.ink, 0.3);
      ctx.fill();
    }
    txt(ctx, it, x - w / 2 + 52, y + 9, f, done ? pal.ink : rgba(pal.ink, 0.6));
    ctx.restore();
  });

  // the foundation rises beneath it: identity, access, governance, integrations...
  const tiles: string[] = pl.foundation || [];
  if (rise > 0) {
    const cols = 4;
    const tw0 = 360;
    const th = 74;
    const gx0 = cx - (cols * tw0 + (cols - 1) * 18) / 2;
    const gy0 = 846;
    tiles.forEach((tl, i) => {
      const c0 = i % cols;
      const r0 = Math.floor(i / cols);
      const at = tP1 + 0.3 + i * 0.22;
      const a = tw(t, at, 0.6, E.outBack);
      if (a <= 0) return;
      const x = gx0 + c0 * (tw0 + 18);
      const y = gy0 + r0 * (th + 14) + (1 - clamp(a)) * 40;
      ctx.save();
      ctx.globalAlpha *= clamp(a);
      rr(ctx, x, y, tw0, th, 14);
      ctx.fillStyle = mix(pal.bg, col, 0.22);
      ctx.fill();
      ctx.strokeStyle = rgba(col, 0.75);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      icon(ctx, ['user', 'lock', 'people', 'shield', 'doc', 'db', 'box', 'shield'][i] || 'check', x + 34, y + th / 2, 24, col, 1.8);
      txt(ctx, tl, x + 64, y + th / 2 + 9, font(FONT.ui, 25, 600), pal.ink);
      ctx.restore();
    });
    // the organisation stands on it
    ctx.save();
    ctx.globalAlpha = rise * 0.5;
    ctx.strokeStyle = col;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(cx, oy + 70);
    ctx.lineTo(cx, gy0 - 8);
    ctx.stroke();
    ctx.restore();
  }
  // the sector example of Phase 0, when the narrator gives it
  const ex: string[] = pl.examples || [];
  const ea = tw(t, s.at(/for example/, D * 0.3), 0.7) * (1 - tw(t, tP1 - 0.4, 0.6));
  if (ex[0] && ea > 0) {
    const ef = fitWrap(ctx, ex[0], FONT.ui, 450, 26, 520, 5, 20, 1.34);
    const eh = 96 + ef.lines.length * ef.lh;
    ctx.save();
    ctx.globalAlpha *= ea;
    const ey = H - 70 - eh;
    rr(ctx, W - 120 - 600, ey, 600, eh, 18);
    ctx.fillStyle = rgba('#0c0a0b', 0.9);
    ctx.fill();
    ctx.strokeStyle = rgba(col, 0.4);
    ctx.stroke();
    label(ctx, pl.example_title || 'Example', W - 120 - 560, ey + 46, rgba(pal.ink, 0.65), 15, 1, 'left', 0.22, 520);
    ef.lines.forEach((l, i) => txt(ctx, l, W - 120 - 560, ey + 90 + i * ef.lh, ef.f, pal.ink));
    ctx.restore();
    evidenceTag(ctx, 'ILLUSTRATIVE', 'Illustrative example', W - 140, ey, pal, ea, 'right');
  }
  label(ctx, 'Ready for the next stage  →', W - 120, 300, col, 18, tw(t, tReady, 0.6), 'right');
};

// ---------------------------------------------------------------- scene 3: Phase 2 knowledge

const knowledge_flow: Renderer = (s) => {
  const { ctx, t, D, pal } = s;
  const pl = s.scene.payload;
  const k = stageOf(s);
  const col = stageColour(pal, k);
  tunnel(ctx, t, k, pal, { speed: 0.6 });
  const tIn = s.at(/that means|much of it is scattered/, D * 0.25);
  const tConnect = s.at(/connects these sources/, D * 0.5);
  const tDone = s.at(/knowledge is now connected/, D * 0.88);
  headline(s, 'Scattered information.', 'Connected knowledge.', 120, 196, 74, 0.2, tConnect, col);
  label(ctx, `Phase 2  ·  ${pl.title || 'Knowledge'}${pl.sub_name ? '  ·  ' + pl.sub_name : ''}`, 122, 258, col, 18, tw(t, 0.4, 0.6), 'left', 0.22, 1600);

  const cx = W / 2;
  const cy = 590;
  const sources: string[] = pl.sources || [];
  const fields: string[] = pl.fields || [];
  const r = rng(s.seed + 11);
  // the core that reads them
  const coreA = tw(t, tConnect - 0.8, 0.8);
  eciMark(ctx, cx, cy, 70 + 10 * Math.sin(t * 2) * coreA, pal, t, coreA, true);
  glow(ctx, cx, cy, 300, col, 0.25 * coreA);
  // sources: scattered on the left, then drawn into the core one by one
  sources.forEach((p, i) => {
    const hx = 330 + (i % 2) * 300 + (r() - 0.5) * 60;
    const hy = 380 + Math.floor(i / 2) * 150 + (r() - 0.5) * 40;
    const appear = tw(t, tIn + i * 0.25, 0.6);
    const go = tw(t, tConnect + 0.3 + i * 0.4, 1.1, E.io);
    if (go >= 1) return;
    const x = lerp(hx, cx, go);
    const y = lerp(hy + Math.sin(t + i) * 8, cy, go);
    paperCard(ctx, x, y, p, col, appear * (1 - go * 0.9), (r() - 0.5) * 0.2 * (1 - go), lerp(0.9, 0.2, go));
  });
  // fields: what comes out, linked and traceable to its source
  const fa0 = tConnect + 1.0;
  const nodes: [number, number][] = fields.map((_, i) => {
    const colN = i % 2;
    return [1190 + colN * 330 + (Math.floor(i / 2) % 2) * 24, 360 + Math.floor(i / 2) * 104];
  });
  fields.forEach((fld, i) => {
    const a = tw(t, fa0 + i * 0.32, 0.6, E.outCubic);
    if (a <= 0) return;
    const [x, y] = nodes[i];
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.strokeStyle = rgba(col, 0.35);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + 70, cy);
    ctx.bezierCurveTo(cx + 220, cy, x - 160, y, x - 10, y);
    ctx.stroke();
    if (i > 1) {
      ctx.strokeStyle = rgba(col, 0.22);
      ctx.beginPath();
      ctx.moveTo(nodes[i - 2][0] + 100, nodes[i - 2][1] + 22);
      ctx.lineTo(x + 100, y - 22);
      ctx.stroke();
    }
    const f = font(FONT.ui, 24, 600);
    const w = Math.min(296, mw(ctx, fld, f) + 70);
    rr(ctx, x, y - 26, w, 52, 12);
    ctx.fillStyle = mix(pal.bg, col, 0.2);
    ctx.fill();
    ctx.strokeStyle = rgba(col, 0.8);
    ctx.stroke();
    const ft = fitWrap(ctx, fld, FONT.ui, 600, 24, w - 60, 1, 16);
    txt(ctx, ft.lines[0] || fld, x + 18, y + 8, ft.f, pal.ink);
    icon(ctx, 'check', x + w - 24, y, 18, col, 2);
    ctx.restore();
  });
  if (fields.length) label(ctx, 'Structured  ·  linked  ·  traceable to its source', 1190, 300, rgba(pal.ink, 0.7), 15, tw(t, fa0, 0.6));
  // the steps, lit in turn
  const steps: string[] = pl.steps || [];
  const sy = 1000;
  const sx0 = 120;
  const seg = (W - 240) / Math.max(1, steps.length);
  steps.forEach((st, i) => {
    const at = lerp(tConnect, Math.max(tConnect + 2, tDone - 0.5), i / Math.max(1, steps.length - 1));
    const on = t >= at;
    const a = tw(t, tConnect - 0.4, 0.6);
    const x = sx0 + i * seg;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.fillStyle = on ? col : rgba(pal.ink, 0.2);
    ctx.fillRect(x, sy - 46, seg - 18, 4);
    txt(ctx, `${i + 1}  ${st}`, x, sy - 10, font(FONT.ui, 24, on ? 650 : 450), on ? pal.ink : rgba(pal.ink, 0.5));
    ctx.restore();
  });
  label(ctx, pl.note || '', 120, 1046, rgba(pal.ink, 0.6), 14, tw(t, tDone - 0.5, 0.6));
};

// ---------------------------------------------------------------- scene 7: Phase 6 + the transformation + closing

const simulation_finale: Renderer = (s) => {
  const { ctx, t, D, pal, plan } = s;
  const pl = s.scene.payload;
  const k = stageOf(s);
  const col = stageColour(pal, k);
  const tReveal = s.at(/from understanding your organisation/, D * 0.36);
  const tLock = s.at(/this is the transformation/, D * 0.8);
  // 1. Phase 6: the simulation, timed against its own part of the scene
  if (t < tReveal + 0.9) {
    ctx.save();
    ctx.globalAlpha = 1 - tw(t, tReveal, 0.9);
    phase6_simulation({ ...s, D: Math.max(6, tReveal) });
    label(ctx, pl.guardrail || '', 80, 1022, col, 15, tw(t, 1.2, 0.6));
    ctx.restore();
    if (t < tReveal) return;
  }
  // 2. out of the tunnel: the same business, now connected
  const open = tw(t, tReveal, 2.4, E.io);
  ctx.save();
  ctx.globalAlpha = tw(t, tReveal, 0.9);
  tunnel(ctx, t, k, pal, { speed: 2.4 * (1 - open) + 0.3, open });
  const lockA = tw(t, tLock - 0.2, 1.0, E.io);
  const anchors = drawWorld(ctx, plan.direction.world, { t, build: 1, mode: 'real', pal, seed: s.seed, hint: hint(s) });
  threads(ctx, anchors, pal, t, tw(t, tReveal + 1.2, 3, E.io));
  ctx.restore();
  shade(ctx, 0, 0, 0, H, mix(pal.bg, '#000000', 0.2), 0.75, 0.55);
  if (t < tLock + 1.2) {
    const ra = (1 - lockA) * tw(t, tReveal + 0.4, 0.8);
    ctx.save();
    ctx.globalAlpha = ra;
    headline(s, 'Your organisation,', 'connected.', W / 2, 200, 84, tReveal + 0.3, tReveal + 1.2, col, 'center');
    // the journey, stage by stage
    const recap: { n: number; short: string }[] = pl.recap || [];
    const words: string[] = pl.recap_words || [];
    const span = Math.max(3, tLock - tReveal - 2.5);
    const cw = (W - 240) / Math.max(1, recap.length);
    recap.forEach((st, i) => {
      const at = tReveal + 1.6 + (i * span) / recap.length;
      const a = tw(t, at, 0.6, E.outBack);
      const x = 120 + i * cw;
      const y = 860;
      ctx.save();
      ctx.globalAlpha *= clamp(a);
      rr(ctx, x, y, cw - 18, 120, 16);
      ctx.fillStyle = rgba('#0c0a0b', 0.85);
      ctx.fill();
      ctx.strokeStyle = rgba(stageColour(pal, Math.max(1, i)), 0.8);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      label(ctx, `Phase ${st.n}`, x + 20, y + 38, stageColour(pal, Math.max(1, i)), 15, 1);
      txt(ctx, st.short, x + 20, y + 74, font(FONT.ui, 24, 650), pal.ink);
      txt(ctx, words[i] || '', x + 20, y + 104, font(FONT.ui, 20, 450), rgba(pal.ink, 0.7));
      ctx.restore();
    });
    ctx.restore();
  }
  // 3. closing lock-up: the company with ECI, built by NEBULA, and the next step
  if (t >= tLock - 0.2) {
    ctx.save();
    ctx.globalAlpha = lockA;
    const T = t - tLock;
    final_lockup({ ...s, t: Math.max(0, T), D: Math.max(4, D - tLock), at: (_w: RegExp | string, fb: number) => fb });
    ctx.restore();
  }
};


export const SCENES: Record<string, Renderer> = {
  enter_business,
  understand_establish,
  knowledge_flow,
  simulation_finale,
  identity_reveal,
  their_world,
  business_in_motion,
  opportunity,
  challenges,
  nebula_brings,
  eci_enters,
  phase0_immersion,
  phase1_foundation,
  phase2_knowledge,
  phase3_assistant,
  phase4_agents,
  phase5_operations,
  phase6_simulation,
  phase_path,
  connected_intelligence,
  voice_orion,
  platform_reveal,
  transformation_finale,
  final_lockup,
  implementation,
  sector_open,
  sector_people,
  sector_solutions,
  sector_delivery,
  sector_close,
};

const i0 = (plan: FilmPlan) => plan.scenes.findIndex((x) => x.kind === 'sector_solutions');

/** start loading the clips of this scene and the next two, so no cut waits for a file */
export function preloadFootage(plan: FilmPlan, assets: FilmAssets, idx: number) {
  const reel = assets.footage;
  if (!reel) return;
  const f = filmShots({ plan, assets } as SceneCtx);
  if (!f) return;
  const need: Record<string, (Shot | null)[]> = {
    identity_reveal: [reel.pick('hero', 0)],
    their_world: f.opening,
    business_in_motion: f.steps,
    opportunity: plan.scenes[idx]?.payload.index ? [reel.pick('people', plan.scenes[idx].payload.index - 1), reel.pick('process', plan.scenes[idx].payload.index)] : f.pair,
    nebula_brings: [reel.pick('hero', 1)],
    eci_enters: [reel.pick('establish', 1)],
    phase0_immersion: [reel.pick('people', 0)],
    phase1_foundation: [reel.pick('data', 0)],
    phase4_agents: [reel.pick('process', 1)],
    phase5_operations: [reel.pick('establish', 0)],
    phase6_simulation: [reel.twin, reel.pick('establish', 0)],
    transformation_finale: [f.opening[0], f.end],
    final_lockup: [reel.pick('hero', 0)],
    implementation: [reel.pick('process', 2)],
    sector_open: f.opening,
    sector_people: [reel.pick('people', 0), reel.pick('process', 1)],
    sector_solutions: _sector.get(reel) || reel.forSteps((plan.scenes[i0(plan)]?.payload.solutions || []).map((x: { title: string; description: string }) => ({ name: x.title, detail: x.description })), reel.sequence(1)),
    sector_delivery: [reel.pick('process', 0)],
    sector_close: [reel.pick('hero', 0)],
  };
  for (let i = idx; i <= idx + 2; i++) reel.preload(need[plan.scenes[i]?.kind] || []);
}

export function drawScene(s: SceneCtx) {
  const fn = SCENES[s.scene.kind] || phase_path;
  fn(s);
}

export { env };
