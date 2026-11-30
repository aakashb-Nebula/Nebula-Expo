import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Pause, Play, Home, ArrowRight } from 'lucide-react';
import { voiceService } from '../../services/voiceService';
import { globalAudioManager } from '../../services/globalAudioManager';
import { NEBULA, PHASES, TRANSFORMATION_INTRO } from '../../content/nebulaContent';
import { KineticTitle, ChapterRail, Lockup, CaptionBar, CINE } from '../cinema-ui/CineKit';

interface AboutNebulaScreenProps {
  onHome: () => void;
  onDiscoverEci: () => void;
  onExploreOrganisation: () => void;
}

type Chapter = { id: string; label: string; narration: string; minMs: number; render: (active: boolean) => React.ReactNode };

const ease = [0.2, 0.8, 0.2, 1] as const;

const KenBurns: React.FC<{ src: string; dim?: number }> = ({ src, dim = 0.55 }) => (
  <motion.div className="absolute inset-0 overflow-hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.4 }}>
    <motion.img
      src={src}
      alt=""
      className="absolute inset-0 w-full h-full object-cover"
      initial={{ scale: 1.08, x: '-1.5%' }}
      animate={{ scale: 1.18, x: '1.5%' }}
      transition={{ duration: 16, ease: 'linear' }}
    />
    <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, rgba(13,11,10,${dim}) 0%, rgba(13,11,10,${dim + 0.2}) 60%, #0e0b0d 100%)` }} />
  </motion.div>
);

const Eyebrow: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = '#c7a699' }) => (
  <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }} className="text-xs sm:text-sm tracking-[0.36em] uppercase" style={{ color, fontFamily: CINE.mono }}>
    {children}
  </motion.p>
);

