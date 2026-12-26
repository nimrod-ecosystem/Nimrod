"""turn_games.py - A GAME THAT WAITS: two people, each in their own time, from any two houses (row 2.717).

Mike, 2026-12-22, about Word Hands: play it with somebody in another house, where "even a few seconds between her taking
her turn, or even a few minutes" is fine, and nobody installs anything. So the game is kept HERE, and each side asks for
it over the ordinary site. Pure: no database, no network. The routes are app.py's; the table is db.py's `turn_games`.

NOT `game_rooms.py`: a room lives in memory while both people are connected, and is gone when the server restarts. This
one has to be there tomorrow.

THE SERVER DEALS, AND EACH PLAYER IS SENT ONLY THEIR OWN HAND (`view`). If the whole game lived in either browser, that
browser would hold the other person's cards, and the pile to come.

WHAT IS CHECKED HERE: whose turn it is, that a card is really in the hand, that a hand laid in words uses each card once,
and the points. WHAT IS NOT: whether the words are words. The word lists live in the page (client/word_hands.js, several
hundred thousand words, with each screen's own held-back ones), and a second copy here would drift from them. Argued: FOR
checking, somebody with a changed page could go out on nonsense. AGAINST, and it decides it: these are two people who
chose to connect with each other, every word is shown to both at the count, and a person may already count a word the
list turned down (`word_contest.js`).

A TURN ENDS THE MOMENT ITS CARD IS THROWN (Mike: "if whoever's turn it was has already thrown down their card, you
shouldn't really have to wait"). For the same reason the next hand is dealt as soon as a round is counted: whoever starts
it may, while the other is still reading the scores.
"""
from __future__ import annotations

import random
import re

GAMES = {"word_hands": "Word Hands"}

# HOW LONG ANYTHING WAITS HERE (Mike, 2026-12-23: "we don't save the turn forever. We just take it and wait"). A round's
# cards and words go when the next round is counted: by then both have played on past it. A game nobody has touched for this
# many days is removed, finished or not. The messages beside it (chats.py) go after the same time, so there is one number to
# tell people. WHY 30: long enough for a holiday or a stay in hospital with a turn waiting. AGAINST: 7 keeps less, and loses
# the game of two people who play at weekends; keeping an unfinished game for good never loses one, and is what he said no to.
KEEP_DAYS = 30

# The same cards and hand sizes as client/word_hands.js (DECK, FIRST_HAND, LAST_HAND), which argues them.
# test_turn_games.py reads that file and fails when the two differ.
DECK = {"a": 9, "b": 2, "c": 3, "d": 4, "e": 12, "f": 2, "g": 3, "h": 3, "i": 8, "j": 1, "k": 2, "l": 5, "m": 3,
        "n": 6, "o": 8, "p": 3, "q": 1, "r": 6, "s": 5, "t": 6, "u": 4, "v": 1, "w": 2, "x": 1, "y": 3, "z": 1}
FIRST_HAND = 3
LAST_HAND = 10
WORD_MAX = LAST_HAND + 1    # a whole hand, and the one card that is two letters (Qu)
DOUBTS_MAX = 200           # far more than two people would argue about; stops a changed page from filling the row
POINTS_MAX = 99            # two digits, as the page's own "what each letter is worth" reads (word_hands.js readPoints)


class Refused(ValueError):
    """A move that is not one. `status` 409: the game has moved on, read it again. 400: it never was one."""

    def __init__(self, detail: str, status: int = 400):
        super().__init__(detail)
        self.detail, self.status = detail, status


def clean_points(raw) -> dict:
    """What each letter is worth, from the page of whoever started the game: all 26, each 0 to POINTS_MAX."""
    if not isinstance(raw, dict) or set(raw) != set(DECK):
        raise Refused("The letters' points did not arrive. Try again.")
    out = {}
    for f, v in raw.items():
        if isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= POINTS_MAX:
            raise Refused("A letter is worth 0 to %d points." % POINTS_MAX)
        out[f] = v
    return out


