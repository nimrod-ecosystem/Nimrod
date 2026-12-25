"""lesson_source_check.py - hold each lesson against its own sources, and report what does not match.

    py -3.13 web/tools/lesson_source_check.py                              # every class, no network
    py -3.13 web/tools/lesson_source_check.py what-if prehistory/class_006 # a course, or a class
    py -3.13 web/tools/lesson_source_check.py --links what-if/class_001    # also open the cited pages
    py -3.13 web/tools/lesson_source_check.py --other <folder>             # also compare with another copy of courses/
    py -3.13 web/tools/lesson_source_check.py --out report.md ...          # write the report to a file

IT REPORTS AND BLOCKS NOTHING. The exit status is 0 whatever it finds (2 when a name matches no class). A clean report does
not mean a lesson is true: it means the sources are there and hold the numbers. These are questions for a reader.

What was here before: client/lesson_file.js checks that a class can be PLAYED, and research_check.py checks research packs
against their schema. Neither opens a lesson's sources.

Without the network:
  kept-source   a line was reworded and gained a number since its first version in git, and still cites the same sources
  screen        a number said was changed since the first version, the screen was not, and it shows a number not said
  no-source     a line or a chart row has a number and names no source
  bad-id        a line, chart row or note cites an id that is not in the list of sources
  unused        a source nothing cites
  no-date       a source with no date (counted for each class, not listed)
  copies        with --other: the numbers in a line differ between the two copies

With --links (one request for each address, kept in memory for the run):
  dead          the site says the page is not there (404 or 410)
  not-on-page   every cited page opened and none holds a number that is said
  quote         every cited page opened and none holds the quoted words
  could-not-read  a page refused, was busy, or had almost no text. It is NOT a fault in the lesson; open it by hand.
"""
import argparse
import collections
import concurrent.futures
import html
import json
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
COURSES = HERE.parent / 'client' / 'lessons' / 'courses'
UA = 'Mozilla/5.0 (compatible; lesson-source-check)'
# Under this many characters a page is a cookie wall, an error or a script shell: real pages in a sample of 274 ran to thousands.
MIN_TEXT = 1500
WORKERS = 6        # pages opened at once: Wikipedia answered "too many requests" at 12
TIMEOUT = 40       # seconds for one page; slow journals took over 20
MAX_BYTES = 20_000_000  # a long PDF fits; a video or a disk image does not

NUMBER = re.compile(r'\d[\d,]*(?:\.\d+)?')

# Courses of worked sums, where the numbers are made up for the example: 270 of the 394 lines first listed as "no source".
SUMS = ('algebra-1', 'math-grade-8')
CLASS_NUMBER = re.compile(r'(?i)\bclass(?:es)? \d+')  # "Welcome to class 33" needs no source


def numbers(text):
    return {n.rstrip(',') for n in NUMBER.findall(text or '')}


# Said aloud, "thirteen months" is the same as 13 on the screen. Bigger ones are written as digits in the lessons.
WORDS = {w: str(i) for i, w in enumerate(
    'two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'
    .split(), 2)} | {'thirty': '30', 'forty': '40', 'fifty': '50', 'sixty': '60', 'seventy': '70', 'eighty': '80', 'ninety': '90'}


def spoken(text):
    """Digits and number words together."""
    return numbers(text) | {WORDS[w] for w in re.findall(r'[a-z]+', (text or '').lower()) if w in WORDS}


def telling(text):
    """The numbers worth looking up: one digit alone is a list number or a count, and is on almost every page."""
    return {n for n in numbers(text) if len(re.sub(r'\D', '', n)) > 1}


def said(beat):
    return (beat.get('say') or {}).get('text') or ''


def shown(beat):
    return (beat.get('show') or {}).get('text') or ''


def on_page(number, page):
    """9,000 and 9000 are the same number; 900 inside 9000 is not."""
    for form in {number, number.replace(',', '')}:
        if re.search(r'(?<![\d.,])' + re.escape(form) + r'(?!\d|[.,]\d)', page):
            return True
    return False


def plain(text):
    """Letters and digits only, for finding a quote whatever its quote marks, dashes and spaces."""
    return re.sub(r'[\W_]+', ' ', text or '').lower().strip()


def quoted(beat):
    """The words inside quotation marks on a quote screen. A paraphrase with no marks is not a claim to be exact."""
    show = beat.get('show') or {}
    if show.get('kind') != 'quote':
        return []
    return [q for q in re.findall(r'["\u201c]([^"\u201d]+)["\u201d]', show.get('text') or '') if len(q.split()) > 3]


