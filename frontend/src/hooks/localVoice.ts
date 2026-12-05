/**
 * Local voice input: the kiosk's own microphone, cut into utterances in the browser, transcribed on the NEBULA
 * backend by Whisper running on this machine (POST /visitor/voice/transcribe). No cloud speech service.
 *
 * One recorder runs while listening. A simple voice-activity detector (RMS against an adaptive noise floor) marks
 * the start of speech and its end (0.8 s of quiet); the recording is then sent and a new one starts. To answer
 * sooner, the utterance is already sent after 0.4 s of quiet; that early answer is used only if the quiet then lasts
 * to 0.8 s (same audio, so the same words), and dropped if the visitor speaks again. Nothing is sent
 * while the kiosk itself is speaking, and echo cancellation keeps the speakers out of the microphone.
 */
import { backendApiUrl, backendWsOrigin } from '../services/backendUrl';

const VOICE_BASE = import.meta.env.VITE_API_URL || backendApiUrl('/api/v1/visitor');
const VOICE_URL = `${VOICE_BASE}/voice/transcribe`;
const STATUS_URL = `${VOICE_BASE}/voice/status`;
/** online voice: the backend relays the microphone to Deepgram Nova-3 (the key stays on the server) */
const streamUrl = () => {
  const base = VOICE_BASE.startsWith('http') ? VOICE_BASE.replace(/^http/, 'ws') : `${backendWsOrigin()}${VOICE_BASE}`;
  return `${base}/voice/stream`;
};

export interface VoiceResult {
  text: string;
  intent: 'next' | 'back' | 'replay' | 'pause' | 'confirm' | 'reject' | 'home' | 'company' | 'unclear' | 'none';
  query: string;
  status: string;
  company: { id: string; display_name: string } | null;
  candidates: { id: string; display_name: string }[];
  ms?: number;
  /** 'deepgram-nova-3' when the online stream answered; absent for local Whisper */
  engine?: string;
}

export interface LocalVoiceEvents {
  onStart?: () => void;
  onLevel?: (level: number) => void;
  onSpeech?: (speaking: boolean) => void;
  onBusy?: (busy: boolean) => void;
  onResult: (r: VoiceResult) => void;
  /** words so far, while the visitor is still speaking (online stream only) */
  onPartial?: (text: string) => void;
  /** reason: 'denied' (the browser or the visitor refused the microphone), 'no-mic', or 'unavailable' (recognition) */
  onError: (message: string, fatal: boolean, reason?: 'denied' | 'no-mic' | 'unavailable') => void;
}

export const localVoiceSupported = () =>
  typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof (window as any).MediaRecorder !== 'undefined';

/** the kiosk is talking (narration or the assistant): do not listen to ourselves */
const kioskSpeaking = () => {
  try {
    const g = (window as any).__NEBULA_GLOBAL_AUDIO__;
    return !!g && typeof g.getState === 'function' && g.getState() === 'PLAYING';
  } catch {
    return false;
  }
};

export class LocalVoice {
  private ev: LocalVoiceEvents;
  private stream: MediaStream | null = null;
  private ac: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private timer = 0;
  private floor = 0.01;
  private speaking = false;
  private speechAt = 0;
  private quietAt = 0;
  private segAt = 0;
  private running = false;
  private failures = 0;
  /** the utterance so far, already sent after a short quiet: used if the quiet lasts, dropped if speech resumes */
  private early: Promise<VoiceResult | Error> | null = null;
  // online stream (Deepgram via the backend); null when the local Whisper path is in use
  private ws: WebSocket | null = null;
  private streamRec: MediaRecorder | null = null;
  private streaming = false;
  private streamFails = 0;
  private kioskQuietAt = 0;
  private wasKiosk = false;
  private gen = 0; // each start() and stop() moves it on

  constructor(ev: LocalVoiceEvents) {
    this.ev = ev;
  }

