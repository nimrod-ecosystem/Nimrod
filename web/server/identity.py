"""Identity seam — who is this request?

The API is per-user from day one, so auth plugs in HERE and nothing downstream
changes; callers only ever see ``current_user()``.

Two mechanisms:

- **Device secret** (this slice): a patient's own screen (the kiosk) holds a long
  random secret and sends it as the ``X-Device-Key`` header. ``DEVICE_KEYS`` maps
  ``user:secret`` pairs; a matching secret resolves to that user. This is the
  bedside auth — one secret per device, revocable independently, sent over HTTPS.
  Google OAuth for visitors/caregivers plugs in here later, alongside.

- **Dev override**: so multi-user behavior is testable before real auth, dev mode
  (``NIMROD_ENV`` != ``prod``) honors an ``X-Dev-User`` header or ``?user=`` query.

FAIL CLOSED in prod: with ``NIMROD_ENV=prod``, ONLY a valid device key is accepted —
no override, and no shared default user. A request without a valid key gets 401. A
prod server with no ``DEVICE_KEYS`` configured therefore denies everything (safer than
silently sharing one account).
"""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import sys

from fastapi import HTTPException, Request
from starlette.concurrency import run_in_threadpool

DEV_USER = "dev-user"
KEY_NOT_CHECKED = "could not check this screen's key just now - try again"


def _is_prod() -> bool:
    return os.environ.get("NIMROD_ENV", "dev") == "prod"


def _device_keys() -> dict[str, str]:
    """Parse ``DEVICE_KEYS`` ("user1:secret1,user2:secret2") into {secret: user}."""
    keys: dict[str, str] = {}
    for pair in os.environ.get("DEVICE_KEYS", "").split(","):
        pair = pair.strip()
        if ":" not in pair:
            continue
        user, secret = pair.split(":", 1)
        user, secret = user.strip(), secret.strip()
        if user and secret:
            keys[secret] = user
    return keys


# Set by the app at import time so this module can resolve DATABASE-BACKED keys without
# importing db (which imports this). A callable rather than the store itself, so a test can
# hand in whatever it likes and the production path stays one line.
_key_lookup = None

# Same shape, for `device_keys.last_seen` — see `set_device_key_touch`'s own docstring for why
# this exists as a second seam rather than folded into `_key_lookup` itself.
_key_touch = None


def set_device_key_lookup(fn) -> None:
    """Install "given a key, which account owns it" - the database half of X-Device-Key."""
    global _key_lookup
    _key_lookup = fn


def set_device_key_touch(fn) -> None:
    """Install "mark this table-backed key as seen just now".

    `MIKE_CHANGE_LIST.md`'s own `§uptime-monitoring` finding: `device_keys.last_seen` exists in
    the schema for exactly this (so a caregiver's screen list can eventually say which one has
    gone quiet), but nothing ever called `touch_device_key` from the one place that authenticates
    a request with one — so the column was frozen at key-creation time, not a live signal.
    A SEPARATE seam from `_key_lookup` rather than one function doing both: the env-var keys
    (checked first, see `_match_device_key`) have no row to touch at all, and a lookup succeeding
    or failing is a different question from whether seeing it succeed should be recorded.
    """
    global _key_touch
    _key_touch = fn


def _match_device_key(provided: str | None) -> str | None:
    """Which account this device key belongs to, or None. See `_resolve_device_key`."""
    return _resolve_device_key(provided)[0]


