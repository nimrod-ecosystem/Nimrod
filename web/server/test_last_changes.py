"""test_last_changes.py - what a page that is closing had changed and not yet saved (last_changes.py): the rules, then the routes.

    py -3.13 test_last_changes.py      (or the server's own venv python)
"""
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import last_changes as L  # noqa: E402

passed = failed = 0


def check(name, ok, detail=""):
    global passed, failed
    passed, failed = passed + bool(ok), failed + (not ok)
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok or detail == "" else f"   {detail}"))


print("\n== the rules ==")
on = L.laid_on
check("put on the row, the rest kept", on({"a": 1, "z": 9}, {"a": 2}, {"a": [1]}) == ({"a": 2, "z": 9}, []))
check("a setting nobody had made yet: no value and null are the same", on({}, {"a": 2}, {"a": [None]}) == ({"a": 2}, []))
check("over what the page itself had just sent", on({"a": 2}, {"a": 3}, {"a": [1, 2]}) == ({"a": 3}, []))
check("*** changed elsewhere meanwhile: theirs stays, and the page's other change still goes in ***",
      on({"a": 7, "b": 1}, {"a": 2, "b": 5}, {"a": [1], "b": [1]}) == ({"a": 7, "b": 5}, ["a"]))
check("already there: nothing to do, and not said to be left", on({"a": 2}, {"a": 2}, {"a": [1]}) == ({"a": 2}, []))
check("the page did not say what it knew: left", on({"a": 1}, {"a": 2}, {}) == ({"a": 1}, ["a"]))
check("true is not 1", on({"a": True}, {"a": 2}, {"a": [1]})[1] == ["a"])
for k in ("screenPeople", "intercomAllowed", "noteWriters", "visitors", "picked"):
    check(f"*** who may reach somebody is left alone: {k} ***", on({k: []}, {k: ["x"]}, {k: [[]]}) == ({k: []}, [k]))
part = lambda seen, text="": {"id": "s1", "kind": "about", "options": {"seenBy": seen, "text": text}}  # noqa: E731
check("*** a page part is not opened to visitors this way ***",
      on({"sections": [part("me")]}, {"sections": [part("visitors")]}, {"sections": [[part("me")]]})[1] == ["sections"])
check("...and not taken off, if they see it", on({"sections": [part("visitors")]}, {"sections": []}, {"sections": [[part("visitors")]]})[1] == ["sections"])
check("...but its words are kept", on({"sections": [part("visitors")]}, {"sections": [part("visitors", "Hi")]}, {"sections": [[part("visitors")]]})[1] == [])

os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_last_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["SESSION_SECRET"] = "test-last-changes-secret"
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
H = lambda u: {"X-Dev-User": u}  # noqa: E731
req = lambda m, u, p, b=None: c.request(m, p, json=b, headers=H(u))  # noqa: E731
ANN, BOB = "acct-ann", "acct-bob"
prof = req("POST", ANN, "/api/profiles", {"name": "Room"}).json()
person = req("GET", ANN, "/api/people").json()["people"][0]["id"]

print("\n== the routes ==")
for name, url, a, b in (("a screen's row", f"/api/profiles/{prof['id']}/state/settings", "size", "tone"),
                        ("a person's row", f"/api/people/{person}/state/input-bindings", "size", "tone"),
                        ("the older address", "/api/user-state/prefs", "size", "tone")):
    v = req("PUT", ANN, url, {"data": {a: 1, "keep": 1}, "base_version": 0}).json()["version"]
    # Its first save (tone) got in, then the page closed with another change (size).
    req("PUT", ANN, url, {"data": {a: 1, "keep": 1, b: 1}, "base_version": v})
    r = req("PATCH", ANN, url, {"changes": {a: 2, b: 1}, "was": {a: [1], b: [None, 1]}})
    now = req("GET", ANN, url).json()
    check(f"*** {name}: both changes are there, and the rest ***", r.status_code == 200 and now["data"] == {a: 2, b: 1, "keep": 1}, f"{r.status_code} {now}")
    check("...and the answer is the row as it now is", r.json().get("data") == now["data"] and r.json()["version"] == now["version"] and r.json()["left"] == [])
    again = req("PATCH", ANN, url, {"changes": {a: 2}, "was": {a: [1]}}).json()
    check("...sent twice: nothing is written", again["version"] == now["version"])
    req("PUT", ANN, url, {"data": {**now["data"], a: 50}, "base_version": now["version"]})
    late = req("PATCH", ANN, url, {"changes": {a: 3}, "was": {a: [2]}}).json()
    check("*** ...and an old one does not go over a newer one ***", late["left"] == [a] and req("GET", ANN, url).json()["data"][a] == 50, late)
    no = req("PATCH", BOB, url, {"changes": {a: 9}, "was": {a: [50, None]}})
    check("...nor from another login", req("GET", ANN, url).json()["data"][a] == 50, no.status_code)
    if "user-state" not in url:
        check("......which is told no", no.status_code in (403, 404), no.status_code)

