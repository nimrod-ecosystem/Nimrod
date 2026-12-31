"""Store-layer test for remote drive - zero dependencies, no server, no socket.

    python test_drive.py

The rules here ARE the security story: what a ticket is worth, for how long, to whom, and
what a socket is allowed to carry. All of it is pure, so all of it is testable without
standing anything up.
"""
import sys

from drive import (ANSWERER_IDLE_BY_PURPOSE, ANSWERER_IDLE_S, ARBITRATED_PURPOSES, CALL_RING_MAX_S,
                   DRIVE_VERBS, MAX_SIGNAL_BYTES, ROLES, SIGNAL_KINDS, Answerers, Rooms, ScreenTargets, Tickets,
                   clean_device_id, clean_device_name, parse_message, stamp_signal)

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


def section(t):
    print(f"\n-- {t}")


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t

    def advance(self, s):
        self.t += s


# ---------------------------------------------------------------- tickets
section("tickets: single use, short life, bound to one person")

clock = Clock()
tk = Tickets(ttl_s=30, now=clock)

t1 = tk.issue("acct", "p1")
check("a ticket is issued", isinstance(t1, str) and len(t1) > 20)
check("it is not guessable-short", len(t1) >= 24, f"len={len(t1)}")
check("it redeems to the account it was issued to", tk.redeem(t1, "p1") == "acct")
check("AND IT IS GONE - a replayed ticket buys nothing", tk.redeem(t1, "p1") is None)

t2 = tk.issue("acct", "p1")
clock.advance(31)
check("an expired ticket is refused", tk.redeem(t2, "p1") is None)

t3 = tk.issue("acct", "p1")
check(
    "a ticket for one person does NOT open a socket onto another",
    tk.redeem(t3, "p2") is None,
)
check("and that attempt consumed it too, so it cannot be retried", tk.redeem(t3, "p1") is None)

# row 2.167 (2026-11-02): a ticket a SCREEN bought (its device key) says so, so a call it places always rings.
t4 = tk.issue("acct", "p1", screen=True)
r4 = tk.redeem_ticket(t4, "p1")
check("*** a screen's ticket redeems to the account AND says a screen bought it ***", r4 is not None and r4.user == "acct" and r4.screen is True)
t5 = tk.issue("acct", "p1")
r5 = tk.redeem_ticket(t5, "p1")
check("...a person's sign-in ticket says it was not a screen (the default)", r5 is not None and r5.screen is False)
check("redeem_ticket consumes it like redeem", tk.redeem_ticket(t4, "p1") is None and tk.redeem(t5, "p1") is None)

check("garbage is refused", tk.redeem("not-a-ticket", "p1") is None)
check("so is an empty string", tk.redeem("", "p1") is None)
check("and so is None", tk.redeem(None, "p1") is None)

t4 = tk.issue("acct", "p1")
t5 = tk.issue("acct", "p1")
check("two tickets are different", t4 != t5)

before = len(tk)
clock.advance(31)
check("expired tickets are swept, not hoarded", len(tk) == 0, f"{before} -> {len(tk)}")

big = Tickets(ttl_s=30, now=clock)
for i in range(2500):
    big.issue("acct", "p1")
check("a flood cannot grow the table without bound", len(big) <= 2000, f"{len(big)}")

# ---------------------------------------------------------------- messages
section("what may cross the wire")

check("a known verb is relayed", parse_message({"type": "verb", "verb": "next"}) ==
      {"type": "verb", "verb": "next"})
check("every verb in the vocabulary is accepted",
      all(parse_message({"type": "verb", "verb": v}) for v in DRIVE_VERBS))
check("an unknown verb is DROPPED", parse_message({"type": "verb", "verb": "rm-rf"}) is None)

# THE POINT OF THE ALLOWLIST. If topics crossed the wire, anyone with a socket could
# publish anything at all onto a bedside screen's bus.
check("a bus TOPIC is not a verb and is refused",
      parse_message({"type": "verb", "verb": "photos/next"}) is None)
