/**
 * Cinematic Narration Audio Player & Observable Playback State Machine.
 * Bridges seamlessly with GlobalAudioManager for 100% unified exhibition audio lifecycle.
 */

import { globalAudioManager, GlobalAudioState } from './globalAudioManager';

export type AudioPlaybackState =
  | 'IDLE'
  | 'PREPARING'
  | 'READY'
  | 'PLAYING'
  | 'PAUSED'
  | 'FAILED'
  | 'COMPLETED';

export interface AudioPlaybackObserver {
  onStateChange?: (state: AudioPlaybackState) => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onDuration?: (duration: number) => void;
  onEnded?: () => void;
  onError?: (error: string) => void;
}

class CinematicAudioPlayer {
  private observers: Set<AudioPlaybackObserver> = new Set();
  private unsubscribeGlobal: (() => void) | null = null;

  constructor() {
    this.unsubscribeGlobal = globalAudioManager.subscribe({
      onStateChange: (st) => {
        const mapped = this.mapState(st);
        this.observers.forEach((obs) => obs.onStateChange?.(mapped));
      },
      onTimeUpdate: (cur, dur) => {
        this.observers.forEach((obs) => obs.onTimeUpdate?.(cur, dur));
      },
      onDuration: (dur) => {
        this.observers.forEach((obs) => obs.onDuration?.(dur));
      },
      onEnded: () => {
        this.observers.forEach((obs) => obs.onEnded?.());
      },
      onError: (err) => {
        this.observers.forEach((obs) => obs.onError?.(err));
      },
    });
  }

  private mapState(st: GlobalAudioState): AudioPlaybackState {
    switch (st) {
      case 'PREPARING':
        return 'PREPARING';
      case 'READY':
        return 'READY';
      case 'PLAYING':
        return 'PLAYING';
      case 'PAUSED':
        return 'PAUSED';
      case 'STOPPING':
      case 'IDLE':
        return 'IDLE';
      case 'FAILED':
        return 'FAILED';
      case 'COMPLETED':
        return 'COMPLETED';
      default:
        return 'IDLE';
    }
  }

  public subscribe(observer: AudioPlaybackObserver): () => void {
    this.observers.add(observer);
    observer.onStateChange?.(this.mapState(globalAudioManager.getState()));
    return () => {
      this.observers.delete(observer);
    };
  }

  public getState(): AudioPlaybackState {
    return this.mapState(globalAudioManager.getState());
  }

  public isAutoplayBlocked(): boolean {
    return globalAudioManager.isAutoplayBlocked();
  }

  public setMuted(muted: boolean) {
    globalAudioManager.setMuted(muted);
  }

  public async preloadAudio(audioUrl: string): Promise<string | null> {
    return globalAudioManager.preload(audioUrl);
  }

  public async playSceneNarration(
    sceneId: string,
    audioUrl?: string,
    fallbackText?: string
  ): Promise<void> {
    return globalAudioManager.playCinematicWav(sceneId, audioUrl, fallbackText, {
      onDuration: (dur) => this.observers.forEach((obs) => obs.onDuration?.(dur)),
      onTimeUpdate: (cur, dur) => this.observers.forEach((obs) => obs.onTimeUpdate?.(cur, dur)),
      onEnded: () => this.observers.forEach((obs) => obs.onEnded?.()),
      onError: (err) => this.observers.forEach((obs) => obs.onError?.(err)),
    });
  }

  public async resume(): Promise<void> {
    globalAudioManager.resume();
  }

  public pause(): void {
    globalAudioManager.pause();
  }

  public stopAndCleanup(): void {
    globalAudioManager.cancel('cinematic_cleanup');
  }

  public resetAll(): void {
    globalAudioManager.cancel('cinematic_reset_all');
  }
}

export const cinematicAudioPlayer = new CinematicAudioPlayer();
