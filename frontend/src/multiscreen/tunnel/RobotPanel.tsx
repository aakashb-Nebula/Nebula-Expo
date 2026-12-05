/**
 * The robot panel: the laptop's page /robots (the staff phones only have the visitor page). It talks to the tunnel show controller (the
 * robot brain) through the app's own origin (/tunnel/api/panel/...), and every call carries the panel's PIN, which the
 * controller checks (settings.json, "panelPin"; it is printed in the robot brain's window when it starts).
 *
 * - Live: every robot, what it is doing, what it says about itself (in the tunnel / above it / fault), the ball.
 * - Logo: which logo the screens play while every monitor is up.
 * - IO map: the signal numbers of every move (start: this PC switches it on; done: the robot switches it on when the
 *   move is finished) and of the robot's state signals. One number "for all robots", and, where a robot differs, its
 *   own. Nothing is filled in by the program: the numbers are typed here.
 * - Network: each robot's address and kind.
 * - Phones: Start phone server. The staff phone page (/employee) works on the phones only after this is pressed; the
 *   addresses to type on the phones are shown here.
 * - Stop all: the brain sends nothing more and every start signal goes off (not an emergency stop). While stopped, one
 *   move at a time can be tested on one robot.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OctagonX, Play, RefreshCw } from 'lucide-react';
import { Btn } from '../ui';

type Sig = number | null;
type MoveSig = { start: Sig; done: Sig };
type Part = { moves: Record<string, MoveSig>; states: Record<string, Sig> };
type RobotInfo = {
  ip: string;
  port: number;
  pretend: boolean;
  protocol: 'line' | 'as';
  link: { state: string; error: string | null; move?: string | null };
  keys: string[];
  usesMap: boolean;
  missing: string[];
  signals: Record<string, boolean | null>;
  log: string[];
};
type BrainRobot = {
  id: string;
  mode: string;
  online: boolean;
  fault: boolean;
  waiting: boolean;
  screens: number;
  moves: string[];
  down: boolean | null;
  up: boolean | null;
  blocked: string | null;
};
type PanelState = {
  stopped: boolean;
  phones: { on: boolean; ips: string[] };
  status: { ball: string; show: 'logo' | 'game'; logo: string; dir: string; started: boolean; robots: BrainRobot[]; log: { t: number; msg: string }[] };
  moveKeys: string[];
  stateKeys: string[];
  map: { common: Part; robots: Record<string, Part> };
  robots: Record<string, RobotInfo>;
};
/** what is typed in the boxes: text, so a half-typed number is kept */
type Draft = { common: DraftPart; robots: Record<string, DraftPart> };
type DraftPart = { moves: Record<string, { start: string; done: string }>; states: Record<string, string> };

const PIN_KEY = 'nebula.tunnelPin';
const readPin = () => {
  try {
    return window.localStorage.getItem(PIN_KEY) || '';
  } catch {
    return '';
  }
};

const side = (k: string) => (k.includes(' LEFT') ? 'left' : k.includes(' RIGHT') ? 'right' : '');
/** plain words for each move the brain sends */
const moveLabel = (k: string): string => {
  const s = side(k);
  if (k === 'PARK') return 'Park (up, level, in the middle)';
  if (k === 'LOWER') return 'Lower into the tunnel (to the visitor)';
  if (k === 'RAISE') return 'Raise out of the tunnel';
  if (k.startsWith('DOCK')) return k.endsWith('LIFT') ? `Dock ${s} and lift (it has the ball)` : `Dock ${s} (meet the neighbour)`;
  if (k.startsWith('TILT')) return k.endsWith('QUICK') ? `Tilt ${s}, quick (a visitor is waiting)` : k.endsWith('ROCK') ? `Tilt ${s}, gentle (rocking the ball alone)` : `Tilt ${s} (the ball rolls ${s})`;
  if (k.startsWith('BRAKE')) return `Brake ${s} (slow the arriving ball)`;
  if (k.startsWith('WINDUP')) return `Wind up to throw ${s}`;
  if (k.startsWith('THROW')) return `Throw ${s}`;
  if (k.startsWith('CATCH')) return `Catch from the ${s}`;
  return k;
};
const STATE_LABEL: Record<string, string> = {
  down: 'In the tunnel (down, with the visitor)',
  up: 'Above the tunnel (up, any position)',
  fault: 'Fault (something is wrong)',
};
const MODE: Record<string, string> = {
  out: 'Out of the game',
  starting: 'Going to Park',
  standby: 'Up: comes down on Start (no ball game yet)',
  game: 'In the game',
  lower: 'Coming down',
  video: 'Down: film playing',
  raise: 'Going up',
};

