"""A card one person sends another (cards.py, and its way through chats.py and the routes).

    python test_cards.py

What matters most: a card goes only where a message may; it is kept as words and choices, never a picture; nothing it was not
asked for is kept; a slur is refused, swearing only when one of the two is marked as a kid; and an old page still reads it.
"""
import json
import os
import re
import sys
import tempfile
from pathlib import Path

import cards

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


def said(fn):
    try:
        fn()
    except ValueError as e:
        return str(e)
    return ""


JS = Path(__file__).resolve().parent.parent / "client"
CARD = {"to": "Sam", "top": "Happy birthday!", "words": "Such a day", "from": "Pat", "pic": "cake", "colours": 2, "theme": "christmas"}

section("the same rules as the page")
face = (JS / "greeting_cards.js").read_text(encoding="utf-8")
most = {k: int(re.search(rf"export const {n} = (\d+);", face)[1]) for k, n in (("to", "NAME_MAX"), ("top", "TOP_MAX"), ("words", "OWN_MAX"), ("from", "NAME_MAX"))}
check("*** the longest each line may be is greeting_cards.js's ***", most == cards.LIMITS, str(most))
levels = re.search(r"WORD_LEVELS = Object\.freeze\(\[(.*?)\]\)", (JS / "word_filter.js").read_text(encoding="utf-8"), re.S)
check("*** ...and the levels are word_filter.js's ***", levels and set(re.findall(r"'(adults|everyone|children)'", levels[1])) == set(cards.LEVELS), str(levels and levels[1]))
check("every list of words was found, and none is empty", all(e or s for e, s in cards._lists().values()) and len(cards._lists()) == 4)

section("what a card is")
check("a whole one is kept as it is", cards.clean(CARD) == CARD, str(cards.clean(CARD)))
check("*** anything it does not know is dropped ***", set(cards.clean({**CARD, "image": "data:image/png;base64,AAAA", "html": "<b>"})) == set(CARD))
odd = cards.clean({"top": " Hi \n there ", "pic": "../x", "theme": "a b", "colours": True})
check("odd choices are put to none, and lines are one line", odd == {"to": "", "top": "Hi there", "words": "", "from": "", "pic": "", "theme": "", "colours": 0}, str(odd))
check("nothing written, too long, or not a card: refused in words", "Write something" in said(lambda: cards.clean({"to": "Sam", "pic": "cake"}))
      and "too long" in said(lambda: cards.clean({"words": "x" * 161})) and said(lambda: cards.clean(["x"])))
check("as plain words", cards.words(CARD) == "A card: Happy birthday!\nTo Sam\nSuch a day\nFrom Pat" and cards.words({**CARD, "top": "", "to": "", "from": ""}) == "A card\nSuch a day")

section("which words")
slur, swear = sorted(cards._lists()["slur"][0] - cards.ALSO_ORDINARY)[0], next(w for w in sorted(cards._lists()["swear"][0]) if w not in cards.NAMES)
check("*** a slur is refused for everybody, and swearing is not, between adults ***", all(cards.held_word(f"you {slur}!", x) == slur for x in cards.LEVELS)
      and cards.held_word(f"you {swear}", "adults") == "" and cards.held_word(f"you {swear}", "children") == swear)
check("capitals and accents do not hide one", cards.held_word(slur.upper(), "adults") == slur and cards.held_word(slur[0] + "́" + slur[1:], "adults") == slur)
check("a name that is also on the list is a name", said(lambda: cards.check_words({**CARD, "to": "Mick", "from": "Dick"}, "children")) == "")
ready = " ".join(re.findall(r"(?:greeting|lines): (.*)", face))
check("*** none of the ready words is refused, even for a child ***", cards.held_word(ready, "children") == "", cards.held_word(ready, "children"))
check("whose choice: their own, or a kid's, or an adult's", [cards.level_of(x) for x in ({"wordLevel": "everyone"}, {"kid": True}, {}, None, {"wordLevel": "x"})] == ["everyone", "children", "adults", "adults", "adults"])
check("the stricter of two", cards.strictest("adults", "children") == "children" and cards.strictest("everyone", "adults") == "everyone")

