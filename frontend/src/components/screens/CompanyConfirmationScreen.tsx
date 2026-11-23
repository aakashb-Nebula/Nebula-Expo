import React, { useEffect } from 'react';
import { ShieldCheck, AlertCircle, Globe, Building2, ArrowRight, ArrowLeft } from 'lucide-react';
import { motion } from 'framer-motion';
import { voiceService } from '../../services/voiceService';
import { visitorApi } from '../../services/api';

interface CompanyConfirmationScreenProps {
  company: {
    id: string;
    display_name: string;
    verification_status?: string;
    website_domain?: string;
    logo_url?: string | null;
  };
  onConfirm: () => void;
  onBack: () => void;
  isLoading?: boolean;
}

export const CompanyConfirmationScreen: React.FC<CompanyConfirmationScreenProps> = ({
  company,
  onConfirm,
  onBack,
  isLoading = false,
}) => {
  const isVerified = company.verification_status !== 'unverified';

  useEffect(() => {
    voiceService.speak(
      `Confirming ${company.display_name}. Please proceed to select your enterprise domain of interest.`
    );
    return () => {
      voiceService.stop();
    };
  }, [company.display_name]);

  return (
    <div className="max-w-xl mx-auto px-4 py-12 text-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-nebula-surface-900 border border-nebula-sage/20 rounded-3xl p-8 shadow-2xl relative overflow-hidden"
      >
        {/* Glow backdrop */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-48 bg-nebula-teal/20 blur-3xl pointer-events-none rounded-full" />

        {/* Company Logo Display */}
        <div className="mx-auto w-24 h-24 rounded-2xl bg-white/5 border border-white/10 p-3 flex items-center justify-center mb-6 shadow-md">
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
            <Building2 className="w-12 h-12 text-nebula-sage" />
          )}
        </div>

        {/* Verification Status Pill */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold mb-3">
          {isVerified ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-400 bg-emerald-950/60 border border-emerald-800/40 px-3 py-1 rounded-full">
              <ShieldCheck className="w-4 h-4" />
              Verified Enterprise Profile
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-amber-400 bg-amber-950/60 border border-amber-800/40 px-3 py-1 rounded-full">
              <AlertCircle className="w-4 h-4" />
              Unverified / New Enterprise Entry
            </span>
          )}
        </div>

        {/* Company Name */}
        <h2 className="text-2xl sm:text-3xl font-bold text-white mb-2">
          {company.display_name}
        </h2>

        {company.website_domain && (
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-400 mb-6">
            <Globe className="w-3.5 h-3.5 text-slate-500" />
            <span>{company.website_domain}</span>
          </div>
        )}

        {/* Context description */}
        <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed mb-8">
          {isVerified
            ? 'We have pre-indexed operational records, engineering capabilities, and verified improvement opportunities for this organization.'
            : 'We will map this organization against our verified enterprise frameworks and intelligence models.'}
        </p>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={onBack}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-nebula-surface-800 border border-nebula-sage/15 text-slate-300 text-xs font-medium hover:text-white hover:bg-nebula-surface-700 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Select Another Company</span>
          </button>

          <button
            onClick={onConfirm}
            disabled={isLoading}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-gradient-to-r from-nebula-teal to-nebula-teal-dark border border-nebula-teal-light/40 text-white text-xs font-semibold hover:scale-105 active:scale-95 transition-all glow-teal disabled:opacity-50"
          >
            <span>{isLoading ? 'Confirming...' : 'Confirm & Proceed to Domain Focus'}</span>
            <ArrowRight className="w-4 h-4 text-nebula-sage" />
          </button>
        </div>
      </motion.div>
    </div>
  );
};
