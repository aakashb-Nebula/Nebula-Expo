import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { visitorApi } from '../../services/api';
import { voiceService } from '../../services/voiceService';
import { CustomerPresentationContent } from '../../types/visitor';
import { OrionOrb } from '../eci/OrionOrb';
import { NebulaMascot } from '../../mascot/NebulaMascot';
import { CineStage, KineticTitle, Kicker, Lockup } from '../cinema-ui/CineKit';
import { assistantBus } from '../../assistant/assistantBus';
import { globalAudioManager } from '../../services/globalAudioManager';
import { warmFilmImages } from '../film/cinema/brand';
import { soundEngine } from '../film/core/soundEngine';
import { phaseDeckUrl } from '../../multiscreen/PhaseDeck';

interface FilmPreparationScreenProps {
  sessionId: string;
  companyName: string;
  /** Called once with the generated presentation, or null if it did not arrive in time. */
  onReady: (content: CustomerPresentationContent | null) => void;
  maxWaitMs?: number;
  /** Sector-deck mode (the exhibition's default): Phase 0 is the sector's narrated deck, not the film's opening. */
  sectorDecks?: boolean;
}

/**
 * Bridges company confirmation and the company film. Polls the existing presentation status
 * endpoint (the same one the domain-film screen used) instead of making visitors watch domain videos.
 */
