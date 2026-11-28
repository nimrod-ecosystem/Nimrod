"""The device team's store: cards, caps, run rules, the job table with leases and checks, the ping order, batons.

Run from web/:  py -3.13 -m unittest team.test_store -v      (no network, an in-memory database, a fake clock)
"""
import unittest

from team.store import TeamStore, DEFAULTS, RULE_DEFAULTS, default_rules


class Clock:
    def __init__(self, t=1_800_000_000.0):
        self.t = t

    def __call__(self):
        return self.t


class TeamStoreTest(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.hour = 14
        self.s = TeamStore(now=self.clock, local_hour=lambda: self.hour)
        self.s.add_device('desk', 'Desktop', 'computer')
        self.s.add_device('pi', 'Bench Pi', 'pi')
        self.s.report('desk', {'idle': True, 'temp_c': 50})
        self.s.report('pi', {'idle': True, 'temp_c': 55})

    def tearDown(self):
        self.s.close()

    # ---- cards and caps

    def test_a_new_device_can_do_nothing_until_a_kind_is_allowed(self):
        j = self.s.add_job('kiwix-dates')
        self.assertIsNone(self.s.claim('desk'))
        self.assertEqual(self.s.best_workers(j), [])
        self.s.allow('desk', 'kiwix-dates', 2)
        self.assertEqual(self.s.claim('desk')['id'], j)

    def test_a_job_bigger_than_the_cap_waits(self):
        self.s.allow('pi', 'kiwix-dates', 1)
        self.s.add_job('kiwix-dates', size=3)
        self.assertIsNone(self.s.claim('pi'))
        self.assertEqual(self.s.may_take(self.s.device('pi'), self.s.jobs('open')[0]), (False, 'too big for its cap'))

    def test_allow_zero_takes_the_kind_away(self):
        self.s.allow('pi', 'k', 1)
        self.s.allow('pi', 'k', 0)
        self.assertEqual(self.s.device('pi')['caps']['kinds'], {})

    def test_phones_start_charging_only_and_nothing_touches_her_data(self):
        self.assertTrue(default_rules('phone')['only_charging'])
        self.assertFalse(default_rules('pi')['only_charging'])
        self.assertFalse(RULE_DEFAULTS['private_data'])

    # ---- run rules

    def test_run_rules(self):
        self.s.allow('pi', 'k', 5)
        j = self.s.job(self.s.add_job('k'))
        pi = lambda: self.s.device('pi')
        self.s.report('pi', {'idle': False})
        self.assertEqual(self.s.may_take(pi(), j), (False, 'busy'))
        self.s.report('pi', {'idle': True, 'temp_c': 81})
        self.assertEqual(self.s.may_take(pi(), j), (False, 'too hot'))
        self.s.report('pi', {'temp_c': 60})
        self.s.set_rules('pi', only_night=[22, 6])
        self.assertEqual(self.s.may_take(pi(), j), (False, 'outside its hours'))
        self.hour = 23
        self.assertEqual(self.s.may_take(pi(), j), (True, ''))
        self.hour = 3
        self.assertEqual(self.s.may_take(pi(), j), (True, ''))
        h = self.s.job(self.s.add_job('k', private=True))
        self.assertEqual(self.s.may_take(pi(), h), (False, 'not allowed to touch private data'))
        self.s.set_rules('pi', private_data=True)
        self.assertTrue(self.s.may_take(pi(), h)[0])
        with self.assertRaises(ValueError):
            self.s.set_rules('pi', fly=True)

    # ---- the job table

    def test_urgent_first_then_oldest(self):
        self.s.allow('desk', 'k', 5)
        a = self.s.add_job('k', urgency='whenever')
        self.clock.t += 1
        b = self.s.add_job('k', urgency='now')
        self.clock.t += 1
        c = self.s.add_job('k', urgency='today')
        got = [self.s.claim('desk')['id'] for _ in range(3)]
        self.assertEqual(got, [b, c, a])

    def test_a_lease_runs_out_and_the_job_goes_back_then_fails(self):
        self.s.allow('desk', 'k', 5)
        self.s.allow('pi', 'k', 5)
        j = self.s.add_job('k')
        self.assertEqual(self.s.claim('desk')['id'], j)
        self.clock.t += DEFAULTS['lease_s'] - 1
        self.assertTrue(self.s.heartbeat('desk', j))
        self.clock.t += DEFAULTS['lease_s'] - 1
        self.assertEqual(self.s.job(j)['status'], 'leased')      # the heartbeat renewed it
        self.clock.t += 2
        self.assertEqual(self.s.expire(), [j])
        self.assertEqual(self.s.job(j)['status'], 'open')
        self.assertFalse(self.s.heartbeat('desk', j))               # it is not the holder any more
        for _ in range(DEFAULTS['max_attempts'] - 1):
            self.s.claim('pi', j)
            self.clock.t += DEFAULTS['lease_s'] + 1
            self.s.expire()
        self.assertEqual(self.s.job(j)['status'], 'failed')

    def test_only_the_holder_finishes(self):
        self.s.allow('desk', 'k', 5)
        j = self.s.add_job('k')
        self.s.claim('desk')
        with self.assertRaises(PermissionError):
            self.s.finish('pi', j, {'x': 1})

    def test_a_result_that_needs_a_check_waits_for_another_device(self):
        self.s.allow('desk', 'k', 5)
        j = self.s.add_job('k')
        self.s.claim('desk')
        done = self.s.finish('desk', j, {'date': '1543'}, [{'title': 'Kiwix: Copernicus'}])
        self.assertEqual(done['status'], 'done')
        self.assertEqual(done['sources'][0]['title'], 'Kiwix: Copernicus')
        with self.assertRaises(PermissionError):
            self.s.check('desk', j, True)                          # not its own work
        self.assertEqual(self.s.check('pi', j, True)['status'], 'confirmed')
        self.assertEqual(self.s.device('desk')['record']['k']['confirmed'], 1)

    def test_found_nothing_is_empty_and_held_is_held_neither_marks_the_worker(self):
        # The first real run (2026-11-28) counted "no date found" and "article-only date" as disputes: 269 of 287.
        self.s.allow('desk', 'k', 5)
        a = self.s.add_job('k')
        self.s.claim('desk', a)
        self.assertEqual(self.s.finish('desk', a, {'when': None, 'nothing': True}, nothing=True)['status'], 'empty')
        b = self.s.add_job('k')
        self.s.claim('desk', b)
        self.s.finish('desk', b, {'when': {'from': '1500'}, 'basis': 'article'})
        self.assertEqual(self.s.check('pi', b, False, held=True)['status'], 'held')
        self.assertEqual(self.s.device('desk')['record'], {})

    def test_a_dispute_is_recorded_against_the_worker(self):
        self.s.allow('desk', 'k', 5)
        j = self.s.add_job('k')
        self.s.claim('desk')
        self.s.finish('desk', j, {'date': '1066'})
        self.assertEqual(self.s.check('pi', j, False)['status'], 'disputed')
        self.assertEqual(self.s.device('desk')['record']['k']['disputed'], 1)

    def test_ready_for_more_is_only_said_after_a_clean_record(self):
        self.s.allow('desk', 'k', 1)
        for i in range(DEFAULTS['ready_after']):
            j = self.s.add_job('k', needs_check=False)
            self.s.claim('desk', j)
            self.s.finish('desk', j, i)
        self.assertEqual(self.s.ready_for_more('desk'), ['k'])
        self.assertEqual(self.s.device('desk')['caps']['kinds']['k'], 1)   # never raised by itself
        j = self.s.add_job('k')
        self.s.claim('desk', j)
        self.s.finish('desk', j, 'wrong')
        self.s.check('pi', j, False)
        self.assertEqual(self.s.ready_for_more('desk'), [])

    # ---- the ping

    def test_the_ping_order_prefers_the_record_then_the_freshest(self):
        self.s.allow('desk', 'k', 5)
        self.s.allow('pi', 'k', 5)
        j = self.s.add_job('k')
        self.clock.t += 5
        self.s.report('pi', {})
        self.assertEqual(self.s.best_workers(j), ['pi', 'desk'])     # heard from more recently
        w = self.s.add_job('k', needs_check=False)
        self.s.claim('desk', w)
        self.s.finish('desk', w, 'ok')
        self.assertEqual(self.s.best_workers(j), ['desk', 'pi'])     # a confirmed record wins
        self.s.report('desk', {'idle': False})
        self.assertEqual(self.s.best_workers(j), ['pi'])

    # ---- batons

    def test_a_baton_is_held_by_one_job_and_passed_by_urgency(self):
        a = self.s.add_job('k', urgency='whenever')
        b = self.s.add_job('k', urgency='whenever')
        c = self.s.add_job('k', urgency='now')
        self.assertTrue(self.s.ask_baton('gpu', a))
        self.assertFalse(self.s.ask_baton('gpu', b))
        self.clock.t += 1
        self.assertFalse(self.s.ask_baton('gpu', c))
        self.assertEqual(self.s.baton('gpu'), {'name': 'gpu', 'holder': a, 'waiting': [c, b]})
        self.assertEqual(self.s.release_baton('gpu', a), c)           # the urgent one, though it asked later
        self.assertIsNone(self.s.release_baton('gpu', a))            # not the holder now
        self.assertEqual(self.s.release_baton('gpu', c), b)
        self.assertIsNone(self.s.release_baton('gpu', b))
        self.assertEqual(self.s.baton('gpu')['holder'], None)

    def test_a_crashed_holder_loses_the_baton(self):
        a = self.s.add_job('k')
        b = self.s.add_job('k')
        self.s.ask_baton('mic', a)
        self.s.ask_baton('mic', b)
        self.clock.t += DEFAULTS['baton_timeout_s'] - 1
        self.assertTrue(self.s.renew_baton('mic', a))
        self.clock.t += DEFAULTS['baton_timeout_s'] + 1
        self.assertEqual(self.s.baton('mic')['holder'], b)

    def test_a_job_that_finishes_or_expires_gives_its_baton_back(self):
        self.s.allow('desk', 'k', 5)
        a = self.s.add_job('k', needs_check=False)
        b = self.s.add_job('k')
        self.s.claim('desk', a)
        self.s.ask_baton('credits', a)
        self.s.ask_baton('credits', b)
        self.s.finish('desk', a, 'ok')
        self.assertEqual(self.s.baton('credits')['holder'], b)


if __name__ == '__main__':
    unittest.main()
