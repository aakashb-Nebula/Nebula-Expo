/**
 * NEBULA presentation design system: the one visual language of the homepage presentations (About NEBULA and Explore
 * Industries). Typography, geometry and motion only: no photographs, no illustrations, no 3D, no particles.
 *
 * Every chapter is composed on a fixed 1920 x 1080 stage (scaled to the screen), so margins, baselines and sizes are
 * the same on every display. Colours are the NEBULA palette (see cinema-ui/CineKit CINE).
 */
import type { Transition, Variants } from 'framer-motion';

export const STAGE = { w: 1920, h: 1080 };

/** layout grid on the 1920 x 1080 stage */
export const GRID = {
  margin: 140, // left / right
  top: 150, // kicker baseline area
  titleY: 196,
  contentY: 400, // where chapter content starts
  contentBottom: 880, // content never goes below this (captions and controls live underneath)
  gutter: 32,
};

export const COLOR = {
  bg: '#0d0b0d',
  surface: 'rgba(255,255,255,0.035)',
  surfaceHi: 'rgba(255,255,255,0.06)',
  line: 'rgba(255,255,255,0.10)',
  lineHi: 'rgba(255,255,255,0.22)',
  ink: '#f3efed',
  body: '#d6cfcc',
  dim: '#9ca4a6',
  faint: '#686779',
  teal: '#335a64',
  sage: '#bdd1cf',
  blush: '#c7a699',
  rust: '#a63826',
  wine: '#7a232e',
  plum: '#592d58',
  // one accent per chapter role, used the same way everywhere
  problem: '#e2a49a',
  solution: '#bdd1cf',
  neutral: '#c7a699',
};

export const FONT = {
  display: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, sans-serif",
  mono: "'DM Mono', ui-monospace, monospace",
};

/** type scale on the stage (px at 1920 x 1080): read from across a room */
export const TYPE = {
  hero: 112,
  title: 76,
  h2: 44,
  h3: 32,
  lead: 34,
  body: 26,
  small: 21,
  kicker: 18,
};

/** one easing and one rhythm for every movement */
export const EASE = [0.22, 0.8, 0.24, 1] as const;
export const DUR = { enter: 0.8, exit: 0.45, draw: 0.9, step: 0.14 };

export const tx = (delay = 0, duration: number = DUR.enter): Transition => ({ delay, duration, ease: EASE });

/** chapter-to-chapter: content settles in, leaves quickly and slightly upward (continuous, never a hard cut) */
export const chapterVariants: Variants = {
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0, transition: tx(0, 0.7) },
  exit: { opacity: 0, y: -12, transition: { duration: DUR.exit, ease: EASE } },
};

/** reduced motion: the same sequence as fades only */
export const fadeOnly = (delay = 0) => ({ initial: { opacity: 0 }, animate: { opacity: 1 }, transition: tx(delay, 0.4) });

export const rise = (delay = 0, y = 20) => ({ initial: { opacity: 0, y }, animate: { opacity: 1, y: 0 }, transition: tx(delay) });
