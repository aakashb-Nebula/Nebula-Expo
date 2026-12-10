import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Camera, Mic, Search, ArrowRight, Play, Factory, ScanLine, BadgeCheck, Clapperboard, Layers } from 'lucide-react';
import { HomeSearch } from './HomeSearch';
import { voiceService } from '../../services/voiceService';
import { NEBULA, ECI } from '../../content/nebulaContent';
import { warmEciFilm } from './eciFilm';
import { CineStage, KineticTitle, Kicker, CINE } from '../cinema-ui/CineKit';
import { useSectorDecks } from '../../services/showMode';

/**
 * Homepage palette (Round 14, the owner's dark maroon theme; this page only - presentation, admin, employee and display
 * screens keep theirs): near-black maroon stage #150a0e, muted wine panels #2b1219, deep burgundy primary action
 * #7c1d2e (hover #962a3d), warm ivory text #f2e8dc, dusty rose secondary text #d4b5b9 on panels and mauve #c4a4aa on
 * the page, one restrained champagne accent #d4b98c. Contrast: ivory 14-16:1, secondary 7.7-10:1, ivory on the button
 * 6.4-8.4:1 (WCAG AA/AAA).
 */
const HP = { bg: '#150a0e', panel: '#2b1219', ink: '#f2e8dc', soft: '#d4b5b9', dim: '#c4a4aa', accent: '#d4b98c', primary: '#7c1d2e' };

interface HomeScreenProps {
  onAboutNebula: () => void;
  onDiscoverEci: () => void;
  onExploreIndustries: () => void;
  onStartCamera: () => void;
  onStartVoice: () => void;
  onStartSearch: () => void;
  onQuickSelect: (companyName: string) => void;
  /** a company picked from the homepage search (goes to confirmation) */
  onCompanySelected: (c: { id: string; name: string }) => void;
  /** not listed: sector -> sub-sector -> the name as typed */
  onAddCompany: (typed: string) => void;
  /** no company name: sector -> sub-sector -> the industry-level presentation */
  onExploreByIndustry: () => void;
}

const QUICK = ['CRI Pumps', 'KaarTech', 'Thriveni', 'Aqua Group', 'Apex Coco', 'LG Electronics'];

const PATH = [
  { icon: ScanLine, label: 'Identify', note: 'badge · voice · search' },
  { icon: BadgeCheck, label: 'Confirm', note: 'you check the match' },
  { icon: Clapperboard, label: 'Your film', note: 'made for you' },
];
/** sector-deck mode: the visitor's industry, phase by phase (the same presentation for every company of the sector) */
const SECTOR_PATH = [
  { icon: ScanLine, label: 'Identify', note: 'badge · voice · search' },
  { icon: BadgeCheck, label: 'Confirm', note: 'we find your industry' },
  { icon: Clapperboard, label: 'Your industry', note: 'phase by phase' },
];

