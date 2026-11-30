import React, { useState } from 'react';
import { X, Building2, Globe, AlertCircle, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface NewCompanyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: {
    company_name: string;
    industry_domain: string;
    website_url?: string;
    overview?: string;
  }) => void;
  isLoading?: boolean;
}

export const NewCompanyModal: React.FC<NewCompanyModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  isLoading = false,
}) => {
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('manufacturing');
  const [website, setWebsite] = useState('');
  const [overview, setOverview] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSubmit({
      company_name: name.trim(),
      industry_domain: domain,
      website_url: website.trim() || undefined,
      overview: overview.trim() || undefined,
    });
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="relative w-full max-w-lg bg-nebula-surface-900 border border-nebula-sage/20 rounded-2xl shadow-2xl p-6 overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-nebula-sage/15">
            <div className="flex items-center gap-2.5">
              <Building2 className="w-5 h-5 text-nebula-sage" />
              <h3 className="text-base font-semibold text-white">Register Unlisted Enterprise</h3>
            </div>
            <button
              onClick={onClose}
              className="p-1 rounded-lg text-nebula-coolgrey hover:text-white hover:bg-nebula-surface-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Unverified Disclosure Banner */}
          <div className="my-4 p-3.5 rounded-xl bg-nebula-plum/40 border border-nebula-crimson/50 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-nebula-blush flex-shrink-0 mt-0.5" />
            <div className="text-xs text-nebula-blush/90 leading-relaxed">
              <span className="font-semibold text-nebula-blush">Unverified Entry Notice: </span>
              Your organization will be analyzed using general industry patterns and authoritative
              Nebula frameworks. Presentation items will be marked as unverified to ensure factual
              integrity.
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-nebula-warmgrey mb-1.5">
                Organization / Company Name <span className="text-nebula-terracotta">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Apex Precision Technologies"
                className="w-full px-3.5 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white placeholder-nebula-slate text-sm focus:outline-none focus:border-nebula-teal focus:ring-1 focus:ring-nebula-teal transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-nebula-warmgrey mb-1.5">
                Primary Enterprise Domain
              </label>
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white text-sm focus:outline-none focus:border-nebula-teal transition-all"
              >
                <option value="manufacturing">Manufacturing, Engineering & EPC</option>
                <option value="it-saas">Financial Services, FinTech & IT</option>
                <option value="healthcare">Healthcare & Medtech</option>
                <option value="logistics">Logistics, Supply Chain & Fleet</option>
                <option value="agri">Agriculture and Agri-tech</option>
                <option value="education">Education and Research Institutions</option>
                <option value="agencies">Sales Agencies, Traders & Enterprise Sales</option>
                <option value="hospitality">Hospitality, F&B & Retail</option>
                <option value="marketing">Marketing Communications & Digital Media</option>
                <option value="other">Other Enterprise Domains</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-nebula-warmgrey mb-1.5">
                Website URL (optional)
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-nebula-slate absolute left-3 top-3" />
                <input
                  type="url"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white placeholder-nebula-slate text-sm focus:outline-none focus:border-nebula-teal transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-nebula-warmgrey mb-1.5">
                Key Operations or Products (optional)
              </label>
              <textarea
                rows={2}
                value={overview}
                onChange={(e) => setOverview(e.target.value)}
                placeholder="Brief summary of what your company produces or delivers..."
                className="w-full px-3.5 py-2 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white placeholder-nebula-slate text-xs focus:outline-none focus:border-nebula-teal transition-all resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-nebula-sage/10">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-medium text-nebula-coolgrey hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!name.trim() || isLoading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-nebula-teal to-nebula-teal-dark border border-nebula-sage/40 text-white text-xs font-semibold hover:scale-105 active:scale-95 transition-all glow-teal disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5 text-nebula-sage" />
                <span>{isLoading ? 'Registering...' : 'Register & Proceed'}</span>
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
