"""test_made_modules.py - what was saved as a module, on the login (made_modules.py, row 2.878): the rules, then who may read and change it.

    py -3.13 test_made_modules.py      (or the server's own venv python)
"""
import os
import re
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import made_modules as M  # noqa: E402

passed = failed = 0


def check(name, ok, detail=""):
    global passed, failed
    passed, failed = passed + bool(ok), failed + (not ok)
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok or detail == "" else f"   {detail}"))


def raises(data):
    try:
        M.clean_made(data)
        return False
    except ValueError:
        return True


rec = lambda n="A", at=1: {"format": M.FORMAT, "at": at, "project": {"name": n}}  # noqa: E731
print("\n== the rules ==")
check("one is kept as it was", M.clean_made({"made_a1": rec()}) == {"made_a1": rec()})
check("a deleted one is left out", M.clean_made({"made_a1": None, "made_b": rec()}) == {"made_b": rec()})
check("a field nobody knows is dropped", M.clean_made({"made_a": {**rec(), "x": 1}}) == {"made_a": rec()})
check("anything else is refused", all(raises(d) for d in ([], {"other": rec()}, {"made_a": 5}, {"made_a": {**rec(), "format": "x"}}, {"made_a": {**rec(), "project": 1}}, {"made_a b": rec()})))
check(f"{M.MOST} is the most", not raises({f"made_{i}": rec() for i in range(M.MOST)}) and raises({f"made_{i}": rec() for i in range(M.MOST + 1)}))
page = open(os.path.join(HERE, "..", "client", "maker_made.js"), encoding="utf-8").read()
check("the page has the same format and the same most", f"MADE_FORMAT = '{M.FORMAT}'" in page and re.search(r"MADE_MAX = (\d+)", page).group(1) == str(M.MOST))

os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_made_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["SESSION_SECRET"] = "test-made-modules-secret"
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
import quota  # noqa: E402
import storage_line  # noqa: E402

c, store, URL = TestClient(appmod.app), appmod.store, "/api/me/made"
H = lambda u: {"X-Dev-User": u}  # noqa: E731
req = lambda m, h, p, b=None: c.request(m, p, json=b, headers=h if isinstance(h, dict) else H(h))  # noqa: E731
get = lambda h: req("GET", h, URL).json()  # noqa: E731
put = lambda h, data, v=None: req("PUT", h, URL, {"data": data, "base_version": get(h)["version"] if v is None else v})  # noqa: E731
people = lambda u: req("GET", u, "/api/people").json()["people"]  # noqa: E731
MAK, GRAN, STR = "acct-maker", "acct-gran", "acct-str"