check("an unknown message type is refused", parse_message({"type": "exec", "cmd": "x"}) is None)
check("a verb that is not a string is refused",
      parse_message({"type": "verb", "verb": {"toString": 1}}) is None)
check("a missing verb is refused", parse_message({"type": "verb"}) is None)
check("a bare string is not a message", parse_message("next") is None)
check("nor is None", parse_message(None) is None)
check("nor is a list", parse_message(["verb", "next"]) is None)
check("ping is answered with pong", parse_message({"type": "ping"}) == {"type": "pong"})
check("the vocabulary is exactly eleven", len(DRIVE_VERBS) == 11, f"{sorted(DRIVE_VERBS)}")
check("roles are exactly two", ROLES == {"screen", "driver"})

# ---------------------------------------------------------------- rooms
section("rooms: who can reach whom")

rooms = Rooms()
s1, s2, d1 = object(), object(), object()

rooms.join("acct", "p1", "screen", s1)
rooms.join("acct", "p1", "driver", d1)
check("a room counts both sides", rooms.counts("acct", "p1") == {"screens": 1, "drivers": 1})

rooms.join("acct", "p2", "screen", s2)
check("a different person is a different room",
      rooms.counts("acct", "p2") == {"screens": 1, "drivers": 0})

# THE ACCOUNT IS PART OF THE KEY. Person ids are unguessable, but "hard to guess" is not
# an authorisation model.
check("another account sees an empty room for the same person id",
      rooms.counts("other", "p1") == {"screens": 0, "drivers": 0})

room = rooms.get("acct", "p1")
check("a driver's message goes to screens", room.members("screen") == [s1])
check("and a screen would only ever reach drivers", room.members("driver") == [d1])

rooms.leave("acct", "p1", "driver", d1)
check("leaving decrements", rooms.counts("acct", "p1") == {"screens": 1, "drivers": 0})
rooms.leave("acct", "p1", "driver", d1)
check("leaving twice is not an error", rooms.counts("acct", "p1")["drivers"] == 0)
rooms.leave("acct", "p1", "screen", s1)
check("an empty room is dropped, not left behind", rooms.get("acct", "p1") is None)
check("but other rooms survive", rooms.get("acct", "p2") is not None)

rooms.leave("acct", "nope", "screen", s1)
check("leaving a room that never existed is not an error", True)

# =====================================================================================
# SIGNALLING - the one message on this socket that travels BOTH ways.
#
# A call cannot be set up peer-to-peer, because the peers cannot reach each other yet; the
# offer and the answer have to be carried. That makes signalling bidirectional, and the rule
# that keeps this file safe is that a screen never drives anything. These checks are the seam
# between those two facts.
section("signalling: the message that goes both ways")