def _resolve_device_key(provided: str | None) -> tuple[str | None, bool]:
    """(the account this device key belongs to or None, whether the lookup itself FAILED).

    TWO SOURCES, AND THE ENVIRONMENT ONE IS THE OLDER OF THEM.

      DEVICE_KEYS env var   the original. Editable only by whoever has the hosting
                            dashboard, which made unattended screens a founder-only
                            feature. Kept because it works and because a key that does
                            not depend on the database is a genuine last resort if the
                            database is the thing that is broken.
      the device_keys table minted by the screen-pairing flow, so a family can adopt a
                            screen without asking anybody for anything.

    The env var is checked FIRST and deliberately: it is the smaller, more privileged set,
    it needs no query, and it must keep working even if the database is unreachable.

    compare_digest for the env keys because we are iterating over a handful of secrets and
    timing is free to avoid. The table lookup is an indexed primary-key match on the key's
    fingerprint (db.py `_key_fingerprint`), so there is no secret-dependent comparison to time.

    *** "THE LOOKUP FAILED" IS RETURNED, NOT SWALLOWED (2026-10-09). *** A DATABASE HICCUP MUST
    NOT LOOK LIKE A REVOKED SCREEN. The old version returned None here and its comment said the
    request would then "error honestly" - but with no sign-in on the screen, the next stop in prod
    is a 401, and a 401 is exactly "this screen is no longer trusted": the kiosk takes it as
    signed out, and a `?pair=` screen puts up a pairing code while any other one falls to the
    signed-out demo. `current_user` now answers a failed lookup with a 503, which the kiosk reads
    as "Connecting..." and retries - the truth.
    """
    if not provided:
        return (None, False)
    for secret, user in _device_keys().items():
        if hmac.compare_digest(provided, secret):
            return (user, False)
    if _key_lookup is None:
        return (None, False)
    try:
        user = _key_lookup(provided) or None
    except Exception:
        return (None, True)
    if user and _key_touch is not None:
        try:
            _key_touch(provided)
        except Exception:
            # SEEING THE SCREEN DOES NOT DEPEND ON REMEMBERING THAT WE SAW IT. A failed
            # touch must not turn a request that just authenticated successfully into a
            # 401 - the same reasoning as the lookup's own failure above, applied to a
            # write instead of a read.
            pass
    return (user, False)


# *** A SIGN-IN THAT HAS ENDED IS NOBODY'S (2026-12-30). *** Every sign-in has an id in its cookie (sign_in_cookie.py), and the
# database keeps the ids that ended. Two seams, as for the device keys above: "has this one ended", and "it ended now".
SID_KEY = "sid"
SIGN_IN_NOT_CHECKED = "could not check this sign-in just now - try again"
_ended_lookup = _moved = None
_end_it = None


def set_ended_sign_ins(lookup, end, moved=None) -> None:
    """Install the database half of a sign-in's id."""
    global _ended_lookup, _end_it, _moved
    _ended_lookup, _end_it, _moved = lookup, end, moved


def sign_in_ended(sid: str | None) -> bool:
    return bool(sid and _ended_lookup is not None and _ended_lookup(sid))


def sign_in_id(request: Request) -> str | None:
    """The id of the sign-in that let this request in. None for a paired screen's."""
    if via_device_key(request):
        return None
    try:
        return request.session.get(SID_KEY) if request.session.get("user") else None
    except (AssertionError, AttributeError):
        return None


def session_user(request: Request) -> str | None:
    """The login signed in on this browser, or None. 503 when the ended list does not answer: "signed out" would be a guess, and
    so would "signed in". Asked once a request."""
    # request.session exists only when the session middleware is installed (the app) —
    # guard so unit tests / middleware-less contexts don't crash.
    try:
        user, sid = request.session.get("user"), request.session.get(SID_KEY)
        leave = (getattr(request, "cookies", None) or {}).get(LEAVE_COOKIE)
        if user and leave == login_tag(user):   # they pressed Sign out while the site was down: it is done now
            signed_out(request.session)
            return None
    except (AssertionError, AttributeError):
        return None
    if not user or not sid:
        return user
    state = getattr(request, "state", None)
    asked = getattr(state, "ended_sign_in", None)
    if asked is None or asked[0] != sid:
        try:
            asked = (sid, sign_in_ended(sid))
        except Exception:
            raise HTTPException(status_code=503, detail=SIGN_IN_NOT_CHECKED)
        if state is not None:
            state.ended_sign_in = asked
    return None if asked[1] else user


def optional_user(request: Request) -> str | None:
    """Who is this, or None — never raises.

    ``current_user`` fails closed with a 401, which is right for the API but wrong for a
    PAGE: the landing page has to render for a stranger. This answers "should I show the
    landing, or send them home?".

    Deliberately does NOT fall back to the dev stub user. If it did, the landing page
    would be unreachable in dev (everyone would look signed in) and so would never get
    tested. An explicit ``?user=``/``X-Dev-User`` in dev still counts, because that is a
    deliberate act of impersonation.
    """
    user = _match_device_key(request.headers.get("X-Device-Key"))
    if user:
        return user
    try:
        sess = session_user(request)
    except HTTPException:       # the ended list did not answer: a page shows the front page, and its next try asks again
        return None
    if sess:
        return sess
    if not _is_prod():
        override = request.headers.get("X-Dev-User") or request.query_params.get("user")
        if override and override.strip():
            return override.strip()
    return None


