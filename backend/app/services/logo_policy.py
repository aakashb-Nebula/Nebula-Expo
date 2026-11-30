"""Which company logo may be shown, decided by the logo audit (read-only; Supabase records are not changed).

`storage/processed/logo_audit/logo_audit.json` was produced by a visual audit of every row in `company_logos`
(each logo checked on contact sheets; demo companies against their official websites). Its verdicts:
  ok          the image shows this company's mark -> `use_storage_path` may be shown
  wrong       another company's logo, a parked-domain / placeholder image, or a photo -> never shown
  unverified  could not be confirmed -> not shown
  missing     no logo row for a directory company
Companies without an "ok" verdict get the neutral company-name treatment in the UI and the film.

When the audit file is absent the policy is permissive (previous behaviour), so nothing breaks in a fresh checkout.
"""
from __future__ import annotations

import json
import os
import re
from functools import lru_cache
from typing import Any, Dict, Optional

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("services.logo_policy")

AUDIT_FILE = os.path.join(settings.STORAGE_PROCESSED_DIR, "logo_audit", "logo_audit.json")
LOGO_PREFIX = "/api/v1/storage/logo/"


_SUFFIX = re.compile(r"\b(private|pvt|limited|ltd|llp|inc|incorporated|company|co|corporation|corp)\b\.?", re.I)


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", _SUFFIX.sub("", (s or "").lower()))


@lru_cache(maxsize=1)
def _index() -> Optional[Dict[str, Any]]:
    if not os.path.exists(AUDIT_FILE):
        return None
    try:
        with open(AUDIT_FILE, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError) as exc:
        logger.warning("logo_policy: audit unreadable (%s); logos shown as stored", exc)
        return None
    by_id: Dict[str, Dict[str, Any]] = {}
    by_name: Dict[str, Dict[str, Any]] = {}
    for key, c in (data.get("companies") or {}).items():
        by_id[key.replace("visitor:", "")] = c
        for vid in c.get("visitor_ids") or []:
            by_id.setdefault(vid, c)
        if c.get("name"):
            by_name.setdefault(_norm(c["name"]), c)
    return {"by_id": by_id, "by_name": by_name}


def _entry(company_id: str = "", name: str = "") -> Optional[Dict[str, Any]]:
    idx = _index()
    if not idx:
        return None
    return idx["by_id"].get(company_id or "") or idx["by_name"].get(_norm(name))


def audit_available() -> bool:
    return _index() is not None


def verdict(company_id: str = "", name: str = "") -> Optional[str]:
    e = _entry(company_id, name)
    return e.get("verdict") if e else None


def approved_logo_url(company_id: str = "", name: str = "") -> Optional[str]:
    """Same-origin URL of the audited logo, or None when no logo may be shown."""
    e = _entry(company_id, name)
    if not e or e.get("verdict") != "ok" or not e.get("use_storage_path"):
        return None
    return LOGO_PREFIX + e["use_storage_path"]


def filter_logo_url(url: Optional[str], company_id: str = "", name: str = "") -> Optional[str]:
    """Pass a stored logo URL through the audit: keep it only when it is the approved logo for this company."""
    if not audit_available():
        return url
    approved = approved_logo_url(company_id, name)
    if not url:
        return approved
    if url.startswith(LOGO_PREFIX):
        return approved  # the approved row (which may differ from the first stored row) or None
    # external / local URLs (e.g. film-lab fixtures) are left to the caller, but never for a non-ok company
    v = verdict(company_id, name)
    return url if v in (None, "ok") else None
