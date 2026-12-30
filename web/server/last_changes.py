"""last_changes.py - THE LAST CHANGES OF A PAGE THAT IS CLOSING, put on a settings row. The rules, pure.

    PATCH <any settings row's address>   {"changes": {key: value}, "was": {key: [values]}}

A page saves a row whole, naming the version it is put on (PUT); refused, it puts its change on the row as it now is, and asks
again. A page being closed cannot ask again, so a change made a moment before was lost whenever its own earlier save, or
another device's, got in first. So a closing page sends only what it changed, with the values it last knew there to be, and it
is put on the row here.

*** AN OLD CHANGE DOES NOT GO OVER A NEWER ONE. *** A setting is taken only where the row still has a value the page knew: what
it last read, or what it had itself just sent. One somebody has changed meanwhile is left as they made it.

*** WHO MAY REACH SOMEBODY IS NOT CHANGED THIS WAY. *** Those are saved with somebody watching (access_save.js), and are left
alone here even when a page sends them.

app.py is the door: it reads and saves through the same two routes a page uses, so every rule about who may stays theirs.
"""
from __future__ import annotations

import json

import page_visits
from screen_access import ACCESS_LISTS

# Another save can get in between the read and the write here. Each try is one read and one write on the site's own database,
# so five are over in well under a second; a row busier than that is being written by something still open, which can ask again.
TRIES = 5
NEVER_LATE = frozenset({*ACCESS_LISTS, page_visits.WHO_KEY, page_visits.PICKED_KEY})


def _same(a, b) -> bool:
    return json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


def _seen(sections) -> list:
    """Which parts of a page are open to visitors, by id."""
    return sorted(str(s.get("id")) for s in sections if isinstance(s, dict) and page_visits.seen_by(s) == "visitors") \
        if isinstance(sections, list) else []


def laid_on(row: dict | None, changes: dict, was: dict) -> tuple[dict, list[str]]:
    """(the row with what may be put on it, the settings left alone). PURE. No value and null are the same thing."""
    out, left = dict(row or {}), []
    for k, v in changes.items():
        now, known = out.get(k), was.get(k)
        if _same(now, v):
            continue
        ok = k not in NEVER_LATE and any(_same(now, w) for w in (known if isinstance(known, list) else []))
        if ok and k == "sections" and _seen(now) != _seen(v):
            ok = False
        if ok:
            out[k] = v
        else:
            left.append(k)
    return out, left
