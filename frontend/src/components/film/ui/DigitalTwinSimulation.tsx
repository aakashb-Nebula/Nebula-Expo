import React from 'react';
import { Activity, Sparkles, ShieldCheck, Play, CheckCircle2, Cpu } from 'lucide-react';

export interface DigitalTwinSimulationProps {
  companyName: string;
  activeProgress?: number; // 0..1
}

export const DigitalTwinSimulation: React.FC<DigitalTwinSimulationProps> = ({
  companyName,
  activeProgress = 0.8,
}) => {
  return (
    <div className="w-full h-full flex flex-col lg:flex-row gap-4 overflow-hidden">
      {/* Left: 3D Holographic Wireframe Simulation Stage */}
      <div className="flex-1 bg-[#04080c] border border-cyan-900/40 rounded-xl relative overflow-hidden flex flex-col">
        {/* Stage Header */}
        <div className="h-9 bg-[#070e17] border-b border-cyan-900/30 px-3 flex items-center justify-between text-[11px] font-mono shrink-0">
          <div className="flex items-center gap-2 text-cyan-300">
            <Activity className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
            <span className="font-bold tracking-wide">
              PHYSICS-GROUNDED DIGITAL TWIN · {companyName.toUpperCase()}
            </span>
          </div>
          <div className="flex items-center gap-3 text-nebula-coolgrey text-[10px]">
            <span>10,000 MONTE CARLO RUNS</span>
            <span className="text-emerald-400">PHYSICAL RISK: 0.00%</span>
          </div>
        </div>

        {/* 3D Wireframe Canvas */}
        <div className="flex-1 relative bg-[#03060a] overflow-hidden flex items-center justify-center p-4">
          {/* Holographic Concentric Depth Grid */}
          <div
            className="absolute inset-0 opacity-20 pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(circle, #38bdf8 1px, transparent 1px), linear-gradient(0deg, rgba(6,182,212,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(6,182,212,0.1) 1px, transparent 1px)',
              backgroundSize: '32px 32px, 64px 64px, 64px 64px',
            }}
          />

          {/* SVG 3D Isometric Wireframe of Pump Casing Under Thermal Stress */}
          <svg viewBox="0 0 600 360" className="w-full h-full max-h-[340px]" fill="none">
            {/* Perspective Foundation Base Ring */}
            <ellipse cx="300" cy="270" rx="210" ry="60" stroke="#0e334a" strokeWidth="2" />
            <ellipse cx="300" cy="270" rx="140" ry="40" stroke="#155e75" strokeWidth="1.5" strokeDasharray="5 3" />

            {/* Volute Isometric Ribs & Wireframe Lines */}
            <g stroke="#06b6d4" strokeWidth="1.2" opacity="0.85">
              {/* Outer Volute Curved Contour Ribs */}
              <path d="M 120,240 C 130,150 200,90 300,90 C 400,90 480,160 480,240" strokeWidth="2" />
              <path d="M 150,250 C 160,170 220,120 300,120 C 380,120 450,180 450,250" strokeDasharray="4 2" />
              <path d="M 190,260 C 200,195 240,155 300,155 C 360,155 410,200 410,260" strokeWidth="1.5" />

              {/* Vertical Cross Ribs */}
              <line x1="200" y1="135" x2="200" y2="260" stroke="#0891b2" />
              <line x1="250" y1="105" x2="250" y2="268" stroke="#0891b2" />
              <line x1="300" y1="90" x2="300" y2="270" stroke="#22d3ee" strokeWidth="2" />
              <line x1="350" y1="105" x2="350" y2="268" stroke="#0891b2" />
              <line x1="400" y1="135" x2="400" y2="260" stroke="#0891b2" />

              {/* Central Impeller Hub in 3D */}
              <ellipse cx="300" cy="210" rx="55" ry="24" stroke="#38bdf8" strokeWidth="2" />
              <ellipse cx="300" cy="180" rx="35" ry="15" stroke="#38bdf8" strokeWidth="1.5" />
              <line x1="265" y1="180" x2="265" y2="210" stroke="#38bdf8" />
              <line x1="335" y1="180" x2="335" y2="210" stroke="#38bdf8" />
            </g>

            {/* Thermal Simulation Heatmap Gradient / Particle Nodes */}
            <g>
              {/* High thermal zone (Pouring Spout / Top Neck) */}
              <circle cx="300" cy="90" r="14" fill="rgba(244,63,94,0.3)" />
              <circle cx="300" cy="90" r="6" fill="#f43f5e" />
              <text x="320" y="86" fill="#fda4af" fontSize="9" fontFamily="monospace">
                1382°C [OPTIMAL]
              </text>

              {/* Cool Volute Rim */}
              <circle cx="160" cy="220" r="10" fill="rgba(16,185,129,0.3)" />
              <circle cx="160" cy="220" r="4" fill="#10b981" />
              <text x="90" y="215" fill="#6ee7b7" fontSize="9" fontFamily="monospace">
                1140°C DWELL
              </text>

              {/* Former Porosity Defect Hotspot (Now Normalized via Twin) */}
              <circle cx="430" cy="210" r="12" fill="rgba(6,182,212,0.3)" />
              <circle cx="430" cy="210" r="5" fill="#06b6d4" />
              <text x="448" y="206" fill="#7dd3fc" fontSize="9" fontFamily="monospace" fontWeight="bold">
                THERMAL SINK RESOLVED
              </text>
            </g>

            {/* Sweep Angle HUD Overlay */}
            <path
              d="M 110,70 L 130,70 L 140,80"
              stroke="#06b6d4"
              strokeWidth="1.5"
              fill="none"
            />
            <text x="145" y="75" fill="#38bdf8" fontSize="10" fontFamily="monospace">
              ROTATIONAL AXIS: 34.2°
            </text>
          </svg>

          {/* Holographic HUD Badge */}
          <div className="absolute top-3 right-3 bg-[#071320]/80 border border-cyan-500/40 rounded-lg p-2 text-[10px] font-mono space-y-1">
            <div className="text-cyan-300 font-bold flex items-center gap-1">
              <Cpu className="w-3 h-3 text-cyan-400" />
              <span>SIMULATION ENGINE: FEA-CFD ACTIVE</span>
            </div>
            <div className="text-nebula-coolgrey">Convergence Rate: 99.98%</div>
            <div className="text-emerald-400">Zero Physical Machine Wear</div>
          </div>
        </div>
      </div>

      {/* Right: Comparative Scenario Cards */}
      <div className="w-full lg:w-80 bg-[#060a0f] border border-slate-800/80 rounded-xl p-3.5 flex flex-col justify-between shrink-0 space-y-3">
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-mono font-bold tracking-wider text-nebula-warmgrey uppercase">
              Scenario Modeling
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 border border-cyan-800 text-cyan-300">
              EXPLORE WHAT-IFS
            </span>
          </div>

          {/* Scenario A: Baseline */}
          <div className="p-3 rounded-lg bg-[#0e0c0c] border border-slate-800 space-y-1 opacity-70">
            <div className="flex items-center justify-between text-xs text-nebula-coolgrey">
              <span className="font-semibold">Scenario A: Empirical Trial</span>
              <span className="text-[10px] font-mono">Baseline</span>
            </div>
            <p className="text-[11px] text-nebula-coolgrey">
              Manual parameter adjustments on live production line.
            </p>
            <div className="text-[10px] font-mono text-rose-400">
              Risk: 3.2% scrap spike during tuning trial
            </div>
          </div>

          {/* Scenario B: ECI Digital Twin Optimized */}
          <div className="p-3 rounded-lg bg-[#07151e] border border-cyan-500/40 space-y-2 shadow-lg">
            <div className="flex items-center justify-between text-xs text-cyan-300">
              <span className="font-bold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                Scenario B: ECI Optimized
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800">
                RECOMMENDED
              </span>
            </div>
            <p className="text-[11px] text-nebula-warmgrey leading-snug">
              Preheat dwell + 14% inductive ramp simulated across 10,000 thermal cycles prior to line deployment.
            </p>
            <div className="space-y-1 pt-1 border-t border-cyan-900/40 text-[10px] font-mono">
              <div className="flex justify-between text-emerald-400">
                <span>Porosity Void Probability:</span>
                <span className="font-bold">0.08% (-96%)</span>
              </div>
              <div className="flex justify-between text-cyan-300">
                <span>Throughput Delta:</span>
                <span className="font-bold">+14.2%</span>
              </div>
              <div className="flex justify-between text-nebula-coolgrey">
                <span>Physical Scrap Cost:</span>
                <span className="font-bold text-emerald-400">INR 0.00 (Zero)</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Call to Action */}
        <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-center space-y-1">
          <div className="flex items-center justify-center gap-1.5 text-xs font-mono font-bold text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>SAFE DEPLOYMENT CONFIRMED</span>
          </div>
          <p className="text-[10px] text-nebula-coolgrey">
            Parameters vetted virtually before touching physical foundry controls.
          </p>
        </div>
      </div>
    </div>
  );
};
