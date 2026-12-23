"""score_pass.py - GAME SCORES PASSED BETWEEN TWO CONNECTED PEOPLE WHEN THEY PLAY (row 2.727, beta). Pure: no database, no
network. The routes are app.py's; the table is db.py's `score_letters`. Tested: test_score_pass.py.

Mike, 2026-12-22: "It could just push when you play. You know, maybe it can connect and say, okay, update your scores for each
other". And why nothing is kept standing: "if there were ever a lot of users, I don't want to be ... storing a ton of
[things]", and people should be able to use this and "have their own privacy".

SO THE SERVER CARRIES A LETTER, IT DOES NOT KEEP A SCOREBOARD. When somebody finishes a round, their device sends a short
summary (averages, bests, how many). It waits here only until a device of the other person has it, and is then deleted. Each
side keeps the other's latest on its own device (client/score_pass.js).
  * At most one waits for each game, from one person to one login: a newer one takes its place.
  * One nobody collects is deleted after WAIT_DAYS.
  * Ending the connection, or either side turning a game off, deletes what is waiting, both ways. Nobody loses a score by
    it: the sender's device still has the numbers, and sends them afresh when they next play.
AGAINST deleting it on collection: a second device of the same person does not get that letter, and catches up the next time
the friend plays. That is the price of not keeping it, and Mike chose not keeping it.

WHO: BOTH HAVE TO HAVE CHOSEN THAT GAME. links.py `share_scores.<game>`, one switch for each game, off until chosen, on the
person whose scores they are. FOR one side being enough: a proud grandmother could watch without playing. AGAINST, and it
decides it: Mike's words are "update your scores for each other", and scores reach nobody who does not play the game.

ONLY NUMBERS. `clean_summary` keeps a day, counts, averages and bests under names of a fixed shape, and refuses the rest, so
nothing typed, and nothing from a health or therapy record, can travel this way. The page works the numbers out, so somebody
with a changed page could send better ones than they earned: accepted, between people who chose each other.
"""
from __future__ import annotations

import datetime as _dt
import math
import re

# The games that can be shared. A game joins when it keeps finished rounds with their points (client/word_hands_stats.js).
GAMES = {"word_hands": "Word Hands"}
CAP_PREFIX = "share_scores."
CAPABILITIES = tuple(CAP_PREFIX + g for g in GAMES)

SPANS = ("week", "month", "year", "all")
# `solo:3` is round 3 on your own; `computer:game8` a whole game of eight rounds against the computer.
SERIES = re.compile(r"^[a-z]{1,12}:(?:game)?[0-9]{1,2}$")
# Three ways of playing, up to eight rounds and a few lengths of game each, is about 40. Twice that.
SERIES_MAX = 80
NUMBER_MAX = 1_000_000
# HOW LONG ONE WAITS UNREAD. FOR 7: a week is the span people compare. FOR 90: somebody who plays once a season. 30, because it
# is still their most recent week when it arrives, and a month is as long as a dead invitation is kept (claims.py).
WAIT_DAYS = 30


def capability(game: str) -> str:
    if game not in GAMES:
        raise ValueError("That game does not share scores.")
    return CAP_PREFIX + game


def clean_games(raw) -> list[str]:
    """The games somebody ticked, in GAMES' order. Raises ValueError on a name that is not one."""
    if raw is None:
        return []
    if not isinstance(raw, (list, tuple)) or any(not isinstance(g, str) or g not in GAMES for g in raw):
        raise ValueError("That game does not share scores.")
    return [g for g in GAMES if g in raw]


def _number(v) -> bool:
    return not isinstance(v, bool) and isinstance(v, (int, float)) and math.isfinite(v) and -NUMBER_MAX <= v <= NUMBER_MAX


def clean_summary(raw, *, today: _dt.date) -> dict:
    """{"day": "YYYY-MM-DD", "series": {name: {span: [average, best, how many]}}}, rebuilt from only what belongs in it.
    `day` is the last day they played; the spans end on it. Raises ValueError."""
    bad = ValueError("Those scores could not be read.")
    if not isinstance(raw, dict) or not isinstance(raw.get("series"), dict) or not 1 <= len(raw["series"]) <= SERIES_MAX:
        raise bad
    try:
        day = _dt.datetime.strptime(raw.get("day"), "%Y-%m-%d").date()
    except (TypeError, ValueError):
        raise bad
    if day > today + _dt.timedelta(days=1):          # a day ahead is a time zone; more is a wrong clock
        raise bad
    out = {}
    for name, spans in raw["series"].items():
        if not isinstance(name, str) or not SERIES.match(name) or not isinstance(spans, dict) or not spans:
            raise bad
        kept = {}
        for span, three in spans.items():
            if span not in SPANS or not isinstance(three, (list, tuple)) or len(three) != 3 or not all(map(_number, three)):
                raise bad
            avg, best, n = three
            if n != int(n) or n < 1:
                raise bad
            kept[span] = [round(avg, 1), round(best, 1), int(n)]
        out[name] = kept
    return {"day": day.isoformat(), "series": out}


def waited_too_long(now: _dt.datetime) -> str:
    """Letters written before this moment are deleted. The same UTC ISO text db.py writes."""
    return (now - _dt.timedelta(days=WAIT_DAYS)).isoformat()
