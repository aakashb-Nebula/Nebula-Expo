import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Home, ArrowRight, Play, Pause, Volume2, VolumeX, RotateCcw, MessageSquare, Folder, Sparkles, ListChecks, CalendarClock, Lightbulb, AppWindow, Plus } from 'lucide-react';
import { voiceService } from '../../services/voiceService';
import { ECI, PHASES } from '../../content/nebulaContent';
import { OrionOrb } from '../eci/OrionOrb';
import { NebulaMascot } from '../../mascot/NebulaMascot';
import { KineticTitle, Kicker } from '../cinema-ui/CineKit';
import { MASCOT_NAME } from '../../mascot/neb';
import { claimEciFilm, releaseEciFilm } from './eciFilm';

interface DiscoverEciScreenProps {
  onHome: () => void;
  onExploreOrganisation: () => void;
}

const SIDEBAR_ICONS = [Plus, AppWindow, Folder, Sparkles, ListChecks, CalendarClock, Lightbulb];

/** Discover ECI: the official ECI film first, then the product, its mascot, ORION and the Phase 0–6 path. */
export const DiscoverEciScreen: React.FC<DiscoverEciScreenProps> = ({ onHome, onExploreOrganisation }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [activeSection, setActiveSection] = useState(0);

  // the one shared film element (already buffering since the homepage) is moved into this page and played once;
  // the progress bar is moved directly, so playback never re-renders the page
  useEffect(() => {
    voiceService.stop();
    const host = hostRef.current;
    if (!host) return;
    const v = claimEciFilm(host);
    videoRef.current = v;
    v.className = 'w-full max-h-[78vh] object-contain bg-black';
    const onTime = () => {
      if (barRef.current && v.duration) barRef.current.style.width = `${(v.currentTime / v.duration) * 100}%`;
    };
    const onEnded = () => {
      setPlaying(false);
      setEnded(true);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('ended', onEnded);
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.onclick = () => toggleRef.current();
    if (v.paused) {
      // a fresh visit starts at the beginning (a StrictMode remount finds it still playing and leaves it alone)
      if (v.ended || v.currentTime > 0) v.currentTime = 0;
      v.muted = false;
      v.play().catch((err) => {
        if (err?.name === 'NotAllowedError') {
          // Autoplay with sound blocked: start muted, the visitor can unmute.
          v.muted = true;
          setMuted(true);
          v.play().catch(() => setPlaying(false));
        }
      });
    } else setPlaying(true);
    onTime();
    return () => {
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('ended', onEnded);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPause);
      v.onclick = null;
      releaseEciFilm(host);
    };
  }, []);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  useEffect(() => {
    const id = window.setInterval(() => setActiveSection((s) => (s + 1) % ECI.sections.length), 3200);
    return () => window.clearInterval(id);
  }, []);

  const toggle = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play();
      setEnded(false);
    } else v.pause();
  };
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;

  return (
    <div className="relative min-h-[calc(100vh-65px)] bg-[#0e0b0d] text-white">
      <div className="pointer-events-none absolute inset-x-0 top-[70vh] h-[60rem]" style={{ background: 'radial-gradient(50% 40% at 50% 30%, rgba(189,209,207,0.12), transparent 70%)' }} />
      {/* 1 — The official ECI film */}
      <section className="relative w-full bg-black">
        <div ref={hostRef} className="w-full bg-black" />
        <div className="absolute z-20 left-0 right-0 bottom-0 px-4 sm:px-8 pb-4 pt-10 bg-gradient-to-t from-black/80 to-transparent">
          <div className="flex items-center gap-3">
            <button onClick={onHome} className="p-2.5 rounded-full bg-white/10 hover:bg-white/20" title="Home">
              <Home className="w-4 h-4" />
            </button>
            <button onClick={toggle} className="p-2.5 rounded-full bg-white/15 hover:bg-white/25" title={playing ? 'Pause' : 'Play'}>
              {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
            <button
              onClick={() => {
                const v = videoRef.current;
                if (v) {
                  v.currentTime = 0;
                  v.play();
                  setPlaying(true);
                  setEnded(false);
                }
              }}
              className="p-2.5 rounded-full bg-white/10 hover:bg-white/20"
              title="Replay"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button onClick={() => setMuted((m) => !m)} className="p-2.5 rounded-full bg-white/10 hover:bg-white/20" title={muted ? 'Unmute' : 'Mute'}>
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <div
              className="flex-1 h-1.5 rounded-full bg-white/20 cursor-pointer"
              onClick={(e) => {
                const v = videoRef.current;
                if (!v || !v.duration) return;
                const r = e.currentTarget.getBoundingClientRect();
                v.currentTime = ((e.clientX - r.left) / r.width) * v.duration;
              }}
            >
              <div ref={barRef} className="h-full rounded-full bg-[#bdd1cf]" style={{ width: '0%' }} />
            </div>
            <span className="hidden sm:inline text-xs tracking-[0.3em] uppercase text-[#bdd1cf]">ECI film</span>
          </div>
        </div>
        {ended && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/70 text-center px-6 pb-16">
            <img src={ECI.assets.icon} alt="ECI" className="w-20 h-20 rounded-3xl" />
            <p className="mt-4 text-2xl sm:text-3xl font-semibold">{ECI.tagline}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button onClick={onExploreOrganisation} className="inline-flex items-center gap-2 rounded-2xl bg-[#bdd1cf] text-[#0e0b0d] font-semibold px-6 py-3.5">
                See ECI for your organisation <ArrowRight className="w-4 h-4" />
              </button>
              <a href="#meet-eci" className="rounded-2xl border border-white/20 px-6 py-3.5 hover:bg-white/5">
                Meet the workbench
              </a>
            </div>
          </motion.div>
        )}
      </section>

      {/* 2 — Meet the workbench (structure from the official ECI repository) */}
      <section id="meet-eci" className="relative max-w-6xl mx-auto px-4 sm:px-8 py-16">
        <div className="flex items-center gap-4">
          <img src={ECI.assets.icon} alt="ECI" className="w-14 h-14 rounded-2xl" />
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-lg bg-white px-2.5 py-1.5" title="ECI is a Nebula KnowLab product">
                <img src="/nebula-logo.png" alt="Nebula KnowLab" className="h-6 w-auto" draggable={false} />
              </span>
              <Kicker color="#bdd1cf">A Nebula KnowLab product · ECI, the {ECI.name}</Kicker>
            </div>
            <KineticTitle className="mt-1 text-3xl sm:text-5xl" accent="#bdd1cf" parts={[{ text: 'An organisation-internal' }, { text: 'AI workbench.', accent: true }]} />
          </div>
        </div>

        <div className="mt-10 grid lg:grid-cols-[1.35fr_1fr] gap-8 items-stretch">
          {/* Workbench frame */}
          <div className="rounded-[22px] overflow-hidden border border-white/10 bg-[#f7f7f6] text-[#3f1932] shadow-[0_40px_120px_-30px_rgba(189,209,207,0.35)]">
            <div className="flex items-center gap-2 px-4 py-2.5 bg-[#e7efee] border-b border-black/5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#7a232e]/70" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#a85e13]/70" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#1b7557]/70" />
              <div className="ml-4 flex gap-1 text-[11px] font-semibold tracking-wider">
                {ECI.sections.map((s, i) => (
                  <span key={s.id} className={`px-3 py-1 rounded-md transition-colors duration-500 ${i === activeSection ? 'bg-[#335a64] text-white' : 'text-[#686779]'}`}>
                    {s.id}
                  </span>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-[11rem_1fr] min-h-[19rem]">
              <aside className="border-r border-black/5 bg-white/60 p-3 space-y-1">
                {ECI.sidebar.map((label, i) => {
                  const Icon = SIDEBAR_ICONS[i] || MessageSquare;
                  return (
                    <div key={label} className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] ${i === 0 ? 'bg-[#335a64] text-white' : 'text-[#3f1932]/80'}`}>
                      <Icon className="w-3.5 h-3.5" /> {label}
                    </div>
                  );
                })}
              </aside>
              <div className="p-5 flex flex-col">
                <p className="text-[11px] uppercase tracking-[0.25em] text-[#686779]">From your organization</p>
                <div className="mt-3 self-end max-w-[80%] rounded-2xl rounded-br-md bg-[#335a64] text-white text-sm px-4 py-2.5">
                  Summarise the latest revision of our service manual for the field team.
                </div>
                <div className="mt-3 max-w-[85%] rounded-2xl rounded-bl-md bg-white border border-black/5 text-sm px-4 py-3 text-[#3f1932]">
                  <div className="flex items-center gap-2 text-[11px] text-[#686779] mb-1.5">
                    <Sparkles className="w-3 h-3 text-[#592d58]" /> Reading 1 file · drafting
                  </div>
                  Here is a one-page summary with the changes since the last revision, ready to share.
                </div>
                <div className="mt-auto pt-4">
                  <div className="flex items-center gap-2 rounded-xl border border-black/10 bg-white px-3 py-2.5 text-[13px] text-[#686779]">
                    <span className="rounded-md bg-[#592d58]/10 text-[#592d58] px-2 py-0.5 text-[11px] font-semibold">{ECI.composer[0]}</span>
                    Ask ECI…
                  </div>
                  <p className="mt-2 text-[11px] text-[#686779]">↳ {ECI.composer[1]}</p>
                </div>
              </div>
            </div>
            <p className="px-4 py-2 text-[10px] tracking-widest uppercase text-[#686779] bg-[#e7efee]">Sample — for demonstration</p>
          </div>

          {/* Sections, mascot and ORION */}
          <div className="flex flex-col gap-4">
            {ECI.sections.map((s, i) => (
              <button
                key={s.id}
                onClick={() => setActiveSection(i)}
                className={`text-left rounded-2xl border px-5 py-4 transition-all duration-500 ${i === activeSection ? 'border-[#bdd1cf]/60 bg-[#bdd1cf]/10' : 'border-white/10 bg-white/[0.02]'}`}
              >
                <div className="text-sm font-semibold tracking-[0.3em] text-[#bdd1cf]">{s.id}</div>
                <div className="mt-1 text-base text-nebula-warmgrey">{s.text}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-12 grid md:grid-cols-2 gap-6">
          <div className="relative rounded-[22px] border border-white/10 bg-gradient-to-br from-[#171215] to-[#0e0b0d] p-7 overflow-hidden min-h-[16rem]">
            <p className="text-xs tracking-[0.35em] uppercase text-[#c7a699]" style={{ fontFamily: "'DM Mono', monospace" }}>Your guide · {MASCOT_NAME}</p>
            <h3 className="mt-2 text-2xl font-semibold max-w-[60%]">NEBULA’s guide in every film.</h3>
            <p className="mt-3 text-nebula-warmgrey max-w-[58%]">{MASCOT_NAME} guides every company film: it greets the team, explains each step and acknowledges when a task is done.</p>
            <div className="absolute right-2 bottom-0">
              <NebulaMascot state="greeting" size={230} />
            </div>
          </div>
          <div className="relative rounded-[22px] border border-[#bdd1cf]/20 bg-[#0e0b0d] p-7 overflow-hidden min-h-[16rem]">
            <p className="text-xs tracking-[0.35em] uppercase text-[#bdd1cf]">ORION</p>
            <h3 className="mt-2 text-2xl font-semibold max-w-[60%]">A hands-free voice HUD.</h3>
            <p className="mt-3 text-[#c9c1be] max-w-[58%]">It paints over whatever was open and introduces itself as “{ECI.orionIntro}”</p>
            <div className="absolute right-6 top-1/2 -translate-y-1/2">
              <OrionOrb state="speaking" size={170} />
            </div>
          </div>
        </div>

        {/* 3 — Phase 0–6 */}
        <div className="mt-16">
          <p className="text-xs tracking-[0.4em] uppercase text-[#bdd1cf]">The transformation path</p>
          <h3 className="mt-2 text-2xl sm:text-4xl font-semibold">Phase 0 to 6, one step paying for the next.</h3>
          <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-7 gap-3">
            {PHASES.map((p, i) => (
              <motion.div
                key={p.n}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.08 }}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"
              >
                <div className="text-3xl font-light text-[#bdd1cf]">{p.n}</div>
                <div className="mt-1 text-sm font-semibold">{p.title}</div>
                <p className="mt-2 text-xs text-nebula-coolgrey leading-relaxed">{p.text}</p>
              </motion.div>
            ))}
          </div>
        </div>

        <div className="mt-14 flex flex-wrap gap-3">
          <button onClick={onExploreOrganisation} className="inline-flex items-center gap-2 rounded-2xl bg-[#bdd1cf] text-[#0e0b0d] font-semibold px-6 py-4">
            See ECI for your organisation <ArrowRight className="w-4 h-4" />
          </button>
          <button onClick={onHome} className="rounded-2xl border border-white/20 px-6 py-4 hover:bg-white/5">
            Back to home
          </button>
        </div>
      </section>
    </div>
  );
};
