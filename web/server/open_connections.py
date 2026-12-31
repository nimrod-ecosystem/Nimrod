"""open_connections.py - the connections that stay open (the remote's and the calls' /api/drive, a game's /api/game, the change
notices' /api/stream), by the sign-in each belongs to. Sign-out holds for them too: they close, and a call is hung up at both ends.

A paired screen's connection has no sign-in, and is left alone. Signing in again as the same login keeps what is open: `moved`.
Everything here is one process's, as the rooms are (drive.py).
"""
from __future__ import annotations

import asyncio
import sys

# A bound, so a page looping fresh offers cannot grow this without limit; oldest first. = drive.py MAX_ANSWERER_RECORDS, the same offers.
MAX_CALLS = 2000


class SignedOut(Exception):
    """The sign-in behind this connection is over."""


class Connection:
    def __init__(self, sid: str | None):
        self.sid = sid
        self.over = asyncio.Event()
        self.loop = asyncio.get_running_loop()
        self.watch = self.loop.create_task(self.over.wait()) if sid else None

    async def next(self, coro):
        """What `coro` gives, or SignedOut as soon as the sign-in ends, whichever is first."""
        if self.watch is None:
            return await coro
        task = asyncio.ensure_future(coro)
        try:
            await asyncio.wait({task, self.watch}, return_when=asyncio.FIRST_COMPLETED)
        except asyncio.CancelledError:
            task.cancel()
            raise
        if self.over.is_set():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
            raise SignedOut()
        return task.result()


class OpenConnections:
    def __init__(self, hang_up=None):
        self._open: set[Connection] = set()
        self._calls: dict[tuple, dict] = {}        # (room, purpose, session) -> { caller, answerer }: sign-in ids
        self._loop = None                          # where they live
        self._hang_up = hang_up                    # async (room, purpose, session)

    def open(self, sid: str | None) -> Connection:
        c = Connection(sid)
        self._loop = c.loop
        if sid:
            self._open.add(c)
        return c

    def leave(self, c: Connection) -> None:
        self._open.discard(c)
        if c.watch is not None:
            c.watch.cancel()

    def __len__(self) -> int:
        return len(self._open)

    # ---- calls: what was offered and who picked it up, from the signals as they pass ----
    def signal(self, room, role: str, sig: dict, c: Connection) -> None:
        kind, session = sig.get("kind"), sig.get("session")
        if not isinstance(session, str) or not session:
            return
        key = (room, sig.get("purpose"), session)
        if kind == "bye":
            self._calls.pop(key, None)
        elif role == "driver" and kind == "offer":
            self._calls[key] = {"caller": c.sid, "answerer": (self._calls.pop(key, None) or {}).get("answerer")}
            while len(self._calls) > MAX_CALLS:
                self._calls.pop(next(iter(self._calls)))
        elif role == "screen" and kind == "answer" and key in self._calls:
            self._calls[key]["answerer"] = c.sid

    # ---- a sign-in ended, or was renewed: called from a request's own thread ----
    def end(self, sid: str) -> None:
        self._later(self._end, sid)

    def moved(self, old: str, new: str) -> None:
        self._later(self._move, old, new)

    def _later(self, fn, *args) -> None:
        """In the thread that the connections live in, in the order asked."""
        if self._loop is None:
            return                                 # nothing has been opened yet
        try:
            self._loop.call_soon_threadsafe(fn, *args)
        except RuntimeError as exc:                # the site is stopping
            print(f"open connections: {exc!r}", file=sys.stderr)

    def _move(self, old: str, new: str) -> None:
        for c in self._open:
            if c.sid == old:
                c.sid = new
        for who in self._calls.values():
            for k in who:
                if who[k] == old:
                    who[k] = new

    def _end(self, sid: str) -> None:
        for c in list(self._open):
            if c.sid == sid:
                c.over.set()
        over = [k for k, who in self._calls.items() if sid in who.values()]
        for k in over:
            self._calls.pop(k, None)
        if over and self._hang_up is not None:
            asyncio.ensure_future(self._hang_up_all(over))

    async def _hang_up_all(self, calls) -> None:
        for call in calls:
            try:
                await self._hang_up(*call)
            except Exception as exc:
                print(f"open connections: a call was not hung up: {exc!r}", file=sys.stderr)
