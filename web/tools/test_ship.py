"""ship.py's checks that need no network: the secret shapes, the secret file names, the sizes, which suites a change
touches.   Run: py -3.13 web/tools/test_ship.py
"""
import contextlib
import datetime
import io
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import own_temp  # noqa: E402
import ship as S  # noqa: E402


class SecretTest(unittest.TestCase):
    def shapes(self, line):
        return [w for w, p in S.SECRET_SHAPES if p.search(line)]

    def test_key_shapes_are_found(self):
        # Built at run time, so this file itself holds no key-shaped string for any scanner to find.
        self.assertTrue(self.shapes('-----BEGIN ' + 'OPENSSH PRIVATE KEY-----'))
        self.assertTrue(self.shapes('token = "gh' + 'p_' + 'a' * 36 + '"'))
        self.assertTrue(self.shapes('ANTHROPIC=' + 'sk-' + 'ant-' + 'x' * 30))
        self.assertTrue(self.shapes('AK' + 'IA' + 'A' * 16))
        self.assertTrue(self.shapes('AI' + 'za' + 'b' * 35))

    def test_ordinary_text_is_not_a_secret(self):
        for line in ('the team key lives in team_key.txt beside the data', 'skip-ahead', 'const sk = 1', 'AKIA is a prefix'):
            self.assertEqual(self.shapes(line), [], line)

    def test_secret_file_names(self):
        for f in ('.env', 'web/.env.local', 'keys/server.pem', 'data/team_key.txt', 'credentials.json', 'id_ed25519'):
            self.assertTrue(S.SECRET_NAMES.search(f), f)
        for f in ('web/client/env.js', 'docs/credentials_howto.md', 'web/team/store.py'):
            self.assertFalse(S.SECRET_NAMES.search(f), f)


class SizeTest(unittest.TestCase):
    def test_over_the_limit_fails_and_large_is_said(self):
        d = Path(own_temp.folder('nimrod_test_ship_'))
        self.addCleanup(own_temp.remove, d)
        old = S.ROOT
        try:
            S.ROOT = d
            (d / 'small.bin').write_bytes(b'x' * 10)
            with open(d / 'big.bin', 'wb') as f:
                f.truncate(S.MAX_BYTES + 1)
            with open(d / 'large.bin', 'wb') as f:
                f.truncate(S.WARN_BYTES + 1)
            bad, said = S.check_sizes(['small.bin', 'big.bin', 'large.bin', 'gone.bin'])
            self.assertEqual(len(bad), 1)
            self.assertIn('big.bin', bad[0])
            self.assertEqual(len(said), 1)
        finally:
            S.ROOT = old


class SuitesTest(unittest.TestCase):
    def test_a_changed_suite_and_its_module_and_the_core(self):
        got = S.suites_for(['web/client/dev/dial_test.html', 'web/client/dial_menu.js'])
        for n in ('dial', 'kiosk', 'speech', 'modules_catalog', 'screen_controls'):
            self.assertIn(n, got)

    def test_the_kiosk_brings_the_suites_written_down_to_follow_it(self):
        got = S.suites_for(['web/client/kiosk.js'])
        for n in ('kiosk', 'speech', 'screen_controls', 'view', 'transport'):
            self.assertIn(n, got)

    def test_a_hub_adds_its_own_list_not_every_importer(self):
        got = S.suites_for(['web/client/modules.css'])
        for n in S.HUB_SUITES:
            self.assertIn(n, got)
        self.assertLessEqual(len(got), len(set(S.HUB_SUITES) | set(S.CORE_SUITES)))

    def test_no_client_change_no_client_suites_beyond_the_core(self):
        self.assertEqual(S.suites_for(['web/team/store.py']), sorted(S.CORE_SUITES))


class BuiltTwiceTest(unittest.TestCase):
    def run_with(self, results):
        class R:
            def __init__(self, code, out): self.returncode, self.stdout, self.stderr = code, out, ''
        old, S.subprocess.run = S.subprocess.run, lambda *a, **k: R(*(results.pop(0) if results else (0, '')))
        try:
            return S.built_twice(['web/client/modules/a.js'])
        finally:
            S.subprocess.run = old

    def test_a_new_copy_is_said_once_and_the_noise_is_not(self):
        got = self.run_with([(1, "AssertionError: ['modules/a.js: a slider\n- ['modules/a.js: x\nmodules/a.js: a slider of its own (1 now, 0 known). Use settings.js\n"),
                             (1, 'copied code: 1 new\n  120 tokens  web/client/a.js:1-9  ==  web/client/b.js:1-9\n')])
        self.assertEqual(len(got), 2, got)

    def test_a_check_that_broke_is_said_not_taken_as_clear(self):
        got = self.run_with([(1, 'Traceback\nboom'), (0, 'the full read: 40 days ago. ANOTHER IS DUE')])
        self.assertIn('did not finish', got[0])
        self.assertIn('ANOTHER IS DUE', got[1])

    def test_something_locked_inside_one_module_is_said(self):
        got = self.run_with([(0, ''), (0, ''), (1, 'locked inside a module: 1 new, 5 already known\n  modules/a.js:7: rollDie can be used by this module only\n')])
        self.assertEqual(got, ['modules/a.js:7: rollDie can be used by this module only'])

    def test_nothing_new_and_nothing_asked_of_a_change_with_no_code(self):
        self.assertEqual(self.run_with([(0, ''), (0, '')]), [])
        self.assertEqual(S.built_twice(['docs/a.md']), [])



