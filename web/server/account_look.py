"""The account's own theme (row 2.781): what everybody on the login sees until they, or a screen, choose another.

Mike, 2026-12-24: "like who you're applying it to ... maybe it defaults to account, and then you switch it down to user".
One row for the whole login, kept as the speech checker's is (app.ACCOUNT_SCOPE). It is the last level asked, so a person's,
a dashboard's, a screen's or a device's own theme still wins (client: kiosk.js LOOK_ORDER).

ANY SCREEN ON THE LOGIN MAY CHANGE IT, unlike the speech checker: a theme sends nothing anywhere, and the same screen can
already change a person's theme on every screen of theirs.

A theme's id is short text; which ids are real is the client's to know, and one it does not know is passed over there.
60 characters: the longest id the site makes today is under 40.
"""
from __future__ import annotations

import re

LOOK_ROW = "account-look"
_ID = re.compile(r"^[A-Za-z0-9:_-]{1,60}$")


def clean_look(data) -> dict:
    """A row to save, or ValueError saying what is wrong. No theme is an empty row; unknown fields are dropped."""
    if not isinstance(data, dict):
        raise ValueError("the account's look must be an object")
    theme = data.get("theme")
    if theme is None or theme == "":
        return {}
    if not isinstance(theme, str) or not _ID.fullmatch(theme):
        raise ValueError("that is not a theme")
    return {"theme": theme}


def look_view(data) -> dict:
    """What a GET returns: the saved row, or an empty one when nothing (or nothing readable) was saved."""
    try:
        return clean_look(data) if data else {}
    except ValueError:
        return {}
