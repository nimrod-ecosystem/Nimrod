"""chats.py - A CONVERSATION BETWEEN TWO PEOPLE (row 2.717). Pure: no database, no network. Tested: test_chats.py.

Mike, 2026-12-22: little messages beside a game "like how Words with Friends had", as one thing every panel can show and
not something built inside a game. "Messages for you" already carries a note one way, onto somebody's screen; a note has
nowhere to answer. This is the answer.

WHERE IT IS KEPT, AND FOR HOW LONG. One copy, in its own table (db.py `chat_messages`), removed after turn_games.KEEP_DAYS
(argued there). NOT in the event log, where a note is: nothing is ever removed from that log, and Mike does not want people's
words kept for good (2026-12-23). A connection that ends leaves what was said readable by both until its time is up.

WHO IT IS BETWEEN: two PEOPLE, not two logins. One login can hold a family; what Robin writes to Sam is Robin's.

WHO MAY WRITE is the switch that already exists, "Messages from them: on / off", on the card of somebody you are
connected with (links.py `messages`). Two people on one login need no permission from anybody.

WHO WROTE IT IS THE SERVER'S ANSWER, as for a note (notes.py): a message has no author field a page could fill in.
"""
from __future__ import annotations

import hashlib

import notes

MAX_TEXT = notes.MAX_TEXT          # the note's own length: one rule for a short message
PAGE = 30                          # how many one page brings: about two phone screens
PAGE_MAX = 100                     # bounds one request, not a person
SEEN_KEY = "chat-seen"             # person state: { "<conversation>": the newest message read }

# THIRTY A MINUTE, per writer per conversation. A note is allowed twelve in ten minutes because it is meant to be THE note;
# people chatting send several short lines in a row. What this stops is a stuck button or a script.
LIMIT, WINDOW_S = 30, 60.0


def conversation(a: str, b: str) -> str:
    """The conversation between two people: the same name from either side. Their ids are not readable in it."""
    lo, hi = sorted((a, b))
    return hashlib.sha256(f"{lo}|{hi}".encode()).hexdigest()[:32]


def clean_text(raw) -> str:
    """The words as they are kept. Raises ValueError, in words, on a message that is not one."""
    text = "" if not isinstance(raw, str) else raw.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text:
        raise ValueError("Write a message first.")
    if len(text) > MAX_TEXT:
        raise ValueError(f"A message is at most {MAX_TEXT} characters.")   # refused, not cut: notes.py says why
    return text


def seen_view(row, me: str) -> dict:
    """One message as `me` sees it: no login, no person id."""
    return {"id": row["id"], "mine": row["from_person"] == me, "text": row["text"], "at": row["created_at"]}
