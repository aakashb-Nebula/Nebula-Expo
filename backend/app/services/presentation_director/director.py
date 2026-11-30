"""Presentation Director: plans a company's ECI film before anything is rendered or voiced.

Pipeline (each step is a module so it can be tested and reused on its own):
  facts.load_company_facts      Company Intelligence Interpretation
  worlds.direction_for          Domain Visual Direction (world, reveal, transitions, grade, score mood)
  lexicon.lex                   Industry Storytelling context (labelled as context, never as company fact)
  director.plan_film            Cinematic Scene Planning + Camera Direction + Motion + Narration Writing
  qa.review_plan                Cinematic QA (evidence framing, unsupported figures, pacing, repetition)
  assets.attach_keyframes       Visual Asset Generation (optional, cached, free/local providers only)

The director decides which scenes exist. A company with no public information does not get product
scenes or seven phase scenes padded with generic copy; it gets a shorter, honest film.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from app.core.logging import get_logger

from .facts import CompanyFacts, clean, first_sentence, load_company_facts, phrase, possessive, short_label
from .lexicon import lex
from . import nebula_site
from .worlds import direction_for

logger = get_logger("services.presentation_director")

PLAN_VERSION = "director-1.1"
PHASE_WORD = ["Zero", "One", "Two", "Three", "Four", "Five", "Six"]
PHASE_SHORT = ["Goals", "Foundation", "Knowledge", "Assistants", "Agents", "Operations", "Simulation"]
PHASE_KIND = ["phase0_immersion", "phase1_foundation", "phase2_knowledge", "phase3_assistant",
              "phase4_agents", "phase5_operations", "phase6_simulation"]
# Official one-liners (NEBULA catalogue wording, used when a phase row lacks a framework description).
PHASE_LINE = [
    "Business outcomes first, technology second.",
    "Unify the data and standardise the work.",
    "Free what is trapped in documents, emails and people's heads.",
    "Assistants before agents: an assistant answers and drafts, a person decides and acts.",
    "Approved multi-step workflows carry out work across systems, with people signing off.",
    "Several agents coordinate across teams in one operations view, while people make the call.",
    "Try changes in a model before committing to them in the real world.",
]
WORDS_PER_SECOND = 2.55  # Kokoro af_sarah at 1.08x, measured on previous films
EVIDENCE_TAG = {
    "CONFIRMED": "Confirmed · public source",
    "INFERRED": "Inferred from public information",
    "ILLUSTRATIVE": "Illustrative scenario",
    "UNKNOWN": "To be discovered together",
}


# ---------------------------------------------------------------- narration helpers (Narration Writing)

def spoken_list(items: List[str], n: int = 3) -> str:
    xs = [x for x in items if x][:n]
    if not xs:
        return ""
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " and " + xs[-1]


def lc(s: str) -> str:
    """Lower-case a leading word unless it looks like an acronym or a proper noun pair."""
    if not s:
        return s
    w = s.split(" ", 1)[0]
    if w == "A":  # the article, not an acronym
        return "a" + s[1:]
    if w.isupper() or (len(w) > 1 and w[1:].lower() != w[1:]):
        return s
    return s[0].lower() + s[1:]


def sentence(s: str) -> str:
    s = clean(s).rstrip(" .;:,")
    return (s[0].upper() + s[1:] + ".") if s else ""


def estimate_duration(text: str, floor: float = 6.5) -> float:
    words = len(re.findall(r"\w+", text))
    return round(max(floor, words / WORDS_PER_SECOND + 1.9), 1)


def phase_title(f: CompanyFacts, n: int) -> str:
    p = f.eci_phases.get(n) or {}
    name = clean(p.get("phase_name") or (f.framework_phases.get(n) or {}).get("name") or "")
    m = re.match(r"Phase\s*\d+\s*[:\-–]\s*(.+?)(\s*\(.*\))?$", name)
    return (m.group(1) if m else name or PHASE_SHORT[n]).strip()


def phase_line(f: CompanyFacts, n: int) -> str:
    p = f.eci_phases.get(n) or {}
    desc = p.get("framework_description") or (f.framework_phases.get(n) or {}).get("description") or ""
    return first_sentence(desc, 150) if desc else PHASE_LINE[n]


def phase_examples(f: CompanyFacts, n: int) -> List[str]:
    p = f.eci_phases.get(n) or {}
    xs = [clean(x, 110) for x in (p.get("company_specific_examples") or []) if x]
    if not xs and p.get("company_specific_focus"):
        xs = [clean(p["company_specific_focus"], 110)]
    return xs


def has_company_phase(f: CompanyFacts, n: int) -> bool:
    return bool(phase_examples(f, n))


# Wording when the company has no verified product to name (limited / no-information films).
def doc_subject(f: CompanyFacts, L: Dict) -> str:
    return f.products[0]["name"] if f.products else f"{L['doc']['title']} (sample)"


def ask_for(f: CompanyFacts, L: Dict) -> str:
    if f.products:
        return L["ask"].format(product=f.products[0]["name"])
    return f"Where is the latest {L['doc']['title'].lower()}, and what does it say?"


def voice_for(f: CompanyFacts, L: Dict) -> str:
    if f.products:
        return L["voice_q"].format(product=f.products[0]["name"])
    return f"Read me the key points from the latest {L['doc']['title'].lower()}."


# ---------------------------------------------------------------- the director

class PresentationDirector:
    def plan_for_presentation(self, presentation: Any) -> Dict[str, Any]:
        facts = load_company_facts(presentation)
        return self.plan(facts)

    def plan(self, f: CompanyFacts) -> Dict[str, Any]:
        d = direction_for(f)
        L = lex(d["world"])
        scenes: List[Dict[str, Any]] = []
        add = scenes.append

        add(self._identity(f, d))
        add(self._world(f, d, L))
        if f.data_level == "rich" and (len(f.operations) >= 2 or len(f.products) >= 3):
            add(self._motion(f, d, L))
        add(self._opportunity(f, d, L))
        sec = nebula_site.sector_for(d["world"], f.selected_domain_id)
        nb = self._nebula(f, d, sec)
        if nb:
            add(nb)
        add(self._eci_enters(f, d, L))

        # Phase 0 to 6, every phase explained in the official NEBULA wording (sector journey where the site has
        # one). Company-specific examples lead when they exist; otherwise the site's own example is shown and
        # labelled as coming from NEBULA's journey, never as a fact about the company.
        site_phases = nebula_site.phases_for(sec)
        for n in range(7):
            add(self._phase(f, d, L, n, site_phases[n] if n < len(site_phases) else None, sec))

        add(self._voice(f, d, L))
        if f.data_level != "none":
            add(self._finale(f, d, L))
        add(self._final(f, d))

        for i, s in enumerate(scenes):
            s["scene_number"] = i + 1
            s["scene_id"] = f"S{i + 1:02d}-{s['kind'].upper().replace('_', '-')}"
            s.setdefault("duration_hint", estimate_duration(s["narration"]))
        self._assign_transitions(scenes, d)

        plan = {
            "version": PLAN_VERSION,
            "company": {
                "id": f.company_id, "name": f.name, "legal_name": f.legal_name,
                "data_level": f.data_level, "identity_verified": f.identity_verified,
                "enrichment_status": f.enrichment_status or "NOT_ENRICHED",
                "industry_label": f.industry_label, "sub_industry": f.sub_industry,
                "hq_city": f.hq_city, "logo_url": f.logo_url,
            },
            "direction": d,
            "scenes": scenes,
            "total_duration_hint": round(sum(s["duration_hint"] for s in scenes), 1),
        }
        from .qa import review_plan  # local import keeps module graph acyclic
        plan["qa"] = review_plan(plan, f)
        try:
            from .assets import attach_keyframes
            plan["assets"] = attach_keyframes(plan)
        except Exception as exc:  # noqa: BLE001 - optional media never blocks a film
            logger.warning("director: keyframe step skipped: %s", exc)
            plan["assets"] = {"provider": "none", "error": str(exc)}
        return plan

    # ------------------------------------------------------------ scenes

    def _identity(self, f: CompanyFacts, d: Dict) -> Dict:
        kicker = f.sub_industry or f.industry_label or d["world_label"]
        if f.identity_verified:
            place = f", from {f.hq_city}" if f.hq_city else ""
            narr = f"This is {f.name}. {sentence(phrase(kicker) + place)}"
            ev = "VERIFIED"
        elif f.data_level == "limited":
            narr = (f"This film is for {f.name}. We could not fully verify your public records, "
                    f"so what follows is drawn from your sector and clearly marked as illustrative.")
            ev = "UNVERIFIED"
        else:
            narr = (f"This film is for {f.name}. We found no public details we could verify, "
                    f"so instead of guessing, we will show how E C I would start: with your goals.")
            ev = "UNVERIFIED"
        return dict(
            kind="identity_reveal", act="I · Identity", title=f.name, subtitle=kicker,
            purpose="Open on the company itself, in a reveal that belongs to its industry.",
            narrative="The company's name and mark arrive the way their own material behaves.",
            visual_concept=f"{d['reveal_style'].replace('_', ' ')} reveal of the "
                           f"{'logo' if f.logo_url else 'wordmark'} on a {d['world_label'].lower()} atmosphere",
            composition="Centred lockup, generous negative space, low horizon light; kicker line beneath.",
            camera=dict(move="push_in", intensity=0.5),
            elements=["logo or wordmark", "kicker (sub-industry)", "place line", "atmospheric light"],
            animation=f"{d['reveal_style']} over ~2.5 s, kicker types on after the mark settles",
            typography=dict(style="display", headline=f.name, kicker=kicker, place=f.hq_city),
            narration=narr, evidence_level=ev, industry_context=d["world_label"],
            payload=dict(name=f.name, legal_name=f.legal_name, kicker=kicker, place=f.hq_city,
                         logo_url=f.logo_url, reveal=d["reveal_style"], verified=f.identity_verified),
            cues=[dict(at=0.02, type="riser"), dict(at=0.24, type="impact")],
        )

    def _world(self, f: CompanyFacts, d: Dict, L: Dict) -> Dict:
        products = [p["name"] for p in f.products]
        verified = f.identity_verified and bool(products or f.overview)
        if verified:
            lead = f"{possessive(f.name)} range includes {spoken_list(products, 3)}." if products else sentence(first_sentence(f.overview, 180))
            seg = f" It serves {spoken_list([phrase(s) for s in f.customer_segments], 3)}." if f.customer_segments else ""
            sites = [l["name"] for l in f.locations if l.get("name")]
            loc = f" Its work runs from {spoken_list(sites, 2)}." if len(sites) >= 2 else ""
            narr = lead + seg + loc
            ev = "VERIFIED"
        else:
            narr = (f"In {d['world_label'].lower()}, work moves between {L['place']}, the people who run it, "
                    f"and the records it leaves behind. This is the world E C I is built for.")
            ev = "INDUSTRY_CONTEXT"
        return dict(
            kind="their_world", act="I · Their world", title="Their world",
            subtitle=f.sub_industry or d["world_label"],
            purpose="Show what the company actually does, in a world that looks like its industry.",
            narrative="A wide establishing view of the operating world, with the real product range named in it.",
            visual_concept=f"{d['world_label']} world: {', '.join(d['motifs'][:3])}",
            composition="Layered depth: foreground motif, mid-ground process, far horizon light; labels anchored in space.",
            camera=dict(move="crane_down", intensity=0.6),
            elements=(products[:6] or d["motifs"]) + (["industry context label"] if not verified else []),
            animation="World assembles in depth; product names settle onto their places one by one.",
            typography=dict(style="editorial", headline=f.name if verified else d["world_label"],
                            kicker="What they do" if verified else "Industry context"),
            narration=narr, evidence_level=ev, industry_context=d["world_label"],
            payload=dict(world=d["world"], items=products[:6], segments=f.customer_segments[:3],
                         sites=[l["name"] for l in f.locations][:4], verified=verified,
                         context_label=None if verified else "Industry context · not company-specific"),
            cues=[dict(at=0.4, type="swell")],
            keyframe=dict(role="establishing", world=d["world"], motifs=d["motifs"]),
        )

    def _motion(self, f: CompanyFacts, d: Dict, L: Dict) -> Dict:
        ops = f.operations[:5]
        stages = [dict(name=o["name"], detail=clean(o.get("description"), 80)) for o in ops]
        if len(stages) < 3:
            stages += [dict(name=p["name"], detail=clean(p.get("description"), 80)) for p in f.products[:3 - len(stages) + 1]]
        names = [phrase(s["name"]) for s in stages]
        narr = (f"Behind it: {spoken_list(names, 4)}. Each step creates documents, decisions "
                f"and know-how that the next step depends on.")
        return dict(
            kind="business_in_motion", act="II · Business in motion", title="The business in motion",
            subtitle="Documented operations",
            purpose="Show the company's documented operations as one connected flow.",
            narrative="A travelling shot along the company's real operating stages; each stage leaves records behind.",
            visual_concept=f"Process line through {L['noun']} stages with records peeling off each station",
            composition="Horizontal journey, stations on a gentle perspective curve; records drift to a lower band.",
            camera=dict(move="track_right", intensity=0.8),
            elements=[s["name"] for s in stages] + ["records trail"],
            animation="Camera tracks stage to stage; each station lights as narration names it; records accumulate.",
            typography=dict(style="label", headline="The business in motion", kicker="Documented operations"),
            narration=narr, evidence_level="VERIFIED", industry_context=d["world_label"],
            payload=dict(world=d["world"], stages=stages[:5], records=L["records"][:6]),
            cues=[dict(at=0.3, type="whoosh")],
            keyframe=dict(role="process", world=d["world"], motifs=d["motifs"]),
        )

    def _opportunity(self, f: CompanyFacts, d: Dict, L: Dict) -> Dict:
        o = f.primary
        if not o:
            narr = (f"We don't yet know {possessive(f.name)} priorities, and we won't pretend to. "
                    f"Finding them, together, is exactly where E C I begins.")
            return dict(
                kind="opportunity", act="II · The opportunity", title="An open question",
                subtitle="What matters most to you?",
                purpose="Be honest that priorities are unknown; turn that into the invitation.",
                narrative="A single open question held in space, waiting for the visitor's answer.",
                visual_concept="Open question mark built from scattered records, unresolved",
                composition="Single centred question, scattered fragments orbiting slowly.",
                camera=dict(move="static_lock", intensity=0.2),
                elements=["open question", "record fragments"], animation="Fragments drift without settling.",
                typography=dict(style="statement", headline="What matters most to you?", kicker="To be discovered together"),
                narration=narr, evidence_level="UNKNOWN", industry_context=d["world_label"],
                payload=dict(cls="UNKNOWN", tag=EVIDENCE_TAG["UNKNOWN"], title="What matters most to you?",
                             framing="", facts=[], records=L["records"][:6]),
                cues=[dict(at=0.4, type="tick")],
            )
        cls = o.get("evidence_classification", "ILLUSTRATIVE")
        framing = clean(o.get("presentation_framing") or o.get("description") or o.get("title"), 260)
        title = clean(o.get("title"), 70)
        if cls == "CONFIRMED":
            narr = f"On the public record: {lc(framing)}"
        elif cls == "INFERRED":
            narr = f"{sentence(framing)} That is our reading of public information, to confirm with your team."
        else:
            narr = f"An illustrative scenario, not a known issue: {lc(framing)}"
        narr = sentence(narr) if not narr.endswith((".", "?", "!")) else narr
        facts = [clean(x, 120) for x in (o.get("supporting_facts") or [])][:2] if cls in ("CONFIRMED", "INFERRED") else []
        return dict(
            kind="opportunity", act="II · The opportunity", title=title, subtitle=EVIDENCE_TAG[cls],
            purpose="Introduce the company's most relevant opportunity at its true evidence level.",
            narrative="The records from the previous scene converge on one theme; its evidence label stays on screen.",
            visual_concept="Records and signals converge into a single focal theme with an evidence seal",
            composition="Off-centre focal subject (rule of thirds), evidence seal top-left of the subject, facts as footnotes.",
            camera=dict(move="push_in", intensity=0.9 if cls == "CONFIRMED" else 0.5),
            elements=[title, EVIDENCE_TAG[cls]] + facts,
            animation="Records converge, title writes on, evidence seal stamps; cited facts slide in as footnotes.",
            typography=dict(style="statement", headline=title, kicker=EVIDENCE_TAG[cls]),
            narration=narr, evidence_level=cls, industry_context=d["world_label"],
            payload=dict(cls=cls, tag=EVIDENCE_TAG[cls], title=title, framing=framing, facts=facts,
                         function=(o.get("business_function") or "").replace("_", " "), records=L["records"][:6]),
            cues=[dict(at=0.5, type="hit" if cls == "CONFIRMED" else "tick")],
        )

    def _nebula(self, f: CompanyFacts, d: Dict, sec: Optional[Dict]) -> Optional[Dict]:
        """What NEBULA brings: the site's own sector intro, solution areas and four delivery steps."""
        steps = nebula_site.delivery_steps()
        if not sec and not steps:
            return None
        intro_full = (sec or {}).get("nebula_intro") or nebula_site.general_journey().get("introduction", "")
        intro = first_sentence(intro_full, 220)
        spoken_intro = intro.split(":")[0]  # "...bring AI onto the shop floor" (the list after the colon stays on screen)
        sols = nebula_site.relevant_solutions(sec, f.corpus(), f.operations, 3)
        if sols:
            names = spoken_list([lc(x["title"]).replace("&", "and") for x in sols], 3)
            mid = (f" For {f.name}, a first conversation could cover {names}." if f.identity_verified
                   else f" In {(sec or {}).get('name', 'your sector').replace('&', 'and')}, NEBULA typically builds {names}.")
        else:
            mid = ""
        narr = (f"{sentence(spoken_intro)}{mid} We discover it together, lay the foundation, build it with your team, "
                f"and your team owns it.")
        return dict(
            kind="nebula_brings", act="III · What NEBULA brings", title="What NEBULA brings",
            subtitle=(sec or {}).get("name") or "Enterprise Transformation",
            purpose="Say who NEBULA is and connect its real services for this sector to the company.",
            narrative="NEBULA's mark, its sector promise, the solution areas that fit this company, and how it delivers.",
            visual_concept="NEBULA logo plate; three proposed solution cards linked to the company's own operations; four-step delivery rail",
            composition="Logo and promise top-left; solution cards in a row; delivery rail along the bottom.",
            camera=dict(move="push_in", intensity=0.4),
            elements=["Nebula KnowLab logo"] + [x["title"] for x in sols] + [x["title"] for x in steps],
            animation="Logo settles, promise writes on, cards rise one by one, the delivery rail lights step by step.",
            typography=dict(style="editorial", headline="Software built around your business",
                            kicker="What NEBULA brings"),
            narration=narr, evidence_level="NEBULA_SERVICES", industry_context=d["world_label"],
            payload=dict(nebula_logo="/nebula-logo.png", sector=(sec or {}).get("name", ""), intro=intro,
                         solutions=sols, steps=steps, company=f.name, verified=f.identity_verified,
                         headline="Software built around your business, not your business bent around software.",
                         source="Nebula KnowLab · official site"),
            cues=[dict(at=0.1, type="swell")],
        )

    def _eci_enters(self, f: CompanyFacts, d: Dict, L: Dict) -> Dict:
        frags = ([p["name"] for p in f.products[:3]] + [o["name"] for o in f.operations[:2]]) or L["records"][:5]
        narr = (f"To carry this through, Nebula KnowLab has its own product: E C I, the Enterprise Chat Interface. "
                f"An organisation-internal A I workbench that learns from {possessive(f.name)} own documents, "
                f"systems and people.")
        return dict(
            kind="eci_enters", act="III · ECI enters", title="ECI", subtitle="Enterprise Chat Interface",
            purpose="Introduce ECI as the layer that gathers the scattered material of the previous scenes.",
            narrative="The same fragments are drawn into the ECI mark, which opens into the workspace.",
            visual_concept="Gravitational pull of the company's fragments into the ECI core, then the workspace opens",
            composition="Fragments enter from frame edges toward a centred core; core blooms into the app window.",
            camera=dict(move="pull_back", intensity=0.7),
            elements=frags + ["ECI core", "ECI workspace"],
            animation="Fragments spiral inward (outExpo), core pulse, window unfolds from the core.",
            typography=dict(style="display", headline="ECI", kicker="Enterprise Chat Interface"),
            narration=narr, evidence_level="NEBULA_PRODUCT", industry_context=d["world_label"],
            payload=dict(fragments=frags[:6], name=f.name, nebula_logo="/nebula-logo.png",
                         by="A Nebula KnowLab product"),
            cues=[dict(at=0.01, type="suck"), dict(at=0.2, type="impact")],
        )

    def _phase(self, f: CompanyFacts, d: Dict, L: Dict, n: int, sp: Optional[Dict] = None,
               sec: Optional[Dict] = None) -> Dict:
        p = f.eci_phases.get(n) or {}
        cls = p.get("evidence_classification") or ("ILLUSTRATIVE" if p else "FRAMEWORK")
        if not f.identity_verified and cls in ("CONFIRMED", "INFERRED"):
            cls = "ILLUSTRATIVE"
        ex = phase_examples(f, n)
        sp = sp or {}
        # Official NEBULA phase title and explanation (site JOURNEYS); the analysis wording is only a fallback.
        title = clean(sp.get("title") or "") or phase_title(f, n)
        expl = clean(sp.get("explanation") or "")
        # the lead sentence keeps each phase to one idea; the full explanation stays on screen
        line = first_sentence(expl, 170) if expl else phase_line(f, n)
        site_ex = [clean(x, 120) for x in (sp.get("examples") or []) if x]
        outcome = clean((sp.get("outcomes") or [""])[0], 110)
        sector_name = (sec or {}).get("name") if (sec and sec.get("journey")) else None
        example_title = None
        if ex:
            lead = f"For {f.name}" if cls in ("CONFIRMED", "INFERRED") else f"For example, at {f.name}"
            company = f" {lead}: {lc(ex[0]).rstrip('.')}."
        elif site_ex:
            company = f" In practice, that can mean {lc(site_ex[0]).rstrip('.')}."
            ex = site_ex[:2]
            cls = "FRAMEWORK"
            example_title = (f"From NEBULA's {sector_name.split(',')[0].lower()} journey" if sector_name
                             else "From NEBULA's transformation journey")
        else:
            company = ""
        extra = ""
        if n == 0:
            extra = " Every journey starts here, with an eight-hour immersion, and each phase unlocks the next."
        elif n == 6:
            extra = " Not every organisation needs every phase at once: each step pays for the next."
        narr = f"Phase {PHASE_WORD[n]}, {PHASE_SHORT[n]}: {lc(title)}. {sentence(line)}{extra}{company}"
        if len(re.findall(r"\w+", narr)) > 62 and company:
            narr = f"Phase {PHASE_WORD[n]}, {PHASE_SHORT[n]}: {lc(title)}. {sentence(line)}{company}"
        product = doc_subject(f, L)
        payload: Dict[str, Any] = dict(phase=n, short=PHASE_SHORT[n], title=title, line=line, examples=ex[:3],
                                       workflows=[clean(w, 70) for w in (p.get("workflows") or [])][:4],
                                       use_cases=[clean(u, 90) for u in (p.get("use_cases") or [])][:3],
                                       outcome=outcome, example_title=example_title,
                                       cls=cls, tag=("NEBULA journey · example" if cls == "FRAMEWORK" and ex
                                                     else EVIDENCE_TAG.get(cls, "ECI framework")))
        spec = PHASE_VISUAL[n]
        if n == 0:
            depts = []
            for o in f.operations:
                dep = o.get("department") or ""
                if dep and dep.lower() not in [x.lower() for x in depts]:
                    depts.append(dep)
            payload["roles"] = depts[:5] if len(depts) >= 3 else L["roles"]
            payload["roles_are_company"] = len(depts) >= 3
            tasks: List[str] = []
            for x in payload["workflows"] + payload["use_cases"] + [clean(e, 90) for e in ex]:
                if x and x.lower() not in [y.lower() for y in tasks]:
                    tasks.append(x)
            payload["tasks"] = tasks[:5] or ["Task and frequency mapping by role", "Where AI fits, and what it is worth"]
        elif n == 1:
            payload["records"] = L["records"]
            payload["records_label"] = "Typical records in " + d["world_label"].lower()
        elif n == 2:
            doc = dict(L["doc"])
            doc["subject"] = product
            payload["document"] = doc
            payload["callouts"] = (ex + payload["use_cases"])[:4] or doc["sections"][:3]
        elif n == 3:
            payload["role"] = L["role_short"]
            payload["question"] = ask_for(f, L)
            payload["answer"] = (f"Here is what the {L['doc']['title'].lower()} and related records say, "
                                 f"with each source cited. Please confirm before acting on it.")
            payload["sources"] = [f"{L['doc']['title']} · {product}" if f.products else L["doc"]["title"], L["records"][2], L["records"][4]]
        elif n == 4:
            steps = payload["workflows"] or [f"Gather {L['records'][0].lower()}", "Check against the standard",
                                             "Prepare the update", "Route for approval"]
            payload["steps"] = steps[:4]
            payload["systems"] = L["systems"][:4]
            payload["gate"] = f"{L['role_short']} approval"
        elif n == 5:
            lanes = [o["name"] for o in f.operations][:4] or L["roles"][:4]
            payload["lanes"] = lanes
            payload["lanes_are_company"] = bool(f.operations)
        elif n == 6:
            payload["twin"] = L["twin"]
            payload["scenario"] = (ex[0] if ex else (payload["use_cases"] or ["Test a change before committing to it"])[0])
        return dict(
            kind=PHASE_KIND[n], act=f"IV · Phase {n}", title=f"Phase {n} — {title}", subtitle=PHASE_SHORT[n],
            phase_number=n,
            purpose=spec["purpose"], narrative=spec["narrative"], visual_concept=spec["concept"],
            composition=spec["composition"], camera=dict(move=spec["camera"], intensity=0.7),
            elements=spec["elements"] + ex[:2], animation=spec["animation"],
            typography=dict(style="chapter", headline=f"Phase {n}", kicker=PHASE_SHORT[n], title=title),
            narration=narr, evidence_level=cls, industry_context=d["world_label"], payload=payload,
            cues=spec["cues"],
        )

    def _phase_path(self, f: CompanyFacts, d: Dict, phases: List[int]) -> Dict:
        names = [PHASE_SHORT[n] for n in phases]
        if len(phases) == 1:
            n = phases[0]
            narr = f"Phase {PHASE_WORD[n]}, {PHASE_SHORT[n]}. {phase_line(f, n)}"
        else:
            narr = (f"From there, the path is the same for every organisation, and paced by what you learn: "
                    f"{spoken_list([x.lower() for x in names], 6)}. Each phase pays for the next.")
        return dict(
            kind="phase_path", act="IV · The path", title="Phases " + ", ".join(str(n) for n in phases),
            subtitle=" · ".join(names), phase_number=phases[0], phases=phases,
            purpose="Show the remaining ECI phases as one journey, without inventing company examples.",
            narrative="A single path with a station per phase; each station states the official one-liner.",
            visual_concept="Ascending path of phase stations, lit in sequence",
            composition="Diagonal path bottom-left to top-right, stations alternate above/below the line.",
            camera=dict(move="pan_right", intensity=0.6),
            elements=[f"Phase {n}: {PHASE_SHORT[n]}" for n in phases], animation="Path draws on; stations light in sequence.",
            typography=dict(style="chapter", headline="The path", kicker="ECI framework"),
            narration=narr, evidence_level="FRAMEWORK", industry_context=d["world_label"],
            payload=dict(phases=[dict(n=n, short=PHASE_SHORT[n], title=phase_title(f, n), line=phase_line(f, n))
                                 for n in phases]),
            cues=[dict(at=0.3, type="whoosh")],
        )

    def _connected(self, f: CompanyFacts, d: Dict, L: Dict) -> Dict:
        q = ask_for(f, L)
        narr = ("Phase by phase, the pieces connect. Records, documents and people's know-how answer one "
                "question together, and every answer shows where it came from.")
        return dict(
            kind="connected_intelligence", act="V · Connected", title="Connected intelligence",
            subtitle="One question, every source",
            purpose="Show information, systems and know-how answering one question together.",
            narrative="A question travels to each system and returns with a cited piece of the answer.",
            visual_concept="Radial constellation of the company's typical systems around one question; cited answer assembles",
            composition="Question at centre-left, systems on an arc to the right, answer card assembles beneath the question.",
            camera=dict(move="pan_left", intensity=0.5),
            elements=L["systems"] + ["question", "cited answer"],
            animation="Query pulses travel out along arcs; each system returns a source chip that docks into the answer.",
            typography=dict(style="label", headline="One question, every source", kicker="Connected intelligence"),
            narration=narr, evidence_level="ILLUSTRATIVE", industry_context=d["world_label"],
            payload=dict(question=q, systems=L["systems"], systems_label="e.g. systems like these"),
            cues=[dict(at=0.14, type="ping"), dict(at=0.2, type="ping"), dict(at=0.26, type="ping")],
        )

    def _voice(self, f: CompanyFacts, d: Dict, L: Dict) -> Dict:
        q = voice_for(f, L)
        narr = (f"And when hands are busy, {L['role']} can simply ask. Orion, the voice of E C I, "
                f"answers from {possessive(f.name)} own knowledge, and shows its sources.")
        return dict(
            kind="voice_orion", act="V · Orion", title="Orion", subtitle="Voice, where the work happens",
            purpose="Show voice interaction in the place this company's people actually work.",
            narrative=f"{L['role_short']} on {L['place']} asks aloud; the waveform becomes text, then a cited answer.",
            visual_concept=f"Close, warm shot at {L['place']}: live waveform, transcript, answer with source chips",
            composition="Left: speaker silhouette and waveform; right: transcript and answer card. Shallow depth.",
            camera=dict(move="rack_focus", intensity=0.6),
            elements=["waveform", "transcript", "answer", "source chips"],
            animation="Waveform follows the spoken line; words land in the transcript; answer types with citations.",
            typography=dict(style="conversation", headline="Orion", kicker="Voice, where the work happens"),
            narration=narr, evidence_level="NEBULA_PRODUCT", industry_context=d["world_label"],
            payload=dict(role=L["role_short"], place=L["place"], question=q,
                         answer=f"From the {L['doc']['title'].lower()}: the relevant section is shown, with its source.",
                         sources=[L["doc"]["title"], L["records"][1]]),
            cues=[dict(at=0.4, type="blip")],
        )

    def _platform(self, f: CompanyFacts, d: Dict) -> Dict:
        mapped = []
        for s in f.nebula_services:
            n = clean(s.get("service_name"))
            if n and n not in mapped:
                mapped.append(n)
        narr = ("Underneath, one platform: knowledge, assistants, agents and operations, under one governance layer. "
                "People stay in charge of every critical decision, and the capability stays in-house.")
        return dict(
            kind="platform_reveal", act="VI · Platform", title="The ECI platform", subtitle="Governed. Owned. Yours.",
            purpose="Reveal the platform and the governance commitments behind every earlier scene.",
            narrative="The scenes so far collapse into layers of one platform, wrapped by governance.",
            visual_concept="Exploded architectural stack of ECI layers, then reassembled under a governance ring",
            composition="Isometric stack centre; layer names left; governance commitments right.",
            camera=dict(move="crane_up", intensity=0.6),
            elements=["Knowledge", "Assistants", "Agents", "Operations", "Simulation", "Governance"] + mapped[:3],
            animation="Layers separate vertically, labels write on, governance ring closes around the stack.",
            typography=dict(style="display", headline="One platform", kicker="Governed. Owned. Yours."),
            narration=narr, evidence_level="NEBULA_PRODUCT", industry_context=d["world_label"],
            payload=dict(layers=["Foundation", "Knowledge", "Assistants", "Agents", "Operations", "Simulation"],
                         principles=["People stay in charge of every critical decision",
                                     "Capability you own: skills and systems stay in-house",
                                     "Role-based enablement with every delivery",
                                     "Each phase pays for the next"],
                         mapped_services=mapped[:4]),
            cues=[dict(at=0.03, type="riser"), dict(at=0.34, type="impact")],
        )

    def _finale(self, f: CompanyFacts, d: Dict, L: Dict) -> Dict:
        o = f.primary
        theme = clean(o.get("title"), 70) if o else ""
        # a title cut for the screen ("…") is not read out half: the narration then refers to it instead
        goal = "progress" if not theme else ("progress on this opportunity" if theme.endswith("…") else f"progress on {phrase(theme)}")
        narr = (f"Same {L['noun']}, now connected. Knowledge that was scattered is one question away, "
                f"and {goal} is measured against the baseline set in Phase Zero.")
        return dict(
            kind="transformation_finale", act="VI · Transformation", title="The same world, connected",
            subtitle="Measured against your Phase 0 baseline",
            purpose="Return to the opening world and show it connected, without invented numbers.",
            narrative="The world from scene two reappears; an intelligence layer threads through it and stays.",
            visual_concept="Before/after on the same world: scattered → threaded by ECI light; baseline marker",
            composition="Same framing as 'Their world' for continuity; a wipe line travels left to right.",
            camera=dict(move="pull_back", intensity=0.7),
            elements=["same world", "ECI threads", "baseline marker", theme or "goals"],
            animation="Wipe reveals the connected state; threads pulse once; baseline marker settles.",
            typography=dict(style="statement", headline="Now connected", kicker="Measured against your Phase 0 baseline"),
            narration=narr, evidence_level="ILLUSTRATIVE", industry_context=d["world_label"],
            payload=dict(world=d["world"], theme=theme, items=[p["name"] for p in f.products[:6]],
                         cls=(o or {}).get("evidence_classification", "UNKNOWN")),
            cues=[dict(at=0.2, type="swell")],
        )

    def _final(self, f: CompanyFacts, d: Dict) -> Dict:
        first = nebula_site.first_step_line() or "An eight-hour immersion that trains your people and maps where AI saves time."
        narr = (f"{f.name}, and E C I, built with Nebula KnowLab. The next step is Phase Zero: "
                f"{lc(first).rstrip('.').replace('AI', 'A I')}. Let's talk about where you're starting.")
        return dict(
            kind="final_lockup", act="VII · End card", title=f"{f.name} × ECI", subtitle="Built with Nebula KnowLab",
            purpose="A memorable company × ECI × NEBULA end card with the next step.",
            narrative="The company mark and ECI meet on one line; NEBULA signs beneath; the next step is stated.",
            visual_concept="Three-mark lockup on a slow light bloom; the brand transition plays once more as the seal",
            composition="Company mark left, × centre, ECI right; NEBULA KnowLab underneath; CTA bottom.",
            camera=dict(move="static_lock", intensity=0.1),
            elements=["company mark", "ECI", "Nebula KnowLab", "Start with Phase Zero"],
            animation="Marks slide together, light bloom, CTA fades in and holds.",
            typography=dict(style="display", headline=f"{f.name} × ECI", kicker="Intelligence connected to the way you work"),
            narration=narr, evidence_level="NEBULA_PRODUCT", industry_context=d["world_label"],
            payload=dict(name=f.name, logo_url=f.logo_url, reveal=d["reveal_style"],
                         tagline="Intelligence connected to the way you work", cta="Start with Phase Zero",
                         next_step=first, nebula_logo="/nebula-logo.png",
                         contact="contact@nebulaknowlab.com  ·  +91 82209 95005"),
            cues=[dict(at=0.4, type="impact")],
        )

    # ------------------------------------------------------------ transitions

    def _assign_transitions(self, scenes: List[Dict], d: Dict) -> None:
        """Signature transition at act changes, quieter cuts inside an act, never the same twice in a row."""
        sig = d["signature_transition"]
        quiet = ["dissolve", "push_left", "match_cut", "dip_to_black"]
        prev = None
        for i, s in enumerate(scenes):
            if i == len(scenes) - 1:
                s["transition_out"] = dict(type="none", duration=0.0)
                continue
            nxt = scenes[i + 1]
            act_change = s["act"].split(" · ")[0] != nxt["act"].split(" · ")[0]
            if nxt["kind"] == "eci_enters":
                t = "converge"  # fragments are pulled into the ECI core
            elif act_change:
                t = sig
            else:
                t = quiet[i % len(quiet)]
            if t == prev:
                t = quiet[(i + 1) % len(quiet)]
            s["transition_out"] = dict(type=t, duration=0.9 if t == sig else 0.6)
            prev = t


