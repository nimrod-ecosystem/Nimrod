"""seats.py - ONE PERSON, SEEN FROM TWO LOGINS (row 2.747, beta). The rules, and the little storage they need.

Mike, 2026-12-23: "it's like a mirror ... if she's playing on her phone ... and then she logs in here and plays it on a computer
here, then her stats should carry", and "it should be okay if one can make changes to the other".

CHECKED FIRST: claims.py already reads a taken-over person's picture and page from their own login, through the row the maker
kept. This is the same idea for more of their rows, and writing too. It is not a copy kept in step: there is ONE of each, on
the person's own login, so there is nothing to merge after two games on two devices.

*** ONLY WITH THEIR YES. *** links.py `set_up`, given on the join page or on the card, by the person's own login, to one login they
are connected with. Taking it back, or Stop sharing, ends it at the next read. No screen can give it.

*** BY LIST: a row or a setting nobody listed stays private. ***
  SHARED_ROWS  whole rows: levels in games, how lessons went, their own color themes.
  LOOK_KEYS    by name, on the row that ALSO holds their buttons, helpers' addresses and who may do what (`input-bindings`).
               The rest of that row stays each login's own: the switches wired up in one house are not the other's.
               `kid` is left out: that is a parent's setting, not a look (the parent lock is a later step).
Never here: messages, health, records, history, keys, devices, cameras, folders, connections, or the login itself.

IDS. Inside a levels row a player is `person:<id>`, and the same person has a different id on each login. `translate` swaps the
one for the other on the way through, so neither login's page meets an id it does not know.

VERSIONS. Every save says which version it read, and a stale one is refused and read again (db.put_state). The mixed row is two
rows shown as one, so its version is the SUM of theirs: both only ever go up, so a change on either side makes a save made
before it stale.
"""
from __future__ import annotations

import json

import links

CAP = "set_up"
SHARED_ROWS = frozenset({"ratings", "ratings_trivia", "lesson-record", "my-themes"})
MIXED_ROW = "input-bindings"
LOOK_KEYS = frozenset({"theme", "panelSurface", "panelGap", "sceneMotion", "reduceMotion", "flashLimitPerSecond", "subtitlesOn",
                       "listenVisual", "holdMs", "wordLevel"})
LOG_ROW = "set-up-changes"       # on the person's own login: what a helper changed, newest last
LOG_MAX = 30                     # a look back over a visit or two, in one small row


def shared(key: str) -> bool:
    return key in SHARED_ROWS or key == MIXED_ROW


def _obj(v) -> dict:
    return v if isinstance(v, dict) else {}


def translate(doc, old: str, new: str) -> dict:
    """`doc` with the player `person:<old>` called `person:<new>`, wherever it is named. PURE."""
    if not doc or old == new:
        return _obj(doc)
    return json.loads(json.dumps(doc, ensure_ascii=False).replace(f"person:{old}", f"person:{new}"))


def look_of(doc) -> dict:
    return {k: v for k, v in _obj(doc).items() if k in LOOK_KEYS}


def mixed(own, home) -> dict:
    """The row a helper's page reads: their own login's, with the person's look over it. PURE."""
    return {**{k: v for k, v in _obj(own).items() if k not in LOOK_KEYS}, **look_of(home)}