def check_shape(lesson, sums=False):
    """What one file says about itself. Returns [(kind, where, words)]. `sums`: its numbers are examples, not facts."""
    out, ids, cited = [], {s.get('id') for s in lesson.get('sources') or []}, set()

    def cites(where, refs):
        for ref in refs:
            cited.add(ref)
            if ref not in ids:
                out.append(('bad-id', where, f'cites {ref}, which is not in the sources'))

    for i, beat in enumerate(lesson.get('beats') or [], 1):
        refs = beat.get('cite') or []
        cites(f'beat {i}', refs)
        found = telling(CLASS_NUMBER.sub('', said(beat)))
        if ids and found and not refs and not sums:
            out.append(('no-source', f'beat {i}', 'no source for ' + ', '.join(sorted(found))))
    for chart in lesson.get('charts') or []:
        for row in chart.get('rows') or []:
            where = f"chart {chart.get('id')}, {row.get('label')}"
            if row.get('source'):
                cites(where, [row['source']])
            elif ids and not sums:
                out.append(('no-source', where, f"no source for {row.get('value')}"))
    for part in ('frame_of_reference', 'other_side'):
        for i, item in enumerate(lesson.get(part) or [], 1):
            if isinstance(item, dict):
                cites(f'{part} {i}', item.get('cite') or [])
    for s in lesson.get('sources') or []:
        if s.get('id') not in cited:
            out.append(('unused', s.get('id'), s.get('title') or ''))
    return out


def undated(lesson):
    return sum(1 for s in lesson.get('sources') or []
               if (s.get('date') or '').strip().lower() in ('', 'n.d.', 'nd', 'no date', 'unknown'))


def check_history(first, now):
    """What was corrected, and what was left behind when it was. `first` is the class as it first went into git."""
    out = []
    a, b = first.get('beats') or [], now.get('beats') or []
    if len(a) != len(b):
        return [('note', 'the class', f'had {len(a)} beats and now has {len(b)}, so old and new lines cannot be paired')]
    links = lambda lesson, refs: [next((s.get('link') for s in lesson.get('sources') or [] if s.get('id') == r), r) for r in refs]
    for i, (x, y) in enumerate(zip(a, b), 1):
        if said(x) != said(y):
            gained = telling(said(y)) - numbers(said(x) + ' ' + shown(x))
            refs = y.get('cite') or []
            if gained and refs and links(first, x.get('cite') or []) == links(now, refs):
                out.append(('kept-source', f'beat {i}', f"gained {', '.join(sorted(gained))}; still cites {', '.join(refs)}"))
            only = numbers(shown(y)) - spoken(said(y))
            if shown(x) == shown(y) and only and spoken(said(x)) != spoken(said(y)):
                out.append(('screen', f'beat {i}', f'says "{said(y)[:160]}" and shows "{shown(y)[:120]}"'))
    return out


def check_copies(here, there):
    out = []
    a, b = here.get('beats') or [], there.get('beats') or []
    if len(a) != len(b):
        return [('copies', 'the class', f'{len(a)} beats here, {len(b)} in the other copy')]
    for i, (x, y) in enumerate(zip(a, b), 1):
        p, q = numbers(said(x) + ' ' + shown(x)), numbers(said(y) + ' ' + shown(y))
        if p != q:
            out.append(('copies', f'beat {i}', f"only here: {', '.join(sorted(p - q)) or 'none'}; only there: {', '.join(sorted(q - p)) or 'none'}"))
    return out


def check_pages(lesson, pages):
    """`pages` is {address: (state, text)}, state one of ok, dead, unread."""
    out, by_id = [], {s.get('id'): s for s in lesson.get('sources') or []}
    for s in by_id.values():
        state = pages.get(s.get('link'), ('unread', ''))[0]
        if state == 'dead':
            out.append(('dead', s['id'], s.get('link') or ''))
        elif state == 'unread':
            out.append(('could-not-read', s['id'], s.get('link') or 'no link'))
    for i, beat in enumerate(lesson.get('beats') or [], 1):
        refs = [by_id[r] for r in beat.get('cite') or [] if r in by_id]
        got = [pages.get(s.get('link'), ('unread', '')) for s in refs]
        if not got or any(state != 'ok' for state, _ in got):
            continue  # a number may be on the page that would not open
        missing = sorted(n for n in telling(said(beat)) if not any(on_page(n, text) for _, text in got))
        names = ', '.join(s['id'] for s in refs)
        if missing:
            out.append(('not-on-page', f'beat {i}', f"{', '.join(missing)} is not on {names}"))
        for q in quoted(beat):
            if not any(plain(q) in plain(text) for _, text in got):
                out.append(('quote', f'beat {i}', f'"{q[:120]}" is not on {names}'))
    return out


