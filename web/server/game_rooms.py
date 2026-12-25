"""game_rooms.py - PLAYING TOGETHER FROM MORE THAN ONE SCREEN: a game room held in this process.

Mike, 2026-10-06: *"There should be multiplayer that you can play local, online or over calls."* Local play
(several people taking turns on one screen) shipped with Quiz mix (bebe5b8). This is the other two: a room
that several screens join, so each player answers on their own screen, and the same room offered to the
person on the other end of a call.

WHAT THE ROOM IS. A code, a HOST device (the screen that opened it), the SEATS (each seat belongs to exactly
one device), the host's view of the game (round, whose turn, the table), and the one turn that is out at a
remote seat right now. ONLY THE HOST CHANGES THE GAME. Every other device can do three things: ask to join,
answer the turn the host gave one of ITS OWN seats, and leave.

*** NO PERSON'S LEVELS CROSS LOGINS. *** Each device deals its own seats' questions off its own login's
ladders and judges them there, and sends back exactly {seat, category, right, points}. The room never holds a
question, an answer, a rating or a level - so another login's screen cannot read them, and nothing here can
write another login's records (claims.state_target's rule: a screen never writes another login's rows).

WHY A SOCKET OF ITS OWN AND NOT THE DRIVE SOCKET (the brief said the drive socket; argued, both ways):
  FOR the drive socket: one connection per screen instead of two; it already authenticates, reconnects and
    carries the call's signalling.
  AGAINST, and it decides it: the drive socket's door is `grants.may_drive` - "may this login PRESS BUTTONS on
    this person's screens". A friend connected through `links.py` is not, and should not be, allowed that. To
    play a quiz with them over the drive socket they would need a drive grant, which hands them the screen's
    controls. A game door that requires a control grant is a security regression dressed as reuse. So this
    socket has its own door (signed in, any login), and WHO MAY JOIN WHICH ROOM is decided here, per room.
  AND IT MAKES "never a control press" STRUCTURAL rather than a rule somebody must remember: this handler
    holds no reference to the drive rooms' screens and no path to a verb or a bus topic. The ONE thing it
    puts on the drive socket is a server-built invitation to the people on a call (below), sent only to the
    DRIVERS of that person's room - the callers - never to a screen.
  The drive socket's discipline is copied, not loosened: a fixed list of message kinds, every field checked
  and copied (never relayed as given), a size cap measured before parsing, a per-connection rate limit, and
  rooms cleaned up on their own.

WHO MAY JOIN A ROOM (`relation`, supplied by app.py so this file stays pure):
  * 'same'       the same login (another of your own screens, your phone): joins by code at once.
  * 'connected'  a login connected to the host's through links.py (a friend, family): by code, and the host
                 sees who wants in and lets them in - unless the room says "anyone connected may join".
  * 'call'       a login that may use the screens of the person a CALL room was opened for (the people who
                 can call that screen at all - the same door the call page uses): joins at once. Argued: the
                 screen opening "on this call" IS the invitation, and the person at that screen may be unable
                 to press "Let them in" - a call game that needed that press would not work for them.
  * anybody else: refused, with exactly the words used for a code that does not exist, so the code space
    cannot be used to find out which rooms are real. Wrong codes are also counted per login and throttled.

THE WAITING STATES END BY THEMSELVES. A screen must never enter a state that only an input can leave when the
person in front of it cannot give that input (CLAUDE.md). Every wait here has a clock on the server, and the
client keeps its own backstop for a server it can no longer hear:
  a join nobody answers (ADMIT_WAIT_S), a host that dropped and did not come back (HOST_GONE_S), a seat whose
  screen dropped on its turn (SEAT_AWAY_S), a turn nobody answers (TURN_MAX_S), a device gone for good
  (DEVICE_GONE_S), a room nobody touches (ROOM_IDLE_S) and any room at all (ROOM_MAX_S).

ASKING A SCREEN TO OPEN THE GAME, FROM THE CALL (2026-10-12, `CallAsks` below). Mike: "some of the games could be
good to play online or over a call." Until now a call game started at the SCREEN ("Play together", then "On this
call"): two presses by the person who may be least able to make them. Now the CALLER can ask, with one press on the
call page: the drive socket carries `{type: "game-ask", game}` from a DRIVER to that person's SCREENS, rebuilt here
from the server's own record (the game from the fixed list, the asker's name as the server knows it - never a name
the page sent). The screen opens a call room exactly as "On this call" does, the invitation comes back the usual way,
and the call page joins it without another press.
  WHICH GATE, argued both ways:
    the game socket's own door (signed in, any login, then per room) - FOR: it is where rooms live. AGAINST, and it
      decides it: an ask makes a SCREEN do something (open the game, start it). That is a press on somebody's
      screen, and pressing a screen's buttons is exactly the drive socket's door, `grants.may_drive`.
    the drive socket's door - the caller already passes it (calling a screen IS that door), so the ask adds no
      power: the same caller could open the game with `select` and `next` today. A watch-only socket (following,
      waiting for a yes, refused) can send nothing at all (app.py drops it first), so seeing a screen never becomes
      starting a game on it. And the screen applies the person's own input gate (drive.js `attachDriveToBus`), the
      same rule a remote press meets - a screen set to "only the person in the room" refuses an ask too.
  It holds nothing: the ask is relayed and forgotten, apart from when this socket last asked (CALL_ASK_GAP_S).

PHONES AS CONTROLLERS (2026-12-25, row 2.785). Mike: *"having your phone as a controller with its own screen built in"*. In a
PAD_GAMES room the TV runs the whole game and holds no seat; each seat is a phone. Two more kinds, only in such a room:
  `show`   the host: what each phone offers now, [{seat, serial, line, buttons: [{id, label}]}]. It replaces what was there. A
           phone is sent its OWN seats' and nobody else's, so a card or a secret is not on another phone to be found.
  `press`  a phone: one of the buttons it was just shown, by id. Anything else is dropped, so a phone can press nothing the
           host did not offer it, and nothing on the screen but this game.
Here a question's words and choices DO pass through (the TV deals for everybody, so no login's levels cross). They are held
in memory while they are on the phone, for one that dropped out and came back, and go with the room.
The TV alone is told whose sign-in each phone is on (`mine`, `login`, `from`): a name is typed, so it is only a label, and
which player a phone may be goes by the account. `login` is a number made up for this room, not an account id.
The join door is the same as any room's: signed in, and the same login or a connected one. Or a guest:

A GUEST'S PHONE, NO ACCOUNT (2026-12-25). Mike: *"people can use a guest account to ... use their phones as a controller. That's
fine."* A guest comes through a socket of their own (app.py /api/game/guest) that carries no sign-in, so nothing else on the site
is any more open to them than to a stranger. `handle(..., guest=<address>)` is that socket, and what it may do is shorter:
  - GUEST_KINDS only, and only in a GUEST_GAMES room. It can open no room and answer no other game's turn.
  - One seat, and let in each time by somebody at the TV, whatever the room's `admit` says.
  - THE PASS is the key every joined screen gets. It is for this room, it brings the same guest back without asking again (a phone
    that locked or reloaded), with the name and the place the TV said yes to, for PASS_S after they left. It goes with the room, and
    a phone the TV took out has none.
  - The TV can stop guests asking (`guests`), and they never hold every waiting place, so somebody connected can still ask.
  - Guesses are counted per address and for all guests together, since an address can be made up. *** HONEST LIMIT: *** somebody
    who sets out to can use up that count, and then no new guest gets in for a while; or every guest socket, and then a guest whose
    line dropped cannot come back either. Phones that are signed in are not touched by it.
A guest can tell that a code is a party game that is open; every other room answers as a code that does not exist does.

IN-MEMORY, AND THEREFORE SINGLE-INSTANCE - exactly drive.py's honest limit, for the same reason: on one Render
web service that is correct; two instances need Redis pub/sub, not a bigger dict. Nothing is written to the
database, so there is nothing new to list on the privacy page.

PURE: no I/O. Every method returns an OUTBOX - a list of (target, payload) - and app.py does the sending. A
target is a connection object (only its identity is used) or ("call", person_id): the drivers of that
person's drive room.
"""

