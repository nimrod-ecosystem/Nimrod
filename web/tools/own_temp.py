"""Temporary folders that go away: each belongs to the program that made it, and is removed when that program ends.

Why (2026-12-30): in a week, test runs here left about 24 GB behind on a disk with 10 GB free. Tests never removed what they made, and
the test browser leaves its own downloads and scratch folders in the shared temp folder each time it is stopped.

    import own_temp
    d = own_temp.folder('nimrod_ship_')       instead of tempfile.mkdtemp(prefix='nimrod_ship_'); removed when this program ends
    own_temp.remove(d)                        sooner, if you like
    subprocess.run(..., env=own_temp.env())   whatever that program leaves in "the temp folder" lands in a folder of ours

AFTER A CRASH. A small lock file beside the shared temp folder's other files names each folder, and its owner holds it locked. The
system lets go of the lock when the owner ends, however it ends, so the next program to make a folder removes what a stopped one left.

IN USE. A folder whose lock is held is left alone. On Windows a folder with any file still open in it cannot be renamed, so each one
is renamed first and left whole if that fails: a program that outlived the one that started it keeps its files.
"""
import atexit
import os
import shutil
import stat
import sys
import tempfile
import time
import uuid

ROOT_KEY = 'NIMROD_TEMP_ROOT'                             # the shared temp folder, for a program whose own TEMP is one of ours
LOCK_START, LOCK_END = 'nimrod_own_', '.lock'
GOING = '.going'
LOCK_AT = 1 << 20                                         # past the words, so a locked file can still be read on Windows

_held = {}                                                # folder -> its open, locked file
_envs = {}


def _full(path):
    """One spelling for one folder: Windows also has a short one (CHRIST~1), and two programs may be given one each."""
    return os.path.realpath(path)


def root():
    return _full(os.environ.get(ROOT_KEY) or tempfile.gettempdir())


def _lock(f):
    f.seek(LOCK_AT)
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


def _ours(path):
    """Only a folder directly in the shared temp folder is ever removed, whatever a lock file says."""
    same = os.path.normcase
    if not path or os.path.islink(path) or os.path.isjunction(path):
        return False
    return same(os.path.dirname(_full(path))) == same(root())


def _rmtree(path):
    def again(fn, p, _err):                               # git writes its objects read-only, which Windows will not delete
        try:
            os.chmod(p, stat.S_IWRITE | stat.S_IREAD | stat.S_IEXEC)
            fn(p)
        except OSError:
            pass
    shutil.rmtree(path, **({'onexc': again} if sys.version_info >= (3, 12) else {'onerror': again}))


def remove_if_free(path):
    """Remove a folder in the shared temp folder unless something has a file open in it. True when it is gone."""
    if not _ours(path):
        return False
    going = path + GOING
    if os.path.isdir(path):
        try:
            os.rename(path, going)
        except OSError:
            return False
    if os.path.isdir(going):
        _rmtree(going)
    return not os.path.exists(path) and not os.path.exists(going)


def own(path):
    """This program's from now on: removed when it ends. For a folder something else has just made."""
    path = _full(path)
    if path in _held or not _ours(path):
        return path
    while True:
        f = open(os.path.join(root(), LOCK_START + uuid.uuid4().hex + LOCK_END), 'x+b')
        if _lock(f):
            break
        f.close()                                         # a sweep got to it first: it is empty, so the sweep removes it
    f.seek(0)
    f.write(path.encode('utf-8'))
    f.flush()
    if not _held:
        atexit.register(_at_exit)
    _held[path] = f
    return path


def folder(prefix='nimrod_run_'):
    first = not _held
    path = os.path.join(root(), prefix + uuid.uuid4().hex[:12])
    own(path)                                             # the lock first, so there is no moment when the folder has no owner
    os.mkdir(path, 0o700)
    if first:
        sweep()
    return path


def env(base=None):
    """The environment for a program that leaves things in the temp folder: its temp folder is one of ours (one for each program)."""
    if 'temp' not in _envs or not os.path.isdir(_envs['temp']):
        _envs['temp'] = folder('nimrod_temp_')
    d = _envs['temp']
    return {**(os.environ if base is None else base), 'TEMP': d, 'TMP': d, 'TMPDIR': d, ROOT_KEY: root()}


def remove(path, wait=0):
    """Remove a folder this program owns, trying for `wait` seconds. One still in use is tried again at the end."""
    path = _full(path)
    until = time.monotonic() + wait
    while not (gone := remove_if_free(path)) and time.monotonic() < until:
        time.sleep(0.2)
    if gone and path in _held:                            # not gone: tried again at the end, and by the next program after that
        f = _held.pop(path)
        f.close()
        _unlink(f.name)
    return gone


def _unlink(p):
    try:
        os.unlink(p)
    except OSError:
        pass


def _at_exit():
    until = time.monotonic() + 5                          # Windows holds a browser's files for a moment after it ends; seen under 2 s
    for path in list(_held):
        remove(path, max(0, until - time.monotonic()))


def sweep():
    """Remove what stopped programs left. Returns the folders removed."""
    done = []
    here = root()
    for name in os.listdir(here):
        if not (name.startswith(LOCK_START) and name.endswith(LOCK_END)):
            continue
        lock = os.path.join(here, name)
        try:
            f = open(lock, 'r+b')
        except OSError:
            continue
        with f:
            if not _lock(f):
                continue
            f.seek(0)
            path = f.read().decode('utf-8', 'replace')
            gone = not _ours(path) or remove_if_free(path)
        if gone:
            _unlink(lock)
            if _ours(path):
                done.append(path)
    return done
