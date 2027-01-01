"""The account's own theme (row 2.781): the rules, and the two routes.

    py -3.13 test_account_look.py      (or the server's own venv python)
"""
import json
import os
import sys
import tempfile
import time

from account_look import clean_look, look_view

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


def raises(fn):
    try:
        fn()
        return False
    except ValueError:
        return True


check("a theme is kept, an unknown field dropped", clean_look({"theme": "winter", "x": 1}) == {"theme": "winter"})
check("no theme is an empty row", clean_look({"theme": None}) == {} and clean_look({}) == {} and clean_look({"theme": ""}) == {})
check("text that is not an id is refused", raises(lambda: clean_look({"theme": "a b"})) and raises(lambda: clean_look({"theme": "x" * 61})) and raises(lambda: clean_look({"theme": 5})))
check("not an object is refused", raises(lambda: clean_look([])))
check("a row that does not read is seen as empty", look_view({"theme": "<b>"}) == {} and look_view(None) == {})

os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_look_"), "look_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["SESSION_SECRET"] = "test-account-look-secret"
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
URL, OWN, OTHER = "/api/me/look", {"X-Dev-User": "acct-look-a"}, {"X-Dev-User": "acct-look-b"}
put = lambda h, data, v: c.put(URL, headers=h, content=json.dumps({"data": data, "base_version": v}))  # noqa: E731
c.get("/api/people", headers=OWN)
first = c.get(URL, headers=OWN).json()
check("a fresh account has none", first["data"] == {}, first)
check("a save is kept", put(OWN, {"theme": "winter"}, first["version"]).status_code == 200)
now = c.get(URL, headers=OWN).json()
check("it reads back", now["data"] == {"theme": "winter"}, now)
stale = put(OWN, {"theme": "fall"}, first["version"])
check("a save from an old read is a 409 with the truth", stale.status_code == 409 and stale.json()["data"] == {"theme": "winter"}, stale.text)
check("a bad one is a 400", put(OWN, {"theme": "a b"}, now["version"]).status_code == 400)
check("another login reads none of it", c.get(URL, headers=OTHER).json()["data"] == {})
appmod.store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_look_screen', ?, 'Hall', ?)", ("acct-look-a", int(time.time())))
appmod.store._conn.commit()
SCREEN = {"X-Device-Key": "nk_test_look_screen"}
sr = c.get(URL, headers=SCREEN).json()
check("a screen in a room reads it, and may change it", sr["data"] == {"theme": "winter"} and put(SCREEN, {"theme": "fall"}, sr["version"]).status_code == 200)

RELOAD = "/api/me/reload"
check("reload all: nobody has asked", c.get(RELOAD, headers=OWN).json() == {"ago": None, "auto": "off", "hour": 3})
r = c.post(RELOAD, headers=OWN)
check("reload all: asked, and how long ago", r.status_code == 200 and 0 <= r.json()["ago"] < 30, r.text)
check("reload all: a screen of the login hears it, and may ask", c.get(RELOAD, headers=SCREEN).json()["ago"] is not None and c.post(RELOAD, headers=SCREEN).status_code == 200)
check("reload all: another login hears nothing", c.get(RELOAD, headers=OTHER).json()["ago"] is None)
V = appmod.SITE_VERSION
def here(h, **b):
    return c.post(RELOAD + "/here", json={"id": "aaaa1111", "name": "Chrome on Windows", "version": V, **b}, headers=h)
def states():
    return {s["name"]: s["state"] for s in c.get(RELOAD + "/screens", headers=OWN).json()["screens"]}
