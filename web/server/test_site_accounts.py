"""The site's accounts, for its owners only (2026-12-14).

    py -3.13 test_site_accounts.py

/api/site/accounts answers only a site owner (NIMROD_SITE_OWNERS) signed in as a person; it sends each account's
first person's name, how it signs in, its counts, and the last four characters of its id, never the id itself. The
database is a NEW TEMPORARY FILE (NIMROD_DB); DATABASE_URL and NIMROD_ENV are taken out before the app is imported, so
this never touches a production database. The account ids are made up.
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


tmp = tempfile.mkdtemp(prefix="nimrod_site_accounts_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "site_accounts.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["NIMROD_SITE_OWNERS"] = "ownerone"
os.environ["DEVICE_KEYS"] = "ownerone:screenkey-ownerone"
sys.path.insert(0, str(Path(__file__).resolve().parent))

from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
H = lambda u: {"X-Dev-User": u}  # noqa: E731

# Three accounts: the owner (two people, a dashboard), somebody with one person, and one with only a dashboard.
c.get("/api/people", headers=H("ownerone"))
c.post("/api/people", json={"name": "Second"}, headers=H("ownerone"))
c.post("/api/profiles", json={"name": "Den"}, headers=H("ownerone"))
c.get("/api/people", headers=H("somebodyelse7788"))
c.post("/api/profiles", json={"name": "Lone"}, headers=H("loner1234"))

check("*** somebody not an owner: 403 ***", c.get("/api/site/accounts", headers=H("somebodyelse7788")).status_code == 403)
check("*** the owner's account on a screen's key alone: 403 ***",
      c.get("/api/site/accounts", headers={"X-Device-Key": "screenkey-ownerone"}).status_code == 403)
r = c.get("/api/site/accounts", headers=H("ownerone"))
check("the owner: 200", r.status_code == 200, r.text)
j = r.json() if r.status_code == 200 else {"count": 0, "accounts": []}
by = {a["tail"]: a for a in j["accounts"]}
check("*** every account is counted (3) ***", j["count"] == 3 and len(j["accounts"]) == 3, str(j))
own = by.get("rone") or {}
check("the owner's: marked theirs, two people, one dashboard or more",
      own.get("mine") is True and own.get("people") == 2 and own.get("dashboards", 0) >= 1, str(own))
other = by.get("7788") or {}
check("somebody else's: not theirs, one person, with that person's name",
      other.get("mine") is False and other.get("people") == 1 and isinstance(other.get("name"), str) and other.get("name"), str(other))
check("*** no account id is ever sent, only its last four characters ***",
      "ownerone" not in r.text and "somebodyelse7788" not in r.text and "loner1234" not in r.text, r.text)
check("each row has only the fields it should",
      all(set(a) == {"mine", "tail", "sign_in", "name", "since", "people", "dashboards", "screens", "last_seen"} for a in j["accounts"]))
check("oldest first", [a["since"] for a in j["accounts"]] == sorted(a["since"] for a in j["accounts"]))

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
