"""The BOINC share (boinc.py): off until set, BOINC's own limits, idle time only, nothing written where BOINC is not.
Run from web/:  py -3.13 -m unittest team.test_boinc -v
"""
import tempfile
import unittest
from pathlib import Path

from team import boinc as B


class BoincTest(unittest.TestCase):
    def test_the_file_is_boincs_own_limits_idle_only(self):
        x = B.prefs_xml(25)
        for tag in ('<run_if_user_active>0<', '<run_gpu_if_user_active>0<', '<max_ncpus_pct>25<', '<cpu_usage_limit>25<'):
            self.assertIn(tag, x)

    def test_off_until_set_and_kept_in_range(self):
        with self.assertRaises(ValueError):
            B.prefs_xml(0)
        self.assertEqual(B.clean_share(250), 100)
        self.assertEqual(B.clean_share('x'), 0)
        self.assertEqual(B.SUGGESTED_SHARE, 25)

    def test_write_then_remove_and_ask_boinc_to_reread(self):
        d = Path(tempfile.mkdtemp())
        asked = []
        self.assertIn('25%', B.apply(25, d, reread=lambda: asked.append(1)))
        self.assertTrue((d / B.OVERRIDE).exists())
        self.assertIn('removed', B.apply(0, d, reread=lambda: asked.append(1)))
        self.assertFalse((d / B.OVERRIDE).exists())
        self.assertEqual(len(asked), 2)

    def test_nothing_written_where_boinc_is_not(self):
        old = B.data_dir
        try:
            B.data_dir = lambda: None
            self.assertIn('not installed', B.apply(25))
        finally:
            B.data_dir = old


if __name__ == '__main__':
    unittest.main()
