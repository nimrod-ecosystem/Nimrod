"""One press of a scene, several screens (scene_start.py and its routes in app.py).

    python test_scene_start.py

What matters most: another login's screens change only with that login's own yes, which is theirs to take back; music and lights never cross
to another login; and a screen is asked only what was saved, and only for a few minutes. Made-up people, a throwaway database.
"""
import os
import tempfile

os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_scene_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
import scene_start as ss  # noqa: E402

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


# ---- the rules alone ------------------------------------------------------------------------------------------------
sc, li = ss.parts({"screens": [
    {"screen": "b:aaaa1111", "dash": "d1", "play": "Sleepy"}, {"screen": "b:aaaa1111", "dash": "d2"}, {"screen": "nonsense", "dash": "d1"},
    {"screen": "b:cccc3333", "link": "L1", "dash": "d9", "play": "Loud", "stop": True}, {"screen": "b:dddd4444", "play": "x", "stop": True}, 7],
    "lights": [{"id": "light.den", "do": "off"}, {"id": "scene.bed", "do": "on"}, {"id": "scene.bed", "do": "off"}, {"id": "lock.front", "do": "on"},
               {"id": "climate.hall", "do": "on"}, {"id": "light.den", "do": "toggle"}]})
check("one screen twice counts once, and nonsense is left out", [s["screen"] for s in sc] == ["b:aaaa1111", "b:cccc3333", "b:dddd4444"], sc)
check("*** music never goes to somebody else's screen ***", sc[1]["play"] == "" and sc[1]["stop"] is False, sc[1])
check("stop wins over a playlist", sc[2]["play"] == "" and sc[2]["stop"] is True)
check("nothing is played unless the scene says so", ss.parts({"screens": [{"screen": "b:aaaa1111", "dash": "d1"}]})[0][0]["play"] == "")
check("*** lights and Home Assistant scenes only: no lock, no heater, no toggle ***", li == [{"id": "light.den", "do": "off"}, {"id": "scene.bed", "do": "on"}], li)
row = ss.ask({}, "n1", "Bedtime", sc[:1], li, 1000.0, "b:aaaa1111")
check("its own part, and that it was pressed there", ss.view(row, "b:aaaa1111", 1001)["screen"] == {"n": "n1", "scene": "Bedtime", "dash": "d1", "play": "Sleepy", "stop": False, "anyway": False, "own": True})
check("another screen hears only the lights", set(ss.view(row, "b:zzzz9999", 1001)) == {"lights"})
check("*** too old: a screen that comes on later keeps what it has ***", ss.view(row, "b:aaaa1111", 1000 + ss.FRESH_S) == {})
row = ss.answer(row, "b:aaaa1111", "n1", "playing")
check("an answer is kept", ss.result(row, "n1", {"b:aaaa1111": "Den"}, True) == [{"id": "b:aaaa1111", "name": "Den", "did": "playing", "music": ""}])
check("*** another login hears only that it was left as it was ***", ss.result(row, "n1", {"b:aaaa1111": "Den"}, False) == [{"id": "b:aaaa1111", "name": "Den", "did": "left"}])
check("an answer to an older press, or a made-up word, changes nothing", ss.answer(row, "b:aaaa1111", "n0", "shown") == row and ss.answer(row, "b:aaaa1111", "n1", "<b>")["screens"]["b:aaaa1111"]["did"] == "playing")
row = ss.lit(ss.lit(row, "n1", 2, 2), "n1", 1, 2)
check("the better of two answers about the lights, and then nobody is asked again", row["lights"]["did"] == {"ok": 2, "of": 2} and ss.view(row, "b:zzzz9999", 1001) == {})
client = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "client", "scenes.js"), encoding="utf-8").read()
check("the page keeps as many as the site asks", f"SCENE_SCREENS_MAX = {ss.SCREENS_MAX};" in client and f"SCENE_LIGHTS_MAX = {ss.LIGHTS_MAX};" in client)
check("*** even while in use: one's own screens only ***", ss.parts({"screens": [{"screen": "b:aaaa1111", "link": "L1", "dash": "d1", "anyway": True}]})[0][0]["anyway"] is False)
check("any row at all can be read", ss.clean("x")["screens"] == {} and ss.clean({"screens": [1], "lights": 3, "sent": [], "names": 4}) == {"screens": {}, "names": {}, "lights": None, "sent": None})

# ---- over the wire --------------------------------------------------------------------------------------------------
c = TestClient(appmod.app)
S, R = "/api/me/scene-start", "/api/me/reload"
ROBIN, SAM, LEE = "acct-robin", "acct-sam", "acct-lee"


def req(method, u, path, body=None, **h):
    return c.request(method, path, json=body, headers=h or {"X-Dev-User": u})


