"""Who a paired screen is for: said by the screen, asked for from another device (row 2.923).

    py -3.13 test_screen_person.py
"""
from __future__ import annotations

import base64
import json
import os
import tempfile

_TMP = tempfile.mkdtemp(prefix="nimrod_person_")
os.environ["NIMROD_DB"] = os.path.join(_TMP, "person.db")
os.environ.pop("DATABASE_URL", None)

from fastapi.testclient import TestClient  # noqa: E402
from itsdangerous import TimestampSigner  # noqa: E402

import app as appmod  # noqa: E402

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


def session_cookie(user):
    signer = TimestampSigner(os.environ.get("SESSION_SECRET", "dev-only-insecure-change-me"))
    return signer.sign(base64.b64encode(json.dumps({"user": user}).encode("utf-8"))).decode("utf-8")


def pair(owner_client, label):
    bare = TestClient(appmod.app)
    req = bare.post("/api/screen-pair/request", json={"label": label}).json()
    owner_client.post("/api/screen-pair/claim", json={"code": req["code"]})
    key = bare.post("/api/screen-pair/status", json={"code": req["code"], "poll_token": req["poll_token"]}).json()["device_key"]
    return bare, {"X-Device-Key": key}


saved_env = os.environ.get("NIMROD_ENV")
os.environ["NIMROD_ENV"] = "prod"
try:
    owner = TestClient(appmod.app)
    owner.cookies.set("session", session_cookie("google:owner-1"))
    other = TestClient(appmod.app)
    other.cookies.set("session", session_cookie("google:other-2"))
    room, ROOM = pair(owner, "Kitchen screen")
    hall, HALL = pair(owner, "Hall screen")
    first = owner.get("/api/people").json()["people"][0]
    made = owner.post("/api/people", json={"name": "Robin"}).json()
    robin = made.get("id") or made["person"]["id"]
    dash = owner.post("/api/profiles", json={"name": "Robin's", "person_id": robin})
    assert dash.status_code in (200, 201), dash.text
    alone = owner.post("/api/people", json={"name": "Sam"}).json()
    sam = alone.get("id") or alone["person"]["id"]
    theirs = other.get("/api/people").json()["people"][0]["id"]

    def row(label="Kitchen screen"):
        return next(x for x in owner.get("/api/screens").json()["screens"] if x["label"] == label)

    kid = row()["id"]
    url = f"/api/screens/{kid}/person"

    section("a screen says who it is for")
    check("paired, it is tied to nobody: pairing asks nothing", row()["person"] is None and row()["person_want"] is None)
    check("it cannot be set before it has said anything", owner.put(url, json={"person_id": robin}).status_code == 409)
    r = room.post("/api/device/person", json={"person_id": first["id"]}, headers=ROOM)
    check("*** with its own key: heard, and nothing is asked of it ***", r.status_code == 200 and r.json() == {"want": None}, r.text)
    check("the list says who, by name", row()["person"] == {"id": first["id"], "lock": False, "name": first["name"]}, str(row()))
    check("a signed-in browser has no screen to say it for", owner.post("/api/device/person", json={"person_id": robin}).status_code == 400)

    section("*** set from another device ***")
    r = owner.put(url, json={"person_id": robin, "lock": True})
    check("the owner asks for it", r.status_code == 200, r.text)
    check("the list says what is waiting", row()["person_want"] == {"id": robin, "lock": True, "name": "Robin"}, str(row()))
    want = room.post("/api/device/person", json={"person_id": first["id"]}, headers=ROOM).json()["want"]
    check("the screen is told who, by name, and whether to keep it for only them", want["person_id"] == robin and want["lock"] is True and want["name"] == "Robin", str(want))
    check("*** only that screen is told ***", hall.post("/api/device/person", json={}, headers=HALL).json() == {"want": None})
    r = room.post("/api/device/person", json={"person_id": robin, "locked": True, "done": "not-this-one"}, headers=ROOM).json()
    check("finished with a different order: this one still waits", r["want"] and r["want"]["n"] == want["n"])
    r = room.post("/api/device/person", json={"person_id": robin, "locked": True, "done": want["n"]}, headers=ROOM).json()
    check("*** done once: the site forgets it, so a pick at the screen afterwards stays ***", r == {"want": None} and row()["person_want"] is None and row()["person"]["lock"] is True)
    owner.put(url, json={"person_id": robin})
    owner.put(url, json={"person_id": ""})
    check("never mind takes it back", row()["person_want"] is None)

    section("who may not")
    check("*** a screen in a room may not set another ***", room.put(f"/api/screens/{row('Hall screen')['id']}/person", json={"person_id": robin}, headers=ROOM).status_code == 403)
    check("another account's screen is the same 404 as none", other.put(url, json={"person_id": theirs}).status_code in (404, 409))
    check("somebody who is not on this account", owner.put(url, json={"person_id": theirs}).status_code == 404)
    r = owner.put(url, json={"person_id": sam})
    check("somebody with no dashboard: said so, and nothing waits", r.status_code == 409 and "no dashboard" in r.json()["detail"] and row()["person_want"] is None, r.text)
finally:
    if saved_env is None:
        os.environ.pop("NIMROD_ENV", None)
    else:
        os.environ["NIMROD_ENV"] = saved_env

print(f"\n{passed} passed, {failed} failed")
raise SystemExit(1 if failed else 0)
