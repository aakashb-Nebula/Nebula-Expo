/**
 * Exhibition client: one WebSocket to the backend's session manager (through the page's own origin, so a display PC or
 * phone opened at http://<laptop-ip>:5173 reaches the laptop's backend, never its own localhost).
 *
 * - Reconnects by itself (backoff up to 4 s); every (re)connection receives the full current state, so a reloaded or
 *   reconnected page continues where every visitor is instead of restarting anything.
 * - Aligns its clock to the server's with ping / pong (the sample with the shortest round trip wins), so every screen
 *   computes the same film position from each visitor's own clock.
 * - Rejects stale or duplicate events: a snapshot is applied only if its sequence number is newer than the last one.
 * - Commands carry the visitor's session id; an employee's page also sends its employee id (X-Nebula-Employee), and
 *   the server decides what that employee may do.
 */
import { useEffect, useMemo, useState } from 'react';
import { backendApiUrl, backendWsOrigin } from '../services/backendUrl';
import type { FilmPosition } from './link';

export type SessionState =
  | 'QUEUED'
  | 'INTRO_PLAYING'
  | 'WAITING'
  | 'PRESENTING'
  | 'PAUSED'
  | 'FEEDBACK'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'INTERRUPTED';

export interface VisitorSession {
  session_id: string;
  company_id: string | null;
  company_name: string;
  logo_url: string | null;
  verified: boolean;
  template: { sector_id?: string; subsector?: string; name?: string; classification?: string };
  state: SessionState;
  segment: 'intro' | 'station' | null;
  /** the station (1 = PC1 / Phase 1 ... 6 = PC6 / Phase 6) this visitor holds, if any */
  station: number | null;
  /** the station it waits for (WAITING), if any */
  want: number | null;
  /** its place in the line it waits in (for the laptop or for `want`) */
  queue_position: number | null;
  waiting_for_phase: number | null;
  /** seconds left in its current phase (on the laptop or its station) */
  remaining: number | null;
  station_started_at: number | null;
  history: { type: string; at: number; station: number | null; seq: number }[];
  explain: boolean;
  employee_id: string | null;
  employee_name: string | null;
  queue_pos: number;
  durations: number[] | null;
  base: number;
  started_at: number | null;
  paused_at: number | null;
  paused_total: number;
  frozen_t: number;
  stage: number | null;
  stage_t: number;
  film_t: number;
  total: number | null;
  stage_title: string | null;
  generation: number | null;
  feedback: 'none' | 'pending' | 'submitted' | 'closed' | 'contact';
  source: string;
  created_at: number;
  intro_started_at: number | null;
  intro_done_at: number | null;
  display_started_at: number | null;
  feedback_at: number | null;
  completed_at: number | null;
  cancelled_at: number | null;
  ended_reason: string | null;
  interrupted_from: string | null;
  /** tunnel stations (PC1-PC5, robot-held monitors): up = waiting for the team member's Bring down; lowering = the
   *  robot is bringing the monitor down (the film waits on its first frame); down = the film is playing */
  robot?: 'up' | 'lowering' | 'down' | null;
}

export type StationState = 'AVAILABLE' | 'PLAYING' | 'PAUSED' | 'COMPLETED' | 'FEEDBACK' | 'OFFLINE';

/** one display PC: an independent station with a fixed phase */
export interface StationInfo {
  station: number;
  screen: string;
  pc: number;
  stage: number;
  phase: string;
  title: string;
  connected: boolean;
  connections: number;
  last_seen: number | null;
  owner: string | null;
  generation: number;
  state: StationState;
  company_name: string | null;
  employee_id: string | null;
  employee_name: string | null;
  started_at: number | null;
  remaining: number | null;
  /** the visitors waiting for this station, first in line first */
  queue: string[];
  next: string | null;
  /** why the first in line is held back (station offline) */
  blocked: string | null;
  /** the PC's page is not visible (minimised, another tab): the film is not on screen */
  page_hidden?: boolean;
}

export interface Employee {
  id: string;
  name: string;
  online: boolean;
  sessions: string[];
}

export interface ShowEvent {
  event_id: number;
  seq: number;
  type: string;
  at: number;
  session_id: string | null;
  company_name?: string | null;
  station: number | null;
  phase: number | null;
  station_generation: number | null;
  employee_id?: string | null;
  [k: string]: unknown;
}

