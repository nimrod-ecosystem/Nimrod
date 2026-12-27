"""The counting behind the timeline's highlights: which article a fact cites, and what is a language."""
import json

import research_weights as W


def test_the_article_a_fact_cites():
    cite = lambda *urls: W.article_of({'sources': [{'url': u} for u in urls]})
    assert cite('https://example.org/x', 'https://en.wikipedia.org/wiki/Kong%C5%8D_Gumi#History') == 'Kongō Gumi'
    assert cite('https://example.org/en.wikipedia.org/wiki/No') is None and W.article_of({}) is None


def test_only_wikipedias_count_and_simple_english_is_not_another_language():
    assert W.languages({'enwiki': 1, 'zh_yuewiki': 1, 'simplewiki': 1, 'commonswiki': 1, 'enwikiquote': 1}) == 2


def test_the_file_is_as_the_page_reads_it():
    d = json.loads(W.OUT.read_text(encoding='utf-8'))
    assert d['middle'] > 0 and len(d['items']) > 100 and all(isinstance(n, int) and n > 0 for n in d['items'].values())
    assert all(len(v) == 2 and v[1] for v in d['moved'].values())
