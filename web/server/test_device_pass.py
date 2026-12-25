"""One person's game results between their own devices: on unless they chose otherwise, gone from here once the other device has them.

    python test_device_pass.py

A throwaway database and invented people.
"""
import os
import sys
import tempfile

os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)

from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
import device_pass as P  # noqa: E402
import storage_line as sl  # noqa: E402
import turn_games  # noqa: E402

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


c = TestClient(appmod.app)
H, OTHER = {"X-Dev-User": "acct-lee"}, {"X-Dev-User": "acct-sam"}
me = c.get("/api/people", headers=H).json()["people"][0]["id"]
url = f"/api/people/{me}/device-pass"
PHONE, DESK, TV = "dphone001", "ddesk0001", "dtelly001"


def turn(on):
    row = c.get(f"/api/people/{me}/state/{sl.HISTORY_KEY}", headers=H).json()
    return c.put(f"/api/people/{me}/state/{sl.HISTORY_KEY}", headers=H,
                 json={"data": {**(row.get("data") or {}), P.PASS_FIELD: on}, "base_version": row.get("version", 0)})


def at(device, h=H, **body):
    return c.post(url, json={"device": device, **body}, headers=h)


def left():
    with appmod.store._tx() as cur:
        cur.execute("SELECT COUNT(*) FROM pass_letters")
        return cur.fetchone()[0]


def seen(device, when):
    with appmod.store._tx() as cur:
        cur.execute("UPDATE pass_devices SET seen_at=? WHERE device=?", (when, device))


def round_(n):
    return {"kind": "round", "at": f"2026-12-24T10:0{n}:00.000Z",
            "data": {"game": "word_hands", "gid": "g", "round": n, "points": 9, "words": ["caf\u00e9"]}}


print("\n-- on, unless they chose otherwise")
check("the rule: nothing chosen, or the Nimrod folder: on. This device only, with us, the log, or stopped: off",
      P.is_on(None) and P.is_on({}) and P.is_on({"games": "folder"}) and not any(P.is_on({"games": g}) for g in ("device", "us", "log"))
      and not P.is_on({P.PASS_FIELD: False}) and P.is_on({"games": "device", P.PASS_FIELD: True}))
turn(False)
check("*** stopped before: still refused, 403, and no device is written down ***",
      at(PHONE).status_code == 403 and appmod.store.pass_others("acct-lee", me, DESK) == [])
check("the person turns it on in their own row", turn(True).status_code == 200)

print("\n-- from one device to the other, then gone")
a = at(PHONE).json()
check("the first device is alone", a == {"others": [], "letters": [], "sent": False}, a)
others = at(DESK).json()["others"]
check("the second hears of the first, and when it joined", [o["device"] for o in others] == [PHONE] and others[0]["joined"], others)
joined = others[0]["joined"]
r = at(DESK, to=PHONE, joined=joined, scope="prof-1.rounds", rows=[round_(1), round_(2)])
check("results are left for the phone", r.status_code == 200 and r.json()["sent"] is True and left() == 1, r.text)
check("...and are not handed back to the computer", r.json()["letters"] == [])
got = at(PHONE).json()["letters"]
check("*** the phone is handed them as they were ***", len(got) == 1 and got[0]["from"] == DESK and got[0]["scope"] == "prof-1.rounds"
      and got[0]["rows"] == [round_(1), round_(2)], got)
check("not deleted until the phone says it has them (it may have been closed)", left() == 1 and len(at(PHONE).json()["letters"]) == 1)
check("another device cannot say it for the phone", at(DESK, got=[got[0]["id"]]).status_code == 200 and left() == 1)
check("*** the phone has them: nothing is kept here ***", at(PHONE, got=[got[0]["id"]]).json()["letters"] == [] and left() == 0)
check("no history was kept with us by any of it", c.get(f"/api/people/{me}/history", headers=H).json()["kept"] == {})

print("\n-- only what it is for")


def bad(**b):
    return at(DESK, to=PHONE, joined=joined, **b).status_code


play = {"kind": "play", "at": "2026-12-24T10:00:00Z", "data": {"source": "youtube", "id": "x"}}
check("what played is not a game result: refused", bad(scope="yt-1", rows=[play]) == 400)
check("a result with no time, an odd place, or nothing in it: refused", bad(scope="p", rows=[{"kind": "round", "data": {}}]) == 400
      and bad(scope="../x", rows=[round_(1)]) == 400 and bad(scope="p", rows=[]) == 400 and bad(scope="p") == 400)
check("one bigger than the site takes, or too many at once: refused, 413",
      bad(scope="p", rows=[{**round_(1), "data": {"x": "word " * 400}}]) == 413
      and bad(scope="p", rows=[round_(1)] * (sl.HISTORY_POST_MAX + 1)) == 413)