export const FilmPreparationScreen: React.FC<FilmPreparationScreenProps> = ({ sessionId, companyName, onReady, maxWaitMs = 10000, sectorDecks = false }) => {
  const sectorDecksRef = useRef(sectorDecks);
  sectorDecksRef.current = sectorDecks;
  const [progress, setProgress] = useState(4);
  const [message, setMessage] = useState('Reading public information about your organisation');
  const done = useRef(false);

  useEffect(() => {
    voiceService.speak(`Preparing a film for ${companyName}.`);
    const started = Date.now();
    let timer: number | undefined;

    const finish = (content: CustomerPresentationContent | null) => {
      if (done.current) return;
      done.current = true;
      onReady(content);
    };

    const poll = async () => {
      if (done.current) return;
      try {
        const st = await visitorApi.getPresentationStatus(sessionId);
        if (typeof st.progress_percentage === 'number') setProgress(Math.max(4, st.progress_percentage));
        // The backend status response carries a human-readable message (not in the TS type).
        const msg = (st as unknown as { message?: string }).message;
        if (msg) setMessage(msg);
        assistantBus.emit({ type: 'film-prep', progress: st.progress_percentage ?? 0, message: msg, ready: !!st.is_ready });
        if (st.is_ready || st.status === 'READY' || st.status === 'PARTIAL') {
          try {
            const content = await visitorApi.getPresentationContent(sessionId);
            // Sector-deck mode: Phase 0 is the sector's own deck, which carries its narration. The film's opening
            // narration is never played, so nothing waits for it to be recorded (that wait was up to 60 s).
            const dom = (content as unknown as { selected_domain?: { sector_id?: string } | string }).selected_domain;
            const sectorId = dom && typeof dom === 'object' ? dom.sector_id : undefined;
            if (sectorDecksRef.current && phaseDeckUrl(sectorId, 0)) {
              setProgress(100);
              finish(content);
              return;
            }
            // Give the first scenes' narration a moment to finish (it is recorded in scene order in the background);
            // the film itself never starts a scene's narration before it exists.
            const t1 = Date.now();
            setProgress((pct) => Math.max(pct, 92));
            while (Date.now() - t1 < 65000 && !done.current) {
              try {
                const tl = await visitorApi.getFilmTimeline(sessionId);
                const sc = tl.scenes || [];
                // the six-stage presentation: its captions are spoken by the narrator (Round 12). The lines are
                // usually recorded already; the film starts once the first stage's lines exist (or after 8 s, when a
                // line still missing joins as soon as it is ready; the timings never wait for the voice)
                if (sc.length && sc.every((x) => x?.validation_status === 'CAPTIONS')) {
                  warmFilmImages((tl as unknown as { plan?: { company?: { logo_url?: string } } }).plan?.company?.logo_url);
                  // Final round: the backend publishes the presentation only once every narration clip is recorded, so
                  // every line has its recording here. The opening scene's clips (the welcome with the visitor's name)
                  // are fetched and decoded before the film starts; the next scene's start loading too.
                  const first = sc[0];
                  // The opening's lines must exist before the film starts. A server that still records them (one that
                  // marks the presentation ready first, e.g. a backend not restarted since an update) is waited for, at
                  // most 60 s, instead of starting the welcome without its voice. Later scenes record while it plays.
                  const pendingOpening = (first?.voice || []).some((c) => !c.audio_url && !c.failed);
                  if (pendingOpening && Date.now() - t1 < 60000) {
                    setMessage('Recording the narration for your film');
                    await new Promise((r) => window.setTimeout(r, 400));
                    continue;
                  }
                  const clips = (first?.voice || []).filter((c) => c.audio_url);
                  const missing = (first?.voice || []).filter((c) => !c.audio_url);
                  if (missing.length) console.error('[FilmPrep] opening narration lines without a recording:', missing.map((c) => c.text));
                  (sc[1]?.voice || []).forEach((c) => c.audio_url && void soundEngine.loadVoice(c.audio_url));
                  setMessage('Loading the narration for your film');
                  const got = await Promise.race([
                    Promise.all(clips.map((c) => soundEngine.loadVoice(c.audio_url))),
                    new Promise<null>((r) => window.setTimeout(() => r(null), 20000)),
                  ]);
                  if (!got || got.some((b) => !b)) console.error('[FilmPrep] the opening narration did not load completely before the film');
                  break;
                }
                setMessage('Recording the narration for your film');
                // the reusable template is already narrated: fetch the first scenes' recordings and the logo now,
                // so the film starts speaking the moment it opens
                warmFilmImages((tl as unknown as { plan?: { company?: { logo_url?: string } } }).plan?.company?.logo_url);
                sc.slice(0, 3).forEach((x) => x?.audio_url && void globalAudioManager.prepareNarration(x.audio_url).catch(() => undefined));
                if (sc.length && sc[0]?.audio_url && (sc.length < 2 || sc[1]?.audio_url)) {
                  await Promise.race([
                    globalAudioManager.prepareNarration(sc[0].audio_url!).catch(() => undefined),
                    new Promise((r) => window.setTimeout(r, 1500)),
                  ]);
                  break;
                }
              } catch {
                break;
              }
              await new Promise((r) => window.setTimeout(r, 300));
            }
            if (done.current) return;
            setProgress(100);
            finish(content);
            return;
          } catch (e) {
            console.warn('Presentation content not readable yet, retrying:', e); // falls through to the next poll
          }
        }
        if (st.status === 'FAILED') {
          console.error('Presentation preparation failed on the backend:', msg);
          finish(null);
          return;
        }
      } catch {
        /* status not available yet */
      }
      if (Date.now() - started > maxWaitMs) {
        try {
          finish(await visitorApi.getPresentationContent(sessionId));
          return;
        } catch {
          // not generated yet: keep waiting (a film without this company's content, or without its narration, must
          // not be shown); a company presented for the first time has its narration recorded during this wait
          if (Date.now() - started > 180000) {
            finish(null);
            return;
          }
          setMessage('Still preparing your film');
        }
      }
      timer = window.setTimeout(poll, 300);
    };
    timer = window.setTimeout(poll, 0); // a reusable template is ready at once: ask straight away
    return () => {
      if (timer) window.clearTimeout(timer);
      voiceService.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const handleManualSkip = async () => {
    if (done.current) return;
    try {
      const content = await visitorApi.getPresentationContent(sessionId);
      if (done.current) return;
      done.current = true;
      onReady(content);
    } catch {
      setMessage('Almost there: your film is still being prepared');
    }
  };

  return (
    <CineStage className="min-h-[calc(100vh-65px)] text-white flex items-center justify-center px-6" glow="rgba(51,90,100,0.30)" at="50% 45%">
      <Lockup labels={['ECI', companyName]} className="absolute top-4 left-4 sm:left-10 z-20" />
      <div className="relative flex flex-col items-center text-center max-w-3xl py-10">
        <div className="relative flex items-end justify-center">
          <div className="absolute -left-20 bottom-10 opacity-80 hidden sm:block">
            <OrionOrb state="thinking" size={130} />
          </div>
          <NebulaMascot state={progress >= 100 ? 'success' : 'working'} size={250} />
        </div>
        <Kicker className="mt-6" color="#bdd1cf">
          ECI is preparing your film
        </Kicker>
        <KineticTitle className="mt-3 text-3xl sm:text-5xl" parts={[{ text: 'A film for' }, { text: `${companyName}.`, accent: true }]} />
        <p className="mt-4 text-base sm:text-lg text-[#c9c1be] min-h-[1.75rem]" data-testid="prep-message">
          {message}
        </p>
        <div className="mt-8 w-full max-w-md h-1 rounded-full bg-white/10 overflow-hidden">
          <motion.div className="h-full bg-gradient-to-r from-[#335a64] via-[#592d58] to-[#c7a699]" animate={{ width: `${progress}%` }} transition={{ duration: 0.8 }} />
        </div>
        <p className="mt-6 text-sm text-[#9ca4a6]">Built only from public information. Anything inferred or illustrative is labelled as such.</p>
        <button
          onClick={handleManualSkip}
          className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs text-nebula-warmgrey hover:text-white transition-colors cursor-pointer"
        >
          <span>Start Film Now</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </CineStage>
  );
};
