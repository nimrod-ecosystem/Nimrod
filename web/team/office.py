"""office.py - THE DEVICE TEAM AS THE AI OFFICE'S NUMBERS (Code notes HD 2 and HB 2; Design's note 82).

The AI office panel (web/client/modules/ai_office.js) has four stations: research, drawing, music, checking. This turns
the job table into what it draws: each station's progress through its current batch, and which station holds a baton.

WHICH STATION A JOB IS AT (`station_of`), by its kind, first match wins:
  * checking: a second device's check (`check:<kind>`) and a reviewer's turn in a flow (`review:` and `approve:`);
  * music:    a kind about sound (music, tone, song, voice, speech, audio);
  * drawing:  a kind about pictures (draw, image, picture, art, symbol);
  * research: everything else (dates, facts, the Kiwix jobs, drafts and runs of research).
  A table, not a rule: a new kind lands at research until it is named here, which is the honest default for a team whose
  jobs so far are all research.

PROGRESS (`office_view`): a station's CURRENT BATCH is its unfinished jobs, plus every job of it that finished after the
oldest unfinished one was added (so a job finished early in the batch still counts, and an earlier batch does not).
Progress is the share of the batch that is finished, 0 to 100. A station with nothing unfinished has no number at all (the
panel draws its worker asleep), rather than 100% forever after its last batch. Argued against "the last day's jobs": a
batch started at 23:50 would split across two days, and a long-finished batch would still count.

WAITING (`waiting`, Mike 2026-11-30: "Maybe AI could hang out there if they're idle or waiting for something"): a station
is waiting when it is running jobs and EVERY job it is running is in line for a baton somebody else holds (the shared
thing). One of its jobs still running without a baton, or with one: it is working. Measured from the line, not guessed.
NOT counted, argued: a `held` job (a check that could neither confirm nor dispute: a person decides). It waits for a person
for as long as nobody looks, and 269 of them came from one run on 2026-11-28, so it would park the research worker at the
break table for weeks; an open job nobody has taken yet is not waiting either (the panel already draws its progress).

NOTHING IN A JOB'S PAYLOAD OR RESULT IS READ: kinds, statuses and times only.
"""
from __future__ import annotations

import re

STATIONS = ('research', 'drawing', 'music', 'checking')
UNFINISHED = ('open', 'leased')
_MUSIC = re.compile(r'music|tone|song|voice|speech|audio|tts', re.I)
_DRAWING = re.compile(r'draw|image|picture|art\b|symbol', re.I)


def station_of(kind: str) -> str:
    k = str(kind or '')
    if k.startswith(('check:', 'review:', 'approve:')):
        return 'checking'
    if _MUSIC.search(k):
        return 'music'
    if _DRAWING.search(k):
        return 'drawing'
    return 'research'


def office_view(jobs: list[dict], batons: list[dict], in_line=()) -> dict:
    """{stations: {id: {progress, done, of}}, baton: station or None, waiting: [station]}. `jobs` have id, kind, status,
    created_at and updated_at (when it last changed: for a finished job, when it finished); `batons` have holder_job;
    `in_line` is the ids of the jobs in line for a baton. A station with nothing unfinished is left out of `stations`.
    PURE."""
    by = {s: [] for s in STATIONS}
    for j in jobs:
        by[station_of(j.get('kind'))].append(j)
    stations = {}
    for s, js in by.items():
        open_ = [j for j in js if j.get('status') in UNFINISHED]
        if not open_:
            continue
        since = min(j.get('created_at') or 0 for j in open_)
        finished = [j for j in js if j.get('status') not in UNFINISHED and (j.get('updated_at') or 0) >= since]
        batch = open_ + finished
        done = len(finished)
        stations[s] = {'progress': round(100 * done / len(batch), 1), 'done': done, 'of': len(batch)}
    kind_of = {j.get('id'): j.get('kind') for j in jobs}
    baton = None
    for b in batons:
        k = kind_of.get(b.get('holder_job'))
        if k is not None:
            baton = station_of(k)
            break
    line = set(in_line or ())
    waiting = []
    for s, js in by.items():
        running = [j for j in js if j.get('status') == 'leased']
        if running and all(j.get('id') in line for j in running):
            waiting.append(s)
    return {'stations': stations, 'baton': baton, 'waiting': waiting}
