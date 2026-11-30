"""Rate-limited, retrying Gemini client with token/cost accounting."""
import asyncio
import json
import random
import re
import threading
import time
from collections import deque
from datetime import datetime, timezone
from typing import Any, Dict, Optional, Tuple

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from app.core.config import settings
from app.core.logging import get_logger

from .config import (GROUNDED_FREE_PER_DAY, LEDGER_FILE, PRICE_GROUNDED_PER_K, PRICE_INPUT_PER_M,
                     PRICE_OUTPUT_PER_M, EnrichmentConfig)

logger = get_logger("enrichment.llm")


class RateLimiter:
    """Sliding-window limiter: at most `rpm` acquisitions in any 60 s window."""

    def __init__(self, rpm: int) -> None:
        self.rpm = max(1, rpm)
        self.calls: deque = deque()
        self.lock = asyncio.Lock()

    async def acquire(self) -> None:
        while True:
            async with self.lock:
                now = time.monotonic()
                while self.calls and now - self.calls[0] > 60:
                    self.calls.popleft()
                if len(self.calls) < self.rpm:
                    self.calls.append(now)
                    return
                wait = 60 - (now - self.calls[0]) + 0.05
            await asyncio.sleep(wait)


class UsageLedger:
    """Thread-safe usage accounting; every call is appended to usage_ledger.jsonl."""

    def __init__(self, run_id: str) -> None:
        self.run_id = run_id
        self.lock = threading.Lock()
        self.totals = {"calls": 0, "failed_calls": 0, "retries": 0, "grounded_calls": 0,
                       "input_tokens": 0, "output_tokens": 0, "thinking_tokens": 0, "tool_tokens": 0,
                       "http_fetches": 0, "http_failures": 0}

    def record(self, company_id: str, stage: str, usage: Any, grounded: bool, secs: float, ok: bool, err: str = "") -> Dict[str, int]:
        u = {
            "input_tokens": int(getattr(usage, "prompt_token_count", 0) or 0),
            "output_tokens": int(getattr(usage, "candidates_token_count", 0) or 0),
            "thinking_tokens": int(getattr(usage, "thoughts_token_count", 0) or 0),
            "tool_tokens": int(getattr(usage, "tool_use_prompt_token_count", 0) or 0),
        }
        with self.lock:
            self.totals["calls"] += 1
            if not ok:
                self.totals["failed_calls"] += 1
            if grounded and ok:
                self.totals["grounded_calls"] += 1
            for k, v in u.items():
                self.totals[k] += v
            with open(LEDGER_FILE, "a", encoding="utf-8") as fh:
                fh.write(json.dumps({"ts": datetime.now(timezone.utc).isoformat(), "run_id": self.run_id,
                                     "company_id": company_id, "stage": stage, "grounded": grounded,
                                     "ok": ok, "secs": round(secs, 2), "error": err[:300], **u}) + "\n")
        return u

    def bump(self, key: str, n: int = 1) -> None:
        with self.lock:
            self.totals[key] += n

    @staticmethod
    def cost(t: Dict[str, int], grounded_free: int = GROUNDED_FREE_PER_DAY) -> Dict[str, float]:
        tok_in = (t["input_tokens"] + t["tool_tokens"]) / 1e6 * PRICE_INPUT_PER_M
        tok_out = (t["output_tokens"] + t["thinking_tokens"]) / 1e6 * PRICE_OUTPUT_PER_M
        billable_grounded = max(0, t["grounded_calls"] - grounded_free)
        g = billable_grounded / 1000 * PRICE_GROUNDED_PER_K
        return {"actual_billed_usd": 0.0 if t.get("billing", "free_tier") == "free_tier" else round(tok_in + tok_out + g, 4),
                "billing": t.get("billing", "free_tier"),
                "paid_tier_equivalent_usd": round(tok_in + tok_out + g, 4),
                "note": "free-tier API key: no charges; paid_tier_equivalent uses gemini-2.5-flash list prices"}


class RetryableError(Exception):
    pass


class QuotaExhaustedError(Exception):
    """Daily (not per-minute) provider quota exhausted: retrying is pointless until the quota resets."""


def _is_daily_quota(exc: Exception) -> bool:
    msg = str(exc)
    return getattr(exc, "code", 0) == 429 and ("PerDay" in msg or "per day" in msg.lower())


def _is_retryable(exc: Exception) -> Tuple[bool, float]:
    """Return (retryable, minimum backoff seconds)."""
    if isinstance(exc, (asyncio.TimeoutError, RetryableError)):
        return True, 2
    if isinstance(exc, genai_errors.APIError):
        code = getattr(exc, "code", 0) or 0
        if code == 429:
            return True, 20
        if code >= 500 or code in (408, 499):
            return True, 5
        return False, 0
    msg = str(exc).lower()
    if any(k in msg for k in ("timeout", "temporarily", "connection", "reset", "unavailable", "overloaded")):
        return True, 3
    return False, 0


def _parse_json(text: str) -> Dict[str, Any]:
    t = (text or "").strip()
    if t.startswith("```"):
        t = re.sub(r"^```[a-zA-Z]*\n?", "", t).rsplit("```", 1)[0]
    try:
        return json.loads(t)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", t, re.DOTALL)
        if m:
            return json.loads(m.group(0))
        raise


