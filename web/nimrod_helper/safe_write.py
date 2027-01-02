"""safe_write.py - SAVE A FILE SOMEBODY ELSE MAY HAVE OPEN, without losing what was in it.

Found 2027-01-02: a program on the computer had the to-do list open, and every add_todo failed. Windows does not let a file be swapped for
a new one while it is open in a program that did not say it may be deleted, which most do not. It may still be written to.

  1. The new text goes in a file beside it, and is swapped in: one step, so Obsidian or the site never reads half a file.
  2. Refused: tried again for about a second. A virus scanner or a sync holds a file for a moment.
  3. Still refused: the old text is put in a copy beside it, then the file is written over where it is, then the copy goes. A write that is cut
     off leaves the copy, and the next save says so. AGAINST this step: for a moment a reader could see half a file. FOR, and it wins: a
     list that is open all day could not be changed at all, and every task is lost instead.
  4. That refused too: nothing was changed, and the error says what Windows said.

SAVED BY SOMEBODY ELSE MEANWHILE: `was` is what the caller read. Waiting makes the gap longer, so the file is read again before it is
written over, and a change of theirs is an error and not lost.
"""
from __future__ import annotations

import os
import time
from pathlib import Path

# Six tries, a little over a second in all: as long as an AI's question can wait without anybody noticing.
WAITS = (0.05, 0.1, 0.2, 0.3, 0.5)
COPY = '.nimrod-before'


class NotSaved(ValueError):
    """Said as it is to whoever asked."""


def _put(path: Path, data: bytes, mode: str) -> None:
    with open(path, mode) as f:
        f.write(data)
        f.truncate()
        f.flush()
        os.fsync(f.fileno())


def _gone(path: Path) -> None:
    try:
        path.unlink()
    except OSError:
        pass      # left over, and the next save writes it again


def _new_copy(path: Path) -> Path:
    """A name that is free: a copy already there is from a save that was cut off, and may be the only whole list."""
    n = 1
    while True:
        p = path.with_name(path.name + COPY + (f'-{n}' if n > 1 else ''))
        if not p.exists():
            return p
        n += 1


def left_over(path: Path) -> list[str]:
    return sorted(p.name for p in path.parent.glob(path.name + COPY + '*'))


def save(path: Path, text: str, was: str | None = None, replace=os.replace, put=_put, sleep=time.sleep) -> str:
    """Save `text`. '' when all is well, else a sentence to pass on. Raises NotSaved, with the file as it was unless it says otherwise."""
    path.parent.mkdir(parents=True, exist_ok=True)
    data, tmp = text.encode('utf-8'), path.with_name(path.name + '.nimrod-tmp')
    cut = left_over(path)
    note = (f' An earlier save of {path.name} was cut off. The list from before it is beside it, in {", ".join(cut)}: compare the two, '
            'then delete that copy.') if cut else ''
    try:
        put(tmp, data, 'wb')
    except OSError as e:
        _gone(tmp)
        raise NotSaved(f'{path.name} was not saved, and nothing in it changed: {e.strerror or e}.') from e
    try:
        for wait in (*WAITS, None):
            _same(path, was)
            try:
                replace(tmp, path)
                return note
            except PermissionError as e:
                why = e
            except OSError as e:
                raise NotSaved(f'{path.name} was not saved, and nothing in it changed: {e.strerror or e}.') from e
            if wait is not None:
                sleep(wait)
        return _over(path, data, was, why, put) + note
    finally:
        _gone(tmp)


def _same(path: Path, was: str | None) -> None:
    if was is None:
        return
    try:
        now = path.read_bytes() if path.exists() else b''
    except OSError as e:
        raise NotSaved(f'{path.name} was not saved, and nothing in it changed: another program has it open and does not let it be read '
                       f'({e.strerror or e}). Close it there, then ask again.') from e
    if now != was.encode('utf-8'):
        raise NotSaved(f'{path.name} was changed by something else at the same moment, so this was not saved. Ask again.')


def _over(path: Path, data: bytes, was: str | None, why: OSError, put) -> str:
    held = (f'{path.name} was not saved, and nothing in it changed: another program has it open ({why.strerror or why}). '
            'Close it there, then ask again.')
    copy = _new_copy(path)
    try:
        put(copy, path.read_bytes(), 'wb')
        with open(path, 'r+b'):
            pass                      # may it be written at all? Asked before anything in it is touched
    except OSError as e:
        _gone(copy)
        raise NotSaved(held) from e
    try:
        _same(path, was)
    except NotSaved:
        _gone(copy)
        raise
    try:
        put(path, data, 'r+b')
        whole = path.read_bytes() == data
    except OSError as e:
        raise NotSaved(f'Saving {path.name} was cut off ({e.strerror or e}), so it may be damaged. The list as it was is beside it, in {copy.name}.') from e
    if not whole:
        raise NotSaved(f'{path.name} does not read as it was saved. The list as it was is beside it, in {copy.name}.')
    _gone(copy)
    return ''
