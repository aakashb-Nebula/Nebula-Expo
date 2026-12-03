import { drawNeb, poseFor, blendPose, NebState } from '../../../mascot/neb';
/**
 * ECI interfaces drawn in code, reproducing the genuine ECI product ("an organisation-internal AI workbench"):
 * the WORK · ECI · LEARN · ORION window switcher, the chat sidebar (New chat, My Applications, My Folders,
 * My Skills, My Tasks, Scheduled Tasks, Suggestions), the welcome screen ("From your organization"), the
 * composer (Build Mode, "Capture this solution as a reusable Skill"), tool steps, the working indicator and the
 * result cards (File, Research, Dashboard, Deck, Mail draft). ECI's identity is constant (its palette, Plus
 * Jakarta Sans + DM Mono, the brand orb); only the content changes per company (see eciContent.ts).
 *
 * Orion, ECI's hands-free voice HUD, is ported from its ReactorOrb (dashed ring, tick ring, counter-rotating
 * arc, breathing core; idle/listening/thinking/speaking) and drawn in Orion's own colours.
 *
 * No invented telemetry: dashboards show labelled empty fields, every document or file is marked SAMPLE.
 */
import { FONT, E, Pt, W, H, clamp, lerp, rgba, mix, rr, circ, glow, neon, txt, label, font, wrap, mw, icon, chip, tw, typed, trim, along, mark } from './core';
import { EciAssets, Pal } from './types';

type Ctx = CanvasRenderingContext2D;

/** genuine ECI palette (ECI repo frontend/src/styles.css) */
export const ECI = {
  primary: '#335a64',
  secondary: '#592d58',
  accent: '#7a232e',
  bg: '#f7f7f6',
  text: '#3f1932',
  muted: '#686779',
  subtle: '#e7efee',
  line: '#e2e1e6',
  card: '#ffffff',
  amb1: '#3f6e7e',
  amb2: '#8fc9de',
  amb3: '#d79a90',
  ok: '#2f7a52',
};

/** Orion HUD palette (ECI repo styles.css --orion-*) */
export const ORION = {
  bg: '#04080a',
  panel: 'rgba(14,20,24,0.78)',
  accent: '#8fc9de',
  dim: '#7a68c9',
  text: '#efecf8',
  textDim: '#c9bef0',
  border: 'rgba(143,201,222,0.28)',
  ok: '#22c55e',
  warn: '#eab308',
};

let ECI_ASSETS: EciAssets | undefined;
/** the renderer hands the loaded ECI imagery over once per frame */
export function setEciAssets(e: EciAssets | undefined) {
  ECI_ASSETS = e;
}

function drawImg(ctx: Ctx, img: HTMLImageElement | null | undefined, cx: number, cy: number, h: number, a = 1) {
  if (!img || a <= 0.001) return false;
  const w = (img.naturalWidth / img.naturalHeight) * h;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  ctx.restore();
  return true;
}

/** the genuine ECI brand orb (image); `light` picks the variant for dark surfaces */
export function eciOrb(ctx: Ctx, x: number, y: number, r: number, a = 1, light = true): boolean {
  const img = light ? ECI_ASSETS?.orbLight || ECI_ASSETS?.orb : ECI_ASSETS?.orb || ECI_ASSETS?.orbLight;
  return drawImg(ctx, img, x, y, r * 2, a);
}

export const hasEciLockup = () => !!ECI_ASSETS?.lockup;

/** ECI lockup for dark backgrounds (brand-light.png); returns false when unavailable */
export function eciLockup(ctx: Ctx, cx: number, cy: number, h: number, a = 1): boolean {
  return drawImg(ctx, ECI_ASSETS?.lockup, cx, cy, h, a);
}

/** the ECI mark: the real brand orb when loaded, else three orbital arcs around a core; optional wordmark */
export function eciMark(ctx: Ctx, x: number, y: number, r: number, pal: Pal, t: number, a = 1, word = true) {
  if (a <= 0.001) return;
  if (ECI_ASSETS?.orbLight || ECI_ASSETS?.orb) {
    ctx.save();
    ctx.globalAlpha *= a;
    glow(ctx, x, y, r * 1.6, ECI.amb2, 0.25);
    ctx.translate(x, y);
    ctx.rotate(t * 0.15);
    eciOrb(ctx, 0, 0, r * 1.05, 1, true);
    ctx.restore();
    if (word) txt(ctx, 'ECI', x, y + r * 1.85, font(FONT.eci, r * 0.9, 700), pal.ink, 'center', a);
    return;
  }
  ctx.save();
  ctx.globalAlpha *= a;
  for (let k = 0; k < 3; k++) {
    const rot = t * (0.35 + k * 0.12) * (k % 2 ? -1 : 1) + k * 2.1;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(1, 0.42 + k * 0.08);
    neon(ctx, () => {
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.82 + k * 0.12), 0.2, Math.PI * 1.55);
    }, k === 1 ? pal.accent : pal.brand, Math.max(1.5, r * 0.035), 0.9);
    ctx.restore();
  }
  glow(ctx, x, y, r * 1.4, pal.brand, 0.45);
  circ(ctx, x, y, r * 0.2);
  ctx.fillStyle = mix(pal.brand, '#ffffff', 0.6);
  ctx.fill();
  if (word) txt(ctx, 'ECI', x, y + r * 1.75, font(FONT.display, r * 0.9, 700), pal.ink, 'center');
  ctx.restore();
}

// ------------------------------------------------------------------ the genuine ECI workbench window

export const SECTIONS = ['WORK', 'ECI', 'LEARN', 'ORION'] as const;
export const NAV = ['My Applications', 'My Folders', 'My Skills', 'My Tasks', 'Scheduled Tasks', 'Suggestions'];
const NAV_ICON = ['box', 'doc', 'spark', 'check', 'clock', 'chat'];

export interface WindowOpts {
  x: number;
  y: number;
  w: number;
  h: number;
  company: string;
  pal: Pal;
  alpha?: number;
  /** active window in the switcher (default ECI) */
  section?: (typeof SECTIONS)[number];
  /** highlighted sidebar row: 'New chat' or one of NAV */
  nav?: string;
  /** recent chats listed under the nav */
  recents?: string[];
  /** highlighted recent chat */
  recentOn?: number;
  /** collapse the sidebar (narrow windows) */
  compact?: boolean;
  /** kept for older callers; ignored */
  active?: number;
  search?: string;
}

const SW_ICON: Record<string, (c: Ctx) => void> = {
  // ECI repo chat/SectionSwitcher.tsx icons, 16-unit grid
  ECI: (c) => {
    c.stroke(new Path2D('M2.4 3.2h11.2v7.4H7.4L4.6 13.2v-2.6H2.4z'));
    c.stroke(new Path2D('M5.2 6h5.6M5.2 8.2h3.4'));
  },
  LEARN: (c) => {
    c.stroke(new Path2D('M2.4 3.4h4.2c.8 0 1.4.6 1.4 1.4v8.4c0-.8-.6-1.2-1.4-1.2H2.4z'));
    c.stroke(new Path2D('M13.6 3.4H9.4c-.8 0-1.4.6-1.4 1.4v8.4c0-.8.6-1.2 1.4-1.2h4.2z'));
  },
  WORK: (c) => {
    c.stroke(new Path2D('M3.6 3.4h8.8a1.2 1.2 0 0 1 1.2 1.2v6.8a1.2 1.2 0 0 1-1.2 1.2H3.6a1.2 1.2 0 0 1-1.2-1.2V4.6a1.2 1.2 0 0 1 1.2-1.2z'));
    c.stroke(new Path2D('M2.4 6.4h11.2M6.2 6.4v6.2'));
  },
  ORION: (c) => {
    c.stroke(new Path2D('M13.8 8a5.8 5.8 0 1 1-11.6 0a5.8 5.8 0 1 1 11.6 0z'));
    c.fill(new Path2D('M9.9 8a1.9 1.9 0 1 1-3.8 0a1.9 1.9 0 1 1 3.8 0z'));
  },
};

