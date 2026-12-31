"""Game rooms - playing together from more than one screen. The rules, then the socket.

    py -3.13 test_game_rooms.py

Two halves, like test_claims.py. The rules are pure and live in game_rooms.py; every security rule is checked
there with an injected clock. Then the real socket, through FastAPI's TestClient against a throwaway database:
the ticket, the same login, a connected login asking and being let in, a stranger refused, the call room's
invitation reaching the CALLERS and never a screen. Names are made up.
"""
import json
import os
import sys
import tempfile

import game_rooms as G
from game_rooms import (ADMIT_WAIT_S, CODE_ALPHABET, CODE_LEN, DEVICE_GONE_S, GAME_KINDS, HOST_GONE_S, JOIN_MISSES,
                        MAX_GAME_BYTES, MAX_POINTS, MAX_ROOMS_PER_ACCOUNT, MAX_SEATS, RATE_BURST, ROOM_IDLE_S,
                        ROOM_MAX_S, SEAT_AWAY_S, TURN_MAX_S, GameRooms, normalize_code, parse_game)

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


class Conn:
    """A stand-in socket: only its identity matters to game_rooms."""

    def __init__(self, name):
        self.name = name

    def __repr__(self):
        return f"<{self.name}>"


J = json.dumps

# ---------------------------------------------------------------------------------------------- the wire
section("what may cross the wire: a fixed list of kinds, every field copied, nothing else")
check("*** the kinds are exactly these nine ***", GAME_KINDS == {"room", "join", "admit", "turn", "answer", "leave", "ping", "show", "press"},
      str(sorted(GAME_KINDS)))
from drive import DRIVE_VERBS, SIGNAL_KINDS  # noqa: E402
check("*** no drive verb is a game kind, and no game kind is 'verb', 'signal' or 'claim' (never a press) ***",
      not (GAME_KINDS & set(DRIVE_VERBS)) and not ({"verb", "signal", "claim"} & GAME_KINDS))
check("a call signal sent here is dropped (a signal's own shape is not a game message)",
      all(parse_game(J({"type": "signal", "signal": {"kind": k, "sdp": "x"}})) is None for k in SIGNAL_KINDS))
check("a drive verb sent here is dropped", parse_game(J({"type": "verb", "verb": "select"})) is None
      and parse_game(J({"kind": "verb", "verb": "select"})) is None and parse_game(J({"kind": "select"})) is None)
check("an unknown kind is dropped", parse_game(J({"kind": "offer", "sdp": "x"})) is None)
check("not JSON, not an object: dropped", parse_game("{nope") is None and parse_game(J([1, 2])) is None and parse_game(J("ping")) is None)
big = J({"kind": "join", "code": "ABCDEF", "seats": [{"name": "A"}], "pad": "x" * MAX_GAME_BYTES})
check(f"*** bigger than {MAX_GAME_BYTES} bytes: dropped before it is parsed ***", parse_game(big) is None)
wide = json.dumps({"kind": "join", "code": "ABCDEF", "seats": [{"name": "é" * 2500}]}, ensure_ascii=False)
check("the cap is on BYTES, not characters", len(wide) <= MAX_GAME_BYTES and len(wide.encode()) > MAX_GAME_BYTES
      and parse_game(wide) is None, str(len(wide.encode())))
p = parse_game(J({"kind": "answer", "seat": "d1.0", "serial": 3, "category": {"group": "math", "id": "math", "label": "x"},
                  "right": True, "points": 2, "level": 7, "rating": 1450, "question": "2+2", "verb": "select"}))
check("*** an answer carries exactly seat, serial, category, right, points - no level, rating or question ***",
      p == {"kind": "answer", "seat": "d1.0", "serial": 3, "category": {"group": "math", "id": "math"}, "right": True, "points": 2}, str(p))
check(f"points above {MAX_POINTS}: dropped", parse_game(J({"kind": "answer", "seat": "d1.0", "serial": 3,
      "category": {"group": "math", "id": "math"}, "right": True, "points": MAX_POINTS + 1})) is None)
w = parse_game(J({"kind": "answer", "seat": "d1.0", "serial": 3, "category": {"group": "math", "id": "math"}, "right": False, "points": 3}))
check("*** a wrong answer earns nothing, whatever the screen claims ***", w and w["points"] == 0, str(w))
check("true where a number belongs is not a number", parse_game(J({"kind": "answer", "seat": "d1.0", "serial": True,
      "category": {"group": "math", "id": "math"}, "right": True, "points": 1})) is None)
check("a seat that is not a seat id: dropped", parse_game(J({"kind": "answer", "seat": "../x", "serial": 1,
      "category": {"group": "math", "id": "math"}, "right": True, "points": 1})) is None)
j = parse_game(J({"kind": "join", "code": "kx4-9pm", "seats": [{"name": "  Ann\u0007  Lee "}, "Bo"]}))
check("a join: the code read as typed, names cleaned of control characters", j == {"kind": "join", "code": "KX49PM",
      "seats": ["Ann Lee", "Bo"]}, str(j))
check(f"a join with more than {MAX_SEATS} seats, or none: dropped",
      parse_game(J({"kind": "join", "code": "KX49PM", "seats": ["a"] * (MAX_SEATS + 1)})) is None
      and parse_game(J({"kind": "join", "code": "KX49PM", "seats": []})) is None)
check("codes: six from the unambiguous alphabet (no I, L, O, 0, 1)", normalize_code("KX49PM") == "KX49PM"
      and normalize_code("KX49P0") is None and normalize_code("KX49P") is None and normalize_code(42) is None
      and CODE_LEN == 6 and not set("ILO01") & set(CODE_ALPHABET))
s = parse_game(J({"kind": "room", "state": {"phase": "playing", "round": 2, "rounds": 10, "turn": "d1.0",
                                             "category": {"group": "trivia", "id": "trivia:space", "label": "Space"},
                                             "totals": {"d0.0": 3}, "script": "<x>"}}))
check("the host's state: fields copied one by one, anything else gone", s and "script" not in s["state"]
      and s["state"]["totals"] == {"d0.0": 3} and s["state"]["category"]["label"] == "Space", str(s))
check("a state with an unknown phase: dropped", parse_game(J({"kind": "room", "state": {"phase": "hack"}})) is None)
check("a room message with nothing in it: dropped", parse_game(J({"kind": "room"})) is None)
check("open: only a game this server knows", parse_game(J({"kind": "room", "open": {"game": "poker", "seats": ["A"]}})) is None)


# ---------------------------------------------------------------------------------------------- a room
def rel_of(table):
    """relation(account, host, call_person) from a little table."""
    def relation(a, host, call_person):
        if a == host:
            return "same"
        if (a, host) in table.get("linked", set()) or (host, a) in table.get("linked", set()):
            return "connected"
        if call_person and (a, call_person) in table.get("may", set()):
            return "call"
        return None
    return relation


def mk(clock=None, table=None, codes=None):
    clock = clock or Clock()
    table = table or {}
    it = iter(codes or ["KX49PM", "QQ2345", "RR2345", "SS2345", "TT2345"])
    rooms = GameRooms(relation=rel_of(table), may_person=lambda a, p: (a, p) in table.get("may", set()),
                      name_of=lambda a: {"jamie": "Jamie Lane"}.get(a, ""), now=clock, code=lambda: next(it))
    return rooms, clock


def to(out, conn):
    return [m for c, m in out if c is conn]


def kinds(out, conn):
    return [m.get("kind") for m in to(out, conn)]


def op(rooms, conn, acct, seats=("Pat",), admit="ask", person=None):
    o = {"game": "quiz_mix", "seats": [{"name": n} for n in seats], "admit": admit}
    if person:
        o["person"] = person
    return rooms.handle(conn, acct, J({"kind": "room", "open": o}))


def jn(rooms, conn, acct, code="KX49PM", seats=("Ann",), key=None):
    m = {"kind": "join", "code": code, "seats": [{"name": n} for n in seats]}
    if key:
        m["key"] = key
    return rooms.handle(conn, acct, J(m))


CAT = {"group": "math", "id": "math", "label": "Numbers"}

section("phones as controllers (row 2.785): the host says what a phone offers, a phone presses only that")
PO = {"kind": "room", "open": {"game": "party_board", "seats": []}}
check("a pad room opens with no seat of the host's own", parse_game(J(PO)) is not None and parse_game(J({"kind": "room", "open": {"game": "party_board", "seats": ["A"]}})) is None)
check("no other game opens empty, and a pad room is not a call's", parse_game(J({"kind": "room", "open": {"game": "quiz_mix", "seats": []}})) is None
      and parse_game(J({"kind": "room", "open": {"game": "party_board", "seats": [], "person": "p1"}})) is None and G.parse_call_ask({"type": "game-ask", "game": "party_board"}) is None)
P, pclk = mk(table={"linked": {("jamie", "pat")}})
tv, ph1, ph2 = Conn("tv"), Conn("ph1"), Conn("ph2")
P.handle(tv, "pat", J(PO))
jn(P, ph1, "pat", seats=("Ann",)); jn(P, ph2, "pat", seats=("Bob",))
BTN = [{"id": "roll", "label": "Roll", "script": "x"}]
def shw(*shows, conn=tv):
    pclk.t = getattr(pclk, "t", 0) + 5
    return P.handle(conn, "pat", J({"kind": "show", "shows": list(shows)}))
