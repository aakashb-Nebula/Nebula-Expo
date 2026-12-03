/**
 * A small software 3D stage drawn on the film's 2D canvas: flat-shaded faces, painter-sorted, with hairline edges, so
 * a scene reads as a lit technical model (the technique of the SpectraPlast film kit, written for this engine).
 * y is up. Usage: `const k = K3(ctx, cam); k.box(…); …; k.flush();`
 *
 * Cost: a few hundred faces per frame at most; colours are parsed once (hexRgb is cached) and nothing is allocated per
 * face beyond its projected points.
 */
import { clamp, glow, hexRgb, lerp, mix } from './core';

type Ctx = CanvasRenderingContext2D;

export type V3 = [number, number, number];
type Proj = [number, number, number, number]; // screen x, screen y, depth, scale

export interface Cam3 {
  yaw?: number; // radians about y
  pitch?: number; // radians, > 0 looks down
  dist?: number;
  f?: number; // focal length in design pixels
  tx?: number; ty?: number; tz?: number; // the target
  cx?: number; cy?: number; // where the target sits on screen
  light?: V3;
}

interface Xf { r: number[]; t: V3 }
interface Face {
  q: Proj[]; z: number; col?: string; k?: number; edge?: string; lw?: number; a: number;
  line?: string; glowR?: number; fn?: (x: number, y: number, s: number) => void;
}
export interface At { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; s?: number; a?: number }
export interface FaceOpts { edge?: string; lw?: number; two?: boolean; glow?: number; bias?: number; a?: number; top?: string; side?: string; noBottom?: boolean }

const TAU = Math.PI * 2;
const RING: Record<number, [number, number][]> = {};
const ring = (n: number) => (RING[n] ||= Array.from({ length: n + 1 }, (_, i) => [Math.cos((i / n) * TAU), Math.sin((i / n) * TAU)] as [number, number]));

export const EDGE = 'rgba(0,0,0,0.38)';
export const EDGE_LIGHT = 'rgba(255,255,255,0.16)';

export class Stage3 {
  private faces: Face[] = [];
  private stack: [Xf | null, number][] = [];
  private M: Xf | null = null;
  private alpha = 1;
  private c: Required<Cam3> & { cy0: number; sy0: number; cp: number; sp: number; l: V3 };

  constructor(private ctx: Ctx, cam: Cam3) {
    const c = { yaw: 0.6, pitch: 0.5, dist: 60, f: 1500, tx: 0, ty: 0, tz: 0, cx: 960, cy: 540, light: [-0.4, 0.8, 0.5] as V3, ...cam };
    const l = Math.hypot(...c.light) || 1;
    this.c = { ...c, cy0: Math.cos(c.yaw), sy0: Math.sin(c.yaw), cp: Math.cos(c.pitch), sp: Math.sin(c.pitch), l: c.light.map((v) => v / l) as V3 };
  }

  /** world point → screen (null when behind the camera) */
  p(x: number, y: number, z: number): Proj | null {
    const c = this.c;
    x -= c.tx; y -= c.ty; z = c.tz - z;
    const x1 = x * c.cy0 - z * c.sy0;
    const z1 = x * c.sy0 + z * c.cy0;
    const y2 = y * c.cp + z1 * c.sp;
    const z2 = -y * c.sp + z1 * c.cp + c.dist;
    if (z2 < 0.5) return null;
    const s = c.f / z2;
    return [c.cx + x1 * s, c.cy - y2 * s, z2, s];
  }

