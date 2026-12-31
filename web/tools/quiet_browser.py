"""The one way a tool here starts a browser: SILENT, HEARING NOBODY, at LOW PRIORITY, a few at a time, and gone when the tool is gone.

Why (2026-12-24): somebody was using this computer while several tests ran on it. It slowed right down, and a test read a
line of a game aloud through the speakers.

    py -3.13 web/tools/run_suite.py <suites>              already uses this; nothing to add
    py -3.13 web/tools/quiet_browser.py --serve <folder> --port 8793     a folder served without the stalls below
    import quiet_browser as qb                            for a script of your own:
        proc = qb.launch([CHROME, '--headless=new', ...])     instead of subprocess.Popen
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=qb.first_script())     once, after Page.enable
        with qb.turn(): ...                                   around the busy part: waits while too many are running

SILENT. `--mute-audio` covers sounds and videos. It does NOT cover read-aloud: on Windows the voice is the system's own and
never goes through Chrome's mixer. HUSH covers that, by asking for every line at volume 0. The line still starts, runs and
ends, so a suite that waits for a voice to finish sees what it always saw. SUITE_SOUND=1 lets both be heard.

HEARING NOBODY (2026-12-30). A look at a page wrote down what somebody in the room was saying. Chrome's fake microphone covers
getUserMedia only: its voice typing opens the computer's own microphone whatever that switch says, and sends the sound away to be
turned into words. So every browser started here has the fake camera and microphone, and `first_script()` puts a stand-in where
voice typing was: it counts who starts it, never listens, and answers "not allowed". A suite's own made-up recogniser still
replaces it. A new WINDOW does not get that script, so none may open; a tool that needs one sets SUITE_WINDOWS=1 and gives each
new window first_script() before it opens a page there. No setting turns the stand-in off, SUITE_SOUND included.

LOW PRIORITY. The browser and everything it starts are in one Windows job set to "below normal", so whatever a person is doing
goes first. The job also ends the browser when the tool that started it is stopped: a killed run used to leave its Chrome
running (two were found, one 21 hours old). SUITE_FAST=1 leaves the priority alone, for a run that measures speed.

A FEW AT A TIME. `turn()` is a place in a short line shared by every tool on the computer: one place for each four processors
(one busy suite was seen to use about two, and the rest is left for the person), and at least two. The first place is kept for
publishing (ship.py), so tests never hold up a publish. A stopped tool gives its place back by itself. SUITE_SLOTS changes it.

LEAVES NOTHING BEHIND (2026-12-30). The browser's temp folder is one of ours, and so is its profile when that is a new, empty folder in
the shared temp folder. Both go when the tool ends, or at the next tool's start if it was stopped (own_temp.py).

THE SERVER. Python's own `http.server` lets 5 connections wait and turns the rest away; a page here asks for about 100 files at
once, so a test could stall at random. `serve()` lets 256 wait, which is over twice what one page asks for.
"""
import atexit
import contextlib
import functools
import http.server
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import own_temp

QUIET_ARGS = ('--mute-audio',)
DEAF_ARGS = ('--use-fake-device-for-media-stream', '--block-new-web-contents')
DEAF = """(() => {
  const w = window;
  if (w.__voiceStarts) return;
  const starts = [];
  Object.defineProperty(w, '__voiceStarts', { value: starts });
  class StandInRecognition extends EventTarget {
    start() {
      const from = String(new Error().stack || '').split('\\n').slice(2, 5).map((s) => s.trim().replace(/https?:\\/\\/[^/]+\\//, '')).join(' < ');
      let to = starts;
      try { to = w.top.__voiceStarts || starts; } catch { /* a page inside another site's */ }
      to.push(from);
      const tell = (type, more) => { const e = Object.assign(new Event(type), more); this.dispatchEvent(e); if (typeof this['on' + type] === 'function') this['on' + type](e); };
      setTimeout(() => { tell('error', { error: 'not-allowed', message: 'a test browser hears nobody' }); tell('end'); }, 0);
    }
    stop() {}
    abort() {}
  }
  for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(w, k, { value: StandInRecognition, configurable: true, writable: true });
})();"""
HUSH = """(() => { try {
  const P = window.SpeechSynthesis && window.SpeechSynthesis.prototype;
  if (!P || !P.speak || P.speak.hushed) return;
  const real = P.speak;
  P.speak = function speak(u) { try { u.volume = 0; } catch { /* not an utterance: let the real one say so */ } return real.call(this, u); };
  P.speak.hushed = true;
} catch { /* no voices here */ } })();"""


def loud():
    return bool(os.environ.get('SUITE_SOUND'))


def hush_script():
    """What a page runs before its own scripts: HUSH, or nothing when somebody asked to hear it."""
    return '' if loud() else HUSH


def first_script():
    """What every page in a test browser runs before its own scripts: DEAF whatever is asked for, and HUSH unless somebody asked to hear."""
    return DEAF + hush_script()


