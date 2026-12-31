"""Who may see a screen, drop-in calls, the guardian set, and a temporary permission on a call (Mike, 2026-10-12).

    py -3.13 test_screen_access.py

screen_access.py holds the rules; this proves each one alone, then through the real drive socket: seeing is refused
without "may see", the screen ASKS first by default and nobody answering means it does not start, the guardian set
changes the defaults and each permission is still changeable, a temporary permission ends with its call and after its
time, and an existing database keeps its grants - which do NOT turn into drop-in.
"""
import base64
import json
import os
import sys
import tempfile
import time

import screen_access as sa
from drive import Answerers, parse_message
from grants import may_drive
from screen_access import (ASK_CHOICES, ASK_DEFAULT_S, ASK_GRACE_S, LEND_CHOICES, LEND_DEFAULT_MIN, MAX_LEND_MIN,
                           YES_GRACE_S, SeeAccess, ask_seconds, entries_from, lend_minutes, name_for,
                           parse_lend, parse_see_answer, perms_for, see_decision)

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
    def __init__(self, t=1000.0):
        self.t = t

    def __call__(self):
        return self.t

    def advance(self, s):
        self.t += s


def row(*people, **extra):
    return {"screenPeople": list(people), **extra}


# ------------------------------------------------------------------------------------------- the row
section("the list on the person's row")
r = row({"account": "mike", "name": "Mike"}, {"account": "mike", "name": "dup"}, {"name": "no account"}, "junk",
        {"account": "ann", "name": "Ann\x07 ", "see": "yes", "dropIn": 1, "guardian": True})
e = entries_from(r)
check("one entry per account; malformed ones are ignored", set(e) == {"mike", "ann"}, str(e))
check("a name is cleaned (no control characters, trimmed)", e["ann"]["name"] == "Ann", repr(e["ann"]["name"]))
check("*** a switch that is not a real true/false is NOT trusted as yes ***",
      "see" not in e["ann"] and "dropIn" not in e["ann"] and e["ann"]["guardian"] is True, str(e["ann"]))
check("no row, or a row with no list: nobody", entries_from(None) == {} and entries_from({"x": 1}) == {})
check("the name the owner gave", name_for(r, "mike") == "Mike" and name_for(r, "zed") == "")

section("*** the defaults: empty to start, ask first on ***")
OWN = "pat"


def three(r_, who):
    q = perms_for(r_, who, OWN)
    return (q["drop_in"], q["intercom"], q["check_in"])


p = perms_for({}, "mike", OWN)
check("*** somebody not on the list may not see, and may not drop in ***", not p["see"] and not p["drop_in"], str(p))
p = perms_for(row({"account": "mike"}), "mike", OWN)
check("on the list with nothing ticked: still may not see (each permission is its own tick)", not p["see"], str(p))
p = perms_for(row({"account": "mike", "see": True}), "mike", OWN)
check("*** ticked 'may see': may see, and ASK FIRST is on by default ***", p["see"] and p["ask_first"], str(p))
p = perms_for(row({"account": "mike", "see": True, "seeAsk": False}), "mike", OWN)
check("'ask first' can be turned off for one person", p["see"] and not p["ask_first"], str(p))
p = perms_for(row({"account": "mike", "see": True}), "mike", None)
check("a person with no owner does not exist: nothing (no id oracle)", not p["see"] and not p["drop_in"])
p = perms_for({}, OWN, OWN)
check("*** the owner sees without asking, and has no Auto answer until it is ticked (Mike, 2026-12-29) ***",
      p["see"] and not p["ask_first"] and three({}, OWN) == (False,) * 3, str(p))
p = perms_for(row({"account": OWN, "seeAsk": True}), OWN, OWN)
check("...and the owner can switch ask first on, from the same list",
      not p["drop_in"] and p["see"] and p["ask_first"], str(p))

section("*** AUTO ANSWER is one permission, given to one named person at a time (Mike, 2026-12-29) ***")

p = perms_for(row({"account": "mike", "autoAnswer": True}), "mike", OWN)
check("*** ticked: calls that answer by themselves, the intercom, and the quiet check-in - and nothing else ***",
      p["drop_in"] and p["intercom"] and p["check_in"] and not p["see"] and not p["bring_others"], str(p))
check("...for that person only", three(row({"account": "mike", "autoAnswer": True}), "ann") == (False,) * 3)
check("*** set to no: none of them, for a guardian, for the owner, and over every older tick ***",
      three(row({"account": "mike", "guardian": True, "autoAnswer": False}), "mike") == (False,) * 3
      and three(row({"account": OWN, "autoAnswer": False}), OWN) == (False,) * 3
      and three({"intercomAllowed": [{"account": "mike"}], "screenPeople": [
          {"account": "mike", "dropIn": True, "intercom": True, "checkIn": True, "autoAnswer": False}]}, "mike") == (False,) * 3)
check("*** an older tick still means only what it said, until Auto answer is set ***",
      three(row({"account": "mike", "intercom": True}), "mike") == (False, True, False)
      and three(row({"account": "mike", "dropIn": True}), "mike") == (True, False, False)
      and three(row({"account": "mike", "checkIn": True}), "mike") == (False, False, True))
check("a value that is not a real true/false is never yes", three(row({"account": "mike", "autoAnswer": "yes"}), "mike") == (False,) * 3)

section("*** the guardian set: a bundle of the separate permissions, each still changeable ***")
p = perms_for(row({"account": "mike", "guardian": True}), "mike", OWN)
check("*** the guardian set gives see WITHOUT asking, and no Auto answer ***", p["guardian"] and p["see"] and not p["ask_first"]
      and three(row({"account": "mike", "guardian": True}), "mike") == (False,) * 3, str(p))
p = perms_for(row({"account": "mike", "guardian": True, "autoAnswer": True}), "mike", OWN)
check("*** ...and a guardian can be given it, by name ***", p["see"] and p["drop_in"], str(p))
p = perms_for(row({"account": "mike", "guardian": True, "seeAsk": True}), "mike", OWN)
check("...ask first can be turned back on for a guardian", p["see"] and p["ask_first"], str(p))
p = perms_for(row({"account": "mike", "guardian": True, "see": False}), "mike", OWN)
check("...and seeing can be turned off for a guardian", not p["see"] and p["call"], str(p))
p = perms_for(row({"account": "mike", "guardian": False, "dropIn": True}), "mike", OWN)
check("drop-in on its own, without the set (the bundle is not the only way in)", p["drop_in"] and not p["see"], str(p))
p = perms_for(row({"account": "mike", "guardian": True}), "ann", OWN)
check("one person's guardian set gives nobody else anything", not p["see"] and not p["drop_in"])

section("*** a call is only a call; bringing others in; the intercom (2026-10-13/14) ***")
from screen_access import may_bring_others, may_call, may_intercom, with_switches  # noqa: E402
check("*** may call: somebody holding a grant (drive or call-only) may call by default - an existing drive grant keeps "
      "calling ***", may_call({}, "mike", OWN, reach=True))
check("*** ...and with no grant at all, nobody calls, list or no list (no socket) ***",
      not may_call(row({"account": "mike", "guardian": True, "call": True}), "mike", OWN, reach=False))
check("*** 'May call' switched off: no ring, even with a drive grant ***",
      not may_call(row({"account": "mike", "call": False}), "mike", OWN, reach=True))
check("the owner calls their own screens (and can switch it off for themselves)",
      may_call({}, OWN, OWN, reach=False) and not may_call(row({"account": OWN, "call": False}), OWN, OWN, reach=False))