lists = f"/api/people/{person}/state/input-bindings"
r = req("PATCH", ANN, lists, {"changes": {"screenPeople": [{"account": BOB, "see": True}]}, "was": {"screenPeople": [None]}}).json()
check("*** who may see a screen does not change this way, through the route either ***", r["left"] == ["screenPeople"] and "screenPeople" not in req("GET", ANN, lists).json()["data"])
look = req("PATCH", ANN, "/api/me/look", {"changes": {"theme": "warm"}, "was": {"theme": [None]}})
check("the login's own rows take it too, by their own rules", look.status_code == 200, look.text[:200])
made = req("PATCH", ANN, "/api/me/made", {"changes": {"other": 1}, "was": {"other": [None]}})
check("...which still say no to what they do not keep", made.status_code == 400, made.status_code)

# Another save gets in between the read and the write: tried again, on the row as it is then.
url, real, n = f"/api/profiles/{prof['id']}/state/busy", appmod.store.put_state, {"n": 0}


def crowded(u, p, k, data, base):
    if k == "busy" and n["n"] < 2:
        n["n"] += 1
        cur = appmod.store.get_state(u, p, k)
        real(u, p, k, {**cur["data"], f"x{n['n']}": 1}, cur["version"])
    return real(u, p, k, data, base)


appmod.store.put_state = crowded
r = req("PATCH", ANN, url, {"changes": {"a": 1}, "was": {"a": [None]}})
appmod.store.put_state = real
check("*** others writing at the same moment: all of it is kept ***", r.status_code == 200 and req("GET", ANN, url).json()["data"] == {"a": 1, "x1": 1, "x2": 1}, r.text)

print("\n== a paired screen: the same no as the ordinary save ==")
SCREEN_KEY = "nk_test_last_screen"
SCREEN = {"X-Device-Key": SCREEN_KEY}
appmod.store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES(?, ?, 'Hall', '2026-01-01')", (SCREEN_KEY, ANN))
appmod.store._conn.commit()
people = f"/api/people/{person}/state"
CAL = [{"account": "acct-cal", "see": True}]
new = {"format": "nimrod.made.v1", "at": 1, "project": {"name": "x"}}
guarded = [(f"{people}/input-bindings", {k: v}) for k, v in (("screenPeople", CAL), ("intercomAllowed", CAL), ("noteWriters", ["acct-cal"]))]
guarded += [("/api/user-state/input-bindings", dict(ch)) for _u, ch in guarded]
guarded += [(f"{people}/input-bindings", {"size": 77, "screenPeople": CAL})]
guarded += [(f"{people}/page", ch) for ch in ({"visitors": "connections"}, {"picked": ["x"]}, {"sections": [part("visitors")]}, {"theme": "warm"})]
guarded += [("/api/me/speech-checker", {"url": "http://10.0.0.9"}), ("/api/me/made", {"made_a": new})]
for url, ch in guarded:
    before = req("GET", ANN, url).json()
    was = {k: [before["data"].get(k)] for k in ch}
    put = c.put(url, json={"data": {**before["data"], **ch}, "base_version": before["version"]}, headers=SCREEN)
    pat = c.patch(url, json={"changes": ch, "was": was}, headers=SCREEN)
    after = req("GET", ANN, url).json()
    check(f"*** {url.replace(person, '...')} {', '.join(ch)}: refused alike, and unchanged ***",
          put.status_code == 403 and pat.status_code == put.status_code and pat.json() == put.json() and after == before, f"{put.status_code} {put.text[:120]} | {pat.status_code} {pat.text[:120]}")
