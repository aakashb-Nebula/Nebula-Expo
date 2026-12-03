import type { ReactNode } from 'react';

/** Where the shared presentation clock says the film is. */
export interface FilmPosition {
  idx: number;
  t: number;
  paused: boolean;
}

/** Multi-screen link for the film engine (absent on the single-screen kiosk, which keeps its own clock). */
export interface FilmLink {
  /** the authoritative position, or null when no show is running */
  position: () => FilmPosition | null;
  /** whether this screen plays stage `idx` (otherwise it shows `awayView`) */
  isLocal: (idx: number) => boolean;
  /** where this screen's part of scene `idx` begins (PC1 plays the first scene from the start of Phase 1); default 0 */
  startOf?: (idx: number) => number;
  /** where this screen's part of scene `idx` ends (the laptop's part of the first scene ends with Phase 0); default
   *  the scene's end. Nothing is spoken here after it. */
  endOf?: (idx: number) => number;
  /** a display PC: the film fills the screen, no HUD and no controls */
  display?: boolean;
  pause?: () => void;
  resume?: () => void;
  goto?: (idx: number) => void;
  /** what the laptop shows while another screen plays the stage */
  awayView?: (p: FilmPosition | null) => ReactNode;
}
