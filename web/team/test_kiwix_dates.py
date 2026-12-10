"""The first job kind: dates from Kiwix articles, and the second device's check. A fake kiwix-serve (no network).

Run from web/:  py -3.13 -m unittest team.test_kiwix_dates -v
"""
import unittest

from team.kiwix_dates import (Kiwix, best_sentence, check, check_verdict, propose, query_for, sentences, shared_words,
                              subject_of, text_of, when_in, words_of, years_in)

ARTICLE = '''<html><head><style>.x{}</style><script>var a=1</script></head><body>
<h1>Apollo 11</h1><p>Apollo 11 was a spaceflight. It landed the first two people on the Moon.</p>
<p>The crew landed the lunar module Eagle on the Moon on July 20, 1969.<sup>[1]</sup></p>
<p>Neil Armstrong became the first person to step onto the Moon's surface about six hours later.</p>
<p>The mission was planned in the 1960s.</p></body></html>'''

RSS = '''<?xml version="1.0"?><rss><channel><title>Search</title>
<item><title>Apollo 11</title><link>/content/book/A/Apollo_11</link></item>
<item><title>Moon</title><link>/content/book/A/Moon</link></item></channel></rss>'''


def fake(pages):
    def get(url):
        for k, v in pages.items():
            if k in url:
                return v
        raise OSError('404 ' + url)
    return get


