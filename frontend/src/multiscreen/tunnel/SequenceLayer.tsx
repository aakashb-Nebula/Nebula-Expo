/**
 * A robot's monitor in the five-robot sequence (the robot brain's settings.json "showMode": "sequence").
 *
 * The robot brain decides; this page only shows what the robot is confirmed to be doing:
 *   VIDEO  Operation 1: the robot's own phase video (Robo k = Phase k). `hold`: the robot is going down, the video
 *          waits on its first frame. `play`: the robot is in the cabin; the video runs on the brain's clock, so the
 *          two monitors of a pair stay together (re-aligned when further apart than the brain's tolerance). Every new
 *          presentation starts from the beginning. When it ends, this page tells the brain ("seq-video-done").
 *   LOGO   Operation 2 / 3: the Nebula logo during the Nebula Dance, the EFFICA logo during the EFFICA Dance.
 *   IDLE   standby, a transition (dance stopping, robot moving), a fault or the emergency stop: a neutral screen, never
 *          a company logo and never a video.
 *
 * The phase video is a file (.mp4 / .webm) or a phase deck page (.html, frontend/public/phase-decks).
 */
import React, { useEffect, useRef, useState } from 'react';
import { COLOR, FONT } from '../../components/presentation/system';
import { NebulaLogo } from '../../components/NebulaLogo';
import { PhaseDeck, type DeckClock } from '../PhaseDeck';
import decks from '../phaseDecks.json';
import type { TunnelLink, TunnelScreenState } from './tunnelLink';

const DECKS = decks as Record<string, Record<string, number>>;
const SURFACE = `radial-gradient(ellipse at 50% 38%, ${COLOR.teal}55 0%, ${COLOR.bg} 68%), ${COLOR.bg}`;
const FADE_MS = 400;

/** seconds into the current presentation, on the brain's clock (0 while it holds on the first frame) */
function clockOf(link: TunnelLink): DeckClock {
  const f = link.frame.current;
  if (!f || f.screen.mode !== 'VIDEO' || f.screen.video !== 'play') return { t: 0, playing: false };
  return { t: (f.screen.vt ?? 0) + (performance.now() - f.at) / 1000, playing: true };
}

/** the length of a phase deck page, from its path (/phase-decks/<sector>/phase-<k>.html) */
function deckLength(src: string): number | null {
  const m = src.match(/\/phase-decks\/([\w-]+)\/phase-(\d+)\.html/);
  return m ? DECKS[m[1]]?.[m[2]] ?? null : null;
}

export const SequenceLayer: React.FC<{ link: TunnelLink; label: string }> = ({ link, label }) => {
  const s = link.info;
  const reported = useRef<number | null>(null);
  const done = (play: number | undefined) => {
    if (typeof play !== 'number' || reported.current === play) return;
    reported.current = play;
    link.send({ type: 'seq-video-done', screen: link.screen, play });
  };
  return (
    <div className="absolute inset-0 z-30 overflow-hidden" style={{ background: SURFACE }} data-testid="sequence-layer"
      data-mode={s?.mode ?? ''} data-company={s?.company ?? ''} data-phase={s?.phase ?? ''} data-state={s?.state ?? ''}>
      <Fade on={s?.mode === 'LOGO'}>{s?.mode === 'LOGO' && <CompanyLogo s={s} />}</Fade>
      {/* one mount per presentation: the hold (first frame, next presentation number) and its play share it */}
      {s?.mode === 'VIDEO' && (
        <PhaseVideo key={`${s.src}|${s.video === 'hold' ? (s.play ?? 0) + 1 : s.play}`} s={s} link={link} onDone={() => done(s.play)} />
      )}
      <Fade on={!s || s.mode === 'IDLE'}><Neutral s={s} label={label} /></Fade>
    </div>
  );
};

const Fade: React.FC<{ on: boolean; children: React.ReactNode }> = ({ on, children }) => (
  <div className="absolute inset-0" style={{ opacity: on ? 1 : 0, transition: `opacity ${FADE_MS}ms ease`, pointerEvents: 'none' }}>
    {children}
  </div>
);

