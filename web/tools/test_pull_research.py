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
        self.assertEqual(n, {'matched': 1, 'added': 1, 'kept': 1, 'clashes': []})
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

    # 2026-12-29: one run took 247 places and 126 dates off the site's copy, because an item in both was swapped whole.
    def test_what_only_the_site_has_stays_and_a_correction_still_arrives(self):
        base = {'id': 'a', 'text': 'old', 'no_date': 'not known', 'sources': [{'url': 'u1'}]}
        site = {'id': 'a', 'text': 'old', 'when': {'from': '1900'}, 'place': {'lat': 1}, 'sources': [{'url': 'u1'}, {'url': 'u2'}]}
        repo = {**base, 'text': 'mended', 'licence': 'CC0'}
        out, clash = P.merged_item(site, repo, base)
        self.assertEqual(out, {**site, 'text': 'mended', 'licence': 'CC0'})      # and `no_date`, taken out on the site, stays out
        self.assertEqual(clash, [])
        out, _ = P.merged_item(site, repo, None)                                 # with no last time, what only the site has still stays
        self.assertEqual((out['when'], out['place']), (site['when'], site['place']))

    def test_losses_sees_an_item_a_field_and_a_source(self):
        site = {'items': [{'id': 'a'}, {'id': 'b', 'place': 1}, {'id': 'c', 'sources': [{'url': 'u1', 'title': 'x'}, {'url': 'u2'}]}]}
        now = {'items': [{'id': 'b'}, {'id': 'c', 'sources': [{'url': 'u1', 'title': 'a better title'}]}]}
        self.assertEqual(P.losses(site, now), ['a: the whole item', 'b: place', 'c: an entry of sources'])
        self.assertEqual(P.losses(site, site), [])

    def _repo(self, first):
        root = Path(tempfile.mkdtemp())
        repo, site = root / 'r', root / 's'
        (repo / 'packs').mkdir(parents=True)
        site.mkdir()

        def commit(items):
            (repo / 'packs' / 'facts__t.json').write_text(json.dumps({'items': items}), encoding='utf-8')
            for a in (['init', '-q'], ['add', '-A'], ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c',
                      'core.hooksPath=/dev/null', 'commit', '-qm', 't']):
                subprocess.run(['git', '-C', str(repo), *a], capture_output=True, text=True, check=True)
            return P.commit_of(repo)

        def on_site(items, sha):
            (site / 'facts__t.json').write_text(json.dumps({'items': items}), encoding='utf-8')
            (site / 'index.json').write_text(json.dumps({'packs': ['facts__t.json'], 'research_commit': sha}), encoding='utf-8')
        return repo, site, commit, on_site, commit(first)

    def _stops(self, repo, site, word):
        before = {p.name: p.read_bytes() for p in site.iterdir()}
        with self.assertRaises(SystemExit) as e:
            P.pull(repo, site, write=True)
        self.assertIn('nothing written', str(e.exception))
        self.assertIn(word, str(e.exception))
        self.assertEqual({p.name: p.read_bytes() for p in site.iterdir()}, before)

    def test_a_run_that_would_remove_something_stops_and_writes_nothing(self):
        two = [{'url': 'u1'}, {'url': 'u2'}]
        repo, site, commit, on_site, sha = self._repo([{'id': 'a', 'sources': two}])
        on_site([{'id': 'a', 'sources': two}], sha)
        commit([{'id': 'a', 'sources': two[:1]}])
        self._stops(repo, site, 'a: an entry of sources')
        P.pull(repo, site, write=True, take=True)                                # said out loud, it is taken
        self.assertEqual(json.loads((site / 'facts__t.json').read_text())['items'][0]['sources'], two[:1])

    def test_both_changed_the_same_field_stops_and_names_it(self):
        repo, site, commit, on_site, sha = self._repo([{'id': 'a', 'text': 'one'}])
        on_site([{'id': 'a', 'text': 'the site'}], sha)
        commit([{'id': 'a', 'text': 'the research'}])
        self._stops(repo, site, 'a: text')

    def test_an_older_copy_of_the_research_repo_is_refused(self):
        repo, site, commit, on_site, _ = self._repo([{'id': 'a'}])
        newer = commit([{'id': 'a', 'text': 'new'}])
        on_site([{'id': 'a', 'text': 'new'}], newer)
        subprocess.run(['git', '-C', str(repo), 'checkout', '-q', 'HEAD~1'], capture_output=True, check=True)
        self._stops(repo, site, newer[:12])


if __name__ == '__main__':
    unittest.main()
