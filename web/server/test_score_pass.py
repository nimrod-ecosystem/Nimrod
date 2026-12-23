"""Scores passed between two connected people when they play: both have to choose it, nothing stays once collected.

    python test_score_pass.py

A throwaway database and invented people.
"""
import datetime as dt
import json
import os
import sys
import tempfile

_TMP = tempfile.mkdtemp()
os.environ["NIMROD_DB"] = os.path.join(_TMP, "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
os.environ["DEVICE_KEYS"] = "acct-pat:screen-secret-for-score-tests-1"

from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
import score_pass as P  # noqa: E402

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


def refused(raw):
    try:
        P.clean_summary(raw, today=TODAY)
        return False
    except ValueError:
        return True


TODAY = dt.datetime.now(dt.timezone.utc).date()
GOOD = {"day": TODAY.isoformat(), "series": {"solo:3": {"week": [21.26, 30, 4], "all": [20, 41, 60]}, "solo:game8": {"all": [150, 201, 7]}}}

print("\n-- the summary: only numbers, only the shape")
c = P.clean_summary(GOOD, today=TODAY)
check("a good one comes back rebuilt, rounded", c["series"]["solo:3"]["week"] == [21.3, 30, 4] and set(c) == {"day", "series"}, c)
check("anything extra beside it is left behind", "note" not in P.clean_summary({**GOOD, "note": "hello"}, today=TODAY))
check("*** words, health names and odd shapes are refused ***", all(refused(r) for r in (
    None, {}, {"day": "x", "series": GOOD["series"]}, {**GOOD, "series": {}}, {**GOOD, "series": {"my diagnosis": {"all": [1, 1, 1]}}},
    {**GOOD, "series": {"solo:3": {"all": ["a", 1, 1]}}}, {**GOOD, "series": {"solo:3": {"all": [1, float("inf"), 1]}}},
    {**GOOD, "series": {"solo:3": {"all": [1, 1, 0]}}}, {**GOOD, "series": {"solo:3": {"decade": [1, 1, 1]}}},
    {**GOOD, "series": {f"solo:{i % 100}" if i < 100 else f"computer:{i % 100}": {"all": [1, 1, 1]} for i in range(P.SERIES_MAX + 1)}},
    {**GOOD, "day": (TODAY + dt.timedelta(days=3)).isoformat()})))
check("a game that does not share scores is refused", P.clean_games(["word_hands"]) == ["word_hands"] and P.clean_games(None) == [])

c = TestClient(appmod.app)
H = lambda who: {"X-Dev-User": who}
PAT, SAM, LEE = "acct-pat", "acct-sam", "acct-lee"


def people(who):
    return c.get("/api/people", headers=H(who)).json()["people"]


def me(who):
    return people(who)[0]["id"]


def connect(a, b, *, scores=None, back=None):
    shares = [{"person_id": me(a), "messages": True, **({"scores": scores} if scores is not None else {})}]
    tok = c.post("/api/connect/invites", json={"shares": shares}, headers=H(a)).json()["token"]
    peek = c.post("/api/invites/peek", json={"token": tok}).json()
    r = c.post("/api/invites/accept", json={"token": tok, **({"scores_back": back} if back is not None else {})}, headers=H(b))
    assert r.status_code == 200, r.text
    return peek


def card(who, other):
    return next(p for p in people(who) if p.get("linked") and p["profile_name"] == other)["id"]


def play(who, summary=None, got=None):
    return c.post(f"/api/people/{me(who)}/score-pass", json={"game": "word_hands", "summary": summary, "got": got or []}, headers=H(who))


def waiting():
    with appmod.store._tx() as cur:
        cur.execute("SELECT COUNT(*) FROM score_letters")
        return cur.fetchone()[0]


for who, name in ((PAT, "Pat"), (SAM, "Sam"), (LEE, "Lee")):
    c.patch(f"/api/people/{me(who)}", json={"name": name}, headers=H(who))

print("\n-- off until both choose it")
peek = connect(PAT, SAM)
check("connecting shares no scores unless ticked", peek["shares"][0]["scores"] == [] and people(PAT)[1]["scores_shared"] == [], peek)
g = c.get(f"/api/people/{card(PAT, 'Sam')}/scores", headers=H(PAT)).json()["games"]
check("the card's window: Word Hands, neither side sharing", g == [{"id": "word_hands", "title": "Word Hands", "mine": False, "theirs": False}], g)
r = play(PAT, GOOD)
check("*** nobody shares: a finished round leaves nothing on the server ***", r.status_code == 200 and r.json() == {"with": [], "scores": []} and waiting() == 0, r.text)
c.put(f"/api/people/{card(PAT, 'Sam')}/scores", json={"games": ["word_hands"]}, headers=H(PAT))
play(PAT, GOOD)
check("*** one side only: still nothing kept, and nothing sent ***", waiting() == 0 and play(SAM, GOOD).json()["with"] == [])
g = c.get(f"/api/people/{card(SAM, 'Pat')}/scores", headers=H(SAM)).json()["games"][0]
check("Sam is told Pat shares", g["theirs"] is True and g["mine"] is False, g)
c.put(f"/api/people/{card(SAM, 'Pat')}/scores", json={"games": ["word_hands"]}, headers=H(SAM))

print("\n-- passing them")
r = play(PAT, GOOD).json()
check("both chose: Pat's scores wait, and Pat sees Sam is in it", waiting() == 1 and [w["name"] for w in r["with"]] == ["Sam"] and r["scores"] == [], r)
play(PAT, {**GOOD, "series": {"solo:3": {"all": [22, 44, 61]}}})
check("*** a newer one takes its place: one waits, not two ***", waiting() == 1)
r = play(SAM, GOOD).json()
check("Sam plays: Pat's latest arrives, under Sam's own card for Pat", r["scores"][0]["series"] == {"solo:3": {"all": [22, 44, 61]}}
      and r["scores"][0]["from"] == card(SAM, "Pat") and r["with"] == [{"id": card(SAM, "Pat"), "name": "Pat"}], r)
check("no login's id is in the answer", "acct-" not in json.dumps(r))
check("not deleted until Sam's device says it has it", waiting() == 2)
play(LEE, None, got=[r["scores"][0]["id"]])
check("*** somebody else cannot say it for Sam ***", waiting() == 2)
play(SAM, None, got=[r["scores"][0]["id"]])
check("*** collected: Pat's scores are gone from the server ***", waiting() == 1 and play(SAM).json()["scores"] == [])
got = play(PAT).json()["scores"]
play(PAT, None, got=[got[0]["id"]])
check("*** both collected: the table is empty ***", waiting() == 0)

print("\n-- stopping")
play(PAT, GOOD)
c.put(f"/api/people/{card(PAT, 'Sam')}/scores", json={"games": []}, headers=H(PAT))
check("*** Pat turns it off: what was waiting is deleted, and Sam's device is told ***", waiting() == 0 and play(SAM, GOOD).json() == {"with": [], "scores": []})
c.put(f"/api/people/{card(PAT, 'Sam')}/scores", json={"games": ["word_hands"]}, headers=H(PAT))
play(PAT, GOOD)
play(SAM, GOOD)
check("(both have one waiting)", waiting() == 2)
SW = lambda who, other, games, person=None: c.put(f"/api/people/{card(who, other)}/scores", json={"games": games, **({"person": person} if person else {})}, headers=H(who))
SW(PAT, "Sam", [])
check("*** Pat turns it off: Sam's waiting ones go too, though Sam still shares ***", waiting() == 0 and SW(PAT, "Sam", []).json()["games"][0]["theirs"] is True)
SW(PAT, "Sam", ["word_hands"])
check("on again: nothing old comes back, and Sam's next round brings them", play(PAT).json()["scores"] == [] and play(SAM, GOOD).status_code == 200
      and len(play(PAT).json()["scores"]) == 1)
kid = c.post("/api/people", json={"name": "Robin"}, headers=H(PAT)).json()["id"]
SW(PAT, "Sam", ["word_hands"], kid)
SW(PAT, "Sam", [])
check("*** somebody else on Pat's login still shares it: Sam's stay for them ***", waiting() == 1)
c.delete(f"/api/people/{kid}", headers=H(PAT))
check("*** ...and go when that person is removed ***", waiting() == 0)
connect(PAT, LEE, scores=["word_hands"], back=["word_hands"])
SW(PAT, "Sam", ["word_hands"])
play(LEE, GOOD)
play(SAM, GOOD)
SW(PAT, "Sam", [])
check("*** turning it off with Sam leaves Lee's waiting ***", waiting() == 1 and play(PAT).json()["scores"][0]["from"] == card(PAT, "Lee"))
c.delete(f"/api/people/{card(PAT, 'Lee')}/link", headers=H(PAT))
SW(PAT, "Sam", ["word_hands"])
play(PAT, GOOD)
with appmod.store._tx() as cur:
    cur.execute("UPDATE score_letters SET created_at=?", (P.waited_too_long(dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=1)),))
