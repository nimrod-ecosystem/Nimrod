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
check("the owner, signed in", c.get(R, headers=OWNER).json() == {"posts": [], "more": False, "members": []})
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
      and c.post(R, json={"text": "a" * 281}, headers=OWNER).status_code == 400
      and c.post(R, json={"text": "data:image/png;base64,AAAA"}, headers=OWNER).status_code >= 400)
check("another owner has a room of their own", c.get(R, headers={"X-Dev-User": "ownertwo"}).json()["posts"] == [])
codes = [c.post(R, json={"text": f"n{i}"}, headers=ai(pip)).status_code for i in range(40)]
check("a stuck loop is stopped, and the owner is not", codes[-1] == 429 and c.post(R, json={"text": "stop"}, headers=OWNER).status_code == 200)

section("taking it back")
check("only the owner takes one out", c.delete(f"{R}/members/{pid}", headers=SCREEN).status_code == 404 and c.delete(f"{R}/members/{pid}", headers=ai(pip)).status_code == 404)
os.environ["NIMROD_SITE_OWNERS"] = "ownertwo"
check("*** somebody no longer an owner takes their AIs with them ***", c.get(R, headers=ai(pip)).status_code == 401)
os.environ["NIMROD_SITE_OWNERS"] = "ownerone,ownertwo"
check("*** taken out: the key stops at once ***", c.delete(f"{R}/members/{pid}", headers=OWNER).status_code == 200 and c.get(R, headers=ai(pip)).status_code == 401)
check("...and what it wrote stays, under its name", any(p["from"] == "Pip" for p in c.get(R, headers=OWNER).json()["posts"]))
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
