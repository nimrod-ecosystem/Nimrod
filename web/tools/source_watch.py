#!/usr/bin/env python3
"""source_watch.py - A SMALL COMPUTER GOES THROUGH THE RESEARCH FACTS' SOURCES, ONE AT A TIME, WHILE NOBODY NEEDS IT (2026-12-31).

    source_watch.py --items items.json --out DIR --share 0-3/4 --from URL   one fact, then it ends; a timer starts it again
    source_watch.py --report a.jsonl b.jsonl --items items.json            what they found so far, for a person or a research thread

IT GROWS WITH THE RESEARCH. Once a day it fetches the research packs (--from, a .tar.gz of the repository) and makes items.json again. The newest
facts go first; a fact whose words or sources changed is looked at again; and when all are done it goes round again, the longest ago first, because
pages die later too (AGAIN).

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
import hashlib
import html
import io
import json
import re
import subprocess
import sys
import tarfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lesson_source_check as pages     # noqa: E402

pages.MAX_BYTES = 4_000_000     # a small computer's memory; a longer page is cut, and is then "not-on-page" for a reader to settle
NEAR = 400                      # letters each side of a number in which a second page must say the fact's words: a paragraph or so
WORDS_NEAR = 0.5                # how many of the fact's longer words must be there. On the whole page, a long list matched facts it did not hold
AGAIN = 30                      # days before a fact is looked at again. A guess: a few hundred pages a week, and a dead link is not urgent
SOONER = 7                      # days, for one with a page that could not be opened: the site may only have been busy
FRESH = 24 * 3600               # how often the research is fetched
MAX_PACKS = 60_000_000          # the most it will download for that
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


ROUNDED = 0.05                  # "more than 140,000" for 146,000, "about 4,600" for 4,593. A guess: much wider, and a wrong number passes


def another_way(n, text, page):
    """The page has the number, written another way than the fact does. Of the first 14 facts listed as not on their page, 12 were this
    (2026-12-31). PURE."""
    bare = n.replace(',', '')
    if re.search(r'(?<![\d.,])' + re.escape(n) + r'[\u2019\']?s\b', text) and bare.isdigit() and int(bare) % 10 == 0 and len(bare) in (3, 4):
        first, long = int(bare), 100 if int(bare) % 100 == 0 else 10            # the 1690s, the 1200s
        if first >= 1000 and any(first <= int(y) < first + long for y in re.findall(r'(?<![\d.,])\d{3,4}(?!\d|[.,]\d)', page)):
            return True
        return long == 100 and bool(re.search(rf'(?<!\d){first // 100 + 1}(?:st|nd|rd|th)[ -]century', page, re.I))
    if '.' in n and re.search(r'(?<![\d.,])' + re.escape(n.replace('.', ',')) + r'(?![\d])', page):        # 1,2 million, as much of Europe writes it
        return True
    money = re.search(r'(\d[\d,]*) dollars and (\d+) cents', text)
    if money and n in money.groups() and pages.on_page(f'{money[1]}.{int(money[2]):02}', page):
        return True
    if re.search(r'\b(?:about|around|some|nearly|almost|over|roughly|more than|less than|at least|up to)\s+\$?' + re.escape(n) + r'(?!\d)', text, re.I):
        want = float(bare)
        return any(abs(float(x.replace(',', '')) - want) <= ROUNDED * want for x in pages.numbers(page))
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
            missing = sorted(n for n in wanted if not any(pages.on_page(n, page) or another_way(n, text, page) for _, page in got.values()))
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


def stamp(item):
    """Changes when the fact's words or its sources do."""
    return hashlib.sha256(json.dumps([item['text'], item['urls']], ensure_ascii=False).encode()).hexdigest()[:12]


def mine(item, share):
    """By the fact's own id, so a new fact moves no other fact to another computer."""
    part, of = share
    return part[0] <= int(hashlib.sha256(item['id'].encode()).hexdigest(), 16) % of < part[1]


def rows_of(files):
    """The last thing said about each fact."""
    rows = {}
    for f in files:
        if Path(f).exists():
            for line in Path(f).read_text(encoding='utf-8').splitlines():
                if line.strip():
                    row = json.loads(line)
                    rows[row['id']] = row
    return rows


def next_one(items, rows, today):
    """The fact to look at now, or None. `items` are newest first."""
    for i in items:
        if i['id'] not in rows or rows[i['id']].get('stamp') != stamp(i):
            return i
    age = lambda i: (time.mktime(time.strptime(today, '%Y-%m-%d')) - time.mktime(time.strptime(rows[i['id']]['on'], '%Y-%m-%d'))) / 86400      # noqa: E731
    due = [i for i in items if age(i) >= (SOONER if any(w == 'could-not-read' for w, _ in rows[i['id']]['found']) else AGAIN)]
    return max(due, key=age) if due else None


def online(get=raw):
    try:
        return bool(get('https://www.wikipedia.org/'))
    except OSError:
        return False