/** the window switcher pill (WORK · ECI · LEARN · ORION), centred on cx; `dark` for the Orion HUD */
export function sectionSwitcher(ctx: Ctx, cx: number, cy: number, active: string, a = 1, dark = false, scale = 1) {
  if (a <= 0.001) return;
  const f = font(FONT.eci, 16 * scale, 700);
  const segW = SECTIONS.map((s) => mw(ctx, s, f) + 58 * scale);
  const total = segW.reduce((p, q) => p + q, 0) + 10 * scale;
  const h = 46 * scale;
  let x = cx - total / 2;
  ctx.save();
  ctx.globalAlpha *= a;
  rr(ctx, x, cy - h / 2, total, h, h / 2);
  ctx.fillStyle = dark ? 'rgba(14,20,24,0.85)' : '#ffffff';
  ctx.fill();
  ctx.strokeStyle = dark ? ORION.border : ECI.line;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  x += 5 * scale;
  SECTIONS.forEach((s, i) => {
    const on = s === active;
    const w = segW[i];
    if (on) {
      rr(ctx, x, cy - h / 2 + 5 * scale, w, h - 10 * scale, (h - 10 * scale) / 2);
      ctx.fillStyle = dark ? 'rgba(143,201,222,0.18)' : ECI.primary;
      ctx.fill();
    }
    const col = on ? (dark ? ORION.accent : '#ffffff') : dark ? ORION.textDim : ECI.muted;
    ctx.save();
    ctx.translate(x + 16 * scale, cy - 8 * scale);
    ctx.scale(scale, scale);
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'round';
    SW_ICON[s](ctx);
    ctx.restore();
    txt(ctx, s, x + 40 * scale, cy + 6 * scale, f, col);
    x += w;
  });
  ctx.restore();
}

/** soft ECI ambient background (the product's AmbientBackground colours) inside a rect */
function ambient(ctx: Ctx, x: number, y: number, w: number, h: number, t: number) {
  ctx.save();
  ctx.fillStyle = ECI.bg;
  ctx.fillRect(x, y, w, h);
  const blob = (bx: number, by: number, r: number, col: string, al: number) => {
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, r);
    g.addColorStop(0, rgba(col, al));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  };
  blob(x + w * (0.82 + 0.03 * Math.sin(t * 0.3)), y + h * 0.12, w * 0.45, ECI.amb2, 0.32);
  blob(x + w * 0.18, y + h * (0.95 + 0.03 * Math.cos(t * 0.25)), w * 0.4, ECI.amb3, 0.22);
  blob(x + w * 0.5, y + h * 0.5, w * 0.5, ECI.amb1, 0.05);
  ctx.restore();
}

/** draw the genuine ECI workbench window; returns the content rect (right of the sidebar, under the switcher) */
export function appWindow(ctx: Ctx, o: WindowOpts): { x: number; y: number; w: number; h: number } {
  const a = o.alpha ?? 1;
  const t = 0;
  ctx.save();
  ctx.globalAlpha *= a;
  // shadow + body
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 70;
  ctx.shadowOffsetY = 26;
  rr(ctx, o.x, o.y, o.w, o.h, 20);
  ctx.fillStyle = ECI.bg;
  ctx.fill();
  ctx.restore();
  mark(ctx, 'window', o.x, o.y, o.w, o.h);
  ctx.save();
  rr(ctx, o.x, o.y, o.w, o.h, 20);
  ctx.clip();
  ambient(ctx, o.x, o.y, o.w, o.h, t);
  // sidebar
  const sbW = o.compact ? 0 : Math.min(300, o.w * 0.2);
  if (sbW) {
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.fillRect(o.x, o.y, sbW, o.h);
    ctx.fillStyle = ECI.line;
    ctx.fillRect(o.x + sbW, o.y, 1, o.h);
    const sx = o.x + 24;
    // brand: orb + wordmark
    if (!eciOrb(ctx, sx + 20, o.y + 46, 20, 1, false)) {
      circ(ctx, sx + 20, o.y + 46, 16);
      ctx.strokeStyle = ECI.primary;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    txt(ctx, 'ECI', sx + 52, o.y + 56, font(FONT.eci, 28, 800), ECI.text);
    // New chat
    const ny = o.y + 104;
    rr(ctx, sx, ny, sbW - 48, 48, 12);
    ctx.fillStyle = o.nav === 'New chat' ? ECI.subtle : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = ECI.line;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    txt(ctx, '+', sx + 20, ny + 33, font(FONT.eci, 24, 500), ECI.primary);
    txt(ctx, 'New chat', sx + 44, ny + 31, font(FONT.eci, 19, 650), ECI.text);
    NAV.forEach((n, i) => {
      const yy = ny + 86 + i * 46;
      const on = o.nav === n;
      if (on) {
        rr(ctx, sx - 8, yy - 23, sbW - 32, 42, 10);
        ctx.fillStyle = ECI.subtle;
        ctx.fill();
      }
      icon(ctx, NAV_ICON[i], sx + 12, yy - 2, 18, on ? ECI.primary : ECI.muted, 1.6);
      txt(ctx, n, sx + 34, yy + 6, font(FONT.eci, 20, on ? 700 : 500), on ? ECI.text : rgba(ECI.text, 0.82));
    });
    const recents = o.recents || [];
    if (recents.length) {
      const ry = ny + 86 + NAV.length * 46 + 18;
      txt(ctx, 'Recent', sx, ry, font(FONT.eci, 15, 700), ECI.muted);
      const rf = font(FONT.eci, 18, 500);
      recents.slice(0, 4).forEach((r, i) => {
        const yy = ry + 38 + i * 40;
        if (yy > o.y + o.h - 110) return;
        if (o.recentOn === i) {
          rr(ctx, sx - 8, yy - 25, sbW - 32, 38, 9);
          ctx.fillStyle = rgba(ECI.primary, 0.1);
          ctx.fill();
        }
        let s = r;
        while (s.length > 4 && mw(ctx, s, rf) > sbW - 60) s = s.slice(0, -2);
        txt(ctx, s === r ? s : s.trimEnd() + '…', sx, yy, rf, rgba(ECI.text, o.recentOn === i ? 0.95 : 0.7));
      });
    }
    // organisation footer
    const fy = o.y + o.h - 62;
    ctx.fillStyle = ECI.line;
    ctx.fillRect(o.x + 16, fy - 22, sbW - 32, 1);
    rr(ctx, sx, fy - 10, 40, 40, 10);
    ctx.fillStyle = ECI.secondary;
    ctx.fill();
    txt(ctx, (o.company || 'O').charAt(0).toUpperCase(), sx + 20, fy + 18, font(FONT.eci, 20, 800), '#ffffff', 'center');
    const cf = font(FONT.eci, 17, 700);
    let cn = o.company;
    while (cn.length > 4 && mw(ctx, cn, cf) > sbW - 100) cn = cn.slice(0, -2);
    txt(ctx, cn === o.company ? cn : cn.trimEnd() + '…', sx + 52, fy + 6, cf, ECI.text);
    txt(ctx, 'Organisation workspace', sx + 52, fy + 28, font(FONT.eci, 14, 500), ECI.muted);
  }
  ctx.restore();
  // switcher, centred over the main area
  const mainX = o.x + sbW;
  const mainW = o.w - sbW;
  sectionSwitcher(ctx, mainX + mainW / 2, o.y + 40, o.section || 'ECI', 1, false, o.w < 1100 ? 0.85 : 1);
  rr(ctx, o.x, o.y, o.w, o.h, 20);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  return { x: mainX + 40, y: o.y + 92, w: mainW - 80, h: o.h - 92 - 24 };
}

// ------------------------------------------------------------------ welcome, composer, steps, working

/** composer: textarea + quick actions (Create an Application → Build Mode, Deep research) + mic/send */
export function composer(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  o: { text?: string; placeholder?: string; build?: boolean; a?: number; caret?: boolean; t?: number; quick?: boolean },
) {
  const a = o.a ?? 1;
  if (a <= 0.001) return 0;
  const h = 118;
  ctx.save();
  ctx.globalAlpha *= a;
  if (o.quick !== false) {
    let qx = x;
    [['Create an Application', !!o.build], ['Deep research', false]].forEach(([s, on]) => {
      const r = chip(ctx, s as string, qx, y - 30, {
        fill: on ? ECI.primary : '#ffffff',
        stroke: on ? ECI.primary : ECI.line,
        text: on ? '#ffffff' : ECI.text,
        size: 17,
      });
      qx += r.w + 10;
    });
    if (o.build) chip(ctx, 'BUILD MODE', qx + 6, y - 30, { fill: rgba(ECI.secondary, 0.1), stroke: rgba(ECI.secondary, 0.4), text: ECI.secondary, size: 14, mono: true, dot: ECI.secondary });
  }
  ctx.save();
  ctx.shadowColor = 'rgba(63,25,50,0.12)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  rr(ctx, x, y, w, h, 22);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, 22);
  ctx.strokeStyle = o.build ? rgba(ECI.secondary, 0.5) : ECI.line;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  const f = font(FONT.eci, 21, 500);
  const s = o.text || '';
  if (s) {
    const lines = wrap(ctx, s, f, w - 140, 2);
    lines.forEach((l, i) => txt(ctx, l, x + 26, y + 42 + i * 30, f, ECI.text));
    if (o.caret && Math.sin((o.t || 0) * 10) > 0) {
      const last = lines[lines.length - 1] || '';
      ctx.fillStyle = ECI.primary;
      ctx.fillRect(x + 28 + mw(ctx, last, f), y + 22 + (lines.length - 1) * 30, 2, 26);
    }
  } else {
    txt(ctx, o.placeholder || 'Message the assistant, or type / for commands…', x + 26, y + 44, f, rgba(ECI.muted, 0.85));
  }
  // bottom row: attach, model, mic, send
  txt(ctx, '+', x + 30, y + h - 22, font(FONT.eci, 26, 400), ECI.muted, 'center');
  icon(ctx, 'mic', x + w - 92, y + h - 32, 22, ECI.muted, 1.7);
  circ(ctx, x + w - 42, y + h - 32, 20);
  ctx.fillStyle = s ? ECI.primary : rgba(ECI.primary, 0.35);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x + w - 42, y + h - 22);
  ctx.lineTo(x + w - 42, y + h - 41);
  ctx.moveTo(x + w - 50, y + h - 33);
  ctx.lineTo(x + w - 42, y + h - 41);
  ctx.lineTo(x + w - 34, y + h - 33);
  ctx.stroke();
  ctx.restore();
  return h;
}