class Seats:
    """`person_scope`: db.person_scope. `account_scope`: app.ACCOUNT_SCOPE."""

    def __init__(self, store, account_scope: str, person_scope):
        self.store, self.scope, self.person_scope = store, account_scope, person_scope

    def on(self, link: dict | None, person_id: str, helper: str) -> bool:
        return bool(link and links.link_is_active(link)) and self.store.link_switch(link["id"], person_id, CAP, helper)

    def set(self, link: dict, person_id: str, helper: str, on: bool) -> None:
        """The person's own login gives it or takes it back. On: rows they have nothing in yet are filled from the helper's."""
        was = self.on(link, person_id, helper)
        self.store.set_link_switch(link["id"], person_id, CAP, helper, on)
        if on and not was:
            self._fill(person_id, helper)

    def _fill(self, person_id: str, helper: str) -> None:
        """Levels the person earned on the helper's login before this, where they have none of their own. Never over theirs."""
        home = self.store.person_row(person_id)
        row = next((r for r in self.store.holders_of(person_id) if r["account_id"] == helper and r["made_by"] == "claim"), None)
        if not home or not row:
            return
        for key in sorted(SHARED_ROWS):
            there = self.store.get_state(home["account_id"], self.person_scope(person_id), key)
            mine = self.store.get_state(helper, self.person_scope(row["id"]), key)
            if there.get("data") or not mine.get("data"):
                continue
            self.store.put_state(home["account_id"], self.person_scope(person_id), key,
                                 translate(mine["data"], row["id"], person_id), there.get("version", 0))
        there = self.store.get_state(home["account_id"], self.person_scope(person_id), MIXED_ROW)
        look = look_of(self.store.get_state(helper, self.person_scope(row["id"]), MIXED_ROW).get("data"))
        full = {**look, **_obj(there.get("data"))}
        if full != _obj(there.get("data")):
            self.store.put_state(home["account_id"], self.person_scope(person_id), MIXED_ROW, full, there.get("version", 0))

    def home_for(self, user: str, person_id: str, key: str) -> tuple[dict, dict] | None:
        """(the row on `user`'s login, the person's own row) when `key` is read from the person's login; else None."""
        if not shared(key):
            return None
        row = self.store.person_row(person_id)
        if not row or row["account_id"] != user or not row["home_id"] or not row["link_id"]:
            return None
        home = self.store.person_row(row["home_id"])
        if not home or home["account_id"] == user:
            return None
        return (row, home) if self.on(self.store.get_link(user, home["account_id"]), home["id"], user) else None

    def helpers(self, home_id: str) -> list[dict]:
        """The rows on other logins that read this person from here."""
        home = self.store.person_row(home_id)
        return [r for r in self.store.holders_of(home_id) if home and r["account_id"] != home["account_id"]
                and self.on(self.store.get_link(r["account_id"], home["account_id"]), home_id, r["account_id"])]

    def get(self, row: dict, home: dict, key: str) -> dict:
        there = self.store.get_state(home["account_id"], self.person_scope(home["id"]), key)
        if key != MIXED_ROW:
            return {"data": translate(there.get("data"), home["id"], row["id"]), "version": there.get("version", 0)}
        own = self.store.get_state(row["account_id"], self.person_scope(row["id"]), key)
        return {"data": mixed(own.get("data"), there.get("data")), "version": own.get("version", 0) + there.get("version", 0)}

    def put(self, row: dict, home: dict, key: str, data: dict, base: int) -> tuple[str, dict, bool]:
        """("ok" | "conflict", what the page is told, whether the person's own login changed)."""
        acct, scope = home["account_id"], self.person_scope(home["id"])
        if key != MIXED_ROW:
            status, res = self.store.put_state(acct, scope, key, translate(data, row["id"], home["id"]), base)
            if "data" in res:
                res = {**res, "data": translate(res["data"], home["id"], row["id"])}
            return status, res, status == "ok"
        own = self.store.get_state(row["account_id"], self.person_scope(row["id"]), key)
        there = self.store.get_state(acct, scope, key)
        if base != own.get("version", 0) + there.get("version", 0):
            return "conflict", self.get(row, home, key), False
        look, had = look_of(data), look_of(there.get("data"))
        changed = sorted(k for k in LOOK_KEYS if look.get(k) != had.get(k))
        if changed:
            kept = {k: v for k, v in _obj(there.get("data")).items() if k not in LOOK_KEYS}
            if self.store.put_state(acct, scope, key, {**kept, **look}, there.get("version", 0))[0] != "ok":
                return "conflict", self.get(row, home, key), False
            self._log(acct, home["id"], row["account_id"], changed)
        # The look this login had of its own stays under it, for the day this ends.
        mine = {**{k: v for k, v in _obj(data).items() if k not in LOOK_KEYS}, **look_of(own.get("data"))}
        if mine != _obj(own.get("data")):
            if self.store.put_state(row["account_id"], self.person_scope(row["id"]), key, mine, own.get("version", 0))[0] != "ok":
                return "conflict", self.get(row, home, key), bool(changed)
        return "ok", self.get(row, home, key), bool(changed)

    def _log(self, acct: str, person_id: str, helper: str, keys: list[str]) -> None:
        import db
        for _ in range(3):
            cur = self.store.get_state(acct, self.scope, LOG_ROW)
            rows = [r for r in _obj(cur.get("data")).get("rows") or [] if isinstance(r, dict)]
            rows.append({"at": db._now(), "by": helper, "person": person_id, "keys": keys})
            if self.store.put_state(acct, self.scope, LOG_ROW, {"rows": rows[-LOG_MAX:]}, cur.get("version", 0))[0] == "ok":
                return

    def changes(self, acct: str, person_id: str, helper: str) -> list[dict]:
        """What that helper changed, newest first: [{at, keys}]. No login's id in it."""
        rows = _obj(self.store.get_state(acct, self.scope, LOG_ROW).get("data")).get("rows") or []
        return [{"at": r["at"], "keys": r["keys"]} for r in reversed(rows) if r.get("by") == helper and r.get("person") == person_id]
