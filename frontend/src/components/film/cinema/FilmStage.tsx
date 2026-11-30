import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FilmAssets, FilmPlan } from './types';
import { loadFilmAssets } from './brand';
import { renderFilmFrame } from './renderer';
import { preloadFootage } from './scenes';
import { W, H } from './core';
import { soundEngine } from '../core/soundEngine';
import { speechLevel } from '../../../mascot/lipSync';
import { setFilmTalk } from './eciUI';
import { SceneSpeech } from './speech';
import './fonts';

export interface FilmStageProps {
  plan: FilmPlan;
  sceneIdx: number;
  t: number; // seconds into the current scene
  durations: number[];
  /** spoken phrases per scene, so in-scene visuals land on the words that describe them */
  speech?: (SceneSpeech | undefined)[];
  playing: boolean;
  muted: boolean;
}

/**
 * Canvas stage for director-planned films. Draws the frame for (sceneIdx, t) on every update and fires the
 * plan's sound cues as the clock crosses them. Rendering is shared with the film lab and exporters.
 */
export const FilmStage: React.FC<FilmStageProps> = ({ plan, sceneIdx, t, durations, speech, playing, muted }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [assets, setAssets] = useState<FilmAssets | null>(null);
  const talkRef = useRef(0);
  const firedRef = useRef<{ scene: number; fired: Set<number> }>({ scene: -1, fired: new Set() });

  useEffect(() => {
    let alive = true;
    loadFilmAssets(plan).then((a) => alive && setAssets(a));
    return () => {
      alive = false;
    };
  }, [plan]);

  // footage plays only while the film plays; everything is released when the film is left
  useEffect(() => {
    assets?.footage?.setLive(playing);
  }, [assets, playing]);
  useEffect(() => () => assets?.footage?.dispose(), [assets]);
  useEffect(() => {
    const reel = assets?.footage;
    if (reel) preloadFootage(plan, assets!, sceneIdx);
  }, [assets, plan, sceneIdx]);

  // one music bed and one ambience for the whole film; pausing fades the same sources, leaving releases them
  useEffect(() => {
    if (playing) soundEngine.startFilm(plan.direction.music_mood, plan.direction.world);
    else soundEngine.pauseFilm();
  }, [playing, plan.direction.music_mood, plan.direction.world]);
  useEffect(() => () => soundEngine.stopFilm(0.6), []);

  useLayoutEffect(() => {
    const c = canvasRef.current;
    if (!c || !assets) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    // Neb's mouth follows the loudness of the narration that is audible at this moment (0 in pauses and when muted)
    const level = speechLevel(performance.now() / 1000);
    talkRef.current += (level - talkRef.current) * (level > talkRef.current ? 0.55 : 0.3);
    if (talkRef.current < 0.02) talkRef.current = 0;
    setFilmTalk(talkRef.current);
    c.dataset.talk = talkRef.current.toFixed(2); // observable lip-sync level (tests)
    c.dataset.timed = String(speech?.[sceneIdx]?.phrases.length ?? 0); // timed phrases this scene is drawn with (tests)
    try {
      renderFilmFrame(ctx, plan, assets, sceneIdx, t, { durations, speech });
    } catch (err) {
      // a drawing bug must never take the exhibition down: show a clean frame and log once per scene
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#0e0b0d';
      ctx.fillRect(0, 0, c.width, c.height);
      if ((window as any).__filmErr !== sceneIdx) {
        (window as any).__filmErr = sceneIdx;
        console.error('[FilmStage] render error', plan.scenes[sceneIdx]?.kind, err);
      }
    }
  }, [plan, assets, sceneIdx, t, durations, speech]);
  // halfway through a scene, draw the next one once off screen: its world, buffers and text layouts are built before
  // the cut, so the first frames of the next level are not slow (a slow frame there would delay its voice)
  const warmedRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    const next = sceneIdx + 1;
    if (!assets || next >= plan.scenes.length || warmedRef.current.has(next) || t < (durations[sceneIdx] || 10) * 0.5) return;
    warmedRef.current.add(next);
    const id = window.setTimeout(() => {
      try {
        const off = document.createElement('canvas');
        off.width = 480;
        off.height = 270;
        const g = off.getContext('2d');
        if (g) renderFilmFrame(g, plan, assets, next, 1.5, { durations, speech, post: false });
      } catch {
        /* warming is optional */
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [plan, assets, sceneIdx, t, durations, speech]);
  useEffect(() => () => setFilmTalk(null), []);

  // sound cues at fractions of the scene length
  useEffect(() => {
    const scene = plan.scenes[sceneIdx];
    if (!scene || !playing || muted) return;
    if (firedRef.current.scene !== sceneIdx) {
      // a scene that was skipped does not leave its effects ringing over the next one
      if (t < 0.2 && sceneIdx !== firedRef.current.scene + 1) soundEngine.stopCues(0.25);
      firedRef.current = { scene: sceneIdx, fired: new Set() };
    }
    const D = durations[sceneIdx] || scene.duration_hint || 10;
    (scene.cues || []).forEach((cue, i) => {
      if (!firedRef.current.fired.has(i) && t >= cue.at * D && t < cue.at * D + 1.5) {
        firedRef.current.fired.add(i);
        soundEngine.playCue(cue.type);
      }
    });
  }, [plan, sceneIdx, t, durations, playing, muted]);

  return (
    <div className="relative w-full h-full flex items-center justify-center" style={{ containerType: 'size' }}>
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="block rounded-xl shadow-2xl"
        // the largest 16:9 frame that fits, on a wide kiosk and on a narrow phone alike
        style={{ aspectRatio: '16 / 9', width: 'min(100cqw, calc(100cqh * 16 / 9))', height: 'auto', background: plan.direction.grade.bg }}
        aria-label={`${plan.company.name} ECI film, scene ${sceneIdx + 1}: ${plan.scenes[sceneIdx]?.title || ''}`}
      />
      {!assets && (
        <div className="absolute inset-0 flex items-center justify-center text-xs font-mono tracking-widest text-nebula-coolgrey">
          PREPARING FILM…
        </div>
      )}
    </div>
  );
};
