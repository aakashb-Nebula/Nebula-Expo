/**
 * The opening's industry environments: one small, lit 3D diorama per sector world (shared by every company in that
 * sector — never company-specific), with its work moving. Labels name the kinds of work, as an industry example.
 * Drawn with the k3d stage on the film canvas; a few hundred faces at most.
 */
import { K3, Stage3, mMachine, mPump, mConveyor, mCarton, mPerson, mSystem, mTank, P3, EDGE, EDGE_LIGHT, mPit, mHaulTruck, mExcavator, mCrusher, mStockpile, mDrill } from './k3d';
import { clamp, lerp, rgba, mix, glow, txt, font, FONT, tw, E } from './core';
import { cgiFrame, CGI_W, CGI_H } from './cgi';

type Ctx = CanvasRenderingContext2D;
export type Family =
  | 'machining' | 'fluid' | 'foundry' | 'textile' | 'electrical' | 'energy' | 'office' | 'agency' | 'logistics' | 'agri'
  | 'construction' | 'healthcare' | 'retail' | 'hospitality' | 'education' | 'mining' | 'trading' | 'recycling'
  | 'finance' | 'professional';

/** the diorama for a plan's world (and, for the electrical world, energy producers vs equipment makers) */
export function familyOf(world: string, hint: string): Family {
  const h = hint.toLowerCase();
  switch (world) {
    case 'mining':
      return 'mining';
    case 'logistics':
      return /recycl|waste|environment/.test(h) ? 'recycling' : /trad|export|distribut|dealer|sales agenc/.test(h) ? 'trading' : 'logistics';
    case 'fluid': case 'foundry': case 'textile': case 'machining': case 'agri': case 'construction':
    case 'healthcare': case 'education':
      return world;
    case 'electrical':
      return /energy|power|utilit|solar|wind|renewabl|grid|generation/.test(h) ? 'energy' : 'electrical';
    case 'retail':
      return /hotel|hospitality|restaurant|resort|food service|catering/.test(h) ? 'hospitality' : 'retail';
    case 'agency':
      // the agency world also holds traders, exporters and equipment sellers: their floor is stock and orders
      return /trad|export|distribut|dealer|equipment sales|sales agenc/.test(h) && !/marketing|advertis|creative|media|brand/.test(h) ? 'trading' : 'agency';
    case 'software': case 'enterprise':
      // financial and professional firms get their own work floor (never a factory, never generic racks)
      if (!/software|cloud|saas|it services|erp|cad|tally/.test(h)) {
        if (/financ|bank|wealth|insur|tax|account|audit|nbfc|invest|fintech|credit|loan/.test(h)) return 'finance';
        if (/professional|consult|legal|law firm|advis|business services/.test(h)) return 'professional';
      }
      return 'office';
    case 'hospitality':
      return 'hospitality';
    default:
      return 'office';
  }
}

/** the kinds of work each diorama shows, left to right (an industry example, not the visitor's site) */
const LABELS: Record<Family, string[]> = {
  machining: ['Machining', 'Assembly', 'Quality check', 'Dispatch'],
  fluid: ['Pump assembly', 'Performance test', 'Quality check', 'Dispatch'],
  foundry: ['Melting', 'Moulding', 'Fettling', 'Dispatch'],
  textile: ['Spinning', 'Weaving', 'Inspection', 'Dispatch'],
  electrical: ['Winding', 'Assembly', 'Testing', 'Dispatch'],
  energy: ['Solar array', 'Wind turbines', 'Substation', 'To the grid'],
  office: ['Teams at work', 'Service desk', 'Systems & data', 'Delivery'],
  finance: ['Client onboarding & KYC', 'Transactions', 'Risk & compliance', 'Reports & advice'],
  professional: ['Client engagement', 'Analysis', 'Review & approval', 'Deliverables'],
  agency: ['Creative studio', 'Client review', 'Campaign data', 'Delivery'],
  logistics: ['Stock & reorder', 'Pick & pack', 'Dispatch & e-way bill', 'Shipment tracking'],
  agri: ['Fields', 'Harvest', 'Storage', 'To market'],
  construction: ['Site', 'Structure', 'Materials', 'Handover'],
  healthcare: ['Reception', 'Wards', 'Diagnostics', 'Pharmacy'],
  retail: ['Store floor', 'Stock', 'Checkout', 'Delivery'],
  hospitality: ['Reception', 'Rooms', 'Kitchen', 'Guests'],
  education: ['Classrooms', 'Admissions', 'Exams', 'Campus'],
  mining: ['Drill & blast', 'Load & haul', 'Crushing', 'Stockpile & dispatch'],
  trading: ['Enquiries & stock', 'Orders & picking', 'Dispatch & documents', 'Delivery tracking'],
  recycling: ['Collection', 'Sorting', 'Processing', 'Compliance & reporting'],
};

export interface DioramaOpts {
  a: number; // overall opacity
  t: number; // seconds
  cx: number; cy: number; // where the diorama's centre sits on screen
  accent: string; // the sector light
  build: number; // 0..1: objects rise into place, left to right
  labels: number; // 0..1: the work labels appear
  dim?: number; // 0..1: steps back (when ECI takes over)
}

