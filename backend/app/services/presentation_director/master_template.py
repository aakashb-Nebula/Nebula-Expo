"""Master presentation template: one fixed six-stage film for every visitor, filled from the content library.

Stages (exactly six, always in this order; one continuous journey through gateways; captions and pictures only,
nothing is spoken):
  1 welcome_foundation  25 s  the visitor's company at its true evidence level (VERIFIED / CLASSIFIED / TENTATIVE /
                              UNKNOWN), NEBULA and ECI, then Phase 0 (define AI goals) + Phase 1 (digital foundation)
  2 knowledge_flow      32 s  Phase 2: create an enterprise knowledge layer
  3 phase3_assistant    32 s  Phase 3: deploy internal AI assistants
  4 phase4_agents       32 s  Phase 4: agentic workflows
  5 phase5_operations   32 s  Phase 5: the multi-agent centre
  6 simulation_finale   34 s  Phase 6: the factory AI layer, the whole journey and the closing lock-up
The phase content follows the reference presentation (Nebula_KnowLab_New_Ptn_.html, `REFERENCE`). The feedback form
opens after stage 6 (a separate screen, not a stage). `plan["followup"]` keeps the discovery content for later use.

The template is shared: one per sector / sub-sector (playbook). Only the company name, logo, verified description and
the classification shown in stage 1 (and the name on the closing lock-up) vary per company; every other caption and
picture is identical for all companies of the same sub-sector. No LLM is involved.
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import re
from typing import Any, Callable, Dict, List, Optional

from app.core.logging import get_logger
from app.services import sector_library as lib

from .facts import CompanyFacts, clean, first_sentence, phrase, possessive
from .lexicon import lex
from .worlds import WORLD_DIRECTION, variant_seed

logger = get_logger("services.master_template")

PLAN_VERSION = "master-2.0"  # six caption-led stages, no narration
PHASE_WORD = ["Zero", "One", "Two", "Three", "Four", "Five", "Six"]
PHASE_SHORT = ["Goals", "Foundation", "Knowledge", "Assistants", "Agents", "Operations", "Simulation"]
PHASE_KIND = ["phase0_immersion", "phase1_foundation", "phase2_knowledge", "phase3_assistant",
              "phase4_agents", "phase5_operations", "phase6_simulation"]
WORDS_PER_SECOND = 2.6  # Kokoro af_sarah at 1.15x, including sentence pauses
PHASE_WORDS = (35, 45)  # 15-20 s per phase at the measured Kokoro rate (2.31 words per second)
CONTACT = "contact@nebulaknowlab.com  ·  +91 82209 95005"
EVIDENCE_TEXT = {
    "VERIFIED": "Verified company information",
    "CLASSIFIED": "Verified classification · company details not available",
    "TENTATIVE": "Tentative classification · to confirm",
    "SECTOR_LEVEL": "Common industry challenge · not confirmed for your organisation",
    "ILLUSTRATIVE": "Illustrative example",
    "UNKNOWN": "Unknown · to be discovered together",
}


def lead_sentence(text: str, limit: int = 200) -> str:
    """First sentence, not cut at initials or abbreviations ("C.R.I. Pumps", "Pvt. Ltd.", "Dr. Rao")."""
    s = clean(text)
    for m in re.finditer(r"[.!?](?=\s+[A-Z]|$)", s):
        found = re.findall(r"[\w.]+$", s[: m.start()])
        w = found[0] if found else ""
        if m.group() == "." and (len(w.replace(".", "")) <= 1 or "." in w or w.lower() in _ABBR):
            continue  # "C.R.I." / "Pvt." / "Dr." do not end a sentence
        return clean(s[: m.end()], limit)
    return clean(s, limit)


_ABBR = {"ltd", "pvt", "co", "no", "st", "dr", "mr", "ms", "mrs", "vs", "inc", "corp", "est"}


def words(text: str) -> int:
    return len(re.findall(r"[\w']+", text or ""))


def duration_hint(text: str, floor: float = 6.0) -> float:
    return round(max(floor, words(text) / WORDS_PER_SECOND + 0.8), 1)


# ------------------------------------------------------------------ narration length: every scene 20-25 s
# Fitted on the 617 measured Kokoro recordings (af_sarah, default speed): letters, words, commas, sentence ends.
SCENE_SECONDS = (20.0, 25.0)
SCENE_TARGET = [24.0, 23.0, 23.5, 21.5, 23.0, 21.5, 24.0]  # 162 s in all, below three minutes
_FIT = (0.067, 0.0678, 0.0807, -0.3444, -2.8865)


def say(text: str) -> str:
    """The narration exactly as it is stored and synthesised (ECI read as letters)."""
    return re.sub(r"\bECI\b", "E C I", clean(text))


def estimate_seconds(text: str) -> float:
    a, b, c, d, e = _FIT
    return (a * len(re.sub(r"[^A-Za-z0-9]", "", text)) + b * words(text) + c * len(re.findall(r"[,;:]", text))
            + d * len(re.findall(r"[.!?](\s|$)", text)) + e)


def beats_of(narration: str, groups: List[tuple]) -> List[Dict[str, str]]:
    """The narration's beats in order: for each sentence group (id, options), the option actually spoken and its first
    words (`cue`), so the film can start each visual event when the narrator reaches that sentence."""
    out: List[Dict[str, str]] = []
    pos = 0
    for gid, options in groups:
        for opt in sorted((o for o in options if o), key=len, reverse=True):
            said = say(opt)
            i = narration.find(said, pos)
            if i >= 0:
                # "E C I" (spelled out for the voice) is one word here, so a cue never ends inside it ("..., E C"),
                # which would not match the recording's "ECI" and leave the beat on an estimated time
                out.append(dict(id=gid, cue=" ".join(re.findall(r"E C I\b|\S+", said)[:7]), text=said))
                pos = i + len(said)
                break
    return out


def fit(candidates: List[str], target: float) -> str:
    """Choose the wording whose spoken length lies within 20-25 s and nearest the scene's target. Candidates come in
    order of preference (richest first). A recorded clip's measured length overrides the estimate, so a wording that
    turned out too long or short is replaced by the next one at the following preparation round."""
    lo, hi = SCENE_SECONDS
    best, best_score = "", 1e9
    for i, raw in enumerate(dict.fromkeys(say(c) for c in candidates if c)):
        hit = _MEASURED.get(narration_key(raw)) if _measured() else None
        sec = hit or estimate_seconds(raw)
        margin = 0.0 if hit else 0.9  # an estimate must sit well inside the window
        inside = lo + margin <= sec <= hi - margin
        score = abs(sec - target) + 0.6 * i + (0 if inside else 100 + abs(sec - target) * 10)
        if score < best_score:
            best, best_score = raw, score
    return best


def lc(s: str) -> str:
    w = (s or "").split(" ", 1)[0]
    if w == "A":
        return "a" + s[1:]
    if not s or w.isupper() or w in ("ECI", "NEBULA") or (len(w) > 1 and w[1:].lower() != w[1:]):
        return s or ""
    return s[0].lower() + s[1:]


def sentence(s: str) -> str:
    s = clean(s).rstrip(" .;:,")
    return (s[0].upper() + s[1:] + ".") if s else ""


def spoken(s: str) -> str:
    """Text read aloud: '&' as 'and'."""
    s = re.sub(r"\s*&\s*", " and ", s or "")
    return re.sub(r"(?<=[A-Za-z])/(?=[A-Za-z])", " or ", s)


def spoken_list(items: List[str]) -> str:
    xs = [x for x in items if x]
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " and " + xs[-1] if xs else ""


# ------------------------------------------------------------------ the visitor's company, at its evidence level

def company_case(row: Optional[Dict[str, Any]], facts: Optional[CompanyFacts], listed: bool) -> str:
    """A: verified company information; B: known name (listed or classified) without verified details;
    C: not found, or the visitor chose the sector themselves.
    A company the classification marks TENTATIVE or UNKNOWN (Section C) is never presented with company details,
    whatever the stored records say: its identity is not confirmed, so those records may describe someone else."""
    if (row or {}).get("status") in ("TENTATIVE", "UNKNOWN") or (row or {}).get("identity_check"):
        return "B"
    if facts and facts.identity_verified and (facts.overview or facts.products):
        return "A"
    if listed or row:
        return "B"
    return "C"


def build_master_plan(
    company: Dict[str, Any],
    sector_id: Optional[str] = None,
    sub_key: Optional[str] = None,
    facts: Optional[CompanyFacts] = None,
    row: Optional[Dict[str, Any]] = None,
    chosen_by_visitor: bool = False,
) -> Dict[str, Any]:
    """company: {id, name, legal_name?, logo_url?, listed: bool}. sector_id/sub_key override the classification
    when the visitor chose them (Case C) or corrected them."""
    name = clean(company.get("name") or "")
    listed = bool(company.get("listed"))
    row = row if row is not None else lib.classify(name, company.get("legal_name"))
    if not sector_id:
        sector_id = (row or {}).get("sector_id") or lib.GENERAL
        sub_key = sub_key or (row or {}).get("subsector")
    sub_key = sub_key or lib.default_subsector(sector_id)
    S = lib.sector(sector_id)
    sector_id = S["id"]
    sub = lib.subsector(sector_id, sub_key)
    case = "C" if chosen_by_visitor and not listed and not row else company_case(row, facts, listed)
    identity_check = (row or {}).get("identity_check")
    if identity_check:
        case = "B"  # the name is known but who it refers to is not: nothing company-specific is shown
    if case == "A":
        cls_status = "VERIFIED"
    elif chosen_by_visitor:
        cls_status = "SECTOR_LEVEL" if sector_id != lib.GENERAL else "UNKNOWN"
    else:
        cls_status = (row or {}).get("status") or "UNKNOWN"
    world = (sub or {}).get("world") or S.get("world") or "enterprise"
    if world not in WORLD_DIRECTION:
        world = "enterprise"
    # a sector that only shares an industrial world's look (a testing lab, an equipment trader) does not get its shop-floor
    # vocabulary (engineering drawings, CNC programs): its records come from its playbook, else the neutral lexicon
    L = lex(world) if world not in INDUSTRIAL_WORLDS or S["id"] in PRODUCTION_SECTORS else lex("enterprise")
    wd = WORLD_DIRECTION[world]
    show_name = name if case != "C" or name else ""
    corpus = facts.corpus() if (facts and case == "A") else ""
    pains = lib.ranked_pain_points(sector_id, sub_key, corpus, 3)

    ctx = dict(chosen=chosen_by_visitor or (bool(sector_id) and row is None and case != "A"), name=show_name, case=case, cls_status=cls_status, S=S, sub=sub, L=L, world=world, wd=wd, facts=facts,
               row=row, identity_check=identity_check, pains=pains, logo=company.get("logo_url") if case != "C" else None)
    ctx["titles"] = stage_titles(ctx)
    ctx["pbs"] = lib.playbooks_for(sector_id, sub_key if sub else None, name if case != "C" else "")
    # exactly six stages: welcome + Phase 0 + Phase 1, then Phases 2, 3, 4, 5 and 6 (the feedback form follows the film)
    scenes: List[Dict[str, Any]] = [_welcome_foundation(ctx), _knowledge(ctx), _assist(ctx), _agents(ctx),
                                    _operations(ctx), _finale(ctx)]

    _attach_statements(scenes, ctx)
    scenes = _split_stage_one(scenes)
    for i, s in enumerate(scenes):
        s["scene_number"] = i + 1
        s["scene_id"] = f"S{i + 1:02d}-{s['kind'].upper().replace('_', '-')}"
        s["duration_hint"] = STAGE_SECONDS[i]
        s["caption_window"] = caption_window(i, len(scenes))
        s.setdefault("typography", {})
        for k in ("purpose", "narrative", "visual_concept", "composition", "animation"):
            s.setdefault(k, "")
        s.setdefault("elements", [])
        s.setdefault("industry_context", wd["label"])
        # the story the narrator tells over this stage (Round 14: the narration leads, the captions follow it)
        s["voice_script"] = voice_script(s, show_name)
    _transitions(scenes, wd["transition"])

    sector_name = S["name"]
    plan = {
        "version": PLAN_VERSION,
        "template": "master",
        # captions and pictures only: nothing in the presentation is spoken (voice identification is separate)
        "delivery": "captions",
        "company": {
            "id": company.get("id") or "", "name": show_name or "Your organisation", "legal_name": company.get("legal_name") or "",
            "case": case, "classification_status": cls_status, "identity_check": identity_check,
            "data_level": "rich" if case == "A" else ("limited" if case == "B" else "none"),
            "identity_verified": case == "A",
            "industry_label": sector_name, "sub_industry": (sub or {}).get("name") or "",
            "sector_id": sector_id, "subsector": sub_key,
            "logo_url": ctx["logo"],
            "playbook": (ctx["pbs"] or [{}])[0].get("id"), "playbook_match": (ctx["pbs"] or [{}])[0].get("match"),
        },
        "direction": {
            "world": world, "world_label": wd["label"], "world_source": "sector_library",
            "reveal_style": wd["reveal"], "signature_transition": wd["transition"], "music_mood": wd["mood"],
            "grade": wd["grade"], "motifs": wd["motifs"], "seed": variant_seed(show_name or sector_id),
            "brand_colour_source": "logo" if ctx["logo"] else "world_grade",
            "hint": " ".join([sector_name, (sub or {}).get("name") or "", " ".join(S.get("footage_tags") or [])]),
            "prefer": list(S.get("footage_prefer") or []),
        },
        "scenes": scenes,
        "total_duration_hint": round(sum(s["duration_hint"] for s in scenes), 1),
        "followup": _followup(ctx),
    }
    return plan


# ------------------------------------------------------------------ the six stages (captions only, never spoken)

INDUSTRIAL_WORLDS = {"machining", "foundry", "fluid", "textile", "electrical", "mining"}
# mining keeps the reference's industrial content, with outcomes and systems that belong on a mine site
MINING_OUTCOMES = ["Self-optimising operations", "Near-zero unplanned downtime", "Real-time supply-chain visibility",
                   "Faster, better decisions", "Knowledge that stays"]
# The film's timing (configurable, app.core.config FILM_*_SECONDS; default 170 s): stage 1 is the 5 s welcome + 15 s
# Phase 0 + 15 s Phase 1 (35 s, on the laptop); stages 2-6 are 27 s each (one display PC each). The film conductor
# shows each stage for exactly this long; the feedback form opens when stage 6 ends.
from app.core.config import settings as _settings

OPENING_SECONDS = float(_settings.FILM_WELCOME_SECONDS)
PHASE0_SECONDS = float(_settings.FILM_PHASE0_SECONDS)
PHASE1_SECONDS = float(_settings.FILM_PHASE1_SECONDS)
# Round 14: seven independent screens. The laptop plays the Welcome and Phase 0 as one scene, PC1 plays Phase 1 as its
# own scene, PC2-PC6 play Phases 2-6 (about 180 s in all, approved by the owner)
STAGE_SECONDS = [OPENING_SECONDS + PHASE0_SECONDS, PHASE1_SECONDS] + [float(_settings.FILM_DISPLAY_PHASE_SECONDS)] * 5
FILM_SECONDS = round(sum(STAGE_SECONDS), 3)
STAGE_TITLES = ["Define AI Goals + Build the Digital Foundation", "Create an Enterprise Knowledge Layer",
                "Deploy Internal AI Assistants", "Agentic Workflows", "The Multi-Agent Centre", "The Factory AI Layer"]
# Phase 6 outside the factory: the official site's own phase title ("Simulation and optimisation") and line ("Model the
# organisation and test changes before making them."). The reference's "factory AI layer" belongs to manufacturing.
SIMULATION_TITLE = "Simulation & Optimisation"
SIMULATION_LINE = "Model the organisation and test changes before making them."
SIMULATION_LINE_SITE = "Model the operation and test changes before making them."
# Sectors whose work happens on a shop floor, plant or site: only these get the reference's machine and factory examples
# (a testing lab or an equipment trader shares a visual world with machining, not its maintenance agent or digital twin).
PRODUCTION_SECTORS = {"manufacturing", "mining", "energy-utilities"}
STAGE_KINDS = ["welcome_foundation", "phase1_foundation", "knowledge_flow", "phase3_assistant", "phase4_agents", "phase5_operations",
               "simulation_finale"]
# The film conductor's own timing (frontend filmConductor.ts leadOf / TAIL / FINAL_TAIL): picture before the first
# caption and rest after the last one. The captions fill the stage between them.
CUT_SECONDS = 1.0
FIRST_LEAD, LEAD, TAIL, FINAL_TAIL = 0.3, CUT_SECONDS * 0.8 + 0.05, 0.8, 1.5

# Nebula_KnowLab_New_Ptn_.html, "The path · Phase 0-6": the shared presentation content, word for word where shown.
REFERENCE: Dict[int, Dict[str, Any]] = {
    0: dict(title="Define AI goals.", line="Start with clear business outcomes — not technology.",
            question="What should this business become in five years?",
            outcomes=["Self-optimising factories", "Near-zero unplanned downtime", "Real-time supply-chain visibility",
                      "Faster product development", "Connected products — recurring revenue"],
            close="The objective is business value, not AI adoption."),
    1: dict(title="Build the digital foundation.", line="AI hates process chaos. First unify the data, then standardise the work.",
            sources=["SAP / ERP", "MES", "Quality", "Maintenance", "Excel", "Email", "Vendor portals", "Machine / IoT"],
            platform="Industrial data lake", ladder=["Simplify", "Standardize", "Digitize", "Automate", "Agentify"],
            close="A process that varies by person cannot be automated. Standardise first, then agentify."),
    2: dict(title="Create an enterprise knowledge layer.",
            line="Most company knowledge is trapped in documents. Free it — it becomes the brain for every future agent.",
            trapped=["SOPs", "Manuals", "Drawings", "Quality reports", "Engineering docs", "Vendor contracts",
                     "Audit reports", "Tribal knowledge"],
            results=["Every document indexed", "Every machine connected", "Every process linked", "Answers become traceable"],
            close="This becomes the brain for every agent that follows."),
    3: dict(title="Deploy internal AI assistants.",
            line="Assistants before autonomous agents — it builds trust, and employees learn to work with AI.",
            departments=[("Engineering", ["Previous design history", "Failure analysis", "Component specs", "Lessons learned"]),
                         ("Quality", ["Defect trends", "CAPA history", "Audit findings", "Supplier quality issues"]),
                         ("Procurement", ["Vendor performance", "Delivery risks", "Cost trends", "Contract terms"]),
                         ("HR", ["Policies", "Leave", "Training", "Compliance"])],
            asks=[("Has this failure happened before?", "Earlier failure analysis found · sources cited"),
                  ("What are the defect trends this month?", "Defect trend shown · CAPA history linked"),
                  ("Which vendors carry delivery risk?", "Vendors flagged · contract terms cited"),
                  ("What is the leave policy for my team?", "Policy section cited · HR confirms")],
            close="Employees learn to work with AI — before AI works on its own.",
            why="An assistant answers; an agent acts. Trust has to be earned in that order."),
    4: dict(title="Agentic workflows.", line="Now introduce agents — not chatbots. Agents that perform work.",
            agents=[dict(name="Maintenance Agent", watch=["Sensor data", "Vibration", "Temperature"],
                         actions=["Detect anomaly", "Raise work order", "Schedule technician", "Order spare parts"]),
                    dict(name="Supplier Risk Agent", watch=["Delivery delays", "News signals", "Financial risk"],
                         actions=["Flag supplier", "Recommend alternatives", "Notify procurement"], approve="Procurement"),
                    dict(name="Quality Agent", watch=["Defect data", "Production data"],
                         actions=["Detect abnormal trends", "Launch investigation", "Assign engineers"], approve="Quality lead"),
                    dict(name="Inventory Agent", watch=["Demand forecasts", "Stock levels"],
                         actions=["Predict shortages", "Recommend reorder quantities"], approve="Planner")],
            close="A human still approves every critical action. Autonomy is granted, never assumed."),
    5: dict(title="The multi-agent centre.", line="A control room where AI agents collaborate — and escalate to humans.",
            agents=[("Production", "Optimises throughput"), ("Maintenance", "Optimises machine health"),
                    ("Energy", "Optimises electricity use"), ("Supply chain", "Optimises inventory"),
                    ("Quality", "Optimises first-pass yield"), ("Sustainability", "Emissions & resource use")],
            close="One operations centre — agents negotiate trade-offs, humans hold the final call."),
    6: dict(title="The factory AI layer.", line="Simulate the factory digitally — before changing anything physical.",
            twin=[("Machines", "Live state, cycle times, wear"), ("Material flow", "Routing, buffers, WIP"),
                  ("Production", "Schedule, yield, throughput"), ("Energy", "Load profile, cost per unit")],
            simulate=[("New product introduction", "Model the line before tooling is bought"),
                      ("Line balancing", "Find the bottleneck without stopping the line"),
                      ("Capacity planning", "Test the demand scenario, then commit")],
            close="Simulate first — the cheapest mistake is the one made in the model."),
}
# The reference is written for a factory. Other sector templates keep its structure and wording and swap only the
# factory-specific examples for neutral ones (still labelled as examples, never as company facts).
# Phase 6's three simulations on a mine site (the reference's are a factory's: new product, line balancing, capacity)
MINING_SIMS = [("New pit plan", "Model the sequence before the fleet moves"),
               ("Fleet & crusher balancing", "Find the bottleneck without stopping haulage"),
               ("Capacity planning", "Test the demand scenario, then commit")]
GENERAL_OUTCOMES = ["Faster, better decisions", "Real-time visibility", "Less time spent searching",
                    "Consistent service", "Knowledge that stays"]
# what each outcome means, captioned while its milestone rises (the milestone carries the outcome's name; the caption
# explains it, so the two never repeat each other). Short: each is on screen for about three seconds.
OUTCOME_LINES = {
    "Self-optimising factories": "Operations that keep tuning themselves.",
    "Near-zero unplanned downtime": "Failures caught before they stop production.",
    "Real-time supply-chain visibility": "Every order and shipment seen as it moves.",
    "Faster product development": "New products reach launch in less time.",
    "Connected products — recurring revenue": "Products that keep earning through service.",
    "Self-optimising operations": "Operations that keep tuning themselves.",
    "Faster, better decisions": "The right facts at the moment of decision.",
    "Real-time visibility": "Work, status and risk visible as they happen.",
    "Less time spent searching": "Answers in seconds, not hours of search.",
    "Consistent service": "Every customer gets the same standard.",
    "Knowledge that stays": "Expertise kept when people move on.",
}
# the five foundation steps (the reference's ladder), each captioned while its change is shown
STEP_LINES = [
    ("Simplify", "Simplify: steps that add no value are removed."),
    ("Standardise", "Standardise: three team workflows become one."),
    ("Digitise", "Digitise: paper records become structured data."),
    ("Automate", "Automate: routine steps run without hand-offs."),
    ("Agentify", "Agentify: an agent works; a person approves."),
]

_GREETING_TAG = {"SECTOR_LEVEL": "Sector chosen by you · sector-level presentation",
                 "GIVEN_NAME": "Name as you gave it · not verified · sector-level presentation",
                 "UNKNOWN": "Organisation not yet identified · sector-level presentation"}
INDUSTRY_TAG = "Industry context · not confirmed for your organisation"


def caption_window(i: int, n: int = 6) -> float:
    """Seconds of captions in stage i: the stage length minus the picture before and the rest after them."""
    lead = FIRST_LEAD if i == 0 else LEAD
    tail = FINAL_TAIL if i == n - 1 else TAIL
    return round(STAGE_SECONDS[i] - lead - tail, 2)


def short_explanation(pp: Dict) -> str:
    """One sentence of a library pain point (the full explanation stays in the library and in the follow-up)."""
    return sentence(pp.get("short") or lead_sentence(pp["explanation"], 400))


def _example(S: Dict, n: int) -> str:
    return clean((S["phases"].get(n) or {}).get("example") or "")


def _pb(c: Dict) -> Optional[Dict]:
    return (c["pbs"] or [None])[0]


def _industrial(c: Dict) -> bool:
    return c["world"] in INDUSTRIAL_WORLDS and c["S"]["id"] in PRODUCTION_SECTORS


def _factory(c: Dict) -> bool:
    """A manufacturing presentation: the reference's own factory language (Phase 6 is the factory AI layer)."""
    return _industrial(c) and c["S"]["id"] == "manufacturing"