check("*** an offer is relayed ***",
      parse_message({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0"}})
      == {"type": "signal", "signal": {"kind": "offer", "sdp": "v=0"}})
check("...and an answer, which is the half that has to travel BACK",
      parse_message({"type": "signal", "signal": {"kind": "answer", "sdp": "v=0"}}) is not None)
check("...and a bye, so the far end is not left watching a frozen frame",
      parse_message({"type": "signal", "signal": {"kind": "bye"}}) is not None)

# `kind` is a name from a fixed list, exactly like the verbs. Same discipline, same reason.
check("*** an unknown signal kind is DROPPED, not relayed ***",
      parse_message({"type": "signal", "signal": {"kind": "whatever", "sdp": "x"}}) is None)
check("a signal with no kind at all is dropped",
      parse_message({"type": "signal", "signal": {"sdp": "x"}}) is None)
check("a signal that is not an object is dropped",
      parse_message({"type": "signal", "signal": "offer"}) is None)
check("and the kinds are a closed set", SIGNAL_KINDS == {"offer", "answer", "bye", "ice"})

# *** A SIGNAL CAN NEVER BECOME A VERB. *** This is the whole security argument for letting
# signals travel both ways: the two message types share a socket and nothing else.
sig = parse_message({"type": "signal", "signal": {"kind": "offer", "verb": "select"}})
check("*** a signal carrying a verb is still only a signal ***",
      sig["type"] == "signal" and "verb" not in sig, str(sig))
check("...and a verb cannot smuggle a signal either",
      parse_message({"type": "verb", "verb": "select", "signal": {"kind": "offer"}})
      == {"type": "verb", "verb": "select"})

# THE SIZE CAP. Without it the relay is a free broadcast pipe, and the room fans it out to
# every member. A real SDP with plenty of candidates is a few kilobytes.
check("a realiztic SDP is comfortably within the cap",
      parse_message({"type": "signal",
                     "signal": {"kind": "offer", "sdp": "a=candidate:x\r\n" * 500}}) is not None)
check("*** an oversized blob is refused ***",
      parse_message({"type": "signal",
                     "signal": {"kind": "offer", "sdp": "x" * (MAX_SIGNAL_BYTES + 1)}}) is None)
check("...and the cap is a real bound rather than a comment",
      MAX_SIGNAL_BYTES == 64 * 1024, str(MAX_SIGNAL_BYTES))


# Something unserialisable cannot be relayed, and finding that out HERE is better than an
# exception part-way through the room's fan-out, with some members already sent to.
class _Unserialisable:
    pass


check("something unserialisable is dropped rather than thrown",
      parse_message({"type": "signal",
                     "signal": {"kind": "offer", "sdp": _Unserialisable()}}) is None)

section("who sent a signal is stamped by the server (row 2.44, the intercom)")
forged = parse_message({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "by": "someone-else"}})
stamped = stamp_signal(forged, "alice@example.com")
check("*** the relay stamps the sender's own account as `by` ***",
      stamped["signal"]["by"] == "alice@example.com", str(stamped))
check("*** a `by` the client wrote is OVERWRITTEN, so it cannot be forged ***",
      stamped["signal"]["by"] != "someone-else")
check("the rest of the signal is carried unchanged",
      stamped["signal"]["kind"] == "offer" and stamped["signal"]["sdp"] == "v=0" and stamped["type"] == "signal")
check("the original message is not mutated (the stamp is a copy)", forged["signal"]["by"] == "someone-else")
claimed = stamp_signal(parse_message({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "byOwner": True,
                                                                   "byName": "Pat", "byPerson": "p1",
                                                                   "byScreen": False, "byMayCall": True}}), "eve")
check("*** the other server-only fields a page writes (byOwner, byName, byPerson, byScreen, byMayCall) are removed ***",
      not any(k in claimed["signal"] for k in ("byOwner", "byName", "byPerson", "byScreen", "byMayCall")), str(claimed))
check("a verb passes through untouched (nothing but signals is stamped)",
      stamp_signal({"type": "verb", "verb": "select"}, "alice") == {"type": "verb", "verb": "select"})
check("a pong passes through untouched", stamp_signal({"type": "pong"}, "alice") == {"type": "pong"})

# ---------------------------------------------------------------------------------------
# ONE ANSWERING SCREEN PER OFFER (row 2.44; Mike's list 2026-09-30 item 7). Two screens of one
# person both answered an intercom, and the loser's room microphone stayed open up to 30 s.
section("a claim: the one message a screen sends to the SERVER rather than through it")
check("a claim for an intercom offer is accepted, and only its two fields are kept",
      parse_message({"type": "claim", "purpose": "intercom", "session": "ic-0123456789abcdef", "x": 1})
      == {"type": "claim", "purpose": "intercom", "session": "ic-0123456789abcdef"})
check("*** a claim for a family call is accepted too (2026-10-02: calls are arbitrated) ***",
      parse_message({"type": "claim", "purpose": "call", "session": "call-0123456789abcdef"})
      == {"type": "claim", "purpose": "call", "session": "call-0123456789abcdef"})
