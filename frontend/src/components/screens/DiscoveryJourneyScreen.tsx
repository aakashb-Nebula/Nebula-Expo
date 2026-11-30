import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Home, Mic, MicOff, MessageSquare, Send } from 'lucide-react';
import { voiceService } from '../../services/voiceService';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { FollowupCluster, PlanFollowup } from '../film/cinema/types';
import { CineStage, Kicker, KineticTitle } from '../cinema-ui/CineKit';
import { FeedbackPanel } from './FeedbackPanel';

interface DiscoveryJourneyScreenProps {
  sessionId: string;
  companyName: string;
  followup: PlanFollowup;
  onAskQuestion: () => void;
  onRequestFollowUp: () => void;
  onReturnHome: () => void;
  onReplayFilm: () => void;
}

type Step = 8 | 9 | 10 | 11;
const STEP_NAME: Record<Step, string> = { 8: 'Your priorities', 9: 'Recommendation', 10: 'Demonstration & references', 11: 'Next steps' };

/** Which clusters a spoken or typed answer refers to: keyword and title-word overlap, no LLM. */
export function matchClusters(text: string, clusters: FollowupCluster[]): FollowupCluster[] {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const scored = clusters.map((c) => {
    let score = 0;
    for (const k of c.keywords) {
      const kk = k.toLowerCase();
      if (t.includes(` ${kk} `) || t.includes(` ${kk}s `)) score += 2;
    }
    for (const w of c.title.toLowerCase().match(/[a-z]{5,}/g) || []) if (t.includes(` ${w}`)) score += 1;
    return { c, score };
  });
  const best = Math.max(0, ...scored.map((x) => x.score));
  return best ? scored.filter((x) => x.score >= Math.max(2, best - 1)).map((x) => x.c) : [];
}

/**
 * Scenes 8-11 of the master template, after the film:
 *  8 discovery ("Which of these challenges is most relevant to your organisation?"), by tap, voice or text;
 *  9 recommendation: what the visitor told us, what NEBULA recommends, and what it depends on;
 * 10 demonstration (illustrative) and the published references (no customer case studies);
 * 11 closing: feedback, follow-up request (consent is asked on the next screen), return home.
 * Changing the answer refines the recommendation at once; nothing is regenerated.
 */
