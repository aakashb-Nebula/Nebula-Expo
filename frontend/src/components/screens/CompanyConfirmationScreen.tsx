import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck, AlertCircle, Globe, ArrowRight, ArrowLeft, Mic, Clock, Ear, Layers } from 'lucide-react';
import { motion } from 'framer-motion';
import { voiceService } from '../../services/voiceService';
import { soundEngine } from '../film/core/soundEngine';
import { visitorApi } from '../../services/api';
import { CineStage, Kicker, CINE } from '../cinema-ui/CineKit';
import { CompanyLogo } from '../cinema-ui/CompanyLogo';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import type { IdentifiedBy } from '../../types/visitor';
import { useSectorDecks } from '../../services/showMode';

interface CompanyConfirmationScreenProps {
  company: {
    id: string;
    display_name: string;
    verification_status?: string;
    website_domain?: string;
    logo_url?: string | null;
  };
  /** how the company was identified: what was heard or read, and whether the visitor picked it themselves */
  identifiedBy?: IdentifiedBy | null;
  onConfirm: () => void;
  /** the sector shown is not right: the visitor chooses sector and sub-sector (the company stays) */
  onChangeSector?: () => void;
  onBack: () => void;
  isLoading?: boolean;
}

// A spoken answer counts only when the whole (short) utterance is a clear yes or no: in a busy hall, a "go" or
// "right" inside someone else's sentence must never confirm a company.
const SAID_YES = /^(yes|yeah|yep|yes please|confirm|confirmed|correct|that'?s (right|correct|us|it|my company|our company)|right|okay|ok|sure|proceed|go ahead|play( it| the film)?)( please)?$/;
const SAID_NO = /^(no|nope|not (this|that|us|it|this one|my company|our company)|wrong( company)?|cancel|go back|back|change( it)?|different company|another company)( please)?$/;
const clean = (t: string) => t.toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();

export const CompanyConfirmationScreen: React.FC<CompanyConfirmationScreenProps> = ({
  company,
  identifiedBy,
  onConfirm,
  onChangeSector,
  onBack,
  isLoading = false,
}) => {
  const sectorDecks = useSectorDecks();
  // Voice and camera matches are proposals: no countdown, the visitor confirms them. A company the visitor picked
  // themselves (typed search, a tapped choice) continues by itself after the countdown, as before.
  const autoAdvance = identifiedBy ? identifiedBy.certain : true;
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
  // Company information, retrieved the moment the company is identified (verified sources only; see company_profile.py)
  const [profile, setProfile] = useState<Awaited<ReturnType<typeof visitorApi.getCompanyProfile>> | null>(null);
  useEffect(() => {
    let live = true;
    let again = 0;
    const listed = company.id && !company.id.startsWith('unverified') && !company.id.startsWith('local-') ? company.id : null;
    const load = (retry: boolean) =>
      visitorApi
        .getCompanyProfile(listed, company.display_name)
        .then((p) => {
          if (!live) return;
          setProfile(p);
          // the official website's description is still being read: one more look a moment later
          if (p.status === 'partial' && retry) again = window.setTimeout(() => load(false), 2500);
        })
        .catch(() => {});
    setProfile(null);
    load(true);
    return () => {
      live = false;
      window.clearTimeout(again);
    };
  }, [company.id, company.display_name]);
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
    utterance,
    startListening,
    stopListening,
    error: micError,
    micBlocked,
  } = useSpeechRecognition();

  // Hands-free voice recognition: activate immediately on confirmation screen
  useEffect(() => {
    startListening();
    return () => {
      stopListening();
    };
  }, [startListening, stopListening]);

  // Voice answer: a finished utterance (never the partial words on the way) that is a clear yes or no by itself
  const [heardReply, setHeardReply] = useState('');
  useEffect(() => {
    if (!utterance?.text?.trim()) return;
    const text = clean(utterance.text);
    if (SAID_NO.test(text)) {
      stopListening();
      decide(onBack);
    } else if (SAID_YES.test(text)) {
      stopListening();
      decide(onConfirm);
    } else {
      setHeardReply(utterance.text); // shown, so the visitor sees it was heard but not taken as an answer
    }
  }, [utterance, onConfirm, onBack, stopListening, decide]);

  // Auto-advance timer: a company the visitor picked themselves continues after a 6 s countdown
  useEffect(() => {
    if (!autoAdvance || hasInteracted || isLoading) return;

    const interval = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(interval);
  }, [hasInteracted, isLoading]);

  // Runs once when the countdown ends (not inside the state updater, which React may call twice)
  useEffect(() => {
    if (!autoAdvance || countdown > 0 || hasInteracted || isLoading) return;
    decide(onConfirm);
  }, [autoAdvance, countdown, hasInteracted, isLoading, onConfirm, decide]);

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

        {/* What the company does: verified sources, each named (nothing generated) */}
        {profile && !profile.generic && (
          <div className="max-w-md mx-auto mb-4 text-sm text-white/90 leading-relaxed" data-testid="company-summary">
            <p>{profile.summary}</p>
            {profile.what_it_does && profile.what_it_does !== profile.summary && (
              <p className="mt-1 text-xs text-nebula-warmgrey">{profile.what_it_does}</p>
            )}
            <p className="mt-1 text-[10px] font-mono uppercase tracking-widest text-nebula-slate">
              {profile.sources.map((x) => x.label).join(' · ')}
            </p>
          </div>
        )}

        {/* Context description */}
        <p className="text-xs sm:text-sm text-nebula-warmgrey max-w-md mx-auto leading-relaxed mb-8">
          {sectorDecks
            ? 'We use this to find your industry: you then see how ECI fits organisations in your sector, phase by phase.'
            : isVerified
            ? 'Your film is built from public information about this organisation. Anything inferred or illustrative is labelled on screen.'
            : 'We couldn’t verify this organisation yet, so your film will use industry context, clearly labelled as illustrative.'}
        </p>

        {/* What identified this company, kept apart from what the system matched it to */}
        {identifiedBy && identifiedBy.source !== 'search' && (
          <div className="max-w-md mx-auto mb-4 grid grid-cols-1 sm:grid-cols-2 gap-2 text-left" data-testid="identified-by">
            <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
              <p className="text-[10px] font-mono uppercase tracking-widest text-nebula-slate inline-flex items-center gap-1">
                <Ear className="w-3 h-3" />
                {identifiedBy.source === 'voice' ? 'You said' : identifiedBy.source === 'camera' ? 'The camera read' : 'You chose'}
              </p>
              <p className="mt-0.5 text-sm text-white break-words" data-testid="identified-heard">
                {identifiedBy.heard ? `“${identifiedBy.heard}”` : identifiedBy.source === 'tap' ? 'From the list' : '—'}
              </p>
            </div>
            <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
              <p className="text-[10px] font-mono uppercase tracking-widest text-nebula-slate">We matched it to</p>
              <p className="mt-0.5 text-sm text-white break-words">{company.display_name}</p>
            </div>
          </div>
        )}

        {/* The sector and sub-sector the presentation will use: shown, so a wrong one can be corrected before it plays */}
        {profile && (
          <div className="max-w-md mx-auto mb-5 rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 text-left flex items-center gap-3" data-testid="confirm-sector">
            <Layers className="w-4 h-4 text-nebula-sage shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-mono uppercase tracking-widest text-nebula-slate">Presentation for</p>
              <p className="text-sm text-white truncate" data-testid="confirm-sector-name">
                {profile.sector ? profile.sector.name : 'Sector not known yet: you choose it next'}
                {profile.subsector && profile.sector ? <span className="text-nebula-warmgrey"> · {profile.subsector.name}</span> : null}
              </p>
              {profile.sector && profile.classification_status && profile.classification_status !== 'VERIFIED' && (
                <p className="text-[11px] text-nebula-blush">Not confirmed for this company: please check it.</p>
              )}
            </div>
            {onChangeSector && profile.sector && (
              <button
                type="button"
                data-testid="confirm-change-sector"
                disabled={isLoading}
                onClick={() => {
                  stopListening();
                  decide(onChangeSector);
                }}
                className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border border-nebula-sage/30 text-nebula-warmgrey hover:text-white hover:border-nebula-sage/60 cursor-pointer disabled:opacity-50"
              >
                Change
              </button>
            )}
          </div>
        )}

        {/* How to answer: a clear spoken yes / no, or the buttons; a countdown only for a company the visitor picked */}
        <div className="mb-6 flex flex-col items-center gap-2">
          <div className="inline-flex flex-wrap justify-center items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-xs text-nebula-warmgrey">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-nebula-sage opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-nebula-sage"></span>
            </span>
            <Mic className="w-3.5 h-3.5 text-nebula-sage" />
            {micBlocked ? (
              <span>Tap <strong>Yes</strong> to continue or <strong>No</strong> to choose again</span>
            ) : (
              <span>Say <strong>"Yes"</strong> to continue or <strong>"No"</strong> to choose again</span>
            )}
            {autoAdvance && (
              <>
                <span className="text-nebula-slate">·</span>
                <span className="text-nebula-blush font-mono text-[11px] inline-flex items-center gap-1" data-testid="confirm-countdown">
                  <Clock className="w-3 h-3 inline" />
                  <span>Auto-playing in {countdown}s</span>
                </span>
              </>
            )}
          </div>
          {micError && (
            // Round 15: a blocked microphone is said plainly (never taken as an answer); the buttons still work
            <p className="text-[11px] text-nebula-blush max-w-md text-center" data-testid="confirm-mic-error">
              {micError}
            </p>
          )}
          {heardReply && (
            <p className="text-[11px] text-nebula-coolgrey" data-testid="confirm-heard-reply">
              Heard “{heardReply}”: please say yes or no, or tap a button.
            </p>
          )}

          {autoAdvance && (
            <div className="w-56 h-1 rounded-full bg-white/10 overflow-hidden">
              <motion.div
                className="h-full bg-gradient-to-r from-nebula-sage via-[#c7a699] to-[#a63826]"
                initial={{ width: '100%' }}
                animate={{ width: `${(countdown / 6) * 100}%` }}
                transition={{ duration: 1, ease: 'linear' }}
              />
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            data-testid="confirm-no"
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
            data-testid="confirm-yes"
            onClick={() => {
              stopListening();
              decide(onConfirm);
            }}
            disabled={isLoading}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-[#a63826] hover:bg-[#7a232e] text-white text-sm font-semibold active:scale-95 transition-all shadow-[0_12px_40px_-14px_rgba(199,166,153,0.8)] disabled:opacity-50"
          >
            <span>{isLoading ? 'Confirming...' : sectorDecks ? 'Confirm & see your industry' : 'Confirm & play your film'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </motion.div>
    </CineStage>
  );
};
