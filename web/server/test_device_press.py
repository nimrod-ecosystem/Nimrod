"""A controller's press over plain HTTPS (row 2.420, notes HQ and HR, 2026-12-04): the Dial's and the buttons' words.

    py -3.13 test_device_press.py

A device of the account's own (the M5Stack Dial; buttons on a Core2) sends each word as one request with the device
key. The server checks it against a fixed list (drive.py DEVICE_WORDS) and hands it to the person's screens exactly as
the drive socket hands a press: as a device word, never a topic. Only the account that owns the person may.
"""
import json
import os
import tempfile

from drive import DEVICE_WORDS, PressRate, parse_device, parse_message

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


section("the words (pure)")
check("*** the Dial's four and the buttons' three, nothing else ***",
      DEVICE_WORDS == {"dial": {"next", "prev", "select", "back"}, "buttons": {"yes", "no", "other", "problem"}})
check("a word on the list: just the three fields",
      parse_device({"device": "dial", "word": "next", "topic": "shell/menu"}) == {"type": "device", "device": "dial", "word": "next"})
check("*** a word from another device's list, an unknown device, or a topic: dropped ***",
      parse_device({"device": "dial", "word": "yes"}) is None and parse_device({"device": "lamp", "word": "next"}) is None
      and parse_device({"device": "dial", "word": "dial/next"}) is None and parse_device({"device": 1, "word": "next"}) is None
      and parse_device(None) is None)
check("the drive socket's parser takes the same message", parse_message({"type": "device", "device": "buttons", "word": "other"})
      == {"type": "device", "device": "buttons", "word": "other"} and parse_message({"type": "device", "device": "buttons", "word": "maybe"}) is None)


class Clock:
    def __init__(self):
        self.t = 100.0

    def __call__(self):
        return self.t


clk = Clock()
r = PressRate(per_s=20, now=clk)
got = sum(1 for _ in range(30) if r.allow("k"))
check("*** at most 20 at once ***", got == 20, str(got))
clk.t += 0.5
got2 = sum(1 for _ in range(30) if r.allow("k"))
check("...and 10 more half a second later (it refills evenly)", got2 == 10, str(got2))
check("another person's screens have their own", r.allow("other"))

section("*** the endpoint, end to end ***")
tmp = tempfile.mkdtemp(prefix="nimrod_press_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "press_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)


def H_(u):
    return {"X-Dev-User": u}


robin = c.post("/api/people", json={"name": "Robin"}, headers=H_("pat")).json()["id"]
c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": "mike"}, headers=H_("pat"))

r0 = c.post(f"/api/device/press/{robin}", json={"device": "dial", "word": "next"}, headers=H_("pat"))
check("*** the owner's press with no screen on: OK, and it says none heard it ***", r0.status_code == 200 and r0.json() == {"ok": True, "screens": 0}, r0.text)

t = c.post(f"/api/drive/ticket/{robin}", headers=H_("pat")).json()["ticket"]
with c.websocket_connect(f"/api/drive/{robin}?t={t}&role=screen") as S:
    S.send_text(json.dumps({"type": "ping", "n": 1}))
    for _ in range(50):
        m = S.receive_json()
        if m.get("type") == "pong":
            break
    r1 = c.post(f"/api/device/press/{robin}", json={"device": "buttons", "word": "yes"}, headers=H_("pat"))
    check("the owner's press with a screen on: one screen heard it", r1.status_code == 200 and r1.json()["screens"] == 1, r1.text)
    seen = None
    for _ in range(50):
        m = S.receive_json()
        if m.get("type") == "device":
            seen = m
            break
    check("*** the screen is handed the device word, exactly ***", seen == {"type": "device", "device": "buttons", "word": "yes"}, str(seen))
    r2 = c.post(f"/api/device/press/{robin}", json={"device": "buttons", "word": "shell/menu"}, headers=H_("pat"))
    check("*** an unknown word is refused (400), never relayed ***", r2.status_code == 400, r2.text)
    r3 = c.post(f"/api/device/press/{robin}", json={"device": "dial", "word": "next"}, headers=H_("mike"))
    check("*** a grantee's device may not press here (403): the screen would not show who is pressing ***", r3.status_code == 403, r3.text)
    r4 = c.post(f"/api/device/press/{robin}", json={"device": "dial", "word": "next"}, headers=H_("eve"))
    r5 = c.post("/api/device/press/nosuchperson0", json={"device": "dial", "word": "next"}, headers=H_("eve"))
    check("a stranger, and a person that does not exist: the same 403", r4.status_code == 403 and r5.status_code == 403
          and r4.json() == r5.json(), f"{r4.text} {r5.text}")

print(f"\n{passed} passed, {failed} failed")
raise SystemExit(1 if failed else 0)
