"""drive.py - REMOTE DRIVE: one person's screen, driven from another machine.

Mike's case: *"A clinician tweaking the input device setting while the patient uses it on
another device as if they were two screens for the same device."* The SETTINGS half of that
already works and needed nothing new - bindings are per-person, they live on the server, and
the kiosk's input runtime re-reads them when they change. This is the other half: pressing
something over there and having it happen over here, now rather than in a second and a half.

WHY A WEBSOCKET RELAY AND NOT WEBRTC. I said WebRTC first and then went and looked: this
project has no WebRTC anywhere (the validated video call is in the Cici repo, a different
codebase) and no WebSocket either. WebRTC would need signalling, STUN, and a TURN server for
the NATs that defeat it - and the signalling channel is a WebSocket anyway. So the first
honest version is the relay, and the peer-to-peer optimisation can reuse this socket to
signal itself later if the latency ever proves to matter. The server is already in the path
of every other thing these two devices share.

THE TICKET, AND WHY THE DEVICE KEY IS NOT IN THE URL. A browser cannot set headers on a
WebSocket handshake, so `X-Device-Key` - which is how an unattended kiosk authenticates -
simply cannot be sent. The cookie session can, but only for a signed-in human. Putting the
device secret in the query string would work and is exactly the thing not to do: query
strings land in access logs, proxies and browser history.

So: POST for a TICKET over ordinary authenticated HTTP, then present the ticket on the
socket. It is single-use, it expires in thirty seconds, and it is worthless afterwards. That
is a token in a URL rather than a secret in a URL, which is the distinction that matters.

WHAT MAY CROSS THE WIRE IS AN ALLOWLIST, NOT A TOPIC. A driver sends a VERB ID - one of the
eleven the vocabulary defines - and the receiving screen turns it into a bus topic locally.
If the wire carried topics, anybody with a socket could publish anything onto a bedside
screen's bus. It carries a name from a fixed list instead, and an unknown name is dropped.

IN-MEMORY, AND THEREFORE SINGLE-INSTANCE. Rooms live in this process. On one Render web
service that is correct; the day there are two, a driver and a screen could land on
different instances and never see each other. Written down rather than discovered later:
the fix then is Redis pub/sub between instances, not a bigger dict.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass, field

from play_relay import parse_follow, parse_play   # watching along (row 2.79): the `play` and `follow` messages
from screen_access import parse_lend, parse_see_answer   # who may see a screen; a temporary permission (2026-10-12)
import bar_relay   # a screen's own bar on a phone, and the phone as its trackpad (row 2.795)
import screens_together   # screens that act together (row 2.951)
from game_rooms import parse_call_ask   # "play this game together", asked from a call (2026-10-12)

# The verb vocabulary, mirrored from the client's actions.js. Deliberately duplicated as a
# frozen set rather than imported from anywhere: this is a security boundary, and a
# boundary that widens because some other file grew an entry is not a boundary.
DRIVE_VERBS = frozenset({
    "select", "back", "next", "prev", "up", "down", "left", "right", "menu",
    "focus-next", "focus-prev",
})

ROLES = frozenset({"screen", "driver"})

# ---------------------------------------------------------------------------------------
# A DEVICE'S WORDS (row 2.420, notes HQ and HR, 2026-12-04): a controller of the account's own -
# the M5Stack Dial, a pair of buttons on a Core2 - sends the few words it has, and a screen turns
# them into ITS OWN topic for that device (`dial/next`, `buttons/yes`). The same discipline as
# the verbs: a fixed list of devices, each with a fixed list of words, mirrored on the client
# (drive.js DEVICE_WORDS) and never imported, because this is a boundary. An unknown device or
# word is dropped. The Dial's words reach the screen's Dial brain (dial_host.js); the buttons'
# reach whatever the screen has selected (row 2.424). "problem" (2026-12-04, Mike: the joystick's "left for other and
# right for problem") is the fourth, sent only by a joystick on the buttons firmware.
#
# (2026-12-21) THE UNITS ON A DIAL (firmware/dial_wifi; Mike: "Switch whatever it's connected to in Nimrod and you have
# a keyboard, joystick, and byte button", and "I'd prefer the joystick to work like a mouse"). Still fixed lists, only
# longer, and built here rather than typed so the two sides cannot drift by a typo:
#   keyboard    a key: "k" and its ASCII in hex (k20 space .. k7e ~), so no word is punctuation in a topic; and the
#               named keys. The screen types it or treats it as its own keyboard (client/unit_host.js).
#   joystick    a mouse: "move_X_Y" (X, Y from -4 to 4: how fast each way; 0_0 stops), "press" and "release".
#   bytebutton  its eight: b1 .. b8.
KEY_WORDS = frozenset({f"k{c:02x}" for c in range(0x20, 0x7F)}
                      | {"enter", "backspace", "escape", "tab", "delete", "up", "down", "left", "right"})
JOY_LEVELS = range(-4, 5)
JOY_WORDS = frozenset({f"move_{x}_{y}" for x in JOY_LEVELS for y in JOY_LEVELS} | {"press", "release"})
DEVICE_WORDS = {
    "dial": frozenset({"next", "prev", "select", "back"}),
    "buttons": frozenset({"yes", "no", "other", "problem"}),
    "keyboard": KEY_WORDS,
    "joystick": JOY_WORDS,
    "bytebutton": frozenset({f"b{n}" for n in range(1, 9)}),
}
# Which screens a unit's press goes to, when the person has not chosen for that unit by itself: the Dial's choice. ARGUED:
# FOR a choice of its own on the Devices tab, somebody may want the keyboard on one screen and the knob on another.
# AGAINST, and it wins for now: they are plugged into ONE Dial, and Mike's words are "switch whatever it's connected to",
# one switch. A unit's own choice, written to the same row, is still honoured first (app.py device_press).
DEVICE_TARGET_FOLLOWS = {"keyboard": "dial", "joystick": "dial", "bytebutton": "dial"}


def parse_device(raw) -> dict | None:
    """A device word, checked: {type, device, word}, or None to drop. PURE."""
    if not isinstance(raw, dict):
        return None
    device, word = raw.get("device"), raw.get("word")
    if not isinstance(device, str) or not isinstance(word, str):
        return None
    if word not in DEVICE_WORDS.get(device, ()):
        return None
    return {"type": "device", "device": device, "word": word}


class PressRate:
    """At most `per_s` device presses a second for one (account, person), refilling evenly.

    Rule 1, argued: 20 a second. The Dial sends one word per click, 16 clicks a turn, and a
    brisk turn is about one turn a second; 20 leaves room for that with a press in it. What it
    stops is a broken or hostile device flooding a bedside screen's bus. A number nobody tunes,
    so not a setting."""

    def __init__(self, per_s: float = 20.0, now=time.monotonic):
        self.per_s = per_s
        self._now = now
        self._b: dict[tuple, tuple[float, float]] = {}

    def allow(self, key) -> bool:
        t = self._now()
        tokens, at = self._b.get(key, (self.per_s, t))
        tokens = min(self.per_s, tokens + (t - at) * self.per_s)
        if tokens < 1:
            self._b[key] = (tokens, t)
            return False
        self._b[key] = (tokens - 1, t)
        if len(self._b) > 5000:
            self._b.clear()
        return True

# ---------------------------------------------------------------------------------------
# SIGNALLING - added 2026-09-01, and it is the one thing on this socket that goes BOTH WAYS.
#
# The header above says a peer-to-peer call "can reuse this socket to signal itself later".
# This is that. A WebRTC call needs the two ends to swap an offer and an answer before any
# media flows, and the server has to carry those - it is the one part of a call that cannot
# be peer-to-peer, because the peers cannot reach each other yet.
#
# *** WHY THIS DOES NOT WIDEN THE VERB BOUNDARY. ***
#
# The rule that makes this file safe is that a driver drives screens and a screen drives
# nothing - so no bedside screen can ever press another's buttons. Signalling has to be
# bidirectional (the callee's ANSWER must get back to the caller), so it would break that
# rule if it were carried as a verb. It is not:
#
#   * a signal is a SEPARATE message type with its own path, and it is never turned into a
#     verb, a bus topic, or anything the receiving screen acts on. The client hands it
#     straight to the call transport and nowhere else.
#   * `kind` is a name from a fixed list, the same discipline the verbs use. An unknown
#     kind is dropped rather than relayed.
#   * the SDP itself is OPAQUE and this file never parses it. It is a bounded blob.
#
# So the invariant is now two sentences instead of one: verbs go one way, signals go both
# ways, and a signal can never become a verb.
#
# THE SIZE CAP IS THE PART THAT IS EASY TO FORGET. An SDP with a lot of candidates is a few
# kilobytes; nothing legitimate is anywhere near this. Without a cap the relay is a free
# broadcast pipe for anybody holding a socket, and the room fans it out to every member.
SIGNAL_KINDS = frozenset({"offer", "answer", "bye", "ice"})
MAX_SIGNAL_BYTES = 64 * 1024

TICKET_TTL_S = 30
MAX_TICKETS = 2000          # a bound, so a loop cannot grow this without limit


@dataclass
class _Ticket:
    user: str
    person_id: str
    expires: float
    # row 2.167 (2026-11-02): bought with a SCREEN's device key, not a person's sign-in. A call placed from a screen
    # always rings and waits (Mike: "good"), so the screen being called must know - from the server, never the page.
    screen: bool = False
    sign_in: str | None = None      # the id of the sign-in it was bought with (open_connections.py). None: a screen's key


class Tickets:
    """Single-use, short-lived proof that somebody already authenticated over HTTP."""

    def __init__(self, ttl_s: int = TICKET_TTL_S, now=time.monotonic):
        self._by_id: dict[str, _Ticket] = {}
        self._ttl = ttl_s
        self._now = now

    def issue(self, user: str, person_id: str, screen: bool = False, sign_in: str | None = None) -> str:
        self._sweep()
        if len(self._by_id) >= MAX_TICKETS:
            # Oldest first. A flood evicts its own earlier attempts rather than anybody's
            # live session, because a live one is seconds old and a flood's are not.
            for tid in sorted(self._by_id, key=lambda k: self._by_id[k].expires)[:MAX_TICKETS // 10]:
                self._by_id.pop(tid, None)
        tid = secrets.token_urlsafe(24)
        self._by_id[tid] = _Ticket(user=user, person_id=person_id,
                                   expires=self._now() + self._ttl, screen=bool(screen), sign_in=sign_in)
        return tid

    def redeem(self, tid: str, person_id: str) -> str | None:
        """Returns the user this ticket was issued to, or None. ALWAYS consumes it."""
        t = self.redeem_ticket(tid, person_id)
        return t.user if t else None

    def redeem_ticket(self, tid: str, person_id: str) -> "_Ticket | None":
        """`redeem`, but the whole ticket (who, and whether a screen bought it), or None. ALWAYS consumes it."""
        self._sweep()
        t = self._by_id.pop(tid or "", None)
        if t is None:
            return None
        if t.expires < self._now():
            return None
        # A ticket is bound to the person it was asked for. Otherwise one ticket would open
        # a socket onto any screen in the account, which is not what was authorised.
        if t.person_id != person_id:
            return None
        return t

    def _sweep(self) -> None:
        now = self._now()
        for tid in [k for k, v in self._by_id.items() if v.expires < now]:
            self._by_id.pop(tid, None)

    def __len__(self) -> int:
        self._sweep()
        return len(self._by_id)


@dataclass
class Room:
    screens: list = field(default_factory=list)
    drivers: list = field(default_factory=list)

    def members(self, role: str) -> list:
        return self.screens if role == "screen" else self.drivers


class Rooms:
    """Who is connected to whose screen. Keyed by (account, person)."""

    def __init__(self):
        self._rooms: dict[tuple[str, str], Room] = {}

    # The account is part of the key on purpose. Person ids are unguessable, but "the id
    # was hard to guess" is not an authorisation model.
    def join(self, user: str, person_id: str, role: str, conn) -> Room:
        room = self._rooms.setdefault((user, person_id), Room())
        room.members(role).append(conn)
        return room

    def leave(self, user: str, person_id: str, role: str, conn) -> None:
        key = (user, person_id)
        room = self._rooms.get(key)
        if not room:
            return
        try:
            room.members(role).remove(conn)
        except ValueError:
            pass
        if not room.screens and not room.drivers:
            self._rooms.pop(key, None)

    def get(self, user: str, person_id: str) -> Room | None:
        return self._rooms.get((user, person_id))

    def screens_of(self, user: str) -> list:
        """Every screen connected on this account, whoever it is for, a helper's too (row 2.951): app.py _own_screens leaves those out."""
        return [c for (u, _), room in self._rooms.items() if u == user for c in room.screens]

    def counts(self, user: str, person_id: str) -> dict:
        room = self.get(user, person_id)
        return {
            "screens": len(room.screens) if room else 0,
            "drivers": len(room.drivers) if room else 0,
        }

    def __len__(self) -> int:
        return len(self._rooms)


