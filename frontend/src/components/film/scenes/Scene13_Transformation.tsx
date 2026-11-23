import React from 'react';
import { ArrowRight, CheckCircle2, XCircle, Sparkles, TrendingUp, ShieldCheck } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';

export const Scene13_Transformation: React.FC<SceneProps> = ({
  progress,
  companyName,
  theme,
  storyline,
}) => {
  const camera = getCameraTransform(progress, 'gentle_push');
  const cardAlpha = tw(progress, 0.05, 0.25, E.outCubic);

  const beforePoints =
    theme?.painPoint?.frictionPoints ||
    storyline?.central_challenge?.friction_points || [
      'Operational variances undiscovered until downstream execution delays occur.',
      'Manual triage between departments creates recurring process latency.',
      'SOPs and institutional expertise trapped in static binders and veteran staff memory.',
    ];

  const impact = theme?.transformationImpact || {
    headline: `Synchronized Operational Flow Across ${companyName}`,
    metric1: { label: 'Triage Latency', value: '-78% Cycle Time' },
    metric2: { label: 'Operational Trust', value: '100% Single Source' },
    metric3: { label: 'Human Governance', value: 'Supervisory Sign-off' },
  };

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center relative p-8 select-none overflow-hidden"
      style={camera}
    >
      <div
        className="relative z-10 max-w-5xl w-full space-y-6"
        style={{ opacity: cardAlpha }}
      >
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-xs font-mono tracking-widest uppercase">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>THE MEASURABLE TRANSFORMATION</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
            Before vs After ECI Deployment
          </h2>
          <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Witness how connecting knowledge, systems, and workflows resolves friction into continuous throughput for {companyName}.
          </p>
        </div>

        {/* Split Screen Before vs After Comparison */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          {/* Left: BEFORE */}
          <div className="p-5 rounded-2xl bg-[#12080a]/90 border border-rose-900/40 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-rose-900/40 pb-3">
              <span className="font-mono font-bold text-rose-400 text-sm tracking-wider uppercase">
                BEFORE · FRAGMENTED OPERATIONS
              </span>
              <span className="px-2 py-0.5 rounded bg-rose-950 text-rose-300 font-mono text-[10px]">
                MANUAL FRICTION
              </span>
            </div>

            <div className="space-y-3 text-xs text-slate-300">
              <div className="flex items-start gap-2.5">
                <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{beforePoints[0] || 'Operational variances undiscovered until downstream delays cascade.'}</span>
              </div>
              <div className="flex items-start gap-2.5">
                <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{beforePoints[1] || 'Recurring latency passing quality triage between operational silos.'}</span>
              </div>
              <div className="flex items-start gap-2.5">
                <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{beforePoints[2] || 'SOPs and expertise trapped in binder shelves and individual memory.'}</span>
              </div>
            </div>
          </div>

          {/* Right: AFTER */}
          <div className="p-5 rounded-2xl bg-[#061214]/90 border border-emerald-500/40 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-emerald-800/40 pb-3">
              <span className="font-mono font-bold text-emerald-400 text-sm tracking-wider uppercase">
                AFTER · ECI CONNECTED WORKFORCE
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 font-mono text-[10px] font-bold">
                CONTINUOUS FLOW
              </span>
            </div>

            <div className="space-y-3 text-xs text-slate-200">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Unified data foundation captures variances at source with zero delay.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Governed multi-step agents automate routine triage under strict supervisory approval gates.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Digital twin simulations test scenario trade-offs before physical changes occur.</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 3 Measured Outcomes */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="p-3 rounded-xl bg-[#081018] border border-cyan-900/40 text-center">
            <div className="text-xl font-extrabold text-cyan-400">{impact.metric1.value}</div>
            <div className="text-[11px] font-mono text-slate-400">{impact.metric1.label}</div>
          </div>
          <div className="p-3 rounded-xl bg-[#081018] border border-cyan-900/40 text-center">
            <div className="text-xl font-extrabold text-emerald-400">{impact.metric2.value}</div>
            <div className="text-[11px] font-mono text-slate-400">{impact.metric2.label}</div>
          </div>
          <div className="p-3 rounded-xl bg-[#081018] border border-cyan-900/40 text-center">
            <div className="text-xl font-extrabold text-amber-400">{impact.metric3.value}</div>
            <div className="text-[11px] font-mono text-slate-400">{impact.metric3.label}</div>
          </div>
        </div>
      </div>
    </div>
  );
};
