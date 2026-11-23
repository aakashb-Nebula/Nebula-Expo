"""
Verify extraction of Nebula Knowledge Base directly from nebula.html
"""
import os
import sys
import json

sys.path.insert(0, os.path.abspath("backend"))

from app.services.nebula_extractor import nebula_extractor

def verify():
    data = nebula_extractor.parse_source_file()
    journeys = data.get("journeys", {})
    domains = journeys.get("domains", [])
    phases = journeys.get("general", {}).get("phases", [])

    print("=" * 60)
    print("VERIFYING NEBULA KNOWLEDGE BASE DIRECT FROM NEBULA.HTML")
    print("=" * 60)

    print(f"1. Total Enterprise Domains: {len(domains)} (Expected: 10)")
    for i, d in enumerate(domains):
        film = d.get("film")
        film_title = d.get("film_title")
        has_film = bool(film)
        print(f"   [{i+1}] ID: {d.get('id'):<15} Name: {d.get('name'):<40} Film: {has_film} ({film_title or 'None (Fallback)'})")

    print(f"\n2. Total Transformation Phases: {len(phases)} (Expected: 7)")
    for p in phases:
        print(f"   Phase {p.get('number')}: {p.get('title')} ({p.get('nav_label')}) - Outcomes: {len(p.get('outcomes', []))}")

    print("\n3. Industry Solutions across Domains:")
    total_solutions = 0
    for d in domains:
        sols = d.get("solutions", [])
        total_solutions += len(sols)
        if sols:
            print(f"   Domain '{d.get('id')}': {len(sols)} solutions -> {sols}")
    print(f"   Total solutions across domains: {total_solutions} (Expected: 40)")

if __name__ == "__main__":
    verify()