export interface ShowSnapshot {
  type: string;
  seq: number;
  event: ShowEvent | null;
  server_time: number;
  sessions: VisitorSession[];
  laptop: { owner: string | null };
  stations: StationInfo[];
  feedback_screen: string;
  next_eligible: string | null;
  next_intro: string | null;
  employees: Employee[];
  /** the tunnel show controller: connected, and where each monitor is (by station: up, lowering, down, raising, out) */
  tunnel?: { enabled: boolean; connected: boolean; positions: Record<string, string> };
  /** sector-deck mode (the default of start/Nebula.bat): Phase 0 is the sector's deck too, on the laptop and TV 1 */
  decks?: { sector: boolean };
  /** Phase 6 plays on the laptop page (no TV 2): the laptop page shows it over everything while a visitor is in it */
  phase6_on_laptop?: boolean;
  /** which speaker each display plays through (the /audio page; audioRouting.ts) */
  audio?: import('./audioRouting').AudioRouting;
}

export const LIVE: SessionState[] = ['INTRO_PLAYING', 'PRESENTING', 'PAUSED'];
export const STAGE_LABELS = ['Welcome · Phase 0', 'Phase 1', 'Phase 2', 'Phase 3', 'Phase 4', 'Phase 5', 'Phase 6'];
export const STATE_LABELS: Record<SessionState, string> = {
  QUEUED: 'Waiting for the laptop',
  INTRO_PLAYING: 'Introduction on the laptop',
  WAITING: 'Waiting for the next PC',
  PRESENTING: 'Playing',
  PAUSED: 'Paused',
  FEEDBACK: 'Contact form on PC6',
  COMPLETED: 'Completed',
  CANCELLED: 'Removed',
  INTERRUPTED: 'Interrupted',
};

const API = '/api/v1/show';

/**
 * The visitor's timeline has one part per screen: the laptop (Welcome + Phase 0) and PC1..PC6 (Phase 1..6). Round 14:
 * the film has seven independent scenes, one per screen (Phase 0 and Phase 1 are no longer two halves of one scene),
 * so a timeline part and a film scene are the same thing.
 */
export function filmDurations(durations: number[]): number[] {
  return durations;
}

/** the film scene a timeline part plays: the laptop scene 0 (Welcome + Phase 0), PC k scene k (Phase k) */
export function sceneOfStage(stage: number): number {
  return stage;
}

export function stageAt(durations: number[], elapsed: number): [number, number] {
  let start = 0;
  for (let i = 0; i < durations.length; i++) {
    if (elapsed < start + durations[i]) return [i, elapsed - start];
    start += durations[i];
  }
  return [durations.length, 0];
}

export class ShowError extends Error {
  status?: number;
}

type Role = 'controller' | 'display' | 'employee';

export class ShowClient {
  snap: ShowSnapshot | null = null;
  socketOpen = false;
  employee: string | null = null;
  private ws: WebSocket | null = null;
  private lastSeq = -1;
  private offset = 0; // server clock - local clock, seconds
  private bestRtt = Infinity;
  private listeners = new Set<() => void>();
  private commandListeners = new Set<(c: { command: string; screen?: string }) => void>();
  private ping = 0;
  private retry = 0;
  private backoff = 500;
  private closed = false;

  constructor(private role: Role, private screen?: string, employee?: string | null) {
    this.employee = employee ?? null;
  }

  open() {
    this.closed = false;
    this.connect();
  }

