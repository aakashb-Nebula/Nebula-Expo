import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  Camera,
  RefreshCw,
  Search,
  CheckCircle,
  AlertTriangle,
  Upload,
  ArrowLeft,
  ShieldCheck,
  Sparkles,
  Loader2,
  Mic,
  MicOff,
  ArrowRight,
  X,
  Volume2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { visitorApi } from '../../services/api';
import { LogoCandidateItem, CompanySearchItem, IdentifiedBy, SPOKEN_MATCH } from '../../types/visitor';
import { voiceService } from '../../services/voiceService';
import { assistantBus } from '../../assistant/assistantBus';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { useSectorDecks } from '../../services/showMode';

interface CameraRecognitionScreenProps {
  onCompanySelected: (company: { id: string; name: string }, by?: IdentifiedBy) => void;
  onBackToSearch: () => void;
  /** not listed: continue with sector -> sub-sector -> name, the name pre-filled with what was said or typed */
  onRegisterNew: (name?: string) => void;
  /** the exhibition hub (About NEBULA, Discover ECI, Explore industries) */
  onOpenHub?: () => void;
  onAboutNebula?: () => void;
  onDiscoverEci?: () => void;
  onExploreIndustries?: () => void;
  /** optional full-screen voice identification */
  onStartVoice?: () => void;
}

