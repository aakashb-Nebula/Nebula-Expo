/**
 * The laptop's film in multi-screen mode: this visitor's introduction - Welcome and Phase 0 (the first part of the
 * film's first scene) of the same film engine and plan as the single-screen kiosk.
 *
 * 1. queues the visitor (its own session record) and takes the laptop for its introduction;
 * 2. the visitor's own clock (backend) moves the film; pause / resume / Prev / Next act on this visitor only;
 * 3. at the end of Phase 0 the visitor waits for PC1 (Phase 1) - or takes it at once if it is free - and the laptop
 *    moves on to the next visitor straight away; Phases 1-6 continue station by station on the display PCs.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw, MonitorPlay } from 'lucide-react';
import { CustomerPresentationContent } from '../types/visitor';
import { CinematicFilmScreen } from '../components/screens/CinematicFilmScreen';
import { conductorScenes } from '../components/film/ECIShowreelEngine';
import { FilmConductor } from '../components/film/filmConductor';
import type { FilmPlan } from '../components/film/cinema/types';
import { ShowClient } from './showClient';
import type { FilmLink } from './link';

interface Props {
  client: ShowClient;
  presentation: CustomerPresentationContent;
  isMuted: boolean;
  onToggleMute: () => void;
  onProceedToQA: () => void;
  /** the film is not the six-stage master film: it played entirely here, as on the kiosk */
  onComplete: () => void;
  /** this visitor's introduction is over (or it waits for the laptop): the laptop takes the next visitor */
  onIntroDone: () => void;
  /** this visitor was removed elsewhere while its introduction was on the laptop */
  onAbort: () => void;
}

/** the six stage lengths exactly as the film will play them, or null when this is not the caption-led master film */
export function stageDurations(p: CustomerPresentationContent): number[] | null {
  const plan = (p.film_timeline as { plan?: FilmPlan } | undefined)?.plan;
  const scenes = p.film_timeline?.scenes || [];
  const captions = !!plan && (plan as any).delivery === 'captions' && scenes.length === 6 && plan.scenes?.length === 6 &&
    scenes.every((s) => s.validation_status === 'CAPTIONS');
  if (!captions) return null;
  const items = conductorScenes(scenes, plan!, true);
  return items.map((_, i) => Math.round(FilmConductor.plannedDuration(items, i) * 1000) / 1000);
}

export const ControllerFilm: React.FC<Props> = ({ client, presentation, isMuted, onToggleMute, onProceedToQA, onComplete, onIntroDone, onAbort }) => {
  const sid = presentation.session_id;
  const durations = useMemo(() => stageDurations(presentation), [presentation]);
  const [error, setError] = useState<{ msg: string; busy?: boolean } | null>(null);
  const [asked, setAsked] = useState(false);
  const s = client.session(sid);

  // 1. queue this visitor and take the laptop for its introduction
  const begin = async () => {
    if (!durations) return;
    setError(null);
    try {
      await client.register(sid);
      await client.intro(sid, durations);
    } catch (e: any) {
      setError({ msg: e?.message || 'The introduction could not start.', busy: e?.status === 409 });
    } finally {
      setAsked(true);
    }
  };
  useEffect(() => {
    void begin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid, durations]);

  // 3. the introduction is over (READY or later), or the visitor was removed
  const doneRef = useRef(false);
  useEffect(() => {
    if (doneRef.current || !s) return;
    // after Phase 0 the visitor waits for PC1 (or is already on it): the laptop never waits for Phases 1-6
    if (['WAITING', 'PRESENTING', 'FEEDBACK', 'COMPLETED'].includes(s.state) ||
        (s.state === 'PAUSED' && s.segment === 'station')) {
      doneRef.current = true;
      onIntroDone();
    } else if (s.state === 'CANCELLED' || s.state === 'INTERRUPTED') {
      doneRef.current = true;
      onAbort();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s?.state, s?.segment]);

  const clientRef = useRef(client);
  clientRef.current = client;
  const link: FilmLink = useMemo(
    () => ({
      position: () => clientRef.current.position(sid),
      isLocal: (i: number) => i === 0,
      // the laptop plays the first scene up to the end of Phase 0; PC1 plays (and speaks) the rest of it
      endOf: (i: number) => {
        const d = clientRef.current.session(sid)?.durations;
        return i === 0 && d && d.length === 7 ? d[0] : Infinity;
      },
      pause: () => void clientRef.current.pause(sid).catch(() => {}),
      resume: () => void clientRef.current.resume(sid).catch(() => {}),
      // no Prev / Next on the visitor-facing laptop: the introduction is ended or replayed only from an employee's
      // phone or the admin (with a confirmation), so a stray tap here can never skip Phase 0
      awayView: () => (
        <p className="text-sm font-mono tracking-widest uppercase text-nebula-sage">Phase 1 continues on Display PC 1</p>
      ),
    }),
    [sid],
  );

  if (!durations) {
    // not the six-stage master film: nothing to distribute, the film plays here as on the kiosk
    return (
      <CinematicFilmScreen presentation={presentation} onProceedToEngagement={onComplete} onProceedToQA={onProceedToQA}
        onFilmComplete={onComplete} isMuted={isMuted} onToggleMute={onToggleMute} />
    );
  }

  const introOn = !!s && (s.state === 'INTRO_PLAYING' || (s.state === 'PAUSED' && s.segment === 'intro'));
  if (error || !introOn) {
    return (
      <div className="w-full h-[calc(100vh-65px)] flex items-center justify-center bg-[#0e0b0d] text-white px-6" data-testid="controller-gate">
        <div className="max-w-xl w-full rounded-2xl border border-nebula-sage/20 bg-nebula-surface-900/70 backdrop-blur-md p-8 space-y-6 shadow-2xl">
          {error ? (
            <>
              <div className="flex items-center gap-3 text-nebula-blush">
                <AlertTriangle className="w-5 h-5" />
                <h2 className="text-lg font-bold">{error.busy ? 'Waiting for the laptop' : 'The introduction could not start'}</h2>
              </div>
              <p className="text-sm text-nebula-coolgrey" data-testid="controller-error">
                {error.msg}
                {error.busy ? ` ${presentation.company_name} stays in the queue and starts when the laptop is free.` : ''}
              </p>
              <div className="flex gap-3">
                {error.busy ? (
                  <button onClick={onIntroDone} className="px-4 py-2 rounded-lg bg-nebula-teal-dark/80 hover:bg-nebula-teal-dark border border-nebula-sage/40 text-sm font-semibold text-nebula-sage cursor-pointer">
                    Continue
                  </button>
                ) : (
                  <button onClick={() => void begin()} className="px-4 py-2 rounded-lg bg-nebula-surface-700/70 hover:bg-nebula-surface-700 text-sm cursor-pointer inline-flex items-center gap-2">
                    <RotateCcw className="w-4 h-4" /> Try again
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <MonitorPlay className="w-5 h-5 text-nebula-sage" />
              <h2 className="text-lg font-bold">{asked ? 'Starting the introduction' : 'Preparing'}</h2>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <CinematicFilmScreen
      key={sid}
      presentation={presentation}
      onProceedToEngagement={() => {}}
      onProceedToQA={onProceedToQA}
      isMuted={isMuted}
      onToggleMute={onToggleMute}
      link={link}
    />
  );
};
