/**
 * NEBULA cinematic UI kit — the DOM counterpart of the canvas film language.
 *
 * Adopted from the reference showreels (studied frame by frame):
 *  - warm charcoal stage with ONE soft brand-colour pool of light, fine grain, vignette (no neon);
 *  - two-tone kinetic headlines: neutral words, accent words, ending on an accent full stop;
 *  - small spaced mono kickers under / over headlines;
 *  - a vertical chapter rail at the left edge and a tiny brand lockup top-left;
 *  - a caption bar that follows the narration actually playing, word by word;
 *  - diagonal brand-colour slab wipes between sections.
 */
import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { globalAudioManager } from '../../services/globalAudioManager';

/**
 * NEBULA design tokens (official palette, `Nebula_Color Code`): teal #335a64 · warm grey #c9c1be · sage #bdd1cf ·
 * cool grey #9ca4a6 · slate #686779 · blush #c7a699 · wine #592d58 · plum #3f1932 · crimson #7a232e · rust #a63826.
 * The same values live in tailwind.config.js (nebula.*) and as CSS variables in index.css (--nb-*).
 * Only the dark stage (bg/bg2, a near-black tinted towards plum) and the light text ink are derived, for contrast.
 */
export const CINE = {
  bg: '#0e0b0d', // derived: near-black towards plum #3f1932
  bg2: '#171215', // derived surface
  ink: '#f3efed', // derived light text on dark
  dim: '#9ca4a6', // cool grey: secondary text, kickers
  copper: '#c7a699', // blush: accent words, highlights (kept as `copper` for existing callers)
  copperDeep: '#a63826', // rust: primary action
  teal: '#335a64', // primary brand teal
  sage: '#bdd1cf',
  warm: '#c9c1be',
  slate: '#686779',
  plum: '#592d58', // wine: deep accent light
  crimson: '#7a232e',
  display: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, sans-serif",
  mono: "'DM Mono', ui-monospace, monospace",
};

const EASE = [0.2, 0.8, 0.2, 1] as const;

