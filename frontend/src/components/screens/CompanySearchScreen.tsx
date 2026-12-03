import React, { useState, useEffect, useRef, useTransition } from 'react';
import {
  Search,
  Camera,
  ShieldCheck,
  Building2,
  Globe,
  PlusCircle,
  ArrowRight,
  Loader2,
  X,
  Mic,
  MicOff,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { visitorApi } from '../../services/api';
import { assistantBus } from '../../assistant/assistantBus';
import { CompanySearchItem } from '../../types/visitor';
import { voiceService } from '../../services/voiceService';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { NewCompanyModal } from './NewCompanyModal';

interface CompanySearchScreenProps {
  onCompanySelected: (company: { id: string; name: string }) => void;
  onSwitchToCamera: () => void;
  onRegisterNew: (data: {
    company_name: string;
    industry_domain: string;
    website_url?: string;
    overview?: string;
  }) => void;
  isRegistering?: boolean;
  /** start from a sector when the company is not listed (master template, Case C) */
  /** not listed: go on with a sector; the name typed so far comes along (the visitor confirms it there) */
  onChooseSector?: (typedName?: string) => void;
}

export const CompanySearchScreen: React.FC<CompanySearchScreenProps> = ({
  onCompanySelected,
  onSwitchToCamera,
  onRegisterNew,
  isRegistering = false,
  onChooseSector,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CompanySearchItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [, startTransition] = useTransition();

  const {
    isListening,
    transcript,
    utterance,
    error: speechError,
    startListening,
    stopListening,
    isSupported: isSpeechSupported,
  } = useSpeechRecognition();
  const [dismissedSpeechError, setDismissedSpeechError] = useState(false);

  useEffect(() => {
    if (transcript && transcript.trim()) setQuery(transcript.trim());
  }, [transcript]);
  useEffect(() => {
    if (!utterance) return;
    const seq = ++searchSeq.current;
    visitorApi
      .resolveCompany(utterance.text, 'voice')
      .then(async (res) => {
        const items = res.company ? [res.company] : res.candidates.length ? res.candidates : await visitorApi.searchCompanies(utterance.text, 12);
        if (seq === searchSeq.current) setResults(items);
      })
      .catch((err) => console.warn('Voice search failure:', err));
  }, [utterance]);

  useEffect(() => {
    voiceService.speak(
      'Search for your organization among our verified enterprises, or enter a new company name.'
    );
    // Initial fetch of prominent demo enterprises
    performSearch('Aqua', false);
    return () => {
      voiceService.stop();
    };
  }, []);

  // Results always belong to the latest query: a slower, older answer never replaces a newer one.
  const searchSeq = useRef(0);
  const performSearch = async (searchTerm: string, report = true) => {
    const seq = ++searchSeq.current;
    if (!searchTerm.trim()) {
      setResults([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const items = await visitorApi.searchCompanies(searchTerm, 12);
      if (seq !== searchSeq.current) return;
      if (report) assistantBus.emit({ type: 'search', query: searchTerm, count: items.length });
      startTransition(() => {
        setResults(items);
      });
    } catch (err) {
      console.error('Search failure:', err);
    } finally {
      if (seq === searchSeq.current) setIsLoading(false);
    }
  };

  // Enter resolves what was typed with the shared rule; it never takes the first row of an older list.
  const submitTyped = async () => {
    const typed = query.trim();
    if (!typed) return;
    const seq = ++searchSeq.current;
    setIsLoading(true);
    try {
      const res = await visitorApi.resolveCompany(typed, 'search');
      if (seq !== searchSeq.current) return;
      if (res.company) {
        onCompanySelected({ id: res.company.id, name: res.company.display_name });
        return;
      }
      // Round 12: not in the directory: straight on to the sector choice with the name as typed (never saved)
      if (!res.candidates.length && onChooseSector) {
        onChooseSector(typed);
        return;
      }
      setResults(res.candidates.length ? res.candidates : await visitorApi.searchCompanies(typed, 12));
    } catch (err) {
      console.error('Search failure:', err);
    } finally {
      if (seq === searchSeq.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (query.trim()) {
        performSearch(query);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      {/* Search Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <span className="text-xs uppercase tracking-wider text-nebula-sage/70 font-semibold">
            Step 1 · Identify Enterprise
          </span>
          <h2 className="text-2xl font-bold text-white mt-1">Company Search</h2>
          <p className="text-xs text-nebula-warmgrey mt-0.5">
            Select from 378 pre-indexed verified enterprises or register an unlisted company.
          </p>
        </div>

        {/* Camera Switch Pill */}
        <button
          onClick={onSwitchToCamera}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-nebula-surface-900 border border-nebula-sage/20 text-nebula-warmgrey text-xs font-medium hover:border-nebula-teal hover:bg-nebula-teal/15 transition-all self-start sm:self-auto"
        >
          <Camera className="w-4 h-4 text-nebula-sage" />
          <span>Switch to Camera Badge Scanner</span>
        </button>
      </div>

      {/* Search Input Box */}
      <div className="relative mb-6">
        <div className="relative flex items-center">
          <Search className="w-5 h-5 text-nebula-coolgrey absolute left-4 pointer-events-none" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void submitTyped();
              }
            }}
            placeholder="Type or speak company name (e.g. LG, Aqua Group, C.R.I. Pumps)..."
            className="w-full pl-12 pr-24 py-3.5 rounded-2xl bg-nebula-surface-900/90 border border-nebula-sage/20 text-white placeholder-nebula-slate text-sm focus:outline-none focus:border-nebula-teal focus:ring-2 focus:ring-nebula-teal/30 shadow-lg transition-all"
          />

          {/* Voice Input Action */}
          {isSpeechSupported && (
            <button
              type="button"
              onClick={() => (isListening ? stopListening() : startListening())}
              title={isListening ? 'Stop listening' : 'Speak company name'}
              className={`absolute right-10 p-2 rounded-xl transition-all ${
                isListening
                  ? 'text-nebula-blush bg-nebula-blush/20 ring-2 ring-nebula-blush/50 animate-pulse'
                  : 'text-nebula-coolgrey hover:text-nebula-sage hover:bg-white/5'
              }`}
            >
              {isListening ? (
                <Mic className="w-4 h-4 text-nebula-blush" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>
          )}

          {query ? (
            <button
              onClick={() => {
                setQuery('');
                performSearch('Aqua');
              }}
              className="absolute right-3 p-1 text-nebula-coolgrey hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          ) : isLoading ? (
            <Loader2 className="w-4 h-4 text-nebula-sage animate-spin absolute right-3" />
          ) : null}
        </div>

        {/* Live Listening Banner */}
        {isListening && (
          <div className="mt-2 flex items-center justify-between px-4 py-2 rounded-xl bg-nebula-teal/15 border border-nebula-teal/30 text-nebula-sage text-xs font-medium animate-pulse">
            <div className="flex items-center gap-2">
              <Mic className="w-3.5 h-3.5 text-nebula-blush" />
              <span>Listening... Speak company name clearly (e.g. "LG", "Aqua Group", "Texmo")</span>
            </div>
            <button
              type="button"
              onClick={stopListening}
              className="text-xs text-nebula-coolgrey hover:text-white underline ml-2"
            >
              Done
            </button>
          </div>
        )}

        {/* Speech Recognition Error Notice */}
        {speechError && !dismissedSpeechError && (
          <div className="mt-2 flex items-center justify-between px-4 py-2.5 rounded-xl bg-nebula-plum/40 border border-nebula-crimson/40 text-nebula-blush text-xs">
            <span>{speechError}</span>
            <button
              type="button"
              onClick={() => setDismissedSpeechError(true)}
              className="text-xs text-nebula-blush hover:text-white ml-2 underline"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Results List */}
      <div className="space-y-3">
        {results.map((comp) => (
          <motion.div
            key={comp.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            onClick={() => onCompanySelected({ id: comp.id, name: comp.display_name })}
            className="p-4 rounded-2xl bg-nebula-surface-900/80 border border-nebula-sage/15 hover:border-nebula-teal/60 hover:bg-nebula-surface-800/90 transition-all cursor-pointer group flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-center gap-4">
              {/* Logo container */}
              <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 p-1.5 flex items-center justify-center flex-shrink-0">
                {comp.logo_url ? (
                  <img
                    src={visitorApi.getProxiedLogoUrl(comp.logo_url) || comp.logo_url}
                    alt={comp.display_name}
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <Building2 className="w-6 h-6 text-nebula-sage" />
                )}
              </div>

              {/* Company Info */}
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-white group-hover:text-nebula-sage transition-colors">
                    {comp.display_name}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-nebula-sage bg-nebula-teal-dark/60 border border-nebula-teal/40 px-2 py-0.5 rounded-full">
                    <ShieldCheck className="w-3 h-3" />
                    Verified
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-nebula-coolgrey">
                  {comp.website_domain && (
                    <span className="flex items-center gap-1">
                      <Globe className="w-3 h-3 text-nebula-slate" />
                      {comp.website_domain}
                    </span>
                  )}
                  {comp.industries && comp.industries.length > 0 && (
                    <span className="bg-nebula-surface-700/60 px-2 py-0.5 rounded text-[11px] text-nebula-warmgrey">
                      {comp.industries[0]}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Select Action Pill */}
            <div className="flex items-center justify-end sm:justify-center">
              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-nebula-teal/20 text-nebula-sage text-xs font-semibold group-hover:bg-nebula-teal group-hover:text-white transition-all">
                <span>Select Company</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </span>
            </div>
          </motion.div>
        ))}

        {!isLoading && results.length === 0 && (
          <div className="p-8 rounded-2xl bg-nebula-surface-900/40 border border-dashed border-nebula-sage/20 text-center space-y-3">
            <Building2 className="w-10 h-10 text-nebula-slate mx-auto" />
            <h4 className="text-sm font-semibold text-white">No matching enterprise found</h4>
            <p className="text-xs text-nebula-coolgrey max-w-sm mx-auto">
              "{query}" is not currently indexed in our verified database. You can explore as an unlisted enterprise or register company details.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {query.trim() && (
                <button
                  data-testid="search-continue-new"
                  onClick={() =>
                    onChooseSector
                      ? onChooseSector(query.trim())
                      : onCompanySelected({
                          id: `unverified-${Date.now()}`,
                          name: query.trim(),
                        })
                  }
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-nebula-teal text-white text-xs font-semibold hover:bg-nebula-slate transition-all shadow-md"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>Explore as "{query.trim()}"</span>
                </button>
              )}
              <button
                onClick={() => setIsModalOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-nebula-warmgrey text-xs font-semibold hover:text-white hover:border-nebula-teal transition-all"
              >
                <PlusCircle className="w-4 h-4 text-nebula-sage" />
                <span>Register Full Details</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Unlisted Action */}
      <div className="mt-8 pt-6 border-t border-nebula-sage/10 flex flex-col sm:flex-row items-center justify-between gap-4">
        <span className="text-xs text-nebula-coolgrey">
          Representing a company not listed above?
        </span>
        <button
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-nebula-surface-900 border border-nebula-sage/20 text-xs font-medium text-nebula-warmgrey hover:text-white hover:border-nebula-sage/40 transition-colors"
        >
          <PlusCircle className="w-4 h-4 text-nebula-sage" />
          <span>Add Unlisted Organization</span>
        </button>
        {onChooseSector && (
          <button
            data-testid="choose-sector"
            onClick={() => onChooseSector(query.trim())}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-nebula-surface-900 border border-nebula-sage/20 text-xs font-medium text-nebula-warmgrey hover:text-white hover:border-nebula-sage/40 transition-colors"
          >
            <span>Choose your sector instead</span>
          </button>
        )}
      </div>

      {/* New Company Registration Modal */}
      <NewCompanyModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={(data) => {
          setIsModalOpen(false);
          onRegisterNew(data);
        }}
        isLoading={isRegistering}
      />
    </div>
  );
};
