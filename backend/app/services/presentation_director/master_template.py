"""Master presentation template: one fixed seven-scene film for every visitor, filled from the content library.

Scenes (exactly seven, always in this order; one continuous tunnel journey):
  1 enter_business        the visitor's business at its true evidence level (VERIFIED / CLASSIFIED / TENTATIVE /
                          UNKNOWN), the information behind it and the sub-sector's own pain point (playbooks.yaml,
                          NEBULA_ECI_Subsector_Level_Painpoint_Mappings.pdf; industry context, never claimed)
  2 understand_establish  Phase 0 (goals and immersion) and Phase 1 (foundation) together
  3 knowledge_flow        Phase 2: the playbook's unstructured sources become its structured fields
  4 phase3_assistant      Phase 3
  5 phase4_agents         Phase 4
  6 phase5_operations     Phase 5
  7 simulation_finale     Phase 6, then the whole transformation and the closing lock-up
The feedback form opens after scene 7 (a separate screen, not a scene). `plan["followup"]` keeps the discovery
content for later use.

Only the company name, logo, verified description, sector, sub-sector and playbook vary. Sector-level narration is
identical for every company with the same sub-sector playbook, so its audio is synthesised once. No LLM is involved.
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import re
from typing import Any, Dict, List, Optional

from app.core.logging import get_logger
from app.services import sector_library as lib

from .facts import CompanyFacts, clean, first_sentence, phrase, possessive
from .lexicon import lex
from .worlds import WORLD_DIRECTION, variant_seed

logger = get_logger("services.master_template")

PLAN_VERSION = "master-1.0"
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
    L = lex(world)
    wd = WORLD_DIRECTION[world]
    show_name = name if case != "C" or name else ""
    corpus = facts.corpus() if (facts and case == "A") else ""
    pains = lib.ranked_pain_points(sector_id, sub_key, corpus, 3)

    ctx = dict(chosen=chosen_by_visitor or (bool(sector_id) and row is None and case != "A"), name=show_name, case=case, cls_status=cls_status, S=S, sub=sub, L=L, world=world, wd=wd, facts=facts,
               row=row, identity_check=identity_check, pains=pains, logo=company.get("logo_url") if case != "C" else None)
    ctx["pbs"] = lib.playbooks_for(sector_id, sub_key if sub else None, name if case != "C" else "")
    # exactly seven scenes: business, Phase 0+1, 2, 3, 4, 5, Phase 6 + conclusion (the feedback form follows the film)
    scenes: List[Dict[str, Any]] = [_enter_business(ctx), _understand(ctx), _knowledge(ctx), _assist(ctx), _agents(ctx),
                                    _operations(ctx), _finale(ctx)]

    for i, s in enumerate(scenes):
        s["scene_number"] = i + 1
        s["scene_id"] = f"M{i + 1:02d}-{s['kind'].upper().replace('_', '-')}"
        s.setdefault("duration_hint", duration_hint(s["narration"]))
        s.setdefault("typography", {})
        for k in ("purpose", "narrative", "visual_concept", "composition", "animation"):
            s.setdefault(k, "")
        s.setdefault("elements", [])
        s.setdefault("industry_context", wd["label"])
    _transitions(scenes, wd["transition"])

    sector_name = S["name"]
    plan = {
        "version": PLAN_VERSION,
        "template": "master",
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


# ------------------------------------------------------------------ the seven scenes

_GREETING_TAG = {"SECTOR_LEVEL": "Sector chosen by you · sector-level presentation",
                 "GIVEN_NAME": "Name as you gave it · not verified · sector-level presentation",
                 "UNKNOWN": "Organisation not yet identified · sector-level presentation"}
INDUSTRY_TAG = "Industry context · not confirmed for your organisation"


def short_explanation(pp: Dict) -> str:
    """One sentence of a library pain point (the full explanation stays in the library and in the follow-up)."""
    return sentence(pp.get("short") or lead_sentence(pp["explanation"], 400))


def _example(S: Dict, n: int) -> str:
    return clean((S["phases"].get(n) or {}).get("example") or "")


def _for_example(ex: str) -> str:
    return f" For example: {spoken(lc(ex)).rstrip('.')}." if ex else ""


def _pb(c: Dict) -> Optional[Dict]:
    return (c["pbs"] or [None])[0]


def _scene(kind: str, act: str, title: str, narration: str, evidence: str, payload: Dict, move: str, cues: List[Dict],
           **extra: Any) -> Dict:
    narration = re.sub(r"\bECI\b", "E C I", narration)  # read as letters
    return dict(kind=kind, act=act, title=title, subtitle=extra.pop("subtitle", ""), narration=narration,
                evidence_level=evidence, payload=payload, camera=dict(move=move, intensity=0.5), cues=cues, **extra)


def _enter_business(c: Dict) -> Dict:
    """Scene 1: the visitor's business, at its true evidence level, the information behind it, and the sub-sector's
    own pain point from the playbook (industry context, never claimed for the company)."""
    name, case, S, sub, f = c["name"], c["case"], c["S"], c["sub"], c["facts"]
    sub_name = (sub or {}).get("name")
    where = f"{spoken(sub_name)}, within {spoken(S['name'])}" if sub_name and sub_name != S["name"] else spoken(S["name"])
    pb = _pb(c)
    detail, products, place = "", [], ""
    # the greeting, at the company's true evidence level; each case has a full and a shorter wording
    if case == "A":
        detail = lead_sentence(f.overview, 200) if f.overview else ""
        products = [p["name"] for p in f.products][:6]
        place = f.hq_city or ""
        greet = [f"Welcome, {spoken(name)}. {sentence(detail)}" if detail and words(detail) <= 24 else "",
                 f"Welcome, {spoken(name)}."]
        ev = "VERIFIED"
    elif c["identity_check"]:
        greet = [f"Welcome to Nebula KnowLab. Before we say anything about {spoken(name)}, we need to confirm which "
                 f"organisation this is, so what follows is industry context."]
        ev = "UNKNOWN"
    elif case == "B" and S["id"] == lib.GENERAL:
        greet = [f"Welcome, {spoken(name)}. We have not classified your organisation yet, so instead of guessing, "
                 f"we start from what every organisation shares.",
                 f"Welcome, {spoken(name)}. We have not classified your organisation yet, so we will not guess."]
        ev = "UNKNOWN"
    elif case == "B" and c["chosen"]:
        greet = [f"Welcome, {spoken(name)}. You told us you work in {where}. We have not verified your activities, "
                 f"so we will not describe them.", f"Welcome, {spoken(name)}, from {where}."]
        ev = "SECTOR_LEVEL"
    elif case == "B" and c["cls_status"] == "TENTATIVE":
        greet = [f"Welcome, {spoken(name)}. You are provisionally listed under {where}, so please correct us if "
                 f"that is wrong.", f"Welcome, {spoken(name)}. Your listing under {where} is provisional.",
                 f"Welcome, {spoken(name)}. Your listing is provisional."]
        ev = "TENTATIVE"
    elif case == "B":
        greet = [f"Welcome, {spoken(name)}. You are listed under {where}. We have no verified details of your "
                 f"activities, so we will not describe them.", f"Welcome, {spoken(name)}, listed under {where}.",
                 f"Welcome, {spoken(name)}."]
        ev = "CLASSIFIED"
    elif S["id"] == lib.GENERAL:
        greet = ["Welcome to Nebula KnowLab. Let's start from what every organisation shares.", "Welcome to Nebula KnowLab."]
        ev = "UNKNOWN"
    else:
        greet = [f"Welcome to Nebula KnowLab. You told us you work in {where}.", "Welcome to Nebula KnowLab."]
        ev = "SECTOR_LEVEL"
    world = lc(spoken(pb["name"])) if pb else lc(spoken(sub_name or S["name"]))
    if pb:
        pain, pain_label, papers = pb["pain"], f"A common challenge in {pb['name'].lower()}", list(pb["unstructured"])
        challenge = [f"Every journey begins with a challenge. In {world}, a common one looks like this. {spoken(pain)}",
                     f"In {world}, a common challenge looks like this. {spoken(pain)}"]
    else:
        pp = c["pains"][0]
        pain, pain_label, papers = short_explanation(pp), "A common challenge", list(c["L"]["records"])
        challenge = [f"Every journey begins with a challenge. A common one looks like this. {spoken(pain)}",
                     f"A common challenge looks like this. {spoken(pain)}"]
    enter = [f"Today, we step inside your world, and travel through its transformation together.",
             "Today, we step inside your world.", ""]
    hook = ["What if all of that information could finally work together? Let's find out, as NEBULA enters through ECI.",
            "Let's see what changes when NEBULA enters, through ECI.", "Now, NEBULA enters, through ECI."]
    cands = [" ".join(x for x in (g, e, ch, h) if x)
             for g in greet if g for e in enter for ch in challenge for h in hook]
    narration = fit(cands, SCENE_TARGET[0])
    intro = [x.replace(f" {spoken(pain)}", "") for x in challenge]
    greet_s = [g.split(". ", 1)[0] + "." if ". " in g else g for g in greet]
    detail_s = [g.split(". ", 1)[1] for g in greet if ". " in g]
    beats = beats_of(narration, [("greet", greet_s), ("detail", detail_s), ("enter", enter), ("challenge", intro),
                                 ("pain", [spoken(pain)]), ("hook", hook)])
    # a new company (case C) is named on screen as the visitor gave it, labelled so; the narration stays the shared
    # sector recording and never says the name
    title = name if (name and not c["identity_check"]) else "Welcome"
    status = None if case == "A" else _GREETING_TAG.get("GIVEN_NAME" if case == "C" and name else ev, EVIDENCE_TEXT.get(ev))
    return _scene(
        "enter_business", "Your world", title, narration, ev,
        dict(name=title, kicker=sub_name or S["name"], sector=S["name"], place=place, logo_url=c["logo"],
             verified=case == "A", status_tag=status, detail=detail, products=products, world=c["world"],
             papers=papers[:8], pain=pain, pain_label=pain_label, pain_tag=INDUSTRY_TAG,
             playbook=(pb or {}).get("id"), playbook_match=(pb or {}).get("match"), playbook_note=(pb or {}).get("note"),
             reveal=c["wd"]["reveal"], beats=beats),
        "push_in", [dict(at=0.02, type="riser"), dict(at=0.3, type="impact")], subtitle=sub_name or S["name"],
        pain_points=[(pb or {}).get("id") or c["pains"][0]["id"]],
    )


def _understand(c: Dict) -> Dict:
    """Scene 2, level 1: Phase 0 (goals and immersion) and Phase 1 (foundation) together."""
    S = c["S"]
    d0, d1 = lib.phase_definition(0), lib.phase_definition(1)
    ex0 = _example(S, 0)
    learn = ["Level one. Before anything changes, NEBULA first learns how your organisation really works: its goals, "
             "people, workflows and systems.",
             "Before anything changes, NEBULA first learns how your organisation really works: its goals, people, "
             "workflows and systems."]
    found = ["Then, through ECI, we lay the foundation: identity, access, governance and integration."]
    close = ["With solid ground beneath us, the first gateway opens.", "The first gateway opens.", ""]
    cands = [" ".join(x for x in (a, ex, b, z) if x)
             for ex in (_for_example(ex0).strip(), "") for a in learn for b in found for z in close]
    narr = fit(cands, SCENE_TARGET[1])
    beats = beats_of(narr, [("learn", learn), ("example", [_for_example(ex0).strip()]), ("found", found), ("close", close)])
    p0, p1 = _phase_payload(c, 0), _phase_payload(c, 1)
    return _scene(
        "understand_establish", "Level 1 · Understand & establish", "Phase 0 + Phase 1", narr, "ILLUSTRATIVE",
        dict(p0=dict(n=0, short=PHASE_SHORT[0], title=d0["title"], line=first_sentence(d0["role"], 600)),
             p1=dict(n=1, short=PHASE_SHORT[1], title=d1["title"], line=first_sentence(d1["role"], 600)),
             understand=["Goals", "People", "Workflows", "Systems", "Challenges", "Constraints", "Outcomes"],
             foundation=["Identity", "Access", "Governance", "Integration", "Data boundaries", "Security"],
             roles=p0.get("roles") or [], records=p1.get("records") or [], examples=[x for x in (ex0, _example(S, 1)) if x],
             example_title=p0["example_title"], cls="ILLUSTRATIVE", tag="Illustrative example", beats=beats),
        "crane_down", [dict(at=0.5, type="stamp")], phase_number=0, phase_numbers=[0, 1],
    )


def _knowledge(c: Dict) -> Dict:
    """Scene 3, level 2: the playbook's unstructured sources become its structured fields, linked and traceable."""
    S, L = c["S"], c["L"]
    pb = _pb(c)
    sources = list(pb["unstructured"]) if pb else list(L["records"])
    fields = list(pb["structured"]) if pb else ["Owner", "Status", "Version", "Due date", "Source", "Approver"]
    gathered = ["Your organisation has gathered years of valuable knowledge. Yet much of it lies scattered across "
                "documents, emails and systems."]
    means = [f"In {lc(spoken(pb['name']))}, that means {spoken_list([lc(spoken(x)) for x in sources[:n]])}."
             for n in (3, 2)] if pb else [f"For you, that means {spoken_list([lc(spoken(x)) for x in sources[:3]])}."]
    means.append("")
    ask = ["What if this knowledge could finally work together?", ""]
    eci = ["Through ECI, NEBULA connects it all, extracting what matters, linking it together, and tracing every "
           "answer to its source, with the right permissions.",
           "Through ECI, NEBULA connects it all, links it together, and traces every answer to its source, with the "
           "right permissions."]
    done = ["Now, it does.", ""]
    cands = [" ".join(x for x in (g, m, q, e, z) if x)
             for m in means for q in ask for g in gathered for e in eci for z in done if (z == "" or q)]
    narr = fit(cands, SCENE_TARGET[2])
    beats = beats_of(narr, [("gathered", gathered), ("means", means), ("ask", ask), ("eci", eci), ("done", done)])
    d = lib.phase_definition(2)
    return _scene(
        "knowledge_flow", "Level 2 · Knowledge", f"Phase 2 — {d['title']}", narr, "ILLUSTRATIVE",
        dict(n=2, short=PHASE_SHORT[2], title=d["title"], line=first_sentence(d["role"], 600), sources=sources[:8],
             fields=fields[:10], steps=["Connect", "Extract", "Link", "Trace", "Permissions"],
             note="Validated with your people  ·  source and version kept  ·  permission-aware",
             playbook=(pb or {}).get("id"), sub_name=(pb or {}).get("name") or S["name"],
             cls="ILLUSTRATIVE", tag="Illustrative example", beats=beats),
        "pan_right", [dict(at=0.4, type="scan")], phase_number=2,
    )