/** welcome hero: greeting, composer, "From your organization" skill showcase */
export function welcomeScreen(
  ctx: Ctx,
  c: { x: number; y: number; w: number; h: number },
  o: { t: number; t0: number; skills: { title: string; desc: string }[]; context: string; text?: string; build?: boolean },
) {
  const { t, t0 } = o;
  const cx = c.x + c.w / 2;
  const ha = tw(t, t0, 0.7);
  txt(ctx, 'How can I help you today?', cx, c.y + 96, font(FONT.eci, 46, 700), ECI.text, 'center', ha);
  const cw = Math.min(1000, c.w - 40);
  composer(ctx, cx - cw / 2, c.y + 170, cw, { a: tw(t, t0 + 0.2, 0.6), text: o.text, build: o.build, caret: !!o.text, t });
  const sa = tw(t, t0 + 0.6, 0.7);
  if (sa <= 0) return;
  const gy = c.y + 350;
  txt(ctx, 'From your organization', cx - cw / 2, gy, font(FONT.eci, 17, 700), ECI.muted, 'left', sa);
  const n = Math.min(3, o.skills.length);
  const gap = 16;
  const cardW = (cw - gap * (n - 1)) / n;
  o.skills.slice(0, n).forEach((sk, i) => {
    const ca = tw(t, t0 + 0.7 + i * 0.15, 0.6, E.outCubic);
    if (ca <= 0) return;
    const x = cx - cw / 2 + i * (cardW + gap);
    const y = gy + 22 + (1 - ca) * 16;
    ctx.save();
    ctx.globalAlpha *= ca;
    rr(ctx, x, y, cardW, 150, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = ECI.line;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    rr(ctx, x + 18, y + 18, 40, 40, 11);
    ctx.fillStyle = ECI.subtle;
    ctx.fill();
    txt(ctx, sk.title.charAt(0).toUpperCase(), x + 38, y + 46, font(FONT.eci, 21, 800), ECI.primary, 'center');
    const tf = font(FONT.eci, 19, 700);
    const tl = wrap(ctx, sk.title, tf, cardW - 88, 2);
    tl.forEach((l, k) => txt(ctx, l, x + 72, y + (tl.length > 1 ? 34 : 45) + k * 24, tf, ECI.text));
    const df = font(FONT.eci, 17, 500);
    wrap(ctx, sk.desc, df, cardW - 36, 2).forEach((l, k) => txt(ctx, l, x + 18, y + 100 + k * 23, df, ECI.muted));
    ctx.restore();
  });
  txt(ctx, o.context, cx - cw / 2, gy + 200, font(FONT.eciMono, 16, 400), rgba(ECI.muted, 0.95), 'left', tw(t, t0 + 1.2, 0.6));
}

/** user message in the thread (right-aligned) */
export function userMessage(ctx: Ctx, s: string, x: number, y: number, maxW: number, a = 1) {
  if (a <= 0.001) return 0;
  const f = font(FONT.eci, 21, 500);
  const lines = wrap(ctx, s, f, maxW - 160, 3);
  const w = Math.max(...lines.map((l) => mw(ctx, l, f))) + 48;
  const h = lines.length * 30 + 30;
  ctx.save();
  ctx.globalAlpha *= a;
  rr(ctx, x + maxW - w, y, w, h, 18);
  ctx.fillStyle = ECI.subtle;
  ctx.fill();
  lines.forEach((l, i) => txt(ctx, l, x + maxW - w + 24, y + 36 + i * 30, f, ECI.text));
  ctx.restore();
  return h;
}

export interface Step {
  verb: string; // running form, e.g. "Reading"
  done: string; // finished form, e.g. "Read"
  summary: string; // path / query, shown in DM Mono
  t0: number; // start
  dur: number; // run time
}

/** ECI ToolSteps: one row per step, spinner while running, check once done; returns height */
export function toolSteps(ctx: Ctx, steps: Step[], x: number, y: number, w: number, t: number, a = 1) {
  let yy = y;
  steps.forEach((s) => {
    const ra = tw(t, s.t0, 0.35) * a;
    if (ra <= 0.001) return;
    const running = t < s.t0 + s.dur;
    ctx.save();
    ctx.globalAlpha *= ra;
    rr(ctx, x, yy, w, 46, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = ECI.line;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    const ix = x + 24;
    const iy = yy + 23;
    if (running) {
      ctx.strokeStyle = ECI.primary;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ix, iy, 8, t * 8, t * 8 + Math.PI * 1.4);
      ctx.stroke();
    } else {
      circ(ctx, ix, iy, 10);
      ctx.fillStyle = rgba(ECI.ok, 0.14);
      ctx.fill();
      icon(ctx, 'check', ix, iy, 14, ECI.ok, 2.4);
    }
    const tf = font(FONT.eci, 20, 700);
    const title = running ? s.verb : s.done;
    txt(ctx, title, x + 46, yy + 30, tf, ECI.text);
    const sx = x + 58 + mw(ctx, title, tf);
    const mf = font(FONT.eciMono, 17, 400);
    let sum = s.summary;
    while (sum.length > 4 && mw(ctx, sum, mf) > w - (sx - x) - 40) sum = sum.slice(0, -2);
    if (sum !== s.summary) sum = sum.trimEnd() + '…';
    rr(ctx, sx, yy + 10, mw(ctx, sum, mf) + 20, 27, 7);
    ctx.fillStyle = '#f1f0f3';
    ctx.fill();
    txt(ctx, sum, sx + 10, yy + 29, mf, rgba(ECI.text, 0.85));
    ctx.restore();
    yy += 54;
  });
  return yy - y;
}

/** ECI WorkingIndicator: a shimmering rotating gerund */
export function workingIndicator(ctx: Ctx, x: number, y: number, t: number, a = 1) {
  if (a <= 0.001) return;
  const words = ['Pondering', 'Mulling', 'Distilling', 'Untangling', 'Composing'];
  const word = words[Math.floor(t / 1.6) % words.length] + '…';
  const f = font(FONT.eci, 20, 600);
  const w = mw(ctx, word, f);
  ctx.save();
  ctx.globalAlpha *= a;
  const ph = (t * 0.8) % 1;
  const g = ctx.createLinearGradient(x - w + ph * w * 3, 0, x + ph * w * 3, 0);
  g.addColorStop(0, rgba(ECI.muted, 0.55));
  g.addColorStop(0.5, ECI.primary);
  g.addColorStop(1, rgba(ECI.muted, 0.55));
  ctx.font = f;
  ctx.fillStyle = g;
  ctx.fillText(word, x, y);
  ctx.restore();
}

/** assistant avatar (brand orb) + streamed text in ECI type */
export function assistantText(ctx: Ctx, s: string, x: number, y: number, maxW: number, t: number, t0: number, size = 21, cps = 60) {
  eciOrb(ctx, x + 14, y - 7, 14, tw(t, t0 - 0.2, 0.3), false);
  const shown = typed(s, t, t0, cps);
  const f = font(FONT.eci, size, 500);
  const lines = wrap(ctx, shown, f, maxW - 44);
  const lh = size * 1.5;
  lines.forEach((l, i) => txt(ctx, l, x + 44, y + i * lh, f, ECI.text));
  return Math.max(1, wrap(ctx, s, f, maxW - 44).length) * lh;
}

/** light source chip in ECI style */
export function eciSourceChip(ctx: Ctx, s: string, x: number, y: number, a = 1) {
  return chip(ctx, s, x, y, { fill: '#ffffff', stroke: rgba(ECI.primary, 0.35), text: ECI.primary, size: 16, alpha: a, dot: ECI.primary });
}

/** "Capture this solution as a reusable Skill" ghost action */
export function captureSkillAction(ctx: Ctx, x: number, y: number, a = 1, pressed = 0) {
  if (a <= 0.001) return { w: 0 };
  const s = 'Capture this solution as a reusable Skill';
  const f = font(FONT.eci, 17, 650);
  const w = mw(ctx, s, f) + 64;
  ctx.save();
  ctx.globalAlpha *= a;
  rr(ctx, x, y - 20, w, 40, 20);
  ctx.fillStyle = pressed > 0 ? rgba(ECI.secondary, 0.1 * pressed) : 'rgba(255,255,255,0)';
  ctx.fill();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = rgba(ECI.secondary, 0.55);
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.setLineDash([]);
  icon(ctx, 'spark', x + 24, y, 18, ECI.secondary, 1.7);
  txt(ctx, s, x + 42, y + 6, f, ECI.secondary);
  ctx.restore();
  return { w };
}

// ------------------------------------------------------------------ result cards (all SAMPLE)

function cardShell(ctx: Ctx, x: number, y: number, w: number, h: number, a: number) {
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  rr(ctx, x, y, w, h, 16);
  ctx.fillStyle = ECI.card;
  ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, 16);
  ctx.strokeStyle = ECI.line;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function sampleTag(ctx: Ctx, x: number, y: number, align: 'left' | 'right' = 'right', s = 'SAMPLE — FOR DEMONSTRATION') {
  txt(ctx, s, x, y, font(FONT.eciMono, 13, 500), '#b45309', align);
}

function kindTile(ctx: Ctx, x: number, y: number, kind: string, col: string, size = 44) {
  rr(ctx, x, y, size, size, 10);
  ctx.fillStyle = rgba(col, 0.12);
  ctx.fill();
  txt(ctx, kind.slice(0, 4), x + size / 2, y + size / 2 + 5, font(FONT.eciMono, size * 0.3, 500), col, 'center');
}

function bars(ctx: Ctx, x: number, y: number, w: number, n: number, gap = 16, col = '#e4e3e8') {
  for (let k = 0; k < n; k++) {
    ctx.fillStyle = col;
    rr(ctx, x, y + k * gap, w * (k === n - 1 ? 0.6 : 0.95 - ((k * 7) % 3) * 0.08), 8, 4);
    ctx.fill();
  }
}

function clip1(ctx: Ctx, s: string, f: string, maxW: number) {
  let o = s;
  while (o.length > 4 && mw(ctx, o, f) > maxW) o = o.slice(0, -2);
  return o === s ? s : o.trimEnd() + '…';
}

/** FileCard: file head (type tile, name, meta) + preview + "Also save to Files" */
export function fileCard(ctx: Ctx, f: { name: string; kind: string; desc: string }, x: number, y: number, w: number, a = 1) {
  if (a <= 0.001) return 0;
  const h = 206;
  cardShell(ctx, x, y, w, h, a);
  kindTile(ctx, x + 20, y + 20, f.kind, f.kind === 'PDF' ? ECI.accent : ECI.primary);
  const nf = font(FONT.eci, 20, 700);
  txt(ctx, clip1(ctx, f.name, nf, w - 100), x + 78, y + 40, nf, ECI.text);
  txt(ctx, clip1(ctx, f.desc, font(FONT.eci, 16, 500), w - 100), x + 78, y + 64, font(FONT.eci, 16, 500), ECI.muted);
  bars(ctx, x + 20, y + 92, w - 40, 3, 15);
  txt(ctx, 'Also save to Files:', x + 20, y + 158, font(FONT.eci, 16, 600), ECI.muted);
  chip(ctx, 'My Folders', x + 176, y + 153, { fill: '#ffffff', stroke: ECI.line, text: ECI.primary, size: 15 });
  sampleTag(ctx, x + 20, y + h - 12, 'left');
  ctx.restore();
  return h;
}

/** ResearchCard: "Deep research" step rows */
export function researchCard(ctx: Ctx, r: { topic: string; steps: string[] }, x: number, y: number, w: number, h: number, t: number, t0: number, a = 1) {
  if (a <= 0.001) return;
  cardShell(ctx, x, y, w, h, a);
  txt(ctx, 'Deep research', x + 20, y + 36, font(FONT.eci, 16, 700), ECI.secondary);
  txt(ctx, '·  ' + clip1(ctx, r.topic, font(FONT.eci, 16, 500), w - 170), x + 136, y + 36, font(FONT.eci, 16, 500), ECI.muted);
  r.steps.slice(0, 3).forEach((s, i) => {
    const yy = y + 76 + i * 38;
    const done = t > t0 + 0.6 + i * 0.5;
    if (done) icon(ctx, 'check', x + 30, yy - 6, 16, ECI.ok, 2.2);
    else {
      ctx.strokeStyle = ECI.primary;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x + 30, yy - 6, 7, t * 8, t * 8 + 4.4);
      ctx.stroke();
    }
    txt(ctx, clip1(ctx, s, font(FONT.eci, 19, 500), w - 70), x + 50, yy, font(FONT.eci, 19, 500), ECI.text);
  });
  sampleTag(ctx, x + 20, y + h - 16, 'left', 'SAMPLE · cited report follows');
  ctx.restore();
}