def stage_titles(c: Dict) -> List[str]:
    t = list(STAGE_TITLES)
    if not _factory(c):
        t[5] = SIMULATION_TITLE
    return t


def _beats(captions: List[tuple]) -> List[Dict[str, str]]:
    """The stage's caption beats in order: id, its first words (`cue`, how the film finds the beat's time) and text."""
    return [dict(id=i, cue=" ".join(t.split()[:7]), text=t) for i, t in captions if t]


def _stage(kind: str, act: str, title: str, captions: List[tuple], evidence: str, payload: Dict, move: str,
           cues: List[Dict], **extra: Any) -> Dict:
    beats = _beats(captions)
    payload["beats"] = beats
    return dict(kind=kind, act=act, title=title, subtitle=extra.pop("subtitle", ""),
                narration=" ".join(b["text"] for b in beats),  # the caption script (shown, never spoken)
                captions=[dict(id=b["id"], text=b["text"]) for b in beats],
                evidence_level=evidence, payload=payload, camera=dict(move=move, intensity=0.5), cues=cues, **extra)


def _lc(label: str) -> str:
    """'Consumer Electronics & Hardware' -> 'consumer electronics & hardware' (acronyms and names like FinTech kept)."""
    def low(part: str) -> str:
        return part if (len(part) > 1 and any(ch.isupper() for ch in part[1:])) else part[:1].lower() + part[1:]
    return " ".join("-".join(low(p) for p in w.split("-")) for w in clean(label).split())


