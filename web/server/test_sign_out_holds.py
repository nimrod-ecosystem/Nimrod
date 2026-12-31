"""test_sign_out_holds.py - sign-out holds (sign_in_cookie.py, identity.py).

    py -3.13 test_sign_out_holds.py      (or the server's own venv python)

Real sign-ins and sign-outs, with the site refusing signed-out requests as it does live. Google is a stand-in; the logins are made up.
"""
import json
import os
import sys
import tempfile
import threading
import time
from base64 import b64decode, b64encode
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_out_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
SECRET = os.environ["SESSION_SECRET"] = "test-sign-out-secret"
from fastapi.testclient import TestClient  # noqa: E402
from itsdangerous import TimestampSigner  # noqa: E402
import app as appmod  # noqa: E402
from identity import login_tag  # noqa: E402
from db import SQLiteStore, _later  # noqa: E402

passed = failed = 0


def check(name, ok, detail=""):
    global passed, failed
    passed, failed = passed + bool(ok), failed + (not ok)
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok or detail == "" else f"   {detail}"))


who = {"sub": ""}


async def token(_request):
    return {"userinfo": {"sub": who["sub"], "email": f"{who['sub']}@example.com"}}


async def redirect(request, uri, **_extra):          # as the real one does: it keeps something in the cookie on the way out
    request.session["_state_google_x"] = {"data": 1}
    return appmod.RedirectResponse(url="https://accounts.example/")


appmod.oauth = SimpleNamespace(google=SimpleNamespace(authorize_access_token=token, authorize_redirect=redirect))
appmod.GOOGLE_OK = True
os.environ["NIMROD_ENV"] = "prod"
ROW = "/api/user-state/prefs"


class Browser:
    """One browser's cookie, held here so that requests can overlap."""

    def __init__(self, cookie=None):
        self.cookie = cookie
        self.mark = None                # the one a page can read (identity.py mark_browser)

    def take(self, r):
        for line in r.headers.get_list("set-cookie"):
            if line.startswith("session="):
                v = line.split(";")[0][len("session="):]
                self.cookie = None if v == "null" else v
            if line.startswith("nimrod_login="):
                self.mark = line.split(";")[0][len("nimrod_login="):].strip('"') or None
        return r

    def ask(self, url, cookie=None, method="GET", mark=None, **kw):
        c = TestClient(appmod.app)
        sent = [f"{k}={v}" for k, v in (("session", cookie or self.cookie), ("nimrod_login", mark or self.mark)) if v]
        return c.request(method, url, headers={"Cookie": "; ".join(sent)} if sent else {}, follow_redirects=False, **kw)

    def go(self, url, **kw):
        return self.take(self.ask(url, **kw))

    def sign_in(self, name):
        who["sub"] = name
        self.go("/auth/callback")
        return self.cookie

    def me(self):
        r = self.go("/api/me")
        return r.json().get("user") if r.status_code == 200 else r.status_code


def inside(cookie):
    return json.loads(b64decode(cookie.rsplit(".", 2)[0]))


def late(browser, meanwhile, url="/api/people"):
    """`meanwhile` happens during a request for `url`."""
    started, carry_on, out = threading.Event(), threading.Event(), {}
    name = "get_state" if url == "/api/me" else "people_rows"
    real = getattr(appmod.store, name)

    def slow(*a, **k):
        started.set()
        carry_on.wait(20)
        return real(*a, **k)

    setattr(appmod.store, name, slow)
    sent, mark = browser.cookie, browser.mark
    t = threading.Thread(target=lambda: out.update(r=browser.ask(url, cookie=sent, mark=mark)))
    t.start()
    began = started.wait(20)
    setattr(appmod.store, name, real)
    meanwhile()
    carry_on.set()
    t.join(20)
    browser.take(out["r"])
    return began and out["r"].status_code


print("\n== sign-out holds ==")
b = Browser()
b.sign_in("ann")
check("signed in", b.me() == "google:ann")
got = late(b, lambda: b.go("/auth/logout"))
check("the page's request was under way, and was answered", got == 200, got)
check("*** still signed out ***", b.me() == 401, b.me())

b = Browser()
b.sign_in("ann")
got = late(b, lambda: (b.go("/auth/logout"), b.sign_in("bob")))
check("*** the next sign-in holds ***", got == 200 and b.me() == "google:bob", b.me())
b = Browser()
b.sign_in("ann")
got = late(b, lambda: b.sign_in("bob"))
check("*** ...with no sign-out in between ***", got == 200 and b.me() == "google:bob", b.me())