def new_game(*, points, last_hand=LAST_HAND, rand: random.Random) -> dict:
    """A game with its first hand dealt. Side 0 is whoever started it, and plays first."""
    if isinstance(last_hand, bool) or not isinstance(last_hand, int) or not FIRST_HAND <= last_hand <= LAST_HAND:
        raise Refused("A game ends with a hand of %d to %d cards." % (FIRST_HAND, LAST_HAND))
    g = {"sizes": list(range(FIRST_HAND, last_hand + 1)), "round": -1, "points": clean_points(points),
         "players": [{"total": 0}, {"total": 0}], "rounds": []}
    _deal(g, rand)
    return g


def _deal(g: dict, rand: random.Random) -> None:
    """The next hand, one card bigger. The two take it in turns to go first: going first is a small advantage."""
    g["round"] += 1
    faces = [f for f, n in DECK.items() for _ in range(n)]
    rand.shuffle(faces)
    # Numbered AFTER the shuffle, so a card's number says nothing about its letter.
    deck = [{"id": i, "f": f} for i, f in enumerate(faces)]
    n = g["sizes"][g["round"]]
    for p in g["players"]:
        p.update(hand=[deck.pop() for _ in range(n)], turns=0, did=None, lay=[])
    g.update(pile=[deck.pop()], deck=deck, turn=g["round"] % 2, phase="take", out=None)


def _my_turn(g: dict, side: int, phase: str) -> dict:
    if g["phase"] == "over":
        raise Refused("That game is over.", 409)
    if g["turn"] != side or g["phase"] != phase:
        raise Refused("The game has moved on.", 409)
    return g["players"][side]


def take(g: dict, side: int, source: str, rand: random.Random) -> None:
    p = _my_turn(g, side, "take")
    if source == "pile":
        card = g["pile"].pop()          # never empty here: a turn ends by throwing onto it
        p["did"] = {"took": card["f"]}
    elif source == "deck":
        if not g["deck"]:
            # The deck ran out: the thrown cards, all but the top one, are shuffled and drawn from again.
            g["deck"], g["pile"] = g["pile"][:-1], g["pile"][-1:]
            rand.shuffle(g["deck"])
        if not g["deck"]:
            raise Refused("There are no new cards left. Take the one that was thrown.")
        card = g["deck"].pop()
        p["did"] = {"took": None}
    else:
        raise Refused("Take a new card, or the one that was thrown.")
    p["hand"].append(card)
    g["phase"] = "play"


def _laid(hand: list[dict], lay) -> list[list[int]]:
    """The words laid, as lists of card numbers: each card in the hand, none used twice, no word of one card."""
    have = {c["id"] for c in hand}
    out, used = [], set()
    if not isinstance(lay, list) or len(lay) > len(hand):
        raise Refused("Those words did not arrive. Try again.")
    for ids in lay:
        if not isinstance(ids, list) or not 2 <= len(ids) <= len(hand):
            raise Refused("Those words did not arrive. Try again.")
        for i in ids:
            if isinstance(i, bool) or not isinstance(i, int) or i not in have or i in used:
                raise Refused("Those words use a card that is not in the hand.")
            used.add(i)
        out.append(list(ids))
    return out


def throw(g: dict, side: int, card: int, lay, rand: random.Random) -> None:
    """Throw a card, which ends the turn. `lay`: the words in what is left. Every card in a word is going out."""
    p = _my_turn(g, side, "play")
    at = next((i for i, c in enumerate(p["hand"]) if c["id"] == card and not isinstance(card, bool)), None)
    if at is None:
        raise Refused("That card is not in the hand.")
    left = p["hand"][:at] + p["hand"][at + 1:]
    words = _laid(left, lay)
    thrown = p["hand"][at]
    p["hand"], p["lay"] = left, words
    p["turns"] += 1
    g["pile"].append(thrown)
    out = sum(len(w) for w in words) == len(left)
    if out and g["out"] is None:
        g["out"] = side
    p["did"] = {**(p["did"] or {"took": None}), "threw": thrown["f"], "out": out}
    if g["out"] is not None and g["out"] != side:
        _count(g, rand)                 # the other went out, and this was the last turn
    else:
        g.update(turn=1 - side, phase="take")


