"""test_word_origins_wiktionary.py - where the words came from, as word_origins_wiktionary.py wrote it (row 2.907).

    py -3.13 -m unittest web/tools/test_word_origins_wiktionary.py

Wiktionary's own file is 530 MB and not in the repository. With it, `word_origins_wiktionary.py --wiktionary <file> --check` proves the file
is what the tool makes; this proves what the file and the tool can show without it.
"""
import glob
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import word_meanings as W  # noqa: E402
import word_origins_wiktionary as O  # noqa: E402

with open(O.OUT, encoding='utf-8') as f:
    WORDS = json.load(f)['words']
EACH = [(w, k, it) for w, kinds in WORDS.items() for k, it in kinds.items()]


class OriginsTest(unittest.TestCase):
    def test_the_licence_is_in_the_folder(self):
        with open(os.path.join(os.path.dirname(O.OUT), 'LICENSE.txt'), encoding='utf-8') as f:
            self.assertIn('https://creativecommons.org/licenses/by-sa/4.0/', f.read())

    def test_only_words_we_have_and_none_empty(self):
        ours = O.our_words()
        self.assertFalse([(w, k) for w, k, it in EACH if k not in ours.get(w, ()) or not (it.get('from') or it.get('when'))])

    def test_short_and_written_down(self):
        self.assertFalse([w for w, _, it in EACH if len(it.get('from', '')) > O.LONG or '*' in it.get('from', '') or it.get('from', '').count('(') != it.get('from', '').count(')')])

    def test_every_date_is_one_a_person_read(self):
        self.assertEqual({w for w, _, it in EACH if 'when' in it}, set(O.DATES))
        self.assertFalse([w for w, _, it in EACH if 'when' in it and it['when'] != O.DATES[w][1]])

    def test_nothing_of_it_is_in_the_words_we_wrote(self):
        ours = ''
        for path in glob.glob(os.path.join(W.CLIENT, 'research', 'words__*.json')) + glob.glob(os.path.join(W.CLIENT, 'packs', '*.json')):
            with open(path, encoding='utf-8') as f:
                ours += f.read()
        self.assertFalse([w for w, _, it in EACH if len(it.get('from', '')) >= 50 and it['from'][:50] in ours])

    def test_shortening(self):
        for text, word, want in [
            ('From Middle English pilwe, from Old English pyle, pylu (“pillow”), from Proto-West Germanic *pulwī (“pillow”), from Latin pulvīnus.', 'pillow',
             'Middle English pilwe, from Old English pyle, pylu (“pillow”)'),
            ('From Ancient Greek πρᾶγμα (prâgma, “a thing done”). More here.', 'x', 'Ancient Greek prâgma (“a thing done”)'),
            ('Etymology tree\nOld English bridd\nEnglish bird\nFrom Middle English brid.', 'bird', 'Middle English brid'),
            ('From Proto-Germanic *x.', 'x', ''),
            ('From Middle English efd, had, hed, heed, hevd, from Old English hēafod.', 'head', 'Middle English had, hed, from Old English hēafod')]:
            self.assertEqual(O.short(text, word), want)


if __name__ == '__main__':
    unittest.main()
