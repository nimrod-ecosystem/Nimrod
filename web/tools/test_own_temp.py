"""own_temp.py: each run's folders go when it ends, also after a crash, and one in use is left alone. No browser.
    py -3.13 web/tools/test_own_temp.py
"""
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import own_temp  # noqa: E402
import quiet_browser as qb  # noqa: E402

START = 'import os, sys, time; sys.path.insert(0, sys.argv[1]); import own_temp\n'


class OwnTemp(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()                 # a shared temp folder of its own: nothing here touches the real one
        self.addCleanup(t.cleanup)
        self.top = Path(t.name).resolve()
        p = mock.patch.dict(os.environ, {own_temp.ROOT_KEY: str(self.top)})
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(lambda: [own_temp.remove(x) for x in list(own_temp._held) if Path(x).parent == self.top])

    def start(self, code):
        """Another program, stopped at its first line of input."""
        p = subprocess.Popen([sys.executable, '-c', START + code, str(HERE)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.addCleanup(lambda: (p.kill(), p.communicate()))
        return p, Path(p.stdout.readline().strip())

    def left(self):
        return sorted(f.name for f in self.top.iterdir())

    def test_gone_when_the_program_ends_read_only_files_too(self):
        p, d = self.start('d = own_temp.folder("a_")\nf = os.path.join(d, "x"); open(f, "w").close(); os.chmod(f, 0o444)\nprint(d, flush=True); sys.stdin.read()')
        self.assertTrue((d / 'x').exists())
        p.communicate('')
        self.assertEqual((p.returncode, self.left()), (0, []))

    def test_gone_when_the_program_ends_on_an_error(self):
        p, d = self.start('print(own_temp.folder("a_"), flush=True); sys.stdin.read(); os.close(2); raise SystemExit(3)')
        p.communicate('')
        self.assertEqual((p.returncode, self.left()), (3, []))

    def test_a_stopped_program_leaves_it_and_the_next_one_removes_it(self):
        p, d = self.start('d = own_temp.folder("a_"); open(os.path.join(d, "x"), "w").close(); print(d, flush=True); sys.stdin.read()')
        p.kill()
        p.communicate()
        self.assertTrue(d.exists())
        mine = own_temp.folder('b_')
        own_temp.sweep()
        self.assertFalse(d.exists())
        self.assertTrue(os.path.isdir(mine))

    def test_one_in_use_is_left_alone(self):
        p, d = self.start('print(own_temp.folder("a_"), flush=True); sys.stdin.read()')
        self.assertEqual(own_temp.sweep(), [])
        self.assertTrue(d.exists())

    @unittest.skipUnless(os.name == 'nt', 'Windows says which files are open')
    def test_a_program_that_outlived_its_starter_keeps_its_files(self):
        p, d = self.start('d = own_temp.folder("a_"); [open(os.path.join(d, n), "w").close() for n in "xy"]; print(d, flush=True); sys.stdin.read()')
        with open(d / 'x'):
            p.kill()
            p.communicate()
            self.assertEqual(own_temp.sweep(), [])
            self.assertEqual(sorted(f.name for f in d.iterdir()), ['x', 'y'])
        self.assertEqual(own_temp.sweep(), [str(d)])
        self.assertEqual(self.left(), [])

    @unittest.skipUnless(os.name == 'nt', 'Windows has two spellings of one folder')
    def test_two_spellings_of_the_temp_folder_are_one_folder(self):
        import ctypes
        long = self.top / 'a long folder name'
        long.mkdir()
        buf = ctypes.create_unicode_buffer(300)
        ctypes.windll.kernel32.GetShortPathNameW(str(long), buf, 300)
        if os.path.normcase(buf.value) == os.path.normcase(str(long)):
            self.skipTest('short names are off on this drive')
        with mock.patch.dict(os.environ, {own_temp.ROOT_KEY: buf.value}):
            p, d = self.start('print(own_temp.folder("a_"), flush=True); sys.stdin.read()')
            p.kill()
            p.communicate()
        self.assertTrue(d.exists())
        with mock.patch.dict(os.environ, {own_temp.ROOT_KEY: str(long)}):
            own_temp.sweep()
        self.assertEqual(list(long.iterdir()), [])

    def test_nothing_outside_the_shared_temp_folder_is_removed(self):
        with tempfile.TemporaryDirectory() as other:
            for i, path in enumerate((other, str(self.top), str(self.top / 'a' / 'b'), '')):
                (self.top / 'a' / 'b').mkdir(parents=True, exist_ok=True)
                (self.top / f'{own_temp.LOCK_START}{i}{own_temp.LOCK_END}').write_text(path, encoding='utf-8')
            self.assertEqual(own_temp.sweep(), [])
            self.assertTrue(Path(other).exists() and (self.top / 'a' / 'b').exists())
            self.assertEqual(own_temp.own(other), os.path.realpath(other))
            self.assertNotIn(os.path.realpath(other), own_temp._held)

    def test_what_a_started_program_leaves_in_temp_is_in_ours(self):
        with mock.patch.object(own_temp, '_envs', {}):
            env = own_temp.env()
            out = subprocess.run([sys.executable, '-c', 'import tempfile; print(tempfile.mkdtemp())'], env=env, capture_output=True, text=True).stdout.strip()
            self.assertEqual(os.path.normcase(os.path.dirname(out)), os.path.normcase(env['TEMP']))
            code = 'import sys; sys.path.insert(0, sys.argv[1]); import own_temp; print(own_temp.root())'
            out = subprocess.run([sys.executable, '-c', code, str(HERE)], env=env, capture_output=True, text=True).stdout.strip()
            self.assertEqual(out, str(self.top), 'the shared folder, and the line for a turn in it, is the same for all')

    def test_a_browsers_new_profile_goes_and_one_with_something_in_it_stays(self):
        new, old = (Path(tempfile.mkdtemp(dir=self.top)) for _ in range(2))
        (old / 'x').write_text('x')
        with mock.patch.object(qb.subprocess, 'Popen') as p, mock.patch.object(qb, '_low_job', return_value=None), \
             mock.patch.object(own_temp, '_envs', {}), mock.patch.object(qb.atexit, 'register'), mock.patch.object(qb, '_ends', False):
            for d in (new, old):
                qb.launch(['chrome', f'--user-data-dir={d}'])
            self.assertTrue(Path(p.call_args.kwargs['env']['TEMP']).is_relative_to(self.top))
        self.assertIn(os.path.realpath(new), own_temp._held)
        self.assertNotIn(os.path.realpath(old), own_temp._held)

    @unittest.skipUnless(os.name == 'nt', 'Windows only')
    def test_a_program_still_running_at_the_end_is_ended_and_its_folder_goes(self):
        # What a test browser does: it is still holding a file in its temp folder when the tool that started it finishes.
        hold = 'import os,time; f = open(os.path.join(os.environ["TEMP"], "x"), "w"); print("up", flush=True); time.sleep(60)'
        p, _ = self.start('import subprocess, quiet_browser as q; q.QUIET_ARGS = q.DEAF_ARGS = ()\n'
                          f'c = q.launch([sys.executable, "-c", {hold!r}], stdout=subprocess.PIPE); c.stdout.readline(); print("up", flush=True); sys.stdin.read()')
        self.assertEqual(len([n for n in self.left() if n.startswith('nimrod_temp_')]), 1)
        p.communicate('')
        self.assertEqual(self.left(), [])


if __name__ == '__main__':
    r = unittest.main(exit=False).result
    bad = len(r.failures) + len(r.errors)
    print(f'{"FAILED" if bad else "ALL PASS"}: {r.testsRun - bad} passed, {bad} failed')
    sys.exit(bool(bad))
