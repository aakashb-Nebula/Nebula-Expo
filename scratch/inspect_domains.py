import json

with open('backend/storage/source_documents/nebula.html', 'r', encoding='utf-8') as f:
    for idx, line in enumerate(f):
        if idx + 1 == 1913:
            prefix = 'const JOURNEYS='
            json_str = line.strip()[len(prefix):]
            if json_str.endswith(';'):
                json_str = json_str[:-1]
            data = json.loads(json_str)
            print("General name:", data.get('general', {}).get('name'))
            print("General intro:", data.get('general_intro'))
            print("\nTotal domains:", len(data.get('domains', [])))
            for i, d in enumerate(data.get('domains', [])):
                film_val = d.get('film') or ''
                is_data_uri = film_val.startswith('data:')
                film_desc = f"data-uri ({len(film_val)} chars)" if is_data_uri else (film_val or "None")
                print(f"\n{i+1}. ID: {d.get('id')}")
                print(f"   Name: {d.get('name')}")
                print(f"   Short: {d.get('short')}")
                print(f"   Film Title: {d.get('film_title')}")
                print(f"   Film: {film_desc}")
                print(f"   Solutions ({len(d.get('solutions', []))}): {[s.get('title') for s in d.get('solutions', [])]}")
                print(f"   Audiences ({len(d.get('audiences', []))}): {d.get('audiences', [])}")
                print(f"   Has tailored journey: {bool(d.get('journey'))}")
