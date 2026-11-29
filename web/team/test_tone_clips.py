"""Tone clips as device-team jobs (tone_clips.py), and the worker renewing a lease while a long job runs (worker.py).

A fake engine makes a short silent WAV, so no model is loaded; ffmpeg (on PATH here) turns it into Opus as for real.
Run from web/:  py -3.13 -m unittest team.test_tone_clips -v      (a temporary folder, nothing kept)
"""
import io
import json
import shutil
import tempfile
import time
import unittest
import wave
from pathlib import Path

from team import tone_clips as TC
from team import worker as W
from team.office import station_of


def silent_wav(ms=300, rate=16000):
    b = io.BytesIO()
    with wave.open(b, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes(b'\0\0' * int(rate * ms / 1000))
    return b.getvalue()


class FakeEngine:
    def __init__(self):
        self.said = []

    def synthesize(self, text, tone='plain'):
        self.said.append((text, tone))
        return silent_wav()


class PayloadTest(unittest.TestCase):
    def test_only_a_tone_and_a_phrase_are_read(self):
        self.assertEqual(TC.check_payload({'tone': 'happy', 'phrase': ' Ha! ', 'out': 'C:/Windows'}), ('happy', 'Ha!'))
        for bad in ({'tone': 'sarcastic', 'phrase': 'x'}, {'tone': 'sad', 'phrase': ''}, {'tone': 'sad', 'phrase': 'x' * 201}, 'x', None):
            with self.assertRaises(ValueError):
                TC.check_payload(bad)

    def test_the_kind_goes_to_the_music_station(self):
        self.assertEqual(station_of(TC.KIND), 'music')


@unittest.skipUnless(shutil.which('ffmpeg'), 'needs ffmpeg')
class MakeTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='nimrod_tc_test_')
        self.made = []

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def factory(self, ref):
        self.made.append(ref)
        self.e = FakeEngine()
        return self.e

    def test_a_job_makes_one_clip_into_the_workers_own_folder_and_the_manifest(self):
        h = TC.ToneClips(self.dir, '', engine_factory=self.factory)
        r = h({'tone': 'happy', 'phrase': 'Ha!'})
        self.assertTrue(r['made'])
        self.assertTrue((Path(self.dir) / r['file']).exists())
        m = json.loads((Path(self.dir) / 'clips.json').read_text(encoding='utf-8'))
        self.assertEqual(m['lines']['tone-happy']['Ha!']['file'], r['file'])
        self.assertEqual(self.e.said, [('Ha!', 'happy')])

    def test_the_model_loads_once_and_a_clip_already_made_is_not_made_again(self):
        h = TC.ToneClips(self.dir, '', engine_factory=self.factory)
        h({'tone': 'sad', 'phrase': 'Wait'})
        h({'tone': 'whisper', 'phrase': 'Wait'})
        again = h({'tone': 'sad', 'phrase': 'Wait'})
        self.assertEqual(len(self.made), 1)
        self.assertFalse(again['made'])
        self.assertEqual(len(self.e.said), 2)

    def test_a_bad_job_is_answered_not_raised(self):
        h = TC.ToneClips(self.dir, '', engine_factory=self.factory)
        self.assertIn('error', h({'tone': 'sarcastic', 'phrase': 'Oh, great.'}))
        self.assertEqual(self.made, [])

    def test_the_queue_lists_only_what_is_missing(self):
        h = TC.ToneClips(self.dir, '', engine_factory=self.factory)
        h({'tone': 'happy', 'phrase': 'Ha!'})
        jobs = TC.jobs_missing(self.dir, ('happy', 'sad'), phrases=['Ha!', 'Wait'])
        self.assertEqual(jobs, [{'tone': 'happy', 'phrase': 'Wait'}, {'tone': 'sad', 'phrase': 'Ha!'}, {'tone': 'sad', 'phrase': 'Wait'}])


class HeartbeatTest(unittest.TestCase):
    def test_a_long_job_renews_its_lease_while_it_runs(self):
        calls = []

        class C:
            def call(self, method, path, body=None, timeout=70):
                calls.append(path)
                if path == '/wait':
                    return {}
                if path == '/claim':
                    return {'id': 'j1', 'kind': 'slow', 'payload': {}}
                return {}

        def slow(_p):
            time.sleep(0.35)
            return {'ok': True}
        jid = W.work_once(C(), {'slow': slow}, wait_s=0, heartbeat_s=0.1)
        self.assertEqual(jid, 'j1')
        self.assertGreaterEqual(calls.count('/heartbeat'), 2)
        self.assertEqual(calls[-1], '/finish')


if __name__ == '__main__':
    unittest.main()
