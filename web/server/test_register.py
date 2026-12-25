"""The register (register.py; Mike, 2026-12-11: "register yes"): read from the code, so these check it reads the code right.

Run: py -3.13 web/server/test_register.py
"""
import gzip
import json
import os
import re
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import register  # noqa: E402


class Register(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reg = register.build()

    def named(self, kind, key, value):
        return [r for r in self.reg[kind] if r.get(key) == value]

    def test_every_kind_is_there(self):
        for kind in ('functions', 'routes', 'modules', 'bus_words', 'research', 'firmware', 'one_home', 'parts'):
            self.assertTrue(self.reg[kind], f'{kind} is empty')
        self.assertEqual(self.reg['schema'], 'nimrod.register.v1')

    def test_a_function_has_its_home_its_words_and_its_users(self):
        [t] = self.named('functions', 'name', 'toggleFullscreen')
        self.assertEqual(t['file'], 'fullscreen.js')
        self.assertEqual(t['kind'], 'function')
        self.assertTrue(t['about'].startswith('One press.'), t['about'])
        self.assertIn('settings.js', t['used_by'])

    def test_nothing_from_the_suites_or_vendored_code(self):
        files = {f['file'] for f in self.reg['functions']}
        self.assertFalse([f for f in files if f.startswith('dev/') or 'vendor/' in f])

    def test_one_home_is_the_same_table_the_check_uses(self):
        import test_one_version
        self.assertIs(test_one_version.ONE_HOME, register.ONE_HOME)
        self.assertIn({'job': 'leaving full screen', 'home': 'fullscreen.js', 'call': r'\.(?:webkit)?[Ee]xitFullscreen\b'},
                      self.reg['one_home'])

    def test_a_module_carries_its_registration_and_the_catalogs_stage(self):
        [c] = self.named('modules', 'type', 'clock')
        self.assertEqual(c['title'], 'Clock')
        self.assertIn(c['stage'], ('beta', 'live'))
        self.assertTrue(c['about'])

    # Row 2.725's thread, 2026-12-22: 60 of the 105 module files were missing, because the reader wanted the type in quotes.
    def test_no_module_is_missing(self):
        self.assertEqual(register.unread_modules(), [], 'register.py cannot read these registrations, so --find misses them')
        # Two checks that do not go through the register's own reading: every file that calls registerModule(, and every
        # type in the hand-kept catalog.
        files = {p.name for p in (register.CLIENT / 'modules').glob('*.js')
                 if re.search(r'^\s*registerModule\(', p.read_text(encoding='utf-8'), re.M)}
        listed = {m['file'].split('/')[-1] for m in self.reg['modules']}
        self.assertEqual(files - listed, set())
        catalog = (register.CLIENT / 'modules_catalog.js').read_text(encoding='utf-8')
        types = set(re.findall(r"^\s*(?:\{\s*)?type:\s*'(\w+)'", catalog, re.M))
        self.assertGreater(len(types), 50)
        self.assertEqual(types - {m['type'] for m in self.reg['modules']}, set())

    def test_a_module_named_by_a_constant_an_import_a_loop_or_a_shared_manifest(self):
        for type_, title in (('solitaire', 'Solitaire'), ('people', 'Your people'), ('page_messages', 'Messages for you'),
                             ('lesson_player', 'Lessons'), ('view', 'Dashboard (old name: view)')):
            [m] = self.named('modules', 'type', type_)
            self.assertEqual(m['title'], title)

    def test_find_prints_on_a_windows_console(self):
        r = subprocess.run([sys.executable, register.__file__, '--find', 'scoreboard'], capture_output=True,
                           env={**os.environ, 'PYTHONIOENCODING': 'cp1252'})
        self.assertEqual(r.returncode, 0, r.stderr.decode('utf-8', 'replace')[-300:])
        self.assertIn('scoreboard', r.stdout.decode('utf-8'))

    def test_bus_words_and_routes(self):
        self.assertTrue(any(w['name'] == 'ACTIVATION_TOPIC' for w in self.reg['bus_words']))
        [r] = [r for r in self.reg['routes'] if r['path'] == '/api/register']
        self.assertEqual((r['method'], r['handler']), ('GET', 'get_register'))

    def test_find(self):
        kinds = {k for k, _ in register.find(self.reg, ['fullscreen'])}
        self.assertTrue({'functions', 'one_home'} <= kinds)

    def test_every_shared_part_is_really_there(self):
        for p in self.reg['parts']:
            home = register.CLIENT / p['file']
            self.assertTrue(home.is_file(), f"{p['part']}: {p['file']} does not exist")
            text = home.read_text(encoding='utf-8')
            for n in p['names']:
                self.assertRegex(text, r'(?m)^export\b[^\n]*\b' + n + r'\b', f"{p['part']}: {p['file']} does not export {n}")

    # Mike, 2026-12-24: "is there already a timer? Is there already a scoreboard?" The everyday word finds the part, first.
    def test_the_everyday_word_finds_the_part(self):
        for word, file in (('timer', 'modules/clock.js'), ('timers', 'modules/clock.js'), ('scoreboard', 'score_source.js'),
                           ('button', 'buttons.css'), ('settings menu', 'settings.js'), ('dropdown', 'choice_picker.js'),
                           ('slider', 'settings_fields.js'), ('toast', 'live_notices.js'), ('are you sure', 'ask_in_place.js')):
            hits = register.find(self.reg, word.split())
            files = [r['file'] for kind, r in hits if kind == 'parts']
            self.assertIn(file, files, word)
            self.assertEqual(hits[0][0], 'parts', word)

    def test_served_compressed_to_a_browser_that_takes_it(self):
        from fastapi.testclient import TestClient
        import app as server
        c = TestClient(server.app)
        r = c.get('/api/register', headers={'Accept-Encoding': 'gzip'})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['schema'], 'nimrod.register.v1')     # the client undoes the gzip itself
        raw = c.get('/api/register', headers={'Accept-Encoding': 'identity'})
        self.assertNotIn('content-encoding', {k.lower() for k in raw.headers})
        self.assertEqual(json.loads(raw.content)['schema'], 'nimrod.register.v1')


if __name__ == '__main__':
    r = unittest.main(exit=False, verbosity=0).result
    bad = len(r.failures) + len(r.errors)
    print(f'{"ALL PASS" if not bad else "FAILED"}: {r.testsRun - bad} passed, {bad} failed')
    sys.exit(1 if bad else 0)
