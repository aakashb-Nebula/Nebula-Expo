/**
 * Admin application (/controller): the master control of the exhibition, separate from the visitor application (/).
 * It monitors the six independent stations (PC1..PC6), every visitor with its phase, station and queue position, the
 * waiting line of each phase, the laptop and the employees, and overrides anything: pause / resume / Explain / replay /
 * end phase for any visitor, reassign, reorder, skip, remove, recover, start anyway, reload or reset one station, reset
 * all. It has no company search and never identifies or introduces a visitor: only the visitor application does.
 *
 * Admin rights are decided by the server: this page opened on the laptop itself, or (another device) an employee ID
 * configured with "admin": true.
 */
import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Laptop, MonitorPlay, ShieldAlert, SkipForward, Trash2, Users } from 'lucide-react';
import { ShowClient, VisitorSession, useShowClient, useTick, STATE_LABELS, fmtTime } from './showClient';
import { Btn, CompanyInfo, Logo, PCS, Progress, SessionControls, StateBadge, TransitionList, phaseLeft, phaseText, readiness, useAction, whereText } from './ui';
import { ScreenMonitor } from './ScreenMonitor';
import { AddCompany } from './AddCompany';

const KEY = 'nebula.admin';
const stored = () => {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export const AdminApp: React.FC = () => {
  const [adminId, setAdminId] = useState<string | null>(stored);
  const client = useShowClient('controller', { employee: adminId });
  const [who, setWho] = useState<{ admin: boolean; employee: string | null } | null>(null);
  useEffect(() => {
    if (!client) return;
    client.get<{ admin: boolean; employee: string | null }>('whoami').then(setWho).catch(() => setWho({ admin: false, employee: null }));
  }, [client]);
  useTick(1000);
  if (!client) return null;
  const snap = client.snap;
  const all = snap?.sessions ?? [];
  const by = (st: string[]) => all.filter((s) => st.includes(s.state));
  const onLaptop = client.session(snap?.laptop.owner);
  const admin = !!who?.admin;
  const stations = snap?.stations ?? [];
  const active = all.filter((s) => !['COMPLETED', 'CANCELLED'].includes(s.state));
  const onStations = stations.map((st) => client.session(st.owner)).filter(Boolean) as VisitorSession[];

  return (
    <div className="min-h-screen bg-nebula-surface-950 text-nebula-warmgrey" data-testid="admin-app" data-admin={admin}>
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-nebula-sage/10 bg-nebula-surface-950/90 backdrop-blur">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-nebula-sage">NEBULA KnowLab × ECI · Admin</p>
          <h1 className="text-xl font-bold text-white">Exhibition control</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <Chip icon={<Laptop className="w-3.5 h-3.5" />} ok={!onLaptop} testid="admin-laptop">
            Laptop · {onLaptop ? `introducing ${onLaptop.company_name}` : 'free'}
          </Chip>
          <Chip icon={<MonitorPlay className="w-3.5 h-3.5" />} ok={stations.every((s) => s.connected)} testid="admin-displays">
            Stations {stations.filter((s) => s.connected).length}/{stations.length} online · {stations.filter((s) => s.owner).length} in use
          </Chip>
          <SyncChip client={client} admin={admin} />
          <Chip ok={client.socketOpen}>{client.socketOpen ? 'Live' : 'Reconnecting'}</Chip>
        </div>
      </header>

      {who && !admin && <NotAdmin onId={(id) => { try { window.localStorage.setItem(KEY, id); } catch { /* this page only */ } setAdminId(id); }} />}

      <main className="max-w-[96rem] mx-auto p-6 space-y-6">
        <section>
          <h2 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate mb-2">A · Stations (each PC independent)</h2>
          <ScreenMonitor client={client} admin={admin} />
        </section>
        <div className="grid xl:grid-cols-[1fr_22rem] gap-6">
          <div className="space-y-6">
            <VisitorTable client={client} visitors={active} />
            <Queues client={client} />
            <Section title="D · On the stations" items={onStations} client={client} admin={admin} testid="q-presenting" />
            <Section title="Laptop introduction" items={onLaptop ? [onLaptop] : []} client={client} admin={admin} testid="q-intro" />
            <Section title="Waiting for a station (not holding one)" items={by(['WAITING']).filter((s) => !s.station)} client={client} admin={admin} reorder testid="q-ready" />
            <Section title="Waiting for the laptop" items={by(['QUEUED'])} client={client} admin={admin} reorder testid="q-queued" />
            <Section title="Interrupted (backend restart or station reset)" items={by(['INTERRUPTED'])} client={client} admin={admin} testid="q-interrupted" hideEmpty />
            <History client={client} admin={admin} />
          </div>
          <aside className="space-y-4">
            <AddCompany client={client} admin={admin} />
            <Employees client={client} />
          </aside>
        </div>
      </main>
    </div>
  );
};

/** B · every active visitor in one view: phase, station, queue position, status, progress through Phases 1-6 */
const VisitorTable: React.FC<{ client: ShowClient; visitors: VisitorSession[] }> = ({ client, visitors }) => (
  <section data-testid="visitor-table">
    <h2 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate mb-2">B · Visitors ({visitors.length})</h2>
    {!visitors.length ? (
      <p className="text-xs text-nebula-surface-700 pl-1">None</p>
    ) : (
      <div className="rounded-xl border border-nebula-surface-700/60 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-nebula-surface-900 text-nebula-slate text-[10px] uppercase tracking-widest">
            <tr>{['Visitor ID', 'Company', 'Employee', 'Phase', 'Station', 'Queue', 'Status', 'Time left', 'Phases 1–6'].map((h) => <th key={h} className="text-left p-2 font-normal">{h}</th>)}</tr>
          </thead>
          <tbody>
            {visitors.map((s) => {
              const done = (s.history ?? []).filter((h) => h.type === 'PHASE_COMPLETED').map((h) => h.station);
              const left = phaseLeft(client, s);
              return (
                <tr key={s.session_id} className="border-t border-nebula-surface-700/50" data-testid="visitor-row" data-session={s.session_id} data-station={s.station ?? ''} data-state={s.state}>
                  <td className="p-2 font-mono text-[10px] text-nebula-slate">{s.session_id.slice(0, 8)}</td>
                  <td className="p-2 text-white">{s.company_name}</td>
                  <td className="p-2">{s.employee_name || '—'}</td>
                  <td className="p-2">{phaseText(client, s)}</td>
                  <td className="p-2 font-mono">{whereText(s)}</td>
                  <td className="p-2 font-mono">{s.queue_position ? `#${s.queue_position}${s.want ? ` for PC${s.want}` : ' for laptop'}` : '—'}</td>
                  <td className="p-2"><StateBadge s={s} /></td>
                  <td className="p-2 font-mono">{left !== null ? fmtTime(left) : '—'}</td>
                  <td className="p-2">
                    <div className="flex gap-0.5">
                      {PCS.map((k) => (
                        <span key={k} title={`Phase ${k}`} className={`w-3 h-1.5 rounded-sm ${done.includes(k) ? 'bg-nebula-sage' : s.station === k ? 'bg-nebula-teal animate-pulse' : 'bg-nebula-surface-700'}`} />
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    )}
  </section>
);

/** C · the waiting line of each phase (never confused with the station's current visitor) */
const Queues: React.FC<{ client: ShowClient }> = ({ client }) => {
  const stations = client.snap?.stations ?? [];
  return (
    <section data-testid="queues">
      <h2 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate mb-2">C · Waiting queues</h2>
      <div className="grid sm:grid-cols-3 xl:grid-cols-6 gap-2">
        {stations.map((st) => (
          <div key={st.station} className="rounded-xl border border-nebula-surface-700/60 p-2.5 text-xs" data-testid={`queue-${st.station}`}>
            <div className="text-nebula-slate text-[10px] font-mono uppercase tracking-widest mb-1">Waiting for {st.phase} · PC{st.pc}</div>
            {st.queue.length ? (
              <ol className="space-y-0.5">
                {st.queue.map((id, i) => {
                  const v = client.session(id);
                  return <li key={id} className={i === 0 ? 'text-white' : 'text-nebula-coolgrey'}>{i + 1}. {v?.company_name}{v?.station ? ` (on PC${v.station})` : ''}</li>;
                })}
              </ol>
            ) : (
              <div className="text-nebula-surface-700">—</div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
};

const Chip: React.FC<{ ok: boolean; icon?: React.ReactNode; children: React.ReactNode; testid?: string }> = ({ ok, icon, children, testid }) => (
  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${ok ? 'border-nebula-sage/30 text-nebula-sage' : 'border-amber-400/40 text-amber-200'}`} data-testid={testid}>
    {icon}
    {children}
  </span>
);

const NotAdmin: React.FC<{ onId: (id: string) => void }> = ({ onId }) => {
  const [v, setV] = useState('');
  return (
    <div className="max-w-7xl mx-auto px-6 pt-6" data-testid="admin-denied">
      <div className="rounded-xl border border-nebula-crimson/40 bg-nebula-plum/30 p-4 text-sm space-y-2">
        <p className="flex items-center gap-2 text-nebula-blush font-semibold"><ShieldAlert className="w-4 h-4" /> This device is not the admin</p>
        <p className="text-nebula-coolgrey">
          You can watch, but every action will be refused. Open <code>/controller</code> on the central laptop, or enter an
          admin ID configured in <code>employees.json</code>.
        </p>
        <div className="flex gap-2">
          <input value={v} onChange={(e) => setV(e.target.value)} placeholder="Admin ID" className="px-3 py-1.5 rounded-lg bg-nebula-surface-800 border border-nebula-sage/20 text-white" />
          <Btn onClick={() => v.trim() && onId(v.trim())}>Use this ID</Btn>
        </div>
      </div>
    </div>
  );
};

const Section: React.FC<{ title: string; items: VisitorSession[]; client: ShowClient; admin: boolean; reorder?: boolean; testid: string; hideEmpty?: boolean }> = ({ title, items, client, admin, reorder, testid, hideEmpty }) => {
  if (hideEmpty && !items.length) return null;
  return (
    <section data-testid={testid}>
      <h2 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate mb-2">{title} <span className="text-nebula-coolgrey">({items.length})</span></h2>
      {items.length ? (
        <div className="space-y-2">{items.map((s) => <Entry key={s.session_id} client={client} s={s} admin={admin} reorder={reorder} />)}</div>
      ) : (
        <p className="text-xs text-nebula-surface-700 pl-1">None</p>
      )}
    </section>
  );
};

/** the exact phase and the time left in it, from the visitor's own clock */
function timer(client: ShowClient, s: VisitorSession): string {
  const p = client.stagePosition(s.session_id);
  if (!p || !s.durations) return '';
  return `${fmtTime(p.t)} / ${fmtTime(s.durations[p.idx])} in this phase${p.paused ? ' · paused' : ''}`;
}

const Entry: React.FC<{ client: ShowClient; s: VisitorSession; admin: boolean; reorder?: boolean }> = ({ client, s, admin, reorder }) => {
  const { busy, error, run } = useAction();
  const employees = client.snap?.employees ?? [];
  const live = s.state === 'PRESENTING' || s.state === 'PAUSED' || s.state === 'INTRO_PLAYING';
  return (
    <div className="rounded-xl border border-nebula-surface-700/60 bg-nebula-surface-900/50 p-3 text-xs space-y-2" data-testid="q-entry" data-session={s.session_id} data-state={s.state}>
      <div className="flex items-start gap-3">
        <Logo s={s} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold text-white">{s.company_name}</span>
            <StateBadge s={s} />
            {s.template?.name && <span className="text-nebula-slate">{s.template.name}</span>}
          </div>
          <div className="font-mono text-[10px] text-nebula-slate break-all">{s.session_id}</div>
          <div className="text-nebula-coolgrey mt-0.5">
            <span data-testid="q-phase">{phaseText(client, s)}</span>
            {s.station && <span className="text-nebula-slate"> · on PC{s.station}</span>}
            {live && <span className="text-nebula-slate"> · {timer(client, s)}</span>}
            {readiness(client, s) && <span> · {readiness(client, s)}</span>}
          </div>
        </div>
        <select
          value={s.employee_id ?? ''}
          disabled={busy || !admin}
          onChange={(e) => run(() => client.assign(s.session_id, e.target.value || null))}
          className="px-2 py-1.5 rounded-lg bg-nebula-surface-800 border border-nebula-sage/20 text-white"
          title="Assigned employee"
          data-testid="q-assign"
        >
          <option value="">Unassigned</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>{e.name === e.id ? e.id : `${e.name} (${e.id})`}</option>
          ))}
        </select>
      </div>
      {live && <Progress client={client} s={s} />}
      <div className="flex flex-wrap items-start gap-1.5">
        <SessionControls client={client} s={s} admin={admin} />
        {reorder && (
          <>
            <Btn disabled={busy} onClick={() => run(() => client.move(s.session_id, -1))} title="Move up" data-testid="q-up"><ArrowUp className="w-3.5 h-3.5" /></Btn>
            <Btn disabled={busy} onClick={() => run(() => client.move(s.session_id, 1))} title="Move down" data-testid="q-down"><ArrowDown className="w-3.5 h-3.5" /></Btn>
            <Btn disabled={busy} onClick={() => window.confirm(`Move ${s.company_name} to the end of the line?`) && run(() => client.skip(s.session_id))} data-testid="q-skip">
              <SkipForward className="w-3.5 h-3.5" /> Skip
            </Btn>
          </>
        )}
        <Btn tone="warn" disabled={busy} onClick={() => window.confirm(`Remove ${s.company_name}? This ends their visit and frees what they hold.`) && run(() => client.cancel(s.session_id))} data-testid="q-remove">
          <Trash2 className="w-3.5 h-3.5" /> Remove
        </Btn>
      </div>
      <div className="flex flex-wrap gap-4"><CompanyInfo s={s} /><TransitionList s={s} /></div>
      {error && <p className="text-nebula-blush">{error}</p>}
    </div>
  );
};

interface HistoryRow extends VisitorSession {
  feedback_records: { overall_rating: number; comments?: string | null; submitted_at: string }[];
  contact: { full_name: string; company_name: string; designation: string; work_email: string; mobile_number: string; area_of_interest: string; additional_requirements?: string | null } | null;
}

const History: React.FC<{ client: ShowClient; admin: boolean }> = ({ client, admin }) => {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const seq = client.snap?.seq ?? 0;
  useEffect(() => {
    if (!admin) return;
    let gone = false;
    client.get<{ sessions: HistoryRow[] }>('history').then((r) => !gone && setRows(r.sessions)).catch(() => {});
    return () => {
      gone = true;
    };
  }, [client, admin, seq]);
  const done = (rows ?? []).filter((r) => r.state === 'COMPLETED' || r.state === 'CANCELLED');
  return (
    <section data-testid="q-history">
      <h2 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate mb-2">5 · History & feedback <span className="text-nebula-coolgrey">({done.length})</span></h2>
      {!admin ? (
        <p className="text-xs text-nebula-coolgrey">Only the admin can see the history.</p>
      ) : !done.length ? (
        <p className="text-xs text-nebula-surface-700 pl-1">None</p>
      ) : (
        <div className="rounded-xl border border-nebula-surface-700/60 overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-nebula-surface-900 text-nebula-slate text-[10px] uppercase tracking-widest">
              <tr><th className="text-left p-2 font-normal">Visitor</th><th className="text-left p-2 font-normal">Session</th><th className="text-left p-2 font-normal">Employee</th><th className="text-left p-2 font-normal">Outcome</th><th className="text-left p-2 font-normal">Contact details (admin only)</th></tr>
            </thead>
            <tbody>
              {done.map((r) => {
                const f = r.feedback_records[r.feedback_records.length - 1];
                const at = r.completed_at || r.cancelled_at;
                return (
                  <tr key={r.session_id} className="border-t border-nebula-surface-700/50" data-testid="history-row" data-session={r.session_id}>
                    <td className="p-2 text-white">{r.company_name}<div className="text-nebula-slate">{at ? new Date(at * 1000).toLocaleTimeString() : ''}</div></td>
                    <td className="p-2 font-mono text-[10px] text-nebula-slate">{r.session_id.slice(0, 8)}</td>
                    <td className="p-2">{r.employee_name || '—'}</td>
                    <td className="p-2">{STATE_LABELS[r.state]}{r.ended_reason ? ` · ${r.ended_reason}` : ''}</td>
                    <td className="p-2" data-testid="history-feedback">
                      {r.contact ? (
                        <>
                          <div className="text-white">{r.contact.full_name} · {r.contact.designation}</div>
                          <div className="text-nebula-coolgrey">{r.contact.work_email} · {r.contact.mobile_number}</div>
                          <div className="text-nebula-slate">{r.contact.area_of_interest}{r.contact.additional_requirements ? ` · “${r.contact.additional_requirements}”` : ''}</div>
                        </>
                      ) : f ? (
                        <span className="text-nebula-slate">Rating {f.overall_rating}/5 (earlier version){f.comments ? ` · “${f.comments}”` : ''}</span>
                      ) : r.feedback === 'closed' ? 'Closed without contact details' : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

const Employees: React.FC<{ client: ShowClient }> = ({ client }) => {
  const snap = client.snap;
  return (
    <div className="rounded-xl border border-nebula-sage/20 p-4 space-y-2 text-xs" data-testid="admin-employees">
      <h2 className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-widest text-nebula-slate"><Users className="w-3.5 h-3.5" /> Employees</h2>
      {(snap?.employees ?? []).map((e) => {
        const mine = e.sessions.map((id) => client.session(id)).filter(Boolean) as VisitorSession[];
        return (
          <div key={e.id} className="flex items-start gap-2" data-testid={`admin-emp-${e.id}`} data-online={e.online}>
            <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${e.online ? 'bg-nebula-sage' : 'bg-nebula-surface-700'}`} />
            <div className="min-w-0">
              <span className="text-white">{e.name}</span>{e.name !== e.id && <span className="text-nebula-slate"> ({e.id})</span>}
              <div className="text-nebula-coolgrey">
                {mine.length ? mine.map((s) => `${s.company_name} · ${phaseText(client, s)}`).join(' | ') : e.online ? 'Available' : 'Offline'}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/** The Supabase copy: synced / waiting / retrying, the last error (e.g. the migration not run yet), and Retry. */
const SyncChip: React.FC<{ client: ShowClient; admin: boolean }> = ({ client, admin }) => {
  const [v, setV] = useState<{ enabled: boolean; state: string; pending: number; retrying: number; synced: number; last_error: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!admin) return;
    let gone = false;
    const load = () => client.get<any>('sync').then((x) => !gone && setV(x)).catch(() => {});
    load();
    const t = window.setInterval(load, 5000);
    return () => {
      gone = true;
      window.clearInterval(t);
    };
  }, [client, admin]);
  if (!admin || !v) return null;
  const ok = !v.enabled || v.state === 'ok' || v.state === 'idle';
  const label = !v.enabled ? 'Supabase copy off' : v.state === 'ok' || v.state === 'idle' ? `Supabase · ${v.synced} synced` :
    v.state === 'schema_missing' ? 'Supabase · tables missing' : `Supabase · ${v.pending + v.retrying} waiting`;
  return (
    <span className="inline-flex items-center gap-1.5" data-testid="admin-sync" data-state={v.state} title={v.last_error || ''}>
      <Chip ok={ok}>{label}</Chip>
      {v.enabled && !ok && (
        <button disabled={busy} onClick={async () => { setBusy(true); try { setV(await client.post<any>('sync/retry', {})); } catch { /* shown by the chip */ } setBusy(false); }}
          className="px-2 py-1 rounded-full border border-amber-400/40 text-amber-200 cursor-pointer disabled:opacity-40">Retry</button>
      )}
    </span>
  );
};
