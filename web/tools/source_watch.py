#!/usr/bin/env python3
"""source_watch.py - A SMALL COMPUTER GOES THROUGH THE RESEARCH FACTS' SOURCES, ONE AT A TIME, WHILE NOBODY NEEDS IT (2026-12-31).

    source_watch.py --items items.json --out DIR [--share 1/4]   one fact, then it ends; a timer starts it again
    source_watch.py --pack DIR --items items.json                make items.json from a folder of research packs
    source_watch.py --report a.jsonl b.jsonl                     what they found, for a person or a research thread to read

IT FINDS QUESTIONS AND CANDIDATES. It changes no fact, and nothing it says goes to the site. For each fact:
  dead          a source's page is gone (404 or 410)
  not-on-page   every source opened, and none holds a number the fact gives (or, for a quote, its words)
  could-not-read  a page refused or was nearly empty: open it by hand; not a fault in the fact
  second        for a fact with ONE source: another page that holds all its numbers, and many of its words beside one. If the source is Wikipedia,
                the pages Wikipedia itself cites beside those numbers; if not, a Wikipedia article. A CANDIDATE: a page can hold the
                same numbers and say something else, and two pages can copy one another.
A fact with no number of two digits gets no `second`: there is too little to match on.

IT GIVES WAY (`room`): it does nothing this time when memory is short, the processor is busy, or the board is hot or short of power. It is one
short run for each fact, so nothing stays in memory between them.

What was here before: lesson_source_check.py opens LESSONS' sources, all at once, by hand. Its page reader and number rules are used here.
Needs only Python and that file beside it. No AI.
"""
import argparse
import html
import json
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lesson_source_check as pages     # noqa: E402

pages.MAX_BYTES = 4_000_000     # a small computer's memory; a longer page is cut, and is then "not-on-page" for a reader to settle
NEAR = 400                      # letters each side of a number in which a second page must say the fact's words: a paragraph or so
WORDS_NEAR = 0.5                # how many of the fact's longer words must be there. On the whole page, a long list matched facts it did not hold
TRIES = 3                       # candidate pages opened for one fact: a few requests each time, never a crawl
STOP = set('about after again also among another because before being between could during every first found from have into its made many more most much '
           'near only other over same since some such than that their them then there these they this through under until very were what when where which while '
           'who will with would year years'.split())


def words(text):
    return {w for w in re.findall(r'[a-z]{4,}', (text or '').lower()) if w not in STOP}


def says_it(text, page):
    """Every number is on the page, and beside one of them enough of the fact's words. PURE."""
    want, wanted = words(text), pages.telling(text)
    if not want or not wanted or not all(pages.on_page(n, page) for n in wanted):
        return False
    for n in wanted:
        for form in {n, n.replace(',', '')}:
            for hit in re.finditer(r'(?<![\d.,])' + re.escape(form) + r'(?!\d|[.,]\d)', page):
                if len(want & words(page[max(0, hit.start() - NEAR):hit.end() + NEAR])) >= WORDS_NEAR * len(want):
                    return True
    return False


def allowed(link):
    """A public web page: never an address inside a house, whatever a page links to."""
    host = urllib.parse.urlsplit(link or '').hostname or ''
    return bool(re.match(r'https?://', link or '')) and '.' in host and not re.fullmatch(r'[\d.]+', host) and not host.endswith(('.local', '.lan', '.home', '.internal'))


def raw(link):
    request = urllib.request.Request(link, headers={'User-Agent': pages.UA})
    with urllib.request.urlopen(request, timeout=pages.TIMEOUT) as answer:
        return answer.read(pages.MAX_BYTES).decode('utf-8', 'replace')


def cited_beside(source, wanted):
    """The outside pages a Wikipedia article cites just after one of the numbers. PURE."""
    notes = {}
    for note in re.finditer(r'(?s)<li[^>]*id="(cite_note-[^"]+)".*?</li>', source):
        link = re.search(r'class="external[^"]*"[^>]*href="(https?://[^"]+)"|href="(https?://[^"]+)"[^>]*class="external', note[0])
        if link:
            notes[note[1]] = html.unescape(link[1] or link[2])
    out = []
    for n in sorted(wanted, key=len, reverse=True):
        for hit in re.finditer(r'(?<![\d.,])' + re.escape(n) + r'(?!\d|[.,]\d)', source):
            for ref in re.findall(r'href="[^"#]*#(cite_note-[^"]+)"', source[hit.end():hit.end() + 1500])[:2]:
                link = notes.get(html.unescape(ref))
                if link and link not in out and 'wikipedia.org' not in link:
                    out.append(link)
    return out


def articles(text, get=raw):
    """Wikipedia articles that may say it."""
    q = urllib.parse.urlencode({'action': 'query', 'list': 'search', 'format': 'json', 'srlimit': 2, 'srsearch': ' '.join(re.findall(r"[\w']+", text)[:14])})
    found = json.loads(get('https://en.wikipedia.org/w/api.php?' + q)).get('query', {}).get('search', [])
    return ['https://en.wikipedia.org/wiki/' + urllib.parse.quote(f['title'].replace(' ', '_')) for f in found]


