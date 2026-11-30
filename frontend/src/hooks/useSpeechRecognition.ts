import { useState, useEffect, useCallback, useRef } from 'react';
import { LocalVoice, localVoiceSupported, VoiceResult } from './localVoice';

/** Local Whisper on the NEBULA backend is the voice engine; the browser recogniser is only the fallback. */
const wantLocal = () => localVoiceSupported() && (window as any).__NEBULA_SPEECH_ENGINE !== 'browser';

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
        console.warn('Speech recognition error:', event.error);
        if (event.error === 'not-allowed' || event.error === 'permission-denied') {
          shouldListenRef.current = false;
          setError('Microphone access was denied. You can hold a badge or type your company name.');
          setIsListening(false);
        } else if (event.error === 'audio-capture') {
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
        onError: (msg, fatal) => {
          if (!fatal) return;
          lv.stop();
          localRef.current = null;
          setIsListening(false);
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
  }, [clearRestartTimer, engine]);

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
    /** 'local' (Whisper on this machine) or 'browser' (fallback) */
    engine,
    /** microphone level 0-1, speech detected, transcription running, and what the server understood */
    level,
    speaking,
    busy,
    heard,
  };
}
