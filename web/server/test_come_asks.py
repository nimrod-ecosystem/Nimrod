""""Come here when you have a minute", to somebody with their own login (row 2.831): the rules, and the routes.

    python test_come_asks.py

What matters most: nobody is asked from another login until their own login says yes; a parent or guardian looks after it only
after that yes, and then the person cannot switch it off; the answer comes back; and nothing a page writes travels, only the one
sentence or one of its answers. Played through FastAPI's TestClient on a throwaway database, with made-up people.
"""
import json
import os
import re
import tempfile
from pathlib import Path

os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_come_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
import come_asks as C  # noqa: E402
import webpush  # noqa: E402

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


JS = (Path(__file__).resolve().parent.parent / "client" / "notify.js").read_text(encoding="utf-8")
row = re.search(r"id: 'come-here'.*?words: '([^']+)',\s*answers: Object\.freeze\(\[(.*?)\]\)", JS, re.S)
section("the same words as the page")
check("the sentence and its answers are notify.js's own", row[1] == C.WORDS and tuple(re.findall(r"'([^']+)'", row[2])) == C.ANSWERS, str(row.groups()))

c = TestClient(appmod.app)


def req(method, u, path, body=None):
    return c.request(method, path, json=body, headers={"X-Dev-User": u})


ALEX, SKY, STR = "acct-alex", "acct-sky", "acct-stranger"
me = {}
for u, n in ((ALEX, "Alex"), (SKY, "Sky"), (STR, "Stranger")):
    me[u] = req("GET", u, "/api/people").json()["people"][0]["id"]
    req("PATCH", u, f"/api/people/{me[u]}", {"name": n})
robin = req("POST", ALEX, "/api/people", {"name": "Robin"}).json()["id"]
tok = req("POST", ALEX, "/api/connect/invites", {}).json()["token"]
assert req("POST", SKY, "/api/invites/accept", {"token": tok}).status_code == 200


def card(u, name):
    return next((p for p in req("GET", u, "/api/people").json()["people"] if p["name"] == name), None)


sky_card, alex_card = card(ALEX, "Sky")["id"], card(SKY, "Alex")["id"]


def ask(u=ALEX, to=None, kind="come-here", person=None, **more):
    return req("POST", u, f"/api/people/{to or sky_card}/events/notify",
               {"kind": kind, "data": {"from": person or me[u], "fromName": "words of my own", "words": "words of my own", **more}})


def box(u, person=None):
    return req("GET", u, f"/api/people/{person or me[u]}/events/notify").json()["events"]


section("*** off until their own login says yes ***")
v = card(ALEX, "Sky")
check("both sides start off", v["come_mine"] == v["come_theirs"] == {"on": False, "asked": False, "kept": False}, str(v))
r = ask()
check("*** asking is refused in words, and nothing arrives ***", r.status_code == 403 and r.json()["detail"] == C.OFF and box(SKY) == [], r.text)
check("*** Alex cannot turn on Sky's switch: it is Alex's own that changes ***",
      req("PUT", ALEX, f"/api/people/{sky_card}/come-asks", {"on": True}).json()["mine"]["on"] and ask().status_code == 403)
req("PUT", ALEX, f"/api/people/{sky_card}/come-asks", {"on": False})
check("*** nor switch it by naming Sky's own card, and a stranger finds nothing ***",
      req("PUT", ALEX, f"/api/people/{alex_card}/come-asks", {"on": True}).status_code == 404
      and req("PUT", STR, f"/api/people/{alex_card}/come-asks", {"on": True}).status_code == 404 and ask(STR).status_code == 404)

section("Sky turns it on")
on = req("PUT", SKY, f"/api/people/{alex_card}/come-asks", {"on": True})
check("Sky's side says on, and Alex's says Sky may be asked", on.json()["mine"] == {"on": True, "asked": False, "kept": False}
      and card(ALEX, "Sky")["come_theirs"]["on"] is True and card(SKY, "Alex")["come_theirs"]["on"] is False)
