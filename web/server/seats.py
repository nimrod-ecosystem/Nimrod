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
import re

import handover
import links

CAP = "set_up"
SHARED_ROWS = frozenset({"ratings", "ratings_trivia", "lesson-record", "my-themes"})
MIXED_ROW = "input-bindings"
LOOK_KEYS = frozenset({"theme", "panelSurface", "panelGap", "panelLines", "sceneMotion", "reduceMotion", "flashLimitPerSecond", "subtitlesOn",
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
        if not on:
            for cap in (DASH, BUILT):
                self.store.set_link_switch(link["id"], person_id, cap, helper, False)      # inside this one: ends with it
        if on and not was:
            self._fill(person_id, helper)

    def _made(self, person_id: str, helper: str) -> dict | None:
        return next((r for r in self.store.holders_of(person_id) if r["account_id"] == helper and r["made_by"] == "claim"), None)

    def made_by(self, person_id: str, helper: str) -> bool:
        """Did this person come from one that login set up? (Their dashboards tick is offered ticked; anybody else's is not.)"""
        return self._made(person_id, helper) is not None

    def _fill(self, person_id: str, helper: str) -> None:
        """Levels the person earned on the helper's login before this, where they have none of their own. Never over theirs."""
        home = self.store.person_row(person_id)
        row = self._made(person_id, helper)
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


# =====================================================================================================================
# THE SAME DASHBOARDS, FROM BOTH LOGINS (part 2 of row 2.747, beta). A second yes, inside the first.
#
# Mike, 2026-12-24: "sharing dashboards could be a thing you untick. In her case, I would have it ticked". So the tick is offered
# ticked to somebody taking over a person that was set up for them, and unticked to everybody else.
#
# There is ONE of each dashboard, on the person's own login. The other login opens it by the same id, through app.py's
# /api/profiles routes. Each of those asks `screen` which login it is on. A route that does not ask finds nothing, as before.
#
# *** WHAT THE OTHER LOGIN MEETS IS BY LIST TOO. ***
#   panels    handover.LEFT_OUT ones (health, records, cameras, the home) are there as `kept_private`: a place, and no more.
#   settings  a panel's plain choices (handover.panel_state's rule), and what a GAME keeps, when nothing in it is an address,
#             a key, or another person. What is hidden stays as it was when the other login saves.
#   records   a GAME's results and the points. Not what was watched, said, read or practiced; not who signed what.
#   notes     no. They are messages.
#   deleting  a dashboard, or moving it to another person, is for the login it is on: neither can be undone from here.
# =====================================================================================================================
DASH = "share_dashboards"
BUILT = "share_built"           # what they built, where a panel on one of those shows it (made_modules.py). A yes to dashboards from before 2026-12-31 does not cover it
PRIVATE_PANEL = "kept_private"
SETTINGS_ROW = "settings"
# Games that are only games. A therapy exercise (think_games, spelling, brain_games) is not one: its scores are progress, which
# links.py keeps for `see_progress`.
GAMES = frozenset({
    "adventure", "beanstalk", "brick_adventure", "brickbreaker", "brickbuilder", "brickdrop", "brickmosaic", "bricks", "card_box", "comet", "crossword", "dressup",
    "escape_maker", "escape_room", "fill_plate", "game_maker", "lamplighter", "lighthouse", "name_that", "paint_pots", "pond", "postcard_train", "pressgame", "quests", "quick_change", "quilt", "quiz_mix", "relay_run", "rhythm", "scoreboard", "solitaire", "sortbricks",
    "sprint", "stackline", "stranded", "switchboard", "town", "trivia", "village", "whodunit", "whoswho", "word_builder", "word_games", "word_hands", "word_trellis",
    "wordforge", "world_builder",
})
GAME_ROWS = frozenset({"scoreboard", "points", "bank"})       # rows of a whole dashboard, not of one panel
# On the dashboard's own row, with handover.DASHBOARD_KEYS: how it is laid out, and which ready-made one it was.
LAYOUT_KEYS = frozenset({"kiosk", "locked", "panelSwitches", "prebuilt", "prebuiltRefs", "prebuiltDone", "gameMode"})
SECRET_NAME = re.compile(r"key$|^key|token|secret|password|client|account|email|phone|address|host|url|link|path|file|folder|album|"
                         r"device|speaker|camera|mic|source|note|message", re.I)
OUTSIDE = re.compile(r"https?:|data:|blob:|file:|person:")


def _shareable(value, me: str) -> bool:
    """Nothing in it, however deep, is an address, a key by name, or a player who is not `me` (`person:<id>`)."""
    if isinstance(value, dict):
        return all(not SECRET_NAME.search(str(k)) and _shareable(str(k), me) and _shareable(v, me) for k, v in value.items())
    if isinstance(value, list):
        return all(_shareable(v, me) for v in value)
    return not (isinstance(value, str) and OUTSIDE.search(value.replace(me, "")))


def panel_view(type_: str, doc, me: str) -> dict:
    """What the other login sees of one panel's settings. PURE. `me`: `person:<id>`, the person whose dashboard it is."""
    out = handover.panel_state(type_, doc)
    if type_ in GAMES:
        out.update({k: v for k, v in _obj(doc).items() if not SECRET_NAME.search(str(k)) and _shareable(v, me)})
    return out


def panel_put(type_: str, stored, sent, me: str) -> dict:
    """`stored` with the other login's save laid into it: only what it can see changes. PURE."""
    stored, sent = _obj(stored), _obj(sent)
    seen, new = panel_view(type_, stored, me), panel_view(type_, sent, me)
    hidden = {k: v for k, v in stored.items() if k not in seen}
    if type_ == "youtube" and isinstance(stored.get("playlist"), list) and isinstance(new.get("playlist"), list):
        was = {x["id"]: x for x in stored["playlist"] if isinstance(x, dict) and isinstance(x.get("id"), str)}
        new["playlist"] = [{**was.get(x["id"], {}), **x} for x in new["playlist"]]
    # A board made here is not kept, and a save of one also says to show it. Then which board shows stays as it was, or the panel
    # would turn to another board under somebody who may be talking with it. Choosing one of theirs, with no board sent, is kept.
    if type_ == "board" and any(k in sent and k not in new for k in ("board", "moreBoards")):
        new.pop("boardId", None)
        if "boardId" in seen:
            new["boardId"] = seen["boardId"]
    return {**new, **hidden}


def settings_view(doc) -> dict:
    d = _obj(doc)
    out = {k: v for k, v in d.items() if k in handover.DASHBOARD_KEYS or k in LAYOUT_KEYS}
    if isinstance(out.get("panelSwitches"), dict):
        out["panelSwitches"] = {k: PRIVATE_PANEL if v in handover.LEFT_OUT else v for k, v in out["panelSwitches"].items()}
    return out


def settings_put(stored, sent) -> dict:
    stored, new = _obj(stored), settings_view(sent)
    if isinstance(new.get("panelSwitches"), dict):
        was = _obj(stored.get("panelSwitches"))
        new["panelSwitches"] = {k: was.get(k) if v == PRIVATE_PANEL else v for k, v in new["panelSwitches"].items()
                                if v != PRIVATE_PANEL or was.get(k)}
    return {**{k: v for k, v in stored.items() if k not in handover.DASHBOARD_KEYS and k not in LAYOUT_KEYS}, **new}


class Screen:
    """A dashboard as one login may use it. `mine`: it is on that login, and nothing below applies."""

    def __init__(self, profile: dict, account: str, row: dict | None = None, settings: dict | None = None):
        self.profile, self.account, self.row, self.mine = profile, account, row, row is None
        self._types = {m["id"]: m["type"] for m in profile["modules"]}
        self._switches = _obj(_obj(settings).get("panelSwitches"))

    def view(self) -> dict:
        if self.mine:
            return self.profile
        return {**self.profile, "person_id": self.row["id"], "theirs": True,
                "modules": [{**m, "type": PRIVATE_PANEL if m["type"] in handover.LEFT_OUT else m["type"]} for m in self.profile["modules"]]}

    def type_of(self, key: str) -> str | None:
        """The panel a row or a stream belongs to (`<id>`, or `<id>--<type>` for one switched to another), or None."""
        mid, _, switched = key.partition("--")
        if mid not in self._types:
            return None
        return switched or self._types[mid]

    def reads(self, key: str) -> str | None:
        """The type whose rule says what of this row shows; None: nothing of it."""
        if key in (SETTINGS_ROW,):
            return SETTINGS_ROW
        if key in GAME_ROWS:
            return "scoreboard"
        t = self.type_of(key)
        return t if t in handover.CARRIES and t not in handover.LEFT_OUT else None

    def results(self, stream: str) -> bool:
        return self.mine or stream == "points" or self.type_of(stream) in GAMES

    def takes(self, stream: str) -> bool:
        """May the other login add to this record? What was played there counts; a note is a message."""
        return self.mine or stream in ("points", "gameplay") or self.type_of(stream) in handover.CARRIES

    def state_view(self, key: str, got: dict) -> dict:
        t = self.reads(key)
        if self.mine or "data" not in got:
            return got
        if t is None:
            return {**got, "data": {}, "version": 0}
        if t == SETTINGS_ROW:
            return {**got, "data": settings_view(got["data"])}
        me = f"person:{self.profile['person_id']}"
        return {**got, "data": translate(panel_view(t, got["data"], me), self.profile["person_id"], self.row["id"])}

    def state_put(self, key: str, stored, sent) -> dict:
        t = self.reads(key)
        if t == SETTINGS_ROW:
            return settings_put(stored, sent)
        theirs = translate(sent, self.row["id"], self.profile["person_id"])
        return panel_put(t, stored, theirs, f"person:{self.profile['person_id']}")

    def not_kept(self, key: str, sent) -> list:
        """The names, out of what this login just sent for a panel, that `state_put` left out. Worked out from what it sent and
        nothing else, so it says nothing about what is stored there and hidden."""
        t = self.reads(key)
        if self.mine or t in (None, SETTINGS_ROW):
            return []
        kept = panel_view(t, translate(sent, self.row["id"], self.profile["person_id"]), f"person:{self.profile['person_id']}")
        return sorted(str(k) for k in _obj(sent) if k not in kept)

    def events_view(self, stream: str, got: dict) -> dict:
        if self.mine:
            return got
        if not self.results(stream):
            return {"events": [], "total": 0}
        me = f"person:{self.profile['person_id']}"
        rows = [{**e, "data": translate(e["data"], self.profile["person_id"], self.row["id"]), "principal_id": None, "attested_by": None}
                for e in got["events"] if _shareable(e["data"], me)]
        return {"events": rows, "total": got["total"]}


class Dashboards:
    """Whose dashboard is this, and may this login use it? (app.py's /api/profiles routes ask here.)"""

    def __init__(self, seats: Seats):
        self.seats, self.store = seats, seats.store

    def on(self, link, person_id: str, helper: str) -> bool:
        return self.seats.on(link, person_id, helper) and self.store.link_switch(link["id"], person_id, DASH, helper)

    def set(self, link: dict, person_id: str, helper: str, on: bool) -> None:
        self.store.set_link_switch(link["id"], person_id, DASH, helper, bool(on) and self.seats.on(link, person_id, helper))
        if not on:
            self.store.set_link_switch(link["id"], person_id, BUILT, helper, False)

    def built_on(self, link, person_id: str, helper: str) -> bool:
        return self.on(link, person_id, helper) and self.store.link_switch(link["id"], person_id, BUILT, helper)

    def set_built(self, link: dict, person_id: str, helper: str, on: bool) -> None:
        self.store.set_link_switch(link["id"], person_id, BUILT, helper, bool(on) and self.on(link, person_id, helper))

    def home_of(self, user: str, person_id: str) -> tuple[dict, dict] | None:
        """(the row on `user`'s login, the person's own row) when that person shares their dashboards with `user`."""
        found = self.seats.home_for(user, person_id, MIXED_ROW)
        return found if found and self.on(self.store.get_link(user, found[1]["account_id"]), found[1]["id"], user) else None

    def screen(self, user: str, pid: str) -> Screen | None:
        profile = self.store.get_profile(user, pid)
        if profile:
            return Screen(profile, user)
        owner = self.store.profile_place(pid)
        if not owner or not owner["person_id"]:
            return None
        for row in self.store.holders_of(owner["person_id"]):
            if row["account_id"] == user and self.home_of(user, row["id"]):
                settings = self.store.get_state(owner["account"], pid, SETTINGS_ROW).get("data")
                return Screen(self.store.get_profile(owner["account"], pid), owner["account"], row, settings)
        return None

    def listed(self, user: str, person_id: str | None) -> list[dict]:
        """`user`'s dashboards with the shared ones: first for that one person, last among everybody's."""
        own = self.store.list_profiles(user, person_id)
        theirs = []
        for r in [person_id] if person_id else [r["id"] for r in self.store.people_rows(user) if r["home_id"]]:
            found = self.home_of(user, r)
            if found:
                theirs += [{**p, "person_id": r, "theirs": True} for p in self.store.list_profiles(found[1]["account_id"], found[1]["id"])]
                own = [{**p, "before": True} if p["person_id"] == r else p for p in own]
        return theirs + own if person_id else own + theirs

    def readers(self, profile: dict, account: str) -> list[str]:
        """The other logins that see this dashboard, to be told when it changes."""
        pid = profile.get("person_id")
        return [r["account_id"] for r in self.store.holders_of(pid) if r["account_id"] != account
                and self.on(self.store.get_link(r["account_id"], account), pid, r["account_id"])] if pid else []
