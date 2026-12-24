"""The game jam's votes: one count across logins, numbers only.

    python test_game_jam.py

A throwaway database and invented people.
"""
import json
import os
import sys
import tempfile

_TMP = tempfile.mkdtemp()
os.environ["NIMROD_DB"] = os.path.join(_TMP, "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)

from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
import game_jam as G  # noqa: E402

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


print("\n-- adding up")
yes = lambda *g: {"votes": {x: True for x in g}}
check("each person counts once for each game", G.tally([("a", yes("one", "two")), ("b", yes("one"))]) == {"games": {"one": 2, "two": 1}, "voters": 2})
check("*** the same person on two logins is one voter ***", G.tally([("a", yes("one")), ("a", yes("one", "two"))]) == {"games": {"one": 1, "two": 1}, "voters": 1})
check("a row with nothing kept is not a voter", G.tally([("a", {}), ("b", {"votes": {"one": False}})]) == {"games": {}, "voters": 0})
check("odd shapes are left out", [G.choices(d) for d in (None, [], {"votes": ["one"]}, {"votes": {"<b>": True, "ok": 1}})] == [[], [], [], []])
check("a changed page cannot fill the answer", len(G.choices(yes(*[f"g{i}" for i in range(500)]))) == G.CHOICES_MAX)

print("\n-- through the site")
c = TestClient(appmod.app)
H = lambda who: {"X-Dev-User": who}
me = lambda who: c.get("/api/people", headers=H(who)).json()["people"][0]["id"]


def vote(who, *games, version=0):
    r = c.put(f"/api/people/{me(who)}/state/{G.VOTES_KEY}", json={"data": yes(*games), "base_version": version}, headers=H(who))
    assert r.status_code == 200, r.text


results = lambda who: c.get("/api/jam/votes", headers=H(who)).json()
check("nobody has voted", results("acct-pat") == {"games": {}, "voters": 0})
vote("acct-pat", "beanbag", "marbles")
vote("acct-sam", "marbles")
want = {"games": {"beanbag": 1, "marbles": 2}, "voters": 2}
check("*** two logins that share nothing see one count ***", results("acct-pat") == want and results("acct-lee") == want, results("acct-lee"))
check("no person and no login in the answer", not any(x in json.dumps(results("acct-lee")) for x in ("acct-", me("acct-pat"), me("acct-sam"))))
vote("acct-pat", "beanbag", version=1)
check("a vote taken back is not counted", results("acct-sam")["games"] == {"beanbag": 1, "marbles": 1}, results("acct-sam"))

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
