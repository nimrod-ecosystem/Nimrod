"""test_local_ai.py - the check before a local AI works, and its desk. Nothing here talks to a real model: Ollama is made up."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from team.coordinator import Coordinator                                  # noqa: E402
from team.local_ai import GB, Gate, LocalAIs, idle_sign, label, may_work, settings   # noqa: E402
from team.report import told                                               # noqa: E402
from team.store import TeamStore                                           # noqa: E402
from team.worker import work_once                                          # noqa: E402

TAGS = {'models': [{'name': 'qwen2.5:7b', 'size': 5 * GB, 'capabilities': ['completion', 'tools']},
                   {'name': 'nomic-embed-text:latest', 'size': GB, 'capabilities': ['embedding']}, {'name': 'qwen2.5:3b', 'size': 2 * GB}]}


class CheckTest(unittest.TestCase):
    S = {'on': True, 'away_min': 5, 'keep_free_gb': 2, 'voice': 'x'}
    OK = {'away': 600, 'free': 5 * GB, 'voice_ok': True}

    def may(self, loaded=False, s=None, **k):
        return may_work(2 * GB, loaded, {**self.S, **(s or {})}, **{**self.OK, **k})

    def test_all_of_it_must_hold(self):
        self.assertEqual(self.may(), (True, ''))
        for want, got in (('off', self.may(s={'on': False})), ('in use', self.may(away=299)), ('in use', self.may(away=None)),
                          ('the voice helper is not answering', self.may(voice_ok=False)),
                          ('not enough memory', self.may(free=int(4.3 * GB))), ('not enough memory', self.may(free=None))):
            self.assertEqual(got, (False, want))

    def test_one_already_loaded_needs_no_more_room_but_leaves_when_it_runs_short(self):
        self.assertTrue(self.may(loaded=True, free=int(2.1 * GB))[0])
        self.assertFalse(self.may(loaded=True, free=int(1.9 * GB))[0])

    def test_no_voice_helper_to_protect(self):
        self.assertTrue(self.may(s={'voice': ''}, voice_ok=False)[0])

    def test_off_unless_a_person_turned_it_on_and_nonsense_is_not_kept(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d, 's.json')
            self.assertFalse(settings(f)['on'])
            f.write_text(json.dumps({'on': 'yes', 'away_min': -1, 'keep_free_gb': 3, 'names': {'a': '<b>', 'b': 'Pebble'}}), encoding='utf-8')
            s = settings(f)
            self.assertEqual((s['on'], s['away_min'], s['keep_free_gb'], s['names']), (False, 5, 3, {'b': 'Pebble'}))

    def test_the_idle_sign(self):
        self.assertEqual(idle_sign(300, away=lambda: 400, now=lambda: 1000), {'idle': True, 'since': 900_000})
        self.assertEqual(idle_sign(300, away=lambda: 10, now=lambda: 1000), {'idle': False})
        self.assertEqual(idle_sign(300, away=lambda: None), {'idle': True})


class DeskTest(unittest.TestCase):
    def ais(self, d, loaded=()):
        self.t = [1000.0]
        return LocalAIs(get=lambda p: TAGS if p == '/api/tags' else {'models': [{'name': n} for n in loaded]}, now=lambda: self.t[0], folder=d, salt='s')

    def test_a_desk_each_for_those_that_talk(self):
        with tempfile.TemporaryDirectory() as d:
            a = self.ais(d)
            desks = a(True)
            self.assertEqual([(x['ai'], x['state'], x['local']) for x in desks], [('Qwen 3B', 'resting', True), ('Qwen 7B', 'resting', True)])
            self.assertNotIn('ai', a()[0])
            a.say('qwen2.5:3b', 'working')
            self.assertEqual([x['state'] for x in a()], ['working', 'resting'])
            a.say('qwen2.5:3b', 'room')
            self.assertEqual([(x['state'], x.get('room')) for x in a()], [('resting', True), ('resting', None)])
            self.t[0] += 601                                      # left behind by a worker that ended badly
            self.assertNotIn('room', a()[0])
            Path(d, 'local_ai.json').write_text(json.dumps({'names': {'qwen2.5:3b': 'Pebble'}}), encoding='utf-8')
            self.assertEqual(a(True)[0]['ai'], 'Pebble')
            self.assertEqual(a(True)[0]['on'], 'Qwen 3B, a local AI')       # which model it is stays in sight
            self.assertNotIn('on', a(True)[1])

    def test_no_ollama_no_desks_and_nothing_breaks(self):
        def gone(p):
            raise OSError('refused')
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(LocalAIs(get=gone, folder=d, salt='s')(), [])

    def test_they_sit_with_the_threads_and_the_site_is_told(self):
        with tempfile.TemporaryDirectory() as d:
            co = Coordinator(TeamStore(), threads=lambda names: [{'id': 'ab', 'state': 'working', 'work': 'games'}], locals_=self.ais(d))
            v = told(co.office(True), True)['threads']
            self.assertEqual([(t.get('local'), t.get('ai')) for t in v], [(None, None), (True, 'Qwen 3B'), (True, 'Qwen 7B')])
            self.assertNotIn('ai', told(co.office(), False)['threads'][1])
            co.store.close()

    def test_labels(self):
        self.assertEqual([label(x) for x in ('qwen2.5:3b', 'llama3.1:latest', 'someone/gemma2:9b-q4', '???')], ['Qwen 3B', 'Llama', 'Gemma 9B', 'Local AI'])


class GateTest(unittest.TestCase):
    def test_a_job_is_done_only_with_room_and_a_loaded_model_is_put_away(self):
        with tempfile.TemporaryDirectory() as d:
            posted, calls, room = [], [], [(True, '')]
            ais = LocalAIs(get=lambda p: TAGS if p == '/api/tags' else {'models': [{'name': 'qwen2.5:3b'}]}, folder=d, salt='s')
            g = Gate('qwen2.5:3b', ais, post=lambda p, b: posted.append(b), may=lambda: room[0])

            class C:
                def call(self, m, path, body=None, timeout=0):
                    calls.append((path, body))
                    return {'job': 'j'} if path.startswith('/wait') else {'id': 'j', 'kind': 'k'} if path == '/claim' else {}
            seen = []
            hs = {'k': lambda p: seen.append(ais()[0]['state']) or {'work': 'x'}}
            self.assertEqual(work_once(C(), hs, 0, gate=g), 'j')
            self.assertEqual((seen, posted, ais()[0]['state']), (['working'], [], 'resting'))
            room[0] = (False, 'in use')
            calls.clear()
            self.assertIsNone(work_once(C(), hs, 0, gate=g))
            self.assertEqual(posted, [{'model': 'qwen2.5:3b', 'keep_alive': 0}])
            self.assertEqual([p for p, _ in calls if p in ('/claim', '/finish')], [])
            self.assertIs(calls[0][1]['facts']['idle'], False)
            self.assertTrue(ais()[0]['room'])


if __name__ == '__main__':
    unittest.main()