def slots():
    try:
        return max(1, int(os.environ['SUITE_SLOTS']))
    except (KeyError, ValueError):
        return max(2, (os.cpu_count() or 4) // 4)


_job = None


def _low_job():
    """A Windows job: below-normal priority for all in it, and all of it ends when this program ends. None elsewhere."""
    global _job
    if _job is not None or os.name != 'nt':
        return _job
    import ctypes
    from ctypes import wintypes as w

    class Basic(ctypes.Structure):
        _fields_ = [('a', ctypes.c_int64), ('b', ctypes.c_int64), ('LimitFlags', w.DWORD), ('c', ctypes.c_size_t), ('d', ctypes.c_size_t),
                    ('e', w.DWORD), ('f', ctypes.c_size_t), ('PriorityClass', w.DWORD), ('g', w.DWORD)]

    class Extended(ctypes.Structure):
        _fields_ = [('Basic', Basic), ('io', ctypes.c_uint64 * 6), ('m', ctypes.c_size_t * 4)]

    k = ctypes.WinDLL('kernel32', use_last_error=True)
    k.CreateJobObjectW.restype = w.HANDLE
    k.CreateJobObjectW.argtypes = [ctypes.c_void_p, w.LPCWSTR]
    k.SetInformationJobObject.argtypes = [w.HANDLE, ctypes.c_int, ctypes.c_void_p, w.DWORD]
    k.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
    k.TerminateJobObject.argtypes = [w.HANDLE, w.UINT]
    job = k.CreateJobObjectW(None, None)
    info = Extended()
    info.Basic.LimitFlags = 0x2000                       # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    if not os.environ.get('SUITE_FAST'):
        info.Basic.LimitFlags |= 0x20                    # JOB_OBJECT_LIMIT_PRIORITY_CLASS
        info.Basic.PriorityClass = subprocess.BELOW_NORMAL_PRIORITY_CLASS
    if not job or not k.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info)):   # 9: extended limits
        return None
    _job = (k, job)
    return _job


def _own_profile(args):
    """A new, empty profile folder is this run's to remove. One with anything in it is somebody's, and is left alone."""
    for a in args:
        if str(a).startswith('--user-data-dir='):
            p = str(a).split('=', 1)[1]
            if os.path.isdir(p) and not os.listdir(p):
                own_temp.own(p)


def _end_browsers():
    """Windows ends them with this program anyway; a moment sooner lets their folders go too."""
    if _job:
        _job[0].TerminateJobObject(_job[1], 0)


_ends = False


def launch(args, **kw):
    """subprocess.Popen for a browser: muted, with no real microphone or camera, low priority, and it ends with this program."""
    args = list(args)
    args[1:1] = [a for a in DEAF_ARGS if a not in args and not (a == '--block-new-web-contents' and os.environ.get('SUITE_WINDOWS'))]
    if not loud():
        args[1:1] = [a for a in QUIET_ARGS if a not in args]
    kw.setdefault('stdout', subprocess.DEVNULL)
    kw.setdefault('stderr', subprocess.DEVNULL)
    if os.name == 'nt' and not os.environ.get('SUITE_FAST'):
        kw['creationflags'] = kw.get('creationflags', 0) | subprocess.BELOW_NORMAL_PRIORITY_CLASS
    _own_profile(args)
    kw['env'] = own_temp.env(kw.get('env'))
    global _ends
    if not _ends:                                         # after own_temp's, so it runs before it
        atexit.register(_end_browsers)
        _ends = True
    proc = subprocess.Popen(args, **kw)
    job = _low_job()
    if job:
        job[0].AssignProcessToJobObject(job[1], int(proc._handle))
    return proc


def _try_lock(f):
    try:
        if os.name == 'nt':
            import msvcrt
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return True
    except OSError:
        return False


@contextlib.contextmanager
def turn(say=print, folder=None):
    """Wait for a place in the line, hold it, give it back. The system gives it back too if this program is stopped."""
    n = slots()
    first = 0 if os.environ.get('NIMROD_SHIP') or n == 1 else 1
    folder = folder or own_temp.root()                    # the shared one, whatever this program's own TEMP is: it is one line for all
    held, told = None, False
    while held is None:
        for i in range(first, n):
            f = open(os.path.join(folder, f'nimrod_browser_turn_{i}.lock'), 'a+b')
            f.seek(0)
            if _try_lock(f):
                held = f
                break
            f.close()
        if held is None:
            if not told and say:
                say(f'waiting for a turn: {n - first} other test run(s) are busy on this computer')
                told = True
            time.sleep(0.5)
    try:
        yield
    finally:
        held.close()                                      # closing the file gives the place back


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 256
    daemon_threads = True


class _Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript'}

    def log_message(self, *a):
        pass


def serve(folder, port=0):
    """A folder on 127.0.0.1. The caller runs `.serve_forever()`, in a thread or not; `.server_port` says which port."""
    return Server(('127.0.0.1', port), functools.partial(_Quiet, directory=os.path.abspath(folder)))


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser(description='Serve a folder to a test browser. Everything else here is for other tools to import.')
    ap.add_argument('--serve', required=True, metavar='FOLDER')
    ap.add_argument('--port', type=int, default=0, help='any free one unless given')
    a = ap.parse_args()
    srv = serve(a.serve, a.port)
    print(f'http://127.0.0.1:{srv.server_port}  serving {os.path.abspath(a.serve)}', flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)
