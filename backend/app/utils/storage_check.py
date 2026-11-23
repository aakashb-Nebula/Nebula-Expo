"""Source documents inspection and verification utility."""
from pathlib import Path
from typing import Any, Dict
from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("utils.storage_check")


def check_source_documents() -> Dict[str, Any]:
    """Inspect and verify the availability and readability of source documents.

    Expected files:
    - nebula.html: Original company info HTML
    - company_master_list: Excel (.xlsx) or CSV (.csv) containing target companies
    """
    source_dir = settings.STORAGE_SOURCE_DOCUMENTS_DIR

    # 1. Nebula HTML
    nebula_file = source_dir / "nebula.html"
    nebula_info: Dict[str, Any] = {
        "expected_path": str(nebula_file),
        "present": False,
        "readable": False,
        "size_bytes": 0,
    }

    if nebula_file.exists() and nebula_file.is_file():
        try:
            size = nebula_file.stat().st_size
            nebula_info["present"] = True
            nebula_info["size_bytes"] = size
            # Verify read
            with open(nebula_file, "r", encoding="utf-8", errors="replace") as f:
                snippet = f.read(200)
            nebula_info["readable"] = True
            nebula_info["snippet"] = snippet[:100] + "..." if len(snippet) > 100 else snippet
        except Exception as exc:
            nebula_info["readable"] = False
            nebula_info["error"] = str(exc)

    # 2. Company Master List (.xlsx or .csv)
    master_xlsx = source_dir / "company_master_list.xlsx"
    master_csv = source_dir / "company_master_list.csv"

    chosen_file: Path = master_xlsx if master_xlsx.exists() else master_csv
    master_info: Dict[str, Any] = {
        "expected_paths": [str(master_xlsx), str(master_csv)],
        "present": False,
        "readable": False,
        "detected_path": None,
        "format": None,
        "size_bytes": 0,
        "row_count": None,
    }

    if chosen_file.exists() and chosen_file.is_file():
        master_info["present"] = True
        master_info["detected_path"] = str(chosen_file)
        master_info["format"] = chosen_file.suffix.lower().lstrip(".")
        master_info["size_bytes"] = chosen_file.stat().st_size

        try:
            if chosen_file.suffix.lower() == ".csv":
                import pandas as pd
                df = pd.read_csv(chosen_file, nrows=5)
                # Count total rows
                total_df = pd.read_csv(chosen_file)
                master_info["readable"] = True
                master_info["row_count"] = len(total_df)
                master_info["columns"] = list(df.columns)
            elif chosen_file.suffix.lower() in [".xlsx", ".xls"]:
                import pandas as pd
                df = pd.read_excel(chosen_file, nrows=5)
                total_df = pd.read_excel(chosen_file)
                master_info["readable"] = True
                master_info["row_count"] = len(total_df)
                master_info["columns"] = list(df.columns)
        except Exception as exc:
            master_info["readable"] = False
            master_info["error"] = str(exc)

    return {
        "source_directory": str(source_dir),
        "nebula_html": nebula_info,
        "company_master_list": master_info,
        "all_source_files_ready": nebula_info["readable"] and master_info["readable"],
    }
