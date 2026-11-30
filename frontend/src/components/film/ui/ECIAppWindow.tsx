import React from 'react';
import {
  Search,
  Cpu,
  Database,
  Network,
  Bot,
  Workflow,
  Sliders,
  ShieldCheck,
  Terminal,
  Activity,
  Layers,
  Sparkles,
} from 'lucide-react';

export interface ECIAppWindowProps {
  companyName: string;
  activeModuleTitle: string;
  activePhase?: number | null;
  children: React.ReactNode;
  systemStatusText?: string;
  className?: string;
}

export const ECIAppWindow: React.FC<ECIAppWindowProps> = ({
  companyName,
  activeModuleTitle,
  activePhase = null,
  children,
  systemStatusText = 'SYSTEM OPTIMAL · ZERO FAULT',
  className = '',
}) => {
  const navItems = [
    { phase: 0, label: 'Diagnostic', icon: Layers },
    { phase: 1, label: 'Foundation', icon: Database },
    { phase: 2, label: 'Knowledge', icon: Network },
    { phase: 3, label: 'Assistants', icon: Bot },
    { phase: 4, label: 'Agents', icon: Workflow },
    { phase: 5, label: 'Operations', icon: Sliders },
    { phase: 6, label: 'Digital Twin', icon: Activity },
  ];

  return (
    <div
      className={`w-full h-full max-w-[1720px] max-h-[880px] bg-[#070b10] border border-cyan-500/25 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-nebula-warmgrey select-none ${className}`}
      style={{
        boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.9), 0 0 40px -10px rgba(6, 182, 212, 0.12)',
      }}
    >
      {/* Top Application Title Bar */}
      <div className="h-11 bg-[#0b1219] border-b border-cyan-900/30 px-4 flex items-center justify-between z-30 shrink-0">
        {/* Left: Window Controls & Breadcrumbs */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
            <div className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
          </div>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono font-bold tracking-wider text-cyan-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              ECI WORKBENCH
            </span>
            <span className="text-nebula-slate">/</span>
            <span className="font-semibold text-nebula-warmgrey">{companyName}</span>
            <span className="text-nebula-slate">/</span>
            <span className="text-nebula-coolgrey font-mono text-[11px]">{activeModuleTitle}</span>
          </div>
        </div>

        {/* Center: Global Omnisearch Bar */}
        <div className="hidden md:flex items-center gap-2 bg-[#060a0e] border border-slate-800/80 rounded-lg px-3 py-1 w-96 text-xs text-nebula-coolgrey">
          <Search className="w-3.5 h-3.5 text-cyan-500/70" />
          <span className="flex-1 truncate">Search CAD specs, SAP work orders, telemetry...</span>
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-800/80 text-nebula-coolgrey rounded border border-slate-700">
            ⌘K
          </kbd>
        </div>

        {/* Right: Environment Status & Operator Avatar */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/50 border border-emerald-500/30 text-[10px] font-mono text-emerald-400">
            <div className="w-1.5 h-1.5 rounded-full bg-nebula-sage animate-pulse" />
            <span>PROD · CLUSTER 01</span>
          </div>

          <div className="flex items-center gap-2 pl-2 border-l border-slate-800">
            <div className="w-6 h-6 rounded-full bg-cyan-950 border border-cyan-500/40 flex items-center justify-center text-[10px] font-bold text-cyan-300">
              EC
            </div>
            <span className="text-xs text-nebula-coolgrey hidden sm:inline">Lead Ops Eng</span>
          </div>
        </div>
      </div>

      {/* Main App Workspace: Left Navigation + Center Viewport */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebar */}
        <div className="w-48 bg-[#090e15] border-r border-slate-800/60 p-3 flex flex-col justify-between shrink-0 hidden md:flex">
          {/* Module Links */}
          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase tracking-widest text-nebula-slate px-2 py-1">
              Modules
            </div>

            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activePhase === item.phase;
              return (
                <div
                  key={item.phase}
                  className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-semibold shadow-sm'
                      : 'text-nebula-coolgrey hover:text-nebula-warmgrey hover:bg-slate-800/40'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-cyan-400' : 'text-nebula-slate'}`} />
                  <span className="truncate">
                    P{item.phase} · {item.label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Bottom Integrated Systems Status */}
          <div className="border-t border-slate-800/80 pt-3 space-y-2">
            <div className="text-[10px] font-mono uppercase tracking-wider text-nebula-slate px-1">
              Data Feeds
            </div>
            <div className="space-y-1 text-[11px] font-mono">
              <div className="flex items-center justify-between px-2 py-1 rounded bg-[#060a0f] border border-slate-800/70 text-nebula-warmgrey">
                <span className="truncate">SAP S/4HANA</span>
                <span className="w-1.5 h-1.5 rounded-full bg-nebula-sage" />
              </div>
              <div className="flex items-center justify-between px-2 py-1 rounded bg-[#060a0f] border border-slate-800/70 text-nebula-warmgrey">
                <span className="truncate">SCADA OPC-UA</span>
                <span className="w-1.5 h-1.5 rounded-full bg-nebula-sage" />
              </div>
              <div className="flex items-center justify-between px-2 py-1 rounded bg-[#060a0f] border border-slate-800/70 text-nebula-warmgrey">
                <span className="truncate">AutoCAD / Vault</span>
                <span className="w-1.5 h-1.5 rounded-full bg-nebula-sage" />
              </div>
            </div>
          </div>
        </div>

        {/* Center Workspace Viewport */}
        <div className="flex-1 bg-[#06090e] flex flex-col relative overflow-hidden">
          {/* Dynamic Module Content */}
          <div className="flex-1 overflow-hidden relative p-4">{children}</div>

          {/* Bottom Sub-bar / Telemetry Status */}
          <div className="h-7 bg-[#080d13] border-t border-slate-800/60 px-4 flex items-center justify-between text-[11px] font-mono text-nebula-coolgrey shrink-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
              <span className="text-cyan-300 font-semibold">{systemStatusText}</span>
            </div>
            <div className="flex items-center gap-4 text-[10px] text-nebula-slate">
              <span>LATENCY: 14ms</span>
              <span>PARAGRAPH CITATIONS: VERIFIED</span>
              <span>HUMAN GOVERNANCE: ENFORCED</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
