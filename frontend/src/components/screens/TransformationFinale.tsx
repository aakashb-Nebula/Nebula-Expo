import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Cpu,
  Sparkles,
  RotateCcw,
  SlidersHorizontal,
  Layers,
  Activity,
  TrendingUp,
  Compass,
  MessageSquare,
  AlertTriangle,
  Server,
  Database,
  Network,
  Lock,
  GraduationCap,
  Split,
  ChevronRight,
  Info,
  Check,
} from 'lucide-react';
import { TransformationFinaleModel } from '../../utils/transformationFinale';

interface TransformationFinaleProps {
  finaleData: TransformationFinaleModel;
  activeSentenceIndex?: number;
  onProceedToLead: () => void;
  onProceedToQA: () => void;
}

type FinaleViewMode = 'auto_choreography' | 'before_challenge' | 'eci_intervention' | 'after_future' | 'side_by_side';

export const TransformationFinale: React.FC<TransformationFinaleProps> = ({
  finaleData,
  activeSentenceIndex = 0,
  onProceedToLead,
  onProceedToQA,
}) => {
  const prefersReducedMotion = useReducedMotion();

  // Active view mode: default to auto_choreography which tracks speech, but allows visitor to scrub
  const [viewMode, setViewMode] = useState<FinaleViewMode>('auto_choreography');
  
  // Step in the 7-stage choreography sequence (0 to 6)
  // 0: Establish Before State
  // 1: Highlight Central Operational Friction
  // 2: Introduce ECI Contextual Intervention
  // 3: Animate Harmonizing Telemetry & Architecture
  // 4: Reveal Transformed Future State (After)
  // 5: Operational Equilibrium & Dual-Pathway Guarantees
  // 6: Final Transformation Message & Engagement Callout
  const [choreographyStep, setChoreographyStep] = useState<number>(0);

  // Sync sentence progression to choreography when in auto mode
  useEffect(() => {
    if (viewMode === 'auto_choreography') {
      if (activeSentenceIndex === 0) {
        setChoreographyStep(0); // Before state & context
      } else if (activeSentenceIndex === 1) {
        setChoreographyStep(2); // ECI intervention & connection
      } else if (activeSentenceIndex >= 2) {
        setChoreographyStep(4); // Reveal after state & equilibrium
      }
    }
  }, [activeSentenceIndex, viewMode]);

  // Restart choreography sequence
  const handleReplay = () => {
    setViewMode('auto_choreography');
    setChoreographyStep(0);
    // Smooth step-through timer if visitor replays manually
    const step1 = setTimeout(() => setChoreographyStep(1), 1800);
    const step2 = setTimeout(() => setChoreographyStep(2), 3800);
    const step3 = setTimeout(() => setChoreographyStep(3), 5800);
    const step4 = setTimeout(() => setChoreographyStep(4), 8000);
    const step5 = setTimeout(() => setChoreographyStep(5), 10500);

    return () => {
      clearTimeout(step1);
      clearTimeout(step2);
      clearTimeout(step3);
      clearTimeout(step4);
      clearTimeout(step5);
    };
  };

  const isBeforeActive = viewMode === 'before_challenge' || (viewMode === 'auto_choreography' && choreographyStep <= 1);
  const isInterventionActive = viewMode === 'eci_intervention' || (viewMode === 'auto_choreography' && (choreographyStep === 2 || choreographyStep === 3));
  const isAfterActive = viewMode === 'after_future' || (viewMode === 'auto_choreography' && choreographyStep >= 4);
  const isSideBySide = viewMode === 'side_by_side';

  // Animation variants respecting reduced motion
  const fadeVariant = {
    initial: { opacity: 0, y: prefersReducedMotion ? 0 : 12 },
    animate: { opacity: 1, y: 0, transition: { duration: 0.45, ease: 'easeOut' } },
    exit: { opacity: 0, y: prefersReducedMotion ? 0 : -8, transition: { duration: 0.25 } },
  };

  return (
    <div className="space-y-4 w-full">
      {/* 1. Header Banner & Mode Selector HUD */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-nebula-surface-900 via-nebula-surface-850 to-nebula-surface-900 border border-nebula-teal/30 shadow-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-widest text-nebula-teal font-bold px-2.5 py-0.5 rounded-full bg-nebula-teal/15 border border-nebula-teal/30 flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-nebula-teal animate-spin-slow" />
              <span>Transformation Finale</span>
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-300 px-2 py-0.5 rounded-full bg-nebula-surface-800 border border-nebula-sage/20">
              {finaleData.categoryTag}
            </span>
          </div>

          {/* Evidence Safeguard Tag */}
          <div className="flex items-center gap-1.5">
            <span
              className={`text-[10px] font-mono uppercase font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                finaleData.isIllustrative
                  ? 'bg-amber-950/60 border border-amber-800/40 text-amber-300'
                  : 'bg-emerald-950/60 border border-emerald-800/40 text-emerald-400'
              }`}
            >
              {finaleData.isIllustrative ? (
                <>
                  <Info className="w-3 h-3 text-amber-400" />
                  <span>Illustrative Scenario</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                  <span>Verified Operational Footprint</span>
                </>
              )}
            </span>
          </div>
        </div>

        {/* Narrative Title & Executive Callout */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pt-1">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight flex items-center gap-2">
              <span>{finaleData.companyName}</span>
              <span className="text-nebula-sage font-light">·</span>
              <span className="text-nebula-teal">The Transformation Arc</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-0.5 leading-relaxed">
              {isBeforeActive && !isSideBySide && "Current Operational Challenge & Conventional Status Quo"}
              {isInterventionActive && !isSideBySide && "ECI Contextual Intervention & Supervisory Governance"}
              {isAfterActive && !isSideBySide && "Transformed Operational Equilibrium & Digital Sovereignty"}
              {isSideBySide && "Comparative Analysis: Conventional Baseline vs ECI-Enabled Future"}
            </p>
          </div>

          {/* Interactive Navigation Scrubber Tabs */}
          <div className="flex items-center gap-1 bg-nebula-surface-950/80 p-1 rounded-xl border border-nebula-sage/20">
            <button
              onClick={() => setViewMode('auto_choreography')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
                viewMode === 'auto_choreography'
                  ? 'bg-nebula-teal text-white shadow-md glow-teal'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Synchronized Story Arc"
            >
              <Activity className="w-3 h-3" />
              <span>Choreography</span>
            </button>

            <button
              onClick={() => setViewMode('before_challenge')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
                viewMode === 'before_challenge'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Explore Current Challenge"
            >
              <AlertTriangle className="w-3 h-3 text-amber-400" />
              <span>Before</span>
            </button>

            <button
              onClick={() => setViewMode('eci_intervention')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
                viewMode === 'eci_intervention'
                  ? 'bg-nebula-teal/20 text-nebula-sage border border-nebula-teal/40'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Explore ECI Intervention"
            >
              <Cpu className="w-3 h-3 text-nebula-teal" />
              <span>ECI</span>
            </button>

            <button
              onClick={() => setViewMode('after_future')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
                viewMode === 'after_future'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Explore Future Transformed State"
            >
              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
              <span>After</span>
            </button>

            <button
              onClick={() => setViewMode('side_by_side')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
                viewMode === 'side_by_side'
                  ? 'bg-nebula-surface-700 text-white border border-nebula-sage/40'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Side-by-Side Comparison"
            >
              <Split className="w-3 h-3 text-nebula-sage" />
              <span>Compare</span>
            </button>

            <button
              onClick={handleReplay}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-nebula-surface-800 transition-colors ml-0.5"
              title="Replay Transformation Reveal"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 2. Main Transformation Viewport */}
      <AnimatePresence mode="wait">
        {/* =================================================================== */}
        {/* VIEW A: SIDE-BY-SIDE COMPARATIVE ANALYSIS                           */}
        {/* =================================================================== */}
        {isSideBySide && (
          <motion.div
            key="side-by-side"
            {...fadeVariant}
            className="grid grid-cols-1 lg:grid-cols-2 gap-4"
          >
            {/* BEFORE PANEL */}
            <div className="p-4 sm:p-5 rounded-2xl bg-nebula-surface-900/90 border border-amber-500/30 space-y-3 relative overflow-hidden">
              <div className="flex items-center justify-between border-b border-amber-500/20 pb-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold px-2 py-0.5 rounded-md bg-amber-500/15">
                  Conventional Baseline
                </span>
                <span className="text-[11px] text-slate-400 font-mono">
                  {finaleData.before.systemState}
                </span>
              </div>

              <div>
                <h3 className="text-base font-bold text-white tracking-tight">
                  {finaleData.before.headline}
                </h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  {finaleData.before.subheadline}
                </p>
              </div>

              {/* 3 Friction Nodes */}
              <div className="space-y-2 pt-1">
                {finaleData.before.frictions.map((f) => (
                  <div
                    key={f.id}
                    className="p-2.5 rounded-xl bg-nebula-surface-850/80 border border-amber-500/20 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                        <span>{f.title}</span>
                      </span>
                      <span className="text-[9px] font-mono text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded">
                        {f.impactTag}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed pl-5">
                      {f.description}
                    </p>
                  </div>
                ))}
              </div>

              <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/20 text-[11px] text-slate-300 flex items-start gap-2">
                <span className="text-amber-400 font-bold uppercase tracking-wider text-[10px]">Impact:</span>
                <span>{finaleData.before.baselineConsequence}</span>
              </div>
            </div>

            {/* AFTER PANEL */}
            <div className="p-4 sm:p-5 rounded-2xl bg-nebula-surface-900/90 border border-emerald-500/35 space-y-3 relative overflow-hidden shadow-xl">
              <div className="flex items-center justify-between border-b border-emerald-500/20 pb-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold px-2 py-0.5 rounded-md bg-emerald-500/15">
                  ECI Future State
                </span>
                <span className="text-[11px] text-emerald-400 font-mono flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  {finaleData.after.systemState}
                </span>
              </div>

              <div>
                <h3 className="text-base font-bold text-white tracking-tight">
                  {finaleData.after.headline}
                </h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  {finaleData.after.subheadline}
                </p>
              </div>

              {/* 3 Transformed Capability Nodes */}
              <div className="space-y-2 pt-1">
                {finaleData.after.capabilities.map((c) => (
                  <div
                    key={c.id}
                    className="p-2.5 rounded-xl bg-nebula-surface-850/80 border border-emerald-500/25 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                        <span>{c.title}</span>
                      </span>
                      <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                        {c.equilibriumBadge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed pl-5">
                      {c.description}
                    </p>
                  </div>
                ))}
              </div>

              <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/20 text-[11px] text-slate-300 flex items-start gap-2">
                <span className="text-emerald-400 font-bold uppercase tracking-wider text-[10px]">Equilibrium:</span>
                <span>{finaleData.after.resolutionStatement}</span>
              </div>
            </div>
          </motion.div>
        )}

        {/* =================================================================== */}
        {/* VIEW B: CHOREOGRAPHED PROGRESSION OR FOCUSED STAGE                  */}
        {/* =================================================================== */}
        {!isSideBySide && (
          <motion.div
            key={viewMode + choreographyStep}
            {...fadeVariant}
            className="space-y-4"
          >
            {/* STAGE 1: BEFORE — CURRENT CHALLENGE REALITY */}
            {isBeforeActive && (
              <div className="p-5 rounded-2xl bg-gradient-to-br from-nebula-surface-900 to-nebula-surface-950 border border-amber-500/35 shadow-xl space-y-4">
                <div className="flex items-center justify-between border-b border-amber-500/20 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30">
                      Step 1 of 3 · Current Operating Reality
                    </span>
                    <span className="text-xs text-slate-400 font-mono">
                      Setting: <span className="text-white font-medium">{finaleData.before.operationalContext}</span>
                    </span>
                  </div>
                  <span className="text-xs text-amber-400 font-mono">
                    Status Quo Friction
                  </span>
                </div>

                <div>
                  <h3 className="text-lg font-bold text-white tracking-tight">
                    {finaleData.before.headline}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-200 mt-1 leading-relaxed">
                    {finaleData.before.subheadline}
                  </p>
                </div>

                {/* Friction Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {finaleData.before.frictions.map((f, idx) => (
                    <div
                      key={f.id}
                      className="p-3.5 rounded-xl bg-nebula-surface-850/90 border border-amber-500/25 space-y-1.5 relative overflow-hidden"
                    >
                      <div className="flex items-center justify-between">
                        <span className="w-5 h-5 rounded-md bg-amber-500/20 text-amber-400 font-mono text-[11px] font-bold flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span className="text-[9px] font-mono text-amber-400 px-1.5 py-0.5 rounded bg-amber-500/10">
                          {f.impactTag}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white pt-1">{f.title}</h4>
                      <p className="text-[11px] text-slate-300 leading-relaxed">{f.description}</p>
                    </div>
                  ))}
                </div>

                {/* Direct Consequence Callout */}
                <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/25 flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
                  <p className="text-xs text-slate-200 leading-relaxed">
                    <span className="font-bold text-amber-400 mr-1.5">Compounding Friction:</span>
                    {finaleData.before.baselineConsequence}
                  </p>
                </div>
              </div>
            )}

            {/* STAGE 2: ECI CONTEXTUAL INTERVENTION */}
            {isInterventionActive && (
              <div className="p-5 rounded-2xl bg-gradient-to-r from-nebula-teal/20 via-nebula-surface-900 to-nebula-surface-950 border border-nebula-teal/40 shadow-xl space-y-4">
                <div className="flex items-center justify-between border-b border-nebula-teal/20 pb-2.5">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-nebula-teal font-bold px-2.5 py-0.5 rounded-full bg-nebula-teal/15 border border-nebula-teal/30 flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-nebula-teal" />
                    <span>Step 2 of 3 · Purpose-Engineered ECI Intervention</span>
                  </span>
                  <span className="text-xs text-emerald-400 font-mono flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                    Human Supervisory Gate Active
                  </span>
                </div>

                <div>
                  <h3 className="text-lg font-bold text-white tracking-tight">
                    {finaleData.intervention.roleName}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-200 mt-1 leading-relaxed">
                    {finaleData.intervention.layerType}: {finaleData.intervention.coreMechanism}
                  </p>
                </div>

                {/* 3 Pipeline Nodes */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {finaleData.intervention.nodes.map((node, idx) => (
                    <div
                      key={node.id}
                      className="p-3.5 rounded-xl bg-nebula-surface-850/90 border border-nebula-teal/30 space-y-1.5 relative"
                    >
                      <div className="flex items-center justify-between">
                        <span className="w-5 h-5 rounded-md bg-nebula-teal/20 text-nebula-teal font-mono text-[11px] font-bold flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span className="text-[9px] font-mono text-nebula-sage uppercase">
                          {node.layer.replace('_', ' ')}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white pt-1">{node.title}</h4>
                      <p className="text-[11px] text-slate-300 leading-relaxed">{node.description}</p>
                      <div className="text-[10px] text-nebula-sage/90 border-t border-nebula-sage/10 pt-1 mt-1 font-mono">
                        {node.governanceNote}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Human-in-the-Loop Governance Anchor */}
                <div className="p-3.5 rounded-xl bg-gradient-to-r from-emerald-950/30 to-nebula-surface-850 border border-emerald-500/40 flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                  <p className="text-xs text-slate-200 leading-relaxed">
                    <span className="font-bold text-emerald-400 mr-1.5">Supervisory Safeguard:</span>
                    {finaleData.intervention.humanGovernancePrinciple}
                  </p>
                </div>
              </div>
            )}

            {/* STAGE 3: AFTER — TRANSFORMED FUTURE STATE */}
            {isAfterActive && (
              <div className="p-5 rounded-2xl bg-gradient-to-br from-nebula-surface-900 via-nebula-surface-850 to-nebula-surface-950 border border-emerald-500/40 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-emerald-500/20 pb-2.5">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400 animate-spin-slow" />
                    <span>Step 3 of 3 · Autonomous Operational Equilibrium</span>
                  </span>
                  <span className="text-xs text-slate-300 font-mono">
                    {finaleData.after.systemState}
                  </span>
                </div>

                <div>
                  <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                    {finaleData.after.headline}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-200 mt-1 leading-relaxed">
                    {finaleData.after.subheadline}
                  </p>
                </div>

                {/* 3 Transformed Capabilities Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {finaleData.after.capabilities.map((c, idx) => (
                    <div
                      key={c.id}
                      className="p-3.5 rounded-xl bg-nebula-surface-850/90 border border-emerald-500/30 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="w-5 h-5 rounded-md bg-emerald-500/20 text-emerald-400 font-mono text-[11px] font-bold flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span className="text-[9px] font-mono text-emerald-400 px-1.5 py-0.5 rounded bg-emerald-500/10">
                          {c.equilibriumBadge}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white pt-1">{c.title}</h4>
                      <p className="text-[11px] text-slate-300 leading-relaxed">{c.description}</p>
                    </div>
                  ))}
                </div>

                {/* Dual Guarantees: 100% Code Ownership & Workforce Enablement */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="p-3 rounded-xl bg-nebula-surface-900 border border-nebula-sage/20 space-y-1">
                    <div className="flex items-center gap-1.5 text-nebula-teal text-xs font-bold uppercase font-mono">
                      <Lock className="w-3.5 h-3.5 text-nebula-teal" />
                      <span>100% IP & Code Sovereignty</span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {finaleData.ipOwnershipGuarantee}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-nebula-surface-900 border border-nebula-sage/20 space-y-1">
                    <div className="flex items-center gap-1.5 text-nebula-teal text-xs font-bold uppercase font-mono">
                      <GraduationCap className="w-3.5 h-3.5 text-nebula-teal" />
                      <span>Workforce Enablement</span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {finaleData.workforceEnablementSummary}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. Final High-Impact Transformation Message */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-nebula-teal/15 via-nebula-surface-900 to-nebula-plum/15 border border-nebula-teal/30 shadow-xl space-y-2.5 text-center">
        <blockquote className="text-sm sm:text-base text-slate-100 font-medium leading-relaxed italic max-w-3xl mx-auto">
          &ldquo;{finaleData.finalMessage}&rdquo;
        </blockquote>

        <p className="text-xs text-nebula-sage font-mono">
          Phase Zero Diagnostic: {finaleData.phaseZeroCommitment}
        </p>
      </div>

      {/* 4. Action & Navigation Controls */}
      <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
        <button
          onClick={onProceedToLead}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-gradient-to-r from-nebula-teal to-nebula-teal-dark border border-nebula-teal-light text-white text-xs font-bold hover:scale-105 active:scale-95 transition-all shadow-xl glow-teal"
        >
          <span>Reserve Phase Zero Immersion</span>
          <ArrowRight className="w-4 h-4" />
        </button>

        <button
          onClick={onProceedToQA}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-slate-200 text-xs font-semibold hover:bg-nebula-surface-700 hover:text-white transition-all"
        >
          <MessageSquare className="w-4 h-4 text-nebula-sage" />
          <span>Explore Grounded Q&A</span>
        </button>

        <button
          onClick={() => setViewMode(viewMode === 'side_by_side' ? 'auto_choreography' : 'side_by_side')}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-3.5 rounded-xl bg-nebula-surface-850 border border-nebula-sage/15 text-slate-300 text-xs font-medium hover:text-white transition-all"
        >
          <Split className="w-3.5 h-3.5 text-nebula-sage" />
          <span>{viewMode === 'side_by_side' ? 'View Story Arc' : 'Compare Before / After'}</span>
        </button>
      </div>
    </div>
  );
};
