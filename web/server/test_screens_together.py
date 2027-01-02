"""Screens that act together (row 2.951; screens_together.py).

    py -3.13 test_screens_together.py
"""
import os
import sys
import tempfile

from drive import parse_message
from screens_together import CLAIM_S, Claims, clean_groups, group_of, groups_view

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


def S(*ids):
    return {"screens": [{"id": i, "name": i} for i in ids]}


section("the groups")
A, B, C, D = "screen-aaa", "screen-bbb", "screen-ccc", "screen-ddd"
check("a screen is in one group at most, and one screen is no group", clean_groups({"groups": [S(A, B), S(B, C)]}) == {"groups": [S(A, B)]})
check("a name is made plain", clean_groups({"groups": [{"screens": [{"id": A, "name": " Den\n <b>TV "}, {"id": B, "x": 1}]}]})["groups"][0]["screens"]
      == [{"id": A, "name": "Den bTV"}, {"id": B, "name": ""}])
for bad in ({"groups": 1}, {"groups": [1]}, {"groups": [{"screens": [{"id": "no spaces"}]}]}, [], {"groups": [S(A, B)] * 21}):
    try:
        clean_groups(bad)
        check("a shape that is not groups is refused", False, bad)
    except ValueError:
        pass
check("a row that is not groups reads as none", groups_view({"groups": 3}) == {"groups": []} == groups_view(None))
check("who a screen acts with", group_of({"groups": [S(A, B), S(C, D)]}, C) == {C, D} and group_of({"groups": [S(A, B)]}, C) == frozenset() == group_of({"groups": [S(A, B)]}, ""))

section("what may cross the wire")
M = {"type": "together", "what": "weather", "run": "run-1234"}
check("rebuilt field by field", parse_message({**M, "op": "at", "step": 3, "topic": "shell/next"}) == {**M, "op": "at", "step": 3})
check("only what is on the list", all(parse_message({**M, "op": "end", **bad}) is None for bad in ({"op": "say"}, {"what": "verb"}, {"run": "<b>"}, {"op": ["end"]}, {"what": {}}, {"run": None})))
check("a step is a small whole number", all(parse_message({**M, "op": "at", "step": s}) is None for s in (-1, 1.5, True, "1", None, 9999)))
check("a start carries data, and not too much of it", parse_message({**M, "op": "start", "data": {"a": 1}})["data"] == {"a": 1}
      and parse_message({**M, "op": "start"}) is None and parse_message({**M, "op": "start", "data": {"a": "x" * 20000}}) is None)

section("the first to be asked")
t = [0.0]
k, g = Claims(now=lambda: t[0]), frozenset({A, B})
check("the first wins and the other does not", k.claim("x", g, "weather", A) and not k.claim("x", g, "weather", B))
check("the same one may ask again", k.claim("x", g, "weather", A))
check("another account is not in the way", k.claim("y", g, "weather", B))
t[0] = CLAIM_S + 1
check("later, the other may", k.claim("x", g, "weather", B))
k.claim("x", g, "weather", B, "new")
k.over("x", g, "weather", "old")
check("an older one ending leaves a newer claim alone", not k.claim("x", g, "weather", A))
k.over("x", g, "weather", "new")
check("ended: anybody may at once", k.claim("x", g, "weather", A))

