/** Visual primitives of the presentation design system (see system.ts). Geometry, type and motion only. */
import React, { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { COLOR, DUR, EASE, FONT, GRID, STAGE, TYPE, fadeOnly, rise, tx } from './system';
import { globalAudioManager } from '../../services/globalAudioManager';

/* ------------------------------------------------------------------ motion preference */

const Calm = createContext(false);
/** entrance for an element: rise and settle, or a plain fade when the viewer prefers reduced motion */
export function useEnter() {
  const calm = useContext(Calm);
  return (delay = 0, y = 20) => (calm ? fadeOnly(delay) : rise(delay, y));
}
export const useCalm = () => useContext(Calm);

/* ------------------------------------------------------------------ the 1920 x 1080 stage */

/** A fixed 1920 x 1080 composition scaled to fit its parent (letterboxed), so every display shows the same layout. */
export const Stage: React.FC<{ children: React.ReactNode; testid?: string; dataChapter?: string }> = ({ children, testid, dataChapter }) => {
  const host = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  const calm = !!useReducedMotion();
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const fit = () => setK(Math.min(el.clientWidth / STAGE.w, el.clientHeight / STAGE.h));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <Calm.Provider value={calm}>
      <div ref={host} className="relative w-full h-full overflow-hidden" style={{ background: COLOR.bg }} data-testid={testid} data-chapter={dataChapter}>
        <div
          className="absolute left-1/2 top-1/2"
          style={{ width: STAGE.w, height: STAGE.h, transform: `translate(-50%, -50%) scale(${k})`, transformOrigin: 'center', fontFamily: FONT.display, color: COLOR.ink }}
          data-stage
        >
          {children}
        </div>
      </div>
    </Calm.Provider>
  );
};

/* ------------------------------------------------------------------ the backdrop */

/**
 * The one backdrop: a faint measured grid, two thin geometric arcs and a soft pool of the chapter's colour that drifts
 * very slowly (depth without distraction). No particles, no imagery.
 */
export const Backdrop: React.FC<{ tone?: string; variant?: number }> = ({ tone = COLOR.teal, variant = 0 }) => {
  const calm = useCalm();
  const cx = [1500, 1560, 360, 1640, 1460, 420, 1520, 980][variant % 8];
  const cy = [300, 760, 820, 220, 840, 260, 520, 960][variant % 8];
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
      <motion.div
        className="absolute"
        style={{ width: 1500, height: 1500, left: cx - 750, top: cy - 750, background: `radial-gradient(closest-side, ${tone}55, transparent 72%)` }}
        animate={calm ? undefined : { x: [0, 40, 0], y: [0, -26, 0] }}
        transition={{ duration: 24, repeat: Infinity, ease: 'easeInOut' }}
      />
      <svg width={STAGE.w} height={STAGE.h} className="absolute inset-0">
        <defs>
          <pattern id="nebula-grid" width="80" height="80" patternUnits="userSpaceOnUse">
            <path d="M80 0H0V80" fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width={STAGE.w} height={STAGE.h} fill="url(#nebula-grid)" />
        <motion.circle
          cx={cx}
          cy={cy}
          r={420}
          fill="none"
          stroke="rgba(255,255,255,0.07)"
          strokeWidth="1"
          initial={calm ? false : { pathLength: 0 } as any}
          animate={{ pathLength: 1 } as any}
          transition={{ duration: 2.4, ease: EASE }}
        />
        <motion.circle
          cx={cx}
          cy={cy}
          r={600}
          fill="none"
          stroke="rgba(255,255,255,0.04)"
          strokeWidth="1"
          strokeDasharray="2 10"
          initial={calm ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.6, duration: 1.6 }}
        />
      </svg>
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)' }} />
    </div>
  );
};

/* ------------------------------------------------------------------ type */