r = ask()
got = box(SKY)
check("*** it is in Sky's own mailbox, from the card Sky has for Alex ***", r.status_code == 200 and len(got) == 1
      and got[0]["data"]["from"] == alex_card and got[0]["data"]["fromName"] == "Alex" and got[0]["data"]["login"] == "other", str(got))
check("*** none of the page's own words travel, and no login's name does ***", got[0]["data"]["words"] == C.WORDS and "my own" not in json.dumps(got)
      and ALEX not in json.dumps(got) and "always" not in got[0]["data"] and SKY not in r.text)
check("asked by somebody Sky has no card for: named as the login's own person, so an answer has somewhere to go",
      ask(person=robin).status_code == 200 and box(SKY)[-1]["data"]["from"] == alex_card and box(SKY)[-1]["data"]["fromName"] == "Alex")
check("*** only that one kind: an emergency does not travel ***", ask(kind="emergency").status_code == 200 and len(box(SKY)) == 2)

section("*** nobody is asked in somebody else's name ***")
# Pat is connected with Sky and with Alex, so Sky knows all three, and Alex has a card for Pat.
PAT = "acct-pat"
me[PAT] = req("GET", PAT, "/api/people").json()["people"][0]["id"]
req("PATCH", PAT, f"/api/people/{me[PAT]}", {"name": "Pat"})
for u in (SKY, ALEX):
    t = req("POST", u, "/api/connect/invites", {}).json()["token"]
    assert req("POST", PAT, "/api/invites/accept", {"token": t}).status_code == 200
pat_card = card(ALEX, "Pat")["id"]
assert card(SKY, "Pat")
for how, who in (("Pat's own id", me[PAT]), ("Alex's own card for Pat", pat_card), ("Sky's own id", me[SKY]), ("an id nobody has", "nobody-here")):
    r = ask(person=who)
    d = box(SKY)[-1]["data"]
    check(f"*** sent by Alex with {how} on it: Sky still sees Alex ***", r.status_code == 200 and d["fromName"] == "Alex" and d["from"] == alex_card, str(d))
appmod._come_limit._hits.clear()

section("the answer comes back")


def answer(text, re_id, to=None):
    return req("POST", SKY, f"/api/people/{to or alex_card}/events/notify",
               {"kind": "reply", "data": {"re": re_id, "reKind": "come-here", "answer": text, "from": me[SKY], "fromName": "Sky"}})


r = answer("On my way", got[0]["id"])
back = box(ALEX)
check("*** in Alex's mailbox, from Sky's card, though Alex never turned anything on ***", r.status_code == 200 and len(back) == 1
      and back[0]["kind"] == "reply" and back[0]["data"]["answer"] == "On my way" and back[0]["data"]["fromName"] == "Sky"
      and back[0]["data"]["from"] == sky_card, str(back))
for who in (me[PAT], card(SKY, "Pat")["id"]):
    req("POST", SKY, f"/api/people/{alex_card}/events/notify", {"kind": "reply", "data": {"re": got[0]["id"], "reKind": "come-here", "answer": "On my way", "from": who}})
check("*** nor is an answer sent in Pat's name ***", all(e["data"]["fromName"] == "Sky" for e in box(ALEX)) and len(box(ALEX)) == 1, str(box(ALEX)))
check("*** anything but one of the answers is refused ***", answer("rude words", got[0]["id"]).status_code == 400 and len(box(ALEX)) == 1)
check("*** an answer to nothing goes nowhere ***", answer("On my way", 999999).status_code == 200 and len(box(ALEX)) == 1)

section("*** a parent or guardian ***")
keep = lambda u, who, **b: req("PUT", u, f"/api/people/{who}/come-keep", b)  # noqa: E731
check("Sky cannot say yes to what nobody asked", keep(SKY, alex_card, answer=True).status_code == 409)
check("Alex asks", keep(ALEX, sky_card, ask=True).status_code == 200 and card(SKY, "Alex")["come_mine"]["asked"] is True
      and card(ALEX, "Sky")["come_theirs"] == {"on": True, "asked": True, "kept": False})