def parse_message(raw: dict) -> dict | None:
    """Validate one inbound message. Returns what should be relayed, or None to drop.

    PURE, so the rules can be tested without a socket - and the rules are the whole
    security story of this file.
    """
    if not isinstance(raw, dict):
        return None
    kind = raw.get("type")
    if kind == "verb":
        verb = raw.get("verb")
        if not isinstance(verb, str) or verb not in DRIVE_VERBS:
            return None
        return {"type": "verb", "verb": verb}
    if kind == "device":
        # row 2.420: a device's word, from a driver socket (the HTTP press in app.py checks the same way).
        return parse_device(raw)
    if kind == "active":
        # (2026-12-11) a SCREEN saying a person just used it (app.py accepts it from a screen only). Nothing else is read.
        return {"type": "active"}
    if kind == "signal":
        sig = raw.get("signal")
        if not isinstance(sig, dict):
            return None
        if sig.get("kind") not in SIGNAL_KINDS:
            return None
        # Bounded, and measured on the SERIALISED form because that is what actually
        # crosses the wire and what the room has to fan out.
        try:
            size = len(json.dumps(sig))
        except (TypeError, ValueError):
            return None                     # not JSON-serialisable: not ours to relay
        if size > MAX_SIGNAL_BYTES:
            return None
        return {"type": "signal", "signal": sig}
    if kind == "claim":
        # A screen asking to be THE ONE that answers an offer (row 2.44 - see Answerers below).
        # Only the two fields, both checked; anything else on the message is dropped.
        purpose, session = raw.get("purpose"), raw.get("session")
        if purpose not in ARBITRATED_PURPOSES or not _session_ok(session):
            return None
        return {"type": "claim", "purpose": purpose, "session": session}
    if kind == "group":
        # group calls (2026-10-09): see CallGroups below. Only the fields each op needs, each checked; a name
        # is never taken from the page (the server writes every name a group shows).
        return _parse_group(raw)
    if kind == "play":
        # watching along (row 2.79, play_relay.py): what a screen is playing, checked and copied there. Where it may
        # go (a screen's, to following drivers only) is decided in app.py with PlayRelay.route - never here.
        return parse_play(raw)
    if kind == "follow":
        return parse_follow(raw)
    if kind == "driving":
        # row 2.83: a driver saying it is (or is not) pressing right now (app.py `_idle_drivers`). Only the flag.
        return {"type": "driving", "on": raw["on"]} if isinstance(raw.get("on"), bool) else None
    if kind == "see-answer":
        # who may see a screen (2026-10-12, screen_access.py): a SCREEN's answer to "may <name> see this screen?".
        # Only from a screen, only for an ask on its own person - decided in app.py, never here.
        return parse_see_answer(raw)
    if kind == "lend":
        # a temporary permission given during a call (2026-10-12): a SCREEN's "let this caller see until the call
        # ends". The account is the call's own caller as the server recorded it (Answerers.caller), never the page's.
        return parse_lend(raw)
    if kind == "game-ask":
        # "play this game together", from a call (2026-10-12, game_rooms.py CallAsks): a DRIVER asks the person's
        # screens to open a game on the call. Only the game is kept; who may send it and how often is decided in
        # app.py with CallAsks.ask - never here, and it is never relayed as given.
        return parse_call_ask(raw)
    if kind in bar_relay.PARSERS:
        # a screen's own bar on a phone, a press on it, and the trackpad (row 2.795): checked and rebuilt there. Who may
        # send which, and to whom it goes, is app.py's.
        return bar_relay.PARSERS[kind](raw)
    if kind == "together":
        # screens that act together (row 2.951): rebuilt there; from a screen only, and to whom, is app.py's.
        return screens_together.parse_together(raw)
    if kind == "ping":
        # A page may tag its ping with a number (`n`) so it can match the answer to the question and time the round
        # trip (play_sync.js, the clock difference). Only a small whole number is echoed; anything else is ignored.
        n = raw.get("n")
        if isinstance(n, int) and not isinstance(n, bool) and 0 <= n < 2 ** 31:
            return {"type": "pong", "n": n}
        return {"type": "pong"}
    return None


