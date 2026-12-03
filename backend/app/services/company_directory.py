"""One company-resolution rule for voice, manual search and camera.

A company is identified only by
  1. its exact name (display or legal name, ignoring case, punctuation, '&'/'and' and legal suffixes),
  2. a controlled alias (the table below, plus the trade names stored in Supabase `company_aliases`),
  3. a whole-word beginning of its name that no other listed company shares ("CRI" -> "CRI Pumps").
Anything that fits more than one company is returned as `ambiguous` with the options, for the visitor to choose.
There is no fuzzy or substring guessing. The result's company id is what the presentation is built from.

Nothing here writes to Supabase: the table only decides which existing record a name refers to.
"""
from __future__ import annotations

import re
from typing import Any, Dict, Iterable, List, Optional, Tuple

from app.core.logging import get_logger

logger = get_logger("services.company_directory")

APEX_COCO = "3ed4e1d0-3b6e-42fc-80c0-19394307f484"
APEX_COCO_SOLAR = "6fea4fb3-8468-40c9-bbc6-46c8b106d70e"
THRIVENI = "135e8a7d-fa18-478d-a049-1f067007c860"

# Names shown to visitors where the exhibition list and the stored record use different ones.
DISPLAY_NAMES: Dict[str, str] = {
    APEX_COCO: "Apex Coco",  # master list name; the stored record carries the brand name (Coco Mama)
}

# Other ways people write or say a listed company. Each alias belongs to exactly one company.
ALIASES: Dict[str, List[str]] = {
    "LG Electronics": ["lg", "l g", "lge"],
    "Aqua Group": ["aqua", "aqua pumps", "aquagroup"],
    "KaarTech": ["kaar", "kaar tech", "car tech", "cartech", "kaar technologies"],
    "CRI Pumps": ["cri", "c r i", "c r i pumps", "cri group", "cri groups"],
    "Tata Consultancy Services": ["tcs", "t c s"],
    "Larsen & Toubro": ["l and t", "lt", "l t"],
    "Wipro": ["wipro limited"],
    "Infosys": ["infosys limited"],
    "Thriveni": ["thriveni earthmovers", "thriveni earthmovers and infra"],
    APEX_COCO: ["apex coco", "coco mama", "cocomama"],
    APEX_COCO_SOLAR: [
        "apex coco and solar", "apex coco solar", "apex coco and solar energy", "apex coco solar energy", "apex coco n solar",
    ],
}

# What speech recognition is known to write when the company name is said. Spoken input only, and only when the whole
# utterance is this name: a person saying "Triveni Textiles" or "Thiruveni Textiles" is never taken for Thriveni.
SPEECH_ALIASES: Dict[str, List[str]] = {
    "Thriveni": [
        "triveni", "treveni", "tri veni", "tre veni", "thri veni", "three veni", "tree veni", "tree venny", "triveny", "thriveny", "thrive ni",
        "thriveni group", "triveni group", "triveni earthmovers", "triveni earth movers", "thriveni earth movers",
    ],
    APEX_COCO: ["apex cocoa", "apex koko", "a pex coco", "epics coco", "apex cocco"],
    APEX_COCO_SOLAR: ["apex cocoa and solar", "apex koko and solar", "apex cocoa solar", "apex cocoa and solar energy"],
    "KaarTech": ["car tech", "kar tech", "car deck", "cartech"],
    "CRI Pumps": ["see are eye pumps", "c r i bumps", "cri bumps"],
}

# Names that fit several listed companies: always ask.
AMBIGUOUS: Dict[str, List[str]] = {
    "apex": [APEX_COCO, APEX_COCO_SOLAR],
    # Apex Coco's registered name and Apex Coco & Solar's website (apexcoconuts.com) are the same words
    "apex coconut": [APEX_COCO, APEX_COCO_SOLAR],
    "apex coconuts": [APEX_COCO, APEX_COCO_SOLAR],
}

_LEGAL = re.compile(r"\b(private|pvt|limited|ltd|llp|inc|incorporated|opc|india)\b")
_COMMON = set(
    "global master royal the new sri shri sree india indian national international united universal general modern star "
    "super premier prime best great power tech smart digital first green sun solar south north east west tamil city "
    "coimbatore chennai tirupur tiruppur company group industries engineering textiles mills systems solutions".split()
)
_LEAD_IN = re.compile(
    r"^(?:hi|hello|hey|yes|yeah|so|um|uh|okay|ok)?\s*"
    r"(?:(?:i am|im|we are|were|i work|we work)\s+(?:from|at|with|for)|(?:my|our|the) (?:company|organisation|organization)"
    r"(?: name)? is|this is|it is|its|from|search(?: for)?|company(?: name)?(?: is)?)\s+"
)


