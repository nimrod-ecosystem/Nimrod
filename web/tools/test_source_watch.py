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

    def test_a_number_written_another_way_is_there(self):
        for n, text, page in (('1970', 'dug up in the 1970s', 'excavated from 1972 to 1974'), ('1200', 'a city of the 1200s', 'in the 13th century'), ('1.2', '1.2 million', 'over 1,2 million'),
                              ('73', '73 dollars and 5 cents a month', 'paid her $73.05.'), ('4,600', 'is about 4,600 feet', '1,400 metres (4,593 ft)'), ('140,000', 'more than 140,000 men', 'used 146,000')):
            self.assertTrue(sw.another_way(n, text, page), n)
        for n, text, page in (('1970', 'dug up in the 1970s', 'excavated in 1981'), ('1970', 'dug up in 1970', 'dug up in 1972'), ('1200', 'a city of the 1200s', 'the 12th century'),
                              ('4,600', 'is 4,600 feet', '4,593 ft'), ('140,000', 'more than 140,000 men', 'used 190,000'), ('2016', 'so in 2016 a man', 'in 2017')):
            self.assertFalse(sw.another_way(n, text, page), n)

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
    def setUp(self):
        self.d = tempfile.TemporaryDirectory()
        self.addCleanup(self.d.cleanup)
        self.items = [{'id': f'f{n}', 'kind': 'fact', 'text': f'x{n}', 'urls': ['https://a.example.org/']} for n in range(12)]

    def go(self, where, share=((0, 1), 1), why='', found=(), online=True, today='2026-12-31', items=None):
        out = Path(self.d.name, where)
        out.mkdir(exist_ok=True)
        return sw.one(self.items if items is None else items, out, share, lambda: why, lambda i: {'id': i['id'], 'found': list(found), 'second': []}, lambda: online, today)

    def ids(self, *where):
        return [json.loads(x)['id'] for w in where for x in Path(self.d.name, w, 'found.jsonl').read_text(encoding='utf-8').splitlines()]

    def test_two_computers_share_them_and_a_new_fact_moves_none(self):
        for _ in range(12):
            self.go('a', ((0, 3), 4)), self.go('b', ((3, 4), 4))
        self.assertEqual(sorted(self.ids('a', 'b')), sorted(i['id'] for i in self.items))
        self.assertEqual(self.go('a', ((0, 3), 4)), 'nothing to do yet')
        before = [sw.mine(i, ((0, 3), 4)) for i in self.items]
        self.assertEqual(before, [sw.mine(i, ((0, 3), 4)) for i in [{'id': 'new'}, *self.items]][1:])

    def test_new_and_changed_ones_first_then_round_again(self):
        for _ in self.items:
            self.go('a')
        self.items[5]['text'] = 'said better'
        self.go('a', items=[{'id': 'new', 'kind': 'fact', 'text': 'n', 'urls': []}, *self.items])
        self.go('a')
        self.assertEqual(self.ids('a')[-2:], ['new', 'f5'])
        self.assertEqual(self.go('a', today='2027-01-20'), 'nothing to do yet')
        self.assertIn('f0', self.go('a', today='2027-01-30'))

    def test_a_busy_computer_and_a_lost_connection_write_nothing(self):
        shut = [['could-not-read', 'https://a.example.org/']]
        self.assertIn('hot', self.go('a', why='hot'))
        self.assertIn('no internet', self.go('a', found=shut, online=False))
        self.assertFalse(Path(self.d.name, 'a', 'found.jsonl').exists())
        self.go('a', found=shut, items=self.items[:1])
        self.assertIn('f0', self.go('a', items=self.items[:1], today='2027-01-07'))       # sooner than the others

    def test_the_list_is_made_again_after_a_day_and_kept_when_it_cannot_be(self):
        p = Path(self.d.name, 'items.json')
        self.assertEqual(sw.refresh(p, 'x', lambda u: self.items), self.items)
        day = p.stat().st_mtime + sw.FRESH
        self.assertEqual(sw.refresh(p, 'x', lambda u: [], now=lambda: day - 9), self.items)
        self.assertEqual(sw.refresh(p, 'x', lambda u: self.items[:2], now=lambda: day + 9), self.items[:2])

        def gone(u):
            raise OSError('no')
        self.assertEqual(sw.refresh(p, 'x', gone, now=lambda: day * 2), self.items[:2])

    def test_newest_first_and_the_report_forgets_what_a_changed_fact_said(self):
        p = lambda i, on, n: {'id': i, 'text': i, 'written': {'on': on}, 'sources': [{'url': f'https://{k}.example.org'} for k in range(n)]}      # noqa: E731
        items = sw.pack([{'items': [p('old', '2026-11-06', 1), p('two', '2026-12-28', 2), p('one', '2026-12-28', 1)]}])
        self.assertEqual([i['id'] for i in items], ['one', 'two', 'old'])
        f = Path(self.d.name, 'f.jsonl')
        f.write_text('\n'.join(json.dumps({'id': i['id'], 'found': [['dead', 'https://gone.example.org']], 'second': [], 'on': '2026-12-31', 'stamp': s})
                               for i, s in ((items[0], sw.stamp(items[0])), (items[1], 'other'))), encoding='utf-8')
        said = sw.report([f, Path(self.d.name, 'none')], items)
        self.assertIn('1 of 3 facts', said)
        self.assertIn('`one`', said)
        self.assertNotIn('`two`', said)


if __name__ == '__main__':
    unittest.main()
