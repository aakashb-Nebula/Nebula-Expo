import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Film,
  Maximize2,
  Minimize2,
  Loader2,
  Sparkles,
  Play,
  Pause,
  RotateCcw,
  ArrowRight,
  ArrowLeft,
  AlertTriangle,
  RotateCcw as ReplayIcon,
} from 'lucide-react';
import { visitorApi } from '../../services/api';
import { PresentationStatus } from '../../types/visitor';
import { voiceService } from '../../services/voiceService';
import { globalAudioManager } from '../../services/globalAudioManager';
import { ECIShowreelEngine } from '../film/ECIShowreelEngine';
import { soundEngine } from '../film/core/soundEngine';

interface DomainFilmScreenProps {
  sessionId: string;
  domainId: string;
  domainName: string;
  companyName: string;
  onBackToDomains: () => void;
  onProceedToPresentation: () => void;
  /** Explore Industries from the home page: no company film to proceed to, no status polling. */
  standalone?: boolean;
}

/**
 * Industry film. The cinematic film (real industry footage, narrated from the official NEBULA site) plays first; the
 * original NEBULA animation stays available from it.
 */
export const DomainFilmScreen: React.FC<DomainFilmScreenProps> = (props) => {
  const [mode, setMode] = useState<'cinematic' | 'original'>('cinematic');
  const [film, setFilm] = useState<any>(null);
  const [ended, setEnded] = useState(false);
  const [run, setRun] = useState(0);
  const [muted, setMuted] = useState(globalAudioManager.isMuteActive());
  useEffect(() => {
    let on = true;
    setFilm(null);
    setEnded(false);
    visitorApi
      .getSectorFilm(props.domainId)
      .then((f) => on && setFilm(f))
      .catch((e) => {
        console.warn('[Industry film] unavailable, showing the original animation:', e?.message || e);
        if (on) setMode('original');
      });
    return () => {
      on = false;
    };
  }, [props.domainId]);
  const presentation = React.useMemo(
    () => film && ({ session_id: `sector-${props.domainId}`, company_name: film.company_name, verified_status: 'verified', generated_at: '', sections: [], film_timeline: film } as any),
    [film, props.domainId],
  );
  if (mode === 'original') return <OriginalDomainFilm {...props} onCinematic={film ? () => setMode('cinematic') : undefined} />;
  if (!presentation)
    return (
      <div className="min-h-[calc(100vh-110px)] flex flex-col items-center justify-center gap-4 text-nebula-warmgrey">
        <Loader2 className="w-7 h-7 animate-spin text-nebula-sage" />
        <p className="text-sm">Preparing the industry film</p>
        <button onClick={props.onBackToDomains} className="text-xs underline text-nebula-coolgrey hover:text-white">
          All industries
        </button>
      </div>
    );
  return (
    <div className="relative" data-testid="sector-film">
      <ECIShowreelEngine
        key={run}
        presentation={presentation}
        isMuted={muted}
        onToggleMute={() => {
          globalAudioManager.setMuted(!muted);
          setMuted(!muted);
        }}
        onProceedToEngagement={props.onBackToDomains}
        onProceedToQA={props.onBackToDomains}
        onFilmComplete={() => setEnded(true)}
        sector={{ onOriginal: props.domainId === 'marketing' ? undefined : () => setMode('original') }}
      />
      {ended && (
        <div className="absolute inset-0 z-40 bg-nebula-surface-950/85 flex flex-col items-center justify-center gap-5 p-6 text-center" data-testid="sector-film-end">
          <h3 className="text-xl font-bold text-white">{film.company_name}</h3>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button onClick={() => { setEnded(false); setRun((x) => x + 1); }} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-nebula-surface-900 border border-nebula-sage/20 text-xs font-medium text-nebula-warmgrey hover:text-white">
              <ReplayIcon className="w-3.5 h-3.5" /> Replay
            </button>
            <button onClick={props.onBackToDomains} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/30 text-xs font-semibold text-white">
              <ArrowLeft className="w-3.5 h-3.5 text-nebula-sage" /> All industries
            </button>
            <button onClick={() => { soundEngine.stopAll(); props.onProceedToPresentation(); }} className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-nebula-terracotta text-white text-xs font-semibold">
              {props.standalone ? 'Return to homepage' : `Continue to the ${props.companyName} film`} <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const OriginalDomainFilm: React.FC<DomainFilmScreenProps & { onCinematic?: () => void }> = ({
  sessionId,
  domainId,
  domainName,
  companyName,
  onBackToDomains,
  onProceedToPresentation,
  standalone = false,
  onCinematic,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [prepStatus, setPrepStatus] = useState<PresentationStatus | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isFilmPlaying, setIsFilmPlaying] = useState(true);
  const [filmProgress, setFilmProgress] = useState(0);
  const [isFilmDone, setIsFilmDone] = useState(false);
  const [missingAsset, setMissingAsset] = useState(domainId === 'marketing');

  // Send postMessage command to iframe
  const sendFilmCommand = useCallback((cmd: 'play' | 'pause' | 'replay') => {
    try {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ cmd }, '*');
        if (cmd === 'play') setIsFilmPlaying(true);
        if (cmd === 'pause') setIsFilmPlaying(false);
        if (cmd === 'replay') {
          setIsFilmPlaying(true);
          setFilmProgress(0);
          setIsFilmDone(false);
        }
      }
    } catch (e) {
      console.warn('Could not postMessage to film iframe:', e);
    }
  }, []);

  // Listen for messages from the embedded film
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data && typeof data === 'object') {
        if (data.type === 'nk-film') {
          if (data.missingAsset) {
            setMissingAsset(true);
          }
          if (data.ready && !missingAsset) {
            setTimeout(() => sendFilmCommand('play'), 200);
          }
          if (typeof data.p === 'number') {
            const pPct = Math.min(100, Math.max(0, Math.round(data.p * 100)));
            setFilmProgress(pPct);
            if (pPct >= 99 && !isFilmDone) {
              setIsFilmDone(true);
              setIsFilmPlaying(false);
            }
          }
          if (typeof data.playing === 'boolean') {
            setIsFilmPlaying(data.playing);
          }
          if (data.done && !isFilmDone) {
            setIsFilmDone(true);
            setIsFilmPlaying(false);
          }
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [sendFilmCommand, isFilmDone, missingAsset]);

  // Handle iframe initial load
  const handleIframeLoad = () => {
    setTimeout(() => {
      sendFilmCommand('play');
    }, 300);
  };

  useEffect(() => {
    if (standalone) {
      voiceService.speak(
        domainId === 'marketing'
          ? 'Marketing Communications does not have an animation in the original source. Please choose another industry.'
          : `Now playing the original NEBULA animation for ${domainName}.`
      );
      return () => voiceService.stop();
    }
    if (domainId === 'marketing') {
      voiceService.speak(
        `Notice: Marketing Communications does not contain an embedded video in the original source documents. You may return to explore other domains or proceed to ${companyName}'s transformation film.`
      );
    } else {
      voiceService.speak(
        `Now playing the original domain video for ${domainName}. When finished, you may explore another domain or proceed to ${companyName}'s transformation film.`
      );
    }

    // Poll presentation preparation status in background
    let isCancelled = false;
    const pollInterval = setInterval(async () => {
      if (isCancelled) return;
      try {
        const status = await visitorApi.getPresentationStatus(sessionId);
        setPrepStatus(status);
        if (status.is_ready || status.status === 'READY' || status.status === 'PARTIAL') {
          setIsReady(true);
        }
      } catch (err) {
        console.warn('Poll status error:', err);
      }
    }, 1500);

    return () => {
      isCancelled = true;
      clearInterval(pollInterval);
      voiceService.stop();
    };
  }, [sessionId, domainName, companyName, domainId, standalone]);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch((err) => console.warn(err));
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch((err) => console.warn(err));
      setIsFullscreen(false);
    }
  };

  const filmUrl = visitorApi.getFilmUrl(domainId);

  return (
    <div
      ref={containerRef}
      className={`relative w-full max-w-6xl mx-auto px-4 py-4 flex flex-col justify-between ${
        isFullscreen ? 'h-screen p-0 bg-black' : 'min-h-[calc(100vh-80px)]'
      }`}
    >
      {/* Top Banner / Controls */}
      <div className="flex items-center justify-between pb-3 border-b border-nebula-sage/15 gap-4">
        {/* Left: Back to Domain Selection button */}
        <div className="flex items-center gap-3">
          <button
            onClick={onBackToDomains}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-nebula-surface-900 hover:bg-nebula-surface-800 border border-nebula-sage/20 text-xs font-medium text-nebula-warmgrey hover:text-white transition-all shadow"
            title="Return to explore other domains"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-nebula-sage" />
            <span>All 10 Domains</span>
          </button>

          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-white">
                {domainName}
              </h3>
              <span className="text-[10px] text-nebula-sage font-mono bg-nebula-teal/20 px-1.5 py-0.5 rounded">
                Original NEBULA animation
              </span>
            </div>
            <span className="text-[11px] text-nebula-coolgrey">
              Figures in this animation are illustrative examples from the NEBULA site
            </span>
          </div>
        </div>

        {/* Right: Controls & Advance to Company Film */}
        <div className="flex items-center gap-2">
          {onCinematic && (
            <button onClick={onCinematic} className="px-3 py-1.5 rounded-xl bg-nebula-surface-900 border border-nebula-sage/20 text-xs text-nebula-warmgrey hover:text-white">
              Cinematic film
            </button>
          )}
          {/* Film playback controls */}
          {!missingAsset && (
            <div className="hidden sm:flex items-center gap-1.5 bg-nebula-surface-900 border border-nebula-sage/20 rounded-xl px-2 py-1 mr-1">
              <button
                onClick={() => sendFilmCommand(isFilmPlaying ? 'pause' : 'play')}
                className="p-1.5 rounded-lg text-nebula-warmgrey hover:text-white hover:bg-nebula-surface-800 transition-colors"
                title={isFilmPlaying ? 'Pause Video' : 'Play Video'}
              >
                {isFilmPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 text-nebula-sage" />}
              </button>
              <button
                onClick={() => sendFilmCommand('replay')}
                className="p-1.5 rounded-lg text-nebula-warmgrey hover:text-white hover:bg-nebula-surface-800 transition-colors"
                title="Replay Video"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Fullscreen button */}
          <button
            onClick={toggleFullscreen}
            className="p-2 rounded-lg bg-nebula-surface-900 border border-nebula-sage/15 text-nebula-warmgrey hover:text-white transition-colors"
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {/* Proceed to Company Film */}
          {!standalone && (
          <button
            onClick={onProceedToPresentation}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-nebula-teal to-nebula-teal-dark border border-nebula-sage text-white glow-teal shadow-lg hover:scale-105 active:scale-95 transition-all"
          >
            <span>Proceed to {companyName} Film</span>
            <ArrowRight className="w-4 h-4 text-nebula-sage" />
          </button>
          )}
        </div>
      </div>

      {/* Embedded Sandboxed Iframe Film Viewport */}
      <div className="relative flex-1 my-3 rounded-2xl overflow-hidden border border-nebula-sage/20 bg-black min-h-[440px] shadow-2xl flex items-center justify-center group">
        <iframe
          ref={iframeRef}
          src={filmUrl}
          title={`${domainName} Original Film`}
          onLoad={handleIframeLoad}
          className="w-full h-full absolute inset-0 border-0"
          style={{ aspectRatio: '16/9' }}
        />

        {/* Video Completion Overlay (Visitor-driven options) */}
        {isFilmDone && (
          <div className="absolute inset-0 bg-nebula-surface-950/80 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center z-20 space-y-4 animate-fade-in">
            <div className="w-12 h-12 rounded-2xl bg-nebula-sage/20 border border-nebula-sage/40 flex items-center justify-center text-nebula-sage">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="max-w-md">
              <h3 className="text-xl font-bold text-white mb-1">
                {domainName} Video Complete
              </h3>
              <p className="text-xs text-nebula-warmgrey leading-relaxed">
                {standalone ? (
                  <>You have finished this industry film. Explore another industry, or return home to explore your own organisation.</>
                ) : (
                  <>You have finished watching this domain visualization. You can explore another domain or proceed to the company-specific transformation film for <strong className="text-nebula-sage">{companyName}</strong>.</>
                )}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
              <button
                onClick={() => sendFilmCommand('replay')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-nebula-surface-900 hover:bg-nebula-surface-800 border border-nebula-sage/20 text-xs font-medium text-nebula-warmgrey hover:text-white transition-all"
              >
                <ReplayIcon className="w-3.5 h-3.5" />
                <span>Replay Video</span>
              </button>

              <button
                onClick={onBackToDomains}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-nebula-surface-800 hover:bg-nebula-teal/20 border border-nebula-sage/30 text-xs font-semibold text-white transition-all shadow"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-nebula-sage" />
                <span>Explore Another Domain</span>
              </button>

              {!standalone && (
              <button
                onClick={onProceedToPresentation}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-nebula-teal to-nebula-teal-dark border border-nebula-sage text-white text-xs font-semibold shadow-lg hover:scale-105 active:scale-95 transition-all glow-teal"
              >
                <span>Launch {companyName} Film</span>
                <ArrowRight className="w-4 h-4 text-nebula-sage" />
              </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Progress & Bottom Status Bar */}
      <div className="pt-2 flex items-center justify-between text-xs text-nebula-coolgrey">
        <div className="flex items-center gap-2">
          <button
            onClick={onBackToDomains}
            className="hover:text-white underline text-[11px]"
          >
            ← Return to Domain Selection
          </button>
          <span>·</span>
          <span>
            {missingAsset
              ? 'Notice: No embedded video asset in source HTML for this domain.'
              : isFilmDone
              ? 'Video Finished'
              : `Playing (${filmProgress}%)`}
          </span>
        </div>

        {!standalone && (
        <button
          onClick={onProceedToPresentation}
          className="inline-flex items-center gap-1.5 text-nebula-sage hover:text-white text-[11px] font-semibold transition-colors"
        >
          <span>Ready for {companyName}'s Transformation Film</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
        )}
      </div>
    </div>
  );
};
