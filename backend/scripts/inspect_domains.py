"""Inspect JOURNEYS domains and CAT courses."""
import json
from bs4 import BeautifulSoup
from pathlib import Path

html_path = Path("backend/storage/source_documents/nebula.html")
with open(html_path, "r", encoding="utf-8", errors="replace") as f:
    content = f.read()

soup = BeautifulSoup(content, "html.parser")
scripts = soup.find_all("script")
s3 = scripts[3].string or scripts[3].text or ""

from inspect_html_json import extract_js_object

j = json.loads(extract_js_object("JOURNEYS", s3))
domains = j.get("domains", [])
print(f"Total domains in JOURNEYS: {len(domains)}")
for d in domains:
    print(f"\n=== Domain: {d.get('id')} - {d.get('name')} ===")
    print("  Introduction:", d.get("introduction")[:100] if d.get("introduction") else "")
    print("  Audiences:", d.get("audiences"))
    print("  Solutions:", d.get("solutions"))
    phases = d.get("phases", [])
    print(f"  Phases ({len(phases)}):")
    for p in phases:
        print(f"    - Phase {p.get('number')}: {p.get('title')} ({p.get('nav_label')})")
        print(f"      Outcomes: {p.get('outcomes')}")

c = json.loads(extract_js_object("CAT", s3))
courses = c.get("courses", [])
print(f"\nTotal courses in CAT['courses']: {len(courses)}")
for crs in courses:
    print(f"  - [{crs.get('id')}] {crs.get('title')} (Category: {crs.get('category')} | Level: {crs.get('level')} | Modules: {len(crs.get('modules', []))})")
    print(f"    Summary: {crs.get('summary')}")
    print(f"    Audience: {crs.get('audience')}")
