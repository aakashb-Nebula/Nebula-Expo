"""Phase 2/9/10: batch orchestration, checkpoints, resumability, monitoring and failure handling."""
import asyncio
import json
import os
import time
import traceback
import uuid
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.core.logging import get_logger

from .analysis import analyse, unknown_analysis
from .config import CHECKPOINT_FILE, CHUNK_PROFILE, HINTS_DIR, RAW_DIR, RESEARCH_VERSION, STATUS_FILE, EnrichmentConfig
from .db import client, load_catalogue, load_snapshot
from .llm import GeminiResearchClient, QuotaExhaustedError, UsageLedger
from .persistence import Persister
from .research import research_company
from .web import WebFetcher

logger = get_logger("enrichment.runner")
DONE_STATUSES = {"ENRICHED", "LIMITED", "NO_PUBLIC_INFORMATION"}
COMPANY_TIMEOUT_S = 600


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _atomic_write(path, data) -> None:
    tmp = f"{path}.tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2, default=str)
    os.replace(tmp, path)


class Checkpoint:
    def __init__(self) -> None:
        self.data: Dict[str, Any] = {"companies": {}, "runs": []}
        if CHECKPOINT_FILE.exists():
            try:
                self.data = json.loads(CHECKPOINT_FILE.read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001
                CHECKPOINT_FILE.rename(CHECKPOINT_FILE.with_suffix(f".corrupt.{int(time.time())}"))
        self.lock = asyncio.Lock()

    def get(self, cid: str) -> Dict[str, Any]:
        return self.data["companies"].setdefault(cid, {"status": "pending", "attempts": 0})

    async def update(self, cid: str, **kw) -> None:
        async with self.lock:
            self.get(cid).update(kw, updated_at=_now())
            _atomic_write(CHECKPOINT_FILE, self.data)


class EnrichmentRunner:
    def __init__(self, cfg: EnrichmentConfig, retry_failed: bool = False) -> None:
        self.cfg = cfg
        self.retry_failed = retry_failed
        self.run_id = datetime.now(timezone.utc).strftime("run-%Y%m%dT%H%M%SZ-") + uuid.uuid4().hex[:6]
        self.ledger = UsageLedger(self.run_id)
        self.ckpt = Checkpoint()
        self.persist_lock = asyncio.Lock()
        self.stats = Counter()
        self.in_progress: set = set()
        self.t0 = time.monotonic()
        self.quality = Counter()
        self.source_counts = Counter()
        self.quota_exhausted: Optional[str] = None

    # ---------------- selection ----------------
    def select_targets(self, snap: Dict[str, Any]) -> Dict[str, List[Dict[str, Any]]]:
        done, todo, parked = [], [], []
        for c in sorted(snap["companies"], key=lambda r: (r.get("display_name") or "").lower()):
            if self.cfg.only_ids and c["id"] not in self.cfg.only_ids:
                continue
            chunks = snap["related"].get(c["id"], {}).get("chunks", [])
            prof = next((ch.get("metadata") or {} for ch in chunks if ch["chunk_index"] == CHUNK_PROFILE), {})
            ck = self.ckpt.get(c["id"])
            hint = HINTS_DIR / f"{c['id']}.json"
            new_hints = (prof.get("status") in ("LIMITED", "NO_PUBLIC_INFORMATION") and hint.exists()
                         and datetime.fromtimestamp(hint.stat().st_mtime, timezone.utc).isoformat() > (prof.get("enriched_at") or ""))
            if not self.cfg.force and not new_hints and prof.get("status") in DONE_STATUSES and prof.get("research_version") == RESEARCH_VERSION:
                done.append(c)
            elif ck.get("status") == "failed" and ck.get("attempts", 0) >= self.cfg.max_company_attempts and not self.retry_failed:
                parked.append(c)
            else:
                todo.append(c)
        if self.cfg.limit:
            todo = todo[: self.cfg.limit]
        return {"done": done, "todo": todo, "parked": parked}

    # ---------------- monitoring ----------------
    def write_status(self, total: int, batches_total: int, batch_no: int, phase: str) -> None:
        cks = self.ckpt.data["companies"]
        st = Counter(v.get("status") for v in cks.values())
        st["pending"] = total - sum(n for k, n in st.items() if k != "pending")
        retry_queue = [k for k, v in cks.items() if v.get("status") == "failed" and v.get("attempts", 0) < self.cfg.max_company_attempts]
        manual = [k for k, v in cks.items() if v.get("needs_manual_review") or (v.get("status") == "failed" and v.get("attempts", 0) >= self.cfg.max_company_attempts)]
        totals = dict(self.ledger.totals)
        elapsed = time.monotonic() - self.t0
        done_run = self.stats["completed"] + self.stats["failed"]
        _atomic_write(STATUS_FILE, {
            "run_id": self.run_id, "phase": phase, "updated_at": _now(), "research_version": RESEARCH_VERSION,
            "total_companies": total,
            "checkpoint_status_counts": dict(st),
            "this_run": dict(self.stats),
            "in_progress": sorted(self.in_progress),
            "retry_queue": retry_queue, "needs_manual_review": manual,
            "batch_progress": {"batch": batch_no, "of": batches_total, "batch_size": self.cfg.batch_size},
            "quality_this_run": dict(self.quality),
            "research_source_counts": dict(self.source_counts),
            "api_usage": totals,
            "estimated_cost_usd": UsageLedger.cost(totals),
            "duration_s": round(elapsed),
            "avg_s_per_company": round(elapsed / done_run, 1) if done_run else None,
        })

    def _crawl_run(self, batch_no: int, n: int) -> Optional[str]:
        try:
            r = client().table("crawl_runs").insert({
                "domain": "company", "target_url": f"enrichment://{self.run_id}/batch-{batch_no:03d}",
                "status": "running", "pages_discovered": n, "pages_processed": 0, "records_created": 0,
                "started_at": _now()}).execute()
            return r.data[0]["id"]
        except Exception as exc:  # noqa: BLE001
            logger.warning("could not create crawl_run: %s", exc)
            return None

    def _finish_crawl_run(self, run_id: Optional[str], ok: int, records: int, failures: Dict[str, str]) -> None:
        if not run_id:
            return
        try:
            client().table("crawl_runs").update({
                "status": "completed" if ok else "failed", "pages_processed": ok, "records_created": records,
                "error_message": json.dumps(failures)[:4000] if failures else None, "completed_at": _now()}).eq("id", run_id).execute()
        except Exception as exc:  # noqa: BLE001
            logger.warning("could not update crawl_run: %s", exc)

    # ---------------- per company ----------------
    @staticmethod
    def _cached_research(cid: str, max_age_days: int = 14) -> Optional[Dict[str, Any]]:
        """Reuse a completed research stage (search + crawl + extraction) so retries never pay for it twice."""
        p = RAW_DIR / f"{cid}.research.json"
        if not p.exists():
            return None
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
            age = datetime.now(timezone.utc) - datetime.fromisoformat(d["saved_at"])
            if d.get("research_version") == RESEARCH_VERSION and age.days < max_age_days:
                return d["research"]
        except Exception:  # noqa: BLE001
            return None
        return None

    async def process(self, company: Dict[str, Any], related: Dict[str, Any], crawl_run_id: Optional[str]) -> Dict[str, Any]:
        cid = company["id"]
        ck = self.ckpt.get(cid)
        attempts = ck.get("attempts", 0) + 1
        self.in_progress.add(cid)
        await self.ckpt.update(cid, name=company["display_name"], status="in_progress", attempts=attempts, run_id=self.run_id, started_at=_now())
        t = time.monotonic()
        try:
            research = self._cached_research(cid)
            if research is None:
                research = await asyncio.wait_for(research_company(company, self.cfg, self.llm, self.fetcher), timeout=COMPANY_TIMEOUT_S)
                if research["status"] == "NEEDS_SEARCH":
                    self.stats["needs_search"] += 1
                    await self.ckpt.update(cid, status="needs_search", attempts=attempts - 1,
                                           website_attempts=research.get("website_attempts"),
                                           last_error="no verifiable website; awaiting web-search hints")
                    logger.info("[%s] %s -> needs web search (%s)", cid[:8], company["display_name"],
                                "; ".join(f"{a['url']}: {a['verdict']}" for a in research.get("website_attempts") or []) or "no website")
                    return {"ok": True, "records": 0, "needs_search": True}
                _atomic_write(RAW_DIR / f"{cid}.research.json", {"research_version": RESEARCH_VERSION, "saved_at": _now(), "research": research})
            else:
                self.stats["research_cache_hits"] += 1
            ex = research.get("extracted")
            if research["status"] == "NO_PUBLIC_INFORMATION" or not ex:
                status = "NO_PUBLIC_INFORMATION"
                analysis = unknown_analysis(self.catalogue)
            else:
                verified = research.get("website_verified") or research.get("external_identity_confirmed")
                status = "ENRICHED" if verified else "LIMITED"
                corpus = " ".join(p.get("text", "") for p in research.get("pages") or []) + " " + research.get("grounded_text", "")
                analysis = await analyse(company, ex, self.catalogue, self.llm, corpus, limited=not verified)
            (RAW_DIR / f"{cid}.json").write_text(json.dumps({"company": company, "research": research, "analysis": analysis,
                                                              "status": status, "run_id": self.run_id}, indent=1, default=str), encoding="utf-8")
            if self.cfg.dry_run:
                result = {"written": {}, "quality": {"score": None, "classification": "DRY_RUN"}}
            else:
                async with self.persist_lock:
                    result = await asyncio.to_thread(Persister(self.catalogue, self.industries).persist,
                                                     company, related, research, analysis, crawl_run_id, status)
            q = result["quality"]
            self.quality[q["classification"]] += 1
            self.source_counts["official_pages"] += len(research.get("pages") or []) if research.get("website_verdict") == "yes" else 0
            self.source_counts["external_sources"] += len(research.get("external_about_target") or [])
            self.source_counts["search_queries"] += len((research.get("grounding") or {}).get("queries", []))
            self.stats["completed"] += 1
            self.stats[status] += 1
            records = sum(v for v in result["written"].values() if isinstance(v, int))
            await self.ckpt.update(cid, status="completed", enrichment_status=status, score=q["score"], classification=q["classification"],
                                   secs=round(time.monotonic() - t, 1), last_error=None, records_written=records,
                                   needs_manual_review=status != "ENRICHED")
            logger.info("[%s] %s -> %s score=%s (%s) in %.0fs", cid[:8], company["display_name"], status, q["score"], q["classification"], time.monotonic() - t)
            return {"ok": True, "records": records}
        except QuotaExhaustedError as exc:
            # Not the company's fault: return it to the queue without spending an attempt.
            self.quota_exhausted = str(exc)
            self.stats["paused_by_quota"] += 1
            await self.ckpt.update(cid, status="pending", attempts=attempts - 1, last_error="paused: provider daily quota exhausted")
            logger.warning("[%s] %s paused: provider daily quota exhausted", cid[:8], company["display_name"])
            return {"ok": False, "error": "quota", "quota": True}
        except Exception as exc:  # noqa: BLE001
            err = f"{type(exc).__name__}: {exc}"
            logger.error("[%s] %s FAILED: %s", cid[:8], company["display_name"], err[:300])
            self.stats["failed"] += 1
            await self.ckpt.update(cid, status="failed", last_error=err[:1500], trace=traceback.format_exc()[-3000:],
                                   needs_manual_review=attempts >= self.cfg.max_company_attempts)
            if not self.cfg.dry_run:
                try:
                    async with self.persist_lock:
                        await asyncio.to_thread(Persister(self.catalogue, self.industries).persist_failure, company, related, err, attempts)
                except Exception as exc2:  # noqa: BLE001
                    logger.warning("could not record failure in DB: %s", exc2)
            return {"ok": False, "error": err}
        finally:
            self.in_progress.discard(cid)

    # ---------------- run ----------------
    async def run(self) -> Dict[str, Any]:
        snap = load_snapshot()
        self.catalogue = load_catalogue()
        self.industries = snap["industries"]
        sel = self.select_targets(snap)
        todo = sel["todo"]
        total = len(snap["companies"])
        batches = [todo[i:i + self.cfg.batch_size] for i in range(0, len(todo), self.cfg.batch_size)]
        self.ckpt.data["runs"].append({"run_id": self.run_id, "started_at": _now(), "targets": len(todo),
                                       "already_done": len(sel["done"]), "parked": len(sel["parked"]),
                                       "config": {k: v for k, v in vars(self.cfg).items() if k != "only_ids"}})
        logger.info("run %s: %d companies, %d to process in %d batches (%d already at %s, %d parked for manual review)",
                    self.run_id, total, len(todo), len(batches), len(sel["done"]), RESEARCH_VERSION, len(sel["parked"]))
        self.ledger.totals["billing"] = self.cfg.billing
        self.llm = GeminiResearchClient(self.cfg, self.ledger)
        self.fetcher = WebFetcher(self.cfg, self.ledger)
        sem = asyncio.Semaphore(self.cfg.concurrency)
        try:
            for bi, batch in enumerate(batches, 1):
                crawl_run_id = None if self.cfg.dry_run else await asyncio.to_thread(self._crawl_run, bi, len(batch))
                self.write_status(total, len(batches), bi, "running")

                async def guarded(c):
                    async with sem:
                        if self.quota_exhausted:
                            return c, {"ok": False, "error": "quota", "quota": True}
                        r = await self.process(c, snap["related"].get(c["id"], {}), crawl_run_id)
                        self.write_status(total, len(batches), bi, "running")
                        return c, r

                results = await asyncio.gather(*(guarded(c) for c in batch))
                ok = sum(1 for _, r in results if r["ok"] and not r.get("needs_search"))
                failures = {c["display_name"]: r["error"][:200] for c, r in results if not r["ok"] and not r.get("quota")}
                if self.quota_exhausted:
                    failures["_paused"] = "provider daily quota exhausted; remaining companies left pending"
                await asyncio.to_thread(self._finish_crawl_run, crawl_run_id, ok, sum(r.get("records", 0) for _, r in results), failures)
                logger.info("batch %d/%d done: %d ok, %d failed | usage %s | cost %s", bi, len(batches), ok, len(failures),
                            self.ledger.totals, UsageLedger.cost(self.ledger.totals))
                if self.quota_exhausted:
                    logger.error("Stopping: provider daily quota exhausted. Re-run the same command after the quota resets; "
                                 "completed companies are skipped and cached research is reused.")
                    break
        finally:
            await self.fetcher.close()
            phase = "paused_quota_exhausted" if self.quota_exhausted else "finished"
            self.ckpt.data["runs"][-1].update(finished_at=_now(), phase=phase, stats=dict(self.stats), usage=dict(self.ledger.totals),
                                              cost=UsageLedger.cost(self.ledger.totals), quota_error=self.quota_exhausted)
            _atomic_write(CHECKPOINT_FILE, self.ckpt.data)
            self.write_status(total, len(batches), len(batches), phase)
        return {"run_id": self.run_id, "phase": phase, "quota_error": (self.quota_exhausted or "")[:400],
                "processed_ok": self.stats["completed"], "stats": dict(self.stats), "usage": dict(self.ledger.totals),
                "cost": UsageLedger.cost(self.ledger.totals), "duration_s": round(time.monotonic() - self.t0)}
