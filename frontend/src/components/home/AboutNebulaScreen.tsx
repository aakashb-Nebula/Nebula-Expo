import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { visitorApi } from '../../services/api';
import type { DomainChoice } from '../../types/visitor';
import { NEBULA, PHASES, ECI } from '../../content/nebulaContent';
import { DeckPlayer, DeckChapter } from '../presentation/DeckPlayer';
import { Arrow, Backdrop, Card, ChapterHead, Chip, Flow, Kicker, useCalm, useEnter } from '../presentation/primitives';
import { COLOR, FONT, GRID, TYPE, tx } from '../presentation/system';
import { useSectorDecks } from '../../services/showMode';

/**
 * ABOUT NEBULA: a narrated, eight-chapter motion-design presentation (no photographs, no imagery).
 *
 *   1 Who NEBULA is · 2 What NEBULA does · 3 The problems it addresses · 4 Services and capabilities ·
 *   5 How the services address the problems (problem -> analysis -> capability -> implementation -> outcome) ·
 *   6 What NEBULA builds (the phase-by-phase architecture) · 7 Use cases by sector · 8 How NEBULA can help you
 *
 * Every statement is taken from NEBULA's own published content: `content/nebulaContent.ts` (quoted from the official
 * site export) and the site's sector solution areas (GET /visitor/domains). The problems are the site's own words for
 * what each phase fixes; nothing here is a claim about the visitor's company. Built on the shared presentation design
 * system (components/presentation), the same one Explore Industries uses.
 */

interface AboutNebulaScreenProps {
  onHome: () => void;
  onDiscoverEci: () => void;
  onExploreOrganisation: () => void;
  /** the identified visitor company, when there is one (only used to address it) */
  companyName?: string;
  /** its sector (the site's sector id), to show that sector's solution areas in the last chapter */
  sectorId?: string;
}

const W = 1920 - 2 * GRID.margin; // content width on the stage
const LILAC = '#b59ad6';

/** The problems, in the site's own words, each answered by a named part of NEBULA's offer. */
const PROBLEMS = [
  { title: 'Curiosity is not capability', text: 'Teams try AI, but it does not become everyday capability.', answer: 'Phase 0 · the immersion', answerText: PHASES[0].text },
  { title: 'Data in separate systems', text: PHASES[1].text, answer: 'Phase 1 · digital foundation', answerText: 'Unify the data and standardise the work.' },
  { title: 'Knowledge trapped', text: "What matters is locked in documents, emails and people's heads.", answer: 'Phase 2 · knowledge layer', answerText: 'It becomes the searchable memory that assistants and agents draw on.' },
  { title: 'Tools nobody adopts', text: NEBULA.tracks[1].tagline, answer: 'Role-based enablement', answerText: NEBULA.aboutAdoption },
] as const;

const P: React.FC<{ children: React.ReactNode; size?: number; color?: string; style?: Record<string, any> }> = (props) => (
  <p style={{ fontSize: props.size ?? TYPE.body, lineHeight: 1.4, color: props.color ?? COLOR.body, ...props.style }}>{props.children}</p>
);

/* ------------------------------------------------------------------ 1 who */

