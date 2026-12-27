"""Alpha (alpha_stage.py): who is shown a module in alpha, who may move one, whose dashboards keep theirs, and what ends it.

    python test_alpha_stage.py

A throwaway database and invented people. Nothing here reaches a real one.
"""
import os
import sys
import tempfile

os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(), "t.db")
for k in ("DATABASE_URL", "NIMROD_ENV", "NIMROD_SITE_OWNERS"):
    os.environ.pop(k, None)
os.environ["DEVICE_KEYS"] = "owner:screen-secret-for-alpha-tests-1,guest:screen-secret-for-alpha-tests-2"

from fastapi.testclient import TestClient  # noqa: E402
import alpha_stage as A  # noqa: E402
import app as appmod  # noqa: E402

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


c = TestClient(appmod.app)
O, G, X = ({"X-Dev-User": u} for u in ("owner", "guest", "stranger"))
O_SCREEN, G_SCREEN = ({"X-Device-Key": f"screen-secret-for-alpha-tests-{n}"} for n in (1, 2))
T = "town"


def alpha(h=None):
    return c.get("/api/alpha", headers=h or {}).json()


def move(h, type_, on):
    return c.put(f"/api/alpha/modules/{type_}", json={"alpha": on}, headers=h)


def add(h, pid, type_=T):
    return c.post(f"/api/profiles/{pid}/modules", json={"type": type_}, headers=h)


def dash(h, name):
    return c.post("/api/profiles", json={"name": name}, headers=h).json()["id"]


def connect():
    tok = c.post("/api/connect/invites", json={}, headers=O).json()["token"]
    r = c.post("/api/invites/accept", json={"token": tok}, headers=G)
    assert r.status_code == 200, r.text
    return (next(p for p in c.get("/api/people", headers=O).json()["people"] if p.get("linked")),
            next(p for p in c.get("/api/people", headers=G).json()["people"] if p.get("linked")))


for h, name in ((O, "Pat"), (G, "Jamie"), (X, "Robin")):
    if not c.get("/api/people", headers=h).json()["people"]:
        c.post("/api/people", json={"name": name}, headers=h)

section("reading the catalog")
code, starters = A.read_catalog(A.CATALOG.read_text(encoding="utf-8"))
check("it finds the modules and their stages", len(code) > 100 and set(code.values()) <= {"live", "beta", "alpha"} and code.get(T) == "beta", len(code))
check("and the starter ones", starters == {"photos", "youtube", "wordforge", "clock"}, starters)
check("every name kept out of alpha is a real module", A.FIXED_ALSO <= set(code), A.FIXED_ALSO - set(code))

section("*** no owner set: nobody moves anything, and nobody is shown anything ***")
check("the answer is empty", alpha(O) == {"stages": {}, "access": False, "manage": False}, alpha(O))
check("a move is refused", move(O, T, True).status_code == 403)
g_card, o_card = connect()
check("no card says anything about alpha", "alpha" not in g_card and "alpha" not in o_card)
g1, g2, x1 = dash(G, "One"), dash(G, "Two"), dash(X, "Three")
had = add(G, g1).json()

os.environ["NIMROD_SITE_OWNERS"] = "owner"

section("*** only the owner, as a person, moves a module ***")
v = alpha(O)
check("the owner may, and is told which ones stay", v["access"] and v["manage"] and "clock" in v["fixed"] and "library" in v["fixed"], v)
check("nobody else", all(move(h, T, True).status_code == 403 for h in (G, X)))
check("*** nor a screen of the owner's, by its key alone ***", move(O_SCREEN, T, True).status_code == 403 and alpha(O_SCREEN)["manage"] is False)
check("not one that has to stay", move(O, "clock", True).status_code == 400 and move(O, "page_devices", True).status_code == 400)
check("nor one that is not there", move(O, "nosuchthing", True).status_code == 400)
r = move(O, T, True)
check("*** one call moves it ***", r.status_code == 200 and r.json()["stages"] == {T: "alpha"}, r.text)

section("*** who is shown it ***")
check("the owner, and the owner's screens", alpha(O)["access"] and alpha(O_SCREEN)["access"])
check("*** not a visitor, a stranger, a connected login, or its screen ***",
      not any(alpha(h)["access"] for h in ({}, X, G, G_SCREEN)))
check("everybody is told which ones to leave out", alpha()["stages"] == {T: "alpha"} and "fixed" not in alpha())

section("*** adding one is decided on the server ***")
r = add(X, x1)
check("*** a login that is not shown it cannot add it, by any page or a direct call ***", r.status_code == 403 and r.json()["detail"] == A.SAY_NOT_YET, r.text)
check("the owner can", add(O, dash(O, "Mine")).status_code == 200)
check("anything else can still be added", add(X, x1, "calculator").status_code == 200)

