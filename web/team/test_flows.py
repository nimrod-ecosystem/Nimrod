"""flows.py through the coordinator: consensus (two drafts, one contrary, from different devices), review by the device
allowed to review, run, approve; and a task with a plan already. Run from web/:  py -3.13 -m unittest team.test_flows -v"""
import unittest

from team.store import TeamStore
from team.coordinator import Coordinator


class FlowsTest(unittest.TestCase):
    def setUp(self):
        self.t = [1_800_000_000.0]
        self.s = TeamStore(now=lambda: self.t[0], local_hour=lambda: 12)
        self.co = Coordinator(self.s, now=lambda: self.t[0])
        for d in ('small-a', 'small-b'):
            self.s.add_device(d, d, 'computer'); self.s.report(d, {'idle': True})
            self.s.allow(d, 'draft:summary', 1); self.s.allow(d, 'run:summary', 1)
        self.s.add_device('big', 'Reviewer', 'api'); self.s.report('big', {'idle': True})
        self.s.allow('big', 'review:summary', 1); self.s.allow('big', 'approve:summary', 1)

    def tearDown(self):
        self.s.close()

    def do(self, device, result):
        j = self.co.claim(device)
        self.assertIsNotNone(j, f'{device} found no job')
        self.co.finish(device, j['id'], result)
        return j

    def test_the_whole_plan_flow(self):
        r = self.co.start_plan('summary', {'text': 'Summarise the week'})
        f = r['flow']
        roles = sorted(self.s.job(i)['payload']['role'] for i in r['jobs'])
        self.assertEqual(roles, ['contrary', 'drafter'])                        # one draft is asked to disagree
        a = self.do('small-a', {'plan': 'three bullets'})
        self.assertIsNone(self.co.claim('small-a'))                             # it drafted this one: not the second draft
        self.assertEqual(self.co.flows.flow(f)['stage'], 'draft')
        self.do('small-b', {'plan': 'one paragraph', 'objection': 'bullets lose the story'})
        self.assertEqual(self.co.flows.flow(f)['stage'], 'review')
        self.assertIsNone(self.co.claim('small-a'))                             # only the reviewer may review
        rev = self.co.claim('big')
        self.assertEqual(len(rev['payload']['drafts']), 2)                      # it sees every draft, the disagreement too
        self.assertTrue(any(d['role'] == 'contrary' for d in rev['payload']['drafts']))
        self.co.finish('big', rev['id'], {'approved': True, 'plan': 'one paragraph, then three bullets'})
        self.assertEqual(self.co.flows.flow(f)['stage'], 'run')
        run = self.do('small-a', {'summary': '...'})
        self.assertEqual(run['payload']['plan'], 'one paragraph, then three bullets')
        self.assertEqual(self.co.flows.flow(f)['stage'], 'approve')
        self.do('big', {'approved': True, 'notes': 'good'})
        self.assertEqual(self.co.flows.flow(f)['stage'], 'done')
        self.assertTrue(a)

    def test_the_reviewer_can_say_no(self):
        f = self.co.start_plan('summary', 'x')['flow']
        self.do('small-a', 'draft 1'); self.do('small-b', 'draft 2')
        self.do('big', {'approved': False, 'notes': 'both miss the point'})
        fl = self.co.flows.flow(f)
        self.assertEqual((fl['stage'], fl['data']['notes'], fl['data']['at']), ('rejected', 'both miss the point', 'review'))
        self.assertIsNone(self.co.claim('small-a'))                             # nothing is run

    def test_a_task_with_a_plan_is_run_then_approved(self):
        r = self.co.start_known('summary', 'the weekly summary', 'the usual three bullets')
        self.assertEqual(self.co.flows.flow(r['flow'])['stage'], 'run')
        self.do('small-b', {'summary': 'done'})
        appr = self.co.claim('big')
        self.assertEqual(appr['kind'], 'approve:summary')
        self.co.finish('big', appr['id'], {'approved': False, 'notes': 'too long'})
        self.assertEqual(self.co.flows.flow(r['flow'])['stage'], 'rejected')

    def test_a_draft_that_found_nothing_fails_the_flow(self):
        f = self.co.start_plan('summary', 'x')['flow']
        self.do('small-a', {'nothing': True})
        self.assertEqual(self.co.flows.flow(f)['stage'], 'failed')


if __name__ == '__main__':
    unittest.main()
