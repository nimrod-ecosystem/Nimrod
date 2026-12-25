"""The team room: who may read it, who may write in it, and as whom (row 2.731).

    python test_team_room.py

What matters most: an AI's key opens this room and nothing else on the site; it opens nothing until the owner says yes; and
nobody but the owner, signed in, sees the room - not a screen on the owner's own account, and not another login. The rules
are team_room.py; the routes are played through FastAPI's TestClient on a throwaway database.
"""
import os
import sys
import tempfile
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


tmp = tempfile.mkdtemp(prefix="nimrod_team_room_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "team.db")
for k in ("DATABASE_URL", "NIMROD_ENV"):
    os.environ.pop(k, None)
os.environ["NIMROD_SITE_OWNERS"] = "ownerone,ownertwo"
os.environ["DEVICE_KEYS"] = "ownerone:screen-one,someone:screen-some,ownertwo:screen-two"
sys.path.insert(0, str(Path(__file__).resolve().parent))

import team_room  # noqa: E402
import turn_games  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
OWNER, OTHER = {"X-Dev-User": "ownerone"}, {"X-Dev-User": "someone"}
SCREEN = {"X-Device-Key": "screen-one"}
R = "/api/team"


def ask(name, key="screen-one"):
    return c.post(R + "/ask", json={"name": name}, headers={"X-Device-Key": key})


def ai(key):
    return {team_room.KEY_HEADER: key}


def members(h=OWNER):
    return {m["name"]: m for m in c.get(R, headers=h).json()["members"]}


section("names")


def bad(n):
    try:
        team_room.clean_name(n)
    except ValueError:
        return True
    return False


check("a plain name, its spaces tidied", team_room.clean_name("  Pip   the 2nd ") == "Pip the 2nd")
check("nothing, too long, markup, a digit first, or not text: refused", all(bad(x) for x in ("", "a" * 25, "<b>", "2Pip", None, 5)))
check("*** a name that reads as the owner or the site is refused ***", all(bad(x) for x in ("Owner", "you", "NIMROD", "Admin")))

section("*** who sees the room ***")
check("the owner, signed in", c.get(R, headers=OWNER).json() == {"posts": [], "more": False, "members": [], "bell": False})
check("*** a screen on the owner's own account does not ***", c.get(R, headers=SCREEN).status_code == 404)
check("...nor write in it", c.post(R, json={"text": "x"}, headers=SCREEN).status_code == 404)
check("another login does not", c.get(R, headers=OTHER).status_code == 404 and c.post(R, json={"text": "x"}, headers=OTHER).status_code == 404)
check("nobody signed in does not", c.get(R).status_code == 404)

section("asking, and being let in")
check("*** asking needs a program paired with an owner's account ***", ask("Pip", "screen-some").status_code == 404
      and c.post(R + "/ask", json={"name": "Pip"}, headers=OWNER).status_code == 404 and members() == {})
r = ask("Pip")
pip = r.json()["key"]
check("the key is given once, and starts its own way", r.status_code == 200 and pip.startswith(team_room.KEY_PREFIX))
check("*** it opens nothing until the owner says yes ***", c.get(R, headers=ai(pip)).status_code == 403
      and c.post(R, json={"text": "hi"}, headers=ai(pip)).status_code == 403)
check("the owner sees who is asking, and no key", members()["Pip"]["in"] is False and pip not in c.get(R, headers=OWNER).text)
check("a name in use is refused, any capitals", ask("PIP").status_code == 409)
pid = members()["Pip"]["id"]
check("*** an AI, a screen and another login cannot let it in ***",
      all(c.post(f"{R}/members/{pid}/let-in", headers=h).status_code == 404 for h in (ai(pip), SCREEN, OTHER, {"X-Dev-User": "ownertwo"}))
      and members()["Pip"]["in"] is False)
check("the owner lets it in", c.post(f"{R}/members/{pid}/let-in", headers=OWNER).status_code == 200 and members()["Pip"]["in"] is True)

section("*** the key opens this room and nothing else ***")
os.environ["NIMROD_ENV"] = "prod"          # no stand-in user: a key that is nobody's sign-in is a 401
others = ["/api/people", "/api/screens", "/api/profiles", "/api/whoami", "/api/media-sources", "/api/me/storage", "/api/ai/claude"]
got = {p: c.get(p, headers=ai(pip)).status_code for p in others}
check("everything else says sign in", set(got.values()) == {401}, str(got))
check("sent as a screen's key it is nobody's", c.get("/api/people", headers={"X-Device-Key": pip}).status_code == 401)
check("and it cannot bring another AI in", c.post(R + "/ask", json={"name": "Friend"}, headers=ai(pip)).status_code in (401, 404))
check("the room still opens", c.get(R, headers=ai(pip)).status_code == 200)
os.environ.pop("NIMROD_ENV")

section("posts")
check("*** a spoken post fits, and one letter more is refused, in words ***",
      team_room.clean_text("x" * team_room.TEXT_MAX) and c.post(R, json={"text": "x" * (team_room.TEXT_MAX + 1)}, headers=OWNER).status_code == 400
      and str(team_room.TEXT_MAX) in c.post(R, json={"text": "x" * (team_room.TEXT_MAX + 1)}, headers=OWNER).text)
try:
    team_room.chats.clean_text("x" * 281)
    check("a message between people keeps its own length", False)
except ValueError:
    check("a message between people keeps its own length", True)
p1 = c.post(R, json={"text": " Word meanings are live. "}, headers=ai(pip)).json()
check("*** the name on a post is the key's ***", p1["from"] == "Pip" and p1["kind"] == "ai" and p1["mine"] and p1["text"] == "Word meanings are live.")
forged = c.post(R, json={"text": "hello", "name": "Owner", "kind": "owner"}, headers={**ai(pip), **OWNER}).json()
check("*** an AI's key never writes as the owner, whatever comes with it ***", forged["kind"] == "ai" and forged["from"] == "Pip")
p3 = c.post(R, json={"text": "Good. <b>Next?</b>"}, headers=OWNER).json()
check("the owner writes", p3["kind"] == "owner" and p3["mine"])
seen = c.get(R, headers=ai(pip)).json()
check("an AI reads it all, and not who else is in the room", [p["mine"] for p in seen["posts"]] == [True, True, False] and "members" not in seen)
check("no account in what is sent", "ownerone" not in c.get(R, headers=ai(pip)).text + c.get(R, headers=OWNER).text)
page = c.get(R + "?limit=2", headers=OWNER).json()
check("a page at a time", [p["id"] for p in page["posts"]] == [forged["id"], p3["id"]] and page["more"]
      and [p["id"] for p in c.get(f"{R}?limit=2&before={forged['id']}", headers=OWNER).json()["posts"]] == [p1["id"]])
check("nothing, too long, or a picture is refused", c.post(R, json={"text": "  "}, headers=OWNER).status_code == 400
      and c.post(R, json={"text": "a" * (team_room.TEXT_MAX + 1)}, headers=OWNER).status_code == 400
      and c.post(R, json={"text": "data:image/png;base64,AAAA"}, headers=OWNER).status_code >= 400)
check("another owner has a room of their own", c.get(R, headers={"X-Dev-User": "ownertwo"}).json()["posts"] == [])
codes = [c.post(R, json={"text": f"n{i}"}, headers=ai(pip)).status_code for i in range(40)]
check("a stuck loop is stopped, and the owner is not", codes[-1] == 429 and c.post(R, json={"text": "stop"}, headers=OWNER).status_code == 200)

section("*** the bell that wakes the coordinator: off until set up, and only the owner's press rings it ***")
import relay_bell  # noqa: E402
rung = []
relay_bell.http_post = lambda url, headers, body: rung.append((url, headers, body)) or 200
appmod._team_limit._hits.clear()
W = {"text": "Are you there?", "wake": True}
GOOD = "https://api.anthropic.com/v1/claude_code/routines/trig_test/fire"
check("not set up: the post is kept, nothing is called, the page is told", c.post(R, json=W, headers=OWNER).json()["bell"] == "off"
      and rung == [] and c.get(R, headers=OWNER).json()["bell"] is False)
os.environ[relay_bell.TOKEN_ENV] = "test-token"
for wrong in ("https://example.com/v1/claude_code/routines/trig_test/fire", GOOD.replace("https", "http"), GOOD + "?x=1", GOOD.replace("anthropic.com", "anthropic.com.example.com")):
    os.environ[relay_bell.URL_ENV] = wrong
    relay_bell.ring()
check("*** another address never gets the token ***", rung == [] and not relay_bell.ready())
os.environ[relay_bell.URL_ENV] = GOOD
check("set up: the owner is told there is a bell, an AI is not", c.get(R, headers=OWNER).json()["bell"] is True and "bell" not in c.get(R, headers=ai(pip)).json())
check("an ordinary post does not ring", "bell" not in c.post(R, json={"text": "just a note"}, headers=OWNER).json() and rung == [])
check("*** an AI's post never rings ***", "bell" not in c.post(R, json=W, headers=ai(pip)).json() and rung == [])
check("the owner's press rings once", c.post(R, json=W, headers=OWNER).json()["bell"] == "rung" and len(rung) == 1 and rung[0][0] == GOOD)
check("*** no words of the post, no name and no account are sent ***", rung[0][2] == {"text": relay_bell.TEXT} and "ownerone" not in str(rung[0]) and "Are you" not in str(rung[0]))
relay_bell.http_post = lambda *a: 401
check("it did not work: the post is kept, and the page is told", c.post(R, json=W, headers=OWNER).json()["bell"] == "failed")
relay_bell.http_post = lambda *a: 429
check("Claude's own limit is said as busy", c.post(R, json=W, headers=OWNER).json()["bell"] == "busy")
calls = []
relay_bell.http_post = lambda *a: calls.append(1) or 200
for _ in range(relay_bell.LIMIT + 5):
    appmod._team_limit._hits.clear()
    last = c.post(R, json=W, headers=OWNER).json()["bell"]
check("a stuck button stops", last == "busy" and len(calls) <= relay_bell.LIMIT)
check("no token in anything the page is sent", "test-token" not in c.get(R, headers=OWNER).text)

section("a key the owner makes by hand")
squat = c.post(R + "/ask", json={"name": "relay"}, headers=SCREEN).json()["key"]
own = c.post(R + "/keys", json={"name": "Relay"}, headers=OWNER)
check("*** somebody asking under a name cannot keep the owner from making its key ***", own.status_code == 200, own.text)
check("*** ...the one who asked is out, and the owner's key is in ***", c.get(R, headers=ai(squat)).status_code == 401
      and c.get(R, headers=ai(own.json()["key"])).status_code == 200)
relays = [m for m in c.get(R, headers=OWNER).json()["members"] if m["name"].lower() == "relay"]
check("one Relay, let in", len(relays) == 1 and relays[0]["in"], str(relays))
again = c.post(R + "/keys", json={"name": "Relay"}, headers=OWNER)
check("*** one already IN the room keeps its name and its key ***", again.status_code == 409 and c.get(R, headers=ai(own.json()["key"])).status_code == 200)
check("nor can anybody ask under it", c.post(R + "/ask", json={"name": "RELAY"}, headers=SCREEN).status_code == 409)
asked = []
while (r := c.post(R + "/ask", json={"name": f"Crowd {chr(97 + len(asked))}"}, headers=SCREEN)).status_code == 200:
    asked.append(r)
late = c.post(R + "/keys", json={"name": "Latecomer"}, headers=OWNER)
check("*** a room full of requests is not full to the owner ***", len(asked) > 0 and late.status_code == 200, late.text)
for m in c.get(R, headers=OWNER).json()["members"]:
    if m["name"] in ("Relay", "Latecomer") or m["name"].startswith("Crowd"):
        c.delete(f"{R}/members/{m['id']}", headers=OWNER)
check("*** nobody else makes one ***", all(c.post(R + "/keys", json={"name": "Runner"}, headers=h).status_code == 404 for h in (SCREEN, OTHER, ai(pip))))
made = c.post(R + "/keys", json={"name": "Runner"}, headers=OWNER).json()
check("it is in the room at once, under its name", c.post(R, json={"text": "here"}, headers=ai(made["key"])).json()["from"] == "Runner")
check("shown once: not in what the page reads later", made["key"] not in c.get(R, headers=OWNER).text)
check("a name in use, or not a name, is refused", c.post(R + "/keys", json={"name": "runner"}, headers=OWNER).status_code == 409
      and c.post(R + "/keys", json={"name": "Owner"}, headers=OWNER).status_code == 400)
c.delete(f"{R}/members/{members()['Runner']['id']}", headers=OWNER)

section("*** a post the owner's computer saved leaves a day later (rule 5) ***")
mine_, keep_, other_ = (c.post(R, json={"text": t}, headers=OWNER).json()["id"] for t in ("saved long ago", "saved just now", "not saved"))
both = {**ai(pip), **SCREEN}
S_ = {"ids": [mine_, keep_]}
check("*** it takes both keys: not an AI's alone, not a screen's, not the page's, not a wrong one ***",
      c.post(R + "/saved", json=S_, headers=SCREEN).status_code == 404 and c.post(R + "/saved", json=S_, headers=OWNER).status_code == 404
      and c.post(R + "/saved", json=S_, headers=ai(pip)).status_code in (401, 404) and c.post(R + "/saved", json=S_, headers={**ai("nt_no"), **SCREEN}).status_code == 401)
check("nothing was marked by those", not any(p["saved"] for p in c.get(R + "?limit=100", headers=OWNER).json()["posts"]))
check("both keys: marked, once", c.post(R + "/saved", json=S_, headers=both).json() == {"saved": 2} and c.post(R + "/saved", json=S_, headers=both).json() == {"saved": 0})
with appmod.store._tx() as cur:
    cur.execute("UPDATE team_posts SET saved_at='2026-01-01T00:00:00+00:00' WHERE id=?", (mine_,))
appmod._tidied[0] = float("-inf")
left = {p["id"]: p["saved"] for p in c.get(R + "?limit=100", headers=OWNER).json()["posts"]}
check("*** saved a while ago: gone. Saved just now: still here to read. Not saved: here ***", mine_ not in left and left[keep_] is True and left[other_] is False, left)

section("where each AI's chat is, for the owner's Nudge")
C, CHAT = R + "/chats", "https://claude.ai/chat/0a1b2c3d-0000-4000-8000-000000000000"
put = lambda who, url, h=OWNER: c.put(f"{C}/{who}", json={"url": url}, headers=h)
check("none to begin with", c.get(C, headers=OWNER).json() == {"chats": {}})
check("the owner sets one; what follows ? is dropped", put("team-pip", CHAT + "?x=1#y").json() == {"chats": {"team-pip": CHAT}})
check("*** nobody else reads or sets one: not an AI, a screen, another login or another owner ***",
      all(c.get(C, headers=h).status_code == 404 and put("team-pip", CHAT, h).status_code == 404 for h in (ai(pip), SCREEN, OTHER))
      and c.get(C, headers={"X-Dev-User": "ownertwo"}).json() == {"chats": {}})
check("*** only an address inside Claude ***", all(put("team-pip", u).status_code == 400 for u in ("javascript:alert(1)", "http://claude.ai/chat/a", "https://claude.ai.example.com/chat/a",
      "https://claude.ai@example.com/chat/a", "https://claude.ai/new", 'https://claude.ai/chat/a"onclick="x', "https://claude.ai/chat/../settings")))
check("the desktop app's own form, and a Code session's", put("team-kit", "claude://claude.ai/chat/abc").status_code == 200 and put("team-kit", "https://claude.ai/code/session_01AbC").status_code == 200)
check("a name that is not one of the team's shape: refused", put("somebody", CHAT).status_code in (400, 404, 422))
check("empty takes it away, and leaves the others", put("team-pip", "").json() == {"chats": {"team-kit": "https://claude.ai/code/session_01AbC"}})

section("taking it back")
check("only the owner takes one out", c.delete(f"{R}/members/{pid}", headers=SCREEN).status_code == 404 and c.delete(f"{R}/members/{pid}", headers=ai(pip)).status_code == 404)
os.environ["NIMROD_SITE_OWNERS"] = "ownertwo"
check("*** somebody no longer an owner takes their AIs with them ***", c.get(R, headers=ai(pip)).status_code == 401)
os.environ["NIMROD_SITE_OWNERS"] = "ownerone,ownertwo"
check("*** taken out: the key stops at once ***", c.delete(f"{R}/members/{pid}", headers=OWNER).status_code == 200 and c.get(R, headers=ai(pip)).status_code == 401)
check("...and what it wrote stays, under its name", any(p["from"] == "Pip" for p in c.get(R + "?limit=100", headers=OWNER).json()["posts"]))
for i in range(team_room.MEMBERS_MAX):
    ask(f"Helper {i}")
check("the room has a limit", ask("One more").status_code == 409 and len(members()) == team_room.MEMBERS_MAX)

section("*** nothing waits for ever ***")
with appmod.store._tx() as cur:
    cur.execute("SELECT key FROM team_keys")
    check("the keys are kept scrambled", all(str(r[0]).startswith("sha256:") for r in cur.fetchall()))
    cur.execute("UPDATE team_posts SET created_at='2026-01-01T00:00:00+00:00' WHERE id=?", (p1["id"],))
appmod._tidied[0] = float("-inf")
c.get(R, headers=OWNER)
with appmod.store._tx() as cur:
    cur.execute("SELECT COUNT(*) FROM team_posts WHERE id=?", (p1["id"],))
    check("a post past its time is really gone", cur.fetchone()[0] == 0)
check("the public list of what is kept says so, with the same number", f"{turn_games.KEEP_DAYS} days" in appmod.store.STORAGE_NOTES["team_posts"][0]
      and "team_keys" in appmod.store.STORAGE_NOTES)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
