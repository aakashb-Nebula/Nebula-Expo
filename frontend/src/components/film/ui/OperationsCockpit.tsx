import React from 'react';
import { Sliders, Activity, TrendingUp, ShieldCheck, CheckCircle2, Layers } from 'lucide-react';

export interface OperationsCockpitProps {
  companyName: string;
  activeProgress?: number; // 0..1
}

export const OperationsCockpit: React.FC<OperationsCockpitProps> = ({
  companyName,
  activeProgress = 0.8,
}) => {
  return (
    <div className="w-full h-full flex flex-col gap-4 overflow-hidden">
      {/* Top Telemetry KPI Ribbon */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-3 rounded-xl bg-[#060d15] border border-cyan-900/40 space-y-1">
          <div className="text-[10px] font-mono uppercase text-nebula-coolgrey">Plant Throughput</div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-bold font-mono text-cyan-300">94.8%</span>
            <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-0.5">
              <TrendingUp className="w-3 h-3" /> +14.2%
            </span>
          </div>
          <div className="text-[10px] text-nebula-slate">Continuous pour synchronised</div>
        </div>

        <div className="p-3 rounded-xl bg-[#060d15] border border-cyan-900/40 space-y-1">
          <div className="text-[10px] font-mono uppercase text-nebula-coolgrey">Scrap Defect Rate</div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-bold font-mono text-emerald-400">0.38%</span>
            <span className="text-[10px] font-mono text-emerald-400">-78% reduction</span>
          </div>
          <div className="text-[10px] text-nebula-slate">Porosity trapped before machining</div>
        </div>

        <div className="p-3 rounded-xl bg-[#060d15] border border-cyan-900/40 space-y-1">
          <div className="text-[10px] font-mono uppercase text-nebula-coolgrey">Induction Energy Efficiency</div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-bold font-mono text-cyan-300">182 kWh/t</span>
            <span className="text-[10px] font-mono text-cyan-400">-8.4% energy save</span>
          </div>
          <div className="text-[10px] text-nebula-slate">Furnace thermal dwell optimized</div>
        </div>

        <div className="p-3 rounded-xl bg-[#060d15] border border-cyan-900/40 space-y-1">
          <div className="text-[10px] font-mono uppercase text-nebula-coolgrey">On-Time Dispatch Rate</div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-bold font-mono text-emerald-300">99.4%</span>
            <span className="text-[10px] font-mono text-emerald-400">Zero bottle-neck</span>
          </div>
          <div className="text-[10px] text-nebula-slate">Automated queue prioritization</div>
        </div>
      </div>

      {/* Main Multi-Agent Collaboration Matrix */}
      <div className="flex-1 bg-[#04080c] border border-cyan-900/40 rounded-xl p-4 flex flex-col justify-between overflow-hidden relative">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-cyan-400" />
            <span className="text-xs font-mono font-bold tracking-wider text-nebula-warmgrey uppercase">
              Cross-Department Trade-Off Arbitration · {companyName}
            </span>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 border border-cyan-800 text-cyan-300">
            DYNAMIC EQUILIBRIUM ACTIVE
          </span>
        </div>

        {/* Dynamic Trade-off Sliders */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 my-auto py-2">
          {/* Channel 1: Production Velocity vs Metal Integrity */}
          <div className="p-3 rounded-xl bg-[#081018] border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-nebula-warmgrey">Pour Velocity vs Surface Finish</span>
              <span className="text-[10px] font-mono text-cyan-400">82 : 95 Balanced</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div className="bg-gradient-to-r from-cyan-500 to-emerald-400 h-full w-[88%]" />
            </div>
            <p className="text-[10px] text-nebula-coolgrey leading-tight">
              Arbitrated: Mold fill velocity capped at 0.45 m/s to prevent air entrapment while meeting shift quota.
            </p>
          </div>

          {/* Channel 2: Maintenance Predictive Window */}
          <div className="p-3 rounded-xl bg-[#081018] border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-nebula-warmgrey">Coil Wear vs Refractory Life</span>
              <span className="text-[10px] font-mono text-emerald-400">Optimal (94%)</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full w-[94%]" />
            </div>
            <p className="text-[10px] text-nebula-coolgrey leading-tight">
              Induction crucible relining scheduled seamlessly during weekend shift change with zero unplanned stoppage.
            </p>
          </div>

          {/* Channel 3: Dispatch & Assembly Queue */}
          <div className="p-3 rounded-xl bg-[#081018] border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-nebula-warmgrey">Downstream Assembly Pull</span>
              <span className="text-[10px] font-mono text-cyan-400">98% Synchronized</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div className="bg-gradient-to-r from-cyan-400 to-indigo-400 h-full w-[98%]" />
            </div>
            <p className="text-[10px] text-nebula-coolgrey leading-tight">
              Machined pump casings delivered directly to assembly testing cells in strict FIFO order.
            </p>
          </div>
        </div>

        {/* Plant-Wide Operations Status */}
        <div className="p-3 rounded-xl bg-[#061219] border border-cyan-800/40 flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-xs text-nebula-warmgrey">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>
              All 4 Operational Cells (Molding, Melting, CNC Machining, Hydrostatic Test) in full synchronization.
            </span>
          </div>
          <div className="text-[10px] font-mono text-cyan-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>FULL IMMUTABLE AUDIT LOG</span>
          </div>
        </div>
      </div>
    </div>
  );
};
