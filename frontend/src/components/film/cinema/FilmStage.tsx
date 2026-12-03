import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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

/** draws the frame for (scene, scene time) straight away, without a React render (the film's clock calls it) */
export type FilmDraw = (sceneIdx: number, t: number) => void;

export interface FilmStageProps {
  plan: FilmPlan;
  sceneIdx: number;
  t: number; // seconds into the current scene
  durations: number[];
  /** spoken phrases per scene, so in-scene visuals land on the words that describe them */
  speech?: (SceneSpeech | undefined)[];
  playing: boolean;
  muted: boolean;
  /** filled with this stage's draw function, so the film clock can draw every frame without re-rendering React */
  drawRef?: React.MutableRefObject<FilmDraw | null>;
}

/**
 * Canvas stage for director-planned films. Draws the frame for (sceneIdx, t) and fires the plan's sound cues as the
 * clock crosses them. Rendering is shared with the film lab and exporters.
 *
 * Performance: the canvas holds only as many pixels as it shows (its displayed size × device pixel ratio, at most
 * 1920 × 1080); the renderer scales its 1920 × 1080 design space to it. While the film plays, the conductor calls
 * `drawRef` every frame; React re-renders only when the scene or the film's state changes.
 */
export const FilmStage: React.FC<FilmStageProps> = ({ plan, sceneIdx, t, durations, speech, playing, muted, drawRef }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [assets, setAssets] = useState<FilmAssets | null>(null);
  const talkRef = useRef(0);
  const firedRef = useRef<{ scene: number; fired: Set<number> }>({ scene: -1, fired: new Set() });
  const warmedRef = useRef<Set<number>>(new Set());
  const lastRef = useRef<{ idx: number; t: number }>({ idx: sceneIdx, t });
  // the latest props, read by the imperative draw
  const live = useRef({ plan, assets, durations, speech, playing, muted });
  live.current = { plan, assets, durations, speech, playing, muted };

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

  /** sound cues at fractions of the scene length (once each, only while playing) */
  const cues = (idx: number, tt: number) => {
    const { plan: p, durations: ds, playing: on, muted: off } = live.current;
    const scene = p.scenes[idx];
    if (!scene || !on || off) return;
    if (firedRef.current.scene !== idx) {
      // a scene that was skipped does not leave its effects ringing over the next one
      if (tt < 0.2 && idx !== firedRef.current.scene + 1) soundEngine.stopCues(0.25);
      firedRef.current = { scene: idx, fired: new Set() };
    }
    const D = ds[idx] || scene.duration_hint || 10;
    (scene.cues || []).forEach((cue, i) => {
      if (!firedRef.current.fired.has(i) && tt >= cue.at * D && tt < cue.at * D + 1.5) {
        firedRef.current.fired.add(i);
        soundEngine.playCue(cue.type);
      }
    });
  };

  /** halfway through a scene, draw the next one once off screen: its world and text layouts are built before the cut */
  const warm = (idx: number, tt: number) => {
    const { plan: p, assets: a, durations: ds, speech: sp } = live.current;
    const next = idx + 1;
    if (!a || next >= p.scenes.length || warmedRef.current.has(next) || tt < (ds[idx] || 10) * 0.5) return;
    warmedRef.current.add(next);
    window.setTimeout(() => {
      try {
        const off = document.createElement('canvas');
        off.width = 480;
        off.height = 270;
        const g = off.getContext('2d');
        if (g) renderFilmFrame(g, p, a, next, 1.5, { durations: ds, speech: sp, post: false });
      } catch {
        /* warming is optional */
      }
    }, 0);
  };

  const draw = useCallback<FilmDraw>((idx, tt) => {
    lastRef.current = { idx, t: tt };
    const c = canvasRef.current;
    const { plan: p, assets: a, durations: ds, speech: sp } = live.current;
    if (!c || !a) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    // Neb's mouth follows the loudness of any narration audible now (0 in a caption-only film)
    const level = speechLevel(performance.now() / 1000);
    talkRef.current += (level - talkRef.current) * (level > talkRef.current ? 0.55 : 0.3);
    if (talkRef.current < 0.02) talkRef.current = 0;
    setFilmTalk(talkRef.current);
    c.dataset.talk = talkRef.current.toFixed(2); // observable lip-sync level (tests)
    try {
      renderFilmFrame(ctx, p, a, idx, tt, { durations: ds, speech: sp });
    } catch (err) {
      // a drawing bug must never take the exhibition down: show a clean frame and log once per scene
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#0e0b0d';
      ctx.fillRect(0, 0, c.width, c.height);
      if ((window as any).__filmErr !== idx) {
        (window as any).__filmErr = idx;
        console.error('[FilmStage] render error', p.scenes[idx]?.kind, err);
      }
    }
    cues(idx, tt);
    warm(idx, tt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!drawRef) return;
    drawRef.current = draw;
    return () => {
      if (drawRef.current === draw) drawRef.current = null;
    };
  }, [drawRef, draw]);

  // React-driven draws: a still frame, a scene change, a pause, assets arriving
  useLayoutEffect(() => {
    const c = canvasRef.current;
    if (c) {
      c.dataset.timed = String(speech?.[sceneIdx]?.phrases.length ?? 0); // timed phrases this scene is drawn with (tests)
    }
    draw(sceneIdx, t);
  }, [plan, assets, sceneIdx, t, durations, speech, draw]);
  useEffect(() => () => setFilmTalk(null), []);

  // only as many pixels as are shown: the displayed size × device pixel ratio, never more than the 1920 design frame
  useEffect(() => {
    const box = boxRef.current;
    const c = canvasRef.current;
    if (!box || !c) return;
    const fit = () => {
      const r = c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(320, Math.min(W, Math.round(r.width * dpr)));
      const h = Math.round((w * H) / W);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
        draw(lastRef.current.idx, lastRef.current.t);
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [draw, assets]);

  return (
    <div ref={boxRef} className="relative w-full h-full flex items-center justify-center" style={{ containerType: 'size' }}>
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