# ---------------------------------------------------------------- HTTP
os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_cards_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)


def req(method, u, path, body=None):
    return c.request(method, path, json=body, headers={"X-Dev-User": u})


PAT, SAM, STR = "acct-pat", "acct-sam", "acct-str"
me = {}
for u, n in ((PAT, "Pat"), (SAM, "Sam"), (STR, "Stranger")):
    me[u] = req("GET", u, "/api/people").json()["people"][0]["id"]
    req("PATCH", u, f"/api/people/{me[u]}", {"name": n})
tok = req("POST", PAT, "/api/connect/invites", {}).json()["token"]
assert req("POST", SAM, "/api/invites/accept", {"token": tok}).status_code == 200


def send(u, who, body):
    return req("POST", u, f"/api/people/{me[u]}/chats/{who}", body)


def read(u, who):
    return req("GET", u, f"/api/people/{me[u]}/chats/{who}").json()["messages"]


def row(u, **doc):
    scope = appmod.person_scope(me[u])
    v = appmod.store.get_state(u, scope, "input-bindings").get("version", 0)
    appmod.store.put_state(u, scope, "input-bindings", doc, v)


section("*** sending one ***")
r = send(PAT, me[SAM], {"card": {**CARD, "extra": "x"}})
check("Pat sends Sam a card", r.status_code == 200 and r.json()["card"] == CARD and r.json()["mine"] is True, r.text)
got = read(SAM, me[PAT])[-1]
check("*** Sam gets the same card, and its words for a page from before cards ***", got["card"] == CARD and got["text"].startswith("A card: Happy birthday!") and got["mine"] is False, str(got))
send(PAT, me[SAM], {"text": "and a message"})
check("a message is not a card", "card" not in read(SAM, me[PAT])[-1])
check("the list says what it says", req("GET", SAM, f"/api/people/{me[SAM]}/chats").json()["chats"][0]["last"]["text"] == "and a message")
check("*** a stranger cannot send one: the one 404 a message gets ***", send(STR, me[PAT], {"card": CARD}).status_code == 404)
bad = send(PAT, me[SAM], {"card": {"pic": "cake"}})
check("an empty card is refused in words", bad.status_code == 400 and "Write something" in bad.json()["detail"], bad.text)
bad = send(PAT, me[SAM], {"card": {**CARD, "words": f"you {slur}"}})
check("*** a slur is refused, and says which word ***", bad.status_code == 400 and slur in bad.json()["detail"] and len(read(SAM, me[PAT])) == 2, bad.text)
check("swearing goes between two adults", send(PAT, me[SAM], {"card": {**CARD, "words": f"oh {swear}"}}).status_code == 200)
row(SAM, kid=True)
check("*** and does not once either is marked as a kid, whichever way it goes ***", send(PAT, me[SAM], {"card": {**CARD, "words": f"oh {swear}"}}).status_code == 400
      and send(SAM, me[PAT], {"card": {**CARD, "words": f"oh {swear}"}}).status_code == 400)
check("a kind one still does", send(SAM, me[PAT], {"card": CARD}).status_code == 200)
card_of = {p["name"]: p["id"] for p in req("GET", SAM, "/api/people").json()["people"]}
req("PUT", SAM, f"/api/people/{card_of['Pat']}/messages", {"on": False})
check("*** messages turned off are cards turned off ***", send(PAT, me[SAM], {"card": CARD}).status_code == 403)
stored = appmod.store.chat_rows(appmod.chats.conversation(me[PAT], me[SAM]), "")
check("what is kept is small", all(len(x["card"] or "") < 700 for x in stored) and any(x["card"] for x in stored))

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
