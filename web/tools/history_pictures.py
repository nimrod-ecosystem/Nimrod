"""history_pictures.py - the pictures behind the words in Through history (row 2.714, 2026-12-27).

  add  <folder>        bring in a folder of downloads: credits.json (one record a picture) and small/<key>.jpg
  drop <key> [<key>…]  take pictures out, the file and its credit both
  check                every picture has a credit, an openly usable license, and an item that exists (exit 1 if not)

web/client/history_pictures/pictures.json is the list, and the only one: the panel shows what is in it. Each picture is out of copyright or
openly licensed, and keeps who made it, its license, and the page it came from. The full-size originals stay off the repo.
"""
import json
import pathlib
import re
import sys

CLIENT = pathlib.Path(__file__).resolve().parents[1] / 'client'
OUT = CLIENT / 'history_pictures'
LIST = OUT / 'pictures.json'
SIDE = 1000     # pixels, the longer side: about what a panel on a big screen shows, and near 100 KB each
FREE = re.compile(r'^(CC0|Public domain|CC BY(-SA)? \d\.\d)', re.I)   # no "non-commercial" or "no changes": those are not open


def read():
    return json.loads(LIST.read_text(encoding='utf-8')) if LIST.exists() else {'schema': 'nimrod-history-pictures/1', 'pictures': []}


def write(d):
    d['pictures'].sort(key=lambda p: p['key'])
    LIST.write_text(json.dumps(d, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')


def add(folder):
    from PIL import Image
    folder, d = pathlib.Path(folder), read()
    OUT.mkdir(exist_ok=True)
    have = {p['key']: p for p in d['pictures']}
    for c in json.loads((folder / 'credits.json').read_text(encoding='utf-8')):
        im = Image.open(folder / 'small' / f"{c['key']}.jpg").convert('RGB')
        im.thumbnail((SIDE, SIDE))
        im.save(OUT / f"{c['key']}.jpg", quality=80, optimize=True, progressive=True)
        have[c['key']] = {'key': c['key'], 'item': c['item'], 'w': im.width, 'h': im.height, 'alt': c['alt'], 'by': c['by'],
                          'license': c['license'], **({'licenseUrl': c['licenseUrl'].replace('http:', 'https:')} if c.get('licenseUrl') else {}), 'page': c['page']}
    d['pictures'] = list(have.values())
    write(d)


def drop(keys):
    d = read()
    known = {p['key'] for p in d['pictures']}
    for k in keys:
        if k not in known:
            sys.exit(f'no picture is called {k}. There are: {", ".join(sorted(known))}')
    d['pictures'] = [p for p in d['pictures'] if p['key'] not in keys]
    for k in keys:
        (OUT / f'{k}.jpg').unlink(missing_ok=True)
    write(d)


def problems():
    ids = set()
    for f in (CLIENT / 'research').glob('*.json'):
        for i in json.loads(f.read_text(encoding='utf-8')).get('items') or []:
            if isinstance(i, dict):
                ids.add(i.get('id'))
    out, pics = [], read()['pictures']
    for p in pics:
        k = p.get('key')
        if not (OUT / f'{k}.jpg').exists():
            out.append(f'{k}: its file is missing')
        if not p.get('by') or not p.get('alt') or not str(p.get('page', '')).startswith('https://'):
            out.append(f'{k}: who made it, what it shows, or where it came from is missing')
        if not FREE.match(p.get('license') or ''):
            out.append(f'{k}: {p.get("license")} is not a license this may use')
        if (p.get('license') or '').startswith('CC BY') and not p.get('licenseUrl'):
            out.append(f'{k}: its license has no link')
        if p.get('item') not in ids:
            out.append(f'{k}: nothing in the research packs is called {p.get("item")}')
    if len({p['item'] for p in pics}) != len(pics):
        out.append('two pictures are for the same item')
    out += [f'{f.name}: no credit for it' for f in OUT.glob('*.jpg') if f.stem not in {p['key'] for p in pics}]
    return out


if __name__ == '__main__':
    what, rest = (sys.argv[1] if len(sys.argv) > 1 else ''), sys.argv[2:]
    if what == 'add' and len(rest) == 1:
        add(rest[0])
    elif what == 'drop' and rest:
        drop(rest)
    elif what != 'check':
        sys.exit(__doc__)
    bad = problems()
    print('\n'.join(bad) or f'{len(read()["pictures"])} pictures, each with its credit.')
    sys.exit(1 if bad else 0)