url = f"{people}/input-bindings"
before = req("GET", ANN, url).json()
r = c.patch(url, json={"changes": {"tone": 12}, "was": {"tone": [before["data"].get("tone")]}}, headers=SCREEN)
check("...and what a screen may save, it still may", r.status_code == 200 and req("GET", ANN, url).json()["data"] == {**before["data"], "tone": 12}, r.text[:200])
for url in (f"/api/people/{person}/state/input-bindings", f"/api/profiles/{prof['id']}/state/settings"):
    bad = c.patch(url, json={"changes": {"tone": 99}, "was": {"tone": [12, None]}}, headers={"X-Device-Key": "nk_nobody"})
    check("a key nobody paired: the same no as the ordinary save", bad.status_code == c.put(url, json={"data": {}, "base_version": 0}, headers={"X-Device-Key": "nk_nobody"}).status_code and bad.status_code >= 400 and req("GET", ANN, url).json()["data"].get("tone") != 99, bad.status_code)

print("\n== a page from before this version, and what it does not know ==")
url = f"/api/profiles/{prof['id']}/state/settings"
before = req("GET", ANN, url).json()
for what, body in (("the ordinary save's own words", {"data": {"size": 1}, "base_version": before["version"]}), ("nothing", {}), ("a list", {"changes": [1]}),
                   ("no word of what it knew", {"changes": {"size": 1}}), ("that said wrongly", {"changes": {"size": 1}, "was": {"size": 50}}),
                   ("no changes", {"changes": {}, "was": {}})):
    r = req("PATCH", ANN, url, body)
    check(f"sent {what}: nothing changes", r.status_code in (200, 422) and req("GET", ANN, url).json() == before, f"{r.status_code} {r.text[:120]}")
old = req("PUT", ANN, url, {"data": {**before["data"], "size": 51}, "base_version": before["version"]})
check("*** an older page's ordinary save works as it did ***", old.status_code == 200 and req("GET", ANN, url).json()["data"] == {**before["data"], "size": 51})
# A setting this version does not know: whatever the ordinary save does with it, on every kind of row.
for name, url in (("a screen", f"/api/profiles/{prof['id']}/state/%s"), ("a person", f"{people}/%s"), ("the older address", "/api/user-state/%s")):
    ch = {"fromTheFuture": {"x": [1]}}
    req("PUT", ANN, url % "one", {"data": {"keep": 1}, "base_version": 0}), req("PUT", ANN, url % "two", {"data": {"keep": 1}, "base_version": 0})
    req("PUT", ANN, url % "one", {"data": {"keep": 1, **ch}, "base_version": 1})
    req("PATCH", ANN, url % "two", {"changes": ch, "was": {"fromTheFuture": [None]}})
    check(f"an unknown setting on {name}'s row: as the ordinary save keeps it, and the rest untouched", req("GET", ANN, url % "one").json() == req("GET", ANN, url % "two").json())
for url in ("/api/me/look", "/api/me/notify-groups", "/api/me/screens-together", "/api/me/speech-checker", "/api/me/made"):
    before = req("GET", ANN, url).json()
    p = req("PATCH", ANN, url, {"changes": {"fromTheFuture": 1}, "was": {"fromTheFuture": [None]}})
    mid = req("GET", ANN, url).json()
    o = req("PUT", ANN, url, {"data": {**mid["data"], "fromTheFuture": 1}, "base_version": mid["version"]})
    check(f"...and {url} answers it as the ordinary save does, with nothing changed", p.status_code == o.status_code and mid["data"] == before["data"] == req("GET", ANN, url).json()["data"], f"{p.status_code} {o.status_code} {mid}")
none = req("PATCH", ANN, f"/api/people/{person}/state/no such key", {"changes": {"a": 1}, "was": {"a": [None]}})
check("a row that cannot be: the same no", none.status_code == req("PUT", ANN, f"/api/people/{person}/state/no such key", {"data": {}, "base_version": 0}).status_code, none.status_code)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
