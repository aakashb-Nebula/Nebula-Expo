"""Wording choice statistics over the 66 sector plans (optionally for a visitor name): fullest / shorter story /
caption read, overruns, unmeasured lines, smallest finish margin per scene. usage: r15_stats.py [name] [--json out]"""
import sys, json, collections, logging
logging.disable(logging.WARNING)
sys.path.insert(0, '.')
from app.services import sector_library as lib
from app.services.presentation_director import narration
from app.services.presentation_director.master_template import build_master_plan
args = sys.argv[1:]
out = args[args.index('--json') + 1] if '--json' in args else None
name = args[0] if args and not args[0].startswith('--') else ''
narration.reload()
cnt = collections.Counter(); unmeasured = 0; over = 0; cap_rows = []; margin = {}; share = collections.defaultdict(list)
rows = []
for sid, S in lib.sectors().items():
    for sub in [None, *(S.get('subsectors') or {}).keys()]:
        p = build_master_plan(dict(id='', name=name, listed=False), sid, sub, chosen_by_visitor=True)
        for sc in p['scenes']:
            w = float(sc['caption_window']); end = 0
            for v in sc['voice_script']:
                kind = 'fullest' if v['choice'] == 0 else ('caption' if v['choice'] == v['options'] - 1 else 'shorter')
                cnt[kind] += 1
                if kind == 'caption': cap_rows.append((sid, sub, sc['kind'], v['beat'], v['text']))
                if not narration.is_measured(v['text']): unmeasured += 1
                over += bool(v['over'])
                end = v['start'] + narration.speech_seconds(v['text'])
                rows.append(dict(plan=f'{sid}/{sub}', scene=sc['kind'], beat=v['beat'], choice=v['choice'], options=v['options'], kind=kind, start=v['start'], speech=narration.speech_seconds(v['text']), text=v['text']))
            m = w - end
            margin[sc['kind']] = min(margin.get(sc['kind'], 99), m)
            share[sc['kind']].append(sum(narration.speech_seconds(v['text']) for v in sc['voice_script']) / (w + 1.15))
tot = sum(cnt.values())
print(f'name={name!r} lines={tot} fullest={cnt["fullest"]} shorter={cnt["shorter"]} caption={cnt["caption"]} over={over} unmeasured={unmeasured}')
for k in margin: print(f'  {k:20} min margin {margin[k]:.2f} s  speech share {min(share[k])*100:.0f}-{max(share[k])*100:.0f} %')
for r in cap_rows[:20]: print('  CAPTION', r)
if out: json.dump(dict(name=name, lines=tot, counts=cnt, over=over, unmeasured=unmeasured, margin=margin, caption_rows=cap_rows, rows=rows), open(out, 'w', encoding='utf-8'), indent=1)