check("*** who has it: a screen added with a code that never answered is in the list ***", states() == {"Hall": "silent"}, states())
r = here(SCREEN, id="", version="old00001", waiting=True)
check("*** a screen is known by its own key, and hears that it is one ***", r.status_code == 200 and r.json()["paired"] is True and states() == {"Hall": "waiting"}, [r.text, states()])
check("a browser says it is here", here(OWN, version="old00001").json()["paired"] is False and states() == {"Hall": "waiting", "Chrome on Windows": "old"}, states())
turn = lambda h, night=False, i="aaaa1111": c.post(RELOAD + "/turn", json={"id": i, "night": night}, headers=h).json()["go"]
check("*** one at a time: the screen has the turn, the browser waits ***", turn(SCREEN, True) is True and turn(OWN) is False and turn(SCREEN, True) is True)
here(SCREEN)
check("*** the screen is back on the new version: the next one may go ***", states()["Hall"] == "new" and turn(OWN) is True, states())
here(OWN)
check("the list has no key in it", "nk_test" not in c.get(RELOAD + "/screens", headers=OWN).text)
check("a bad id or a bad choice is a 400", here(OWN, id="<b>").status_code == 400 and c.put(RELOAD + "/auto", json={"auto": "yes"}, headers=OWN).status_code == 400)
check("*** the choice is a person's, not a screen's in a room ***", c.put(RELOAD + "/auto", json={"auto": "off"}, headers=SCREEN).status_code == 403)
r = c.put(RELOAD + "/auto", json={"auto": "all", "hour": 4}, headers=OWN)
check("...and is kept, a press and a screen saying it is here included", r.status_code == 200 and c.post(RELOAD, headers=OWN).json()["auto"] == "all" and here(SCREEN).json()["hour"] == 4, r.text)
check("another login has no screens", c.get(RELOAD + "/screens", headers=OTHER).json()["screens"] == [])
import screen_updates as su
row = su.take_turn({}, "k:aaaa", True, 1000.0)[0]
check("*** at night a screen that does not come back stops the rest, until the next night ***", not su.take_turn(row, "k:bbbb", True, 1000.0 + 3600)[1] and su.take_turn(row, "k:bbbb", True, 1000.0 + 13 * 3600)[1])
row = su.take_turn({}, "k:aaaa", False, 1000.0)[0]
check("...after a press, for a minute and a half", not su.take_turn(row, "k:bbbb", False, 1060.0)[1] and su.take_turn(row, "k:bbbb", False, 1100.0)[1])
row = su.here(row, "k:aaaa", "Hall", True, "v0001", True, 1010.0)
check("a page that is only waiting does not give the turn back", row["turn"] is not None and su.here(row, "k:aaaa", "Hall", True, "v0002", False, 1020.0)["turn"] is None)
NOW = RELOAD + "/now"
here(SCREEN, version="old00001", waiting=True, wait="playing")
line = lambda: next(s for s in c.get(RELOAD + "/screens", headers=OWN).json()["screens"] if s["name"] == "Hall")
check("*** the list says what a screen waits for ***", line()["state"] == "waiting" and line()["wait"] == "playing" and line()["quiet"] is None, line())
check("nobody pressed Reload now: nothing said of it", "now_ago" not in c.get(RELOAD + "?id=x", headers=SCREEN).json())
check("*** Reload now is a person's to press, and for a screen of this login ***", c.post(NOW, json={"id": line()["id"]}, headers=SCREEN).status_code == 403 and c.post(NOW, json={"id": line()["id"]}, headers=OTHER).status_code == 404)
check("*** pressed: that screen hears it, and no other ***", c.post(NOW, json={"id": line()["id"]}, headers=OWN).status_code == 200 and c.get(RELOAD + "?id=x", headers=SCREEN).json()["now_ago"] < 30 and "now_ago" not in c.get(RELOAD + "?id=aaaa1111", headers=OWN).json())
here(SCREEN, version="old00001", waiting=True, wait="turn")
check("...still, when it says again that it waits", "now_ago" in c.get(RELOAD + "?id=x", headers=SCREEN).json())
turn(SCREEN); check("*** it went to reload ***", line()["state"] == "going", line())
here(SCREEN); check("*** ...and is back: done, and not asked again ***", line()["state"] == "new" and "now_ago" not in c.get(RELOAD + "?id=x", headers=SCREEN).json(), line())
pi = [{"id": "aaaa", "label": "Hall"}]
r1 = su.here({"at": 1000.0}, "k:aaaa", "Hall", True, "v0001", True, 1001.0, "playing")
r2 = su.take_turn(r1, "k:aaaa", False, 1100.0)[0]
say = lambda row, at, **k: su.listing(row, pi, "v0002", at, **k)[0]
check("*** went, and not back in a minute and a half: lost, not waiting ***", say(r2, 1150.0)["state"] == "going" and say(r2, 1200.0)["state"] == "lost")
check("it did not go after all: waiting again", say(su.here(r2, "k:aaaa", "Hall", True, "v0001", True, 1110.0, "use"), 1300.0)["state"] == "waiting")
check("*** a dashboard that stopped asking is called quiet, one that asks is not ***", say(r1, 5000.0, seen={"k:aaaa": 4900.0}, since=500.0)["quiet"] is None and say(r1, 5000.0, seen={"k:aaaa": 3000.0}, since=500.0)["quiet"] == 2000)
check("*** the site only just started: nobody is called quiet yet ***", say(r1, 5000.0, seen={}, since=4500.0)["quiet"] is None and say(r1, 5000.0, seen={}, since=4000.0)["quiet"] == 3999)
for i in range(60):
    row = su.here(row, f"b:scr{i:03}", "A browser", False, "v0001", False, 2000.0 + i)
check("the list ends: fifty, and none unheard for sixty days", len(row["screens"]) == 50 and len(su.here(row, "b:late1", "x", False, "v0001", False, 2000.0 + 61 * 86400)["screens"]) == 1)
check("junk in the row is taken for nothing", su.view({"at": "x", "auto": 3, "hour": True, "screens": [1], "turn": 5}, 1.0) == {"ago": None, "auto": "off", "hour": 3})
os.environ["NIMROD_ENV"] = "prod"
try:
    check("reload all: signed out is refused (401)", TestClient(appmod.app).post(RELOAD).status_code == 401)
    check("signed out is refused (401)", TestClient(appmod.app).get(URL).status_code == 401)
finally:
    os.environ.pop("NIMROD_ENV", None)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
