/** Shared pieces of the exhibition operations views (laptop panel, queue page, employee phones). */
import React, { useState } from 'react';
import { ArrowDownToLine, ChevronLeft, ChevronRight, MessageCircle, Pause, Play, RotateCcw, CheckCircle2, Loader2 } from 'lucide-react';
import { ShowClient, VisitorSession, STAGE_LABELS, STATE_LABELS, fmtTime } from './showClient';
import { backendApiUrl } from '../services/backendUrl';
import { robotOfPhase } from './tunnel/robots';

/** the last display PC (Phase 6 and the contact form) */
export const LAST_PC = 6;
export const PCS = [1, 2, 3, 4, 5, 6];

export const TERMINAL = ['COMPLETED', 'CANCELLED'];

/** what a visitor is doing now, in words */
export function phaseText(client: ShowClient, s: VisitorSession): string {
  if (s.segment === 'station' && s.station && (s.robot === 'up' || s.robot === 'lowering')) {
    return s.robot === 'up'
      ? `${STAGE_LABELS[s.station]} at ${robotOfPhase(s.station) ?? `PC${s.station}`} · press Bring down when the visitor is there`
      : `${STAGE_LABELS[s.station]} · monitor ${robotOfPhase(s.station) ?? `PC${s.station}`} coming down`;
  }
  const p = client.stagePosition(s.session_id);
  if (p) return STAGE_LABELS[p.idx] + (p.idx === 0 ? ' (laptop)' : ` (PC${p.idx})`);
  if (s.state === 'WAITING' && s.want) {
    const done = s.want === 1 ? 'Phase 0 done' : `Phase ${s.want - 1} done on PC${s.station ?? s.want - 1}`;
    return `${done} · waiting for Phase ${s.want} (PC${s.want})`;
  }
  if (s.state === 'FEEDBACK') return `Contact form on PC${LAST_PC}`;
  if (s.state === 'INTERRUPTED') return `Interrupted${(s as any).interrupted_station ? ` on PC${(s as any).interrupted_station}` : s.intro_done_at ? ' after Phase 0' : ' during the introduction'}`;
  return STATE_LABELS[s.state];
}

/** the station a visitor is at (PC1..PC6), or the laptop */
export function whereText(s: VisitorSession): string {
  if (s.segment === 'intro' || s.state === 'INTRO_PLAYING') return 'Laptop';
  if (s.station) return `PC${s.station}`;
  return '—';
}

/** where a waiting visitor stands, from the real state only (no invented times) */
export function readiness(client: ShowClient, s: VisitorSession): string {
  const snap = client.snap;
  if (!snap) return '';
  if (s.state === 'QUEUED') {
    const line = snap.sessions.filter((x) => x.state === 'QUEUED');
    const n = line.findIndex((x) => x.session_id === s.session_id) + 1;
    const busy = client.session(snap.laptop.owner);
    return n === 1 ? (busy ? `Next on the laptop, after ${busy.company_name}'s introduction` : 'Next on the laptop') : `${ordinal(n)} in line for the laptop`;
  }
  if (s.state === 'WAITING' && s.want) {
    const st = snap.stations.find((x) => x.station === s.want);
    const n = s.queue_position ?? 1;
    const owner = client.session(st?.owner);
    if (n === 1 && st?.blocked) return st.blocked;
    if (n === 1 && !owner) return `Starting on PC${s.want}…`;
    if (n === 1 && owner) return `Next for PC${s.want}, after ${owner.company_name}${owner.state === 'FEEDBACK' ? ' (giving feedback)' : ''}`;
    return `${ordinal(n)} in line for PC${s.want}`;
  }
  return '';
}