from __future__ import annotations

import json
import re
import secrets
import time
import unicodedata
from collections import deque
from dataclasses import dataclass, field

# ---------------------------------------------------------------------------------------------------
# WHAT MAY CROSS THE WIRE
# ---------------------------------------------------------------------------------------------------
# The kinds a device may SEND. Mirrored in game_room.js, and duplicated rather than shared, for the reason
# drive.py gives for its verbs: a boundary that widens because another file grew an entry is not a boundary.
GAME_KINDS = frozenset({"room", "join", "admit", "turn", "answer", "leave", "ping", "show", "press"})
# The games a room may be for. Word Builder joined Quiz mix on 2026-10-12 (Mike: Word Builder is the next game
# playable together from a call).
GAMES = frozenset({"quiz_mix", "word_builder", "party_board", "whodunit"})
# The games where a phone is a controller (the header). They are not offered on a call: a caller's page opens the game itself.
PAD_GAMES = frozenset({"party_board", "whodunit"})
ADMIT_MODES = frozenset({"ask", "connected"})
PHASES = frozenset({"lobby", "playing", "done"})

# 4 KB, measured on the raw text BEFORE it is parsed. The largest legitimate message is the host's table for
# four seats with a sixty-character category - a few hundred bytes. Without a cap the room is a broadcast pipe.
MAX_GAME_BYTES = 4096
# = adaptive_play.js MAX_PLAYERS: a game's turn order holds four, wherever the four are sitting.
MAX_SEATS = 4
# A pad game's seats are phones: = party_board.js PLAYERS_MAX, "at least 8" (Mike, 2026-12-24).
PAD_SEATS = 8
# What a phone can be shown. 12 buttons is a tall phone's worth; the longest question in the packs fits 240 characters.
MAX_BUTTONS = 12
MAX_LINE = 240
MAX_WAITING = 6            # asking to join at once; a family is a handful, a loop is hundreds
MAX_NAME = 40
MAX_LABEL = 60
MAX_UNIT = 20                 # what a phone counts, "cases won": it stands beside a name on a phone's top line
MAX_POINTS = 3             # question_pick.js turnPoints: 1 + round(2 x (1 - chance)), at most 3

# WHAT EACH GAME'S TURN MAY CARRY (2026-10-12, Word Builder together). The wire is ONE shape for every game - a turn
# is {seat, serial, round, category}, an answer is {seat, serial, category, right, points} - and the room holds it
# per game to the least that game needs. Argued, for Word Builder:
#   WHAT A TURN IS: one word found from the player's own letters, dealt on THEIR screen off THEIR ladder, exactly as
#     a Quiz mix turn is one question. So it needs nothing new on the wire: which seat, which turn, right or not,
#     and the points. The letters, the word typed or said, the hints, the level: none of them crosses.
#   ONE CATEGORY, FIXED HERE (GAME_CATEGORY): Word Builder has no rounds of different kinds, so the host's category
#     (and its free-text label) is replaced with the server's own on every turn, state and answer of a Word Builder
#     room. A host can therefore never put the letters, or a word, into the label for another screen to read.
#   ONE POINT A WORD (GAME_POINTS): every word found is worth one, as on one screen (word_builder.js: "a point"); a
#     screen claiming more is held to it, as a wrong answer claiming points is held to none.
#   Considered and left out: the word's length or whether it was a bonus word (both say something about what was
#     typed, and nothing at the host needs them), a "skipped" flag from the guest (a turn given up is right=false,
#     0 points; the server's own skips already carry `skipped`).
GAME_POINTS = {"quiz_mix": MAX_POINTS, "word_builder": 1}
GAME_CATEGORY = {"word_builder": {"group": "words", "id": "word_builder", "label": "Word builder"}}

# A code people read off a screen and type: no I/L/1, no O/0. 31^6 is about 887 million, and a code alone
# is not a key (the join door above still applies).
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LEN = 6

# ---------------------------------------------------------------------------------------------------
# THE CLOCKS (seconds), each argued
# ---------------------------------------------------------------------------------------------------
# A join waits this long for the host's yes or no: long enough for somebody to walk over to the screen,
# short enough that the asking screen is not left saying "waiting" through dinner.
ADMIT_WAIT_S = 120
# The host's socket dropped: the room waits this long for it to come back (facility wifi blips) before it
# closes and every other screen goes back to its own game.
HOST_GONE_S = 30
# A seat's screen dropped ON ITS TURN: the turn is skipped after this, so nobody waits on a dead screen.
SEAT_AWAY_S = 20
# A dropped screen that does not come back is taken out of the room (its seats too) after this.
DEVICE_GONE_S = 120
PASS_S = DEVICE_GONE_S     # a guest who left (a reload counts) may come back unasked for as long as a dropped phone keeps its seat
# A turn out at another screen and never answered is skipped after this. The longest time limit a player
# can set is 60 s (quiz_mix.js answerTime); with no limit set, a slow player still gets two and a half
# minutes - and the host can skip sooner by hand.
TURN_MAX_S = 150
# A room the host has not touched for this long (a lobby left open, a game abandoned) closes.
ROOM_IDLE_S = 30 * 60
# And no room lives longer than this, touched or not.
ROOM_MAX_S = 6 * 3600
# How often app.py's socket loops wake to run the clocks when nothing is arriving.
SWEEP_S = 5
# A caller may ask a screen to open a game at most once in this long (per socket). The call page sends one ask per
# press and waits up to 20 s for the room (call_page.js GAME_ASK_WAIT_MS), so a person never meets this; a loop on a
# page that pressed it a hundred times would otherwise make a screen open and close rooms as fast as it could.
CALL_ASK_GAP_S = 10

