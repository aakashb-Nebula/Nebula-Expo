"""The stall's company log: every selected company, one row in an Excel sheet."""
import os

from openpyxl import load_workbook

from app.services import company_log
from app.services.visitor_orchestrator import visitor_orchestrator


def rows(path):
    return [list(r) for r in load_workbook(path).active.iter_rows(values_only=True)]


def test_each_selection_is_one_row(tmp_path, monkeypatch):
    path = str(tmp_path / "log.xlsx")
    monkeypatch.setenv("COMPANY_LOG_FILE", path)
    company_log.log_company("Acme  Ltd", how="Confirmed", session_id="s1", company_id="c1", listed=True)
    company_log.log_company("acme ltd", how="New company entered", session_id="s1")   # same company again: no row
    company_log.log_company("Beta", how="New company entered", session_id="s1", listed=False, sector="retail")
    r = rows(path)
    assert r[0] == company_log.COLUMNS
    assert [x[2] for x in r[1:]] == ["Acme Ltd", "Beta"]
    assert r[1][4] == "Yes" and r[2][4] == "No" and r[2][6] == "retail"


def test_locked_sheet_keeps_rows_and_never_raises(tmp_path, monkeypatch):
    path = str(tmp_path / "log.xlsx")
    monkeypatch.setenv("COMPANY_LOG_FILE", path)
    os.makedirs(path)                                   # a folder in the sheet's place: it cannot be saved
    company_log.log_company("Gamma", how="Confirmed", session_id="s2")
    pending = str(tmp_path / "log_pending.csv")
    assert "Gamma" in open(pending, encoding="utf-8").read()
    os.rmdir(path)
    company_log.log_company("Delta", how="Confirmed", session_id="s2")
    assert [x[2] for x in rows(path)[1:]] == ["Gamma", "Delta"] and not os.path.exists(pending)


def test_selection_paths_write_rows(tmp_path, monkeypatch):
    path = str(tmp_path / "log.xlsx")
    monkeypatch.setenv("COMPANY_LOG_FILE", path)
    sid = visitor_orchestrator.start_session()
    visitor_orchestrator.register_unverified_company(sid, "Zeta Works", "manufacturing", "https://zeta.example")
    r = rows(path)
    assert r[-1][2] == "Zeta Works" and r[-1][5] == "New company entered" and r[-1][7] == "https://zeta.example"