/** Warm stage with a single pool of light. `glow` is a CSS colour; `at` is "x% y%". */
export const CineStage: React.FC<{ glow?: string; at?: string; className?: string; children?: React.ReactNode; grain?: boolean; bg?: string }> = ({
  glow = 'rgba(166,56,38,0.22)',
  at = '50% 42%',
  className = '',
  children,
  grain = true,
  bg = CINE.bg,
}) => (
  <div className={`relative overflow-hidden ${className}`} style={{ background: bg }}>
    <div className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(60% 55% at ${at}, ${glow}, transparent 70%)` }} />
    <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)' }} />
    {grain && <div className="pointer-events-none absolute inset-0 opacity-[0.06] mix-blend-overlay cine-grain" />}
    {children}
  </div>
);

export interface TitlePart {
  text: string;
  accent?: boolean;
}

/** Two-tone headline revealed word by word (rise + de-blur), finishing on an accent full stop. */
export const KineticTitle: React.FC<{
  parts: TitlePart[];
  className?: string;
  delay?: number;
  stagger?: number;
  accent?: string;
  as?: 'h1' | 'h2' | 'h3';
  period?: boolean;
  /** colour of the words that are not accented (default: the stage ink) */
  ink?: string;
}> = ({ parts, className = '', delay = 0.1, stagger = 0.07, accent = CINE.copper, as = 'h2', period = true, ink = '#f3efed' }) => {
  const words: { w: string; accent?: boolean }[] = [];
  parts.forEach((p) => p.text.split(/\s+/).filter(Boolean).forEach((w) => words.push({ w, accent: p.accent })));
  const Tag = as as any;
  // drop a trailing "." from the copy: the accent full stop replaces it
  const last = words[words.length - 1];
  if (period && last && /\.$/.test(last.w)) last.w = last.w.slice(0, -1);
  return (
    <Tag className={`font-bold tracking-[-0.02em] leading-[1.04] ${className}`} style={{ fontFamily: CINE.display }}>
      {words.map((x, i) => (
        <motion.span
          key={i}
          className="inline-block mr-[0.24em]"
          style={{ color: x.accent ? accent : ink }}
          initial={{ opacity: 0, y: '0.35em', filter: 'blur(8px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ delay: delay + i * stagger, duration: 0.7, ease: EASE }}
        >
          {x.w}
          {period && i === words.length - 1 && <span style={{ color: accent }}>.</span>}
        </motion.span>
      ))}
    </Tag>
  );
};

/** Spaced mono kicker, e.g. "FROM THE FIRST ENQUIRY TO THE PAYMENT". */
export const Kicker: React.FC<{ children: React.ReactNode; color?: string; delay?: number; className?: string }> = ({
  children,
  color = CINE.dim,
  delay = 0,
  className = '',
}) => (
  <motion.p
    initial={{ opacity: 0, letterSpacing: '0.2em' }}
    animate={{ opacity: 1, letterSpacing: '0.34em' }}
    transition={{ delay, duration: 1.1, ease: EASE }}
    className={`uppercase text-[11px] sm:text-xs ${className}`}
    style={{ color, fontFamily: CINE.mono }}
  >
    {children}
  </motion.p>
);

/** Tiny lockup at the top-left: emblem · label · label. */
export const Lockup: React.FC<{ labels: string[]; className?: string }> = ({ labels, className = '' }) => (
  <div className={`flex items-center gap-3 ${className}`}>
    <span className="w-7 h-7 rounded-md bg-white flex items-center justify-center">
      <img src="/nebula/emblem-badge.png" alt="" className="w-6 h-6" />
    </span>
    {labels.map((l, i) => (
      <React.Fragment key={l}>
        {i > 0 && <span className="text-[10px] text-[#686779]">·</span>}
        <span className="text-[11px] tracking-[0.3em] uppercase text-[#9ca4a6]" style={{ fontFamily: CINE.mono }}>
          {l}
        </span>
      </React.Fragment>
    ))}
  </div>
);

/** Vertical chapter rail at the left edge: "02 — WHO WE ARE". */
export const ChapterRail: React.FC<{ index: number; label: string }> = ({ index, label }) => (
  <div className="pointer-events-none absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 hidden md:flex flex-col items-center gap-3">
    <span className="w-px h-16 bg-gradient-to-b from-transparent to-[#c7a699]/60" />
    <span
      className="text-[10px] tracking-[0.4em] uppercase text-[#9ca4a6]"
      style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', fontFamily: CINE.mono }}
    >
      {String(index).padStart(2, '0')} — {label}
    </span>
    <span className="w-px h-16 bg-gradient-to-t from-transparent to-[#c7a699]/60" />
  </div>
);

/**
 * Caption bar that follows the narration that is really playing (sentence events from the audio manager);
 * words light up as the sentence's audio progresses.
 */
export const CaptionBar: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [sentence, setSentence] = useState('');
  const [progress, setProgress] = useState(0);
  const raf = useRef(0);
  useEffect(() => {
    const unsub = globalAudioManager.subscribe({
      onSentenceStart: (s: string) => setSentence(s),
      onStateChange: (st: string) => {
        if (st === 'IDLE' || st === 'STOPPING' || st === 'COMPLETED') setSentence('');
      },
    } as any);
    const tick = () => {
      const el = globalAudioManager.getActiveAudioElement();
      if (el && el.duration && isFinite(el.duration)) setProgress(Math.min(1, el.currentTime / el.duration));
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      unsub();
      cancelAnimationFrame(raf.current);
    };
  }, []);
  if (!sentence) return null;
  const words = sentence.split(/\s+/);
  const lit = Math.ceil(progress * words.length * 1.05);
  return (
    <div className={`pointer-events-none flex justify-center ${className}`} data-testid="caption-bar">
      <p
        className="max-w-4xl rounded-xl bg-black/45 backdrop-blur-sm px-5 py-2.5 text-center text-base sm:text-xl leading-snug"
        style={{ fontFamily: CINE.display }}
      >
        {words.map((w, i) => (
          <span key={i} className="transition-colors duration-200" style={{ color: i < lit ? '#f3efed' : 'rgba(244,239,233,0.45)', fontWeight: i < lit ? 600 : 500 }}>
            {w}{' '}
          </span>
        ))}
      </p>
    </div>
  );
};

/** Diagonal brand slabs that sweep across the screen once (section transition). */
export const SlabWipe: React.FC<{ variant?: 'slab' | 'iris' }> = ({ variant = 'slab' }) => {
  if (variant === 'iris') {
    return (
      <motion.div
        className="pointer-events-none fixed inset-0 z-[60]"
        initial={{ clipPath: 'circle(150% at 50% 50%)', opacity: 1 }}
        animate={{ clipPath: 'circle(0% at 50% 50%)', opacity: 1 }}
        transition={{ duration: 0.7, ease: [0.7, 0, 0.3, 1] }}
        style={{ background: CINE.bg }}
      />
    );
  }
  const slabs = [CINE.copperDeep, '#335a64', '#592d58'];
  return (
    <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      {slabs.map((c, i) => (
        <motion.div
          key={i}
          className="absolute top-[-20%] h-[140%] w-[38%]"
          style={{ background: c, left: `${i * 26}%`, transform: 'skewX(-18deg)' }}
          initial={{ x: '-260%' }}
          animate={{ x: '360%' }}
          transition={{ duration: 0.85, delay: i * 0.06, ease: [0.65, 0, 0.35, 1] }}
        />
      ))}
    </div>
  );
};
