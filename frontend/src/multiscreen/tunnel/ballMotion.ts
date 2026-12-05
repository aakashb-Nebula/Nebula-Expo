/**
 * Smooth ball motion on a tunnel screen. The show controller sends the ball's position about 60 times a second, each
 * frame stamped with the controller's own clock. Frames do not arrive evenly (timers, network), so the screen draws the
 * ball a few hundredths of a second behind the newest frame, between the two frames around that moment: the ball moves
 * at exactly the speed the controller computed from the robot's real motion, with no stutter.
 */
import type { TunnelBall, TunnelFrame } from './tunnelLink';

/** draw this far behind the newest frame (seconds): always between two frames, even when one is late */
export const DRAW_DELAY = 0.05;

/** the controller's clock as seen from this screen: smallest (arrival - stamp) over the recent frames */
export function clockOffset(frames: TunnelFrame[]): number | null {
  if (!frames.length) return null;
  let o = Infinity;
  for (const f of frames) o = Math.min(o, f.at / 1000 - f.t);
  return o;
}

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** the balls on this screen at controller time `t` */
export function ballsAt(frames: TunnelFrame[], t: number): TunnelBall[] {
  const n = frames.length;
  if (!n) return [];
  if (t <= frames[0].t) return frames[0].screen.balls;
  if (t >= frames[n - 1].t) return frames[n - 1].screen.balls;
  let i = n - 2;
  while (i > 0 && frames[i].t > t) i -= 1;
  const a = frames[i];
  const b = frames[i + 1];
  const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
  const A = a.screen.balls;
  const B = b.screen.balls;
  if (A.length !== B.length) return u < 0.5 ? A : B; // the ball arriving on or leaving this screen
  return A.map((p, k) => ({ x: lerp(p.x, B[k].x, u), y: lerp(p.y, B[k].y, u), spin: lerp(p.spin, B[k].spin, u) }));
}

/** where to draw the ball now, and a short trail of where it just was (empty when it moves slowly) */
export function ballMotion(frames: TunnelFrame[], nowMs: number): { balls: TunnelBall[]; trail: TunnelBall[][] } {
  const off = clockOffset(frames);
  if (off === null) return { balls: [], trail: [] };
  const t = nowMs / 1000 - off - DRAW_DELAY;
  const balls = ballsAt(frames, t);
  const trail: TunnelBall[][] = [];
  if (balls.length) {
    for (let k = 1; k <= 5; k++) trail.push(ballsAt(frames, t - k * 0.018));
    // only a fast ball leaves a trail (over 0.6 m/s)
    const last = trail[0];
    const fast = last.length === balls.length && balls.some((b, i) => Math.hypot(b.x - last[i].x, b.y - last[i].y) / 0.018 > 0.6);
    if (!fast) trail.length = 0;
  }
  return { balls, trail };
}