  /** a local transform for the shapes drawn inside fn: translate, rotate (Ry·Rx·Rz), scale, fade */
  at(t: At, fn: () => void) {
    const P = this.M;
    const cx = Math.cos(t.rx || 0), sx = Math.sin(t.rx || 0), cy = Math.cos(t.ry || 0), sy = Math.sin(t.ry || 0), cz = Math.cos(t.rz || 0), sz = Math.sin(t.rz || 0);
    const s = t.s == null ? 1 : t.s;
    const R = [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx].map((v) => v * s);
    const T: V3 = [t.x || 0, t.y || 0, t.z || 0];
    let m: Xf;
    if (!P) m = { r: R, t: T };
    else {
      const q = P.r;
      const r: number[] = [];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(q[i * 3] * R[j] + q[i * 3 + 1] * R[3 + j] + q[i * 3 + 2] * R[6 + j]);
      m = { r, t: [0, 1, 2].map((i) => q[i * 3] * T[0] + q[i * 3 + 1] * T[1] + q[i * 3 + 2] * T[2] + P.t[i]) as V3 };
    }
    this.stack.push([P, this.alpha]);
    this.M = m;
    this.alpha *= t.a == null ? 1 : t.a;
    try {
      fn();
    } finally {
      const [pm, pa] = this.stack.pop()!;
      this.M = pm;
      this.alpha = pa;
    }
  }

  private w(v: V3): V3 {
    const m = this.M;
    if (!m) return v;
    const r = m.r;
    return [r[0] * v[0] + r[1] * v[1] + r[2] * v[2] + m.t[0], r[3] * v[0] + r[4] * v[1] + r[5] * v[2] + m.t[1], r[6] * v[0] + r[7] * v[1] + r[8] * v[2] + m.t[2]];
  }

  /** where a local point lands on screen (for labels drawn after flush) */
  screen(v: V3): Proj | null {
    const w = this.w(v);
    return this.p(w[0], w[1], w[2]);
  }

  /** one polygon, counter-clockwise seen from outside */
  face(pts: V3[], col: string, o: FaceOpts = {}) {
    if (this.alpha <= 0.004) return;
    const w = pts.map((v) => this.w(v));
    const q: Proj[] = [];
    for (const v of w) {
      const p = this.p(v[0], v[1], v[2]);
      if (!p) return;
      q.push(p);
    }
    let ar = 0;
    for (let i = 0, n = q.length; i < n; i++) {
      const a = q[i], b = q[(i + 1) % n];
      ar += a[0] * b[1] - b[0] * a[1];
    }
    if (ar >= 0 && !o.two) return; // facing away
    let nx = 0, ny = 0, nz = 0; // Newell's normal
    for (let i = 0, m = w.length; i < m; i++) {
      const a = w[i], b = w[(i + 1) % m];
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const L = this.c.l;
    let d = nx * L[0] + ny * L[1] + nz * L[2];
    if (o.two) d = Math.abs(d);
    const k = o.glow ? lerp(0.42 + 0.58 * Math.max(0, d), 1.25, o.glow) : 0.34 + 0.66 * Math.max(0, d) + 0.06 * Math.max(0, ny);
    let z = 0;
    for (const s of q) z += s[2];
    this.faces.push({ q, z: z / q.length + (o.bias || 0), col, k, edge: o.edge, lw: o.lw || 1, a: this.alpha * (o.a == null ? 1 : o.a) });
  }

  line(a: V3, b: V3, col: string, lw = 2, o: { bias?: number; a?: number } = {}) {
    const p = this.w(a), r = this.w(b);
    const q0 = this.p(p[0], p[1], p[2]), q1 = this.p(r[0], r[1], r[2]);
    if (!q0 || !q1) return;
    this.faces.push({ q: [q0, q1], z: (q0[2] + q1[2]) / 2 + (o.bias || 0), line: col, lw, a: this.alpha * (o.a == null ? 1 : o.a) });
  }

  /** a soft light at a point in space, depth-sorted with the faces */
  light(v: V3, r: number, col: string, a: number) {
    const w = this.w(v), q = this.p(w[0], w[1], w[2]);
    if (q && a > 0.004) this.faces.push({ q: [q], z: q[2] - 0.5, glowR: r * q[3], col, a: a * this.alpha });
  }

  /** any 2D drawing at a 3D point, depth-sorted: fn(screen x, screen y, scale) */
  sprite(v: V3, fn: (x: number, y: number, s: number) => void, bias = 0) {
    const w = this.w(v), q = this.p(w[0], w[1], w[2]);
    if (q) this.faces.push({ q: [q], z: q[2] + bias, fn, a: this.alpha });
  }

  /** a box standing on (x, y, z): width along x, height along y, depth along z */
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: string, o: FaceOpts = {}) {
    const a = x - w / 2, b = x + w / 2, e = y + h, c = z - d / 2, f = z + d / 2, top = o.top || col, sd = o.side || col;
    this.face([[a, e, c], [a, e, f], [b, e, f], [b, e, c]], top, o);
    if (!o.noBottom) this.face([[a, y, c], [b, y, c], [b, y, f], [a, y, f]], col, o);
    this.face([[a, y, c], [a, e, c], [b, e, c], [b, y, c]], col, o);
    this.face([[a, y, f], [b, y, f], [b, e, f], [a, e, f]], col, o);
    this.face([[a, y, c], [a, y, f], [a, e, f], [a, e, c]], sd, o);
    this.face([[b, y, c], [b, e, c], [b, e, f], [b, y, f]], sd, o);
  }

