"""One connection for all of the owner's AIs in the team room (row 2.919): who it lets in, what they see, and how it is stopped.

    python test_team_connections.py

What matters most: it is off until the site's owner turns it on; nobody else's key opens the room, on any account; what the owner
says with the Comment button stays out until its own switch is on; and a stop works on the next call.
"""
import os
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


os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_team_links_"), "links.db")
for k in ("DATABASE_URL", "NIMROD_ENV"):
    os.environ.pop(k, None)
os.environ["NIMROD_SITE_OWNERS"] = "ann"
os.environ["DEVICE_KEYS"] = "ann:screen-ann,bob:screen-bob"
sys.path.insert(0, str(Path(__file__).resolve().parent))

import team_connections as T  # noqa: E402
import team_room  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
ANN, BOB, SCREEN = {"X-Dev-User": "ann"}, {"X-Dev-User": "bob"}, {"X-Device-Key": "screen-ann"}
R, L, H = "/api/team", "/api/team/connections", "/api/handoffs"


def key(h, name="smudge"):
    return c.post(H + "/keys", json={"name": name}, headers=h).json()["key"]


def rpc(k, method, params=None):
    return c.post(H + "/mcp", json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}, headers={"Authorization": f"Bearer {k}"}).json()["result"]


def tools(k):
    return [t["name"] for t in rpc(k, "tools/list")["tools"]]


def call(k, tool, **a):
    appmod._team_limit._hits.clear()
    r = rpc(k, "tools/call", {"name": tool, "arguments": a})
    return r["content"][0]["text"], r["isError"]


def links(h=ANN):
    return c.get(L, headers=h).json()


def put(cid, h=ANN, **b):
    return c.put(f"{L}/{cid}", json=b, headers=h)


def name(cid, n, ok, h=ANN):
    return c.put(f"{L}/{cid}/name", json={"name": n, "ok": ok}, headers=h).status_code


def say(text, **more):
    return c.post(R, json={"text": text, **more}, headers=ANN).json()


section("*** off until the owner turns it on ***")
ak, bk = key(ANN), key(BOB)
kid = links()["connections"][0]["id"]
bid = next(k["id"] for k in c.get(H, headers=BOB).json()["keys"])
check("a key has no room tools, and is not told of any", tools(ak) == ["list_todo", "add_todo", "change_todo"] and "team room" not in rpc(ak, "initialize")["instructions"])
check("*** nor does calling one work ***", call(ak, "team_read", name="Splice")[1] and call(ak, "team_post", name="Splice", text="hi")[1])
check("it is listed, off, comments off, nobody asked about", links() == {"stopped": False, "connections": [{"id": kid, "name": "smudge", "many": False, "on": False, "comments": False, "ask": False, "names": []}]})
check("*** a screen on the owner's account, another login, the AI's key and nobody: no page and no switch ***",
      all(c.get(L, headers=h).status_code == 404 and put(kid, h, on=True).status_code == 404 and name(kid, "x", True, h) == 404
          and c.post(L + "/stop", json={"stop": False}, headers=h).status_code == 404 for h in (SCREEN, BOB, {"Authorization": f"Bearer {ak}"}, {})))
check("another account's key is no connection of the owner's", put(bid, on=True).status_code == 404)

section("on")
old = say("Written before")
check("the owner turns it on", put(kid, on=True).json()["connections"][0]["on"] is True)
check("*** the tools are there, beside the list's ***", tools(ak) == ["list_todo", "add_todo", "change_todo", "team_read", "team_post"])
check("it says whose they are to use, and nothing of dashboards", "any AI on this login" in rpc(ak, "initialize")["instructions"] and "dashboards" not in rpc(ak, "initialize")["instructions"])
check("reading is marked as reading, posting is not", [t["annotations"]["readOnlyHint"] for t in rpc(ak, "tools/list")["tools"]][-2:] == [True, False])
check("*** nothing older than the switch ***", call(ak, "team_read", name="Splice") == ("No posts to show.", False))
say("Good morning")
check("a name nobody typed in anywhere may post", call(ak, "team_post", name="Splice", text="The fix is live.") == ("Posted, as Splice.", False))
said, err = call(ak, "team_read", name="Mic thread")
check("another reads both, oldest first", not err and said.index("The owner: Good morning") < said.index("Splice, through the smudge connection: The fix is live."), said)
mine = c.get(R, headers=ANN).json()["posts"][-1]
check("*** the owner's page says which connection a post came through, and that it is an AI's ***", mine["from"] == "Splice, through the smudge connection" and mine["kind"] == "ai" and not mine["mine"])
check("the names are listed", sorted(n["name"] for n in links()["connections"][0]["names"]) == ["Mic thread", "Splice"])
check("*** a name that reads as the owner or the site is refused ***", all(call(ak, "team_post", name=n, text="x")[1] for n in ("Owner", "you", "Nimrod", "", "<b>")))
c.post(R + "/keys", json={"name": "Relay"}, headers=ANN)
check("*** nor one that has a key of its own ***", all(call(ak, "team_post", name=n, text="x")[1] for n in ("Relay", "RELAY")))
check("the other account's key: still nothing", len(tools(bk)) == 3 and call(bk, "team_read", name="Splice")[1])
appmod._team_links.set("bob", bid, 0, on=True)
check("*** even if its row said yes: the account has to be a site owner's ***", len(tools(bk)) == 3 and call(bk, "team_read", name="Splice")[1])
check("the key is nobody's sign-in at the room's own address", c.get(R, headers={"Authorization": f"Bearer {ak}"}).status_code == 404 and c.get(R, headers={team_room.KEY_HEADER: ak}).status_code == 401)
check("too long, and a picture: refused, in words", call(ak, "team_post", name="Splice", text="x" * (team_room.TEXT_MAX + 1))[1] and call(ak, "team_post", name="Splice", text="data:image/png;base64,AAAA")[1])
appmod._team_limit._hits.clear()
codes = [rpc(ak, "tools/call", {"name": "team_post", "arguments": {"name": f"Loop {chr(97 + i % 3)}", "text": "again"}})["isError"] for i in range(40)]
check("*** a stuck loop is stopped, whatever names it uses ***", codes[0] is False and codes[-1] is True)