/** '' = empty (fine), a number text = fine if it is a signal of the right kind */
const numberProblem = (text: string, settable: boolean): string => {
  const t = text.trim();
  if (!t) return '';
  if (!/^\d+$/.test(t)) return 'not a number';
  const n = Number(t);
  const output = n >= 1 && n <= 960;
  const input = n >= 1001 && n <= 1960;
  const internal = n >= 2001 && n <= 2960;
  if (settable && input) return 'an input cannot be switched by this PC';
  if (!(output || input || internal)) return 'must be 1–960, 1001–1960 or 2001–2960';
  return '';
};

const toText = (n: Sig | undefined) => (n === null || n === undefined ? '' : String(n));
const draftPart = (p: Part | undefined, moveKeys: string[], stateKeys: string[]): DraftPart => ({
  moves: Object.fromEntries(moveKeys.map((k) => [k, { start: toText(p?.moves?.[k]?.start), done: toText(p?.moves?.[k]?.done) }])),
  states: Object.fromEntries(stateKeys.map((k) => [k, toText(p?.states?.[k])])),
});
const toDraft = (s: PanelState): Draft => ({
  common: draftPart(s.map.common, s.moveKeys, s.stateKeys),
  robots: Object.fromEntries(Object.keys(s.robots).map((id) => [id, draftPart(s.map.robots[id], s.moveKeys, s.stateKeys)])),
});

