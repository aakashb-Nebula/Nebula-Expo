/**
 * "Ready for takeoff?" — the closing transition between Phase 6 and the feedback form (final round).
 *
 * Sequence: the question appears → an airplane flies into the scene, crosses it along a climbing curve leaving a
 * contrail → it flies out → the scene fades and `onDone` is called once. The flight is driven by
 * requestAnimationFrame from its own clock (the airplane's position and heading come from a cubic Bézier path), so it
 * ends when the airplane has actually left the frame, not on a guessed delay.
 *
 * Safety: `onDone` runs exactly once; a watchdog completes it if the page's animation frames stop (a hidden tab), an
 * error inside it completes it at once (error boundary), and reduced-motion viewers get the question only. The
 * feedback form therefore always appears. It adds no dependency (framer-motion and the CineKit tokens already exist).
 */
import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CINE, CineStage, Kicker, KineticTitle } from './CineKit';
import { soundEngine } from '../film/core/soundEngine';

const W = 1600;
const H = 900;
// the flight path (viewBox units): in low from the left, climbing across, out high on the right
const P = [
  { x: -220, y: 700 },
  { x: 420, y: 760 },
  { x: 1020, y: 420 },
  { x: 1860, y: 90 },
];
const T_TITLE = 0.7; // s: the question settles before the airplane appears
const T_FLIGHT = 3.1; // s: from entering to leaving the frame
const T_FADE = 0.45; // s: the scene fades into the form
const TOTAL = T_TITLE + T_FLIGHT + T_FADE;

