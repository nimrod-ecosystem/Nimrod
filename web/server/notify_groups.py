"""Notification groups (notifications step 3, note HI 3; Mike named "notification groups").

A group is a NAMED LIST OF THE ACCOUNT'S OWN PEOPLE ("Upstairs", "Everybody"): sending to it sends one notification to
each person on it (the client does the sending, one append to each person's own mailbox, as for one person). The list
is the account's, not one person's: it lives in the account's own row (app.ACCOUNT_SCOPE), so every screen on the
login offers the same groups and one change reaches them all.

WHO MAY BE ON ONE: only people this account looks after (a row with no `home_id`). A card for somebody whose profile
lives on another login is not reachable this way: their screens read their own login's mailbox, not this card's, so a
notification sent there would reach nobody. Any other id is dropped, silently - a person removed since the list was
read, or a card - rather than failing the whole save; nothing is learnt from it, as only this account's ids are kept.

THE LIMITS (storage limits, not product rules; argued): GROUPS_MAX 40 and NAME_MAX 40. A household's groups are a
handful; the cap is there so one row cannot grow without bound (the site keeps a login's rows small, quota.py), and 40
is far past any household Mike has described. Changing either is a one-line change here and in notify.js.
"""
from __future__ import annotations

import re

GROUPS_ROW = "notify-groups"
GROUPS_MAX = 40
NAME_MAX = 40
_GROUP_ID = re.compile(r"^[a-z0-9-]{1,40}$")
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


def clean_name(v) -> str:
    """A group's name: trimmed, inner runs of space made one; 1..NAME_MAX characters; no control characters."""
    if not isinstance(v, str):
        raise ValueError("a group needs a name")
    s = " ".join(v.split())
    if not s:
        raise ValueError("a group needs a name")
    if _CONTROL.search(s):
        raise ValueError("a group's name cannot hold control characters")
    if len(s) > NAME_MAX:
        raise ValueError(f"a group's name is at most {NAME_MAX} characters")
    return s


def clean_groups(data, own_ids) -> dict:
    """The row to keep, from what a client sent. `own_ids`: the ids of the people this account looks after.

    Raises ValueError (said to the client as a 400) for a shape that is not a list of groups, a bad id or name, a
    repeated id, or more than GROUPS_MAX groups. People not in `own_ids` are dropped (see the module's header)."""
    if not isinstance(data, dict):
        raise ValueError("groups must be an object")
    groups = data.get("groups", [])
    if not isinstance(groups, list):
        raise ValueError("groups must be a list")
    if len(groups) > GROUPS_MAX:
        raise ValueError(f"at most {GROUPS_MAX} groups")
    own = set(own_ids or ())
    seen_ids: set[str] = set()
    out = []
    for g in groups:
        if not isinstance(g, dict):
            raise ValueError("each group must be an object")
        gid = g.get("id")
        if not isinstance(gid, str) or not _GROUP_ID.match(gid):
            raise ValueError("a group's id is lowercase letters, digits and dashes")
        if gid in seen_ids:
            raise ValueError("two groups have the same id")
        seen_ids.add(gid)
        people = g.get("people", [])
        if not isinstance(people, list):
            raise ValueError("a group's people must be a list")
        kept: list[str] = []
        for p in people:
            if isinstance(p, str) and p in own and p not in kept:
                kept.append(p)
        out.append({"id": gid, "name": clean_name(g.get("name")), "people": kept})
    return {"groups": out}


def groups_view(data, own_ids) -> dict:
    """What a reader is given: the kept row with anybody no longer on the account left out. Never raises: a row that
    no longer reads as groups (it cannot be written that way) reads as none."""
    try:
        return clean_groups(data or {}, own_ids)
    except ValueError:
        return {"groups": []}
