"""bar_relay.py - A SCREEN'S OWN TRANSPORT BAR, ON A PHONE (row 2.795), and the phone as its trackpad.

Mike, 2026-12-28: "just have your phone be a transport bar, So I could open whatever dashboard I want on the TV", and
"part of the phone be a trackpad where you can control the cursor on the screen".

It rides the drive socket (drive.py), so who may use it is who may already press this screen's buttons. Checked first:
the Remote page sends eleven fixed verbs and shows nothing of the screen's bar; pad.html is one game's controller.

WHAT CROSSES THE WIRE, AND WHY IT IS STILL NOT A TOPIC (drive.py's rule).
  bar         a SCREEN's, to the drivers that asked: words and gray states to draw. It presses nothing.
  bar-press   a DRIVER's: the id of a button THAT SCREEN offered. The screen looks it up in what it is showing now and
              refuses the rest (client/screen_bar.js), so an id made up here opens nothing.
  pad         a DRIVER's: move, scroll, click, down, up, with bounded numbers. The words are a fixed list.
  bar-watch   a DRIVER saying it wants the bar, or no longer does.
  shows-ask   a DRIVER asking ONE screen what is on it, for a note left from the phone (client/phone_note.js). It is not a press.
  shows       the SCREEN's answer, in the words a comment made there carries (client/talk_note.js showsWords). app.py passes both only for
              the account the screens belong to: a helper who may press buttons is not told more than the buttons say.
Nothing is stored. Everything a page sends is rebuilt here field by field; a field not named below does not travel.

The numbers, argued (nobody tunes them, so not settings): a bar has about 20 buttons and a word game lends about 10 more,
so 120 leaves room; 1000 characters is the longest thing a comment says was on show, with some over; 60 characters is longer than any button's words; 200 dashboards is more than a list on a phone is
good for; a phone sends its finger at most 30 times a second (client/phone_bar.js), so 60 a second lets clicks through.
"""
from __future__ import annotations

import math
import re

MAX_ITEMS = 120
MAX_BOARDS = 200
MAX_WORDS = 60
MAX_SHOWS = 1000
MAX_PX = 400                 # the furthest one `pad` message moves: a finger crossing a whole phone at once
PAD_PER_S = 60.0
ID_RE = re.compile(r"^[\w:.\-]{1,120}$")
SCREEN_RE = re.compile(r"^[0-9a-f]{4,64}$")
CONTROL = re.compile(r"[\x00-\x1f\x7f]")
PAD_OPS = frozenset({"move", "scroll", "click", "right", "down", "up"})


def _words(v, most: int = MAX_WORDS) -> str:
    return CONTROL.sub("", v).strip()[:most] if isinstance(v, str) else ""


def _id(v) -> str:
    return v if isinstance(v, str) and ID_RE.match(v) else ""


def _px(v) -> float | None:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        return None
    return round(max(-MAX_PX, min(MAX_PX, v)), 2)


def parse_bar(raw) -> dict | None:
    """A screen's bar, rebuilt. None when it is not one. PURE."""
    items, boards = raw.get("items"), raw.get("boards")
    if not isinstance(items, list) or not isinstance(boards, list):
        return None
    out = []
    for it in items[:MAX_ITEMS]:
        if not isinstance(it, dict) or not _id(it.get("id")) or not _words(it.get("label")):
            continue
        out.append({"id": it["id"], "label": _words(it["label"]), "group": _id(it.get("group")) or "play",
                    "on": it.get("on") is True, "off": it.get("off") is True, "near": it.get("near") is True})
    dash = [{"id": b["id"], "name": _words(b.get("name")) or "Dashboard", "on": b.get("on") is True}
            for b in boards[:MAX_BOARDS] if isinstance(b, dict) and _id(b.get("id"))]
    return {"type": "bar", "title": _words(raw.get("title")), "items": out, "boards": dash}


def parse_bar_press(raw) -> dict | None:
    if not isinstance(raw.get("screen"), str) or not SCREEN_RE.match(raw["screen"]) or not _id(raw.get("id")):
        return None
    return {"type": "bar-press", "screen": raw["screen"], "id": raw["id"]}


def parse_pad(raw) -> dict | None:
    op = raw.get("op")
    if not isinstance(raw.get("screen"), str) or not SCREEN_RE.match(raw["screen"]):
        return None
    if not isinstance(op, str) or op not in PAD_OPS:
        return None
    out = {"type": "pad", "screen": raw["screen"], "op": op}
    if op in ("move", "scroll"):
        x, y = _px(raw.get("x")), _px(raw.get("y"))
        if x is None or y is None:
            return None
        out.update(x=x, y=y)
    return out


def parse_bar_watch(raw) -> dict | None:
    return {"type": "bar-watch", "on": raw["on"]} if isinstance(raw.get("on"), bool) else None


def parse_shows_ask(raw) -> dict | None:
    ok = isinstance(raw.get("screen"), str) and SCREEN_RE.match(raw["screen"])
    return {"type": "shows-ask", "screen": raw["screen"]} if ok else None


def parse_shows(raw) -> dict | None:
    words = _words(raw.get("words"), MAX_SHOWS)
    return {"type": "shows", "words": words} if words else None


PARSERS = {"bar": parse_bar, "bar-press": parse_bar_press, "pad": parse_pad, "bar-watch": parse_bar_watch,
           "shows-ask": parse_shows_ask, "shows": parse_shows}


class BarWatch:
    """Which driver sockets asked for the bar. In memory only; only a connection's identity is kept."""

    def __init__(self):
        self._on: dict[int, bool] = {}          # id(conn) -> whether it is the account that owns these screens

    def set(self, conn, on: bool, owner: bool = False) -> bool:
        """Returns True when that changed something."""
        had = id(conn) in self._on
        if on:
            self._on[id(conn)] = owner
        else:
            self._on.pop(id(conn), None)
        return had != on

    def among(self, conns) -> list:
        return [c for c in conns if id(c) in self._on]

    def owner(self, conn) -> bool:
        return self._on.get(id(conn), False)

    def __len__(self) -> int:
        return len(self._on)
