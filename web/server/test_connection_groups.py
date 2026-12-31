"""Groups of the people a login is connected with, and what an invite to one starts with (row 2.914).

    py -3.13 test_connection_groups.py
"""
import os
import tempfile

from connection_groups import GROUPS_MAX, clean_groups, group_of, groups_of, starters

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


def refused(raw):
    try:
        clean_groups(raw)
        return False
    except ValueError:
        return True


section("the rules, pure")
check("nothing changed yet: the four to start with, calls and messages on, no scores",
      [g["name"] for g in groups_of({})] == ["Family", "Friend", "Doctor or helper", "Somebody else"]
      and all(g["calls"] and g["messages"] and not g["scores"] for g in groups_of(None)))
check("all of them removed is a choice, and stays", groups_of({"groups": []}) == [])
check("*** a group holds a name, calls, messages, and scores, and drops anything else ***",
      clean_groups([{"id": "a", "name": " My   crew ", "calls": True, "autoAnswer": True, "drive": True, "health": True}])
      == [{"id": "a", "name": "My crew", "calls": True, "messages": False, "scores": []}])
check("only a real yes is a yes", clean_groups([{"id": "a", "name": "x", "calls": 1, "messages": "true"}])[0]["calls"] is False)
check("no name, the same name twice, the same id twice, a bad id, too many, not a list: refused",
      all(refused(r) for r in ([{"id": "a", "name": " "}], [{"id": "a", "name": "X"}, {"id": "b", "name": "x"}], [{"id": "a", "name": "X"}, {"id": "a", "name": "Y"}],
                               [{"id": "A b", "name": "X"}], [{"id": f"g{i}", "name": f"g{i}"} for i in range(GROUPS_MAX + 1)], {"a": 1}, ["x"])))
check("a game that stopped sharing costs its tick, not the groups",
      groups_of({"groups": [{"id": "a", "name": "Crew", "scores": ["no-such-game"]}]}) == [{"id": "a", "name": "Crew", "calls": False, "messages": False, "scores": []}])
check("a connection in a group since removed is in none", group_of({"members": {"l1": "gone"}}, "l1") == "" and group_of({"members": {"l1": "family"}}, "l1") == "family")

