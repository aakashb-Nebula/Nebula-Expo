import React, { useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Cpu,
  Database,
  ArrowRight,
  TrendingUp,
  Layers,
  ChevronRight,
  ChevronLeft,
  MessageSquare,
  HelpCircle,
  Server,
  Zap,
  RotateCcw,
  Compass,
  Check,
  Sparkles,
} from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ECIDemonstrationData, DemonstrationStage } from '../../utils/eciDemonstration';

interface ECIInteractiveDemoProps {
  demoData: ECIDemonstrationData;
  onAdvanceToNextScene?: () => void;
}

export const ECIInteractiveDemo: React.FC<ECIInteractiveDemoProps> = ({
  demoData,
  onAdvanceToNextScene,
}) => {
  const [currentStageIdx, setCurrentStageIdx] = useState<number>(0);
  const [selectedTab, setSelectedTab] = useState<'telemetry' | 'reasoning' | 'context' | 'roadmap'>('telemetry');
  const [isActionApproved, setIsActionApproved] = useState<boolean>(false);
  const [isExecutingSimulation, setIsExecutingSimulation] = useState<boolean>(false);
  const [activeQA, setActiveQA] = useState<{ question: string; answer: string } | null>(null);

  const prefersReducedMotion = useReducedMotion();
  const stages = demoData.stages;
  const currentStage: DemonstrationStage = stages[currentStageIdx] || stages[0];
  const envTheme = demoData.environmentTheme;

  // Handle stage jump
  const goToStage = (idx: number) => {
    if (idx >= 0 && idx < stages.length) {
      setCurrentStageIdx(idx);
      setActiveQA(null);
    }
  };

  // Handle supervisor approval in Stage 6
  const handleApproveAction = () => {
    setIsExecutingSimulation(true);
    setTimeout(() => {
      setIsExecutingSimulation(false);
      setIsActionApproved(true);
      setCurrentStageIdx(6); // Advance to Stage 7 (Outcome)
      setActiveQA(null);
    }, 650);
  };

  // Reset simulation
  const handleResetDemo = () => {
    setCurrentStageIdx(0);
    setIsActionApproved(false);
    setIsExecutingSimulation(false);
    setActiveQA(null);
  };

  return (
    <div className="space-y-3.5 text-left">
      {/* =================================================================== */}
      {/* 1. TOP HEADER & HONESTY CLASSIFICATION                             */}
      {/* =================================================================== */}
      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-nebula-surface-950 via-nebula-surface-900 to-nebula-surface-950 border border-nebula-teal/30 shadow-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="text-[10px] font-mono uppercase tracking-widest text-nebula-teal font-bold px-2 py-0.5 rounded-full bg-nebula-teal/15 border border-nebula-teal/30">
              Interactive ECI Simulation
            </span>
            <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${
              demoData.confidenceClassification === 'CONFIRMED'
                ? 'text-emerald-400 bg-emerald-950/60 border border-emerald-800/40'
                : 'text-amber-300 bg-amber-950/60 border border-amber-800/40'
            }`}>
              {demoData.confidenceClassification} DOMAIN PROFILE
            </span>
            <span className="text-[10px] font-mono text-slate-400">
              Setting: <span className="text-white font-medium">{demoData.businessContext}</span>
            </span>
          </div>

          <h3 className="text-sm sm:text-base font-bold text-white tracking-tight">
            {demoData.scenarioTitle}
          </h3>
        </div>

        {/* Action Controls & Reset */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleResetDemo}
            className="p-1.5 rounded-lg bg-nebula-surface-800 hover:bg-nebula-surface-700 text-slate-400 hover:text-white transition-colors text-xs flex items-center gap-1"
            title="Restart Scenario"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="text-[10px] hidden sm:inline">Reset</span>
          </button>

          <div className="text-right">
            <span className="text-[10px] font-mono text-emerald-400 block font-semibold">
              Phase 3 & 4 Architecture
            </span>
            <span className="text-[9px] text-slate-400">
              Human-in-the-Loop Core
            </span>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 2. 7-STAGE PROGRESSION SCRUBBER (STAGES 1 TO 7)                    */}
      {/* =================================================================== */}
      <div className="p-2 rounded-2xl bg-nebula-surface-900/90 border border-nebula-sage/15 shadow-md">
        <div className="flex items-center justify-between gap-1 overflow-x-auto pb-1 scrollbar-thin">
          {stages.map((stg, idx) => {
            const isActive = currentStageIdx === idx;
            const isCompleted = currentStageIdx > idx || (idx === 6 && isActionApproved);

            return (
              <button
                key={stg.stageNumber}
                onClick={() => goToStage(idx)}
                className={`flex-1 min-w-[95px] p-2 rounded-xl text-left transition-all relative border ${
                  isActive
                    ? 'bg-nebula-teal text-white shadow-md border-nebula-teal glow-teal'
                    : isCompleted
                    ? 'bg-nebula-surface-850/80 text-nebula-sage border-nebula-teal/30 hover:border-nebula-teal'
                    : 'bg-nebula-surface-800/50 text-slate-400 border-nebula-sage/10 hover:text-white'
                }`}
              >
                <div className="flex items-center justify-between mb-0.5">
                  <span className="font-mono text-[9px] font-bold opacity-80">
                    0{stg.stageNumber}
                  </span>
                  {isCompleted && !isActive ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : isActive ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  ) : null}
                </div>
                <div className="text-[11px] font-bold truncate leading-tight">
                  {stg.name}
                </div>
                <div className="text-[9px] opacity-75 truncate mt-0.5">
                  {stg.systemState.split(' ')[0]}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* =================================================================== */}
      {/* 3. ACTIVE STAGE OPERATIONAL CONSOLE                                */}
      {/* =================================================================== */}
      <AnimatePresence mode="wait">
        <motion.div
          key={currentStage.stageNumber}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25 }}
          className="p-4 rounded-2xl bg-gradient-to-br from-nebula-surface-900 to-nebula-surface-950 border border-nebula-teal/30 shadow-xl space-y-3.5"
        >
          {/* Stage Status & Description Banner */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-nebula-sage/15 pb-2.5">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-nebula-teal/20 text-nebula-teal flex items-center justify-center font-mono text-[10px] font-bold">
                  {currentStage.stageNumber}
                </span>
                <h4 className="text-sm sm:text-base font-bold text-white">
                  {currentStage.title}
                </h4>
              </div>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                {currentStage.description}
              </p>
            </div>

            <div className="flex-shrink-0">
              <span className={`text-[10px] font-mono uppercase font-bold px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${
                currentStage.stageNumber === 1
                  ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                  : currentStage.stageNumber === 6
                  ? 'bg-amber-400/20 text-amber-300 border-amber-400/40 animate-pulse'
                  : currentStage.stageNumber === 7
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : 'bg-nebula-teal/15 text-nebula-teal border-nebula-teal/30'
              }`}>
                <span className="w-1.5 h-1.5 rounded-full bg-current animate-ping" />
                <span>{currentStage.systemState}</span>
              </span>
            </div>
          </div>

          {/* Interactive Inspector Tabs */}
          <div className="flex items-center gap-1 border-b border-nebula-sage/10 pb-1 text-xs font-semibold">
            <button
              onClick={() => setSelectedTab('telemetry')}
              className={`px-3 py-1 rounded-lg transition-colors flex items-center gap-1.5 ${
                selectedTab === 'telemetry'
                  ? 'bg-nebula-teal text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Live Telemetry Feeds</span>
            </button>

            <button
              onClick={() => setSelectedTab('reasoning')}
              className={`px-3 py-1 rounded-lg transition-colors flex items-center gap-1.5 ${
                selectedTab === 'reasoning'
                  ? 'bg-nebula-teal text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>ECI Reasoning Steps</span>
            </button>

            <button
              onClick={() => setSelectedTab('context')}
              className={`px-3 py-1 rounded-lg transition-colors flex items-center gap-1.5 ${
                selectedTab === 'context'
                  ? 'bg-nebula-teal text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Connected Sources ({currentStage.contextSourcesUsed.length})</span>
            </button>

            <button
              onClick={() => setSelectedTab('roadmap')}
              className={`px-3 py-1 rounded-lg transition-colors flex items-center gap-1.5 ${
                selectedTab === 'roadmap'
                  ? 'bg-nebula-teal text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Phase 0–6 Linkage</span>
            </button>
          </div>

          {/* Tab Content Display */}
          <div>
            {/* TAB A: Live Telemetry Feeds */}
            {selectedTab === 'telemetry' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {currentStage.telemetrySnapshot.map((tele, tIdx) => (
                  <motion.div
                    key={tIdx}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, delay: prefersReducedMotion ? 0 : tIdx * 0.05 }}
                    className="p-3 rounded-xl bg-nebula-surface-850/80 border border-nebula-sage/15 space-y-1 hover:border-nebula-teal/40 transition-colors"
                  >
                    <div className="text-[10px] text-slate-400 font-medium truncate">
                      {tele.label}
                    </div>
                    <div className="flex items-baseline justify-between">
                      <div className={`text-xs sm:text-sm font-bold font-mono ${
                        tele.status === 'alert'
                          ? 'text-red-400'
                          : tele.status === 'warning'
                          ? 'text-amber-400'
                          : tele.status === 'optimal'
                          ? 'text-emerald-400'
                          : 'text-slate-100'
                      }`}>
                        {tele.value}
                      </div>
                      <span className={`text-[9px] uppercase font-mono px-1 py-0.2 rounded ${
                        tele.status === 'alert'
                          ? 'bg-red-950/60 text-red-300'
                          : tele.status === 'warning'
                          ? 'bg-amber-950/60 text-amber-300'
                          : tele.status === 'optimal'
                          ? 'bg-emerald-950/60 text-emerald-300'
                          : 'bg-nebula-surface-700 text-slate-300'
                      }`}>
                        {tele.status}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}

            {/* TAB B: ECI Reasoning Steps */}
            {selectedTab === 'reasoning' && (
              <div className="p-3.5 rounded-xl bg-nebula-surface-850/70 border border-nebula-sage/15 space-y-2">
                <div className="text-[10px] font-mono text-nebula-teal uppercase font-bold">
                  Active Cognitive Correlation Logic:
                </div>
                <div className="space-y-1.5">
                  {currentStage.reasoningSteps.map((step, sIdx) => (
                    <div key={sIdx} className="flex items-start gap-2 text-xs text-slate-200">
                      <span className="w-4 h-4 rounded-full bg-nebula-teal/20 text-nebula-teal flex items-center justify-center text-[10px] font-bold flex-shrink-0 mt-0.5">
                        {sIdx + 1}
                      </span>
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB C: Context Sources Used */}
            {selectedTab === 'context' && (
              <div className="p-3.5 rounded-xl bg-nebula-surface-850/70 border border-nebula-sage/15 space-y-2">
                <div className="text-[10px] font-mono text-nebula-teal uppercase font-bold">
                  Enterprise Systems Connected in this Step:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {currentStage.contextSourcesUsed.map((src, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg bg-nebula-surface-800 border border-nebula-sage/15 flex items-center gap-2 text-xs text-slate-200"
                    >
                      <Database className="w-3.5 h-3.5 text-nebula-teal flex-shrink-0" />
                      <span className="truncate">{src}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB D: Phase 0–6 Linkage */}
            {selectedTab === 'roadmap' && (
              <div className="p-3.5 rounded-xl bg-nebula-surface-850/70 border border-nebula-sage/15 space-y-2">
                <div className="text-[10px] font-mono text-nebula-teal uppercase font-bold">
                  How This Capability Unfolds Across Phase 0 to 6:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-nebula-surface-800 border border-nebula-sage/10">
                    <span className="text-[9px] font-mono text-nebula-teal uppercase block">Defined In:</span>
                    <span className="text-white font-semibold">{demoData.connectedPhases.originPhase}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-nebula-surface-800 border border-nebula-sage/10">
                    <span className="text-[9px] font-mono text-nebula-teal uppercase block">Assisted In:</span>
                    <span className="text-white font-semibold">{demoData.connectedPhases.assistantPhase}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-nebula-surface-800 border border-nebula-sage/10">
                    <span className="text-[9px] font-mono text-emerald-400 uppercase block">Autonomous Execution:</span>
                    <span className="text-emerald-300 font-semibold">{demoData.connectedPhases.autonomousPhase}</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* =============================================================== */}
          {/* 4. STAGE 6 INTERACTIVE HUMAN DECISION GATE CARD                 */}
          {/* =============================================================== */}
          {currentStage.stageNumber === 6 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={
                prefersReducedMotion
                  ? { opacity: 1, scale: 1 }
                  : {
                      opacity: 1,
                      scale: 1,
                      borderColor: [
                        'rgba(245, 158, 11, 0.35)',
                        'rgba(245, 158, 11, 0.75)',
                        'rgba(245, 158, 11, 0.35)',
                      ],
                      boxShadow: [
                        '0 0 14px rgba(245, 158, 11, 0.12)',
                        '0 0 28px rgba(245, 158, 11, 0.28)',
                        '0 0 14px rgba(245, 158, 11, 0.12)',
                      ],
                    }
              }
              transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
              className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/40 via-nebula-surface-900 to-amber-950/40 border border-amber-500/40 shadow-xl space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                  <span>Human-in-the-Loop Supervisory Decision Gate</span>
                </div>
                <span className="text-[10px] font-mono text-amber-300 bg-amber-950/80 px-2 py-0.5 rounded border border-amber-500/30">
                  Role: {demoData.humanApprovalRole}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-nebula-surface-850/90 border border-amber-500/20 text-xs text-slate-200">
                <span className="font-bold text-white mr-1.5">Proposed Simulated Intervention:</span>
                <span>{demoData.proposedAction}</span>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                <div className="text-[11px] text-slate-300 italic">
                  &ldquo;{demoData.humanApprovalRationale}&rdquo;
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    onClick={handleApproveAction}
                    disabled={isExecutingSimulation}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs shadow-lg glow-teal transition-all active:scale-95 disabled:opacity-50"
                  >
                    {isExecutingSimulation ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Dispatching Simulated Command...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Approve & Execute Simulated Action</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {/* =============================================================== */}
          {/* 5. STAGE 7 RESOLUTION VERIFICATION CARD                         */}
          {/* =============================================================== */}
          {currentStage.stageNumber === 7 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={
                prefersReducedMotion
                  ? { opacity: 1, scale: 1 }
                  : {
                      opacity: 1,
                      scale: 1,
                      borderColor: [
                        'rgba(16, 185, 129, 0.35)',
                        'rgba(16, 185, 129, 0.75)',
                        'rgba(16, 185, 129, 0.35)',
                      ],
                      boxShadow: [
                        '0 0 16px rgba(16, 185, 129, 0.15)',
                        '0 0 32px rgba(16, 185, 129, 0.30)',
                        '0 0 16px rgba(16, 185, 129, 0.15)',
                      ],
                    }
              }
              transition={{ duration: 3.5, repeat: Infinity, ease: 'easeInOut' }}
              className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/40 via-nebula-surface-900 to-emerald-950/40 border border-emerald-500/40 shadow-xl space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase tracking-wider">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Closed-Loop Verification Achieved</span>
                </div>
                <span className="text-[10px] font-mono text-emerald-300 bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-500/30">
                  Zero Downtime Recorded
                </span>
              </div>

              <p className="text-xs text-slate-200 leading-relaxed">
                <span className="font-bold text-emerald-400 mr-1.5">Direct Verified Outcome:</span>
                {demoData.resolutionMetric}
              </p>

              <div className="pt-2 border-t border-emerald-500/20 flex flex-col sm:flex-row items-center justify-between gap-2 text-[10px] text-slate-400">
                <span>Decision and control response logged to enterprise knowledge graph.</span>
                <span className="text-emerald-300 font-mono">Continuous Self-Learning Enabled</span>
              </div>
            </motion.div>
          )}

          {/* =============================================================== */}
          {/* 6. INTERACTIVE "ASK ECI" CONTEXTUAL Q&A TRAY                    */}
          {/* =============================================================== */}
          <div className="pt-2 border-t border-nebula-sage/15 space-y-2">
            <div className="text-[10px] font-mono uppercase text-nebula-sage font-bold flex items-center gap-1.5">
              <MessageSquare className="w-3 h-3 text-nebula-teal" />
              <span>Ask ECI About This Stage:</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {currentStage.qaPills.map((qa, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveQA(activeQA?.question === qa.question ? null : qa)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all text-left border ${
                    activeQA?.question === qa.question
                      ? 'bg-nebula-teal text-white border-nebula-teal glow-teal'
                      : 'bg-nebula-surface-850 hover:bg-nebula-surface-800 text-slate-300 border-nebula-sage/20 hover:text-white'
                  }`}
                >
                  <span className="mr-1 text-nebula-teal">?</span>
                  <span>{qa.question}</span>
                </button>
              ))}
            </div>

            {/* Revealed Answer Bubble */}
            <AnimatePresence>
              {activeQA && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="p-3 rounded-xl bg-nebula-teal/15 border border-nebula-teal/30 space-y-1"
                >
                  <div className="text-[10px] font-mono uppercase text-nebula-teal font-bold flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    <span>ECI Contextual Explanation:</span>
                  </div>
                  <p className="text-xs text-slate-100 leading-relaxed">
                    {activeQA.answer}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* =============================================================== */}
          {/* 7. STEPPER TRANSPORT BUTTONS                                    */}
          {/* =============================================================== */}
          <div className="pt-2 border-t border-nebula-sage/10 flex items-center justify-between gap-2">
            <button
              onClick={() => goToStage(currentStageIdx - 1)}
              disabled={currentStageIdx === 0}
              className="px-3 py-1.5 rounded-xl bg-nebula-surface-800 hover:bg-nebula-surface-700 text-slate-300 hover:text-white disabled:opacity-30 transition-all text-xs font-semibold flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Previous Stage</span>
            </button>

            <span className="text-[10px] font-mono text-slate-400">
              Stage {currentStageIdx + 1} of {stages.length}
            </span>

            {currentStageIdx < stages.length - 1 ? (
              <button
                onClick={() => goToStage(currentStageIdx + 1)}
                className="px-4 py-1.5 rounded-xl bg-nebula-teal hover:bg-nebula-teal-light text-white transition-all text-xs font-semibold flex items-center gap-1 shadow-md glow-teal"
              >
                <span>Next: {stages[currentStageIdx + 1]?.name}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                onClick={() => onAdvanceToNextScene && onAdvanceToNextScene()}
                className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white transition-all text-xs font-bold flex items-center gap-1 shadow-md"
              >
                <span>Continue to Phase 0–6 Ladder</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* =================================================================== */}
      {/* 8. SIMULATION NOTICE & HONESTY FOOTER                              */}
      {/* =================================================================== */}
      <div className="p-2.5 rounded-xl bg-black/40 border border-nebula-sage/10 text-center text-[10px] text-slate-400">
        <span className="text-amber-400/90 font-mono font-semibold mr-1.5">NOTICE:</span>
        <span>{demoData.simulationNotice}</span>
      </div>
    </div>
  );
};