function ordinal(n: number) {
  return n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

const STATE_STYLE: Record<string, string> = {
  QUEUED: 'bg-nebula-surface-700/70 text-nebula-warmgrey',
  INTRO_PLAYING: 'bg-nebula-teal-dark/70 text-nebula-sage',
  WAITING: 'bg-amber-900/50 text-amber-200',
  PRESENTING: 'bg-nebula-teal-dark text-white',
  PAUSED: 'bg-nebula-plum/70 text-nebula-blush',
  FEEDBACK: 'bg-nebula-plum/60 text-white',
  COMPLETED: 'bg-nebula-surface-800 text-nebula-slate',
  CANCELLED: 'bg-nebula-surface-800 text-nebula-slate',
  INTERRUPTED: 'bg-nebula-crimson/40 text-nebula-blush',
};

/** tunnel: the visitor is at its cabinet and the film has not started (waiting for Bring down, or the monitor is coming down) */
const robotWaits = (s: VisitorSession) => s.segment === 'station' && (s.robot === 'up' || s.robot === 'lowering');

export const StateBadge: React.FC<{ s: VisitorSession }> = ({ s }) => (
  <span className={`inline-block whitespace-nowrap px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider ${STATE_STYLE[s.state] || ''}`} data-state={s.state}>
    {robotWaits(s) ? (s.robot === 'up' ? `Ready at ${robotOfPhase(s.station) ?? `PC${s.station}`}` : 'Coming down') : s.state === 'PAUSED' && s.explain ? 'Explaining' : STATE_LABELS[s.state]}
  </span>
);

export const Progress: React.FC<{ client: ShowClient; s: VisitorSession }> = ({ client, s }) => {
  if (!s.durations) return null;
  const total = s.durations.reduce((a, b) => a + b, 0);
  const t = TERMINAL.includes(s.state) || s.state === 'FEEDBACK' ? total : client.filmTime(s);
  let acc = 0;
  return (
    <div className="space-y-1">
      <div className="relative h-1.5 rounded-full bg-nebula-surface-700/70 overflow-hidden">
        <div className="absolute inset-y-0 left-0 bg-nebula-sage" style={{ width: `${Math.min(100, (t / total) * 100)}%` }} />
        {s.durations.slice(0, -1).map((d, i) => {
          acc += d;
          return <span key={i} className="absolute inset-y-0 w-px bg-[#0e0b0d]" style={{ left: `${(acc / total) * 100}%` }} />;
        })}
      </div>
      <div className="flex justify-between text-[10px] font-mono text-nebula-slate">
        <span>Elapsed {fmtTime(t)}</span>
        <span>{s.remaining !== null && s.remaining !== undefined ? `This phase ${fmtTime(phaseLeft(client, s))} left · ` : ''}Total left {fmtTime(total - t)}</span>
      </div>
    </div>
  );
};

/** seconds left in the visitor's current phase, on its own clock */
export function phaseLeft(client: ShowClient, s: VisitorSession): number | null {
  const p = client.stagePosition(s.session_id);
  if (!p || !s.durations) return null;
  return Math.max(0, s.durations[p.idx] - p.t);
}

/** one action at a time, with the server's answer (refusals included) shown to the operator */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setOk(false);
    try {
      await fn();
      // the server accepted it: a short confirmation (the screens follow on their own)
      setOk(true);
      window.setTimeout(() => setOk(false), 2500);
    } catch (e: any) {
      setError(e?.message || 'That did not work.');
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, ok, run, setError };
}