check("*** a claim for a purpose that is not arbitrated (a phone microphone, or none) is dropped ***",
      parse_message({"type": "claim", "purpose": "phone-mic", "session": "pm-1"}) is None
      and parse_message({"type": "claim", "session": "s1"}) is None)
check("a claim with no session, an empty one, a huge one or odd characters is dropped",
      all(parse_message({"type": "claim", "purpose": p, "session": s}) is None
          for p in ("intercom", "call") for s in (None, "", "x" * 65, "ic 1", "ic/../1", 7)))
check("the intercom, family calls and the silent check-in are the arbitrated purposes",
      ARBITRATED_PURPOSES == {"intercom", "call", "checkin"})

section("*** the first screen to claim answers; every other screen is told no ***")
clk = Clock()
arb = Answerers(now=clk)
R = ("owner", "p1")
A, B, C = object(), object(), object()
OFFER = {"kind": "offer", "purpose": "intercom", "session": "ic-1", "sdp": "v=0"}
ANS = {"kind": "answer", "purpose": "intercom", "session": "ic-1", "sdp": "v=0"}
BYE = {"kind": "bye", "purpose": "intercom", "session": "ic-1"}
check("CONTROL: a claim on an offer the server never relayed is refused (fails closed)",
      arb.claim(R, "intercom", "ic-1", A) == (False, False))
arb.driver_signal(R, OFFER)
check("*** the first claim wins, and the server must now tell the others ***",
      arb.claim(R, "intercom", "ic-1", A) == (True, True))
check("*** the second claim loses ***", arb.claim(R, "intercom", "ic-1", B) == (False, False))
check("the winner claiming again is still the winner (a reconnect re-claims)",
      arb.claim(R, "intercom", "ic-1", A) == (True, False))
check("*** only the winner's answer reaches the phone ***",
      arb.screen_signal(R, ANS, A) == (True, False) and arb.screen_signal(R, ANS, B) == (False, False))
check("a loser's hang-up does not end the phone either", arb.screen_signal(R, BYE, B) == (False, False))
check("the same session in ANOTHER room is a different offer",
      arb.claim(("owner", "p2"), "intercom", "ic-1", C) == (False, False))
arb.driver_signal(R, OFFER)
check("a re-offer on the same session (the phone reconnecting) keeps the same answerer",
      arb.answerer(R, "intercom", "ic-1") is A and arb.claim(R, "intercom", "ic-1", B) == (False, False))
check("the winner's hang-up reaches the phone and the record goes",
      arb.screen_signal(R, BYE, A) == (True, False) and arb.answerer(R, "intercom", "ic-1") is None and len(arb) == 0)

section("*** the first response decides, even when it is a no ***")
arb = Answerers(now=clk)
arb.driver_signal(R, OFFER)
check("*** a screen's refusal (a bye) before anybody claims reaches the phone, and the others must be told no ***",
      arb.screen_signal(R, BYE, A) == (True, True))
check("*** ...and a later claim is told no: nobody opens a microphone for a phone that gave up ***",
      arb.claim(R, "intercom", "ic-1", B) == (False, False))
check("...nor is a later answer relayed", arb.screen_signal(R, ANS, B) == (False, False))
check("...nor a second refusal (the phone already has one)", arb.screen_signal(R, BYE, B) == (False, False))

section("an older page that answers without claiming")
arb = Answerers(now=clk)
arb.driver_signal(R, OFFER)
check("*** an answer with no claim, first, counts as the claim - and the others must be told ***",
      arb.screen_signal(R, ANS, A) == (True, True) and arb.answerer(R, "intercom", "ic-1") is A)
check("a claim after it loses", arb.claim(R, "intercom", "ic-1", B) == (False, False))
check("ICE (or anything else) from nobody-yet is not relayed",
      Answerers(now=clk).screen_signal(R, {"kind": "ice", "purpose": "intercom", "session": "ic-9"}, A) == (False, False))
check("a hang-up for an offer the server holds no record of is still carried (it can only end something)",
      Answerers(now=clk).screen_signal(R, {"kind": "bye", "purpose": "intercom", "session": "ic-9"}, A) == (True, False))