out = shw({"seat": "d1.0", "serial": 1, "line": "A secret\u0000card", "buttons": BTN, "level": 9})
check("*** a phone gets its own, copied field by field; no other phone hears of it ***", to(out, ph1) == [{"kind": "show", "shows": [{"seat": "d1.0", "serial": 1, "line": "A secret card",
      "buttons": [{"id": "roll", "label": "Roll"}]}]}] and to(out, ph2) == [] and to(out, tv) == [], str(out))
check("the same again is not sent again", shw({"seat": "d1.0", "serial": 1, "line": "A secret card", "buttons": BTN}) == [])
def prs(conn, seat="d1.0", serial=1, b="roll"):
    return P.handle(conn, "pat", J({"kind": "press", "seat": seat, "serial": serial, "id": b}))
check("its press reaches the host, and only the host", prs(ph1) == [(tv, {"kind": "press", "seat": "d1.0", "serial": 1, "id": "roll"})])
check("*** another phone's seat, an old button, one never shown: all dropped ***", prs(ph2) == [] and prs(ph1, serial=0) == [] and prs(ph1, b="leave") == [] and prs(tv) == [])
check("a phone cannot say what phones show", shw({"seat": "d1.0", "serial": 2, "buttons": BTN}, conn=ph1) == [])
check("too many buttons, a bad id, a seat twice: dropped", all(parse_game(J({"kind": "show", "shows": x})) is None for x in (
      [{"seat": "d1.0", "serial": 1, "buttons": BTN * 13}], [{"seat": "d1.0", "serial": 1, "buttons": [{"id": "../x"}]}], [{"seat": "d1.0", "serial": 1}] * 2)))
P.dropped(ph1); back = Conn("back")
k1 = P.room("KX49PM").devices["d1"].key
check("*** a phone that dropped and came back is shown its buttons again ***", to(jn(P, back, "pat", key=k1), back)[-1].get("shows", [{}])[0].get("serial") == 1)
out = shw({"seat": "d2.0", "serial": 2, "buttons": BTN})
check("the turn moves on: the first phone's buttons go, the second's come", to(out, back) == [{"kind": "show", "shows": []}] and to(out, ph2)[0]["shows"][0]["seat"] == "d2.0")
st = {"kind": "room", "state": {"phase": "playing", "turn": "d2.0", "totals": {"d1.0": 3}, "line": "Bob, your turn."}}
check("the TV's line and the stars reach every phone", to(P.handle(tv, "pat", J(st)), back)[0]["state"].get("line") == "Bob, your turn.")
jam = Conn("jam")
check("*** the door is the same: a connected login waits, a stranger is told there is no such game ***", kinds(jn(P, jam, "jamie"), jam) == ["waiting"]
      and to(jn(P, Conn("m"), "mallory"), jam) == [] and P.room("KX49PM").waiting)
hv = to(P.handle(tv, "pat", J(st)), tv)[-1]
check("*** the TV is told whose sign-in each phone is on, and who is asking; it never sees an account id ***", hv["seats"][0]["mine"] is True and hv["seats"][0]["login"] == 0
      and hv["waiting"][0]["from"] == "Jamie Lane" and hv["waiting"][0]["login"] == 1 and '"pat"' not in J(hv) and '"jamie"' not in J(hv), str(hv))
check("...and no phone is", all("login" not in s and "from" not in s for s in to(P.handle(tv, "pat", J(st)), back)[-1]["seats"]))
more = [Conn(f"x{i}") for i in range(7)]
got = [to(jn(P, c, "pat", seats=(f"P{i}",)), c)[0]["kind"] for i, c in enumerate(more)]
check("eight phones, and no ninth", got == ["joined"] * 6 + ["refused"], str(got))
W, _ = mk(); wtv, wph = Conn("wtv"), [Conn(f"w{i}") for i in range(8)]
wv = to(W.handle(wtv, "pat", J({"kind": "room", "open": {"game": "whodunit", "seats": []}})), wtv)[-1]
check("a game that takes no guests: the TV is told so", wv["kind"] == "room" and wv["guests"] is None, str(wv))
for i, x in enumerate(wph):
    jn(W, x, "pat", seats=(f"P{i}",))
wide = [{"seat": f"d{i + 1}.0", "serial": i + 1, "line": f"Clue of {i} " + "x" * 200, "buttons": [{"id": f"x{n}", "label": f"Cross out {n}"} for n in range(6)]} for i in range(8)]
wm = J({"kind": "show", "shows": wide})
out = W.handle(wtv, "pat", wm)
check(f"*** eight phones at once ({len(wm)} bytes): each is sent its own line, and nobody else's ***",
      len(wm) <= MAX_GAME_BYTES and all([m["shows"][0]["line"][:9] for m in to(out, x)] == [f"Clue of {i}"] and len(to(out, x)[0]["shows"]) == 1 for i, x in enumerate(wph)))
got = [W.handle(x, "pat", J({"kind": "press", "seat": f"d{i + 1}.0", "serial": i + 1, "id": f"x{i % 6}"})) for i, x in enumerate(wph)]
check("*** and all eight press in the same moment: every press reaches the TV, each for its own seat ***", got == [[(wtv, {"kind": "press", "seat": f"d{i + 1}.0", "serial": i + 1, "id": f"x{i % 6}"})] for i in range(8)], str(got))
un = lambda u: parse_game(J({"kind": "room", "state": {"phase": "playing", "unit": u}}))
check("what the totals count is two short words, or the message is dropped", un(["case won", "cases won"])["state"]["unit"] == ["case won", "cases won"] and len(un(["a" * 99, "b"])["state"]["unit"][0]) == G.MAX_UNIT
      and all(un(u) is None for u in (["one"], "ab", ["a", 1], ["", "b"], [])))
Q, _ = mk(); qh, qg = Conn("qh"), Conn("qg"); op(Q, qh, "pat"); jn(Q, qg, "pat")
check("*** none of it works in another game's room, and its state carries no line ***", Q.handle(qh, "pat", J({"kind": "show", "shows": [{"seat": "d1.0", "serial": 1, "buttons": BTN}]})) == []
      and "line" not in to(Q.handle(qh, "pat", J({"kind": "room", "state": {"phase": "playing", "line": "2 + 2"}})), qg)[0]["state"])

section("a guest's phone, with no account (2026-12-25)")
V, vclk = mk(table={"linked": {("jamie", "pat")}})
gtv, g1, g2 = Conn("gtv"), Conn("g1"), Conn("g2")
V.handle(gtv, "pat", J(PO))
def gst(conn, m, who="guest:a", addr="1.1.1.1"):
    vclk.advance(1)
    return V.handle(conn, who, J(m), guest=addr)
def gj(conn, name="Ann", code="KX49PM", key=None, **k):
    return gst(conn, {"kind": "join", "code": code, "seats": [{"name": name}, {"name": "Two"}], **({"key": key} if key else {})}, **k)
V.handle(gtv, "pat", J({"kind": "room", "admit": "connected"}))
out = gj(g1)
row = to(out, gtv)[-1]["waiting"][0]
check("*** a guest waits for the TV's yes, whatever the room lets others do ***", kinds(out, g1) == ["waiting"] and len(V.room("KX49PM").devices) == 1)
check("the TV is told it is a guest, and gets one seat however many were asked for", row["guest"] is True and row["from"] == "" and row["names"] == ["Ann"], str(row))
out = V.handle(gtv, "pat", J({"kind": "admit", "id": row["id"], "yes": True}))
gkey = to(out, g1)[0]["key"]
seat = to(out, gtv)[-1]["seats"][0]
check("let in: a seat marked as a guest's, not as the TV's own sign-in", seat["guest"] is True and seat["mine"] is False, str(seat))
check("the seat says which asking it was, to the TV only", seat["asked"] == row["id"] and "asked" not in to(out, g1)[-1]["seats"][0])
check("...and no made-up account crosses the wire", "guest:a" not in J([m for _, m in out]))
vclk.advance(2)
V.handle(gtv, "pat", J({"kind": "show", "shows": [{"seat": "d1.0", "serial": 1, "buttons": BTN}]}))
check("it presses its own button", to(gst(g1, {"kind": "press", "seat": "d1.0", "serial": 1, "id": "roll"}), gtv) == [{"kind": "press", "seat": "d1.0", "serial": 1, "id": "roll"}])
bad = [{"kind": "room", "open": {"game": "party_board", "seats": []}}, {"kind": "room", "open": {"game": "quiz_mix", "seats": [{"name": "A"}]}},
       {"kind": "room", "resume": {"code": "KX49PM", "key": V.room("KX49PM").devices["d0"].key}}, {"kind": "room", "admit": "connected"},
       {"kind": "admit", "id": "w1", "yes": True}, {"kind": "show", "shows": []},
       {"kind": "turn", "seat": "d1.0", "serial": 1, "round": 1, "category": {"group": "trivia", "id": "x", "label": "X"}},
       {"kind": "answer", "seat": "d1.0", "serial": 1, "category": {"group": "trivia", "id": "x"}, "right": True, "points": 3}]