  close() {
    this.closed = true;
    window.clearInterval(this.ping);
    window.clearTimeout(this.retry);
    this.ws?.close();
    this.ws = null;
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  onCommand(fn: (c: { command: string; screen?: string }) => void) {
    this.commandListeners.add(fn);
    return () => void this.commandListeners.delete(fn);
  }

  /** the server's clock now, in seconds */
  serverNow() {
    return Date.now() / 1000 + this.offset;
  }

  session(id: string | null | undefined): VisitorSession | null {
    if (!id) return null;
    return this.snap?.sessions.find((s) => s.session_id === id) ?? null;
  }

  /** where this visitor's film is on its own clock */
  filmTime(s: VisitorSession): number {
    if (s.started_at === null) return s.frozen_t || 0;
    const ref = s.paused_at ?? this.serverNow();
    return (s.base || 0) + Math.max(0, ref - s.started_at - (s.paused_total || 0));
  }

  /** this visitor's part of the timeline (0 = laptop, k = PC k) and seconds into it (null: not playing, or its
   *  current part has ended and the event follows) */
  stagePosition(id: string | null | undefined): FilmPosition | null {
    const s = this.session(id);
    if (!s || !LIVE.includes(s.state) || s.started_at === null || !s.durations) return null;
    const [idx, t] = stageAt(s.durations, this.filmTime(s));
    if (s.segment === 'intro' && idx >= 1) return null;
    // on a station the visitor plays only that station's phase; past its end the move to the next PC follows
    if (s.segment === 'station' && s.station !== null && idx > s.station) return null;
    if (idx >= s.durations.length) return null;
    return { idx, t, paused: s.state === 'PAUSED' };
  }

  /** where this visitor's film is (scene index and seconds into the scene), while its current part plays */
  position(id: string | null | undefined): FilmPosition | null {
    const p = this.stagePosition(id);
    const s = this.session(id);
    if (!p || !s?.durations) return null;
    const [idx, t] = stageAt(filmDurations(s.durations), this.filmTime(s));
    return { idx, t, paused: p.paused };
  }

  /** a snapshot from the socket or from a REST answer; older or repeated ones are ignored */
  apply(s: ShowSnapshot, force = false) {
    if (!s || typeof s.seq !== 'number' || !Array.isArray(s.sessions)) return;
    // a new audio setting changes no visitor, so it comes with the same seq: taken when its audio version is newer
    const newerAudio = s.seq === this.lastSeq && (s.audio?.version ?? 0) > (this.snap?.audio?.version ?? 0);
    if (!force && s.seq <= this.lastSeq && !newerAudio) return;
    this.lastSeq = s.seq;
    this.snap = s;
    this.notify();
  }

  // ------------------------------------------------------------ commands

  async post<T = ShowSnapshot>(path: string, body: unknown = {}): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.employee) headers['X-Nebula-Employee'] = this.employee;
    const r = await fetch(backendApiUrl(`${API}/${path}`), { method: 'POST', headers, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new ShowError(data?.detail || `Request failed (${r.status})`);
      err.status = r.status;
      throw err;
    }
    if (data && Array.isArray(data.sessions)) this.apply(data as ShowSnapshot);
    return data as T;
  }

