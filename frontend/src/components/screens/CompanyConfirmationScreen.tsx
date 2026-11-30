import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck, AlertCircle, Globe, Building2, ArrowRight, ArrowLeft, Mic, Clock } from 'lucide-react';
import { motion } from 'framer-motion';
import { voiceService } from '../../services/voiceService';
import { soundEngine } from '../film/core/soundEngine';
import { visitorApi } from '../../services/api';
import { CineStage, Kicker, CINE } from '../cinema-ui/CineKit';
import { CompanyLogo } from '../cinema-ui/CompanyLogo';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';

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
  // Identification passes only id + name; look up the audited logo for this exact company.
  const [logoUrl, setLogoUrl] = useState<string | null>(company.logo_url || null);
  useEffect(() => {
    if (company.logo_url) return;
    let live = true;
    visitorApi
      .searchCompanies(company.display_name, 5)
      .then((items) => {
        const hit = items.find((c) => c.id === company.id) || items.find((c) => c.display_name === company.display_name);
        if (live && hit?.logo_url) setLogoUrl(visitorApi.getProxiedLogoUrl(hit.logo_url));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [company.id, company.display_name, company.logo_url]);
  const [countdown, setCountdown] = useState<number>(6);
  const [hasInteracted, setHasInteracted] = useState<boolean>(false);
  const decidedRef = useRef(false);
  const decide = useCallback((act: () => void) => {
    if (decidedRef.current) return;
    decidedRef.current = true;
    setHasInteracted(true);
    if (act === onConfirm) soundEngine.cue('confirm');
    act();
  }, [onConfirm]);

  const {
    isListening,
    transcript,
    startListening,
    stopListening,
  } = useSpeechRecognition();

  // Hands-free voice recognition: activate immediately on confirmation screen
  useEffect(() => {
    startListening();
    return () => {
      stopListening();
    };
  }, [startListening, stopListening]);

  // Voice command detection: "yes" / "confirm" / "play" -> onConfirm; "no" / "back" -> onBack
  useEffect(() => {
    if (!transcript || !transcript.trim()) return;
    const text = transcript.toLowerCase().trim();

    const isConfirm = /\b(yes|yeah|yep|confirm|correct|proceed|play|start|go|okay|ok|sure|affirmative|right)\b/i.test(text);
    const isCancel = /\b(no|not|cancel|back|wrong|stop|different|another|reselect|nope)\b/i.test(text);

    // "no" is checked first: "no, that's not right" must never confirm
    if (isCancel) {
      stopListening();
      decide(onBack);
    } else if (isConfirm) {
      stopListening();
      decide(onConfirm);
    }
  }, [transcript, onConfirm, onBack, stopListening, decide]);

  // Auto-advance timer: automatically advances to film preparation after 6s countdown
  useEffect(() => {
    if (hasInteracted || isLoading) return;

    const interval = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(interval);
  }, [hasInteracted, isLoading]);

  // Runs once when the countdown ends (not inside the state updater, which React may call twice)
  useEffect(() => {
    if (countdown > 0 || hasInteracted || isLoading) return;
    decide(onConfirm);
  }, [countdown, hasInteracted, isLoading, onConfirm, decide]);

  useEffect(() => {
    soundEngine.cue('identify');
    voiceService.speak(
      // The microphone is live here: this line must not contain a voice command (yes, confirm, play, no, back ...)
      `Is this ${company.display_name}? Please check the name on screen.`
    );
    return () => {
      voiceService.stop();
    };
  }, [company.display_name]);

  return (
    <CineStage className="min-h-[calc(100vh-110px)] px-4 py-12 text-center" glow="rgba(166,56,38,0.18)" at="50% 30%">
      <Kicker className="mb-6" color={CINE.copper}>
        Step 2 of 3 · Confirm your organisation
      </Kicker>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="relative max-w-xl mx-auto bg-[#171215]/90 border border-[#c7a699]/15 rounded-3xl p-8 shadow-2xl overflow-hidden"
      >

        {/* Company logo: the audited logo only, else a neutral name treatment (never another company's mark) */}
        <div className="flex justify-center mb-6">
          <CompanyLogo src={logoUrl} name={company.display_name} height={84} />
        </div>

        {/* Verification Status Pill */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold mb-3">
          {isVerified ? (
            <span className="inline-flex items-center gap-1.5 text-nebula-sage bg-nebula-teal-dark/60 border border-nebula-teal/40 px-3 py-1 rounded-full">
              <ShieldCheck className="w-4 h-4" />
              Verified Enterprise Profile
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-nebula-blush bg-nebula-plum/60 border border-nebula-crimson/40 px-3 py-1 rounded-full">
              <AlertCircle className="w-4 h-4" />
              Unverified / New Enterprise Entry
            </span>
          )}
        </div>

        {/* Company Name */}
        <h2 className="text-3xl sm:text-4xl font-bold text-white mb-2 tracking-tight">
          {company.display_name}
          <span style={{ color: CINE.copper }}>?</span>
        </h2>

        {company.website_domain && (
          <div className="inline-flex items-center gap-1.5 text-xs text-nebula-coolgrey mb-6">
            <Globe className="w-3.5 h-3.5 text-nebula-slate" />
            <span>{company.website_domain}</span>
          </div>
        )}

        {/* Context description */}
        <p className="text-xs sm:text-sm text-nebula-warmgrey max-w-md mx-auto leading-relaxed mb-8">
          {isVerified
            ? 'Your film is built from public information about this organisation. Anything inferred or illustrative is labelled on screen.'
            : 'We couldn’t verify this organisation yet, so your film will use industry context, clearly labelled as illustrative.'}
        </p>

        {/* Voice & Auto-advance status indicator */}
        <div className="mb-6 flex flex-col items-center gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-xs text-nebula-warmgrey">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-nebula-sage opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-nebula-sage"></span>
            </span>
            <Mic className="w-3.5 h-3.5 text-nebula-sage" />
            <span>Say <strong>"Yes"</strong> or <strong>"Confirm"</strong> to proceed</span>
            <span className="text-nebula-slate">·</span>
            <span className="text-nebula-blush font-mono text-[11px] inline-flex items-center gap-1">
              <Clock className="w-3 h-3 inline" />
              <span>Auto-playing in {countdown}s</span>
            </span>
          </div>

          {/* Visual Countdown Progress Bar */}
          <div className="w-56 h-1 rounded-full bg-white/10 overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-nebula-sage via-[#c7a699] to-[#a63826]"
              initial={{ width: '100%' }}
              animate={{ width: `${(countdown / 6) * 100}%` }}
              transition={{ duration: 1, ease: 'linear' }}
            />
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={() => {
              stopListening();
              decide(onBack);
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-nebula-surface-800 border border-nebula-sage/15 text-nebula-warmgrey text-xs font-medium hover:text-white hover:bg-nebula-surface-700 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Select Another Company</span>
          </button>

          <button
            onClick={() => {
              stopListening();
              decide(onConfirm);
            }}
            disabled={isLoading}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-[#a63826] hover:bg-[#7a232e] text-white text-sm font-semibold active:scale-95 transition-all shadow-[0_12px_40px_-14px_rgba(199,166,153,0.8)] disabled:opacity-50"
          >
            <span>{isLoading ? 'Confirming...' : 'Confirm & play your film'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </motion.div>
    </CineStage>
  );
};
