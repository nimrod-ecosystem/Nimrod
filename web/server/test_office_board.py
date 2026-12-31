"""The AI office on every screen of an account: what a computer may say, and who may see it (office_board.py, row 2.877).

    python test_office_board.py
"""
import os
import sys
import tempfile
from pathlib import Path

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


tmp = tempfile.mkdtemp(prefix="nimrod_office_board_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "office.db")
for k in ("DATABASE_URL", "NIMROD_ENV"):
    os.environ.pop(k, None)
os.environ["DEVICE_KEYS"] = "ownerone:pc-one,ownerone:tv-one,someone:pc-some"
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import office_board as ob  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
from team import office, threads  # noqa: E402

c = TestClient(appmod.app)
ME, OTHER = {"X-Dev-User": "ownerone"}, {"X-Dev-User": "someone"}
PC, TV, THEIRS = {"X-Device-Key": "pc-one"}, {"X-Device-Key": "tv-one"}, {"X-Device-Key": "pc-some"}
R = "/api/office"


def T(i, state="working", **kw):
    return {"id": i, "state": state, "work": "games", **kw}


def rep(*ts, **kw):
    return {"stations": {}, "baton": None, "waiting": [], "threads": list(ts), **kw}


print("\n-- what a report may say")
check("the words are the team program's own", ob.KINDS == tuple(k for k, _ in threads.KINDS) + (threads.OTHER,) and ob.STATIONS == office.STATIONS and ob.THREADS_MAX == threads.MOST)
got = ob.clean({**rep(T("ab", name="A title", open="session_12345678"), T("not an id"), T("cd", work="A title"), "x", T("ef", state="asleep")),
                "stations": {"music": {"done": 1, "of": 2, "note": "x"}, "research": {"done": 3, "of": 2}, "kitchen": {"done": 1, "of": 1}, "drawing": 5},
                "baton": "kitchen", "waiting": ["music", "kitchen"], "note": "x"})
check("*** a title, a chat's address and anything else not on the list are dropped ***",
      got == {"stations": {"music": {"done": 1, "of": 2}}, "baton": None, "waiting": ["music"],
              "threads": [T("ab"), {"id": "cd", "state": "working", "work": "other"}]}, got)


def refused(v):
    try:
        ob.clean(v)
    except ValueError:
        return True
    return False


check("what is not a report is refused", all(refused(v) for v in (None, [], {}, {"stations": []})))

print("\n-- several computers, one office")
one = ob.clean({**rep(T("ab"), T("cd", "resting")), "stations": {"music": {"done": 1, "of": 2}}, "waiting": ["music"]})
two = ob.clean({**rep(T("ef", "waiting")), "stations": {"music": {"done": 2, "of": 2}}, "baton": "music"})
v = ob.together([one, two])
check("every AI is there, the busiest first; the jobs are added up", [t["id"] for t in v["threads"]] == ["ab", "ef", "cd"]
      and v["stations"] == {"music": {"progress": 75.0, "done": 3, "of": 4}} and v["baton"] == "music" and v["waiting"] == [], v)
clock = [0.0]
b = ob.Board(now=lambda: clock[0])
check("a report that changes the picture says so; the same again does not", b.put("a", "pc", one) and not b.put("a", "pc", one) and b.put("a", "laptop", two))
clock[0] = ob.OLD_S
b.put("a", "pc", one)
clock[0] += 1
check("*** a computer that went quiet is gone from it; the other stays ***", [t["id"] for t in b.view("a")["threads"]] == ["ab", "cd"])
clock[0] += ob.OLD_S
check("nobody reporting: no office, and nothing kept", b.view("a") is None and b._by == {})
for i in range(ob.COMPUTERS_MAX + 3):
    b.put("a", f"c{i}", one)
check("a bound on one account's computers", len(b._by["a"]) == ob.COMPUTERS_MAX)

print("\n-- *** who may say, and who may see ***")
people = c.get("/api/people", headers=ME).json()["people"]
me = people[0]["id"]
sam = c.post("/api/people", json={"name": "Sam"}, headers=ME).json()["id"]
check("nothing yet", c.get(R, params={"person": me}, headers=TV).json() == {"may": True, "given": False, "can_change": False, "names": False, "view": None})
check("only a paired program reports, not a page signed in", c.post(R + "/report", json=rep(T("ab")), headers=ME).status_code == 403)
check("what is not a report: 400", c.post(R + "/report", json={"stations": 1}, headers=PC).status_code == 400)
before = c.get("/api/screens", headers=ME).text
check("the computer reports", c.post(R + "/report", json=rep(T("ab", name="A title")), headers=PC).json() == {"ok": True, "names": False})
tv = c.get(R, params={"person": me}, headers=TV)
check("*** another screen on the account sees it, with nothing set up on it, and no title ***", tv.json()["view"]["threads"] == [T("ab")] and "A title" not in tv.text, tv.text)
check("*** a screen for somebody else on the account does not ***", c.get(R, params={"person": sam}, headers=TV).json() == {"may": False, "given": False, "can_change": False, "names": False})
check("a screen for nobody in particular does not; the person signed in does", c.get(R, headers=TV).json()["may"] is False and c.get(R, headers=ME).json()["may"] is True)
check("*** another account sees nothing of it, and cannot ask as one of these people ***", c.get(R, headers=OTHER).json()["view"] is None
      and c.get(R, params={"person": me}, headers=OTHER).status_code == 404)
c.post(R + "/report", json=rep(T("ff")), headers=THEIRS)
check("...and its reports do not land here", [t["id"] for t in c.get(R, headers=ME).json()["view"]["threads"]] == ["ab"])
check("a screen cannot show it to somebody", c.put(R + "/people", json={"person": sam}, headers=TV).status_code == 403
      and c.get(R, params={"person": sam}, headers=TV).json()["may"] is False)
check("not somebody on another account either", c.put(R + "/people", json={"person": sam}, headers=OTHER).status_code == 404)
check("a person signed in can", c.put(R + "/people", json={"person": sam}, headers=ME).json() == {"ok": True, "may": True})
r = c.get(R, params={"person": sam}, headers=TV).json()
check("...then their screen shows it, and yours still does", r["may"] and r["given"] and r["view"] and c.get(R, params={"person": me}, headers=TV).json()["may"])
c.put(R + "/people", json={"person": sam, "on": False}, headers=ME)
check("...and can stop", c.get(R, params={"person": sam}, headers=TV).json()["may"] is False and c.get(R, params={"person": me}, headers=TV).json()["may"])
row = appmod.store.get_state("ownerone", appmod.ACCOUNT_SCOPE, ob.ROW)["data"]
check("*** the only thing kept is that list ***", row == {"people": [me]}, row)
os.environ["NIMROD_SITE_OWNERS"] = "ownerone"
check("*** never chosen: on for the site's owner, off for anybody else ***", c.get(R, headers=ME).json()["names"] is True and c.get(R, headers=OTHER).json()["names"] is False)
os.environ.pop("NIMROD_SITE_OWNERS")
NAMED = rep(T("ab", ai="Splice", look={"tone": 3, "hair": "bun", "color": 4, "glasses": False, "outfit": "cozyKnit"}, on=" Photos  module ", name="A  title\n", open="session_12345678"), T("cd", private=True, name="x", ai="<b>"))
look = lambda: c.get(R, params={"person": me}, headers=TV)  # noqa: E731
check("*** a screen cannot turn the names on; a person signed in can ***", c.put(R + "/names", json={"on": True}, headers=TV).status_code == 403
      and c.put(R + "/names", json={"on": True}, headers=ME).json() == {"ok": True, "names": True})
check("...and the computer is told so", c.post(R + "/report", json=NAMED, headers=PC).json()["names"] is True)
check("...then every screen that shows it has them, never a chat's address, and a private one only as private",
      look().json()["view"]["threads"] == [T("ab", ai="Splice", look={"tone": 3, "hair": "bun", "color": 4, "glasses": False, "outfit": "cozyKnit"}, on="Photos module", name="A title"), T("cd", private=True)] and look().json()["names"] is True, look().text)
LOC = ob.clean(rep(T("ab", local=True, room=True), T("cd", local="yes")))["threads"]
check("an AI of the computer's own is marked, and one that gives way", LOC == [T("ab", local=True, room=True), T("cd")], str(LOC))
LK = {"tone": 3, "hair": "bun", "color": 4, "glasses": True, "outfit": "cozyKnit"}
LKS = ob.clean(rep(T("ab", look={**LK, "x": 1}), T("cd", look={**LK, "hair": "<b>"}), T("ef", look={**LK, "tone": -1}), T("aa", look={**LK, "outfit": "a b"})), True)["threads"]
check("*** how an AI looks: the kit's own pieces and nothing else, and only with names on ***", LKS == [T("ab", look=LK), T("cd"), T("ef"), T("aa")]
      and ob.clean(rep(T("ab", look=LK)))["threads"] == [T("ab")], str(LKS))
LAB = lambda id, words, h=ME: c.put(R + "/label", json={"id": id, "words": words}, headers=h)  # noqa: E731
check("*** the owner's own words for one of them are on every screen; a screen cannot say them ***", LAB("ab", "x", TV).status_code == 403
      and LAB("ab", " The <b>art ").status_code == 200 and look().json()["view"]["threads"][0]["label"] == "The <b>art" and "label" not in look().json()["view"]["threads"][1], look().text)
check("...they stay when the computer reports again, and what is no thread is refused", c.post(R + "/report", json=NAMED, headers=PC).status_code == 200
      and look().json()["view"]["threads"][0]["label"] == "The <b>art" and LAB("../x", "x").status_code == 400)
check("...and none puts it back", LAB("ab", " ").status_code == 200 and "label" not in look().text)
LAB("ab", "Kept")
c.put(R + "/names", json={"on": False}, headers=ME)
check("*** off again: those held are forgotten at once, and new ones dropped ***", look().json()["view"]["threads"] == [T("ab"), T("cd")]
      and c.post(R + "/report", json=NAMED, headers=PC).json()["names"] is False and "title" not in look().text, look().text)
check("...and who sees it is as it was", look().json()["may"] and c.get(R, params={"person": sam}, headers=TV).json()["may"] is False)

codes = [c.post(R + "/report", json=rep(T("ab")), headers=PC).status_code for _ in range(40)]
check("a stuck program is stopped", codes[0] == 200 and codes[-1] == 429)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
