/**
 * Tunnel screens (PC1-PC6 = robots M1-M6): the link to the tunnel show controller.
 *
 * The display window connects through the app's own origin (/tunnel/ws, proxied by Vite to the show controller), says
 * which screen it is, and then only follows orders: GAME (show the ball game), VIDEO (show the phase film: `hold` while
 * the monitor comes down, `play` once it is down) or LOGO (robot out of the game). The ball position arrives about 60
 * times a second and is kept in a ref, so it never re-renders React; only a change of mode does.
 *
 * Without a show controller (not running, not reachable) the page behaves exactly as before.
 */
import { useEffect, useRef, useState, type MutableRefObject } from 'react';

export type TunnelMode = 'GAME' | 'VIDEO' | 'LOGO' | 'IDLE';

/** the two company dances of the five-robot sequence (the controller's settings.json "showMode": "sequence") */
export type SequenceCompany = 'nebula' | 'effica';

/** the word the screens spell: effica while the ball travels towards M6, nebula on its way back */
export type TunnelWord = 'effica' | 'nebula';

export interface TunnelBall {
  /** metres from the screen's centre, right positive */
  x: number;
  /** metres from the screen's bottom edge to the ball's centre */
  y: number;
  /** rolling angle, radians */
  spin: number;
}

export interface TunnelScreenState {
  mode: TunnelMode;
  video?: 'hold' | 'play';
  balls: TunnelBall[];
  /** the edge the ball is about to leave by (a soft glow there) */
  glow: 'LEFT' | 'RIGHT' | null;
  /** the word this screen's letters belong to (each screen shows its own letters of it) */
  word?: TunnelWord | null;
  // ---- the five-robot sequence only ----
  /** Robo number (1..5) = the phase this monitor plays in Operation 1 */
  robo?: number | null;
  phase?: number | null;
  /** VIDEO: the phase video (an app path: .mp4 / .webm file, or a phase deck .html) */
  src?: string;
  /** VIDEO play: seconds into the video when the frame was made */
  vt?: number;
  /** VIDEO: counts the presentations; the "video over" message names it */
  play?: number;
  /** VIDEO without a file: how long the phase lasts */
  len?: number;
  /** LOGO: the company whose dance the robot performs, and its logo image ("" = built-in) */
  company?: SequenceCompany;
  logo?: string;
  /** IDLE: standby | transition | fault | estop | offline */
  state?: string;
}

export interface TunnelFrame {
  /** the real screen size and ball radius, metres */
  geo: { w: number; h: number; r: number };
  screen: TunnelScreenState;
  /** performance.now() when it arrived */
  at: number;
  /** the controller's own clock (seconds) when it was made: used to draw the ball smoothly between frames */
  t: number;
  /** 'logo': every monitor is up, only the effica / nebula animation plays (no ball); 'game': the ball game;
   * 'sequence': the five-robot sequence (phase videos and company logos, no ball);
   * 'visitor': the visitor flow (the robots dance with their company logo; in the cabin the visitor's own phase) */
  show: 'logo' | 'game' | 'sequence' | 'visitor';
  /** sequence: paired screens re-align their video when further apart than this (seconds) */
  tol?: number;
}

/** how many recent frames are kept (about 0.3 s): enough to draw between them and to draw the ball's trail */
export const FRAME_BUFFER = 20;

/**
 * The monitors face the visitors from the other side of the robots, so the visitor's left is the robot's right: the
 * ball is drawn mirrored (its position, its roll and the edge glow), so it rolls the way the monitor really tilts and
 * leaves towards the screen it really goes to. Only the ball: the letters stay readable. `?mirror=0` in a display's
 * URL draws it the old way (monitors facing the robots' side).
 */
export const MIRRORED = typeof window === 'undefined' || new URLSearchParams(window.location.search).get('mirror') !== '0';

export function mirrorScreen(s: TunnelScreenState): TunnelScreenState {
  return {
    ...s,
    balls: (s.balls || []).map((b) => ({ x: -b.x, y: b.y, spin: -b.spin })),
    glow: s.glow === 'LEFT' ? 'RIGHT' : s.glow === 'RIGHT' ? 'LEFT' : s.glow,
  };
}

export interface TunnelLink {
  /** the robot this window shows (M1..M6) */
  screen: string | null;
  /** connected and the controller accepted this screen */
  live: boolean;
  mode: TunnelMode | null;
  video: 'hold' | 'play' | null;
  frame: MutableRefObject<TunnelFrame | null>;
  /** the last frames, oldest first */
  frames: MutableRefObject<TunnelFrame[]>;
  /** which show the controller runs */
  show: TunnelFrame['show'] | null;
  /** this screen's state without the ball (changes re-render: mode, video, company, presentation) */
  info: TunnelScreenState | null;
  /** send a message to the controller (sequence: the end of a phase video) */
  send: (msg: Record<string, unknown>) => void;
}

