import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Mic, MicOff, Send, X, ChevronUp, Star, ListChecks } from 'lucide-react';
import { NebulaMascot } from '../mascot/NebulaMascot';
import { MASCOT_NAME, NebState } from '../mascot/neb';
import { isVoicePlaying } from '../mascot/lipSync';
import { assistantBus, AppEvent } from './assistantBus';
import { runAction, checkAction, Chip, ActionResult } from './actions';
import { parseIntent } from './intents';
import { voiceService } from '../services/voiceService';
import { globalAudioManager } from '../services/globalAudioManager';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import type { JourneyStep } from '../types/visitor';

interface Bubble {
  text: string;
  source?: string;
  chips?: Chip[];
}
interface LogItem {
  at: string;
  text: string;
  ok: boolean;
}

/** What Neb does on each screen when nothing else is happening. */
const SCREEN_MOOD: Partial<Record<JourneyStep, { state: NebState; bubble?: string; chips?: Chip[] }>> = {
  WELCOME: {
    state: 'greeting',
    bubble: `Hi, I'm ${MASCOT_NAME}. Tell me your organisation and I'll play a film made for it.`,
    chips: [
      { label: 'Scan my badge', action: 'identify.camera' },
      { label: 'What is ECI?', action: 'ask', args: { question: 'What is ECI?' } },
      { label: 'About NEBULA', action: 'navigate.about' },
    ],
  },
  ABOUT_NEBULA: { state: 'explaining' },
  DISCOVER_ECI: { state: 'idle', bubble: 'This is the official ECI film. Ask me about ECI or ORION any time.' },
  EXPLORE_INDUSTRIES: { state: 'explaining', bubble: 'Pick an industry, or tell me which one to play.' },
  INDUSTRY_FILM: { state: 'idle' },
  CAMERA_SCAN: { state: 'discovering', bubble: 'Hold your badge or card up to the camera. I’m watching for a logo.' },
  COMPANY_SEARCH: { state: 'listening', bubble: 'Type your organisation’s name, or tell me and I’ll look it up.' },
  COMPANY_CONFIRM: {
    state: 'explaining',
    bubble: 'Is this your organisation? Say “yes” or tap Confirm, and I’ll prepare your film.',
    chips: [{ label: 'Yes, confirm', action: 'company.confirm' }, { label: 'Search again', action: 'navigate.search' }],
  },
  FILM_PREP: { state: 'working', bubble: 'Reading what’s public about your organisation and planning the scenes.' },
  PRESENTATION: { state: 'idle' },
  ENGAGEMENT: { state: 'explaining', bubble: 'Here’s where ECI could start. Want to talk to the team?', chips: [{ label: 'Talk to the team', action: 'contact.open' }] },
  QA: { state: 'listening' },
  LEAD_CAPTURE: { state: 'goodbye', bubble: 'Thanks for visiting. Leave your details if you’d like a follow-up.' },
};

const TRANSIENT_MS = 2600;
const now = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/**
 * Neb, the NEBULA assistant dock. Present on every screen; acts only through the action registry.
 */
