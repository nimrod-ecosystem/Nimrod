"""test_word_meanings.py - the meanings word_meanings.py wrote (row 2.730).

    py -3.13 -m unittest web/tools/test_word_meanings.py

Open English WordNet is not in the repository, so this proves what the files themselves can show. With it, `word_meanings.py --oewn
<zip> --check` proves they are what the tool makes.
"""
import glob
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import word_meanings as W  # noqa: E402

WORDS, FORMS = {}, {}
for path in glob.glob(os.path.join(W.OUT, '?.json')):
    with open(path, encoding='utf-8') as f:
        d = json.load(f)
    assert all(w[0] == os.path.basename(path)[0] for k in d.values() for w in k), path
    WORDS.update(d['w'])
    FORMS.update(d['f'])


class MeaningsTest(unittest.TestCase):
    def test_every_form_leads_to_a_meaning_of_its_kind(self):
        self.assertFalse([w for w, of in FORMS.items() if not all(any(s[0] == k for s in WORDS.get(b, [])) for b, k in of)][:5])

    def test_no_more_than_three_or_one_of_each_kind_and_none_empty(self):
        self.assertFalse([w for w, s in WORDS.items() if not 1 <= len(s) <= max(W.PER_WORD, len({x[0] for x in s})) or not all(x[0] in W.KINDS and x[1] for x in s)][:5])

    def test_known_forms(self):
        for form, base in (('ran', 'run'), ('mice', 'mouse'), ('running', 'run'), ('cats', 'cat'), ('better', 'good')):
            self.assertIn(base, [b for b, _ in FORMS[form]])
        self.assertNotIn('bus', FORMS)

    def test_how_many_of_the_games_words_have_one(self):
        words = W.game_words()
        have = sum(1 for w in words if w in WORDS or w in FORMS)
        # 62% on 2026-12-23, and 48% since 2026-12-26, when about 38,500 rarer words came in that were picked by Wiktionary defining them
        # (word_hands_list.py): their meanings are in meanings_wiktionary/, whose own test asks for 95% of all of them. A fall
        # under 46 would mean a list or a source changed without the other being made again.
        self.assertGreater(have / len(words), .46)


if __name__ == '__main__':
    unittest.main()