/** Exhibition home: NEBULA is the identity, ECI is the product, the visitor's organisation is the story. */
export const HomeScreen: React.FC<HomeScreenProps> = ({
  onAboutNebula,
  onDiscoverEci,
  onExploreIndustries,
  onStartCamera,
  onStartVoice,
  onStartSearch,
  onQuickSelect,
  onCompanySelected,
  onAddCompany,
  onExploreByIndustry,
}) => {
  const sector = useSectorDecks();
  const path = sector ? SECTOR_PATH : PATH;
  // The hub is reached on purpose (the exhibition opens on identification), so it stays quiet: no greeting.
  useEffect(() => () => voiceService.stop(), []);
  // warm the ECI film's opening while the visitor is on the homepage, so "Discover ECI" starts at once
  // (one shared player: Discover ECI shows this same element, so nothing is downloaded or decoded twice)
  useEffect(() => warmEciFilm(), []);

  return (
    <CineStage className="min-h-[calc(100vh-65px)]" glow="rgba(124,29,46,0.38)" at="50% 18%" bg={HP.bg}>
      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-8 pt-9 pb-14 flex flex-col items-center">
        {/* Official NEBULA lockup on its native light plate */}
        <motion.div
          initial={{ opacity: 0, y: -10, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
          className="rounded-[18px] bg-white px-6 py-3 shadow-[0_20px_70px_-25px_rgba(212,185,140,0.55)]"
        >
          <img src="/nebula-logo.png" alt="Nebula KnowLab" className="h-11 sm:h-14 w-auto" draggable={false} />
        </motion.div>

        <Kicker delay={0.4} className="mt-7" color="#d4b98c">
          {NEBULA.brandLine}
        </Kicker>
        <KineticTitle
          as="h1"
          ink={HP.ink}
          accent={HP.accent}
          delay={0.55}
          className="mt-3 text-center text-4xl sm:text-6xl lg:text-7xl"
          parts={[{ text: 'From AI curiosity to' }, { text: 'real capability.', accent: true }]}
        />
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.1, duration: 0.8 }}
          className="mt-4 max-w-2xl text-center text-base sm:text-lg leading-relaxed"
          style={{ color: HP.dim }}
        >
          {NEBULA.heroSub}
        </motion.p>

        {/* Primary journey: Explore your organisation */}
        <motion.section
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.2, duration: 0.8 }}
          className="relative mt-10 w-full rounded-[28px] border border-[#d4b98c]/15 bg-gradient-to-br from-[#2b1219] via-[#150a0e] to-[#2b1219] p-6 sm:p-9 overflow-hidden"
        >
          <div className="grid gap-8 lg:grid-cols-[1.25fr_1fr] items-center">
            <div>
              <Kicker color={HP.accent} delay={1.3}>
                {sector ? 'Explore your industry' : 'Explore your organisation'}
              </Kicker>
              <KineticTitle
                delay={1.4}
                ink={HP.ink}
                accent={HP.accent}
                className="mt-2 text-3xl sm:text-5xl"
                parts={sector
                  ? [{ text: 'AI in your industry,' }, { text: 'phase by phase.', accent: true }]
                  : [{ text: 'Your organisation is' }, { text: 'the story.', accent: true }]}
              />
              <p className="mt-3 text-sm sm:text-base max-w-xl" style={{ color: HP.soft }}>
                {sector
                  ? 'Search for your company, show your badge or say its name, so we know your industry. Then see how ECI takes organisations in your sector from defining AI goals to simulation, phase by phase.'
                  : 'Search for your company, show your badge or say its name. After you confirm, a film made for your organisation shows where ECI could fit, phase by phase.'}
              </p>
              <div className="mt-6">
                <HomeSearch onPick={onCompanySelected} onAdd={onAddCompany} />
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  onClick={onStartCamera}
                  className="group inline-flex items-center gap-3 rounded-2xl bg-[#7c1d2e] hover:bg-[#962a3d] text-[#f2e8dc] font-semibold px-6 py-4 text-base transition-all active:scale-95 shadow-[0_12px_40px_-14px_rgba(212,185,140,0.8)]"
                >
                  <Camera className="w-5 h-5" /> Scan badge
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </button>
                <button
                  onClick={onStartVoice}
                  className="inline-flex items-center gap-3 rounded-2xl border border-white/12 bg-white/[0.03] hover:bg-white/[0.07] text-[#f2e8dc] px-6 py-4 text-base transition-all active:scale-95"
                >
                  <Mic className="w-5 h-5 text-[#d4b98c]" /> Say your company
                </button>
                <button
                  onClick={onExploreByIndustry}
                  className="inline-flex items-center gap-3 rounded-2xl border border-white/12 bg-white/[0.03] hover:bg-white/[0.07] text-[#f2e8dc] px-6 py-4 text-base transition-all active:scale-95"
                  data-testid="home-explore-by-industry"
                  title="An industry-level presentation: choose an industry and sub-sector, no company name needed"
                >
                  <Layers className="w-5 h-5 text-[#d4b98c]" /> Explore by industry
                </button>
                <button
                  onClick={onStartSearch}
                  className="inline-flex items-center gap-2 rounded-2xl px-4 py-4 text-sm text-[#d4b5b9] hover:text-white transition-colors"
                  title="The full search screen"
                >
                  <Search className="w-4 h-4" /> More search options
                </button>
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-2">
                <span className="text-[11px] uppercase tracking-[0.3em] text-[#d4b5b9] mr-1" style={{ fontFamily: CINE.mono }}>
                  Demonstrations
                </span>
                {QUICK.map((name) => (
                  <button
                    key={name}
                    onClick={() => onQuickSelect(name)}
                    className="rounded-full border border-white/10 px-3 py-1 text-xs text-[#f2e8dc] hover:text-white hover:border-[#d4b98c]/60 transition-colors"
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>

            {/* How it works: a lit path, the way the reference films show a process */}
            <div className="relative hidden lg:block h-56">
              <svg viewBox="0 0 400 200" className="absolute inset-0 w-full h-full" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="homePath" x1="0" x2="1">
                    <stop offset="0" stopColor="#5a1322" />
                    <stop offset="0.55" stopColor="#7c1d2e" />
                    <stop offset="1" stopColor="#d4b98c" />
                  </linearGradient>
                </defs>
                <path d="M 48 150 C 130 150, 150 60, 200 90 S 270 50, 300 55" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="2" />
                <motion.path
                  d="M 48 150 C 130 150, 150 60, 200 90 S 270 50, 300 55"
                  fill="none"
                  stroke="url(#homePath)"
                  strokeWidth="2.5"
                  style={{ strokeDasharray: 520 }}
                  initial={{ strokeDashoffset: 520 }}
                  animate={{ strokeDashoffset: 0 }}
                  transition={{ delay: 1.8, duration: 2.2, ease: [0.4, 0, 0.2, 1] }}
                />
              </svg>
              {path.map((p, i) => {
                const pos = [
                  { left: '12%', top: '75%' },
                  { left: '50%', top: '45%' },
                  { left: '75%', top: '27.5%' },
                ][i];
                const Icon = p.icon;
                return (
                  <motion.div
                    key={p.label}
                    className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center text-center"
                    style={pos}
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 2 + i * 0.7, duration: 0.6 }}
                  >
                    <span className="w-12 h-12 rounded-full border border-[#d4b98c]/50 bg-[#150a0e] flex items-center justify-center shadow-[0_0_30px_-6px_rgba(212,185,140,0.7)]">
                      <Icon className="w-5 h-5 text-[#f2e8dc]" />
                    </span>
                    <span className="mt-2 text-sm font-semibold text-[#f2e8dc] whitespace-nowrap">{p.label}</span>
                    <span className="text-[10px] tracking-[0.2em] uppercase text-[#d4b5b9] whitespace-nowrap" style={{ fontFamily: CINE.mono }}>
                      {p.note}
                    </span>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </motion.section>

        {/* Secondary experiences */}
        <div className="mt-5 grid w-full gap-5 md:grid-cols-3">
          <HomeTile
            delay={1.4}
            onClick={onAboutNebula}
            eyebrow="About NEBULA"
            title={NEBULA.aboutTitle}
            text="Who we are, how we upskill people and how we transform organisations, phase by phase."
            cta="Watch the introduction"
            image="/nebula/soft-launch.webp"
          />
          <HomeTile
            delay={1.5}
            onClick={onDiscoverEci}
            eyebrow="Discover ECI"
            title={ECI.tagline}
            text="Watch the ECI film, then look around the workbench, ORION and the seven phases."
            cta="Play the ECI film"
            icon={<img src={ECI.assets.icon} alt="" className="w-14 h-14 rounded-2xl" />}
            accent="#d4b5b9"
          />
          <HomeTile
            delay={1.6}
            onClick={onExploreIndustries}
            eyebrow="Explore industries"
            title="Ten industries, one framework."
            text="Watch Nebula's industry films one at a time: manufacturing, healthcare, logistics and more."
            cta="Choose an industry"
            icon={<Factory className="w-12 h-12 text-[#d4b98c]" strokeWidth={1.3} />}
            accent="#d4b98c"
          />
        </div>

        <p className="mt-8 text-[11px] tracking-[0.5em] text-[#c4a4aa]" style={{ fontFamily: CINE.mono }}>
          {NEBULA.motto}
        </p>
      </div>
    </CineStage>
  );
};

const HomeTile: React.FC<{
  delay: number;
  onClick: () => void;
  eyebrow: string;
  title: string;
  text: string;
  cta: string;
  image?: string;
  icon?: React.ReactNode;
  accent?: string;
}> = ({ delay, onClick, eyebrow, title, text, cta, image, icon, accent = '#d4b98c' }) => (
  <motion.button
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay, duration: 0.7 }}
    onClick={onClick}
    className="group relative text-left rounded-[24px] border border-white/[0.08] bg-[#2b1219] overflow-hidden min-h-[16rem] p-6 flex flex-col justify-end hover:border-[#d4b98c]/35 transition-colors"
  >
    {image && (
      <>
        <img src={image} alt="" className="absolute inset-0 w-full h-full object-cover opacity-40 group-hover:opacity-55 group-hover:scale-105 transition-all duration-[1400ms]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#2b1219] via-[#2b1219]/75 to-transparent" />
      </>
    )}
    {icon && <div className="absolute top-6 left-6">{icon}</div>}
    <div className="relative">
      <span className="text-[11px] tracking-[0.32em] uppercase" style={{ color: accent, fontFamily: CINE.mono }}>
        {eyebrow}
      </span>
      <h3 className="mt-2 text-xl font-bold text-[#f2e8dc] leading-snug">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed" style={{ color: HP.soft }}>
        {text}
      </p>
      <span className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#f2e8dc]">
        <Play className="w-4 h-4" style={{ color: accent }} /> {cta}
        <ArrowRight className="w-4 h-4 opacity-60 group-hover:translate-x-1 transition-transform" />
      </span>
    </div>
  </motion.button>
);
