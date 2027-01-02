"""Nimrod platform server — the thin coordination layer.

Slice 2 adds profiles + the two storage kinds (overwrite state with versioning,
append-only events). Still NOT a media or AI server (see ../../DECISIONS.md).

Run from this directory:
    uvicorn app:app --reload --port 8000
Then open http://localhost:8000/.
"""
from __future__ import annotations

import json
import logging
import os
import random
import re
import secrets
import sys
import time
from datetime import datetime, timedelta, timezone
from collections import defaultdict, deque
from pathlib import Path
from urllib.parse import urlparse

import asyncio

from authlib.integrations.starlette_client import OAuth
from fastapi import BackgroundTasks, Body, Depends, FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response, StreamingResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from db import PAIR_CODE_LEN, PostgresStore, SQLiteStore, normalize_code, person_scope
from db import SOURCE_ON_REMOVE  # remove this picture (2026-10-10): a source's 'keep' / 'remove'
from open_connections import OpenConnections, SignedOut
from drive import ROLES, Answerers, CallGroups, Rooms, ScreenTargets, Tickets, ask_key, parse_message, stamp_signal, parse_device, PressRate, DEVICE_TARGET_FOLLOWS
from bar_relay import PAD_PER_S, BarWatch, PARSERS as BAR_TYPES  # a screen's own bar on a phone, and its trackpad (row 2.795)
from play_relay import PlayRelay  # watching along (row 2.79): a screen's `play` to its following drivers, kept nowhere
# who may see a screen, ask first, a temporary permission on a call (Mike, 2026-10-12): rules pure in screen_access.py
from screen_access import SeeAccess, ask_seconds, lend_minutes, name_for, see_decision
# a call is only a call; bringing others in; how long a lend lasts (Mike, 2026-10-13/14)
from screen_access import (ACCESS_LISTS, LIST_FIELD as SCREEN_LIST_FIELD, MAX_LEND_MIN, may_bring_others, may_call,
                           may_check_in, may_intercom, with_switches)
from game_rooms import (GUEST_FRAMES_PER_S, GUEST_IDLE_S, MAX_GAME_BYTES, MAX_GUESTS, MAX_GUESTS_PER_ADDRESS,
                        SWEEP_S as GAME_SWEEP_S, CallAsks, GameRooms)
from push import PushHub, StreamTickets
from grants import (DEFAULT_TTL_DAYS, GRANT_ROLES, MAX_TTL_DAYS, may_drive,
                    normalize_kind, normalize_role)
from grants import CALL_ONLY, holds_drive_grant, is_call_only, may_reach, normalize_stored_role   # 2026-10-14
from identity import COOKIE_WORDS, LOGIN_HEADER, mark_browser, named_or_same_login, signed_out, signing_in
from identity import (current_user, optional_user, session_user, set_device_key_lookup, set_device_key_touch,
                      set_ended_sign_ins, sign_in_ended, sign_in_id, signed_in_here, via_device_key)
from sign_in_cookie import SignInCookie
import call_relay  # group calls (2026-10-09): the relay-for-bigger-calls setting (off; connects to nothing)
import claims
import claude_ai
import ai_sharing
import ai_pages
import alpha_stage
import handover
import seats
import sign_status   # (2026-12-27) what a sign beside a person's screens says: GET /api/device/sign
import ask_more
import links
import notes
import made_modules
import connection_groups  # row 2.914 (2026-12-30): Family, Friend, and what an invite to one starts with
import notify_groups  # notifications step 3 (2026-11-30): named lists of the account's own people
import screens_together  # row 2.951: screens that act together
import webpush  # push step 2 (2026-12-11): notices to a phone or tablet while Nimrod is not open
import come_asks   # "come here when you have a minute", to somebody with their own login (row 2.831)
import turn_games  # a game that waits between two people, and
import chats       # a conversation between them (row 2.717)
import cards       # ...and a card in it (row 2.809)
import ai_access   # what a connected AI may see and change, and the Yes it needs (row 2.891)
import handoffs   # work one AI, or a person, gives another, reached from anywhere (row 2.743)
import relay_bell
import hashlib
import office_board   # the AI office on every screen of an account
import team_connections   # one connection for all of the owner's AIs in that room (row 2.919)
import team_room   # short posts between the site's owner and the AIs working on it (row 2.731)
import register  # (Mike, 2026-12-11: "register yes") every function, route, module and bus word, read from the code
import account_look  # (row 2.781) the account's own theme
import speech_checker  # (2026-12-10) one computer checks what every screen on the login hears
import game_jam  # the game jam's votes, added up across logins (row 2.767)
import pack_reviews
import page_visits
import last_changes  # what a page that is closing had changed and not yet saved (state.js)
import recommend
import scene_start  # (2027-01-02) one press of a scene, and what each screen is asked to show
import screen_updates  # (2026-12-31) which screens have the site's new version, and whose turn it is to reload
import device_updates  # (2026-12-27) a controller's new program over Wi-Fi: asked for by the controller, chosen by a person
import device_pass  # one person's game results between their own devices (row 2.767)
import score_pass  # game scores on their way between two connected people (row 2.727)
import storage_line  # storage line (row 2.58): what the state and event routes refuse to keep
import quota  # how much one login may keep (Mike, 2026-10-14: "some limit to keep the site free")
import clear_saved_names  # the names old versions saved with a panel's settings (row 2.870): an owner's button
import site_owner  # the one editor, step 5 (row 2.145): who may save the site's own defaults (NIMROD_SITE_OWNERS)
import site_defaults  # step 5c: the outbox an owner's "Save as the site default" queues into, for Code to commit
from client_files import ClientFiles
from version import deploy_commit, safe_code_version

log = logging.getLogger("nimrod")

ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")      # ids, module types, state keys, streams
# "pressgame@2.4". Looser than ID_RE only in allowing the @ and dots a version needs, and
# still a closed shape - this string is read years later to decide whether a missing field
# predates the field or was simply not captured, so free text in it would be useless.
PRODUCER_RE = re.compile(r"^[A-Za-z0-9_-]{1,40}@[A-Za-z0-9._-]{1,24}$")
# Human names: screens, people, devices. \w is Unicode-aware in Python, so accented
# names already worked; APOSTROPHES DID NOT, which meant this panel's own placeholder
# ("the bedside screen") was a name the server refused. Both the typed ' and the curly
# ’ that every phone and word processor substitutes for it are allowed now, plus the
# comma people put in "Bedside, upstairs". Still no <, >, & or quotes.
NAME_RE = re.compile(r"^[\w .,'’\-]{1,64}$")     # human profile names + source labels
SOURCE_KINDS = {"agent"}                            # media-source adapters (extensible)

CLIENT_DIR = Path(__file__).resolve().parent.parent / "client"
DB_PATH = os.environ.get("NIMROD_DB", str(Path(__file__).resolve().parent / "nimrod.db"))

# Postgres in deploy (DATABASE_URL, Render's own managed Postgres — durable, external,
# backed up), SQLite for local dev. Same logic runs on both (db._Store). See docs/deploy.md.
DATABASE_URL = os.environ.get("DATABASE_URL")
store = PostgresStore(DATABASE_URL) if DATABASE_URL else SQLiteStore(DB_PATH)

# The database half of X-Device-Key. Installed here rather than imported inside identity.py,
# because identity must not depend on db - db already depends on the pure rules modules and a
# cycle through the auth layer is the last place anybody wants one.
set_device_key_lookup(store.device_key_user)
# `device_keys.last_seen`, kept live rather than frozen at creation — MIKE_CHANGE_LIST.md's own
# `§uptime-monitoring` finding, the prerequisite for a screen list ever being able to say which
# one has gone quiet.
set_device_key_touch(store.touch_device_key)


def _end_sign_in(sid: str) -> None:
    try:
        store.end_sign_in(sid)
    finally:                                   # whatever the database says, what it had open here is over
        _open.end(sid)


_open = OpenConnections(hang_up=lambda *call: _hang_up(*call))
set_ended_sign_ins(store.sign_in_ended, _end_sign_in, _open.moved)
app = FastAPI(title="Nimrod platform server", version="0.2.0")

# --- sessions + Google login (OAuth) ---------------------------------------
# A signed-cookie session carries the logged-in user (and holds the OAuth CSRF
# state during the flow). SESSION_SECRET must be a long random string in prod.
_PROD = os.environ.get("NIMROD_ENV", "dev") == "prod"
SESSION_S = 60 * 60 * 24 * 30   # 30 days — a bedside kiosk stays signed in
app.add_middleware(
    SignInCookie,             # Starlette's session cookie, sent only when it changed (sign_in_cookie.py)
    secret_key=os.environ.get("SESSION_SECRET", "dev-only-insecure-change-me"),
    same_site="lax",          # survives the round-trip back from Google
    https_only=_PROD,
    max_age=SESSION_S,
)

# Google is registered only when its credentials are present, so the app still
# boots (and dev/device-key auth still works) with OAuth unconfigured.
oauth = OAuth()
GOOGLE_OK = bool(os.environ.get("GOOGLE_CLIENT_ID") and os.environ.get("GOOGLE_CLIENT_SECRET"))
if GOOGLE_OK:
    oauth.register(
        name="google",
        client_id=os.environ["GOOGLE_CLIENT_ID"],
        client_secret=os.environ["GOOGLE_CLIENT_SECRET"],
        server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
        # *** `openid` ALONE. Decided 2026-08-27. ***
        #
        # The subject id is the whole of what the account system needs: it says "this is the
        # same person who signed in last time" and nothing else. The name a screen displays is
        # typed in by whoever set it up, and the email was never read for anything.
        #
        # Asking for less is the point rather than a side effect. It is what supports the
        # strongest sentence on the public page — *Google tells me you are the same person who
        # signed in last time, and nothing else* — and a claim like that is only worth making
        # if the consent screen agrees with it.
        #
        # `request.session["email"]` therefore goes empty for new sign-ins. Nothing reads it
        # except `/api/me`, which reports it for display and already tolerates None.
        client_kwargs={"scope": "openid"},
    )


class ProfileCreate(BaseModel):
    name: str
    person_id: str = ""


class ProfileMove(BaseModel):
    person_id: str


class PersonCreate(BaseModel):
    name: str


class ModuleAdd(BaseModel):
    type: str


class StatePut(BaseModel):
    data: dict
    base_version: int = 0


class LastChanges(BaseModel):
    changes: dict
    was: dict = {}


class SoundsAsked(BaseModel):
    files: list[str]
    profile: str = ""
    keys: list[str] = []


class EventPost(BaseModel):
    kind: str
    data: dict = {}
    # *** THE PROVENANCE COLUMNS SHIPPED WITH NO WAY TO FILL THEM. ***
    # db.append_event has taken these since the migration, and no caller passed one - so every
    # event written through the API was unattributed BY CONSTRUCTION rather than by honesty,
    # which is not what the empty column was supposed to mean.
    #
    # ONLY TWO OF THE SIX ARE HERE, AND THE SPLIT IS THE POINT:
    #   * `session_id` is a join key the client generates. It names a sitting, not a person.
    #   * `producer_version` is which build wrote the row - a fact about SOFTWARE, and the
    #     thing that later tells "this row predates the field" from "this row had the field
    #     and nobody filled it in" (see provenance.py).
    # `principal_id`, `principal_type`, `attested_by` and `attested_at` are CLAIMS ABOUT
    # PEOPLE - "a clinician attested this" is exactly the assertion the CRS-R work turns on -
    # and letting a client post one unchecked would make attestation self-declared. That
    # needs a decided trust model, not a passthrough, so they stay unreachable for now.
    session_id: str | None = None
    producer_version: str | None = None


# *** STORAGE LINE (Mike, 2026-10-07, row 2.58): nothing that is a person's content or body is kept here. ***
# Every state PUT and event POST that takes a client's JSON passes one of these first: a size cap per row, no
# picture/sound/video inside it, and no raw sensor recordings. The rules and the numbers: storage_line.py.
# A refusal is logged by key or stream and size only - never the content - so a cap that turns out to catch
# a legitimate write shows up in the server log instead of only as a save that quietly keeps failing.
def _storage_line_state(key: str, data: dict) -> None:
    try:
        storage_line.check_state(data)
    except storage_line.Refused as e:
        log.warning("storage line: refused state key=%s status=%s bytes=%s", key, e.status, storage_line.row_bytes(data))
        raise HTTPException(status_code=e.status, detail=e.detail)


def _storage_line_event(stream: str, kind: str, data: dict) -> None:
    try:
        storage_line.check_event(stream, kind, data)
    except storage_line.Refused as e:
        log.warning("storage line: refused event stream=%s kind=%s status=%s bytes=%s", stream, kind, e.status,
                    storage_line.row_bytes(data))
        raise HTTPException(status_code=e.status, detail=e.detail)


# THE SAME LINE ON THE OTHER ROUTES THAT KEEP WHAT A CLIENT SENDS (2026-10-13, storage_line.py rule 10; Mike: "We can't
# be letting people store their own audio files on the site"). An attestation's note, a review row and a media folder's
# address are short text by their own limits (2,000 / 1,000 / 2,048 characters), but each is kept, so each passes the
# content rules too: no data: address of a file, no long or cut-up base64. Logged like the two above, never the content.
def _storage_line_content(what: str, data) -> None:
    try:
        storage_line.check_content(data)
    except storage_line.Refused as e:
        log.warning("storage line: refused %s status=%s bytes=%s", what, e.status, storage_line.row_bytes(data))
        raise HTTPException(status_code=e.status, detail=e.detail)


# *** HOW MUCH ONE LOGIN MAY KEEP (Mike, 2026-10-14: "Seems like we would need some limit to keep the site free"). ***
# Every route that keeps something a client sent asks `_room_for` first, with how much the write ADDS, and tells
# `_usage` once it is kept. The rules and the number: quota.py. A write that adds nothing (a setting saved again, or
# made smaller) is never refused, so a login over the limit keeps working; reads and removals are never asked.
_usage = quota.UsageCache()


def _room_for(account: str, adding: int, what: str) -> None:
    """Refuse (507, with quota.refusal's sentence) a write of `adding` bytes that would take `account` past the
    limit. Logged by what and size, like the storage line - never the content."""
    lim = quota.limit_bytes()
    ok, seen = _usage.check(account, adding, lim, store.account_usage, time.monotonic())
    if not ok:
        log.warning("quota: refused %s account=%s adding=%s used=%s limit=%s", what, account, adding,
                    seen.get("bytes"), lim)
        raise HTTPException(status_code=quota.STATUS,
                            detail=quota.refusal(seen.get("bytes", 0), lim, seen.get("tables") or {}))


def _state_growth(account: str, pid: str, key: str, data: dict) -> int:
    """How much saving `data` as this state row adds: the difference from the row it replaces, or a whole new row."""
    payload = quota.stored(data)
    old = store.state_bytes(account, pid, key)
    if old is None:
        return quota.row_size(payload, account, pid, key, _now_iso())
    return len(payload.encode("utf-8")) - old


def _event_size(account: str, pid: str, stream: str, kind: str, data: dict, *extra) -> int:
    """What one new event row costs (its text, its timestamps, quota.ROW_OVERHEAD)."""
    return quota.row_size(quota.stored(data), account, pid, stream, kind, _now_iso(), *[x for x in extra if x])


class SourceCreate(BaseModel):
    label: str
    base_url: str
    kind: str = "agent"
    # Absent means the ACCOUNT'S, which is what every source was before the person layer.
    # Most accounts hold one person and will never set this.
    person_id: str | None = None
    # remove this picture (2026-10-10): 'keep' (the default) or 'remove'; db.py create_source says what each means.
    on_remove: str | None = None


class SourceMove(BaseModel):
    # Empty or absent moves a source back to being the account's - it is how you UNDO a
    # narrowing, so it has to be expressible rather than a one-way door.
    person_id: str | None = None
    # remove this picture (2026-10-10): sent alone, it changes only this (the person stays where it was).
    on_remove: str | None = None


class ScreenPairRequest(BaseModel):
    label: str = "Screen"


class ScreenPairPoll(BaseModel):
    code: str
    poll_token: str


class ScreenPairClaim(BaseModel):
    code: str
    # 2026-10-09: the name the person approving it gives it on pair.html. Optional: empty keeps the
    # name the screen asked with (every kiosk asks as "This screen").
    label: str | None = None


class ScreenRename(BaseModel):
    label: str


class PairRequest(BaseModel):
    label: str = "Media device"
    base_urls: list[str] = []
    agent_id: str = ""


class PairClaim(BaseModel):
    code: str


# THE ONE PIECE OF SECURITY THAT MAKES A SIX-CHARACTER CODE ACCEPTABLE.
#
# The code space is 30^6 = 729 million, which is only large enough if guessing is slow.
# The attack is not theoretical: a wrong guess that lands on somebody else's live code
# attaches THEIR media agent to the guesser's account, and that agent serves a folder of
# a person's photographs. So wrong guesses are counted and cut off. Right guesses are not
# counted - somebody pairing five devices in a row is not an attacker.
#
# THE ACCOUNT IS THE REAL LIMIT, AND THE IP IS DELIBERATELY LOOSE. Claiming requires a
# signed-in account, so the account is the identity an attacker must actually hold, and it
# is throttled hard. The per-IP limit is a crude second wall against one host grinding
# through codes, and it has to stay generous because EVERY DEVICE IN A CARE FACILITY SHARES
# ONE NAT ADDRESS - a tight IP limit means eight fat-fingered codes from anyone in the
# building locks pairing for everybody else in it. That is a denial of service against the
# exact users this feature exists for, done by our own defense, and it is the sort of thing
# that only shows up when somebody is standing in the building.
#
# HONEST LIMIT, WRITE IT DOWN: this lives in the process. It resets when Render restarts
# the dyno and it does not span workers. It raises the cost of a brute force by orders of
# magnitude, which is what it is for; it is not a distributed rate limiter, and if this
# ever runs multi-worker it belongs in the database.
PAIR_MAX_MISSES = 8              # per ACCOUNT - the identity an attacker must hold
PAIR_MAX_MISSES_IP = 60          # per address - a shared facility NAT must not lock out
PAIR_MISS_WINDOW = 10 * 60
_pair_misses: dict[str, deque] = defaultdict(deque)


def _pair_throttled(key: str, limit: int = PAIR_MAX_MISSES) -> bool:
    hits = _pair_misses[key]
    cutoff = time.monotonic() - PAIR_MISS_WINDOW
    while hits and hits[0] < cutoff:
        hits.popleft()
    return len(hits) >= limit


def _pair_miss(key: str) -> None:
    _pair_misses[key].append(time.monotonic())


def _check(value: str, rx: re.Pattern, what: str) -> None:
    if not rx.match(value):
        raise HTTPException(status_code=400, detail=f"invalid {what}")


def _clean_base_url(raw: str) -> str:
    """Validate + normalize a media-source base_url. Only http(s) with a host is
    allowed — this URL is fetched by the browser, so file://, javascript:, and
    friends must never round-trip. Returns the URL with any trailing slash stripped."""
    url = (raw or "").strip()
    # 2026-10-13 (storage line, rule 10): the address is KEPT (media_sources, and pairings for fifteen minutes - a route
    # that needs no sign-in), so it has a length, and the content rules apply to it like any kept text: an address
    # with a recording folded into it is refused. BASE_URL_MAX argued beside it.
    if len(url) > BASE_URL_MAX:
        raise HTTPException(status_code=400, detail=f"invalid base_url (at most {BASE_URL_MAX:,} characters)")
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.netloc:
        raise HTTPException(status_code=400, detail="invalid base_url (must be http(s)://host)")
    _storage_line_content("base_url", {"base_url": url})
    return url.rstrip("/")


# The longest media folder address kept: 2,048 characters, the length every browser and proxy is sure to carry (the
# long-standing practical limit for a URL). A real one is a host, a port and perhaps a short path - tens of characters.
# For longer: nothing a media agent prints. For shorter: 300 would do today, but an address is not where the line is
# drawn; the content rules are.
BASE_URL_MAX = 2048


# Timestamps here MUST match the format db.py writes (`_now()`): UTC, ISO-8601, with the
# same offset suffix. grants.py compares expiry as STRINGS, which is only correct while
# every writer agrees on the format - so both live in one place rather than being spelled
# out at each call site.
def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _iso_in_days(days: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


def owned_person(account: str, person_id: str) -> dict:
    """Fetch a person or 404 - the ownership gate for everything under them."""
    person = store.get_person(account, person_id)
    if person is None:
        raise HTTPException(status_code=404, detail="no such person")
    return person


def owned_profile(user: str, pid: str) -> dict:
    """Fetch a profile or 404 — the ownership gate for everything under it."""
    profile = store.get_profile(user, pid)
    if profile is None:
        raise HTTPException(status_code=404, detail="no such profile")
    return profile


def _screen(user: str, pid: str) -> "seats.Screen":
    """A dashboard on this login, or one its person shares with it (seats.py part 2); else 404."""
    found = _dashboards.screen(user, pid)
    if found is None:
        raise HTTPException(status_code=404, detail="no such profile")
    return found


def _only_theirs(sc: "seats.Screen", what: str):
    if not sc.mine:
        raise HTTPException(status_code=403, detail=f"Only {(store.person_row(sc.profile['person_id']) or {}).get('name') or 'the person it belongs to'} can {what}.")


def _screen_changed(sc: "seats.Screen", path: str) -> None:
    """Tell the login it is on, and every login it is shared with."""
    _push.publish(sc.account, path)
    for a in _dashboards.readers(sc.profile, sc.account):
        _push.publish(a, path)


_REGISTER_BYTES = {}


@app.get("/api/register")
def get_register(request: Request):
    """The register (register.py): what Nimrod is built from, for people and their AIs to search before building anything.

    Public, like the code it is read from. Built once per server start and sent compressed when the browser takes it
    (about 1.3 MB as it is, under 300 KB compressed)."""
    import gzip
    if not _REGISTER_BYTES:
        raw = json.dumps(register.cached(), ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        _REGISTER_BYTES["raw"], _REGISTER_BYTES["gz"] = raw, gzip.compress(raw, 6)
    headers = {"Cache-Control": "public, max-age=600", "Vary": "Accept-Encoding"}
    if "gzip" in (request.headers.get("accept-encoding") or "").lower():
        return Response(_REGISTER_BYTES["gz"], media_type="application/json", headers={**headers, "Content-Encoding": "gzip"})
    return Response(_REGISTER_BYTES["raw"], media_type="application/json", headers=headers)


@app.get("/api/healthz")
def healthz():
    """Unauthenticated liveness probe: is the app up AND can it reach the database?

    Deliberately reports only the exception CLASS on failure, never the message — this
    endpoint is public, and a psycopg error text can carry host/DSN detail. The class
    name is enough to tell the two failure modes apart: OperationalError means the
    connection is gone (a suspended/unreachable database), while a ProgrammingError
    means the SQL itself is wrong. Full detail goes to the server log.
    """
    engine = "postgres" if DATABASE_URL else "sqlite"
    try:
        store.ping()
    except Exception as e:                                  # noqa: BLE001 - probe reports every failure
        log.exception("healthz: database unreachable")
        return JSONResponse(status_code=503,
                            content={"ok": False, "db": "down", "engine": engine,
                                     "error": type(e).__name__})
    # Not in the status code: something outside may restart the site on that, and a restart is not what these need.
    try:
        store.sign_in_ended("healthz")          # a made-up id: whether the question can be asked, which every signed-in request does
        sign_ins = "ok"
    except Exception as e:                                  # noqa: BLE001 - as above
        log.exception("healthz: the ended sign-ins could not be looked up")
        sign_ins = type(e).__name__
    return {"ok": True, "db": "up", "engine": engine, "sign_ins": sign_ins, "setup": "waiting" if store.setup_left else "done"}


# WHAT VERSION OF THE SITE THIS IS (2026-10-04, version.py says why it is a hash of the client code and
# not the commit). Computed ONCE, at startup: a deploy is a new process, so a new deploy is a new value.
CLIENT_MARKS: dict = {}          # each code file's own mark, from the same read (client_files.py)
SITE_VERSION = safe_code_version(CLIENT_DIR, marks=CLIENT_MARKS)
DEPLOY_COMMIT = deploy_commit()


@app.get("/api/version")
def site_version(request: Request):
    """Unauthenticated, tiny and cacheable: every screen polls it (client: version_watch.js).

    Public on purpose - a screen that has lost its sign-in still needs to pick up the fix for that -
    and it says nothing a visitor cannot already read: the repo is public. An ETag lets a poll that
    finds nothing new cost a 304 with no body; `no-cache` makes the browser ask rather than guess.
    """
    etag = f'"{SITE_VERSION}"'
    headers = {"ETag": etag, "Cache-Control": "no-cache"}
    asked = [t.strip().removeprefix("W/") for t in (request.headers.get("if-none-match") or "").split(",")]
    if etag in asked or "*" in asked:
        return Response(status_code=304, headers=headers)
    return JSONResponse({"version": SITE_VERSION, "commit": DEPLOY_COMMIT}, headers=headers)


def _site_owner_flag(request: Request, user: str) -> bool:
    """`site_owner` on /api/whoami and /api/me (row 2.145 step 5): whether this person may queue a site default. It only
    decides whether the editor draws its Save; every route that keeps one asks site_owner.py again (its rule 4)."""
    return site_owner.is_site_owner(request, user)


def _site_owner_why(request: Request, user: str) -> str:
    """`owner_why` (note GS): why `site_owner` is what it is, for the editor to say (site_owner.py `owner_status`)."""
    return site_owner.owner_status(request, user)[1]


@app.get("/api/whoami")
def whoami(request: Request, user: str = Depends(current_user)):
    return {"user": user, "site_owner": _site_owner_flag(request, user), "owner_why": _site_owner_why(request, user)}


# ----------------------------------------------------------- the site's defaults outbox (row 2.145 step 5c)
# An owner's "Save as the site default" QUEUES a checked entry here; Code applies "Copy the saved defaults" with
# web/tools/apply_site_defaults.py and commits it. Nothing here changes what anybody is shown: the defaults are the code.
# EVERY ROUTE ASKS WHO IS ASKING AND CHECKS WHAT IT IS GIVEN, AGAIN (site_owner.py rule 4, site_defaults.py rule 2).
def _site_owner_only(request: Request, user: str) -> None:
    if not site_owner.is_site_owner(request, user):
        raise HTTPException(status_code=403, detail=site_defaults.SAY_NOT_OWNER)


def _shipped_defaults():
    """The defaults this deploy ships (nimrod_defaults.js, between its markers), or {} when it cannot be read."""
    try:
        return site_defaults.read_block((CLIENT_DIR / "nimrod_defaults.js").read_text(encoding="utf-8")) or {}
    except OSError:
        return {}


@app.post("/api/site-defaults")
def save_site_default(request: Request, payload: dict = Body(...), user: str = Depends(current_user)):
    """{kind, path, body} (a room, a village scene, a Town place) or {kind: 'words', rows: [{page, old, new}]}."""
    _site_owner_only(request, user)
    try:
        if payload.get("kind") == site_defaults.WORDS:
            entries = [(site_defaults.WORDS, [r["page"], r["old"]], r) for r in site_defaults.clean_words(payload.get("rows"))]
        else:
            e = site_defaults.clean_entry(payload.get("kind"), payload.get("path"), payload.get("body"))
            entries = [(e["kind"], e["path"], e["body"])]
    except site_defaults.Refused as e:
        log.warning("site defaults: refused a save status=%s", e.status)
        raise HTTPException(status_code=e.status, detail=e.detail)
    # Rule 4: room for them all (a save of a thing already waiting replaces it, so it takes no more room).
    have = {site_defaults.entry_key(s["kind"], s["path"]) for s in store.site_default_waiting()}
    if len(have | {site_defaults.entry_key(k, p) for k, p, _ in entries}) > site_defaults.WAITING_MAX:
        raise HTTPException(status_code=507, detail=site_defaults.SAY_FULL)
    # `by` is the owner who saved it (the person signed in here), not a screen's account the page happens to run on.
    by = site_owner.owner_status(request, user)[0] or user
    replaced = sum(1 for k, p, b in entries if store.site_default_put(k, p, b, by)["replaced"])
    return {"ok": True, "saved": len(entries), "replaced": replaced, "waiting": store.site_default_count()}


@app.get("/api/site-defaults")
def list_site_defaults(request: Request, user: str = Depends(current_user)):
    """What is waiting (each with `in_site`: the deploy already ships exactly it), and the text to copy for Code."""
    _site_owner_only(request, user)
    saves = store.site_default_waiting()
    shipped = _shipped_defaults()
    date = datetime.now(timezone.utc).date().isoformat()
    return {
        "saves": [{"id": s["id"], "kind": s["kind"], "path": s["path"], "at": s["at"], "by": s["by"],
                   "in_site": (site_defaults.in_site(s["kind"], s["path"], s["body"], shipped)
                               if s["kind"] != site_defaults.WORDS else None)} for s in saves],
        "copy": site_defaults.copy_text(saves, date),
    }


@app.get("/api/site/accounts")
def site_accounts(request: Request, user: str = Depends(current_user)):
    """The site's accounts, for its owners only (2026-12-14, Mike: "Can you see how many accounts there are on
    Nimrod? I may have asked him to make an account and forgot about it."). Each: its first person's own name, how it
    signs in, since when, its people, dashboards and screens, when a screen was last seen, and whether it is the owner's
    own. The account id itself is never sent, only its last four characters, so two accounts with one name can be told
    apart. Shown on /site_accounts.html."""
    _site_owner_only(request, user)
    me = site_owner.owner_status(request, user)[0] or user
    rows = store.site_accounts()
    return {"count": len(rows), "accounts": [
        {"mine": r["id"] == me, "tail": r["id"][-4:], "sign_in": r["sign_in"], "name": r["name"], "since": r["since"],
         "people": r["people"], "dashboards": r["dashboards"], "screens": r["screens"], "last_seen": r["last_seen"]}
        for r in rows]}


# THE OLD SAVED NAMES (row 2.870, 2027-01-01, Mike: a button only the owner sees, no terminal and no database address). Every answer is numbers,
# and what goes wrong is said by its kind: a database error's own words can quote a row.
def _saved_names(request: Request, user: str, do):
    _site_owner_only(request, user)
    try:
        return do()
    except clear_saved_names.Stop as e:
        raise HTTPException(status_code=409, detail=str(e))
    except Exception as e:  # noqa: BLE001
        log.error("saved names: stopped on %s", type(e).__name__)
        raise HTTPException(status_code=500, detail="It stopped on a fault, and nothing was changed.") from None


@app.get("/api/site/saved-names")
def count_saved_names(request: Request, user: str = Depends(current_user)):
    """How many settings still hold names old versions saved (clear_saved_names.py). Changes nothing."""
    return _saved_names(request, user, lambda: clear_saved_names.on_site_count(store))


@app.post("/api/site/saved-names/clear")
def clear_old_saved_names(request: Request, payload: dict = Body(...), user: str = Depends(current_user)):
    """{expect: the count that was shown}. Any other number now changes nothing (409)."""
    expect = payload.get("expect")
    if not isinstance(expect, int) or isinstance(expect, bool) or expect < 0:
        raise HTTPException(status_code=400, detail="Count them first.")
    return _saved_names(request, user, lambda: {"cleared": clear_saved_names.on_site_clear(store, expect)})


@app.post("/api/site/saved-names/back")
def put_back_saved_names(request: Request, user: str = Depends(current_user)):
    return _saved_names(request, user, lambda: clear_saved_names.on_site_restore(store))


@app.post("/api/site-defaults/{sid}/withdraw")
def withdraw_site_default(sid: str, request: Request, user: str = Depends(current_user)):
    """Take one waiting entry out (it is in the site now, or it was not wanted)."""
    _site_owner_only(request, user)
    _check(sid, ID_RE, "saved default id")
    if not store.site_default_withdraw(sid):
        raise HTTPException(status_code=404, detail="no such saved default")
    return {"ok": True, "waiting": store.site_default_count()}


# ---------------------------------------------------------------- profiles
@app.get("/api/profiles")
def list_profiles(person: str = "", user: str = Depends(current_user)):
    """`?person=<id>` narrows to one person's screens; without it, the whole account's.

    The default stays "everything" so the kiosk's any-screen-will-do fallback and any
    older client keep working; every row names its person either way."""
    store.ensure_default_person(user)
    if person:
        _check(person, ID_RE, "person id")
        owned_person(user, person)
    return {"profiles": _dashboards.listed(user, person or None)}


@app.post("/api/profiles")
def create_profile(body: ProfileCreate, user: str = Depends(current_user)):
    _check(body.name, NAME_RE, "profile name")
    # A screen with no person has no answer to "whose is this?", so one is always
    # assigned - the caller's choice, or the account's default person.
    person_id = body.person_id or store.ensure_default_person(user)
    _check(person_id, ID_RE, "person id")
    owned_person(user, person_id)
    account, on_it = user, person_id
    shared = _dashboards.home_of(user, person_id)           # made for somebody who shares theirs: it is made on their login
    if shared:
        account, on_it = shared[1]["account_id"], shared[1]["id"]
    adding = quota.row_size(body.name, account, on_it, _now_iso()) + 32        # + its id
    _room_for(account, adding, "screen")
    made = store.create_profile(account, body.name, on_it)
    _usage.added(account, adding)
    return {**made, "person_id": person_id, "theirs": True} if shared else made


@app.get("/api/profiles/{pid}")
def get_profile(pid: str, user: str = Depends(current_user)):
    _check(pid, ID_RE, "profile id")
    return _screen(user, pid).view()


@app.patch("/api/profiles/{pid}")
def rename_profile(pid: str, body: ProfileCreate, user: str = Depends(current_user)):
    sc = _screen(user, pid)
    _check(body.name, NAME_RE, "profile name")
    store.rename_profile(sc.account, pid, body.name)
    return _screen(user, pid).view()


@app.put("/api/profiles/{pid}/person")
def move_profile(pid: str, body: ProfileMove, user: str = Depends(current_user)):
    """Hand a screen to a different person. The screen keeps its modules and its own
    settings; what changes is whose bindings and whose output routing drive it."""
    _check(pid, ID_RE, "profile id")
    _check(body.person_id, ID_RE, "person id")
    _only_theirs(_screen(user, pid), "move this dashboard to somebody else")
    owned_person(user, body.person_id)
    store.move_profile(user, pid, body.person_id)
    return store.get_profile(user, pid)


@app.delete("/api/profiles/{pid}")
def delete_profile(pid: str, user: str = Depends(current_user)):
    """Remove a screen. Its append-only events SURVIVE by design (see db.delete_profile)."""
    _only_theirs(_screen(user, pid), "delete this dashboard")
    store.delete_profile(user, pid)
    _usage.forget(user)                     # room was made: count afresh (quota.py)
    return {"ok": True}


@app.post("/api/profiles/{pid}/modules")
def add_module(pid: str, body: ModuleAdd, request: Request, user: str = Depends(current_user)):
    _check(pid, ID_RE, "profile id")
    _check(body.type, ID_RE, "module type")
    sc = _screen(user, pid)
    if body.type in handover.LEFT_OUT or body.type == seats.PRIVATE_PANEL:
        _only_theirs(sc, "add that panel here")
    if not _alpha.may_add(request, user, sc.account, body.type):
        raise HTTPException(status_code=403, detail=alpha_stage.SAY_NOT_YET)
    adding = quota.row_size(body.type, pid, _now_iso()) + 40                    # + its id and position
    _room_for(sc.account, adding, "module")
    made = store.add_module(pid, body.type)
    _usage.added(sc.account, adding)
    return made


@app.delete("/api/profiles/{pid}/modules/{mid}")
def remove_module(pid: str, mid: str, user: str = Depends(current_user)):
    _check(pid, ID_RE, "profile id")
    _check(mid, ID_RE, "module id")
    sc = _screen(user, pid)
    type_ = next((m["type"] for m in sc.view()["modules"] if m["id"] == mid), "")
    if type_ == seats.PRIVATE_PANEL:
        _only_theirs(sc, "remove that panel")
    _alpha.note_removed(sc.account, type_)
    store.remove_module(sc.account, pid, mid)
    _usage.forget(sc.account)
    return {"ok": True}


# ------------------------------------------------------------------- pairing
# HOW A DEVICE JOINS AN ACCOUNT WITHOUT ANYBODY TRANSCRIBING A URL.
#
# Before this, connecting a bedside kiosk meant reading an IP address off one machine and
# typing it into a browser on another - an IT task wearing the clothes of a product, and
# the reason the media agent was unusable by the people it exists for. Mike's question was
# "walk me through what someone's grandma has to do", and there was no acceptable answer.
#
# Now: the agent prints six characters, the person types them in, done. Same shape as
# Plex, Chromecast and Tailscale, and none of those make anyone transcribe an address.
#
# THE ADDRESS PROBLEM, AND WHERE IT IS SOLVED. The agent cannot know which of its
# addresses the browser can reach - `localhost` works only when they are the same machine,
# a LAN address only from the same network, and it has no way to test either. The BROWSER
# knows, because it is the thing doing the reaching. So the agent offers CANDIDATES here,
# and the client probes them and keeps the one that answers (see media.js). The server
# never guesses, and "which address do I type" stops existing as a question.
@app.post("/api/pair/request")
def pair_request(body: PairRequest, request: Request):
    """UNAUTHENTICATED, and it has to be: the agent has no account. That is the whole
    problem it is solving.

    What it can do is therefore deliberately tiny - mint a short-lived code that is
    worthless until a signed-in person claims it. It grants nothing, reveals nothing, and
    reaches nothing."""
    _check(body.label, NAME_RE, "device label")
    if body.agent_id:
        _check(body.agent_id, ID_RE, "agent id")
    # Validated here rather than at claim time, so a mistyped --platform or a bad
    # interface guess fails on the machine where somebody can still see the console.
    urls = [_clean_base_url(u) for u in (body.base_urls or [])][:8]
    if not urls:
        raise HTTPException(status_code=400, detail="at least one base_url is required")
    store.sweep_pairings()
    pairing = store.create_pairing(body.agent_id or "", body.label, urls)
    log.info("pairing requested for %r from %s", body.label, request.client.host if request.client else "?")
    return pairing


@app.get("/api/pair/status/{code}")
def pair_status(code: str):
    """The agent polls this to know when to stop showing the code.

    It answers ONE BIT - claimed or not - and never who claimed it. The agent has no
    account and is not entitled to learn whose it just joined; it only needs to know it
    can stop printing six characters at a wall."""
    pairing = store.get_pairing(normalize_code(code))
    if pairing is None:
        return {"claimed": False, "known": False}
    return {"claimed": bool(pairing["claimed_by"]), "known": True}


@app.post("/api/pair/claim")
def pair_claim(body: PairClaim, request: Request, user: str = Depends(current_user)):
    """Signed in, someone types the six characters. This consumes the code and hands back
    the candidate addresses for the CLIENT to probe.

    It deliberately does NOT create the media source. The winning address is whichever one
    the browser can actually reach, the browser is the only thing that can find that out,
    and it already has an endpoint for creating a source. A server that guessed here would
    save a round trip and be wrong at a bedside."""
    code = normalize_code(body.code)
    client_ip = request.client.host if request.client else "?"
    if _pair_throttled(user) or _pair_throttled(f"ip:{client_ip}", PAIR_MAX_MISSES_IP):
        raise HTTPException(status_code=429, detail="too many wrong codes - wait a few minutes")
    if len(code) != PAIR_CODE_LEN:
        raise HTTPException(status_code=400, detail=f"a pairing code is {PAIR_CODE_LEN} characters")

    status, pairing = store.claim_pairing(code, user)
    if status != "ok":
        _pair_miss(user)
        _pair_miss(f"ip:{client_ip}")
        # Three distinct messages, because they send a person to three different places.
        # "Already used" tells them to look for a code that is working; "expired" tells
        # them to restart the agent; "no such code" tells them to check what they typed.
        # Collapsing these into one polite failure is how someone ends up reinstalling
        # something that was never broken.
        detail = {
            "unknown": "we don't have that code - check the characters and try again",
            "expired": "that code has expired - restart the agent to get a new one",
            "claimed": "that code has already been used",
        }[status]
        raise HTTPException(status_code=404 if status == "unknown" else 409, detail=detail)
    return pairing


# ------------------------------------------------------- screen pairing
# HOW A FAMILY ADOPTS A BEDSIDE SCREEN, without anybody having to email us.
#
# A screen that nobody signs into needs a credential of its own - it reboots at 3am and
# has to come back by itself. Until now those credentials lived only in a server
# environment variable, so creating one required the hosting dashboard, so the whole
# unattended-kiosk feature was founder-only.
#
# The dance is the media-agent pairing flow's, proven and deliberately copied.


@app.post("/api/screen-pair/request")
def screen_pair_request(body: ScreenPairRequest, request: Request):
    """UNAUTHENTICATED, and it has to be: the screen has no account yet. That is the whole
    problem it is solving.

    What it can do is therefore tiny - mint a short-lived code that is worthless until a
    signed-in person claims it. No key exists at this point; there is nothing in the row
    to steal."""
    _check(body.label, NAME_RE, "screen name")
    store.sweep_screen_pairings()
    return store.create_screen_pairing(body.label.strip()[:60])


@app.post("/api/screen-pair/status")
def screen_pair_status(body: ScreenPairPoll):
    """Has somebody claimed it yet, and if so here is the key.

    A POST rather than a GET, because the poll token is a secret and secrets do not belong
    in a URL - they land in access logs, proxies and browser history. Same reasoning as the
    drive ticket.

    THE POLL TOKEN IS WHAT MAKES THIS SAFE. The CODE is displayed on a screen in a room, so
    anybody walking past can read it; that is fine for claiming, which needs a sign-in. It
    is NOT fine for collecting. Without the token, whoever glimpsed the code could take the
    key the instant it was minted."""
    _check(body.code, ID_RE, "code")
    state, key = store.screen_pairing_status(body.code.strip().upper(), body.poll_token or "")
    if state == "claimed":
        return {"state": "claimed", "device_key": key}
    return {"state": state}


@app.post("/api/screen-pair/claim")
def screen_pair_claim(body: ScreenPairClaim, user: str = Depends(current_user)):
    """A signed-in person adopts the screen. Requires an account - that IS the security."""
    _check(body.code, ID_RE, "code")
    label = _screen_name(body.label) if (body.label or "").strip() else None
    state, info = store.claim_screen_pairing(body.code.strip().upper(), user, label)
    if state == "ok":
        return {"ok": True, **(info or {})}
    detail = {
        "unknown": "no such code - check it and try again",
        "expired": "that code has expired; the screen can show a new one",
        "claimed": "that code has already been used",
    }[state]
    raise HTTPException(status_code=404 if state == "unknown" else 409, detail=detail)


@app.get("/api/what-we-store")
def what_we_store():
    """EVERYTHING THIS SERVER HOLDS, generated from the real schema.

    UNAUTHENTICATED ON PURPOSE. A privacy claim you have to sign in to read is a privacy
    claim nobody checks, and the whole value of this one is that it is checkable.

    IT IS GENERATED RATHER THAN WRITTEN because the written version had already gone out of
    date: the landing page said the server holds an email, screen names and a few hundred
    bytes of settings, "that is all of it", while the database had quietly grown a person's
    NAME, append-only event streams, media-source addresses and drive grants. A table with
    no description is reported as undocumented rather than omitted, so this page can only
    ever drift in the direction of admitting more.

    It describes the SHAPE of the storage - table names and what they are for - and returns
    nobody's data.

    `limit` (2026-10-14, quota.py): how much one login may keep, said in a sentence. A signed-in login's own
    count is GET /api/me/storage.
    """
    lim = quota.limit_bytes()
    return {**store.describe_storage(), "browser": COOKIE_WORDS, "limit": {"bytes": lim, "text": quota.limit_sentence(lim)}}


# Five seconds: a count of a login near the limit takes about a quarter of a second (measured, 250,000 rows), so
# this bounds what reloading the account page can cost to one count every five seconds. For longer: cheaper still,
# but "I removed something and the page did not change" for longer. Removing anything forgets the count anyway.
MY_STORAGE_FRESH_S = 5.0


@app.get("/api/me/storage")
def my_storage(user: str = Depends(current_user)):
    """How much THIS login keeps here, of how much it may (quota.py): the total, what uses it (largest first, in the
    same words the refusal uses), and a sentence. Counted fresh unless the last count is under MY_STORAGE_FRESH_S
    old (a page reloaded in a loop must not become a loop of counts; removing anything forgets the count, so it is
    right straight after). The login's own count only - never anybody else's."""
    now = time.monotonic()
    last = _usage.peek(user)
    if last and now - last["at"] < MY_STORAGE_FRESH_S:
        u = {"bytes": last["bytes"] + last["added"], "rows": last["rows"], "tables": last["tables"]}
    else:
        u = store.account_usage(user)
        _usage.store(user, u, now)
    lim = quota.limit_bytes()
    parts = [{"table": t, "what": quota.WORDS.get(t, t), "rows": v["rows"], "bytes": v["bytes"]}
             for t, v in sorted(u["tables"].items(), key=lambda kv: -kv[1]["bytes"])]
    return {"used": u["bytes"], "rows": u["rows"], "limit": lim, "over": lim is not None and u["bytes"] > lim,
            "parts": parts, "text": quota.usage_sentence(u["bytes"], lim)}


# A screen's name: the same characters as any other name here (NAME_RE), trimmed, and at most
# SCREEN_NAME_MAX long. 60, not NAME_RE's 64, because that is what a screen asking for a code has
# always been cut to (`screen_pair_request`), so a name means the same thing whichever way it came in.
SCREEN_NAME_MAX = 60


def _screen_name(raw: str | None) -> str:
    name = (raw or "").strip()
    if not name or len(name) > SCREEN_NAME_MAX or not NAME_RE.fullmatch(name):
        raise HTTPException(status_code=400, detail="invalid screen name")
    return name


# *** RENAMING AND REMOVING A SCREEN NEED A PERSON, NOT A SCREEN (2026-10-09). *** A request let in
# only by a screen's own key - a screen in a room, which anybody walking past can press - may LIST the
# account's screens but not change them. The same line the Claude key and invites already draw
# (claims.REFUSAL_TEXT["screen"]). A browser that holds a screen's key AND a sign-in for the same
# account (the owner's own computer that once opened a screen page, identity.signed_in_here) is a
# person, so it may. If nobody answers, nothing happens: the screen keeps working.
SCREEN_CHANGE_REFUSAL = "Rename or remove a screen from your own phone or computer, signed in - not from a screen in a room."


def _screen_may_change(request: Request, user: str) -> bool:
    return signed_in_here(request, user) or not via_device_key(request)


def _signed_in_only(request: Request, user: str) -> None:
    """What needs a person and not a screen (_screen_may_change), for the routes that say so in `detail`."""
    if not _screen_may_change(request, user):
        raise HTTPException(status_code=403, detail=claims.REFUSAL_TEXT["screen-change"])


@app.get("/api/screens")
def list_screens(request: Request, user: str = Depends(current_user)):
    """The screens this account has adopted. NEVER returns the secrets.

    `this` on a row: the request came in on that screen's own key (the list says "(this one)").
    `can_change`: whether this request may rename or remove (see SCREEN_CHANGE_REFUSAL), so the page
    can say so instead of offering buttons that will be refused."""
    rows = store.list_device_keys(user, request.headers.get("X-Device-Key"))
    for r in rows:      # (2026-12-27) what a controller could be given to run, for the ones that said what they are
        if r["firmware"]:
            r["firmware_options"] = device_updates.options(_firmware_manifest.get(), r["firmware"])
            r["firmware_name"] = device_updates.name_of(_firmware_manifest.get(), r["firmware"])
    names = {p["id"]: p["name"] for p in store.list_people(user)}      # (row 2.923) who each is for, by name
    for r in rows:
        for k, pid in (("person", "id"), ("person_want", "person_id")):
            if r[k]:
                r[k] = {"id": r[k].get(pid) or "", "lock": bool(r[k].get("lock")), "name": names.get(r[k].get(pid), "")}
    return {"screens": rows,
            "can_change": _screen_may_change(request, user)}


@app.patch("/api/screens/{key_id}")
def rename_screen(key_id: str, body: ScreenRename, request: Request, user: str = Depends(current_user)):
    """Give a screen on this account a new name. Owner-only: another account's screen is the same 404
    as no screen at all."""
    _check(key_id, ID_RE, "screen id")
    name = _screen_name(body.label)
    if not _screen_may_change(request, user):
        raise HTTPException(status_code=403, detail=SCREEN_CHANGE_REFUSAL)
    if not store.rename_device_key(user, key_id, name):
        raise HTTPException(status_code=404, detail="no such screen")
    return {"ok": True, "label": name}


# ------------------------------------------------------------- what a device shows
# Mike, 2026-12-09: "Could you make it so I could select which Nimrod module/dashboard shows on it from another device
# logged into Nimrod. I think there should be a feature on dashboards/modules to show them on X device anyway."
#
# A DEVICE SAYS WHAT IT CAN SHOW; A PERSON PICKS ONE OF THOSE. The Core Ink cannot run the site's modules (no browser on
# it), so it carries its own versions of a few, and only it knows which. It sends their ids and names with its own key;
# the screens list offers exactly those. (2026-12-10) A browser screen with its own key says `any_module` instead, once
# somebody has turned that on for it (screen_sent.js: off by default, per device), and may then be sent any module.
# A browser screen that has not said (or said no) is offered nothing.
# Choosing needs a person, as renaming does (SCREEN_CHANGE_REFUSAL): a screen in a room may not set what another shows.
#
# THE NUMBERS (Rule 1, argued): up to 24 things a device can show (the Core Ink has two; a list longer than a screen of
# choices is a list nobody reads), ids as the site's module types (letters, digits, - and _, up to 40), names as a
# screen's (NAME_RE, up to 40: a choice in a list, not a sentence).
SHOW_ID_RE = re.compile(r"^[a-z][a-z0-9_-]{0,39}$")
CAN_SHOW_MAX = 24
SHOW_NAME_MAX = 40


class DeviceCanShow(BaseModel):
    can_show: list = []   # any list: _clean_can_show keeps the good items, so one bad one does not lose the rest
    # A browser screen that may be sent any module (screen_sent.js). Taken as sent and turned on only by a real true:
    # a `bool` field would turn "yes" (or 1) into true, and this is a yes that opens the screen to being sent things.
    any_module: object = False


class ScreenShows(BaseModel):
    shows: str = ""


def _clean_can_show(items: list) -> list[dict]:
    out, seen = [], set()
    for x in items or []:
        if not isinstance(x, dict):
            continue
        sid, name = str(x.get("id") or ""), str(x.get("label") or "").strip()
        if not SHOW_ID_RE.fullmatch(sid) or sid in seen:
            continue
        if not name or len(name) > SHOW_NAME_MAX or not NAME_RE.fullmatch(name):
            name = sid
        seen.add(sid)
        out.append({"id": sid, "label": name})
        if len(out) >= CAN_SHOW_MAX:
            break
    return out


@app.post("/api/device/shows")
def device_shows(body: DeviceCanShow, request: Request, user: str = Depends(current_user)):
    """A DEVICE ASKS WHAT IT SHOULD SHOW, saying what it can. Only with its own key: a signed-in browser has no device
    row to report for. Answers {"shows": id} ("" = its own choice)."""
    key = request.headers.get("X-Device-Key") or ""
    if not key or not via_device_key(request):
        raise HTTPException(status_code=400, detail="this is for a device signed in with its own key")
    got = store.device_report(key, _clean_can_show(body.can_show), body.any_module is True)
    if got is None:
        raise HTTPException(status_code=401, detail="unknown device")
    return {"shows": got["shows"]}


@app.put("/api/screens/{key_id}/shows")
def set_screen_shows(key_id: str, body: ScreenShows, request: Request, user: str = Depends(current_user)):
    """Choose what a screen on this account shows ("" = its own choice). A person only, as renaming."""
    _check(key_id, ID_RE, "screen id")
    shows = (body.shows or "").strip()
    if shows and not SHOW_ID_RE.fullmatch(shows):
        raise HTTPException(status_code=400, detail="invalid module")
    if not _screen_may_change(request, user):
        raise HTTPException(status_code=403, detail=SCREEN_CHANGE_REFUSAL)
    state = store.set_device_shows(user, key_id, shows)
    if state == "unknown":
        raise HTTPException(status_code=404, detail="no such screen")
    if state == "cannot":
        raise HTTPException(status_code=400, detail="that screen cannot show that")
    return {"ok": True, "shows": shows}


# ------------------------------------------------------------- who a screen is for (row 2.923; client/screen_person.js)
# Mike, 2026-12-31: pairing a screen ties it to the account and asks nothing. Who it is for is picked on it, and "hopefully you
# could also force that from somewhere else". The screen says who it is for with its own key and is told what it was asked to be;
# asking needs a person, as renaming does (SCREEN_CHANGE_REFUSAL). THIS DOES NOT LIMIT THE SCREEN'S KEY, which still opens the
# whole account.
DEVICE_PERSON_PATH = "/api/device/person"


class DevicePerson(BaseModel):
    person_id: str = ""
    locked: bool = False
    done: str = ""      # the order it has finished with (its `n`)


class ScreenPerson(BaseModel):
    person_id: str = ""     # "" = never mind
    lock: bool = False


@app.post(DEVICE_PERSON_PATH)
def device_person(body: DevicePerson, request: Request, user: str = Depends(current_user)):
    key = request.headers.get("X-Device-Key") or ""
    if not key or not via_device_key(request):
        raise HTTPException(status_code=400, detail="this is for a device signed in with its own key")
    if body.person_id:
        _check(body.person_id, ID_RE, "person id")
    got = store.screen_person(key, body.person_id, body.locked, body.done[:40])
    if got is None:
        raise HTTPException(status_code=401, detail="unknown device")
    want = got["want"]
    if want:
        who = store.get_person(user, str(want.get("person_id") or ""), profile=True)
        want = {**want, "name": who["name"]} if who else None     # somebody taken off the account since
    return {"want": want}


@app.put("/api/screens/{key_id}/person")
def set_screen_person(key_id: str, body: ScreenPerson, request: Request, user: str = Depends(current_user)):
    """Ask a screen on this account to be for somebody, and maybe only them. A person only, as renaming."""
    _check(key_id, ID_RE, "screen id")
    if not _screen_may_change(request, user):
        raise HTTPException(status_code=403, detail=SCREEN_CHANGE_REFUSAL)
    want = None
    if body.person_id:
        _check(body.person_id, ID_RE, "person id")
        owned_person(user, body.person_id)
        if not store.list_profiles(user, body.person_id):
            raise HTTPException(status_code=409, detail="They have no dashboard yet. Make one for them first, then set this screen.")
        want = {"person_id": body.person_id, "lock": body.lock, "n": secrets.token_hex(6)}
    state = store.set_screen_person(user, key_id, want)
    if state == "unknown":
        raise HTTPException(status_code=404, detail="no such screen")
    if state == "cannot":
        raise HTTPException(status_code=409, detail="That screen has not said who it is for yet. Open its dashboard, then try again.")
    if want:
        _push.publish(user, DEVICE_PERSON_PATH)
    return {"ok": True}


# ------------------------------------------------------------- a controller's program, over Wi-Fi (device_updates.py)
_firmware_manifest = device_updates.Manifest(str(CLIENT_DIR / "firmware" / "manifest.json"))


class ScreenFirmware(BaseModel):
    target: str = ""


@app.post("/api/device/firmware")
def device_firmware(request: Request, body: dict = Body(...), user: str = Depends(current_user)):
    """A CONTROLLER SAYS WHAT IT RUNS and is told what to install: {"update": null}, or the signed update a person
    pressed for. Only with its own key, as /api/device/shows."""
    key = request.headers.get("X-Device-Key") or ""
    if not key or not via_device_key(request):
        raise HTTPException(status_code=400, detail="this is for a device signed in with its own key")
    report = device_updates.clean_report(body)
    if report is None:
        raise HTTPException(status_code=400, detail="invalid report")
    want = store.device_firmware(key, report)
    if want is None:
        raise HTTPException(status_code=401, detail="unknown device")
    manifest = _firmware_manifest.get()
    if want and (report["failed"] or device_updates.done(manifest, report, want)):
        store.device_firmware_settled(key, want)
        want = ""
    return {"update": device_updates.offer(manifest, report, want)}


@app.put("/api/screens/{key_id}/firmware")
def set_screen_firmware(key_id: str, body: ScreenFirmware, request: Request, user: str = Depends(current_user)):
    """Update a controller on this account, or change what it runs ("" = never mind). A person only, as renaming."""
    _check(key_id, ID_RE, "screen id")
    if not _screen_may_change(request, user):
        raise HTTPException(status_code=403, detail=SCREEN_CHANGE_REFUSAL)
    row = next((r for r in store.list_device_keys(user) if r["id"] == key_id), None)
    if row is None:
        raise HTTPException(status_code=404, detail="no such screen")
    if body.target and body.target not in {o["target"] for o in
                                           device_updates.options(_firmware_manifest.get(), row["firmware"])}:
        raise HTTPException(status_code=400, detail="that device cannot run that")
    if not store.set_firmware_want(user, key_id, body.target):
        raise HTTPException(status_code=404, detail="no such screen")
    return {"ok": True, "target": body.target}


@app.delete("/api/screens/{key_id}")
def revoke_screen(key_id: str, request: Request, user: str = Depends(current_user)):
    """Unadopt a screen. Immediate - the next request it makes is a 401.

    THE ONLY WAY TO TURN A LOST SCREEN OFF, so it matters that it exists before anybody
    has a screen to lose."""
    if not _screen_may_change(request, user):
        raise HTTPException(status_code=403, detail=SCREEN_CHANGE_REFUSAL)
    if not store.revoke_device_key(user, key_id):
        raise HTTPException(status_code=404, detail="no such screen")
    return {"ok": True}


# ------------------------------------------------------------- media sources
# Per-user registry of connected media folders (each a user-run media agent). The
# server stores only the reference {label, base_url, kind}; the client resolver
# fetches listings + bytes straight from base_url. The server never sees the bytes.
@app.get("/api/media-sources")
def list_sources(request: Request, person_id: str | None = None, user: str = Depends(current_user)):
    """With `person_id`, what THAT PERSON'S screens may use: their own sources plus the
    account-wide ones. Without it, everything the account owns - the management view.

    THE OWNERSHIP CHECK IS NOT DECORATION. Without it this endpoint would take any person
    id and answer, which turns a media list into a way of asking whether a person id is
    real. `owned_person` raises the same 404 for "does not exist" and "not yours", which is
    what keeps the two indistinguishable from outside.

    `can_change`: whether this request may move, set or remove one (a screen's own key may not), as in list_screens.
    """
    if person_id:
        _check(person_id, ID_RE, "person id")
        owned_person(user, person_id)
    return {"sources": store.list_sources(user, person_id=person_id), "can_change": _screen_may_change(request, user)}


@app.post("/api/media-sources")
def create_source(body: SourceCreate, request: Request, user: str = Depends(current_user)):
    """Add a folder. A screen may: the Media page is drawn on one, and a helper's pairing code is typed in there. What a screen
    may not change (move_source) it may not get by adding, either: a folder that removes pictures, or one person's folder
    again for everybody or for somebody else."""
    _check(body.label, NAME_RE, "source label")
    if body.kind not in SOURCE_KINDS:
        raise HTTPException(status_code=400, detail="invalid source kind")
    base_url = _clean_base_url(body.base_url)
    # No person means the account's, which is what every source was before this existed.
    pid = (body.person_id or "").strip()
    if pid:
        _check(pid, ID_RE, "person id")
        owned_person(user, pid)
    if body.on_remove is not None and body.on_remove not in SOURCE_ON_REMOVE:
        raise HTTPException(status_code=400, detail="on_remove is keep or remove")
    if body.on_remove == "remove" or any(r["base_url"] == base_url and r["person_id"] and r["person_id"] != pid
                                         for r in store.list_sources(user)):
        _signed_in_only(request, user)
    adding = quota.row_size(body.label, base_url, body.kind, user, pid, body.on_remove, _now_iso()) + 32
    _room_for(user, adding, "media source")
    made = store.create_source(user, body.label, base_url, body.kind, person_id=pid or None, on_remove=body.on_remove)
    _usage.added(user, adding)
    return made


@app.patch("/api/media-sources/{sid}")
def move_source(sid: str, body: SourceMove, request: Request, user: str = Depends(current_user)):
    """Move a source between "the account's" and "one person's".

    BOTH DIRECTIONS MATTER. Narrowing is the privacy fix - a resident's albums stop being
    on everybody's screens. WIDENING is the commoner mistake: a family photo folder set up
    on one person's screen, which everybody then wants, and which without this is stuck.
    Signed in, not from a screen in a room: it decides whose screens show whose pictures.
    """
    _signed_in_only(request, user)
    _check(sid, ID_RE, "source id")
    # remove this picture (2026-10-10): a body carrying only `on_remove` changes only that. A body with `person_id`,
    # or with neither (what this route always took), moves the source as before.
    sent = body.model_fields_set
    if "on_remove" in sent:
        if body.on_remove not in SOURCE_ON_REMOVE:
            raise HTTPException(status_code=400, detail="on_remove is keep or remove")
        if not store.set_source_on_remove(user, sid, body.on_remove):
            raise HTTPException(status_code=404, detail="no such source")
        if "person_id" not in sent:
            return store.get_source(user, sid)
    pid = (body.person_id or "").strip()
    if pid:
        _check(pid, ID_RE, "person id")
        owned_person(user, pid)
    if not store.set_source_person(user, sid, pid or None):
        raise HTTPException(status_code=404, detail="no such source")
    return store.get_source(user, sid)


@app.delete("/api/media-sources/{sid}")
def remove_source(sid: str, request: Request, user: str = Depends(current_user)):
    _signed_in_only(request, user)
    _check(sid, ID_RE, "source id")
    if not store.remove_source(user, sid):
        raise HTTPException(status_code=404, detail="no such source")
    _usage.forget(user)
    return {"ok": True}


def _last_changes(body: LastChanges, read, save, allowed=None):
    """A closing page's last changes, put on the row through the row's own two routes (last_changes.py). `read()` is its GET and
    `save(StatePut)` its PUT, so who may read it and change it is asked there, as for any save.
    `allowed(StatePut)`: a refusal that hangs on what the save would change. Asked of all that was sent, before any of it is left
    alone, so a screen is told the same no here as there."""
    for _ in range(last_changes.TRIES):
        cur = read()
        row = cur.get("data") or {}
        if allowed:
            allowed(StatePut(data={**row, **body.changes}, base_version=cur.get("version", 0)))
        data, left = last_changes.laid_on(row, body.changes, body.was)
        if data == row:
            return {**cur, "left": left}
        got = save(StatePut(data=data, base_version=cur.get("version", 0)))
        if not isinstance(got, JSONResponse):
            return {**got, "left": left}
    return got


# ------------------------------------------------- overwrite state (LWW + version)
@app.get("/api/profiles/{pid}/state/{key}")
def get_state(pid: str, key: str, user: str = Depends(current_user)):
    _check(pid, ID_RE, "profile id")
    _check(key, ID_RE, "state key")
    sc = _screen(user, pid)
    return sc.state_view(key, store.get_state(sc.account, pid, key))


@app.put("/api/profiles/{pid}/state/{key}")
def put_state(pid: str, key: str, body: StatePut, request: Request, user: str = Depends(current_user)):
    _check(pid, ID_RE, "profile id")
    _check(key, ID_RE, "state key")
    sc = _screen(user, pid)
    data = body.data
    if not sc.mine:
        if sc.reads(key) is None:
            _only_theirs(sc, "change that")
        data = sc.state_put(key, store.get_state(sc.account, pid, key).get("data"), data)
    _storage_line_state(key, data)
    adding = _state_growth(sc.account, pid, key, data)
    _room_for(sc.account, adding, f"state key={key}")
    status, result = store.put_state(sc.account, pid, key, data, body.base_version)
    result = sc.state_view(key, result)
    if status == "conflict":
        # Stale write, rejected — nothing actually changed, so nobody is told it did.
        # Hand back the current truth so the client can rebase + retry.
        return JSONResponse(status_code=409, content={"error": "version_conflict", **result})
    _usage.added(sc.account, adding)
    # request.url.path is exactly the GET this same data lives at — self-referential on
    # purpose, so this can never drift out of sync with the URL a poller actually uses.
    _screen_changed(sc, request.url.path)
    left_out = sc.not_kept(key, body.data)          # somebody else's dashboard: the page can say so (state.js onNotKept)
    return {**result, "not_kept": left_out} if left_out else result


@app.patch("/api/profiles/{pid}/state/{key}")
def patch_state(pid: str, key: str, body: LastChanges, request: Request, user: str = Depends(current_user)):
    return _last_changes(body, lambda: get_state(pid, key, user), lambda b: put_state(pid, key, b, request, user))


# A SOUND NAME ON ANOTHER DASHBOARD (2026-12-29). A copied dashboard's board names the same recordings as the one it came from, and
# a board asks here before it takes one off the device. Asked of the site and not worked out in the browser: that would be a
# request for every panel of every dashboard, and one missed would delete somebody's voice. A POST, because a name has the card's
# word in it and an address is written in logs. Names only: the sounds themselves are not here (storage_line.py).
#   IT CANNOT BE USED TO READ ANYTHING. Only a whole name shaped like the ones a board makes is looked for (board_sounds.js
#   soundFileName: the word, the time to the millisecond, the kind), and only where a row says `file`.
#   ONLY THE ASKER'S OWN LOGIN. Somebody who shares their dashboards shows no board of their own making to a helper
#   (Screen.state_view leaves it out), so a helper's copy has none of those recordings, and is told nothing about them.
SOUND_NAME_RE = re.compile(r"[a-z0-9_]{1,60}-[a-z0-9]{1,12}\.(?:wav|mp3|m4a|aac|ogg|oga|opus|webm|flac)")
SOUNDS_ASKED_MOST = 100          # in one question; each one reads the login's rows. The page asks again for more


@app.post("/api/board-sounds/used")
def board_sounds_used(body: SoundsAsked, user: str = Depends(current_user)):
    """Which of these sounds a dashboard on this login still names, apart from the asking panel's own rows (`profile`, `keys`)."""
    if len(body.files) > SOUNDS_ASKED_MOST:
        raise HTTPException(status_code=400, detail="too many sounds in one question")
    own = {(body.profile, k) for k in body.keys}
    # A name a board could not have made is not looked for. It is said to be in use, whatever is there, and stays.
    return {"used": [f for f in dict.fromkeys(body.files) if not SOUND_NAME_RE.fullmatch(f)
                     or any(row not in own for row in store.rows_with_file(user, f))]}


# ------------------------------------------------------- PEOPLE (the person layer)
# Account -> Person -> { Screens, Bindings, Output routing }.  A DEVICE is cross-cutting:
# it is merely where a person is right now, which is why nothing here is keyed by one.
#
# The account is what signs in; the person is who the screen is FOR. Before this, one
# moderator running two residents' screens shared a single set of input bindings between
# them, and "whose screen is this?" had no answer at all.
#
# THE SIMPLIFICATION THAT MAKES IT CHEAP: a SCREEN IMPLIES ITS PERSON. The kiosk is
# already opened as kiosk.html?profile=<id>, so a screen that names its person means the
# kiosk needs no person-selection step - a shared device works with zero device-side UI.
# The picker is only ever needed on the home side, where a moderator chooses who they are
# configuring.
@app.get("/api/people")
def list_people(viewer: str = "", user: str = Depends(current_user)):
    """Every account has at least one person; this is where a legacy account grows one.

    Each row is as THIS account knows them (2026-10-04 night, claims.py): `name` is what you see - your
    "I call them" for somebody whose profile lives on another login, else their own name - and the rest says
    what the row is to you (`kind`), where a call or a message for them goes (`reach`), and, for somebody you
    are connected with, who it came through (`from`) and whether they may leave messages for your people.
    Names only: no account id is in it.

    `viewer` (2026-10-05, claims.seen_name): the person on this login the page is FOR. Given, `name` is what THEY
    see - their own label, else the login's, else the name on the card; their own card is named by the name on
    it - and each row carries `viewer_call_name`. *** Only one of this login's own people may be the viewer: any
    other id is the same 404 as no such person (a security invariant - a person's labels are read for nobody
    else). *** Left out, every name is the login's, as before (screens' menus, notes, the call page)."""
    store.ensure_default_person(user)
    if viewer:
        _check(viewer, ID_RE, "person id")
        if store.person_owner(viewer) != user:
            raise HTTPException(status_code=404, detail="no such person")
    return {"people": _people_view(user, viewer or None)}


def _people_view(user: str, viewer: str | None = None) -> list[dict]:
    rows = store.people_rows(user)
    if not rows:
        return []
    first = rows[0]["id"]
    conn_groups = _conn_groups.row(user)[0]
    labels = store.person_labels(user, viewer) if viewer else {}
    screens = store.screens_by_person(user)
    held = store.holder_counts(user)
    per_link: dict[str, int] = {}
    for r in rows:
        if r["link_id"]:
            per_link[r["link_id"]] = per_link.get(r["link_id"], 0) + 1
    names: dict[str, str] = {}
    firsts: dict[str, str | None] = {}
    out = []
    for r in rows:
        source = store.person_row(r["source_id"]) if r["source_id"] else None
        other = source["account_id"] if source and source["account_id"] != user else None
        if other and other not in firsts:
            firsts[other] = store.first_person_id(other)
        kind = claims.row_kind(r, first_person_id=first,
                               source_is_their_first=bool(other and source["id"] == firsts.get(other)))
        v = {"id": r["id"], "created_at": r["created_at"],
             "name": claims.seen_name(r, r["home_name"], viewer_id=viewer, own_label=labels.get(r["id"])),
             "home": not r["home_id"], "kind": kind,
             "reach": claims.reach_id(r, own_screens=screens.get(r["id"], 0)),
             # "I call them" on ANY card (2026-10-05), and the name on the card beside it.
             "call_name": r["call_name"] or "",
             "profile_name": claims.profile_name(r, r["home_name"] if r["home_id"] else None)}
        if viewer:
            # ...and the viewer's own label for it. Neither label rides on the viewer's own card: no window there
            # shows one, and the page for somebody carries no name anybody gave them.
            v["viewer_call_name"] = "" if r["id"] == viewer else labels.get(r["id"], "")
            if r["id"] == viewer:
                v["call_name"] = ""
        if other and r["link_id"]:
            link = store.get_link(user, other)
            if link and links.link_is_active(link) and link["id"] == r["link_id"]:
                if other not in names:
                    names[other] = _inviter_name(other)
                v.update({"linked": True, "from": names[other],
                          "messages_from_them": store.link_messages(link["id"], user, other),
                          "calls_from_them": store.link_calls(link["id"], user, other),
                          "group": connection_groups.group_of(conn_groups, link["id"]),
                          "group_name": connection_groups.name_of(conn_groups, link["id"]),
                          "games_from_them": store.link_games(link["id"], user, other),
                          "scores_shared": store.score_games(link["id"], user, other),       # score_pass.py: the games
                          "set_up_mine": _seats.on(link, first, other),                      # seats.py: they may set things up for me
                          "set_up_theirs": bool(r["home_id"]) and _seats.on(link, r["home_id"], user),
                          **_come_ask_view(user, other, link, source),
                          **({"others_built": {k: v2 for k, v2 in _others_built(other).items() if k != "grown_ups"}} if r["made_by"] == "claim" else {}),      # may a kid I set up see what other people built
                          # "Let them use my AI" (ai_sharing.py): on when either switch is.
                          "ai_shared": bool(_shares.live(user, other, "asks") or _shares.live(user, other, "chat"))})
                if user in site_owner.owners():
                    v["alpha"] = _alpha.given(user, other)                                # alpha_stage.py: the site's owner only
        if r["home_id"]:
            # "See their page": '' when it opens for you, else why not (page_visits.REFUSAL_TEXT's codes).
            v["page"] = _visit_check(user, r)[0]
            # "Remove just this card": '' when it may, else why not (claims.remove_card_refusal's codes).
            v["remove"] = claims.remove_card_refusal(actor=user, row=r, first_person_id=first,
                                                     screens=screens.get(r["id"], 0),
                                                     link_rows=per_link.get(r["link_id"], 0))
        else:
            # "Shared with": how many other logins hold this profile you look after (the names: GET .../holders).
            v["holders"] = held.get(r["id"], 0)
        out.append(v)
    return out


# ------------------------------------------------- SOMEBODY'S PAGE, AS A VISITOR SEES IT (page_visits.py)
# Mike, 2026-10-04 (night), items 7-9: who can see your page is the people you are connected with plus a setting,
# and which parts they see is yours to open (by default your card and nothing more). The rules are page_visits.py
# (pure, test_page_visits.py). Every answer here is reached through a row on the VISITOR's own page (their card for
# that person) and is filtered on the server, part by part and field by field - never by trusting the client.
def _visit_check(user: str, row: dict | None) -> tuple[str, dict | None, dict]:
    """(why not - '' if they may | 'missing' | 'yours' | page_visits' codes, the profile's home row, its page)."""
    if not row or row.get("account_id") != user:
        return "missing", None, {}
    if not row.get("home_id"):
        return "yours", None, {}
    home = store.person_row(row["home_id"])
    if not home:
        return "missing", None, {}
    owner = home["account_id"]
    if owner == user:
        return "yours", home, {}
    doc = store.get_state(owner, person_scope(home["id"]), page_visits.PAGE_KEY).get("data") or {}
    linked = links.linked(store.get_link(user, owner), user, owner)
    rows = set(store.rows_through(owner, user)) if page_visits.who_of(doc) == "picked" else set()
    return page_visits.page_refusal(doc, linked=linked, visitor_rows=rows), home, doc


@app.get("/api/people/{person_id}/visit")
def visit_page(person_id: str, user: str = Depends(current_user)):
    """"See their page": the page of the person behind one of YOUR cards, showing only what they opened to you.
    Not yours to see: 403, in words. Not a card of yours: the same 404 as no such person."""
    _check(person_id, ID_RE, "person id")
    row = store.person_row(person_id)
    reason, home, doc = _visit_check(user, row)
    if reason == "missing":
        raise HTTPException(status_code=404, detail="no such person")
    name = (home or {}).get("name") or (row or {}).get("name") or ""
    if reason:
        return JSONResponse(status_code=409 if reason == "yours" else 403,
                            content={"error": reason, "text": page_visits.refusal_text(reason, claims.display_name(row, name))})
    return {"name": name, "call_name": row.get("call_name") or "", "sections": page_visits.visitor_view(doc),
            "theme": page_visits.visitor_theme(doc)}


@app.post("/api/people")
def create_person(body: PersonCreate, request: Request, user: str = Depends(current_user)):
    _signed_in_only(request, user)          # as renaming and removing one are; the pages offer it only away from a screen
    _check(body.name, NAME_RE, "person name")
    store.ensure_default_person(user)   # never let the second person be the first
    adding = quota.row_size(body.name, user, _now_iso()) + 32
    _room_for(user, adding, "person")
    made = store.create_person(user, body.name)
    _usage.added(user, adding)
    return made


@app.patch("/api/people/{person_id}")
def rename_person(person_id: str, body: PersonCreate, request: Request, user: str = Depends(current_user)):
    """A profile's name is changed by the account that looks after it. Somebody whose profile lives on their
    own login keeps the name they chose; you set what YOU call them instead (PUT .../call-name)."""
    _signed_in_only(request, user)
    _check(person_id, ID_RE, "person id")
    _check(body.name, NAME_RE, "person name")
    owned_person(user, person_id)
    row = store.person_row(person_id)
    if row and row.get("home_id"):
        raise HTTPException(status_code=403,
                            detail="They look after their own name now. You can change what you call them.")
    store.rename_person(user, person_id, body.name)
    return store.get_person(user, person_id)


class CallNamePut(BaseModel):
    name: str = ""
    # 2026-10-05: '' sets the login's label (everyone on the login sees it, as before); a person id on this login
    # sets THAT person's own label, shown only while the page is for them (claims.seen_name).
    viewer: str = ""


@app.put("/api/people/{person_id}/call-name")
def put_call_name(person_id: str, body: CallNamePut, request: Request, user: str = Depends(current_user)):
    """"I call them": your own name for one of the people on your page - any of them, at any time (Mike,
    2026-10-05), including somebody you made yourself, where it is your private label beside the name on their
    card. Empty: the name on their card shows again. It never changes that name, and only your login sees it
    (claims.profile_name is what every other login reads).

    With `viewer` (Mike, 2026-10-05: "an option to set I call them at account vs user levels"): the label is that
    person's own - both must be people on this login (else 404, as for no such person), and not the same person
    (400: nobody labels their own card). The login's label is left as it is, and the other way round."""
    _signed_in_only(request, user)
    _check(person_id, ID_RE, "person id")
    row = store.person_row(person_id)
    if not row or row["account_id"] != user:
        raise HTTPException(status_code=404, detail="no such person")
    viewer = (body.viewer or "").strip()
    if viewer:
        _check(viewer, ID_RE, "person id")
        if store.person_owner(viewer) != user:
            raise HTTPException(status_code=404, detail="no such person")
        if viewer == person_id:
            raise HTTPException(status_code=400, detail="Your own card shows the name on it.")
    name = re.sub(r"\s+", " ", body.name or "").strip()
    if name:
        _check(name, NAME_RE, "name")
    if viewer:
        store.set_person_label(user, viewer, person_id, name)
    else:
        store.set_call_name(user, person_id, name)
    fresh = store.person_row(person_id) or {}
    home = store.person_row(fresh["home_id"]) if fresh.get("home_id") else None
    own = store.person_labels(user, viewer).get(person_id, "") if viewer else ""
    out = {"id": person_id, "call_name": fresh.get("call_name") or "",
           "name": claims.seen_name(fresh, home["name"] if home else None, viewer_id=viewer or None, own_label=own)}
    if viewer:
        out["viewer_call_name"] = own
    return out


@app.delete("/api/people/{person_id}")
def delete_person(person_id: str, request: Request, user: str = Depends(current_user)):
    """Refuses while they still have screens, and refuses the last person.

    Both refusals are deliberate. Cascading the screens would make deleting a name a way
    to silently destroy someone's whole setup, and an account with no people has no valid
    state at all - every other endpoint would have to invent one back.

    A profile other logins hold too: their rows stay, as their own (db.delete_person says why)."""
    _signed_in_only(request, user)
    _check(person_id, ID_RE, "person id")
    owned_person(user, person_id)
    if len(store.list_people(user)) <= 1:
        raise HTTPException(status_code=409, detail="an account needs at least one person")
    n = store.count_person_screens(user, person_id)
    if n:
        raise HTTPException(
            status_code=409,
            detail="this person still has %d screen%s - move or delete them first"
                   % (n, "" if n == 1 else "s"))
    # A card a connection put here goes the same way as "Remove just this card" (claims.LAST_CARD_STAYS: the last
    # card from a connection stays, so the connection can still be seen and ended from this page).
    row = store.person_row(person_id) or {}
    if row.get("home_id") and row.get("made_by") == "link" and \
            claims.holder_refusal(row, link_rows=store.count_link_rows(user, row.get("link_id"))) == "last":
        raise HTTPException(status_code=409, detail=claims.REFUSAL_TEXT["last-here"])
    store.delete_person(user, person_id)
    _usage.forget(user)
    return {"ok": True}


# ---------------------------------------------- per-PERSON state (not per screen)
# Stored in the ordinary state/events tables under a reserved profile_id (see
# db.person_scope). Real profile ids are 32 hex characters, so a value starting with an
# underscore cannot collide, and neither table has a foreign key to profiles. That is the
# whole trick: the person layer needs exactly one new table (`people`), not three.
#
# WHY IT EXISTS: input bindings above all. "My switch means Primary select, and I need to
# hold it 300ms" is a fact about a BODY. It does not change between someone's bedside
# screen and their living-room screen, and re-entering it per screen is precisely the
# per-device toil this project exists to remove.
def _person_state_target(user: str, person_id: str, key: str, *, write: bool) -> tuple[str, str]:
    """(account, person) whose row person state `key` lives in, for `user` reaching it through `person_id`.

    Only through a row on your own account (claims.state_target - a security invariant). The PROFILE keys
    (picture, page) of somebody whose profile lives on another login are read from that home, and are theirs
    alone to write: 403, in words, rather than a pretend save. Everything else - bindings, routing, who may
    leave notes - is your own row's, as it always was."""
    row = store.person_row(person_id)
    home = store.person_row(row["home_id"]) if row and row.get("home_id") and row["account_id"] == user else None
    t = claims.state_target(key, actor=user, row=row, home=home, write=write)
    if t == "profile":
        raise HTTPException(status_code=403,
                            detail="They look after their own picture and page now, on their own login.")
    if t == "missing":
        raise HTTPException(status_code=404, detail="no such person")
    return t


@app.get("/api/people/{person_id}/state/{key}")
def get_person_state(person_id: str, key: str, request: Request, user: str = Depends(current_user)):
    _check(person_id, ID_RE, "person id")
    _check(key, ID_RE, "state key")
    acct, pid = _person_state_target(user, person_id, key, write=False)
    seat = _seats.home_for(user, person_id, key)            # levels and look, read from their own login with their yes
    if seat:
        return _seats.get(*seat, key)
    got = store.get_state(acct, person_scope(pid), key)
    # SOMEBODY ELSE'S PAGE, read from a phone or computer through a card that reads it from their home (a person
    # who took over one you made - claims.READ_THROUGH_CLAIM): that is a visit, and gets only what a visit gets
    # (page_visits.py). A SCREEN reading it through that card gets the whole page: that card's screens are the
    # person's own, in their room, set up for them - the same page they see on their own login.
    if key == page_visits.PAGE_KEY and acct != user and not via_device_key(request):
        reason, _home, _doc = _visit_check(user, store.person_row(person_id))
        doc = got.get("data") or {}
        data = {"sections": page_visits.card_only() if reason else page_visits.visitor_view(doc)}
        # "Colours for my page" (2026-10-05) goes with the page when it is open to them, never with the card alone.
        if not reason and page_visits.visitor_theme(doc):
            data["theme"] = page_visits.visitor_theme(doc)
        got = {"data": data, "version": got.get("version", 0)}
    return got


def _scene_parts_kept(key: str, body: StatePut, current) -> None:
    """A page from before scenes had screens and lights does not take them away by saving (scene_start.kept)."""
    if key == "scenes":
        body.data = scene_start.kept(body.data, current().get("data"))


def _lists_checked(request: Request, user: str, key: str, body: StatePut, current) -> JSONResponse | None:
    """WHO MAY REACH A PERSON'S SCREENS IS CHANGED SIGNED IN (Mike, 2026-12-29), as the grants already were (_signed_in_only).
    One check for every route that saves a person's row: put_person_state and the older put_user_state. The person's page
    (page_visits.PAGE_KEY: who may visit, and which parts are open to them) is a screen's to show and never to edit, so all of
    that row needs a sign-in.

    The lists (screen_access.ACCESS_LISTS) share the row with settings a screen does save, so only a save that CHANGES a list
    is refused. A save whose version is not the row's own gets the same conflict put_state gives, from here: it hands back the
    current row instead of a no for its age, and the version checked is then the version written over. `current` reads the row
    as the asker sees it."""
    if key == page_visits.PAGE_KEY:
        _signed_in_only(request, user)
    if key != notes.PERSON_ROW_KEY or _screen_may_change(request, user):
        return None
    cur = current()
    if cur.get("version", 0) != body.base_version:
        return JSONResponse(status_code=409, content={"error": "version_conflict", **cur})
    old = cur.get("data") or {}
    if any((old.get(k) or []) != (body.data.get(k) or []) for k in ACCESS_LISTS):
        _signed_in_only(request, user)
    return None


@app.put("/api/people/{person_id}/state/{key}")
def put_person_state(person_id: str, key: str, body: StatePut, request: Request,
                      user: str = Depends(current_user)):
    _check(person_id, ID_RE, "person id")
    _check(key, ID_RE, "state key")
    acct, pid = _person_state_target(user, person_id, key, write=True)
    _storage_line_state(key, body.data)
    seat = _seats.home_for(user, person_id, key)
    _scene_parts_kept(key, body, lambda: _seats.get(*seat, key) if seat else store.get_state(acct, person_scope(pid), key))
    if seat and key != seats.MIXED_ROW:
        acct, pid = seat[1]["account_id"], seat[1]["id"]    # kept on their login, so it is their room it takes
    adding = _state_growth(acct, person_scope(pid), key, body.data)
    _room_for(acct, adding, f"person state key={key}")
    stale = _lists_checked(request, user, key, body,
                           lambda: _seats.get(*seat, key) if seat else store.get_state(acct, person_scope(pid), key))
    if stale:
        return stale
    if seat:
        status, result, theirs = _seats.put(*seat, key, body.data, body.base_version)
        if theirs:
            _seat_changed(seat[1], key)
        if status == "conflict":
            return JSONResponse(status_code=409, content={"error": "version_conflict", **result})
        _usage.added(acct, adding)
        _push.publish(user, request.url.path)
        return result
    status, result = store.put_state(acct, person_scope(pid), key, body.data, body.base_version)
    if status == "conflict":
        return JSONResponse(status_code=409, content={"error": "version_conflict", **result})
    _usage.added(acct, adding)
    _push.publish(acct, request.url.path)
    # A profile key: every login that holds this profile reads it through its own row - tell each.
    if key in claims.PROFILE_KEYS:
        for h in store.holders_of(pid):
            _push.publish(h["account_id"], f"/api/people/{h['id']}/state/{key}")
    elif seats.shared(key):
        for h in _seats.helpers(pid):
            _push.publish(h["account_id"], f"/api/people/{h['id']}/state/{key}")
    return result


@app.patch("/api/people/{person_id}/state/{key}")
def patch_person_state(person_id: str, key: str, body: LastChanges, request: Request, user: str = Depends(current_user)):
    _check(person_id, ID_RE, "person id")
    _check(key, ID_RE, "state key")
    _person_state_target(user, person_id, key, write=True)      # may they change it at all, before anything is read
    return _last_changes(body, lambda: get_person_state(person_id, key, request, user),
                         lambda b: put_person_state(person_id, key, b, request, user),
                         lambda b: _lists_checked(request, user, key, b, lambda: get_person_state(person_id, key, request, user)))


def _seat_changed(home: dict, key: str) -> None:
    """Something kept on `home`'s login changed from somewhere else: tell that login, and every login that reads it."""
    _push.publish(home["account_id"], f"/api/people/{home['id']}/state/{key}")
    for h in _seats.helpers(home["id"]):
        _push.publish(h["account_id"], f"/api/people/{h['id']}/state/{key}")


# The per-person mailbox the `remote` output channel posts into, and that every other
# device of theirs polls. Per person, not per screen, because "tell me on whatever device
# I am near" is a statement about a person and not about a screen.
@app.get("/api/people/{person_id}/events/{stream}")
def list_person_events(person_id: str, stream: str, limit: int = 50, user: str = Depends(current_user)):
    _check(person_id, ID_RE, "person id")
    _check(stream, ID_RE, "event stream")
    owned_person(user, person_id)
    if stream == "notify":
        return _mailbox(user, person_id, max(1, min(limit, 500)))
    return store.list_events(user, person_scope(person_id), stream, max(1, min(limit, 500)))


# What the capped list above leaves out of a points balance, added up (db.py `points_rollup`; points.js asks once).
@app.get("/api/people/{person_id}/events/{stream}/rollup")
def person_events_rollup(person_id: str, stream: str, before: int, user: str = Depends(current_user)):
    _check(person_id, ID_RE, "person id")
    _check(stream, ID_RE, "event stream")
    owned_person(user, person_id)
    return store.points_rollup(user, person_scope(person_id), stream, before)


@app.post("/api/people/{person_id}/events/{stream}")
def append_person_event(person_id: str, stream: str, body: EventPost, request: Request, background: BackgroundTasks,
                        user: str = Depends(current_user)):
    _check(person_id, ID_RE, "person id")
    _check(stream, ID_RE, "event stream")
    _check(body.kind, ID_RE, "event kind")
    owned_person(user, person_id)
    if stream == "notify":                      # "come here" to somebody with their own login, or their answer (come_asks.py)
        passed = _pass_come_ask(user, person_id, body.kind, body.data, background)
        if passed is not None:
            return passed
    _storage_line_event(stream, body.kind, body.data)
    adding = _event_size(user, person_scope(person_id), stream, body.kind, body.data)
    _room_for(user, adding, f"event stream={stream}")
    result = store.append_event(user, person_scope(person_id), stream, body.kind, body.data)
    _usage.added(user, adding)
    # request.url.path is exactly the GET this same data lives at — self-referential on
    # purpose, so this can never drift out of sync with the URL a poller actually uses.
    _push.publish(user, request.url.path)
    # (push step 2, 2026-12-11) A letter in the mailbox goes on to the person's phones and tablets, after the answer.
    if stream == "notify":
        background.add_task(_webpush_letter, user, person_id, body.kind, body.data)
    return result


# ------------------------------------------- history kept WITH US, opted in (row 2.58)
# Mike, 2026-10-07: "maybe make having us save it as an option if it's not going to take a lot of space or cost
# us anything. It has to be scalable though." A person's history (what played, game results, the talk board's
# words) is kept where THEY choose; "with us" is one choice, made in their own row (storage_line.HISTORY_KEY).
# The server reads that row on every write - the opt-in is never a flag in the request - and holds the person
# to the cap (db.py history_append). Reading and removing work whatever the choice is now, so somebody who
# switches away can still see and delete what was kept.
class HistoryPost(BaseModel):
    rows: list[dict]


def _history_target(user: str, person_id: str) -> tuple[str, str]:
    """(account, person) the history lives under: the same row the person's own setting is read from."""
    _check(person_id, ID_RE, "person id")
    return _person_state_target(user, person_id, storage_line.HISTORY_KEY, write=False)


def _history_refused(e: "storage_line.Refused", stream: str, n: int):
    log.warning("storage line: refused history stream=%s status=%s rows=%s", stream, e.status, n)
    raise HTTPException(status_code=e.status, detail=e.detail)


@app.get("/api/people/{person_id}/history")
def history_summary(person_id: str, user: str = Depends(current_user)):
    """Where each kind of history is kept for this person, and how much is kept here."""
    acct, pid = _history_target(user, person_id)
    place = store.get_state(acct, person_scope(pid), storage_line.HISTORY_KEY).get("data") or {}
    return {"place": place, "kept": store.history_counts(acct, pid),
            "cap": {"rows": storage_line.HISTORY_MAX_ROWS, "row_bytes": storage_line.HISTORY_ROW_MAX_BYTES}}


@app.get("/api/people/{person_id}/history/{stream}")
def history_rows(person_id: str, stream: str, scope: str = "", limit: int = 500,
                 user: str = Depends(current_user)):
    _check(stream, ID_RE, "history stream")
    try:
        storage_line.history_kind(stream)
    except storage_line.Refused as e:
        raise HTTPException(status_code=e.status, detail=e.detail)
    if scope:
        _check(scope, ID_RE, "history scope")
    acct, pid = _history_target(user, person_id)
    return store.history_list(acct, pid, stream.lower(), scope=scope or None, limit=max(1, min(limit, 1000)))


@app.post("/api/people/{person_id}/history/{stream}")
def history_add(person_id: str, stream: str, body: HistoryPost, request: Request,
                user: str = Depends(current_user)):
    _check(stream, ID_RE, "history stream")
    acct, pid = _history_target(user, person_id)
    place = store.get_state(acct, person_scope(pid), storage_line.HISTORY_KEY).get("data") or {}
    try:
        storage_line.check_history(stream, body.rows, place)
    except storage_line.Refused as e:
        _history_refused(e, stream, len(body.rows or []))
    ts = _now_iso()
    adding = sum(quota.row_size(quota.stored(r.get("data")), acct, pid, stream, str(r.get("kind") or ""),
                                str(r.get("scope") or "")[:storage_line.HISTORY_SCOPE_MAX],
                                str(r.get("at") or ts)[:40], ts) for r in body.rows)
    _room_for(acct, adding, f"history stream={stream}")
    result = store.history_append(
        acct, pid, stream.lower(), body.rows, group_of=storage_line.group_of,
        max_rows=storage_line.HISTORY_MAX_ROWS, roll_batch=storage_line.HISTORY_ROLL_BATCH,
        totals_max=storage_line.HISTORY_TOTALS_MAX, scope_max=storage_line.HISTORY_SCOPE_MAX,
        other=storage_line.OTHER_GROUP)
    if result.get("rolled"):
        _usage.forget(acct)                 # the oldest were folded into totals and removed: count afresh
    else:
        _usage.added(acct, adding)
    _push.publish(acct, f"/api/people/{person_id}/history/{stream}")
    return result


@app.delete("/api/people/{person_id}/history")
def history_remove(person_id: str, stream: str = "", user: str = Depends(current_user)):
    """Remove what is kept here for this person: one kind (`?stream=`) or all of it. Always allowed."""
    if stream:
        _check(stream, ID_RE, "history stream")
        try:
            storage_line.history_kind(stream)
        except storage_line.Refused as e:
            raise HTTPException(status_code=e.status, detail=e.detail)
    acct, pid = _history_target(user, person_id)
    out = store.history_delete(acct, pid, stream.lower() or None)
    _usage.forget(acct)                     # room was made: the next write counts afresh (quota.py)
    return out


# ---- ONE PERSON'S GAME RESULTS BETWEEN THEIR OWN DEVICES (device_pass.py, row 2.767, beta) -------------------------
class DevicePass(BaseModel):
    device: str
    got: list[str] = []             # letters this device has written down: deleted here
    to: str | None = None           # with `scope` and `rows`: results for one of their other devices...
    joined: str | None = None       # ...as it was when this device last heard of it
    scope: str = ""
    rows: list[dict] | None = None


@app.post("/api/people/{person_id}/device-pass")
def pass_between_devices(person_id: str, body: DevicePass, user: str = Depends(current_user)):
    """A device is here. It says what it has, may leave results for one of the person's other devices, and is handed what waits
    for it. `sent` is false when that other device has left, or joined again, since (the sender then starts afresh), or when as much
    waits for it as may (`full`: the sender keeps the rest until it has collected)."""
    acct, pid = _history_target(user, person_id)
    if not device_pass.is_on(store.get_state(acct, person_scope(pid), storage_line.HISTORY_KEY).get("data")):
        raise HTTPException(status_code=403, detail="Game results are not shared between this person's devices.")
    _check(body.device, device_pass.DEVICE, "device")
    _waits_since()
    now = datetime.now(timezone.utc)
    was_full = bool(body.got) and store.pass_size(acct, pid, body.device) >= device_pass.WAIT_MAX
    new = store.pass_check_in(acct, pid, body.device, got=[i for i in body.got[:50] if ID_RE.match(i)],
                              seen_before=(now - timedelta(seconds=device_pass.SEEN_EVERY_S)).isoformat(), most=device_pass.DEVICES_MAX)
    others = store.pass_others(acct, pid, body.device)
    sent = False
    if body.to is not None:
        try:
            device_pass.check_letter(body.scope, body.rows)
        except storage_line.Refused as e:
            _history_refused(e, device_pass.STREAM, len(body.rows or []))
        if any(o["device"] == body.to and o["joined"] == body.joined and not o["full"] for o in others):
            data = json.dumps([{"kind": r["kind"], "at": r["at"], "data": r["data"]} for r in body.rows])
            _room_for(acct, quota.row_size(data, acct, pid, body.scope), "device pass")
            store.pass_leave(acct, pid, body.device, body.to, body.scope, data)
            _usage.added(acct, quota.row_size(data, acct, pid, body.scope))
            sent = True
    if body.got:
        _usage.forget(acct)
    if new or sent or was_full:             # was_full: there may be room again, so the others send what they held back
        _push.publish(acct, f"/api/people/{person_id}/device-pass")
    return {"others": others, "letters": store.pass_waiting(acct, pid, body.device, device_pass.LETTERS_AT_ONCE), "sent": sent}


@app.delete("/api/people/{person_id}/device-pass")
def stop_between_devices(person_id: str, user: str = Depends(current_user)):
    """Turned off: what is waiting is deleted. Each device keeps what it has. Allowed whatever the setting says."""
    acct, pid = _history_target(user, person_id)
    n = store.pass_stop(acct, pid)
    _usage.forget(acct)
    return {"removed": n}


# ------------------------------------------------------- legacy per-USER aliases
# What /api/user-state and /api/user-events meant before people existed. They now resolve
# to the account's DEFAULT person, so a kiosk still running older cached code keeps
# working across the deploy instead of silently losing its bindings until someone
# refreshes it. Delete them once nothing in the wild calls them.
@app.get("/api/user-state/{key}")
def get_user_state(key: str, user: str = Depends(current_user)):
    _check(key, ID_RE, "state key")
    return store.get_state(user, person_scope(store.ensure_default_person(user)), key)


@app.put("/api/user-state/{key}")
def put_user_state(key: str, body: StatePut, request: Request, user: str = Depends(current_user)):
    named_or_same_login(request)
    _check(key, ID_RE, "state key")
    _storage_line_state(key, body.data)
    scope = person_scope(store.ensure_default_person(user))
    _scene_parts_kept(key, body, lambda: store.get_state(user, scope, key))
    adding = _state_growth(user, scope, key, body.data)
    _room_for(user, adding, f"user state key={key}")
    stale = _lists_checked(request, user, key, body, lambda: store.get_state(user, scope, key))
    if stale:
        return stale
    status, result = store.put_state(user, scope, key, body.data, body.base_version)
    if status == "conflict":
        return JSONResponse(status_code=409, content={"error": "version_conflict", **result})
    _usage.added(user, adding)
    return result


@app.patch("/api/user-state/{key}")
def patch_user_state(key: str, body: LastChanges, request: Request, user: str = Depends(current_user)):
    return _last_changes(body, lambda: get_user_state(key, user), lambda b: put_user_state(key, b, request, user),
                         lambda b: _lists_checked(request, user, key, b, lambda: get_user_state(key, user)))


@app.get("/api/user-events/{stream}")
def list_user_events(stream: str, limit: int = 50, user: str = Depends(current_user)):
    _check(stream, ID_RE, "event stream")
    return store.list_events(user, person_scope(store.ensure_default_person(user)), stream, limit)


@app.post("/api/user-events/{stream}")
def append_user_event(stream: str, body: EventPost, request: Request,
                      user: str = Depends(current_user)):
    named_or_same_login(request)
    _check(stream, ID_RE, "event stream")
    _storage_line_event(stream, body.kind, body.data)
    scope = person_scope(store.ensure_default_person(user))
    adding = _event_size(user, scope, stream, body.kind, body.data)
    _room_for(user, adding, f"user event stream={stream}")
    result = store.append_event(user, scope, stream, body.kind, body.data)
    _usage.added(user, adding)
    # Found 2026-09-17: this alias never published at all, so the kiosk's own mailbox
    # channel (defaultChannels' `events`, see kiosk.js) was one of the few remaining
    # state/events handles still stuck on the raw poll interval regardless of whether
    # push was up. Same self-referential path as append_event above.
    _push.publish(user, request.url.path)
    return result


# ------------------------------------------------------------ append-only events
@app.get("/api/profiles/{pid}/events/{stream}")
def list_events(pid: str, stream: str, limit: int = 50, user: str = Depends(current_user)):
    _check(pid, ID_RE, "profile id")
    _check(stream, ID_RE, "event stream")
    sc = _screen(user, pid)
    if stream in notes.NOTE_STREAMS:
        _waits_since()              # a note that is no longer showing goes when its time is up
    return sc.events_view(stream, store.list_events(sc.account, pid, stream, max(1, min(limit, 500))))


@app.get("/api/profiles/{pid}/events/{stream}/rollup")
def events_rollup(pid: str, stream: str, before: int, user: str = Depends(current_user)):
    _check(pid, ID_RE, "profile id")
    _check(stream, ID_RE, "event stream")
    sc = _screen(user, pid)
    if stream != "points":
        _only_theirs(sc, "see that")
    return store.points_rollup(sc.account, pid, stream, before)


@app.post("/api/profiles/{pid}/events/{stream}")
def append_event(pid: str, stream: str, body: EventPost, request: Request,
                 user: str = Depends(current_user)):
    _check(pid, ID_RE, "profile id")
    _check(stream, ID_RE, "event stream")
    _check(body.kind, ID_RE, "event kind")
    if body.session_id is not None:
        _check(body.session_id, ID_RE, "session id")
    if body.producer_version is not None:
        _check(body.producer_version, PRODUCER_RE, "producer version")
    sc = _screen(user, pid)
    data = body.data
    if not sc.mine:
        if not sc.takes(stream):
            _only_theirs(sc, "add to that")
        data = seats.translate(data, sc.row["id"], sc.profile["person_id"])
    _storage_line_event(stream, body.kind, data)
    adding = _event_size(sc.account, pid, stream, body.kind, data, body.session_id, body.producer_version)
    _room_for(sc.account, adding, f"event stream={stream}")
    result = store.append_event(
        sc.account, pid, stream, body.kind, data,
        session_id=body.session_id, producer_version=body.producer_version,
        **({} if sc.mine else {"principal_id": user}),
    )
    _usage.added(sc.account, adding)
    # request.url.path is exactly the GET this same data lives at — self-referential on
    # purpose, so this can never drift out of sync with the URL a poller actually uses.
    _screen_changed(sc, request.url.path)
    return result


class AttestPost(BaseModel):
    # NOTE WHAT IS NOT HERE: there is no `attested_by`. The attester is the signed-in user and
    # nothing else, which is what makes an attestation worth anything - see provenance.py.
    note: str = ""


@app.post("/api/profiles/{pid}/events/{stream}/{event_id}/attest")
def attest_event(pid: str, stream: str, event_id: int, body: AttestPost = AttestPost(),
                 user: str = Depends(current_user)):
    """Vouch for one row. Appends a NEW event citing it; the original is never touched."""
    _check(pid, ID_RE, "profile id")
    _check(stream, ID_RE, "event stream")
    owned_profile(user, pid)
    _storage_line_content("attestation note", {"note": (body.note or "")[:2000]})   # what provenance.attestation_row keeps
    # The new row: the note, who vouched and when, and the id it cites.
    adding = _event_size(user, pid, stream, "attestation", {"note": (body.note or "")[:2000]}, user, _now_iso()) + 64
    _room_for(user, adding, f"attestation stream={stream}")
    try:
        made = store.attest_event(user, pid, stream, event_id, attester=user, note=body.note)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    _usage.added(user, adding)
    return made


# ------------------------------------------------------------- remote drive
# One person's screen, driven from another machine. See drive.py for why this is a relay
# and not WebRTC, and why the socket is opened with a ticket rather than a device key.
_tickets = Tickets()
_rooms = Rooms()
_answerers = Answerers()        # one answering screen per intercom or family-call offer (drive.py, row 2.44)
_screen_targets = ScreenTargets()   # 2026-10-25: which device each screen is, and ringing just one (drive.py)
_plays = PlayRelay()            # watching along (row 2.79, play_relay.py): who follows; in memory, nothing stored
_see = SeeAccess()              # who may see a screen (2026-10-12, screen_access.py): asks, yeses, lends; in memory
_see_timer = None               # the one timer for the next ask or lend coming due
_call_asks = CallAsks()         # "play this game together", asked from a call (game_rooms.py): when each socket last asked
# CONNECTED, NOT PRESSING (row 2.83, Mike at the bench 2026-10-14): a DRIVER socket that said it is not driving right now
# (`?idle=1`, or `{type: driving, on: false}` - the Remote page with "Send what I press" off). Presence leaves it out of
# `drivers`, so the screen stops saying "Someone is helping from another screen" when the box is unticked. It can still
# press: its first verb marks it driving again, and the screen is told BEFORE the press is passed on, so a press never
# lands on a screen that is not saying so. Ids of sockets; in memory; forgotten when the socket goes.
_idle_drivers: set = set()
_bar_watch = BarWatch()         # row 2.795: the driver sockets that asked for a screen's own bar; in memory
_pad_rate = PressRate(per_s=PAD_PER_S)
_bar_rate = PressRate()
_claims_together = screens_together.Claims()      # row 2.951: which screen of a group was asked first; in memory
_together_rate = PressRate()


def _idle_count(conns) -> int:
    """Drivers that said they are not driving (and are not already counted as watch-only)."""
    return sum(1 for c in conns if id(c) in _idle_drivers and not _plays.following(c) and not _plays.held(c))


# group calls (2026-10-09; drive.py CallGroups): what a group calls each member - the SERVER's names, never the
# page's. A screen is its person's name; a caller is their display name (or first person's name).
def _group_name(user: str, role: str, room) -> str:
    try:
        if role == "screen" and room:
            p = store.get_person(room[0], room[1], profile=True) or {}
            return (p.get("name") or "").strip()[:60] or "A screen"
        return (_inviter_name(user) or "").strip()[:60] or "Someone"
    except Exception:
        return "Someone"


def _may_bring(user: str, room) -> bool:
    """Bringing others into a call is a permission (Mike, 2026-10-13): may `user` bring somebody new in front of the
    person whose screen is in `room` (app.py's (owner, person_id))? From that person's own list - the owner and a
    guardian may by default, anybody else only when ticked (screen_access.py). Fails closed."""
    try:
        owner = _person_owner(room[1])
        return may_bring_others(_person_row(owner, room[1]), user, owner)
    except Exception:
        return False


def _ask_key_of(user: str, call_as: str = "", screen_person: str = "") -> str:
    """WHO THIS END IS, to remember an "Always" / "Never" by (row 2.144, drive.py `ask_key`): a screen by its person, a
    caller by the person it calls as (a screen's Call panel), else by its login. Keyed with SESSION_SECRET, so a page can
    neither read a login out of it nor make one up."""
    secret = os.environ.get("SESSION_SECRET", "dev-only-insecure-change-me")
    if screen_person:
        return ask_key(f"person:{screen_person}", secret)
    if call_as:
        return ask_key(f"person:{call_as}", secret)
    return ask_key(user, secret)


def _group_key(user: str, role: str, room) -> str:
    # A screen is its person; a caller is its login (a caller met at the door, by a knock). A caller that placed the
    # call is keyed by what it calls as instead, given by the drive socket (`driver_offer(..., key=)`).
    return _ask_key_of(user, screen_person=room[1] if role == "screen" and room else "")


_groups = CallGroups(name_of=_group_name, may_bring=_may_bring, key_of=_group_key)


async def _send_out(out) -> None:
    """Send what a CallGroups method returned: (connection, message) pairs. A gone socket tidies itself up."""
    for conn, payload in out or []:
        try:
            await conn.send_json(payload)
        except Exception:
            pass


def _person_owner(person_id: str) -> str | None:
    """Which account owns this person, or None. Deliberately NOT scoped to the caller -
    a grantee has to be able to reach a person they do not own."""
    return store.person_owner(person_id)


def _may_drive(user: str, person_id: str) -> bool:
    return may_drive(
        person_id,
        account=user,
        owner=_person_owner(person_id),
        grants=store.grants_on_person(person_id),
        now_iso=_now_iso(),
    )


def _may_reach(user: str, person_id: str) -> bool:
    """A socket onto this person's screens at all (2026-10-14): the owner, a drive grant, a call-only grant, or (2026-12-30) a
    connection that says "may call", which is worth what a call-only grant is. What the
    socket may then DO is decided per message (verbs: drive; a call: "May call"; the intercom: its list)."""
    return store.may_capability("call_video", actor=user, person_id=person_id) or may_reach(person_id, account=user, owner=_person_owner(person_id),
                     grants=store.grants_on_person(person_id), now_iso=_now_iso())


def _may_call(user: str, person_id: str) -> bool:
    """A call is only a call (2026-10-14): "May call" - a live grant of any kind and not switched off on the person's
    list, or the owner. Read fresh at each ring, so switching it off stops the next ring."""
    owner = _person_owner(person_id)
    reach = _may_reach(user, person_id)
    return may_call(_person_row(owner, person_id), user, owner, reach=reach)


def _intercom_allowed(user: str, person_id: str) -> bool:
    """The intercom's own permission (row 2.44; 2026-10-13 "its own permission separate from calls";
    screen_access.may_intercom argues the defaults). Checked by the SERVER on every intercom offer since 2026-10-14 (the
    screen still checks too)."""
    owner = _person_owner(person_id)
    return may_intercom(_person_row(owner, person_id), user, owner, reach=_may_reach(user, person_id))


def _check_in_allowed(user: str, person_id: str) -> bool:
    """The silent check-in's own permission (2026-10-14, "May check in quietly"; screen_access.may_check_in argues the
    defaults: the owner and the guardian set, nobody else until ticked). Checked by the SERVER on every check-in offer,
    read fresh, so unticking somebody stops their next look; the screen checks the server's stamp too."""
    owner = _person_owner(person_id)
    return may_check_in(_person_row(owner, person_id), user, owner, reach=_may_reach(user, person_id))


class GrantCreate(BaseModel):
    subject_id: str
    subject_kind: str = "account"
    label: str = ""
    days: int | None = None          # None -> DEFAULT_TTL_DAYS. 0 -> never expires.
    # WHAT THE GRANT LETS THEM BE, not whether it lets them in. `moderator` by default
    # (Mike), which matches both real cases: somebody helping from another house, and family
    # showing her a video. `participant` is what two people sharing one screen would want.
    # An unknown value normalizes rather than 400s - see grants.normalize_role for why a role
    # is treated differently from a subject KIND, which fails closed.
    role: str | None = None


@app.get("/api/drive-roles")
def drive_roles():
    """What a grant may confer. Served so a client renders the choices rather than
    hardcoding them - the same reason the verb vocabulary is not duplicated by hand."""
    return {"roles": list(GRANT_ROLES), "default": normalize_role(None)}


@app.get("/api/people/{person_id}/drive-grants")
def list_drive_grants(person_id: str, user: str = Depends(current_user)):
    """The owner's view: who may drive this person's screens."""
    _check(person_id, ID_RE, "person id")
    owned_person(user, person_id)
    # `callers`: who may call because they are connected, by their own name. Changed on their card, not here.
    # `connected`: false for one given to somebody before a grant needed a connection (create_drive_grant).
    friends = {x["other"] for x in store.list_links(user)}
    return {"grants": [{**g, "connected": g.get("subject_kind") != "account" or g.get("subject_id") in friends}
                       for g in store.list_grants(user, person_id)],
            "callers": [{"name": _inviter_name(a) or notes.SOMEONE} for a in store.callers_by_connection(person_id)]}


@app.post("/api/people/{person_id}/drive-grants")
def create_drive_grant(person_id: str, body: GrantCreate, request: Request, user: str = Depends(current_user)):
    """Only the OWNER may hand out access to a person's screens, and only signed in: a screen in a room asks on a call instead
    (screen_access.py), where the person there says yes."""
    _signed_in_only(request, user)
    _check(person_id, ID_RE, "person id")
    owned_person(user, person_id)
    subject = (body.subject_id or "").strip()
    if not subject:
        raise HTTPException(status_code=400, detail="who is this for?")
    try:
        kind = normalize_kind(body.subject_kind)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    # Granting to yourself is not an error worth a stack trace, but it IS a mistake worth
    # naming: it does nothing, and a row that does nothing in a permissions table is a
    # future reader's wasted hour.
    if kind == "account" and subject == user:
        raise HTTPException(status_code=400, detail="you already own these screens")
    # ONLY SOMEBODY YOU ARE CONNECTED WITH (Mike, 2026-12-30: "there shouldn't be any way for anyone that I'm not connected to
    # call or send a message"). A grant is the way to a screen, and the older way to leave a note, so it is asked here. Grants
    # given before this keep working, and the Remote page marks them: ending them would cut somebody off with nobody told.
    if kind == "account" and not links.link_is_active(store.get_link(user, subject)):
        raise HTTPException(status_code=409, detail=claims.REFUSAL_TEXT["not-connected"])

    days = DEFAULT_TTL_DAYS if body.days is None else int(body.days)
    if days < 0 or days > MAX_TTL_DAYS:
        raise HTTPException(status_code=400, detail=f"days must be 0..{MAX_TTL_DAYS}")
    expires = None if days == 0 else _iso_in_days(days)
    # A call is only a call (2026-10-14): role 'caller' is a grant that lets them reach and call these screens, and
    # never drive them (grants.CALL_ONLY). Any other role is a drive role, normalized as before.
    return store.add_grant(user, person_id, kind, subject,
                           label=(body.label or "").strip()[:120], expires_at=expires,
                           role=normalize_stored_role(body.role))


@app.delete("/api/people/{person_id}/drive-grants/{grant_id}")
def revoke_drive_grant(person_id: str, grant_id: str, request: Request, user: str = Depends(current_user)):
    """EITHER side may end it - the owner takes it back, the grantee hands it back. Signed in, as for giving it."""
    _signed_in_only(request, user)
    _check(person_id, ID_RE, "person id")
    _check(grant_id, ID_RE, "grant id")
    gone = store.delete_grant(grant_id, owner_id=user)
    if not gone:
        gone = store.delete_grant(grant_id, subject_id=user)
    if not gone:
        raise HTTPException(status_code=404, detail="no such grant")
    return {"ok": True}


@app.get("/api/drive/shared")
def shared_with_me(user: str = Depends(current_user)):
    """The grantee's view: whose screens may I drive?

    Without this the feature is unusable by the person it was built for - they would have
    to be told a person id out of band. Expired rows are filtered here rather than shown
    grayed out: a list of things that will not work is not a useful list.
    """
    now = _now_iso()
    out = []
    for g in store.grants_for_subject("account", user):
        if g.get("expires_at") and str(g["expires_at"]) <= now:
            continue
        # The name on their card, never what the owner calls them ("I call them" is the owner's alone).
        person = store.get_person(g["owner_id"], g["person_id"], profile=True)
        if not person:
            continue                      # the person was deleted; the row is a tombstone
        out.append({
            "grant_id": g["id"], "person_id": g["person_id"], "name": person["name"],
            "owner_id": g["owner_id"], "label": g["label"], "expires_at": g["expires_at"],
            # 2026-10-14: 'caller' = may call these screens, not drive them (a page that drives leaves those out).
            "role": g.get("role") or normalize_role(None), "drive": not is_call_only(g),
        })
    # ...and whoever a connection lets this login call (claims.py "MAY CALL"): the same shape, `connected`, no grant to hand back.
    have = {o["person_id"] for o in out}
    for r in store.callable_by_connection(user):
        person = None if r["person_id"] in have else store.get_person(r["owner"], r["person_id"], profile=True)
        if person:
            have.add(r["person_id"])
            out.append({"grant_id": "", "person_id": r["person_id"], "name": person["name"], "owner_id": r["owner"], "label": "",
                        "expires_at": None, "role": CALL_ONLY, "drive": False, "connected": True})
    return {"people": out}


@app.post("/api/drive/ticket/{person_id}")
def drive_ticket(person_id: str, request: Request, user: str = Depends(current_user)):
    """Trade ordinary HTTP auth for something a browser CAN put on a socket."""
    _check(person_id, ID_RE, "person id")
    # NO LONGER `owned_person`. Owning the person is now one of two ways in; the other is
    # holding a live grant. 403 either way, and the SAME 403 for "no such person" - or this
    # endpoint becomes a way to find out which person ids are real.
    # 2026-10-14 (a call is only a call): a call-only grant opens the socket too; what it may do on it is decided per
    # message (drive_socket below). `drive` says which kind this login holds, so a page can say so before trying.
    if not _may_reach(user, person_id):
        raise HTTPException(status_code=403, detail="not allowed to use this person's screens")
    # row 2.167 (2026-11-02): whether a SCREEN bought it (its device key), so a call that screen places always rings.
    return {"ticket": _tickets.issue(user, person_id, screen=via_device_key(request), sign_in=sign_in_id(request)), "expires_in": 30,
            "drive": _may_drive(user, person_id)}


class DevicePress(BaseModel):
    device: str
    word: str


# (2026-12-11) The person's row saying which screens each kind of Wi-Fi device drives: { dial: { mode, screens }, ... }.
# The rules: drive.py ScreenTargets.for_device. Written by the person's settings (an ordinary per-person state row).
DEVICE_TARGETS_KEY = "device-targets"


_press_rate = PressRate()


@app.post("/api/device/press/{person_id}")
async def device_press(person_id: str, body: DevicePress, user: str = Depends(current_user)):
    """A CONTROLLER'S PRESS, OVER PLAIN HTTPS (row 2.420, notes HQ and HR, 2026-12-04).

    The M5Stack Dial and a Core2 with buttons sign in with the account's own device key (the screen pairing flow) and
    send each word as one request: the ESP32's own libraries do HTTPS, and a socket would need a library this project
    does not carry. It reaches the person's screens exactly as a press on the drive socket does, as a DEVICE word from a
    fixed list (drive.py DEVICE_WORDS), never a topic.

    ONLY THE ACCOUNT THAT OWNS THE PERSON. ARGUED: FOR letting a grantee's device press too, a therapist's own buttons.
    AGAINST, and it wins for now: a press here opens no socket, so the screen never shows "someone is helping"; a
    grantee pressing through the drive socket is shown. A grantee's device can come with a way to show it.
    The SAME 403 for "no such person" and "not yours", so this is no way to learn which ids are real.
    Answers how many of the person's screens heard it: 0 means none is on, which the device can say.
    (2026-12-27) And `to`, WHICH: the one screen's name ("Desktop Monitor 1"), "unnamed screen", or "2 screens".
    A Dial said "next: sent" while the screen beside it did not move, because the press went to another of the
    account's screens, and nothing said which. Only the owner can press, and the owner already sees these names
    (/api/drive/screens), so this tells the device nothing new about anybody."""
    _check(person_id, ID_RE, "person id")
    owner = _person_owner(person_id)
    if not owner or owner != user or not _may_drive(user, person_id):
        raise HTTPException(status_code=403, detail="not allowed to use this person's screens")
    msg = parse_device({"device": body.device, "word": body.word})
    if msg is None:
        raise HTTPException(status_code=400, detail="unknown device or word")
    if not _press_rate.allow((user, person_id)):
        raise HTTPException(status_code=429, detail="too many presses")
    room = _rooms.get(owner, person_id)
    # (2026-12-11) Which of them, by the person's own choice for this kind of device (drive.py ScreenTargets.for_device).
    choice = (store.get_state(owner, person_scope(person_id), DEVICE_TARGETS_KEY).get("data") or {})
    target = choice.get(msg.get("device")) if isinstance(choice, dict) else None
    # (2026-12-21) A unit plugged into the Dial goes where the Dial goes, unless it has a choice of its own.
    if target is None and isinstance(choice, dict) and msg.get("device") in DEVICE_TARGET_FOLLOWS:
        target = choice.get(DEVICE_TARGET_FOLLOWS[msg["device"]])
    screens = _screen_targets.for_device(room.screens if room else [], target)
    if screens:
        await _tell(screens, msg)
    return {"ok": True, "screens": len(screens), "to": _press_to(screens)}


def _press_to(screens) -> str:
    """Which screens a press reached, said short enough for a small round screen. Two tabs of one device are one."""
    if not screens:
        return ""
    named = _screen_targets.listing(screens)          # the screens that said which device they are, one per device
    unnamed = sum(1 for c in screens if not _screen_targets.who(c))
    count = len(named) + unnamed
    if count == 1:
        return named[0]["name"] if named and named[0]["name"] != "A screen" else "unnamed screen"   # short enough for the Dial's 18 characters
    return f"{count} screens"


def _sign_theirs(person_id: str, user: str) -> None:
    """The account that owns the person, as for a press (device_press); anybody else gets its 403."""
    _check(person_id, ID_RE, "person id")
    owner = _person_owner(person_id)
    if not owner or owner != user or not _may_drive(user, person_id):
        raise HTTPException(status_code=403, detail="not allowed to use this person's screens")


@app.get("/api/device/sign/{person_id}")
def device_sign(person_id: str, who: str = "anyone", words: bool = False, user: str = Depends(current_user)):
    """WHAT A SIGN BESIDE A PERSON'S SCREENS SAYS (2026-12-27): the Puzzle sign on a Dial asks every few seconds and
    scrolls the answer in place of its own message. sign_status.py says what it may say and argues it: ONLY A STATUS
    WORD ("dnd"), never a name or the words of a message, because anybody in the room can read a sign.
    WHO MAY ASK: exactly who may press (device_press, above, argued there): the account that owns the person, with the
    SAME 403 for "no such person" and "not yours", so this is no way to learn which ids are real, nor whether a
    stranger's person is in Do not disturb. Read only: nothing is stored and no database change is needed.
    `who` (sign_status.WHO): "anyone" (default) counts every person on the account, as the screens do; "person" only
    this one. Either way the answer is the one word, with no name and no count.
    `words` (2026-12-30): with it, what this person's own sign says too (sign_status.py own_sign)."""
    _sign_theirs(person_id, user)
    owner = user
    if who not in sign_status.WHO:
        raise HTTPException(status_code=400, detail="who is anyone or person")
    ids = [person_id] if who == "person" else [r["id"] for r in store.people_rows(owner)]

    # Each row the screens' Do not disturb writes (dnd.js DND_KEY), found the way the screens' own reads find it.
    def dnd_row(pid0: str):
        acct, pid = _person_state_target(user, pid0, "dnd", write=False)
        return store.get_state(acct, person_scope(pid), "dnd").get("data") or {}
    out = sign_status.sign_status([dnd_row(i) for i in ids], time.time() * 1000)
    if words:
        acct, pid = _person_state_target(user, person_id, sign_status.SIGN_KEY, write=False)
        out.update(sign_status.own_sign(store.get_state(acct, person_scope(pid), sign_status.SIGN_KEY).get("data")))
    return out


class SignSays(BaseModel):
    words: str | None = None
    colors: str | None = None


@app.post("/api/device/sign/{person_id}")
def device_sign_says(person_id: str, body: SignSays, request: Request, user: str = Depends(current_user)):
    """THE SIGN'S WORDS TYPED ON A DIAL, OR ITS COLORS CHOSEN THERE (2026-12-30): kept in the person's own row, so every sign of
    theirs shows them (the light tiles alone, while the person keeps those apart). Who may: who may ask, above. What is not sent stays. The answer is what the sign now says, in a sign's
    letters."""
    _sign_theirs(person_id, user)
    if not _press_rate.allow((user, person_id)):
        raise HTTPException(status_code=429, detail="too many presses")
    said = {}
    if body.words is not None:
        said["words"] = sign_status.clean_words(body.words)
    if body.colors in sign_status.SIGN_COLORS:
        said["colors"] = body.colors
    if not said:
        raise HTTPException(status_code=400, detail="nothing to change")
    for _ in range(3):                                      # changed on a screen in the same moment: read again
        row = get_person_state(person_id, sign_status.SIGN_KEY, request, user)
        put = StatePut(data=sign_status.said_on_device(row.get("data"), said), base_version=row.get("version", 0))
        got = put_person_state(person_id, sign_status.SIGN_KEY, put, request, user)
        if not isinstance(got, JSONResponse):
            return sign_status.own_sign(got.get("data"))
    raise HTTPException(status_code=409, detail="changed somewhere else, try again")


@app.get("/api/drive/may/{person_id}")
def drive_may(person_id: str, user: str = Depends(current_user)):
    """What this login may do on a person's screens, so a page shows only the buttons that will work (2026-10-14: the
    call page's and the Remote page's "Check in quietly" appears only for somebody who may). A convenience, never the
    check: the server checks each ring, look and press again when it happens. The SAME 403 as the ticket for "no such
    person" and "not yours to reach", so this is no way to learn which person ids are real."""
    _check(person_id, ID_RE, "person id")
    if not _may_reach(user, person_id):
        raise HTTPException(status_code=403, detail="not allowed to use this person's screens")
    return {"drive": _may_drive(user, person_id), "call": _may_call(user, person_id),
            "intercom": _intercom_allowed(user, person_id), "checkIn": _check_in_allowed(user, person_id)}


# ---- calls that connected directly, and that could not (2026-10-26, chat's note CV) ----
# Mike's ruling (2026-09-08): no relay; revisit only if calls that cannot connect are MOST calls, so measure first.
# The end that PLACED a call reports once per call - the caller page, or (row 2.167, 2026-11-01) a screen's Call panel
# calling out; client/call_outcome.js argues why the caller and never the end that answered. Only the two counts a day
# are kept (db.py call_outcomes). One report per CALL SESSION, whoever sends it (remembered briefly, bounded): a page
# sending twice, or a second end of the same call reporting by mistake, is counted once. Before, it was one per login
# and session, which counted a call twice the moment both ends reported (they are different logins). A session is
# "call-" and 16 random hex digits (call_transport.js newCallSession), so two calls do not share one; a login that
# reports a session before its caller does can only take the place of that one count, as any login could already
# report a made-up session.
_outcome_seen: dict[str, float] = {}
OUTCOME_SEEN_MAX = 5000


@app.post("/api/call/outcome")
def post_call_outcome(body: dict = Body(...), user: str = Depends(current_user)):
    outcome, session = body.get("outcome"), body.get("session")
    if outcome not in store.CALL_OUTCOMES or not (isinstance(session, str) and 0 < len(session) <= 64):
        raise HTTPException(status_code=400, detail="an outcome (direct or failed) and the call's session")
    key = session
    if key in _outcome_seen:
        return {"ok": True, "counted": False}
    _outcome_seen[key] = time.time()
    while len(_outcome_seen) > OUTCOME_SEEN_MAX:
        _outcome_seen.pop(next(iter(_outcome_seen)))
    store.count_call_outcome(time.strftime("%Y-%m-%d", time.gmtime()), outcome)
    return {"ok": True, "counted": True}


@app.get("/api/call/outcomes")
def get_call_outcomes(user: str = Depends(current_user)):
    """The last 30 days, for the whole site: calls that connected directly, and that could not. Counts only."""
    since = time.strftime("%Y-%m-%d", time.gmtime(time.time() - 30 * 86400))
    days = store.call_outcomes(since)
    direct = sum(d["direct"] for d in days)
    failed = sum(d["failed"] for d in days)
    return {"days": days, "direct": direct, "failed": failed,
            "failedShare": round(failed / (direct + failed), 3) if direct + failed else None}


@app.get("/api/drive/screens/{person_id}")
def drive_screens(person_id: str, user: str = Depends(current_user)):
    """Which of a person's screens are online now, by device name, for "Ring: every screen / one of them" on the call
    page (2026-10-25, drive.py ScreenTargets). Only the ACCOUNT THAT OWNS the person is told - the screens are its;
    anybody else who may reach them hears an empty list, and anybody who may not, the ticket's same 403. A plain
    request, not the socket: the call page opens nothing until a call button is pressed."""
    _check(person_id, ID_RE, "person id")
    if not _may_reach(user, person_id):
        raise HTTPException(status_code=403, detail="not allowed to use this person's screens")
    owner = _person_owner(person_id) or user
    if user != owner:
        return {"screens": []}
    room = _rooms.get(owner, person_id)
    return {"screens": _screen_targets.listing(room.screens if room else [])}


async def _tell(conns, payload):
    """Send to everyone in a list, dropping any socket that has gone away."""
    dead = []
    for c in list(conns):
        try:
            await c.send_json(payload)
        except Exception:
            dead.append(c)
    return dead


async def _still_signed_in(c) -> bool:
    """Asked once a connection is on the list. No answer is a no: the
    page asks for another ticket and tries again."""
    try:
        return not (c.sid and await run_in_threadpool(sign_in_ended, c.sid))
    except Exception:
        log.exception("a connection's sign-in could not be looked up")
        return False


async def _hang_up(room, purpose, session) -> None:
    """One end of this call signed out (open_connections.py): both ends hear a hang-up, as if that one had pressed it."""
    sig = {"kind": "bye", "reason": "hangup", "session": session, **({"purpose": purpose} if purpose else {})}
    r = _rooms.get(*room)
    if r:
        await _tell([*r.screens, *r.drivers], {"type": "signal", "signal": sig})
    _answerers.driver_signal(room, sig)
    _groups.call_ended(room, session)
    await _end_lent(_see.end_lend(room, session))


# ------------------------------------------------------------- who may see a screen (Mike, 2026-10-12)
# The rules are pure in screen_access.py (and tested alone in test_screen_access.py). What is here is only the wiring:
# read the person's row once when somebody starts seeing, ask the screens, let the first answer decide, and end a
# temporary permission when its call ends. Every refusal leaves the socket HELD (watch-only, play_relay.py), so it can
# never be mistaken for somebody helping, and it never reaches the screen's buttons.

def _person_row(owner: str | None, person_id: str) -> dict:
    """The person's own row (where the list lives). {} when there is none, or it cannot be read: the defaults then
    stand, and the defaults let nobody but the owner see."""
    if not owner:
        return {}
    try:
        return store.get_state(owner, person_scope(person_id), notes.PERSON_ROW_KEY).get("data") or {}
    except Exception:
        return {}


def _seer_name(row: dict, account: str) -> str:
    """The name a screen shows for somebody seeing it: the one the owner gave them on the list, else their own display
    name, else '' (the screen then says "someone"). Never an account id - that could be an email or an opaque string."""
    n = name_for(row, account)
    if n:
        return n
    try:
        return (_inviter_name(account) or "").strip()[:60]
    except Exception:
        return ""


def _caller_on_screen(owner: str, screen_person: str, caller: str, caller_person: str | None = None) -> dict:
    """WHO IS CALLING, as the screen should show it (row 2.167, 2026-10-31): `{"byPerson": <card id or "">, "byName":
    <name or "">}`, stamped on a call's offer beside `by`, never taken from the page - and (2026-11-01) on an intercom's
    and a silent check-in's offer too, so a screen names one person one way. `caller_person`: which of the
    caller's own people is calling (drive_socket checked it is theirs) - a screen calling as the person it is for;
    None: the login itself, its first person.
      byPerson  the caller's card on the owning login's people list (claims.caller_card), so the screen shows its
                picture - the same card the screen's own People panel draws.
      byName    that card's name AS THE SCREEN'S PERSON KNOWS THEM (claims.seen_name: their own label, else the login's
                "I call them", else the name on the card); with no card, the owner's name for them on the screen's list,
                else their own display name (_seer_name, the older rule); '' when none of those exists, and the
                screen then says "Someone".
    The default "Me" a new login's first person carries is not a name (_inviter_name's rule): it would read as the
    person at the screen. Fails empty: a lookup that breaks must never stop a call ringing."""
    out = {"byPerson": "", "byName": ""}
    try:
        rows = store.people_rows(owner)
        home = None
        if caller != owner:
            first = caller_person or store.first_person_id(caller)
            me = store.person_row(first) if first else None
            home = ((me or {}).get("home_id") or (me or {}).get("id")) if me else None
        card = claims.caller_card(rows, owner=owner, caller=caller, caller_home=home,
                                  caller_person=caller_person if caller == owner else None)
        if card:
            labels = store.person_labels(owner, screen_person)
            name = claims.seen_name(card, card.get("home_name"), viewer_id=screen_person, own_label=labels.get(card["id"]))
            out["byPerson"] = card["id"]
            if name and name.strip().lower() != "me":
                out["byName"] = name.strip()[:60]
        if not out["byName"]:
            out["byName"] = _seer_name(_person_row(owner, screen_person), caller)
    except Exception as exc:
        log.info("caller lookup failed: %s", exc)
    return out


def _screens_of(room) -> list:
    r = _rooms.get(room[0], room[1])
    return list(r.screens) if r else []


# A CALL IS ONLY A CALL (Mike, 2026-10-14, note BX). A driver socket opened by a login that may reach these screens but
# not drive them (a call-only grant): id(socket) -> the account. Its verbs are dropped (drive_socket) unless the screen
# lent that account "drive" on a call, and presence does not count it as helping - it is calling, not pressing.
_call_only: dict = {}
# Whose each open driver socket is: id(socket) -> the account. Read by _game_relation (who is on the call).
_driver_login: dict = {}
# ...and each open screen socket's (row 2.951). Somebody the owner lets press a person's buttons can open that person's screen, so it is in the
# owner's room, and it is not the owner's screen: it says any device id it likes.
_screen_login: dict = {}


def _own_screens(account: str) -> list:
    """The screens connected on this account that are signed in to it themselves."""
    return [c for c in _rooms.screens_of(account) if _screen_login.get(id(c)) == account]


def _call_only_count(conns, room) -> int:
    """Call-only sockets that are not already counted out (watch-only, idle) and hold no "drive" lent on a call."""
    return sum(1 for c in conns if id(c) in _call_only and not _plays.following(c) and not _plays.held(c)
               and id(c) not in _idle_drivers and not _see.lent(room, _call_only[id(c)], "drive"))


def _may_press(ws, arb_key) -> bool:
    """This driver socket may press buttons now: not watch-only, and not a call-only login that was lent nothing."""
    if _plays.following(ws) or _plays.held(ws):
        return False
    return id(ws) not in _call_only or _see.lent(arb_key, _call_only[id(ws)], "drive")


async def _bar_ask(room_key: str, person_id: str, screens=None) -> None:
    """Tell the screens whether anybody has their bar on a phone (row 2.795). They send nothing until somebody does."""
    room = _rooms.get(room_key, person_id)
    on = bool(room and _bar_watch.among(room.drivers))
    if room and (on or screens is None):                # a screen that has just joined is not told "nobody"
        await _tell(room.screens if screens is None else screens, {"type": "bar-ask", "on": on})


async def _bar_message(ws, role: str, user: str, room_key: str, person_id: str, room, msg: dict) -> None:
    """The bar on a phone (row 2.795, bar_relay.py). A screen's bar goes to the drivers that asked AND may press, read
    fresh each time, so one whose lend ended stops seeing it. A press or the trackpad goes to the ONE screen it names,
    never to all of them: two screens show different bars."""
    arb_key = (room_key, person_id)
    if msg["type"] == "bar":
        if role != "screen" or not _bar_rate.allow(id(ws)):
            return
        w = _screen_targets.who(ws)
        for d in _bar_watch.among(room.drivers):
            if _may_press(d, arb_key):
                # A screen's own name is the owner's to know (as /api/drive/screens has it).
                name = w[1] if w and _bar_watch.owner(d) else ""
                await _tell([d], {**msg, "screen": _plays.screen_id(ws), "name": name})
        return
    if msg["type"] == "shows":             # what is on the screen, for a note: only to the account it belongs to
        if role == "screen" and _bar_rate.allow(id(ws)):
            to = [d for d in _bar_watch.among(room.drivers) if _bar_watch.owner(d) and _may_press(d, arb_key)]
            await _tell(to, {**msg, "screen": _plays.screen_id(ws)})
        return
    if role != "driver" or not _may_press(ws, arb_key):
        return
    if msg["type"] == "bar-watch":
        if _bar_watch.set(ws, msg["on"], owner=user == room_key):
            await _bar_ask(room_key, person_id)
        return
    if not (_pad_rate if msg["type"] == "pad" else _bar_rate).allow(id(ws)):
        return
    to = [s for s in room.screens if _plays.screen_id(s) == msg["screen"]]
    if not to:
        return
    if msg["type"] == "shows-ask":         # not a press: nobody is told "somebody is helping"
        if user == room_key:
            await _tell(to, {"type": "shows-ask"})
        return
    if id(ws) in _idle_drivers:            # as for a verb: the screen says "helping" before the press lands
        _idle_drivers.discard(id(ws))
        await _announce(room_key, person_id)
    await _tell(to, {k: v for k, v in msg.items() if k != "screen"})


async def _together(ws, account: str, msg: dict) -> None:
    """Screens that act together (row 2.951, screens_together.py): to the other screens of this one's group, on its own account."""
    me = (_screen_targets.who(ws) or ("",))[0]
    group = screens_together.group_of(store.get_state(account, ACCOUNT_SCOPE, screens_together.GROUPS_ROW).get("data"), me)
    if msg["op"] == "claim":               # in no group: nobody to take turns with
        yes = not group or _claims_together.claim(account, group, msg["what"], me, msg["run"])
        await _tell([ws], {"type": "together", "op": "claimed", "what": msg["what"], "run": msg["run"], "yes": yes})
        return
    if not group:
        return
    if msg["op"] == "end":
        _claims_together.over(account, group, msg["what"], msg["run"])
    others = [s for s in _own_screens(account) if s is not ws and (_screen_targets.who(s) or ("",))[0] in group - {me}]
    await _tell(others, msg)


async def _announce(room_key: str, person_id: str) -> None:
    """Presence to everybody in the room. `drivers` leaves out sockets that only asked to watch and are not seeing (they
    are not helping); `followers` is who is seeing. The SCREENS also get `watchers` - the names of who is seeing, for
    "Sharing your screen with ..." - and the drivers do not: who else is watching is the screen's to know."""
    room = _rooms.get(room_key, person_id)
    if not room:
        return
    base = {"type": "presence", "screens": len(room.screens),
            "drivers": len(room.drivers) - _plays.held_count(room.drivers) - _idle_count(room.drivers)
            - _call_only_count(room.drivers, (room_key, person_id)),
            "followers": _plays.count(room.drivers)}
    seeing = [d for d in room.drivers if _plays.following(d)]
    await _tell(room.screens, {**base, "watchers": _see.names((room_key, person_id), seeing),
                               # every call offer relayed to them says whether its sender may call (byMayCall)
                               "marksCalls": True})
    await _tell(room.drivers, base)


async def _admit(conn, room, account: str, name: str, via: str) -> None:
    _plays.follow(conn, True)
    _see.seeing(conn, room, account, name, via)
    try:
        await conn.send_json({"type": "follow-state", "state": "on", "via": via})
    except Exception:
        pass


async def _follow(ws, user: str, room_key: str, person_id: str, on: bool, *, announce: bool = True) -> None:
    """A driver asking to start (or stop) seeing this person's screen. One request per socket: to try again after a
    no, the page opens a new socket (follow_view.js "Follow again")."""
    room = (room_key, person_id)
    if not on:
        await _send_out(_see.withdraw(ws, _screens_of))
        was = _plays.following(ws) or _plays.held(ws)
        _plays.follow(ws, False)
        _plays.hold(ws, False)
        _see.stopped(ws)
        if was:
            try:
                await ws.send_json({"type": "follow-state", "state": "off"})
            except Exception:
                pass
        if announce:
            await _announce(room_key, person_id)
        return
    if _plays.following(ws) or _plays.held(ws) or _see.asking(ws):
        return
    owner = _person_owner(person_id)
    row = _person_row(owner, person_id)
    verdict, why = see_decision(row, user, owner, lent=_see.lent(room, user),
                                recent_yes=_see.recent_yes(room, user))
    name = _seer_name(row, user)
    if verdict == "admit":
        await _admit(ws, room, user, name, why)
    elif verdict == "refuse":
        _plays.hold(ws, True)
        try:
            await ws.send_json({"type": "follow-state", "state": "refused", "reason": why})
        except Exception:
            pass
    else:
        _plays.hold(ws, True)
        _, out = _see.open_ask(ws, room, user, name, ask_seconds(row), _screens_of(room))
        await _send_out(out)
        _arm_see_timer()
    if announce:
        await _announce(room_key, person_id)


async def _end_lent(gone) -> None:
    """Temporary permissions that ended (the call ended, the screen took it back, the time ran out). Whoever was seeing
    only because of one stops - unless the list itself would let them see without asking, in which case they carry on."""
    for room, account in gone or []:
        r = _rooms.get(room[0], room[1])
        if not r:
            continue
        row = None
        for c in _see.lent_followers(room, account, r.drivers):
            if row is None:
                row = _person_row(_person_owner(room[1]), room[1])
            verdict, why = see_decision(row, account, _person_owner(room[1]), lent=_see.lent(room, account))
            f = _see.follower(c)
            if verdict == "admit":
                _see.seeing(c, room, account, f.name if f else "", why)
                continue
            _plays.follow(c, False)
            _plays.hold(c, True)
            _see.stopped(c)
            try:
                await c.send_json({"type": "follow-state", "state": "refused", "reason": "ended"})
            except Exception:
                pass
        await _announce(room[0], room[1])


async def _see_sweep() -> None:
    out, gone = _see.sweep(_screens_of)
    await _send_out(out)
    await _end_lent(gone)
    _arm_see_timer()


async def _see_tick() -> None:
    """Run the clock if something is due. Called on every message as well as by the timer, so a lost timer (or a test's
    own clock) still ends an ask or a lend on time."""
    due = _see.next_due()
    if due is not None and due <= 0:
        await _see_sweep()


def _arm_see_timer() -> None:
    global _see_timer
    due = _see.next_due()
    if _see_timer is not None:
        try:
            _see_timer.cancel()
        except Exception:
            pass
        _see_timer = None
    if due is None:
        return
    try:
        loop = asyncio.get_running_loop()
        _see_timer = loop.call_later(due + 0.05, lambda: asyncio.ensure_future(_see_sweep()))
    except RuntimeError:
        _see_timer = None                          # no loop (a pure test): _see_tick on the next message covers it


async def _see_answer(ws, room, msg) -> None:
    a = _see.asks.get(msg["ask"])
    conn, out = _see.answer(room, msg["ask"], msg["yes"], _screens_of(room))
    await _send_out(out)
    if conn is not None and a is not None and _plays.held(conn):
        await _admit(conn, room, a.account, a.name, "yes")
        await _announce(room[0], room[1])
    _arm_see_timer()


def _write_person_row(owner: str, person_id: str, change) -> bool:
    """Read-change-write the person's own row (where the list lives), retrying a version clash a few times. Used ONLY for
    an old "always" taken back on a call (2026-10-13; not given there since 2026-12-29): the server writes
    it because the account it names is the call's own caller as the server recorded it, never one a page sent. Tells that account's pages, like any other write."""
    from notes import PERSON_ROW_KEY
    for _ in range(4):
        cur = store.get_state(owner, person_scope(person_id), PERSON_ROW_KEY)
        data = dict(cur.get("data") or {})
        data = change(data)
        status, _r = store.put_state(owner, person_scope(person_id), PERSON_ROW_KEY, data, cur.get("version", 0))
        if status == "ok":
            try:
                _push.publish(owner, f"/api/people/{person_id}/state/{PERSON_ROW_KEY}")
            except Exception:
                pass
            return True
    return False


def _take_back(room, caller: str, what: str) -> None:
    """Lasting access taken back from a call's screen, by a page still open from before 2026-12-29 (when a call could give
    it). See -> off on their line of the list. Drive -> their live drive grants on this person removed. Nothing here GIVES:
    screen_access.py argues why. The Remote page shows both, where the owner can change them again."""
    owner, pid = room
    if what == "see":
        name = _seer_name(_person_row(owner, pid), caller)
        _write_person_row(owner, pid, lambda d: {**d, SCREEN_LIST_FIELD: with_switches(d, caller, name, see=False)})
        return
    now = _now_iso()
    for g in store.list_grants(owner, pid):
        if g.get("subject_id") == caller and not is_call_only(g) and (not g.get("expires_at") or str(g["expires_at"]) > now):
            store.delete_grant(g["id"], owner_id=owner)


async def _lend(ws, room, msg) -> None:
    """A screen lends "see" or "drive" to the caller of a call IT answered (2026-10-12; lengths and "drive", 2026-10-14):
    until the call ends (the default), or a set time that still ends with the call. "Always" is refused whoever is on the
    call (Mike, 2026-12-29): lasting access is given on the Remote page, signed in. Every check here is the
    server's: which screen answered which call, and who placed it."""
    session, what, length = msg["session"], msg["what"], msg.get("length", "call")
    caller = _answerers.caller(room, "call", session)
    answered_here = _answerers.answerer(room, "call", session) is ws and bool(caller)
    if not msg["on"]:
        if length == "always":
            # Taking back what "always" gave, from the screen that answered this call (the caller is the server's).
            if not answered_here:
                await ws.send_json({"type": "lend-state", "what": what, "session": session, "on": False,
                                    "reason": "not-this-call"})
                return
            _take_back(room, caller, what)
        await _end_lent(_see.end_lend(room, session, what))
        await ws.send_json({"type": "lend-state", "what": what, "session": session, "on": False, "reason": "off",
                            "length": length})
        await _announce(room[0], room[1])
        return
    if not answered_here:
        await ws.send_json({"type": "lend-state", "what": what, "session": session, "on": False,
                            "reason": "not-this-call"})
        return
    if length == "always":
        await ws.send_json({"type": "lend-state", "what": what, "session": session, "on": False, "reason": "not-on-a-call"})
        return
    # A set time; or "until the call ends", whose only clock is the backstop for a call whose end is never heard.
    minutes = msg["minutes"] if length == "time" else MAX_LEND_MIN
    await ws.send_json(_see.lend(room, session, caller, ws, minutes, what=what, length=length))
    _arm_see_timer()
    if what == "drive":
        await _announce(room[0], room[1])
        return
    # The caller already waiting on an ask is let in now: the person at the screen just said yes in another way.
    r = _rooms.get(room[0], room[1])
    for d in list(r.drivers if r else []):
        a = next((x for x in _see.asks.values() if x.conn is d and x.account == caller and x.room == room), None)
        if a is not None:
            _, out = _see.answer(room, a.aid, True, _screens_of(room))
            await _send_out(out)
            await _admit(d, room, caller, a.name, "lent")
    await _announce(room[0], room[1])


async def _close_signed_out(ws) -> None:
    try:
        await ws.close(code=4401)              # "get a fresh ticket": the page is refused one, or gets the next person's
    except Exception:
        pass                                   # it closed by itself


@app.websocket("/api/drive/{person_id}")
async def drive_socket(ws: WebSocket, person_id: str, t: str = "", role: str = "driver", follow: str = "",
                       idle: str = "", screenId: str = "", screenName: str = "",
                       call_as: str = Query("", alias="as")):
    if not ID_RE.match(person_id or "") or role not in ROLES:
        await ws.close(code=4400)
        return
    _tk = _tickets.redeem_ticket(t, person_id)
    user = _tk.user if _tk else None
    # row 2.167 (2026-11-02; Mike: "good"): A CALL PLACED FROM A SCREEN ALWAYS RINGS AND WAITS. A screen calling a screen
    # on the same login was answered by itself after the owner's drop-in countdown, so a stray press on a Call panel
    # could open a camera in another room. Drop-in stays for a phone or computer somebody holds; the screen being called
    # is told `byScreen` (stamped below, never the page's) and counts down for nobody.
    from_screen = bool(_tk and _tk.screen)
    # row 2.167 (2026-10-31): WHICH OF THIS LOGIN'S PEOPLE IS CALLING - a screen's Call panel calls as the person the
    # screen is for. Kept only for a driver, and only when that person is this login's own; anything else is the login
    # itself (its first person), exactly as before. A page can name only its own login's people, never another's - and
    # only a person this login IS or looks after (its first person, or a profile whose home is here): a card a
    # connection put on this login is somebody else, and calling "as" it would show the call as theirs.
    if role != "driver" or not call_as or not ID_RE.match(call_as) or not user:
        call_as = ""
    else:
        _as = store.person_row(call_as)
        if not _as or _as.get("account_id") != user or (_as.get("home_id") and call_as != store.first_person_id(user)):
            call_as = ""
    # 2026-10-14 (a call is only a call): a DRIVER socket opens for anybody who may reach these screens - a call-only
    # grant included - and what it may then do is decided per message below. A SCREEN socket still needs what it always
    # needed (may drive): a call-only login is never one of the person's screens.
    can_drive = bool(user) and _may_drive(user, person_id)
    if user and not (can_drive if role == "screen" else _may_reach(user, person_id)):
        # Revoked between buying the ticket and using it. Thirty seconds is a small window
        # and it is not zero, so it is closed here too.
        await ws.close(code=4403)
        return
    if not user:
        # 4401 rather than a generic close, so the client can tell "your ticket went stale,
        # get another" from "the network died" and retry the right one.
        await ws.close(code=4401)
        return

    # THE ROOM IS KEYED BY THE OWNER, NOT BY WHOEVER CONNECTED. An owner's kiosk and a
    # granted clinician's laptop must land in the same room or they will never see each
    # other - which was the entire point of grants.
    room_key = _person_owner(person_id) or user

    conn = _open.open(_tk.sign_in)
    if not await _still_signed_in(conn):
        _open.leave(conn)
        await ws.close(code=4401)
        return
    left_by_sign_out = False
    await ws.accept()
    _rooms.join(room_key, person_id, role, ws)
    if role == "driver":
        _driver_login[id(ws)] = user
    else:
        _screen_login[id(ws)] = user
    if role == "driver" and not can_drive:
        _call_only[id(ws)] = user          # 2026-10-14: may call (if "May call" allows), may not press - unless lent
    # `?follow=1` (row 2.79): a driver socket opened only to watch along is decided BEFORE the first presence goes
    # out (let in, asking, or refused - each is watch-only), so the screen never flashes "helping" for somebody who is
    # only watching. Since 2026-10-12 it is decided by "who may see this screen" (screen_access.py).
    if role == "driver" and follow == "1":
        await _follow(ws, user, room_key, person_id, True, announce=False)
    elif role == "driver" and idle == "1":
        # row 2.83: connected but not pressing, decided before the first presence, so the screen never flashes "helping".
        _idle_drivers.add(id(ws))
    if role == "screen":
        # 2026-10-25: which device this screen is (`screenId`, kept by the page; `screenName`, the launcher's), so a call can
        # ring this one alone (drive.py ScreenTargets). A screen that says nothing still rings for every ordinary call.
        _screen_targets.named(ws, screenId, screenName)
        # A screen that joins while somebody is waiting for a "yes" is shown the question too.
        for m in _see.pending_for((room_key, person_id)):
            await ws.send_json(m)
        await _bar_ask(room_key, person_id, [ws])     # a phone that has the bar open is waiting for this screen's

    async def announce():
        # `followers` (row 2.79): how many of the drivers are only watching along, so the screen can say "sharing"
        # for them and "helping" only for the rest; `watchers` (screens only, 2026-10-12): who they are.
        await _announce(room_key, person_id)

    await announce()
    try:
        while True:
            raw = await conn.next(ws.receive_json())
            await _see_tick()                  # an ask or a temporary permission whose time is up ends now
            msg = parse_message(raw)
            if msg is None:
                continue                       # unknown verb or shape: dropped, not relayed
            if msg["type"] == "active":
                # (2026-12-11) A SCREEN a person just used: the one their Wi-Fi devices drive by default.
                if role == "screen":
                    _screen_targets.touched(ws)
                continue
            if msg["type"] == "pong":
                # `t`: this server's clock, in ms (row 2.79). A page times the round trip and works out how far its
                # own clock is from this one (play_sync.js), so "at this second" means the same moment everywhere.
                await ws.send_json({**msg, "t": _plays.server_ms()})
                continue
            room = _rooms.get(room_key, person_id)
            if not room:
                continue
            arb_key = (room_key, person_id)
            # WATCHING ALONG (row 2.79, play_relay.py). `follow` marks a DRIVER socket as only watching; from then on
            # it is counted as a follower, hears `play`, and does nothing else - its verbs, signals and group messages
            # are dropped below, so the screen's "watching along" notice can never hide somebody pressing its buttons.
            if msg["type"] == "follow":
                if role == "driver":
                    await _follow(ws, user, room_key, person_id, msg["on"])
                continue
            if msg["type"] == "driving":
                # row 2.83: a driver saying it is (or is no longer) pressing this screen. Only a change is announced.
                if role == "driver":
                    was = id(ws) in _idle_drivers
                    if msg["on"]:
                        _idle_drivers.discard(id(ws))
                    else:
                        _idle_drivers.add(id(ws))
                    if was == msg["on"]:
                        await announce()
                continue
            # Seeing, waiting for a yes, or refused: watch-only. Nothing it sends goes anywhere (play_relay.py rule 4).
            if _plays.following(ws) or _plays.held(ws):
                continue
            if msg["type"] == "together":
                if role == "screen" and user == room_key and _together_rate.allow(id(ws)):
                    await _together(ws, user, msg)
                continue
            if msg["type"] in BAR_TYPES:
                await _bar_message(ws, role, user, room_key, person_id, room, msg)
                continue
            if msg["type"] == "see-answer":
                # A SCREEN's answer to "may <name> see this screen?" (2026-10-12). The first answer decides.
                if role == "screen":
                    await _see_answer(ws, arb_key, msg)
                continue
            if msg["type"] == "lend":
                # A SCREEN lends "see this screen" to the caller of the call it answered (2026-10-12).
                if role == "screen":
                    await _lend(ws, arb_key, msg)
                continue
            if msg["type"] == "game-ask":
                # "PLAY THIS GAME TOGETHER", from a call (2026-10-12; game_rooms.py CallAsks argues the gate). A DRIVER
                # asks this person's SCREENS to open a game on the call: rebuilt there (the game from the fixed list,
                # the name the owner gave this login or its own display name), at most once per CALL_ASK_GAP_S. A
                # watch-only socket never gets here (dropped above). The screen still applies the person's own input
                # gate, as it does to a press.
                out = _call_asks.ask(ws, role, msg,
                                     lambda: _seer_name(_person_row(_person_owner(person_id), person_id), user))
                if out:
                    await _tell(room.screens, out)
                continue
            if msg["type"] == "play":
                # A SCREEN's, to this person's FOLLOWING drivers only: never to another screen, never stored,
                # rate-limited per socket. Every rule is PlayRelay.route's.
                targets, out = _plays.route(role, ws, msg, room.drivers)
                if targets:
                    await _tell(targets, out)
                continue
            if msg["type"] == "group":
                # group calls (2026-10-09; drive.py CallGroups): a signal to ONE member of this socket's group,
                # leaving, or knocking / letting a knock in. Every rule is CallGroups'; nothing here is relayed raw.
                if msg.get("op") == "knock" and not _may_call(user, person_id):
                    # a knock is asking to join a call: it needs "May call" like a ring does (2026-10-14)
                    await ws.send_json({"type": "group", "op": "refused", "reason": "not-allowed"})
                    continue
                await _send_out(_groups.handle(ws, user, arb_key, role, msg))
                continue
            if msg["type"] == "claim":
                # A SCREEN asks to be the one that answers (drive.py Answerers). A driver cannot
                # claim anything. The losers are told in the same turn as the winner, so a screen
                # that somehow has a microphone open for this offer closes it on that one message.
                if role != "screen":
                    continue
                won, newly = _answerers.claim(arb_key, msg["purpose"], msg["session"], ws)
                if newly:
                    await _tell([c for c in room.screens if c is not ws],
                                {"type": "answerer", "purpose": msg["purpose"], "session": msg["session"], "you": False})
                await ws.send_json({"type": "answerer", "purpose": msg["purpose"], "session": msg["session"], "you": won})
                # group calls: a screen picked to answer a call that was rung INTO a group joins it (the only way in).
                if won and msg["purpose"] == "call":
                    await _send_out(_groups.screen_won(ws, user, arb_key, msg["session"]))
                continue
            # A driver drives screens. A screen never drives anything - it only reports -
            # so there is no path by which one bedside screen could press another's buttons.
            #
            # A SIGNAL IS THE EXCEPTION, AND IT IS A DELIBERATE ONE. Setting up a call means
            # the callee's ANSWER has to reach the caller, so signalling is the one message
            # that travels both ways. It is safe because it is never turned into a verb or a
            # bus topic at either end - `drive.py` explains the whole argument. It goes to
            # THE OTHER ROLE only: two screens cannot signal each other, and neither can two
            # drivers, so this adds no path between bedside screens.
            if msg["type"] == "signal":
                # `by` = the account this socket's ticket was issued to, stamped here so a room can
                # trust who sent it (the intercom's approved list, row 2.44). drive.py stamp_signal.
                sig = msg["signal"]
                if role == "screen":
                    # Only the chosen screen's signals reach the phone (drive.py Answerers). `newly`: this
                    # signal decided the offer (an unclaimed answer, or a refusal first), so the other
                    # screens are told no - a family call still ringing on them stops.
                    relay, newly = _answerers.screen_signal(arb_key, sig, ws)
                    if newly:
                        await _tell([c for c in room.screens if c is not ws],
                                    {"type": "answerer", "purpose": sig.get("purpose"), "session": sig.get("session"), "you": False})
                    if relay:
                        _open.signal(arb_key, role, sig, conn)
                        out_msg = stamp_signal(msg, user)
                        # row 2.144 (2026-11-01): which screen's person answered, for the caller page to remember an
                        # answer by - the same key that person's screen carries in a group call.
                        out_msg["signal"]["byKey"] = _ask_key_of(user, screen_person=person_id)
                        await _tell(room.drivers, out_msg)
                        # group calls: an older page answering without a claim is picked by its answer.
                        if newly and sig.get("kind") == "answer" and sig.get("purpose") == "call":
                            await _send_out(_groups.screen_won(ws, user, arb_key, sig.get("session")))
                        if sig.get("kind") == "bye":
                            _groups.call_ended(arb_key, sig.get("session"))
                            # a temporary permission given on this call ends with it (2026-10-12)
                            await _end_lent(_see.end_lend(arb_key, sig.get("session")))
                else:
                    # A CALL IS ONLY A CALL (2026-10-14), AND EACH KIND OF RING HAS ITS OWN PERMISSION, checked HERE on
                    # every offer (read fresh, so switching one off stops the next ring): a call needs "May call", the
                    # intercom needs that or Auto answer, a phone joining as a microphone needs drive (as it always
                    # did). A refused offer rings nothing; the one who rang is told why on their own socket.
                    rings = False
                    if sig.get("kind") == "offer":
                        purpose = sig.get("purpose")
                        if purpose == "intercom":
                            # Without Auto answer it is a call (Mike, 2026-12-29): it rings, and the room says yes. The
                            # ROOM decides which from the person's own row (client/intercom.js), so a caller's page can't.
                            rings = _may_call(user, person_id)
                            ok, why = rings or _intercom_allowed(user, person_id), "not-approved"
                        elif purpose == "checkin":
                            # the silent check-in (2026-10-14): "May check in quietly", its own permission.
                            ok, why = _check_in_allowed(user, person_id), "not-allowed"
                        elif purpose == "phone-mic":
                            ok, why = can_drive, "not-allowed"
                        elif purpose == "check":
                            # "Check it works" (row 2.167, 2026-11-02; call_check.js argues it): a test connection the
                            # screen answers by itself, revealing its network addresses with nobody answering - so only
                            # somebody who may already drive the screen, not everybody who may call it.
                            ok, why = can_drive, "not-allowed"
                        else:
                            rings = _may_call(user, person_id)
                            ok, why = rings, "not-allowed"
                        if not ok:
                            no = {"kind": "bye", "reason": why}
                            for k in ("purpose", "session"):
                                if isinstance(sig.get(k), str):
                                    no[k] = sig[k]
                            await ws.send_json({"type": "signal", "signal": no})
                            continue
                    # group calls: an offer tagged with a group makes it or rings another screen into it - and is
                    # NOT relayed when the tag is not this login's to use, or the group is full (nothing rings).
                    relay, gout = _groups.driver_offer(ws, user, arb_key, sig, key=_ask_key_of(user, call_as))
                    await _send_out(gout)
                    if not relay:
                        continue
                    if sig.get("kind") == "bye":
                        _groups.call_ended(arb_key, sig.get("session"))
                        await _end_lent(_see.end_lend(arb_key, sig.get("session")))   # ends with the call
                    _open.signal(arb_key, role, sig, conn)
                    _answerers.driver_signal(arb_key, sig, user)   # `user`: who placed it, for a lend (2026-10-12)
                    stamped = stamp_signal(msg, user)
                    # 2026-10-14: the server's own knowledge, beside `by`, so the screen need not guess: whether the
                    # caller is the account that owns these screens (drop-in by default for the owner), and - on an
                    # intercom offer - the name the room should show (the list's, else their display name).
                    stamped["signal"]["byOwner"] = user == room_key
                    stamped["signal"]["byScreen"] = from_screen   # row 2.167: placed from a screen, so it rings
                    # 2026-12-29: a call, and an intercom with no Auto answer, ring only on the server's word that the
                    # sender may call: the screen's own second check. `marksCalls` (_announce) says this server gives it.
                    if sig.get("kind") == "offer" and sig.get("purpose") in (None, "call", "intercom"):
                        stamped["signal"]["byMayCall"] = bool(rings)
                    # row 2.167 (2026-11-02): a check is answered only on the server's word that its sender may drive.
                    if sig.get("purpose") == "check":
                        stamped["signal"]["byDrive"] = bool(can_drive)
                    # row 2.167 (2026-10-31): a CALL's offer says who is calling as the screen knows them - the caller's
                    # card among the owner's people (its name and, for its picture, its id). Before, only the page's own
                    # words for itself reached the screen. A purpose-less offer is a call too (an older caller page).
                    # (2026-11-01) THE INTERCOM AND THE SILENT CHECK-IN THE SAME WAY: they named the caller by the owner's
                    # list name, else the display name (_seer_name), so one person read "Dad" on a call and "Pat" on the
                    # intercom, with no picture. One lookup now; _seer_name is still its fallback when there is no card.
                    if sig.get("kind") == "offer" and sig.get("purpose") in (None, "call", "intercom", "checkin"):
                        stamped["signal"].update(_caller_on_screen(room_key, person_id, user, call_as or None))
                    # row 2.144 (2026-11-01): who is calling, to remember a screen's "Always" / "Never" by - the same
                    # key this caller carries in a group call (drive.py ask_key: not the login, which it hides).
                    stamped["signal"]["byKey"] = _ask_key_of(user, call_as)
                    # 2026-10-25: an offer naming one screen (`toScreen`) rings that screen alone, and the rest of its
                    # call follows it there (drive.py ScreenTargets). Not online: nothing rings, and the caller is told.
                    targets, targeted = _screen_targets.route(arb_key, sig, room.screens)
                    if targeted and not targets and sig.get("kind") == "offer":
                        no = {"kind": "bye", "reason": "not-here"}
                        for k in ("purpose", "session"):
                            if isinstance(sig.get(k), str):
                                no[k] = sig[k]
                        await ws.send_json({"type": "signal", "signal": no})
                        continue
                    await _tell(targets, stamped)
            elif role == "driver":
                if id(ws) in _call_only and not _see.lent(arb_key, user, "drive"):
                    # 2026-10-14: a call-only login presses nothing - unless the screen lent it "drive" on a call.
                    continue
                if id(ws) in _idle_drivers:
                    # row 2.83: a press from a driver that said it was not driving. It is driving now, and the screen
                    # is told so first - the notice goes up before the press lands, never after.
                    _idle_drivers.discard(id(ws))
                    await announce()
                await _tell(room.screens, msg)
    except WebSocketDisconnect:
        pass
    except SignedOut:
        left_by_sign_out = True
    except Exception as exc:                   # a malformed frame must not kill the room
        log.info("drive socket ended: %s", exc)
    finally:
        _open.leave(conn)
        _rooms.leave(room_key, person_id, role, ws)
        # row 2.795: a screen that goes takes its bar off the phones; a phone that goes may leave nobody watching.
        _gone = _rooms.get(room_key, person_id)
        if role == "screen" and _gone:
            await _tell(_bar_watch.among(_gone.drivers), {"type": "bar-gone", "screen": _plays.screen_id(ws)})
        if _bar_watch.set(ws, False):
            await _bar_ask(room_key, person_id)
        _plays.left(ws)                        # watching along: who followed, its rate counter - all forgotten
        _call_asks.left(ws)                    # a game asked from a call: when it last asked - forgotten
        _idle_drivers.discard(id(ws))          # row 2.83: connected-not-pressing - forgotten with the socket
        _driver_login.pop(id(ws), None)
        _screen_login.pop(id(ws), None)
        _call_only.pop(id(ws), None)           # 2026-10-14: a call-only socket - forgotten with it
        _screen_targets.left(ws)               # 2026-10-25: which device it was - forgotten with it
        # who may see (2026-10-12): an ask it was waiting on goes from the screens; a yes it rode on starts its grace.
        await _send_out(_see.withdraw(ws, _screens_of))
        _see.stopped(ws)
        if role == "screen":
            _answerers.left((room_key, person_id), ws)
            await _end_lent(_see.screen_left(ws))    # the screen that lent it is gone: so is the lend
        await _send_out(_groups.left(ws))      # group calls: out of its group, its knocks withdrawn
        await announce()
        if left_by_sign_out:
            await _close_signed_out(ws)


# ------------------------------------------------------------- playing together (game rooms)
# Mike, 2026-10-06: "multiplayer that you can play local, online or over calls." The rules are pure and live in
# game_rooms.py (test_game_rooms.py); it argues why this is a socket of its own rather than the drive socket (the
# drive socket's door is "may press this screen's buttons", which a friend you play a quiz with should not need).
# The ticket is the drive socket's: single use, thirty seconds, then worthless - here bound to the login only.
GAME_TICKET_SCOPE = "game-room"
_game_tickets = Tickets()


def _game_relation(account: str, host_account: str, call_person: str | None) -> str | None:
    """Who may join a room (game_rooms.py header): the same login, a connected one, or one on the room's call."""
    if not account or not host_account:
        return None
    if account == host_account:
        return "same"
    # Somebody connected who is on the call joins at once, like any caller (2026-12-31: a grant needs a connection now, so
    # every caller is a connected one, and "wait for the host" would ask a press of somebody who may not be able to). ON the
    # call, not merely allowed to call: the logins the invitation was sent to. Anybody else connected waits, as before.
    if call_person and _may_call(account, call_person):
        room = _rooms.get(_person_owner(call_person), call_person)
        if room and any(_driver_login.get(id(d)) == account for d in room.drivers):
            return "call"
    try:
        if links.linked(store.get_link(account, host_account), account, host_account):
            return "connected"
    except Exception:
        pass
    if call_person and _may_call(account, call_person):     # a call is only a call (2026-10-14): may CALL, not drive
        return "call"
    return None


_games = GameRooms(relation=_game_relation, may_person=lambda a, p: _may_drive(a, p),
                   name_of=lambda a: _inviter_name(a), guest_door=lambda: _guest_door())


async def _game_send(out) -> None:
    for target, payload in out or []:
        if isinstance(target, tuple):
            # ("call", person_id): the DRIVERS of that person's drive room - the people calling - and never a
            # screen. A server-built invitation (game_rooms.py `_open`), not anything a page wrote.
            if target[0] != "call":
                continue
            owner = _person_owner(target[1])
            room = _rooms.get(owner, target[1]) if owner else None
            if room:
                await _tell(room.drivers, payload)
            continue
        try:
            await target.send_json(payload)
        except Exception:
            pass                               # gone: its own loop's `finally` tidies it up


@app.post("/api/game/ticket")
def game_ticket(request: Request, user: str = Depends(current_user)):
    """Trade ordinary sign-in (a person's cookie, or a screen's device key) for a ticket the socket can carry."""
    return {"ticket": _game_tickets.issue(user, GAME_TICKET_SCOPE, sign_in=sign_in_id(request)), "expires_in": 30}


@app.websocket("/api/game")
async def game_socket(ws: WebSocket, t: str = ""):
    tk = _game_tickets.redeem_ticket(t, GAME_TICKET_SCOPE)
    user = tk.user if tk else None
    if not user:
        await ws.close(code=4401)              # the same "get a fresh ticket" signal as the drive socket
        return
    conn = _open.open(tk.sign_in)
    if not await _still_signed_in(conn):
        _open.leave(conn)
        await ws.close(code=4401)
        return
    await ws.accept()
    try:
        while True:
            try:
                raw = await conn.next(asyncio.wait_for(ws.receive_text(), timeout=GAME_SWEEP_S))
            except asyncio.TimeoutError:
                # Nothing arrived: run the clocks (a join nobody answered, a host that never came back...).
                await _game_send(_games.sweep())
                continue
            await _game_send(_games.handle(ws, user, raw))
    except WebSocketDisconnect:
        pass
    except SignedOut:
        # They left the game, rather than lost the connection: a game they opened closes for everybody in it.
        await _game_send(_games.handle(ws, user, json.dumps({"kind": "leave"})))
        await _close_signed_out(ws)
    except Exception as exc:                   # a malformed frame ends this socket, never the room
        log.info("game socket ended: %s", exc)
    finally:
        _open.leave(conn)
        await _game_send(_games.dropped(ws))


_guest_socks: dict[str, int] = {}              # address -> guest sockets open now


def _guest_door(argv=None, prod=None) -> bool:
    """*** SHUT UNLESS THE SERVER WAS STARTED WITH LIMITS ON WHAT A SOCKET MAY HOLD (render.yaml, --ws-max-size and --ws-max-queue). ***
    Without them uvicorn keeps up to 32 messages of 16 MB for each socket before any code here sees one, and a few strangers' sockets
    would fill a 512 MB server."""
    argv = sys.argv if argv is None else argv
    if not (_PROD if prod is None else prod):
        return True

    def given(flag, most):
        v = next((a.split("=", 1)[1] if "=" in a else (argv[i + 1:] + [""])[0] for i, a in enumerate(argv) if a.split("=")[0] == flag), "")
        return v.isdigit() and 1 <= int(v) <= most
    return given("--ws-max-size", 128 * 1024) and given("--ws-max-queue", 1)


@app.get("/api/game/guest")
def game_guest_open():
    """Whether a phone with no account may join here at all, so the page can ask it to sign in instead of waiting at a shut door."""
    return {"open": _guest_door()}


@app.websocket("/api/game/guest")
async def game_guest_socket(ws: WebSocket):
    """A PHONE WITH NO ACCOUNT, as a controller for one game (game_rooms.py, "A guest's phone"). It reads no cookie and no ticket, so
    it is nobody here: the account below is made up for this socket and is in no table. All it can reach is `_games.handle`, with
    `guest` set. The address is whatever the proxy passed on and can be made up, so MAX_GUESTS holds without it."""
    addr = ws.client.host if ws.client else "?"
    if not _guest_door() or sum(_guest_socks.values()) >= MAX_GUESTS or _guest_socks.get(addr, 0) >= MAX_GUESTS_PER_ADDRESS:
        await ws.close(code=4429)
        return
    _guest_socks[addr] = _guest_socks.get(addr, 0) + 1
    who, idle = f"guest:{secrets.token_urlsafe(12)}", time.monotonic()
    second, frames = idle, 0
    try:
        await ws.accept()
        while True:
            try:
                raw = await asyncio.wait_for(ws.receive_text(), timeout=GAME_SWEEP_S)
            except asyncio.TimeoutError:
                await _game_send(_games.sweep())
            else:
                if time.monotonic() - second >= 1:
                    second, frames = time.monotonic(), 0
                frames += 1
                if len(raw) > MAX_GAME_BYTES or frames > GUEST_FRAMES_PER_S:      # no page of ours does either
                    break
                await _game_send(_games.handle(ws, who, raw, guest=addr))
            if _games.in_room(ws):
                idle = time.monotonic()
            elif time.monotonic() - idle > GUEST_IDLE_S:
                break
        await ws.close(code=1000)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        log.info("guest game socket ended: %s", type(exc).__name__)
    finally:
        _guest_socks[addr] -= 1
        if _guest_socks[addr] <= 0:
            _guest_socks.pop(addr, None)
        await _game_send(_games.dropped(ws))


# ------------------------------------------------- a note left from another account
# Mike, 2026-10-01: a visitor CAN leave the "note from someone" from their own account. The
# rule (owner, or a live drive grant AND the owner's tick) is pure and lives in notes.py, with
# the argument for it. These routes reach ONE thing: the note streams of a screen that belongs
# to the person. Append and read only - there is no edit and no delete, because the note's
# history is the note. Every refusal for "not allowed" and "no such person" is the SAME 403, so
# this cannot be used to find out which person ids are real.
_note_limit = notes.RateLimit()

# A display name lives in the ordinary state table under a reserved scope, like per-person
# rows do (db.person_scope). Real profile ids are 32 hex characters, so `_account` cannot
# collide; it is one small row, and only for an account that chose to set a name.
ACCOUNT_SCOPE = "_account"
DISPLAY_NAME_KEY = "display-name"


def _display_name(account: str) -> str:
    try:
        v = (store.get_state(account, ACCOUNT_SCOPE, DISPLAY_NAME_KEY).get("data") or {}).get("name")
        return notes.clean_display_name(v)
    except ValueError:
        return ""


def _note_gate(user: str, person_id: str) -> str:
    """The owner's account if `user` may leave notes for this person, else the one 403."""
    _check(person_id, ID_RE, "person id")
    owner = _person_owner(person_id)
    row = (store.get_state(owner, person_scope(person_id), notes.PERSON_ROW_KEY).get("data")
           if owner else None)
    # The second way in (notes.py): a links.py `messages` permission - made by an invitation (claims.py).
    linked_ok = bool(owner) and owner != user and store.may_capability("messages", actor=user, person_id=person_id)
    if not notes.may_leave_note(person_id, account=user, owner=owner,
                                grants=store.grants_on_person(person_id) if owner else [],
                                writers=notes.writers_from(row), now_iso=_now_iso(), messages=linked_ok):
        raise HTTPException(status_code=403, detail="not allowed to leave notes for this person")
    return owner


def _note_screen(owner: str, person_id: str, pid: str, stream: str) -> dict:
    """The screen, if it is THIS person's; 404 otherwise (another person's, another account's)."""
    _check(pid, ID_RE, "profile id")
    if stream not in notes.NOTE_STREAMS:
        raise HTTPException(status_code=400, detail="only a note can be left here")
    profile = store.get_profile(owner, pid)
    if profile is None or profile.get("person_id") != person_id:
        raise HTTPException(status_code=404, detail="no such screen")
    return profile


class DisplayNamePut(BaseModel):
    name: str = ""


@app.put("/api/me/display-name")
def put_display_name(body: DisplayNamePut, request: Request, user: str = Depends(current_user)):
    """The name your notes are signed with. Empty clears it, and your notes say "Someone"."""
    _signed_in_only(request, user)
    try:
        name = notes.clean_display_name(body.name)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    cur = store.get_state(user, ACCOUNT_SCOPE, DISPLAY_NAME_KEY)
    store.put_state(user, ACCOUNT_SCOPE, DISPLAY_NAME_KEY, {"name": name}, cur.get("version", 0))
    return {"display_name": name}


# group calls (2026-10-09): "use a relay server for bigger calls" - the account's setting only. call_relay.py has the
# plan and the argument (no secret is kept here; nothing connects to the relay yet; off by default).
@app.get("/api/me/call-relay")
def get_call_relay(request: Request, user: str = Depends(current_user)):
    return {**call_relay.relay_view(store.get_state(user, ACCOUNT_SCOPE, call_relay.RELAY_ROW).get("data")),
            "can_change": _screen_may_change(request, user)}


@app.put("/api/me/call-relay")
def put_call_relay(request: Request, body: dict = Body(...), user: str = Depends(current_user)):
    _signed_in_only(request, user)
    try:
        row = call_relay.clean_relay(body)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    cur = store.get_state(user, ACCOUNT_SCOPE, call_relay.RELAY_ROW)
    store.put_state(user, ACCOUNT_SCOPE, call_relay.RELAY_ROW, row, cur.get("version", 0))
    return call_relay.relay_view(row)


# notification groups (2026-11-30, notifications step 3): named lists of the account's own people, on the account's
# row, so every screen on the login offers the same ones. The rules and the argument: notify_groups.py. The same
# { data, version } shape as a state row, so the client's ordinary state handle (state.js) reads, writes and is pushed it.
def _own_people_ids(user: str) -> list[str]:
    store.ensure_default_person(user)
    return [r["id"] for r in store.people_rows(user) if not r.get("home_id")]


@app.get("/api/me/notify-groups")
def get_notify_groups(user: str = Depends(current_user)):
    got = store.get_state(user, ACCOUNT_SCOPE, notify_groups.GROUPS_ROW)
    return {"data": notify_groups.groups_view(got.get("data"), _own_people_ids(user)), "version": got.get("version", 0)}


@app.put("/api/me/notify-groups")
def put_notify_groups(body: StatePut, request: Request, user: str = Depends(current_user)):
    named_or_same_login(request)
    try:
        row = notify_groups.clean_groups(body.data, _own_people_ids(user))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    status, result = store.put_state(user, ACCOUNT_SCOPE, notify_groups.GROUPS_ROW, row, body.base_version)
    if status == "conflict":
        return JSONResponse(status_code=409, content={"error": "version_conflict", **result})
    _push.publish(user, request.url.path)
    return result


# screens that act together (row 2.951): the groups, on the account's row, in the same shape; screens_together.py.
@app.get("/api/me/screens-together")
def get_screens_together(user: str = Depends(current_user)):
    got = store.get_state(user, ACCOUNT_SCOPE, screens_together.GROUPS_ROW)
    return {"data": screens_together.groups_view(got.get("data")), "version": got.get("version", 0)}


@app.put("/api/me/screens-together")
def put_screens_together(body: StatePut, request: Request, user: str = Depends(current_user)):
    named_or_same_login(request)
    try:
        row = screens_together.clean_groups(body.data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    status, result = store.put_state(user, ACCOUNT_SCOPE, screens_together.GROUPS_ROW, row, body.base_version)
    if status == "conflict":
        return JSONResponse(status_code=409, content={"error": "version_conflict", **result})
    _push.publish(user, request.url.path)
    return result


@app.patch("/api/me/screens-together")
def patch_screens_together(body: LastChanges, request: Request, user: str = Depends(current_user)):
    return _last_changes(body, lambda: get_screens_together(user), lambda b: put_screens_together(b, request, user))


@app.get("/api/me/screens-on")
def screens_on(user: str = Depends(current_user)):
    """This account's own screens that are on now, by the name each device was given: who a group can be made with."""
    return {"screens": _screen_targets.listing(_own_screens(user))}


@app.patch("/api/me/notify-groups")
def patch_notify_groups(body: LastChanges, request: Request, user: str = Depends(current_user)):
    return _last_changes(body, lambda: get_notify_groups(user), lambda b: put_notify_groups(b, request, user))


# notices to a phone or tablet while Nimrod is not open (push step 2, 2026-12-11; Mike: "yes to pywebpush"). The device's
# push address lives in the account's row; a letter in a person's `notify` mailbox is sent on to the devices that asked
# for that person (append_person_event). Every rule and argument: webpush.py.
class WebPushSub(BaseModel):
    subscription: dict
    personId: str
    label: str = ""


class WebPushEndpoint(BaseModel):
    endpoint: str
    words: bool | None = None


def _webpush_change(user: str, change) -> dict:
    """Read the account's row, apply `change`, write it; one retry on a write that raced another. -> the new row."""
    for _ in range(2):
        cur = store.get_state(user, ACCOUNT_SCOPE, webpush.SUBS_ROW)
        row = change(cur.get("data"))
        status, _result = store.put_state(user, ACCOUNT_SCOPE, webpush.SUBS_ROW, row, cur.get("version", 0))
        if status != "conflict":
            return row
    raise HTTPException(status_code=409, detail="changed at the same moment somewhere else; try again")


@app.get("/api/me/webpush")
def get_webpush(endpoint: str = "", user: str = Depends(current_user)):
    """The site's public key (null: sending is not on here) and the account's devices, with `mine` for this one."""
    k = webpush.keys()
    on = bool(k) and webpush.library()
    got = store.get_state(user, ACCOUNT_SCOPE, webpush.SUBS_ROW)
    return {"key": k[0] if on else None, "devices": webpush.view(got.get("data"), endpoint or None)}


@app.post("/api/me/webpush/subscribe")
def webpush_subscribe(body: WebPushSub, user: str = Depends(current_user)):
    try:
        sub = webpush.clean_subscription(body.subscription)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    _check(body.personId, ID_RE, "person id")
    owned_person(user, body.personId)
    try:
        row = _webpush_change(user, lambda d: webpush.add(d, sub, body.personId, body.label))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {"ok": True, "devices": webpush.view(row, sub["endpoint"])}


@app.post("/api/me/webpush/unsubscribe")
def webpush_unsubscribe(body: WebPushEndpoint, user: str = Depends(current_user)):
    row = _webpush_change(user, lambda d: webpush.remove(d, body.endpoint))
    return {"ok": True, "devices": webpush.view(row)}


@app.post("/api/me/webpush/words")
def webpush_words(body: WebPushEndpoint, user: str = Depends(current_user)):
    """This device shows a notice's words on the lock screen (True) or only that one came (False, the default)."""
    row = _webpush_change(user, lambda d: webpush.set_words(d, body.endpoint, bool(body.words)))
    return {"ok": True, "devices": webpush.view(row, body.endpoint)}


@app.post("/api/me/webpush/test")
def webpush_test(body: WebPushEndpoint, user: str = Depends(current_user)):
    got = store.get_state(user, ACCOUNT_SCOPE, webpush.SUBS_ROW)
    mine = [r for r in webpush.rows_of(got.get("data")) if r["endpoint"] == body.endpoint]
    if not mine:
        raise HTTPException(status_code=404, detail="this device is not getting notices")
    r = webpush.send(mine[0], webpush.test_payload())
    if r == "gone":
        _webpush_change(user, lambda d: webpush.remove(d, body.endpoint))
    return {"ok": r == "ok", "result": r}


def _webpush_letter(user: str, person_id: str, kind: str, data) -> None:
    """After a letter lands in a person's mailbox: on to each device that asked for their notices. Never raises."""
    try:
        got = store.get_state(user, ACCOUNT_SCOPE, webpush.SUBS_ROW)
        gone = []
        for sub in webpush.for_person(got.get("data"), person_id):
            if webpush.send(sub, webpush.payload_for(kind, data, bool(sub.get("words")))) == "gone":
                gone.append(sub["endpoint"])
        for ep in gone:   # the device let it go (410): forgotten, as the standard asks
            _webpush_change(user, lambda d, ep=ep: webpush.remove(d, ep))
    except Exception as e:
        log.warning("webpush: after a letter: %s", type(e).__name__)


# the account's speech checker (2026-12-10, Mike: one computer checks what every screen hears, set once): the account's
# own row, read by every screen on the login, changed only by a person (a screen in a room may not change where a room's
# sound is sent: _screen_may_change, the line renaming a screen already draws). The rules: speech_checker.py.
SPEECH_CHECKER_REFUSAL = "Change the speech checker from your own phone or computer, signed in - not from a screen in a room."


@app.get("/api/me/speech-checker")
def get_speech_checker(user: str = Depends(current_user)):
    got = store.get_state(user, ACCOUNT_SCOPE, speech_checker.CHECKER_ROW)
    return {"data": speech_checker.checker_view(got.get("data")), "version": got.get("version", 0)}


@app.put("/api/me/speech-checker")
def put_speech_checker(body: StatePut, request: Request, user: str = Depends(current_user)):
    named_or_same_login(request)
    if not _screen_may_change(request, user):
        raise HTTPException(status_code=403, detail=SPEECH_CHECKER_REFUSAL)
    try:
        row = speech_checker.clean_checker(body.data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    status, result = store.put_state(user, ACCOUNT_SCOPE, speech_checker.CHECKER_ROW, row, body.base_version)
    if status == "conflict":
        return JSONResponse(status_code=409, content={"error": "version_conflict", **result})
    _push.publish(user, request.url.path)
    return result


@app.patch("/api/me/speech-checker")
def patch_speech_checker(body: LastChanges, request: Request, user: str = Depends(current_user)):
    if not _screen_may_change(request, user):
        raise HTTPException(status_code=403, detail=SPEECH_CHECKER_REFUSAL)
    return _last_changes(body, lambda: get_speech_checker(user), lambda b: put_speech_checker(b, request, user))


# the account's own theme (row 2.781): what everybody on the login sees until they choose another. Any screen on the login may
# change it; account_look.py says why. The rules: there too.
# "Reload all when idle" (client: screen_idle.js). One moment for the whole login; `ago`, so no device's own clock matters. Any screen on
# the login may ask, as with the theme: each one still waits until nobody is using it, and asking again only moves the moment.
RELOAD_ROW = "reload-all"


class ScreenHere(BaseModel):
    id: str = ""          # a browser's own id, made on it; a screen added with a code is known by its key instead
    name: str = ""
    version: str = ""
    waiting: bool = False
    wait: str = ""        # what for: screen_updates.WAITS


class ReloadNow(BaseModel):
    id: str = ""          # as the list names it: `k:` or `b:` and the rest


class ReloadTurn(BaseModel):
    id: str = ""
    night: bool = False


class ReloadAuto(BaseModel):
    auto: str = ""
    hour: int = screen_updates.HOUR_DEFAULT


def _reload_row(user: str) -> dict:
    return store.get_state(user, ACCOUNT_SCOPE, RELOAD_ROW)


def _reload_change(user: str, change):
    """`change(row) -> (row, answer)`, saved. Read again when somebody else saved in between."""
    for _ in range(6):      # a household's screens hearing one press together; six is past any seen
        got = _reload_row(user)
        row, answer = change(got.get("data") or {})
        status, _result = store.put_state(user, ACCOUNT_SCOPE, RELOAD_ROW, row, got.get("version", 0))
        if status != "conflict":
            return answer
    raise HTTPException(status_code=503, detail="busy, ask again")


def _paired_screens(user: str, key: str | None = None) -> list[dict]:
    # Not the controllers: they have a program of their own (`firmware`), and no page to reload.
    return [r for r in store.list_device_keys(user, key) if not r["firmware"]]


def _which_screen(request: Request, user: str, given: str) -> tuple[str, str, bool]:
    """(id, name or "", added with a code). A screen's own key says who it is; what it sends is not asked."""
    if via_device_key(request):
        for r in _paired_screens(user, request.headers.get("X-Device-Key")):
            if r["this"]:
                return f"k:{r['id']}", r["label"], True
    sid = f"b:{given}"
    if not screen_updates.ID_RE.match(sid):
        raise HTTPException(status_code=400, detail="invalid screen id")
    return sid, "", False


# When each dashboard last asked, in memory: {(login, screen id): time}. screen_updates.py ("WHO WENT QUIET") says why it is not saved.
_reload_seen: dict[tuple[str, str], float] = {}
_reload_seen_since = time.time()
RELOAD_SEEN_MAX = 20000     # a few megabytes at most; past it the longest unheard half goes


def _reload_heard(user: str, sid: str) -> None:
    _reload_seen[(user, sid)] = time.time()
    if len(_reload_seen) > RELOAD_SEEN_MAX:
        for k in sorted(list(_reload_seen), key=lambda k: _reload_seen.get(k, 0.0))[:RELOAD_SEEN_MAX // 2]:
            _reload_seen.pop(k, None)


@app.get("/api/me/reload")
def get_reload_all(request: Request, id: str = "", user: str = Depends(current_user)):
    sid = ""
    if id:                  # a dashboard that says which one it is; one from before 2027-01-01 does not
        sid = _which_screen(request, user, id)[0]
        _reload_heard(user, sid)
    return screen_updates.view(_reload_row(user).get("data"), time.time(), sid)


_reload_others_limit = notes.RateLimit(limit=screen_updates.OTHERS_LIMIT, window=screen_updates.OTHERS_WINDOW_S)


def _reload_people(user: str) -> list[dict]:
    """Everybody connected: [{link, other, name, mine: my screens hear their press, theirs: theirs hear mine}]."""
    out = []
    for link in store.list_links(user):
        other, pairs = link["other"], store.cap_pairs(link["id"], screen_updates.CAP)
        out.append({"link": link["id"], "other": other, "name": _inviter_name(other) or "Somebody you are connected with",
                    "mine": (user, other) in pairs, "theirs": (other, user) in pairs})
    return out


def _reload_listing(login: str, row, now: float) -> list[dict]:
    seen = {k[1]: at for k, at in list(_reload_seen.items()) if k[0] == login}
    return screen_updates.listing(row, _paired_screens(login), SITE_VERSION, now, seen, _reload_seen_since)


@app.get("/api/me/reload/screens")
def get_reload_screens(request: Request, user: str = Depends(current_user)):
    row, now = _reload_row(user).get("data"), time.time()
    out = {**screen_updates.view(row, now), "can_change": _screen_may_change(request, user), "screens": _reload_listing(user, row, now)}
    if not via_device_key(request):      # who somebody is connected with is not for a screen in a room
        people = _reload_people(user)
        out["people"] = [{"link": p["link"], "name": p["name"], "on": p["mine"]} for p in people]
        out["others"] = [{"name": p["name"], "screens": [{k: v for k, v in s.items() if k != "id"}
                                                            for s in _reload_listing(p["other"], _reload_row(p["other"]).get("data"), now)]}
                         for p in people if p["theirs"]]
    return out


class ReloadLet(BaseModel):
    link: str = ""
    on: bool = False


@app.put("/api/me/reload/let")
def put_reload_let(body: ReloadLet, request: Request, user: str = Depends(current_user)):
    """May this one connected login's "Reload all" reach MY screens. Mine to say, and not from a screen in a room."""
    named_or_same_login(request)
    _signed_in_only(request, user)
    p = next((p for p in _reload_people(user) if p["link"] == body.link), None)
    mine = store.shared_people(p["link"], user, p["other"]) if p else []
    if not mine:
        raise HTTPException(status_code=404, detail="nobody connected like that")
    for person in mine:
        store.set_link_switch(p["link"], person, screen_updates.CAP, p["other"], body.on)
    return {"ok": True, "on": body.on}


@app.post("/api/me/reload")
def post_reload_all(request: Request, user: str = Depends(current_user)):
    named_or_same_login(request)
    now = time.time()

    def press(login):
        # A press starts the turns afresh: somebody is there now, whatever last night left behind.
        got = _reload_change(login, lambda row: ({**screen_updates.clean(row), "at": now, "turn": None}, screen_updates.view({**row, "at": now}, now)))
        _push.publish(login, "/api/me/reload")
        return got
    out = press(user)
    for p in _reload_people(user):
        if p["theirs"] and _reload_others_limit.hit(f"{user}|{p['other']}"):
            try:
                press(p["other"])
            except HTTPException as e:      # their row was busy: this login's own screens were asked all the same
                print(f"reload all: another login was not asked ({e.status_code})")
    return out


@app.post("/api/me/reload/here")
def post_screen_here(body: ScreenHere, request: Request, user: str = Depends(current_user)):
    """A dashboard opened, or heard the press and is in use. It answers what `GET` does and whether it was added with a code."""
    named_or_same_login(request)
    sid, label, paired = _which_screen(request, user, body.id)
    name = label or (body.name if NAME_RE.match(body.name or "") else "A browser")
    now = time.time()

    def change(row):
        row = screen_updates.here(row, sid, name, paired, body.version, body.waiting, now, body.wait)
        return row, {**screen_updates.view(row, now), "paired": paired}
    return _reload_change(user, change)


@app.post("/api/me/reload/now")
def post_reload_now(body: ReloadNow, request: Request, user: str = Depends(current_user)):
    """"Reload now" on one screen: whatever it plays stops. It still waits for somebody using it. A person's, not a room screen's."""
    named_or_same_login(request)
    _signed_in_only(request, user)
    if not _reload_change(user, lambda row: screen_updates.ask_now(row, body.id, time.time())):
        raise HTTPException(status_code=404, detail="no such screen")
    _push.publish(user, "/api/me/reload")
    return {"ok": True}


@app.post("/api/me/reload/turn")
def post_reload_turn(body: ReloadTurn, request: Request, user: str = Depends(current_user)):
    named_or_same_login(request)
    sid, _label, _paired = _which_screen(request, user, body.id)
    return {"go": _reload_change(user, lambda row: screen_updates.take_turn(row, sid, body.night, time.time()))}


@app.put("/api/me/reload/auto")
def put_reload_auto(body: ReloadAuto, request: Request, user: str = Depends(current_user)):
    """Which screens update by themselves, and from what hour. The account's, so a person's own device, not a screen in a room."""
    named_or_same_login(request)
    _signed_in_only(request, user)
    if body.auto not in screen_updates.AUTO or not 0 <= body.hour <= 23:
        raise HTTPException(status_code=400, detail="invalid choice")
    now = time.time()
    change = {"auto": body.auto, "hour": body.hour}
    return _reload_change(user, lambda row: ({**screen_updates.clean(row), **change}, screen_updates.view({**row, **change}, now)))


# ONE PRESS OF A SCENE, SEVERAL SCREENS (scene_start.py says what may cross and why). Any screen on the login may start one, as with "Reload
# all"; letting somebody else's scenes reach this login's screens needs a person signed in.
class SceneStart(BaseModel):
    person_id: str = ""
    scene_id: str = ""
    from_id: str = ""     # the browser it was pressed in: that screen is not "in use" because of this press
    only: str = ""        # one screen again, as the page names it: "Change it anyway"


class SceneDid(BaseModel):
    id: str = ""
    n: str = ""
    did: str = ""
    music: str = ""
    lights_ok: int = -1
    lights_of: int = 0


class SceneName(BaseModel):
    id: str = ""
    name: str = ""


class SceneLet(BaseModel):
    link: str = ""
    on: bool = False


_scene_others_limit = notes.RateLimit(limit=scene_start.OTHERS_LIMIT, window=scene_start.OTHERS_WINDOW_S)
SCENE_NOW = "/api/me/scene-start"


def _scene_row(user: str):
    return store.get_state(user, ACCOUNT_SCOPE, scene_start.ROW).get("data") or {}


def _scene_change(user: str, change) -> dict:
    for _ in range(6):      # as _reload_change: a household's screens answering one press together
        got = store.get_state(user, ACCOUNT_SCOPE, scene_start.ROW)
        row = change(got.get("data") or {})
        status, _result = store.put_state(user, ACCOUNT_SCOPE, scene_start.ROW, row, got.get("version", 0))
        if status != "conflict":
            return row
    raise HTTPException(status_code=503, detail="busy, ask again")


def _scene_people(user: str) -> list[dict]:
    """Everybody connected: `mine`, their scenes may change my screens; `theirs`, mine may change theirs."""
    out = []
    for link in store.list_links(user):
        other, pairs = link["other"], store.cap_pairs(link["id"], scene_start.CAP)
        out.append({"link": link["id"], "other": other, "name": _inviter_name(other) or "Somebody you are connected with",
                    "mine": (user, other) in pairs, "theirs": (other, user) in pairs})
    return out


def _scene_screens(login: str) -> list[dict]:
    names = scene_start.clean(_scene_row(login))["names"]
    return [{"id": s["id"], "name": names.get(s["id"]) or s["name"], "quiet": s["quiet"] is not None, "paired": s["paired"]}
            for s in _reload_listing(login, _reload_row(login).get("data"), time.time())]


@app.get(SCENE_NOW + "/screens")
def get_scene_screens(request: Request, user: str = Depends(current_user)):
    """What a scene can be made of: the screens, the dashboards, and who else's. Another login's only with their yes."""
    out = {"screens": _scene_screens(user), "dashboards": [{"id": d["id"], "name": d["name"], "person_id": d["person_id"]} for d in _dashboards.listed(user, None)],
           "others": [], "people": [], "can_change": _screen_may_change(request, user)}
    if not via_device_key(request):      # who somebody is connected with is not for a screen in a room
        people = _scene_people(user)
        out["people"] = [{"link": p["link"], "name": p["name"], "on": p["mine"]} for p in people]
        out["others"] = [{"link": p["link"], "name": p["name"], "screens": _scene_screens(p["other"]),
                          "dashboards": [{"id": d["id"], "name": d["name"]} for d in store.list_profiles(p["other"])]} for p in people if p["theirs"]]
    return out


@app.put(SCENE_NOW + "/let")
def put_scene_let(body: SceneLet, request: Request, user: str = Depends(current_user)):
    """May this one connected login's scenes change MY screens. Mine to say, and not from a screen in a room."""
    named_or_same_login(request)
    _signed_in_only(request, user)
    p = next((p for p in _scene_people(user) if p["link"] == body.link), None)
    mine = store.shared_people(p["link"], user, p["other"]) if p else []
    if not mine:
        raise HTTPException(status_code=404, detail="nobody connected like that")
    for person in mine:
        store.set_link_switch(p["link"], person, scene_start.CAP, p["other"], body.on)
    return {"ok": True, "on": body.on}


@app.put(SCENE_NOW + "/name")
def put_scene_name(body: SceneName, request: Request, user: str = Depends(current_user)):
    """What to call a browser that only signed in. One added with a code is named on Devices."""
    named_or_same_login(request)
    _signed_in_only(request, user)
    known = {s["id"] for s in _scene_screens(user) if not s["paired"]}
    if body.id not in known:
        raise HTTPException(status_code=404, detail="no such browser")
    _scene_change(user, lambda row: scene_start.call_it(row, body.id, body.name, known))
    return {"ok": True}


@app.post(SCENE_NOW)
def post_scene_start(body: SceneStart, request: Request, user: str = Depends(current_user)):
    """Start a saved scene. It is read from the person's own row, so what is asked of a screen is what was saved."""
    named_or_same_login(request)
    _check(body.person_id, ID_RE, "person id")
    _check(body.scene_id, ID_RE, "scene id")
    rows = (get_person_state(body.person_id, "scenes", request, user).get("data") or {}).get("list")
    scene = next((s for s in rows if isinstance(s, dict) and s.get("id") == body.scene_id), None) if isinstance(rows, list) else None
    if not scene:
        raise HTTPException(status_code=404, detail="no such scene")
    screens, lights = scene_start.parts(scene)
    if body.only:
        screens, lights = [{**s, "anyway": not s["link"]} for s in screens if f"{s['link']}/{s['screen']}" == body.only], []
    if not screens and not lights:
        raise HTTPException(status_code=409, detail="This scene has no screens or lights yet.")
    own = _which_screen(request, user, body.from_id)[0] if via_device_key(request) or body.from_id else ""
    n, now, name = secrets.token_hex(6), time.time(), scene_start._words(scene.get("name"), 40)
    people = {p["link"]: p for p in _scene_people(user) if p["theirs"]} if any(s["link"] for s in screens) else {}
    to, refused = {}, []
    for link in {s["link"]: None for s in screens}:
        login = user if not link else (people.get(link) or {}).get("other")
        asked = [s for s in screens if s["link"] == link]
        known = {s["id"]: s["name"] for s in _scene_screens(login)} if login else {}
        boards = {d["id"] for d in (_dashboards.listed(user, None) if not link else store.list_profiles(login))} if login else set()
        good = []
        for s in asked:
            why = ("not allowed" if not login else "gone" if s["screen"] not in known else
                   "no dashboard" if (s["dash"] and s["dash"] not in boards) or (link and not s["dash"]) else "")
            if why:
                refused.append({"key": f"{link}/{s['screen']}", "name": known.get(s["screen"]) or s["name"], "why": why})
            else:
                good.append(s)
        if link and good and not _scene_others_limit.hit(f"{user}|{login}"):
            refused += [{"key": f"{link}/{s['screen']}", "name": known[s["screen"]], "why": "too often"} for s in good]
            good = []
        if good:
            to[link] = {"login": login, "names": {s["screen"]: known[s["screen"]] for s in good}}
            if link:
                _scene_change(login, lambda row, good=good: scene_start.ask(row, n, name, good, [], now))
                _push.publish(login, SCENE_NOW)
    mine = [s for s in screens if not s["link"] and s["screen"] in (to.get("") or {}).get("names", {})]
    _scene_change(user, lambda row: {**scene_start.ask(row, n, name, mine, lights, now, own), "sent": {"n": n, "at": now, "to": to}})
    _push.publish(user, SCENE_NOW)
    return {"n": n, "asked": sum(len(t["names"]) for t in to.values()), "refused": refused, "lights": len(lights)}


@app.get(SCENE_NOW)
def get_scene_now(request: Request, id: str = "", user: str = Depends(current_user)):
    return scene_start.view(_scene_row(user), _which_screen(request, user, id)[0], time.time())


@app.post(SCENE_NOW + "/did")
def post_scene_did(body: SceneDid, request: Request, user: str = Depends(current_user)):
    named_or_same_login(request)
    sid = _which_screen(request, user, body.id)[0]
    _scene_change(user, lambda row: scene_start.lit(row, body.n, body.lights_ok, body.lights_of) if body.lights_ok >= 0
                  else scene_start.answer(row, sid, body.n, body.did, body.music))
    return {"ok": True}


@app.get(SCENE_NOW + "/result")
def get_scene_result(n: str, user: str = Depends(current_user)):
    """How the last press went, screen by screen. Only this login's own last press, and another login's part only while its yes stands."""
    row = scene_start.clean(_scene_row(user))
    sent = row["sent"]
    if not sent or sent.get("n") != n:
        raise HTTPException(status_code=404, detail="no such press")
    people = {p["link"]: p for p in _scene_people(user) if p["theirs"]} if any(sent["to"]) else {}
    out = []
    for link, t in sent["to"].items():
        if link and (people.get(link) or {}).get("other") != t["login"]:
            continue
        for s in scene_start.result(row if not link else _scene_row(t["login"]), n, t["names"], not link):
            out.append({"key": f"{link}/{s.pop('id')}", **s, **({"who": people[link]["name"]} if link else {})})
    lights = row["lights"]
    return {"screens": out, "lights": {"did": lights.get("did"), "of": len(lights["items"])} if lights and lights["n"] == n else None}


@app.get("/api/me/look")
def get_account_look(user: str = Depends(current_user)):
    got = store.get_state(user, ACCOUNT_SCOPE, account_look.LOOK_ROW)
    return {"data": account_look.look_view(got.get("data")), "version": got.get("version", 0)}


@app.put("/api/me/look")
def put_account_look(body: StatePut, request: Request, user: str = Depends(current_user)):
    named_or_same_login(request)
    try:
        row = account_look.clean_look(body.data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    status, result = store.put_state(user, ACCOUNT_SCOPE, account_look.LOOK_ROW, row, body.base_version)
    if status == "conflict":
        return JSONResponse(status_code=409, content={"error": "version_conflict", **result})
    _push.publish(user, request.url.path)
    return result


@app.patch("/api/me/look")
def patch_account_look(body: LastChanges, request: Request, user: str = Depends(current_user)):
    return _last_changes(body, lambda: get_account_look(user), lambda b: put_account_look(b, request, user))


# (row 2.878) what somebody saved as a module in the Module Maker, for every dashboard on the login. Why the login's, and why a
# screen only reads it: made_modules.py. The signed-in login's own row and no other: neither route takes an id.
@app.get("/api/me/made")
def get_made_modules(user: str = Depends(current_user)):
    return store.get_state(user, ACCOUNT_SCOPE, made_modules.MADE_ROW)


@app.put("/api/me/made")
def put_made_modules(body: StatePut, request: Request, user: str = Depends(current_user)):
    named_or_same_login(request)
    _signed_in_only(request, user)
    try:
        row = made_modules.clean_made(body.data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    _storage_line_state(made_modules.MADE_ROW, row)
    adding = _state_growth(user, ACCOUNT_SCOPE, made_modules.MADE_ROW, row)
    _room_for(user, adding, "saved modules")
    status, result = store.put_state(user, ACCOUNT_SCOPE, made_modules.MADE_ROW, row, body.base_version)
    if status == "conflict":
        return JSONResponse(status_code=409, content={"error": "version_conflict", **result})
    _usage.added(user, adding)
    _push.publish(user, request.url.path)
    return result


@app.patch("/api/me/made")
def patch_made_modules(body: LastChanges, request: Request, user: str = Depends(current_user)):
    _signed_in_only(request, user)
    return _last_changes(body, lambda: get_made_modules(user), lambda b: put_made_modules(b, request, user))


def _others_built(user: str) -> dict:
    """{ show, kid, grown_ups }: may this login see what other people built, is it a kid's, and the logins that set it up."""
    me = store.person_row(store.ensure_default_person(user)) or {}
    cards = [r for r in store.holders_of(me.get("home_id") or me.get("id")) if r["made_by"] == "claim" and r["source_id"] == me.get("id") and r["account_id"] != user]
    marked = lambda account, person: (store.get_state(account, person_scope(person), "input-bindings").get("data") or {}).get("kid") is True  # noqa: E731
    kid = marked(user, me.get("id")) or any(marked(r["account_id"], r["id"]) for r in cards)
    grown_ups = sorted({r["account_id"] for r in cards})
    return {"show": made_modules.may_show(store.get_state(user, ACCOUNT_SCOPE, made_modules.OTHERS_ROW).get("data"), kid, grown_ups), "kid": kid, "grown_ups": grown_ups}


def _set_others_built(login: str, row: dict) -> None:
    was = store.get_state(login, ACCOUNT_SCOPE, made_modules.OTHERS_ROW)
    status, _ = store.put_state(login, ACCOUNT_SCOPE, made_modules.OTHERS_ROW, row, was.get("version", 0))
    if status == "conflict":
        raise HTTPException(status_code=409, detail="It was changed somewhere else just now. Try again.")


# On a dashboard somebody shares with this login: the one that panel shows, and no other of theirs (made_modules.py `shown`).
@app.get("/api/profiles/{pid}/modules/{mid}/made")
def get_shown_module(pid: str, mid: str, user: str = Depends(current_user)):
    _check(pid, ID_RE, "profile id")
    _check(mid, ID_RE, "module id")
    sc = _screen(user, pid)
    if sc.type_of(mid) != "made":
        raise HTTPException(status_code=404, detail="no such panel")
    if not sc.mine and not _dashboards.built_on(store.get_link(user, sc.account), sc.profile["person_id"], user):
        raise HTTPException(status_code=409, detail="What they built is not shared with you.")
    if not sc.mine and not _others_built(user)["show"]:
        raise HTTPException(status_code=403, detail="Things other people built are turned off on this login.")
    got = made_modules.shown(store.get_state(sc.account, pid, mid).get("data"), store.get_state(sc.account, ACCOUNT_SCOPE, made_modules.MADE_ROW).get("data"),
                             store.get_state(sc.account, pid, "module_maker").get("data"))
    if got is None:
        raise HTTPException(status_code=404, detail="nothing chosen")
    return {**got, "by": (store.person_row(sc.profile.get("person_id")) or {}).get("name") or ""}


class OthersBuilt(BaseModel):
    show: bool


@app.get("/api/me/others-built")
def get_others_built(user: str = Depends(current_user)):
    """`ask`: on a kid's login, the names of the grown-ups who can turn it on."""
    got = _others_built(user)
    return {"show": got["show"], "kid": got["kid"], "ask": [n for n in map(_inviter_name, got["grown_ups"]) if n] if got["kid"] else []}


@app.put("/api/me/others-built")
def put_others_built(body: OthersBuilt, request: Request, user: str = Depends(current_user)):
    named_or_same_login(request)
    _signed_in_only(request, user)
    if body.show and _others_built(user)["kid"]:
        raise HTTPException(status_code=403, detail="On a kid's login, only the grown-up who set it up can turn this on.")
    _set_others_built(user, {"show": body.show})
    return {"show": body.show}


@app.put("/api/people/{person_id}/others-built")
def put_their_others_built(person_id: str, body: OthersBuilt, request: Request, user: str = Depends(current_user)):
    """The same for a kid whose login I set up, from my card for them. For a login that is no kid's, it is their own to choose."""
    named_or_same_login(request)
    _signed_in_only(request, user)
    row, other, _link = _linked_row(user, person_id)
    theirs = _others_built(other)
    if row.get("made_by") != "claim" or user not in theirs["grown_ups"]:
        raise HTTPException(status_code=404, detail="nothing shared here")
    if not theirs["kid"]:
        raise HTTPException(status_code=409, detail="That is theirs to choose, on their own login.")
    _set_others_built(other, {"show": body.show, "by": user})
    return {"show": body.show}


@app.get("/api/people/{person_id}/notes/screens")
def note_screens(person_id: str, user: str = Depends(current_user)):
    """Which of this person's screens a note can be left on - names and ids only."""
    owner = _note_gate(user, person_id)
    out = []
    for p in store.list_profiles(owner, person_id):
        full = store.get_profile(owner, p["id"]) or {}
        out.append({"id": p["id"], "name": p["name"],
                    "has_note": any(m.get("type") == "note" for m in full.get("modules", []))})
    return {"screens": out}


@app.get("/api/people/{person_id}/notes/history")
def note_history(person_id: str, before: int | None = None, limit: int = notes.HISTORY_PAGE,
                 user: str = Depends(current_user)):
    """"See older messages": every note left on this person's screens, newest first, a page at a time
    (notes.history_entry says what is listed). THE PERSON'S OWN: only the login that holds them (owned_person - the
    same 404 for not yours and no such person). `next` is the `before` that brings the page after this one."""
    _check(person_id, ID_RE, "person id")
    owned_person(user, person_id)
    names = {s["id"]: s["name"] for s in store.list_profiles(user, person_id)}
    want = max(1, min(int(limit), notes.HISTORY_MAX))
    out: list[dict] = []
    cursor = before
    while len(out) <= want:
        chunk = store.events_before(user, list(names), notes.NOTE_STREAMS, notes.NOTE_KIND, before=cursor, limit=100)
        for e in chunk:
            cursor = e["id"]
            h = notes.history_entry(e, names.get(e["profile_id"], ""))
            if h:
                out.append(h)
                if len(out) > want:
                    break
        if len(chunk) < 100:
            break
    more = len(out) > want
    out = out[:want]
    return {"messages": out, "more": more, "next": out[-1]["id"] if more and out else None}


@app.get("/api/people/{person_id}/notes/{pid}/{stream}")
def list_person_notes(person_id: str, pid: str, stream: str, limit: int = 50,
                      user: str = Depends(current_user)):
    """The note and its history, as the screen shows them - no account ids."""
    owner = _note_gate(user, person_id)
    _note_screen(owner, person_id, pid, stream)
    got = store.list_events(owner, pid, stream, max(1, min(limit, 200)))
    return {"events": [notes.visible_row(e) for e in got["events"] if e.get("kind") == notes.NOTE_KIND],
            "total": got["total"]}


@app.post("/api/people/{person_id}/notes/{pid}/{stream}")
def leave_person_note(person_id: str, pid: str, stream: str, body: EventPost, request: Request,
                      user: str = Depends(current_user)):
    """Append one note. The author is stamped HERE, from the signed-in account."""
    owner = _note_gate(user, person_id)
    _note_screen(owner, person_id, pid, stream)
    if body.kind != notes.NOTE_KIND:
        raise HTTPException(status_code=400, detail="only a note can be left here")
    try:
        data = notes.build_row(body.data, display_name=_display_name(user))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    # quota.py rule 2: a note left on somebody's screen counts against whoever LEFT it, so it is THEIR room that is
    # asked - never the person it is for.
    adding = _event_size(owner, pid, stream, notes.NOTE_KIND, data, user, "human")
    _room_for(user, adding, "note")
    if not _note_limit.hit(f"{user}|{person_id}"):
        raise HTTPException(status_code=429, detail="that is a lot of notes - try again in a few minutes")
    row = store.append_event(owner, pid, stream, notes.NOTE_KIND, data,
                             principal_id=user, principal_type="human")
    _usage.added(user, adding)
    # The screen listens on its OWN url for this stream; tell it, so the note changes at once.
    _push.publish(owner, f"/api/profiles/{pid}/events/{stream}")
    _push.publish(user, request.url.path)
    return notes.visible_row(row)


# ------------------------------------------------------------ TWO PEOPLE: A GAME IN TURNS, AND A CONVERSATION (row 2.717)
# Mike, 2026-12-22: Word Hands with somebody in another house, each taking their turn when they like, and little messages
# beside it. The rules are turn_games.py and chats.py, tested alone; the storage is db.py. Both are between two PEOPLE:
# `person_id` is always one of the caller's own (owned_person: the same 404 as no such person), and the other is
# somebody on their page - on the same login, or through a live connection (links.py).
_chat_limit = notes.RateLimit(limit=chats.LIMIT, window=chats.WINDOW_S)
# A game being LOOKED AT on some screen: its owner needs no "your turn" notice. In memory, like the rate limits: after a
# restart one notice too many is the worst of it. WATCH_S is three of the panel's slowest reads (turn_client.js POLL_SLOW_MS,
# 60 s), so one lost request does not start the notices while somebody sits in front of the game.
_turn_watch: dict[tuple[str, str], float] = {}
TURN_WATCH_S = 180.0
# Clearing out what has waited too long (turn_games.KEEP_DAYS) happens when somebody asks for a game or a conversation, at
# most this often: an hour late is nothing beside 30 days, and the screens ask every few seconds. Nothing past its time is
# SHOWN meanwhile (`_waits_since` is in the reads too).
TIDY_S = 3600.0
_tidied = [float("-inf")]


def _waits_since() -> str:
    since = _iso_in_days(-turn_games.KEEP_DAYS)
    if time.monotonic() - _tidied[0] >= TIDY_S:
        _tidied[0] = time.monotonic()
        store.drop_waited(since, _iso_in_days(-chats.SAVED_DAYS))      # = team_room.SAVED_DAYS (test_turn_games.py)
    return since


def _other_side(user: str, row: dict) -> tuple[str, str, dict | None] | None:
    """(account, person, connection) that a card on `user`'s page stands for: one of their own people (no connection),
    or somebody through a live one. None for a card that reaches nobody now."""
    if row.get("source_id"):
        source = store.person_row(row["source_id"])
        if not source or source["account_id"] == user:
            return None
        link = store.get_link(user, source["account_id"])
        if not link or not links.link_is_active(link) or link["id"] != row.get("link_id"):
            return None
        # Taken over since (claims.py): this card still points at the row they left behind, which nobody reads
        # (`_moved_on` says so). Not passed along: they are not connected with this login, and that is theirs to choose.
        if source.get("home_id"):
            return None
        return source["account_id"], source["id"], link
    return None if row.get("home_id") else (user, row["id"], None)


def _two_people_me(user: str, person_id: str) -> str:
    """'' when `person_id` may play and write from this login, else why not. 404 when they are not the caller's."""
    _check(person_id, ID_RE, "person id")
    owned_person(user, person_id)
    if (store.person_row(person_id) or {}).get("home_id"):
        return "They have their own login now. They play and write from there."
    return ""


def _own_side(user: str, person_id: str) -> None:
    """The same answer as a refusal, for a route that only changes something."""
    why = _two_people_me(user, person_id)
    if why:
        raise HTTPException(status_code=409, detail=why)


def _moved_on(user: str, me: str, who: str) -> str:
    """'' or why `who` (their id, or their card on this page) is not reached: they use their own login now."""
    for r in store.people_rows(user):
        if who not in (r["id"], r.get("source_id")):
            continue
        name = claims.seen_name(r, r["home_name"], viewer_id=me, own_label=store.person_labels(user, me).get(r["id"]))
        if who == r["id"] and _other_side(user, r):       # one of ours who took over: their card reaches the new login
            return f"{name} has their own login now. Start again with them from their card." if r.get("home_id") else ""
        if (store.person_row(r.get("source_id") or "") or {}).get("home_id"):
            return f"{name} has their own login now, and would not see this. Connect with them there first."
    return ""


def _partners(user: str, me: str) -> dict[str, dict]:
    """Everybody `me` can start a game or a conversation with, by the OTHER person's own id, named as `me` sees them."""
    out: dict[str, dict] = {}
    labels = store.person_labels(user, me)
    for r in store.people_rows(user):
        side = None if r["id"] == me else _other_side(user, r)
        if not side or side[1] == me or side[1] in out:
            continue
        account, person, link = side
        out[person] = {"card": r["id"], "account": account, "link": link,
                       "name": claims.seen_name(r, r["home_name"], viewer_id=me, own_label=labels.get(r["id"]))}
    return out


def _pick_partner(partners: dict[str, dict], who: str, *, user: str, me: str) -> tuple[str, dict]:
    """The partner named by their own id or by the card on your page; why not, when they moved to their own login; the
    one 404 for anybody else."""
    for person, p in partners.items():
        if who in (person, p["card"]):
            return person, p
    why = _moved_on(user, me, who)
    if why:
        raise HTTPException(status_code=409, detail=why)
    raise HTTPException(status_code=404, detail="nobody here to play or write with")


MESSAGES_OFF = "They have messages from you turned off."
GAMES_OFF = "They have games with you turned off."


def _may_play(user: str, account: str, link: dict | None) -> bool:
    """May `user` start a game with `account`'s people? Their other switch on the connection ("Games with them")."""
    return account == user or bool(link and links.link_is_active(link) and store.link_games(link["id"], account, user))


def _reaches(user: str, account: str, link: dict | None) -> bool:
    """May `user` put words in front of `account`'s people? Their switch on the connection ("Messages from them")."""
    return account == user or bool(link and links.link_is_active(link) and store.link_messages(link["id"], account, user))


class TurnStart(BaseModel):
    with_id: str
    game: str = "word_hands"
    points: dict
    last_hand: int = turn_games.LAST_HAND


class TurnMove(BaseModel):
    version: int
    do: str
    source: str = ""
    card: int = -1
    lay: list = []


_TURN_RAND = random.SystemRandom()      # a hand nobody can work out from the one before


def _turn_path(person_id: str) -> str:
    return f"/api/people/{person_id}/turn-games"


def _turn_view(row: dict, me: str, partners: dict[str, dict]) -> dict:
    side = 0 if row["a_person"] == me else 1
    other = row["b_person"] if side == 0 else row["a_person"]
    over = None if row["ended_at"] is None else ("played" if row["ended_by"] == "" else ("me" if row["ended_by"] == me else "them"))
    return {"id": row["id"], "game": row["game"], "version": row["version"], "ended": over, "updated_at": row["updated_at"],
            "with": {"id": other, "name": (partners.get(other) or {}).get("name") or ""}, **turn_games.view(row["data"], side)}


def _turn_mine(user: str, me: str, gid: str) -> tuple[dict, int, str, dict | None]:
    """(the game, which side `me` is, the other's account, the connection), or a refusal."""
    _check(gid, ID_RE, "game id")
    row = store.turn_game(gid)
    side = 0 if row and row["a_person"] == me and row["a_account"] == user else (
        1 if row and row["b_person"] == me and row["b_account"] == user else None)
    if side is None:
        raise HTTPException(status_code=404, detail="no such game")
    other = row["b_account"] if side == 0 else row["a_account"]
    link = None if other == user else store.get_link(user, other)
    if other != user and not (link and links.link_is_active(link)):
        raise HTTPException(status_code=409, detail="You are not connected with them any more, so this game has stopped.")
    return row, side, other, link


def _mailbox(user: str, person_id: str, limit: int) -> dict:
    """The person's letters, oldest first, and "it is your turn" from each game that is waiting for them (db.py
    `turn_notice`), in one run of numbers. A game that is over, or waiting for the other one, has nothing to say."""
    got = store.list_events(user, person_scope(person_id), "notify", limit)
    since, turns = _waits_since(), []
    for g in store.turn_games_of(person_id):
        n, side = g["notice"], 0 if g["a_person"] == person_id else 1
        if (n and not g["ended_at"] and g["updated_at"] >= since and (g["a_account"], g["b_account"])[side] == user
                and n["data"].get("to") == person_id and turn_games.whose(g["data"]) == side):
            turns.append({"id": n["id"], "kind": "your-turn", "data": n["data"], "created_at": n["at"], "session_id": None,
                          "principal_id": None, "principal_type": "human", "attested_by": None, "attested_at": None,
                          "producer_version": None})
    if not turns:
        return got
    return {"events": sorted(got["events"] + turns, key=lambda e: e["id"])[-limit:], "total": got["total"] + len(turns)}


def _turn_notice_done(user: str, person_id: str, gid: str) -> None:
    """They are playing, so "it is your turn" is not news any more: seen, on every screen of theirs, as OK would do."""
    scope = person_scope(person_id)
    ids = [e["id"] for e in _mailbox(user, person_id, 50)["events"]
           if e["kind"] == "your-turn" and (e.get("data") or {}).get("gid") == gid]
    for _ in range(3):                  # another screen of theirs may be pressing OK at the same moment
        got = store.get_state(user, scope, "notifySeen")
        row = got.get("data") if isinstance(got.get("data"), dict) else {}
        had = row.get("ids") if isinstance(row.get("ids"), list) else []
        new = [i for i in ids if i > (row.get("upTo") or 0) and i not in had]
        if not new or store.put_state(user, scope, "notifySeen", {**row, "ids": sorted(had + new)}, got.get("version", 0))[0] == "ok":
            if new:
                _push.publish(user, f"/api/people/{person_id}/state/notifySeen")
            return


def _turn_told(background: BackgroundTasks, user: str, me: str, row: dict, side: int, account: str, link: dict | None,
               *, letter: bool) -> None:
    """After a move: both people's screens read the game again, and, with `letter`, the other is told it is their turn -
    unless a screen of theirs is showing the game, or they have games with this login turned off. Messages turned off do not
    stop it: whoever leaves games on wants to know it is their turn, and the notice has no words of the other one's in it."""
    other = row["b_person"] if side == 0 else row["a_person"]
    _push.publish(user, _turn_path(me))
    _push.publish(account, _turn_path(other))
    seen = _turn_watch.get((row["id"], other), 0.0)
    if not letter or (seen and time.monotonic() - seen < TURN_WATCH_S) or not _may_play(user, account, link):
        return
    # The recipient's own page says who this is; the words are notify.js TURN_KIND's.
    name = (_partners(account, other).get(me) or {}).get("name") or _inviter_name(user) or notes.SOMEONE
    data = {"from": "", "fromName": name, "to": other, "toName": "", "words": "it is your turn in " + turn_games.GAMES[row["game"]],
            "game": row["game"], "gid": row["id"]}
    store.turn_notice(row["id"], row["version"] + 1, data)        # `row` is the game before the move just kept
    _push.publish(account, f"/api/people/{other}/events/notify")
    background.add_task(_webpush_letter, account, other, "your-turn", data)


@app.get("/api/people/{person_id}/turn-games")
def list_turn_games(person_id: str, watching: str = "", user: str = Depends(current_user)):
    """This person's games in turns (each as THEY may see it: only their own hand), and who they can start one with.
    `watching`: the game open on the screen asking, so no "your turn" notice is sent about it."""
    why = _two_people_me(user, person_id)
    if why:
        return {"games": [], "people": [], "why": why}
    partners = _partners(user, person_id)
    if watching:
        _check(watching, ID_RE, "game id")
        now = time.monotonic()
        if len(_turn_watch) > 2000:     # screens that went away; bounds the memory, not the players
            for k in [k for k, t in _turn_watch.items() if now - t > TURN_WATCH_S]:
                _turn_watch.pop(k, None)
        _turn_watch[(watching, person_id)] = now
    since = _waits_since()
    rows = [r for r in store.turn_games_of(person_id)
            if r["updated_at"] >= since and (r["b_person"] if r["a_person"] == person_id else r["a_person"]) in partners]
    return {"games": [_turn_view(r, person_id, partners) for r in rows],
            "people": [{"id": k, "name": p["name"]} for k, p in partners.items()], "why": ""}


@app.post("/api/people/{person_id}/turn-games")
def start_turn_game(person_id: str, body: TurnStart, background: BackgroundTasks, user: str = Depends(current_user)):
    """Start a game with somebody on this person's page - or open the one already going between the two.

    A new one is not started with somebody who has games with this login turned off (2026-12-23). That is a switch beside
    "Messages from them", and turning messages off asks about it (Mike: "have it be a setting that whether or not they can
    start games with you"). One already going opens and carries on."""
    why = _two_people_me(user, person_id)
    if why:
        raise HTTPException(status_code=409, detail=why)
    if body.game not in turn_games.GAMES:
        raise HTTPException(status_code=400, detail="that game is not played in turns")
    partners = _partners(user, person_id)
    other, p = _pick_partner(partners, body.with_id, user=user, me=person_id)
    going = any(r["game"] == body.game and not r["ended_at"] and other in (r["a_person"], r["b_person"])
                for r in store.turn_games_of(person_id))
    if not going and not _may_play(user, p["account"], p["link"]):
        raise HTTPException(status_code=403, detail=GAMES_OFF)
    try:
        g = turn_games.new_game(points=body.points, last_hand=body.last_hand, rand=_TURN_RAND)
    except turn_games.Refused as e:
        raise HTTPException(status_code=e.status, detail=e.detail)
    made, row = store.turn_game_start(body.game, (user, person_id), (p["account"], other), g)
    if made:
        _turn_told(background, user, person_id, row, 0, p["account"], p["link"], letter=False)
    return _turn_view(row, person_id, partners)


@app.post("/api/people/{person_id}/turn-games/{gid}/move")
def move_turn_game(person_id: str, gid: str, body: TurnMove, background: BackgroundTasks, user: str = Depends(current_user)):
    """One move: take a card, or throw one (which ends the turn)."""
    _own_side(user, person_id)
    row, side, account, link = _turn_mine(user, person_id, gid)
    left = _moved_on(user, person_id, row["b_person"] if side == 0 else row["a_person"])
    if left:
        raise HTTPException(status_code=409, detail=left)
    g = row["data"]
    try:
        if row["ended_at"] or body.version != row["version"]:
            raise turn_games.Refused("The game has moved on.", 409)
        if body.do == "take":
            turn_games.take(g, side, body.source, _TURN_RAND)
        elif body.do == "throw":
            turn_games.throw(g, side, body.card, body.lay, _TURN_RAND)
        else:
            raise turn_games.Refused("Take a card, or throw one.")
    except turn_games.Refused as e:
        raise HTTPException(status_code=e.status, detail=e.detail)
    if not store.turn_game_save(gid, body.version, g, ended_by="" if g["phase"] == "over" else None, passed=body.do == "throw"):
        raise HTTPException(status_code=409, detail="The game has moved on.")
    if body.do == "take":
        _turn_notice_done(user, person_id, gid)
    _turn_told(background, user, person_id, row, side, account, link, letter=turn_games.whose(g) == 1 - side and body.do == "throw")
    return _turn_view(store.turn_game(gid), person_id, _partners(user, person_id))


@app.delete("/api/people/{person_id}/turn-games/{gid}")
def end_turn_game(person_id: str, gid: str, background: BackgroundTasks, user: str = Depends(current_user)):
    """End a game early. Either of the two may; the other sees who did."""
    _own_side(user, person_id)
    row, side, account, link = _turn_mine(user, person_id, gid)
    for _ in range(3):                  # the other may be throwing a card at the same moment
        if row["ended_at"] or store.turn_game_save(gid, row["version"], row["data"], ended_by=person_id):
            break
        row = store.turn_game(gid)
    _turn_told(background, user, person_id, row, side, account, link, letter=False)
    return _turn_view(store.turn_game(gid), person_id, _partners(user, person_id))


class ChatPost(BaseModel):
    text: str = ""
    card: dict | None = None        # a card instead of typed words (cards.py)


class ChatSeen(BaseModel):
    id: int


def _chat_seen(user: str, me: str) -> tuple[dict, int]:
    got = store.get_state(user, person_scope(me), chats.SEEN_KEY)
    d = got.get("data") if isinstance(got.get("data"), dict) else {}
    return {k: v for k, v in d.items() if isinstance(v, int)}, got.get("version", 0)


def _word_level(account: str, person_id: str) -> str:
    """Which words this person takes: their own row, the one the word games read."""
    return cards.level_of(store.get_state(account, person_scope(person_id), notes.PERSON_ROW_KEY).get("data"))


def _chats_path(person_id: str) -> str:
    return f"/api/people/{person_id}/chats"


@app.get("/api/people/{person_id}/chats")
def list_chats(person_id: str, user: str = Depends(current_user)):
    """This person's conversations, the newest first, with how many messages are new; and everybody they could write to.
    A conversation stays in the list after a connection ends, until its messages' time is up (`may` is false)."""
    why = _two_people_me(user, person_id)
    if why:
        return {"chats": [], "people": [], "why": why}
    partners = _partners(user, person_id)
    seen, _ = _chat_seen(user, person_id)
    since = _waits_since()
    out = []
    for last in store.chat_heads(person_id, since):
        wrote = last["from_person"] == person_id
        other = last["to_person"] if wrote else last["from_person"]
        p = partners.get(other)
        out.append({"id": other, "name": p["name"] if p else (last["to_name"] if wrote else last["from_name"]),
                    "last": chats.seen_view(last, person_id),
                    "new": store.chat_new(last["conv"], person_id, seen.get(last["conv"], 0), since),
                    "may": bool(p) and _reaches(user, p["account"], p["link"]),
                    "why": "" if p else _moved_on(user, person_id, other)})
    return {"chats": out, "why": "",
            "people": [{"id": k, "name": p["name"], "may": _reaches(user, p["account"], p["link"])} for k, p in partners.items()]}


def _their_theme(user: str, p: dict | None, other: str) -> str:
    """The theme of the page of somebody `user` is in a conversation with, or ''. Only when that page is open to them: the
    same answer "See their page" gives (`_visit_check`), so a conversation shows nothing the page would not."""
    if not p:
        return ""
    owner = p["account"]
    doc = store.get_state(owner, person_scope(other), page_visits.PAGE_KEY).get("data") or {}
    if owner == user:
        return page_visits.visitor_theme(doc)
    rows = set(store.rows_through(owner, user)) if page_visits.who_of(doc) == "picked" else set()
    shut = page_visits.page_refusal(doc, linked=links.linked(store.get_link(user, owner), user, owner), visitor_rows=rows)
    return "" if shut else page_visits.visitor_theme(doc)


@app.get("/api/people/{person_id}/chats/{other}")
def read_chat(person_id: str, other: str, before: int | None = None, limit: int = chats.PAGE, user: str = Depends(current_user)):
    """One conversation, oldest first within the page. `more`: ask again with `before` set to the first one's id."""
    _check(other, ID_RE, "person id")
    if _two_people_me(user, person_id):
        return {"messages": [], "more": False, "may": False}
    want = max(1, min(int(limit), chats.PAGE_MAX))
    rows = store.chat_rows(chats.conversation(person_id, other), _waits_since(), before=before, limit=want + 1)
    p = _partners(user, person_id).get(other)
    return {"messages": [chats.seen_view(r, person_id) for r in rows[:want]][::-1], "more": len(rows) > want,
            "may": bool(p) and _reaches(user, p["account"], p["link"]), "theme": _their_theme(user, p, other),
            "why": "" if p else _moved_on(user, person_id, other)}


@app.post("/api/people/{person_id}/chats/{other}")
def write_chat(person_id: str, other: str, body: ChatPost, user: str = Depends(current_user)):
    """Send one message, or a card. Who wrote it is this login's word, never the page's."""
    why = _two_people_me(user, person_id)
    if why:
        raise HTTPException(status_code=409, detail=why)
    other, p = _pick_partner(_partners(user, person_id), other, user=user, me=person_id)
    if not _reaches(user, p["account"], p["link"]):
        raise HTTPException(status_code=403, detail=MESSAGES_OFF)
    card = None
    try:
        if body.card is None:
            text = chats.clean_text(body.text)
        else:
            card = cards.clean(body.card)
            cards.check_words(card, cards.strictest(_word_level(user, person_id), _word_level(p["account"], other)))
            text = cards.words(card)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    _storage_line_content("a message", {"text": text, **({"card": card} if card else {})})
    if not _chat_limit.hit(f"{user}|{chats.conversation(person_id, other)}"):
        raise HTTPException(status_code=429, detail="That is a lot of messages in a minute. Wait a moment.")
    known_as = (_partners(p["account"], other).get(person_id) or {}).get("name") or _inviter_name(user) or notes.SOMEONE
    adding = _event_size(user, person_scope(person_id), "chat", "chat", {"text": text, "names": [known_as, p["name"]], **({"card": card} if card else {})}, user, "human")
    _room_for(user, adding, "message")
    row = store.chat_add(chats.conversation(person_id, other), (user, person_id, known_as), (p["account"], other, p["name"]), text, card=card)
    _usage.added(user, adding)
    _push.publish(user, _chats_path(person_id))
    _push.publish(p["account"], _chats_path(other))
    return chats.seen_view(row, person_id)


@app.put("/api/people/{person_id}/chats/{other}/seen")
def seen_chat(person_id: str, other: str, body: ChatSeen, user: str = Depends(current_user)):
    """Everything up to this message has been read, on every screen of theirs. Never moves back. The writer is not told."""
    _check(other, ID_RE, "person id")
    _own_side(user, person_id)
    c = chats.conversation(person_id, other)
    for _ in range(3):
        seen, version = _chat_seen(user, person_id)
        if seen.get(c, 0) >= body.id:
            break
        if not store.chat_rows(c, _waits_since(), limit=1):
            raise HTTPException(status_code=404, detail="no such conversation")
        status, _r = store.put_state(user, person_scope(person_id), chats.SEEN_KEY, {**seen, c: body.id}, version)
        if status == "ok":
            _push.publish(user, _chats_path(person_id))
            break
    return {"ok": True}


# ---- KEPT IN THE PERSON'S OWN FOLDER (chats.py "SOONER, ONCE BOTH HAVE IT"; client/message_keep.js does the writing)
class KeptIds(BaseModel):
    messages: list[int] = []
    notes: list[int] = []


def _screen_names(user: str, person_id: str) -> dict[str, str]:
    return {s["id"]: s["name"] for s in store.list_profiles(user, person_id)}


@app.get("/api/people/{person_id}/keep")
def to_keep(person_id: str, user: str = Depends(current_user)):
    """What this person's own folder does not have yet: their messages, once read, and the notes no longer showing on their
    screens. The person's own login only. `more`: there is another page once these are said to be saved."""
    _check(person_id, ID_RE, "person id")
    owned_person(user, person_id)
    seen, _ = _chat_seen(user, person_id)
    partners = _partners(user, person_id)
    rows = [r for r in store.chat_unsaved(person_id, _waits_since()) if chats.saveable(r, person_id, seen)]
    out = []
    for r in rows[:chats.WAITING_MAX]:
        wrote = r["from_person"] == person_id
        other = r["to_person"] if wrote else r["from_person"]
        name = (partners.get(other) or {}).get("name") or (r["to_name"] if wrote else r["from_name"])
        out.append({**chats.seen_view(r, person_id), "with": other, "name": name})
    screens = _screen_names(user, person_id)
    waiting = store.notes_waiting(user, list(screens), chats.WAITING_MAX)
    return {"name": (store.get_person(user, person_id) or {}).get("name") or "", "messages": out, "more": len(rows) > chats.WAITING_MAX or len(waiting) == chats.WAITING_MAX,
            "notes": [{"id": n["id"], "screen": screens[n["profile_id"]], "at": n["created_at"],
                       **{k: n["data"].get(k) or "" for k in ("text", "author", "via")}} for n in waiting]}


@app.post("/api/people/{person_id}/keep")
def kept(person_id: str, body: KeptIds, user: str = Depends(current_user)):
    """These are in a file in the person's own folder, and were read back from it."""
    _check(person_id, ID_RE, "person id")
    owned_person(user, person_id)
    seen, _ = _chat_seen(user, person_id)
    may = {r["id"] for r in store.chat_unsaved(person_id, _waits_since()) if chats.saveable(r, person_id, seen)}
    ids = [i for i in body.messages[:chats.WAITING_MAX] if i in may]
    return {"messages": store.chat_saved(person_id, ids),
            "notes": store.notes_saved(user, list(_screen_names(user, person_id)), body.notes[:chats.WAITING_MAX])}


# ------------------------------------------------------------ THE AI OFFICE, BY ACCOUNT (office_board.py, row 2.877)
# A computer says what its AIs are doing; every screen on the account may ask. What may be said and who may see it: its four rules.
OFFICE_PATH = "/api/office"
_office = office_board.Board()
# A computer looks every five seconds and sends what changed: twelve a minute at most. Thirty leaves room for a restart in between.
_office_limit = notes.RateLimit(limit=30, window=60)


def _office_row(user: str) -> dict:
    return store.get_state(user, ACCOUNT_SCOPE, office_board.ROW).get("data") or {}


def _office_change(user: str, change) -> dict:
    """Put `change(row)` on the account's row, and tell its screens. -> the row."""
    for _ in range(last_changes.TRIES):
        cur = store.get_state(user, ACCOUNT_SCOPE, office_board.ROW)
        row = {**(cur.get("data") or {}), **change(cur.get("data") or {})}
        if store.put_state(user, ACCOUNT_SCOPE, office_board.ROW, row, cur.get("version", 0))[0] == "ok":
            return row
    raise HTTPException(status_code=409, detail="That was being changed somewhere else. Try again.")


@app.post(OFFICE_PATH + "/report")
def office_report(body: dict, request: Request, user: str = Depends(current_user)):
    """A program paired with this account says what the AIs on its computer are doing. Held in memory only."""
    if not via_device_key(request):
        raise HTTPException(status_code=403, detail="This is for a computer paired with the account.")
    computer = hashlib.sha256((request.headers.get("X-Device-Key") or "").encode()).hexdigest()[:16]
    if not _office_limit.hit(f"{user}|{computer}"):
        raise HTTPException(status_code=429, detail="That is a lot of reports in a minute.")
    names = office_board.names_of(_office_row(user), user in site_owner.owners())
    try:
        report = office_board.clean(body, names)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if _office.put(user, computer, report):
        _push.publish(user, OFFICE_PATH)
    return {"ok": True, "names": names}        # whether to send the titles, from the next report on


@app.get(OFFICE_PATH)
def office_read(request: Request, person: str = "", user: str = Depends(current_user)):
    """{may, given, can_change, names, view}. `given`: may, and is not the account's first person. `person`: who the page is for. `view` is None when no computer has reported lately, and is left out
    for somebody who may not see it. A page for nobody in particular: only for the account signed in, not for a screen."""
    can = _screen_may_change(request, user)
    if person:
        _check(person, ID_RE, "person id")
        owned_person(user, person)
    row, first = _office_row(user), store.ensure_default_person(user)
    may = person in office_board.people_of(row, first) if person else can
    names = office_board.names_of(row, user in site_owner.owners())
    view = office_board.labeled(_office.view(user), office_board.labels_of(row) if names else {}) if may else None
    return {"may": may, "given": bool(may and person and person != first), "can_change": can, "names": names, **({"view": view} if may else {})}


class OfficePerson(BaseModel):
    person: str
    on: bool = True


@app.put(OFFICE_PATH + "/people")
def office_people(body: OfficePerson, request: Request, user: str = Depends(current_user)):
    """Show the office to one of the account's people, or stop. A person signed in only, never a screen."""
    named_or_same_login(request)
    _signed_in_only(request, user)
    _check(body.person, ID_RE, "person id")
    owned_person(user, body.person)
    first = store.ensure_default_person(user)
    row = _office_change(user, lambda r: {"people": office_board.with_person(office_board.people_of(r, first), body.person, body.on)})
    _push.publish(user, OFFICE_PATH)
    return {"ok": True, "may": body.person in row["people"]}


class OfficeLabel(BaseModel):
    id: str = Field(max_length=16)
    words: str = Field(default="", max_length=200)


@app.put(OFFICE_PATH + "/label")
def office_label(body: OfficeLabel, request: Request, user: str = Depends(current_user)):
    """What one AI is working on, in the owner's own words, on every screen; none: as it was. A person signed in only."""
    named_or_same_login(request)
    _signed_in_only(request, user)
    try:
        _office_change(user, lambda r: {"labels": office_board.with_label(r, body.id, body.words)})
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    _push.publish(user, OFFICE_PATH)
    return {"ok": True}


class OfficeNames(BaseModel):
    on: bool


@app.put(OFFICE_PATH + "/names")
def office_names(body: OfficeNames, request: Request, user: str = Depends(current_user)):
    """The AIs' titles on every screen that shows the office, or not. A person signed in only. Off forgets those held, at once."""
    named_or_same_login(request)
    _signed_in_only(request, user)
    _office_change(user, lambda r: {"names": body.on})
    if not body.on:
        _office.forget_names(user)
    _push.publish(user, OFFICE_PATH)
    return {"ok": True, "names": body.on}


# ------------------------------------------------------------ THE TEAM ROOM (team_room.py, row 2.731)
# Short posts between the site's owner and the AIs working on the site. Who may do what is team_room.py's four rules.
TEAM_PATH = "/api/team"
_team_limit = notes.RateLimit(limit=chats.LIMIT, window=chats.WINDOW_S)      # a conversation's own: a stuck loop, not a person


class TeamAsk(BaseModel):
    name: str = ""
    many: bool = False      # a computer, for every AI on it (team_connections.py)


class TeamPost(ChatPost):
    wake: bool = False      # the owner pressed "Send and wake Relay" (relay_bell.py)
    comment: bool = False   # from the Comment button (team_connections.py rule 3)


_bell_limit = notes.RateLimit(limit=relay_bell.LIMIT, window=relay_bell.WINDOW_S)


def _team_owner(request: Request) -> str:
    """The owner's own account, or 404: anybody else, a screen's key alone included, is told there is no such thing."""
    who = site_owner.owner_status(request, optional_user(request))[0]
    if not who:
        raise HTTPException(status_code=404, detail="Not Found")
    return who


def _team_saving(request: Request, account: str) -> bool:
    """The helper on the owner's computer, with both keys (team_room.py rule 5): it saves every post there."""
    return via_device_key(request) and optional_user(request) == account


def _team_who(request: Request) -> tuple[str, str, str, str]:
    """(account, member id, kind, name) of whoever is asking: an AI that was let in, or the owner signed in. A request
    carrying an AI's key is that AI's and never the owner's, whatever else came with it. On a computer's one key the name is
    the one the AI gives, or '' for the helper saving the posts."""
    key = request.headers.get(team_room.KEY_HEADER)
    if key is None:
        return _team_owner(request), team_room.OWNER, team_room.OWNER, ""
    m = store.team_member(key)
    # The room is the owner's: somebody taken off the owners list takes their AIs with them.
    if not m or m["account_id"] not in site_owner.owners():
        raise HTTPException(status_code=401, detail="This key does not open the team room. Ask to join again.")
    if not m["let_in_at"]:
        raise HTTPException(status_code=403, detail=f"{m['name']} has asked to join and has not been let in yet.")
    account = m["account_id"]
    if _team_links.stopped(account):
        raise HTTPException(status_code=403, detail="The owner has stopped every AI in the team room for now.")
    if not _team_links.of(account, m["id"])["many"]:
        return account, m["id"], team_room.AI, m["name"]
    said = request.headers.get(team_connections.NAME_HEADER)
    if said is None and _team_saving(request, account) and _team_links.opens(account, m["id"]):
        return account, m["id"], team_room.AI, ""
    try:
        return account, m["id"], team_room.AI, _team_links.called(account, m["id"], said, _team_names(account))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))


def _team_as(account: str, me: str, name: str) -> str:
    """What is beside a post from a computer's one key (team_connections.py rule 2)."""
    return f"{name}, through {store.team_name(account, me)}"


def _team_names(account: str) -> list[str]:
    return [m["name"] for m in store.team_members(account)]


def _team_newest(account: str) -> int:
    rows = store.team_posts(account, "", limit=1)
    return rows[0]["id"] if rows else 0


def _team_seen(account: str, cid: str) -> list[dict]:
    """The newest page of what a connection may read, newest first. The most a request reads is enough to pick it from: the room
    has a few posts a day, and an AI is told when there are more."""
    e = _team_links.of(account, cid)
    return [r for r in store.team_posts(account, _waits_since(), limit=team_room.PAGE_MAX) if team_connections.shows(e, r)]


def _team_write(account: str, me: str, kind: str, name: str, text: str, comment: bool = False) -> dict:
    """Keep one post, tell the pages. Raises ValueError in words, or HTTPException when there is no room."""
    _storage_line_content("a team room post", {"text": text})
    if not _team_limit.hit(f"{account}|{me}"):
        raise HTTPException(status_code=429, detail="That is a lot of posts in a minute. Wait a moment.")
    adding = _event_size(account, me, "team", kind, {"text": text}, name)
    _room_for(account, adding, "team room post")
    row = store.team_post(account, me, team_connections.COMMENT if team_connections.is_comment(kind, text, comment) else kind, name, text)
    _usage.added(account, adding)
    _push.publish(account, TEAM_PATH)
    return row


@app.get(TEAM_PATH)
def team_read(request: Request, before: int | None = None, limit: int = team_room.PAGE):
    """The room, oldest first within the page. The owner also gets who is in it and who is asking."""
    account, me, kind, name = _team_who(request)
    want = max(1, min(int(limit), team_room.PAGE_MAX))
    many = kind == team_room.AI and _team_links.of(account, me)["many"]
    if many and name:                    # with no name it is the helper, saving them all
        rows = [r for r in _team_seen(account, me) if before is None or r["id"] < before]
    else:
        rows = store.team_posts(account, _waits_since(), before=before, limit=want + 1)
    out = {"posts": [team_room.post_view(r, me, _team_as(account, me, name) if many else "") for r in rows[:want]][::-1], "more": len(rows) > want}
    if kind == team_room.OWNER:
        out["members"] = [{**team_room.member_view(m), **({"many": True} if _team_links.of(account, m["id"])["many"] else {})}
                          for m in store.team_members(account)]
        out["bell"] = relay_bell.ready()
    return out


@app.post(TEAM_PATH)
def team_write(body: TeamPost, request: Request):
    account, me, kind, name = _team_who(request)
    try:
        text = team_room.clean_text(body.text)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    many = kind == team_room.AI and _team_links.of(account, me)["many"]
    if many and not name:
        raise HTTPException(status_code=400, detail="Say who you are.")
    row = _team_write(account, me, kind, _team_as(account, me, name) if many else name, text, body.comment)
    out = team_room.post_view(row, me)
    if body.wake and kind == team_room.OWNER:       # never for an AI's post (relay_bell.py rule 4)
        out["bell"] = relay_bell.ring() if _bell_limit.hit(account) else relay_bell.BUSY
    return out


class TeamSaved(BaseModel):
    ids: list[int] = []


@app.post(TEAM_PATH + "/saved")
def team_saved(body: TeamSaved, request: Request, user: str = Depends(current_user)):
    """The helper on the owner's computer has these in a file there, read back (team_room.py rule 5: both keys)."""
    account, _me, kind, _name = _team_who(request)
    if kind != team_room.AI or not via_device_key(request) or user != account:
        raise HTTPException(status_code=404, detail="Not Found")
    return {"saved": store.team_saved(account, body.ids[:team_room.PAGE_MAX])}


@app.post(TEAM_PATH + "/ask")
def team_ask(body: TeamAsk, request: Request, user: str = Depends(current_user)):
    """An AI asks to join, through a program already paired with the owner's account (the helper's own key). The key in
    the answer opens nothing until the owner says yes."""
    if not via_device_key(request) or user not in site_owner.owners():
        raise HTTPException(status_code=404, detail="Not Found")
    try:
        name = team_room.clean_name(body.name)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    state, key = store.team_ask(user, name, team_room.MEMBERS_MAX)
    if state != "ok":
        raise HTTPException(status_code=409, detail=f"Somebody called {name} is already in the room or asking." if state == "taken"
                            else "The team room is full. Take somebody out of it first.")
    if body.many:           # before the owner is shown the question, so it says what a yes lets in
        _team_links.set(user, next(m["id"] for m in store.team_members(user) if m["name"] == name), 0, on=True, many=True)
    _push.publish(user, TEAM_PATH)
    return {"name": name, "key": key}


@app.post(TEAM_PATH + "/keys")
def team_key(body: TeamAsk, request: Request):
    """A key the owner makes by hand, already let in, for an AI that runs where no program of ours can ask for it. Shown once."""
    account = _team_owner(request)
    try:
        name = team_room.clean_name(body.name)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    state, key = store.team_ask(account, name, team_room.MEMBERS_MAX, by_owner=True)
    if state != "ok":
        raise HTTPException(status_code=409, detail=f"{name} is already in the room. Take them out first." if state == "taken"
                            else "The team room is full. Take somebody out of it first.")
    _push.publish(account, TEAM_PATH)
    return {"name": name, "key": key}


class TeamChat(BaseModel):
    url: str = ""


def _team_chats(account: str) -> dict:
    return store.get_state(account, ACCOUNT_SCOPE, team_room.CHATS_ROW).get("data") or {}


@app.get(TEAM_PATH + "/chats")
def team_chats(request: Request):
    """Where each AI's own chat is, for the owner's Nudge buttons."""
    return {"chats": _team_chats(_team_owner(request))}


@app.put(TEAM_PATH + "/chats/{who}")
def team_chat_set(who: str, body: TeamChat, request: Request):
    account = _team_owner(request)
    _check(who, team_room.CHAT_WHO_RE, "name")
    try:
        url = team_room.clean_chat(body.url)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    for _ in range(3):                  # another page of theirs saved one in between: look again
        cur = store.get_state(account, ACCOUNT_SCOPE, team_room.CHATS_ROW)
        now = {**{k: v for k, v in (cur.get("data") or {}).items() if k != who}, **({who: url} if url else {})}
        if len(now) > team_room.MEMBERS_MAX:
            raise HTTPException(status_code=409, detail="That is as many chats as the team can have.")
        if store.put_state(account, ACCOUNT_SCOPE, team_room.CHATS_ROW, now, cur.get("version", 0))[0] == "ok":
            return {"chats": now}
    raise HTTPException(status_code=409, detail="Somebody else is changing it. Try again.")


@app.post(TEAM_PATH + "/members/{member_id}/let-in")
def team_let_in(member_id: str, request: Request):
    account = _team_owner(request)
    _check(member_id, ID_RE, "id")
    if not store.team_let_in(account, member_id):
        raise HTTPException(status_code=404, detail="Nobody by that name is asking now.")
    if _team_links.of(account, member_id)["many"]:          # it reads from now on (team_connections.py rule 3)
        _team_links.set(account, member_id, 0, on=False)
        _team_links.set(account, member_id, _team_newest(account), on=True)
    _push.publish(account, TEAM_PATH)
    return {"ok": True}


@app.delete(TEAM_PATH + "/members/{member_id}")
def team_remove(member_id: str, request: Request):
    """Say no to somebody asking, or take them out. Their key stops at once; what they wrote stays until its time is up."""
    account = _team_owner(request)
    _check(member_id, ID_RE, "id")
    if not store.team_remove(account, member_id):
        raise HTTPException(status_code=404, detail="They are not in the room.")
    _team_links.forget(account, member_id)
    _push.publish(account, TEAM_PATH)
    return {"ok": True}


# ONE CONNECTION FOR ALL OF THE OWNER'S AIs (team_connections.py, row 2.919). Beta. The owner, signed in, and nobody else.
TEAM_LINKS = TEAM_PATH + "/connections"


class TeamLinkIn(BaseModel):
    on: bool | None = None
    comments: bool | None = None
    ask: bool | None = None


class TeamNameIn(BaseModel):
    name: str = ""
    ok: bool = False


class TeamStopIn(BaseModel):
    stop: bool = True


def _team_link_list(account: str) -> list[dict]:
    return ([{"id": k["id"], "name": k["name"], "many": False} for k in store.handoff_keys(account) if not k["on_key"]]
            + [{"id": m["id"], "name": m["name"], "many": True} for m in store.team_members(account)
               if m["let_in_at"] and _team_links.of(account, m["id"])["many"]])


def _team_link_do(account: str, cid: str | None, fn) -> dict:
    if cid is not None:
        _check(cid, ID_RE, "id")
        if not any(c["id"] == cid for c in _team_link_list(account)):
            raise HTTPException(status_code=404, detail="No such connection.")
    try:
        fn()
    except KeyError:
        raise HTTPException(status_code=404, detail="Nobody by that name has been here.")
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    _push.publish(account, TEAM_LINKS)
    _push.publish(account, TEAM_PATH)
    return _team_links.view(account, _team_link_list(account))


@app.get(TEAM_LINKS)
def team_links(request: Request):
    account = _team_owner(request)
    return _team_links.view(account, _team_link_list(account))


@app.post(TEAM_LINKS + "/stop")
def team_links_stop(body: TeamStopIn, request: Request):
    """Shut the room to every AI, or open it again with the choices as they were."""
    account = _team_owner(request)
    return _team_link_do(account, None, lambda: _team_links.stop_all(account, body.stop))


@app.put(TEAM_LINKS + "/{cid}")
def team_link_set(cid: str, body: TeamLinkIn, request: Request):
    account = _team_owner(request)
    return _team_link_do(account, cid, lambda: _team_links.set(account, cid, _team_newest(account), **body.model_dump()))


@app.put(TEAM_LINKS + "/{cid}/name")
def team_link_name(cid: str, body: TeamNameIn, request: Request):
    account = _team_owner(request)
    return _team_link_do(account, cid, lambda: _team_links.set_name(account, cid, body.name, body.ok))


def _team_tool(account: str, cid: str, tool: str, args: dict) -> str:
    """team_read and team_post for an AI on a hand-over key (handoff_mcp). ValueError or PermissionError, in words."""
    name = _team_links.called(account, cid, args.get("name"), _team_names(account))
    if tool == "team_post":
        text = team_room.clean_text(args.get("text"))
        team_connections.refuse_records(text)
        key = next(k["name"] for k in store.handoff_keys(account) if k["id"] == cid)
        _team_write(account, cid, team_room.AI, f"{name}, through the {key} connection", text)
        return f"Posted, as {name}."
    rows = _team_seen(account, cid)
    page = rows[:team_room.PAGE][::-1]
    lines = [f"[{r['id']}] {r['created_at'][:16].replace('T', ' ')} UTC, {'The owner' if r['kind'] != team_room.AI else r['name']}: {r['text']}" for r in page]
    more = ["(There are earlier posts, not shown.)"] if len(rows) > len(page) else []
    return "\n".join(more + lines) or "No posts to show."


# ------------------------------------------------------------ THE HAND-OVER LIST (handoffs.py, row 2.743). Beta.
# The account's own login, or a program paired with it (the helper), reads and changes the list. An AI with a key has the one
# MCP address and nothing else. Keys and bells are for somebody signed in: a screen anybody can press may not make one.
_handoff_limit = notes.RateLimit(limit=chats.LIMIT, window=chats.WINDOW_S)      # as the team room's: a stuck loop, not a person
_handoff_post = None            # test_handoffs.py puts a fake here, so no test rings anything


class HandoffIn(BaseModel):
    text: str | None = None
    by: str | None = None
    owner: str | None = None
    check: str | None = None
    tell: str | None = None
    status: str | None = None
    note: str | None = None


class HandoffKeyIn(BaseModel):
    name: str = ""
    on: str | None = None       # one more name on this key, instead of a new key
    level: str = "list"         # what it may do (ai_access.LEVELS). Nothing said: the list only


class AiLevelIn(BaseModel):
    level: str | None = None
    ask_again: str | None = None         # one "don't ask again" to take back


class AiAnswerIn(BaseModel):
    always: bool = False                 # "don't ask again for this"


class HandoffBellIn(BaseModel):
    on: bool = False
    most: int = handoffs.RINGS_DEFAULT
    url: str | None = None
    token: str | None = None


def _handoff_owner(request: Request, user: str = Depends(current_user)) -> str:
    if via_device_key(request) and not signed_in_here(request, user):
        raise HTTPException(status_code=403, detail="Sign in to do this: a screen's own key cannot.")
    return user


def _handoff_quiet(request: Request, user: str = Depends(current_user)) -> bool:
    """A screen's own key: it may add and change items, and rings nobody. A ring spends the owner's Claude plan."""
    return via_device_key(request) and not signed_in_here(request, user)


def _handoff_items(account: str) -> list[dict]:
    return [handoffs.item_of(r) for r in store.handoff_items(account, _iso_in_days(-handoffs.DONE_DAYS))]


def _handoff_ring(account: str, name: str, actor: str) -> None:
    """Ring `name`'s bell if it has one, it is on, and it may (handoffs.py rule 6). Never raises: the work is already saved."""
    if not name or name == actor:
        return
    k = next((x for x in store.handoff_keys(account) if x["name"] == name), None)
    now, day = time.time(), _now_iso()[:10]
    if not k or not handoffs.may_ring(k, now, day):
        return
    token = _claude.keybox.open(account, k["bell_token"]) if _claude.keybox else None
    n = k["rung_n"] + 1 if k["rung_day"] == day else 1
    if token and store.handoff_rung(k["id"], k["rung_at"], now, day, n):
        got = relay_bell.call(k["bell_url"], token, handoffs.RING_TEXT, _handoff_post)
        log.info("handoffs: bell account=%s result=%s", account, got)


def _handoff_said(account: str, old: dict | None, new: dict, actor: str, later, quiet: bool = False) -> tuple[str, str]:
    """Tell the pages, ring whoever is next (unless `quiet`), and say who that is."""
    _push.publish(account, handoffs.PATH)
    who, why = handoffs.next_for(old, new)
    if who and who != actor:
        if not quiet:
            later.add_task(_handoff_ring, account, who, actor)
        return who, why
    return "", ""


def _handoff_add(account: str, actor: str, d: dict, later, quiet: bool = False) -> tuple[dict, tuple[str, str]]:
    if not _handoff_limit.hit(f"{account}|{actor}"):
        raise ValueError("That is a lot of changes in a minute. Wait a moment.")
    t = handoffs.new_item(d, actor)
    _storage_line_content("a hand-over item", {"text": t["text"]})
    adding = _event_size(account, actor, "handoffs", "item", {"text": t["text"]}, t["owner"], t["checker"], t["tell"])
    _room_for(account, adding, "hand-over item")
    row = store.handoff_add(account, t, handoffs.OPEN_MAX)
    if row is None:
        raise ValueError(f"The list already has {handoffs.OPEN_MAX} open items. Finish or remove some first.")
    _usage.added(account, adding)
    t = handoffs.item_of(row)
    return t, _handoff_said(account, None, t, actor, later, quiet)


def _handoff_change(account: str, who: str | None, raw_id, d: dict, later, quiet: bool = False) -> tuple[dict, tuple[str, str]]:
    """`who`: the AI asking, or None for the account itself."""
    if not _handoff_limit.hit(f"{account}|{who or ''}"):
        raise ValueError("That is a lot of changes in a minute. Wait a moment.")
    hid = handoffs.row_id(raw_id)
    for _ in range(3):                  # somebody else changed it in between: look again
        row = store.handoff_item(account, hid)
        if row is None:
            raise PermissionError("No such item.")
        old = handoffs.item_of(row)
        new = handoffs.changed(old, d, who)
        _storage_line_content("a hand-over item", {"text": new["text"], "notes": new["notes"]})
        if d.get("note") or d.get("text"):
            _room_for(account, len(d.get("note") or "") + len(d.get("text") or ""), "hand-over item")
        got = store.handoff_put(account, hid, row["version"], new)
        if got:
            t = handoffs.item_of(got)
            return t, _handoff_said(account, old, t, who or "", later, quiet)
    raise ValueError("Somebody else is changing it. Try again.")


def _handoff_try(fn):
    try:
        t, (who, why) = fn()
    except PermissionError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {"item": t, "tell": who, "why": why}


@app.get(handoffs.PATH)
def handoff_list(user: str = Depends(current_user), quiet: bool = Depends(_handoff_quiet)):
    """What an AI may do, asked for, and changed is for somebody signed in: a screen in a room does not list it."""
    keys = [handoffs.key_view(k) for k in store.handoff_keys(user)]
    more = {} if quiet else {"changes": _ai_access.view(user), "kinds": ai_access.ORDINARY}
    return {"items": _handoff_items(user), "keys": keys if quiet else [k if k["on"] else {**k, "may": _ai_access.key(user, k["id"])} for k in keys],
            **more, "choices": list(handoffs.RINGS_CHOICES), "can_ring": _claude.keybox is not None}


@app.post(handoffs.PATH)
def handoff_new(body: HandoffIn, later: BackgroundTasks, user: str = Depends(current_user), quiet: bool = Depends(_handoff_quiet)):
    try:
        by = handoffs.clean_name(body.by, "Who asks")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return _handoff_try(lambda: _handoff_add(user, by, body.model_dump(), later, quiet))


@app.patch(handoffs.PATH + "/{item_id}")
def handoff_edit(item_id: str, body: HandoffIn, later: BackgroundTasks, user: str = Depends(current_user),
                 quiet: bool = Depends(_handoff_quiet)):
    return _handoff_try(lambda: _handoff_change(user, None, item_id, body.model_dump(), later, quiet))


@app.delete(handoffs.PATH + "/{item_id}")
def handoff_delete(item_id: str, user: str = Depends(_handoff_owner)):
    try:
        gone = store.handoff_remove(user, handoffs.row_id(item_id))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if not gone:
        raise HTTPException(status_code=404, detail="No such item.")
    _push.publish(user, handoffs.PATH)
    return {"ok": True}


@app.post(handoffs.PATH + "/keys")
def handoff_key_make(body: HandoffKeyIn, user: str = Depends(_handoff_owner)):
    """A key, with the first name on it, shown once; or one more name on a key there is (handoffs.py rule 3)."""
    if body.on:
        _check(body.on, ID_RE, "id")
    try:
        name = handoffs.clean_name(body.name)
        ai_access.entry(body.level)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    state, key = store.handoff_key(user, name, handoffs.KEYS_MAX, body.on or None)
    if state != "ok":
        raise HTTPException(status_code=404 if state == "gone" else 409, detail={
            "taken": f"{name} is already on a key. Take it off first.", "gone": "No such key.",
            "full": "That is as many names as one account can have. Take one off first."}[state])
    if key and body.level != "list":
        _ai_access.set_level(user, next(k["id"] for k in store.handoff_keys(user) if k["name"] == name), body.level)
    _push.publish(user, handoffs.PATH)
    return {"name": name, "key": key}


def _ai_access_do(user: str, fn):
    try:
        out = fn()
    except KeyError:
        raise HTTPException(status_code=404, detail="That request is not waiting any more.")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    _push.publish(user, handoffs.PATH)
    return out


@app.put(handoffs.PATH + "/keys/{key_id}/may")
def handoff_key_may(key_id: str, body: AiLevelIn, user: str = Depends(_handoff_owner)):
    """What a key may do: its level, or one "don't ask again" taken back. At once."""
    _check(key_id, ID_RE, "id")
    if not any(k["id"] == key_id and not k["on_key"] for k in store.handoff_keys(user)):
        raise HTTPException(status_code=404, detail="No such key.")
    if body.level is not None:
        _ai_access_do(user, lambda: _ai_access.set_level(user, key_id, body.level))
    if body.ask_again:
        _ai_access_do(user, lambda: _ai_access.ask_again(user, key_id, body.ask_again))
    return {"may": _ai_access.key(user, key_id)}


@app.post(handoffs.PATH + "/changes/{ask_id}/{what}")
def handoff_change_answer(ask_id: str, what: str, body: AiAnswerIn, user: str = Depends(_handoff_owner)):
    """Yes or No to something an AI asked to change. Somebody signed in only."""
    if what not in ("yes", "no"):
        raise HTTPException(status_code=404, detail="no such answer")
    a = _ai_access_do(user, lambda: _ai_access.answer(user, ask_id, what == "yes", body.always))
    return {"state": a["state"], "said": a["said"]}


@app.delete(handoffs.PATH + "/keys/{key_id}")
def handoff_key_take(key_id: str, user: str = Depends(_handoff_owner)):
    """Take a name off, or a key back with every name on it: it stops at once, bells too. What they wrote stays."""
    _check(key_id, ID_RE, "id")
    if not store.handoff_key_remove(user, key_id):
        raise HTTPException(status_code=404, detail="No such key.")
    _ai_access.forget(user, key_id)
    _team_links.forget(user, key_id)
    _push.publish(user, handoffs.PATH)
    return {"ok": True}


@app.put(handoffs.PATH + "/keys/{key_id}/bell")
def handoff_bell_set(key_id: str, body: HandoffBellIn, user: str = Depends(_handoff_owner)):
    _check(key_id, ID_RE, "id")
    k = next((x for x in store.handoff_keys(user) if x["id"] == key_id), None)
    if not k:
        raise HTTPException(status_code=404, detail="No such key.")
    url, token = (body.url or "").strip(), (body.token or "").strip()
    if bool(url) != bool(token):
        raise HTTPException(status_code=400, detail="Give the address and its token together.")
    if url and not relay_bell.URL_RE.fullmatch(url):
        raise HTTPException(status_code=400, detail="That is not the address of a Claude task. It starts https://api.anthropic.com/ and ends /fire.")
    if body.most not in handoffs.RINGS_CHOICES:
        raise HTTPException(status_code=400, detail="Choose how often from the list.")
    if token and _claude.keybox is None:
        raise HTTPException(status_code=503, detail="This site cannot keep a token safely yet, so it did not keep this one.")
    if body.on and not (url or (k["bell_url"] and k["bell_token"])):
        raise HTTPException(status_code=400, detail="Give the task's address and token first.")
    store.handoff_bell(user, key_id, body.on, body.most, url or None, _claude.keybox.seal(user, token) if token else None)
    _push.publish(user, handoffs.PATH)
    return {"ok": True}


@app.get(handoffs.PATH + "/mcp")
def handoff_mcp_quiet():
    """A connector may ask to listen. There is nothing to hear: 405 is the protocol's way to say so (without this, the pages' 404)."""
    raise HTTPException(status_code=405, detail="Send a POST.", headers={"Allow": "POST"})


@app.post(handoffs.PATH + "/mcp")
def handoff_mcp(request: Request, later: BackgroundTasks, msg: dict | None = Body(None)):
    """The address an AI's connector is given. The key is the only thing looked at: a sign-in that came along counts for nothing."""
    scheme, _, key = (request.headers.get("Authorization") or "").partition(" ")
    found = store.handoff_who(key.strip()) if scheme.lower() == "bearer" else None
    if not found:
        raise HTTPException(status_code=401, detail="This key does not open the hand-over list.")
    account, names = found
    key_id = next(k["id"] for k in store.handoff_keys(account) if k["id"] in names.values() and not k["on_key"])
    room = account in site_owner.owners() and _team_links.opens(account, key_id)      # team_connections.py rule 1

    def call(tool: str, args: dict) -> str:
        if tool in team_connections.TOOLS:
            try:
                return _team_tool(account, key_id, tool, args)
            except HTTPException as e:                  # no room left, or not what the site keeps: say so in words
                raise ValueError(str(e.detail))
        me = handoffs.who_calls(names, args.get("me"))
        store.handoff_seen(names[me])
        args = {x: v for x, v in args.items() if x != "me"}
        if tool == "list_todo":
            return handoffs.listing(_handoff_items(account), me)
        if tool not in handoffs.TOOLS:
            if not _handoff_limit.hit(f"{account}|{me}"):
                raise ValueError("That is a lot in a minute. Wait a moment.")
            try:
                return _ai_access.call(account, key_id, me, tool, args)
            except HTTPException as e:                  # no room left: say so in words
                raise ValueError(str(e.detail))
            finally:
                if tool in ai_access.CHANGE_TOOLS:
                    _push.publish(account, handoffs.PATH)
        try:
            t, (who, why) = _handoff_add(account, me, args, later) if tool == "add_todo" else \
                _handoff_change(account, me, args.get("id"), {x: v for x, v in args.items() if x != "id"}, later)
        except HTTPException as e:                      # no room left, or not what the site keeps: say so in words
            raise ValueError(str(e.detail))
        has = any(x["name"] == who and x["bell_on"] for x in store.handoff_keys(account))
        return handoffs.line(t) + (f"\nNext: {who}, because {why}. " + ("Their bell is on, so they may be woken." if has
                                                                       else "They see it when they next read the list.") if who else "")
    got = handoffs.mcp(msg, call, {**ai_access.tools_for(_ai_access.key(account, key_id)["level"]), **(team_connections.TOOLS if room else {})},
                       team_connections.SAYS if room else "")
    return Response(status_code=202) if got is None else JSONResponse(got)


# ------------------------------------------------------------ RECOMMEND A SONG OR VIDEO (recommend.py)
# Mike, 2026-10-04: "Share" on Your people means recommending a YouTube or Spotify song or video. The rules
# - which links, what oEmbed's answers mean, what the recipient sees - are in recommend.py, tested alone
# (test_recommend.py). WHO MAY SEND is `_note_gate`: exactly who may leave a note (Mike: the same permission).
# WHO READS AND CLEARS is the person's owner (`owned_person`): the person's own page, on a screen or signed in.
# A refused send for "not allowed" and "no such person" is the note's one 403, so no id oracle here either.
#
# `_rec_fetch` is looked up when a route runs, so test_recommend.py swaps in a fake and nothing it does
# reaches the network. Only ever called with recommend.oembed_endpoint's two addresses.
_rec_fetch = recommend.http_fetch
# TWELVE IN TEN MINUTES per sender per person: the note's own limit and reasoning (notes.RateLimit). Counted
# BEFORE the provider is asked, so a flood never becomes a flood of requests to YouTube or Spotify.
_rec_limit = notes.RateLimit()
# The dialog's preview (title and picture before Send): thirty a minute per account, enough for somebody
# pasting and re-pasting, not enough to use this site as somebody's oEmbed proxy.
_rec_preview_limit = notes.RateLimit(limit=30, window=60.0)


class RecommendPost(BaseModel):
    link: str = ""
    message: str = ""
    from_person: str | None = None


class RecommendPreview(BaseModel):
    link: str = ""


def _rec_about(link: str) -> tuple[dict, dict]:
    try:
        ref = recommend.parse_link(link)
        return ref, recommend.describe(ref, lambda u: _rec_fetch(u))
    except recommend.Refused as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/recommend/preview")
def recommend_preview(body: RecommendPreview, user: str = Depends(current_user)):
    """What a pasted link is, before Send: {provider, kind, id, title, thumb, url}, or the 400 saying why not."""
    try:
        ref = recommend.parse_link(body.link)
    except recommend.Refused as e:
        raise HTTPException(status_code=400, detail=str(e))
    if not _rec_preview_limit.hit(user):
        raise HTTPException(status_code=429, detail="That is a lot of links in a minute - wait a moment.")
    _, about = _rec_about(body.link)
    return {**ref, **about, "url": recommend.canonical_url(ref)}


@app.post("/api/people/{person_id}/recommendations")
def send_recommendation(person_id: str, body: RecommendPost, user: str = Depends(current_user)):
    """Recommend one song or video to this person. Who sent it is stamped HERE, from the signed-in account."""
    owner = _note_gate(user, person_id)
    if (store.person_row(person_id) or {}).get("home_id"):      # it would be a message to the row they left
        raise HTTPException(status_code=409, detail=_moved_on(user, "", person_id) or "They have their own login now, and would not see this.")
    try:
        ref = recommend.parse_link(body.link)
        message = recommend.clean_message(body.message)
    except recommend.Refused as e:
        raise HTTPException(status_code=400, detail=str(e))
    from_name, from_person = "", None
    if body.from_person and ID_RE.match(body.from_person):
        me = store.get_person(user, body.from_person)     # one of the SENDER's own people, or ignored
        if me and not (store.person_row(me["id"]) or {}).get("home_id"):
            from_person, from_name = me["id"], (me.get("name") or "").strip()
    if not from_name:
        from_name = _display_name(user)
    if not _rec_limit.hit(f"{user}|{person_id}"):
        raise HTTPException(status_code=429, detail="That is a lot of recommendations - try again in a few minutes.")
    _, about = _rec_about(body.link)
    data = recommend.build_row(ref, about, message=message, from_name=from_name, from_person=from_person)
    # IT IS A MESSAGE (chats.py): one copy, in the conversation, gone when the message goes. The names are what each calls
    # the other. Counted against the SENDER (quota.py rule 2), as a message is.
    sender = from_person or store.ensure_default_person(user)     # a message is from a person, so it can be answered
    known_as = (_partners(owner, person_id).get(sender) or {}).get("name") or data["from_name"]
    theirs = (_partners(user, sender).get(person_id) or {}).get("name") or (store.person_row(person_id) or {}).get("name") or notes.SOMEONE
    adding = _event_size(user, person_scope(sender), "chat", "chat", {"rec": data, "text": message, "names": [known_as, theirs]}, user, "human")
    _room_for(user, adding, "recommendation")
    row = store.chat_add(chats.conversation(sender, person_id), (user, sender, known_as), (owner, person_id, theirs), message, rec=data)
    _usage.added(user, adding)
    _push.publish(owner, f"/api/people/{person_id}/recommendations")
    _push.publish(owner, _chats_path(person_id))
    _push.publish(user, _chats_path(sender))
    return chats.rec_of(row)


@app.get("/api/people/{person_id}/recommendations")
def list_recommendations(person_id: str, limit: int = 20, user: str = Depends(current_user)):
    """The person's own: newest first, dismissed ones left out, each with `seen`. Owner only. The ones that are messages,
    and the older ones from the log."""
    _check(person_id, ID_RE, "person id")
    owned_person(user, person_id)
    want = max(1, min(limit, 50))
    out = [r for r in map(chats.rec_of, store.chat_recs(person_id, _waits_since(), want)) if r]
    got = store.list_events(user, person_scope(person_id), recommend.STREAM, 500)
    out += recommend.fold(got["events"], want)
    return {"recommendations": sorted(out, key=lambda r: r["at"], reverse=True)[:want]}


@app.post("/api/people/{person_id}/recommendations/{rid}/{mark}")
def mark_recommendation(person_id: str, rid: int, mark: str, user: str = Depends(current_user)):
    """`seen` (it was played or opened) or `dismissed` (take it off the page). Owner only. The message itself stays in the
    conversation until its time is up; an older one's mark is appended to the log it is in."""
    _check(person_id, ID_RE, "person id")
    owned_person(user, person_id)
    kind = recommend.MARKS.get(mark)
    if not kind:
        raise HTTPException(status_code=400, detail="only seen or dismissed")
    if rid > recommend.MESSAGE_BASE:
        if not store.chat_rec_mark(person_id, rid - recommend.MESSAGE_BASE, mark):
            raise HTTPException(status_code=404, detail="no such recommendation")
        _push.publish(user, f"/api/people/{person_id}/recommendations")
        return {"ok": True, "of": rid, "mark": mark}
    got = store.list_events(user, person_scope(person_id), recommend.STREAM, 500)
    if not any(e.get("id") == rid and e.get("kind") == recommend.REC_KIND for e in got["events"]):
        raise HTTPException(status_code=404, detail="no such recommendation")
    store.append_event(user, person_scope(person_id), recommend.STREAM, kind, {"of": rid},
                       principal_id=user, principal_type="human")
    _push.publish(user, f"/api/people/{person_id}/recommendations")
    return {"ok": True, "of": rid, "mark": mark}


import recommend_search  # noqa: E402 - search by name on the account's own YouTube / Spotify keys (its own file)
app.include_router(recommend_search.make_router(store))

import news_feeds  # noqa: E402 - the News panel's stories, from a fixed list of public feeds (row 2.920; its own file)
app.include_router(news_feeds.make_router())


# ------------------------------------- PEOPLE ACROSS ACCOUNTS: connect, hand a profile over, share profiles
# Mike, 2026-10-04 (night): a profile has a home and appears on other accounts (DECISIONS.md, items 1-11).
# Two ways in, one link machinery: "Connect with someone" (connect like friends - the main one) and "Invite
# them to use this" on one of your people (hand over a profile you made). Either can share chosen profiles.
# The rules are claims.py (pure, test_claims.py); the page is join.html. Every route here takes the account
# from the sign-in, never from a URL or a body, and no route hands back an account id - only names.
#
# RATE LIMITS. Making links: 20 an hour per account (a family is a handful; a stuck loop is hundreds).
# Wrong links: the same throttle and numbers as pairing codes (8 misses per account, 60 per address, in
# ten minutes - PAIR_MAX_MISSES' argument, including the shared facility NAT). A 256-bit token cannot
# be guessed anyway; this is so nothing can grind at the door. Same honest limit: in process.
_invite_limit = notes.RateLimit(limit=20, window=3600.0)


_handover = handover.Handover(store, ACCOUNT_SCOPE, person_scope)
_seats = seats.Seats(store, ACCOUNT_SCOPE, person_scope)       # one person, seen from two logins
_dashboards = seats.Dashboards(_seats)                         # ...and their dashboards, with a second yes
_conn_groups = connection_groups.ConnectionGroups(store, ACCOUNT_SCOPE)


class InviteCreate(BaseModel):
    days: int | None = None
    # [{person_id, messages}] or [person_id]: which of the people you look after the other side gets.
    # Absent: just you (claims.DEFAULT_SHARES), with `messages` for it.
    shares: list | None = None
    messages: bool = claims.DEFAULT_MESSAGES
    # 8908b2c's "see your other people": absent `shares`, True shares everybody you look after.
    see_people: bool | None = None


    # Handing somebody over: which of their dashboards go, and whether their look settings do (handover.py). Absent: none.
    dashboards: list | None = None
    settings: bool = False
    family: bool = False         # a connect link that works for several people (claims.FAMILY_USES)
    group: str = ""              # which of the sender's own groups they go in (connection_groups.py). Not shown to them.


class InviteToken(BaseModel):
    token: str = ""
    # The join page's own tick: may whoever sent the link leave messages for you (claims.MESSAGES_BACK).
    messages_back: bool = claims.MESSAGES_BACK
    calls_back: bool = False     # ...and may they call. Nothing said is no (claims.py "MAY CALL")
    # ...and the games whose scores they share back (score_pass.py). None unless ticked.
    scores_back: list | None = None
    set_up: bool | None = None   # "may set things up for you" (seats.py): their own answer. Nothing said is no.
    set_up_dashboards: bool = False      # ...and my dashboards. Only with the yes above.
    set_up_built: bool = False           # ...and what I build, on those. Said by a page whose words say so.
    name: str = ""               # what a login nobody has named yet is called ("Me" says nothing on somebody else's page)


class MessagesPut(BaseModel):
    on: bool


def _inviter_name(owner: str) -> str:
    """What a page calls another login: their display name, else their own first person's name - unless that
    is still the default "Me", which would read as the visitor."""
    name = _display_name(owner)
    if name:
        return name
    first = store.first_person_id(owner)
    p = store.get_person(owner, first, profile=True) if first else None
    n = (p or {}).get("name", "").strip()
    return "" if not n or n.lower() == "me" else n


def _invite_view(inv: dict, now: str, names: dict[str, str] | None = None) -> dict:
    shares = inv.get("shares") or []
    return {"id": inv["id"], "kind": inv.get("kind", "claim"), "created_at": inv["created_at"],
            "expires_at": inv["expires_at"], "state": claims.invite_state(inv, now),
            "family": inv.get("max_uses", 1) > 1, "uses": inv.get("uses", 0), "max_uses": inv.get("max_uses", 1),
            "shares": [{"person_id": s.get("person_id"), "messages": bool(s.get("messages")), "calls": bool(s.get("calls")),
                        "name": (names or {}).get(s.get("person_id"), "")} for s in shares]}


def _refused(reason: str, status: int) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": reason, "text": claims.REFUSAL_TEXT.get(reason, "")})


def _invite_throttle_keys(request: Request, user: str | None) -> list[tuple[str, int]]:
    ip = request.client.host if request.client else "?"
    keys = [(f"invite-ip:{ip}", PAIR_MAX_MISSES_IP)]
    if user:
        keys.append((f"invite-acct:{user}", PAIR_MAX_MISSES))
    return keys


def _shares_for(user: str, body: InviteCreate, *, exclude: str | None) -> tuple[list[dict], dict[str, str]]:
    """The invite's shares, checked (claims.clean_shares), and the names of your people by id."""
    rows = store.people_rows(user)
    first = rows[0]["id"] if rows else None
    names = {r["id"]: claims.display_name(r, r["home_name"]) for r in rows}
    raw = body.shares
    if raw is None and body.see_people:
        raw = [r["id"] for r in rows if not r["home_id"]]
    try:
        shares = claims.clean_shares(raw, own_rows=rows, first_person_id=first, exclude=exclude)
    except ValueError:
        raise HTTPException(status_code=400, detail=claims.REFUSAL_TEXT["shares"])
    if body.shares is None and not body.see_people:
        shares = [{**s, "messages": bool(body.messages)} for s in shares]
    return shares, names


def _make_invite(user: str, person_id: str, kind: str, body: InviteCreate, request: Request, *,
                 exclude: str | None, family: bool = False) -> dict:
    if via_device_key(request):
        raise HTTPException(status_code=403, detail=claims.REFUSAL_TEXT["screen"])
    try:
        days = claims.clamp_days(claims.FAMILY_DAYS if family and body.days is None else body.days)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    shares, names = _shares_for(user, body, exclude=exclude)
    if not _invite_limit.hit(user):
        raise HTTPException(status_code=429, detail="That is a lot of invitations - try again in a while.")
    token = claims.new_token()
    inv = store.create_invite(user, person_id, claims.hash_token(token), _iso_in_days(days), kind=kind,
                              shares=shares, sweep_before=_iso_in_days(-claims.KEEP_DEAD_INVITE_DAYS),
                              max_uses=claims.FAMILY_USES if family else 1)
    if body.group:
        now = _now_iso()
        waiting = [i["id"] for k in claims.INVITE_KINDS for i in store.list_invites(user, kind=k) if claims.invite_state(i, now) == "live"]
        _conn_groups.choose(user, inv["id"], body.group, waiting)
    return {"invite": _invite_view({**inv, "used_at": None, "cancelled_at": None}, _now_iso(), names),
            "token": token, "path": f"/join.html?invite={token}"}


@app.post("/api/people/{person_id}/invites")
def create_invite(person_id: str, body: InviteCreate, request: Request, user: str = Depends(current_user)):
    """"Invite them to use this": a link that hands one of your people over. The token is in THIS response
    and nowhere else, ever."""
    _check(person_id, ID_RE, "person id")
    if via_device_key(request):
        raise HTTPException(status_code=403, detail=claims.REFUSAL_TEXT["screen"])
    row = store.person_row(person_id)
    reason = claims.invite_refusal(account=user, row=row, first_person_id=store.first_person_id(user))
    if reason == "not-yours":
        raise HTTPException(status_code=404, detail="no such person")
    if reason:
        return _refused(reason, 409)
    known = {p["id"] for p in store.list_profiles(user, person_id)}
    if any(not isinstance(d, str) or d not in known for d in body.dashboards or []):
        raise HTTPException(status_code=400, detail="One of those dashboards is not theirs now. Open this again.")
    made = _make_invite(user, person_id, "claim", body, request, exclude=person_id)
    if body.dashboards or body.settings:
        _handover.choose(user, person_id, made["invite"]["id"], body.dashboards, body.settings)
    return made


@app.get("/api/people/{person_id}/handover")
def handover_preview(person_id: str, request: Request, user: str = Depends(current_user)):
    """What would go across if this person were handed over now (handover.py): shown before the link is made."""
    _check(person_id, ID_RE, "person id")
    if via_device_key(request):
        raise HTTPException(status_code=403, detail=claims.REFUSAL_TEXT["screen"])
    owned_person(user, person_id)
    return _handover.preview(user, person_id)


@app.get("/api/people/{person_id}/invites")
def list_invites(person_id: str, user: str = Depends(current_user)):
    """The links still waiting for this person (no tokens), and whether somebody uses it with their own login."""
    _check(person_id, ID_RE, "person id")
    owned_person(user, person_id)
    now = _now_iso()
    names = {p["id"]: p["name"] for p in store.list_people(user)}
    waiting = [_invite_view(i, now, names) for i in store.list_invites(user, person_id, kind="claim")]
    row = store.person_row(person_id) or {}
    joined = row.get("made_by") == "claim" and bool(row.get("home_id"))
    home = store.person_row(row["home_id"]) if joined else None
    return {"invites": [i for i in waiting if i["state"] == "live"], "claimed": joined,
            "by": _inviter_name(home["account_id"]) if home else ""}


@app.delete("/api/people/{person_id}/invites/{invite_id}")
def cancel_invite(person_id: str, invite_id: str, request: Request, user: str = Depends(current_user)):
    _signed_in_only(request, user)
    _check(person_id, ID_RE, "person id")
    _check(invite_id, ID_RE, "invite id")
    owned_person(user, person_id)
    if not store.cancel_invite(user, invite_id):
        raise HTTPException(status_code=404, detail="no such invitation waiting")
    return {"ok": True}


@app.post("/api/connect/invites")
def create_connect_invite(body: InviteCreate, request: Request, user: str = Depends(current_user)):
    """"Connect with someone": a link that connects whoever opens it with you, like friends. Nobody needs
    setting up first. The token is in THIS response and nowhere else."""
    first = store.ensure_default_person(user)
    return _make_invite(user, first, "connect", body, request, exclude=None, family=body.family)


@app.get("/api/connect/invites")
def list_connect_invites(user: str = Depends(current_user)):
    """Your connect links still waiting (no tokens)."""
    now = _now_iso()
    names = {p["id"]: p["name"] for p in store.list_people(user)}
    waiting = [_invite_view(i, now, names) for i in store.list_invites(user, kind="connect")]
    return {"invites": [i for i in waiting if i["state"] == "live"]}


@app.delete("/api/connect/invites/{invite_id}")
def cancel_connect_invite(invite_id: str, request: Request, user: str = Depends(current_user)):
    _signed_in_only(request, user)
    _check(invite_id, ID_RE, "invite id")
    if not store.cancel_invite(user, invite_id):
        raise HTTPException(status_code=404, detail="no such invitation waiting")
    return {"ok": True}


def _unnamed(user: str) -> bool:
    """Nobody has said what this login's own person is called: it would show as "Me" on somebody else's page."""
    first = store.first_person_id(user)
    p = (store.get_person(user, first) or {}) if first else {}
    return (p.get("name") or "").strip().lower() in ("", "me")


def _sign_as(user: str, name: str) -> None:
    """What this login signs its notes with, if it has not chosen yet."""
    try:
        nm = notes.clean_display_name(name)
    except ValueError:
        return
    if nm and not _display_name(user):
        cur = store.get_state(user, ACCOUNT_SCOPE, DISPLAY_NAME_KEY)
        store.put_state(user, ACCOUNT_SCOPE, DISPLAY_NAME_KEY, {"name": nm}, cur.get("version", 0))


def _invite_target(inv: dict) -> tuple[dict | None, str]:
    """(the row handed over or the inviter's "you", '' | 'unknown' | 'claimed')."""
    row = store.person_row(inv["person_id"])
    if not row or row["account_id"] != inv["owner_id"]:
        return None, "unknown"
    if inv.get("kind") == "claim" and row.get("home_id"):
        return row, "claimed"
    return row, ""


@app.post("/api/invites/peek")
def peek_invite(body: InviteToken, request: Request):
    """What the join page shows BEFORE anybody signs in: who sent it, what kind, and which people it shares.
    Holding the link is what lets you see this - names only, never an account. Wrong links count against the
    address."""
    viewer = optional_user(request)
    keys = _invite_throttle_keys(request, viewer)
    if any(_pair_throttled(k, lim) for k, lim in keys):
        raise HTTPException(status_code=429, detail="Too many tries - wait a few minutes.")
    inv = store.invite_by_hash(claims.hash_token(body.token))
    row, why = _invite_target(inv) if inv else (None, "unknown")
    if not inv or why == "unknown":
        for k, _ in keys:
            _pair_miss(k)
        return _refused("unknown", 404)
    state = claims.invite_state(inv, _now_iso())
    out = {"state": state, "text": claims.REFUSAL_TEXT.get(state, ""), "signed_in": bool(viewer),
           "screen": via_device_key(request), "kind": inv.get("kind", "claim")}
    if state == "live":
        owner = inv["owner_id"]
        # Names as the person opening the link may see them: the names on the cards, never the inviter's labels.
        names = {p["id"]: p["name"] for p in store.list_people(owner, profile=True)}
        sender = _inviter_name(owner)
        shares = [{"name": names.get(s["person_id"], ""), "messages": bool(s.get("messages")), "calls": bool(s.get("calls")), "scores": s.get("scores") or [],
                   "sender": s["person_id"] == store.first_person_id(owner)}
                  for s in store.invite_shares(inv) if s.get("person_id") in names]
        out.update({"name": names.get(row["id"], "") if out["kind"] == "claim" else (sender or names.get(row["id"], "")),
                    "from": sender, "expires_at": inv["expires_at"], "shares": shares,
                    "is_inviter": viewer == owner, "claimed": why == "claimed",
                    "needs_name": bool(viewer) and out["kind"] == "connect" and _unnamed(viewer)})
        if out["kind"] == "claim":
            goes = _handover.chosen(owner, inv["person_id"], inv["id"])
            out.update({"dashboards": [d["name"] for d in goes["dashboards"]], "settings": goes["settings"]})
    return out


@app.post("/api/invites/accept")
def accept_invite(body: InviteToken, request: Request, user: str = Depends(current_user)):
    """"Make this mine" (a claim) or "Connect" (a connect link). Signed in, on your own login (not a screen,
    not the inviter's)."""
    keys = _invite_throttle_keys(request, user)
    if any(_pair_throttled(k, lim) for k, lim in keys):
        raise HTTPException(status_code=429, detail="Too many tries - wait a few minutes.")
    inv = store.invite_by_hash(claims.hash_token(body.token))
    if not inv:
        for k, _ in keys:
            _pair_miss(k)
        return _refused("unknown", 404)
    row, why = _invite_target(inv)
    reason = claims.accept_refusal(inv, account=user, now_iso=_now_iso(), target_ok=why != "unknown",
                                   via_screen=via_device_key(request)) or ("claimed" if why == "claimed" else "")
    if reason:
        return _refused(reason, {"unknown": 404, "screen": 403, "own": 403, "signed-out": 401}.get(reason, 409))
    try:
        scores_back = score_pass.clean_games(body.scores_back)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    try:
        called = notes.clean_display_name(body.name) if body.name.strip() else ""
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if called and not NAME_RE.match(called):
        raise HTTPException(status_code=400, detail="Use letters, numbers and spaces in your name.")
    owner = inv["owner_id"]
    # The name on the card (not what the inviter calls them): it may become the claimer's own name just below.
    claimed_name = (store.get_person(owner, inv["person_id"], profile=True) or {}).get("name", "")
    status, made = store.accept_invite(inv["id"], user, messages_back=bool(body.messages_back), scores_back=scores_back,
                                       calls_back=bool(body.calls_back))
    if status != "ok":
        return _refused(status if status in ("claimed", "ended") else "used", 409)
    if called and made["kind"] == "connect" and _unnamed(user):
        store.rename_person(user, made["first"], called)
        _sign_as(user, called)
    _conn_groups.joined(owner, inv["id"], made["link_id"])
    sender = _inviter_name(owner)
    if body.set_up is True and made["first"] == store.first_person_id(user):
        _seats.set(store.get_link(user, owner), made["first"], owner, True)
        _dashboards.set(store.get_link(user, owner), made["first"], owner, body.set_up_dashboards)
        _dashboards.set_built(store.get_link(user, owner), made["first"], owner, body.set_up_built)
    carried = 0
    if made["kind"] == "claim":
        # MOST OF THE WORK ALREADY DONE. A login with no name of its own yet signs its notes with the name it
        # was invited as ("Mom"), rather than "Someone"; its own profile, still called "Me", takes that name
        # too; and the picture and page the inviter made are copied over if it has none. Never over anything
        # somebody chose.
        _sign_as(user, claimed_name)
        mine = store.get_person(user, made["first"]) or {}
        if (mine.get("name") or "").strip().lower() in ("", "me"):
            nm = _display_name(user) or claimed_name
            if nm and NAME_RE.match(nm):
                store.rename_person(user, made["first"], nm)
        store.copy_profile_if_empty(owner, inv["person_id"], user, made["first"])
        # The dashboards and look settings the maker ticked (handover.py). Taking the profile over has already happened,
        # so a copy that fails is logged and said, never a failed join.
        try:
            goes = _handover.chosen(owner, inv["person_id"], inv["id"])
            if goes["dashboards"] or goes["settings"]:
                _room_for(user, 0, "handover")
                carried = _handover.carry(owner, inv["person_id"], goes, user, made["first"])
        except Exception:                                   # noqa: BLE001
            log.exception("handover: a copy failed")
            carried = -1
        _usage.forget(user)
    return {"ok": True, "carried": carried, "kind": made["kind"], "name": claimed_name if made["kind"] == "claim" else sender,
            "from": sender}


def _linked_row(user: str, person_id: str) -> tuple[dict, str, dict]:
    """(your row, the other account, the active connection) for a row a connection put on your page - or the
    404 a row that is not yours, or not from a connection, gets."""
    _check(person_id, ID_RE, "person id")
    row = store.person_row(person_id)
    source = store.person_row(row["source_id"]) if row and row.get("source_id") else None
    if not row or row["account_id"] != user or not row.get("link_id") or not source or source["account_id"] == user:
        raise HTTPException(status_code=404, detail="nothing shared here")
    link = store.get_link(user, source["account_id"])
    if not link or not links.link_is_active(link) or link["id"] != row["link_id"]:
        raise HTTPException(status_code=404, detail="nothing shared here")
    return row, source["account_id"], link


@app.delete("/api/people/{person_id}/link")
def stop_sharing(person_id: str, request: Request, background: BackgroundTasks, user: str = Depends(current_user)):
    """"Stop sharing" on the card of somebody a connection put on your page - either side. It ends the
    connection with that login: what it made goes, on both pages; a person somebody had taken over goes back
    to being the inviter's own (db.unlink).

    THE OTHER SIDE IS TOLD, once, in their own mailbox (come_asks.ENDED): "come here" and the rest stop working, and somebody
    who counted on them should not find that out by asking and getting nothing. A notice that fails does not undo the stop.

    Not from a screen in a room, here and on the two switches below: only somebody signed in (_screen_may_change)."""
    if not _screen_may_change(request, user):
        return _refused("screen-change", 403)
    _row, other, _link = _linked_row(user, person_id)
    them, me = store.first_person_id(other), store.first_person_id(user)
    # Named as THEIR card names me, read before that card goes.
    name = ((_partners(other, them).get(me) or {}).get("name") if them else "") or _inviter_name(user) or notes.SOMEONE
    store.unlink(user, other, broken_by=user)
    try:
        if them:
            data = come_asks.ended_letter(from_name=name, to=them)
            store.append_event(other, person_scope(them), "notify", come_asks.ENDED, data)
            _push.publish(other, f"/api/people/{them}/events/notify")
            background.add_task(_webpush_letter, other, them, come_asks.ENDED, data)
    except Exception:                                   # noqa: BLE001
        log.exception("stop sharing: telling the other side failed")
    return {"ok": True}


@app.put("/api/people/{person_id}/messages")
def link_messages(person_id: str, body: MessagesPut, request: Request, user: str = Depends(current_user)):
    """"Messages from them: on / off": may the login behind this card leave messages for the people of yours
    they have on their page. Yours to switch; theirs is on their card for you."""
    if not _screen_may_change(request, user):
        return _refused("screen-change", 403)
    _row, other, link = _linked_row(user, person_id)
    store.set_link_messages(link["id"], user, other, bool(body.on))
    return {"ok": True, "messages": store.link_messages(link["id"], user, other)}


@app.put("/api/people/{person_id}/calls")
def link_calls(person_id: str, body: MessagesPut, request: Request, user: str = Depends(current_user)):
    """"Calls from them: on / off": may the login behind this card ring the screens of the people of yours they have on their
    page. Read again at each ring. A screen may not change it: it opens a way to a room, as a grant does."""
    if not _screen_may_change(request, user):
        return _refused("screen-change", 403)
    _row, other, link = _linked_row(user, person_id)
    store.set_link_calls(link["id"], user, other, bool(body.on))
    # `who`: everybody of yours it covers, said when it goes on - the invite may have ticked only one of them.
    names = {p["id"]: p["name"] for p in store.list_people(user)}
    return {"ok": True, "calls": store.link_calls(link["id"], user, other),
            "who": [names[p] for p in store.shared_people(link["id"], user, other) if p in names]}


class GroupsPut(BaseModel):
    groups: list
    base_version: int = 0
    apply: list[str] = []        # the groups whose people get the new ticks too: asked in the window, never assumed


class GroupPut(BaseModel):
    group: str = ""
    apply: bool = False          # ...and give them that group's own calls and messages now


@app.get("/api/me/connection-groups")
def get_connection_groups(user: str = Depends(current_user)):
    """This login's groups of the people it is connected with, and how many are in each (connection_groups.py)."""
    return _conn_groups.view(user)


@app.put("/api/me/connection-groups")
def put_connection_groups(body: GroupsPut, request: Request, user: str = Depends(current_user)):
    """All the groups at once: names, ticks, added and removed ones. Signed in only: they say who may ring a room."""
    if not _screen_may_change(request, user):
        return _refused("screen-change", 403)
    try:
        status = _conn_groups.save(user, body.groups, body.base_version)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if status == "conflict":
        return JSONResponse(status_code=409, content={"error": "version_conflict", **_conn_groups.view(user)})
    changed = sum(_conn_groups.apply(user, g) for g in dict.fromkeys(body.apply))
    return {**_conn_groups.view(user), "changed": changed}


@app.put("/api/people/{person_id}/group")
def put_in_group(person_id: str, body: GroupPut, request: Request, user: str = Depends(current_user)):
    """Which of your groups the login behind this card is in ('' for none)."""
    if not _screen_may_change(request, user):
        return _refused("screen-change", 403)
    _row, other, link = _linked_row(user, person_id)
    if body.group and body.group not in {g["id"] for g in _conn_groups.view(user)["groups"]}:
        raise HTTPException(status_code=404, detail="That group is gone. Open this again.")
    _conn_groups.put_in(user, link["id"], body.group)
    if body.apply and body.group:
        _conn_groups.apply(user, body.group, only=link["id"])
    return {"ok": True, "group": body.group, "calls": store.link_calls(link["id"], user, other),
            "messages": store.link_messages(link["id"], user, other)}


@app.put("/api/people/{person_id}/games")
def link_games(person_id: str, body: MessagesPut, request: Request, user: str = Depends(current_user)):
    """"Games with them: on / off": may the login behind this card start a game with yours. Yours to switch, as messages are."""
    if not _screen_may_change(request, user):
        return _refused("screen-change", 403)
    _row, other, link = _linked_row(user, person_id)
    store.set_link_games(link["id"], user, other, bool(body.on))
    return {"ok": True, "games": store.link_games(link["id"], user, other)}


# ---- "COME HERE", TO SOMEBODY WITH THEIR OWN LOGIN (come_asks.py, row 2.831, beta) ----------------------------------
_come_limit = notes.RateLimit(limit=come_asks.LIMIT, window=come_asks.WINDOW_S)


class ComeKeepPut(BaseModel):
    ask: bool | None = None         # I am their parent or guardian: ask to look after it (True), or end that (False)
    answer: bool | None = None      # ...and their answer, from their own login


def _come_ask_view(user: str, other: str, link: dict, source: dict) -> dict:
    """Both ways, for the card: may they ask me, and may I ask THEM (the one person this card is)."""
    caps = store.come_caps(link["id"])
    theirs = come_asks.state(caps, owner=other, other=user, person=source["id"])
    if source.get("home_id"):                   # they use another login now: this card reaches nobody (_other_side)
        theirs = {"on": False, "asked": False, "kept": False}
    return {"come_mine": come_asks.state(caps, owner=user, other=other), "come_theirs": theirs}


def _pass_come_ask(user: str, person_id: str, kind: str, data, background: BackgroundTasks) -> dict | None:
    """An ask put on the card of somebody whose profile is on another login, or their answer to one: into the mailbox their
    own screens read. None for every other letter, which is kept as before. What travels is written by come_asks.py."""
    row = store.person_row(person_id)
    if not row or not row.get("source_id") or not row.get("home_id") or not isinstance(data, dict):
        return None
    sender = data.get("from") if isinstance(data.get("from"), str) else ""
    mine = store.person_row(sender) if ID_RE.match(sender) else None
    if not mine or mine["account_id"] != user:
        mine = None
    answering = kind == come_asks.REPLY and mine is not None and come_asks.answers_one(
        store.list_events(user, person_scope(sender), "notify", 50)["events"], data.get("re"), person_id)
    if not answering and kind != come_asks.KIND:
        return None
    side = _other_side(user, row)
    if not side or side[2] is None:
        raise HTTPException(status_code=409, detail=come_asks.GONE)
    account, person, link = side
    says = come_asks.state(store.come_caps(link["id"]), owner=account, other=user, person=person)
    if not answering and not says["on"]:
        raise HTTPException(status_code=403, detail=come_asks.OFF)
    if not _come_limit.hit(f"{user}|{person_id}"):
        raise HTTPException(status_code=429, detail=come_asks.TOO_MANY)
    # Who it is from, as THEY know them: their own card and name for the person asking; for somebody they have no card for,
    # the login's own person, whose card the connection made. The answer goes back through that card.
    # ONLY SOMEBODY THIS LOGIN LOOKS AFTER may be named (`_two_people_me`'s rule): `sender` is the page's word, and an id from
    # another login, or this login's own card for somebody on one, would put a third person's name on the ask.
    cards_there = _partners(account, person)
    me = mine["id"] if mine and not mine.get("home_id") else ""
    known = cards_there.get(me) or cards_there.get(store.first_person_id(user) or "") or {}
    who = {"from_card": known.get("card") or "", "from_name": known.get("name") or _inviter_name(user) or notes.SOMEONE, "to": person}
    try:
        out = (come_asks.answer_letter(answer=data.get("answer"), **who) if answering
               else come_asks.letter(always=says["kept"], **who))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    adding = _event_size(account, person_scope(person), "notify", kind, out)
    _room_for(user, adding, "come ask")          # quota.py rule 2: it counts against whoever sent it
    got = store.append_event(account, person_scope(person), "notify", kind, out)
    _usage.added(user, adding)
    _push.publish(account, f"/api/people/{person}/events/notify")
    background.add_task(_webpush_letter, account, person, kind, out)
    # `answer_to`: whose mailbox HERE the answer will come to, so the screen that asked can watch for it (client ask_light.js).
    back = me if cards_there.get(me) else store.first_person_id(user) or ""
    return {"id": got["id"], "kind": kind, "created_at": got["created_at"], "data": {"to": person_id, **({} if answering else {"answer_to": back})}}


def _come_ask_changed(link: dict, user: str, other: str) -> dict:
    caps = store.come_caps(link["id"])
    return {"ok": True, "mine": come_asks.state(caps, owner=user, other=other)}


@app.put("/api/people/{person_id}/come-asks")
def put_come_asks(person_id: str, body: MessagesPut, request: Request, user: str = Depends(current_user)):
    """The switch "Come here" from them, on or off. Mine to switch, except while a parent or guardian I said yes to looks after it."""
    if via_device_key(request):
        return _refused("screen", 403)
    _row, other, link = _linked_row(user, person_id)
    if not body.on and come_asks.state(store.come_caps(link["id"]), owner=user, other=other)["kept"]:
        raise HTTPException(status_code=409, detail=come_asks.KEPT_SAYS)
    for p in store.shared_people(link["id"], user, other):
        store.set_link_switch(link["id"], p, come_asks.CAP, other, bool(body.on))
    return _come_ask_changed(link, user, other)


@app.put("/api/people/{person_id}/come-keep")
def put_come_keep(person_id: str, body: ComeKeepPut, request: Request, user: str = Depends(current_user)):
    """A parent or guardian asks to look after somebody's "come here" switch, or ends it (`ask`); the person says yes or no
    from their own login (`answer`). Neither from a screen in a room."""
    if via_device_key(request):
        return _refused("screen", 403)
    row, other, link = _linked_row(user, person_id)
    lid = link["id"]
    if body.ask is not None:
        side = _other_side(user, row)
        if not side or side[2] is None:
            raise HTTPException(status_code=409, detail=come_asks.GONE)
        person = side[1]
        kept = come_asks.state(store.come_caps(lid), owner=other, other=user, person=person)["kept"]
        if not (body.ask and kept):
            store.set_link_switch(lid, person, come_asks.WANTED, user, bool(body.ask))
        if not body.ask:                        # the switch itself is theirs again, and stays as it was: on
            store.set_link_switch(lid, person, come_asks.KEPT, user, False)
    elif body.answer is not None:
        asked = [p for acct, p, cap, who in store.come_caps(lid) if acct == user and who == other and cap == come_asks.WANTED]
        if not asked:
            raise HTTPException(status_code=409, detail=come_asks.NOT_ASKED)
        for p in asked:
            if body.answer:
                store.set_link_switch(lid, p, come_asks.KEPT, other, True)
                store.set_link_switch(lid, p, come_asks.CAP, other, True)
            store.set_link_switch(lid, p, come_asks.WANTED, other, False)
    return _come_ask_changed(link, user, other)


# ---- THE GAME JAM'S VOTES, ADDED UP (game_jam.py, row 2.767, beta). Voting itself is a write to the person's own row.
@app.get("/api/jam/votes")
def jam_votes(user: str = Depends(current_user)):
    """How many people want each jam game kept, and how many have voted. Numbers only, never who."""
    return game_jam.tally(store.jam_votes(game_jam.VOTES_KEY))


# ---- GAME SCORES, PASSED WHEN YOU PLAY (score_pass.py, row 2.727, beta) -------------------------------------------
# Two doors: the switches on a connected person's card, and the one a device knocks on when a round is finished.
class ScoreGamesPut(BaseModel):
    games: list = []
    person: str | None = None        # which of your own people; yourself when left out


class ScorePass(BaseModel):
    game: str = ""
    summary: dict | None = None      # None: nothing new of mine, only what is waiting
    got: list[str] = []              # letters this device has now


# SIXTY A MINUTE per login: a finished round is two requests, and several of one login's screens may play at once.
_score_limit = notes.RateLimit(limit=60, window=60.0)


def _score_person(user: str, person_id: str | None) -> dict:
    """One of your own people whose profile lives here (theirs are the scores), or the 404 anybody else's gets."""
    pid = person_id or store.first_person_id(user) or ""
    _check(pid, ID_RE, "person id")
    row = store.person_row(pid)
    if not row or row["account_id"] != user or row.get("home_id"):
        raise HTTPException(status_code=404, detail="no such person")
    return row


def _score_view(user: str, person_id: str, me: str | None) -> dict:
    _row, other, link = _linked_row(user, person_id)
    mine = store.score_games(link["id"], user, other, _score_person(user, me)["id"])
    theirs = store.score_games(link["id"], other, user)
    return {"games": [{"id": g, "title": t, "mine": g in mine, "theirs": g in theirs} for g, t in score_pass.GAMES.items()]}


@app.get("/api/people/{person_id}/scores")
def score_games(person_id: str, person: str | None = None, user: str = Depends(current_user)):
    """The card's window: each game that can share scores, whether you share yours, and whether they share theirs."""
    return _score_view(user, person_id, person)


@app.put("/api/people/{person_id}/scores")
def set_score_games(person_id: str, body: ScoreGamesPut, request: Request, user: str = Depends(current_user)):
    if via_device_key(request):
        return _refused("screen", 403)
    _row, other, link = _linked_row(user, person_id)
    me = _score_person(user, body.person)
    try:
        games = score_pass.clean_games(body.games)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    store.set_score_games(link["id"], me["id"], other, games)
    return _score_view(user, person_id, me["id"])


@app.post("/api/people/{person_id}/score-pass")
def pass_scores(person_id: str, body: ScorePass, user: str = Depends(current_user)):
    """A round is finished: leave my summary for everybody who shares this game with me and whom I share it with, and
    hand over theirs. `with` is who that is now, so a device forgets the scores of anybody who stopped."""
    me = _score_person(user, person_id)
    if not _score_limit.hit(user):
        raise HTTPException(status_code=429, detail="That is a lot of scores in a minute. Try again soon.")
    now = datetime.now(timezone.utc)
    try:
        score_pass.capability(body.game)
        summary = None if body.summary is None else score_pass.clean_summary(body.summary, today=now.date())
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    store.drop_scores(user, [i for i in body.got[:50] if ID_RE.match(i)], score_pass.waited_too_long(now))
    partners = store.score_partners(user, me["id"], body.game)
    if summary and partners:
        store.leave_scores(me["id"], partners, body.game, summary)
    cards = {r["home_id"]: r for r in store.people_rows(user) if r.get("home_id")} if partners else {}

    def who(p: dict) -> dict:
        card = cards.get(p["person"])
        return {"id": card["id"], "name": claims.seen_name(card, card["home_name"])} if card else \
            {"id": p["link_id"], "name": _inviter_name(p["account"]) or "Someone"}
    people = {p["person"]: who(p) for p in partners}
    waiting = store.waiting_scores(user, sorted({p["link_id"] for p in partners}), body.game)
    return {"with": list(people.values()),
            "scores": [{"id": w["id"], "from": people[w["from"]]["id"], **w["data"]} for w in waiting if w["from"] in people]}


# ---- "SET THINGS UP FOR ME": levels and look, one of each, seen from both logins (seats.py, row 2.747, beta) -------------
class SetUpPut(BaseModel):
    on: bool
    dashboards: bool | None = None       # nothing said: as it was
    built: bool | None = None            # what I built, where a panel on one of them shows it. The same


def _set_up_view(user: str, other: str, link: dict) -> dict:
    first = store.first_person_id(user)
    return {"on": _seats.on(link, first, other), "dashboards": _dashboards.on(link, first, other), "built": _dashboards.built_on(link, first, other), "name": _inviter_name(other),
            "set_me_up": _seats.made_by(first, other), "changes": _seats.changes(user, first, other)}


@app.get("/api/people/{person_id}/set-up")
def get_set_up(person_id: str, user: str = Depends(current_user)):
    """The card's window, on the login of the person it is about: whether it is on, and what was changed from there."""
    _row, other, link = _linked_row(user, person_id)
    return _set_up_view(user, other, link)


@app.put("/api/people/{person_id}/set-up")
def put_set_up(person_id: str, body: SetUpPut, request: Request, user: str = Depends(current_user)):
    """Let whoever is behind this card set things up for ME, or stop it. Only my own login says so, never a screen."""
    if via_device_key(request):
        return _refused("screen", 403)
    _row, other, link = _linked_row(user, person_id)
    first = store.first_person_id(user)
    _seats.set(link, first, other, body.on)
    if body.dashboards is not None:
        _dashboards.set(link, first, other, body.dashboards)
    if body.built is not None:
        _dashboards.set_built(link, first, other, body.built)
    for key in sorted(seats.SHARED_ROWS | {seats.MIXED_ROW}):
        for h in store.holders_of(first):
            if h["account_id"] == other:
                _push.publish(other, f"/api/people/{h['id']}/state/{key}")
    return _set_up_view(user, other, link)


class AiSharePut(BaseModel):
    asks: bool | None = None
    chat: bool | None = None
    asks_cap_usd: float | None = None
    chat_cap_usd: float | None = None


def _ai_share_view(user: str, other: str) -> dict:
    asks = _asks.status(user)
    return {**_shares.settings(user, other), "name": _inviter_name(other), "key_set": asks["key_set"],
            "making": asks["settings"]["making"], "worst_usd": asks["worst_usd"],
            "month_cap_usd": asks["settings"]["monthly_cap_usd"], "daily_cap_usd": asks["daily_cap_usd"]}


@app.get("/api/people/{person_id}/ai")
def ai_share(person_id: str, request: Request, user: str = Depends(current_user)):
    """"Let them use my AI" for the login behind this card: the owner's window. Not for a screen: it is about their money."""
    _not_a_screen(request)
    _row, other, _link = _linked_row(user, person_id)
    return _ai_share_view(user, other)


@app.put("/api/people/{person_id}/ai")
def set_ai_share(person_id: str, body: AiSharePut, request: Request, user: str = Depends(current_user)):
    _not_a_screen(request)
    _row, other, _link = _linked_row(user, person_id)
    try:
        _claude_do(lambda: _shares.set(user, other, body.model_dump()))
    except ai_sharing.Bad as e:
        raise HTTPException(status_code=400, detail=str(e))
    return _ai_share_view(user, other)


# ---- ALPHA (alpha_stage.py, row 2.716): modules only some logins are shown ----------------------------------------
class AlphaMove(BaseModel):
    alpha: bool


class AlphaGive(BaseModel):
    on: bool


def _alpha_view(request: Request, user: str | None) -> dict:
    manage = bool(user) and site_owner.is_site_owner(request, user)
    return {"stages": _alpha.moved(), "access": _alpha.sees(request, user), "manage": manage,
            **({"fixed": sorted(_alpha.fixed)} if manage else {})}


def _alpha_owner(request: Request, user: str) -> str:
    """The site's owner asking, as a person (not by a screen's key alone), or 403."""
    who = site_owner.owner_status(request, user)[0]
    if not who:
        raise HTTPException(status_code=403, detail=alpha_stage.SAY_NOT_OWNER)
    return who


@app.get("/api/alpha")
def get_alpha(request: Request):
    """Which modules an owner moved in or out of alpha, and whether whoever asks sees them. Answers a visitor too."""
    return _alpha_view(request, optional_user(request))


@app.put("/api/alpha/modules/{type_}")
def move_alpha(type_: str, body: AlphaMove, request: Request, user: str = Depends(current_user)):
    who = _alpha_owner(request, user)
    try:
        _alpha.move(who, type_, body.alpha)
    except alpha_stage.Bad as e:
        raise HTTPException(status_code=400, detail=str(e))
    return _alpha_view(request, user)


@app.put("/api/people/{person_id}/alpha")
def give_alpha(person_id: str, body: AlphaGive, request: Request, user: str = Depends(current_user)):
    """Alpha access for the login behind this card. The card has to be the owner's own."""
    if _alpha_owner(request, user) != user:
        raise HTTPException(status_code=403, detail=alpha_stage.SAY_NOT_OWNER)
    _row, other, _link = _linked_row(user, person_id)
    try:
        _alpha.give(user, other, body.on)
    except alpha_stage.Bad as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {"alpha": _alpha.given(user, other)}


# ---- ONE CARD AT A TIME (claims.py, the section of that name) ---------------------------------------------------
# "Shared with" (first built as "Who has this card") and "Stop sharing with Jamie" for the account that looks after a profile; "Remove just this
# card" for an account holding one. Each refuses a screen in a room (they are a phone's or computer's), and each
# answers somebody else's person with the same 404 as no person at all.
def _holders_view(user: str, home: dict) -> list[dict]:
    """Who holds this profile: each by THAT login's own name, never what they call the person (claims.py argues
    it); a login this account is not connected with is nameless, with who it came through."""
    out = []
    names: dict[str, str] = {}

    def name_of(acct: str) -> str:
        if acct not in names:
            names[acct] = _inviter_name(acct)
        return names[acct]

    for h in store.holders_of(home["id"]):
        acct = h["account_id"]
        if acct == user:
            continue
        source = store.person_row(h["source_id"]) if h.get("source_id") else None
        via = source["account_id"] if source and source["account_id"] not in (acct, user) else None
        connected = links.linked(store.get_link(user, acct), user, acct)
        stop = claims.holder_refusal(h, link_rows=store.count_link_rows(acct, h.get("link_id")))
        out.append({"id": h["id"], "name": name_of(acct) if connected else "", "through": name_of(via) if via else "",
                    "joined": h.get("made_by") == "claim", "stop": stop, "text": claims.REFUSAL_TEXT.get(stop, "")})
    out.sort(key=lambda x: (not x["name"], x["name"].lower(), x["through"].lower()))
    return out


@app.get("/api/people/{person_id}/holders")
def list_holders(person_id: str, request: Request, user: str = Depends(current_user)):
    """"Shared with": the other logins holding this profile you look after. Readable only by you."""
    _check(person_id, ID_RE, "person id")
    if via_device_key(request):
        return _refused("screen", 403)
    row = store.person_row(person_id)
    if not row or row["account_id"] != user:
        raise HTTPException(status_code=404, detail="no such person")
    if row.get("home_id"):
        return _refused("not-home-list", 409)
    return {"holders": _holders_view(user, row)}


@app.delete("/api/people/{person_id}/holders/{holder_id}")
def unshare_holder(person_id: str, holder_id: str, request: Request, user: str = Depends(current_user)):
    """"Stop sharing with Jamie": Jamie's card for this one profile comes off their page, with the permissions that
    came with it. The connection stays (db.drop_held_row)."""
    _check(person_id, ID_RE, "person id")
    _check(holder_id, ID_RE, "card id")
    if via_device_key(request):
        return _refused("screen", 403)
    home, holder = store.person_row(person_id), store.person_row(holder_id)
    rows = store.count_link_rows(holder["account_id"], holder.get("link_id")) if holder else 0
    reason = claims.unshare_refusal(actor=user, home=home, holder=holder, link_rows=rows)
    if reason == "missing":
        raise HTTPException(status_code=404, detail="no such card")
    if reason:
        return _refused("not-home-list" if reason == "not-home" else reason, 409)
    store.drop_held_row(holder_id, keep_if_screens=True)
    return {"ok": True}


@app.delete("/api/people/{person_id}/card")
def remove_card(person_id: str, request: Request, user: str = Depends(current_user)):
    """"Remove just this card": one card a connection put on your page goes, with the permissions that came with
    it; the connection stays."""
    _check(person_id, ID_RE, "person id")
    if via_device_key(request):
        return _refused("screen", 403)
    row = store.person_row(person_id)
    mine = bool(row) and row["account_id"] == user
    reason = claims.remove_card_refusal(
        actor=user, row=row, first_person_id=store.first_person_id(user),
        screens=store.count_person_screens(user, person_id) if mine else 0,
        link_rows=store.count_link_rows(user, row.get("link_id")) if mine else 0)
    if reason == "missing":
        raise HTTPException(status_code=404, detail="no such person")
    if reason:
        return _refused(reason, 409)
    if store.drop_held_row(person_id, keep_if_screens=False) != "removed":
        return _refused("screens", 409)
    return {"ok": True}


# ------------------------------------------------------------ CLAUDE, ON THIS ACCOUNT
# Mike, 2026-10-03: an optional Claude backend for ONE account's own use, "not something where I have
# to pay for everyone". The rules - the key box, the cap, the request and reply shapes - are in
# claude_ai.py and tested alone (test_claude_ai.py); these routes are the doors.
#
# WHO: `current_user` - the account. Its screens (device keys) and its own sign-ins may READ the status
# and TALK; only a signed-in device may CHANGE the key or settings (`_not_a_screen`). Another account
# has its own (empty) rows and can never name this one's: nothing here takes an account id from a URL
# or a body, so there is no id to guess.
_claude = claude_ai.ClaudeAccounts(store, keybox=claude_ai.KeyBox.from_env())
_alpha = alpha_stage.Alpha(store)         # which modules are in alpha, and which logins see them
_shares = ai_sharing.AiShares(store)      # "Let them use my AI": one login's Claude, lent to a connected one
# A STUCK LOOP MUST NOT SPEND THE DAY IN A MINUTE. Twenty messages a minute per account: a person
# talking manages perhaps six; a retry loop or a screen answering itself would do hundreds. The daily
# cap still bounds the money; this bounds the speed. In process, same honest limit as notes.RateLimit.
_claude_limit = notes.RateLimit(limit=20, window=60.0)


class ClaudeKeyPut(BaseModel):
    key: str = ""


class ClaudeSettingsPut(BaseModel):
    chat_model: str | None = None
    quiz_model: str | None = None
    daily_cap_usd: float | None = None


def _not_a_screen(request: Request) -> None:
    if via_device_key(request):
        raise HTTPException(status_code=403, detail="Change the Claude settings from your own phone or "
                                                    "computer, signed in - not from a screen.")


def _claude_do(fn):
    try:
        return fn()
    except claude_ai.NotSetUp as e:
        raise HTTPException(status_code=404, detail=str(e))
    except claude_ai.Refused as e:
        raise HTTPException(status_code=e.status, detail=e.detail)


@app.get("/api/ai/claude")
def claude_status(user: str = Depends(current_user)):
    """Set or not, the key's last four characters, the models, today's spend against the cap. NEVER
    the key itself - not here, not anywhere, once it is saved."""
    st = _claude_do(lambda: _claude.status(user))
    lender = None if st["key_set"] else _shares.grantor(user, "chat")
    if lender:
        # Whose, and which model answers. Nothing about their key, their limits or what they spend.
        st["shared"] = {"by": _inviter_name(lender) or "somebody you are connected with",
                        "chat_model": _claude.settings(lender)["chat_model"]}
    return st


@app.put("/api/ai/claude/key")
def claude_set_key(body: ClaudeKeyPut, request: Request, user: str = Depends(current_user)):
    _not_a_screen(request)
    return _claude_do(lambda: _claude.set_key(user, body.key))


@app.delete("/api/ai/claude/key")
def claude_clear_key(request: Request, user: str = Depends(current_user)):
    _not_a_screen(request)
    return _claude_do(lambda: _claude.clear_key(user))


@app.put("/api/ai/claude/settings")
def claude_set_settings(body: ClaudeSettingsPut, request: Request, user: str = Depends(current_user)):
    _not_a_screen(request)
    return _claude_do(lambda: _claude.set_settings(user, body.model_dump()))


@app.post("/api/ai/claude/check")
def claude_check(user: str = Depends(current_user)):
    """Does the saved key work? Asks Anthropic for one model's details, which is not billed."""
    return _claude_do(lambda: _claude.check_key(user))


@app.post("/api/ai/claude/chat")
def claude_chat(body: dict = Body(...), user: str = Depends(current_user)):
    """nimrod_ai.js's request (messages with the system prompt first, plus `actions`: the allow-list)
    -> `{ok, text, ...}`, the same shape ai.js's `chat` resolves to. Text only. Actions come back as
    `[[name arg]]` lines and still only run on a press in the browser."""
    if not _claude_limit.hit(user):
        raise HTTPException(status_code=429, detail="That is a lot of messages in a minute - wait a moment.")
    lender = None if _claude.has_key(user) else _shares.grantor(user, "chat")
    if lender:
        return _claude_do(lambda: _shared_chat(user, lender, body))
    return _claude_do(lambda: _claude.chat(user, body))


def _shared_chat(user: str, lender: str, body: dict) -> dict:
    """One reply through a connected login's Claude (ai_sharing.py). It counts toward their day and toward the limit they set
    for this login; what is sent back, a refusal included, says nothing of theirs in dollars."""
    cap = _shares.settings(lender, user)["chat_cap_usd"]
    today = lambda: _shares.settings(lender, user)["chat_today_usd"]  # noqa: E731
    try:
        out = _claude.chat(lender, body, room=((lender, user), today, cap, lambda usd: _shares.add_chat(lender, user, usd)))
    except claude_ai.NotSetUp:
        raise claude_ai.NotSetUp("The Claude shared with you is not set up any more.")
    except claude_ai.Refused as e:
        if e.status == 400:
            raise                             # what was sent could not be read: this login's own to know
        who = _inviter_name(lender) or "The person sharing it"
        raise claude_ai.Refused(e.status, "The Claude shared with you is not answering just now, or has reached its limit for "
                                          f"today. {who} can check it.")
    out["spent_today_usd"] = round(today(), 4)
    out["daily_cap_usd"] = cap
    return out


# ------------------------------------------------------------ review by playing (pack_reviews.py)
# Mike, 2026-10-03, about AI-written question packs: "Can I just play through and pass them?"
# Which packs wait for review (packs_review/, then packs_local/), and the ACCOUNT's review log: one
# append-only stream in the reserved `_account` scope, so a question passed on a phone counts on every
# screen of the account - and on no other account's. Screens may write (reviewing is done at a screen,
# often beside the person playing); WHO and WHEN are stamped here, never taken from the browser.
REVIEW_FOLDERS = [CLIENT_DIR / "packs_review", CLIENT_DIR / "packs_local"]
REVIEWS_PATH = "/api/account/reviews"
REVIEWS_MAX_LIMIT = 5000      # a few rows per question, 200-question packs: room for several packs' history


@app.get("/api/packs/unreviewed")
def packs_unreviewed(user: str = Depends(current_user)):
    # (row 2.710) This login's own asked-for packs first (ask_more.py): somebody is waiting for those.
    return {"packs": _asks.listing(user) + pack_reviews.list_unreviewed(REVIEW_FOLDERS)}


# ------------------------------------------------------------ "Ask for more" (ask_more.py, row 2.710)
# Anybody on the login may ASK, from a screen too. Only a signed-in phone or computer may say yes, or change what may be
# spent (`_not_a_screen`), for the same reason as the Claude settings: it is the account owner's money.
_asks = ask_more.AskMore(store, _claude, shares=_shares, name_of=lambda a: _inviter_name(a))
_asks_limit = notes.RateLimit(limit=10, window=60.0)   # a stuck button; nobody asks for ten things in a minute


class AskSettingsPut(BaseModel):
    approve: bool | None = None
    making: bool | None = None
    monthly_cap_usd: float | None = None


def _asks_do(fn):
    try:
        return _claude_do(fn)
    except ask_more.Bad as e:
        raise HTTPException(status_code=400, detail=str(e))
    except KeyError:
        raise HTTPException(status_code=404, detail="That request is not here any more.")


@app.get("/api/account/asks")
def asks_list(request: Request, user: str = Depends(current_user)):
    return {**_asks.status(user), "can_answer": not via_device_key(request)}


@app.post("/api/account/asks")
def asks_add(request: Request, body: dict = Body(...), user: str = Depends(current_user)):
    if not _asks_limit.hit(user):
        raise HTTPException(status_code=429, detail="That is a lot of requests in a minute. Wait a moment.")
    _storage_line_content("ask", body)
    by = "a screen" if via_device_key(request) else (_display_name(user) or "the account owner")
    if body.get("person"):
        who = store.get_person(user, str(body["person"]))
        by = ((who or {}).get("name") or "").strip() or by      # the server's name for them, never the browser's
    _room_for(user, 1000, "ask")           # a request is under 500 bytes; twice that, so the check errs high
    return _asks_do(lambda: _asks.add(user, body, by=by))


@app.put("/api/account/asks/settings")
def asks_settings(body: AskSettingsPut, request: Request, user: str = Depends(current_user)):
    _not_a_screen(request)
    return _asks_do(lambda: _asks.set_settings(user, body.model_dump()))


@app.post("/api/account/asks/refresh")
def asks_refresh(request: Request, user: str = Depends(current_user)):
    """Bring in what is finished and send what was waiting for room."""
    _not_a_screen(request)
    _asks_do(lambda: _asks.refresh(user))
    return {**_asks.status(user), "can_answer": True}


@app.post("/api/account/asks/{ask_id}/{what}")
def asks_answer(ask_id: str, what: str, request: Request, user: str = Depends(current_user)):
    _not_a_screen(request)
    if what not in ("yes", "no", "done"):
        raise HTTPException(status_code=404, detail="no such answer")
    return _asks_do(lambda: _asks.answer(user, ask_id, what))


@app.get("/api/account/asks/{ask_id}/pack")
def asks_pack(ask_id: str, user: str = Depends(current_user)):
    got = _asks.pack(user, ask_id)
    if not got:
        raise HTTPException(status_code=404, detail="no such pack")
    return got


def _review_for_guest(user: str, kind: str, data: dict) -> None:
    """A pack made for a connected login (ai_sharing.py) can be checked by the login whose AI wrote it: the same verdict goes
    on the other login's log, signed with this login's name. A question passed here is then ready there. It counts against
    THIS login's room, the one that wrote it (quota.py rule 2), by the `principal_id` on the row."""
    pack = str(data.get("pack") or "")
    guest = _asks.guest_of(user, pack.removeprefix("review:asked-")) if pack.startswith("review:asked-") else None
    if not guest:
        return
    row = {**{k: v for k, v in data.items() if k not in ("person", "via")},
           "by": _inviter_name(user) or "somebody you are connected with"}
    try:
        size = _event_size(guest, ACCOUNT_SCOPE, pack_reviews.REVIEW_STREAM, kind, row, user, "human")
        _room_for(user, size, "review")
    except HTTPException:                     # no room for a second copy: this login's own review is saved all the same
        return
    store.append_event(guest, ACCOUNT_SCOPE, pack_reviews.REVIEW_STREAM, kind, row, principal_id=user, principal_type="human")
    _usage.added(user, size)
    _push.publish(guest, REVIEWS_PATH)


@app.get(REVIEWS_PATH)
def list_reviews(limit: int = 1000, user: str = Depends(current_user)):
    got = store.list_events(user, ACCOUNT_SCOPE, pack_reviews.REVIEW_STREAM,
                            max(1, min(int(limit), REVIEWS_MAX_LIMIT)))
    for e in got["events"]:                   # a login's id is never sent to another; `by` says who it was
        if e.get("principal_id") != user:
            e["principal_id"] = None
    return got


@app.post(REVIEWS_PATH)
def append_review(body: EventPost, request: Request, user: str = Depends(current_user)):
    try:
        data = pack_reviews.clean_review(body.kind, body.data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    _storage_line_content("review", data)
    if data.get("person"):
        # "Who is reviewing" (the review page): one of THIS login's people, named from the server's row.
        who = store.get_person(user, data["person"])
        if who is None:
            raise HTTPException(status_code=400, detail="that person is not on this login")
        data["by"] = (who.get("name") or "").strip() or "somebody on this login"
        if via_device_key(request):
            data["via"] = "a screen"
    else:
        data["by"] = "a screen" if via_device_key(request) else (_display_name(user) or "the account owner")
    data["at"] = _now_iso()
    adding = _event_size(user, ACCOUNT_SCOPE, pack_reviews.REVIEW_STREAM, body.kind, data)
    _room_for(user, adding, "review")
    result = store.append_event(user, ACCOUNT_SCOPE, pack_reviews.REVIEW_STREAM, body.kind, data)
    _usage.added(user, adding)
    _push.publish(user, REVIEWS_PATH)
    _review_for_guest(user, body.kind, data)
    return result


# --------------------------------------------------------------------- server push (SSE)
# "This URL has new data" — nothing more. See push.py for the full reasoning: the
# 2026-08-10 decision was "server push = SSE, not WebSocket," and state.js/events.js's
# polling loops have said "interim... until this lands" since the day they were written.
_push = PushHub()


def _ai_changed(account: str, pid: str, path: str) -> None:
    sc = _dashboards.screen(account, pid) if pid else None
    if sc:
        _screen_changed(sc, path)
    else:
        _push.publish(account, path)


def _ai_removed(account: str, type_: str) -> None:
    _alpha.note_removed(account, type_)
    _usage.forget(account)


_ai_access = ai_access.AiAccess(store, ACCOUNT_SCOPE, person_scope, moved=lambda: _alpha.moved(), room=_room_for,
                                changed=_ai_changed, removed=_ai_removed)
_team_links = team_connections.TeamConnections(store, ACCOUNT_SCOPE)
_stream_tickets = StreamTickets()


@app.post("/api/stream/ticket")
def stream_ticket(request: Request, user: str = Depends(current_user)):
    """Trade ordinary HTTP auth for something an EventSource CAN carry — it sends no
    custom headers at all, so a kiosk's X-Device-Key has no way onto the connection
    directly. Same shape as /api/drive/ticket/{person_id}, scoped to the account instead
    of one person — see push.py's StreamTickets for why that is a different class."""
    return {"ticket": _stream_tickets.issue(user, sign_in=sign_in_id(request)), "expires_in": 30}


# ---- THE TO-DO LIST FROM THE HELPER ON THIS COMPUTER (row 2.902) ---------------------------------------------------------
# The Nimrod helper can read a list out to a page in a browser that has not been shown the folder. It cannot see who is signed in,
# so the page gets a pass here, and the helper asks here, with its own key, whether the pass is from the account it belongs to.
# Single use, gone in seconds, in memory only. The list itself never comes here.
_list_passes = StreamTickets()


class ListPass(BaseModel):
    helper_pass: str = ""


@app.post("/api/helper/list-pass")
def list_pass(request: Request, user: str = Depends(current_user)):
    """For a page somebody is signed in on. Not for a screen's own key: anybody in the room can be at that screen."""
    if not signed_in_here(request, user):
        raise HTTPException(status_code=403, detail="for somebody signed in here")
    return {"pass": _list_passes.issue(user)}


@app.post("/api/helper/list-pass/check")
def list_pass_check(body: ListPass, request: Request, user: str = Depends(current_user)):
    """For the helper: is this pass from the account my key belongs to? Says only yes or no, and uses the pass up."""
    if not via_device_key(request):
        raise HTTPException(status_code=403, detail="for a helper's key")
    return {"ok": _list_passes.redeem(body.helper_pass) == user}


@app.get("/api/stream")
async def stream(request: Request, t: str = ""):
    tk = _stream_tickets.redeem_ticket(t)
    user = tk.user if tk else None
    conn = _open.open(tk.sign_in) if tk else None
    if conn and not await _still_signed_in(conn):
        _open.leave(conn)
        user = None
    if not user:
        # Same reasoning as drive_socket's 4401: a plain 401 lets the client tell "the
        # ticket went stale, get another" apart from "the network died," and retry the
        # right one instead of guessing.
        raise HTTPException(status_code=401, detail="stream ticket invalid or expired")
    q = _push.subscribe(user)
    async def gen():
        try:
            # A retry hint up front, and a comment line whenever nothing has happened for
            # a while — EventSource ignores lines starting with `:`, but an entirely
            # silent response is indistinguishable from a dead one to a proxy in between,
            # and some will close an idle connection they assume nobody is using.
            yield "retry: 3000\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    url = await conn.next(asyncio.wait_for(q.get(), timeout=15))
                    yield f"data: {url}\n\n"
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
                except SignedOut:
                    break
        finally:
            _open.leave(conn)
            _push.unsubscribe(user, q)
    return StreamingResponse(gen(), media_type="text/event-stream")


# --------------------------------------------------------------- the demo photo listing
#
# *** THE SAMPLE PHOTOS ARE WHATEVER IS IN THE FOLDER. ***
#
# G13, Mike: the samples should be *"pictures of Nimrod the cat, not abstract dots. Mike has
# them, and it explains the name."* The photos are his to add and I do not have them — but the
# only reason adding them was more than a drag-and-drop is that `demo-media/list` was a JSON file
# somebody had to hand-edit alongside the images, with a `name`, a `size` and a `count` that
# nothing checked. A listing written by hand next to the files it describes is a listing that
# goes stale, and the way anybody finds out is a demo photo that 404s in front of a stranger.
#
# So it is generated by walking the directory, exactly like `/api/dev/client-modules` and for
# the same reason. **Dropping `nimrod-01.jpg` into `web/client/demo-media/files/` is now the
# whole job**, and the caption comes from the filename: `nimrod-on-the-windowsill.jpg` reads as
# "Nimrod on the windowsill".
#
# Registered before the static mount so it wins over the checked-in `list` file, and it FALLS
# BACK to that file if the directory cannot be read — a demo kiosk on the landing page losing
# its pictures because of a filesystem error would be the first thing a stranger sees.
DEMO_MEDIA = CLIENT_DIR / "demo-media"
DEMO_EXT = {
    ".jpg": "image", ".jpeg": "image", ".png": "image", ".webp": "image",
    ".gif": "image", ".svg": "image", ".avif": "image",
    ".mp4": "video", ".webm": "video", ".mov": "video",
}


# *** NO CAPTIONS. Mike, 2026-09-06, and he is right. ***
#
# This used to turn `nimrod-on-the-windowsill` into "Nimrod on the windowsill", so that naming a
# file captioned the photo. It was a nice idea and it met reality immediately: the photos he
# actually had are `20260313_003702.jpg` off a phone, and filename-as-caption would have put
# "20260313 003702" under a picture of his cat. **His answer was to turn the behaviour off
# rather than rename his files**, which is the correct trade — a demo should not make somebody
# do clerical work, and a caption nobody wrote is worse than no caption.
#
# `name` is deliberately empty rather than the filename. Nothing on screen renders it today
# (`photos.js` uses it only for `alt`), and an `alt` of "20260313 003702" is noise read aloud to
# somebody using a screen reader. `photos.js` falls back to a plain "Photo".


# The bundled SVGs. They are the OFFLINE FALLBACK, not the sample set -- Mike left them in place
# deliberately when he added the photos, and the distinction is the whole of the rule below.
FALLBACK_EXT = {".svg"}


@app.get("/demo-media/list")
def demo_media_list():
    """*** PHOTOGRAPHS ARE THE SAMPLES; THE DRAWINGS ARE THE FALLBACK. ***

    Mike put four photographs of Nimrod -- the cat the project is named after -- in this folder,
    and left the six abstract SVGs beside them on purpose: *"the cat photos are the sample set,
    the SVGs remain the fallback."*

    So this is not "list everything in the directory". If there is a photograph, the demo shows
    photographs; the drawings appear only when there is nothing else, which is the case a fresh
    clone with no media is in. Showing both together would put a cat next to a gradient and make
    the demo look like a folder rather than somebody's screen -- and *"it explains the name"* is
    the entire argument for the photographs being there.
    """
    files_dir = DEMO_MEDIA / "files"
    try:
        every = sorted(
            (f for f in files_dir.iterdir()
             if f.is_file() and f.suffix.lower() in DEMO_EXT),
            key=lambda f: f.name,
        )
        real = [f for f in every if f.suffix.lower() not in FALLBACK_EXT]
        entries = real or every
        items = [{
            "id": f.name,
            # Empty on purpose -- see the note above `demo_media_list`. No caption is better
            # than one nobody wrote.
            "name": "",
            "path": f.name,
            "kind": DEMO_EXT[f.suffix.lower()],
            "size": f.stat().st_size,
            # 0, not the real mtime: a checkout changes every timestamp, and a demo that
            # reordered itself per machine would make two visits disagree for no reason.
            "mtime": 0,
        } for f in entries]
        return {"album": "", "albums": [], "items": items, "count": len(items)}
    except Exception:
        log.exception("demo-media: could not list %s", files_dir)
        try:
            return json.loads((DEMO_MEDIA / "list").read_text(encoding="utf-8"))
        except Exception:
            return {"album": "", "albums": [], "items": [], "count": 0}


# --------------------------------------------------------------- dev: what is in web/client
#
# *** THE FILE LIST FOR `dev/imports_test.html`, AND IT IS DELIBERATELY NOT HARDCODED THERE. ***
#
# That suite imports every client module to prove each one still parses. It exists because the
# same mistake — a backtick inside an HTML comment inside a template literal — was made twice in
# one session, and the symptom both times was a DIFFERENT suite hanging with no summary, naming
# nothing. A parse error should name its own file.
#
# The list is walked rather than written down because a stale list's failure mode is the worst
# one available: the newest file, which is the one somebody is editing and the one most likely to
# be broken, is the one it would not cover.
#
# READ-ONLY, and it exposes only names that are already served publicly from this same directory
# — every one of these is fetchable at `/<name>` by anybody, so listing them tells nobody
# anything they could not get from the page source. `.venv`, `__pycache__` and `demo-media` are
# skipped as noise, not as secrets.
@app.get("/api/dev/client-modules")
def api_dev_client_modules():
    skip = {"__pycache__", "node_modules", ".venv", "demo-media"}
    out: list[str] = []
    for path in sorted(CLIENT_DIR.rglob("*.js")):
        rel = path.relative_to(CLIENT_DIR)
        if any(part in skip for part in rel.parts):
            continue
        out.append(rel.as_posix())
    return out


# *** THE SUITE LIST FOR `dev/run_all.html`, WALKED FOR THE SAME REASON AS THE ONE ABOVE. ***
#
# `run_all.html` names its suites by hand, and on 2026-09-30 that hand list had 103 names against
# 148 `dev/*_test.html` files on disk: 45 suites, including `auth`, `bus` and `keyboard`, had
# never once run on that page, and nothing said so. A browser cannot list a directory, so the
# check that catches this (`dev/suite_list.js`, run by `run_all.html` and `suite_list_test.html`)
# needs the server to do it. Same exposure as `client-modules`: bare names of files this
# directory already serves to anybody.
@app.get("/api/dev/test-pages")
def api_dev_test_pages():
    return sorted(p.name for p in (CLIENT_DIR / "dev").glob("*_test.html"))


# Serve the client app from the same origin. Registered LAST so /api/* wins.
# --------------------------------------------------------------- auth (login)
# Who am I? The client checks this on boot: 200 -> signed in (mount the dashboard),
# 401 -> show "Sign in with Google". A device key or an OAuth session both satisfy it.
@app.get("/api/me")
def api_me(request: Request, user: str = Depends(current_user)):
    # `display_name`: what this account's notes are signed with ('' = "Someone"). See notes.py.
    # `signed_in` (row 2.57): this browser carries this account's own sign-in, even if it is showing a screen page
    # (identity.signed_in_here). page_links.js offers "Open it here" on a screen page only when it is true.
    # `screen` (device key, 2026-10-09): THIS request was let in by a screen's own device key, not a person's sign-in.
    # kiosk.html's `?pair=key` reads it: a screen meant to hold its own key that is running on somebody's sign-in
    # instead shows the pairing code, so it gets a key before that sign-in runs out (screen_pair.js `shouldPair`).
    # `site_owner` (row 2.145 step 5): one of the site's owners (NIMROD_SITE_OWNERS), signed in as a person, not a screen's
    # key alone (site_owner.py). The editor draws "Save as the site default" only then; the save routes ask again.
    return {"user": user, "email": request.session.get("email"), "google": GOOGLE_OK,
            "display_name": _display_name(user), "signed_in": signed_in_here(request, user),
            "screen": via_device_key(request), "site_owner": _site_owner_flag(request, user),
            "owner_why": _site_owner_why(request, user)}


def _safe_next(path: str | None) -> str | None:
    """Where to land after signing in, if the caller asked for somewhere specific.

    THIS IS AN OPEN-REDIRECT CHECK and it is the whole reason this is a function. The value
    arrives in a query string and ends up in a Location header, so anything that is not a
    path on THIS site is a way to bounce a freshly signed-in person somewhere else. A
    protocol-relative "//evil.example" is the one that catches people out: it starts with a
    slash and is not a path at all.

    Anything suspicious is dropped rather than rejected — a bad `next` should still sign you
    in, just to the default page."""
    if not path or not path.startswith("/") or path.startswith("//"):
        return None
    # A backslash is treated as a slash by some browsers when parsing authority components.
    if any(c in path for c in ("\\", "\n", "\r")):
        return None
    return path[:300]


@app.get("/auth/login")
async def auth_login(request: Request, next: str | None = None, switch: int = 0):
    if not GOOGLE_OK:
        raise HTTPException(status_code=503, detail="Google login is not configured")
    # WHERE THE PERSON WAS GOING, remembered across the round trip.
    #
    # Google sends the browser back to /auth/callback, which knows nothing about what the
    # person was in the middle of. Before this, everybody landed on /home.html — fine for
    # somebody who came to sign in, wrong for somebody who scanned a QR code on a bedside
    # screen and was carrying a pairing code: the code was silently dropped and they had to
    # walk back and read it off the screen again.
    #
    # The session is the right place for it (not the OAuth `state`, which authlib owns).
    if request.session.get("user") and not await run_in_threadpool(session_user, request):
        await run_in_threadpool(signed_out, request.session)     # that sign-in is over: this one starts from a clean cookie
    dest = _safe_next(next)
    if dest:
        request.session["after_login"] = dest
    else:
        request.session.pop("after_login", None)
    # OAUTH_REDIRECT_URI is an escape hatch if the proxy-built URL is ever wrong;
    # otherwise build it from the request (needs uvicorn --proxy-headers behind TLS).
    redirect_uri = os.environ.get("OAUTH_REDIRECT_URI") or str(request.url_for("auth_callback"))
    # *** `?switch=1` IS THE ONLY WAY TO SIGN IN AS SOMEBODY ELSE. ***
    #
    # PRIORITY.md #6: "Mike cannot test as anybody else, and every test he runs pollutes the
    # record." `/auth/logout` clears OUR session and nothing else -- Google's is untouched -- so
    # signing in again silently picks the same account back up with no prompt. There was no
    # account switch anywhere in the product; logging out and back in looked like one and was
    # not.
    #
    # `prompt=select_account` makes Google ask. It is NOT the default, deliberately: forcing an
    # account chooser on every ordinary sign-in buys nothing and costs a click each time, and
    # the person who needs it knows they need it. The sidebar link passes it.
    extra = {"prompt": "select_account"} if switch else {}
    return await oauth.google.authorize_redirect(request, redirect_uri, **extra)


@app.get("/auth/callback", name="auth_callback")
async def auth_callback(request: Request):
    try:
        token = await oauth.google.authorize_access_token(request)
    except Exception:
        return RedirectResponse(url="/?login=failed")
    info = token.get("userinfo") or {}
    sub = info.get("sub")
    if not sub:
        return RedirectResponse(url="/?login=failed")
    await run_in_threadpool(signing_in, request.session, f"google:{sub}")
    request.state.signed_in_now = True          # an older press of Sign out is over (identity.py LEAVE_COOKIE)
    request.session["user"] = f"google:{sub}"   # stable per-Google-account id
    request.session["email"] = info.get("email")
    # Back to whatever they were doing, if they were doing something (see /auth/login).
    # Re-checked here rather than trusted from the session: the check is cheap and a value
    # that only gets validated on the way in is a value somebody will eventually set some
    # other way.
    dest = _safe_next(request.session.pop("after_login", None))
    # Otherwise land on HOME: a person who just signed in needs their screens, not a
    # full-screen kiosk they have no way to compose. Home is the modules page since
    # 2026-09-30 (row 2.29: "what is currently the modules tab should just be the home
    # page"); it opens on the person's profile. Their screens are one link away.
    return RedirectResponse(url=dest or HOME_PAGE)


@app.get("/auth/logout")
def auth_logout(request: Request):
    signed_out(request.session)
    return RedirectResponse(url="/")


# THE FRONT DOOR. Three surfaces, and "/" picks between the first two:
#   landing.html  public — what Nimrod is, and a way in
#   home.html     signed in — your screens: compose them, then open one
#   kiosk.html    the running screen (also the device-key pairing target, ?key=...)
# Previously "/" went straight to the kiosk, so signing in dropped you on a full-screen
# display with no way to add anything to it. index.html stays the DEV HARNESS, reachable
# at /index.html and unchanged.
#
# Row 2.29 (2026-09-30): a SIGNED-IN visitor's Home is the modules page (a dashboard: the module
# you are looking at, Save, history, full screen), not the list of screens -- that list,
# home.html, is still one link away ("My dashboards"). A signed-OUT visitor keeps the landing
# page: Mike's question (a) is open, and the landing is what explains the product to somebody
# who has never seen it.
#
# 2026-10-02 evening (Mike: "The dashboard should be the whole screen"): the same address, but a plain
# arrival there is the landing DASHBOARD filling the browser window (modules.html's land view, the
# person's "When I arrive, show" row); its bar's Edit is the editing page, /modules.html?edit=1. No
# route changed: the page decides, because only the page knows the person's row.
#
# 2026-10-07 (Mike: "What you have as the modules page now should be the homepage/profiles. I still want the
# old Modules tab"): TWO PLAIN ADDRESSES, one per tab, and the old file names keep working.
#   /home     Home: Your people and the editor. The SAME page as /modules.html -- it is served from that file,
#             so every link to /modules.html (?edit=1, ?m=, ?example=, ?all=1) still opens exactly what it did.
#   /modules  the Modules page: the modules library, a module to try, its settings beside it and its bar
#             under it (library.html). /library.html is the same page.
# Argued, an alias rather than renaming the files: modules.html is Home's whole editor and it is linked from
# the cat's walkthrough, the game, My dashboards, the trial strip and some twenty suites; renaming it moves
# every one of those links for nothing a visitor would see. AGAINST: /modules and /modules.html are now two
# different pages (and /home and /home.html, which is My dashboards). The navigation only ever uses the plain
# addresses, so the .html names are what an old link or bookmark reaches, and each of those still works.
# `/` still sends a signed-in visitor to Home, now by its plain address; signed out it is the landing, as before.
HOME_PAGE = "/home"
# 2026-12-16 (inbox KB): /pair too. The helper's `connect` (nimrod_mcp.py), a device set up over USB (usb_setup.js) and
# a screen's QR code all send a person to <site>/pair?code=... (or ?c=); only /pair.html was served, so the link a
# person was handed answered "Not Found" and the code ran out while they looked. pair.js reads either name.
PAGE_ALIASES = {"/home": "modules.html", "/modules": "library.html", "/pair": "pair.html"}


@app.get("/")
def root(request: Request):
    try:
        there = session_user(request)
    except HTTPException:       # the database did not answer: Home says it is connecting, and the front page would look signed out
        there = True
    if there or optional_user(request):
        return RedirectResponse(url=HOME_PAGE)
    return FileResponse(CLIENT_DIR / "landing.html")


@app.get("/home")
def home_page():
    return FileResponse(CLIENT_DIR / PAGE_ALIASES["/home"])


@app.get("/modules")
def modules_page():
    return FileResponse(CLIENT_DIR / PAGE_ALIASES["/modules"])


@app.get("/pair")
def pair_page():
    return FileResponse(CLIENT_DIR / PAGE_ALIASES["/pair"])


# Every module in words, for an AI that reads a page without running its scripts (ai_pages.py, row 2.891).
@app.get("/modules.txt")
def modules_in_words():
    return Response(ai_pages.list_page(_alpha.moved()), media_type="text/plain; charset=utf-8", headers={"Cache-Control": "no-cache"})


@app.get("/modules/{type_}.txt")
def module_in_words(type_: str):
    page = ai_pages.module_page(type_, _alpha.moved(), ai_access.reach(type_))
    if page is None:
        raise HTTPException(status_code=404, detail="There is no module by that name. Every module: /modules.txt")
    return Response(page, media_type="text/plain; charset=utf-8", headers={"Cache-Control": "no-cache"})


# Make the browser REVALIDATE code and pages instead of guessing.
# StaticFiles sends ETag + Last-Modified but no Cache-Control, so a browser applies
# heuristic freshness and can keep serving a cached ES module after a deploy — the page
# looks unchanged and the old module quietly keeps running. That is expensive to diagnose
# (it cost a chunk of one night) and much worse on a kiosk that stays open for weeks.
# `no-cache` does NOT mean "don't cache": it means "ask first", which with an ETag is a
# cheap 304 when nothing changed. Media keeps normal caching — those bytes are immutable
# and big.
CODE_TYPES = ('.html', '.js', '.css', '.json')


@app.middleware("http")
async def revalidate_code(request: Request, call_next):
    request.state.login = None                      # identity.current_user fills it in: which login this answer is for
    response = await call_next(request)
    if request.state.login:
        response.headers[LOGIN_HEADER] = request.state.login
    await mark_browser(request, response, SESSION_S, _PROD)
    path = request.url.path
    # (2026-10-07) The plain page addresses (/home, /modules) are pages too, without an .html to say so.
    if path.endswith(CODE_TYPES) or path.endswith('/') or path in PAGE_ALIASES:
        response.headers.setdefault("Cache-Control", "no-cache")
    return response


app.mount("/", ClientFiles(directory=str(CLIENT_DIR), html=True, marks=CLIENT_MARKS), name="client")   # an unchanged file stays unchanged after an update