  /** a profile [[r, y], …] (bottom to top) turned about y */
  lathe(prof: [number, number][], col: string | string[], seg = 14, o: FaceOpts = {}) {
    const T = ring(seg);
    for (let j = 0; j < prof.length - 1; j++) {
      const [r0, y0] = prof[j], [r1, y1] = prof[j + 1];
      const cc = Array.isArray(col) ? col[j] || col[col.length - 1] : col;
      for (let i = 0; i < seg; i++) {
        const a = T[i], b = T[i + 1];
        this.face([[a[0] * r0, y0, a[1] * r0], [a[0] * r1, y1, a[1] * r1], [b[0] * r1, y1, b[1] * r1], [b[0] * r0, y0, b[1] * r0]], cc, o);
      }
    }
    const [rt, yt] = prof[prof.length - 1];
    if (rt > 0.01) this.face(T.slice(0, seg).reverse().map((v) => [v[0] * rt, yt, v[1] * rt] as V3), Array.isArray(col) ? col[col.length - 1] : col, o);
  }

  /** a cylinder along an axis, centred at (x, y, z) */
  cyl(x: number, y: number, z: number, r: number, len: number, axis: 'x' | 'y' | 'z', col: string, seg = 14, o: FaceOpts = {}) {
    this.at({ x, y, z, rz: axis === 'x' ? -Math.PI / 2 : 0, rx: axis === 'z' ? Math.PI / 2 : 0 }, () => {
      this.lathe([[0.001, -len / 2], [r, -len / 2], [r, len / 2]], col, seg, o);
    });
  }

  /** a floor grid, drawn behind everything standing on it */
  grid(size: number, step: number, col: string, lw = 1, y = 0, a = 1) {
    for (let v = -size; v <= size + 1e-6; v += step) {
      this.line([v, y, -size], [v, y, size], col, lw, { bias: 4000, a });
      this.line([-size, y, v], [size, y, v], col, lw, { bias: 4000, a });
    }
  }

  /** draws everything, far to near */
  flush() {
    const g = this.ctx;
    const F = this.faces;
    F.sort((m, n) => n.z - m.z);
    g.save();
    g.lineJoin = 'round';
    const ga = g.globalAlpha;
    for (const f of F) {
      if (f.a <= 0.004) continue;
      g.globalAlpha = ga * clamp(f.a);
      if (f.fn) {
        f.fn(f.q[0][0], f.q[0][1], f.q[0][3]);
        continue;
      }
      if (f.glowR) {
        glow(g, f.q[0][0], f.q[0][1], f.glowR, f.col!, 1);
        continue;
      }
      if (f.line) {
        g.beginPath();
        g.moveTo(f.q[0][0], f.q[0][1]);
        g.lineTo(f.q[1][0], f.q[1][1]);
        g.strokeStyle = f.line;
        g.lineWidth = f.lw!;
        g.stroke();
        continue;
      }
      g.beginPath();
      g.moveTo(f.q[0][0], f.q[0][1]);
      for (let i = 1; i < f.q.length; i++) g.lineTo(f.q[i][0], f.q[i][1]);
      g.closePath();
      const fill = shade(f.col!, f.k!);
      g.fillStyle = fill;
      g.fill();
      g.strokeStyle = f.edge || fill;
      g.lineWidth = f.edge ? f.lw! : 0.7;
      g.stroke();
    }
    g.restore();
    F.length = 0;
  }
}