export const NebulaAssistant: React.FC<{ step: JourneyStep }> = ({ step }) => {
  const mood = SCREEN_MOOD[step] || { state: 'idle' as NebState };
  const [transient, setTransient] = useState<NebState | null>(null);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<LogItem[]>([]);
  const [showLog, setShowLog] = useState(false);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [micBlockedByScreen, setMicBlockedByScreen] = useState(false);
  const [filmDone, setFilmDone] = useState(false);
  const [rated, setRated] = useState(0);
  const transientTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bubbleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reqToken = useRef(0);
  const stepRef = useRef(step);
  stepRef.current = step;

  const { isListening, transcript, error: micError, isSupported, startListening, stopListening, resetTranscript } = useSpeechRecognition();

  const flash = useCallback((s: NebState, ms = TRANSIENT_MS) => {
    setTransient(s);
    if (transientTimer.current) clearTimeout(transientTimer.current);
    transientTimer.current = setTimeout(() => setTransient(null), ms);
  }, []);

  const say = useCallback((b: Bubble | null, ttlMs = 9000) => {
    setBubble(b);
    if (bubbleTimer.current) clearTimeout(bubbleTimer.current);
    if (b && ttlMs > 0) bubbleTimer.current = setTimeout(() => setBubble((cur) => (cur === b ? null : cur)), ttlMs);
  }, []);

  const addLog = useCallback((text: string, ok: boolean) => {
    setLog((l) => [{ at: now(), text, ok }, ...l].slice(0, 8));
  }, []);

  // screen changes: reset to the screen's mood
  useEffect(() => {
    setFilmDone(false);
    const m = SCREEN_MOOD[step];
    if (m?.bubble) say({ text: m.bubble, chips: m.chips }, step === 'WELCOME' ? 14000 : 10000);
    else say(null);
    if (step === 'WELCOME') flash('greeting', 3200);
    if (isListening) stopListening();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // facts from the app
  useEffect(
    () =>
      assistantBus.on((e: AppEvent) => {
        switch (e.type) {
          case 'camera':
            if (e.status === 'unavailable') {
              flash('error', 3500);
              say({ text: 'The camera isn’t available here. Say or type your organisation instead.', chips: [{ label: 'Type it', action: 'navigate.search' }] });
            } else if (e.status === 'scanning') setTransient((t) => t || 'discovering');
            else if (e.status === 'candidates' && e.count) {
              flash('thinking', 1800);
              say({ text: `I can see ${e.count === 1 ? 'a possible match' : `${e.count} possible matches`}${e.top ? `: ${e.top}` : ''}.` }, 5000);
            }
            break;
          case 'search':
            if (e.query.trim().length >= 2) say({ text: e.count ? `${e.count} match${e.count === 1 ? '' : 'es'} for “${e.query}”. Tap yours.` : `No match yet for “${e.query}”. Try another spelling, or add it as new.` }, 6000);
            break;
          case 'company-selected':
            flash('success', 2400);
            say({ text: `${e.name}. Let’s check that’s right.` }, 4000);
            addLog(`Identified ${e.name} via ${e.source}`, true);
            break;
          case 'voice-modal':
            setMicBlockedByScreen(e.open);
            if (e.open) flash('listening', 60000);
            else setTransient(null);
            break;
          case 'film-prep':
            if (e.ready) {
              flash('success', 2200);
              say({ text: 'Your film is ready.' }, 3000);
            } else if (e.message) say({ text: e.message }, 0);
            break;
          case 'film-state':
            setFilmDone(e.completed);
            if (e.completed) {
              flash('success', 3000);
              say({
                text: 'That’s your film. Want to see where ECI could start, or talk to the team?',
                chips: [
                  { label: 'Where ECI could start', action: 'engagement.open' },
                  { label: 'Talk to the team', action: 'contact.open' },
                  { label: 'Replay', action: 'film.restart' },
                ],
              }, 0);
            }
            break;
          case 'about-chapter':
            say({ text: e.title }, 5000);
            break;
          case 'error':
            flash('error', 3000);
            say({ text: e.message }, 6000);
            break;
        }
      }),
    [flash, say, addLog],
  );

  // narration playing anywhere → Neb is the narrator (mouth follows the audio)
  useEffect(() => {
    const unsub = globalAudioManager.subscribe({ onStateChange: () => setVoicePlaying(isVoicePlaying()) });
    return () => unsub();
  }, []);

  // the camera screen and the voice modal already own the microphone
  useEffect(() => {
    setMicBlockedByScreen(step === 'CAMERA_SCAN');
  }, [step]);

  const speakReply = useCallback((r: ActionResult & { id: string }) => {
    // playback commands change the film's own narration, so they are not spoken over it
    if (r.id.startsWith('film.') && r.id !== 'film.explain') return;
    if (voiceService.getMuted()) return;
    voiceService.speak(r.say, { onComplete: () => setTransient(null), onError: () => setTransient(null) });
  }, []);

  const execute = useCallback(
    async (action: string, args?: Record<string, unknown>, opts: { farewell?: boolean } = {}) => {
      const token = ++reqToken.current;
      setBusy(true);
      const inFilm = stepRef.current === 'PRESENTATION';
      const film = assistantBus.getFilm();
      const willSpeak = !(action.startsWith('film.') && action !== 'film.explain');
      // don't talk over the film: pause it first (the visitor resumes it, or asks Neb to)
      if (inFilm && film?.isPlaying() && willSpeak) {
        film.pause();
        // let the film's own audio cleanup run before Neb speaks, so it can't cancel the reply
        await new Promise((r) => setTimeout(r, 120));
      }
      setTransient(action === 'company.lookup' ? 'discovering' : action === 'ask' ? 'thinking' : 'working');
      if (action === 'ask' || action === 'company.lookup') say({ text: action === 'ask' ? 'Let me check…' : 'Looking that up…' }, 0);
      const r = await runAction(action, args || {});
      if (r.did) addLog(r.did, r.ok);
      // a newer request superseded this one: keep the log entry, don't overwrite what's on screen
      if (token !== reqToken.current) return;
      setBusy(false);
      const text = opts.farewell ? `Thanks for stopping by. ${r.say}` : r.say;
      say({ text, source: r.source, chips: r.chips }, r.chips?.length ? 0 : 12000);
      flash(opts.farewell ? 'goodbye' : r.state, r.state === 'explaining' ? 6000 : TRANSIENT_MS);
      speakReply({ ...r, say: text });
    },
    [addLog, say, flash, speakReply],
  );

  const handleText = useCallback(
    (raw: string) => {
      const t = raw.trim();
      if (!t) return;
      addLog(`You: “${t}”`, true);
      const intent = parseIntent(t, stepRef.current);
      void execute(intent.action, intent.args, { farewell: intent.farewell });
    },
    [execute, addLog],
  );

  // push-to-talk: submit after a short pause in speech
  const lastTranscript = useRef('');
  useEffect(() => {
    if (!isListening || !transcript) return;
    lastTranscript.current = transcript;
    setInput(transcript);
    const tm = setTimeout(() => {
      if (lastTranscript.current === transcript) {
        stopListening();
        resetTranscript();
        setInput('');
        handleText(transcript);
      }
    }, 1300);
    return () => clearTimeout(tm);
  }, [transcript, isListening, stopListening, resetTranscript, handleText]);

  useEffect(() => {
    if (isListening) setTransient('listening');
    else setTransient((t) => (t === 'listening' ? null : t));
  }, [isListening]);

  const toggleMic = () => {
    if (isListening) {
      stopListening();
      return;
    }
    voiceService.stop();
    startListening();
    setOpen(true);
    say({ text: 'I’m listening…' }, 0);
  };

  const state: NebState = transient || (voicePlaying ? (mood.state === 'explaining' ? 'explaining' : 'speaking') : mood.state);
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640);
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const compact = step === 'PRESENTATION' || step === 'INDUSTRY_FILM' || step === 'DISCOVER_ECI' || step === 'ABOUT_NEBULA';
  const size = narrow ? 96 : compact ? 112 : step === 'WELCOME' ? 196 : 150;
  const showFeedback = filmDone || step === 'ENGAGEMENT' || step === 'QA' || step === 'LEAD_CAPTURE';
  const chips = useMemo(() => (bubble?.chips || []).filter((c) => checkAction(c.action) === null), [bubble, step]);

  const contextChips: Chip[] =
    step === 'PRESENTATION'
      ? [
          { label: 'Explain this scene', action: 'film.explain' },
          { label: 'Pause', action: 'film.pause' },
          { label: 'Next scene', action: 'film.next' },
        ]
      : step === 'COMPANY_CONFIRM'
        ? [{ label: 'Yes, confirm', action: 'company.confirm' }]
        : [
            { label: 'What is ECI?', action: 'ask', args: { question: 'What is ECI?' } },
            { label: 'How do you start?', action: 'ask', args: { question: 'How does the transformation start?' } },
          ];

  // Film preparation shows Neb full size on the screen itself
  if (step === 'FILM_PREP') return null;

  return (
    <div
      className={`fixed z-[55] right-3 sm:right-5 flex ${narrow ? 'flex-col' : ''} items-end gap-2 pointer-events-none ${compact ? 'bottom-20' : 'bottom-12'}`}
      data-testid="nebula-assistant"
      data-state={state}
    >
      <div className={`flex flex-col items-end gap-2 ${narrow ? 'max-w-[calc(100vw-24px)]' : compact ? 'max-w-[min(300px,calc(100vw-120px))]' : 'max-w-[min(400px,calc(100vw-140px))]'}`}>
        <AnimatePresence>
          {open && (
            <motion.div
              key="panel"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.22 }}
              aria-busy={busy}
              className={`pointer-events-auto ${narrow ? 'w-[calc(100vw-24px)]' : compact ? 'w-[min(300px,calc(100vw-120px))]' : 'w-[min(380px,calc(100vw-140px))]'} rounded-2xl border border-[#c7a699]/20 bg-[#141110]/95 backdrop-blur-md shadow-2xl shadow-black/50 p-3`}
              data-testid="assistant-panel"
            >
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11px] tracking-[0.28em] uppercase text-[#c7a699]" style={{ fontFamily: "'DM Mono', monospace" }}>
                  {MASCOT_NAME} · NEBULA guide
                </p>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setShowLog((v) => !v)}
                    title="What Neb did"
                    className={`p-1.5 rounded-lg ${showLog ? 'bg-white/10 text-white' : 'text-nebula-coolgrey hover:text-white'}`}
                  >
                    <ListChecks className="w-4 h-4" />
                  </button>
                  <button onClick={() => setOpen(false)} title="Close" className="p-1.5 rounded-lg text-nebula-coolgrey hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {showLog && (
                <ul className="mb-2 max-h-40 overflow-auto rounded-xl bg-black/30 p-2 space-y-1" data-testid="assistant-log">
                  {log.length === 0 && <li className="text-xs text-nebula-slate">Nothing yet.</li>}
                  {log.map((l, i) => (
                    <li key={i} className="text-xs text-nebula-warmgrey flex gap-2">
                      <span className="text-nebula-slate tabular-nums shrink-0">{l.at}</span>
                      <span className={l.ok ? '' : 'text-amber-300'}>{l.text}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap gap-1.5 mb-2">
                {contextChips
                  .filter((c) => checkAction(c.action) === null)
                  .map((c) => (
                    <button
                      key={c.label}
                      onClick={() => void execute(c.action, c.args)}
                      className="text-xs px-2.5 py-1 rounded-full border border-white/10 text-nebula-warmgrey hover:border-[#c7a699]/60 hover:text-white"
                    >
                      {c.label}
                    </button>
                  ))}
              </div>

              {showFeedback && (
                <div className="mb-2 flex items-center gap-2" data-testid="assistant-feedback">
                  <span className="text-xs text-nebula-coolgrey">How was this?</span>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      title={`${n} of 5`}
                      disabled={rated > 0}
                      onClick={() => {
                        setRated(n);
                        void execute('feedback.submit', { rating: n });
                      }}
                    >
                      <Star className={`w-4 h-4 ${n <= rated ? 'fill-[#c7a699] text-[#c7a699]' : 'text-nebula-slate hover:text-[#c7a699]'}`} />
                    </button>
                  ))}
                </div>
              )}

              <form
                className="flex items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = input;
                  setInput('');
                  handleText(v);
                }}
              >
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={isListening ? 'Listening…' : 'Ask, or say “I’m from …”'}
                  className="flex-1 min-w-0 bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder:text-nebula-slate focus:outline-none focus:border-[#c7a699]/60"
                  data-testid="assistant-input"
                />
                <button
                  type="button"
                  onClick={toggleMic}
                  disabled={!isSupported || micBlockedByScreen}
                  title={
                    !isSupported
                      ? 'Voice input isn’t supported in this browser'
                      : micBlockedByScreen
                        ? 'This screen is already listening'
                        : isListening
                          ? 'Stop listening'
                          : 'Talk to Neb'
                  }
                  className={`p-2 rounded-xl border ${isListening ? 'border-[#c7a699] bg-[#c7a699]/20 text-white' : 'border-white/10 text-nebula-warmgrey hover:text-white'} disabled:opacity-40`}
                >
                  {isSupported && !micBlockedByScreen ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                </button>
                <button type="submit" disabled={!input.trim()} title="Send" className="p-2 rounded-xl bg-[#a63826] text-white disabled:opacity-40">
                  <Send className="w-4 h-4" />
                </button>
              </form>
              {micError && <p className="mt-1.5 text-[11px] text-amber-300/90">{micError}</p>}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {bubble && (
            <motion.div
              key={bubble.text}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="pointer-events-auto relative rounded-2xl rounded-br-md bg-[#f3efed] text-[#1d2427] px-4 py-3 shadow-xl shadow-black/40"
              data-testid="assistant-bubble"
            >
              <p className="text-[15px] leading-snug" style={{ fontFamily: "'Plus Jakarta Sans Variable', system-ui, sans-serif" }}>
                {bubble.text}
              </p>
              {bubble.source && <p className="mt-1 text-[11px] text-[#6b6460]">Source: {bubble.source}</p>}
              {chips.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {chips.map((c) => (
                    <button
                      key={c.label}
                      onClick={() => void execute(c.action, c.args)}
                      className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#1d3b43] text-white hover:bg-[#2f5f6b]"
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              )}
              <button onClick={() => setBubble(null)} className="absolute -top-2 -left-2 w-5 h-5 rounded-full bg-[#141110] text-nebula-warmgrey flex items-center justify-center" title="Dismiss">
                <X className="w-3 h-3" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="pointer-events-auto relative flex flex-col items-center">
        <button
          onClick={() => setOpen((v) => !v)}
          className="relative focus:outline-none group"
          title={open ? `Hide ${MASCOT_NAME}` : `Talk to ${MASCOT_NAME}`}
          data-testid="assistant-toggle"
        >
          <NebulaMascot state={state} size={size} />
          {!open && (
            <span className="absolute -top-1 right-1 flex items-center gap-1 whitespace-nowrap rounded-full bg-[#141110]/90 border border-[#c7a699]/30 px-2 py-0.5 text-[11px] text-[#f0d2bd] opacity-90 group-hover:opacity-100">
              <ChevronUp className="w-3 h-3" /> Ask {MASCOT_NAME}
            </span>
          )}
        </button>
      </div>
    </div>
  );
};
