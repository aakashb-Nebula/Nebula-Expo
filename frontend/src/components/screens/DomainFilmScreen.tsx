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

interface DomainFilmScreenProps {
  sessionId: string;
  domainId: string;
  domainName: string;
  companyName: string;
  onBackToDomains: () => void;
  onProceedToPresentation: () => void;
}

export const DomainFilmScreen: React.FC<DomainFilmScreenProps> = ({
  sessionId,
  domainId,
  domainName,
  companyName,
  onBackToDomains,
  onProceedToPresentation,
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
  }, [sessionId, domainName, companyName, domainId]);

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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-nebula-surface-900 hover:bg-nebula-surface-800 border border-nebula-sage/20 text-xs font-medium text-slate-300 hover:text-white transition-all shadow"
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
                Original Domain Video
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              Restored directly from Nebula KnowLab authoritative HTML
            </span>
          </div>
        </div>

        {/* Right: Controls & Advance to Company Film */}
        <div className="flex items-center gap-2">
          {/* Film playback controls */}
          {!missingAsset && (
            <div className="hidden sm:flex items-center gap-1.5 bg-nebula-surface-900 border border-nebula-sage/20 rounded-xl px-2 py-1 mr-1">
              <button
                onClick={() => sendFilmCommand(isFilmPlaying ? 'pause' : 'play')}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-nebula-surface-800 transition-colors"
                title={isFilmPlaying ? 'Pause Video' : 'Play Video'}
              >
                {isFilmPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 text-nebula-sage" />}
              </button>
              <button
                onClick={() => sendFilmCommand('replay')}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-nebula-surface-800 transition-colors"
                title="Replay Video"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Fullscreen button */}
          <button
            onClick={toggleFullscreen}
            className="p-2 rounded-lg bg-nebula-surface-900 border border-nebula-sage/15 text-slate-300 hover:text-white transition-colors"
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {/* Proceed to Company Film */}
          <button
            onClick={onProceedToPresentation}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-nebula-teal to-nebula-teal-dark border border-nebula-teal-light text-white glow-teal shadow-lg hover:scale-105 active:scale-95 transition-all"
          >
            <span>Proceed to {companyName} Film</span>
            <ArrowRight className="w-4 h-4 text-nebula-sage" />
          </button>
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
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="max-w-md">
              <h3 className="text-xl font-bold text-white mb-1">
                {domainName} Video Complete
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                You have finished watching this domain visualization. You can explore another domain or proceed to the company-specific transformation film for <strong className="text-nebula-sage">{companyName}</strong>.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
              <button
                onClick={() => sendFilmCommand('replay')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-nebula-surface-900 hover:bg-nebula-surface-800 border border-nebula-sage/20 text-xs font-medium text-slate-300 hover:text-white transition-all"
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

              <button
                onClick={onProceedToPresentation}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-nebula-teal to-nebula-teal-dark border border-nebula-teal-light text-white text-xs font-semibold shadow-lg hover:scale-105 active:scale-95 transition-all glow-teal"
              >
                <span>Launch {companyName} Film</span>
                <ArrowRight className="w-4 h-4 text-nebula-sage" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Progress & Bottom Status Bar */}
      <div className="pt-2 flex items-center justify-between text-xs text-slate-400">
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

        <button
          onClick={onProceedToPresentation}
          className="inline-flex items-center gap-1.5 text-nebula-sage hover:text-white text-[11px] font-semibold transition-colors"
        >
          <span>Ready for {companyName}'s Transformation Film</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
