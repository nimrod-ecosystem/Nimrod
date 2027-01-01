"""local_ai.py - MAY AN AI OF THIS COMPUTER'S OWN WORK NOW, and its desk in the AI office (Mike, 2026-12-31: "I never see them in
the AI office ... hopefully doing something").

The models are Ollama's. One only starts when ALL of these hold (`may_work`), and is put out of memory as soon as one does not:
  * a person turned it on for this computer (`on`, off to begin with);
  * nobody has touched the keyboard or mouse for `away_min` minutes;
  * the voice helper answers (`voice`): people talk to the house through it, so it comes first;
  * after loading the model, `keep_free_gb` is still free. Counted in memory AND in what Windows has left to promise (the page file
    included), the smaller of the two: programs are ended when the second runs out.
It is asked between jobs, not in the middle of one: an answer here takes under a minute (model_worker.py MAX_TOKENS).

THE IDLE SIGN is {idle, since}, for a computer, in the shape a screen's own has (client/screen_idle.js: `since` in milliseconds, when `idle`
last changed). It does not replace that one: a screen nobody uses says nothing about the memory of the computer the AI runs on.

Settings: ~/.nimrod_team/local_ai.json, any of DEFAULTS, and `names`: {"qwen2.5:3b": "the name it picked"}.

  py -3.13 -m team.local_ai          say whether one may work here now, and why not. Loads nothing.
"""
from __future__ import annotations

import ctypes
import hashlib
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from team.model_worker import OLLAMA
from team.threads import AI_NAME, kept_salt

HOME = Path.home() / '.nimrod_team'
DEFAULTS = {
    'on': False,
    'away_min': 5,          # a guess: long enough to have left the room, and a model takes one to two minutes to load
    'keep_free_gb': 2.0,    # a guess, to be measured with one watched run: this computer ran out on 2026-12-29
    'voice': 'http://127.0.0.1:8797/health',      # the speech program's own address; '' where there is none to protect
}
OVER = 1.2          # a model in memory against its file: its working space beside it. A guess until measured.
NOW_OLD_S = 600     # a mark this old was left by a worker that ended badly: a job's own lease (store.py lease_s)
LOOK_S = 30         # how often Ollama is asked what it has: that list changes when somebody downloads one
GB = 1024 ** 3


def settings(file=None) -> dict:
    try:
        got = json.loads(Path(file or HOME / 'local_ai.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        got = {}
    got = got if isinstance(got, dict) else {}
    out = dict(DEFAULTS)
    out['on'] = got.get('on') is True
    for k in ('away_min', 'keep_free_gb'):
        if isinstance(got.get(k), (int, float)) and not isinstance(got[k], bool) and got[k] >= 0:
            out[k] = got[k]
    if isinstance(got.get('voice'), str):
        out['voice'] = got['voice']
    names = got.get('names') if isinstance(got.get('names'), dict) else {}
    out['names'] = {k: v for k, v in names.items() if isinstance(v, str) and AI_NAME.fullmatch(v)}
    return out


def away_s() -> float | None:
    """Seconds since anybody touched the keyboard or mouse. None: this computer cannot say."""
    if sys.platform != 'win32':
        return None
    class Last(ctypes.Structure):
        _fields_ = [('size', ctypes.c_uint), ('at', ctypes.c_uint)]
    last = Last(ctypes.sizeof(Last), 0)
    if not ctypes.windll.user32.GetLastInputInfo(ctypes.byref(last)):
        return None
    return ((ctypes.windll.kernel32.GetTickCount() - last.at) & 0xFFFFFFFF) / 1000      # both wrap after 49 days


def free_bytes() -> int | None:
    """What a program could still take. None: this computer cannot say."""
    if sys.platform == 'win32':
        class Mem(ctypes.Structure):
            _fields_ = [('size', ctypes.c_ulong), ('load', ctypes.c_ulong)] + [(n, ctypes.c_ulonglong) for n in (
                'total', 'free', 'total_page', 'free_page', 'total_virtual', 'free_virtual', 'extended')]
        m = Mem()
        m.size = ctypes.sizeof(Mem)
        return min(m.free, m.free_page) if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)) else None
    try:
        got = re.search(r'^MemAvailable:\s+(\d+) kB', Path('/proc/meminfo').read_text(), re.M)
    except OSError:
        return None
    return int(got[1]) * 1024 if got else None


def answers(url: str, timeout: float = 3) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.status == 200
    except (urllib.error.URLError, OSError, ValueError):
        return False


def may_work(size: int, loaded: bool, s: dict, *, away, free, voice_ok) -> tuple[bool, str]:
    """(may it, and if not why). `away` and `free` may be None: what is not known counts as no. PURE."""
    if not s['on']:
        return False, 'off'
    if away is None or away < s['away_min'] * 60:
        return False, 'in use'
    if s['voice'] and not voice_ok:
        return False, 'the voice helper is not answering'
    if free is None or free - (0 if loaded else size * OVER) < s['keep_free_gb'] * GB:
        return False, 'not enough memory'
    return True, ''


def label(model: str) -> str:
    """'qwen2.5:3b' -> 'Qwen 3B': what a desk says until the model has a name. PURE."""
    family, _, tag = str(model).partition(':')
    family = re.match(r'[A-Za-z]*', family.rsplit('/', 1)[-1])[0].capitalize()
    size = re.match(r'[\d.]+[bm]\b', tag, re.I)
    words = f"{family or 'Local AI'} {size[0].upper() if size else ''}".strip()
    return words if AI_NAME.fullmatch(words) else family or 'Local AI'


