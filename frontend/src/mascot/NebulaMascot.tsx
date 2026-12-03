import React, { useEffect, useRef } from 'react';
import { drawNeb, loadNebAssets, NebController, NebState, MASCOT_NAME } from './neb';
import { speechLevel } from './lipSync';

interface Props {
  state: NebState;
  /** on-screen height of the character in CSS px */
  size?: number;
  flip?: boolean;
  headOnly?: boolean;
  /** lip-sync to the narration that is playing (default true) */
  lipSync?: boolean;
  className?: string;
  title?: string;
  onClick?: () => void;
}

/**
 * Neb, NEBULA KnowLab's guide, as a live canvas. Same renderer as the films (mascot/neb.ts).
 * State changes blend smoothly; the mouth follows the real narration audio when it is playing.
 */
export const NebulaMascot: React.FC<Props> = ({
  state,
  size = 180,
  flip,
  headOnly,
  lipSync = true,
  className,
  title,
  onClick,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const ctrl = useRef(new NebController());
  const stateRef = useRef(state);
  const talk = useRef(0);

  useEffect(() => {
    stateRef.current = state;
    ctrl.current.set(state, performance.now() / 1000);
  }, [state]);

  const W = Math.round(size * (headOnly ? 0.78 : 0.84));
  const H = Math.round(size * (headOnly ? 0.62 : 1.04));

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let visible = true;
    const draw = () => {
      const now = performance.now() / 1000;
      const target = lipSync ? speechLevel(now) : 0;
      // fast attack, softer release so syllables read clearly
      talk.current += (target - talk.current) * (target > talk.current ? 0.55 : 0.25);
      const tv = talk.current.toFixed(1);
      if (cv.dataset.talk !== tv) cv.dataset.talk = tv; // observable lip-sync level (tests / debugging)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const pose = ctrl.current.pose(now, talk.current);
      // any audible narration makes the mouth move, whatever the gesture
      if (talk.current > 0.02 && pose.mouthOpen < talk.current * 0.8) pose.mouthOpen = talk.current * 0.8;
      if (headOnly) drawNeb(ctx, W / 2, H * 0.98 - size * 0.02, size, pose, { headOnly: true, flip });
      else drawNeb(ctx, W / 2, H - size * 0.03, size, pose, { flip });
      if (alive && visible && !document.hidden) raf = requestAnimationFrame(draw);
    };
    let alive = true;
    loadNebAssets(() => {
      // the assets may arrive after this mascot has left the screen: never restart a loop that was cleaned up
      if (!alive) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    });
    raf = requestAnimationFrame(draw);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible) raf = requestAnimationFrame(draw);
    });
    io.observe(cv);
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && visible) raf = requestAnimationFrame(draw);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [W, H, size, flip, headOnly, lipSync]);

  return (
    <canvas
      ref={ref}
      style={{ width: W, height: H }}
      className={className}
      role="img"
      aria-label={title || `${MASCOT_NAME}, the NEBULA guide (${state})`}
      title={title}
      onClick={onClick}
      data-mascot-state={state}
    />
  );
};
