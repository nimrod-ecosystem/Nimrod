"""A game in turns between two people, and their conversation - the rules, and the routes (row 2.717).

    python test_turn_games.py

What matters most: neither player is ever sent the other's cards; nobody plays out of turn, twice, or in a game that is
not theirs; a message is signed by the server and kept on both sides; and somebody else's person is the same 404 as
nobody. The rules are turn_games.py and chats.py; the routes are played through FastAPI's TestClient on a throwaway
database, between two connected logins, one login's two people, and a stranger.
"""
import json
import os
import random
import re
import sys
import tempfile
from pathlib import Path

import chats
import turn_games as T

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


def refused(fn, status=None):
    try:
        fn()
    except T.Refused as e:
        return status is None or e.status == status
    return False


JS = (Path(__file__).resolve().parent.parent / "client" / "word_hands.js").read_text(encoding="utf-8")
POINTS = {m[0].lower(): int(m[1]) for m in re.findall(r"([A-Z])(\d+)", re.search(r"LETTER_POINTS_TEXT = '([^']+)'", JS)[1])}

section("the same cards as the page")
js_deck = {k: int(v) for k, v in re.findall(r"([a-z]): (\d+)", re.search(r"DECK = Object\.freeze\(\{(.*?)\}\)", JS, re.S)[1])}
check("*** the deck is word_hands.js's own ***", js_deck == T.DECK, str(js_deck))
check("...and so are the first and last hands", f"FIRST_HAND = {T.FIRST_HAND};" in JS and f"LAST_HAND = {T.LAST_HAND};" in JS)
check("the page's usual points pass", T.clean_points(POINTS) == POINTS)
check("points missing a letter, too big, or not a number are refused",
      refused(lambda: T.clean_points({"a": 1})) and refused(lambda: T.clean_points({**POINTS, "a": 100}))
      and refused(lambda: T.clean_points({**POINTS, "a": True})))

section("dealing and turns")
R = random.Random(5)
g = T.new_game(points=POINTS, last_hand=4, rand=R)
allc = [c for p in g["players"] for c in p["hand"]] + g["deck"] + g["pile"]
check("three cards each, one thrown, the rest in the deck, every card once",
      [len(p["hand"]) for p in g["players"]] == [3, 3] and len(g["pile"]) == 1 and len({c["id"] for c in allc}) == 104)
check("whoever started goes first", g["turn"] == 0 and g["phase"] == "take")
check("*** the other cannot go first ***", refused(lambda: T.take(g, 1, "deck", R), 409))
check("a card is thrown only after one is taken", refused(lambda: T.throw(g, 0, g["players"][0]["hand"][0]["id"], [], R), 409))
top = g["pile"][-1]
T.take(g, 0, "pile", R)
check("taking the thrown card", top in g["players"][0]["hand"] and not g["pile"] and g["players"][0]["did"] == {"took": top["f"]})
check("one card a turn", refused(lambda: T.take(g, 0, "deck", R), 409))
check("a card that is not in the hand is not thrown", refused(lambda: T.throw(g, 0, g["players"][1]["hand"][0]["id"], [], R)))
h = [c["id"] for c in g["players"][0]["hand"]]
check("*** words are made of the player's own cards, each used once, none of them the one thrown ***",
      refused(lambda: T.throw(g, 0, h[0], [[h[0], h[1]]], R)) and refused(lambda: T.throw(g, 0, h[0], [[h[1], h[1]]], R))
      and refused(lambda: T.throw(g, 0, h[0], [[h[1], g["players"][1]["hand"][0]["id"]]], R)) and refused(lambda: T.throw(g, 0, h[0], [[h[1]]], R))
      and refused(lambda: T.throw(g, 0, h[0], "x", R)))
check("...and a refused throw changed nothing", [c["id"] for c in g["players"][0]["hand"]] == h and g["phase"] == "play")
T.throw(g, 0, h[0], [], R)
check("*** the turn passes the moment the card is thrown ***", g["turn"] == 1 and g["phase"] == "take" and g["players"][0]["did"]["threw"])

section("*** each side is sent only their own cards ***")
for side in (0, 1):
    v = T.view(g, side)
    text = json.dumps(v)
    check(f"side {side}: their own hand, and only how many the other holds",
          v["hand"] == g["players"][side]["hand"] and v["players"][1]["cards"] == 3 and "hand" not in v["players"][1])
    check(f"side {side}: no deck, only its size and the top thrown card", '"deck"' not in text and '"pile"' not in text
          and v["deck_left"] == len(g["deck"]) and v["top"] == g["pile"][-1])
check("each sees themselves first, and whose turn it is from where they sit", T.view(g, 0)["turn"] == 1 and T.view(g, 1)["turn"] == 0)

section("going out, the last turn, and the count")
def put(side, letters):
    g["players"][side]["hand"] = [{"id": 500 + 50 * side + i, "f": f} for i, f in enumerate(letters)]
    return [c["id"] for c in g["players"][side]["hand"]]
T.take(g, 1, "deck", R)
ids = put(1, "catz")
T.throw(g, 1, ids[3], [ids[:3]], R)
check("every card in a word but the one thrown: out", g["out"] == 1 and T.view(g, 0)["out"] == 1 and T.view(g, 1)["out"] == 0)
check("*** the other has one more turn ***", g["turn"] == 0 and g["phase"] == "take" and not g["rounds"])
T.take(g, 0, "deck", R)
ids = put(0, "doqx")
T.throw(g, 0, ids[3], [ids[:2]], R)
r = g["rounds"][0]
check("*** counted: CAT is 5; DO less a Q left over is nothing, never a debt ***",
      r["hands"][1]["points"] == 5 and r["hands"][0]["points"] == 0 and r["hands"][0]["left"] == ["q"], str(r))
