"""Narration timing: words keep their display spelling, times come from the voice model, phrases are exact."""
import os
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.services import narration_timing as nt  # noqa: E402
from app.services.film_timeline_service import film_timeline_service as fts  # noqa: E402


def spans(text, step=0.1):
    """One timing per phoneme, `step` seconds each (stands in for the model's duration output)."""
    out, t = [], 0.0
    for ch in text:
        out.append(SimpleNamespace(phoneme=ch, start=t, end=t + step))
        t += step
    return out


def test_captions_read_naturally_while_speech_is_spelled():
    toks = nt.tokens_for("E C I is an A I workbench for CRI Pumps & partners.", fts.apply_pronunciation_overrides)
    assert [d for d, _ in toks][:5] == ["ECI", "is", "an", "AI", "workbench"]
    spoken = dict(toks)
    assert spoken["ECI"] == "E C I" and spoken["AI"] == "AI" and spoken["CRI"] == "C R I" and spoken["&"] == "and"


def test_spelled_letters_never_contain_a_lone_a():
    # a lone "A" is read as the article "uh"
    for word in ("SAP", "HVAC", "ABAP"):
        assert "A" not in fts.apply_pronunciation_overrides(word).split()
    assert fts.apply_pronunciation_overrides("S/4HANA") == "S four Hana"


def test_one_to_one_alignment_uses_model_times():
    toks = [("ECI", "a b"), ("helps.", "cc.")]
    words = nt.phoneme_words(spans("a b cc."))
    got = nt.align(toks, words, lambda s: s)
    assert got[0]["t"] == "ECI" and got[0]["s"] == 0.0 and got[0]["e"] == 0.3
    assert got[1]["s"] == 0.4 and got[1]["e"] == 0.6  # the full stop's pause is not part of the word
    assert all(g["ok"] for g in got)


def test_words_joined_in_fluent_speech_share_the_span_and_are_flagged():
    toks = [("of", "ov"), ("the", "the"), ("plant", "plant")]
    words = nt.phoneme_words(spans("ovthe plant"))
    got = nt.align(toks, words, lambda s: s)
    assert got[2]["ok"] and got[2]["s"] == 0.6
    assert got[0]["s"] == 0.0 and got[1]["e"] <= 0.6 and got[0]["e"] <= got[1]["e"]
    assert not (got[0]["ok"] and got[1]["ok"])


def test_phrases_follow_sentences_and_clauses():
    text = ("Phase One, Foundation: build it. Connect machines, work orders, and quality records into one consistent "
            "data layer that every team can trust. For CRI Pumps: start here.")
    words = [dict(t=w, s=i * 0.3, e=i * 0.3 + 0.25, ok=True) for i, w in enumerate(text.split())]
    ph = nt.phrases(words)
    assert " ".join(p["text"] for p in ph) == text
    assert all(len(p["text"]) <= nt.MAX_PHRASE_CHARS for p in ph)
    assert all(a["end"] <= b["start"] for a, b in zip(ph, ph[1:]))
    assert all(p["exact"] for p in ph)


def test_times_are_monotonic_after_alignment():
    toks = [(w, w) for w in "for a pump in the plant of the group".split()]
    words = nt.phoneme_words(spans("fora pump inthe plant ovthe group"))
    got = nt.align(toks, words, lambda s: s)
    assert all(g["s"] is not None and g["s"] <= g["e"] for g in got)
    assert all(a["s"] <= b["s"] + 1e-6 for a, b in zip(got, got[1:]))


def test_narration_view_is_light_and_complete():
    tl = {"session_id": "s", "plan": {"big": 1}, "scenes": [{"scene_id": "S1", "audio_url": "u", "duration": 3.2,
                                                           "phrases": [], "validation_status": "VALIDATED", "text": "x"}]}
    v = fts.narration_view(tl)
    assert "plan" not in v and v["scenes"][0] == {"scene_id": "S1", "audio_url": "u", "duration": 3.2, "phrases": [],
                                                 "validation_status": "VALIDATED"}


def test_abandoned_film_gives_way_to_the_next_visitor():
    fts._jobs.clear()
    fts._seen.clear()
    fts._jobs.update(old=100.0, new=200.0)
    import time

    fts._seen.update(old=time.time() - 60, new=time.time())
    assert fts._set_aside("old") and not fts._set_aside("new")
    fts._seen["old"] = time.time()  # its film is still asking for narration
    assert not fts._set_aside("old")
    fts._jobs.clear()
    fts._seen.clear()