check("an answer for an offer the server never saw is not",
      Answerers(now=clk).screen_signal(R, {"kind": "answer", "purpose": "intercom", "session": "ic-9"}, A) == (False, False))

section("an OLDER caller (no purpose, no session), phone microphones and verbs are untouched")
arb = Answerers(now=clk)
check("a call's answer with no purpose (an older caller's call) is relayed exactly as before, by anybody",
      arb.screen_signal(R, {"kind": "answer", "sdp": "v=0"}, A) == (True, False)
      and arb.screen_signal(R, {"kind": "answer", "sdp": "v=0"}, B) == (True, False))
check("a phone-microphone answer too", arb.screen_signal(R, {"kind": "answer", "purpose": "phone-mic", "session": "pm-1"}, B) == (True, False))
arb.driver_signal(R, {"kind": "offer", "sdp": "v=0"})
check("and an untagged call's offer opens no record", len(arb) == 0)
check("a call tagged 'call' but with no session is not arbitrated either (nothing to key it on)",
      arb.screen_signal(R, {"kind": "answer", "purpose": "call", "sdp": "v=0"}, A) == (True, False))

# A FAMILY CALL, two screens of one person (2026-10-02). Both RING (the person picks up wherever they are);
# only the screen that answers claims; the others are told no the moment it does, and stop ringing.
section("*** a family call: the first screen to claim answers, the other stops ringing ***")
arb = Answerers(now=clk)
COFFER = {"kind": "offer", "purpose": "call", "session": "call-1", "sdp": "v=0", "from": {"name": "Ann"}}
CANS = {"kind": "answer", "purpose": "call", "session": "call-1", "sdp": "v=0"}
CBYE = {"kind": "bye", "purpose": "call", "session": "call-1"}
arb.driver_signal(R, COFFER)
check("a tagged call's offer opens a record", len(arb) == 1)
check("*** the first claim wins, and the others must be told ***", arb.claim(R, "call", "call-1", A) == (True, True))
check("*** the second loses ***", arb.claim(R, "call", "call-1", B) == (False, False))
check("only the winner's answer reaches the caller", arb.screen_signal(R, CANS, A) == (True, False)
      and arb.screen_signal(R, CANS, B) == (False, False))
check("*** a loser's hang-up cannot end the caller's call ***", arb.screen_signal(R, CBYE, B) == (False, False))
check("an intercom with the same session is a different offer", arb.claim(R, "intercom", "call-1", B) == (False, False))
check("the winner's hang-up reaches the caller and the record goes",
      arb.screen_signal(R, CBYE, A) == (True, False) and len(arb) == 0)
arb.driver_signal(R, COFFER)
check("*** a decline on one screen reaches the caller and the other screens are told no (they stop ringing) ***",
      arb.screen_signal(R, {**CBYE, "reason": "declined"}, A) == (True, True)
      and arb.claim(R, "call", "call-1", B) == (False, False))
arb = Answerers(now=clk)
arb.driver_signal(R, COFFER)
check("an older SCREEN page that answers a tagged call without claiming still answers it (its answer counts as the claim)",
      arb.screen_signal(R, CANS, B) == (True, True) and arb.claim(R, "call", "call-1", A) == (False, False))
arb = Answerers(now=clk)
arb.driver_signal(R, COFFER)
clk.advance(ANSWERER_IDLE_S + 1)
arb.driver_signal(R, {**COFFER, "session": "call-2"})
check(f"*** a call still ringing after the intercom's idle window is NOT forgotten (a ring can last {CALL_RING_MAX_S} s) ***",
      arb.claim(R, "call", "call-1", A) == (True, True))
