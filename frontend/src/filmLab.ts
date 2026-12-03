/**
 * Film Lab (dev only, served at /film-lab.html by `npm run dev`; not part of the production build).
 * Plays director plans exported by backend/scripts/export_film_plans.py through the same renderer the
 * exhibition uses, and exposes window.__FILM_LAB__ for the still/contact-sheet tool (scripts/film_stills.cjs).
 */
import './components/film/cinema/fonts';
import { loadFilmAssets } from './components/film/cinema/brand';
import { renderFilmFrame, captionFrame } from './components/film/cinema/renderer';
import { FilmAssets, FilmPlan } from './components/film/cinema/types';
import { LAYOUT_LOG } from './components/film/cinema/core';
import { SceneSpeech } from './components/film/cinema/speech';

const stage = document.getElementById('stage') as HTMLCanvasElement;
const ctx = stage.getContext('2d')!;
const bar = document.getElementById('bar')!;
const info = document.getElementById('info')!;

let plan: FilmPlan | null = null;
let assets: FilmAssets | null = null;
let durations: number[] = [];
// caption-led plans carry their timed captions: the lab times each picture exactly as the kiosk does
let speech: (SceneSpeech | undefined)[] = [];
let playing = false;
let clock = 0; // absolute film seconds
let last = 0;

function locate(T: number): [number, number] {
  let acc = 0;
  for (let i = 0; i < durations.length; i++) {
    if (T < acc + durations[i]) return [i, T - acc];
    acc += durations[i];
  }
  return [durations.length - 1, durations[durations.length - 1]];
}

function frame(idx: number, t: number) {
  if (!plan || !assets) return;
  renderFilmFrame(ctx, plan, assets, idx, t, { durations, speech });
  info.textContent = `${idx + 1}/${plan.scenes.length}  ${plan.scenes[idx].kind}  t=${t.toFixed(2)}s / ${durations[idx].toFixed(1)}s  ·  ${plan.scenes[idx].narration}`;
}

async function load(slug: string) {
  plan = await (await fetch(`/film-lab/plans/${slug}.json`, { cache: 'no-store' })).json();
  assets = await loadFilmAssets(plan!);
  const captions = (plan as any).delivery === 'captions';
  durations = plan!.scenes.map((s) => (captions ? s.duration_hint : s.duration_hint + 0.5));
  speech = plan!.scenes.map((s: any, i) => (s.caption_phrases ? { lead: i === 0 ? 0.3 : 0.85, phrases: s.caption_phrases } : undefined));
  clock = 0;
  frame(0, 0);
  return { name: plan!.company.name, level: plan!.company.data_level, world: plan!.direction.world, scenes: plan!.scenes.map((s, i) => ({ i, kind: s.kind, D: durations[i] })), logo: !!assets!.logo, brand: assets!.brand };
}

/** render frames into a contact sheet and return it as a PNG data URL */
async function sheet(entries: [number, number][], cols = 3, w = 640) {
  const h = Math.round((w * 9) / 16);
  const rows = Math.ceil(entries.length / cols);
  const out = document.createElement('canvas');
  out.width = cols * w + (cols + 1) * 6;
  out.height = rows * h + (rows + 1) * 6;
  const g = out.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, out.width, out.height);
  const tile = document.createElement('canvas');
  tile.width = 1920;
  tile.height = 1080;
  const tc = tile.getContext('2d')!;
  const t0 = performance.now();
  for (let k = 0; k < entries.length; k++) {
    const [idx, t] = entries[k];
    renderFilmFrame(tc, plan!, assets!, idx, t, { durations, speech });
    await assets!.footage?.settle(); // put the clips exactly on their time, then draw again
    renderFilmFrame(tc, plan!, assets!, idx, t, { durations, speech });
    captionFrame(tc, `${idx + 1} ${plan!.scenes[idx].kind}  t=${t.toFixed(1)}`);
    g.drawImage(tile, 6 + (k % cols) * (w + 6), 6 + Math.floor(k / cols) * (h + 6), w, h);
  }
  const ms = (performance.now() - t0) / Math.max(1, entries.length);
  return { png: out.toDataURL('image/png'), msPerFrame: Math.round(ms) };
}

