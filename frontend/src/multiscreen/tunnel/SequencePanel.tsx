/**
 * The five-robot sequence dashboard: the laptop's page /sequence. It talks to the robot brain (show_controller.py)
 * through the app's own origin (/tunnel/api/panel/...) with the robot panel's PIN, like /robots.
 *
 * - Overview: sequence state, step, cycle, current and next dance, cycles left before the change-over, the visitor
 *   batches, the emergency stop, faults.
 * - Robot cards: Robo 1..5 (and the steady M1 dancing with them): connection, operation, monitor, video progress.
 * - Controls: Start, Pause, Resume, Stop (all safe: the current step finishes first), Reset, Visitors moved.
 * - Settings: cycles per dance, starting dance, visitor gate, timings, fault policy, media (phase videos, logos).
 * - Preview: every phase video and both company logos, here on the laptop.
 * - Maintenance: one robot's operation by hand, only while the sequence is stopped.
 * - Show: switch the robot brain between the ball game and the five-robot sequence.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, OctagonX, Pause, Play, RotateCcw, Square, Users } from 'lucide-react';
import { Btn } from '../ui';
import { NebulaLogo } from '../../components/NebulaLogo';
import { COLOR, FONT } from '../../components/presentation/system';
import { PhaseDeck } from '../PhaseDeck';

type Dance = 'nebula' | 'effica';
const DANCE: Record<Dance, string> = { nebula: 'Nebula', effica: 'EFFICA' };

type Card = {
  id: string;
  robo: number | null;
  role: 'robo' | 'extra';
  phase: number | null;
  mode: string;
  operation: 1 | 2 | 3 | null;
  operationText: string;
  dance: Dance | null;
  monitor: string;
  online: boolean;
  ready: boolean;
  fault: boolean;
  why: string | null;
  estop: boolean | null;
  transition: string[];
  screens: number;
  videoT: number | null;
  videoLimit: number | null;
  playing: boolean;
  maint: string | null;
  missing: string[];
  danceSignals: Record<Dance, number | string | null>;
  media: string | null;
};
type Fault = { id: number; at: number; robot: string | null; text: string; level: string; ack: boolean };
type Settings = {
  robots: string[];
  steps: number[][];
  cyclesPerDance: number;
  startDance: Dance;
  extraDancers: string[];
  autoStart: boolean;
  visitorGate: 'timer' | 'operator';
  visitorMoveSeconds: number;
  phaseSeconds: number;
  readyTimeoutSeconds: number;
  faultPolicy: 'skip' | 'pause';
  runMode: 'trigger' | 'continuous';
  tvPhases: Record<string, string>;
  media: { phaseVideos: Record<string, string>; deckSector: string; logos: Record<Dance, string> };
};
type Seq = {
  state: string;
  stage: 'gate' | 'step' | 'wait';
  step: number;
  steps: number[][];
  cycle: number;
  doneCycles: number;
  modeCycles: number;
  cyclesPerDance: number;
  cyclesLeft: number;
  dance: Dance;
  nextDance: Dance;
  pauseRequested: boolean;
  active: string[];
  skipped: string[];
  gate: { kind: string; seconds: number; left: number; operatorOk: boolean; waitingOperator: boolean; waitingRobots: string[] };
  batches: {
    incoming: { batch: number; section: number };
    previous: { batch: number; section: number | 'exit' } | null;
    lastSection: number;
    lock: string | null;
    moving: boolean;
  };
  runMode: 'trigger' | 'continuous';
  waitingTrigger: boolean;
  triggerPending: boolean;
  triggers: number;
  triggerWired: string[];
  tvs: { id: string; phase: number; state: string; screens: number; videoT: number | null; videoLimit: number; media: string }[];
  estop: { on: boolean; active: string[]; wired: string[] };
  faults: Fault[];
  unacked: number;
  settings: Settings;
  robots: Card[];
  stopped: boolean;
};
type PanelState = {
  showMode: 'ballgame' | 'sequence';
  stopped: boolean;
  status: { log: { t: number; msg: string }[]; sequence?: Seq };
  robots: Record<string, { pretend: boolean; protocol: string }>;
};

const PIN_KEY = 'nebula.tunnelPin';
const readPin = () => {
  try {
    return window.localStorage.getItem(PIN_KEY) || '';
  } catch {
    return '';
  }
};

const STATE: Record<string, [string, string]> = {
  idle: ['Stopped', COLOR.dim],
  running: ['Running', COLOR.sage],
  paused: ['Paused', COLOR.blush],
  stopping: ['Stopping after this step', COLOR.blush],
  'fault-hold': ['Paused by a fault', COLOR.problem],
  estop: ['EMERGENCY STOP', COLOR.rust],
};

const box = 'rounded-xl border border-nebula-sage/20 bg-nebula-surface-800/70 p-3';

export const SequencePanel: React.FC = () => {
  const [pin, setPin] = useState(readPin);
  const [pinErr, setPinErr] = useState('');
  const [state, setState] = useState<PanelState | null>(null);
  const [offline, setOffline] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'live' | 'settings' | 'preview' | 'maint' | 'faults' | 'log'>('live');
  const pinRef = useRef(pin);
  pinRef.current = pin;

  const call = useCallback(async (path: string, body?: unknown): Promise<PanelState | null> => {
    const r = await fetch(`/tunnel/api/panel/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Tunnel-Pin': pinRef.current },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.status === 401 || r.status === 429) {
      const e = await r.json().catch(() => ({}));
      if (r.status === 401) {
        try {
          window.localStorage.removeItem(PIN_KEY);
        } catch {
          /* nothing stored */
        }
        setPin('');
        setState(null);
      }
      setPinErr(e.errors?.[0] || 'Wrong PIN.');
      return null;
    }
    const data = await r.json().catch(() => null);
    if (!r.ok) throw new Error(data?.errors?.join(' · ') || 'The robot brain did not accept that.');
    return data as PanelState;
  }, []);

  useEffect(() => {
    if (!pin) return;
    let stop = false;
    const load = async () => {
      try {
        const s = await call('state');
        if (stop) return;
        if (s) setState(s);
        setOffline(false);
      } catch {
        if (!stop) setOffline(true);
      }
    };
    load();
    const t = window.setInterval(load, 1000);
    return () => {
      stop = true;
      window.clearInterval(t);
    };
  }, [pin, call]);

  const act = async (path: string, body: unknown, done?: string): Promise<boolean> => {
    setBusy(true);
    setMsg(null);
    try {
      const s = await call(path, body);
      if (s) {
        setState(s);
        if (done) setMsg({ ok: true, text: done });
      }
      return !!s;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'The robot brain cannot be reached.' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const seqAct = (body: Record<string, unknown>, done?: string) => act('sequence', body, done);

  if (!pin) {
    return (
      <PinForm
        error={pinErr}
        onPin={(p) => {
          try {
            window.localStorage.setItem(PIN_KEY, p);
          } catch {
            /* kept for this page only */
          }
          setPinErr('');
          setPin(p);
        }}
      />
    );
  }
  if (!state) {
    return <p className="text-sm text-nebula-coolgrey">{offline ? 'The robot brain cannot be reached. Is it started on the laptop?' : 'Connecting to the robot brain…'}</p>;
  }

  const seq = state.status.sequence;
  if (state.showMode !== 'sequence' || !seq) {
    return (
      <div className={`${box} space-y-3`} data-testid="seq-off">
        <p className="text-sm text-white font-semibold">The robot brain is running the tunnel ball game.</p>
        <p className="text-xs text-nebula-coolgrey">
          Switch to the five-robot sequence: every robot is connected afresh and waits at Steady; the sequence starts only when you press Start.
        </p>
        <Btn tone="go" className="w-full py-3 text-sm" disabled={busy} data-testid="seq-mode-on"
          onClick={() => window.confirm('Switch the robots to the five-robot sequence?') && act('showmode', { mode: 'sequence' }, 'Five-robot sequence selected.')}>
          Switch to the five-robot sequence
        </Btn>
        {msg && <p className={`text-sm ${msg.ok ? 'text-nebula-sage' : 'text-nebula-blush'}`}>{msg.text}</p>}
      </div>
    );
  }

  const [stateText, stateColor] = STATE[seq.state] ?? [seq.state, COLOR.dim];
  const TABS: [typeof tab, string][] = [
    ['live', 'Live'], ['settings', 'Settings'], ['preview', 'Preview'], ['maint', 'Maintenance'],
    ['faults', `Faults${seq.unacked ? ` (${seq.unacked})` : ''}`], ['log', 'Log'],
  ];
  return (
    <div className="space-y-4" data-testid="seq-panel" data-state={seq.state}>
      {seq.estop.on && (
        <div className="rounded-xl border-2 border-nebula-crimson bg-nebula-plum/70 p-3 space-y-1" data-testid="seq-estop">
          <p className="text-base font-bold text-white flex items-center gap-2"><OctagonX className="w-5 h-5" /> EMERGENCY STOP</p>
          <p className="text-xs text-nebula-blush">
            {seq.estop.active.length ? `Still active on ${seq.estop.active.join(', ')}.` : 'Released.'} Nothing is sent to the robots. Check the
            exhibition is safe, then press Reset: the robots go to Steady and wait for Start.
          </p>
        </div>
      )}
      {state.stopped && (
        <p className="text-xs text-nebula-blush">Stop all is on (robot panel): nothing is sent to the robots. Use the robot panel's Start again.</p>
      )}

      {/* overview */}
      <div className={`${box} grid grid-cols-2 sm:grid-cols-4 gap-3`} data-testid="seq-overview">
        <Stat label="Sequence"><span style={{ color: stateColor }} data-testid="seq-state">{stateText}</span></Stat>
        <Stat label="Step"><span data-testid="seq-step">{seq.stage === 'wait' ? '—' : `${seq.step} of ${seq.steps.length}`}</span>
          <span className="block text-[11px] text-nebula-coolgrey">
            {seq.stage === 'wait' ? 'waiting for the Start cycle signal'
              : seq.stage === 'step' ? `Phase ${seq.steps[seq.step - 1]?.join(' + Phase ')} presenting` : 'visitors moving / robots getting ready'}
          </span>
        </Stat>
        <Stat label="Cycle"><span data-testid="seq-cycle">{seq.cycle}</span><span className="block text-[11px] text-nebula-coolgrey">{seq.doneCycles} completed</span></Stat>
        <Stat label="Dance now"><DanceTag d={seq.dance} /></Stat>
        <Stat label="Next cycle"><DanceTag d={seq.nextDance} /></Stat>
        <Stat label="Change-over">
          <span data-testid="seq-left">{seq.cyclesLeft} cycle{seq.cyclesLeft === 1 ? '' : 's'} left</span>
          <span className="block text-[11px] text-nebula-coolgrey">{seq.cyclesPerDance} per dance</span>
        </Stat>
        <Stat label="Visitor batches">
          <span className="text-sm">#{seq.batches.incoming.batch} · Section {seq.batches.incoming.section}</span>
          {seq.batches.previous && (
            <span className="block text-sm">#{seq.batches.previous.batch} · {seq.batches.previous.section === 'exit' ? 'Exit' : `Section ${seq.batches.previous.section}`}</span>
          )}
        </Stat>
        <Stat label="E-stop signal">
          <span className="text-sm">{seq.estop.wired.length ? `wired: ${seq.estop.wired.join(', ')}` : 'not wired'}</span>
        </Stat>
        <Stat label="Run mode">
          <span className="text-sm">{seq.runMode === 'trigger' ? 'One signal = one cycle' : 'Continuous'}</span>
          <span className="block text-[11px] text-nebula-coolgrey">
            {seq.runMode === 'trigger' ? `Start cycle input: ${seq.triggerWired.length ? seq.triggerWired.join(', ') : 'not wired'} · ${seq.triggers} run` : ''}
          </span>
        </Stat>
      </div>

      {/* controls */}
      <div className="flex flex-wrap gap-2" data-testid="seq-controls">
        {seq.runMode === 'trigger' && (seq.state === 'idle' || seq.waitingTrigger) && (
          <Btn tone="go" className="min-h-[3rem] px-5 text-sm" disabled={busy || state.stopped || seq.triggerPending} data-testid="seq-trigger"
            onClick={() => window.confirm('Run one full cycle now? All phases run without any further input.') && seqAct({ action: 'trigger' }, 'Cycle started.')}>
            <Play className="w-4 h-4" /> {seq.triggerPending ? 'Cycle starting…' : 'Run one cycle'}
          </Btn>
        )}
        {seq.state === 'idle' && (
          <Btn tone="go" className="min-h-[3rem] px-5 text-sm" disabled={busy || state.stopped} data-testid="seq-start"
            onClick={() => window.confirm('Start the automatic sequence? The robots begin to dance and present.') && seqAct({ action: 'start' }, 'Sequence started.')}>
            <Play className="w-4 h-4" /> Start
          </Btn>
        )}
        {seq.state === 'running' && (
          <Btn className="min-h-[3rem] px-5 text-sm" disabled={busy || seq.pauseRequested} data-testid="seq-pause" onClick={() => seqAct({ action: 'pause' })}>
            <Pause className="w-4 h-4" /> {seq.pauseRequested ? 'Pausing after this step…' : 'Pause'}
          </Btn>
        )}
        {(seq.state === 'paused' || seq.state === 'fault-hold') && (
          <Btn tone="go" className="min-h-[3rem] px-5 text-sm" disabled={busy} data-testid="seq-resume" onClick={() => seqAct({ action: 'resume' })}>
            <Play className="w-4 h-4" /> Resume
          </Btn>
        )}
        {['running', 'paused', 'fault-hold'].includes(seq.state) && (
          <Btn className="min-h-[3rem] px-5 text-sm" disabled={busy} data-testid="seq-stop"
            onClick={() => window.confirm('Stop the sequence? The current step finishes, then every robot goes to Steady.') && seqAct({ action: 'stop' })}>
            <Square className="w-4 h-4" /> Stop
          </Btn>
        )}
        {['idle', 'paused', 'fault-hold', 'estop'].includes(seq.state) && (
          <Btn className="min-h-[3rem] px-5 text-sm" disabled={busy} data-testid="seq-reset"
            onClick={() => window.confirm(seq.state === 'estop' ? 'Reset after the emergency stop? Only when the exhibition is safe.' : 'Reset to cycle 1, step 1 and the starting dance?') && seqAct({ action: 'reset' }, 'Sequence reset.')}>
            <RotateCcw className="w-4 h-4" /> Reset
          </Btn>
        )}
        {seq.gate.waitingOperator && ['running', 'paused'].includes(seq.state) && (
          <Btn tone="go" className="min-h-[3rem] px-5 text-sm" disabled={busy} data-testid="seq-gate" onClick={() => seqAct({ action: 'gate' })}>
            <Users className="w-4 h-4" /> Visitors moved
          </Btn>
        )}
      </div>
      {seq.batches.lock && seq.state !== 'idle' && (
        <p className="text-xs text-nebula-sage" data-testid="seq-lock">Lock: {seq.batches.lock}.</p>
      )}
      {seq.waitingTrigger && (
        <p className="text-xs text-nebula-coolgrey" data-testid="seq-wait-text">
          Cycle {seq.cycle} is ready: the robots dance until the Start cycle signal (or Run one cycle). It then runs all phases by itself.
        </p>
      )}
      {seq.stage === 'gate' && seq.state === 'running' && (
        <p className="text-xs text-nebula-coolgrey" data-testid="seq-gate-text">
          Next: step {seq.step}.{' '}
          {seq.gate.left > 0 ? `Visitors moving: ${Math.ceil(seq.gate.left)} s. ` : ''}
          {seq.gate.waitingOperator ? 'Waiting for “Visitors moved”. ' : ''}
          {seq.gate.waitingRobots.length ? `Waiting for ${seq.gate.waitingRobots.join(', ')} to be ready.` : ''}
        </p>
      )}

      <div className="flex gap-1 overflow-x-auto">
        {TABS.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} data-testid={`seq-tab-${k}`}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap cursor-pointer ${tab === k ? 'bg-nebula-teal-dark border-nebula-sage/40 text-white' : 'bg-nebula-surface-800 border-nebula-sage/20 text-nebula-coolgrey'}`}>
            {label}
          </button>
        ))}
      </div>
      {offline && <p className="text-xs text-nebula-blush">The robot brain is not answering: showing the last picture.</p>}
      {msg && <p className={`text-sm ${msg.ok ? 'text-nebula-sage' : 'text-nebula-blush'}`} data-testid="seq-msg">{msg.text}</p>}

      {tab === 'live' && (
        <div className="grid sm:grid-cols-2 gap-3" data-testid="seq-cards">
          {seq.robots.map((c) => <RobotCard key={c.id} c={c} active={seq.active.includes(c.id)} />)}
          {seq.tvs.map((tv) => (
            <div key={tv.id} className={`${box} space-y-1.5`} data-testid={`seq-tv-${tv.id}`}>
              <p className="text-sm font-bold text-white">TV 2 <span className="text-nebula-slate font-mono text-xs">{tv.id} · Phase {tv.phase} · no robot</span></p>
              <p className="text-sm font-semibold" style={{ color: tv.state === 'play' ? COLOR.blush : COLOR.dim }}>
                {tv.state === 'play' ? `Phase ${tv.phase} video playing` : tv.state === 'hold' ? `Phase ${tv.phase}: waiting for its pair` : 'Its own page (contact form / idle)'}
              </p>
              {tv.videoT !== null && (
                <div className="h-1 rounded-full" style={{ background: `${COLOR.faint}55` }}>
                  <div className="h-1 rounded-full" style={{ width: `${Math.min(100, (tv.videoT / tv.videoLimit) * 100)}%`, background: COLOR.blush }} />
                </div>
              )}
              {tv.screens === 0 && <p className="text-[11px] text-nebula-blush">screen not connected (the phase still lasts its set time)</p>}
            </div>
          ))}
        </div>
      )}
      {tab === 'settings' && <SettingsTab s={seq.settings} busy={busy} save={(settings) => seqAct({ action: 'config', settings }, 'Settings saved.')}
        switchOff={() => window.confirm('Switch the robots back to the tunnel ball game?') && act('showmode', { mode: 'ballgame' }, 'Ball game selected.')} />}
      {tab === 'preview' && <PreviewTab seq={seq} />}
      {tab === 'maint' && <MaintTab seq={seq} busy={busy} state={state} run={(robot, op) => seqAct({ action: 'maint', robot, op }, `${robot}: ${op}`)}
        pretend={(robot, action) => act('pretend', { robot, action }, `${robot}: ${action}`)} />}
      {tab === 'faults' && <FaultsTab seq={seq} busy={busy} ack={(id) => seqAct({ action: 'ack', id })} />}
      {tab === 'log' && (
        <div className={`${box} space-y-1 max-h-[28rem] overflow-y-auto`} data-testid="seq-log">
          {state.status.log.map((l, i) => (
            <p key={i} className="text-[11px] font-mono text-nebula-coolgrey"><span className="text-nebula-slate">{l.t.toFixed(1)}</span> {l.msg}</p>
          ))}
        </div>
      )}
    </div>
  );
};

const Stat: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <p className="text-[10px] font-mono tracking-widest uppercase text-nebula-slate">{label}</p>
    <div className="text-base font-bold text-white">{children}</div>
  </div>
);

const DanceTag: React.FC<{ d: Dance }> = ({ d }) => (
  <span className="inline-block px-2 py-0.5 rounded-md text-sm font-bold" data-testid={`dance-${d}`}
    style={{ background: d === 'nebula' ? `${COLOR.teal}` : `${COLOR.wine}`, color: COLOR.ink }}>
    {DANCE[d]}
  </span>
);

const Dot: React.FC<{ on: boolean; bad?: boolean }> = ({ on, bad }) => (
  <span className="inline-block w-2 h-2 rounded-full" style={{ background: on ? COLOR.sage : bad ? COLOR.rust : COLOR.faint }} />
);

const RobotCard: React.FC<{ c: Card; active: boolean }> = ({ c, active }) => {
  const opColor = c.operation === 1 ? COLOR.blush : c.operation === 2 ? COLOR.sage : c.operation === 3 ? COLOR.problem : COLOR.dim;
  return (
    <div className={`${box} space-y-1.5`} style={active ? { borderColor: `${COLOR.blush}99` } : undefined} data-testid={`seq-card-${c.id}`} data-mode={c.mode}>
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold text-white">
          {c.robo ? `Robo ${c.robo}` : `${c.id} (steady)`} <span className="text-nebula-slate font-mono text-xs">{c.id}{c.robo ? ` · Monitor ${c.robo} · Phase ${c.phase}` : ''}</span>
        </p>
        <span className="flex items-center gap-1.5 text-[11px] text-nebula-coolgrey"><Dot on={c.online} bad={!c.online} /> {c.online ? 'online' : 'offline'}</span>
      </div>
      <p className="text-sm font-semibold" style={{ color: opColor }} data-testid={`seq-op-${c.id}`}>{c.operationText}</p>
      <p className="text-xs text-nebula-coolgrey">Monitor: <span className="text-white">{c.monitor}</span></p>
      {c.videoT !== null && c.videoLimit !== null && (
        <div className="h-1 rounded-full" style={{ background: `${COLOR.faint}55` }}>
          <div className="h-1 rounded-full" style={{ width: `${Math.min(100, (c.videoT / c.videoLimit) * 100)}%`, background: COLOR.blush }} />
        </div>
      )}
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-nebula-coolgrey">
        <span className="flex items-center gap-1"><Dot on={c.ready} bad={!c.ready} /> {c.ready ? 'ready' : 'not ready'}</span>
        {c.transition.length > 0 && <span>moving: {c.transition.join(' → ')}</span>}
        {c.fault && <span className="text-nebula-blush">robot fault</span>}
        {c.estop && <span className="text-nebula-blush">e-stop</span>}
        {c.maint && <span>test: {c.maint}</span>}
        {c.screens === 0 && <span className="text-nebula-blush">screen not connected</span>}
      </div>
      {c.why && <p className="text-[11px] text-nebula-blush">{c.why}</p>}
      {c.missing.length > 0 && <p className="text-[11px] text-nebula-blush">IO map: no number for {c.missing.join(', ')}</p>}
      {(c.danceSignals.nebula === null || c.danceSignals.effica === null) && (
        <p className="text-[11px] text-nebula-slate">
          Dance signal {[c.danceSignals.nebula === null && 'Nebula', c.danceSignals.effica === null && 'EFFICA'].filter(Boolean).join(' / ')} not numbered yet: the robot holds at Steady during that dance (the logo still shows).
        </p>
      )}
    </div>
  );
};

const Row: React.FC<{ label: string; note?: string; children: React.ReactNode }> = ({ label, note, children }) => (
  <label className="block space-y-1">
    <span className="text-xs font-semibold text-white">{label}</span>
    {children}
    {note && <span className="block text-[11px] text-nebula-slate">{note}</span>}
  </label>
);

const SettingsTab: React.FC<{ s: Settings; busy: boolean; save: (s: Record<string, unknown>) => void; switchOff: () => void }> = ({ s, busy, save, switchOff }) => {
  const [d, setD] = useState(() => ({
    cyclesPerDance: String(s.cyclesPerDance), startDance: s.startDance, visitorGate: s.visitorGate,
    visitorMoveSeconds: String(s.visitorMoveSeconds), phaseSeconds: String(s.phaseSeconds),
    readyTimeoutSeconds: String(s.readyTimeoutSeconds), faultPolicy: s.faultPolicy, autoStart: s.autoStart, runMode: s.runMode,
    deckSector: s.media.deckSector, videos: { ...s.media.phaseVideos }, logos: { ...s.media.logos },
  }));
  const field = 'w-full px-3 py-2 rounded-lg bg-nebula-surface-900 border border-nebula-sage/20 text-white text-sm';
  return (
    <div className="space-y-4" data-testid="seq-settings">
      <div className={`${box} grid sm:grid-cols-2 gap-3`}>
        <Row label="Run mode" note="One signal: a single Start cycle input (or Run one cycle) runs all the phases of one cycle, then the robots dance and wait.">
          <select className={field} value={d.runMode} onChange={(e) => setD({ ...d, runMode: e.target.value as 'trigger' | 'continuous' })} data-testid="seq-run-mode">
            <option value="trigger">One signal = one full cycle</option>
            <option value="continuous">Continuous (cycle after cycle)</option>
          </select>
        </Row>
        <Row label="Cycles per dance" note="Nebula and EFFICA change over after this many complete cycles (counted, not timed).">
          <select className={field} value={d.cyclesPerDance} onChange={(e) => setD({ ...d, cyclesPerDance: e.target.value })} data-testid="seq-cpd">
            <option value="1">1 cycle</option>
            <option value="2">2 cycles</option>
          </select>
        </Row>
        <Row label="Starting dance" note="The dance of cycle 1 (takes effect at Reset, or now if not started yet).">
          <select className={field} value={d.startDance} onChange={(e) => setD({ ...d, startDance: e.target.value as Dance })} data-testid="seq-start-dance">
            <option value="nebula">Nebula</option>
            <option value="effica">EFFICA</option>
          </select>
        </Row>
        <Row label="Visitor movement before each step" note="Operator: the step also waits for “Visitors moved” (visitors are never assumed to have moved because a video ended).">
          <select className={field} value={d.visitorGate} onChange={(e) => setD({ ...d, visitorGate: e.target.value as 'timer' | 'operator' })} data-testid="seq-gate-kind">
            <option value="timer">Timer only</option>
            <option value="operator">Timer + operator confirmation</option>
          </select>
        </Row>
        <Row label="Visitor movement time (s)">
          <input className={field} value={d.visitorMoveSeconds} onChange={(e) => setD({ ...d, visitorMoveSeconds: e.target.value })} inputMode="decimal" />
        </Row>
        <Row label="Phase length without a video file (s)" note="Kawasaki robots stay in their cabin for their own time (robot panel, IO map).">
          <input className={field} value={d.phaseSeconds} onChange={(e) => setD({ ...d, phaseSeconds: e.target.value })} inputMode="decimal" />
        </Row>
        <Row label="Wait for robots to be ready (s)">
          <input className={field} value={d.readyTimeoutSeconds} onChange={(e) => setD({ ...d, readyTimeoutSeconds: e.target.value })} inputMode="decimal" />
        </Row>
        <Row label="A robot not ready for its step" note="Skip: the step goes on without it (the fault is logged). Pause: the sequence waits for Resume.">
          <select className={field} value={d.faultPolicy} onChange={(e) => setD({ ...d, faultPolicy: e.target.value as 'skip' | 'pause' })}>
            <option value="skip">Skip the robot</option>
            <option value="pause">Pause the sequence</option>
          </select>
        </Row>
        <Row label="Start by itself when the robot brain starts" note="Off is safer: after a power cut an operator checks the robots and presses Start.">
          <select className={field} value={d.autoStart ? '1' : '0'} onChange={(e) => setD({ ...d, autoStart: e.target.value === '1' })}>
            <option value="0">No, an operator starts it</option>
            <option value="1">Yes</option>
          </select>
        </Row>
      </div>
      <div className={`${box} space-y-3`}>
        <p className="text-xs font-semibold text-white">Media</p>
        <p className="text-[11px] text-nebula-slate">
          App paths: put files in frontend/public (e.g. frontend/public/sequence/phase-1.mp4 → /sequence/phase-1.mp4). An empty phase video plays the
          phase deck of the sector below. Empty logos use the built-in Nebula logo and the EFFICA logo (public/effica-logo.svg).
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          {Object.keys(d.videos).map((k) => (
            <Row key={k} label={`Phase ${k} video (${Number(k) <= 5 ? `Robo ${k}` : 'TV 2'})`}>
              <input className={field} value={d.videos[k]} placeholder={d.deckSector ? `/phase-decks/${d.deckSector}/phase-${k}.html` : '(title card)'}
                onChange={(e) => setD({ ...d, videos: { ...d.videos, [k]: e.target.value } })} />
            </Row>
          ))}
          <Row label="Deck sector (when no video file)">
            <input className={field} value={d.deckSector} onChange={(e) => setD({ ...d, deckSector: e.target.value })} />
          </Row>
          {(['nebula', 'effica'] as Dance[]).map((c) => (
            <Row key={c} label={`${DANCE[c]} logo image`}>
              <input className={field} value={d.logos[c]} placeholder="(built-in)" onChange={(e) => setD({ ...d, logos: { ...d.logos, [c]: e.target.value } })} />
            </Row>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <Btn tone="go" className="flex-1 py-3 text-sm" disabled={busy} data-testid="seq-save"
          onClick={() => save({
            cyclesPerDance: d.cyclesPerDance, startDance: d.startDance, visitorGate: d.visitorGate,
            visitorMoveSeconds: d.visitorMoveSeconds, phaseSeconds: d.phaseSeconds, readyTimeoutSeconds: d.readyTimeoutSeconds,
            faultPolicy: d.faultPolicy, autoStart: d.autoStart, runMode: d.runMode,
            media: { phaseVideos: d.videos, logos: d.logos, deckSector: d.deckSector },
          })}>
          Save settings
        </Btn>
        <Btn className="py-3 text-sm" disabled={busy} onClick={switchOff} data-testid="seq-mode-off">Switch to the ball game</Btn>
      </div>
    </div>
  );
};

const PreviewTab: React.FC<{ seq: Seq }> = ({ seq }) => {
  const [open, setOpen] = useState<string | null>(null);
  const cards = seq.robots.filter((c) => c.robo);
  const media = (c: Card) => c.media || '';
  return (
    <div className="space-y-3" data-testid="seq-preview">
      <div className="grid sm:grid-cols-2 gap-3">
        {(['nebula', 'effica'] as Dance[]).map((d) => (
          <div key={d} className="rounded-xl overflow-hidden border border-nebula-sage/20 aspect-video flex items-center justify-center"
            style={{ background: `radial-gradient(ellipse at 50% 38%, ${COLOR.teal}55 0%, ${COLOR.bg} 68%)` }}>
            {seq.settings.media.logos[d] ? (
              <img src={seq.settings.media.logos[d]} alt={DANCE[d]} className="max-w-[70%] max-h-[60%] object-contain" />
            ) : d === 'effica' ? (
              <span className="rounded-xl bg-white px-6 py-4"><img src="/effica-logo.svg" alt="effica automation" className="block w-64" /></span>
            ) : (
              <NebulaLogo markSize={56} wordmarkHeight={34} />
            )}
          </div>
        ))}
      </div>
      {cards.map((c) => (
        <div key={c.id} className={box}>
          <div className="flex items-center justify-between">
            <p className="text-sm text-white font-semibold">Phase {c.phase} · Robo {c.robo} <span className="text-[11px] font-mono text-nebula-slate">{media(c) || 'title card'}</span></p>
            <Btn className="px-3 py-1.5 text-xs" onClick={() => setOpen(open === c.id ? null : c.id)} data-testid={`seq-preview-${c.id}`}>{open === c.id ? 'Close' : 'Preview'}</Btn>
          </div>
          {open === c.id && media(c) && (
            <div className="relative mt-2 aspect-video rounded-lg overflow-hidden bg-black">
              {/\.html/i.test(media(c)) ? (
                <PreviewDeck src={media(c)} />
              ) : (
                <video src={media(c)} controls autoPlay className="absolute inset-0 w-full h-full object-contain" />
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

/** a phase deck played here from its start (its own clock) */
const PreviewDeck: React.FC<{ src: string }> = ({ src }) => {
  const t0 = useRef(performance.now());
  return <PhaseDeck src={src} clock={() => ({ t: (performance.now() - t0.current) / 1000, playing: true })} />;
};

const MaintTab: React.FC<{
  seq: Seq; busy: boolean; state: PanelState; run: (robot: string, op: string) => void; pretend: (robot: string, action: string) => void;
}> = ({ seq, busy, state, run, pretend }) => {
  const idle = seq.state === 'idle';
  return (
    <div className="space-y-3" data-testid="seq-maint">
      <p className="text-xs text-nebula-coolgrey">
        {idle
          ? 'Test one robot at a time. The robot must be ready (at Steady or dancing). Make sure nobody is near the robot.'
          : 'Maintenance tests only while the sequence is stopped: press Stop first.'}
      </p>
      {seq.robots.map((c) => (
        <div key={c.id} className={`${box} flex flex-wrap items-center gap-2`}>
          <p className="text-sm font-semibold text-white w-full sm:w-auto sm:mr-auto">{c.robo ? `Robo ${c.robo}` : c.id} <span className="text-[11px] font-mono text-nebula-slate">{c.operationText}</span></p>
          {c.robo && <Btn className="px-3 py-1.5 text-xs" disabled={busy || !idle} onClick={() => run(c.id, 'phase')} data-testid={`seq-m-${c.id}-phase`}>Phase {c.phase}</Btn>}
          <Btn className="px-3 py-1.5 text-xs" disabled={busy || !idle} onClick={() => run(c.id, 'nebula')}>Nebula Dance</Btn>
          <Btn className="px-3 py-1.5 text-xs" disabled={busy || !idle} onClick={() => run(c.id, 'effica')}>EFFICA Dance</Btn>
          <Btn className="px-3 py-1.5 text-xs" disabled={busy || !idle} onClick={() => run(c.id, 'steady')}>Steady</Btn>
          {state.robots[c.id]?.pretend && (
            <span className="flex gap-1 w-full">
              <span className="text-[11px] text-nebula-slate mr-1">Simulated robot:</span>
              {['trigger', 'fault', 'clear', 'unplug', 'plug', 'estop', 'estop-clear'].map((a) => (
                <button key={a} className="px-2 py-0.5 rounded border border-nebula-sage/20 text-[11px] text-nebula-coolgrey cursor-pointer" onClick={() => pretend(c.id, a)}>{a}</button>
              ))}
            </span>
          )}
        </div>
      ))}
    </div>
  );
};

const FaultsTab: React.FC<{ seq: Seq; busy: boolean; ack: (id?: number) => void }> = ({ seq, busy, ack }) => (
  <div className="space-y-2" data-testid="seq-faults">
    {seq.unacked > 0 && <Btn className="px-3 py-1.5 text-xs" disabled={busy} onClick={() => ack()}>Acknowledge all</Btn>}
    {seq.faults.length === 0 && <p className="text-sm text-nebula-coolgrey flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> No faults.</p>}
    {seq.faults.map((f) => (
      <div key={f.id} className={`${box} flex items-start gap-2`} style={f.ack ? { opacity: 0.55 } : undefined}>
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" style={{ color: f.level === 'warning' ? COLOR.blush : COLOR.rust }} />
        <div className="flex-1">
          <p className="text-xs text-white">{f.robot ? <b>{f.robot}: </b> : null}{f.text}</p>
          <p className="text-[10px] font-mono text-nebula-slate">{new Date(f.at * 1000).toLocaleTimeString()} · {f.level}</p>
        </div>
        {!f.ack && <Btn className="px-2 py-1 text-[11px]" disabled={busy} onClick={() => ack(f.id)}>Acknowledge</Btn>}
      </div>
    ))}
  </div>
);

const PinForm: React.FC<{ error: string; onPin: (p: string) => void }> = ({ error, onPin }) => {
  const [v, setV] = useState('');
  return (
    <div className="space-y-3" data-testid="seq-pin-form">
      <h2 className="text-base font-bold text-white">Five-robot sequence</h2>
      <p className="text-xs text-nebula-coolgrey">Type the panel's PIN (the same as the robot panel). It is shown in the robot brain's window on the laptop when it starts.</p>
      <input value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && v && onPin(v)}
        inputMode="numeric" type="password" autoComplete="off" placeholder="PIN"
        className="w-full px-4 py-3 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white text-base placeholder-nebula-coolgrey focus:outline-none focus:border-nebula-teal" />
      <Btn tone="go" className="w-full py-3 text-sm" disabled={!v} onClick={() => onPin(v)}>Open</Btn>
      {error && <p className="text-sm text-nebula-blush">{error}</p>}
    </div>
  );
};