check("...each of the next is a frame the server would read from somebody signed in", all(parse_game(J(m)) for m in bad))
fresh = Conn("fresh")
check("*** a guest can open, resume, admit, show, deal and answer nothing, in a game or out of one, even with the TV's own key ***",
      all(gst(c_, m) == [] for c_ in (g1, fresh) for m in bad) and len(V) == 1 and V.room("KX49PM").devices["d0"].conn is gtv)
gst(g1, {"kind": "leave", "id": "d0"})
check("*** naming another screen to take out only takes the guest out ***", len(V) == 1 and list(V.room("KX49PM").devices) == ["d0"])
back = Conn("gback")
out = gj(back, who="guest:b", key=gkey)
nk = to(out, back)[0].get("key")
check("*** their pass brings them back without asking, as the same guest ***", kinds(out, back)[0] == "joined" and to(out, gtv)[-1]["seats"][0]["login"] == seat["login"])
V.dropped(back); back = Conn("gback2")
check("...and after a dropped line too", kinds(gj(back, who="guest:b2", key=nk), back)[0] == "joined" and len(V.room("KX49PM").devices) == 2)
check("*** a used pass is only a stranger again ***", kinds(gj(g2, who="guest:c", key=gkey, addr="2.2.2.2"), g2) == ["waiting"])
mal = Conn("mal")
check("*** a pass is no use on a signed-in socket: the account decides there ***", to(V.handle(mal, "mallory", J({"kind": "join", "code": "KX49PM", "seats": [{"name": "Ann"}], "key": nk})), mal)
      == [{"kind": "refused", "why": "no-room"}] and V.room("KX49PM").devices["d1"].conn is back)
jk = to(jn(V, Conn("samelogin"), "pat", seats=("Pat",)), next(d.conn for d in V.room("KX49PM").devices.values() if d.how == "same"))[0]["key"]
thief = Conn("thief")
check("*** and a signed-in phone's key is no use to a guest ***", kinds(gj(thief, who="guest:t", key=jk), thief) == ["waiting"])
vclk.advance(2)
V.handle(gtv, "pat", J({"kind": "leave", "id": "d1"}))
again = Conn("again")
check("*** taken out by the TV: the pass is dead, and they have to ask ***", kinds(gj(again, who="guest:d", key=nk), again) == ["waiting"] and not V.room("KX49PM").passes)
V.handle(gtv, "pat", J({"kind": "leave"}))
late = Conn("late")
check("*** the game closes, and nothing about its guests is left ***", len(V) == 0 and not V.in_room(again) and kinds(gj(late, key=nk), late) == ["refused"])
X, xclk = mk(table={"linked": {("jamie", "pat")}}); xtv = Conn("xtv"); X.handle(xtv, "pat", J(PO))
def xj(conn, name="Ann", key=None, addr="9.9.9.9"):
    xclk.advance(1)
    return X.handle(conn, f"guest:{conn.name}", J({"kind": "join", "code": "KX49PM", "seats": [{"name": name}], **({"key": key} if key else {})}), guest=addr)
def xyes(yes=True):
    xclk.advance(1)
    return X.handle(xtv, "pat", J({"kind": "admit", "id": next(iter(X.room("KX49PM").waiting)), "yes": yes}))
def xsay(m):
    xclk.advance(1)
    return X.handle(xtv, "pat", J(m))
u = Conn("u0"); xj(u); key = to(xyes(), u)[0]["key"]
for i in range(1, 121):
    xclk.advance(1); X.handle(u, "guest:x", J({"kind": "leave"}), guest="9.9.9.9")
    u = Conn(f"u{i}"); out = xj(u, name="<img src onerror=x()>", key=key); key = to(out, u)[0]["key"]
seats = to(out, xtv)[-1]["seats"]
check("*** a guest who comes back has the name the TV said yes to, whatever they type now ***", [x["name"] for x in seats] == ["Ann"], str(seats))
check("*** ...and the same place, 120 times over, so it can still be shown buttons and taken out ***", [x["id"] for x in seats] == ["d1.0"]
      and to(xsay({"kind": "show", "shows": [{"seat": "d1.0", "serial": 1, "buttons": BTN}]}), u) != [])
xsay({"kind": "leave", "id": "d1"})
check("taken out after all that", not X.room("KX49PM").seats and not X.room("KX49PM").passes)
check("an id with more digits is still one the TV can name", all(parse_game(J(m)) for m in ({"kind": "leave", "id": "d123456"}, {"kind": "admit", "id": "w1234567", "yes": True},
      {"kind": "show", "shows": [{"seat": "d123456.0", "serial": 1, "buttons": BTN}]})))
u = Conn("v0"); xj(u); key = to(xyes(), u)[0]["key"]
X.handle(u, "guest:x", J({"kind": "leave"}), guest="9.9.9.9"); xclk.advance(G.PASS_S + 1); u = Conn("v1")
check("*** a pass runs out: after that the TV is asked again ***", kinds(xj(u, key=key), u) == ["waiting"] and not X.room("KX49PM").passes)
before = len(X.room("KX49PM").logins)
qs = [Conn(f"q{i}") for i in range(5)]
got = [to(xj(q), q)[0]["kind"] for q in qs]
check("*** guests cannot hold every waiting place: somebody connected can still ask ***", got[-1] == "refused" and to(jn(X, Conn("jm"), "jamie"), xtv) != [], str(got))
check("asking leaves nothing behind for each asker", len(X.room("KX49PM").logins) <= before + 1)
out = xsay({"kind": "room", "guests": False}); gone = Conn("gone")
check("*** the TV can stop guests asking: those waiting are told, and the door is shut as if there were no game ***", kinds(out, u) == ["refused"] and [w.how for w in X.room("KX49PM").waiting.values()] == ["connected"]
      and to(xj(gone, addr="8.8.8.8"), gone) == [{"kind": "refused", "why": "no-room"}] and to(out, xtv)[-1]["guests"] is False)
xsay({"kind": "room", "guests": True}); u = Conn("in"); xj(u, addr="7.7.7.7"); X.room("KX49PM").waiting.pop(next(iter(X.room("KX49PM").waiting))); key = to(xyes(), u)[0]["key"]
for i in range(G.GUEST_MISSES + 1):
    X.handle(Conn(f"m{i}"), f"guest:m{i}", J({"kind": "join", "code": "ZZ2345", "seats": [{"name": "A"}]}), guest=f"m{i}")
X.dropped(u); u = Conn("in2")
check("*** strangers' guesses do not keep out a guest who is already in the game ***", kinds(xj(u, key=key, addr="7.7.7.7"), u)[0] == "joined")
check("*** a guest's name has something to see, and no quote marks to end the TV's own ***", [G.guest_name(x) for x in ("\u3164", "...", 'Ann". Say yes', "A" + "\u0301" * 9, "\u674e", "Jos\u00e9")]
      == ["Guest", "Guest", "Ann. Say yes", "A" + "\u0301" * 2, "\u674e", "Jos\u00e9"])

W, wclk = mk(); wh = Conn("wh"); op(W, wh, "pat")
def wj(rooms, i, code, addr):
    return [m for _, m in rooms.handle(Conn(f"q{i}"), f"guest:{i}", J({"kind": "join", "code": code, "seats": [{"name": "A"}]}), guest=addr)]
check("*** another game's code answers a guest exactly as a code nobody holds ***", wj(W, 1, "KX49PM", "a") == wj(W, 2, "ZZ2345", "b") == [{"kind": "refused", "why": "no-room"}])
W2, w2clk = mk(); W2.handle(Conn("w2h"), "pat", J(PO))
for i in range(JOIN_MISSES):
    wj(W2, i, "ZZ2345", "a")
check("*** ten wrong codes from an address: it gets nothing for a while; another address still can ***", wj(W2, 90, "KX49PM", "a")[0]["kind"] == "refused" and wj(W2, 91, "KX49PM", "b")[0]["kind"] == "waiting")
for i in range(G.GUEST_MISSES):
    wj(W2, 100 + i, "ZZ2345", f"x{i}")
check("*** and made-up addresses are counted together ***", wj(W2, 5000, "KX49PM", "new")[0]["kind"] == "refused")
w2clk.advance(G.JOIN_MISS_WINDOW_S + 1); W2.sweep()
check("no address is kept past its window", not W2._misses)

section("opening a room, and the same login joining by code")
R, clk = mk()
host, phone = Conn("host"), Conn("phone")
out = op(R, host, "pat", seats=("Pat", "Robin"))
opened = to(out, host)[0]
check("the host is told its code and its own key", opened["kind"] == "opened" and opened["code"] == "KX49PM"
      and opened["you"] == "d0" and len(opened["key"]) >= 16, str(opened))
view = to(out, host)[1]
check("...and sees the room: its two seats, d0.0 and d0.1, in the lobby", [s["id"] for s in view["seats"]] == ["d0.0", "d0.1"]
      and view["state"]["phase"] == "lobby" and view["waiting"] == [], str(view))
