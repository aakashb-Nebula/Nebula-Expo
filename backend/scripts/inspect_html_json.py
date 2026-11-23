"""Inspect exact objects in Script 3."""
from bs4 import BeautifulSoup
from pathlib import Path
import json

html_path = Path("backend/storage/source_documents/nebula.html")
with open(html_path, "r", encoding="utf-8", errors="replace") as f:
    content = f.read()

soup = BeautifulSoup(content, "html.parser")
scripts = soup.find_all("script")
s3 = scripts[3].string or scripts[3].text or ""

def extract_js_object(var_name, text):
    pattern = f"const {var_name}="
    pos = text.find(pattern)
    if pos == -1:
        pattern = f"var {var_name}="
        pos = text.find(pattern)
    if pos == -1:
        pattern = f"let {var_name}="
        pos = text.find(pattern)
    if pos == -1:
        return None
    
    start = pos + len(pattern)
    opener = text[start]
    closer = "}" if opener == "{" else "]"
    
    count = 0
    in_string = False
    escape = False
    quote_char = ""
    
    for i in range(start, len(text)):
        ch = text[i]
        if in_string:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == quote_char:
                in_string = False
        else:
            if ch in ['"', "'", '`']:
                in_string = True
                quote_char = ch
            elif ch == opener:
                count += 1
            elif ch == closer:
                count -= 1
                if count == 0:
                    raw = text[start:i+1]
                    return raw
    return None

# Test JOURNEYS
journeys_raw = extract_js_object("JOURNEYS", s3)
if journeys_raw:
    j = json.loads(journeys_raw)
    print("JOURNEYS keys:", list(j.keys()))
    if "general" in j:
        print("JOURNEYS['general'] keys:", list(j["general"].keys()))
        phases = j["general"].get("phases", [])
        print(f"Total phases in general journey: {len(phases)}")
        for p in phases:
            print(f"  Phase {p.get('number')}: {p.get('title')} ({p.get('nav_label')})")
            print(f"    Explanation: {p.get('explanation')}")
            print(f"    Outcomes: {p.get('outcomes')}")

# Test STORIES
stories_raw = extract_js_object("STORIES", s3)
if stories_raw:
    s = json.loads(stories_raw)
    print("\nSTORIES keys (Sectors/Industries):", list(s.keys()))
    for k, v in s.items():
        print(f"  Sector {k}: centre={v.get('centre')}, depts={v.get('depts')}, goals={v.get('goals')}")

# Test CAT
cat_raw = extract_js_object("CAT", s3)
if cat_raw:
    c = json.loads(cat_raw)
    print("\nCAT keys:", list(c.keys()))
    print("CAT meta:", c.get("meta"))
    categories = c.get("categories", [])
    print(f"Total categories: {len(categories)}")
    for cat in categories:
        courses = cat.get("courses", [])
        print(f"  Category {cat.get('id')}: {cat.get('title')} ({len(courses)} courses)")
        for crs in courses:
            print(f"    - Course: {crs.get('title')} (Modules: {len(crs.get('modules', []))})")

# Test EVENTS
print("\nExtracting EVENTS...")
ev_pos = s3.find("const EVENTS=[")
if ev_pos != -1:
    ev_end = s3.find("];", ev_pos)
    print("EVENTS raw snippet length:", ev_end - ev_pos)
