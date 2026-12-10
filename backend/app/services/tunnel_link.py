"""The link from the exhibition backend to the tunnel show controller (robots M1-M6, show-controller/ in this repo).

Eight screens: Screen 1 = Phase 0 (no robot), Screen 2 = robot M1, which never comes down (it only plays the ball game
or the effica / nebula text), Screens 3-7 = Phases 1-5 on robots M2-M6, Screen 8 = Phase 6 and the contact form (no
robot). So display PC k (Phase k) for k = 1..5 is held by robot M(k+1); Phase 6 never waits for a robot. When TUNNEL_CONTROLLER_URL is set, a visitor's
phase on those stations does not start by itself: the visitor's team member presses "Bring down" on their phone, the
controller passes the ball on and lowers the monitor, and the visitor's film starts the moment the robot reports the
monitor is down. When the film ends (or the visitor leaves the station any other way) the controller raises it again.

Messages (JSON over WebSocket):
    backend -> controller   {"type": "hello", "role": "backend"}
                            {"type": "present", "id": n, "screen": "M3", "seconds": s}  the team member's button (s: phase length)
                            {"type": "video-done", "screen": "M3"}            the film is over: take the monitor up
                            {"type": "visitor-done"}                          a visitor finished Phase 6: next dance
    controller -> backend   {"type": "robots", "positions": {"M1": "up", ...}} on connect
                            {"type": "robot", "screen": "M3", "pos": "down"}  up | lowering | down | raising | out
                            {"type": "present-result", "id": n, "ok": true|false, "reason": "..."}

Without TUNNEL_CONTROLLER_URL nothing here runs and every station behaves as before.
"""
from __future__ import annotations

import asyncio
import json
from typing import Any, Dict, Optional

from app.core.logging import get_logger

logger = get_logger("services.tunnel_link")

TUNNEL_STATIONS = (1, 2, 3, 4, 5)  # Phases 1-5: phase k is on robot M(k+1). Phase 6 (Screen 8) has no robot
STEADY_ROBOT = "M1"  # Screen 2: always above the tunnel, never called to the cabin (ball game / logo only)


def robot_of(k: int) -> str:
    return f"M{k + 1}"


def station_of(robot: str) -> Optional[int]:
    try:
        k = int(str(robot)[1:]) - 1
    except ValueError:
        return None
    return k if str(robot).startswith("M") and k in TUNNEL_STATIONS else None


class TunnelLink:
    def __init__(self, url: str, manager: Any) -> None:
        self.url = url
        self.manager = manager
        self.ws: Any = None
        self.connected = False
        self.positions: Dict[str, str] = {}
        self._pending: Dict[int, asyncio.Future] = {}
        self._n = 0
        self._task: Optional[asyncio.Task] = None

    def view(self) -> Dict[str, Any]:
        return dict(enabled=True, connected=self.connected,
                    positions={str(k): self.positions.get(robot_of(k), "unknown") for k in TUNNEL_STATIONS})

    def ensure_running(self) -> None:
        loop = asyncio.get_running_loop()
        if self._task is None or self._task.done() or self._task.get_loop() is not loop:
            self._task = loop.create_task(self._run())

    async def _run(self) -> None:
        from websockets.asyncio.client import connect

        delay = 1.0
        while True:
            try:
                async with connect(self.url, open_timeout=3, ping_interval=5, ping_timeout=5) as ws:
                    self.ws = ws
                    self.connected = True
                    delay = 1.0
                    logger.info("tunnel show controller connected: %s", self.url)
                    await ws.send(json.dumps({"type": "hello", "role": "backend"}))
                    await self.manager.tunnel_changed()
                    async for raw in ws:
                        await self._on(raw)
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001 - not reachable / dropped: retry below
                if self.connected:
                    logger.warning("tunnel show controller connection lost: %s", exc)
            was = self.connected
            self.ws = None
            self.connected = False
            self.positions = {}
            for fut in self._pending.values():
                if not fut.done():
                    fut.set_result({"ok": False, "reason": "the robot controller disconnected"})
            self._pending.clear()
            if was:
                try:
                    await self.manager.tunnel_changed()
                except Exception as exc:  # noqa: BLE001 - never stop retrying
                    logger.warning("tunnel: %s", exc)
            await asyncio.sleep(delay)
            delay = min(5.0, delay * 2)

    async def _on(self, raw: Any) -> None:
        try:
            m = json.loads(raw)
        except (TypeError, ValueError):
            return
        kind = m.get("type")
        if kind == "robots" and isinstance(m.get("positions"), dict):
            self.positions = {str(k): str(v) for k, v in m["positions"].items()}
            await self.manager.tunnel_changed()
        elif kind == "robot" and m.get("screen"):
            self.positions[str(m["screen"])] = str(m.get("pos"))
            await self.manager.robot_moved(str(m["screen"]), str(m.get("pos")))
        elif kind == "present-result":
            fut = self._pending.pop(m.get("id"), None)
            if fut and not fut.done():
                fut.set_result({"ok": bool(m.get("ok")), "reason": m.get("reason")})

    async def present(self, k: int, seconds: Optional[float] = None, timeout: float = 3.0) -> Dict[str, Any]:
        """The team member's button: ask the controller to pass the ball on and lower the monitor of phase k. `seconds`:
        how long the visitor's phase will play, so the controller's own safety limit never ends it early."""
        if not self.connected or self.ws is None:
            return {"ok": False, "reason": "the robot controller is not connected"}
        self._n += 1
        n = self._n
        fut: asyncio.Future = asyncio.get_running_loop().create_future()
        self._pending[n] = fut
        try:
            msg: Dict[str, Any] = {"type": "present", "id": n, "screen": robot_of(k)}
            if seconds and seconds > 0:
                msg["seconds"] = round(float(seconds), 3)
            await self.ws.send(json.dumps(msg))
            return await asyncio.wait_for(fut, timeout)
        except asyncio.TimeoutError:
            return {"ok": False, "reason": "the robot controller did not answer"}
        except Exception as exc:  # noqa: BLE001 - the connection dropped while sending
            return {"ok": False, "reason": f"the robot controller is not reachable ({exc})"}
        finally:
            self._pending.pop(n, None)

    async def visitor_done(self) -> None:
        """A visitor has finished every phase (Phase 6 over): the robots change over to the other company's dance."""
        if self.connected and self.ws is not None:
            try:
                await self.ws.send(json.dumps({"type": "visitor-done"}))
            except Exception as exc:  # noqa: BLE001 - a missed change-over only delays the next dance
                logger.warning("tunnel: could not send visitor-done: %s", exc)

    async def video_done(self, k: int) -> None:
        """The film of phase k is over (or nobody is watching it): the controller raises the monitor."""
        if self.connected and self.ws is not None:
            try:
                await self.ws.send(json.dumps({"type": "video-done", "screen": robot_of(k)}))
            except Exception as exc:  # noqa: BLE001 - retried by the next reconcile
                logger.warning("tunnel: could not send video-done for %s: %s", robot_of(k), exc)