  register(session_id: string) {
    return this.post('register', { session_id });
  }
  intro(session_id: string, durations: number[]) {
    return this.post('intro', { session_id, durations });
  }
  /** admin override only: normal hand-over to the displays is automatic */
  play(session_id: string, force = false) {
    return this.post('play', { session_id, force });
  }
  pause(session_id: string, explain = false) {
    return this.post('pause', { session_id, explain });
  }
  /** tunnel: the team member's button - the robot passes the ball on and brings this visitor's monitor down */
  bringDown(session_id: string) {
    return this.post('bring-down', { session_id });
  }
  resume(session_id: string) {
    return this.post('resume', { session_id });
  }
  /** Replay / End phase. `from_stage` (and on a station its `generation`) say which phase the click was made on, so
   * a stale or repeated click is ignored by the server instead of moving the visitor on twice. */
  /** next: end this phase and move on; previous: back to the previous phase on its PC (when that PC is free);
   *  restart: replay this phase. `from_stage` / `generation`: what the page showed when it was pressed. */
  goto(session_id: string, stage: number, from_stage: number, generation?: number | null, action?: 'next' | 'previous' | 'restart') {
    return this.post('goto', { session_id, stage, from_stage, generation: generation ?? null, ...(action ? { action } : {}) });
  }
  contact(body: Record<string, unknown>) {
    return this.post<{ contact_id: string; saved: boolean; duplicate: boolean; completed: boolean; message: string }>('contact', body);
  }
  feedback(session_id: string, generation: number) {
    return this.post('feedback', { session_id, generation });
  }
  closeFeedback(session_id: string) {
    return this.post('close', { session_id });
  }
  claim(session_id: string) {
    return this.post('claim', { session_id });
  }
  release(session_id: string) {
    return this.post('release', { session_id });
  }
  assign(session_id: string, employee_id: string | null) {
    return this.post('assign', { session_id, employee_id });
  }
  move(session_id: string, delta: number) {
    return this.post('move', { session_id, delta });
  }
  skip(session_id: string) {
    return this.post('skip', { session_id });
  }
  cancel(session_id: string, reason = 'removed') {
    return this.post('cancel', { session_id, reason });
  }
  recover(session_id: string) {
    return this.post('recover', { session_id });
  }
  resetStation(station: number) {
    return this.post('stations/reset', { station });
  }
  resetAll() {
    return this.post('stations/reset-all', {});
  }
  /** the next visitor starts Phase 1 only when the visitor ahead has reached this phase (1: no waiting) */
  setEntryPhase(entry_phase: number) {
    return this.post('settings/entry-phase', { entry_phase });
  }
  /** robot phases 1-5: seconds each deck slide stays (5-90; 0 = off); applies to visitors who start after this */
  setSlideSeconds(slide_seconds: number) {
    return this.post('settings/slide-seconds', { slide_seconds });
  }
  reloadDisplay(screen: string) {
    return this.post('displays/reload', { screen });
  }
  async get<T>(path: string): Promise<T> {
    const headers: Record<string, string> = {};
    if (this.employee) headers['X-Nebula-Employee'] = this.employee;
    const r = await fetch(backendApiUrl(`${API}/${path}`), { headers });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new ShowError(data?.detail || `Request failed (${r.status})`);
      err.status = r.status;
      throw err;
    }
    return data as T;
  }

  // ------------------------------------------------------------ socket

  private connect() {
    if (this.closed) return;
    const q = new URLSearchParams({ role: this.role });
    if (this.screen) q.set('screen', this.screen);
    if (this.employee) q.set('employee', this.employee);
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${backendWsOrigin()}${API}/ws?${q}`);
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = ws;
    let first = true;
    ws.onopen = () => {
      this.socketOpen = true;
      this.backoff = 500;
      this.bestRtt = Infinity;
      this.sendPing();
      window.clearInterval(this.ping);
      this.ping = window.setInterval(() => this.sendPing(), 2000);
      this.notify();
    };
    ws.onmessage = (ev) => {
      let m: any;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.type === 'pong') {
        const now = Date.now() / 1000;
        const rtt = now - m.t0;
        // the shortest round trip gives the best estimate; it is re-learned slowly so a changed clock is followed
        this.bestRtt = Math.min(this.bestRtt * 1.02 + 0.001, Infinity);
        if (rtt <= this.bestRtt) {
          this.bestRtt = rtt;
          const off = m.server_time - (m.t0 + rtt / 2);
          const moved = Math.abs(off - this.offset) > 0.02;
          this.offset = off;
          if (moved) this.notify(); // positions are read live; pages re-render only for a real clock change
        }
        return;
      }
      if (m.type === 'HB') {
        // the server's heartbeat: answered at once (a hidden tab still runs this, unlike its own throttled timer)
        this.sendPing();
        return;
      }
      if (m.type === 'COMMAND') {
        this.commandListeners.forEach((fn) => fn(m));
        return;
      }
      // the first state on a new connection always applies (the server may have restarted, its numbering with it)
      this.apply(m as ShowSnapshot, first);
      first = false;
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.socketOpen = false;
      window.clearInterval(this.ping);
      this.notify();
      this.scheduleRetry();
    };
    ws.onerror = () => ws.close();
  }

  private sendPing() {
    if (this.ws?.readyState === WebSocket.OPEN)
      this.ws.send(JSON.stringify({ type: 'ping', t0: Date.now() / 1000, hidden: typeof document !== 'undefined' && document.hidden }));
  }

  private scheduleRetry() {
    if (this.closed) return;
    window.clearTimeout(this.retry);
    this.retry = window.setTimeout(() => this.connect(), this.backoff);
    this.backoff = Math.min(4000, this.backoff * 2);
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }
}

/** One exhibition client for the life of a page (or of an employee sign-in), and a re-render whenever it changes. */
export function useShowClient(role: 'controller', opts?: { enabled?: boolean; employee?: string | null }): ShowClient | null;
export function useShowClient(role: 'display', opts: { screen?: string }): ShowClient;
export function useShowClient(role: 'employee', opts: { employee: string | null }): ShowClient | null;
export function useShowClient(
  role: Role,
  opts: { screen?: string; employee?: string | null; enabled?: boolean } = {},
): ShowClient | null {
  const { screen, employee, enabled = true } = opts;
  const on = enabled && (role !== 'employee' || !!employee);
  const client = useMemo(() => (on ? new ShowClient(role, screen, employee) : null), [role, screen, employee, on]);
  const [, bump] = useState(0);
  useEffect(() => {
    if (!client) return;
    const off = client.subscribe(() => bump((n) => n + 1));
    client.open();
    return () => {
      off();
      client.close();
    };
  }, [client]);
  return client;
}

/** a ticking re-render (for elapsed / remaining times) */
export function useTick(ms = 500) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), ms);
    return () => window.clearInterval(t);
  }, [ms]);
}

export function fmtTime(sec: number | null | undefined) {
  if (sec === null || sec === undefined || !isFinite(sec)) return '—';
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
