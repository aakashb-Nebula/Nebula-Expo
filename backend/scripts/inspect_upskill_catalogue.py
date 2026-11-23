"""
Inspect the complete CAT catalogue from nebula.html.
"""
import sys
import os
import json

sys.path.insert(0, os.path.abspath("backend"))

from app.services.nebula_extractor import nebula_extractor

def main():
    text = open("backend/storage/source_documents/nebula.html", "r", encoding="utf-8").read()
    cat_raw = nebula_extractor.extract_js_object("CAT", text)
    cat = json.loads(cat_raw)

    print("=" * 80)
    print("NEBULA UPSKILL LEARNING CATALOGUE (CAT)")
    print("=" * 80)
    print("Meta:", cat.get("meta"))

    print("\nCATEGORIES (7):")
    for cat_item in cat.get("categories", []):
        print(f"- [{cat_item['id']}] {cat_item['name']}: {cat_item['courseCount']} courses, {cat_item['moduleCount']} modules")
        print(f"  Kicker: {cat_item['kicker']}")

    print("\nCOURSES (23):")
    total_mods = 0
    for idx, c in enumerate(cat.get("courses", []), 1):
        mods = c.get("modules", [])
        total_mods += len(mods)
        print(f"{idx:02d}. [{c['id']}] {c['title']}")
        print(f"    Category: {c['category']} | Modules: {len(mods)}")
        print(f"    Short: {c['short']}")
        print(f"    First module: M1 - {mods[0]['title']} ({mods[0]['summary'][:60]}...)")
        print(f"    Last module: M{len(mods)} - {mods[-1]['title']}")

    print(f"\nTotal modules verified: {total_mods}")

if __name__ == "__main__":
    main()
