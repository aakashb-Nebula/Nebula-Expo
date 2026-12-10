"""Audio routing: the admin saves which device Speaker A / Speaker B / TV are and which output each display uses; every
display window gets it at once (no restart), it survives a restart, wrong settings are refused, windows report back."""
import asyncio

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import audio_routing
from app.services import show_manager as sm
from app.services.show_manager import ShowManager

ADMIN = sm.ADMIN
NOBODY = {"id": None, "admin": False}


class Sock:
    def __init__(self):
        self.got = []

    async def send_json(self, m):
        self.got.append(m)


def test_the_default_routing_is_the_exhibition_layout():
    d = audio_routing.default()
    assert {k: d["screens"][k] for k in ("phase-1", "phase-2", "phase-3")} == dict.fromkeys(("phase-1", "phase-2", "phase-3"), "speakerA")
    assert d["screens"]["phase-4"] == d["screens"]["phase-5"] == "speakerB"
    assert d["screens"]["phase-6"] == "tv"
    assert d["screens"]["phase-0"] == d["screens"]["steady"] == "default", "untouched unless the admin routes them"


def test_saving_reaches_every_window_now_and_survives_a_restart(tmp_path):
    m = ShowManager(storage_dir=str(tmp_path))
    w1, w4 = Sock(), Sock()
    m.clients[w1] = dict(role="display", screen="phase-1", employee=None)
    m.clients[w4] = dict(role="display", screen="phase-4", employee=None)
    cfg = {"outputs": {"speakerA": {"label": "LG FHD (NVIDIA High Definition Audio)", "n": 1, "id": "x"},
                       "speakerB": {"label": "Realtek Digital Output (Realtek High Definition Audio)", "n": 0}},
           "screens": {"phase-3": "speakerB"}}
    out = asyncio.run(m.set_audio_routing(cfg, ADMIN))
    assert out["audio"]["version"] == 1
    assert out["audio"]["screens"]["phase-3"] == "speakerB" and out["audio"]["screens"]["phase-1"] == "speakerA"
    for w in (w1, w4):
        assert w.got[-1]["type"] == "AUDIO_ROUTING" and w.got[-1]["audio"]["outputs"]["speakerA"]["n"] == 1
    again = ShowManager(storage_dir=str(tmp_path))
    assert again.audio == out["audio"]
    assert again.snapshot()["audio"]["outputs"]["speakerB"]["label"].startswith("Realtek")


@pytest.mark.parametrize("bad", [
    {"screens": {"phase-1": "speakerC"}},
    {"screens": {"monitor-9": "speakerA"}},
    {"outputs": {"speakerZ": {"label": "x"}}},
    {"outputs": {"speakerA": {"label": "x", "n": -1}}},
    {"outputs": {"speakerA": "Speaker"}},
])
def test_a_wrong_setting_is_refused_and_nothing_changes(tmp_path, bad):
    m = ShowManager(storage_dir=str(tmp_path))
    with pytest.raises(sm.ShowError):
        asyncio.run(m.set_audio_routing(bad, ADMIN))
    assert m.audio == audio_routing.default()


def test_only_the_admin_changes_or_tests_the_routing(tmp_path):
    m = ShowManager(storage_dir=str(tmp_path))
    with pytest.raises(sm.ShowForbidden):
        asyncio.run(m.set_audio_routing({}, NOBODY))
    with pytest.raises(sm.ShowForbidden):
        asyncio.run(m.audio_test("phase-1", NOBODY))


def test_a_broken_file_falls_back_to_the_defaults(tmp_path):
    (tmp_path / "audio_routing.json").write_text("{not json", encoding="utf-8")
    assert ShowManager(storage_dir=str(tmp_path)).audio == audio_routing.default()


def test_a_test_sound_is_sent_to_the_windows(tmp_path):
    m = ShowManager(storage_dir=str(tmp_path))
    w = Sock()
    m.clients[w] = dict(role="display", screen="phase-4", employee=None)
    asyncio.run(m.audio_test("all", ADMIN))
    assert w.got[-1] == {"type": "COMMAND", "command": "audio-test", "screen": "all", "seq": m.seq}
    with pytest.raises(sm.ShowError):
        asyncio.run(m.audio_test("monitor-9", ADMIN))


def test_the_api_saves_reports_and_tests(tmp_path, monkeypatch):
    monkeypatch.setattr(sm, "show_manager", ShowManager(storage_dir=str(tmp_path)))
    c = TestClient(app, client=("127.0.0.1", 50000))  # through the laptop's own proxy (Vite)
    laptop = {"X-Forwarded-For": "127.0.0.1"}
    phone = {"X-Forwarded-For": "192.168.1.50"}
    assert c.get("/api/v1/show/audio").json()["audio"]["screens"]["phase-4"] == "speakerB"
    body = {"outputs": {"speakerB": {"label": "Speakers (USB)", "n": 0}}, "screens": {"phase-5": "speakerA"}}
    assert c.put("/api/v1/show/audio", json=body, headers=phone).status_code == 403
    r = c.put("/api/v1/show/audio", json=body, headers=laptop)
    assert r.status_code == 200 and r.json()["audio"]["screens"]["phase-5"] == "speakerA"
    assert c.put("/api/v1/show/audio", json={"screens": {"phase-5": "nowhere"}}, headers=laptop).status_code == 400
    rep = {"screen": "phase-4", "route": "speakerB", "wanted": "Speakers (USB)", "device": "Speakers (USB)", "ok": True,
           "supported": True, "labels": True, "version": 1, "junk": {"x": 1}}
    assert c.post("/api/v1/show/audio/report", json=rep).status_code == 200
    got = c.get("/api/v1/show/audio").json()["reports"]["phase-4"]
    assert got["ok"] is True and got["device"] == "Speakers (USB)" and "junk" not in got
    assert c.post("/api/v1/show/audio/report", json={"screen": "nope"}).status_code == 400
    assert c.post("/api/v1/show/audio/test", json={"screen": "all"}, headers=laptop).status_code == 200
