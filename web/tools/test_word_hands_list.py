"""test_word_hands_list.py - word_hands_list.py and the list it wrote (row 2.719).

    py -3.13 -m unittest web/tools/test_word_hands_list.py

Without SCOWL (it is not in the repository) this proves what can be proved from the repository. With it, `word_hands_list.py
--scowl <folder> --check` proves the file is what the tool makes.
"""
import os
import re
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import word_builder_lists as T  # noqa: E402
import word_hands_list as W  # noqa: E402

with open(W.OUT, encoding='utf-8') as f:
    SRC = f.read()
WORDS = SRC[SRC.index('const TEXT = `') + 14:SRC.rindex('`')].split()


class ListTest(unittest.TestCase):
    def test_every_word_fits_and_none_is_a_slur(self):
        self.assertGreater(len(WORDS), 50000)
        self.assertEqual(WORDS, sorted(set(WORDS)))
        self.assertFalse([w for w in WORDS if not re.fullmatch('[a-z]+', w) or not W.fits(w)][:5])
        self.assertFalse([w for w in WORDS if T.kind_of(w) == 'slur'])

    def test_it_only_holds_what_the_other_list_has_not(self):
        self.assertFalse(set(WORDS) & W.accept_words())

    def test_the_words_asked_for(self):
        for w in ('nog', 'cwm', 'eggnogs', 'aalii', 'outbuy'):
            self.assertIn(w, WORDS)

    def test_a_slur_that_is_an_ordinary_word_with_a_capital(self):
        self.assertFalse(W.SLUR_AS_PLAYED & set(WORDS))

    def test_no_short_form_that_is_only_written(self):
        self.assertFalse(W.NEVER_A_WORD & set(WORDS))
        for w in ('mon', 'amu', 'kbar', 'prez', 'cwm'):      # a real word stays, however rare, and so does a short form people say
            self.assertIn(w, set(WORDS) | W.accept_words())

    def test_the_rows_are_as_the_tool_lays_them(self):
        self.assertEqual(SRC[SRC.index('const TEXT = `\n') + 15:SRC.rindex('\n`')], '\n'.join(W.rows_of(WORDS)))

    def test_the_notice_is_in_the_file(self):
        for s in ('Copyright 2000-2018 by Kevin Atkinson', 'this permission notice appear in', 'formally released into the Public Domain'):
            self.assertIn(s, SRC)


if __name__ == '__main__':
    unittest.main()
