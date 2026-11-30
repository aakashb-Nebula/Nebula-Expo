# Company enrichment pipeline

Researches every company in Supabase, verifies identity, extracts cited facts, classifies opportunities
(CONFIRMED / INFERRED / ILLUSTRATIVE / UNKNOWN), maps them to the NEBULA catalogue and the ECI Phase 0-6
framework, scores profile quality, and persists everything into the existing schema. Runs standalone;
the exhibition app only reads the results.

## Where data goes (existing schema only)
| Data | Table |
|---|---|
| overview, legal name, website, HQ, founded year, status, confidence (= quality/100) | `companies` |
| alternate names / products & services / operations / technologies / locations | `company_aliases`, `company_products`, `company_operations`, `company_technologies`, `company_locations` |
| primary industry | `company_industries` |
| every fetched page / third-party source (+ batch link) | `source_documents` (`crawl_run_id`) |
| enrichment profile + status + quality breakdown (commit marker) | `knowledge_chunks` chunk_index 9001 |
| opportunities / NEBULA mapping / ECI mapping | `knowledge_chunks` 9002 / 9003 / 9004 |
| batch monitoring | `crawl_runs` (one row per batch) |

Local state: `backend/storage/processed/enrichment/` (checkpoint.json, status.json, usage_ledger.jsonl,
raw/ per-company artefacts for manual review, search_hints/, reports/, pre-enrichment backup).

## Commands (run from `backend/`)
```
.venv\Scripts\python.exe scripts\run_company_enrichment.py inventory          # read-only audit
.venv\Scripts\python.exe scripts\run_company_enrichment.py run                # resumable; skips done companies
.venv\Scripts\python.exe scripts\run_company_enrichment.py status             # progress / usage dashboard
.venv\Scripts\python.exe scripts\run_company_enrichment.py export-search-queue  # companies needing web search
.venv\Scripts\python.exe scripts\run_company_enrichment.py validate           # dataset audit -> reports/validation_latest.json
.venv\Scripts\python.exe scripts\run_company_enrichment.py retry-failed       # include parked failures
```
Options: `--batch-size 20 --concurrency 4 --rpm 14 --limit N --ids a,b --force --dry-run
--search-mode hints|grounded --models m1,m2`.

## Free mode (default) and how to resume
1. `run` crawls each company's recorded website, verifies it (name check + LLM content check), and structures
   it with free-tier Gemini-family models (fallback chain: gemini-3.5-flash-lite -> gemini-3.1-flash-lite ->
   gemma-4-26b-a4b-it -> gemini-3.5-flash). When every model's daily free quota is used, the run pauses
   cleanly (`paused_quota_exhausted`); re-run the same command the next day.
2. Companies without a verifiable website are queued (`needs_search`) and nothing is written for them.
3. `export-search-queue` writes `search_queue.json`. Web-search agents in a Claude Code session follow
   `storage/processed/enrichment/SEARCH_AGENT_INSTRUCTIONS.md` and write `search_hints/<id>.json`
   (URLs only - the pipeline fetches and verifies every URL itself). Claude Code limits web searches to
   ~200 per turn; ask Claude to "continue the enrichment search pass" in a new turn, or raise
   `CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION`.
4. `run` again: companies with new hints (and LIMITED / NO_PUBLIC_INFORMATION companies whose hints are newer
   than their profile) are processed; everything else is skipped.

Paid alternative: `run --search-mode grounded --models gemini-2.5-flash` uses Google-Search grounding
(needs a billed Gemini key; ~$0.05/company measured).

## Safety rules enforced in code
- Facts without a valid source citation are dropped; pages of a site judged not to be the company's never count.
- Facts about an unverified identity never touch core tables (kept in chunk 9001 for review only).
- CONFIRMED needs a cited challenge/initiative source; INFERRED needs documented facts; else ILLUSTRATIVE.
- Litigation / debt / financial-distress items are removed; unsupported figures are stripped.
- Existing data is only filled or replaced by stronger cited evidence; previous values are stored in
  chunk 9001 `previous_values`. Full pre-run backup: `pre_enrichment_backup_*.json`.
