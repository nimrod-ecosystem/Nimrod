"""test_list_pass.py - whose to-do list the helper may read out (app.py list_pass, row 2.902).

    py -3.13 test_list_pass.py      (or the server's own venv python)

Real sign-ins with a stand-in for Google, and a helper's key made the way a helper gets one.
"""
import os
import sys
import tempfile
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_listpass_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["SESSION_SECRET"] = "test-list-pass-secret"
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

passed = failed = 0


def check(name, ok, detail=""):
    global passed, failed
    passed, failed = passed + bool(ok), failed + (not ok)
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok or detail == "" else f"   {detail}"))


who = {"sub": ""}


async def token(_request):
    return {"userinfo": {"sub": who["sub"], "email": f"{who['sub']}@example.com"}}


appmod.oauth = SimpleNamespace(google=SimpleNamespace(authorize_access_token=token))
appmod.GOOGLE_OK = True
os.environ["NIMROD_ENV"] = "prod"


def browser(name=None):
    c = TestClient(appmod.app)
    if name:
        who["sub"] = name
        c.get("/auth/callback", follow_redirects=False)
    return c


def helper_key(owner):
    c = TestClient(appmod.app)
    got = c.post("/api/screen-pair/request", json={"label": "Nimrod Helper"}).json()
    owner.post("/api/screen-pair/claim", json={"code": got["code"]})
    return c.post("/api/screen-pair/status", json={"code": got["code"], "poll_token": got["poll_token"]}).json()["device_key"]


ann, bob, nobody, helper = browser("ann"), browser("bob"), browser(), TestClient(appmod.app)
KEY = {"X-Device-Key": helper_key(ann)}
new = lambda c, h=None: c.post("/api/helper/list-pass", headers=h or {})  # noqa: E731
ask = lambda p, h=KEY: helper.post("/api/helper/list-pass/check", json={"helper_pass": p}, headers=h)  # noqa: E731

p = new(ann).json()["pass"]
check("*** signed in to the helper's own account: yes ***", ask(p).json() == {"ok": True})
check("...once: the same pass again is no", ask(p).json() == {"ok": False})
check("*** signed in to another account on the same computer: no ***", ask(new(bob).json()["pass"]).json() == {"ok": False})
check("*** signed out: there is no pass to have ***", new(nobody).status_code == 401 and "pass" not in new(nobody).json())
check("a screen's own key gets none: anybody in the room can be at it", new(TestClient(appmod.app), KEY).status_code == 403)
check("a made-up pass, or none, is no", ask("nonsense").json() == {"ok": False} and ask("").json() == {"ok": False})
p = new(ann).json()["pass"]
check("only a helper's key may ask", ann.post("/api/helper/list-pass/check", json={"helper_pass": p}).status_code == 403
      and ask(p, {}).status_code == 401 and ask(p).json() == {"ok": True})
p = new(ann).json()["pass"]
ann.get("/auth/logout", follow_redirects=False)
check("*** after signing out, no new one ***", new(ann).status_code == 401)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
