"""What somebody saved as a module in the Module Maker (row 2.878), for every dashboard on their login.

It was kept on the dashboard it was made on, so no other dashboard could offer it. A row for each PERSON was the other way:
no new route, but something built under one name would not be offered on a dashboard made for somebody else on the same login.

*** ONLY EVER THE SIGNED-IN LOGIN'S OWN ROW. *** The routes (app.py /api/me/made) take no id of anybody, so there is nothing to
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
_KEY = re.compile(r"^made_[A-Za-z0-9_-]{1,60}$")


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
