import React from 'react';
import { Sparkles, ArrowRight, ShieldCheck, Layers, Bot } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';

export interface FinalRevealProps extends SceneProps {
  onProceedToEngagement?: () => void;
}

export const Scene14_FinalReveal: React.FC<FinalRevealProps> = ({
  progress,
  companyName,
  onProceedToEngagement,
}) => {
  const camera = getCameraTransform(progress, 'macro_zoom');
  const cardAlpha = tw(progress, 0.05, 0.25, E.outCubic);

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center relative p-8 select-none overflow-hidden"
      style={camera}
    >
      {/* Volumetric Radial Lighting Backdrop */}
      <div
        className="absolute inset-0 pointer-events-none opacity-60"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(6, 182, 212, 0.22) 0%, rgba(16, 185, 129, 0.12) 40%, transparent 70%)',
        }}
      />

      <div
        className="relative z-10 max-w-4xl w-full text-center space-y-8"
        style={{ opacity: cardAlpha }}
      >
        {/* Brand Co-Lockup: NEBULA × Client Company */}
        <div className="flex items-center justify-center gap-4 text-xs font-mono tracking-widest uppercase">
          <span className="text-cyan-400 font-bold">NEBULA KNOWLAB</span>
          <span className="text-slate-500">×</span>
          <span className="text-white font-bold">{companyName}</span>
        </div>

        {/* Hero Title */}
        <div className="space-y-4">
          <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight text-white drop-shadow-2xl">
            Your Own Central Intelligence.
          </h1>
          <p className="text-base sm:text-xl text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Intelligence connected to the way your organisation works. Built on verified knowledge, governed by human authority, and deployed within your secure perimeter.
          </p>
        </div>

        {/* 3 Core Assurance Chips */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <div className="px-3.5 py-1.5 rounded-full bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 text-xs font-mono flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            <span>On-Premise / Private Cloud</span>
          </div>
          <div className="px-3.5 py-1.5 rounded-full bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 text-xs font-mono flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-400" />
            <span>8-Hour Phase 0 Immersion</span>
          </div>
          <div className="px-3.5 py-1.5 rounded-full bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 text-xs font-mono flex items-center gap-2">
            <Bot className="w-4 h-4 text-cyan-400" />
            <span>Human-Governed Agents</span>
          </div>
        </div>

        {/* Proceed Button */}
        {onProceedToEngagement && (
          <div className="pt-6">
            <button
              onClick={onProceedToEngagement}
              className="px-8 py-4 rounded-xl bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 text-black font-extrabold text-sm sm:text-base hover:opacity-95 transition-all shadow-xl shadow-cyan-500/30 inline-flex items-center gap-3 cursor-pointer"
            >
              <span>Explore Phase 0 Immersion & Services</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>

      {/* Technical Footer */}
      <div className="absolute bottom-6 left-8 right-8 flex items-center justify-between text-[11px] font-mono text-slate-500 border-t border-slate-800/80 pt-3">
        <div>NEBULA ENTERPRISE INTELLIGENCE EVOLUTION</div>
        <div className="text-cyan-400 font-bold">FINALE REVEAL · SCENE 14 / 14</div>
      </div>
    </div>
  );
};