export const K3 = (ctx: Ctx, cam: Cam3) => new Stage3(ctx, cam);

/** a face colour at a light level, as a CSS string; levels are quantised (1/64) so each string is built once */
const SHADES = new Map<string, string>();
function shade(col: string, k: number): string {
  const q = Math.round(k * 64);
  const key = col + '|' + q;
  let s = SHADES.get(key);
  if (!s) {
    const c = hexRgb(col);
    const kk = q / 64;
    s = `rgb(${Math.min(255, c[0] * kk) | 0},${Math.min(255, c[1] * kk) | 0},${Math.min(255, c[2] * kk) | 0})`;
    if (SHADES.size > 4000) SHADES.clear();
    SHADES.set(key, s);
  }
  return s;
}

// ------------------------------------------------------------------ models (generic shapes, no product or brand)

export const P3 = {
  steel: '#8d9a9c', steelD: '#4f5b60', dark: '#1f272b', black: '#161b1e', white: '#e6edf0', carton: '#b98d5a', wood: '#a07a4c',
  yellow: '#f0b429', red: '#e5534b', blue: '#3a78d6', teal: '#2bb3a3', floor: '#121a1d', glass: '#2b4a52', panel: '#2a3439',
};

/** a machining / process cell: a body with a door window, a spindle and a control panel. on: running light 0..1,
 *  alarm: 0..1 red, shake: vibration amplitude (units) */
export function mMachine(k: Stage3, t: At, o: { on?: number; alarm?: number; shake?: number; col?: string; time?: number; accent?: string } = {}) {
  const tm = o.time || 0;
  const sh = (o.shake || 0) * Math.sin(tm * 47);
  k.at({ ...t, x: (t.x || 0) + sh * 0.15 }, () => {
    const col = o.col || '#c9d2d4';
    k.box(0, 0, 0, 10, 1, 7, P3.dark, { edge: EDGE });
    k.box(0, 1, 0, 9, 6.2, 6.2, col, { edge: EDGE, top: '#dfe6e8' });
    // the door window, lit from inside while running
    const lit = clamp(o.on ?? 1);
    k.face([[-3.6, 2.2, 3.12], [1.2, 2.2, 3.12], [1.2, 6.2, 3.12], [-3.6, 6.2, 3.12]], lit > 0.5 ? '#3d6f78' : P3.glass, { edge: EDGE, glow: 0.35 * lit, bias: -0.05 });
    // the control panel
    k.box(3.3, 2.4, 3.2, 2.0, 3.4, 0.5, P3.panel, { edge: EDGE });
    k.face([[2.5, 4.0, 3.46], [4.1, 4.0, 3.46], [4.1, 5.4, 3.46], [2.5, 5.4, 3.46]], o.alarm ? '#ff6b5e' : o.accent || '#3fb8a8', { glow: 0.8, bias: -0.1 });
    // the beacon on top: green while running, red on alarm
    const al = clamp(o.alarm || 0);
    k.cyl(3.6, 7.6, -2.2, 0.35, 0.9, 'y', al > 0.3 ? P3.red : '#3fd18a', 8, { glow: 0.9 });
    if (al > 0.05) k.light([3.6, 8.2, -2.2], 3 + 2 * Math.sin(tm * 9) ** 2, '#ff5a4e', 0.75 * al);
    else if (lit > 0.3) k.light([3.6, 8.2, -2.2], 1.6, '#3fd18a', 0.45 * lit);
  });
}

