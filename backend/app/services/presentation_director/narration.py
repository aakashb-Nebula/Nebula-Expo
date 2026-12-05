"""The presentation narration: one connected story told by the exhibition narrator (Kokoro af_sarah).

Round 14: the narrator explains each moment of the presentation to the visitor as a presenter would: what is on the
screen, what it means for an organisation, and how it leads to what comes next. Every line belongs to one caption beat
(one moment of the presentation) and is built only from what that moment already shows: its caption, its on-screen
statement and supporting line, the sector library's own terms (operations, records, fields, teams, examples) and
NEBULA's phase names. Nothing is invented: no capability, service, process, figure or company claim.

The narration leads the timing. A stage's beats follow the narrator: each beat (its caption, and the visuals keyed to
it) begins when the narrator begins its line, so what is said always matches what is on screen. Lines follow each
other with natural pauses; the stage's fixed length is filled by spreading the spare time over those pauses. A line is
never sped up or cut: when a stage's story would not fit, the longest lines take a shorter wording of the same idea
(fullest first, the caption itself last).

Round 15: the story is told as one guided journey (a personal welcome, then each phase picking up where the last one
ended, closing on the invitation to stay connected); every shorter wording is still a told story, never the caption,
and a visitor's own lines (their name, their business) are recorded and measured before the film starts, so every
beat is timed by the narrator's real speech (master_template.measure_voice).
"""
from __future__ import annotations

import itertools
import json
import os
import pathlib
import re
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

PAUSE = 0.55  # seconds of quiet between two lines (a breath between two ideas)
READ_CPS = 16.0  # a caption stays on screen at least as long as it takes to read (characters per second)
READ_CPS_STEPS = (READ_CPS, 17.0)  # relaxed only when no story wording would fit otherwise; 17 is the owner's limit
WELCOME_PAUSE = 1.2  # after the welcome: the Welcome clears and the light cut opens Phase 0 (levels.ts S1_CUT + EXIT)
END_GAP = 0.25  # the last line ends at least this long before the stage's captions end
MAX_EXTRA_PAUSE = 2.5  # spare time added to one pause at most (the rest stays at the end of the stage)
# how much a second of each line is worth when the stage's wordings are chosen: the visitor's personal welcome and the
# close (which hands over to the contact form), and the lines that name what the picture shows (Phase 0's outcomes,
# Phase 1's conflicting records) keep their fuller wording first
WEIGHT = {"greet": 3.0, "end": 2.0, "o1": 1.5, "chaos": 1.5}

# speech length (to the last word) of a line in af_sarah at the narration pace, fitted on 145 measured lines
# (letters, words, clause marks, sentence ends, constant); measured lengths replace it once a line is recorded
_COEF = (0.0568, 0.0541, 0.1498, 0.1519, -0.2269)
# Final round: margin for a line timed before it is recorded and said later in the film: above the largest estimate error
# measured on a company's closing line (2.09 s over 365 recorded closes, 2026-12-05)
UNRECORDED_MARGIN = 2.5
_EST_MARGIN = 0.5  # Round 15 (was 0.3): above the estimate's 95th-percentile error (0.48 s on 453 recorded lines)
_MEASURED_PATH = pathlib.Path(__file__).resolve().parents[2] / "content" / "voice_line_seconds.json"
_MEASURED: Dict[str, float] = {}

# what the English narrator can read (Latin scripts, punctuation, currency and letter-like symbols); anything else (for
# example a company's line of work recorded in Japanese) is never given to the voice
UNREADABLE = re.compile(r"[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F\u20A0-\u20CF\u2100-\u214F]")


def readable(text: str) -> bool:
    return not UNREADABLE.search(text or "")


WORD_NUM = {"0": "Zero", "1": "One", "2": "Two", "3": "Three", "4": "Four", "5": "Five", "6": "Six"}


# ------------------------------------------------------------------ speech length


_LOADED_FROM: List[Any] = [None]  # the file the measurements were read from (read once, not on every lookup)


