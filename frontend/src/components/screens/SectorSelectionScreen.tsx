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
  const named = companyName ? undefined : newName.trim() || undefined;
  const [open, setOpen] = useState<SectorChoice | null>(null);

  useEffect(() => {
    if (!given?.length) visitorApi.getSectors().then(setSectors).catch(() => setSectors([]));
    voiceService.speak(companyName ? `Which sector does ${companyName} work in?` : 'Which sector does your organisation work in?');
    return () => voiceService.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (s: SectorChoice) => {
    if (s.subsectors.length > 1) setOpen(s);
    else onChoose(s.id, s.subsectors[0]?.key, named);
  };
  const existing = sectors.filter((s) => s.group === 'existing');
  const proposed = sectors.filter((s) => s.group !== 'existing');

  return (
    <CineStage className="min-h-[calc(100vh-65px)] text-white px-4 sm:px-10 py-8" glow="rgba(51,90,100,0.28)" at="50% 20%">
      <div className="max-w-6xl mx-auto" data-testid="sector-select">
        <button onClick={open ? () => setOpen(null) : onBack} className="inline-flex items-center gap-2 text-sm text-nebula-coolgrey hover:text-white cursor-pointer">
          <ArrowLeft className="w-4 h-4" /> {open ? 'All sectors' : 'Back'}
        </button>
        <Kicker className="mt-5" color="#bdd1cf">
          {companyName ? `Welcome, ${companyName}` : 'Welcome to Nebula KnowLab'}
        </Kicker>
        <KineticTitle
          className="mt-2 text-3xl sm:text-5xl"
          period={false}
          parts={open ? [{ text: 'Which part of' }, { text: `${open.name}?`, accent: true }] : [{ text: 'Which sector do you' }, { text: 'work in?', accent: true }]}
        />
        {!companyName && !open && (
          <label className="mt-5 flex flex-col gap-1.5 max-w-md">
            <span className="text-xs uppercase tracking-wider text-nebula-coolgrey">Your company name (optional)</span>
            <input
              data-testid="new-company-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              maxLength={80}
              placeholder="e.g. the name on your badge"
              className="px-4 py-2.5 rounded-xl bg-nebula-surface-900 border border-nebula-sage/25 text-white text-base focus:outline-none focus:border-nebula-sage/60"
            />
          </label>
        )}
        <p className="mt-3 text-base text-[#c9c1be] max-w-3xl">
          {reason ||
            'We will show the presentation prepared for your sector. Everything in it is common to the sector and is not a claim about your organisation.'}
        </p>

        {open ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {open.subsectors.map((sub) => (
              <button
                key={sub.key}
                data-testid={`subsector-${sub.key}`}
                onClick={() => onChoose(open.id, sub.key, named)}
                className="text-left p-5 rounded-2xl bg-nebula-surface-900/80 border border-nebula-sage/20 hover:border-nebula-blush/60 transition-colors cursor-pointer"
              >
                <span className="text-lg font-semibold text-white">{sub.name}</span>
              </button>
            ))}
            <button
              data-testid="subsector-other"
              onClick={() => onChoose(open.id, undefined, named)}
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
              onClick={() => onChoose('general', undefined, named)}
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