def stamp_signal(msg: dict, user: str) -> dict:
    """Stamp WHO sent a signal, as the server knows it (the account the ticket was issued to).

    Row 2.44, the intercom. Until now `from` on a signal was whatever the sending page said about
    itself, which is fine for a label and useless for a permission. The intercom admits only the
    people on a room's approved list, so the room needs a sender it can TRUST: `by`, written here,
    OVERWRITING anything the client put in that field. A client cannot forge it, because the relay
    always replaces it. PURE; a non-signal passes through untouched.
    """
    if not isinstance(msg, dict) or msg.get("type") != "signal" or not isinstance(msg.get("signal"), dict):
        return msg
    sig = dict(msg["signal"])
    sig["by"] = user
    # The other fields only the server writes (app.py, beside `by`): whether the sender owns these screens, and who
    # the screen should show (the intercom's and the check-in's name; a call's name and card, row 2.167). A page that
    # sends one of its own has it removed here, so a field the server did not write this time is never the page's.
    for k in SERVER_STAMPS:
        sig.pop(k, None)
    return {"type": "signal", "signal": sig}


SERVER_STAMPS = ("byOwner", "byName", "byPerson", "byKey", "byScreen", "byDrive", "byMayCall")


# WHO A CALLER IS, TO REMEMBER AN ANSWER BY (row 2.144, 2026-11-01). A screen asked for subtitles of its person's voice
# may answer "Always" or "Never", kept for that asker. In a two-person call the screen could key it on `by`, the login;
# in a GROUP every member is shown every other member, and a login id is not something a stranger brought into the
# call should be handed. So the key is the login run through a keyed hash: stable across calls and screens, the same
# in a two-person call (`byKey`) and a group, unforgeable by a page (the server writes it and strips any a page sends),
# and not reversible to the login. Changing the secret only forgets the remembered answers; the asking still works.
ASK_KEY_HEX = 24          # 96 bits: no two people collide in practice, and the key stays short on a person's row


def ask_key(user: str, secret: str) -> str:
    """'k:' and ASK_KEY_HEX hex characters for a login, or '' for none. PURE."""
    if not user or not isinstance(user, str) or not secret:
        return ""
    mac = hmac.new(str(secret).encode(), b"call-ask:" + user.encode(), hashlib.sha256)
    return "k:" + mac.hexdigest()[:ASK_KEY_HEX]


# ---------------------------------------------------------------------------------------
# ONE ANSWERING SCREEN PER OFFER - added 2026-10-02 (row 2.44, the intercom; Mike's list
# 2026-09-30 item 7).
#
# A phone's offer is fanned out to EVERY screen of the person. Before this, two open screens
# both answered an intercom: the phone kept the first answer, and the other screen sat "open"
# with ITS ROOM'S MICROPHONE ON, talking to nobody, until its 30-second stall clock ran out.
# That is a listening device left on in a room, which is a privacy failure, not a glitch.
#
# THE RULE: the server picks, and the FIRST RESPONSE WINS - whether it is a yes or a no.
#   * A screen that wants to answer sends {type: "claim", purpose, session} BEFORE it chimes,
#     warns or opens anything. The first claim on an offer wins; the server tells the winner
#     {type: "answerer", you: true} and, in the same breath, every other screen of the person
#     `you: false`. A later claim is told `you: false`. A screen opens no microphone without
#     `you: true` (intercom.js).
#   * A screen that says NO first (a `bye`: not on the list, already busy, on a call) decides it
#     too: the phone is told, and a later claim on that offer is told `you: false` - otherwise a
#     second screen could chime and open its microphone for a phone that has already given up.
#   * Once there is an answerer, only ITS signals for that offer reach the phone. Anything from
#     another screen (an older page that answers without claiming, say) is dropped, and an answer
#     sent WITHOUT a claim counts as the claim if it is first (so an older page still works, and
#     the others are still told to close).
#
# ARGUED, not absolute: "first response wins, even a no" means a screen on a call can turn a phone
# away that another screen of the same person would have taken. The alternative - wait for every
# screen - needs to know how many screens will answer, and one silent screen (an older page, a
# broken one) would then hold every refusal until the phone's own 30-second timeout. Mike's list.
#
# ONLY THE PURPOSES NAMED HERE. A FAMILY CALL joined on 2026-10-02 (call_transport.js): its caller now
# tags the offer `purpose: 'call'` and a session, every screen of the person RINGS, and the screen
# that answers claims first - the others are told no and stop ringing. Unlike the intercom, which
# claims before it chimes, a call claims at ANSWER, not at ring: the person picks up wherever they
# are, so ringing everywhere until somebody does is the point. A call with NO purpose or no session (an
# older caller page) is not arbitrated at all - it rings and answers exactly as it always did.
#
# A REFUSAL TELLS THE OTHERS TOO (2026-10-02). When the first response is a no (a decline, a busy), the
# other screens are told `you: false` in the same turn - otherwise a second screen keeps ringing (up to
# two minutes, for a call) for a caller who has already been told no, and then answers into nothing.
#
# THE SILENT CHECK-IN (2026-10-14, client/checkin.js) is arbitrated exactly like the intercom: it claims BEFORE anything
# happens in the room (before its notice, before the microphone or camera opens), so one screen of the person - not
# every screen in the house - opens its microphone for one look.
ARBITRATED_PURPOSES = frozenset({"intercom", "call", "checkin"})
_SESSION_CHARS = frozenset("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_")
MAX_SESSION_LEN = 64            # an intercom session is "ic-" + 16 hex; 64 is room to spare, not a limit anyone meets