check("no owner: nobody calls", not may_call({}, "mike", None, reach=True))
check("*** may bring others into a call: off for an ordinary person, on for the owner and the guardian set ***",
      not may_bring_others({}, "mike", OWN) and may_bring_others({}, OWN, OWN)
      and may_bring_others(row({"account": "mike", "guardian": True}), "mike", OWN))
check("...each changeable: ticked for one person, unticked for a guardian",
      may_bring_others(row({"account": "mike", "bringOthers": True}), "mike", OWN)
      and not may_bring_others(row({"account": "mike", "guardian": True, "bringOthers": False}), "mike", OWN))
check("*** the intercom is its own permission: calling does not give it ***",
      may_call({}, "mike", OWN, reach=True) and not may_intercom({}, "mike", OWN, reach=True))
check("*** the intercom for the owner's own devices, or a guardian: only once Auto answer is ticked ***",
      not may_intercom({}, OWN, OWN, reach=False) and not may_intercom(row({"account": "mike", "guardian": True}), "mike", OWN, reach=True)
      and may_intercom(row({"account": OWN, "autoAnswer": True}), OWN, OWN, reach=False))
check("the intercom's older list still counts as ticked (nobody already approved loses it)",
      may_intercom({"intercomAllowed": [{"account": "mike", "name": "Mike"}]}, "mike", OWN, reach=True))
check("...an untick on this list wins over the older list",
      not may_intercom({"intercomAllowed": [{"account": "mike"}], "screenPeople": [{"account": "mike", "intercom": False}]},
                       "mike", OWN, reach=True))
check("...and on the list with no grant at all: no socket, no intercom",
      not may_intercom({"intercomAllowed": [{"account": "mike"}]}, "mike", OWN, reach=False))
check("the owner's own intercom can be switched off", not may_intercom(row({"account": OWN, "intercom": False}), OWN, OWN, reach=False))
nl = with_switches(row({"account": "ann", "name": "Ann", "see": False}), "ann", "x", see=True, seeAsk=False, junk=True)
check("'always' written: the person's switches set, nothing invented", nl == [{"account": "ann", "name": "Ann", "see": True,
                                                                                "seeAsk": False}], str(nl))
nl = with_switches({}, "bob@example.org", "", see=True, seeAsk="no")
check("...a person not on the list is added with a short name; a switch that is not true/false is not written",
      nl == [{"account": "bob@example.org", "name": "bob", "see": True}], str(nl))

section("the decision when somebody starts seeing")
check("not allowed -> refused", see_decision({}, "mike", OWN) == ("refuse", "not-allowed"))
check("*** on the list, ask first -> ASK ***", see_decision(row({"account": "mike", "see": True}), "mike", OWN) == ("ask", "ask"))
check("on the list, not asking -> admitted",
      see_decision(row({"account": "mike", "see": True, "seeAsk": False}), "mike", OWN) == ("admit", "list"))
check("a guardian -> admitted without asking", see_decision(row({"account": "mike", "guardian": True}), "mike", OWN)[0] == "admit")
check("the owner -> admitted", see_decision({}, OWN, OWN) == ("admit", "owner"))
check("said yes a moment ago (a reconnect) -> admitted, not asked again",
      see_decision(row({"account": "mike", "see": True}), "mike", OWN, recent_yes=True) == ("admit", "yes"))
check("a recent yes does NOT let in somebody who may not see",
      see_decision({}, "mike", OWN, recent_yes=True) == ("refuse", "not-allowed"))
check("*** a temporary permission on a call lets the caller see, list or no list ***",
      see_decision({}, "mike", OWN, lent=True) == ("admit", "lent"))
check("no owner -> refused, even with a lend", see_decision({}, "mike", None, lent=True)[0] == "refuse")

section("the timings: each a setting with a default")
check(f"the ask stays {ASK_DEFAULT_S} s by default; 15/30/60 are the choices",
      ask_seconds({}) == 30 and ASK_CHOICES == (15, 30, 60) and ask_seconds({"seeAskSeconds": 60}) == 60)
check("a choice that is not one of them, or not a number, is the default",
      ask_seconds({"seeAskSeconds": 45}) == 30 and ask_seconds({"seeAskSeconds": "60"}) == 30
      and ask_seconds({"seeAskSeconds": True}) == 30)
check(f"the temporary permission lasts {LEND_DEFAULT_MIN} min by default; 15/30/60/120 are the choices",
      lend_minutes({}) == 60 and LEND_CHOICES == (15, 30, 60, 120) and lend_minutes({"lendMinutes": 15}) == 15)
check("what the screen asks for wins when it is in range, never past the cap",
      lend_minutes({}, 5) == 5 and lend_minutes({}, MAX_LEND_MIN + 1) == 60 and lend_minutes({}, 0) == 60
      and lend_minutes({}, True) == 60)

section("the wire")
check("a see-answer: an ask id and a real yes/no, nothing else",
      parse_see_answer({"type": "see-answer", "ask": "0123456789ab", "yes": True, "x": 1})
      == {"type": "see-answer", "ask": "0123456789ab", "yes": True})
check("a see-answer with a bad id or a 'yes' that is not a boolean is dropped",
      parse_see_answer({"ask": "nope", "yes": True}) is None and parse_see_answer({"ask": "0123456789ab", "yes": 1}) is None)
check("drive.py's parse_message hands both new types here",
      parse_message({"type": "see-answer", "ask": "0123456789ab", "yes": False})["yes"] is False
      and parse_message({"type": "lend", "what": "see", "session": "s1", "on": True})["what"] == "see")
check("*** a lend never carries an account from the page (the server knows who called) ***",
      parse_lend({"type": "lend", "what": "see", "session": "s1", "on": True, "to": "mal", "minutes": 30})
      == {"type": "lend", "what": "see", "session": "s1", "on": True, "length": "time", "minutes": 30})
check("*** a lend of 'drive' is accepted since a call is only a call (2026-10-14) ***",
      parse_lend({"what": "drive", "session": "s1", "on": True}) == {"type": "lend", "what": "drive", "session": "s1",
                                                                     "on": True, "length": "call"})
check("a lend of anything else is dropped", parse_lend({"what": "own", "session": "s1", "on": True}) is None)
check("*** the lengths: until the call ends (also when nothing is said), a set time, always ***",
      parse_lend({"what": "see", "session": "s1", "on": True, "length": "call"})["length"] == "call"
      and parse_lend({"what": "see", "session": "s1", "on": True})["length"] == "call"
      and parse_lend({"what": "see", "session": "s1", "on": True, "length": 30}) == {
          "type": "lend", "what": "see", "session": "s1", "on": True, "length": "time", "minutes": 30}
      and parse_lend({"what": "see", "session": "s1", "on": True, "length": "always"})["length"] == "always")
check("a length nobody offers (too long, a word, a true) is dropped, not trusted as anything",
      parse_lend({"what": "see", "session": "s1", "on": True, "length": MAX_LEND_MIN + 1}) is None
      and parse_lend({"what": "see", "session": "s1", "on": True, "length": "forever"}) is None
      and parse_lend({"what": "see", "session": "s1", "on": True, "length": True}) is None)
check("a lend with a bad session or no on/off is dropped",
      parse_lend({"what": "see", "session": "bad session", "on": True}) is None
      and parse_lend({"what": "see", "session": "s1"}) is None)

section("the call's caller, as the server recorded it")
A = Answerers()
A.driver_signal(("pat", "R"), {"kind": "offer", "purpose": "call", "session": "s1"}, "mike")
check("an offer records who placed it", A.caller(("pat", "R"), "call", "s1") == "mike")
A.driver_signal(("pat", "R"), {"kind": "offer", "purpose": "call", "session": "s2"})
check("an older caller with no user: unknown, never guessed", A.caller(("pat", "R"), "call", "s2") is None)
check("no such call: None", A.caller(("pat", "R"), "call", "nope") is None)

