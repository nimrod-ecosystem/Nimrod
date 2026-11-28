"""consent.py - A CLONED VOICE NEEDS A CONSENT RECORD (note GU 3, row 2.308; Mike: "voice cloning would be nice", and the GU
addendum: "I could try cloning my voice first").

The rules chat proposed and Code agreed (answers_gu_gv_gw_20261127.md), each enforced here rather than written down:
  * A CONSENT RECORD PER CLONED VOICE: whose voice it is, who agreed, when, and how to withdraw. A voice without a valid
    record is not loaded at all. Default: no cloned voices (the program is started without a voices folder).
  * WITHDRAWN MEANS GONE: a record with `withdrawn_on` set is never loaded again, whatever else it says.
  * ITS USES ARE ITS OWN: a record lists what the voice may be used for. This program speaks only on the screen of the
    computer it runs on, so a voice is loaded only when its record allows 'this-screen'. Speaking as the person to anybody
    else (a call, a message) is a separate use ('calls', 'others') that this program never serves; listing it only says the
    person agreed to it, for whatever does serve it later, with its own check.
  * IT STAYS ON THIS COMPUTER: the reference recording is read from the folder given and never sent anywhere; /health lists
    a voice's id only, not whose it is.
  * THE WATERMARK IS KEPT: Chatterbox adds Resemble AI's watermark to every sound; nothing here removes it.

A voices folder holds one folder per voice:
    <voices>/<id>/reference.wav     a short, clean recording of the voice (about 5 to 10 seconds)
    <voices>/<id>/consent.json      {"whose": "...", "agreed_by": "...", "agreed_on": "YYYY-MM-DD",
                                     "withdraw_how": "...", "uses": ["this-screen"], "withdrawn_on": null}
The id is the folder's name: letters, digits, dash and underscore. Pure apart from reading the folder.
"""
from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path

USES = ('this-screen', 'calls', 'others')
ID_RE = re.compile(r'^[A-Za-z0-9_-]{1,40}$')
DATE_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
CLONE_PREFIX = 'clone-'      # how a cloned voice is named to a page: clone-<id>


def check_record(rec) -> str:
    """'' when a consent record is valid for this program, else why not. PURE."""
    if not isinstance(rec, dict):
        return 'the consent record is not a JSON object'
    for k in ('whose', 'agreed_by', 'withdraw_how'):
        if not isinstance(rec.get(k), str) or not rec[k].strip():
            return f'the consent record has no {k}'
    on = rec.get('agreed_on')
    if not isinstance(on, str) or not DATE_RE.match(on):
        return 'the consent record has no agreed_on date (YYYY-MM-DD)'
    try:
        if date.fromisoformat(on) > date.today():
            return 'the consent record is dated in the future'
    except ValueError:
        return 'the consent record’s agreed_on is not a real date'
    if rec.get('withdrawn_on'):
        return 'consent was withdrawn'
    uses = rec.get('uses')
    if not isinstance(uses, list) or not uses or any(u not in USES for u in uses):
        return f'the consent record’s uses must be some of {", ".join(USES)}'
    if 'this-screen' not in uses:
        return 'the consent record does not allow this screen'
    return ''


def read_voices(folder) -> tuple[dict, dict]:
    """({voice id: reference path}, {folder name: why it was not loaded}) for a voices folder; nothing for none."""
    ok, refused = {}, {}
    if not folder:
        return ok, refused
    root = Path(folder)
    if not root.is_dir():
        return ok, {'(folder)': f'no folder at {root}'}
    for d in sorted(p for p in root.iterdir() if p.is_dir()):
        if not ID_RE.match(d.name):
            refused[d.name] = 'a voice folder’s name is letters, digits, dash and underscore'
            continue
        ref = d / 'reference.wav'
        if not ref.is_file():
            refused[d.name] = 'no reference.wav'
            continue
        try:
            rec = json.loads((d / 'consent.json').read_text(encoding='utf-8'))
        except FileNotFoundError:
            refused[d.name] = 'no consent.json'
            continue
        except (OSError, ValueError):
            refused[d.name] = 'consent.json is not readable JSON'
            continue
        why = check_record(rec)
        if why:
            refused[d.name] = why
            continue
        ok[CLONE_PREFIX + d.name] = str(ref)
    return ok, refused
