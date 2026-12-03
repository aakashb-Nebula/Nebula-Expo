/**
 * Industry visual worlds, drawn procedurally in one house style: luminous line work over dark volumes.
 * Each world can be drawn 'real' (lit, filled), 'wire' (digital-twin wireframe) or 'scatter'
 * (dim, disconnected) and returns anchor points where scene labels can sit in the picture.
 */
import { W, H, E, Pt, clamp, lerp, rgba, mix, glow, neon, circ, rr, rng, tw, bez, trim, pathOf, floorGrid, along } from './core';
import { Pal } from './types';

export type WorldMode = 'real' | 'wire' | 'scatter';

export interface WorldOpts {
  t: number;
  build: number; // 0..1 assembly progress
  mode: WorldMode;
  pal: Pal;
  seed: number;
  hint?: string; // lower-case words from the company's facts (e.g. 'coconut')
  noGrid?: boolean; // master journey: the landscape draws its own ground, no floor grid
}

type Ctx = CanvasRenderingContext2D;

/** fill or (in wire mode) outline */
function vol(ctx: Ctx, o: WorldOpts, path: () => void, fill: string | CanvasGradient, edge?: string, a = 1) {
  ctx.save();
  ctx.globalAlpha *= a * (o.mode === 'scatter' ? 0.55 : 1);
  path();
  if (o.mode === 'wire') {
    ctx.strokeStyle = rgba(o.pal.primary, 0.55);
    ctx.lineWidth = 1.2;
    ctx.stroke();
  } else {
    ctx.fillStyle = fill;
    ctx.fill();
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function lit(o: WorldOpts, a: number) {
  return o.mode === 'scatter' ? a * 0.35 : o.mode === 'wire' ? a * 0.7 : a;
}

function metal(ctx: Ctx, o: WorldOpts, x0: number, y0: number, x1: number, y1: number) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, mix(o.pal.bg, '#9ca4a6', 0.22));
  g.addColorStop(0.5, mix(o.pal.bg, '#9ca4a6', 0.08));
  g.addColorStop(1, mix(o.pal.bg, '#000000', 0.3));
  return g;
}

// ===================================================================== fluid