  async start() {
    if (this.running) return;
    this.running = true;
    const gen = ++this.gen;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      // stopped (or started again) while the microphone was opening: release this one, never keep it live
      if (!this.running || gen !== this.gen) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
    } catch (e: any) {
      if (gen !== this.gen) return;
      this.running = false;
      const denied = e?.name === 'NotAllowedError' || e?.name === 'SecurityError';
      this.ev.onError(denied ? 'Microphone access was denied. You can hold a badge or type your company name.' : 'No microphone detected. Camera badge scanning and search remain active.', true, denied ? 'denied' : 'no-mic');
      return;
    }
    this.ac = new AudioContext();
    const src = this.ac.createMediaStreamSource(this.stream);
    this.analyser = this.ac.createAnalyser();
    this.analyser.fftSize = 1024;
    src.connect(this.analyser);
    // online voice when the backend has it (streaming, interim words, short endpointing); otherwise local Whisper
    let online = false;
    try {
      const st = await (await fetch(STATUS_URL)).json();
      online = !!st?.stream;
    } catch {
      online = false;
    }
    if (online) this.openStream();
    else this.newSegment();
    this.ev.onStart?.();
    const buf = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
    this.timer = window.setInterval(() => this.tick(buf), 50);
  }

  stop() {
    this.running = false;
    this.gen++; // a start still waiting for the microphone gives it back when it arrives
    window.clearInterval(this.timer);
    this.stopStream(true);
    try {
      if (this.rec && this.rec.state !== 'inactive') {
        this.rec.onstop = null;
        this.rec.stop();
      }
    } catch {
      /* already stopped */
    }
    this.rec = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.ac?.close().catch(() => {});
    this.ac = null;
    this.speaking = false;
    this.ev.onSpeech?.(false);
  }

  // ------------------------------------------------------------------ online stream

  private openStream() {
    if (!this.stream || !this.running) return;
    let opened = false;
    const ws = new WebSocket(streamUrl());
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws || !this.stream) return;
      opened = true;
      this.streaming = true;
      const type = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
      const rec = type ? new MediaRecorder(this.stream, { mimeType: type }) : new MediaRecorder(this.stream);
      rec.ondataavailable = (e) => {
        if (e.data.size && ws.readyState === WebSocket.OPEN) ws.send(e.data);
      };
      rec.start(100); // 100 ms chunks: the recogniser hears the visitor almost as they speak
      this.streamRec = rec;
    };
    ws.onmessage = (e) => {
      let m: any;
      try {
        m = JSON.parse(String(e.data));
      } catch {
        return;
      }
      // our own voice (prompts, narration) is not the visitor
      const ours = kioskSpeaking() || performance.now() - this.kioskQuietAt < 200; // echo of our own voice
      if (m.type === 'partial') {
        if (!ours && m.text) this.ev.onPartial?.(m.text);
      } else if (m.type === 'final') {
        if (ours) return;
        this.failures = 0;
        this.streamFails = 0;
        if (m.text) this.ev.onResult(m as VoiceResult);
      } else if (m.type === 'error') {
        this.fallbackToLocal();
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws || !this.running) return;
      this.stopStream(false);
      // a dropped connection is tried again once; then the local recogniser takes over
      if (opened && this.streamFails < 1) {
        this.streamFails += 1;
        window.setTimeout(() => this.running && !this.ws && this.openStream(), 400);
      } else this.fallbackToLocal();
    };
    window.setTimeout(() => {
      if (!opened && this.ws === ws) this.fallbackToLocal(); // not reachable quickly: do not keep the visitor waiting
    }, 2500);
  }

  private stopStream(sendClose: boolean) {
    const ws = this.ws;
    this.ws = null;
    this.streaming = false;
    try {
      if (this.streamRec && this.streamRec.state !== 'inactive') this.streamRec.stop();
    } catch {
      /* already stopped */
    }
    this.streamRec = null;
    if (ws) {
      try {
        if (sendClose && ws.readyState === WebSocket.OPEN) ws.send('close');
        ws.close();
      } catch {
        /* closed */
      }
    }
  }

  private fallbackToLocal() {
    this.stopStream(false);
    if (this.running && !this.rec) this.newSegment();
  }

  private newSegment() {
    if (!this.stream || !this.running) return;
    const type = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
    const rec = type ? new MediaRecorder(this.stream, { mimeType: type }) : new MediaRecorder(this.stream);
    this.chunks = [];
    rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    rec.start(250);
    this.rec = rec;
    this.segAt = performance.now();
  }

  /** end the current recording; send it when it held speech */
  private cut(send: boolean) {
    const rec = this.rec;
    if (!rec || rec.state === 'inactive') return this.newSegment();
    rec.onstop = () => {
      const blob = new Blob(this.chunks, { type: rec.mimeType || 'audio/webm' });
      if (send && blob.size > 1500) void this.send(blob);
      this.newSegment();
    };
    rec.stop();
  }

  private tick(buf: Float32Array<ArrayBuffer>) {
    if (!this.analyser || !this.running) return;
    this.analyser.getFloatTimeDomainData(buf);
    let s = 0;
    for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    const rms = Math.sqrt(s / buf.length);
    const now = performance.now();
    if (!this.speaking) this.floor = this.floor * 0.97 + Math.min(rms, 0.05) * 0.03;
    const thr = Math.max(0.012, this.floor * 2.8);
    this.ev.onLevel?.(Math.min(1, rms / 0.12));
    const kiosk = kioskSpeaking();
    if (this.wasKiosk && !kiosk) this.kioskQuietAt = now;
    this.wasKiosk = kiosk;
    if (this.streaming) {
      // the online recogniser finds the end of speech itself; here only the "hearing you" state is kept for the UI
      const sp = !kiosk && rms > thr;
      if (sp !== this.speaking) {
        this.speaking = sp;
        this.ev.onSpeech?.(sp);
      }
      return;
    }
    if (kiosk) {
      // our own voice is playing: drop whatever was being recorded
      this.early = null;
      if (this.speaking) {
        this.speaking = false;
        this.ev.onSpeech?.(false);
      }
      if (now - this.segAt > 1500) this.cut(false);
      return;
    }
    if (rms > thr) {
      if (this.quietAt) this.early = null; // the visitor went on speaking: the early answer is incomplete
      this.quietAt = 0;
      if (!this.speaking) {
        this.speaking = true;
        this.speechAt = now;
        this.ev.onSpeech?.(true);
      }
      if (now - this.speechAt > 9000) this.endUtterance(); // long speech: send what we have
    } else if (this.speaking) {
      if (!this.quietAt) this.quietAt = now;
      if (!this.early && now - this.quietAt > 400 && now - this.speechAt > 650) this.sendEarly();
      if (now - this.quietAt > 800) this.endUtterance();
    } else if (now - this.segAt > 12000) {
      this.cut(false); // keep idle recordings short
    }
  }

  private endUtterance() {
    const long = performance.now() - this.speechAt;
    this.speaking = false;
    this.quietAt = 0;
    this.ev.onSpeech?.(false);
    const early = this.early;
    this.early = null;
    if (early && long > 250) {
      // the quiet held: the answer to this utterance is already on its way
      this.cut(false);
      void this.deliver(early);
    } else this.cut(long > 250);
  }

  /** after 0.4 s of quiet: send the utterance recorded so far (the recorder hands over audio every 250 ms, so the
   *  speech itself is complete in it) */
  private sendEarly() {
    const blob = new Blob(this.chunks, { type: this.rec?.mimeType || 'audio/webm' });
    if (blob.size > 1500) this.early = this.post(blob);
  }

  /** post one utterance; never rejects (an error comes back as an Error value) */
  private post(blob: Blob): Promise<VoiceResult | Error> {
    return fetch(VOICE_URL, { method: 'POST', body: blob, headers: { 'Content-Type': blob.type || 'audio/webm' } })
      .then((res) => {
        if (!res.ok) throw new Error(`voice ${res.status}`);
        return res.json() as Promise<VoiceResult>;
      })
      .catch((e) => (e instanceof Error ? e : new Error(String(e))));
  }

  private async deliver(p: Promise<VoiceResult | Error>) {
    this.ev.onBusy?.(true);
    try {
      const r = await p;
      if (r instanceof Error) throw r;
      this.failures = 0;
      if (r.text) this.ev.onResult(r);
    } catch {
      this.failures += 1;
      this.ev.onError('Voice recognition is not available right now. Please type your company name.', this.failures >= 2, 'unavailable');
    } finally {
      this.ev.onBusy?.(false);
    }
  }

  private send(blob: Blob) {
    return this.deliver(this.post(blob));
  }
}
