"""report.py - THIS COMPUTER TELLS THE SITE WHAT ITS AIs ARE DOING, so the AI office is on every screen of the account.

Mike, 2026-12-30: "that should just be set up by account ... so I don't have to go to each screen and set it."

It goes with the coordinator's --threads, and only on a computer whose Nimrod helper is paired with an account: the helper's own key
(nimrod_helper/nimrod_mcp.py read_key) is used from where it already is, sent to the site it was given by and nowhere else, and never
logged. `--no-report` turns it off.

WHAT IS SENT: `told` below, and nothing more. For each AI a made-up id, a state and a kind of work; for each station its count; who
holds the shared thing. No chat's address, and no title unless somebody signed in turned names on for the account (or it is the site owner's): the site's answer to
each report says so (`names`), and until it does they are not even asked for. A private title is never sent (threads.py). The site keeps
the last report in memory (server/office_board.py).
Tested: test_office.py.
"""
from __future__ import annotations

import threading
import time

PATH = '/api/office/report'
LOOK_S = 5          # how often it looks for a change: the coordinator's own sweep
EVERY_S = 60        # with nothing changed, still said this often, so the site knows this computer is on (office_board.py OLD_S)
AFTER_NO_S = 60     # and this long after a refusal or no answer, so a site that is down is not asked every five seconds


def _one(t: dict, names: bool) -> dict:
    return {k: t[k] for k in ('id', 'state', 'work', 'local', 'room', *(('ai', 'look', 'on', 'name', 'private') if names else ())) if k in t}


def told(view: dict, names: bool = False) -> dict:
    """The parts of the office's answer the site is told. PURE."""
    out = {'stations': {k: {'done': v['done'], 'of': v['of']} for k, v in view['stations'].items()},
           'baton': view['baton'], 'waiting': list(view['waiting'])}
    if view.get('threads') is not None:
        out['threads'] = [_one(t, names) for t in view['threads']]
    return out


def _helper_key():
    from nimrod_helper.nimrod_mcp import read_key
    return read_key()


def _send(*a, **kw):
    from nimrod_helper.nimrod_mcp import http_json
    return http_json(*a, **kw)


class Reporter:
    """`office(names)` gives the view; `key()` the helper's {site, key} or None, asked each time, so pairing later needs no restart."""

    def __init__(self, office, *, key=_helper_key, http=_send, now=time.monotonic, say=print):
        self.office, self.key, self.http, self.now, self.say = office, key, http, now, say
        self.names = False
        self._last, self._at, self._not_before, self._said = None, None, None, ''

    def _tell(self, words: str) -> None:
        if words != self._said:          # once for each change, not every minute
            self._said = words
            self.say(f'office report: {words}')

    def look(self) -> bool:
        """Send if there is something to say. True when the site took it. Never raises."""
        t = self.now()
        if self._not_before is not None and t < self._not_before:
            return False
        try:
            own = self.key()
            if not own:
                self._tell('not sent, the helper here is not paired with an account')
                return False
            body = told(self.office(self.names), self.names)
            if body == self._last and t - self._at < EVERY_S:
                return False
            status, got = self.http('POST', own['site'].rstrip('/') + PATH, body, {'X-Device-Key': own['key']})
        except Exception as err:  # noqa: BLE001 - the coordinator goes on whatever happens here
            status = type(err).__name__
        if status == 200:
            self._last, self._at, self._not_before = body, t, None
            self.names = isinstance(got, dict) and got.get('names') is True
            self._tell('the site has it')
            return True
        self._last, self._not_before = None, t + AFTER_NO_S
        self._tell(f'not taken ({status})')
        return False

    def run(self, stop: threading.Event) -> None:
        while not stop.wait(LOOK_S):
            self.look()
