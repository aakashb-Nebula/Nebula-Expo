/**
 * Employee phone page (/employee). Sign in with an employee ID (NKL1, NKL2, ... as configured; no password for this
 * exhibition). An employee claims visitors, sees their company information, follows them from the laptop introduction
 * to the displays (the hand-over is automatic), and pauses / explains / resumes only their own visitors (the server
 * refuses anything else). They are told when their visitor starts on the displays.
 */
import React, { useEffect, useRef, useState } from 'react';
import { BellRing, LogOut, UserCheck, UserMinus } from 'lucide-react';
import { ShowClient, VisitorSession, useShowClient, useTick, fmtTime } from './showClient';
import { backendApiUrl } from '../services/backendUrl';
import { BringDown, Btn, CompanyInfo, Logo, Progress, SessionControls, StateBadge, phaseLeft, phaseText, readiness, useAction, whereText } from './ui';
import { robotOfPhase } from './tunnel/robots';

const KEY = 'nebula.employee';
const readId = () => {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export const EmployeeApp: React.FC = () => {
  const [emp, setEmp] = useState<string | null>(readId);
  const [known, setKnown] = useState<{ id: string; name: string }[] | null>(null);
  useEffect(() => {
    fetch(backendApiUrl('/api/v1/show/config'))
      .then((r) => r.json())
      .then((c) => setKnown(c.employees || []))
      .catch(() => setKnown([]));
  }, []);
  const canonical = known?.find((e) => e.id.toLowerCase() === (emp || '').toLowerCase())?.id ?? null;
  const valid = !!canonical;
  const client = useShowClient('employee', { employee: canonical });

  const signOut = () => {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      /* private mode: nothing stored */
    }
    setEmp(null);
  };

  const phones = usePhoneServer();
  if (phones === 'off') {
    return (
      <Shell>
        <div className="p-6 pt-16 space-y-3" data-testid="emp-phones-off">
          <h1 className="text-2xl font-bold text-white">Not started yet</h1>
          <p className="text-sm text-nebula-coolgrey">The phone server is not started. On the laptop, open the robot panel, go to <b>Phones</b> and press <b>Start phone server</b>. This page opens by itself then.</p>
        </div>
      </Shell>
    );
  }
  if (!known) return <Shell><p className="text-sm text-nebula-coolgrey p-6">Connecting…</p></Shell>;
  if (!valid || !client) {
    return (
      <Shell>
        <SignIn
          known={known}
          onSignIn={(id) => {
            try {
              window.localStorage.setItem(KEY, id);
            } catch {
              /* still signed in for this page */
            }
            setEmp(id);
          }}
        />
      </Shell>
    );
  }
  return (
    <Shell>
      <Dashboard client={client} emp={canonical!} name={known.find((e) => e.id === canonical)?.name || canonical!} onSignOut={signOut} />
    </Shell>
  );
};

/**
 * "Start phone server" on the laptop's robot panel: until it is pressed, this page does not open on the phones.
 * The laptop itself is never held back, and without the robot brain the page works as it always did.
 */
function usePhoneServer(): 'on' | 'off' | 'unknown' {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  const [st, setSt] = useState<'on' | 'off' | 'unknown'>('unknown');
  useEffect(() => {
    if (local) return;
    let stop = false;
    const ask = () =>
      fetch('/tunnel/api/phones', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => !stop && setSt(d && typeof d.on === 'boolean' ? (d.on ? 'on' : 'off') : 'unknown'))
        .catch(() => !stop && setSt('unknown'));
    ask();
    const t = window.setInterval(ask, 3000);
    return () => {
      stop = true;
      window.clearInterval(t);
    };
  }, [local]);
  return local ? 'on' : st;
}

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-screen bg-nebula-surface-950 text-nebula-warmgrey" data-testid="employee-app">
    <div className="max-w-md mx-auto">{children}</div>
  </div>
);