const Btn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'go' | 'warn' | 'plain' }> = ({ tone = 'plain', className = '', ...rest }) => (
  <button
    {...rest}
    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
      tone === 'go'
        ? 'bg-nebula-teal-dark hover:bg-nebula-teal border-nebula-sage/40 text-white'
        : tone === 'warn'
          ? 'bg-nebula-plum/50 hover:bg-nebula-plum border-nebula-crimson/40 text-nebula-blush'
          : 'bg-nebula-surface-800 hover:bg-nebula-surface-700 border-nebula-sage/20 text-nebula-warmgrey'
    } ${className}`}
  />
);
export { Btn };

/** Tunnel cabinets (Phases 1-5 = robots M2-M6; Phase 6 has no robot): the team member's button. The robot passes the ball on, brings the
 *  monitor down, and the visitor's film starts when it is in front of them. */
export const BringDown: React.FC<{ client: ShowClient; s: VisitorSession }> = ({ client, s }) => {
  const { busy, error, run } = useAction();
  const t = client.snap?.tunnel;
  const k = s.station;
  const m = robotOfPhase(k);
  if (!t?.enabled || s.segment !== 'station' || !k || !m || (s.state !== 'PRESENTING' && s.state !== 'PAUSED') || !s.robot) return null;
  if (s.robot === 'down') return null; // the film is playing: the usual controls apply
  if (s.robot === 'lowering') {
    return (
      <div className="rounded-lg border border-nebula-sage/30 bg-nebula-teal/20 px-3 py-3 text-sm text-white flex items-center gap-2" data-testid="emp-lowering">
        <ArrowDownToLine className="w-4 h-4 animate-bounce" /> {m} is coming down. The film starts when it is in front of the visitor.
      </div>
    );
  }
  const pos = t.positions?.[String(k)];
  const why = !t.connected
    ? 'The robot controller is not connected.'
    : pos === 'out'
      ? `Robot ${m} is out of the game: check it.`
      : pos === 'lowering' || pos === 'down' || pos === 'raising'
        ? `${m} is still moving for the previous visitor: a moment.`
        : null;
  return (
    <div className="space-y-1.5" data-testid="emp-bring-down-box">
      <Btn tone="go" className="w-full min-h-[4rem] text-base" disabled={busy || !!why} onClick={() => run(() => client.bringDown(s.session_id))} data-testid="emp-bring-down">
        <ArrowDownToLine className="w-5 h-5" /> {busy ? 'Sending…' : `Bring down ${m}`}
      </Btn>
      <p className="text-[11px] text-nebula-coolgrey">
        {why ?? `Press when ${s.company_name} is standing at cabinet ${m}. The ball is passed on first, then the Phase ${k} film plays.`}
      </p>
      {error && <p className="text-[11px] text-nebula-blush">{error}</p>}
    </div>
  );
};

/** the phase label of a stage (0 = the laptop's Welcome and Phase 0; k = Phase k on PC k) */
const phaseName = (stage: number) => `Phase ${stage}`;

/** where Next takes a visitor on stage `stage` (0 = the laptop's Phase 0) */
const nextLabel = (stage: number) => (stage >= LAST_PC ? `Contact form on PC${LAST_PC}` : `Phase ${stage + 1} on PC${stage + 1}`);

/** why Previous is not possible now (null: it is), from the live station state; the server checks it again */
function previousBlocked(client: ShowClient, s: VisitorSession, stage: number): string | null {
  if (stage === 0) return 'Phase 0 is the first phase';
  if (stage === 1) return 'Phase 0 was on the laptop';
  const st = client.snap?.stations.find((x) => x.station === stage - 1);
  if (!st) return null;
  if (st.owner && st.owner !== s.session_id) return `PC${stage - 1} is in use by ${client.session(st.owner)?.company_name || 'another visitor'}`;
  if (st.blocked || st.state === 'OFFLINE') return `PC${stage - 1} is offline`;
  if (st.next && st.next !== s.session_id) return `${client.session(st.next)?.company_name || 'Someone'} is waiting for PC${stage - 1}`;
  return null;
}

/**
 * Pause / Resume / Explain and Previous / Next for one visitor; the server checks who may press them.
 *
 * - Next ends the current phase now; the visitor moves to the next PC when it is free (after Phase 6: the contact
 *   form). Previous goes back to the previous phase on its own PC, from its start - only when that PC is free and
 *   nobody waits for it (never on PC1: Phase 0 played on the laptop). Restart replays the current phase.
 * - The layout never shifts: Pause and Resume share one slot, Explain keeps its own (disabled while paused), and
 *   Previous / Next are two fixed halves of their own row. (In the first pipeline version "Next" slid into Explain's
 *   place while the visitor was paused, so a second tap ended the phase.)
 * - Previous, Next and Restart ask for confirmation; every command names the phase and station generation it was
 *   pressed on (a stale or repeated tap is ignored by the server), and each press is followed by a short pause.
 */
export const SessionControls: React.FC<{ client: ShowClient; s: VisitorSession; admin?: boolean; big?: boolean }> = ({ client, s, admin, big }) => {
  const { busy, error, ok, run } = useAction();
  const [cool, setCool] = useState(false);
  const id = s.session_id;
  const snap = client.snap;
  const sz = big ? 'py-3 text-sm' : '';
  const live = s.state === 'INTRO_PLAYING' || s.state === 'PRESENTING' || s.state === 'PAUSED';
  // the phase it is on, from the server's own record (never from a locally computed position)
  const stage = s.segment === 'intro' ? 0 : s.station ?? null;
  const gen = s.segment === 'station' && s.station ? snap?.stations.find((x) => x.station === s.station)?.generation ?? null : null;
  const off = busy || cool;
  const press = (fn: () => Promise<unknown>) => {
    if (off) return;
    setCool(true);
    window.setTimeout(() => setCool(false), 1200);
    void run(fn);
  };
  // allocation is automatic; only the admin can start a visitor on a station that is offline
  const target = s.state === 'WAITING' && s.want ? snap?.stations.find((x) => x.station === s.want) : undefined;
  const canForce = !!admin && !!target && !target.owner && !!target.blocked && target.next === id;
  const paused = s.state === 'PAUSED';
  const prevWhy = stage !== null ? previousBlocked(client, s, stage) : null;
  const where = stage === null ? '' : stage === 0 ? 'Laptop' : `PC${stage}`;
  const waits = robotWaits(s); // nothing to pause, explain or restart until the film has started
  const status = busy ? 'Sending…' : waits ? (s.robot === 'up' ? 'Waiting for Bring down' : 'Monitor coming down') : paused ? (s.explain ? 'Paused to explain' : 'Paused') : s.state === 'INTRO_PLAYING' || s.state === 'PRESENTING' ? 'Playing' : '';
  const tall = big ? 'min-h-[3.25rem] text-sm' : '';

  return (
    <div className="space-y-2" data-testid={`controls-${id}`}>
      {live && stage !== null && (
        <>
          <div className="flex flex-wrap gap-1.5" data-testid="ctl-playback">
            {paused ? (
              <Btn tone="go" className={`${sz} w-[13.5rem] shrink-0 whitespace-nowrap`} disabled={off} onClick={() => press(() => client.resume(id))} data-testid="ctl-resume">
                <Play className="w-3.5 h-3.5" /> {s.explain ? 'Resume after explaining' : 'Resume'}
              </Btn>
            ) : (
              <Btn className={`${sz} w-[13.5rem] shrink-0 whitespace-nowrap`} disabled={off || waits} onClick={() => press(() => client.pause(id))} data-testid="ctl-pause">
                <Pause className="w-3.5 h-3.5" /> Pause
              </Btn>
            )}
            <Btn className={sz} disabled={off || paused || waits} onClick={() => press(() => client.pause(id, true))} title="Pause to explain; resume from the same moment" data-testid="ctl-explain">
              <MessageCircle className="w-3.5 h-3.5" /> Explain
            </Btn>
          </div>
          <div className="pt-2 border-t border-white/5 space-y-1.5" data-testid="ctl-phase">
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-widest">
              <span className="text-white" data-testid="ctl-now">
                {phaseName(stage)} · {where}
              </span>
              <span className={`shrink-0 ${paused ? 'text-nebula-blush' : 'text-nebula-sage'}`} data-testid="ctl-status">
                {status}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Btn
                className={`${tall} flex-col !items-stretch text-left !gap-0.5 min-w-0`}
                disabled={off || !!prevWhy}
                title={prevWhy || `Go back to ${phaseName(stage - 1)} on PC${stage - 1}, from its start`}
                data-testid="ctl-prev"
                onClick={() =>
                  window.confirm(`Go back to ${phaseName(stage - 1)} for ${s.company_name}? It plays from its start on PC${stage - 1}, and ${where} is freed.`) &&
                  press(() => client.goto(id, stage - 1, stage, gen, 'previous'))
                }
              >
                <span className="inline-flex items-center gap-1">
                  <ChevronLeft className="w-4 h-4" /> Previous
                </span>
                <span className="text-[10px] font-normal opacity-80 truncate" data-testid="ctl-prev-note">
                  {prevWhy || `${phaseName(stage - 1)} on PC${stage - 1}`}
                </span>
              </Btn>
              <Btn
                tone="go"
                className={`${tall} flex-col !items-stretch text-right !gap-0.5 min-w-0`}
                disabled={off}
                title={`End ${phaseName(stage)} now and continue to ${nextLabel(stage)}`}
                data-testid="ctl-next"
                onClick={() =>
                  window.confirm(
                    `Next for ${s.company_name}: end ${phaseName(stage)} now? ` +
                      (stage >= LAST_PC ? `The contact form opens on PC${LAST_PC}.` : `${phaseName(stage + 1)} starts on PC${stage + 1} as soon as it is free.`),
                  ) && press(() => client.goto(id, stage + 1, stage, gen, 'next'))
                }
              >
                <span className="inline-flex items-center justify-end gap-1">
                  Next <ChevronRight className="w-4 h-4" />
                </span>
                <span className="text-[10px] font-normal opacity-80 truncate" data-testid="ctl-next-note">{nextLabel(stage)}</span>
              </Btn>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={off || waits}
                data-testid="ctl-restart"
                onClick={() => window.confirm(`Restart ${phaseName(stage)} for ${s.company_name} from its start?`) && press(() => client.goto(id, stage, stage, gen, 'restart'))}
                className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] text-nebula-coolgrey hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Restart this phase
              </button>
            </div>
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-1.5">
        {canForce && (
          <Btn
            tone="warn"
            className={sz}
            disabled={off}
            onClick={() =>
              window.confirm(`Start ${s.company_name} on PC${target!.station} now? It is offline, so Phase ${target!.station} will not be shown.`) &&
              press(() => client.play(id, true))
            }
            data-testid="ctl-start-anyway"
          >
            <Play className="w-3.5 h-3.5" /> Start anyway
          </Btn>
        )}
        {s.state === 'FEEDBACK' && (
          <Btn
            disabled={off}
            className={sz}
            onClick={() => window.confirm(`Close ${s.company_name}'s contact form without details and release PC${LAST_PC}?`) && press(() => client.closeFeedback(id))}
            data-testid="ctl-close-feedback"
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Complete without contact details
          </Btn>
        )}
        {s.state === 'INTERRUPTED' && admin && (
          <Btn tone="go" className={sz} disabled={off} onClick={() => press(() => client.recover(id))} data-testid="ctl-recover">
            <RotateCcw className="w-3.5 h-3.5" /> Recover ({s.intro_done_at ? `replay Phase ${((s as any).interrupted_station || (s as any).interrupted_want || 1) + 1}` : 'restart introduction'})
          </Btn>
        )}
        {busy && <Loader2 className="w-4 h-4 animate-spin text-nebula-sage self-center" />}
      </div>
      {s.state === 'WAITING' && <p className="text-[11px] text-nebula-coolgrey">{readiness(client, s)}</p>}
      {(s as any).last_error && <p className="text-[11px] text-nebula-blush" data-testid="ctl-last-error">Not applied: {(s as any).last_error.reason}</p>}
      {error && <p className="text-[11px] text-nebula-blush" role="alert">{error}</p>}
      {ok && !error && <p className="text-[11px] text-nebula-sage" role="status" data-testid="action-ok">Done · every screen updates on its own</p>}
    </div>
  );
};

