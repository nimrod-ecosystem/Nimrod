"""test_open_connections.py - sign-out holds, for connections (open_connections.py).

    py -3.13 test_open_connections.py      (or the server's own venv python)

Real sign-ins, sign-outs, and connections to the real app. Google is a stand-in; the logins are made up.
"""
import asyncio
import json
import os
import sys
import tempfile
import threading
import time
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_out_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["SESSION_SECRET"] = "test-sign-out-secret"
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
import sign_in_cookie  # noqa: E402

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
from starlette.websockets import WebSocketDisconnect  # noqa: E402


class Browser:
    def __init__(self, site, key=None):
        self.site, self.cookie, self.key = site, None, key

    def ask(self, url, method="GET", **kw):
        self.site.cookies.clear()
        h = {"Cookie": f"session={self.cookie}"} if self.cookie else {}
        if self.key:
            h["X-Device-Key"] = self.key
        r = self.site.request(method, url, headers=h, follow_redirects=False, **kw)
        for line in r.headers.get_list("set-cookie"):
            if line.startswith("session="):
                v = line.split(";")[0][len("session="):]
                self.cookie = None if v == "null" else v
        self.site.cookies.clear()
        return r

    def sign_in(self, sub):
        who["sub"] = sub
        self.ask("/auth/callback")
        return self

    def person(self):
        return self.ask("/api/people").json()["people"][0]["id"]

    def drive(self, pid, role="driver"):
        t = self.ask(f"/api/drive/ticket/{pid}", "POST").json()["ticket"]
        return self.site.websocket_connect(f"/api/drive/{pid}?t={t}&role={role}")

    def game(self):
        return self.site.websocket_connect("/api/game?t=" + self.ask("/api/game/ticket", "POST").json()["ticket"])


def hears(ws, want=lambda m: False, s=3.0):
    """The messages until one is wanted, or the code it closed with, or None when neither comes."""
    box = []

    def go():
        try:
            while True:
                m = ws.receive_json()
                if want(m):
                    box.append(m)
                    return
        except WebSocketDisconnect as e:
            box.append(e.code)
        except Exception as e:
            box.append(repr(e))
    t = threading.Thread(target=go, daemon=True)
    t.start()
    t.join(s)
    return box[0] if box else None


def pong(ws):
    ws.send_json({"type": "ping", "n": 7})
    return hears(ws, lambda m: m.get("type") == "pong") not in (None, 4401)


def bye(m):
    return m.get("type") == "signal" and m["signal"].get("kind") == "bye"


def offer(session, purpose="call"):
    return {"type": "signal", "signal": {"kind": "offer", "sdp": "v=0", "purpose": purpose, "session": session}}