/** @param screen the robot this window shows (M1..M5), or null for a screen outside the tunnel */
export function useTunnel(screen: string | null): TunnelLink {
  const frame = useRef<TunnelFrame | null>(null);
  const frames = useRef<TunnelFrame[]>([]);
  const [live, setLive] = useState(false);
  const [mode, setMode] = useState<TunnelMode | null>(null);
  const [video, setVideo] = useState<'hold' | 'play' | null>(null);
  const [show, setShow] = useState<TunnelFrame['show'] | null>(null);
  const [info, setInfo] = useState<TunnelScreenState | null>(null);
  const sockRef = useRef<WebSocket | null>(null);
  const sendRef = useRef((msg: Record<string, unknown>) => {
    const s = sockRef.current;
    if (s && s.readyState === WebSocket.OPEN) s.send(JSON.stringify(msg));
  });

  useEffect(() => {
    if (!screen) return;
    let ws: WebSocket | null = null;
    let retry = 500;
    let timer = 0;
    let gone = false;
    let cur: { mode: TunnelMode | null; video: 'hold' | 'play' | null } = { mode: null, video: null };
    let curShow: TunnelFrame['show'] | null = null;
    let curKey = '';

    const reset = () => {
      frame.current = null;
      frames.current = [];
      cur = { mode: null, video: null };
      curShow = null;
      curKey = '';
      setLive(false);
      setMode(null);
      setVideo(null);
      setShow(null);
      setInfo(null);
    };

    const open = () => {
      if (gone) return;
      const url = `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/tunnel/ws`;
      const sock = new WebSocket(url);
      ws = sock;
      sockRef.current = sock;
      sock.onopen = () => {
        retry = 500;
        sock.send(JSON.stringify({ type: 'hello', role: 'screen', screens: [screen] }));
      };
      sock.onmessage = (e) => {
        let m: { type?: string; screens?: unknown; geo?: TunnelFrame['geo']; t?: number; show?: string; tol?: number };
        try {
          m = JSON.parse(String(e.data));
        } catch {
          return;
        }
        if (m.type === 'welcome') {
          setLive(Array.isArray(m.screens) && m.screens.includes(screen));
        } else if (m.type === 'frame' && m.geo && m.screens && typeof m.screens === 'object') {
          const raw = (m.screens as Record<string, TunnelScreenState>)[screen];
          if (!raw) return;
          const s = MIRRORED ? mirrorScreen(raw) : raw;
          const f: TunnelFrame = {
            geo: m.geo, screen: s, at: performance.now(), t: typeof m.t === 'number' ? m.t : performance.now() / 1000,
            show: m.show === 'logo' ? 'logo' : m.show === 'sequence' ? 'sequence' : m.show === 'visitor' ? 'visitor' : 'game',
            tol: typeof m.tol === 'number' ? m.tol : undefined,
          };
          if (f.show !== curShow) {
            curShow = f.show;
            setShow(f.show);
          }
          // the sequence's screen state, without the clock: a change re-renders (a new video, logo, state)
          const key = JSON.stringify([s.mode, s.video, s.src, s.play, s.company, s.logo, s.state, s.phase]);
          if (key !== curKey) {
            curKey = key;
            setInfo({ ...s, balls: [] });
          }
          const buf = frames.current;
          if (buf.length && f.t <= buf[buf.length - 1].t) buf.length = 0; // the controller restarted: start again
          buf.push(f);
          if (buf.length > FRAME_BUFFER) buf.splice(0, buf.length - FRAME_BUFFER);
          frame.current = f;
          const v = s.mode === 'VIDEO' ? s.video ?? 'play' : null;
          if (s.mode !== cur.mode || v !== cur.video) {
            cur = { mode: s.mode, video: v };
            setMode(s.mode);
            setVideo(v);
          }
        }
      };
      sock.onclose = () => {
        if (ws === sock) ws = null;
        if (sockRef.current === sock) sockRef.current = null;
        reset();
        if (gone) return;
        timer = window.setTimeout(open, retry);
        retry = Math.min(4000, retry * 2);
      };
      sock.onerror = () => sock.close();
    };

    open();
    return () => {
      gone = true;
      window.clearTimeout(timer);
      ws?.close();
      reset();
    };
  }, [screen]);

  return { screen, live: live && mode !== null, mode, video, frame, frames, show, info, send: sendRef.current };
}