# ------------------------------------------------------------------------------------------- the state
section("asking: the first answer decides, and nobody answering means it does not start")
clk = Clock()
S = SeeAccess(now=clk, wall=lambda: 5_000_000.0)
ROOM, OTHER = ("pat", "R"), ("quinn", "G")
D, s1, s2 = object(), object(), object()
aid, out = S.open_ask(D, ROOM, "mike", "Mike", 30, [s1, s2])
check("the question goes to every screen of the person, with the name and the seconds",
      [(c, m["type"], m["name"], m["seconds"]) for c, m in out[:2]] == [(s1, "see-ask", "Mike", 30), (s2, "see-ask", "Mike", 30)], str(out))
check("the one asking is told it is waiting", out[-1] == (D, {"type": "follow-state", "state": "asking", "seconds": 30}))
check("it is asking", S.asking(D) and len(S.pending_for(ROOM)) == 1 and S.pending_for(OTHER) == [])
conn, out = S.answer(OTHER, aid, True, [])
check("*** an answer from ANOTHER person's screen does nothing ***", conn is None and out == [] and S.asking(D))
conn, out = S.answer(ROOM, aid, True, [s1, s2])
check("*** a yes lets them in, and every screen is told the question is gone ***",
      conn is D and {c for c, m in out if m["type"] == "see-ask-ended"} == {s1, s2})
conn, out = S.answer(ROOM, aid, False, [s1, s2])
check("a second answer to the same question does nothing (the first decided)", conn is None and out == [])
check("a yes is remembered while they see", S.recent_yes(ROOM, "mike"))
S.seeing(D, ROOM, "mike", "Mike", "yes")
check("who is seeing, by name, for 'Sharing your screen with ...'", S.names(ROOM, [D]) == ["Mike"] and S.names(OTHER, [D]) == [])
S.stopped(D)
check("stopping keeps the yes a little longer, for a reconnect", S.recent_yes(ROOM, "mike"))
clk.advance(YES_GRACE_S + 1)
check(f"*** ...and after {YES_GRACE_S} s it is asked again ***", not S.recent_yes(ROOM, "mike"))

aid, _ = S.open_ask(D, ROOM, "ann", "Ann", 30, [s1])
_, out = S.answer(ROOM, aid, False, [s1])
check("a no: the one asking is told 'declined'", (D, {"type": "follow-state", "state": "refused", "reason": "declined"}) in out)

aid, _ = S.open_ask(D, ROOM, "ann", "Ann", 30, [s1])
clk.advance(30)
out, _ = S.sweep(lambda room: [s1])
check("not before the screen's own time has passed (the server waits a few seconds longer)", out == [] and S.asking(D))
clk.advance(ASK_GRACE_S)
out, _ = S.sweep(lambda room: [s1])
check("*** NOBODY ANSWERED: the question goes from the screen by itself, and the seeing does not start ***",
      (s1, {"type": "see-ask-ended", "ask": aid}) in out
      and (D, {"type": "follow-state", "state": "refused", "reason": "unanswered"}) in out and not S.asking(D), str(out))

aid, _ = S.open_ask(D, ROOM, "ann", "Ann", 30, [s1])
out = S.withdraw(D, lambda room: [s1])
check("the one asking gives up (closes): the question goes from the screens", out == [(s1, {"type": "see-ask-ended", "ask": aid})])

section("*** a temporary permission: ends with the call, and after its time ***")
st = S.lend(ROOM, "c1", "mike", s1, 60)
check("lent: the caller may see", S.lent(ROOM, "mike") and not S.lent(ROOM, "ann") and not S.lent(OTHER, "mike"))
check("the screen is told until when (its clock, ms)", st["on"] and st["until"] == 5_000_000 + 3_600_000 and st["minutes"] == 60, str(st))
S.seeing(D, ROOM, "mike", "Mike", "lent")
check("the ones seeing only because of it are known", S.lent_followers(ROOM, "mike", [D]) == [D])
check("*** the call ends: the lend goes ***", S.end_lend(ROOM, "c1") == [(ROOM, "mike")] and not S.lent(ROOM, "mike"))
S.stopped(D)
S.lend(ROOM, "c2", "mike", s1, 15)
check("next due: the lend's time", abs(S.next_due() - 15 * 60) < 0.01, str(S.next_due()))
clk.advance(15 * 60)
out, gone = S.sweep(lambda room: [s1])
check("*** after its time it ends by itself, and the screen is told ***", gone == [(ROOM, "mike")] and
      (s1, {"type": "lend-state", "what": "see", "session": "c2", "on": False, "reason": "time"}) in out)
S.lend(ROOM, "c3", "mike", s1, 60)
check("the screen that lent it closes: the lend goes with it", S.screen_left(s1) == [(ROOM, "mike")] and not S.lent(ROOM, "mike"))
check("nothing left over", len(S) == 0 and S.next_due() is None, str(len(S)))
st = S.lend(ROOM, "c4", "mike", s1, 30, what="drive", length="time")
check("*** 'drive' is lent on its own: the caller may press, and still may not see ***",
      S.lent(ROOM, "mike", "drive") and not S.lent(ROOM, "mike") and st["what"] == "drive" and st["length"] == "time")
S.lend(ROOM, "c4", "mike", s1, 240)
check("both at once, each its own", S.lent(ROOM, "mike", "drive") and S.lent(ROOM, "mike", "see"))
S.end_lend(ROOM, "c4", "see")
check("taking back one leaves the other", S.lent(ROOM, "mike", "drive") and not S.lent(ROOM, "mike", "see"))
check("*** the call ends: EVERY length ends with it, a set time too ***", S.end_lend(ROOM, "c4") == [(ROOM, "mike")]
      and not S.lent(ROOM, "mike", "drive") and len(S) == 0)

# ------------------------------------------------------------------------------------------- the real socket
section("*** the real socket, end to end ***")
tmp = tempfile.mkdtemp(prefix="nimrod_see_")
DB = os.path.join(tmp, "see_test.db")
os.environ["NIMROD_DB"] = DB
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
from itsdangerous import TimestampSigner  # noqa: E402
import app as appmod  # noqa: E402
from starlette.websockets import WebSocketDisconnect  # noqa: E402

c = TestClient(appmod.app)
clk = Clock(time.monotonic())
appmod._see.now = clk


def H_(u):
    return {"X-Dev-User": u}


def J(o):
    return json.dumps(o)


robin = c.post("/api/people", json={"name": "Robin"}, headers=H_("pat")).json()["id"]
for who in ("mike", "ann"):
    appmod.store.create_link("pat", who, "pat")        # a grant is for somebody connected (row 2.914)
    c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": who}, headers=H_("pat"))
version = [0]


def set_row(data):
    r_ = c.put(f"/api/people/{robin}/state/input-bindings", headers=H_("pat"),
               json={"data": data, "base_version": version[0]})
    version[0] = r_.json().get("version", version[0] + 1)
    return r_


def ws_for(u, role, follow=False):
    t = c.post(f"/api/drive/ticket/{robin}", headers=H_(u)).json()["ticket"]
    return c.websocket_connect(f"/api/drive/{robin}?t={t}&role={role}" + ("&follow=1" if follow else ""))


def drain(ws, n=0):
    ws.send_text(J({"type": "ping", "n": n}))
    got = []
    for _ in range(200):
        m = ws.receive_json()
        if m.get("type") == "pong" and m.get("n") == n:
            return got
        got.append(m)
    return got


