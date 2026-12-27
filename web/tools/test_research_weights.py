"""research_weights.py: which article a fact cites, and what is a language.
Run from the repo root:  py -3.13 -m unittest web.tools.test_research_weights -v   (or run this file)
"""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import research_weights as W  # noqa: E402


class Weights(unittest.TestCase):
    def test_the_article_a_fact_cites(self):
        cite = lambda *urls: W.article_of({'sources': [{'url': u} for u in urls]})  # noqa: E731
        self.assertEqual(cite('https://example.org/x', 'https://en.wikipedia.org/wiki/Kong%C5%8D_Gumi#History'), 'Kongō Gumi')
        self.assertIsNone(cite('https://example.org/en.wikipedia.org/wiki/No'))
        self.assertIsNone(W.article_of({}))

    def test_only_wikipedias_count_and_simple_english_is_not_another_language(self):
        self.assertEqual(W.languages({'enwiki': 1, 'zh_yuewiki': 1, 'simplewiki': 1, 'commonswiki': 1, 'enwikiquote': 1}), 2)

    def test_the_file_is_as_the_page_reads_it(self):
        d = json.loads(W.OUT.read_text(encoding='utf-8'))
        self.assertGreater(d['middle'], 0)
        self.assertGreater(len(d['items']), 100)
        self.assertTrue(all(isinstance(n, int) and n > 0 for n in d['items'].values()))
        self.assertTrue(all(len(v) == 2 and v[1] for v in d['moved'].values()))


if __name__ == '__main__':
    unittest.main()
