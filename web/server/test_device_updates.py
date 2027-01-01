"""A controller's new program over Wi-Fi (device_updates.py, firmware/tools/sign_firmware.py; 2026-12-27).

    py -3.13 test_device_updates.py

Nothing installs until a signed-in person asks; only a program made for that board, carrying the updater, signed, and
small enough is offered; a failed update is not offered again by itself. The key here is made for the test and dropped.
"""
from __future__ import annotations

import base64
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
_TMP = tempfile.mkdtemp(prefix="nimrod_updates_")
os.environ["NIMROD_DB"] = os.path.join(_TMP, "updates.db")
os.environ.pop("DATABASE_URL", None)
sys.path.insert(0, os.path.join(HERE, "..", "..", "firmware", "tools"))

from cryptography.hazmat.primitives.asymmetric import ec  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from itsdangerous import TimestampSigner  # noqa: E402

import app as appmod  # noqa: E402
import device_updates as du  # noqa: E402
import release_firmware as rf  # noqa: E402
import desk_try as dt  # noqa: E402
import sign_firmware as sf  # noqa: E402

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


KEY = ec.generate_private_key(ec.SECP256R1())
PUB = KEY.public_key()


def target(tid, board, version="0.4.0", size=1000, signed=True, label=None):
    t = {"id": tid, "label": label or tid, "chip": "ESP32-S3", "board": board,
         "parts": [{"path": f"{tid}/app.bin", "offset": 65536, "bytes": size, "sha256": "ab" * 32}]}
    if signed:
        t["update"] = sf.sign_target(KEY, t, version)
    return t


section("the signature")
U = target("dial_wifi", "dial")["update"]
check("*** what was signed checks out ***", sf.verify_update(PUB, U))
for field, other in (("board", "atoms3r"), ("target", "dial_buttons"), ("version", "0.3.9"), ("bytes", 1001), ("sha256", "cd" * 32)):
    check(f"*** a changed {field} does not ***", not sf.verify_update(PUB, {**U, field: other}))
check("another key's does not", not sf.verify_update(ec.generate_private_key(ec.SECP256R1()).public_key(), U))
check("a missing or broken signature does not", not sf.verify_update(PUB, {k: v for k, v in U.items() if k != "sig"})
      and not sf.verify_update(PUB, {**U, "sig": "***"}))
try:
    sf.ticket_text("dial\n", "x", "1.0", 1, "ab")
    check("*** a line break in a field is refused ***", False)
except ValueError:
    check("*** a line break in a field is refused ***", True)
check("the text is one field a line (the controller builds the same)",
      sf.ticket_text("dial", "dial_wifi", "0.4.0", 7, "AB") == b"nimrod.update.v1\ndial\ndial_wifi\n0.4.0\n7\nab\n")

section("the release builder")
check("the board is read from the build's own name", {t["id"]: rf.board_of(t) for t in rf.TARGETS}["dial_wifi"] == "dial"
      and {t["id"]: rf.board_of(t) for t in rf.TARGETS}["core2_buttons"] == "core2")
check("*** a program with no Wi-Fi in it is not marked as updating over Wi-Fi ***",
      not any(t.get("updates") for t in rf.TARGETS if t.get("wifi") is False))
check("a program that updates is told what it is, and any other is not",
      rf.own_name_flags(next(t for t in rf.TARGETS if t["id"] == "dial_wifi"), "0.4.0")
      == " -DNIMROD_BOARD=dial -DNIMROD_TARGET=dial_wifi -DNIMROD_VERSION=0.4.0"
      and rf.own_name_flags(next(t for t in rf.TARGETS if t["id"] == "coreink"), "0.4.0") == "")
_real = {"chips": {t["chip"] for t in rf.TARGETS}, "boards": {rf.board_of(t) for t in rf.TARGETS}}
check("*** the test programs carry no real chip's name (the install page) or board's (every other controller) ***",
      all(t["chip"] not in _real["chips"] and t["board"] not in _real["boards"] for t in dt.TRIES + [dt.START]))
_T = {"id": "try_good", "label": "x", "chip": "try", "board": "core2try", "parts": [{"path": "try_good/app.bin", "bytes": 9, "sha256": "ab" * 32}]}
_T["update"] = sf.sign_target(KEY, _T, "0.0.2")
_F = dt.broken(_T)
check("*** the forged test program does not check out, and the good one still does ***",
      not sf.verify_update(PUB, _F["update"]) and sf.verify_update(PUB, _T["update"]))
_ON = {"board": "core2try", "target": "try_start", "version": "0.0.1", "slot": 6553600, "failed": ""}
check("*** the test programs cannot be made inside a repository ***", dt.inside_repo(os.path.dirname(os.path.abspath(__file__)))
      and not dt.inside_repo(tempfile.gettempdir()))
check("only the desk Core2 is offered them", len(du.options({"targets": [_T, _F]}, _ON)) == 2
      and du.options({"targets": [_T, _F]}, {**_ON, "board": "core2"}) == [])

