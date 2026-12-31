"""What a connected AI may see and change, and the Yes it needs (row 2.891).

    python test_ai_access.py

What matters most: a key made the old way opens nothing new; nothing changes without somebody signed in saying Yes; "don't ask
again" covers its own kind and never the ones that ask every time; and an AI is never shown a private panel, somebody else's
dashboard, or anything typed. The rules are ai_access.py; the routes are played on a throwaway database.
"""
import os
import re
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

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


tmp = tempfile.mkdtemp(prefix="nimrod_ai_access_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "a.db")
for k in ("DATABASE_URL", "NIMROD_ENV"):
    os.environ.pop(k, None)
os.environ["DEVICE_KEYS"] = "ann:screen-ann"
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import ai_access as A  # noqa: E402
import handoffs as H  # noqa: E402
import handover  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
appmod._handoff_limit = appmod.notes.RateLimit(limit=10_000, window=60.0)      # this file asks more in a minute than an AI may
ANN, BOB, SCREEN = {"X-Dev-User": "ann"}, {"X-Dev-User": "bob"}, {"X-Device-Key": "screen-ann"}
R = H.PATH


def key(name, level=None, h=ANN):
    got = c.post(R + "/keys", json={"name": name, **({"level": level} if level else {})}, headers=h).json()["key"]
    NAME[got] = name
    return got


NAME = {}


def rpc(k, method, params=None):
    return c.post(R + "/mcp", json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}, headers={"Authorization": f"Bearer {k}"}).json()["result"]


def tool(k, name, /, **args):
    r = rpc(k, "tools/call", {"name": name, "arguments": {"me": NAME[k], **args}})
    return r["content"][0]["text"], r["isError"]


def names(k):
    return {t["name"] for t in rpc(k, "tools/list")["tools"]}


def page(h=ANN):
    return c.get(R, headers=h).json()


def kid(name):
    return next(k["id"] for k in page()["keys"] if k["name"] == name)


def may(name):
    return next(k["may"] for k in page()["keys"] if k["name"] == name)


def answer(what, always=False, h=ANN, i=None):
    return c.post(f"{R}/changes/{i or page()['changes']['asks'][0]['id']}/{what}", json={"always": always}, headers=h)


def panels(pid):
    return [m["type"] for m in c.get(f"/api/profiles/{pid}", headers=ANN).json()["modules"]]


section("the rules alone")
T = {"key": "t", "label": "Seconds", "kind": "toggle", "default": True, "on": "Shown", "off": "Hidden"}
C = {"key": "c", "label": "How hard", "kind": "choice", "default": 1, "options": [{"value": 1, "label": "Easy"}, {"value": 2, "label": "Hard"}]}
N = {"key": "n", "label": "How many", "kind": "number", "default": 5, "min": 1, "max": 10}
check("a value as the module declares it", (A.wanted(T, "hidden"), A.wanted(T, True), A.wanted(C, "Hard"), A.wanted(C, 2), A.wanted(N, "7")) == (False, True, 2, 2, 7))


def refused(f, v):
    try:
        A.wanted(f, v)
    except ValueError:
        return True
    return False


check("*** and nothing else ***", all(refused(f, v) for f, v in ((T, "maybe"), (C, "3"), (C, {"a": 1}), (N, 11), (N, "nan"), (N, "inf"), (N, None), ({**N, "kind": "color"}, "red"))))
check("the first place that has it is what shows, and an old name for it is read", A.value_now(C, [{}, {"c": 2}, {"c": 1}]) == 2 and A.value_now(C, [{}]) == 1
      and A.value_now({**N, "legacy": {"key": "old", "scale": 2}}, [{"old": 3}]) == 6)
check("a value that is not on the list is not read out", A.said(C, "something typed") == "something else" and A.said(N, "typed") == "something else" and A.said({**N, "kind": "color"}, "typed") == "something else")
D = A.declared()
check("*** no private panel's settings are here at all ***", D and not set(D) & handover.LEFT_OUT and set(D) - {A.DASHBOARD} <= handover.CARRIES)
check("nor one that points at a person, a place, or a device", not [f["key"] for fs in D.values() for f in fs if A.POINTS.search(f["key"])])
check("only settings a value can be checked against", {f["kind"] for fs in D.values() for f in fs} <= {"toggle", "choice", "number", "color"})
MODS = HERE.parent / "client" / "modules"
speaks = {t for t in handover.CARRIES for f in [MODS / f"{t}.js"] if f.exists()
          and re.search(r"microphone|getUserMedia|SpeechRecognition|usesMic|usesCamera", f.read_text(encoding="utf-8"))}