# ---------------------------------------------------------------------------------------------------
# THE BOUNDS
# ---------------------------------------------------------------------------------------------------
MAX_ROOMS = 1000
MAX_ROOMS_PER_ACCOUNT = 3
# Per connection: four messages a second, bursts of twenty. A host sends one message per turn change; a
# guest one per answer. Anything near this is a loop.
RATE_PER_S = 4.0
RATE_BURST = 20
# Wrong or refused codes per login: ten in ten minutes, the same shape as the pairing-code throttle.
JOIN_MISSES = 10
JOIN_MISS_WINDOW_S = 600
# Guests (no account), see the header. GUEST_MISSES is for every guest together: at 1,000 wrong codes in ten minutes, finding one of
# ten open games among 31^6 codes takes about 600 days on average, and all it wins is asking somebody's TV to be let in.
# Who Took the Pie is not one yet: what it does with a guest's name has not been looked at.
GUEST_GAMES = frozenset({"party_board"})
GUEST_KINDS = frozenset({"join", "press", "leave", "ping"})
GUEST_MISSES = 1000
MAX_GUESTS = 64               # guest sockets at once: 8 full games. Measured 2026-12-25 on a bare server with the limits in render.yaml: 200
                              # sockets of strangers sending all they can took about 180 MB, and the site has 512 MB in all
MAX_GUESTS_PER_ADDRESS = 16   # one home is one address: two full games in it
GUEST_IDLE_S = 20             # a guest's socket that is in no game closes; the page opens one only when Join is pressed
GUEST_FRAMES_PER_S = 40       # ten times what a phone may send (RATE_PER_S): past it the socket is closed, not only ignored
MAX_GUESTS_WAITING = 4        # of MAX_WAITING's 6: two are left for somebody connected
MAX_PASSES = 32               # guests who left a game and may come back: four times its seats

# Nine digits: a room counts its screens and askers up, and an id past the pattern could be neither let in nor taken out.
_SEAT_RE = re.compile(r"^d\d{1,9}\.\d$")
_DEVICE_RE = re.compile(r"^d\d{1,9}$")
_WAITER_RE = re.compile(r"^w\d{1,9}$")
_GROUP_RE = re.compile(r"^[a-z]{1,16}$")
_CAT_RE = re.compile(r"^[a-z0-9:_.-]{1,64}$")
_BUTTON_RE = re.compile(r"^[a-z0-9_-]{1,24}$")
_KEY_RE = re.compile(r"^[A-Za-z0-9_-]{16,64}$")
_PERSON_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


# ---------------------------------------------------------------------------------------------------
# VALIDATION - pure; the rules here ARE the security story, so they are testable without a socket
# ---------------------------------------------------------------------------------------------------
def normalize_code(code) -> str | None:
    """'kx4-9pm' -> 'KX49PM'; None when it cannot be a code."""
    if not isinstance(code, str) or len(code) > 32:
        return None
    c = "".join(ch for ch in code.upper() if ch.isalnum())
    if len(c) != CODE_LEN or any(ch not in CODE_ALPHABET for ch in c):
        return None
    return c


def _is_int(v, lo: int, hi: int) -> bool:
    # bool is an int in Python; a `true` where a number belongs is not a number.
    return isinstance(v, int) and not isinstance(v, bool) and lo <= v <= hi


def clean_name(s) -> str:
    """A seat's name as another screen will show it: printable characters only, trimmed, capped."""
    if not isinstance(s, str):
        return ""
    t = "".join(ch for ch in s if ch.isprintable())
    t = " ".join(t.split())
    return t[:MAX_NAME]


# Letters by their class, with nothing to see: the Hangul fillers.
_BLANK_LETTERS = frozenset("\u115f\u1160\u3164\uffa0")


def guest_name(s) -> str:
    """A stranger's name, for the person deciding whether to let them in: no quote marks (the TV puts it in quotes), at most two
    accents on a letter, and at least one letter or number that can be seen."""
    out, marks = [], 0
    for ch in clean_name(s):
        marks = marks + 1 if unicodedata.category(ch) in ("Mn", "Me") else 0
        if marks <= 2 and ch not in '"\u201c\u201d\u201e\u201f\u2033\uff02' and ch not in _BLANK_LETTERS:
            out.append(ch)
    t = " ".join("".join(out).split())
    return t if any(ch.isalnum() for ch in t) else "Guest"


def clean_line(s, most: int = MAX_LINE) -> str:
    """Words for a phone to show: printable characters only, trimmed, capped."""
    if not isinstance(s, str):
        return ""
    return " ".join("".join(ch if ch.isprintable() else " " for ch in s).split())[:most]


def _shows(v) -> list | None:
    """What each phone offers now, copied field by field; None when any of it is not as it should be."""
    if not isinstance(v, list) or len(v) > PAD_SEATS:
        return None
    out, seen = [], set()
    for x in v:
        if not isinstance(x, dict):
            return None
        seat, buttons = x.get("seat"), x.get("buttons", [])
        if not isinstance(seat, str) or not _SEAT_RE.match(seat) or seat in seen or not _is_int(x.get("serial"), 0, 10 ** 9):
            return None
        if not isinstance(buttons, list) or len(buttons) > MAX_BUTTONS:
            return None
        bs = []
        for b in buttons:
            if not isinstance(b, dict) or not isinstance(b.get("id"), str) or not _BUTTON_RE.match(b["id"]):
                return None
            bs.append({"id": b["id"], "label": clean_line(b.get("label"), MAX_LABEL)})
        seen.add(seat)
        out.append({"seat": seat, "serial": x["serial"], "line": clean_line(x.get("line")), "buttons": bs})
    return out


def _names(seats) -> list | None:
    if not isinstance(seats, list) or not (1 <= len(seats) <= MAX_SEATS):
        return None
    out = []
    for s in seats:
        raw = s.get("name") if isinstance(s, dict) else s
        out.append(clean_name(raw) or f"Player {len(out) + 1}")
    return out


def _category(c, *, label: bool = True) -> dict | None:
    if not isinstance(c, dict):
        return None
    g, i = c.get("group"), c.get("id")
    if not isinstance(g, str) or not _GROUP_RE.match(g) or not isinstance(i, str) or not _CAT_RE.match(i):
        return None
    out = {"group": g, "id": i}
    if label:
        lab = c.get("label", "")
        if not isinstance(lab, str):
            return None
        out["label"] = clean_name(lab[:4 * MAX_LABEL])[:MAX_LABEL]
    return out


