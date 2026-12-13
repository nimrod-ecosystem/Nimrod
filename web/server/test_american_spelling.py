"""American spelling in the lessons (Mike, 2026-10-13: American English everywhere). web/tools/american_spelling.py
lists and fixes; this fails when a class carries a British spelling, so a new one is caught before it ships.

Run: py -3.13 web/server/test_american_spelling.py
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import american_spelling as spell  # noqa: E402


class AmericanSpelling(unittest.TestCase):
    def test_no_british_spelling_left_in_any_class(self):
        hits = spell.scan()
        self.assertEqual(hits, [], '\n'.join(f'{f} {field}' for f, field, _, _ in hits[:20])
                         + '\nFix with: py -3.13 web/tools/american_spelling.py --fix')

    def test_words_change_the_right_way(self):
        for before, after in [('The colours were centred.', 'The colors were centered.'),
                              ('travelled, labelled, modelling', 'traveled, labeled, modeling'),
                              ('BEHAVIOUR and Behaviour', 'BEHAVIOR and Behavior'), ('manoeuvred', 'maneuvered')]:
            self.assertEqual(spell.fix_text(before), after)

    def test_words_a_stem_would_break_are_kept(self):
        for word in ('organisms', 'totally', 'programmed', 'programmer', 'analyses', 'magnetism', 'characteristics',
                     'realistic', 'criticism', 'greyhound', 'specialist', 'emphasis', 'hypothesis', 'dialogue'):
            self.assertEqual(spell.fix_text(word), word)

    def test_names_keep_their_own_spelling(self):
        for name in ('the Hadley Centre', 'the Labour movement', 'Encyclopaedia Iranica', 'Pell Harbour'):
            self.assertEqual(spell.fix_text(name), name)

    def test_a_sources_publisher_title_and_link_are_never_read(self):
        found = []
        spell._walk({'sources': [{'publisher': 'Centre for Colour', 'title': 'Behaviour'}], 'notes': {'links': ['colour']},
                     'text': 'colour'}, [], found)
        self.assertEqual([f[0] for f in found], ['text'])


if __name__ == '__main__':
    r = unittest.main(exit=False, verbosity=0).result
    bad = len(r.failures) + len(r.errors)
    print(f'{"ALL PASS" if not bad else "FAILED"}: {r.testsRun - bad} passed, {bad} failed')
    sys.exit(1 if bad else 0)