def look(item, open_page=None, get=raw):
    """What one fact's sources say about it. `item` is {id, kind, text, urls}."""
    open_page = open_page or pages.open_page
    text, urls = item['text'], [u for u in item['urls'] if allowed(u)]
    got = {u: open_page(u) for u in urls}
    out = {'id': item['id'], 'found': [], 'second': []}
    for u, (state, _) in got.items():
        if state != 'ok':
            out['found'].append(['dead' if state == 'dead' else 'could-not-read', u])
    wanted = pages.telling(text)
    if got and all(state == 'ok' for state, _ in got.values()):
        if item['kind'] == 'quote':
            if not any(pages.plain(text) in pages.plain(page) for _, page in got.values()):
                out['found'].append(['not-on-page', 'the quoted words'])
        else:
            missing = sorted(n for n in wanted if not any(pages.on_page(n, page) for _, page in got.values()))
            if missing:
                out['found'].append(['not-on-page', ', '.join(missing)])
    if len(urls) == 1 and wanted and item['kind'] != 'quote':
        try:
            near = cited_beside(get(urls[0]), wanted) if 'wikipedia.org' in urls[0] else articles(text, get)
        except (OSError, ValueError):
            near = []
        for u in [u for u in near if allowed(u) and u not in urls][:TRIES]:
            state, page = open_page(u)
            if state == 'ok' and says_it(text, page):
                out['second'].append(u)
                break
    return out


def busy(read=lambda p: Path(p).read_text(), wait=time.sleep, run=subprocess.run, least_mb=900, least_free=0.4, hottest=70):
    """Why it should not work now, or ''. A Linux computer; what cannot be read there counts as a reason."""
    try:
        free = int(re.search(r'MemAvailable:\s+(\d+)', read('/proc/meminfo'))[1]) / 1024
        if free < least_mb:
            return f'memory: {free:.0f} MB available'
        one = [int(x) for x in read('/proc/stat').split('\n')[0].split()[1:9]]
        wait(3)
        two = [int(x) for x in read('/proc/stat').split('\n')[0].split()[1:9]]
        idle = (two[3] - one[3]) / max(1, sum(two) - sum(one))
        if idle < least_free:
            return f'processor: {idle:.0%} free'
        if int(read('/sys/class/thermal/thermal_zone0/temp')) / 1000 > hottest:
            return 'hot'
    except (OSError, ValueError, TypeError, IndexError):
        return 'cannot tell'
    try:
        got = run(['vcgencmd', 'get_throttled'], capture_output=True, text=True, timeout=5).stdout
        if int(got.strip().split('=')[1], 16) & 0xF:        # the low four are now; the rest are "since it started"
            return 'short of power'
    except (OSError, ValueError, IndexError, subprocess.SubprocessError):
        pass                                                # not a Raspberry Pi
    return ''


def one(items, out, share, why=busy):
    """Do the next fact of this computer's share. -> what happened, in a word or two."""
    part, of = share
    done = out / 'found.jsonl'
    seen = {json.loads(line)['id'] for line in done.read_text(encoding='utf-8').splitlines() if line.strip()} if done.exists() else set()
    left = [i for n, i in enumerate(items) if part[0] <= n % of < part[1] and i['id'] not in seen]
    if not left:
        (out / 'finished').write_text('', encoding='utf-8')
        return 'finished'
    reason = why()
    if reason:
        return f'not now: {reason}'
    found = {**look(left[0]), 'on': time.strftime('%Y-%m-%d')}
    with done.open('a', encoding='utf-8') as f:
        f.write(json.dumps(found, ensure_ascii=False) + '\n')
    return f"{found['id']}: {len(found['found'])} to look at, {len(found['second'])} second; {len(left) - 1} left"


def pack(folder):
    out = []
    for f in sorted(Path(folder).glob('*.json')):
        for i in json.loads(f.read_text(encoding='utf-8')).get('items', []):
            out.append({'id': i['id'], 'kind': i.get('kind', 'fact'), 'text': i['text'], 'urls': list(dict.fromkeys(s['url'] for s in i.get('sources', []) if s.get('url')))})
    # The ones with a single source first: they need it most.
    return sorted(out, key=lambda i: (i['kind'] == 'quote', len(i['urls']) != 1))


def report(files):
    rows = {}
    for f in files:
        for line in Path(f).read_text(encoding='utf-8').splitlines():
            if line.strip():
                r = json.loads(line)
                rows[r['id']] = r
    lines = ['# What the source watch found', '', 'Questions and candidates, found by a script. Nothing here is checked: a person or a research thread reads the page first.', '',
             f'{len(rows)} facts looked at.']
    for what, title in (('dead', 'The page is gone'), ('not-on-page', 'Not on any of its pages'), ('could-not-read', 'Could not be opened by a script')):
        got = [(i, d) for i, r in sorted(rows.items()) for w, d in r['found'] if w == what]
        lines += ['', f'## {title} ({len(got)})', ''] + [f'- `{i}`: {d}' for i, d in got]
    got = [(i, u) for i, r in sorted(rows.items()) for u in r['second']]
    return '\n'.join(lines + ['', f'## A second source, maybe ({len(got)})', ''] + [f'- `{i}`: {u}' for i, u in got]) + '\n'


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--items'); ap.add_argument('--out'); ap.add_argument('--pack')
    ap.add_argument('--share', default='0-1/1', help='which part is this computer\'s: 0-3/4 is three of every four')
    ap.add_argument('--least-mb', type=int, default=900, help='do nothing with less memory than this available')
    ap.add_argument('--report', nargs='+')
    a = ap.parse_args(argv)
    if a.report:
        print(report(a.report))
    elif a.pack:
        Path(a.items).write_text(json.dumps(pack(a.pack), ensure_ascii=False), encoding='utf-8')
    else:
        m = re.fullmatch(r'(\d+)-(\d+)/(\d+)', a.share)
        out = Path(a.out)
        out.mkdir(parents=True, exist_ok=True)
        print(one(json.loads(Path(a.items).read_text(encoding='utf-8')), out, ((int(m[1]), int(m[2])), int(m[3])), lambda: busy(least_mb=a.least_mb)))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
