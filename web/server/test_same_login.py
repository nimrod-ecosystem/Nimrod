"""test_same_login.py - a page says whose rows it read, and a save for another login is refused (identity.py).

    py -3.13 test_same_login.py      (or the server's own venv python)

Real sign-ins and sign-outs, one browser's cookies, with the site refusing signed-out requests as it does live. Google is a stand-in.
"""
import os
import sys
import tempfile
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_login_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["SESSION_SECRET"] = "test-same-login-secret"
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
from identity import LOGIN_HEADER as LOGIN, OTHER_LOGIN, READ_AS_HEADER as READ_AS, login_tag  # noqa: E402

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
one = TestClient(appmod.app)                 # one browser


def sign_in(name, c=one):
    who["sub"] = name
    return c.get("/auth/callback", follow_redirects=False).status_code


def sign_out(c=one):
    c.get("/auth/logout", follow_redirects=False)


get = lambda url, h=None, c=one: c.get(url, headers=h or {})  # noqa: E731
put = lambda url, data, v=0, h=None, c=one: c.put(url, json={"data": data, "base_version": v}, headers=h or {})  # noqa: E731
ROW = "/api/user-state/prefs"
SHARED = (ROW, "/api/me/look", "/api/me/made", "/api/me/notify-groups", "/api/me/screens-together", "/api/me/speech-checker")

MARK = lambda c=one: c.cookies.get("nimrod_login")  # noqa: E731
print("\n== the mark a page can read while the site does not answer (identity.py mark_browser) ==")
tab = TestClient(appmod.app)
get("/api/me", c=tab)
check("nobody signed in: no mark", MARK(tab) is None)
sign_in("ann", tab)
check("*** signing in leaves it, with no page opened ***", MARK(tab) == login_tag("google:ann"))
sign_out(tab)
check("*** signing out takes it away ***", MARK(tab) is None)
sign_in("ann", tab); sign_in("bob", tab)
check("*** somebody else signing in changes it, with no page opened ***", MARK(tab) == login_tag("google:bob"))
who["sub"] = "cat"
r = tab.get("/auth/callback", follow_redirects=False)
line = next(x for x in r.headers.get_list("set-cookie") if x.startswith("nimrod_login"))
check("it runs out with the sign-in, and a page may read it", f"Max-Age={appmod.SESSION_S}" in line and "httponly" not in line.lower(), line)
check("an ordinary answer does not send it again", not any("nimrod_login" in x for u in (ROW, "/api/me") for x in get(u, c=tab).headers.get_list("set-cookie")))
tab.cookies.delete("session")
get("/api/me", c=tab)
check("*** a sign-in that ran out takes it away ***", MARK(tab) is None)

print("\n== Sign out, pressed while the site was down (LEAVE_COOKIE) ==")
LEFT = lambda c: c.cookies.get("nimrod_leave")  # noqa: E731
late = TestClient(appmod.app)
sign_in("ann", late)
late.cookies.set("nimrod_leave", login_tag("google:ann"), domain="testserver.local", path="/")
late.get("/index.html")
check("a request that asks for nobody leaves the word there", LEFT(late) is not None)
check("*** the first page that asks who is here finishes it ***", get("/api/me", c=late).status_code == 401)
check("...and the word and the mark go", LEFT(late) is None and MARK(late) is None)
sign_in("ann", late)
check("*** signing in again after that is a sign-in like any other ***", get("/api/me", c=late).status_code == 200 and MARK(late))
late.cookies.set("nimrod_leave", login_tag("google:ann"), domain="testserver.local", path="/")
sign_in("ann", late)
check("*** a new sign-in with the word still there: not signed out ***", LEFT(late) is None and get("/api/me", c=late).status_code == 200)
late.cookies.set("nimrod_leave", login_tag("google:ann"), domain="testserver.local", path="/")
sign_in("bob", late)
check("...nor is somebody else", LEFT(late) is None and get("/api/me", c=late).json()["user"] == "google:bob")
late.cookies.set("nimrod_leave", login_tag("google:bob"), domain="testserver.local", path="/")
sign_out(late)
check("a sign-out that works takes the word away", LEFT(late) is None and get("/api/me", c=late).status_code == 401)

print("\n== what an answer says ==")
sign_in("ann")
r = get(ROW)
ANN = r.headers.get(LOGIN)
check("a read says which login it is for", ANN == login_tag("google:ann") and "ann" not in ANN, ANN)
check("...and so does a save", put(ROW, {"size": 1}, h={READ_AS: ANN}).headers.get(LOGIN) == ANN)
check("...and a no", put(ROW, {"size": 2}, 0, {READ_AS: ANN}).status_code == 409 and put(ROW, {"size": 2}, 0, {READ_AS: ANN}).headers.get(LOGIN) == ANN)
person = get("/api/people").json()["people"][0]["id"]

