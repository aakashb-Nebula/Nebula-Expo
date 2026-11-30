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

const stage = document.getElementById('stage') as HTMLCanvasElement;
const ctx = stage.getContext('2d')!;
const bar = document.getElementById('bar')!;
const info = document.getElementById('info')!;

let plan: FilmPlan | null = null;
let assets: FilmAssets | null = null;
let durations: number[] = [];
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
  renderFilmFrame(ctx, plan, assets, idx, t, { durations });
  info.textContent = `${idx + 1}/${plan.scenes.length}  ${plan.scenes[idx].kind}  t=${t.toFixed(2)}s / ${durations[idx].toFixed(1)}s  ·  ${plan.scenes[idx].narration}`;
}

async function load(slug: string) {
  plan = await (await fetch(`/film-lab/plans/${slug}.json`, { cache: 'no-store' })).json();
  assets = await loadFilmAssets(plan!);
  durations = plan!.scenes.map((s) => s.duration_hint + 0.5);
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
    renderFilmFrame(tc, plan!, assets!, idx, t, { durations });
    await assets!.footage?.settle(); // put the clips exactly on their time, then draw again
    renderFilmFrame(tc, plan!, assets!, idx, t, { durations });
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
    fracs.forEach((f) => renderFilmFrame(tc, plan!, assets!, i, durations[i] * f, { durations }));
    return { i: i + 1, kind: sc.kind, issues: [...LAYOUT_LOG] };
  });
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

(window as any).__FILM_LAB__ = { load, frame, sheet, audit, durations: () => durations };
if (!new URLSearchParams(location.search).has('headless')) ui();
