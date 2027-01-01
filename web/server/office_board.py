"""office_board.py - THE AI OFFICE, FOR A WHOLE ACCOUNT. Pure but for the board it keeps in memory. Tested: test_office_board.py.

Mike, 2026-12-30: "It doesn't seem like it should connect by device. Especially because the AIs are going to be across multiple
devices, so that should just be set up by account." Until then a page asked the computer it was open on (client/team_office.js), and a
screen on any other computer had nobody to ask. Now the computer where the AIs work tells the site (web/team/report.py), and every
screen on the account asks the site.

  1. WHAT A REPORT MAY SAY IS A CLOSED LIST, and everything else in it is dropped: for each AI a made-up id, a state and a kind of
     work; for each station, how many jobs of how many; who holds the shared thing; who waits. No address of a chat and no nickname.
     A TITLE ONLY WHEN SOMEBODY SIGNED IN TURNED THAT ON for the account (`names` in the row, off to begin with; on for the site's owners, who asked for
     it, until they turn it off): then the names, the AI's own and its work's, are on every screen that shows the office. Off, a title that comes anyway is dropped, and those held are forgotten at once. One about
     health and the like never comes: the computer says `private` instead (web/team/threads.py).
  2. NOTHING IS STORED. The last report of each computer is held in memory, and forgotten when it is OLD_S old or the site restarts;
     the computer sends it again within EVERY_S. play_relay.py's rule 2, for the same reason: a history of who worked when is not
     the site's to have.
  3. ONLY A PROGRAM PAIRED WITH THE ACCOUNT REPORTS (its own X-Device-Key, given when somebody approved it), and only to that account.
  4. WHO SEES IT IS A LIST OF PEOPLE ON THE ACCOUNT. Not set: the account's first person, who is "you" (db.py _PEOPLE_ORDER), and
     nobody else. A person signed in changes it, never a screen. What this does not do: a screen's key opens its whole account, so
     the person a screen says it is for is taken at its word here, as it is for that person's settings.
"""
from __future__ import annotations

import re
import threading
import time

ROW = "aiOffice"                   # the account's own row: {"people": [person id], "names": true or false, "labels": {thread id: words}}
PEOPLE_MAX = 50                    # a bound, not a limit anybody meets
STATIONS = ("research", "drawing", "music", "checking")                 # web/team/office.py
STATES = ("working", "waiting", "finished", "resting")                  # web/team/threads.py
KINDS = ("lights", "devices", "games", "music", "drawing", "testing", "research", "writing", "site", "other")
THREADS_MAX = 60                   # threads.py MOST
NAME_MAX = 80                      # threads.py NAME_MAX
ON_MAX = 40                        # threads.py ON_MAX
LABELS_MAX = 60                    # as many as one computer's threads; the longest kept goes first
COMPUTERS_MAX = 12                 # of one account at once; the longest silent goes first
COUNT_MAX = 1_000_000
# A computer says it is still there once a minute (report.py EVERY_S). Two and a half of those: one lost on the way does not empty the
# office, and a computer that was turned off is gone from it within three minutes.
OLD_S = 150
_ID = re.compile(r"[0-9a-f]{1,16}")
_AI_NAME = re.compile(r"[A-Za-z][A-Za-z0-9 '\-]{0,23}")      # threads.py AI_NAME
_OUTFIT = re.compile(r"[A-Za-z0-9]{1,30}")                   # an id in client/character_kit.js OUTFITS; a page that has no such one draws a plain worker
HAIR = ("short", "long", "curly", "bun", "ponytail", "bald")  # character_kit.js HAIR_STYLES
_CONTROL = re.compile(r"[\x00-\x1f\x7f]+")


def _count(v) -> int | None:
    return v if isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= COUNT_MAX else None


def _words(v, most: int) -> str:
    return " ".join(_CONTROL.sub(" ", v).split())[:most].strip() if isinstance(v, str) else ""


def labels_of(row) -> dict[str, str]:
    """What the owner typed for what a thread is on: it wins over what its AI said, and over its title."""
    got = row.get("labels") if isinstance(row, dict) else None
    return {k: w for k, v in got.items() if _ID.fullmatch(str(k)) and (w := _words(v, ON_MAX))} if isinstance(got, dict) else {}


def with_label(row, thread: str, words: str) -> dict[str, str]:
    """`labels` with this thread's words, or without it when there are none. Raises ValueError on what is no thread's id."""
    if not _ID.fullmatch(thread):
        raise ValueError("That is not one of the AIs.")
    out = {k: v for k, v in labels_of(row).items() if k != thread}
    if w := _words(words, ON_MAX):
        out[thread] = w
    return dict(list(out.items())[-LABELS_MAX:])


def labeled(view: dict | None, labels: dict) -> dict | None:
    """The view with the owner's labels on it, as `label`; what is held is not changed."""
    if not view or not view.get("threads") or not labels:
        return view
    return {**view, "threads": [{**t, "label": labels[t["id"]]} if t["id"] in labels else t for t in view["threads"]]}


def _look(v) -> dict | None:
    """How an AI said it looks: places in the drawing kit's own lists, and nothing else."""
    if not isinstance(v, dict) or v.get("hair") not in HAIR or not isinstance(v.get("outfit"), str) or not _OUTFIT.fullmatch(v["outfit"]):
        return None
    tone, color = _count(v.get("tone")), _count(v.get("color"))
    if tone is None or color is None or tone > 30 or color > 30:
        return None
    return {"tone": tone, "hair": v["hair"], "color": color, "glasses": v.get("glasses") is True, "outfit": v["outfit"]}


