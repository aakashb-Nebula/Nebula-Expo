import { useState, useEffect, useCallback, useRef } from 'react';
import { LocalVoice, localVoiceSupported, VoiceResult } from './localVoice';

/** Local Whisper on the NEBULA backend is the voice engine; the browser recogniser is only the fallback. */
const wantLocal = () => localVoiceSupported() && (window as any).__NEBULA_SPEECH_ENGINE !== 'browser';

/** Round 15: the visitor-facing reasons the microphone cannot be used (manual entry always stays available) */
export const MIC_MESSAGES = {
  insecure:
    'Voice input is off on this connection: the browser allows the microphone only on a secure page (https) or on this computer’s own address (localhost). Please type your company name.',
  denied: 'Microphone access is blocked in this browser. Please type your company name, or hold up a badge to the camera.',
  noMic: 'No microphone detected. Camera badge scanning and search remain active.',
} as const;

/**
 * Why the microphone cannot be used before asking for it: browsers block it on plain-http pages other than localhost
 * (a LAN address such as http://192.168.x.x), and a visitor or staff member may have blocked it for this site. Asking
 * anyway only produces the recogniser's "not-allowed" error, so the hook does not ask.
 */
export async function micBlockedReason(): Promise<keyof typeof MIC_MESSAGES | null> {
  if (typeof window === 'undefined') return null;
  if (window.isSecureContext === false) return 'insecure';
  try {
    const st = await (navigator as any).permissions?.query?.({ name: 'microphone' as PermissionName });
    if (st?.state === 'denied') return 'denied';
  } catch {
    /* the Permissions API cannot tell: try the microphone */
  }
  return null;
}

// SpeechRecognition interface declarations for TypeScript
interface IWindow extends Window {
  SpeechRecognition?: any;
  webkitSpeechRecognition?: any;
}