/** render every scene at several moments and list text that had to be cut or squeezed, per scene */
function audit(fracs = [0.35, 0.7, 0.98]) {
  const tile = document.createElement('canvas');
  tile.width = 1920;
  tile.height = 1080;
  const tc = tile.getContext('2d')!;
  return plan!.scenes.map((sc, i) => {
    LAYOUT_LOG.length = 0;
    fracs.forEach((f) => renderFilmFrame(tc, plan!, assets!, i, durations[i] * f, { durations, speech }));
    return { i: i + 1, kind: sc.kind, issues: [...LAYOUT_LOG] };
  });
}

/**
 * Layout check (Round 12): render each (scene, time) and list text that something solid covers, text that runs into
 * other text, text that straddles the edge of a card or document, and text outside the frame. Every fillText and every
 * solid object (core.mark: documents, cards, panels, chips, windows, Neb) is recorded in drawing order, in frame
 * pixels, from the real renderer.
 */
type LBox = { x0: number; y0: number; x1: number; y1: number };
function layout(entries: [number, number][]) {
  const tile = document.createElement('canvas');
  tile.width = 1920;
  tile.height = 1080;
  const tc = tile.getContext('2d')!;
  const proto = CanvasRenderingContext2D.prototype;
  const fill0 = proto.fillText;
  const rec: { items: any[]; n: number } = { items: [], n: 0 };
  proto.fillText = function (this: CanvasRenderingContext2D, s: string, x: number, y: number, maxW?: number) {
    if (this.canvas === tile && s && s.trim()) {
      const m = this.measureText(s);
      const sx = maxW !== undefined && m.width > maxW ? maxW / m.width : 1;
      const l = x - m.actualBoundingBoxLeft * sx;
      const r = x + m.actualBoundingBoxRight * sx;
      const T = this.getTransform();
      const xs: number[] = [];
      const ys: number[] = [];
      for (const [px, py] of [[l, y - m.actualBoundingBoxAscent], [r, y - m.actualBoundingBoxAscent], [l, y + m.actualBoundingBoxDescent], [r, y + m.actualBoundingBoxDescent]]) {
        xs.push(T.a * px + T.c * py + T.e);
        ys.push(T.b * px + T.d * py + T.f);
      }
      rec.items.push({ type: 'text', s, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), a: this.globalAlpha, n: rec.n++, c: this.canvas, rot: Math.abs(T.b) > 0.01 || Math.abs(T.c) > 0.01 });
    }
    return maxW === undefined ? fill0.call(this, s, x, y) : fill0.call(this, s, x, y, maxW);
  };
  const area = (b: LBox) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
  const inter = (a: LBox, b: LBox) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const out: any[] = [];
  (globalThis as any).__FILM_LAYOUT__ = rec;
  try {
    for (const [idx, t] of entries) {
      rec.items = [];
      rec.n = 0;
      renderFilmFrame(tc, plan!, assets!, idx, t, { durations, speech });
      const items = rec.items.filter((it) => it.c === tile);
      // what a viewer can read: visible, at least 9 px tall, with a letter or digit in it
      const texts = items.filter((it) => it.type === 'text' && it.a >= 0.45 && it.y1 - it.y0 >= 9 && /[A-Za-z0-9]/.test(it.s));
      const objs = items.filter((it) => it.type === 'obj' && it.a >= 0.5);
      const issues: any[] = [];
      // the object a text is printed on (drawn before it, containing it): a document's own lines, a card's title
      const holder = (T: any) => {
        let h: any = null;
        for (const O of objs) if (O.n < T.n && inter(T, O) / area(T) > 0.9 && (!h || O.n > h.n)) h = O;
        return h;
      };
      for (const T of texts) {
        const A = area(T);
        if (!A) continue;
        if (T.x0 < -2 || T.y0 < -2 || T.x1 > 1922 || T.y1 > 1082) issues.push({ type: 'offscreen', text: T.s });
        const own = holder(T);
        for (const O of objs) {
          const f = inter(T, O) / A;
          if (O.n > T.n && f > 0.12) issues.push({ type: 'covered', text: T.s, by: O.kind, f: Math.round(f * 100) / 100 });
          // a line half on a card: not when it is printed on something drawn over that card (a document lying on it)
          else if (O.n < T.n && f > 0.15 && f < 0.85 && O.kind !== 'chip' && !(own && own.n > O.n)) issues.push({ type: 'edge', text: T.s, of: O.kind, f: Math.round(f * 100) / 100 });
        }
      }
      for (let i = 0; i < texts.length; i++)
        for (let j = i + 1; j < texts.length; j++) {
          const a = texts[i];
          const b = texts[j];
          if (a.s.trim().length < 2 && b.s.trim().length < 2) continue; // letters of one word in motion
          if (/^SAMPLE\b/.test(a.s) || /^SAMPLE\b/.test(b.s)) continue; // the watermark across a sample document
          if (a.rot && b.rot) continue; // two lines of one tilted page: their boxes grow with the tilt, the lines do not meet
          const k = inter(a, b);
          if (!k) continue;
          const same = Math.abs(a.x0 - b.x0) < 3 && Math.abs(a.y0 - b.y0) < 3; // a glow or a two-pass draw of one line
          if (same) continue;
          const f = k / Math.min(area(a), area(b));
          if (f > 0.2) issues.push({ type: 'text-on-text', text: a.s, other: b.s, f: Math.round(f * 100) / 100 });
        }
      if (issues.length) out.push({ idx, t, kind: plan!.scenes[idx].kind, issues });
    }
  } finally {
    proto.fillText = fill0;
    delete (globalThis as any).__FILM_LAYOUT__;
  }
  return out;
}

