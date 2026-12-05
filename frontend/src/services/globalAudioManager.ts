/**
 * Global Audio Manager & Authoritative Lifecycle Orchestrator.
 * 
 * Centralizes ALL exhibition audio:
 * - Welcome narration
 * - Camera scanning voice feedback
 * - Company identification voice feedback
 * - Company introduction narration
 * - Domain narration
 * - Cinematic 14-scene showreel narration
 * - Sound effects & transition cues
 * - Engagement & Q&A speech
 * 
 * Features:
 * 1. Explicit 8-state machine: IDLE, PREPARING, READY, PLAYING, PAUSED, STOPPING, FAILED, COMPLETED
 * 2. Generation token & request ID validation on every async boundary (zero stale playback)
 * 3. Instant navigation invalidation & cleanup (stops audio immediately upon screen change or scene skip)
 * 4. Single authoritative HTMLAudioElement (no dual-engine or overlapping playback)
 * 5. In-Memory Blob URL Architecture (range-safe, no ERR_CACHE_OPERATION_NOT_SUPPORTED)
 * 6. Native WebSpeech fallback if Kokoro backend is unavailable or rate-limited
 * 7. Background preloading of upcoming audio assets
 */

import { backendApiUrl } from './backendUrl';

export type GlobalAudioState =
  | 'IDLE'
  | 'PREPARING'
  | 'READY'
  | 'PLAYING'
  | 'PAUSED'
  | 'STOPPING'
  | 'FAILED'
  | 'COMPLETED';

export type AudioCategory =
  | 'welcome'
  | 'camera_feedback'
  | 'company_intro'
  | 'domain'
  | 'cinematic'
  | 'qa'
  | 'engagement'
  | 'sfx';

export interface AudioRequestMetadata {
  requestId: string;
  category: AudioCategory;
  screenId?: string;
  companyId?: string;
  sceneId?: string;
  generation: number;
}

export interface GlobalAudioObserver {
  onStateChange?: (state: GlobalAudioState, meta?: AudioRequestMetadata | null) => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onDuration?: (duration: number) => void;
  onEnded?: () => void;
  onError?: (error: string) => void;
  onSentenceStart?: (sentence: string, index: number, total: number) => void;
}

export interface SpeakOptions {
  onSentenceStart?: (sentence: string, index: number, total: number) => void;
  onComplete?: () => void;
  onError?: (err: any) => void;
  voice?: string;
  speed?: number;
  screenId?: string;
  companyId?: string;
  category?: AudioCategory;
}

/** A narration file that is downloaded and measured: playing it starts immediately. */
export interface PreparedNarration {
  url: string;
  src: string; // blob url
  duration: number; // seconds, read from the decoded file itself
}

export interface NarrationHandlers {
  /** the first sample is actually playing (the element's own `playing` event) */
  onPlaying?: () => void;
  onEnded?: () => void;
  onError?: (error: string) => void;
  /** the browser refused autoplay: a tap is needed */
  onBlocked?: () => void;
  /** something else in the app took the audio (never called for the film's own stop/pause) */
  onInterrupted?: (at: number, reason: string) => void;
}

export interface CinematicPlayOptions {
  onDuration?: (duration: number) => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onEnded?: () => void;
  onError?: (error: string) => void;
}