const SignIn: React.FC<{ known: { id: string; name: string }[]; onSignIn: (id: string) => void }> = ({ known, onSignIn }) => {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const go = () => {
    const hit = known.find((e) => e.id.toLowerCase() === v.trim().toLowerCase());
    if (hit) onSignIn(hit.id);
    else setErr(`“${v.trim()}” is not an employee ID here. Use ${known.map((e) => e.id).slice(0, 3).join(', ')}, …`);
  };
  return (
    <div className="p-6 pt-16 space-y-6">
      <div>
        <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-nebula-sage">NEBULA KnowLab × ECI</p>
        <h1 className="mt-1 text-2xl font-bold text-white">Employee sign-in</h1>
      </div>
      <input
        value={v}
        onChange={(e) => {
          setV(e.target.value);
          setErr('');
        }}
        onKeyDown={(e) => e.key === 'Enter' && go()}
        placeholder={`Employee ID (e.g. ${known[0]?.id || 'NKL1'})`}
        autoCapitalize="none"
        autoCorrect="off"
        className="w-full px-4 py-3 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white text-base placeholder-nebula-coolgrey focus:outline-none focus:border-nebula-teal"
        data-testid="emp-id"
      />
      <Btn tone="go" className="w-full py-3 text-sm" onClick={go} data-testid="emp-signin">Sign in</Btn>
      {err && <p className="text-sm text-nebula-blush">{err}</p>}
    </div>
  );
};

