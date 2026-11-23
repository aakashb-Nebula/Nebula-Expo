"""
Phase 2 Read-Only Verification Audit Script
Performs in-depth verification of the 7 required audit tasks without modifying any state.
"""
import os
import sys
import json
import re
import hashlib
from typing import Dict, Any, List

sys.path.insert(0, os.path.abspath("backend"))

from app.core.config import settings
from app.database.supabase import supabase_manager

def audit_check_1_enterprise_domains_and_films(html_content: str):
    print("=" * 60)
    print("CHECK 1: Nebula Enterprise Domains and Films")
    print("=" * 60)
    
    # 1. Extract JOURNEYS
    m_journeys = re.search(r'const\s+JOURNEYS\s*=\s*(\{.*?\});\s*(?:const|\n|function|let)', html_content, re.DOTALL)
    journeys_data = {}
    if m_journeys:
        try:
            journeys_data = json.loads(m_journeys.group(1))
            print("Successfully extracted JOURNEYS JSON.")
        except Exception as e:
            # Maybe regex greedy or inner semicolons
            # Find the balanced braces
            start_pos = html_content.find('const JOURNEYS=') + len('const JOURNEYS=')
            brace_count = 0
            end_pos = start_pos
            for i in range(start_pos, start_pos + 100000):
                if html_content[i] == '{':
                    brace_count += 1
                elif html_content[i] == '}':
                    brace_count -= 1
                    if brace_count == 0:
                        end_pos = i + 1
                        break
            journeys_str = html_content[start_pos:end_pos]
            journeys_data = json.loads(journeys_str)
            print("Extracted JOURNEYS JSON via brace counter.")

    domains = journeys_data.get("domains", [])
    print(f"Total Enterprise domains in JOURNEYS: {len(domains)}")
    for i, d in enumerate(domains):
        print(f"  [{i+1}] ID: {d.get('id'):<15} Name: {d.get('name')}")

    # 2. Extract STORIES
    start_stories = html_content.find('STORIES=') + len('STORIES=')
    brace_count = 0
    end_stories = start_stories
    for i in range(start_stories, start_stories + 100000):
        if html_content[i] == '{':
            brace_count += 1
        elif html_content[i] == '}':
            brace_count -= 1
            if brace_count == 0:
                end_stories = i + 1
                break
    stories_data = json.loads(html_content[start_stories:end_stories])
    print(f"\nTotal STORIES keys: {len(stories_data.keys())} -> {list(stories_data.keys())}")

    # 3. Extract domainScenes (the canvas animation scenes)
    scenes_match = re.search(r'domainScenes\s*=\s*\[(.*?)\];\s*function\s+Player', html_content, re.DOTALL)
    scenes = []
    if scenes_match:
        # extract each scene
        scene_blocks = re.findall(r"\{name:'(.*?)',title:'(.*?)',desc:'(.*?)'", scenes_match.group(1))
        print(f"\nTotal domainScenes (Canvas animation clips): {len(scene_blocks)}")
        for i, sb in enumerate(scene_blocks):
            print(f"  Clip {i+1}: {sb[0]} | Title: {sb[1]} | Desc: {sb[2]}")

    # 4. Check for embedded HTML films / clips / videos
    # Let's inspect all <video>, <canvas>, or film clips in html
    # Check for FILMS or embedded films in html
    film_matches = re.findall(r'film|movie|clip', html_content, re.IGNORECASE)
    print(f"\nOccurrences of film/movie/clip in html: {len(film_matches)}")

    # Let's see what scenes/stories are associated with each domain
    print("\nDomain-to-Story mapping & Film analysis:")
    for d in domains:
        did = d.get('id')
        has_story = did in stories_data
        st = stories_data.get(did, {})
        title = st.get('title') if isinstance(st, dict) else None
        print(f"  Domain: {did:<15} In STORIES: {has_story} | Story details: {title or 'N/A'}")

    return {
        "domains_count": len(domains),
        "domains": [d.get('id') for d in domains],
        "stories_count": len(stories_data),
        "stories_keys": list(stories_data.keys()),
        "scenes_count": len(scene_blocks) if scenes_match else 0
    }

if __name__ == "__main__":
    with open("backend/storage/source_documents/nebula.html", "r", encoding="utf-8") as f:
        html = f.read()
    audit_check_1_enterprise_domains_and_films(html)