def _and(items: List[str]) -> str:
    items = [i for i in items if i]
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1]


def _short_list(items: List[str], limit: int = 52) -> List[str]:
    """Up to three short names that fit one readable caption."""
    out: List[str] = []
    for it in items:
        it = clean(it).replace(" and ", " & ")  # "procurement & inventory, quality & inspection" reads as two items
        if not it or len(it) > 30 or it.lower() in (o.lower() for o in out):
            continue
        if len(", ".join(out + [it])) > limit:
            break
        out.append(it)
        if len(out) == 3:
            break
    return out


def _company_lines(c: Dict, name: str, where: str, case: str, f: Any, flow: List[str]) -> tuple:
    """Phase 0's first two statements: who the visitor's company is and what it does - from its verified record (case A)
    only; otherwise the sector, said as the sector (the evidence tag on screen says so). Never invented."""
    sector_work = _short_list([_lc(x) for x in flow])
    sector_what = (f"Typical work in this sector: {_and(sector_work)}." if sector_work
                   else "Every operation in this sector runs on shared knowledge.")
    if c["identity_check"] or not name:
        return "Every organisation starts from what it does best.", sector_what
    if case == "A":
        ind = _lc(f.industry_label) if getattr(f, "industry_label", "") else _lc(where)
        who = f"{name} works in {ind}."
        prods = _short_list([_lc(p["name"]) for p in (f.products or [])])
        if prods:
            return who, f"Its business spans {_and(prods)}."
        ops = _short_list([_lc(o["name"]) for o in (f.operations or [])])
        return who, (f"Its work includes {_and(ops)}." if ops else sector_what)
    if c["S"]["id"] == lib.GENERAL:
        return "Every organisation starts from what it does best.", "Let's begin with what every organisation shares."
    if case == "B" and c["chosen"]:
        return f"You told us you work in {where}.", sector_what
    if case == "B" and c["cls_status"] == "TENTATIVE":
        return f"{name} is provisionally listed under {where}.", sector_what
    if case == "B":
        return f"{name} is listed under {where}.", sector_what
    return f"You told us you work in {where}.", sector_what


