import json, glob, os, statistics
def load(d):
    out = {}
    for f in glob.glob(os.path.join('r15', d, 'combo_*.json')):
        r = json.load(open(f, encoding='utf-8')); out[r['i']] = r
    return out
p2 = load('run66b'); rr = load('rerun12'); r38 = load('rerun_3839')
final = {}
for i in range(66):
    src, r = 'pass 2', p2[i]
    if i in rr: src, r = 're-run (final code)', rr[i]
    if i in r38: src, r = 're-run (final code)', r38[i]
    final[i] = (src, r)
COLS = ['Welcome company greeting', 'Phase 0 narration', 'Phase 1 narration', 'Phase 2 narration', 'Phase 3 narration', 'Phase 4 narration', 'Phase 5 narration', 'Phase 6 narration', 'Slide and audio synchronisation', 'Industry-specific storytelling', 'Audio overlap', 'Missing or incorrect narration']
SHORT = ['Greet', 'P0', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'Sync', 'Industry', 'Overlap', 'Missing']
md = ['| # | Industry · sub-sector | Visitor | Run | ' + ' | '.join(SHORT) + ' | Lines played | Max start error |', '|---|---|---|---|' + '---|' * len(SHORT) + '---|---|']
errs = []; per = {c: 0 for c in COLS}; npass = 0; lines = 0; played = 0; wipes = []
for i in range(66):
    src, r = final[i]; t = r.get('table') or {}
    cells = ['Pass' if t.get(c) == 'Pass' else '**Fail**' for c in COLS]
    for c in COLS: per[c] += t.get(c) == 'Pass'
    npass += bool(r.get('passed'))
    lines += r.get('lines_total') or 0; played += r.get('lines_played') or 0
    for l in r.get('lines') or []:
        if l.get('played') and l.get('start_error') is not None: errs.append(abs(l['start_error']))
    if r.get('wipes_after_yes') is not None: wipes.append(r['wipes_after_yes'])
    kind = 'listed, via search + YES' if 'directory' in r.get('visitor_kind', '') else 'typed name'
    md.append(f"| {i + 1} | {r['sector_name']} · {r.get('subsector_name') or 'whole sector'} | {r['visitor']} ({kind}) | {src} | " + ' | '.join(cells) + f" | {r.get('lines_played')}/{r.get('lines_total')} | {r.get('max_start_error')} s |")
errs.sort()
summary = dict(combinations=66, passed=npass, per_column=per, lines=lines, played=played, start_error_mean=round(statistics.mean(errs), 3), start_error_median=round(statistics.median(errs), 3), p95=round(errs[int(len(errs) * .95)], 3), p99=round(errs[int(len(errs) * .99)], 3), max=round(errs[-1], 3), within_035=round(sum(e <= 0.35 for e in errs) / len(errs) * 100, 2), wipes_after_yes=sum(wipes), yes_runs=len(wipes))
fails = []
for i in range(66):
    src, r = final[i]
    for f in r.get('failures') or []: fails.append(dict(combo=i + 1, run=src, **f))
open('r15/final_table.md', 'w', encoding='utf-8').write('\n'.join(md) + '\n')
json.dump(dict(summary=summary, failures=fails), open('r15/final_summary.json', 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
print(json.dumps(summary, indent=1)); print(len(fails), 'failure rows'); [print(f['combo'], f['test'], f['slide'], f['actual'][:90]) for f in fails]