print("\n== signed out, and somebody else signs in, on the same browser ==")
sign_out()
r = put(ROW, {"size": 9}, 1, {READ_AS: ANN})
check("signed out: 401, and it is nobody's answer", r.status_code == 401 and LOGIN not in r.headers)
sign_in("bob")
BOB = get(ROW).headers.get(LOGIN)
check("the next login is another", BOB and BOB != ANN)
r = get("/api/me", {READ_AS: ANN})
check("who is here (/api/me): the first one's page is told no, and a new page is told which login",
      r.status_code == 412 and get("/api/me").headers.get(LOGIN) == BOB, r.status_code)
for url in SHARED:
    before = get(url).json()
    r = put(url, before["data"] | {"size": 9}, before["version"], {READ_AS: ANN})
    check(f"*** {url}: a save from the first one's page is refused, and nothing changes ***",
          r.status_code == 412 and r.json()["detail"] == OTHER_LOGIN and r.headers.get(LOGIN) == BOB and get(url).json() == before, f"{r.status_code} {r.text[:120]}")
    r = one.patch(url, json={"changes": {"size": 9}, "was": {"size": [None]}}, headers={READ_AS: ANN})
    check("*** ...and so are the last changes of a page that closes ***", r.status_code == 412 and get(url).json() == before, r.status_code)
    check("...and so is a read", get(url, {READ_AS: ANN}).status_code == 412)
    r = put(url, before["data"] | {"size": 9}, before["version"])
    check("*** ...and so is a save from a page opened before pages said whose they were ***", r.status_code == 412 and get(url).json() == before, r.status_code)
EV = {"kind": "press", "data": {}}
check("*** /api/user-events: the same, named or from an older page ***", one.post("/api/user-events/remote", json=EV, headers={READ_AS: ANN}).status_code == 412
      and one.post("/api/user-events/remote", json=EV).status_code == 412 and not get("/api/user-events/remote").json()["events"])
r = put(f"/api/people/{person}/state/x", {"a": 1}, 0, {READ_AS: ANN})
check("a person's own address: the same", r.status_code == 412, r.status_code)
check("the page's own login may read and save", put(ROW, {"size": 5}, 0, {READ_AS: BOB}).status_code == 200 and get(ROW, {READ_AS: BOB}).json()["data"] == {"size": 5})

print("\n== the same person signs back in ==")
sign_out()
sign_in("bob")
check("*** their page goes on saving ***", put(ROW, {"size": 6}, 1, {READ_AS: BOB}).status_code == 200)
check("...and so does one opened before pages said", put(ROW, {"size": 7}, 2).status_code == 200)
sign_in("ann")                               # another account chosen without signing out first
r = put(ROW, {"size": 9}, 1)
check("*** another account chosen without signing out: an older page is refused too ***", r.status_code == 412 and get(ROW).json()["data"] == {"size": 1}, r.status_code)

print("\n== a browser with one login, and pages opened before ==")
other = TestClient(appmod.app)
sign_in("cat", other)
check("*** nothing is different for them ***", all(put(u, get(u, c=other).json()["data"], 0, c=other).status_code == 200 for u in SHARED))

print("\n== a paired screen: a key, and no sign-in ==")
appmod.store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_same_login', 'google:cat', 'Hall', '2026-01-01')")
appmod.store._conn.commit()
KEY, hall = {"X-Device-Key": "nk_test_same_login"}, TestClient(appmod.app)
CAT = get(ROW, KEY, hall).headers.get(LOGIN)
v = get(ROW, KEY, hall).json()["version"]
check("its answers say the login it belongs to", CAT == login_tag("google:cat"))
check("*** it saves, saying so or not ***", put(ROW, {"a": 1}, v, {**KEY, READ_AS: CAT}, hall).status_code == 200 and put(ROW, {"a": 2}, v + 1, KEY, hall).status_code == 200)
check("*** and not as another login ***", put(ROW, {"a": 3}, v + 2, {**KEY, READ_AS: ANN}, hall).status_code == 412)
# A key shown on a browser where the sign-in changed: the key says who it is, not the sign-in.
check("on a browser where the login changed, it is still the key's", put(ROW, {"a": 4}, v + 2, KEY).status_code == 200)

print("\n== the site's list of what it keeps ==")
said = other.get("/api/what-we-store").json()["browser"]
check("says what the sign-in's cookie holds, after signing out too", "id of your login" in said and "scrambled mark" in said, said)
check("...and the cookie a page reads while the site does not answer", "A second cookie" in said and "goes when you sign out" in said, said)
days = next(m for m in appmod.app.user_middleware if m.cls.__name__ == "SignInCookie").kwargs["max_age"] / 86400
check("...and for as many days as it is really kept", f"{days:.0f} days" in said, days)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
