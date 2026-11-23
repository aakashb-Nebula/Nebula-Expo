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
import { LogoCandidateItem, CompanySearchItem } from '../../types/visitor';
import { voiceService } from '../../services/voiceService';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';

interface CameraRecognitionScreenProps {
  onCompanySelected: (company: { id: string; name: string }) => void;
  onBackToSearch: () => void;
  onRegisterNew: () => void;
}

// Authoritative acronym & alias normalization dictionary
const COMPANY_ALIASES: Record<string, string> = {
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

export const CameraRecognitionScreen: React.FC<CameraRecognitionScreenProps> = ({
  onCompanySelected,
  onBackToSearch,
  onRegisterNew,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isScanningRef = useRef<boolean>(false);
  const scanTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastSampleRef = useRef<number[] | null>(null);
  const autoAdvanceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Separate sequence tokens for camera, voice, and text to prevent cross-channel race conditions
  const cameraSequenceRef = useRef<number>(0);
  const voiceSequenceRef = useRef<number>(0);
  const searchSequenceRef = useRef<number>(0);
  const hasExplicitUserActionRef = useRef<boolean>(false);

  // Camera state
  const [hasCamera, setHasCamera] = useState<boolean>(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<LogoCandidateItem[]>([]);
  const [recognitionMessage, setRecognitionMessage] = useState<string | null>(null);
  const [autoConfirmed, setAutoConfirmed] = useState<LogoCandidateItem | null>(null);

  // Unified Text Search State
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<CompanySearchItem[]>([]);
  const [isSearchingText, setIsSearchingText] = useState<boolean>(false);

  // Unified Voice State
  const {
    isListening,
    transcript,
    error: speechError,
    startListening,
    stopListening,
    isSupported: isSpeechSupported,
  } = useSpeechRecognition();
  const [voiceStatus, setVoiceStatus] = useState<string>('Mic active · Say your company name anytime');

  // Unified company selection with complete lifecycle teardown
  const selectCompany = useCallback(
    (comp: { id: string; name: string }, source: 'camera' | 'voice' | 'text') => {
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
        onCompanySelected(comp);
      }, 500);
    },
    [onCompanySelected, stopListening]
  );

  // Initialize camera and voice simultaneously on mount
  useEffect(() => {
    startCamera();
    startListening();
    voiceService.speak(
      'Hold your company badge before the camera or speak your company name.'
    );

    return () => {
      stopCamera();
      stopListening();
      voiceService.stop();
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    };
  }, [startListening]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera access is not supported by your browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setHasCamera(true);

      // Start automatic periodic scanning
      startAutoScanning();
    } catch (err: any) {
      console.warn('Camera stream error:', err);
      setHasCamera(false);
      setCameraError(
        err.message || 'Unable to access camera. Please allow camera permissions or use speech / search.'
      );
    }
  };

  const stopCamera = () => {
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
        setRecognitionMessage(resp.message);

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
            'camera'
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
      canvas.width = 360;
      canvas.height = 270;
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
          if (diffSum < 30) {
            return;
          }
        }
        lastSampleRef.current = samplePixels;
      } catch (_) {}

      const b64 = canvas.toDataURL('image/jpeg', 0.72);
      analyzeImage(b64, true);
    }, 750);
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

  // UNIFIED VOICE INPUT PIPELINE
  useEffect(() => {
    if (!transcript || !transcript.trim()) return;

    // Voice utterance is explicit user action: increments sequence and supersedes camera frames
    hasExplicitUserActionRef.current = true;
    const reqSeq = ++voiceSequenceRef.current;

    const spokenRaw = transcript.trim();
    const spokenLower = spokenRaw.toLowerCase().replace(/[^a-z0-9\s]/g, '');
    const mappedAlias = COMPANY_ALIASES[spokenLower] || COMPANY_ALIASES[spokenRaw.toLowerCase()];
    const queryTerm = mappedAlias || spokenRaw;

    setVoiceStatus(`Heard: "${spokenRaw}". Searching...`);

    visitorApi
      .searchCompanies(queryTerm, 5)
      .then((results) => {
        if (reqSeq !== voiceSequenceRef.current) return; // Stale voice query superseded

        setSearchResults(results);
        if (results.length > 0) {
          const top = results[0];
          const topLower = top.display_name.toLowerCase();
          const queryLower = queryTerm.toLowerCase();

          if (
            topLower.includes(queryLower) ||
            queryLower.includes(topLower) ||
            mappedAlias ||
            results.length === 1
          ) {
            setVoiceStatus(`Identified ${top.display_name}!`);
            selectCompany({ id: top.id, name: top.display_name }, 'voice');
          } else {
            setVoiceStatus(`Found ${results.length} matches. Click or confirm your enterprise.`);
          }
        } else {
          setVoiceStatus(`No exact match for "${spokenRaw}". Try typing in the search box.`);
        }
      })
      .catch((err) => {
        console.warn('Voice company search error:', err);
      });
  }, [transcript, selectCompany]);

  // UNIFIED TEXT SEARCH PIPELINE
  const handleTextSearchChange = (val: string) => {
    setSearchQuery(val);
    hasExplicitUserActionRef.current = val.trim().length > 0;
    const reqSeq = ++searchSequenceRef.current;

    if (!val.trim()) {
      setSearchResults([]);
      setIsSearchingText(false);
      return;
    }

    setIsSearchingText(true);
    const queryLower = val.trim().toLowerCase();
    const mappedAlias = COMPANY_ALIASES[queryLower] || val.trim();

    visitorApi
      .searchCompanies(mappedAlias, 6)
      .then((results) => {
        if (reqSeq !== searchSequenceRef.current) return; // Discard superseded query
        setSearchResults(results);
        setIsSearchingText(false);
      })
      .catch(() => {
        if (reqSeq === searchSequenceRef.current) {
          setIsSearchingText(false);
        }
      });
  };

  const handleKeyDownSearch = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchResults.length > 0) {
      e.preventDefault();
      selectCompany(
        { id: searchResults[0].id, name: searchResults[0].display_name },
        'text'
      );
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-4 sm:py-6 space-y-4">
      {/* Top Header Row with Switch Back & Status Badge */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-nebula-sage/15">
        <button
          onClick={() => {
            stopCamera();
            stopListening();
            voiceService.stop();
            onBackToSearch();
          }}
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors self-start cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Exit to Main Hub</span>
        </button>

        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-cyan-950/70 border border-cyan-500/30 text-cyan-300 text-xs font-mono uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5 text-cyan-400 animate-spin-slow" />
          <span>Unified Discovery · Camera / Voice / Live Search Active</span>
        </div>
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
                  className="absolute left-4 right-4 h-0.5 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_12px_#06b6d4]"
                  animate={{ y: [16, 210, 16] }}
                  transition={{ duration: 2.0, repeat: Infinity, ease: 'easeInOut' }}
                />

                {/* Targeting Reticle Frame */}
                <div className="absolute inset-6 border-2 border-dashed border-nebula-sage/30 rounded-xl pointer-events-none flex flex-col justify-between p-3">
                  <div className="flex justify-between">
                    <div className="w-5 h-5 border-t-2 border-l-2 border-cyan-400" />
                    <div className="w-5 h-5 border-t-2 border-r-2 border-cyan-400" />
                  </div>
                  <div className="text-center">
                    <span className="text-[11px] font-mono text-cyan-300 bg-black/75 px-3 py-1 rounded-full border border-cyan-500/30 backdrop-blur-sm inline-flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />
                      <span>Scanning Badge · Voice & Search Active</span>
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <div className="w-5 h-5 border-b-2 border-l-2 border-cyan-400" />
                    <div className="w-5 h-5 border-b-2 border-r-2 border-cyan-400" />
                  </div>
                </div>

                {/* Auto-confirmation banner */}
                {autoConfirmed && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="absolute inset-0 bg-emerald-950/85 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center z-30"
                  >
                    <CheckCircle className="w-14 h-14 text-emerald-400 mb-3 animate-bounce" />
                    <h3 className="text-xl font-bold text-white mb-1">
                      {autoConfirmed.display_name}
                    </h3>
                    <p className="text-xs text-emerald-300 font-mono">
                      Enterprise Confirmed · Launching Experience...
                    </p>
                  </motion.div>
                )}
              </>
            ) : (
              <div className="text-center p-6 space-y-3">
                <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
                <p className="text-xs text-slate-300 max-w-xs">{cameraError}</p>
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-nebula-teal text-white text-xs font-medium cursor-pointer hover:bg-nebula-teal-light transition-colors">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-nebula-surface-800 border border-nebula-sage/20 text-slate-200 text-xs hover:bg-nebula-surface-700 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Resume Live Feed</span>
                </button>
              ) : hasCamera ? (
                <button
                  onClick={manualCapture}
                  disabled={isCapturing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-900/60 transition-colors text-xs disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{isCapturing ? 'Analyzing...' : 'Freeze Frame'}</span>
                </button>
              ) : null}

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-nebula-surface-800 border border-nebula-sage/20 text-slate-300 text-xs cursor-pointer hover:bg-nebula-surface-700 transition-colors">
                <Upload className="w-3.5 h-3.5 text-slate-400" />
                <span>Upload Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Camera Live</span>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Concurrent Voice & Text Search HUD (5 Cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* 1. Unified Search Input Box (Concurrent with Camera) */}
          <div className="bg-nebula-surface-900 border border-nebula-sage/20 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-mono tracking-wider text-cyan-300 font-semibold flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-cyan-400" />
                <span>Instant Enterprise Search</span>
              </span>
              <span className="text-[10px] font-mono text-slate-400">384 Indexed</span>
            </div>

            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleTextSearchChange(e.target.value)}
                onKeyDown={handleKeyDownSearch}
                placeholder="Type company (e.g. LG, Aqua Group, TCS, CRI)..."
                className="w-full bg-[#070d14] border border-nebula-sage/20 focus:border-cyan-400 rounded-xl pl-9 pr-8 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none transition-all shadow-inner"
              />
              {searchQuery && (
                <button
                  onClick={() => handleTextSearchChange('')}
                  className="absolute right-2.5 p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Instant Search Results Dropdown List */}
            {searchResults.length > 0 && (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1 pt-1 border-t border-nebula-sage/10">
                <span className="text-[10px] font-mono uppercase text-slate-400 block px-1">
                  Matching Enterprises (Hit Enter or Click):
                </span>
                {searchResults.map((item) => (
                  <button
                    key={item.id}
                    onClick={() =>
                      selectCompany({ id: item.id, name: item.display_name }, 'text')
                    }
                    className="w-full p-2.5 rounded-xl bg-[#09121c] hover:bg-cyan-950/60 border border-cyan-900/30 hover:border-cyan-500/50 flex items-center justify-between text-xs text-slate-200 transition-all cursor-pointer group text-left"
                  >
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="font-semibold text-white group-hover:text-cyan-300">
                        {item.display_name}
                      </span>
                    </div>
                    <ArrowRight className="w-3 h-3 text-slate-500 group-hover:text-cyan-400 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2. Unified Voice Recognition HUD (Concurrent with Camera) */}
          <div className="bg-nebula-surface-900 border border-nebula-sage/20 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-mono tracking-wider text-rose-300 font-semibold flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-rose-400" />
                <span>Concurrent Voice Recognition</span>
              </span>
              <button
                onClick={isListening ? stopListening : startListening}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-all ${
                  isListening
                    ? 'bg-rose-950/70 border border-rose-500/40 text-rose-300 animate-pulse'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {isListening ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                <span>{isListening ? 'Listening' : 'Start Mic'}</span>
              </button>
            </div>

            {/* Visualizer & Transcription readout */}
            <div className="p-3 rounded-xl bg-[#070d14] border border-nebula-sage/15 flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-all ${
                  isListening
                    ? 'bg-gradient-to-tr from-rose-600 to-pink-400 shadow-lg shadow-rose-500/40 animate-pulse'
                    : 'bg-slate-800 border border-slate-700'
                }`}
              >
                <Mic className={`w-4 h-4 ${isListening ? 'text-white' : 'text-slate-500'}`} />
              </div>

              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {transcript ? `"${transcript}"` : 'Say company name...'}
                </div>
                <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                  {voiceStatus}
                </div>
              </div>
            </div>
          </div>

          {/* 3. Visual Detection Matches / Camera Candidates */}
          <div className="bg-nebula-surface-900 border border-nebula-sage/20 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-nebula-sage/10">
              <span className="text-xs uppercase font-mono tracking-wider text-slate-400 font-semibold flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-nebula-sage" />
                <span>Camera Visual Candidates</span>
              </span>
              {isCapturing && (
                <span className="text-[10px] font-mono text-cyan-300 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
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
                        'camera'
                      )
                    }
                    className="w-full text-left p-2.5 rounded-xl bg-[#09121c] border border-nebula-sage/20 hover:border-cyan-400 hover:bg-cyan-950/40 transition-all flex items-center justify-between group"
                  >
                    <div>
                      <div className="text-xs font-bold text-white group-hover:text-cyan-300 flex items-center gap-1.5">
                        <span>{cand.display_name}</span>
                        <ShieldCheck className="w-3 h-3 text-emerald-400" />
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {cand.website_domain || 'Verified Enterprise'}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-800/40">
                      {Math.round(cand.confidence * 100)}%
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-center py-4 text-slate-500 text-xs">
                {recognitionMessage || 'Hold badge in targeting frame to auto-detect'}
              </div>
            )}

            {/* Bottom Register Shortcut */}
            <div className="pt-2 border-t border-nebula-sage/10 text-center">
              <button
                onClick={onRegisterNew}
                className="text-[11px] text-nebula-sage hover:underline"
              >
                Not listed? Register your enterprise manually →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