# A record with NO answerer yet (nobody has responded, or the answer was a no) is forgotten after
# this. 120 s, argued: the phone gives up on its own after 30 s (intercom.js answerMs), so four times
# that is never in the way of a real offer; a record WITH an answerer is never swept while that
# screen is connected - it goes when the answerer or the phone says bye, or the answerer leaves.
ANSWERER_IDLE_S = 120
# A CALL RINGS LONGER. The Call panel's longest "Ring for" choice is 120 s (modules/call.js SETTINGS,
# "A long time"); with the intercom's 120 s window a call answered at the very end of a long ring
# could find its record swept and be told no. So a call's window is the longest ring TWICE over -
# room for a slow claim, and still minutes, not hours, for a record nobody answered. If call.js ever
# offers a longer ring, raise CALL_RING_MAX_S with it (test_drive.py checks the ratio, not the value).
CALL_RING_MAX_S = 120
ANSWERER_IDLE_BY_PURPOSE = {"call": 2 * CALL_RING_MAX_S + 60}
# A bound, so a driver looping fresh offers cannot grow this without limit (the same reason
# Tickets has MAX_TICKETS). Oldest first.
MAX_ANSWERER_RECORDS = 2000


def _session_ok(session) -> bool:
    return (isinstance(session, str) and 0 < len(session) <= MAX_SESSION_LEN
            and all(c in _SESSION_CHARS for c in session))


def _arbitrated(sig) -> tuple[str, str] | None:
    """(purpose, session) when this signal belongs to an arbitrated offer, else None."""
    if not isinstance(sig, dict):
        return None
    purpose, session = sig.get("purpose"), sig.get("session")
    if purpose in ARBITRATED_PURPOSES and _session_ok(session):
        return purpose, session
    return None


@dataclass
class _Offer:
    answerer: object = None      # the winning screen's connection, once there is one
    declined: bool = False       # the first response was a no
    touched: float = 0.0
    # The account that placed the call (the server's own record, from the drive ticket). 2026-10-12: a temporary
    # permission given during a call goes to THIS account, never to one a page names (screen_access.py).
    caller: str | None = None


