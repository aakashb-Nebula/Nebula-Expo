import React, { useRef, useState } from 'react';
import { CheckCircle2, Home, Loader2, MessageSquare, Send, Star } from 'lucide-react';
import { visitorApi } from '../../services/api';

interface FeedbackPanelProps {
  sessionId: string;
  companyName: string;
  onFollowUp: () => void;
  onReturnHome: () => void;
}

const WORDS = ['', 'Not for me', 'Fair', 'Good', 'Very good', 'Excellent'];

/** Visitor rating after the film: five stars, an optional note, saved through the existing feedback API. */
export const FeedbackPanel: React.FC<FeedbackPanelProps> = ({ sessionId, companyName, onFollowUp, onReturnHome }) => {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [notes, setNotes] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // a ref, not state: several taps can arrive before React renders again
  const sent = useRef(false);
  const save = async () => {
    if (!rating || sent.current) return;
    sent.current = true;
    setState('saving');
    try {
      const res = await visitorApi.submitFeedback({
        session_id: sessionId,
        rating,
        interest_level: rating >= 4 ? 'high' : rating === 3 ? 'medium' : 'exploratory',
        feedback_notes: notes.trim() || undefined,
      });
      // the API answers 200 with recorded=false when it could not store the rating
      sent.current = !!res?.recorded;
      setState(res?.recorded ? 'saved' : 'error');
    } catch {
      sent.current = false;
      setState('error');
    }
  };

  const shown = hover || rating;
  return (
    <section
      aria-label="Your feedback"
      data-testid="feedback-panel"
      className="p-4 sm:p-5 rounded-2xl bg-nebula-surface-900 border border-nebula-blush/25 shadow-xl"
    >
      <div className="flex flex-col lg:flex-row lg:items-center gap-4 lg:gap-8">
        <div className="lg:w-[22rem] shrink-0">
          <p className="text-[10px] font-mono uppercase tracking-widest text-nebula-blush">Your feedback</p>
          <h2 className="mt-1 text-lg sm:text-xl font-bold text-white">How was the film for {companyName}?</h2>
          <div className="mt-2 flex items-center gap-1" role="radiogroup" aria-label="Rating from 1 to 5 stars" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
                disabled={state === 'saving' || state === 'saved'}
                onMouseEnter={() => setHover(n)}
                onClick={() => {
                  setRating(n);
                  if (state === 'error') setState('idle');
                }}
                className="p-1.5 rounded-lg transition-transform active:scale-90 disabled:cursor-default"
              >
                <Star className={`w-8 h-8 ${n <= shown ? 'text-nebula-blush fill-nebula-blush' : 'text-nebula-coolgrey'}`} strokeWidth={1.6} />
              </button>
            ))}
            <span className="ml-2 text-xs text-nebula-coolgrey min-w-[5rem]">{WORDS[shown]}</span>
          </div>
        </div>

        <div className="flex-1 min-w-0">
          {state === 'saved' ? (
            <p className="flex items-center gap-2 text-sm text-nebula-sage" data-testid="feedback-saved">
              <CheckCircle2 className="w-5 h-5" /> Thank you. Your feedback is saved.
            </p>
          ) : (
            <div className="flex flex-col sm:flex-row gap-3">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={1000}
                rows={2}
                placeholder="Anything you would like to tell us? (optional)"
                aria-label="Written feedback (optional)"
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white placeholder-nebula-coolgrey text-sm focus:outline-none focus:border-nebula-teal resize-none"
              />
              <button
                type="button"
                onClick={save}
                disabled={!rating || state === 'saving'}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-nebula-terracotta hover:bg-nebula-crimson text-white text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {state === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>Send feedback</span>
              </button>
            </div>
          )}
          {state === 'error' && (
            <p className="mt-2 text-xs text-nebula-blush" role="alert">
              Your feedback could not be saved. Please try again.
            </p>
          )}
          <p className="mt-2 text-[11px] text-nebula-coolgrey">
            Saved: your rating, your comment if you write one, and this session's number. No name or contact details.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onFollowUp}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-xs font-semibold text-nebula-warmgrey hover:text-white transition-colors"
            >
              <MessageSquare className="w-4 h-4 text-nebula-sage" />
              <span>Contact me / follow up</span>
            </button>
            <button
              type="button"
              onClick={onReturnHome}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-xs font-semibold text-nebula-warmgrey hover:text-white transition-colors"
            >
              <Home className="w-4 h-4 text-nebula-sage" />
              <span>Return to homepage</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
