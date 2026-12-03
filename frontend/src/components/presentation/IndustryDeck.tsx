/**
 * Explore Industries: the eight-chapter industry presentation. ONE framework for every industry, sector and sub-sector;
 * the content comes from GET /visitor/industry-presentation (sector library, playbooks and the official NEBULA site,
 * see backend industry_presentation.py) and nothing here is industry-specific.
 *
 *   1 Introduction · 2 Operations · 3 Challenges · 4 Technology opportunities · 5 NEBULA solutions ·
 *   6 Solution visualization (before / after) · 7 Business impact (potential) · 8 Closing
 */
import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { visitorApi } from '../../services/api';
import { DeckPlayer, DeckChapter } from './DeckPlayer';
import { Arrow, Backdrop, Card, ChapterHead, Chip, Flow, Kicker, MapRow, Note, Steps, useEnter } from './primitives';
import { COLOR, FONT, GRID, TYPE, tx } from './system';

export interface IndustryDeckData {
  industry: { id: string; name: string };
  sector: { id: string; name: string };
  subsector: { key: string; name: string } | null;
  company: string;
  playbook: string | null;
  playbook_match: string | null;
  limitations: string[];
  chapters: any[];
}

const W = 1920 - 2 * GRID.margin;
const clamp = (lines: number): Record<string, any> => ({ display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' });
const T: React.FC<{ children: React.ReactNode; size?: number; color?: string; lines?: number; style?: Record<string, any> }> = ({ children, size = TYPE.body, color = COLOR.body, lines, style }) => (
  <div style={{ fontSize: size, lineHeight: 1.38, color, ...(lines ? clamp(lines) : {}), ...style }}>{children}</div>
);
/** a title that stays on its lines: long sector names are set smaller */
const titleSize = (s: string, base = TYPE.title) => (s.length > 44 ? base - 22 : s.length > 30 ? base - 12 : base);

/* ------------------------------------------------------------------ chapters */

const Intro: React.FC<{ c: any; d: IndustryDeckData }> = ({ c, d }) => {
  const enter = useEnter();
  const hero = c.title as string;
  return (
    <>
      <Backdrop tone={COLOR.teal} variant={0} />
      <div className="absolute" style={{ left: GRID.margin, top: 190, width: 1040 }}>
        <motion.div {...enter(0, 8)}><Kicker color={COLOR.blush}>01 · {c.kicker}</Kicker></motion.div>
        {c.company && (
          <motion.div {...enter(0.25, 10)} style={{ marginTop: 26, fontSize: TYPE.h3, color: COLOR.sage }} data-testid="deck-company">
            Prepared for {c.company}
          </motion.div>
        )}
        <h1 className="font-bold" style={{ marginTop: c.company ? 10 : 24, fontSize: hero.length > 36 ? 80 : hero.length > 24 ? 96 : TYPE.hero, lineHeight: 1.02, letterSpacing: '-0.025em' }}>
          {hero.split(/\s+/).map((w, i) => (
            <motion.span key={i} className="inline-block mr-[0.24em]" {...enter(0.35 + i * 0.07, 22)}>{w}</motion.span>
          ))}
        </h1>
        <motion.div {...enter(1.1)} style={{ marginTop: 34 }}><T size={c.lead.length > 220 ? 28 : TYPE.lead} lines={6}>{c.lead}</T></motion.div>
        {c.body && <motion.div {...enter(1.6)} style={{ marginTop: 20 }}><T size={TYPE.small + 1} color={COLOR.dim} lines={3}>{c.body}</T></motion.div>}
      </div>
      <div className="absolute" style={{ left: 1260, top: 230, width: 1920 - 1260 - GRID.margin }}>
        {c.nebula ? (
          <Card delay={1.9} accent={COLOR.sage} pad={32}>
            <Kicker color={COLOR.sage}>NEBULA in {d.industry.name}</Kicker>
            <T size={TYPE.small + 1} lines={8} style={{ marginTop: 14 }}>{c.nebula}</T>
            {(c.audiences || []).length > 0 && (
              <div className="flex flex-wrap gap-2" style={{ marginTop: 18 }}>
                {c.audiences.map((a: string, i: number) => <Chip key={a} delay={2.3 + i * 0.1}>{a}</Chip>)}
              </div>
            )}
          </Card>
        ) : (
          <Card delay={1.9} accent={COLOR.sage} pad={32}>
            <Kicker color={COLOR.sage}>Sector</Kicker>
            <T size={TYPE.small + 2} style={{ marginTop: 12 }}>{d.sector.name}</T>
          </Card>
        )}
      </div>
    </>
  );
};

const Operations: React.FC<{ c: any }> = ({ c }) => {
  const enter = useEnter();
  return (
    <>
      <Backdrop tone={COLOR.plum} variant={1} />
      <ChapterHead n={2} kicker={c.kicker} title="How the work flows." accent="flows." color={COLOR.sage} />
      <div className="absolute" style={{ left: GRID.margin, top: GRID.contentY, width: W }} data-testid="deck-flow">
        <Flow steps={c.flow} width={W} delay={0.7} color={COLOR.sage} />
      </div>
      <motion.div {...enter(0.7 + c.flow.length * 0.5)} className="absolute grid" style={{ left: GRID.margin, top: 690, width: W, gridTemplateColumns: '1fr 1fr', gap: 40 }}>
        <div>
          <Kicker>Areas of work</Kicker>
          <div className="flex flex-wrap gap-2" style={{ marginTop: 12 }}>{(c.areas || []).map((a: string) => <Chip key={a}>{a}</Chip>)}</div>
        </div>
        {(c.requirements || []).length > 0 && (
          <div>
            <Kicker>What the work requires</Kicker>
            <div className="flex flex-wrap gap-2" style={{ marginTop: 12 }}>{c.requirements.map((a: string) => <Chip key={a} color={COLOR.blush}>{a}</Chip>)}</div>
          </div>
        )}
      </motion.div>
    </>
  );
};

const Challenges: React.FC<{ c: any }> = ({ c }) => {
  const enter = useEnter();
  const n = c.items.length;
  return (
    <>
      <Backdrop tone={COLOR.wine} variant={2} />
      <ChapterHead n={3} kicker={c.kicker} title={c.title + '.'} accent="stuck." color={COLOR.problem} />
      <div className="absolute grid" style={{ left: GRID.margin, top: GRID.contentY - 20, width: W, gridTemplateColumns: `repeat(${n}, 1fr)`, gap: 32 }} data-testid="deck-challenges">
        {c.items.map((p: any, i: number) => (
          <motion.div key={p.id} {...enter(0.8 + i * 0.7, 24)} style={{ borderTop: `3px solid ${COLOR.problem}`, paddingTop: 22, height: 430 }}>
            <div style={{ fontFamily: FONT.mono, fontSize: 18, color: COLOR.problem }}>{String(i + 1).padStart(2, '0')}</div>
            <T size={n > 3 ? 24 : 30} color={COLOR.ink} lines={3} style={{ fontWeight: 700, marginTop: 10, lineHeight: 1.18 }}>{p.title}</T>
            <T size={n > 3 ? 17 : 19} lines={n > 3 ? 6 : 4} style={{ marginTop: 12 }}>{p.text}</T>
            <div style={{ marginTop: 14 }} className="space-y-1.5">
              {(p.causes || []).map((x: string) => (
                <T key={x} size={n > 3 ? 15 : 17} color={COLOR.dim} lines={2}>— {x}</T>
              ))}
            </div>
            {p.example && (
              <T size={n > 3 ? 15 : 17} color={COLOR.blush} lines={3} style={{ marginTop: 12, fontStyle: 'italic' }}>e.g. {p.example}</T>
            )}
          </motion.div>
        ))}
      </div>
      <div className="absolute" style={{ left: GRID.margin, top: 838 }}><Note delay={0.8 + n * 0.7}>{c.note}</Note></div>
    </>
  );
};

const Opportunities: React.FC<{ c: any }> = ({ c }) => {
  const enter = useEnter();
  const hasData = (c.records || []).length > 0 && (c.fields || []).length > 0;
  return (
    <>
      <Backdrop tone={COLOR.teal} variant={3} />
      <ChapterHead n={4} kicker={c.kicker} title="Where technology helps." accent="helps." color={COLOR.sage} />
      <div className="absolute flex" style={{ left: GRID.margin, top: GRID.contentY - 20, width: W, gap: 44 }}>
        {hasData && (
          <div className="shrink-0 flex items-start" style={{ width: 760, gap: 22 }} data-testid="deck-data">
            <div style={{ width: 330 }}>
              <Kicker color={COLOR.problem}>Records today</Kicker>
              <div className="space-y-2.5" style={{ marginTop: 14 }}>
                {c.records.slice(0, 5).map((r: string, i: number) => (
                  <motion.div key={r} {...enter(0.7 + i * 0.15, 0)} className="flex items-center gap-3 rounded-xl" style={{ padding: '8px 14px', border: `1px dashed ${COLOR.lineHi}`, fontSize: 18, lineHeight: 1.25, color: COLOR.body }}>
                    <span className="shrink-0" style={{ width: 14, height: 18, border: `1.5px solid ${COLOR.dim}`, borderRadius: 3 }} />
                    <span>{r}</span>
                  </motion.div>
                ))}
              </div>
            </div>
            <div style={{ paddingTop: 160 }}><Arrow w={72} delay={1.8} /></div>
            <div style={{ width: 330 }}>
              <Kicker color={COLOR.sage}>Structured, searchable</Kicker>
              <div className="rounded-xl overflow-hidden" style={{ marginTop: 14, border: `1px solid ${COLOR.sage}55` }}>
                {c.fields.slice(0, 5).map((f: string, i: number) => (
                  <motion.div key={f} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={tx(2.3 + i * 0.12, 0.4)} className="flex items-center justify-between gap-3"
                    style={{ padding: '9px 16px', fontSize: 18, lineHeight: 1.25, borderTop: i ? `1px solid ${COLOR.line}` : 'none', background: i % 2 ? 'transparent' : `${COLOR.sage}0d` }}>
                    <span>{f}</span>
                    <span className="shrink-0" style={{ width: 56, height: 8, borderRadius: 4, background: `${COLOR.sage}33` }} />
                  </motion.div>
                ))}
              </div>
              {c.playbook && <T size={15} color={COLOR.faint} style={{ marginTop: 10 }}>Records and fields: {c.playbook} playbook</T>}
            </div>
          </div>
        )}
        <div className={`flex-1 min-w-0 ${c.items.length > 3 ? 'grid grid-cols-2 gap-3 content-start' : 'space-y-3'}`} data-testid="deck-opportunities">
          {c.items.map((x: any, i: number) => (
            <Card key={x.challenge} delay={hasData ? 2.8 + i * 0.4 : 0.8 + i * 0.4} accent={COLOR.sage} pad={c.items.length > 3 ? 16 : 20}>
              <T size={c.items.length > 3 ? 19 : 21} color={COLOR.ink} style={{ fontWeight: 700 }}>{x.challenge}</T>
              {(x.phases || []).length > 0 && (
                <div style={{ marginTop: 4, fontFamily: FONT.mono, fontSize: 13, color: COLOR.dim }}>PHASES {x.phases.join(' · ')}</div>
              )}
              <div className="space-y-1" style={{ marginTop: 8 }}>
                {/* beside the records panel, three stacked cards fit above the captions with their first two uses */}
                {(x.uses || []).slice(0, hasData && c.items.length <= 3 ? 2 : undefined).map((u: string) => (
                  <div key={u} className="flex items-start gap-3" style={{ fontSize: c.items.length > 3 ? 16 : hasData ? 17 : 18, lineHeight: 1.3, color: COLOR.body }}>
                    <span className="shrink-0 rounded-full" style={{ width: 7, height: 7, marginTop: 9, background: COLOR.sage }} />
                    {u}
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </div>
    </>
  );
};

const Solutions: React.FC<{ c: any; d: IndustryDeckData }> = ({ c, d }) => {
  const enter = useEnter();
  const rows = c.items.length;
  return (
    <>
      <Backdrop tone={COLOR.teal} variant={4} />
      <ChapterHead n={5} kicker={c.kicker} title="Each challenge, its answer." accent="its answer." color={COLOR.sage} />
      <div className="absolute" style={{ left: GRID.margin, top: GRID.contentY - 30, width: W }} data-testid="deck-solutions">
        <div className="space-y-3">
          {c.items.map((x: any, i: number) => (
            <MapRow
              key={x.challenge}
              delay={0.7 + i * 1.0}
              leftW={460}
              left={<T size={rows > 3 ? 21 : 23} color={COLOR.ink} lines={2} style={{ fontWeight: 700 }}>{x.challenge}</T>}
              right={
                <div>
                  <T size={rows > 3 ? 17 : 21} color={COLOR.ink} style={{ fontWeight: 500 }}>{x.how || x.offer}</T>
                  <div style={{ marginTop: 6, fontFamily: FONT.mono, fontSize: 13, lineHeight: 1.4, color: COLOR.sage, letterSpacing: '0.03em' }}>
                    {[...(x.services || []), ...(x.areas || [])].join('  ·  ')}
                  </div>
                </div>
              }
            />
          ))}
        </div>
      </div>
      {(c.site_solutions || []).length > 0 && rows <= 3 && (
        <motion.div {...enter(0.7 + rows * 1.0)} className="absolute flex items-center gap-2 whitespace-nowrap overflow-hidden" style={{ left: GRID.margin, top: 836, width: W }}>
          <Kicker style={{ marginRight: 10 }}>NEBULA solution areas · {d.industry.name}</Kicker>
          {c.site_solutions.map((s: any) => <Chip key={s.title} color={COLOR.blush}>{s.title}</Chip>)}
        </motion.div>
      )}
    </>
  );
};

const Visualization: React.FC<{ c: any }> = ({ c }) => {
  const enter = useEnter();
  return (
    <>
      <Backdrop tone={COLOR.plum} variant={5} />
      <ChapterHead n={6} kicker={c.kicker} title={c.title} color={COLOR.blush} size={titleSize(c.title, 60)} width={1640} />
      <div className="absolute flex items-start" style={{ left: GRID.margin, top: GRID.contentY - 40, width: W, gap: 36 }} data-testid="deck-before-after">
        <div style={{ width: 720 }}>
          <Kicker color={COLOR.problem}>Today</Kicker>
          <div style={{ marginTop: 18 }}><Steps items={c.before} color={COLOR.problem} delay={0.6} muted /></div>
        </div>
        <div style={{ paddingTop: 110 }}><Arrow w={90} delay={0.6 + c.before.length * 0.4} color={COLOR.sage} /></div>
        <div style={{ width: 720 }}>
          <Kicker color={COLOR.sage}>With ECI</Kicker>
          <div style={{ marginTop: 18 }}><Steps items={c.after} color={COLOR.sage} delay={1.4 + c.before.length * 0.4} /></div>
        </div>
      </div>
      <motion.div {...enter(1.6 + (c.before.length + c.after.length) * 0.4)} className="absolute grid" style={{ left: GRID.margin, top: 735, width: W, gridTemplateColumns: '1fr 1fr', gap: 40 }}>
        <div>
          <Kicker>Connects to</Kicker>
          <div className="flex flex-wrap gap-2" style={{ marginTop: 10 }}>{(c.integrations || []).map((a: string) => <Chip key={a}>{a}</Chip>)}</div>
        </div>
        <div>
          <Kicker>People stay in charge</Kicker>
          <T size={19} lines={2} style={{ marginTop: 10 }}>{(c.approvals || []).join(' · ')}</T>
        </div>
      </motion.div>
    </>
  );
};

const Impact: React.FC<{ c: any }> = ({ c }) => {
  const enter = useEnter();
  const cols = '1fr 1fr 1.15fr';
  return (
    <>
      <Backdrop tone={COLOR.rust} variant={6} />
      <ChapterHead n={7} kicker={c.kicker} title="What could change." accent="change." color={COLOR.neutral} />
      <div className="absolute" style={{ left: GRID.margin, top: GRID.contentY - 40, width: W }} data-testid="deck-impact">
        <div className="grid" style={{ gridTemplateColumns: `340px ${cols}`, gap: 24, paddingBottom: 12, borderBottom: `1px solid ${COLOR.line}` }}>
          <Kicker>Challenge</Kicker>
          <Kicker color={COLOR.problem}>Today</Kicker>
          <Kicker color={COLOR.problem}>What it costs</Kicker>
          <Kicker color={COLOR.sage}>Potential with NEBULA</Kicker>
        </div>
        {c.items.map((x: any, i: number) => (
          <div key={x.challenge} className="grid items-start" style={{ gridTemplateColumns: `340px ${cols}`, gap: 24, padding: c.items.length > 3 ? '12px 0' : '18px 0', borderBottom: `1px solid ${COLOR.line}` }}>
            <motion.div {...enter(0.6 + i * 0.8, 0)}><T size={21} color={COLOR.ink} lines={3} style={{ fontWeight: 700 }}>{x.challenge}</T></motion.div>
            <motion.div {...enter(0.8 + i * 0.8, 0)}><T size={c.items.length > 3 ? 17 : 19} lines={3}>{x.today}</T></motion.div>
            <motion.div {...enter(1.0 + i * 0.8, 0)}><T size={c.items.length > 3 ? 17 : 19} lines={3}>{x.cost}</T></motion.div>
            <motion.div {...enter(1.3 + i * 0.8, 0)} className="rounded-xl" style={{ padding: '8px 14px', background: `${COLOR.sage}12`, border: `1px solid ${COLOR.sage}44` }}>
              <T size={c.items.length > 3 ? 17 : 19} color={COLOR.ink} lines={3}>{x.potential}</T>
            </motion.div>
          </div>
        ))}
      </div>
      <div className="absolute" style={{ left: GRID.margin, top: 842 }}><Note delay={0.8 + c.items.length * 0.8}>{c.note}</Note></div>
    </>
  );
};

const Closing: React.FC<{ c: any; onBack: () => void }> = ({ c, onBack }) => {
  const enter = useEnter();
  return (
    <>
      <Backdrop tone={COLOR.rust} variant={7} />
      <ChapterHead n={8} kicker={c.kicker} title={c.title + '.'} accent="start." color={COLOR.blush} size={titleSize(c.title, TYPE.title)} />
      <div className="absolute" style={{ left: GRID.margin, top: GRID.contentY - 40, width: W }}>
        {c.summary && <motion.div {...enter(0.6)}><T size={TYPE.small + 3} lines={3} style={{ maxWidth: 1500 }}>{c.summary}</T></motion.div>}
        <div className="grid" style={{ marginTop: 30, gridTemplateColumns: '1.3fr 1fr 1fr 1fr', gap: 22 }}>
          <Card delay={1.2} accent={COLOR.blush} pad={26} style={{ background: `${COLOR.rust}1c` }}>
            <Kicker color={COLOR.blush}>First step</Kicker>
            <T size={26} color={COLOR.ink} style={{ fontWeight: 700, marginTop: 8 }}>{c.first_step.name}</T>
            <T size={18} lines={4} style={{ marginTop: 8 }}>{c.first_step.offer}</T>
          </Card>
          {c.capabilities.map((x: any, i: number) => (
            <Card key={x.name} delay={1.7 + i * 0.3} pad={26}>
              <Kicker>Then</Kicker>
              <T size={22} color={COLOR.ink} lines={2} style={{ fontWeight: 700, marginTop: 8 }}>{x.name}</T>
              <T size={17} color={COLOR.dim} lines={4} style={{ marginTop: 8 }}>{x.offer}</T>
            </Card>
          ))}
        </div>
      </div>
      <motion.div {...enter(2.8)} className="absolute flex items-center gap-4" style={{ left: GRID.margin, top: 790 }}>
        <button onClick={onBack} className="inline-flex items-center gap-3 rounded-2xl font-semibold cursor-pointer" style={{ padding: '14px 26px', fontSize: 21, background: COLOR.rust, color: '#fff' }} data-testid="deck-other-industries">
          <ArrowLeft className="w-5 h-5" /> Explore another industry
        </button>
      </motion.div>
    </>
  );
};

/* ------------------------------------------------------------------ the deck */

export function industryChapters(d: IndustryDeckData, onBack: () => void): DeckChapter[] {
  const by = (id: string) => d.chapters.find((c) => c.id === id);
  const mk = (id: string, minMs: number, render: (c: any) => React.ReactNode): DeckChapter | null => {
    const c = by(id);
    return c ? { id, label: c.label, narration: c.narration || '', minMs, render: () => render(c) } : null;
  };
  return [
    mk('intro', 10000, (c) => <Intro c={c} d={d} />),
    mk('operations', 11000, (c) => <Operations c={c} />),
    mk('challenges', 13000, (c) => <Challenges c={c} />),
    mk('opportunities', 13000, (c) => <Opportunities c={c} />),
    mk('solutions', 14000, (c) => <Solutions c={c} d={d} />),
    mk('visualization', 14000, (c) => <Visualization c={c} />),
    mk('impact', 13000, (c) => <Impact c={c} />),
    mk('closing', 10000, (c) => <Closing c={c} onBack={onBack} />),
  ].filter(Boolean) as DeckChapter[];
}

export const IndustryDeck: React.FC<{ sectorId: string; subsector?: string | null; company?: string; onBack: () => void; onHome: () => void }> = ({
  sectorId,
  subsector,
  company,
  onBack,
  onHome,
}) => {
  const [data, setData] = useState<IndustryDeckData | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let on = true;
    setData(null);
    visitorApi
      .getIndustryPresentation(sectorId, subsector || undefined, company || undefined)
      .then((d) => on && setData(d))
      .catch(() => on && setError('This presentation could not be loaded.'));
    return () => {
      on = false;
    };
  }, [sectorId, subsector, company]);
  if (!data)
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4" style={{ background: COLOR.bg, color: COLOR.dim }}>
        {error ? <p>{error}</p> : <Loader2 className="w-7 h-7 animate-spin" />}
        <button onClick={onBack} className="underline text-sm cursor-pointer">All industries</button>
      </div>
    );
  const labels = ['Explore industries', data.subsector?.name || data.sector.name];
  return <DeckPlayer key={`${sectorId}/${subsector || ''}/${company || ''}`} chapters={industryChapters(data, onBack)} labels={labels} onHome={onHome} testid="industry" />;
};