function fluid(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  // far tanks
  ctx.save();
  ctx.globalAlpha = 0.35 * tw(b, 0, 0.4);
  for (let i = 0; i < 5; i++) {
    const x = 1020 + i * 170;
    const h = 150 + ((i * 37) % 70);
    const g = ctx.createLinearGradient(x, 0, x + 120, 0);
    g.addColorStop(0, mix(pal.bg, '#ffffff', 0.02));
    g.addColorStop(0.35, mix(pal.bg, '#ffffff', 0.08));
    g.addColorStop(1, mix(pal.bg, '#000000', 0.2));
    vol(ctx, o, () => {
      ctx.beginPath();
      ctx.moveTo(x, 820);
      ctx.lineTo(x, 820 - h);
      ctx.quadraticCurveTo(x + 60, 820 - h - 34, x + 120, 820 - h);
      ctx.lineTo(x + 120, 820);
      ctx.closePath();
    }, g, rgba(pal.primary, 0.12));
  }
  ctx.restore();
  // water body
  const wy = 850;
  const wb = tw(b, 0.1, 0.5);
  ctx.save();
  ctx.globalAlpha = wb;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 20) ctx.lineTo(x, wy + Math.sin(x * 0.012 + t * 1.6) * 6 + Math.sin(x * 0.031 - t * 2.2) * 3);
  ctx.lineTo(W, H);
  ctx.closePath();
  if (o.mode === 'wire') {
    ctx.strokeStyle = rgba(pal.primary, 0.5);
    ctx.stroke();
  } else {
    const g = ctx.createLinearGradient(0, wy, 0, H);
    g.addColorStop(0, rgba(pal.primary, lit(o, 0.28)));
    g.addColorStop(1, rgba(pal.secondary, lit(o, 0.06)));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba(pal.primary, lit(o, 0.7));
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();

  // pump volute (hero)
  const cx = 560;
  const cy = 500;
  const vb = tw(b, 0.05, 0.55, E.outExpo);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(lerp(0.85, 1, vb), lerp(0.85, 1, vb));
  ctx.globalAlpha = vb;
  const volute: Pt[] = [];
  for (let i = 0; i <= 120; i++) {
    const a = -Math.PI / 2 + (i / 120) * Math.PI * 2;
    const r = 175 + (i / 120) * 95;
    volute.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  volute.push([330, -270], [330, -180], [175, 0]);
  vol(ctx, o, () => pathOf(ctx, volute), metal(ctx, o, -260, -260, 260, 260), rgba(pal.primary, 0.55));
  // discharge flange
  vol(ctx, o, () => rr(ctx, 300, -300, 70, 140, 6), metal(ctx, o, 300, -300, 370, -160), rgba(pal.primary, 0.6));
  // eye + impeller
  circ(ctx, 0, 0, 165);
  ctx.fillStyle = o.mode === 'wire' ? 'rgba(0,0,0,0)' : mix(pal.bg, '#000000', 0.25);
  ctx.fill();
  const rot = t * 2.4;
  for (let k = 0; k < 7; k++) {
    const a0 = rot + (k / 7) * Math.PI * 2;
    const vane = bez(
      [Math.cos(a0) * 38, Math.sin(a0) * 38],
      [Math.cos(a0 + 0.5) * 90, Math.sin(a0 + 0.5) * 90],
      [Math.cos(a0 + 0.9) * 130, Math.sin(a0 + 0.9) * 130],
      [Math.cos(a0 + 1.25) * 158, Math.sin(a0 + 1.25) * 158],
      16,
    );
    neon(ctx, () => pathOf(ctx, vane), pal.primary, 3, lit(o, 0.85));
  }
  circ(ctx, 0, 0, 36);
  ctx.fillStyle = mix(pal.bg, pal.primary, 0.25);
  ctx.fill();
  glow(ctx, 0, 0, 220, pal.primary, lit(o, 0.18));
  ctx.restore();

  // pipe network
  const pb = tw(b, 0.25, 0.6);
  const main: Pt[] = [[cx + 335, cy - 300], [cx + 335, 160], [1320, 160], [1320, 420], [1760, 420]];
  const drop: Pt[] = [[1320, 420], [1320, 640], [1520, 640], [1520, 980]];
  const branch: Pt[] = [[1040, 160], [1040, 340], [920, 340], [920, 620]];
  for (const pipe of [main, drop, branch]) {
    ctx.save();
    ctx.globalAlpha = pb;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';
    trim(ctx, pipe, 0, pb);
    ctx.strokeStyle = o.mode === 'wire' ? rgba(pal.primary, 0.5) : mix(pal.bg, '#9ca4a6', 0.18);
    ctx.lineWidth = o.mode === 'wire' ? 2 : 34;
    ctx.stroke();
    if (o.mode !== 'wire') {
      ctx.strokeStyle = rgba('#ffffff', 0.06);
      ctx.lineWidth = 10;
      trim(ctx, pipe, 0, pb);
      ctx.stroke();
    }
    // flow
    ctx.setLineDash([18, 26]);
    ctx.lineDashOffset = -t * 140;
    ctx.strokeStyle = rgba(pal.primary, lit(o, 0.85));
    ctx.lineWidth = 3;
    trim(ctx, pipe, 0, pb);
    ctx.stroke();
    ctx.restore();
  }
  // valves (bow-ties)
  for (const [vx, vy] of [[1180, 160], [1320, 300], [920, 480]] as Pt[]) {
    ctx.save();
    ctx.globalAlpha = tw(b, 0.5, 0.3);
    ctx.translate(vx, vy);
    ctx.beginPath();
    ctx.moveTo(-26, -20);
    ctx.lineTo(26, 20);
    ctx.lineTo(26, -20);
    ctx.lineTo(-26, 20);
    ctx.closePath();
    ctx.fillStyle = o.mode === 'wire' ? 'rgba(0,0,0,0)' : mix(pal.bg, pal.accent, 0.35);
    ctx.fill();
    ctx.strokeStyle = rgba(pal.accent, 0.9);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }
  // submersible capsule in the borewell
  ctx.save();
  ctx.globalAlpha = tw(b, 0.55, 0.3);
  vol(ctx, o, () => rr(ctx, 1496, 900, 48, 120, 22), metal(ctx, o, 1496, 900, 1544, 1020), rgba(pal.primary, 0.6));
  ctx.restore();
  // bubbles
  const r = rng(o.seed);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {
    const x = 1520 + (r() - 0.5) * 70;
    const ph = (t * (0.3 + r() * 0.4) + r()) % 1;
    const y = 1010 - ph * 160;
    ctx.fillStyle = rgba(pal.primary, lit(o, 0.5 * (1 - ph)) * wb);
    circ(ctx, x + Math.sin(ph * 9 + i) * 6, y, 2 + r() * 3);
    ctx.fill();
  }
  ctx.restore();
  return [[1180, 110], [1560, 370], [760, 210], [1100, 590], [1640, 600], [300, 840]];
}

// ===================================================================== foundry

function foundry(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  glow(ctx, 1700, 420, 700, pal.primary, lit(o, 0.22));
  // furnace mouth
  ctx.save();
  ctx.globalAlpha = tw(b, 0, 0.4);
  vol(ctx, o, () => rr(ctx, 1500, 220, 360, 420, 30), mix(pal.bg, '#3f1932', 0.6), rgba(pal.primary, 0.4));
  const fm = ctx.createRadialGradient(1680, 470, 10, 1680, 470, 170);
  fm.addColorStop(0, rgba(pal.accent, lit(o, 0.95)));
  fm.addColorStop(0.5, rgba(pal.primary, lit(o, 0.7)));
  fm.addColorStop(1, rgba(pal.secondary, 0));
  ctx.fillStyle = fm;
  rr(ctx, 1560, 340, 240, 220, 110);
  ctx.fill();
  ctx.restore();
  // floor + mould line in perspective
  if (!o.noGrid) floorGrid(ctx, 640, pal.primary, 0.06, t, { vx: 1100, rows: 10, cols: 16 });
  const moulds: Pt[] = [];
  for (let i = 0; i < 7; i++) {
    const u = i / 6;
    const x = lerp(640, 1520, Math.pow(u, 0.85));
    const y = lerp(800, 650, u);
    const s = lerp(1, 0.45, u);
    moulds.push([x, y]);
    ctx.save();
    ctx.globalAlpha = tw(b, 0.1 + u * 0.3, 0.3);
    ctx.translate(x, y);
    ctx.scale(s, s);
    vol(ctx, o, () => rr(ctx, -110, -46, 220, 92, 8), mix(pal.bg, '#686779', 0.35), rgba(pal.primary, 0.25));
    // casting in mould: hot → cool along the line
    const heat = clamp(1 - u * 1.2 + Math.sin(t * 2 + i) * 0.04);
    const castCol = mix(mix(pal.accent, pal.primary, clamp(u * 1.6)), '#3f1932', clamp(u * 1.4 - 0.4));
    ctx.fillStyle = o.mode === 'wire' ? 'rgba(0,0,0,0)' : castCol;
    ctx.beginPath();
    ctx.ellipse(0, -6, 70, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba(pal.accent, 0.4 + heat * 0.5);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    glow(ctx, x, y - 6, 120 * s, pal.primary, lit(o, 0.35 * heat) * tw(b, 0.2 + u * 0.3, 0.3));
  }
  // ladle + pour
  const lb = tw(b, 0.15, 0.5, E.outExpo);
  const tilt = lerp(-0.1, 0.55, tw(b, 0.25, 0.5)) + Math.sin(t * 0.7) * 0.02;
  ctx.save();
  ctx.globalAlpha = lb;
  ctx.translate(470, 330);
  ctx.rotate(tilt);
  vol(ctx, o, () => {
    ctx.beginPath();
    ctx.moveTo(-120, -110);
    ctx.lineTo(120, -110);
    ctx.lineTo(90, 110);
    ctx.lineTo(-90, 110);
    ctx.closePath();
  }, metal(ctx, o, -120, -110, 120, 110), rgba(pal.primary, 0.5));
  ctx.fillStyle = rgba(pal.accent, lit(o, 0.95));
  ctx.beginPath();
  ctx.ellipse(0, -104, 112, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const lip: Pt = [470 + Math.cos(tilt) * 120 - Math.sin(tilt) * -110, 330 + Math.sin(tilt) * 120 + Math.cos(tilt) * -110];
  const target = moulds[0];
  const pour = tw(b, 0.4, 0.35);
  if (pour > 0) {
    const stream = bez(lip, [lip[0] + 60, lip[1] + 40], [target[0] - 20, target[1] - 260], [target[0], target[1] - 10], 30);
    const wob = Math.sin(t * 9) * 1.5;
    neon(ctx, () => trim(ctx, stream.map(([x, y]) => [x + wob, y] as Pt), 0, pour), pal.accent, 9, lit(o, 1));
    glow(ctx, target[0], target[1] - 10, 160, pal.accent, lit(o, 0.55) * pour);
    // sparks
    const r = rng(o.seed + 3);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 46; i++) {
      const life = (t * (0.6 + r() * 0.8) + r()) % 1;
      const ang = -Math.PI / 2 + (r() - 0.5) * 2.4;
      const sp = 140 + r() * 260;
      const x = target[0] + Math.cos(ang) * sp * life;
      const y = target[1] - 10 + Math.sin(ang) * sp * life + 300 * life * life;
      ctx.fillStyle = rgba(pal.accent, lit(o, (1 - life) * 0.9) * pour);
      circ(ctx, x, y, 2.2 * (1 - life) + 0.6);
      ctx.fill();
    }
    ctx.restore();
  }
  // heat shimmer lines
  ctx.save();
  ctx.strokeStyle = rgba(pal.accent, lit(o, 0.08));
  for (let k = 0; k < 6; k++) {
    ctx.beginPath();
    for (let y = 640; y > 140; y -= 10) ctx.lineTo(1620 + k * 30 + Math.sin(y * 0.03 + t * 3 + k) * 8, y);
    ctx.stroke();
  }
  ctx.restore();
  return [[300, 160], [moulds[1][0], moulds[1][1] - 90], [moulds[3][0], moulds[3][1] - 80], [1680, 190], [moulds[5][0], moulds[5][1] - 70], [880, 940]];
}

// ===================================================================== machining

function gearPath(ctx: Ctx, cx: number, cy: number, r: number, teeth: number, rot: number) {
  ctx.beginPath();
  const n = teeth * 4;
  for (let i = 0; i <= n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    const k = i % 4;
    const rr2 = k === 1 || k === 2 ? r : r * 0.86;
    const x = cx + Math.cos(a) * rr2;
    const y = cy + Math.sin(a) * rr2;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.moveTo(cx + r * 0.3, cy);
  ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2, true);
}

function machining(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  // background gears
  ctx.save();
  ctx.globalAlpha = tw(b, 0, 0.5) * 0.9;
  vol(ctx, o, () => gearPath(ctx, 1550, 330, 230, 18, t * 0.12), mix(pal.bg, '#ffffff', 0.035), rgba(pal.primary, 0.18));
  vol(ctx, o, () => gearPath(ctx, 1240, 210, 120, 11, -t * 0.12 * (230 / 120) + 0.1), mix(pal.bg, '#ffffff', 0.03), rgba(pal.primary, 0.14));
  ctx.restore();
  if (!o.noGrid) floorGrid(ctx, 660, pal.primary, 0.07, t, { vx: 820 });
  // machine table + workpiece (isometric block)
  const wb = tw(b, 0.1, 0.5, E.outExpo);
  ctx.save();
  ctx.globalAlpha = wb;
  const top: Pt[] = [[560, 700], [880, 610], [1200, 700], [880, 790]];
  const box = (pts: Pt[], f: string) => vol(ctx, o, () => pathOf(ctx, [...pts, pts[0]]), f, rgba(pal.primary, 0.35));
  box([[560, 700], [880, 790], [880, 900], [560, 810]], mix(pal.bg, '#9ca4a6', 0.12));
  box([[880, 790], [1200, 700], [1200, 810], [880, 900]], mix(pal.bg, '#9ca4a6', 0.07));
  box(top, mix(pal.bg, '#9ca4a6', 0.2));
  // toolpath on the top face (pocket spiral in iso)
  const iso = (u: number, v: number): Pt => [880 + (u - v) * 320, 700 + (u + v - 1) * 90];
  const tp: Pt[] = [];
  for (let k = 0; k < 5; k++) {
    const m = 0.12 + k * 0.08;
    tp.push(iso(m, m), iso(1 - m, m), iso(1 - m, 1 - m), iso(m, 1 - m), iso(m, m + 0.08));
  }
  const cut = tw(b, 0.3, 0.7, E.linear) * 0.6 + ((t * 0.04) % 0.4);
  ctx.strokeStyle = rgba(pal.primary, lit(o, 0.25));
  ctx.lineWidth = 1;
  pathOf(ctx, tp);
  ctx.stroke();
  neon(ctx, () => trim(ctx, tp, 0, cut), pal.accent, 2.6, lit(o, 1));
  ctx.restore();
  // spindle column
  const tip = along(tp, cut);
  const sb = tw(b, 0.2, 0.5, E.outExpo);
  ctx.save();
  ctx.globalAlpha = sb;
  vol(ctx, o, () => rr(ctx, tip[0] - 70, -20, 140, tip[1] - 220, 10), metal(ctx, o, tip[0] - 70, 0, tip[0] + 70, 0), rgba(pal.primary, 0.4));
  vol(ctx, o, () => rr(ctx, tip[0] - 46, tip[1] - 240, 92, 110, 12), metal(ctx, o, tip[0] - 46, 0, tip[0] + 46, 0), rgba(pal.primary, 0.5));
  ctx.fillStyle = o.mode === 'wire' ? 'rgba(0,0,0,0)' : mix(pal.bg, '#c9c1be', 0.5);
  ctx.beginPath();
  ctx.moveTo(tip[0] - 12, tip[1] - 130);
  ctx.lineTo(tip[0] + 12, tip[1] - 130);
  ctx.lineTo(tip[0] + 4, tip[1] - 4);
  ctx.lineTo(tip[0] - 4, tip[1] - 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  glow(ctx, tip[0], tip[1], 90, pal.accent, lit(o, 0.6) * sb);
  // chips
  const r = rng(o.seed + 5);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 28; i++) {
    const life = (t * (1 + r()) + r()) % 1;
    const ang = -Math.PI * (0.2 + r() * 0.6);
    const sp = 60 + r() * 120;
    ctx.fillStyle = rgba(pal.accent, lit(o, (1 - life) * 0.8) * sb);
    circ(ctx, tip[0] + Math.cos(ang) * sp * life, tip[1] + Math.sin(ang) * sp * life + 120 * life * life, 1.6);
    ctx.fill();
  }
  ctx.restore();
  // dimension lines (no values)
  ctx.save();
  ctx.globalAlpha = tw(b, 0.6, 0.3) * 0.7;
  ctx.strokeStyle = rgba(pal.ink, 0.35);
  ctx.setLineDash([6, 6]);
  pathOf(ctx, [[560, 830], [560, 940], [880, 1030]]);
  ctx.stroke();
  pathOf(ctx, [[1200, 830], [1200, 940], [880, 1030]]);
  ctx.stroke();
  ctx.restore();
  return [[400, 560], [1240, 560], [1380, 860], [300, 860], [1500, 130], [880, 470]];
}

// ===================================================================== textile

function textile(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  const fell = 600;
  const vp: Pt = [W / 2, -900];
  const n = 64;
  // warp threads converging upward
  ctx.save();
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const xb = lerp(260, 1660, u);
    const a = tw(b, 0.02 + u * 0.25, 0.4);
    if (a <= 0) continue;
    const xt = lerp(xb, vp[0], 0.55);
    const shed = (i % 2 ? 1 : -1) * 10 * Math.sin(t * 3.2);
    ctx.strokeStyle = rgba(i % 6 === 0 ? pal.accent : pal.primary, lit(o, 0.55) * a);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(xt, 0);
    ctx.quadraticCurveTo(lerp(xt, xb, 0.7), fell - 120 + shed, xb, fell);
    ctx.stroke();
  }
  ctx.restore();
  // reed / beater bar
  ctx.save();
  ctx.globalAlpha = tw(b, 0.25, 0.3);
  const beat = Math.pow(Math.max(0, Math.sin(t * 3.2)), 8) * 18;
  vol(ctx, o, () => rr(ctx, 230, fell - 70 + beat, 1460, 22, 6), metal(ctx, o, 0, 0, W, 0), rgba(pal.primary, 0.5));
  ctx.restore();
  // shuttle and weft
  const sx = 260 + ((Math.sin(t * 1.6) + 1) / 2) * 1400;
  ctx.save();
  ctx.globalAlpha = tw(b, 0.35, 0.3);
  ctx.translate(sx, fell - 4);
  vol(ctx, o, () => {
    ctx.beginPath();
    ctx.moveTo(-60, 0);
    ctx.quadraticCurveTo(0, -18, 60, 0);
    ctx.quadraticCurveTo(0, 18, -60, 0);
  }, mix(pal.bg, pal.accent, 0.6), rgba(pal.accent, 0.9));
  ctx.restore();
  glow(ctx, sx, fell, 120, pal.accent, lit(o, 0.3) * tw(b, 0.35, 0.3));
  // woven cloth flowing toward the viewer
  const cb = tw(b, 0.3, 0.5);
  ctx.save();
  ctx.globalAlpha = cb;
  ctx.beginPath();
  ctx.moveTo(260, fell);
  ctx.lineTo(1660, fell);
  ctx.lineTo(1860, H);
  ctx.lineTo(60, H);
  ctx.closePath();
  ctx.clip();
  const rows = 26;
  const off = (t * 0.9) % 1;
  for (let j = 0; j < rows; j++) {
    const u0 = (j + off) / rows;
    const u1 = (j + off + 1) / rows;
    const y0 = fell + Math.pow(u0, 1.6) * (H - fell);
    const y1 = fell + Math.pow(u1, 1.6) * (H - fell);
    const xl = lerp(260, 60, (y0 - fell) / (H - fell));
    const xr = lerp(1660, 1860, (y0 - fell) / (H - fell));
    const cols = 48;
    for (let k = 0; k < cols; k++) {
      const x0 = lerp(xl, xr, k / cols);
      const x1 = lerp(xl, xr, (k + 1) / cols);
      const over = (j + k) % 2 === 0;
      ctx.fillStyle = o.mode === 'wire' ? 'rgba(0,0,0,0)' : over ? mix(pal.bg, mix(pal.secondary, pal.primary, 0.3), 0.5) : mix(pal.bg, pal.secondary, 0.28);
      ctx.fillRect(x0, y0, x1 - x0 + 0.5, y1 - y0 + 0.5);
    }
    ctx.strokeStyle = rgba(pal.ink, 0.06);
    ctx.beginPath();
    ctx.moveTo(xl, y0);
    ctx.lineTo(xr, y0);
    ctx.stroke();
  }
  const sheen = ctx.createLinearGradient(0, fell, 0, H);
  sheen.addColorStop(0, rgba('#000000', 0.5));
  sheen.addColorStop(0.4, rgba(pal.primary, lit(o, 0.08)));
  sheen.addColorStop(1, rgba('#000000', 0.4));
  ctx.fillStyle = sheen;
  ctx.fillRect(0, fell, W, H - fell);
  ctx.restore();
  // yarn cones (foreground left)
  const cones = [[150, 820, 1], [300, 900, 1.15], [1730, 840, 1.05]] as const;
  cones.forEach(([x, y, s], i) => {
    ctx.save();
    ctx.globalAlpha = tw(b, 0.45 + i * 0.08, 0.3);
    ctx.translate(x, y);
    ctx.scale(s, s);
    const col = [pal.accent, pal.primary, mix(pal.primary, pal.accent, 0.5)][i];
    vol(ctx, o, () => {
      ctx.beginPath();
      ctx.moveTo(-34, -150);
      ctx.lineTo(34, -150);
      ctx.lineTo(70, 60);
      ctx.lineTo(-70, 60);
      ctx.closePath();
    }, mix(pal.bg, col, 0.55), rgba(col, 0.9));
    ctx.strokeStyle = rgba('#000000', 0.25);
    for (let k = 0; k < 14; k++) {
      const yy = -140 + k * 14;
      const ww = lerp(34, 70, (yy + 150) / 210);
      ctx.beginPath();
      ctx.moveTo(-ww, yy);
      ctx.quadraticCurveTo(0, yy + 6, ww, yy);
      ctx.stroke();
    }
    ctx.restore();
  });
  return [[420, 520], [960, 470], [1500, 520], [700, 760], [1240, 760], [960, 960]];
}

// ===================================================================== electrical

function electrical(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  const copper = mix(pal.secondary, '#c7a699', 0.3);
  const r = rng(o.seed + 11);
  // board plane in perspective
  const vb = tw(b, 0, 0.4);
  ctx.save();
  ctx.globalAlpha = vb;
  vol(ctx, o, () => {
    ctx.beginPath();
    ctx.moveTo(380, 420);
    ctx.lineTo(1540, 420);
    ctx.lineTo(1900, 1080);
    ctx.lineTo(20, 1080);
    ctx.closePath();
  }, mix(pal.bg, '#335a64', 0.55), rgba(pal.primary, 0.2));
  ctx.restore();
  const P = (u: number, v: number): Pt => {
    const y = lerp(420, 1080, Math.pow(v, 1.25));
    const xl = lerp(380, 20, (y - 420) / 660);
    const xr = lerp(1540, 1900, (y - 420) / 660);
    return [lerp(xl, xr, u), y];
  };
  // traces
  const traces: Pt[][] = [];
  for (let i = 0; i < 22; i++) {
    const u0 = r();
    const v0 = r() * 0.9;
    const pts: Pt[] = [[u0, v0]];
    let u = u0;
    let v = v0;
    for (let k = 0; k < 4; k++) {
      if (k % 2) v = clamp(v + (r() - 0.3) * 0.4, 0.02, 0.98);
      else u = clamp(u + (r() - 0.5) * 0.5, 0.02, 0.98);
      pts.push([u, v]);
    }
    traces.push(pts.map(([a, c]) => P(a, c)));
  }
  traces.forEach((tr, i) => {
    const a = tw(b, 0.1 + (i / traces.length) * 0.4, 0.3);
    if (!a) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = rgba(copper, lit(o, 0.65));
    ctx.lineWidth = 2.4;
    pathOf(ctx, tr);
    ctx.stroke();
    for (const p of [tr[0], tr[tr.length - 1]]) {
      circ(ctx, p[0], p[1], 5);
      ctx.fillStyle = rgba(copper, lit(o, 0.9));
      ctx.fill();
    }
    ctx.restore();
    // current pulse
    const ph = (t * (0.25 + (i % 5) * 0.06) + i * 0.17) % 1;
    const pt = along(tr, ph);
    glow(ctx, pt[0], pt[1], 26, pal.primary, lit(o, 0.9) * a);
  });
  // chips
  const chips: [number, number, number, number][] = [[0.3, 0.3, 0.12, 0.12], [0.62, 0.25, 0.16, 0.1], [0.48, 0.62, 0.14, 0.14], [0.8, 0.6, 0.1, 0.18]];
  chips.forEach(([u, v, du, dv], i) => {
    const a = tw(b, 0.35 + i * 0.08, 0.3, E.outBack);
    const p0 = P(u, v);
    const p1 = P(u + du, v);
    const p2 = P(u + du, v + dv);
    const p3 = P(u, v + dv);
    ctx.save();
    ctx.globalAlpha = clamp(a);
    vol(ctx, o, () => pathOf(ctx, [p0, p1, p2, p3, p0]), mix(pal.bg, '#000000', 0.4), rgba(pal.primary, 0.5));
    ctx.restore();
  });
  // transformer coils in the background
  ctx.save();
  ctx.globalAlpha = tw(b, 0.2, 0.4) * 0.8;
  for (let k = 0; k < 2; k++) {
    const x = 1500 + k * 170;
    vol(ctx, o, () => rr(ctx, x, 120, 120, 250, 20), mix(pal.bg, copper, 0.25), rgba(copper, 0.5));
    ctx.strokeStyle = rgba(copper, lit(o, 0.55));
    for (let j = 0; j < 14; j++) {
      ctx.beginPath();
      ctx.ellipse(x + 60, 145 + j * 16, 64, 7, 0, 0, Math.PI);
      ctx.stroke();
    }
  }
  ctx.restore();
  return [P(0.3, 0.22), P(0.7, 0.18), P(0.55, 0.55), P(0.15, 0.7), P(0.85, 0.82), [1640, 90]];
}

// ===================================================================== healthcare

function healthcare(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  // horizon pulse line
  const pb = tw(b, 0, 0.6, E.linear);
  const ecg: Pt[] = [];
  for (let x = 0; x <= W; x += 6) {
    const ph = ((x / W) * 5) % 1;
    let y = 0;
    if (ph > 0.42 && ph < 0.46) y = -18;
    else if (ph > 0.46 && ph < 0.5) y = 90;
    else if (ph > 0.5 && ph < 0.54) y = -140;
    else if (ph > 0.54 && ph < 0.58) y = 40;
    else if (ph > 0.66 && ph < 0.74) y = -16 * Math.sin(((ph - 0.66) / 0.08) * Math.PI);
    ecg.push([x, 260 - y * 0.5]);
  }
  neon(ctx, () => trim(ctx, ecg, 0, pb), pal.primary, 2, lit(o, 0.45));
  const head = along(ecg, (t * 0.12) % 1);
  glow(ctx, head[0], head[1], 70, pal.primary, lit(o, 0.6) * pb);
  // care rooms on an arc (isometric tiles)
  const rooms: Pt[] = [];
  for (let i = 0; i < 5; i++) {
    const u = i / 4;
    rooms.push([lerp(330, 1590, u), 720 - Math.sin(u * Math.PI) * 150]);
  }
  // path
  const path: Pt[] = [];
  for (let i = 0; i < rooms.length - 1; i++) {
    const a = rooms[i];
    const c = rooms[i + 1];
    path.push(...bez(a, [a[0] + 120, a[1] + 120], [c[0] - 120, c[1] + 120], c, 20));
  }
  const pathB = tw(b, 0.3, 0.6, E.io);
  ctx.save();
  ctx.setLineDash([3, 12]);
  ctx.strokeStyle = rgba(pal.ink, lit(o, 0.5));
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  trim(ctx, path, 0, pathB);
  ctx.stroke();
  ctx.restore();
  rooms.forEach(([x, y], i) => {
    const a = tw(b, 0.1 + i * 0.1, 0.4, E.outBack);
    ctx.save();
    ctx.globalAlpha = clamp(a);
    ctx.translate(x, y);
    const s = 1;
    const tile = () => {
      ctx.beginPath();
      ctx.moveTo(0, -70 * s);
      ctx.lineTo(130 * s, 0);
      ctx.lineTo(0, 70 * s);
      ctx.lineTo(-130 * s, 0);
      ctx.closePath();
    };
    ctx.save();
    ctx.translate(0, 26);
    vol(ctx, o, tile, mix(pal.bg, '#000000', 0.4));
    ctx.restore();
    vol(ctx, o, tile, mix(pal.bg, pal.secondary, 0.35), rgba(pal.primary, 0.6));
    // room furniture hint
    ctx.strokeStyle = rgba(pal.ink, lit(o, 0.35));
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-40, -6);
    ctx.lineTo(10, 18);
    ctx.lineTo(50, -2);
    ctx.stroke();
    ctx.restore();
    glow(ctx, x, y - 10, 150, pal.primary, lit(o, 0.12) * a);
  });
  // traveller (a care journey, not a person)
  const tr = along(path, ((t * 0.07) % 1) * pathB);
  glow(ctx, tr[0], tr[1], 60, pal.accent, lit(o, 0.8) * pathB);
  circ(ctx, tr[0], tr[1], 7);
  ctx.fillStyle = rgba(pal.accent, lit(o, 1) * pathB);
  ctx.fill();
  return rooms.map(([x, y]) => [x, y - 110] as Pt).concat([[W / 2, 960]]);
}