def _count(g: dict, rand: random.Random) -> None:
    """Each hand's points in words, less the cards left over, and never below nothing (client/word_hands.js `count`)."""
    pts = g["points"]
    hands = []
    for p in g["players"]:
        face = {c["id"]: c["f"] for c in p["hand"]}
        words = [[face[i] for i in w] for w in p["lay"]]
        used = {i for w in p["lay"] for i in w}
        left = [c["f"] for c in p["hand"] if c["id"] not in used]
        points = max(0, sum(pts[f] for w in words for f in w) - sum(pts[f] for f in left))
        p["total"] += points
        hands.append({"words": words, "left": left, "points": points, "total": p["total"]})
    # Only the round just counted is kept in full; the ones before it leave their place in the list, and nothing else.
    g["rounds"] = [None] * len(g["rounds"])
    g["rounds"].append({"out": g["out"], "hands": hands, "did": [p["did"] for p in g["players"]]})
    if g["round"] + 1 < len(g["sizes"]):
        _deal(g, rand)
    else:
        for p in g["players"]:
            p.update(hand=[], lay=[])
        g.update(deck=[], phase="over")


def doubt(g: dict, side: int, word) -> None:
    """Say that a word should not count, or take that back (Mike, 2026-12-26: a contest button for a word the game accepted).
    It is out when BOTH have said so; the page leaves it out from then on (client/word_hands_friend.js `agreedOut`). Points
    already counted stay. Not a turn: either may, whoever's turn it is, for as long as the game is going."""
    if not isinstance(word, str) or not re.fullmatch("[a-z]{2,%d}" % WORD_MAX, word):
        raise Refused("That word did not arrive. Try again.")
    doubts = g.setdefault("doubts", {})
    said = set(doubts.get(word, [])) ^ {side}
    if said:
        if word not in doubts and len(doubts) >= DOUBTS_MAX:
            raise Refused("That is as many words as one game can keep a note of.")
        doubts[word] = sorted(said)
    else:
        doubts.pop(word, None)


def agreed_out(g: dict) -> dict:
    """The words both said should not count, for the next game between the same two."""
    return {w: s for w, s in g.get("doubts", {}).items() if len(s) == 2}


def whose(g: dict) -> int | None:
    """Whose turn it is, or None once the game is over."""
    return None if g["phase"] == "over" else g["turn"]


def _turned(pair: list, side: int) -> list:
    return [pair[side], pair[1 - side]]


def view(g: dict, side: int) -> dict:
    """The game as one player may see it: themselves first, their own hand, and only HOW MANY cards the other holds."""
    me, them = g["players"][side], g["players"][1 - side]

    def seen(p: dict) -> dict:
        return {"total": p["total"], "turns": p["turns"], "did": p["did"], "cards": len(p["hand"])}

    def flip(i):
        return None if i is None else (0 if i == side else 1)

    return {"round": g["round"], "sizes": g["sizes"], "points": g["points"], "phase": g["phase"],
            "turn": flip(whose(g)), "out": flip(g["out"]), "hand": me["hand"], "top": g["pile"][-1] if g["pile"] else None,
            "deck_left": len(g["deck"]), "players": [seen(me), seen(them)],
            "doubts": [{"word": w, "by": "both" if len(s) == 2 else "me" if side in s else "them"} for w, s in g.get("doubts", {}).items()],
            "rounds": [{"out": flip(r["out"]), "hands": _turned(r["hands"], side), "did": _turned(r["did"], side)}
                       if r else None for r in g["rounds"]]}
