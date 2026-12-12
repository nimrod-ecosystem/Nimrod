"""Notices to a phone or tablet (push step 2) - the rules, the routes, and a letter going on to a device.

    py -3.13 test_webpush.py

The rules are pure (webpush.py). The routes go through FastAPI's TestClient against a throwaway database; nothing is
sent to a real push service: webpush.send's `sender` seam stands in for pywebpush, and the keys are made here.
"""
import base64
import json
import os
import sys
import tempfile

import webpush as W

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


K = "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM"
A = "tBHItJI5svbpez7KI4CCXg"
SUB = {"endpoint": "https://fcm.googleapis.com/fcm/send/abc123", "keys": {"p256dh": K, "auth": A}}

# ---------------------------------------------------------------- the rules
section("which push services")
check("Chrome's (FCM), Firefox's, Apple's and Windows' are known",
      all(W.service_known(u) for u in ("https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x",
                                       "https://web.push.apple.com/x", "https://db5p.notify.windows.com/w/?token=x")))
check("*** any other address is refused (the server must not POST wherever it is told) ***",
      not W.service_known("https://evil.example/x") and not W.service_known("https://fcm.googleapis.com.evil.example/x")
      and not W.service_known("http://fcm.googleapis.com/x") and not W.service_known("https://127.0.0.1/x"))
check("a subscription from a known service is kept, keys and all", W.clean_subscription(SUB) == SUB)
check("an unknown service is refused, naming the host",
      raises(lambda: W.clean_subscription({**SUB, "endpoint": "https://push.example.net/x"})))
check("keys that are not base64url are refused", raises(lambda: W.clean_subscription({**SUB, "keys": {"p256dh": "a b", "auth": A}})))
check("no keys is refused", raises(lambda: W.clean_subscription({"endpoint": SUB["endpoint"]})))
check("not an object is refused", raises(lambda: W.clean_subscription("x")))

section("the row")
row = W.add({}, SUB, "p1", "  Mike's   phone ", now=100)
check("a device is added with its person, name and the words off", row["subs"][0]["person"] == "p1"
      and row["subs"][0]["label"] == "Mike's phone" and row["subs"][0]["words"] is False, row)
row2 = W.add(row, SUB, "p2", "phone", now=200)
check("the same push address again replaces it (one device, one entry)", len(row2["subs"]) == 1 and row2["subs"][0]["person"] == "p2")
check("no person is refused", raises(lambda: W.add({}, SUB, "", "x")))
many = {"subs": [{**SUB, "endpoint": f"{SUB['endpoint']}{i}", "person": "p1"} for i in range(W.SUBS_MAX)]}
check(f"more than {W.SUBS_MAX} devices is refused, said", raises(lambda: W.add(many, SUB, "p1", "x")))
v = W.view(row, SUB["endpoint"])
check("the page's view has no keys and no address, and says which is this device",
      v == [{"label": "Mike's phone", "person": "p1", "words": False, "added": 100, "mine": True}], v)
check("words on, for one device", W.set_words(row, SUB["endpoint"], True)["subs"][0]["words"] is True)
check("removed", W.remove(row, SUB["endpoint"]) == {"subs": []})
check("a row that does not read is none", W.rows_of({"subs": "x"}) == [] and W.rows_of(None) == [])

section("what the lock screen shows")
letter = {"from": "p9", "fromName": "Robin", "to": "p1", "words": "come here when you have a minute"}
p = W.payload_for("come-here", letter, False)
check("*** by default only that a notice came, never its words or who ***", p["title"] == "A notice from the family"
      and p["body"] == "" and "Robin" not in json.dumps(p), p)
check("an urgent kind says so, still without words", W.payload_for("emergency", letter, False)["title"].startswith("An urgent"))
check("with words on: who and the words, from the sender's own letter", W.payload_for("come-here", letter, True)["body"]
      == "Robin: come here when you have a minute")
check("a reply's words are its answer", W.payload_for("reply", {"fromName": "Sam", "answer": "On my way"}, True)["body"] == "Sam: On my way")
check("an older letter with no words: just that one came", W.payload_for("hungry", {"fromName": "Sam"}, True)["body"] == "")
check("control characters never reach the phone", "\x07" not in W.payload_for("reply", {"fromName": "A\x07", "answer": "b\x00"}, True)["body"])
check("opens Nimrod's own page", p["url"] == "/home.html")

section("sending")
pub, priv = W.make_keys()
check("a key pair: a 65-byte public point and a 32-byte private key",
      len(base64.urlsafe_b64decode(pub + "==")) == 65 and len(base64.urlsafe_b64decode(priv + "=")) == 32)
k = (pub, priv, "https://nimrodecosystem.com")
sent = []
check("201 from the service is ok", W.send(SUB, {"title": "t"}, k, sender=lambda *a: (sent.append(a), 201)[1]) == "ok")
check("the claims name the site, not a person", sent[0][3] == {"sub": "https://nimrodecosystem.com"}, sent)
check("410 is gone (forget the device)", W.send(SUB, {}, k, sender=lambda *a: 410) == "gone")
check("404 is gone too", W.send(SUB, {}, k, sender=lambda *a: 404) == "gone")
check("500 is an error, kept", W.send(SUB, {}, k, sender=lambda *a: 500) == "error")
def boom(*a):
    raise ConnectionError("down")