def _ops(c: Dict, f: Any, flow: List[str]) -> List[str]:
    """Two operations to name in Phase 1: the company's own (verified) or the sector's."""
    own = _short_list([_lc(o["name"]) for o in (f.operations or [])], 60) if c["case"] == "A" and f else []
    return own[:2] if len(own) >= 2 else _short_list([_lc(x) for x in flow], 60)[:2]


def _welcome_foundation(c: Dict) -> Dict:
    """Stage 1 (25 s): welcome by the verified name, what the company does (verified only), NEBULA and ECI, then
    Phase 0 (define AI goals) and Phase 1 (build the digital foundation) together."""
    name, case, S, sub, f = c["name"], c["case"], c["S"], c["sub"], c["facts"]
    sub_name = (sub or {}).get("name")
    where = sub_name or S["name"]  # short: a caption line, read at a glance
    pb = _pb(c)
    detail, products, place = "", [], ""
    # the greeting, at the company's true evidence level
    if case == "A":
        detail = lead_sentence(f.overview, 200) if f.overview else ""
        products = [p["name"] for p in f.products][:6]
        place = f.hq_city or ""
        greet, said = f"Welcome, {name}.", sentence(detail) if detail and words(detail) <= 24 else ""
        ev = "VERIFIED"
    elif c["identity_check"]:
        greet, said = "First, a word about your organisation.", (f"Before we say anything about {name}, we need to confirm which "
                                                     f"organisation this is, so what follows is industry context.")
        ev = "UNKNOWN"
    elif case == "B" and S["id"] == lib.GENERAL:
        greet, said = f"Welcome, {name}.", "We have not classified your organisation yet, so we will not guess."
        ev = "UNKNOWN"
    elif case == "B" and c["chosen"]:
        greet, said = f"Welcome, {name}.", f"You told us you work in {where} — we have not verified your activities."
        ev = "SECTOR_LEVEL"
    elif case == "B" and c["cls_status"] == "TENTATIVE":
        greet, said = f"Welcome, {name}.", f"You are provisionally listed under {where} — please correct us if that is wrong."
        ev = "TENTATIVE"
    elif case == "B":
        greet, said = f"Welcome, {name}.", f"You are listed under {where} — with no verified details, we will not describe them."
        ev = "CLASSIFIED"
    elif S["id"] == lib.GENERAL:
        greet, said = "First, a word about your organisation.", "Let's start from what every organisation shares."
        ev = "UNKNOWN"
    else:
        # a new company: greeted by the name exactly as the visitor gave it (shown on screen labelled "not verified")
        greet = f"Welcome, {name}." if name else "First, a word about your organisation."
        said = f"You told us you work in {where}."
        ev = "SECTOR_LEVEL"
    R0, R1 = REFERENCE[0], REFERENCE[1]
    # ---- the 5 s opening: one caption. "Welcome to NEBULA ECI" and its supporting line are on screen with the
    # company's name and logo; the caption greets the company and says how the journey is shown (never a claim)
    if c["identity_check"] or not name:
        greet_cap = "Welcome. What follows is industry context, not a claim about you."
    else:
        greet_cap = f"Welcome, {name}. Here is how ECI could work for you."
    outcomes = (list(MINING_OUTCOMES) if c["world"] == "mining" else list(R0["outcomes"])) if _industrial(c) \
        else list(GENERAL_OUTCOMES)
    flow = list(S["industry"].get("operations") or c["L"]["roles"])[:4]
    # Phase 0 and Phase 1 tell fewer things, slowly (the stage keeps its length; nothing plays faster): three short
    # statements each, one message per caption, every one on screen for about five seconds.
    # ---- Phase 0: who the company is, what it does (verified facts only; otherwise the sector, said as such), and why
    # we start from outcomes
    who, what = _company_lines(c, name, where, case, f, flow)
    goal = "Phase 0: start from the outcomes that matter, not from technology."
    # ---- Phase 1: where its data comes from, why it must come together, and what that makes possible next
    ops = _ops(c, f, flow)
    chaos = (f"From {ops[0]} to {ops[1]}, every step creates data." if len(ops) >= 2
             else "Every step of the work creates data.")
    lake = "Today it sits in separate systems; Phase 1 joins it up."
    nxt = "That one foundation is what the next phases build on."
    arrival_caps = [("greet", greet_cap)]
    level_caps = [("p0", who), ("what", what), ("o1", goal), ("chaos", chaos), ("lake", lake), ("s1", nxt)]
    del greet, said  # the evidence level is shown on screen by the status tag under the name
    # a new company (case C) is named on screen as the visitor gave it, labelled so
    title = name if (name and not c["identity_check"]) else "Welcome"
    status = None if case == "A" else _GREETING_TAG.get("GIVEN_NAME" if case == "C" and name else ev, EVIDENCE_TEXT.get(ev))
    industrial = _industrial(c)
    sources = (list(dict.fromkeys(["SAP / ERP", *c["L"]["systems"][:5], "Excel", "Email"])) if c["world"] == "mining"
               else list(R1["sources"])) if industrial else list(dict.fromkeys([*c["L"]["systems"][:5], "Excel", "Email"]))
    d0, d1 = lib.phase_definition(0), lib.phase_definition(1)
    arrival = dict(name=title, kicker=sub_name or S["name"], sector=S["name"], place=place, logo_url=c["logo"],
                   verified=case == "A", status_tag=status, detail=detail, products=products, world=c["world"],
                   papers=[], pain="", pain_label="", pain_tag=INDUSTRY_TAG, reveal=c["wd"]["reveal"],
                   flow=flow, flow_label=f"How work flows · {where} · industry example",
                   scene_label="Industry example · not your site",
                   beats=_beats(arrival_caps))
    level = dict(
        p0=dict(n=0, title=R0["title"], line=R0["line"], question=R0["question"], approved=first_sentence(d0["role"], 600),
                not_="An “AI-powered company”", but="Measurable business outcomes that create lasting value",
                objective=R0["close"]),
        p1=dict(n=1, title=R1["title"], line=R1["line"], approved=first_sentence(d1["role"], 600)),
        understand=outcomes,
        understand_label="Outcomes worth naming · examples",
        sources=sources[:8], platform=R1["platform"] if industrial else "Unified data platform",
        foundation=[n for n, _ in STEP_LINES],
        # the processes standardised first: the reference's factory list, or the sector template's own operations
        foundation_label="Standardise first, then agentify", examples=[],
        processes=(["Procurement", "Quality", "Maintenance", "Engineering"] if industrial else
                   list(S["industry"].get("operations") or c["L"]["roles"])[:4]),
        beats=_beats(level_caps),
    )
    return _stage(
        "welcome_foundation", "Stage 1 · Welcome, AI goals & digital foundation", c["titles"][0],
        arrival_caps + level_caps, ev,
        dict(arrival=arrival, level=level, name=title, logo_url=c["logo"], stage=1, stage_title=c["titles"][0],
             phase1_at=round(OPENING_SECONDS + PHASE0_SECONDS, 2),  # where Phase 1 (PC1) begins in this stage
             cls="ILLUSTRATIVE", playbook=(pb or {}).get("id"), playbook_match=(pb or {}).get("match")),
        "push_in", [dict(at=0.02, type="riser"), dict(at=0.3, type="impact")], subtitle=sub_name or S["name"],
        phase_number=0, phase_numbers=[0, 1], pain_points=[(pb or {}).get("id") or c["pains"][0]["id"]],
        # each part of stage 1 has its own fixed slot (caption time = stage time - FIRST_LEAD): the opening's caption
        # fills 0-5 s, Phase 0's 5-27 s and Phase 1's 27-55 s, whatever their wording
        caption_sections=[dict(first="p0", at=round(OPENING_SECONDS - FIRST_LEAD, 2)),
                          dict(first="chaos", at=round(OPENING_SECONDS + PHASE0_SECONDS - FIRST_LEAD, 2))],
    )


def _st(at: str, a: str, b: str, sub: str) -> Dict[str, str]:
    return dict(at=at, a=a, b=b, sub=sub)


