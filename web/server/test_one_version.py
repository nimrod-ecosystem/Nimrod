"""ONE VERSION OF EACH FEATURE (Mike, 2026-12-11): a browser API with a home in this project is called only from its home.

Mike, after the transport bar's full-screen button failed him on a Pi: "Things like this are why everything needs to be
modular and only have one version of each function/feature. When you have to work on the code for fullscreen, you should
only have to do it once, or you'll lose track of all the places things need to be changed." Full screen had seven.

A rule in a document that nothing checks is a suggestion (CLAUDE.md), so this is the check. Each row of ONE_HOME names a
raw call and the one client file allowed to make it; any other file under web/client making it fails here, with the file
and line. To add a feature: give it its home first, move the callers to it, then add its row (in register.py). dev/ (the suites, which
stand in for the browser) is not scanned, nor are comment lines.

OWN COPIES (Mike, 2026-12-24: "is there already a timer? ... then I don't need to build a timer"). The second table,
OWN_COPY, is for parts that already have copies: buttons, sliders, search boxes, shuffles. Today's copies are listed in
web/tools/known_copies.json, file by file, and one that is not listed fails here. Three ways to settle a failure: use the
shared part named; lift what you need into it; or, when the copy is right, run --learn and say why in the commit. A copy that
is gone is said, not failed: run --learn so it cannot come back.

Run: py -3.13 web/server/test_one_version.py            (--learn writes today's own copies down as known)
"""
import json
import re
import sys
import unittest
from pathlib import Path

CLIENT = Path(__file__).resolve().parent.parent / 'client'
sys.path.insert(0, str(Path(__file__).resolve().parent))

# The table lives in the register (register.py ONE_HOME), so the register people read and this check read one copy.
from register import ONE_HOME, OWN_COPY  # noqa: E402

KNOWN = Path(__file__).resolve().parent.parent / 'tools' / 'known_copies.json'

COMMENT = re.compile(r'^\s*(//|\*|/\*)')


def client_files():
    for p in sorted(CLIENT.rglob('*')):
        if p.suffix not in ('.js', '.html', '.mjs') or not p.is_file():
            continue
        rel = p.relative_to(CLIENT).as_posix()
        if rel.startswith('dev/') or '/vendor/' in f'/{rel}' or rel.startswith('vendor/'):
            continue
        yield rel, p


def strays():
    out = []
    pats = [(re.compile(rx), home, what) for rx, (home, what) in ONE_HOME.items()]
    for rel, p in client_files():
        try:
            lines = p.read_text(encoding='utf-8').splitlines()
        except (OSError, UnicodeDecodeError):
            continue
        for n, line in enumerate(lines, 1):
            if COMMENT.match(line):
                continue
            for rx, home, what in pats:
                if rel != home and rx.search(line):
                    out.append(f'{rel}:{n}: {what} belongs in {home} -- {line.strip()[:120]}')
    return out


def own_copies():
    """{job: {file: how many lines}}: every place outside a part's home that makes its own version of it."""
    pats = [(job, re.compile(rx), homes, under) for job, (rx, homes, under) in OWN_COPY.items()]
    out = {job: {} for job in OWN_COPY}
    for rel, p in client_files():
        try:
            lines = [x for x in p.read_text(encoding='utf-8').splitlines() if not COMMENT.match(x)]
        except (OSError, UnicodeDecodeError):
            continue
        for job, rx, homes, under in pats:
            n = sum(1 for x in lines if rel.startswith(under) and rel not in homes and rx.search(x))
            if n:
                out[job][rel] = n
    return out


def known():
    return json.loads(KNOWN.read_text(encoding='utf-8'))


def compare(now, was):
    """(new, gone): copies made since the list was written, and listed ones that are no longer there."""
    new, gone = [], []
    for job, files in now.items():
        listed = was.get(job, {})
        home = ' or '.join(OWN_COPY[job][1])
        new += [f'{f}: {job} ({n} now, {listed.get(f, 0)} known). Use {home}' for f, n in files.items() if n > listed.get(f, 0)]
        gone += [f'{f}: {job}' for f, n in listed.items() if files.get(f, 0) < n]
    return new, gone


def learn():
    d = known() if KNOWN.is_file() else {}
    d['own'] = own_copies()
    KNOWN.write_text(json.dumps(d, indent=1, sort_keys=True) + '\n', encoding='utf-8', newline='\n')


class OneVersion(unittest.TestCase):
    def test_every_home_exists(self):
        for home, _ in ONE_HOME.values():
            self.assertTrue((CLIENT / home).is_file(), f'{home} is named as a home and does not exist')

    def test_no_second_version(self):
        found = strays()
        self.assertEqual(found, [], 'a second version of a feature with one home:\n' + '\n'.join(found))

    def test_no_new_own_copy(self):
        new, gone = compare(own_copies(), known()['own'])
        if gone:
            print(f'{len(gone)} known copies are gone; run --learn so they cannot come back: ' + '; '.join(gone[:8]))
        self.assertEqual(new, [], 'a new copy of a part that exists:\n' + '\n'.join(new))

    # The shared button's look comes with layers.css. A page that shows one without that file shows the browser's grey button.
    def test_every_page_with_the_shared_button_loads_its_look(self):
        link = re.compile(r'<link[^>]+href="\./(?:layers|modules|settings|kiosk)\.css"')
        imp = re.compile(r"""(?:from\s*|import\s*\(?\s*)['"](\.{1,2}/[\w./-]+\.js)['"]""")
        memo = {}

        def reaches(start):
            seen, todo = set(), [start]
            while todo:
                f = todo.pop()
                if f in seen or not f.is_file():
                    continue
                seen.add(f)
                if f not in memo:
                    t = f.read_text(encoding='utf-8')
                    memo[f] = ('"n-btn' in t, [(f.parent / m).resolve() for m in imp.findall(t)])
                if memo[f][0]:
                    return f
                todo += memo[f][1]
            return None

        bare = []
        for page in sorted(CLIENT.glob('*.html')):
            if not link.search(page.read_text(encoding='utf-8')):
                hit = reaches(page.resolve())
                if hit:
                    bare.append(f'{page.name} reaches {hit.name}; link ./layers.css')
        self.assertEqual(bare, [], '\n'.join(bare))

    def test_the_parts_homes_exist(self):
        for job, (_, homes, _under) in OWN_COPY.items():
            for h in homes:
                self.assertTrue((CLIENT / h).is_file(), f'{job}: {h} does not exist')

    def test_a_new_copy_is_caught_a_listed_one_is_not_and_a_removed_one_is_said(self):
        job = 'a slider of its own'
        new, gone = compare({job: {'modules/a.js': 1, 'modules/b.js': 2}}, {job: {'modules/a.js': 1, 'modules/b.js': 1, 'modules/c.js': 1}})
        self.assertEqual([x.split(':')[0] for x in new], ['modules/b.js'])
        self.assertIn('settings.js', new[0])
        self.assertEqual(gone, [f'modules/c.js: {job}'])


if __name__ == '__main__':
    if '--learn' in sys.argv:
        learn()
        print(f'written: {KNOWN}')
        sys.exit(0)
    r = unittest.main(exit=False, verbosity=0).result
    bad = len(r.failures) + len(r.errors)
    print(f'{"ALL PASS" if not bad else "FAILED"}: {r.testsRun - bad} passed, {bad} failed')
    sys.exit(1 if bad else 0)
