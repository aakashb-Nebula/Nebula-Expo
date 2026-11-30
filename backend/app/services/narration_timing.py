"""Speech timing for narration: which word is spoken when, and the caption phrases built from it.

Source of truth: Kokoro's own duration predictor (see scripts/build_timed_kokoro.py). Every phoneme's time comes from
the model that produced the audio, so nothing here is estimated. A caption word keeps its display spelling ("ECI")
while its spoken form ("E C I") is what was synthesised.

Alignment: phonemes arrive grouped by spaces. Each display token has an expected number of such groups (its spoken form
phonemised on its own). When the totals agree the mapping is one to one. espeak sometimes joins short words in context
("of the" -> one group), so otherwise a small monotone alignment on the phonemes is used, and any phrase whose words
could not be matched is marked `exact: false`: the film then shows it without word highlighting.
"""
from __future__ import annotations

import difflib
import re
from functools import lru_cache
from typing import Any, Callable, Dict, List, Optional, Tuple

Token = Tuple[str, str]  # (display, spoken)
MAX_PHRASE_CHARS = 84
_STRESS = re.compile("[ˈˌː]")
_NON_WORD = re.compile(r"[^\w]", re.UNICODE)
_SPEECH = re.compile("[\\wˈˌːˑᵻɐ]", re.UNICODE)


def caption_text(text: str) -> str:
    """Narration text as it should be read on screen (letter-spaced acronyms closed up)."""
    t = re.sub(r"\bE C I\b", "ECI", text or "")
    t = re.sub(r"\bA I\b", "AI", t)
    return re.sub(r"\s+", " ", t).strip()


def tokens_for(text: str, spoken_form: Callable[[str], str]) -> List[Token]:
    """Display tokens with their spoken form. Symbols without speech (a dash, a dot) join the word before them."""
    out: List[Token] = []
    for tok in caption_text(text).split(" "):
        if tok == "&":
            out.append((tok, "and"))
        elif not re.search(r"\w", tok):
            if out:
                disp, sp = out[-1]
                out[-1] = (disp + " " + tok, sp if sp.endswith((",", ".", ":", ";")) else sp + ",")
        else:
            out.append((tok, spoken_form(tok)))
    return out


def phoneme_words(timings: List[Any]) -> List[Dict[str, Any]]:
    """Group model timings into words (phonemes between spaces). Trailing marks do not extend a word's end."""
    words: List[Dict[str, Any]] = []
    cur: Optional[Dict[str, Any]] = None
    for x in timings:
        if x.phoneme == " ":
            if cur:
                words.append(cur)
            cur = None
            continue
        speech = bool(_SPEECH.match(x.phoneme))
        if cur is None:
            if not speech:
                continue  # stray mark: part of the pause after the previous word
            cur = {"ph": "", "s": x.start, "e": x.end}
        if speech:
            cur["ph"] += x.phoneme
            cur["e"] = x.end
    if cur:
        words.append(cur)
    return words


def _norm(ph: str) -> str:
    return _NON_WORD.sub("", _STRESS.sub("", ph))