export function useSpeechRecognition() {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  // A finished utterance: what the recogniser settled on, not the partial words on the way there ("Apex Coco" is a
  // partial result of "Apex Coco and Solar"). Company identification acts on this, never on `transcript`.
  const [utterance, setUtterance] = useState<{ text: string; id: number } | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState(false);
  const recognitionRef = useRef<any>(null);
  const shouldListenRef = useRef<boolean>(false);
  const restartTimerRef = useRef<NodeJS.Timeout | null>(null);
  // local engine state: microphone level, speech in progress, transcription running, and the server's reading
  const [engine, setEngine] = useState<'local' | 'browser'>(wantLocal() ? 'local' : 'browser');
  const [level, setLevel] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [heard, setHeard] = useState<VoiceResult | null>(null);
  const localRef = useRef<LocalVoice | null>(null);
  /** why the microphone cannot be used here, or null */
  const [micBlocked, setMicBlocked] = useState<keyof typeof MIC_MESSAGES | null>(null);
  const startRunRef = useRef(0);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const win = window as unknown as IWindow;
    const SpeechRecognitionClass = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRecognitionClass) {
      setIsSupported(true);
      const recognition = new SpeechRecognitionClass();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        setIsListening(true);
        setError(null);
      };

      recognition.onresult = (event: any) => {
        let currentTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          currentTranscript += event.results[i][0].transcript;
        }
        const heard = currentTranscript.trim();
        if (heard) {
          setTranscript(heard);
          const last = event.results[event.results.length - 1];
          if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
          const settle = () => setUtterance((u) => ({ text: heard, id: (u?.id ?? 0) + 1 }));
          // final result, or (some recognisers never mark one) the same words for 1.4 s
          if (last?.isFinal) settle();
          else settleTimerRef.current = window.setTimeout(settle, 1400);
        }
      };

      recognition.onerror = (event: any) => {
        if (event.error === 'not-allowed' || event.error === 'permission-denied' || event.error === 'service-not-allowed') {
          // never treated as an answer: listening stops, the reason is shown and typing stays available
          shouldListenRef.current = false;
          const why = window.isSecureContext === false ? 'insecure' : 'denied';
          console.info(`[voice] microphone not available (${event.error}, ${why}); manual entry stays available`);
          setMicBlocked(why);
          setError(MIC_MESSAGES[why]);
          setIsListening(false);
        } else if (event.error === 'audio-capture') {
          console.info('[voice] no microphone detected (audio-capture)');
          shouldListenRef.current = false;
          setError('No microphone detected. Camera badge scanning and search remain active.');
          setIsListening(false);
        } else if (event.error !== 'no-speech') {
          // Non-fatal errors, keep listening flag intact
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        // Automatically revive microphone if continuous listening is requested
        if (shouldListenRef.current) {
          clearRestartTimer();
          restartTimerRef.current = setTimeout(() => {
            if (shouldListenRef.current && recognitionRef.current) {
              try {
                recognitionRef.current.start();
              } catch (_) {
                // Ignore transient invalid state if already started
              }
            }
          }, 200);
        }
      };

      recognitionRef.current = recognition;
    } else {
      setIsSupported(wantLocal());
    }
    if (wantLocal()) setIsSupported(true);

    return () => {
      localRef.current?.stop();
      localRef.current = null;
      shouldListenRef.current = false;
      clearRestartTimer();
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (e) {
          // ignore
        }
      }
    };
  }, [clearRestartTimer]);

  const stopListening = useCallback(() => {
    shouldListenRef.current = false;
    startRunRef.current++;
    if (localRef.current) {
      localRef.current.stop();
      localRef.current = null;
      setLevel(0);
      setSpeaking(false);
    }
    clearRestartTimer();
    if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (err) {
        // ignore
      }
    }
    setIsListening(false);
  }, [clearRestartTimer]);

  const startListening = useCallback(() => {
    setError(null);
    setTranscript('');
    clearRestartTimer();
    shouldListenRef.current = true;
    const run = ++startRunRef.current;
    // Round 15: do not ask for a microphone the browser will refuse (that only raises "not-allowed"): say why instead
    void micBlockedReason().then((why) => {
      if (run !== startRunRef.current || !shouldListenRef.current) return; // stopped or restarted meanwhile
      if (why) {
        shouldListenRef.current = false;
        setMicBlocked(why);
        setError(MIC_MESSAGES[why]);
        setIsListening(false);
        return;
      }
      setMicBlocked(null);
      begin();
    });
  }, [clearRestartTimer, engine]); // eslint-disable-line react-hooks/exhaustive-deps

  const begin = () => {
    if (engine === 'local' && wantLocal()) {
      if (localRef.current) return;
      const lv = new LocalVoice({
        onStart: () => {
          setIsListening(true);
          setError(null);
        },
        onLevel: setLevel,
        onSpeech: setSpeaking,
        onBusy: setBusy,
        onPartial: (txt) => setTranscript(txt), // online voice: the words appear as they are spoken
        onResult: (r) => {
          setHeard(r);
          setTranscript(r.text);
          setUtterance((u) => ({ text: r.text, id: (u?.id ?? 0) + 1 }));
        },
        onError: (msg, fatal, reason) => {
          if (!fatal) return;
          lv.stop();
          localRef.current = null;
          setIsListening(false);
          if (reason === 'denied' || reason === 'no-mic') {
            // the browser recogniser would be refused the same microphone: no second request, just the reason
            shouldListenRef.current = false;
            const why = reason === 'no-mic' ? 'noMic' : window.isSecureContext === false ? 'insecure' : 'denied';
            setMicBlocked(why);
            setError(MIC_MESSAGES[why]);
            return;
          }
          // the local engine cannot be used here: fall back to the browser recogniser when there is one
          if (recognitionRef.current) {
            setEngine('browser');
            try {
              recognitionRef.current.start();
            } catch {
              setError(msg);
            }
          } else setError(msg);
        },
      });
      localRef.current = lv;
      void lv.start();
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.start();
      } catch (err: any) {
        if (err.name === 'InvalidStateError') {
          // Already running, keep shouldListenRef true
          setIsListening(true);
        } else {
          console.warn('Recognition start exception:', err);
          setError('Unable to activate microphone. Please type your company name.');
        }
      }
    } else {
      setError('Speech recognition is not supported in this browser. Please use keyboard search.');
    }
  };

  const resetTranscript = useCallback(() => {
    setTranscript('');
  }, []);

  return {
    isListening,
    transcript,
    utterance,
    error,
    isSupported,
    startListening,
    stopListening,
    resetTranscript,
    /** why the microphone cannot be used here ('insecure', 'denied', 'noMic'), or null */
    micBlocked,
    /** 'local' (Whisper on this machine) or 'browser' (fallback) */
    engine,
    /** microphone level 0-1, speech detected, transcription running, and what the server understood */
    level,
    speaking,
    busy,
    heard,
  };
}
