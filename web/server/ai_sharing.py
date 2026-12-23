"""ai_sharing.py - "LET THEM USE MY AI": one login lets another it is connected with use its Claude, within limits of its own.
Rules and storage only; ask_more.py and app.py ask it. Tested alone and through the routes: test_ai_sharing.py.

Row 2.724 (Mike, 2026-12-22): when linking with someone, *"share your AI"* as an option.

CHECKED FIRST: claims.py and links.py connect two logins, claude_ai.py keeps one key per login with a daily limit, and
ask_more.py keeps the requests, the yes and the monthly limit. Nothing let one login use another's. This is that, and only that.

*** OFF UNTIL THE KEY'S OWNER TURNS IT ON, FOR ONE CONNECTED LOGIN AT A TIME. *** Two switches, because they cost and risk
different things:
  asks  they ask for a book or a topic (ask_more.py). The request comes to the owner's own list and EACH ONE waits for the
        owner's yes; it is written with the owner's key, and the result goes to both logins. The owner's "Writing is on" and
        both of the owner's own limits still decide.
  chat  they talk with Claude on their own screens, answered through the owner's key. No yes each time, so it is a switch of
        its own with a daily limit of its own.
THE KEY NEVER LEAVES THE OWNER'S LOGIN. The other login is told that an AI is shared with it, by whom, and nothing about the
owner's key, limits or spending. The owner sees what was ASKED FOR (that is what the yes is for), never what was said in a chat.

NOT A links.py CAPABILITY, argued. FOR: one table of permissions. AGAINST, and it wins: those are about reaching a PERSON's
screens, one row per person; this is about a login's money, once per login, with numbers on it.

WHAT ENDS IT: the switch, or "Stop sharing". The entry remembers WHICH connection it was given on (the link's id and when it was
made), so connecting again later does not bring it back: links.py breaks and revives one row per pair.

A LOGIN WITH ITS OWN CLAUDE KEY USES ITS OWN. If several logins share with one, the oldest connection answers.
"""
from __future__ import annotations

from datetime import datetime, timezone

import claude_ai as C
import links

ROW = "ai-sharing"               # in the owner's reserved `_account` scope: {"with": {<other account>: entry}}
# THE LIMITS, ARGUED, both changed on the card's window:
#   asks_cap_usd $1.00 a month: a request is at most about $0.33 (ask_more.py), so three at the very worst. FOR more: a keen
#     reader. AGAINST: it sits inside the owner's own month, $2.00 unless changed, and one person should not use all of it.
#   chat_cap_usd $0.25 a day: about sixty short turns on the default model (claude_ai.py: about 250 for $1).
DEFAULTS = {"asks": False, "asks_cap_usd": 1.00, "chat": False, "chat_cap_usd": 0.25}
MAX_ASKS_CAP_USD = 50.00         # the same upper bounds as the owner's own: a typing slip is refused
MAX_CHAT_CAP_USD = C.MAX_DAILY_CAP_USD


class Bad(ValueError):
    """A setting that cannot be; the text is for the person."""


def _num(v, top: float) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v <= top


def clean_entry(raw) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    e = dict(DEFAULTS)
    for k in ("asks", "chat"):
        if raw.get(k) is True:
            e[k] = True
    for k, top in (("asks_cap_usd", MAX_ASKS_CAP_USD), ("chat_cap_usd", MAX_CHAT_CAP_USD)):
        if _num(raw.get(k), top):
            e[k] = round(float(raw[k]), 2)
    e["link"] = raw["link"] if isinstance(raw.get("link"), list) else None
    e["day"] = raw.get("day") if isinstance(raw.get("day"), str) else ""
    e["day_usd"] = float(raw["day_usd"]) if _num(raw.get("day_usd"), 1e6) else 0.0
    return e


class AiShares:
    def __init__(self, store, *, now=None):
        self.store = store
        self._now = now or (lambda: datetime.now(timezone.utc))

    # -- which connection
    def link_mark(self, a: str, b: str) -> list | None:
        """What names THIS connection between two logins, or None when they are not connected now."""
        link = self.store.get_link(a, b)
        return [link["id"], str(link["created_at"])] if links.linked(link, a, b) else None

    def same_link(self, a: str, b: str, mark) -> bool:
        return bool(mark) and self.link_mark(a, b) == list(mark)

    # -- reading
    def _entry(self, owner: str, other: str) -> dict:
        d = self.store.get_state(owner, C.ACCOUNT_SCOPE, ROW).get("data") or {}
        return clean_entry((d.get("with") or {}).get(other))

    def live(self, owner: str, other: str, what: str) -> dict | None:
        """The entry, if `owner` lets `other` do `what` ('asks' | 'chat') right now; else None. Fails closed."""
        e = self._entry(owner, other)
        return e if e.get(what) is True and self.same_link(owner, other, e["link"]) else None

    def settings(self, owner: str, other: str) -> dict:
        """For the owner's window. Switches given on an earlier connection read as off."""
        e = self._entry(owner, other)
        on = self.same_link(owner, other, e["link"])
        return {"asks": e["asks"] and on, "chat": e["chat"] and on, "asks_cap_usd": e["asks_cap_usd"], "chat_cap_usd": e["chat_cap_usd"],
                "chat_today_usd": round(e["day_usd"], 6) if e["day"] == C.today_utc(self._now()) else 0.0}

    def grantor(self, other: str, what: str) -> str | None:
        """Whose AI `other` may use for `what`: the oldest connection that says so."""
        for link in self.store.list_links(other):
            if self.live(link["other"], other, what):
                return link["other"]
        return None

    # -- writing
    def _change(self, owner: str, other: str, fn) -> None:
        for _ in range(8):
            cur = self.store.get_state(owner, C.ACCOUNT_SCOPE, ROW)
            d = dict((cur.get("data") or {}).get("with") or {})
            e = clean_entry(d.get(other))
            fn(e)
            d[other] = e
            status, _res = self.store.put_state(owner, C.ACCOUNT_SCOPE, ROW, {"with": d}, cur.get("version", 0))
            if status == "ok":
                return
        raise C.Refused(503, "Could not save just now. Try again.")

    def set(self, owner: str, other: str, patch: dict) -> dict:
        mark = self.link_mark(owner, other)
        if mark is None:
            raise Bad("You are not connected with them any more.")
        patch = {k: v for k, v in (patch or {}).items() if v is not None}
        for k, top in (("asks_cap_usd", MAX_ASKS_CAP_USD), ("chat_cap_usd", MAX_CHAT_CAP_USD)):
            if k in patch and not _num(patch[k], top):
                raise Bad(f"That limit is between $0 and ${top:.0f}.")

        def put(e):
            if e["link"] != mark:                      # given on an earlier connection: that is over
                e.update(asks=False, chat=False, link=mark)
            for k in DEFAULTS:
                if k in patch:
                    e[k] = patch[k]
        self._change(owner, other, put)
        return self.settings(owner, other)

    # -- the chat's own day
    def add_chat(self, owner: str, other: str, usd: float) -> None:
        day = C.today_utc(self._now())

        def put(e):
            e["day_usd"] = round((e["day_usd"] if e["day"] == day else 0.0) + float(usd), 6)
            e["day"] = day
        self._change(owner, other, put)
