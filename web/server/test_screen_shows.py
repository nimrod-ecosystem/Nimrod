"""What a device shows, chosen from another device (2026-12-09).

    py -3.13 test_screen_shows.py

Mike: "Could you make it so I could select which Nimrod module/dashboard shows on it from another device logged into
Nimrod." A device (the Core Ink) says with its own key what it can show and is told what it should show; a signed-in
person picks one of those on the screens list. A screen in a room may not pick for another; another account's screen is
the same 404 as none; a device may not be set to something it did not say it can show.
"""
from __future__ import annotations

import base64
import json
import os
import tempfile

_TMP = tempfile.mkdtemp(prefix="nimrod_shows_")
os.environ["NIMROD_DB"] = os.path.join(_TMP, "shows.db")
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


CAN = [{"id": "didyouknow", "label": "Did you know"}, {"id": "brickbreaker", "label": "Brick breaker"}]

saved_env = os.environ.get("NIMROD_ENV")
os.environ["NIMROD_ENV"] = "prod"
try:
    owner = TestClient(appmod.app)
    owner.cookies.set("session", session_cookie("google:owner-1"))
    other = TestClient(appmod.app)
    other.cookies.set("session", session_cookie("google:other-2"))
    ink, INK = pair(owner, "Core Ink")
    room, ROOM = pair(owner, "Kitchen screen")

    section("the device asks, saying what it can show")
    r = ink.post("/api/device/shows", json={"can_show": CAN}, headers=INK)
    check("*** with its own key: told its own choice (\"\") until somebody picks ***",
          r.status_code == 200 and r.json() == {"shows": ""}, r.text)
    rows = owner.get("/api/screens").json()["screens"]
    row = next(x for x in rows if x["label"] == "Core Ink")
    check("the screens list carries what it can show, with names", row["can_show"] == CAN, str(row))
    check("...and that it shows its own choice", row["shows"] == "")
    kitchen = next(x for x in rows if x["label"] == "Kitchen screen")
    check("a screen that has not said: nothing it can show listed", kitchen["can_show"] == [], str(kitchen))
    r = owner.post("/api/device/shows", json={"can_show": CAN})
    check("*** a signed-in browser with no device key: refused (400), it has no device row ***", r.status_code == 400, r.text)
    r = TestClient(appmod.app).post("/api/device/shows", json={"can_show": CAN}, headers={"X-Device-Key": "nk_nope"})
    check("a key nobody issued: 401", r.status_code == 401, r.text)

    section("the list a device sends is cleaned")
    junk = [{"id": "Bad Id", "label": "x"}, {"id": "didyouknow", "label": "<b>x</b>"}, {"id": "didyouknow", "label": "again"},
            "not a dict", {"id": "clock"}] + [{"id": f"m{i}", "label": f"M {i}"} for i in range(40)]
    ink.post("/api/device/shows", json={"can_show": junk}, headers=INK)
    row = next(x for x in owner.get("/api/screens").json()["screens"] if x["label"] == "Core Ink")
    ids = [x["id"] for x in row["can_show"]]
    check("a bad id and a repeat are dropped; a bad name becomes the id",
          ids[:2] == ["didyouknow", "clock"] and row["can_show"][0]["label"] == "didyouknow" and row["can_show"][1]["label"] == "clock",
          str(row["can_show"][:3]))
    check("*** at most CAN_SHOW_MAX ***", len(ids) == appmod.CAN_SHOW_MAX, str(len(ids)))
    ink.post("/api/device/shows", json={"can_show": CAN}, headers=INK)

    section("*** a person picks, from another device ***")
    iid = row["id"]
    r = owner.put(f"/api/screens/{iid}/shows", json={"shows": "brickbreaker"})
    check("the owner, signed in: set", r.status_code == 200 and r.json()["shows"] == "brickbreaker", r.text)
    r = ink.post("/api/device/shows", json={"can_show": CAN}, headers=INK)
    check("*** the device's next ask is told ***", r.json() == {"shows": "brickbreaker"}, r.text)
    r = owner.put(f"/api/screens/{iid}/shows", json={"shows": "clock"})
    check("*** something it did not say it can show: 400 ***", r.status_code == 400, r.text)
    r = owner.put(f"/api/screens/{iid}/shows", json={"shows": "../etc"})
    check("not a module id: 400", r.status_code == 400, r.text)
    r = other.put(f"/api/screens/{iid}/shows", json={"shows": "didyouknow"})
    check("*** another account: the same 404 as no screen ***", r.status_code == 404, r.text)
    r = room.put(f"/api/screens/{iid}/shows", json={"shows": "didyouknow"}, headers=ROOM)
    check("*** a screen in a room, by its own key: 403 (a person picks) ***", r.status_code == 403, r.text)
    r = owner.put(f"/api/screens/{kitchen['id']}/shows", json={"shows": "clock"})
    check("a screen that has not said what it can show takes any module id", r.status_code == 200, r.text)
    r = owner.put(f"/api/screens/{iid}/shows", json={"shows": ""})
    check("back to its own choice", r.status_code == 200 and ink.post("/api/device/shows", json={"can_show": CAN}, headers=INK).json() == {"shows": ""})
    r = owner.put("/api/screens/zzzzzzzz/shows", json={"shows": ""})
    check("no such screen: 404", r.status_code == 404, r.text)

    section("*** a browser screen turned on to be sent modules (2026-12-10, screen_sent.js) ***")
    owner.put(f"/api/screens/{kitchen['id']}/shows", json={"shows": ""})
    r = room.post("/api/device/shows", json={"can_show": [], "any_module": True}, headers=ROOM)
    check("it says so with its own key, and is told its own choice", r.status_code == 200 and r.json() == {"shows": ""}, r.text)
    kitchen = next(x for x in owner.get("/api/screens").json()["screens"] if x["label"] == "Kitchen screen")
    check("*** the list says it takes any module ***", kitchen["any_module"] is True and kitchen["can_show"] == [], str(kitchen))
    core = next(x for x in owner.get("/api/screens").json()["screens"] if x["label"] == "Core Ink")
    check("...and a device with its own list does not", core["any_module"] is False and core["can_show"] == CAN, str(core))
    r = owner.put(f"/api/screens/{kitchen['id']}/shows", json={"shows": "trivia"})
    check("a person sends it a module", r.status_code == 200, r.text)
    r = room.post("/api/device/shows", json={"can_show": [], "any_module": True}, headers=ROOM)
    check("*** its next ask is told ***", r.json() == {"shows": "trivia"}, r.text)
    r = owner.put(f"/api/screens/{kitchen['id']}/shows", json={"shows": "Not An Id"})
    check("still only a module id", r.status_code == 400, r.text)
    owner.put(f"/api/screens/{kitchen['id']}/shows", json={"shows": ""})
    r = room.post("/api/device/shows", json={"can_show": [], "any_module": False}, headers=ROOM)
    kitchen = next(x for x in owner.get("/api/screens").json()["screens"] if x["label"] == "Kitchen screen")
    check("turned off at the screen: the list stops offering it", kitchen["any_module"] is False, str(kitchen))
    r = owner.put(f"/api/screens/{kitchen['id']}/shows", json={"shows": "trivia"})
    check("*** and a module can no longer be sent to it (400) ***", r.status_code == 400, r.text)
    r = room.post("/api/device/shows", json={"can_show": [], "any_module": "yes"}, headers=ROOM)
    kitchen = next(x for x in owner.get("/api/screens").json()["screens"] if x["label"] == "Kitchen screen")
    check("only a real true turns it on", kitchen["any_module"] is False, str(kitchen))
finally:
    if saved_env is None:
        os.environ.pop("NIMROD_ENV", None)
    else:
        os.environ["NIMROD_ENV"] = saved_env

print(f"\n{passed} passed, {failed} failed")
raise SystemExit(1 if failed else 0)
