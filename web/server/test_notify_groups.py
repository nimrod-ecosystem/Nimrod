"""Notification groups (notifications step 3) - the rules, and the two routes under them.

    py -3.13 test_notify_groups.py      (or the server's own venv python)

The rules are pure (notify_groups.py). The routes go through FastAPI's TestClient against a throwaway database, because
what matters most - that only the account's OWN people can be on a group, and that one login never reads another's
groups - only exists in the route.
"""
import json
import os
import sys
import tempfile

from notify_groups import GROUPS_MAX, NAME_MAX, clean_groups, clean_name, groups_view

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


def raises(fn):
    try:
        fn()
        return False
    except ValueError:
        return True


# ---------------------------------------------------------------- the rules
section("names")
check("trimmed, inner spaces made one", clean_name("  Up   stairs ") == "Up stairs")
check("an empty name is refused", raises(lambda: clean_name("   ")))
check("a name that is not text is refused", raises(lambda: clean_name(None)))
check(f"a name of {NAME_MAX} characters is kept", clean_name("x" * NAME_MAX) == "x" * NAME_MAX)
check(f"a name of {NAME_MAX + 1} is refused", raises(lambda: clean_name("x" * (NAME_MAX + 1))))
check("a control character is refused", raises(lambda: clean_name("Up\x07stairs")))

section("groups")
own = ["p1", "p2", "p3"]
row = clean_groups({"groups": [{"id": "up", "name": "Upstairs", "people": ["p1", "p2", "p2", "stranger", 5]}]}, own)
check("only the account's own people are kept, once each", row["groups"][0]["people"] == ["p1", "p2"], row)
check("nothing sent is no groups", clean_groups({}, own) == {"groups": []})
check("not an object is refused", raises(lambda: clean_groups([], own)))
check("groups not a list is refused", raises(lambda: clean_groups({"groups": {}}, own)))
check("a bad id is refused", raises(lambda: clean_groups({"groups": [{"id": "Up Stairs", "name": "x"}]}, own)))
check("two groups with one id are refused",
      raises(lambda: clean_groups({"groups": [{"id": "a", "name": "x"}, {"id": "a", "name": "y"}]}, own)))
check("people not a list is refused", raises(lambda: clean_groups({"groups": [{"id": "a", "name": "x", "people": "p1"}]}, own)))
many = {"groups": [{"id": f"g{i}", "name": f"G{i}", "people": []} for i in range(GROUPS_MAX + 1)]}
check(f"more than {GROUPS_MAX} groups are refused", raises(lambda: clean_groups(many, own)))
check(f"{GROUPS_MAX} groups are kept", len(clean_groups({"groups": many["groups"][:GROUPS_MAX]}, own)["groups"]) == GROUPS_MAX)
check("an empty group is kept (filled in later)", clean_groups({"groups": [{"id": "a", "name": "x"}]}, own)["groups"][0]["people"] == [])
check("the view leaves out somebody since removed",
      groups_view({"groups": [{"id": "a", "name": "x", "people": ["p1", "gone"]}]}, own)["groups"][0]["people"] == ["p1"])
check("the view of a row that does not read is none", groups_view({"groups": "nonsense"}, own) == {"groups": []})

# ---------------------------------------------------------------- the routes
tmp = tempfile.mkdtemp(prefix="nimrod_notifygroups_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "notifygroups_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["SESSION_SECRET"] = "test-notify-groups-secret"
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
OWN, OTHER = "acct-groups-owner", "acct-groups-other"


def H(u):
    return {"X-Dev-User": u}


def people(u):
    return c.get("/api/people", headers=H(u)).json()["people"]


section("the routes")
me = people(OWN)[0]["id"]
robin = c.post("/api/people", json={"name": "Robin"}, headers=H(OWN)).json()["id"]
sam = c.post("/api/people", json={"name": "Sam"}, headers=H(OWN)).json()["id"]
theirs = people(OTHER)[0]["id"]

got = c.get("/api/me/notify-groups", headers=H(OWN))
check("a fresh account has no groups", got.status_code == 200 and got.json()["data"] == {"groups": []}, got.text)
v0 = got.json()["version"]
put = c.put("/api/me/notify-groups", headers=H(OWN), content=json.dumps(
    {"data": {"groups": [{"id": "up", "name": "Upstairs", "people": [robin, sam, theirs]}]}, "base_version": v0}))
check("a save is kept", put.status_code == 200, put.text)
read = c.get("/api/me/notify-groups", headers=H(OWN)).json()
check("another account's person is not kept on it", read["data"]["groups"][0]["people"] == [robin, sam], read)
check("the version moved", read["version"] != v0, read)
stale = c.put("/api/me/notify-groups", headers=H(OWN), content=json.dumps(
    {"data": {"groups": []}, "base_version": v0}))
check("a save from an old read is a 409 with the truth", stale.status_code == 409
      and stale.json().get("data", {}).get("groups", [{}])[0].get("id") == "up", stale.text)
bad = c.put("/api/me/notify-groups", headers=H(OWN), content=json.dumps(
    {"data": {"groups": [{"id": "x", "name": ""}]}, "base_version": read["version"]}))
check("a group with no name is a 400, said", bad.status_code == 400 and "name" in bad.text, bad.text)
check("another login reads none of these", c.get("/api/me/notify-groups", headers=H(OTHER)).json()["data"] == {"groups": []})
c.delete(f"/api/people/{sam}", headers=H(OWN))
after = c.get("/api/me/notify-groups", headers=H(OWN)).json()["data"]["groups"][0]["people"]
check("somebody removed from the account leaves the group's view", sam not in after and robin in after, after)
os.environ["NIMROD_ENV"] = "prod"      # read per request by identity.py: no dev stand-in user
try:
    check("signed out is refused (401)", TestClient(appmod.app).get("/api/me/notify-groups").status_code == 401)
finally:
    os.environ.pop("NIMROD_ENV", None)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