me = {}
for u, n in ((ROBIN, "Robin"), (SAM, "Sam"), (LEE, "Lee")):
    me[u] = req("GET", u, "/api/people").json()["people"][0]["id"]
    req("PATCH", u, f"/api/people/{me[u]}", {"name": n})
for u in (SAM, LEE):
    tok = req("POST", ROBIN, "/api/connect/invites", {}).json()["token"]
    assert req("POST", u, "/api/invites/accept", {"token": tok}).status_code == 200
board = {u: req("POST", u, "/api/profiles", {"name": f"Night {i}", "person_id": me[u]}).json()["id"] for i, u in enumerate((ROBIN, SAM, LEE))}
for u, sid, n in ((ROBIN, "robin001", "Den"), (ROBIN, "robin002", "Kitchen"), (SAM, "sam00001", "Desk")):
    req("POST", u, R + "/here", {"id": sid, "name": n, "version": "old00001"})


def save(u, screens, lights=()):
    got = req("GET", u, f"/api/people/{me[u]}/state/scenes").json()
    return req("PUT", u, f"/api/people/{me[u]}/state/scenes", {"data": {"list": [{"id": "s1", "name": "Bedtime", "items": [], "screens": screens, "lights": list(lights), "parts": 1}]}, "base_version": got["version"]})


def start(u, **more):
    return req("POST", u, S, {"person_id": me[u], "scene_id": "s1", **more})


def now(u, sid):
    return req("GET", u, f"{S}?id={sid}").json()


def page(u):
    return req("GET", u, S + "/screens").json()


def let(u, name, on):
    link = next(p["link"] for p in page(u)["people"] if p["name"] == name)
    return req("PUT", u, S + "/let", {"link": link, "on": on})


p = page(ROBIN)
check("the page lists this login's screens and dashboards", {s["name"] for s in p["screens"]} == {"Den", "Kitchen"} and board[ROBIN] in {d["id"] for d in p["dashboards"]}, p)
check("a browser can be given a name, which the next press keeps", req("PUT", ROBIN, S + "/name", {"id": "b:robin002", "name": " Desk by the door "}).status_code == 200 and {s["name"] for s in page(ROBIN)["screens"]} == {"Den", "Desk by the door"})
check("...only one of one's own", req("PUT", ROBIN, S + "/name", {"id": "b:sam00001", "name": "Mine"}).status_code == 404)
req("PUT", ROBIN, S + "/name", {"id": "b:robin002", "name": ""})
check("*** nobody else's are there ***", p["others"] == [] and [(x["name"], x["on"]) for x in page(SAM)["people"]] == [("Robin", False)])
link = page(SAM)["people"][0]["link"]
den = {"screen": "b:robin001", "dash": board[ROBIN], "play": "Sleepy"}
desk = {"screen": "b:sam00001", "link": link, "dash": board[SAM], "play": "Sleepy"}
save(ROBIN, [den, {"screen": "b:robin002", "stop": True}, desk, {"screen": "b:longgone", "dash": board[ROBIN]}], [{"id": "light.den", "do": "off"}])
r = start(ROBIN, from_id="robin002").json()
check("two are asked; one is gone, and one never said yes", r["asked"] == 2 and {(x["key"], x["why"]) for x in r["refused"]} == {(f"{link}/b:sam00001", "not allowed"), ("/b:longgone", "gone")}, r)
check("*** Sam did not allow it: Sam's screen is not asked ***", now(SAM, "sam00001") == {})
d, k = now(ROBIN, "robin001"), now(ROBIN, "robin002")
check("each screen gets its own part", d["screen"]["dash"] == board[ROBIN] and d["screen"]["play"] == "Sleepy" and d["screen"]["own"] is False and k["screen"]["dash"] == "" and k["screen"]["stop"] is True and k["screen"]["own"] is True, (d, k))
req("POST", ROBIN, S + "/did", {"id": "robin001", "n": r["n"], "did": "playing"})
req("POST", ROBIN, S + "/did", {"id": "robin002", "n": r["n"], "lights_ok": 1, "lights_of": 1})
got = req("GET", ROBIN, f"{S}/result?n={r['n']}").json()
check("the page hears how it went", {s["name"]: s["did"] for s in got["screens"]} == {"Den": "playing", "Kitchen": ""} and got["lights"] == {"did": {"ok": 1, "of": 1}, "of": 1}, got)
r2 = start(ROBIN, only="/b:robin001").json()
check("*** Change it anyway: that one screen, and not the lights again ***", r2["asked"] == 1 and r2["lights"] == 0 and now(ROBIN, "robin001")["screen"]["anyway"] is True and now(ROBIN, "robin002")["screen"]["n"] == r["n"], r2)