// ===================================================================== software

function software(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  const r = rng(o.seed + 21);
  // code plane far back
  ctx.save();
  ctx.globalAlpha = tw(b, 0, 0.4) * 0.6;
  for (let i = 0; i < 26; i++) {
    const y = 90 + ((i * 28 + t * 30) % 560);
    let x = 1180 + (i % 3) * 22;
    const n = 2 + Math.floor(r() * 5);
    for (let k = 0; k < n; k++) {
      const w = 30 + r() * 120;
      ctx.fillStyle = rgba(k % 3 === 0 ? pal.accent : pal.primary, lit(o, 0.18 + 0.1 * (k % 2)));
      ctx.fillRect(x, y, w, 9);
      x += w + 12;
    }
  }
  ctx.restore();
  // isometric service slabs
  const iso = (gx: number, gy: number, z = 0): Pt => [700 + (gx - gy) * 150, 520 + (gx + gy) * 80 - z];
  const slabs: [number, number, number][] = [];
  for (let gx = 0; gx < 3; gx++) for (let gy = 0; gy < 3; gy++) slabs.push([gx, gy, 30 + ((gx * 7 + gy * 3) % 4) * 26]);
  const tops: Pt[] = [];
  slabs.forEach(([gx, gy, h], i) => {
    const a = tw(b, 0.05 + i * 0.05, 0.35, E.outBack);
    if (a <= 0) return;
    const z = h * clamp(a);
    const c = iso(gx, gy);
    const pts = (zz: number): Pt[] => [
      [c[0], c[1] - 60 - zz],
      [c[0] + 110, c[1] - zz],
      [c[0], c[1] + 60 - zz],
      [c[0] - 110, c[1] - zz],
    ];
    const top = pts(z);
    const bot = pts(0);
    ctx.save();
    ctx.globalAlpha = clamp(a);
    vol(ctx, o, () => pathOf(ctx, [top[3], top[2], bot[2], bot[3], top[3]]), mix(pal.bg, pal.secondary, 0.35));
    vol(ctx, o, () => pathOf(ctx, [top[2], top[1], bot[1], bot[2], top[2]]), mix(pal.bg, pal.secondary, 0.2));
    vol(ctx, o, () => pathOf(ctx, [...top, top[0]]), mix(pal.bg, pal.primary, 0.3), rgba(pal.primary, 0.7));
    ctx.restore();
    tops.push([c[0], c[1] - z]);
  });
  // connections + packets
  const links: [number, number][] = [[0, 1], [1, 2], [0, 3], [3, 4], [4, 5], [1, 4], [4, 7], [6, 7], [7, 8], [5, 8], [2, 5]];
  const lb = tw(b, 0.45, 0.4);
  links.forEach(([i, j], k) => {
    if (!tops[i] || !tops[j]) return;
    const a = tops[i];
    const c = tops[j];
    const pts: Pt[] = [a, [(a[0] + c[0]) / 2, Math.min(a[1], c[1]) - 40], c];
    ctx.save();
    ctx.globalAlpha = lb;
    ctx.strokeStyle = rgba(pal.primary, lit(o, 0.35));
    ctx.lineWidth = 1.5;
    pathOf(ctx, bez(pts[0], pts[1], pts[1], pts[2], 16));
    ctx.stroke();
    ctx.restore();
    const ph = (t * 0.5 + k * 0.23) % 1;
    const pp = along(bez(pts[0], pts[1], pts[1], pts[2], 16), ph);
    glow(ctx, pp[0], pp[1], 20, k % 3 ? pal.primary : pal.accent, lit(o, 0.95) * lb);
  });
  // deploy pipeline chevrons
  for (let k = 0; k < 6; k++) {
    const x = 300 + k * 230;
    const on = (t * 0.8 - k * 0.35) % 3 > 0 && (t * 0.8 - k * 0.35) % 3 < 1.2;
    ctx.save();
    ctx.globalAlpha = tw(b, 0.6 + k * 0.05, 0.3);
    ctx.beginPath();
    ctx.moveTo(x, 960);
    ctx.lineTo(x + 180, 960);
    ctx.lineTo(x + 210, 990);
    ctx.lineTo(x + 180, 1020);
    ctx.lineTo(x, 1020);
    ctx.lineTo(x + 30, 990);
    ctx.closePath();
    ctx.fillStyle = on ? rgba(pal.primary, lit(o, 0.55)) : rgba(pal.primary, 0.1);
    ctx.fill();
    ctx.restore();
  }
  return [tops[0] || [600, 400], tops[2] || [900, 400], tops[4] || [700, 520], tops[6] || [500, 600], tops[8] || [900, 700], [1420, 120]];
}