print("\n== the mark a page can read ==")
ANN, BOB = login_tag("google:ann"), login_tag("google:bob")
b = Browser()
b.sign_in("ann")
b.me()
check("it is there with a sign-in", b.mark == ANN, b.mark)
got = late(b, lambda: b.go("/auth/logout"), "/api/me")
check("*** it goes with a sign-out, and stays gone ***", got == 200 and b.mark is None, b.mark)
b.sign_in("ann")
b.me()
got = late(b, lambda: (b.go("/auth/logout"), b.sign_in("bob"), b.me()), "/api/me")
check("*** it is the next sign-in's, and stays so ***", got == 200 and b.mark == BOB, b.mark)
b, copy = Browser(), Browser()
b.sign_in("ann")
b.me()
copy.cookie, copy.mark = b.cookie, b.mark
b.go("/auth/logout")
copy.me()
check("a browser whose sign-in is over has none", copy.mark is None, copy.mark)

b = Browser()
b.sign_in("ann")
r = b.ask("/api/me")                     # answered before the sign-out, and arrives after it
b.go("/auth/logout")
b.take(r)
check("*** the other order: the same ***", b.mark is None and b.me() == 401, b.mark)
b.sign_in("ann")
r = b.ask("/api/me")
b.go("/auth/logout")
b.sign_in("bob")
b.take(r)
check("*** ...and for the next sign-in ***", b.mark == BOB and b.me() == "google:bob", b.mark)

print("\n== a sign-in that is over ==")
b = Browser()
kept = b.sign_in("ann")
b.go("/auth/logout")
check("*** it is nobody's ***", Browser(kept).me() == 401, Browser(kept).me())
check("...for a save too", b.ask(ROW, cookie=kept, method="PUT", json={"data": {"a": 1}, "base_version": 0}).status_code == 401)
check("...and `/` is the front page, not Home", b.ask("/", cookie=kept).status_code == 200)
old = Browser(kept)
old.go("/auth/logout")
check("...signing out with it is no error", old.me() == 401)
old = Browser(kept)
old.go("/auth/login")
check("*** ...and a sign-in started with it can be finished ***", old.cookie != kept and "_state_google_x" in inside(old.cookie))
old.sign_in("ann")
check("...as somebody signed in", old.me() == "google:ann")
kept = Browser().sign_in("ann")
b = Browser(kept)
b.sign_in("bob")
check("the same once somebody else signed in", Browser(kept).me() == 401 and b.me() == "google:bob")

print("\n== only that browser ==")
one, two = Browser(), Browser()
one.sign_in("ann")
two.sign_in("ann")
one.go("/auth/logout")
check("*** the same login on another device stays signed in ***", two.me() == "google:ann" and one.me() == 401)
one.sign_in("ann")
check("signing back in works", one.me() == "google:ann" and two.me() == "google:ann")

print("\n== a sign-in made before this ==")


def made(session, days_ago=0.0):
    signer = TimestampSigner(SECRET)
    signer.get_timestamp = lambda: int(time.time() - days_ago * 86400)
    return signer.sign(b64encode(json.dumps(session).encode())).decode()


before = made({"user": "google:ann", "email": None}, 3)
b = Browser(before)
check("*** nobody is signed out by the change ***", b.me() == "google:ann")
pair = [Browser(before), Browser(before)]
for x in pair:
    x.go("/api/me")
check("its first answers agree, whichever arrives last", inside(pair[0].cookie) == inside(pair[1].cookie) and "sid" in inside(pair[0].cookie))
b2 = Browser(before)
got = late(b2, lambda: b2.go("/auth/logout"))
check("*** a sign-out holds for it too ***", got == 200 and b2.me() == 401 and Browser(before).me() == 401, b2.me())