/** the official logo of the company whose dance the robot performs */
const CompanyLogo: React.FC<{ s: TunnelScreenState }> = ({ s }) => (
  <div className="absolute inset-0 flex items-center justify-center select-none" data-testid="sequence-logo" data-company={s.company}>
    {s.logo ? (
      <img src={s.logo} alt={s.company === 'effica' ? 'EFFICA' : 'Nebula'} className="max-w-[70%] max-h-[60%] object-contain" />
    ) : s.company === 'effica' ? (
      // the official logo (public/effica-logo.svg, transparent): on a light plate, so its black and navy read on the dark screen
      <div className="rounded-[3vw] bg-white px-[5vw] py-[4vh] shadow-[0_30px_90px_-30px_rgba(0,0,0,0.6)]">
        <img src="/effica-logo.svg" alt="effica automation" className="block w-[52vw] max-h-[52vh] object-contain" draggable={false} />
      </div>
    ) : (
      <NebulaLogo markSize={180} wordmarkHeight={110} />
    )}
  </div>
);

/** standby, transition, fault, emergency stop: neutral, no company logo, no video */
const Neutral: React.FC<{ s: TunnelScreenState | null; label: string }> = ({ s, label }) => {
  const unavailable = s?.state === 'fault' || s?.state === 'estop' || s?.state === 'offline';
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-end pb-10 select-none" data-testid="sequence-neutral">
      <p className="text-xs font-mono tracking-[0.3em] uppercase" style={{ color: unavailable ? COLOR.faint : `${COLOR.sage}88` }}>
        {unavailable ? 'One moment please' : label}
      </p>
    </div>
  );
};

/** Operation 1: the phase video, from the beginning, on the brain's clock */
const PhaseVideo: React.FC<{ s: TunnelScreenState; link: TunnelLink; onDone: () => void }> = ({ s, link, onDone }) => {
  const src = s.src || '';
  const isDeck = /\.html(\?|#|$)/i.test(src);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const linkRef = useRef(link);
  linkRef.current = link;

  // a deck page or a title card (no file) is over after its length; a video file says so itself (onEnded)
  const length = isDeck ? deckLength(src) : !src ? s.len ?? null : null;
  useEffect(() => {
    if (length == null) return;
    const id = window.setInterval(() => {
      const c = clockOf(linkRef.current);
      if (c.playing && c.t >= length + 0.3) doneRef.current();
    }, 250);
    return () => window.clearInterval(id);
  }, [length]);

  if (isDeck) {
    return (
      <div className="absolute inset-0" data-testid="sequence-video" data-kind="deck">
        <PhaseDeck src={src} clock={() => clockOf(linkRef.current)} />
      </div>
    );
  }
  if (!src) return <TitleCard s={s} link={link} />;
  return <VideoFile src={src} link={link} onEnded={() => doneRef.current()} />;
};

const VideoFile: React.FC<{ src: string; link: TunnelLink; onEnded: () => void }> = ({ src, link, onEnded }) => {
  const ref = useRef<HTMLVideoElement>(null);
  const linkRef = useRef(link);
  linkRef.current = link;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.currentTime = 0; // every new presentation from the beginning
    const id = window.setInterval(() => {
      const c = clockOf(linkRef.current);
      const tol = linkRef.current.frame.current?.tol ?? 0.5;
      if (!c.playing) {
        if (!v.paused) v.pause();
        if (v.currentTime > 0.05) v.currentTime = 0;
        return;
      }
      if (v.ended) return;
      // the pair stays together: follow the brain's clock
      if (Number.isFinite(v.duration) && c.t < v.duration && Math.abs(v.currentTime - c.t) > tol) v.currentTime = c.t;
      if (v.paused) v.play().catch(() => {});
    }, 200);
    return () => window.clearInterval(id);
  }, [src]);
  return (
    <div className="absolute inset-0 bg-black" data-testid="sequence-video" data-kind="file">
      <video ref={ref} src={src} className="absolute inset-0 w-full h-full object-contain" playsInline preload="auto"
        onEnded={onEnded} onError={() => setFailed(true)} />
      {failed && (
        <p className="absolute bottom-4 left-0 right-0 text-center text-xs font-mono text-nebula-coolgrey">The phase video could not be loaded</p>
      )}
    </div>
  );
};

/** no video file configured and no deck: the phase's title for its set length */
const TitleCard: React.FC<{ s: TunnelScreenState; link: TunnelLink }> = ({ s, link }) => {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, []);
  const c = clockOf(link);
  const len = s.len || 20;
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 text-white select-none" data-testid="sequence-video" data-kind="title">
      <NebulaLogo markSize={64} wordmarkHeight={40} />
      <h1 className="text-5xl font-bold tracking-tight">Phase {s.phase}</h1>
      <div className="w-1/3 h-1 rounded-full" style={{ background: `${COLOR.faint}55` }}>
        <div className="h-1 rounded-full" style={{ width: `${Math.min(100, (c.t / len) * 100)}%`, background: COLOR.sage }} />
      </div>
    </div>
  );
};
