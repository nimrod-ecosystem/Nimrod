"""A screen's own bar on a phone, and the phone as its trackpad (row 2.795; bar_relay.py).

    py -3.13 test_bar_relay.py
"""
import json
import os
import tempfile

from bar_relay import MAX_ITEMS, MAX_PX, MAX_SHOWS, MAX_WORDS, BarWatch
from drive import parse_message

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


section("what may cross the wire")
bar = parse_message({"type": "bar", "title": "Home\n", "secret": 1, "boards": [{"id": "p1", "name": "Photos", "on": True, "person_id": "x"}],
                     "items": [{"id": "act:next", "label": "Next", "group": "play", "topic": "shell/next"},
                               {"id": "bad id", "label": "No"}, {"id": "act:x", "label": " "}, "junk"]})
check("a bar is rebuilt field by field, and what is not named does not travel",
      bar == {"type": "bar", "title": "Home", "boards": [{"id": "p1", "name": "Photos", "on": True}],
              "items": [{"id": "act:next", "label": "Next", "group": "play", "on": False, "off": False, "near": False}]}, bar)
big = parse_message({"type": "bar", "boards": [], "items": [{"id": f"a:{i}", "label": "w" * 500} for i in range(500)]})
check("it is bounded", len(big["items"]) == MAX_ITEMS and len(big["items"][0]["label"]) == MAX_WORDS)
check("not a bar: dropped", parse_message({"type": "bar", "items": {}, "boards": []}) is None)
S1 = "ab12cd34"
check("a press names one screen and one button, and nothing else",
      parse_message({"type": "bar-press", "screen": S1, "id": "act:next", "topic": "x"}) == {"type": "bar-press", "screen": S1, "id": "act:next"}
      and parse_message({"type": "bar-press", "id": "act:next"}) is None
      and parse_message({"type": "bar-press", "screen": S1, "id": "<b>"}) is None)
check("the trackpad's words are a fixed list, its numbers bounded",
      parse_message({"type": "pad", "screen": S1, "op": "move", "x": 9999, "y": -3.14159}) == {"type": "pad", "screen": S1, "op": "move", "x": MAX_PX, "y": -3.14}
      and parse_message({"type": "pad", "screen": S1, "op": "click", "x": 4}) == {"type": "pad", "screen": S1, "op": "click"}
      and all(parse_message({"type": "pad", "screen": S1, **bad}) is None for bad in (
          {"op": "type"}, {"op": ["move"]}, {"op": "move"}, {"op": "move", "x": True, "y": 1}, {"op": "move", "x": float("nan"), "y": 1})))
check("what is on show: asked of one screen, answered in words that are cut, and nothing else",
      parse_message({"type": "shows-ask", "screen": S1, "x": 1}) == {"type": "shows-ask", "screen": S1} and parse_message({"type": "shows-ask"}) is None
      and parse_message({"type": "shows", "words": "Page /kiosk\n", "html": "x"}) == {"type": "shows", "words": "Page /kiosk"}
      and parse_message({"type": "shows", "words": " "}) is None and len(parse_message({"type": "shows", "words": "w" * 5000})["words"]) == MAX_SHOWS)
w, a, b = BarWatch(), object(), object()
check("who asked", w.set(a, True, owner=True) and not w.set(a, True) and w.among([a, b]) == [a] and w.set(a, False) and len(w) == 0)

section("*** the real socket, end to end ***")
tmp = tempfile.mkdtemp(prefix="nimrod_bar_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "bar_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)


def H_(u):
    return {"X-Dev-User": u}


robin = c.post("/api/people", json={"name": "Robin"}, headers=H_("pat")).json()["id"]
appmod.store.create_link("pat", "helper", "pat")        # a grant is for somebody connected (row 2.914)
c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": "helper"}, headers=H_("pat"))
appmod.store.create_link("pat", "caller", "pat")        # a grant is for somebody connected (row 2.914)
c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": "caller", "role": "caller"}, headers=H_("pat"))


def ws_(u, role, extra=""):
    t = c.post(f"/api/drive/ticket/{robin}", headers=H_(u)).json()["ticket"]
    return c.websocket_connect(f"/api/drive/{robin}?t={t}&role={role}{extra}")


def say(ws, **m):
    ws.send_text(json.dumps(m))


def drain(ws):
    say(ws, type="ping", n=1)
    got = []
    while True:
        m = ws.receive_json()
        if m.get("type") == "pong":
            return got
        got.append(m)


def of(msgs, kind):
    return [m for m in msgs if m.get("type") == kind]