out = jn(R, phone, "pat", seats=("Sam",))
check("*** the same login joins at once ***", kinds(out, phone)[:1] == ["joined"] and to(out, phone)[0]["you"] == "d1", str(out))
hv = [m for m in to(out, host) if m["kind"] == "room"][-1]
check("...and every screen sees the seats and where they are", [(s["id"], s["device"]) for s in hv["seats"]]
      == [("d0.0", "d0"), ("d0.1", "d0"), ("d1.0", "d1")], str(hv["seats"]))
check("a guest's view does not carry the host's waiting list", "waiting" not in [m for m in to(out, phone) if m["kind"] == "room"][-1])
check("one room per connection: the host opening another is ignored", op(R, host, "pat") == [] and len(R) == 1)

section("*** a login that is not connected is refused - in the words used for a code that does not exist ***")
stranger = Conn("stranger")
o1 = jn(R, stranger, "mallory")
o2 = jn(R, Conn("s2"), "mallory", code="ZZ2345")
check("refused, and the refusal is the same as for a code nobody holds", to(o1, stranger) == [{"kind": "refused", "why": "no-room"}]
      and [m for _, m in o2] == [{"kind": "refused", "why": "no-room"}], f"{o1} {o2}")
check("the room is untouched: still two devices", len(R.room("KX49PM").devices) == 2)
for i in range(JOIN_MISSES):
    jn(R, Conn(f"g{i}"), "mallory", code="ZZ2345")
o3 = jn(R, Conn("late"), "mallory")
check(f"*** after {JOIN_MISSES} wrong codes, that login gets nothing for a while - even for a live code ***",
      [m for _, m in o3] == [{"kind": "refused", "why": "no-room"}], str(o3))
clk.advance(G.JOIN_MISS_WINDOW_S + 1)
R.handle(host, "pat", J({"kind": "ping"}))     # keep the room touched
check("...and the throttle wears off", not R._throttled("mallory"))

section("a connected login asks; the host sees who, and lets them in (or not)")
R, clk = mk(table={"linked": {("jamie", "pat"), ("una", "pat")}})
host, osc, una = Conn("host"), Conn("osc"), Conn("una")
op(R, host, "pat")
out = jn(R, osc, "jamie", seats=("Jamie",))
check("*** a connected login waits for the host ***", kinds(out, osc) == ["waiting"], str(out))
hv = to(out, host)[0]
check("the host sees who wants in: their seat names AND the login's own name (which they cannot type)",
      hv["waiting"] == [{"id": "w1", "names": ["Jamie"], "how": "connected", "from": "Jamie Lane"}], str(hv))
out = R.handle(osc, "jamie", J({"kind": "admit", "id": "w1", "yes": True}))
check("*** a guest cannot let itself in ***", out == [] and "w1" in R.room("KX49PM").waiting)
out = R.handle(host, "pat", J({"kind": "admit", "id": "w1", "yes": True}))
check("the host lets them in: joined, with a seat of their own", kinds(out, osc)[0] == "joined"
      and [s["id"] for s in R.room("KX49PM").seats] == ["d0.0", "d1.0"], str(out))
jn(R, una, "una")
out = R.handle(host, "pat", J({"kind": "admit", "id": "w2", "yes": False}))
check("the host says not now: refused, in plain terms", to(out, una) == [{"kind": "refused", "code": "KX49PM", "why": "declined"}])
R2, _ = mk(table={"linked": {("jamie", "pat")}})
h2, o2c = Conn("h2"), Conn("o2")
op(R2, h2, "pat", admit="connected")
check("*** with \"anyone connected may join\", a connected login joins at once ***", kinds(jn(R2, o2c, "jamie"), o2c)[0] == "joined")
R2.handle(h2, "pat", J({"kind": "room", "admit": "ask"}))
check("the host can change that while the room is open", R2.room("KX49PM").admit == "ask")

section("the seats fill up")
R, clk = mk()
host = Conn("host")
op(R, host, "pat", seats=("A", "B", "C"))
out = jn(R, Conn("p"), "pat", seats=("D", "E"))
check(f"*** a join that would make more than {MAX_SEATS} seats is refused, saying how many are free ***",
      [m for _, m in out] == [{"kind": "refused", "code": "KX49PM", "why": "full", "free": 1}], str(out))
check("...nobody is dropped silently: the room still has three", len(R.room("KX49PM").seats) == 3)

section("*** only the host changes the game ***")
R, clk = mk()
host, phone = Conn("host"), Conn("phone")
op(R, host, "pat")
jn(R, phone, "pat")
before = json.dumps(R.room("KX49PM").state)
st = {"kind": "room", "state": {"phase": "playing", "round": 9, "rounds": 10, "totals": {"d1.0": 999}, "turn": "d1.0"}}
check("a guest sending the table: dropped, nothing changes", R.handle(phone, "pat", J(st)) == []
      and json.dumps(R.room("KX49PM").state) == before)
check("a guest giving out a turn: dropped", R.handle(phone, "pat", J({"kind": "turn", "seat": "d1.0", "serial": 1, "category": CAT})) == [])
check("a guest removing the host or another screen: dropped", R.handle(phone, "pat", J({"kind": "leave", "id": "d0"})) != []
      and "KX49PM" in R._rooms and R.room("KX49PM").devices.get("d0") is not None)
# (the leave above removed the PHONE itself - a guest's leave is always its own; rejoin for the rest)
phone = Conn("phone2")
jn(R, phone, "pat")
out = R.handle(host, "pat", J({"kind": "room", "state": {"phase": "playing", "round": 1, "rounds": 10,
                                                         "totals": {"d0.0": 2, "d7.0": 5}, "turn": "d7.0"}}))
check("the host's table: seats that are not in the room are taken out, and a turn for nobody is no turn",
      R.room("KX49PM").state["totals"] == {"d0.0": 2} and R.room("KX49PM").state["turn"] is None, str(R.room("KX49PM").state))
check("...and every screen sees the host's table", all(m["state"]["round"] == 1 for _, m in out if m["kind"] == "room") and len(out) == 2)

section("a turn goes to ONE screen; the answer comes back to the host only")
seat = R.room("KX49PM").seats[-1]["id"]
out = R.handle(host, "pat", J({"kind": "turn", "seat": seat, "serial": 5, "round": 1, "category": CAT}))
check("*** the turn goes to the seat's own screen and nowhere else ***", [c for c, _ in out] == [phone]
      and to(out, phone)[0] == {"kind": "turn", "seat": seat, "serial": 5, "round": 1, "category": CAT}, str(out))
check("the host giving a turn to its own seat: nothing sent (it plays those itself)",
      R.handle(host, "pat", J({"kind": "turn", "seat": "d0.0", "serial": 6, "round": 1, "category": CAT})) == [])
R.handle(host, "pat", J({"kind": "turn", "seat": seat, "serial": 5, "round": 1, "category": CAT}))
ans = {"kind": "answer", "seat": seat, "serial": 4, "category": {"group": "math", "id": "math"}, "right": True, "points": 2}
check("an answer for an old turn: dropped", R.handle(phone, "pat", J(ans)) == [])
other = Conn("other")
jn(R, other, "pat", seats=("Zed",))
check("*** an answer from a screen that does not hold the seat: dropped ***",
      R.handle(other, "pat", J({**ans, "serial": 5})) == [])
check("an answer from the host for a guest's seat: dropped", R.handle(host, "pat", J({**ans, "serial": 5})) == [])
out = R.handle(phone, "pat", J({**ans, "serial": 5}))
check("*** the right screen, the right turn: to the host only, exactly the five fields ***",
      [c for c, _ in out] == [host] and to(out, host)[0] == {"kind": "answer", "seat": seat, "serial": 5,
                                                             "category": {"group": "math", "id": "math"}, "right": True, "points": 2}, str(out))
check("a second answer to the same turn: dropped", R.handle(phone, "pat", J({**ans, "serial": 5})) == [])

section("*** a seat whose screen dropped on its turn is skipped after a while; nobody waits on a dead screen ***")
R.handle(host, "pat", J({"kind": "turn", "seat": seat, "serial": 7, "round": 1, "category": CAT}))
out = R.dropped(phone)
check("its screen drops: every screen sees the seat as away", any(s["away"] for _, m in out if m["kind"] == "room"
                                                                  for s in m["seats"] if s["id"] == seat))
clk.advance(SEAT_AWAY_S - 1)
check("not yet skipped (a blip is not a leaving)", not [m for _, m in R.sweep() if m.get("kind") == "answer"])
clk.advance(2)
out = R.sweep()
sk = [m for c, m in out if m.get("kind") == "answer"]
check(f"*** after {SEAT_AWAY_S} s: the host is told the turn is skipped ***", sk and sk[0]["skipped"] is True
      and sk[0]["why"] == "away" and sk[0]["points"] == 0 and sk[0]["seat"] == seat, str(out))
