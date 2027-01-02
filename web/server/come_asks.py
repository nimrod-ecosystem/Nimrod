"""come_asks.py - "COME HERE WHEN YOU HAVE A MINUTE", TO SOMEBODY WITH THEIR OWN LOGIN (row 2.831, beta). The rules, pure.

Until now the ask went only to people on the same login: a letter put on the card of somebody whose profile lives on another
login lay in a mailbox no screen reads. Now app.py passes that one kind on to their own mailbox, and the answer back.

CHECKED FIRST: links.py already holds what one connected login may do for a person on another (messages, games, set up), so this
is three more capabilities there, not a new table. notify.js already has the kind, its words and its answers.

*** WHO SAYS YES. ***
  CAP     may ask this person to come. The person's OWN login switches it, and it STARTS OFF (between two adults, a login that
          can make somebody else's screen ding is theirs to give).
  WANTED  a parent or guardian has asked to look after CAP. It allows nothing. Written by the one who asks.
  KEPT    the person's own login said yes to that. While it is there CAP cannot be switched off from the person's side; only
          the parent or guardian ends it. Mike, 2026-12-26: "I wouldn't want the notifications to be turned off because if I'm
          asking him to come, then it's important."
  WHY A YES IS NEEDED ONCE: a connection is between any two logins. If either could name itself the other's guardian, anybody
  connected could make their notices impossible to refuse. With the yes, nobody is bound without being told in words first.
  STOP SHARING STILL ENDS IT, from either side, as it ends everything on a connection. Mike, 2026-12-27, after first asking for
  a lock: "they would have the right to sort of emancipate themselves. How do you know they're still a child?" So nobody is held
  in a connection. Whoever stops is told first what stops working, and the other side gets a notice that it ended (ENDED).

*** NOT THE GUARDIAN SET (screen_access.py). *** That set also lets somebody see the screen without asking and drop in on a call.
Saying yes to "you can always ask me to come" must not hand those over, so this stands by itself.

*** WHAT TRAVELS IS WRITTEN HERE, NOT BY THE PAGE. *** One fixed sentence, or one of its three answers, and a name the receiving
side already uses. So no words of anybody's own reach another login this way (messages are their own switch).
"""
from __future__ import annotations

CAP = "come_ask"
WANTED = "come_ask_wanted"
KEPT = "come_ask_kept"
CAPS = (CAP, WANTED, KEPT)

KIND = "come-here"
REPLY = "reply"
WORDS = "come here when you have a minute"                          # notify.js NOTIFY_KINDS, checked by test_come_asks.py
ANSWERS = ("On my way", "In a few minutes", "Not right now")
SEEN = "Saw it"     # OK pressed with no answer (client notify.js SEEN_ANSWER)
DONE = "Pressed OK on the reminder"     # the reminder "In a few minutes" leaves, done with (client notify.js DONE_ANSWER)

# TEN IN TEN MINUTES, for each asker and person. Enough for somebody who presses again and again because nobody came; it stops a
# stuck switch or a script from dinging on somebody's screen all evening. An answer is counted the same way.
LIMIT = 10
WINDOW_S = 600.0

# Written when somebody presses Stop sharing (app.py stop_sharing): not a kind anybody picks. notify.js ENDED_KIND shows it.
ENDED = "sharing-ended"
# The words carry on from the name ("Sky stopped sharing with you."). At most notify.js ANSWER_MAX letters, or the page cuts them.
ENDED_WORDS = "stopped sharing with you. You cannot ask each other to come now."

OFF = "They have not said you may ask them to come. They can turn it on from your card, on their own login."
GONE = "This card does not reach them now."
TOO_MANY = "That is a lot of asking. Try again in a few minutes."
KEPT_SAYS = "Your parent or guardian looks after this one, so it stays on. Only they can change it."
NOT_ASKED = "Nobody is asking for that now."


def state(caps: list[tuple[str, str, str, str]], *, owner: str, other: str, person: str | None = None) -> dict:
    """{on, asked, kept}: may `other` ask `owner`'s people (or this one) to come? `caps`: db.come_caps' rows, (the person's
    login, the person, the capability, who holds it). PURE."""
    have = {c for acct, pid, c, who in caps if acct == owner and who == other and (person is None or pid == person)}
    kept = KEPT in have
    return {"on": CAP in have or kept, "asked": WANTED in have and not kept, "kept": kept}


def letter(*, from_card: str, from_name: str, to: str, always: bool) -> dict:
    """What lands in the person's mailbox. `login`: 'other' marks one that came from another login (notify.js reads it). PURE."""
    return {"from": from_card, "fromName": from_name, "to": to, "toName": "", "words": WORDS, "login": "other",
            **({"always": True} if always else {})}


def ended_letter(*, from_name: str, to: str) -> dict:
    """The last notice from a connection. No card to answer to: it has gone. PURE."""
    return {"from": "", "fromName": from_name, "to": to, "toName": "", "words": ENDED_WORDS}


def answer_letter(*, answer: str, from_card: str, from_name: str, to: str) -> dict:
    """The answer, for the asker's mailbox. Raises ValueError for anything but one of the three, that it was seen, or that the reminder is done with. PURE."""
    if answer not in (*ANSWERS, SEEN, DONE):
        raise ValueError("not one of the answers")
    return {"re": 0, "reKind": KIND, "answer": answer, "from": from_card, "fromName": from_name, "to": to, "login": "other"}


def answers_one(events: list[dict], re, card: str) -> bool:
    """Is this an answer to an ask that came from another login through `card`? Only then does it leave this login. PURE."""
    return any(e.get("id") == re and e.get("kind") == KIND and (e.get("data") or {}).get("login") == "other"
               and (e.get("data") or {}).get("from") == card for e in events or []) and bool(card)
