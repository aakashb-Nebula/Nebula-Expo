/**
 * Explore Industries (homepage): choose an industry, then its sector and sub-sector, then watch the eight-chapter
 * industry presentation (IndustryDeck). Same design system as the presentation itself.
 */
import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Home } from 'lucide-react';
import { visitorApi } from '../../services/api';
import { IndustryDeck } from './IndustryDeck';
import { Backdrop, ChapterHead, Kicker, Stage } from './primitives';
import { COLOR, FONT, GRID, tx } from './system';

interface Industry {
  id: string;
  name: string;
  short: string;
  has_site_solutions: boolean;
  sectors: { id: string; name: string; coverage: string; subsectors: { key: string; name: string }[] }[];
}

const W = 1920 - 2 * GRID.margin;

export const ExploreIndustries: React.FC<{
  onHome: () => void;
  /** open this industry at once (the assistant's "show me healthcare") */
  initialDomainId?: string;
  autoStart?: boolean;
  /** the visitor's company, when known: offered for personalisation */
  companyName?: string;
}> = ({ onHome, initialDomainId, autoStart, companyName }) => {
  const [list, setList] = useState<Industry[]>([]);
  const [ind, setInd] = useState<Industry | null>(null);
  const [sec, setSec] = useState<Industry['sectors'][number] | null>(null);
  const [company, setCompany] = useState(companyName || '');
  const [play, setPlay] = useState<{ sector: string; sub: string | null; company: string } | null>(null);

  useEffect(() => {
    visitorApi.getIndustries().then((l: Industry[]) => {
      setList(l);
      const first = initialDomainId ? l.find((x) => x.id === initialDomainId) : null;
      if (first) {
        setInd(first);
        if (first.sectors.length === 1) {
          setSec(first.sectors[0]);
          if (autoStart) setPlay({ sector: first.sectors[0].id, sub: null, company: companyName || '' });
        }
      }
    }).catch(() => setList([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (play)
    return (
      <div className="relative h-[calc(100vh-65px)] min-h-[480px]" data-testid="industry-presentation">
        <IndustryDeck sectorId={play.sector} subsector={play.sub} company={play.company} onBack={() => setPlay(null)} onHome={onHome} />
      </div>
    );

  const start = (sub: string | null) => sec && setPlay({ sector: sec.id, sub, company: company.trim() });
  const back = () => (sec && ind && ind.sectors.length > 1 ? setSec(null) : ind ? (setInd(null), setSec(null)) : onHome());
  const step = !ind ? 'industry' : !sec ? 'sector' : 'subsector';
  const tile = (key: string, title: string, sub: string, onClick: () => void, i: number, testid: string, accent = false, compact = false) => (
    <motion.button key={key} onClick={onClick} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={tx(0.2 + i * 0.05, 0.55)}
      className="text-left rounded-[20px] cursor-pointer group" data-testid={testid}
      style={{ padding: compact ? '14px 20px' : '22px 26px', background: accent ? `${COLOR.blush}14` : COLOR.surface, border: `1px solid ${accent ? COLOR.blush + '66' : COLOR.line}`, minHeight: compact ? 70 : 112 }}>
      <div className="flex items-start justify-between gap-3">
        <span className="font-semibold" style={{ fontSize: compact ? 20 : 25, lineHeight: 1.2, color: COLOR.ink }}>{title}</span>
        <ArrowRight className="w-6 h-6 shrink-0 opacity-40 group-hover:opacity-100" style={{ color: COLOR.blush }} />
      </div>
      {sub && !compact && <div style={{ fontSize: 17, lineHeight: 1.35, color: COLOR.dim, marginTop: 8, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{sub}</div>}
    </motion.button>
  );

  return (
    <div className="relative h-[calc(100vh-65px)] min-h-[480px]" data-testid="explore-industries">
      <Stage testid="industry-picker" dataChapter={step}>
        <Backdrop tone={COLOR.teal} variant={step === 'industry' ? 0 : step === 'sector' ? 3 : 6} />
        <AnimatePresence mode="wait">
          <motion.div key={step + (ind?.id || '') + (sec?.id || '')} className="absolute inset-0" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={tx(0, 0.5)}>
            {step === 'industry' && (
              <>
                <ChapterHead kicker="Explore industries · ten industries" title="Choose an industry." accent="industry." />
                <div className="absolute grid" style={{ left: GRID.margin, top: 380, width: W, gridTemplateColumns: 'repeat(5, 1fr)', gap: 20 }}>
                  {list.map((x, i) => tile(x.id, x.name, x.short, () => { setInd(x); setSec(x.sectors.length === 1 ? x.sectors[0] : null); }, i, `industry-${x.id}`))}
                </div>
              </>
            )}
            {step === 'sector' && ind && (
              <>
                <ChapterHead kicker={ind.name} title="Which sector?" accent="sector?" />
                <div className="absolute grid" style={{ left: GRID.margin, top: 380, width: W, gridTemplateColumns: 'repeat(3, 1fr)', gap: 20 }}>
                  {ind.sectors.map((s, i) => tile(s.id, s.name, s.coverage, () => setSec(s), i, `sector-${s.id}`))}
                </div>
              </>
            )}
            {step === 'subsector' && sec && (
              <>
                <ChapterHead kicker={`${ind?.name}${ind && ind.name !== sec.name ? ' · ' + sec.name : ''}`} title={sec.subsectors.length > 1 ? 'Which part of it?' : 'Ready to start.'} accent={sec.subsectors.length > 1 ? 'it?' : 'start.'} />
                <div className="absolute grid" data-testid="subsector-grid"
                  style={{ left: GRID.margin, top: 370, width: W, gridTemplateColumns: `repeat(${sec.subsectors.length > 8 ? 4 : 3}, 1fr)`, gap: sec.subsectors.length > 8 ? 14 : 20, maxHeight: 470, overflowY: 'auto' }}>
                  {tile('__whole', sec.subsectors.length > 1 ? `The whole sector` : sec.name, sec.subsectors.length > 8 ? '' : sec.coverage, () => start(null), 0, 'subsector-whole', true, sec.subsectors.length > 8)}
                  {sec.subsectors.length > 1 && sec.subsectors.map((s, i) => tile(s.key, s.name, '', () => start(s.key), i + 1, `subsector-${s.key}`, false, sec.subsectors.length > 8))}
                </div>
                <div className="absolute flex items-center gap-4" style={{ left: GRID.margin, top: 880 }}>
                  <Kicker>Your company (optional)</Kicker>
                  <input
                    data-testid="industry-company"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    maxLength={60}
                    placeholder="Used only to address you"
                    className="rounded-xl outline-none"
                    style={{ width: 520, padding: '12px 18px', fontSize: 22, background: COLOR.surfaceHi, border: `1px solid ${COLOR.lineHi}`, color: COLOR.ink, fontFamily: FONT.display }}
                  />
                </div>
              </>
            )}
          </motion.div>
        </AnimatePresence>
        <div className="absolute flex items-center gap-4" style={{ left: GRID.margin, bottom: 44 }}>
          <button onClick={onHome} className="flex items-center justify-center rounded-full cursor-pointer" style={{ width: 54, height: 54, background: 'rgba(255,255,255,0.06)' }} title="Home">
            <Home className="w-6 h-6" />
          </button>
          {step !== 'industry' && (
            <button onClick={back} className="inline-flex items-center gap-2 rounded-full cursor-pointer" style={{ height: 54, padding: '0 22px', fontSize: 19, background: 'rgba(255,255,255,0.06)' }} data-testid="industry-back">
              <ArrowLeft className="w-5 h-5" /> Back
            </button>
          )}
        </div>
      </Stage>
    </div>
  );
};