key = None
# The phone comes back with its key: its seats are its own again.
dev = R.room("KX49PM").devices["d1"] if "d1" in R.room("KX49PM").devices else None
devs = {d.id: d for d in R.room("KX49PM").devices.values()}
back_dev = next(d for d in devs.values() if d.conn is None)
phone3 = Conn("phone3")
out = jn(R, phone3, "pat", key=back_dev.key)
check("*** a dropped screen comes back with its key: its seats again, not new ones ***", to(out, phone3)[0]["kind"] == "joined"
      and to(out, phone3)[0]["you"] == back_dev.id and to(out, phone3)[0].get("resumed") is True, str(out))
out = jn(R, Conn("thief"), "mallory", key=back_dev.key)
check("another login holding that key gets nothing", [m for _, m in out] == [{"kind": "refused", "why": "no-room"}])
R.handle(host, "pat", J({"kind": "turn", "seat": seat, "serial": 8, "round": 1, "category": CAT}))
clk.advance(TURN_MAX_S + 1)
sk = [m for _, m in R.sweep() if m.get("kind") == "answer"]
check(f"*** a turn nobody answers is skipped after {TURN_MAX_S} s ***", sk and sk[0]["why"] == "time", str(sk))

section("the host drops, comes back; or does not, and the room closes")
R, clk = mk()
host, phone = Conn("host"), Conn("phone")
hkey = to(op(R, host, "pat"), host)[0]["key"]
jn(R, phone, "pat")
R.handle(host, "pat", J({"kind": "turn", "seat": "d1.0", "serial": 1, "round": 1, "category": CAT}))
out = R.dropped(host)
check("the host drops: the others are told", to(out, phone)[0]["hostAway"] is True)
R.handle(phone, "pat", J({"kind": "answer", "seat": "d1.0", "serial": 1, "category": CAT, "right": True, "points": 1}))
host2 = Conn("host2")
out = R.handle(host2, "pat", J({"kind": "room", "resume": {"code": "KX49PM", "key": "x" * 24}}))
check("a wrong key does not take the room", [m for _, m in out] == [{"kind": "refused", "why": "no-room"}])
out = R.handle(host2, "pat", J({"kind": "room", "resume": {"code": "KX49PM", "key": hkey}}))
check("*** the host comes back with its key; the answer that arrived meanwhile is handed over ***",
      kinds(out, host2)[0] == "opened" and "answer" in kinds(out, host2), str(kinds(out, host2)))
R.dropped(host2)
clk.advance(HOST_GONE_S + 1)
out = R.sweep()
check(f"*** the host gone more than {HOST_GONE_S} s: the room closes and every screen is told ***",
      to(out, phone) == [{"kind": "closed", "code": "KX49PM", "why": "host-gone"}] and len(R) == 0 and R.connections() == 0, str(out))

section("the host ends it; a guest leaves mid-turn")
R, clk = mk(table={"linked": {("jamie", "pat")}})
host, phone, osc = Conn("host"), Conn("phone"), Conn("osc")
op(R, host, "pat")
jn(R, phone, "pat")
jn(R, osc, "jamie")
R.handle(host, "pat", J({"kind": "turn", "seat": "d1.0", "serial": 3, "round": 1, "category": CAT}))
out = R.handle(phone, "pat", J({"kind": "leave"}))
check("*** a guest leaving on its turn: the host is told the turn is skipped ***",
      any(m.get("kind") == "answer" and m.get("why") == "left" for _, m in out) and to(out, phone)[0]["kind"] == "closed", str(out))
out = R.handle(host, "pat", J({"kind": "leave"}))
check("*** the host ends it: every screen (and every one still asking) is told, the room is gone ***",
      to(out, osc) == [{"kind": "refused", "code": "KX49PM", "why": "closed"}] and len(R) == 0 and R.connections() == 0, str(out))

section("the clocks: a join nobody answers, a screen gone for good, a room nobody touches")
R, clk = mk(table={"linked": {("jamie", "pat")}})
host, osc, phone = Conn("host"), Conn("osc"), Conn("phone")
op(R, host, "pat")
jn(R, osc, "jamie")
clk.advance(ADMIT_WAIT_S + 1)
out = R.sweep()
check(f"*** asked to join and nobody answered in {ADMIT_WAIT_S} s: told so, and the asking ends ***",
      to(out, osc) == [{"kind": "refused", "code": "KX49PM", "why": "no-answer"}] and not R.room("KX49PM").waiting, str(out))
R.handle(host, "pat", J({"kind": "ping"}))
jn(R, phone, "pat")
R.dropped(phone)
R.handle(host, "pat", J({"kind": "room", "admit": "ask"}))
clk.advance(DEVICE_GONE_S + 1)
R.handle(host, "pat", J({"kind": "room", "admit": "ask"}))
check(f"a screen gone more than {DEVICE_GONE_S} s is taken out, its seats too", "d1" not in R.room("KX49PM").devices
      and [s["id"] for s in R.room("KX49PM").seats] == ["d0.0"])
clk.advance(ROOM_IDLE_S + 1)
out = R.sweep()
check(f"*** a room the host has not touched for {ROOM_IDLE_S // 60} minutes closes ***", len(R) == 0
      and to(out, host) == [{"kind": "closed", "code": "KX49PM", "why": "idle"}], str(out))
R, clk = mk()
h = Conn("h")
op(R, h, "pat")
for _ in range(int(ROOM_MAX_S / 600) + 1):
    clk.advance(600)
    R.handle(h, "pat", J({"kind": "room", "admit": "ask"}))
check(f"and no room lives longer than {ROOM_MAX_S // 3600} hours, touched or not", len(R) == 0)

section("bounds: the rate, the rooms per login")
R, clk = mk()
c = Conn("c")
pongs = sum(1 for _ in range(RATE_BURST + 15) for m in [R.handle(c, "pat", J({"kind": "ping"}))] if m)
check(f"*** a flood: at most {RATE_BURST} in a burst are answered ***", pongs == RATE_BURST, str(pongs))
clk.advance(2)
check("...and a moment later it answers again", R.handle(c, "pat", J({"kind": "ping"})) != [])
R, clk = mk(codes=[f"A{i}2345"[:6].replace("1", "2").replace("0", "3") for i in range(10)])
for i in range(MAX_ROOMS_PER_ACCOUNT):
    op(R, Conn(f"h{i}"), "pat")
out = op(R, Conn("extra"), "pat")
check(f"one login holds at most {MAX_ROOMS_PER_ACCOUNT} rooms", len(R) == MAX_ROOMS_PER_ACCOUNT
      and [m for _, m in out] == [{"kind": "refused", "why": "busy"}], str(out))
check("a dropped connection leaves nothing behind in the rate table", (R.dropped(c), c not in R._buckets)[1])

section("a room offered on a call")
R, clk = mk(table={"may": {("pat", "robin"), ("dana", "robin")}})
host, dana, mal = Conn("host"), Conn("dana"), Conn("mal")
out = op(R, Conn("nope"), "mallory", person="robin")
check("*** opening a call room for a person this login may not use: refused ***", [m for _, m in out]
      == [{"kind": "refused", "why": "not-allowed"}] and len(R) == 0, str(out))
out = op(R, host, "pat", seats=("Robin",), person="robin")
inv = [(t, m) for t, m in out if isinstance(t, tuple)]
check("*** the invitation goes to the people calling that person - built by the server, never a verb ***",
      inv == [(("call", "robin"), {"type": "game-invite", "code": "KX49PM", "game": "quiz_mix", "name": "Robin"})], str(inv))
check("*** somebody who may call that person joins at once (the screen choosing \"on this call\" is the invitation) ***",
      kinds(jn(R, dana, "dana", seats=("Dana",)), dana)[0] == "joined")
check("anybody else: refused, as for any room", [m for _, m in jn(R, mal, "mallory")] == [{"kind": "refused", "why": "no-room"}])
R2, _ = mk(table={"may": {("dana", "robin")}})
op(R2, Conn("h"), "pat")
check("the same login-that-may-call, at a room NOT opened on a call: refused", [m for _, m in jn(R2, Conn("d"), "dana")]
      == [{"kind": "refused", "why": "no-room"}])

section("*** asking a screen to open the game, from the call (2026-10-12) ***")
from game_rooms import CALL_ASK_GAP_S, CallAsks, parse_call_ask  # noqa: E402
from drive import parse_message as drive_parse  # noqa: E402
check("*** the ask carries only the game: a name, a code or a seat on it is dropped ***",
      parse_call_ask({"type": "game-ask", "game": "quiz_mix", "name": "<b>Boss</b>", "code": "KX49PM", "seat": "d0.0"})
      == {"type": "game-ask", "game": "quiz_mix"})
check("a game not on the list, or no game: dropped", parse_call_ask({"type": "game-ask", "game": "poker"}) is None
      and parse_call_ask({"type": "game-ask"}) is None and parse_call_ask({"type": "game-ask", "game": ["quiz_mix"]}) is None
      and parse_call_ask("game-ask") is None)
check("the drive socket's own parser hands it here (and so drops the same things)",
      drive_parse({"type": "game-ask", "game": "quiz_mix", "x": 1}) == {"type": "game-ask", "game": "quiz_mix"}
      and drive_parse({"type": "game-ask", "game": "poker"}) is None)
