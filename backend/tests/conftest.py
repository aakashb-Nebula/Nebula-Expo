"""Shared test safety (final round).

A time-bounded measurement (`master_template._record_within`) finishes its recording on a background thread named
"nebula-measure" and then saves the measured length. If that thread outlived its test, it saved into the real
backend/app/content/voice_line_seconds.json after the test's isolation (monkeypatch) had been undone: it happened once,
writing a test's estimate over a real measurement. Every test now waits for those threads while its isolation is still
in place (this fixture is torn down before `monkeypatch`, which it requests).
"""
import threading
import time

import pytest


@pytest.fixture(autouse=True)
def _wait_for_background_measurements(monkeypatch):
    yield
    deadline = time.time() + 10
    for th in [t for t in threading.enumerate() if t.name == "nebula-measure"]:
        th.join(max(0.0, deadline - time.time()))


@pytest.fixture(autouse=True)
def _visitors_follow_closely(monkeypatch):
    """The older tests were written before the Phase 1 entry rule: there the next visitor starts Phase 1 as soon as
    PC1 is free. A test of the rule itself sets `entry_phase` on its manager."""
    from app.services import show_manager

    monkeypatch.setattr(show_manager, "DEFAULT_ENTRY_PHASE", 1)


@pytest.fixture(autouse=True)
def _company_log_in_tmp(monkeypatch, tmp_path):
    """Company selections in tests never reach the stall's real visitor sheet (company_log)."""
    monkeypatch.setenv("COMPANY_LOG_FILE", str(tmp_path / "company_visits.xlsx"))


@pytest.fixture(autouse=True)
def _restarts_keep_visitors(monkeypatch):
    """The older restart tests restore saved visitors; the exhibition's own default (a clean restart) has its own test."""
    monkeypatch.setenv("SHOW_KEEP_VISITORS", "1")


@pytest.fixture(autouse=True)
def _films_not_phase_decks(request, monkeypatch):
    """The older scheduling tests were written for the film's own phase lengths (26 / 19 / 27 s). Their sector
    (manufacturing) now has phase decks, which would set every phase to its deck's length. They keep testing the
    film-length path; the decks have their own tests (test_phase_decks.py, marked `phase_decks`)."""
    if request.node.get_closest_marker("phase_decks"):
        return
    from app.services import phase_decks

    monkeypatch.setattr(phase_decks, "seconds", lambda sector_id: None)
    monkeypatch.setattr(phase_decks, "intro_seconds", lambda sector_id: None)


@pytest.fixture(autouse=True)
def _decks_at_their_own_pace(request, monkeypatch):
    """The older tests were written before the robot phases' slide timing (every deck slide held 30-45 s, set on the
    admin page): there a robot phase lasts its deck's or TUNNEL_PHASE_SECONDS' length. They keep testing that path
    (slide timing off); the slide timing has its own tests (test_slide_timing.py, marked `slide_timing`)."""
    if request.node.get_closest_marker("slide_timing"):
        return
    from app.services import show_manager

    monkeypatch.setattr(show_manager, "DEFAULT_SLIDE_SECONDS", 0.0)
