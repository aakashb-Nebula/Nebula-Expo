/**
 * Display PC page: /display/phase-1 ... /display/phase-6. Each PC is an independent station with a fixed phase
 * (PC1 = Phase 1 ... PC6 = Phase 6). It shows only the visitor the backend has allocated to this station (its owner,
 * with the station's own generation), never a visitor it chooses itself, and plays that visitor's phase (the existing
 * film engine and plan) on the visitor's own clock. Different PCs show different visitors at the same time.
 *
 * - While the station is free, the first visitor waiting for it is already loaded, hidden and paused on this phase's
 *   first frame, so the allocation is instant.
 * - When the visitor's phase ends it moves to the next PC as soon as that one is free; until then this PC says so.
 * - After Phase 6 the contact form ("Let's Stay Connected") opens on PC6. It is sent with the station generation it
 *   was opened under; the backend saves it first, then completes the visitor and frees PC6 for the next one. A form
 *   that could not be saved keeps everything typed and offers a retry; nothing is completed.
 * - A reload or reconnect continues from where the visitor is; the admin can reload a PC from /controller.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PauseCircle } from 'lucide-react';
import { CustomerPresentationContent } from '../types/visitor';
import { visitorApi } from '../services/api';
import { backendApiUrl } from '../services/backendUrl';
import { ECIShowreelEngine } from '../components/film/ECIShowreelEngine';
import { ContactForm, contactError, type ContactData } from '../components/screens/ContactForm';
import { TakeoffTransition } from '../components/cinema-ui/TakeoffTransition';
import { NebulaLogo } from '../components/NebulaLogo';
import { COLOR } from '../components/presentation/system';

// one palette for every display PC's own screens (idle, contact form, thanks): the shared presentation tokens
const SURFACE = { background: `radial-gradient(ellipse at 50% 38%, ${COLOR.teal}55 0%, ${COLOR.bg} 68%)` };
import { sceneOfStage, useShowClient } from './showClient';
import type { FilmLink } from './link';
import { useTunnel } from './tunnel/tunnelLink';
import { TunnelLayer } from './tunnel/GameLayer';

const DISPLAYS: Record<string, { pc: number; stage: number; phase: string; title: string }> = {
  'phase-1': { pc: 1, stage: 1, phase: 'Phase 1', title: 'Digital Foundation' },
  'phase-2': { pc: 2, stage: 2, phase: 'Phase 2', title: 'Enterprise Knowledge Layer' },
  'phase-3': { pc: 3, stage: 3, phase: 'Phase 3', title: 'Internal AI Assistants' },
  'phase-4': { pc: 4, stage: 4, phase: 'Phase 4', title: 'Agentic Workflows' },
  'phase-5': { pc: 5, stage: 5, phase: 'Phase 5', title: 'Multi-Agent Centre' },
  'phase-6': { pc: 6, stage: 6, phase: 'Phase 6', title: 'Simulation & Optimisation' }, // idle label: every sector (the visitor's own film titles its stage)
};
const LAST_PC = 6;

export const DisplayScreen: React.FC<{ screen: string }> = ({ screen }) => {
  const me = DISPLAYS[screen];
  const client = useShowClient('display', { screen: me ? screen : undefined });
  // tunnel screens (PC1-PC6 = robots M1-M6): the ball game on top while the monitor is up; nothing changes on PC6 or
  // when no tunnel show controller is reachable
  const tunnel = useTunnel(me && me.stage >= 1 && me.stage <= 6 ? `M${me.stage}` : null);
  const snap = client.snap;
  const st = me ? snap?.stations.find((x) => x.stage === me.stage) : undefined;
  const ownerId = st?.owner ?? null;
  const owner = client.session(ownerId);
  const generation = st?.generation ?? 0;
  const onStage = !!owner && (owner.state === 'PRESENTING' || owner.state === 'PAUSED') && owner.station === me?.stage;
  // the film loaded here: this station's visitor, or (station free) the first visitor waiting for it
  const targetId = onStage ? ownerId : !ownerId ? st?.next ?? null : null;
  const target = client.session(targetId);
  const targetRef = useRef<{ id: string | null; live: boolean }>({ id: null, live: false });
  targetRef.current = { id: targetId, live: onStage };
  const pos = onStage ? client.position(ownerId) : null;
  // the film scene this PC plays (PC1 plays the second half of the first scene: Phase 1)
  const scene = me ? sceneOfStage(me.stage) : -1;

  // the admin's "reload this display"
  useEffect(() => client.onCommand((c) => c.command === 'reload' && c.screen === screen && window.location.reload()), [client, screen]);

  // the visitor's presentation, fetched once per visitor (one visitor's content is never shown for another)
  const [content, setContent] = useState<{ id: string; c: CustomerPresentationContent } | null>(null);
  useEffect(() => {
    if (!targetId) {
      setContent(null);
      return;
    }
    let gone = false;
    let wait = 0;
    const load = async (attempt: number) => {
      try {
        const c = await visitorApi.getPresentationContent(targetId);
        if (!gone) setContent({ id: targetId, c });
      } catch {
        if (!gone) wait = window.setTimeout(() => load(attempt + 1), Math.min(4000, 500 * 2 ** attempt));
      }
    };
    setContent((cur) => (cur && cur.id === targetId ? cur : null));
    void load(0);
    return () => {
      gone = true;
      window.clearTimeout(wait);
    };
  }, [targetId]);

  // keep the display awake
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const get = () => nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {});
    get();
    const vis = () => document.visibilityState === 'visible' && get();
    document.addEventListener('visibilitychange', vis);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      lock?.release().catch(() => {});
    };
  }, []);

  const clientRef = useRef(client);
  clientRef.current = client;
  const link: FilmLink | null = useMemo(
    () =>
      me
        ? {
            // a preloaded visitor has no position here yet: the film waits, paused, on this phase's first frame
            position: () => (targetRef.current.live ? clientRef.current.position(targetRef.current.id) : null),
            isLocal: (i: number) => i === sceneOfStage(me.stage),
            display: true,
          }
        : null,
    [me],
  );

  // PC6: the visitor's contact form. Saved by the backend first; only then is the visitor completed and PC6 freed.
  const feedbackFor = me?.stage === LAST_PC && owner?.state === 'FEEDBACK' ? owner : null;
  const genRef = useRef(generation);
  genRef.current = generation;
  const [thanks, setThanks] = useState<{ name: string; until: number } | null>(null);
  useEffect(() => {
    if (!thanks) return;
    const t = window.setTimeout(() => setThanks(null), Math.max(0, thanks.until - Date.now()));
    return () => window.clearTimeout(t);
  }, [thanks]);
  const sendContact = async (sessionId: string, d: ContactData) => {
    const r = await fetch(backendApiUrl('/api/v1/show/contact'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...d, session_id: sessionId, generation: genRef.current }),
    });
    if (!r.ok) throw await contactError(r);
    const res = await r.json();
    setThanks({ name: d.full_name.split(' ')[0], until: Date.now() + 6000 });
    return res;
  };

  // the takeoff has played for this visitor (kept across a reload of this PC, so it never plays twice)
  const [flownIds, setFlownIds] = useState<string[]>([]);
  const flown = (sid: string) => {
    if (flownIds.includes(sid)) return true;
    try {
      return window.sessionStorage.getItem(`nebula-takeoff-${sid}`) === '1';
    } catch {
      return false; // storage blocked: the in-memory list still prevents a replay on this page
    }
  };
  const markFlown = (sid: string) => {
    try {
      window.sessionStorage.setItem(`nebula-takeoff-${sid}`, '1');
    } catch (e) {
      console.warn('[Display] could not remember the takeoff for', sid, e);
    }
    setFlownIds((ids) => (ids.includes(sid) ? ids : [...ids, sid]));
  };

  if (!me) {
    return (
      <Idle title="Unknown display" note={`“${screen}” is not a display. Use /display/phase-1 … /display/phase-6.`} connected={client.socketOpen} />
    );
  }

  if (feedbackFor && !flown(feedbackFor.session_id)) {
    // Final round: Phase 6 is over - "Ready for takeoff?" and the airplane, once per visitor, then the contact form
    return (
      <div className="fixed inset-0 bg-[#0e0b0d]" data-testid="display-root" data-screen={screen} data-state="takeoff"
        data-session={feedbackFor.session_id} data-generation={generation}>
        <TakeoffTransition key={feedbackFor.session_id} onDone={() => markFlown(feedbackFor.session_id)} />
      </div>
    );
  }

  if (feedbackFor) {
    return (
      <div className="fixed inset-0 overflow-auto text-white flex items-center justify-center p-8" style={SURFACE}
        data-testid="display-root" data-screen={screen} data-state="feedback" data-session={feedbackFor.session_id} data-generation={generation}>
        <div className="w-full max-w-4xl space-y-6" data-testid="display-feedback">
          <p className="text-xs font-mono tracking-[0.3em] uppercase text-nebula-blush">{feedbackFor.company_name}</p>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight">Let&rsquo;s Stay Connected</h1>
          <p className="text-lg text-nebula-warmgrey max-w-3xl">
            Thank you for exploring NEBULA. Share your details so our team can connect with you and discuss potential opportunities.
          </p>
          <ContactForm key={feedbackFor.session_id} companyName={feedbackFor.company_name} onSubmit={(d) => sendContact(feedbackFor.session_id, d)} />
        </div>
      </div>
    );
  }

  const ready = !!content && !!target && content.id === target.session_id;
  const mine = !!pos && pos.idx === scene;
  if (thanks && !mine && Date.now() < thanks.until) {
    // a few seconds of thanks after the contact form - unless the next visitor's Phase 6 has already started here
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 text-white text-center p-8" style={SURFACE}
        data-testid="display-root" data-screen={screen} data-state="thanks">
        <h1 className="text-5xl font-bold tracking-tight">Thank you, {thanks.name}.</h1>
        <p className="text-xl text-nebula-warmgrey">Our team will be in touch.</p>
      </div>
    );
  }
  // the film stays mounted from preload until this phase is over (nothing reloads at the allocation)
  const mounted = ready && (!pos || pos.idx <= scene);
  // tunnel: while the robot brings the monitor down, the visitor's film shows on its first frame (it starts once down)
  const holdFrame = tunnel.live && tunnel.mode === 'VIDEO' && onStage && !mine && mounted;

  return (
    <div className="fixed inset-0 bg-[#0e0b0d] overflow-hidden" data-testid="display-root" data-screen={screen}
      data-state={mine ? 'playing' : 'idle'} data-session={onStage ? ownerId ?? '' : ''} data-generation={generation}>
      {mounted && (
        <div className={`absolute inset-0 ${mine || holdFrame ? '' : 'invisible'}`} data-testid="display-film">
          <ECIShowreelEngine
            key={target!.session_id}
            presentation={content!.c}
            onProceedToEngagement={() => {}}
            onProceedToQA={() => {}}
            isMuted={false}
            onToggleMute={() => {}}
            link={link!}
          />
        </div>
      )}
      {mine && pos?.paused && (
        <div className="absolute top-5 right-6 z-10 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#0e0b0d]/70 border border-nebula-sage/30 text-[11px] font-mono tracking-widest uppercase text-nebula-sage" data-testid="display-paused">
          <PauseCircle className="w-4 h-4" /> {owner?.explain ? 'Explaining' : 'Paused'}
        </div>
      )}
      {!mine && !holdFrame && (
        <Idle
          title={`${me.phase} · ${me.title}`}
          note={
            !client.socketOpen
              ? 'Connecting to the NEBULA ECI controller…'
              : owner && owner.state === 'WAITING'
                ? `${owner.company_name} · ${me.phase} done · moving to PC${me.pc + 1} when it is free`
                : !ownerId && target
                  ? `Next · ${target.company_name}`
                  : onStage && owner
                    ? `${owner.company_name} · ${me.phase}` // e.g. tunnel: the film starts when the monitor is down
                    : 'Ready for the next visitor'
          }
          connected={client.socketOpen}
          pc={me.pc}
        />
      )}
      {tunnel.live && <TunnelLayer link={tunnel} label={`${me.phase} · ${me.title}`} />}
    </div>
  );
};

const Idle: React.FC<{ title: string; note: string; connected: boolean; pc?: number }> = ({ title, note, connected, pc }) => (
  <div className="absolute inset-0 flex flex-col items-center justify-center gap-8 text-white select-none" style={SURFACE} data-testid="display-idle">
    <NebulaLogo />
    <div className="text-center space-y-3">
      <p className="text-xs font-mono tracking-[0.3em] uppercase text-nebula-sage">NEBULA KnowLab × ECI</p>
      <h1 className="text-4xl font-bold tracking-tight">{title}</h1>
      <p className="text-lg text-nebula-coolgrey" data-testid="display-note">{note}</p>
    </div>
    {pc ? (
      // where this screen sits in the journey: Phase 0 on the laptop, then PC1..PC6
      <div className="flex items-center gap-2" data-testid="display-rail" aria-label={`Phase ${pc} of 6`}>
        {[0, 1, 2, 3, 4, 5, 6].map((k) => (
          <span key={k} className="h-1.5 rounded-full" style={{ width: k === pc ? 44 : 14, background: k === pc ? COLOR.sage : k < pc ? `${COLOR.sage}66` : `${COLOR.faint}66` }} />
        ))}
      </div>
    ) : null}
    <div className="absolute bottom-6 left-0 right-0 flex items-center justify-center gap-2 text-[11px] font-mono tracking-widest uppercase text-nebula-slate">
      <span className={`w-2 h-2 rounded-full ${connected ? 'bg-nebula-sage' : 'bg-nebula-crimson animate-pulse'}`} />
      {pc ? `Display PC ${pc} · ` : ''}
      {connected ? 'Connected' : 'Reconnecting'}
    </div>
  </div>
);
