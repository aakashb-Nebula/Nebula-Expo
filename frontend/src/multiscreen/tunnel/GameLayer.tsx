/**
 * The tunnel ball game, drawn on one screen. It has no rules of its own: it draws the ball exactly where the show
 * controller says (positions in metres on the real screen, so the size and speed match the physical monitor), with its
 * spin and shadow, and a soft glow on the edge the ball is about to leave by. The ball is drawn smoothly between the
 * controller's frames (ballMotion.ts), so it moves at the speed the robots' real motion gives it, with a faint trail
 * when it is fast.
 */
import React, { useEffect, useRef } from 'react';
import { COLOR } from '../../components/presentation/system';
import type { TunnelBall, TunnelFrame, TunnelLink, TunnelMode } from './tunnelLink';
import { ballMotion } from './ballMotion';
import { NebulaLogo } from '../../components/NebulaLogo';
import type { TunnelScene } from './scene3d';

const FADE_MS = 450;

function drawFrame(ctx: CanvasRenderingContext2D, W: number, H: number, f: TunnelFrame | null, frames: TunnelFrame[], now: number) {
  // background: the display PCs' own Nebula surface, fully opaque (nothing of the page underneath shows through)
  ctx.fillStyle = COLOR.bg;
  ctx.fillRect(0, 0, W, H);
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.38, 0, W * 0.5, H * 0.38, Math.max(W, H) * 0.75);
  bg.addColorStop(0, `${COLOR.teal}88`);
  bg.addColorStop(1, COLOR.bg);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // slow drifting specks, so the screen is alive between passes
  ctx.fillStyle = `${COLOR.sage}22`;
  for (let k = 0; k < 28; k++) {
    const sx = ((k * 0.6180339 + now * 0.000004 * (1 + (k % 3))) % 1) * W;
    const sy = ((k * 0.381966) % 1) * H * 0.8;
    ctx.beginPath();
    ctx.arc(sx, sy, 1 + (k % 3), 0, Math.PI * 2);
    ctx.fill();
  }

  if (!f) return;
  const { geo, screen } = f;
  const sx = W / geo.w;
  const sy = H / geo.h;
  const rad = geo.r * sy;

  // the shelf the ball rests on
  const shelf = ctx.createLinearGradient(0, H - rad * 0.5, 0, H);
  shelf.addColorStop(0, 'rgba(189,209,207,0)');
  shelf.addColorStop(1, 'rgba(189,209,207,0.16)');
  ctx.fillStyle = shelf;
  ctx.fillRect(0, H - rad * 0.5, W, rad * 0.5);

  // glow on the edge the ball is about to leave by
  if (screen.glow) {
    const right = screen.glow === 'RIGHT';
    const gw = W * 0.12;
    const g = ctx.createLinearGradient(right ? W : 0, 0, right ? W - gw : gw, 0);
    const pulse = 0.22 + 0.1 * Math.sin(now / 260);
    g.addColorStop(0, `rgba(189,209,207,${pulse})`);
    g.addColorStop(1, 'rgba(189,209,207,0)');
    ctx.fillStyle = g;
    ctx.fillRect(right ? W - gw : 0, 0, gw, H);
  }

  const { balls, trail } = ballMotion(frames, now);

  // a faint trail behind a fast ball, oldest first
  for (let k = trail.length - 1; k >= 0; k--) {
    for (const b of trail[k]) {
      ctx.fillStyle = `rgba(240,106,72,${0.16 * (1 - k / trail.length)})`;
      ctx.beginPath();
      ctx.arc((b.x + geo.w / 2) * sx, H - b.y * sy, rad * (1 - 0.08 * (k + 1)), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const b of balls) drawBall(ctx, b, geo, W, H, sx, sy, rad);
}

function drawBall(ctx: CanvasRenderingContext2D, b: TunnelBall, geo: TunnelFrame['geo'], W: number, H: number, sx: number, sy: number, rad: number) {
  const cx = (b.x + geo.w / 2) * sx;
  const cy = H - b.y * sy;
  if (cx < -rad * 2 || cx > W + rad * 2 || cy < -rad * 2 || cy > H + rad * 2) return;

  // shadow on the shelf: smaller and fainter the higher the ball is
  const lift = Math.max(0, b.y - geo.r) * sy;
  const k = Math.max(0, 1 - lift / (H * 0.6));
  if (k > 0) {
    ctx.fillStyle = `rgba(0,0,0,${0.45 * k})`;
    ctx.beginPath();
    ctx.ellipse(cx, H - rad * 0.12, rad * (0.6 + 0.4 * k), rad * 0.16 * k + 1, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // the ball
  const body = ctx.createRadialGradient(cx - rad * 0.35, cy - rad * 0.4, rad * 0.1, cx, cy, rad);
  body.addColorStop(0, '#ffc2a8');
  body.addColorStop(0.45, '#f06a48');
  body.addColorStop(1, '#7a232e');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.fill();

  // a band that turns with the roll, so it reads as rolling, not sliding
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(b.spin);
  ctx.strokeStyle = 'rgba(255,236,226,0.55)';
  ctx.lineWidth = rad * 0.16;
  ctx.beginPath();
  ctx.ellipse(0, 0, rad * 0.95, rad * 0.32, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // fixed highlight (the light does not turn with the ball)
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(cx - rad * 0.38, cy - rad * 0.42, rad * 0.22, rad * 0.14, -0.6, 0, Math.PI * 2);
  ctx.fill();
}

export const GameLayer: React.FC<{ link: TunnelLink; visible: boolean }> = ({ link, visible }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    let raf = 0;
    let hiddenSince = 0;
    let gone = false;
    let scene: TunnelScene | null = null;
    let ctx: CanvasRenderingContext2D | null = null;
    const slot = Math.max(0, parseInt((link.screen || 'M1').slice(1), 10) - 1);
    // the 3D game (three.js, loaded on demand); the flat 2D drawing if this PC has no WebGL
    import('./scene3d')
      .then((m) => {
        if (gone) return;
        try {
          scene = new m.TunnelScene(cv, slot);
        } catch (e) {
          console.warn('tunnel: no 3D, drawing in 2D', e);
          ctx = cv.getContext('2d');
        }
      })
      .catch(() => {
        if (!gone) ctx = cv.getContext('2d');
      });
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      // keep drawing through the fade-out, then rest while the film is on screen
      if (!visibleRef.current) {
        hiddenSince ||= now;
        if (now - hiddenSince > FADE_MS + 100) return;
      } else hiddenSince = 0;
      if (scene) {
        scene.render(now, link.frame.current, link.frames.current);
        return;
      }
      if (!ctx) return;
      const dpr = window.devicePixelRatio || 1;
      const W = cv.clientWidth;
      const H = cv.clientHeight;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
        cv.width = Math.round(W * dpr);
        cv.height = Math.round(H * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFrame(ctx, W, H, link.frame.current, link.frames.current, now);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      scene?.dispose();
    };
  }, [link.frame, link.frames, link.screen]);

  return (
    <canvas
      ref={canvas}
      className="absolute inset-0 w-full h-full"
      style={{ opacity: visible ? 1 : 0, transition: `opacity ${FADE_MS}ms ease` }}
      data-testid="tunnel-game"
    />
  );
};

/** What a tunnel screen shows on top of the display page: the game, the logo, or nothing (the film shows through). */
export const TunnelLayer: React.FC<{ link: TunnelLink; label: string }> = ({ link, label }) => {
  const mode: TunnelMode | null = link.mode;
  return (
    <div
      className="absolute inset-0 z-20 pointer-events-none"
      style={{ visibility: mode === 'VIDEO' ? 'hidden' : 'visible', transition: `visibility 0s linear ${mode === 'VIDEO' ? FADE_MS : 0}ms` }}
      data-testid="tunnel-layer"
      data-mode={mode ?? ''}
    >
      <GameLayer link={link} visible={mode === 'GAME'} />
      <div
        className="absolute inset-0 flex flex-col items-center justify-center gap-6 text-white select-none"
        style={{
          opacity: mode === 'LOGO' ? 1 : 0,
          transition: `opacity ${FADE_MS}ms ease`,
          // opaque: the display page underneath (its own logo and title) never shows through
          background: `radial-gradient(ellipse at 50% 38%, ${COLOR.teal}55 0%, ${COLOR.bg} 68%), ${COLOR.bg}`,
        }}
        data-testid="tunnel-logo"
      >
        <NebulaLogo markSize={72} wordmarkHeight={44} />
        <p className="text-sm font-mono tracking-[0.3em] uppercase text-nebula-sage">{label}</p>
      </div>
    </div>
  );
};