with TestClient(appmod.app) as site:
    print("\n== the remote ==")
    ann, other = Browser(site).sign_in("ann"), Browser(site).sign_in("ann")
    pid = ann.person()
    with appmod.store._tx() as cur:
        cur.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_open', 'google:ann', 'Wall', '2026-01-01')")
    kiosk = Browser(site, "nk_test_open")
    with ann.drive(pid) as a, other.drive(pid) as b, ann.drive(pid, "screen") as mine, kiosk.drive(pid, "screen") as wall:
        check("four are open, and answer", all(pong(w) for w in (a, b, mine, wall)))
        ann.ask("/auth/logout")
        check("*** she signs out: her remote closes ***", hears(a) == 4401)
        check("*** ...and her screen in another tab ***", hears(mine) == 4401)
        check("her other computer, signed in by itself, stays", pong(b))
        check("*** the paired screen stays ***", pong(wall))
        b.send_json({"type": "verb", "verb": "next"})
        check("...and is still driven from there", hears(wall, lambda m: m.get("type") == "verb") not in (None, 4401))

    print("\n== a ticket bought just before ==")
    ann.sign_in("ann")
    t = ann.ask(f"/api/drive/ticket/{pid}", "POST").json()["ticket"]
    g, n = ann.ask("/api/game/ticket", "POST").json()["ticket"], ann.ask("/api/stream/ticket", "POST").json()["ticket"]
    ann.ask("/auth/logout")
    for name, url in (("the remote", f"/api/drive/{pid}?t={t}&role=driver"), ("a game", f"/api/game?t={g}")):
        try:
            with site.websocket_connect(url) as w:
                got = hears(w, lambda m: True, 1)
        except WebSocketDisconnect as e:
            got = e.code
        check(f"*** does not open {name} afterwards ***", got == 4401, got)
    check("...nor the notices of changes", site.get(f"/api/stream?t={n}").status_code == 401)

    print("\n== a call ==")
    for name, purpose in (("a call", "call"), ("a phone as a microphone", "phone-mic")):
        ann.sign_in("ann")
        with ann.drive(pid) as a, kiosk.drive(pid, "screen") as wall:
            a.send_json(offer("s1", purpose))
            rang = hears(wall, lambda m: m.get("type") == "signal")
            wall.send_json({"type": "signal", "signal": {"kind": "answer", "sdp": "v=0", "purpose": purpose, "session": "s1"}})
            got = hears(a, lambda m: m.get("type") == "signal" and m["signal"]["kind"] == "answer")
            check(f"{name}: rung and answered", isinstance(rang, dict) and isinstance(got, dict), [rang, got])
            ann.ask("/auth/logout")
            end = hears(wall, bye)
            check("*** the caller signs out: the screen hears a hang-up, for that call ***",
                  isinstance(end, dict) and end["signal"]["session"] == "s1" and end["signal"]["purpose"] == purpose, end)
    ann.sign_in("ann")
    with other.drive(pid) as b, ann.drive(pid, "screen") as mine:
        b.send_json(offer("s2"))
        hears(mine, lambda m: m.get("type") == "signal")
        mine.send_json({"type": "signal", "signal": {"kind": "answer", "sdp": "v=0", "purpose": "call", "session": "s2"}})
        hears(b, lambda m: m.get("type") == "signal")
        ann.ask("/auth/logout")
        end = hears(b, bye)
        check("*** the one who answered signs out: the caller hears it ***", isinstance(end, dict) and end["signal"]["session"] == "s2", end)
    ann.sign_in("ann")
    with kiosk.drive(pid, "screen") as wall:
        with ann.drive(pid) as a:
            a.send_json(offer("s3"))
            hears(wall, lambda m: m.get("type") == "signal")
            wall.send_json({"type": "signal", "signal": {"kind": "answer", "sdp": "v=0", "purpose": "call", "session": "s3"}})
            hears(a, lambda m: m.get("type") == "signal")
        ann.ask("/auth/logout")
        check("*** also when her connection was away at that moment ***", isinstance(hears(wall, bye), dict))
    ann.sign_in("ann")
    with ann.drive(pid) as a, kiosk.drive(pid, "screen") as wall:
        a.send_json(offer("s4"))
        hears(wall, lambda m: m.get("type") == "signal")
        a.send_json({"type": "signal", "signal": {"kind": "bye", "purpose": "call", "session": "s4"}})
        hears(wall, bye)
        ann.ask("/auth/logout")
        check("a call already over is not hung up again", hears(wall, bye, 0.7) is None)

    print("\n== what must not end a call ==")
    ann.sign_in("ann")
    with ann.drive(pid) as a, kiosk.drive(pid, "screen") as wall:
        a.send_json(offer("s5"))
        hears(wall, lambda m: m.get("type") == "signal")
        for url in ("/", "/kiosk.html", "/library.html", "/api/me", "/api/people", "/auth/login"):
            ann.ask(url)                                 # a page loaded again, another page; and a sign-in begun and left
        with ann.drive(pid) as again:                    # another tab, opened and closed
            pong(again)
        tab = Browser(site)
        tab.cookie = ann.cookie
        lost = tab.site.get("/api/me", headers={"Cookie": f"session={ann.cookie}"})     # no mark: it is put back
        check("the mark is put back", lost.status_code == 200 and "nimrod_login=" in str(lost.headers.get_list("set-cookie")))
        keep, sign_in_cookie.RENEW_S = sign_in_cookie.RENEW_S, -1
        was = ann.cookie
        time.sleep(1.1)                                  # a cookie is stamped to the second
        ann.ask("/api/me")                               # the daily renewal
        sign_in_cookie.RENEW_S = keep
        ann.ask("/api/me")
        check("the cookie is renewed", ann.cookie and ann.cookie != was)
        other.sign_in("ann")                             # her other computer signs out and in
        other.ask("/auth/logout")
        other.sign_in("ann")
        check("*** pages loaded again, the mark put back, the cookie renewed, another computer signed out: the call goes on ***",
              pong(a) and hears(wall, bye, 0.7) is None)

    print("\n== signing in again ==")
    ann.sign_in("ann")
    with ann.drive(pid) as a:
        ann.sign_in("ann")
        check("*** as the same login: it stays open ***", pong(a))
        ann.ask("/auth/logout")
        check("*** ...and the sign-out after that closes it ***", hears(a) == 4401)
    ann.sign_in("ann")
    with ann.drive(pid) as a:
        ann.sign_in("bob")
        check("*** as somebody else: it closes ***", hears(a) == 4401)

    print("\n== a game, and the notices ==")
    ann.sign_in("ann")
    with ann.game() as host, other.game() as guest:
        host.send_json({"kind": "room", "open": {"game": "quiz_mix", "seats": ["Ann"]}})
        m = hears(host, lambda m: m.get("code"))
        guest.send_json({"kind": "join", "code": (m or {}).get("code"), "seats": [{"name": "Pat"}]})
        joined = hears(guest, lambda m: True)
        ann.ask("/auth/logout")
        check("*** her game closes ***", hears(host) == 4401)
        end = hears(guest, lambda m: m.get("why") == "host-left")
        check("*** ...and the others in it are told ***", isinstance(end, dict), [m, joined, end])
    ann.sign_in("ann")
    n = ann.ask("/api/stream/ticket", "POST").json()["ticket"]

    async def here():
        return False
    notices = site.portal.call(appmod.stream, SimpleNamespace(is_disconnected=here), n).body_iterator

    async def following():
        try:
            return await asyncio.wait_for(anext(notices), 3)
        except StopAsyncIteration:
            return "over"
    first, waiting = site.portal.call(following), site.portal.start_task_soon(following)
    ann.ask("/auth/logout")
    check("*** the notices of changes end ***", first.startswith("retry") and waiting.result(5) == "over")
    asked = appmod._open
    print(f"\nstill kept: {len(asked)} connections, {len(asked._calls)} calls")
    check("nothing is kept once they are closed", len(asked) == 0 and len(asked._calls) == 0)

print(f"\n{passed} passed, {failed} failed")
sys.stdout.flush()
os._exit(1 if failed else 0)                   # a listener that never heard anything must not keep this waiting
