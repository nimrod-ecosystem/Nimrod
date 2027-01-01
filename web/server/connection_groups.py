"""connection_groups.py - GROUPS OF THE PEOPLE A LOGIN IS CONNECTED WITH: Family, Friend, and any others somebody makes.

Mike, 2026-12-30: "you can have like groups and tags, so you can do like, okay, they're a family, they're immediate family,
they're a friend, and ... every single time you send like a family or a friend an invite, you don't have to set up different
permissions, as opposed to this is my doctor." (row 2.914)

A GROUP IS A NAME AND THE TICKS AN INVITE STARTS WITH: may they call, may they leave messages, and which games' scores are
shared. Picking one on an invite fills the ticks in; they can still be changed for that one invite. Every group can be
renamed, changed, or removed, and more can be added. Not one of notify_groups.py: those hold people on your OWN login, whom
a notice is sent to; these hold connections, and say what each may do.

A GROUP IS A STARTING POINT, NOT A LIVE RULE (argued). For a live rule ("her children may call" is one rule, not eight): one
change reaches everybody. Against, and it decides it: a tick changed for one person would let several others ring a room at
the same moment, with nobody told. So changing a group changes the next invite, and the window asks whether to change the
people already in it too (`apply`). links.py's `group` subject stays unused.

WHAT A GROUP CANNOT HOLD: Auto answer, watching or using a screen, health records, dashboards, a say over a login, or the use
of an AI. Each of those is given to one named person, in its own place; a row that says otherwise loses the extra words here.

WHERE IT IS KEPT: one row on the login (`connection-groups`): the groups, which group each connection is in, and the group
picked on an invite nobody has used yet. Only this login sees any of it: the person invited is not told their group.
"""
from __future__ import annotations

import re

import score_pass
from notify_groups import GROUPS_MAX, clean_name      # the same limits and the same rules for a name

ROW = "connection-groups"
_ID = re.compile(r"^[a-z0-9-]{1,40}$")

# THE FOUR TO START WITH (Mike's own examples), all with calls and messages on: "for the most, the same there, I would still
# want, if for some reason my doctor was on Nimrod, I would want them to be able to call or message me". A best guess for
# "Somebody else": he said the default is anybody he is connected to.
STARTERS = (("family", "Family"), ("friend", "Friend"), ("helper", "Doctor or helper"), ("other", "Somebody else"))


def starters() -> list[dict]:
    return [{"id": i, "name": n, "calls": True, "messages": True, "scores": []} for i, n in STARTERS]


def clean_groups(raw) -> list[dict]:
    """The groups to keep, from what a page sent. ValueError (said as a 400) for what is not a list of groups. PURE."""
    if not isinstance(raw, list):
        raise ValueError("groups must be a list")
    if len(raw) > GROUPS_MAX:
        raise ValueError(f"at most {GROUPS_MAX} groups")
    out, seen, names = [], set(), set()
    for g in raw:
        if not isinstance(g, dict):
            raise ValueError("each group must be an object")
        gid, name = g.get("id"), clean_name(g.get("name"))
        if not isinstance(gid, str) or not _ID.match(gid):
            raise ValueError("a group's id is lowercase letters, digits and dashes")
        if gid in seen:
            raise ValueError("two groups have the same id")
        if name.lower() in names:
            raise ValueError(f"there is already a group called {name}")
        seen.add(gid)
        names.add(name.lower())
        out.append({"id": gid, "name": name, "calls": g.get("calls") is True, "messages": g.get("messages") is True,
                    "scores": score_pass.clean_games(g.get("scores"))})
    return out


def groups_of(row: dict | None) -> list[dict]:
    """The login's groups: its own, or the four to start with when it has not changed any. An empty list is a choice. PURE."""
    raw = (row or {}).get("groups")
    if raw is None:
        return starters()
    try:
        # A game that stopped sharing scores since is left out, rather than costing somebody their groups.
        return clean_groups([{**g, "scores": [s for s in g.get("scores") or [] if s in score_pass.GAMES]} for g in raw])
    except (ValueError, TypeError, AttributeError):
        return starters()


