"""Build backend/app/content/classification.json from the rows extracted from
NEBULA_Company_Classification_Reverified.pdf (Sections A, B and C).

Usage: python backend/scripts/build_classification.py <cls_entries.json> [exhibition_list.txt]

exhibition_list.txt (optional): `pdftotext -layout NEBULA_Exhibition_Company_List.pdf` output. A row marked
"(also #N)" is the same company registered twice; the name registered as #N becomes one of its aliases, so both
directory records reach the same classification.

Each output row: {no, name, aliases, section, status, sector_id, subsector, sector_label, subsector_label}
  section A/B -> status VERIFIED (classification verified in the document)
  section C   -> status TENTATIVE (the document's own status kept in `document_status`)
  Unclassified rows -> sector_id "general", status UNKNOWN (discovery-first)
Nothing here touches Supabase.
"""
from __future__ import annotations

import json
import pathlib
import re
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[1]
LIB = ROOT / "app" / "content" / "library" / "sectors"
OUT = ROOT / "app" / "content" / "classification.json"

# Rows whose identity the document says must be confirmed before anything company-specific is shown.
IDENTITY_CHECK = {"meiyappan mohan": "The name may refer to a person rather than an organisation; confirm the organisation with the visitor."}


def sub_index():
    idx = {}
    for p in sorted(LIB.glob("*.yaml")):
        d = yaml.safe_load(p.read_text(encoding="utf-8"))
        for s in d if isinstance(d, list) else [d]:
            for key, sub in (s.get("subsectors") or {}).items():
                idx[norm_label(sub["name"])] = (s["id"], key, s["name"], sub["name"])
    return idx


def norm_label(s: str) -> str:
    s = re.sub(r"\(\d+\)\s*$", "", s or "").strip()
    s = s.replace("–", "-").replace("—", "-").replace("�", "-")
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def split_name(raw: str):
    """'CRI Pumps [C.R.I. Pumps Pvt Ltd]' -> ('CRI Pumps', ['C.R.I. Pumps Pvt Ltd'])"""
    s = re.sub(r"\s*\(also #\d+\)", "", raw).strip()
    s = re.sub(r"\s*\([^)]*$", "", s).strip()  # a parenthetical the PDF line cut off ("... Foundation (A")
    aliases = []
    for m in re.findall(r"\[([^\]]+)\]", s):
        m = re.sub(r"^(registered as|also known as|aka)\s+", "", m.strip(), flags=re.I)
        aliases.append(m.split(",")[0].strip())
    s = re.sub(r"\s*\[[^\]]+\]", "", s).strip()
    m = re.search(r"\(([^)]+)\)\s*$", s)
    # "(INDIA)", "(P) Ltd" etc. belong to the name, they are not another name for the company
    legal = re.fullmatch(r"(india|p|pvt|opc|private|limited|ltd|llp)[\s.]*", m.group(1).strip(), re.I) if m else None
    if m and not legal and not re.search(r"\d", m.group(1)):
        aliases.append(m.group(1).strip())
        s = s[: m.start()].strip()
    return s, [a for a in aliases if a and a.lower() != s.lower()]


def exhibition_names(path: str) -> dict:
    """{number: name} from the exhibition list (lines like '95   VC Green Energy Private Limited   https://...')."""
    out = {}
    for line in pathlib.Path(path).read_text(encoding="utf-8", errors="ignore").splitlines():
        m = re.match(r"\s*(\d{1,3})\s{2,}(.+?)(?:\s{2,}.*)?$", line)
        if m:
            out.setdefault(int(m.group(1)), m.group(2).strip())
    return out


def main(src: str, listing: str = "") -> None:
    rows = json.loads(pathlib.Path(src).read_text(encoding="utf-8"))
    numbered = exhibition_names(listing) if listing else {}
    idx = sub_index()
    out, missing = [], []
    for r in rows:
        name, aliases = split_name(r["name"])
        for n in re.findall(r"\(also #(\d+)\)", r["name"]):
            other = numbered.get(int(n))
            if other and other.lower() != name.lower() and other not in aliases:
                aliases.append(other)
        if r["section"] == "B":
            label = re.sub(r"^Proposed:\s*", "", r["sector"])
        else:
            label = r.get("sub") or ""
        key = norm_label(label)
        if "unclassified" in key:
            hit = ("general", None, "Not yet classified", None)
        else:
            hit = idx.get(key)
        if not hit:
            missing.append((r["no"], r["name"], label))
            continue
        status = {"A": "VERIFIED", "B": "VERIFIED", "C": "TENTATIVE"}[r["section"]]
        if hit[0] == "general":
            status = "UNKNOWN"
        row = dict(no=r["no"], name=name, aliases=aliases, section=r["section"], status=status,
                   sector_id=hit[0], subsector=hit[1], sector_label=hit[2], subsector_label=hit[3])
        if r.get("status"):
            row["document_status"] = r["status"]
        if name.lower() in IDENTITY_CHECK:
            row["identity_check"] = IDENTITY_CHECK[name.lower()]
        out.append(row)
    if missing:
        raise SystemExit(f"unmapped rows: {missing}")
    OUT.write_text(json.dumps({"source": "NEBULA_Company_Classification_Reverified.pdf", "rows": out}, indent=1,
                              ensure_ascii=False), encoding="utf-8")
    by = {}
    for r in out:
        by[r["status"]] = by.get(r["status"], 0) + 1
    print(f"{len(out)} rows -> {OUT}  {by}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "")
