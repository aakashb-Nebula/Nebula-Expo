/**
 * Cinema core: one clock, deterministic drawing helpers for a 1920x1080 canvas.
 * Everything here is pure (given t) so the same frame renders identically live, in stills and in export.
 */

export const W = 1920;
export const H = 1080;

export const FONT = {
  display: '"Space Grotesk Variable", "Segoe UI", sans-serif',
  serif: '"Fraunces Variable", Georgia, serif',
  ui: '"Inter Variable", "Segoe UI", sans-serif',
  mono: '"JetBrains Mono", Consolas, monospace',
  // the genuine ECI product typefaces (frontend/src/styles.css in the ECI repo)
  eci: '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", "Segoe UI", sans-serif',
  eciMono: '"DM Mono", "JetBrains Mono", Consolas, monospace',
};

// ------------------------------------------------------------------ timing

export const E = {
  linear: (x: number) => x,
  io: (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  outCubic: (x: number) => 1 - Math.pow(1 - x, 3),
  inCubic: (x: number) => x * x * x,
  outExpo: (x: number) => (x === 1 ? 1 : 1 - Math.pow(2, -10 * x)),
  inExpo: (x: number) => (x === 0 ? 0 : Math.pow(2, 10 * x - 10)),
  ioExpo: (x: number) =>
    x === 0 ? 0 : x === 1 ? 1 : x < 0.5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2,
  outBack: (x: number) => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2),
  sine: (x: number) => -(Math.cos(Math.PI * x) - 1) / 2,
  outQuint: (x: number) => 1 - Math.pow(1 - x, 5),
};

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, x: number) => a + (b - a) * x;
export const prog = (t: number, a: number, b: number) => (b <= a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));
/** eased tween starting at `start` seconds lasting `dur` seconds */
export const tw = (t: number, start: number, dur: number, ease: (x: number) => number = E.outCubic) =>
  ease(prog(t, start, start + dur));
/** in/out envelope: 0 → 1 over [a, a+din], 1 → 0 over [b-dout, b] */
export const env = (t: number, a: number, b: number, din = 0.5, dout = 0.5) =>
  Math.min(tw(t, a, din, E.outCubic), 1 - tw(t, b - dout, dout, E.inCubic));

export function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

export function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** smooth 1-D value noise */
export function vn(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const r = (n: number) => {
    const s = Math.sin((n + seed * 131.7) * 127.1) * 43758.5453;
    return s - Math.floor(s);
  };
  const u = f * f * (3 - 2 * f);
  return lerp(r(i), r(i + 1), u);
}

// ------------------------------------------------------------------ colour

