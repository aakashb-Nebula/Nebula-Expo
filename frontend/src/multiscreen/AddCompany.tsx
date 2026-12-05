/**
 * Admin: add the next company to the queue while other presentations are running. The same steps as the laptop's own
 * identification (a new visitor session, the company confirmed or a typed name with its sector, the presentation
 * prepared on the server), then the visitor is registered as QUEUED. The laptop takes it as soon as it is free (it
 * adopts the first visitor waiting for it), so nothing that is already playing is touched.
 */
import React, { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { visitorApi } from '../services/api';
import type { CompanySearchItem, SectorChoice } from '../types/visitor';
import type { ShowClient } from './showClient';

type Pick = { id?: string; name: string };

export const AddCompany: React.FC<{ client: ShowClient; admin: boolean }> = ({ client, admin }) => {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<CompanySearchItem[]>([]);
  const [pick, setPick] = useState<Pick | null>(null);
  const [sectors, setSectors] = useState<SectorChoice[] | null>(null);
  const [sector, setSector] = useState('');
  const [sub, setSub] = useState('');
  const [sid, setSid] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (q.trim().length < 2 || pick) return setHits([]);
    let gone = false;
    const t = window.setTimeout(() => {
      visitorApi.searchCompanies(q.trim(), 6).then((h) => !gone && setHits(h)).catch(() => !gone && setHits([]));
    }, 300);
    return () => {
      gone = true;
      window.clearTimeout(t);
    };
  }, [q, pick]);

  const reset = () => {
    setQ('');
    setHits([]);
    setPick(null);
    setSectors(null);
    setSector('');
    setSub('');
    setSid(null);
  };

  /** prepared: wait for the presentation, then queue the visitor for the laptop */
  const queue = async (id: string, name: string) => {
    setBusy('Preparing the presentation…');
    // Final round: ready only once its narration is recorded (a company presented for the first time takes longer);
    // a visitor is never queued with a presentation that is not prepared
    let ready = false;
    for (let i = 0; i < 260 && !ready; i++) {
      const st = await visitorApi.getPresentationStatus(id).catch(() => null);
      if (st && (st.is_ready || st.status === 'READY' || st.status === 'PARTIAL')) ready = true;
      else if (st?.status === 'FAILED') throw new Error((st as { message?: string }).message || st.error_message || 'The presentation could not be prepared.');
      else {
        if (st && (st as { message?: string }).message) setBusy(`${(st as { message?: string }).message}…`);
        await new Promise((r) => setTimeout(r, 700));
      }
    }
    if (!ready) throw new Error('The presentation is still being prepared. Please try again in a moment.');
    setBusy('Adding to the queue…');
    await client.register(id);
    setMsg({ ok: true, text: `${name} is queued for the laptop; Phase 0 starts there as soon as it is free.` });
    reset();
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setMsg(null);
    try {
      await fn();
    } catch (e: any) {
      setMsg({ ok: false, text: e?.response?.data?.detail || e?.message || 'The company could not be added.' });
    } finally {
      setBusy('');
    }
  };

  /** a company from the directory: confirmed, then prepared from its own classification (or its sector, chosen next) */
  const choose = (p: Pick) =>
    run(async () => {
      setPick(p);
      setBusy('Starting a visitor session…');
      const id = (await visitorApi.startSession('admin-queue', 'admin')).session_id;
      setSid(id);
      if (p.id) await visitorApi.confirmCompany(id, p.id, p.name);
      const prep = p.id ? await visitorApi.prepareMaster(id) : { needs_sector: true, sectors: [] as SectorChoice[] };
      if (prep.needs_sector) {
        setSectors(prep.sectors?.length ? prep.sectors : await visitorApi.getSectors());
        return;
      }
      await queue(id, p.name);
    });

  const withSector = () =>
    run(async () => {
      if (!sid || !pick || !sector) return;
      setBusy('Preparing the presentation…');
      await visitorApi.prepareMaster(sid, sector, sub || undefined, pick.id ? undefined : pick.name);
      await queue(sid, pick.name);
    });

  const subs = sectors?.find((s) => s.id === sector)?.subsectors ?? [];
  const field = 'w-full rounded-lg bg-nebula-surface-900 border border-nebula-sage/20 px-3 py-2 text-sm text-white focus:outline-none focus:border-nebula-teal';
  return (
    <section className="rounded-xl border border-nebula-sage/15 bg-nebula-surface-900/50 p-4 space-y-3" data-testid="admin-add-company">
      <h2 className="text-[11px] font-mono uppercase tracking-widest text-nebula-slate flex items-center gap-2">
        <Plus className="w-3.5 h-3.5" /> Add the next company
      </h2>
      {!admin ? (
        <p className="text-xs text-nebula-slate">Only the admin can add companies.</p>
      ) : !pick ? (
        <>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-nebula-slate" />
            <input className={`${field} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Company name" data-testid="add-company-input" />
          </div>
          <div className="space-y-1">
            {hits.map((h) => (
              <button key={h.id} onClick={() => choose({ id: h.id, name: h.display_name })} className="w-full text-left rounded-lg px-3 py-2 text-sm hover:bg-nebula-surface-800 text-white" data-testid="add-company-hit">
                {h.display_name}
              </button>
            ))}
            {q.trim().length >= 2 && (
              <button onClick={() => choose({ name: q.trim() })} className="w-full text-left rounded-lg px-3 py-2 text-xs text-nebula-sage hover:bg-nebula-surface-800" data-testid="add-company-new">
                Not listed: add “{q.trim()}” with its sector (name shown as given, not verified)
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-white">{pick.name}{pick.id ? '' : ' · not verified'}</p>
          {sectors && (
            <>
              <select className={field} value={sector} onChange={(e) => { setSector(e.target.value); setSub(''); }} data-testid="add-company-sector">
                <option value="">Sector…</option>
                {sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              {subs.length > 0 && (
                <select className={field} value={sub} onChange={(e) => setSub(e.target.value)} data-testid="add-company-subsector">
                  <option value="">The whole sector</option>
                  {subs.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
                </select>
              )}
              <button disabled={!sector || !!busy} onClick={withSector} className="w-full rounded-lg bg-nebula-teal-dark/70 px-3 py-2 text-sm text-white disabled:opacity-40" data-testid="add-company-queue">
                Prepare and queue
              </button>
            </>
          )}
          {!busy && <button onClick={reset} className="text-xs text-nebula-slate hover:text-white">Cancel</button>}
        </div>
      )}
      {busy && <p className="text-xs text-nebula-sage" data-testid="add-company-busy">{busy}</p>}
      {msg && <p className={`text-xs ${msg.ok ? 'text-nebula-sage' : 'text-nebula-blush'}`} data-testid="add-company-msg">{msg.text}</p>}
    </section>
  );
};