const Dashboard: React.FC<{ client: ShowClient; emp: string; name: string; onSignOut: () => void }> = ({ client, emp, name, onSignOut }) => {
  useTick(1000);
  const snap = client.snap;
  const open = (snap?.sessions ?? []).filter((s) => !['COMPLETED', 'CANCELLED'].includes(s.state));
  const mine = open.filter((s) => s.employee_id === emp);
  const free = open.filter((s) => !s.employee_id);
  const others = open.filter((s) => s.employee_id && s.employee_id !== emp);
  const recent = (snap?.sessions ?? []).filter((s) => s.employee_id === emp && s.state === 'COMPLETED').slice(-3);
  // real-time notices about my visitors (queued, allocated, moved on, phase done, reached PC6, feedback, errors)
  const [notices, setNotices] = useState<{ key: number; text: string; warn?: boolean }[]>([]);
  const ev = snap?.event;
  useEffect(() => {
    if (!ev || !ev.session_id) return;
    const v = client.session(ev.session_id);
    if (!v || v.employee_id !== emp) return;
    const k = ev.station;
    const c = v.company_name;
    const text: Record<string, string> = {
      VISITOR_QUEUED: `${c} is in the queue for the laptop`,
      INTRO_COMPLETED: `${c} finished Phase 0 on the laptop`,
      VISITOR_WAITING: `${c} is waiting for Phase ${k ?? 1} (PC${k ?? 1})`,
      STATION_ALLOCATED: (ev as any).previous ? `${c} went back to Phase ${k} on PC${k}` : k === 6 ? `${c} reached PC6 · Phase 6` : `${c} started Phase ${k} on PC${k}`,
      PHASE_COMPLETED: k ? `${c} finished Phase ${k} on PC${k}` : `${c} finished Phase 0 on the laptop`,
      FEEDBACK_REQUESTED: `${c}: contact form open on PC6`,
      CONTACT_SUBMITTED: `${c} shared contact details · journey complete`,
      FEEDBACK_CLOSED: `${c}: journey closed without contact details`,
      SESSION_INTERRUPTED: `${c} was interrupted on PC${k} · the admin can recover`,
      SESSION_CANCELLED: `${c} was removed by the admin`,
    };
    const t = text[ev.type];
    if (!t) return;
    setNotices((n) => [{ key: ev.event_id, text: t, warn: ev.type === 'SESSION_INTERRUPTED' || ev.type === 'SESSION_CANCELLED' }, ...n.filter((x) => x.key !== ev.event_id)].slice(0, 4));
    try {
      navigator.vibrate?.(ev.type === 'STATION_ALLOCATED' ? [200, 100, 200] : 120);
    } catch {
      /* not supported */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ev?.event_id]);
  const stations = snap?.stations ?? [];

  return (
    <div className="p-4 pb-28 space-y-5" data-testid="emp-dashboard" data-employee={emp}>
      <header className="sticky top-0 z-40 -mx-4 px-4 py-3 flex items-center gap-3 bg-nebula-surface-950/95 backdrop-blur border-b border-nebula-sage/10">
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-nebula-sage">Employee</p>
          <h1 className="text-lg font-bold text-white truncate">{name} <span className="text-nebula-slate font-normal text-sm">({emp})</span></h1>
          <p className="text-[11px] flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${client.socketOpen ? 'bg-nebula-sage' : 'bg-nebula-crimson animate-pulse'}`} />
            {client.socketOpen ? 'Online' : 'Reconnecting…'}
          </p>
        </div>
        <button onClick={onSignOut} className="p-2 rounded-lg bg-nebula-surface-800 border border-nebula-sage/20 cursor-pointer" title="Sign out" data-testid="emp-signout">
          <LogOut className="w-4 h-4" />
        </button>
      </header>

      {/* notices float over the bottom of the screen: a new one never pushes the buttons away from a finger */}
      {notices.length > 0 && (
        <div className="fixed bottom-3 left-3 right-3 z-50 max-w-md mx-auto space-y-1 pointer-events-none" data-testid="emp-notices">
          {notices.slice(0, 2).map((n, i) => (
            <div key={n.key} className={`rounded-xl border p-2.5 flex items-center gap-2 text-sm shadow-2xl backdrop-blur-md ${i === 0 ? '' : 'opacity-70 text-xs'} ${n.warn ? 'border-nebula-crimson/50 bg-nebula-plum/90 text-nebula-blush' : 'border-amber-400/40 bg-[#2a2016]/95 text-amber-100'}`}
              data-testid={i === 0 ? 'emp-alert' : undefined} role="status">
              <BellRing className="w-4 h-4 shrink-0" /> {n.text}
            </div>
          ))}
        </div>
      )}

      {/* the live pipeline: who is on which PC */}
      <div className="rounded-xl border border-nebula-surface-700/60 p-3 text-xs" data-testid="emp-pipeline">
        <div className="flex justify-between mb-1.5">
          <span className="text-nebula-slate">Laptop</span>
          <span>{snap?.laptop.owner ? `Introducing ${client.session(snap.laptop.owner)?.company_name ?? ''}` : 'Free'}</span>
        </div>
        <table className="w-full">
          <tbody>
            {stations.map((st) => {
              const v = client.session(st.owner);
              const left = v ? phaseLeft(client, v) : null;
              const mineHere = v?.employee_id === emp;
              return (
                <tr key={st.station} className={mineHere ? 'text-white' : 'text-nebula-coolgrey'} data-testid={`emp-station-${st.station}`} data-owner={st.owner || ''}>
                  <td className="py-0.5 font-mono w-10">PC{st.pc}</td>
                  <td className="py-0.5 w-16 text-nebula-slate">{st.phase}</td>
                  <td className="py-0.5 truncate">{v ? `${v.company_name}${mineHere ? ' ★' : ''}` : st.state === 'OFFLINE' ? 'Offline' : 'Available'}</td>
                  <td className="py-0.5 text-right font-mono">{left !== null ? fmtTime(left) : v ? (v.state === 'FEEDBACK' ? 'Feedback' : v.state === 'WAITING' ? 'Done' : '') : ''}</td>
                  <td className="py-0.5 pl-2 text-right font-mono text-nebula-slate w-12" data-testid={`emp-queue-${st.station}`}>{st.queue.length ? `+${st.queue.length} wait` : ''}</td>
                  {snap?.tunnel?.enabled && <td className="py-1 pl-2 text-right w-[4.5rem]">{robotOfPhase(st.station) ? <StartPhase client={client} emp={emp} k={st.station} v={v} /> : <span className="text-[10px] font-mono text-nebula-slate" title="No robot: this phase plays as soon as the visitor arrives">Auto</span>}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className="space-y-2">
        <h2 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate">My visitors ({mine.length})</h2>
        {mine.length ? mine.map((s) => <Mine key={s.session_id} client={client} s={s} />) : <p className="text-xs text-nebula-coolgrey">None yet. Claim a visitor below.</p>}
        {recent.map((s) => (
          <p key={s.session_id} className="text-[11px] text-nebula-slate">{s.company_name} · completed · {s.feedback === 'contact' ? 'contact details shared' : 'no contact details'}</p>
        ))}
      </section>

      <section className="space-y-2" data-testid="emp-available">
        <h2 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate">Available visitors ({free.length})</h2>
        {free.length ? free.map((s) => <Claimable key={s.session_id} client={client} s={s} />) : <p className="text-xs text-nebula-coolgrey">No unassigned visitors.</p>}
      </section>

      {others.length > 0 && (
        <section className="space-y-1.5">
          <h2 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate">Other visitors</h2>
          {others.map((s) => (
            <div key={s.session_id} className="flex items-center gap-2 text-xs" data-session={s.session_id}>
              <Logo s={s} size={22} />
              <span className="text-white truncate">{s.company_name}</span>
              <span className="text-nebula-slate truncate">· {s.employee_name}</span>
              <span className="ml-auto"><StateBadge s={s} /></span>
            </div>
          ))}
        </section>
      )}

    </div>
  );
};

/**
 * The Start button of one phase: the team member presses it when their visitor stands at that cabinet. The robot
 * passes the ball on if it has it, brings the monitor down, the phase film plays, and the monitor goes back up.
 */
const StartPhase: React.FC<{ client: ShowClient; emp: string; k: number; v: VisitorSession | null | undefined }> = ({ client, emp, k, v }) => {
  const { busy, error, run } = useAction();
  const pos = client.snap?.tunnel?.positions?.[String(k)];
  const here = !!v && v.segment === 'station' && (v.state === 'PRESENTING' || v.state === 'PAUSED');
  const why = !client.snap?.tunnel?.connected
    ? 'The robot brain is not connected'
    : !here
      ? 'No visitor at this phase yet'
      : v!.employee_id !== emp
        ? 'This visitor is with another team member'
        : v!.robot === 'lowering'
          ? 'Coming down'
          : v!.robot === 'down'
            ? 'The film is playing'
            : pos === 'out'
              ? `Robot ${robotOfPhase(k)} is out of the game`
              : pos && pos !== 'up'
                ? 'Still moving for the previous visitor'
                : '';
  const label = busy ? '…' : here && v!.robot === 'lowering' ? 'Coming' : here && v!.robot === 'down' ? 'Playing' : 'Start';
  return (
    <button
      className="w-full px-2 py-2 rounded-lg text-xs font-bold border cursor-pointer bg-nebula-teal-dark border-nebula-sage/40 text-white disabled:bg-nebula-surface-800 disabled:border-nebula-sage/20 disabled:text-nebula-slate disabled:cursor-not-allowed"
      disabled={busy || !!why} title={error || why || `Bring ${robotOfPhase(k)} down and play Phase ${k}`} data-testid={`emp-start-${k}`} data-why={why}
      onClick={() => v && run(() => client.bringDown(v.session_id))}>
      {label}
    </button>
  );
};

const Mine: React.FC<{ client: ShowClient; s: VisitorSession }> = ({ client, s }) => {
  const { busy, error, run } = useAction();
  return (
    <div className="rounded-xl border border-nebula-sage/25 bg-nebula-surface-900/60 p-3 space-y-3" data-testid="emp-mine" data-session={s.session_id} data-state={s.state}>
      <div className="flex items-center gap-3">
        <Logo s={s} />
        <div className="min-w-0 flex-1">
          <div className="font-bold text-white truncate">{s.company_name}</div>
          <div className="font-mono text-[10px] text-nebula-slate truncate" title={s.session_id}>{s.session_id}</div>
        </div>
        <StateBadge s={s} />
      </div>
      <div className="text-xs space-y-0.5">
        <div><span className="text-nebula-slate">Now: </span><span data-testid="emp-phase">{phaseText(client, s)}</span></div>
        <div className="font-mono text-[11px]" data-testid="emp-where">
          <span className="text-nebula-slate">Station: </span>{whereText(s)}
          {s.queue_position ? <span> · #{s.queue_position} in line{s.want ? ` for PC${s.want}` : ' for the laptop'}</span> : null}
          {phaseLeft(client, s) !== null ? <span> · {fmtTime(phaseLeft(client, s))} left</span> : null}
        </div>
        {readiness(client, s) && <div className="text-nebula-coolgrey">{readiness(client, s)}</div>}
        {s.template?.name && <div className="text-nebula-slate">Template: {s.template.name}{s.template.subsector ? ` · ${s.template.subsector}` : ''}</div>}
        {s.state === 'FEEDBACK' && <div className="text-nebula-blush">Contact form open on PC6</div>}
      </div>
      <Journey s={s} />
      <Progress client={client} s={s} />
      <BringDown client={client} s={s} />
      <SessionControls client={client} s={s} big />
      <CompanyInfo s={s} />
      <div className="flex justify-end">
        <button disabled={busy} onClick={() => window.confirm(`Release ${s.company_name}? Another employee can then claim them.`) && run(() => client.release(s.session_id))}
          className="inline-flex items-center gap-1 text-[11px] text-nebula-coolgrey hover:text-white cursor-pointer" data-testid="emp-release">
          <UserMinus className="w-3.5 h-3.5" /> Release
        </button>
      </div>
      {error && <p className="text-[11px] text-nebula-blush">{error}</p>}
    </div>
  );
};

/** the visitor's journey at a glance: Phase 0 on the laptop, then PC1..PC6 (done, now, next) */
const Journey: React.FC<{ s: VisitorSession }> = ({ s }) => {
  const done = new Set<number>([...(s.intro_done_at ? [0] : []), ...((s as any).phases_done || [])]);
  const now = s.segment === 'intro' || s.state === 'INTRO_PLAYING' ? 0 : s.state === 'FEEDBACK' ? 7 : s.station ?? null;
  return (
    <div className="flex items-center gap-1" data-testid="emp-journey" aria-label="Journey: phases 0 to 6, then the contact form">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
        const isNow = now === k;
        const isDone = done.has(k) || (k === 7 && s.state === 'COMPLETED');
        return (
          <div key={k} className="flex-1 flex flex-col items-center gap-1">
            <span className={`h-2 w-full rounded-full ${isNow ? 'bg-nebula-teal animate-pulse' : isDone ? 'bg-nebula-sage' : s.want === k ? 'bg-amber-400/60' : 'bg-nebula-surface-700'}`} />
            <span className={`text-[9px] font-mono ${isNow ? 'text-white' : 'text-nebula-slate'}`}>{k === 7 ? 'Form' : k === 0 ? 'P0' : `P${k}`}</span>
          </div>
        );
      })}
    </div>
  );
};

const Claimable: React.FC<{ client: ShowClient; s: VisitorSession }> = ({ client, s }) => {
  const { busy, error, run } = useAction();
  return (
    <div className="rounded-xl border border-nebula-surface-700/60 p-3 space-y-1.5" data-testid="emp-free" data-session={s.session_id}>
      <div className="flex items-center gap-3">
        <Logo s={s} size={28} />
        <div className="min-w-0 flex-1">
          <div className="text-sm text-white truncate">{s.company_name}</div>
          <div className="text-[11px] text-nebula-coolgrey truncate">{readiness(client, s) || phaseText(client, s)}</div>
        </div>
        <Btn tone="go" disabled={busy} onClick={() => run(() => client.claim(s.session_id))} data-testid="emp-claim">
          <UserCheck className="w-3.5 h-3.5" /> Claim
        </Btn>
      </div>
      <CompanyInfo s={s} />
      {error && <p className="text-[11px] text-nebula-blush">{error}</p>}
    </div>
  );
};