function tick(now: number) {
  assets?.footage?.setLive(playing);
  if (playing && plan) {
    clock += (now - last) / 1000;
    const total = durations.reduce((a, b) => a + b, 0);
    if (clock >= total) {
      clock = total - 0.01;
      playing = false;
    }
    const [i, t] = locate(clock);
    frame(i, t);
  }
  last = now;
  requestAnimationFrame(tick);
}

async function ui() {
  const index: { slug: string; name: string; level: string; world: string }[] = await (await fetch('/film-lab/plans/index.json', { cache: 'no-store' })).json();
  const sel = document.createElement('select');
  index.forEach((p) => {
    const o = document.createElement('option');
    o.value = p.slug;
    o.textContent = `${p.name} · ${p.level} · ${p.world}`;
    sel.appendChild(o);
  });
  const play = document.createElement('button');
  play.textContent = 'Play / pause (space)';
  const scenes = document.createElement('span');
  bar.append(sel, play, scenes);
  const refreshScenes = () => {
    scenes.innerHTML = '';
    plan?.scenes.forEach((s, i) => {
      const b = document.createElement('button');
      b.textContent = String(i + 1);
      b.title = s.kind;
      b.onclick = () => {
        clock = durations.slice(0, i).reduce((a, c) => a + c, 0) + 0.01;
        frame(i, 0.01);
      };
      scenes.appendChild(b);
    });
  };
  sel.onchange = async () => {
    await load(sel.value);
    refreshScenes();
  };
  play.onclick = () => (playing = !playing);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      playing = !playing;
    }
  });
  const want = new URLSearchParams(location.search).get('plan');
  if (want) sel.value = want;
  if (index.length) {
    await load(sel.value);
    refreshScenes();
  }
  requestAnimationFrame(tick);
}

(window as any).__FILM_LAB__ = { load, frame, sheet, audit, layout, durations: () => durations };
if (!new URLSearchParams(location.search).has('headless')) ui();
