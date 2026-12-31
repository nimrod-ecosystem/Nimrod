"""suite_parts.py: every suite once, evened out by time.
    py -3.13 web/tools/test_suite_parts.py
"""
import re
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import run_suite as R  # noqa: E402
import suite_parts as S  # noqa: E402


class Parts(unittest.TestCase):
    def test_every_suite_here_once(self):
        for times in ({}, {'idle_cost': 1000, 'talk_on_open': 560, 'kiosk': 200}):
            parts, _ = S.plan(S.found(), times, 8)
            self.assertEqual(S.whole(parts), set(S.found()))
            flat = [n for p in parts for n in p]
            self.assertEqual(len(flat), len(set(flat)))

    def test_a_missing_share_is_a_missing_suite(self):
        self.assertEqual(S.whole([['a', 'b@1/2'], ['b@2/2']]), {'a', 'b'})
        self.assertEqual(S.whole([['a', 'b@1/3'], ['b@2/3']]), {'a'})
        self.assertEqual(S.whole([['a'], ['a']]), set())

    def test_long_ones_are_shared_and_spread(self):
        names = ['idle_cost', 'talk_on_open'] + [f's{i}' for i in range(80)]
        parts, secs = S.plan(names, {'idle_cost': 1000, 'talk_on_open': 560, **{f's{i}': 20 for i in range(80)}}, 8)
        self.assertIn('idle_cost@4/4', [n for p in parts for n in p])
        self.assertLess(max(secs) - min(secs), 60)

    def test_a_new_suite_needs_nothing(self):
        parts, _ = S.plan(['a', 'new'], {'a': 5}, 2)
        self.assertEqual(sorted(map(tuple, parts)), [('a',), ('new',)])

    def test_reads_the_times_and_adds_the_shares(self):
        self.assertEqual(S.learned('idle_cost@1/2:10.5 idle_cost@2/2:11 word_forge:3%0A'), {'idle_cost': 21.5, 'word_forge': 3.0})

    def test_the_runner_knows_a_share(self):
        self.assertRegex(R.url_for('idle_cost@2/4'), r'/dev/idle_cost_test\.html\?user=suite-idle_cost-\d+&part=2/4$')
        self.assertNotIn('part=', R.url_for('idle_cost'))

    def test_the_two_pages_take_a_share_and_the_run_asks_here(self):
        for n in S.IN_SHARES:
            self.assertIn('shareOf(CATALOG.map', (S.DEV / f'{n}_test.html').read_text(encoding='utf-8'))
        yml = (HERE.parents[1] / '.github' / 'workflows' / 'web.yml').read_text(encoding='utf-8')
        self.assertIn(S.TITLE, yml)
        parts = re.search(r'part: \[([\d, ]+)\]', yml).group(1).split(',')
        self.assertIn(f'suite_parts.py "$PART" {len(parts)}', yml)
        self.assertEqual([int(p) for p in parts], list(range(1, len(parts) + 1)))


if __name__ == '__main__':
    unittest.main()
