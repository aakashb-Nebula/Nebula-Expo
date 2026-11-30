"""Configuration for the company enrichment pipeline."""
from dataclasses import dataclass, field
from pathlib import Path

from app.core.config import settings

# Bump when research/analysis logic changes materially; companies enriched with an
# older version are re-processed on the next run (unless --skip-outdated is given).
RESEARCH_VERSION = "2026.11-v1"

# Reserved knowledge_chunks.chunk_index values (domain='company', company_id=<id>).
CHUNK_PROFILE = 9001        # enrichment profile + status + quality score (commit marker)
CHUNK_OPPORTUNITIES = 9002  # pain points / opportunities with evidence classification
CHUNK_NEBULA = 9003         # NEBULA service / capability mapping
CHUNK_ECI = 9004            # ECI Phase 0-6 mapping
CHUNK_KINDS = {
    CHUNK_PROFILE: "enrichment_profile",
    CHUNK_OPPORTUNITIES: "opportunities",
    CHUNK_NEBULA: "nebula_mapping",
    CHUNK_ECI: "eci_phase_mapping",
}

ENRICHMENT_DIR: Path = settings.STORAGE_PROCESSED_DIR / "enrichment"
ENRICHMENT_DIR.mkdir(parents=True, exist_ok=True)
CHECKPOINT_FILE = ENRICHMENT_DIR / "checkpoint.json"
STATUS_FILE = ENRICHMENT_DIR / "status.json"
LEDGER_FILE = ENRICHMENT_DIR / "usage_ledger.jsonl"
RAW_DIR = ENRICHMENT_DIR / "raw"          # per-company raw research artefacts (for manual review)
REPORTS_DIR = ENRICHMENT_DIR / "reports"
HINTS_DIR = ENRICHMENT_DIR / "search_hints"   # written by web-search agents (free search mode)
RAW_DIR.mkdir(parents=True, exist_ok=True)
HINTS_DIR.mkdir(parents=True, exist_ok=True)
REPORTS_DIR.mkdir(parents=True, exist_ok=True)

VALID_INDUSTRY_SLUGS = [
    "manufacturing", "hospitality", "agencies", "education", "healthcare",
    "it-saas", "logistics", "agri", "marketing", "other",
]

# Allowed values discovered from live CHECK constraints.
LOCATION_TYPES = ["headquarters", "office", "factory", "branch", "warehouse", "other"]
ALIAS_TYPES = ["trade_name", "abbreviation", "brand", "former_name", "other"]
SOURCE_TYPES = ["website", "html", "news", "pdf", "directory", "other", "report"]

# Gemini pricing used for cost *estimates* (USD, gemini-2.5-flash paid tier).
PRICE_INPUT_PER_M = 0.30
PRICE_OUTPUT_PER_M = 2.50      # output incl. thinking tokens
PRICE_GROUNDED_PER_K = 35.0    # per 1,000 grounded prompts beyond the free daily allowance
GROUNDED_FREE_PER_DAY = 1500


@dataclass
class EnrichmentConfig:
    batch_size: int = 20
    concurrency: int = 4                 # companies researched in parallel within a batch
    llm_requests_per_minute: int = 40    # global Gemini rate limit
    http_concurrency: int = 8            # global outbound website fetches
    http_timeout_s: float = 15.0
    llm_timeout_s: float = 150.0
    max_retries: int = 4                 # per external call (exponential backoff)
    max_company_attempts: int = 3        # across runs before parking for manual review
    max_site_pages: int = 7              # homepage + prioritised internal pages
    page_text_chars: int = 6000
    model: str = field(default_factory=lambda: settings.GEMINI_MODEL or "gemini-2.5-flash")  # grounded mode only
    # "hints": free mode - official-site crawling + search hints written by the session's web-search agents
    # "grounded": Gemini Google-Search grounding (needs paid quota for full runs)
    search_mode: str = "hints"
    # Structuring models tried in order; a model whose free daily quota runs out is skipped for the run.
    llm_models: list = field(default_factory=lambda: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite",
                                                      "gemma-4-26b-a4b-it", "gemini-3.5-flash"])
    billing: str = "free_tier"           # no paid services are used unless this is changed deliberately
    force: bool = False                  # re-research companies already at RESEARCH_VERSION
    only_ids: list = field(default_factory=list)
    limit: int = 0                       # 0 = no limit
    dry_run: bool = False                # research + analyse but do not write to Supabase