/** a pump on its motor (an industrial centrifugal set): motor cylinder, coupling, volute */
export function mPump(k: Stage3, t: At, o: { alarm?: number; shake?: number; time?: number; col?: string } = {}) {
  const tm = o.time || 0;
  const sh = (o.shake || 0) * Math.sin(tm * 53);
  k.at({ ...t, z: (t.z || 0) + sh * 0.12 }, () => {
    k.box(0, 0, 0, 16, 0.8, 6, P3.dark, { edge: EDGE });
    k.cyl(-3.2, 3.4, 0, 2.5, 7, 'x', o.col || '#3c6f9e', 16, { edge: EDGE });
    for (let i = 0; i < 6; i++) k.cyl(-5.8 + i * 1.05, 3.4, 0, 2.7, 0.25, 'x', '#2f5a80', 16);
    k.cyl(1.4, 3.4, 0, 0.7, 2.2, 'x', P3.steel, 10);
    k.cyl(4.4, 3.4, 0, 2.9, 2.6, 'x', '#b9c3c6', 18, { edge: EDGE });
    k.cyl(4.4, 6.8, 0, 0.9, 2.4, 'y', '#9aa5a8', 10);
    k.cyl(7.0, 3.4, 0, 0.9, 2.4, 'x', '#9aa5a8', 10);
    const al = clamp(o.alarm || 0);
    if (al > 0.05) k.light([-3.2, 3.4, 2.8], 4.5, '#ff5a4e', 0.55 * al * (0.6 + 0.4 * Math.sin(tm * 8)));
  });
}

/** a conveyor along x: frame, legs and a belt whose slats move by `off` */
export function mConveyor(k: Stage3, t: At, o: { len?: number; wid?: number; h?: number; off?: number; col?: string } = {}) {
  const L = o.len || 30, w = o.wid || 4, h = o.h || 3;
  k.at(t, () => {
    for (const s of [-1, 1]) {
      k.box(0, h - 0.6, s * (w / 2 + 0.2), L, 0.6, 0.3, P3.steelD, { edge: EDGE });
      for (let x = -L / 2 + 1.5; x <= L / 2 - 1.5; x += Math.max(5, (L - 3) / Math.max(1, Math.round((L - 3) / 8)))) k.box(x, 0, s * (w / 2 + 0.2), 0.4, h - 0.6, 0.4, P3.black);
    }
    k.box(0, h - 0.35, 0, L, 0.3, w, o.col || '#2c3a40', { edge: EDGE });
    const pitch = 2.4;
    const off = ((o.off || 0) % pitch + pitch) % pitch;
    for (let x = -L / 2 + off; x < L / 2; x += pitch) k.line([x, h - 0.03, -w / 2], [x, h - 0.03, w / 2], 'rgba(255,255,255,0.10)', 1.2);
  });
}

/** a carton (work in progress / goods) */
export function mCarton(k: Stage3, x: number, y: number, z: number, s = 1, col = P3.carton) {
  k.box(x, y, z, 2.2 * s, 1.7 * s, 2.2 * s, col, { edge: 'rgba(60,35,10,0.45)' });
  k.face([[x - 1.1 * s, y + 1.71 * s, z - 0.18 * s], [x - 1.1 * s, y + 1.71 * s, z + 0.18 * s], [x + 1.1 * s, y + 1.71 * s, z + 0.18 * s], [x + 1.1 * s, y + 1.71 * s, z - 0.18 * s]], '#d9b98a', { bias: -0.05 });
}