const _hex = new Map<string, [number, number, number]>();
export function hexRgb(hex: string): [number, number, number] {
  const hit = _hex.get(hex);
  if (hit) return hit;
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  const v: [number, number, number] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  if (_hex.size > 2000) _hex.clear();
  _hex.set(hex, v);
  return v;
}
// alpha in 1/500 steps: invisible differences, but a small set of strings reused frame after frame
const _rgba = new Map<string, string>();
export function rgba(hex: string, a: number): string {
  const q = Math.round(clamp(a) * 500);
  const k = hex + '|' + q;
  let v = _rgba.get(k);
  if (v === undefined) {
    const [r, g, b] = hexRgb(hex);
    v = `rgba(${r},${g},${b},${q / 500})`;
    if (_rgba.size > 20000) _rgba.clear();
    _rgba.set(k, v);
  }
  return v;
}
const _mix = new Map<string, string>();
export function mix(h1: string, h2: string, x: number): string {
  const k = h1 + '|' + h2 + '|' + Math.round(x * 1000);
  let v = _mix.get(k);
  if (v === undefined) {
    const a = hexRgb(h1);
    const b = hexRgb(h2);
    const c = a.map((u, i) => Math.round(lerp(u, b[i], x)));
    v = '#' + c.map((u) => u.toString(16).padStart(2, '0')).join('');
    if (_mix.size > 20000) _mix.clear();
    _mix.set(k, v);
  }
  return v;
}
export function luminance(hex: string): number {
  const [r, g, b] = hexRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToHex(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return '#' + f(0) + f(8) + f(4);
}

/** make sure a brand accent reads on a dark background without washing out its hue */
export function liftForDark(hex: string): string {
  const [h, s, l] = rgbToHsl(...hexRgb(hex));
  return hslToHex(h, Math.max(s, 0.55), clamp(Math.max(l, 0.56), 0, 0.68));
}

// ------------------------------------------------------------------ type

export function font(family: string, size: number, weight = 500, style = ''): string {
  return `${style ? style + ' ' : ''}${weight} ${Math.round(size)}px ${family}`;
}

export function txt(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  f: string,
  fill: string,
  align: CanvasTextAlign = 'left',
  alpha = 1,
  baseline: CanvasTextBaseline = 'alphabetic',
) {
  if (alpha <= 0.001 || !s) return;
  ctx.save();
  ctx.globalAlpha *= clamp(alpha);
  ctx.font = f;
  ctx.fillStyle = fill;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(s, x, y);
  ctx.restore();
}

/** letter-spaced mono caps label */
export function label(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  fill: string,
  size = 15,
  alpha = 1,
  align: CanvasTextAlign = 'left',
  spacing = 0.22,
  maxW = 0,
) {
  if (alpha <= 0.001 || !s) return;
  ctx.save();
  ctx.globalAlpha *= clamp(alpha);
  const up = s.toUpperCase();
  // within maxW: tighten the tracking first, then the size, so an eyebrow never runs into its neighbour
  let sp = size * spacing;
  let w = mw(ctx, up, font(FONT.mono, size, 500)) + sp * (up.length - 1);
  if (maxW > 0 && w > maxW) {
    sp = size * 0.08;
    while (size > 10 && mw(ctx, up, font(FONT.mono, size, 500)) + sp * (up.length - 1) > maxW) size -= 1;
    w = mw(ctx, up, font(FONT.mono, size, 500)) + sp * (up.length - 1);
    if (w > maxW) logLayout(`label overflow: ${s}`);
  }
  ctx.font = font(FONT.mono, size, 500);
  ctx.fillStyle = fill;
  ctx.textBaseline = 'alphabetic';
  let cx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  const fch = font(FONT.mono, size, 500);
  for (const ch of up) {
    ctx.fillText(ch, cx, y);
    cx += mw(ctx, ch, fch) + sp;
  }
  ctx.restore();
}

const _mwCache = new Map<string, number>();
export function mw(ctx: CanvasRenderingContext2D, s: string, f: string): number {
  const k = f + '|' + s;
  const hit = _mwCache.get(k);
  if (hit !== undefined) return hit;
  ctx.save();
  ctx.font = f;
  const w = ctx.measureText(s).width;
  ctx.restore();
  if (_mwCache.size > 4000) _mwCache.clear();
  _mwCache.set(k, w);
  return w;
}

/** text that had to be shortened or squeezed while drawing (read by the film lab's layout audit) */
export const LAYOUT_LOG: string[] = [];
const logLayout = (what: string) => {
  if (LAYOUT_LOG.length < 400 && !LAYOUT_LOG.includes(what)) LAYOUT_LOG.push(what);
};

export function wrap(ctx: CanvasRenderingContext2D, s: string, f: string, maxW: number, maxLines = 99): string[] {
  const words = (s || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (mw(ctx, next, f) > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 3 && mw(ctx, last + '…', f) > maxW) last = last.slice(0, -1);
    kept[maxLines - 1] = last.replace(/[\s,;:.-]+$/, '') + '…';
    logLayout(`truncated: ${s}`);
    return kept;
  }
  return lines;
}

/**
 * Wrap a paragraph without cutting it: the font shrinks (down to `min`) until the whole text fits in maxLines.
 * Returns the lines, the font and the line height to draw them with.
 */
const _fit = new Map<string, { lines: string[]; f: string; size: number; lh: number }>();
export function fitWrap(ctx: CanvasRenderingContext2D, s: string, family: string, weight: number, size: number, maxW: number, maxLines: number, min = 18, lh = 1.36) {
  const key = `${s}|${family}|${weight}|${size}|${Math.round(maxW)}|${maxLines}|${min}|${lh}`;
  const hit = _fit.get(key);
  if (hit) return hit;
  const r = fitWrapRaw(ctx, s, family, weight, size, maxW, maxLines, min, lh);
  if (_fit.size > 3000) _fit.clear();
  _fit.set(key, r);
  return r;
}
function fitWrapRaw(ctx: CanvasRenderingContext2D, s: string, family: string, weight: number, size: number, maxW: number, maxLines: number, min = 18, lh = 1.36) {
  let z = size;
  let lines = wrap(ctx, s, font(family, z, weight), maxW, 99);
  while (lines.length > maxLines && z > min) {
    z -= 1;
    lines = wrap(ctx, s, font(family, z, weight), maxW, 99);
  }
  if (lines.length > maxLines) lines = wrap(ctx, s, font(family, z, weight), maxW, maxLines);
  return { lines, f: font(family, z, weight), size: z, lh: Math.round(z * lh) };
}

/** fit a single line by shrinking the font size */
export function fitSize(ctx: CanvasRenderingContext2D, s: string, family: string, weight: number, size: number, maxW: number, min = 18) {
  let z = size;
  while (z > min && mw(ctx, s, font(family, z, weight)) > maxW) z -= 2;
  return z;
}

/**
 * Kinetic line: characters rise and un-blur in sequence.
 * fill(i) receives the index of non-space characters only.
 */
export function kin(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  t: number,
  o: {
    family?: string;
    size: number;
    weight?: number;
    t0?: number;
    st?: number;
    align?: CanvasTextAlign;
    fill: string | ((i: number) => string);
    out?: number;
    rise?: number;
    tracking?: number;
  },
) {
  const fam = o.family || FONT.display;
  const f = font(fam, o.size, o.weight || 700);
  const st = o.st ?? 0.028;
  const t0 = o.t0 ?? 0;
  const rise = o.rise ?? o.size * 0.42;
  const tr = (o.tracking ?? -0.01) * o.size;
  const chars = [...s];
  const widths = chars.map((c) => mw(ctx, c, f));
  const total = widths.reduce((a, b) => a + b, 0) + tr * (chars.length - 1);
  let cx = o.align === 'center' ? x - total / 2 : o.align === 'right' ? x - total : x;
  let k = 0;
  ctx.save();
  ctx.font = f;
  ctx.textBaseline = 'alphabetic';
  const outA = o.out !== undefined ? 1 - tw(t, o.out, 0.45, E.inCubic) : 1;
  chars.forEach((c, i) => {
    if (c.trim()) {
      const a = tw(t, t0 + k * st, 0.55, E.outExpo);
      if (a > 0.001) {
        ctx.globalAlpha = a * outA;
        ctx.fillStyle = typeof o.fill === 'function' ? o.fill(k) : o.fill;
        ctx.fillText(c, cx, y + (1 - a) * rise);
      }
      k++;
    }
    cx += widths[i] + tr;
  });
  ctx.restore();
  return total;
}

/** typewriter reveal for UI text */
export function typed(s: string, t: number, t0: number, cps = 38): string {
  const n = Math.floor(Math.max(0, t - t0) * cps);
  return s.slice(0, n);
}

// ------------------------------------------------------------------ shapes

/**
 * Layout audit (development only): records where a solid object (document, panel, card, mascot, window) is drawn, in
 * canvas pixels and in drawing order, so a checker can find text that a later object covers. It does nothing unless
 * the film-lab audit sets `globalThis.__FILM_LAYOUT__` (the audit also records every fillText in the same order).
 */
export function mark(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, w: number, h: number, a = 1) {
  const L = (globalThis as any).__FILM_LAYOUT__;
  if (!L || a <= 0.01) return;
  const m = ctx.getTransform();
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
    xs.push(m.a * px + m.c * py + m.e);
    ys.push(m.b * px + m.d * py + m.f);
  }
  L.items.push({ type: 'obj', kind, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), a: ctx.globalAlpha * a, n: L.n++, c: ctx.canvas });
}