tmp = tempfile.mkdtemp(prefix="nimrod_conngroups_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "conngroups_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["SESSION_SECRET"] = "test-connection-groups-secret"
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
store = appmod.store
OWN, SAM, LEE, KIM = "acct-owner", "acct-sam", "acct-lee", "acct-kim"
KEY = "nk_test_screen_key_groups"
URL = "/api/me/connection-groups"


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


def view(u=OWN):
    return c.get(URL, headers=H(u)).json()


def count(gid):
    return next((g["people"] for g in view()["groups"] if g["id"] == gid), None)


def save(groups, version=None, headers=None, **more):
    return c.put(URL, json={"groups": groups, "base_version": view()["version"] if version is None else version, **more}, headers=headers or H(OWN))


pat = named(OWN, "Pat")
for who, nm in ((SAM, "Sam"), (LEE, "Lee"), (KIM, "Kim")):
    named(who, nm)


def invite(group="", **body):
    return c.post("/api/connect/invites", json={"shares": [{"person_id": pat, "calls": True}], "group": group, **body}, headers=H(OWN)).json()


def join(who, tok):
    return c.post("/api/invites/accept", json={"token": tok}, headers=H(who))


section("*** an invite made for a group ***")
one = invite("friend")
check("nobody is in it until they join", count("friend") == 0)
seen = c.post("/api/invites/peek", json={"token": one["token"]}, headers=H(SAM)).json()
check("*** the person invited is not told their group ***", "group" not in seen and "friend" not in str(seen).lower(), str(seen))
check("(setup) Sam joins", join(SAM, one["token"]).status_code == 200)
check("*** Sam is in Friend, on Pat's card for Sam, and Sam's side says nothing ***",
      card(OWN, "Sam")["group"] == "friend" and count("friend") == 1 and card(SAM, "Pat")["group"] == "")
two = invite("no-such-group")
check("a group that is not one: the link still works, in no group", join(LEE, two["token"]).status_code == 200 and card(OWN, "Lee")["group"] == "")
fam = invite("family", family=True)
check("*** a family code puts each person in ***", join(KIM, fam["token"]).status_code == 200 and card(OWN, "Kim")["group"] == "family")

section("*** renaming, adding, and removing groups ***")
gs = [{k: g[k] for k in ("id", "name", "calls", "messages", "scores")} for g in view()["groups"]]
gs[0]["name"] = "Close family"
r = save(gs + [{"id": "it", "name": "Computer help", "calls": False, "messages": True}])
check("saved, with one more", r.status_code == 200 and [g["name"] for g in view()["groups"]] == ["Close family", "Friend", "Doctor or helper", "Somebody else", "Computer help"], r.text)
check("*** a new name keeps the people in it ***", card(OWN, "Kim")["group"] == "family" and card(OWN, "Kim")["group_name"] == "Close family" and count("family") == 1)
check("nobody else's groups changed", [g["name"] for g in view(SAM)["groups"]] == [g["name"] for g in starters()])
r = save(gs, version=0)
check("*** an older page cannot undo it: 409, with what is there now ***", r.status_code == 409 and len(r.json()["groups"]) == 5, r.text)
r = save([{"id": "x", "name": ""}])
check("a group with no name is refused, in words", r.status_code == 400 and "name" in r.text, r.text)

section("*** changing a group's ticks ***")
sam_may = lambda: (store.may_capability("call_video", actor=SAM, person_id=pat), store.may_capability("messages", actor=SAM, person_id=pat))  # noqa: E731
gs = [{k: g[k] for k in ("id", "name", "calls", "messages", "scores")} for g in view()["groups"]]
friend = next(g for g in gs if g["id"] == "friend")
friend["calls"] = False
r = save(gs)
check("*** the people already in it keep what they had, unless asked ***", r.json()["changed"] == 0 and sam_may() == (True, True), r.text)
r = save(gs, apply=["friend"])
check("*** asked: Sam may no longer call, and messages stay ***", r.json()["changed"] == 1 and sam_may() == (False, True), r.text)
check("...and nobody outside the group is touched", store.may_capability("call_video", actor=KIM, person_id=pat))

section("*** moving somebody ***")
sams = card(OWN, "Sam")["id"]
put = lambda body, h=None: c.put(f"/api/people/{sams}/group", json=body, headers=h or H(OWN))  # noqa: E731
r = put({"group": "family"})
check("into Close family: the name only", r.json()["group"] == "family" and sam_may() == (False, True) and count("friend") == 0, r.text)
r = put({"group": "family", "apply": True})
check("*** with its ticks, when asked: Sam may call again ***", r.json()["calls"] is True and sam_may() == (True, True), r.text)
check("a group that is gone is said", put({"group": "nope"}).status_code == 404)
check("out of all of them, and nothing they may do changes", put({"group": ""}).json()["group"] == "" and sam_may() == (True, True))
check("*** Sam cannot put himself in one ***", c.put(f"/api/people/{sams}/group", json={"group": "family"}, headers=H(SAM)).status_code == 404)

section("*** a screen in a room changes none of it ***")
store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES(?, ?, 'S', '2026-01-01T00:00:00Z')", (KEY, OWN))
store._conn.commit()
room = {"X-Device-Key": KEY}
before = view()
r1, r2 = save([], headers=room), put({"group": "family"}, room)
check("*** refused, and says why ***", (r1.status_code, r2.status_code) == (403, 403) and bool(r1.json().get("text")) and view() == before, r1.text)

section("Stop sharing takes them out")
put({"group": "family"})
c.delete(f"/api/people/{sams}/link", headers=H(OWN))
check("gone from the count", count("family") == 1)
again = invite("")
join(SAM, again["token"])
check("removed groups leave nobody behind", save([], apply=["family"]).json()["changed"] == 0 and card(OWN, "Kim")["group"] == "" and view()["groups"] == [])

print(f"\n{'ALL PASS' if not failed else 'FAILURES'}: {passed} passed, {failed} failed")
raise SystemExit(1 if failed else 0)