def _title(t: dict) -> dict:
    ai = {"ai": t["ai"]} if isinstance(t.get("ai"), str) and _AI_NAME.fullmatch(t["ai"]) else {}
    if look := _look(t.get("look")):
        ai["look"] = look
    if on := _words(t.get("on"), ON_MAX):
        ai["on"] = on
    if t.get("private") is True:
        return {**ai, "private": True}
    name = _words(t.get("name"), NAME_MAX)
    return {**ai, "name": name} if name else ai


def clean(raw, names: bool = False) -> dict:
    """A report, rebuilt field by field (rule 1). Raises ValueError when it is not one. PURE."""
    if not isinstance(raw, dict) or not isinstance(raw.get("stations"), dict):
        raise ValueError("That is not a report from the AI office.")
    stations = {}
    for s in STATIONS:
        got = raw["stations"].get(s)
        done, of = (_count(got.get("done")), _count(got.get("of"))) if isinstance(got, dict) else (None, None)
        if done is not None and of and done <= of:
            stations[s] = {"done": done, "of": of}
    waiting = raw.get("waiting") if isinstance(raw.get("waiting"), list) else []
    out = {"stations": stations, "baton": raw.get("baton") if raw.get("baton") in STATIONS else None,
           "waiting": [s for s in STATIONS if s in waiting], "threads": None}
    if isinstance(raw.get("threads"), list):
        out["threads"] = [{"id": t["id"], "state": t["state"], "work": t["work"] if t.get("work") in KINDS else "other",
                           **{k: True for k in ("local", "room") if t.get(k) is True}, **(_title(t) if names else {})}
                          for t in raw["threads"][:THREADS_MAX]
                          if isinstance(t, dict) and isinstance(t.get("id"), str) and _ID.fullmatch(t["id"]) and t.get("state") in STATES]
    return out


def together(reports: list[dict]) -> dict:
    """One office from every computer's report, in the shape GET /office on a computer has (client/team_office.js readOffice). PURE."""
    stations = {}
    for s in STATIONS:
        got = [r["stations"][s] for r in reports if s in r["stations"]]
        if got:
            done, of = sum(g["done"] for g in got), sum(g["of"] for g in got)
            stations[s] = {"progress": round(100 * done / of, 1), "done": done, "of": of}
    # A station waits only when it waits on every computer that has work for it.
    waiting = [s for s in STATIONS if any(s in r["waiting"] for r in reports)
               and all(s in r["waiting"] for r in reports if s in r["stations"])]
    out = {"stations": stations, "baton": next((r["baton"] for r in reports if r["baton"]), None), "waiting": waiting}
    told = [r["threads"] for r in reports if r["threads"] is not None]
    if told:
        seen: dict[str, dict] = {}
        for t in (t for ts in told for t in ts):
            seen.setdefault(t["id"], t)
        out["threads"] = sorted(seen.values(), key=lambda t: (STATES.index(t["state"]), t["id"]))[:THREADS_MAX]
    return out


def names_of(row, unset: bool = False) -> bool:
    """`unset`: what it is for an account that never chose."""
    got = row.get("names") if isinstance(row, dict) else None
    return got if isinstance(got, bool) else unset


def people_of(row, first: str) -> list[str]:
    """Who sees it: the account's own list, or, never set, only its first person. PURE."""
    got = row.get("people") if isinstance(row, dict) else None
    return [p for p in got if isinstance(p, str)] if isinstance(got, list) else [first]


def with_person(people: list[str], person: str, on: bool) -> list[str]:
    rest = [p for p in people if p != person]
    return (rest + [person])[-PEOPLE_MAX:] if on else rest


class Board:
    """The last report of each computer, by account, in memory only (rule 2)."""

    def __init__(self, now=time.monotonic):
        self._now, self._by = now, {}
        self._lock = threading.RLock()     # a report and a screen's question can come at the same moment

    def _fresh(self, account: str) -> dict:
        t = self._now()
        got = {c: v for c, v in self._by.get(account, {}).items() if t - v[0] <= OLD_S}
        if got:
            self._by[account] = got
        else:
            self._by.pop(account, None)
        return got

    def put(self, account: str, computer: str, report: dict) -> bool:
        """Keep it. True when the office looks different for it, so the screens should ask again."""
        with self._lock:
            before = self.view(account)
            got = self._fresh(account)
            got[computer] = (self._now(), report)
            while len(got) > COMPUTERS_MAX:
                del got[min(got, key=lambda c: got[c][0])]
            self._by[account] = got
            return self.view(account) != before

    def forget_names(self, account: str) -> None:
        with self._lock:
            for _, r in self._by.get(account, {}).values():
                for t in r["threads"] or ():
                    t.pop("name", None)
                    t.pop("private", None)
                    t.pop("ai", None)
                    t.pop("look", None)
                    t.pop("on", None)

    def view(self, account: str) -> dict | None:
        """The office, or None when no computer has reported lately."""
        with self._lock:
            got = self._fresh(account)
        return together([r for _, r in sorted(got.values(), key=lambda v: v[0])]) if got else None
