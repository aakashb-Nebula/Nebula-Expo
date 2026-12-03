"""Cinematic QA: checks a film plan before it is voiced and rendered, and repairs what it safely can.

Checks
- unsupported figures: any number in narration must appear in the company's own sourced facts
  (phase numbers are spoken as words, so they never trip this); offending sentences are removed;
- banned claims: absolutes and invented outcomes ("guarantee", "zero risk", "100%", "instantly", ...);
- evidence framing: INFERRED / ILLUSTRATIVE / UNKNOWN opportunities must carry their qualifier;
- pacing: scene durations within bounds, total film length within bounds;
- repetition: no two consecutive scenes with the same camera move.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List

from .facts import CompanyFacts

NUM_RE = re.compile(r"\d[\d,.]*\+?")
PHASE_LABEL_RE = re.compile(r"\b(Phase|Stage|Level)s?\s+\d(\s*[–+-]\s*\d)?\b")
BANNED = [
    r"\bguarantee", r"\bzero[- ](risk|downtime|defects?)", r"\b100\s*%", r"\binstant(ly)?\b", r"\bdefinitively\b",
    r"\bseconds instead of hours\b", r"\bwill (save|cut|reduce|increase)\b", r"\bROI of\b", r"%",
    r"\bfully resolved\b", r"\beliminat(e|es|ed)\b",
]
QUALIFIERS = {
    "INFERRED": ["reading of public information", "to confirm", "typically"],
    "ILLUSTRATIVE": ["illustrative", "for example", "not a known issue"],
    "UNKNOWN": ["don't yet know", "together"],
}
CAMERA_ALTS = ["push_in", "pull_back", "pan_left", "pan_right", "crane_up", "crane_down", "orbit", "track_right"]


def _allowed_numbers(f: CompanyFacts) -> set:
    texts: List[str] = [f.overview, f.business_model, f.name, f.legal_name, f.sub_industry, f.industry_label]
    texts += [p["name"] + " " + p.get("description", "") for p in f.products]
    texts += [o["name"] + " " + o.get("description", "") for o in f.operations]
    for o in f.opportunities:
        texts += [o.get("presentation_framing", ""), o.get("title", ""), o.get("description", "")]
        texts += list(o.get("supporting_facts") or [])
    for p in f.eci_phases.values():
        texts += list(p.get("grounded_in") or [])
    found = set()
    for t in texts:
        for m in NUM_RE.findall(t or ""):
            found.add(m.rstrip(".,+"))
    return found


def _split_sentences(text: str) -> List[str]:
    return [s for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s]


def review_plan(plan: Dict[str, Any], f: CompanyFacts) -> Dict[str, Any]:
    issues: List[Dict[str, str]] = []
    fixes: List[Dict[str, str]] = []
    allowed = _allowed_numbers(f)

    for s in plan["scenes"]:
        sid = s.get("scene_id", s["kind"])
        # 1. unsupported figures -> drop the sentence that carries them
        kept = []
        for sent in _split_sentences(s["narration"]):
            # "Phase 2" / "Stage 3" in captions are the journey's own labels, not figures about the company
            bare = PHASE_LABEL_RE.sub("", sent)
            bad = [m.rstrip(".,+") for m in NUM_RE.findall(bare) if m.rstrip(".,+") not in allowed]
            if bad:
                fixes.append(dict(scene=sid, fix=f"removed sentence with unsupported figure(s) {bad}: {sent[:80]}"))
            else:
                kept.append(sent)
        if kept and len(kept) != len(_split_sentences(s["narration"])):
            s["narration"] = " ".join(kept)
        # 1b. the same rule for on-screen text lists in the payload
        pl = s.get("payload") or {}
        for key in ("examples", "callouts", "use_cases", "workflows", "tasks", "steps", "facts"):
            if isinstance(pl.get(key), list):
                keep = [x for x in pl[key] if not isinstance(x, str)
                        or all(m.rstrip(".,+") in allowed for m in NUM_RE.findall(x))]
                if len(keep) != len(pl[key]):
                    fixes.append(dict(scene=sid, fix=f"dropped {len(pl[key]) - len(keep)} on-screen '{key}' item(s) with unsupported figures"))
                    pl[key] = keep
        for key in ("scenario", "title", "framing"):
            v = pl.get(key)
            if isinstance(v, str) and any(m.rstrip(".,+") not in allowed for m in NUM_RE.findall(v)):
                fixes.append(dict(scene=sid, fix=f"removed figures from on-screen '{key}'"))
                pl[key] = NUM_RE.sub("", v).replace("  ", " ").strip()
        # 2. banned claims
        for pat in BANNED:
            if re.search(pat, s["narration"], re.I):
                issues.append(dict(scene=sid, severity="error", issue=f"banned claim pattern '{pat}' in narration"))
        # 3. evidence qualifier on the opportunity
        if s["kind"] in ("opportunity", "challenges"):
            cls = s.get("evidence_level")
            q = QUALIFIERS.get(cls)
            if q and not any(k in s["narration"].lower() for k in q):
                issues.append(dict(scene=sid, severity="error", issue=f"{cls} opportunity narrated without qualifier"))
        # 4. pacing
        # (the master template's combined challenge scene carries up to three challenges and their impact)
        # the master template's seven scenes each carry a whole chapter of the journey (one or two phases)
        combined = s["kind"] == "challenges" or plan.get("template") == "master"
        words = len(re.findall(r"\w+", s["narration"]))
        if words > (125 if combined else 62):
            issues.append(dict(scene=sid, severity="warn", issue=f"narration long ({words} words)"))
        if not (5.5 <= s.get("duration_hint", 0) <= (48 if combined else 24)):
            issues.append(dict(scene=sid, severity="warn", issue=f"duration hint {s.get('duration_hint')} s out of range"))

    # 5. camera repetition
    for a, b in zip(plan["scenes"], plan["scenes"][1:]):
        if a["camera"]["move"] == b["camera"]["move"] and b["camera"]["move"] != "static_lock":
            alt = next(c for c in CAMERA_ALTS if c not in (a["camera"]["move"], b["camera"]["move"]))
            fixes.append(dict(scene=b.get("scene_id", b["kind"]), fix=f"camera {b['camera']['move']} -> {alt} (repeat)"))
            b["camera"]["move"] = alt

    total = sum(s.get("duration_hint", 0) for s in plan["scenes"])
    # the master template always carries all eleven scenes and seven 15-20 s phases, so its bound is longer
    longest = 330 if plan.get("template") == "master" else 260
    if not (70 <= total <= longest):
        issues.append(dict(scene="film", severity="warn", issue=f"total duration {total:.0f} s outside 70-{longest} s"))
    # Identity / evidence consistency: unverified companies must not show VERIFIED scenes.
    if not f.identity_verified and any(s.get("evidence_level") == "VERIFIED" for s in plan["scenes"]):
        issues.append(dict(scene="film", severity="error", issue="VERIFIED scene in an unverified company's film"))

    return {
        "passed": not any(i["severity"] == "error" for i in issues),
        "issues": issues,
        "fixes": fixes,
        "scene_count": len(plan["scenes"]),
        "kinds": [s["kind"] for s in plan["scenes"]],
    }