const Who: React.FC = () => {
  const enter = useEnter();
  const calm = useCalm();
  return (
    <>
      <Backdrop tone={COLOR.teal} variant={0} />
      {/* the emblem as geometry: three rings drawn in turn */}
      <svg className="absolute" style={{ left: 1290, top: 170 }} width="520" height="520" viewBox="0 0 520 520" aria-hidden>
        {[230, 150, 70].map((r, i) => (
          <motion.circle key={r} cx="260" cy="260" r={r} fill="none" stroke={[COLOR.blush, COLOR.sage, LILAC][i]} strokeWidth={i === 2 ? 3 : 1.5}
            initial={calm ? { opacity: 0 } : ({ pathLength: 0 } as any)} animate={({ pathLength: 1, opacity: 1 } as any)} transition={tx(0.3 + i * 0.35, 1.6)} />
        ))}
      </svg>
      <div className="absolute" style={{ left: GRID.margin, top: 160, width: 1120 }}>
        <motion.div {...enter(0, 8)}><Kicker color={COLOR.blush}>01 · Who we are · {NEBULA.name}</Kicker></motion.div>
        <h1 className="mt-5 font-bold" style={{ fontSize: 104, lineHeight: 1.0, letterSpacing: '-0.025em' }}>
          {['From', 'AI', 'curiosity', 'to', 'real', 'capability.'].map((w, i) => (
            <motion.span key={i} className="inline-block mr-[0.24em]" style={{ color: i >= 4 ? COLOR.blush : COLOR.ink }} {...enter(0.3 + i * 0.08, 24)}>{w}</motion.span>
          ))}
        </h1>
        <motion.div {...enter(1.2)} className="mt-7"><P size={29}>{NEBULA.enterpriseIntro}</P></motion.div>
        <motion.div {...enter(1.8)} className="mt-6 flex items-center gap-10" style={{ fontSize: TYPE.small, color: COLOR.dim }}>
          <span style={{ fontFamily: FONT.mono, letterSpacing: '0.4em', color: COLOR.ink }}>{NEBULA.motto}</span>
          <span>{NEBULA.location}</span>
        </motion.div>
      </div>
      {/* recent work: a typographic timeline (dates and titles from the site) */}
      <div className="absolute" style={{ left: GRID.margin, right: GRID.margin, top: 712 }}>
        <motion.div {...enter(2.2, 0)}><Kicker>In the field</Kicker></motion.div>
        <div className="mt-4 grid" style={{ gridTemplateColumns: `repeat(${NEBULA.events.length}, 1fr)`, gap: 18 }}>
          {NEBULA.events.map((e, i) => (
            <motion.div key={e.title} {...enter(2.4 + i * 0.12, 10)} style={{ borderTop: `2px solid ${i === 0 ? COLOR.blush : COLOR.line}`, paddingTop: 12 }}>
              <div style={{ fontFamily: FONT.mono, fontSize: 15, color: COLOR.dim }}>{e.date} · {e.kind}</div>
              <div style={{ fontSize: 19, lineHeight: 1.25, color: COLOR.ink, marginTop: 4 }}>{e.title}</div>
            </motion.div>
          ))}
        </div>
      </div>
    </>
  );
};

/* ------------------------------------------------------------------ 2 what */

const What: React.FC = () => {
  const [up, ent] = NEBULA.tracks;
  return (
    <>
      <Backdrop tone={COLOR.plum} variant={1} />
      <ChapterHead n={2} kicker="What we do" title="Two ways in. One capability." accent="One capability." />
      <div className="absolute grid" style={{ left: GRID.margin, top: GRID.contentY, width: W, gridTemplateColumns: '1fr 1fr', gap: 40 }}>
        {[
          { t: up, col: COLOR.sage, steps: up.steps.map((s) => ({ name: s.name, detail: s.text.split(/,\s*/)[0] })), d: 0.7 }, // the first point of each step: fits the card
          { t: ent, col: COLOR.blush, steps: NEBULA.delivery.map((s) => ({ name: s.title })), d: 1.4 },
        ].map(({ t, col, steps, d }) => (
          <Card key={t.id} delay={d} accent={col} pad={40} style={{ height: 492 }}>
            <Kicker color={col}>For {t.audience.toLowerCase()}</Kicker>
            <div className="mt-3 font-bold" style={{ fontSize: TYPE.h2 }}>{t.title}</div>
            <P size={TYPE.small + 2} style={{ marginTop: 8, minHeight: 64 }}>{t.tagline}</P>
            <div style={{ marginTop: 4, fontSize: TYPE.small, color: COLOR.dim }}>
              Outcome · <span style={{ color: COLOR.ink }}>{t.outcome}</span>
            </div>
            {/* the step flow sits a little higher so its longest names (two or three lines) stay inside the card */}
            <div style={{ marginTop: 22 }}><Flow steps={steps} width={W / 2 - 100} delay={d + 0.6} color={col} /></div>
          </Card>
        ))}
      </div>
    </>
  );
};

/* ------------------------------------------------------------------ 3 problems */

const Problems: React.FC = () => {
  const enter = useEnter();
  return (
    <>
      <Backdrop tone={COLOR.wine} variant={2} />
      <ChapterHead n={3} kicker="The problems we address" title="Why AI stalls in most organisations." accent="most organisations." color={COLOR.problem} />
      <div className="absolute grid" style={{ left: GRID.margin, top: GRID.contentY + 20, width: W, gridTemplateColumns: 'repeat(4, 1fr)', gap: 32 }}>
        {PROBLEMS.map((p, i) => (
          <motion.div key={p.title} {...enter(0.9 + i * 0.6, 26)} style={{ borderTop: `3px solid ${COLOR.problem}`, paddingTop: 26, height: 400 }}>
            <div style={{ fontFamily: FONT.mono, fontSize: 20, color: COLOR.problem }}>{String(i + 1).padStart(2, '0')}</div>
            <div className="mt-4 font-bold" style={{ fontSize: TYPE.h3 + 2, lineHeight: 1.15 }}>{p.title}</div>
            <P size={TYPE.small + 2} style={{ marginTop: 16 }}>{p.text}</P>
          </motion.div>
        ))}
      </div>
    </>
  );
};

