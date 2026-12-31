"""test_proverb_pack.py - proverb_pack.py and the pack it wrote (row 2.907). Needs none of the source books: the text here is made up.

    py -3.13 -m unittest web/tools/test_proverb_pack.py
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import proverb_pack as P  # noqa: E402
import research_check as C  # noqa: E402

HAVE = json.loads(P.PACK.read_text(encoding='utf-8'))
ITEMS = HAVE['items']


class Proverbs(unittest.TestCase):
    def test_only_the_marks_of_the_scan_are_mended(self):
        self.assertEqual(P.tidy('a house ; but suffi- cient'), 'A house; but sufficient.')
        self.assertEqual(P.tidy('The calabash- tree grew.', 'calabash-tree'), 'The calabash-tree grew.')
        self.assertEqual(P.tidy('Bardeaux[8] tout.'), 'Bardeaux tout.')
        self.assertEqual(P.tidy('A well-made door is shut!'), 'A well-made door is shut!')

    def test_a_saying_that_is_not_in_its_book_stops_the_run(self):
        b = {**P.WELSH, 'file': 'made_up.txt'}
        with tempfile.TemporaryDirectory() as d, mock.patch.object(P, 'LINES', [(b, 'Here is one', 'one.', {}), (b, 'Not here', 'here.', {})]):
            Path(d, 'made_up.txt').write_text('5. Here is one. 6. Another.', encoding='utf-8')
            pack, bad = P.build(Path(d))
        self.assertEqual([it['text'] for it in pack['items']], ['Here is one.'])
        self.assertEqual(len(bad), 1)

    def test_every_line_is_in_the_pack_and_says_whose_and_who_wrote_it_down(self):
        self.assertEqual(len(ITEMS), len(P.LINES))
        for it, (book, _, _, own) in zip(ITEMS, P.LINES):
            means = {'en': own['means']} if own.get('plain') else own.get('means')
            self.assertEqual((it['people'], it['note'], it.get('means')), (book['people'], book['told'], means))
            self.assertTrue(it['when']['source'] and it['sources'][0]['url'])

    def test_a_saying_in_a_dialect_has_plain_english_and_a_sourced_meaning(self):
        theirs = [it for it in ITEMS if it['people'] in P.DIALECT]
        self.assertGreater(len(theirs), 3)
        for it in theirs:
            self.assertTrue(it['plain']['en'] and it['means']['en'] and it['means_source']['url'], it['id'])
        b = {**P.SCOTS, 'file': 'made_up.txt'}
        with tempfile.TemporaryDirectory() as d, mock.patch.object(P, 'LINES', [(b, 'As lang', 'auld.', {})]):
            Path(d, 'made_up.txt').write_text('As lang as it is auld.', encoding='utf-8')
            self.assertEqual(len(P.build(Path(d))[1]), 1)
        with tempfile.TemporaryDirectory() as d:
            one = {**theirs[0], 'means_source': {}}
            Path(d, 'p.json').write_text(json.dumps({**HAVE, 'items': [one]}), encoding='utf-8')
            self.assertTrue(any('no source' in e for e in C.check_packs([Path(d, 'p.json')])['p.json']['errors']))

    def test_the_pack_is_a_good_one_and_the_site_reads_it(self):
        self.assertEqual(C.validate(HAVE, C.load_schema(), C.load_schema()), [])
        self.assertEqual(C.check_packs([P.PACK])[P.PACK.name]['errors'], [])
        self.assertIn(P.PACK.name, json.loads((P.PACK.parent / 'index.json').read_text(encoding='utf-8'))['packs'])


if __name__ == '__main__':
    unittest.main()
