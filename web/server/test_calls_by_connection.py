"""Being connected lets somebody call, when the invite said so (row 2.914).

    py -3.13 test_calls_by_connection.py

The invite and the join page each carry "may call" (`calls`, `calls_back`), kept with the connection beside messages. It is
worth what a call-only grant is: the screens ring, somebody there answers, and nothing can be driven or seen.
"""
import json
import os
import tempfile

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


from claims import clean_shares  # noqa: E402
from screen_access import perms_for  # noqa: E402

section("the invite's own rule")
rows = [{"id": "me", "home_id": None}, {"id": "r", "home_id": None}]
clean = lambda raw: clean_shares(raw, own_rows=rows, first_person_id="me")  # noqa: E731
check("calls are kept when the page says so", clean([{"person_id": "me", "calls": True}]) == [{"person_id": "me", "messages": True, "calls": True}])
check("*** nothing said about calls, or anything but a real yes: no calls ***",
      all("calls" not in s for raw in (None, ["me"], [{"person_id": "me"}], [{"person_id": "me", "calls": 1}], [{"person_id": "me", "calls": "yes"}],
                                       [{"person_id": "me", "calls": False}]) for s in clean(raw)))

tmp = tempfile.mkdtemp(prefix="nimrod_conncalls_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "conncalls_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["SESSION_SECRET"] = "test-connection-calls-secret"
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
store = appmod.store
OWN, FRIEND, QUIET, STRANGER = "acct-owner", "acct-friend", "acct-quiet", "acct-stranger"
KEY = "nk_test_screen_key_calls"


def H(u):
    return {"X-Dev-User": u}


def people(u):
    return c.get("/api/people", headers=H(u)).json()["people"]


def card(u, name):
    return next((p for p in people(u) if p["name"] == name), {})


def named(u, name):
    pid = people(u)[0]["id"]
    c.patch(f"/api/people/{pid}", json={"name": name}, headers=H(u))
    return pid


def ticket(u, pid):
    return c.post(f"/api/drive/ticket/{pid}", headers=H(u))


def shared(u):
    return {p["person_id"]: p for p in c.get("/api/drive/shared", headers=H(u)).json()["people"]}


pat, sam, quinn = named(OWN, "Pat"), named(FRIEND, "Sam"), named(QUIET, "Quinn")
robin = c.post("/api/people", json={"name": "Robin"}, headers=H(OWN)).json()["id"]
alex = c.post("/api/people", json={"name": "Alex"}, headers=H(OWN)).json()["id"]


def connect(who, shares, **back):
    made = c.post("/api/connect/invites", json={"shares": shares}, headers=H(OWN)).json()
    peeked = c.post("/api/invites/peek", json={"token": made["token"]}, headers=H(who)).json()
    r = c.post("/api/invites/accept", json={"token": made["token"], **back}, headers=H(who))
    check(f"(setup) {who} connects", r.status_code == 200, r.text)
    return made["invite"], peeked


section("before anybody connects")
check("*** nobody can reach them ***", all(ticket(u, p).status_code == 403 for u in (FRIEND, STRANGER) for p in (pat, robin)))

section("*** connected, with calls ticked for Robin and not for Alex ***")
inv, seen = connect(FRIEND, [{"person_id": robin, "calls": True}, {"person_id": alex, "calls": False}], calls_back=True)
check("the invite and the join page both say who may be called", [s["calls"] for s in inv["shares"]] == [True, False]
      and {s["name"]: s["calls"] for s in seen["shares"]} == {"Robin": True, "Alex": False}, str(seen))
check("*** Sam may ring Robin's screens ***", ticket(FRIEND, robin).status_code == 200)
check("*** ...and not Alex's, whom nobody ticked ***", ticket(FRIEND, alex).status_code == 403)
may = c.get(f"/api/drive/may/{robin}", headers=H(FRIEND)).json()
check("*** a call, and nothing else: no driving, and nothing that opens by itself ***",
      may["call"] is True and may["drive"] is False and may["intercom"] is False and may["checkIn"] is False, str(may))
check("*** nor any of Robin's settings ***", c.get(f"/api/people/{robin}/state/input-bindings", headers=H(FRIEND)).status_code == 404)
got = shared(FRIEND)
check("Sam's own list has Robin once, to call", set(got) == {robin} and got[robin]["drive"] is False and got[robin]["connected"] is True
      and got[robin]["name"] == "Robin", str(got))
check("*** the other way: Pat may call Sam, who said yes on the join page ***", ticket(OWN, sam).status_code == 200 and set(shared(OWN)) == {sam})
check("somebody else gets nothing from it", ticket(STRANGER, robin).status_code == 403 and shared(STRANGER) == {})
r = c.get(f"/api/people/{robin}/drive-grants", headers=H(OWN)).json()
check("*** Pat's Remote page says who may call, by name, and it is not a grant ***", r["callers"] == [{"name": "Sam"}] and r["grants"] == [], str(r))
check("...and only for the person they may call", c.get(f"/api/people/{alex}/drive-grants", headers=H(OWN)).json()["callers"] == [])

section("*** an ask nobody saw is not a yes ***")
connect(QUIET, [{"person_id": pat}])
check("*** a page from before this: connected, and no calls either way ***", ticket(QUIET, pat).status_code == 403 and ticket(OWN, quinn).status_code == 403)
check("...messages as before", store.may_capability("messages", actor=QUIET, person_id=pat))


def ring(caller):
    """What Robin's screen is told about one call from `caller`, or None when it does not ring."""
    def drain(ws):
        ws.send_text(json.dumps({"type": "ping", "n": 1}))
        out = []
        for _ in range(200):
            m = ws.receive_json()
            if m.get("type") == "pong":
                return out
            out.append(m)
        return out

    def sock(u, role):
        return c.websocket_connect(f"/api/drive/{robin}?t={ticket(u, robin).json()['ticket']}&role={role}&idle=1")
    with sock(OWN, "screen") as screen, sock(caller, "driver") as d:
        drain(screen), drain(d)
        d.send_text(json.dumps({"type": "press", "slot": "next"}))
        d.send_text(json.dumps({"type": "signal", "signal": {"kind": "offer", "purpose": "call", "session": "cl-0000000000000001",
                                                             "sdp": "v=0\r\n", "from": {"name": "x"}}}))
        drain(d)
        got = drain(screen)
    offers = [m["signal"] for m in got if m.get("type") == "signal" and m["signal"].get("kind") == "offer"]
    return (offers or [None])[-1], [m for m in got if m.get("type") not in ("signal", "presence")]


section("*** a real ring ***")
offer, other = ring(FRIEND)
check("*** the screen rings, says it is Sam, and that Sam may call ***", bool(offer) and offer.get("byName") == "Sam" and offer.get("byMayCall") is True, str(offer))
perms = perms_for({}, FRIEND, OWN, reach=True)
check("*** it does not answer by itself, and Sam may not watch ***", perms["call"] and not (perms["drop_in"] or perms["see"] or perms["check_in"]), str(perms))
check("*** nothing Sam pressed reached the screen ***", other == [], str(other))

section("*** the switch on each side's card ***")
sams = card(OWN, "Sam")
check("Pat's card for Sam says calls are on", sams.get("calls_from_them") is True, str(sams))
check("Sam cannot change it: it is not his card", c.put(f"/api/people/{sams['id']}/calls", json={"on": True}, headers=H(FRIEND)).status_code == 404)
store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES(?, ?, 'S', '2026-01-01T00:00:00Z')", (KEY, OWN))
store._conn.commit()
r = c.put(f"/api/people/{sams['id']}/calls", json={"on": True}, headers={"X-Device-Key": KEY})
check("*** a screen in a room cannot change it, and is told why ***", r.status_code == 403 and bool(r.json().get("text")), r.text)
r = c.put(f"/api/people/{sams['id']}/calls", json={"on": False}, headers=H(OWN))
check("*** off: Sam cannot reach Robin, and messages stay as they were ***", r.json()["calls"] is False and ticket(FRIEND, robin).status_code == 403
      and store.may_capability("messages", actor=FRIEND, person_id=robin), r.text)
check("...and Pat may still call Sam: each side has its own", ticket(OWN, sam).status_code == 200)
r = c.put(f"/api/people/{sams['id']}/calls", json={"on": True}, headers=H(OWN)).json()
check("*** on again, for everybody of Pat's that Sam has, and it says who ***", ticket(FRIEND, robin).status_code == 200 and sorted(r["who"]) == ["Alex", "Robin"], str(r))
c.delete(f"/api/people/{card(FRIEND, 'Alex')['id']}/card", headers=H(FRIEND))
check("one card gone from Sam's page: the call to them goes with it", ticket(FRIEND, alex).status_code == 403 and ticket(FRIEND, robin).status_code == 200)

section("*** May call, unticked on the Remote page, wins ***")
cur = c.get(f"/api/people/{robin}/state/input-bindings", headers=H(OWN)).json()
c.put(f"/api/people/{robin}/state/input-bindings", headers=H(OWN),
      json={"data": {"screenPeople": [{"account": FRIEND, "name": "Sam", "call": False}]}, "base_version": cur.get("version", 0)})
check("*** no call ***", c.get(f"/api/drive/may/{robin}", headers=H(FRIEND)).json()["call"] is False and ring(FRIEND)[0] is None)
cur = c.get(f"/api/people/{robin}/state/input-bindings", headers=H(OWN)).json()
c.put(f"/api/people/{robin}/state/input-bindings", headers=H(OWN), json={"data": {"screenPeople": []}, "base_version": cur.get("version", 0)})

section("a grant as well: listed once, and ending the grant leaves the call")
g = c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": FRIEND}, headers=H(OWN)).json()
got = c.get("/api/drive/shared", headers=H(FRIEND)).json()["people"]
check("Robin is there once, as the grant", [(p["person_id"], p["drive"]) for p in got] == [(robin, True)], str(got))
c.delete(f"/api/people/{robin}/drive-grants/{g['id']}", headers=H(OWN))
check("the grant gone, Sam may still call and not drive", c.get(f"/api/drive/may/{robin}", headers=H(FRIEND)).json()["drive"] is False)

section("*** a grant needs a connection; one given before that keeps working, and is marked ***")
r = c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": "acct-nobody-i-know"}, headers=H(OWN))
check("*** somebody I am not connected with: refused, in words ***", r.status_code == 409 and "Connect with them first" in r.text, r.text)
r = c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": "acct-nobody-i-know", "role": "caller"}, headers=H(OWN))
check("*** ...to call only, the same ***", r.status_code == 409, r.text)
store.add_grant(OWN, robin, "account", "acct-from-before")
c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": FRIEND}, headers=H(OWN))
marks = {g["subject_id"]: g["connected"] for g in c.get(f"/api/people/{robin}/drive-grants", headers=H(OWN)).json()["grants"]}
check("*** an older one is marked, and still works ***", marks == {"acct-from-before": False, FRIEND: True}
      and c.get(f"/api/drive/may/{robin}", headers=H("acct-from-before")).json()["drive"] is True, str(marks))

section("*** Stop sharing ends it, both ways ***")
check("(setup) stopped", c.delete(f"/api/people/{sams['id']}/link", headers=H(OWN)).status_code == 200)
check("*** neither may call the other ***", ticket(FRIEND, robin).status_code == 403 and ticket(OWN, sam).status_code == 403
      and shared(FRIEND) == {} and shared(OWN) == {})
check("*** and the grant to use the screens went with it; the older one to somebody else did not ***",
      [g["subject_id"] for g in c.get(f"/api/people/{robin}/drive-grants", headers=H(OWN)).json()["grants"]] == ["acct-from-before"])
check("...and nobody is listed", c.get(f"/api/people/{robin}/drive-grants", headers=H(OWN)).json()["callers"] == [])

print(f"\n{'ALL PASS' if not failed else 'FAILURES'}: {passed} passed, {failed} failed")
raise SystemExit(1 if failed else 0)