export const CameraRecognitionScreen: React.FC<CameraRecognitionScreenProps> = ({
  onCompanySelected,
  onBackToSearch,
  onRegisterNew,
  onOpenHub,
  onAboutNebula,
  onDiscoverEci,
  onExploreIndustries,
  onStartVoice,
}) => {
  const sectorDecks = useSectorDecks();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // each start/stop of the camera moves this on: a camera that opens after the screen was left is released at once
  const cameraGenRef = useRef(0);
  const isScanningRef = useRef<boolean>(false);
  const scanTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastSampleRef = useRef<number[] | null>(null);
  const lastScanAtRef = useRef<number>(0);
  const autoAdvanceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Separate sequence tokens for camera, voice, and text to prevent cross-channel race conditions
  const cameraSequenceRef = useRef<number>(0);
  const voiceSequenceRef = useRef<number>(0);
  const searchSequenceRef = useRef<number>(0);
  const hasExplicitUserActionRef = useRef<boolean>(false);
  const masterDirectoryRef = useRef<CompanySearchItem[]>([]);
  const searchDebounceTimerRef = useRef<any>(null);

  // Camera state
  const [hasCamera, setHasCamera] = useState<boolean>(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraRetry, setCameraRetry] = useState(false); // the error can be retried (permission, device busy)
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<LogoCandidateItem[]>([]);
  const [recognitionMessage, setRecognitionMessage] = useState<string | null>(null);
  const [autoConfirmed, setAutoConfirmed] = useState<LogoCandidateItem | null>(null);

  // Unified Text Search State
  // the last spoken name that matched no listed company (offered as a new company)
  const [unmatched, setUnmatched] = useState('');
  // Round 12: a company name read on the badge that is not in the directory (only lines that carry a company word,
  // so a person's name is never offered); the visitor may continue with it into the sector choice
  const [badgeNames, setBadgeNames] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<CompanySearchItem[]>([]);
  const [isSearchingText, setIsSearchingText] = useState<boolean>(false);

  // Unified Voice State
  const {
    isListening,
    transcript,
    utterance,
    error: speechError,
    startListening,
    stopListening,
    isSupported: isSpeechSupported,
  } = useSpeechRecognition();
  const [voiceStatus, setVoiceStatus] = useState<string>('Mic active · Say your company name anytime');

  // Unified company selection with complete lifecycle teardown
  const selectCompany = useCallback(
    (comp: { id: string; name: string }, source: 'camera' | 'voice' | 'text' | 'tap', heard?: string) => {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      stopListening();
      stopCamera();
      voiceService.stop();

      setAutoConfirmed({
        company_id: comp.id,
        display_name: comp.name,
        confidence: 0.98,
        match_reason: `Identified via ${source} input`,
      });

      console.log(`[UnifiedDiscovery] Company selected via ${source}: ${comp.name} (${comp.id})`);

      autoAdvanceTimerRef.current = setTimeout(() => {
        // what identified it travels with it: the confirmation screen shows it and asks for a clear confirmation
        onCompanySelected(comp, {
          source: source === 'text' ? 'search' : source,
          heard,
          certain: source === 'text' || source === 'tap',
        });
      }, 500);
    },
    [onCompanySelected, stopListening]
  );

  // Initialize camera, voice, and preload master enterprise directory on mount
  useEffect(() => {
    startCamera();
    startListening();
    voiceService.speak(
      'Show your badge, or say your company name.' // short: the microphone ignores the visitor while the kiosk speaks
    );

    // Preload complete master enterprise directory for 0ms instant speed search
    visitorApi
      .searchCompanies('*', 500)
      .then((all) => {
        if (all && all.length > 0) {
          masterDirectoryRef.current = all;
        }
      })
      .catch(() => {});

    return () => {
      stopCamera();
      stopListening();
      voiceService.stop();
      if (searchDebounceTimerRef.current) {
        clearTimeout(searchDebounceTimerRef.current);
      }
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    };
  }, [startListening]);

  const startCamera = async () => {
    setCameraError(null);
    const gen = ++cameraGenRef.current;
    try {
      // Final round: browsers expose the camera only on a secure page (https, or http://localhost on this laptop). A
      // display PC that opens http://<laptop-ip>:5173 has no navigator.mediaDevices at all - that is what produced
      // "Camera access is not supported by your browser". Say what is actually wrong.
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        const e = new Error('insecure context');
        e.name = 'InsecureContextError';
        throw e;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const e = new Error('mediaDevices unavailable');
        e.name = 'NotSupportedError';
        throw e;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: false,
      });
      if (gen !== cameraGenRef.current) {
        // the visitor left this screen (or the camera was restarted) while it was opening
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setHasCamera(true);
      assistantBus.emit({ type: 'camera', status: 'started' });

      // Start automatic periodic scanning
      startAutoScanning();
    } catch (err: any) {
      if (gen !== cameraGenRef.current) return;
      const name = err?.name || '';
      console.info('[Camera] not started:', name, err?.message);
      setHasCamera(false);
      assistantBus.emit({ type: 'camera', status: 'unavailable', detail: name || err?.message });
      // a plain reason and the fallbacks, never the browser's raw error text
      setCameraError(
        name === 'InsecureContextError'
          ? 'The camera needs a secure address: open NEBULA at https://… on this PC (or http://localhost:5173 on the laptop). Say your company name or type it below.'
          : name === 'NotSupportedError'
            ? 'This browser cannot open the camera. Say your company name or type it below.'
            : name === 'NotAllowedError' || name === 'SecurityError'
              ? 'Camera access is blocked. Allow the camera for this site and try again, or say or type your company name.'
              : name === 'NotFoundError' || name === 'OverconstrainedError'
                ? 'No camera found. Say your company name or type it below.'
                : name === 'NotReadableError' || name === 'AbortError'
                  ? 'The camera is in use by another program. Close it and try again, or say or type your company name.'
                  : 'The camera could not start. Try again, or say or type your company name.',
      );
      setCameraRetry(name !== 'InsecureContextError' && name !== 'NotSupportedError' && name !== 'NotFoundError');
    }
  };

  const stopCamera = () => {
    cameraGenRef.current++;
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  // CAMERA SCANNING PIPELINE
  const analyzeImage = useCallback(
    async (base64Image: string, isAuto: boolean = false) => {
      if (isScanningRef.current || autoConfirmed) return;
      if (hasExplicitUserActionRef.current && searchQuery.trim().length > 0) return;

      isScanningRef.current = true;
      setIsCapturing(true);

      const requestSeq = ++cameraSequenceRef.current;

      try {
        const resp = await visitorApi.recognizeLogo(base64Image);

        // Discard result if user has since typed or spoken explicitly, or if newer camera frame exists
        if (requestSeq !== cameraSequenceRef.current || hasExplicitUserActionRef.current) {
          return;
        }

        const candidateList = resp.candidates || [];
        setCandidates(candidateList);
        // a name read on the badge is offered unless the camera is sure of a listed company (>= 0.85 selects it) or
        // the read name is that same company
        const sure = candidateList.length > 0 && candidateList[0].confidence >= 0.85;
        const norm = (x: string) => x.toLowerCase().replace(/\b(pvt|private|ltd|limited|llp|inc|co)\b/g, '').replace(/[^a-z0-9]/g, '');
        setBadgeNames(sure ? [] : companyLines(resp.detected_text || []).filter((nm) => !candidateList.some((c) => norm(c.display_name).includes(norm(nm)) || norm(nm).includes(norm(c.display_name)))));
        setRecognitionMessage(resp.message);
        if (candidateList.length) {
          assistantBus.emit({ type: 'camera', status: 'candidates', count: candidateList.length, top: candidateList[0].display_name });
        }

        // Confident automatic advance when camera match is high (>= 0.85) AND user is not actively typing
        if (
          candidateList.length > 0 &&
          candidateList[0].confidence >= 0.85 &&
          !hasExplicitUserActionRef.current &&
          !autoConfirmed
        ) {
          const topCandidate = candidateList[0];
          selectCompany(
            { id: topCandidate.company_id, name: topCandidate.display_name },
            'camera',
            topCandidate.match_reason, // what the camera read, shown at confirmation
          );
        }
      } catch (err: any) {
        if (!isAuto) {
          setRecognitionMessage('Visual recognition scan error. Try speech or search below.');
        }
      } finally {
        setIsCapturing(false);
        isScanningRef.current = false;
      }
    },
    [autoConfirmed, selectCompany, searchQuery]
  );

  const startAutoScanning = () => {
    if (scanTimerRef.current) clearInterval(scanTimerRef.current);
    scanTimerRef.current = setInterval(() => {
      if (!videoRef.current || !canvasRef.current || isScanningRef.current || autoConfirmed) return;
      if (hasExplicitUserActionRef.current && searchQuery.trim().length > 1) return;

      const video = videoRef.current;
      if (video.readyState < 2) return;

      const canvas = canvasRef.current;
      // large enough for on-device OCR and logo matching (local recognition reads the badge itself)
      canvas.width = 960;
      canvas.height = video.videoWidth ? Math.round((960 * video.videoHeight) / video.videoWidth) : 540;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      // Lightweight 16-point sampling to detect frame changes
      try {
        const samplePixels: number[] = [];
        const stepX = Math.floor(canvas.width / 4);
        const stepY = Math.floor(canvas.height / 4);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let x = stepX; x < canvas.width; x += stepX) {
          for (let y = stepY; y < canvas.height; y += stepY) {
            const idx = (y * canvas.width + x) * 4;
            samplePixels.push(imgData[idx] + imgData[idx + 1] + imgData[idx + 2]);
          }
        }

        if (lastSampleRef.current && lastSampleRef.current.length === samplePixels.length) {
          let diffSum = 0;
          for (let i = 0; i < samplePixels.length; i++) {
            diffSum += Math.abs(samplePixels[i] - lastSampleRef.current[i]);
          }
          // If frame is virtually identical to last scanned frame (< 30 pixel diff), skip redundant analysis
          // unchanged picture: skip, but look again every 3 s (the first frame may have been taken while the camera woke up)
          if (diffSum < 30 && Date.now() - lastScanAtRef.current < 3000) {
            return;
          }
        }
        lastSampleRef.current = samplePixels;
      } catch (_) {}

      lastScanAtRef.current = Date.now();
      const b64 = canvas.toDataURL('image/jpeg', 0.85);
      analyzeImage(b64, true);
    }, 400); // a frame takes ~0.3 s to read on the backend; never more than one in flight (isScanningRef)
  };

  const manualCapture = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;

    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const b64 = canvas.toDataURL('image/jpeg', 0.85);
    setCapturedImage(b64);
    analyzeImage(b64, false);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const b64 = reader.result as string;
      setCapturedImage(b64);
      analyzeImage(b64, false);
    };
    reader.readAsDataURL(file);
  };

  const resetCapture = () => {
    setAutoConfirmed(null);
    setCapturedImage(null);
    setCandidates([]);
    setRecognitionMessage(null);
    hasExplicitUserActionRef.current = false;
    if (!hasCamera) {
      startCamera();
    } else {
      startAutoScanning();
    }
  };

  // UNIFIED VOICE INPUT PIPELINE: a finished utterance goes through the shared resolution rule
  useEffect(() => {
    if (!utterance || utterance.id === voiceSequenceRef.current) return;

    const reqSeq = (voiceSequenceRef.current = utterance.id);
    const spokenRaw = utterance.text;

    setVoiceStatus(`Heard: "${spokenRaw}". Looking it up...`);

    // The microphone is open the whole time this screen shows, in a busy hall: only the whole name (or a listed alias)
    // proposes a company, and even that goes to the confirmation screen. Part of a name, or a name several companies
    // share, is offered as a choice; greetings and room noise change nothing.
    visitorApi
      .resolveCompany(spokenRaw, 'voice')
      .then(async (res) => {
        if (reqSeq !== voiceSequenceRef.current) return; // Stale voice query superseded
        if (res.status === 'unclear') {
          setVoiceStatus(`Heard "${spokenRaw}", which is not a company name. Say your company name, or type it below.`);
          return;
        }
        hasExplicitUserActionRef.current = true; // a name was said: it supersedes camera frames
        if (res.company && SPOKEN_MATCH.includes(res.status)) {
          setSearchResults([res.company]);
          setVoiceStatus(`You said "${spokenRaw}": ${res.company.display_name}. Please confirm on the next screen.`);
          selectCompany({ id: res.company.id, name: res.company.display_name }, 'voice', spokenRaw);
        } else if (res.candidates.length) {
          setSearchResults(res.candidates);
          setVoiceStatus(
            res.status === 'partial'
              ? `You said "${spokenRaw}", which is only part of a name. Tap yours below, or say the full name.`
              : `"${spokenRaw}" fits more than one company. Please choose yours.`,
          );
        } else {
          setUnmatched(spokenRaw);
          const near = await visitorApi.searchCompanies(spokenRaw, 5);
          if (reqSeq !== voiceSequenceRef.current) return;
          setSearchResults(near);
          setVoiceStatus(near.length ? `Found ${near.length} similar names. Please choose yours.` : `No exact match for "${spokenRaw}". Try typing in the search box.`);
          if (!near.length) hasExplicitUserActionRef.current = false; // unrelated speech must not switch the camera off
        }
      })
      .catch((err) => {
        hasExplicitUserActionRef.current = false;
        console.warn('Voice company search error:', err);
      });
  }, [utterance, selectCompany]);

  // UNIFIED SPEED SEARCH PIPELINE (0ms Synchronous Match + Debounced Background Sync)
  const handleTextSearchChange = (val: string) => {
    setSearchQuery(val);
    hasExplicitUserActionRef.current = val.trim().length > 0;
    const reqSeq = ++searchSequenceRef.current;

    const trimmed = val.trim();
    if (!trimmed) {
      setSearchResults([]);
      setIsSearchingText(false);
      if (searchDebounceTimerRef.current) {
        clearTimeout(searchDebounceTimerRef.current);
      }
      return;
    }

    const mappedQuery = trimmed.toLowerCase();

    // 1. INSTANT 0ms In-Memory Scored Match from Preloaded Master Directory
    if (masterDirectoryRef.current.length > 0) {
      const scored = masterDirectoryRef.current
        .map((item) => {
          const name = item.display_name.toLowerCase();
          const legal = (item.legal_name || '').toLowerCase();
          const dom = (item.website_domain || '').toLowerCase();
          const tokens = name.split(/[^a-z0-9]+/).filter(Boolean);

          let score = 0;
          if (name === mappedQuery || legal === mappedQuery) {
            score = 1000;
          } else if (name.startsWith(mappedQuery)) {
            score = 500 + Math.max(0, 50 - name.length);
          } else if (tokens.some((t) => t.startsWith(mappedQuery))) {
            score = 300 + Math.max(0, 50 - name.length);
          } else if (name.includes(mappedQuery)) {
            score = 150;
          } else if (legal && legal.includes(mappedQuery)) {
            score = 120;
          } else if (dom && dom.includes(mappedQuery)) {
            score = 80;
          }
          return { item, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 8)
        .map((x) => x.item);

      if (scored.length > 0) {
        setSearchResults(scored);
      }
    }

    // 2. Debounced Network Sync (60ms) for Fresh Backend Merges
    if (searchDebounceTimerRef.current) {
      clearTimeout(searchDebounceTimerRef.current);
    }
    searchDebounceTimerRef.current = setTimeout(() => {
      setIsSearchingText(true);
      visitorApi
        .searchCompanies(mappedQuery, 8)
        .then((results) => {
          if (reqSeq !== searchSequenceRef.current) return;
          if (results && results.length > 0) {
            setSearchResults(results);
          }
          setIsSearchingText(false);
        })
        .catch(() => {
          if (reqSeq === searchSequenceRef.current) {
            setIsSearchingText(false);
          }
        });
    }, 60);
  };

  const handleKeyDownSearch = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      e.preventDefault();
      // resolve what was typed with the shared rule; never take the first row of an older list
      const reqSeq = ++searchSequenceRef.current;
      visitorApi
        .resolveCompany(searchQuery.trim(), 'search')
        .then((res) => {
          if (reqSeq !== searchSequenceRef.current) return;
          if (res.company) selectCompany({ id: res.company.id, name: res.company.display_name }, 'text');
          else if (res.candidates.length) setSearchResults(res.candidates);
          // Round 12: not in the directory: straight on to the sector choice with the name as typed
          else onRegisterNew(searchQuery.trim());
        })
        .catch((err) => console.warn('Company search error:', err));
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-4 sm:py-6 space-y-4">
      {/* Entry header: NEBULA identity, what to do, and the other experiences one tap away */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-nebula-sage/15">
        <div className="flex items-center gap-4">
          <span className="rounded-xl bg-white px-3 py-2 shrink-0">
            <img src="/nebula-logo.png" alt="Nebula KnowLab" className="h-8 w-auto" draggable={false} />
          </span>
          <div>
            <p className="text-[11px] tracking-[0.32em] uppercase text-nebula-blush" style={{ fontFamily: "'DM Mono', monospace" }}>
              {sectorDecks ? 'Explore your industry' : 'Explore your organisation'}
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              Show your badge, say or search your company<span className="text-nebula-blush">.</span>
            </h1>
          </div>
        </div>
        <nav className="flex flex-wrap items-center gap-2 text-xs" aria-label="Other experiences">
          {onAboutNebula && (
            <button onClick={() => { stopCamera(); stopListening(); voiceService.stop(); onAboutNebula(); }} className="px-3 py-1.5 rounded-full border border-nebula-sage/20 text-nebula-warmgrey hover:text-white hover:border-nebula-blush/60 transition-colors">
              About NEBULA
            </button>
          )}
          {onDiscoverEci && (
            <button onClick={() => { stopCamera(); stopListening(); voiceService.stop(); onDiscoverEci(); }} className="px-3 py-1.5 rounded-full border border-nebula-sage/20 text-nebula-warmgrey hover:text-white hover:border-nebula-blush/60 transition-colors">
              Discover ECI
            </button>
          )}
          {onExploreIndustries && (
            <button onClick={() => { stopCamera(); stopListening(); voiceService.stop(); onExploreIndustries(); }} className="px-3 py-1.5 rounded-full border border-nebula-sage/20 text-nebula-warmgrey hover:text-white hover:border-nebula-blush/60 transition-colors">
              Explore industries
            </button>
          )}
          <button
            onClick={() => {
              stopCamera();
              stopListening();
              voiceService.stop();
              (onOpenHub || onBackToSearch)();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-nebula-coolgrey hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All experiences</span>
          </button>
        </nav>
      </div>

      {/* Main Unified Identification Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Camera Viewport (7 Cols) */}
        <div className="lg:col-span-7 bg-nebula-surface-900 border border-nebula-sage/20 rounded-2xl p-4 flex flex-col items-center shadow-2xl relative overflow-hidden">
          <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden flex items-center justify-center border border-nebula-sage/10">
            {capturedImage ? (
              <img
                src={capturedImage}
                alt="Captured badge"
                className="w-full h-full object-cover"
              />
            ) : hasCamera ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />

                {/* Animated Laser Scanning Line */}
                <motion.div
                  className="absolute left-4 right-4 h-0.5 bg-gradient-to-r from-transparent via-nebula-sage to-transparent shadow-[0_0_12px_#bdd1cf]"
                  animate={{ y: [16, 210, 16] }}
                  transition={{ duration: 2.0, repeat: Infinity, ease: 'easeInOut' }}
                />

                {/* Targeting Reticle Frame */}
                <div className="absolute inset-6 border-2 border-dashed border-nebula-sage/30 rounded-xl pointer-events-none flex flex-col justify-between p-3">
                  <div className="flex justify-between">
                    <div className="w-5 h-5 border-t-2 border-l-2 border-nebula-sage" />
                    <div className="w-5 h-5 border-t-2 border-r-2 border-nebula-sage" />
                  </div>
                  <div className="text-center">
                    <span className="text-[11px] font-mono text-nebula-sage bg-black/75 px-3 py-1 rounded-full border border-nebula-sage/30 backdrop-blur-sm inline-flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin text-nebula-sage" />
                      <span>Scanning Badge · Voice & Search Active</span>
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <div className="w-5 h-5 border-b-2 border-l-2 border-nebula-sage" />
                    <div className="w-5 h-5 border-b-2 border-r-2 border-nebula-sage" />
                  </div>
                </div>

                {/* Auto-confirmation banner */}
                {autoConfirmed && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="absolute inset-0 bg-nebula-teal-dark/85 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center z-30"
                  >
                    <CheckCircle className="w-14 h-14 text-nebula-sage mb-3" />
                    <h3 className="text-xl font-bold text-white mb-1">
                      {autoConfirmed.display_name}
                    </h3>
                    <p className="text-xs text-nebula-sage font-mono">
                      Enterprise Confirmed · Launching Experience...
                    </p>
                  </motion.div>
                )}
              </>
            ) : (
              <div className="text-center p-6 space-y-3">
                <AlertTriangle className="w-10 h-10 text-nebula-blush mx-auto" />
                <p className="text-xs text-nebula-warmgrey max-w-xs" data-testid="camera-error">{cameraError}</p>
                {cameraRetry && (
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="block mx-auto px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors"
                    data-testid="camera-retry"
                  >
                    Try the camera again
                  </button>
                )}
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-nebula-teal text-white text-xs font-medium cursor-pointer hover:bg-nebula-slate transition-colors">
                  <Upload className="w-4 h-4" />
                  <span>Upload Badge Photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            )}
          </div>

          <canvas ref={canvasRef} className="hidden" />

          {/* Camera Auxiliary Controls */}
          <div className="mt-3 flex items-center justify-between w-full text-xs">
            <div className="flex items-center gap-2">
              {capturedImage ? (
                <button
                  onClick={resetCapture}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-nebula-surface-800 border border-nebula-sage/20 text-nebula-warmgrey text-xs hover:bg-nebula-surface-700 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Resume Live Feed</span>
                </button>
              ) : hasCamera ? (
                <button
                  onClick={manualCapture}
                  disabled={isCapturing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-nebula-teal-dark/80 border border-nebula-sage/40 text-nebula-sage hover:bg-nebula-teal-dark/60 transition-colors text-xs disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{isCapturing ? 'Analyzing...' : 'Freeze Frame'}</span>
                </button>
              ) : null}

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-nebula-surface-800 border border-nebula-sage/20 text-nebula-warmgrey text-xs cursor-pointer hover:bg-nebula-surface-700 transition-colors">
                <Upload className="w-3.5 h-3.5 text-nebula-coolgrey" />
                <span>Upload Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="text-[11px] text-nebula-coolgrey font-mono flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-nebula-sage animate-pulse" />
              <span>{hasCamera ? 'Camera Live' : 'Camera unavailable'}</span>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Concurrent Voice & Text Search HUD (5 Cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* 1. Unified Search Input Box (Concurrent with Camera) */}
          <div className="bg-nebula-surface-900 border border-nebula-sage/20 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-mono tracking-wider text-nebula-sage font-semibold flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-nebula-sage" />
                <span>Instant Enterprise Search</span>
              </span>
              <span className="text-[10px] font-mono text-nebula-coolgrey">Directory search</span>
            </div>

            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-nebula-coolgrey absolute left-3.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleTextSearchChange(e.target.value)}
                onKeyDown={handleKeyDownSearch}
                placeholder="Type company (e.g. LG, Aqua Group, TCS, CRI)..."
                className="w-full bg-nebula-surface-950 border border-nebula-sage/20 focus:border-nebula-sage rounded-xl pl-9 pr-8 py-2.5 text-xs text-white placeholder-nebula-slate focus:outline-none transition-all shadow-inner"
              />
              {searchQuery && (
                <button
                  onClick={() => handleTextSearchChange('')}
                  className="absolute right-2.5 p-1 text-nebula-coolgrey hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Instant Search Results Dropdown List */}
            {searchResults.length > 0 && (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1 pt-1 border-t border-nebula-sage/10">
                <span className="text-[10px] font-mono uppercase text-nebula-coolgrey block px-1">
                  Matching Enterprises (Hit Enter or Click):
                </span>
                {searchResults.map((item) => (
                  <button
                    key={item.id}
                    onClick={() =>
                      selectCompany({ id: item.id, name: item.display_name }, 'text')
                    }
                    className="w-full p-2.5 rounded-xl bg-nebula-surface-800 hover:bg-nebula-teal-dark/60 border border-nebula-teal-dark/30 hover:border-nebula-sage/50 flex items-center justify-between text-xs text-nebula-warmgrey transition-all cursor-pointer group text-left"
                  >
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-nebula-sage shrink-0" />
                      <span className="font-semibold text-white group-hover:text-nebula-sage">
                        {item.display_name}
                      </span>
                    </div>
                    <ArrowRight className="w-3 h-3 text-nebula-slate group-hover:text-nebula-sage group-hover:translate-x-0.5 transition-transform" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2. Unified Voice Recognition HUD (Concurrent with Camera) */}
          <div className="bg-nebula-surface-900 border border-nebula-sage/20 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-mono tracking-wider text-nebula-blush font-semibold flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-nebula-blush" />
                <span>Concurrent Voice Recognition</span>
              </span>
              <button
                onClick={isListening ? stopListening : startListening}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-all ${
                  isListening
                    ? 'bg-nebula-plum/70 border border-nebula-blush/40 text-nebula-blush animate-pulse'
                    : 'bg-nebula-surface-700 text-nebula-coolgrey hover:text-white'
                }`}
              >
                {isListening ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                <span>{isListening ? 'Listening' : 'Start Mic'}</span>
              </button>
            </div>

            {/* Visualizer & Transcription readout */}
            <div className="p-3 rounded-xl bg-nebula-surface-950 border border-nebula-sage/15 flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-all ${
                  isListening
                    ? 'bg-gradient-to-tr from-nebula-terracotta to-nebula-blush shadow-lg shadow-nebula-blush/40 animate-pulse'
                    : 'bg-nebula-surface-700 border border-nebula-surface-700'
                }`}
              >
                <Mic className={`w-4 h-4 ${isListening ? 'text-white' : 'text-nebula-slate'}`} />
              </div>

              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {transcript ? `"${transcript}"` : 'Say company name...'}
                </div>
                {speechError && !isListening ? (
                  // Round 15: why the microphone cannot be used (never treated as an answer); search stays available
                  <div className="text-[11px] text-nebula-blush mt-0.5" data-testid="camera-mic-error">
                    {speechError}
                  </div>
                ) : (
                  <div className="text-[11px] font-mono text-nebula-coolgrey truncate mt-0.5">
                    {isListening ? voiceStatus : 'Microphone off · tap Start Mic, or search'}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 3. Visual Detection Matches / Camera Candidates */}
          <div className="bg-nebula-surface-900 border border-nebula-sage/20 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-nebula-sage/10">
              <span className="text-xs uppercase font-mono tracking-wider text-nebula-coolgrey font-semibold flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-nebula-sage" />
                <span>Camera Visual Candidates</span>
              </span>
              {isCapturing && (
                <span className="text-[10px] font-mono text-nebula-sage flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-nebula-sage animate-ping" />
                  Analyzing
                </span>
              )}
            </div>

            {candidates.length > 0 ? (
              <div className="space-y-1.5">
                {candidates.map((cand) => (
                  <button
                    key={cand.company_id}
                    onClick={() =>
                      selectCompany(
                        { id: cand.company_id, name: cand.display_name },
                        'tap'
                      )
                    }
                    className="w-full text-left p-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 hover:border-nebula-sage hover:bg-nebula-teal-dark/40 transition-all flex items-center justify-between group"
                  >
                    <div>
                      <div className="text-xs font-bold text-white group-hover:text-nebula-sage flex items-center gap-1.5">
                        <span>{cand.display_name}</span>
                        <ShieldCheck className="w-3 h-3 text-nebula-sage" />
                      </div>
                      <div className="text-[10px] text-nebula-coolgrey">
                        {cand.website_domain || 'Verified Enterprise'}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-nebula-sage bg-nebula-teal-dark/60 px-2 py-0.5 rounded-full border border-nebula-teal/40">
                      {Math.round(cand.confidence * 100)}%
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-center py-4 text-nebula-slate text-xs">
                {recognitionMessage || 'Hold badge in targeting frame to auto-detect'}
              </div>
            )}

            {/* Read on the badge but not in the directory: continue with that name (the visitor chooses) */}
            {badgeNames.length > 0 && (
              <div className="pt-2 border-t border-nebula-sage/10 flex flex-wrap items-center justify-center gap-2" data-testid="camera-badge-names">
                <span className="text-[11px] font-mono uppercase tracking-wider text-nebula-coolgrey">Read on your badge</span>
                {badgeNames.map((nm) => (
                  <button
                    key={nm}
                    onClick={() => onRegisterNew(nm)}
                    className="px-3 py-1.5 rounded-lg border border-nebula-sage/40 text-[12px] text-white hover:bg-nebula-teal-dark/60 cursor-pointer"
                    data-testid="camera-badge-name"
                  >
                    Continue as “{nm}” →
                  </button>
                ))}
              </div>
            )}

            {/* Not listed: straight on to industry -> sub-sector, with what was said or typed */}
            <div className="pt-2 border-t border-nebula-sage/10 text-center">
              <button
                onClick={() => onRegisterNew((unmatched || searchQuery || '').trim())}
                className="text-[12px] text-nebula-sage hover:underline"
                data-testid="camera-add-company"
              >
                {(unmatched || searchQuery || '').trim()
                  ? `Not listed? Continue as “${(unmatched || searchQuery).trim()}” (choose its industry next) →`
                  : 'Not listed? Add your company (industry → sub-sector → name) →'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/** Lines read on a badge that name a company (they carry a company word such as Ltd, Pvt, Industries, Technologies);
 *  shown as read, title-cased when the badge prints capitals. Never a guess: an empty list when nothing qualifies. */
const COMPANY_WORD = /\b(ltd|limited|pvt|private|llp|inc|corp|corporation|company|industries|industry|technologies|technology|solutions|systems|group|enterprises|engineering|engineers|exports|international|motors|pumps|foods|textiles|mills|labs|laboratories|hospitals?|pharma|pharmaceuticals|logistics|infra|infrastructure|constructions?|steels?|plastics|electricals?|electronics|agro|software|consultancy|consulting|services)\b/i;
const NOT_A_NAME = /\b(visitor|delegate|exhibitor|expo|exhibition|badge|pass|hall|stall|booth|day \d|www\.|https?:|@)\b/i;
export function companyLines(lines: string[]): string[] {
  const out: string[] = [];
  for (const raw of lines) {
    const l = raw.replace(/[^\p{L}\p{N}&.,'() -]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (l.length < 4 || l.length > 48 || !/[A-Za-z]{3}/.test(l) || !COMPANY_WORD.test(l) || NOT_A_NAME.test(l)) continue;
    const name = l === l.toUpperCase() ? l.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()) : l;
    // a second, slightly misread reading of the same line ("7entrix ... Ltl") is not offered again
    if (out.some((o) => nearlySame(o, name))) continue;
    out.push(name);
    if (out.length >= 2) break;
  }
  return out;
}

/** two readings of one printed line: equal after dropping case and punctuation, but for a few characters */
function nearlySame(a: string, b: string): boolean {
  const x = a.toLowerCase().replace(/[^a-z0-9]/g, '');
  const y = b.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (Math.abs(x.length - y.length) > 3) return false;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[y.length] <= Math.max(2, Math.round(Math.min(x.length, y.length) * 0.15));
}
