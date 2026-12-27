"""test_fact_places.py - fact_places.py and the places it wrote (row 2.714). Asks no page for anything.

    py -3.13 -m unittest web/tools/test_fact_places.py
"""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fact_places as P  # noqa: E402

WANT = P.picks((P.HERE / 'fact_places.txt').read_text(encoding='utf-8'))
FACTS = {it['id']: it for f in P.PACKS.glob('facts__*.json') for it in json.loads(f.read_text(encoding='utf-8'))['items'] if 'id' in it}


class Places(unittest.TestCase):
    def test_a_line_is_read_and_a_fact_twice_stops_the_run(self):
        self.assertEqual(P.picks('# a\na__1|Rome, Italy|Rome\nb__2|X|Y|one;two|https://e.org'),
                         {'facts__a__1': ('Rome, Italy', 'Rome', ['Rome'], []), 'facts__b__2': ('X', 'Y', ['one', 'two'], ['https://e.org'])})
        with self.assertRaises(ValueError):
            P.picks('a|b|c\na|b|c')

    def test_only_a_whole_word_counts_and_a_script_is_not_words(self):
        self.assertEqual(P.found(['Run'], 'Running a Runway'), '')
        self.assertTrue(P.found(['No', 'Run'], 'an island called Run.'))
        self.assertEqual(P.plain('<p>In <b>Rome</b></p><script>Paris</script>').strip(), 'In Rome')

    def test_every_place_in_the_list_is_on_its_fact_with_the_page_that_says_so(self):
        for fid, (name, _, _, more) in WANT.items():
            at = FACTS[fid].get('place')
            self.assertTrue(at, fid)
            self.assertEqual((at['name'], at['known']), (name, 'record'))
            self.assertIn(at['source'], [s['url'] for s in FACTS[fid]['sources']] + more)


if __name__ == '__main__':
    unittest.main()