const CHAPTERS: Chapter[] = [
  {
    id: 'identity',
    label: 'Nebula KnowLab',
    minMs: 4000,
    narration: 'Welcome to Nebula KnowLab!',
    render: () => (
      <div className="flex flex-col items-center justify-center h-full">
        <motion.div
          initial={{ opacity: 0, scale: 0.85, filter: 'blur(14px)' }}
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          transition={{ duration: 1.8, ease }}
          className="rounded-[28px] bg-white px-10 py-6 shadow-[0_30px_120px_-20px_rgba(90,149,162,0.6)]"
        >
          <img src="/nebula-logo.png" alt="Nebula KnowLab" className="h-20 sm:h-28 w-auto" />
        </motion.div>
      </div>
    ),
  },
  {
    id: 'promise',
    label: 'Who we are',
    minMs: 6000,
    narration: `${NEBULA.hero} ${NEBULA.heroSub}`,
    render: () => (
      <>
        <KenBurns src="/nebula/cstf.webp" dim={0.5} />
        <div className="relative h-full flex flex-col justify-end pb-44 px-6 sm:px-16 max-w-5xl">
          <Eyebrow>Who we are</Eyebrow>
          <KineticTitle delay={0.3} stagger={0.09} className="mt-4 text-4xl sm:text-7xl" parts={[{ text: 'From AI curiosity to' }, { text: 'real capability.', accent: true }]} />
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2, duration: 1 }} className="mt-6 text-lg sm:text-2xl text-nebula-warmgrey max-w-3xl">
            {NEBULA.heroSub}
          </motion.p>
        </div>
      </>
    ),
  },
  {
    id: 'about',
    label: 'How we work',
    minMs: 9000,
    narration: `${NEBULA.aboutTitle} ${NEBULA.about} ${NEBULA.aboutAdoption}`,
    render: () => (
      <>
        <KenBurns src="/nebula/kawasaki.webp" dim={0.62} />
        <div className="relative h-full flex flex-col justify-center px-6 sm:px-16 max-w-5xl">
          <Eyebrow color="#c7a699">How we work</Eyebrow>
          <KineticTitle delay={0.2} className="mt-4 text-3xl sm:text-6xl" parts={[{ text: 'Technology, engineered for' }, { text: 'adoption.', accent: true }]} />
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1, duration: 1 }} className="mt-6 text-lg sm:text-2xl text-nebula-warmgrey leading-relaxed max-w-4xl">
            {NEBULA.about}
          </motion.p>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 5.5, duration: 1 }} className="mt-5 text-lg sm:text-2xl text-[#bdd1cf] leading-relaxed max-w-4xl">
            {NEBULA.aboutAdoption}
          </motion.p>
        </div>
      </>
    ),
  },
  {
    id: 'tracks',
    label: 'Two tracks',
    minMs: 9000,
    narration:
      'Two tracks. Upskill, for individuals: learn, apply, transform, with capability proved by work that ships. And Enterprise Transformation, for organisations: software built around your business, not your business bent around software.',
    render: () => (
      <div className="h-full flex flex-col justify-center px-6 sm:px-16">
        <Eyebrow>Two tracks</Eyebrow>
        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          {NEBULA.tracks.map((t, i) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 + i * 3.2, duration: 0.9, ease }}
              className="rounded-[28px] border border-white/10 bg-white/[0.03] p-7 sm:p-9"
            >
              <p className="text-xs tracking-[0.35em] uppercase" style={{ color: i ? '#a63826' : '#335a64' }}>
                For {t.audience}
              </p>
              <h3 className="mt-2 text-3xl sm:text-4xl font-semibold text-white">{t.title}</h3>
              <p className="mt-3 text-lg text-nebula-warmgrey">{t.tagline}</p>
              <ul className="mt-5 space-y-2">
                {t.points.map((p) => (
                  <li key={p} className="flex items-center gap-3 text-base sm:text-lg text-nebula-warmgrey">
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: i ? '#a63826' : '#335a64' }} />
                    {p}
                  </li>
                ))}
              </ul>
              <p className="mt-5 pt-4 border-t border-white/10 text-base text-[#bdd1cf]">→ {t.outcome}</p>
            </motion.div>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: 'delivery',
    label: 'How we deliver',
    minMs: 11000,
    narration:
      'How we enable you, in four steps built to last. Discover, together. Lay the foundation. Build, two ways: on our base platform, or we train your team to build it themselves. Then own it, and grow it.',
    render: () => (
      <div className="h-full flex flex-col justify-center px-6 sm:px-16">
        <Eyebrow>How we enable you</Eyebrow>
        <KineticTitle className="mt-3 text-3xl sm:text-6xl" parts={[{ text: 'Four steps,' }, { text: 'built to last.', accent: true }]} />
        <div className="mt-10 grid gap-5 md:grid-cols-4">
          {NEBULA.delivery.map((d, i) => (
            <motion.div key={d.title} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1 + i * 1.6, duration: 0.8, ease }} className="rounded-[22px] border border-white/10 bg-white/[0.03] p-6">
              <div className="text-xs tracking-[0.3em] uppercase text-nebula-blush" style={{ fontFamily: CINE.mono }}>{i + 1} of 4</div>
              <div className="mt-2 text-xl sm:text-2xl font-semibold text-white">{d.title}</div>
              <p className="mt-2 text-base text-nebula-warmgrey leading-relaxed">{d.text}</p>
            </motion.div>
          ))}
        </div>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 8, duration: 1 }} className="mt-8 flex flex-wrap items-center gap-2 text-sm text-nebula-coolgrey">
          <span className="uppercase tracking-[0.3em] text-xs mr-2" style={{ fontFamily: CINE.mono }}>How literacy becomes numbers</span>
          {NEBULA.roiMethod.steps.map((x, i) => (
            <span key={x} className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full border border-white/10 text-nebula-warmgrey">{x}</span>
              {i < NEBULA.roiMethod.steps.length - 1 && <span className="text-nebula-blush">→</span>}
            </span>
          ))}
        </motion.div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 9, duration: 1 }} className="mt-3 text-sm text-nebula-coolgrey">
          {NEBULA.roiMethod.note}
        </motion.p>
      </div>
    ),
  },
  {
    id: 'phases',
    label: 'Phase 0 to 6',
    minMs: 14500,
    narration: `${TRANSFORMATION_INTRO} ${PHASES.map((p) => `Phase ${p.n}, ${p.title}.`).join(' ')}`,
    render: () => <PhaseTimeline />,
  },
  {
    id: 'domains',
    label: 'What we teach',
    minMs: 7000,
    narration:
      'Five domains: artificial intelligence, robotics, physical AI, digital twin and automation. Seven categories, twenty-three courses, one hundred and forty-nine modules.',
    render: () => (
      <div className="h-full flex flex-col justify-center px-6 sm:px-16">
        <Eyebrow>What we teach and build</Eyebrow>
        <div className="mt-6 flex flex-wrap gap-x-8 gap-y-2">
          {NEBULA.domains.map((d, i) => (
            <motion.span key={d} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.45, duration: 0.8, ease }} className="text-3xl sm:text-6xl font-semibold text-white">
              {d}
              {i < NEBULA.domains.length - 1 && <span className="text-[#335a64]">.</span>}
            </motion.span>
          ))}
        </div>
        <div className="mt-12 flex flex-wrap gap-12">
          {NEBULA.catalogue.map((c, i) => (
            <motion.div key={c.label} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3.2 + i * 0.4, duration: 0.8 }}>
              <div className="text-5xl sm:text-7xl font-light text-[#bdd1cf] tabular-nums">{c.value}</div>
              <div className="text-sm uppercase tracking-[0.3em] text-nebula-coolgrey mt-1">{c.label}</div>
            </motion.div>
          ))}
        </div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 4.6, duration: 1 }} className="mt-8 text-base sm:text-lg text-nebula-coolgrey max-w-5xl">
          {NEBULA.courseCategories.join('  ·  ')}
        </motion.p>
      </div>
    ),
  },
  {
    id: 'inspiration',
    label: 'Inspiration',
    minMs: 8000,
    narration: `Our inspiration: ${NEBULA.inspiration.name}. ${NEBULA.inspiration.quote} ${NEBULA.inspiration.carry}`,
    render: () => (
      <div className="h-full grid lg:grid-cols-[0.8fr_1.2fr] items-center gap-10 px-6 sm:px-16">
        <motion.figure initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.6, ease }} className="justify-self-center">
          <img src={NEBULA.inspiration.image} alt={NEBULA.inspiration.name} className="w-64 sm:w-96 rounded-[28px] grayscale-[35%]" />
          <figcaption className="mt-4 text-center">
            <div className="text-lg text-white font-semibold">{NEBULA.inspiration.name}</div>
            <div className="text-sm text-nebula-coolgrey">{NEBULA.inspiration.role}</div>
          </figcaption>
        </motion.figure>
        <div>
          <Eyebrow color="#c7a699">Inspiration</Eyebrow>
          <motion.blockquote initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8, duration: 1 }} className="mt-4 text-4xl sm:text-6xl font-semibold text-white leading-tight">
            “{NEBULA.inspiration.quote}”
          </motion.blockquote>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3, duration: 1 }} className="mt-6 text-lg sm:text-2xl text-nebula-warmgrey leading-relaxed">
            {NEBULA.inspiration.carry}
          </motion.p>
        </div>
      </div>
    ),
  },
  {
    id: 'field',
    label: 'In the field',
    minMs: 11000,
    narration:
      'In the field: workshops, industry visits, competitions and exhibitions, from our soft launch in Coimbatore to Nebula Talks and the Kawasaki team visit.',
    render: () => <EventReel />,
  },
  {
    id: 'closing',
    label: 'Start here',
    minMs: 9000,
    narration: `${NEBULA.closing} Learn. Apply. Transform.`,
    render: () => null, // rendered by the screen so it can use the navigation callbacks
  },
];