// ===================================================================== logistics

function logistics(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  const r = rng(o.seed + 31);
  // map plane with contour lines
  const M = (u: number, v: number): Pt => {
    const y = lerp(330, 1080, Math.pow(v, 1.3));
    const xl = lerp(500, -400, (y - 330) / 750);
    const xr = lerp(1420, 2320, (y - 330) / 750);
    return [lerp(xl, xr, u), y];
  };
  ctx.save();
  ctx.globalAlpha = tw(b, 0, 0.4);
  for (let k = 0; k < 9; k++) {
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const u = i / 60;
      const v = 0.08 + k * 0.1 + Math.sin(u * 7 + k * 1.3) * 0.025;
      const p = M(u, v);
      i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]);
    }
    ctx.strokeStyle = rgba(pal.ink, 0.05);
    ctx.stroke();
  }
  ctx.restore();
  // nodes + routes
  const nodes: Pt[] = [];
  for (let i = 0; i < 9; i++) nodes.push(M(0.1 + r() * 0.8, 0.05 + r() * 0.75));
  const routes: [number, number][] = [[0, 1], [1, 2], [2, 3], [1, 4], [4, 5], [5, 6], [3, 7], [6, 8], [4, 7]];
  const rb = tw(b, 0.15, 0.6, E.io);
  routes.forEach(([i, j], k) => {
    const a = nodes[i];
    const c = nodes[j];
    const mid: Pt = [(a[0] + c[0]) / 2 + (r() - 0.5) * 120, (a[1] + c[1]) / 2 - 40];
    const pts = bez(a, mid, mid, c, 24);
    ctx.save();
    ctx.strokeStyle = rgba(pal.primary, lit(o, 0.55));
    ctx.lineWidth = 2;
    trim(ctx, pts, 0, clamp(rb * 1.4 - k * 0.04));
    ctx.stroke();
    ctx.restore();
    const ph = (t * (0.08 + (k % 3) * 0.03) + k * 0.31) % 1;
    if (rb > 0.6) {
      const p = along(pts, ph);
      const q = along(pts, Math.min(1, ph + 0.01));
      const ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate(ang);
      ctx.fillStyle = rgba(pal.accent, lit(o, 0.95));
      rr(ctx, -12, -5, 24, 10, 3);
      ctx.fill();
      ctx.restore();
      glow(ctx, p[0], p[1], 30, pal.accent, lit(o, 0.4));
    }
  });
  nodes.forEach(([x, y], i) => {
    const a = tw(b, 0.1 + i * 0.05, 0.3, E.outBack);
    glow(ctx, x, y, 60, pal.primary, lit(o, 0.35) * a);
    circ(ctx, x, y, 7 * clamp(a));
    ctx.fillStyle = rgba(pal.primary, lit(o, 1));
    ctx.fill();
  });
  // warehouse racks foreground-left
  ctx.save();
  ctx.globalAlpha = tw(b, 0.4, 0.4);
  for (let k = 0; k < 3; k++) {
    const x = 80 + k * 150;
    const y = 640 + k * 40;
    vol(ctx, o, () => rr(ctx, x, y, 120, 320, 4), 'rgba(0,0,0,0)', rgba(pal.primary, 0.4));
    for (let s = 0; s < 4; s++) {
      ctx.strokeStyle = rgba(pal.primary, lit(o, 0.4));
      ctx.beginPath();
      ctx.moveTo(x, y + 80 * s);
      ctx.lineTo(x + 120, y + 80 * s);
      ctx.stroke();
      for (let q = 0; q < 2; q++) {
        if ((k + s + q) % 3 === 0) continue;
        vol(ctx, o, () => rr(ctx, x + 10 + q * 55, y + 80 * s + 22, 46, 56, 3), mix(pal.bg, pal.accent, 0.35), rgba(pal.accent, 0.5));
      }
    }
  }
  ctx.restore();
  return nodes.slice(0, 6).map(([x, y]) => [x, y - 50] as Pt);
}

