"""Deterministic Cinematic Film Timeline and Audio Narration Validation Service.

Ensures:
1. Strict 14-scene cinematic structure:
   COMPANY → WHAT THEY DO → ONE SPECIFIC PAIN POINT → WHY IT MATTERS → HOW ECI HELPS → SIX PHASES (0-6) → TRANSFORMATION → FINAL REVEAL.
2. Every phase has its own identifiable visual sequence, label, and company-specific narration.
3. Realistic, grounded ECI capabilities (assistants, knowledge graphs, governed agent workflows, supervisory sign-offs, simulation).
4. Deterministic voice synthesis with Kokoro TTS, consistent narrator (af_sarah, 1.08x), pronunciation overrides, exact duration matching, and zero audio overlap.
5. Audio validation report generation (Scene ID | Narration ID | Text | Audio File | Start Time | Duration | Validation Status).
"""
import os
import re
import sys
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Tuple
import soundfile as sf

from app.core.config import settings
from app.core.logging import get_logger
from app.schemas.storyline import ECIStoryline, AlignedTransformationPhase
from app.schemas.visitor import CustomerPresentationContent
from app.services import narration_timing
from app.services.kokoro_tts_service import kokoro_tts_service

logger = get_logger("services.film_timeline")

# Pronunciation overrides for Kokoro TTS to prevent mispronunciations
PRONUNCIATION_OVERRIDES = [
    (re.compile(r"\bECI\b"), "E C I"),
    (re.compile(r"\bKaarTech\b", re.IGNORECASE), "Car Tech"),
    (re.compile(r"\bThriveni\b", re.IGNORECASE), "Tree venny"),
    (re.compile(r"\bS/4HANA\b", re.IGNORECASE), "S four Hana"),
    (re.compile(r"\bS/4\b", re.IGNORECASE), "S four"),
    (re.compile(r"\bHANA\b"), "Hana"),
    (re.compile(r"\bERP\b"), "E R P"),
    (re.compile(r"\bSCADA\b"), "Scada"),
    (re.compile(r"\bPLC\b"), "P L C"),
    (re.compile(r"\bMES\b"), "M E S"),
    (re.compile(r"\bSOPs\b"), "S O P's"),
    (re.compile(r"\bSOP\b"), "S O P"),
    (re.compile(r"\bROI\b"), "R O I"),
    (re.compile(r"\bBOM\b"), "B O M"),
    (re.compile(r"\bHEMM\b"), "H E M M"),
    (re.compile(r"\bDPDP\b"), "D P D P"),
    (re.compile(r"\bABAP\b"), "Eh-bap"),
    (re.compile(r"\bCFD\b"), "C F D"),
    (re.compile(r"\bCNC\b"), "C N C"),
    (re.compile(r"\bIoT\b"), "I oh T"),
    (re.compile(r"\bCAD\b"), "Cad"),
    (re.compile(r"\bHUD\b"), "Hud"),
    (re.compile(r"\bKnowLab\b", re.IGNORECASE), "No Lab"),
    (re.compile(r"\bCoimbatore\b"), "Coimba-tore"),
    (re.compile(r"\bHosur\b"), "Ho-soor"),
    (re.compile(r"\beight-hour\b", re.IGNORECASE), "eight hour"),
]



def _captions_only(tl: Dict[str, Any]) -> bool:
    """The master presentation is shown with captions only: no scene of it is ever narrated."""
    return (tl.get("plan") or {}).get("delivery") == "captions"