/** DashboardCard: metric tiles WITHOUT values, an unlabelled chart shape, "What stands out" */
export function dashboardCard(ctx: Ctx, d: { title: string; tiles: string[]; chart: string }, x: number, y: number, w: number, h: number, a = 1) {
  if (a <= 0.001) return;
  cardShell(ctx, x, y, w, h, a);
  txt(ctx, clip1(ctx, d.title, font(FONT.eci, 19, 700), w - 40), x + 20, y + 36, font(FONT.eci, 19, 700), ECI.text);
  const n = Math.min(3, d.tiles.length);
  const tw2 = (w - 40 - (n - 1) * 10) / n;
  d.tiles.slice(0, n).forEach((s, i) => {
    const tx = x + 20 + i * (tw2 + 10);
    rr(ctx, tx, y + 54, tw2, 62, 10);
    ctx.fillStyle = '#f6f6f8';
    ctx.fill();
    txt(ctx, clip1(ctx, s, font(FONT.eci, 14, 600), tw2 - 20), tx + 12, y + 76, font(FONT.eci, 14, 600), ECI.muted);
    txt(ctx, '—', tx + 12, y + 104, font(FONT.eci, 20, 700), rgba(ECI.text, 0.45));
  });
  // chart frame: shape only, no axes values
  const cy = y + 132;
  const ch = h - 132 - 40;
  if (ch > 30) {
    ctx.strokeStyle = '#e4e3e8';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 20, cy, w - 40, ch);
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = rgba(ECI.primary, 0.6);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k <= 24; k++) {
      const u = k / 24;
      const yv = cy + ch * (0.6 - 0.25 * Math.sin(u * 4) * (0.5 + u * 0.5));
      k ? ctx.lineTo(x + 30 + u * (w - 60), yv) : ctx.moveTo(x + 30, yv);
    }
    ctx.stroke();
    ctx.restore();
    txt(ctx, d.chart, x + 30, cy + 22, font(FONT.eci, 14, 600), ECI.muted);
  }
  sampleTag(ctx, x + 20, y + h - 14, 'left', 'ILLUSTRATIVE · VALUES FROM YOUR DATA');
  ctx.restore();
}

