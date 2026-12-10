/**
 * /audio on the laptop: which physical speaker each display plays through.
 *
 * 1. the audio outputs of this PC (their names need the microphone permission once: Chrome hides them before);
 * 2. which device is Speaker A, Speaker B and the TV, each with a test sound here;
 * 3. which output each display uses (Monitors 1-3 Speaker A, 4-5 Speaker B, 6 TV by default);
 * 4. Save: every display window moves its sound at once (no restart); each one reports the device it plays through,
 *    and "Test" plays that display's own test sound on its own speaker (Monitor k beeps k times).
 *
 * Every display window runs on this same PC (Start-All-Screens.bat), so the devices listed here are the ones they see.
 * A device is saved by its name and its place among equal names, never by Chrome's id (other in every window's profile).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { backendApiUrl } from '../services/backendUrl';
import {
  OUTPUT_NAMES, findDevice, listOutputs, numbered, screenTone, sinkSupported, testTone,
  type AudioRouting, type OutputKey, type Route,
} from './audioRouting';

const OUTPUTS: OutputKey[] = ['speakerA', 'speakerB', 'tv'];
const SCREENS: [string, string][] = [
  ['phase-1', 'Monitor 1 · Phase 1'], ['phase-2', 'Monitor 2 · Phase 2'], ['phase-3', 'Monitor 3 · Phase 3'],
  ['phase-4', 'Monitor 4 · Phase 4'], ['phase-5', 'Monitor 5 · Phase 5'], ['phase-6', 'Monitor 6 · Phase 6 (TV)'],
  ['phase-0', 'TV 1 · Phase 0'], ['steady', 'Steady screen'],
];
const ROUTE_NAMES: Record<Route, string> = { ...OUTPUT_NAMES, default: 'Windows default (not routed)' };

interface Report {
  route?: string; wanted?: string; device?: string; ok?: boolean; error?: string; supported?: boolean; labels?: boolean;
  version?: number; at?: number;
}

const field = 'px-3 py-2 rounded-lg bg-nebula-surface-900 border border-nebula-sage/20 text-white text-sm';
const btn = 'px-3 py-1.5 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-default';
const card = 'rounded-xl border border-nebula-sage/20 bg-nebula-surface-900/60 p-4 space-y-3';

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(backendApiUrl(`/api/v1/show/${path}`), {
    method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.detail || `Request failed (${r.status})`);
  return data as T;
}

export const AudioRoutingPanel: React.FC = () => {
  const [saved, setSaved] = useState<AudioRouting | null>(null);
  const [draft, setDraft] = useState<AudioRouting | null>(null);
  const [reports, setReports] = useState<Record<string, Report>>({});
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [labels, setLabels] = useState(true);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const d = await call<{ audio: AudioRouting; reports: Record<string, Report> }>('GET', 'audio');
    setSaved(d.audio);
    setDraft((cur) => cur ?? d.audio);
    setReports(d.reports || {});
  }, []);

  const scan = useCallback(async (ask: boolean) => {
    const r = await listOutputs(ask);
    setDevices(r.devices);
    setLabels(r.labels);
  }, []);

  useEffect(() => {
    load().catch((e) => setMsg({ text: `The backend is not reachable: ${e.message}`, bad: true }));
    void scan(false);
    const id = window.setInterval(() => void load().catch(() => {}), 3000);
    const md = navigator.mediaDevices;
    const again = () => void scan(false);
    md?.addEventListener?.('devicechange', again);
    return () => {
      window.clearInterval(id);
      md?.removeEventListener?.('devicechange', again);
    };
  }, [load, scan]);

  const list = useMemo(() => numbered(devices), [devices]);
  const dirty = !!draft && !!saved && JSON.stringify({ ...draft, version: 0 }) !== JSON.stringify({ ...saved, version: 0 });

  if (!draft) {
    return <p className="text-sm">{msg?.text ?? 'Loading…'}</p>;
  }

  const choose = (k: OutputKey, value: string) => {
    const x = list.find((d) => `${d.label}\u0000${d.n}` === value);
    setDraft({ ...draft, outputs: { ...draft.outputs, [k]: x ? { label: x.label, n: x.n, id: x.id } : { label: '', n: 0, id: '' } } });
  };
  const valueOf = (k: OutputKey) => {
    const o = draft.outputs[k];
    return o?.label ? `${o.label}\u0000${o.n}` : '';
  };
  const nameOf = (x: { label: string; n: number }) =>
    `${x.label || '(name hidden)'}${list.filter((d) => d.label === x.label).length > 1 ? ` · #${x.n + 1}` : ''}`;

  const save = async () => {
    setBusy(true);
    try {
      const d = await call<{ audio: AudioRouting }>('PUT', 'audio', { outputs: draft.outputs, screens: draft.screens });
      setSaved(d.audio);
      setDraft(d.audio);
      setMsg({ text: 'Saved. Every display window plays through its new speaker now.' });
    } catch (e: any) {
      setMsg({ text: e.message, bad: true });
    } finally {
      setBusy(false);
    }
  };
  const testHere = async (k: OutputKey) => {
    const o = draft.outputs[k];
    const d = o?.label ? findDevice(devices, o) : null;
    if (o?.label && !d) return setMsg({ text: `${OUTPUT_NAMES[k]}: that device is not connected now.`, bad: true });
    try {
      await testTone(2, k === 'speakerA' ? 523 : k === 'speakerB' ? 659 : 784, d ? d.deviceId : 'default');
    } catch (e: any) {
      setMsg({ text: `${OUTPUT_NAMES[k]}: Chrome could not play on that device (${e?.name || e}).`, bad: true });
    }
  };
  const testScreen = async (screen: string) => {
    try {
      await call('POST', 'audio/test', { screen });
      setMsg({ text: screen === 'all' ? 'Every display plays its test sound now (Monitor k beeps k times).' : 'Test sound sent.' });
    } catch (e: any) {
      setMsg({ text: e.message, bad: true });
    }
  };

  const now = Date.now() / 1000;
  return (
    <div className="space-y-4" data-testid="audio-routing">
      {!sinkSupported() && (
        <p className={`${card} text-nebula-blush`}>This browser cannot choose a speaker (setSinkId). Open this page in Chrome.</p>
      )}

      <section className={card}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold text-white">1 · Audio outputs on this PC</h2>
          <button className={`${btn} bg-nebula-surface-700`} onClick={() => void scan(true)}>Refresh</button>
        </div>
        {!labels && (
          <div className="text-sm space-y-2">
            <p>Chrome hides the names of the speakers until this page may use a microphone. Nothing is recorded: the
              permission only reveals the names. (The display windows get it without a question: the start scripts open
              them with that permission.)</p>
            <button className={`${btn} bg-nebula-teal-dark text-nebula-sage`} onClick={() => void scan(true)}>Show the device names</button>
          </div>
        )}
        <ul className="text-sm space-y-1">
          {list.map((d) => <li key={d.id}>{nameOf(d)}</li>)}
          {!list.length && <li>No audio output found.</li>}
        </ul>
      </section>

      <section className={card}>
        <h2 className="font-bold text-white">2 · The speakers</h2>
        {OUTPUTS.map((k) => (
          <div key={k} className="flex flex-wrap items-center gap-3">
            <span className="w-24 font-semibold text-white">{OUTPUT_NAMES[k]}</span>
            <select className={`${field} flex-1 min-w-[16rem]`} value={valueOf(k)} onChange={(e) => choose(k, e.target.value)}
              data-testid={`audio-output-${k}`}>
              <option value="">Windows default device</option>
              {draft.outputs[k]?.label && !findDevice(devices, draft.outputs[k]) && (
                <option value={valueOf(k)}>{nameOf(draft.outputs[k])} (not connected)</option>
              )}
              {list.map((d) => <option key={d.id} value={`${d.label}\u0000${d.n}`}>{nameOf(d)}</option>)}
            </select>
            <button className={`${btn} bg-nebula-surface-700`} onClick={() => void testHere(k)}>Test here</button>
          </div>
        ))}
      </section>

      <section className={card}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold text-white">3 · Which speaker each display uses</h2>
          <button className={`${btn} bg-nebula-surface-700`} onClick={() => void testScreen('all')}>Test all displays at once</button>
        </div>
        <table className="w-full text-sm">
          <thead className="text-left text-nebula-coolgrey">
            <tr><th className="py-1">Display</th><th>Speaker</th><th>Plays through now</th><th /></tr>
          </thead>
          <tbody>
            {SCREENS.map(([id, name]) => {
              const r = reports[id];
              const fresh = r?.at && now - r.at < 24 * 3600;
              const tone = screenTone(id);
              return (
                <tr key={id} className="border-t border-nebula-sage/10 align-top">
                  <td className="py-2 pr-3 text-white">{name}</td>
                  <td className="py-2 pr-3">
                    <select className={field} value={draft.screens[id] || 'default'} data-testid={`audio-screen-${id}`}
                      onChange={(e) => setDraft({ ...draft, screens: { ...draft.screens, [id]: e.target.value as Route } })}>
                      {(Object.keys(ROUTE_NAMES) as Route[]).map((k) => <option key={k} value={k}>{ROUTE_NAMES[k]}</option>)}
                    </select>
                  </td>
                  <td className="py-2 pr-3">
                    {!fresh ? (
                      <span className="text-nebula-coolgrey">window not open</span>
                    ) : (
                      <>
                        <span className={r.ok && !r.error ? 'text-nebula-sage' : 'text-nebula-blush'}>{r.device || '—'}</span>
                        {r.version !== saved?.version && <span className="text-nebula-coolgrey"> (older setting)</span>}
                        {r.error && <div className="text-xs text-nebula-blush">{r.error}</div>}
                      </>
                    )}
                  </td>
                  <td className="py-2 text-right whitespace-nowrap">
                    <button className={`${btn} bg-nebula-surface-700`} onClick={() => void testScreen(id)}
                      title={`${tone.beeps} beep${tone.beeps > 1 ? 's' : ''}`}>Test</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <div className="flex items-center gap-3">
        <button className={`${btn} bg-nebula-teal-dark text-nebula-sage px-5 py-2`} disabled={!dirty || busy} onClick={() => void save()}
          data-testid="audio-save">Save</button>
        {dirty && <button className={`${btn} bg-nebula-surface-700`} onClick={() => setDraft(saved)}>Undo changes</button>}
        {msg && <span className={`text-sm ${msg.bad ? 'text-nebula-blush' : 'text-nebula-sage'}`}>{msg.text}</span>}
      </div>
    </div>
  );
};
