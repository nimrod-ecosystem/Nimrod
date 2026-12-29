"""python -m unittest, or run this file: the rules of make_module_settings.py, with no browser."""
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import make_module_settings as M

GOOD = '{"about": "x",\n"modules": {\n\n}}\n'


class Rules(unittest.TestCase):
    def test_only_its_own_check_may_fail(self):
        own = f'FAIL  *** {M.OWN_CHECK} *** line 3'
        self.assertEqual(M.problem({'failed': 0, 'fails': [], 'text': ''}, GOOD), '')
        self.assertEqual(M.problem({'failed': 1, 'fails': [own, '4 passed, 1 failed'], 'text': ''}, GOOD), '')
        self.assertIn('every module', M.problem({'failed': 2, 'fails': [own, 'FAIL  every module on Home was read'], 'text': ''}, GOOD))

    def test_a_page_that_never_finished_or_shows_no_list_is_not_used(self):
        self.assertEqual(M.problem({'failed': -1, 'fails': [], 'text': 'never reported'}, GOOD), 'never reported')
        for text in (None, '', {'__error__': 'x'}, GOOD[:-3]):
            self.assertTrue(M.problem({'failed': 0, 'fails': [], 'text': ''}, text))

    def test_written_only_when_different_and_asked(self):
        f = Path(tempfile.mkdtemp()) / 'a.json'
        self.assertTrue(M.keep(GOOD, f, write=False))
        self.assertFalse(f.exists())
        self.assertTrue(M.keep(GOOD, f))
        self.assertEqual(f.read_bytes(), GOOD.encode())
        f.write_bytes(GOOD.replace('\n', '\r\n').encode())
        self.assertFalse(M.keep(GOOD, f))

    def test_the_page_and_ship_name_this(self):
        page = (M.CLIENT / 'dev' / 'ai_settings_list_test.html').read_text(encoding='utf-8')
        self.assertIn(M.OWN_CHECK, page)
        self.assertIn('py -3.13 web/tools/make_module_settings.py', page)


if __name__ == '__main__':
    unittest.main()