// ===================================================================== agri

function agri(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  const horizon = 520;
  // sun
  const sb = tw(b, 0, 0.7, E.io);
  const sunY = lerp(horizon + 60, horizon - 140, sb);
  glow(ctx, 1260, sunY, 520, pal.accent, lit(o, 0.32));
  circ(ctx, 1260, sunY, 70);
  ctx.fillStyle = rgba(pal.accent, lit(o, 0.85) * sb);
  ctx.fill();
  // horizon cut
  ctx.fillStyle = o.mode === 'wire' ? 'rgba(0,0,0,0)' : mix(pal.bg, '#000000', 0.15);
  ctx.fillRect(0, horizon, W, H - horizon);
  // furrows
  const vx = 960;
  const rows = 22;
  for (let i = -rows; i <= rows; i++) {
    const xb = vx + i * 120;
    const a = tw(b, 0.1 + Math.abs(i) * 0.01, 0.4);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = rgba(pal.secondary, lit(o, 0.55));
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(vx + i * 4, horizon);
    ctx.quadraticCurveTo(vx + i * 40, horizon + 200, xb, H);
    ctx.stroke();
    // plants along the row
    for (let k = 1; k < 9; k++) {
      const u = k / 9;
      const y = horizon + Math.pow(u, 1.8) * (H - horizon);
      const x = lerp(vx + i * 4, xb, Math.pow(u, 1.5));
      const grow = tw(b, 0.25 + u * 0.3 + Math.abs(i) * 0.005, 0.4, E.outBack);
      const s = (2 + u * 26) * clamp(grow);
      if (s < 0.5) continue;
      const sway = Math.sin(t * 1.5 + i + k) * 0.08;
      ctx.strokeStyle = rgba(pal.primary, lit(o, 0.75));
      ctx.lineWidth = Math.max(1, u * 3);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x - s * 0.6, y - s * 0.6, x - s * (0.9 + sway), y - s * 1.1);
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + s * 0.6, y - s * 0.6, x + s * (0.9 - sway), y - s * 1.1);
      ctx.moveTo(x, y);
      ctx.lineTo(x + sway * s, y - s * 1.4);
      ctx.stroke();
    }
    ctx.restore();
  }
  // agro-processing / food processing: the plant where the crop is received, processed, stored and dispatched
  if (/process|food|mill|dairy|storage|packag|agro/.test(o.hint || '')) {
    const pa = tw(b, 0.15, 0.45);
    const dark = o.mode === 'wire' ? 'rgba(0,0,0,0)' : mix(pal.bg, '#000000', 0.35);
    const edge = rgba(pal.accent, lit(o, 0.55));
    ctx.save();
    ctx.globalAlpha = pa;
    ctx.lineWidth = 2;
    // silos (receipt and storage of the crop)
    [[1340, 210], [1420, 250], [1500, 230]].forEach(([x, h]) => {
      ctx.beginPath();
      ctx.rect(x - 32, horizon - h, 64, h);
      ctx.moveTo(x - 32, horizon - h);
      ctx.quadraticCurveTo(x, horizon - h - 34, x + 32, horizon - h);
      ctx.fillStyle = dark;
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.stroke();
      for (let k = 1; k < 4; k++) {
        ctx.beginPath();
        ctx.moveTo(x - 32, horizon - (h * k) / 4);
        ctx.lineTo(x + 32, horizon - (h * k) / 4);
        ctx.strokeStyle = rgba(pal.accent, lit(o, 0.2));
        ctx.stroke();
      }
    });
    // processing shed with a sawtooth roof, lit windows
    const sx0 = 1560;
    const sw2 = 260;
    ctx.beginPath();
    ctx.moveTo(sx0, horizon);
    ctx.lineTo(sx0, horizon - 120);
    for (let k = 0; k < 4; k++) {
      ctx.lineTo(sx0 + (k + 1) * (sw2 / 4), horizon - 170);
      ctx.lineTo(sx0 + (k + 1) * (sw2 / 4), horizon - 120);
    }
    ctx.lineTo(sx0 + sw2, horizon);
    ctx.closePath();
    ctx.fillStyle = dark;
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.stroke();
    for (let k = 0; k < 6; k++) {
      ctx.fillStyle = rgba(pal.accent, lit(o, 0.35 + 0.25 * Math.sin(t * 0.7 + k)));
      ctx.fillRect(sx0 + 18 + k * 40, horizon - 80, 22, 26);
    }
    // conveyor from the fields up into the plant, with produce moving along it
    const c0: Pt = [1180, horizon + 70];
    const c1: Pt = [1470, horizon - 150];
    ctx.strokeStyle = edge;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(c0[0], c0[1]);
    ctx.lineTo(c1[0], c1[1]);
    ctx.stroke();
    for (let k = 0; k < 6; k++) {
      const u = (t * 0.12 + k / 6) % 1;
      circ(ctx, lerp(c0[0], c1[0], u), lerp(c0[1], c1[1], u) - 7, 5);
      ctx.fillStyle = rgba(pal.primary, lit(o, 0.8));
      ctx.fill();
    }
    // store with stacked sacks (storage and dispatch)
    ctx.fillStyle = dark;
    ctx.fillRect(1840, horizon - 90, 150, 90);
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2;
    ctx.strokeRect(1840, horizon - 90, 150, 90);
    for (let r2 = 0; r2 < 3; r2++)
      for (let k = 0; k < 4 - r2; k++) {
        rr(ctx, 1700 + r2 * 14 + k * 30, horizon + 30 - r2 * 18, 26, 18, 6);
        ctx.fillStyle = mix(pal.secondary, '#000000', 0.35);
        ctx.fill();
        ctx.strokeStyle = rgba(pal.accent, lit(o, 0.4));
        ctx.stroke();
      }
    ctx.restore();
  }
  // palms on the horizon when the company works with coconut / palm crops
  if (/coconut|palm|coco/.test(o.hint || '')) {
    [[260, horizon, 1.2], [420, horizon, 0.9], [1620, horizon, 1.1], [1760, horizon, 0.8]].forEach(([x, y, s], i) => {
      ctx.save();
      ctx.globalAlpha = tw(b, 0.3 + i * 0.05, 0.4);
      ctx.translate(x, y);
      ctx.scale(s, s);
      ctx.strokeStyle = o.mode === 'wire' ? rgba(pal.primary, 0.6) : mix(pal.bg, '#000000', 0.5);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(14, -120, 4, -240);
      ctx.stroke();
      for (let k = 0; k < 7; k++) {
        const a = -Math.PI / 2 + (k - 3) * 0.48 + Math.sin(t + k) * 0.04;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(4, -240);
        ctx.quadraticCurveTo(4 + Math.cos(a) * 60, -240 + Math.sin(a) * 60 - 20, 4 + Math.cos(a) * 120, -240 + Math.sin(a) * 90 + 40);
        ctx.stroke();
      }
      ctx.restore();
    });
  }
  return [[420, 640], [960, 600], [1500, 640], [600, 820], [1320, 820], [1260, sunY - 110]];
}