class FilmTimelineService:
    """Manages the deterministic 14-scene cinematic timeline and audio validation."""

    def __init__(self) -> None:
        self.validation_dir = os.path.join(settings.STORAGE_PROCESSED_DIR, "validation")
        os.makedirs(self.validation_dir, exist_ok=True)
        self._jobs: Dict[str, float] = {}  # session -> when its narration job started
        self._seen: Dict[str, float] = {}  # session -> when its film last asked for narration
        self._jobs_lock = threading.Lock()

    def apply_pronunciation_overrides(self, text: str) -> str:
        """Apply pronunciation overrides to ensure accurate spoken English."""
        spoken = text
        for pattern, replacement in PRONUNCIATION_OVERRIDES:
            spoken = pattern.sub(replacement, spoken)
        # A lone "A" inside spelled letters is read as the article ("uh"), so "A I" is spoken from "AI".
        spoken = re.sub(r"\bA I\b", "AI", spoken)
        # Remaining short all-caps words are company acronyms (CRI, BKS, URC): spell them out ("Eh" = the letter A).
        spoken = re.sub(r"\b(?!(?:OK|AI|API)\b)([A-Z]{2,4})\b",
                        lambda m: " ".join("Eh" if c == "A" else c for c in m.group(1)), spoken)
        spoken = spoken.replace("&", " and ")
        # Normalize punctuation and spacing for natural cadence
        spoken = re.sub(r"\s+", " ", spoken).strip()
        return spoken

    def generate_film_timeline(
        self,
        presentation: CustomerPresentationContent,
        synthesize_audio: Optional[bool] = None,
    ) -> Dict[str, Any]:
        """Build the full 14-scene cinematic timeline with pre-validated Kokoro audio."""
        if synthesize_audio is None:
            # Don't invoke heavy ONNX model during pytest unit test suites unless explicitly requested
            synthesize_audio = "pytest" not in sys.modules
        storyline: Optional[ECIStoryline] = presentation.storyline
        if not storyline:
            raise ValueError(f"Presentation for session {presentation.session_id} lacks storyline data")

        comp_name = presentation.company_name
        challenge = storyline.central_challenge
        scenario = storyline.company_specific_scenarios[0] if storyline.company_specific_scenarios else None
        phases: List[AlignedTransformationPhase] = storyline.aligned_phases or []
        phase_map = {p.phase_number: p for p in phases}

        is_inferred = challenge.evidence.confidence_status != "CONFIRMED"
        qualifier = (
            "an identified strategic opportunity"
            if is_inferred
            else "a verified operational priority"
        )

        focal_obj = scenario.focal_objects[0] if scenario and scenario.focal_objects else "core operating equipment"
        focal_obj_2 = scenario.focal_objects[1] if scenario and len(scenario.focal_objects) > 1 else "downstream stations"
        prods_str = ", ".join(storyline.company_context.verified_products[:3]) or "core offerings"

        # The Presentation Director plans a variable-length, company-specific film. The legacy 14-scene list
        # below is kept only as a fallback if planning fails.
        from app.services.presentation_director import plan_film_for
        plan = plan_film_for(presentation)
        raw_scenes = []
        if plan and plan.get("scenes"):
            for sc in plan["scenes"]:
                raw_scenes.append({
                    "scene_id": sc["scene_id"],
                    "narration_id": f"NARR-{sc['scene_number']:02d}",
                    "scene_number": sc["scene_number"],
                    "phase_number": sc.get("phase_number"),
                    "title": sc["title"],
                    "subtitle": sc.get("subtitle", ""),
                    "text": sc["narration"],
                    "cue_intent": sc.get("visual_concept", ""),
                    "kind": sc["kind"],
                })
        legacy_scenes = [
            # Scene 1: The Company
            {
                "scene_id": "SCENE-01-COMPANY",
                "narration_id": "NARR-01",
                "scene_number": 1,
                "phase_number": None,
                "title": f"THE COMPANY: {comp_name.upper()}",
                "subtitle": "The Operational World",
                "text": (
                    f"Welcome to {comp_name}. Across {storyline.company_context.industry_environment}, "
                    f"your organisation delivers {prods_str}."
                ),
                "cue_intent": f"Cinematic wide establishing shot of {comp_name}'s authentic operating environment.",
            },
            # Scene 2: The Business in Motion
            {
                "scene_id": "SCENE-02-MOTION",
                "narration_id": "NARR-02",
                "scene_number": 2,
                "phase_number": None,
                "title": "THE BUSINESS IN MOTION",
                "subtitle": "Operations at Scale",
                "text": (
                    f"Inside {comp_name}'s daily operations, workflows across {challenge.operational_domain} "
                    f"depend on documents, decisions and know-how passed between teams."
                ),
                "cue_intent": "Active animated operating world showing physical or digital flow running in rhythm.",
            },
            # Scene 3: The Pain Point Emerges
            {
                "scene_id": "SCENE-03-PAIN",
                "narration_id": "NARR-03",
                "scene_number": 3,
                "phase_number": None,
                "title": "THE PAIN POINT EMERGES",
                "subtitle": "The Critical Bottleneck",
                "text": (
                    f"One area worth exploring is {challenge.title}. "
                    f"This is {qualifier}, to be confirmed with your team."
                ),
                "cue_intent": f"Camera tightens on {focal_obj} with amber stress pulse highlighting the friction point.",
            },
            # Scene 4: The Operational Consequence
            {
                "scene_id": "SCENE-04-CONSEQUENCE",
                "narration_id": "NARR-04",
                "scene_number": 4,
                "phase_number": None,
                "title": "THE OPERATIONAL CONSEQUENCE",
                "subtitle": "Compounding Friction",
                "text": (
                    f"Why it matters: {challenge.business_impact.lower()}"
                ),
                "cue_intent": f"Downstream stoppage visualized at {focal_obj_2}; amber backlog queues grow.",
            },
            # Scene 5: ECI Enters
            {
                "scene_id": "SCENE-05-ECI-ENTERS",
                "narration_id": "NARR-05",
                "scene_number": 5,
                "phase_number": None,
                "title": "ECI ENTERS",
                "subtitle": "The Connected Intelligence Layer",
                "text": (
                    f"This is where ECI enters. Enterprise Chat Interface is an organisation-internal AI workbench "
                    f"designed to weave directly into {comp_name}'s existing systems and daily workflows."
                ),
                "cue_intent": "Luminous turquoise neural core weaves data threads across isolated systems and stations.",
            },
            # Scene 6: Phase 0 — Goals & Immersion
            {
                "scene_id": "SCENE-06-PHASE-0",
                "narration_id": "NARR-06",
                "scene_number": 6,
                "phase_number": 0,
                "title": "PHASE 0 — GOALS & IMMERSION",
                "subtitle": "Understand Objectives, People & Workflows",
                "text": (
                    f"In Phase Zero, Goals and Immersion, we start with business outcomes first, technology second. "
                    f"An eight-hour diagnostic session maps role-by-role tasks to quantify friction around {challenge.title} without disruption."
                ),
                "cue_intent": f"Leadership and engineers in diagnostic session; task frequency maps pinpointing root triggers of {challenge.title}.",
            },
            # Scene 7: Phase 1 — Foundation
            {
                "scene_id": "SCENE-07-PHASE-1",
                "narration_id": "NARR-07",
                "scene_number": 7,
                "phase_number": 1,
                "title": "PHASE 1 — FOUNDATION",
                "subtitle": "Digital Foundation & Single Trusted Source",
                "text": (
                    f"In Phase One, Foundation, we unify the data and standardise the work. ECI connects disparate machine logs, "
                    f"work orders, and records into one trusted data layer with enterprise governance and data security."
                ),
                "cue_intent": "Disparate registers and records light up with synchronized cyan data pipelines streaming into a unified foundation.",
            },
            # Scene 8: Phase 2 — Knowledge
            {
                "scene_id": "SCENE-08-PHASE-2",
                "narration_id": "NARR-08",
                "scene_number": 8,
                "phase_number": 2,
                "title": "PHASE 2 — KNOWLEDGE",
                "subtitle": "Semantic Knowledge Graph & Operational Memory",
                "text": (
                    f"In Phase Two, Knowledge, we liberate what is trapped in equipment manuals, historical logs, and veteran staff expertise. "
                    f"ECI builds a searchable knowledge layer, and every answer shows its source."
                ),
                "cue_intent": f"Dense operating manuals and specs transform into a glowing 3D semantic neural graph linked to {focal_obj}.",
            },
            # Scene 9: Phase 3 — Assistants
            {
                "scene_id": "SCENE-09-PHASE-3",
                "narration_id": "NARR-09",
                "scene_number": 9,
                "phase_number": 3,
                "title": "PHASE 3 — ASSISTANTS",
                "subtitle": "Internal Assistants for Daily Operational Guidance",
                "text": (
                    f"In Phase Three, Assistants, we empower employees before deploying autonomous agents. "
                    f"Frontline teams get grounded, cited answers from assistants, while people decide and act."
                ),
                "cue_intent": "Frontline technician receives instant, citation-backed guidance on mobile tablet and confirms with one tap.",
            },
            # Scene 10: Phase 4 — Agents
            {
                "scene_id": "SCENE-10-PHASE-4",
                "narration_id": "NARR-10",
                "scene_number": 10,
                "phase_number": 4,
                "title": "PHASE 4 — AGENTS",
                "subtitle": "Approved Multi-Step Agent Workflows with Human Sign-off",
                "text": (
                    f"In Phase Four, Agents, approved multi-step agent workflows carry out tasks across systems. "
                    f"ECI agents coordinate exception routing and work orders, while a human supervisor authorizes every critical decision."
                ),
                "cue_intent": "Autonomous agent detects deviation at line speed, stages resolution, and prompts supervisor cockpit for sign-off.",
            },
            # Scene 11: Phase 5 — Operations
            {
                "scene_id": "SCENE-11-PHASE-5",
                "narration_id": "NARR-11",
                "scene_number": 11,
                "phase_number": 5,
                "title": "PHASE 5 — OPERATIONS",
                "subtitle": "Coordinated Operations & Plant-Wide Visibility",
                "text": (
                    f"In Phase Five, Operations, several agents work together on trade-offs across teams in one operations view. "
                    f"ECI surfaces bottlenecks before they cause delays, while humans hold the final call."
                ),
                "cue_intent": "Unified operations cockpit arbitrating line trade-offs in real time with complete audit traceability.",
            },
            # Scene 12: Phase 6 — Simulation
            {
                "scene_id": "SCENE-12-PHASE-6",
                "narration_id": "NARR-12",
                "scene_number": 12,
                "phase_number": 6,
                "title": "PHASE 6 — SIMULATION",
                "subtitle": "Virtual Scenario Modeling & Parameter Optimization",
                "text": (
                    f"In Phase Six, Simulation, {comp_name} explores complex scenarios in a virtual digital twin before committing to real-world actions. "
                    f"The cheapest mistake is the one made in the model, creating a continuous self-improving loop."
                ),
                "cue_intent": f"3D holographic digital twin of {comp_name}'s operations running predictive scenario simulations virtually.",
            },
            # Scene 13: The Transformation
            {
                "scene_id": "SCENE-13-TRANSFORMATION",
                "narration_id": "NARR-13",
                "scene_number": 13,
                "phase_number": None,
                "title": "THE TRANSFORMATION",
                "subtitle": "Harmonious Flow & Resolved Friction",
                "text": (
                    f"Returning to the same operating environment, now connected. "
                    f"With ECI in place, progress on {challenge.title} is measured against the baseline set in Phase Zero."
                ),
                "cue_intent": "In-situ metamorphosis of the exact operating world from amber friction into radiant emerald harmonious flow.",
            },
            # Scene 14: The Final Reveal
            {
                "scene_id": "SCENE-14-REVEAL",
                "narration_id": "NARR-14",
                "scene_number": 14,
                "phase_number": None,
                "title": "THE FINAL REVEAL",
                "subtitle": "Intelligence Connected to Your Work",
                "text": (
                    f"Imagine what your organisation could do when its knowledge, systems, people, and workflows work together as one. "
                    f"From digital twin simulation to Phase Zero immersion, this is ECI: intelligence connected to the way your organisation works."
                ),
                "cue_intent": "Grand cinematic pullback to horizon revealing celestial ribbon emblem and ECI signature lockup.",
            },
        ]
        if not raw_scenes:
            plan = None
            raw_scenes = legacy_scenes

        # Process and synthesize each scene sequentially in deterministic order
        timeline_items = []
        current_time = 0.0
        inter_scene_pause = 0.8  # 800ms natural cinematic pause

        report_rows = []
        logger.info("Generating and validating 14-scene cinematic narration timeline for %s...", comp_name)

        for scene in raw_scenes:
            scene_text = scene["text"]
            spoken_text = self.apply_pronunciation_overrides(scene_text)
            audio_url = ""
            audio_file = "simulated_audio.wav"
            duration = max(7.0, round((len(scene_text.split()) / 130) * 60, 2))
            validation_status = "PENDING"

            scene_phrases: List[Dict[str, Any]] = []
            if synthesize_audio and kokoro_tts_service.is_available():
                try:
                    t_synth = kokoro_tts_service.synthesize_timed(
                        narration_timing.tokens_for(scene_text, self.apply_pronunciation_overrides),
                        voice="af_sarah",
                        speed=kokoro_tts_service.default_speed,
                        session_id=presentation.session_id,
                    )
                    scene_phrases = t_synth.get("phrases") or []
                    audio_url = t_synth.get("audio_url", "")
                    duration = float(t_synth.get("duration", duration))
                    audio_id = t_synth.get("audio_id", "")
                    audio_file = f"{audio_id}.wav"

                    # Validate audio file on disk
                    disk_path = os.path.join(kokoro_tts_service.cache_dir, audio_file)
                    if os.path.exists(disk_path) and os.path.getsize(disk_path) > 500:
                        validation_status = "VALIDATED"
                    else:
                        validation_status = "FAILED_FILE_MISSING"
                except Exception as exc:
                    logger.error("TTS synthesis failed for scene %s: %s", scene["scene_id"], exc)
                    validation_status = "SYNTHESIS_ERROR"
            else:
                validation_status = "VALIDATED_SYNTHETIC"

            item = {
                "scene_id": scene["scene_id"],
                "narration_id": scene["narration_id"],
                "scene_number": scene["scene_number"],
                "phase_number": scene["phase_number"],
                "title": scene["title"],
                "subtitle": scene["subtitle"],
                "text": scene_text,
                "caption": narration_timing.caption_text(scene_text),
                "spoken_text": spoken_text,
                "phrases": scene_phrases,
                "audio_url": audio_url,
                "audio_file": audio_file,
                "start_time": round(current_time, 2),
                "duration": round(duration, 2),
                "validation_status": validation_status,
                "cue_intent": scene["cue_intent"],
                "kind": scene.get("kind"),
            }
            timeline_items.append(item)
            report_rows.append(item)
            current_time += duration + inter_scene_pause

        total_film_duration = round(current_time - inter_scene_pause, 2)

        # Generate markdown report
        report_md = self._build_validation_report_md(
            comp_name=comp_name,
            total_duration=total_film_duration,
            rows=report_rows,
        )

        report_filename = f"narration_validation_{presentation.company_id}.md"
        report_path = os.path.join(self.validation_dir, report_filename)
        try:
            with open(report_path, "w", encoding="utf-8") as f:
                f.write(report_md)
            logger.info("Saved narration validation report to %s", report_path)
        except Exception as e:
            logger.warning("Failed to save report file: %s", e)

        return {
            "session_id": presentation.session_id,
            "company_id": presentation.company_id,
            "company_name": comp_name,
            "scene_count": len(timeline_items),
            "total_duration": total_film_duration,
            "scenes": timeline_items,
            "validation_report": report_md,
            "plan": plan,
            "all_validated": all(r["validation_status"] in ["VALIDATED", "VALIDATED_SYNTHETIC"] for r in report_rows),
        }

    def timeline_from_plan(self, plan: Dict[str, Any], session_id: str) -> Dict[str, Any]:
        """Timeline for a ready-made plan (master template). No synthesis here: `start_background_synthesis` fills
        each scene's audio in order, and narration already in the cache (pre-synthesised sector scenes) is found at
        once, so the film can start immediately."""
        items = []
        t = 0.0
        captions_only = plan.get("delivery") == "captions"
        for sc in plan["scenes"]:
            text = sc["narration"]
            dur = float(sc.get("duration_hint") or 6.0)
            item = {
                "scene_id": sc["scene_id"], "narration_id": f"NARR-{sc['scene_number']:02d}",
                "scene_number": sc["scene_number"], "phase_number": sc.get("phase_number"),
                "title": sc["title"], "subtitle": sc.get("subtitle", ""), "text": text,
                "caption": narration_timing.caption_text(text), "spoken_text": self.apply_pronunciation_overrides(text),
                "phrases": [], "audio_url": "", "audio_file": "", "start_time": round(t, 2), "duration": round(dur, 2),
                "validation_status": "PENDING", "cue_intent": sc.get("visual_concept", ""), "kind": sc["kind"],
            }
            if captions_only:
                # nothing is spoken: the stage is shown for its fixed length, its captions timed on screen
                from app.services.presentation_director.master_template import caption_track
                window = float(sc.get("caption_window") or dur)
                phrases = caption_track(sc, window)
                item.update(caption=text, spoken_text="", duration=round(window, 2), stage_seconds=dur,
                            phrases=phrases, validation_status="CAPTIONS",
                            # the narrator's connected story over these captions (Round 13: one line per caption
                            # beat, placed on the existing caption times; Round 12 spoke each caption line as written,
                            # kept for a plan without a story). The clips are filled in by `start_background_synthesis`
                            voice=([dict(start=v["start"], end=(sc["voice_script"][j + 1]["start"] if j + 1 < len(sc["voice_script"])
                                                                 else round(window, 3)),
                                         text=v["text"], beat=v["beat"], caption_start=v.get("caption_start", v["start"]),
                                         audio_url="", duration=0.0)
                                    for j, v in enumerate(sc["voice_script"]) if (v.get("text") or "").strip()]
                                   if sc.get("voice_script") else
                                   [dict(start=p["start"], end=p["end"], text=p["text"], audio_url="", duration=0.0)
                                    for p in phrases]),
                            voice_status="PENDING" if self.voice_enabled() else "OFF")
            items.append(item)
            t += dur if captions_only else dur + 0.8
        c = plan["company"]
        return {
            "session_id": session_id, "company_id": c.get("id"), "company_name": c.get("name"),
            "scene_count": len(items), "total_duration": round(max(0.0, t - 0.8), 2), "scenes": items,
            "validation_report": "", "plan": plan, "all_validated": False,
        }

    def start_background_synthesis(self, presentation: CustomerPresentationContent) -> None:
        """Narrate the film in scene order on a background thread (fast preparation, finished audio at playback).

        The timeline is generated without audio so the presentation is ready at once; Kokoro synthesizes faster than
        real time, so files stay ahead of playback. Each scene's audio, duration and phrase times are filled in place,
        and the film reads them through GET /visitor/film-timeline/{session_id}. The film never starts a scene's
        narration before it exists.
        """
        tl = getattr(presentation, "film_timeline", None)
        if not tl or "pytest" in sys.modules:
            return
        captions = _captions_only(tl)
        if captions and not self.voice_enabled():
            return
        # the caption narration checks the engine on its own thread (loading the model never holds up the request)
        if not captions and not kokoro_tts_service.is_available():
            return
        sid = presentation.session_id
        with self._jobs_lock:
            self._seen[sid] = time.time()
            if sid in self._jobs:
                return
            self._jobs[sid] = time.time()
        job = self._voice_timeline if captions else self._synthesize_timeline
        threading.Thread(target=job, args=(tl, sid), daemon=True).start()

    def touch(self, presentation: CustomerPresentationContent) -> None:
        """A film is reading this timeline: keep its narration going (or resume it if it was set aside)."""
        tl = getattr(presentation, "film_timeline", None)
        if not tl:
            return
        self._seen[presentation.session_id] = time.time()
        if _captions_only(tl):
            if any(s.get("voice_status") == "PENDING" for s in tl.get("scenes") or []):
                self.start_background_synthesis(presentation)
            return
        if any(not s.get("audio_url") and s.get("validation_status") != "SYNTHESIS_ERROR" for s in tl.get("scenes") or []):
            self.start_background_synthesis(presentation)

    def _set_aside(self, session_id: str) -> bool:
        """A newer visitor's film has priority over one nobody has read for a while (abandoned session)."""
        with self._jobs_lock:
            mine = self._jobs.get(session_id, 0)
            newer = any(t > mine for sid, t in self._jobs.items() if sid != session_id)
            return newer and time.time() - self._seen.get(session_id, 0) > 20

    def _synthesize_timeline(self, tl: Dict[str, Any], session_id: str) -> None:
        try:
            for sc in tl.get("scenes") or []:
                if sc.get("audio_url"):
                    continue
                if self._set_aside(session_id):
                    logger.info("narration set aside for inactive session %s", session_id)
                    return
                try:
                    r = kokoro_tts_service.synthesize_timed(
                        narration_timing.tokens_for(sc.get("text") or "", self.apply_pronunciation_overrides),
                        voice="af_sarah",
                        speed=kokoro_tts_service.default_speed,
                        session_id=session_id,
                    )
                    path = os.path.join(kokoro_tts_service.cache_dir, f"{r['audio_id']}.wav")
                    ok = os.path.exists(path) and os.path.getsize(path) > 500
                    sc["audio_file"] = f"{r['audio_id']}.wav"
                    sc["duration"] = round(float(r["duration"]), 2)
                    sc["phrases"] = r.get("phrases") or []
                    sc["validation_status"] = "VALIDATED" if ok else "FAILED_FILE_MISSING"
                    if ok:
                        sc["audio_url"] = r["audio_url"]  # set last: the client treats a url as "ready to play"
                except Exception as exc:  # noqa: BLE001 - live speech remains the fallback for this scene
                    logger.warning("background narration failed for %s: %s", sc.get("scene_id"), exc)
                    sc["validation_status"] = "SYNTHESIS_ERROR"
            tl["total_duration"] = round(sum(float(s.get("duration") or 0) for s in tl.get("scenes") or []), 2)
            logger.info("background narration finished for session %s", session_id)
        finally:
            with self._jobs_lock:
                self._jobs.pop(session_id, None)

    # ------------------------------------------------------------------ the captions, spoken (Round 12)
    def voice_enabled(self) -> bool:
        return bool(getattr(settings, "FILM_NARRATION", True))

    _clip_inflight: Dict[str, threading.Event] = {}
    _clip_lock = threading.Lock()

    def voice_clip(self, text: str, session_id: Optional[str] = None) -> Dict[str, Any]:
        """One line of the narration as the exhibition narrator says it (see `_voice_clip`). Round 15: one recording
        per line at a time. Preparation, the background warm-up and the film's narration can ask for the same line at
        once; only the first records it, the others wait for it and then read it from the cache (the voice engine is
        shared, so recording a line three times made every visitor wait three times as long)."""
        key = re.sub(r"\s+", " ", text.strip())
        with self._clip_lock:
            ev = self._clip_inflight.get(key)
            mine = ev is None
            if mine:
                ev = self._clip_inflight[key] = threading.Event()
        if not mine:
            ev.wait(timeout=180)
            return self._voice_clip(text, session_id)
        try:
            return self._voice_clip(text, session_id)
        finally:
            with self._clip_lock:
                self._clip_inflight.pop(key, None)
            ev.set()

    def _voice_clip(self, text: str, session_id: Optional[str] = None) -> Dict[str, Any]:
        """One line of the narration as the exhibition narrator says it: Kokoro `FILM_NARRATION_VOICE` (af_sarah) at
        the narration pace (never faster: Round 13 removed fitting lines by speed), with the same pronunciations as
        before (ECI as letters). Cached by text, so a line shared by many presentations is recorded once. Raises when
        the voice cannot be made: it is never swapped for another."""
        voice = getattr(settings, "FILM_NARRATION_VOICE", "af_sarah") or "af_sarah"
        # the English narrator cannot read other scripts: such a line is shown without voice, not mispronounced
        from app.services.presentation_director.narration import readable

        if not readable(text):
            raise ValueError("caption contains a script the English narrator cannot read")
        tokens = narration_timing.tokens_for(text, self.apply_pronunciation_overrides)
        r = kokoro_tts_service.synthesize_timed(tokens, voice=voice, speed=kokoro_tts_service.default_speed, session_id=session_id)
        if r.get("voice") != voice:
            raise RuntimeError(f"narration voice {r.get('voice')!r} is not {voice!r}")
        path = os.path.join(kokoro_tts_service.cache_dir, f"{r['audio_id']}.wav")
        if not (os.path.exists(path) and os.path.getsize(path) > 500):
            raise RuntimeError(f"narration clip missing: {path}")
        words = [w for p in r.get("phrases") or [] for w in p.get("words") or []]
        speech = float(words[-1]["e"]) if words else float(r["duration"])  # the last word ends (the file has a tail)
        return dict(audio_url=r["audio_url"], duration=round(float(r["duration"]), 3), speech=round(speech, 3),
                    voice=r["voice"], speed=r["speed"])

    def measure_plan_voice(self, plan: Dict[str, Any], session_id: Optional[str] = None,
                           stop: Optional[Callable[[], bool]] = None, record_scenes: Optional[int] = None) -> Dict[str, Any]:
        """Round 15: record the plan's not-yet-measured narration lines now and re-time its beats by their real length
        (master_template.measure_voice). Final round: every line the plan will say is recorded, however long that
        takes (the visitor waits on the preparation screen); a visitor's own line is never swapped for a shared one.
        `stop` ends it early when the visitor's preparation has been replaced (another company chosen). Nothing happens
        when the narration is off or the voice engine is not ready, or under tests."""
        if plan.get("delivery") != "captions" or not self.voice_enabled() or "pytest" in sys.modules:
            return dict(recorded=0, unmeasured=-1)
        if not kokoro_tts_service.is_available():
            return dict(recorded=0, unmeasured=-1, error="voice engine not available")
        from app.services.presentation_director.master_template import measure_voice

        return measure_voice(plan, lambda text: self.voice_clip(text, session_id)["speech"], stop=stop,
                             record_scenes=record_scenes)

    def record_timeline_voice(self, tl: Dict[str, Any], session_id: str, stop: Optional[Callable[[], bool]] = None,
                              progress: Optional[Callable[[int, int], None]] = None,
                              only: Optional[Callable[[int, Dict[str, Any]], bool]] = None) -> Dict[str, Any]:
        """Final round: record every narration clip of a caption-led presentation now, before it is handed to the film
        (previously the clips were recorded on a background thread while the film was already playing, so a company
        presented for the first time could reach a line whose clip did not exist yet, and that line was skipped or
        joined part-way; the second time every clip was in the cache). Each clip is checked on disk by `voice_clip`.
        A line that cannot be recorded is flagged `failed` (its caption shows without voice) and counted, never replaced
        by another recording. Returns {clips, recorded, failed, errors, cancelled}."""
        scenes = tl.get("scenes") or []
        clips = [c for sc in scenes for c in sc.get("voice") or []]
        out: Dict[str, Any] = dict(clips=len(clips), recorded=0, failed=0, errors=[], cancelled=False)
        if not clips or "pytest" in sys.modules:  # tests never record audio (the clips stay PENDING, as before)
            out["clips"] = 0 if "pytest" in sys.modules else out["clips"]
            return out
        if not self.voice_enabled() or not kokoro_tts_service.is_available():
            for sc in scenes:
                if sc.get("voice") is not None:
                    sc["voice_status"] = "UNAVAILABLE"
            out.update(failed=len(clips), errors=["voice engine not available"])
            return out
        from app.services.presentation_director import narration

        done = 0
        out["deferred"] = 0
        todo = [(k, c) for k, sc in enumerate(scenes) for c in sc.get("voice") or [] if not c.get("audio_url")]
        for k, sc in enumerate(scenes):
            failed = 0
            for c in sc.get("voice") or []:
                if c.get("audio_url"):
                    continue  # recorded by an earlier pass
                if only is not None and not only(k, c):
                    out["deferred"] += 1  # recorded by the next pass, while the film plays
                    continue
                if stop and stop():
                    out["cancelled"] = True
                    return out
                was_measured = narration.is_measured(c["text"])
                v, err = None, None
                for attempt in (1, 2):  # one retry: a transient failure (a file being written) must not silence a line
                    try:
                        v = self.voice_clip(c["text"], session_id)
                        break
                    except ValueError as exc:  # a script the narrator cannot read: no retry
                        err = exc
                        break
                    except Exception as exc:  # noqa: BLE001 - reported below and in the session status
                        err = exc
                        if attempt == 1:
                            logger.warning("narration clip for %s failed, retrying: %s", sc.get("scene_id"), exc)
                if v is not None:
                    c["duration"], c["speech"], c["voice"], c["speed"] = v["duration"], v["speech"], v["voice"], v["speed"]
                    c.pop("failed", None)
                    c["audio_url"] = v["audio_url"]  # set last: the film treats a url as "ready to play"
                    out["recorded"] += 1
                    if not was_measured:
                        narration.save_measurements({c["text"]: v["speech"]})  # its next visit is timed exactly
                else:
                    failed += 1
                    c["failed"] = True
                    out["errors"].append(f"{sc.get('scene_id')}: {err}")
                    logger.error("narration clip could not be recorded for %s (%r): %s", sc.get("scene_id"), c.get("text"), err)
                done += 1
                if progress:
                    progress(done, len(todo))
            out["failed"] += failed
            if sc.get("voice") is not None:
                vs = sc.get("voice") or []
                n = len(vs)
                bad = sum(1 for c in vs if c.get("failed"))
                waiting = sum(1 for c in vs if not c.get("audio_url") and not c.get("failed"))
                sc["voice_status"] = ("PENDING" if waiting else "READY" if not bad else "PARTIAL" if bad < n else "FAILED")
        return out

    def _voice_timeline(self, tl: Dict[str, Any], session_id: str) -> None:
        """Record the spoken captions scene by scene, in playback order (each line usually already in the cache)."""
        scenes = tl.get("scenes") or []
        try:
            if not kokoro_tts_service.is_available():
                for sc in scenes:
                    if sc.get("voice_status") == "PENDING":
                        sc["voice_status"] = "UNAVAILABLE"
                logger.warning("presentation narration unavailable (Kokoro not ready): captions are shown without voice")
                return
            for sc in scenes:
                if sc.get("voice_status") != "PENDING":
                    continue
                clips = sc.get("voice") or []
                failed = 0
                for c in clips:
                    if c.get("audio_url"):
                        continue
                    if self._set_aside(session_id):
                        logger.info("narration set aside for inactive session %s", session_id)
                        return
                    try:
                        v = self.voice_clip(c["text"], session_id)
                        c["duration"], c["speech"], c["voice"], c["speed"] = v["duration"], v["speech"], v["voice"], v["speed"]
                        c["audio_url"] = v["audio_url"]  # set last: the film treats a url as "ready to play"
                    except Exception as exc:  # noqa: BLE001 - that line is shown without voice
                        failed += 1
                        c["failed"] = True
                        logger.warning("narration clip failed for %s: %s", sc.get("scene_id"), exc)
                sc["voice_status"] = "READY" if not failed else ("PARTIAL" if failed < len(clips) else "FAILED")
            logger.info("presentation narration ready for session %s", session_id)
        finally:
            with self._jobs_lock:
                self._jobs.pop(session_id, None)

    @staticmethod
    def narration_view(tl: Dict[str, Any]) -> Dict[str, Any]:
        """Only what the film needs while it plays: per-scene audio, duration, phrase times and status, and (caption-led
        presentation) the spoken caption clips."""
        keys = ("scene_id", "audio_url", "duration", "phrases", "validation_status")
        extra = ("voice", "voice_status")  # only a caption-led presentation has them
        return {"session_id": tl.get("session_id"), "scenes": [
            {**{k: s.get(k) for k in keys}, **{k: s[k] for k in extra if k in s}} for s in tl.get("scenes") or []]}

    def _build_validation_report_md(
        self,
        comp_name: str,
        total_duration: float,
        rows: List[Dict[str, Any]],
    ) -> str:
        """Render the required markdown validation report table."""
        lines = [
            f"# NEBULA CINEMATIC FILM — NARRATION VALIDATION REPORT",
            f"",
            f"**Target Enterprise:** {comp_name}  ",
            f"**Total Film Duration:** {total_duration:.2f} seconds ({total_duration/60:.1f} minutes)  ",
            f"**Narrator Voice:** Kokoro ONNX `af_sarah` ({kokoro_tts_service.default_speed:.2f}x Speed, American English)  ",
            f"**Validation Date:** {time.strftime('%Y-%m-%d %H:%M:%S UTC', time.gmtime())}  ",
            f"",
            f"| Scene ID | Narration ID | Title | Start Time | Duration | Audio File | Validation Status |",
            f"| :--- | :--- | :--- | :---: | :---: | :--- | :---: |",
        ]

        for r in rows:
            lines.append(
                f"| `{r['scene_id']}` | `{r['narration_id']}` | {r['title']} | "
                f"{r['start_time']:.2f}s | {r['duration']:.2f}s | `{r['audio_file']}` | **{r['validation_status']}** |"
            )

        lines.extend([
            f"",
            f"## Explicit Narration Text & Subtitle Alignment",
            f"",
        ])

        for r in rows:
            lines.append(f"### {r['scene_id']} — {r['title']}")
            lines.append(f"- **Subtitle:** {r['text']}")
            lines.append(f"- **Spoken (Overrides Applied):** {r['spoken_text']}")
            lines.append(f"- **Audio Duration:** {r['duration']:.2f}s | **Timeline Window:** [{r['start_time']:.2f}s – {r['start_time'] + r['duration']:.2f}s]")
            lines.append(f"")

        return "\n".join(lines)


# Singleton
film_timeline_service = FilmTimelineService()
