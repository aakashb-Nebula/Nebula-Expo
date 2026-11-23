import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Captions,
  Maximize2,
  Minimize2,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { CustomerPresentationContent, FilmTimelineScene } from '../../types/visitor';
import { voiceService } from '../../services/voiceService';
import { soundEngine } from './core/soundEngine';
import { getAdaptiveTheme, AdaptiveTheme } from './core/adaptiveTheme';
import { cinematicAudioPlayer, AudioPlaybackState } from '../../services/cinematicAudioPlayer';

// Import All 14 Scenes
import { Scene01_CompanyEstablishing } from './scenes/Scene01_CompanyEstablishing';
import { Scene02_OperationalWorld } from './scenes/Scene02_OperationalWorld';
import { Scene03_PainPoint } from './scenes/Scene03_PainPoint';
import { Scene04_FrictionConsequence } from './scenes/Scene04_FrictionConsequence';
import { Scene05_ECIWorkspace } from './scenes/Scene05_ECIWorkspace';
import { Scene06_Phase0_Diagnostic } from './scenes/Scene06_Phase0_Diagnostic';
import { Scene07_Phase1_Foundation } from './scenes/Scene07_Phase1_Foundation';
import { Scene08_Phase2_Knowledge } from './scenes/Scene08_Phase2_Knowledge';
import { Scene09_Phase3_Assistants } from './scenes/Scene09_Phase3_Assistants';
import { Scene10_Phase4_Agents } from './scenes/Scene10_Phase4_Agents';
import { Scene11_Phase5_Operations } from './scenes/Scene11_Phase5_Operations';
import { Scene12_Phase6_Simulation } from './scenes/Scene12_Phase6_Simulation';
import { Scene13_Transformation } from './scenes/Scene13_Transformation';
import { Scene14_FinalReveal } from './scenes/Scene14_FinalReveal';

export interface ECIShowreelEngineProps {
  presentation: CustomerPresentationContent;
  onProceedToEngagement: () => void;
  onProceedToQA: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
}