check("a third login cannot use their connection", req("PUT", LEE, S + "/let", {"link": link, "on": True}).status_code == 404)
appmod.store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_sams_wall', ?, 'Wall', 1)", (SAM,))
appmod.store._conn.commit()
KEY = {"X-Device-Key": "nk_test_sams_wall"}
check("*** a screen in a room cannot allow it, and is not told who is connected ***", req("PUT", SAM, S + "/let", {"link": link, "on": True}, **KEY).status_code == 403 and req("GET", SAM, S + "/screens", **KEY).json()["people"] == [])
check("a yes to reloading is not a yes to this", req("PUT", SAM, R + "/let", {"link": link, "on": True}).status_code == 200 and page(ROBIN)["others"] == [])
check("Sam allows Robin", let(SAM, "Robin", True).status_code == 200)
o = page(ROBIN)["others"]
check("Robin sees Sam's screens and dashboards to choose from, and Lee sees nobody's", len(o) == 1 and {s["name"] for s in o[0]["screens"]} == {"Desk", "Wall"} and board[SAM] in {d["id"] for d in o[0]["dashboards"]} and page(LEE)["others"] == [], o)
r = start(ROBIN).json()
s = now(SAM, "sam00001")
check("*** allowed: Sam's screen is asked for Sam's dashboard, with no music and no lights ***", s.get("screen", {}).get("dash") == board[SAM] and s["screen"]["play"] == "" and "lights" not in s, s)
req("POST", SAM, S + "/did", {"id": "sam00001", "n": r["n"], "did": "playing"})
got = next(x for x in req("GET", ROBIN, f"{S}/result?n={r['n']}").json()["screens"] if x["name"] == "Desk")
check("*** Robin hears it was left alone, and not why ***", got["did"] == "left" and "music" not in got and got["who"] == "Sam", got)
check("only who pressed can follow it", req("GET", SAM, f"{S}/result?n={r['n']}").status_code == 404)
save(ROBIN, [{**desk, "dash": board[ROBIN]}])
check("*** somebody else's screen shows only their own dashboards ***", start(ROBIN).json()["refused"][0]["why"] == "no dashboard")
save(ROBIN, [desk])
check("one login's scene is not another's to start", req("POST", LEE, S, {"person_id": me[ROBIN], "scene_id": "s1"}).status_code in (403, 404))
last = [start(ROBIN).json() for _ in range(ss.OTHERS_LIMIT + 2)][-1]
check("a stuck button stops reaching Sam", last["asked"] == 0 and last["refused"][0]["why"] == "too often", last)
check("*** Sam takes it back ***", let(SAM, "Robin", False).status_code == 200 and start(ROBIN).json()["refused"][0]["why"] == "not allowed" and page(ROBIN)["others"] == [])
row = f"/api/people/{me[ROBIN]}/state/scenes"
lamp = [{"id": "light.den", "do": "off"}]
OLD = {"id": "s1", "name": "Night", "items": []}


def has(path=row):
    return [(s["name"], len(s.get("screens") or []), len(s.get("lights") or [])) for s in req("GET", ROBIN, path).json()["data"]["list"]]


def put(path, scenes):
    return req("PUT", ROBIN, path, {"data": {"list": scenes}, "base_version": req("GET", ROBIN, path).json()["version"]}).status_code


save(ROBIN, [den], lamp)
check("*** a page from before this saves: its own change is kept, and so are the screens and lights ***", put(row, [OLD]) == 200 and has() == [("Night", 1, 1)], has())
check("...and again from there", put(row, [{**OLD, "name": "Late"}]) == 200 and has() == [("Late", 1, 1)], has())
was = req("GET", ROBIN, row).json()["data"]
r = req("PATCH", ROBIN, row, {"changes": {"list": [OLD]}, "was": {"list": [was["list"]]}})
check("*** the same when that page closes ***", r.status_code == 200 and has() == [("Night", 1, 1)], (r.text, has()))
check("the older address for a person's rows too", put("/api/user-state/scenes", [{**OLD, "name": "Older"}]) == 200 and has() == [("Older", 1, 1)], has())
save(ROBIN, [den], [])
check("*** a page that knows them can take them out ***", has() == [("Bedtime", 1, 0)], has())
check("a new scene from an old page is as it was sent", put(row, [OLD, {"id": "s2", "name": "New", "items": []}]) == 200 and has() == [("Night", 1, 0), ("New", 0, 0)], has())
check("*** a scene deleted on an old page is deleted ***", put(row, [{"id": "s2", "name": "New", "items": []}]) == 200 and has() == [("New", 0, 0)], has())
check("anything else in the row is left as it came", ss.kept({"list": 3}, {"list": []}) == {"list": 3} and ss.kept({"list": [1, {"id": 2}]}, {"list": [{"id": 2, "lights": [1]}]}) == {"list": [1, {"id": 2}]})
save(ROBIN, [])
check("a scene with nothing to start says so", start(ROBIN).status_code == 409)

print(f"\n{passed} passed, {failed} failed")
raise SystemExit(1 if failed else 0)
