import React from 'react';
import { Activity, Cpu, Layers, Workflow, CheckCircle2 } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';

export const Scene02_OperationalWorld: React.FC<SceneProps> = ({
  progress,
  companyName,
  theme,
  storyline,
}) => {
  const camera = getCameraTransform(progress, 'isometric_tilt');
  const cardAlpha = tw(progress, 0.08, 0.3, E.outCubic);

  const cells = theme?.operationalCells || [
    { stage: 'STAGE 01', name: 'Precision Engineering & Tooling', metric: '±0.02mm Tolerances', status: 'Optimal' },
    { stage: 'STAGE 02', name: 'Automated Assembly Workcells', metric: 'Continuous Cycle Execution', status: 'Continuous' },
    { stage: 'STAGE 03', name: 'Automated Quality Inspection', metric: '100% Parameter Verified', status: 'Synchronized' },
    { stage: 'STAGE 04', name: 'Packaging & Warehouse Logistics', metric: 'Dynamic ERP Dispatch', status: 'Active' },
  ];

  const headline = `Inside ${companyName}'s Operational Ecosystem`;
  const contextDesc =
    storyline?.company_context?.operational_baseline ||
    `Across core operations, workflows run in continuous enterprise synchronization with high-precision execution.`;

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center relative p-8 select-none overflow-hidden"
      style={camera}
    >
      {/* Background Volumetric Glow */}
      <div
        className="absolute inset-0 opacity-40 pointer-events-none"
        style={{
          background:
            theme?.atmosphere?.vignetteGlow ||
            'radial-gradient(ellipse at center, rgba(10,35,50,0.4) 0%, rgba(3,6,9,0.95) 100%)',
        }}
      />

      {/* Main Container */}
      <div
        className="relative z-10 max-w-5xl w-full space-y-6"
        style={{ opacity: cardAlpha }}
      >
        <div className="text-center space-y-2">
          <div
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-mono tracking-widest uppercase ${
              theme?.palette?.badgeBg || 'bg-cyan-950/60'
            } ${theme?.palette?.border || 'border-cyan-500/30'} ${
              theme?.palette?.badgeText || 'text-cyan-300'
            }`}
          >
            <Workflow className="w-3.5 h-3.5" style={{ color: theme?.palette?.primary || '#22d3ee' }} />
            <span>OPERATIONAL ARCHITECTURE · THE BUSINESS IN MOTION</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
            {headline}
          </h2>
          <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed">
            {contextDesc}
          </p>
        </div>

        {/* 4 Connected Operational Workstations */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4">
          {cells.map((cell, idx) => (
            <div
              key={idx}
              className={`p-4 rounded-xl border shadow-xl space-y-2 relative overflow-hidden bg-[#070e17]/90 ${
                theme?.palette?.border || 'border-cyan-900/40'
              } ${theme?.palette?.borderHover || 'hover:border-cyan-400/60'} transition-all`}
            >
              <div
                className="flex items-center justify-between text-[11px] font-mono"
                style={{ color: theme?.palette?.primary || '#22d3ee' }}
              >
                <span>{cell.stage}</span>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              </div>
              <div className="text-sm font-bold text-white tracking-tight line-clamp-2">
                {cell.name}
              </div>
              <div className="text-xs font-mono text-slate-300">{cell.metric}</div>
              <div className="pt-2 border-t border-slate-800 text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                <span>{cell.status}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Real-time Integrated Systems Banner */}
        <div className="p-3.5 rounded-xl bg-[#04080c]/80 border border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
          <div className="flex items-center gap-2" style={{ color: theme?.palette?.primary || '#22d3ee' }}>
            <Cpu className="w-4 h-4" />
            <span>Telemetry: Connected Enterprise Architecture Active</span>
          </div>
          <div className="flex items-center gap-2 text-emerald-400">
            <Activity className="w-3.5 h-3.5" />
            <span>Synchronization: Continuous 60 FPS</span>
          </div>
        </div>
      </div>
    </div>
  );
};