/** Exact length of a WAV file from its own header and data size. */
function wavSeconds(buf: ArrayBuffer): number {
  const v = new DataView(buf);
  const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (buf.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('narration file is not a WAV');
  let o = 12;
  let byteRate = 0;
  while (o + 8 <= buf.byteLength) {
    const size = v.getUint32(o + 4, true);
    if (tag(o) === 'fmt ') byteRate = v.getUint32(o + 16, true);
    if (tag(o) === 'data' && byteRate) return Math.min(size, buf.byteLength - o - 8) / byteRate;
    o += 8 + size + (size % 2);
  }
  throw new Error('narration file has no audio data');
}

class GlobalAudioManager {
  private state: GlobalAudioState = 'IDLE';
  private audioElement: HTMLAudioElement | null = null;
  private activeBlobUrl: string | null = null;
  private activeAbortController: AbortController | null = null;

  private activeGeneration: number = 0;
  private requestCounter: number = 0;
  private activeMetadata: AudioRequestMetadata | null = null;

  private currentScreenId: string = 'WELCOME';
  private currentCompanyId: string | null = null;
  private isMuted: boolean = false;
  private autoplayBlocked: boolean = false;

  private observers: Set<GlobalAudioObserver> = new Set();
  private preloadedBlobs: Map<string, string> = new Map(); // url -> blobUrl
  private preparedNarrations: Map<string, Promise<PreparedNarration>> = new Map();
  private narration: NarrationHandlers | null = null;
  private narrationSrc: string | null = null;
  private speechHeld: boolean = false; // film paused while fallback speech is between sentences
  private releaseSpeech: (() => void) | null = null;

  // Kokoro synthesis availability cache
  private kokoroAvailable: boolean | null = null;
  private lastKokoroCheck: number = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlockAudio = () => {
        if (this.audioElement && this.state === 'READY') {
          this.audioElement.play().catch(() => {});
        }
      };
      window.addEventListener('click', unlockAudio, { passive: true, once: false });
      window.addEventListener('touchstart', unlockAudio, { passive: true, once: false });
      window.addEventListener('keydown', unlockAudio, { passive: true, once: false });
    }
  }

  public subscribe(observer: GlobalAudioObserver): () => void {
    this.observers.add(observer);
    observer.onStateChange?.(this.state, this.activeMetadata);
    return () => {
      this.observers.delete(observer);
    };
  }

  private setState(newState: GlobalAudioState) {
    if (this.state === newState) return;
    this.state = newState;
    this.observers.forEach((obs) => obs.onStateChange?.(newState, this.activeMetadata));
  }

  public getState(): GlobalAudioState {
    return this.state;
  }

  /** Read-only access to the element currently playing (used by the mascot's lip sync; never routed or modified). */
  public getActiveAudioElement(): HTMLAudioElement | null {
    return this.audioElement;
  }

  public getActiveMetadata(): AudioRequestMetadata | null {
    return this.activeMetadata;
  }

  public isAutoplayBlocked(): boolean {
    return this.autoplayBlocked;
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.audioElement) {
      this.audioElement.muted = muted;
    }
    // Film narration keeps running silently, so picture, captions and speech stay on one clock and unmuting
    // joins in at the right word. Other speech is paused as before.
    if (muted && this.state === 'PLAYING' && this.activeMetadata?.category !== 'cinematic') {
      this.pause();
    }
  }

  public isMuteActive(): boolean {
    return this.isMuted;
  }

  /**
   * Authoritative Screen / Company Navigation Handler.
   * Cancels ALL active playback, invalidates pending queues, and increments generation.
   */
  public handleNavigation(newScreenId: string, companyId?: string): void {
    const isCompanyChange = companyId && this.currentCompanyId && companyId !== this.currentCompanyId;
    this.currentScreenId = newScreenId;
    if (companyId) this.currentCompanyId = companyId;

    console.log(
      `[GlobalAudioManager] Navigation -> Screen: ${newScreenId}, Company: ${companyId || 'none'} (Gen: ${this.activeGeneration + 1})`
    );

    // Increment generation token to immediately invalidate all in-flight requests & callbacks
    this.activeGeneration++;
    this.cancel(isCompanyChange ? 'company_changed' : 'screen_navigation');
  }

  /**
   * Immediate, zero-delay audio cancellation.
   * Stops audio element, aborts HTTP requests, cancels WebSpeech, and cleans up memory.
   */
  public cancel(reason?: string): void {
    if (import.meta.env.DEV) console.debug(`[GlobalAudioManager] cancel: ${reason || 'unspecified'}`, new Error().stack?.split('\n')[2]?.trim());
    this.activeGeneration++;
    const interrupted = this.narration;
    const interruptedAt = this.audioElement?.currentTime || 0;
    this.narration = null;
    this.narrationSrc = null;
    this.setState('STOPPING');

    // 1. Abort in-flight network requests
    if (this.activeAbortController) {
      try {
        this.activeAbortController.abort();
      } catch (_) {}
      this.activeAbortController = null;
    }

    // 2. Stop and clear HTML Audio element
    if (this.audioElement) {
      try {
        this.audioElement.pause();
        this.audioElement.removeAttribute('src');
        this.audioElement.load();
      } catch (_) {}
      this.audioElement = null;
    }

    // 3. Revoke ephemeral Blob URL if active
    if (this.activeBlobUrl) {
      try {
        URL.revokeObjectURL(this.activeBlobUrl);
      } catch (_) {}
      this.activeBlobUrl = null;
    }

    // 4. Cancel native browser WebSpeech synthesis
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }

    this.speechHeld = false;
    this.releaseSpeech?.();
    this.releaseSpeech = null;
    this.activeMetadata = null;
    this.autoplayBlocked = false;
    this.setState('IDLE');
    if (interrupted && reason !== 'narration_stop') interrupted.onInterrupted?.(interruptedAt, reason || 'unspecified');
  }

  // ---------------------------------------------------------------- film narration

  /**
   * Download a narration file and read its real duration. Nothing plays. The film prepares a scene's narration
   * before it shows the scene, so a scene never waits for the network and its length is known from the start.
   */
  public prepareNarration(url: string): Promise<PreparedNarration> {
    const known = this.preparedNarrations.get(url);
    if (known) return known;
    const job = (async () => {
      const res = await fetch(backendApiUrl(url), { headers: { Accept: 'audio/wav,audio/*;q=0.9' } });
      if (!res.ok) throw new Error(`narration HTTP ${res.status}`);
      const blob = await res.blob();
      if (blob.size < 500) throw new Error('narration file is empty');
      const duration = wavSeconds(await blob.arrayBuffer());
      return { url, src: URL.createObjectURL(blob), duration };
    })();
    this.preparedNarrations.set(url, job);
    job.catch(() => this.preparedNarrations.delete(url)); // a failed download may be tried again
    if (this.preparedNarrations.size > 40) {
      const oldest = this.preparedNarrations.keys().next().value as string;
      const old = this.preparedNarrations.get(oldest);
      this.preparedNarrations.delete(oldest);
      old?.then((o) => o.src !== this.narrationSrc && URL.revokeObjectURL(o.src)).catch(() => {});
    }
    return job;
  }

  /** Play a prepared narration. The audio element itself is the film's clock: see getNarrationTime(). */
  public playNarration(sceneId: string, prepared: PreparedNarration, handlers: NarrationHandlers, startAt = 0): void {
    this.cancel('play_narration');
    const generation = this.activeGeneration;
    const audio = new Audio();
    this.audioElement = audio;
    this.narration = handlers;
    this.narrationSrc = prepared.src;
    this.activeMetadata = {
      requestId: `req-narr-${++this.requestCounter}`,
      category: 'cinematic',
      screenId: 'PRESENTATION',
      sceneId,
      companyId: this.currentCompanyId || undefined,
      generation,
    };
    this.setState('PREPARING');
    const mine = () => generation === this.activeGeneration;
    audio.muted = this.isMuted;
    audio.preload = 'auto';
    audio.onplaying = () => {
      if (!mine()) return;
      this.autoplayBlocked = false;
      this.setState('PLAYING');
      handlers.onPlaying?.();
    };
    audio.onended = () => {
      if (!mine()) return;
      this.narration = null;
      this.setState('COMPLETED');
      handlers.onEnded?.();
    };
    audio.onerror = () => {
      if (!mine()) return;
      this.narration = null;
      this.setState('FAILED');
      handlers.onError?.('Audio source error');
    };
    audio.src = prepared.src;
    if (startAt > 0) audio.currentTime = startAt;
    this.startNarrationElement(audio, generation, handlers);
  }

  private startNarrationElement(audio: HTMLAudioElement, generation: number, handlers: NarrationHandlers): void {
    audio.play().catch((err: any) => {
      if (generation !== this.activeGeneration || err?.name === 'AbortError') return; // paused before it started
      if (err?.name === 'NotAllowedError') {
        this.autoplayBlocked = true;
        this.setState('READY');
        handlers.onBlocked?.();
      } else {
        this.narration = null;
        this.setState('FAILED');
        handlers.onError?.(String(err?.message || err));
      }
    });
  }

  public pauseNarration(): void {
    if (this.narration && this.audioElement) {
      this.audioElement.pause();
      this.setState('PAUSED');
      return;
    }
    if (this.activeMetadata?.category === 'cinematic') {
      this.speechHeld = true;
      this.pause();
    }
  }

  public resumeNarration(): void {
    if (this.narration && this.audioElement) {
      this.startNarrationElement(this.audioElement, this.activeGeneration, this.narration);
      return;
    }
    this.speechHeld = false;
    this.releaseSpeech?.();
    this.releaseSpeech = null;
    this.resume();
  }

  public stopNarration(): void {
    this.cancel('narration_stop');
  }

  /** Seconds of the current narration that have actually been played, or null when no narration file is playing. */
  public getNarrationTime(): number | null {
    return this.narrationSrc && this.audioElement ? this.audioElement.currentTime : null;
  }

  public pause(): void {
    if (this.audioElement && !this.audioElement.paused) {
      try {
        this.audioElement.pause();
        this.setState('PAUSED');
      } catch (_) {}
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
      try {
        window.speechSynthesis.pause();
        this.setState('PAUSED');
      } catch (_) {}
    }
  }

  public resume(): void {
    if (this.state !== 'PAUSED') return;

    if (this.audioElement && this.audioElement.paused) {
      this.audioElement.play().then(() => {
        this.setState('PLAYING');
      }).catch(() => {});
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      this.setState('PLAYING');
    }
  }

  /**
   * Preload an audio URL as an in-memory Blob.
   */
  public async preload(audioUrl: string): Promise<string | null> {
    if (!audioUrl) return null;
    if (this.preloadedBlobs.has(audioUrl)) {
      return this.preloadedBlobs.get(audioUrl)!;
    }

    try {
      const res = await fetch(backendApiUrl(audioUrl), {
        method: 'GET',
        headers: { Accept: 'audio/wav,audio/*;q=0.9' },
      });
      if (!res.ok) return null;

      const blob = await res.blob();
      if (blob.size < 44) return null;

      const blobUrl = URL.createObjectURL(blob);
      this.preloadedBlobs.set(audioUrl, blobUrl);

      // Keep cache bounded to 6 blobs (never drop the one that is playing)
      if (this.preloadedBlobs.size > 6) {
        const playing = this.audioElement?.src;
        const oldestKey = [...this.preloadedBlobs.entries()].find(([, b]) => b !== playing)?.[0];
        if (oldestKey) {
          const oldUrl = this.preloadedBlobs.get(oldestKey);
          if (oldUrl) URL.revokeObjectURL(oldUrl);
          this.preloadedBlobs.delete(oldestKey);
        }
      }
      return blobUrl;
    } catch (_) {
      return null;
    }
  }

  /**
   * Play Cinematic 14-Scene Showreel WAV Audio with high-precision time & duration tracking.
   */
  public async playCinematicWav(
    sceneId: string,
    audioUrl?: string,
    fallbackText?: string,
    options?: CinematicPlayOptions
  ): Promise<void> {
    // 1. Advance generation & terminate existing audio
    this.cancel('play_cinematic_wav');
    const generation = this.activeGeneration;

    if (this.isMuted) {
      options?.onEnded?.();
      return;
    }

    const requestId = `req-cine-${++this.requestCounter}`;
    this.activeMetadata = {
      requestId,
      category: 'cinematic',
      screenId: 'PRESENTATION',
      sceneId,
      companyId: this.currentCompanyId || undefined,
      generation,
    };

    this.setState('PREPARING');
    this.activeAbortController = new AbortController();
    const signal = this.activeAbortController.signal;

    let playableSrc: string | null = null;

    // 2. Fetch or retrieve from preload cache
    if (audioUrl) {
      if (this.preloadedBlobs.has(audioUrl)) {
        playableSrc = this.preloadedBlobs.get(audioUrl)!;
      } else {
        try {
          const res = await fetch(backendApiUrl(audioUrl), {
            method: 'GET',
            headers: { Accept: 'audio/wav,audio/*;q=0.9' },
            signal,
          });
          if (res.ok) {
            const blob = await res.blob();
            if (blob.size >= 44 && generation === this.activeGeneration) {
              playableSrc = URL.createObjectURL(blob);
              this.activeBlobUrl = playableSrc;
            }
          }
        } catch (err: any) {
          if (err.name === 'AbortError') return;
        }
      }
    }

    if (generation !== this.activeGeneration || signal.aborted) {
      if (playableSrc && playableSrc === this.activeBlobUrl) {
        URL.revokeObjectURL(playableSrc);
        this.activeBlobUrl = null;
      }
      return;
    }

    // 3. Fallback to Kokoro / Speech synthesis if no audio file was generated
    if (!playableSrc) {
      if (fallbackText) {
        await this.speak(fallbackText, {
          category: 'cinematic',
          screenId: 'PRESENTATION',
          onComplete: () => {
            if (generation === this.activeGeneration) {
              options?.onEnded?.();
            }
          },
        });
      } else {
        options?.onEnded?.();
      }
      return;
    }

    // 4. Attach to authoritative audio element
    const audio = new Audio();
    this.audioElement = audio;
    audio.muted = this.isMuted;
    audio.preload = 'auto';

    audio.onloadedmetadata = () => {
      if (generation !== this.activeGeneration) return;
      const dur = audio.duration;
      if (dur && !isNaN(dur) && isFinite(dur)) {
        options?.onDuration?.(dur);
        this.observers.forEach((obs) => obs.onDuration?.(dur));
      }
      this.setState('READY');
    };

    audio.ontimeupdate = () => {
      if (generation !== this.activeGeneration || !audio) return;
      const cur = audio.currentTime;
      const dur = audio.duration || 0;
      options?.onTimeUpdate?.(cur, dur);
      this.observers.forEach((obs) => obs.onTimeUpdate?.(cur, dur));
    };

    audio.onended = () => {
      if (generation !== this.activeGeneration) return;
      this.setState('COMPLETED');
      options?.onEnded?.();
      this.observers.forEach((obs) => obs.onEnded?.());
    };

    audio.onerror = (e) => {
      if (generation !== this.activeGeneration) return;
      console.warn('[GlobalAudioManager] Audio playback error event:', e);
      this.setState('FAILED');
      options?.onError?.('Audio source error');
      this.observers.forEach((obs) => obs.onError?.('Audio source error'));
    };

    audio.src = playableSrc;

    try {
      await audio.play();
      if (generation === this.activeGeneration) {
        this.setState('PLAYING');
      }
    } catch (playErr: any) {
      if (generation !== this.activeGeneration) return;
      if (playErr.name === 'NotAllowedError') {
        this.autoplayBlocked = true;
        this.setState('FAILED');
      } else {
        this.setState('FAILED');
      }
    }
  }

  /**
   * Speak Conversational Narration (Kokoro TTS Primary with WebSpeech Fallback).
   * Strictly synchronized and protected against stale navigation.
   */
  public async speak(text: string, options?: SpeakOptions): Promise<void> {
    const clean = this.cleanText(text);
    if (!clean) {
      options?.onComplete?.();
      return;
    }

    // Advance generation & cancel existing audio
    this.cancel('speak_requested');
    const generation = this.activeGeneration;

    if (this.isMuted) {
      options?.onComplete?.();
      return;
    }

    const requestId = `req-speak-${++this.requestCounter}`;
    this.activeMetadata = {
      requestId,
      category: options?.category || 'camera_feedback',
      screenId: options?.screenId || this.currentScreenId,
      companyId: options?.companyId || this.currentCompanyId || undefined,
      generation,
    };

    this.setState('PREPARING');
    this.activeAbortController = new AbortController();
    const signal = this.activeAbortController.signal;

    // Split into sentences for natural rhythm and responsive subtitle synchronization
    const sentences = this.splitIntoSentences(clean);
    if (sentences.length === 0) {
      options?.onComplete?.();
      return;
    }

    // Try Kokoro first if backend available
    const isKokoroOk = await this.checkKokoroAvailable();
    if (generation !== this.activeGeneration || signal.aborted) return;

    if (isKokoroOk) {
      try {
        await this.playKokoroSentences(sentences, generation, signal, options);
        return;
      } catch (kokoroErr: any) {
        if (
          generation !== this.activeGeneration ||
          signal.aborted ||
          kokoroErr?.name === 'AbortError' ||
          String(kokoroErr?.message || kokoroErr).toLowerCase().includes('abort')
        ) {
          return;
        }
        console.warn('[GlobalAudioManager] Kokoro playback fallback to WebSpeech:', kokoroErr);
      }
    }

    if (generation !== this.activeGeneration || signal.aborted) return;

    // Fallback: Web Speech API
    this.playWebSpeech(clean, generation, options);
  }

  private async playKokoroSentences(
    sentences: string[],
    generation: number,
    signal: AbortSignal,
    options?: SpeakOptions
  ): Promise<void> {
    for (let i = 0; i < sentences.length; i++) {
      if (generation !== this.activeGeneration || signal.aborted) return;

      const sentence = sentences[i];

      // Synthesize sentence audio
      const res = await fetch(backendApiUrl('/api/v1/tts/synthesize'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: sentence,
          voice: options?.voice || 'af_sarah',
          speed: options?.speed, // default: the exhibition narration pace (backend kokoro_tts_service.DEFAULT_SPEED)
          session_id: this.currentCompanyId,
        }),
        signal,
      });

      if (!res.ok) {
        throw new Error(`TTS synthesis HTTP ${res.status}`);
      }

      const data = await res.json();
      if (this.speechHeld) await new Promise<void>((r) => (this.releaseSpeech = r)); // paused while synthesising
      if (generation !== this.activeGeneration || signal.aborted) return;

      // Play the sentence WAV audio
      await new Promise<void>((resolve, reject) => {
        if (generation !== this.activeGeneration) {
          resolve();
          return;
        }

        const audio = new Audio();
        this.audioElement = audio;
        audio.preload = 'auto';
        audio.muted = this.isMuted;

        audio.onplay = () => {
          if (generation === this.activeGeneration) {
            this.setState('PLAYING');
            options?.onSentenceStart?.(sentence, i, sentences.length);
            this.observers.forEach((obs) => obs.onSentenceStart?.(sentence, i, sentences.length));
          }
        };

        audio.onended = () => {
          if (generation === this.activeGeneration) {
            setTimeout(resolve, 90); // Subtle 90ms inter-sentence breathing pause
          } else {
            resolve();
          }
        };

        audio.onerror = (e) => {
          reject(e);
        };

        audio.src = backendApiUrl(data.audio_url);
        audio.play().catch(reject);
      });
    }

    if (generation === this.activeGeneration) {
      this.setState('COMPLETED');
      options?.onComplete?.();
      this.observers.forEach((obs) => obs.onEnded?.());
      this.setState('IDLE');
    }
  }

  private playWebSpeech(text: string, generation: number, options?: SpeakOptions): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      options?.onComplete?.();
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = options?.speed || 1.08;
      utterance.pitch = 1.0;

      // Prefer high-quality English voice
      const voices = window.speechSynthesis.getVoices();
      const preferred = voices.find(
        (v) =>
          v.lang.startsWith('en') &&
          (v.name.includes('Google') || v.name.includes('Natural') || v.name.includes('Samantha') || v.name.includes('Sarah'))
      ) || voices.find((v) => v.lang.startsWith('en'));

      if (preferred) utterance.voice = preferred;

      utterance.onstart = () => {
        if (generation === this.activeGeneration) {
          this.setState('PLAYING');
          options?.onSentenceStart?.(text, 0, 1);
        }
      };

      utterance.onend = () => {
        if (generation === this.activeGeneration) {
          this.setState('COMPLETED');
          options?.onComplete?.();
          this.observers.forEach((obs) => obs.onEnded?.());
          this.setState('IDLE');
        }
      };

      utterance.onerror = (e) => {
        if (generation === this.activeGeneration) {
          this.setState('FAILED');
          options?.onError?.(e);
        }
      };

      window.speechSynthesis.speak(utterance);
    } catch (_) {
      options?.onComplete?.();
    }
  }

  private async checkKokoroAvailable(): Promise<boolean> {
    const now = Date.now();
    if (this.kokoroAvailable !== null && now - this.lastKokoroCheck < 25000) {
      return this.kokoroAvailable;
    }

    try {
      const res = await fetch(backendApiUrl('/api/v1/tts/status'), {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const d = await res.json();
        this.kokoroAvailable = d.available === true;
      } else {
        this.kokoroAvailable = false;
      }
    } catch (_) {
      this.kokoroAvailable = false;
    }
    this.lastKokoroCheck = now;
    return this.kokoroAvailable;
  }

  private cleanText(text: string): string {
    return text
      .replace(/\[\^.*?\]/g, '')
      .replace(/\[(.*?)\]\(.*?\)/g, '$1')
      .replace(/[*_#`~>]/g, '')
      .replace(/[•–—]/g, ' - ')
      .replace(/SEC-\d+-[A-Z-]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private splitIntoSentences(text: string): string[] {
    const rawMatches = text.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g);
    if (!rawMatches || rawMatches.length === 0) return [text];
    return rawMatches.map((s) => s.trim()).filter((s) => s.length > 0);
  }
}

export const globalAudioManager = new GlobalAudioManager();

if (typeof window !== 'undefined') {
  (window as any).__NEBULA_GLOBAL_AUDIO__ = globalAudioManager;
  (window as any).__NEBULA_AUDIO_ELEMENT__ = (globalAudioManager as any).audioElement;
}