def _assist(c: Dict) -> Dict:
    """Scene 4, level 3."""
    S = c["S"]
    start = ["With knowledge connected, people stop searching, and start asking.", "Now, people stop searching, and start asking."]
    how = ["Contextual assistants understand each role, and answer from approved company knowledge, with every source shown.",
           "Assistants understand each role, and answer from approved knowledge, with every source shown."]
    trust = ["No more digging through folders, inboxes and old files. Every answer can be checked, and every source "
             "opened.", "Every answer can be checked, and every source opened.", ""]
    nxt = ["But answers are only the beginning.", ""]
    cands = [" ".join(x for x in (a, b, ex, tr, z) if x)
             for ex in (_for_example(_example(S, 3)).strip(), "") for tr in trust for a in start for b in how for z in nxt]
    narr = fit(cands, SCENE_TARGET[3])
    beats = beats_of(narr, [("start", start), ("how", how), ("example", [_for_example(_example(S, 3)).strip()]),
                            ("trust", trust), ("next", nxt)])
    return _phase_scene(c, 3, "Level 3 · Assistants", narr, beats)


def _agents(c: Dict) -> Dict:
    """Scene 5, level 4: governed execution, with the playbook's ECI journey for the sub-sector."""
    S = c["S"]
    pb = _pb(c)
    move = ["An organisation needs more than answers. Next, work begins to move. Through ECI, agents carry out "
            "multi-step tasks with approved tools, within clear permissions.",
            "Next, work begins to move. Through ECI, agents carry out multi-step tasks with approved tools, within "
            "clear permissions.",
            "Through ECI, agents carry out multi-step tasks with approved tools, within clear permissions."]
    gate = ["And before anything important is committed, a person approves.", "And a person approves before anything is committed."]
    journey = clean((pb or {}).get("journey") or "")
    examples: List[str] = []
    if journey and not journey.startswith("Phase"):
        first = journey.split(";")[0].split(". ")[0].rstrip(".")
        examples.append(f"In {lc(spoken(pb['name']))}, {spoken(lc(first))}.")
        if "," in first:
            examples.append(f"In {lc(spoken(pb['name']))}, {spoken(lc(first.split(',')[0]))}.")
    if _example(S, 4):
        examples.append(_for_example(_example(S, 4)).strip())
    examples.append("")
    log = ["", "Every step is recorded, so nothing happens out of sight."]
    nxt = ["Now, every team can move together.", ""]
    cands = [" ".join(x for x in (a, g, lg, ex, z) if x)
             for ex in examples for lg in log for a in move for g in gate for z in nxt]
    narr = fit(cands, SCENE_TARGET[4])
    beats = beats_of(narr, [("move", move), ("gate", gate), ("log", log), ("example", examples), ("next", nxt)])
    return _phase_scene(c, 4, "Level 4 · Agents", narr, beats)