def align(tokens: List[Token], words: List[Dict[str, Any]], phonemize: Callable[[str], str]) -> List[Dict[str, Any]]:
    """One timed entry per display token: {t, s, e, ok}."""

    @lru_cache(maxsize=4096)
    def iso(spoken: str) -> Tuple[str, ...]:
        return tuple(g for g in (_norm(x) for x in phonemize(spoken).split()) if g)

    expected = [iso(sp) or ("",) for _, sp in tokens]
    flat = [(i, g) for i, gs in enumerate(expected) for g in gs]
    got = [_norm(w["ph"]) for w in words]
    pair: Dict[int, List[int]] = {i: [] for i in range(len(tokens))}
    lost = [False] * len(tokens)
    if len(flat) == len(words):
        for j, (i, _) in enumerate(flat):
            pair[i].append(j)
    else:
        n, m, gap = len(flat), len(words), 0.62
        cost = [[0.0] * (m + 1) for _ in range(n + 1)]
        back = [[0] * (m + 1) for _ in range(n + 1)]
        for a in range(1, n + 1):
            cost[a][0], back[a][0] = a * gap, 1
        for b in range(1, m + 1):
            cost[0][b], back[0][b] = b * gap, 2
        sim: Dict[Tuple[str, str], float] = {}
        for a in range(1, n + 1):
            for b in range(1, m + 1):
                key = (flat[a - 1][1], got[b - 1])
                if key not in sim:
                    sim[key] = 1 - difflib.SequenceMatcher(None, *key).ratio()
                opts = (cost[a - 1][b - 1] + sim[key], cost[a - 1][b] + gap, cost[a][b - 1] + gap)
                k = min(range(3), key=lambda q: opts[q])
                back[a][b], cost[a][b] = k, opts[k]
        a, b = n, m
        while a > 0 or b > 0:
            k = back[a][b]
            if a > 0 and b > 0 and k == 0:
                pair[flat[a - 1][0]].append(b - 1)
                a, b = a - 1, b - 1
            elif a > 0 and (k == 1 or b == 0):
                lost[flat[a - 1][0]] = True  # joined with a neighbour in fluent speech
                a -= 1
            else:
                b -= 1
        for v in pair.values():
            v.sort()

    out: List[Dict[str, Any]] = []
    for i, (disp, _) in enumerate(tokens):
        js = pair[i]
        s = round(words[js[0]]["s"], 3) if js else None
        e = round(words[js[-1]]["e"], 3) if js else None
        out.append(dict(t=disp, s=s, e=e, ok=bool(js) and not lost[i]))
    # a token joined into its neighbour shares that neighbour's span ("of the" spoken as one group)
    i = 0
    while i < len(out):
        if out[i]["s"] is not None:
            i += 1
            continue
        j = i
        while j < len(out) and out[j]["s"] is None:
            j += 1
        if i:
            group = out[i - 1:j]
            s0, e0 = out[i - 1]["s"], out[i - 1]["e"]
        elif j < len(out):
            group = out[i:j + 1]
            s0, e0 = out[j]["s"], out[j]["e"]
        else:
            group, s0, e0 = out[i:j], 0.0, 0.0
        lens = [max(1, len(_NON_WORD.sub("", g["t"]))) for g in group]
        at = s0
        for g, ln in zip(group, lens):
            d = (e0 - s0) * ln / sum(lens)
            g["s"], g["e"] = round(at, 3), round(at + d, 3)
            at += d
        i = j
    return out


def ends_sentence(tok: str, nxt: Optional[str]) -> bool:
    if not re.search("[.!?][\"'’”)]*$", tok):
        return False
    return nxt is None or bool(re.match("[\"'“(]*[A-Z0-9]", nxt))


def phrases(words: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Caption phrases: sentences, long ones split at clause marks. Times are the first and last word's own times."""
    sentences: List[List[Dict[str, Any]]] = [[]]
    for i, w in enumerate(words):
        sentences[-1].append(w)
        nxt = words[i + 1]["t"] if i + 1 < len(words) else None
        if nxt is not None and ends_sentence(w["t"], nxt):
            sentences.append([])
    out: List[Dict[str, Any]] = []
    for n, sent in enumerate(sentences):
        for part in _split(sent) if sent else []:
            # one joined pair only blurs the two words it touched; more than that and the phrase is shown whole
            bad = sum(1 for w in part if not w["ok"])
            out.append(dict(
                text=" ".join(w["t"] for w in part), start=part[0]["s"], end=part[-1]["e"], sentence=n,
                exact=bad <= max(1, len(part) // 8), words=[dict(t=w["t"], s=w["s"], e=w["e"]) for w in part],
            ))
    return out


def _split(sent: List[Dict[str, Any]]) -> List[List[Dict[str, Any]]]:
    text_len = len(" ".join(w["t"] for w in sent))
    if text_len <= MAX_PHRASE_CHARS or len(sent) < 6:
        return [sent]
    best, best_score, acc = None, 1e9, 0
    for i, w in enumerate(sent[:-1]):
        acc += len(w["t"]) + 1
        if i + 1 < 3 or len(sent) - i - 1 < 3:
            continue
        score = abs(acc - text_len / 2) / text_len
        if not re.search("[,;:—–]$", w["t"]):
            score += 0.35 - min(0.2, max(0.0, sent[i + 1]["s"] - w["e"]))
        if score < best_score:
            best, best_score = i + 1, score
    if best is None:
        return [sent]
    return _split(sent[:best]) + _split(sent[best:])
