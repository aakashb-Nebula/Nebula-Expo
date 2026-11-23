import { useState, useEffect, useCallback, useRef } from 'react';

// SpeechRecognition interface declarations for TypeScript
interface IWindow extends Window {
  SpeechRecognition?: any;
  webkitSpeechRecognition?: any;
}

export function useSpeechRecognition() {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState(false);
  const recognitionRef = useRef<any>(null);
  const shouldListenRef = useRef<boolean>(false);
  const restartTimerRef = useRef<NodeJS.Timeout | null>(null);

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
        if (currentTranscript.trim()) {
          setTranscript(currentTranscript.trim());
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
      setIsSupported(false);
    }

    return () => {
      shouldListenRef.current = false;
      clearRestartTimer();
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
    clearRestartTimer();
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
  }, [clearRestartTimer]);

  const resetTranscript = useCallback(() => {
    setTranscript('');
  }, []);

  return {
    isListening,
    transcript,
    error,
    isSupported,
    startListening,
    stopListening,
    resetTranscript,
  };
}