def _operations(c: Dict) -> Dict:
    """Scene 6, level 5."""
    S = c["S"]
    view = ["With knowledge and action connected, the whole organisation comes into view."]
    vis = ["Owners, approvals, hand-offs and exceptions become visible, so every team sees what is happening, who owns "
           "the next action, and where attention is needed.",
           "Owners, approvals, hand-offs and exceptions become visible, so every team knows what comes next.",
           "Owners, approvals and hand-offs become visible."]
    keep = ["And ECI works with the systems you already use. It does not replace them.",
            "And ECI works with the systems you already use."]
    nxt = ["So, what could all of this tell us about tomorrow?", ""]
    cands = [" ".join(x for x in (a, b, ex, k, z) if x)
             for ex in (_for_example(_example(S, 5)).strip(), "") for a in view for b in vis for k in keep for z in nxt]
    narr = fit(cands, SCENE_TARGET[5])
    beats = beats_of(narr, [("view", view), ("vis", vis), ("example", [_for_example(_example(S, 5)).strip()]),
                            ("keep", keep), ("next", nxt)])
    return _phase_scene(c, 5, "Level 5 · Operations", narr, beats)


def _finale(c: Dict) -> Dict:
    """Scene 7, level 6: Phase 6 simulation, then the whole transformation, then the closing lock-up (one scene).
    Sector-level wording only, so one recording serves every company of the sector."""
    S = c["S"]
    name = c["name"] if c["case"] != "C" and not c["identity_check"] else ""
    ex6 = _example(S, 6)
    what = ["Finally, with suitable history and validated models, you can explore what-if scenarios before committing "
            "to a change.",
            "Finally, with suitable history and validated models, you can explore what-if scenarios."]
    guard = ["Without that data, it remains a guided discussion."]
    recap = ["From understanding, to connected knowledge, assistance, governed action and coordinated operations, every "
             "level builds on the last.",
             "Every level builds on the last."]
    end = ["This is the transformation NEBULA enables, through ECI."]
    cands = [" ".join(x for x in (a, ex, g, r, e) if x)
             for r in recap for ex in (_for_example(ex6).strip(), "") for a in what for g in guard for e in end]
    narr = fit(cands, SCENE_TARGET[6])
    beats = beats_of(narr, [("what", what), ("example", [_for_example(ex6).strip()]), ("guard", guard), ("recap", recap),
                            ("end", end)])
    p = _phase_payload(c, 6)
    d = lib.phase_definition(6)
    p.update(
        recap=[dict(n=k, short=PHASE_SHORT[k]) for k in range(7)],
        recap_words=["Understood", "Established", "Connected", "Assisted", "Executed", "Coordinated", "Explored"],
        name=name or "Your organisation", logo_url=c["logo"], reveal=c["wd"]["reveal"], world=c["world"],
        tagline="Intelligence connected to the way you work", next_step="Start by understanding your organisation, together.",
        cta="Share your feedback", nebula_logo="/nebula-logo.png", contact=CONTACT,
        guardrail="Only with suitable historical data, integrations and validated models", beats=beats,
        headline="Your own central intelligence.",
    )
    return _scene(
        "simulation_finale", "Level 6 · Simulation & transformation", f"Phase 6 — {d['title']}", narr, "ILLUSTRATIVE", p,
        "orbit", [dict(at=0.4, type="riser"), dict(at=0.75, type="impact")], phase_number=6,
        typography=dict(style="chapter", headline="Phase 6", kicker=PHASE_SHORT[6], title=d["title"]),
    )


def _phase_scene(c: Dict, n: int, act: str, narr: str, beats: Optional[List[Dict]] = None) -> Dict:
    d = lib.phase_definition(n)
    vis = _PHASE_CAMERA[n]
    payload = _phase_payload(c, n)
    payload["beats"] = beats or []
    return _scene(
        PHASE_KIND[n], act, f"Phase {n} — {d['title']}", narr, "ILLUSTRATIVE", payload, vis[0], vis[1],
        subtitle=PHASE_SHORT[n], phase_number=n,
        typography=dict(style="chapter", headline=f"Phase {n}", kicker=PHASE_SHORT[n], title=d["title"]),
    )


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
