"""test_seats.py - one person, seen from two logins (seats.py, row 2.747): the rules, then the routes.

    python test_seats.py
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import seats  # noqa: E402

PASS, FAIL = 0, 0


def check(name, ok, detail=""):
    global PASS, FAIL
    PASS, FAIL = PASS + bool(ok), FAIL + (not ok)
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok or detail == "" else f"   {detail}"))


print("\n== the rules ==")
doc = {"ladder": {"players": {"person:aaa": {"name": "Gran", "games": {"trivia": {"n": 4}}}}}, "start": "medium"}
check("the player's id is swapped, and back again is the same", "person:bbb" in seats.translate(doc, "aaa", "bbb")["ladder"]["players"]
      and seats.translate(seats.translate(doc, "aaa", "bbb"), "bbb", "aaa") == doc)
m = seats.mixed({"theme": "old", "bindings": [1], "kid": True}, {"theme": "winter", "bindings": [2], "speechUrl": "x", "kid": False})
check("*** the look comes from the person; buttons, addresses and the kid setting stay each login's own ***",
      m == {"theme": "winter", "bindings": [1], "kid": True}, m)
check("nothing else is shared", not any(seats.shared(k) for k in ("page", "nimrod-ai", "history-place", "home", "asked", "book-club", "ai-characters", "avatar")))

os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_seats_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c, store = TestClient(appmod.app), appmod.store
H = lambda u: {"X-Dev-User": u}  # noqa: E731
req = lambda m, u, p, b=None: c.request(m, p, json=b, headers=H(u))  # noqa: E731
people = lambda u: req("GET", u, "/api/people").json()["people"]  # noqa: E731
MAK, GRAN, PAL, STR = "acct-maker", "acct-gran", "acct-pal", "acct-str"
for u, n in ((MAK, "Pat"), (PAL, "Sam"), (STR, "Str")):
    req("PATCH", u, f"/api/people/{people(u)[0]['id']}", {"name": n})
mine = people(MAK)[0]["id"]
gran = req("POST", MAK, "/api/people", {"name": "Gran"}).json()["id"]
get = lambda u, p, k: req("GET", u, f"/api/people/{p}/state/{k}").json()  # noqa: E731


def put(u, p, k, data, base=None):
    return req("PUT", u, f"/api/people/{p}/state/{k}", {"data": data, "base_version": get(u, p, k)["version"] if base is None else base})


ladder = lambda pid, n: {"ladder": {"v": 1, "players": {f"person:{pid}": {"name": "Gran", "games": {"trivia": {"rating": 900, "n": n}}}}}}  # noqa: E731
answers = lambda d: [(k, g["games"]["trivia"]["n"]) for k, g in d["data"].get("ladder", {}).get("players", {}).items()]  # noqa: E731
put(MAK, gran, "ratings", ladder(gran, 5))
put(MAK, gran, "input-bindings", {"theme": "winter", "bindings": [{"b": 1}], "screenPeople": []})


def hand_over(who, **kw):
    tok = req("POST", MAK, f"/api/people/{gran}/invites", {"shares": [{"person_id": mine, "messages": True}]}).json()["token"]
    return req("POST", who, "/api/invites/accept", {"token": tok, **kw})


print("\n== off until they say yes ==")
check("she takes it over, saying nothing about it", hand_over(GRAN).status_code == 200)
g = people(GRAN)[0]["id"]
card = next(p["id"] for p in people(GRAN) if p["name"] == "Pat")
row = lambda: next(p for p in people(MAK) if p["id"] == gran)  # noqa: E731
put(GRAN, g, "ratings", ladder(g, 9))
put(GRAN, g, "input-bindings", {"theme": "ocean", "bindings": [{"b": 2}]})
check("*** nothing is shared, either way ***", answers(get(MAK, gran, "ratings")) == [(f"person:{gran}", 5)]
      and get(MAK, gran, "input-bindings")["data"]["theme"] == "winter" and row()["set_up_theirs"] is False)
check("the maker cannot turn it on for her", req("PUT", MAK, f"/api/people/{gran}/set-up", {"on": True}).status_code == 200
      and row()["set_up_theirs"] is False and answers(get(MAK, gran, "ratings"))[0][1] == 5)
req("PUT", MAK, f"/api/people/{gran}/set-up", {"on": False})
check("a stranger cannot, on her card or on hers", req("PUT", STR, f"/api/people/{card}/set-up", {"on": True}).status_code == 404)

print("\n== on ==")
on = req("PUT", GRAN, f"/api/people/{card}/set-up", {"on": True})
check("she turns it on, on his card", on.status_code == 200 and on.json()["on"] is True and on.json()["changes"] == [] and row()["set_up_theirs"] is True, on.text)
check("*** her levels show on his side, under the id his side knows ***", answers(get(MAK, gran, "ratings")) == [(f"person:{gran}", 9)], get(MAK, gran, "ratings"))
check("*** a game played on his side counts on hers ***", put(MAK, gran, "ratings", ladder(gran, 10)).status_code == 200
      and answers(get(GRAN, g, "ratings")) == [(f"person:{g}", 10)])
check("...and one on hers counts on his", put(GRAN, g, "ratings", ladder(g, 11)).status_code == 200 and answers(get(MAK, gran, "ratings"))[0][1] == 11)
old = get(MAK, gran, "ratings")["version"]
put(GRAN, g, "ratings", ladder(g, 12))
stale = put(MAK, gran, "ratings", ladder(gran, 1), base=old)
check("*** a save made before hers is refused, and told what hers is, in his ids ***", stale.status_code == 409
      and answers(stale.json()) == [(f"person:{gran}", 12)] and answers(get(GRAN, g, "ratings"))[0][1] == 12, stale.text)
his = get(MAK, gran, "input-bindings")
check("*** her look, his own buttons ***", his["data"]["theme"] == "ocean" and his["data"]["bindings"] == [{"b": 1}], his)
check("he changes her theme from his side", put(MAK, gran, "input-bindings", {**his["data"], "theme": "night", "bindings": [{"b": 7}]}).status_code == 200)
hers = get(GRAN, g, "input-bindings")["data"]
check("*** hers changes; her buttons do not, and his do ***", hers == {"theme": "night", "bindings": [{"b": 2}]}
      and get(MAK, gran, "input-bindings")["data"]["bindings"] == [{"b": 7}], hers)
ch = req("GET", GRAN, f"/api/people/{card}/set-up").json()
check("*** she sees what he changed, and no login's id is in it ***", [x["keys"] for x in ch["changes"]] == [["theme"]] and ch["name"] == "Pat"
      and MAK not in str(ch), ch)
v = get(MAK, gran, "input-bindings")
put(GRAN, g, "input-bindings", {**hers, "theme": "forest"})
r = put(MAK, gran, "input-bindings", {**v["data"], "bindings": [{"b": 8}]}, base=v["version"])
check("*** his page, open since before her change, cannot put the old theme back ***", r.status_code == 409 and r.json()["data"]["theme"] == "forest"
      and get(GRAN, g, "input-bindings")["data"]["theme"] == "forest", r.text)
put(GRAN, g, "input-bindings", {**get(GRAN, g, "input-bindings")["data"], "speechRemote1Url": "http://private", "kid": True})
seen = get(MAK, gran, "input-bindings")["data"]
check("*** nothing else on that row reaches him ***", "speechRemote1Url" not in seen and "kid" not in seen, seen)
r = put(MAK, gran, "input-bindings", {**seen, "speechRemote1Url": "http://mine"})
check("...nor does his reach hers", r.status_code == 200 and get(GRAN, g, "input-bindings")["data"]["speechRemote1Url"] == "http://private")

print("\n== only this, only him ==")
put(GRAN, g, "home", {"openOn": "home"})
put(GRAN, g, "nimrod-ai", {"notes": ["mine"]})
check("*** her notes, her Home and her history stay hers ***", get(MAK, gran, "home")["data"] == {} and get(MAK, gran, "nimrod-ai")["data"] == {}
      and req("GET", MAK, f"/api/people/{g}/state/ratings").status_code == 404 and req("GET", MAK, f"/api/people/{g}/history").status_code == 404)
tok = req("POST", GRAN, "/api/connect/invites", {"shares": [{"person_id": g, "messages": True}]}).json()["token"]
req("POST", PAL, "/api/invites/accept", {"token": tok})
pal = next(p["id"] for p in people(PAL) if p["name"] == "Gran")
check("*** another friend of hers gets none of it ***", get(PAL, pal, "ratings")["data"] == {} and "theme" not in get(PAL, pal, "input-bindings")["data"])
put(PAL, pal, "input-bindings", {"theme": "pink"})
check("...and changes nothing of hers", get(GRAN, g, "input-bindings")["data"]["theme"] == "forest")
store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_seat_key_1', ?, 'S', '2026-01-01')", (GRAN,))
store._conn.commit()
r = c.put(f"/api/people/{pal and next(p['id'] for p in people(GRAN) if p['name'] == 'Sam')}/set-up", json={"on": True}, headers={"X-Device-Key": "nk_test_seat_key_1"})
check("*** a screen in her room cannot turn it on ***", r.status_code == 403 and r.json()["error"] == "screen", r.text)

print("\n== stopping ==")
check("she stops it", req("PUT", GRAN, f"/api/people/{card}/set-up", {"on": False}).json()["on"] is False)
check("*** his side shows what it had of its own from before, and hers is whole ***", answers(get(MAK, gran, "ratings")) == [(f"person:{gran}", 5)]
      and get(MAK, gran, "input-bindings")["data"]["theme"] == "winter" and answers(get(GRAN, g, "ratings"))[0][1] == 12)
put(MAK, gran, "ratings", ladder(gran, 99))
check("...and his no longer reaches hers", answers(get(GRAN, g, "ratings"))[0][1] == 12)
req("PUT", GRAN, f"/api/people/{card}/set-up", {"on": True})
req("DELETE", GRAN, f"/api/people/{card}/link")
check("*** Stop sharing ends it too ***", answers(get(MAK, gran, "ratings")) == [(f"person:{gran}", 99)] and answers(get(GRAN, g, "ratings"))[0][1] == 12)
check("connecting again does not bring it back", hand_over(GRAN).status_code == 200 and row()["set_up_theirs"] is False)

print("\n== said yes to on the way in ==")
req("DELETE", GRAN, f"/api/people/{next(p['id'] for p in people(GRAN) if p['name'] == 'Pat')}/link")
NEW = "acct-new"
check("a brand new login takes it over with a yes", hand_over(NEW, set_up=True).status_code == 200 and row()["set_up_theirs"] is True)
n = people(NEW)[0]["id"]
check("*** levels earned before the handover are hers from the first game ***", answers(get(NEW, n, "ratings")) == [(f"person:{n}", 99)], get(NEW, n, "ratings"))
check("...and the look, with none of his buttons", get(NEW, n, "input-bindings")["data"].get("theme") == "winter" and "bindings" not in get(NEW, n, "input-bindings")["data"])

print("\n== dashboards: a second yes ==")
dash = lambda u, p="": req("GET", u, "/api/profiles" + (f"?person={p}" if p else "")).json()["profiles"]  # noqa: E731
d = req("POST", NEW, "/api/profiles", {"name": "Hers", "person_id": n}).json()["id"]
mods = {t: req("POST", NEW, f"/api/profiles/{d}/modules", {"type": t}).json()["id"] for t in ("word_hands", "photos", "note", "brief", "youtube", "think_games")}
st = lambda u, k: req("GET", u, f"/api/profiles/{d}/state/{k}").json()  # noqa: E731
sput = lambda u, k, data, base=None: req("PUT", u, f"/api/profiles/{d}/state/{k}", {"data": data, "base_version": st(u, k)["version"] if base is None else base})  # noqa: E731
WH, PH, YT, BR, NO, TH = (mods[k] for k in ("word_hands", "photos", "youtube", "brief", "note", "think_games"))
sput(NEW, WH, {"best": {f"person:{n}": 40}, "hands": 3, "withSam": {"person:zzz": 1}, "apiKey": "sk-secret"})
sput(NEW, PH, {"interval": 9, "folder": "C:/private", "source": "abc"})
sput(NEW, YT, {"playlist": [{"id": "abcdefgh", "title": "One", "start": 5}], "lastPlayed": "abcdefgh"})
sput(NEW, BR, {"rows": ["private health"]})
sput(NEW, "settings", {"theme": "ocean", "kiosk": {"layout": {"preset": "quad", "slots": [WH]}}, "phoneNumber": "555", "panelSwitches": {PH: "brief", WH: "word_hands"}})
sput(NEW, "settings", {**st(NEW, "settings")["data"], "panelSwitches": {}})
req("POST", NEW, f"/api/profiles/{d}/events/{NO}", {"kind": "note", "data": {"text": "for her"}})
req("POST", NEW, f"/api/profiles/{d}/events/note", {"kind": "note", "data": {"text": "for her"}})
req("POST", NEW, f"/api/profiles/{d}/events/{YT}", {"kind": "play", "data": {"id": "a", "at": 1}})     # the site keeps none of these anyway (history.py)
req("POST", NEW, f"/api/profiles/{d}/events/{TH}", {"kind": "trial", "data": {"ok": False}})
req("POST", NEW, f"/api/profiles/{d}/events/{WH}", {"kind": "round", "data": {"score": 12}})
check("*** the yes to levels is not a yes to dashboards ***", d not in str(dash(MAK)) and req("GET", MAK, f"/api/profiles/{d}").status_code == 404
      and st(MAK, WH).get("data") is None and sput(MAK, WH, {"x": 1}, 0).status_code == 404)
card = next(p["id"] for p in people(NEW) if p["name"] == "Pat")
v = req("GET", NEW, f"/api/people/{card}/set-up").json()
check("the window knows he set her up, so the tick is offered ticked", v["set_me_up"] is True and v["dashboards"] is False, v)
check("...and not to a friend", req("GET", PAL, f"/api/people/{next(p['id'] for p in people(PAL) if p['name'] == 'Gran')}/set-up").json()["set_me_up"] is False)
old = req("POST", MAK, "/api/profiles", {"name": "Older", "person_id": gran}).json()["id"]
check("she ticks it", req("PUT", NEW, f"/api/people/{card}/set-up", {"on": True, "dashboards": True}).json()["dashboards"] is True)
L = dash(MAK, gran)
check("*** hers come first under her on his side, under the id his side knows; the one from before is told apart ***",
      [(p["name"], p["person_id"], p.get("theirs"), p.get("before")) for p in L][0] == ("Hers", gran, True, None)
      and next(p for p in L if p["id"] == old).get("before") is True, L)
check("...and last among everybody's", dash(MAK)[-1]["id"] == d and "before" not in str(dash(NEW)) and "theirs" not in str(dash(NEW)))
got = req("GET", MAK, f"/api/profiles/{d}").json()
kinds = {m["id"]: m["type"] for m in got["modules"]}
check("*** a health panel is a place, and no more ***", kinds[BR] == "kept_private" and "brief" not in str(got) and st(MAK, BR) == {"data": {}, "version": 0}
      and sput(MAK, BR, {"rows": []}, 1).status_code == 403 and req("DELETE", MAK, f"/api/profiles/{d}/modules/{BR}").status_code == 403, got)
# A board asks which recordings are still in use (app.py /api/board-sounds/used). A helper learns nothing from it that state_view hides.
aac = req("POST", NEW, f"/api/profiles/{d}/modules", {"type": "board"}).json()["id"]
BOARD = {"cols": 3, "board": {"cells": [{"word": "Tea", "sound": {"file": "tea-shared1.webm", "from": "recorded"}}]}}
sput(NEW, aac, BOARD)
sput(NEW, NO, {"text": "secretword and note-hidden1.webm", "file": "note-hidden2.webm"})
kin = req("POST", NEW, "/api/people", {"name": "Kin"}).json()["id"]
kd = req("POST", NEW, "/api/profiles", {"name": "Not shared", "person_id": kin}).json()["id"]
store.put_state(NEW, kd, "k-board", {"board": {"cells": [{"word": "Kin", "sound": {"file": "kin-other1.webm"}}]}}, 0)
asked = lambda u, *f: req("POST", u, "/api/board-sounds/used", {"files": list(f)}).json()["used"]  # noqa: E731
check("*** a shared dashboard's own recording is in use for the login it is on ***", asked(NEW, "tea-shared1.webm", "kin-other1.webm") == ["tea-shared1.webm", "kin-other1.webm"])
check("a helper is not shown the board that names it (if that changes, the question has to look at shared dashboards too)",
      st(MAK, aac)["data"] == {"cols": 3}, st(MAK, aac))
put = sput(MAK, aac, {"cols": 3, "board": {"cells": [{"word": "Milk", "sound": {"file": "milk-helper1.webm", "from": "recorded"}}]}})
check("*** ...and the answer to that save names what was left out, and nothing that is hidden there ***",
      put.status_code == 200 and put.json().get("not_kept") == ["board"] and "Tea" not in put.text and "tea-shared1" not in put.text, put.text)
sput(NEW, aac, {**BOARD, "boardId": "custom"})
sput(MAK, aac, {"cols": 4, "boardId": "own-x", "moreBoards": [{"name": "Evening"}]})
check("*** a helper's save that drops a board leaves which board shows as it was; the rest of it is kept ***",
      st(NEW, aac)["data"] == {**BOARD, "cols": 4, "boardId": "custom"}, st(NEW, aac)["data"])
sput(MAK, aac, {"cols": 4, "boardId": "care"})
check("...choosing another board on purpose is kept", st(NEW, aac)["data"] == {**BOARD, "cols": 4, "boardId": "care"}, st(NEW, aac)["data"])
sput(NEW, aac, BOARD)
sput(MAK, aac, {"cols": 3, "boardId": "own-x", "board": {"name": "Evening"}})
check("...and where nobody has chosen one, a dropped board chooses none", st(NEW, aac)["data"] == BOARD, st(NEW, aac)["data"])
check("...a save that is kept whole says nothing of it, a helper's or the person's own",
      "not_kept" not in sput(MAK, aac, {"cols": 3}).json() and "not_kept" not in sput(NEW, aac, BOARD).json())
check("*** a board a helper saves there is not kept, so no shared board can use a helper's recording (if that changes, the question has to look there too) ***",
      st(NEW, aac)["data"] == BOARD and asked(NEW, "milk-helper1.webm") == [], st(NEW, aac)["data"])
check("*** a helper asking about a word in a hidden note gets the same answer as for one that is not there ***",
      asked(MAK, "secretword", "s") == ["secretword", "s"] and asked(MAK, "notinthere", "q") == ["notinthere", "q"]
      and asked(MAK, "note-hidden1.webm", "note-hidden2.webm") == asked(MAK, "note-absent1.webm", "note-absent2.webm") == [])
check("*** ...and about another person's dashboard, and this one's, the same ***",
      asked(MAK, "kin-other1.webm", "tea-shared1.webm") == asked(MAK, "kin-absent1.webm", "tea-absent1.webm") == [], asked(MAK, "kin-other1.webm", "tea-shared1.webm"))
check("a stranger too", asked(STR, "tea-shared1.webm") == [])
check("...and he cannot add one", req("POST", MAK, f"/api/profiles/{d}/modules", {"type": "brief"}).status_code == 403)
s = st(MAK, "settings")["data"]
check("*** a panel switched to a health one says so and no more, and switching to one shows nothing of it ***",
      seats.settings_view({"panelSwitches": {"a": "brief", "b": "clock"}})["panelSwitches"] == {"a": "kept_private", "b": "clock"}
      and seats.settings_put({"panelSwitches": {"a": "brief"}}, {"panelSwitches": {"a": "kept_private", "b": "kept_private", "c": "clock"}})["panelSwitches"] == {"a": "brief", "c": "clock"}
      and st(MAK, f"{PH}--brief")["data"] == {})
check("the look and the layout show; nothing else on that row", s["theme"] == "ocean" and s["kiosk"]["layout"]["slots"] == [WH] and "phoneNumber" not in s, s)
sput(MAK, "settings", {**s, "theme": "night", "phoneNumber": "1", "extra": "x"})
hs = st(NEW, "settings")["data"]
check("*** he changes the theme; what he cannot see stays, and he adds nothing unlisted ***", hs["theme"] == "night" and hs["phoneNumber"] == "555" and "extra" not in hs, hs)
w = st(MAK, WH)["data"]
check("*** a game's scores show, in his ids; a key and another person do not ***", w == {"best": {f"person:{gran}": 40}, "hands": 3}, w)
sput(MAK, WH, {**w, "best": {f"person:{gran}": 55}})
hw = st(NEW, WH)["data"]
check("*** a best score made on his side is hers ***", hw["best"] == {f"person:{n}": 55} and hw["apiKey"] == "sk-secret" and hw["withSam"] == {"person:zzz": 1}, hw)
check("pictures: the choices, not the folder", st(MAK, PH)["data"] == {"interval": 9}, st(MAK, PH))
sput(MAK, YT, {"playlist": [{"id": "abcdefgh", "title": "One"}, {"id": "ijklmnop", "title": "Two"}]})
hy = st(NEW, YT)["data"]
check("*** he adds a video; hers keeps the rest of what it knew ***", [x["id"] for x in hy["playlist"]] == ["abcdefgh", "ijklmnop"] and hy["playlist"][0]["start"] == 5
      and hy["lastPlayed"] == "abcdefgh" and "lastPlayed" not in st(MAK, YT)["data"], hy)
v0 = st(MAK, WH)["version"]
sput(NEW, WH, {**hw, "hands": 4})
r = sput(MAK, WH, {"hands": 9}, v0)
check("*** his save from before hers is refused, and what it is told is filtered ***", r.status_code == 409 and "apiKey" not in r.text and st(NEW, WH)["data"]["hands"] == 4, r.text)
ev = lambda u, k: req("GET", u, f"/api/profiles/{d}/events/{k}").json()  # noqa: E731
check("*** notes, what was watched and practice are not his to read ***", all(ev(MAK, k) == {"events": [], "total": 0} for k in ("note", NO, YT, TH, BR))
      and all(ev(NEW, k)["total"] == 1 for k in ("note", NO, TH)), [ev(NEW, k) for k in ("note", NO, TH)])
check("a game's results are, with no login's id", ev(MAK, WH)["events"][0]["data"] == {"score": 12} and NEW not in str(ev(MAK, WH)))
check("a note from there is refused; a game's result counts", req("POST", MAK, f"/api/profiles/{d}/events/note", {"kind": "note", "data": {"text": "x"}}).status_code == 403
      and req("POST", MAK, f"/api/profiles/{d}/events/{WH}", {"kind": "round", "data": {"score": 20}}).status_code == 200 and ev(NEW, WH)["total"] == 2)
check("nor may he sign anything as seen", req("POST", MAK, f"/api/profiles/{d}/events/{WH}/{ev(NEW, WH)['events'][0]['id']}/attest", {}).status_code == 404)
check("*** he cannot delete it or move it, and is told why ***", req("DELETE", MAK, f"/api/profiles/{d}").status_code == 403
      and "Only" in req("PUT", MAK, f"/api/profiles/{d}/person", {"person_id": mine}).json()["detail"] and d in str(dash(NEW)))
check("he renames it, and adds a panel", req("PATCH", MAK, f"/api/profiles/{d}", {"name": "Games"}).json()["person_id"] == gran
      and req("POST", MAK, f"/api/profiles/{d}/modules", {"type": "clock"}).status_code == 200 and "Games" in str(dash(NEW)))
made = req("POST", MAK, "/api/profiles", {"name": "New one", "person_id": gran}).json()
check("*** one he makes for her is made on hers ***", made["id"] in [p["id"] for p in dash(NEW)] and made["person_id"] == gran)
check("*** no third login gets in ***", all(req("GET", u, f"/api/profiles/{d}").status_code == 404 and req("GET", u, f"/api/profiles/{d}/state/{WH}").status_code == 404 for u in (PAL, STR, GRAN)))
check("her own view is whole", {m["type"] for m in req("GET", NEW, f"/api/profiles/{d}").json()["modules"]} >= {"brief", "note"} and st(NEW, BR)["data"]["rows"] == ["private health"])
req("PUT", NEW, f"/api/people/{card}/set-up", {"on": True, "dashboards": False})
check("*** unticked: gone from his side, his older one is his again ***", req("GET", MAK, f"/api/profiles/{d}").status_code == 404 and row()["set_up_theirs"] is True
      and [p["name"] for p in dash(MAK, gran)] == ["Older"] and "before" not in str(dash(MAK, gran)))
req("PUT", NEW, f"/api/people/{card}/set-up", {"on": True, "dashboards": True})
req("PUT", NEW, f"/api/people/{card}/set-up", {"on": False})
req("PUT", NEW, f"/api/people/{card}/set-up", {"on": True})
check("*** off and on again does not bring dashboards back with it ***", req("GET", MAK, f"/api/profiles/{d}").status_code == 404)
req("PUT", NEW, f"/api/people/{card}/set-up", {"on": True, "dashboards": True})
req("DELETE", NEW, f"/api/people/{card}/link")
check("*** Stop sharing ends it ***", req("GET", MAK, f"/api/profiles/{d}").status_code == 404 and d not in str(dash(MAK)) and d in str(dash(NEW)))

print(f"\n{PASS} passed, {FAIL} failed")
sys.exit(1 if FAIL else 0)