const PhaseTimeline: React.FC = () => {
  const [lit, setLit] = useState(-1);
  useEffect(() => {
    const id = window.setInterval(() => setLit((l) => (l < PHASES.length - 1 ? l + 1 : l)), 1900);
    return () => window.clearInterval(id);
  }, []);
  const cur = PHASES[Math.max(0, lit)];
  return (
    <div className="h-full flex flex-col justify-center px-6 sm:px-16">
      <Eyebrow>Enterprise transformation · Phase 0 to 6</Eyebrow>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="mt-4 text-xl sm:text-3xl text-white max-w-5xl leading-snug">
        {TRANSFORMATION_INTRO}
      </motion.p>
      <div className="mt-12 relative">
        <div className="absolute left-0 right-0 top-6 h-px bg-white/15" />
        <motion.div className="absolute left-0 top-6 h-px bg-gradient-to-r from-[#335a64] via-[#592d58] to-[#c7a699]" animate={{ width: `${((lit + 1) / PHASES.length) * 100}%` }} transition={{ duration: 1.2 }} />
        <div className="grid grid-cols-7 gap-2">
          {PHASES.map((p, i) => (
            <div key={p.n} className="flex flex-col items-center text-center">
              <div className={`relative z-10 w-12 h-12 rounded-full border flex items-center justify-center text-lg font-semibold transition-all duration-700 ${i <= lit ? 'bg-[#335a64] border-[#335a64] text-[#0e0b0d] scale-110' : 'bg-[#0e0b0d] border-white/20 text-nebula-slate'}`}>
                {p.n}
              </div>
              <div className={`mt-3 text-sm sm:text-base font-medium transition-colors duration-700 ${i <= lit ? 'text-white' : 'text-nebula-slate'}`}>{p.label}</div>
            </div>
          ))}
        </div>
      </div>
      <AnimatePresence mode="wait">
        {lit >= 0 && (
          <motion.div key={cur.n} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.5 }} className="mt-12 max-w-4xl">
            <div className="text-sm tracking-[0.3em] uppercase text-[#c7a699]" style={{ fontFamily: CINE.mono }}>Phase {cur.n}</div>
            <div className="mt-1 text-3xl sm:text-4xl font-semibold text-white">{cur.title}</div>
            <p className="mt-3 text-lg sm:text-xl text-nebula-warmgrey">{cur.text}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const EventReel: React.FC = () => {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setI((v) => (v + 1) % NEBULA.events.length), 2600);
    return () => window.clearInterval(id);
  }, []);
  const ev = NEBULA.events[i];
  return (
    <>
      <AnimatePresence>
        <motion.div key={ev.image} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1 }}>
          <motion.img src={ev.image} alt="" className="absolute inset-0 w-full h-full object-cover" initial={{ scale: 1.05 }} animate={{ scale: 1.14 }} transition={{ duration: 4, ease: 'linear' }} />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0e0b0d] via-[#0e0b0d]/40 to-[#0e0b0d]/30" />
        </motion.div>
      </AnimatePresence>
      <div className="relative h-full flex flex-col justify-end pb-44 px-6 sm:px-16">
        <Eyebrow>In the field</Eyebrow>
        <AnimatePresence mode="wait">
          <motion.div key={ev.title} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }} className="mt-3">
            <div className="text-sm sm:text-base text-[#bdd1cf] tracking-wide">
              {ev.date} · {ev.kind}
            </div>
            <div className="mt-1 text-3xl sm:text-5xl font-semibold text-white">{ev.title}</div>
          </motion.div>
        </AnimatePresence>
        <div className="mt-6 flex gap-2">
          {NEBULA.events.map((e, k) => (
            <span key={e.title} className={`h-1 rounded-full transition-all duration-500 ${k === i ? 'w-10 bg-white' : 'w-4 bg-white/25'}`} />
          ))}
        </div>
      </div>
    </>
  );
};