check("*** an ask is not a verb and not a game kind: it can never become a press or a move ***",
      "game-ask" not in DRIVE_VERBS and "game-ask" not in GAME_KINDS and parse_game(J({"type": "game-ask", "game": "quiz_mix"})) is None
      and parse_game(J({"kind": "game-ask", "game": "quiz_mix"})) is None)
clk = Clock()
A = CallAsks(now=clk)
d1, d2, scr = Conn("d1"), Conn("d2"), Conn("scr")
asked = []
out = A.ask(d1, "driver", {"type": "game-ask", "game": "quiz_mix"}, lambda: asked.append(1) or "  Dana\t <script>")
check("*** a driver's ask goes out rebuilt: the game, and the server's own name for the asker, cleaned ***",
      out == {"type": "game-ask", "game": "quiz_mix", "name": "Dana <script>"}, str(out))
check("*** a SCREEN cannot ask (a screen never makes another screen do anything) ***",
      A.ask(scr, "screen", {"type": "game-ask", "game": "quiz_mix"}) is None)
n_before = len(asked)
check(f"*** asked again within {CALL_ASK_GAP_S} s: dropped, and the name is not even looked up ***",
      A.ask(d1, "driver", {"type": "game-ask", "game": "quiz_mix"}, lambda: asked.append(1) or "Dana") is None
      and len(asked) == n_before)
check("...another caller's socket is counted on its own", A.ask(d2, "driver", {"type": "game-ask", "game": "quiz_mix"}) is not None)
clk.advance(CALL_ASK_GAP_S)
check("...and after the gap the first may ask again", A.ask(d1, "driver", {"type": "game-ask", "game": "quiz_mix"}) is not None)
check("a name that cannot be read: the ask still goes, with no name",
      CallAsks(now=clk).ask(d1, "driver", {"type": "game-ask", "game": "quiz_mix"}, lambda: 1 / 0) == {"type": "game-ask", "game": "quiz_mix", "name": ""})
check("a message that is not an ask (a verb that got this far): nothing", A.ask(d2, "driver", {"type": "verb", "verb": "select"}) is None)
A.left(d1)
A.left(d2)
check("a socket that goes is forgotten: nothing kept", len(A) == 0)

section("*** Word Builder together (2026-10-12): the same wire, held to the least that game needs ***")
from game_rooms import GAME_CATEGORY, GAME_POINTS, GAMES, held_category, held_points  # noqa: E402
WB = GAME_CATEGORY["word_builder"]
check("*** word_builder is a game a room may be for, and one a caller may ask for ***", "word_builder" in GAMES
      and parse_call_ask({"type": "game-ask", "game": "word_builder", "name": "x"}) == {"type": "game-ask", "game": "word_builder"}
      and CallAsks(now=Clock()).ask(Conn("w"), "driver", {"type": "game-ask", "game": "word_builder"}, lambda: "Dana")
      == {"type": "game-ask", "game": "word_builder", "name": "Dana"})
check("a Word Builder room's one category is fixed here, with no room for text from a page",
      WB == {"group": "words", "id": "word_builder", "label": "Word builder"} and GAME_POINTS["word_builder"] == 1)
check("Quiz mix is untouched: its own categories pass, up to three points",
      held_category("quiz_mix", CAT) == CAT and held_points("quiz_mix", True, 3) == 3 and GAME_POINTS["quiz_mix"] == MAX_POINTS)
check("held_points: never any for a wrong answer, at most the game's own for a right one",
      held_points("word_builder", False, 1) == 0 and held_points("word_builder", True, 3) == 1 and held_points("word_builder", True, 0) == 0)
R, clk = mk()
wh, wd = Conn("wb-host"), Conn("wb-phone")
out = R.handle(wh, "pat", J({"kind": "room", "open": {"game": "word_builder", "seats": [{"name": "Pat"}]}}))
check("a Word Builder room opens", kinds(out, wh)[:1] == ["opened"] and R.room("KX49PM").game == "word_builder", str(out))
jn(R, wd, "pat", seats=("Sam",))
# The host tries to put the letters (and a word) into the category's label: the server's own label goes instead.
sneaky = {"group": "trivia", "id": "trivia:space", "label": "C, A, T - try CAT"}
out = R.handle(wh, "pat", J({"kind": "turn", "seat": "d1.0", "serial": 1, "round": 1, "category": sneaky}))
t_ = to(out, wd)
check("*** a Word Builder turn reaches the other screen with the room's own category - never the host's text ***",
      t_ == [{"kind": "turn", "seat": "d1.0", "serial": 1, "round": 1, "category": WB}], str(t_))
check("...and nothing of it is kept but that (the room's turn record carries the fixed category)",
      R.room("KX49PM").turn["category"] == WB, str(R.room("KX49PM").turn))
out = R.handle(wh, "pat", J({"kind": "room", "state": {"phase": "playing", "round": 1, "rounds": 5, "turn": "d1.0",
                                                     "category": sneaky, "totals": {"d0.0": 1}}}))
views = [m for _, m in out if m.get("kind") == "room"]
check("*** the host's table, as every screen sees it: the fixed category, the host's label gone ***",
      views and all(v["state"]["category"] == WB for v in views) and "CAT" not in J(views), J(views)[:300])
out = R.handle(wd, "pat", J({"kind": "answer", "seat": "d1.0", "serial": 1, "category": {"group": "words", "id": "x"},
                             "right": True, "points": 3, "word": "cat", "letters": ["c", "a", "t"], "bonus": True}))
a_ = to(out, wh)
check("*** a Word Builder answer: seat, serial, the fixed category, right, ONE point - no word, no letters, no bonus ***",
      a_ == [{"kind": "answer", "seat": "d1.0", "serial": 1, "category": {"group": "words", "id": "word_builder"},
              "right": True, "points": 1}], str(a_))
R.handle(wh, "pat", J({"kind": "turn", "seat": "d1.0", "serial": 2, "round": 1, "category": WB}))
out = R.handle(wd, "pat", J({"kind": "answer", "seat": "d1.0", "serial": 2, "category": WB, "right": False, "points": 1}))
check("a word not found earns nothing, whatever the screen claims", [m["points"] for m in to(out, wh)] == [0], str(out))
R.handle(wh, "pat", J({"kind": "turn", "seat": "d1.0", "serial": 3, "round": 2, "category": WB}))
clk.advance(TURN_MAX_S + 1)
sk = [m for m in to(R.sweep(), wh) if m.get("kind") == "answer"]
check("a Word Builder turn nobody answers is skipped by the same clock, with the fixed category",
      sk and sk[0]["skipped"] is True and sk[0]["category"] == {"group": "words", "id": "word_builder"} and sk[0]["points"] == 0, str(sk))
R2, _c2 = mk()
qh, qd = Conn("q-host"), Conn("q-phone")
op(R2, qh, "pat")
jn(R2, qd, "pat")
R2.handle(qh, "pat", J({"kind": "turn", "seat": "d1.0", "serial": 1, "round": 1, "category": {**CAT, "label": "Space"}}))
out = R2.handle(qd, "pat", J({"kind": "answer", "seat": "d1.0", "serial": 1, "category": {"group": "math", "id": "math"}, "right": True, "points": 3}))
check("...and a Quiz mix room next to it still carries its own categories and three points",
      [m["points"] for m in to(out, qh)] == [3] and R2.room("KX49PM").turn is None, str(out))

# ---------------------------------------------------------------------------------------------- HTTP
section("*** the real socket, end to end ***")
tmp = tempfile.mkdtemp(prefix="nimrod_games_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "games_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
from starlette.websockets import WebSocketDisconnect  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)


def H(u):
    return {"X-Dev-User": u}


def ticket(u):
    r = c.post("/api/game/ticket", headers=H(u))
    return r.json()["ticket"]


def until(ws, kind, n=12):
    for _ in range(n):
        m = ws.receive_json()
        if m.get("kind") == kind or m.get("type") == kind:
            return m
    return None


def quiet(ws, *, drive=False):
    """Nothing is queued for this socket: a ping's pong is the very next thing it hears."""
    ws.send_text(J({"type": "ping"} if drive else {"kind": "ping"}))
    m = ws.receive_json()
    return m.get("kind") == "pong" or m.get("type") == "pong", m


try:
    with c.websocket_connect("/api/game?t=nonsense") as ws:
        ws.receive_json()
    check("no ticket: no socket", False)
except WebSocketDisconnect as e:
    check("*** no ticket: no socket (4401, \"get a fresh ticket\") ***", e.code == 4401, str(e.code))
tk = ticket("pat")
with c.websocket_connect(f"/api/game?t={tk}") as ws:
    ws.send_text(J({"kind": "ping"}))
    check("a ticket opens one socket", ws.receive_json() == {"kind": "pong"})
try:
    with c.websocket_connect(f"/api/game?t={tk}") as ws:
        ws.receive_json()
    check("a ticket used twice", False)
except WebSocketDisconnect as e:
    check("*** and only one: a replayed ticket buys nothing ***", e.code == 4401)