// ===================================================================== construction

function construction(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  // blueprint grid
  ctx.save();
  ctx.strokeStyle = rgba(pal.accent, 0.05);
  for (let x = 0; x < W; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();
  // isometric frame rising floor by floor
  const iso = (x: number, y: number, z: number): Pt => [900 + (x - y) * 1.0, 820 + (x + y) * 0.5 - z];
  const floors = 7;
  const fb = tw(b, 0.1, 0.8, E.linear) * floors;
  const cols: [number, number][] = [[0, 0], [240, 0], [480, 0], [0, 200], [240, 200], [480, 200]];
  for (let f = 0; f < floors; f++) {
    const a = clamp(fb - f);
    if (a <= 0) break;
    const z0 = f * 80;
    const z1 = z0 + 80 * a;
    ctx.save();
    ctx.strokeStyle = rgba(pal.primary, lit(o, 0.8));
    ctx.lineWidth = 3;
    cols.forEach(([x, y]) => {
      const p0 = iso(x - 240, y - 100, z0);
      const p1 = iso(x - 240, y - 100, z1);
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.stroke();
    });
    if (a >= 1) {
      const slab = [iso(-240, -100, z1), iso(240, -100, z1), iso(240, 100, z1), iso(-240, 100, z1)];
      vol(ctx, o, () => pathOf(ctx, [...slab, slab[0]]), rgba(pal.primary, 0.06 + f * 0.01), rgba(pal.primary, 0.5));
    }
    ctx.restore();
  }
  const topZ = Math.min(floors, fb) * 80;
  glow(ctx, iso(0, 0, topZ)[0], iso(0, 0, topZ)[1], 200, pal.primary, lit(o, 0.2));
  // crane
  ctx.save();
  ctx.globalAlpha = tw(b, 0.05, 0.4);
  ctx.strokeStyle = rgba(pal.ink, lit(o, 0.5));
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(1420, 980);
  ctx.lineTo(1420, 140);
  ctx.lineTo(700, 140);
  ctx.moveTo(1420, 140);
  ctx.lineTo(1600, 140);
  ctx.stroke();
  for (let y = 980; y > 160; y -= 40) {
    ctx.beginPath();
    ctx.moveTo(1405, y);
    ctx.lineTo(1435, y - 40);
    ctx.stroke();
  }
  const hx = 900 + Math.sin(t * 0.5) * 120;
  ctx.beginPath();
  ctx.moveTo(hx, 140);
  ctx.lineTo(hx, 380 - topZ * 0.2);
  ctx.stroke();
  ctx.restore();
  return [[620, 560], [1180, 560], iso(-240, 100, 0), iso(240, -100, 0), [1420, 110], [900, 960]];
}

// ===================================================================== retail / hospitality / education / agency / enterprise

function arcade(ctx: Ctx, o: WorldOpts, warm: boolean): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  const anchors: Pt[] = [];
  for (let i = 0; i < 4; i++) {
    const x = 250 + i * 380;
    const a = tw(b, 0.05 + i * 0.1, 0.4, E.outCubic);
    ctx.save();
    ctx.globalAlpha = a;
    vol(ctx, o, () => {
      ctx.beginPath();
      ctx.moveTo(x, 900);
      ctx.lineTo(x, 420);
      ctx.arc(x + 150, 420, 150, Math.PI, 0);
      ctx.lineTo(x + 300, 900);
      ctx.closePath();
    }, mix(pal.bg, warm ? '#7a232e' : '#592d58', 0.5), rgba(pal.primary, 0.5));
    // shelves with goods
    for (let s = 0; s < 4; s++) {
      const y = 520 + s * 100;
      ctx.strokeStyle = rgba(pal.primary, lit(o, 0.35));
      ctx.beginPath();
      ctx.moveTo(x + 30, y);
      ctx.lineTo(x + 270, y);
      ctx.stroke();
      for (let q = 0; q < 5; q++) {
        if ((i + s + q) % 4 === 0) continue;
        const col = [pal.primary, pal.accent, pal.secondary][(i + q + s) % 3];
        vol(ctx, o, () => rr(ctx, x + 40 + q * 46, y - 52 - ((q * 7) % 12), 34, 52 + ((q * 7) % 12), 4), mix(pal.bg, col, 0.55), rgba(col, 0.6));
      }
    }
    ctx.restore();
    glow(ctx, x + 150, 480, 260, pal.primary, lit(o, 0.12) * a);
    anchors.push([x + 150, 360]);
  }
  // light sweep
  const sx = ((t * 0.18) % 1.4) * W - 200;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(sx - 140, 0, sx + 140, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, `rgba(255,255,255,${lit(o, 0.06)})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 300, W, 620);
  ctx.restore();
  // floor reflection
  ctx.fillStyle = rgba(pal.primary, lit(o, 0.05));
  ctx.fillRect(0, 900, W, 4);
  return anchors.concat([[960, 980], [1700, 300]]);
}

function facade(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  const x0 = 520;
  const y0 = 180;
  const cols = 9;
  const rows = 7;
  ctx.save();
  ctx.globalAlpha = tw(b, 0, 0.4);
  vol(ctx, o, () => rr(ctx, x0 - 30, y0 - 30, cols * 100 + 40, rows * 90 + 60, 10), mix(pal.bg, '#ffffff', 0.03), rgba(pal.primary, 0.3));
  ctx.restore();
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const k = i * rows + j;
      const on = tw(b, 0.1 + ((k * 37) % 60) / 100, 0.2) * (0.6 + 0.4 * Math.sin(t * 0.6 + k));
      ctx.fillStyle = o.mode === 'wire' ? 'rgba(0,0,0,0)' : rgba(pal.primary, 0.08 + on * 0.5);
      ctx.fillRect(x0 + i * 100, y0 + j * 90, 72, 60);
      if (o.mode === 'wire') {
        ctx.strokeStyle = rgba(pal.primary, 0.4);
        ctx.strokeRect(x0 + i * 100, y0 + j * 90, 72, 60);
      }
    }
  glow(ctx, x0 + 450, y0 + 320, 520, pal.primary, lit(o, 0.12));
  // guest / learner path
  const path = bez([120, 1040], [500, 900], [900, 1000], [960, 830], 30);
  ctx.save();
  ctx.setLineDash([3, 14]);
  ctx.strokeStyle = rgba(pal.accent, lit(o, 0.6));
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  trim(ctx, path, 0, tw(b, 0.3, 0.6));
  ctx.stroke();
  ctx.restore();
  const p = along(path, (t * 0.1) % 1);
  glow(ctx, p[0], p[1], 40, pal.accent, lit(o, 0.8) * tw(b, 0.4, 0.3));
  return [[x0 + 100, y0 - 70], [x0 + 450, y0 - 70], [x0 + 800, y0 - 70], [300, 900], [1600, 820], [960, 1000]];
}

function workspace(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  const r = rng(o.seed + 41);
  // skyline far
  ctx.save();
  ctx.globalAlpha = tw(b, 0, 0.4) * 0.8;
  let x = 0;
  while (x < W) {
    const w = 60 + r() * 120;
    const h = 120 + r() * 260;
    vol(ctx, o, () => ctx.rect(x, 560 - h, w - 8, h), mix(pal.bg, '#ffffff', 0.03), rgba(pal.primary, 0.08));
    x += w;
  }
  ctx.restore();
  // team nodes on a floor
  if (!o.noGrid) floorGrid(ctx, 560, pal.primary, 0.05, t, { vx: 960 });
  const nodes: Pt[] = [];
  for (let i = 0; i < 8; i++) nodes.push([260 + (i % 4) * 460 + (i >= 4 ? 200 : 0), i < 4 ? 690 : 880]);
  const lb = tw(b, 0.3, 0.5);
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      if ((i + j) % 3) continue;
      ctx.save();
      ctx.globalAlpha = lb;
      ctx.strokeStyle = rgba(pal.primary, lit(o, 0.22));
      pathOf(ctx, [nodes[i], nodes[j]]);
      ctx.stroke();
      ctx.restore();
      const ph = (t * 0.3 + i * 0.2 + j * 0.1) % 1;
      const p: Pt = [lerp(nodes[i][0], nodes[j][0], ph), lerp(nodes[i][1], nodes[j][1], ph)];
      ctx.save();
      ctx.globalAlpha = lb * lit(o, 0.9);
      ctx.fillStyle = mix(pal.bg, pal.ink, 0.85);
      rr(ctx, p[0] - 9, p[1] - 12, 18, 24, 2);
      ctx.fill();
      ctx.restore();
    }
  nodes.forEach(([nx, ny], i) => {
    const a = tw(b, 0.1 + i * 0.05, 0.3, E.outBack);
    ctx.save();
    ctx.globalAlpha = clamp(a);
    vol(ctx, o, () => rr(ctx, nx - 70, ny - 10, 140, 34, 8), mix(pal.bg, pal.secondary, 0.4), rgba(pal.primary, 0.4));
    circ(ctx, nx, ny - 40, 18);
    ctx.fillStyle = rgba(pal.primary, lit(o, 0.9));
    ctx.fill();
    ctx.restore();
    glow(ctx, nx, ny - 30, 80, pal.primary, lit(o, 0.15) * a);
  });
  return nodes.slice(0, 6).map(([nx, ny]) => [nx, ny - 90] as Pt);
}

// ===================================================================== mining

/** an open pit cut in benches, a haul road down its wall with a truck on it, an excavator at the face, and on the
 *  right the crusher, the conveyor up to the stockpile and the head frame */
function mining(ctx: Ctx, o: WorldOpts): Pt[] {
  const { t, pal } = o;
  const b = o.build;
  const earth = (k: number) => mix(pal.bg, '#9a7a58', 0.16 + k * 0.07);
  const cx = 720;
  const top = 650;
  // the benches: each ring narrower and lower, built from the rim down
  const rings = 5;
  for (let i = 0; i < rings; i++) {
    const a = tw(b, 0.05 + i * 0.08, 0.35, E.outCubic);
    if (a <= 0) break;
    const w = 640 - i * 108;
    const y = top + i * 46;
    vol(ctx, o, () => {
      ctx.beginPath();
      ctx.ellipse(cx, y, w, 70 - i * 8, 0, 0, Math.PI * 2);
    }, earth(rings - i), rgba(pal.primary, 0.25), a);
  }
  // the haul road, spiralling down the benches
  const road: Pt[] = [];
  for (let k = 0; k <= 60; k++) {
    const u = k / 60;
    const i = u * (rings - 1);
    const w = 640 - i * 108 - 30;
    const ang = Math.PI * (0.15 + u * 1.7);
    road.push([cx + Math.cos(ang) * w, top + i * 46 + Math.sin(ang) * (62 - i * 8)]);
  }
  ctx.save();
  ctx.globalAlpha *= tw(b, 0.4, 0.4);
  ctx.strokeStyle = rgba(mix(pal.primary, '#ffffff', 0.2), lit(o, 0.5));
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 3;
  ctx.beginPath();
  road.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.stroke();
  ctx.restore();
  // a haul truck climbing the road with its load
  const ph = 1 - ((t * 0.05) % 1);
  const tp = road[Math.min(road.length - 1, Math.floor(ph * (road.length - 1)))];
  ctx.save();
  ctx.globalAlpha *= tw(b, 0.6, 0.4);
  vol(ctx, o, () => rr(ctx, tp[0] - 34, tp[1] - 30, 54, 22, 4), mix(pal.bg, '#e5a23b', 0.7), rgba(pal.ink, 0.4));
  vol(ctx, o, () => rr(ctx, tp[0] + 20, tp[1] - 36, 18, 28, 3), mix(pal.bg, '#e5a23b', 0.55), rgba(pal.ink, 0.4));
  for (const dx of [-22, 4, 28]) {
    circ(ctx, tp[0] + dx, tp[1] - 6, 8);
    ctx.fillStyle = rgba('#111111', lit(o, 0.9));
    ctx.fill();
  }
  ctx.restore();
  // the excavator at the face, at the bottom of the pit
  const ex = cx - 80;
  const ey = top + (rings - 1) * 46;
  const sw = Math.sin(t * 0.8) * 0.25;
  ctx.save();
  ctx.globalAlpha *= tw(b, 0.5, 0.4);
  vol(ctx, o, () => rr(ctx, ex - 40, ey - 44, 80, 34, 5), mix(pal.bg, '#e5a23b', 0.6), rgba(pal.ink, 0.4));
  vol(ctx, o, () => rr(ctx, ex - 46, ey - 12, 92, 14, 6), mix(pal.bg, '#333333', 0.6));
  ctx.strokeStyle = rgba(mix(pal.bg, '#e5a23b', 0.7), lit(o, 1));
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  const j1: Pt = [ex + 30 + Math.cos(-0.9 + sw) * 90, ey - 40 + Math.sin(-0.9 + sw) * 90];
  const j2: Pt = [j1[0] + Math.cos(0.9 + sw) * 70, j1[1] + Math.sin(0.9 + sw) * 70];
  ctx.beginPath();
  ctx.moveTo(ex + 30, ey - 40);
  ctx.lineTo(j1[0], j1[1]);
  ctx.lineTo(j2[0], j2[1]);
  ctx.stroke();
  ctx.restore();
  // the plant: crusher, conveyor up to the stockpile, head frame
  const px = 1470;
  ctx.save();
  ctx.globalAlpha *= tw(b, 0.3, 0.4);
  vol(ctx, o, () => {
    ctx.beginPath();
    ctx.moveTo(px - 90, 860);
    ctx.lineTo(px - 90, 640);
    ctx.lineTo(px - 120, 600);
    ctx.lineTo(px + 40, 600);
    ctx.lineTo(px + 10, 640);
    ctx.lineTo(px + 10, 860);
    ctx.closePath();
  }, metal(ctx, o, px - 120, 600, px + 40, 860), rgba(pal.primary, 0.4));
  ctx.strokeStyle = rgba(pal.primary, lit(o, 0.7));
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(px + 10, 760);
  ctx.lineTo(px + 300, 560);
  ctx.stroke();
  for (let k = 0; k < 6; k++) {
    const u = (t * 0.12 + k / 6) % 1;
    glow(ctx, lerp(px + 10, px + 300, u), lerp(752, 552, u), 8, mix(pal.primary, '#ffd36a', 0.5), lit(o, 0.8));
  }
  vol(ctx, o, () => {
    ctx.beginPath();
    ctx.moveTo(px + 180, 860);
    ctx.lineTo(px + 300, 580);
    ctx.lineTo(px + 420, 860);
    ctx.closePath();
  }, earth(3), rgba(pal.primary, 0.3));
  // the head frame (lattice tower)
  ctx.strokeStyle = rgba(pal.ink, lit(o, 0.45));
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px - 300, 860);
  ctx.lineTo(px - 260, 520);
  ctx.lineTo(px - 220, 860);
  for (let y = 820; y > 540; y -= 40) {
    ctx.moveTo(px - 300 + (860 - y) * 0.118, y);
    ctx.lineTo(px - 220 - (860 - y) * 0.118, y - 40);
  }
  ctx.stroke();
  circ(ctx, px - 260, 520, 14);
  ctx.stroke();
  ctx.restore();
  glow(ctx, cx, top + 120, 360, pal.primary, lit(o, 0.12) * tw(b, 0.2, 0.6));
  return [[cx - 300, top - 40], [ex, ey - 90], [cx + 340, top - 30], [px - 40, 580], [px + 300, 540], [px - 260, 500]];
}

// ===================================================================== dispatch

export function drawWorld(ctx: Ctx, world: string, o: WorldOpts): Pt[] {
  ctx.save();
  let anchors: Pt[];
  switch (world) {
    case 'fluid':
      anchors = fluid(ctx, o);
      break;
    case 'foundry':
      anchors = foundry(ctx, o);
      break;
    case 'machining':
      anchors = machining(ctx, o);
      break;
    case 'textile':
      anchors = textile(ctx, o);
      break;
    case 'electrical':
      anchors = electrical(ctx, o);
      break;
    case 'healthcare':
      anchors = healthcare(ctx, o);
      break;
    case 'software':
      anchors = software(ctx, o);
      break;
    case 'logistics':
      anchors = logistics(ctx, o);
      break;
    case 'mining':
      anchors = mining(ctx, o);
      break;
    case 'agri':
      anchors = agri(ctx, o);
      break;
    case 'construction':
      anchors = construction(ctx, o);
      break;
    case 'retail':
      anchors = arcade(ctx, o, false);
      break;
    case 'hospitality':
    case 'education':
      anchors = facade(ctx, o);
      break;
    default:
      anchors = workspace(ctx, o);
  }
  ctx.restore();
  return anchors;
}

/** ECI threads woven through a world's anchors (used by the transformation finale and connected scenes) */
export function threads(ctx: Ctx, anchors: Pt[], pal: Pal, t: number, p: number) {
  const hub: Pt = [W / 2, 140];
  anchors.forEach((a, i) => {
    const pts = bez(hub, [hub[0] + (a[0] - hub[0]) * 0.2, hub[1] + 260], [a[0], a[1] - 220], a, 30);
    neon(ctx, () => trim(ctx, pts, 0, clamp(p * 1.3 - i * 0.06)), pal.brand, 1.6, 0.8);
    const ph = (t * 0.45 + i * 0.17) % 1;
    if (p > 0.7) {
      const q = along(pts, ph);
      glow(ctx, q[0], q[1], 24, pal.brand, 0.8);
    }
    glow(ctx, a[0], a[1], 50, pal.brand, 0.35 * clamp(p * 1.4 - i * 0.06));
  });
  glow(ctx, hub[0], hub[1], 120, pal.brand, 0.5 * p);
}