export const ECIShowreelEngine: React.FC<ECIShowreelEngineProps> = ({
  presentation,
  onProceedToEngagement,
  onProceedToQA,
  isMuted,
  onToggleMute,
}) => {
  const [currentSceneIdx, setCurrentSceneIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [showCaptions, setShowCaptions] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [filmCompleted, setFilmCompleted] = useState<boolean>(false);
  const [sceneProgress, setSceneProgress] = useState<number>(0); // 0..1 inside active scene
  const [audioState, setAudioState] = useState<AudioPlaybackState>('IDLE');
  const [measuredDuration, setMeasuredDuration] = useState<number | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const animFrameRef = useRef<number | null>(null);
  const sceneStartTimeRef = useRef<number>(Date.now());
  const whooshTriggeredRef = useRef<boolean>(false);
  const stampTriggeredRef = useRef<boolean>(false);
  const advanceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const companyName = presentation.company_name || 'Aqua Group';
  const isVerified =
    (presentation.verification_status === 'verified' || presentation.verified_status === 'verified') &&
    !presentation.is_partial;

  const challengeTitle =
    presentation.storyline?.central_challenge?.title ||
    'In-House Foundry Casting Surface Porosity & Defect Inspection';

  // Dynamic Industry Archetype derivation
  const archetype = useMemo(() => {
    const nameLower = companyName.toLowerCase();
    const rawDomain = presentation.selected_domain;
    const domainLower = (
      typeof rawDomain === 'object' && rawDomain !== null
        ? (rawDomain as any).id || (rawDomain as any).name || ''
        : String(rawDomain || '')
    ).toLowerCase();
    const envLower = (presentation.storyline?.industry_environment || '').toLowerCase();

    if (
      nameLower.includes('aqua') ||
      nameLower.includes('magna') ||
      nameLower.includes('cri') ||
      envLower.includes('foundry') ||
      envLower.includes('pump') ||
      envLower.includes('casting')
    ) {
      return 'foundry_manufacturing';
    }
    if (
      nameLower.includes('kaar') ||
      nameLower.includes('tcs') ||
      nameLower.includes('infosys') ||
      domainLower.includes('it') ||
      domainLower.includes('software') ||
      envLower.includes('sap') ||
      envLower.includes('cloud')
    ) {
      return 'it_cloud';
    }
    if (
      nameLower.includes('thriveni') ||
      nameLower.includes('mining') ||
      envLower.includes('mining') ||
      envLower.includes('quarry')
    ) {
      return 'mining_heavy';
    }
    if (
      nameLower.includes('health') ||
      nameLower.includes('hospital') ||
      domainLower.includes('health')
    ) {
      return 'healthcare';
    }
    if (
      nameLower.includes('apex') ||
      nameLower.includes('coco') ||
      domainLower.includes('agri')
    ) {
      return 'agro_biomass';
    }
    return 'universal_enterprise';
  }, [companyName, presentation]);

  // Retrieve scenes from presentation.film_timeline
  const scenes: FilmTimelineScene[] = useMemo(() => {
    if (presentation.film_timeline?.scenes && presentation.film_timeline.scenes.length === 14) {
      return presentation.film_timeline.scenes;
    }
    return [
      { scene_number: 1, scene_id: 'SCENE-01-COMPANY', title: 'THE COMPANY', subtitle: 'The Operational World', duration: 11, text: `Welcome to ${companyName}. Across its operational world, the enterprise operates with verified precision at industrial scale.` },
      { scene_number: 2, scene_id: 'SCENE-02-MOTION', title: 'THE BUSINESS IN MOTION', subtitle: 'Operations at Scale', duration: 12, text: `Inside ${companyName}'s daily operations, workflows across specialized engineering run in continuous synchronization.` },
      { scene_number: 3, scene_id: 'SCENE-03-PAIN', title: 'THE PAIN POINT EMERGES', subtitle: 'The Critical Bottleneck', duration: 12, text: `Yet inside this operating environment, a critical bottleneck emerges: ${challengeTitle}. When operational variances occur, manual processes encounter friction.` },
      { scene_number: 4, scene_id: 'SCENE-04-CONSEQUENCE', title: 'THE OPERATIONAL CONSEQUENCE', subtitle: 'Compounding Friction', duration: 11, text: `Without unified intelligence, the consequence compounds: downstream operations pause, manual triage queues grow, and decisions lag behind physical reality.` },
      { scene_number: 5, scene_id: 'SCENE-05-ECI-ENTERS', title: 'ECI ENTERS', subtitle: 'The Connected Intelligence Layer', duration: 12, text: `This is where ECI enters. Enterprise Contextual Intelligence is an organisation-internal AI workbench that weaves directly into existing systems.` },
      { scene_number: 6, scene_id: 'SCENE-06-PHASE-0', title: 'PHASE 0 — GOALS & IMMERSION', subtitle: 'Understand Objectives, People & Workflows', duration: 13, text: `In Phase Zero, Goals and Immersion, we start with business outcomes first, technology second. An eight-hour diagnostic maps role tasks to quantify friction around ${challengeTitle} without disruption.` },
      { scene_number: 7, scene_id: 'SCENE-07-PHASE-1', title: 'PHASE 1 — FOUNDATION', subtitle: 'Digital Foundation & Single Trusted Source', duration: 13, text: `In Phase One, Foundation, we unify the data and standardize the work. ECI connects disparate machine logs, work orders, and records into one trusted data layer with enterprise governance and data security.` },
      { scene_number: 8, scene_id: 'SCENE-08-PHASE-2', title: 'PHASE 2 — KNOWLEDGE', subtitle: 'Semantic Knowledge Graph & Operational Memory', duration: 13, text: `In Phase Two, Knowledge, we liberate what is trapped in equipment manuals, historical logs, and veteran staff expertise into a searchable semantic knowledge graph.` },
      { scene_number: 9, scene_id: 'SCENE-09-PHASE-3', title: 'PHASE 3 — ASSISTANTS', subtitle: 'Internal Assistants for Daily Operational Guidance', duration: 13, text: `In Phase Three, Assistants, we empower employees before deploying autonomous agents. Frontline teams interact with grounded AI assistants on approved devices while people decide and act.` },
      { scene_number: 10, scene_id: 'SCENE-10-PHASE-4', title: 'PHASE 4 — AGENTS', subtitle: 'Approved Multi-Step Agent Workflows with Human Sign-off', duration: 13, text: `In Phase Four, Agents, approved multi-step agent workflows carry out tasks across systems under supervisory human authorization gates.` },
      { scene_number: 11, scene_id: 'SCENE-11-PHASE-5', title: 'PHASE 5 — OPERATIONS', subtitle: 'Coordinated Operations & Plant-Wide Visibility', duration: 13, text: `In Phase Five, Operations, multiple agents collaborate on trade-offs across teams in one unified operations view with transparent audit trails.` },
      { scene_number: 12, scene_id: 'SCENE-12-PHASE-6', title: 'PHASE 6 — SIMULATION', subtitle: 'Virtual Scenario Modeling & Parameter Optimization', duration: 13, text: `In Phase Six, Simulation, ${companyName} explores complex scenarios in a virtual digital twin before committing to real-world actions with zero physical risk.` },
      { scene_number: 13, scene_id: 'SCENE-13-TRANSFORMATION', title: 'THE TRANSFORMATION', subtitle: 'Harmonious Flow & Resolved Throughput', duration: 12, text: `Returning to the same operating environment, the transformation is immediate: what was previously delayed now operates with continuous flow.` },
      { scene_number: 14, scene_id: 'SCENE-14-REVEAL', title: 'THE FINAL REVEAL', subtitle: 'Intelligence Connected to Your Work', duration: 14, text: `Imagine what your organisation could do when its knowledge, systems, people, and workflows work together as one. This is ECI: intelligence connected to the way your organisation works.` },
    ] as unknown as FilmTimelineScene[];
  }, [presentation, companyName, challengeTitle]);

  const activeScene = scenes[currentSceneIdx] || scenes[0];
  const activeDuration = measuredDuration || Math.max(8, activeScene.duration || 12);

  // Sync Mute with Sound Engine & Audio Player
  useEffect(() => {
    soundEngine.setMuted(isMuted);
    cinematicAudioPlayer.setMuted(isMuted);
  }, [isMuted]);

  // Audio Playback & Scene Advancement Callback
  const advanceToNext = useCallback(() => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    cinematicAudioPlayer.stopAndCleanup();

    setCurrentSceneIdx((prev) => {
      if (prev < scenes.length - 1) {
        return prev + 1;
      } else {
        setFilmCompleted(true);
        setIsPlaying(false);
        return prev;
      }
    });
  }, [scenes.length]);

  const prevScene = useCallback(() => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    cinematicAudioPlayer.stopAndCleanup();
    setCurrentSceneIdx((prev) => Math.max(0, prev - 1));
  }, []);

  // Per-Scene Narration Loading & State Machine Subscription
  useEffect(() => {
    if (!isPlaying || filmCompleted) return;

    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }

    sceneStartTimeRef.current = Date.now();
    whooshTriggeredRef.current = false;
    stampTriggeredRef.current = false;
    setSceneProgress(0);
    setMeasuredDuration(null);

    // Intro sound cues
    if (currentSceneIdx === 2) {
      soundEngine.playImpact();
    } else if (currentSceneIdx === 7) {
      soundEngine.playLaserScan();
    }

    // Subscribe to CinematicAudioPlayer state machine
    const unsubscribe = cinematicAudioPlayer.subscribe({
      onStateChange: (st) => {
        setAudioState(st);
        setAutoplayBlocked(cinematicAudioPlayer.isAutoplayBlocked());
      },
      onDuration: (dur) => {
        if (dur > 3) {
          setMeasuredDuration(Math.round(dur * 10) / 10);
        }
      },
      onEnded: () => {
        // Natural 500ms breathing window after narration concludes
        if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = setTimeout(() => {
          advanceToNext();
        }, 500);
      },
      onError: (err) => {
        console.warn('[Showreel] Audio error, falling back to timed progression:', err);
      },
    });

    // Launch narration via Blob URL Architecture
    cinematicAudioPlayer.playSceneNarration(
      activeScene.scene_id,
      activeScene.audio_url,
      activeScene.text
    );

    // Preload next scene audio in background (Scene N+1)
    if (scenes[currentSceneIdx + 1]?.audio_url) {
      cinematicAudioPlayer.preloadAudio(scenes[currentSceneIdx + 1].audio_url);
    }

    return () => {
      if (advanceTimerRef.current) {
        clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      unsubscribe();
      cinematicAudioPlayer.stopAndCleanup();
    };
  }, [currentSceneIdx, isPlaying, isMuted, activeScene, advanceToNext, filmCompleted, scenes]);

  // Animation Frame Loop driving camera math, progress bar, and transition cues
  useEffect(() => {
    let active = true;

    const tick = () => {
      if (!active) return;

      if (isPlaying && !filmCompleted) {
        const elapsed = (Date.now() - sceneStartTimeRef.current) / 1000;
        const p = Math.min(1, elapsed / activeDuration);
        setSceneProgress(p);

        // Sound Cue: Cut Whoosh 0.45s before end of scene
        if (elapsed >= activeDuration - 0.45 && !whooshTriggeredRef.current) {
          whooshTriggeredRef.current = true;
          soundEngine.playWhoosh();
        }

        // Sound Cue: Supervisor Approval Stamp during Phase 4 at 50%
        if (currentSceneIdx === 9 && p >= 0.48 && !stampTriggeredRef.current) {
          stampTriggeredRef.current = true;
          soundEngine.playStamp();
        }

        // Auto-advance watchdog fallback if audio element finished without firing onEnded
        if (elapsed >= activeDuration + 0.9 && audioState !== 'PLAYING') {
          advanceToNext();
        }
      }

      animFrameRef.current = requestAnimationFrame(tick);
    };

    animFrameRef.current = requestAnimationFrame(tick);

    return () => {
      active = false;
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [isPlaying, filmCompleted, activeDuration, currentSceneIdx, advanceToNext, audioState]);

  // Expose headless frame renderer hook to window for test scripts & MP4 exporter
  useEffect(() => {
    (window as any).__NEBULA_RENDER_FRAME__ = (sceneIdx: number, prog: number) => {
      setCurrentSceneIdx(sceneIdx);
      setSceneProgress(prog);
      setIsPlaying(false);
      cinematicAudioPlayer.stopAndCleanup();
    };
    return () => {
      delete (window as any).__NEBULA_RENDER_FRAME__;
      cinematicAudioPlayer.resetAll();
      soundEngine.stopAll();
    };
  }, []);

  // Keyboard navigation shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => {
          if (p) cinematicAudioPlayer.pause();
          else cinematicAudioPlayer.resume();
          return !p;
        });
      } else if (e.code === 'ArrowRight') {
        advanceToNext();
      } else if (e.code === 'ArrowLeft') {
        prevScene();
      } else if (e.code === 'KeyM') {
        onToggleMute();
      } else if (e.code === 'KeyF') {
        toggleFullscreen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [advanceToNext, prevScene, onToggleMute]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  const handleRestart = () => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    cinematicAudioPlayer.stopAndCleanup();
    voiceService.stop();
    setFilmCompleted(false);
    setCurrentSceneIdx(0);
    setSceneProgress(0);
    setIsPlaying(true);
  };

  const handleAutoplayResume = () => {
    cinematicAudioPlayer.resume();
    setAutoplayBlocked(false);
  };

  const theme: AdaptiveTheme = useMemo(() => {
    return getAdaptiveTheme(
      companyName,
      presentation.selected_domain,
      presentation.storyline,
      isVerified
    );
  }, [companyName, presentation.selected_domain, presentation.storyline, isVerified]);

  const commonSceneProps = {
    progress: sceneProgress,
    companyName,
    isVerified,
    archetype: theme.archetype,
    challengeTitle: challengeTitle || theme.painPoint.title,
    theme,
    storyline: presentation.storyline,
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[calc(100vh-65px)] bg-[#030609] text-white flex flex-col justify-between overflow-hidden select-none"
    >
      {/* Top Cinema HUD Bar */}
      <div className="relative z-30 w-full px-6 py-4 flex items-center justify-between pointer-events-auto bg-gradient-to-b from-[#030609] to-transparent">
        <div className="flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping" />
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-widest font-mono text-cyan-400 font-bold">
              ECI Product Showreel ·
            </span>
            <span className="text-sm font-bold text-white tracking-wide">{companyName}</span>
            {isVerified ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-950/60 border border-emerald-700/40 px-2 py-0.5 rounded-full">
                <ShieldCheck className="w-3 h-3" />
                Verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-400 bg-amber-950/60 border border-amber-700/40 px-2 py-0.5 rounded-full">
                <AlertCircle className="w-3 h-3" />
                Illustrative
              </span>
            )}
          </div>
        </div>

        {/* Center / Autoplay blocked prompt */}
        {autoplayBlocked && (
          <button
            onClick={handleAutoplayResume}
            className="flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/60 text-cyan-200 text-xs font-mono animate-bounce cursor-pointer shadow-lg shadow-cyan-500/30"
          >
            <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
            <span>Click to Enable Voice Narration</span>
          </button>
        )}

        {/* Right Action: Skip to Engagement & Fullscreen */}
        <div className="flex items-center gap-3">
          <button
            onClick={onProceedToEngagement}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-950/70 hover:bg-cyan-900/80 border border-cyan-500/30 text-xs font-medium text-cyan-200 hover:text-white transition-all shadow-md cursor-pointer"
          >
            <span>Explore Solutions</span>
            <ArrowRight className="w-3.5 h-3.5 text-cyan-400" />
          </button>
          <button
            onClick={toggleFullscreen}
            className="p-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-700/40 transition-colors cursor-pointer"
            title="Toggle Fullscreen (F)"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main 1920x1080 Stage Viewport */}
      <div className="relative z-20 flex-1 w-full max-w-[1800px] mx-auto px-2 sm:px-6 flex flex-col justify-center items-center overflow-hidden">
        {currentSceneIdx === 0 && <Scene01_CompanyEstablishing {...commonSceneProps} />}
        {currentSceneIdx === 1 && <Scene02_OperationalWorld {...commonSceneProps} />}
        {currentSceneIdx === 2 && <Scene03_PainPoint {...commonSceneProps} />}
        {currentSceneIdx === 3 && <Scene04_FrictionConsequence {...commonSceneProps} />}
        {currentSceneIdx === 4 && <Scene05_ECIWorkspace {...commonSceneProps} />}
        {currentSceneIdx === 5 && <Scene06_Phase0_Diagnostic {...commonSceneProps} />}
        {currentSceneIdx === 6 && <Scene07_Phase1_Foundation {...commonSceneProps} />}
        {currentSceneIdx === 7 && <Scene08_Phase2_Knowledge {...commonSceneProps} />}
        {currentSceneIdx === 8 && <Scene09_Phase3_Assistants {...commonSceneProps} />}
        {currentSceneIdx === 9 && <Scene10_Phase4_Agents {...commonSceneProps} />}
        {currentSceneIdx === 10 && <Scene11_Phase5_Operations {...commonSceneProps} />}
        {currentSceneIdx === 11 && <Scene12_Phase6_Simulation {...commonSceneProps} />}
        {currentSceneIdx === 12 && <Scene13_Transformation {...commonSceneProps} />}
        {currentSceneIdx === 13 && (
          <Scene14_FinalReveal
            {...commonSceneProps}
            onProceedToEngagement={onProceedToEngagement}
          />
        )}
      </div>

      {/* Bottom Subtitles & Timeline Controls */}
      <div className="relative z-30 w-full max-w-5xl mx-auto px-6 pb-5 pt-1 flex flex-col items-center gap-3">
        {/* Dynamic Subtitles */}
        {showCaptions && activeScene.text && (
          <div className="w-full text-center px-6 py-2 rounded-xl bg-black/75 backdrop-blur-md border border-cyan-500/20 shadow-xl">
            <p className="text-xs sm:text-sm font-medium text-slate-100 leading-relaxed tracking-wide">
              {activeScene.text}
            </p>
          </div>
        )}

        {/* 14-Scene Scrub Dots */}
        <div className="flex items-center justify-center gap-1.5 sm:gap-2 w-full">
          {scenes.map((s, idx) => (
            <button
              key={s.scene_id || idx}
              onClick={() => {
                if (advanceTimerRef.current) {
                  clearTimeout(advanceTimerRef.current);
                  advanceTimerRef.current = null;
                }
                cinematicAudioPlayer.stopAndCleanup();
                setCurrentSceneIdx(idx);
                setSceneProgress(0);
                setIsPlaying(true);
              }}
              className="group flex flex-col items-center focus:outline-none cursor-pointer"
              title={`Scene ${idx + 1}: ${s.title}`}
            >
              <div
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === currentSceneIdx
                    ? 'w-8 sm:w-12 bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 shadow-md shadow-cyan-500/50'
                    : idx < currentSceneIdx
                    ? 'w-2 sm:w-3.5 bg-cyan-600/60'
                    : 'w-1.5 sm:w-2 bg-slate-800'
                }`}
              />
            </button>
          ))}
        </div>

        {/* Media Controls */}
        <div className="flex items-center justify-center gap-4 text-slate-400 pt-1">
          <button
            onClick={() => {
              setIsPlaying((p) => {
                if (p) cinematicAudioPlayer.pause();
                else cinematicAudioPlayer.resume();
                return !p;
              });
            }}
            className="p-2.5 rounded-full bg-slate-900/80 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-700/40 transition-all shadow-md active:scale-95 cursor-pointer"
            title={isPlaying ? 'Pause film (Space)' : 'Resume film (Space)'}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 text-cyan-400 ml-0.5" />}
          </button>

          <button
            onClick={handleRestart}
            className="p-2.5 rounded-full bg-slate-900/80 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-700/40 transition-all shadow-md active:scale-95 cursor-pointer"
            title="Replay from Scene 1"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            onClick={onToggleMute}
            className={`p-2.5 rounded-full border transition-all shadow-md active:scale-95 cursor-pointer ${
              isMuted
                ? 'bg-rose-950/50 border-rose-800/50 text-rose-400'
                : 'bg-slate-900/80 border-slate-700/40 text-slate-200 hover:text-white'
            }`}
            title={isMuted ? 'Unmute voice narration (M)' : 'Mute voice narration (M)'}
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-cyan-400" />}
          </button>

          <button
            onClick={() => setShowCaptions(!showCaptions)}
            className={`p-2.5 rounded-full border transition-all shadow-md active:scale-95 cursor-pointer ${
              showCaptions
                ? 'bg-cyan-950/60 border-cyan-500/50 text-cyan-300'
                : 'bg-slate-900/80 border-slate-700/40 text-slate-500'
            }`}
            title="Toggle subtitles"
          >
            <Captions className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