export function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function circ(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

/** soft additive light */
export function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string, a: number) {
  if (a <= 0.001 || r <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(col, a));
  g.addColorStop(0.35, rgba(col, a * 0.35));
  g.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

/** luminous stroke: wide faint pass + thin bright core */
export function neon(ctx: CanvasRenderingContext2D, path: () => void, col: string, width: number, a = 1) {
  if (a <= 0.001) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = rgba(col, 0.16 * a);
  ctx.lineWidth = width * 5;
  path();
  ctx.stroke();
  ctx.strokeStyle = rgba(col, 0.9 * a);
  ctx.lineWidth = width;
  path();
  ctx.stroke();
  ctx.restore();
}

export type Pt = [number, number];

const _len = new WeakMap<Pt[], number>();
export function polyLen(pts: Pt[]): number {
  const hit = _len.get(pts);
  if (hit !== undefined) return hit;
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  _len.set(pts, L);
  return L;
}

/** point at fraction u along a polyline */
export function along(pts: Pt[], u: number): Pt {
  const L = polyLen(pts) * clamp(u);
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + seg >= L) {
      const k = seg ? (L - acc) / seg : 0;
      return [lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)];
    }
    acc += seg;
  }
  return pts[pts.length - 1];
}

/** draw-on polyline from u0 to u1 */
export function trim(ctx: CanvasRenderingContext2D, pts: Pt[], u0: number, u1: number) {
  if (u1 <= u0) return;
  const total = polyLen(pts);
  const a = total * clamp(u0);
  const b = total * clamp(u1);
  let acc = 0;
  let started = false;
  ctx.beginPath();
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const seg = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const s0 = acc;
    const s1 = acc + seg;
    if (s1 >= a && s0 <= b && seg > 0) {
      const k0 = clamp((a - s0) / seg);
      const k1 = clamp((b - s0) / seg);
      const x0 = lerp(p0[0], p1[0], k0);
      const y0 = lerp(p0[1], p1[1], k0);
      if (!started) {
        ctx.moveTo(x0, y0);
        started = true;
      }
      ctx.lineTo(lerp(p0[0], p1[0], k1), lerp(p0[1], p1[1], k1));
    }
    acc = s1;
  }
}

