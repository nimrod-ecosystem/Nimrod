"""test_seats.py - one person, seen from two logins (seats.py, row 2.747): the rules, then the routes.

    python test_seats.py
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import seats  # noqa: E402

PASS, FAIL = 0, 0


def check(name, ok, detail=""):
    global PASS, FAIL
    PASS, FAIL = PASS + bool(ok), FAIL + (not ok)
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok or detail == "" else f"   {detail}"))


print("\n== the rules ==")
doc = {"ladder": {"players": {"person:aaa": {"name": "Gran", "games": {"trivia": {"n": 4}}}}}, "start": "medium"}
check("the player's id is swapped, and back again is the same", "person:bbb" in seats.translate(doc, "aaa", "bbb")["ladder"]["players"]
      and seats.translate(seats.translate(doc, "aaa", "bbb"), "bbb", "aaa") == doc)
m = seats.mixed({"theme": "old", "bindings": [1], "kid": True}, {"theme": "winter", "bindings": [2], "speechUrl": "x", "kid": False})
check("*** the look comes from the person; buttons, addresses and the kid setting stay each login's own ***",
      m == {"theme": "winter", "bindings": [1], "kid": True}, m)
check("nothing else is shared", not any(seats.shared(k) for k in ("page", "nimrod-ai", "history-place", "home", "asked", "book-club", "ai-characters", "avatar")))

os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_seats_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c, store = TestClient(appmod.app), appmod.store
H = lambda u: {"X-Dev-User": u}  # noqa: E731
req = lambda m, u, p, b=None: c.request(m, p, json=b, headers=H(u))  # noqa: E731
people = lambda u: req("GET", u, "/api/people").json()["people"]  # noqa: E731
MAK, GRAN, PAL, STR = "acct-maker", "acct-gran", "acct-pal", "acct-str"
for u, n in ((MAK, "Pat"), (PAL, "Sam"), (STR, "Str")):
    req("PATCH", u, f"/api/people/{people(u)[0]['id']}", {"name": n})
mine = people(MAK)[0]["id"]
gran = req("POST", MAK, "/api/people", {"name": "Gran"}).json()["id"]
get = lambda u, p, k: req("GET", u, f"/api/people/{p}/state/{k}").json()  # noqa: E731


def put(u, p, k, data, base=None):
    return req("PUT", u, f"/api/people/{p}/state/{k}", {"data": data, "base_version": get(u, p, k)["version"] if base is None else base})


ladder = lambda pid, n: {"ladder": {"v": 1, "players": {f"person:{pid}": {"name": "Gran", "games": {"trivia": {"rating": 900, "n": n}}}}}}  # noqa: E731
answers = lambda d: [(k, g["games"]["trivia"]["n"]) for k, g in d["data"].get("ladder", {}).get("players", {}).items()]  # noqa: E731
put(MAK, gran, "ratings", ladder(gran, 5))
put(MAK, gran, "input-bindings", {"theme": "winter", "bindings": [{"b": 1}], "screenPeople": []})


def hand_over(who, **kw):
    tok = req("POST", MAK, f"/api/people/{gran}/invites", {"shares": [{"person_id": mine, "messages": True}]}).json()["token"]
    return req("POST", who, "/api/invites/accept", {"token": tok, **kw})


print("\n== off until they say yes ==")
check("she takes it over, saying nothing about it", hand_over(GRAN).status_code == 200)
g = people(GRAN)[0]["id"]
card = next(p["id"] for p in people(GRAN) if p["name"] == "Pat")
row = lambda: next(p for p in people(MAK) if p["id"] == gran)  # noqa: E731
put(GRAN, g, "ratings", ladder(g, 9))
put(GRAN, g, "input-bindings", {"theme": "ocean", "bindings": [{"b": 2}]})
check("*** nothing is shared, either way ***", answers(get(MAK, gran, "ratings")) == [(f"person:{gran}", 5)]
      and get(MAK, gran, "input-bindings")["data"]["theme"] == "winter" and row()["set_up_theirs"] is False)
check("the maker cannot turn it on for her", req("PUT", MAK, f"/api/people/{gran}/set-up", {"on": True}).status_code == 200
      and row()["set_up_theirs"] is False and answers(get(MAK, gran, "ratings"))[0][1] == 5)
req("PUT", MAK, f"/api/people/{gran}/set-up", {"on": False})
check("a stranger cannot, on her card or on hers", req("PUT", STR, f"/api/people/{card}/set-up", {"on": True}).status_code == 404)

print("\n== on ==")
on = req("PUT", GRAN, f"/api/people/{card}/set-up", {"on": True})
check("she turns it on, on his card", on.status_code == 200 and on.json()["on"] is True and on.json()["changes"] == [] and row()["set_up_theirs"] is True, on.text)
check("*** her levels show on his side, under the id his side knows ***", answers(get(MAK, gran, "ratings")) == [(f"person:{gran}", 9)], get(MAK, gran, "ratings"))
check("*** a game played on his side counts on hers ***", put(MAK, gran, "ratings", ladder(gran, 10)).status_code == 200
      and answers(get(GRAN, g, "ratings")) == [(f"person:{g}", 10)])
check("...and one on hers counts on his", put(GRAN, g, "ratings", ladder(g, 11)).status_code == 200 and answers(get(MAK, gran, "ratings"))[0][1] == 11)
old = get(MAK, gran, "ratings")["version"]
put(GRAN, g, "ratings", ladder(g, 12))
stale = put(MAK, gran, "ratings", ladder(gran, 1), base=old)
check("*** a save made before hers is refused, and told what hers is, in his ids ***", stale.status_code == 409
      and answers(stale.json()) == [(f"person:{gran}", 12)] and answers(get(GRAN, g, "ratings"))[0][1] == 12, stale.text)
his = get(MAK, gran, "input-bindings")
check("*** her look, his own buttons ***", his["data"]["theme"] == "ocean" and his["data"]["bindings"] == [{"b": 1}], his)
check("he changes her theme from his side", put(MAK, gran, "input-bindings", {**his["data"], "theme": "night", "bindings": [{"b": 7}]}).status_code == 200)
hers = get(GRAN, g, "input-bindings")["data"]
check("*** hers changes; her buttons do not, and his do ***", hers == {"theme": "night", "bindings": [{"b": 2}]}
      and get(MAK, gran, "input-bindings")["data"]["bindings"] == [{"b": 7}], hers)
ch = req("GET", GRAN, f"/api/people/{card}/set-up").json()
check("*** she sees what he changed, and no login's id is in it ***", [x["keys"] for x in ch["changes"]] == [["theme"]] and ch["name"] == "Pat"
      and MAK not in str(ch), ch)
v = get(MAK, gran, "input-bindings")
put(GRAN, g, "input-bindings", {**hers, "theme": "forest"})
r = put(MAK, gran, "input-bindings", {**v["data"], "bindings": [{"b": 8}]}, base=v["version"])
check("*** his page, open since before her change, cannot put the old theme back ***", r.status_code == 409 and r.json()["data"]["theme"] == "forest"
      and get(GRAN, g, "input-bindings")["data"]["theme"] == "forest", r.text)
put(GRAN, g, "input-bindings", {**get(GRAN, g, "input-bindings")["data"], "speechRemote1Url": "http://private", "kid": True})
seen = get(MAK, gran, "input-bindings")["data"]
check("*** nothing else on that row reaches him ***", "speechRemote1Url" not in seen and "kid" not in seen, seen)
r = put(MAK, gran, "input-bindings", {**seen, "speechRemote1Url": "http://mine"})
check("...nor does his reach hers", r.status_code == 200 and get(GRAN, g, "input-bindings")["data"]["speechRemote1Url"] == "http://private")

print("\n== only this, only him ==")
put(GRAN, g, "home", {"openOn": "home"})
put(GRAN, g, "nimrod-ai", {"notes": ["mine"]})
check("*** her notes, her Home and her history stay hers ***", get(MAK, gran, "home")["data"] == {} and get(MAK, gran, "nimrod-ai")["data"] == {}
      and req("GET", MAK, f"/api/people/{g}/state/ratings").status_code == 404 and req("GET", MAK, f"/api/people/{g}/history").status_code == 404)
tok = req("POST", GRAN, "/api/connect/invites", {"shares": [{"person_id": g, "messages": True}]}).json()["token"]
req("POST", PAL, "/api/invites/accept", {"token": tok})
pal = next(p["id"] for p in people(PAL) if p["name"] == "Gran")
check("*** another friend of hers gets none of it ***", get(PAL, pal, "ratings")["data"] == {} and "theme" not in get(PAL, pal, "input-bindings")["data"])
put(PAL, pal, "input-bindings", {"theme": "pink"})
check("...and changes nothing of hers", get(GRAN, g, "input-bindings")["data"]["theme"] == "forest")
store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_seat_key_1', ?, 'S', '2026-01-01')", (GRAN,))
store._conn.commit()
r = c.put(f"/api/people/{pal and next(p['id'] for p in people(GRAN) if p['name'] == 'Sam')}/set-up", json={"on": True}, headers={"X-Device-Key": "nk_test_seat_key_1"})
check("*** a screen in her room cannot turn it on ***", r.status_code == 403 and r.json()["error"] == "screen", r.text)

print("\n== stopping ==")
check("she stops it", req("PUT", GRAN, f"/api/people/{card}/set-up", {"on": False}).json()["on"] is False)
check("*** his side shows what it had of its own from before, and hers is whole ***", answers(get(MAK, gran, "ratings")) == [(f"person:{gran}", 5)]
      and get(MAK, gran, "input-bindings")["data"]["theme"] == "winter" and answers(get(GRAN, g, "ratings"))[0][1] == 12)
put(MAK, gran, "ratings", ladder(gran, 99))
check("...and his no longer reaches hers", answers(get(GRAN, g, "ratings"))[0][1] == 12)
req("PUT", GRAN, f"/api/people/{card}/set-up", {"on": True})
req("DELETE", GRAN, f"/api/people/{card}/link")
check("*** Stop sharing ends it too ***", answers(get(MAK, gran, "ratings")) == [(f"person:{gran}", 99)] and answers(get(GRAN, g, "ratings"))[0][1] == 12)
check("connecting again does not bring it back", hand_over(GRAN).status_code == 200 and row()["set_up_theirs"] is False)

print("\n== said yes to on the way in ==")
req("DELETE", GRAN, f"/api/people/{next(p['id'] for p in people(GRAN) if p['name'] == 'Pat')}/link")
NEW = "acct-new"
check("a brand new login takes it over with a yes", hand_over(NEW, set_up=True).status_code == 200 and row()["set_up_theirs"] is True)
n = people(NEW)[0]["id"]
check("*** levels earned before the handover are hers from the first game ***", answers(get(NEW, n, "ratings")) == [(f"person:{n}", 99)], get(NEW, n, "ratings"))
check("...and the look, with none of his buttons", get(NEW, n, "input-bindings")["data"].get("theme") == "winter" and "bindings" not in get(NEW, n, "input-bindings")["data"])

print(f"\n{PASS} passed, {FAIL} failed")
sys.exit(1 if FAIL else 0)
