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
  /** a company that is not listed: continue with the name as heard (the sector screen lets the visitor correct it) */
  onContinueAsNew?: (name: string) => void;
}

/** The company name as the visitor said it: the recogniser's own capitalisation where the words match, else each
 *  word capitalised; lead-in words ("we are from") are already removed from `query`. */
function spokenName(query: string, said: string): string {
  const q = query.replace(/[.,!?]+$/g, '').trim();
  if (!q) return '';
  const at = said.toLowerCase().indexOf(q.toLowerCase());
  const raw = at >= 0 ? said.slice(at, at + q.length) : q;
  return raw === raw.toLowerCase() ? raw.replace(/\b([a-z])/g, (m) => m.toUpperCase()) : raw;
}

export const VoiceIdentificationModal: React.FC<VoiceIdentificationModalProps> = ({
  isOpen,
  onClose,
  onCompanyIdentified,
  onSwitchToSearch,
  onContinueAsNew,
}) => {
  const {
    isListening,
    transcript,
    utterance,
    error: speechError,
    startListening,
    stopListening,
    isSupported,
    engine,
    level,
    speaking,
    busy,
    heard,
  } = useSpeechRecognition();

  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [candidates, setCandidates] = useState<CompanySearchItem[]>([]);
  const [statusMessage, setStatusMessage] = useState<string>('Listening for your organization name...');
  // the name heard when it matched no listed company (offered as "continue as ...")
  const [unmatchedName, setUnmatchedName] = useState<string>('');
  const autoAdvanceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Activate microphone immediately upon opening
  useEffect(() => {
    if (isOpen) {
      setCandidates([]);
      setUnmatchedName('');
      setStatusMessage('Listening for your organization name...');
      voiceService.speak('Say your company name.'); // short: the microphone ignores the visitor while the kiosk speaks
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

  // A finished utterance is resolved by the shared rule (backend company_directory): the same one search and camera use.
  const handledRef = useRef<number>(0);
  useEffect(() => {
    if (!isOpen || !utterance || utterance.id === handledRef.current) return;
    handledRef.current = utterance.id;
    // the local engine also says what was meant: "show LG" -> LG; a bare command is not a company name
    const meant = heard && heard.text === utterance.text ? heard : null;
    if (meant && meant.intent !== 'company') return;
    const spoken = meant?.query || utterance.text;
    setStatusMessage(`Recognized: "${spoken}". Searching...`);
    setIsSearching(true);
    setUnmatchedName('');
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    // the voice endpoint already resolved the name with the same rule: use that answer instead of asking again
    const already =
      meant?.company && ['exact', 'alias', 'unique'].includes(meant.status)
        ? Promise.resolve({ company: meant.company as any, candidates: [] as CompanySearchItem[] })
        : null;
    (already || visitorApi.resolveCompany(spoken, 'voice'))
      .then(async (res: any) => {
        if (handledRef.current !== utterance.id) return; // the visitor has said something else since
        setIsSearching(false);
        if (res.company) {
          const top = res.company;
          setCandidates([top]);
          stopListening(); // our own "Identified …" must not be heard as a new company name
          setStatusMessage(`Identified ${top.display_name}. Preparing your experience...`);
          voiceService.speak(`Identified ${top.display_name}.`);
          autoAdvanceTimerRef.current = setTimeout(() => {
            onCompanyIdentified({ id: top.id, name: top.display_name });
            onClose();
          }, 1200);
        } else if (res.candidates.length) {
          setCandidates(res.candidates);
          setStatusMessage(`"${spoken}" fits more than one company. Please select yours.`);
        } else if (meant?.candidates?.length) {
          // nothing matched as heard: the names that sound closest, for the visitor to confirm
          setCandidates(meant.candidates as unknown as CompanySearchItem[]);
          setStatusMessage('Did you mean one of these? Please select yours.');
          setUnmatchedName(spokenName(spoken, utterance.text));
        } else {
          const near = await visitorApi.searchCompanies(spoken, 5).catch(() => [] as CompanySearchItem[]);
          if (handledRef.current !== utterance.id) return;
          setCandidates(near);
          setStatusMessage(
            near.length ? `Found ${near.length} similar names. Please select yours.` : `No exact match for "${spoken}". Try again or search manually.`
          );
          setUnmatchedName(spokenName(spoken, utterance.text));
        }
      })
      .catch((err) => {
        setIsSearching(false);
        console.warn('Voice company search error:', err);
      });
  }, [utterance, heard, isOpen, onCompanyIdentified, onClose, stopListening]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          className="w-full max-w-lg bg-nebula-surface-950 border border-nebula-sage/40 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden flex flex-col items-center text-center space-y-6"
        >
          {/* Top Right Close */}
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-full bg-nebula-surface-700/80 hover:bg-nebula-surface-700 text-nebula-coolgrey hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Central Pulsating Microphone Visualizer */}
          <div className="relative my-2">
            <div
              className={`w-24 h-24 rounded-full flex items-center justify-center transition-all ${
                isListening
                  ? 'bg-gradient-to-tr from-nebula-teal to-nebula-sage shadow-2xl shadow-nebula-sage/50 scale-105'
                  : 'bg-nebula-surface-700 border border-nebula-surface-700'
              }`}
            >
              {isListening ? (
                <Mic className="w-10 h-10 text-black animate-pulse" />
              ) : (
                <MicOff className="w-10 h-10 text-nebula-coolgrey" />
              )}
            </div>

            {/* Concentric Voice Waves */}
            {isListening && (
              <>
                {/* live microphone level */}
                <div
                  className="absolute inset-0 rounded-full border-4 border-nebula-sage/60 pointer-events-none transition-transform duration-75"
                  style={{ transform: `scale(${1 + level * 0.6})`, opacity: 0.25 + level }}
                />
                <div className="absolute inset-0 rounded-full border-2 border-nebula-sage/40 animate-ping pointer-events-none" />
                <div
                  className="absolute -inset-3 rounded-full border border-nebula-sage/20 animate-pulse pointer-events-none"
                  style={{ animationDuration: '2s' }}
                />
              </>
            )}
          </div>

          {/* Spoken Text Display */}
          <div className="space-y-2 max-w-sm">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-nebula-teal-dark/80 border border-nebula-sage/30 text-nebula-sage text-xs font-mono uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-nebula-sage" />
              <span data-testid="mic-status">
                {engine === 'local' ? 'On-device voice' : 'Browser voice'}  ·  {busy ? 'understanding…' : speaking ? 'hearing you' : isListening ? 'listening' : 'microphone off'}
              </span>
            </div>

            <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              {transcript ? `"${transcript}"` : 'Say your company name'}
            </h3>

            <p className="text-xs text-nebula-coolgrey leading-relaxed font-mono">
              {statusMessage}
            </p>
          </div>

          {/* Results Candidate List if multiple or manual pick */}
          {candidates.length > 0 && (
            <div className="w-full space-y-2 pt-2 text-left">
              <div className="text-[11px] font-mono uppercase text-nebula-coolgrey px-1">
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
                    className="w-full p-3 rounded-xl bg-nebula-surface-800 hover:bg-nebula-teal-dark/60 border border-nebula-teal-dark/40 hover:border-nebula-sage/50 flex items-center justify-between text-xs text-nebula-warmgrey transition-all cursor-pointer group"
                  >
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-nebula-sage shrink-0" />
                      <span className="font-semibold text-white group-hover:text-nebula-sage">
                        {cand.display_name}
                      </span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-nebula-slate group-hover:text-nebula-sage group-hover:translate-x-0.5 transition-transform" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Not listed: continue with the name as heard (the visitor chooses the sector next and can correct the name) */}
          {unmatchedName && onContinueAsNew && !isSearching && (
            <button
              data-testid="voice-continue-new"
              onClick={() => {
                if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
                stopListening();
                const name = unmatchedName;
                onClose();
                onContinueAsNew(name);
              }}
              className="w-full p-3 rounded-xl bg-nebula-surface-800 hover:bg-nebula-teal-dark/60 border border-nebula-sage/40 hover:border-nebula-sage/70 flex items-center justify-between text-xs text-nebula-warmgrey transition-all cursor-pointer group"
            >
              <span className="text-left">
                {candidates.length ? 'None of these. ' : ''}Continue as <span className="font-semibold text-white">“{unmatchedName}”</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-nebula-slate group-hover:text-nebula-sage group-hover:translate-x-0.5 transition-transform" />
            </button>
          )}

          {/* Error / Fallback Drawer */}
          {(!isSupported || speechError) && (
            <div className="p-3 rounded-xl bg-nebula-plum/40 border border-nebula-blush/30 text-nebula-blush text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-nebula-blush" />
              <span>Microphone unavailable or blocked. Please switch to manual search.</span>
            </div>
          )}

          {/* Bottom Switch to Manual Search */}
          <div className="pt-2 border-t border-nebula-surface-700/80 w-full flex items-center justify-between text-xs">
            <button
              onClick={() => {
                onClose();
                onSwitchToSearch();
              }}
              className="inline-flex items-center gap-1.5 text-nebula-coolgrey hover:text-nebula-sage transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search with keyboard instead</span>
            </button>

            <button
              onClick={() => {
                if (isListening) stopListening();
                else startListening();
              }}
              className="text-xs font-mono text-nebula-sage hover:underline cursor-pointer"
            >
              {isListening ? 'Pause mic' : 'Listen again'}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