/** sample a cubic bezier into points */
export function bez(p0: Pt, c1: Pt, c2: Pt, p1: Pt, n = 40): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const m = 1 - u;
    out.push([
      m * m * m * p0[0] + 3 * m * m * u * c1[0] + 3 * m * u * u * c2[0] + u * u * u * p1[0],
      m * m * m * p0[1] + 3 * m * m * u * c1[1] + 3 * m * u * u * c2[1] + u * u * u * p1[1],
    ]);
  }
  return out;
}

export function pathOf(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
}

// ------------------------------------------------------------------ chips & cards

export function chip(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  o: { fill?: string; stroke?: string; text: string; size?: number; alpha?: number; align?: 'left' | 'center' | 'right'; mono?: boolean; pad?: number; dot?: string },
) {
  const a = o.alpha ?? 1;
  if (a <= 0.001) return { w: 0, h: 0 };
  const size = o.size ?? 17;
  const f = o.mono ? font(FONT.mono, size, 500) : font(FONT.ui, size, 550);
  const pad = o.pad ?? size * 0.85;
  const dotW = o.dot ? size * 0.9 : 0;
  const w = mw(ctx, s, f) + pad * 2 + dotW;
  const h = size * 2.0;
  const x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
  ctx.save();
  ctx.globalAlpha *= a;
  rr(ctx, x0, y - h / 2, w, h, h / 2);
  if (o.fill) {
    ctx.fillStyle = o.fill;
    ctx.fill();
    mark(ctx, 'chip', x0, y - h / 2, w, h);
  }
  if (o.stroke) {
    ctx.strokeStyle = o.stroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  if (o.dot) {
    circ(ctx, x0 + pad + size * 0.25, y, size * 0.22);
    ctx.fillStyle = o.dot;
    ctx.fill();
  }
  ctx.font = f;
  ctx.fillStyle = o.text;
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x0 + pad + dotW, y + 1);
  ctx.restore();
  return { w, h };
}

// ------------------------------------------------------------------ icons (line icons, 24-unit grid)