def inspect_stories_and_films(html_content: str):
    print("\n" + "=" * 60)
    print("INSPECT STORIES & FILMS DETAIL")
    print("=" * 60)
    
    start_stories = html_content.find('STORIES=') + len('STORIES=')
    brace_count = 0
    end_stories = start_stories
    for i in range(start_stories, start_stories + 200000):
        if html_content[i] == '{':
            brace_count += 1
        elif html_content[i] == '}':
            brace_count -= 1
            if brace_count == 0:
                end_stories = i + 1
                break

    stories = json.loads(html_content[start_stories:end_stories])
    for k, v in stories.items():
        print(f"Domain/Key: {k}")
        if isinstance(v, dict):
            for subk, subv in v.items():
                if isinstance(subv, (str, int, float, bool)):
                    print(f"    {subk}: {subv}")
                elif isinstance(subv, list):
                    print(f"    {subk}: list of length {len(subv)} (e.g. {subv[:2]})")
                elif isinstance(subv, dict):
                    print(f"    {subk}: dict with keys {list(subv.keys())}")
        print("-" * 40)

    # Let's inspect where films/videos/canvas animation are defined in HTML
    # Check for canvas animation section
    # Let's find all canvas elements in html
    canvases = re.findall(r'<canvas[^>]*>', html_content)
    print(f"\nCanvas elements in HTML: {len(canvases)}")
    for c in canvases:
        print("  Canvas:", c)

    # Let's look for video or clip classes/containers
    clips = re.findall(r'class="[^"]*clip[^"]*"', html_content)
    print(f"Clip elements in HTML: {len(clips)}")
    for cl in clips[:5]:
        print("  Clip:", cl)

    # Search for how STORIES interacts with Player or canvas or SVG
    render_domain_pos = html_content.find('function renderDomain')
    if render_domain_pos != -1:
        print("\nrenderDomain snippet:")
        print(html_content[render_domain_pos:render_domain_pos+1500])

if __name__ == "__main__":
    with open("backend/storage/source_documents/nebula.html", "r", encoding="utf-8") as f:
        html = f.read()
    inspect_stories_and_films(html)


def inspect_domain_films_detail(html_content: str):
    print("\n" + "=" * 60)
    print("INSPECT DOMAIN FILMS DETAIL")
    print("=" * 60)
    
    m = re.search(r'const\s+JOURNEYS\s*=\s*(\{)', html_content)
    if not m:
        print("Could not find JOURNEYS")
        return
    start_pos = m.start(1)
    brace_count = 0
    end_pos = start_pos
    for i in range(start_pos, len(html_content)):
        if html_content[i] == '{':
            brace_count += 1
        elif html_content[i] == '}':
            brace_count -= 1
            if brace_count == 0:
                end_pos = i + 1
                break
    journeys = json.loads(html_content[start_pos:end_pos])

    films_found = []
    no_film_domains = []

    for i, d in enumerate(journeys.get('domains', [])):
        did = d.get('id')
        dname = d.get('name')
        film = d.get('film')
        film_title = d.get('film_title')
        if film:
            films_found.append((did, dname, film, film_title))
            print(f"[{i+1}] Domain '{did}': FILM CONFIGURED")
            print(f"     Title: {film_title}")
            print(f"     Film URI/Asset: {film[:60]}... (length {len(film)})")
        else:
            no_film_domains.append((did, dname))
            print(f"[{i+1}] Domain '{did}': NO FILM CONFIGURED (Fallback)")

    print(f"\nTotal Domains with Configured Films: {len(films_found)}")
    print(f"Total Domains without Configured Films: {len(no_film_domains)}")
    for did, dname in no_film_domains:
        print(f"  Fallback Domain: ID='{did}', Name='{dname}'")

    # Check the independent 5-domain canvas animation section
    # Let's inspect domainScenes
    scenes_match = re.search(r'domainScenes\s*=\s*\[(.*?)\];\s*function\s+Player', html_content, re.DOTALL)
    if scenes_match:
        clips = re.findall(r"name:'([^']+)',title:'([^']+)',desc:'([^']+)'", scenes_match.group(1))
        print(f"\nIndependent Canvas Animation Clips ({len(clips)} clips):")
        for c in clips:
            print(f"  Clip: {c[0]} -> {c[1]}: {c[2]}")

if __name__ == "__main__":
    with open("backend/storage/source_documents/nebula.html", "r", encoding="utf-8") as f:
        html = f.read()
    inspect_domain_films_detail(html)


def inspect_canvas_scenes(html_content: str):
    print("\n" + "=" * 60)
    print("INSPECT CANVAS SCENES (domainScenes)")
    print("=" * 60)
    
    # Extract clips from domainScenes
    clips = re.findall(r"name:\s*'([^']+)',\s*title:\s*'([^']+)',\s*desc:\s*'([^']+)'", html_content)
    print(f"Total canvas clips found: {len(clips)}")
    for c in clips:
        print(f"  Clip: {c[0]:<20} | Title: {c[1]:<35} | Desc: {c[2]}")

if __name__ == "__main__":
    with open("backend/storage/source_documents/nebula.html", "r", encoding="utf-8") as f:
        html = f.read()
    inspect_canvas_scenes(html)