/* ------------------------------------------------------------------ 4 services */

const Counter: React.FC<{ to: number; delay?: number }> = ({ to, delay = 0 }) => {
  const calm = useCalm();
  const [v, setV] = useState(calm ? to : 0);
  useEffect(() => {
    if (calm) return;
    let raf = 0;
    const t0 = performance.now() + delay * 1000;
    const step = (t: number) => {
      const p = Math.max(0, Math.min(1, (t - t0) / 1400));
      setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, delay, calm]);
  return <>{v}</>;
};

const Services: React.FC = () => (
  <>
    <Backdrop tone={COLOR.teal} variant={3} />
    <ChapterHead n={4} kicker="Services & capabilities" title="What NEBULA brings." accent="brings." color={COLOR.sage} />
    <div className="absolute grid" style={{ left: GRID.margin, top: GRID.contentY - 30, width: W, gridTemplateColumns: '520px 1fr', gap: 36 }}>
      <Card delay={0.6} accent={COLOR.sage} pad={36} style={{ height: 480 }}>
        <Kicker color={COLOR.sage}>Upskill · learning</Kicker>
        <div className="mt-6 grid grid-cols-3 gap-4">
          {NEBULA.catalogue.map((c, i) => (
            <div key={c.label}>
              <div className="font-bold tabular-nums" style={{ fontSize: 64, lineHeight: 1 }}><Counter to={Number(c.value)} delay={0.9 + i * 0.2} /></div>
              <div style={{ fontSize: TYPE.small, color: COLOR.dim, marginTop: 6 }}>{c.label}</div>
            </div>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-2">
          {NEBULA.domains.map((d, i) => <Chip key={d} delay={1.6 + i * 0.12}>{d}</Chip>)}
        </div>
      </Card>
      <Card delay={1.0} accent={COLOR.blush} pad={36} style={{ height: 480 }}>
        <Kicker color={COLOR.blush}>Enterprise transformation · Phase 0 to 6</Kicker>
        <div className="mt-7"><Flow steps={PHASES.map((p) => ({ name: p.label }))} marks={PHASES.map((p) => p.n)} width={W - 520 - 36 - 80} delay={1.4} color={COLOR.blush} /></div>
        <div className="mt-8 grid grid-cols-4 gap-3">
          {ECI.sections.map((e, i) => (
            <motion.div key={e.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={tx(4.6 + i * 0.25)}
              className="rounded-2xl" style={{ background: COLOR.surfaceHi, border: `1px solid ${COLOR.line}`, padding: 18 }}>
              <div className="font-semibold" style={{ fontSize: 21 }}>ECI · {e.id}</div>
              <div style={{ fontSize: 17, lineHeight: 1.35, color: COLOR.dim, marginTop: 6 }}>{e.text}</div>
            </motion.div>
          ))}
        </div>
      </Card>
    </div>
  </>
);

/* ------------------------------------------------------------------ 5 how (problem -> outcome pipeline) */

const How: React.FC = () => {
  const enter = useEnter();
  const [k, setK] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setK((v) => (v + 1) % PROBLEMS.length), 3400);
    return () => window.clearInterval(id);
  }, []);
  const p = PROBLEMS[k];
  const colW = 268;
  const stage = (i: number, head: string, color: string, body: React.ReactNode) => (
    <motion.div {...enter(0.7 + i * 0.5, 16)} className="rounded-[20px] shrink-0" style={{ width: colW, height: 420, padding: 24, border: `1px solid ${color}55`, background: `${color}10` }}>
      <Kicker color={color}>{String(i + 1).padStart(2, '0')} · {head}</Kicker>
      <div className="mt-4">{body}</div>
    </motion.div>
  );
  return (
    <>
      <Backdrop tone={COLOR.teal} variant={4} />
      <ChapterHead n={5} kicker="How we solve them" title="From the problem to the outcome." accent="the outcome." color={COLOR.sage} />
      <div className="absolute flex items-center" style={{ left: GRID.margin, top: GRID.contentY, width: W, justifyContent: 'space-between' }} data-testid="about-pipeline">
        {stage(0, 'Business problem', COLOR.problem, (
          <div className="space-y-3">
            {PROBLEMS.map((x, i) => (
              <div key={x.title} style={{ fontSize: 21, lineHeight: 1.25, color: i === k ? COLOR.ink : COLOR.faint, fontWeight: i === k ? 700 : 500, transition: 'color 0.5s' }}>{x.title}</div>
            ))}
          </div>
        ))}
        <Arrow w={56} delay={1.1} />
        {stage(1, 'Analysis', COLOR.blush, (
          <>
            <P size={18} color={COLOR.dim}>Phase Zero maps the work:</P>
            <div className="mt-3 space-y-1.5">{NEBULA.roiMethod.steps.map((s) => <div key={s} style={{ fontSize: 21 }}>{s}</div>)}</div>
          </>
        ))}
        <Arrow w={56} delay={1.6} />
        {stage(2, 'NEBULA capability', COLOR.sage, (
          <AnimatePresence mode="wait">
            <motion.div key={p.answer} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={tx(0, 0.45)}>
              <div className="font-bold" style={{ fontSize: 26, lineHeight: 1.2 }}>{p.answer}</div>
              <P size={18} style={{ marginTop: 10 }}>{p.answerText}</P>
            </motion.div>
          </AnimatePresence>
        ))}
        <Arrow w={56} delay={2.1} />
        {stage(3, 'Implementation', LILAC, (
          <div className="space-y-3">{NEBULA.delivery.map((d) => <div key={d.title} style={{ fontSize: 21, lineHeight: 1.25 }}>{d.title}</div>)}</div>
        ))}
        <Arrow w={56} delay={2.6} />
        {stage(4, 'Outcome', COLOR.neutral, (
          <>
            <div className="font-bold" style={{ fontSize: 28, lineHeight: 1.2 }}>{NEBULA.tracks[1].outcome}</div>
            <div className="mt-5 space-y-2">{NEBULA.closingTags.map((t) => <div key={t} style={{ fontSize: 22, color: COLOR.sage }}>{t}</div>)}</div>
          </>
        ))}
      </div>
      <motion.div {...enter(3.2)} className="absolute" style={{ left: GRID.margin, top: 850, width: W }}>
        <P size={TYPE.small + 1} color={COLOR.dim}>Each phase pays for the next, and people stay in charge of every critical decision.</P>
      </motion.div>
    </>
  );
};

/* ------------------------------------------------------------------ 6 what NEBULA builds (architecture) */

const Builds: React.FC = () => {
  const enter = useEnter();
  const layers = PHASES.slice(1); // Phase 1 at the bottom, Phase 6 at the top
  return (
    <>
      <Backdrop tone={COLOR.plum} variant={5} />
      <ChapterHead n={6} kicker="What we build" title="One system, built layer by layer." accent="layer by layer." color={COLOR.blush} />
      <div className="absolute" style={{ left: GRID.margin, top: GRID.contentY - 40, width: 1180 }} data-testid="about-architecture">
        {[...layers].reverse().map((p, ri) => {
          const i = layers.length - 1 - ri; // build order: bottom layer first
          const inset = (layers.length - 1 - i) * 14;
          return (
            <motion.div key={p.n} {...enter(0.6 + i * 0.45, 18)} className="flex items-center rounded-2xl mb-3"
              style={{ height: 66, marginLeft: inset, marginRight: inset, border: `1px solid ${COLOR.lineHi}`, background: `linear-gradient(90deg, rgba(51,90,100,${0.18 + i * 0.09}), rgba(51,90,100,0.02))` }}>
              <span style={{ width: 120, paddingLeft: 24, fontFamily: FONT.mono, fontSize: 18, color: COLOR.blush }}>Phase {p.n}</span>
              <span className="font-semibold shrink-0" style={{ width: 380, fontSize: 25 }}>{p.title}</span>
              <span className="pr-6" style={{ fontSize: 18, color: COLOR.dim }}>{p.text.split('. ')[0].split(', in ')[0].replace(/\.$/, '')}.</span>
            </motion.div>
          );
        })}
      </div>
      <div className="absolute space-y-5" style={{ left: GRID.margin + 1220, top: GRID.contentY - 40, width: W - 1220 }}>
        <Card delay={3.4} accent={COLOR.sage} pad={26}>
          <Kicker color={COLOR.sage}>Two ways to build</Kicker>
          <P size={20} style={{ marginTop: 10 }}>{NEBULA.delivery[2].text}</P>
        </Card>
        <Card delay={3.9} accent={COLOR.blush} pad={26}>
          <Kicker color={COLOR.blush}>Under every layer</Kicker>
          <P size={20} style={{ marginTop: 10 }}>{NEBULA.delivery[1].text}</P>
        </Card>
        <Card delay={4.4} pad={26}>
          <Kicker>People in charge</Kicker>
          <P size={20} style={{ marginTop: 10 }}>{PHASES[4].text.split('. ')[1] || PHASES[4].text}</P>
        </Card>
      </div>
    </>
  );
};

/* ------------------------------------------------------------------ 7 use cases */

const UseCases: React.FC<{ domains: DomainChoice[] }> = ({ domains }) => {
  const list = domains.filter((d) => (d.solutions || []).length > 0);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!list.length) return;
    const id = window.setInterval(() => setI((v) => (v + 1) % list.length), 3400);
    return () => window.clearInterval(id);
  }, [list.length]);
  const cur = list[i];
  return (
    <>
      <Backdrop tone={COLOR.plum} variant={6} />
      <ChapterHead n={7} kicker="Use cases" title="What we build, sector by sector." accent="sector by sector." />
      {cur ? (
        <div className="absolute grid" style={{ left: GRID.margin, top: GRID.contentY - 20, width: W, gridTemplateColumns: '520px 1fr', gap: 48 }}>
          <div className="space-y-1">
            {list.map((d, k) => (
              <button key={d.id} onClick={() => setI(k)} className="block w-full text-left rounded-xl cursor-pointer"
                style={{ padding: '10px 18px', fontSize: 23, color: k === i ? COLOR.ink : COLOR.faint, fontWeight: k === i ? 700 : 500, background: k === i ? COLOR.surfaceHi : 'transparent', borderLeft: `3px solid ${k === i ? COLOR.blush : 'transparent'}`, transition: 'all 0.5s' }}>
                {d.name}
              </button>
            ))}
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={cur.id} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={tx(0, 0.55)}>
              <Kicker color={COLOR.blush}>What NEBULA builds with your team</Kicker>
              <div className="mt-6 grid grid-cols-2 gap-4">
                {(cur.solutions || []).slice(0, 6).map((s, k) => (
                  <motion.div key={s.title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={tx(0.12 + k * 0.1, 0.5)}
                    className="rounded-2xl" style={{ padding: 22, background: COLOR.surface, border: `1px solid ${COLOR.line}` }}>
                    <div className="font-semibold" style={{ fontSize: 25 }}>{s.title}</div>
                    {s.description && <div style={{ fontSize: 19, lineHeight: 1.35, color: COLOR.dim, marginTop: 6 }}>{s.description}</div>}
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      ) : (
        <div className="absolute" style={{ left: GRID.margin, top: GRID.contentY, width: W }}><P>{NEBULA.industries.join(' · ')}</P></div>
      )}
    </>
  );
};

/* ------------------------------------------------------------------ 8 help you */

const HelpYou: React.FC<{ companyName?: string; sector?: DomainChoice | null; onExploreOrganisation: () => void; onDiscoverEci: () => void }> = ({ companyName, sector, onExploreOrganisation, onDiscoverEci }) => {
  const enter = useEnter();
  const sectorDecks = useSectorDecks();
  const sols = (sector?.solutions || []).slice(0, 3);
  const steps = [
    { name: 'Measure first', detail: `${NEBULA.roiMethod.steps.join(' → ')}.` },
    { name: sector ? `Build for ${sector.name.split(',')[0]}` : 'Build, phase by phase', detail: sols.length ? sols.map((s) => s.title).join(' · ') : NEBULA.delivery.slice(1, 3).map((d) => d.title).join(' · ') },
    { name: 'Own it, grow it', detail: NEBULA.delivery[3].text },
  ];
  return (
    <>
      <Backdrop tone={COLOR.rust} variant={7} />
      <ChapterHead n={8} kicker={companyName ? `How we can help ${companyName}` : 'How we can help you'} title="Start with eight hours. Phase Zero, the immersion." accent="Phase Zero, the immersion." />
      <div className="absolute" style={{ left: GRID.margin, top: GRID.contentY + 20, width: W }}>
        <Flow steps={steps} width={W} delay={0.7} color={COLOR.blush} />
        {sector && (
          <motion.div {...enter(2.4)} style={{ marginTop: 22, fontSize: 19, color: COLOR.dim }}>
            Solution areas NEBULA lists for {sector.name}; what fits {companyName || 'your organisation'} is found together in Phase Zero.
          </motion.div>
        )}
      </div>
      <motion.div {...enter(2.8)} className="absolute flex items-center gap-5 whitespace-nowrap" style={{ left: GRID.margin, top: 720, width: W }}>
        <button onClick={onExploreOrganisation} className="inline-flex items-center gap-3 rounded-2xl font-semibold cursor-pointer" style={{ padding: '16px 28px', fontSize: 22, background: COLOR.rust, color: '#fff' }}>
          {sectorDecks ? 'Explore your industry' : 'Explore your organisation'} <ArrowRight className="w-6 h-6" />
        </button>
        <button onClick={onDiscoverEci} className="rounded-2xl cursor-pointer" style={{ padding: '16px 28px', fontSize: 22, border: `1px solid ${COLOR.lineHi}` }}>
          Discover ECI
        </button>
        <span style={{ fontSize: 24, letterSpacing: '0.12em', color: COLOR.sage, marginLeft: 24 }}>{NEBULA.closingTags.join(' · ')}</span>
      </motion.div>
      <motion.div {...enter(3.0)} className="absolute whitespace-nowrap" style={{ left: GRID.margin, top: 810, fontSize: 19, color: COLOR.dim }}>
        {NEBULA.web} · {NEBULA.email} · {NEBULA.phone}
      </motion.div>
    </>
  );
};

/* ------------------------------------------------------------------ the presentation */

export const AboutNebulaScreen: React.FC<AboutNebulaScreenProps> = ({ onHome, onDiscoverEci, onExploreOrganisation, companyName, sectorId }) => {
  const [domains, setDomains] = useState<DomainChoice[]>([]);
  useEffect(() => {
    visitorApi.getDomains().then(setDomains).catch(() => setDomains([]));
  }, []);
  const sector = sectorId ? domains.find((d) => d.id === sectorId) || null : null;
  const withSolutions = domains.filter((d) => (d.solutions || []).length);

  const chapters: DeckChapter[] = [
    { id: 'who', label: 'Who we are', minMs: 10000, narration: `${NEBULA.hero} ${NEBULA.enterpriseIntro}`, render: () => <Who /> },
    { id: 'what', label: 'What we do', minMs: 10000, narration: `Two ways in. For individuals, Upskill: learn, apply, transform. For organisations, enterprise transformation: ${NEBULA.tracks[1].tagline}`, render: () => <What /> },
    { id: 'problems', label: 'The problems', minMs: 10000, narration: `Why AI stalls. ${PROBLEMS.map((p) => `${p.title}.`).join(' ')}`, render: () => <Problems /> },
    { id: 'services', label: 'Services', minMs: 11000, narration: `What NEBULA brings. Learning across ${NEBULA.catalogue[1].value} courses in five domains. Enterprise transformation in seven phases, from AI goals to simulation. And ECI, ${ECI.tagline.toLowerCase()}`, render: () => <Services /> },
    { id: 'how', label: 'How we solve them', minMs: 14000, narration: 'From the problem to the outcome. Phase Zero analyses the work task by task; the matching capability is built; your team owns it. The result: a self-funding organisation.', render: () => <How /> },
    { id: 'builds', label: 'What we build', minMs: 11000, narration: `One system, built layer by layer: ${PHASES.slice(1).map((p) => p.title.toLowerCase()).join(', ')}.`, render: () => <Builds /> },
    {
      id: 'usecases', label: 'Use cases', minMs: 14000,
      narration: `What we build, sector by sector. ${withSolutions.slice(0, 3).map((d) => `${d.name}: ${(d.solutions || []).slice(0, 2).map((s) => s.title).join(' and ')}.`).join(' ')}`,
      render: () => <UseCases domains={domains} />,
    },
    {
      id: 'help', label: companyName ? `For ${companyName}` : 'How we help you', minMs: 11000,
      narration: `How we can help ${companyName || 'you'}. Start with eight hours: Phase Zero, the immersion. ${NEBULA.roiMethod.note} Then we build it with your team, and your team owns it.`,
      render: () => <HelpYou companyName={companyName} sector={sector} onExploreOrganisation={onExploreOrganisation} onDiscoverEci={onDiscoverEci} />,
    },
  ];
  return (
    <div className="relative h-[calc(100vh-65px)] min-h-[480px]" data-testid="about-nebula">
      <DeckPlayer chapters={chapters} labels={['Nebula KnowLab', 'About']} onHome={onHome} testid="about" />
    </div>
  );
};