/** a person: walk is a phase (radians), helmet colour optional */
export function mPerson(k: Stage3, t: At, o: { col?: string; walk?: number; helmet?: string | false } = {}) {
  const sw = Math.sin(o.walk || 0) * 0.45;
  k.at(t, () => {
    k.box(-0.5, 0, sw, 0.8, 2.8, 0.9, '#27322d');
    k.box(0.5, 0, -sw, 0.8, 2.8, 0.9, '#27322d');
    k.box(0, 2.8, 0, 2.2, 3, 1.3, o.col || P3.teal, { edge: EDGE });
    k.box(-1.4, 3.1, -sw * 0.7, 0.6, 2.5, 0.7, o.col || P3.teal);
    k.box(1.4, 3.1, sw * 0.7, 0.6, 2.5, 0.7, o.col || P3.teal);
    k.at({ y: 5.9 }, () => k.lathe([[0.1, 0], [0.75, 0.3], [0.85, 0.9], [0.6, 1.5]], '#b98a66', 8));
    if (o.helmet !== false) k.at({ y: 6.9 }, () => k.lathe([[1.0, 0], [0.9, 0.4], [0.5, 0.8]], (o.helmet as string) || P3.yellow, 8));
  });
}

/** a system as a building block (ERP, MES, …): a cabinet with a lit screen face */
export function mSystem(k: Stage3, t: At, o: { h?: number; col?: string; lit?: number; screen?: string } = {}) {
  const h = o.h || 6;
  k.at(t, () => {
    k.box(0, 0, 0, 4.4, h, 3.4, o.col || '#2b363c', { edge: EDGE_LIGHT, top: '#3a4850' });
    const lit = clamp(o.lit ?? 0.6);
    k.face([[-1.7, h * 0.45, 1.72], [1.7, h * 0.45, 1.72], [1.7, h - 0.6, 1.72], [-1.7, h - 0.6, 1.72]], o.screen || '#3fb8a8', { glow: lit, bias: -0.05 });
    for (let i = 0; i < 3; i++) k.line([-1.6, 0.6 + i * 0.5, 1.73], [1.6, 0.6 + i * 0.5, 1.73], 'rgba(255,255,255,0.12)', 1);
  });
}

/** a storage tank (the data lake) whose content rises with `fill` 0..1 */
export function mTank(k: Stage3, t: At, o: { r?: number; h?: number; fill?: number; col?: string; liquid?: string } = {}) {
  const r = o.r || 6, h = o.h || 7, f = clamp(o.fill || 0);
  k.at(t, () => {
    k.lathe([[r + 0.6, 0], [r + 0.6, 0.6]], '#2a3439', 24, { edge: EDGE });
    if (f > 0.02) k.at({ y: 0.6 }, () => k.lathe([[0.01, 0], [r - 0.15, 0], [r - 0.15, h * f]], o.liquid || '#2aa6b8', 24, { glow: 0.55 }));
    // the glass wall: only its outline, so the rising content shows through
    const T = ring(24);
    for (let i = 0; i < 24; i += 2) k.line([T[i][0] * r, 0.6, T[i][1] * r], [T[i][0] * r, 0.6 + h, T[i][1] * r], 'rgba(220,240,245,0.18)', 1);
    for (const y of [0.6, 0.6 + h]) for (let i = 0; i < 24; i++) k.line([T[i][0] * r, y, T[i][1] * r], [T[i + 1][0] * r, y, T[i + 1][1] * r], 'rgba(220,240,245,0.4)', 1.4);
  });
}

// ------------------------------------------------------------------ mining (shared by the opening, Stage 4 and Stage 6)

const EARTH = ['#8a6a4a', '#9a7a58', '#a88a66', '#7d5f42'];

/** an open pit cut in benches, centred at the local origin, going down from y = 0 */
export function mPit(k: Stage3, t: At, o: { r?: number; benches?: number; step?: number } = {}) {
  const r = o.r || 18, n = o.benches || 4, st = o.step || 3;
  const prof: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const ro = r - i * (r / (n + 1));
    const ri = ro - (r / (n + 1)) * 0.45;
    prof.push([ro, -i * st], [ri, -i * st], [ri, -(i + 1) * st]);
  }
  prof.push([0.01, -n * st]);
  k.at(t, () => k.lathe(prof, prof.slice(0, -1).map((_, j) => EARTH[j % 4]), 20, { two: true, edge: 'rgba(40,25,10,0.25)' }));
}