# words a visitor uses to correct the name they just said
# ("not" is left out: "Aqua Group, not CRI Pumps" names the company before it; such a sentence is asked about instead)
_CORRECTION = re.compile(r"\b(?:sorry|i mean|i meant|no no|actually|rather|correction|i said|no it is|no its|no)\b")


def norm(text: str) -> str:
    """Comparable form of a name: lower case, '&' = 'and', initials joined by spaces, no punctuation."""
    t = (text or "").lower().replace("&", " and ")
    t = re.sub(r"['’]", "", t)
    t = re.sub(r"[^a-z0-9]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def core(text: str) -> str:
    """`norm` without legal suffixes ("CRI Pumps Private Limited" -> "cri pumps")."""
    return re.sub(r"\s+", " ", _LEGAL.sub(" ", norm(text))).strip() or norm(text)


def joined(text: str) -> str:
    """Initials spoken or printed letter by letter are the same name ("C.R.I. Pumps" = "cri pumps")."""
    return re.sub(r"\b(?:[a-z] ){1,}[a-z]\b", lambda m: m.group(0).replace(" ", ""), text)


def forms(text: str) -> List[str]:
    out: List[str] = []
    for f in (norm(text), core(text)):
        for g in (f, joined(f)):
            if g and g not in out:
                out.append(g)
    return out


class CompanyDirectory:
    """Index over the listed companies. `items` are the orchestrator's master list entries."""

    def __init__(self, items: Iterable[Dict[str, Any]], trade_names: Iterable[Tuple[str, str]] = ()) -> None:
        self.items = list(items)
        self.by_id = {str(i["id"]): i for i in self.items}
        self.names: Dict[str, List[str]] = {}  # normalised name -> ids
        self.aliases: Dict[str, List[str]] = {}
        self.speech: Dict[str, List[str]] = {}
        blocked = set(AMBIGUOUS)
        for it in self.items:
            for nm in (it.get("display_name"), it.get("legal_name")):
                for f in forms(nm or ""):
                    if f not in blocked:
                        self._add(self.names, f, it["id"])
        for table, target in ((ALIASES, self.aliases), (SPEECH_ALIASES, self.speech)):
            for who, words in table.items():
                cid = self._id_of(who)
                if not cid:
                    continue
                for w in words:
                    for f in forms(w):
                        self._add(target, f, cid)
        for cid, alias in trade_names:
            if str(cid) in self.by_id:
                for f in forms(alias):
                    if f not in blocked and len(f) >= 3:
                        self._add(self.aliases, f, str(cid))

    @staticmethod
    def _add(d: Dict[str, List[str]], key: str, cid: str) -> None:
        ids = d.setdefault(key, [])
        if str(cid) not in ids:
            ids.append(str(cid))

    def _id_of(self, who: str) -> Optional[str]:
        if who in self.by_id:
            return who
        for it in self.items:
            if it.get("display_name") == who:
                return str(it["id"])
        return None

    # ------------------------------------------------------------------

    def resolve(self, text: str, source: str = "search") -> Dict[str, Any]:
        """{status: exact|alias|unique|partial|ambiguous|none, company, candidates, matched_on}

        `company` is set only when the whole name (or a controlled alias) was given - or, for typed search and camera
        readings (which apply their own two-distinctive-word rule in local_recognition), a unique beginning. Spoken text
        that matches only the beginning of one name is `partial`: the company is offered as a candidate for the visitor
        to confirm, never selected."""
        raw = norm(text)
        spoken = source == "voice"
        if spoken:
            # a visitor correcting themselves ("Aqua Group, sorry, I mean KaarTech"): the name after the last correction
            # word is the one they mean, when it names a company
            parts = _CORRECTION.split(raw)
            if len(parts) > 1 and parts[-1].strip():
                res = self.resolve(parts[-1].strip(), "voice-tail")
                if res["status"] != "none":
                    return res
        if source == "voice-tail":
            spoken = True
        tries = [raw]
        if spoken:
            stripped = _LEAD_IN.sub("", raw).strip()
            stripped = re.sub(r"\s+(please|company|thanks|thank you)$", "", stripped)
            if stripped and stripped != raw:
                tries.insert(0, stripped)
        for q in tries:
            res = self._whole(q, spoken)
            if res:
                return res
        if spoken:
            res = self._inside(raw)
            if res:
                return res
        for q in tries:
            res = self._beginning(q)
            if res:
                if res["company"] is not None and spoken:
                    # only the beginning of a name was heard or read ("Cauvery" for "Cauvery Nature Cure Centre", "lime"
                    # for "Lime Health Studio"): one word is too weak to identify a company - offer it, never pick it
                    return {"status": "partial", "company": None, "candidates": res["candidates"], "matched_on": res["matched_on"]}
                return res
        if spoken:
            # the first word is clear, the rest was misheard ("Apex Google"): offer the companies it can be, never pick
            for q in tries:
                first = q.split(" ")[0]
                if first in AMBIGUOUS:
                    return self._out("ambiguous", AMBIGUOUS[first], first)
        return self._out("none", [], "")

    def _whole(self, q: str, spoken: bool) -> Optional[Dict[str, Any]]:
        """The whole text is a company name or a controlled alias."""
        qs = forms(q)
        for f in qs:
            if f in AMBIGUOUS:
                return self._out("ambiguous", AMBIGUOUS[f], f)
        for table, status in ((self.names, "exact"), (self.aliases, "alias")):
            for f in qs:
                ids = table.get(f)
                if ids:
                    return self._out(status if len(ids) == 1 else "ambiguous", ids, f)
        if spoken:
            for f in qs:
                ids = self.speech.get(f)
                if ids:
                    return self._out("alias" if len(ids) == 1 else "ambiguous", ids, f)
        return None

    def _inside(self, q: str) -> Optional[Dict[str, Any]]:
        """A spoken sentence that contains one full company name; the longest name wins."""
        best: List[str] = []
        best_name = ""
        padded = f" {joined(q)} "
        found: List[Tuple[int, int, str, List[str]]] = []  # (start, end, name, ids) of every full name in the sentence
        for table in (self.names, self.aliases):
            for name, ids in table.items():
                if len(name) < 5 and " " not in name:
                    continue  # "lg", "cri" inside a sentence are too short to trust
                at = padded.find(f" {name} ")
                if at >= 0:
                    found.append((at, at + len(name) + 1, name, ids))
                    if len(name) > len(best_name):
                        best, best_name = ids, name
        if not best:
            return None
        # two different companies named in one sentence (no correction word): ask rather than guess
        outer = [f for f in found if not any(o is not f and o[0] <= f[0] and f[1] <= o[1] and (o[1] - o[0]) > (f[1] - f[0]) for o in found)]
        distinct = list(dict.fromkeys(i for f in outer for i in f[3]))
        if len(distinct) > 1:
            return self._out("ambiguous", distinct[:4], best_name)
        # "Apex Coco and Solr": the name goes on, and another company's name begins with the same words -> ask
        after = padded.split(f" {best_name} ", 1)[1].strip()
        longer = [c for name, ids in self.names.items() if name.startswith(best_name + " ") for c in ids if c not in best]
        if after and longer:
            return self._out("ambiguous", best + list(dict.fromkeys(longer)), best_name)
        return self._out("alias" if len(best) == 1 else "ambiguous", best, best_name)

    def _beginning(self, q: str) -> Optional[Dict[str, Any]]:
        """Whole-word beginning of a name: unique -> that company, shared -> ask."""
        for f in forms(q):
            if len(f) < 3:
                continue
            ids = []
            for name, cids in self.names.items():
                if name.startswith(f + " "):
                    ids += [c for c in cids if c not in ids]
            if len(ids) == 1 and all(w in _COMMON for w in f.split()):
                # "Global", "Master": one match, but the word alone identifies nobody
                return {"status": "ambiguous", "company": None, "candidates": [self.by_id[ids[0]]], "matched_on": f}
            if len(ids) == 1:
                return self._out("unique", ids, f)
            if ids:
                return self._out("ambiguous", ids[:6], f)
        return None

    def _out(self, status: str, ids: List[str], matched: str) -> Dict[str, Any]:
        found = [self.by_id[i] for i in ids if i in self.by_id]
        if not found:
            return {"status": "none", "company": None, "candidates": [], "matched_on": matched}
        if status != "ambiguous" or len(found) == 1:
            return {"status": status if status != "ambiguous" else "unique", "company": found[0], "candidates": found[:1],
                    "matched_on": matched}
        return {"status": "ambiguous", "company": None, "candidates": found, "matched_on": matched}


def display_name_for(company_id: Optional[str], stored: Optional[str]) -> Optional[str]:
    """Visitor-facing name for a record id."""
    return DISPLAY_NAMES.get(str(company_id or ""), stored)
