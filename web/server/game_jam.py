"""game_jam.py - ADDING UP THE GAME JAM'S VOTES (row 2.767, beta). Pure: the route is app.py's, the read is db.py's
`jam_votes`. Tested: test_game_jam.py.

Several AIs each built a small game; the people who use the site play them and say which ones to keep.

Checked first (register, module catalog, repo): nothing here votes. The nearest are the contests log and the pack reviews,
and both belong to one login. A jam needs one count across logins, so that is the only new part.

A VOTE IS THE PERSON'S OWN ROW, the same rows their settings are in (`jam-votes`), so it is saved, moved and deleted with
them and needed no new table. AGAINST: the count reads everybody's row each time. They are a few hundred bytes each and only
people who voted have one; if the site grows a great deal, this is what to change.

ONLY NUMBERS LEAVE HERE: how many people want each game kept, and how many voted. Never who. With three voters somebody
can work a lot out, which is fine between people choosing games together and is why the page says "votes", not "secret".
"""
from __future__ import annotations

import re

VOTES_KEY = "jam-votes"                       # = web/client/jam_games.js VOTES_KEY
GAME_RE = re.compile(r"^[a-z][a-z0-9_]{0,40}$")   # a module's type
# HOW MANY OF ONE PERSON'S CHOICES ARE COUNTED. A jam is under a dozen games; forty lets several jams pass, and keeps a
# changed page from filling the answer with thousands of invented names.
CHOICES_MAX = 40


def choices(data) -> list[str]:
    """The games one row asks to keep. Anything that is not the shape the page saves is left out."""
    votes = data.get("votes") if isinstance(data, dict) else None
    if not isinstance(votes, dict):
        return []
    return [g for g, on in votes.items() if on is True and isinstance(g, str) and GAME_RE.fullmatch(g)][:CHOICES_MAX]


def tally(rows) -> dict:
    """{"games": {type: people}, "voters": people} from [(profile, data)]. One person voting on two logins (a card for
    them on somebody else's) is one voter: `profile` is the same for both, and a game either asks for counts once."""
    want: dict[str, set] = {}
    for who, data in rows:
        mine = choices(data)
        if mine:
            want.setdefault(who, set()).update(mine)
    games: dict[str, int] = {}
    for mine in want.values():
        for g in mine:
            games[g] = games.get(g, 0) + 1
    return {"games": games, "voters": len(want)}