/** a haul truck heading +x, its body loaded when load > 0 */
export function mHaulTruck(k: Stage3, t: At, o: { load?: number; col?: string } = {}) {
  const col = o.col || '#e5a23b';
  k.at(t, () => {
    k.box(0, 1.6, 0, 8, 0.8, 3.6, '#3a3f42', { edge: EDGE });
    k.box(-0.8, 2.4, 0, 5.6, 2.2, 3.8, col, { edge: EDGE, top: '#c98a2e' });
    if ((o.load ?? 1) > 0.05) k.box(-0.8, 4.6, 0, 5 * (o.load ?? 1), 0.9, 3.2, EARTH[1], { edge: 'rgba(40,25,10,0.3)' });
    k.box(3.3, 2.4, 0, 1.8, 2.8, 3.4, mix(col, '#ffffff', 0.15), { edge: EDGE });
    k.face([[4.21, 3.6, -1.2], [4.21, 3.6, 1.2], [4.21, 4.8, 1.2], [4.21, 4.8, -1.2]], '#3d6f78', { glow: 0.3, bias: -0.05 });
    for (const x of [-2.8, 2.6]) for (const z of [-2.1, 2.1]) k.cyl(x, 1.4, z, 1.4, 0.9, 'z', '#1c1f21', 12);
  });
}

/** a hydraulic excavator: tracks, a turning body, boom, stick and bucket. swing turns the body; dig 0..1 curls */
export function mExcavator(k: Stage3, t: At, o: { swing?: number; dig?: number; col?: string } = {}) {
  const col = o.col || '#e5a23b';
  const d = o.dig || 0;
  k.at(t, () => {
    for (const z of [-1.8, 1.8]) k.box(0, 0, z, 7, 1.2, 1.4, '#2a2e30', { edge: EDGE });
    k.at({ y: 1.2, ry: o.swing || 0 }, () => {
      k.box(-0.6, 0, 0, 5.4, 2.2, 4, col, { edge: EDGE, top: '#c98a2e' });
      k.box(1.2, 2.2, -1.1, 1.8, 2, 1.6, mix(col, '#ffffff', 0.12), { edge: EDGE });
      k.at({ x: 2, y: 1.6, rz: 0.75 - d * 0.35 }, () => {
        k.box(3, -0.5, 0, 6, 1, 1, col, { edge: EDGE });
        k.at({ x: 6, rz: -1.9 + d * 0.6 }, () => {
          k.box(2.4, -0.4, 0, 4.8, 0.8, 0.8, col, { edge: EDGE });
          k.box(5, -0.8, 0, 1.4, 1.6, 1.8, '#4f5b60', { edge: EDGE });
        });
      });
    });
  });
}

/** a primary crusher with its feed hopper */
export function mCrusher(k: Stage3, t: At) {
  k.at(t, () => {
    k.box(0, 0, 0, 8, 5, 7, '#9aa5a8', { edge: EDGE, top: '#b9c3c6' });
    k.box(0, 5, 0, 5, 3, 5, '#7d8a8e', { edge: EDGE });
    k.lathe([[1.6, 8], [4.2, 10.5]], '#5b676b', 4, { two: true, edge: EDGE });
  });
}

/** a stockpile cone (h: height) */
export function mStockpile(k: Stage3, t: At, o: { h?: number; col?: string } = {}) {
  const h = o.h || 6;
  k.at(t, () => k.lathe([[h * 1.25, 0], [0.2, h]], o.col || EARTH[2], 14, { edge: 'rgba(40,25,10,0.2)' }));
}

/** a drill rig: crawler base and mast */
export function mDrill(k: Stage3, t: At, o: { col?: string } = {}) {
  const col = o.col || '#d9483b';
  k.at(t, () => {
    k.box(0, 0, 0, 4.5, 1.2, 3.6, '#2a2e30', { edge: EDGE });
    k.box(-0.4, 1.2, 0, 3.4, 1.8, 3, col, { edge: EDGE });
    k.box(1.6, 1.2, 0, 0.7, 11, 0.7, col, { edge: EDGE });
  });
}