def of(msgs, t):
    return [m for m in msgs if m.get("type") == t]


def last_presence(msgs):
    ps = of(msgs, "presence")
    return ps[-1] if ps else None


with ws_for("pat", "screen") as P:
    drain(P)
    with ws_for("mike", "driver", follow=True) as M:
        got = drain(M)
        fs = of(got, "follow-state")
        check("*** following WITHOUT 'may see' is refused (the list starts empty) ***",
              fs and fs[-1]["state"] == "refused" and fs[-1]["reason"] == "not-allowed", str(got))
        got = drain(P)
        pr = last_presence(got)
        check("*** the screen never counts somebody refused as helping, and there is no question on it ***",
              pr and pr["drivers"] == 0 and pr["followers"] == 0 and not of(got, "see-ask"), str(got))
        M.send_text(J({"type": "verb", "verb": "next"}))
        drain(M)
        check("...and a refused watch-only socket presses nothing", not of(drain(P), "verb"))

    with ws_for("pat", "driver", follow=True) as O:
        drain(O)
        got = drain(P)
        pr = last_presence(got)
        check("the owner sees without being asked", pr and pr["followers"] == 1 and not of(got, "see-ask"), str(got))
        check("...and with no name known, `watchers` is empty (the screen says 'someone')", pr and pr["watchers"] == [], str(pr))
    drain(P)

    set_row({"screenPeople": [{"account": "mike", "name": "Mike", "see": True},
                              {"account": "ann", "name": "Ann", "see": True}]})
    with ws_for("mike", "driver", follow=True) as M:
        got_m = drain(M)
        got = drain(P)
        asks = of(got, "see-ask")
        check("*** on the list: the screen ASKS FIRST (by default), naming who asks ***",
              len(asks) == 1 and asks[0]["name"] == "Mike" and asks[0]["seconds"] == 30, str(got))
        check("the one asking is told it is waiting", of(got_m, "follow-state")[-1]["state"] == "asking", str(got_m))
        check("while it waits it is not seeing and not helping", last_presence(got) and last_presence(got)["drivers"] == 0
              and last_presence(got)["followers"] == 0, str(got))
        with ws_for("pat", "screen") as P2:
            got2 = drain(P2)
            check("a screen that joins mid-ask is shown the question too", of(got2, "see-ask") and
                  of(got2, "see-ask")[0]["ask"] == asks[0]["ask"], str(got2))
            P.send_text(J({"type": "see-answer", "ask": asks[0]["ask"], "yes": True}))
            drain(P)
            got_m = drain(M)
            check("*** a yes on the screen: they see now ***", of(got_m, "follow-state")[-1]["state"] == "on", str(got_m))
            got = drain(P2)
            check("the other screen is told the question is gone", of(got, "see-ask-ended"), str(got))
            pr = last_presence(got)
            check("*** 'Sharing your screen with Mike': the screens get the name ***",
                  pr and pr["followers"] == 1 and pr["watchers"] == ["Mike"], str(pr))
        got = drain(P)
    check("the yes outlasts the socket a moment (a reconnect is not asked again)",
          appmod._see.recent_yes((appmod._person_owner(robin), robin), "mike"))
    with ws_for("mike", "driver", follow=True) as M:
        got_m = drain(M)
        check("...reconnecting straight away: no second question", of(got_m, "follow-state")[-1]["state"] == "on"
              and not of(drain(P), "see-ask"), str(got_m))
    drain(P)

    with ws_for("ann", "driver", follow=True) as A_:
        drain(A_)
        asks = of(drain(P), "see-ask")
        P.send_text(J({"type": "see-answer", "ask": asks[0]["ask"], "yes": False}))
        drain(P)
        fs = of(drain(A_), "follow-state")
        check("*** 'Not now' on the screen: refused, declined ***", fs[-1] == {"type": "follow-state", "state": "refused",
              "reason": "declined"}, str(fs))
    drain(P)

    with ws_for("ann", "driver", follow=True) as A_:
        drain(A_)
        asks = of(drain(P), "see-ask")
        check("(setup) asked again on a new socket", len(asks) == 1)
        clk.advance(ASK_DEFAULT_S + ASK_GRACE_S + 1)
        got_a = drain(A_)
        fs = of(got_a, "follow-state")
        check("*** NOBODY ANSWERED: the seeing does not start ***", fs and fs[-1]["reason"] == "unanswered", str(got_a))
        got = drain(P)
        check("*** ...and the question went from the screen by itself (never a blocked screen) ***",
              of(got, "see-ask-ended") and of(got, "see-ask-ended")[0]["ask"] == asks[0]["ask"], str(got))
    drain(P)

    set_row({"screenPeople": [{"account": "ann", "name": "Ann", "guardian": True}]})
    with ws_for("ann", "driver", follow=True) as A_:
        got_a = drain(A_)
        got = drain(P)
        check("*** the guardian set: sees without asking, and the screen still SAYS so ***",
              of(got_a, "follow-state")[-1]["state"] == "on" and not of(got, "see-ask")
              and last_presence(got)["watchers"] == ["Ann"], str(got))
    drain(P)
    set_row({"screenPeople": [{"account": "ann", "name": "Ann", "guardian": True, "seeAsk": True}]})
    with ws_for("ann", "driver", follow=True) as A_:
        drain(A_)
        check("a guardian with 'ask first' turned back on is asked", of(drain(P), "see-ask"))
    drain(P)
    set_row({"screenPeople": [{"account": "ann", "name": "Ann", "guardian": True, "see": False}]})
    with ws_for("ann", "driver", follow=True) as A_:
        fs = of(drain(A_), "follow-state")
        check("a guardian with seeing turned off is refused", fs[-1]["reason"] == "not-allowed", str(fs))
    drain(P)

    section("*** a temporary permission during a call ***")
    set_row({"screenPeople": []})
    with ws_for("mike", "driver") as CALL, ws_for("pat", "screen") as P2:
        drain(CALL)
        drain(P2)
        drain(P)
        CALL.send_text(J({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "purpose": "call", "session": "c1"}}))
        drain(CALL)
        drain(P)
        drain(P2)
        P2.send_text(J({"type": "lend", "what": "see", "session": "c1", "on": True}))
        ls = of(drain(P2), "lend-state")
        check("a screen that did NOT answer the call cannot lend anything on it",
              ls and ls[-1]["on"] is False and ls[-1]["reason"] == "not-this-call", str(ls))
        P.send_text(J({"type": "claim", "purpose": "call", "session": "c1"}))
        drain(P)
        with ws_for("mike", "driver", follow=True) as F:
            fs = of(drain(F), "follow-state")
            check("(before the lend) the caller is not on the list: refused", fs[-1]["reason"] == "not-allowed", str(fs))
        drain(P)
        P.send_text(J({"type": "lend", "what": "see", "session": "c1", "on": True}))
        ls = of(drain(P), "lend-state")
        check("*** the screen that answered lends 'see this screen' to the caller, UNTIL THE CALL ENDS by default "
              "(its only clock the 4-hour backstop) ***",
              ls and ls[-1]["on"] is True and ls[-1]["length"] == "call" and ls[-1]["minutes"] == MAX_LEND_MIN, str(ls))
        with ws_for("mike", "driver", follow=True) as F:
            fs = of(drain(F), "follow-state")
            check("*** the caller may see now, list or no list ***", fs[-1]["state"] == "on" and fs[-1]["via"] == "lent", str(fs))
            drain(P)
            with ws_for("ann", "driver", follow=True) as A_:
                fs = of(drain(A_), "follow-state")
                check("...and only the caller: somebody else still may not", fs[-1]["reason"] == "not-allowed", str(fs))
            drain(P)
            CALL.send_text(J({"type": "signal", "signal": {"kind": "bye", "purpose": "call", "session": "c1"}}))
            drain(CALL)
            fs = of(drain(F), "follow-state")
            check("*** THE CALL ENDS: so does the seeing ***", fs and fs[-1] == {"type": "follow-state", "state": "refused",
                  "reason": "ended"}, str(fs))
            pr = last_presence(drain(P))
            check("...and the screen stops saying it is shared", pr and pr["followers"] == 0, str(pr))
        drain(P)
        drain(P2)
        CALL.send_text(J({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "purpose": "call", "session": "c2"}}))
        drain(CALL)
        drain(P2)
        P.send_text(J({"type": "claim", "purpose": "call", "session": "c2"}))
        drain(P)
        P.send_text(J({"type": "lend", "what": "see", "session": "c2", "on": True, "minutes": 15}))
        ls = of(drain(P), "lend-state")
        check("a shorter time can be asked for", ls and ls[-1]["minutes"] == 15, str(ls))
        with ws_for("mike", "driver", follow=True) as F:
            drain(F)
            drain(P)
            clk.advance(15 * 60 + 1)
            fs = of(drain(F), "follow-state")
            check("*** AFTER ITS TIME the temporary permission ends by itself, call or no call ***",
                  fs and fs[-1]["reason"] == "ended", str(fs))
            ls = of(drain(P), "lend-state")
            check("...and the screen is told", ls and ls[-1]["on"] is False and ls[-1]["reason"] == "time", str(ls))
        drain(P)
        P.send_text(J({"type": "lend", "what": "see", "session": "c2", "on": False}))
        check("taking it back is answered", of(drain(P), "lend-state")[-1]["on"] is False)

    section("*** a call is only a call (Mike, 2026-10-14): a call-only grant, through the real socket ***")

    def get_row():
        g_ = c.get(f"/api/people/{robin}/state/input-bindings", headers=H_("pat")).json()
        version[0] = g_.get("version", version[0])
        return g_.get("data") or {}

    get_row()
    set_row({"screenPeople": []})
    appmod.store.create_link("pat", "carl", "pat")        # a grant is for somebody connected (row 2.914)
    r_ = c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": "carl", "role": "caller", "days": 0},
                headers=H_("pat"))
    check("the owner gives a CALL-ONLY grant (role 'caller'), kept as itself", r_.status_code == 200
          and r_.json()["role"] == "caller", r_.text)
    tk = c.post(f"/api/drive/ticket/{robin}", headers=H_("carl"))
    check("*** a call-only login gets a socket ticket, and is told it does not drive ***",
          tk.status_code == 200 and tk.json()["drive"] is False, tk.text)
    sh = c.get("/api/drive/shared", headers=H_("carl")).json()["people"]
    check("...and finds Robin in their list, marked call-only", sh and sh[0]["role"] == "caller" and sh[0]["drive"] is False,
          str(sh))
    t_ = c.post(f"/api/drive/ticket/{robin}", headers=H_("carl")).json()["ticket"]
    try:
        with c.websocket_connect(f"/api/drive/{robin}?t={t_}&role=screen") as bad:
            bad.receive_json()
        check("*** a call-only login cannot open a SCREEN socket ***", False, "opened")
    except Exception:
        check("*** a call-only login cannot open a SCREEN socket (closed before it opened) ***", True)
    drain(P)
    with ws_for("carl", "driver") as CARL:
        drain(CARL)
        pr = last_presence(drain(P))
        check("*** a call-only socket is NOT counted as helping ***", pr and pr["drivers"] == 0, str(pr))
        CARL.send_text(J({"type": "verb", "verb": "next"}))
        drain(CARL)
        check("*** ...and its verbs never reach the screen ***", not of(drain(P), "verb"))
        CARL.send_text(J({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "purpose": "call", "session": "k1"}}))
        drain(CARL)
        sigs = of(drain(P), "signal")
        check("*** ...but it may CALL: the ring reaches the screen, stamped by the server (not the owner) ***",
              sigs and sigs[-1]["signal"]["by"] == "carl" and sigs[-1]["signal"]["byOwner"] is False, str(sigs))
        P.send_text(J({"type": "claim", "purpose": "call", "session": "k1"}))
        drain(P)
        P.send_text(J({"type": "lend", "what": "drive", "session": "k1", "on": True}))
        got = drain(P)
        ls = of(got, "lend-state")
        check("*** the screen that answered lends 'drive' until the call ends ***",
              ls and ls[-1]["on"] and ls[-1]["what"] == "drive" and ls[-1]["length"] == "call", str(ls))
        pr = last_presence(got)
        CARL.send_text(J({"type": "verb", "verb": "next"}))
        drain(CARL)
        vs = of(drain(P), "verb")
        check("*** with 'drive' lent, the caller's press reaches the screen ***", vs and vs[-1]["verb"] == "next", str(vs))
        check("...and the screen now counts them as helping", pr and pr["drivers"] == 1, str(pr))
        CARL.send_text(J({"type": "signal", "signal": {"kind": "bye", "purpose": "call", "session": "k1"}}))
        drain(CARL)
        drain(P)
        CARL.send_text(J({"type": "verb", "verb": "next"}))
        drain(CARL)
        check("*** the call ends: so does the lent drive - presses stop ***", not of(drain(P), "verb"))
        set_row({"screenPeople": [{"account": "carl", "name": "Carl", "call": False}]})
        CARL.send_text(J({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "purpose": "call", "session": "k2"}}))
        got_c = drain(CARL)
        byes = [m for m in of(got_c, "signal") if m["signal"].get("kind") == "bye"]
        check("*** 'May call' switched off: the SERVER refuses the ring, telling the caller 'not-allowed' ***",
              byes and byes[-1]["signal"]["reason"] == "not-allowed" and byes[-1]["signal"]["session"] == "k2", str(got_c))
        check("...and nothing rang on the screen", not of(drain(P), "signal"))
        CARL.send_text(J({"type": "group", "op": "knock"}))
        rf = [m for m in drain(CARL) if m.get("type") == "group" and m.get("op") == "refused"]
        check("...a knock needs 'May call' too", rf and rf[-1]["reason"] == "not-allowed", str(rf))
        CARL.send_text(J({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "purpose": "intercom",
                                                       "session": "ic-0123456789abcdef"}}))
        got_c = drain(CARL)
        byes = [m for m in of(got_c, "signal") if m["signal"].get("kind") == "bye"]
        check("*** the intercom is its own permission: refused 'not-approved' by the SERVER, nothing reaches the screen ***",
              byes and byes[-1]["signal"]["reason"] == "not-approved" and not of(drain(P), "signal"), str(got_c))
    drain(P)
    with ws_for("pat", "driver") as OWNP:
        drain(OWNP)
        OWNP.send_text(J({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "purpose": "intercom",
                                                       "session": "ic-00000000000000a9", "byMayCall": False}}))
        drain(OWNP)
        sigs = of(drain(P), "signal")
        check("*** no Auto answer, but may call: the offer reaches the screen, which rings (client/intercom.js decides) ***",
              sigs and sigs[-1]["signal"]["session"] == "ic-00000000000000a9", str(sigs))
        check("*** ...with the server's own word that they may call (byMayCall), whatever the page wrote ***",
              sigs and sigs[-1]["signal"].get("byMayCall") is True, str(sigs))
        OWNP.send_text(J({"type": "signal", "signal": {"kind": "bye", "purpose": "intercom", "session": "ic-00000000000000a9"}}))
        drain(OWNP)
        drain(P)
        set_row({"screenPeople": [{"account": "pat", "name": "You", "autoAnswer": True}]})
        OWNP.send_text(J({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "purpose": "intercom",
                                                       "session": "ic-00000000000000aa"}}))
        drain(OWNP)
        sigs = of(drain(P), "signal")
        check("*** ticked, the owner's own device may announce on the intercom, and the screen is told it is the owner ***",
              sigs and sigs[-1]["signal"]["purpose"] == "intercom" and sigs[-1]["signal"]["byOwner"] is True
              and "byName" in sigs[-1]["signal"], str(sigs))
        OWNP.send_text(J({"type": "signal", "signal": {"kind": "bye", "purpose": "intercom", "session": "ic-00000000000000aa"}}))
        drain(OWNP)
    drain(P)
    set_row({"screenPeople": [{"account": "carl", "name": "Carl", "autoAnswer": True, "call": False}]})
    with ws_for("carl", "driver") as CARL:
        drain(CARL)
        CARL.send_text(J({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "purpose": "intercom",
                                                       "session": "ic-00000000000000ab", "byMayCall": True}}))
        drain(CARL)
        sigs = of(drain(P), "signal")
        check("*** Auto answer but not 'May call': relayed, and a page claiming byMayCall is overruled ***",
              sigs and sigs[-1]["signal"]["session"] == "ic-00000000000000ab" and sigs[-1]["signal"].get("byMayCall") is False, str(sigs))
        CARL.send_text(J({"type": "signal", "signal": {"kind": "bye", "purpose": "intercom", "session": "ic-00000000000000ab"}}))
        drain(CARL)
    drain(P)

    section("*** nobody is given lasting access on a call, a guardian included (Mike, 2026-12-29) ***")
    set_row({"screenPeople": [{"account": "ann", "name": "Ann", "guardian": True, "see": False}]})
    with ws_for("ann", "driver") as ANN, ws_for("mike", "driver") as MK:
        drain(ANN)
        drain(MK)
        MK.send_text(J({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "purpose": "call", "session": "m1"}}))
        drain(MK)
        drain(P)
        P.send_text(J({"type": "claim", "purpose": "call", "session": "m1"}))
        drain(P)
        P.send_text(J({"type": "lend", "what": "see", "session": "m1", "on": True, "length": "always"}))
        ls = of(drain(P), "lend-state")
        check("*** 'always' for somebody WITHOUT the guardian set is refused (given on the Remote page instead) ***",
              ls and ls[-1]["on"] is False and ls[-1]["reason"] == "not-on-a-call", str(ls))
        ANN.send_text(J({"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "purpose": "call", "session": "a1"}}))
        drain(ANN)
        drain(P)
        P.send_text(J({"type": "claim", "purpose": "call", "session": "a1"}))
        drain(P)
        P.send_text(J({"type": "lend", "what": "see", "session": "a1", "on": True, "length": "always"}))
        gl = lambda: [g for g in c.get(f"/api/people/{robin}/drive-grants", headers=H_("pat")).json()["grants"]
                      if g["subject_id"] == "ann"]
        entry = lambda: next((e for e in get_row().get("screenPeople", []) if e.get("account") == "ann"), {})
        P_grants = gl()
        ls = of(drain(P), "lend-state")
        check("*** 'always' to a guardian on the call: refused too ***",
              ls and ls[-1]["on"] is False and ls[-1]["reason"] == "not-on-a-call", str(ls))
        P.send_text(J({"type": "lend", "what": "drive", "session": "a1", "on": True, "length": "always"}))
        ls = of(drain(P), "lend-state")
        check("*** ...and for control: no grant made, their line on the list as it was ***",
              ls and ls[-1]["on"] is False and gl() == P_grants and entry().get("see") is False, f"{ls} {gl()} {entry()}")
        P.send_text(J({"type": "lend", "what": "see", "session": "a1", "on": True, "length": "call"}))
        ls = of(drain(P), "lend-state")
        check("until the call ends still works", ls and ls[-1]["on"] is True and ls[-1]["length"] == "call", str(ls))
        set_row({"screenPeople": [{"account": "ann", "name": "Ann", "guardian": True, "see": True}]})
        P.send_text(J({"type": "lend", "what": "see", "session": "a1", "on": False, "length": "always"}))
        drain(P)
        check("*** a page from before can still TAKE BACK what a call once gave: see off, on the list ***",
              entry().get("see") is False, str(entry()))
        P.send_text(J({"type": "lend", "what": "drive", "session": "a1", "on": False, "length": "always"}))
        drain(P)
        check("*** ...and their drive grant on this person goes ***", P_grants and not gl(), f"{P_grants} {gl()}")
        ANN.send_text(J({"type": "signal", "signal": {"kind": "bye", "purpose": "call", "session": "a1"}}))
        MK.send_text(J({"type": "signal", "signal": {"kind": "bye", "purpose": "call", "session": "m1"}}))
        drain(ANN)
        drain(MK)
    drain(P)
    get_row()

    section("the outer wall is still a grant")
    set_row({"screenPeople": [{"account": "mike", "name": "Mike", "guardian": True}]})
    gid = next(g["id"] for g in c.get(f"/api/people/{robin}/drive-grants", headers=H_("pat")).json()["grants"]
               if g["subject_id"] == "mike")
    c.delete(f"/api/people/{robin}/drive-grants/{gid}", headers=H_("pat"))
    check("*** on the list as a guardian but with no drive grant: no socket at all ***",
          c.post(f"/api/drive/ticket/{robin}", headers=H_("mike")).status_code == 403)

section("who may use a person's screens is changed by somebody signed in, not from a screen in a room")
cookie_of = lambda u: TimestampSigner(os.environ.get("SESSION_SECRET", "dev-only-insecure-change-me")).sign(  # noqa: E731
    base64.b64encode(json.dumps({"user": u}).encode())).decode()
appmod.store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_pat_room', 'pat', 'Room', '2026-01-01T00:00:00+00:00')")
appmod.store._conn.commit()
ROOM = {"X-Device-Key": "nk_test_pat_room"}
grants_url = f"/api/people/{robin}/drive-grants"
held = lambda: sorted((g["id"], g["subject_id"]) for g in c.get(grants_url, headers=H_("pat")).json()["grants"])  # noqa: E731
for who in ("zed", "sam"):
    appmod.store.create_link("pat", who, "pat")        # a grant is for somebody connected (row 2.914)
kept = c.post(grants_url, json={"subject_id": "zed"}, headers=H_("pat")).json()["id"]
before = held()
r = c.post(grants_url, json={"subject_id": "sam", "days": 0}, headers=ROOM)
check("*** a screen's own key cannot give anybody access, and is told why ***", r.status_code == 403 and "phone or computer" in r.json()["detail"], r.text)
r = c.delete(f"{grants_url}/{kept}", headers=ROOM)
check("*** ...nor take it away; the list is as it was ***", r.status_code == 403 and held() == before and len(before) > 0, f"{r.text} {before} {held()}")
own = TestClient(appmod.app)          # the owner's computer: signed in, and still holding a screen's key from showing a screen page
own.cookies.set("session", cookie_of("pat"))
r = own.post(grants_url, json={"subject_id": "sam"}, headers=ROOM)
check("*** signed in on a computer that holds a screen's key: giving works ***", r.status_code == 200, r.text)
check("*** ...and so does taking it away ***", own.delete(f"{grants_url}/{r.json()['id']}", headers=ROOM).status_code == 200 and held() == before)
theirs = TestClient(appmod.app)
theirs.cookies.set("session", cookie_of("sam"))
row_url = f"/api/people/{robin}/state/input-bindings"
row0 = c.get(row_url, headers=H_("pat")).json()
put_as = lambda who, data, v, **kw: who.put(row_url, json={"data": data, "base_version": v}, **kw)  # noqa: E731
mal = [{"account": "mal", "name": "Mal", "guardian": True}]
for field in ("screenPeople", "intercomAllowed"):
    r = put_as(c, {**row0["data"], field: mal}, row0["version"], headers=ROOM)
    check(f"*** a screen's own key cannot change who is on `{field}` ***",
          r.status_code == 403 and c.get(row_url, headers=H_("pat")).json()["data"] == row0["data"], r.text)
r = put_as(c, {**row0["data"], "roomTest": 1}, row0["version"], headers=ROOM)
check("*** ...and still saves its other settings on that row ***", r.status_code == 200, r.text)
r = put_as(c, {**row0["data"], "screenPeople": mal}, row0["version"], headers=ROOM)
check("an out of date copy from a screen is a conflict, as before, and changes nothing", r.status_code == 409, r.text)
now_ = c.get(row_url, headers=H_("pat")).json()
r = put_as(own, {**now_["data"], "screenPeople": mal}, now_["version"], headers=ROOM)
check("*** the owner signed in, on a computer that holds a screen's key: it works ***", r.status_code == 200, r.text)
# The same check on every way to this row, and for each list on it: the person's own address, and the older one for the
# login's first person (pat's "Me"), which older pages may still use.
first = c.get("/api/people", headers=H_("pat")).json()["people"][0]["id"]
old_url, first_url = "/api/user-state/input-bindings", f"/api/people/{first}/state/input-bindings"
v = c.get(first_url, headers=H_("pat")).json()["version"]
c.put(first_url, json={"data": {"screenPeople": [{"account": "zed", "name": "Zed"}], "theme": "warm"}, "base_version": v}, headers=H_("pat"))
for name, url in (("the person's address", first_url), ("the older address", old_url)):
    is_ = lambda: c.get(first_url, headers=H_("pat")).json()  # noqa: E731
    row1 = is_()
    save = lambda who, data, v, **kw: who.put(url, json={"data": data, "base_version": v}, **kw)  # noqa: E731
    for field, val in (("screenPeople", mal), ("intercomAllowed", mal), ("noteWriters", ["mal"])):
        r = save(c, {**row1["data"], field: val}, row1["version"], headers=ROOM)
        check(f"*** {name}: a screen's own key cannot change `{field}`, and is told why ***",
              r.status_code == 403 and "phone or computer" in r.json()["detail"] and is_() == row1, r.text)
    r = save(c, {"theme": "warm"}, row1["version"], headers=ROOM)
    check(f"*** {name}: nor leave a list out, which would empty it ***", r.status_code == 403 and is_() == row1, r.text)
    r = save(c, {**row1["data"], "theme": "cool", "output-routing": {"a": 1}}, row1["version"], headers=ROOM)
    check(f"*** {name}: a screen still saves its other settings ***", r.status_code == 200 and is_()["data"]["theme"] == "cool", r.text)
    row1 = is_()
    r = save(c, {**row1["data"], "screenPeople": mal}, row1["version"] - 1, headers=ROOM)
    check(f"{name}: an out of date copy is a conflict that hands back the current row",
          r.status_code == 409 and r.json()["data"] == row1["data"] and r.json()["version"] == row1["version"] and is_() == row1, r.text)
    # Another save landing between the check and the write: the version checked is the version written over.
    real_put = appmod.store.put_state
    def meanwhile(acct, scope, key, data, base, _v=row1["version"], _d=row1["data"]):  # noqa: E306
        real_put(acct, scope, key, _d, _v)
        return real_put(acct, scope, key, data, base)
    appmod.store.put_state = meanwhile
    try:
        r = save(c, {**row1["data"], "screenPeople": mal}, row1["version"] + 1, headers=ROOM)
    finally:
        appmod.store.put_state = real_put
    check(f"*** {name}: a version that is not there yet is a conflict too, whatever is saved meanwhile ***",
          r.status_code == 409 and is_()["data"] == row1["data"], r.text)
    row1 = is_()
    r = save(own, {**row1["data"], "noteWriters": ["sam"]}, row1["version"], headers=ROOM)
    check(f"{name}: the owner signed in, on a computer that holds a screen's key: it works", r.status_code == 200 and is_()["data"]["noteWriters"] == ["sam"], r.text)
    r = save(theirs, {**is_()["data"], "noteWriters": []}, is_()["version"], headers=ROOM)
    check(f"{name}: somebody else's sign-in on that screen does not count", r.status_code == 403, r.text)
    r = save(c, {**is_()["data"], "noteWriters": []}, is_()["version"], headers=H_("pat"))
    check(f"{name}: the owner's own phone, with no screen's key: it works", r.status_code == 200, r.text)
r = c.put("/api/user-state/plain-row", json={"data": {"a": 1}, "base_version": 0}, headers=ROOM)
check("the older address: a screen saves any other row as before", r.status_code == 200, r.text)
r = c.put(f"/api/profiles/_user_{first}/state/input-bindings", json={"data": {"screenPeople": mal}, "base_version": 0}, headers=ROOM)
check("the row is not reached as if it were a dashboard's", r.status_code == 404, r.text)

names = lambda: [p["name"] for p in c.get("/api/people", headers=H_("pat")).json()["people"]]  # noqa: E731
n0 = names()
r = c.post("/api/people", json={"name": "Added"}, headers=ROOM)
check("*** adding a person: not from a screen's own key, as renaming and removing already were not ***",
      r.status_code == 403 and "phone or computer" in r.json()["detail"] and names() == n0, r.text)
check("...and it works signed in on a computer that holds a screen's key",
      own.post("/api/people", json={"name": "Added"}, headers=ROOM).status_code == 200 and names() == n0 + ["Added"], names())
# The person's page: who may visit it, and which parts are open to them, are on the one row. A screen shows it and never edits it.
page_url = f"/api/people/{first}/state/page"
page0 = {"visitors": "me", "sections": [{"kind": "about", "id": "a", "options": {"text": "hi", "seenBy": "me"}}]}
c.put(page_url, json={"data": page0, "base_version": 0}, headers=H_("pat"))
for name, url in (("the person's address", page_url), ("the older address", "/api/user-state/page")):
    for what, data in (("who may visit", {**page0, "visitors": "connections"}),
                       ("which parts are open", {**page0, "sections": [{"kind": "about", "id": "a", "options": {"text": "hi", "seenBy": "visitors"}}]})):
        r = c.put(url, json={"data": data, "base_version": 1}, headers=ROOM)
        check(f"*** {name}: a screen's own key cannot change {what} on a page ***",
              r.status_code == 403 and "phone or computer" in r.json()["detail"] and c.get(page_url, headers=ROOM).json()["data"] == page0, r.text)
r = own.put(page_url, json={"data": {**page0, "visitors": "connections"}, "base_version": 1}, headers=ROOM)
check("...signed in on a computer that holds a screen's key: it works", r.status_code == 200, r.text)

# Media folders: a screen adds one (the Media page, drawn on a screen). Changing one that is there needs a sign-in.
SRC = "/api/media-sources"
add = lambda who, url, hs, **kw: who.post(SRC, json={"label": "Folder", "base_url": url, **kw}, headers=hs)  # noqa: E731
srcs = lambda: c.get(SRC, headers=H_("pat")).json()["sources"]  # noqa: E731
hers = add(c, "http://192.168.1.9:8770", H_("pat"), person_id=first).json()
r = add(c, "http://192.168.1.20:8770", ROOM)
check("*** a screen still adds a folder ***", r.status_code == 200 and r.json()["on_remove"] == "keep", r.text)
shared = r.json()
check("...for one person too", add(c, "http://192.168.1.21:8770", ROOM, person_id=first).status_code == 200)
held_ = srcs()
for what, r in (("moving one person's folder to the whole account", lambda: c.patch(f"{SRC}/{hers['id']}", json={"person_id": None}, headers=ROOM)),
                ("moving it with nothing sent, which means the account", lambda: c.patch(f"{SRC}/{hers['id']}", json={}, headers=ROOM)),
                ("what removing a picture does", lambda: c.patch(f"{SRC}/{shared['id']}", json={"on_remove": "remove"}, headers=ROOM)),
                ("adding one that removes pictures", lambda: add(c, "http://192.168.1.22:8770", ROOM, on_remove="remove")),
                ("adding one person's folder again for everybody", lambda: add(c, "http://192.168.1.9:8770/", ROOM)),
                ("adding one person's folder again for somebody else", lambda: add(c, "http://192.168.1.9:8770", ROOM, person_id=robin)),
                ("removing a folder", lambda: c.delete(f"{SRC}/{hers['id']}", headers=ROOM))):
    got = r()
    check(f"*** media: {what} is not for a screen's own key, and it is told why ***",
          got.status_code == 403 and "phone or computer" in got.json()["detail"] and srcs() == held_, got.text)
check("a screen is told it may not change them, and a signed in page that it may",
      c.get(SRC, headers=ROOM).json()["can_change"] is False and c.get(SRC, headers=H_("pat")).json()["can_change"] is True
      and own.get(SRC, headers=ROOM).json()["can_change"] is True)
check("signed in on a computer that holds a screen's key: moved, set, and removed",
      own.patch(f"{SRC}/{hers['id']}", json={"person_id": None}, headers=ROOM).status_code == 200
      and own.patch(f"{SRC}/{hers['id']}", json={"on_remove": "remove"}, headers=ROOM).status_code == 200
      and own.delete(f"{SRC}/{hers['id']}", headers=ROOM).status_code == 200)

# The name notes are signed with, and the relay for bigger calls.
c.put("/api/me/display-name", json={"name": "Pat"}, headers=H_("pat"))
r = c.put("/api/me/display-name", json={"name": "Somebody"}, headers=ROOM)
check("*** the name notes are signed with: not changed by a screen's own key ***",
      r.status_code == 403 and c.get("/api/me", headers=H_("pat")).json()["display_name"] == "Pat", r.text)
check("...and it is by the owner signed in there", own.put("/api/me/display-name", json={"name": "Pat P"}, headers=ROOM).status_code == 200)
relay = {"enabled": True, "url": "wss://relay.example.org", "token_from": "own-server", "token_url": "https://relay.example.org/token"}
r = c.put("/api/me/call-relay", json=relay, headers=ROOM)
got = c.get("/api/me/call-relay", headers=ROOM).json()
check("*** the call relay: not changed by a screen's own key, which is told so when it reads it ***",
      r.status_code == 403 and got["enabled"] is False and got["can_change"] is False, f"{r.text} {got}")
check("...and it is by the owner signed in there", own.put("/api/me/call-relay", json=relay, headers=ROOM).status_code == 200
      and own.get("/api/me/call-relay", headers=ROOM).json()["can_change"] is True)
v = c.get("/api/me/notify-groups", headers=ROOM).json()["version"]
r = c.put("/api/me/notify-groups", json={"data": {"groups": []}, "base_version": v}, headers=ROOM)
check("notification groups are still a screen's to change (the Notifications page, drawn on a screen)", r.status_code == 200, r.text)

# A key that answers when the request comes in and cannot be looked up a moment later: still a screen.
import identity  # noqa: E402
real_lookup, asked = identity._key_lookup, []


def once(k, then):
    asked.append(k)
    if len(asked) > 1:
        return then()
    return real_lookup(k)


def _down():
    raise RuntimeError("the database did not answer")


for what, then in (("cannot be looked up", _down), ("has just been removed", lambda: None)):
    asked.clear()
    identity._key_lookup = lambda k, then=then: once(k, then)
    try:
        r = c.post(grants_url, json={"subject_id": "sam"}, headers=ROOM)
    finally:
        identity._key_lookup = real_lookup
    check(f"*** a screen's key that {what} later in the same request is still a screen's: refused ***",
          r.status_code == 403 and held() == before, r.text)

check("somebody else's sign-in on that screen does not count", theirs.post(grants_url, json={"subject_id": "sam"}, headers=ROOM).status_code == 403)
check("the one who was given it hands it back from their own login", c.delete(f"{grants_url}/{kept}", headers=H_("zed")).status_code == 200)

check("every socket closed: nothing held about any of them", len(appmod._see) == 0 and len(appmod._plays) == 0,
      f"{len(appmod._see)} {len(appmod._plays)}")

# ------------------------------------------------------------------------------------------- migration
section("*** an existing database: grants keep working, and none of them becomes drop-in ***")
from db import SQLiteStore, person_scope  # noqa: E402

DB2 = os.path.join(tmp, "existing.db")
s = SQLiteStore(DB2)
pid = s.create_person("owner1", "Robin")["id"]
g =s.add_grant("owner1", pid, "account", "family1", label="", expires_at=None, role="moderator")
s.put_state("owner1", person_scope(pid), "input-bindings",
            {"intercomAllowed": [{"account": "family1", "name": "Fam"}], "noteWriters": ["family1"]}, 0)
try:
    s.close()
except Exception:
    pass
s2 = SQLiteStore(DB2)          # opening again runs every migration on the existing file
grants = s2.grants_on_person(pid)
check("the existing grant is still there, unchanged", len(grants) == 1 and grants[0]["subject_id"] == "family1"
      and grants[0]["id"] == g["id"], str(grants))
check("*** ...and it still lets them drive (and so call) ***",
      may_drive(pid, account="family1", owner=s2.person_owner(pid), grants=grants, now_iso="2026-10-12T00:00:00+00:00"))
old_row = s2.get_state("owner1", person_scope(pid), "input-bindings").get("data")
p = perms_for(old_row, "family1", s2.person_owner(pid))
check("*** an existing drive grant does NOT become drop-in, and does not become 'may see' (both start empty) ***",
      not p["drop_in"] and not p["see"], str(p))
check("the row's other lists are untouched", old_row.get("intercomAllowed") == [{"account": "family1", "name": "Fam"}])
check("*** a call is only a call, and nobody is cut off: the existing drive grant still CALLS by default, keeps the "
      "intercom it was approved for, and may not bring others in ***",
      may_call(old_row, "family1", s2.person_owner(pid), reach=True)
      and may_intercom(old_row, "family1", s2.person_owner(pid), reach=True)
      and not may_bring_others(old_row, "family1", s2.person_owner(pid)))
from grants import may_reach  # noqa: E402
cg = s2.add_grant("owner1", pid, "account", "caller1", label="", expires_at=None, role="caller")
grants = s2.grants_on_person(pid)
check("*** a call-only grant reaches the screens and never drives them; a typo'd role still drives as before ***",
      cg["role"] == "caller"
      and may_reach(pid, account="caller1", owner="owner1", grants=grants, now_iso="2026-10-14T00:00:00+00:00")
      and not may_drive(pid, account="caller1", owner="owner1", grants=grants, now_iso="2026-10-14T00:00:00+00:00")
      and s2.add_grant("owner1", pid, "account", "x", role="Callerz")["role"] == "moderator")

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