class PushesWhatItCheckedTest(unittest.TestCase):
    """A real repo and a real place to push to, both in a scratch folder. What happens during the tests is played by `meanwhile`."""

    def setUp(self):
        self.d = Path(own_temp.folder('nimrod_test_ship_'))
        self.addCleanup(own_temp.remove, self.d)
        subprocess.run(['git', 'init', '-q', '--bare', '-b', 'main', str(self.d / 'far')], check=True)
        subprocess.run(['git', 'init', '-q', '-b', 'main', str(self.d / 'near')], check=True)
        self.root = self.d / 'near'
        (self.root / 'web').mkdir()
        self.g('remote', 'add', 'origin', str(self.d / 'far'))
        self.commit('one')
        self.g('push', '-q', 'origin', 'main')

    def g(self, *a, at='near'):
        return subprocess.run(['git', '-C', str(self.d / at), '-c', 'user.name=t', '-c', 'user.email=t@example.com', *a],
                              capture_output=True, text=True, check=True).stdout.strip()

    def commit(self, word, *more):
        (self.root / 'web' / f'{word}.txt').write_text(word, encoding='utf-8')
        self.g('add', '-A')
        self.g('commit', '-q', '-m', word, *more)
        return self.g('rev-parse', 'HEAD')

    def ship(self, meanwhile=lambda: None, argv=(), names='checked with this computer\'s private list', github=None):
        real = subprocess.run

        def run(args, *a, **k):                           # the names check needs the real repo; it is not what is tested here
            return subprocess.CompletedProcess(args, 0, names, '') if 'test_no_family_names.py' in ' '.join(map(str, args)) else real(args, *a, **k)
        out = io.StringIO()
        with mock.patch.object(S, 'ROOT', self.root), mock.patch.object(S.subprocess, 'run', run), \
             mock.patch.object(S, 'built_twice', lambda f: []), mock.patch.object(S, 'run_python_tests', lambda f: meanwhile() or []), \
             mock.patch.object(S, 'ask_github', github or self.fail), mock.patch.object(S.time, 'sleep', lambda s: None), \
             mock.patch.object(S, 'ASK_FOR', S.ASK_EVERY * 4), \
             contextlib.redirect_stdout(out):
            code = S.main(list(argv))
        return code, self.g('rev-parse', 'main', at='far'), out.getvalue()

    def test_a_commit_made_during_the_checks_is_not_pushed(self):
        checked = self.commit('two')
        code, far, said = self.ship(lambda: self.commit('three') and None)
        self.assertEqual((code, far), (0, checked))
        self.assertIn('1 newer commit(s)', said)
        self.assertIn('web/three.txt', said)

    def test_a_checked_commit_that_was_replaced_is_refused(self):
        before = self.g('rev-parse', 'main', at='far')
        self.commit('two')
        code, far, said = self.ship(lambda: self.commit('three', '--amend') and None)
        self.assertEqual((code, far), (1, before))
        self.assertIn('run this again', said)

    def test_nothing_changed_meanwhile(self):
        checked = self.commit('two')
        code, far, said = self.ship()
        self.assertEqual((code, far), (0, checked))
        self.assertNotIn('newer', said)
        self.assertNotIn('the tests also saw', said)

    # --- the list of every module's settings: the program that makes it is played by `made` ---------------------------------------
    def settings_list(self, made, code=0):
        f = self.root / 'web' / 'client' / 'module_settings.json'
        f.parent.mkdir(exist_ok=True)
        f.write_text('old', encoding='utf-8')
        (f.parent / 'clock.js').write_text('x', encoding='utf-8')
        sha, real = self.commit('two'), subprocess.run

        def run(args, *a, **k):
            if 'make_module_settings.py' not in ' '.join(map(str, args)):
                return real(args, *a, **k)
            f.write_text(made, encoding='utf-8')
            return subprocess.CompletedProcess(args, code, 'no Chrome found', '')
        with mock.patch.object(S, 'ROOT', self.root), mock.patch.object(S.subprocess, 'run', run):
            return S.settings_list_stale(['web/client/clock.js'], sha), S.settings_list_stale(['web/client/dev/clock_test.html', 'web/server/app.py'], sha)

    def test_a_stale_list_of_settings_stops_it_and_says_what_to_do(self):
        (stop, said), other = self.settings_list('new')
        self.assertTrue(stop)
        self.assertIn('commit it', said)
        self.assertEqual(other, (False, ''))

    def test_a_list_that_is_right_or_cannot_be_made_here_does_not(self):
        self.assertEqual(self.settings_list('old')[0], (False, 'up to date'))

    def test_no_chrome_is_said_and_the_push_goes_on(self):
        stop, said = self.settings_list('old', code=2)[0]
        self.assertFalse(stop)
        self.assertIn('no Chrome found', said)

    # --- --on-github: GitHub is played by a function, and the place pushed to is the same scratch folder -----------------------------
    def on_github(self, answer, **k):
        """`answer(sha, asks)`: what GitHub says about this commit's run at that asking; None for no answer."""
        checked, asks, branches = self.commit('two'), [], []

        def github(path):
            if not path.startswith('actions/runs?'):
                return None
            asks.append(path)
            branches.append(self.g('branch', '--list', 'check/*', at='far'))
            run = answer(checked, len(asks))
            return run and {'workflow_runs': [{'id': 1, 'path': '.github/workflows/web.yml', 'head_branch': f'check/{checked[:12]}',
                                               'head_sha': checked, 'html_url': 'the-run',
                                               'created_at': datetime.datetime.now(datetime.timezone.utc).isoformat(), **run}]}
        code, far, said = self.ship(argv=['--on-github'], github=github, **k)
        self.assertEqual(self.g('branch', '--list', 'check/*', at='far'), '', 'the side branch is taken away')
        return code, far == checked, said, asks, branches

    def test_github_says_yes_and_only_then_is_it_on_main(self):
        code, on_main, said, asks, branches = self.on_github(
            lambda sha, n: {'status': 'completed', 'conclusion': 'success'} if n > 2 else {'status': 'in_progress', 'conclusion': None})
        self.assertEqual((code, on_main, len(asks)), (0, True, 3), said)
        self.assertIn('check/', branches[0])

    def test_what_is_missing_for_a_theme_is_said_and_stops_nothing(self):
        said = ['2 missing, over 15 things', 'Smudge (to be drawn): 2']
        notice = {'annotation_level': 'notice', 'title': S.REPORT_TITLE, 'message': chr(10).join(said)}
        for name, jobs, notes, expected in (
                ('the second part says it', [{'id': 7}, {'id': 8}], {'8': [notice]}, said),
                ('no part says it', [{'id': 7}], {}, []),
                ('GitHub does not answer', None, {}, [])):
            with self.subTest(name), mock.patch.object(
                    S, 'ask_github', lambda path: jobs and {'jobs': jobs} if '/jobs' in path else notes.get(path.split('/')[1])):
                self.assertEqual(S.report_on_github(1), expected)
        checked = self.commit('two')
        with mock.patch.object(S, 'SAID', said):
            code, far, out = self.ship()
        self.assertEqual((code, far), (0, checked))
        self.assertIn(said[1], out)
        self.assertIn(S.REPORT_TITLE, (S.ROOT / '.github' / 'workflows' / 'web.yml').read_text(encoding='utf-8'))

    def test_anything_but_a_yes_stays_off_main(self):
        for name, answer in {
            'failed': lambda sha, n: {'status': 'completed', 'conclusion': 'failure'},
            'cancelled': lambda sha, n: {'status': 'completed', 'conclusion': 'cancelled'},
            'never answers': lambda sha, n: None,
            'never finishes': lambda sha, n: {'status': 'in_progress', 'conclusion': None},
            'another commit': lambda sha, n: {'status': 'completed', 'conclusion': 'success', 'head_sha': 'f' * 40},
            'another workflow': lambda sha, n: {'status': 'completed', 'conclusion': 'success', 'path': '.github/workflows/names.yml'},
            'an earlier run of the same commit': lambda sha, n: {'status': 'completed', 'conclusion': 'success', 'created_at': '2026-12-01T00:00:00Z'},
            'another branch': lambda sha, n: {'status': 'completed', 'conclusion': 'success', 'head_branch': 'main'},
        }.items():
            with self.subTest(name):
                self.setUp()
                code, on_main, said, _, _ = self.on_github(answer)
                self.assertEqual((code, on_main), (1, False), said)

    def test_without_the_private_list_nothing_leaves_this_computer(self):
        code, on_main, said, asks, _ = self.on_github(lambda sha, n: {'status': 'completed', 'conclusion': 'success'}, names='the hashed list')
        self.assertEqual((code, on_main, asks), (1, False, []), said)
        self.assertIn('NIMROD_BLOCKED_NAMES', said)

    def test_a_change_that_fails_here_is_not_made_public(self):
        code, on_main, said, asks, _ = self.on_github(lambda sha, n: {'status': 'completed', 'conclusion': 'success'}, meanwhile=lambda: ['a test'])
        self.assertEqual((code, on_main, asks), (1, False, []), said)


if __name__ == '__main__':
    unittest.main()