print("\n== staying signed in ==")
b = Browser()
fresh = b.sign_in("cat")
r = b.ask("/api/me")
check("nothing changed: no cookie", not r.headers.get_list("set-cookie"), r.headers.get_list("set-cookie"))
session = inside(fresh)
aged = made(session, 2)
r = b.ask("/api/me", cookie=aged)
check("*** a visit after some days makes the 30 days start again ***", bool(r.headers.get_list("set-cookie")) and "Max-Age=2592000" in r.headers["set-cookie"])
check("...for the mark too", any(x.startswith("nimrod_login=") and "Max-Age=2592000" in x for x in r.headers.get_list("set-cookie")))
check("a cookie of more than 30 days is over", Browser(made(session, 31)).me() == 401)
got = late(Browser(aged), lambda: None)
b = Browser(aged)
got = late(b, lambda: b.go("/auth/logout"))
check("*** ...and a sign-out holds ***", got == 200 and b.me() == 401, b.me())
b = Browser(aged)
check("a changed cookie is nobody's", Browser(fresh[:-3] + "abc").me() == 401)

print("\n== nobody else is signed out ==")
key = "nk_test_sign_out_holds"
appmod.store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES(?,?,?,?)",
                           (appmod.store._key_fingerprint(key), "google:ann", "Kitchen", "2026-12-30T00:00:00+00:00"))
appmod.store._conn.commit()
KEY = {"X-Device-Key": key}
c = TestClient(appmod.app)
check("a paired screen is let in by its key", c.get("/api/me", headers=KEY).json().get("user") == "google:ann")
b = Browser()
over = b.sign_in("ann")
on = Browser()
on.sign_in("ann")
b.go("/auth/logout")
check("*** ...and still is after a sign-out of the same login ***", c.get("/api/me", headers=KEY).status_code == 200)
r = c.get("/api/me", headers={**KEY, "Cookie": f"session={over}"})
check("*** ...on the very browser that signed out, too ***", r.status_code == 200 and r.json()["screen"] is True, r.text[:80])
again = SQLiteStore(os.environ["NIMROD_DB"])         # the server starts again, on the same database
appmod.set_ended_sign_ins(again.sign_in_ended, again.end_sign_in)
check("*** the server starts again: who was signed in still is, and who was not is not ***", on.me() == "google:ann" and Browser(over).me() == 401)
appmod.set_ended_sign_ins(appmod.store.sign_in_ended, appmod.store.end_sign_in)
aged = made(inside(on.cookie), 5)
pages = [Browser(aged) for _ in range(6)]
both = [threading.Thread(target=x.go, args=("/api/me",)) for x in pages]
[t.start() for t in both]
[t.join(20) for t in both]
check("*** six pages renew at the same moment: every one of their cookies is good ***",
      all(x.cookie != aged and x.me() == "google:ann" for x in pages) and len({inside(x.cookie)["sid"] for x in pages}) == 1)

print("\n== what is kept, and for how long ==")
rows = lambda: appmod.store._conn.execute("SELECT mark, ended_at FROM ended_sign_ins").fetchall()  # noqa: E731
b = Browser()
sid = inside(b.sign_in("dan"))["sid"]
n = len(rows())
b.go("/auth/logout")
check("signing out keeps one more", len(rows()) == n + 1)
check("*** neither the id nor the login is in it ***", sid not in str(rows()) and "dan" not in str(rows()) and "google" not in str(rows()))
appmod.store._conn.execute("UPDATE ended_sign_ins SET ended_at=?", (_later(-32 * 86400),))
b.sign_in("dan")
b.go("/auth/logout")
check("*** the ones older than a cookie can be are deleted ***", len(rows()) == 1, len(rows()))
check("the page that says what is kept describes it", "ended_sign_ins" not in appmod.store.describe_storage()["undocumented"])

print("\n== the database does not answer ==")


def broken(*_a):
    raise RuntimeError("no answer")


b = Browser()
kept = b.sign_in("eve")
real = appmod.store.sign_in_ended, appmod.store.end_sign_in
appmod.set_ended_sign_ins(broken, broken)
check("*** neither signed in nor signed out: try again ***", b.ask("/api/me").status_code == 503)
r = b.ask("/")
check("*** ...and `/` is Home, which waits, and not the front page ***", r.is_redirect and r.headers["location"] == "/home", r.status_code)
b.me()
check("*** the mark stays as it is ***", b.mark == login_tag("google:eve"), b.mark)
check("*** a paired screen is not asked about ***", c.get("/api/me", headers=KEY).status_code == 200)
b.go("/auth/logout")
check("*** signing out still signs this browser out ***", "user" not in inside(b.cookie))
appmod.set_ended_sign_ins(*real)
check("...and it is, once the database is back", b.me() == 401)
check("nobody's sign-in was lost by it", Browser(kept).me() == "google:eve")

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
