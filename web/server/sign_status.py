"""sign_status.py - WHAT A SIGN BESIDE A PERSON'S SCREENS SAYS (2026-12-27).

Mike, about the Puzzle sign on his Dial: "if there's a notification, like you can go to Do Not Disturb or whatever and
scroll that instead." The Dial asks GET /api/device/sign/<person> (app.py) every few seconds and scrolls the answer in
place of its own message while there is one.

ONLY A STATUS WORD, NEVER A NAME, A COUNT OR THE WORDS OF A MESSAGE. A sign can be read by anybody in the room, so it
says what kind of thing is going on and nothing about who or what. One status today:
    "dnd"   a Do not disturb is ON (not its warning, not asking, not paused).
WHOSE: `who` (the device's own setting, sent with the question). "anyone" (the default): anybody on the account that
owns the person asked about, as the screens show it (dnd_host.js shows every person on the account: its `people` is
the account's people list, store.people_rows, joined cards included, each row read as the screens read it). "person":
only the person asked about. Mike has not ruled on which he wants (asked 2026-12-27); "anyone" is the coordinator's
pick, so the sign agrees with the screen beside it.
A call and an emergency live on the screen, not on the server, so they are not here yet; the answer is a dict so they
(and the concert stage's sign cue) can be added without changing what a device already reads.

THE PHASE RULE IS dnd.js dndNow(), copied for the server, as the server has no copy of the screen's code. Only the part
that decides "on" is needed. test_sign_status.py holds the two to the same constants (WARN_MAX, the default warnMin) by
reading dnd.js, so a change there that this file does not follow fails a test.
"""
from __future__ import annotations

import math

MINUTE_MS = 60 * 1000
WARN_MAX = 60            # dnd.js WARN_MAX
WARN_MIN_DEFAULT = 2     # dnd.js DND_DEFAULTS.warnMin


WHO = ("anyone", "person")


def _num(v, lo, hi, d):
    """dnd.js's num(): Math.round (half up, so floor(x + 0.5), not Python's half-to-even), in range, else `d`."""
    try:
        f = float(v)
    except (TypeError, ValueError):
        return d
    if not math.isfinite(f):
        return d
    n = math.floor(f + 0.5)
    return n if lo <= n <= hi else d


def _finite(v) -> bool:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return False
    return f == f and f not in (float("inf"), float("-inf"))


def dnd_on(row, now_ms: float) -> bool:
    """True when a Do not disturb row (the person's state key 'dnd') is ON at `now_ms`, as dnd.js dndNow says. PURE."""
    r = row if isinstance(row, dict) else {}
    phase = r.get("phase")
    if phase == "on":
        return True
    if phase == "warning" and _finite(r.get("startsAt")):
        return now_ms >= float(r["startsAt"])
    if phase == "paused" and r.get("pausedUntil") not in (None, "") and _finite(r.get("pausedUntil")):
        at = float(r["pausedUntil"]) + _num(r.get("warnMin"), 1, WARN_MAX, WARN_MIN_DEFAULT) * MINUTE_MS
        return now_ms >= at
    return False


def sign_status(dnd_rows, now_ms: float) -> dict:
    """The whole answer for a device: {"status": "dnd" | ""}, "dnd" when any of the rows is on. PURE."""
    rows = dnd_rows if isinstance(dnd_rows, (list, tuple)) else [dnd_rows]
    return {"status": "dnd" if any(dnd_on(r, now_ms) for r in rows) else ""}
