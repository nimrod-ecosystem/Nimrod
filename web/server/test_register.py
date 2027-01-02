"""The register (register.py; Mike, 2026-12-11: "register yes"): read from the code, so these check it reads the code right.

Run: py -3.13 web/server/test_register.py
"""
import gzip
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import register  # noqa: E402



def how_to_list(left):
    """What to do about tables of drawings that are not on the list, with the lines to paste."""
    rows = '\n'.join(f"    ({rel!r}, {table!r}, 'what one is, drawn flat'),      # {n} drawings" for rel, table, n in left)
    return (f'\n\n--find cannot see these drawings, so somebody may draw them again. In web/server/register.py, add to PIECE_TABLES:\n{rows}\n'
            'and change the words to what ONE of them is ("a kind of bench"). Then --find <an everyday word> should show each one; if nobody '
            'would type its name, give it words in PIECE_WORDS.\n'
            'Not something anybody could use again (a level, an icon of one page)? Add it to NOT_PIECES instead, with why.\n')


class Register(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reg = register.build()

    def named(self, kind, key, value):
        return [r for r in self.reg[kind] if r.get(key) == value]

    def test_shuffling_is_written_once(self):
        """Row 2.878: 18 files had their own shuffle. The shared one is rng.js. These keep a loop of their own, and why:"""
        own = {'rng.js',            # the shared one
               'mixed_order.js',    # an order made from a name, the same for everybody: moving it would change it
               'motif.js',          # an order made from the day, the same
               'word_hands.js'}     # another thread was changing it (2026-12-29); it can move next
        client = Path(register.__file__).resolve().parents[1] / 'client'
        loop = re.compile(r'for \((?:let|var) (\w+) = [^;]*length - 1; \1 > 0; [^)]*\) *\{[^}]*?\] = \[')
        found = {f.name for d in ('', 'modules', 'rooms3d') for f in (client / d).glob('*.js') if loop.search(f.read_text(encoding='utf-8'))}
        self.assertEqual(found - own, set(), "these shuffle for themselves: import { shuffle } from './rng.js'")
        self.assertIn('rng.js', found, 'the check itself no longer knows a shuffle when it sees one')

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

    def test_a_game_that_offers_a_score_sends_one(self):
        """Row 2.878: the Score setting is what makes a wire's end out of a game's score (score_ports.js). So a module with the setting
        has to say a score, itself or through one of the shared hosts, or say `score: false`. One that says a score has to offer it."""
        mods = Path(register.__file__).resolve().parents[1] / 'client' / 'modules'
        silent, hidden = [], []
        for f in sorted(mods.glob('*.js')):
            t = f.read_text(encoding='utf-8')
            says = re.search(r'(?:createScoreSource|createGameKit|quizModule)\(', t)
            offers = 'ownScoreField(' in t or re.search(r'\bscore: true\b', t)
            if offers and not says and not re.search(r'\bscore: false\b', t): silent.append(f.name)
            if says and not offers: hidden.append(f.name)
        self.assertEqual(silent, [], 'these have the Score setting and never say a score: say one, or `score: false` in the manifest')
        self.assertEqual(hidden, [], 'these say a score nobody can wire: add ownScoreField(), or `score: true` in the manifest')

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

    def test_several_things_in_one_run(self):
        self.assertEqual(register.searches(['lamp,', 'arm', 'chair']), [['lamp'], ['arm', 'chair']])
        self.assertEqual(register.searches(['full', 'screen']), [['full', 'screen']], 'no comma: one search, as before')
        self.assertEqual(register.searches([',']), [])
        r = subprocess.run([sys.executable, register.__file__, '--find', 'street lamp, zzqqx'], capture_output=True)
        out = r.stdout.decode('utf-8')
        self.assertIn('=== street lamp:', out)
        self.assertIn('=== zzqqx: nothing', out)

    def test_what_is_kept_is_made_again_when_a_file_changes(self):
        """In a small made-up copy: a kept answer that is out of date is worse than a slow one."""
        with tempfile.TemporaryDirectory() as d:
            web, place = Path(d) / 'web', Path(d) / 'kept'
            (web / 'client' / 'modules').mkdir(parents=True)
            (web / 'server').mkdir()
            place.mkdir()
            art = web / 'client' / 'props3d.js'
            art.write_text('export function raft(o = {}) {\n}\n', encoding='utf-8')
            with mock.patch.multiple(register, WEB=web, CLIENT=web / 'client', APP=web / 'server' / 'app.py'):
                ids = lambda: [p['id'] for p in register.kept(place)['pieces']]
                self.assertEqual(ids(), ['raft'])
                with mock.patch.object(register, 'build', side_effect=AssertionError('read again for nothing')):
                    self.assertEqual(ids(), ['raft'])
                art.write_text('export function raft(o = {}) {\n}\nexport function oar(o = {}) {\n}\n', encoding='utf-8')
                self.assertEqual(ids(), ['raft', 'oar'], 'a changed file')
                (web / 'client' / 'props3d_sea.js').write_text('export function buoy(o = {}) {\n}\n', encoding='utf-8')
                self.assertEqual(ids(), ['raft', 'oar', 'buoy'], 'a new file')
                next(place.iterdir()).write_text('{ half', encoding='utf-8')
                self.assertEqual(ids(), ['raft', 'oar', 'buoy'], 'a broken kept file is made again')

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

    # The first answer is the one people read. A part that only mentions the word is not it (2026-12-29: charts were drawn again
    # in a game because `--find chart` began with something else).
    def test_the_first_answer_is_the_part_of_that_name(self):
        for word, file in (('chart', 'modules/charts.js'), ('charts', 'modules/charts.js'), ('bar chart', 'modules/charts.js'),
                           ('graph', 'modules/charts.js'), ('timeline', 'modules/timeline.js'), ('camera', 'camera_owner.js'),
                           ('shuffle', 'rng.js'), ('score', 'score_source.js'), ('escape html', 'esc.js')):
            self.assertEqual(register.find(self.reg, word.split())[0][1]['file'], file, word)

    def test_a_module_of_that_name_comes_before_what_only_mentions_it(self):
        hits = register.find(self.reg, ['timeline'])
        first = next(i for i, (kind, r) in enumerate(hits) if kind == 'modules' and r['type'] == 'timeline')
        self.assertLess(first, next(i for i, (kind, _) in enumerate(hits) if kind == 'functions'))

    # Mike, 2026-12-27: his parts should be as easy to find as anything else. What is kept outside this repo is searched by a
    # script named on that computer only, never here.
    def test_every_piece_table_is_read(self):
        """Mike, 2027-01-02: look for the piece before making one. So each table of pieces is found, whole, and each piece has a name."""
        for rel, table, _ in register.PIECE_TABLES:
            rows = register.tables(rel).get(table)
            self.assertTrue(rows, f'{rel} has no table {table}: was it renamed? PIECE_TABLES in register.py')
        for p in self.reg['pieces']:
            self.assertTrue(p['piece'] and p['id'] and p['line'], p)
        for rel, table in register.NOT_PIECES:
            self.assertIn(table, register.tables(rel), f'{rel} has no {table} now: take its row out of NOT_PIECES')

    def test_an_everyday_word_finds_the_piece(self):
        for word, rel, pid in (('street lamp', 'roadside.js', 'street'), ('armchair', 'room_parts.js', 'armchair'), ('piano', 'room_parts.js', 'secretPiano'),
                               ('bookcase', 'props3d.js', 'bookcase'), ('floor lamp', 'props3d.js', 'floorLamp'), ('teapot', 'whodunit.js', 'teapot'),
                               ('witch', 'character_kit.js', 'halloweenWitch')):
            hits = [(r['file'], r['id']) for kind, r in register.find(self.reg, word.split()) if kind == 'pieces']
            self.assertIn((rel, pid), hits, word)
        again = [r for kind, r in register.find(self.reg, ['bookcase']) if r['file'] == 'props3d.js' and r.get('name') == 'bookcase']
        self.assertEqual(again, [], 'a 3D thing is shown once, as a piece')

    def test_no_drawings_are_left_out(self):
        """A drawing --find cannot see is one somebody will draw again. It only reported until 2027-01-02, when the last gaps were filled."""
        left = register.unlisted_tables()
        self.assertEqual(left, [], how_to_list(left))

    def test_the_failure_says_how_to_list_one(self):
        said = how_to_list([('new_art.js', 'BOATS', 1)])
        self.assertIn("('new_art.js', 'BOATS', 'what one is, drawn flat'),", said)
        for name in ('PIECE_TABLES', 'NOT_PIECES', 'PIECE_WORDS'):
            self.assertIn(name, said)
            self.assertTrue(hasattr(register, name), f'{name} is named in the message and is not in register.py')

    def test_a_new_table_of_drawings_is_noticed(self):
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / 'new_art.js').write_text("export const BOATS = {\n  raft: { label: 'Raft', svg: '<path d=\"M0 0\"/>' },\n};\n", encoding='utf-8')
            with mock.patch.object(register, 'CLIENT', Path(d)):
                self.assertEqual(register.unlisted_tables(), [('new_art.js', 'BOATS', 1)])

    def test_find_goes_on_to_the_places_named_on_this_computer(self):
        with tempfile.TemporaryDirectory() as d:
            clone, script = Path(d) / 'clone', Path(d) / 'my notes.py'
            subprocess.run(['git', 'init', '-q', str(clone)], check=True)
            self.assertEqual(register.more_places(clone), [], 'nothing is named, so nothing more is searched')
            named = clone / '.git' / 'info' / register.MORE
            named.parent.mkdir(exist_ok=True)
            named.write_text(f'# mine\n\n{script}\n', encoding='utf-8')
            self.assertEqual(register.more_places(clone), [script])
            code = (f'import sys; sys.path.insert(0, {str(Path(register.__file__).parent)!r}); import register; '
                    f'from pathlib import Path; register.find_more(["red", "knob"], Path({str(clone)!r}))')

            def run():
                return subprocess.run([sys.executable, '-c', code], capture_output=True, text=True, check=True).stdout
            self.assertIn('not searched', run(), 'a script that is gone is said, not passed over')
            script.write_text('import sys; print("found", *sys.argv[1:])', encoding='utf-8')
            self.assertEqual(run().strip(), 'found red knob')
            script.write_text('raise SystemExit(3)', encoding='utf-8')
            self.assertIn('stopped with an error', run())

    def test_the_site_never_searches_the_other_places(self):
        with mock.patch.object(register, 'more_places', side_effect=AssertionError('read by the site')):
            register.build()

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
