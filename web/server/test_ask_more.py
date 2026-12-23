"""Ask for more: the queue, the yes, the limits, the making and what comes back - then the routes. A FAKE SDK client.

    python test_ask_more.py

No real key and no network: nothing here can spend anything.
"""
import json
import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace as NS

_TMP = tempfile.mkdtemp()
os.environ["NIMROD_DB"] = os.path.join(_TMP, "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ["DEVICE_KEYS"] = "acct-a:screen-secret-for-ask-tests-only"

from cryptography.fernet import Fernet  # noqa: E402

os.environ["NIMROD_AI_KEY_SECRET"] = Fernet.generate_key().decode()

import ask_more as A  # noqa: E402
import claude_ai as C  # noqa: E402
import claude_questions as Q  # noqa: E402
import pack_reviews  # noqa: E402
from db import SQLiteStore  # noqa: E402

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


def raises(fn, exc):
    try:
        fn()
        return False
    except exc:
        return True


FAKE_KEY = "sk-ant-api03-FAKEFAKEFAKEaaaaTESTONLY-notreal-AAAA1234"
sent, state = [], {"status": "in_progress", "items": None}


def item(q, src="A reference work"):
    return {"question": q, "answers": ["a", "b", "c", "d"], "correct": "a", "difficulty": "easy", "explain": f"{q} is a fact.",
            "source": {"url": "", "ref": src, "title": "", "note": ""}}


def results(_bid):
    body = json.dumps({"items": state["items"] if state["items"] is not None else [item("Q1?"), item("Q2?"), item("Q3?", "")]})
    msg = NS(content=[NS(type="text", text=body)], stop_reason="end_turn", model="claude-opus-5-5",
             usage=NS(input_tokens=1500, output_tokens=6000, cache_creation_input_tokens=0, cache_read_input_tokens=0))
    return iter([NS(custom_id="x--001", result=NS(type="succeeded", message=msg))])


def factory(_key):
    return NS(messages=NS(batches=NS(create=lambda requests: (sent.append(requests), NS(id=f"msgbatch_{len(sent)}"))[1],
                                     retrieve=lambda bid: NS(processing_status=state["status"]), results=results)))


clock = {"t": datetime(2026, 12, 22, 12, tzinfo=timezone.utc)}
store = SQLiteStore(os.path.join(_TMP, "unit.db"))
claude = C.ClaudeAccounts(store, keybox=C.KeyBox([Fernet.generate_key()]), client_factory=factory, now=lambda: clock["t"])
asks = A.AskMore(store, claude, now=lambda: clock["t"])
one = lambda acct, i: next(a for a in asks.status(acct)["asks"] if a["id"] == i)  # noqa: E731

section("asking")
a = asks.add("u", {"kind": "book", "text": "  A  Tale ", "author": "Somebody", "from": "trivia"}, by="Pat")
check("a request waits, tidied, with who asked and where", a["status"] == "waiting" and a["text"] == "A Tale" and a["by"] == "Pat"
      and a["from"] == "trivia", a)
check("the same request again is not a second one", asks.add("u", {"kind": "book", "text": "a tale"}, by="Sam").get("already") is True
      and len(asks.status("u")["asks"]) == 1)
check("nothing typed, or a page of text, is refused in words", raises(lambda: asks.add("u", {"text": " "}, by="x"), A.Bad)
      and raises(lambda: asks.add("u", {"text": "x" * 500}, by="x"), A.Bad))
check("an odd kind is a topic; an odd 'from' is dropped", asks.add("u", {"kind": "zzz", "text": "Trains", "from": "<b>"}, by="x")
      .items() >= {"kind": "topic"}.items() and "from" not in asks.status("u")["asks"][0])

section("*** nothing is spent until making is on AND somebody said yes ***")
s = asks.status("u")
check("defaults: a yes is needed, making is off, two dollars a month", s["settings"] == {"approve": True, "making": False, "monthly_cap_usd": 2.0}, s)
claude.set_key("u", FAKE_KEY)
asks.answer("u", a["id"], "yes")
asks.refresh("u")
check("yes with making off: it waits, approved, and nothing is sent", one("u", a["id"])["status"] == "approved" and sent == [])
asks.set_settings("u", {"making": True})
check("turning making on sends nothing by itself to the ones nobody said yes to", sent == [])
asks.refresh("u")
check("then the approved one is sent, once, and the waiting one is not", len(sent) == 1 and one("u", a["id"])["status"] == "making"
      and asks.status("u")["asks"][0]["status"] == "waiting", asks.status("u"))
asks.refresh("u")
check("...and never twice", len(sent) == 1)
words = sent[0][0]["params"]["messages"][0]["content"]
check("the book, its author, and the rules for a book are in the request", "“A Tale” by Somebody" in words and "Do not quote" in words
      and "how it ends" in words and "by itself" in words, words)
check("20 questions, in two requests, under the known worst case", len(sent[0]) == 2 and Q.worst_case(sent[0]) <= s["worst_usd"] + 0.01
      and s["worst_usd"] < 0.40, (Q.worst_case(sent[0]), s["worst_usd"]))

section("what comes back")
state["status"] = "ended"
clock["t"] += timedelta(minutes=5)
asks.refresh("u")
m = one("u", a["id"])
real = (1500 * 4 + 6000 * 20) / 1e6 / 2
check("made: the good questions kept, the one with no source dropped", m["status"] == "made" and m["count"] == 2, m)
check("what it cost counts toward the month AND the day's limit", abs(asks.status("u")["spent_month_usd"] - real) < 1e-3
      and abs(claude.spent_today("u") - real) < 1e-6, (asks.status("u")["spent_month_usd"], real))
pack = asks.pack("u", a["id"])
check("the pack is a draft: AI-written, unreviewed, and says so in its name", pack["review"]["status"] == "unreviewed" and pack["ai_written"]
      and "not yet reviewed" in pack["name"])
row = asks.listing("u")[0]
check("listed for review by playing, under an id the review log takes", pack_reviews.PACK_ID_RE.match(row["id"]) and row["count"] == 2, row)
check("another login sees none of it", asks.listing("v") == [] and asks.pack("v", a["id"]) is None and asks.status("v")["asks"] == [])
asks.refresh("u")
check("collected once: opening the page again costs nothing", abs(claude.spent_today("u") - real) < 1e-6)

section("the limits")
asks.set_settings("u", {"monthly_cap_usd": 0.10})
t = asks.add("u", {"text": "Rivers"}, by="x")
asks.answer("u", t["id"], "yes")
check("no room this month: not sent, still approved, and it says why", len(sent) == 1 and one("u", t["id"])["status"] == "approved"
      and "This month" in one("u", t["id"])["why"], one("u", t["id"]))
clock["t"] = datetime(2027, 1, 2, tzinfo=timezone.utc)
asks.set_settings("u", {"monthly_cap_usd": 0.5})
asks.refresh("u")
check("a new month has room again, and it goes", len(sent) == 2 and one("u", t["id"])["status"] == "making")
state["status"] = "in_progress"
t2 = asks.add("u", {"text": "Bridges"}, by="x")
asks.answer("u", t2["id"], "yes")
check("one still being written holds its worst case, so two cannot go over together", len(sent) == 2 and "This month" in one("u", t2["id"])["why"])
asks.set_settings("u", {"monthly_cap_usd": 5})
claude.set_settings("u", {"daily_cap_usd": 0.1})
asks.refresh("u")
check("the Claude page's own daily limit holds as well", len(sent) == 2 and "Today" in one("u", t2["id"])["why"], one("u", t2["id"]))
check("a slip of the finger is not a limit", raises(lambda: asks.set_settings("u", {"monthly_cap_usd": 500}), A.Bad))
claude.set_settings("u", {"daily_cap_usd": 1})

section("the rest of the ways it can go")
n = asks.add("u", {"text": "Snakes"}, by="x")
asks.answer("u", n["id"], "no")
check("no is no, and can be changed to yes", one("u", n["id"])["status"] == "no" and asks.answer("u", n["id"], "yes") and one("u", n["id"])["status"] != "no")
le = asks.add("u", {"kind": "lesson", "text": "How bread rises"}, by="x")
before = len(sent)
asks.answer("u", le["id"], "yes")
asks.refresh("u")
check("a lesson is never sent to be written here: it waits to be made by hand, then is done", one("u", le["id"])["status"] == "byhand"
      and all("bread" not in json.dumps(r) for r in sent[before:]) and asks.answer("u", le["id"], "done")["status"] == "done")
state.update(status="ended", items=[])
clock["t"] += timedelta(minutes=10)
asks.refresh("u")
check("nothing usable came back: said, and what it cost still counts", one("u", t["id"])["status"] == "failed" and asks.status("u")["spent_month_usd"] > 0)
asks.set_settings("u", {"approve": False})
state["status"] = "in_progress"
q = asks.add("u", {"text": "Lakes"}, by="x")
check("with the yes turned off, a request goes straight to be written", one("u", q["id"])["status"] == "making", one("u", q["id"]))
nokey = asks.add("w", {"text": "Lakes"}, by="x")
asks.set_settings("w", {"making": True})
asks.answer("w", nokey["id"], "yes")
check("no key on the login: it waits and says so", "not set up" in one("w", nokey["id"])["why"])
sid = nokey["id"]
asks._change("w", lambda d: asks._find(d, sid).update(status="making", sent_at=clock["t"].isoformat(), held_usd=0.3))
asks.refresh("w")
check("sent, and no answer yet: left alone", one("w", sid)["status"] == "making")
clock["t"] += timedelta(minutes=11)
asks.refresh("w")
check("the server stopped while sending: not sent again by itself, it asks", one("w", sid)["status"] == "failed" and "may or may not" in one("w", sid)["why"])
for i in range(A.WAITING_MAX):
    asks.add("x", {"text": f"Thing {i}"}, by="x")
check("a list nobody has answered fills up and says so", raises(lambda: asks.add("x", {"text": "One more"}, by="x"), A.Bad))

section("the routes")
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
H, OTHER, SCREEN = {"X-Dev-User": "acct-a"}, {"X-Dev-User": "acct-b"}, {"X-Device-Key": "screen-secret-for-ask-tests-only"}
r = c.post("/api/account/asks", json={"kind": "book", "text": "Little Things", "from": "didyouknow"}, headers=SCREEN)
check("a screen may ask", r.status_code == 200 and r.json()["by"] == "a screen" and r.json()["status"] == "waiting", r.text[:200])
i = r.json()["id"]
check("*** a screen may not say yes, or change what may be spent ***",
      c.post(f"/api/account/asks/{i}/yes", headers=SCREEN).status_code == 403
      and c.put("/api/account/asks/settings", json={"making": True}, headers=SCREEN).status_code == 403
      and c.post("/api/account/asks/refresh", headers=SCREEN).status_code == 403
      and c.get("/api/account/asks", headers=SCREEN).json()["can_answer"] is False)
check("another login cannot see or answer it", c.get("/api/account/asks", headers=OTHER).json()["asks"] == []
      and c.post(f"/api/account/asks/{i}/yes", headers=OTHER).status_code == 404)
r = c.post(f"/api/account/asks/{i}/yes", headers=H)
check("the owner's yes works, and with making off nothing is sent", r.status_code == 200 and r.json()["status"] == "approved", r.text[:200])
check("answering twice is refused in words", c.post(f"/api/account/asks/{i}/yes", headers=H).status_code == 400)
who = c.post("/api/people", json={"name": "Robin"}, headers=H).json()
r = c.post("/api/account/asks", json={"text": "Owls", "person": who["id"], "by": "forged"}, headers=SCREEN)
check("who asked is the server's name for them", r.json()["by"] == "Robin", r.text[:200])
check("nothing typed is a 400 in words", c.post("/api/account/asks", json={"text": ""}, headers=H).status_code == 400)
appmod._asks._put_pack("acct-a", i, pack)
appmod._asks._change("acct-a", lambda d: appmod._asks._find(d, i).update(status="made", count=2))
packs = c.get("/api/packs/unreviewed", headers=H).json()["packs"]
check("a made pack is first in the review list and can be fetched by its login only", packs[0]["url"] == f"/api/account/asks/{i}/pack"
      and c.get(packs[0]["url"], headers=H).json()["schema"] == "nimrod.pack.v1" and c.get(packs[0]["url"], headers=OTHER).status_code == 404)
check("no key or batch id is in what the page is sent", "batch" not in json.dumps(c.get("/api/account/asks", headers=H).json()))

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