play(LEE)
check("one nobody collected in 30 days is deleted, whoever plays next", waiting() == 0)
play(PAT, GOOD)
play(SAM, GOOD)
c.delete(f"/api/people/{card(SAM, 'Pat')}/link", headers=H(SAM))
check("*** ending the connection deletes what was waiting, both ways ***", waiting() == 0)

print("\n-- chosen while connecting")
peek = connect(PAT, LEE, scores=["word_hands"], back=["word_hands"])
check("ticked on both sides: the join page says so, and it works at once", peek["shares"][0]["scores"] == ["word_hands"]
      and [w["name"] for w in play(PAT, GOOD).json()["with"]] == ["Lee"] and len(play(LEE, GOOD).json()["scores"]) == 1, peek)
check("a game that does not exist is refused", c.post("/api/connect/invites", json={"shares": [{"person_id": me(PAT), "scores": ["health"]}]}, headers=H(PAT)).status_code == 400)

print("\n-- who may")
check("not for somebody else's person", c.post(f"/api/people/{me(PAT)}/score-pass", json={"game": "word_hands"}, headers=H(SAM)).status_code == 404)
check("not a card's switches from a login that does not hold it", c.get(f"/api/people/{card(PAT, 'Lee')}/scores", headers=H(SAM)).status_code == 404)
scr = {"X-Device-Key": "screen-secret-for-score-tests-1"}
check("a screen may pass scores, but not change who gets them", c.post(f"/api/people/{me(PAT)}/score-pass", json={"game": "word_hands"}, headers=scr).status_code == 200
      and c.put(f"/api/people/{card(PAT, 'Lee')}/scores", json={"games": []}, headers=scr).status_code == 403)
check("junk scores are a 400, not a crash", play(PAT, {"day": 5}).status_code == 400)

js = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "client", "score_pass.js"), encoding="utf-8").read()
check("the page's list of games is the server's", all(f"{g}: '{t}'" in js for g, t in P.GAMES.items())
      and js.split("SCORE_GAMES = Object.freeze({")[1].split("}")[0].count(":") == len(P.GAMES))

print("\n-- the site's own list of what it keeps")
kept = c.get("/api/what-we-store").json()
row = next(s for s in kept["stores"] if s["table"] == "score_letters")
check("*** the public list has it, described ***", row["documented"] and "deleted once their device has them" in row["what"] and kept["undocumented"] == [], kept["undocumented"])

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
