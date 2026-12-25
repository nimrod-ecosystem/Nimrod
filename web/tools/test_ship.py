"""ship.py's checks that need no network: the secret shapes, the secret file names, the sizes, which suites a change
touches.   Run: py -3.13 web/tools/test_ship.py
"""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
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
        d = Path(tempfile.mkdtemp())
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
        old, S.subprocess.run = S.subprocess.run, lambda *a, **k: R(*results.pop(0))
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

    def test_nothing_new_and_nothing_asked_of_a_change_with_no_code(self):
        self.assertEqual(self.run_with([(0, ''), (0, '')]), [])
        self.assertEqual(S.built_twice(['docs/a.md']), [])


if __name__ == '__main__':
    unittest.main()