section("a program's name (pure)")
_L = {"targets": [{"id": "coreink", "label": "Core Ink"}, {"id": "bare"}]}
check("*** a program that cannot be updated over Wi-Fi has its name too ***", du.name_of(_L, {"target": "coreink"}) == "Core Ink")
check("one not on the list, one with no name, no list, no report: none", all(x == "" for x in (
    du.name_of(_L, {"target": "gone"}), du.name_of(_L, {"target": "bare"}), du.name_of({}, {"target": "coreink"}),
    du.name_of(None, {"target": "coreink"}), du.name_of(_L, None), du.name_of(_L, {}))))

section("what a controller says (pure)")
R = {"board": "dial", "target": "dial_wifi", "version": "0.3.7", "slot": 3342336, "failed": ""}
check("a good report", du.clean_report(R) == R and du.clean_report({k: v for k, v in R.items() if k != "failed"}) == R)
check("*** a bad one is refused ***", all(du.clean_report(x) is None for x in (
    None, [], {}, {**R, "board": "../x"}, {**R, "version": "new"}, {**R, "slot": -1}, {**R, "slot": True}, {**R, "slot": "9"},
    {**R, "failed": "x"}, {**R, "target": 3})))

section("what fits it (pure)")
M = {"version": "0.4.0", "targets": [target("dial_wifi", "dial"), target("dial_buttons", "dial"), target("atoms3r_buttons", "atoms3r"),
                                     target("dial_keyboard", "dial", signed=False), target("dial_big", "dial", size=3342337)]}
ids = [o["target"] for o in du.options(M, R)]
check("*** only this board's, signed, and small enough ***", ids == ["dial_wifi", "dial_buttons"], str(ids))
check("the one it runs is marked, and newer", [(o["now"], o["newer"]) for o in du.options(M, R)] == [(True, True), (False, False)])
check("*** no second slot: nothing ***", du.options(M, {**R, "slot": 0}) == [])
check("0.10.0 is newer than 0.9.0", du.version_key("0.10.0") > du.version_key("0.9.0"))
got = du.offer(M, R, "dial_wifi")
check("*** the offer checks out with the release's key, and says where ***",
      got and sf.verify_update(PUB, got) and got["url"] == "/firmware/dial_wifi/app.bin")
check("nothing chosen, or something that does not fit: no offer", du.offer(M, R, "") is None and du.offer(M, R, "atoms3r_buttons") is None)
check("already on it: no offer", du.offer(M, {**R, "version": "0.4.0"}, "dial_wifi") is None)

section("*** the endpoints, end to end ***")
path = os.path.join(_TMP, "manifest.json")
with open(path, "w", encoding="utf-8") as f:
    json.dump(M, f)
appmod._firmware_manifest = du.Manifest(path)


def session_cookie(user):
    signer = TimestampSigner(os.environ.get("SESSION_SECRET", "dev-only-insecure-change-me"))
    return signer.sign(base64.b64encode(json.dumps({"user": user}).encode("utf-8"))).decode("utf-8")


def pair(owner, label):
    bare = TestClient(appmod.app)
    req = bare.post("/api/screen-pair/request", json={"label": label}).json()
    owner.post("/api/screen-pair/claim", json={"code": req["code"]})
    k = bare.post("/api/screen-pair/status", json={"code": req["code"], "poll_token": req["poll_token"]}).json()["device_key"]
    return bare, {"X-Device-Key": k}


saved_env = os.environ.get("NIMROD_ENV")
os.environ["NIMROD_ENV"] = "prod"
try:
    pat, eve = TestClient(appmod.app), TestClient(appmod.app)
    pat.cookies.set("session", session_cookie("pat"))
    eve.cookies.set("session", session_cookie("eve"))
    dev, H = pair(pat, "Dial")

    def ask(**kw):
        return dev.post("/api/device/firmware", json={**R, **kw}, headers=H)

    def row():
        return pat.get("/api/screens").json()["screens"][0]

    kid = row()["id"]
    check("a screen that has not said: no choices", row()["firmware"] is None and "firmware_options" not in row())
    check("*** nobody has pressed Update: nothing to install ***", ask().json() == {"update": None}, ask().text)
    check("the list says what it runs and what it could", row()["firmware"]["version"] == "0.3.7"
          and [o["target"] for o in row()["firmware_options"]] == ["dial_wifi", "dial_buttons"])
    check("...by its plain name", row()["firmware_name"] == next(t["label"] for t in appmod._firmware_manifest.get()["targets"] if t["id"] == "dial_wifi"))
    check("a signed-in browser is not a controller (400)", pat.post("/api/device/firmware", json=R).status_code == 400)
    check("nobody signed in (401)", TestClient(appmod.app).post("/api/device/firmware", json=R).status_code == 401)
    check("a bad report (400)", ask(version="new").status_code == 400)
    put = f"/api/screens/{kid}/firmware"
    check("*** the controller's own key may not choose (403) ***", dev.put(put, json={"target": "dial_wifi"}, headers=H).status_code == 403)
    check("*** another account's is no such screen (404) ***", eve.put(put, json={"target": "dial_wifi"}).status_code == 404)
    check("*** a program for another board is refused (400) ***", pat.put(put, json={"target": "atoms3r_buttons"}).status_code == 400)
    check("one without the updater is refused (400)", pat.put(put, json={"target": "dial_keyboard"}).status_code == 400)
    check("pressing Update", pat.put(put, json={"target": "dial_wifi"}).status_code == 200 and row()["firmware_want"] == "dial_wifi")
    u = ask().json()["update"]
    check("*** now it is offered, signed ***", u and u["version"] == "0.4.0" and sf.verify_update(PUB, u), str(u))
    check("*** cut off partway: still offered ***", ask().json()["update"] == u)
    check("*** it failed and went back: not offered again ***", ask(failed="0.4.0").json()["update"] is None and ask().json()["update"] is None)
    check("...and the list still says so", row()["firmware"]["failed"] == "0.4.0" and row()["firmware_want"] == "")
    pat.put(put, json={"target": "dial_wifi"})
    check("pressed again: offered again", ask().json()["update"] == u)
    check("*** installed: the choice is over, and the failure forgotten ***", ask(version="0.4.0").json()["update"] is None
          and row()["firmware_want"] == "" and row()["firmware"]["failed"] == "")
    pat.put(put, json={"target": "dial_buttons"})
    check("*** changing what it runs ***", ask(version="0.4.0").json()["update"]["target"] == "dial_buttons")
    check("never mind", pat.put(put, json={"target": ""}).status_code == 200 and ask(version="0.4.0").json()["update"] is None)
    appmod._firmware_manifest = du.Manifest(os.path.join(_TMP, "none.json"))
    check("no list of programs: nothing offered, no error", ask().json() == {"update": None} and row()["firmware_options"] == [])
