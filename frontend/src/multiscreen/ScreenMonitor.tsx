/**
 * Admin (/controller): the six display PCs as an independent pipeline. Each card is one station with its fixed
 * phase: its state, the visitor on it (company, employee, session), that visitor's time left in this phase on its own
 * clock, the connection and last heartbeat, and the next visitor in this station's queue. Actions per station: reload
 * the PC's page, reset the station (its visitor becomes Interrupted, recoverable), start the next visitor anyway when
 * the station is offline; and reset all stations.
 */
import React, { useEffect, useState } from 'react';
import { RefreshCw, RotateCcw, Play, Wifi, WifiOff } from 'lucide-react';
import { ShowClient, StationInfo, fmtTime, useTick } from './showClient';
import { phaseLeft, useAction } from './ui';

const STYLE: Record<string, string> = {
  AVAILABLE: 'border-nebula-sage/30 text-nebula-sage',
  PLAYING: 'border-nebula-teal/60 text-white bg-nebula-teal-dark/40',
  PAUSED: 'border-nebula-crimson/40 text-nebula-blush bg-nebula-plum/30',
  COMPLETED: 'border-amber-400/40 text-amber-200 bg-amber-900/20',
  FEEDBACK: 'border-nebula-blush/40 text-white bg-nebula-plum/40',
  OFFLINE: 'border-nebula-crimson/60 text-nebula-blush bg-nebula-crimson/15',
};
const LABEL: Record<string, string> = {
  AVAILABLE: 'Available', PLAYING: 'Playing', PAUSED: 'Paused', COMPLETED: 'Phase done · waiting for next PC',
  FEEDBACK: 'Contact form', OFFLINE: 'Offline',
};

export const ScreenMonitor: React.FC<{ client: ShowClient; admin?: boolean }> = ({ client, admin }) => {
  useTick(500);
  const { busy, error, run } = useAction();
  const stations = client.snap?.stations ?? [];
  const up = stations.filter((s) => s.connected).length;
  return (
    <div className="space-y-2" data-testid="screen-monitor" data-connected={up}>
      <div className="grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-6 gap-2">
        {stations.map((st) => <Station key={st.station} client={client} st={st} admin={admin} />)}
      </div>
      <div className="flex items-center justify-between text-[11px] font-mono text-nebula-coolgrey">
        <span>{up}/{stations.length} online · {stations.filter((s) => s.owner).length} in use</span>
        <label className="inline-flex items-center gap-1.5">
          Next visitor starts Phase 1 when the one ahead reaches
          <select
            disabled={busy || !admin}
            value={(client.snap as any)?.entry_phase ?? 5}
            onChange={(e) => run(() => client.setEntryPhase(Number(e.target.value)))}
            className="bg-nebula-plum/50 border border-nebula-crimson/40 rounded px-1.5 py-1 text-white"
            data-testid="monitor-entry-phase"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n === 1 ? 'No waiting' : `Phase ${n}`}</option>)}
          </select>
        </label>
        <button
          disabled={busy || !admin || !stations.some((s) => s.owner)}
          onClick={() => window.confirm('Reset ALL five stations? Every visitor on them becomes "Interrupted" (recoverable from the visitor list).') && run(() => client.resetAll())}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-nebula-plum/50 hover:bg-nebula-plum border border-nebula-crimson/40 text-nebula-blush cursor-pointer disabled:opacity-40"
          data-testid="monitor-reset"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset all stations
        </button>
      </div>
      <SlideTiming client={client} admin={admin} />
      {error && <p className="text-[11px] text-nebula-blush">{error}</p>}
    </div>
  );
};

/** robot phases 1-5: how long each slide of the phase deck stays; the robot stays in its cabin until the deck is over */
const SlideTiming: React.FC<{ client: ShowClient; admin?: boolean }> = ({ client, admin }) => {
  const { busy, error, run } = useAction();
  const saved = (client.snap as { slide_seconds?: number } | null)?.slide_seconds ?? 30;
  const [value, setValue] = useState(String(saved));
  useEffect(() => setValue(String(saved)), [saved]);
  const n = Number(value);
  const valid = value.trim() !== '' && Number.isFinite(n) && (n === 0 || (n >= 5 && n <= 90));
  const changed = valid && n !== saved;
  const save = () => changed && run(() => client.setSlideSeconds(n));
  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-nebula-coolgrey" data-testid="monitor-slide-timing" data-saved={saved}>
      <label className="inline-flex items-center gap-1.5">
        Robot phases 1-5: each slide stays
        <input
          type="number" min={0} max={90} step={1}
          disabled={busy || !admin}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          className={`w-16 bg-nebula-plum/50 border rounded px-1.5 py-1 text-white ${valid ? 'border-nebula-crimson/40' : 'border-red-500'}`}
          data-testid="monitor-slide-seconds"
        />
        s
      </label>
      <button
        disabled={busy || !admin || !changed}
        onClick={save}
        className="px-2.5 py-1 rounded-lg bg-nebula-plum/50 hover:bg-nebula-plum border border-nebula-crimson/40 text-white cursor-pointer disabled:opacity-40"
        data-testid="monitor-slide-save"
      >
        Save
      </button>
      <span>
        {saved > 0 ? `now ${saved} s per slide (3 slides: about ${Math.round(saved * 3)} s in the cabin)` : 'off: the decks play at their own pace'}
        {' · '}30-45 s recommended · 5-90 s, 0 = off · applies to visitors who start after saving
      </span>
      {error && <span className="text-nebula-blush">{error}</span>}
    </div>
  );
};