check("a service that is down is said, never raised", W.send(SUB, {}, k, sender=boom) == "error")
os.environ.pop("NIMROD_VAPID_PUBLIC", None); os.environ.pop("NIMROD_VAPID_PRIVATE", None)
check("no keys in the environment: off", W.send(SUB, {}) == "off" and W.keys() is None)
check("pywebpush itself is installed here", W.library())

# ---------------------------------------------------------------- the routes
tmp = tempfile.mkdtemp(prefix="nimrod_webpush_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "webpush_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["SESSION_SECRET"] = "test-webpush-secret"
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
OWN, OTHER = "acct-webpush-owner", "acct-webpush-other"


def H(u):
    return {"X-Dev-User": u}


section("the routes")
me = c.get("/api/people", headers=H(OWN)).json()["people"][0]["id"]
theirs = c.get("/api/people", headers=H(OTHER)).json()["people"][0]["id"]
got = c.get("/api/me/webpush", headers=H(OWN)).json()
check("no keys on the server: the key is null (the card says sending is not on)", got == {"key": None, "devices": []}, got)
os.environ["NIMROD_VAPID_PUBLIC"], os.environ["NIMROD_VAPID_PRIVATE"] = pub, priv
check("with keys: the public key, for the browser", c.get("/api/me/webpush", headers=H(OWN)).json()["key"] == pub)
r = c.post("/api/me/webpush/subscribe", headers=H(OWN), json={"subscription": SUB, "personId": me, "label": "Phone"})
check("a device subscribes for one of the account's people", r.status_code == 200 and r.json()["devices"][0]["mine"], r.text)
r = c.post("/api/me/webpush/subscribe", headers=H(OWN), json={"subscription": SUB, "personId": theirs, "label": "x"})
check("*** never for another account's person ***", r.status_code in (403, 404), r.text)
r = c.post("/api/me/webpush/subscribe", headers=H(OWN), json={"subscription": {**SUB, "endpoint": "https://evil.example/x"}, "personId": me})
check("an unknown push service is a 400, said", r.status_code == 400 and "not one Nimrod knows" in r.text, r.text)
check("another login sees none of these devices", c.get("/api/me/webpush", headers=H(OTHER)).json()["devices"] == [])

section("a letter goes on to the person's devices")
calls = []
was_send = W.send
W.send = lambda sub, payload, k=None, sender=None: (calls.append((sub["endpoint"], payload)), "ok")[1]
try:
    r = c.post(f"/api/people/{me}/events/notify", headers=H(OWN), json={"kind": "come-here", "data": {
        "from": me, "fromName": "Robin", "to": me, "words": "come here when you have a minute"}})
    check("the letter is kept as before", r.status_code == 200, r.text)
    check("*** and sent on to the device that asked for this person, without its words ***", len(calls) == 1
          and calls[0][0] == SUB["endpoint"] and calls[0][1]["body"] == "", calls)
    c.post(f"/api/people/{me}/events/other-stream", headers=H(OWN), json={"kind": "x", "data": {}})
    check("another stream sends nothing", len(calls) == 1, calls)
    c.post("/api/me/webpush/words", headers=H(OWN), json={"endpoint": SUB["endpoint"], "words": True})
    c.post(f"/api/people/{me}/events/notify", headers=H(OWN), json={"kind": "reply", "data": {"fromName": "Sam", "answer": "On my way"}})
    check("with the device's words on, the words go", calls[-1][1]["body"] == "Sam: On my way", calls[-1])
    W.send = lambda sub, payload, k=None, sender=None: "gone"
    c.post(f"/api/people/{me}/events/notify", headers=H(OWN), json={"kind": "hungry", "data": {}})
    check("*** a device the push service says is gone (410) is forgotten ***", c.get("/api/me/webpush", headers=H(OWN)).json()["devices"] == [])
finally:
    W.send = was_send

section("the device's own buttons")
c.post("/api/me/webpush/subscribe", headers=H(OWN), json={"subscription": SUB, "personId": me, "label": "Phone"})
W.send = lambda sub, payload, k=None, sender=None: "ok"
try:
    t = c.post("/api/me/webpush/test", headers=H(OWN), json={"endpoint": SUB["endpoint"]}).json()
    check("Send a test: ok", t == {"ok": True, "result": "ok"}, t)
finally:
    W.send = was_send
check("a test for a device not getting notices is a 404",
      c.post("/api/me/webpush/test", headers=H(OWN), json={"endpoint": "https://fcm.googleapis.com/fcm/send/none"}).status_code == 404)
r = c.post("/api/me/webpush/unsubscribe", headers=H(OWN), json={"endpoint": SUB["endpoint"]})
check("Stop notices here: gone", r.status_code == 200 and r.json()["devices"] == [], r.text)
os.environ["NIMROD_ENV"] = "prod"
try:
    check("signed out is refused (401)", TestClient(appmod.app).get("/api/me/webpush").status_code == 401)
finally:
    os.environ.pop("NIMROD_ENV", None)
    os.environ.pop("NIMROD_VAPID_PUBLIC", None); os.environ.pop("NIMROD_VAPID_PRIVATE", None)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