export function icon(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, size: number, col: string, lw = 1.8, alpha = 1) {
  if (alpha <= 0.001) return;
  const s = size / 24;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(s, s);
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = lw / s;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const P = (d: string) => ctx.stroke(new Path2D(d));
  switch (name) {
    case 'gear':
      P('M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z');
      P('M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1');
      break;
    case 'flask':
      P('M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3M7 15h10');
      break;
    case 'chart':
      P('M4 20V10M10 20V4M16 20v-7M22 20H2');
      break;
    case 'wrench':
      P('M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 0-5-5l2.5 2.5-1 2-2 1z');
      break;
    case 'check':
      P('M4 12.5l5 5L20 6.5');
      break;
    case 'truck':
      P('M2 6h12v10H2zM14 10h4l3 3v3h-7zM6 19a2 2 0 1 0 0-.1M17 19a2 2 0 1 0 0-.1');
      break;
    case 'pen':
      P('M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3');
      break;
    case 'heart':
      P('M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z');
      break;
    case 'code':
      P('M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16');
      break;
    case 'coin':
      P('M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM9 9.5h4.5a1.8 1.8 0 0 1 0 3.5H10a1.8 1.8 0 0 0 0 3.5H15M12 7v2M12 17v-1');
      break;
    case 'people':
      P('M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.8a3 3 0 0 1 0 6M18 14c2 .6 3.5 3 3.5 6');
      break;
    case 'box':
      P('M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9');
      break;
    case 'leaf':
      P('M5 19C5 10 11 5 20 4c-1 9-6 15-15 15zM5 19l8-8');
      break;
    case 'gauge':
      P('M4 16a8 8 0 1 1 16 0M12 16l4-5M8 20h8');
      break;
    case 'doc':
      P('M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6');
      break;
    case 'db':
      P('M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3');
      break;
    case 'mail':
      P('M3 6h18v12H3zM3 6l9 7 9-7');
      break;
    case 'chat':
      P('M4 5h16v11H9l-5 4z');
      break;
    case 'shield':
      P('M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z');
      break;
    case 'lock':
      P('M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3');
      break;
    case 'mic':
      P('M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3');
      break;
    case 'cart':
      P('M3 4h3l2.5 11h10L21 8H7.5M10 20a1 1 0 1 0 0-.1M18 20a1 1 0 1 0 0-.1');
      break;
    case 'globe':
      P('M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18');
      break;
    case 'bolt':
      P('M13 2L5 13h6l-1 9 8-11h-6z');
      break;
    case 'drop':
      P('M12 3s-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11z');
      break;
    case 'spark':
      P('M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6');
      break;
    case 'user':
      P('M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4 21c0-4.4 3.6-8 8-8s8 3.6 8 8');
      break;
    case 'clock':
      P('M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7v5l3 2');
      break;
    case 'building':
      P('M4 21V5l8-2v18M12 8h8v13M7 8h2M7 12h2M7 16h2M15 12h2M15 16h2M2 21h20');
      break;
    // industry glyphs (Round 10): the same 24-unit grid and stroke as the set above
    case 'calendar':
      P('M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3M13 14h3M8 17h3');
      break;
    case 'record':
      P('M6 3h9l3 3v15H6zM15 3v3h3M12 9v6M9 12h6M9 18h6');
      break;
    case 'bed':
      P('M3 19V7M3 14h18v5M21 14a3 3 0 0 0-3-3h-8v3M6.5 11.5a1.5 1.5 0 1 0 0-.1');
      break;
    case 'ecg':
      P('M2 12h4l2-5 3 10 3-8 2 3h6');
      break;
    case 'pill':
      P('M10.5 20.5a4.95 4.95 0 0 1-7-7l6-6a4.95 4.95 0 0 1 7 7zM7 10l7 7');
      break;
    case 'stethoscope':
      P('M6 3v5a4 4 0 0 0 8 0V3M10 12v3a5 5 0 0 0 10 0v-2M20 11a2 2 0 1 0 0-.1');
      break;
    case 'invoice':
      P('M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3');
      break;
    case 'bank':
      P('M3 9l9-5 9 5M5 9v9M9 9v9M15 9v9M19 9v9M3 20h18');
      break;
    case 'card':
      P('M3 6h18v12H3zM3 10h18M6 15h4');
      break;
    case 'scale':
      P('M12 4v16M8 20h8M5 7h14M5 7l-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z');
      break;
    case 'briefcase':
      P('M3 8h18v12H3zM9 8V5h6v3M3 13h18');
      break;
    case 'folder':
      P('M3 6h6l2 2h10v11H3z');
      break;
    case 'clipboard':
      P('M8 4h8v3H8zM6 5H5v16h14V5h-1M9 12l2 2 4-4M9 17h6');
      break;
    case 'stamp':
      P('M9 4h6l-1 7h-4zM5 14h14v3H5zM6 20h12');
      break;
    case 'route':
      P('M6 19a2 2 0 1 0 0-.1M18 7a2 2 0 1 0 0-.1M6 17V9a3 3 0 0 1 3-3h4M18 9v6a3 3 0 0 1-3 3h-7');
      break;
    case 'pin':
      P('M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11zM12 8a2 2 0 1 0 0 4a2 2 0 0 0 0-4z');
      break;
    case 'pallet':
      P('M3 17h18M5 17v3M12 17v3M19 17v3M5 9h6v8H5zM13 6h6v11h-6z');
      break;
    case 'container':
      P('M2 8h20v10H2zM6 8v10M10 8v10M14 8v10M18 8v10');
      break;
    case 'lathe':
      P('M3 18h18M5 18v-8h5v8M10 12h6l2 2-2 2h-6M18 14h3M6 10V6h3v4');
      break;
    case 'conveyor':
      P('M3 15h18M5 18a2 2 0 1 0 0-.1M12 18a2 2 0 1 0 0-.1M19 18a2 2 0 1 0 0-.1M6 15v-5h5v5M13 15V8h5v7');
      break;
    case 'sensor':
      P('M12 12a1.5 1.5 0 1 0 0-.1M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9 9 0 0 0 0 13M18.5 5.5a9 9 0 0 1 0 13');
      break;
    case 'crane':
      P('M4 21V4h12l4 4M4 4l6 6M10 4v6M16 4v8M14 12h4v3h-4zM2 21h8');
      break;
    case 'excavator':
      P('M2 18h11v-4H6l-2 4M13 14l3-7 4 3-2 4M18 14l2 4h-4M5 21a1.5 1.5 0 1 0 0-.1M10 21a1.5 1.5 0 1 0 0-.1');
      break;
    case 'helmet':
      P('M4 16h16M5 16a7 7 0 0 1 14 0M12 9V6M9 7l1 3M15 7l-1 3');
      break;
    case 'turbine':
      P('M12 12V3M12 12l7.8 4.5M12 12l-7.8 4.5M12 12v9M10 21h4');
      break;
    case 'robot':
      P('M7 8h10v9H7zM12 4v4M9.5 12a1 1 0 1 0 0-.1M14.5 12a1 1 0 1 0 0-.1M10 15h4M4 11v4M20 11v4');
      break;
    case 'recycle':
      P('M8 7l4-4 4 4M12 3v8M5 13l-2 5h6M3 18l4-1M19 13l2 5h-6M21 18l-4-1');
      break;
    case 'tractor':
      P('M6 18a3 3 0 1 0 0-.1M18 19a2 2 0 1 0 0-.1M9 18h7M8 12V6h5l2 6h4v5M3 15v-3h12');
      break;
    case 'cap':
      P('M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5M22 9v5');
      break;
    case 'key':
      P('M8 14a4 4 0 1 0 0-.1M11 12l9-9M17 6l3 3M15 8l2 2');
      break;
    case 'fork':
      P('M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-2 7 0 8v10');
      break;
    case 'home':
      P('M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6');
      break;
    case 'bag':
      P('M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0');
      break;
    case 'search':
      P('M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM16 16l5 5');
      break;
    default:
      P('M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z');
  }
  ctx.restore();
}

