"""ONE VERSION OF EACH FEATURE (Mike, 2026-12-11): a browser API with a home in this project is called only from its home.

Mike, after the transport bar's full-screen button failed him on a Pi: "Things like this are why everything needs to be
modular and only have one version of each function/feature. When you have to work on the code for fullscreen, you should
only have to do it once, or you'll lose track of all the places things need to be changed." Full screen had seven.

A rule in a document that nothing checks is a suggestion (CLAUDE.md), so this is the check. Each row of ONE_HOME names a
raw call and the one client file allowed to make it; any other file under web/client making it fails here, with the file
and line. To add a feature: give it its home first, move the callers to it, then add its row. dev/ (the suites, which
stand in for the browser) is not scanned, nor are comment lines.

Run: py -3.13 web/server/test_one_version.py
"""
import re
import sys
import unittest
from pathlib import Path

CLIENT = Path(__file__).resolve().parent.parent / 'client'

# raw call (a regex) -> (its one home, relative to web/client, and what the feature is)
ONE_HOME = {
    r'\.(?:webkit)?[Rr]equestFullscreen\b': ('fullscreen.js', 'entering full screen'),
    r'\.(?:webkit)?[Ee]xitFullscreen\b': ('fullscreen.js', 'leaving full screen'),
}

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


class OneVersion(unittest.TestCase):
    def test_every_home_exists(self):
        for home, _ in ONE_HOME.values():
            self.assertTrue((CLIENT / home).is_file(), f'{home} is named as a home and does not exist')

    def test_no_second_version(self):
        found = strays()
        self.assertEqual(found, [], 'a second version of a feature with one home:\n' + '\n'.join(found))


if __name__ == '__main__':
    r = unittest.main(exit=False, verbosity=0).result
    bad = len(r.failures) + len(r.errors)
    print(f'{"ALL PASS" if not bad else "FAILED"}: {r.testsRun - bad} passed, {bad} failed')
    sys.exit(1 if bad else 0)
