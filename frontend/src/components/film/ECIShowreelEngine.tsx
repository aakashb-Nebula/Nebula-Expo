import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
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
import { CustomerPresentationContent, FilmTimelineScene, VoiceClip } from '../../types/visitor';
import { voiceService } from '../../services/voiceService';
import { soundEngine } from './core/soundEngine';
import { getAdaptiveTheme, AdaptiveTheme } from './core/adaptiveTheme';
import { visitorApi } from '../../services/api';
import { globalAudioManager } from '../../services/globalAudioManager';
import { FilmStage, FilmDraw } from './cinema/FilmStage';
import { FilmPlan } from './cinema/types';
import { EVIDENCE_HUD } from './cinema/renderer';
import { FilmConductor, FilmFrame, ConductorScene } from './filmConductor';
import { SceneSpeech, phraseAt } from './cinema/speech';
import { assistantBus, FilmSceneInfo } from '../../assistant/assistantBus';
import type { FilmLink, FilmPosition } from '../../multiscreen/link';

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

/** The conductor's scene list for a film (one place: the multi-screen controller derives the shared stage lengths from
 *  exactly what the film will play). */
export function conductorScenes(scenes: FilmTimelineScene[], plan: FilmPlan | null, captionsOnly: boolean): ConductorScene[] {
  const planScenes = plan?.scenes;
  return scenes.map((sc, i) => {
    const tr = i > 0 ? planScenes?.[i - 1]?.transition_out : undefined;
    return {
      id: sc.scene_id,
      spoken: sc.spoken_text || sc.text,
      caption: sc.caption || sc.text,
      audioUrl: sc.audio_url || undefined,
      phrases: sc.phrases,
      estimate: Math.max(6, sc.duration || 10),
      transitionIn: tr && tr.type !== 'none' ? Math.max(0.3, tr.duration || 0.6) : 0,
      silent: captionsOnly,
    };
  });
}

export interface ECIShowreelEngineProps {
  presentation: CustomerPresentationContent;
  onProceedToEngagement: () => void;
  onProceedToQA: () => void;
  /** the final narration has finished and the end card has rested: called exactly once */
  onFilmComplete?: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  /** Explore Industries: no company badges, and the original NEBULA film stays one tap away */
  sector?: { onOriginal?: () => void };
  /** multi-screen exhibition: the shared clock places the film and some stages play on other screens */
  link?: FilmLink;
}

