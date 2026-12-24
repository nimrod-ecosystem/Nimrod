"""test_crossword_clues.py - the clues crossword_clues.py wrote (row 2.745).

    py -3.13 -m unittest web/tools/test_crossword_clues.py

SCOWL is not in the repository, so this proves what the files themselves can show. With it, `crossword_clues.py --scowl <folder>
--check` proves they are what the tool makes.
"""
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import crossword_clues as C  # noqa: E402

FILES = {}
for k in C.LEVELS:
    with open(os.path.join(C.OUT, k + '.json'), encoding='utf-8') as f:
        FILES[k] = json.load(f)
ALL = [(w, c) for d in FILES.values() for w, c in d.items()]


class CluesTest(unittest.TestCase):
    def test_no_clue_gives_its_answer_away(self):
        self.assertEqual([x for x in ALL if C.gives_away(x[1], x[0])][:5], [])

    def test_what_giving_away_means(self):
        for word, clue in (('blacken', 'Make or become black'), ('bedroom', 'A room used for sleeping'), ('duteous', 'Obedient out of a sense of duty')):
            self.assertTrue(C.gives_away(clue, word), word)
        self.assertFalse(C.gives_away('A small nail', 'brad'))

    def test_every_clue_can_be_printed_large(self):
        self.assertEqual([x for x in ALL if not C.CLUE_MIN <= len(x[1]) <= C.CLUE_MAX or not 3 <= len(x[0]) <= C.LONGEST][:5], [])

    def test_no_slur_or_rude_word_in_either(self):
        self.assertEqual([x for x in ALL if C.T.kind_of(x[0]) or any(C.T.kind_of(y) for y in x[1].lower().split())][:5], [])

    def test_a_word_is_at_one_level(self):
        self.assertEqual(len(ALL), len({w for w, _ in ALL}))

    def test_a_common_word_is_hard_by_its_other_meaning(self):
        level, clue = C.place(20, [1, 2, 3], ['The usual one', 'Another', 'The one nobody thinks of'])
        self.assertEqual((level, clue), ('hard', 'The one nobody thinks of'))
        self.assertEqual(C.place(35, [1], ['Its only one'])[0], 'medium')
        self.assertEqual(C.place(60, [1, 2, 3], ['A', 'B'])[0], 'expert')


if __name__ == '__main__':
    unittest.main()