section("*** somebody who had one keeps it ***")
mods = c.get(f"/api/profiles/{g1}", headers=G).json()["modules"]
check("it is still on their dashboard", any(m["id"] == had["id"] for m in mods), mods)
ROW = f"/api/profiles/{g1}/state/{had['id']}"
check("its results are still saved and read", c.put(ROW, json={"data": {"best": 7}, "base_version": 0}, headers=G).status_code == 200
      and c.get(ROW, headers=G).json()["data"] == {"best": 7}, c.get(ROW, headers=G).text)
check("they can put it on another of their dashboards (a copy)", add(G, g2).status_code == 200)
for pid in (g1, g2):
    for m in c.get(f"/api/profiles/{pid}", headers=G).json()["modules"]:
        if m["type"] == T:
            assert c.delete(f"/api/profiles/{pid}/modules/{m['id']}", headers=G).status_code == 200
check("*** taken off, it can be put back (Undo) ***", add(G, g1).status_code == 200)
check("that gave them nothing else", alpha(G)["access"] is False)

section("*** alpha access, one login at a time ***")
U = f"/api/people/{g_card['id']}/alpha"
card = lambda h: next(p for p in c.get("/api/people", headers=h).json()["people"] if p.get("linked"))  # noqa: E731
check("the owner's card says off; theirs says nothing", card(O).get("alpha") is False and "alpha" not in card(G))
check("*** they cannot give it to themselves ***", c.put(f"/api/people/{o_card['id']}/alpha", json={"on": True}, headers=G).status_code == 403
      and c.put(U, json={"on": True}, headers=G).status_code in (403, 404))
check("nor does a screen of the owner's", c.put(U, json={"on": True}, headers=O_SCREEN).status_code == 403)
r = c.put(U, json={"on": True}, headers=O)
check("*** the owner says yes, and that login and its screens are shown it ***", r.status_code == 200 and r.json() == {"alpha": True}
      and card(O)["alpha"] is True and alpha(G)["access"] and alpha(G_SCREEN)["access"], r.text)
check("*** it gives nothing else: they cannot move a module, and are not the site's owner ***", alpha(G)["manage"] is False
      and move(G, T, False).status_code == 403 and c.get("/api/me", headers=G).json().get("site_owner") is not True)
check("nobody else gained anything", alpha(X)["access"] is False and add(X, x1).status_code == 403)
c.put(U, json={"on": False}, headers=O)
check("off again: not shown", alpha(G)["access"] is False and card(O)["alpha"] is False)
c.put(U, json={"on": True}, headers=O)
assert c.delete(f"/api/people/{g_card['id']}/link", headers=O).status_code == 200
check("*** Stop sharing ends it ***", alpha(G)["access"] is False)
check("...and the switch is gone with the connection", c.put(U, json={"on": True}, headers=O).status_code in (400, 404))
g_card, o_card = connect()
check("*** connecting again does not bring it back ***", alpha(G)["access"] is False and card(O)["alpha"] is False)

section("moving it back")
check("everybody is shown it again", move(O, T, False).json()["stages"] == {} and add(X, x1).status_code == 200)

section("the rules alone")


class Rows:
    """Only the two calls alpha_stage makes about rows."""
    def __init__(self):
        self.rows = {}

    def get_state(self, u, scope, key):
        return self.rows.get((u, scope, key), {"data": {}, "version": 0})

    def put_state(self, u, scope, key, data, base):
        cur = self.get_state(u, scope, key)
        if base != cur["version"]:
            return "conflict", cur
        self.rows[(u, scope, key)] = {"data": data, "version": base + 1}
        return "ok", self.rows[(u, scope, key)]


CAT = "STARTER_MODULES = ['clock'];\n  {\n    type: 'clock',\n    stage: 'live',\n  },\n  {\n    type: 'new_one',\n    stage: 'alpha',\n  },\n"
clock = iter(f"2027-01-01T00:00:{n:02d}" for n in range(9))
al = A.Alpha(Rows(), catalog=CAT, owners=lambda: frozenset({"a", "b"}), now=lambda: next(clock))
check("*** the word in the code works by itself: a new module can ship in alpha ***", al.is_alpha("new_one") and al.moved() == {})
al.move("a", "new_one", False)
check("an owner opens it up from the site", al.moved() == {"new_one": "beta"} and not al.is_alpha("new_one"))
al.move("b", "new_one", True)
check("two owners: the last move counts", al.moved() == {} and al.is_alpha("new_one"))
al.store.rows[("a", A.SCOPE, A.ROW)] = {"data": {"modules": {"clock": {"alpha": True}, "new_one": "x"}, "with": []}, "version": 9}
check("a damaged row, or one that names a module that has to stay, changes nothing", al.moved() == {} and not al.has("c") and not al.is_alpha("clock"))

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