print("\n== your own ==")
check("a new login has none", get(MAK)["data"] == {})
check("a save is kept, and reads back", put(MAK, {"made_a": rec("Secret house")}).status_code == 200 and get(MAK)["data"] == {"made_a": rec("Secret house")})
r = put(MAK, {"made_b": rec()}, 0)
check("a save from an old read is a 409 with the truth", r.status_code == 409 and r.json()["data"] == {"made_a": rec("Secret house")}, r.text)
check("what is not one is a 400", put(MAK, {"bindings": []}).status_code == 400)
check("*** too big is refused ***", put(MAK, {"made_a": rec("x y " * (storage_line.STATE_MAX_BYTES // 4))}).status_code == 413)
used = lambda: req("GET", MAK, "/api/me/storage").json()["used"]  # noqa: E731
was = used()
put(MAK, {"made_a": rec("Secret house"), "made_big": rec("word " * 2000)})
appmod._usage.forget(MAK)
check("*** it counts toward what the login may keep ***", used() - was > 9000, used() - was)
real = quota.limit_bytes
quota.limit_bytes = lambda: 1000
try:
    check("*** and with no room left it is refused ***", put(MAK, {"made_a": rec("Secret house"), "made_big": rec("word " * 4000)}).status_code == quota.STATUS)
finally:
    quota.limit_bytes = real
put(MAK, {"made_a": rec("Secret house")})

print("\n== a screen in a room ==")
store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_made_screen', ?, 'Hall', '2026-01-01')", (MAK,))
store._conn.commit()
SCREEN = {"X-Device-Key": "nk_test_made_screen"}
r = put(SCREEN, {})
check("*** it reads them, to play one ***", get(SCREEN)["data"] == {"made_a": rec("Secret house")})
check("*** and can not change or delete them ***", r.status_code == 403 and get(MAK)["data"] == {"made_a": rec("Secret house")}, r.text)

print("\n== everybody else ==")
check("*** another login reads none of it ***", get(STR)["data"] == {})
check("...and its own is its own", put(STR, {"made_a": rec("Theirs")}).status_code == 200 and get(MAK)["data"]["made_a"]["project"]["name"] == "Secret house")
# Somebody Pat set up takes over their own login, and says yes to everything Pat can be given: Pat is then their helper.
req("PATCH", MAK, f"/api/people/{people(MAK)[0]['id']}", {"name": "Pat"})
gran = req("POST", MAK, "/api/people", {"name": "Gran"}).json()["id"]
tok = req("POST", MAK, f"/api/people/{gran}/invites", {"shares": [{"person_id": people(MAK)[0]["id"], "messages": True}]}).json()["token"]
check("a person that was managed takes over their own login", req("POST", GRAN, "/api/invites/accept", {"token": tok, "set_up": True}).status_code == 200)
card = next(p["id"] for p in people(GRAN) if p["name"] == "Pat")
r = req("PUT", GRAN, f"/api/people/{card}/set-up", {"on": True, "dashboards": True})
check("and shares their dashboards with their helper", r.status_code == 200, r.text)
check("*** their own login reads none of the helper's ***", get(GRAN)["data"] == {})
check("...and can not write it", put(GRAN, {"made_g": rec("Hers")}).status_code == 200 and "made_g" not in get(MAK)["data"])
check("*** the helper reads none of theirs ***", "made_g" not in get(MAK)["data"] and put(MAK, {"made_a": rec("Secret house"), "made_m": rec()}).status_code == 200 and get(GRAN)["data"] == {"made_g": rec("Hers")})
g = people(GRAN)[0]["id"]
d = req("POST", GRAN, "/api/profiles", {"name": "Hers", "person_id": g}).json()["id"]
panel = req("POST", GRAN, f"/api/profiles/{d}/modules", {"type": "made"}).json()["id"]
state = lambda u, k: req("GET", u, f"/api/profiles/{d}/state/{k}")  # noqa: E731
for k, data in (("module_maker", {"project": {"name": "Hidden words"}, "made_g": rec("Hidden words")}), (panel, {"what": "g", "project": {"name": "Hidden words"}})):
    req("PUT", GRAN, f"/api/profiles/{d}/state/{k}", {"data": data, "base_version": 0})
check("she reads her own dashboard's", "Hidden words" in state(GRAN, "module_maker").text)
both = [state(MAK, k) for k in ("module_maker", panel, M.MADE_ROW)]
check("the helper has the dashboard", req("GET", MAK, f"/api/profiles/{d}").status_code == 200)
check("*** and nothing that was built in it, saved the old way or not ***", not any("Hidden words" in x.text for x in both), [x.text[:120] for x in both])

# The one a panel there shows, and no other of hers.
one = lambda u, m=panel, p=d: req("GET", u, f"/api/profiles/{p}/modules/{m}/made")  # noqa: E731
setup = lambda **b: req("PUT", GRAN, f"/api/people/{card}/set-up", {"on": True, **b}).json()  # noqa: E731
check("*** a yes to dashboards that did not say so does not cover what she built ***", one(MAK).status_code == 409 and req("GET", GRAN, f"/api/people/{card}/set-up").json()["built"] is False)
check("one press, and it does", setup(built=True)["built"] is True)
r = one(MAK)
check("*** the helper gets the one that panel shows, and whose it is ***", r.status_code == 200 and r.json()["id"] == "g" and r.json()["module"] == rec("Hers"), r.text[:200])
check("...and nothing else with it", set(r.json()) == {"id", "module", "by"}, r.text[:200])
check("*** a stranger does not ***", one(STR).status_code == 404)
clock = req("POST", GRAN, f"/api/profiles/{d}/modules", {"type": "clock"}).json()["id"]
check("not by another panel's name", one(MAK, clock).status_code == 404 and one(MAK, "module_maker").status_code == 404)
bare = req("POST", GRAN, f"/api/profiles/{d}/modules", {"type": "made"}).json()["id"]
check("a panel with none chosen gives none", one(MAK, bare).status_code == 404)
OTH = "/api/me/others-built"
check("shown unless somebody says not to", req("GET", MAK, OTH).json() == {"show": True, "kid": False, "ask": []})
r = req("PUT", SCREEN, OTH, {"show": False})
check("*** a screen in a room can't change the lock ***", r.status_code == 403 and req("GET", MAK, OTH).json()["show"] is True, r.text)
req("PUT", MAK, OTH, {"show": False})
check("*** locked, it is not sent, to the login or a screen of it ***", one(MAK).status_code == 403 and one(SCREEN).status_code == 403)
check("...and she still has her own", one(GRAN).status_code == 200)
req("PUT", MAK, OTH, {"show": True})
check("and it can be opened again", one(MAK).status_code == 200)
check("*** a kid's login has it locked until a grown-up opens it ***", M.may_show({}, True, ["a"]) is False and M.may_show(None, False) is True and M.may_show({"show": True, "by": "a"}, True, ["a"]) is True and M.may_show({"show": "yes", "by": "a"}, True, ["a"]) is False)
check("*** a yes the kid gave themselves, or somebody no longer connected, is none ***", not any(M.may_show(r, True, g) for r, g in (({"show": True}, ["a"]), ({"show": True, "by": "a"}, []), ({"show": True, "by": "b"}, ["a"]), ({"show": True, "by": None}, []))))

# Gran's login was set up by Pat (MAK). Here it is the kid's, and Pat is the grown-up.
mark = lambda u, p, on: req("PUT", u, f"/api/people/{p}/state/input-bindings", {"data": {**(lambda s: s["data"])(req("GET", u, f"/api/people/{p}/state/input-bindings").json()), "kid": on}, "base_version": req("GET", u, f"/api/people/{p}/state/input-bindings").json()["version"]}).status_code  # noqa: E731
theirs = f"/api/people/{gran}/others-built"
says = lambda: next(p for p in people(MAK) if p["id"] == gran)["others_built"]  # noqa: E731
check("a grown-up's login is its own to choose", req("PUT", MAK, theirs, {"show": False}).status_code == 409 and says() == {"show": True, "kid": False} and req("GET", GRAN, OTH).json()["show"] is True)
req("PUT", GRAN, OTH, {"show": True})
check("the grown-up marks their card for the kid", mark(MAK, gran, True) == 200)
r = req("PUT", GRAN, OTH, {"show": True})
check("*** then it is off on the kid's own login, and the kid can't turn it on ***", r.status_code == 403 and req("GET", GRAN, OTH).json() == {"show": False, "kid": True, "ask": ["Pat"]}, [r.text, req("GET", GRAN, OTH).json()])
check("*** taking the mark off on their own login does not help ***", mark(GRAN, g, None) == 200 and req("PUT", GRAN, OTH, {"show": True}).status_code == 403)
check("nor their own card for the grown-up, nor a stranger", req("PUT", GRAN, f"/api/people/{card}/others-built", {"show": True}).status_code == 404 and req("PUT", STR, theirs, {"show": True}).status_code == 404)
check("nor the grown-up's screen in a room", req("PUT", SCREEN, theirs, {"show": True}).status_code == 403 and says() == {"show": False, "kid": True})
check("*** the grown-up turns it on, from their own login ***", req("PUT", MAK, theirs, {"show": True}).status_code == 200 and says()["show"] is True and req("GET", GRAN, OTH).json()["show"] is True)
check("the kid can turn it off, and not on again", req("PUT", GRAN, OTH, {"show": False}).status_code == 200 and req("PUT", GRAN, OTH, {"show": True}).status_code == 403 and says()["show"] is False)
check("*** the kid's own mark is enough too ***", mark(MAK, gran, None) == 200 and mark(GRAN, g, True) == 200 and req("PUT", GRAN, OTH, {"show": True}).status_code == 403 and says()["kid"] is True)
mark(STR, people(STR)[0]["id"], True)
check("a kid's login nobody set up has nobody to ask, and stays off", req("GET", STR, OTH).json() == {"show": False, "kid": True, "ask": []} and req("PUT", STR, OTH, {"show": True}).status_code == 403)
mark(GRAN, g, None)
check("she hides it again, and the dashboard stays", setup(built=False)["dashboards"] is True and one(MAK).status_code == 409)
setup(built=True), setup(dashboards=False)
check("*** it ends with the dashboards, and does not come back with them ***", setup(dashboards=True)["built"] is False and one(MAK).status_code == 409)
check("a new yes can have both", setup(dashboards=True, built=True)["built"] is True)
check("...and not without the dashboards", setup(dashboards=False, built=True)["built"] is False)
check("no route takes a name of a row or a login", {(m, r.path) for r in appmod.app.routes if "/me/made" in getattr(r, "path", "") for m in r.methods if m != "HEAD"} == {("GET", URL), ("PUT", URL), ("PATCH", URL)})

os.environ["NIMROD_ENV"] = "prod"
try:
    check("signed out is refused (401)", TestClient(appmod.app).get(URL).status_code == 401)
finally:
    os.environ.pop("NIMROD_ENV", None)
what = c.get("/api/what-we-store").text
check("the public list of what is kept says it", "what you build in the Module Maker" in what)
check("... and that a paired screen can read all of the saved ones, and not change them", "A screen you paired with your login can read all of the saved ones" in what and "can't change them" in what)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