def page_text(data):
    if data[:4] == b'%PDF':
        tool = shutil.which('pdftotext')
        if not tool:
            return ''
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'page.pdf'
            path.write_bytes(data)
            done = subprocess.run([tool, '-layout', str(path), '-'], capture_output=True)
        return re.sub(r'\s+', ' ', done.stdout.decode('utf-8', 'replace'))
    text = re.sub(r'(?is)<(script|style|noscript)\b.*?</\1>', ' ', data.decode('utf-8', 'replace'))
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'(?s)<[^>]+>', ' ', text)))


def open_page(link):
    if not re.match(r'https?://', link or ''):
        return 'unread', ''
    try:
        request = urllib.request.Request(link, headers={'User-Agent': UA})
        with urllib.request.urlopen(request, timeout=TIMEOUT) as answer:
            text = page_text(answer.read(MAX_BYTES))
    except urllib.error.HTTPError as err:
        return ('dead' if err.code in (404, 410) else 'unread'), ''
    except Exception:  # a refused connection, a bad certificate, a time-out: all "open it by hand"
        return 'unread', ''
    return ('ok', text) if len(text) >= MIN_TEXT else ('unread', '')


def open_pages(links):
    links = sorted({x for x in links if x})
    with concurrent.futures.ThreadPoolExecutor(WORKERS) as pool:
        return dict(zip(links, pool.map(open_page, links)))


def first_version(path):
    """The class as first committed, or None (a new file, or no git)."""
    rel = path.resolve().relative_to(ROOT).as_posix()
    git = lambda *a: subprocess.run(['git', '-C', str(ROOT), *a], capture_output=True)
    commits = git('log', '--format=%H', '--', rel).stdout.decode().split()
    if not commits:
        return None
    try:
        return json.loads(git('show', f'{commits[-1]}:{rel}').stdout.decode('utf-8'))
    except ValueError:
        return None


def pick(names):
    every = sorted(COURSES.glob('*/class_*.json'))
    if not names:
        return every
    out = []
    for name in names:
        name = name.replace('\\', '/').removesuffix('.json').strip('/')
        hit = [p for p in every if name in (p.parent.name, f'{p.parent.name}/{p.stem}')]
        if not hit:
            sys.exit(f'No class or course called {name} in {COURSES}')
        out += [p for p in hit if p not in out]
    return out


ORDER = ['dead', 'not-on-page', 'quote', 'kept-source', 'screen', 'bad-id', 'no-source', 'copies', 'unused', 'note', 'could-not-read']


def report(found, dateless, classes):
    """`found` is [(class, kind, where, words)]."""
    count = collections.Counter(kind for _, kind, _, _ in found)
    lines = [f'# Lessons against their sources: {classes} classes', '',
             'Questions for a reader, not verdicts. A clean class is not proof that it is true.', '']
    lines += [f'- {kind}: {count[kind]}' for kind in ORDER if count[kind]]
    lines += [f'- no-date: {dateless} sources', '']
    for kind in ORDER:
        rows = [r for r in found if r[1] == kind]
        if rows:
            lines += [f'## {kind}', ''] + [f'- {c}, {where}: {re.sub(chr(10), " / ", words)}' for c, _, where, words in rows] + ['']
    return '\n'.join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description='Report where a lesson and its sources do not match. Blocks nothing.')
    ap.add_argument('names', nargs='*', help='a course, or course/class_001; every class when left out')
    ap.add_argument('--links', action='store_true', help='open the cited pages too')
    ap.add_argument('--other', type=Path, help='another courses folder to compare with')
    ap.add_argument('--out', type=Path, help='write the report here')
    args = ap.parse_args(argv)
    paths = pick(args.names)
    lessons = {f'{p.parent.name}/{p.stem}': (p, json.loads(p.read_text(encoding='utf-8'))) for p in paths}
    pages = open_pages(s.get('link') for _, d in lessons.values() for s in d.get('sources') or []) if args.links else None
    found, dateless = [], 0
    for name, (path, lesson) in lessons.items():
        rows = check_shape(lesson, path.parent.name in SUMS)
        first = first_version(path)
        if first:
            rows += check_history(first, lesson)
        if args.other:
            twin = args.other / path.parent.name / path.name
            if twin.exists():
                rows += check_copies(lesson, json.loads(twin.read_text(encoding='utf-8')))
        if pages is not None:
            rows += check_pages(lesson, pages)
        found += [(name, *r) for r in rows]
        dateless += undated(lesson)
    text = report(found, dateless, len(lessons))
    if args.out:
        args.out.write_text(text, encoding='utf-8')
        print('\n'.join(text.split('\n## ')[0].splitlines()))
        print(f'Written to {args.out}')
    else:
        sys.stdout.reconfigure(encoding='utf-8')
        print(text)


if __name__ == '__main__':
    main()
