import React, { useEffect, useState } from 'react';
import {
  Film,
  Sparkles,
  ArrowRight,
  Loader2,
  Layers,
  AlertTriangle,
  Play,
  Users,
  CheckCircle2,
  Workflow,
  Database,
  Target,
  ExternalLink,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { visitorApi } from '../../services/api';
import { DomainChoice } from '../../types/visitor';
import { voiceService } from '../../services/voiceService';

interface DomainSelectionScreenProps {
  companyName: string;
  initialDomainId?: string;
  onWatchDomainVideo: (domainId: string, domainName: string) => void;
  onProceedToFilm: () => void;
  isLoading?: boolean;
  /** Explore Industries from the home page: no company film; the primary action returns home. */
  standalone?: boolean;
}

// The ten sectors, shown until GET /visitor/domains answers with the official descriptions. Names only: nothing here
// claims results, figures or solutions.
export const AUTHORITATIVE_DOMAINS: DomainChoice[] = (
  [
    ['manufacturing', 'Manufacturing, Engineering & EPC', 'Plants, foundries, fabrication and EPC contractors.', true, 'AI × Manufacturing'],
    ['it-saas', 'Financial Services, FinTech & IT', 'Banks, insurers, FinTechs and IT companies.', true, 'AI × IT, SaaS & Startups'],
    ['healthcare', 'Healthcare & Medtech', 'Doctors, clinics, hospitals and MedTech companies.', true, 'AI × Hospitals'],
    ['agri', 'Agriculture and Agri-tech', 'Farms, estates, growers and agri-tech companies.', true, 'AI × Agri & Food'],
    ['logistics', 'Logistics, Supply Chain & Fleet', 'Transporters, warehouses, distributors and fleets.', true, 'AI × Logistics & Fleet'],
    ['hospitality', 'Hospitality, F&B & Retail', 'Hotels, restaurants, cafés, stores and chains.', true, 'AI × Hospitality, F&B & Retail'],
    ['agencies', 'Sales Agencies, Traders & Enterprise Sales', 'Sales agencies, traders and enterprise sales teams.', true, 'AI × Agencies & Sales'],
    ['education', 'Education and Research Institutions', 'Schools, colleges, universities and research institutes.', true, 'Nebula × Education'],
    ['marketing', 'Marketing Communications and Digital Media Agencies', 'Ad, PR, content and digital media agencies.', false, 'Fallback to General Transformation Story'],
    ['other', 'Other', 'Your domain isn\'t listed. See the general journey.', true, 'AI × Enterprise Transformation'],
  ] as [string, string, string, boolean, string | undefined][]
).map(([id, name, short, has_film, film_title]) => ({ id, name, short, introduction: '', has_film, film_title, fallback: !has_film, solutions: [], audiences: [] }));

// Authoritative SVG icon paths extracted directly from DICONS in nebula.html
const DICONS: Record<string, string> = {
  education: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6"/>',
  'it-saas': '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4M9 9l-2 2 2 2M15 9l2 2-2 2"/>',
  manufacturing: '<path d="M3 21V11l5 3v-3l5 3v-3l5 3V4h3v17z"/><path d="M7 18h2M12 18h2M17 18h1"/>',
  healthcare: '<path d="M20.5 12.5 12 21l-8.5-8.5A5 5 0 0 1 12 6a5 5 0 0 1 8.5 6.5z"/><path d="M3 13h5l2-3 3 5 2-2h6"/>',
  agencies: '<path d="M3 10v4l11 5V5L3 10zM14 8.5a3.5 3.5 0 0 1 0 7M6 15l1.5 5h3l-1-4"/>',
  hospitality: '<path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18M17 21V3c-2.5 1.5-3.5 4-3.5 7.5 0 2 1.5 3 3.5 3"/>',
  logistics: '<path d="M2 6h11v10H2zM13 9h4l4 4v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  agri: '<path d="M12 21v-9M12 12c0-4 3-7 8-7 0 5-3 8-8 7zM12 15c0-3-2.5-5.5-7-5.5 0 4 2.5 6.5 7 5.5z"/>',
  marketing: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M10 8l5 2.5-5 2.5zM8 20h8M12 16v4"/>',
  other: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
};

export const DomainSelectionScreen: React.FC<DomainSelectionScreenProps> = ({
  companyName,
  initialDomainId,
  onWatchDomainVideo,
  onProceedToFilm,
  isLoading = false,
  standalone = false,
}) => {
  const [domains, setDomains] = useState<DomainChoice[]>(AUTHORITATIVE_DOMAINS);
  const proceedLabel = standalone ? 'Back to home' : `Proceed to ${companyName} Transformation Film`;
  const [selectedId, setSelectedId] = useState<string>(initialDomainId || 'manufacturing');

  useEffect(() => {
    if (initialDomainId) {
      setSelectedId(initialDomainId);
    }
  }, [initialDomainId]);

  useEffect(() => {
    voiceService.speak(
      standalone
        ? "Explore Nebula's ten industries. Choose any industry to see what we build and watch its film."
        : `Explore Nebula's 10 Enterprise Domains. You can inspect any domain, play its original visualization, and continue to ${companyName}'s transformation film at any time.`
    );

    let isMounted = true;
    visitorApi
      .getDomains()
      .then((list) => {
        if (isMounted && Array.isArray(list) && list.length > 0) {
          setDomains(list);
        }
      })
      .catch((err) => {
        console.warn('Backend domain list fallback used:', err);
      });

    return () => {
      isMounted = false;
      voiceService.stop();
    };
  }, [companyName]);

  const selectedDomain = domains.find((d) => d.id === selectedId) || domains[0];

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Top Header Row with Exploration Title & Advance to Film Action */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-nebula-sage/15">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-nebula-teal/15 border border-nebula-teal/30 text-nebula-sage text-xs font-semibold tracking-wide mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{standalone ? 'Explore Industries · Ten industries' : 'Ten industries'}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {standalone ? 'Explore Industries' : 'Industry Domain Exploration'}
          </h2>
          <p className="text-xs sm:text-sm text-nebula-warmgrey mt-1 max-w-2xl leading-relaxed">
            {standalone ? (
              <>Select any of Nebula's ten industries to see what we build, who it is for, and watch its film.</>
            ) : (
              <>Select any of Nebula's 10 original sectors to see what we build, who it is for, and watch the original domain video. Explore multiple domains freely before watching <span className="text-nebula-sage font-semibold">{companyName}</span>'s transformation film.</>
            )}
          </p>
        </div>

        {/* Global Advance to Company-Specific Cinematic Film */}
        <div className="flex-shrink-0">
          <button
            onClick={onProceedToFilm}
            disabled={isLoading}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-gradient-to-r from-nebula-teal to-nebula-teal-dark border border-nebula-sage/50 text-white text-xs font-semibold shadow-lg hover:scale-105 active:scale-95 transition-all glow-teal disabled:opacity-75 disabled:pointer-events-none"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 text-nebula-sage animate-spin" />
                <span>Preparing {companyName} Film...</span>
              </>
            ) : (
              <>
                <span>{proceedLabel}</span>
                <ArrowRight className="w-4 h-4 text-nebula-sage" />
              </>
            )}
          </button>
        </div>
      </div>

      <div className="space-y-8">
          {/* 10 Domain Cards Grid (Original 5-column layout on large screens) */}
          <div>
            <span className="text-xs uppercase tracking-wider text-nebula-coolgrey font-semibold mb-3 block">
              Ten industries
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {domains.map((dom) => {
                const isSelected = selectedId === dom.id;
                const diconSvg = DICONS[dom.id] || DICONS.other;

                return (
                  <motion.div
                    key={dom.id}
                    data-domain={dom.id}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.15 }}
                    onClick={() => {
                      setSelectedId(dom.id);
                      onWatchDomainVideo(dom.id, dom.name);
                    }}
                    className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between relative group ${
                      isSelected
                        ? 'bg-nebula-teal/20 border-nebula-teal ring-2 ring-nebula-teal/40 glow-teal'
                        : 'bg-nebula-surface-900/80 border-nebula-sage/15 hover:border-nebula-sage/40 hover:bg-nebula-surface-800'
                    }`}
                  >
                    <div>
                      {/* Icon & Video Status Badge */}
                      <div className="flex items-center justify-between mb-2">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                            isSelected
                              ? 'bg-nebula-teal text-white'
                              : 'bg-nebula-surface-800 text-nebula-sage group-hover:text-white'
                          }`}
                        >
                          <svg
                            className="w-4 h-4 fill-none stroke-current stroke-2"
                            viewBox="0 0 24 24"
                            dangerouslySetInnerHTML={{ __html: diconSvg }}
                          />
                        </div>

                        <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-nebula-sage bg-nebula-teal-dark/60 border border-nebula-teal/40 px-1.5 py-0.5 rounded-full">
                          <Play className="w-2.5 h-2.5 fill-current" />
                          Film
                        </span>
                      </div>

                      <h3 className="text-xs font-bold text-white line-clamp-1 group-hover:text-nebula-sage transition-colors">
                        {dom.name}
                      </h3>
                      <p className="text-[11px] text-nebula-warmgrey line-clamp-2 mt-1 leading-snug">
                        {dom.short}
                      </p>
                    </div>

                    <div className="mt-3 pt-2 border-t border-nebula-sage/10 flex items-center justify-between">
                      <span className="text-[10px] text-nebula-coolgrey">
                        {dom.solutions?.length ? `${dom.solutions.length} solutions` : 'General'}
                      </span>
                      <span className="text-[10px] font-semibold text-nebula-sage group-hover:underline flex items-center gap-1">
                        <span>Click to Play</span>
                        <Play className="w-2.5 h-2.5 fill-current" />
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>

          {/* Detailed Sector Exploration Panel for Selected Domain */}
          {selectedDomain && (
            <AnimatePresence mode="wait">
              <motion.div
                key={selectedDomain.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25 }}
                className="bg-nebula-surface-900 border border-nebula-sage/20 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden"
              >
                {/* Background glow */}
                <div className="absolute top-0 right-0 w-80 h-80 bg-nebula-teal/10 blur-3xl pointer-events-none rounded-full" />

                <div className="relative z-10 space-y-6">
                  {/* Panel Header */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-nebula-sage/15">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-nebula-teal/20 border border-nebula-teal/40 flex items-center justify-center flex-shrink-0 text-nebula-sage">
                        <svg
                          className="w-6 h-6 fill-none stroke-current stroke-2"
                          viewBox="0 0 24 24"
                          dangerouslySetInnerHTML={{ __html: DICONS[selectedDomain.id] || DICONS.other }}
                        />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-xl sm:text-2xl font-bold text-white">
                            {selectedDomain.name}
                          </h3>
                          {selectedDomain.has_film ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-nebula-sage bg-nebula-teal-dark/60 border border-nebula-teal/40 px-2.5 py-0.5 rounded-full">
                              <Film className="w-3.5 h-3.5" />
                              Original Video Available
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-nebula-blush bg-nebula-plum/60 border border-nebula-crimson/40 px-2.5 py-0.5 rounded-full">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Video Asset Missing in Source HTML
                            </span>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm text-nebula-warmgrey mt-1 max-w-3xl leading-relaxed">
                          {selectedDomain.introduction || selectedDomain.short}
                        </p>
                      </div>
                    </div>

                    {/* Action: Play Original Domain Video */}
                    <div className="flex-shrink-0 flex items-center gap-3">
                      <button
                        onClick={() => onWatchDomainVideo(selectedDomain.id, selectedDomain.name)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-nebula-teal hover:bg-nebula-slate text-white text-xs font-semibold transition-colors shadow-md"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Watch the industry film</span>
                      </button>
                    </div>
                  </div>

                  {/* Two-Column Exploration: Who It's For & Phase Zero Mapping */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Left: Who it's for & Copy */}
                    <div className="space-y-4">
                      {selectedDomain.audiences && selectedDomain.audiences.length > 0 && (
                        <div className="p-4 rounded-2xl bg-nebula-surface-950/60 border border-nebula-sage/10">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-nebula-coolgrey flex items-center gap-1.5 mb-2.5">
                            <Users className="w-3.5 h-3.5 text-nebula-sage" />
                            <span>Who It's For</span>
                          </h4>
                          <div className="flex flex-wrap gap-2">
                            {selectedDomain.audiences.map((aud, i) => (
                              <span
                                key={i}
                                className="px-3 py-1 rounded-lg bg-nebula-surface-800 text-xs font-medium text-nebula-warmgrey border border-nebula-sage/15"
                              >
                                {aud}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Domain Headline Copy */}
                      {selectedDomain.story?.copy && (
                        <div className="p-4 rounded-2xl bg-nebula-teal/10 border border-nebula-teal/20 space-y-2">
                          <span className="text-[10px] uppercase tracking-wider text-nebula-sage font-semibold">
                            {selectedDomain.story.copy.eyebrow || 'Sector Architecture'}
                          </span>
                          <h4 className="text-sm sm:text-base font-semibold text-white leading-snug">
                            {selectedDomain.story.copy.h ? selectedDomain.story.copy.h.join('') : 'Software built around your operations.'}
                          </h4>
                          <p className="text-xs text-nebula-warmgrey leading-relaxed">
                            {selectedDomain.story.copy.sub}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Right: What we map in Phase Zero */}
                    {selectedDomain.story && (
                      <div className="p-5 rounded-2xl bg-nebula-surface-950/60 border border-nebula-sage/15 space-y-3.5">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-nebula-sage flex items-center gap-1.5">
                          <Target className="w-3.5 h-3.5" />
                          <span>What We Map in Phase Zero Immersion</span>
                        </h4>

                        {selectedDomain.story.centre && (
                          <div className="text-xs text-nebula-warmgrey">
                            <strong className="text-white">Focal Operation:</strong> {selectedDomain.story.centre}
                          </div>
                        )}

                        {selectedDomain.story.depts && selectedDomain.story.depts.length > 0 && (
                          <div>
                            <span className="text-[11px] text-nebula-coolgrey block mb-1">Departments Mapped:</span>
                            <div className="flex flex-wrap gap-1.5">
                              {selectedDomain.story.depts.map((d, i) => (
                                <span key={i} className="px-2 py-0.5 rounded bg-nebula-surface-800 text-[11px] text-nebula-warmgrey">
                                  {d}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {selectedDomain.story.flows && selectedDomain.story.flows.length > 0 && (
                          <div>
                            <span className="text-[11px] text-nebula-coolgrey block mb-1">Workflows Automated:</span>
                            <div className="flex flex-wrap gap-1.5">
                              {selectedDomain.story.flows.map((f, i) => (
                                <span key={i} className="px-2 py-0.5 rounded bg-nebula-teal/15 text-[11px] text-nebula-sage border border-nebula-teal/20">
                                  {f}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {selectedDomain.story.systems && selectedDomain.story.systems.length > 0 && (
                          <div>
                            <span className="text-[11px] text-nebula-coolgrey block mb-1">Connected Systems:</span>
                            <div className="flex flex-wrap gap-1.5">
                              {selectedDomain.story.systems.map((s, i) => (
                                <span key={i} className="px-2 py-0.5 rounded bg-nebula-surface-800 text-[11px] text-nebula-warmgrey">
                                  {s}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                      </div>
                    )}
                  </div>

                  {/* Bottom Row: What We Build (Solutions list from original HTML) */}
                  {selectedDomain.solutions && selectedDomain.solutions.length > 0 && (
                    <div className="pt-4 border-t border-nebula-sage/15 space-y-3">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-nebula-coolgrey flex items-center gap-1.5">
                        <Workflow className="w-3.5 h-3.5 text-nebula-sage" />
                        <span>What We Build · Domain Specific Solutions</span>
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                        {selectedDomain.solutions.map((sol, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-xl bg-nebula-surface-950/70 border border-nebula-sage/15 flex flex-col justify-between"
                          >
                            <span className="text-xs font-bold text-white mb-1">
                              {sol.title}
                            </span>
                            {sol.description && (
                              <p className="text-[11px] text-nebula-coolgrey leading-snug">
                                {sol.description}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Bottom Action Footer */}
                  <div className="pt-4 border-t border-nebula-sage/15 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <span className="text-xs text-nebula-coolgrey">
                      {standalone
                        ? 'Explore any industry above, or return home to explore your own organisation.'
                        : 'Explore any sector above or continue to the company-specific ECI film.'}
                    </span>

                    <button
                      onClick={onProceedToFilm}
                      disabled={isLoading}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-nebula-surface-800 hover:bg-nebula-teal/20 border border-nebula-sage/30 text-xs font-semibold text-white transition-all shadow disabled:opacity-75 disabled:pointer-events-none"
                    >
                      {isLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 text-nebula-sage animate-spin" />
                          <span>Preparing Film...</span>
                        </>
                      ) : (
                        <>
                          <span>{proceedLabel}</span>
                          <ArrowRight className="w-4 h-4 text-nebula-sage" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          )}
        </div>
    </div>
  );
};
