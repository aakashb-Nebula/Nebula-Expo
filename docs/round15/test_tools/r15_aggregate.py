"""Summarise the 66 isolated presentation runs (r15_sectors.cjs output) into report tables.
usage: r15_aggregate.py <runDir> <out.md> <out.json>"""
import glob
import json
import os
import statistics
import sys

run, out_md, out_json = sys.argv[1:4]
rows = []
for f in sorted(glob.glob(os.path.join(run, 'combo_*.json'))):
    rows.append(json.load(open(f, encoding='utf-8')))
COLS = ['Welcome company greeting', 'Phase 0 narration', 'Phase 1 narration', 'Phase 2 narration', 'Phase 3 narration',
        'Phase 4 narration', 'Phase 5 narration', 'Phase 6 narration', 'Slide and audio synchronisation',
        'Industry-specific storytelling', 'Audio overlap', 'Missing or incorrect narration']
SHORT = ['Greet', 'P0', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'Sync', 'Industry', 'Overlap', 'Missing']
md = []
md.append('| # | Industry · sub-sector | Visitor | ' + ' | '.join(SHORT) + ' | Lines | Max start error |')
md.append('|---|---|---|' + '---|' * len(SHORT) + '---|---|')
errs, lines_total, lines_played, fails = [], 0, 0, []
for r in rows:
    t = r.get('table') or {}
    cells = [('✅' if t.get(c) == 'Pass' else '❌') if t else 'ERR' for c in COLS]
    sub = r.get('subsector_name') or 'whole sector'
    who = r.get('visitor', '')
    kind = 'directory' if 'directory' in r.get('visitor_kind', '') else 'typed'
    md.append(f"| {r['i'] + 1} | {r['sector_name']} · {sub} | {who} ({kind}) | " + ' | '.join(cells) +
              f" | {r.get('lines_played', '-')}/{r.get('lines_total', '-')} | {r.get('max_start_error', '-')} s |")
    for l in r.get('lines') or []:
        if l.get('played') and l.get('start_error') is not None:
            errs.append(abs(l['start_error']))
    lines_total += r.get('lines_total') or 0
    lines_played += r.get('lines_played') or 0
    for f in r.get('failures') or []:
        fails.append(dict(combo=r['i'] + 1, **f))
    if r.get('error'):
        fails.append(dict(combo=r['i'] + 1, test='run error', industry=r['sector_name'], subsector=sub, phase='-', slide='-',
                          expected='complete run', actual=r['error'].split('\n')[0], root_cause='harness/app'))
summary = dict(
    combinations=len(rows), passed=sum(1 for r in rows if r.get('passed')), lines_total=lines_total, lines_played=lines_played,
    start_error_mean=round(statistics.mean(errs), 3) if errs else None, start_error_p95=round(sorted(errs)[int(len(errs) * 0.95)], 3) if errs else None,
    start_error_max=round(max(errs), 3) if errs else None,
    per_column={c: sum(1 for r in rows if (r.get('table') or {}).get(c) == 'Pass') for c in COLS},
    failures=len(fails), wipes_after_yes=[r.get('wipes_after_yes') for r in rows if r.get('wipes_after_yes') is not None],
    page_errors=sum(len(r.get('page_errors') or []) for r in rows),
    film_seconds=[r.get('film_seconds') for r in rows],
)
md.append('')
md.append('Failures:' if fails else 'Failures: none.')
if fails:
    md.append('')
    md.append('| # | Test | Industry · sub-sector | Phase | Slide (beat) | Expected | Actual | Root cause |')
    md.append('|---|---|---|---|---|---|---|---|')
    for f in fails:
        md.append(f"| {f['combo']} | {f['test']} | {f['industry']} · {f['subsector']} | {f['phase']} | {f['slide']} | {str(f['expected'])[:120]} | {str(f['actual'])[:160]} | {f['root_cause']} |")
open(out_md, 'w', encoding='utf-8').write('\n'.join(md) + '\n')
json.dump(dict(summary=summary, failures=fails), open(out_json, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
print(json.dumps(summary, indent=1))