check("*** every panel whose code speaks of a microphone asks each time it is added ***", speaks and not [t for t in speaks if A.ordinary_panel(t)], [t for t in speaks if A.ordinary_panel(t)])
check("and so do the camera, calls, records, the home, and a module nobody listed", not any(A.ordinary_panel(t) for t in ("camera", "call", "progress", "home_controls", "made_up")))
said = {t: c.get(f"/modules/{t}.txt").text for t in ("clock", "module_maker", "camera", "story", "karaoke")}
check("*** a module's own page tells an AI what this lets it do, and no more ***",
      all("can change some of its settings, and can add it to a dashboard." in said[t] for t in ("clock", "module_maker"))
      and all("can't read or change its settings, and can add it to a dashboard, but the person is asked about that every time." in said[t] for t in ("camera", "story"))
      and "can change some of its settings, and can add it to a dashboard, but the person is asked about that every time." in said["karaoke"], said["camera"])
check("a setting that lets a panel listen asks each time", A.listens({"key": "listenMs", "label": "x"}) and A.listens({"key": "x", "label": "Record answers aloud"}) and not A.listens(C))

section("levels")
P = c.post("/api/profiles", json={"name": "Kitchen"}, headers=ANN).json()["id"]
for t in ("clock", "trivia", "progress"):
    c.post(f"/api/profiles/{P}/modules", json={"type": t}, headers=ANN)
old, look, ask, free = key("old"), key("look", "look"), key("asker", "ask"), key("free", "free")
check("*** a key made with nothing said has the list and nothing else ***", names(old) == set(H.TOOLS) and tool(old, "list_dashboards")[1] and may("old") == {"level": "list", "always": []})
check("Look: two tools more, and none that changes", names(look) == set(H.TOOLS) | set(A.LOOK_TOOLS) and tool(look, "rename_dashboard", dashboard=P, name="X")[1])
check("Ask, and Free: all of them", names(ask) == names(free) == set(H.TOOLS) | set(A.LOOK_TOOLS) | set(A.CHANGE_TOOLS) and may("free")["level"] == "free" and may("asker")["always"] == [])
check("a level that is not one makes no key", c.post(R + "/keys", json={"name": "odd", "level": "all"}, headers=ANN).status_code == 400 and "odd" not in [k["name"] for k in page()["keys"]])
check("reading is marked as reading", {t["name"] for t in rpc(ask, "tools/list")["tools"] if t["annotations"]["readOnlyHint"]} == H.READS - {"team_read"})      # that one is the team room's (test_team_connections.py)
check("*** a screen in a room sees none of it, and cannot set it or answer ***", "changes" not in page(SCREEN) and not any("may" in k for k in page(SCREEN)["keys"])
      and c.put(f"{R}/keys/{kid('look')}/may", json={"level": "free"}, headers=SCREEN).status_code == 403 and answer("yes", h=SCREEN, i="x").status_code == 403)
check("nor another account", c.put(f"{R}/keys/{kid('look')}/may", json={"level": "free"}, headers=BOB).status_code == 404)

section("looking")
seen, _ = tool(look, "list_dashboards")
ids = dict(re.findall(r"- (.+) panel=(\w+)", seen))
check("dashboards, and what is on them", f"dashboard={P}" in seen and "Clock" in ids and len(ids) == 3, seen)
check("*** a records panel is a private panel ***", "a private panel" in ids and "progress" not in seen.lower())
said, err = tool(look, "read_settings", dashboard=P, panel=ids["a private panel"])
check("*** and its settings are not read ***", err and "cannot be read" in said)
clock = ids["Clock"]
F = next(f for f in D["clock"] if f["kind"] == "toggle" and not A.listens(f))
said, err = tool(look, "read_settings", dashboard=P, panel=clock)
check("a panel's settings: what each is, and can be", not err and f"setting={F['key']}" in said and F["label"] in said, said)
check("the dashboard's own: its theme", "setting=theme" in tool(look, "read_settings", dashboard=P)[0])
B = c.post("/api/profiles", json={"name": "Bobs"}, headers=BOB).json()["id"]
check("*** another account's dashboard is not there ***", tool(look, "read_settings", dashboard=B)[1] and "Bobs" not in seen and tool(free, "rename_dashboard", dashboard=B, name="Mine")[1])