arb = Answerers(now=clk)
arb.driver_signal(R, COFFER)
clk.advance(ANSWERER_IDLE_BY_PURPOSE["call"] + 1)
arb.driver_signal(R, {**COFFER, "session": "call-3"})
check("...but one nobody answered is forgotten after the call's own window, which covers the longest ring twice over",
      arb.claim(R, "call", "call-1", A) == (False, False)
      and ANSWERER_IDLE_BY_PURPOSE["call"] >= 2 * CALL_RING_MAX_S, str(ANSWERER_IDLE_BY_PURPOSE))

section("the records end")
arb = Answerers(now=clk)
arb.driver_signal(R, OFFER)
arb.claim(R, "intercom", "ic-1", A)
arb.left(R, B)
check("a LOSER leaving changes nothing", arb.answerer(R, "intercom", "ic-1") is A)
arb.left(R, A)
check("*** the answerer's socket closing frees the offer (its next re-offer starts fresh) ***",
      arb.answerer(R, "intercom", "ic-1") is None and len(arb) == 0)
arb.driver_signal(R, OFFER)
arb.driver_signal(R, BYE)
check("the phone hanging up drops the record", len(arb) == 0)
arb.driver_signal(R, OFFER)
clk.advance(ANSWERER_IDLE_S + 1)
arb.driver_signal(R, {**OFFER, "session": "ic-2"})
check("an offer nobody answered is forgotten after the idle window", arb.claim(R, "intercom", "ic-1", A) == (False, False)
      and ANSWERER_IDLE_S >= 4 * 30, str(ANSWERER_IDLE_S))
arb.claim(R, "intercom", "ic-2", A)
clk.advance(10 * ANSWERER_IDLE_S)
arb.driver_signal(R, {**OFFER, "session": "ic-3"})
check("...but one WITH an answerer is kept while that screen is connected (an hour-long intercom)",
      arb.answerer(R, "intercom", "ic-2") is A)
small = Answerers(now=clk, max_records=10)
for i in range(50):
    small.driver_signal(R, {**OFFER, "session": f"ic-{i}"})
check("a flood of fresh offers cannot grow the records without bound", len(small) <= 10, str(len(small)))

section("ringing ONE screen (2026-10-25, ScreenTargets)")
st = ScreenTargets()
S1, S2, S3 = object(), object(), object()
check("a device id: 6-40 of letters, digits, - and _; anything else is none", clean_device_id("bench-pi_01") == "bench-pi_01"
      and clean_device_id("abc") == "" and clean_device_id("a b c d e f") == "" and clean_device_id(None) == "")
check("a device name: printable, no markup, short", clean_device_name("  Bench\u0000 <b>Pi</b>  ") == "Bench bPi/b"
      and len(clean_device_name("x" * 99)) == 40)
check("a screen names itself; a bad id is refused", st.named(S1, "bench-pi", "Bench Pi") and st.named(S2, "facility-1", "Room 12")
      and not st.named(S3, "no", "x"))
check("*** the listing: the named screens online, by name (an unnamed one is not listed) ***",
      st.listing([S1, S2, S3]) == [{"id": "bench-pi", "name": "Bench Pi"}, {"id": "facility-1", "name": "Room 12"}], st.listing([S1, S2, S3]))
