"""The account's speech checker (2026-12-10): ONE computer that checks what every screen on the login hears.

Mike: "I don't like the idea of having to go to every device to set where it checks. Wouldn't it make more sense to set
up my device as the checker for everything and then uncheck [one screen]." Until now the checker ("Then check what it
heard with: Another computer", speech_engines.js) was a PERSON's setting, typed again for every person. This row holds
it once, for the whole login, in the account's own row (app.ACCOUNT_SCOPE), so one change reaches every screen.

WHAT IS IN IT:
  url    the checker's address. wss:// (a secure page may only reach another computer that way; speech_engines.js
         `addressRefusal` says why) or ws:// (kept, as the person's own row keeps it, and warned about there). Empty: no
         checker, and every screen behaves exactly as before.
  name   what the screens call it ("The desktop upstairs"). Empty: "The account's speech checker".
  key    its pass phrase, when the speech program has one. Every screen on the login needs it to be let in, so every
         screen on the login may read it - the same reach the person's own row already gives it.
  off    the screens that do NOT use it: their screen ids (the device key ids of GET /api/screens). Unticking is per
         screen, because the thing that differs is the room (one with a computer that should keep its own sound).

WHICH SCREENS USE IT, AND WHO WINS (the rule itself is the client's, speech_engines.js `withAccountChecker`): a screen
that signs in with its own key (a room's screen), not unticked, showing a person who has not chosen a checker of their
own. A person's own choice in "Then check what it heard with" (even "Nothing more") is theirs and wins. A browser that a
person signed into is that person's own computer and keeps its own settings: the checker's own computer would otherwise
send every sentence to itself a second time.

WHO MAY CHANGE IT: a person, not a screen in a room (app._screen_may_change, the same line as renaming a screen). Where a
room's sound is sent is not something anybody walking past should be able to change. Every screen may READ it.

THE LIMITS (storage limits, argued): an address of up to 300 characters (a Tailscale name with a path is under 100; 300
leaves room for any real one), a name of up to 40 (a screen's name is), a pass phrase of up to 200 (the speech program
takes any length; this is a bound on the row), and up to 100 unticked screens (far past any household; one row stays
small, quota.py).
"""
from __future__ import annotations

import re

CHECKER_ROW = "speech-checker"
URL_MAX = 300
NAME_MAX = 40
KEY_MAX = 200
OFF_MAX = 100
_WS_URL = re.compile(r"^wss?://[^\s]+$", re.I)
_SCREEN_ID = re.compile(r"^[A-Za-z0-9_-]{1,80}$")
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")

EMPTY = {"url": "", "name": "", "key": "", "off": []}


def _text(v, cap: int, what: str) -> str:
    if v is None:
        return ""
    if not isinstance(v, str):
        raise ValueError(f"{what} must be text")
    s = re.sub(r"\s+", " ", v).strip()
    if len(s) > cap:
        raise ValueError(f"{what} is longer than {cap} characters")
    if _CONTROL.search(s):
        raise ValueError(f"{what} holds a control character")
    return s


def clean_checker(data) -> dict:
    """A row to save, or ValueError saying what is wrong. Unknown fields are dropped."""
    if not isinstance(data, dict):
        raise ValueError("the speech checker must be an object")
    url = _text(data.get("url"), URL_MAX, "the address")
    if url and not _WS_URL.match(url):
        raise ValueError("the address must start with wss:// (or ws://)")
    off = data.get("off", [])
    if off is None:
        off = []
    if not isinstance(off, list):
        raise ValueError("off must be a list of screen ids")
    seen = []
    for x in off:
        if isinstance(x, str) and _SCREEN_ID.fullmatch(x) and x not in seen:
            seen.append(x)
    if len(seen) > OFF_MAX:
        raise ValueError(f"more than {OFF_MAX} screens unticked")
    # The pass phrase is kept as typed (spaces can be part of one), only bounded and free of control characters.
    key = data.get("key", "")
    if key is None:
        key = ""
    if not isinstance(key, str):
        raise ValueError("the pass phrase must be text")
    if len(key) > KEY_MAX:
        raise ValueError(f"the pass phrase is longer than {KEY_MAX} characters")
    if _CONTROL.search(key):
        raise ValueError("the pass phrase holds a control character")
    return {"url": url, "name": _text(data.get("name"), NAME_MAX, "the name"), "key": key, "off": seen}


def checker_view(data) -> dict:
    """What a GET returns: the saved row, or the empty one when nothing (or nothing readable) was saved."""
    try:
        return clean_checker(data) if data else dict(EMPTY)
    except ValueError:
        return dict(EMPTY)