/** DeckCard: title + slide thumbnails with headings */
export function deckCard(ctx: Ctx, d: { title: string; slides: string[] }, x: number, y: number, w: number, h: number, a = 1) {
  if (a <= 0.001) return;
  cardShell(ctx, x, y, w, h, a);
  txt(ctx, clip1(ctx, d.title, font(FONT.eci, 19, 700), w - 40), x + 20, y + 36, font(FONT.eci, 19, 700), ECI.text);
  txt(ctx, `Deck · ${d.slides.length} slides`, x + 20, y + 60, font(FONT.eci, 15, 500), ECI.muted);
  const n = Math.min(3, d.slides.length);
  const sw = (w - 40 - (n - 1) * 10) / n;
  const sh = Math.min(sw * 0.62, h - 110);
  d.slides.slice(0, n).forEach((s, i) => {
    const sx = x + 20 + i * (sw + 10);
    const sy = y + 74;
    rr(ctx, sx, sy, sw, sh, 8);
    ctx.fillStyle = i === 0 ? ECI.primary : '#f6f6f8';
    ctx.fill();
    const col = i === 0 ? '#ffffff' : ECI.text;
    const lf = font(FONT.eci, 16, 700);
    wrap(ctx, s, lf, sw - 20, 2).forEach((l, k) => txt(ctx, l, sx + 10, sy + 26 + k * 20, lf, col));
    if (sh > 84) bars(ctx, sx + 10, sy + sh - 16, sw - 20, 1, 11, i === 0 ? 'rgba(255,255,255,0.35)' : '#e4e3e8');
  });
  sampleTag(ctx, x + 20, y + h - 14, 'left');
  ctx.restore();
}

/** MailDraftCard: "New email" with To / Subject; a person sends it */
export function mailDraftCard(ctx: Ctx, m: { to: string; subject: string }, x: number, y: number, w: number, h: number, a = 1) {
  if (a <= 0.001) return;
  cardShell(ctx, x, y, w, h, a);
  icon(ctx, 'mail', x + 32, y + 30, 22, ECI.primary, 1.7);
  txt(ctx, 'New email', x + 56, y + 37, font(FONT.eci, 19, 700), ECI.text);
  chip(ctx, 'Draft', x + w - 20, y + 31, { fill: rgba(ECI.secondary, 0.1), text: ECI.secondary, size: 14, align: 'right' });
  const rows: [string, string][] = [['To', m.to], ['Subject', m.subject]];
  rows.forEach(([k, v], i) => {
    const yy = y + 76 + i * 34;
    txt(ctx, k, x + 20, yy, font(FONT.eci, 15, 600), ECI.muted);
    txt(ctx, clip1(ctx, v, font(FONT.eci, 16, 600), w - 120), x + 96, yy, font(FONT.eci, 16, 600), ECI.text);
    ctx.fillStyle = '#efeef2';
    ctx.fillRect(x + 20, yy + 12, w - 40, 1);
  });
  bars(ctx, x + 20, y + 148, w - 40, Math.max(1, Math.floor((h - 190) / 15)), 15);
  sampleTag(ctx, x + 20, y + h - 14, 'left', 'SAMPLE · A PERSON REVIEWS AND SENDS');
  ctx.restore();
}

// ------------------------------------------------------------------ the guide (Neb, NEBULA's mascot)

/** film pose names (kept from the scene code) → Neb states */
const POSE_STATE: Record<string, NebState> = {
  idle: 'idle',
  wave: 'greeting',
  thumbsup: 'success',
  yes: 'acknowledging',
  thinking: 'thinking',
  point: 'pointing',
  explain: 'explaining',
  success: 'success',
  goodbye: 'goodbye',
};
/** per call-site memory so pose changes cross-blend instead of popping (reset whenever the clock goes back) */
let filmTalk: number | null = null;
/** Loudness (0..1) of the narration that is audible right now; null when there is no live audio (stills, exports). */
export function setFilmTalk(level: number | null) {
  filmTalk = level;
}
const poseMemo = new Map<string, { state: NebState; prev: NebState; since: number; lastT: number }>();

/**
 * NEBULA's guide robot, Neb (drawn in code by mascot/neb.ts: the same character as the on-screen assistant).
 * Neb looks towards screen-left by default; `flip` turns it to the right. (x, y) is the ground point.
 */