class DatesTest(unittest.TestCase):
    def test_text_and_sentences(self):
        t = text_of(ARTICLE)
        self.assertNotIn('var a', t)
        self.assertNotIn('[1]', t)
        self.assertIn('July 20, 1969.', t)
        self.assertTrue(any('Eagle' in s for s in sentences(t)))

    def test_when_in(self):
        self.assertEqual(when_in('It opened in 1889.'), {'from': '1889', 'to': '1889', 'precision': 'year', 'about': False})
        self.assertEqual(when_in('Built around 1500 by monks.'), {'from': '1500', 'to': '1500', 'precision': 'year', 'about': True})
        self.assertEqual(when_in('Popular in the 1960s.'), {'from': '1960', 'to': '1969', 'precision': 'decade', 'about': False})
        self.assertEqual(when_in('He died in 44 BC.'), None)       # two digits: not taken as a year (too easily a count)
        self.assertEqual(when_in('Rome was founded in 753 BC.'), {'from': '-0753', 'to': '-0753', 'precision': 'year', 'about': False})
        self.assertEqual(when_in('It was written in the 16th century.'), {'from': '1501', 'to': '1600', 'precision': 'century', 'about': False})
        self.assertEqual(when_in('It weighs 5000 tonnes.'), None)
        # Found live: "100,000 people built the pyramids" gave the year 100.
        self.assertIsNone(when_in('Herodotus wrote that 100,000 people built the pyramids.'))
        self.assertIsNone(when_in('It cost $1500 to make.'))
        self.assertIsNone(when_in('A score of 3.1415 was reached.'))
        # Found by the real run: "243 Earth days" was confirmed as the year 243; "longitude 180°" and "220" held.
        self.assertIsNone(when_in('The day length of Venus is 243 Earth days.'))
        self.assertIsNone(when_in('Crossing longitude 180°, they are the furthest west.'))
        self.assertIsNone(when_in('There are 206 bones in the body.'))
        self.assertIsNone(when_in('The race is 1500 metres long.'))
        self.assertEqual(when_in('The city was founded in 753 BC.')['from'], '-0753')
        self.assertEqual(when_in('It was built in 850 by monks.')['from'], '0850')
        self.assertEqual(when_in('The Mona Lisa was stolen on August 21, 1911.')['from'], '1911')
        self.assertIsNone(when_in('No date here at all.'))

    def test_the_best_sentence_must_be_about_the_item(self):
        item = 'Apollo 11 landed the lunar module Eagle on the Moon.'
        s, w = best_sentence(item, text_of(ARTICLE))
        self.assertIn('Eagle', s)
        self.assertEqual(w['from'], '1969')
        self.assertIsNone(best_sentence('An octopus has three hearts.', text_of(ARTICLE)))

    def test_propose_then_check_on_another_device(self):
        k = Kiwix(get=fake({'/search?': RSS, '/A/Apollo_11': ARTICLE}))
        item = {'text': 'In 1969, Apollo 11 landed the lunar module Eagle on the Moon.', 'tags': ['apollo', 'moon']}
        p = propose(item, k)
        self.assertEqual((p['when']['from'], p['basis']), ('1969', 'item'))
        src = p['sources'][0]
        self.assertEqual(src['licence'], 'CC BY-SA 4.0')
        self.assertEqual(src['url'], 'https://simple.wikipedia.org/wiki/Apollo_11')
        self.assertTrue(check(item, p, k))
        wrong = {**p, 'when': {**p['when'], 'from': '1968', 'to': '1968'}}
        self.assertFalse(check(item, wrong, k))
        gone = Kiwix(get=fake({'/A/Apollo_11': '<p>Rewritten article.</p>'}))
        self.assertFalse(check(item, p, gone))

    def test_no_dated_sentence_no_date_and_says_why(self):
        k = Kiwix(get=fake({'/search?': RSS, '/A/Apollo_11': ARTICLE, '/A/Moon': '<p>The Moon is round and grey.</p>'}))
        p = propose({'text': 'An octopus has three hearts and blue blood.', 'tags': ['octopus']}, k)
        self.assertIsNone(p['when'])
        self.assertIn('Apollo 11', p['reason'])
        self.assertFalse(check({'text': 'x'}, p, k))

    def test_the_item_year_must_be_the_article_year(self):
        k = Kiwix(get=fake({'/search?': RSS, '/A/Apollo_11': ARTICLE, '/A/Moon': '<p>The Moon is round and grey.</p>'}))
        p = propose({'text': 'In 1972, Apollo 11 landed the lunar module Eagle on the Moon.'}, k)
        self.assertIsNone(p['when'])          # the article says 1969: it does not back 1972, and 1969 is not offered instead
        self.assertIn('its year', p['reason'])

    def test_an_article_only_date_is_proposed_but_never_confirmed_by_the_check(self):
        k = Kiwix(get=fake({'/search?': RSS, '/A/Apollo_11': ARTICLE}))
        item = {'text': 'Apollo 11 landed the lunar module Eagle on the Moon.'}
        p = propose(item, k)
        self.assertEqual((p['when']['from'], p['basis']), ('1969', 'article'))
        self.assertFalse(check(item, p, k))
        self.assertTrue(check_verdict(item, p, k).get('held'))      # held for a person, not disputed

    def test_nothing_found_says_so(self):
        k = Kiwix(get=fake({'/search?': RSS, '/A/Apollo_11': ARTICLE, '/A/Moon': '<p>The Moon is round.</p>'}))
        self.assertTrue(propose({'text': 'An octopus has three hearts.'}, k).get('nothing'))

    def test_an_article_not_about_the_item_is_passed_over(self):
        # The live failure: "Busy Beavers" (a YouTube channel) gave a Super Soaker fact 2016.
        rss = '<rss><item><title>Busy Beavers</title><link>/content/book/A/Busy_Beavers</link></item></rss>'
        page = '<p>After nine years on YouTube, Busy Beavers reached 1 million subscribers on May 16, 2016 in sales terms.</p>'
        k = Kiwix(get=fake({'/search?': rss, '/A/Busy_Beavers': page}))
        p = propose({'text': 'Two years after the Super Soaker was licensed in 1990, it brought in over $200 million in sales.'}, k)
        self.assertIsNone(p['when'])

    def test_query_uses_the_names_then_tags(self):
        self.assertEqual(query_for({'text': 'In 1905, Frank Epperson left soda powder outside.', 'tags': ['popsicle']}),
                         'Frank Epperson popsicle')

    def test_a_name_alone_is_searched_when_names_with_tags_find_nothing(self):
        # (2026-12-09, the Suda run) Kiwix's search wants every word: "Hypatia Alexandrian women" found nothing, "Hypatia"
        # finds her. All 21 Suda items came back "nothing found" before this.
        rss = '<rss><item><title>Hypatia</title><link>/content/book/A/Hypatia</link></item></rss>'
        page = '<p>Hypatia was a mathematician of Alexandria. She was killed by a mob in 415 C.E.</p>'

        def get(url):
            if '/search?' in url:
                return rss if 'pattern=Hypatia&' in url else '<rss></rss>'
            if '/A/Hypatia' in url:
                return page
            raise OSError('404 ' + url)
        k = Kiwix(get=get)
        item = {'text': 'The mathematician Hypatia of Alexandria was killed by a mob in 415.', 'tags': ['women', 'science']}
        p = propose(item, k)
        self.assertEqual((p['when']['from'], p['basis']), ('0415', 'item'))
        self.assertTrue(check(item, p, k))

    def test_years_are_judged_in_the_whole_sentence_and_eras_may_have_dots(self):
        # (2026-12-09) years_in cut the sentence at the year, so "in 415" lost its "in" and was no year.
        self.assertEqual(years_in('She died at 45 years old, in 415 C.E.'), {'0415'})
        self.assertEqual(years_in('She lived around 370 - 415 CE and taught.'), {'0370', '0415'})
        self.assertEqual(when_in('Draco wrote his laws in 621 B.C. in Athens.')['from'], '-0621')
        self.assertEqual(when_in('It was crowned in 800 A.D. in Rome.')['from'], '0800')
        self.assertEqual(years_in('The day length of Venus is 243 Earth days.'), set())   # still a measurement
        self.assertEqual(years_in('There were 415 people there.'), set())                 # still no lead, no era

    def test_a_reference_line_is_not_evidence(self):
        # (2026-12-09, the rerun) a citation's title "confirmed" the 1966 World Cup theft.
        t = 'The cup was won by England. Retrieved 26 January 2009 . ↑ "1966 FIFA World Cup England" was the final.'
        self.assertFalse(any('1966' in s for s in sentences(t)))
        self.assertIsNone(best_sentence('In 1966 the World Cup trophy was stolen in England.', t,
                                        when_in('In 1966 the World Cup trophy was stolen in England.')))

    def test_the_title_counts_once_when_it_is_the_items_subject(self):
        # (2026-12-10, chat's review of the Suda drafts, row 2.504) In Hypatia's article the sentence with her year may
        # not say her name: the title counts as one word, only when it is the item's own subject, and is held for review.
        item = {'text': 'The Suda calls Hypatia, a teacher of Alexandria, the wife of a man born after she was killed in 415.'}
        self.assertTrue(subject_of('Hypatia', item['text']))
        self.assertTrue(subject_of('Hypatia (philosopher)', item['text']))
        self.assertFalse(subject_of('Alchemy', 'Diocletian burned the books on alchemy in 297.'))   # in passing
        self.assertFalse(subject_of('', item['text']))
        s = 'A mob attacked the teacher in 415 C.E.'
        self.assertEqual(shared_words(item['text'], s), 1)                          # "teacher"
        self.assertEqual(shared_words(item['text'], s, 'Hypatia'), 2)
        self.assertEqual(shared_words(item['text'], s, 'Library of Pergamon'), 1)   # not the item's subject: no extra
        self.assertEqual(shared_words(item['text'], 'Hypatia taught in 415.', 'Hypatia'), 1)   # named already: no extra
        rss = '<rss><item><title>Hypatia</title><link>/content/book/A/Hypatia</link></item></rss>'
        k = Kiwix(get=fake({'/search?': rss, '/A/Hypatia': f'<p>She was a famous scholar of her day. {s}</p>'}))
        p = propose(item, k)
        self.assertEqual((p['when']['from'], p['basis']), ('0415', 'item'))
        self.assertTrue(p['sources'][0].get('subject_title'))
        self.assertIn('person', p['review'])
        v = check_verdict(item, p, k)
        self.assertTrue(v['agrees'])
        self.assertIn('person', v['review'])
        # A sentence that already shares two words needs no title, and is not flagged.
        k2 = Kiwix(get=fake({'/search?': rss, '/A/Hypatia': '<p>Hypatia, a teacher, was killed in 415.</p>'}))
        p2 = propose(item, k2)
        self.assertEqual(p2['when']['from'], '0415')
        self.assertNotIn('review', p2)
        self.assertNotIn('review', check_verdict(item, p2, k2))

    def test_small_words_do_not_count(self):
        self.assertEqual(words_of('The cat and the hat of it'), {'cat', 'hat'})


if __name__ == '__main__':
    unittest.main()