PHASE_VISUAL = [
    dict(purpose="Show Phase 0 as a real working session: goals first, tasks mapped by role, a baseline set.",
         narrative="A goals board fills as role-by-role tasks are mapped; a baseline line is drawn under it.",
         concept="Immersion board: role swimlanes, task cards pinned, a baseline ruler drawn",
         composition="Board fills frame at a slight angle; roles as rows on the left; baseline along the bottom.",
         camera="push_in", elements=["goals", "roles", "task cards", "ROI baseline"],
         animation="Cards are pinned row by row; the baseline ruler draws left to right.", cues=[dict(at=0.6, type="tick")]),
    dict(purpose="Show scattered records becoming one trusted foundation.",
         narrative="Records fall from every direction and stack into one ordered layer.",
         concept="Scattered records settle into a single foundation slab with ordered rows",
         composition="Records rain into a low, wide slab in the lower third; slab glows when complete.",
         camera="crane_down", elements=["records", "foundation layer", "guardrails"],
         animation="Records drop with gravity and snap to rows; guardrail rails slide in.", cues=[dict(at=0.5, type="stamp")]),
    dict(purpose="Show ECI actually reading a company-relevant document and citing it.",
         narrative="A sample document is scanned; callouts link its sections to company questions.",
         concept="Enlarged sample document with scan line and four evidence callouts",
         composition="Document left-of-centre at 3/4 angle; callouts to the right with leader lines.",
         camera="push_in", elements=["sample document", "scan line", "callouts"],
         animation="Scan line sweeps; each callout anchors to a line and writes its label.", cues=[dict(at=0.4, type="scan")]),
    dict(purpose="Show an assistant answering a frontline question with citations; a person decides.",
         narrative="A role asks a real-work question in the ECI workspace; the answer arrives cited.",
         concept="ECI workspace chat: question, typed answer, source chips, 'you decide' affordance",
         composition="App window centred with slight perspective; chat column on the right half.",
         camera="rack_focus", elements=["ECI window", "question", "answer", "sources"],
         animation="Question types in, thinking shimmer, answer streams, source chips pop.", cues=[dict(at=0.5, type="send")]),
    dict(purpose="Show a multi-step agent workflow pausing at a human approval gate.",
         narrative="Steps execute across systems; the flow stops at a gate until a person approves.",
         concept="Workflow rail with step nodes across system lanes; approval gate with stamp",
         composition="Left-to-right rail across the frame; gate at two-thirds; stamp lands on the gate.",
         camera="track_right", elements=["steps", "systems", "approval gate"],
         animation="A pulse runs node to node, halts at the gate, stamp lands, pulse continues.", cues=[dict(at=0.62, type="stamp")]),
    dict(purpose="Show coordinated operations: several lanes, one view, a trade-off surfaced to a human.",
         narrative="Lanes of work run in parallel; agents flag a trade-off; a person makes the call.",
         concept="Operations view: parallel lanes, agent markers, one highlighted trade-off card",
         composition="Wide control-room framing; lanes stacked; decision card rises centre-right.",
         camera="pull_back", elements=["lanes", "agents", "trade-off", "human decision"],
         animation="Lanes flow; two agent markers meet; decision card rises; human check settles it.", cues=[dict(at=0.55, type="ping")]),
    dict(purpose="Show a change tested in a model before it is made for real.",
         narrative="The company's world becomes a wireframe twin; a what-if is tried and compared.",
         concept="Wireframe digital twin of the world with branching what-if scenarios",
         composition="Twin centred; scenario branches fan right; comparison strip below.",
         camera="orbit", elements=["digital twin", "what-if", "comparison"],
         animation="World dissolves to wireframe; branches grow; one branch is chosen.", cues=[dict(at=0.4, type="riser")]),
]


presentation_director = PresentationDirector()


def plan_film_for(presentation: Any) -> Optional[Dict[str, Any]]:
    try:
        return presentation_director.plan_for_presentation(presentation)
    except Exception as exc:  # noqa: BLE001 - film planning must never break the visitor flow
        logger.error("director: planning failed for %s: %s", getattr(presentation, "company_name", "?"), exc,
                     exc_info=True)
        return None


__all__ = ["presentation_director", "plan_film_for", "PresentationDirector", "short_label"]