/** pick a line icon from words in an operation / product name (data-grounded, no invention) */
export function iconFor(name: string): string {
  const s = (name || '').toLowerCase();
  const table: [RegExp, string][] = [
    [/research|r ?& ?d|design|develop|engineer/, 'flask'],
    [/test|inspect|quality|lab|calibrat/, 'gauge'],
    [/manufactur|production|assembl|machin|fabricat|cast|forg|mill|plant/, 'gear'],
    [/sales|distribut|dealer|channel|market|export/, 'chart'],
    [/service|repair|maint|support|install/, 'wrench'],
    [/logistic|transport|fleet|deliver|ship|freight|travel|tour/, 'truck'],
    [/warehouse|inventory|stock|store|supply/, 'box'],
    [/care|clinic|patient|treat|surg|therap|health|diagnos/, 'heart'],
    [/software|cloud|it |digital|code|app|data/, 'code'],
    [/finance|account|billing|invest/, 'coin'],
    [/people|hr|recruit|training|educat|learn/, 'people'],
    [/farm|crop|agri|harvest|plant|organic|coconut|food/, 'leaf'],
    [/energy|electric|power|solar|cable|switch/, 'bolt'],
    [/water|pump|fluid|irrigat|purif/, 'drop'],
    [/construct|build|project|site|real estate/, 'building'],
    [/retail|shop|e-?commerce|order/, 'cart'],
  ];
  for (const [re, ic] of table) if (re.test(s)) return ic;
  return 'spark';
}

