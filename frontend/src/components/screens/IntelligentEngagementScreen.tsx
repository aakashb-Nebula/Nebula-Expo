import React, { useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Cpu,
  Sparkles,
  Layers,
  Activity,
  TrendingUp,
  Compass,
  MessageSquare,
  AlertTriangle,
  Server,
  Database,
  Lock,
  GraduationCap,
  ChevronRight,
  Info,
  Check,
  RotateCcw,
  BookOpen,
  Workflow,
  ChevronDown,
  Building2,
  Calendar,
} from 'lucide-react';
import {
  IntelligentEngagementModel,
  AuthoritativeNebulaService,
  AuthoritativeUpskillCourse,
} from '../../utils/intelligentEngagement';
import { NebulaLogo } from '../NebulaLogo';

interface IntelligentEngagementScreenProps {
  engagementData: IntelligentEngagementModel;
  onProceedToLead: (intent?: string) => void;
  onProceedToQA: () => void;
  onBackToPresentation: () => void;
}

type EngagementActiveTab = 'recommended' | 'all_services' | 'upskill' | 'delivery_model';

export const IntelligentEngagementScreen: React.FC<IntelligentEngagementScreenProps> = ({
  engagementData,
  onProceedToLead,
  onProceedToQA,
  onBackToPresentation,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<EngagementActiveTab>('recommended');
  const [expandedServiceId, setExpandedServiceId] = useState<string | null>(
    engagementData.recommendedServices[0]?.service.id || null
  );
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(
    engagementData.recommendedUpskillCourses[0]?.course.id || null
  );
  const [selectedServiceCategory, setSelectedServiceCategory] = useState<string>('all');

  const fadeVariant = {
    initial: { opacity: 0, y: prefersReducedMotion ? 0 : 10 },
    animate: { opacity: 1, y: 0, transition: { duration: 0.35, ease: 'easeOut' } },
    exit: { opacity: 0, y: prefersReducedMotion ? 0 : -6, transition: { duration: 0.2 } },
  };

  const filteredAllServices =
    selectedServiceCategory === 'all'
      ? engagementData.allServices
      : engagementData.allServices.filter((s) => s.category === selectedServiceCategory);

  return (
    <div className="relative w-full max-w-7xl mx-auto px-2 sm:px-4 py-3 min-h-[calc(100vh-68px)] flex flex-col justify-between overflow-hidden">
      <div className="space-y-4">
        {/* 1. Header Transition Banner */}
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-nebula-surface-900 via-nebula-surface-850 to-nebula-surface-900 border border-nebula-teal/30 shadow-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <NebulaLogo showMark={false} wordmarkHeight={20} />
              <span className="text-[10px] font-mono uppercase tracking-widest text-nebula-teal font-bold px-2.5 py-0.5 rounded-full bg-nebula-teal/15 border border-nebula-teal/30 flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-nebula-teal" />
                <span>Intelligent Engagement Chapter</span>
              </span>
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-300 px-2 py-0.5 rounded-full bg-nebula-surface-800 border border-nebula-sage/20">
                {engagementData.domainName}
              </span>
            </div>

            {/* Evidence Safeguard Tag */}
            <div className="flex items-center gap-1.5">
              <span
                className={`text-[10px] font-mono uppercase font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                  engagementData.isIllustrative
                    ? 'bg-amber-950/60 border border-amber-800/40 text-amber-300'
                    : 'bg-emerald-950/60 border border-emerald-800/40 text-emerald-400'
                }`}
              >
                {engagementData.isIllustrative ? (
                  <>
                    <Info className="w-3 h-3 text-amber-400" />
                    <span>Illustrative Recommendation</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    <span>Verified Enterprise Opportunity</span>
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pt-1">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight flex items-center gap-2">
                <span>{engagementData.companyName}</span>
                <span className="text-nebula-sage font-light">·</span>
                <span className="text-nebula-teal">Personalized Nebula Capabilities</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed max-w-4xl">
                {engagementData.transitionMessage}
              </p>
            </div>

            {/* Return to Cinematic Film Shortcut */}
            <button
              onClick={onBackToPresentation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-slate-300 text-xs font-semibold hover:bg-nebula-surface-700 hover:text-white transition-all whitespace-nowrap"
              title="Return to Presentation"
            >
              <RotateCcw className="w-3.5 h-3.5 text-nebula-sage" />
              <span>Back to Film</span>
            </button>
          </div>

          {/* Interactive Navigation Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 border-t border-nebula-sage/15 pt-3">
            <button
              onClick={() => setActiveTab('recommended')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                activeTab === 'recommended'
                  ? 'bg-nebula-teal text-white shadow-md glow-teal'
                  : 'bg-nebula-surface-800 text-slate-300 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Recommended for {engagementData.companyName}</span>
            </button>

            <button
              onClick={() => setActiveTab('all_services')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                activeTab === 'all_services'
                  ? 'bg-nebula-teal text-white shadow-md glow-teal'
                  : 'bg-nebula-surface-800 text-slate-300 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>All 9 Core Services</span>
            </button>

            <button
              onClick={() => setActiveTab('upskill')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                activeTab === 'upskill'
                  ? 'bg-nebula-teal text-white shadow-md glow-teal'
                  : 'bg-nebula-surface-800 text-slate-300 hover:text-white'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Workforce Upskill (23 Courses)</span>
            </button>

            <button
              onClick={() => setActiveTab('delivery_model')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                activeTab === 'delivery_model'
                  ? 'bg-nebula-teal text-white shadow-md glow-teal'
                  : 'bg-nebula-surface-800 text-slate-300 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>4-Step Delivery & IP Sovereignty</span>
            </button>
          </div>
        </div>

        {/* 2. Main Tab Body */}
        <AnimatePresence mode="wait">
          {/* ================================================================= */}
          {/* TAB 1: RECOMMENDED FOR THIS COMPANY                               */}
          {/* ================================================================= */}
          {activeTab === 'recommended' && (
            <motion.div key="recommended" {...fadeVariant} className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-xs font-mono uppercase text-nebula-sage font-bold tracking-wider">
                  Targeted Capabilities Aligned to: <span className="text-white">{engagementData.centralChallengeAnchor}</span>
                </div>
                <span className="text-[11px] text-slate-400 font-mono">
                  {engagementData.recommendedServices.length} Prioritized Service Modules
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {engagementData.recommendedServices.map((rec) => {
                  const isExpanded = expandedServiceId === rec.service.id;
                  return (
                    <div
                      key={rec.service.id}
                      className={`p-4 rounded-2xl transition-all duration-300 border ${
                        rec.isPrimaryAnchor
                          ? 'bg-gradient-to-br from-nebula-teal/15 via-nebula-surface-900 to-nebula-surface-950 border-nebula-teal/50 shadow-xl'
                          : 'bg-nebula-surface-900/90 border-nebula-sage/20'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-nebula-teal font-bold px-2 py-0.5 rounded-md bg-nebula-teal/15">
                              {rec.service.category}
                            </span>
                            {rec.isPrimaryAnchor && (
                              <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-bold px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30">
                                Primary Entry Anchor
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-bold text-white tracking-tight">
                            {rec.service.name}
                          </h3>
                        </div>

                        <button
                          onClick={() => setExpandedServiceId(isExpanded ? null : rec.service.id)}
                          className="p-1.5 rounded-lg bg-nebula-surface-800 text-slate-300 hover:text-white transition-colors"
                          title="Toggle Service Details"
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                          />
                        </button>
                      </div>

                      <p className="text-xs text-slate-200 mt-2 leading-relaxed">
                        {rec.service.description}
                      </p>

                      {/* Targeted Relevance Explanations */}
                      <div className="mt-3 space-y-2 border-t border-nebula-sage/15 pt-3 text-xs">
                        <div className="p-2.5 rounded-xl bg-nebula-surface-850/80 border border-nebula-sage/15 space-y-1">
                          <span className="text-[10px] font-mono uppercase text-nebula-teal font-bold tracking-wider">
                            Why Relevant to {engagementData.companyName}:
                          </span>
                          <p className="text-slate-200 leading-relaxed text-[11px]">
                            {rec.relevanceReason}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="p-2 rounded-xl bg-nebula-surface-850/60 border border-nebula-sage/10 text-[11px] text-slate-300">
                            <span className="text-emerald-400 font-semibold mr-1">Capability:</span>
                            <span>{rec.capabilityIntroduced}</span>
                          </div>
                          <div className="p-2 rounded-xl bg-nebula-surface-850/60 border border-nebula-sage/10 text-[11px] text-slate-300">
                            <span className="text-nebula-teal font-semibold mr-1">Phase Fit:</span>
                            <span>{rec.transformationRole}</span>
                          </div>
                        </div>

                        {/* Expandable Core Capabilities from KB */}
                        {isExpanded && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="pt-2 border-t border-nebula-sage/15 space-y-1.5"
                          >
                            <span className="text-[10px] font-mono uppercase text-slate-400 font-bold">
                              Underlying Verified Technical Capabilities:
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {rec.service.coreCapabilities.map((cap, cIdx) => (
                                <span
                                  key={cIdx}
                                  className="px-2 py-0.5 rounded-md bg-nebula-surface-800 text-[10px] text-slate-200 font-mono border border-nebula-sage/20"
                                >
                                  {cap}
                                </span>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* ================================================================= */}
          {/* TAB 2: ALL 9 AUTHORITATIVE CORE SERVICES                          */}
          {/* ================================================================= */}
          {activeTab === 'all_services' && (
            <motion.div key="all_services" {...fadeVariant} className="space-y-4">
              {/* Category Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
                {['all', 'Enterprise AI', 'Consulting & Strategy', 'Engineering', 'Automation', 'Education & Capability'].map(
                  (cat) => (
                    <button
                      key={cat}
                      onClick={() => setSelectedServiceCategory(cat)}
                      className={`px-3 py-1 rounded-xl font-medium transition-colors whitespace-nowrap ${
                        selectedServiceCategory === cat
                          ? 'bg-nebula-teal text-white glow-teal'
                          : 'bg-nebula-surface-850 text-slate-400 hover:text-white border border-nebula-sage/15'
                      }`}
                    >
                      {cat === 'all' ? 'All 9 Services' : cat}
                    </button>
                  )
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {filteredAllServices.map((svc) => (
                  <div
                    key={svc.id}
                    className="p-4 rounded-2xl bg-nebula-surface-900 border border-nebula-sage/20 space-y-2 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-[10px] font-mono uppercase text-nebula-teal font-bold px-2 py-0.5 rounded bg-nebula-teal/15">
                          {svc.category}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {svc.id.toUpperCase()}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-white tracking-tight mt-1">
                        {svc.name}
                      </h3>
                      <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                        {svc.description}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-nebula-sage/15 space-y-1 text-[11px]">
                      <div className="text-nebula-sage/90 font-mono text-[10px]">
                        Transformation Scope:
                      </div>
                      <div className="text-slate-300 text-[10px] font-medium">
                        {svc.transformationPhaseFit}
                      </div>
                      <div className="flex flex-wrap gap-1 pt-1">
                        {svc.coreCapabilities.map((cap, idx) => (
                          <span
                            key={idx}
                            className="text-[9px] px-1.5 py-0.5 rounded bg-nebula-surface-800 text-slate-300 font-mono border border-nebula-sage/10"
                          >
                            {cap}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {/* ================================================================= */}
          {/* TAB 3: WORKFORCE UPSKILL PATHWAYS (23 COURSES)                    */}
          {/* ================================================================= */}
          {activeTab === 'upskill' && (
            <motion.div key="upskill" {...fadeVariant} className="space-y-4">
              <div className="p-4 rounded-2xl bg-gradient-to-r from-nebula-teal/15 via-nebula-surface-900 to-nebula-surface-950 border border-nebula-teal/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    The Dual-Pathway Model: Technology Deployed · Workforce Enabled
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                    Nebula’s 23-course catalogue proves capability through shipped capstone work, ensuring {engagementData.companyName}’s internal teams own and extend the intelligent systems.
                  </p>
                </div>
                <div className="text-right whitespace-nowrap">
                  <span className="text-xs font-mono font-bold text-nebula-teal px-2.5 py-1 rounded-full bg-nebula-teal/15 border border-nebula-teal/30">
                    23 Courses · 149 Micro-Modules
                  </span>
                </div>
              </div>

              {/* Recommended Courses Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {engagementData.recommendedUpskillCourses.map((rec) => {
                  const isExpanded = expandedCourseId === rec.course.id;
                  return (
                    <div
                      key={rec.course.id}
                      className="p-4 rounded-2xl bg-nebula-surface-900 border border-nebula-sage/20 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-[10px] font-mono uppercase text-nebula-teal font-bold px-2 py-0.5 rounded bg-nebula-teal/15">
                              {rec.course.categoryLabel}
                            </span>
                            <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-800/40">
                              {rec.course.moduleCount} Modules
                            </span>
                          </div>
                          <h4 className="text-sm font-bold text-white tracking-tight">
                            {rec.course.title}
                          </h4>
                        </div>

                        <button
                          onClick={() => setExpandedCourseId(isExpanded ? null : rec.course.id)}
                          className="p-1.5 rounded-lg bg-nebula-surface-800 text-slate-300 hover:text-white transition-colors"
                          title="Toggle Course Syllabus"
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                          />
                        </button>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed">
                        {rec.course.shortOverview}
                      </p>

                      <div className="p-2.5 rounded-xl bg-nebula-surface-850 border border-nebula-sage/15 space-y-1 text-xs">
                        <div className="text-[10px] font-mono text-nebula-teal uppercase font-bold">
                          Target Role: <span className="text-white">{rec.roleAudience}</span>
                        </div>
                        <p className="text-slate-200 text-[11px] leading-relaxed">
                          {rec.whyRelevant}
                        </p>
                      </div>

                      {/* Expandable Module Syllabus */}
                      {isExpanded && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="pt-2 border-t border-nebula-sage/15 space-y-2 text-xs"
                        >
                          <div className="text-[10px] font-mono uppercase text-slate-400 font-bold">
                            Representative Course Modules:
                          </div>
                          <div className="space-y-1">
                            {rec.course.sampleModules.map((mod, mIdx) => (
                              <div
                                key={mIdx}
                                className="flex items-center gap-2 text-[11px] text-slate-300 bg-nebula-surface-800/50 p-1.5 rounded-lg"
                              >
                                <span className="w-4 h-4 rounded-full bg-nebula-teal/20 text-nebula-teal font-mono text-[9px] flex items-center justify-center font-bold">
                                  {mIdx + 1}
                                </span>
                                <span>{mod}</span>
                              </div>
                            ))}
                          </div>
                          <div className="text-[10px] text-emerald-400 font-mono pt-1">
                            Capstone Proving Ground: {rec.course.capstoneOutcome}
                          </div>
                        </motion.div>
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* ================================================================= */}
          {/* TAB 4: 4-STEP DELIVERY & SOVEREIGNTY GUARANTEES                   */}
          {/* ================================================================= */}
          {activeTab === 'delivery_model' && (
            <motion.div key="delivery_model" {...fadeVariant} className="space-y-4">
              {/* 4 Delivery Steps */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {engagementData.deliverySteps.map((step) => (
                  <div
                    key={step.stepNumber}
                    className="p-4 rounded-2xl bg-nebula-surface-900 border border-nebula-sage/20 space-y-2"
                  >
                    <div className="w-7 h-7 rounded-lg bg-nebula-teal/20 text-nebula-teal font-mono font-bold flex items-center justify-center text-xs">
                      0{step.stepNumber}
                    </div>
                    <h4 className="text-sm font-bold text-white tracking-tight">
                      {step.title}
                    </h4>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                ))}
              </div>

              {/* Guarantees Box */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-2">
                <div className="p-4 rounded-2xl bg-gradient-to-br from-nebula-surface-900 to-nebula-surface-950 border border-nebula-teal/30 space-y-2">
                  <div className="flex items-center gap-2 text-nebula-teal font-bold text-xs uppercase font-mono">
                    <Lock className="w-4 h-4 text-nebula-teal" />
                    <span>100% IP & Code Ownership</span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {engagementData.ipOwnershipGuarantee}
                  </p>
                  <div className="text-[10px] font-mono text-nebula-sage">
                    Nebula Delivery Principle: Client Sovereignty & Zero Vendor Lock-in
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/30 to-nebula-surface-900 border border-emerald-500/40 space-y-2">
                  <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase font-mono">
                    <Calendar className="w-4 h-4 text-emerald-400" />
                    <span>Phase Zero Immersion Diagnostic</span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {engagementData.phaseZeroImmersionSummary}
                  </p>
                  <div className="text-[10px] font-mono text-emerald-400/90">
                    Immediate Engagement: Eight-hour on-site or virtual diagnostic with leadership
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 3. Conversion Actions Footer */}
      <div className="relative z-20 w-full mt-4 py-3 px-4 rounded-2xl bg-nebula-surface-900/95 border border-nebula-sage/20 backdrop-blur-xl shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-nebula-teal/20 text-nebula-teal flex items-center justify-center flex-shrink-0">
            <Building2 className="w-5 h-5 text-nebula-teal" />
          </div>
          <div>
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <span>Ready to explore Phase Zero for {engagementData.companyName}?</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Zero capital risk · 8-hour diagnostic mapping real operational tasks and baseline ROI
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
          <button
            onClick={() => onProceedToLead('phase_zero')}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-nebula-teal to-nebula-teal-dark border border-nebula-teal-light text-white text-xs font-bold hover:scale-105 active:scale-95 transition-all shadow-xl glow-teal"
          >
            <span>Reserve Phase Zero Immersion</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            onClick={onProceedToQA}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-slate-200 text-xs font-semibold hover:bg-nebula-surface-700 hover:text-white transition-all"
          >
            <MessageSquare className="w-4 h-4 text-nebula-sage" />
            <span>Ask Grounded Q&A</span>
          </button>

          <button
            onClick={() => onProceedToLead('contact')}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-nebula-surface-850 border border-nebula-sage/15 text-slate-400 text-xs font-medium hover:text-white transition-all"
          >
            <span>Connect & Feedback</span>
          </button>
        </div>
      </div>
    </div>
  );
};