def _attach_statements(scenes: List[Dict[str, Any]], c: Dict) -> None:
    """Level 1 + 2 text for every stage: what the picture is saying, in the stage's headline slot, beat by beat. The
    main statement is short (one line at headline size); the supporting line says why it matters. Neither repeats the
    caption under the picture. Wording from Nebula_KnowLab_New_Ptn_.html where it has a line."""
    ind = _industrial(c)
    mine = c["world"] == "mining"
    by = {s["kind"]: s for s in scenes}
    lvl = by["welcome_foundation"]["payload"]["level"]
    lvl["statements"] = [
        _st("p0", "Your business,", "first.", "Phase 0 · We start from what you do, then the outcomes that matter."),
        _st("o1", "Outcomes first.", "Not technology.", "Phase 0 · The objective is business value, not AI adoption."),
        _st("chaos", "One record,", "three versions.",
            "Phase 1 · Disconnected systems create disconnected decisions."),
        _st("lake", "One digital", "foundation.", "AI hates process chaos — first unify the data, then connect the work."),
        _st("s1", "Five steps,", "each builds on the last.", "Simplify → Standardise → Digitise → Automate → Agentify"),
    ]
    by["knowledge_flow"]["payload"]["statements"] = [
        _st("gathered", "Knowledge is trapped", "in documents.",
            "SOPs, manuals, drawings, reports and contracts — scattered across people and folders." if ind else
            "Policies, records, reports and emails — scattered across people and folders."),
        _st("eci", "Every document", "indexed.", "ECI reads each one and pulls out the facts that matter."),
        _st("link", "Enterprise knowledge,", "connected.",
            f"Documents, {'machines' if ind else 'systems'} and processes become linked sources of knowledge."),
        _st("trace", "Every answer", "traceable.", "Answers point to their source — and respect who may see what."),
        _st("done", "The brain", "for every agent.", "Connected, searchable and traceable — the base for what follows."),
    ]
    depts = [d["name"] for d in by["phase3_assistant"]["payload"].get("departments", [])][:4]
    by["phase3_assistant"]["payload"]["statements"] = [
        _st("start", "Give every team", "an assistant.", "Assistants build trust — and employees learn to work with AI."),
        _st("how", "Ask a question,", "get a sourced answer.",
            "Answers come from approved company knowledge, every source shown."),
        _st("depts", "One assistant", "for every team.",
            (", ".join(depts[:-1]) + " and " + depts[-1] + " — each with its own knowledge.") if len(depts) > 1 else
            "Each team with its own knowledge."),
        _st("next", "An assistant answers.", "An agent acts.",
            "Assistants help people find and understand information; people still decide."),
    ]
    by["phase4_agents"]["payload"]["statements"] = [
        _st("move", "From answers", "to authorised action.", "Not chatbots — agents that perform work, step by step."),
        _st("example", "Detect. Decide.", "Act.",
            ("A maintenance agent watches the haul fleet's vibration and temperature." if mine else
             "A maintenance agent watches vibration and temperature on the line.")
            if ind else "An agent carries a request through each step, using approved systems."),
        _st("gate", "A person approves", "the critical step.",
            "The agent prepares the next steps and requests the required approval."),
        _st("next", "From detection", "to completion.",
            "Technician scheduled, spare parts reserved, every step recorded." if ind else
            "Each step is completed with approved systems, and recorded."),
        _st("log", "The same pattern,", "every team.",
            "Supplier risk, quality and inventory agents — each with a named approver." if ind else
            "Autonomy is granted, never assumed."),
    ]
    by["phase5_operations"]["payload"]["statements"] = [
        _st("view", "One coordinated", "operation.",
            "Several agents, each with its own responsibility, in one operations centre."),
        _st("talk", "Every agent", "has a goal.",
            "Throughput, machine health, energy, inventory, first-pass yield, emissions." if ind else
            "Each team's agent works towards its own goal — and they share what they see."),
        _st("vis", "Exceptions go", "to people.",
            "Owners, approvals and hand-offs stay visible; anything outside the rules is escalated."),
        _st("trade", "Agents coordinate.", "People decide.", "Important trade-offs stay with the people who own them."),
        _st("keep", "Potential", "outcome.", "A potential outcome, not a promise — on the systems you already use."),
    ]
    by["simulation_finale"]["payload"]["statements"] = [
        _st("what", "See the impact", "before you change.",
            ("A digital twin of the pit, the haul fleet, the crusher and the energy they use." if mine else
             "A digital twin of machines, material flow, production and energy.") if ind else
            "A digital model of how the organisation runs."),
        _st("example", "Test the change", "in the model first.", "The cheapest mistake is the one made in the model."),
        _st("guard", "Grounded", "in your data.",
            "Only with suitable history and validated models — otherwise it stays a guided discussion."),
    ]


def _means(where: str, sources: List[str]) -> str:
    """The sub-sector's own documents, named while they enter (short enough to read in about four seconds)."""
    for n in (3, 2):
        items = spoken_list([lc(x) for x in sources[:n]])
        for line in ([f"In {where}: {items}."] if where and len(where) < 32 else []) + [f"For example: {items}."]:
            if len(line) <= 66:
                return line
    return f"For example: {lc(sources[0])}." if sources else ""


def _graph_nodes(c: Dict) -> List[Dict[str, str]]:
    """The systems and processes that join the knowledge graph: the sector's own (lexicon systems, library operations);
    machines and sensors where the reference says "every machine connected". Generic names only when the sector has
    none of its own."""
    S = c["S"]
    ops = [o for o in (S["industry"].get("operations") or []) if o][:2]
    systems = [x for x in (c["L"].get("systems") or []) if x and x.lower() not in ("excel", "email")][:2]
    machines = ["Machines", "Sensors / IoT"] if _industrial(c) else (systems + ["Systems", "Applications"])[:2]
    procs = (ops + (["Production process", "Quality process"] if _industrial(c) else ["Service process", "Approval process"]))[:2]
    return [dict(kind="machine", name=m) for m in machines] + [dict(kind="process", name=p) for p in procs]


def _knowledge(c: Dict) -> Dict:
    """Stage 2: the playbook's unstructured sources become a knowledge graph, indexed, linked and traceable."""
    S, L = c["S"], c["L"]
    pb = _pb(c)
    R = REFERENCE[2]
    sources = list(pb["unstructured"]) if pb else list(L["records"])
    fields = list(pb["structured"]) if pb else ["Owner", "Status", "Version", "Due date", "Source", "Approver"]
    where = lc(pb["name"]) if pb else ""
    caps = [
        # the stage's challenge (industry-level: never claimed as this company's problem)
        ("gathered", "Phase 2 · The challenge: knowledge scattered in documents, emails and systems."),
        ("means", _means(where if pb else "", sources)),
        ("eci", "ECI indexes each document and extracts the facts that matter."),
        ("link", f"Documents, {'machines' if _industrial(c) else 'systems'} and processes are connected as one "
                 f"graph."),
        ("trace", "Each answer traces back to its source and respects permissions."),
        ("done", "This becomes the brain for every assistant and agent."),
    ]
    results = list(R["results"]) if _industrial(c) else [x.replace("machine", "system") for x in R["results"]]
    d = lib.phase_definition(2)
    return _stage(
        "knowledge_flow", "Stage 2 · Phase 2", c["titles"][1], caps, "ILLUSTRATIVE",
        dict(n=2, stage=2, stage_title=c["titles"][1], short=PHASE_SHORT[2], title=d["title"], ref_line=R["line"],
             line=first_sentence(d["role"], 600), sources=sources[:8], fields=fields[:10],
             steps=[results[0], results[1], results[2], "Answers traceable", "Permission-aware"],
             graph="Knowledge graph",
             nodes=_graph_nodes(c),
             note="Validated with your people  ·  source and version kept  ·  permission-aware",
             playbook=(pb or {}).get("id"), sub_name=(pb or {}).get("name") or S["name"],
             cls="ILLUSTRATIVE", tag="Illustrative example"),
        "pan_right", [dict(at=0.4, type="scan")], phase_number=2,
        typography=dict(style="chapter", headline="Phase 2", kicker=PHASE_SHORT[2], title=c["titles"][1]),
    )


def _amp(text: str) -> str:
    """'Appointments and front desk' -> 'Appointments & front desk' (shorter on screen, the same words)"""
    return text.replace(" and ", " & ")


def _rec(name: str) -> str:
    """A record type as it reads inside a sentence: lower case except acronyms ('Approved SOPs' -> 'SOPs')."""
    words = [w for w in re.sub(r"^approved\s+", "", name, flags=re.I).split()]
    return " ".join(w if sum(ch.isupper() for ch in w) >= 2 else w.lower() for w in words)


def _assist(c: Dict) -> Dict:
    """Stage 3: internal assistants, one per team, answering from approved knowledge with sources."""
    S, L = c["S"], c["L"]
    R = REFERENCE[3]
    if _industrial(c):
        depts = [dict(name=n, topics=list(t), ask=q, answer=a) for (n, t), (q, a) in zip(R["departments"], R["asks"])]
        teams = "Engineering, quality, procurement and HR"
    else:
        # Outside the factory the reference's engineering / quality / procurement teams give way to the sector's own
        # areas of work (sector library) and the sub-sector playbook's own records (else the world lexicon's): domain
        # context, labelled as illustrative, never a claim about the company
        ops = [_amp(o) for o in ((S.get("industry") or {}).get("operations") or [])][:3] or [r for r in L["roles"][:3]]
        pb = _pb(c)
        # record types only (a bare system name such as "WMS" or "POS" is not something one asks the latest version of)
        recs = [r for r in ((pb or {}).get("unstructured") or L["records"]) if r and not re.fullmatch(r"[A-Z]{2,5}", r.strip())]
        recs = recs or ["Policies", "Reports", "Procedures"]
        depts = []
        for i, area in enumerate(ops):
            rec = _rec(recs[i % len(recs)])
            depts.append(dict(name=area, topics=[recs[(i + j) % len(recs)] for j in range(3)],
                              ask=f"Where {'are' if rec.endswith('s') and not rec.endswith(('us', 'ss')) else 'is'} the latest approved {rec}?",
                              answer="Approved version found · source cited"))
        n, t = R["departments"][3]
        q, a = R["asks"][3]
        depts.append(dict(name=n, topics=list(t), ask=q, answer=a))
        teams = None
        first = ops[0][0].lower() + ops[0][1:] if ops else "every area"
    caps = [
        ("start", "Phase 3 · A colleague asks the assistant a question in plain words."),
        ("how", "It searches approved company knowledge and answers with its sources."),
        ("depts", f"{teams} each get their own assistant." if teams else f"Every team gets its own assistant, starting with {first}."),
        ("asks", "Each team asks; each answer comes back with its source."),
        ("next", "An answer informs the decision; it does not carry out the task."),
    ]
    p = _phase_payload(c, 3)
    p.update(stage=3, stage_title=c["titles"][2], ref_line=R["line"], departments=depts,
             departments_label="Internal assistants · one per team", why=R["why"], close=R["close"])
    return _stage("phase3_assistant", "Stage 3 · Phase 3", c["titles"][2], caps, "ILLUSTRATIVE", p,
                  "rack_focus", [dict(at=0.5, type="send")], subtitle=PHASE_SHORT[3], phase_number=3,
                  typography=dict(style="chapter", headline="Phase 3", kicker=PHASE_SHORT[3], title=c["titles"][2]))


