/**
 * The presentation player shared by About NEBULA and Explore Industries: one chapter at a time on the 1920 x 1080
 * stage, advanced when its narration has been spoken and its minimum time has passed (never faster), with Previous /
 * Pause / Next, a chapter rail, live captions and keyboard arrows.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Home, Pause, Play } from 'lucide-react';
import { voiceService } from '../../services/voiceService';
import { globalAudioManager } from '../../services/globalAudioManager';

import { Stage, StageCaption } from './primitives';
import { COLOR, FONT, GRID, chapterVariants } from './system';

export interface DeckChapter {
  id: string;
  label: string;
  /** spoken (and captioned) while the chapter is on screen */
  narration: string;
  /** the chapter stays at least this long, however short its narration */
  minMs: number;
  render: () => React.ReactNode;
}

export const DeckPlayer: React.FC<{
  chapters: DeckChapter[];
  labels: string[];
  onHome: () => void;
  homeTitle?: string;
  testid?: string;
  /** the last chapter waits for the visitor instead of ending the presentation */
  onEnd?: () => void;
}> = ({ chapters, labels, onHome, homeTitle = 'Home', testid = 'deck', onEnd }) => {
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const gate = useRef({ narrationDone: false, minDone: false, token: 0 });
  const n = chapters.length;
  const next = useCallback(() => setIdx((i) => Math.min(n - 1, i + 1)), [n]);
  const prev = useCallback(() => setIdx((i) => Math.max(0, i - 1)), []);
  const ch = chapters[Math.min(idx, n - 1)];

  useEffect(() => {
    if (paused || !ch) return;
    const token = ++gate.current.token;
    gate.current.narrationDone = false;
    gate.current.minDone = false;
    const tryAdvance = () => {
      if (gate.current.token !== token) return;
      if (gate.current.narrationDone && gate.current.minDone) {
        if (idx < n - 1) next();
        else onEnd?.();
      }
    };
    voiceService.stop();
    if (ch.narration) {
      voiceService.speak(ch.narration, {
        // only this chapter's voice may end this chapter (a late callback from the previous one must not end the next)
        onComplete: () => window.setTimeout(() => {
          if (gate.current.token !== token) return;
          gate.current.narrationDone = true;
          tryAdvance();
        }, 700),
        onError: () => {
          if (gate.current.token !== token) return;
          gate.current.narrationDone = true;
          tryAdvance();
        },
      });
    } else gate.current.narrationDone = true;
    // safety net when audio is muted or unavailable: never cuts a narration that is still being prepared or spoken
    const words = ch.narration.split(/\s+/).length;
    const estimate = Math.max(ch.minMs, words * 430 + 2500);
    const started = performance.now();
    let maxT = 0;
    const safety = () => {
      if (gate.current.token !== token) return;
      const v = globalAudioManager.getState();
      if ((v === 'PLAYING' || v === 'PREPARING' || v === 'READY') && performance.now() - started < estimate * 2.5) {
        maxT = window.setTimeout(safety, 400);
        return;
      }
      gate.current.narrationDone = true;
      tryAdvance();
    };
    maxT = window.setTimeout(safety, estimate);
    const minT = window.setTimeout(() => {
      gate.current.minDone = true;
      tryAdvance();
    }, ch.minMs);
    return () => {
      window.clearTimeout(maxT);
      window.clearTimeout(minT);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, paused, ch?.id]);

  useEffect(() => () => voiceService.stop(), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
      if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => {
          if (!p) voiceService.stop();
          return !p;
        });
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [next, prev]);

  if (!ch) return null;
  const btn = 'flex items-center justify-center rounded-full cursor-pointer transition-colors';
  return (
    <Stage testid={testid} dataChapter={ch.id}>
      <AnimatePresence mode="wait">
        <motion.div key={ch.id} className="absolute inset-0" variants={chapterVariants} initial="initial" animate="animate" exit="exit">
          {ch.render()}
        </motion.div>
      </AnimatePresence>

      {/* lock-up: a typographic mark, no image */}
      <div className="absolute flex items-center gap-4" style={{ left: GRID.margin, top: 56 }}>
        <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden>
          <circle cx="17" cy="17" r="15" fill="none" stroke={COLOR.blush} strokeWidth="2" />
          <circle cx="17" cy="17" r="7" fill="none" stroke={COLOR.sage} strokeWidth="2" />
        </svg>
        <span className="uppercase truncate" style={{ maxWidth: 1060, fontFamily: FONT.mono, fontSize: 16, letterSpacing: '0.22em', color: COLOR.dim }}>
          {labels.join('  ·  ')}
        </span>
      </div>
      <div className="absolute uppercase whitespace-nowrap" style={{ right: GRID.margin, top: 60, fontFamily: FONT.mono, fontSize: 16, letterSpacing: '0.3em', color: COLOR.dim }}>
        {String(idx + 1).padStart(2, '0')} / {String(n).padStart(2, '0')} · {ch.label}
      </div>

      {/* live captions of the narration */}
      <div className="absolute left-0 right-0" style={{ bottom: 118 }}>
        <StageCaption />
      </div>

      {/* controls and chapter rail */}
      <div className="absolute flex items-center gap-4" style={{ left: GRID.margin, right: GRID.margin, bottom: 44 }} data-testid={`${testid}-controls`}>
        <button onClick={onHome} className={btn} style={{ width: 54, height: 54, background: 'rgba(255,255,255,0.06)' }} title={homeTitle}>
          <Home className="w-6 h-6" />
        </button>
        <button onClick={prev} className={btn} style={{ width: 54, height: 54, background: 'rgba(255,255,255,0.06)' }} title="Previous" data-testid={`${testid}-prev`}>
          <ChevronLeft className="w-6 h-6" />
        </button>
        <button
          onClick={() => setPaused((p) => {
            if (!p) voiceService.stop();
            return !p;
          })}
          className={btn}
          style={{ width: 54, height: 54, background: 'rgba(255,255,255,0.12)' }}
          title={paused ? 'Play' : 'Pause'}
          data-testid={`${testid}-pause`}
        >
          {paused ? <Play className="w-6 h-6" /> : <Pause className="w-6 h-6" />}
        </button>
        <button onClick={next} className={btn} style={{ width: 54, height: 54, background: 'rgba(255,255,255,0.06)' }} title="Next" data-testid={`${testid}-next`}>
          <ChevronRight className="w-6 h-6" />
        </button>
        <div className="flex-1 flex gap-2 ml-4">
          {chapters.map((c, k) => (
            <button key={c.id} onClick={() => setIdx(k)} className="flex-1 cursor-pointer group" title={c.label} style={{ paddingTop: 10, paddingBottom: 10 }}>
              <span className="block h-[5px] rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.14)' }}>
                <span className="block h-full transition-all duration-700" style={{ width: k <= idx ? '100%' : '0%', background: COLOR.blush }} />
              </span>
              <span className="block mt-2 text-left truncate" style={{ fontSize: 14, fontFamily: FONT.mono, letterSpacing: '0.12em', color: k === idx ? COLOR.ink : COLOR.faint }}>
                {c.label.toUpperCase()}
              </span>
            </button>
          ))}
        </div>
      </div>
    </Stage>
  );
};