def one(items, out, share, why=busy, look_=look, online_=online, today=None):
    """Do the next fact of this computer's share. -> what happened, in a few words."""
    today = today or time.strftime('%Y-%m-%d')
    done = out / 'found.jsonl'
    ours = [i for i in items if mine(i, share)]
    rows = rows_of([done])
    item = next_one(ours, rows, today)
    if not item:
        return 'nothing to do yet'
    reason = why()
    if reason:
        return f'not now: {reason}'
    found = look_(item)
    if item['urls'] and sum(w == 'could-not-read' for w, _ in found['found']) == len(item['urls']) and not online_():
        return 'not now: no internet'
    with done.open('a', encoding='utf-8') as f:
        f.write(json.dumps({**found, 'on': today, 'stamp': stamp(item)}, ensure_ascii=False) + '\n')
    return f"{found['id']}: {len(found['found'])} to look at, {len(found['second'])} second; {sum(i['id'] not in rows for i in ours) - (item['id'] not in rows)} new left"


def pack(packs):
    """The packs' facts and quotes, newest first."""
    out = []
    for p in packs:
        for i in p.get('items', []):
            out.append({'id': i['id'], 'kind': i.get('kind', 'fact'), 'text': i['text'], 'on': (i.get('written') or {}).get('on', ''),
                        'urls': list(dict.fromkeys(s['url'] for s in i.get('sources', []) if s.get('url')))})
    out.sort(key=lambda i: (i['kind'] == 'quote', len(i['urls']) != 1))         # among those of one day, the ones with a single source first
    return sorted(out, key=lambda i: i['on'], reverse=True)


def fetch(link):
    """The research packs out of the repository's own archive, read in memory: nothing is unpacked onto the disk."""
    with urllib.request.urlopen(urllib.request.Request(link, headers={'User-Agent': pages.UA}), timeout=120) as answer:
        data = answer.read(MAX_PACKS + 1)
    if len(data) > MAX_PACKS:
        raise ValueError('the research is larger than this computer is let to download')
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as tar:
        return pack([json.loads(tar.extractfile(m).read()) for m in tar if m.isfile() and re.fullmatch(r'[^/]+/packs/[^/]+\.json', m.name)])


def refresh(path, link, fetch_=fetch, now=time.time):
    """items.json made again when it is a day old. What cannot be fetched changes nothing: the old list is used."""
    if link and (not path.exists() or now() - path.stat().st_mtime > FRESH):
        try:
            got = fetch_(link)
            if got:
                new = path.with_suffix('.new')
                new.write_text(json.dumps(got, ensure_ascii=False), encoding='utf-8')
                new.replace(path)
        except (OSError, ValueError, KeyError, tarfile.TarError) as err:
            print('the research could not be fetched:', err)
    return json.loads(path.read_text(encoding='utf-8'))


def report(files, items=()):
    rows, facts = rows_of(files), {i['id']: i for i in items}
    if facts:
        rows = {i: r for i, r in rows.items() if i in facts and r.get('stamp') == stamp(facts[i])}     # a fact that has changed since, or is gone, says nothing now
    short = lambda i: ': ' + re.sub(r'\s+', ' ', facts[i]['text'])[:110] if i in facts else ''      # noqa: E731
    lines = ['# What the source watch has found so far', '',
             'Questions and candidates, found by a script (`web/tools/source_watch.py`). **Nothing here is checked.** Read the page before changing a fact.', '',
             f"{len(rows)}{f' of {len(facts)}' if facts else ''} facts looked at; the latest on {max((r['on'] for r in rows.values()), default='no day yet')}."]
    order = sorted(rows.values(), key=lambda r: (r['on'], r['id']), reverse=True)
    for what, title in (('dead', 'The page is gone'), ('not-on-page', 'Not on any of its pages (a script reads the page as plain text, so a number in a picture or written another way is missed)')):
        got = [(r, d) for r in order for w, d in r['found'] if w == what]
        lines += ['', f'## {title}: {len(got)}', ''] + [f"- `{r['id']}` ({r['on']}): **{d}**{short(r['id'])}" for r, d in got]
    got = [(r, u) for r in order for u in r['second']]
    lines += ['', f'## A second source, maybe: {len(got)}', ''] + [f"- `{r['id']}` ({r['on']}): {u}{short(r['id'])}" for r, u in got]
    shut = sum(w == 'could-not-read' for r in order for w, _ in r['found'])
    return '\n'.join(lines + ['', f'{shut} pages would not open for a script. That is usually the site refusing scripts, not a fault in the fact, so they are not listed.']) + '\n'


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--items'); ap.add_argument('--out'); ap.add_argument('--from', dest='from_', default='', help='the research repository as a .tar.gz, fetched once a day')
    ap.add_argument('--share', default='0-1/1', help='which part is this computer\'s: 0-3/4 is three of every four')
    ap.add_argument('--least-mb', type=int, default=900, help='do nothing with less memory than this available')
    ap.add_argument('--report', nargs='+')
    a = ap.parse_args(argv)
    if a.report:
        sys.stdout.reconfigure(encoding='utf-8')
        print(report(a.report, json.loads(Path(a.items).read_text(encoding='utf-8')) if a.items else ()))
    else:
        m = re.fullmatch(r'(\d+)-(\d+)/(\d+)', a.share)
        out = Path(a.out)
        out.mkdir(parents=True, exist_ok=True)
        print(one(refresh(Path(a.items), a.from_), out, ((int(m[1]), int(m[2])), int(m[3])), lambda: busy(least_mb=a.least_mb)))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