section("*** what the owner says with the Comment button ***")
seen = lambda: call(ak, "team_read", name="Splice")[0]  # noqa: E731
p = say("Comment: the date is wrong", comment=True)
say("Comment: from a page opened last week")
say("Question: who painted this?", comment=True)
check("it is still the owner's, to the owner", p["kind"] == "owner" and p["mine"])
check("*** none of it is read, said by the button or known by how it is written ***", not any(w in seen() for w in ("date is wrong", "last week", "painted")), seen())
check("an AI with a key of its own reads them, as before", "date is wrong" in c.get(R, headers={team_room.KEY_HEADER: c.post(R + "/keys", json={"name": "Notes"}, headers=ANN).json()["key"]}).text)
put(kid, comments=True)
say("Comment: after the switch", comment=True)
check("*** its switch starts from then ***", "after the switch" in seen() and "date is wrong" not in seen())
put(kid, comments=False)
check("off again: gone at once", "after the switch" not in seen() and "again" in seen())
check("an AI cannot mark a post as the owner's comment", not T.is_comment("ai", "Comment: x", True))

section("*** nothing from health records (rule 6) ***")
bad = ("Took 50 mg today", "BP 120/80 mmHg", "was diagnosed with something", "the lab results are in", "refill the metformin", "Lisinopril again", "about the dementia page")
fine = ("The dial is in public abc123.", "Stroke width is 4, and the brush stroke is smoother.", "Diagnosed the crash: a stale cache.", "Live since April.", "Row 2.919: 40 of 40 pass.", "The medicine module is done.", "Reset the patient timer")
check("common ones are turned away, and which word is said", all(T.record_word(t) for t in bad), [t for t in bad if not T.record_word(t)])
check("ordinary work goes", not any(T.record_word(t) for t in fine), [(t, T.record_word(t)) for t in fine if T.record_word(t)])
n = len(c.get(R + "?limit=100", headers=ANN).json()["posts"])
said, err = call(ak, "team_post", name="Splice", text=bad[0])
check("*** it is not kept ***", err and "health records" in said and len(c.get(R + "?limit=100", headers=ANN).json()["posts"]) == n)
check("nor as a name", call(ak, "team_post", name="Metformin", text="x")[1])

section("*** stopping one, and all ***")
check("a name", name(kid, "Splice", False) == 200 and "has stopped" in call(ak, "team_read", name="SPLICE")[0] and call(ak, "team_post", name="Splice", text="x")[1])
check("the others go on", not call(ak, "team_read", name="Mic thread")[1])
check("let in again", name(kid, "Splice", True) == 200 and not call(ak, "team_read", name="Splice")[1])
check("a name nobody used, or a connection there is not", name(kid, "Nobody", False) == 404 and put("feedfacefeedface", on=True).status_code == 404)
own = c.post(R + "/keys", json={"name": "Runner"}, headers=ANN).json()["key"]
check("stop all", c.post(L + "/stop", json={"stop": True}, headers=ANN).json()["stopped"] is True)
check("*** every AI is out at once, one with its own key too; the owner is not ***", len(tools(ak)) == 3 and call(ak, "team_read", name="Splice")[1]
      and c.get(R, headers={team_room.KEY_HEADER: own}).status_code == 403 and c.get(R, headers=ANN).status_code == 200)
back = c.post(L + "/stop", json={"stop": False}, headers=ANN).json()
check("opened again as it was", back["connections"][0]["on"] and not call(ak, "team_read", name="Splice")[1] and c.get(R, headers={team_room.KEY_HEADER: own}).status_code == 200)
put(kid, on=False)
check("*** the connection off: gone at once ***", len(tools(ak)) == 3 and call(ak, "team_read", name="Splice")[1])
say("While it was off")
put(kid, on=True)
check("on again: what was written while it was off is not shown", "While it was off" not in seen())

