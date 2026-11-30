/**
 * Narration Controller for Nebula Intelligence Evolution.
 * Fully routed through the single authoritative GlobalAudioManager.
 * 
 * Guarantees:
 * - Single authoritative audio lifecycle across the entire exhibition.
 * - Zero audio overlap, zero delayed/stale playback after navigation or scene skip.
 * - Sentence-level subtitle synchronization.
 * - Natural, professional, conversational American female speech (Kokoro af_sarah).
 */

import { globalAudioManager, GlobalAudioState } from './globalAudioManager';

export type VoiceState =
  | 'idle'
  | 'preparing'
  | 'speaking'
  | 'paused'
  | 'blocked'
  | 'muted'
  | 'unsupported'
  | 'error';
export type TTSProviderType = 'kokoro' | 'browser' | 'none';

export type StatusListener = (
  state: VoiceState,
  message: string,
  provider: TTSProviderType
) => void;

export interface SpeakOptions {
  onEnd?: () => void;
  onComplete?: () => void;
  onError?: (err: any) => void;
  onSentenceStart?: (sentence: string, index: number, total?: number) => void;
  voice?: string;
  speed?: number;
  interrupt?: boolean;
  priority?: 'critical' | 'high' | 'normal' | 'low';
  cacheKey?: string;
}

export interface ITTSProvider {
  isAvailable(): Promise<boolean>;
  speak(text: string, options?: SpeakOptions): Promise<void>;
  stop(): void;
  pause(): void;
  resume(): void;
}

export const DEFAULT_KOKORO_CONFIG = {
  voice: 'af_sarah',
  speed: 1.0,
  lang: 'en-us',
};

class NarrationController {
  private currentSessionId: string | null = null;
  private listeners: Set<StatusListener> = new Set();
  private currentState: VoiceState = 'idle';

  constructor() {
    globalAudioManager.subscribe({
      onStateChange: (state: GlobalAudioState) => {
        const mapped = this.mapState(state);
        this.currentState = mapped;
        this.notify(mapped);
      },
    });
  }

  private mapState(st: GlobalAudioState): VoiceState {
    switch (st) {
      case 'PLAYING':
        return 'speaking';
      case 'PAUSED':
        return 'paused';
      case 'PREPARING':
      case 'READY':
        return 'speaking';
      case 'STOPPING':
      case 'IDLE':
      case 'COMPLETED':
        return 'idle';
      case 'FAILED':
        return globalAudioManager.isAutoplayBlocked() ? 'blocked' : 'idle';
      default:
        return 'idle';
    }
  }

  public setSessionId(sessionId: string | null): void {
    if (this.currentSessionId !== sessionId) {
      // Recording the session id never cuts audio: the session arrives a moment after load (twice under
      // React StrictMode) and stopping here silenced the welcome narration. A new visitor's restart already
      // stops audio explicitly (App.handleRestartSession), and screen changes cancel via handleNavigation.
      this.currentSessionId = sessionId;
      console.log(`[NarrationController] Session changed -> ${sessionId}`);
    }
  }

  public getSessionId(): string | null {
    return this.currentSessionId;
  }

  public onStatusChange(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.currentState, this.getStatusMessage(), 'kokoro');
    return () => this.listeners.delete(listener);
  }

  private notify(state: VoiceState, message?: string) {
    this.currentState = state;
    const msg = message || this.getStatusMessage();
    this.listeners.forEach((cb) => {
      try {
        cb(state, msg, 'kokoro');
      } catch (e) {
        console.warn('Voice status listener error:', e);
      }
    });
  }

  public getStatusMessage(): string {
    switch (this.currentState) {
      case 'speaking':
        return 'Voice Active · Narrating (Kokoro Sarah)';
      case 'paused':
        return 'Voice Paused';
      case 'blocked':
        return 'Audio Blocked · Click anywhere to enable';
      case 'muted':
        return 'Voice Muted';
      case 'unsupported':
        return 'Speech Synthesis Unavailable';
      case 'idle':
      default:
        return 'Voice Ready · Kokoro (Sarah)';
    }
  }

  public getCurrentState(): VoiceState {
    return this.currentState;
  }

  public getActiveProviderType(): TTSProviderType {
    return 'kokoro';
  }

  public getEngineInfo() {
    return {
      provider: 'kokoro' as const,
      model: 'kokoro',
      voice: DEFAULT_KOKORO_CONFIG.voice,
      speed: DEFAULT_KOKORO_CONFIG.speed,
      fallbackAvailable: true,
    };
  }

  public isSpeaking(): boolean {
    return globalAudioManager.getState() === 'PLAYING';
  }

  public isUnlocked(): boolean {
    return true;
  }

  public unlockAudio(): void {
    if (this.currentState === 'blocked') {
      this.notify('idle', 'Audio Unlocked');
    }
  }

  public splitIntoSentences(text: string): string[] {
    const rawMatches = text.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g);
    if (!rawMatches || rawMatches.length === 0) return [text];
    return rawMatches.map((s) => s.trim()).filter((s) => s.length > 0);
  }

  /**
   * Primary speech dispatch. Routed through GlobalAudioManager with generation token protection.
   */
  public async speak(
    text: string,
    onEndOrOptions?: (() => void) | SpeakOptions,
    onErrorFallback?: (err: any) => void
  ): Promise<void> {
    const rawOptions: SpeakOptions =
      typeof onEndOrOptions === 'function'
        ? { onComplete: onEndOrOptions, onError: onErrorFallback }
        : onEndOrOptions || {};

    return globalAudioManager.speak(text, {
      ...rawOptions,
      companyId: this.currentSessionId || undefined,
      onSentenceStart: (sentence, idx, total) => {
        this.notify('speaking');
        rawOptions.onSentenceStart?.(sentence, idx, total);
      },
      onComplete: () => {
        this.notify('idle');
        rawOptions.onComplete?.();
      },
      onError: (err) => {
        this.notify('idle');
        rawOptions.onError?.(err);
      },
    });
  }

  public pause(): void {
    globalAudioManager.pause();
    this.notify('paused');
  }

  public resume(): void {
    globalAudioManager.resume();
    this.notify('speaking');
  }

  public stop(): void {
    globalAudioManager.cancel('voice_service_stop');
    this.notify('idle');
  }

  public testVoice(onComplete?: () => void): void {
    this.speak(
      'Nebula KnowLab voice audio is active and verified using Kokoro Sarah narration.',
      onComplete
    );
  }

  public toggleMute(): boolean {
    const next = !globalAudioManager.isMuteActive();
    globalAudioManager.setMuted(next);
    if (next) {
      this.notify('muted');
    } else {
      this.notify('idle');
    }
    return next;
  }

  public getMuted(): boolean {
    return globalAudioManager.isMuteActive();
  }

  public isAvailable(): boolean {
    return true;
  }
}

export const voiceService = new NarrationController();
