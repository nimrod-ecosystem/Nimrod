"""The owner's button that clears the old saved names (row 2.870): app.py /api/site/saved-names. Made-up names, in a new
temporary database; DATABASE_URL and NIMROD_ENV are taken out before the app is imported.

    python test_saved_names_button.py
"""
import json
import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

passed = failed = 0
SECRET = "Examplol"


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


tmp = tempfile.mkdtemp(prefix="nimrod_names_button_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "b.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["NIMROD_SITE_OWNERS"] = "ownerone"
os.environ["DEVICE_KEYS"] = "ownerone:screenkey-ownerone"
sys.path.insert(0, str(Path(__file__).resolve().parent))

from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
import clear_saved_names as cn  # noqa: E402
from db import SQLiteStore  # noqa: E402

c = TestClient(appmod.app, raise_server_exceptions=False)
s, OWNER, URL, said = appmod.store, {"X-Dev-User": "ownerone"}, "/api/site/saved-names", []


def ask(how, path="", body=None, headers=OWNER):
    r = c.get(URL + path, headers=headers) if how == "get" else c.post(URL + path, json=body or {}, headers=headers)
    said.append(r.text)
    return r


def put(key, data, who="someone"):
    assert s.put_state(who, pid, key, data, 0)[0] == "ok"


def rows():
    with s._tx() as cur:
        cur.execute("SELECT key, data, version FROM state")
        return {k: (json.loads(d), v) for k, d, v in cur.fetchall()}


pid = s.create_profile("someone", "Den")["id"]
dm, tl, clock = (s.add_module(pid, t)["id"] for t in ("datamanager", "timeline", "clock"))
names = {"series": [f"a.csv::{SECRET}"], "tables": [f"{SECRET}.csv"], "range": "year"}
item = {"sel": f"data:{SECRET}", "center": "2026-03-01", "zoom": 3}
gone = "f" * 32
snap = {dm: names, tl: item, clock: {"face": "round"}, f"{clock}--datamanager": names, gone: names, "settings": {"theme": "night"}}
history = {"current": "Mine", "saved": {"Mine": snap}, "versions": [{"name": "Mine", "at": 5, "snapshot": snap}, {"name": "Old", "at": 4, "snapshot": {clock: {"face": "round"}}}]}
put(dm, names)
put(tl, item)
put("history", history)
put(f"history-{dm}", {"current": "A", "saved": {"A": {dm: names}}, "versions": []})
put(f"history-{clock}", {"current": "A", "saved": {"A": {clock: {"face": "round", "note": "data: none"}}}, "versions": []})
put(clock, {"face": "round"})
start = rows()

for name, h in (("somebody who is not an owner", {"X-Dev-User": "someone"}), ("the owner's account on a screen's key alone", {"X-Device-Key": "screenkey-ownerone"})):
    got = [ask("get", headers=h), ask("post", "/clear", {"expect": 4}, h), ask("post", "/back", headers=h)]
    check(f"*** {name}: refused on all three ***", [r.status_code for r in got] == [403] * 3 and rows() == start)

os.environ["NIMROD_ENV"] = "prod"       # as on the live site: a made-up user in a header counts for nothing there
for name, h in (("nobody signed in", {}), ("nobody signed in, saying they are the owner", OWNER)):
    got = [ask("get", headers=h), ask("post", "/clear", {"expect": 4}, h), ask("post", "/back", headers=h)]
    check(f"*** {name}: refused on all three, as the live site runs ***", [r.status_code for r in got] == [401] * 3, str([r.status_code for r in got]))
os.environ.pop("NIMROD_ENV")
check("...and nothing was changed", rows() == start)

j = ask("get").json()
check("the count: two panels and two Histories", (j["to_clear"], j["data_manager"], j["timeline"], j["versions"], j["check"]) == (4, 1, 1, 2, 0), str(j))
check("...changes nothing, and has nothing to put back", rows() == start and j["back"] == 0 and j["until"] is None)
check("a wrong number: 409, nothing changed, no copy", ask("post", "/clear", {"expect": 3}).status_code == 409 and rows() == start and ask("get").json()["back"] == 0)
check("no number, or one that is not one: 400", [ask("post", "/clear", b).status_code for b in ({}, {"expect": "4"}, {"expect": True}, {"expect": -1})] == [400] * 4 and rows() == start)

put("plain", {"tables": [SECRET]})
check("the same shape somewhere else stops it", ask("get").json()["check"] == 1 and ask("post", "/clear", {"expect": 4}).status_code == 409)
with s._tx() as cur:
    cur.execute("DELETE FROM state WHERE key = 'plain'")
check("...and nothing was changed", rows() == start)

real, n = cn.write_row, [0]


def breaks(db, row, data):
    n[0] += 1
    if n[0] == 3:
        raise RuntimeError(f"a row with {SECRET} in it")
    real(db, row, data)


cn.write_row = breaks
r = ask("post", "/clear", {"expect": 4})
cn.write_row = real
check("*** a fault halfway: 500, every row as it was, no copy, and none of its words ***",
      r.status_code == 500 and n[0] == 3 and rows() == start and ask("get").json()["back"] == 0 and SECRET not in r.text, r.text)

r = ask("post", "/clear", {"expect": 4})
after = rows()
check("the clearing says how many", r.status_code == 200 and r.json() == {"cleared": 4}, r.text)
check("*** no name is left anywhere in the settings ***", SECRET not in json.dumps({k: v[0] for k, v in after.items()}))
clean = {dm: {**names, "series": [], "tables": []}, tl: {"sel": None, "center": None, "zoom": 3}, clock: {"face": "round"},
         f"{clock}--datamanager": {**names, "series": [], "tables": []}, gone: {**names, "series": [], "tables": []}, "settings": {"theme": "night"}}
check("*** a History keeps its versions, and everything else in them ***",
      after["history"][0] == {"current": "Mine", "saved": {"Mine": clean}, "versions": [{"name": "Mine", "at": 5, "snapshot": clean}, history["versions"][1]]})
check("the rows without names were not touched", all(after[k] == start[k] for k in (clock, f"history-{clock}")))
j = ask("get").json()
check("a second count: none left, four can be put back, for a week", j["to_clear"] == 0 and j["back"] == 4
      and timedelta(days=6, hours=23) < datetime.fromisoformat(j["until"]) - datetime.now(timezone.utc) <= timedelta(days=cn.KEEP_DAYS), str(j))

s.put_state("someone", pid, tl, {"sel": "own-1", "zoom": 1}, after[tl][1])
r = ask("post", "/back")
back = rows()
check("*** put back: all but the one somebody changed since ***", r.json() == {"back": 3, "skipped": 1} and back[tl][0] == {"sel": "own-1", "zoom": 1}
      and all(back[k][0] == start[k][0] for k in start if k != tl), r.text)
check("...and the copy is gone", ask("get").json()["back"] == 0 and ask("post", "/back").json() == {"back": 0, "skipped": 0})


def copies():
    with s._tx() as cur:
        cur.execute("SELECT COUNT(*) FROM saved_names_back")
        return cur.fetchone()[0]


def age(days):
    with s._tx() as cur:
        cur.execute("UPDATE saved_names_back SET at = ?", ((datetime.now(timezone.utc) - timedelta(days=days)).isoformat(),))


ask("post", "/clear", {"expect": 3})
age(cn.KEEP_DAYS - 1)
check("the copy is there on the sixth day", ask("get").json()["back"] == 3)
age(cn.KEEP_DAYS + 1)
SQLiteStore(os.environ["NIMROD_DB"])
check("*** after the week the site's next start deletes it, with nobody asking ***", copies() == 0)
check("*** no answer held a name, an account or a panel ***", said and not any(x in t for t in said for x in (SECRET, "someone", pid, dm, tl, gone)))

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
