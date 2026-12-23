"""test_word_meanings_wiktionary.py - the meanings word_meanings_wiktionary.py wrote (row 2.730).

    py -3.13 -m unittest web/tools/test_word_meanings_wiktionary.py

Wiktionary's own file is 530 MB and not in the repository, so this proves what the files made from it can show. With it,
`word_meanings_wiktionary.py --wiktionary <file> --check` proves they are what the tool makes.
"""
import glob
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import word_meanings as W  # noqa: E402
import word_meanings_wiktionary as K  # noqa: E402

WORDS, FORMS = {}, {}
for path in glob.glob(os.path.join(K.OUT, '?.json')):
    with open(path, encoding='utf-8') as f:
        d = json.load(f)
    assert all(w[0] == os.path.basename(path)[0] for k in d.values() for w in k), path
    WORDS.update(d['w'])
    FORMS.update(d['f'])
HAVE, KNOWN = K.wordnet()


class WiktionaryTest(unittest.TestCase):
    def test_the_licence_is_in_the_folder(self):
        with open(os.path.join(K.OUT, 'LICENSE.txt'), encoding='utf-8') as f:
            text = f.read()
        self.assertIn('CC BY-SA 4.0', text)
        self.assertIn('https://creativecommons.org/licenses/by-sa/4.0/', text)

    def test_only_words_the_other_dictionary_does_not_have(self):
        self.assertFalse(sorted(set(FORMS) & KNOWN)[:5])

    def test_every_form_leads_to_a_meaning_of_its_kind_in_one_of_the_two(self):
        self.assertFalse([w for w, of in FORMS.items() if not all(k in HAVE.get(b, ()) or any(s[0] == k for s in WORDS.get(b, [])) for b, k in of)][:5])

    def test_none_empty_and_no_page_of_them(self):
        self.assertFalse([w for w, s in WORDS.items() if not 1 <= len(s) <= max(W.PER_WORD, len({x[0] for x in s})) or not all(x[1] for x in s)][:5])

    def test_nothing_hateful(self):
        self.assertFalse([w for w, s in WORDS.items() if any(K.hateful(' '.join(x[1:])) for x in s)][:5])

    def test_how_many_of_the_games_words_have_one_now(self):
        words = W.game_words()
        have = sum(1 for w in words if w in KNOWN or w in WORDS or w in FORMS)
        # 97% on 2026-12-23. Under 95 would mean a list or a source changed without this being made again.
        self.assertGreater(have / len(words), .95)

    def test_nothing_of_it_is_in_the_words_we_wrote(self):
        """Share-alike text stays in its folder. Fifty characters in a row the same is a copy, not two people defining a word alike."""
        ours = ''
        for path in glob.glob(os.path.join(W.CLIENT, 'research', 'words__*.json')) + glob.glob(os.path.join(W.CLIENT, 'packs', '*.json')):
            with open(path, encoding='utf-8') as f:
                ours += f.read()
        self.assertFalse([w for w, s in WORDS.items() if any(len(x[1]) >= 50 and x[1][:50] in ours for x in s)][:5])


if __name__ == '__main__':
    unittest.main()
