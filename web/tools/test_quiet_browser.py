"""quiet_browser.py: silent, hearing nobody, low priority, a few at a time, and gone with the tool that started it.
    py -3.13 web/tools/test_quiet_browser.py
"""
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.request
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import own_temp  # noqa: E402
import quiet_browser as qb  # noqa: E402

HOLD = 'import sys; sys.path.insert(0, sys.argv[1]); import quiet_browser as q\nwith q.turn(folder=sys.argv[2]):\n    print("in", flush=True); sys.stdin.read()'


class Quiet(unittest.TestCase):
    def test_silent_unless_asked(self):
        with mock.patch.object(qb.subprocess, 'Popen') as p, mock.patch.object(qb, '_low_job', return_value=None):
            qb.launch(['chrome', 'about:blank'])
            self.assertEqual(p.call_args.args[0], ['chrome', '--mute-audio', *qb.DEAF_ARGS, 'about:blank'])
            with mock.patch.dict(os.environ, SUITE_SOUND='1'):
                qb.launch(['chrome', 'about:blank'])
                self.assertEqual((p.call_args.args[0], qb.hush_script(), qb.first_script()), (['chrome', *qb.DEAF_ARGS, 'about:blank'], '', qb.DEAF))

    def test_no_tool_starts_a_browser_another_way(self):
        # pi_bench and pi_scene_bench measure speed on the Raspberry Pi, not on somebody's desk.
        loud = [f.name for f in HERE.glob('*.py') if f.name not in ('pi_bench.py', 'pi_scene_bench.py', 'quiet_browser.py', Path(__file__).name)
                and re.search(r'Popen\(\s*\[?\s*(?:\w+\.)?CHROME\b|CHROME\b[\s\S]{0,2000}?subprocess\.Popen\(args', f.read_text(encoding='utf-8'))]
        self.assertEqual(loud, [], 'start it with quiet_browser.launch()')

    def test_every_tool_that_starts_a_browser_gives_its_pages_the_stand_in(self):
        without = [f.name for f in HERE.glob('*.py') if f.name not in ('quiet_browser.py', Path(__file__).name)
                   and 'quiet_browser.launch(' in (t := f.read_text(encoding='utf-8')) and 'quiet_browser.first_script()' not in t]
        self.assertEqual(without, [], 'send first_script() after Page.enable')

    def test_no_page_can_start_the_browsers_own_voice_typing(self):
        # Asks who is behind the name BEFORE starting it: if it were ever Chrome's own, this must not be what listens to the room.
        import asyncio
        import json
        import shutil
        import run_suite as rs
        if not rs.CHROME:
            self.skipTest('no Chrome here')
        page = '''(async () => {
          const f = document.createElement('iframe'); f.src = '/b.html'; await new Promise((r) => { f.onload = r; document.body.append(f); });
          const said = [], names = [];
          for (const w of [window, f.contentWindow]) for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) {
            const C = w[k], ours = !String(C).includes('[native code]');
            names.push(ours);
            if (!ours) continue;
            await new Promise((r) => { const x = new C(); x.onerror = (e) => said.push(e.error); x.onresult = () => said.push('HEARD'); x.onend = r; x.start(); });
          }
          const mine = function Mine() {}; const opened = window.open('/b.html'); window.SpeechRecognition = mine;
          return JSON.stringify({ names, said, count: window.__voiceStarts.length, opened: !!opened, mine: window.SpeechRecognition === mine });
        })()'''

        async def look(base):
            profile = tempfile.mkdtemp(prefix='nimrod_suite_')
            proc = qb.launch([rs.CHROME, '--headless=new', *os.environ.get('SUITE_CHROME_ARGS', '').split(), f'--remote-debugging-port={rs.PORT}',
                              f'--user-data-dir={profile}', '--no-first-run', '--no-default-browser-check', 'about:blank'])
            try:
                t = next(t for t in rs.http_json('/json/list') if t['type'] == 'page')
                async with rs.websockets.connect(t['webSocketDebuggerUrl'], max_size=None) as ws:
                    c = rs.CDP(ws)
                    await c.send('Page.enable')
                    await c.send('Page.addScriptToEvaluateOnNewDocument', source=qb.first_script())
                    await c.send('Page.navigate', url=base + '/a.html')
                    for _ in range(100):
                        if await c.js("location.pathname === '/a.html' && document.readyState === 'complete'"):
                            break
                        await asyncio.sleep(.1)
                    return json.loads(await c.js(page))
            finally:
                proc.terminate()
                proc.wait(timeout=20)
                shutil.rmtree(profile, ignore_errors=True)
        with tempfile.TemporaryDirectory() as d:
            for n in 'ab':
                Path(d, n + '.html').write_text('<!doctype html><body>', encoding='utf-8')
            srv = qb.serve(d)
            threading.Thread(target=srv.serve_forever, daemon=True).start()
            try:
                got = asyncio.run(look(f'http://127.0.0.1:{srv.server_port}'))
            finally:
                srv.shutdown()
                srv.server_close()
        self.assertEqual(got, {'names': [True] * 4, 'said': ['not-allowed'] * 4, 'count': 4, 'opened': False, 'mine': True})

    def test_a_page_the_browser_never_answers_about_is_asked_for_again_then_given_up(self):
        import asyncio
        import run_suite as rs

        class Deaf:
            asked = 0

            def __init__(self, answers_on): self.answers_on = answers_on

            async def send(self, method, **k):
                self.asked += 1
                if self.asked != self.answers_on:
                    await asyncio.sleep(60)
                return {}
        with mock.patch.object(rs, 'LOST_AFTER', .05):
            c = Deaf(2)
            self.assertEqual((asyncio.run(rs.go(c, 'x')), c.asked), ('', 2))
            with self.assertRaises(asyncio.TimeoutError):
                asyncio.run(rs.go(Deaf(9), 'x'))

    def test_only_so_many_at_once_and_a_stopped_one_gives_its_place_back(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ, SUITE_SLOTS='2'):
            os.environ.pop('NIMROD_SHIP', None)
            other = subprocess.Popen([sys.executable, '-c', HOLD, str(HERE), d], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
            self.assertEqual(other.stdout.readline().strip(), 'in')
            got, said = threading.Event(), []

            def wait():
                with qb.turn(say=said.append, folder=d):
                    got.set()
            t = threading.Thread(target=wait)
            t.start()
            self.assertFalse(got.wait(1.2), 'two test runs had the one place')
            self.assertEqual(len(said), 1)
            with mock.patch.dict(os.environ, NIMROD_SHIP='1'), qb.turn(folder=d):
                pass                                      # publishing has its own place
            other.kill()
            self.assertTrue(got.wait(10), 'a stopped run kept its place')
            t.join()
            other.communicate()

    @unittest.skipUnless(os.name == 'nt', 'Windows only')
    def test_low_priority_and_it_ends_with_the_tool(self):
        # A tool that starts a program and is then stopped without any chance to tidy up.
        code = ('import sys,time; sys.path.insert(0, sys.argv[1]); import quiet_browser as q\n'
                'p = q.launch([sys.executable, "-c", "import time; time.sleep(60)"]) if q.QUIET_ARGS == () else None\n'
                'print(p.pid, flush=True); time.sleep(60)').replace('import quiet_browser as q', 'import quiet_browser as q; q.QUIET_ARGS = q.DEAF_ARGS = ()')
        tool = subprocess.Popen([sys.executable, '-c', code, str(HERE)], stdout=subprocess.PIPE, text=True)
        pid = int(tool.stdout.readline())
        import ctypes
        k = ctypes.WinDLL('kernel32')
        k.OpenProcess.restype = ctypes.c_void_p
        h = ctypes.c_void_p(k.OpenProcess(0x101000, False, pid))       # may ask about it, and wait for its end
        self.assertEqual(k.GetPriorityClass(h), subprocess.BELOW_NORMAL_PRIORITY_CLASS)
        tool.kill()
        tool.communicate()
        self.assertEqual(k.WaitForSingleObject(h, 10000), 0, 'the program outlived the tool that started it')
        k.CloseHandle(h)
        own_temp.sweep()                                  # the stopped tool's temp folder: the next run would do this

    def test_the_server_takes_a_page_that_asks_for_many_files_at_once(self):
        with tempfile.TemporaryDirectory() as d:
            Path(d, 'a.js').write_text('export {};', encoding='utf-8')
            srv = qb.serve(d)
            threading.Thread(target=srv.serve_forever, daemon=True).start()
            kinds = []

            def ask():
                with urllib.request.urlopen(f'http://127.0.0.1:{srv.server_port}/a.js', timeout=10) as r:
                    kinds.append(r.headers.get_content_type())
            ts = [threading.Thread(target=ask) for _ in range(100)]
            [t.start() for t in ts]
            [t.join() for t in ts]
            srv.shutdown()
            srv.server_close()
            self.assertEqual(kinds, ['text/javascript'] * 100)


if __name__ == '__main__':
    r = unittest.main(exit=False).result
    bad = len(r.failures) + len(r.errors)
    print(f'{"FAILED" if bad else "ALL PASS"}: {r.testsRun - bad} passed, {bad} failed')
    sys.exit(bool(bad))
