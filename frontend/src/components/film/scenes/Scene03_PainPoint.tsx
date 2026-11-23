import React from 'react';
import { AlertTriangle, Crosshair, ShieldCheck, AlertCircle } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';

export const Scene03_PainPoint: React.FC<SceneProps> = ({
  progress,
  companyName,
  challengeTitle,
  isVerified,
  theme,
  storyline,
}) => {
  const camera = getCameraTransform(progress, 'high_angle_inspect');
  const cardAlpha = tw(progress, 0.05, 0.25, E.outCubic);

  const displayTitle =
    challengeTitle ||
    theme?.painPoint?.title ||
    storyline?.central_challenge?.title ||
    'Operational Flow Variance & Process Bottleneck';

  const operationalDomain =
    theme?.painPoint?.operationalDomain ||
    storyline?.central_challenge?.operational_domain ||
    'Enterprise Operations';

  const description =
    storyline?.central_challenge?.description ||
    `When operational variances occur across ${companyName}'s ${operationalDomain.toLowerCase()}, manual triage procedures and siloed data create friction before downstream teams can react.`;

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center relative p-8 select-none overflow-hidden"
      style={camera}
    >
      {/* Amber/Red Atmospheric Backlight */}
      <div
        className="absolute inset-0 pointer-events-none opacity-40"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(245, 158, 11, 0.22) 0%, rgba(225, 29, 72, 0.08) 50%, transparent 75%)',
        }}
      />

      <div
        className="relative z-10 max-w-4xl w-full text-center space-y-6"
        style={{ opacity: cardAlpha }}
      >
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-950/70 border border-amber-500/40 text-amber-300 text-xs font-mono tracking-widest uppercase shadow-lg">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          <span>OPERATIONAL BOTTLENECK EMERGES · {operationalDomain.toUpperCase()}</span>
        </div>

        <div className="space-y-3">
          <span className="text-xs font-mono uppercase tracking-wider text-slate-400">
            Target Operational Challenge for {companyName}
          </span>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight drop-shadow-lg max-w-3xl mx-auto">
            {displayTitle}
          </h2>
          <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed">
            {description}
          </p>
        </div>

        {/* Evidence Grounding Card */}
        <div className="p-4 rounded-xl bg-[#140b08]/90 border border-amber-500/40 max-w-xl mx-auto text-left space-y-2 shadow-2xl">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono font-bold text-amber-300 flex items-center gap-1.5">
              <Crosshair className="w-3.5 h-3.5 text-amber-400" />
              EVIDENCE GROUNDING DISCIPLINE
            </span>
            <span className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border ${
              isVerified
                ? 'bg-emerald-950/80 border-emerald-600 text-emerald-300'
                : 'bg-amber-950/80 border-amber-600 text-amber-300'
            }`}>
              {isVerified ? 'CONFIRMED ENTERPRISE OPPORTUNITY' : 'INFERRED STRATEGIC OPPORTUNITY'}
            </span>
          </div>
          <p className="text-xs text-slate-300 leading-tight">
            {isVerified
              ? 'Derived directly from verified company technical operations, documented workflows, and published operational architecture.'
              : 'Constructed from verified industry domain operational benchmarks with zero invented metrics or internal failures.'}
          </p>
          <div className="text-[10px] font-mono text-slate-400 pt-1 border-t border-amber-900/40 flex items-center justify-between">
            <span>ZERO FABRICATION · OBJECTIVE REASONING</span>
            <span>DISCIPLINE: ECI METHODOLOGY</span>
          </div>
        </div>
      </div>
    </div>
  );
};
