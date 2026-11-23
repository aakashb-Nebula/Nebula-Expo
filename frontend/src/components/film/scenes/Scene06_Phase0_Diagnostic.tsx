import React from 'react';
import { Layers, Users, CheckCircle2, TrendingUp, ShieldCheck, Clock } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';
import { ECIAppWindow } from '../ui/ECIAppWindow';

export const Scene06_Phase0_Diagnostic: React.FC<SceneProps> = ({
  progress,
  companyName,
  challengeTitle,
  theme,
  storyline,
}) => {
  const camera = getCameraTransform(progress, 'focus_left');
  const windowAlpha = tw(progress, 0.05, 0.25, E.outCubic);

  const displayChallenge =
    challengeTitle ||
    theme?.painPoint?.title ||
    storyline?.central_challenge?.title ||
    'Operational Flow Variance';

  const roleMappingDesc =
    theme?.phaseContext?.phase0Focus ||
    `Interviews with frontline domain specialists and operational supervisors at ${companyName} to document actual workflow handoffs.`;

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center relative p-4 sm:p-8 select-none overflow-hidden"
      style={camera}
    >
      <div
        className="w-full h-full max-w-6xl max-h-[640px] flex items-center justify-center"
        style={{ opacity: windowAlpha }}
      >
        <ECIAppWindow
          companyName={companyName}
          activeModuleTitle="Phase 0 · Goals & Immersion"
          activePhase={0}
          systemStatusText="PHASE 0 DIAGNOSTIC COMPLETE · ROI HURDLE QUANTIFIED"
        >
          <div className="w-full h-full flex flex-col justify-between p-4 sm:p-6 space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-700 text-cyan-300 font-mono text-[10px] font-bold">
                    ECI ROADMAP · PHASE 0
                  </span>
                  <h3 className="text-lg font-bold text-white tracking-tight">
                    Goals, Immersion & Role-by-Role Task Mapping
                  </h3>
                </div>
                <p className="text-xs text-slate-300">
                  Business outcomes first, technology second. Zero operational disruption to {companyName}'s live lines.
                </p>
              </div>

              <div className="text-right text-[11px] font-mono text-cyan-400 hidden sm:block">
                <span>DURATION: 8-HOUR IMMERSION SPRINT</span>
              </div>
            </div>

            {/* Diagnostic Sprint Steps */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 my-auto">
              <div className="p-3.5 rounded-xl bg-[#081018] border border-cyan-900/40 space-y-2">
                <div className="flex items-center gap-2 text-cyan-400">
                  <Users className="w-4 h-4" />
                  <span className="text-xs font-mono font-bold uppercase">Role-by-Role Mapping</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {roleMappingDesc}
                </p>
                <div className="text-[10px] font-mono text-emerald-400 flex items-center gap-1 pt-1 border-t border-slate-800">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Core Operational Roles Mapped</span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#081018] border border-cyan-900/40 space-y-2">
                <div className="flex items-center gap-2 text-cyan-400">
                  <Clock className="w-4 h-4" />
                  <span className="text-xs font-mono font-bold uppercase">Friction Quantification</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Measuring the exact operational latency and variance around{' '}
                  <span className="text-cyan-300 font-semibold">{displayChallenge}</span> to establish unassailable baseline data.
                </p>
                <div className="text-[10px] font-mono text-emerald-400 flex items-center gap-1 pt-1 border-t border-slate-800">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Baseline Latency Established</span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#081018] border border-cyan-900/40 space-y-2">
                <div className="flex items-center gap-2 text-emerald-400">
                  <TrendingUp className="w-4 h-4" />
                  <span className="text-xs font-mono font-bold uppercase">ROI Hurdle Contract</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Defining the precise commercial milestone that proves economic payback before proceeding to capital investment.
                </p>
                <div className="text-[10px] font-mono text-emerald-300 font-bold flex items-center gap-1 pt-1 border-t border-slate-800">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Self-Funds Phase 1 Foundation</span>
                </div>
              </div>
            </div>

            {/* Bottom Proof Metric Banner */}
            <div className="p-3 rounded-xl bg-[#051119] border border-cyan-500/30 flex items-center justify-between text-xs font-mono text-cyan-300">
              <span>PHASE 0 DELIVERABLE: ARCHITECTURAL BLUEPRINT & ECONOMIC VALUE PROPOSITION</span>
              <span className="text-emerald-400 font-bold">100% UNANIMOUS ALIGNMENT</span>
            </div>
          </div>
        </ECIAppWindow>
      </div>
    </div>
  );
};
