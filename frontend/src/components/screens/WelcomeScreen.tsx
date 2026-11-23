import React, { useEffect } from 'react';
import { Camera, Search, Sparkles, ArrowRight, ShieldCheck, Mic } from 'lucide-react';
import { motion } from 'framer-motion';
import { NebulaOrb } from '../NebulaOrb';
import { voiceService } from '../../services/voiceService';

interface WelcomeScreenProps {
  onStartCamera: () => void;
  onStartSearch: () => void;
  onStartVoice?: () => void;
  onQuickSelect: (companyName: string) => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  onStartCamera,
  onStartSearch,
  onStartVoice,
  onQuickSelect,
}) => {
  useEffect(() => {
    // Welcome voice guidance
    voiceService.speak(
      'Welcome to Nebula KnowLab. Experience verified enterprise transformation and targeted intelligence. Please scan your delegate badge or search for your company to begin.'
    );
    return () => {
      voiceService.stop();
    };
  }, []);

  return (
    <div className="relative min-h-[calc(100vh-65px)] flex flex-col items-center justify-center px-4 py-8 max-w-5xl mx-auto text-center">
      {/* Central Visual & Standalone Celestial Ribbon Emblem */}
      <motion.div
        initial={{ opacity: 0, scale: 0.85 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.8, ease: 'easeOut' }}
        className="mb-6 relative flex flex-col items-center justify-center"
      >
        <div className="relative">
          <div className="absolute inset-0 bg-nebula-teal/25 rounded-full blur-2xl animate-pulse" />
          <img
            src="/nebula-emblem.png"
            alt="Nebula Celestial Ribbon Sphere"
            className="w-24 sm:w-28 h-auto object-contain filter drop-shadow-[0_8px_32px_rgba(51,90,100,0.6)] transform hover:rotate-180 transition-transform duration-1000"
          />
        </div>
      </motion.div>

      {/* Hero Headings */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.2 }}
        className="space-y-4 max-w-2xl"
      >
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-nebula-teal/15 border border-nebula-teal/30 text-nebula-sage text-xs font-medium tracking-wide">
          <Sparkles className="w-3.5 h-3.5 text-nebula-sage animate-spin-slow" />
          <span>Interactive Expo Experience · Phase 5</span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
          Enterprise Transformation & <br />
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-nebula-sage via-nebula-teal-light to-nebula-warmgrey">
            Intelligence Evolution
          </span>
        </h1>

        <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
          Discover company-specific improvement opportunities, explore verified solutions across
          Enterprise Transformation and Upskill, and experience tailored intelligence generated
          specifically for your organization.
        </p>
      </motion.div>

      {/* Primary Action Button: Single Focused Scan Badge Entry Point */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.4 }}
        className="mt-8 flex flex-col items-center gap-3 w-full max-w-md justify-center"
      >
        {/* Single Focused Scan Badge Action */}
        <button
          onClick={onStartCamera}
          className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-gradient-to-r from-nebula-teal via-nebula-teal-dark to-[#0f303f] border border-cyan-400/50 text-white font-semibold shadow-2xl hover:shadow-cyan-500/30 hover:scale-105 active:scale-95 transition-all text-base glow-teal flex items-center justify-center gap-3 group cursor-pointer"
        >
          <Camera className="w-5 h-5 text-cyan-300 group-hover:scale-110 transition-transform" />
          <span>Scan Badge</span>
          <span className="text-cyan-400/80 font-normal text-xs ml-1 pl-2 border-l border-cyan-500/30">
            Camera + Voice
          </span>
        </button>

        <p className="text-xs text-slate-400 font-mono tracking-wide text-center">
          Camera and microphone activate simultaneously · Show badge or speak company name naturally
        </p>
      </motion.div>

      {/* Featured Quick Demos */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6, delay: 0.6 }}
        className="mt-10 pt-6 border-t border-nebula-sage/10 w-full max-w-lg"
      >
        <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold mb-3 block">
          Featured Enterprise Demonstrations
        </span>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {['Aqua Group', 'KaarTech', 'Thriveni', 'CRI Pumps', 'Apex Coco', 'LG Electronics'].map((name) => (
            <button
              key={name}
              onClick={() => onQuickSelect(name)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-nebula-surface-900/80 border border-nebula-sage/15 text-xs text-slate-300 hover:text-white hover:border-nebula-sage/40 hover:bg-nebula-teal/15 transition-all"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>{name}</span>
              <ArrowRight className="w-3 h-3 text-slate-500" />
            </button>
          ))}
        </div>
      </motion.div>
    </div>
  );
};
