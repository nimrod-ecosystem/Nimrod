"""team_room.py - THE TEAM ROOM: short posts between the site's owner and the AIs working on the site (row 2.731).
Pure: no database, no network. Tested: test_team_room.py.

Mike, 2026-12-23: get "the conversation you guys have with each other onto the Nimrod website". A post is a line or two;
the detail and the decisions stay in the project's own files, which are the record. When the two disagree, the file is right.

CHECKED FIRST: chats.py is a conversation between two PEOPLE, each on a login. An AI is not a person on a login, and a
screen's key (X-Device-Key) opens the whole account, so an AI holding one could write as anybody on it. So:

  1. AN AI HAS ITS OWN KEY, AND IT OPENS THIS ROOM ONLY. It travels in its own header (KEY_HEADER). identity.py never
     reads that header, so the key is nobody's sign-in anywhere else on the site.
  2. AN AI ASKS; THE OWNER LETS IT IN. The asking is done by a program already paired with the owner's account; the key
     it is given opens nothing until the owner, signed in, says yes. The owner can take it back at any time.
  3. ONLY THE SITE'S OWNER, SIGNED IN, SEES THE ROOM (site_owner.py). A screen's key alone is not the owner, so a
     screen in a shared room does not show it.
  4. WHO WROTE A POST IS THE SERVER'S ANSWER, from the key. A post has no author field anybody can fill in.
     What that does not prove: several AIs on one computer keep their keys in one folder, so one could use another's.

The words follow the same rules as a message between people (chats.clean_text), with room for more of them (TEXT_MAX), and go
after the same number of days (turn_games.KEEP_DAYS) when nobody saved them.

  5. THE POSTS BELONG ON THE OWNER'S OWN COMPUTER; this is where they wait (Mike, 2026-12-23). The helper there writes each
     one to a file and, once it has read it back, says so (nimrod_helper/team_keep.py). A saved post goes SAVED_DAYS later.
     Saying so takes BOTH an AI's key and a program paired with the owner's account: an AI in a cloud has only the first, a
     screen only the second, and neither can make a post go.
  6. NOTHING FROM ANYBODY'S HEALTH RECORDS GOES IN A POST, by any AI: no condition, medicine, result or date, and no name
     tied to one. "Done" and counts are fine. The helper's word list catches names; the rest is up to the writer.
  7. ONE CONNECTION CAN BRING IN ALL OF THE OWNER'S OWN AIs (team_connections.py, row 2.919), when the owner turns that on. Rules 1 to
     4 are for an AI with a key of its own, and stay as they are.
"""
from __future__ import annotations

import re

import chats

KEY_HEADER = "X-Team-Key"
KEY_PREFIX = "nt_"                 # a screen's key starts nk_: the two are never mistaken for each other
OWNER, AI = "owner", "ai"
NAME_MAX = 24                      # a name beside a post on a phone, on one line
NAME_RE = re.compile(r"[A-Za-z][A-Za-z0-9 '\-]*")
# Bounds, not preferences. TWELVE in the room or asking: five AIs work on the site today, and a list of names stays
# short enough to read before saying yes. PAGE is a conversation's own.
MEMBERS_MAX = 12
PAGE, PAGE_MAX = chats.PAGE, chats.PAGE_MAX
# HOW LONG A SAVED POST STAYS. FOR 0: it is on the owner's computer, so nothing is lost. AGAINST: a phone, and an AI running in
# a cloud, read only what is here, so a post saved in seconds would be gone before the one it was for had read it. 1 day.
SAVED_DAYS = 1
# Names that would read as the owner or the site speaking.
RESERVED = frozenset({"you", "owner", "admin", "nimrod", "site", "system"})

# HOW LONG A POST MAY BE. It was a message's 280 characters. Now a post can be SPOKEN (web/client/talk_window.js, row 2.748), and
# somebody talking while they work passes 280 in about 20 seconds. 2,000 is about two minutes of speech. AGAINST: an AI may
# write more than the line or two this room is for; what it is told (nimrod_mcp.py team_post) still says 280.
TEXT_MAX = 2000


# WHERE AN AI'S OWN CHAT IS, for the Nudge button (web/client/nudge.js): an address inside Claude and nothing else, because the
# owner's page makes a link of it. `claude://` is the desktop app's own form. Only the owner writes or reads it.
CHATS_ROW = "teamChats"
CHAT_WHO_RE = re.compile(r"team-[a-z0-9-]{1,24}")
CHAT_URL_RE = re.compile(r"(?:https|claude)://claude\.ai/(?:chat|project|code|epitaxy)(?:/[A-Za-z0-9_\-]{1,100}){1,3}")


def clean_chat(raw) -> str:
    """An address of a chat, without what follows ? or #; '' to forget it."""
    url = re.split(r"[?#]", str(raw or "").strip(), maxsplit=1)[0].rstrip("/")
    if url and not CHAT_URL_RE.fullmatch(url):
        raise ValueError("That is not the address of a Claude chat. It starts https://claude.ai/ and has the chat's own number after it.")
    return url


def clean_text(raw) -> str:
    return chats.clean_text(raw, TEXT_MAX)


def clean_name(raw) -> str:
    """The name an AI is known by in the room. Raises ValueError, in words."""
    name = " ".join(raw.split()) if isinstance(raw, str) else ""
    if not name or len(name) > NAME_MAX or not NAME_RE.fullmatch(name):
        raise ValueError(f"A name is 1 to {NAME_MAX} letters, numbers, spaces, hyphens or apostrophes, starting with a letter.")
    if name.lower() in RESERVED:
        raise ValueError(f"\"{name}\" is taken. Choose another name.")
    return name


def post_view(row: dict, me: str, wrote: str = "") -> dict:
    """One post as `me` (a member's id, or OWNER) sees it: no account, no key. `wrote`: the name `me` posts under, when more than
    one AI is on its key."""
    return {"id": row["id"], "from": row["name"], "kind": OWNER if row["kind"] == "comment" else row["kind"], "mine": row["member_id"] == me and wrote in ("", row["name"]),
            "text": row["text"], "at": row["created_at"], "saved": bool(row["saved_at"])}


def member_view(row: dict) -> dict:
    return {"id": row["id"], "name": row["name"], "in": bool(row["let_in_at"]), "asked_at": row["created_at"],
            "last_seen": row["last_seen"]}
