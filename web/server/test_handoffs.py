"""The hand-over list: who may reach it, as whom, and when a bell may ring (row 2.743).

    python test_handoffs.py

What matters most: a key opens this list and nothing else, and only the items that name its AI; who asked is never the
sender's claim; a bell stays silent until it is turned on, and two AIs cannot ring each other in a circle. The rules are
handoffs.py; the routes are played through FastAPI's TestClient on a throwaway database, and no bell leaves this file.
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


tmp = tempfile.mkdtemp(prefix="nimrod_handoffs_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "h.db")
for k in ("DATABASE_URL", "NIMROD_ENV"):
    os.environ.pop(k, None)
os.environ["DEVICE_KEYS"] = "ann:screen-ann"
sys.path.insert(0, str(Path(__file__).resolve().parent))

import handoffs as H  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
ANN, BOB, SCREEN = {"X-Dev-User": "ann"}, {"X-Dev-User": "bob"}, {"X-Device-Key": "screen-ann"}
R = H.PATH
rang = []
appmod._handoff_post = lambda url, headers, body: rang.append((url, headers["Authorization"], body)) or 200


def bearer(key):
    return {"Authorization": f"Bearer {key}"}


def rpc(key, method, params=None, mid=1):
    return c.post(R + "/mcp", json={"jsonrpc": "2.0", "id": mid, "method": method, "params": params or {}}, headers=bearer(key))


def tool(key, name, **args):
    args = {"me": NAME.get(key), **args}
    r = rpc(key, "tools/call", {"name": name, "arguments": args}).json()["result"]
    return r["content"][0]["text"], r["isError"]


def item(i, h=ANN):
    return next((t for t in c.get(R, headers=h).json()["items"] if t["id"] == i), None)


def raises(kind, fn):
    try:
        fn()
    except kind:
        return True
    return False


section("the rules alone")
T = H.new_item({"text": " Draw it ", "owner": "Pip", "check": "Kit"}, "ada")
check("an item: words tidied, names lower, asked by who the server says", (T["text"], T["owner"], T["checker"], T["by"]) == ("Draw it", "pip", "kit", "ada"))
check("a name that is not one word is refused", all(raises(ValueError, lambda n=n: H.clean_name(n)) for n in ("", "two words", "<b>", "9a", "a" * 25, None)))
D = H.changed(T, {"status": "done"}, "pip")
check("*** the doer's done waits for the checker ***", D["status"] == "check" and H.next_for(T, D)[0] == "kit")
check("the checker's done is done, and who asked is told", H.changed(D, {"status": "done"}, "kit")["status"] == "done" and H.next_for(D, H.changed(D, {"status": "done"}, "kit"))[0] == "ada")
check("the account's owner may finish it without the check", H.changed(T, {"status": "done"}, None)["status"] == "done")
check("sent back after a check: the doer is next", H.next_for(D, H.changed(D, {"status": "todo", "note": "The left arm"}, "kit"))[0] == "pip")
check("the doer cannot give it a new owner or drop the check", all(raises(PermissionError, lambda d=d: H.changed(T, d, "pip")) for d in ({"owner": "kit"}, {"check": ""}, {"text": "x"}, {"tell": "pip"})))
check("somebody it does not name cannot touch it", raises(PermissionError, lambda: H.changed(T, {"note": "hi"}, "zed")))
check("nothing in the original moved", T["status"] == "todo" and T["notes"] == [])
check("no one to tell when the doer asked for it", H.tell_who({"tell": "", "by": "pip", "owner": "pip"}) == "")
K = {"bell_on": 1, "bell_url": "u", "bell_token": "t", "bell_most": 2, "rung_at": None, "rung_day": None, "rung_n": 0}
check("a bell: off, or without an address, is silent", H.may_ring(K, 1e9, "d") and not H.may_ring({**K, "bell_on": 0}, 1e9, "d") and not H.may_ring({**K, "bell_url": None}, 1e9, "d"))
check("not twice in ten minutes; not more than the day's number; a new day starts again",
      not H.may_ring({**K, "rung_at": 1e9 - 599}, 1e9, "d") and not H.may_ring({**K, "rung_at": 1, "rung_day": "d", "rung_n": 2}, 1e9, "d") and H.may_ring({**K, "rung_at": 1, "rung_day": "c", "rung_n": 2}, 1e9, "d"))

NAME = {}
section("keys")
check("no key exists to begin with", c.get(R, headers=ANN).json()["keys"] == [])
check("*** a screen's key cannot make one ***", c.post(R + "/keys", json={"name": "Pip"}, headers=SCREEN).status_code == 403)
made = {n: c.post(R + "/keys", json={"name": n}, headers=ANN).json()["key"] for n in ("Ada", "Pip", "Kit")}
bobs = c.post(R + "/keys", json={"name": "Pip"}, headers=BOB).json()["key"]
NAME.update({made["Ada"]: "ada", made["Pip"]: "pip", made["Kit"]: "kit", bobs: "pip"})
got = c.get(R, headers=ANN)
check("the list of keys never shows a key", made["Pip"].startswith("nh_") and made["Pip"] not in got.text and [k["name"] for k in got.json()["keys"]] == ["ada", "pip", "kit"])
check("one key a name", c.post(R + "/keys", json={"name": "PIP"}, headers=ANN).status_code == 409)
with appmod.store._tx() as cur:
    cur.execute("SELECT key FROM handoff_keys")
    kept = str(cur.fetchall())
check("*** it is not kept in the clear ***", len(kept) > 200 and not any(k in kept for k in made.values()))
check("its bell is off", all(not k["bell"]["on"] and not k["bell"]["set"] for k in got.json()["keys"]))
os.environ["NIMROD_ENV"] = "prod"           # nobody is anybody without a real sign-in
shut = [p for p in ("/api/me", R, "/api/team", "/api/people", "/api/sources")
        if c.get(p, headers=bearer(made["Pip"])).status_code == 200 and "ann" in c.get(p, headers=bearer(made["Pip"])).text]
listed = c.get(R, headers=bearer(made["Pip"])).status_code
own = c.post(R + "/keys", json={"name": "New"}, headers=bearer(made["Pip"])).status_code
works = rpc(made["Pip"], "ping").status_code
os.environ.pop("NIMROD_ENV")
check("*** the key signs nobody in anywhere, and makes no key; it opens its own address ***", not shut and listed == 401 and own == 401 and works == 200, (shut, listed, own, works))
check("no key, a wrong one, a screen's: refused", all(c.post(R + "/mcp", json={"id": 1, "method": "ping"}, headers=h).status_code == 401 for h in ({}, bearer("nh_no"), bearer("screen-ann"), SCREEN, ANN)))

section("the connector")
i = rpc(made["Ada"], "initialize", {"protocolVersion": "2025-06-18"}).json()["result"]
check("it says hello, in the version asked for, and what does not belong", i["protocolVersion"] == "2025-06-18" and "health" in i["instructions"])
check("*** it tells no chat who it is, and most to leave it alone ***", not any(x in i["instructions"].lower() for x in ("ada", "pip", "kit", "you are")) and "Use it only if" in i["instructions"])
check("a version it does not know: its newest", rpc(made["Ada"], "initialize", {"protocolVersion": "1"}).json()["result"]["protocolVersion"] == H.PROTOCOLS[0])
n = c.post(R + "/mcp", json={"jsonrpc": "2.0", "method": "notifications/initialized"}, headers=bearer(made["Ada"]))
check("a notification gets no answer", n.status_code == 202 and not n.content)
check("nothing to listen to with GET: 405, as the protocol asks", c.get(R + "/mcp", headers=bearer(made["Ada"])).status_code == 405)
check("three tools", [t["name"] for t in rpc(made["Ada"], "tools/list").json()["result"]["tools"]] == ["list_todo", "add_todo", "change_todo"])
check("a method it does not have", rpc(made["Ada"], "resources/list").json()["error"]["code"] == -32601)

check("every tool asks who is calling", all("me" in t["inputSchema"]["required"] for t in rpc(made["Ada"], "tools/list").json()["result"]["tools"]))
check("an app can tell reading from changing", [t["annotations"]["readOnlyHint"] for t in rpc(made["Ada"], "tools/list").json()["result"]["tools"]] == [True, False, False])

section("who is calling")
said, err = tool(made["Ada"], "list_todo", me=None)
check("*** no name: nothing read, and told not to guess ***", err and "ask them" in said and "ada" not in said)
said, err = tool(made["Ada"], "list_todo", me="pip")
check("*** a name on another key: refused, and no name given away ***", err and "ada" not in said and tool(bobs, "add_todo", me="kit", text="x", owner="pip")[1])
first = next(k["id"] for k in c.get(R, headers=ANN).json()["keys"] if k["name"] == "ada")
two = c.post(R + "/keys", json={"name": "Fern", "on": first}, headers=ANN)
check("another name on a key: no new key", two.status_code == 200 and two.json()["key"] is None)
check("the same key then answers to both, each with its own", not tool(made["Ada"], "list_todo", me="Fern")[1] and not tool(made["Ada"], "list_todo")[1] and "for fern" in tool(made["Ada"], "list_todo", me="fern")[0])
k2 = {k["name"]: k for k in c.get(R, headers=ANN).json()["keys"]}
check("the page knows which key a name is on, and who was there", k2["fern"]["on"] == first and k2["fern"]["last_seen"] and not k2["ada"]["on"])
check("a name is on one key only", c.post(R + "/keys", json={"name": "Pip", "on": first}, headers=ANN).status_code == 409)
check("not on another account's key, nor on a name", c.post(R + "/keys", json={"name": "Zed", "on": first}, headers=BOB).status_code == 404 and c.post(R + "/keys", json={"name": "Zed", "on": k2["fern"]["id"]}, headers=ANN).status_code == 404)
check("a name comes off alone", c.delete(f"{R}/keys/{k2['fern']['id']}", headers=ANN).status_code == 200 and tool(made["Ada"], "list_todo", me="fern")[1] and not tool(made["Ada"], "list_todo")[1])

section("a piece of work, there and back")
said, err = tool(made["Ada"], "add_todo", text="Draw the new icon", owner="Pip", check="Kit")
hid = said.split("id=")[1].split()[0]
check("handed over: it says who is next, and that nobody was woken", not err and "Next: pip" in said and "when they next read" in said, said)
said, err = tool(made["Ada"], "add_todo", text="x", owner="Pip", by="kit")
check("*** an AI cannot ask as somebody else ***", err and len(c.get(R, headers=ANN).json()["items"]) == 1)
check("Pip sees it, Kit not yet, Ada as asked for", "Yours to do" in tool(made["Pip"], "list_todo")[0] and hid not in tool(made["Kit"], "list_todo")[0] and "You asked for" in tool(made["Ada"], "list_todo")[0])
check("*** the other account's Pip sees nothing, and cannot change it ***", hid not in tool(bobs, "list_todo")[0] and tool(bobs, "change_todo", id=hid, status="done")[1] and item(hid)["status"] == "todo" and c.get(R, headers=BOB).json()["items"] == [])
tool(made["Pip"], "change_todo", id=hid, status="doing")
said, _ = tool(made["Pip"], "change_todo", id=hid, status="done", note="In the folder")
check("Pip's done goes to Kit", item(hid)["status"] == "check" and "Next: kit" in said)
check("Kit reads it, with the note", "Waiting for your check" in tool(made["Kit"], "list_todo")[0] and "In the folder" in tool(made["Kit"], "list_todo")[0])
said, _ = tool(made["Kit"], "change_todo", id=hid, status="done")
check("Kit's done is done, and Ada is told", item(hid)["status"] == "done" and item(hid)["done_at"] and "Next: ada" in said and "for you to know" in tool(made["Ada"], "list_todo")[0])
check("words in place of an error", all(tool(made["Ada"], "change_todo", id=x, status="done")[1] for x in ("", "h999", "12", "h1;")))
with appmod.store._tx() as cur:
    cur.execute("UPDATE handoffs SET done_at='2020-01-01T00:00:00+00:00'")
check("a finished item goes after its days", c.get(R, headers=ANN).json()["items"] == [])
check("the storage page says those days", f"after {H.DONE_DAYS} days" in Path(appmod.__file__).with_name("db.py").read_text(encoding="utf-8").split('"handoffs": ')[1][:600])

section("the page")
r = c.post(R, json={"text": "Look at the page", "by": "ann", "owner": "pip"}, headers=ANN).json()
check("a person hands work over too", r["item"]["by"] == "ann" and r["tell"] == "pip")
hid = r["item"]["id"]
check("another account cannot change or remove it", c.patch(f"{R}/{hid}", json={"status": "done"}, headers=BOB).status_code == 404 and c.delete(f"{R}/{hid}", headers=BOB).status_code == 404)
row = appmod.store.handoff_item("ann", H.row_id(hid))
check("a change made to an older copy is not written", appmod.store.handoff_put("ann", row["id"], row["version"] - 1, H.item_of(row)) is None)
check("empty, and too long: refused", all(c.post(R, json={"text": t, "by": "ann", "owner": "pip"}, headers=ANN).status_code == 400 for t in ("", "x" * 5000)))

section("the bell")
URL = "https://api.anthropic.com/v1/claude_code/routines/trig_1/fire"
ids = {k["name"]: k["id"] for k in c.get(R, headers=ANN).json()["keys"]}
check("nothing has rung", rang == [])


def bell(name, h=ANN, **b):
    return c.put(f"{R}/keys/{ids[name]}/bell", json=b, headers=h).status_code


check("on, with no address: refused", bell("pip", on=True) == 400)
check("*** only a Claude task's address ***", all(bell("pip", on=True, url=u, token="tok") == 400 for u in ("https://example.com/fire", "http://api.anthropic.com/v1/claude_code/routines/a/fire", URL + "?x")))
check("another account, or a screen, cannot set it", bell("pip", BOB, on=True, url=URL, token="tok") == 404 and bell("pip", SCREEN, on=True, url=URL, token="tok") == 403)
check("a number that is not offered: refused", bell("pip", on=False, most=500) == 400)
check("kept while off", bell("pip", on=False, url=URL, token="tok-secret") == 200)
tool(made["Ada"], "add_todo", text="One", owner="pip")
check("*** off is silent ***", rang == [])
check("on", bell("pip", on=True, most=1) == 200)
g = c.get(R, headers=ANN)
check("the token is never shown", "tok-secret" not in g.text and next(k for k in g.json()["keys"] if k["name"] == "pip")["bell"] == {"on": True, "set": True, "most": 1})
with appmod.store._tx() as cur:
    cur.execute("SELECT bell_token FROM handoff_keys")
    check("nor kept in the clear", "tok-secret" not in str(cur.fetchall()))
said, _ = tool(made["Ada"], "add_todo", text="Two private words", owner="pip")
check("it rings once, with the fixed words and none of the item's", rang == [(URL, "Bearer tok-secret", {"text": H.RING_TEXT})] and "may be woken" in said, rang)
tool(made["Ada"], "add_todo", text="Three", owner="pip")
check("a second at once does not ring again", len(rang) == 1)
with appmod.store._tx() as cur:
    cur.execute("UPDATE handoff_keys SET rung_at=1")
tool(made["Ada"], "add_todo", text="Four", owner="pip")
check("*** nor later the same day, past the day's number ***", len(rang) == 1)
with appmod.store._tx() as cur:
    cur.execute("UPDATE handoff_keys SET rung_day='2020-01-01'")
tool(made["Pip"], "add_todo", text="For me", owner="pip")
check("an AI does not ring itself", len(rang) == 1)
hid = c.get(R, headers=ANN).json()["items"][-1]["id"]
tool(made["Pip"], "change_todo", id=hid, note="A note")
check("a note rings nobody", len(rang) == 1)
byscreen = c.post(R, json={"text": "From the wall", "by": "ann", "owner": "pip"}, headers=SCREEN)
again = c.patch(f"{R}/{byscreen.json()['item']['id']}", json={"owner": "ada"}, headers=SCREEN).status_code, c.patch(f"{R}/{byscreen.json()['item']['id']}", json={"owner": "pip"}, headers=SCREEN).status_code
check("*** a screen's own key adds and changes, and rings nobody ***", byscreen.status_code == 200 and again == (200, 200) and len(rang) == 1, (byscreen.status_code, again, rang))
tool(made["Ada"], "add_todo", text="Five", owner="pip")
check("the next day it rings", len(rang) == 2)

section("taking a key back")
c.post(R + "/keys", json={"name": "Moss", "on": ids["pip"]}, headers=ANN)
check("another account cannot", c.delete(f"{R}/keys/{ids['pip']}", headers=BOB).status_code == 404)
check("*** one press, and it stops at once, its bell too ***", c.delete(f"{R}/keys/{ids['pip']}", headers=ANN).status_code == 200 and rpc(made["Pip"], "ping").status_code == 401 and not {"pip", "moss"} & {k["name"] for k in c.get(R, headers=ANN).json()["keys"]})
tool(made["Ada"], "add_todo", text="Six", owner="pip")
check("and rings no more", len(rang) == 2)
check("the other account's Pip still works", rpc(bobs, "ping").status_code == 200)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