export const Logo: React.FC<{ s: VisitorSession; size?: number }> = ({ s, size = 36 }) => (
  <div className="shrink-0 rounded-lg bg-white/95 flex items-center justify-center overflow-hidden" style={{ width: size, height: size }}>
    {s.logo_url ? (
      <img src={backendApiUrl(s.logo_url)} alt="" className="max-w-[85%] max-h-[85%] object-contain" />
    ) : (
      <span className="text-[#0e0b0d] font-bold text-sm">{s.company_name.slice(0, 1)}</span>
    )}
  </div>
);

export interface CompanyProfile {
  company_id: string | null;
  name: string;
  verified: boolean;
  generic: boolean;
  status: 'ready' | 'partial';
  summary: string;
  greeting: string;
  what_it_does: string;
  industry: string;
  sub_industry: string;
  products: string[];
  services: string[];
  technologies: string[];
  operations: string[];
  locations: string[];
  activities: string[];
  opportunities: { title: string; label: string }[];
  nebula_services: string[];
  sector: { id: string; name: string } | null;
  sources: { kind: string; label: string }[];
  notice: string;
}

const profileCache = new Map<string, CompanyProfile>();

/** the company profile retrieved at identification (same sources and record as the presentation) */
export async function fetchProfile(companyId: string | null | undefined, name: string): Promise<CompanyProfile> {
  const key = `${companyId || ''}|${name}`;
  const hit = profileCache.get(key);
  if (hit && hit.status === 'ready') return hit;
  const q = new URLSearchParams({ name });
  if (companyId) q.set('company_id', companyId);
  const r = await fetch(backendApiUrl(`/api/v1/visitor/company/profile?${q}`));
  const p = (await r.json()) as CompanyProfile;
  profileCache.set(key, p);
  return p;
}

