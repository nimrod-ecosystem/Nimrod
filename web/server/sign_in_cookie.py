"""sign_in_cookie.py - the sign-in's cookie. Sign-out holds.

Starlette's SessionMiddleware (which this extends: same cookie, same signature, same 30 days), and:

  1. An answer carries the cookie when it changed, or when it is more than RENEW_S old, so that the 30 days count from about
     the last visit.
  2. Every sign-in has an id of its own (SID_KEY), and the database keeps the ids that are over (db.py, `ended_sign_ins`).

A cookie from before this has no id. It is given one made from the cookie itself, so nobody has to sign in again.
"""
from __future__ import annotations

import hashlib
import json
import sys
from base64 import b64decode, b64encode
from datetime import datetime, timezone

from itsdangerous.exc import BadSignature
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import MutableHeaders
from starlette.middleware.sessions import SessionMiddleware
from starlette.requests import HTTPConnection

from identity import RENEWS, SID_KEY, sign_in_ended

# A day: somebody who comes daily keeps at least 29 of the 30 days.
RENEW_S = 24 * 60 * 60


def id_from_cookie(cookie: str) -> str:
    """The id of a sign-in made before sign-ins had one. PURE: the same cookie gives the same id."""
    return hashlib.sha256(f"nimrod-sign-in:{cookie}".encode()).hexdigest()[:32]


class SignInCookie(SessionMiddleware):
    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return
        came, age = {}, 0.0
        cookie = HTTPConnection(scope).cookies.get(self.session_cookie)
        if cookie:
            try:
                data, signed = self.signer.unsign(cookie.encode("utf-8"), max_age=self.max_age, return_timestamp=True)
                came = json.loads(b64decode(data))
                age = (datetime.now(timezone.utc) - signed).total_seconds()
            except BadSignature:
                pass
        session = scope["session"] = json.loads(json.dumps(came))       # a copy, so that a change can be seen
        if session.get("user") and not session.get(SID_KEY):
            session[SID_KEY] = id_from_cookie(cookie)
        sid = session.get(SID_KEY)
        scope[RENEWS] = age > RENEW_S           # identity.py mark_browser runs its cookie on with this one

        async def send_with_cookie(message) -> None:
            if message["type"] == "http.response.start":
                now = scope["session"]
                if now != came or (now.get("user") and age > RENEW_S):
                    if not (sid and now.get(SID_KEY) == sid and await run_in_threadpool(_over, sid)):
                        MutableHeaders(scope=message).append("Set-Cookie", self._line(now))
            await send(message)

        await self.app(scope, receive, send_with_cookie)

    def _line(self, session: dict) -> str:
        if session:
            data = self.signer.sign(b64encode(json.dumps(session).encode("utf-8"))).decode("utf-8")
            return f"{self.session_cookie}={data}; path={self.path}; Max-Age={self.max_age}; {self.security_flags}"
        return f"{self.session_cookie}=null; path={self.path}; expires=Thu, 01 Jan 1970 00:00:00 GMT; {self.security_flags}"


def _over(sid: str) -> bool:
    """Has it ended, or could that not be asked? Either way the browser keeps what it has."""
    try:
        return sign_in_ended(sid)
    except Exception as exc:
        print(f"sign-in cookie: not renewed, the ended list did not answer: {exc!r}", file=sys.stderr)
        return True