check("*** asking binds nobody: Sky can still turn it off ***", req("PUT", SKY, f"/api/people/{alex_card}/come-asks", {"on": False}).status_code == 200
      and ask().status_code == 403)
check("Sky says no: nothing changes, and the question is gone", keep(SKY, alex_card, answer=False).status_code == 200
      and card(SKY, "Alex")["come_mine"] == {"on": False, "asked": False, "kept": False})
keep(ALEX, sky_card, ask=True)
check("Sky says yes: on, and looked after", keep(SKY, alex_card, answer=True).json()["mine"] == {"on": True, "asked": False, "kept": True}
      and card(ALEX, "Sky")["come_theirs"]["kept"] is True)
no = req("PUT", SKY, f"/api/people/{alex_card}/come-asks", {"on": False})
check("*** now Sky cannot turn it off, and is told who can ***", no.status_code == 409 and no.json()["detail"] == C.KEPT_SAYS and ask().status_code == 200)
check("...and the notice is marked to show whatever else is on", box(SKY)[-1]["data"]["always"] is True)
keep(SKY, alex_card, ask=False)
check("*** Sky cannot end it from Sky's side ***", card(SKY, "Alex")["come_mine"]["kept"] is True)
check("Alex asks again: nothing to ask", keep(ALEX, sky_card, ask=True).status_code == 200 and card(SKY, "Alex")["come_mine"]["asked"] is False)
keep(ALEX, sky_card, ask=False)
check("*** Alex ends it: still on, and Sky's own to turn off again ***", card(SKY, "Alex")["come_mine"] == {"on": True, "asked": False, "kept": False}
      and req("PUT", SKY, f"/api/people/{alex_card}/come-asks", {"on": False}).status_code == 200 and ask().status_code == 403)

section("a stuck button, and the end of a connection")
req("PUT", SKY, f"/api/people/{alex_card}/come-asks", {"on": True})
codes = [ask().status_code for _ in range(C.LIMIT + 1)]
check("too many in a while are stopped, in words", 429 in codes, str(codes))
appmod._come_limit._hits.clear()
keep(ALEX, sky_card, ask=True), keep(SKY, alex_card, answer=True)
req("DELETE", SKY, f"/api/people/{alex_card}/link")
check("*** Stop sharing ends it all, from either side ***", ask().status_code == 404 and card(ALEX, "Sky") is None)
told = box(ALEX)[-1]
check("*** ...and Alex is told, once, by the name on Alex's own card, with nothing to answer ***", told["kind"] == C.ENDED and told["data"]["fromName"] == "Sky"
      and told["data"]["words"] == C.ENDED_WORDS and told["data"]["from"] == "" and [e["kind"] for e in box(ALEX)].count(C.ENDED) == 1
      and not any(e["kind"] == C.ENDED for e in box(SKY)) and SKY not in json.dumps(told), str(told))
cap = re.search(r"export const ANSWER_MAX = (\d+);", JS)
check("*** the page knows that kind, and its words are shorter than where the page cuts them ***", f"id: '{C.ENDED}'" in JS and bool(cap)
      and len(C.ENDED_WORDS) <= int(cap.group(1)), str((len(C.ENDED_WORDS), cap and cap.group(1))))
long = "Alexandria Montgomery-Featherstonehaugh the Third"
sent = webpush.payload_for(C.ENDED, C.ended_letter(from_name=long, to="p"), True)["body"]
check("*** on a phone's notice too: the whole sentence, after a long name, with no colon ***", sent == f"{long} {C.ENDED_WORDS}", sent)
check("the same people on one login are asked as before", ask(to=robin).status_code == 200 and box(ALEX, robin)[-1]["data"]["words"] == "words of my own")

print(f"\n{passed} passed, {failed} failed")
raise SystemExit(1 if failed else 0)
