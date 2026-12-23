"""team_keep.py - THE TEAM ROOM'S POSTS, KEPT ON THIS COMPUTER (row 2.731), in the person's Nimrod folder:
<Nimrod folder>/Team room/2026-12.md, one plain Markdown file a month, which Obsidian or any editor opens.

Mike, 2026-12-23: the content should stay on his own drive, "part of the Nimrod folder tree", and a free site should not have
to pay to keep it. So the site holds a post only until this has saved it, and a day more (server/team_room.py SAVED_DAYS).

CHECKED FIRST: client/fs_sink.js and history_place.js write to the same folder, but only from an open page; client/score_pass.js
is the same idea (take it, keep it here, tell the site). This is the helper's side: it runs when an AI on this
computer reads or posts. Reading counts because a post from a phone, or from an AI in a cloud, has no program here to save it.

  1. A POST IS CALLED SAVED ONLY AFTER THE FILE HAS BEEN READ BACK AND THE WHOLE ENTRY IS IN IT.
  2. NOTHING WRITTEN IS EVER REWRITTEN. Entries are added at the end, so notes somebody makes in the file stay.
  3. NO NIMROD FOLDER, OR IT IS NOT THERE (a drive unplugged): nothing is written, nothing is called saved, and the post
     waits on the site for the next time.
"""
from __future__ import annotations

import os
import time
from pathlib import Path

FOLDER = 'Team room'
PAGE = 100             # the site's own most for one read (server/team_room.py PAGE_MAX)
PAGES_MAX = 50         # a bound on one go, not on the room: 5,000 posts. The next go takes the rest.
LOCK_OLD_S = 60        # a go takes a second or two; a lock this old was left by one that stopped half way


def entry(p: dict) -> str:
    """One post as it is kept. `^post-12` at the end is Obsidian's own mark for linking to one paragraph. PURE."""
    who = 'The owner' if p.get('kind') == 'owner' else p.get('from') or 'Somebody'
    return f"**{who}**, {str(p['at'])[:16].replace('T', ' ')} UTC\n{p['text']} ^post-{p['id']}\n"


def file_of(folder: Path, p: dict) -> Path:
    return Path(folder) / FOLDER / f"{str(p['at'])[:7]}.md"


def _read(f: Path) -> str:
    try:
        return f.read_text(encoding='utf-8')
    except FileNotFoundError:
        return ''


def write(folder: Path, posts: list[dict]) -> list[int]:
    """Add what is not there yet, oldest first. -> the ids that are really in the files now (rule 1)."""
    months: dict[Path, list[dict]] = {}
    for p in sorted(posts, key=lambda x: x['id']):
        months.setdefault(file_of(folder, p), []).append(p)
    kept = []
    for f, batch in months.items():
        f.parent.mkdir(exist_ok=True)
        had = _read(f)
        new = [entry(p) for p in batch if entry(p) not in had]
        if new:
            start = '' if had else f'# Team room, {f.stem}\n\n'
            gap = '' if not had or had.endswith('\n\n') else '\n' if had.endswith('\n') else '\n\n'
            with open(f, 'a', encoding='utf-8', newline='\n') as out:
                out.write(start + gap + '\n'.join(new) + '\n')
                out.flush()
                os.fsync(out.fileno())
            had = _read(f)
        kept += [p['id'] for p in batch if entry(p) in had]
    return kept


def keep(folder: Path | None, call, lock: Path) -> int:
    """Save every waiting post here and tell the site which. `call(method, path, body)` -> the answer's body, raising when
    refused; paths are after /api/team. -> how many were saved. Raises OSError when the folder cannot be written."""
    if folder is None or not Path(folder).is_dir():
        return 0
    try:
        if time.time() - lock.stat().st_mtime > LOCK_OLD_S:
            lock.unlink()
    except OSError:
        pass
    try:
        os.close(os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY))      # another AI's program is at it now
    except FileExistsError:
        return 0
    try:
        waiting, before = [], None
        for _ in range(PAGES_MAX):
            got = call('GET', f'?limit={PAGE}' + (f'&before={before}' if before else ''), None)
            posts = got.get('posts') or []
            waiting += [p for p in posts if not p.get('saved')]
            if not got.get('more') or not posts:
                break
            before = posts[0]['id']
        ids = write(Path(folder), waiting) if waiting else []
        for i in range(0, len(ids), PAGE):
            call('POST', '/saved', {'ids': ids[i:i + PAGE]})
        return len(ids)
    finally:
        lock.unlink(missing_ok=True)
