"""A controller's press over plain HTTPS (row 2.420, notes HQ and HR, 2026-12-04): the Dial's and the buttons' words.

    py -3.13 test_device_press.py

A device of the account's own (the M5Stack Dial; buttons on a Core2) sends each word as one request with the device
key. The server checks it against a fixed list (drive.py DEVICE_WORDS) and hands it to the person's screens exactly as
the drive socket hands a press: as a device word, never a topic. Only the account that owns the person may.
"""
import json
import os
import tempfile

from drive import DEVICE_TARGET_FOLLOWS, DEVICE_WORDS, PressRate, parse_device, parse_message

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
check("*** the Dial's four and the buttons' four, as before ***",
      DEVICE_WORDS["dial"] == {"next", "prev", "select", "back"} and DEVICE_WORDS["buttons"] == {"yes", "no", "other", "problem"})
check("*** five devices, nothing else (2026-12-21: the units on a Dial) ***",
      set(DEVICE_WORDS) == {"dial", "buttons", "keyboard", "joystick", "bytebutton"}, str(set(DEVICE_WORDS)))
check("the keyboard: every printable key as k and its hex, and the named keys",
      "k41" in DEVICE_WORDS["keyboard"] and "k20" in DEVICE_WORDS["keyboard"] and "k7e" in DEVICE_WORDS["keyboard"]
      and "k7f" not in DEVICE_WORDS["keyboard"] and "k1f" not in DEVICE_WORDS["keyboard"]
      and {"enter", "backspace", "escape", "tab"} <= DEVICE_WORDS["keyboard"] and len(DEVICE_WORDS["keyboard"]) == 95 + 9)
check("*** no keyboard word is a bare character (a topic would hold '/' or a quote) ***",
      all(len(w) > 1 and w.isascii() and all(ch.isalnum() or ch == "_" for ch in w) for w in DEVICE_WORDS["keyboard"]))
check("the joystick: a speed each way from -4 to 4, and press and release",
      {"move_0_0", "move_-4_4", "move_4_-4", "press", "release"} <= DEVICE_WORDS["joystick"]
      and "move_5_0" not in DEVICE_WORDS["joystick"] and len(DEVICE_WORDS["joystick"]) == 81 + 2)
check("the Byte Button: b1 to b8", DEVICE_WORDS["bytebutton"] == {f"b{n}" for n in range(1, 9)})
check("*** the units follow the Dial's choice of screens, nothing else does ***",
      DEVICE_TARGET_FOLLOWS == {"keyboard": "dial", "joystick": "dial", "bytebutton": "dial"})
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
appmod.store.create_link("pat", "mike", "pat")        # a grant is for somebody connected (row 2.914)
c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": "mike"}, headers=H_("pat"))

r0 = c.post(f"/api/device/press/{robin}", json={"device": "dial", "word": "next"}, headers=H_("pat"))
check("*** the owner's press with no screen on: OK, and it says none heard it ***", r0.status_code == 200 and r0.json() == {"ok": True, "screens": 0, "to": ""}, r0.text)

t = c.post(f"/api/drive/ticket/{robin}", headers=H_("pat")).json()["ticket"]
with c.websocket_connect(f"/api/drive/{robin}?t={t}&role=screen") as S:
    S.send_text(json.dumps({"type": "ping", "n": 1}))
    for _ in range(50):
        m = S.receive_json()
        if m.get("type") == "pong":
            break
    r1 = c.post(f"/api/device/press/{robin}", json={"device": "buttons", "word": "yes"}, headers=H_("pat"))
    check("the owner's press with a screen on: one screen heard it", r1.status_code == 200 and r1.json()["screens"] == 1, r1.text)
    check("*** a screen that never said its name is 'unnamed screen' ***", r1.json().get("to") == "unnamed screen", r1.text)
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
    rj = c.post(f"/api/device/press/{robin}", json={"device": "joystick", "word": "move_-2_3"}, headers=H_("pat"))
    seen = None
    for _ in range(50):
        m = S.receive_json()
        if m.get("type") == "device":
            seen = m
            break
    check("*** a joystick's move reaches the screen as its word ***", rj.status_code == 200 and rj.json()["screens"] == 1
          and seen == {"type": "device", "device": "joystick", "word": "move_-2_3"}, f"{rj.text} {seen}")
    # The Dial sent only to a screen that is not this one: the units plugged into it follow.
    pr = c.put(f"/api/people/{robin}/state/device-targets", json={"data": {"dial": {"mode": "chosen", "screens": ["elsewhere"]}}},
               headers=H_("pat"))
    rk = c.post(f"/api/device/press/{robin}", json={"device": "keyboard", "word": "k41"}, headers=H_("pat"))
    check("*** the Dial's choice of screens carries the keyboard with it (none chosen here: none heard it) ***",
          pr.status_code == 200 and rk.status_code == 200 and rk.json()["screens"] == 0, f"{pr.text} {rk.text}")
    c.put(f"/api/people/{robin}/state/device-targets", json={"data": {"dial": {"mode": "chosen", "screens": ["elsewhere"]},
          "keyboard": {"mode": "all"}}, "base_version": pr.json().get("version", 0)}, headers=H_("pat"))
    rk2 = c.post(f"/api/device/press/{robin}", json={"device": "keyboard", "word": "k41"}, headers=H_("pat"))
    check("...but a choice of the keyboard's own comes first", rk2.status_code == 200 and rk2.json()["screens"] == 1, rk2.text)
    rb = c.post(f"/api/device/press/{robin}", json={"device": "buttons", "word": "yes"}, headers=H_("pat"))
    check("the Yes / No buttons do not follow the Dial", rb.status_code == 200 and rb.json()["screens"] == 1, rb.text)
    r4 = c.post(f"/api/device/press/{robin}", json={"device": "dial", "word": "next"}, headers=H_("eve"))
    r5 = c.post("/api/device/press/nosuchperson0", json={"device": "dial", "word": "next"}, headers=H_("eve"))
    check("a stranger, and a person that does not exist: the same 403", r4.status_code == 403 and r5.status_code == 403
          and r4.json() == r5.json(), f"{r4.text} {r5.text}")

t2 = c.post(f"/api/drive/ticket/{robin}", headers=H_("pat")).json()["ticket"]
with c.websocket_connect(f"/api/drive/{robin}?t={t2}&role=screen&screenId=den-tv-1&screenName=Den%20TV") as S2:
    S2.send_text(json.dumps({"type": "ping", "n": 1}))
    for _ in range(50):
        if S2.receive_json().get("type") == "pong":
            break
    rn = c.post(f"/api/device/press/{robin}", json={"device": "buttons", "word": "yes"}, headers=H_("pat"))
    check("*** a press says WHICH screen took it, by the screen's name ***", rn.status_code == 200 and rn.json().get("to") == "Den TV", rn.text)
    t3 = c.post(f"/api/drive/ticket/{robin}", headers=H_("pat")).json()["ticket"]
    with c.websocket_connect(f"/api/drive/{robin}?t={t3}&role=screen&screenId=hall-2&screenName=Hall") as S3:
        S3.send_text(json.dumps({"type": "ping", "n": 1}))
        for _ in range(50):
            if S3.receive_json().get("type") == "pong":
                break
        rm = c.post(f"/api/device/press/{robin}", json={"device": "buttons", "word": "yes"}, headers=H_("pat"))
        check("two screens: 'to 2 screens'", rm.status_code == 200 and rm.json().get("to") == "2 screens", rm.text)

print(f"\n{passed} passed, {failed} failed")
raise SystemExit(1 if failed else 0)