def _agents(c: Dict) -> Dict:
    """Stage 4: agents that perform work, step by step, with a person approving every critical action."""
    S = c["S"]
    pb = _pb(c)
    R = REFERENCE[4]
    p = _phase_payload(c, 4)
    if _industrial(c):
        m = R["agents"][0]
        example = ("The agent spots abnormal vibration on a haul truck and raises a work order."
                   if c["world"] == "mining" else
                   "The agent spots abnormal vibration on a machine and raises a work order.")
        done = "Approved, it schedules the technician and reserves the spare parts."
        log = "The same pattern serves supplier risk, quality and inventory agents."
        p.update(steps=list(m["actions"]), systems=["Sensor data · vibration · temperature", "Maintenance", "Maintenance",
                                                     "SAP / ERP"],
                 gate="Maintenance manager", handover="The approved maintenance procedure, with its source cited",
                 agents=[dict(name=a["name"], watch=list(a["watch"]), actions=list(a["actions"]), approve=a.get("approve", ""))
                         for a in R["agents"]],
                 agents_label="Agents that perform work · examples")
    else:
        journey = clean((pb or {}).get("journey") or "")
        example = ""
        if journey and not journey.startswith("Phase"):
            first = journey.split(";")[0].split(". ")[0].rstrip(".")
            example = f"In {lc(pb['name'])}, {lc(first)}."
        elif _example(S, 4):
            example = f"For example: {lc(_example(S, 4)).rstrip('.')}."
        if len(example) > 84:  # a caption is read in about four seconds; a long example becomes the plain one
            example = "It works through each step using the approved systems."
        done = "Approved, it completes the remaining steps and records each one."
        log = "Autonomy is granted, never assumed — every step stays on record."
    caps = [
        ("move", "Phase 4 · The answer becomes a task, and an agent picks it up."),
        ("example", example),
        ("gate", "Then it waits: a person approves before the work goes on."),
        ("next", done),
        ("log", log),
    ]
    p.update(stage=4, stage_title=c["titles"][3], ref_line=R["line"], close=R["close"])
    return _stage("phase4_agents", "Stage 4 · Phase 4", c["titles"][3], caps, "ILLUSTRATIVE", p,
                  "track_right", [dict(at=0.62, type="stamp")], subtitle=PHASE_SHORT[4], phase_number=4,
                  typography=dict(style="chapter", headline="Phase 4", kicker=PHASE_SHORT[4], title=c["titles"][3]))


def _impact(c: Dict) -> str:
    """The potential outcome Phase 5 names: the reference's 'outcomes worth naming' (a mine's own list on a mine site)
    for production sectors, the general list otherwise."""
    if c["world"] == "mining":
        return MINING_OUTCOMES[1]
    return REFERENCE[0]["outcomes"][1] if _factory(c) else GENERAL_OUTCOMES[0]


def _operations(c: Dict) -> Dict:
    """Stage 5: the multi-agent centre: agents collaborate in one operations view and escalate to people."""
    R = REFERENCE[5]
    caps = [
        ("view", "Phase 5 · Agents for each area work side by side in one operations centre."),
        ("talk", "Production, maintenance, energy and quality agents share what they see." if _industrial(c) else
                 "Each team's agent works toward its own goal and shares updates."),
        ("vis", "Owners, approvals and hand-offs stay visible; exceptions are escalated."),
        ("trade", "A person weighs the trade-off and makes the call."),
        # the potential business impact: one of the reference's own outcomes (general ones outside industry), said
        # as a potential outcome - never a figure, never a promise
        ("keep", f"Potential outcome: {lc(_impact(c))}, with the systems you already use."),
    ]
    p = _phase_payload(c, 5)
    if _industrial(c):
        p["lanes"] = [a for a, _ in R["agents"]][:4]
        p["agents"] = [dict(name=f"{a} agent", line=l) for a, l in R["agents"]]
        p["network"] = [a for a, _ in R["agents"]]
        p["tradeoff"] = ["Production", "Energy"]
        p["escalate"] = "Quality"
    else:
        p["agents"] = [dict(name=x, line="") for x in p["lanes"]]
        p["network"] = list(p["lanes"])[:6]
        p["tradeoff"] = list(p["lanes"])[:2]
        p["escalate"] = (list(p["lanes"])[2:3] or list(p["lanes"])[:1])[0]
    p.update(stage=5, stage_title=c["titles"][4], ref_line=R["line"], close=R["close"],
             centre="Operations centre  ·  agents + people")
    return _stage("phase5_operations", "Stage 5 · Phase 5", c["titles"][4], caps, "ILLUSTRATIVE", p,
                  "pull_back", [dict(at=0.55, type="ping")], subtitle=PHASE_SHORT[5], phase_number=5,
                  typography=dict(style="chapter", headline="Phase 5", kicker=PHASE_SHORT[5], title=c["titles"][4]))


def _finale(c: Dict) -> Dict:
    """Stage 6: simulation (the factory AI layer for manufacturing), the whole journey, and the closing lock-up. The feedback form
    opens when this stage ends."""
    S = c["S"]
    R = REFERENCE[6]
    # Case C: the name the visitor gave (their own words, used only to address them); never a name whose identity is
    # in question
    name = c["name"] if not c["identity_check"] else ""
    industrial = _industrial(c)
    ex6 = _example(S, 6)
    mine = c["world"] == "mining"
    if industrial:
        what = ("Phase 6 · A digital twin mirrors the pit, the haul fleet, the crusher and energy use." if mine else
                "Phase 6 · A digital twin mirrors machines, material flow, production and energy.")
        example = ("Model a new pit plan, find the crusher bottleneck, test demand — before committing." if mine else
                   "Model a new product, find the bottleneck, test demand — before committing.")
    else:
        what = "Phase 6 · A digital model of how the organisation runs, built on its history."
        example = f"For example: {lc(ex6).rstrip('.')}." if ex6 else ""
        if len(example) > 84:
            example = "Try a change in the model, compare the outcomes, then decide."
    caps = [
        ("what", what),
        ("example", example),
        ("guard", "It needs good history and validated models; otherwise it guides discussion."),
        ("recap", "Seven phases, one journey — each builds on the one before."),
        ("end", f"This is the transformation NEBULA can enable for {name}, through ECI." if name and len(name) <= 30
                else "This is the transformation NEBULA enables, through ECI."),
    ]
    p = _phase_payload(c, 6)
    d = lib.phase_definition(6)
    p.update(
        stage=6, stage_title=c["titles"][5],
        ref_line=R["line"] if _factory(c) else (SIMULATION_LINE_SITE if industrial else SIMULATION_LINE), close=R["close"],
        twin_layers=[dict(name=a, line=b) for a, b in R["twin"]] if industrial else [],
        recap_stages=[dict(n=i + 1, title=c["titles"][i]) for i in range(6)],
        sims=([dict(name=a, line=b) for a, b in MINING_SIMS] if mine else
              [dict(name=a, line=b) for a, b in R["simulate"]]) if industrial else [],
        recap=[dict(n=k, short=PHASE_SHORT[k]) for k in range(7)],
        recap_words=["Understood", "Established", "Connected", "Assisted", "Executed", "Coordinated", "Explored"],
        name=name or "Your organisation", logo_url=c["logo"], reveal=c["wd"]["reveal"], world=c["world"],
        tagline="Intelligence connected to the way you work", next_step="Start by understanding your organisation, together.",
        cta="Let's stay connected", nebula_logo="/nebula-logo.png", contact=CONTACT,
        guardrail="Only with suitable historical data, integrations and validated models",
        headline="Your own central intelligence.",
    )
    return _stage(
        "simulation_finale", "Stage 6 · Phase 6", c["titles"][5], caps, "ILLUSTRATIVE", p,
        "orbit", [dict(at=0.4, type="riser"), dict(at=0.75, type="impact")], phase_number=6,
        typography=dict(style="chapter", headline="Phase 6", kicker=PHASE_SHORT[6], title=c["titles"][5]),
    )


