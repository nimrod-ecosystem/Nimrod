"""relay_bell.py - THE BELL THAT WAKES THE COORDINATOR (row 2.731). Tested: test_team_room.py. Beta, and OFF unless set up.

The team room's posts wait until an AI looks. The coordinator (Relay) runs in Claude's cloud and nothing there is watching
the room, so the owner can press "Send and wake Relay": the site calls the address Claude gives a scheduled task with an
"API trigger", and that starts a run which reads the room and answers in it.

CHECKED FIRST: webpush.py tells a person's own devices, and hub.py tells open pages. Neither reaches a program in a cloud.

  1. OFF UNTIL BOTH SETTINGS ARE THERE: NIMROD_RELAY_URL and NIMROD_RELAY_TOKEN, in the hosting dashboard (never in this
     repo). Without them the page shows no such button, and nothing is ever called.
  2. IT CALLS ONE KIND OF ADDRESS ONLY (URL_RE), so a mistyped setting cannot send the token to somebody else.
  3. WHAT IS SENT IS ONE FIXED SENTENCE (TEXT). No words from a post, no name, no account. The run reads the room itself,
     with a key that opens only the room.
  4. ONLY THE OWNER'S OWN PRESS RINGS IT. An AI's post never does, so two AIs cannot wake each other in a circle.

Each run uses the owner's Claude plan. The call and its limits: platform.claude.com/docs/en/api/claude-code/routines-fire
(read 2026-12-23; marked experimental there, so it may change).
"""
from __future__ import annotations

import os
import re

URL_ENV, TOKEN_ENV = "NIMROD_RELAY_URL", "NIMROD_RELAY_TOKEN"
URL_RE = re.compile(r"https://api\.anthropic\.com/v1/claude_code/routines/[A-Za-z0-9_\-]+/fire")
TEXT = "There is a new post for you in the team room."
# Claude's own limit for one task: thirty starts an hour. Counted here too, so a stuck button stops at the same place.
LIMIT, WINDOW_S = 30, 3600.0
# Seconds. The answer comes once the run is created, not when it ends; somebody is waiting on the press.
TIMEOUT_S = 10.0
RUNG, FAILED, BUSY, OFF = "rung", "failed", "busy", "off"


def settings() -> tuple[str, str] | None:
    """(address, token), or None while it is not set up, or not set up right."""
    url, token = (os.environ.get(k, "").strip() for k in (URL_ENV, TOKEN_ENV))
    return (url, token) if token and URL_RE.fullmatch(url) else None


def ready() -> bool:
    return settings() is not None


def http_post(url: str, headers: dict, body: dict) -> int:
    """The real call. The status, or 0 when nothing answered. No redirect is followed: the token goes to one place."""
    import httpx
    try:
        return httpx.post(url, headers=headers, json=body, timeout=TIMEOUT_S, follow_redirects=False).status_code
    except httpx.HTTPError:
        return 0


def ring(post=None) -> str:
    """Wake the coordinator. Not tried again by itself: each call that works starts another run."""
    s = settings()
    return OFF if s is None else call(*s, TEXT, post)


def call(url: str, token: str, text: str, post=None) -> str:
    """Start one Claude task by its address. Only that kind of address (rule 2). handoffs.py rings each AI's through here."""
    if not URL_RE.fullmatch(url or ""):
        return OFF
    status = (post or http_post)(url, {"Authorization": f"Bearer {token}", "anthropic-version": "2026-10-21"}, {"text": text})
    return RUNG if status == 200 else BUSY if status == 429 else FAILED
