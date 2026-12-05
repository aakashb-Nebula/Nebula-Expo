/**
 * The homepage company search: type the company name and pick it from the suggestions (verified directory records,
 * their aliases, partial and case-insensitive names). A pick goes to the confirmation screen like any other match;
 * nothing is selected automatically. When the company is not listed, Enter (or "Add") continues straight to sector →
 * subsector with the name as typed (never saved to the permanent company directory); "Explore by industry" needs no
 * name at all.
 */
import React, { useEffect, useRef, useState } from 'react';
import { BadgeCheck, Building2, Loader2, Plus, Search } from 'lucide-react';
import { visitorApi } from '../../services/api';
import type { CompanySearchItem } from '../../types/visitor';

export const HomeSearch: React.FC<{
  onPick: (c: { id: string; name: string }) => void;
  onAdd: (typed: string) => void;
}> = ({ onPick, onAdd }) => {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<CompanySearchItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const seq = useRef(0);

  // suggestions while typing: one request per pause (250 ms), and an older answer never replaces a newer one
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits(null);
      setBusy(false);
      return;
    }
    const n = ++seq.current;
    setBusy(true);
    const t = window.setTimeout(() => {
      visitorApi
        .searchCompanies(term, 6)
        .then((h) => n === seq.current && setHits(h))
        .catch(() => n === seq.current && setHits([]))
        .finally(() => n === seq.current && setBusy(false));
    }, 250);
    return () => window.clearTimeout(t);
  }, [q]);

  const term = q.trim();
  const list = hits || [];
  const pick = (c: CompanySearchItem) => {
    setOpen(false);
    onPick({ id: c.id, name: c.display_name });
  };
  // Enter on the typed name (Round 12): the shared directory rule decides. A listed company goes to its
  // confirmation as before; a name several companies share opens the choice; a name that is not in the directory
  // goes straight on to the sector choice, carrying the name as typed (never saved to the directory).
  const submit = async () => {
    if (!term) return;
    const n = ++seq.current;
    setBusy(true);
    try {
      const res = await visitorApi.resolveCompany(term, 'search');
      if (n !== seq.current) return;
      if (res.company) pick(res.company);
      else if (res.candidates.length) {
        setHits(res.candidates);
        setOpen(true);
      } else {
        setOpen(false);
        onAdd(term);
      }
    } catch {
      // the directory cannot be asked: the visitor still goes on with the name as typed
      if (n === seq.current) onAdd(term);
    } finally {
      if (n === seq.current) setBusy(false);
    }
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') setCursor((c) => Math.min(list.length, c + 1));
    else if (e.key === 'ArrowUp') setCursor((c) => Math.max(-1, c - 1));
    else if (e.key === 'Enter') {
      if (cursor >= 0 && cursor < list.length) pick(list[cursor]);
      else if (cursor === list.length && term) onAdd(term);
      else void submit();
    } else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div className="relative w-full" data-testid="home-search">
      <div className="flex items-center gap-3 rounded-2xl border border-[#d4b98c]/30 bg-[#150a0e]/70 px-5 focus-within:border-[#d4b98c]/70 transition-colors">
        <Search className="w-6 h-6 text-[#d4b98c] shrink-0" />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setCursor(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          placeholder="Search your company name…"
          aria-label="Search your company name"
          autoComplete="off"
          spellCheck={false}
          className="flex-1 bg-transparent py-4 text-lg text-[#f2e8dc] placeholder-[#c4a4aa] outline-none"
          data-testid="home-search-input"
        />
        {busy && <Loader2 className="w-5 h-5 text-[#c4a4aa] animate-spin" />}
      </div>
      {open && term.length >= 2 && hits !== null && (
        <div className="absolute left-0 right-0 top-full mt-2 z-30 rounded-2xl border border-white/10 bg-[#2b1219]/95 backdrop-blur p-2 shadow-2xl" data-testid="home-search-results" role="listbox">
          {list.length === 0 && (
            <p className="px-3 py-2 text-sm text-[#d4b5b9]" data-testid="home-search-empty">
              “{term}” is not in our directory. Press Enter to continue with this name and choose its industry.
            </p>
          )}
          {list.map((c, i) => {
            const verified = c.verification_status === 'verified';
            return (
              <button
                key={c.id}
                role="option"
                aria-selected={cursor === i}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(c)}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left ${cursor === i ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'}`}
                data-testid="home-search-hit"
                data-verified={verified}
              >
                <Building2 className="w-5 h-5 text-[#d4b5b9] shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-base text-[#f2e8dc] truncate">{c.display_name}</span>
                  <span className="block text-xs text-[#d4b5b9] truncate">
                    {[c.legal_name && c.legal_name !== c.display_name ? c.legal_name : '', c.website_domain].filter(Boolean).join(' · ') || ' '}
                  </span>
                </span>
                <span className={`shrink-0 inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider ${verified ? 'text-[#d4b5b9]' : 'text-[#d4b98c]'}`}>
                  {verified ? <BadgeCheck className="w-3.5 h-3.5" /> : null}
                  {verified ? 'Verified' : 'Unverified record'}
                </span>
              </button>
            );
          })}
          <button
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onAdd(term)}
            className={`mt-1 w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left border-t border-white/10 ${cursor === list.length ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'}`}
            data-testid="home-search-add"
          >
            <Plus className="w-5 h-5 text-[#d4b98c] shrink-0" />
            <span className="text-sm text-[#f2e8dc]">
              Can’t find your company? <span className="text-[#d4b98c]">Add “{term}”</span>
              <span className="block text-xs text-[#d4b5b9]">Choose its industry and sub-sector; the name is shown as you give it, not verified.</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