def via_device_key(request: Request) -> bool:
    """True when THIS request authenticated as an unattended screen (a valid X-Device-Key).

    For the few things a screen may USE but not CHANGE - the account's stored Claude key above all
    (app.py, /api/ai/claude/*). A screen in a shared room can be pressed by anybody who walks past;
    pasting, replacing or removing a paid key is for the account owner's own signed-in device.

    A request `current_user` let in on a screen's key stays a screen's to its end, whatever a second lookup would say. When the
    lookup fails, a sign-in on the request is what let it in, so it is a person's; with none it cannot be told, and that is
    a 503 and not a "no": "no" is the answer that lets more be changed.
    """
    if getattr(getattr(request, "state", None), "by_screen_key", False):
        return True
    user, lookup_failed = _resolve_device_key(request.headers.get("X-Device-Key"))
    if lookup_failed and not session_user(request):
        raise HTTPException(status_code=503, detail=KEY_NOT_CHECKED)
    return user is not None


def signed_in_here(request: Request, user: str) -> bool:
    """True when this browser ALSO carries a signed-in session for the same account `user`.

    Row 2.57 (2026-10-07). A browser that once opened a screen page keeps that screen's key and sends it on
    every request, so `via_device_key` alone cannot tell a care-room screen nobody signs in on from the owner's
    own computer showing a screen page. A sign-in can: somebody typed their way in on this browser. A session
    for a DIFFERENT account than the screen's is not the owner of this one, so it does not count.
    """
    sess = session_user(request)
    return bool(sess) and sess == user


# *** A PAGE SAYS WHOSE ROWS IT READ (2026-12-30). *** A page can stay open for longer than a sign-in.
# So every answer says which login it was for (LOGIN_HEADER, app.py), a page sends that back (READ_AS_HEADER,
# client/state.js), and a request that names another login than its own is refused before anything is read or changed.
# A page that names nobody (one opened before this) is let in as it was; `named_or_same_login` is for those.
LOGIN_HEADER = "X-Nimrod-Login"
READ_AS_HEADER = "X-Read-As"
OTHER_LOGIN = "somebody else is signed in here now, so nothing was changed"


def login_tag(user: str) -> str:
    """A login's own mark: the same each time, and not the login's id. PURE. 16 of the 64 letters: enough that no two of one
    browser's logins meet, and a header stays short."""
    return hashlib.sha256(f"nimrod-login:{user}".encode()).hexdigest()[:16]


def current_user(request: Request) -> str:
    """The login this request is for (`_who`). 412 when the page says it read its rows as another one."""
    user = _who(request)
    if hasattr(request, "state"):               # not on a unit test's stand-in
        request.state.login = login_tag(user)   # app.py puts it on the answer
    said = request.headers.get(READ_AS_HEADER)
    if said and said != login_tag(user):
        raise HTTPException(status_code=412, detail=OTHER_LOGIN)
    return user


# WHO IS SIGNED IN, FOR A PAGE THE SITE CANNOT ANSWER (2026-12-30): the same mark, in a cookie the page can read (the sign-in's own
# is hidden from it). It is put there and taken away with the sign-in, whichever page or tab that happened on, and runs out no later.
# So while the site is starting again, a browser can tell that its copies are still the signed-in person's (client/auth.js).
LOGIN_COOKIE = "nimrod_login"
RENEWS = "nimrod.sign_in_renews"      # on a request whose sign-in cookie is due to start its 30 days again (sign_in_cookie.py)
# SIGN OUT, PRESSED WHILE THE SITE WAS DOWN (client/auth.js). The press leaves the mark of the login to sign out, and the first request
# that asks who is here does it (`_session_user`). A sign-out that worked, or a new sign-in, takes the mark away, so it signs
# nobody out later.
LEAVE_COOKIE = "nimrod_leave"


async def mark_browser(request: Request, response, max_age: int, secure: bool) -> None:
    """Keep the cookie as the session is. Sent only when it is wrong, or to run on with the session when that is renewed."""
    user, sid = request.session.get("user"), request.session.get(SID_KEY)
    if (getattr(request.state, "ended_sign_in", None) or (None, False))[1]:
        user = None                             # it was over when this request came
    leave = request.cookies.get(LEAVE_COOKIE)
    if leave and (not user or leave != login_tag(user) or getattr(request.state, "signed_in_now", False)):
        response.delete_cookie(LEAVE_COOKIE, path="/", secure=secure, samesite="lax")
    want, has = login_tag(user) if user else None, request.cookies.get(LOGIN_COOKIE)
    if want and (want != has or request.scope.get(RENEWS)):
        try:
            if await run_in_threadpool(sign_in_ended, sid):
                return
        except Exception as exc:                # no answer: the mark stays as it is
            print(f"sign-in: the mark was left as it is, the ended list did not answer: {exc!r}", file=sys.stderr)
            return
        response.set_cookie(LOGIN_COOKIE, want, max_age=max_age, path="/", secure=secure, samesite="lax")
    elif has and not want:
        response.delete_cookie(LOGIN_COOKIE, path="/", secure=secure, samesite="lax")


