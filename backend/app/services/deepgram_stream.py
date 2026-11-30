"""Online voice recognition: Deepgram Nova-3 streaming, relayed by the backend so the API key never reaches the browser.

The kiosk opens one WebSocket to /visitor/voice/stream and sends its microphone as it records (webm/opus, 100 ms
chunks). The backend forwards the audio to Deepgram's live endpoint (interim results, short endpointing, the company
directory's names as keyterms) and sends back:
  {"type": "partial", "text": ...}            while the visitor is speaking
  {"type": "final", ...same shape as POST /voice/transcribe...}   when Deepgram marks the end of speech
  {"type": "error", "detail": ...}             then closes (the kiosk falls back to local Whisper)

Enabled only when DEEPGRAM_API_KEY is set. Deepgram is a paid, metered service (pay as you go after the free credit);
without the key, or without network, the kiosk uses local faster-whisper as before.
"""
from __future__ import annotations

import asyncio
import json
import os
import time
from typing import Any, Dict, List, Optional
from urllib.parse import urlencode

from app.core.logging import get_logger

logger = get_logger("services.deepgram_stream")

# DEEPGRAM_URL only for local testing against a stand-in server; production uses Deepgram itself
URL = os.environ.get("DEEPGRAM_URL", "wss://api.deepgram.com/v1/listen")
# short endpointing: Deepgram marks the end of speech after 300 ms of silence; utterance_end catches noisy rooms
PARAMS = dict(model="nova-3", language="en", interim_results="true", smart_format="true", punctuate="true",
              endpointing="300", utterance_end_ms="1000", vad_events="true")
MAX_KEYTERMS = 90
_terms: Optional[List[str]] = None


def api_key() -> str:
    try:
        from app.core.config import settings

        k = getattr(settings, "DEEPGRAM_API_KEY", None) or ""
    except Exception:  # noqa: BLE001
        k = ""
    return (k or os.environ.get("DEEPGRAM_API_KEY", "")).strip()


def available() -> bool:
    k = api_key()
    return bool(k) and not k.startswith("your_")


def keyterms() -> List[str]:
    """Company names (and their aliases) the recogniser should expect, plus the kiosk's commands. Short, distinctive
    names first; Deepgram limits the keyterm prompt, so the list is capped."""
    global _terms
    if _terms is not None:
        return _terms
    names: List[str] = []
    try:
        from app.services import sector_library as lib
        from app.services.visitor_orchestrator import visitor_orchestrator as V

        for item in V.directory().by_id.values():
            nm = (item.get("display_name") or "").strip()
            if nm:
                names.append(nm)
            row = lib.classify(nm, item.get("legal_name"))
            for a in (row or {}).get("aliases", []) or []:
                names.append(str(a))
    except Exception as exc:  # noqa: BLE001
        logger.debug("keyterms from directory unavailable: %s", exc)
    seen, out = set(), []
    for n in sorted(names, key=lambda s: (len(s.split()), len(s))):
        k = n.lower()
        if k in seen or len(n) < 3 or len(n) > 40:
            continue
        seen.add(k)
        out.append(n)
    _terms = ["NEBULA", "ECI"] + out[:MAX_KEYTERMS]
    return _terms


def _url() -> str:
    return f"{URL}?{urlencode(list(PARAMS.items()) + [('keyterm', k) for k in keyterms()])}"


async def relay(ws, result_for) -> None:
    """Relay one kiosk WebSocket to Deepgram until either side closes. `result_for(text)` builds the final payload
    (meaning + company resolution, the same rule as the local path)."""
    import websockets

    key = api_key()
    if not available():
        await ws.send_json({"type": "error", "detail": "online voice not configured"})
        await ws.close()
        return
    try:
        dg = await websockets.connect(_url(), additional_headers={"Authorization": f"Token {key}"}, open_timeout=5,
                                      max_size=2 ** 22)
    except Exception as exc:  # noqa: BLE001
        logger.warning("deepgram connect failed: %s", exc)
        await ws.send_json({"type": "error", "detail": "online voice unreachable"})
        await ws.close()
        return
    finals: List[str] = []
    last_audio = [0.0]

    async def flush(reason: str) -> None:
        text = " ".join(x for x in finals if x).strip()
        finals.clear()
        if not text:
            return
        t0 = time.time()
        payload: Dict[str, Any] = await asyncio.to_thread(result_for, text)
        payload.update(type="final", engine="deepgram-nova-3", reason=reason,
                       resolve_ms=round((time.time() - t0) * 1000),
                       after_audio_ms=round((time.time() - last_audio[0]) * 1000) if last_audio[0] else None)
        await ws.send_json(payload)

    async def up() -> None:
        while True:
            msg = await ws.receive()
            if msg.get("type") == "websocket.disconnect":
                break
            if msg.get("bytes"):
                last_audio[0] = time.time()
                await dg.send(msg["bytes"])
            elif msg.get("text"):
                cmd = msg["text"]
                if cmd == "close":
                    await dg.send(json.dumps({"type": "CloseStream"}))
                    break
                if cmd == "keepalive":
                    await dg.send(json.dumps({"type": "KeepAlive"}))

    async def down() -> None:
        async for raw in dg:
            try:
                m = json.loads(raw)
            except Exception:  # noqa: BLE001
                continue
            kind = m.get("type")
            if kind == "Results":
                alts = (m.get("channel") or {}).get("alternatives") or [{}]
                text = (alts[0].get("transcript") or "").strip()
                if m.get("is_final"):
                    if text:
                        finals.append(text)
                    if m.get("speech_final"):
                        await flush("speech_final")
                elif text:
                    await ws.send_json({"type": "partial", "text": " ".join(finals + [text])})
            elif kind == "UtteranceEnd":
                await flush("utterance_end")

    tasks = [asyncio.create_task(up()), asyncio.create_task(down())]
    try:
        done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for p in pending:
            p.cancel()
        for d in done:
            if d.exception():
                raise d.exception()  # type: ignore[misc]
    except Exception as exc:  # noqa: BLE001
        logger.warning("deepgram relay ended: %s", exc)
        try:
            await ws.send_json({"type": "error", "detail": "online voice interrupted"})
        except Exception:  # noqa: BLE001
            pass
    finally:
        try:
            await dg.close()
        except Exception:  # noqa: BLE001
            pass
        try:
            await ws.close()
        except Exception:  # noqa: BLE001
            pass


__all__ = ["available", "relay", "keyterms"]