export const DiscoveryJourneyScreen: React.FC<DiscoveryJourneyScreenProps> = ({
  sessionId, companyName, followup, onAskQuestion, onRequestFollowUp, onReturnHome, onReplayFilm,
}) => {
  const [step, setStep] = useState<Step>(8);
  const [chosen, setChosen] = useState<string[]>([]);
  const [said, setSaid] = useState('');
  const [typed, setTyped] = useState('');
  const [heard, setHeard] = useState<string | null>(null);
  const { isListening, transcript, isSupported, startListening, stopListening, resetTranscript } = useSpeechRecognition();
  const clusters = followup.clusters;
  const shown = clusters.filter((c) => c.shown);
  const more = clusters.filter((c) => !c.shown);
  const selected = useMemo(() => clusters.filter((c) => chosen.includes(c.id)), [clusters, chosen]);
  const named = companyName && followup.company_case !== 'C' && !followup.identity_check ? companyName : 'your organisation';

  useEffect(() => {
    const line: Record<Step, string> = {
      8: followup.question,
      9: selected.length ? `Here is what we would recommend for ${selected[0].title.toLowerCase()}.` : 'Here is where we would start.',
      10: 'Here is how it could look in practice, and the published research behind these sector challenges.',
      11: 'Thank you. Would you like a follow-up conversation?',
    };
    voiceService.speak(line[step]);
    return () => voiceService.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // a spoken answer: match it to the clusters as soon as the visitor stops speaking
  const lastHandled = useRef('');
  useEffect(() => {
    if (isListening || !transcript || transcript === lastHandled.current) return;
    lastHandled.current = transcript;
    answer(transcript);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isListening, transcript]);

  const answer = (text: string) => {
    setSaid(text);
    const hits = matchClusters(text, clusters);
    setHeard(hits.length ? hits.map((h) => h.title).join(' · ') : '');
    if (hits.length) setChosen(hits.map((h) => h.id));
  };
  const toggle = (id: string) => setChosen((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));

  return (
    <CineStage className="min-h-[calc(100vh-65px)] text-white px-4 sm:px-10 py-6" glow="rgba(89,45,88,0.22)" at="80% 10%">
      <div className="max-w-6xl mx-auto" data-testid="discovery-journey" data-step={step}>
        {/* progress through scenes 8-11 */}
        <nav aria-label="Steps" className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-widest">
          {([8, 9, 10, 11] as Step[]).map((n) => (
            <button
              key={n}
              onClick={() => (n === 8 || chosen.length || n > 9 ? setStep(n) : undefined)}
              className={`px-3 py-1.5 rounded-full border cursor-pointer ${n === step ? 'border-nebula-blush text-nebula-blush' : 'border-white/10 text-nebula-coolgrey hover:text-white'}`}
            >
              {STEP_NAME[n]}
            </button>
          ))}
          <button onClick={onReplayFilm} className="ml-auto px-3 py-1.5 rounded-full border border-white/10 text-nebula-coolgrey hover:text-white cursor-pointer">
            Replay film
          </button>
        </nav>

        {step === 8 && (
          <section className="mt-6">
            <Kicker color="#bdd1cf">{followup.sector_name}{followup.subsector && followup.subsector !== followup.sector_name ? ` · ${followup.subsector}` : ''}</Kicker>
            <KineticTitle className="mt-2 text-3xl sm:text-4xl" period={false} parts={[{ text: 'Which of these challenges is' }, { text: 'most relevant to you?', accent: true }]} />
            <p className="mt-2 text-sm text-nebula-coolgrey max-w-3xl">
              These are common in your sector; choose any that apply to {named}, say it, or type it in your own words. You can change your answer at any time.
            </p>
            <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-3">
              {shown.map((c) => (
                <ClusterCard key={c.id} c={c} on={chosen.includes(c.id)} onToggle={toggle} />
              ))}
            </div>
            {more.length > 0 && (
              <>
                <p className="mt-6 text-[11px] font-mono uppercase tracking-widest text-nebula-coolgrey">Also common in your sector</p>
                <div className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-3">
                  {more.map((c) => (
                    <ClusterCard key={c.id} c={c} on={chosen.includes(c.id)} onToggle={toggle} />
                  ))}
                </div>
              </>
            )}
            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              {isSupported && (
                <button
                  data-testid="discovery-voice"
                  onClick={() => {
                    if (isListening) stopListening();
                    else {
                      voiceService.stop();
                      resetTranscript();
                      startListening();
                    }
                  }}
                  className={`inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold cursor-pointer ${isListening ? 'bg-nebula-blush text-[#1a1214]' : 'bg-white/10 hover:bg-white/20 text-white'}`}
                >
                  {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />} {isListening ? 'Listening… tap to stop' : 'Say it'}
                </button>
              )}
              <form
                className="flex-1 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (typed.trim()) answer(typed.trim());
                }}
              >
                <input
                  data-testid="discovery-text"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder="Or type it, for example: supplier follow-ups take too long"
                  className="flex-1 min-w-0 px-4 py-3 rounded-xl bg-nebula-surface-900 border border-white/10 focus:border-nebula-blush/60 outline-none text-sm text-white placeholder:text-nebula-coolgrey"
                />
                <button type="submit" aria-label="Match my answer" className="px-4 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer">
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
            {(said || isListening) && (
              <p className="mt-3 text-sm text-nebula-warmgrey" data-testid="discovery-heard" role="status">
                {isListening && transcript ? `“${transcript}”` : said ? `You said: “${said}”. ` : ''}
                {heard === '' && !isListening && 'That does not match one of these challenges yet. Choose the closest, or we will start with Phase Zero to find it together.'}
                {heard && !isListening && `Closest match: ${heard}.`}
              </p>
            )}
            <div className="mt-6 flex gap-3">
              <button
                data-testid="discovery-next"
                onClick={() => setStep(9)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-nebula-teal hover:bg-[#3d6c78] text-white font-semibold cursor-pointer"
              >
                {chosen.length ? 'See the recommendation' : 'Not sure yet: show where to start'} <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </section>
        )}

        {step === 9 && (
          <section className="mt-6" data-testid="recommendation">
            <Kicker color="#c7a699">Recommended solution</Kicker>
            <KineticTitle className="mt-2 text-3xl sm:text-4xl" parts={[{ text: 'Where NEBULA would' }, { text: 'start with you', accent: true }]} />
            <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-4">
              <Panel title="What you told us" tone="sage" testid="rec-confirmed">
                {selected.length ? (
                  <ul className="space-y-2">
                    {selected.map((c) => (
                      <li key={c.id} className="flex gap-2">
                        <CheckCircle2 className="w-4 h-4 mt-1 text-nebula-sage shrink-0" /> {c.title}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>You have not chosen a challenge yet. That is a good reason to start with Phase Zero.</p>
                )}
                {said && <p className="mt-3 text-xs text-nebula-coolgrey">In your words: “{said}”</p>}
                <p className="mt-3 text-xs text-nebula-coolgrey">Confirmed by you at the booth. Nothing else about {named} is assumed.</p>
              </Panel>
              <Panel title="What we recommend" tone="blush" testid="rec-recommended">
                {selected.length ? (
                  selected.map((c) => (
                    <div key={c.id} className="mb-4 last:mb-0">
                      <p className="font-semibold text-white">{c.recommendation.offer}</p>
                      <p className="mt-1">{c.recommendation.how}</p>
                      <p className="mt-2 text-xs text-nebula-coolgrey">How: {c.recommendation.implementation}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {c.recommendation.phases.map((n) => (
                          <span key={n} className="px-2 py-0.5 rounded-full text-[11px] bg-nebula-teal/40 text-nebula-sage">
                            Phase {n} · {followup.phases[n]?.title}
                          </span>
                        ))}
                      </div>
                      {c.recommendation.solution_areas.length > 0 && (
                        <p className="mt-2 text-xs text-nebula-coolgrey">NEBULA solution areas: {c.recommendation.solution_areas.join(', ')}</p>
                      )}
                      <p className="mt-2 text-sm text-nebula-sage">Expected value: {c.recommendation.value}</p>
                    </div>
                  ))
                ) : (
                  <p>{followup.first_step.offer}</p>
                )}
                <p className="mt-4 pt-3 border-t border-white/10 text-sm">
                  <span className="font-semibold text-white">First step: {followup.first_step.name}.</span> {followup.first_step.offer}
                </p>
              </Panel>
              <Panel title="Assumptions and dependencies" tone="grey" testid="rec-assumptions">
                {selected.map((c) => (
                  <p key={c.id} className="mb-2">
                    {c.recommendation.dependencies}
                  </p>
                ))}
                <p className="mb-2">These recommendations are based on challenges common in {followup.sector_name}; Phase Zero confirms which apply to {named} before anything is built.</p>
                <p className="text-xs text-nebula-coolgrey">{followup.does_not_imply}</p>
              </Panel>
            </div>
            <StepNav onBack={() => setStep(8)} backLabel="Change my answer" onNext={() => setStep(10)} nextLabel="See it in practice" />
          </section>
        )}

        {step === 10 && (
          <section className="mt-6" data-testid="demonstration">
            <Kicker color="#bdd1cf">Demonstration and references</Kicker>
            <KineticTitle className="mt-2 text-3xl sm:text-4xl" parts={[{ text: followup.demo.title }]} />
            <p className="mt-2 inline-block px-3 py-1 rounded-full text-[11px] font-mono uppercase tracking-widest border border-nebula-warmgrey/40 text-nebula-warmgrey">
              {followup.demo.label}
            </p>
            <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Panel title="Today" tone="grey">
                <ol className="list-decimal pl-5 space-y-1.5">
                  {followup.demo.current.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ol>
              </Panel>
              <Panel title="With ECI" tone="sage">
                <ol className="list-decimal pl-5 space-y-1.5">
                  {followup.demo.improved.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ol>
                {followup.demo.approvals.length > 0 && <p className="mt-3 text-xs text-nebula-coolgrey">Approval: {followup.demo.approvals.join('; ')}</p>}
                {followup.demo.integrations.length > 0 && <p className="mt-1 text-xs text-nebula-coolgrey">Connects to: {followup.demo.integrations.join(', ')}</p>}
              </Panel>
            </div>
            <div className="mt-5">
              <Panel title="Published references for these sector challenges" tone="grey" testid="references">
                <ul className="space-y-2">
                  {followup.references.map((r) => (
                    <li key={r.key} className="flex gap-2">
                      <BookOpen className="w-4 h-4 mt-1 text-nebula-coolgrey shrink-0" />
                      <span>
                        <span className="text-white">{r.title}</span> ({r.kind}, {r.year}). {r.note}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-nebula-coolgrey">{followup.reference_note}</p>
              </Panel>
            </div>
            <div className="mt-4">
              <button onClick={onAskQuestion} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-sm cursor-pointer">
                <MessageSquare className="w-4 h-4" /> Ask a question about this
              </button>
            </div>
            <StepNav onBack={() => setStep(9)} backLabel="Recommendation" onNext={() => setStep(11)} nextLabel="Next steps" />
          </section>
        )}

        {step === 11 && (
          <section className="mt-6" data-testid="closing">
            <Kicker color="#c7a699">Thank you</Kicker>
            <KineticTitle className="mt-2 text-3xl sm:text-4xl" period={false} parts={[{ text: 'Shall we continue' }, { text: 'the conversation?', accent: true }]} />
            <p className="mt-3 text-base text-[#c9c1be] max-w-4xl">{followup.closing_line}</p>
            <div className="mt-6">
              <FeedbackPanel sessionId={sessionId} companyName={named === 'your organisation' ? 'you' : named} onFollowUp={onRequestFollowUp} onReturnHome={onReturnHome} />
            </div>
            <div className="mt-5 flex flex-col sm:flex-row gap-3">
              <button
                data-testid="request-followup"
                onClick={onRequestFollowUp}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-nebula-teal hover:bg-[#3d6c78] text-white font-semibold cursor-pointer"
              >
                Request a demo or follow-up <ArrowRight className="w-4 h-4" />
              </button>
              <button onClick={onReturnHome} className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer">
                <Home className="w-4 h-4" /> Return home
              </button>
            </div>
            <p className="mt-3 text-xs text-nebula-coolgrey">Contact details are only saved if you give your consent on the next screen. {followup.contact}</p>
          </section>
        )}
      </div>
    </CineStage>
  );
};

const ClusterCard: React.FC<{ c: FollowupCluster; on: boolean; onToggle: (id: string) => void }> = ({ c, on, onToggle }) => (
  <button
    data-testid={`cluster-${c.id}`}
    aria-pressed={on}
    onClick={() => onToggle(c.id)}
    className={`text-left p-5 rounded-2xl border transition-colors cursor-pointer ${on ? 'bg-nebula-teal/30 border-nebula-sage' : 'bg-nebula-surface-900/80 border-white/10 hover:border-nebula-blush/50'}`}
  >
    <span className="flex items-start justify-between gap-2">
      <span className="text-base font-semibold text-white">{c.title}</span>
      {on && <CheckCircle2 className="w-5 h-5 text-nebula-sage shrink-0" />}
    </span>
    <span className="block mt-2 text-sm text-nebula-coolgrey line-clamp-3">{c.explanation}</span>
  </button>
);

const TONE = { sage: 'border-nebula-sage/30 text-nebula-sage', blush: 'border-nebula-blush/30 text-nebula-blush', grey: 'border-white/10 text-nebula-coolgrey' };
const Panel: React.FC<{ title: string; tone: keyof typeof TONE; children: React.ReactNode; testid?: string }> = ({ title, tone, children, testid }) => (
  <div data-testid={testid} className={`p-5 rounded-2xl bg-nebula-surface-900/85 border ${TONE[tone].split(' ')[0]}`}>
    <p className={`text-[11px] font-mono uppercase tracking-widest ${TONE[tone].split(' ')[1]}`}>{title}</p>
    <div className="mt-3 text-sm text-nebula-warmgrey leading-relaxed">{children}</div>
  </div>
);

const StepNav: React.FC<{ onBack: () => void; backLabel: string; onNext: () => void; nextLabel: string }> = ({ onBack, backLabel, onNext, nextLabel }) => (
  <div className="mt-6 flex justify-between gap-3">
    <button onClick={onBack} className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-sm cursor-pointer">
      <ArrowLeft className="w-4 h-4" /> {backLabel}
    </button>
    <button onClick={onNext} className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-nebula-teal hover:bg-[#3d6c78] text-white font-semibold cursor-pointer">
      {nextLabel} <ArrowRight className="w-4 h-4" />
    </button>
  </div>
);