section("asking")
row = f"/api/profiles/{P}/state/{clock}"
new = not A.value_now(F, [{}])
said, err = tool(ask, "change_setting", dashboard=P, panel=clock, setting=F["key"], value=new)
asks = page()["changes"]["asks"]
check("*** nothing is changed, and it is told where the Yes is ***", not err and said.startswith("Not changed yet") and A.PAGE in said and c.get(row, headers=ANN).json()["data"] == {})
check("the request is in the site's words: what, where, from, and to", len(asks) == 1 and asks[0]["by"] == "asker" and all(w in asks[0]["words"] for w in ("Clock on Kitchen", F["label"], " from ", " to ")), asks)
check("the same thing asked twice is one request", tool(ask, "change_setting", dashboard=P, panel=clock, setting=F["key"], value=new)[1] is False and len(page()["changes"]["asks"]) == 1)
i = asks[0]["id"]
check("another key cannot look it up", tool(free, "check_change", id=i)[1] and "Still waiting" in tool(ask, "check_change", id=i)[0])
check("another account cannot answer it", answer("yes", h=BOB, i=i).status_code == 404)
os.environ["NIMROD_ENV"] = "prod"           # nobody is anybody without a real sign-in
own = [c.post(f"{R}/changes/{i}/yes", json={}, headers={"Authorization": f"Bearer {ask}"}).status_code,
       c.put(f"{R}/keys/x/may", json={"level": "free"}, headers={"Authorization": f"Bearer {ask}"}).status_code]
os.environ.pop("NIMROD_ENV")
check("*** an AI's key cannot answer it, or give itself more ***", own == [401, 401], own)
check("no", answer("no").json()["state"] == "no" and "said no" in tool(ask, "check_change", id=i)[0] and c.get(row, headers=ANN).json()["data"] == {} and not page()["changes"]["asks"])
tool(ask, "change_setting", dashboard=P, panel=clock, setting=F["key"], value=new)
check("*** yes: it is changed, on that panel, and written down ***", answer("yes").json()["state"] == "done" and c.get(row, headers=ANN).json()["data"] == {F["key"]: new} and page()["changes"]["done"][0]["state"] == "done")
check("a yes with no tick changes no permission", may("asker")["always"] == [])
check("pressed twice, it is done once", answer("yes", i=page()["changes"]["done"][0]["id"]).status_code == 404)
check("already so: nothing is asked", "already so" in tool(ask, "change_setting", dashboard=P, panel=clock, setting=F["key"], value=new)[0] and not page()["changes"]["asks"])
check("a value, setting, panel, or module that is not one is refused in words", all(tool(ask, *a[:1], **a[1])[1] for a in (
    ("change_setting", {"dashboard": P, "panel": clock, "setting": F["key"], "value": "maybe"}), ("change_setting", {"dashboard": P, "panel": clock, "setting": "nope", "value": 1}),
    ("change_setting", {"dashboard": P, "panel": "nope", "setting": F["key"], "value": True}), ("add_panel", {"dashboard": P, "module": "nope"}),
    ("rename_dashboard", {"dashboard": P, "name": "<b>"}), ("rename_dashboard", {"dashboard": P, "name": ""}))) and not page()["changes"]["asks"])
check("settings somebody saved beside it are kept", c.put(row, json={"data": {F["key"]: new, "mine": 1}, "base_version": c.get(row, headers=ANN).json()["version"]}, headers=ANN).status_code == 200
      and not tool(free, "change_setting", dashboard=P, panel=clock, setting=F["key"], value=not new)[1] and c.get(row, headers=ANN).json()["data"] == {F["key"]: not new, "mine": 1})

section("don't ask again")
tool(ask, "rename_dashboard", dashboard=P, name="Den")
check("yes, with the box ticked", answer("yes", always=True).status_code == 200 and may("asker") == {"level": "ask", "always": ["name"]})
said, _ = tool(ask, "rename_dashboard", dashboard=P, name="Study")
check("*** the next one of that kind is done, and written down as not asked ***", said.startswith("Done") and c.get(f"/api/profiles/{P}", headers=ANN).json()["name"] == "Study" and page()["changes"]["done"][0]["auto"])
check("*** another kind still asks ***", tool(ask, "make_dashboard", name="New")[0].startswith("Not changed yet") and len(page()["changes"]["asks"]) == 1)
check("made for the only person there is", answer("yes").json()["state"] == "done" and "New" in [p["name"] for p in c.get("/api/profiles", headers=ANN).json()["profiles"]])
check("another key was given nothing", may("look")["always"] == [] and may("old")["level"] == "list")
check("*** taken back, it asks again ***", c.put(f"{R}/keys/{kid('asker')}/may", json={"ask_again": "name"}, headers=ANN).json()["may"]["always"] == [] and tool(ask, "rename_dashboard", dashboard=P, name="Attic")[0].startswith("Not changed yet"))
answer("no")