BAR = {"type": "bar", "title": "TV", "items": [{"id": "act:next", "label": "Next"}], "boards": []}
check("a stranger gets no ticket at all", c.post(f"/api/drive/ticket/{robin}", headers=H_("stranger")).status_code == 403)
with ws_("pat", "screen", "&screenId=tv-device-1&screenName=TV") as TV, ws_("pat", "screen") as DESK, \
        ws_("pat", "driver", "&idle=1") as PHONE, ws_("helper", "driver", "&idle=1") as HELPER, ws_("caller", "driver") as CALLER:
    first = of(drain(TV), "bar-ask")
    check("nobody has its bar open: a screen is told nothing", not first, first)
    for d in (PHONE, HELPER, CALLER):
        drain(d)
    TV.send_text(json.dumps(BAR)); drain(TV)
    check("a bar nobody asked for goes to nobody", not of(drain(PHONE), "bar"))
    for d in (PHONE, HELPER, CALLER):
        say(d, type="bar-watch", on=True)
        drain(d)
    asks = of(drain(TV), "bar-ask")
    check("asked for: the screen is told", asks and asks[-1]["on"] is True, asks)
    drain(DESK)
    TV.send_text(json.dumps(BAR)); drain(TV)
    got, helper = of(drain(PHONE), "bar"), of(drain(HELPER), "bar")
    check("the phone gets the bar, and which screen it is", len(got) == 1 and got[0]["items"][0]["label"] == "Next" and got[0]["name"] == "TV", got)
    check("somebody else who may drive gets it without the screen's own name", len(helper) == 1 and helper[0]["name"] == "", helper)
    check("*** a login that may only call does not ***", not of(drain(CALLER), "bar"))
    check("another screen does not", not of(drain(DESK), "bar"))
    sid = got[0]["screen"]
    say(PHONE, type="shows-ask", screen=sid); drain(PHONE)
    m = drain(TV)
    check("a phone asks what is on show, and nobody is told somebody is helping", of(m, "shows-ask") == [{"type": "shows-ask"}] and not of(m, "presence"), m)
    check("another screen is not asked", not of(drain(DESK), "shows-ask"))
    say(TV, type="shows", words="Showing Clock"); drain(TV)
    check("the answer reaches the phone, with which screen", of(drain(PHONE), "shows") == [{"type": "shows", "words": "Showing Clock", "screen": sid}])
    check("*** and nobody else: not a helper, not a caller, not another screen ***", not any(of(drain(x), "shows") for x in (HELPER, CALLER, DESK)))
    say(HELPER, type="shows-ask", screen=sid); say(CALLER, type="shows-ask", screen=sid); drain(HELPER); drain(CALLER)
    check("*** a helper cannot ask ***", not of(drain(TV), "shows-ask"))
    say(PHONE, type="shows", words="made up"); drain(PHONE)
    check("a phone cannot answer for a screen", not of(drain(PHONE), "shows"))
    say(PHONE, type="bar-press", screen=sid, id="act:next"); drain(PHONE)
    m = drain(TV)
    kinds = [x["type"] for x in m]
    check("a press reaches that screen, after it says somebody is helping",
          of(m, "bar-press") == [{"type": "bar-press", "id": "act:next"}] and of(m, "presence")[-1]["drivers"] >= 1
          and kinds.index("presence") < kinds.index("bar-press"), m)
    check("*** and no other screen ***", not of(drain(DESK), "bar-press"))
    say(PHONE, type="pad", screen=sid, op="move", x=5, y=6); drain(PHONE)
    check("the trackpad reaches that screen", of(drain(TV), "pad") == [{"type": "pad", "op": "move", "x": 5, "y": 6}])
    say(CALLER, type="bar-press", screen=sid, id="act:next"); say(CALLER, type="pad", screen=sid, op="click"); drain(CALLER)
    say(DESK, type="bar-press", screen=sid, id="act:next"); say(DESK, type="pad", screen=sid, op="click"); drain(DESK)
    m = drain(TV)
    check("*** a call-only login, and another screen, press nothing ***", not of(m, "bar-press") and not of(m, "pad"), m)
    PHONE.send_text(json.dumps(BAR)); drain(PHONE)
    check("a phone cannot send a bar", not of(drain(HELPER), "bar"))
    with ws_("pat", "screen") as LATE:
        check("a screen that opens later is asked too", of(drain(LATE), "bar-ask")[-1]["on"] is True)
        LATE.send_text(json.dumps(BAR)); drain(LATE)
        late = of(drain(PHONE), "bar")[-1]["screen"]
    check("a screen that closes says so", {"type": "bar-gone", "screen": late} in drain(PHONE))
    for _ in range(300):
        say(PHONE, type="pad", screen=sid, op="move", x=1, y=1)
    drain(PHONE)
    n = len(of(drain(TV), "pad"))
    check("a flood is thinned", 0 < n < 300, n)
    for d in (PHONE, HELPER, CALLER):
        say(d, type="bar-watch", on=False)
        drain(d)
    check("nobody watching: the screen is told", of(drain(TV), "bar-ask")[-1]["on"] is False)
check("nothing is left behind", len(appmod._bar_watch) == 0)

print(f"\n{passed} passed, {failed} failed")
raise SystemExit(1 if failed else 0)
