"""Check every record and assemble the static site into _site/ (python scripts/build.py [--check])."""
import json, re, shutil, subprocess, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent; T = json.loads((R/'data/taxonomy.json').read_text(encoding='utf-8')); bad = []; items = []
NEED = ('id', 'title', 'types', 'topics', 'venue', 'year', 'paper', 'authors', 'url', 'fig', 'licence', 'licence_url', 'w', 'h')
for f in sorted((R/'data/items').glob('*.json')):
    try: m = json.loads(f.read_text(encoding='utf-8'))
    except ValueError as e: bad.append(f'{f.name}: not valid JSON ({e})'); continue
    miss = [k for k in NEED if k not in m or m[k] in ('', None)]
    if miss: bad.append(f'{f.name}: missing {", ".join(miss)}'); continue
    if m.get('ext', 'webp') not in ('webp', 'jpg'): bad.append(f'{f.name}: ext must be webp or jpg')
    if m['id'] != f.stem or not re.fullmatch(r'[A-Za-z0-9-]+', m['id']): bad.append(f'{f.name}: id does not match the file name')
    if not re.fullmatch(r'(CC BY( \d\.\d)?|CC0 1\.0)', m['licence']): bad.append(f'{f.name}: licence "{m["licence"]}" is not allowed')
    if not m['url'].startswith('https://'): bad.append(f'{f.name}: url must start with https://')
    if not m['types'] or set(m['types']) - set(T['types']): bad.append(f'{f.name}: unknown chart type {m["types"]}')
    if set(m['topics']) - set(T['topics']): bad.append(f'{f.name}: unknown topic {m["topics"]}')
    for d in ('thumb', 'full'):
        if not (R/'images'/d/f'{m["id"]}.{m.get("ext", "webp")}').exists(): bad.append(f'{f.name}: images/{d}/{m["id"]}.{m.get("ext", "webp")} is missing')
    items.append(m)
have = {m['id'] for m in items}; bad += [f'{p.relative_to(R)}: no record' for d in ('thumb', 'full') for p in (R/'images'/d).glob('*.*') if p.stem not in have]
print(f'{len(items)} figures, {len(bad)} problems'); print('\n'.join(bad[:40]))
if bad: sys.exit(1)
if '--check' not in sys.argv:
    O = R/'_site'; shutil.rmtree(O, ignore_errors=True); shutil.copytree(R/'site', O); (O/'data').mkdir(); hv = lambda s: sum(ord(c)*(i*37+11) for i, c in enumerate(s)) % 99991  # stable shuffle, so neighbours differ
    items.sort(key=lambda m: (-m.get('best', 0), hv(m['id']))); cap = {m['id']: m.pop('caption', '') for m in items}
    for m in items: m.setdefault('colors', []); m.setdefault('hues', []); m.setdefault('best', 0)
    w = lambda n, o: (O/'data'/n).write_text(json.dumps(o, ensure_ascii=False, separators=(',', ':')), encoding='utf-8'); at = int(subprocess.run(['git', 'log', '-1', '--format=%ct'], cwd=R, capture_output=True, text=True).stdout.strip() or 0); w('index.json', dict(at=at, taxonomy=T, items=items)); w('captions.json', cap)
    if '--no-images' not in sys.argv: shutil.copytree(R/'images', O/'images')
    print('built', O)