def _load() -> None:
    if _LOADED_FROM[0] == (_MEASURED_PATH, id(_MEASURED)):
        return
    _LOADED_FROM[0] = (_MEASURED_PATH, id(_MEASURED))
    if _MEASURED_PATH.exists():
        try:
            _MEASURED.update(json.loads(_MEASURED_PATH.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            pass


def reload() -> None:
    _MEASURED.clear()
    _LOADED_FROM[0] = None


def line_key(text: str) -> str:
    import hashlib

    return hashlib.sha1(re.sub(r"\s+", " ", text.strip()).encode("utf-8")).hexdigest()[:16]


def estimate(text: str) -> float:
    a, b, c, d, e = _COEF
    return (a * len(re.sub(r"[^A-Za-z0-9]", "", text)) + b * len(text.split()) + c * len(re.findall(r"[,;:]", text))
            + d * len(re.findall(r"[.!?](\s|$)", text)) + e)


def speech_seconds(text: str) -> float:
    """How long the narrator takes to say `text` (to its last word): measured when recorded, else estimated with a
    margin. Nothing to say (a silent beat) takes no time."""
    if not (text or "").strip():
        return 0.0
    _load()
    m = _MEASURED.get(line_key(text))
    return m if m is not None else estimate(text) + _EST_MARGIN


def is_measured(text: str) -> bool:
    """the line's length is known from its recording (not an estimate); a silent beat needs no recording"""
    if not (text or "").strip():
        return True
    _load()
    return line_key(text) in _MEASURED


_SAVE_LOCK = threading.Lock()


def save_measurements(values: Dict[str, float]) -> None:
    """Add measured lengths. Merged with what is on disk (another process, such as the pre-recording script or a second
    backend, may have added lines meanwhile) and replaced atomically, so no measurement is ever lost."""
    _load()
    new = {line_key(k): round(v, 3) for k, v in values.items()}
    _MEASURED.update(new)
    if not new:
        return
    with _SAVE_LOCK:
        disk: Dict[str, float] = {}
        try:
            if _MEASURED_PATH.exists():
                disk = json.loads(_MEASURED_PATH.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            disk = {}
        disk.update(_MEASURED)
        _MEASURED.update(disk)
        tmp = _MEASURED_PATH.with_name(f"{_MEASURED_PATH.name}.{os.getpid()}.tmp")
        tmp.write_text(json.dumps(disk, indent=0, sort_keys=True), encoding="utf-8")
        for attempt in range(5):
            try:
                os.replace(tmp, _MEASURED_PATH)
                break
            except PermissionError:  # Windows: a reader has the file open for a moment
                time.sleep(0.05 * (attempt + 1))


# ------------------------------------------------------------------ wording helpers


def spoken_name(name: str) -> str:
    """A company name as a presenter would say it: without bracketed parts and legal suffixes, capitals read as words
    (a name printed in capitals is not spelled letter by letter; acronyms stay). Empty when too long to say in passing."""
    n = re.sub(r"\(.*?\)", " ", name or "")
    n = re.sub(r"[.,]?\s*\b(private\s+limited|pvt\.?\s*ltd\.?|limited|ltd\.?|llp|inc\.?|fzco|fzc|fze|plc)\s*$", "", n, flags=re.I)
    n = re.sub(r"\s+", " ", n).strip(" ,.-")
    if n and n == n.upper():
        # an acronym (no vowel, or two letters) stays spelled; every other word is read as a word
        # (final round: a connecting word inside the name is an ordinary word: "SUGAM GROUP OF COMPANIES" -> "Sugam
        # Group of Companies", not "Group OF Companies")
        small = {"OF", "AND", "THE", "IN", "ON", "AT", "TO", "BY", "FOR", "OR", "AN"}
        n = " ".join(w.lower() if i and w in small else
                     w if len(w) <= 2 or not re.search(r"[AEIOU]", w) else w.capitalize()
                     for i, w in enumerate(n.split()))
    return n if 0 < len(n) <= 48 and readable(n) else ""


def _lcfirst(s: str) -> str:
    return s[:1].lower() + s[1:] if s and not s[:2].isupper() else s


def _say(s: str) -> str:
    """A caption as speech: "Phase 2 · The challenge: …" -> "Phase Two. The challenge: …"; dashes become pauses."""
    s = re.sub(r"\bPhase (\d)\s*[·:]\s*", lambda m: f"Phase {WORD_NUM[m.group(1)]}. ", s)
    s = re.sub(r"\bPhase (\d)\b", lambda m: f"Phase {WORD_NUM[m.group(1)]}", s)
    s = re.sub(r"\s*—\s*", ", ", s)
    s = s.replace("/", " or ")
    return re.sub(r"\s+", " ", s).strip()


def _strip_phase(s: str) -> str:
    return re.sub(r"^Phase \d\s*[·:]\s*", "", s).strip()


def _list(xs: List[str]) -> str:
    xs = [x for x in xs if x]
    if not xs:
        return ""
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " and " + xs[-1]


def _lc(x: str) -> str:
    """a term in running speech: lower case unless it is an acronym (CNC, BOM, WMS)"""
    return " ".join(w if re.match(r"^[A-Z]{2,}", w) else w.lower() for w in x.split())


# ------------------------------------------------------------------ the story, moment by moment
#
# Round 15: one guided journey, told the way a presenter walks a visitor through it. Each phase opens by picking up
# where the last one ended (Phase 0 ends on outcomes, Phase 1 builds the foundation for them, Phase 2 starts from the
# challenge that foundation exposes, Phase 3 puts the knowledge to work for people, Phase 4 turns answers into action,
# Phase 5 shows it in practice, Phase 6 closes and hands over to the contact form). Every wording of a moment says
# what that moment's picture shows: the shorter wordings keep the story (they drop a clause, never the subject), and
# the caption read aloud stays only as the last resort.

Rule = Callable[[str, Dict[str, Any]], List[str]]


def _outs(x: Dict[str, Any]) -> List[str]:
    """the example outcomes Phase 0 raises along its road (their names, as said in running speech)"""
    return [_lc(o.split(" — ")[0].split(" - ")[0]).replace("—", ",") for o in (x.get("outcomes") or [])[:5] if o]


def _greet(c: str, x: Dict[str, Any]) -> List[str]:
    if re.match(r"Welcome, .+ Here is how ECI could work for you\.$", c):
        nm = spoken_name(x.get("name") or "")
        who = f"the team from {nm}" if nm else "your team"
        return [f"Welcome! It's wonderful to have {who} with us today. Let's take a closer look at your organisation, "
                f"and explore how technology can help your business move forward.",
                f"Welcome! It's wonderful to have {who} with us today. Let's explore how technology can help your "
                f"business move forward.",
                f"Welcome! It's wonderful to have {who} with us today. Let's see how ECI could work for you.",
                f"Welcome, and thank you for joining us{', ' + nm if nm else ''}. Let's see how ECI could work for you.",
                # shared by every visitor (recorded in advance): used only when this visitor's own line could not be
                # recorded in time, so the film never waits for it
                GENERIC_WELCOME]
    if c.startswith("Welcome. What follows is industry context"):
        return ["Welcome! It's wonderful to have you with us today. Let's explore how technology can help a business "
                "like yours move forward. What follows is industry context, not a claim about you.",
                "Welcome! It's wonderful to have you with us today. What follows is industry context for a business "
                "like yours, not a claim about you.",
                "Welcome! It's wonderful to have you with us. What follows is industry context, not a claim about you."]
    if c.startswith("First, a word about your organisation"):
        return ["Welcome! It's wonderful to have you with us today. First, a word about your organisation.",
                "Welcome! First, a word about your organisation."]
    return [c]


GENERIC_WELCOME = "Welcome! It's wonderful to have you with us today. Let's see how ECI could work for you."
GENERIC_P0 = "Phase Zero begins with the business itself, and where it wants to go."
GENERIC_END = "This is the transformation NEBULA enables, through ECI. Let's stay connected."


def _p0(c: str, x: Dict[str, Any]) -> List[str]:
    if c == "Every organisation starts from what it does best.":
        return ["Our journey begins with the business itself. Every organisation starts from what it does best, and "
                "Phase Zero asks where it wants to go.",
                "Our journey begins with the business itself, and where it wants to go. That's Phase Zero.",
                "Phase Zero begins with the business itself, and where it wants to go."]
    m = re.match(r"^(.+?) works in (.+)\.$", c)
    if m and not readable(m.group(2)):
        # the line of work is in a script the narrator cannot read: the story names the company only
        nm = spoken_name(m.group(1))
        who = nm or "your business"
        return [f"Our journey begins with {who} itself. That's Phase Zero: start from the business, and where it wants to go.",
                f"Phase Zero begins with {who} itself, and where it wants to go.", GENERIC_P0]
    if m:
        nm = spoken_name(m.group(1))
        if nm:
            return [f"Our journey begins with {nm} itself, in {m.group(2)}. That's Phase Zero: start from the "
                    f"business, and where it wants to go.",
                    f"Phase Zero begins with {nm} itself, in {m.group(2)}, and where it wants to go.",
                    f"Phase Zero begins with {nm}, in {m.group(2)}.", GENERIC_P0]
        return [f"Our journey begins with your business, in {m.group(2)}. That's Phase Zero: start from the business, "
                f"and where it wants to go.", f"Phase Zero begins with your business, in {m.group(2)}."]
    m = re.match(r"^You told us you work in (.+)\.$", c)
    if m:
        return [f"You told us you work in {m.group(1)}, so that's where our journey begins. Phase Zero starts from the "
                f"business, and where it wants to go.",
                f"You told us you work in {m.group(1)}, so that's where Phase Zero begins.",
                f"Phase Zero begins where you work: {m.group(1)}."]
    return [f"Our journey begins with the business itself. {c}", f"Phase Zero begins with the business. {c}"]


def _question(x: Dict[str, Any]) -> Tuple[str, str, str]:
    q = (x.get("question") or "What should this business become in five years?").strip()
    not_ = re.sub(r"[“”\"]", "", x.get("not_") or "an AI-powered company").strip()
    but = (x.get("but") or "measurable business outcomes that create lasting value").strip().rstrip(".")
    return q, _lcfirst(not_), _lcfirst(but)


def _what(c: str, x: Dict[str, Any]) -> List[str]:
    q, not_, but = _question(x)
    m = re.match(r"^Typical work in this sector: (.+)\.$", c)
    lead = f"In this sector, the daily work spans {m.group(1)}." if m and readable(m.group(1)) else ""
    m2 = re.match(r"^Its (business spans|work includes) (.+)\.$", c)
    if m2 and readable(m2.group(2)):
        lead = f"Your {m2.group(1)} {m2.group(2)}."
    ask = f"So here is the real question: {q} Not {not_}, but {but}."
    out = [f"{lead} {ask}"] if lead else []
    return out + [ask, f"So, {_lcfirst(q)} Not {not_}, but measurable outcomes."]


def _o1(c: str, x: Dict[str, Any]) -> List[str]:
    o = _outs(x)
    if len(o) >= 3:
        return [f"Picture outcomes like {o[0]}, {o[1]}, and {o[2]}. They come first, and technology comes second.",
                f"Picture outcomes like {o[0]}, and {o[1]}. Outcomes first; technology second.",
                f"Picture outcomes like {o[0]}. Outcomes first; technology second.",
                "Picture the outcomes that matter. Outcomes first; technology second."]
    return ["Picture the outcomes that matter most. They come first, and technology comes second.",
            "Picture the outcomes that matter. Outcomes first; technology second."]


def _chaos(c: str, x: Dict[str, Any]) -> List[str]:
    # Phase 1 opens on its picture: the systems, each holding its own version of one customer's record
    m = re.match(r"^From (.+) to (.+), every step creates data\.$", c)
    lead = f"From {m.group(1)} to {m.group(2)}, every step creates data." if m else "Every step of the work creates data."
    return [f"Phase One builds the digital foundation. {lead} But it lives in separate systems: one customer, three "
            f"addresses. Which one is right?",
            f"Phase One builds the digital foundation. {lead} But in separate systems: one customer, three addresses.",
            "Phase One builds the digital foundation. Today, every step's data sits in separate systems: one customer, "
            "three addresses.",
            "Phase One builds the digital foundation, because today the data sits in separate systems."]


def _lake(c: str, x: Dict[str, Any]) -> List[str]:
    pf = _lc(x.get("platform") or "unified data platform")
    return [f"So Phase One joins it up. Every system feeds one {pf}, and one agreed version of each record comes out.",
            f"So Phase One joins it up: every system feeds one {pf}, with one agreed version.",
            f"So Phase One joins it all up, in one {pf}."]


def _s1(c: str, x: Dict[str, Any]) -> List[str]:
    return ["Then it climbs, one step at a time: simplify, standardise, digitise, automate, and only then, agentify. "
            "Every phase that follows builds on this foundation.",
            "Then, one step at a time: simplify, standardise, digitise, automate, and then agentify. The next phases "
            "build on it.",
            "One step at a time: simplify, standardise, digitise, automate, then agentify."]


def _gathered(c: str, x: Dict[str, Any]) -> List[str]:
    return ["Phase Two starts with a challenge every organisation knows. Over the years, knowledge piles up in "
            "documents, emails and systems, scattered across people and folders.",
            "Phase Two starts with a familiar challenge: knowledge trapped in documents, emails and systems.",
            "Phase Two: knowledge, trapped in documents, emails and systems."]


def _means(c: str, x: Dict[str, Any]) -> List[str]:
    m = re.match(r"^For example: (.+)\.$", c)
    if m:
        return [f"Think of {_say(m.group(1))}. That's where the know-how lives.", f"Think of {_say(m.group(1))}."]
    m = re.match(r"^In (.+?): (.+)\.$", c)
    if m:
        return [f"In {m.group(1)}, think of {_say(m.group(2))}. That's where the know-how lives.",
                f"In {m.group(1)}, think of {_say(m.group(2))}."]
    return [_say(c)]


def _eci(c: str, x: Dict[str, Any]) -> List[str]:
    f = [_lc(v) for v in (x.get("fields") or [])[:3]]
    out = [f"Now ECI reads every one of them, and pulls out the facts that matter, like {_list(f)}."] if len(f) == 3 else []
    return out + ["Now ECI reads every document, and pulls out the facts that matter.",
                  "ECI reads each one, and pulls out the key facts."]


def _link(c: str, x: Dict[str, Any]) -> List[str]:
    m = re.match(r"^Documents, (\w+) and processes are connected as one graph\.$", c)
    if m:
        return [f"Then it connects documents, {m.group(1)} and processes into one knowledge graph, so knowledge from "
                f"every corner works together.",
                f"Then it connects documents, {m.group(1)} and processes into one knowledge graph.",
                f"It links documents, {m.group(1)} and processes into one graph."]
    return [c]


def _trace(c: str, x: Dict[str, Any]) -> List[str]:
    return ["And every answer points back to its source, while respecting who may see what.",
            "Every answer points back to its source, and respects permissions."]


def _done(c: str, x: Dict[str, Any]) -> List[str]:
    return ["Connected, searchable and traceable: this becomes the brain for every assistant and agent that follows.",
            "This becomes the brain for every assistant and agent that follows.",
            "This becomes the brain for what follows."]


def _start(c: str, x: Dict[str, Any]) -> List[str]:
    return ["Phase Three puts that brain to work for people. A colleague who needs an answer simply asks the "
            "assistant, in plain words.",
            "In Phase Three, a colleague simply asks the assistant a question, in plain words.",
            "In Phase Three, a colleague asks the assistant, in plain words."]


def _how(c: str, x: Dict[str, Any]) -> List[str]:
    return ["The assistant searches approved company knowledge, and answers with its sources, so anyone can check "
            "before acting.",
            "It searches approved company knowledge, and answers with its sources.",
            "It answers from approved knowledge, with its sources."]


def _depts(c: str, x: Dict[str, Any]) -> List[str]:
    m = re.match(r"^(.+) each get their own assistant\.$", c)
    if m:
        return [f"And it isn't just one assistant. {m.group(1)} each get their own, with their own knowledge.",
                "And every team gets its own assistant, with its own knowledge.", "And every team gets its own assistant."]
    m = re.match(r"^Every team gets its own assistant, starting with (.+)\.$", c)
    if m:
        return [f"And every team gets its own assistant, starting with {m.group(1)}, each with its own knowledge.",
                f"And every team gets its own assistant, starting with {m.group(1)}.",
                "And every team gets its own assistant."]
    return [c]


def _asks(c: str, x: Dict[str, Any]) -> List[str]:
    return ["Each team asks its own questions, and every answer comes back with its source.",
            "Each team asks, and every answer shows its source."]


def _next3(c: str, x: Dict[str, Any]) -> List[str]:
    return ["But an assistant only answers; it doesn't act. People still decide, and putting answers to work is the "
            "next step.",
            "But an assistant answers; it doesn't act. That's the next step.",
            "An assistant answers; people still decide."]


def _move(c: str, x: Dict[str, Any]) -> List[str]:
    return ["That's Phase Four: from answers to action. The answer becomes a task, and an agent picks it up, working "
            "through it step by step.",
            "In Phase Four, the answer becomes a task, and an agent picks it up, step by step.",
            "In Phase Four, an agent picks up the task, step by step."]


def _example4(c: str, x: Dict[str, Any]) -> List[str]:
    if c.startswith("The agent spots"):
        return [f"For example, {_lcfirst(c)[:-1]}, using only approved systems.", f"For example, {_lcfirst(c)}"]
    if c == "It works through each step using the approved systems.":
        return ["It works through each step using only the approved systems, within the permissions it has been given.",
                "It works through each step using only approved systems."]
    m = re.match(r"^For example: (.+)$", c)
    if m:
        return [f"For example, {m.group(1)}"]
    return [_say(c)]


def _gate(c: str, x: Dict[str, Any]) -> List[str]:
    return ["Then it stops at the critical step, and waits for a person to approve it.",
            "Then it waits for a person to approve the critical step."]


def _next4(c: str, x: Dict[str, Any]) -> List[str]:
    if c == "Approved, it completes the remaining steps and records each one.":
        return ["Once approved, it completes the remaining steps, and records each one.",
                "Once approved, it finishes the work, and records each step."]
    m = re.match(r"^Approved, (.+)\.$", c)
    if m:
        return [f"Once approved, {m.group(1)}, and every step is recorded.", f"Once approved, {m.group(1)}."]
    return [c]


def _log(c: str, x: Dict[str, Any]) -> List[str]:
    m = re.match(r"^The same pattern serves (.+) agents\.$", c)
    if m:
        return [f"The same pattern serves {m.group(1)} agents, each with a named approver. Autonomy is granted, never "
                f"assumed.",
                f"The same pattern serves {m.group(1)} agents, each with a named approver.",
                f"The same pattern works for {m.group(1)}."]
    if c.startswith("Autonomy is granted, never assumed"):
        return ["The same pattern works for every team. Autonomy is granted, never assumed, and every step stays on record.",
                "Autonomy is granted, never assumed, and every step stays on record."]
    return [_say(c)]


def _view(c: str, x: Dict[str, Any]) -> List[str]:
    return ["Phase Five shows how this works in practice. Several agents, each with its own responsibility, work side "
            "by side in one operations centre.",
            "In Phase Five, agents for each area work side by side, in one operations centre.",
            "In Phase Five, the agents work side by side, in one operations centre."]


def _talk(c: str, x: Dict[str, Any]) -> List[str]:
    m = re.match(r"^(.+) agents share what they see\.$", c)
    if m:
        return [f"{m.group(1)} agents each work toward their own goal, and share what they see.",
                f"{m.group(1)} agents each have a goal, and share what they see."]
    if c == "Each team's agent works toward its own goal and shares updates.":
        return ["Each team's agent works toward its own goal, and they share what they see.",
                "Each team's agent has its own goal, and they share updates."]
    return [c]


def _vis(c: str, x: Dict[str, Any]) -> List[str]:
    return ["Owners, approvals and hand-offs stay visible, and anything outside the rules is escalated to a person.",
            "Owners, approvals and hand-offs stay visible; exceptions go to people."]


def _trade(c: str, x: Dict[str, Any]) -> List[str]:
    return ["And when goals pull in different directions, a person weighs the trade-off and makes the call. Agents "
            "coordinate; people decide.",
            "A person weighs the trade-off and makes the call. Agents coordinate; people decide.",
            "When goals conflict, a person makes the call."]


def _keep(c: str, x: Dict[str, Any]) -> List[str]:
    m = re.match(r"^Potential outcome: (.+), with the systems you already use\.$", c)
    if m:
        return [f"The potential outcome: {m.group(1)}, with the systems you already use. A possibility, not a promise.",
                f"The potential outcome: {m.group(1)}, with the systems you already use."]
    return [c]


def _what6(c: str, x: Dict[str, Any]) -> List[str]:
    body = _strip_phase(c)
    see = "so you can see the impact of a change before you make it."
    m = re.match(r"^A digital twin mirrors (.+)\.$", body)
    if m:
        return [f"Finally, Phase Six: a digital twin that mirrors {m.group(1)}, {see}",
                f"Finally, Phase Six: a digital twin that mirrors {m.group(1)}.",
                f"Finally, Phase Six: a digital twin of {m.group(1)}."]
    if body.startswith("A digital model of how the organisation runs"):
        return [f"Finally, Phase Six: a digital model of how the organisation runs, built on its own history, {see}",
                "Finally, Phase Six: a digital model of how the organisation runs, built on its own history.",
                "Finally, Phase Six: a digital model of how the organisation runs."]
    return [f"Finally, Phase Six. {body}"]


def _example6(c: str, x: Dict[str, Any]) -> List[str]:
    cheap = "The cheapest mistake is the one made in the model."
    m = re.match(r"^Model (.+), find (.+), test demand — before committing\.$", c)
    if m:
        return [f"You could model {m.group(1)}, find {m.group(2)}, or test demand, all before committing. {cheap}",
                f"You could model {m.group(1)}, find {m.group(2)}, or test demand, all before committing.",
                f"You could model {m.group(1)}, or find {m.group(2)}, before committing."]
    if c == "Try a change in the model, compare the outcomes, then decide.":
        return [f"Try a change in the model, compare the outcomes, and only then decide. {cheap}",
                "Try a change in the model, compare the outcomes, and only then decide.",
                "Test a change in the model first, then decide."]
    m = re.match(r"^For example: (.+)$", c)
    if m:
        return [f"For example, {m.group(1)} {cheap}", f"For example, {m.group(1)}"]
    return [_say(c)]


def _guard(c: str, x: Dict[str, Any]) -> List[str]:
    return ["Of course, it needs good history and validated models; until then, it guides the discussion.",
            "It needs good history and validated models; until then, it guides discussion.",
            "It needs good history and validated models, or it only guides discussion."]


def _recap(c: str, x: Dict[str, Any]) -> List[str]:
    return ["Seven phases, one journey: outcomes, a digital foundation, connected knowledge, assistants, agents, "
            "coordinated operations and simulation. Each builds on the one before.",
            "Seven phases, one journey, each building on the one before.",
            "Seven phases, one journey."]


def _end(c: str, x: Dict[str, Any]) -> List[str]:
    # the close hands over to what follows on the last screen: the "Let's Stay Connected" contact form
    m = re.match(r"^This is the transformation NEBULA can enable for (.+), through ECI\.$", c)
    nm = spoken_name(m.group(1)) if m else ""
    if nm:
        return [f"This is the transformation NEBULA can enable for {nm}, through ECI. We'd love to hear where you'd like "
                f"to begin, so let's stay connected.",
                f"This is the transformation NEBULA can enable for {nm}, through ECI. Let's stay connected.",
                f"That's what NEBULA can enable for {nm}, through ECI. Let's stay connected.",
                f"That's what NEBULA can enable for {nm}, through ECI.", GENERIC_END]
    return ["This is the transformation NEBULA enables, through ECI. We'd love to hear where you'd like to begin, so "
            "let's stay connected.",
            GENERIC_END,
            "That's what NEBULA enables, through ECI. Let's stay connected."]


RULES: Dict[Tuple[str, str], Rule] = {
    ("welcome_foundation", "greet"): _greet, ("welcome_foundation", "p0"): _p0, ("welcome_foundation", "what"): _what,
    ("welcome_foundation", "o1"): _o1,
    ("phase1_foundation", "chaos"): _chaos, ("phase1_foundation", "lake"): _lake, ("phase1_foundation", "s1"): _s1,
    ("knowledge_flow", "gathered"): _gathered, ("knowledge_flow", "means"): _means, ("knowledge_flow", "eci"): _eci,
    ("knowledge_flow", "link"): _link, ("knowledge_flow", "trace"): _trace, ("knowledge_flow", "done"): _done,
    ("phase3_assistant", "start"): _start, ("phase3_assistant", "how"): _how, ("phase3_assistant", "depts"): _depts,
    ("phase3_assistant", "asks"): _asks, ("phase3_assistant", "next"): _next3,
    ("phase4_agents", "move"): _move, ("phase4_agents", "example"): _example4, ("phase4_agents", "gate"): _gate,
    ("phase4_agents", "next"): _next4, ("phase4_agents", "log"): _log,
    ("phase5_operations", "view"): _view, ("phase5_operations", "talk"): _talk, ("phase5_operations", "vis"): _vis,
    ("phase5_operations", "trade"): _trade, ("phase5_operations", "keep"): _keep,
    ("simulation_finale", "what"): _what6, ("simulation_finale", "example"): _example6, ("simulation_finale", "guard"): _guard,
    ("simulation_finale", "recap"): _recap, ("simulation_finale", "end"): _end,
}


def wordings(kind: str, beat: str, caption: str, ctx: Dict[str, Any]) -> List[str]:
    """The narrator's wordings of one moment, fullest first; for a caption beat the caption itself (as speech) is last."""
    rule = RULES.get((kind, beat))
    out = rule(caption, ctx) if rule else []
    out = [re.sub(r"\s+", " ", w).strip() for w in out if w and w.strip()]
    if caption:
        # the caption read aloud is always the very last resort (never a story wording that happens to equal it)
        fallback = _say(caption)
        out = [w for w in out if w != fallback] + [fallback]
    seen: List[str] = []
    for w in out:
        if w not in seen and readable(w):  # a wording the narrator cannot read is never offered to the voice
            seen.append(w)
    return seen


# ------------------------------------------------------------------ the narration leads the stage


def lead_schedule(kind: str, beats: List[Dict[str, Any]], window: float,
                  ctx: Optional[Dict[str, Any]] = None) -> Tuple[List[Dict[str, Any]], Dict[str, float]]:
    """The stage's narration, and when each beat begins.

    `beats`: [{id, caption}] in order. Returns (script, beat_at): script = [{beat, text, start, speech, choice, options,
    alternatives, over}] (start in seconds into the stage's caption window); beat_at = {beat id: start}. Every beat,
    the first included, begins with its own line (Round 15: Phase 1 no longer opens on a separate chapter line).
    """
    ctx = ctx or {}
    # Final round: a line recorded only while the film plays (a later stage's company line, such as the close in Phase 6)
    # is timed before its recording exists, with a margin above every estimate error seen so far (UNRECORDED_MARGIN), so
    # its real recording always fits the time it was given
    late_margin = ctx.get("unrecorded_margin")

    def sec(text: str) -> float:
        if late_margin is not None and (text or "").strip() and not is_measured(text):
            return estimate(text) + float(late_margin)
        return speech_seconds(text)

    items = list(beats)
    has_intro = (kind, "_intro") in RULES
    if has_intro:
        items = [dict(id="_intro", caption="")] + items
    # a beat with no wording the narrator can read is silent: its caption is still shown for its reading time
    opts = [wordings(kind, b["id"], b["caption"], ctx) or [""] for b in items]
    if ctx.get("measured_only"):
        # Round 15: the film starts now and a line still being recorded would not be ready: only recorded wordings
        # (a beat keeps its unrecorded ones only when it has nothing recorded at all)
        opts = [[w for w in o if is_measured(w)] or o for o in opts]
    choice = [0] * len(items)
    base_gaps = [WELCOME_PAUSE if items[i]["id"] == "greet" else PAUSE for i in range(len(items) - 1)]
    beat_ids = [i for i, b in enumerate(items) if b["id"] != "_intro"]
    pace = {"cps": READ_CPS}  # the reading floor in use (relaxed only when the story would not fit otherwise)

    def read_time(i: int) -> float:
        # at least 3 s, and long enough to read (the captions' own rule: master_template MIN_CAPTION_SECONDS)
        cap = items[i]["caption"]
        lines = 1 + (len(cap) > 84)  # a caption longer than 84 characters is shown as two lines (caption_track)
        return max(3.05 * lines, len(cap) / pace["cps"]) if cap else 0.0

    def plan_gaps() -> List[float]:
        # a beat lasts at least as long as its caption takes to read: a short line is followed by a longer pause
        g = list(base_gaps)
        for i in range(len(g)):
            if i in beat_ids and not (i == 0 and has_intro):
                g[i] = max(g[i], read_time(i) - sec(opts[i][choice[i]]))
        return g

    def need() -> float:
        g = plan_gaps()
        total = sum(sec(opts[i][choice[i]]) for i in range(len(items))) + sum(g)
        last = len(items) - 1  # the last caption too: it stays until the end of the stage
        return max(total, total - sec(opts[last][choice[last]]) + max(sec(opts[last][choice[last]]), read_time(last)))

    limit = window - END_GAP

    def best(allow_caption: bool) -> bool:
        # Round 15: the combination of wordings that tells the most story within the stage (every combination is
        # tried: a stage has a few hundred at most). Story time counts, weighted for the lines that carry the
        # visitor's own welcome and close and the ones that name what the picture shows; the caption read aloud only
        # when `allow_caption` (no story wording fits at any reading floor)
        ranges = [range(len(o) if allow_caption or len(o) < 2 else len(o) - 1) for o in opts]
        found = None
        for combo in itertools.product(*ranges):
            choice[:] = combo
            if need() > limit + 1e-6:
                continue
            value = sum(WEIGHT.get(items[i]["id"], 1.0) * sec(opts[i][c]) for i, c in enumerate(combo))
            if found is None or value > found[0] + 1e-9:
                found = (value, combo)
        if found is None:
            choice[:] = [len(r) - 1 for r in ranges]  # the shortest wordings (reported as an overrun if still too long)
            return False
        choice[:] = found[1]
        return True

    # a story wording at the normal reading floor; else the same with a slightly quicker reading floor (long captions,
    # such as a long company name in the close: never under 3 s a caption); only then a caption read aloud
    for cps in READ_CPS_STEPS:
        pace["cps"] = cps
        if best(False):
            break
    else:
        best(True)
    # last resort before an overrun: shorter breaths between lines (never under 0.3 s)
    for breath in (0.45, 0.35, 0.3):
        if need() <= limit + 1e-6:
            break
        base_gaps[:] = [WELCOME_PAUSE if items[i]["id"] == "greet" else breath for i in range(len(items) - 1)]
    over = need() > limit + 1e-6
    gaps = plan_gaps()
    # spare time: spread over the pauses (unhurried beats), at most MAX_EXTRA_PAUSE each; the rest ends the stage calmly
    spare = max(0.0, limit - need())
    extra = min(MAX_EXTRA_PAUSE, spare / max(1, len(gaps) + 1)) if gaps else 0.0
    script: List[Dict[str, Any]] = []
    beat_at: Dict[str, float] = {}
    t = 0.0
    for i, b in enumerate(items):
        text = opts[i][choice[i]]
        dur = sec(text)
        script.append(dict(beat=b["id"], text=text, start=round(t, 3), speech=round(dur, 3), options=len(opts[i]),
                           choice=choice[i], alternatives=opts[i], over=over, read_cps=pace["cps"]))
        if b["id"] != "_intro":
            # Phase 1's first picture is on screen as the slide opens, while the narrator names the chapter
            beat_at[b["id"]] = 0.0 if has_intro and i == 1 else round(t, 3)
        t += dur + (gaps[i] + extra if i < len(gaps) else 0.0)
    return script, beat_at