with c.websocket_connect(f"/api/game?t={ticket('pat')}") as tvws, c.websocket_connect("/api/game/guest", headers=H("pat")) as gws:
    tvws.send_text(J(PO)); pcode = until(tvws, "opened")["code"]
    gws.send_text(J({"kind": "room", "open": {"game": "quiz_mix", "seats": [{"name": "A"}]}}))
    check("*** the guests' door ignores a sign-in sent with it, and opens nothing ***", quiet(gws)[0])
    gws.send_text(J({"kind": "join", "code": pcode, "seats": [{"name": "Ann"}]}))
    until(gws, "waiting"); until(tvws, "room"); wv = until(tvws, "room")
    check("a guest asks over the real socket", wv["waiting"][0]["guest"] is True and wv["waiting"][0]["names"] == ["Ann"], str(wv))
    tvws.send_text(J({"kind": "admit", "id": wv["waiting"][0]["id"], "yes": True}))
    jm = until(gws, "joined")
    check("...and is let in", bool(jm))
    import identity as _id
    plain, _was = TestClient(appmod.app), _id._is_prod
    _id._is_prod = lambda: True                # as on the real site: a dev run signs everybody in
    got = [plain.request(mt, u, headers={"Authorization": f"Bearer {jm['key']}", "X-Device-Key": jm["key"]}).status_code
           for mt, u in (("GET", "/api/people"), ("POST", "/api/game/ticket"))]
    _id._is_prod = _was
    check("*** their pass is no sign-in: the site refuses it ***", all(x in (401, 403) for x in got), str(got))
    check("...nor a ticket to the other sockets", not appmod._game_tickets.redeem(jm["key"], appmod.GAME_TICKET_SCOPE))
    gws.send_text("x" * (MAX_GAME_BYTES + 1))
    try:
        for _ in range(20):
            gws.receive_json()
        check("a frame too big ends that guest's socket", False)
    except WebSocketDisconnect:
        check("a frame too big ends that guest's socket", True)
    tvws.send_text(J({"kind": "leave"})); until(tvws, "closed")
UV = ["uvicorn", "app:app", "--port", "1"]
SZ, QU = ["--ws-max-size", "131072"], ["--ws-max-queue", "1"]
check("*** the guests' door is shut on the real site until what a socket may hold is limited ***", appmod._guest_door(UV + SZ + QU, True) and appmod._guest_door(UV + ["--ws-max-size=131072", "--ws-max-queue=1"], True)
      and not any(appmod._guest_door(UV + x, True) for x in ([], SZ, QU, QU + ["--ws-max-size", "16777216"], SZ + ["--ws-max-queue", "32"], SZ + ["--ws-max-queue", "0"], SZ + ["--ws-max-queue"])))
_yaml = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "render.yaml"), encoding="utf-8").read()
_start = next(x for x in _yaml.splitlines() if x.strip().startswith("startCommand:")).split()
from drive import MAX_SIGNAL_BYTES  # noqa: E402
_given = "--ws-max-size" in _start
check("the site's own start command: the door is open only with limits, and they have room for the largest message a call sends",
      appmod._guest_door(_start, True) == _given and (not _given or int(_start[_start.index("--ws-max-size") + 1]) >= 2 * MAX_SIGNAL_BYTES))
with c.websocket_connect("/api/game/guest") as ws:
    try:
        for _ in range(G.GUEST_FRAMES_PER_S * 3):
            ws.send_text("{}")
        while True:
            ws.receive_json()
    except WebSocketDisconnect:
        check("a guest's socket that floods is closed", True)
_door, appmod._guest_door = appmod._guest_door, lambda *a: False
try:
    check("a phone with no account is told the door is shut, not left waiting", c.get("/api/game/guest").json() == {"open": False})
    try:
        with c.websocket_connect("/api/game/guest") as ws:
            ws.receive_json()
        check("*** and nothing comes in by it ***", False)
    except WebSocketDisconnect:
        check("*** and nothing comes in by it ***", True)
finally:
    appmod._guest_door = _door
check("...and open again, says so, and nothing more", c.get("/api/game/guest").json() == {"open": True})
_shut = GameRooms(relation=lambda *a: None, guest_door=lambda: False)
_v = next(p for _, p in _shut.handle("tv", "pat", J(PO)) if p["kind"] == "room")
check("the TV is told it cannot let guests ask", _v["guests"] is None, str(_v))
check("no guest socket is still counted", not appmod._guest_socks, str(appmod._guest_socks))
_socks = [c.websocket_connect("/api/game/guest") for _ in range(G.MAX_GUESTS_PER_ADDRESS)]
for x in _socks:
    x.__enter__()
try:
    with c.websocket_connect("/api/game/guest") as ws:
        ws.receive_json()
    check("one address too many", False)
except WebSocketDisconnect as e:
    check("*** one address can hold only so many ***", e.code == 4429, str(e.code))
for x in _socks:
    x.__exit__(None, None, None)

robin = c.post("/api/people", json={"name": "Robin"}, headers=H("pat")).json()["id"]
with c.websocket_connect(f"/api/game?t={ticket('pat')}") as hostws, \
        c.websocket_connect(f"/api/game?t={ticket('pat')}") as phonews, \
        c.websocket_connect(f"/api/game?t={ticket('jamie')}") as oscws:
    hostws.send_text(J({"kind": "room", "open": {"game": "quiz_mix", "seats": [{"name": "Pat"}]}}))
    op_ = until(hostws, "opened")
    code = op_["code"]
    until(hostws, "room")
    check("Pat's screen opens a room and is told its code", op_ and len(code) == 6)
    phonews.send_text(J({"kind": "join", "code": code, "seats": [{"name": "Sam"}]}))
    check("*** Pat's phone (same login) joins by code ***", until(phonews, "joined") is not None)
    until(hostws, "room")
    oscws.send_text(J({"kind": "join", "code": code, "seats": [{"name": "Jamie"}]}))
    m = oscws.receive_json()
    check("*** Jamie, not connected to Pat: refused as for a code that does not exist ***",
          m == {"kind": "refused", "why": "no-room"}, str(m))
    ok, m = quiet(hostws)
    check("...and Pat's screen hears nothing about it", ok, str(m))
    # Pat and Jamie connect (claims.py's "Connect with someone").
    tok = c.post("/api/connect/invites", json={}, headers=H("pat")).json()["token"]
    c.post("/api/invites/accept", json={"token": tok}, headers=H("jamie"))
    oscws.send_text(J({"kind": "join", "code": code, "seats": [{"name": "Jamie"}]}))
    check("connected now: Jamie waits for Pat", until(oscws, "waiting") is not None)
    hv = until(hostws, "room")
    check("*** Pat's screen sees who wants in ***", hv and hv["waiting"] and hv["waiting"][0]["names"] == ["Jamie"], str(hv))
    oscws.send_text(J({"kind": "room", "state": {"phase": "done", "round": 99}}))
    ok, _ = quiet(oscws)
    ok2, m = quiet(hostws)
    check("*** a guest's attempt to change the table reaches nobody ***", ok and ok2, str(m))
    oscws.send_text("x" * (MAX_GAME_BYTES + 10))
    ok, m = quiet(oscws)
    check("an oversized frame is dropped, and the socket carries on", ok, str(m))
    hostws.send_text(J({"kind": "admit", "id": hv["waiting"][0]["id"], "yes": True}))
    j_ = until(oscws, "joined")
    check("*** Pat lets Jamie in ***", j_ is not None and j_["you"] == "d2", str(j_))
    rv = until(hostws, "room")
    check("three seats, three where-they-are", [s["device"] for s in rv["seats"]] == ["d0", "d1", "d2"], str(rv["seats"]))
    hostws.send_text(J({"kind": "turn", "seat": "d2.0", "serial": 1, "round": 1, "category": CAT}))
    t_ = until(oscws, "turn")
    check("the turn reaches Jamie's screen", t_ and t_["seat"] == "d2.0", str(t_))
    until(phonews, "room")
    until(phonews, "room")
    ok, m = quiet(phonews)
    check("...and not Pat's phone", ok, str(m))
    oscws.send_text(J({"kind": "answer", "seat": "d2.0", "serial": 1, "category": {"group": "math", "id": "math"},
                       "right": True, "points": 3, "rating": 1500}))
    a_ = until(hostws, "answer")
    check("*** Jamie's answer reaches Pat's screen: the five fields, nothing of Jamie's ladder ***",
          a_ == {"kind": "answer", "seat": "d2.0", "serial": 1, "category": {"group": "math", "id": "math"},
                 "right": True, "points": 3}, str(a_))
    hostws.send_text(J({"kind": "leave"}))
    check("Pat ends it: Jamie's screen is told", until(oscws, "closed") is not None)
    check("...and Pat's phone", until(phonews, "closed") is not None)

section("*** on a call: the invitation reaches the CALLER on the drive socket, never a screen ***")
appmod.store.create_link("pat", "dana", "pat")        # a grant is for somebody connected (row 2.914)
c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": "dana"}, headers=H("pat"))


def drive_ws(u, role):
    t = c.post(f"/api/drive/ticket/{robin}", headers=H(u)).json()["ticket"]
    return c.websocket_connect(f"/api/drive/{robin}?t={t}&role={role}")


