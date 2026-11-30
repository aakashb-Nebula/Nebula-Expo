/**
 * The tunnel: one continuous corridor the master presentation travels through. Every scene stands inside it, each
 * ECI stage lit in its own colour, and every cut flies deeper into it (renderer.ts `tunnelCut`). Drawn in code.
 */
import { W, H, E, clamp, lerp, rgba, mix, glow, rr, rng } from './core';
import { Pal } from './types';

type Ctx = CanvasRenderingContext2D;

/** stage colours: 1 the business (its brand), 2 understand + foundation, 3 knowledge, 4 assistants, 5 agents,
 *  6 operations, 7 simulation and the way out */
const STAGE = ['', '#5f9ea0', '#8c7ae6', '#bdd1cf', '#c7a699', '#d9774f', '#e8c98a'];
export const stageColour = (pal: Pal, k: number) => STAGE[Math.max(0, Math.min(6, k))] || pal.brand;

export const VP: [number, number] = [W / 2, H * 0.47];

/** the corridor: rounded frames receding to a lit vanishing point, floor lines, drifting dust */
export function tunnel(ctx: Ctx, t: number, k: number, pal: Pal, o: { speed?: number; a?: number; open?: number; col?: string } = {}) {
  const col = o.col || stageColour(pal, k);
  const a = o.a ?? 1;
  const speed = o.speed ?? 1;
  const open = o.open ?? 0; // 0 inside the tunnel, 1 out in the light
  ctx.save();
  ctx.fillStyle = mix(mix(pal.bg, '#000000', 0.35), col, 0.05 + open * 0.1);
  ctx.fillRect(-60, -60, W + 120, H + 120);
  // light at the end
  glow(ctx, VP[0], VP[1], 520 + open * 900, col, (0.16 + open * 0.3) * a);
  // floor and ceiling lines towards the vanishing point
  ctx.globalAlpha = 0.16 * a * (1 - open * 0.6);
  ctx.strokeStyle = col;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    ctx.beginPath();
    ctx.moveTo(VP[0], VP[1]);
    ctx.lineTo(lerp(-W * 0.3, W * 1.3, u), H + 40);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(VP[0], VP[1]);
    ctx.lineTo(lerp(-W * 0.3, W * 1.3, u), -40);
    ctx.stroke();
  }
  // frames: each one moves towards the viewer and is replaced at the far end
  const N = 9;
  for (let i = 0; i < N; i++) {
    const z = (i / N + t * 0.045 * speed) % 1; // 0 far, 1 at the viewer
    const s = 0.05 + Math.pow(z, 2.4) * 1.9;
    const w = W * s;
    const h = H * s * 0.92;
    const fa = Math.sin(Math.PI * clamp(z * 1.15)) * a * (1 - open * 0.8);
    if (fa <= 0.01) continue;
    ctx.globalAlpha = fa * 0.55;
    ctx.lineWidth = 1 + z * 2.6;
    ctx.strokeStyle = rgba(col, 0.9);
    rr(ctx, VP[0] - w / 2, VP[1] - h / 2, w, h, 24 * s + 6);
    ctx.stroke();
  }
  // dust
  const r = rng(k * 31 + 7);
  for (let i = 0; i < 46; i++) {
    const ang = r() * Math.PI * 2;
    const ph = (r() + t * 0.05 * speed * (0.6 + r())) % 1;
    const d = Math.pow(ph, 2) * W * 0.75;
    const x = VP[0] + Math.cos(ang) * d;
    const y = VP[1] + Math.sin(ang) * d * 0.62;
    ctx.globalAlpha = 0.5 * ph * a;
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1.5 + ph * 2.5, 1.5 + ph * 2.5);
  }
  ctx.restore();
}

/** the fly-through between two scenes: the old picture rushes past, the next one opens out of the tunnel */
export function tunnelCut(ctx: Ctx, q: number, A: HTMLCanvasElement, B: HTMLCanvasElement, pal: Pal, kA: number, kB: number, t: number) {
  const e = E.io(clamp(q));
  tunnel(ctx, t, kB, pal, { speed: 14, col: mix(stageColour(pal, kA), stageColour(pal, kB), e) });
  // the old scene flies past the viewer
  const qa = clamp(q / 0.5);
  if (qa < 1) {
    const k = 1 + E.inCubic(qa) * 2.4;
    ctx.save();
    ctx.globalAlpha = 1 - E.inCubic(qa);
    ctx.drawImage(A, VP[0] - VP[0] * k, VP[1] - VP[1] * k, W * k, H * k);
    ctx.restore();
  }
  // the next one grows out of the light, framed until it fills the screen
  const qb = clamp((q - 0.3) / 0.7);
  if (qb > 0) {
    const g = E.outCubic(qb);
    const k = lerp(0.1, 1, g);
    const w = W * k;
    const h = H * k;
    ctx.save();
    ctx.globalAlpha = clamp(qb * 1.6);
    rr(ctx, VP[0] - w / 2, lerp(VP[1], H / 2, g) - h / 2, w, h, lerp(40, 0, g));
    ctx.clip();
    ctx.drawImage(B, VP[0] - w / 2, lerp(VP[1], H / 2, g) - h / 2, w, h);
    ctx.restore();
  }
}