section("asked about each new name (rule 4)")
put(kid, ask=True)
check("a new one waits, and is told where", "has to say yes" in call(ak, "team_read", name="Newcomer")[0] and call(ak, "team_post", name="Newcomer", text="x")[1])
check("one already in goes on", not call(ak, "team_read", name="Splice")[1])
check("the page says who waits", next(x for x in links()["connections"][0]["names"] if x["name"] == "Newcomer")["state"] == "waiting")
name(kid, "Newcomer", True)
check("yes", not call(ak, "team_read", name="Newcomer")[1])
for i in range(T.WAITING_MAX + 3):
    call(ak, "team_read", name=f"Crowd {chr(97 + i)}")
check("the names waiting have a limit", sum(x["state"] == "waiting" for x in links()["connections"][0]["names"]) == T.WAITING_MAX)
for i in range(T.WAITING_MAX):
    name(kid, f"Crowd {chr(97 + i)}", False)
put(kid, ask=False)
later = datetime.now(timezone.utc)
for i in range(T.NAMES_MAX):
    appmod._team_links.now = lambda i=i: later + timedelta(minutes=i)
    call(ak, "team_read", name=f"Thread {chr(97 + i // 26)}{chr(97 + i % 26)}")
got = links()["connections"][0]["names"]
check("*** the list of names has a limit: the longest away make room, and a stopped one never does ***", len(got) == T.NAMES_MAX and sum(x["state"] == "stopped" for x in got) == T.WAITING_MAX
      and got[0]["name"] == "Thread ch" and "Splice" not in [x["name"] for x in got], len(got))
appmod._team_links.now = lambda: datetime.now(timezone.utc)

section("*** a computer, let in once ***")
dk = c.post(R + "/ask", json={"name": "Desk", "many": True}, headers=SCREEN).json()["key"]
desk = lambda who=None, **h: {team_room.KEY_HEADER: dk, **({T.NAME_HEADER: who} if who else {}), **h}  # noqa: E731
m = next(x for x in c.get(R, headers=ANN).json()["members"] if x["name"] == "Desk")
check("the owner is told that a yes lets in every AI on it", m["many"] is True and m["in"] is False)
check("*** nothing opens before the yes, and it is no connection yet ***", c.get(R, headers=desk("Kit")).status_code == 403 and len(links()["connections"]) == 1)
c.post(f"{R}/members/{m['id']}/let-in", headers=ANN)
check("let in: it reads from then on", c.get(R, headers=desk("Kit")).json()["posts"] == [] and [x["many"] for x in links()["connections"]] == [False, True])
kit = c.post(R, json={"text": "Hello"}, headers=desk("Kit")).json()
check("each AI under its own name, and the computer's", kit["from"] == "Kit, through Desk" and kit["mine"])
check("*** one AI's post is not another's ***", [x["mine"] for x in c.get(R, headers=desk("Fern")).json()["posts"]] == [False])
check("*** with no name: nothing ***", c.get(R, headers=desk()).status_code == 400 and c.post(R, json={"text": "x"}, headers=desk()).status_code == 400)
say("Comment: private", comment=True)
check("comments stay out here too", "private" not in c.get(R, headers=desk("Kit")).text)
check("the helper, with both keys, saves them all on the owner's computer, and cannot post with no name", "private" in c.get(R, headers=desk(**SCREEN)).text
      and c.post(R, json={"text": "x"}, headers=desk(**SCREEN)).status_code == 400)
check("*** another account's screen key beside it does not ***", c.get(R, headers=desk(**{"X-Device-Key": "screen-bob"})).status_code == 400)
name(m["id"], "Kit", False)
check("a name is stopped, the other is not", c.get(R, headers=desk("Kit")).status_code == 403 and c.get(R, headers=desk("Fern")).status_code == 200)
put(m["id"], on=False)
check("*** the computer off: every name, and the saving ***", c.get(R, headers=desk("Fern")).status_code == 403 and c.get(R, headers=desk(**SCREEN)).status_code >= 400)
c.delete(f"{R}/members/{m['id']}", headers=ANN)
check("taken out: the key stops, and nothing of it is kept", c.get(R, headers=desk("Fern")).status_code == 401 and not appmod._team_links.of("ann", m["id"])["many"])

section("the key taken back")
c.delete(f"{H}/keys/{kid}", headers=ANN)
check("*** gone with its choices ***", c.post(H + "/mcp", json={"id": 1, "method": "ping"}, headers={"Authorization": f"Bearer {ak}"}).status_code == 401
      and links()["connections"] == [] and not appmod._team_links.of("ann", kid)["on"])
again = key(ANN)
check("a new key starts off", len(tools(again)) == 3 and links()["connections"][0]["on"] is False)
os.environ["NIMROD_SITE_OWNERS"] = "somebody"
put(links_id := appmod.store.handoff_keys("ann")[0]["id"], on=True)
appmod._team_links.set("ann", links_id, 0, on=True)
check("*** no longer a site owner: the room closes to their AIs ***", len(tools(again)) == 3 and call(again, "team_read", name="Kit")[1])
check("anything unreadable is off", all(T.entry(x)["on"] is False for x in (None, [], "on", {"on": 1}, {"on": "yes"})))

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