finally:
    if saved_env is None:
        os.environ.pop("NIMROD_ENV", None)
    else:
        os.environ["NIMROD_ENV"] = saved_env

section("*** one program released by itself: the others stay as they are ***")
was = {"format": "f", "version": "0.3.7", "targets": [{"id": "core2_buttons", "parts": [1]}, {"id": "dial_wifi", "parts": [2]}]}
now_is = rf.with_new(was, [{"id": "dial_wifi", "version": "0.3.17", "parts": [3]}])
check("the new one replaced, in its place; the other, and the list's own version, unchanged",
      now_is == {"format": "f", "version": "0.3.7", "targets": [{"id": "core2_buttons", "parts": [1]},
                                                             {"id": "dial_wifi", "version": "0.3.17", "parts": [3]}]})
check("--only names programs that exist, and nothing named is all of them",
      [t["id"] for t in rf.chosen("dial_wifi")] == ["dial_wifi"] and rf.chosen("") == rf.TARGETS)
try:
    rf.chosen("dial_wfi"); refused = False
except SystemExit:
    refused = True
check("a name that is not there is refused before anything is built", refused)
new = {"id": "dial_wifi", "version": "0.3.17", "parts": [{"path": "trying/dial_wifi/app.bin", "sha256": "n"}],
       "update": {"path": "trying/dial_wifi/app.bin", "version": "0.3.17", "sha256": "n"}}
tried = rf.waiting(was, [new])
dial = next(t for t in tried["targets"] if t["id"] == "dial_wifi")
check("*** --try-first: offered over Wi-Fi, and the page still installs the old one ***",
      dial["parts"] == [2] and "version" not in dial and dial["update"] == new["update"] and tried["targets"][0] == was["targets"][0])
after = next(t for t in rf.promoted(tried, ["dial_wifi"])["targets"] if t["id"] == "dial_wifi")
check("--promote: the page installs it too, from its own place",
      after == {"id": "dial_wifi", "version": "0.3.17", "parts": [{"path": "dial_wifi/app.bin", "sha256": "n"}],
                "update": {"path": "dial_wifi/app.bin", "version": "0.3.17", "sha256": "n"}}, str(after))
try:
    rf.promoted(was, ["dial_wifi"]); refused = False
except SystemExit:
    refused = True
check("...and nothing being tried is refused", refused)
import re  # noqa: E402
said = {}
for t in rf.TARGETS:
    if t.get("wifi", True):
        with open(os.path.join(rf.ROOT, "firmware", t["sketch"], t["sketch"] + ".ino"), encoding="utf-8") as f:
            said[t["id"]] = re.search(r'\{ "(Nimrod [^"]+)", "Nimrod [^"]+ setup"', f.read()).group(1)
check("each program's `says` is the name it really gives (the page compares versions by it)",
      said == {t["id"]: t.get("says") for t in rf.TARGETS if t.get("wifi", True)}, str(said))

section("*** the list on the site today ***")
real = json.load(open(os.path.join(HERE, "..", "client", "firmware", "manifest.json"), encoding="utf-8"))
check("whatever it says can update over Wi-Fi is whole, and is that program's own app",
      all(all(k in t["update"] for k in du.UPDATE_FIELDS) and t["update"]["sha256"] == sf.app_part(t.get("trying", t))["sha256"]
          for t in real["targets"] if "update" in t))

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