export const ECIShowreelEngine: React.FC<ECIShowreelEngineProps> = ({
  presentation,
  onProceedToEngagement,
  onProceedToQA,
  onFilmComplete,
  isMuted,
  onToggleMute,
  sector,
  link,
}) => {
  // Everything on screen is drawn from the conductor's frame: scene, scene time, narration time, state.
  const [frame, setFrame] = useState<FilmFrame | null>(null);
  const [showCaptions, setShowCaptions] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const conductorRef = useRef<FilmConductor | null>(null);
  // the canvas is drawn by the film clock directly; React re-renders only when what the page shows changes
  const drawRef = useRef<FilmDraw | null>(null);
  const uiKeyRef = useRef('');
  const onCompleteRef = useRef(onFilmComplete);
  onCompleteRef.current = onFilmComplete;
  const linkRef = useRef(link);
  linkRef.current = link;
  // the captions spoken by the exhibition narrator (Kokoro af_sarah), per scene; filled in while they are recorded
  const voiceRef = useRef<VoiceClip[][]>([]);
  const lagRef = useRef<{ key: string; lag: number }>({ key: '', lag: 0 });
  const pendRef = useRef('');
  // multi-screen: the shared position as last applied (stage, paused, and whether another screen plays it)
  const [linkPos, setLinkPos] = useState<{ p: FilmPosition | null; away: boolean } | null>(null);

  const currentSceneIdx = frame?.idx ?? 0;
  const filmCompleted = frame?.mode === 'done';
  const isPlaying = link ? !!linkPos?.p && !linkPos.p.paused : !!frame && !frame.paused && !filmCompleted;
  // the stage the presentation is at (multi-screen: the shared one, even while another screen plays it)
  const shownIdx = link && linkPos?.p ? linkPos.p.idx : frame?.idx ?? 0;
  const away = !!link && !!linkPos?.away;
  const isDisplay = !!link?.display;

  const containerRef = useRef<HTMLDivElement>(null);
  const whooshRef = useRef<number>(-1);
  const closeRef = useRef(false);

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

  // Director-planned film (variable length, canvas-rendered) when the backend supplied a plan
  const directorPlan: FilmPlan | null = useMemo(() => {
    const plan = (presentation.film_timeline as any)?.plan as FilmPlan | undefined;
    const tl = presentation.film_timeline?.scenes;
    if (plan?.scenes?.length && tl && tl.length === plan.scenes.length) return plan;
    return null;
  }, [presentation.film_timeline]);

  // The six-stage master presentation is captions and pictures only (no narration) and moves on by itself
  const captionsOnly = useMemo(
    () =>
      !!directorPlan &&
      (directorPlan as any).delivery === 'captions' &&
      (presentation.film_timeline?.scenes || []).every((s) => s.validation_status === 'CAPTIONS'),
    [directorPlan, presentation.film_timeline],
  );

  // Retrieve scenes from presentation.film_timeline
  const scenes: FilmTimelineScene[] = useMemo(() => {
    if (directorPlan && presentation.film_timeline?.scenes) {
      return presentation.film_timeline.scenes;
    }
    if (presentation.film_timeline?.scenes && presentation.film_timeline.scenes.length === 14) {
      return presentation.film_timeline.scenes;
    }
    return [
      { scene_number: 1, scene_id: 'SCENE-01-COMPANY', title: 'THE COMPANY', subtitle: 'The Operational World', duration: 11, text: `Welcome to ${companyName}. Across its operational world, the enterprise operates with verified precision at industrial scale.` },
      { scene_number: 2, scene_id: 'SCENE-02-MOTION', title: 'THE BUSINESS IN MOTION', subtitle: 'Operations at Scale', duration: 12, text: `Inside ${companyName}'s daily operations, workflows across specialized engineering run in continuous synchronization.` },
      { scene_number: 3, scene_id: 'SCENE-03-PAIN', title: 'THE PAIN POINT EMERGES', subtitle: 'The Critical Bottleneck', duration: 12, text: `Yet inside this operating environment, a critical bottleneck emerges: ${challengeTitle}. When operational variances occur, manual processes encounter friction.` },
      { scene_number: 4, scene_id: 'SCENE-04-CONSEQUENCE', title: 'THE OPERATIONAL CONSEQUENCE', subtitle: 'Compounding Friction', duration: 11, text: `Without unified intelligence, the consequence compounds: downstream operations pause, manual triage queues grow, and decisions lag behind physical reality.` },
      { scene_number: 5, scene_id: 'SCENE-05-ECI-ENTERS', title: 'ECI ENTERS', subtitle: 'The Connected Intelligence Layer', duration: 12, text: `This is where ECI enters. E C I, the Enterprise Chat Interface, is an organisation-internal AI workbench that weaves directly into existing systems.` },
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
  }, [presentation, companyName, challengeTitle, directorPlan]);


  useEffect(() => {
    soundEngine.setMuted(isMuted);
    globalAudioManager.setMuted(isMuted);
  }, [isMuted]);

  // Round 12: the caption-led presentation is spoken again by its original narrator. The clips arrive with the timeline
  // (usually all recorded already) or while it plays; the film's own clock places each one, so no timing changes.
  useEffect(() => {
    voiceRef.current = scenes.map((s) => (captionsOnly ? s.voice || [] : []));
    const sid = presentation.session_id;
    if (!captionsOnly || !sid || sector) return;
    let stop = false;
    let timer = 0;
    const pending = () => scenes.some((s) => s.voice_status === 'PENDING');
    const poll = async () => {
      try {
        const got = (await visitorApi.getFilmTimeline(sid)).scenes || [];
        got.forEach((g, i) => {
          if (g.voice && scenes[i]) {
            scenes[i].voice = g.voice;
            scenes[i].voice_status = g.voice_status;
            voiceRef.current[i] = g.voice;
          }
        });
      } catch {
        /* next poll */
      }
      if (!stop && pending()) timer = window.setTimeout(poll, 1500);
    };
    if (pending()) void poll();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [scenes, captionsOnly, presentation.session_id, !!sector]);

  // The film runs in the conductor (outside React): renders, caption changes and mute toggles never restart narration.
  useEffect(() => {
    const items = conductorScenes(scenes, directorPlan, captionsOnly);
    const sessionId = presentation.session_id;
    // the spoken captions: each line starts when it appears on screen and plays to its end. Never two at once (a new
    // line waits for the previous one's last syllable); nothing plays while paused, away on another screen, or after
    // this screen's part of a shared scene (the laptop hands Phase 1 to PC1 at 20 s and falls silent there).
    const loaded = new Set<number>();
    let endTimer = 0;
    const liveSince = new Map<number, number>(); // scene -> when it first played live on this screen (performance.now)
    const started = new Set<string>(); // voice keys already started on this screen
    const missed = new Set<string>(); // voice keys reported as not recorded in time
    const tag = `@${sessionId || ''}`; // voice keys: "<scene>|<line>@<session>"
    const prefetch = (i: number) => {
      for (const k of [i, i + 1]) {
        const clips = voiceRef.current[k];
        if (!clips || !clips.length || loaded.has(k) || clips.some((c) => !c.audio_url && !c.failed)) continue;
        loaded.add(k);
        clips.forEach((c) => c.audio_url && void soundEngine.loadVoice(c.audio_url));
      }
    };
    const voiceStep = (f: FilmFrame) => {
      if (!captionsOnly) return;
      const L = linkRef.current;
      const end = L?.endOf?.(f.idx) ?? Infinity;
      // a screen speaks only inside its own part of a shared scene (PC1's part of the first scene starts at 20 s)
      const begin = L?.startOf?.(f.idx) ?? 0;
      const live = !f.paused && !f.blocked && !f.waiting && f.mode !== 'done' && f.said !== null && f.t < end - 0.05 && f.t >= begin - 0.05 && (!L || L.isLocal(f.idx));
      const now = soundEngine.voiceNow();
      // Round 15: the scene this screen plays next is loaded while it waits (a display PC between visitors), so its
      // first line is in the browser when the scene begins
      prefetch(f.idx);
      // Round 15: a clip belongs to this visitor's session and this scene; anything else is stopped at once
      if (!live || (now && !(now.key.startsWith(`${f.idx}|`) && now.key.endsWith(tag)))) {
        if (now) soundEngine.stopVoice();
        if (!live) return;
      }
      // Final round: when this screen's scene has just gone live (a display's allocation, the laptop's introduction),
      // its first frames can stall while the shared clock runs on; the film is then placed ~2 s in. A line due in
      // those first seconds is still said from its first word (the delay is carried as lag and absorbed by the gaps
      // between the following lines), instead of being joined part-way with its opening words skipped.
      if (!liveSince.has(f.idx)) liveSince.set(f.idx, performance.now());
      const justLive = performance.now() - (liveSince.get(f.idx) as number) < 3000;
      const clips = voiceRef.current[f.idx] || [];
      const said = f.said as number;
      let ci = -1;
      for (let i = 0; i < clips.length && clips[i].start - 0.02 <= said; i++) ci = i;
      if (ci < 0) return;
      const c = clips[ci];
      const key = `${f.idx}|${ci}${tag}`;
      if (!c.audio_url) {
        // Final round: never silently: a line whose recording is not there when its caption arrives is reported once
        // (a later scene's line is recorded while the film plays; it should always be ready long before)
        if (said - c.start > 0.6 && !missed.has(key)) {
          missed.add(key);
          console.error(`[Film] narration line not recorded in time (${c.failed ? 'recording failed' : 'still recording'}); its caption is shown:`, c.text);
        }
        return;
      }
      const cur = soundEngine.voiceNow();
      if (cur && cur.key === key) {
        // a seek or a long stall: put the voice back where the picture is
        const lag = lagRef.current.key === key ? lagRef.current.lag : 0;
        const want = said - c.start - lag;
        if (Math.abs(cur.pos - want) > 1.5) {
          // the scene was placed forward just after it went live here: keep saying the line, carry the difference
          if (justLive && want - cur.pos < 3.2) lagRef.current = { key, lag: Math.max(0, said - c.start - cur.pos) };
          else soundEngine.playVoice(key, c.audio_url, Math.max(0, want));
        }
        return;
      }
      // the previous line is still being said (a long name): this line starts as soon as it ends, from its first word
      if (cur && cur.key === `${f.idx}|${ci - 1}${tag}` && cur.left < 4) {
        pendRef.current = key;
        return;
      }
      const off = said - c.start;
      // a line reached on time, or held back by the previous one, is said from its first word; one joined part-way
      // (a reload, a late screen, a resume) continues from where the picture is
      // Final round: a line whose recording arrived late (never started here) is still said whole, from its first word,
      // when it ends before the next line and before the scene does
      const room = Math.min((clips[ci + 1]?.start ?? Infinity) - said, f.D - f.t) - 0.1;
      const lateWhole = !started.has(key) && !!c.duration && c.duration <= room;
      const fresh = pendRef.current === key || off < 0.6 || (justLive && off < 3) || lateWhole;
      if (!fresh && c.duration && off >= c.duration - 0.1) return; // this line has already been said
      if (soundEngine.playVoice(key, c.audio_url, fresh ? 0 : off)) {
        lagRef.current = { key, lag: fresh ? Math.max(0, off) : 0 };
        pendRef.current = '';
        started.add(key);
        if (lateWhole && off >= 0.6) console.warn('[Film] narration line started late (its recording arrived late), said whole:', c.text);
      }
    };
    const conductor = new FilmConductor({
      scenes: items,
      poll:
        directorPlan && sessionId && !sector && !captionsOnly
          ? async () =>
              ((await visitorApi.getFilmTimeline(sessionId)).scenes || []).map((n) => ({
                audioUrl: n.audio_url || undefined,
                phrases: n.phrases,
                failed: n.validation_status === 'SYNTHESIS_ERROR',
              }))
          : undefined,
      onFrame: (f) => {
        drawRef.current?.(f.idx, f.t);
        voiceStep(f);
        // a caption-led film only needs React when the stage, its state or the caption line changes; a narrated film
        // highlights each spoken word, so it updates every frame
        let key = '';
        if (captionsOnly) {
          const ph = conductor.phrasesOf(f.idx);
          const said = f.said;
          let line = -1;
          if (said !== null) for (let i = 0; i < ph.length && ph[i].start - 0.12 <= said; i++) line = i;
          // Round 12: a stage's last caption clears with its content, before the gateway (exit → clear → tunnel)
          const showing = f.mode === 'speaking';
          key = [f.idx, f.mode === 'done' ? 'done' : '', f.paused, f.blocked, f.waiting, showing ? line : -1, conductor.isHeld(), conductor.isAuto()].join('|');
        }
        if (!captionsOnly || key !== uiKeyRef.current) {
          uiKeyRef.current = key;
          setFrame(f);
        }
        if (f.mode === 'tail' && f.D - f.t < 0.45 && whooshRef.current !== f.idx && f.idx < items.length - 1) {
          whooshRef.current = f.idx;
          soundEngine.cue('whoosh');
        }
        // the last word has been spoken: one closing chord under the final picture
        if (f.mode === 'tail' && f.idx === items.length - 1 && !closeRef.current) {
          closeRef.current = true;
          soundEngine.cue('close');
        }
      },
      onScene: (i) => {
        whooshRef.current = -1;
        closeRef.current = false;
        if (!directorPlan && i === 2) soundEngine.playImpact();
        else if (!directorPlan && i === 7) soundEngine.playLaserScan();
      },
      onComplete: () => {
        // Final round: the journey's last line is heard to its end (read from the audio clock) before what follows
        const finish = () => {
          soundEngine.stopAll();
          onCompleteRef.current?.();
        };
        const v = soundEngine.voiceNow();
        if (v && v.left > 0.05) endTimer = window.setTimeout(finish, Math.min(v.left, 10) * 1000 + 60);
        else finish();
      },
    });
    conductorRef.current = conductor;
    (window as any).__NEBULA_FILM__ = conductor;
    conductor.start(0);
    // Multi-screen: no stage moves on by itself here; the shared clock places the film (late joins and reloads continue
    // where the presentation is). While another screen has the stage, the film waits, paused, on the first frame of
    // this screen's next stage (so its first render has happened before it is shown).
    let sync = 0;
    let linkKey = '';
    if (linkRef.current) {
      conductor.setAuto(false);
      const apply = () => {
        const L = linkRef.current;
        if (!L) return;
        const p = L.position();
        const f = conductor.frame();
        const away = !p || !L.isLocal(p.idx);
        if (away) {
          let ahead = -1;
          for (let i = (p ? p.idx : -1) + 1; i < items.length; i++) if (L.isLocal(i)) { ahead = i; break; }
          const at = ahead >= 0 ? L.startOf?.(ahead) ?? 0 : 0;
          if (ahead >= 0 && (f.idx !== ahead || Math.abs(f.t - at) > 0.01)) conductor.seek(ahead, at);
          conductor.pause();
        } else if (p.paused) {
          if (f.idx !== p.idx || Math.abs(f.t - p.t) > 0.05) conductor.seek(p.idx, p.t);
          conductor.pause();
        } else {
          if (conductor.isPaused()) conductor.resume();
          if (f.idx !== p.idx || Math.abs(f.t - p.t) > 0.25) conductor.seek(p.idx, p.t);
        }
        const key = `${p ? p.idx : -1}|${p?.paused}|${away}`;
        if (key !== linkKey) {
          linkKey = key;
          setLinkPos({ p, away });
        }
      };
      apply();
      sync = window.setInterval(apply, 150);
    }
    return () => {
      window.clearInterval(sync);
      window.clearTimeout(endTimer);
      conductor.dispose();
      if (conductorRef.current === conductor) conductorRef.current = null;
      if ((window as any).__NEBULA_FILM__ === conductor) delete (window as any).__NEBULA_FILM__;
      soundEngine.stopAll();
    };
  }, [scenes, directorPlan, presentation.session_id, captionsOnly]);

  const togglePlay = useCallback(() => {
    const L = linkRef.current;
    if (L) {
      // multi-screen: pausing is the presentation's, on every screen at once
      const p = L.position();
      if (p?.paused) L.resume?.();
      else if (p) L.pause?.();
      return;
    }
    const c = conductorRef.current;
    if (!c) return;
    if (c.isPaused()) c.resume();
    else c.pause();
  }, []);
  // keyboard and voice cannot move a caption-led film (the six stages progress by themselves)
  const nextScene = useCallback(() => {
    if (!captionsOnly) conductorRef.current?.next();
  }, [captionsOnly]);
  const prevScene = useCallback(() => {
    if (!captionsOnly) conductorRef.current?.prev();
  }, [captionsOnly]);
  // Autoplay was refused: the visitor's next tap anywhere starts the voice.
  useEffect(() => {
    if (!frame?.blocked) return;
    const go = () => conductorRef.current?.resume();
    window.addEventListener('pointerdown', go, { once: true });
    return () => window.removeEventListener('pointerdown', go);
  }, [frame?.blocked]);

  // Expose headless frame renderer hook to window for test scripts & MP4 exporter
  const [still, setStill] = useState<{ idx: number; p: number } | null>(null);
  useEffect(() => {
    (window as any).__NEBULA_RENDER_FRAME__ = (sceneIdx: number, prog: number) => {
      conductorRef.current?.pause();
      setStill({ idx: sceneIdx, p: prog });
    };
    return () => {
      delete (window as any).__NEBULA_RENDER_FRAME__;
    };
  }, []);

  // Keyboard navigation shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === 'Space') {
        // a hidden staff shortcut on the single-screen kiosk only; in the exhibition only the admin and phones pause
        e.preventDefault();
        if (!linkRef.current) togglePlay();
      } else if (e.code === 'ArrowRight') {
        nextScene();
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
  }, [nextScene, prevScene, togglePlay, onToggleMute]);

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
    voiceService.stop();
    conductorRef.current?.goto(0);
  };

  // ---- Neb: register the film's real controls and report the current scene ----
  const sceneInfo = useCallback(
    (idx: number): FilmSceneInfo | null => {
      const s = scenes[idx];
      if (!s) return null;
      const ps = directorPlan?.scenes?.[idx] as any;
      return {
        index: idx,
        total: scenes.length,
        title: ps?.title || s.title,
        subtitle: ps?.subtitle || s.subtitle,
        text: ps?.narration || s.text,
        evidence: ps?.evidence_level ? EVIDENCE_HUD[ps.evidence_level]?.[0] || undefined : undefined,
        kind: ps?.kind,
      };
    },
    [scenes, directorPlan],
  );
  const filmLive = useRef({ isPlaying, currentSceneIdx, handleRestart, sceneInfo, nextScene, prevScene, captionsOnly });
  filmLive.current = { isPlaying, currentSceneIdx, handleRestart, sceneInfo, nextScene, prevScene, captionsOnly };
  useEffect(() => {
    assistantBus.registerFilm({
      play: () => conductorRef.current?.resume(),
      pause: () => conductorRef.current?.pause(),
      next: () => filmLive.current.nextScene(),
      prev: () => filmLive.current.prevScene(),
      restart: () => filmLive.current.handleRestart(),
      goto: (i: number) => {
        if (!filmLive.current.captionsOnly) conductorRef.current?.goto(i);
      },
      isPlaying: () => filmLive.current.isPlaying,
      current: () => filmLive.current.sceneInfo(filmLive.current.currentSceneIdx),
    });
    return () => assistantBus.registerFilm(null);
  }, [scenes.length]);
  useEffect(() => {
    const info = sceneInfo(currentSceneIdx);
    if (info) assistantBus.emit({ type: 'film-scene', scene: info });
  }, [currentSceneIdx, sceneInfo]);
  useEffect(() => {
    assistantBus.emit({ type: 'film-state', playing: isPlaying, completed: filmCompleted });
  }, [isPlaying, filmCompleted]);

  const rawDomain = presentation.selected_domain;
  const normalizedDomainId =
    typeof rawDomain === 'object' && rawDomain !== null
      ? (rawDomain as any).id || (rawDomain as any).name || ''
      : String(rawDomain || '');

  const theme: AdaptiveTheme = useMemo(() => {
    return getAdaptiveTheme(
      companyName,
      normalizedDomainId,
      presentation.storyline,
      isVerified
    );
  }, [companyName, normalizedDomainId, presentation.storyline, isVerified]);

  const conductor = conductorRef.current;
  const viewIdx = still?.idx ?? currentSceneIdx;
  const viewScene = scenes[viewIdx] || scenes[0];
  const activeDuration = conductor?.durationOf(viewIdx) ?? Math.max(8, viewScene.duration || 12);
  const sceneTime = still ? still.p * activeDuration : frame?.t ?? 0;

  // Scene lengths and spoken phrases for the canvas (stable between frames)
  const measured = scenes.map((_, i) => (conductor ? conductor.durationOf(i).toFixed(2) : '8')).join('|');
  const filmDurations = useMemo(() => measured.split('|').map(Number), [measured]);
  // Keyed on the phrases themselves: cached narration arrives without changing any scene length.
  const phraseKey = scenes.map((_, i) => conductor?.phrasesOf(i).length ?? 0).join('|');
  const filmSpeech: SceneSpeech[] = useMemo(
    () => scenes.map((_, i) => ({ lead: conductor?.leadOf(i) ?? 0.7, phrases: conductor?.phrasesOf(i) ?? [] })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scenes, conductor, measured, phraseKey],
  );

  // Caption: the phrase being spoken now, from the voice model's own word times
  const phrases = conductor?.phrasesOf(currentSceneIdx) ?? [];
  const said = frame?.said ?? null;
  const phrase = said !== null && phrases.length ? phraseAt(phrases, said) : null;
  const captionOn = showCaptions && !still && !away && !!frame && (frame.mode === 'speaking' || (!captionsOnly && frame.mode === 'tail' && sceneTime < activeDuration - 0.3));

  const commonSceneProps = {
    progress: Math.min(1, sceneTime / Math.max(0.1, activeDuration)),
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
      className={`relative w-full ${isDisplay ? 'h-screen' : 'h-[calc(100vh-65px)]'} bg-[#0e0b0d] text-white flex flex-col justify-between overflow-hidden select-none`}
    >
      {/* Top Cinema HUD Bar */}
      <div className={`relative z-30 w-full px-6 py-4 flex items-center justify-between pointer-events-auto bg-gradient-to-b from-[#0e0b0d] to-transparent ${isDisplay ? 'hidden' : ''}`}>
        <div className="flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full bg-nebula-sage animate-ping" />
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-widest font-mono text-nebula-sage font-bold">
              {sector ? 'Industry film ·' : 'ECI Product Showreel ·'}
            </span>
            <span className="text-sm font-bold text-white tracking-wide">{companyName}</span>
            {sector ? null : isVerified ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-nebula-sage bg-nebula-teal-dark/60 border border-nebula-teal/40 px-2 py-0.5 rounded-full">
                <ShieldCheck className="w-3 h-3" />
                Verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-nebula-blush bg-nebula-plum/60 border border-nebula-crimson/40 px-2 py-0.5 rounded-full">
                <AlertCircle className="w-3 h-3" />
                Illustrative
              </span>
            )}
          </div>
        </div>

        {/* Center / Autoplay blocked prompt */}
        {frame?.blocked && (
          <button
            onClick={() => conductorRef.current?.resume()}
            className="flex items-center gap-2 px-3 py-1 rounded-full bg-nebula-sage/20 border border-nebula-sage/60 text-nebula-sage text-xs font-mono cursor-pointer shadow-lg shadow-nebula-sage/30"
          >
            <Volume2 className="w-3.5 h-3.5 text-nebula-sage" />
            <span>Click to Enable Voice Narration</span>
          </button>
        )}

        {/* Right: back to all industries (browsing films only; a visitor's own film has no skip) and full screen */}
        <div className="flex items-center gap-3">
          {sector?.onOriginal && (
            <button
              onClick={sector.onOriginal}
              className="px-3 py-1.5 rounded-lg bg-nebula-surface-900/80 border border-nebula-surface-700/40 text-xs font-medium text-nebula-coolgrey hover:text-white transition-colors cursor-pointer"
            >
              Original NEBULA animation
            </button>
          )}
          <button
            onClick={onProceedToEngagement}
            className={`${link || (!sector && captionsOnly) ? '!hidden ' : ''}flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-nebula-teal-dark/70 hover:bg-nebula-teal-dark/80 border border-nebula-sage/30 text-xs font-medium text-nebula-sage hover:text-white transition-all shadow-md cursor-pointer`}
          >
            <span>{sector ? 'All industries' : 'Explore Solutions'}</span>
            <ArrowRight className="w-3.5 h-3.5 text-nebula-sage" />
          </button>
          <button
            onClick={toggleFullscreen}
            className="p-1.5 rounded-lg bg-nebula-surface-900/80 hover:bg-nebula-surface-700 text-nebula-coolgrey hover:text-white border border-nebula-surface-700/40 transition-colors cursor-pointer"
            title="Toggle Fullscreen (F)"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main 1920x1080 Stage Viewport */}
      <div className={`relative z-20 flex-1 w-full ${isDisplay ? '' : 'max-w-[1800px] px-2 sm:px-6'} mx-auto flex flex-col justify-center items-center overflow-hidden`}>
        {directorPlan && (
          <div className={`contents ${away ? '[&>*]:invisible' : ''}`}>
            <FilmStage
              plan={directorPlan}
              drawRef={drawRef}
              sceneIdx={viewIdx}
              t={sceneTime}
              durations={filmDurations}
              speech={filmSpeech}
              playing={isPlaying && !filmCompleted && !away}
              muted={isMuted}
            />
          </div>
        )}
        {away && link?.awayView && (
          <div className="absolute inset-0 z-10 flex items-center justify-center" data-testid="film-away">
            {link.awayView(linkPos?.p ?? null)}
          </div>
        )}
        {!directorPlan && viewIdx === 0 && <Scene01_CompanyEstablishing {...commonSceneProps} />}
        {!directorPlan && viewIdx === 1 && <Scene02_OperationalWorld {...commonSceneProps} />}
        {!directorPlan && viewIdx === 2 && <Scene03_PainPoint {...commonSceneProps} />}
        {!directorPlan && viewIdx === 3 && <Scene04_FrictionConsequence {...commonSceneProps} />}
        {!directorPlan && viewIdx === 4 && <Scene05_ECIWorkspace {...commonSceneProps} />}
        {!directorPlan && viewIdx === 5 && <Scene06_Phase0_Diagnostic {...commonSceneProps} />}
        {!directorPlan && viewIdx === 6 && <Scene07_Phase1_Foundation {...commonSceneProps} />}
        {!directorPlan && viewIdx === 7 && <Scene08_Phase2_Knowledge {...commonSceneProps} />}
        {!directorPlan && viewIdx === 8 && <Scene09_Phase3_Assistants {...commonSceneProps} />}
        {!directorPlan && viewIdx === 9 && <Scene10_Phase4_Agents {...commonSceneProps} />}
        {!directorPlan && viewIdx === 10 && <Scene11_Phase5_Operations {...commonSceneProps} />}
        {!directorPlan && viewIdx === 11 && <Scene12_Phase6_Simulation {...commonSceneProps} />}
        {!directorPlan && viewIdx === 12 && <Scene13_Transformation {...commonSceneProps} />}
        {!directorPlan && viewIdx === 13 && (
          <Scene14_FinalReveal
            {...commonSceneProps}
            onProceedToEngagement={onProceedToEngagement}
          />
        )}
      </div>

      {/* Bottom Subtitles & Timeline Controls */}
      <div className="relative z-30 w-full max-w-5xl mx-auto px-6 pb-5 pt-1 flex flex-col items-center gap-3">
        {/* Captions: the phrase being spoken, highlighted word by word when the word times are exact */}
        {/* A fixed height (two caption lines), whatever the caption says: the film above takes the remaining height,
            so a caption that wraps (or the film's mode arriving) must never resize the film's frame */}
        <div className="w-full h-[5.75rem] sm:h-[6.75rem] shrink-0 flex items-center justify-center overflow-hidden" aria-live="off" data-testid="film-caption-box">
          {frame?.waiting && !still ? (
            <p className="text-xs font-mono tracking-widest uppercase text-nebula-coolgrey" data-testid="film-waiting">
              Preparing the narration
            </p>
          ) : (
            captionOn &&
            (phrase || frame?.liveCaption) && (
              <div className={`max-w-full text-center rounded-xl bg-black/75 backdrop-blur-md border border-nebula-sage/20 shadow-xl ${captionsOnly ? 'px-8 py-3' : 'px-6 py-2'}`}>
                <p
                  className={`font-medium leading-relaxed tracking-wide text-nebula-warmgrey ${captionsOnly ? 'text-lg sm:text-2xl' : 'text-sm sm:text-base'}`}
                  style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
                  data-testid="film-caption"
                  data-said={said?.toFixed(2)}
                >
                  {phrase
                    ? phrase.exact
                      ? phrase.words.map((w, i) => (
                          <span key={i} className={said! >= w.s - 0.02 ? (said! < w.e + 0.04 ? 'text-nebula-blush' : 'text-white') : 'text-nebula-coolgrey'}>
                            {w.t}
                            {i < phrase.words.length - 1 ? ' ' : ''}
                          </span>
                        ))
                      : <span className="text-white">{phrase.text}</span>
                    : <span className="text-white">{frame?.liveCaption}</span>}
                </p>
              </div>
            )
          )}
        </div>

        {/* 14-Scene Scrub Dots */}
        <div className={`flex items-center justify-center gap-1.5 sm:gap-2 w-full ${isDisplay ? 'hidden' : ''}`}>
          {scenes.map((s, idx) => (
            <button
              key={s.scene_id || idx}
              onClick={() => {
                if (captionsOnly) return; // the stages progress by themselves
                setStill(null);
                conductorRef.current?.goto(idx);
              }}
              disabled={captionsOnly}
              className={`group flex flex-col items-center focus:outline-none ${captionsOnly ? 'cursor-default' : 'cursor-pointer'}`}
              title={captionsOnly ? `Stage ${idx + 1} of ${scenes.length}: ${s.title}` : `Scene ${idx + 1}: ${s.title}`}
            >
              <div
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === shownIdx
                    ? 'w-8 sm:w-12 bg-gradient-to-r from-nebula-sage via-nebula-sage to-nebula-sage shadow-md shadow-nebula-sage/50'
                    : idx < shownIdx
                    ? 'w-2 sm:w-3.5 bg-nebula-teal/60'
                    : 'w-1.5 sm:w-2 bg-nebula-surface-700'
                }`}
              />
            </button>
          ))}
        </div>

        {/* Sound and subtitles only: visitors never get playback controls (no Previous / Pause / Restart / Next);
            the presentation moves on by itself, and staff manage it from the admin screen and their phones */}
        <div className={`flex items-center justify-center gap-4 text-nebula-coolgrey pt-1 ${isDisplay ? 'hidden' : ''}`} data-testid="film-visitor-controls">
          <button
            onClick={onToggleMute}
            className={`p-2.5 rounded-full border transition-all shadow-md active:scale-95 cursor-pointer ${
              isMuted
                ? 'bg-nebula-plum/50 border-nebula-crimson/60 text-nebula-blush'
                : 'bg-nebula-surface-900/80 border-nebula-surface-700/40 text-nebula-warmgrey hover:text-white'
            }`}
            title={captionsOnly ? (isMuted ? 'Unmute sound (M)' : 'Mute sound (M)') : isMuted ? 'Unmute voice narration (M)' : 'Mute voice narration (M)'}
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-nebula-sage" />}
          </button>

          <button
            onClick={() => setShowCaptions(!showCaptions)}
            className={`p-2.5 rounded-full border transition-all shadow-md active:scale-95 cursor-pointer ${
              showCaptions
                ? 'bg-nebula-teal-dark/60 border-nebula-sage/50 text-nebula-sage'
                : 'bg-nebula-surface-900/80 border-nebula-surface-700/40 text-nebula-slate'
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