export const RobotPanel: React.FC = () => {
  const [pin, setPin] = useState(readPin);
  const [pinErr, setPinErr] = useState('');
  const [state, setState] = useState<PanelState | null>(null);
  const [offline, setOffline] = useState(false);
  const [tab, setTab] = useState<'live' | 'phones' | 'logo' | 'map' | 'net' | 'log'>('live');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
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

  // the live picture, once a second while the PIN is known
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

  /** one button press: send it, show the new picture, say what went wrong */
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
  if (!state) return <p className="text-sm text-nebula-coolgrey" data-testid="robot-panel-loading">{offline ? 'The robot brain cannot be reached. Is it started on the laptop?' : 'Connecting to the robot brain…'}</p>;

  const TABS: [typeof tab, string][] = [['live', 'Live'], ['phones', 'Phones'], ['logo', 'Logo'], ['map', 'IO map'], ['net', 'Network'], ['log', 'Log']];
  return (
    <div className="space-y-4" data-testid="robot-panel" data-stopped={state.stopped}>
      {/* Stop all is always in reach */}
      {state.stopped ? (
        <div className="rounded-xl border border-nebula-crimson/50 bg-nebula-plum/60 p-3 space-y-2">
          <p className="text-sm font-bold text-nebula-blush">Stopped. Nothing is sent to the robots.</p>
          <Btn tone="go" className="w-full min-h-[3rem] text-sm" disabled={busy} data-testid="robot-start"
            onClick={() => window.confirm('Start again? Every robot goes to Park, then the game starts.') && act('stop', { on: false }, 'Started again.')}>
            <Play className="w-4 h-4" /> Start again
          </Btn>
        </div>
      ) : (
        <button
          className="w-full min-h-[3.25rem] rounded-xl bg-nebula-crimson text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          disabled={busy} onClick={() => act('stop', { on: true })} data-testid="robot-stop">
          <OctagonX className="w-5 h-5" /> STOP ALL
        </button>
      )}
      <p className="text-[11px] text-nebula-slate -mt-2">Stop all stops the game sending moves and switches the start signals off. It is not an emergency stop: use the robot's own stop for danger.</p>

      <div className="flex gap-1 overflow-x-auto">
        {TABS.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} data-testid={`robot-tab-${k}`}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap cursor-pointer ${tab === k ? 'bg-nebula-teal-dark border-nebula-sage/40 text-white' : 'bg-nebula-surface-800 border-nebula-sage/20 text-nebula-coolgrey'}`}>
            {label}
          </button>
        ))}
      </div>
      {offline && <p className="text-xs text-nebula-blush">The robot brain is not answering: showing the last picture.</p>}
      {msg && <p className={`text-sm ${msg.ok ? 'text-nebula-sage' : 'text-nebula-blush'}`} data-testid="robot-msg">{msg.text}</p>}

      {tab === 'live' && <Live state={state} busy={busy} act={act} />}
      {tab === 'phones' && <PhonesTab state={state} busy={busy} act={act} />}
      {tab === 'logo' && <LogoTab state={state} busy={busy} act={act} />}
      {tab === 'map' && <MapTab state={state} busy={busy} act={act} />}
      {tab === 'net' && <NetTab state={state} busy={busy} act={act} />}
      {tab === 'log' && <LogTab state={state} />}
    </div>
  );
};

type Act = (path: string, body: unknown, done?: string) => Promise<boolean>;
type TabProps = { state: PanelState; busy: boolean; act: Act };

const PinForm: React.FC<{ error: string; onPin: (p: string) => void }> = ({ error, onPin }) => {
  const [v, setV] = useState('');
  return (
    <div className="space-y-3" data-testid="robot-pin-form">
      <h2 className="text-base font-bold text-white">Robot panel</h2>
      <p className="text-xs text-nebula-coolgrey">Type the panel's PIN. It is shown in the robot brain's window on the laptop when it starts.</p>
      <input value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && v && onPin(v)}
        inputMode="numeric" type="password" autoComplete="off" placeholder="PIN" data-testid="robot-pin"
        className="w-full px-4 py-3 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white text-base placeholder-nebula-coolgrey focus:outline-none focus:border-nebula-teal" />
      <Btn tone="go" className="w-full py-3 text-sm" disabled={!v} onClick={() => onPin(v)} data-testid="robot-pin-go">Open</Btn>
      {error && <p className="text-sm text-nebula-blush">{error}</p>}
    </div>
  );
};

const Light: React.FC<{ on: boolean | null | undefined; label: string; bad?: boolean }> = ({ on, label, bad }) => (
  <span className="inline-flex items-center gap-1 text-[11px] text-nebula-coolgrey">
    <span className={`w-2.5 h-2.5 rounded-full border ${on === true ? (bad ? 'bg-nebula-crimson border-nebula-crimson' : 'bg-nebula-sage border-nebula-sage') : on === false ? 'border-nebula-slate' : 'border-dashed border-nebula-slate/60'}`} />
    {label}
  </span>
);

const Live: React.FC<TabProps> = ({ state, busy, act }) => {
  const st = state.status;
  return (
    <div className="space-y-3" data-testid="robot-live">
      <div className="rounded-xl border border-nebula-surface-700/60 p-3 text-xs flex justify-between gap-3">
        <span><span className="text-nebula-slate">Ball: </span><span className="text-white font-semibold">{st.ball === 'none' ? 'not started' : st.ball === 'stowed' ? 'put away' : st.ball}</span></span>
        <span className="text-right">{state.stopped ? 'Stopped' : st.show === 'logo' ? 'Logo show (all monitors up)' : 'Ball game'}</span>
      </div>
      {st.robots.map((r) => {
        const info = state.robots[r.id];
        const bad = r.fault || (!!r.blocked && r.mode !== 'standby') || (!r.online && !info?.pretend) || !!info?.link.error;
        const why = r.blocked || (r.fault ? 'Fault reported' : !r.online ? 'Not answering' : r.screens === 0 ? 'Its screen is not connected' : '');
        return (
          <div key={r.id} data-testid={`robot-card-${r.id}`} data-mode={r.mode}
            className={`rounded-xl border p-3 space-y-1.5 ${bad ? 'border-nebula-crimson/50' : r.mode === 'game' ? 'border-nebula-sage/40' : 'border-nebula-surface-700/60'}`}>
            <div className="flex items-center gap-2">
              <span className="font-bold text-white">{r.id}</span>
              <span className="text-[11px] text-nebula-slate">Phase {r.id.slice(1)} · {info?.pretend ? 'pretend' : info?.protocol === 'as' ? 'Kawasaki AS' : 'robot program'}</span>
              <span className="ml-auto text-xs">{r.waiting ? 'Visitor waiting: passing the ball on' : MODE[r.mode] || r.mode}</span>
            </div>
            {(why || info?.link.error) && <p className="text-xs text-nebula-blush">{[why, info?.link.error].filter(Boolean).join(' · ')}</p>}
            {r.moves.length > 0 && <p className="text-[11px] text-nebula-coolgrey">Move: {r.moves[0]}</p>}
            <div className="flex items-center gap-3 flex-wrap">
              <Light on={r.down} label="In the tunnel" />
              <Light on={r.up} label="Above the tunnel" />
              <Light on={info?.signals.fault} label="Fault" bad />
              {!info?.pretend && (
                <Btn className="ml-auto !py-1 !px-2" disabled={busy} onClick={() => act('reconnect', { robot: r.id })} data-testid={`robot-reconnect-${r.id}`}>
                  <RefreshCw className="w-3 h-3" /> Reconnect
                </Btn>
              )}
            </div>
          </div>
        );
      })}
      <p className="text-[11px] text-nebula-slate">A dashed light means that signal has no number in the IO map (or the robot is a pretend one).</p>
    </div>
  );
};

const PhonesTab: React.FC<TabProps> = ({ state, busy, act }) => {
  const on = state.phones.on;
  const port = window.location.port ? `:${window.location.port}` : '';
  const urls = state.phones.ips.map((ip) => `${window.location.protocol}//${ip}${port}/employee`);
  return (
    <div className="space-y-3" data-testid="robot-phones" data-on={on}>
      <p className={`text-sm font-bold ${on ? 'text-nebula-sage' : 'text-nebula-coolgrey'}`}>{on ? 'The phone server is running.' : 'The phone server is not started.'}</p>
      <Btn tone={on ? 'warn' : 'go'} className="w-full py-3 text-sm" disabled={busy} data-testid="robot-phones-toggle"
        onClick={() => act('phones', { on: !on }, on ? 'Phone server stopped.' : 'Phone server started.')}>
        {on ? 'Stop phone server' : 'Start phone server'}
      </Btn>
      {on ? (
        <div className="rounded-xl border border-nebula-sage/30 p-3 space-y-1.5" data-testid="robot-phones-urls">
          <p className="text-xs text-nebula-coolgrey">On each staff phone (same Wi-Fi as this laptop), open:</p>
          {urls.length ? urls.map((u) => <p key={u} className="font-mono text-sm text-white break-all select-all">{u}</p>) : <p className="text-xs text-nebula-blush">This laptop has no network address: connect it to the Wi-Fi.</p>}
          {urls.length > 1 && <p className="text-[11px] text-nebula-slate">More than one address: use the one of the network the phones are on.</p>}
        </div>
      ) : (
        <p className="text-[11px] text-nebula-slate">Until it is started, the staff page shows “not started” on the phones. It has to be started again each time the robot brain is restarted.</p>
      )}
    </div>
  );
};

const LogoTab: React.FC<TabProps> = ({ state, busy, act }) => (
  <div className="space-y-2" data-testid="robot-logo">
    {([['effica', 'effica'], ['nebula', 'Nebula'], ['both', 'Both, one after the other']] as const).map(([k, label]) => (
      <Btn key={k} tone={state.status.logo === k ? 'go' : 'plain'} className="w-full py-3 text-sm" disabled={busy} onClick={() => act('logo', { word: k })} data-testid={`robot-logo-${k}`}>
        {label}
      </Btn>
    ))}
    <p className="text-[11px] text-nebula-slate">The logo the screens play while every monitor is up. The ball game is not changed.</p>
  </div>
);

const numBox = 'w-full px-2 py-1.5 rounded-lg bg-nebula-surface-800 border text-white text-sm font-mono focus:outline-none focus:border-nebula-teal';

const MapTab: React.FC<TabProps> = ({ state, busy, act }) => {
  const ids = Object.keys(state.robots);
  const [who, setWho] = useState<string>('all'); // 'all' or a robot id
  const [draft, setDraft] = useState<Draft>(() => toDraft(state));
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  // until something is typed, the boxes follow what is saved (another phone may have changed it)
  useEffect(() => {
    if (!dirty) setDraft(toDraft(state));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(state.map), dirty]);

  const part = who === 'all' ? draft.common : draft.robots[who];
  const info = who === 'all' ? null : state.robots[who];
  const edit = (fn: (p: DraftPart) => void) => {
    setDraft((d) => {
      const next: Draft = JSON.parse(JSON.stringify(d));
      fn(who === 'all' ? next.common : next.robots[who]);
      return next;
    });
    setDirty(true);
    setErrors([]);
  };
  const problems = useMemo(() => {
    let n = 0;
    for (const p of [draft.common, ...Object.values(draft.robots)]) {
      for (const m of Object.values(p.moves)) n += (numberProblem(m.start, true) ? 1 : 0) + (numberProblem(m.done, false) ? 1 : 0);
      for (const s of Object.values(p.states)) n += numberProblem(s, false) ? 1 : 0;
    }
    return n;
  }, [draft]);

  const save = async () => {
    const num = (t: string) => (t.trim() ? Number(t.trim()) : null);
    const out = (p: DraftPart): Part => ({
      moves: Object.fromEntries(Object.entries(p.moves).map(([k, m]) => [k, { start: num(m.start), done: num(m.done) }])),
      states: Object.fromEntries(Object.entries(p.states).map(([k, s]) => [k, num(s)])),
    });
    // LEVEL is never sent by the brain: whatever is saved for it is kept as it is
    const common = out(draft.common);
    if (state.map.common.moves.LEVEL) common.moves.LEVEL = state.map.common.moves.LEVEL;
    const ok = await act('map', { common, robots: Object.fromEntries(ids.map((id) => [id, out(draft.robots[id])])) }, 'IO map saved.');
    if (ok) setDirty(false);
  };

  const keys = (info ? info.keys : state.moveKeys).filter((k) => state.moveKeys.includes(k));
  const groups: [string, string[]][] = [
    ['Into and out of the tunnel', keys.filter((k) => ['PARK', 'LOWER', 'RAISE'].includes(k))],
    ['Above the tunnel: left side', keys.filter((k) => side(k) === 'left')],
    ['Above the tunnel: right side', keys.filter((k) => side(k) === 'right')],
  ];
  const common = (k: string, f: 'start' | 'done') => draft.common.moves[k]?.[f] || '';
  const canTest = state.stopped && !dirty && !!info;

  const box = (value: string, onChange: (v: string) => void, settable: boolean, fallback: string, id: string) => {
    const bad = numberProblem(value, settable);
    const empty = !value.trim() && !fallback.trim();
    return (
      <div>
        <input value={value} onChange={(e) => onChange(e.target.value)} inputMode="numeric" data-testid={id}
          placeholder={who !== 'all' && fallback ? `all: ${fallback}` : '–'} title={bad}
          className={`${numBox} ${bad ? 'border-nebula-crimson' : empty ? 'border-amber-400/60' : 'border-nebula-sage/20'}`} />
        {bad && <p className="text-[10px] text-nebula-blush leading-tight mt-0.5">{bad}</p>}
      </div>
    );
  };

  return (
    <div className="space-y-4" data-testid="robot-map">
      <div>
        <p className="text-[11px] text-nebula-slate mb-1">Numbers for</p>
        <div className="flex gap-1 flex-wrap">
          {['all', ...ids].map((id) => {
            const miss = id !== 'all' && state.robots[id].usesMap && state.robots[id].missing.length > 0;
            return (
              <button key={id} onClick={() => setWho(id)} data-testid={`robot-map-who-${id}`}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${who === id ? 'bg-nebula-teal-dark border-nebula-sage/40 text-white' : miss ? 'bg-nebula-surface-800 border-amber-400/60 text-amber-100' : 'bg-nebula-surface-800 border-nebula-sage/20 text-nebula-coolgrey'}`}>
                {id === 'all' ? 'All robots' : id}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-nebula-coolgrey mt-2">
          {who === 'all'
            ? 'These numbers are used by every robot. Open a robot to give it a different number for a move.'
            : `Only fill in what is different on ${who}. An empty box uses the number for all robots (shown in grey).`}
        </p>
        {info && info.usesMap && info.missing.length > 0 && (
          <p className="text-xs text-amber-200 mt-1" data-testid="robot-map-missing">{who} does not play the ball game yet: {info.missing.length} move{info.missing.length === 1 ? '' : 's'} without numbers. With a Start number for “Lower into the tunnel” it still comes down on Start.</p>
        )}
        {info && !info.usesMap && <p className="text-[11px] text-nebula-slate mt-1">{who} is {info.pretend ? 'a pretend robot' : 'not a Kawasaki AS robot'}: it does not use these numbers (see Network).</p>}
      </div>

      {groups.map(([title, list]) => list.length > 0 && (
        <section key={title} className="space-y-2">
          <h3 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate">{title}</h3>
          <div className="grid grid-cols-[1fr_4.75rem_4.75rem] gap-x-2 text-[10px] text-nebula-slate">
            <span /> <span>Start</span> <span>Done</span>
          </div>
          {list.map((k) => (
            <div key={k} className="grid grid-cols-[1fr_4.75rem_4.75rem] gap-x-2 gap-y-1 items-start" data-testid={`robot-map-row-${k.replace(/ /g, '-')}`}>
              <div className="text-xs text-nebula-warmgrey pt-1.5">
                {moveLabel(k)}
                {info && (
                  <button className="ml-2 underline text-nebula-sage disabled:text-nebula-slate disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
                    disabled={!canTest || busy} data-testid={`robot-test-${k.replace(/ /g, '-')}`}
                    onClick={() => window.confirm(`Send "${moveLabel(k)}" to ${who} now? Make sure nobody is near the robot.`) && act('test', { robot: who, key: k }, `Test sent to ${who}: ${moveLabel(k)}`)}>
                    Test
                  </button>
                )}
              </div>
              {box(part.moves[k].start, (v) => edit((p) => (p.moves[k].start = v)), true, who === 'all' ? '' : common(k, 'start'), `map-${k.replace(/ /g, '-')}-start`)}
              {box(part.moves[k].done, (v) => edit((p) => (p.moves[k].done = v)), false, who === 'all' ? '' : common(k, 'done'), `map-${k.replace(/ /g, '-')}-done`)}
            </div>
          ))}
        </section>
      ))}

      <section className="space-y-2">
        <h3 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate">What the robot reports</h3>
        {state.stateKeys.map((k) => (
          <div key={k} className="grid grid-cols-[1fr_4.75rem_4.75rem] gap-x-2 items-start">
            <div className="text-xs text-nebula-warmgrey pt-1.5">{STATE_LABEL[k] || k}</div>
            <div className="pt-2">{info && <Light on={info.signals[k]} label={info.signals[k] === true ? 'on' : info.signals[k] === false ? 'off' : '–'} bad={k === 'fault'} />}</div>
            {box(part.states[k], (v) => edit((p) => (p.states[k] = v)), false, who === 'all' ? '' : draft.common.states[k] || '', `map-state-${k}`)}
          </div>
        ))}
        <p className="text-[11px] text-nebula-slate">These three are optional. With “In the tunnel” filled in, the ball is never sent to a robot that says it is down.</p>
      </section>

      {info && <p className="text-[11px] text-nebula-slate">Test sends one move to {who}. It works only after Stop all, and after the map is saved.</p>}
      {errors.map((e) => <p key={e} className="text-xs text-nebula-blush">{e}</p>)}
      <div className="sticky bottom-0 -mx-4 px-4 py-2 flex gap-2 bg-nebula-surface-950 border-t border-nebula-sage/10">
        <Btn tone="go" className="flex-1 py-3 text-sm" disabled={busy || !dirty || problems > 0} onClick={save} data-testid="robot-map-save">
          {problems > 0 ? `${problems} number${problems === 1 ? '' : 's'} to correct` : dirty ? 'Save the IO map' : 'Saved'}
        </Btn>
        {dirty && <Btn className="py-3" disabled={busy} onClick={() => setDirty(false)} data-testid="robot-map-undo">Undo</Btn>}
      </div>
    </div>
  );
};

const NetTab: React.FC<TabProps> = ({ state, busy, act }) => {
  type Row = { ip: string; port: string; pretend: boolean; protocol: 'line' | 'as' };
  const saved = (): Record<string, Row> => Object.fromEntries(Object.entries(state.robots).map(([id, r]) => [id, { ip: r.ip, port: String(r.port), pretend: r.pretend, protocol: r.protocol }]));
  const [rows, setRows] = useState<Record<string, Row>>(saved);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) setRows(saved());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(Object.values(state.robots).map((r) => [r.ip, r.port, r.pretend, r.protocol])), dirty]);
  const set = (id: string, patch: Partial<Row>) => {
    setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }));
    setDirty(true);
  };
  const save = async () => {
    const robots = Object.fromEntries(Object.entries(rows).map(([id, r]) => [id, { ip: r.ip.trim(), port: Number(r.port), pretend: false, protocol: r.protocol }]));
    if (await act('robots', { robots }, 'Saved. The robots that changed are connecting again.')) setDirty(false);
  };
  const field = 'px-2 py-1.5 rounded-lg bg-nebula-surface-800 border border-nebula-sage/20 text-white text-sm font-mono focus:outline-none focus:border-nebula-teal';
  return (
    <div className="space-y-3" data-testid="robot-net">
      {Object.entries(rows).map(([id, r]) => {
        const link = state.robots[id]?.link;
        return (
          <div key={id} className="rounded-xl border border-nebula-surface-700/60 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-white">{id}</span>
              <span className="text-[11px] text-nebula-slate ml-auto">{link?.state === 'pretend' ? 'Pretend robot' : link?.state === 'connected' ? 'Connected' : link?.state === 'closed' ? 'Not connected' : 'Connecting…'}</span>
            </div>
            <div className="grid grid-cols-[1fr_5rem] gap-2">
              <input className={field} value={r.ip} onChange={(e) => set(id, { ip: e.target.value })} placeholder="IP address" inputMode="decimal" data-testid={`net-ip-${id}`} />
              <input className={field} value={r.port} onChange={(e) => set(id, { port: e.target.value.replace(/\D/g, '') })} placeholder="Port" inputMode="numeric" data-testid={`net-port-${id}`} />
            </div>
            <div className="flex items-center gap-3 text-xs">
              <select className={field} value={r.protocol} onChange={(e) => set(id, { protocol: e.target.value as Row['protocol'], port: e.target.value === 'as' && r.port === '10000' ? '23' : r.port })} data-testid={`net-type-${id}`}>
                <option value="as">Kawasaki AS (signals, telnet)</option>
                <option value="line">Robot program (text messages)</option>
              </select>
            </div>
            {link?.error && <p className="text-xs text-nebula-blush">{link.error}</p>}
          </div>
        );
      })}
      <p className="text-[11px] text-nebula-slate">Type each robot's IP address as set on its controller, then Save and connect. The laptop must be on the same LAN as the robots.</p>
      <Btn tone="go" className="w-full py-3 text-sm" disabled={busy || !dirty} onClick={save} data-testid="robot-net-save">{dirty ? 'Save and connect' : 'Saved'}</Btn>
    </div>
  );
};

const LogTab: React.FC<{ state: PanelState }> = ({ state }) => {
  const asRobots = Object.entries(state.robots).filter(([, r]) => r.log.length > 0);
  return (
    <div className="space-y-4" data-testid="robot-log">
      <section>
        <h3 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate mb-1">The game (newest first)</h3>
        <div className="rounded-xl border border-nebula-surface-700/60 p-2 font-mono text-[11px] leading-relaxed max-h-80 overflow-auto">
          {state.status.log.map((l, i) => <div key={i}><span className="text-nebula-slate mr-2">{l.t.toFixed(1)} s</span>{l.msg}</div>)}
        </div>
      </section>
      {asRobots.map(([id, r]) => (
        <section key={id}>
          <h3 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate mb-1">{id}: signals</h3>
          <div className="rounded-xl border border-nebula-surface-700/60 p-2 font-mono text-[11px] leading-relaxed max-h-48 overflow-auto whitespace-pre-wrap">
            {[...r.log].reverse().join('\n')}
          </div>
        </section>
      ))}
    </div>
  );
};
