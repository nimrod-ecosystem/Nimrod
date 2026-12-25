"""test_lesson_source_check.py - the lesson source report, on made-up classes and pages. Nothing here opens the network.

    py -3.13 web/tools/test_lesson_source_check.py
"""
import copy
import unittest

import lesson_source_check as c

LESSON = {
    'sources': [{'id': 's1', 'title': 'One', 'date': '2020', 'link': 'https://a.example/1'},
                {'id': 's2', 'title': 'Two', 'date': 'n.d.', 'link': 'https://a.example/2'}],
    'beats': [{'say': {'text': 'About 9,000 people came.'}, 'show': {'kind': 'big_number', 'text': '9,000 people'}, 'cite': ['s1']},
              {'say': {'text': 'They said so.'}, 'show': {'kind': 'quote', 'text': '"We all came here on foot"'}, 'cite': ['s1']}],
    'charts': [{'id': 'c1', 'rows': [{'label': 'Came', 'value': 9000, 'source': 's1'}]}],
}


def kinds(rows):
    return [r[0] for r in rows]


class Numbers(unittest.TestCase):
    def test_same_number_written_two_ways(self):
        self.assertTrue(c.on_page('9,000', 'some 9000 people'))
        self.assertTrue(c.on_page('1204', 'in 1204.'))

    def test_part_of_a_longer_number_is_not_it(self):
        self.assertFalse(c.on_page('900', '9000 and 1,900 and 0.900'))
        self.assertFalse(c.on_page('55', '55.4'))


class Shape(unittest.TestCase):
    def test_only_the_unused_source_is_reported(self):
        self.assertEqual(c.check_shape(LESSON), [('unused', 's2', 'Two')])
        self.assertEqual(c.undated(LESSON), 1)

    def test_no_source_and_a_bad_id(self):
        d = copy.deepcopy(LESSON)
        d['beats'][0]['cite'] = []
        d['beats'][1]['cite'] = ['s9']
        del d['charts'][0]['rows'][0]['source']
        self.assertEqual(sorted(kinds(c.check_shape(d))), ['bad-id', 'no-source', 'no-source', 'unused', 'unused'])

    def test_a_course_with_no_sources_by_design_is_quiet(self):
        self.assertEqual(c.check_shape({'beats': [{'say': {'text': 'Count to 10.'}, 'show': {}}]}), [])

    def test_made_up_sums_and_class_numbers_need_no_source(self):
        d = copy.deepcopy(LESSON)
        d['beats'][0].update(say={'text': 'Welcome to class 33.'}, cite=[])
        self.assertNotIn('no-source', kinds(c.check_shape(d)))
        d['beats'][0]['say'] = {'text': 'Sam has 20 coins.'}
        self.assertIn('no-source', kinds(c.check_shape(d)))
        self.assertNotIn('no-source', kinds(c.check_shape(d, sums=True)))


class History(unittest.TestCase):
    def test_corrected_words_that_kept_the_source_and_the_screen(self):
        now = copy.deepcopy(LESSON)
        now['beats'][0]['say']['text'] = 'About 12,000 people came.'
        self.assertEqual(kinds(c.check_history(LESSON, now)), ['kept-source', 'screen'])

    def test_a_new_source_and_a_new_screen_are_quiet(self):
        now = copy.deepcopy(LESSON)
        now['beats'][0].update(say={'text': 'About 12,000 people came.'}, show={'kind': 'big_number', 'text': '12,000 people'}, cite=['s2'])
        self.assertEqual(c.check_history(LESSON, now), [])

    def test_a_number_said_as_a_word_counts(self):
        old, now = copy.deepcopy(LESSON), copy.deepcopy(LESSON)
        old['beats'][0].update(say={'text': 'It took thirteen months.'}, show={'text': '13 months'})
        now['beats'][0].update(say={'text': 'It took fourteen months.'}, show={'text': '13 months'})
        self.assertEqual(kinds(c.check_history(old, now)), ['screen'])

    def test_reworded_with_the_same_numbers_is_quiet(self):
        now = copy.deepcopy(LESSON)
        now['beats'][0].update(say={'text': 'Nobody knows how many came.'}, show={'text': '9,000 people'})
        old = copy.deepcopy(now)
        old['beats'][0]['say'] = {'text': 'It is not known how many came.'}
        self.assertEqual(c.check_history(old, now), [])

    def test_same_id_with_a_new_link_is_a_new_source(self):
        now = copy.deepcopy(LESSON)
        now['beats'][0].update(say={'text': 'About 12,000 people came.'}, show={'text': '12,000 people'})
        now['sources'][0]['link'] = 'https://b.example/'
        self.assertEqual(c.check_history(LESSON, now), [])


class Pages(unittest.TestCase):
    def pages(self, one=('ok', 'In all 9000 arrived. \u201cWe all came here, on foot\u201d'), two=('ok', '')):
        return {'https://a.example/1': one, 'https://a.example/2': two}

    def test_a_page_that_holds_it_all(self):
        self.assertEqual(c.check_pages(LESSON, self.pages()), [])

    def test_a_page_that_does_not(self):
        self.assertEqual(kinds(c.check_pages(LESSON, self.pages(one=('ok', 'nothing')))), ['not-on-page', 'quote'])

    def test_a_page_that_would_not_open_is_not_a_fault(self):
        self.assertEqual(kinds(c.check_pages(LESSON, self.pages(one=('unread', '')))), ['could-not-read'])

    def test_a_dead_page(self):
        self.assertEqual(kinds(c.check_pages(LESSON, self.pages(two=('dead', '')))), ['dead'])


class Copies(unittest.TestCase):
    def test_spelling_is_not_a_difference_and_a_number_is(self):
        other = copy.deepcopy(LESSON)
        other['beats'][1]['say']['text'] = 'They sayd so.'
        self.assertEqual(c.check_copies(LESSON, other), [])
        other['beats'][0]['say']['text'] = 'About 8,000 people came.'
        self.assertEqual(kinds(c.check_copies(LESSON, other)), ['copies'])


if __name__ == '__main__':
    unittest.main()
