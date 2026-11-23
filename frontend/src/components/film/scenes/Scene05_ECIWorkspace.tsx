import React from 'react';
import { Sparkles, ShieldCheck, Network, Cpu, Database } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';
import { ECIAppWindow } from '../ui/ECIAppWindow';
import { ECIIntelligenceEntity } from '../ui/ECIIntelligenceEntity';

export const Scene05_ECIWorkspace: React.FC<SceneProps> = ({
  progress,
  companyName,
  archetype,
  challengeTitle,
}) => {
  const camera = getCameraTransform(progress, 'wide_reveal');

  // Multi-stage Transition:
  // 0.00 -> 0.48: Dynamic Cybernetic Intelligence Entity scans the company world
  // 0.48 -> 1.00: Folds open into the authentic ECI Enterprise Application Window
  const showRobot = progress < 0.52;
  const robotProgress = Math.min(1, progress / 0.52);
  const windowAlpha = tw(progress, 0.48, 0.22, E.outCubic);

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center relative p-4 sm:p-8 select-none overflow-hidden"
      style={camera}
    >
      {showRobot ? (
        <ECIIntelligenceEntity
          progress={robotProgress}
          companyName={companyName}
          archetype={archetype}
          challengeTitle={challengeTitle}
        />
      ) : (
        <div
          className="w-full h-full max-w-6xl max-h-[640px] flex items-center justify-center animate-fadeIn"
          style={{ opacity: windowAlpha }}
        >
          <ECIAppWindow
            companyName={companyName}
            activeModuleTitle="Central Intelligence Layer"
            activePhase={null}
            systemStatusText="ECI PLATFORM ONLINE · ALL CONNECTORS ACTIVE"
          >
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-6">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-cyan-600 via-teal-400 to-emerald-300 p-0.5 shadow-2xl shadow-cyan-500/40">
                <div className="w-full h-full bg-[#060a0f] rounded-2xl flex items-center justify-center">
                  <Sparkles className="w-8 h-8 text-cyan-400 animate-pulse" />
                </div>
              </div>

              <div className="space-y-2 max-w-2xl">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 text-xs font-mono tracking-widest uppercase">
                  <span>ENTERPRISE CONTEXTUAL INTELLIGENCE</span>
                </div>
                <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
                  An Organisation-Internal AI Workbench
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  ECI connects directly into {companyName}'s existing CAD repositories, SCADA controllers, and ERP databases. Not a generic chatbot, but your organization's own governed operational intelligence layer.
                </p>
              </div>

              {/* Core Architectural Pillars */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-2xl pt-2">
                <div className="p-3 rounded-xl bg-[#09121a] border border-cyan-800/40 text-left space-y-1">
                  <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-cyan-400" />
                    Your Data Stays Yours
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Runs entirely within {companyName}'s private enterprise perimeter.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-[#09121a] border border-cyan-800/40 text-left space-y-1">
                  <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                    <Network className="w-3.5 h-3.5 text-cyan-400" />
                    Semantic Grounding
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Every response tied to verified SOPs, drawings, and equipment logs.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-[#09121a] border border-cyan-800/40 text-left space-y-1">
                  <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                    Human Oversight
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Autonomous agents propose actions; supervisors retain final authority.
                  </p>
                </div>
              </div>
            </div>
          </ECIAppWindow>
        </div>
      )}
    </div>
  );
};
