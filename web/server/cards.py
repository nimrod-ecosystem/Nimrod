"""cards.py - A CARD ONE PERSON SENDS ANOTHER, as part of their conversation (chats.py). Pure. Tested: test_cards.py.

Mike, 2026-12-25: "it could be real cute for like people to send cards back and forth to each other just within Nimrod ...
instead of just sending a message, send it as a card." So a card IS a message: the same route, the same permission
("Messages from them"), the same thirty days, the same saving in the person's own folder. Nothing here decides who may write.

WHAT IS KEPT is the card's words and its choices (which picture, which colors, which background), about 200 letters. Not a
picture of it: the site is a mailbox (storage_line.py), and each device draws the card itself (client/greeting_cards.js).

`words()` is the same card as plain text. It is the message's own text, so a page from before cards, the list of conversations
and a saved copy all still say something.

WHICH WORDS. Slurs are refused on a card. Swearing is fine between adults (Mike, 2026-11-24: "Adults by default", and the site's
own rule for its games), and not when either of the two is marked as a kid. The words are client/word_filter.js's: read from
that file, so there is one list. A message somebody types is not checked, as before; this is only for cards.
  AGAINST checking at all: it is a word list, it can be got round by anybody who wants to, and it can refuse something innocent.
  So it says which word, and the card is still there to change.
"""
from __future__ import annotations

import functools
import re
import unicodedata
from pathlib import Path

# = greeting_cards.js NAME_MAX, TOP_MAX, OWN_MAX, where they are argued.
LIMITS = {"to": 40, "top": 60, "words": 160, "from": 40}
_PIC = re.compile(r"^[a-z][a-z0-9-]{0,40}$")          # artwork.js ART_ID; which pictures there are is the page's business
_THEME = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
COLOURS_MAX = 9                                        # five sets today; a page folds a number it does not have

LEVELS = ("adults", "everyone", "children")            # word_filter.js WORD_LEVELS, the least strict first
_HELD = {"adults": ("slur",), "everyone": ("slur", "swear", "sexual"), "children": ("slur", "swear", "sexual", "adult")}
_FILTER = Path(__file__).resolve().parent.parent / "client" / "word_filter.js"
# On the games' list, and also a name or a food: a game loses nothing by leaving them out, but "Happy birthday, Mick" is a card.
ALSO_ORDINARY = frozenset(("mick", "hebe", "nance", "kraut"))
# Short names that are on the swearing list, allowed where a name goes.
NAMES = frozenset(("dick",))


@functools.lru_cache(maxsize=1)
def _lists() -> dict:
    js = _FILTER.read_text(encoding="utf-8")
    out = {}
    for kind in ("slur", "swear", "sexual", "adult"):
        found = re.search(rf"^  {kind}: `([^`]*)`", js, re.M)
        if not found:
            raise RuntimeError(f"word_filter.js has no {kind} list where cards.py looks for it")
        words = found.group(1).split()
        out[kind] = (frozenset(w for w in words if not w.endswith("*")), tuple(w[:-1] for w in words if w.endswith("*")))
    return out


def level_of(row) -> str:
    """One person's own choice from their row, or the usual one (word_filter.js personWordLevel)."""
    row = row if isinstance(row, dict) else {}
    raw = row.get("wordLevel")
    return raw if raw in LEVELS else "children" if row.get("kid") is True else "adults"


def strictest(*levels: str) -> str:
    return max(levels, key=LEVELS.index)


def held_word(text: str, level: str, ordinary: frozenset = ALSO_ORDINARY) -> str:
    """The first word in `text` that a card at `level` may not carry, or ''."""
    plain = "".join(ch for ch in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(ch))
    for w in re.findall(r"[a-z]+", plain):
        if w in ordinary:
            continue
        for kind in _HELD[level]:
            exact, starts = _lists()[kind]
            if w in exact or w.startswith(starts):
                return w
    return ""


def clean(raw) -> dict:
    """The card as it is kept. Raises ValueError, in words, on what is not one. Anything it does not know is dropped."""
    if not isinstance(raw, dict):
        raise ValueError("That is not a card.")
    out = {}
    for k, most in LIMITS.items():
        v = raw.get(k)
        v = " ".join(v.split()) if isinstance(v, str) else ""
        if len(v) > most:
            raise ValueError(f"One line of the card is too long: {most} characters at most.")     # refused, not cut: notes.py says why
        out[k] = v
    if not (out["top"] or out["words"]):
        raise ValueError("Write something on the card first.")
    pic, theme, colours = raw.get("pic"), raw.get("theme"), raw.get("colours")
    out["pic"] = pic if isinstance(pic, str) and _PIC.match(pic) else ""
    out["theme"] = theme if isinstance(theme, str) and _THEME.match(theme) else ""
    out["colours"] = colours if type(colours) is int and 0 <= colours <= COLOURS_MAX else 0
    return out


def check_words(card: dict, level: str) -> None:
    """Raises ValueError naming the word a card between these two may not carry."""
    for k in LIMITS:
        w = held_word(card[k], level, ALSO_ORDINARY | NAMES if k in ("to", "from") else ALSO_ORDINARY)
        if w:
            raise ValueError(f"“{w}” cannot go on this card. Try another word.")


def words(card: dict) -> str:
    """The card as plain words, top to bottom."""
    return "\n".join(x for x in (f"A card: {card['top']}" if card["top"] else "A card", f"To {card['to']}" if card["to"] else "",
                                 card["words"], f"From {card['from']}" if card["from"] else "") if x)
