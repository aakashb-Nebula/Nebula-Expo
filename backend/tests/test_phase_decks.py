"""Phase decks: a visitor whose sector has a deck for every phase (Phases 1-6) gets each of those phases set to its
deck's length (app/content/phase_deck_seconds.json); a sector without decks keeps the film's own lengths."""
import asyncio

import pytest

from app.services import phase_decks
from app.services import show_manager as sm
from app.services.show_manager import ShowManager

pytestmark = pytest.mark.phase_decks

DUR = [26.0, 19.0, 27.0, 27.0, 27.0, 27.0, 27.0]


def test_a_sector_with_decks_gets_their_lengths(monkeypatch):
    monkeypatch.setenv("SECTOR_DECKS", "0")  # Phases 1-6 here; Phase 0 has its own test below
    s = phase_decks.seconds("manufacturing")
    assert s is not None and sorted(s) == [1, 2, 3, 4, 5, 6]
    assert all(3.0 <= v <= 300.0 for v in s.values())
    out = phase_decks.apply(list(DUR), "manufacturing")
    assert out[0] == DUR[0], "the laptop's Welcome + Phase 0 keeps the film's length"
    assert out[1:] == [s[k] for k in range(1, 7)]


def test_a_sector_without_decks_keeps_the_film_lengths():
    assert phase_decks.seconds("no-such-sector") is None
    assert phase_decks.seconds(None) is None
    assert phase_decks.apply(list(DUR), "no-such-sector") == DUR
    assert phase_decks.apply([1.0, 2.0], "manufacturing") == [1.0, 2.0], "only a full seven-stage plan is changed"


def test_the_show_plays_each_phase_for_its_deck_length(tmp_path, monkeypatch):
    monkeypatch.setenv("SECTOR_DECKS", "0")  # Phases 1-6 here; Phase 0 has its own test below
    monkeypatch.setattr(sm.time, "time", lambda: 1_800_000_000.0)
    m = ShowManager(storage_dir=str(tmp_path))
    info = dict(company_id="cri", company_name="CRI", verified=True, template=dict(sector_id="manufacturing"))

    async def go():
        await m.register("cri", info, sm.ADMIN)
        await m.intro_start("cri", DUR, sm.ADMIN)

    asyncio.run(go())
    s = phase_decks.seconds("manufacturing")
    assert m.sessions["cri"]["durations"] == [DUR[0]] + [s[k] for k in range(1, 7)]


def test_every_sector_has_seven_decks_phase_0_to_6():
    import json
    from pathlib import Path

    decks = json.loads((Path(__file__).resolve().parents[1] / "app" / "content" / "phase_deck_seconds.json").read_text("utf-8"))["decks"]
    front = Path(__file__).resolve().parents[2] / "frontend" / "public" / "phase-decks"
    assert len(decks) == 9
    for sid, d in decks.items():
        assert sorted(d, key=int) == [str(k) for k in range(7)], sid
        for k in range(7):
            assert (front / sid / f"phase-{k}.html").exists() and (front / sid / f"phase-{k}.ogg").exists(), (sid, k)
        assert phase_decks.intro_seconds(sid) == d["0"]["seconds"]


def test_phase_0_is_the_sector_deck_unless_the_film_is_asked_for(monkeypatch):
    monkeypatch.setenv("SECTOR_DECKS", "0")
    assert phase_decks.sector_mode() is False
    assert phase_decks.apply(list(DUR), "manufacturing")[0] == DUR[0], "film mode: the film's Welcome + Phase 0"
    monkeypatch.delenv("SECTOR_DECKS", raising=False)
    assert phase_decks.sector_mode() is True, "sector decks are the default"
    monkeypatch.setenv("SECTOR_DECKS", "1")
    assert phase_decks.sector_mode() is True
    out = phase_decks.apply(list(DUR), "manufacturing")
    assert out[0] == phase_decks.intro_seconds("manufacturing")
    assert out[1:] == [phase_decks.seconds("manufacturing")[k] for k in range(1, 7)]
    assert phase_decks.apply(list(DUR), "no-such-sector") == DUR, "a sector without decks keeps the film"


def test_the_screens_are_told_the_show_runs_on_sector_decks(tmp_path, monkeypatch):
    monkeypatch.setattr(sm.time, "time", lambda: 1_800_000_000.0)
    m = ShowManager(storage_dir=str(tmp_path))
    monkeypatch.setenv("SECTOR_DECKS", "0")
    assert m.snapshot()["decks"] == {"sector": False}
    monkeypatch.delenv("SECTOR_DECKS", raising=False)
    assert m.snapshot()["decks"] == {"sector": True}
    info = dict(company_id="cri", company_name="CRI", verified=True, template=dict(sector_id="manufacturing"))

    async def go():
        await m.register("cri", info, sm.ADMIN)
        await m.intro_start("cri", DUR, sm.ADMIN)

    asyncio.run(go())
    assert m.sessions["cri"]["durations"][0] == phase_decks.intro_seconds("manufacturing")