// ------------------------------------------------------------------ atmosphere & post

/** graded background: base colour, off-centre key light, horizon haze */
export function atmosphere(ctx: CanvasRenderingContext2D, bg: string, key: string, t: number, o: { kx?: number; ky?: number; haze?: number; keyA?: number } = {}) {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const kx = (o.kx ?? 0.62) * W + Math.sin(t * 0.13) * 30;
  const ky = (o.ky ?? 0.38) * H;
  const g = ctx.createRadialGradient(kx, ky, 0, kx, ky, W * 0.75);
  g.addColorStop(0, rgba(key, o.keyA ?? 0.2));
  g.addColorStop(0.45, rgba(key, (o.keyA ?? 0.2) * 0.25));
  g.addColorStop(1, rgba(key, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  if (o.haze) {
    const h = ctx.createLinearGradient(0, H * 0.45, 0, H);
    h.addColorStop(0, rgba(key, 0));
    h.addColorStop(0.5, rgba(key, 0.05 * o.haze));
    h.addColorStop(1, rgba('#000000', 0.35));
    ctx.fillStyle = h;
    ctx.fillRect(0, 0, W, H);
  }
}

export function vignette(ctx: CanvasRenderingContext2D, strength = 0.65) {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 1.05);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

let _grain: HTMLCanvasElement | null = null;
function grainTile(): HTMLCanvasElement {
  if (_grain) return _grain;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const img = g.createImageData(256, 256);
  const r = rng(7);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.floor(r() * 255);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  _grain = c;
  return c;
}

/** animated film grain (cheap: one tiled pattern, jittered offset) */
export function grain(ctx: CanvasRenderingContext2D, t: number, a = 0.045) {
  const tile = grainTile();
  const f = Math.floor(t * 24);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.globalCompositeOperation = 'overlay';
  const pat = ctx.createPattern(tile, 'repeat');
  if (pat) {
    ctx.translate(-((f * 73) % 256), -((f * 151) % 256));
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, W + 256, H + 256);
  }
  ctx.restore();
}

/** floating dust motes in light (depth cue) */
export function motes(ctx: CanvasRenderingContext2D, t: number, seed: number, col: string, n = 40, a = 0.35) {
  const r = rng(seed);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const x0 = r() * W;
    const y0 = r() * H;
    const z = 0.3 + r() * 0.7;
    const sp = 6 + r() * 14;
    const x = (x0 + t * sp * z + Math.sin(t * 0.4 + i) * 12) % W;
    const y = (y0 - t * sp * 0.4 * z + H) % H;
    const rad = 1 + z * 2.2;
    ctx.fillStyle = rgba(col, a * z * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 2.1)));
    circ(ctx, x, y, rad);
    ctx.fill();
  }
  ctx.restore();
}

/** perspective floor grid converging to a vanishing point */
export function floorGrid(ctx: CanvasRenderingContext2D, horizon: number, col: string, a: number, t: number, opts: { vx?: number; rows?: number; cols?: number; speed?: number } = {}) {
  const vx = opts.vx ?? W / 2;
  const rows = opts.rows ?? 14;
  const cols = opts.cols ?? 26;
  ctx.save();
  ctx.strokeStyle = rgba(col, a);
  ctx.lineWidth = 1;
  for (let i = -cols; i <= cols; i++) {
    ctx.beginPath();
    ctx.moveTo(vx + i * 6, horizon);
    ctx.lineTo(vx + i * 160, H + 40);
    ctx.stroke();
  }
  const sp = opts.speed ?? 0;
  for (let j = 0; j < rows; j++) {
    const u = ((j + (t * sp) % 1) / rows);
    const y = horizon + Math.pow(u, 2.2) * (H - horizon + 60);
    ctx.globalAlpha = clamp(u * 1.6);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();
}
