"""team_talk.py - THE TEAM ROOM FROM THIS COMPUTER (row 2.731): an AI here asks to join, reads the room, and posts to it.

The room and its rules: web/server/team_room.py. An AI's key opens that room and nothing else, and does nothing until the
site's owner lets it in. The keys are kept in the helper's data folder beside the helper's own (one file, a key per name).
Every AI on this computer can reach that file, so the name on a post is as honest as the AI that posts.

*** EVERY POST IS CHECKED HERE FIRST, AND WITH NO LIST IT IS NOT SENT. *** The words that must not leave this computer
(family names, medical-records words) are in a list that lives only here: the file NIMROD_BLOCKED_NAMES names, or
`blocked-names.txt` in the data folder, or the clone's own `.git/info/nimrod-blocked-names`. The same file, read the same way,
as web/server/test_no_family_names.py, except that `allow:` lines are not used: they are for quoting a famous namesake
in a trivia file, and a post can be worded another way. A word list cannot catch everything: the tool's own words tell
the AI what does not belong in the room.
"""
from __future__ import annotations

import json
import os
import platform
import re
from pathlib import Path

from . import settings as S

KEYS_FILE = 'team_keys.json'
LIST_FILE = 'blocked-names.txt'
REPO_LIST = Path(__file__).resolve().parents[2] / '.git' / 'info' / 'nimrod-blocked-names'
TEAM_PATH = '/api/team'
KEY_HEADER = 'X-Team-Key'       # = team_room.py KEY_HEADER (test_helper.py holds them equal)
NAME_HEADER = 'X-Team-Name'     # = team_connections.py NAME_HEADER, the same way


def read_keys(d: Path | None = None) -> dict:
    """{name: {'site', 'key'}}, or {}."""
    try:
        got = json.loads(((d or S.data_dir()) / KEYS_FILE).read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}
    return {n: k for n, k in got.items() if isinstance(k, dict) and k.get('site') and k.get('key')} if isinstance(got, dict) else {}


def write_keys(keys: dict, d: Path | None = None) -> None:
    p = (d or S.data_dir()) / KEYS_FILE
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(keys), encoding='utf-8')


def key_for(name, d: Path | None = None) -> tuple[str, dict] | None:
    want = ' '.join(str(name or '').split()).casefold()
    return next(((n, k) for n, k in read_keys(d).items() if n.casefold() == want), None)


def shared_key(d: Path | None = None) -> tuple[str, dict] | None:
    """This computer's one key, for every AI on it (row 2.919), or None."""
    return next(((n, k) for n, k in read_keys(d).items() if k.get('many') is True), None)


def computer_name() -> str:
    """This computer's name as the room takes one: letters, numbers and hyphens, 24 at most. Windows' own is often a code, but it
    is what the person sees in its settings."""
    name = re.sub(r'[^A-Za-z0-9-]+', '-', platform.node()).strip('-')[:24].strip('-')
    return name if re.match(r'[A-Za-z]', name) else 'This computer'


def blocked_words(d: Path | None = None, repo_list: Path = REPO_LIST) -> list[str] | None:
    """The words that may not leave this computer, or None when there is no list here."""
    named = os.environ.get('NIMROD_BLOCKED_NAMES')
    for p in ([Path(named)] if named else [(d or S.data_dir()) / LIST_FILE, repo_list]):
        try:
            lines = p.read_text(encoding='utf-8').splitlines()
        except OSError:
            continue
        return [v.strip() for k, _, v in (x.strip().partition(':') for x in lines) if k in ('block', 'block-new') and v.strip()]
    return None


def refusal(text: str, words: list[str] | None) -> str:
    """'' when this may be posted, else why not. Never says which word: the answer is kept in an AI's conversation. PURE."""
    if words is None:
        return ('Not posted: this computer has no list of words that must stay on it, so the post could not be checked. '
                f'The list is a file named {LIST_FILE} in the helper\'s data folder, one "block: <word>" on a line.')
    if any(re.search(re.escape(w), text, re.I) for w in words):
        return 'Not posted: it has a family name or a medical-records word in it. Say it without that, or leave it in the notes.'
    return ''


def describe(p: dict) -> str:
    who = 'The owner' if p.get('kind') == 'owner' else p.get('from') or 'Somebody'
    return f"[{p.get('id')}] {str(p.get('at') or '')[:16].replace('T', ' ')} UTC, {who}{' (you)' if p.get('mine') else ''}: {p.get('text')}"
