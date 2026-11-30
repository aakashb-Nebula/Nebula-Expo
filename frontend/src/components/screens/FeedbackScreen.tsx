import React from 'react';
import { RotateCcw } from 'lucide-react';
import { CineStage, Kicker, KineticTitle } from '../cinema-ui/CineKit';
import { FeedbackPanel } from './FeedbackPanel';

interface FeedbackScreenProps {
  sessionId: string;
  companyName: string;
  onFollowUp: () => void;
  onReturnHome: () => void;
  onReplayFilm: () => void;
}

/**
 * The feedback form, opened as its own screen once the seven-scene presentation has ended (it is not a scene of the
 * film). Rating and note are saved through the existing feedback API; "talk to us" opens the existing lead capture.
 */
export const FeedbackScreen: React.FC<FeedbackScreenProps> = ({ sessionId, companyName, onFollowUp, onReturnHome, onReplayFilm }) => (
  <CineStage className="min-h-[calc(100vh-65px)] text-white px-4 sm:px-10 py-10" glow="rgba(89,45,88,0.28)" at="50% 18%">
    <div className="max-w-3xl mx-auto" data-testid="feedback-screen">
      <Kicker color="#c7a699">Thank you for travelling with us</Kicker>
      <KineticTitle className="mt-2 text-3xl sm:text-5xl" period={false} parts={[{ text: 'How was the' }, { text: 'journey?', accent: true }]} />
      <p className="mt-3 text-lg text-[#c9c1be]">Your feedback helps us shape the next step for {companyName}.</p>
      <div className="mt-8">
        <FeedbackPanel sessionId={sessionId} companyName={companyName} onFollowUp={onFollowUp} onReturnHome={onReturnHome} />
      </div>
      <button
        onClick={onReplayFilm}
        className="mt-6 inline-flex items-center gap-2 text-sm text-nebula-coolgrey hover:text-white cursor-pointer"
      >
        <RotateCcw className="w-4 h-4" /> Watch the journey again
      </button>
    </div>
  </CineStage>
);
