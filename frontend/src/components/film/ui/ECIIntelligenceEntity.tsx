import React from 'react';
import { Sparkles, ShieldCheck, Cpu, Terminal, Eye, Network } from 'lucide-react';
import { tw, E } from '../core/cameraMath';

export interface ECIIntelligenceEntityProps {
  progress: number; // 0..1
  companyName: string;
  archetype?: string;
  challengeTitle?: string;
}

export const ECIIntelligenceEntity: React.FC<ECIIntelligenceEntityProps> = ({
  progress,
  companyName,
  archetype = 'foundry_manufacturing',
  challengeTitle = 'Operational Latency & Knowledge Fragmentation',
}) => {
  // Phase 1: Emergence & Articulation (0.00 -> 0.35)
  // Phase 2: Active Scanning & Contextual Telemetry (0.35 -> 0.70)
  // Phase 3: Workbench Transformation & Unfolding (0.70 -> 1.00)

  const emergence = tw(progress, 0.05, 0.3, E.outCubic);
  const scanIntensity = tw(progress, 0.3, 0.35, E.ioQuad);
  const rotationAngle = (progress * 360).toFixed(1);
  const pulseScale = 1 + Math.sin(progress * Math.PI * 4) * 0.03;
  const laserAngle = Math.sin(progress * Math.PI * 6) * 35;

  const archetypeLabel =
    archetype === 'foundry_manufacturing'
      ? 'High-Precision Metallurgy & Pump Engineering'
      : archetype === 'it_cloud'
      ? 'Enterprise Cloud, SAP S/4HANA & SaaS Infrastructure'
      : archetype === 'mining_heavy'
      ? 'Heavy Extraction & HEMM Fleet Telemetry'
      : archetype === 'healthcare'
      ? 'Clinical Knowledge & Healthcare Diagnostics'
      : 'Enterprise Multi-System Architecture';

  return (
    <div className="w-full h-full flex flex-col items-center justify-center relative select-none overflow-hidden">
      {/* Background Volumetric Beam */}
      <div
        className="absolute inset-0 pointer-events-none opacity-40"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(6,182,212,0.22) 0%, rgba(13,148,136,0.12) 35%, transparent 70%)',
        }}
      />

      {/* Cybernetic Entity SVG Visualizer */}
      <div
        className="relative z-10 w-full max-w-2xl flex flex-col items-center justify-center transition-transform duration-300"
        style={{
          opacity: emergence,
          transform: `scale(${(emergence * pulseScale).toFixed(3)})`,
        }}
      >
        <div className="relative w-72 h-72 sm:w-88 sm:h-88 flex items-center justify-center">
          {/* External Orbital Armor Rings */}
          <svg viewBox="0 0 400 400" className="w-full h-full" fill="none">
            <defs>
              <linearGradient id="armorGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.9" />
                <stop offset="50%" stopColor="#0891b2" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#0284c7" stopOpacity="0.8" />
              </linearGradient>

              <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#22d3ee" stopOpacity="1" />
                <stop offset="40%" stopColor="#06b6d4" stopOpacity="0.6" />
                <stop offset="80%" stopColor="#083344" stopOpacity="0.2" />
                <stop offset="100%" stopColor="transparent" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Outer Gimbal Ring */}
            <circle
              cx="200"
              cy="200"
              r="170"
              stroke="#0f344c"
              strokeWidth="2"
              strokeDasharray="16 8"
            />
            <circle
              cx="200"
              cy="200"
              r="150"
              stroke="url(#armorGrad)"
              strokeWidth="2.5"
              strokeDasharray="40 15 10 15"
              transform={`rotate(${rotationAngle} 200 200)`}
            />

            {/* Articulated Titanium Armor Segments */}
            <g transform={`rotate(${-rotationAngle * 0.7} 200 200)`}>
              <path
                d="M 110,90 A 130 130 0 0 1 290,90 L 270,110 A 105 105 0 0 0 130,110 Z"
                fill="#0c2333"
                stroke="#06b6d4"
                strokeWidth="1.5"
              />
              <path
                d="M 290,310 A 130 130 0 0 1 110,310 L 130,290 A 105 105 0 0 0 270,290 Z"
                fill="#0c2333"
                stroke="#06b6d4"
                strokeWidth="1.5"
              />
            </g>

            {/* Precision Inner Chassis & Refractive Crystal Core */}
            <circle cx="200" cy="200" r="85" fill="#04111d" stroke="#0284c7" strokeWidth="2" />
            <circle cx="200" cy="200" r="70" fill="url(#coreGlow)" />

            {/* Central Ocular / Optical Aperture */}
            <circle cx="200" cy="200" r="38" fill="#030a10" stroke="#22d3ee" strokeWidth="2.5" />
            <circle cx="200" cy="200" r="24" fill="#082f49" stroke="#38bdf8" strokeWidth="1.5" />
            <circle cx="200" cy="200" r="10" fill="#22d3ee" className="animate-pulse" />

            {/* Optical Crosshair Reticle */}
            <line x1="200" y1="150" x2="200" y2="185" stroke="#38bdf8" strokeWidth="1.5" />
            <line x1="200" y1="215" x2="200" y2="250" stroke="#38bdf8" strokeWidth="1.5" />
            <line x1="150" y1="200" x2="185" y2="200" stroke="#38bdf8" strokeWidth="1.5" />
            <line x1="215" y1="200" x2="250" y2="200" stroke="#38bdf8" strokeWidth="1.5" />

            {/* Dual Sweeping Laser Scanning Beams */}
            {progress > 0.3 && (
              <g transform={`rotate(${laserAngle} 200 200)`} opacity={scanIntensity}>
                <polygon
                  points="200,200 120,380 280,380"
                  fill="url(#coreGlow)"
                  opacity="0.25"
                />
                <line x1="200" y1="200" x2="200" y2="390" stroke="#22d3ee" strokeWidth="2" />
                <circle cx="200" cy="385" r="5" fill="#38bdf8" />
              </g>
            )}

            {/* Neural Telemetry Nodes branching outward */}
            <g opacity={emergence}>
              <line x1="50" y1="200" x2="115" y2="200" stroke="#0891b2" strokeWidth="1" strokeDasharray="3 3" />
              <line x1="350" y1="200" x2="285" y2="200" stroke="#0891b2" strokeWidth="1" strokeDasharray="3 3" />
              <circle cx="50" cy="200" r="4" fill="#06b6d4" />
              <circle cx="350" cy="200" r="4" fill="#06b6d4" />
            </g>
          </svg>

          {/* Holographic Center Label */}
          <div className="absolute -bottom-6 px-3 py-1 rounded-full bg-[#071320]/90 border border-cyan-500/50 text-[10px] font-mono text-cyan-300 shadow-lg flex items-center gap-2">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <span>ECI COGNITIVE ENTITY · ONLINE</span>
          </div>
        </div>

        {/* Dynamic Contextual Telemetry Feed */}
        <div className="mt-8 space-y-3 text-center max-w-xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 text-xs font-mono tracking-widest uppercase">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span>CONTEXTUAL INTELLIGENCE EMERGES</span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
            Scanning {companyName}'s Operational World
          </h2>

          <p className="text-xs sm:text-sm text-nebula-warmgrey max-w-lg mx-auto leading-relaxed">
            The ECI intelligence entity scans across {archetypeLabel}, binding fragmented documentation, equipment logs, and production workflows into a single cohesive workbench.
          </p>

          {/* Live Scanning Status Badges */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2 text-[11px] font-mono">
            <span className="px-2.5 py-1 rounded-lg bg-[#071420] border border-cyan-800 text-cyan-300 flex items-center gap-1.5">
              <Network className="w-3 h-3 text-cyan-400" />
              <span>Target: {companyName}</span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#071420] border border-cyan-800 text-cyan-300 flex items-center gap-1.5">
              <Eye className="w-3 h-3 text-cyan-400" />
              <span>Challenge: {challengeTitle.slice(0, 32)}...</span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 font-bold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Human Authority Preserved</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

