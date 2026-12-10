"""Phase Zero on a screen that is not this PC (PHASE0_REMOTE, set by start/Master.bat): a TV that opens
http://<this PC>:5173/ may start, pause, resume and remove a visitor's introduction - and nothing else."""
from types import SimpleNamespace

import pytest

from app.api.v1 import show
from app.core.config import settings
from app.services import show_manager as sm

TV = "192.168.10.55"


def request_from(addr, headers=None):
    return SimpleNamespace(client=SimpleNamespace(host=addr), headers=headers or {})


@pytest.fixture
def remote(monkeypatch):
    def set_to(value):
        monkeypatch.setattr(settings, "PHASE0_REMOTE", value)
    return set_to


def test_off_by_default_a_tv_is_not_the_laptop(remote):
    remote("")
    assert show.phase0_actor(request_from(TV))["admin"] is False


def test_lan_lets_a_private_address_run_phase_zero_only(remote):
    remote("lan")
    a = show.phase0_actor(request_from(TV))
    assert a["admin"] is True and a["phase0"] is True
    assert show.actor_of(request_from(TV))["admin"] is False, "every other command still needs this PC"
    assert show.phase0_actor(request_from("8.8.8.8"))["admin"] is False, "never a public address"


def test_a_list_of_addresses_lets_only_those_in(remote):
    remote("192.168.10.55, 192.168.10.56")
    assert show.phase0_actor(request_from("192.168.10.56"))["admin"] is True
    assert show.phase0_actor(request_from("192.168.10.57"))["admin"] is False


def test_a_forged_forwarded_address_is_not_believed(remote):
    remote("192.168.10.55")
    forged = request_from("192.168.10.99", {"x-forwarded-for": TV})
    assert show.phase0_actor(forged)["admin"] is False
    # through this PC's own proxy (Vite appends the device's real address) it is believed
    proxied = request_from("127.0.0.1", {"x-forwarded-for": TV})
    assert show.phase0_actor(proxied)["admin"] is True


def test_pause_and_remove_only_while_the_visitor_is_at_its_introduction(remote, monkeypatch):
    remote("lan")
    sessions = {
        "intro": {"state": sm.INTRO_PLAYING, "segment": "intro"},
        "queued": {"state": sm.QUEUED, "segment": None},
        "paused-intro": {"state": sm.PAUSED, "segment": "intro"},
        "on-robot": {"state": sm.PRESENTING, "segment": "station"},
        "paused-robot": {"state": sm.PAUSED, "segment": "station"},
    }
    monkeypatch.setattr(sm.show_manager, "sessions", sessions)
    for sid in ("intro", "queued", "paused-intro"):
        assert show._intro_actor(request_from(TV), sid)["admin"] is True, sid
    for sid in ("on-robot", "paused-robot", "unknown"):
        assert show._intro_actor(request_from(TV), sid)["admin"] is False, sid


@pytest.mark.asyncio
async def test_a_tv_starts_phase_zero_and_cannot_use_the_admin_commands(remote, tmp_path):
    remote("lan")
    m = sm.ShowManager(storage_dir=str(tmp_path), load=False)
    tv = show.phase0_actor(request_from(TV))
    await m.register("v1", {"company_name": "Virtual Pumps", "template": {"sector_id": "manufacturing"}}, tv)
    await m.intro_start("v1", [26, 19, 27, 27, 27, 27, 27], tv)
    assert m.sessions["v1"]["state"] == sm.INTRO_PLAYING
    with pytest.raises(sm.ShowForbidden):
        await m.set_slide_seconds(10, show.actor_of(request_from(TV)))
    if m._task:
        m._task.cancel()