def _state(st) -> dict | None:
    """The host's view of the game: what every screen in the room shows. Fields copied one by one."""
    if not isinstance(st, dict):
        return None
    phase = st.get("phase")
    if phase not in PHASES:
        return None
    out = {"phase": phase, "round": 0, "rounds": 0, "category": None, "turn": None, "totals": {}}
    if clean_line(st.get("line")):
        out["line"] = clean_line(st["line"])        # the TV's own line, for the phones (a pad game's only: `_update`)
    if st.get("unit") is not None:                  # what the totals count, one and many (a pad game's only, like the line)
        u = [clean_line(x, MAX_UNIT) for x in st["unit"]] if isinstance(st["unit"], list) and len(st["unit"]) == 2 else []
        if not all(u) or not u:
            return None
        out["unit"] = u
    if "round" in st:
        if not _is_int(st["round"], 0, 999):
            return None
        out["round"] = st["round"]
    if "rounds" in st:
        if not _is_int(st["rounds"], 0, 99):
            return None
        out["rounds"] = st["rounds"]
    if st.get("category") is not None:
        cat = _category(st["category"])
        if cat is None:
            return None
        out["category"] = cat
    if st.get("turn") is not None:
        if not isinstance(st["turn"], str) or not _SEAT_RE.match(st["turn"]):
            return None
        out["turn"] = st["turn"]
    tot = st.get("totals")
    if tot is not None:
        if not isinstance(tot, dict) or len(tot) > PAD_SEATS:
            return None
        for k, v in tot.items():
            if not isinstance(k, str) or not _SEAT_RE.match(k) or not _is_int(v, 0, 99999):
                return None
            out["totals"][k] = v
    return out


def parse_game(raw) -> dict | None:
    """One inbound frame, validated. Returns a CLEAN copy (only the fields named here), or None to drop it.

    The size is checked on the raw text before anything is parsed, because that is what crossed the wire.
    """
    if isinstance(raw, (bytes, bytearray)):
        try:
            raw = raw.decode("utf-8")
        except UnicodeDecodeError:
            return None
    if not isinstance(raw, str) or len(raw) > MAX_GAME_BYTES or len(raw.encode("utf-8")) > MAX_GAME_BYTES:
        return None
    try:
        m = json.loads(raw)
    except (ValueError, RecursionError):
        return None
    if not isinstance(m, dict):
        return None
    kind = m.get("kind")
    if not isinstance(kind, str) or kind not in GAME_KINDS:
        return None

    if kind == "ping":
        return {"kind": "ping"}

    if kind == "room":
        if "open" in m:
            o = m["open"]
            if not isinstance(o, dict) or o.get("game") not in GAMES:
                return None
            pads = o["game"] in PAD_GAMES
            names = ([] if o.get("seats") == [] and o.get("person") is None else None) if pads else _names(o.get("seats"))
            admit = o.get("admit", "ask")
            person = o.get("person")
            if names is None or admit not in ADMIT_MODES:
                return None
            if person is not None and (not isinstance(person, str) or not _PERSON_RE.match(person)):
                return None
            return {"kind": "room", "open": {"game": o["game"], "seats": names, "admit": admit, "person": person}}
        if "resume" in m:
            r = m["resume"]
            if not isinstance(r, dict):
                return None
            code, key = normalize_code(r.get("code")), r.get("key")
            if code is None or not isinstance(key, str) or not _KEY_RE.match(key):
                return None
            return {"kind": "room", "resume": {"code": code, "key": key}}
        out = {"kind": "room"}
        if "state" in m:
            st = _state(m["state"])
            if st is None:
                return None
            out["state"] = st
        if "admit" in m:
            if m["admit"] not in ADMIT_MODES:
                return None
            out["admit"] = m["admit"]
        if "guests" in m:
            if not isinstance(m["guests"], bool):
                return None
            out["guests"] = m["guests"]
        return out if len(out) > 1 else None

    if kind == "join":
        code = normalize_code(m.get("code"))
        names = _names(m.get("seats"))
        if code is None or names is None:
            return None
        out = {"kind": "join", "code": code, "seats": names}
        key = m.get("key")
        if key is not None:
            if not isinstance(key, str) or not _KEY_RE.match(key):
                return None
            out["key"] = key
        return out

    if kind == "admit":
        w, yes = m.get("id"), m.get("yes")
        if not isinstance(w, str) or not _WAITER_RE.match(w) or not isinstance(yes, bool):
            return None
        return {"kind": "admit", "id": w, "yes": yes}

    if kind == "turn":
        seat, cat = m.get("seat"), _category(m.get("category"))
        if not isinstance(seat, str) or not _SEAT_RE.match(seat) or cat is None:
            return None
        if not _is_int(m.get("serial"), 0, 10 ** 9) or not _is_int(m.get("round", 0), 0, 999):
            return None
        return {"kind": "turn", "seat": seat, "serial": m["serial"], "round": m.get("round", 0), "category": cat}

    if kind == "answer":
        seat, cat = m.get("seat"), _category(m.get("category"), label=False)
        if not isinstance(seat, str) or not _SEAT_RE.match(seat) or cat is None:
            return None
        if not _is_int(m.get("serial"), 0, 10 ** 9) or not isinstance(m.get("right"), bool):
            return None
        if not _is_int(m.get("points"), 0, MAX_POINTS):
            return None
        # A wrong answer earns nothing: a screen claiming points for a miss is not believed.
        pts = m["points"] if m["right"] else 0
        return {"kind": "answer", "seat": seat, "serial": m["serial"], "category": cat, "right": m["right"], "points": pts}

    if kind == "show":
        shows = _shows(m.get("shows"))
        return None if shows is None else {"kind": "show", "shows": shows}

    if kind == "press":
        seat, b = m.get("seat"), m.get("id")
        if not isinstance(seat, str) or not _SEAT_RE.match(seat) or not isinstance(b, str) or not _BUTTON_RE.match(b):
            return None
        if not _is_int(m.get("serial"), 0, 10 ** 9):
            return None
        return {"kind": "press", "seat": seat, "serial": m["serial"], "id": b}

    if kind == "leave":
        d = m.get("id")
        if d is None:
            return {"kind": "leave"}
        if not isinstance(d, str) or not (_DEVICE_RE.match(d) or _WAITER_RE.match(d)):
            return None
        return {"kind": "leave", "id": d}

    return None


def held_category(game: str, cat, *, label: bool = True):
    """A category as a room of `game` may carry it: the game's own fixed one (GAME_CATEGORY), whatever was sent,
    or - for a game with no fixed category - what was sent (already cleaned by parse_game). None stays None."""
    fixed = GAME_CATEGORY.get(game)
    if fixed is None or cat is None:
        return cat
    return dict(fixed) if label else {"group": fixed["group"], "id": fixed["id"]}


def held_points(game: str, right: bool, points: int) -> int:
    """The points a right answer in a room of `game` may be worth: at most GAME_POINTS for that game, never any for
    a wrong one."""
    if not right:
        return 0
    return max(0, min(int(points), GAME_POINTS.get(game, MAX_POINTS)))


# ---------------------------------------------------------------------------------------------------
# THE ROOMS
# ---------------------------------------------------------------------------------------------------
HOST = "d0"


@dataclass
class _Device:
    id: str
    conn: object
    account: str
    how: str                 # 'host' | 'same' | 'connected' | 'call' | 'guest'
    key: str
    seats: list
    away_since: float | None = None
    frm: str = ""            # the login's own name, for the TV of a pad game
    asked: str = ""          # the waiter it was, when the host let it in: a yes is for the one who asked, not for a name


