"""Handing somebody over: what goes with them, and what does not (handover.py, row 2.724).

    python test_handover.py

Invented people and a throwaway database. Everything that must stay behind is planted with the word SECRET (or as an
address, an id or a key), and the whole of the taker's login is searched for it.
"""
import json
import os
import sqlite3
import sys
import tempfile

_TMP = tempfile.mkdtemp()
os.environ["NIMROD_DB"] = os.path.join(_TMP, "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["DEVICE_KEYS"] = "owner:screen-secret-for-handover-test-1"

from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
import handover as H  # noqa: E402
from db import person_scope  # noqa: E402

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


store = appmod.store
c = TestClient(appmod.app)
O, G, X = ({"X-Dev-User": u} for u in ("owner", "guest", "stranger"))
SCREEN = {"X-Device-Key": "screen-secret-for-handover-test-1"}


def person(name):
    return c.post("/api/people", json={"name": name}, headers=O).json()["id"]


def put(user, scope, key, data):
    cur = store.get_state(user, scope, key)
    assert store.put_state(user, scope, key, data, cur.get("version", 0))[0] == "ok"


def get(user, scope, key):
    return store.get_state(user, scope, key).get("data") or {}


def everything(user):
    db = sqlite3.connect(os.environ["NIMROD_DB"])
    out = [r for r in db.execute("SELECT profile_id, key, data FROM state WHERE user_id=?", (user,))]
    out += [r for r in db.execute("SELECT m.type, p.name, m.id FROM profile_modules m JOIN profiles p ON p.id=m.profile_id WHERE p.user_id=?", (user,))]
    db.close()
    return json.dumps(out)


c.get("/api/people", headers=O)
me = c.get("/api/people", headers=O).json()["people"][0]["id"]
jamie = person("Jamie")
mine = store.create_profile("owner", "Mine alone", me)
dash = store.create_profile("owner", "Games and pictures", jamie)
m = {t: store.add_module(dash["id"], t)["id"] for t in ("trivia", "photos", "youtube", "note", "brief", "timeline", "home_controls", "clock", "button")}
health = store.create_profile("owner", "Records", jamie)
store.add_module(health["id"], "charts")
second = store.create_profile("owner", "Word games", jamie)
wid = store.add_module(second["id"], "wordforge")["id"]
D = dash["id"]
put("owner", D, m["trivia"], {"roundLength": 10, "packId": "animals", "speak": True, "bankText": "SECRET words", "players": ["SECRET"]})
put("owner", D, m["photos"], {"sourceId": "SECRETsource", "album": "SECRET", "intervalMs": 15000, "fit": "contain"})
put("owner", D, m["youtube"], {"apiKey": "AIzaSECRET", "volume": 40, "playlist": [{"id": "dQw4w9WgXcQ", "title": "A song", "sourceId": "SECRET"}, {"id": "http://192.168.0.9/SECRET"}]})
put("owner", D, m["note"], {"text": "SECRET", "size": 3})
put("owner", D, m["brief"], {"n": 7171717})
put("owner", D, m["clock"], {"hour12": True})
put("owner", D, f"{m['clock']}--pond", {"calm": True, "ambientMs": 900})
put("owner", D, f"{m['trivia']}--brief", {"calm": 7171717})
put("owner", D, m["button"], {"label": "SECRET", "color": "#aabbcc"})
put("owner", D, "settings", {
    "theme": "ocean", "masterVolume": 60, "voice": {"speechRemote1Url": "http://192.168.0.9/SECRET"}, "backupSource": "SECRET",
    "automations": [{"say": "SECRET"}], "locked": [m["trivia"], "gone"], "callOpensAs": "SECRET", "panelSwitches": {m["clock"]: "pond"},
    "prebuilt": "start", "prebuiltRefs": {"a": m["clock"]},
    "kiosk": {"links": ["SECRET"], "layout": {
        "preset": "quad", "slots": [m["trivia"], m["brief"], m["clock"], None],
        "placed": [{"id": m["youtube"], "place": "screen", "x": 20, "opens": mine["id"], "why": "SECRET"}, {"id": m["timeline"], "x": 1}],
        "scene": {"kind": "room", "preset": "cozy", "signs": {"shows": "words", "words": "SECRET"}, "recipe": {"items": [
            {"kind": "couch", "x": 4, "color": "#112233", "opens": mine["id"], "picture": "SECRET"}, {"kind": "sign", "words": "SECRET words here"}]}}}}})
P = person_scope(jamie)
put("owner", P, "input-bindings", {"theme": "winter", "holdMs": 700, "subtitlesOn": True, "kid": True, "wordLevel": "everyone", "speechRemote1Url": "http://192.168.0.9/SECRET",
                                   "screenPeople": [{"person": me, "guardian": True}], "input-bindings": [{"device": "SECRET"}]})
put("owner", P, "my-themes", {"v": 1, "themes": [{"id": "my-blue", "label": "Blue", "from": "ocean", "colours": {"--bg": "#001122", "--x": "SECRET"}, "extra": "SECRET"}],
                              "past": [[{"id": "SECRET"}]]})
put("owner", P, "nimrod-ai", {"notes": ["SECRET"]})
put("owner", P, "ratings", {"ladder": {"SECRET": 1}})
URL = f"/api/people/{jamie}"

print("\n-- said before the link is made")
v = c.get(f"{URL}/handover", headers=O).json()
d = next(x for x in v["dashboards"] if x["id"] == D)
check("each dashboard, by name, with what goes, what starts fresh and what is left out",
      [x["name"] for x in v["dashboards"]] == ["Games and pictures", "Records", "Word games"] and d["goes"] == ["trivia", "photos", "youtube", "pond"]
      and d["fresh"] == ["note", "button"] and d["left"] == ["brief", "timeline", "home_controls"], v)
check("a dashboard that is all records has nothing to send", v["dashboards"][1]["goes"] == [] and v["dashboards"][1]["fresh"] == [])
check("a dashboard of your own is not offered", "Mine alone" not in json.dumps(v))
check("a screen and a stranger may not look", c.get(f"{URL}/handover", headers=SCREEN).status_code == 403
      and c.get(f"{URL}/handover", headers=X).status_code == 404)

print("\n-- only what was ticked")
r = c.post(f"{URL}/invites", json={"dashboards": [mine["id"]]}, headers=O)
check("*** a dashboard that is not that person's is refused ***", r.status_code == 400, r.text)
r = c.post(f"{URL}/invites", json={"dashboards": [D, health["id"]], "settings": True}, headers=O)
tok = r.json()["token"]
peek = c.post("/api/invites/peek", json={"token": tok}, headers=G)
check("the person opening the link is told what comes, and not of one with nothing to send", peek.json().get("dashboards") == ["Games and pictures"] and peek.json().get("settings") is True, peek.text[:300])

before = everything("owner")
c.get("/api/people", headers=G)
gme = c.get("/api/people", headers=G).json()["people"][0]["id"]
GP = person_scope(gme)
put("guest", GP, "input-bindings", {"theme": "night"})
r = c.post("/api/invites/accept", json={"token": tok}, headers=G)
check("taken over, and one dashboard went (the records one had nothing to send)", r.status_code == 200 and r.json()["carried"] == 1, r.text)
got = [p for p in c.get("/api/profiles", headers=G).json()["profiles"] if p["name"] == "Games and pictures"]
check("it is theirs, on their own person", len(got) == 1 and got[0]["person_id"] == gme and got[0]["id"] != D, got)
check("not the one left unticked", "Word games" not in json.dumps(c.get("/api/profiles", headers=G).json()))
new = c.get(f"/api/profiles/{got[0]['id']}", headers=G).json()
N = new["id"]
t = {x["type"]: x["id"] for x in new["modules"]}
check("*** no health, records or home panel; a switched panel goes as it shows ***", list(t) == ["trivia", "photos", "youtube", "note", "pond", "button"], t)
check("plain choices went", get("guest", N, t["trivia"]) == {"roundLength": 10, "packId": "animals", "speak": True}
      and get("guest", N, t["photos"]) == {"intervalMs": 15000, "fit": "contain"} and get("guest", N, t["pond"]) == {"calm": True, "ambientMs": 900}, get("guest", N, t["trivia"]))
check("the videos went, without the key", get("guest", N, t["youtube"]) == {"volume": 40, "playlist": [{"id": "dQw4w9WgXcQ", "title": "A song"}]}, get("guest", N, t["youtube"]))
s = get("guest", N, "settings")
L = s["kiosk"]["layout"]
check("the arrangement went, in its own ids, with a gap where the health panel was", L["slots"] == [t["trivia"], None, t["pond"], None]
      and L["placed"] == [{"id": t["youtube"], "place": "screen", "x": 20}] and s["locked"] == [t["trivia"]] and s["theme"] == "ocean" and s["masterVolume"] == 60, s)
check("the room went, without its doors, pictures and signs' words", L["scene"]["recipe"]["items"][0] == {"kind": "couch", "x": 4, "color": "#112233"}
      and L["scene"]["signs"] == {"shows": "words"}, L["scene"])
row = get("guest", GP, "input-bindings")
check("their look went, and never over a choice they had made", row == {"theme": "night", "holdMs": 700, "subtitlesOn": True, "kid": True, "wordLevel": "everyone"}, row)
check("their colors went", get("guest", GP, "my-themes")["themes"] == [{"id": "my-blue", "label": "Blue", "from": "ocean", "colours": {"--bg": "#001122"}}], get("guest", GP, "my-themes"))
all_ = everything("guest")
old_ids = [x for x in [me, jamie, mine["id"], health["id"], wid, *m.values()] if x in all_]
check("*** nothing planted got across: no key, address, folder, note, person, health value or old id ***",
      "SECRET" not in all_ and "192.168" not in all_ and "7171717" not in all_ and '"owner"' not in all_ and not old_ids, old_ids)
check("*** no say over the maker's login ***", c.get(f"/api/profiles/{D}", headers=G).status_code == 404
      and c.get(f"/api/profiles/{D}/state/settings", headers=G).status_code == 404 and c.get(f"/api/people/{me}/state/input-bindings", headers=G).status_code == 404)
check("...and the maker has none over the copy", c.get(f"/api/profiles/{N}", headers=O).status_code == 404)
check("the maker's own are as they were", all(json.loads(before)[i] in json.loads(everything("owner")) for i in range(len(json.loads(before))) if json.loads(before)[i][1] not in ("handovers", "avatar", "page")))

print("\n-- once, and only when asked")
card = next(p for p in c.get("/api/people", headers=O).json()["people"] if p["id"] == jamie)
assert c.delete(f"{URL}/link", headers=O).status_code == 200
tok = c.post(f"{URL}/invites", json={"dashboards": [D, second["id"]], "settings": True}, headers=O).json()["token"]
r = c.post("/api/invites/accept", json={"token": tok}, headers=G)
names = [p["name"] for p in c.get("/api/profiles", headers=G).json()["profiles"]]
check("handed over again: only what was not there yet", r.json()["carried"] == 1 and names.count("Games and pictures") == 1 and names.count("Word games") == 1, names)
robin = person("Robin")
store.add_module(store.create_profile("owner", "Robin's", robin)["id"], "pond")
tok = c.post(f"/api/people/{robin}/invites", json={}, headers=O).json()["token"]
r = c.post("/api/invites/accept", json={"token": tok}, headers=X)
check("*** a link that did not say so carries nothing ***", r.status_code == 200 and r.json()["carried"] == 0
      and "Robin's" not in json.dumps(c.get("/api/profiles", headers=X).json()), r.text)

print("\n-- the lists")
check("no panel is on both lists", not (H.LEFT_OUT & H.CARRIES))
check("an unknown panel starts fresh", H.panel_state("something_new", {"a": 1}) == {} and H.split([{"type": "something_new"}])["fresh"] == ["something_new"])
check("damaged rows do not break it", H.dashboard_settings([1], {}) == {} and H.themes({"themes": [3], "v": 1}) == {} and H.layout(None, {})["slots"] == [])
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "client", "modules_catalog.js"), encoding="utf8").read()
health_types = [x for x in ("brief", "datainfo", "datamanager", "charts", "timeline") if f"type: '{x}'" in src]
check("the catalog's health and data panels are all left out", len(health_types) >= 4 and set(health_types) <= H.LEFT_OUT, health_types)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