/** a stage that draws nothing (the parts of a diorama that belong to the other layer) */
class NullStage extends Stage3 {
  face() {}
  line() {}
  light() {}
  sprite() {}
  flush() {}
}

type Pass = 'all' | 'static' | 'moving';
const CAM = { yaw: 0.36, pitch: 0.44, dist: 108, f: 1380, ty: 3 };
let cache: { key: string; canvas: HTMLCanvasElement } | null = null;

/**
 * Draws the diorama; returns the screen points of its work areas (for the data that rises into ECI).
 * Performance: once every object has risen into place, the still parts (machines, racks, buildings, the floor) are
 * drawn once into an offscreen layer and reused; only the moving parts (goods on the line, people, blades, vehicles,
 * travelling lights) are drawn each frame.
 */
export function drawDiorama(ctx: Ctx, fam: Family, o: DioramaOpts): [number, number][] {
  const a = o.a * (1 - 0.8 * (o.dim || 0));
  // Round 11: a family with a CGI scene is rendered by the WebGL layer (same place, same labels, same build order);
  // without one, or without WebGL, the original code-drawn diorama below is drawn
  const cg = drawCgi(ctx, fam, o, a);
  if (cg) return cg;
  if (o.build < 1) return model(ctx, fam, o, 'all', a);
  const m = ctx.getTransform();
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  const key = [fam, o.cx, o.cy, o.accent, cw, ch, m.a.toFixed(4), m.d.toFixed(4), m.e.toFixed(1), m.f.toFixed(1)].join('|');
  if (!cache || cache.key !== key) {
    const c = cache && cache.canvas.width === cw && cache.canvas.height === ch ? cache.canvas : Object.assign(document.createElement('canvas'), { width: cw, height: ch });
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cw, ch);
    g.setTransform(m);
    model(g, fam, { ...o, labels: 0 }, 'static', 1);
    cache = { key, canvas: c };
  }
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(cache.canvas, 0, 0);
  ctx.restore();
  return model(ctx, fam, o, 'moving', a);
}

/** the CGI scene for a family, composited where the diorama stands; null when there is none (use the original) */
function drawCgi(ctx: Ctx, fam: Family, o: DioramaOpts, a: number): [number, number][] | null {
  const n = 4;
  const rise = [0, 1, 2, 3].map((i) => E.outCubic(clamp(o.build * (n + 1.5) - i)));
  const m = ctx.getTransform();
  const f = cgiFrame(fam, o.accent, o.t, rise, -1, Math.hypot(m.a, m.b));
  if (!f) return null;
  const x0 = o.cx - CGI_W / 2;
  const y0 = o.cy - CGI_H / 2;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.drawImage(f.canvas, x0, y0, CGI_W, CGI_H);
  const pts = f.anchors.map((p) => {
    const q = f.project(p);
    return [x0 + q[0], y0 + q[1]] as [number, number];
  });
  const tops = f.anchors.map((p, i) => {
    const q = f.project([p[0], f.labelH[i], p[2]]);
    return [x0 + q[0], y0 + q[1]] as [number, number];
  });
  labelsAt(ctx, fam, o, pts, tops);
  ctx.restore();
  return pts;
}

/** the work areas, named (an industry example): a leader line from the work up to its label */
function labelsAt(ctx: Ctx, fam: Family, o: DioramaOpts, pts: [number, number][], tops: [number, number][]) {
  if (o.labels <= 0.01) return;
  const labs = LABELS[fam];
  // a label that would touch its left neighbour stands one line higher (long names never overlap)
  const lf = font(FONT.eci, 22, 700);
  ctx.save();
  ctx.font = lf;
  let prevR = -1e9;
  let prevY = 0;
  tops = tops.map(([x, y], i) => {
    const w = ctx.measureText(labs[i] || '').width;
    if (x - w / 2 < prevR + 16 && Math.abs(y - prevY) < 32) y = prevY - 36;
    prevR = x + w / 2;
    prevY = y;
    return [x, y] as [number, number];
  });
  ctx.restore();
  tops.forEach((p, i) => {
    const a = tw(o.labels * 5, i, 1) * (1 - 0.5 * (o.dim || 0));
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.strokeStyle = rgba(o.accent, 0.5);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pts[i]?.[0] ?? p[0], (pts[i]?.[1] ?? p[1]) - 10);
    ctx.lineTo(p[0], p[1] + 8);
    ctx.stroke();
    glow(ctx, p[0], p[1] + 8, 12, o.accent, 0.8);
    ctx.restore();
    txt(ctx, labs[i], p[0], p[1] - 4, lf, '#eef1f7', 'center', a);
  });
}

