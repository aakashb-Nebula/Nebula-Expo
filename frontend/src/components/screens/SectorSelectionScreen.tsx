import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass } from 'lucide-react';
import { visitorApi } from '../../services/api';
import { voiceService } from '../../services/voiceService';
import { SectorChoice } from '../../types/visitor';
import { CineStage, Kicker, KineticTitle } from '../cinema-ui/CineKit';

interface SectorSelectionScreenProps {
  /** the visitor's company name when they gave one; empty when they chose to start from a sector */
  companyName?: string;
  /** why we are asking (not found, not classified, identity to confirm) */
  reason?: string;
  sectors?: SectorChoice[];
  /** a company that is not listed: the name the visitor typed or said, to confirm or correct here (optional) */
  suggestedName?: string;
  onChoose: (sectorId: string, subsector?: string, companyName?: string) => void;
  onBack: () => void;
}

/**
 * Case C of the master template: the company was not found, is not classified, or its identity needs confirming.
 * The visitor chooses their sector (and sub-sector, when the sector has several); the presentation is then the same
 * sector-level presentation every company in that sector receives. "Other" (sub-sector not listed) uses the sector's
 * own sector-level content; "Not sure" opens the cross-sector version.
 */
export const SectorSelectionScreen: React.FC<SectorSelectionScreenProps> = ({ companyName, suggestedName, reason, sectors: given, onChoose, onBack }) => {
  const [sectors, setSectors] = useState<SectorChoice[]>(given || []);
  // a new company: its name (optional), shown in the presentation as given and labelled as not verified
  const [newName, setNewName] = useState(suggestedName || '');
  const [open, setOpen] = useState<SectorChoice | null>(null);
  // a company that is not listed: sector first, then sub-sector, then its name (the name personalises the
  // presentation; the sector and sub-sector select it)
  const [chosen, setChosen] = useState<{ sector: SectorChoice; sub?: { key: string; name: string } } | null>(null);
  // Round 12: a name the visitor already gave (typed, said or read from the badge, not in our directory) is kept: the
  // presentation starts as soon as the sub-sector is chosen, addressed with that name. Only a visitor who gave no
  // name (Explore by industry) is asked for one, and may skip it.
  const named = (suggestedName || '').trim();
  const [editing, setEditing] = useState(false);
  const choose = (s: SectorChoice, sub?: { key: string; name: string }) => {
    if (companyName) onChoose(s.id, sub?.key, undefined);
    else if (named) onChoose(s.id, sub?.key, newName.trim() || named);
    else setChosen({ sector: s, sub });
  };

  useEffect(() => {
    if (!given?.length) visitorApi.getSectors().then(setSectors).catch(() => setSectors([]));
    voiceService.speak(companyName ? `Which sector does ${companyName} work in?` : named ? `Which sector does ${named} work in?` : 'Which sector does your organisation work in?');
    return () => voiceService.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (s: SectorChoice) => {
    if (s.subsectors.length > 1) setOpen(s);
    else choose(s, s.subsectors[0]);
  };
  useEffect(() => {
    if (chosen) voiceService.speak('And what is the name of your company?');
  }, [chosen]);
  const existing = sectors.filter((s) => s.group === 'existing');
  const proposed = sectors.filter((s) => s.group !== 'existing');

  return (
    <CineStage className="min-h-[calc(100vh-65px)] text-white px-4 sm:px-10 py-8" glow="rgba(51,90,100,0.28)" at="50% 20%">
      <div className="max-w-6xl mx-auto" data-testid="sector-select">
        <button
          onClick={chosen ? () => setChosen(null) : open ? () => setOpen(null) : onBack}
          className="inline-flex items-center gap-2 text-sm text-nebula-coolgrey hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> {chosen ? 'Change sector' : open ? 'All sectors' : 'Back'}
        </button>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Kicker color="#bdd1cf">
            {companyName ? `Welcome, ${companyName}` : named ? `Welcome, ${newName.trim() || named}` : 'Welcome to Nebula KnowLab'}
          </Kicker>
          {!companyName && named && !chosen && (
            editing ? (
              <input
                data-testid="sector-name-edit"
                autoFocus
                value={newName}
                maxLength={80}
                onChange={(e) => setNewName(e.target.value)}
                onBlur={() => setEditing(false)}
                onKeyDown={(e) => e.key === 'Enter' && setEditing(false)}
                aria-label="Company name"
                className="px-3 py-1.5 rounded-lg bg-nebula-surface-900 border border-nebula-sage/30 text-white text-sm focus:outline-none focus:border-nebula-sage/60"
              />
            ) : (
              <button
                data-testid="sector-name-change"
                onClick={() => setEditing(true)}
                className="text-xs text-nebula-coolgrey hover:text-white underline underline-offset-4 cursor-pointer"
              >
                Change name
              </button>
            )
          )}
        </div>
        <KineticTitle
          className="mt-2 text-3xl sm:text-5xl"
          period={false}
          parts={
            chosen
              ? [{ text: 'What is your' }, { text: 'company called?', accent: true }]
              : open
                ? [{ text: 'Which part of' }, { text: `${open.name}?`, accent: true }]
                : [{ text: 'Which sector do you' }, { text: 'work in?', accent: true }]
          }
        />
        {!chosen && (
          <p className="mt-3 text-base text-[#c9c1be] max-w-3xl">
            {reason ||
              (named
                ? `“${newName.trim() || named}” is not in our company directory yet. Choose its sector and sub-sector: you will see the presentation prepared for that industry, addressed to you by this name (not verified).`
                : 'We will show the presentation prepared for your sector. Everything in it is common to the sector and is not a claim about your organisation.')}
          </p>
        )}

        {chosen ? (
          <form
            className="mt-6 max-w-xl"
            data-testid="new-company-step"
            onSubmit={(e) => {
              e.preventDefault();
              onChoose(chosen.sector.id, chosen.sub?.key, newName.trim() || undefined);
            }}
          >
            <p className="text-sm text-nebula-warmgrey" data-testid="new-company-chosen">
              {chosen.sector.name}
              {chosen.sub ? <span className="text-white"> · {chosen.sub.name}</span> : <span className="text-nebula-coolgrey"> · whole sector</span>}
            </p>
            <label className="mt-4 flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-nebula-coolgrey">Company name</span>
              <input
                data-testid="new-company-name"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={80}
                placeholder="e.g. the name on your badge"
                className="px-4 py-3 rounded-xl bg-nebula-surface-900 border border-nebula-sage/25 text-white text-lg focus:outline-none focus:border-nebula-sage/60"
              />
            </label>
            <p className="mt-2 text-xs text-nebula-coolgrey">
              Used to address you in the presentation. Its content is about your sector and sub-sector, not facts about your company,
              and the name is not added to our company records.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="submit"
                data-testid="new-company-continue"
                disabled={!newName.trim()}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#a63826] hover:bg-[#7a232e] text-white text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Show the presentation <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="new-company-skip"
                onClick={() => onChoose(chosen.sector.id, chosen.sub?.key, undefined)}
                className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-sm text-nebula-warmgrey cursor-pointer"
              >
                Continue without a name
              </button>
            </div>
          </form>
        ) : open ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {open.subsectors.map((sub) => (
              <button
                key={sub.key}
                data-testid={`subsector-${sub.key}`}
                onClick={() => choose(open, sub)}
                className="text-left p-5 rounded-2xl bg-nebula-surface-900/80 border border-nebula-sage/20 hover:border-nebula-blush/60 transition-colors cursor-pointer"
              >
                <span className="text-lg font-semibold text-white">{sub.name}</span>
              </button>
            ))}
            <button
              data-testid="subsector-other"
              onClick={() => choose(open)}
              className="text-left p-5 rounded-2xl border border-dashed border-nebula-sage/30 hover:border-nebula-blush/60 transition-colors cursor-pointer"
            >
              <span className="text-lg font-semibold text-nebula-warmgrey">Other</span>
              <span className="block mt-1 text-sm text-nebula-coolgrey">Not listed here: show the presentation for the whole sector</span>
            </button>
          </div>
        ) : (
          <>
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {existing.map((s) => (
                <SectorCard key={s.id} s={s} onPick={pick} />
              ))}
            </div>
            {proposed.length > 0 && (
              <>
                <p className="mt-8 text-[11px] font-mono uppercase tracking-widest text-nebula-blush">More sectors</p>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {proposed.map((s) => (
                    <SectorCard key={s.id} s={s} onPick={pick} small />
                  ))}
                </div>
              </>
            )}
            <button
              data-testid="sector-general"
              onClick={() => {
                const general = sectors.find((x) => x.id === 'general') || { id: 'general', name: 'Every organisation', group: 'existing', coverage: '', subsectors: [] };
                choose(general as SectorChoice);
              }}
              className="mt-8 inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-sm text-nebula-warmgrey hover:text-white cursor-pointer"
            >
              <Compass className="w-4 h-4" /> Not sure: show what applies to every organisation
            </button>
          </>
        )}
      </div>
    </CineStage>
  );
};

const SectorCard: React.FC<{ s: SectorChoice; onPick: (s: SectorChoice) => void; small?: boolean }> = ({ s, onPick, small }) => (
  <button
    data-testid={`sector-${s.id}`}
    onClick={() => onPick(s)}
    className={`group text-left rounded-2xl bg-nebula-surface-900/80 border border-nebula-sage/20 hover:border-nebula-blush/60 transition-colors cursor-pointer ${small ? 'p-4' : 'p-5'}`}
  >
    <span className={`flex items-start justify-between gap-3 font-semibold text-white ${small ? 'text-base' : 'text-lg'}`}>
      {s.name}
      <ArrowRight className="w-4 h-4 mt-1 shrink-0 text-nebula-coolgrey group-hover:text-nebula-blush" />
    </span>
    {!small && s.coverage && <span className="block mt-2 text-sm text-nebula-coolgrey line-clamp-2">{s.coverage}</span>}
  </button>
);
