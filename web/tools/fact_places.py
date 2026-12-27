"""fact_places.py - give dated facts a place on the map (row 2.714).

    py -3.13 -X utf8 web/tools/fact_places.py <folder for the pages it reads>            (look: what was found, what was not)
    py -3.13 -X utf8 web/tools/fact_places.py <folder for the pages it reads> --write    (write the ones that were found)

fact_places.txt says where, one fact a line. A place is written ONLY when its name is found in the fact's own words (already checked
against its source), on a page the fact names as a source, or on another page fact_places.txt names, and that page becomes the place's `source`. The latitude and longitude come
from the English Wikipedia article on the place, so nobody types them. A line that is not found is said and left out.

It is apply_dates.py's idea for places: an item that has a place keeps it, and a pack it cannot write back the same is left alone.
Pages are kept in the folder, one file each, so a second run asks nobody twice, and one place at a time, with a rest between.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
PACKS = HERE.parent / 'client' / 'research'
AGENT = {'User-Agent': 'Mozilla/5.0 (compatible; fact-places/1.0)'}
REST = 1.5      # seconds between pages: these are other people's servers, and Wikipedia turns away faster askers
AT_ONCE = 50    # how many titles Wikipedia's API takes in one question


def picks(text: str) -> dict:
    """{fact id: (place, article, [words to find], [other pages])}. PURE."""
    out = {}
    for line in text.splitlines():
        if not line.strip() or line.startswith('#'):
            continue
        part = [x.strip() for x in line.split('|')]
        fid = 'facts__' + part[0]
        if fid in out or len(part) < 3:
            raise ValueError(f'a line that cannot be read, or a fact twice: {line}')
        out[fid] = (part[1], part[2], part[3].split(';') if len(part) > 3 else [part[1].split(',')[0]], part[4:])
    return out


def plain(raw: str) -> str:
    """A page's words, without its tags, scripts, or styles. PURE."""
    raw = re.sub(r'(?is)<(script|style|noscript)\b.*?</\1>', ' ', raw)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', raw)))


def found(words: list, text: str) -> str:
    """The first of `words` that is in `text` as whole words, with what is around it, or ''. PURE."""
    text = unicodedata.normalize('NFC', text)
    for w in words:
        m = re.search(r'(?<!\w)' + re.escape(unicodedata.normalize('NFC', w)) + r'(?!\w)', text)
        if m:
            return text[max(0, m.start() - 70):m.end() + 70].strip()
    return ''


def page(url: str, keep: Path) -> str:
    f = keep / (hashlib.sha256(url.encode()).hexdigest()[:24] + '.txt')
    if f.exists():
        return f.read_text(encoding='utf-8')
    time.sleep(REST)
    try:
        ask = urllib.request.Request(urllib.parse.quote(url, safe=':/?&=%#+,;@~!$\'()*'), headers=AGENT)
        with urllib.request.urlopen(ask, timeout=30) as r:
            if 'html' not in r.headers.get('Content-Type', ''):
                return ''
            text = plain(r.read(4_000_000).decode(r.headers.get_content_charset() or 'utf-8', 'replace'))
    except Exception as e:  # a page that will not open is one place not written, never the end of the run
        print(f'  not opened: {url} ({e})')
        return ''
    f.write_text(text, encoding='utf-8')
    return text


def coordinates(titles: list, keep: Path) -> dict:
    """{article: (lat, lon)} from the English Wikipedia's own coordinates."""
    f = keep / 'coordinates.json'
    have = json.loads(f.read_text(encoding='utf-8')) if f.exists() else {}
    want = sorted({t for t in titles if t not in have})
    for i in range(0, len(want), AT_ONCE):
        some = want[i:i + AT_ONCE]
        q = urllib.parse.urlencode({'action': 'query', 'prop': 'coordinates', 'colimit': 'max', 'redirects': 1, 'format': 'json',
                                    'formatversion': 2, 'titles': '|'.join(some)})
        with urllib.request.urlopen(urllib.request.Request('https://en.wikipedia.org/w/api.php?' + q, headers=AGENT), timeout=60) as r:
            d = json.load(r)['query']
        to = {x['from']: x['to'] for x in d.get('normalized', []) + d.get('redirects', [])}
        at = {p['title']: p['coordinates'][0] for p in d['pages'] if p.get('coordinates')}
        for t in some:
            end = to.get(to.get(t, t), to.get(t, t))
            if end in at:
                have[t] = [round(at[end]['lat'], 4), round(at[end]['lon'], 4)]
        time.sleep(REST)
    f.write_text(json.dumps(have, ensure_ascii=False, indent=1), encoding='utf-8')
    return have


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('keep')
    ap.add_argument('--write', action='store_true')
    a = ap.parse_args(argv)
    keep = Path(a.keep)
    keep.mkdir(parents=True, exist_ok=True)
    want = picks((HERE / 'fact_places.txt').read_text(encoding='utf-8'))
    at = coordinates([v[1] for v in want.values()], keep)
    left, done = set(want), 0
    for f in sorted(PACKS.glob('facts__*.json')):
        raw = f.read_bytes().replace(b'\r\n', b'\n')
        pack = json.loads(raw)
        if (json.dumps(pack, indent=1, ensure_ascii=False) + '\n').encode() != raw:
            print(f'{f.name}: written in another shape, so left alone')
            continue
        changed = False
        for it in pack['items']:
            if it.get('id') not in want:
                continue
            left.discard(it['id'])
            name, article, words, more = want[it['id']]
            if it.get('place'):
                done += 1
                continue
            if article not in at:
                print(f'NO COORDINATES  {it["id"]}: {article}')
                continue
            urls = [s['url'] for s in it['sources']] + more
            said, url = found(words, it['text'] + ' ' + (it.get('note') or '')), urls[0]
            if not said:
                for url in urls:
                    said = found(words, page(url, keep))
                    if said:
                        break
            if not said:
                print(f'NOT FOUND  {it["id"]}: {name}, in {urls}')
                continue
            print(f'{it["id"]}: {name} {at[article]} <- {said}')
            it['place'] = {'name': name, 'lat': at[article][0], 'lon': at[article][1], 'known': 'record', 'source': url}
            done, changed = done + 1, True
        if changed and a.write:
            f.write_text(json.dumps(pack, indent=1, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')
    for fid in sorted(left):
        print(f'NO SUCH FACT  {fid}')
    print(f'{done} of {len(want)} have a place')
    return 0


if __name__ == '__main__':
    sys.exit(main())
