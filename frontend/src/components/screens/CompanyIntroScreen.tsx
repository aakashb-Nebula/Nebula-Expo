import React, { useEffect, useState } from 'react';
import { ShieldCheck, AlertCircle, Globe, Building2, ArrowRight, Layers, Sparkles, Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { visitorApi } from '../../services/api';
import { voiceService } from '../../services/voiceService';

interface CompanyIntroScreenProps {
  company: {
    id: string;
    display_name: string;
    verification_status?: string;
    website_domain?: string;
    logo_url?: string | null;
    legal_name?: string;
    industries?: string[];
  };
  executiveSummary?: string;
  onProceedToDomains: () => void;
  onSkipToFilm: () => void;
}

export const CompanyIntroScreen: React.FC<CompanyIntroScreenProps> = ({
  company,
  executiveSummary,
  onProceedToDomains,
  onSkipToFilm,
}) => {
  const isVerified = company.verification_status !== 'unverified';
  const [countdown, setCountdown] = useState<number>(12);

  useEffect(() => {
    voiceService.speak(
      `Presenting operational intelligence for ${company.display_name}. Please proceed to explore Nebula's 10 Enterprise Domains or launch your company-specific transformation film.`
    );
    return () => {
      voiceService.stop();
    };
  }, [company.display_name]);

  useEffect(() => {
    if (countdown <= 0) {
      onProceedToDomains();
      return;
    }
    const timer = setTimeout(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdown, onProceedToDomains]);

  const industryTags =
    company.industries && company.industries.length > 0
      ? company.industries
      : ['Enterprise Operations', 'Core Industry Operations'];

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="bg-nebula-surface-900 border border-nebula-sage/20 rounded-3xl p-6 sm:p-10 shadow-2xl relative overflow-hidden"
      >
        {/* Background ambient gradient */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-nebula-teal/15 blur-3xl pointer-events-none rounded-full" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-nebula-plum/20 blur-3xl pointer-events-none rounded-full" />

        <div className="relative z-10">
          {/* Header row */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-nebula-sage/15">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 p-2 flex items-center justify-center flex-shrink-0 shadow-inner">
                {company.logo_url ? (
                  <img
                    src={visitorApi.getProxiedLogoUrl(company.logo_url) || company.logo_url}
                    alt={company.display_name}
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <Building2 className="w-8 h-8 text-nebula-sage" />
                )}
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl sm:text-3xl font-bold text-white">
                    {company.display_name}
                  </h1>
                  {isVerified ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 bg-emerald-950/60 border border-emerald-800/40 px-2.5 py-0.5 rounded-full">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Verified Profile
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400 bg-amber-950/60 border border-amber-800/40 px-2.5 py-0.5 rounded-full">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Unverified
                    </span>
                  )}
                </div>

                {company.legal_name && (
                  <p className="text-xs text-slate-400 mt-0.5">{company.legal_name}</p>
                )}
              </div>
            </div>

            {company.website_domain && (
              <a
                href={
                  company.website_domain.startsWith('http')
                    ? company.website_domain
                    : `https://${company.website_domain}`
                }
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-nebula-surface-800 text-xs text-slate-300 hover:text-white border border-nebula-sage/15 transition-colors"
              >
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                <span>{company.website_domain}</span>
              </a>
            )}
          </div>

          {/* Operational Overview Body */}
          <div className="py-6 space-y-4">
            <h3 className="text-xs uppercase tracking-wider text-nebula-sage/80 font-semibold flex items-center gap-2">
              <Layers className="w-4 h-4 text-nebula-sage" />
              <span>Operational Understanding & Synthesis</span>
            </h3>

            <p className="text-sm sm:text-base text-slate-200 leading-relaxed bg-nebula-surface-950/40 p-5 rounded-2xl border border-nebula-sage/10">
              {executiveSummary ||
                `${company.display_name} operational and technical profile synthesized from verified business records, corporate disclosures, and domain footprint. Nebula's intelligence engine has mapped key opportunities directly to Enterprise Transformation services and Upskill capability courses.`}
            </p>

            {/* Industry / Category Tags */}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <span className="text-xs text-slate-400 mr-2">Identified Operations:</span>
              {industryTags.map((tag, idx) => (
                <span
                  key={idx}
                  className="px-3 py-1 rounded-lg bg-nebula-teal/15 border border-nebula-teal/30 text-xs font-medium text-nebula-sage"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>

          {/* Navigation Action Buttons: Explore Domains or Skip Direct to Film */}
          <div className="pt-6 border-t border-nebula-sage/15 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-3.5 h-3.5 text-nebula-sage animate-spin" />
              <span>
                Advancing to 10 Domain Exploration in <strong className="text-white font-mono">{countdown}s</strong>
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
              <button
                onClick={onSkipToFilm}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-nebula-surface-800 hover:bg-nebula-surface-700 border border-nebula-sage/20 text-xs font-medium text-slate-300 hover:text-white transition-all"
              >
                <span>Direct to {company.display_name} Film</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                onClick={onProceedToDomains}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-2.5 rounded-xl bg-gradient-to-r from-nebula-teal to-nebula-teal-dark border border-nebula-teal-light/50 text-white text-xs font-semibold shadow-lg hover:scale-105 active:scale-95 transition-all glow-teal"
              >
                <Sparkles className="w-4 h-4 text-nebula-sage" />
                <span>Explore 10 Enterprise Domains</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
