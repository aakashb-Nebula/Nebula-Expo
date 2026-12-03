import React from 'react';
import { CustomerPresentationContent } from '../../types/visitor';
import { ECIShowreelEngine } from '../film/ECIShowreelEngine';
import type { FilmLink } from '../../multiscreen/link';

export interface CinematicFilmScreenProps {
  presentation: CustomerPresentationContent;
  onProceedToEngagement: () => void;
  onProceedToQA: () => void;
  onFilmComplete?: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  /** multi-screen exhibition (/controller, /display/phase-N) */
  link?: FilmLink;
}

export const CinematicFilmScreen: React.FC<CinematicFilmScreenProps> = (props) => {
  return <ECIShowreelEngine {...props} />;
};