def _map(row: dict | None, key: str) -> dict[str, str]:
    raw = (row or {}).get(key)
    return {k: v for k, v in raw.items() if isinstance(k, str) and isinstance(v, str)} if isinstance(raw, dict) else {}


def group_of(row: dict | None, link_id: str) -> str:
    """The id of the group this connection is in, or '' (none, or one since removed). PURE."""
    gid = _map(row, "members").get(link_id or "", "")
    return gid if any(g["id"] == gid for g in groups_of(row)) else ""


def name_of(row: dict | None, link_id: str) -> str:
    """...and its name, or ''. PURE."""
    gid = group_of(row, link_id)
    return next((g["name"] for g in groups_of(row) if g["id"] == gid), "")


class ConnectionGroups:
    def __init__(self, store, scope: str):
        self.store, self.scope = store, scope

    def row(self, account: str) -> tuple[dict, int]:
        got = self.store.get_state(account, self.scope, ROW)
        data = got.get("data")
        return (data if isinstance(data, dict) else {}), got.get("version", 0)

    def _change(self, account: str, change) -> None:
        """Read, change, write; again when another write landed in between."""
        for _ in range(5):
            row, version = self.row(account)
            new = change(dict(row))
            if new == row or self.store.put_state(account, self.scope, ROW, new, version)[0] != "conflict":
                return
        raise RuntimeError("connection groups: the row kept changing")

    def _connected(self, account: str) -> dict[str, str]:
        """{connection id: the other login}, for the connections nobody has broken."""
        return {x["id"]: x["other"] for x in self.store.list_links(account)}

    def view(self, account: str) -> dict:
        row, version = self.row(account)
        live = self._connected(account)
        inside = [group_of(row, lid) for lid in live]
        return {"groups": [{**g, "people": inside.count(g["id"])} for g in groups_of(row)], "version": version}

    def save(self, account: str, raw, base_version: int) -> str:
        """'ok' or 'conflict'. ValueError for groups that cannot be kept."""
        groups = clean_groups(raw)
        row, _version = self.row(account)
        return self.store.put_state(account, self.scope, ROW, {**row, "groups": groups}, base_version)[0]

    def choose(self, account: str, invite_id: str, gid: str, live_invites: list[str]) -> None:
        """The group picked on an invite, kept until somebody uses it. The ones no longer waiting are dropped here."""
        def change(row):
            waiting = {k: v for k, v in _map(row, "waiting").items() if k in live_invites}
            if any(g["id"] == gid for g in groups_of(row)):
                waiting[invite_id] = gid
            return {**row, "waiting": waiting}
        self._change(account, change)

    def joined(self, account: str, invite_id: str, link_id: str) -> None:
        """Somebody used the invite: their connection is in the group it was made with."""
        if _map(self.row(account)[0], "waiting").get(invite_id):
            self.put_in(account, link_id, _map(self.row(account)[0], "waiting")[invite_id])

    def put_in(self, account: str, link_id: str, gid: str) -> None:
        """Move a connection into a group, or out of all of them ('')."""
        live = self._connected(account)

        def change(row):
            members = {k: v for k, v in _map(row, "members").items() if k in live and k != link_id}
            if gid and any(g["id"] == gid for g in groups_of(row)):
                members[link_id] = gid
            return {**row, "members": members}
        self._change(account, change)

    def apply(self, account: str, gid: str, only: str = "") -> int:
        """Give the group's own calls and messages to everybody in it (or to one connection, `only`). How many it changed.
        Scores are not touched: they are shared game by game, both ways, on the card (score_pass.py)."""
        row, _version = self.row(account)
        g = next((x for x in groups_of(row) if x["id"] == gid), None)
        n = 0
        for lid, other in self._connected(account).items() if g else ():
            if group_of(row, lid) == gid and only in ("", lid):
                self.store.set_link_messages(lid, account, other, g["messages"])
                self.store.set_link_calls(lid, account, other, g["calls"])
                n += 1
        return n
