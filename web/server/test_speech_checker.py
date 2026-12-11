"""The account's speech checker (2026-12-10) - the rules, and the two routes under them.

    py -3.13 test_speech_checker.py      (or the server's own venv python)

The rules are pure (speech_checker.py). The routes go through FastAPI's TestClient against a throwaway database, because
what matters most - one login never reads another's checker, and a screen in a room may read it but not change it -
only exists in the route.
"""
import json
import os
import sys
import tempfile
import time

from speech_checker import EMPTY, KEY_MAX, NAME_MAX, OFF_MAX, URL_MAX, checker_view, clean_checker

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
section("the row")
ok = clean_checker({"url": " wss://desk.example.ts.net/speech ", "name": "  The   desktop ", "key": "a b",
                    "off": ["k1", "k1", "bad id!", 5, "k2"], "extra": 1})
check("the address and name are trimmed; the pass phrase is kept as typed",
      ok["url"] == "wss://desk.example.ts.net/speech" and ok["name"] == "The desktop" and ok["key"] == "a b", ok)
check("unticked screens: good ids once each, the rest dropped", ok["off"] == ["k1", "k2"], ok)
check("an unknown field is dropped", "extra" not in ok, ok)
check("nothing sent is no checker", clean_checker({}) == EMPTY)
check("ws:// is kept (warned about on the screen, as the person's own row is)", clean_checker({"url": "ws://100.1.2.3:8797/speech"})["url"].startswith("ws://"))
check("an address that is not ws:// or wss:// is refused", raises(lambda: clean_checker({"url": "https://desk/speech"})))
check("an address with a space is refused", raises(lambda: clean_checker({"url": "wss://a b/speech"})))
check(f"an address over {URL_MAX} characters is refused", raises(lambda: clean_checker({"url": "wss://" + "x" * URL_MAX})))
check(f"a name over {NAME_MAX} is refused", raises(lambda: clean_checker({"name": "x" * (NAME_MAX + 1)})))
check(f"a pass phrase over {KEY_MAX} is refused", raises(lambda: clean_checker({"key": "x" * (KEY_MAX + 1)})))
check("a control character in the pass phrase is refused", raises(lambda: clean_checker({"key": "a\x07b"})))
check("off not a list is refused", raises(lambda: clean_checker({"off": "k1"})))
check(f"more than {OFF_MAX} unticked screens are refused", raises(lambda: clean_checker({"off": [f"k{i}" for i in range(OFF_MAX + 1)]})))
check("not an object is refused", raises(lambda: clean_checker([])))
check("the view of a row that does not read is the empty one", checker_view({"url": "nonsense"}) == EMPTY)
check("the view of nothing is the empty one", checker_view(None) == EMPTY)

# ---------------------------------------------------------------- the routes
tmp = tempfile.mkdtemp(prefix="nimrod_speechchecker_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "speechchecker_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["SESSION_SECRET"] = "test-speech-checker-secret"
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
OWN, OTHER = "acct-checker-owner", "acct-checker-other"
URL = "/api/me/speech-checker"


def H(u):
    return {"X-Dev-User": u}


section("the routes")
c.get("/api/people", headers=H(OWN))   # the account exists
got = c.get(URL, headers=H(OWN))
check("a fresh account has no checker", got.status_code == 200 and got.json()["data"] == EMPTY, got.text)
v0 = got.json()["version"]
put = c.put(URL, headers=H(OWN), content=json.dumps(
    {"data": {"url": "wss://desk.example.ts.net/speech", "name": "Desktop", "off": ["screen-a"]}, "base_version": v0}))
check("a person's save is kept", put.status_code == 200, put.text)
read = c.get(URL, headers=H(OWN)).json()
check("it reads back", read["data"]["url"] == "wss://desk.example.ts.net/speech" and read["data"]["off"] == ["screen-a"], read)
check("the version moved", read["version"] != v0, read)
stale = c.put(URL, headers=H(OWN), content=json.dumps({"data": {"url": ""}, "base_version": v0}))
check("a save from an old read is a 409 with the truth", stale.status_code == 409
      and stale.json().get("data", {}).get("url") == "wss://desk.example.ts.net/speech", stale.text)
bad = c.put(URL, headers=H(OWN), content=json.dumps({"data": {"url": "http://x"}, "base_version": read["version"]}))
check("a bad address is a 400, said", bad.status_code == 400 and "wss://" in bad.text, bad.text)
check("another login reads none of it", c.get(URL, headers=H(OTHER)).json()["data"] == EMPTY)

section("a screen in a room")
store = appmod.store
store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_checker_screen', ?, 'Hall', ?)",
                    (OWN, int(time.time())))
store._conn.commit()
SCREEN = {"X-Device-Key": "nk_test_checker_screen"}
sr = c.get(URL, headers=SCREEN)
check("*** a screen may READ the checker (it has to use it) ***", sr.status_code == 200
      and sr.json()["data"]["url"] == "wss://desk.example.ts.net/speech", sr.text)
sw = c.put(URL, headers=SCREEN, content=json.dumps({"data": {"url": ""}, "base_version": sr.json()["version"]}))
check("*** but may not CHANGE where a room's sound is sent (403, said) ***", sw.status_code == 403
      and "signed in" in sw.text, sw.text)
check("...and nothing changed", c.get(URL, headers=H(OWN)).json()["data"]["url"] == "wss://desk.example.ts.net/speech")

os.environ["NIMROD_ENV"] = "prod"      # read per request by identity.py: no dev stand-in user
try:
    check("signed out is refused (401)", TestClient(appmod.app).get(URL).status_code == 401)
finally:
    os.environ.pop("NIMROD_ENV", None)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