export function mascot(
  ctx: Ctx,
  pose: string,
  x: number,
  y: number,
  h: number,
  o: { a?: number; t?: number; flip?: boolean; say?: string; sayA?: number; sayW?: number; above?: boolean } = {},
) {
  const a = o.a ?? 1;
  if (a <= 0.001) return;
  const t = o.t || 0;
  const state = POSE_STATE[pose] || 'idle';
  const key = `${Math.round(x)}|${Math.round(h)}`;
  let m = poseMemo.get(key);
  if (!m || t < m.lastT - 0.05) m = { state, prev: state, since: -10, lastT: t };
  if (m.state !== state) {
    m.prev = m.state;
    m.state = state;
    m.since = t;
  }
  m.lastT = t;
  poseMemo.set(key, m);
  const age = Math.max(0, t - m.since);
  const w = Math.min(1, age / 0.6);
  const talk = filmTalk ?? 0;
  const target = poseFor(state, t, talk, age);
  const p = w >= 1 ? target : blendPose(poseFor(m.prev, t, talk, 9), target, w * w * (3 - 2 * w));
  // in the live film the mouth is the narration: it opens with the audible voice and closes in every pause
  if (filmTalk !== null) p.mouthOpen = Math.min(1, filmTalk * 0.8);
  drawNeb(ctx, x, y, h * 1.08, p, { alpha: a, flip: o.flip });
  mark(ctx, 'mascot', x - h * 0.36, y - h * 1.08, h * 0.72, h * 1.08, a);
  if (o.say) {
    if (o.above) speech(ctx, o.say, x, y - h * 1.08, o.sayA ?? a, 'above', o.sayW ?? 380);
    else speech(ctx, o.say, o.flip ? x + h * 0.3 : x - h * 0.3, y - h * 1.0, o.sayA ?? a, o.flip ? 'right' : 'left', o.sayW ?? 380);
  }
}

/** speech bubble that hangs from (ax, ay) towards the given side */
export function speech(ctx: Ctx, s: string, ax: number, ay: number, a: number, side: 'left' | 'right' | 'above', maxW = 380) {
  if (a <= 0.001 || !s) return;
  const f = font(FONT.eci, 21, 600);
  const lines = wrap(ctx, s, f, maxW - 40, 3);
  const w = Math.max(...lines.map((l) => mw(ctx, l, f))) + 40;
  const h = lines.length * 28 + 26;
  const bx = side === 'left' ? ax - w + 30 : side === 'right' ? ax - 30 : clamp(ax - w / 2, 40, W - 40 - w);
  const by = ay - h - 14;
  ctx.save();
  ctx.globalAlpha *= clamp(a);
  ctx.translate(0, (1 - clamp(a)) * 10);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 6;
  rr(ctx, bx, by, w, h, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(ax - 10, by + h - 1);
  ctx.lineTo(ax, by + h + 14);
  ctx.lineTo(ax + 10, by + h - 1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  lines.forEach((l, i) => txt(ctx, l, bx + 20, by + 34 + i * 28, f, ECI.text));
  ctx.restore();
}

// ------------------------------------------------------------------ Orion

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking';

/**
 * Orion's ReactorOrb on canvas (ECI repo orion/ReactorOrb.tsx + styles.css): rotating dashed outer ring, a
 * 36-tick ring, a counter-rotating mid arc, a halo that breathes and a core that beats at the state's tempo,
 * and the 12 o'clock marker. Geometry is the same in every state; only the tempo changes.
 */
export function reactorOrb(ctx: Ctx, cx: number, cy: number, size: number, state: OrbState, t: number, a = 1) {
  if (a <= 0.001) return;
  const k = size / 170;
  const C = 85;
  const spinDur = state === 'listening' ? 8 : state === 'speaking' ? 5 : 26;
  const revDur = state === 'thinking' ? 3.5 : 12;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  if (state === 'thinking') ctx.filter = 'hue-rotate(18deg)';
  if (state === 'speaking') ctx.filter = 'hue-rotate(70deg)';
  // outer glow
  const og = ctx.createRadialGradient(0, 0, 0, 0, 0, C * 1.6);
  og.addColorStop(0, 'rgba(143,201,222,0.22)');
  og.addColorStop(1, 'rgba(143,201,222,0)');
  ctx.fillStyle = og;
  ctx.fillRect(-C * 1.6, -C * 1.6, C * 3.2, C * 3.2);
  // outer rotating dashed ring
  ctx.save();
  ctx.rotate(((t / spinDur) % 1) * Math.PI * 2);
  ctx.setLineDash([10, 14]);
  ctx.strokeStyle = rgba(ORION.accent, state === 'listening' ? 0.9 : 0.55);
  ctx.lineWidth = 1.4;
  circ(ctx, 0, 0, C - 6);
  ctx.stroke();
  ctx.restore();
  // tick ring
  for (let i = 0; i < 36; i++) {
    const ang = (i * 10 * Math.PI) / 180;
    const long = i % 3 === 0;
    const outer = C - 12;
    const inner = outer - (long ? 10 : 5);
    ctx.strokeStyle = rgba(ORION.accent, long ? 0.6 : 0.35);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * outer, Math.sin(ang) * outer);
    ctx.lineTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
    ctx.stroke();
  }
  // counter-rotating mid arc (dash 120 / 240)
  ctx.save();
  ctx.rotate(-Math.PI / 6 - ((t / revDur) % 1) * Math.PI * 2);
  const r2 = C - 30;
  ctx.setLineDash([120, 240]);
  ctx.strokeStyle = rgba(ORION.textDim, 0.7);
  ctx.lineWidth = 2;
  circ(ctx, 0, 0, r2);
  ctx.stroke();
  ctx.restore();
  // halo + core
  const breathe = state === 'listening' ? 1 : 4.2;
  const haloA = 0.25 + 0.25 * (0.5 - 0.5 * Math.cos((t / breathe) * Math.PI * 2));
  let coreA = 0.95;
  let coreS = 1;
  if (state === 'listening') {
    const u = 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
    coreA = 0.7 + 0.3 * u;
    coreS = 1 + 0.05 * u;
  } else if (state === 'thinking') {
    coreA = 0.55 + 0.45 * (0.5 - 0.5 * Math.cos((t / 1.4) * Math.PI * 2));
  } else if (state === 'speaking') {
    const u = 0.5 - 0.5 * Math.cos((t / 0.65) * Math.PI * 2);
    coreA = 0.75 + 0.25 * u;
    coreS = 0.97 + 0.09 * u;
  }
  const grad = (r: number) => {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, 'rgb(220,250,255)');
    g.addColorStop(0.45, ORION.accent);
    g.addColorStop(1, 'rgba(0,231,255,0.05)');
    return g;
  };
  ctx.globalAlpha *= 1;
  ctx.save();
  ctx.globalAlpha *= haloA;
  circ(ctx, 0, 0, C - 44);
  ctx.fillStyle = grad(C - 44);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.globalAlpha *= coreA;
  ctx.scale(coreS, coreS);
  ctx.shadowColor = 'rgba(143,201,222,0.65)';
  ctx.shadowBlur = 14;
  circ(ctx, 0, 0, C - 58);
  ctx.fillStyle = grad(C - 58);
  ctx.fill();
  ctx.restore();
  // 12 o'clock marker
  ctx.save();
  ctx.rotate(((t / spinDur) % 1) * Math.PI * 2);
  ctx.shadowColor = 'rgba(143,201,222,0.9)';
  ctx.shadowBlur = 5;
  circ(ctx, 0, -(C - 6), 2.8);
  ctx.fillStyle = ORION.accent;
  ctx.fill();
  ctx.restore();
  ctx.filter = 'none';
  ctx.restore();
}