/** Chapter heading: numbered kicker with a drawn rule, then the title revealed word by word (accent words in colour). */
export const ChapterHead: React.FC<{ n?: number; kicker: string; title: string; accent?: string; color?: string; size?: number; width?: number }> = ({
  n,
  kicker,
  title,
  accent,
  color = COLOR.neutral,
  size = TYPE.title,
  width = 1500,
}) => {
  const calm = useCalm();
  const enter = useEnter();
  const words = title.split(/\s+/).filter(Boolean);
  const acc = new Set((accent || '').split(/\s+/).filter(Boolean));
  return (
    <div className="absolute" style={{ left: GRID.margin, top: GRID.top, width }}>
      <motion.div {...enter(0, 8)} className="flex items-center gap-4 uppercase" style={{ fontFamily: FONT.mono, fontSize: TYPE.kicker, letterSpacing: '0.32em', color }}>
        {n !== undefined && <span style={{ color: COLOR.dim }}>{String(n).padStart(2, '0')}</span>}
        <motion.span className="inline-block h-px" style={{ background: color, width: 56, transformOrigin: 'left' }} initial={calm ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={tx(0.15, 0.6)} />
        <span>{kicker}</span>
      </motion.div>
      <h2 className="mt-5 font-bold" style={{ fontSize: size, lineHeight: 1.04, letterSpacing: '-0.022em' }}>
        {words.map((w, i) => (
          <motion.span
            key={i}
            className="inline-block mr-[0.24em]"
            style={{ color: acc.has(w) ? color : COLOR.ink }}
            initial={calm ? { opacity: 0 } : { opacity: 0, y: '0.32em', filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={tx(0.25 + i * 0.06, 0.7)}
          >
            {w}
          </motion.span>
        ))}
      </h2>
    </div>
  );
};

export const Kicker: React.FC<{ children: React.ReactNode; color?: string; style?: Record<string, any> }> = ({ children, color = COLOR.dim, style }) => (
  <div className="uppercase" style={{ fontFamily: FONT.mono, fontSize: TYPE.kicker - 2, letterSpacing: '0.28em', color, ...style }}>
    {children}
  </div>
);

/** small evidence label: what kind of statement this is (illustrative, potential, sector-level) */
export const Note: React.FC<{ children: React.ReactNode; delay?: number; style?: Record<string, any> }> = ({ children, delay = 0.6, style }) => {
  const enter = useEnter();
  return (
    <motion.div {...enter(delay, 6)} className="inline-flex items-center gap-3 rounded-full px-5 py-2" style={{ border: `1px solid ${COLOR.lineHi}`, fontSize: TYPE.small - 3, color: COLOR.dim, ...style }}>
      <span className="inline-block w-2 h-2 rounded-full" style={{ background: COLOR.blush }} />
      {children}
    </motion.div>
  );
};

/* ------------------------------------------------------------------ surfaces */

export const Card: React.FC<{ children: React.ReactNode; delay?: number; accent?: string; style?: Record<string, any>; pad?: number; testid?: string }> = ({
  children,
  delay = 0,
  accent,
  style,
  pad = 30,
  testid,
}) => {
  const enter = useEnter();
  return (
    <motion.div
      {...enter(delay, 24)}
      data-testid={testid}
      className="relative rounded-[22px] overflow-hidden"
      style={{ background: COLOR.surface, border: `1px solid ${COLOR.line}`, padding: pad, ...style }}
    >
      {accent && <div className="absolute left-0 top-0 bottom-0" style={{ width: 4, background: accent }} />}
      {children}
    </motion.div>
  );
};

export const Chip: React.FC<{ children: React.ReactNode; color?: string; delay?: number }> = ({ children, color = COLOR.sage, delay = 0 }) => {
  const enter = useEnter();
  return (
    <motion.span {...enter(delay, 6)} className="inline-flex items-center rounded-full px-4 py-1.5" style={{ fontSize: TYPE.small - 2, color: COLOR.ink, background: `${color}1f`, border: `1px solid ${color}44` }}>
      {children}
    </motion.span>
  );
};

/* ------------------------------------------------------------------ diagrams */

/** an arrow drawn from left to right (a connector between two things) */
export const Arrow: React.FC<{ w?: number; delay?: number; color?: string; vertical?: boolean }> = ({ w = 80, delay = 0, color = COLOR.sage, vertical }) => {
  const calm = useCalm();
  const d = vertical ? `M10 2 V${w - 6}` : `M2 10 H${w - 6}`;
  const head = vertical ? `M3 ${w - 13} L10 ${w - 4} L17 ${w - 13}` : `M${w - 13} 3 L${w - 4} 10 L${w - 13} 17`;
  return (
    <svg width={vertical ? 20 : w} height={vertical ? w : 20} viewBox={vertical ? `0 0 20 ${w}` : `0 0 ${w} 20`} className="shrink-0" aria-hidden>
      <motion.path d={d} stroke={color} strokeWidth="2" fill="none" initial={calm ? { opacity: 0 } : ({ pathLength: 0 } as any)} animate={({ pathLength: 1, opacity: 1 } as any)} transition={tx(delay, DUR.draw)} />
      <motion.path d={head} stroke={color} strokeWidth="2" fill="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={tx(delay + DUR.draw * 0.8, 0.3)} />
    </svg>
  );
};

/**
 * A process flow: numbered nodes on one line, the line drawn through them in order, each label appearing as the line
 * reaches it. `active` lights one step (for a narrated walk-through).
 */
export const Flow: React.FC<{
  steps: { name: string; detail?: string }[];
  width: number;
  delay?: number;
  color?: string;
  active?: number;
  testid?: string;
  /** what each node shows (default 1, 2, 3 ...), e.g. the phase numbers 0-6 */
  marks?: (string | number)[];
}> = ({ steps, width, delay = 0, color = COLOR.sage, active = -1, testid, marks }) => {
  const calm = useCalm();
  const n = Math.max(1, steps.length);
  const col = width / n;
  const each = 0.5;
  return (
    <div className="relative" style={{ width }} data-testid={testid}>
      <svg width={width} height={60} className="absolute left-0 top-0" aria-hidden>
        <line x1={col / 2} y1={30} x2={width - col / 2} y2={30} stroke={COLOR.line} strokeWidth="2" />
        <motion.line
          x1={col / 2}
          y1={30}
          x2={width - col / 2}
          y2={30}
          stroke={color}
          strokeWidth="2"
          initial={calm ? { opacity: 0 } : ({ pathLength: 0 } as any)}
          animate={({ pathLength: 1, opacity: 1 } as any)}
          transition={{ delay, duration: Math.max(0.6, (n - 1) * each), ease: 'linear' }}
        />
      </svg>
      <div className="relative grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => {
          const at = delay + i * each;
          const on = active === i;
          return (
            <div key={s.name + i} className="flex flex-col items-center text-center px-3">
              <motion.div
                initial={calm ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={tx(at, 0.5)}
                className="relative z-10 flex items-center justify-center rounded-full font-semibold"
                style={{ width: 60, height: 60, fontSize: 24, background: on ? color : COLOR.bg, color: on ? COLOR.bg : COLOR.ink, border: `2px solid ${color}`, transition: 'background 0.5s, color 0.5s' }}
              >
                {marks ? marks[i] : i + 1}
              </motion.div>
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={tx(at + 0.15)} className="mt-5 font-semibold" style={{ fontSize: n > 5 ? 23 : 27, lineHeight: 1.2, color: COLOR.ink }}>
                {s.name}
              </motion.div>
              {s.detail && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={tx(at + 0.3)} className="mt-2" style={{ fontSize: TYPE.small - 1, lineHeight: 1.35, color: COLOR.dim }}>
                  {s.detail}
                </motion.div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** a vertical list of steps joined by a drawn line (before / after workflows) */
export const Steps: React.FC<{ items: string[]; color: string; delay?: number; muted?: boolean; testid?: string }> = ({ items, color, delay = 0, muted, testid }) => {
  const calm = useCalm();
  return (
    <div className="relative" data-testid={testid}>
      <motion.div
        className="absolute"
        style={{ left: 15, top: 16, bottom: 16, width: 2, background: color, opacity: 0.5, transformOrigin: 'top' }}
        initial={calm ? { opacity: 0 } : { scaleY: 0 }}
        animate={{ scaleY: 1, opacity: 0.5 }}
        transition={{ delay, duration: Math.max(0.6, items.length * 0.4), ease: 'linear' }}
      />
      <div className="space-y-5">
        {items.map((t, i) => (
          <motion.div key={t + i} initial={{ opacity: 0, x: calm ? 0 : -10 }} animate={{ opacity: 1, x: 0 }} transition={tx(delay + i * 0.4, 0.55)} className="relative flex items-start gap-5">
            <span className="relative z-10 shrink-0 rounded-full flex items-center justify-center" style={{ width: 32, height: 32, border: `2px solid ${color}`, background: COLOR.bg, fontSize: 15, fontFamily: FONT.mono, color }}>
              {i + 1}
            </span>
            <span style={{ fontSize: TYPE.body - 2, lineHeight: 1.35, color: muted ? COLOR.dim : COLOR.ink }}>{t}</span>
          </motion.div>
        ))}
      </div>
    </div>
  );
};

/** one row of a problem -> answer map: left statement, drawn arrow, right statement */
export const MapRow: React.FC<{ left: React.ReactNode; right: React.ReactNode; delay?: number; leftColor?: string; rightColor?: string; leftW?: number; arrowW?: number }> = ({
  left,
  right,
  delay = 0,
  leftColor = COLOR.problem,
  rightColor = COLOR.solution,
  leftW = 560,
  arrowW = 110,
}) => {
  const enter = useEnter();
  return (
    <div className="flex items-center gap-6">
      <motion.div {...enter(delay, 0)} className="rounded-2xl px-6 py-4 shrink-0" style={{ width: leftW, border: `1px solid ${leftColor}55`, background: `${leftColor}12` }}>
        {left}
      </motion.div>
      <Arrow w={arrowW} delay={delay + 0.35} color={rightColor} />
      <motion.div {...enter(delay + 0.8, 0)} className="rounded-2xl px-6 py-4 flex-1 min-w-0" style={{ border: `1px solid ${rightColor}44`, background: `${rightColor}10` }}>
        {right}
      </motion.div>
    </div>
  );
};

export { EASE, DUR, GRID, COLOR, TYPE, FONT };

/* ------------------------------------------------------------------ captions */


/** the narration's current sentence, word by word as it is spoken, sized for the 1920 x 1080 stage */
export const StageCaption: React.FC = () => {
  const [sentence, setSentence] = React.useState('');
  const [progress, setProgress] = React.useState(0);
  React.useEffect(() => {
    let raf = 0;
    const unsub = globalAudioManager.subscribe({
      onSentenceStart: (s: string) => setSentence(s),
      onStateChange: (st: string) => {
        if (st === 'IDLE' || st === 'STOPPING' || st === 'COMPLETED') setSentence('');
      },
    } as any);
    const tick = () => {
      const el = globalAudioManager.getActiveAudioElement();
      if (el && el.duration && isFinite(el.duration)) setProgress(Math.min(1, el.currentTime / el.duration));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      unsub();
      cancelAnimationFrame(raf);
    };
  }, []);
  if (!sentence) return null;
  const words = sentence.split(/\s+/);
  const lit = Math.ceil(progress * words.length * 1.05);
  return (
    <div className="pointer-events-none flex justify-center" data-testid="caption-bar">
      <p className="rounded-2xl px-8 py-3 text-center" style={{ maxWidth: 1400, fontSize: 30, lineHeight: 1.3, background: 'rgba(0,0,0,0.5)' }}>
        {words.map((w, i) => (
          <span key={i} style={{ color: i < lit ? COLOR.ink : 'rgba(244,239,233,0.45)', fontWeight: i < lit ? 600 : 500, transition: 'color 0.2s' }}>
            {w}{' '}
          </span>
        ))}
      </p>
    </div>
  );
};