class Answerers:
    """Which ONE screen answers each arbitrated offer. Keyed by (room, purpose, session).

    No I/O: the caller (app.py) does the sending, so every rule here is testable without a socket.
    `room` is any hashable key (app.py uses (owner, person_id)); `conn` is any object - only its
    identity is used.
    """

    def __init__(self, idle_s: float = ANSWERER_IDLE_S, now=time.monotonic,
                 max_records: int = MAX_ANSWERER_RECORDS, idle_by_purpose: dict | None = None):
        self._recs: dict[tuple, _Offer] = {}
        self._idle = idle_s
        self._idle_by = dict(ANSWERER_IDLE_BY_PURPOSE if idle_by_purpose is None else idle_by_purpose)
        self._now = now
        self._max = max_records

    def _sweep(self) -> None:
        now = self._now()
        # A key is (room, purpose, session); each purpose has its own window (a call rings longer).
        for k in [k for k, r in self._recs.items()
                  if r.answerer is None and r.touched < now - self._idle_by.get(k[1], self._idle)]:
            self._recs.pop(k, None)
        if len(self._recs) >= self._max:
            for k in sorted(self._recs, key=lambda k: self._recs[k].touched)[:max(1, self._max // 10)]:
                self._recs.pop(k, None)

    def driver_signal(self, room, sig, user: str | None = None) -> None:
        """A phone's signal, on its way to the screens. An offer opens (or keeps) a record. `user`: who sent it."""
        ps = _arbitrated(sig)
        if ps is None:
            return
        key = (room, *ps)
        kind = sig.get("kind")
        if kind == "bye":
            self._recs.pop(key, None)
            return
        if kind != "offer":
            return
        self._sweep()
        rec = self._recs.get(key)
        if rec is not None and rec.answerer is not None:
            rec.touched = self._now()           # a reconnect: the same screen keeps it
            return
        self._recs[key] = _Offer(touched=self._now(), caller=user)   # new, or a fresh try after a no

    def claim(self, room, purpose: str, session: str, conn) -> tuple[bool, bool]:
        """(won, newly) - `newly` means the caller must now tell every OTHER screen `you: false`.

        No record (the server never relayed that offer, or it was forgotten) is a no: there is
        nothing to answer. Fails closed.
        """
        rec = self._recs.get((room, purpose, session))
        if rec is None or rec.declined:
            return False, False
        rec.touched = self._now()
        if rec.answerer is None:
            rec.answerer = conn
            return True, True
        return rec.answerer is conn, False

    def screen_signal(self, room, sig, conn) -> tuple[bool, bool]:
        """(relay, newly) for a screen's signal on its way to the phone.

        `newly`: this signal just DECIDED the offer - an answer sent without a claim made `conn` the
        answerer, or a refusal came first - so the other screens must be told `you: false`.
        """
        ps = _arbitrated(sig)
        if ps is None:
            return True, False                  # not arbitrated: exactly as before
        key = (room, *ps)
        kind = sig.get("kind")
        rec = self._recs.get(key)
        if rec is None:
            # A late hang-up from a screen whose record went with its old socket is still carried
            # (it can only END something); anything else for an offer the server never saw is not.
            return kind == "bye", False
        rec.touched = self._now()
        if rec.declined:
            return False, False                 # already answered "no" by somebody
        if rec.answerer is None:
            if kind == "answer":
                rec.answerer = conn             # an older page, answering without claiming
                return True, True
            if kind == "bye":
                # The first response was a no: the phone hears it, and so do the other screens - a
                # call still ringing elsewhere stops, rather than ringing on for a caller already gone.
                rec.declined = True
                return True, True
            return False, False
        if rec.answerer is not conn:
            return False, False                 # a loser: nothing of it reaches the phone
        if kind == "bye":
            self._recs.pop(key, None)
        return True, False

    def left(self, room, conn) -> None:
        """A screen's socket closed: the offers it was answering have no answerer any more."""
        for k in [k for k, r in self._recs.items() if k[0] == room and r.answerer is conn]:
            self._recs.pop(k, None)

    def answerer(self, room, purpose: str, session: str):
        rec = self._recs.get((room, purpose, session))
        return rec.answerer if rec else None

    def caller(self, room, purpose: str, session: str) -> str | None:
        """The account that placed this offer, as the server recorded it (None if unknown)."""
        rec = self._recs.get((room, purpose, session))
        return rec.caller if rec else None

    def __len__(self) -> int:
        return len(self._recs)


# ---------------------------------------------------------------------------------------
# GROUP CALLS - added 2026-10-09.
#
# Mike, 2026-10-09: "So for the group calls they'd need their own VPN or something?" No. A small call
# connects every device straight to every other one (a MESH), the way a two-person call already does:
# each person holds one connection per other person, and this server carries only the few kilobytes that
# set each connection up. No media passes through here, now or with this change. (A relay server for
# BIGGER calls is a separate, optional hookup - see call_relay.py; nothing here uses one.)
#
# WHAT THIS ADDS TO THE SOCKET. One message type, `group`, with a fixed list of ops (GROUP_OPS), and one
# in-memory table of who is in which call (CallGroups). A group is a two-person call that more people
# joined, so it is BUILT ON the call that already exists rather than beside it:
#
#   * A caller page tags its call's offer with `group: <id>` (call_transport.js). The first such offer
#     makes the group, with that caller as its first member, and records that the person it rang may join.
#   * A SCREEN JOINS ONLY BY ANSWERING. When the server picks a screen to answer a call (Answerers, the
#     claim) and that call was rung INTO a group, the screen is added - exactly once, by the server. A
#     screen never asks to join anything, and there is no op for it to try.
#   * A caller already in the group may ring ANOTHER person's screen into it: an offer on that person's
#     socket, tagged with the group. The server only accepts the tag from a login that is already a
#     caller in that group, and the socket it arrives on was itself only opened because that login may
#     call that person (the drive ticket, `may_drive`). So "may add Q to the call" = "is in the call" AND
#     "may call Q", which are both checks that already existed.
#   * ANOTHER CALLER (a second family member who may call the same person) cannot ring into a call in
#     progress - the screen is busy. They KNOCK instead, and a caller already in the call lets them in or
#     not. Screens never decide (the person at a bedside screen may not be able to). A knock nobody
#     answers ends by itself (KNOCK_WAIT_S): the knocker is told, and nothing waits on anybody.
#
# *** SECURITY INVARIANTS (these are the absolutes; everything else here is a default, argued) ***
#   1. NOBODY JOINS A GROUP THEY WERE NOT LET INTO. The three ways in are the three above (made it,
#      answered a call rung into it, knocked and was let in by a caller already in it), and each is
#      decided HERE from what the server itself knows (which socket, which login, which answer won).
#   2. A GROUP SIGNAL GOES TO ONE MEMBER OF THE SAME GROUP, FROM A MEMBER, AND NOWHERE ELSE. `from` is
#      written by the server, so a member cannot pose as another.
#   3. THE SERVER STILL CARRIES ONLY SIGNALLING. The SDP stays opaque and bounded (MAX_SIGNAL_BYTES).
#   4. A SIGNAL NEVER BECOMES A VERB. Group messages are a separate type; drive.js hands them to the
#      group, never to the bus. Two screens in one group can set up a connection to each other - that is
#      what a three-way call IS - but neither can press the other's buttons.
#
# PURE, like Answerers: every method returns a list of (connection, message) for app.py to send, so all of
# it is tested without a socket (test_call_groups.py), and then once more through the real socket.

# HOW MANY OTHER PEOPLE ONE DEVICE IS IN A MESH CALL WITH. A default, argued, not a law of nature:
#   * VIDEO: 3 others (4 people). Every device decodes one picture per other person and encodes its own
#     once per connection. A Raspberry Pi 400 that is also drawing the screen can decode two or three
#     small videos before the picture stutters [training knowledge - NOT measured on the bench Pi yet];
#     a phone uploading three copies of itself on a mobile network is at its edge too. So 3, not 5.
#     The case for more: a laptop on fibre could do 5 or 6. The case for fewer: a Pi on facility wifi
#     might struggle at 3 - the first real 3-way call on the bench Pi is the test that settles it.
#   * AUDIO ONLY: 5 others (6 people). Sound is cheap to decode and small to send (tens of kilobits per
#     connection), so the limit is how many voices a room can follow, not the hardware.
# A call bigger than this is what a relay server is for (call_relay.py) - with one set, nobody sends more
# than one copy of themselves. Mirrored in call_group.js MESH_MAX_OTHERS; test_call_groups.py checks they agree.
MESH_MAX_OTHERS = {"video": 3, "audio": 5}
GROUP_MAX = {k: n + 1 for k, n in MESH_MAX_OTHERS.items()}       # people in one group, you included
GROUP_KINDS = frozenset(MESH_MAX_OTHERS)
GROUP_OPS = frozenset({"signal", "leave", "knock", "admit", "deny", "cancel"})
# How long a knock waits for a caller to let it in. 90 s, argued: long enough for somebody mid-sentence to
# finish and press "Let in"; short enough that a knock nobody sees does not sit for ever. The knocker can
# give up sooner (cancel). Not a person's setting: nobody can judge it from a menu.
KNOCK_WAIT_S = 90
MAX_KNOCKS_PER_GROUP = 4            # a bound: a page looping knocks cannot fill a caller's screen
# How long the server remembers "this screen may join that group when it answers": the longest a call
# can ring and be answered (Answerers' own window for a call), so an invitation lasts exactly as long as
# the ring it rode on.
GROUP_PENDING_S = ANSWERER_IDLE_BY_PURPOSE["call"]
MAX_GROUPS = 2000                   # a bound, the same reason Tickets has MAX_TICKETS
PEER_ID_LEN = 8                     # hex: who's who inside one group, written by the server
_HEX = frozenset("0123456789abcdef")


def _peer_ok(s) -> bool:
    return isinstance(s, str) and len(s) == PEER_ID_LEN and all(c in _HEX for c in s)


def _parse_group(raw: dict) -> dict | None:
    op = raw.get("op")
    if not isinstance(op, str) or op not in GROUP_OPS:
        return None
    out = {"type": "group", "op": op}
    gid = raw.get("group")
    if op in ("signal", "admit", "deny"):
        if not _session_ok(gid):
            return None
        out["group"] = gid
    elif op == "leave" and _session_ok(gid):
        out["group"] = gid
    if op == "signal":
        to, sig = raw.get("to"), raw.get("signal")
        if not _peer_ok(to) or not isinstance(sig, dict) or sig.get("kind") not in SIGNAL_KINDS:
            return None
        try:
            if len(json.dumps(sig)) > MAX_SIGNAL_BYTES:
                return None
        except (TypeError, ValueError):
            return None
        out["to"], out["signal"] = to, sig
    if op in ("admit", "deny"):
        if not _peer_ok(raw.get("knock")):
            return None
        out["knock"] = raw["knock"]
    return out


# ------------------------------------------------------------------ ringing ONE screen (2026-10-25)
# Mike, 2026-10-25: "In this case I would be calling a different device on my account." Until now a call rang EVERY
# screen of the person, and a decline (or an automatic "busy") on any of them ended it on all - so a test call to the
# bench rang the screen at the facility too. A screen socket may now say which DEVICE it is (`screenId`, a random id the
# page keeps, and `screenName`, what the launcher calls it: "Bench Pi"), and an offer may carry `toScreen: <device id>`:
# then that screen alone rings, and every later signal of that call (ice, bye) goes to it alone. AN OFFER WITH NO
# `toScreen` IS EXACTLY AS BEFORE - every screen - so nothing about an ordinary call changes.
# Which screens are online, by name, is told only to the ACCOUNT THAT OWNS the person (app.py GET
# /api/drive/screens/<person>): the screens are its.
_DEVICE_CHARS = frozenset("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_")
MAX_DEVICE_ID = 40
MAX_DEVICE_NAME = 40
# A bound on remembered targeted sessions, oldest first (Tickets' and Answerers' reason).
MAX_TARGETED = 2000


def clean_device_id(v) -> str:
    """A device id as the page sent it, or '' when it is not one (6-40 of letters, digits, - and _)."""
    return v if isinstance(v, str) and 6 <= len(v) <= MAX_DEVICE_ID and all(c in _DEVICE_CHARS for c in v) else ""


def clean_device_name(v) -> str:
    """A device's name, printable and short, or ''. Never markup: control characters and <> are dropped."""
    if not isinstance(v, str):
        return ""
    s = "".join(c for c in v if c.isprintable() and c not in "<>").strip()
    return " ".join(s.split())[:MAX_DEVICE_NAME]


# *** WHICH SCREENS A WI-FI DEVICE'S PRESS GOES TO (Mike, 2026-12-11). *** Before, every screen of the person that was
# open, all at once. Mike: "recommended", then: "We may want to make this a setting, so you can also select to just have
# it working on one, some, or all devices." The person's row (app.py DEVICE_TARGETS_KEY) says, per device kind:
#   recent  (the default) the screen a person used last (`touched`, sent by the screen: drive.js sendActive). No screen
#           has been used since it connected: all of them, today's behaviour, so nothing goes quiet by surprise.
#   all     every screen that is open, as before.
#   chosen  only the screens named (one or some). None of them open: no screen hears it, and the device is told 0.
DEVICE_TARGET_MODES = ("recent", "all", "chosen")
DEVICE_TARGET_DEFAULT = "recent"


class ScreenTargets:
    """Which device each screen connection is, and which device a targeted call rings. No I/O (app.py sends)."""

    def __init__(self, max_targeted: int = MAX_TARGETED, now=time.monotonic):
        self._who: dict[int, tuple[str, str]] = {}          # id(conn) -> (device id, name)
        self._target: dict[tuple, str] = {}                  # (room, session) -> device id
        self._max = max_targeted
        self._used: dict[int, float] = {}                    # id(conn) -> when a person last used it (monotonic s)
        self._now = now

    def touched(self, conn) -> None:
        """A person just used this screen."""
        self._used[id(conn)] = self._now()

    def for_device(self, screens, target) -> list:
        """The screens a Wi-Fi device's press goes to, by the person's choice for that device (see above)."""
        screens = list(screens or ())
        mode = target.get("mode") if isinstance(target, dict) else None
        if mode not in DEVICE_TARGET_MODES:
            mode = DEVICE_TARGET_DEFAULT
        if mode == "all":
            return screens
        if mode == "chosen":
            raw = target.get("screens") if isinstance(target.get("screens"), list) else []
            ids = {clean_device_id(x) for x in raw} - {""}
            return [c for c in screens if self._who.get(id(c), ("",))[0] in ids]
        best, at = None, None
        for c in screens:
            t = self._used.get(id(c))
            if t is not None and (at is None or t > at):
                best, at = c, t
        if best is None:
            return screens
        dev = self._who.get(id(best), ("",))[0]
        # Two tabs of one device are one screen: both hear it.
        return [c for c in screens if dev and self._who.get(id(c), ("",))[0] == dev] or [best]

    def named(self, conn, device, name) -> bool:
        d = clean_device_id(device)
        if not d:
            return False
        self._who[id(conn)] = (d, clean_device_name(name))
        return True

    def left(self, conn) -> None:
        self._who.pop(id(conn), None)
        self._used.pop(id(conn), None)

    def who(self, conn):
        """(device id, name) for a screen that said which it is, else None (2026-12-27, the press's `to`)."""
        return self._who.get(id(conn))

    def listing(self, screens) -> list[dict]:
        """The named screens online, one row per device (two tabs of one device are one screen), by name."""
        out, seen = [], set()
        for c in screens or ():
            w = self._who.get(id(c))
            if w and w[0] not in seen:
                seen.add(w[0])
                out.append({"id": w[0], "name": w[1] or "A screen"})
        return out

    def route(self, room, sig, screens) -> tuple[list, bool]:
        """The screens a DRIVER's signal goes to, and whether it was targeted. An offer naming `toScreen` records the
        target for its session; later signals of a targeted session follow it; a bye forgets it. Untargeted: every
        screen, exactly as before."""
        screens = list(screens or ())
        session = sig.get("session") if isinstance(sig, dict) else None
        key = (room, session) if _session_ok(session) else None
        want = None
        if isinstance(sig, dict) and sig.get("kind") == "offer" and key is not None:
            d = clean_device_id(sig.get("toScreen"))
            if d:
                self._target[key] = d
                if len(self._target) > self._max:
                    self._target.pop(next(iter(self._target)))
                want = d
        if want is None and key is not None:
            want = self._target.get(key)
        if isinstance(sig, dict) and sig.get("kind") == "bye" and key is not None:
            self._target.pop(key, None)
        if want is None:
            return screens, False
        return [c for c in screens if self._who.get(id(c), ("",))[0] == want], True


@dataclass
class _Member:
    peer: str
    conn: object
    user: str
    room: tuple
    role: str                       # 'driver' (a caller page) | 'screen'
    name: str
    leg: str | None = None          # the member whose call brought this screen in (they are already connected)
    session: str | None = None      # ...and that call's id
    key: str = ""                   # who they are, to remember an answer by (`key_of`, below); "" = nobody to remember

    def view(self) -> dict:
        v = {"peer": self.peer, "name": self.name, "role": self.role, "leg": self.leg}
        if self.session:
            v["session"] = self.session
        if self.key:
            v["key"] = self.key
        return v


@dataclass
class _Knock:
    kid: str
    conn: object
    user: str
    name: str
    at: float
    room: tuple | None = None


@dataclass
class _Group:
    gid: str
    kind: str
    created: float
    members: dict = field(default_factory=dict)     # peer -> _Member
    knocks: dict = field(default_factory=dict)      # kid -> _Knock

    @property
    def max(self) -> int:
        return GROUP_MAX[self.kind]


def _g(op: str, **kw) -> dict:
    return {"type": "group", "op": op, **kw}


class CallGroups:
    """Who is in which group call. See the block above for the rules; app.py does the sending.

    `room` is app.py's (owner, person_id) for the socket; `conn` is any object (only its identity is used);
    `name_of(user, role, room)` is what the group calls a member - the server's own names, never the page's.
    `key_of(user, role, room)` is a stable key for a member that a page cannot forge (row 2.144: an "Always" or "Never"
    to their asking for subtitles is remembered by it). It must not be a login id: every member sees every other's.
    None: no key, and the pages offer only Yes and No, as before.
    """

    def __init__(self, now=time.monotonic, name_of=None, max_groups: int = MAX_GROUPS, may_bring=None, key_of=None):
        self._groups: dict[str, _Group] = {}
        self._pending: dict[tuple, list] = {}     # (room, session) -> [gid, inviter peer, touched]
        self._now = now
        self._name = name_of or (lambda user, role, room: user)
        self._key_of = key_of
        self._max = max_groups
        # BRINGING OTHERS INTO A CALL IS A PERMISSION (Mike, 2026-10-13: "This sounds like something that should be a
        # permission."). `may_bring(user, room)`: may this login bring somebody new in front of that room's person? app.py
        # answers from the person's own list (screen_access.may_bring_others). Asked for EVERY OTHER screen in the call -
        # the people who would meet somebody their owner did not choose - when a caller rings somebody into a call and when
        # a caller lets a knock in. None (a test, an older caller of this class): allowed, as before.
        self._may_bring = may_bring

    def _bring_ok(self, user: str, g: _Group, but_room) -> bool:
        """`user` may bring somebody into `g`: allowed by every OTHER screen's person in it (members, and screens rung
        in that have not answered yet). `but_room`: the newcomer's own person - who already lets them call."""
        if self._may_bring is None:
            return True
        rooms = {m.room for m in g.members.values() if m.role == "screen"}
        rooms |= {k[0] for k, p in self._pending.items() if p[0] == g.gid}
        rooms.discard(but_room)
        try:
            # EVERY one is asked, in a fixed order (2026-10-14): all() over a set stopped at the first "no" in
            # whatever order the set gave, so which people were asked changed from run to run (test_call_groups
            # failed about half the time on "EVERY other screen's person is asked").
            answers = [bool(self._may_bring(user, r)) for r in sorted(rooms, key=repr)]
            return all(answers)
        except Exception:
            return False                     # cannot tell: fails closed (nobody new is brought in)

    # ---- reading -------------------------------------------------------------------------------
    def __len__(self) -> int:
        return len(self._groups)

    def get(self, gid: str) -> _Group | None:
        return self._groups.get(gid)

    def group_of(self, conn):
        for g in self._groups.values():
            for m in g.members.values():
                if m.conn is conn:
                    return g, m
        return None, None

    def pending(self) -> int:
        return len(self._pending)

    # ---- helpers -------------------------------------------------------------------------------
    def _key(self, user: str, role: str, room) -> str:
        if self._key_of is None:
            return ""
        try:
            k = self._key_of(user, role, room)
        except Exception:
            return ""                        # a lookup that breaks costs the remembering, never the call
        return k if isinstance(k, str) and 0 < len(k) <= 80 else ""

    def _new_id(self, taken) -> str:
        while True:
            pid = secrets.token_hex(PEER_ID_LEN // 2)
            if pid not in taken:
                return pid

    def _joined(self, g: _Group, m: _Member) -> dict:
        return _g("joined", group=g.gid, you=m.peer, kind=g.kind, max=g.max, leg=m.leg,
                  members=[x.view() for x in g.members.values() if x is not m])

    def _add(self, g: _Group, m: _Member) -> list:
        g.members[m.peer] = m
        out = [(m.conn, self._joined(g, m))]
        out += [(x.conn, _g("peer-joined", group=g.gid, peer=m.view())) for x in g.members.values() if x is not m]
        return out

    def _drivers(self, g: _Group) -> list:
        return [m for m in g.members.values() if m.role == "driver"]

    def _remove(self, g: _Group, m: _Member) -> list:
        out = []
        g.members.pop(m.peer, None)
        out += [(x.conn, _g("peer-left", group=g.gid, peer=m.peer)) for x in g.members.values()]
        # Invitations this member made that nobody has answered yet go with them.
        for k in [k for k, p in self._pending.items() if p[0] == g.gid and p[1] == m.peer
                  and not any(x.session == k[1] for x in g.members.values())]:
            self._pending.pop(k, None)
        if not self._drivers(g) or not g.members:
            # Nobody left who could let a knock in: every knock is told no, rather than waiting it out.
            for k in list(g.knocks.values()):
                out.append((k.conn, _g("refused", group=g.gid, reason="ended")))
            g.knocks.clear()
        if not g.members:
            self._groups.pop(g.gid, None)
            for k in [k for k, p in self._pending.items() if p[0] == g.gid]:
                self._pending.pop(k, None)
        return out

    def _end_knock(self, g: _Group, k: _Knock) -> list:
        g.knocks.pop(k.kid, None)
        return [(d.conn, _g("knock-ended", group=g.gid, knock=k.kid)) for d in self._drivers(g)]

    def _counted(self, g: _Group) -> int:
        """Members, plus screens rung into the group that have not answered yet - so two rings at once
        cannot both get in past the cap."""
        waiting = {k for k, p in self._pending.items()
                   if p[0] == g.gid and not any(x.session == k[1] for x in g.members.values())}
        return len(g.members) + len(waiting)

    def sweep(self) -> list:
        now = self._now()
        out = []
        for g in list(self._groups.values()):
            for k in [k for k in g.knocks.values() if k.at < now - KNOCK_WAIT_S]:
                out += self._end_knock(g, k)
                out.append((k.conn, _g("refused", group=g.gid, reason="unanswered")))
        for key, p in list(self._pending.items()):
            g = self._groups.get(p[0])
            live = g is not None and any(x.session == key[1] for x in g.members.values())
            if live:
                p[2] = now                       # a member is on that call: kept, for a reconnect
            elif g is None or p[2] < now - GROUP_PENDING_S:
                self._pending.pop(key, None)
        return out

    # ---- the call's own signals (app.py calls these from the existing signal path) -------------
    def driver_offer(self, conn, user: str, room, sig: dict, key: str | None = None) -> tuple[bool, list]:
        """A caller's offer on its way to a person's screens. Returns (relay, out). `key`: who the caller is, to
        remember an answer by (app.py knows what it calls as); None: `key_of`'s, from the login.

        No `group` on it: (True, []) - exactly as before. Tagged: makes the group (its first offer) or
        rings another screen into it (a caller already in it); a tag on an offer from a login that is not
        a caller in that group, or into a full group, is NOT relayed - nothing rings."""
        gid = sig.get("group") if isinstance(sig, dict) else None
        if gid is None:
            return True, []
        session = sig.get("session")
        if (sig.get("kind") != "offer" or sig.get("purpose") != "call" or not _session_ok(gid)
                or not _session_ok(session)):
            return True, []                  # not a group offer: the tag means nothing, the call is as before
        out = self.sweep()
        g = self._groups.get(gid)
        if g is None:
            if len(self._groups) >= self._max:
                return False, out + [(conn, _g("refused", group=gid, reason="busy"))]
            old, om = self.group_of(conn)
            if old is not None:
                out += self._remove(old, om)  # one group per socket: a new call leaves the last one
            frm = sig.get("from")
            kind = "audio" if isinstance(frm, dict) and frm.get("video") is False else "video"
            g = _Group(gid=gid, kind=kind, created=self._now())
            self._groups[gid] = g
            m = _Member(peer=self._new_id(()), conn=conn, user=user, room=room, role="driver",
                        name=self._name(user, "driver", room),
                        key=key if isinstance(key, str) and 0 < len(key) <= 80 else self._key(user, "driver", room))
            out += self._add(g, m)
            inviter = m
        else:
            inviter = next((x for x in self._drivers(g) if x.user == user), None)
            if inviter is None:
                return False, out + [(conn, _g("refused", group=gid, reason="not-in-call"))]
            if (room, session) not in self._pending and self._counted(g) >= g.max:
                return False, out + [(conn, _g("refused", group=gid, reason="full"))]
            if (room, session) not in self._pending and not self._bring_ok(user, g, room):
                # 2026-10-13: a permission, decided here where the group grows - nothing rings.
                return False, out + [(conn, _g("refused", group=gid, reason="no-bring"))]
        self._pending[(room, session)] = [gid, inviter.peer, self._now()]
        return True, out

    def call_ended(self, room, session) -> None:
        """A `bye` for a call in this room: a screen that has not joined by now never will through it."""
        key = (room, session)
        p = self._pending.get(key)
        if p is None:
            return
        g = self._groups.get(p[0])
        if g is None or not any(x.session == session for x in g.members.values()):
            self._pending.pop(key, None)

    def screen_won(self, conn, user: str, room, session) -> list:
        """The server picked this screen to answer `session`. If that call was rung into a group, the screen
        joins it - the ONLY way a screen ever joins one."""
        p = self._pending.get((room, session))
        if not p:
            return []
        g = self._groups.get(p[0])
        if g is None or p[1] not in g.members:
            return []                        # the group, or whoever rang, has gone: a plain call
        cur, cm = self.group_of(conn)
        if cur is g:
            return []                        # a re-claim on a reconnect: already in
        out = []
        if cur is not None:
            out += self._remove(cur, cm)
        if len(g.members) >= g.max:
            return out + [(conn, _g("refused", group=g.gid, reason="full"))]
        m = _Member(peer=self._new_id(g.members), conn=conn, user=user, room=room, role="screen",
                    name=self._name(user, "screen", room), leg=p[1], session=session,
                    key=self._key(user, "screen", room))
        p[2] = self._now()
        return out + self._add(g, m)

    # ---- the `group` ops ------------------------------------------------------------------------
    def handle(self, conn, user: str, room, role: str, msg: dict) -> list:
        op = msg.get("op")
        if op == "signal":
            return self.signal(conn, msg)
        if op == "leave":
            return self.leave(conn)
        if op == "knock":
            return self.knock(conn, user, room, role)
        if op in ("admit", "deny"):
            return self.answer_knock(conn, msg.get("group"), msg.get("knock"), op == "admit")
        if op == "cancel":
            return self.cancel(conn)
        return []

    def signal(self, conn, msg: dict) -> list:
        g, m = self.group_of(conn)
        if g is None or g.gid != msg.get("group"):
            return []
        to = g.members.get(msg.get("to"))
        if to is None or to is m:
            return []
        sig = dict(msg.get("signal") or {})
        sig.pop("by", None)
        return [(to.conn, _g("signal", group=g.gid, signal=sig, **{"from": m.peer}))]

    def leave(self, conn) -> list:
        g, m = self.group_of(conn)
        return self._remove(g, m) if g is not None else []

    def knock(self, conn, user: str, room, role: str) -> list:
        if role != "driver":
            return [(conn, _g("refused", reason="not-allowed"))]
        out = self.sweep() + self.cancel(conn)
        old, om = self.group_of(conn)
        if old is not None:
            out += self._remove(old, om)
        # The call this socket's person is in: a group with one of THIS room's screens in it. The socket was
        # only opened because this login may call this person, so this is "may call them" and nothing wider.
        found = [g for g in self._groups.values()
                 if any(m.role == "screen" and m.room == room for m in g.members.values()) and self._drivers(g)]
        if not found:
            return out + [(conn, _g("refused", reason="no-call"))]
        g = max(found, key=lambda x: x.created)
        if self._counted(g) >= g.max:
            return out + [(conn, _g("refused", group=g.gid, reason="full"))]
        if len(g.knocks) >= MAX_KNOCKS_PER_GROUP:
            return out + [(conn, _g("refused", group=g.gid, reason="busy"))]
        k = _Knock(kid=self._new_id(g.knocks), conn=conn, user=user, name=self._name(user, "driver", room),
                   at=self._now(), room=room)
        g.knocks[k.kid] = k
        out += [(d.conn, _g("knock", group=g.gid, knock=k.kid, name=k.name)) for d in self._drivers(g)]
        out.append((conn, _g("knocking", group=g.gid)))
        return out

    def answer_knock(self, conn, gid, kid, yes: bool) -> list:
        g, m = self.group_of(conn)
        if g is None or g.gid != gid or m.role != "driver":
            return []                        # only a CALLER already in this group decides
        k = g.knocks.get(kid)
        if k is None:
            return []
        if yes and not self._bring_ok(m.user, g, k.room):
            # The caller pressing "Let in" may not bring others into this call (2026-10-13). The knock STAYS, so another
            # caller in the call who may can still let it in; it ends by itself after KNOCK_WAIT_S like any knock.
            return [(conn, _g("refused", group=g.gid, reason="no-bring", knock=k.kid))]
        out = self._end_knock(g, k)
        if not yes:
            return out + [(k.conn, _g("refused", group=g.gid, reason="declined"))]
        if self._counted(g) >= g.max:
            return out + [(k.conn, _g("refused", group=g.gid, reason="full"))]
        old, om = self.group_of(k.conn)
        if old is not None:
            out += self._remove(old, om)
        nm = _Member(peer=self._new_id(g.members), conn=k.conn, user=k.user, room=k.room, role="driver", name=k.name,
                     key=self._key(k.user, "driver", k.room))
        return out + self._add(g, nm)

    def cancel(self, conn) -> list:
        out = []
        for g in list(self._groups.values()):
            for k in [k for k in g.knocks.values() if k.conn is conn]:
                out += self._end_knock(g, k)
        return out

    def left(self, conn) -> list:
        """A socket closed: out of its group, and its knocks withdrawn."""
        return self.cancel(conn) + self.leave(conn)
