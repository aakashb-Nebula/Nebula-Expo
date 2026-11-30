import React from 'react';
import { CustomerPresentationContent } from '../../types/visitor';
import { ECIShowreelEngine } from '../film/ECIShowreelEngine';

export interface CinematicFilmScreenProps {
  presentation: CustomerPresentationContent;
  onProceedToEngagement: () => void;
  onProceedToQA: () => void;
  onFilmComplete?: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
}

export const CinematicFilmScreen: React.FC<CinematicFilmScreenProps> = (props) => {
  return <ECIShowreelEngine {...props} />;
};
