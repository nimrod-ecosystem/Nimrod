"""research_weights.py - HOW WIDELY KNOWN EACH DATED FACT'S SUBJECT IS, for the timeline's highlights (row 2.714).

    py -3.13 web/tools/research_weights.py            show what would be written
    py -3.13 web/tools/research_weights.py --write    write web/client/research/weights.json

The measure: in how many languages there is a Wikipedia article about the subject of the fact's own Wikipedia source. Anybody can check it,
and it takes one sentence to say. The counts come from Wikidata, whose data is CC0 (public domain).

What is wrong with it, so nobody reads more into it than is there:
  * it ranks the SUBJECT, not the event: a small story about something famous scores high. `moved` puts one up or down by hand, with why;
  * it leans to Europe, to recent times, and to what Wikipedia's writers (and their bots) care about. The timeline mixes subjects and parts
    of the world for that reason (modules/timeline.js `highlights`);
  * a fact with no Wikipedia source has no count. The timeline gives it the middle one, so it is neither hidden nor pushed.

`moved` in the file is kept from one run to the next: { id: [count, why] }.
"""
from __future__ import annotations

import datetime
import json
import re
import statistics
import sys
import urllib.parse
import urllib.request
from pathlib import Path

RESEARCH = Path(__file__).resolve().parents[1] / 'client' / 'research'
OUT = RESEARCH / 'weights.json'
WIKI = re.compile(r'^https?://en\.(?:m\.)?wikipedia\.org/wiki/([^?#]+)')
# Sites on Wikidata that end in "wiki" and are not a language's Wikipedia.
NOT_LANGUAGES = {'commonswiki', 'specieswiki', 'metawiki', 'mediawikiwiki', 'wikidatawiki', 'sourceswiki', 'incubatorwiki', 'outreachwiki',
                 'wikimaniawiki', 'foundationwiki', 'wikifunctionswiki', 'simplewiki'}
AT_ONCE = 50   # the most either service answers in one question


def article_of(item: dict) -> str | None:
    """The English Wikipedia article a fact cites first, by its title. PURE."""
    for s in item.get('sources') or []:
        m = WIKI.match(s.get('url') or '')
        if m:
            return urllib.parse.unquote(m[1]).replace('_', ' ')
    return None


def languages(sitelinks: dict) -> int:
    """How many languages' Wikipedias have it. PURE."""
    return sum(1 for k in sitelinks if k.endswith('wiki') and k not in NOT_LANGUAGES)


def ask(host: str, **q) -> dict:
    url = f'https://{host}/w/api.php?' + urllib.parse.urlencode({'format': 'json', 'formatversion': 2, 'maxlag': 5, **q})
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'research-weights/1.0'}), timeout=60) as r:
        d = json.load(r)
    if 'error' in d:
        raise SystemExit(f"{host}: {d['error'].get('info')}")
    return d


def counts(titles: list[str]) -> dict[str, int]:
    subject: dict[str, str] = {}
    for i in range(0, len(titles), AT_ONCE):
        q = ask('en.wikipedia.org', action='query', redirects=1, prop='pageprops', ppprop='wikibase_item', titles='|'.join(titles[i:i + AT_ONCE]))['query']
        to = {x['from']: x['to'] for k in ('normalized', 'redirects') for x in q.get(k, [])}
        ids = {p['title']: (p.get('pageprops') or {}).get('wikibase_item') for p in q['pages']}
        for t in titles[i:i + AT_ONCE]:
            at = t
            for _ in range(3):   # tidied, then sent on, and once more for a redirect to a redirect
                at = to.get(at, at)
            if ids.get(at):
                subject[t] = ids[at]
    known: dict[str, int] = {}
    want = sorted(set(subject.values()))
    for i in range(0, len(want), AT_ONCE):
        for k, e in ask('www.wikidata.org', action='wbgetentities', props='sitelinks', ids='|'.join(want[i:i + AT_ONCE]))['entities'].items():
            known[k] = languages(e.get('sitelinks') or {})
    return {t: known[s] for t, s in subject.items() if known.get(s)}


def main() -> None:
    dated, cites = [], {}
    for name in json.loads((RESEARCH / 'index.json').read_text(encoding='utf-8'))['packs']:
        for it in json.loads((RESEARCH / name).read_text(encoding='utf-8')).get('items', []):
            if it.get('when'):
                dated.append(it['id'])
                if article_of(it):
                    cites[it['id']] = article_of(it)
    n = counts(sorted(set(cites.values())))
    got = {i: n[t] for i, t in sorted(cites.items()) if t in n}
    old = json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else {}
    moved = {i: v for i, v in (old.get('moved') or {}).items() if i in dated}
    print(f'{len(dated)} dated, {len(cites)} cite a Wikipedia article, {len(got)} counted, {len(moved)} moved by hand')
    print('missed:', ', '.join(sorted({t for t in cites.values() if t not in n})) or 'none')
    if '--write' not in sys.argv:
        return
    lines = ',\n'.join(f'    {json.dumps(i)}: {c}' for i, c in got.items())
    by_hand = ',\n'.join(f'    {json.dumps(i)}: {json.dumps(v, ensure_ascii=False)}' for i, v in sorted(moved.items()))
    OUT.write_text('{\n  "what": "How many languages have a Wikipedia article about each fact\'s subject. Made by web/tools/research_weights.py, which says what is wrong with the measure.",\n'
                   f'  "source": "Wikidata (CC0)", "counted": "{datetime.date.today()}", "middle": {round(statistics.median(got.values()))},\n'
                   f'  "moved": {{\n{by_hand}\n  }},\n  "items": {{\n{lines}\n  }}\n}}\n', encoding='utf-8', newline='\n')
    print('written', OUT.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