with drive_ws("pat", "screen") as screenws, drive_ws("dana", "driver") as callerws, \
        c.websocket_connect(f"/api/game?t={ticket('pat')}") as hostws, \
        c.websocket_connect(f"/api/game?t={ticket('dana')}") as danaws, \
        c.websocket_connect(f"/api/game?t={ticket('mallory')}") as malws:
    until(screenws, "presence")
    until(callerws, "presence")
    until(screenws, "presence")
    hostws.send_text(J({"kind": "room", "open": {"game": "quiz_mix", "seats": [{"name": "Robin"}], "person": robin}}))
    code = until(hostws, "opened")["code"]
    until(hostws, "room")
    inv = until(callerws, "game-invite")
    check("*** the caller's page is told: a game, its code, who it is with ***",
          inv == {"type": "game-invite", "code": code, "game": "quiz_mix", "name": "Robin"}, str(inv))
    ok, m = quiet(screenws, drive=True)
    check("*** the screen in that room hears nothing (no verb, no signal, no invitation) ***", ok, str(m))
    danaws.send_text(J({"kind": "join", "code": code, "seats": [{"name": "Dana"}]}))
    check("*** the caller joins at once: may call that screen, and the screen offered the game to the call ***",
          until(danaws, "joined") is not None)
    until(hostws, "room")
    appmod.store.create_link("pat", "quinn-c", "pat")
    with c.websocket_connect(f"/api/game?t={ticket('quinn-c')}") as quinnws:
        quinnws.send_text(J({"kind": "join", "code": code, "seats": [{"name": "Q"}]}))
        check("*** connected, but not on the call: waits for the host's yes ***", quinnws.receive_json().get("kind") == "waiting")
        until(hostws, "room")
    until(hostws, "room")
    malws.send_text(J({"kind": "join", "code": code, "seats": [{"name": "M"}]}))
    check("somebody who may not call it: refused", malws.receive_json() == {"kind": "refused", "why": "no-room"})
    hostws.send_text(J({"kind": "room", "open": {"game": "quiz_mix", "seats": [{"name": "X"}], "person": "nobodyatall1"}}))
    ok, m = quiet(hostws)
    check("(a second open on the same socket is ignored)", ok, str(m))
with c.websocket_connect(f"/api/game?t={ticket('mallory')}") as malws:
    malws.send_text(J({"kind": "room", "open": {"game": "quiz_mix", "seats": [{"name": "M"}], "person": robin}}))
    m = malws.receive_json()
    check("*** a login that may not use that person's screens cannot open a call room for it ***",
          m == {"kind": "refused", "why": "not-allowed"}, str(m))
check("every socket closed: no connections left behind", appmod._games.connections() == 0, str(appmod._games.connections()))
check("...the call room waits for its host to come back (a wifi blip), so it is still there for now", len(appmod._games) == 1)
import time as _time  # noqa: E402
appmod._games._now = lambda: _time.monotonic() + HOST_GONE_S + 1
appmod._games.sweep()
check("*** and once the host has been gone long enough, nothing is left at all ***", len(appmod._games) == 0)

section("*** from the call: the CALLER asks, the SCREEN hears it - rebuilt, once per gap, never from a watcher ***")
with drive_ws("pat", "screen") as screenws, drive_ws("dana", "driver") as callerws:
    until(screenws, "presence")
    until(callerws, "presence")
    until(screenws, "presence")
    callerws.send_text(J({"type": "game-ask", "game": "quiz_mix", "name": "The Boss", "code": "KX49PM"}))
    a_ = until(screenws, "game-ask")
    check("*** the screen is asked: the game, and the asker's name as the site knows it (not the page's) ***",
          a_ is not None and a_["game"] == "quiz_mix" and a_.get("name") != "The Boss" and set(a_) == {"type", "game", "name"}, str(a_))
    ok, m = quiet(callerws, drive=True)
    check("*** the ask goes to the screens only: the caller hears nothing back ***", ok, str(m))
    callerws.send_text(J({"type": "game-ask", "game": "quiz_mix"}))
    ok, m = quiet(screenws, drive=True)
    check(f"*** asked again at once: dropped (one ask per {CALL_ASK_GAP_S} s) ***", ok, str(m))
    callerws.send_text(J({"type": "game-ask", "game": "poker"}))
    screenws.send_text(J({"type": "game-ask", "game": "quiz_mix"}))
    ok, m = quiet(screenws, drive=True)
    ok2, m2 = quiet(callerws, drive=True)
    check("a game not on the list, and a SCREEN asking: nobody hears anything", ok and ok2, f"{m} {m2}")
t_ = c.post(f"/api/drive/ticket/{robin}", headers=H("dana")).json()["ticket"]
with drive_ws("pat", "screen") as screenws, c.websocket_connect(f"/api/drive/{robin}?t={t_}&role=driver&follow=1") as watchws:
    until(screenws, "presence")
    watchws.send_text(J({"type": "game-ask", "game": "quiz_mix"}))
    screenws.send_text(J({"type": "ping"}))
    heard = []
    for _ in range(12):
        m = screenws.receive_json()
        heard.append(m.get("type"))
        if m.get("type") == "pong":
            break
    check("*** a socket that only watches (or waits to be let see) cannot ask: seeing never starts a game ***",
          "pong" in heard and "game-ask" not in heard, str(heard))
t_m = c.post(f"/api/drive/ticket/{robin}", headers=H("mallory"))
check("*** a login that may not use that screen cannot even get a drive ticket for it ***", t_m.status_code in (401, 403), str(t_m.status_code))
check("every drive socket closed: no asks remembered", len(appmod._call_asks) == 0, str(len(appmod._call_asks)))

section("*** Word Builder from the call, end to end: asked, opened on the call, a turn each way, nothing stored ***")
SENTINEL = "zqxwordzq"   # what a person typed, as far as this test is concerned: it must never reach the database
with drive_ws("pat", "screen") as screenws, drive_ws("dana", "driver") as callerws, \
        c.websocket_connect(f"/api/game?t={ticket('pat')}") as hostws, \
        c.websocket_connect(f"/api/game?t={ticket('dana')}") as danaws:
    until(screenws, "presence")
    until(callerws, "presence")
    until(screenws, "presence")
    callerws.send_text(J({"type": "game-ask", "game": "word_builder"}))
    a_ = until(screenws, "game-ask")
    check("*** the caller asks for Word Builder: the screen hears it, rebuilt ***", a_ is not None and a_["game"] == "word_builder"
          and set(a_) == {"type", "game", "name"}, str(a_))
    # The screen opens a call room for Word Builder, as it does for Quiz mix.
    hostws.send_text(J({"kind": "room", "open": {"game": "word_builder", "seats": [{"name": "Robin"}], "person": robin}}))
    code = until(hostws, "opened")["code"]
    until(hostws, "room")
    inv = until(callerws, "game-invite")
    check("*** the caller's page is handed the Word Builder room's code (server-built) ***",
          inv == {"type": "game-invite", "code": code, "game": "word_builder", "name": "Robin"}, str(inv))
    danaws.send_text(J({"kind": "join", "code": code, "seats": [{"name": "Dana"}]}))
    check("the caller joins at once", until(danaws, "joined") is not None)
    until(hostws, "room")
    hostws.send_text(J({"kind": "turn", "seat": "d1.0", "serial": 1, "round": 1,
                        "category": {"group": "words", "id": "word_builder", "label": f"letters {SENTINEL}"}}))
    t_ = until(danaws, "turn")
    check("*** the turn reaches the caller with the room's own category ***", t_ and t_["category"] == GAME_CATEGORY["word_builder"], str(t_))
    danaws.send_text(J({"kind": "answer", "seat": "d1.0", "serial": 1, "category": {"group": "words", "id": "word_builder"},
                        "right": True, "points": 1, "word": SENTINEL}))
    a_ = until(hostws, "answer")
    check("*** the caller's word comes back as one point - and not the word ***",
          a_ == {"kind": "answer", "seat": "d1.0", "serial": 1, "category": {"group": "words", "id": "word_builder"},
                 "right": True, "points": 1}, str(a_))
    hostws.send_text(J({"kind": "room", "state": {"phase": "done", "round": 1, "rounds": 1, "turn": None,
                                                 "category": {"group": "words", "id": "word_builder", "label": SENTINEL},
                                                 "totals": {"d0.0": 1, "d1.0": 1}}}))
    v_ = until(danaws, "room")
    check("the end of the game reaches the caller: the table, the fixed category", v_ and v_["state"]["phase"] == "done"
          and v_["state"]["totals"] == {"d0.0": 1, "d1.0": 1} and v_["state"]["category"] == GAME_CATEGORY["word_builder"], str(v_))
    hostws.send_text(J({"kind": "leave"}))
    until(danaws, "closed")
db_bytes = b""
for f in os.listdir(tmp):
    with open(os.path.join(tmp, f), "rb") as fh:
        db_bytes += fh.read()
check("*** nothing of the game was written down: the word, the label - not in the database or its journal ***",
      len(db_bytes) > 0 and SENTINEL.encode() not in db_bytes, str(len(db_bytes)))
appmod._games.sweep()
check("the Word Builder room is gone with its host; no sockets left behind", appmod._games.connections() == 0, str(appmod._games.connections()))

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
