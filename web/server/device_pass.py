"""device_pass.py - ONE PERSON'S GAME RESULTS PASSED BETWEEN THEIR OWN DEVICES (row 2.767, beta). Pure: no database, no
network. The route is app.py's; the tables are db.py's `pass_devices` and `pass_letters`. Tested: test_device_pass.py.

Mike, 2026-12-24: "I would like a good way to go back and forth between the computer score-wise, computer and phone, and have
like my scores and stats saved on each without saving on the website".

THE SITE CARRIES, IT DOES NOT KEEP, as with scores between friends (score_pass.py) and messages (chats.py). Each device holds
its own whole copy (client/device_pass.js). A new result waits here for each of the person's other devices, and is deleted as
soon as that device says it has it written down.
  * ON UNLESS THEY CHOSE OTHERWISE (row 2.768; off until chosen before). Mike, 2026-12-24: "I think the default would be to save it across
    all devices". AGAINST: results of somebody who never asked pass through here. FOR, and it decides it: they are deleted once collected,
    with one device nothing is sent at all, and scores that stay behind on the other device read as lost. Every choice already made
    holds: stopped, or "This device only" picked, or kept with us or in the log, is not on. The choice is in their own row, read
    here on every request, as "with us" is (storage_line.py rule 4), and turning it off deletes what is waiting.
  * One that nobody collects is deleted after KEEP_DAYS, with the device it was for. A device that comes back later joins
    again, under a new `joined`, and the others then send it everything afresh, so nothing is missing.
AGAINST carrying at all: for as long as it waits, it is on the site. The other ways: a folder in the person's Google Drive, which
a phone's browser cannot open; or straight from device to device, which needs both open at the same moment.

A ROW IS CHECKED LIKE ANY HISTORY ROW: game results only, and storage_line.check_rows' sizes and content rules.
"""
from __future__ import annotations

import re

import storage_line
import turn_games

PASS_FIELD = "gamesPass"            # in the person's storage_line.HISTORY_KEY row; client/device_pass.js has the same
STREAM = "gameplay"                 # the only kind passed so far
# As long as anything else waits here. FOR longer: somebody away for a season. AGAINST: it is kept that much longer, and a device
# that comes back is sent everything again anyway.
KEEP_DAYS = turn_games.KEEP_DAYS
# HOW MANY DEVICES ONE PERSON CAN HAVE JOINED. Each waits for its own copy, and a private window or a cleared browser is a new
# device every time. Eight is a phone, a tablet, two computers and four screens; past it, the one seen longest ago leaves.
DEVICES_MAX = 8
# Letters handed over in one answer. One is at most HISTORY_POST_MAX rows, about 60 KB of ordinary results. A page asks again
# until there are none.
LETTERS_AT_ONCE = 5
# "Seen" is written down at most this often, so a screen that is on all day does not write a row at every look.
SEEN_EVERY_S = 3600

# HOW MUCH MAY WAIT FOR ONE DEVICE. A private window that is closed again is a device nobody opens, and each was left everything the
# person has, for KEEP_DAYS. A million characters is about 3,000 finished rounds, more than a season away. Past it the others
# keep the rest, and are told when there is room.
WAIT_MAX = 1_000_000

DEVICE = re.compile(r"^d[a-z0-9]{8}$")                       # = client/history_place.js deviceTag
SCOPE = re.compile(r"^[A-Za-z0-9._~-]{1,160}$")              # what the results are filed under on the device they come from


def is_on(place_doc) -> bool:
    """client/device_pass.js passWanted is the same rule."""
    doc = place_doc if isinstance(place_doc, dict) else {}
    if isinstance(doc.get(PASS_FIELD), bool):
        return doc[PASS_FIELD]
    return doc.get("games") not in ("device", "us", "log")


def check_letter(scope: str, rows) -> None:
    """Raises storage_line.Refused on anything that is not a batch of game results."""
    if not SCOPE.match(scope or ""):
        raise storage_line.Refused(400, "That is not something game results are filed under.")
    storage_line.check_rows(STREAM, rows)
    if any(not isinstance(r.get("at"), str) or len(r["at"]) > 40 for r in rows):
        raise storage_line.Refused(400, "Each result needs when it happened.")
