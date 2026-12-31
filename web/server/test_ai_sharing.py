"""Let them use my AI: off by default, the owner's yes, both limits, nothing of the owner's leaking, and what ends it.

    python test_ai_sharing.py

A FAKE SDK client, a throwaway database, invented people. No real key and no network: nothing here can spend anything.
"""
import json
import os
import sys
import tempfile
from types import SimpleNamespace as NS

_TMP = tempfile.mkdtemp()
os.environ["NIMROD_DB"] = os.path.join(_TMP, "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["DEVICE_KEYS"] = "owner:screen-secret-for-share-tests-1,guest:screen-secret-for-share-tests-2"

from cryptography.fernet import Fernet  # noqa: E402

os.environ["NIMROD_AI_KEY_SECRET"] = Fernet.generate_key().decode()

from fastapi.testclient import TestClient  # noqa: E402
import ai_sharing as S  # noqa: E402
import app as appmod  # noqa: E402
import claude_ai as CA  # noqa: E402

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


FAKE_KEY = "sk-ant-api03-FAKEFAKEFAKEaaaaTESTONLY-notreal-AAAA1234"
sent, chats, state = [], [], {"status": "in_progress", "usage": (1500, 6000)}


def item(q):
    return {"question": q, "answers": ["a", "b", "c", "d"], "correct": "a", "difficulty": "easy", "explain": f"{q} is a fact.",
            "source": {"url": "", "ref": "A reference work", "title": "", "note": ""}}


def usage(i, o):
    return NS(input_tokens=i, output_tokens=o, cache_creation_input_tokens=0, cache_read_input_tokens=0)


def results(_bid):
    msg = NS(content=[NS(type="text", text=json.dumps({"items": [item("Q1?"), item("Q2?")]}))], stop_reason="end_turn",
             model="claude-opus-5-5", usage=usage(*state["usage"]))
    return iter([NS(custom_id="x--001", result=NS(type="succeeded", message=msg))])


def say(**kw):
    chats.append(kw)
    if state.get("during"):
        state["during"]()
    return NS(content=[NS(type="text", text="Hello there.")], stop_reason="end_turn", model="claude-haiku-4-5", usage=usage(1000, 200))


def factory(key):
    assert key == FAKE_KEY
    return NS(messages=NS(create=say, batches=NS(create=lambda requests: (sent.append(requests), NS(id=f"msgbatch_{len(sent)}"))[1],
                                                 retrieve=lambda bid: NS(processing_status=state["status"]), results=results)))


appmod._claude._factory = factory
appmod._claude_limit = NS(hit=lambda _u: True)
appmod._asks_limit = NS(hit=lambda _u: True)
c = TestClient(appmod.app)
O, G, X = ({"X-Dev-User": u} for u in ("owner", "guest", "stranger"))
O_SCREEN, G_SCREEN = {"X-Device-Key": "screen-secret-for-share-tests-1"}, {"X-Device-Key": "screen-secret-for-share-tests-2"}


def first(h, name):
    pid = c.get("/api/people", headers=h).json()["people"]
    pid = pid[0]["id"] if pid else c.post("/api/people", json={"name": name}, headers=h).json()["id"]
    c.patch(f"/api/people/{pid}", json={"name": name}, headers=h)
    appmod.store.rename_person(h["X-Dev-User"], pid, name)
    return pid


def connect():
    tok = c.post("/api/connect/invites", json={}, headers=O).json()["token"]
    r = c.post("/api/invites/accept", json={"token": tok}, headers=G)
    assert r.status_code == 200, r.text
    return (next(p for p in c.get("/api/people", headers=O).json()["people"] if p.get("linked")),
            next(p for p in c.get("/api/people", headers=G).json()["people"] if p.get("linked")))


def asks(h):
    return c.get("/api/account/asks", headers=h).json()


def ask(h, text, **kw):
    return c.post("/api/account/asks", json={"text": text, **kw}, headers=h)


TALK = {"messages": [{"role": "system", "content": "s"}, {"role": "user", "content": "hello"}]}


def talk(h):
    return c.post("/api/ai/claude/chat", json=TALK, headers=h)


first(O, "Pat"), first(G, "Jamie")
assert c.put("/api/ai/claude/key", json={"key": FAKE_KEY}, headers=O).status_code == 200
g_card, o_card = connect()
AI = f"/api/people/{g_card['id']}/ai"

section("*** off until the owner turns it on ***")
v = c.get(AI, headers=O).json()
check("connecting shares nothing: both switches are off, with the limits they would have", v["asks"] is False and v["chat"] is False
      and v["asks_cap_usd"] == 1.0 and v["chat_cap_usd"] == 0.25 and v["name"] == "Jamie", v)
check("the card says off", g_card["ai_shared"] is False)
r = ask(G, "Rivers").json()
check("a request stays on the login that asked", "via_name" not in r and asks(O)["asks"] == [] and len(asks(G)["asks"]) == 1, r)
check("and Claude does not answer them", talk(G).status_code == 404 and "shared" not in c.get("/api/ai/claude", headers=G).json() and not chats)

section("who may change it")
check("a screen may not see or change it", c.get(AI, headers=O_SCREEN).status_code == 403
      and c.put(AI, json={"asks": True}, headers=O_SCREEN).status_code == 403)
check("a stranger gets nothing, and neither does the one it would be shared with", c.put(AI, json={"asks": True}, headers=X).status_code == 404
      and c.put(AI, json={"asks": True}, headers=G).status_code == 404)
r = c.put(f"/api/people/{o_card['id']}/ai", json={"asks": True, "chat": True}, headers=G)
check("the other login switching ITS OWN on gives it nothing of the owner's", r.status_code == 200 and r.json()["key_set"] is False
      and talk(G).status_code == 404)
check("a slip of the finger is not a limit", c.put(AI, json={"asks_cap_usd": 500}, headers=O).status_code == 400
      and c.put(AI, json={"chat_cap_usd": -1}, headers=O).status_code == 400 and c.get(AI, headers=O).json()["asks"] is False)

section("*** asking: the owner's yes, then both have it ***")
v = c.put(AI, json={"asks": True}, headers=O).json()
check("on, and only that switch", v["asks"] is True and v["chat"] is False)
check("the card says on", next(p for p in c.get("/api/people", headers=O).json()["people"] if p.get("linked"))["ai_shared"] is True)
check("the one asking is told whose AI it is", asks(G)["shared_by"] == "Pat" and asks(O)["shared_by"] == "")
c.put("/api/account/asks/settings", json={"approve": False, "making": True}, headers=O)
r = ask(G_SCREEN, "A Tale", kind="book", author="Somebody").json()
check("a screen of theirs may ask, and the answer names who it went to, never an account", r["via_name"] == "Pat" and r["status"] == "waiting"
      and "owner" not in json.dumps(r) and "link" not in r, r)
i = r["id"]
mine = asks(O)["asks"][0]
check("*** it waits for a yes even when the owner's own are made without asking ***", mine["status"] == "waiting" and mine["guest_name"] == "Jamie"
      and mine["guest"] is True and sent == [], mine)
check("asked twice is one request", ask(G, "a tale", kind="book").json().get("already") is True and len(asks(O)["asks"]) == 1)
check("*** the asking login cannot say yes to its own ***", c.post(f"/api/account/asks/{i}/yes", headers=G).status_code == 400 and sent == [])
c.put("/api/account/asks/settings", json={"approve": False, "making": True}, headers=G)
c.post("/api/account/asks/refresh", headers=G)
check("...not by turning its own settings on either", sent == [] and asks(O)["asks"][0]["status"] == "waiting")
c.post(f"/api/account/asks/{i}/yes", headers=O)
theirs = next(a for a in asks(G)["asks"] if a["id"] == i)
check("the owner's yes sends it, once, and the other list follows", len(sent) == 1 and theirs["status"] == "making" and theirs["via_name"] == "Pat", theirs)
state["status"] = "ended"
c.post("/api/account/asks/refresh", headers=G)
theirs = next(a for a in asks(G)["asks"] if a["id"] == i)
check("the one who asked can bring it in", theirs["status"] == "made" and theirs["count"] == 2, theirs)
url = f"/api/account/asks/{i}/pack"
check("both logins have the pack; a stranger does not", c.get(url, headers=O).status_code == 200 and c.get(url, headers=G).status_code == 200
      and c.get(url, headers=X).status_code == 404 and any(p["url"] == url for p in c.get("/api/packs/unreviewed", headers=G).json()["packs"]))
cost = (1500 * 4 + 6000 * 20) / 1e6 / 2
check("*** it cost the owner, and the other login is told no price ***", abs(asks(O)["spent_month_usd"] - cost) < 1e-3
      and asks(G)["spent_month_usd"] == 0 and "usd" not in theirs, theirs)
# Without the ids and times: chance can put a key's last four characters in one of those.
sent_them = [asks(G), c.get("/api/ai/claude", headers=G).json()]
for a in sent_them[0]["asks"]:
    for k in ("id", "at", "made_at"):
        a.pop(k, None)
low = json.dumps(sent_them)
told = [w for w in (FAKE_KEY[-4:], '"owner"', "msgbatch") if w in low]
check("nothing of the owner's key or account is in what the other login is sent", not told, told)

section("a check by the owner counts on the other login")
used = lambda who: appmod.store.account_usage(who)["tables"].get("events", {}).get("rows", 0)  # noqa: E731
o_rows, g_rows = used("owner"), used("guest")
rev = {"kind": "pass", "data": {"key": "c-abc123", "pack": f"review:asked-{i}", "question": "Q1?", "answer": "a"}}
r = c.post("/api/account/reviews", json=rev, headers=O)
got = json.dumps(c.get("/api/account/reviews", headers=G).json())
check("a question passed by the owner is passed there too, with the owner's name", r.status_code == 200 and "c-abc123" in got and '"Pat"' in got, r.text[:200] + got[:300])
check("*** both copies count against the login that wrote them, none against the other (quota.py rule 2) ***",
      (used("owner") - o_rows, used("guest") - g_rows) == (2, 0), (used("owner") - o_rows, used("guest") - g_rows))
check("...and the owner's account id is not sent with it", '"owner"' not in got, got[:400])
c.post("/api/account/reviews", json={"kind": "pass", "data": {**rev["data"], "key": "c-def456", "pack": "review:other"}}, headers=O)
check("any other review stays the owner's own", "c-def456" not in json.dumps(c.get("/api/account/reviews", headers=G).json()))

section("the limits")
c.put(AI, json={"asks_cap_usd": 0.1}, headers=O)
state["status"] = "in_progress"
j = ask(G, "Bridges").json()["id"]
c.post(f"/api/account/asks/{j}/yes", headers=O)
mine = next(a for a in asks(O)["asks"] if a["id"] == j)
theirs = next(a for a in asks(G)["asks"] if a["id"] == j)
check("*** past their own limit nothing is sent; the owner is told why, the other login only that it waits ***", len(sent) == 1
      and "limit you set for them" in mine["why"] and theirs["status"] == "approved" and "why" not in theirs, (mine, theirs))
c.put(AI, json={"asks_cap_usd": 50}, headers=O)
c.put("/api/account/asks/settings", json={"monthly_cap_usd": 0.1}, headers=O)
c.post("/api/account/asks/refresh", headers=O)
check("the owner's own month still holds", len(sent) == 1 and "This month's limit" in next(a for a in asks(O)["asks"] if a["id"] == j)["why"])
c.put("/api/account/asks/settings", json={"monthly_cap_usd": 20, "making": False}, headers=O)
c.post("/api/account/asks/refresh", headers=O)
check("and so does the owner's writing being off", len(sent) == 1)
for n in range(12):
    last = ask(G, f"Thing {n}")
check("one login cannot fill the owner's list", last.status_code == 400 and ask(O, "Mine").status_code == 200)
le = ask(G, "How bread rises", kind="lesson").json()
check("a lesson stays on the login that asked: it costs nothing", "via_name" not in le)

section("talking with Claude is a switch of its own")
check("asking alone does not open it", talk(G).status_code == 404 and not chats)
c.put(AI, json={"chat": True}, headers=O)
st = c.get("/api/ai/claude", headers=G).json()
check("the status says whose, not that a key is set here", st["shared"] == {"by": "Pat", "chat_model": "claude-haiku-4-5"} and st["key_set"] is False, st)
r = talk(G)
one = (1000 * 1 + 200 * 5) / 1e6
check("an answer comes back, counted against their own limit", r.status_code == 200 and r.json()["ok"] and r.json()["daily_cap_usd"] == 0.25
      and abs(r.json()["spent_today_usd"] - one) < 1e-3, r.text[:300])
check("it counts toward the owner's day", c.get("/api/ai/claude", headers=O).json()["today"]["requests"] >= 1
      and abs(c.get(AI, headers=O).json()["chat_today_usd"] - one) < 1e-6)
c.put(AI, json={"chat_cap_usd": 0.001}, headers=O)
n = len(chats)
r = talk(G)
check("*** past their limit it stops, before anything is sent, with no figures of the owner's ***", r.status_code == 429 and len(chats) == n
      and "$" not in r.text and "Pat" in r.text, r.text)
c.put(AI, json={"chat_cap_usd": 0.25}, headers=O)


def at_once(h):
    """A message, and another sent while the first is still being answered. Both answers, the first one's first."""
    got = []

    def second():
        state["during"] = None                # the second sets off no third
        got.append(talk(h))
    state["during"] = second
    one_ = talk(h)
    state["during"] = None
    return one_, got[0]


section("*** two at the same moment cannot together pass a limit ***")
kw, _allowed, chars = CA.build_request(TALK, model="claude-haiku-4-5")
ROOM = CA.worst_case_usd("claude-haiku-4-5", chars, kw["max_tokens"]) * 1.5            # for one message, not two
a, b = at_once(G)
check("both are answered when both fit", (a.status_code, b.status_code) == (200, 200), b.text)
appmod._shares._change("owner", "guest", lambda e: e.update(day_usd=0.25 - ROOM))
n = len(chats)
a, b = at_once(G)
check("*** the limit set for the other login: the second is not sent ***", (a.status_code, b.status_code, len(chats) - n) == (200, 429, 1), b.text)
check("and what was spent is inside it", c.get(AI, headers=O).json()["chat_today_usd"] <= 0.25)
appmod._shares._change("owner", "guest", lambda e: e.update(day_usd=0.0))
cap = c.get("/api/ai/claude", headers=O).json()["daily_cap_usd"]
appmod._claude._bump_usage("owner", lambda d: {**d, "usd": cap - ROOM})
n = len(chats)
a, b = at_once(O)
check("*** the owner's own day: the same ***", (a.status_code, b.status_code, len(chats) - n) == (200, 429, 1), b.text)
appmod._claude._bump_usage("owner", lambda d: {**d, "usd": cap - ROOM})
a, b = at_once(G)
check("...and when the other login's two would pass it", (a.status_code, b.status_code) == (200, 429) and "$" not in b.text, b.text)
appmod._claude._bump_usage("owner", lambda d: {**d, "usd": 0.01})
state["during"] = lambda: 1 / 0
try:
    talk(G)
except ZeroDivisionError:
    pass
state["during"] = None
check("nothing stays held after an answer, or after one that failed", appmod._claude._held == {} and talk(G).status_code == 200, appmod._claude._held)

section("*** what ends it ***")
c.put(AI, json={"asks": False}, headers=O)
check("switched off: a yes to what was waiting is refused, and the other list says it ended",
      c.post(f"/api/account/asks/{next(a['id'] for a in asks(O)['asks'] if a['status'] == 'waiting' and a.get('guest'))}/yes", headers=O).status_code == 400
      and asks(G)["shared_by"] == "" and any(a["status"] == "ended" for a in asks(G)["asks"]))
c.put("/api/account/asks/settings", json={"making": True}, headers=O)
c.post("/api/account/asks/refresh", headers=O)
bridges = lambda: sum("Bridges" in json.dumps(r) for r in sent)  # noqa: E731  (the owner's own waiting one goes now, rightly)
check("and one already said yes to is not sent", bridges() == 0)
c.put(AI, json={"asks": True}, headers=O)
c.post("/api/account/asks/refresh", headers=O)
check("on again: it is", bridges() == 1)
assert c.delete(f"/api/people/{g_card['id']}/link", headers=O).status_code == 200
state["status"] = "ended"
c.post("/api/account/asks/refresh", headers=O)
c.post("/api/account/asks/refresh", headers=G)
check("*** Stop sharing: no more answers, no more asking, and one still being written is not handed over ***", talk(G).status_code == 404
      and asks(G)["shared_by"] == "" and c.get(f"/api/account/asks/{j}/pack", headers=O).status_code == 200
      and c.get(f"/api/account/asks/{j}/pack", headers=G).status_code == 404
      and next(a for a in asks(G)["asks"] if a["id"] == j)["status"] == "ended")
check("what was made before stays with them", c.get(url, headers=G).status_code == 200)
g_card, o_card = connect()
v = c.get(f"/api/people/{g_card['id']}/ai", headers=O).json()
check("*** connecting again does not bring it back ***", v["asks"] is False and v["chat"] is False and talk(G).status_code == 404 and asks(G)["shared_by"] == "", v)
c.put(f"/api/people/{g_card['id']}/ai", json={"chat_cap_usd": 0.5}, headers=O)
v = c.get(f"/api/people/{g_card['id']}/ai", headers=O).json()
check("...not by changing a limit either", v["asks"] is False and v["chat"] is False and v["chat_cap_usd"] == 0.5, v)

section("a login with its own key uses its own")
c.put(f"/api/people/{g_card['id']}/ai", json={"asks": True, "chat": True}, headers=O)
c.put("/api/ai/claude/key", json={"key": FAKE_KEY}, headers=G)
before = c.get("/api/ai/claude", headers=O).json()["today"]["requests"]
r = talk(G)
check("their own key answers, and pays", r.status_code == 200 and c.get("/api/ai/claude", headers=O).json()["today"]["requests"] == before
      and "via_name" not in ask(G, "Castles").json())
check("a damaged row reads as off", S.clean_entry({"asks": "yes", "chat": 1, "asks_cap_usd": "x"})["asks"] is False and S.clean_entry(None)["chat"] is False)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