section("the ones that ask every time")
for what, args in (("a camera", ("add_panel", {"module": "camera"})), ("a panel that can listen", ("add_panel", {"module": "trivia"})), ("taking one off", ("remove_panel", {"panel": clock}))):
    before = panels(P)
    said, err = tool(free, args[0], dashboard=P, **args[1])
    a = page()["changes"]["asks"]
    check(f"*** {what}, with everything ordinary allowed: it asks ***", not err and said.startswith("Not changed yet") and len(a) == 1 and a[0]["kind"] == A.EACH and panels(P) == before, said)
    yes = answer("yes", always=True).json()["state"] == "done"
    check("... and a tick sent with the yes gives nothing", yes and may("free")["always"] == list(A.ORDINARY) and panels(P) != before)
listen = next((t, f) for t in sorted(D) for f in D[t] if A.listens(f) and f["kind"] == "toggle")
c.post(f"/api/profiles/{P}/modules", json={"type": listen[0]}, headers=ANN)
L = c.get(f"/api/profiles/{P}", headers=ANN).json()["modules"][-1]["id"]
check("*** so does a setting that lets a panel listen ***", tool(free, "change_setting", dashboard=P, panel=L, setting=listen[1]["key"], value=not listen[1]["default"])[0].startswith("Not changed yet"))
answer("no")
check("an ordinary panel does not", tool(free, "add_panel", dashboard=P, module="clock")[0].startswith("Done") and panels(P)[-1] == "clock")
check("a private panel is not taken off from here", tool(free, "remove_panel", dashboard=P, panel=ids["a private panel"])[1] and "progress" in panels(P))

section("taking it back")
tool(ask, "rename_dashboard", dashboard=P, name="Attic")
gone = page()["changes"]["asks"][0]["id"]
check("*** a lower level works at once, and what was waiting goes ***", c.put(f"{R}/keys/{kid('asker')}/may", json={"level": "list"}, headers=ANN).status_code == 200 and names(ask) == set(H.TOOLS)
      and tool(ask, "list_dashboards")[1] and not page()["changes"]["asks"] and answer("yes", i=gone).status_code == 404)
check("up again, it starts with no don't-asks", c.put(f"{R}/keys/{kid('free')}/may", json={"level": "ask"}, headers=ANN).json()["may"] == {"level": "ask", "always": []})
tool(free, "rename_dashboard", dashboard=P, name="Attic")
row_of = lambda: appmod.store.get_state("ann", appmod.ACCOUNT_SCOPE, A.ROW)["data"]  # noqa: E731
f = kid("free")
c.delete(f"{R}/keys/{f}", headers=ANN)
check("*** the key taken back: no permission and nothing waiting is left ***", f not in row_of()["keys"] and not page()["changes"]["asks"] and c.post(R + "/mcp", json={"id": 1, "method": "ping"}, headers={"Authorization": f"Bearer {free}"}).status_code == 401)

section("nobody answers, and too many")
again = key("again", "ask")
tool(again, "rename_dashboard", dashboard=P, name="Late")
late = page()["changes"]["asks"][0]["id"]
was = appmod._ai_access.now
appmod._ai_access.now = lambda: datetime.now(timezone.utc) + timedelta(days=A.ASK_DAYS, minutes=1)
check("*** after the days, the request is gone and a yes does nothing ***", not page()["changes"]["asks"] and answer("yes", i=late).status_code == 404 and c.get(f"/api/profiles/{P}", headers=ANN).json()["name"] == "Study")
appmod._ai_access.now = was
for n in range(A.WAITING_MAX):
    tool(again, "make_dashboard", name=f"Room {n}")
said, err = tool(again, "make_dashboard", name="One more")
check("a stuck loop stops at the bound", err and len(page()["changes"]["asks"]) == A.WAITING_MAX, said)
one = next(a["id"] for a in page()["changes"]["asks"] if a["kind"] == "dashboard")
c.delete(f"/api/profiles/{P}", headers=ANN)
check("a dashboard that is gone is said to be gone", tool(again, "read_settings", dashboard=P)[1])
keep = appmod._ai_access.room
appmod._ai_access.room = lambda *a: (_ for _ in ()).throw(ValueError("No room left."))
r = answer("yes", i=one).json()
appmod._ai_access.room = keep
check("a yes that cannot be done says so, and is not called done", r == {"state": "failed", "said": "No room left."} and page()["changes"]["done"][0]["state"] == "failed", r)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
