import React from 'react';
import {
  Bot,
  User,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  ArrowRight,
  Sliders,
  CheckCircle2,
  FileText,
} from 'lucide-react';

export interface AssistantCopilotProps {
  companyName: string;
  technicianRole?: string;
  queryText?: string;
  activeProgress?: number; // 0..1
}

export const AssistantCopilot: React.FC<AssistantCopilotProps> = ({
  companyName,
  technicianRole = 'Frontline Foundry Supervisor',
  queryText = 'Line 4 Induction Furnace: Volute casting pouring temp measured at 1342°C. Risk of surface chill and shrinkage porosity. What corrective protocol applies?',
  activeProgress = 0.8,
}) => {
  return (
    <div className="w-full h-full flex flex-col md:flex-row gap-4 overflow-hidden">
      {/* Left Chat Thread Viewport */}
      <div className="flex-1 bg-[#04080c] border border-cyan-900/40 rounded-xl p-4 flex flex-col justify-between overflow-hidden relative">
        <div className="space-y-4 overflow-y-auto pr-1">
          {/* User / Technician Message */}
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
              <User className="w-4 h-4 text-nebula-warmgrey" />
            </div>
            <div className="flex-1 bg-[#081018] border border-slate-800 rounded-2xl rounded-tl-sm p-3.5 space-y-1.5 shadow-md">
              <div className="flex items-center justify-between text-[11px] font-mono text-nebula-coolgrey">
                <span className="font-semibold text-nebula-warmgrey">{technicianRole}</span>
                <span>10:42 AM · TABLET TERMINAL #04</span>
              </div>
              <p className="text-xs sm:text-sm text-nebula-warmgrey leading-relaxed font-sans">{queryText}</p>
            </div>
          </div>

          {/* ECI Copilot Response */}
          {activeProgress > 0.2 && (
            <div className="flex items-start gap-3 animate-fadeIn">
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-cyan-600 to-teal-400 flex items-center justify-center shrink-0 shadow-lg shadow-cyan-500/30">
                <Bot className="w-4 h-4 text-black font-bold" />
              </div>
              <div className="flex-1 bg-[#050e17] border border-cyan-500/30 rounded-2xl rounded-tl-sm p-3.5 space-y-3 shadow-xl">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                    ECI OPERATIONAL COPILOT
                  </span>
                  <span className="text-nebula-slate text-[10px]">VERIFIED GROUNDING · ZERO HALLUCINATION</span>
                </div>

                <div className="space-y-2 text-xs text-nebula-warmgrey leading-relaxed">
                  <p>
                    Pouring temperature of <strong className="text-amber-400">1342°C</strong> is{' '}
                    <span className="text-rose-400 font-semibold">38°C below the specified 1380°C threshold</span> for{' '}
                    <span className="text-cyan-300 font-mono">EN-GJL-250 Grey Cast Iron</span> pump casings.
                  </p>

                  {/* Cited Verified Source Box */}
                  <div className="p-2.5 rounded-lg bg-[#071320] border border-cyan-600/30 flex items-center justify-between text-[11px] font-mono text-cyan-300">
                    <div className="flex items-center gap-2">
                      <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate">
                        SOP-FND-042 · Section 4.3: Pouring Temperature Windows & Chill Mitigation
                      </span>
                    </div>
                    <span className="text-[10px] text-nebula-coolgrey hover:text-cyan-200 shrink-0 flex items-center gap-1 cursor-pointer">
                      Page 18 <ExternalLink className="w-3 h-3" />
                    </span>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-mono font-semibold uppercase text-nebula-coolgrey">
                      Recommended Corrective Protocol:
                    </div>
                    <ul className="space-y-1 text-xs text-nebula-warmgrey pl-4 list-disc marker:text-cyan-400">
                      <li>
                        <strong>Ramp Furnace Inverter:</strong> Increase induction power to 840 kW (+14%) to restore
                        1385°C within 3.5 minutes.
                      </li>
                      <li>
                        <strong>Buffer Mold Line:</strong> Divert mold flask #412 to preheat dwell station to prevent
                        premature skin freeze.
                      </li>
                      <li>
                        <strong>Update MES:</strong> Log temperature excursion in batch record for quality sign-off.
                      </li>
                    </ul>
                  </div>
                </div>

                {/* Interactive Action Bar */}
                <div className="pt-2 border-t border-cyan-900/40 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Auto-Drafted SCADA Adjustment Ready</span>
                  </div>
                  <button className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-md">
                    <Sliders className="w-3 h-3 text-cyan-400" />
                    <span>Review & Authorize in MES</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Human Governance Badge at bottom */}
        <div className="mt-3 pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono text-nebula-coolgrey">
          <div className="flex items-center gap-1.5 text-cyan-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="font-semibold">HUMAN-IN-THE-LOOP PRINCIPLE:</span>
          </div>
          <span className="text-nebula-coolgrey">ECI Copilot guides with citations · Frontline staff authorize and act</span>
        </div>
      </div>

      {/* Right Knowledge Context Drawer */}
      <div className="w-full md:w-72 bg-[#060a0f] border border-slate-800/80 rounded-xl p-3 flex flex-col justify-between shrink-0 space-y-3">
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-mono font-bold tracking-wider text-nebula-warmgrey uppercase">
              Linked Knowledge
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 border border-cyan-800 text-cyan-400">
              3 SOURCES
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="p-2.5 rounded-lg bg-[#081018] border border-slate-800 space-y-1">
              <div className="font-semibold text-nebula-warmgrey text-xs truncate">IS 210 Grey Iron Metallurgy</div>
              <p className="text-[11px] text-nebula-coolgrey leading-tight">
                Section 6.1: Fluidity curves vs silicon equivalent in thin-walled volute geometry.
              </p>
              <div className="text-[10px] font-mono text-cyan-400 pt-0.5">Matched: 96.8% relevance</div>
            </div>

            <div className="p-2.5 rounded-lg bg-[#081018] border border-slate-800 space-y-1">
              <div className="font-semibold text-nebula-warmgrey text-xs truncate">Induction Furnace O&M Manual</div>
              <p className="text-[11px] text-nebula-coolgrey leading-tight">
                Chapter 4: Safe power ramp limits and coil frequency tuning for 5-tonne crucible.
              </p>
              <div className="text-[10px] font-mono text-cyan-400 pt-0.5">Matched: 94.2% relevance</div>
            </div>

            <div className="p-2.5 rounded-lg bg-[#081018] border border-slate-800 space-y-1">
              <div className="font-semibold text-nebula-warmgrey text-xs truncate">Historical Anomaly Logs</div>
              <p className="text-[11px] text-nebula-coolgrey leading-tight">
                3 past incidents on Submersible line resolved via 14% power ramp without scrap.
              </p>
              <div className="text-[10px] font-mono text-emerald-400 pt-0.5">Historical Precedent Verified</div>
            </div>
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/30 text-center">
          <div className="text-[10px] font-mono text-emerald-300 font-bold">SUB-SECOND RETRIEVAL</div>
          <div className="text-[10px] text-nebula-coolgrey">Grounding query resolved in 312ms</div>
        </div>
      </div>
    </div>
  );
};
