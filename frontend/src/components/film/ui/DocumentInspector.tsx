import React from 'react';
import { FileText, CheckCircle2, AlertTriangle, Crosshair, Search, ShieldCheck } from 'lucide-react';

export interface DocumentInspectorProps {
  companyName: string;
  docTitle?: string;
  partNumber?: string;
  material?: string;
  progress?: number; // 0 to 1
  defectFound?: boolean;
}

export const DocumentInspector: React.FC<DocumentInspectorProps> = ({
  companyName,
  docTitle = 'CENTRIFUGAL PUMP CASING · VOLUTE HOUSING',
  partNumber = 'DWG-AQ-5480-C2',
  material = 'Cast Iron EN-GJL-250 (IS 210 FG 260)',
  progress = 0.5,
  defectFound = true,
}) => {
  // Laser scan line y-coordinate (clamped 5% to 92%)
  const scanY = 8 + (progress * 82);

  return (
    <div className="w-full h-full flex flex-col lg:flex-row gap-4 overflow-hidden">
      {/* Left: Realistic Engineering Blueprint Viewport */}
      <div className="flex-1 bg-[#04080c] border border-cyan-900/40 rounded-xl relative overflow-hidden flex flex-col">
        {/* Document Header Info Bar */}
        <div className="h-9 bg-[#070e17] border-b border-cyan-900/30 px-3 flex items-center justify-between text-[11px] font-mono shrink-0">
          <div className="flex items-center gap-2 text-cyan-300">
            <FileText className="w-3.5 h-3.5 text-cyan-400" />
            <span className="font-bold tracking-wide">{docTitle}</span>
          </div>
          <div className="flex items-center gap-3 text-nebula-coolgrey text-[10px]">
            <span>PART: <span className="text-nebula-warmgrey">{partNumber}</span></span>
            <span>REV: <span className="text-nebula-warmgrey">04-C</span></span>
            <span>STANDARD: <span className="text-nebula-warmgrey">ISO 2768-m</span></span>
          </div>
        </div>

        {/* Blueprint Canvas Stage */}
        <div className="flex-1 relative bg-[#04070b] overflow-hidden flex items-center justify-center p-4">
          {/* Subtle Grid Backdrop */}
          <div
            className="absolute inset-0 opacity-15 pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(circle, #06b6d4 1px, transparent 1px), linear-gradient(to right, #0e1e2d 1px, transparent 1px), linear-gradient(to bottom, #0e1e2d 1px, transparent 1px)',
              backgroundSize: '24px 24px, 120px 120px, 120px 120px',
            }}
          />

          {/* SVG Vector Technical Drawing (Pump Casing Cross Section) */}
          <svg
            viewBox="0 0 600 400"
            className="w-full h-full max-h-[380px] text-cyan-500/70"
            fill="none"
            stroke="currentColor"
          >
            {/* Outer Volute Pump Housing */}
            <path
              d="M 180,200 C 180,110 260,80 340,90 C 420,100 480,160 480,230 C 480,310 400,350 310,340 C 240,330 180,270 180,200 Z"
              strokeWidth="2.5"
              className="text-cyan-400"
            />
            {/* Inner Impeller Cavity */}
            <circle cx="320" cy="210" r="75" strokeWidth="2" strokeDasharray="6 3" className="text-cyan-300/60" />
            <circle cx="320" cy="210" r="32" strokeWidth="2" className="text-cyan-400" />
            <circle cx="320" cy="210" r="14" strokeWidth="1.5" className="text-cyan-400 fill-cyan-950/40" />

            {/* Suction Flange (Left) */}
            <rect x="80" y="160" width="100" height="80" strokeWidth="2" className="text-cyan-500/80" />
            <rect x="65" y="145" width="20" height="110" strokeWidth="2" rx="2" className="text-cyan-400" />
            {/* Flange bolt holes */}
            <circle cx="75" cy="165" r="4.5" strokeWidth="1.5" className="text-amber-400/90 fill-amber-950/30" />
            <circle cx="75" cy="235" r="4.5" strokeWidth="1.5" className="text-emerald-400/90 fill-emerald-950/30" />

            {/* Discharge Flange (Top Neck) */}
            <path d="M 380,95 L 380,35 L 440,35 L 440,125" strokeWidth="2" className="text-cyan-500/80" />
            <rect x="365" y="20" width="90" height="18" strokeWidth="2" rx="2" className="text-cyan-400" />
            <circle cx="385" cy="29" r="4.5" strokeWidth="1.5" className="text-emerald-400/90" />
            <circle cx="435" cy="29" r="4.5" strokeWidth="1.5" className="text-emerald-400/90" />

            {/* Dimension Extension Lines */}
            <line x1="65" y1="270" x2="180" y2="270" strokeWidth="1" strokeDasharray="3 3" className="text-nebula-slate" />
            <line x1="65" y1="265" x2="65" y2="275" strokeWidth="1" className="text-nebula-slate" />
            <line x1="180" y1="265" x2="180" y2="275" strokeWidth="1" className="text-nebula-slate" />
            <text x="122" y="285" fill="#94a3b8" fontSize="10" fontFamily="monospace" textAnchor="middle">
              115.00 ± 0.15
            </text>

            <line x1="495" y1="90" x2="495" y2="340" strokeWidth="1" strokeDasharray="3 3" className="text-nebula-slate" />
            <text x="525" y="220" fill="#94a3b8" fontSize="10" fontFamily="monospace" textAnchor="middle">
              Ø 250 H7
            </text>

            {/* Defect Callout Coordinate Marker: Volute Defect Zone */}
            {progress > 0.35 && defectFound && (
              <g className="animate-pulse">
                <circle cx="425" cy="185" r="16" strokeWidth="1.5" className="text-rose-400" strokeDasharray="4 2" />
                <circle cx="425" cy="185" r="4" fill="#f43f5e" />
                {/* Connecting Callout Line to HUD */}
                <polyline points="425,185 460,150 540,150" strokeWidth="1.5" className="text-rose-400" />
                <text x="465" y="142" fill="#fda4af" fontSize="9" fontFamily="monospace" fontWeight="bold">
                  POROSITY VOID [0.42mm]
                </text>
              </g>
            )}

            {/* Flange Datum Marker */}
            {progress > 0.15 && (
              <g>
                <circle cx="75" cy="165" r="9" strokeWidth="1.2" className="text-emerald-400" />
                <polyline points="75,165 110,120 180,120" strokeWidth="1.2" className="text-emerald-400" />
                <text x="115" y="112" fill="#6ee7b7" fontSize="9" fontFamily="monospace" fontWeight="bold">
                  DATUM A · PASSED (±0.01mm)
                </text>
              </g>
            )}
          </svg>

          {/* Sweeping Laser Scanner Line */}
          <div
            className="absolute left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-cyan-400 to-transparent pointer-events-none transition-all duration-75 shadow-lg shadow-cyan-400/80"
            style={{ top: `${scanY}%` }}
          >
            <div className="absolute right-4 -top-3.5 px-2 py-0.5 rounded bg-cyan-950/90 border border-cyan-400 text-[9px] font-mono text-cyan-300">
              SCANNER LINE · Y: {Math.round(scanY * 10)} µm
            </div>
          </div>
        </div>

        {/* Blueprint Title Block (Bottom-Right Standard Box) */}
        <div className="absolute bottom-2 right-2 bg-[#09121a]/90 border border-cyan-800/40 rounded p-2 text-[10px] font-mono space-y-0.5 pointer-events-none">
          <div className="text-cyan-400 font-bold">{companyName} FOUNDRY & HYDRAULICS</div>
          <div className="text-nebula-coolgrey">MATERIAL: {material}</div>
          <div className="text-nebula-slate">TOLERANCE: DIN EN ISO 8062-3 CT8</div>
        </div>
      </div>

      {/* Right: Inspection Callouts & Semantic Extraction Cards */}
      <div className="w-full lg:w-72 bg-[#060a0f] border border-slate-800/80 rounded-xl p-3 flex flex-col justify-between shrink-0 space-y-3">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-mono font-bold tracking-wider text-nebula-warmgrey uppercase">
              Semantic Inspection
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 border border-cyan-800 text-cyan-400">
              ECI VISION 4.2
            </span>
          </div>

          {/* Callout 1: Flange Bore Alignment */}
          <div className="p-2.5 rounded-lg bg-[#081018] border border-emerald-500/30 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-nebula-warmgrey">Suction Flange Datum</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400">
                <CheckCircle2 className="w-3 h-3" /> PASSED
              </span>
            </div>
            <p className="text-[11px] text-nebula-coolgrey leading-tight">
              Machined face flatness verified at 0.012mm deviation. Within tolerance limit (±0.02mm).
            </p>
            <div className="text-[10px] font-mono text-cyan-400/80 pt-0.5">
              Confidence: 99.4% · ISO 2768-m
            </div>
          </div>

          {/* Callout 2: Volute Casing Porosity */}
          <div className="p-2.5 rounded-lg bg-[#140b0e] border border-rose-500/40 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-rose-300">Volute Wall Porosity</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-rose-400 bg-rose-950/60 px-1.5 py-0.5 rounded">
                <AlertTriangle className="w-3 h-3" /> FLAGGED
              </span>
            </div>
            <p className="text-[11px] text-nebula-warmgrey leading-tight">
              0.42mm micro-void anomaly detected in high-pressure quadrant. Recommend mold chill re-distribution.
            </p>
            <div className="text-[10px] font-mono text-rose-400/90 pt-0.5">
              Confidence: 98.4% · DIN EN 1561
            </div>
          </div>

          {/* Callout 3: Bolt Hole Center Diameter */}
          <div className="p-2.5 rounded-lg bg-[#081018] border border-slate-800 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-nebula-warmgrey">PCD Bolt Circle (8x Ø18)</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400">
                <CheckCircle2 className="w-3 h-3" /> VERIFIED
              </span>
            </div>
            <p className="text-[11px] text-nebula-coolgrey leading-tight">
              Bolt pitch spacing 45.02° nominal. Symmetrical load transfer confirmed.
            </p>
          </div>
        </div>

        {/* Bottom Verdict Summary Badge */}
        <div className="p-2.5 rounded-lg bg-cyan-950/40 border border-cyan-500/30 text-center space-y-1">
          <div className="flex items-center justify-center gap-1.5 text-xs font-mono font-bold text-cyan-300">
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
            <span>ECI VERDICT: 1 ANOMALY ISOLATED</span>
          </div>
          <p className="text-[10px] text-nebula-coolgrey">
            Automated work order routed to Quality Metallurgist for sign-off.
          </p>
        </div>
      </div>
    </div>
  );
};
