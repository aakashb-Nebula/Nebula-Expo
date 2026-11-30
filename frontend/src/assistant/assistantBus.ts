/**
 * Event bus between the visitor app and Neb, the NEBULA assistant.
 *
 *  app → assistant : `emit()` facts that really happened (camera result, search result, film scene …)
 *  assistant → app : only through the action registry (actions.ts), which calls handlers the app registered here.
 *
 * Nothing in here performs work on its own.
 */
import type { JourneyStep } from '../types/visitor';

export interface FilmSceneInfo {
  index: number;
  total: number;
  title: string;
  subtitle?: string;
  text: string;
  evidence?: string;
  kind?: string;
}

export type AppEvent =
  | { type: 'screen'; step: JourneyStep }
  | { type: 'camera'; status: 'started' | 'unavailable' | 'scanning' | 'candidates' | 'no-match'; count?: number; top?: string; detail?: string }
  | { type: 'search'; query: string; count: number }
  | { type: 'company-selected'; name: string; source: string }
  | { type: 'voice-modal'; open: boolean }
  | { type: 'film-prep'; progress: number; message?: string; ready?: boolean }
  | { type: 'film-scene'; scene: FilmSceneInfo }
  | { type: 'film-state'; playing: boolean; completed: boolean }
  | { type: 'about-chapter'; index: number; total: number; title: string }
  | { type: 'error'; message: string };

/** Real handlers the app exposes. The assistant can only reach the app through these. */
export interface AppBridge {
  getContext(): {
    step: JourneyStep;
    sessionId: string;
    company: { id: string; name: string; verified: boolean } | null;
    domainId: string;
    confirmed: boolean;
  };
  go(step: JourneyStep): void;
  openVoice(): void;
  selectCompany(c: { id: string; name: string }): void;
  confirmCompany(): Promise<void>;
  openIndustry(id: string, name: string): void;
}

/** Real playback controls registered by the film engine while a film is mounted. */
export interface FilmControls {
  play(): void;
  pause(): void;
  next(): void;
  prev(): void;
  restart(): void;
  goto(index: number): void;
  isPlaying(): boolean;
  current(): FilmSceneInfo | null;
}

type Listener = (e: AppEvent) => void;

class AssistantBus {
  private listeners = new Set<Listener>();
  private bridge: AppBridge | null = null;
  private film: FilmControls | null = null;
  lastScene: FilmSceneInfo | null = null;
  lastEvent: AppEvent | null = null;

  emit(e: AppEvent) {
    if (e.type === 'film-scene') this.lastScene = e.scene;
    this.lastEvent = e;
    this.listeners.forEach((l) => {
      try {
        l(e);
      } catch (err) {
        console.warn('[assistantBus] listener error', err);
      }
    });
  }
  on(l: Listener) {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }
  setBridge(b: AppBridge | null) {
    this.bridge = b;
  }
  getBridge() {
    return this.bridge;
  }
  registerFilm(c: FilmControls | null) {
    this.film = c;
    if (!c) this.lastScene = null;
  }
  getFilm() {
    return this.film;
  }
}

export const assistantBus = new AssistantBus();
// test/inspection hook (read-only use in browser tests)
if (typeof window !== 'undefined') (window as any).__NEBULA_ASSISTANT_BUS__ = assistantBus;
