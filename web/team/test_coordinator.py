"""The coordinator: the ping, passing over a device that does not answer, and the HTTP guards (the team key, acting
only as oneself, /allow from this computer only).

Run from web/:  py -3.13 -m unittest team.test_coordinator -v      (127.0.0.1 only, a temporary folder, nothing kept)
"""
import json
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

from team.store import TeamStore
from team.coordinator import Coordinator, serve, load_key


class Clock:
    def __init__(self):
        self.t = 1_800_000_000.0

    def __call__(self):
        return self.t


class PingTest(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.s = TeamStore(now=self.clock, local_hour=lambda: 12)
        for d in ('desk', 'pi'):
            self.s.add_device(d, d, 'computer')
            self.s.report(d, {'idle': True})
            self.s.allow(d, 'kiwix-dates', 3)
        self.co = Coordinator(self.s, now=self.clock, ping_s=30)

    def tearDown(self):
        self.s.close()

    def test_a_new_job_pings_the_best_device_and_its_wait_returns(self):
        self.clock.t += 1
        self.s.report('pi', {})
        r = self.co.add_job(kind='kiwix-dates')
        self.assertEqual(r['pinged'], 'pi')
        self.assertEqual(self.co.wait('pi', 0.1), r['id'])
        self.assertIsNone(self.co.wait('desk', 0.05))

    def test_a_wait_already_open_is_answered_when_the_job_arrives(self):
        got = {}
        t = threading.Thread(target=lambda: got.setdefault('j', self.co.wait('desk', 3)))
        self.s.report('desk', {})
        self.clock.t += 1
        self.s.report('desk', {})
        t.start()
        time.sleep(0.05)
        r = self.co.add_job(kind='kiwix-dates')
        t.join(2)
        self.assertEqual(got.get('j'), r['id'])

    def test_no_answer_within_ping_s_moves_to_the_next_device(self):
        r = self.co.add_job(kind='kiwix-dates')
        first = r['pinged']
        other = 'pi' if first == 'desk' else 'desk'
        self.clock.t += 29
        self.co.sweep()
        self.assertEqual(self.co.pinged[r['id']][0], first)
        self.clock.t += 2
        self.co.sweep()
        self.assertEqual(self.co.pinged[r['id']][0], other)
        self.assertEqual(self.co.wait(other, 0.05), r['id'])
        self.assertEqual(self.co.claim(other)['id'], r['id'])
        self.assertNotIn(r['id'], self.co.pinged)

    def test_a_job_nobody_could_take_is_pinged_once_a_device_can(self):
        self.s.report('desk', {'idle': False})
        self.s.report('pi', {'idle': False})
        r = self.co.add_job(kind='kiwix-dates')
        self.assertIsNone(r['pinged'])
        self.s.report('pi', {'idle': True})
        self.co.sweep()
        self.assertEqual(self.co.pinged[r['id']][0], 'pi')


class HttpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.key = load_key(Path(cls.tmp.name))
        cls.store = TeamStore(str(Path(cls.tmp.name) / 't.sqlite3'))
        cls.co = Coordinator(cls.store)
        cls.srv = serve(cls.co, cls.key, '127.0.0.1', 0, sweep_s=60)
        cls.port = cls.srv.server_address[1]
        cls.th = threading.Thread(target=cls.srv.serve_forever, daemon=True)
        cls.th.start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.stop_sweeper.set()
        cls.srv.shutdown()
        cls.srv.server_close()
        cls.store.close()
        cls.tmp.cleanup()

    def call(self, method, path, body=None, *, device='desk', key=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(f'http://127.0.0.1:{self.port}{path}', data=data, method=method)
        req.add_header('X-Team-Key', self.key if key is None else key)
        if device:
            req.add_header('X-Team-Device', device)
        if data:
            req.add_header('Content-Type', 'application/json')
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, json.loads(r.read() or b'{}')
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b'{}')

    def test_the_key_is_made_once_and_kept(self):
        self.assertEqual(len(self.key), 64)
        self.assertEqual(load_key(Path(self.tmp.name)), self.key)

    def test_no_key_no_entry(self):
        self.assertEqual(self.call('GET', '/status', key='wrong')[0], 403)
        self.assertEqual(self.call('POST', '/device', {'name': 'x'}, key='')[0], 403)

    def test_the_whole_round_join_allow_job_claim_finish_check(self):
        self.assertEqual(self.call('POST', '/device', {'name': 'Desktop', 'kind': 'computer'})[0], 200)
        self.assertEqual(self.call('POST', '/device', {'name': 'Bench Pi', 'kind': 'pi'}, device='pi')[0], 200)
        self.call('POST', '/report', {'facts': {'idle': True}})
        self.call('POST', '/report', {'facts': {'idle': True}}, device='pi')
        code, d = self.call('POST', '/allow', {'device': 'desk', 'kind': 'round-kind', 'largest': 2})
        self.assertEqual((code, d['caps']['kinds']), (200, {'round-kind': 2}))
        code, j = self.call('POST', '/job', {'kind': 'round-kind', 'payload': {'item': 'facts__space#3'}})
        self.assertEqual((code, j['pinged']), (200, 'desk'))
        self.assertEqual(self.call('GET', '/wait?timeout=1')[1], {'job': j['id']})
        self.assertEqual(self.call('POST', '/claim', {'job': j['id']})[1]['status'], 'leased')
        self.assertEqual(self.call('POST', '/finish', {'job': j['id'], 'result': {'x': 1}}, device='pi')[0], 403)
        code, f = self.call('POST', '/finish', {'job': j['id'], 'result': {'from': '1969'}, 'sources': [{'title': 'Apollo 11'}]})
        self.assertEqual((code, f['status']), (200, 'done'))
        self.assertEqual(self.call('POST', '/check', {'job': j['id'], 'agrees': True})[0], 403)   # its own work
        self.assertEqual(self.call('POST', '/check', {'job': j['id'], 'agrees': True}, device='pi')[1]['status'], 'confirmed')
        st = self.call('GET', '/status')[1]
        self.assertIn(j['id'], [x['id'] for x in st['jobs']['confirmed']])
        self.assertNotIn('payload', json.dumps(st['jobs']))      # payloads never leave in a status

    def test_a_device_must_name_itself(self):
        self.assertEqual(self.call('POST', '/claim', {}, device='')[0], 400)

    def test_end_to_end_two_workers_propose_then_check(self):
        """The loop GX asks for: one device finds a date, a DIFFERENT device checks it, and only then it counts."""
        from team.worker import Client, work_once, handlers
        from team.kiwix_dates import Kiwix
        from team.test_kiwix_dates import ARTICLE, RSS, fake
        # Whether somebody is at the real keyboard must not decide this test (worker.py facts_here).
        sign = mock.patch('team.local_ai.idle_sign', lambda need_s: {'idle': True})
        sign.start()
        self.addCleanup(sign.stop)
        base = f'http://127.0.0.1:{self.port}'
        a, b = Client(base, self.key, 'w-a'), Client(base, self.key, 'w-b')
        for c in (a, b):
            c.call('POST', '/device', {'name': c.device, 'kind': 'computer'})
            c.call('POST', '/report', {'facts': {'idle': True}})
            for kind in ('kiwix-dates', 'check:kiwix-dates'):
                self.call('POST', '/allow', {'device': c.device, 'kind': kind, 'largest': 1})
        hs = handlers(Kiwix(get=fake({'/search?': RSS, '/A/Apollo_11': ARTICLE})))
        item = {'text': 'In 1969, Apollo 11 landed the lunar module Eagle on the Moon.', 'tags': ['apollo']}
        code, j = self.call('POST', '/job', {'kind': 'kiwix-dates', 'payload': {'item': item}})
        doer = a if j['pinged'] == 'w-a' else b
        other = b if doer is a else a
        self.assertEqual(work_once(doer, hs, wait_s=1), j['id'])
        st = self.call('GET', '/status')[1]
        self.assertIn(j['id'], [x['id'] for x in st['jobs']['done']])            # not counted yet
        self.assertIsNone(work_once(doer, hs, wait_s=0.2))                         # the check is never its own
        self.assertIsNotNone(work_once(other, hs, wait_s=1))
        st = self.call('GET', '/status')[1]
        self.assertIn(j['id'], [x['id'] for x in st['jobs']['confirmed']])


if __name__ == '__main__':
    unittest.main()