/** Company information for an employee or the admin (collapsed until opened). */
const KIND: Record<string, string> = {
  INTRO_STARTED: 'Started', PHASE_STARTED: 'Started', PHASE_COMPLETED: 'Completed', PHASE_REPLAYED: 'Replayed',
  COMMAND_IGNORED: 'Click ignored', PHASE_START_REFUSED: 'Start refused', JOURNEY_COMPLETED: 'Journey completed',
};
const ph = (n: number | null | undefined) => (n === null || n === undefined ? '' : `Phase ${n}`);

/** The visitor's phase transition history (newest last): what moved it, from where to where, and the result. */
export const TransitionList: React.FC<{ s: VisitorSession }> = ({ s }) => {
  const [open, setOpen] = React.useState(false);
  const list = ((s as any).transitions || []) as any[];
  if (!list.length) return null;
  return (
    <div className="text-[11px]" data-testid="transitions">
      <button onClick={() => setOpen((o) => !o)} className="text-nebula-sage hover:text-white cursor-pointer">
        {open ? 'Hide phase history' : `Phase history (${list.length})`}
      </button>
      {open && (
        <ol className="mt-1 space-y-0.5 font-mono text-[10px]">
          {list.map((t) => (
            <li key={t.n} className={t.result === 'ok' ? 'text-nebula-coolgrey' : 'text-nebula-blush'} data-testid="transition" data-kind={t.kind}>
              {new Date(t.at * 1000).toLocaleTimeString()} · {KIND[t.kind] || t.kind} · {ph(t.from_phase)}{t.to_phase !== null && t.to_phase !== undefined ? ` → ${ph(t.to_phase)}` : ''}
              {t.to_station ? ` (PC${t.to_station})` : t.from_station ? ` (PC${t.from_station})` : ''} · {t.trigger}{t.employee_id ? ` ${t.employee_id}` : ''}
              {t.played !== undefined ? ` · played ${Math.round(t.played)}/${Math.round(t.planned)} s${t.early ? ' (ended early)' : ''}` : ''}
              {t.reason ? ` · ${t.reason}` : ''}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};

export const CompanyInfo: React.FC<{ s: VisitorSession }> = ({ s }) => {
  const [open, setOpen] = React.useState(false);
  const [p, setP] = React.useState<CompanyProfile | null>(null);
  React.useEffect(() => {
    if (!open || p) return;
    let gone = false;
    const companyId = s.company_id && !s.company_id.startsWith('visitor-') ? s.company_id : null;
    fetchProfile(companyId, s.company_name).then((x) => !gone && setP(x)).catch(() => {});
    return () => {
      gone = true;
    };
  }, [open, p, s.company_id, s.company_name]);
  const list = (label: string, xs: string[]) =>
    xs.length ? (
      <div><span className="text-nebula-slate">{label}: </span>{xs.join(' · ')}</div>
    ) : null;
  return (
    <div className="text-[11px]" data-testid="company-info">
      <button onClick={() => setOpen((o) => !o)} className="text-nebula-sage hover:text-white cursor-pointer">
        {open ? 'Hide company information' : 'Company information'}
      </button>
      {open && (
        <div className="mt-1.5 space-y-1 rounded-lg bg-nebula-surface-800/60 p-2.5 text-nebula-warmgrey" data-testid="company-profile">
          {!p ? (
            <div className="text-nebula-coolgrey">Loading…</div>
          ) : (
            <>
              <div className="text-white">{p.summary}</div>
              {p.what_it_does && p.what_it_does !== p.summary && <div>{p.what_it_does}</div>}
              {list('Industry', [p.industry, p.sub_industry].filter(Boolean))}
              {list('Products', p.products)}
              {list('Services', p.services)}
              {list('Technologies', p.technologies)}
              {list('Operations', p.operations)}
              {list('Locations', p.locations)}
              {list('Markets & customers', p.activities)}
              {list('NEBULA services', p.nebula_services)}
              {p.opportunities.length > 0 && (
                <div><span className="text-nebula-slate">Opportunities ({p.opportunities[0].label}): </span>{p.opportunities.map((o) => o.title).join(' · ')}</div>
              )}
              {p.notice && <div className="text-nebula-blush">{p.notice}</div>}
              <div className="text-nebula-slate">Sources: {p.sources.map((x) => x.label).join(' · ') || 'none (not verified)'}</div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
