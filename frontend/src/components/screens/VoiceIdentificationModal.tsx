import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Search, Sparkles, X, AlertCircle, ShieldCheck, ArrowRight, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { visitorApi } from '../../services/api';
import { voiceService } from '../../services/voiceService';
import { CompanySearchItem, IdentifiedBy, SPOKEN_MATCH } from '../../types/visitor';

interface VoiceIdentificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCompanyIdentified: (company: { id: string; name: string }, by?: IdentifiedBy) => void;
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
  // Round 12: a name that is not in the directory: keep it and go on to the industry choice (after 1.5 s, or 5 s while
  // similar listed names are shown to tap). False when this screen cannot hand a new name on.
  const continueAsNew = (nm: string, id: number, similar: boolean) => {
    if (!onContinueAsNew || !nm) return false;
    setStatusMessage(
      similar
        ? `“${nm}” is not in our directory. Tap your company above if it is listed; otherwise we continue with “${nm}” and you choose its industry.`
        : `“${nm}” is not in our directory. Continuing with this name: choose its industry next.`,
    );
    if (!similar) stopListening();
    if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    autoAdvanceTimerRef.current = setTimeout(() => {
      if (handledRef.current !== id) return; // the visitor said something else meanwhile
      stopListening();
      onClose();
      onContinueAsNew(nm);
    }, similar ? 5000 : 1500);
    return true;
  };
  useEffect(() => {
    if (!isOpen || !utterance || utterance.id === handledRef.current) return;
    handledRef.current = utterance.id;
    // the local engine also says what was meant: "show LG" -> LG; a bare command is not a company name
    const meant = heard && heard.text === utterance.text ? heard : null;
    if (meant && meant.intent === 'unclear') {
      // greetings, fillers or room noise: nothing was named - never searched for, never offered as a company name
      setUnmatchedName('');
      setStatusMessage(`We heard "${utterance.text}", which is not a company name. Please say your company name again, or type it.`);
      return;
    }
    if (meant && meant.intent !== 'company') return;
    const spoken = meant?.query || utterance.text;
    setStatusMessage(`You said: "${spoken}". Looking it up...`);
    setIsSearching(true);
    setUnmatchedName('');
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    // the voice endpoint already resolved the name with the same rule: use that answer instead of asking again
    const already = meant ? Promise.resolve(meant as any) : null;
    (already || visitorApi.resolveCompany(spoken, 'voice'))
      .then(async (res: any) => {
        if (handledRef.current !== utterance.id) return; // the visitor has said something else since
        setIsSearching(false);
        if (res.status === 'unclear') {
          setStatusMessage(`We heard "${utterance.text}", which is not a company name. Please say your company name again, or type it.`);
          return;
        }
        if (res.company && SPOKEN_MATCH.includes(res.status)) {
          // the whole name (or a listed alias) was heard: proposed on the confirmation screen, where the visitor
          // sees what was heard next to what it matched, and confirms it
          const top = res.company;
          setCandidates([top]);
          stopListening(); // our own voice must not be heard as a new company name
          setStatusMessage(`You said "${spoken}". That matches ${top.display_name}. Please confirm on the next screen.`);
          autoAdvanceTimerRef.current = setTimeout(() => {
            onCompanyIdentified({ id: top.id, name: top.display_name }, { source: 'voice', heard: utterance.text, certain: false });
            onClose();
          }, 1200);
        } else if ((res.candidates || []).length) {
          // part of a name ("Cauvery"), or a name several companies share: the visitor chooses, nothing is picked
          setCandidates(res.candidates);
          setStatusMessage(
            res.status === 'partial'
              ? `You said "${spoken}". That is only part of a name. Is it one of these? Tap yours, or say the full name.`
              : res.status === 'sounds_like'
                ? `You said "${spoken}". Did you mean one of these? Tap yours, or say it again.`
                : `"${spoken}" fits more than one company. Please select yours.`,
          );
          if (res.status !== 'ambiguous') setUnmatchedName(spokenName(spoken, utterance.text));
          // Round 12: names that only sound alike (often one shared word, "Polymers") do not stop the visitor: after a
          // few seconds they go on with the name as heard (a tap on a listed company still picks it)
          if (res.status === 'sounds_like') continueAsNew(spokenName(spoken, utterance.text), utterance.id, true);
        } else if (meant?.candidates?.length) {
          // nothing matched as heard: the names that sound closest, for the visitor to confirm
          setCandidates(meant.candidates as unknown as CompanySearchItem[]);
          const nm = spokenName(spoken, utterance.text);
          setUnmatchedName(nm);
          if (!continueAsNew(nm, utterance.id, true)) setStatusMessage('Did you mean one of these? Please select yours.');
        } else {
          const near = await visitorApi.searchCompanies(spoken, 5).catch(() => [] as CompanySearchItem[]);
          if (handledRef.current !== utterance.id) return;
          setCandidates(near);
          // Round 12: a company that is not in the directory never stops the visitor here. The name as heard is
          // kept and the visitor goes on to choose the industry (the sector screen can correct a misheard name).
          // Similar listed names stay tappable for a few seconds first, in case one of them was meant.
          const nm = spokenName(spoken, utterance.text);
          setUnmatchedName(nm);
          if (!continueAsNew(nm, utterance.id, near.length > 0)) {
            setStatusMessage(
              near.length ? `Found ${near.length} similar names. Please select yours.` : `No exact match for "${spoken}". Try again or search manually.`
            );
          }
        }
      })
      .catch((err) => {
        setIsSearching(false);
        console.warn('Voice company search error:', err);
      });
  }, [utterance, heard, isOpen, onCompanyIdentified, onClose, stopListening, onContinueAsNew]);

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
                      // the visitor tapped it: their own choice
                      onCompanyIdentified({ id: cand.id, name: cand.display_name }, { source: 'tap', heard: transcript || undefined, certain: true });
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
              <span data-testid="voice-mic-error">{speechError || 'Microphone unavailable or blocked. Please switch to manual search.'}</span>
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