check("*** the next hand is dealt at once, one card bigger, and the other goes first ***",
      g["round"] == 1 and [len(p["hand"]) for p in g["players"]] == [4, 4] and g["turn"] == 1 and g["phase"] == "take" and g["out"] is None)
check("both can read the round, themselves first", T.view(g, 0)["rounds"][0]["hands"][0]["left"] == ["q"]
      and T.view(g, 1)["rounds"][0]["hands"][0]["words"] == [["c", "a", "t"]] and T.view(g, 1)["rounds"][0]["out"] == 0)
T.take(g, 1, "deck", R); ids = put(1, "catsz"); T.throw(g, 1, ids[4], [ids[:4]], R)
T.take(g, 0, "deck", R); ids = put(0, "catsz"); T.throw(g, 0, ids[4], [ids[:4]], R)
check("*** only the last round's words are kept ***", len(g["rounds"]) > 1 and all(r is None for r in g["rounds"][:-1]) and g["rounds"][-1]
      and T.view(g, 0)["rounds"][:-1] == [None] * (len(g["rounds"]) - 1))
check("the last round ends the game", g["phase"] == "over" and T.whose(g) is None and [p["total"] for p in g["players"]] == [6, 11])
check("nothing more can be done in it", refused(lambda: T.take(g, 0, "deck", R), 409))
g2 = T.new_game(points=POINTS, rand=R)
g2["pile"], g2["deck"] = g2["pile"] + g2["deck"], []
T.take(g2, 0, "deck", R)
check("the deck runs out: the thrown cards are drawn from again, all but the top one", len(g2["pile"]) == 1 and len(g2["players"][0]["hand"]) == 4)

section("*** a word that should not count: both have to say so ***")
g3 = T.new_game(points=POINTS, rand=R)
T.doubt(g3, 1, "cat")
check("one alone: each is told who said it, and it is not agreed", T.view(g3, 1)["doubts"] == [{"word": "cat", "by": "me"}]
      and T.view(g3, 0)["doubts"] == [{"word": "cat", "by": "them"}] and T.agreed_out(g3) == {})