@dataclass
class _Waiter:
    id: str
    conn: object
    account: str
    how: str
    names: list
    since: float
    frm: str


@dataclass
class _Room:
    code: str
    game: str
    host_account: str
    admit: str
    call_person: str | None
    created: float
    touched: float
    devices: dict = field(default_factory=dict)     # id -> _Device, in joining order (HOST first)
    seats: list = field(default_factory=list)       # [{id, name, device}], in turn order
    waiting: dict = field(default_factory=dict)     # id -> _Waiter
    state: dict = field(default_factory=lambda: {"phase": "lobby", "round": 0, "rounds": 0, "category": None,
                                                 "turn": None, "totals": {}})
    turn: dict | None = None                        # {seat, device, serial, round, category, since}
    shows: dict = field(default_factory=dict)       # a pad game's: seat -> what its phone offers now
    logins: list = field(default_factory=list)  # accounts, in the order they were met (`_login`)
    passes: dict = field(default_factory=dict)      # guests who left: their key -> {account, names, id, until}
    guests: bool = True                             # may guests ask (GUEST_GAMES only)
    held: list = field(default_factory=list)        # answers that arrived while the host was away
    next_dev: int = 1
    next_wait: int = 1


class GameRooms:
    """Every game room in this process.

    relation(account, host_account, call_person) -> 'same' | 'connected' | 'call' | None
    may_person(account, person_id) -> bool        may this login open a call room for that person
    name_of(account) -> str                       what a host sees for another login asking to join
    """

    def __init__(self, *, relation, may_person=lambda a, p: False, name_of=lambda a: "",
                 now=time.monotonic, code=None, guest_door=lambda: True):
        self._relation = relation
        self._may_person = may_person
        self._name_of = name_of
        self._guest_door = guest_door              # is the guests' own socket open on this server (app.py)
        self._now = now
        self._code = code or (lambda: "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LEN)))
        self._rooms: dict[str, _Room] = {}
        self._where: dict = {}                     # conn -> (code, device id or waiter id)
        self._buckets: dict = {}                   # conn -> [tokens, last]
        self._misses: dict[str, deque] = {}
        self._last_sweep = 0.0

    # ---- bookkeeping ------------------------------------------------------------------------------
    def __len__(self) -> int:
        return len(self._rooms)

    def connections(self) -> int:
        return len(self._where)

    def room(self, code: str) -> _Room | None:
        return self._rooms.get(code)

    def _rate_ok(self, conn) -> bool:
        now = self._now()
        b = self._buckets.get(conn)
        if b is None:
            b = self._buckets[conn] = [float(RATE_BURST), now]
        b[0] = min(float(RATE_BURST), b[0] + (now - b[1]) * RATE_PER_S)
        b[1] = now
        if b[0] < 1.0:
            return False
        b[0] -= 1.0
        return True

    def _missed(self, account: str) -> None:
        q = self._misses.setdefault(account, deque())
        q.append(self._now())

    def _throttled(self, account: str, most: int = JOIN_MISSES) -> bool:
        q = self._misses.get(account)
        if not q:
            return False
        cut = self._now() - JOIN_MISS_WINDOW_S
        while q and q[0] <= cut:
            q.popleft()
        if not q:
            self._misses.pop(account, None)
            return False
        return len(q) >= most

    @staticmethod
    def _login(room: _Room, account: str) -> int:
        """This account's number in this room: the same for as long as the room is open, and no use anywhere else."""
        if account not in room.logins:
            room.logins.append(account)
        return room.logins.index(account)

    def _view(self, room: _Room, dev_id: str) -> dict:
        v = {
            "kind": "room", "code": room.code, "game": room.game, "host": HOST, "you": dev_id,
            "seats": [{"id": s["id"], "name": s["name"], "device": s["device"],
                       "away": room.devices[s["device"]].away_since is not None} for s in room.seats],
            "state": room.state, "admit": room.admit, "call": room.call_person is not None,
            "hostAway": room.devices[HOST].away_since is not None,
        }
        if dev_id == HOST:
            # None: no guest can reach this game, or this server.
            v["guests"] = room.guests if room.game in GUEST_GAMES and self._guest_door() else None
            v["waiting"] = [{"id": w.id, "names": list(w.names), "how": w.how, "from": w.frm}
                            for w in room.waiting.values()]
            if room.game in PAD_GAMES:
                for s in v["seats"]:
                    d = room.devices[s["device"]]
                    s["mine"], s["login"], s["from"] = d.how == "same", self._login(room, d.account), d.frm
                    s["guest"], s["asked"] = d.how == "guest", d.asked
                for w, row in zip(room.waiting.values(), v["waiting"]):
                    row["guest"] = w.how == "guest"       # with no number of its own until it is let in
                    row["login"] = -1 if row["guest"] else self._login(room, w.account)
        return v

    def _broadcast(self, room: _Room) -> list:
        return [(d.conn, self._view(room, d.id)) for d in room.devices.values() if d.conn is not None]

    def _to_host(self, room: _Room, payload: dict) -> list:
        h = room.devices[HOST]
        if h.conn is None:
            if payload.get("kind") == "answer":
                room.held.append(payload)
            return []
        return [(h.conn, payload)]

    def _close(self, room: _Room, why: str) -> list:
        out = []
        for d in room.devices.values():
            if d.conn is not None:
                out.append((d.conn, {"kind": "closed", "code": room.code, "why": why}))
                self._where.pop(d.conn, None)
        for w in room.waiting.values():
            out.append((w.conn, {"kind": "refused", "code": room.code, "why": "closed"}))
            self._where.pop(w.conn, None)
        self._rooms.pop(room.code, None)
        return out

    def _skip_turn(self, room: _Room, why: str) -> list:
        t = room.turn
        room.turn = None
        if not t:
            return []
        return self._to_host(room, {"kind": "answer", "seat": t["seat"], "serial": t["serial"],
                                    "category": {"group": t["category"]["group"], "id": t["category"]["id"]},
                                    "right": False, "points": 0, "skipped": True, "why": why})

    def _remove_device(self, room: _Room, dev_id: str, why: str) -> list:
        d = room.devices.pop(dev_id, None)
        if d is None:
            return []
        if d.how == "guest" and why != "removed":
            room.passes[d.key] = {"account": d.account, "id": d.id, "until": self._now() + PASS_S,
                                  "names": [s["name"] for s in room.seats if s["device"] == d.id]}
            while len(room.passes) > MAX_PASSES:
                room.passes.pop(next(iter(room.passes)))
        out = []
        if d.conn is not None:
            out.append((d.conn, {"kind": "closed", "code": room.code, "why": why}))
            self._where.pop(d.conn, None)
        room.seats = [s for s in room.seats if s["device"] != dev_id]
        room.shows = {k: v for k, v in room.shows.items() if not k.startswith(dev_id + ".")}
        room.state["totals"] = {k: v for k, v in room.state.get("totals", {}).items() if not k.startswith(dev_id + ".")}
        if room.turn and room.turn["device"] == dev_id:
            out += self._skip_turn(room, "left")
        return out + self._broadcast(room)

    def _free_seats(self, room: _Room) -> int:
        return (PAD_SEATS if room.game in PAD_GAMES else MAX_SEATS) - len(room.seats)

    def _add_device(self, room: _Room, conn, account: str, how: str, names: list,
                    frm: str = "", dev_id: str = "", asked: str = "") -> tuple[_Device, list]:
        if not dev_id:
            dev_id = f"d{room.next_dev}"
            room.next_dev += 1
        key = secrets.token_urlsafe(18)
        seats = []
        for i, n in enumerate(names):
            sid = f"{dev_id}.{i}"
            seats.append(sid)
            room.seats.append({"id": sid, "name": n, "device": dev_id})
        d = _Device(id=dev_id, conn=conn, account=account, how=how, key=key, seats=seats, frm=frm, asked=asked)
        room.devices[dev_id] = d
        self._where[conn] = (room.code, dev_id)
        out = [(conn, {"kind": "joined", "code": room.code, "key": key, "you": dev_id})]
        return d, out + self._broadcast(room)

    # ---- the one entry point for a frame ------------------------------------------------------------
    def handle(self, conn, account: str, raw, *, guest: str | None = None) -> list:
        """`guest`: this socket has no sign-in, and that is its address. `account` is then made up, for this socket only."""
        if not self._rate_ok(conn):
            return []
        msg = parse_game(raw)
        if msg is None or (guest is not None and msg["kind"] not in GUEST_KINDS):
            return []
        out = self.sweep() if self._now() - self._last_sweep >= 1.0 else []
        k = msg["kind"]
        if k == "ping":
            return out + [(conn, {"kind": "pong"})]
        if k == "room":
            if "open" in msg:
                return out + self._open(conn, account, msg["open"])
            if "resume" in msg:
                return out + self._resume_host(conn, account, msg["resume"])
            return out + self._update(conn, msg)
        if k == "join":
            return out + (self._join(conn, account, msg) if guest is None else self._join_guest(conn, account, msg, guest))
        if k == "admit":
            return out + self._admit(conn, msg)
        if k == "turn":
            return out + self._turn(conn, msg)
        if k == "answer":
            return out + self._answer(conn, msg)
        if k == "show":
            return out + self._show(conn, msg)
        if k == "press":
            return out + self._press(conn, msg)
        if k == "leave":
            return out + self._leave(conn, msg)
        return out

    # ---- host ---------------------------------------------------------------------------------------
    def _host_room(self, conn) -> _Room | None:
        w = self._where.get(conn)
        if not w or w[1] != HOST:
            return None
        room = self._rooms.get(w[0])
        if room is None or room.devices[HOST].conn is not conn:
            return None
        return room

    def _open(self, conn, account: str, o: dict) -> list:
        if conn in self._where:
            return []                               # one room per connection
        out = self.sweep()
        if len(self._rooms) >= MAX_ROOMS or sum(1 for r in self._rooms.values() if r.host_account == account) >= MAX_ROOMS_PER_ACCOUNT:
            return out + [(conn, {"kind": "refused", "why": "busy"})]
        call_person = None
        if o.get("person"):
            # A CALL ROOM is only for the screens this login may use: otherwise anybody could open a room
            # "for" a stranger's person and hand its door to everyone who may call that person.
            if not self._may_person(account, o["person"]):
                return out + [(conn, {"kind": "refused", "why": "not-allowed"})]
            call_person = o["person"]
        code = None
        for _ in range(20):
            c = self._code()
            if c not in self._rooms:
                code = c
                break
        if code is None:
            return out + [(conn, {"kind": "refused", "why": "busy"})]
        now = self._now()
        room = _Room(code=code, game=o["game"], host_account=account, admit=o["admit"], call_person=call_person,
                     created=now, touched=now)
        key = secrets.token_urlsafe(18)
        host = _Device(id=HOST, conn=conn, account=account, how="host", key=key, seats=[])
        room.devices[HOST] = host
        for i, n in enumerate(o["seats"]):
            sid = f"{HOST}.{i}"
            host.seats.append(sid)
            room.seats.append({"id": sid, "name": n, "device": HOST})
        self._rooms[code] = room
        self._where[conn] = (code, HOST)
        out += [(conn, {"kind": "opened", "code": code, "key": key, "you": HOST})]
        out += self._broadcast(room)
        if call_person:
            # THE INVITATION, built here from the server's own record (never relayed from the page), and sent
            # only to the DRIVERS of that person's drive room - the people calling - never to a screen.
            out.append((("call", call_person), {"type": "game-invite", "code": code, "game": room.game,
                                                "name": room.seats[0]["name"] if room.seats else ""}))
        return out

    def _resume_host(self, conn, account: str, r: dict) -> list:
        if conn in self._where:
            return []
        room = self._rooms.get(r["code"])
        h = room.devices.get(HOST) if room else None
        if not room or h is None or h.account != account or not secrets.compare_digest(h.key, r["key"]):
            self._missed(account)
            return [(conn, {"kind": "refused", "why": "no-room"})]
        if h.conn is not None:
            self._where.pop(h.conn, None)
        h.conn = conn
        h.away_since = None
        room.touched = self._now()
        self._where[conn] = (room.code, HOST)
        out = [(conn, {"kind": "opened", "code": room.code, "key": h.key, "you": HOST, "resumed": True})]
        out += self._broadcast(room)
        for a in room.held:
            out.append((conn, a))
        room.held = []
        return out

    def _update(self, conn, msg: dict) -> list:
        room = self._host_room(conn)
        if room is None:
            return []                               # *** only the host changes the game ***
        room.touched = self._now()
        if "admit" in msg:
            room.admit = msg["admit"]
        told = []
        if "guests" in msg:
            room.guests = msg["guests"]
            if not room.guests:
                for wid, w in [(k, w) for k, w in room.waiting.items() if w.how == "guest"]:
                    room.waiting.pop(wid)
                    self._where.pop(w.conn, None)
                    told.append((w.conn, {"kind": "refused", "code": room.code, "why": "declined"}))
        if "state" in msg:
            st = dict(msg["state"])
            ids = {s["id"] for s in room.seats}
            st["totals"] = {k: v for k, v in st["totals"].items() if k in ids}
            if st.get("turn") not in ids:
                st["turn"] = None
            st["category"] = held_category(room.game, st.get("category"))
            if room.game not in PAD_GAMES:
                st.pop("line", None)
                st.pop("unit", None)
            room.state = st
        return told + self._broadcast(room)

    @staticmethod
    def _shown_on(room: _Room, d: _Device) -> dict:
        return {"kind": "show", "shows": [room.shows[s] for s in d.seats if s in room.shows]}

    def _show(self, conn, msg: dict) -> list:
        room = self._host_room(conn)
        if room is None or room.game not in PAD_GAMES:
            return []
        room.touched = self._now()
        guests = [d for d in room.devices.values() if d.id != HOST]
        before = {d.id: self._shown_on(room, d) for d in guests}
        ids = {s["id"] for s in room.seats}
        room.shows = {x["seat"]: x for x in msg["shows"] if x["seat"] in ids}
        # *** EACH PHONE IS SENT ITS OWN, AND ONLY WHEN IT CHANGED. ***
        return [(d.conn, self._shown_on(room, d)) for d in guests
                if d.conn is not None and self._shown_on(room, d) != before[d.id]]

    def _press(self, conn, msg: dict) -> list:
        w = self._where.get(conn)
        room = self._rooms.get(w[0]) if w else None
        d = room.devices.get(w[1]) if room else None
        if d is None or d.id == HOST or msg["seat"] not in d.seats:
            return []
        show = room.shows.get(msg["seat"])
        # *** ONLY ITS OWN SEAT, ONLY A BUTTON IT IS SHOWING NOW. *** A late press on the last turn's buttons is dropped.
        if not show or show["serial"] != msg["serial"] or all(b["id"] != msg["id"] for b in show["buttons"]):
            return []
        room.touched = self._now()
        return self._to_host(room, {"kind": "press", "seat": msg["seat"], "serial": msg["serial"], "id": msg["id"]})

    def _admit(self, conn, msg: dict) -> list:
        room = self._host_room(conn)
        if room is None:
            return []
        w = room.waiting.pop(msg["id"], None)
        if w is None:
            return []
        self._where.pop(w.conn, None)
        if not msg["yes"]:
            return [(w.conn, {"kind": "refused", "code": room.code, "why": "declined"})] + self._broadcast(room)
        if len(w.names) > self._free_seats(room):
            return [(w.conn, {"kind": "refused", "code": room.code, "why": "full", "free": self._free_seats(room)})] \
                + self._broadcast(room)
        _, out = self._add_device(room, w.conn, w.account, w.how, w.names, w.frm, asked=w.id)
        return out

    def _turn(self, conn, msg: dict) -> list:
        room = self._host_room(conn)
        if room is None:
            return []
        seat = next((s for s in room.seats if s["id"] == msg["seat"]), None)
        if seat is None or seat["device"] == HOST:
            return []                               # the host plays its own seats itself
        room.touched = self._now()
        dev = room.devices[seat["device"]]
        cat = held_category(room.game, msg["category"])
        room.turn = {"seat": seat["id"], "device": dev.id, "serial": msg["serial"], "round": msg["round"],
                     "category": cat, "since": self._now()}
        if dev.conn is None:
            return []                               # away: the clock skips it (SEAT_AWAY_S)
        return [(dev.conn, {"kind": "turn", "seat": seat["id"], "serial": msg["serial"], "round": msg["round"],
                            "category": cat})]

    # ---- the other screens --------------------------------------------------------------------------
    def _back(self, room: _Room, d: _Device, conn) -> list:
        """This screen again, on a new socket: its seats, the turn it had, and its buttons."""
        if d.conn is not None:
            self._where.pop(d.conn, None)
        d.conn = conn
        d.away_since = None
        self._where[conn] = (room.code, d.id)
        out = [(conn, {"kind": "joined", "code": room.code, "key": d.key, "you": d.id, "resumed": True})]
        out += self._broadcast(room)
        if room.turn and room.turn["device"] == d.id:
            t = room.turn
            out.append((conn, {"kind": "turn", "seat": t["seat"], "serial": t["serial"], "round": t["round"], "category": t["category"]}))
        if self._shown_on(room, d)["shows"]:
            out.append((conn, self._shown_on(room, d)))
        return out

    def _wait(self, room: _Room, conn, account: str, how: str, names: list, frm: str) -> list:
        """Asks the host's screen, where somebody says yes or no."""
        if len(room.waiting) >= MAX_WAITING:
            return [(conn, {"kind": "refused", "code": room.code, "why": "busy"})]
        wid = f"w{room.next_wait}"
        room.next_wait += 1
        room.waiting[wid] = _Waiter(id=wid, conn=conn, account=account, how=how, names=names, since=self._now(), frm=frm)
        self._where[conn] = (room.code, wid)
        h = room.devices[HOST]
        return [(conn, {"kind": "waiting", "code": room.code, "id": wid})] + ([(h.conn, self._view(room, HOST))] if h.conn is not None else [])

    def _join_guest(self, conn, account: str, msg: dict, address: str) -> list:
        """A phone with no account (header). `_relation` and `admit` have no say here: the TV is asked, or the pass is good."""
        if conn in self._where:
            return []
        nobody = [(conn, {"kind": "refused", "why": "no-room"})]
        at = f"guest {address}"
        room = self._rooms.get(msg["code"])
        if room is not None and room.game not in GUEST_GAMES:
            room = None
        key = msg.get("key")
        if room and key:                           # before the counts: strangers' guesses do not keep out somebody already let in
            for d in room.devices.values():
                if d.how == "guest" and secrets.compare_digest(d.key, key):
                    return self._back(room, d, conn)
            was = next((k for k in room.passes if secrets.compare_digest(k, key)), None)
            if was and room.passes[was]["until"] > self._now() and self._free_seats(room) > 0:
                p = room.passes.pop(was)           # *** the name and the place the TV said yes to, whatever is asked for now ***
                return self._add_device(room, conn, p["account"], "guest", p["names"], dev_id=p["id"])[1]
        if self._throttled(at) or self._throttled("guests", GUEST_MISSES):
            return nobody
        if room is None or not room.guests:
            self._missed(at)
            self._missed("guests")
            return nobody
        if self._free_seats(room) < 1:
            return [(conn, {"kind": "refused", "code": room.code, "why": "full", "free": 0})]
        if sum(1 for w in room.waiting.values() if w.how == "guest") >= MAX_GUESTS_WAITING:
            return [(conn, {"kind": "refused", "code": room.code, "why": "busy"})]
        return self._wait(room, conn, account, "guest", [guest_name(msg["seats"][0])], "")

    def in_room(self, conn) -> bool:
        """In a game, or asking to be. A guest's socket that is neither is closed (app.py)."""
        return conn in self._where

    def _join(self, conn, account: str, msg: dict) -> list:
        if conn in self._where:
            return []
        if self._throttled(account):
            return [(conn, {"kind": "refused", "why": "no-room"})]
        room = self._rooms.get(msg["code"])
        if room is None:
            self._missed(account)
            return [(conn, {"kind": "refused", "why": "no-room"})]
        # A screen coming back (its socket dropped): the same login, holding its own key, takes its seats back.
        key = msg.get("key")
        if key:
            for d in room.devices.values():
                if d.id != HOST and d.account == account and secrets.compare_digest(d.key, key):
                    return self._back(room, d, conn)
        how = None
        try:
            how = self._relation(account, room.host_account, room.call_person)
        except Exception:
            how = None
        if how not in ("same", "connected", "call"):
            # *** THE SAME WORDS AS A CODE THAT DOES NOT EXIST. *** Otherwise this is an oracle for live codes.
            self._missed(account)
            return [(conn, {"kind": "refused", "why": "no-room"})]
        if len(msg["seats"]) > self._free_seats(room):
            return [(conn, {"kind": "refused", "code": room.code, "why": "full", "free": self._free_seats(room)})]
        if how in ("same", "call") or room.admit == "connected":
            _, out = self._add_device(room, conn, account, how, msg["seats"])
            return out
        frm = ""
        try:
            frm = clean_name(self._name_of(account) or "")
        except Exception:
            frm = ""
        return self._wait(room, conn, account, how, msg["seats"], frm)

    def _answer(self, conn, msg: dict) -> list:
        w = self._where.get(conn)
        if not w or w[1] == HOST or not _DEVICE_RE.match(w[1]):
            return []
        room = self._rooms.get(w[0])
        if room is None:
            return []
        t = room.turn
        # *** ONLY THE SEAT'S OWN SCREEN, ONLY ITS TURN, ONLY THAT TURN. *** Anything else is dropped.
        if not t or t["device"] != w[1] or t["seat"] != msg["seat"] or t["serial"] != msg["serial"]:
            return []
        room.turn = None
        room.touched = self._now()
        # Per game (GAME_CATEGORY, GAME_POINTS): a Word Builder answer carries the fixed category and one point at most.
        return self._to_host(room, {"kind": "answer", "seat": msg["seat"], "serial": msg["serial"],
                                    "category": held_category(room.game, msg["category"], label=False),
                                    "right": msg["right"], "points": held_points(room.game, msg["right"], msg["points"])})

    def _leave(self, conn, msg: dict) -> list:
        w = self._where.get(conn)
        if not w:
            return []
        room = self._rooms.get(w[0])
        if room is None:
            self._where.pop(conn, None)
            return []
        me = w[1]
        if me == HOST:
            target = msg.get("id")
            if not target:
                return self._close(room, "host-left")
            if target in room.waiting:
                wt = room.waiting.pop(target)
                self._where.pop(wt.conn, None)
                return [(wt.conn, {"kind": "refused", "code": room.code, "why": "declined"})] + self._broadcast(room)
            if target != HOST and target in room.devices:
                return self._remove_device(room, target, "removed")
            return []
        if me in room.waiting:
            room.waiting.pop(me)
            self._where.pop(conn, None)
            h = room.devices[HOST]
            return [(conn, {"kind": "closed", "code": room.code, "why": "left"})] + \
                ([(h.conn, self._view(room, HOST))] if h.conn is not None else [])
        return self._remove_device(room, me, "left")

    # ---- a socket went away -------------------------------------------------------------------------
    def dropped(self, conn) -> list:
        self._buckets.pop(conn, None)
        w = self._where.pop(conn, None)
        if not w:
            return []
        room = self._rooms.get(w[0])
        if room is None:
            return []
        me = w[1]
        if me in room.waiting:
            room.waiting.pop(me)
            h = room.devices[HOST]
            return [(h.conn, self._view(room, HOST))] if h.conn is not None else []
        d = room.devices.get(me)
        if d is None or d.conn is not conn:
            return []
        d.conn = None
        d.away_since = self._now()
        return self._broadcast(room)

    # ---- the clocks ---------------------------------------------------------------------------------
    def sweep(self) -> list:
        now = self._now()
        self._last_sweep = now
        out = []
        for who in [k for k, q in self._misses.items() if not q or q[-1] <= now - JOIN_MISS_WINDOW_S]:
            self._misses.pop(who, None)            # addresses can be made up, so none is kept past its window
        for room in list(self._rooms.values()):
            if now - room.created > ROOM_MAX_S or now - room.touched > ROOM_IDLE_S:
                out += self._close(room, "idle")
                continue
            room.passes = {k: p for k, p in room.passes.items() if p["until"] > now}
            h = room.devices[HOST]
            if h.away_since is not None and now - h.away_since > HOST_GONE_S:
                out += self._close(room, "host-gone")
                continue
            changed = False
            for wid, wt in list(room.waiting.items()):
                if now - wt.since > ADMIT_WAIT_S:
                    room.waiting.pop(wid)
                    self._where.pop(wt.conn, None)
                    out.append((wt.conn, {"kind": "refused", "code": room.code, "why": "no-answer"}))
                    changed = True
            t = room.turn
            if t:
                d = room.devices.get(t["device"])
                if d is None:
                    out += self._skip_turn(room, "left")
                elif d.away_since is not None and now - d.away_since > SEAT_AWAY_S:
                    out += self._skip_turn(room, "away")
                elif now - t["since"] > TURN_MAX_S:
                    out += self._skip_turn(room, "time")
            for dev_id, d in list(room.devices.items()):
                if dev_id != HOST and d.away_since is not None and now - d.away_since > DEVICE_GONE_S:
                    out += self._remove_device(room, dev_id, "gone")
                    changed = False      # _remove_device already told everyone, the host's waiting list included
            if changed and h.conn is not None:
                out.append((h.conn, self._view(room, HOST)))
        return out


# ---------------------------------------------------------------------------------------------------
# ASKING A SCREEN TO OPEN THE GAME, FROM THE CALL (2026-10-12; the header argues the gate)
# ---------------------------------------------------------------------------------------------------
def parse_call_ask(raw) -> dict | None:
    """A caller's `{type: "game-ask", game}` on the DRIVE socket (drive.py parse_message hands it here). Only the
    game, from GAMES; anything else on the message - a name, a code, a seat - is dropped, not relayed."""
    if not isinstance(raw, dict) or raw.get("type") != "game-ask":
        return None
    g = raw.get("game")
    if not isinstance(g, str) or g not in GAMES or g in PAD_GAMES:
        return None
    return {"type": "game-ask", "game": g}


class CallAsks:
    """Who asked a screen to open a game, and when - per drive socket, for CALL_ASK_GAP_S only. PURE (no I/O).

    ask(conn, role, msg, name_of) -> the message for the person's SCREENS, or None to drop it:
      * only a DRIVER asks (a screen never asks another screen to do anything - drive.py's first rule);
      * only a game on the fixed list;
      * at most once per CALL_ASK_GAP_S per socket;
      * the name is the server's (`name_of()`, read only when the ask goes out), cleaned like a seat's name.
    """

    def __init__(self, *, gap_s: float = CALL_ASK_GAP_S, now=time.monotonic):
        self._gap = gap_s
        self._now = now
        self._last: dict = {}

    def ask(self, conn, role: str, msg, name_of=lambda: "") -> dict | None:
        if role != "driver" or not isinstance(msg, dict) or msg.get("type") != "game-ask" or msg.get("game") not in GAMES:
            return None
        now = self._now()
        last = self._last.get(conn)
        if last is not None and now - last < self._gap:
            return None
        self._last[conn] = now
        try:
            name = clean_name(name_of() or "")
        except Exception:
            name = ""
        return {"type": "game-ask", "game": msg["game"], "name": name}

    def left(self, conn) -> None:
        self._last.pop(conn, None)

    def __len__(self) -> int:
        return len(self._last)