check("a picture inside one is refused (the storage line holds here too)",
      bad(scope="p", rows=[{**round_(1), "data": {"x": "data:image/png;base64,iVBOR"}}]) == 400)
check("a device code of the wrong shape is refused", at("my phone").status_code == 400)
check("*** somebody else's login: 404 ***", at(PHONE, h=OTHER).status_code == 404 and c.delete(url, headers=OTHER).status_code == 404)
check("nothing was left by any of these", left() == 0)

print("\n-- a device that has left, or joined again")
r = at(DESK, to=TV, joined="x", scope="p", rows=[round_(1)]).json()
check("for a device that is not there: not sent, and the sender is told", r["sent"] is False and left() == 0, r)
at(DESK, to=PHONE, joined=joined, scope="p", rows=[round_(3)])
seen(PHONE, "2025-01-01T00:00:00+00:00")
appmod._tidied[0] = float("-inf")
at(DESK)
check("*** a device not opened for the wait goes, with what waited for it ***", left() == 0 and at(DESK).json()["others"] == [])
at(PHONE)
again = at(DESK).json()["others"]
check("...back again, it has joined afresh, so the others send it everything", again[0]["device"] == PHONE and again[0]["joined"] != joined)
check("...and what was meant for it as it was is not sent", at(DESK, to=PHONE, joined=joined, scope="p", rows=[round_(3)]).json()["sent"] is False)
seen(PHONE, "2025-01-01T00:00:00+00:00")
for i in range(P.DEVICES_MAX - 1):
    at(f"dspare00{i}")
there = [o["device"] for o in at(DESK).json()["others"]]
check("past the most devices, the one seen longest ago leaves", len(there) == P.DEVICES_MAX - 1 and PHONE not in there, there)

print("\n-- a device nobody opens does not fill the site")
to = at(DESK).json()["others"][0]
big = [{**round_(1), "data": {"x": "word " * 180}}] * 200
n = 0
while at(DESK, to=to["device"], joined=to["joined"], scope="big", rows=big).json()["sent"] and n < 50:
    n += 1
now = [o for o in at(DESK).json()["others"] if o["device"] == to["device"]][0]
check("*** past the most that may wait, the rest is not taken, and the sender is told why ***", 1 < n < 50 and now["full"] is True and left() == n, (n, now))
check("...the others are not held up by it", all(not o["full"] for o in at(DESK).json()["others"] if o["device"] != to["device"]))
told = []
real, appmod._push.publish = appmod._push.publish, lambda a, p, *x: told.append(p)
ids = [x["id"] for x in at(to["device"]).json()["letters"]]
at(to["device"], got=ids)
appmod._push.publish = real
check("*** it collects: there is room, and the others are told ***", url in told
      and not [o for o in at(DESK).json()["others"] if o["device"] == to["device"]][0]["full"], told)
while ids:
    ids = [x["id"] for x in at(to["device"], got=ids).json()["letters"]]

print("\n-- turned off")
to = at(DESK).json()["others"][0]
at(DESK, to=to["device"], joined=to["joined"], scope="p", rows=[round_(4)])
check("(one is waiting)", left() == 1)
check("*** turning it off deletes what waits, and every device leaves ***", c.delete(url, headers=H).json() == {"removed": 1} and left() == 0
      and appmod.store.pass_others("acct-lee", me, "dnobody00") == [])
turn(False)
check("...and nothing passes after", at(DESK).status_code == 403)

print("\n-- removing the person")
robin = c.post("/api/people", json={"name": "Robin"}, headers=H).json()["id"]
c.put(f"/api/people/{robin}/state/{sl.HISTORY_KEY}", json={"data": {P.PASS_FIELD: True}, "base_version": 0}, headers=H)
c.post(f"/api/people/{robin}/device-pass", json={"device": PHONE}, headers=H)
check("(their phone joined)", len(appmod.store.pass_others("acct-lee", robin, DESK)) == 1)
c.delete(f"/api/people/{robin}", headers=H)
check("their devices go too", appmod.store.pass_others("acct-lee", robin, DESK) == [])

print("\n-- what the page and the public list say")
js = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "client", "device_pass.js"), encoding="utf-8").read()
check("the page's setting is the server's", f"PASS_FIELD = '{P.PASS_FIELD}'" in js)
check("the days are the days everything else waits", P.KEEP_DAYS == turn_games.KEEP_DAYS and f"PASS_KEEP_DAYS = {P.KEEP_DAYS};" in js)
kept = c.get("/api/what-we-store").json()
rows = {s["table"]: s for s in kept["stores"]}
check("*** the public list has both, with the days ***", kept["undocumented"] == [] and f"after {P.KEEP_DAYS} days" in rows["pass_letters"]["what"]
      and f"for {P.KEEP_DAYS} days" in rows["pass_devices"]["what"], kept["undocumented"])

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
