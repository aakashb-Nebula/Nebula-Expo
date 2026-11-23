import React from 'react';
import { AlertCircle, Clock, FileWarning, Layers } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';

export const Scene04_FrictionConsequence: React.FC<SceneProps> = ({
  progress,
  companyName,
  theme,
  storyline,
}) => {
  const camera = getCameraTransform(progress, 'focus_left');
  const cardAlpha = tw(progress, 0.05, 0.25, E.outCubic);

  const rawPoints =
    theme?.painPoint?.frictionPoints ||
    storyline?.central_challenge?.friction_points || [
      'Unsynchronized manual triage between upstream operations and downstream queues',
      'Fragmented operational visibility delaying real-time corrective interventions',
      'Unanticipated variances introducing staging delays across execution workflows',
    ];

  const defaultTitles = [
    'Compounding Variance & Staging Latency',
    'Downstream Synchronization Delays',
    'Manual Triage & Unindexed Logs',
  ];

  const defaultMetrics = [
    'Throughput Friction',
    'Workflow Stoppage',
    'Decision Latency',
  ];

  const icons = [FileWarning, Clock, Layers];

  const frictions = rawPoints.slice(0, 3).map((desc: string, idx: number) => ({
    title: defaultTitles[idx] || `Friction Point 0${idx + 1}`,
    desc,
    metric: defaultMetrics[idx] || 'Operational Variance',
    icon: icons[idx] || Layers,
  }));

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
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-950/70 border border-rose-500/40 text-rose-300 text-xs font-mono tracking-widest uppercase">
            <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
            <span>OPERATIONAL CONSEQUENCE</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
            The Cost of Fragmented Visibility
          </h2>
          <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Without unified contextual intelligence, isolated operational friction cascades into compounding delays across {companyName}'s operating units.
          </p>
        </div>

        {/* 3 Impact Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          {frictions.map((f: any, idx: number) => {
            const Icon = f.icon;
            return (
              <div
                key={idx}
                className="p-4 rounded-xl bg-[#120a0d]/90 border border-rose-900/40 shadow-xl space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 rounded-lg bg-rose-950/70 border border-rose-700/50 flex items-center justify-center text-rose-400">
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-[10px] font-mono text-rose-400 bg-rose-950/60 px-2 py-0.5 rounded border border-rose-800/40">
                    CONSEQUENCE 0{idx + 1}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-white tracking-tight">{f.title}</h3>
                <p className="text-xs text-slate-300 leading-relaxed min-h-[48px]">{f.desc}</p>
                <div className="pt-2 border-t border-rose-950/80 flex items-center justify-between text-[11px] font-mono text-rose-300">
                  <span>Impact Domain:</span>
                  <span className="font-bold">{f.metric}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Takeaway */}
        <div className="text-center pt-2">
          <p className="text-xs sm:text-sm font-mono text-slate-400">
            ECI changes this: connecting frontline teams, operations, and data into one continuous flow.
          </p>
        </div>
      </div>
    </div>
  );
};