function model(ctx: Ctx, fam: Family, o: DioramaOpts, pass: Pass, alpha: number): [number, number][] {
  const real = K3(ctx, { ...CAM, cx: o.cx, cy: o.cy });
  const none = new NullStage(ctx, { ...CAM, cx: o.cx, cy: o.cy });
  const k = pass === 'moving' ? none : real; // still parts
  const m = pass === 'static' ? none : real; // moving parts
  const t = o.t;
  const rise = (i: number, n: number) => E.outCubic(clamp(o.build * (n + 1.5) - i)); // left to right
  ctx.save();
  ctx.globalAlpha *= alpha;
  // the floor: a soft pool of the sector's light with a fine grid (a lit model, not a dark slab)
  const fl = real.screen([0, 0, 0]);
  if (fl && pass !== 'moving') {
    ctx.save();
    ctx.translate(fl[0], fl[1]);
    ctx.scale(1, 0.34);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 640);
    g.addColorStop(0, rgba(o.accent, 0.22));
    g.addColorStop(1, rgba(o.accent, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 640, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  k.grid(36, 6, rgba(o.accent, 0.12), 1, 0.02, 1);
  const zones: [number, number, number][] = [[-27, 6, -4], [-9, 6, -4], [9, 6, -4], [27, 6, -4]];
  const r = [0, 1, 2, 3].map((i) => rise(i, 4));
  const at = (i: number, x: number, z: number, s = 1) => ({ x, y: (1 - r[i]) * -6, z, s, a: r[i] });
  switch (fam) {
    case 'machining':
    case 'fluid':
    case 'foundry':
    case 'textile':
    case 'electrical': {
      // one line through four kinds of work; finished goods ride the conveyor to dispatch
      mConveyor(m, { x: 2, z: 10, a: Math.min(...r) }, { len: 70, wid: 4, h: 2.4, off: t * 2.4 });
      if (fam === 'fluid') {
        mPump(k, at(0, -27, -3), { time: t });
        mPump(k, at(1, -9, -3, 0.9), { time: t, col: '#4b7fae' });
        mTank(k, at(1, -12, -14), { r: 4, h: 6, fill: 0.55 + 0.1 * Math.sin(t * 0.6), liquid: '#3a9ec0' });
      } else if (fam === 'foundry') {
        // the furnace: its mouth glows, a ladle pours
        k.at(at(0, -27, -3), () => {
          k.box(0, 0, 0, 9, 9, 8, '#8a6a55', { edge: EDGE, top: '#a7836b' });
          k.face([[-2.4, 2, 4.02], [2.4, 2, 4.02], [2.4, 5.6, 4.02], [-2.4, 5.6, 4.02]], '#ff8a3c', { glow: 1, bias: -0.1 });
          k.light([0, 4, 5], 7 + Math.sin(t * 5) * 0.8, '#ff8a3c', 0.7);
        });
        k.at(at(1, -10, -2), () => {
          k.box(0, 0, 0, 10, 3, 7, '#6c757a', { edge: EDGE });
          for (let i = 0; i < 3; i++) k.box(-3 + i * 3, 3, 0, 2.2, 1.2, 5, '#b9a58f', { edge: EDGE });
        });
      } else if (fam === 'textile') {
        k.at(at(0, -27, -3), () => {
          k.box(0, 0, 0, 12, 3.2, 5, '#c9d2d4', { edge: EDGE, top: '#dfe6e8' });
          for (let i = 0; i < 6; i++) k.cyl(-5 + i * 2, 4.2, 0, 0.6, 2, 'y', ['#e6b84a', '#5fb3c9', '#d0726a'][i % 3], 8, { glow: 0.2 });
        });
        k.at(at(1, -9, -3), () => {
          k.box(0, 0, 0, 10, 4.5, 6, '#c9d2d4', { edge: EDGE, top: '#dfe6e8' });
          k.cyl(0, 5.6, 0, 1.3, 9, 'x', '#7fb6c8', 14, { edge: EDGE });
        });
      } else if (fam === 'electrical') {
        k.at(at(0, -27, -3), () => {
          k.cyl(0, 3.2, 0, 3, 8, 'x', '#3c6f9e', 16, { edge: EDGE });
          for (let i = 0; i < 6; i++) k.cyl(-3 + i * 1.2, 3.2, 0, 3.2, 0.25, 'x', '#2f5a80', 16);
        });
        mSystem(k, at(1, -9, -3), { h: 7, col: '#c9d2d4', lit: 0.8, screen: '#3fd18a' });
      } else {
        mMachine(k, at(0, -27, -3, 0.9), { on: 1, time: t });
        mMachine(k, at(1, -9, -3, 0.9), { on: 1, time: t, accent: o.accent });
      }
      // quality check: a station with a scanning light
      k.at(at(2, 9, -2), () => {
        k.box(0, 0, 0, 8, 4, 6, '#d9e1e3', { edge: EDGE });
        k.box(0, 4, 0, 6, 0.5, 4, '#3a4a52');
      });
      m.light([9 + Math.sin(t * 1.6) * 3, 5, 1], 3, '#7ef0c8', 0.6 * r[2]);
      // dispatch: a pallet of cartons that grows, a worker
      for (let i = 0; i < 6; i++) if (r[3] > 0.2) mCarton(k, 25 + (i % 3) * 2.4, 0.2 + Math.floor(i / 3) * 1.8, -4 + (i % 2) * 0.4, 1);
      mPerson(m, { x: 18 + Math.sin(t * 0.5) * 3, z: 2, ry: Math.cos(t * 0.5) > 0 ? -Math.PI / 2 : Math.PI / 2, a: r[3] }, { walk: t * 6 });
      // goods on the line
      for (let w = 0; w < 7; w++) {
        const ph = (t * 0.05 + w / 7) % 1;
        mCarton(m, lerp(-33, 34, ph), 2.4, 10, 0.7);
      }
      break;
    }
    case 'energy': {
      // solar rows, two turbines turning, a substation, the line to the grid with energy moving along it
      for (let row = 0; row < 3; row++) for (let c = 0; c < 4; c++) {
        k.at({ ...at(0, -32 + c * 4.2, -12 + row * 7), rx: -0.45 }, () => k.box(0, 1.5, 0, 3.8, 0.25, 4.6, '#2d5d9c', { edge: 'rgba(200,230,255,0.35)', top: '#3f7fd0', glow: 0.25 }));
      }
      [-10, 2].forEach((x, i) => {
        k.at(at(1, x, -8 + i * 6), () => {
          k.lathe([[0.8, 0], [0.45, 16]], '#e6edf0', 10, { edge: EDGE });
          k.box(0, 15.4, 0.6, 1.2, 1.2, 2.4, '#e6edf0');
          m.at({ y: 16, z: 1.9, rz: t * (0.9 + i * 0.2) }, () => {
            for (let b = 0; b < 3; b++) m.at({ rz: (b * Math.PI * 2) / 3 }, () => m.box(0, 0, 0, 0.6, 8, 0.25, '#f2f6f8', { two: true }));
          });
        });
      });
      k.at(at(2, 17, -6), () => {
        k.box(0, 0, 0, 9, 0.6, 8, '#4f5b60');
        for (let i = 0; i < 3; i++) k.box(-3 + i * 3, 0.6, 0, 1.8, 4, 2.4, '#9aa5a8', { edge: EDGE });
        for (let i = 0; i < 3; i++) k.cyl(-3 + i * 3, 5.6, 0, 0.35, 1.4, 'y', '#e5c07b', 8);
      });
      // pylons to the grid
      [26, 33].forEach((x) => k.at(at(3, x, -2), () => {
        k.box(0, 0, 0, 0.6, 11, 0.6, '#9aa5a8');
        k.box(0, 9.5, 0, 5, 0.3, 0.3, '#9aa5a8');
      }));
      k.line([21, 6, -6], [26, 9.8, -2], 'rgba(230,240,245,0.5)', 1.2);
      k.line([26, 9.8, -2], [33, 9.8, -2], 'rgba(230,240,245,0.5)', 1.2);
      for (let i = 0; i < 3; i++) {
        const ph = (t * 0.35 + i / 3) % 1;
        m.light([lerp(21, 33, ph), lerp(6, 9.8, Math.min(1, ph * 2)), lerp(-6, -2, Math.min(1, ph * 2))], 1.4, '#ffd36a', 0.9 * r[3]);
      }
      break;
    }
    case 'office':
    case 'agency':
    case 'finance':
    case 'professional': {
      // teams at desks, a service desk, server racks, and requests moving between them
      for (let i = 0; i < 6; i++) {
        const x = -32 + (i % 3) * 7, z = -8 + Math.floor(i / 3) * 9;
        k.at(at(0, x, z), () => {
          k.box(0, 0, 0, 5, 2.4, 3, '#cfd7da', { edge: EDGE });
          k.box(0, 2.4, -0.8, 3.2, 2.2, 0.3, '#28343a', { edge: EDGE });
          k.face([[-1.4, 2.7, -0.64], [1.4, 2.7, -0.64], [1.4, 4.4, -0.64], [-1.4, 4.4, -0.64]], fam === 'agency' ? ['#e07a5f', '#81b29a', '#f2cc8f'][i % 3] : '#5fc9c0', { glow: 0.6 + 0.3 * Math.sin(t * 2 + i), bias: -0.05 });
        });
        mPerson(k, { ...at(0, x, z + 2.6), s: 0.85 }, { helmet: false, col: ['#5f7fbf', '#bf7f5f', '#5fbf8f'][i % 3] });
      }
      k.at(at(1, -4, 4), () => {
        k.box(0, 0, 0, 7, 3, 3, '#d9e1e3', { edge: EDGE, top: '#eef3f4' });
      });
      mPerson(k, { ...at(1, -4, 1), s: 0.9 }, { helmet: false, col: '#3fa69a' });
      if (fam === 'finance') {
        // risk & compliance: a monitoring wall of four panels, each a live bar chart (exposure, limits, alerts)
        for (let i = 0; i < 4; i++) {
          const x0 = 8 + i * 4.8;
          k.at(at(2, x0, -8), () => k.box(0, 0, 0, 4.2, 9, 0.6, '#28343a', { edge: EDGE }));
          for (let b = 0; b < 4; b++) {
            const hh = 1.2 + 5.4 * (0.5 + 0.5 * Math.sin(t * 0.9 + i * 1.7 + b * 0.8));
            m.at(at(2, x0, -8), () => m.box(-1.35 + b * 0.9, 1.2, 0.4, 0.6, hh, 0.2, b === 3 && hh > 5.8 ? '#ffb347' : '#5fc9c0', { glow: 0.5 }));
          }
        }
      } else if (fam === 'professional') {
        // review & approval: case files stacked on a review table, one being signed off
        k.at(at(2, 14, -6), () => k.box(0, 0, 0, 16, 2.6, 6, '#cfd7da', { edge: EDGE, top: '#eef3f4' }));
        for (let i = 0; i < 4; i++) k.at(at(2, 9 + i * 3.4, -6), () => { for (let l = 0; l < 3 + (i % 2); l++) k.box(0, 2.6 + l * 0.45, 0, 2.6, 0.4, 3.4, l % 2 ? '#e8e0d0' : '#d6cbb5', { edge: EDGE }); });
        mPerson(k, { ...at(2, 14, -1.5), s: 0.9 }, { helmet: false, col: '#7f6fbf' });
        m.light([9 + ((Math.floor(t * 0.6) % 4) * 3.4), 5.6, -6], 1.6, '#81b29a', 0.9);
      } else {
        for (let i = 0; i < 4; i++) mSystem(k, at(2, 8 + i * 4.8, -8), { h: 9, col: '#34444b', lit: 0.5 + 0.4 * Math.abs(Math.sin(t * 1.3 + i)), screen: '#5fc9ff' });
      }
      // a release / delivery: a box rising to the cloud
      k.at(at(3, 28, 2), () => k.box(0, 0, 0, 6, 1, 6, '#3a4a52'));
      m.at(at(3, 28, 2), () => m.box(0, 1 + (Math.sin(t) * 0.5 + 0.5) * 3, 0, 2.4, 2.4, 2.4, mix(o.accent, '#ffffff', 0.3), { glow: 0.5, edge: EDGE_LIGHT }));
      // requests moving desk → service desk → servers → delivery
      const path: [number, number, number][] = [[-25, 0.4, -4], [-4, 0.4, 4], [14, 0.4, -4], [28, 0.4, 2]];
      for (let s = 0; s < 3; s++) k.line(path[s], path[s + 1], rgba(o.accent, 0.5 * Math.min(r[s], r[s + 1])), 2);
      for (let i = 0; i < 4; i++) {
        const ph = (t * 0.22 + i / 4) % 1;
        const seg = Math.min(2, Math.floor(ph * 3));
        const u = ph * 3 - seg;
        const p = path[seg], q = path[seg + 1];
        m.light([lerp(p[0], q[0], u), 0.8, lerp(p[2], q[2], u)], 1.4, '#ffd36a', 0.9);
      }
      break;
    }
    case 'logistics':
    case 'trading':
    case 'recycling': {
      // planning & logistics (the AET reference): stock with a low bin flagged for reorder, a pick list worked at the
      // packing table, a truck at the dock with its challan and e-way bill, and the shipment tracked on its route.
      // Traders share the floor (enquiry desk instead of the dock paperwork); recycling sorts mixed loads into bales.
      for (let rck = 0; rck < 2; rck++) k.at(at(0, -32 + rck * 8, -8), () => {
        for (let lvl = 0; lvl < 3; lvl++) {
          k.box(0, lvl * 3.4, 0, 6.4, 0.3, 4, '#d08a3c');
          for (let c = 0; c < 3; c++) {
            const low = rck === 1 && lvl === 1 && c === 2; // the bin running low
            if (!low && (fam !== 'recycling' || (c + lvl) % 2)) mCarton(k, -2.1 + c * 2.1, lvl * 3.4 + 0.3, 0, 0.8, fam === 'recycling' ? '#6f8f5a' : undefined);
          }
        }
        for (const x of [-3.1, 3.1]) k.box(x, 0, 0, 0.3, 10, 4, '#3a78d6');
      });
      if (fam !== 'recycling') m.light([-24 + 2.1, 3.4 + 1.2, -8], 2.2 + Math.sin(t * 5) * 0.4, '#ffb347', 0.9 * r[0]); // reorder flag
      // pick & pack: a table with open cartons; a picker walks between the rack and the table
      k.at(at(1, -8, 0), () => {
        k.box(0, 0, 0, 8, 2.6, 4, '#cfd7da', { edge: EDGE, top: '#e6edf0' });
        for (let c = 0; c < 3; c++) mCarton(k, -2.6 + c * 2.6, 2.6, 0, 0.8);
      });
      const pw = (Math.sin(t * 0.6) + 1) / 2;
      mPerson(m, { x: lerp(-20, -10, pw), z: -3, ry: Math.cos(t * 0.6) > 0 ? -Math.PI / 2 : Math.PI / 2, a: r[1] }, { walk: t * 6, helmet: false, col: '#3f7fbf' });
      // dispatch: the dock, a truck being loaded, its paperwork beside it (challan · e-way bill)
      k.at(at(2, 10, -6), () => {
        k.box(0, 0, 0, 12, 1.2, 8, '#4f5b60', { edge: EDGE });
        k.box(-1.5, 1.2, -0.5, 9, 6, 5, '#e6edf0', { edge: EDGE });
        k.box(4.8, 1.2, -0.5, 3, 4.6, 4.8, mix(o.accent, '#2b4a52', 0.4), { edge: EDGE });
        for (const x of [-4.5, 0.5, 4.8]) k.cyl(x, 1.9, 2.1, 0.9, 0.6, 'z', P3.black, 10);
        // the documents: two sheets standing on a stand
        for (let d = 0; d < 2; d++) k.face([[-7 + d * 1.6, 2, 3.2], [-5.6 + d * 1.6, 2, 3.2], [-5.6 + d * 1.6, 4, 3.2], [-7 + d * 1.6, 4, 3.2]], '#f4f1ea', { glow: 0.3, two: true });
      });
      const load = (t * 0.25) % 1;
      mCarton(m, lerp(2, 7, load), 1.2, -1, 0.8);
      // shipment tracking: a route on the floor, the shipment moving along it, a courier van and a truck to compare
      const route: [number, number, number][] = [[20, 0.05, 8], [26, 0.05, 2], [32, 0.05, 6], [36, 0.05, -4]];
      for (let s = 0; s < 3; s++) k.line(route[s], route[s + 1], rgba(o.accent, 0.7 * r[3]), 2.2);
      const sp = (t * 0.12) % 1;
      const seg = Math.min(2, Math.floor(sp * 3));
      const su = sp * 3 - seg;
      m.light([lerp(route[seg][0], route[seg + 1][0], su), 0.6, lerp(route[seg][2], route[seg + 1][2], su)], 1.8, '#ffd36a', r[3]);
      k.at(at(3, 26, -8), () => {
        k.box(0, 0.8, 0, 4, 2.4, 2.4, '#e6edf0', { edge: EDGE });
        for (const x of [-1.2, 1.2]) k.cyl(x, 0.8, 1.3, 0.7, 0.4, 'z', P3.black, 10);
      });
      if (fam === 'recycling') k.at(at(3, 32, 10), () => { for (let i = 0; i < 4; i++) k.box((i % 2) * 2.6, Math.floor(i / 2) * 2, 0, 2.4, 2, 2.4, '#6f8f5a', { edge: EDGE }); });
      break;
    }
    case 'mining': {
      // drill & blast on the bench, load & haul out of the pit, crushing, the stockpile and dispatch
      mPit(k, { x: -16, z: -2, a: r[0] }, { r: 17, benches: 4, step: 2.6 });
      mDrill(k, at(0, -30, -12));
      mExcavator(m, { x: -14, y: -10.4, z: 0, a: r[1] }, { swing: Math.sin(t * 0.7) * 0.8, dig: (Math.sin(t * 1.4) + 1) / 2 });
      // the haul cycle: out of the pit, up the ramp, to the crusher, and back
      const path: [number, number, number][] = [[-12, -10.4, 5], [-4, -5, 9], [4, 0, 6], [10, 0, 2]];
      for (let i = 0; i < 2; i++) {
        const ph = (t * 0.06 + i * 0.5) % 1;
        const back = ph > 0.5;
        const u = back ? (1 - ph) * 2 : ph * 2;
        const seg = Math.min(2, Math.floor(u * 3));
        const su = u * 3 - seg;
        const p = path[seg], q = path[seg + 1];
        const yaw = Math.atan2(-(q[2] - p[2]), q[0] - p[0]) + (back ? Math.PI : 0);
        mHaulTruck(m, { x: lerp(p[0], q[0], su), y: lerp(p[1], q[1], su), z: lerp(p[2], q[2], su), ry: yaw, s: 0.8, a: r[1] }, { load: back ? 0 : 1 });
      }
      mCrusher(k, at(2, 12, -6));
      // the conveyor up to the stockpile, ore moving on it
      k.line([16, 6, -6], [28, 9, -6], rgba('#cfd7da', 0.8 * r[3]), 3);
      for (let i = 0; i < 4; i++) {
        const u = (t * 0.2 + i / 4) % 1;
        m.light([lerp(16, 28, u), lerp(6.4, 9.4, u), -6], 1.1, '#ffd36a', 0.8 * r[3]);
      }
      mStockpile(k, at(3, 28, -6), { h: 8 });
      mHaulTruck(k, at(3, 30, 6), { load: 1, col: '#d9483b' });
      break;
    }
    case 'agri': {
      // fields in rows, a tractor along a row, a silo, crates to market
      for (let row = 0; row < 5; row++) k.at(at(0, -18, -14 + row * 5), () => {
        k.box(0, 0, 0, 34, 0.8, 3, '#6b4f36');
        for (let c = 0; c < 11; c++) k.box(-15 + c * 3, 0.8, 0, 1.3, 1.2 + 0.3 * Math.sin(c + row), 1.4, ['#5fae5a', '#7cc46a', '#4f9a4f'][(c + row) % 3]);
      });
      const tx = -32 + ((t * 2.2) % 30);
      m.at({ ...at(1, tx, 12), ry: 0 }, () => {
        m.box(0, 1.2, 0, 4.4, 2, 2.6, '#d9483b', { edge: EDGE });
        m.box(-0.8, 3.2, 0, 2, 2, 2.4, '#2a3439');
        m.cyl(-1.4, 1.4, 1.5, 1.4, 0.6, 'z', P3.black, 12);
        m.cyl(1.6, 0.9, 1.4, 0.9, 0.5, 'z', P3.black, 10);
      });
      k.at(at(2, 14, -6), () => {
        k.lathe([[3.5, 0], [3.5, 12], [1.2, 14.5], [0.3, 15]], '#cfd7da', 16, { edge: EDGE });
      });
      k.at(at(2, 20, 2), () => k.box(0, 0, 0, 7, 5, 6, '#a07a4c', { edge: EDGE, top: '#8b2f2a' }));
      for (let i = 0; i < 6; i++) mCarton(k, 26 + (i % 3) * 2.4, (Math.floor(i / 3)) * 1.8, 8, 1, '#7a5a3a');
      break;
    }
    case 'construction': {
      // a building rising floor by floor, a tower crane carrying a load, materials, a truck
      const floors = 1 + Math.floor(o.build * 5 + t * 0.08) % 6;
      k.at(at(0, -14, -4), () => {
        for (let f = 0; f < Math.min(6, floors + 2); f++) {
          k.box(0, f * 3.2, 0, 14, 0.4, 10, '#cfd7da', { edge: EDGE });
          for (const [x, z] of [[-6.5, -4.5], [6.5, -4.5], [-6.5, 4.5], [6.5, 4.5]]) k.box(x, f * 3.2, z, 0.6, 3.2, 0.6, '#9aa5a8');
        }
      });
      k.at(at(1, 6, -10), () => {
        k.box(0, 0, 0, 1.2, 24, 1.2, P3.yellow, { edge: EDGE });
        m.at({ y: 24, ry: Math.sin(t * 0.3) * 0.9 }, () => {
          m.box(-6, 0, 0, 24, 0.9, 0.9, P3.yellow, { edge: EDGE });
          m.line([-14, 0, 0], [-14, -8 - Math.sin(t * 0.7) * 2, 0], 'rgba(230,240,245,0.6)', 1);
          m.box(-14, -10 - Math.sin(t * 0.7) * 2, 0, 3, 1.2, 1.4, '#a07a4c', { edge: EDGE });
        });
      });
      for (let i = 0; i < 5; i++) k.box(14 + (i % 3) * 2.4, Math.floor(i / 3) * 0.8, 6, 2, 0.8, 5, '#a9a296');
      k.at(at(3, 28, 0), () => {
        k.box(-2, 0.8, 0, 8, 3, 4.4, '#e5a23b', { edge: EDGE });
        k.box(3.6, 0.8, 0, 3, 4, 4.2, '#e6edf0', { edge: EDGE });
        for (const x of [-4, 3.6]) k.cyl(x, 0.8, 2.3, 0.8, 0.5, 'z', P3.black, 10);
      });
      mPerson(m, { ...at(2, 10, 4), ry: t }, { walk: t * 5, col: '#e58f3b' });
      break;
    }
    case 'healthcare': {
      k.at(at(0, -28, 2), () => k.box(0, 0, 0, 7, 3, 3, '#e6edf0', { edge: EDGE, top: '#f4f7f8' }));
      mPerson(k, { ...at(0, -28, -1), s: 0.9 }, { helmet: false, col: '#5fa8d3' });
      for (let i = 0; i < 4; i++) k.at(at(1, -15 + (i % 2) * 8, -8 + Math.floor(i / 2) * 9), () => {
        k.box(0, 0, 0, 6, 1.8, 3, '#e6edf0', { edge: EDGE });
        k.box(-2.3, 1.8, 0, 1.2, 0.6, 2.4, '#ffffff');
        k.box(3.6, 0, -1, 0.3, 4, 0.3, '#9aa5a8');
        k.face([[3, 3.2, -0.84], [4.2, 3.2, -0.84], [4.2, 4.2, -0.84], [3, 4.2, -0.84]], '#3fd18a', { glow: 0.5 + 0.5 * Math.abs(Math.sin(t * 3 + i)), bias: -0.1 });
      });
      mPerson(m, { ...at(1, -11 + Math.sin(t * 0.4) * 5, -3.5), ry: Math.cos(t * 0.4) > 0 ? Math.PI / 2 : -Math.PI / 2 }, { walk: t * 5, helmet: false, col: '#5fbfb0' });
      k.at(at(2, 9, -4), () => {
        k.box(0, 0, 0, 8, 5, 6, '#d9e1e3', { edge: EDGE });
        k.cyl(0, 5.8, 0, 2, 3, 'x', '#9aa5a8', 16);
      });
      k.at(at(3, 25, -2), () => {
        k.box(0, 0, 0, 8, 6, 4, '#cfd7da', { edge: EDGE });
        for (let l = 0; l < 3; l++) for (let c = 0; c < 4; c++) k.box(-2.7 + c * 1.8, 0.6 + l * 1.8, 2.05, 1.2, 1, 0.1, ['#e07a5f', '#81b29a', '#f2cc8f', '#5fa8d3'][(c + l) % 4]);
      });
      break;
    }
    case 'retail':
    case 'hospitality': {
      if (fam === 'retail') {
        for (let sh = 0; sh < 3; sh++) k.at(at(0, -26 + sh * 7, -6), () => {
          k.box(0, 0, 0, 2.4, 7, 9, '#cfd7da', { edge: EDGE });
          for (let l = 0; l < 3; l++) for (let c = 0; c < 4; c++) k.box(1.3, 0.8 + l * 2.2, -3.2 + c * 2.1, 0.4, 1.4, 1.6, ['#e07a5f', '#81b29a', '#f2cc8f', '#5fa8d3'][(c + l + sh) % 4]);
        });
        for (let i = 0; i < 3; i++) mPerson(m, { ...at(1, -20 + ((t * 1.5 + i * 9) % 30), 6), ry: Math.PI / 2 }, { walk: t * 6, helmet: false, col: ['#bf7f5f', '#5f7fbf', '#8f5fbf'][i] });
        k.at(at(2, 10, 0), () => { k.box(0, 0, 0, 8, 3, 3, '#e6edf0', { edge: EDGE }); k.box(2, 3, 0, 1.6, 1.4, 1, '#28343a'); });
      } else {
        k.at(at(0, -24, -6), () => {
          k.box(0, 0, 0, 14, 12, 8, '#d9e1e3', { edge: EDGE });
          for (let l = 0; l < 3; l++) for (let c = 0; c < 4; c++) k.face([[-6 + c * 3.2, 2 + l * 3.4, 4.02], [-4.2 + c * 3.2, 2 + l * 3.4, 4.02], [-4.2 + c * 3.2, 4 + l * 3.4, 4.02], [-6 + c * 3.2, 4 + l * 3.4, 4.02]], '#ffd36a', { glow: 0.4 + 0.5 * ((c * 7 + l * 3 + Math.floor(t * 0.4)) % 3 === 0 ? 1 : 0), bias: -0.1 });
        });
        k.at(at(1, -6, 4), () => k.box(0, 0, 0, 7, 3, 3, '#a07a4c', { edge: EDGE }));
        for (let i = 0; i < 3; i++) k.at(at(2, 6 + i * 6, -2 + (i % 2) * 6), () => {
          k.cyl(0, 2.6, 0, 2, 0.3, 'y', '#e6edf0', 14);
          k.cyl(0, 1.3, 0, 0.3, 2.6, 'y', '#9aa5a8', 6);
        });
      }
      k.at(at(3, 28, -2), () => {
        k.box(-1, 0.8, 0, 8, 4, 4.4, '#e6edf0', { edge: EDGE });
        for (const x of [-3.5, 2]) k.cyl(x, 0.8, 2.3, 0.8, 0.5, 'z', P3.black, 10);
      });
      break;
    }
    case 'education': {
      k.at(at(0, -18, -12), () => k.box(0, 0, 0, 16, 7, 0.6, '#e6edf0', { edge: EDGE }));
      for (let i = 0; i < 8; i++) {
        const x = -26 + (i % 4) * 5.5, z = -4 + Math.floor(i / 4) * 6;
        k.at(at(0, x, z), () => k.box(0, 0, 0, 3.6, 2.2, 2.4, '#a07a4c', { edge: EDGE }));
        mPerson(k, { ...at(0, x, z + 2.2), s: 0.75, ry: Math.PI }, { helmet: false, col: ['#5f7fbf', '#bf7f5f', '#5fbf8f', '#bf5f8f'][i % 4] });
      }
      k.at(at(1, 6, -6), () => { k.box(0, 0, 0, 6, 2.6, 3, '#d9e1e3', { edge: EDGE }); });
      k.at(at(2, 15, 4), () => { for (let p = 0; p < 4; p++) k.box(0, p * 0.5, 0, 3, 0.45, 4, ['#e6edf0', '#f2cc8f', '#e6edf0', '#81b29a'][p]); });
      k.at(at(3, 27, -6), () => {
        k.box(0, 0, 0, 12, 10, 8, '#cfd7da', { edge: EDGE });
        k.at({ y: 10 }, () => k.lathe([[6.5, 0], [0.2, 3.5]], '#8b2f2a', 4, { edge: EDGE }));
      });
      break;
    }
  }
  // the work areas, named (an industry example) and returned for the data that rises into ECI
  const labs = LABELS[fam];
  const pts: [number, number][] = [];
  zones.forEach((z, i) => {
    const p = real.screen(z);
    if (!p) return;
    pts.push([p[0], p[1]]);
  });
  real.flush();
  const tops: [number, number][] = [];
  zones.forEach((z) => {
    const p = real.screen([z[0], 13, z[2]]);
    if (p) tops.push([p[0], p[1]]);
  });
  if (tops.length === zones.length) labelsAt(ctx, fam, o, pts, tops);
  ctx.restore();
  return pts;
}

export { Stage3 };
