"""apply_dates.py: only approved, confirmed dates are written; never over a date; the credit comes with it; a pack's
formatting is kept, or the pack is refused.   Run: py -3.13 web/tools/test_apply_dates.py
"""
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import apply_dates as A  # noqa: E402

SRC = {'title': 'Mona Lisa', 'publisher': 'Wikipedia (Simple English), read through Kiwix', 'licence': 'CC BY-SA 4.0',
       'url': 'https://simple.wikipedia.org/wiki/Mona_Lisa', 'passage': 'On August 21, 1911, the Mona Lisa was stolen.'}
W = {'from': '1911', 'to': '1911', 'precision': 'year', 'about': False}


class ApplyTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix='nimrod_dates_'))
        self.pack = self.dir / 'facts__art.json'
        items = [{'id': 'a1', 'kind': 'fact', 'text': 'The Mona Lisa was stolen.', 'sources': []},
                 {'id': 'a2', 'kind': 'fact', 'text': 'Already dated.', 'when': {'from': '1500', 'to': '1500', 'precision': 'year', 'about': True}},
                 {'id': 'a3', 'kind': 'fact', 'text': 'Held one.'}]
        self.pack.write_text(json.dumps({'schema': 'nimrod.research.v1', 'items': items}, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
        self.results = [{'id': 'a1', 'status': 'confirmed', 'when': W, 'source': SRC},
                        {'id': 'a2', 'status': 'confirmed', 'when': W, 'source': SRC},
                        {'id': 'a3', 'status': 'held', 'when': W, 'source': SRC},
                        {'id': 'a4', 'status': 'confirmed', 'when': {'from': 'soon'}, 'source': SRC}]

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def items(self):
        return {it['id']: it for it in json.loads(self.pack.read_text(encoding='utf-8'))['items']}

    def test_only_approved_confirmed_dates_with_their_credit(self):
        p = A.plan(self.results, {'a1', 'a3', 'a4', 'zz'}, self.dir)
        reasons = dict(p['skipped'])
        self.assertIn('not confirmed', reasons['a3'])
        self.assertIn('schema', reasons['a4'])
        self.assertIn('not in the results', reasons['zz'])
        A.apply(p['todo'], write=True)
        it = self.items()
        self.assertEqual(it['a1']['when'], W)
        self.assertEqual(it['a1']['sources'], [{k: SRC[k] for k in ('url', 'title', 'publisher', 'licence')}])
        self.assertNotIn('when', it['a3'])

    def test_not_approved_is_not_written_and_a_date_is_never_replaced(self):
        A.apply(A.plan(self.results, {'a2'}, self.dir)['todo'], write=True)
        it = self.items()
        self.assertEqual(it['a2']['when']['from'], '1500')
        self.assertNotIn('when', it['a1'])

    def test_without_write_nothing_changes(self):
        before = self.pack.read_text(encoding='utf-8')
        A.apply(A.plan(self.results, {'a1'}, self.dir)['todo'], write=False)
        self.assertEqual(self.pack.read_text(encoding='utf-8'), before)

    def test_a_pack_whose_shape_cannot_be_kept_is_refused(self):
        self.pack.write_text('{"schema": "nimrod.research.v1",   "items": [{"id": "a1", "kind": "fact", "text": "x"}]}\n', encoding='utf-8')
        before = self.pack.read_text(encoding='utf-8')
        lines = A.apply(A.plan(self.results, {'a1'}, self.dir)['todo'], write=True)
        self.assertTrue(any('REFUSED' in l for l in lines))
        self.assertEqual(self.pack.read_text(encoding='utf-8'), before)

    def test_no_ids_no_writing(self):
        self.assertEqual(A.approved_ids(None, None), set())
        self.assertEqual(A.main([str(self.pack)]), 1)


if __name__ == '__main__':
    unittest.main()