/** an Orion HUD panel (HudPanel): caps title in accent, rows of label text */
export function orionPanel(ctx: Ctx, title: string, rows: string[], x: number, y: number, w: number, a = 1, foot?: string) {
  if (a <= 0.001) return 0;
  const rowH = 44;
  const h = 64 + rows.length * rowH + (foot ? 30 : 0);
  ctx.save();
  ctx.globalAlpha *= a;
  rr(ctx, x, y, w, h, 14);
  ctx.fillStyle = ORION.panel;
  ctx.fill();
  ctx.strokeStyle = ORION.border;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // corner ticks, the HUD's diamonds
  ctx.fillStyle = ORION.accent;
  [[x + 10, y + 10], [x + w - 10, y + 10]].forEach(([px, py]) => {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-2.5, -2.5, 5, 5);
    ctx.restore();
  });
  label(ctx, title, x + 22, y + 40, ORION.accent, 15, 1, 'left', 0.18);
  rows.forEach((r, i) => {
    const yy = y + 64 + i * rowH;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x + 20, yy, w - 40, 1);
    circ(ctx, x + 30, yy + 24, 4);
    ctx.fillStyle = ORION.dim;
    ctx.fill();
    txt(ctx, clip1(ctx, r, font(FONT.eci, 20, 500), w - 70), x + 46, yy + 31, font(FONT.eci, 20, 500), ORION.text);
  });
  if (foot) txt(ctx, foot, x + 22, y + h - 16, font(FONT.eciMono, 14, 400), ORION.textDim);
  ctx.restore();
  return h;
}

/** BriefingStrip: skill rail + cards with the dim left rule */
export function briefingStrip(
  ctx: Ctx,
  skills: string[],
  cards: { title: string; detail: string }[],
  x: number,
  y: number,
  t: number,
  t0: number,
  maxW = 1680,
) {
  let sx = x;
  const ra = tw(t, t0, 0.5);
  label(ctx, 'Skills', sx, y + 6, ORION.textDim, 14, ra);
  sx += 82;
  skills.forEach((s, i) => {
    const r = chip(ctx, '✦ ' + s, sx, y, { fill: 'rgba(143,201,222,0.08)', stroke: ORION.border, text: ORION.text, size: 16, alpha: tw(t, t0 + 0.1 + i * 0.08, 0.4) });
    sx += r.w + 10;
  });
  const cy = y + 40;
  let cx = x;
  cards.forEach((c, i) => {
    const a = tw(t, t0 + 0.3 + i * 0.06, 0.32);
    if (a <= 0.001) return;
    const cw = Math.min(400, (maxW - (cards.length - 1) * 14) / cards.length);
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.translate(0, (1 - a) * 10);
    rr(ctx, cx, cy, cw, 92, 10);
    ctx.fillStyle = ORION.panel;
    ctx.fill();
    ctx.strokeStyle = 'rgba(143,201,222,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = ORION.dim;
    ctx.fillRect(cx, cy + 6, 2.5, 80);
    txt(ctx, clip1(ctx, c.title, font(FONT.eci, 20, 700), cw - 40), cx + 18, cy + 34, font(FONT.eci, 20, 700), ORION.text);
    txt(ctx, clip1(ctx, c.detail, font(FONT.eci, 18, 500), cw - 36), cx + 18, cy + 66, font(FONT.eci, 18, 500), ORION.textDim);
    ctx.restore();
    cx += cw + 14;
  });
}

/** chat bubble; returns height used */
export function bubble(
  ctx: Ctx,
  s: string,
  x: number,
  y: number,
  maxW: number,
  o: { mine: boolean; pal: Pal; alpha?: number; who?: string; size?: number },
): number {
  const a = o.alpha ?? 1;
  if (a <= 0.001) return 0;
  const size = o.size ?? 20;
  const f = font(FONT.ui, size, 450);
  const lines = wrap(ctx, s, f, maxW - 48);
  const lh = size * 1.45;
  const w = Math.min(maxW, Math.max(...lines.map((l) => mw(ctx, l, f)), 80) + 48);
  const h = lines.length * lh + 30 + (o.who ? 26 : 0);
  const bx = o.mine ? x + maxW - w : x;
  ctx.save();
  ctx.globalAlpha *= a;
  rr(ctx, bx, y, w, h, 16);
  ctx.fillStyle = o.mine ? rgba(o.pal.brand, 0.18) : rgba('#ffffff', 0.05);
  ctx.fill();
  ctx.strokeStyle = o.mine ? rgba(o.pal.brand, 0.4) : rgba(o.pal.ink, 0.1);
  ctx.stroke();
  let yy = y + 20;
  if (o.who) {
    label(ctx, o.who, bx + 24, yy + 8, o.mine ? o.pal.brand : rgba(o.pal.ink, 0.5), 11);
    yy += 26;
  }
  lines.forEach((l, i) => txt(ctx, l, bx + 24, yy + i * lh + size * 0.85, f, o.pal.ink));
  ctx.restore();
  return h;
}

export function sourceChip(ctx: Ctx, s: string, x: number, y: number, pal: Pal, a = 1) {
  return chip(ctx, s, x, y, { fill: rgba(pal.brand, 0.1), stroke: rgba(pal.brand, 0.45), text: pal.ink, size: 17, alpha: a, dot: pal.brand });
}

/** an evidence tag that stays honest on screen */
export function evidenceTag(ctx: Ctx, cls: string, text: string, x: number, y: number, pal: Pal, a = 1, align: 'left' | 'right' | 'center' = 'left') {
  const col =
    cls === 'CONFIRMED' || cls === 'VERIFIED' || cls === 'CLASSIFIED' ? '#bdd1cf'
    : cls === 'INFERRED' || cls === 'TENTATIVE' ? '#c7a699'
    : cls === 'UNKNOWN' || cls === 'SECTOR_LEVEL' ? '#9ca4a6'
    : '#c9c1be';
  return chip(ctx, text.toUpperCase(), x, y, { fill: rgba(col, 0.12), stroke: rgba(col, 0.55), text: col, size: 15, mono: true, alpha: a, dot: col, align });
}

// ------------------------------------------------------------------ sample documents (SAMPLE — FOR DEMONSTRATION)

export interface DocSpec {
  kind: string;
  title: string;
  subject: string;
  sections: string[];
}

/**
 * Realistic-looking sample document. Body text is drawn as typeset lines (not readable claims), section
 * headings are real. Returns the y of each section heading (document-local), so callouts can anchor to them.
 */
