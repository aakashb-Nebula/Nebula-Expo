import React from 'react';
import { Database, Network, ShieldCheck, CheckCircle2, Lock, Cpu } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';
import { ECIAppWindow } from '../ui/ECIAppWindow';

export const Scene07_Phase1_Foundation: React.FC<SceneProps> = ({
  progress,
  companyName,
  theme,
  storyline,
}) => {
  const camera = getCameraTransform(progress, 'isometric_tilt');
  const windowAlpha = tw(progress, 0.05, 0.25, E.outCubic);

  const rawSources =
    theme?.phaseContext?.phase1Sources ||
    storyline?.company_context?.verified_technologies || [
      'Enterprise ERP Data Bus',
      'Operational Event Streams',
      'Legacy File Repositories',
      'Telemetry & Sensor Feeds',
    ];

  const protocols = ['OData / REST API', 'Event Bus / Kafka', 'Secure Enclave / DPDP', 'Real-Time Telemetry'];
  const rates = ['Continuous Stream', 'Sub-Second Sync', 'Event Driven', 'Automated Health Check'];

  const feeds = rawSources.slice(0, 4).map((source: string, idx: number) => ({
    source,
    protocol: protocols[idx] || 'Secure Enclave',
    rate: rates[idx] || 'Real-time IO',
  }));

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
          activeModuleTitle="Phase 1 · Digital Foundation"
          activePhase={1}
          systemStatusText="SINGLE TRUSTED DATA SOURCE · ZERO SILOS DETECTED"
        >
          <div className="w-full h-full flex flex-col justify-between p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-700 text-cyan-300 font-mono text-[10px] font-bold">
                    ECI ROADMAP · PHASE 1
                  </span>
                  <h3 className="text-lg font-bold text-white tracking-tight">
                    Unify the Data, Standardize the Work
                  </h3>
                </div>
                <p className="text-xs text-slate-300">
                  Consolidating disparate operational systems and records into {companyName}'s unified data fabric.
                </p>
              </div>

              <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
                <Lock className="w-3.5 h-3.5" />
                <span>ENTERPRISE GOVERNANCE ACTIVE</span>
              </div>
            </div>

            {/* Ingestion & Standardization Streams */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 my-auto">
              {feeds.map((feed: any, idx: number) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-[#081018] border border-cyan-900/40 flex items-center justify-between shadow-lg"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-cyan-950/80 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                      <Database className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white tracking-tight line-clamp-1">{feed.source}</div>
                      <div className="text-[10px] font-mono text-slate-400">{feed.protocol}</div>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800/40">
                      {feed.rate}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Bottom Status Banner */}
            <div className="p-3 rounded-xl bg-[#051119] border border-cyan-500/30 flex items-center justify-between text-xs font-mono text-cyan-300">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>PHASE 1 DELIVERABLE: SINGLE REPOSITORY OF OPERATIONAL TRUTH</span>
              </span>
              <span className="text-emerald-400 font-bold">SOVEREIGN & DPDP COMPLIANT</span>
            </div>
          </div>
        </ECIAppWindow>
      </div>
    </div>
  );
};
