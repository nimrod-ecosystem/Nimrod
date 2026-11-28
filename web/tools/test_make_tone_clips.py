"""make_tone_clips.py's pure parts: the strip's phrases, the plan. Run from the repo root:
py -3.13 -m unittest web/tools/test_make_tone_clips.py   (no model, no ffmpeg)"""
import os, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_tone_clips as M  # noqa: E402


class ToneClipsTest(unittest.TestCase):
    def test_the_strip_phrases_leave_out_the_signal(self):
        p = M.strip_phrases()
        self.assertIn('Please be patient while I respond.', p)
        self.assertIn('Ha!', p)
        self.assertNotIn('I have something to say', p)       # the signal card never speaks

    def test_plan_makes_each_phrase_once_per_tone_and_keeps_other_slots(self):
        with tempfile.TemporaryDirectory() as out:
            m = {'format': 'nimrod.clips.v1', 'lines': {'a': {'Hello': {'file': 'x.ogg', 'ms': 1}}},
                 'voices': {'a': {'model': 'piper', 'speaker': 552}}}
            m, todo = M.plan(m, ('happy', 'sad'), ['Ha!', 'Wait'], out)
            self.assertEqual(len(todo), 4)
            self.assertEqual(m['lines']['a'], {'Hello': {'file': 'x.ogg', 'ms': 1}})       # the lessons' slot is untouched
            self.assertEqual(m['voices']['tone-happy'], {'model': 'chatterbox-turbo', 'speaker': None})
            # a recording already on disk under its name is reused, not made again
            name = M.L.clip_name('chatterbox-turbo-happy', None, 'Ha!')
            open(os.path.join(out, name), 'wb').close()
            m2, todo2 = M.plan(m, ('happy',), ['Ha!'], out)
            self.assertEqual(todo2, [])
            self.assertEqual(m2['lines']['tone-happy']['Ha!']['file'], name)


if __name__ == '__main__':
    unittest.main()
