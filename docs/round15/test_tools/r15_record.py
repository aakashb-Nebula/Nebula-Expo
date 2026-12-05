"""Record (Kokoro af_sarah, cached by text) every wording of the 66 sector plans (and optionally the same plans for a
typed visitor name), and save their measured lengths. Usage: r15_record.py [--count] [--names NAME ...]"""
import sys, time, logging
logging.disable(logging.WARNING)
sys.path.insert(0, '.')
from app.services import sector_library as lib
from app.services.presentation_director import narration
from app.services.presentation_director.master_template import build_master_plan
args = sys.argv[1:]
count = '--count' in args
names = args[args.index('--names') + 1:] if '--names' in args else []
def plans():
    for sid, S in lib.sectors().items():
        for sub in [None, *(S.get('subsectors') or {}).keys()]:
            for nm in [''] + names:
                yield build_master_plan(dict(id='', name=nm, listed=False), sid, sub, chosen_by_visitor=True)
lines = sorted({w for p in plans() for sc in p['scenes'] for v in sc['voice_script'] for w in v['alternatives']})
narration._load()
new = [w for w in lines if narration._MEASURED.get(narration.line_key(w)) is None]
print(len(lines), 'wordings,', len(new), 'not yet measured', flush=True)
if count: sys.exit()
from app.services.film_timeline_service import film_timeline_service as fts
t0 = time.time(); got = {}
for i, w in enumerate(new):
    try:
        got[w] = fts.voice_clip(w)['speech']
    except ValueError:
        got[w] = 99.0
    if (i + 1) % 50 == 0:
        narration.save_measurements(got); got = {}
        print(f'  recorded {i+1}/{len(new)} ({time.time()-t0:.0f} s)', flush=True)
narration.save_measurements(got)
print('done', f'{time.time()-t0:.0f} s', flush=True)
