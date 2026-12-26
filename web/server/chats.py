"""chats.py - A CONVERSATION BETWEEN TWO PEOPLE (row 2.717). Pure: no database, no network. Tested: test_chats.py.

Mike, 2026-12-22: little messages beside a game "like how Words with Friends had", as one thing every panel can show and
not something built inside a game. "Messages for you" already carries a note one way, onto somebody's screen; a note has
nowhere to answer. This is the answer.

WHERE IT IS KEPT, AND FOR HOW LONG. One copy, in its own table (db.py `chat_messages`), removed after turn_games.KEEP_DAYS
(argued there). NOT in the event log, where a note is: nothing is ever removed from that log, and Mike does not want people's
words kept for good (2026-12-23). A connection that ends leaves what was said readable by both until its time is up.

SOONER, ONCE BOTH HAVE IT (row 2.736; Mike, 2026-12-23, yes to "a message leaves the site a day after it's saved in the
person's own Nimrod folder"). A page with somebody's Nimrod folder writes their messages there, reads the file back, and
says so (client/message_keep.js). SAVED_DAYS after BOTH sides have said so, the one copy here goes.
  * BOTH, not only whoever it was for: there is one copy, so a writer with only a phone would lose their own words from
    view the day the other person's computer saved them. Somebody with no folder keeps the KEEP_DAYS they always had.
  * A message to you is offered for saving only once you have READ it. Otherwise a computer left on would save it, it
    would go, and nothing would ever say "1 new". WHAT IF NOBODY READS IT: it waits KEEP_DAYS, as before.
  * A browser's own storage is not "saved": it can be cleared without anybody meaning to.
  * Only messages written since this was built (`passes`): what was already here keeps the time it was given.

A RECOMMENDATION IS A MESSAGE (the same day: "recommendations should just go like a message"). The song or video travels in
the message's `rec` (recommend.build_row's shape), so it is in the conversation, and goes when the message goes.

A CARD IS A MESSAGE too (2026-12-25; cards.py): `card` holds its choices and `text` the same words, plainly.

WHO IT IS BETWEEN: two PEOPLE, not two logins. One login can hold a family; what Robin writes to Sam is Robin's.

WHO MAY WRITE is the switch that already exists, "Messages from them: on / off", on the card of somebody you are
connected with (links.py `messages`). Two people on one login need no permission from anybody.

WHO WROTE IT IS THE SERVER'S ANSWER, as for a note (notes.py): a message has no author field a page could fill in.
"""
from __future__ import annotations

import datetime as _dt
import hashlib
import json

import cards
import notes
import recommend
import turn_games

MAX_TEXT = notes.MAX_TEXT          # the note's own length: one rule for a short message
PAGE = 30                          # how many one page brings: about two phone screens
PAGE_MAX = 100                     # bounds one request, not a person
SEEN_KEY = "chat-seen"             # person state: { "<conversation>": the newest message read }

# HOW LONG A MESSAGE STAYS ONCE BOTH HAVE SAVED IT. One day, the team room's number and its reason (team_room.SAVED_DAYS): a
# phone reads only what is here, so a message gone in seconds would be missing from it. Said to people, so in one place.
SAVED_DAYS = 1
# What one go of saving takes. A bound on a request, not on a person: the page asks again until nothing is left.
WAITING_MAX = 100

# THIRTY A MINUTE, per writer per conversation. A note is allowed twelve in ten minutes because it is meant to be THE note;
# people chatting send several short lines in a row. What this stops is a stuck button or a script.
LIMIT, WINDOW_S = 30, 60.0


def conversation(a: str, b: str) -> str:
    """The conversation between two people: the same name from either side. Their ids are not readable in it."""
    lo, hi = sorted((a, b))
    return hashlib.sha256(f"{lo}|{hi}".encode()).hexdigest()[:32]


def clean_text(raw, most: int = MAX_TEXT) -> str:
    """The words as they are kept. Raises ValueError, in words, on a message that is not one."""
    text = "" if not isinstance(raw, str) else raw.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text:
        raise ValueError("Write a message first.")
    if len(text) > most:
        raise ValueError(f"A message is at most {most} characters.")   # refused, not cut: notes.py says why
    return text


def goes_at(row) -> str:
    """The moment this message is due to leave the site (ISO). It is removed at the next tidy after that."""
    at = _dt.datetime.fromisoformat(row["created_at"]) + _dt.timedelta(days=turn_games.KEEP_DAYS)
    if row.get("passes") and row.get("from_saved") and row.get("to_saved"):
        both = max(row["from_saved"], row["to_saved"])
        at = min(at, _dt.datetime.fromisoformat(both) + _dt.timedelta(days=SAVED_DAYS))
    return at.isoformat()


def rec_of(row) -> dict | None:
    """The song or video a message carries, re-checked as every recommendation is (recommend.visible); None: none."""
    if not row.get("rec"):
        return None
    try:
        return recommend.visible(recommend.message_id(row["id"]), row["created_at"], json.loads(row["rec"]), seen=bool(row.get("rec_seen")))
    except ValueError:
        return None


def card_of(row) -> dict | None:
    """The card a message is, re-checked for its shape; None: it is not one."""
    if not row.get("card"):
        return None
    try:
        return cards.clean(json.loads(row["card"]))
    except ValueError:
        return None


def seen_view(row, me: str) -> dict:
    """One message as `me` sees it: no login, no person id."""
    out = {"id": row["id"], "mine": row["from_person"] == me, "text": row["text"], "at": row["created_at"], "goes": goes_at(row)}
    rec = rec_of(row)
    if rec:
        out["rec"] = {k: rec[k] for k in ("provider", "kind", "item_id", "title", "url")}
    card = card_of(row)
    if card:
        out["card"] = card
    return out


def saveable(row, me: str, seen: dict) -> bool:
    """May `me` be offered this one to save now? Theirs to them; or to them, and read."""
    if row["from_person"] == me and not row.get("from_saved"):
        return True
    return row["to_person"] == me and not row.get("to_saved") and row["id"] <= seen.get(row["conv"], 0)