const Station: React.FC<{ client: ShowClient; st: StationInfo; admin?: boolean }> = ({ client, st, admin }) => {
  const { busy, error, run } = useAction();
  const owner = client.session(st.owner);
  const next = client.session(st.next);
  const left = owner ? phaseLeft(client, owner) : null;
  const seen = st.last_seen ? Math.max(0, Math.round(client.serverNow() - st.last_seen)) : null;
  return (
    <div className={`rounded-xl border p-3 text-[11px] space-y-1.5 ${STYLE[st.state] || ''}`} data-testid={`station-${st.station}`}
      data-state={st.state} data-owner={st.owner || ''} data-up={st.connected}>
      <div className="flex items-center justify-between font-mono">
        <span className="text-sm font-bold">PC{st.pc}</span>
        <span className="uppercase tracking-widest text-[10px]">{st.phase}</span>
      </div>
      <div className="font-mono uppercase tracking-widest text-[10px]" data-testid="station-state">{LABEL[st.state]}</div>
      <div className="min-h-[3.2rem]">
        {owner ? (
          <>
            <div className="text-sm text-white font-semibold truncate" data-testid="station-visitor">{owner.company_name}</div>
            <div className="text-nebula-coolgrey truncate">{owner.employee_name || 'Unassigned'} · {owner.session_id.slice(0, 8)}</div>
            <div className="font-mono" data-testid="station-left">{left !== null ? `${fmtTime(left)} left` : owner.state === 'FEEDBACK' ? 'Filling in the contact form' : owner.state === 'WAITING' ? `Waiting for PC${st.pc + 1}` : ''}</div>
          </>
        ) : (
          <div className="text-nebula-coolgrey">No visitor</div>
        )}
      </div>
      <div className="text-nebula-coolgrey truncate" data-testid="station-next">
        Next: {next ? `${next.company_name}${st.queue.length > 1 ? ` (+${st.queue.length - 1})` : ''}` : '—'}
      </div>
      {st.blocked && <div className="text-nebula-blush">{st.blocked}</div>}
      {st.connected && st.page_hidden && (
        <div className="text-amber-200" data-testid={`station-hidden-${st.station}`}>Page not visible on PC{st.pc} — bring it to the front, full screen</div>
      )}
      <div className="flex items-center gap-1 pt-1 border-t border-white/10 font-mono text-[10px] text-nebula-slate">
        {st.connected ? <Wifi className="w-3 h-3 text-nebula-sage" /> : <WifiOff className="w-3 h-3 text-nebula-crimson" />}
        <span>{st.connected ? `online · ${seen ?? '?'}s` : 'offline'}</span>
        <span className="ml-auto flex gap-1">
          {admin && st.blocked && next && !st.owner && (
            <button disabled={busy} title={`Start ${next.company_name} on PC${st.pc} anyway`} data-testid={`station-start-${st.station}`}
              onClick={() => window.confirm(`Start ${next.company_name} on PC${st.pc} now? It is offline, so ${st.phase} will not be shown.`) && run(() => client.play(next.session_id, true))}
              className="p-1 rounded hover:bg-white/10 cursor-pointer"><Play className="w-3 h-3" /></button>
          )}
          <button disabled={busy || !admin || !st.connected} title={`Reload PC${st.pc}`} data-testid={`monitor-reload-${st.screen}`}
            onClick={() => window.confirm(`Reload Display PC ${st.pc}? It picks up the current state again.`) && run(() => client.reloadDisplay(st.screen))}
            className="p-1 rounded hover:bg-white/10 cursor-pointer disabled:opacity-30"><RefreshCw className="w-3 h-3" /></button>
          <button disabled={busy || !admin || !st.owner} title={`Reset PC${st.pc}`} data-testid={`station-reset-${st.station}`}
            onClick={() => window.confirm(`Reset PC${st.pc}? ${owner?.company_name ?? 'Its visitor'} becomes "Interrupted" (recoverable) and the next visitor in line takes the station.`) && run(() => client.resetStation(st.station))}
            className="p-1 rounded hover:bg-white/10 cursor-pointer disabled:opacity-30"><RotateCcw className="w-3 h-3" /></button>
        </span>
      </div>
      {error && <p className="text-nebula-blush">{error}</p>}
    </div>
  );
};