function bez(t: number) {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  const x = a * P[0].x + b * P[1].x + c * P[2].x + d * P[3].x;
  const y = a * P[0].y + b * P[1].y + c * P[2].y + d * P[3].y;
  // tangent: the airplane's heading
  const dx = 3 * u * u * (P[1].x - P[0].x) + 6 * u * t * (P[2].x - P[1].x) + 3 * t * t * (P[3].x - P[2].x);
  const dy = 3 * u * u * (P[1].y - P[0].y) + 6 * u * t * (P[2].y - P[1].y) + 3 * t * t * (P[3].y - P[2].y);
  return { x, y, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2); // ease-in-out (take off, cruise out)
const PATH_D = `M ${P[0].x} ${P[0].y} C ${P[1].x} ${P[1].y}, ${P[2].x} ${P[2].y}, ${P[3].x} ${P[3].y}`;

const Flight: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const plane = useRef<SVGGElement>(null);
  const trail = useRef<SVGPathElement>(null);
  const [fading, setFading] = useState(false);
  const doneRef = useRef(false);
  const finish = useRef(() => {});
  finish.current = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone();
  };

  useEffect(() => {
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // watchdog: animation frames stop in a hidden tab; the form must still appear
    const watchdog = window.setTimeout(() => finish.current(), (reduced ? 1.6 : TOTAL + 1.5) * 1000);
    if (reduced) {
      const t = window.setTimeout(() => finish.current(), 1400);
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(watchdog);
      };
    }
    const len = trail.current?.getTotalLength?.() || 2400;
    if (trail.current) {
      trail.current.style.strokeDasharray = `${len}`;
      trail.current.style.strokeDashoffset = `${len}`;
    }
    let raf = 0;
    let t0 = 0;
    let whoosh = false;
    let fadeStarted = false;
    const step = (now: number) => {
      if (!t0) t0 = now;
      const s = (now - t0) / 1000;
      const k = Math.min(1, Math.max(0, (s - T_TITLE) / T_FLIGHT));
      const p = bez(ease(k));
      if (plane.current) {
        plane.current.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.angle.toFixed(2)})`);
        plane.current.style.opacity = s < T_TITLE ? '0' : '1';
      }
      if (trail.current) trail.current.style.strokeDashoffset = `${len * (1 - ease(k))}`;
      if (!whoosh && k > 0.38) {
        whoosh = true;
        try {
          soundEngine.cue('whoosh'); // the narration has finished: one soft pass-by, nothing else
        } catch (e) {
          console.warn('[Takeoff] whoosh cue unavailable:', e);
        }
      }
      if (k >= 1 && !fadeStarted) {
        fadeStarted = true; // the airplane has left the frame
        setFading(true);
      }
      if (s >= TOTAL) {
        finish.current();
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(watchdog);
    };
  }, []);

  return (
    <motion.div
      className="fixed inset-0 z-[70]"
      initial={{ opacity: 0 }}
      animate={{ opacity: fading ? 0 : 1 }}
      transition={{ duration: fading ? T_FADE : 0.35, ease: 'easeInOut' }}
      data-testid="takeoff"
      data-phase={fading ? 'leaving' : 'flying'}
    >
      <CineStage className="w-full h-full" glow="rgba(51,90,100,0.34)" at="50% 62%">
        {/* the sky: soft cloud banks drifting past (parallax), under the flight */}
        <svg className="absolute inset-0 w-full h-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
          <defs>
            <linearGradient id="tk-trail" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor={CINE.sage} stopOpacity="0" />
              <stop offset="70%" stopColor={CINE.sage} stopOpacity="0.35" />
              <stop offset="100%" stopColor={CINE.ink} stopOpacity="0.75" />
            </linearGradient>
            <filter id="tk-soft" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="28" />
            </filter>
          </defs>
          {[
            { y: 250, r: 150, o: 0.10, d: 9 },
            { y: 640, r: 210, o: 0.08, d: 7 },
            { y: 470, r: 120, o: 0.07, d: 5.5 },
          ].map((c, i) => (
            <motion.ellipse
              key={i}
              cy={c.y}
              rx={c.r * 2.2}
              ry={c.r * 0.55}
              fill={i === 1 ? CINE.plum : CINE.teal}
              opacity={c.o * 4}
              filter="url(#tk-soft)"
              initial={{ cx: W + 300 + i * 200 }}
              animate={{ cx: -400 - i * 120 }}
              transition={{ duration: c.d, ease: 'linear' }}
            />
          ))}
          {/* the horizon line the airplane lifts away from */}
          <motion.line x1={0} x2={W} y1={770} y2={770} stroke={CINE.copper} strokeOpacity={0.25} strokeWidth={1.5}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.1, ease: 'easeOut' }} />
          {/* contrail: drawn behind the airplane as it flies */}
          <path ref={trail} d={PATH_D} fill="none" stroke="url(#tk-trail)" strokeWidth={5} strokeLinecap="round" />
          {/* the airplane (pointing along +x; placed and banked every frame) */}
          <g ref={plane} style={{ opacity: 0 }}>
            <g transform="scale(1.15)">
              <path d="M 70 0 C 62 -7, 40 -9, -40 -7 L -52 -6 L -58 0 L -52 6 L -40 7 C 40 9, 62 7, 70 0 Z" fill={CINE.ink} />
              <path d="M 18 -6 L -14 -58 L -28 -58 L -10 -6 Z" fill={CINE.sage} />
              <path d="M 18 6 L -14 58 L -28 58 L -10 6 Z" fill={CINE.sage} opacity={0.85} />
              <path d="M -38 -6 L -54 -26 L -62 -26 L -52 -5 Z" fill={CINE.copper} />
              <path d="M -38 6 L -54 22 L -61 22 L -52 5 Z" fill={CINE.copper} opacity={0.85} />
              <path d="M 52 -3 C 56 -3, 60 -1.5, 62 0 L 52 0 Z" fill={CINE.teal} />
              <circle cx={-60} cy={0} r={3} fill={CINE.copperDeep} />
            </g>
          </g>
        </svg>
        <div className="relative z-10 h-full flex flex-col items-center justify-start pt-[16vh] px-6 text-center select-none">
          <Kicker color={CINE.sage}>NEBULA KnowLab × ECI</Kicker>
          <KineticTitle as="h1" className="mt-4 text-5xl sm:text-7xl" period={false} parts={[{ text: 'Ready for' }, { text: 'takeoff?', accent: true }]} />
        </div>
      </CineStage>
    </motion.div>
  );
};

class Guard extends React.Component<{ onDone: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error('[Takeoff] the transition failed; opening the feedback form:', error);
    this.props.onDone();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Plays once, then calls `onDone` (exactly once). */
export const TakeoffTransition: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const once = useRef(false);
  const done = () => {
    if (once.current) return;
    once.current = true;
    onDone();
  };
  return (
    <Guard onDone={done}>
      <Flight onDone={done} />
    </Guard>
  );
};
