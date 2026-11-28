"""consent.py: a cloned voice loads only with a valid, unwithdrawn consent record that allows this screen.
Run from web/tts_service:  py -3.13 -m unittest test_consent -v      (temporary folders, no model)"""
import json
import tempfile
import unittest
from pathlib import Path

from consent import check_record, read_voices, CLONE_PREFIX

GOOD = {'whose': 'Test Person', 'agreed_by': 'Test Person', 'agreed_on': '2026-11-28', 'withdraw_how': 'Delete this folder.',
        'uses': ['this-screen'], 'withdrawn_on': None}


class ConsentTest(unittest.TestCase):
    def test_a_good_record(self):
        self.assertEqual(check_record(GOOD), '')

    def test_each_missing_part_is_named(self):
        for k in ('whose', 'agreed_by', 'withdraw_how'):
            self.assertIn(k, check_record({**GOOD, k: ''}))
        self.assertIn('agreed_on', check_record({**GOOD, 'agreed_on': 'yesterday'}))
        self.assertIn('future', check_record({**GOOD, 'agreed_on': '2999-01-01'}))
        self.assertEqual(check_record('yes'), 'the consent record is not a JSON object')

    def test_withdrawn_is_gone_whatever_else_it_says(self):
        self.assertEqual(check_record({**GOOD, 'withdrawn_on': '2026-11-29'}), 'consent was withdrawn')

    def test_uses_must_be_known_and_allow_this_screen(self):
        self.assertIn('uses', check_record({**GOOD, 'uses': []}))
        self.assertIn('uses', check_record({**GOOD, 'uses': ['everything']}))
        self.assertIn('this screen', check_record({**GOOD, 'uses': ['calls']}))
        self.assertEqual(check_record({**GOOD, 'uses': ['this-screen', 'calls']}), '')

    def test_reading_a_folder(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)

            def voice(name, rec=GOOD, ref=True):
                p = root / name
                p.mkdir()
                if ref:
                    (p / 'reference.wav').write_bytes(b'RIFF')
                if rec is not None:
                    (p / 'consent.json').write_text(json.dumps(rec), encoding='utf-8')
            voice('mike')
            voice('no-consent', rec=None)
            voice('withdrawn', rec={**GOOD, 'withdrawn_on': '2026-11-28'})
            voice('no-recording', ref=False)
            voice('bad name!')
            ok, refused = read_voices(root)
            self.assertEqual(list(ok), [CLONE_PREFIX + 'mike'])
            self.assertEqual(refused['no-consent'], 'no consent.json')
            self.assertEqual(refused['withdrawn'], 'consent was withdrawn')
            self.assertEqual(refused['no-recording'], 'no reference.wav')
            self.assertIn('letters', refused['bad name!'])

    def test_no_folder_no_voices(self):
        self.assertEqual(read_voices(None), ({}, {}))
        self.assertEqual(read_voices('Z:/no/such/folder')[0], {})


if __name__ == '__main__':
    unittest.main()
