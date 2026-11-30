// Dev-only mascot inspection page (mascot-lab.html). Not part of the visitor app bundle.
import { NEB_STATES, drawNeb, poseFor, loadNebAssets, NebController, NebState } from './mascot/neb';

const q = new URLSearchParams(location.search);
const mode = q.get('mode') || 'grid';
const T = Number(q.get('t') || '1.3');
const S = Number(q.get('size') || '360');
const cv = document.getElementById('stage') as HTMLCanvasElement;
const ctx = cv.getContext('2d')!;

function stage(w: number, h: number) {
  cv.width = w;
  cv.height = h;
  const g = ctx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.max(w, h) * 0.7);
  g.addColorStop(0, '#2a1d16');
  g.addColorStop(1, '#0d0b0a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}
function label(s: string, x: number, y: number) {
  ctx.fillStyle = '#e9d8c8';
  ctx.font = '600 18px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText(s, x, y);
}

function grid() {
  const cols = 4;
  const cw = S * 1.05;
  const ch = S * 1.18;
  const states = q.get('states') ? (q.get('states')!.split(',') as NebState[]) : NEB_STATES;
  stage(cols * cw, Math.ceil(states.length / cols) * ch);
  states.forEach((s, i) => {
    const x = (i % cols) * cw + cw / 2;
    const y = Math.floor(i / cols) * ch + S * 1.02;
    const talk = s === 'speaking' || s === 'explaining' ? 0.7 : 0;
    drawNeb(ctx, x, y, S * 0.92, poseFor(s, T + i * 0.37, talk, Number(q.get('age') || '1.1')));
    label(s, x, y + S * 0.1);
  });
}

/** transition strip: idle → target over 0.6 s, sampled */
function strip() {
  const target = (q.get('to') || 'greeting') as NebState;
  const n = 8;
  const cw = S * 0.8;
  stage(n * cw, S * 1.15);
  const c = new NebController();
  for (let i = 0; i < n; i++) {
    const now = 2 + i * 0.09;
    if (i === 1) c.set(target, now);
    drawNeb(ctx, i * cw + cw / 2, S * 1.02, S * 0.9, c.pose(now, 0));
    label(`${(now - 2).toFixed(2)}s`, i * cw + cw / 2, S * 1.1);
  }
}

function live() {
  stage(S * 1.4, S * 1.2);
  const c = new NebController();
  let i = 0;
  setInterval(() => c.set(NEB_STATES[i++ % NEB_STATES.length], performance.now() / 1000), 2500);
  const tick = () => {
    stage(S * 1.4, S * 1.2);
    const now = performance.now() / 1000;
    drawNeb(ctx, cv.width / 2, S * 1.08, S, c.pose(now, c.getState() === 'speaking' ? 0.5 + 0.5 * Math.sin(now * 14) : 0));
    label(c.getState(), cv.width / 2, 28);
    requestAnimationFrame(tick);
  };
  tick();
}

loadNebAssets(() => {
  if (mode === 'strip') strip();
  else if (mode === 'live') live();
  else grid();
  (window as any).__READY__ = true;
});