/** Cinematic, narrated introduction to Nebula KnowLab built only from the official site content. */
export const AboutNebulaScreen: React.FC<AboutNebulaScreenProps> = ({ onHome, onDiscoverEci, onExploreOrganisation }) => {
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const gate = useRef({ narrationDone: false, minDone: false, token: 0 });

  const next = useCallback(() => setIdx((i) => Math.min(CHAPTERS.length - 1, i + 1)), []);

  useEffect(() => {
    if (paused) return;
    const token = ++gate.current.token;
    gate.current.narrationDone = false;
    gate.current.minDone = false;
    const ch = CHAPTERS[idx];
    const tryAdvance = () => {
      if (gate.current.token !== token) return;
      if (gate.current.narrationDone && gate.current.minDone && idx < CHAPTERS.length - 1) next();
    };
    voiceService.stop();
    voiceService.speak(ch.narration, {
      // only this slide's voice may end this slide (a late callback from the previous slide must not end the next one)
      onComplete: () => {
        window.setTimeout(() => {
          if (gate.current.token !== token) return;
          gate.current.narrationDone = true;
          tryAdvance();
        }, 450); // a short breath after the voice, then the next slide
      },
      onError: () => {
        if (gate.current.token !== token) return;
        gate.current.narrationDone = true;
        tryAdvance();
      },
    });
    // Safety net when audio is muted, blocked or unavailable. It never ends a slide while its narration is still being
    // prepared or spoken (the estimate is often shorter than the real voice); a hard limit keeps a stuck player from
    // holding the slide for ever.
    const words = ch.narration.split(/\s+/).length;
    const estimate = Math.max(ch.minMs, words * 430 + 2500);
    const started = performance.now();
    let maxT = 0;
    const safety = () => {
      if (gate.current.token !== token) return;
      const voice = globalAudioManager.getState();
      if ((voice === 'PLAYING' || voice === 'PREPARING' || voice === 'READY') && performance.now() - started < estimate * 2.5) {
        maxT = window.setTimeout(safety, 400);
        return;
      }
      gate.current.narrationDone = true;
      tryAdvance();
    };
    maxT = window.setTimeout(safety, estimate);
    const minT = window.setTimeout(() => {
      gate.current.minDone = true;
      tryAdvance();
    }, ch.minMs);
    return () => {
      window.clearTimeout(maxT);
      window.clearTimeout(minT);
    };
  }, [idx, paused, next]);

  useEffect(() => () => voiceService.stop(), []);

  const ch = CHAPTERS[idx];
  return (
    <div className="relative h-[calc(100vh-65px)] min-h-[560px] overflow-hidden bg-[#0e0b0d] text-white">
      <AnimatePresence mode="wait">
        <motion.div key={ch.id} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
          {ch.id === 'closing' ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6">
              <img src="/nebula/winter-camp.webp" alt="" className="absolute inset-0 w-full h-full object-cover opacity-20" />
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(13,11,10,0.5),#0e0b0d_80%)]" />
              <div className="relative">
                <KineticTitle className="text-3xl sm:text-5xl max-w-4xl mx-auto" stagger={0.06} parts={[{ text: 'Start with eight hours. Phase Zero, the immersion.' }, { text: 'A capability that compounds from there.', accent: true }]} />
                <p className="mt-5 text-base sm:text-lg text-[#bdd1cf] tracking-widest">{NEBULA.closingTags.join(' · ')}</p>
                <p className="mt-8 text-sm tracking-[0.55em] text-nebula-coolgrey">{NEBULA.motto}</p>
                <div className="mt-10 flex flex-wrap justify-center gap-3">
                  <button onClick={onExploreOrganisation} className="inline-flex items-center gap-2 rounded-2xl bg-[#a63826] text-white font-semibold px-6 py-4">
                    Explore your organisation <ArrowRight className="w-4 h-4" />
                  </button>
                  <button onClick={onDiscoverEci} className="rounded-2xl border border-white/20 px-6 py-4 hover:bg-white/5">
                    Discover ECI
                  </button>
                </div>
              </div>
            </div>
          ) : (
            ch.render(true)
          )}
        </motion.div>
      </AnimatePresence>

      {/* Lockup, chapter rail and live captions (reference-film chrome) */}
      <Lockup labels={['Nebula KnowLab', 'About']} className="absolute top-4 left-4 sm:left-10 z-20" />
      <ChapterRail index={idx + 1} label={ch.label} />
      <CaptionBar className="absolute left-0 right-0 bottom-20 z-20 px-4" />

      {/* Chapter rail and controls */}
      <div className="absolute left-0 right-0 bottom-0 z-20 px-4 sm:px-10 pb-5">
        <div className="flex items-center gap-3">
          <button onClick={onHome} className="p-2.5 rounded-full bg-white/5 hover:bg-white/10" title="Home">
            <Home className="w-4 h-4" />
          </button>
          <button onClick={() => setIdx((i) => Math.max(0, i - 1))} className="p-2.5 rounded-full bg-white/5 hover:bg-white/10" title="Previous">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              setPaused((p) => {
                if (!p) voiceService.stop();
                return !p;
              });
            }}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/15"
            title={paused ? 'Play' : 'Pause'}
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button onClick={next} className="p-2.5 rounded-full bg-white/5 hover:bg-white/10" title="Next">
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="flex-1 flex gap-1.5 ml-2">
            {CHAPTERS.map((c, k) => (
              <button key={c.id} onClick={() => setIdx(k)} className="flex-1 h-1.5 rounded-full overflow-hidden bg-white/15" title={c.label}>
                <span className={`block h-full transition-all duration-700 ${k <= idx ? 'bg-[#c7a699] w-full' : 'w-0'}`} />
              </button>
            ))}
          </div>
          <span className="hidden sm:block text-xs text-nebula-coolgrey tabular-nums w-12 text-right">
            {idx + 1}/{CHAPTERS.length}
          </span>
        </div>
      </div>
    </div>
  );
};
