"""test_verse_pack.py - verse_pack.py and the pack it wrote (row 2.714). Needs no Bible file: the copies here are made up.

    py -3.13 -m unittest web/tools/test_verse_pack.py
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import verse_pack as V  # noqa: E402


def bible(folder, line, page):
    d = Path(folder)
    (d / 'vpl').mkdir()
    (d / 'html').mkdir()
    (d / 'vpl' / 'engDRA_vpl.txt').write_text(f'JOH 3:16 {line}\n', encoding='utf-8')
    (d / 'html' / 'JHN03.htm').write_text(f'<div class="p"> <span class="verse" id="V16">16&#160;</span>{page}   </div><ul class=\'tnav\'>', encoding='utf-8')
    return d


class Verses(unittest.TestCase):
    def test_a_verse_is_taken_only_when_both_copies_agree(self):
        with mock.patch.object(V, 'PICKS', {'love': 'JOH 3:16'}):
            with tempfile.TemporaryDirectory() as t:
                pack, bad = V.build(bible(t, 'Made-up words, here.', 'Made-up words, here.'))
                self.assertEqual((bad, pack['items'][0]['text']), ([], 'Made-up words, here.'))
            with tempfile.TemporaryDirectory() as t:
                pack, bad = V.build(bible(t, 'Made-up words, here.', 'Made-up words here.'))
                self.assertEqual((len(bad), pack['items']), (1, []))

    def test_psalms_say_the_usual_number(self):
        self.assertEqual(V.reference('PSA 22:1'), 'Psalm 22:1 (Psalm 23 in most Bibles)')
        self.assertEqual(V.reference('PSA 150:6'), 'Psalm 150:6')
        self.assertEqual([V.usual_psalm(*p) for p in [(8, 1), (9, 21), (9, 22), (113, 9), (115, 1), (116, 1), (145, 1), (146, 1), (147, 12), (148, 1)]],
                         [8, 9, 10, 115, 116, 117, 146, 147, 147, 148])

    def test_every_date_and_place_is_on_a_picked_verse(self):
        picked = {c for _, c in V.in_turn(V.PICKS)}
        self.assertEqual(set(V.PLACED) - picked, set())
        have = {it['reference']: it for it in json.loads(V.PACK.read_text(encoding='utf-8'))['items']}
        for code in V.PLACED:
            for k, v in V.placed(code).items():
                self.assertEqual(have[V.reference(code)][k], v)

    def test_the_pack_on_the_site(self):
        items = json.loads(V.PACK.read_text(encoding='utf-8'))['items']
        self.assertEqual([it['reference'] for it in items], [V.reference(c) for _, c in V.in_turn(V.PICKS)])
        self.assertEqual({it['translation'] for it in items}, {V.BIBLE})
        self.assertGreaterEqual(len(items), 366)
        self.assertEqual([it['text'] for it in items if it['text'].endswith(',')], [])


if __name__ == '__main__':
    unittest.main()
