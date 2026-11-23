import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Search, Sparkles, X, AlertCircle, ShieldCheck, ArrowRight, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { visitorApi } from '../../services/api';
import { voiceService } from '../../services/voiceService';
import { CompanySearchItem } from '../../types/visitor';

interface VoiceIdentificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCompanyIdentified: (company: { id: string; name: string }) => void;
  onSwitchToSearch: () => void;
}

// Well-known acronym & alias normalization dictionary
const VOICE_ALIASES: Record<string, string> = {
  lg: 'LG Electronics',
  'l g': 'LG Electronics',
  aqua: 'Aqua Group',
  'aqua group': 'Aqua Group',
  'aqua pumps': 'Aqua Group',
  kaar: 'KaarTech',
  kaartech: 'KaarTech',
  'car tech': 'KaarTech',
  thriveni: 'Thriveni',
  'tree venny': 'Thriveni',
  cri: 'CRI Pumps',
  'c r i': 'CRI Pumps',
  'cri pumps': 'CRI Pumps',
  apex: 'Apex Coco and Solar Energy',
  'apex coco': 'Apex Coco and Solar Energy',
  tcs: 'Tata Consultancy Services',
  't c s': 'Tata Consultancy Services',
  'l&t': 'Larsen & Toubro',
  lt: 'Larsen & Toubro',
  'l and t': 'Larsen & Toubro',
  wipro: 'Wipro Limited',
  infosys: 'Infosys',
  titan: 'Titan Company',
};

export const VoiceIdentificationModal: React.FC<VoiceIdentificationModalProps> = ({
  isOpen,
  onClose,
  onCompanyIdentified,
  onSwitchToSearch,
}) => {
  const {
    isListening,
    transcript,
    error: speechError,
    startListening,
    stopListening,
    isSupported,
  } = useSpeechRecognition();

  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [candidates, setCandidates] = useState<CompanySearchItem[]>([]);
  const [statusMessage, setStatusMessage] = useState<string>('Listening for your organization name...');
  const autoAdvanceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Activate microphone immediately upon opening
  useEffect(() => {
    if (isOpen) {
      setCandidates([]);
      setStatusMessage('Listening for your organization name...');
      voiceService.speak('Please speak your company or organization name.');
      startListening();
    } else {
      stopListening();
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    }

    return () => {
      stopListening();
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    };
  }, [isOpen]);

  // When speech transcript updates, search instantly
  useEffect(() => {
    if (!transcript || !transcript.trim()) return;

    const spokenRaw = transcript.trim();
    const spokenLower = spokenRaw.toLowerCase().replace(/[^a-z0-9\s]/g, '');

    // Check alias normalization
    const mappedAlias = VOICE_ALIASES[spokenLower] || VOICE_ALIASES[spokenRaw.toLowerCase()];
    const queryTerm = mappedAlias || spokenRaw;

    setStatusMessage(`Recognized: "${spokenRaw}". Searching...`);
    setIsSearching(true);

    visitorApi
      .searchCompanies(queryTerm, 5)
      .then((results) => {
        setIsSearching(false);
        setCandidates(results);

        if (results.length > 0) {
          const top = results[0];
          // Check for high confidence match
          const topLower = top.display_name.toLowerCase();
          const queryLower = queryTerm.toLowerCase();

          if (
            topLower.includes(queryLower) ||
            queryLower.includes(topLower) ||
            mappedAlias ||
            results.length === 1
          ) {
            setStatusMessage(`Identified ${top.display_name}. Preparing your experience...`);
            voiceService.speak(`Identified ${top.display_name}. Preparing your company experience.`);

            // Confident automatic advance after brief confirmation pause
            autoAdvanceTimerRef.current = setTimeout(() => {
              onCompanyIdentified({
                id: top.id,
                name: top.display_name,
              });
              onClose();
            }, 1200);
          } else {
            setStatusMessage(`Found ${results.length} matching organizations. Please select your company.`);
          }
        } else {
          setStatusMessage(`No exact match for "${spokenRaw}". Try again or search manually.`);
        }
      })
      .catch((err) => {
        setIsSearching(false);
        console.warn('Voice company search error:', err);
      });
  }, [transcript, onCompanyIdentified, onClose]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          className="w-full max-w-lg bg-[#070d14] border border-cyan-500/40 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden flex flex-col items-center text-center space-y-6"
        >
          {/* Top Right Close */}
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Central Pulsating Microphone Visualizer */}
          <div className="relative my-2">
            <div
              className={`w-24 h-24 rounded-full flex items-center justify-center transition-all ${
                isListening
                  ? 'bg-gradient-to-tr from-cyan-600 to-teal-400 shadow-2xl shadow-cyan-500/50 scale-105'
                  : 'bg-slate-800 border border-slate-700'
              }`}
            >
              {isListening ? (
                <Mic className="w-10 h-10 text-black animate-pulse" />
              ) : (
                <MicOff className="w-10 h-10 text-slate-400" />
              )}
            </div>

            {/* Concentric Voice Waves */}
            {isListening && (
              <>
                <div className="absolute inset-0 rounded-full border-2 border-cyan-400/40 animate-ping pointer-events-none" />
                <div
                  className="absolute -inset-3 rounded-full border border-teal-400/20 animate-pulse pointer-events-none"
                  style={{ animationDuration: '2s' }}
                />
              </>
            )}
          </div>

          {/* Spoken Text Display */}
          <div className="space-y-2 max-w-sm">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-950/80 border border-cyan-500/30 text-cyan-300 text-xs font-mono uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>Instant Voice Recognition</span>
            </div>

            <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              {transcript ? `"${transcript}"` : 'Say your company name'}
            </h3>

            <p className="text-xs text-slate-400 leading-relaxed font-mono">
              {statusMessage}
            </p>
          </div>

          {/* Results Candidate List if multiple or manual pick */}
          {candidates.length > 0 && (
            <div className="w-full space-y-2 pt-2 text-left">
              <div className="text-[11px] font-mono uppercase text-slate-400 px-1">
                Matched Organizations:
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {candidates.map((cand) => (
                  <button
                    key={cand.id}
                    onClick={() => {
                      if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
                      onCompanyIdentified({
                        id: cand.id,
                        name: cand.display_name,
                      });
                      onClose();
                    }}
                    className="w-full p-3 rounded-xl bg-[#09121c] hover:bg-cyan-950/60 border border-cyan-900/40 hover:border-cyan-500/50 flex items-center justify-between text-xs text-slate-200 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="font-semibold text-white group-hover:text-cyan-300">
                        {cand.display_name}
                      </span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-400 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Error / Fallback Drawer */}
          {(!isSupported || speechError) && (
            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>Microphone unavailable or blocked. Please switch to manual search.</span>
            </div>
          )}

          {/* Bottom Switch to Manual Search */}
          <div className="pt-2 border-t border-slate-800/80 w-full flex items-center justify-between text-xs">
            <button
              onClick={() => {
                onClose();
                onSwitchToSearch();
              }}
              className="inline-flex items-center gap-1.5 text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search with keyboard instead</span>
            </button>

            <button
              onClick={() => {
                if (isListening) stopListening();
                else startListening();
              }}
              className="text-xs font-mono text-cyan-400 hover:underline cursor-pointer"
            >
              {isListening ? 'Pause mic' : 'Listen again'}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
