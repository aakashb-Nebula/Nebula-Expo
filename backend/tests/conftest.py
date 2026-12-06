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