def _get(path: str, base: str = OLLAMA) -> dict:
    with urllib.request.urlopen(base + path, timeout=2) as r:
        return json.loads(r.read())


class LocalAIs:
    """The models here that can talk. `get(path)` reads Ollama; nothing here loads one."""

    def __init__(self, *, get=_get, now=time.time, folder=None, salt=None):
        self.get, self.now, self.folder = get, now, Path(folder or HOME)
        self.salt = salt or kept_salt()
        self._at, self._models = None, []

    def settings(self) -> dict:
        return settings(self.folder / 'local_ai.json')

    def models(self) -> list[dict]:
        """[{name, size}], the smallest first; [] with no Ollama."""
        t = self.now()
        if self._at is None or not 0 <= t - self._at < LOOK_S:
            try:
                got = self.get('/api/tags').get('models') or []
                self._models = sorted(({'name': m['name'], 'size': int(m['size'])} for m in got
                                       if 'completion' in (m.get('capabilities') or ['completion']) and 'embed' not in m['name']), key=lambda m: m['size'])
            except (OSError, ValueError, KeyError, TypeError, AttributeError):
                self._models = []
            self._at = t
        return self._models

    def loaded(self, model: str) -> bool:
        try:
            return any(m.get('name') == model for m in self.get('/api/ps').get('models') or [])
        except (OSError, ValueError, AttributeError):
            return False

    def may(self, model: str, *, away=away_s, free=free_bytes, voice=answers) -> tuple[bool, str]:
        s, size = self.settings(), next((m['size'] for m in self.models() if m['name'] == model), None)
        if size is None:
            return False, 'not on this computer'
        return may_work(size, self.loaded(model), s, away=away(), free=free(), voice_ok=not s['voice'] or voice(s['voice']))

    def say(self, model: str, state: str | None) -> None:
        """What this model is doing, for its desk: 'working', 'room' (it has work and gives way), or None."""
        f = self.folder / 'local_ai_now.json'
        if state is None:
            f.unlink(missing_ok=True)
            return
        self.folder.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps({'model': model, 'state': state, 'at': self.now()}), encoding='utf-8')

    def _now(self) -> dict:
        try:
            got = json.loads((self.folder / 'local_ai_now.json').read_text(encoding='utf-8'))
            return got if 0 <= self.now() - got['at'] < NOW_OLD_S else {}
        except (OSError, ValueError, KeyError, TypeError):
            return {}

    def __call__(self, names: bool = False) -> list[dict]:
        """A desk each, in the shape of a thread's (threads.py), with `local`; `room` for one that gives way."""
        now, called, out = self._now(), self.settings()['names'], []
        for m in self.models():
            mine = now.get('state') if now.get('model') == m['name'] else None
            who = hashlib.sha256(f"{self.salt}/local/{m['name']}".encode()).hexdigest()[:8]
            out.append({'id': who, 'state': 'working' if mine == 'working' else 'resting', 'work': 'other', 'local': True,
                        **({'room': True} if mine == 'room' else {}), **(self._called(m['name'], called) if names else {})})
        return out

    @staticmethod
    def _called(model: str, called: dict) -> dict:
        """The name it goes by; once that is its own, which model it is goes on the small line under it."""
        mine = called.get(model)
        return {'ai': mine, 'on': f"{label(model)}, a local AI"} if mine else {'ai': label(model)}


class Gate:
    """For a worker whose jobs a local model does (worker.py --model): asked before each job; puts the model away when it may not."""

    def __init__(self, model: str, ais: LocalAIs, *, post=None, may=None):
        self.model, self.ais = model, ais
        self.post = post or self._post
        self._may = may or (lambda: ais.may(model))
        self.why = ''

    @staticmethod
    def _post(path: str, body: dict) -> None:
        req = urllib.request.Request(OLLAMA + path, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
        urllib.request.urlopen(req, timeout=30).close()

    def ready(self) -> bool:
        ok, self.why = self._may()
        if not ok and self.ais.loaded(self.model):        # asked only of one that is loaded: the same request would load it otherwise
            try:
                self.post('/api/generate', {'model': self.model, 'keep_alive': 0})
            except (OSError, ValueError):
                pass
        return ok


def idle_sign(need_s: float, *, away=away_s, now=time.time) -> dict:
    """{idle, since}: nobody has used this computer for `need_s`, and since when that is so. In use: no `since`, because when that began is not
    known here. Where nothing can be told, {idle: True}, as before there was a sign."""
    a = away()
    return {'idle': True} if a is None else {'idle': False} if a < need_s else {'idle': True, 'since': round((now() - a + need_s) * 1000)}


def main() -> int:
    ais = LocalAIs()
    if not ais.models():
        print('No local AI found: Ollama is not running here, or has no model that can talk.')
        return 1
    free, away = free_bytes(), away_s()
    print(f"free memory: {'not known' if free is None else f'{free / GB:.1f} GB'}; last used: {'not known' if away is None else f'{away / 60:.0f} min ago'}")
    for m in ais.models():
        ok, why = ais.may(m['name'])
        print(f"{m['name']} ({m['size'] / GB:.1f} GB): {'may work now' if ok else 'not now: ' + why}")
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