T.doubt(g3, 0, "cat")
check("both: agreed, for the next game too", T.view(g3, 0)["doubts"] == [{"word": "cat", "by": "both"}] and list(T.agreed_out(g3)) == ["cat"])
T.doubt(g3, 0, "cat"); T.doubt(g3, 1, "cat")
check("each can take it back, and nothing is left", T.view(g3, 0)["doubts"] == [])
check("only a word is one", all(refused(lambda w=w: T.doubt(g3, 0, w), 400) for w in ("", "a", "Cat", "c t", "a" * 12, None, 5, ["cat"])))
for i in range(T.DOUBTS_MAX):
    T.doubt(g3, 0, "b" + "".join(chr(97 + i // 26 ** k % 26) for k in range(3)))
check("a changed page cannot fill the row", refused(lambda: T.doubt(g3, 0, "cat"), 400) and len(g3["doubts"]) == T.DOUBTS_MAX)
check("a game from before this has none", T.view({k: x for k, x in g3.items() if k != "doubts"}, 0)["doubts"] == [])

section("the conversation's rules")
check("the same conversation from either side, naming neither", chats.conversation("a", "b") == chats.conversation("b", "a")
      and chats.conversation("a", "b") != chats.conversation("a", "c"))

# ---------------------------------------------------------------- HTTP
os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_turns_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)


def H(u):
    return {"X-Dev-User": u}


def req(method, u, path, body=None):
    return c.request(method, path, json=body, headers=H(u))


PAT, SAM, STR = "acct-pat", "acct-sam", "acct-str"
me = {}
for u, n in ((PAT, "Pat"), (SAM, "Sam"), (STR, "Stranger")):
    me[u] = c.get("/api/people", headers=H(u)).json()["people"][0]["id"]
    req("PATCH", u, f"/api/people/{me[u]}", {"name": n})
robin = req("POST", PAT, "/api/people", {"name": "Robin"}).json()["id"]
tok = req("POST", PAT, "/api/connect/invites", {}).json()["token"]
assert req("POST", SAM, "/api/invites/accept", {"token": tok}).status_code == 200
card = {p["name"]: p["id"] for p in c.get("/api/people", headers=H(PAT)).json()["people"]}
back = {p["name"]: p["id"] for p in c.get("/api/people", headers=H(SAM)).json()["people"]}


def games(u, person=None, watching=""):
    return req("GET", u, f"/api/people/{person or me[u]}/turn-games" + (f"?watching={watching}" if watching else "")).json()


def start(u, who, person=None, **kw):
    return req("POST", u, f"/api/people/{person or me[u]}/turn-games", {"with_id": who, "points": POINTS, "last_hand": 3, **kw})


def move(u, v, person=None, **kw):
    return req("POST", u, f"/api/people/{person or me[u]}/turn-games/{v['id']}/move", {"version": v["version"], **kw})


def letters(u, person=None):
    return req("GET", u, f"/api/people/{person or me[u]}/events/notify").json()["events"]


section("*** the routes: who can play whom ***")
check("Pat can start a game with Robin (the same login) and Sam (connected)", {p["name"] for p in games(PAT)["people"]} == {"Robin", "Sam"})
check("Sam can play Pat, and nobody else of Pat's", [p["name"] for p in games(SAM)["people"]] == ["Pat"])
check("a stranger can play nobody", games(STR)["people"] == [])
check("*** starting with somebody who is not on your page: the one 404 ***",
      start(STR, me[PAT]).status_code == 404 and start(SAM, robin).status_code == 404 and start(PAT, "nobody1").status_code == 404)
check("*** playing as somebody else's person: 404 ***", start(SAM, me[PAT], person=robin).status_code == 404
      and req("GET", SAM, f"/api/people/{me[PAT]}/turn-games").status_code == 404)
v = start(PAT, card["Sam"]).json()
check("Pat starts one with Sam, from Sam's card", v["with"]["name"] == "Sam" and v["turn"] == 0 and len(v["hand"]) == 3, str(v))
s = games(SAM)["games"][0]
check("*** Sam sees it: Pat's turn, and a different hand ***", s["id"] == v["id"] and s["with"]["name"] == "Pat" and s["turn"] == 1
      and {x["id"] for x in s["hand"]}.isdisjoint({x["id"] for x in v["hand"]}))
check("*** nowhere in what Sam is sent are Pat's cards or any login's name ***",
      not any(json.dumps(x) in json.dumps(s) for x in v["hand"]) and PAT not in json.dumps(s) and SAM not in json.dumps(s))
again = start(SAM, back["Pat"]).json()
check("one game at a time between the same two: starting again opens it", again["id"] == v["id"])
check("no notice for a game just started by the one who plays first", letters(SAM) == [])

section("*** taking turns ***")
check("Sam cannot play first", move(SAM, s, do="take", source="deck").status_code == 409)
check("a stranger, or Robin, cannot touch it", req("POST", STR, f"/api/people/{me[STR]}/turn-games/{v['id']}/move", {"version": 1, "do": "take"}).status_code == 404
      and move(PAT, v, person=robin, do="take", source="deck").status_code == 404)
old = v
v = move(PAT, v, do="take", source="deck").json()
check("Pat takes a card", len(v["hand"]) == 4 and v["phase"] == "play")
check("*** the same press twice does nothing twice ***", move(PAT, old, do="take", source="deck").status_code == 409 and len(games(PAT)["games"][0]["hand"]) == 4)
check("Sam is told only that a new card was taken", games(SAM)["games"][0]["players"][1]["did"] == {"took": None})
v = move(PAT, v, do="throw", card=v["hand"][0]["id"], lay=[]).json()
check("Pat throws: Sam's turn", v["turn"] == 1 and games(SAM)["games"][0]["turn"] == 0)
v = move(PAT, v, do="doubt", word="cat").json()
check("*** a word can be doubted when it is not your turn, and the turn stays where it was ***", v["doubts"] == [{"word": "cat", "by": "me"}]
      and v["turn"] == 1 and games(SAM)["games"][0]["doubts"] == [{"word": "cat", "by": "them"}], str(v))
v = move(PAT, v, do="doubt", word="cat").json()
check("and that can be taken back; something that is not a word is refused", v["doubts"] == [] and move(PAT, v, do="doubt", word="<b>").status_code == 400)
n = letters(SAM)
check("*** one quiet notice in Sam's mailbox, written by the server, naming Pat as Sam knows them ***",
      len(n) == 1 and n[0]["kind"] == "your-turn" and n[0]["data"]["fromName"] == "Pat" and n[0]["data"]["words"] == "it is your turn in Word Hands", str(n))
logged = lambda u: appmod.store.list_events(u, appmod.person_scope(me[u]), "notify", 50)["events"]  # noqa: E731
check("*** it is not in the log nothing is removed from (row 2.736) ***", logged(SAM) == [])
check("a stranger cannot read it, and Pat has none", req("GET", STR, f"/api/people/{me[SAM]}/events/notify").status_code == 404 and letters(PAT) == [])
check("...with nothing to press an answer to, and no login in it", n[0]["data"]["from"] == "" and PAT not in json.dumps(n[0]["data"]))
s = games(SAM, watching=v["id"])["games"][0]
s = move(SAM, s, do="take", source="pile").json()
seen = req("GET", SAM, f"/api/people/{me[SAM]}/state/notifySeen").json()["data"]
check("*** playing takes the notice away, on every screen of theirs ***", seen["ids"] == [n[0]["id"]], str(seen))
s = move(SAM, s, do="throw", card=s["hand"][0]["id"], lay=[]).json()
check("Sam's turn done: Pat is told, and Sam's notice is gone from the site", len(letters(PAT)) == 1 and letters(SAM) == [])
# A letter sent after a notice has a higher number, so OK on the notice cannot make the letter look seen (notify.js seenRow).
after = req("POST", PAT, f"/api/people/{me[PAT]}/events/notify", {"kind": "come", "data": {"words": "please come"}}).json()
check("*** a letter after a notice comes after it, by number too ***", after["id"] == letters(PAT)[0]["id"] + 1 and [e["kind"] for e in letters(PAT)] == ["your-turn", "come"], str(letters(PAT)))
v = games(PAT)["games"][0]
v = move(PAT, v, do="take", source="deck").json()
ids = [x["id"] for x in v["hand"]]
v = move(PAT, v, do="throw", card=ids[0], lay=[ids[1:]]).json()
check("*** no notice while Sam has the game open ***", letters(SAM) == [])
check("Pat's notice went when Pat's turn did; the letter stays", [e["kind"] for e in letters(PAT)] == ["come"])
check("Pat went out (this route does not judge words)", v["out"] == 0 and games(SAM)["games"][0]["out"] == 1)
s = games(SAM)["games"][0]
s = move(SAM, s, do="take", source="deck").json()
s = move(SAM, s, do="throw", card=s["hand"][0]["id"], lay=[]).json()
check("*** the game ends for both, with the round to read ***", s["ended"] == "played" and s["phase"] == "over" and len(s["rounds"]) == 1
      and games(PAT)["games"][0]["ended"] == "played" and s["rounds"][0]["hands"][1]["total"] == games(PAT)["games"][0]["rounds"][0]["hands"][0]["total"])
check("a finished game has no notice", letters(SAM) == [] and [e["kind"] for e in letters(PAT)] == ["come"])
check("nobody can move in it now", move(PAT, games(PAT)["games"][0], do="take", source="deck").status_code == 409)

section("ending early, and what is kept")
v2 = start(PAT, card["Sam"]).json()
check("a new one can start, and the finished one is still there", v2["id"] != v["id"] and len(games(SAM)["games"]) == 2)
check("Sam ends it; Pat sees who did", req("DELETE", SAM, f"/api/people/{me[SAM]}/turn-games/{v2['id']}").json()["ended"] == "me"
      and next(x for x in games(PAT)["games"] if x["id"] == v2["id"])["ended"] == "them")
v3 = start(SAM, back["Pat"]).json()
check("*** two people never keep more than the one going and the last one finished ***", {x["id"] for x in games(PAT)["games"]} == {v2["id"], v3["id"]})
check("Sam started this one, so Sam plays first", v3["turn"] == 0 and next(x for x in games(PAT)["games"] if x["id"] == v3["id"])["turn"] == 1)
r1 = start(PAT, robin).json()
check("two people on one login can play too, each with their own hand", games(PAT, robin)["games"][0]["id"] == r1["id"]
      and games(PAT, robin)["games"][0]["turn"] == 1 and games(PAT, robin)["games"][0]["hand"] != r1["hand"])
check("points that are not points, and a game nobody made: refused", start(PAT, robin, points={"a": 1}).status_code == 400
      and start(PAT, robin, game="chess").status_code == 400)

section("*** the conversation ***")


def write(u, who, text, person=None):
    return req("POST", u, f"/api/people/{person or me[u]}/chats/{who}", {"text": text})


def read(u, who, person=None, q=""):
    return req("GET", u, f"/api/people/{person or me[u]}/chats/{who}{q}").json()


def lst(u, person=None):
    return req("GET", u, f"/api/people/{person or me[u]}/chats").json()


check("nothing yet, and who could be written to", lst(PAT)["chats"] == [] and {(p["name"], p["may"]) for p in lst(PAT)["people"]} == {("Robin", True), ("Sam", True)})
w = write(PAT, me[SAM], "  Nice word!  ")
check("Pat writes to Sam", w.status_code == 200 and w.json()["mine"] is True and w.json()["text"] == "Nice word!", w.text)
write(SAM, me[PAT], "Your turn\nslowpoke")
check("*** both read the same two messages, each knowing which are theirs ***",
      [(m["text"], m["mine"]) for m in read(PAT, me[SAM])["messages"]] == [("Nice word!", True), ("Your turn\nslowpoke", False)]
      and [(m["text"], m["mine"]) for m in read(SAM, me[PAT])["messages"]] == [("Nice word!", False), ("Your turn\nslowpoke", True)])
ls = lst(PAT)["chats"][0]
check("the list: who, the last words, one new", ls["name"] == "Sam" and ls["last"]["text"].startswith("Your turn") and ls["new"] == 1 and ls["may"])
last = read(PAT, me[SAM])["messages"][-1]["id"]
req("PUT", PAT, f"/api/people/{me[PAT]}/chats/{me[SAM]}/seen", {"id": last})
req("PUT", PAT, f"/api/people/{me[PAT]}/chats/{me[SAM]}/seen", {"id": 1})
check("read: none new, and it never goes back", lst(PAT)["chats"][0]["new"] == 0)
check("*** no login's name in any of it ***", not any(x in json.dumps([lst(PAT), lst(SAM), read(SAM, me[PAT])]) for x in (PAT, SAM)))
def page(u, **doc):
    v = appmod.store.get_state(u, appmod.person_scope(me[u]), "page").get("version", 0)
    return appmod.store.put_state(u, appmod.person_scope(me[u]), "page", doc, v)


page(SAM, theme="cozy", visitors="me")
check("*** Sam's page is closed: Pat is not told its theme ***", read(PAT, me[SAM])["theme"] == "")
page(SAM, theme="cozy", visitors="connections")
check("*** open to Pat: the conversation has its theme, and Pat's own is not Sam's to see ***", read(PAT, me[SAM])["theme"] == "cozy" and read(SAM, me[PAT])["theme"] == "")
page(SAM, theme="x\"><b>", visitors="connections")
check("a theme that is not a theme's name is nothing", read(PAT, me[SAM])["theme"] == "")
page(SAM, theme="cozy", visitors="connections")
check("an empty message, and one too long: refused in words", write(PAT, me[SAM], "  ").status_code == 400 and write(PAT, me[SAM], "x" * 281).status_code == 400)
check("*** a stranger cannot write to Pat, nor Sam to Robin (one 404) ***", write(STR, me[PAT], "hi").status_code == 404 and write(SAM, robin, "hi").status_code == 404)
check("*** nor read what others wrote ***", req("GET", STR, f"/api/people/{me[PAT]}/chats/{me[SAM]}").status_code == 404
      and read(STR, me[PAT])["messages"] == [] and read(PAT, me[SAM], person=robin)["messages"] == [])
check("*** a message is in one place, and not in the log nothing is removed from ***",
      "slowpoke" not in json.dumps([appmod.store.list_events(u, appmod.person_scope(me[u]), s, 50)["events"] for u in (PAT, SAM) for s in ("notify", "chat")])
      and len(appmod.store.chat_rows(chats.conversation(me[PAT], me[SAM]), "")) == 2)
for i in range(5):
    write(PAT, robin, f"m{i}")
p1 = read(PAT, robin, q="?limit=2")
p2 = read(PAT, robin, q=f"?limit=2&before={p1['messages'][0]['id']}")
check("a page at a time, back to the first", [m["text"] for m in p1["messages"]] == ["m3", "m4"] and p1["more"]
      and [m["text"] for m in p2["messages"]] == ["m1", "m2"] and [m["text"] for m in read(PAT, me[PAT], person=robin)["messages"]][-1] == "m4")
codes = [write(PAT, robin, "again").status_code for _ in range(chats.LIMIT)]
check("a stuck button is stopped, in words", codes[0] == 200 and codes[-1] == 429, str(codes))

section("*** the switch, and the end of a connection ***")
req("PUT", SAM, f"/api/people/{back['Pat']}/messages", {"on": False})
check("Sam turns messages from Pat off: Pat cannot write, and is told why", write(PAT, me[SAM], "hello?").status_code == 403 and lst(PAT)["chats"][-1]["may"] is False)
check("...Sam can still write to Pat", write(SAM, me[PAT], "busy today").status_code == 200)
g3 = next(x for x in games(SAM)["games"] if x["id"] == v3["id"])
appmod._turn_watch.clear()
g3 = move(SAM, g3, do="take", source="deck").json(); g3 = move(SAM, g3, do="throw", card=g3["hand"][0]["id"], lay=[]).json()
def sams_card():
    return next(p for p in c.get("/api/people", headers=H(SAM)).json()["people"] if p["id"] == back["Pat"])


check("*** messages off leaves games on (Mike, 2026-12-23: it is a setting of its own) ***",
      sams_card()["messages_from_them"] is False and sams_card()["games_from_them"] is True)
check("*** Pat cannot turn Sam's switch: it is not Pat's card ***",
      req("PUT", PAT, f"/api/people/{back['Pat']}/games", {"on": True}).status_code == 404)
off = req("PUT", SAM, f"/api/people/{back['Pat']}/games", {"on": False})
check("Sam turns games with Pat off", off.status_code == 200 and off.json()["games"] is False and sams_card()["games_from_them"] is False)
before = len(letters(SAM))
p3 = next(x for x in games(PAT)["games"] if x["id"] == v3["id"])
p3 = move(PAT, p3, do="take", source="deck").json(); p3 = move(PAT, p3, do="throw", card=p3["hand"][0]["id"], lay=[]).json()
check("*** the game goes on, with no notice from Pat ***", p3["turn"] == 1 and len(letters(SAM)) == before)
check("*** the game already going still opens from Start ***", start(PAT, card["Sam"]).json().get("id") == v3["id"])
req("DELETE", PAT, f"/api/people/{me[PAT]}/turn-games/{v3['id']}")
no = start(PAT, card["Sam"])
check("*** Pat cannot start a new one, and is told why ***", no.status_code == 403
      and no.json()["detail"] == "They have games with you turned off." and not any(not x["ended"] for x in games(SAM)["games"]), no.text)
check("...Pat can still start one with somebody else", start(PAT, robin).status_code == 200)
v3 = g3 = start(SAM, back["Pat"]).json()
check("...and Sam can still start one with Pat", v3.get("turn") == 0, str(v3))
req("DELETE", SAM, f"/api/people/{me[SAM]}/turn-games/{v3['id']}")
req("PUT", SAM, f"/api/people/{back['Pat']}/games", {"on": True})
p4 = start(PAT, card["Sam"])
check("*** games on, messages still off: Pat can start one, and cannot write ***", p4.status_code == 200
      and write(PAT, me[SAM], "hello?").status_code == 403, p4.text)
p4 = move(PAT, p4.json(), do="take", source="deck").json()
move(PAT, p4, do="throw", card=p4["hand"][0]["id"], lay=[])
check("...and Sam is told it is their turn", len(letters(SAM)) == before + 1, str(letters(SAM)))
v3 = g3 = next(x for x in games(SAM)["games"] if x["id"] == p4["id"])
req("DELETE", PAT, f"/api/people/{card['Sam']}/link")
check("*** stop sharing: no more messages, no more moves, not in the list ***", write(SAM, me[PAT], "x").status_code == 404
      and move(SAM, g3, do="take", source="deck").status_code == 409 and games(SAM)["games"] == []
      and req("DELETE", SAM, f"/api/people/{me[SAM]}/turn-games/{v3['id']}").status_code == 409)
check("*** ...and the theme went with the connection ***", read(PAT, me[SAM])["theme"] == "")
check("*** ...and both can still read what was said, until its time is up ***", len(read(SAM, me[PAT])["messages"]) == 3 and lst(SAM)["chats"][0]["name"] == "Pat"
      and lst(SAM)["chats"][0]["may"] is False)

section("*** nothing waits for ever (Mike, 2026-12-23) ***")
notes_kept = appmod.store.STORAGE_NOTES
check("*** the public list of what is kept has both, and says the same number of days ***",
      all(f"{T.KEEP_DAYS} days" in notes_kept[t][0] for t in ("turn_games", "chat_messages")))
check("...and a turn notice is said to go with the turn, and to be in the log only if it is an old one", "notice that it is your turn, until it is not" in notes_kept["turn_games"][0]
      and "turn notices are here only if" in notes_kept["events"][0])

section("*** a message leaves a day after both have it saved (row 2.736) ***")
import team_room  # noqa: E402
import notes  # noqa: E402


def keep(u, person=None, **said):
    path = f"/api/people/{person or me[u]}/keep"
    return req("POST", u, path, said).json() if said else req("GET", u, path).json()


def rewind(**cols):      # as if it had happened two days ago
    with appmod.store._tx() as cur:
        for col, table in cols.items():
            cur.execute(f"UPDATE {table} SET {col}='2026-01-01T00:00:00+00:00' WHERE {col} IS NOT NULL")
    appmod._tidied[0] = float("-inf")


here = lambda: [m["text"] for m in read(PAT, me[SAM])["messages"]]  # noqa: E731
check("one day, the same as the team room's, which the one tidy uses for both", chats.SAVED_DAYS == team_room.SAVED_DAYS == 1)
check("...and the public list says it", "a day after both of you have it saved" in notes_kept["chat_messages"][0])
mine = keep(SAM)
theirs = {m["text"]: m for m in mine["messages"]}
check("*** Sam is offered what Sam wrote; not what Pat wrote and Sam has not read ***", "slowpoke" in str(theirs) and "busy today" in theirs and "Nice word!" not in theirs, str(list(theirs)))
check("...with who it was with, and when it leaves", theirs["busy today"]["name"] == "Pat" and theirs["busy today"]["mine"] and theirs["busy today"]["goes"] > theirs["busy today"]["at"])
nice = next(m for m in read(SAM, me[PAT])["messages"] if m["text"] == "Nice word!")
check("...and saying an unread one is saved does nothing", keep(SAM, messages=[nice["id"]])["messages"] == 0)
req("PUT", SAM, f"/api/people/{me[SAM]}/chats/{me[PAT]}/seen", {"id": nice["id"]})
check("read: now it is offered", "Nice word!" in [m["text"] for m in keep(SAM)["messages"]])
check("*** somebody else's, a stranger's or a made up number: nothing ***", keep(STR, messages=[nice["id"]])["messages"] == 0
      and req("GET", STR, f"/api/people/{me[PAT]}/keep").status_code == 404 and req("POST", STR, f"/api/people/{me[PAT]}/keep", {"messages": [nice["id"]]}).status_code == 404)
check("Sam has it saved, and is not offered it again", keep(SAM, messages=[nice["id"]])["messages"] == 1 and "Nice word!" not in [m["text"] for m in keep(SAM)["messages"]])
rewind(to_saved="chat_messages")
check("*** Sam saved it days ago and Pat has not: it is still here ***", "Nice word!" in here())
check("Pat saves it: it says it leaves tomorrow, and is here until then", keep(PAT, messages=[nice["id"]])["messages"] == 1 and "Nice word!" in here()
      and next(m for m in read(PAT, me[SAM])["messages"] if m["id"] == nice["id"])["goes"] < theirs["busy today"]["goes"])
rewind(from_saved="chat_messages")
check("*** a day after both: gone, and nothing else is ***", "Nice word!" not in here() and "busy today" in here(), str(here()))
with appmod.store._tx() as cur:
    cur.execute("UPDATE chat_messages SET passes=NULL, from_saved='2026-01-01T00:00:00+00:00', to_saved='2026-01-01T00:00:00+00:00' WHERE text='busy today'")
appmod._tidied[0] = float("-inf")
check("*** one from before this was built keeps the time it was given ***", "busy today" in here() and "busy today" not in [m["text"] for m in keep(PAT)["messages"]])

section("*** the site keeps only the note that is showing ***")
scr = req("POST", PAT, "/api/profiles", {"name": "Kitchen", "person_id": me[PAT]}).json()["id"]
note = lambda words, **d: req("POST", PAT, f"/api/profiles/{scr}/events/note", {"kind": "note", "data": {"text": words, "author": "Jo", **d}})  # noqa: E731
shown = lambda: [e["data"]["text"] for e in req("GET", PAT, f"/api/profiles/{scr}/events/note").json()["events"]]  # noqa: E731
with appmod.store._tx() as cur:         # one left before this was built
    cur.execute("INSERT INTO events(user_id, profile_id, stream, kind, data, created_at) VALUES(?,?,?,?,?,?)",
                (PAT, scr, "note", "note", json.dumps({"text": "from before", "author": "Jo"}), "2026-01-01T00:00:00+00:00"))
for words in ("one", "two", "three"):
    assert note(words).status_code == 200
check("the screen is sent them oldest first, the older log's before the rest", shown() == ["from before", "one", "two", "three"], str(shown()))
check("a short read is the newest", [e["data"]["text"] for e in req("GET", PAT, f"/api/profiles/{scr}/events/note?limit=2").json()["events"]] == ["two", "three"])
hist = req("GET", PAT, f"/api/people/{me[PAT]}/notes/history?limit=2").json()
rest = req("GET", PAT, f"/api/people/{me[PAT]}/notes/history?limit=2&before={hist['next']}").json()
check("*** older messages: a page at a time, across both ***", [m["text"] for m in hist["messages"] + rest["messages"]] == ["three", "two", "one", "from before"], str([hist, rest]))
check("*** none of it is in the log nothing is removed from ***", appmod.store._rows_before("events", PAT, [scr], ["note"], "note", None, 50)[0]["data"]["text"] == "from before")
off = keep(PAT)["notes"]
check("*** offered for saving: the ones not showing ***", [(n["text"], n["screen"], n["author"]) for n in off] == [("one", "Kitchen", "Jo"), ("two", "Kitchen", "Jo")], str(off))
top = req("GET", PAT, f"/api/profiles/{scr}/events/note").json()["events"][-1]["id"]
check("the one showing cannot be called saved", keep(PAT, notes=[off[0]["id"], top])["notes"] == 1)
rewind(saved_at="screen_notes")
check("*** saved, a day later: gone; the others are not ***", shown() == ["from before", "two", "three"], str(shown()))
rewind(created_at="screen_notes")
check("*** nobody saved it: 30 days after it was replaced; the one showing stays, however old ***", shown() == ["from before", "three"], str(shown()))
note("", via=notes.TAKEN_DOWN)
rewind(created_at="screen_notes")
last = req("GET", PAT, f"/api/profiles/{scr}/events/note").json()["events"][-1]
check("*** taken down: the words go in time, and an older note does not come back in their place ***",
      last["data"].get("via") == notes.TAKEN_DOWN and "three" not in shown(), str(shown()))
check("a screen taken away takes its notes", req("DELETE", PAT, f"/api/profiles/{scr}").status_code == 200 and appmod.store.list_events(PAT, scr, "note", 9)["total"] == 1)

section("nothing one person sends another is kept with no end to it")
with appmod.store._tx() as cur:
    cur.execute("SELECT DISTINCT stream FROM events WHERE data LIKE '%Nice word%' OR data LIKE '%busy today%' OR data LIKE '%three%'")
    check("*** no words of a message or a note are in the log ***", cur.fetchall() == [])

section("*** a notice lasts as long as the game waits for them (row 2.736) ***")
appmod._turn_watch.clear()
w = start(PAT, robin).json() if not games(PAT)["games"] else next(x for x in games(PAT)["games"] if x["id"] == r1["id"])
w = move(PAT, w, do="take", source="deck").json(); w = move(PAT, w, do="throw", card=w["hand"][0]["id"], lay=[]).json()
turn = lambda: [e for e in letters(PAT, robin) if e["kind"] == "your-turn"]  # noqa: E731
check("Robin is told", len(turn()) == 1)
with appmod.store._tx() as cur:
    cur.execute("SELECT notice FROM turn_games WHERE id=?", (w["id"],)); n0 = json.loads(cur.fetchone()[0])
    cur.execute("UPDATE turn_games SET updated_at=?, notice=? WHERE id=?", (appmod._iso_in_days(-T.KEEP_DAYS + 1), json.dumps({**n0, "at": appmod._iso_in_days(-T.KEEP_DAYS + 1)}), w["id"]))
appmod._tidied[0] = float("-inf")
check("*** weeks later, the game still waiting: still there ***", len(turn()) == 1)
g = next(x for x in games(PAT, robin)["games"] if x["id"] == w["id"])
g = move(PAT, g, person=robin, do="take", source="deck").json()
check("Robin takes a card: still Robin's turn, still there, and marked seen", len(turn()) == 1
      and turn()[0]["id"] in req("GET", PAT, f"/api/people/{robin}/state/notifySeen").json()["data"]["ids"])
req("DELETE", PAT, f"/api/people/{robin}/turn-games/{w['id']}")
gone = turn() == []
with appmod.store._tx() as cur:
    cur.execute("SELECT COUNT(*) FROM turn_games WHERE id=? AND notice IS NOT NULL", (w["id"],))
    check("*** the game ended: the notice went with it ***", gone and cur.fetchone()[0] == 0)
    cur.execute("SELECT COUNT(*) FROM events WHERE kind='your-turn'")
    check("*** and none of them was ever in the log ***", cur.fetchone()[0] == 0)

section("*** the days themselves ***")
with appmod.store._tx() as cur:
    cur.execute("UPDATE turn_games SET updated_at='2026-01-01T00:00:00+00:00'")
    cur.execute("UPDATE chat_messages SET created_at='2026-01-01T00:00:00+00:00' WHERE conv=?", (chats.conversation(me[PAT], me[SAM]),))
appmod._tidied[0] = __import__("time").monotonic()
check("past its time, it is not shown even before it is removed", games(PAT)["games"] == [] and read(SAM, me[PAT])["messages"] == [])
appmod._tidied[0] = float("-inf")
games(PAT)
with appmod.store._tx() as cur:
    cur.execute("SELECT COUNT(*) FROM turn_games"); left_games = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM chat_messages WHERE conv=?", (chats.conversation(me[PAT], me[SAM]),)); left_chat = cur.fetchone()[0]
check("*** and then it is really gone, and newer messages are not ***", (left_games, left_chat) == (0, 0) and len(read(PAT, robin)["messages"]) > 0)
section("*** somebody who took over their own login: nobody plays, writes or reads as the row they left ***")
# Casey is Pat's, and Sam has Casey's card through the connection. Kay takes Casey over. Kay and Sam are not connected.
KAY = "acct-kay"
casey = req("POST", PAT, "/api/people", {"name": "Casey"}).json()["id"]
req("DELETE", PAT, f"/api/people/{card['Sam']}/link")
tok = req("POST", PAT, "/api/connect/invites", {"shares": [{"person_id": me[PAT], "messages": True}, {"person_id": casey, "messages": True}]}).json()["token"]
assert req("POST", SAM, "/api/invites/accept", {"token": tok}).status_code == 200
sams = next(p["id"] for p in c.get("/api/people", headers=H(SAM)).json()["people"] if p["name"] == "Casey")
mine = start(PAT, casey).json()                                     # Pat and Casey, on one login
theirs = start(PAT, next(p["id"] for p in games(PAT, casey)["people"] if p["name"] == "Sam"), person=casey).json()   # Casey and Sam, Casey first
sent = req("POST", SAM, f"/api/people/{me[SAM]}/chats/{sams}", {"text": "hello Casey"})
check("before: Sam can write to Casey, and Casey has a game with each", sent.status_code == 200 and "id" in mine and "id" in theirs, sent.text)
tok = req("POST", PAT, f"/api/people/{casey}/invites", {}).json()["token"]
assert req("POST", KAY, "/api/invites/accept", {"token": tok}).status_code == 200


def rows(table):
    with appmod.store._tx() as cur:
        cur.execute(f"SELECT COUNT(*) FROM {table}")
        return cur.fetchone()[0]


before = (rows("turn_games"), rows("chat_messages"), rows("events"))
r = req("POST", SAM, f"/api/people/{me[SAM]}/chats/{sams}", {"text": "are you there"})
check("*** a message to the old copy is refused, and says why ***", r.status_code == 409 and "Casey has their own login now" in r.text, r.text)
check("...by their own id too", req("POST", SAM, f"/api/people/{me[SAM]}/chats/{casey}", {"text": "x"}).status_code == 409)
r = start(SAM, sams)
check("*** and so is a game ***", r.status_code == 409 and "own login" in r.text, r.text)
check("they are not offered to start with", "Casey" not in [p["name"] for p in games(SAM)["people"]])
ch = req("GET", SAM, f"/api/people/{me[SAM]}/chats").json()
old = next(x for x in ch["chats"] if x["id"] == casey)
check("what was said can still be read, with why nothing more can be", old["may"] is False and "own login" in old["why"]
      and "Casey" not in [p["name"] for p in ch["people"]]
      and "own login" in req("GET", SAM, f"/api/people/{me[SAM]}/chats/{casey}").json()["why"], old)
r = move(PAT, theirs, person=casey, do="take", source="deck")
check("*** the login that made them cannot move as them in a game already open ***", r.status_code == 409 and "own login" in r.text, r.text)
check("*** ...nor end it, nor mark their messages as read ***", req("DELETE", PAT, f"/api/people/{casey}/turn-games/{theirs['id']}").status_code == 409
      and req("PUT", PAT, f"/api/people/{casey}/chats/{me[SAM]}/seen", {"id": 1}).status_code == 409
      and appmod.store.turn_game(theirs["id"])["ended_at"] is None and appmod.store.turn_game(theirs["id"])["version"] == theirs["version"])
r = move(PAT, mine, do="take", source="deck")
check("nor can anybody move against the row they left", r.status_code == 409 and "Casey" in r.text, r.text)
r = req("POST", SAM, f"/api/people/{casey}/recommendations", {"link": "https://youtu.be/dQw4w9WgXcQ"})
check("*** nor is a song or video sent to the old copy, which is a message too ***", r.status_code == 409 and "Casey has their own login now" in r.text, r.text)
check("*** nothing of any of that was kept ***", (rows("turn_games"), rows("chat_messages"), rows("events")) == before)
check("the other player may still end it", req("DELETE", SAM, f"/api/people/{me[SAM]}/turn-games/{theirs['id']}").json().get("ended") == "me")
r = req("POST", PAT, f"/api/people/{me[PAT]}/chats/{casey}", {"text": "well done"})
kay = c.get("/api/people", headers=H(KAY)).json()["people"][0]["id"]
got = req("GET", KAY, f"/api/people/{kay}/chats").json()["chats"]
check("*** Pat, who handed them over, reaches the new login from the same card ***", r.status_code == 200 and got and got[0]["last"]["text"] == "well done", r.text)
check("a stranger asking about any of them is still told nothing", req("POST", STR, f"/api/people/{me[STR]}/chats/{casey}", {"text": "x"}).status_code == 404)

req("DELETE", PAT, f"/api/people/{robin}")
check("removing a person removes their games", appmod.store.turn_games_of(robin) == [] and all(x["id"] != r1["id"] for x in games(PAT)["games"]))

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