export function sampleDoc(ctx: Ctx, d: DocSpec, x: number, y: number, w: number, h: number, pal: Pal, t: number, company: string): number[] {
  const ink = '#1d2430';
  const sub = '#6b7280';
  ctx.save();
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 20;
  ctx.fillStyle = '#f7f5f0';
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  mark(ctx, 'doc', x, y, w, h);
  ctx.translate(x, y);
  // header band
  ctx.fillStyle = mix(pal.brand, '#1d2430', 0.55);
  ctx.fillRect(0, 0, w, 70);
  txt(ctx, company.toUpperCase(), 32, 30, font(FONT.mono, 13, 600), 'rgba(255,255,255,0.85)');
  // long titles (a sector's full name) shrink to fit the page, then end in an ellipsis: never past the paper's edge
  const fitLine = (s: string, family: string, size: number, weight: number, maxW: number, min: number) => {
    let sz = size;
    while (sz > min && mw(ctx, s, font(family, sz, weight)) > maxW) sz -= 1;
    const f = font(family, sz, weight);
    let out = s;
    while (out.length > 4 && mw(ctx, out + '…', f) > maxW) out = out.slice(0, -1);
    return { text: out === s ? s : out.trimEnd() + '…', f };
  };
  const tl = fitLine(d.title, FONT.display, 22, 700, w - 64 - 150, 15);
  txt(ctx, tl.text, 32, 56, tl.f, '#ffffff');
  txt(ctx, 'Doc. ref. ' + d.kind.toUpperCase().slice(0, 3) + '-SAMPLE', w - 32, 30, font(FONT.mono, 12, 500), 'rgba(255,255,255,0.7)', 'right');
  txt(ctx, 'Rev. —', w - 32, 54, font(FONT.mono, 12, 500), 'rgba(255,255,255,0.7)', 'right');
  const sl = fitLine(d.subject, FONT.serif, 28, 600, w - 64, 18);
  txt(ctx, sl.text, 32, 112, sl.f, ink);
  ctx.fillStyle = mix(pal.brand, '#ffffff', 0.2);
  ctx.fillRect(32, 126, 90, 3);
  const heads: number[] = [];
  let yy = 168;
  const avail = h - 210;
  const per = avail / d.sections.length;
  d.sections.forEach((s, i) => {
    heads.push(yy);
    txt(ctx, `${i + 1}.  ${s}`, 32, yy, font(FONT.ui, 17, 650), ink);
    const lines = Math.max(1, Math.floor((per - 34) / 18));
    const visual = (d.kind === 'datasheet' && i === 2) || (d.kind === 'drawing' && i === 1) || (d.kind === 'techpack' && i === 0);
    if (visual) {
      // a schematic panel: curve / outline / flat sketch, without values
      const px = 32;
      const py = yy + 12;
      const pw = w - 64;
      const ph = Math.max(40, per - 34);
      ctx.strokeStyle = '#cbd2dc';
      ctx.strokeRect(px, py, pw, ph);
      ctx.strokeStyle = mix(pal.brand, '#1d2430', 0.3);
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (d.kind === 'datasheet') {
        for (let k = 0; k <= 40; k++) {
          const u = k / 40;
          const yv = py + ph * 0.18 + ph * 0.65 * u * u;
          k ? ctx.lineTo(px + 20 + u * (pw - 40), yv) : ctx.moveTo(px + 20, yv);
        }
      } else if (d.kind === 'drawing') {
        ctx.rect(px + pw * 0.2, py + ph * 0.25, pw * 0.6, ph * 0.5);
        ctx.moveTo(px + pw * 0.5 + ph * 0.18, py + ph * 0.5);
        ctx.arc(px + pw * 0.5, py + ph * 0.5, ph * 0.18, 0, Math.PI * 2);
      } else {
        ctx.moveTo(px + pw * 0.38, py + ph * 0.15);
        ctx.lineTo(px + pw * 0.62, py + ph * 0.15);
        ctx.lineTo(px + pw * 0.75, py + ph * 0.35);
        ctx.lineTo(px + pw * 0.66, py + ph * 0.42);
        ctx.lineTo(px + pw * 0.64, py + ph * 0.88);
        ctx.lineTo(px + pw * 0.36, py + ph * 0.88);
        ctx.lineTo(px + pw * 0.34, py + ph * 0.42);
        ctx.lineTo(px + pw * 0.25, py + ph * 0.35);
        ctx.closePath();
      }
      ctx.stroke();
      ctx.lineWidth = 1;
    } else {
      for (let k = 0; k < Math.min(lines, 4); k++) {
        const lw = (w - 64) * (k === Math.min(lines, 4) - 1 ? 0.55 : 0.92 - ((k * 13 + i * 7) % 20) / 100);
        ctx.fillStyle = '#d5d9e0';
        ctx.fillRect(32, yy + 16 + k * 18, lw, 7);
      }
    }
    yy += per;
  });
  // footer + sample watermark
  ctx.fillStyle = '#e8e4dc';
  ctx.fillRect(0, h - 40, w, 40);
  txt(ctx, 'SAMPLE — FOR DEMONSTRATION', 32, h - 15, font(FONT.mono, 12, 600), '#b45309');
  txt(ctx, 'Page 1 of 1', w - 32, h - 15, font(FONT.mono, 12, 500), sub, 'right');
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-0.42);
  txt(ctx, 'SAMPLE', 0, 0, font(FONT.display, 120, 800), 'rgba(180,83,9,0.06)', 'center');
  ctx.restore();
  ctx.restore();
  return heads;
}

/** callout: dot on the document, leader line, label box */
export function callout(ctx: Ctx, anchor: Pt, box: Pt, title: string, verdict: string, pal: Pal, p: number, maxW = 470) {
  if (p <= 0.001) return;
  const col = pal.brand;
  circ(ctx, anchor[0], anchor[1], 7 * E.outBack(clamp(p * 2)));
  ctx.fillStyle = col;
  ctx.fill();
  glow(ctx, anchor[0], anchor[1], 34, col, 0.7 * p);
  const elbow: Pt = [box[0] - 40, box[1]];
  ctx.save();
  ctx.strokeStyle = rgba(col, 0.8);
  ctx.lineWidth = 1.6;
  trim(ctx, [anchor, elbow, box], 0, clamp(p * 1.6));
  ctx.stroke();
  ctx.restore();
  const bp = tw(p, 0.45, 0.55, E.outExpo);
  if (bp <= 0) return;
  const f = font(FONT.ui, 21, 550);
  const lines = wrap(ctx, title, f, maxW - 44, 2);
  const h = 34 + lines.length * 28 + 28;
  ctx.save();
  ctx.globalAlpha *= bp;
  ctx.translate((1 - bp) * 20, 0);
  rr(ctx, box[0], box[1] - h / 2, maxW, h, 12);
  ctx.fillStyle = rgba('#0b1016', 0.85);
  ctx.fill();
  ctx.strokeStyle = rgba(col, 0.5);
  ctx.stroke();
  ctx.fillStyle = col;
  ctx.fillRect(box[0], box[1] - h / 2 + 12, 3, h - 24);
  lines.forEach((l, i) => txt(ctx, l, box[0] + 22, box[1] - h / 2 + 38 + i * 28, f, pal.ink));
  label(ctx, verdict, box[0] + 22, box[1] + h / 2 - 17, col, 13);
  ctx.restore();
}

/** streaming answer text with a soft caret */
export function streamText(ctx: Ctx, s: string, x: number, y: number, maxW: number, t: number, t0: number, pal: Pal, size = 20, cps = 55) {
  const shown = typed(s, t, t0, cps);
  const f = font(FONT.ui, size, 450);
  const lines = wrap(ctx, shown, f, maxW);
  const lh = size * 1.5;
  lines.forEach((l, i) => txt(ctx, l, x, y + i * lh, f, pal.ink));
  if (shown.length < s.length && shown.length > 0) {
    const last = lines[lines.length - 1] || '';
    const cx = x + mw(ctx, last, f) + 4;
    ctx.fillStyle = rgba(pal.brand, 0.5 + 0.5 * Math.sin(t * 12));
    ctx.fillRect(cx, y + (lines.length - 1) * lh - size * 0.85, 3, size);
  }
  return lines.length * lh;
}

export function shimmer(ctx: Ctx, x: number, y: number, w: number, t: number, pal: Pal, a = 1) {
  for (let k = 0; k < 3; k++) {
    const ph = (t * 1.6 + k * 0.33) % 1;
    ctx.fillStyle = rgba(pal.brand, a * (0.25 + 0.5 * Math.sin(ph * Math.PI)));
    rr(ctx, x, y + k * 22, w * (0.9 - k * 0.2), 10, 5);
    ctx.fill();
  }
}

export { W, H, lerp, along };
