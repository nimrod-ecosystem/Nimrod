"""test_verse_world.py - verse_world.py and the pack it wrote (row 2.714). Needs none of the source books: the text here is made up.

    py -3.13 -m unittest web/tools/test_verse_world.py
"""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import research_check as C  # noqa: E402
import verse_pack as V  # noqa: E402
import verse_world as W  # noqa: E402

HAVE = json.loads(W.ALL.read_text(encoding='utf-8'))['items']


class World(unittest.TestCase):
    def test_a_line_is_what_the_book_says_between_two_places(self):
        self.assertEqual(W.cut('One. Two is made up here. Three.', 'Two is', 'here.'), 'Two is made up here.')
        self.assertEqual(W.cut('Be kind. And in the introduction: Be kind.', 'Be', 'kind.'), 'Be kind.')

    def test_a_line_that_is_not_there_or_has_two_wordings_stops_the_run(self):
        for text in ('Nothing like it.', 'Two is made up here.  Two is another thing here.', 'Two is ' + 'x' * 1000 + ' here.'):
            with self.assertRaises(ValueError):
                W.cut(text, 'Two is', 'here.')

    def test_the_pack_has_every_line_and_nothing_checked_that_was_not(self):
        self.assertEqual([it['reference'] for it in HAVE], [ln[1] for ln in W.LINES])
        for it in HAVE:
            self.assertEqual(it['status'], 'verified' if it['reference'] in W.CHECKED else 'unverified')
            self.assertTrue(it['tradition'] and it['areas'] and it['sources'][0]['url'])

    def test_the_site_has_the_checked_ones_and_offers_every_tradition(self):
        ready = [it for it in HAVE if it['status'] == 'verified']
        self.assertEqual(json.loads(W.PACK.read_text(encoding='utf-8'))['items'] if W.PACK.exists() else [], ready)
        hub = (W.PACK.parents[1] / 'history_hub.js').read_text(encoding='utf-8')
        self.assertEqual([t for t in {it['tradition'] for it in HAVE} if f"'{t}'" not in hub], [])
        self.assertEqual(C.validate(json.loads(W.ALL.read_text(encoding='utf-8')), C.load_schema(), C.load_schema()), [])

    def test_a_later_moment_is_on_a_verse_that_is_here(self):
        verses = {it['reference'] for it in HAVE} | {V.reference(c) for _, c in V.in_turn(V.PICKS)}
        self.assertEqual(set(W.LATER) - verses, set())

    def test_every_later_moment_is_in_the_packs(self):
        bible = json.loads(V.PACK.read_text(encoding='utf-8'))['items']
        for it in HAVE + bible:
            self.assertEqual(it.get('later'), W.later(it['reference']).get('later'))


if __name__ == '__main__':
    unittest.main()
