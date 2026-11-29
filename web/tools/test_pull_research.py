"""pull_research.py: merged by id, nothing disappears from a screen, the commit taken is recorded.
Run from the repo root:  py -3.13 -m unittest web.tools.test_pull_research -v   (or run this file)
"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pull_research as P  # noqa: E402


def pack(*ids, **kw):
    return {'schema': 'nimrod.research.v1', 'items': [{'id': i, 'kind': 'fact', 'text': i, **kw} for i in ids]}


class Pull(unittest.TestCase):
    def test_merged_by_id(self):
        out, n = P.merged(pack('a', 'b'), pack('b', 'c', licence='CC BY-SA 4.0'))
        self.assertEqual([it['id'] for it in out['items']], ['a', 'b', 'c'])
        self.assertEqual(n, {'replaced': 1, 'added': 1, 'kept': 1})
        self.assertEqual(out['items'][1]['licence'], 'CC BY-SA 4.0')
        self.assertNotIn('licence', out['items'][0])

    def test_a_new_pack_is_taken_whole(self):
        out, n = P.merged(None, pack('x'))
        self.assertEqual((len(out['items']), n['added']), (1, 1))

    def test_pull_writes_and_records_the_commit(self):
        root = Path(tempfile.mkdtemp())
        repo, site = root / 'r', root / 's'
        (repo / 'packs').mkdir(parents=True)
        site.mkdir()
        (repo / 'packs' / 'facts__t.json').write_text(json.dumps(pack('b', 'c')), encoding='utf-8')
        (site / 'facts__t.json').write_text(json.dumps(pack('a', 'b')), encoding='utf-8')
        (site / 'index.json').write_text(json.dumps({'schema': 'nimrod.research.index.v1', 'packs': ['facts__t.json']}), encoding='utf-8')
        g = lambda *a: subprocess.run(['git', '-C', str(repo), *a], capture_output=True, text=True, check=True)
        g('init', '-q'); g('add', '-A')
        g('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 't')
        sha = g('rev-parse', 'HEAD').stdout.strip()
        P.pull(repo, site, write=False)
        self.assertEqual(len(json.loads((site / 'facts__t.json').read_text())['items']), 2)   # a dry run writes nothing
        P.pull(repo, site, write=True)
        self.assertEqual([i['id'] for i in json.loads((site / 'facts__t.json').read_text())['items']], ['a', 'b', 'c'])
        self.assertEqual(json.loads((site / 'index.json').read_text())['research_commit'], sha)
        (repo / 'packs' / 'facts__t.json').write_text('{}', encoding='utf-8')
        with self.assertRaises(SystemExit):
            P.pull(repo, site)


if __name__ == '__main__':
    unittest.main()
