/**
 * A phase deck on a display PC: the visitor's sector deck for this phase (frontend/public/phase-decks, one narrated
 * 15-20 s deck per sector and phase, built by backend/scripts/build_phase_decks.py), in place of the film's scene.
 *
 * The deck page keeps no clock of its own here: this page tells it, several times a second, where the visitor's own
 * clock is and whether it runs. So it holds on its first slide while the robot brings the monitor down, starts when
 * the monitor is down, follows Pause / Explain / resume, and a reload continues where the visitor is. The backend
 * plays each of these phases for exactly the deck's length (app/services/phase_decks.py).
 */
import React, { useEffect, useRef } from 'react';
import decks from './phaseDecks.json';
import { adoptFrame } from './audioRouting';

const DECKS = decks as Record<string, Record<string, number>>;

/** the deck page for this sector and phase, or null when there is none (the film's scene plays instead) */
export function phaseDeckUrl(sectorId: string | null | undefined, stage: number | null | undefined): string | null {
  if (!sectorId || typeof stage !== 'number') return null;
  const s = DECKS[sectorId];
  return s && s[String(stage)] ? `/phase-decks/${sectorId}/phase-${stage}.html` : null;
}

export interface DeckClock {
  /** seconds into this phase */
  t: number;
  playing: boolean;
}

interface Props {
  src: string;
  company?: string;
  /** where the visitor's clock is now (read several times a second, never re-renders) */
  clock: () => DeckClock;
  muted?: boolean;
  /** robot phases: every slide stays this many seconds (0 / undefined: the deck's own pace) */
  slideSeconds?: number;
}

export const PhaseDeck: React.FC<Props> = ({ src, company, clock, muted, slideSeconds }) => {
  const frame = useRef<HTMLIFrameElement>(null);
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const companyRef = useRef(company);
  companyRef.current = company;
  const slideRef = useRef(slideSeconds);
  slideRef.current = slideSeconds;

  useEffect(() => {
    const send = () => {
      const w = frame.current?.contentWindow;
      if (!w) return;
      const c = clockRef.current();
      w.postMessage(
        { type: 'nebula-deck', t: Math.max(0, c.t), playing: c.playing, company: companyRef.current ?? '', slide: slideRef.current || 0 },
        window.location.origin,
      );
    };
    const id = window.setInterval(send, 200);
    // the deck asks for its first position as soon as it has loaded
    const onMsg = (e: MessageEvent) => {
      if (e.source === frame.current?.contentWindow && e.data?.type === 'nebula-deck-ready') {
        // a routed display: the deck's narration plays on this window's speaker (before it starts)
        adoptFrame(frame.current?.contentWindow);
        send();
      }
    };
    window.addEventListener('message', onMsg);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('message', onMsg);
    };
  }, [src]);

  const url = `${src}?embed=1${muted ? '&muted=1' : ''}`;
  return (
    <iframe
      ref={frame}
      key={url}
      src={url}
      title="Phase deck"
      allow="autoplay; speaker-selection"
      onLoad={() => adoptFrame(frame.current?.contentWindow)}
      className="absolute inset-0 w-full h-full border-0 bg-white"
      data-testid="display-deck"
    />
  );
};
