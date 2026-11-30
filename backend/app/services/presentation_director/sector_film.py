"""Cinematic film for a whole industry (Explore Industries).

Every sentence comes from the official NEBULA site (nebula_site.py: the sector's own intro, solution areas, audiences and
the four delivery steps). Nothing is stated about any company and no figures are used.
"""
from __future__ import annotations

import re
import threading
from typing import Any, Dict, List, Optional

from app.core.logging import get_logger
from app.services import narration_timing
from . import nebula_site
from .worlds import WORLD_DIRECTION, variant_seed

logger = get_logger("services.sector_film")

SECTOR_WORLD = {
    "manufacturing": "machining", "it-saas": "software", "healthcare": "healthcare", "agri": "agri", "logistics": "logistics",
    "hospitality": "hospitality", "agencies": "agency", "education": "education", "marketing": "agency", "other": "enterprise",
}
_LOCK = threading.Lock()
_FILMS: Dict[str, Dict[str, Any]] = {}


def _sentences(text: str) -> List[str]:
    return [s.strip() for s in re.findall(r"[^.!?]+[.!?]", text or "") if s.strip()]


def sector_plan(domain: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """domain: {id, name, short} as listed by GET /visitor/domains"""
    did = domain["id"]
    if did not in SECTOR_WORLD:
        return None
    world = SECTOR_WORLD[did]
    d = WORLD_DIRECTION[world]
    site = nebula_site.sector(did) or {}
    name = domain.get("name") or site.get("name") or did
    intro = _sentences(site.get("nebula_intro") or (nebula_site.sector("other") or {}).get("nebula_intro") or "")
    solutions = [dict(title=x["title"], description=x["description"]) for x in (site.get("solutions") or [])[:5]]
    audiences = list(site.get("audiences") or [])[:4]
    steps = nebula_site.delivery_steps()
    name_said = re.sub(r"\s*&\s*", " and ", name)

    def scene(kind: str, title: str, narration: str, payload: Dict[str, Any], evidence: str, move: str, cues: List[Dict[str, Any]], subtitle: str = "") -> Dict[str, Any]:
        return dict(kind=kind, act="Industries", title=title, subtitle=subtitle, narration=narration, payload=payload, evidence_level=evidence,
                    camera=dict(move=move, intensity=0.5), transition_out=dict(type="dissolve", duration=0.9), cues=cues,
                    purpose="", narrative="", visual_concept="", composition="", elements=[], animation="", typography={},
                    industry_context=d["label"], duration_hint=max(6, len(narration.split()) / 2.6))

    scenes = [scene("sector_open", name, f"{name_said}. {intro[0] if intro else domain.get('short') or ''}",
                    dict(name=name, short=domain.get("short") or "", audiences=audiences), "INDUSTRY_CONTEXT", "push_in",
                    [dict(at=0.02, type="riser"), dict(at=0.22, type="impact")])]
    if len(intro) > 1:
        scenes.append(scene("sector_people", "People first", " ".join(intro[1:3]), dict(line=intro[1]), "NEBULA_SERVICES", "track_right",
                            [dict(at=0.05, type="swell")]))
    if solutions:
        said = " ".join(f"{re.sub(r' *& *', ' and ', x['title'])}: {x['description'][0].lower() + x['description'][1:] if x['description'][1:2].islower() else x['description']}" for x in solutions)
        scenes.append(scene("sector_solutions", "What NEBULA builds with your team", f"What we can build with your team. {said}",
                            dict(solutions=solutions), "NEBULA_SERVICES", "crane_down", [dict(at=0.04, type="whoosh")]))
    if steps:
        scenes.append(scene("sector_delivery", "Four steps, built to last",
                            "We discover it together, lay the foundation, build it with your team, and your team owns it.",
                            dict(steps=steps), "NEBULA_SERVICES", "push_in", [dict(at=0.1, type="swell")]))
    scenes.append(scene("sector_close", "Nebula KnowLab", f"Nebula KnowLab. {nebula_site.first_step_line()}",
                        dict(line=nebula_site.first_step_line(), name=name), "NEBULA_SERVICES", "pull_back", [dict(at=0.05, type="reveal")]))
    for i, s in enumerate(scenes):
        s.update(scene_id=f"SECTOR-{did}-{i + 1}", scene_number=i + 1)
    return dict(
        version="sector-1",
        company=dict(id=f"sector:{did}", name=name, data_level="rich", identity_verified=True, industry_label=d["label"],
                     sub_industry=" ".join(audiences), logo_url=None),
        direction=dict(world=world, world_label=d["label"], reveal_style=d["reveal"], signature_transition="dissolve", music_mood=d["mood"],
                       grade=d["grade"], motifs=d["motifs"], seed=variant_seed(did)),
        scenes=scenes, total_duration_hint=sum(s["duration_hint"] for s in scenes),
    )


def sector_film(domain: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Plan plus narration files and word times (synthesised once, then cached on disk)."""
    from app.services.film_timeline_service import film_timeline_service as fts
    from app.services.kokoro_tts_service import kokoro_tts_service as tts

    did = domain["id"]
    with _LOCK:
        if did in _FILMS:
            return _FILMS[did]
        plan = sector_plan(domain)
        if not plan:
            return None
        items, complete = [], True
        for s in plan["scenes"]:
            item = dict(scene_number=s["scene_number"], scene_id=s["scene_id"], title=s["title"], subtitle=s["subtitle"], text=s["narration"],
                        spoken_text=fts.apply_pronunciation_overrides(s["narration"]), caption=narration_timing.caption_text(s["narration"]),
                        duration=s["duration_hint"], audio_url=None, phrases=[])
            try:
                r = tts.synthesize_timed(narration_timing.tokens_for(s["narration"], fts.apply_pronunciation_overrides))
                item.update(audio_url=r["audio_url"], duration=r["duration"], phrases=r.get("phrases") or [])
            except Exception as exc:  # noqa: BLE001 - the film then speaks live
                complete = False
                logger.warning("sector narration unavailable (%s): %s", s["scene_id"], exc)
            items.append(item)
        film = dict(domain_id=did, company_name=plan["company"]["name"], scene_count=len(items), scenes=items, plan=plan,
                    total_duration=round(sum(float(i["duration"]) for i in items), 2))
        if complete:
            _FILMS[did] = film
        return film