def _split_stage_one(scenes: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Round 14: Phase 0 and Phase 1 are independent screens. The first stage (built as Welcome + Phase 0 + Phase 1) is
    split into the laptop's scene (Welcome + Phase 0: greet, p0, what, o1) and PC1's scene (Phase 1: chaos, lake, s1).
    Both keep the stage's full payload (the same pictures; the film draws each scene's own part of them)."""
    import copy

    s = scenes[0]
    if s.get("kind") != "welcome_foundation":
        return scenes
    ids0 = {"greet", "p0", "what", "o1"}
    a, b = copy.deepcopy(s), copy.deepcopy(s)
    a["captions"] = [c for c in s["captions"] if c["id"] in ids0]
    b["captions"] = [c for c in s["captions"] if c["id"] not in ids0]
    for x, part in ((a, "phase0"), (b, "phase1")):
        x.pop("caption_sections", None)
        x["payload"].pop("phase1_at", None)
        x["payload"]["part"] = part
        x["narration"] = " ".join(c["text"] for c in x["captions"])
    t0, _, t1 = (s.get("title") or "").partition(" + ")
    a.update(phase_number=0, phase_numbers=[0], act="Stage 1 · Phase 0", title=t0 or s.get("title"))
    b.update(kind="phase1_foundation", phase_number=1, phase_numbers=[1], act="Stage 1 · Phase 1", title=t1 or s.get("title"))
    if isinstance(b.get("camera"), dict):  # two scenes in a row never repeat a camera move (cinematic QA)
        b["camera"] = dict(b["camera"], move="pull_back" if b["camera"].get("move") != "pull_back" else "drift")
    return [a, b] + scenes[1:]


def voice_script(scene: Dict[str, Any], name: str = "", measured_only: bool = False,
                 unrecorded_margin: Optional[float] = None) -> List[Dict[str, Any]]:
    """The narrator's story for one stage (presentation_director/narration.py): one line per caption beat, each beat
    beginning when the narrator begins its line. Sets the stage's `beat_at` (when each caption beat begins), which the
    caption track and the pictures follow. The captions' text is not changed."""
    from app.services.presentation_director import narration

    window = float(scene.get("caption_window") or scene.get("duration_hint") or 0)
    beats = [dict(id=b["id"], caption=b["text"]) for b in scene.get("captions") or []]
    pl = scene.get("payload") or {}
    lv = pl.get("level") or {}
    p0 = lv.get("p0") or {}
    # what the stage shows, so the narrator names it (Round 15): Phase 0's question and example outcomes, Phase 1's
    # platform, Phase 2's fields
    ctx = dict(name=name, fields=pl.get("fields") or [], outcomes=lv.get("understand") or [],
               question=p0.get("question") or "", not_=p0.get("not_") or "", but=p0.get("but") or "",
               platform=lv.get("platform") or "", measured_only=measured_only, unrecorded_margin=unrecorded_margin)
    script, beat_at = narration.lead_schedule(scene["kind"], beats, window, ctx)
    scene["beat_at"] = beat_at
    return script


def _record_within(record: Callable[[str], float], text: str, limit: Optional[float]) -> Optional[float]:
    """Record one line; with a time limit the recording runs on its own thread and the wait ends at the limit (None is
    returned; the recording still completes and its measured length is saved when it does)."""
    from app.services.presentation_director import narration

    def once() -> float:
        try:
            return float(record(text))
        except ValueError:  # a script the English narrator cannot read: never chosen with a voice
            return 99.0

    if limit is None:
        return once()
    import threading

    box: Dict[str, float] = {}

    def run() -> None:
        try:
            box["v"] = once()
            narration.save_measurements({text: box["v"]})
        except Exception:  # noqa: BLE001 - the line keeps its estimate; the background narration records it later
            pass

    th = threading.Thread(target=run, daemon=True, name="nebula-measure")  # tests wait for these (conftest)
    th.start()
    th.join(max(0.0, limit))
    return None if th.is_alive() else box.get("v")


def measure_voice(plan: Dict[str, Any], record: Callable[[str], float], rounds: int = 6,
                  budget: Optional[float] = None, stop: Optional[Callable[[], bool]] = None,
                  record_scenes: Optional[int] = None) -> Dict[str, Any]:
    """Round 15: time every beat by the narrator's real speech before the film starts.

    The sector lines are pre-recorded and measured; a visitor's own lines (their name, their business) usually are not,
    and an estimate can be up to 1.5 s short, so a line would still be speaking when the next caption and picture
    arrive. `record(text)` records one line (Kokoro, cached by text) and returns its measured speech seconds. Each scene
    is re-planned with the measured length until every line it will say has been measured (a shorter wording chosen
    after a measurement is recorded in the next round). `budget` (seconds) bounds the time spent: the scenes are done
    in playing order, and a line still unmeasured when it runs out keeps its estimate with the safety margin (it is
    recorded in the background before it plays). Returns {recorded, unmeasured, seconds}."""
    import time as _time

    from app.services.presentation_director import narration

    t0 = _time.time()

    show_name = plan.get("company", {}).get("name") or ""
    if show_name == "Your organisation":
        show_name = ""
    recorded: List[str] = []
    later: List[str] = []
    for k, sc in enumerate(plan.get("scenes") or []):
        if record_scenes is not None and k >= record_scenes:
            # Final round: a later scene is not waited for. Its lines still to be recorded (a company's close in Phase 6)
            # are timed with UNRECORDED_MARGIN now and recorded while the film plays, long before the scene is reached
            if any(not narration.is_measured(v["text"]) for v in sc.get("voice_script") or []):
                padded = voice_script(dict(sc), show_name, unrecorded_margin=narration.UNRECORDED_MARGIN)
                if not any(v["over"] for v in padded):
                    sc["voice_script"] = voice_script(sc, show_name, unrecorded_margin=narration.UNRECORDED_MARGIN)
                    later += [v["text"] for v in sc["voice_script"] if not narration.is_measured(v["text"])]
                    continue
                # the margins do not fit this scene (many of its lines unrecorded: new content, a fresh install): it is
                # recorded now, like the opening, rather than risk a line overrunning its scene
            else:
                continue
        if (budget is not None and _time.time() - t0 > budget) or (stop and stop()):
            break
        for _ in range(rounds):
            todo = [v["text"] for v in sc.get("voice_script") or [] if not narration.is_measured(v["text"])]
            if not todo or (budget is not None and _time.time() - t0 > budget) or (stop and stop()):
                break
            got: Dict[str, float] = {}
            late = False
            for text in todo:
                left = None if budget is None else budget - (_time.time() - t0)
                if left is not None and left <= 0:
                    late = True
                    break
                v = _record_within(record, text, left)
                if v is None:  # still recording when the budget ran out: it finishes (and is saved) in the background
                    late = True
                    break
                got[text] = v
                recorded.append(text)
            narration.save_measurements(got)
            sc["voice_script"] = voice_script(sc, show_name)
            if late:
                break
    # Final round: a line still unmeasured here (budget or stop reached) is reported, never swapped for a shared wording:
    # the visitor's own line (their name, their business) is what they must hear. Preparation runs without a budget.
    left = [v["text"] for sc in plan.get("scenes") or [] for v in sc.get("voice_script") or [] if not narration.is_measured(v["text"])]
    return dict(recorded=len(recorded), unmeasured=len(left), seconds=round(_time.time() - t0, 2), fallback_scenes=0,
                later=later)


def caption_track(scene: Dict[str, Any], window: float) -> List[Dict[str, Any]]:
    """Timed caption phrases for a stage: its caption beats, long ones split at sentence or clause marks, spread over
    the stage's caption window in proportion to their length (with a floor, so short captions stay readable). Each
    word gets the time it appears on screen, so the film keys its visuals to captions exactly as it keyed them to
    spoken words."""
    parts: List[str] = []
    beat_at = scene.get("beat_at") or {}
    starts = {sec["first"]: float(sec["at"]) for sec in scene.get("caption_sections") or []}
    groups: List[tuple] = [(0.0, [])]  # (start, parts): a section begins at its first beat, at its fixed time
    for b in scene.get("captions") or []:
        ps = _caption_parts(b["text"])
        if beat_at:  # Round 14: every beat begins when the narrator begins its line
            groups.append((float(beat_at.get(b.get("id"), groups[-1][0])), []))
        elif b.get("id") in starts and groups[-1][1]:
            groups.append((starts[b["id"]], []))
        groups[-1][1].extend(ps)
        parts += ps
    groups = [g for g in groups if g[1]]
    if not groups:
        return []
    if not parts:
        return []
    durs: List[float] = []
    for g, (g0, gp) in enumerate(groups):
        g1 = groups[g + 1][0] if g + 1 < len(groups) else window
        durs += _shares([len(p) + 12.0 for p in gp], g1 - g0, MIN_CAPTION_SECONDS)
    out, t = [], groups[0][0]
    for n, (p, dur) in enumerate(zip(parts, durs)):
        toks = p.split()
        reach = min(dur * 0.85, len(p) / 15.0 + 0.3)  # where a reader is in the line
        pos, ws = 0, []
        for i, tok in enumerate(toks):
            s = t + reach * pos / max(1, len(p))
            pos += len(tok) + 1
            e = t + reach * min(1.0, pos / max(1, len(p)))
            ws.append(dict(t=tok, s=round(s, 3), e=round(e if i + 1 < len(toks) else t + dur * 0.95, 3)))
        out.append(dict(text=p, start=round(t, 3), end=round(t + dur, 3), sentence=n, exact=False, words=ws))
        t += dur
    return out


MIN_CAPTION_SECONDS = 3.0  # no caption line is on screen for less than this (time to read it at kiosk distance)


def _shares(weights: List[float], total: float, floor: float) -> List[float]:
    """Split `total` seconds in proportion to `weights`, giving every share at least `floor` (taken from the others)."""
    fixed: Dict[int, float] = {}
    while True:
        free = [i for i in range(len(weights)) if i not in fixed]
        rest = total - sum(fixed.values())
        wsum = sum(weights[i] for i in free) or 1.0
        short = [i for i in free if rest * weights[i] / wsum < floor]
        if not short or len(fixed) + len(short) >= len(weights):
            break
        fixed.update({i: floor for i in short})
    rest = total - sum(fixed.values())
    wsum = sum(weights[i] for i in range(len(weights)) if i not in fixed) or 1.0
    return [fixed.get(i, rest * weights[i] / wsum) for i in range(len(weights))]