two_tabs = object()
st.named(two_tabs, "bench-pi", "Bench Pi")
check("two tabs of one device are one screen in the list", len(st.listing([S1, two_tabs, S2])) == 2)
R2 = ("acct", "robin")
plain = {"kind": "offer", "purpose": "call", "session": "c-1"}
got, targeted = st.route(R2, plain, [S1, S2, S3])
check("*** an ordinary offer (no toScreen) rings EVERY screen, exactly as before ***", got == [S1, S2, S3] and not targeted)
off = {"kind": "offer", "purpose": "call", "session": "c-2", "toScreen": "bench-pi"}
got, targeted = st.route(R2, off, [S1, S2, S3])
check("*** an offer to the bench rings the bench alone ***", got == [S1] and targeted)
got, _ = st.route(R2, {"kind": "ice", "purpose": "call", "session": "c-2"}, [S1, S2, S3])
check("...and the rest of that call (ice) follows it there, not to the other screens", got == [S1])
got, _ = st.route(R2, {"kind": "bye", "purpose": "call", "session": "c-2"}, [S1, S2, S3])
check("...the bye too; then the session is forgotten", got == [S1] and st.route(R2, {"kind": "ice", "session": "c-2"}, [S1, S2])[0] == [S1, S2])
got, targeted = st.route(R2, {**off, "session": "c-3", "toScreen": "gone-device"}, [S1, S2])
check("*** a target not online: nothing rings (the caller is told, app.py) ***", got == [] and targeted)
got, _ = st.route(("other", "room"), {"kind": "ice", "session": "c-2"}, [S1])
check("a session id is per room: another room's same session is not affected", got == [S1])
st.left(S1)
check("a screen gone: forgotten", st.listing([S1, S2]) == [{"id": "facility-1", "name": "Room 12"}])
small_st = ScreenTargets(max_targeted=5)
for i in range(30):
    small_st.route(R2, {"kind": "offer", "session": f"s-{i}", "toScreen": "bench-pi"}, [])
check("targeted sessions cannot grow without bound", len(small_st._target) <= 5)
check("the list is asked over plain HTTP, not the socket: a socket 'screens' message is dropped", parse_message({"type": "screens"}) is None)

section("which screens a Wi-Fi device drives (Mike, 2026-12-11)")
clock = [100.0]
dt = ScreenTargets(now=lambda: clock[0])
TV, TAB, TAB2, PHONE = object(), object(), object(), object()
dt.named(TV, "living-tv", "Living room"); dt.named(TAB, "tablet-01", "Tablet"); dt.named(TAB2, "tablet-01", "Tablet")
dt.named(PHONE, "phone-001", "Phone")
ALL = [TV, TAB, TAB2, PHONE]
check("a screen saying a person used it: only that, nothing else read", parse_message({"type": "active", "x": 1}) == {"type": "active"})
check("*** nobody has used any screen yet: every one hears it (today's behaviour, nothing goes quiet) ***", dt.for_device(ALL, None) == ALL)
dt.touched(TV); clock[0] = 105.0; dt.touched(TAB)
check("*** the default: the screen used last ***", dt.for_device(ALL, None) == [TAB, TAB2], "two tabs of the tablet are one screen")
clock[0] = 110.0; dt.touched(TV)
check("...and it follows the person to the next screen they use", dt.for_device(ALL, {"mode": "recent"}) == [TV])
check("all: every screen", dt.for_device(ALL, {"mode": "all"}) == ALL)
check("*** chosen: only the ones named (one, or some) ***", dt.for_device(ALL, {"mode": "chosen", "screens": ["phone-001"]}) == [PHONE]
      and dt.for_device(ALL, {"mode": "chosen", "screens": ["phone-001", "living-tv"]}) == [TV, PHONE])
check("chosen, none of them open: none (the device is told 0)", dt.for_device([TAB], {"mode": "chosen", "screens": ["living-tv"]}) == [])
check("a choice that does not read is the default", dt.for_device(ALL, {"mode": "nonsense"}) == [TV] and dt.for_device(ALL, "x") == [TV])
check("chosen with rubbish ids keeps only real ones", dt.for_device(ALL, {"mode": "chosen", "screens": ["no", 5, None, "tablet-01"]}) == [TAB, TAB2])
dt.left(TV)
check("the screen used last went away: the next most recent", dt.for_device([TAB, TAB2, PHONE], None) == [TAB, TAB2])
# (2026-12-27) left() must forget BOTH what a socket said it was and when it was last used: Python reuses id() for a new
# object, so a used-time left behind would make a brand-new screen count as "used last", and "recent" would send a
# Wi-Fi device's presses to it. Found by reading (a line of left() had landed after a return); nothing caught it.
check("*** a closed screen's name AND its last-used time are both forgotten (ids are reused) ***",
      dt.who(TV) is None and id(TV) not in dt._used, f"who={dt.who(TV)} used={id(TV) in dt._used}")

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