section("*** the real sockets, end to end ***")
tmp = tempfile.mkdtemp(prefix="nimrod_together_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "together_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
URL = "/api/me/screens-together"


def H(u):
    return {"X-Dev-User": u}


robin = c.post("/api/people", json={"name": "Robin"}, headers=H("pat")).json()["id"]
sam = c.post("/api/people", json={"name": "Sam"}, headers=H("pat")).json()["id"]
lee = c.post("/api/people", json={"name": "Lee"}, headers=H("other")).json()["id"]


def ws_(u, person, device, role="screen"):
    tk = c.post(f"/api/drive/ticket/{person}", headers=H(u)).json()["ticket"]
    return c.websocket_connect(f"/api/drive/{person}?t={tk}&role={role}&screenId={device}&screenName={device}")


def heard(ws, ws_name=""):
    """Everything about acting together that this socket has been sent, up to the answer to a ping."""
    ws.send_json({"type": "ping", "n": 1})
    out = []
    while True:
        m = ws.receive_json()
        if m.get("type") == "pong":
            return out
        if m.get("type") == "together":
            out.append(m)


r = c.get(URL, headers=H("pat")).json()
check("none to begin with", r["data"] == {"groups": []}, r)
# Two screens for two different people of one login, one in no group, and another login's with the SAME ids.
with ws_("pat", robin, A) as a, ws_("pat", sam, B) as b, ws_("pat", robin, C) as x, ws_("other", lee, B) as far:
    on = c.get("/api/me/screens-on", headers=H("pat")).json()["screens"]
    check("the screens that are on, this login's alone", sorted(s["id"] for s in on) == [A, B, C], on)
    a.send_json({**M, "op": "claim"})
    check("in no group: yes, go ahead", [m["yes"] for m in heard(a)] == [True])
    a.send_json({**M, "op": "start", "data": {"n": 1}})
    heard(a)
    check("in no group: nobody else is told", not heard(b) and not heard(x))

    p = c.put(URL, json={"data": {"groups": [S(A, B)]}, "base_version": r["version"]}, headers=H("pat"))
    check("a group is kept", p.status_code == 200 and c.get(URL, headers=H("pat")).json()["data"] == {"groups": [S(A, B)]}, p.text)
    check("another login reads none of it", c.get(URL, headers=H("other")).json()["data"] == {"groups": []})
    check("a shape that is not groups is a 400", c.put(URL, json={"data": {"groups": 1}, "base_version": 1}, headers=H("pat")).status_code == 400)
    check("a save from an old read is a 409", c.put(URL, json={"data": {"groups": []}, "base_version": r["version"]}, headers=H("pat")).status_code == 409)

    a.send_json({**M, "op": "claim"})
    first = heard(a)
    b.send_json({**M, "op": "claim", "run": "run-5678"})
    second = heard(b)
    check("*** both heard it: the first is told yes and the other no ***", first[0]["yes"] is True and second[0]["yes"] is False and second[0]["run"] == "run-5678", (first, second))
    a.send_json({**M, "op": "start", "data": {"n": 1}})
    a.send_json({**M, "op": "at", "step": 2})
    mine = heard(a)
    got = heard(b)
    check("*** the other screen of the group is told, in order, whoever it is for ***", [m["op"] for m in got] == ["start", "at"] and got[0]["data"] == {"n": 1} and got[1]["step"] == 2, got)
    check("...not the one that sent it, nor a screen outside the group", not mine and not heard(x))
    check("*** nor another login's screen with the same id ***", not heard(far))
    b.send_json({**M, "op": "end"})
    heard(b)
    check("either may end it", [m["op"] for m in heard(a)] == ["end"])
    b.send_json({**M, "op": "claim"})
    check("...and then either may be asked", heard(b)[0]["yes"] is True)
    # A screen of the other login, which says it has an id of this group, and one of this login's that is in no group.
    for who, sock in (("another login's screen", far), ("a screen in no group", x)):
        sock.send_json({**M, "op": "start", "data": {"n": 7}})
        sock.send_json({**M, "op": "end"})
        heard(sock)
        check(f"*** {who} cannot start or end anything here ***", not heard(a) and not heard(b))
    appmod.store.create_link("pat", "helper", "pat")
    c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": "helper"}, headers=H("pat"))
    with ws_("helper", robin, B) as h:       # may press Robin's screens, and opens one that says it is B; the groups are the owner's alone
        h.send_json({**M, "op": "start", "data": {"n": 8}})
        h.send_json({**M, "op": "claim"})
        check("*** somebody the owner lets help cannot either, even as a screen ***", not heard(h) and not heard(b))
        a.send_json({**M, "op": "start", "data": {"n": 1}})
        heard(a)
        check("*** ...and is not told what the group shows, though it says it is one of them ***", not heard(h) and len(heard(b)) == 1)
        h2 = c.get("/api/me/screens-on", headers=H("pat")).json()["screens"]
        check("*** the owner is offered only screens of this login ***", sorted(s["id"] for s in h2) == [A, B, C], h2)
        with ws_("helper", robin, D) as h3:
            h4 = c.get("/api/me/screens-on", headers=H("pat")).json()["screens"]
            check("*** ...so a helper's screen with an id of its own is not offered ***", D not in [s["id"] for s in h4], h4)
            heard(h3)
    with ws_("pat", robin, A, role="driver") as d:
        d.send_json({**M, "op": "start", "data": {"n": 9}})
        d.send_json({"type": "ping", "n": 1})
        while d.receive_json().get("type") != "pong":
            pass
        check("somebody helping from a page cannot send it", not heard(b))

os.environ["NIMROD_ENV"] = "prod"
try:
    check("signed out is refused (401)", all(TestClient(appmod.app).get(u).status_code == 401 for u in (URL, "/api/me/screens-on")))
finally:
    os.environ.pop("NIMROD_ENV", None)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