def _caption_parts(text: str, limit: int = 84, least: int = 26) -> List[str]:
    """A caption beat as on-screen lines: short sentences joined into one line, a long sentence split at the clause
    mark nearest its middle, never leaving a fragment shorter than `least` characters (no lone "For example:")."""
    lines: List[str] = []
    for sent in re.split(r"(?<=[.!?])\s+(?=[A-Z\"“])", clean(text)):
        if lines and len(lines[-1]) + 1 + len(sent) <= limit:
            lines[-1] += " " + sent
        else:
            lines.append(sent)
    out: List[str] = []
    for ln in lines:
        if len(ln) <= limit:
            out.append(ln)
            continue
        marks = [m.end() for m in re.finditer(r"[,;:—·]\s", ln) if least <= m.end() <= len(ln) - least]
        if not marks:
            if len(ln) <= limit * 1.5:
                out.append(ln)  # one long line rather than a broken thought
                continue
            marks = [m.end() for m in re.finditer(r"\s", ln) if least <= m.end() <= len(ln) - least]
        cut = min(marks, key=lambda i: abs(i - len(ln) / 2))
        out += _caption_parts(ln[:cut].strip(), limit, least) + _caption_parts(ln[cut:].strip(), limit, least)
    return [p for p in out if p]


_MEASURED: Dict[str, float] = {}
_MEASURED_PATH = pathlib.Path(__file__).resolve().parents[2] / "content" / "narration_seconds.json"


def narration_key(text: str) -> str:
    return hashlib.sha1(clean(text).encode("utf-8")).hexdigest()[:16]


def _measured() -> bool:
    if not _MEASURED and _MEASURED_PATH.exists():
        _MEASURED.update(json.loads(_MEASURED_PATH.read_text(encoding="utf-8")))
    return bool(_MEASURED)


def spoken_seconds(text: str) -> float:
    """Length of the narration as Kokoro speaks it: measured from the recording when it has been made
    (scripts/prepare_presentations.py records every clip), otherwise estimated."""
    _measured()
    return _MEASURED.get(narration_key(text)) or estimate_seconds(text)


def reload_measurements() -> None:
    _MEASURED.clear()


def _phase_payload(c: Dict, n: int) -> Dict:
    """What the phase renderers draw (sector-level, labelled examples)."""
    S, L, pains = c["S"], c["L"], c["pains"]
    d = lib.phase_definition(n)
    sp = S["phases"][n]
    ex = clean(sp.get("example") or "")
    line = first_sentence(d["role"], 600)  # the approved phase meaning, in full
    payload: Dict[str, Any] = dict(
        phase=n, short=PHASE_SHORT[n], title=d["title"], line=line, examples=[ex] if ex else [],
        workflows=[], use_cases=[], outcome=clean(d["output"]), example_title=f"Example · {S['name'] if S['id'] != lib.GENERAL else 'any organisation'}",
        cls="ILLUSTRATIVE", tag="Illustrative example", eci=clean(d["eci"]),
        pain_points=[pp["title"] for pp in pains if n in (pp.get("phases") or [])][:2],
    )
    pe = S.get("practical_example") or {}
    roles = []
    for pp in pains:
        for r in pp.get("roles") or []:
            if r not in roles:
                roles.append(r)
    if n == 0:
        payload["roles"] = roles[:5] or L["roles"]
        payload["roles_are_company"] = False
        payload["tasks"] = [pp["title"] for pp in pains][:3] + [x for x in pe.get("current") or []][:2]
    elif n == 1:
        payload["records"] = L["records"]
        payload["records_label"] = "Typical records in " + (S["name"] if S["id"] != lib.GENERAL else "an organisation")
    elif n == 2:
        doc = dict(L["doc"])
        doc["subject"] = f"{doc['title']} (sample)"
        payload["document"] = doc
        payload["callouts"] = [ex] + [pp["title"] for pp in pains][:3] if ex else doc["sections"][:3]
    elif n == 3:
        # the sector template's own document (lexicon): what the assistant is seen reading, labelled as a sample
        payload["doc"] = dict(L["doc"])
        payload["role"] = (roles[:1] or [L["role_short"]])[0]
        payload["question"] = _question_from(ex) or f"Where is the latest {L['doc']['title'].lower()}, and what does it say?"
        payload["answer"] = ("Here is what the approved sources say, with each source cited. Please confirm before "
                             "acting on it.")
        payload["sources"] = [L["doc"]["title"], L["records"][2], L["records"][4]]
    elif n == 4:
        steps = [x for x in (pe.get("improved") or [])][:4]
        payload["steps"] = steps or [f"Gather {L['records'][0].lower()}", "Check against the rules", "Prepare the update", "Route for approval"]
        payload["systems"] = list(pe.get("integrations") or L["systems"])[:4]
        payload["gate"] = (pe.get("approvals") or [f"{L['role_short']} approval"])[0]
    elif n == 5:
        payload["lanes"] = list(S["industry"].get("operations") or L["roles"])[:4]
        payload["lanes_are_company"] = False
        payload["systems"] = list(pe.get("integrations") or L["systems"])[:5]
    elif n == 6:
        payload["twin"] = L["twin"]
        payload["scenario"] = ex or "Test a change before committing to it"
    return payload


def _question_from(ex: str) -> str:
    """'A planner asks whether X.' -> 'Is X?'-style prompts are hard to do safely; use the example only when it
    already reports a question ('... asks for / asks what / asks which ...')."""
    m = re.search(r"\basks?\s+(for|what|which|whether|how|where|when)\s+(.+?)[.?]?$", ex or "", re.I)
    if not m:
        return ""
    verb, rest = m.group(1).lower(), m.group(2)
    if verb == "for":
        return f"Show me {rest}."
    if verb == "whether":
        return f"Can you check whether {rest}?"
    return f"{verb.capitalize()} {rest}?"


_PHASE_CAMERA = [
    ("push_in", [dict(at=0.6, type="tick")]), ("crane_down", [dict(at=0.5, type="stamp")]),
    ("pan_right", [dict(at=0.4, type="scan")]), ("rack_focus", [dict(at=0.5, type="send")]),
    ("track_right", [dict(at=0.62, type="stamp")]), ("pull_back", [dict(at=0.55, type="ping")]),
    ("orbit", [dict(at=0.4, type="riser")]),
]


def _transitions(scenes: List[Dict], sig: str) -> None:
    """One continuous journey: every level ends at a gateway and the camera travels through it into the next."""
    for i, s in enumerate(scenes):
        last = i == len(scenes) - 1
        s["transition_out"] = dict(type="none", duration=0.0) if last else dict(type="gateway", duration=1.0)


# ------------------------------------------------------------------ scenes 8-11 (interactive, after the film)

def _followup(c: Dict) -> Dict:
    S, common = c["S"], lib.common()
    shown = [pp["id"] for pp in c["pains"]]
    clusters = []
    for pp in S.get("pain_points") or []:
        so = pp["solution"]
        clusters.append(dict(
            id=pp["id"], title=pp["title"], explanation=clean(pp["explanation"]), keywords=list(pp.get("keywords") or []),
            shown=pp["id"] in shown, roles=list(pp.get("roles") or []),
            recommendation=dict(
                offer=clean(so["offer"]), how=clean(so["how"]), implementation=clean(so["implementation"]),
                value=clean(so["value"]), dependencies=clean(so["dependencies"]),
                services=[dict(key=k, name=lib.service(k)["name"], offer=lib.service(k)["offer"]) for k in pp.get("services") or []],
                eci=list(pp.get("eci") or []), phases=list(pp.get("phases") or []),
                solution_areas=list(pp.get("solution_areas") or []),
            ),
        ))
    clusters.sort(key=lambda x: (not x["shown"], shown.index(x["id"]) if x["id"] in shown else 99))
    pe = S["practical_example"]
    refs = []
    for key in S.get("references") or []:
        r = common["references"].get(key)
        if r:
            refs.append(dict(key=key, **r))
    return dict(
        question=common["discovery_question"],
        sector_question=S.get("discovery_question") or common["discovery_question"],
        sector_id=S["id"], sector_name=S["name"], subsector=(c["sub"] or {}).get("name"),
        company_case=c["case"], classification_status=c["cls_status"], identity_check=c["identity_check"],
        clusters=clusters,
        first_step=dict(name=lib.service("phase_zero")["name"], offer=lib.service("phase_zero")["offer"],
                        detail=lib.service("phase_zero")["detail"]),
        phases=[dict(n=p["n"], title=p["title"], output=clean(p["output"])) for p in common["phases"]],
        demo=dict(title=pe["title"], service=pe.get("service"), current=pe.get("current") or [],
                  improved=pe.get("improved") or [], integrations=pe.get("integrations") or [],
                  approvals=pe.get("approvals") or [], value=pe.get("value"), label="Illustrative example · not a customer project",
                  eci_capabilities=[lib.service("eci")["detail"]]),
        references=refs, reference_note=clean(common["reference_note"]),
        does_not_imply=clean(common["does_not_imply"]), closing_line=clean(common["closing_line"]),
        evidence=dict(common["evidence"]), contact=CONTACT,
    )


__all__ = ["build_master_plan", "company_case", "PLAN_VERSION", "EVIDENCE_TEXT"]
