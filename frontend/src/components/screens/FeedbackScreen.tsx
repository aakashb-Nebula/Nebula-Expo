import React from 'react';
import { RotateCcw } from 'lucide-react';
import { CineStage, Kicker, KineticTitle } from '../cinema-ui/CineKit';
import { ContactForm } from './ContactForm';
import { visitorApi } from '../../services/api';

interface FeedbackScreenProps {
  sessionId: string;
  companyName: string;
  /** kept for compatibility (the contact form replaces the separate follow-up step) */
  onFollowUp?: () => void;
  onReturnHome: () => void;
  onReplayFilm: () => void;
}

/**
 * After the film on the single-screen kiosk: "Let's Stay Connected", the visitor's contact form (it replaces the star
 * rating). Saved with this visitor's session through /api/v1/visitor/contact. (In the exhibition the same form opens on
 * Display PC 5 after Phase 6.)
 */
export const FeedbackScreen: React.FC<FeedbackScreenProps> = ({ sessionId, companyName, onReturnHome, onReplayFilm }) => (
  <CineStage className="min-h-[calc(100vh-65px)] text-white px-4 sm:px-10 py-10" glow="rgba(89,45,88,0.28)" at="50% 18%">
    <div className="max-w-3xl mx-auto" data-testid="feedback-screen">
      <Kicker color="#c7a699">Thank you for exploring NEBULA</Kicker>
      <KineticTitle className="mt-2 text-3xl sm:text-5xl" period={false} parts={[{ text: "Let's Stay" }, { text: 'Connected', accent: true }]} />
      <p className="mt-3 text-lg text-[#c9c1be]">
        Share your details so our team can connect with you and discuss potential opportunities.
      </p>
      <div className="mt-8">
        <ContactForm
          companyName={companyName}
          onSubmit={(d) => visitorApi.submitContact(sessionId, d)}
          after={
            <button onClick={onReturnHome} className="mt-2 px-5 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-sm text-white cursor-pointer" data-testid="contact-home">
              Return to homepage
            </button>
          }
        />
      </div>
      <div className="mt-6 flex flex-wrap gap-5">
        <button onClick={onReturnHome} className="text-sm text-nebula-coolgrey hover:text-white cursor-pointer">Return to homepage</button>
        <button onClick={onReplayFilm} className="inline-flex items-center gap-2 text-sm text-nebula-coolgrey hover:text-white cursor-pointer">
          <RotateCcw className="w-4 h-4" /> Watch the journey again
        </button>
      </div>
    </div>
  </CineStage>
);