# In the sign-in's own cookie: the mark of the login that signed out here last, and whether this one is a different one.
LEFT_KEY = "left"
SWITCHED_KEY = "switched"
# What those cookies hold (this one, LOGIN_COOKIE, and LEAVE_COOKIE), for the site's own list of what it keeps (/api/what-we-store). The list is made from the database, and
# this is in the browser, so it is said here. Change it with what is put in the session. The 30 days are app.py's `max_age`, and
# a visit starts them again (sign_in_cookie.py RENEW_S).
COOKIE_WORDS = ("One cookie keeps you signed in. It holds the id of your login, and a random id for this sign-in. After you sign out, it holds a scrambled mark of which "
                "login that was, so that a page left open does not save into somebody else's. The next sign-in removes the mark, and "
                "notes only that the login changed, if it did. The cookie goes about 30 days after your last visit, or after you sign out. "
                "A second cookie holds the same kind of mark while you are signed in, so that if the site cannot answer, a page can tell "
                "that the copies kept on this device are yours. It goes when you sign out. If you press Sign out while the site cannot be "
                "reached, a third holds that mark until the site can finish signing you out.")


def _end(session) -> None:
    """This session's sign-in is over. If the database does not answer, the browser is still signed
    out or signed in as asked, and the log says that this id could not be kept."""
    sid = session.get(SID_KEY)
    if not sid or _end_it is None:
        return
    try:
        _end_it(sid)
    except Exception as exc:
        print(f"sign-in: an ended one could not be put on the list: {exc!r}", file=sys.stderr)


def signed_out(session) -> None:
    """Sign this browser out, and keep only the mark of who it was."""
    _end(session)
    user = session.get("user")
    left = login_tag(user) if user else session.get(LEFT_KEY)
    session.clear()
    if left:
        session[LEFT_KEY] = left


def signing_in(session, user: str) -> None:
    """Before `user` is put in the session: does this sign-in follow somebody else's, on this browser?"""
    before = login_tag(session["user"]) if session.get("user") else session.get(LEFT_KEY)
    if before and before != login_tag(user):
        session[SWITCHED_KEY] = True
    elif session.get("user") != user:
        session.pop(SWITCHED_KEY, None)
    session.pop(LEFT_KEY, None)
    old, new = session.get(SID_KEY), secrets.token_hex(16)    # 128 bits: not to be guessed, and no two alike
    if old and session.get("user") == user and _moved is not None:
        _moved(old, new)                        # the same login again: what it has open stays open (open_connections.py)
    _end(session)
    session[SID_KEY] = new


def named_or_same_login(request: Request) -> None:
    """For the rows whose address is the same for every login: a save that names nobody comes from a page opened before pages
    said whose they were. On a browser where the login has changed since, 412."""
    if request.headers.get(READ_AS_HEADER) or via_device_key(request):
        return
    try:
        switched = request.session.get(SWITCHED_KEY)
    except (AssertionError, AttributeError):
        return
    if switched:
        raise HTTPException(status_code=412, detail=OTHER_LOGIN)


def _who(request: Request) -> str:
    # A valid device secret (unattended kiosk) always wins — works in dev + prod.
    user, lookup_failed = _resolve_device_key(request.headers.get("X-Device-Key"))
    if user:
        if hasattr(request, "state"):           # not on a unit test's stand-in
            request.state.by_screen_key = True  # via_device_key reads it
        return user

    # A Google-login session (a regular signed-in user) — works in dev + prod.
    sess = session_user(request)
    if sess:
        return sess

    # Dev convenience: header/query override, then the stub user.
    if not _is_prod():
        override = request.headers.get("X-Dev-User") or request.query_params.get("user")
        return override.strip() if override else DEV_USER

    # A screen's key could not be checked (the database did not answer): say so, rather than
    # telling the screen it is signed out. See `_resolve_device_key`. Still closed - nothing is served.
    if lookup_failed:
        raise HTTPException(status_code=503, detail=KEY_NOT_CHECKED)

    # Prod with no key and no session: fail closed.
    raise HTTPException(status_code=401, detail="sign in, or provide a valid device key")
