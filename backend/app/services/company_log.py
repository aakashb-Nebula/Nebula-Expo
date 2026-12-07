"""
Stall visitor log: every company a visitor selects, one row in an Excel sheet, for assessment afterwards.

Write-only: nothing in the application reads this file. A failure here is logged and never stops the visitor's flow.
File: <exhibition dir>/company_visits.xlsx (NEBULA_EXHIBITION_DIR, else storage/processed/exhibition), or
COMPANY_LOG_FILE to put it elsewhere. Open it in Excel any time; if it is open and locked while a row is written,
the row goes to company_visits_pending.csv and is moved into the sheet with the next row.
"""
from __future__ import annotations

import csv
import os
import threading
from datetime import datetime
from typing import Dict, Optional

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)

COLUMNS = ["Date", "Time", "Company", "Company ID", "Listed", "How selected", "Sector", "Website", "Session"]
_lock = threading.Lock()
_last: Dict[str, str] = {}      # session -> company: the same company chosen again in one session is one row


def log_path() -> str:
    own = os.environ.get("COMPANY_LOG_FILE")
    if own:
        return own
    folder = os.environ.get("NEBULA_EXHIBITION_DIR") or os.path.join(str(settings.STORAGE_PROCESSED_DIR), "exhibition")
    return os.path.join(folder, "company_visits.xlsx")


def log_company(company: Optional[str], *, how: str, session_id: Optional[str] = None, company_id: Optional[str] = None,
                listed: Optional[bool] = None, sector: Optional[str] = None, website: Optional[str] = None) -> None:
    """One row for one company selection. Never raises."""
    try:
        name = " ".join(str(company or "").split())
        if not name:
            return
        key = name.lower()
        with _lock:
            if session_id and _last.get(session_id) == key:
                return
            if session_id:
                _last[session_id] = key
            now = datetime.now()
            row = [now.strftime("%Y-%m-%d"), now.strftime("%H:%M:%S"), name, company_id or "",
                   "" if listed is None else ("Yes" if listed else "No"), how, sector or "", website or "",
                   session_id or ""]
            _write(row)
    except Exception as exc:                                    # noqa: BLE001
        logger.warning("Company log: could not record %r: %s", company, exc)


def _write(row) -> None:
    path = log_path()
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    pending = os.path.splitext(path)[0] + "_pending.csv"
    rows = []
    if os.path.exists(pending):
        with open(pending, newline="", encoding="utf-8") as f:
            rows = [r for r in csv.reader(f) if r]
    rows.append(row)
    try:
        from openpyxl import Workbook, load_workbook
        if os.path.exists(path):
            wb = load_workbook(path)
            ws = wb.active
        else:
            wb = Workbook()
            ws = wb.active
            ws.title = "Company visits"
            ws.append(COLUMNS)
            ws.freeze_panes = "A2"
            for col, width in zip("ABCDEFGHI", (12, 10, 36, 22, 8, 22, 22, 30, 38)):
                ws.column_dimensions[col].width = width
        for r in rows:
            ws.append(r)
        wb.save(path)
        if os.path.exists(pending):
            os.remove(pending)
    except Exception as exc:                                    # noqa: BLE001  (sheet open in Excel, ...)
        with open(pending, "a", newline="", encoding="utf-8") as f:
            csv.writer(f).writerow(row)
        logger.warning("Company log: sheet not writable (%s); kept in %s", exc, pending)