class GeminiResearchClient:
    def __init__(self, cfg: EnrichmentConfig, ledger: UsageLedger) -> None:
        self.cfg = cfg
        self.ledger = ledger
        self.limiter = RateLimiter(cfg.llm_requests_per_minute)
        self.exhausted: set = set()
        self.client = genai.Client(
            api_key=settings.GEMINI_API_KEY,
            http_options=types.HttpOptions(api_version="v1beta", timeout=int(cfg.llm_timeout_s * 1000),
                                           retry_options=types.HttpRetryOptions(attempts=1)),  # retries handled here
        )

    async def _call(self, company_id: str, stage: str, contents: str, config: types.GenerateContentConfig, grounded: bool,
                    model: Optional[str] = None):
        last: Optional[Exception] = None
        for attempt in range(self.cfg.max_retries):
            await self.limiter.acquire()
            t0 = time.monotonic()
            try:
                resp = await asyncio.wait_for(
                    self.client.aio.models.generate_content(model=model or self.cfg.model, contents=contents, config=config),
                    timeout=self.cfg.llm_timeout_s + 10,
                )
                if not resp.candidates or not (resp.text or "").strip():
                    reason = resp.candidates[0].finish_reason if resp.candidates else "no candidates"
                    self.ledger.record(company_id, stage, resp.usage_metadata, grounded, time.monotonic() - t0, False, f"empty: {reason}")
                    raise RetryableError(f"empty response ({reason})")
                self.ledger.record(company_id, stage, resp.usage_metadata, grounded, time.monotonic() - t0, True)
                return resp
            except Exception as exc:  # noqa: BLE001
                last = exc
                retryable, floor = _is_retryable(exc)
                if not isinstance(exc, RetryableError):
                    self.ledger.record(company_id, stage, None, grounded, time.monotonic() - t0, False, repr(exc))
                if _is_daily_quota(exc):
                    raise QuotaExhaustedError(str(exc)[:600]) from exc
                if not retryable or attempt == self.cfg.max_retries - 1:
                    break
                self.ledger.bump("retries")
                delay = max(floor, 2 ** (attempt + 1)) + random.uniform(0, 2)
                logger.warning("%s/%s attempt %d failed (%s); retrying in %.1fs", company_id[:8], stage, attempt + 1, str(exc)[:120], delay)
                await asyncio.sleep(delay)
        raise RuntimeError(f"{stage} failed after retries: {last!r}")

    async def grounded_research(self, company_id: str, prompt: str) -> Tuple[str, Dict[str, Any]]:
        cfg = types.GenerateContentConfig(tools=[types.Tool(google_search=types.GoogleSearch())], temperature=0.2)
        resp = await self._call(company_id, "grounded_research", prompt, cfg, grounded=True)
        gm = resp.candidates[0].grounding_metadata
        chunks, supports, queries = [], [], []
        if gm:
            queries = list(gm.web_search_queries or [])
            for ch in gm.grounding_chunks or []:
                if ch.web:
                    chunks.append({"uri": ch.web.uri, "title": ch.web.title or ""})
            for s in gm.grounding_supports or []:
                seg = s.segment.text if s.segment else ""
                if seg:
                    supports.append({"text": seg, "chunks": list(s.grounding_chunk_indices or [])})
        return resp.text or "", {"queries": queries, "chunks": chunks, "supports": supports}

    def _json_config(self, model: str, schema: Dict[str, Any], thinking_budget: int) -> Tuple[types.GenerateContentConfig, bool]:
        """Return (config, schema_in_prompt). Gemma has no JSON-schema mode; only 2.5 models take thinking_budget."""
        if model.startswith("gemma"):
            return types.GenerateContentConfig(temperature=0.1, max_output_tokens=16000), True
        kw: Dict[str, Any] = dict(temperature=0.1, response_mime_type="application/json",
                                  response_json_schema=schema, max_output_tokens=16000)
        if model.startswith("gemini-2.5"):
            kw["thinking_config"] = types.ThinkingConfig(thinking_budget=thinking_budget)
        return types.GenerateContentConfig(**kw), False

    async def json_call(self, company_id: str, stage: str, prompt: str, schema: Dict[str, Any], thinking_budget: int = 1024) -> Dict[str, Any]:
        """Structured call over the model chain; a model whose daily free quota is exhausted is skipped for the
        rest of the run. Raises QuotaExhaustedError only when every model in the chain is exhausted."""
        last: Optional[Exception] = None
        for model in self.cfg.llm_models:
            if model in self.exhausted:
                continue
            cfg, schema_in_prompt = self._json_config(model, schema, thinking_budget)
            full = prompt + ("\n\nReturn ONLY one JSON object (no prose, no code fences) valid against this JSON schema:\n"
                             + json.dumps(schema) if schema_in_prompt else "")
            try:
                for _ in range(2):  # one re-ask on malformed JSON
                    resp = await self._call(company_id, f"{stage}:{model}", full, cfg, grounded=False, model=model)
                    try:
                        out = _parse_json(resp.text)
                        out["_model"] = model
                        return out
                    except Exception as exc:  # noqa: BLE001
                        last = exc
                        logger.warning("%s/%s (%s) returned malformed JSON; re-asking", company_id[:8], stage, model)
            except QuotaExhaustedError as exc:
                self.exhausted.add(model)
                last = exc
                logger.warning("model %s daily quota exhausted; falling back to next model", model)
            except RuntimeError as exc:
                last = exc
                logger.warning("%s/%s failed on %s (%s); trying next model", company_id[:8], stage, model, str(exc)[:120])
        if all(m in self.exhausted for m in self.cfg.llm_models):
            raise QuotaExhaustedError(f"all models exhausted: {sorted(self.exhausted)}")
        raise RuntimeError(f"{stage}: failed on all models: {last!r}")
