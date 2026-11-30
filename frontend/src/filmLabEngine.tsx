/**
 * Dev-only harness: mounts the real ECIShowreelEngine (the exhibition component) with a director-planned
 * timeline built from a film-lab plan, so the integration can be checked without a visitor session.
 * Open /film-lab-engine.html?plan=<slug>. Narration audio is absent here (timed progression is used).
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { ECIShowreelEngine } from './components/film/ECIShowreelEngine';

async function main() {
  const slug = new URLSearchParams(location.search).get('plan') || 'cri-pumps';
  const plan = await (await fetch(`/film-lab/plans/${slug}.json`, { cache: 'no-store' })).json();
  const scenes = plan.scenes.map((s: any) => ({
    scene_id: s.scene_id, narration_id: `NARR-${s.scene_number}`, scene_number: s.scene_number,
    phase_number: s.phase_number ?? null, title: s.title, subtitle: s.subtitle, text: s.narration,
    spoken_text: s.narration, audio_url: '', audio_file: '', start_time: 0, duration: s.duration_hint,
    validation_status: 'LAB', cue_intent: s.visual_concept, kind: s.kind,
  }));
  const presentation: any = {
    session_id: 'lab', company_name: plan.company.name, verification_status: plan.company.identity_verified ? 'verified' : 'unverified',
    selected_domain: 'manufacturing', domain_name: '', generated_at: '', sections: [],
    film_timeline: { session_id: 'lab', company_id: plan.company.id, company_name: plan.company.name, scene_count: scenes.length,
      total_duration: plan.total_duration_hint, scenes, validation_report: '', all_validated: true, plan },
  };
  createRoot(document.getElementById('root')!).render(
    <ECIShowreelEngine presentation={presentation} onProceedToEngagement={() => {}} onProceedToQA={() => {}} isMuted={true} onToggleMute={() => {}} />,
  );
}
main();
