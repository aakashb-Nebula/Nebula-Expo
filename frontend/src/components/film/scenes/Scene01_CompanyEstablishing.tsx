import React from 'react';
import { ShieldCheck, AlertCircle, Building2, Globe, Cpu } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { AdaptiveTheme } from '../core/adaptiveTheme';
import { ECIStoryline } from '../../../types/visitor';

export interface SceneProps {
  progress: number; // 0..1
  companyName: string;
  isVerified: boolean;
  archetype?: string;
  challengeTitle?: string;
  theme?: AdaptiveTheme;
  storyline?: ECIStoryline;
}

export const Scene01_CompanyEstablishing: React.FC<SceneProps> = ({
  progress,
  companyName,
  isVerified,
  theme,
  storyline,
}) => {
  const camera = getCameraTransform(progress, 'gentle_push');
  const logoAlpha = tw(progress, 0.05, 0.25, E.outCubic);
  const textReveal = tw(progress, 0.15, 0.35, E.outExpo);

  const industryBadge = theme?.industryLabel || 'ENTERPRISE PROFILE · INDUSTRIAL SCALE';
  const subtitle =
    storyline?.company_context?.operational_baseline ||
    theme?.subLabel ||
    'Enterprise Operations at Scale';

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center relative p-8 select-none overflow-hidden"
      style={camera}
    >
      {/* Dynamic Luminous Grid Background */}
      <div
        className="absolute inset-0 opacity-30 pointer-events-none"
        style={{
          backgroundImage:
            theme?.atmosphere?.backgroundGrid ||
            'radial-gradient(circle at 50% 50%, rgba(6,182,212,0.18) 0%, transparent 65%), linear-gradient(to right, rgba(14,30,45,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(14,30,45,0.6) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 80px 80px, 80px 80px',
        }}
      />

      {/* Main Brand Stage Card */}
      <div
        className="relative z-10 max-w-3xl w-full text-center space-y-6"
        style={{
          opacity: logoAlpha,
          transform: `translateY(${(1 - textReveal) * 24}px)`,
        }}
      >
        {/* Industry Badge */}
        <div
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-mono tracking-widest uppercase shadow-lg ${
            theme?.palette?.badgeBg || 'bg-cyan-950/60'
          } ${theme?.palette?.border || 'border-cyan-500/30'} ${
            theme?.palette?.badgeText || 'text-cyan-300'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" style={{ color: theme?.palette?.primary || '#22d3ee' }} />
          <span>{industryBadge}</span>
        </div>

        {/* Hero Company Name Wordmark */}
        <div className="space-y-3">
          <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight text-white drop-shadow-2xl">
            {companyName}
          </h1>
          <p className="text-base sm:text-xl text-slate-300 font-medium tracking-wide max-w-2xl mx-auto leading-relaxed">
            {subtitle}
          </p>
        </div>

        {/* Verification Status Pill */}
        <div className="pt-2 flex items-center justify-center gap-3">
          {isVerified ? (
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-xs font-mono shadow-md">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Grounded in Official Enterprise Operating Evidence</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-950/70 border border-amber-500/40 text-amber-300 text-xs font-mono shadow-md">
              <AlertCircle className="w-4 h-4 text-amber-400" />
              <span>Opportunity Exploration Scenario · Preliminary Ingestion</span>
            </div>
          )}
        </div>

        {/* Subtle Scale Indicators */}
        <div className="pt-4 flex items-center justify-center gap-6 text-xs font-mono text-slate-400">
          <div className="flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5" style={{ color: theme?.palette?.primary || '#22d3ee' }} />
            <span>Operational Scale: Multi-Site Operations</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" style={{ color: theme?.palette?.accent || '#fbbf24' }} />
            <span>Workflows: Continuous Flow</span>
          </div>
        </div>
      </div>
    </div>
  );
};
