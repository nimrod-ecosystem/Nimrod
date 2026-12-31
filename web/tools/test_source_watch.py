"""test_source_watch.py - no network: the pages are made up."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import source_watch as sw     # noqa: E402

FACT = 'The bridge opened in 1883 after fourteen seasons of building, and measured 1,595 feet.'
WIKI = ('<p>The bridge opened in 1883<sup><a href="#cite_note-a-1">[1]</a></sup> and spans 1,595 feet<a href="/wiki/B#cite_note-b-2">[2]</a>.</p>'
        '<li id="cite_note-a-1"><a rel="nofollow" class="external text" href="https://news.example.org/bridge?a=1&amp;b=2">x</a></li>'
        '<li id="cite_note-b-2"><a class="external text" href="http://192.168.0.1/x">y</a></li>')
GOOD = 'bridge opened 1883 fourteen seasons building measured 1595 feet'


class Look(unittest.TestCase):
    def item(self, *urls, kind='fact', text=FACT):
        return {'id': 'f1', 'kind': kind, 'text': text, 'urls': list(urls)}

    def test_wikipedia_leads_to_what_it_cites_and_never_into_a_house(self):
        asked = []
        got = sw.look(self.item('https://en.wikipedia.org/wiki/B'), lambda u: asked.append(u) or ('ok', GOOD), lambda u: WIKI)
        self.assertEqual(got, {'id': 'f1', 'found': [], 'second': ['https://news.example.org/bridge?a=1&b=2']})
        self.assertNotIn('http://192.168.0.1/x', asked)

    def test_another_source_leads_to_wikipedia_and_a_page_without_the_numbers_is_no_second(self):
        found = json.dumps({'query': {'search': [{'title': 'The Bridge'}]}})
        self.assertEqual(sw.look(self.item('https://a.example.org/x'), lambda u: ('ok', GOOD), lambda u: found)['second'], ['https://en.wikipedia.org/wiki/The_Bridge'])
        self.assertEqual(sw.look(self.item('https://a.example.org/x'), lambda u: ('ok', GOOD if 'a.ex' in u else 'the bridge 1883'), lambda u: found)['second'], [])

    def test_the_words_must_be_beside_the_number(self):
        far = 'bridge opened seasons building measured feet ' + 'and so on ' * 100
        self.assertFalse(sw.says_it(FACT, far + '1883 1595'))
        self.assertTrue(sw.says_it(FACT, far + GOOD))

    def test_what_is_wrong_with_the_sources_it_has(self):
        two = ('https://a.example.org/x', 'https://b.example.org/y')
        look = lambda pages, **k: sw.look(self.item(*two, **k), lambda u: pages[u], None)['found']      # noqa: E731
        self.assertEqual(look({two[0]: ('dead', ''), two[1]: ('unread', '')}), [['dead', two[0]], ['could-not-read', two[1]]])
        self.assertEqual(look({u: ('ok', 'opened in 1883') for u in two}), [['not-on-page', '1,595']])
        self.assertEqual(look({u: ('ok', 'He said: "Be kind -- always"') for u in two}, kind='quote', text='Be kind, always.'), [])
        self.assertEqual(look({u: ('ok', 'nothing') for u in two}, kind='quote', text='Be kind, always.'), [['not-on-page', 'the quoted words']])

    def test_a_search_that_fails_is_not_the_end(self):
        def gone(u):
            raise OSError
        self.assertEqual(sw.look(self.item('https://a.example.org/x'), lambda u: ('ok', GOOD), gone)['second'], [])


class Room(unittest.TestCase):
    def why(self, mb=2000, idle=80, temp=45, power='0x50000'):
        stats = iter([f'cpu 0 0 0 0 0 0 0 0\n', f'cpu {100 - idle} 0 0 {idle} 0 0 0 0\n'])
        read = lambda p: next(stats) if 'stat' in p else f'MemAvailable: {mb * 1024} kB' if 'mem' in p else str(temp * 1000)      # noqa: E731
        return sw.busy(read, lambda s: None, lambda *a, **k: type('R', (), {'stdout': f'throttled={power}\n'}))

    def test_it_gives_way(self):
        self.assertEqual(self.why(), '')                         # short of power once, long ago
        for want, k in (('memory', {'mb': 800}), ('processor', {'idle': 20}), ('hot', {'temp': 75}), ('short of power', {'power': '0x50005'})):
            self.assertIn(want, self.why(**k))


class One(unittest.TestCase):
    def test_each_its_own_part_once_and_then_it_is_finished(self):
        with tempfile.TemporaryDirectory() as d:
            items = [{'id': f'f{n}', 'kind': 'fact', 'text': 'x', 'urls': []} for n in range(8)]
            a, b = Path(d, 'a'), Path(d, 'b')
            a.mkdir(), b.mkdir()
            self.assertIn('not now', sw.one(items, a, ((0, 3), 4), lambda: 'hot'))
            for _ in range(6):
                sw.one(items, a, ((0, 3), 4), lambda: '')
            self.assertEqual(sw.one(items, a, ((0, 3), 4), lambda: ''), 'finished')
            for _ in range(2):
                sw.one(items, b, ((3, 4), 4), lambda: '')
            ids = [json.loads(x)['id'] for f in (a, b) for x in (f / 'found.jsonl').read_text().splitlines()]
            self.assertEqual(sorted(ids), [f'f{n}' for n in range(8)])
            self.assertTrue((a / 'finished').exists())
            self.assertIn('8 facts looked at', sw.report([a / 'found.jsonl', b / 'found.jsonl']))


if __name__ == '__main__':
    unittest.main()
