"""What somebody saved as a module in the Module Maker (row 2.878), for every dashboard on their login.

It was kept on the dashboard it was made on, so no other dashboard could offer it. A row for each PERSON was the other way:
no new route, but something built under one name would not be offered on a dashboard made for somebody else on the same login.

ON A DASHBOARD SOMEBODY SHARES WITH YOU (Mike, 2026-12-31: yes, with a notice that it is custom, and a lock for children): the one
that a panel there shows, and no other of theirs. `shown` finds it by the panel, so there is still no asking for one by its name.
It can only be read. THE LOCK is the visiting login's: `may_show`. It keeps the thing from being sent at all, not only from being drawn.
On a kid's login ("This is a kid", said there or on the card of the login that set it up) only the grown-up who set it up can turn
these on, from their own login; the kid can still turn them off. Until 2026-12-31 the kid's own login could turn them on, which is no lock.
A login is a kid's when EITHER says so, so a kid who takes the mark off on their own login changes nothing here. What this does not
stop: a kid who ends the connection with that grown-up and takes the mark off. The grown-up is told when a connection ends.

*** OTHERWISE ONLY EVER THE SIGNED-IN LOGIN'S OWN ROW. *** The routes (app.py /api/me/made) take no id of anybody, so there is nothing to
ask for but your own. Somebody a dashboard is shared with is on another login, and gets their own row, not this one.
A SCREEN IN A ROOM READS IT AND DOES NOT WRITE IT: it plays what is on it, and anybody walking past can press it.

This checks the shape only. What is inside a project is checked by the page that plays it (client/maker_made.js readMade), and
its size and what may be kept at all by storage_line.py.
"""
from __future__ import annotations

import re

MADE_ROW = "made-modules"
FORMAT = "nimrod.made.v1"        # client/maker_made.js MADE_FORMAT
MOST = 30                        # client/maker_made.js MADE_MAX
OTHERS_ROW = "others-built"      # on the visiting login: { show: true | false, by?: the grown-up's login that said so }, and empty until somebody chooses
_KEY = re.compile(r"^made_[A-Za-z0-9_-]{1,60}$")


def may_show(row, kid: bool, grown_ups=()) -> bool:
    """May this login be shown what somebody else built? What was chosen counts, and until then yes. For a kid, only a yes from
    one of `grown_ups` (the logins that set this one up and are still connected with it)."""
    row = row if isinstance(row, dict) else {}
    if kid:
        return row.get("show") is True and row.get("by") in tuple(grown_ups)
    return row.get("show") is not False


def shown(panel, login_row, dashboard_row) -> dict | None:
    """The one that a panel shows: { id, module }, or None. From the owner's login, or beside the projects where the first ones were."""
    what = panel.get("what") if isinstance(panel, dict) else None
    if not isinstance(what, str) or not _KEY.fullmatch(f"made_{what}"):
        return None
    for row in (login_row, dashboard_row):
        got = row.get(f"made_{what}") if isinstance(row, dict) else None
        if isinstance(got, dict) and got.get("format") == FORMAT and isinstance(got.get("project"), dict):
            return {"id": what, "module": got}
    return None


def clean_made(data) -> dict:
    """A row to save, or ValueError saying what is wrong. One that is null was deleted, and is left out."""
    if not isinstance(data, dict):
        raise ValueError("the saved modules must be an object")
    out = {}
    for k, v in data.items():
        if v is None:
            continue
        if not _KEY.fullmatch(k) or not isinstance(v, dict) or v.get("format") != FORMAT or not isinstance(v.get("project"), dict):
            raise ValueError("that is not a saved module")
        at = v.get("at")
        out[k] = {"format": FORMAT, "at": at if isinstance(at, (int, float)) and not isinstance(at, bool) else 0, "project": v["project"]}
    if len(out) > MOST:
        raise ValueError(f"{MOST} saved modules is the most")
    return out
