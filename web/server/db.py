"""Persistence for the platform.

TWO storage kinds, deliberately locked into the schema (see ../../DECISIONS.md):

1. OVERWRITE state — config / layout / settings. Last-write-wins, but every row
   carries a ``version`` for optimistic concurrency: a writer sends the version it
   read; the server rejects a stale write (409) and the client re-reads + retries.
   Table ``state``, one row per (user, profile, key).

2. APPEND-ONLY events — event / log / progress / clinical data. NEVER overwritten
   or deleted. This is a by-design guard against the class of bug where re-saving
   config clobbered accumulated activity data. Enforced with DB TRIGGERS that abort
   any UPDATE or DELETE on the table — teeth, not just convention. Table ``events``.

Profiles group a user's module instances; a user may have several ("Room screen",
"Bedside") and open any on any device.

TWO ENGINES, ONE LOGIC. All the business rules — optimistic concurrency, append-only
enforcement, per-user ownership — live ONCE in ``_Store`` and run identically on
SQLite (local dev) and Postgres (deploy). The subclasses supply only the driver: a
transaction cursor, the new-row id, the placeholder style, and the DDL. The store is
selected in app.py by ``DATABASE_URL`` (Postgres when set, else SQLite). Standard SQL
throughout (``INSERT ... ON CONFLICT ... DO UPDATE`` works in both); the only real
dialect deltas are the id column (AUTOINCREMENT vs BIGSERIAL), how you read a new id
back (lastrowid vs RETURNING), and the append-only trigger syntax.
"""
from __future__ import annotations

import contextlib
import hmac
import hashlib
import json
import logging
import math
import secrets
import sqlite3
import threading
import time
import uuid

# Pure rules, no storage - db imports grants/links and never the other way round.
import claims as claim_rules
import grants
import links
import notes as note_rules  # which rows are notes, and where their numbers start
import provenance
import come_asks
import score_pass
import handoffs
import team_room
import device_pass  # only how much may wait for one device
import storage_line  # only the history cap, so the privacy page states the number the server enforces

log = logging.getLogger("nimrod")
from datetime import datetime, timedelta, timezone

# What chat_messages gained when a message began to leave once both had saved it, to carry a recommendation, and to be a card (chats.py, cards.py).
CHAT_ADDED = (("passes", "INTEGER"), ("from_saved", "TEXT"), ("to_saved", "TEXT"), ("rec", "TEXT"), ("rec_seen", "INTEGER"),
              ("rec_gone", "INTEGER"), ("card", "TEXT"))
# ...and turn_games, when "it is your turn" moved out of the log and onto the game (`turn_notice`).
TURN_ADDED = (("notice", "TEXT"),)
SCREEN_NOTE_COLS = ("user_id TEXT NOT NULL, profile_id TEXT NOT NULL, stream TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, "
                    "created_at TEXT NOT NULL, principal_id TEXT, principal_type TEXT, saved_at TEXT")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _later(seconds: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(seconds=seconds)).isoformat()


# THE PAIRING CODE ALPHABET. Six characters, and not six DIGITS — the same typing burden
# for a person, seven hundred times the search space (30^6 = 729 million against 10^6 = a
# single million). That matters because a guessed code attaches somebody ELSE's media
# agent to the guesser's account and hands them the contents of that folder, so the size
# of this space is a security parameter and not a style choice.
#
# EVERY AMBIGUOUS GLYPH IS SIMPLY ABSENT: no 0 or O, no 1 or I or L, no U (it is read as
# V in several common console fonts). The alternative — generating them and "helpfully"
# mapping O to 0 on the way in — is what Crockford base-32 does, and it is wrong here:
# it only works if one of each confusable pair is in the alphabet, and it still leaves a
# person staring at a character they cannot identify. If a glyph can be misread it is not
# generated, so there is nothing to correct and no wrong guess to make. The reader is
# someone squinting at a console in a care home.
PAIR_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"     # 30 characters
PAIR_CODE_LEN = 6
PAIR_TTL_SECONDS = 15 * 60      # long enough to walk to another room, short enough to matter
# remove this picture (2026-10-10): what a source does with a picture somebody removes (create_source argues it).
SOURCE_ON_REMOVE = ("keep", "remove")


def _pair_code() -> str:
    return "".join(secrets.choice(PAIR_ALPHABET) for _ in range(PAIR_CODE_LEN))


def normalize_code(raw: str) -> str:
    """What a person typed, turned into what was generated.

    Case is irrelevant, and spaces and dashes are how people write a code down off a
    screen. Nothing is SUBSTITUTED — see the alphabet above: no ambiguous glyph is ever
    generated, so a typed O or 1 is a real misreading with no correct answer to map it to,
    and silently turning it into some other character would pair the wrong thing."""
    return "".join(str(raw or "").upper().split()).replace("-", "")[:32]


def _new_id() -> str:
    return uuid.uuid4().hex


# A PERSON's scope in the state/events tables. Those tables are keyed
# (user_id, profile_id, key) where user_id is the ACCOUNT; per-person rows reuse the
# profile_id column with a reserved value. Real profile ids are uuid4().hex - 32 hex
# characters - so a value starting with an underscore can never collide, and neither
# table has a foreign key to profiles. That is the whole trick: per-person state needs
# no new table. 38 characters, so it still satisfies the server's id pattern.
LEGACY_PERSON_SCOPE = "_user"          # what per-user rows used before people existed


def person_scope(person_id: str) -> str:
    return f"_user_{person_id}"


class _Store:
    """Engine-agnostic logic shared by SQLiteStore and PostgresStore."""

    _pg = False   # subclass flag: True -> convert '?' placeholders to '%s'

    def _q(self, sql: str) -> str:
        return sql.replace("?", "%s") if self._pg else sql

    # ---- driver hooks (subclass provides these) ----
    def _tx(self):                                   # contextmanager -> DB cursor
        raise NotImplementedError

    def _returning_id(self, cur, sql, params):       # INSERT + return the new id
        raise NotImplementedError

    def _migrate(self) -> None:
        raise NotImplementedError

    setup_left: list = []          # what of the database's setting up has not run yet (PostgresStore)

    # ---------------------------------------------------------------- health
    def ping(self) -> None:
        """Cheapest possible round-trip to the database. Raises if it is unreachable.

        Exists so /api/healthz can distinguish "the app is up" from "the app is up but
        the database is not" WITHOUT a login. Every real endpoint needs auth, so before
        this the only way to see a DB outage was to sign in and watch the UI break."""
        with self._tx() as cur:
            cur.execute("SELECT 1")
            cur.fetchone()

    # ---------------------------------------------------------------- people
    # THE PERSON LAYER.  Account -> Person -> { Screens, Bindings, Output routing }.
    #
    # An ACCOUNT is who signs in (a Google sub, or a paired device key). A PERSON is who
    # the screen is FOR. They are not the same and conflating them was costing real
    # structure: a moderator running two residents' screens had one set of input bindings
    # between them, and "whose screen is this?" had no answer.
    #
    # NAMING, because it will otherwise confuse someone forever: the ``user_id`` column
    # on every other table is the ACCOUNT. It predates this layer, it is load-bearing on
    # live data, and renaming it across two engines is a mechanical pass worth doing on
    # its own day - not smuggled into the change that introduces the concept. So the new
    # thing is ``person``/``people`` throughout, and ``user_id`` keeps meaning account.
    # (The handoff calls this a "User"; the UI calls it a person, which is also the word
    # the AT field uses - Matching Person & Technology.)
    def create_person(self, account_id: str, name: str) -> dict:
        pid, ts = _new_id(), _now()
        with self._tx() as cur:
            cur.execute(self._q("INSERT INTO people(id, account_id, name, created_at) VALUES(?,?,?,?)"),
                        (pid, account_id, name, ts))
        return {"id": pid, "name": name, "created_at": ts}

    # THE NAME A ROW SHOWS ITS OWN ACCOUNT (claims.display_name, in SQL): its "I call them" if it has one (any row,
    # since 2026-10-05), else a home row's own name, else the home's name. Every caller of list_people / get_person -
    # screens, notes, the kiosk - gets the name the holding account knows them by, without knowing homes exist.
    # *** NOT FOR ANYTHING ANOTHER LOGIN READS: that is _PROFILE_NAME_SQL (claims.profile_name). ***
    _PROFILE_NAME_SQL = "CASE WHEN p.home_id IS NULL OR p.home_id='' THEN p.name ELSE COALESCE(h.name, p.name) END"
    _NAME_SQL = f"COALESCE(NULLIF(p.call_name,''), {_PROFILE_NAME_SQL})"
    # FIRST IS "YOU": the oldest row, and on a tie (two rows written in the same clock tick) a home row before one
    # a connection made - so a link accepted on a brand-new login can never become that login's "you".
    _PEOPLE_ORDER = "p.created_at, CASE WHEN p.home_id IS NULL OR p.home_id='' THEN 0 ELSE 1 END"

    def list_people(self, account_id: str, *, profile: bool = False) -> list[dict]:
        """`profile`: each name as anybody else sees it (claims.profile_name), for whatever another login reads."""
        name_sql = self._PROFILE_NAME_SQL if profile else self._NAME_SQL
        with self._tx() as cur:
            cur.execute(self._q(
                f"SELECT p.id, {name_sql}, p.created_at FROM people p LEFT JOIN people h ON h.id = p.home_id "
                f"WHERE p.account_id=? ORDER BY {self._PEOPLE_ORDER}"), (account_id,))
            rows = cur.fetchall()
        return [{"id": r[0], "name": r[1], "created_at": r[2]} for r in rows]

    def get_person(self, account_id: str, person_id: str, *, profile: bool = False) -> dict | None:
        """Ownership gate: only the owning account ever sees a person. `profile` as list_people's."""
        name_sql = self._PROFILE_NAME_SQL if profile else self._NAME_SQL
        with self._tx() as cur:
            cur.execute(self._q(
                f"SELECT p.id, {name_sql}, p.created_at FROM people p LEFT JOIN people h ON h.id = p.home_id "
                "WHERE p.account_id=? AND p.id=?"), (account_id, person_id))
            r = cur.fetchone()
        return None if r is None else {"id": r[0], "name": r[1], "created_at": r[2]}

    def rename_person(self, account_id: str, person_id: str, name: str) -> None:
        with self._tx() as cur:
            cur.execute(self._q("UPDATE people SET name=? WHERE id=? AND account_id=?"),
                        (name, person_id, account_id))

    def person_owner(self, person_id: str) -> str | None:
        """Which account owns this person - NOT scoped to the caller, on purpose.

        Every other person lookup here is ownership-gated, which is right. This one cannot
        be: a grantee has to be able to reach a person they do not own, and the room a
        socket joins is keyed by the OWNER. Callers must not treat a non-None answer as
        permission - grants.py decides that.
        """
        with self._tx() as cur:
            cur.execute(self._q("SELECT account_id FROM people WHERE id=?"), (person_id,))
            r = cur.fetchone()
        return None if r is None else r[0]

    # ---------------------------------------------------------------- drive grants
    #
    # Read grants.py first: the RULES live there, pure and tested on their own. This is
    # only storage. Nothing here decides whether somebody may drive - it hands rows to the
    # rule and the rule answers.

    def add_grant(self, owner_id: str, person_id: str, subject_kind: str, subject_id: str,
                  label: str = "", expires_at: str | None = None,
                  role: str | None = None) -> dict:
        """`role` is what the grant lets somebody BE once they are in - see grants.py.

        NORMALIZED ON THE WAY IN, so storage never holds a role nothing understands. That is
        deliberately different from `subject_kind`, which is stored unvalidated precisely so a
        `group` grant can sit there inert until groups exist: a KIND decides whether somebody
        gets in at all and must fail closed, while a ROLE only narrows what an already
        authorised person may do.
        """
        gid, ts = _new_id(), _now()
        r = grants.normalize_stored_role(role)   # a driver role, or 'caller' (a call is only a call, 2026-10-14)
        with self._tx() as cur:
            cur.execute(self._q(
                "INSERT INTO drive_grants(id, owner_id, person_id, subject_kind, subject_id, "
                "label, expires_at, created_at, role) VALUES(?,?,?,?,?,?,?,?,?)"),
                (gid, owner_id, person_id, subject_kind, subject_id, label, expires_at, ts, r))
        return {"id": gid, "person_id": person_id, "subject_kind": subject_kind,
                "subject_id": subject_id, "label": label, "expires_at": expires_at,
                "created_at": ts, "role": r}

    def list_grants(self, owner_id: str, person_id: str) -> list[dict]:
        """Every grant on one person's screens - the owner's view of who may drive."""
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT id, person_id, subject_kind, subject_id, label, expires_at, created_at, role "
                "FROM drive_grants WHERE owner_id=? AND person_id=? ORDER BY created_at"),
                (owner_id, person_id))
            rows = cur.fetchall()
        return [self._grant_row(r) for r in rows]

    def grants_for_subject(self, subject_kind: str, subject_id: str) -> list[dict]:
        """Everything this subject has been granted - the grantee's view.

        Carries `owner_id` too, because the grantee needs it: person state and screens are
        keyed by the OWNING account, not by whoever is driving.
        """
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT id, person_id, subject_kind, subject_id, label, expires_at, created_at, owner_id, role "
                "FROM drive_grants WHERE subject_kind=? AND subject_id=? ORDER BY created_at"),
                (subject_kind, subject_id))
            rows = cur.fetchall()
        return [dict(self._grant_row(r), owner_id=r[7]) for r in rows]

    def grants_on_person(self, person_id: str) -> list[dict]:
        """Every grant on this person, whoever made it. What the auth check reads."""
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT id, person_id, subject_kind, subject_id, label, expires_at, created_at, owner_id, role "
                "FROM drive_grants WHERE person_id=?"), (person_id,))
            rows = cur.fetchall()
        return [dict(self._grant_row(r), owner_id=r[7]) for r in rows]

    def delete_grant(self, grant_id: str, *, owner_id: str = "", subject_id: str = "") -> int:
        """Revoke. EITHER side may end it: the owner takes it back, the grantee hands it
        back. Returns how many rows went, so the caller can 404 rather than pretend."""
        if not owner_id and not subject_id:
            return 0
        with self._tx() as cur:
            if owner_id:
                cur.execute(self._q("DELETE FROM drive_grants WHERE id=? AND owner_id=?"),
                            (grant_id, owner_id))
            else:
                cur.execute(self._q("DELETE FROM drive_grants WHERE id=? AND subject_id=?"),
                            (grant_id, subject_id))
            return cur.rowcount if cur.rowcount is not None and cur.rowcount >= 0 else 0

    @staticmethod
    def _grant_row(r) -> dict:
        # `role` is read positionally like everything else, but DEFAULTED here as well as in
        # the schema: a row written before the column existed comes back as NULL, and a NULL
        # role would make a perfectly good grant confer nothing.
        # The three selects differ: the owner-facing one ends at role, the two grantee-facing
        # ones carry owner_id before it. Positional either way, and defaulted below.
        role = r[8] if len(r) > 8 else (r[7] if len(r) > 7 else None)
        return {"id": r[0], "person_id": r[1], "subject_kind": r[2], "subject_id": r[3],
                "label": r[4], "expires_at": r[5], "created_at": r[6],
                "role": grants.normalize_stored_role(role)}

    # ---- CONNECTIONS -----------------------------------------------------
    # Read links.py first: the RULES live there, pure and tested on their own. This is
    # only storage. Nothing here decides whether somebody may do anything - it hands
    # rows to the rule and the rule answers.

    def create_link(self, a: str, b: str, created_by: str) -> dict:
        """Connect two accounts. Idempotent on the pair.

        A pair that was linked, broken, and is being linked again REUSES THE SAME ROW -
        the UNIQUE index on (account_lo, account_hi) means there is nowhere else to put
        it. Reviving clears `broken_at`, and because breaking DELETED the permissions
        (see `break_link`), the revived link starts with none. That is the safe direction:
        somebody who was cut off and later re-invited has to be re-granted, rather than
        silently getting back everything they had before the fallout.
        """
        with self._tx() as cur:
            return self._link_upsert(cur, a, b, created_by, _now())

    def _link_upsert(self, cur, a: str, b: str, created_by: str, ts: str) -> dict:
        """create_link's body, on a cursor the caller holds - so accepting an invitation can connect two
        accounts inside the same transaction that marks the link used (SQLite's lock is not re-entrant)."""
        lo, hi = links.canonical_pair(a, b)
        cur.execute(self._q(
            "SELECT id, account_lo, account_hi, created_by, created_at, broken_at, broken_by "
            "FROM links WHERE account_lo=? AND account_hi=?"), (lo, hi))
        row = cur.fetchone()
        if row:
            if row[5]:
                cur.execute(self._q(
                    "UPDATE links SET broken_at=NULL, broken_by=NULL, created_by=?, created_at=? "
                    "WHERE id=?"), (created_by, ts, row[0]))
                return {"id": row[0], "account_lo": lo, "account_hi": hi,
                        "created_by": created_by, "created_at": ts,
                        "broken_at": None, "broken_by": None, "revived": True}
            return self._link_row(row)
        lid = _new_id()
        cur.execute(self._q(
            "INSERT INTO links(id, account_lo, account_hi, created_by, created_at, "
            "broken_at, broken_by) VALUES(?,?,?,?,?,NULL,NULL)"), (lid, lo, hi, created_by, ts))
        return {"id": lid, "account_lo": lo, "account_hi": hi, "created_by": created_by,
                "created_at": ts, "broken_at": None, "broken_by": None}

    def get_link(self, a: str, b: str) -> dict | None:
        """The one row for this pair, broken or not. Callers ask links.link_is_active."""
        try:
            lo, hi = links.canonical_pair(a, b)
        except ValueError:
            return None
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT id, account_lo, account_hi, created_by, created_at, broken_at, broken_by "
                "FROM links WHERE account_lo=? AND account_hi=?"), (lo, hi))
            row = cur.fetchone()
        return self._link_row(row) if row else None

    def list_links(self, account: str) -> list[dict]:
        """This account's friends list. ACTIVE links only - a broken one is not a friend.

        Each row carries `other`, the account at the far end, because the caller should
        never have to work out which of lo/hi is the one it is looking at.
        """
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT id, account_lo, account_hi, created_by, created_at, broken_at, broken_by "
                "FROM links WHERE (account_lo=? OR account_hi=?) AND broken_at IS NULL "
                "ORDER BY created_at"), (account, account))
            rows = cur.fetchall()
        out = []
        for r in rows:
            d = self._link_row(r)
            d["other"] = d["account_hi"] if d["account_lo"] == account else d["account_lo"]
            out.append(d)
        return out

    def break_link(self, a: str, b: str, broken_by: str) -> int:
        """End the relationship. THE PERMISSIONS GO WITH IT.

        The design says removing a link takes every permission with it, and this deletes
        the rows rather than leaving them inert behind a failing link check. Inert rows
        would come back to life on any future re-link, which is the one moment somebody
        would least expect it.

        WHAT THIS DOES NOT TOUCH IS MESSAGE HISTORY, and that is a safeguarding decision,
        not a storage detail. Mike: *"In a case of harassment, you don't want someone to
        just be able to torch the evidence."* Breaking a link stops future messages; each
        side keeps its own copy of what was already said, and can never reach the other's.
        """
        try:
            lo, hi = links.canonical_pair(a, b)
        except ValueError:
            return 0
        ts = _now()
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT id FROM links WHERE account_lo=? AND account_hi=? AND broken_at IS NULL"),
                (lo, hi))
            row = cur.fetchone()
            if not row:
                return 0
            cur.execute(self._q("DELETE FROM link_permissions WHERE link_id=?"), (row[0],))
            cur.execute(self._q("DELETE FROM score_letters WHERE link_id=?"), (row[0],))
            cur.execute(self._q("UPDATE links SET broken_at=?, broken_by=? WHERE id=?"),
                        (ts, broken_by, row[0]))
            return 1

    @staticmethod
    def _link_row(r) -> dict:
        return {"id": r[0], "account_lo": r[1], "account_hi": r[2], "created_by": r[3],
                "created_at": r[4], "broken_at": r[5], "broken_by": r[6]}

    # ---- the switches on a friend ----------------------------------------

    def add_link_permission(self, link_id: str, person_id: str, capability: str,
                            subject_id: str, subject_kind: str = "account",
                            expires_at: str | None = None) -> dict:
        """Turn one switch on. Idempotent per (link, person, capability, subject).

        `capability` is VALIDATED and raises on anything unrecognized - unlike
        `subject_kind`, which is stored unvalidated so a `group` row can sit there inert
        until groups exist. A kind decides whether somebody gets in at all and fails
        closed; a capability that nothing understands must never reach storage at all.

        `drive_screen` is refused here: it lives in drive_grants. See links.DELEGATED.
        """
        cap = links.normalize_capability(capability)
        if links.delegates(cap):
            raise links.UnknownCapability(
                f"{cap!r} is stored as a drive_grant, not a link permission")
        pid, ts = _new_id(), _now()
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT id FROM link_permissions WHERE link_id=? AND person_id=? AND "
                "capability=? AND subject_kind=? AND subject_id=?"),
                (link_id, person_id, cap, subject_kind, subject_id))
            row = cur.fetchone()
            if row:
                cur.execute(self._q("UPDATE link_permissions SET expires_at=? WHERE id=?"),
                            (expires_at, row[0]))
                pid = row[0]
            else:
                cur.execute(self._q(
                    "INSERT INTO link_permissions(id, link_id, person_id, capability, "
                    "subject_kind, subject_id, expires_at, created_at) VALUES(?,?,?,?,?,?,?,?)"),
                    (pid, link_id, person_id, cap, subject_kind, subject_id, expires_at, ts))
        return {"id": pid, "link_id": link_id, "person_id": person_id, "capability": cap,
                "subject_kind": subject_kind, "subject_id": subject_id,
                "expires_at": expires_at, "created_at": ts}

    def list_link_permissions(self, link_id: str, person_id: str | None = None) -> list[dict]:
        """Every switch set on this link - what the settings-on-a-friend screen renders."""
        with self._tx() as cur:
            if person_id is None:
                cur.execute(self._q(
                    "SELECT id, link_id, person_id, capability, subject_kind, subject_id, "
                    "expires_at, created_at FROM link_permissions WHERE link_id=? "
                    "ORDER BY created_at"), (link_id,))
            else:
                cur.execute(self._q(
                    "SELECT id, link_id, person_id, capability, subject_kind, subject_id, "
                    "expires_at, created_at FROM link_permissions WHERE link_id=? AND person_id=? "
                    "ORDER BY created_at"), (link_id, person_id))
            rows = cur.fetchall()
        return [self._perm_row(r) for r in rows]

    def permissions_on_person(self, person_id: str) -> list[dict]:
        """Every permission on this person, whoever set it. What the auth check reads."""
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT id, link_id, person_id, capability, subject_kind, subject_id, "
                "expires_at, created_at FROM link_permissions WHERE person_id=?"), (person_id,))
            rows = cur.fetchall()
        return [self._perm_row(r) for r in rows]

    def delete_link_permission(self, perm_id: str, *, link_id: str = "") -> int:
        """Turn one switch off. Scoped by link_id so a caller cannot revoke across links."""
        with self._tx() as cur:
            if link_id:
                cur.execute(self._q("DELETE FROM link_permissions WHERE id=? AND link_id=?"),
                            (perm_id, link_id))
            else:
                cur.execute(self._q("DELETE FROM link_permissions WHERE id=?"), (perm_id,))
            return cur.rowcount if cur.rowcount is not None and cur.rowcount >= 0 else 0

    @staticmethod
    def _perm_row(r) -> dict:
        return {"id": r[0], "link_id": r[1], "person_id": r[2], "capability": r[3],
                "subject_kind": r[4], "subject_id": r[5], "expires_at": r[6], "created_at": r[7]}

    def may_capability(self, capability: str, *, actor: str, person_id: str) -> bool:
        """The whole question, rows loaded and handed to the pure rule.

        Loads the person's owner, the link between actor and owner, and the permissions on
        the person - then `links.may` decides. Kept here so no endpoint has to remember
        which three things to fetch.
        """
        owner = self.person_owner(person_id)
        link = self.get_link(actor, owner) if owner and owner != actor else None
        return links.may(capability, actor=actor, person_id=person_id, owner=owner,
                         link=link, permissions=self.permissions_on_person(person_id),
                         now_iso=_now())

    # ---- PEOPLE ACROSS ACCOUNTS: a profile has a home (claims.py) --------
    # Read claims.py first: the RULES live there, pure and tested alone. This is storage.
    #   * `people.home_id`  the row that is the main instance of this profile; NULL: this row is its own home.
    #                       Kept FLAT - it always names a home - so "whose profile is this" is one lookup.
    #   * `people.call_name` "I call them": the holding account's own name for the person (any row, 2026-10-05).
    #   * `people.source_id` the row on the other account this one reaches through (messages, a call's grant).
    #   * `people.link_id`  the connection (links) that put it here; `people.made_by` 'claim' | 'link' - so
    #                       ending a connection undoes exactly what it made, and nothing else.
    # An invitation is stored as the SHA-256 of its token, never the token.

    _PERSON_COLS = "id, account_id, name, created_at, home_id, call_name, source_id, link_id, made_by"

    @staticmethod
    def _person_full(r) -> dict:
        return {"id": r[0], "account_id": r[1], "name": r[2], "created_at": r[3], "home_id": r[4] or None,
                "call_name": r[5] or "", "source_id": r[6] or None, "link_id": r[7] or None,
                "made_by": r[8] or None}

    def person_row(self, person_id: str) -> dict | None:
        """The whole row, NOT scoped to the caller (person_owner's warning applies: not a permission)."""
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._PERSON_COLS} FROM people WHERE id=?"), (person_id,))
            r = cur.fetchone()
        return self._person_full(r) if r else None

    def people_rows(self, account_id: str) -> list[dict]:
        """Every row on this account, in list_people's order, each with its home's name and account."""
        cols = ", ".join(f"p.{c.strip()}" for c in self._PERSON_COLS.split(","))
        with self._tx() as cur:
            cur.execute(self._q(
                f"SELECT {cols}, h.name, h.account_id FROM people p LEFT JOIN people h ON h.id = p.home_id "
                f"WHERE p.account_id=? ORDER BY {self._PEOPLE_ORDER}"), (account_id,))
            rows = cur.fetchall()
        out = []
        for r in rows:
            d = self._person_full(r)
            d["home_name"], d["home_account"] = r[9], r[10]
            out.append(d)
        return out

    def holders_of(self, home_id: str) -> list[dict]:
        """The rows on other accounts whose profile is this one."""
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._PERSON_COLS} FROM people WHERE home_id=?"), (home_id,))
            rows = cur.fetchall()
        return [self._person_full(r) for r in rows]

    def holder_counts(self, account_id: str) -> dict[str, int]:
        """For each profile this account looks after, how many rows on OTHER accounts hold it - one query for a
        whole page of cards ("Shared with")."""
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT p.home_id, COUNT(*) FROM people p JOIN people h ON h.id = p.home_id "
                "WHERE h.account_id=? AND p.account_id<>? GROUP BY p.home_id"), (account_id, account_id))
            rows = cur.fetchall()
        return {r[0]: int(r[1]) for r in rows if r[0]}

    def count_link_rows(self, account_id: str, link_id: str | None) -> int:
        """How many rows one connection put on this account's page (claims.LAST_CARD_STAYS)."""
        if not link_id:
            return 0
        with self._tx() as cur:
            cur.execute(self._q("SELECT COUNT(*) FROM people WHERE account_id=? AND link_id=?"), (account_id, link_id))
            return int(cur.fetchone()[0])

    def _drop_copy_permissions(self, cur, r: dict) -> None:
        """The permissions that came with a row a connection put on an account: the switches on the row it reaches
        through (`source_id`), on that connection, for that account ("may leave messages" above all). Nothing
        else: the source's switches for anybody else, and every drive grant, stay as they are."""
        if not r.get("link_id") or not r.get("source_id"):
            return
        cur.execute(self._q(
            "DELETE FROM link_permissions WHERE link_id=? AND person_id=? AND subject_kind='account' AND subject_id=?"),
            (r["link_id"], r["source_id"], r["account_id"]))
        cur.execute(self._q("DELETE FROM score_letters WHERE from_person=? AND to_account=?"), (r["source_id"], r["account_id"]))
        self._drop_unwanted_scores(cur, r["source_id"])

    def drop_held_row(self, row_id: str, *, keep_if_screens: bool = True) -> str:
        """Take ONE row whose profile lives elsewhere off its account's page, without ending the connection
        (claims.py "ONE CARD AT A TIME"; the caller has asked claims.unshare_refusal / remove_card_refusal).
          'removed'  a row a connection made: gone, with its settings;
          'kept'     ...that has a screen of its own (and keep_if_screens): stays as that account's own plain row,
                     named what they called them, so no screen loses its person;
          'plain'    a row made by its account and taken over by a claim: its account's own plain row again, with
                     the picture and page it had before (db.unlink treats it the same way);
          'screens'  a row with a screen and not keep_if_screens: nothing done;
          'gone'     no such row, or its own home: nothing done.
        The permissions that came with the row go in every case but the last two."""
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._PERSON_COLS} FROM people WHERE id=?"), (row_id,))
            got = cur.fetchone()
            r = self._person_full(got) if got else None
            if not r or not r["home_id"]:
                return "gone"
            cur.execute(self._q("SELECT COUNT(*) FROM profiles WHERE user_id=? AND person_id=?"), (r["account_id"], r["id"]))
            screens = int(cur.fetchone()[0])
            if r["made_by"] != "claim" and screens and not keep_if_screens:
                return "screens"
            self._drop_copy_permissions(cur, r)
            if r["made_by"] == "claim":
                self._make_plain(r, home_name=None, cur=cur)
                return "plain"
            if screens:
                cur.execute(self._q("SELECT name FROM people WHERE id=?"), (r["home_id"],))
                h = cur.fetchone()
                self._make_plain(r, home_name=h[0] if h else None, cur=cur)
                return "kept"
            cur.execute(self._q("DELETE FROM link_permissions WHERE person_id=?"), (r["id"],))
            cur.execute(self._q("DELETE FROM state WHERE user_id=? AND profile_id=?"), (r["account_id"], person_scope(r["id"])))
            self._drop_person_labels(cur, r["id"])
            cur.execute(self._q("DELETE FROM people WHERE id=? AND account_id=?"), (r["id"], r["account_id"]))
            return "removed"

    def screens_by_person(self, account_id: str) -> dict[str, int]:
        """How many screens each of this account's people has - one query for a whole page of cards."""
        with self._tx() as cur:
            cur.execute(self._q("SELECT person_id, COUNT(*) FROM profiles WHERE user_id=? GROUP BY person_id"),
                        (account_id,))
            rows = cur.fetchall()
        return {r[0]: int(r[1]) for r in rows if r[0]}

    def set_call_name(self, account_id: str, person_id: str, name: str) -> bool:
        """"I call them", on any row of this account's (2026-10-05: a person you made too - your private label
        beside the name on their card); '' clears."""
        with self._tx() as cur:
            cur.execute(self._q("UPDATE people SET call_name=? WHERE id=? AND account_id=?"),
                        (name or None, person_id, account_id))
            return bool(cur.rowcount and cur.rowcount > 0)

    # "I CALL THEM", PER PERSON (Mike, 2026-10-05; claims.seen_name has the rules). `person_labels`: one row per
    # (the person looking, the card), on the login that holds both. A TABLE, not a key in the looking person's own
    # state - argued: FOR state, it is no new table, it goes wherever that person's settings go, and deleting the
    # person deletes it. AGAINST, and it decides it: (1) the name every list shows is resolved here, in one query,
    # instead of opening a settings blob per read; (2) a write is checked by the server, field by field (the name's
    # rules, both people on this login, not your own card) - a state key is written whole by the client through the
    # general state route, which would have to be fenced off for this one key; (3) two labels saved at once from two
    # tabs are two rows, not one blob's version conflict; (4) the privacy page lists it by name. The cost is cleanup,
    # paid in the three places a person row is deleted (_drop_person_labels).
    def person_labels(self, account_id: str, viewer_id: str) -> dict[str, str]:
        """The labels `viewer_id` has set, card id -> name, on this login only."""
        if not viewer_id:
            return {}
        with self._tx() as cur:
            cur.execute(self._q("SELECT person_id, name FROM person_labels WHERE account_id=? AND viewer_id=?"),
                        (account_id, viewer_id))
            rows = cur.fetchall()
        return {r[0]: r[1] for r in rows if r[1]}

    def set_person_label(self, account_id: str, viewer_id: str, person_id: str, name: str) -> None:
        """The caller (app.py) has checked both people are on this login and are not the same person. '' clears."""
        with self._tx() as cur:
            if not name:
                cur.execute(self._q("DELETE FROM person_labels WHERE account_id=? AND viewer_id=? AND person_id=?"),
                            (account_id, viewer_id, person_id))
                return
            cur.execute(self._q(
                "INSERT INTO person_labels(account_id, viewer_id, person_id, name, updated_at) VALUES(?,?,?,?,?) "
                "ON CONFLICT(account_id, viewer_id, person_id) DO UPDATE SET name=excluded.name, "
                "updated_at=excluded.updated_at"), (account_id, viewer_id, person_id, name, _now()))

    def _drop_person_labels(self, cur, person_id: str) -> None:
        """A person row is going: every label set BY them and every label ON them, so no name outlives its card."""
        cur.execute(self._q("DELETE FROM person_labels WHERE viewer_id=? OR person_id=?"), (person_id, person_id))

    def _first_person(self, cur, account_id: str) -> dict | None:
        cur.execute(self._q(
            f"SELECT p.id, p.home_id, p.created_at FROM people p WHERE p.account_id=? "
            f"ORDER BY {self._PEOPLE_ORDER} LIMIT 1"), (account_id,))
        r = cur.fetchone()
        return {"id": r[0], "home_id": r[1] or None, "created_at": r[2]} if r else None

    def first_person_id(self, account_id: str) -> str | None:
        """The account's first person ("you"), WITHOUT creating one (ensure_default_person does)."""
        with self._tx() as cur:
            f = self._first_person(cur, account_id)
        return f["id"] if f else None

    _INVITE_COLS = ("id, token_hash, owner_id, person_id, created_at, expires_at, used_at, used_by, "
                    "cancelled_at, see_people, messages, kind, shares, max_uses, uses")

    @staticmethod
    def _invite_row(r) -> dict:
        try:
            shares = json.loads(r[12]) if r[12] else None
        except (TypeError, ValueError):
            shares = None
        return {"id": r[0], "token_hash": r[1], "owner_id": r[2], "person_id": r[3], "created_at": r[4],
                "expires_at": r[5], "used_at": r[6], "used_by": r[7], "cancelled_at": r[8],
                "see_people": bool(r[9]), "messages": bool(r[10]), "kind": r[11] or "claim",
                "shares": shares if isinstance(shares, list) else None, "max_uses": int(r[13] or 1), "uses": int(r[14] or 0)}

    def create_invite(self, owner_id: str, person_id: str, token_hash: str, expires_at: str, *,
                      kind: str = "claim", shares: list[dict] | None = None,
                      sweep_before: str | None = None, max_uses: int = 1) -> dict:
        """A new invitation. `kind` 'claim' (person_id: who is handed over) or 'connect' (person_id: the
        inviter's own "you"). `shares`: claims.clean_shares' list, stored as JSON.

        ONE LIVE LINK PER PERSON HANDED OVER: an older claim link still waiting for the same person is
        cancelled in the same transaction, so a link sent last week and forgotten cannot be used after a new
        one went out. CONNECT LINKS ARE NOT: somebody may send one to each of three friends at once. But one
        that works for several people (`max_uses` over 1, claims.FAMILY_USES) replaces the one before it.

        `sweep_before` (an ISO time): links nobody used that ran out or were taken back before it are
        deleted first, anybody's - the tidy-up rides on making a link, which is rate limited, rather
        than on a timer this server does not have (claims.KEEP_DEAD_INVITE_DAYS says how long)."""
        if kind not in claim_rules.INVITE_KINDS:
            raise ValueError(f"unknown invitation kind {kind!r}")
        if kind == "claim" and max_uses != 1:
            raise ValueError("a person is handed over to one login")
        iid, ts = _new_id(), _now()
        shares = list(shares or [])
        any_msgs = any(s.get("messages") for s in shares)
        with self._tx() as cur:
            if sweep_before:
                cur.execute(self._q(
                    "DELETE FROM claim_invites WHERE used_at IS NULL AND (expires_at < ? "
                    "OR (cancelled_at IS NOT NULL AND cancelled_at < ?))"), (sweep_before, sweep_before))
            if kind == "claim":
                cur.execute(self._q(
                    "UPDATE claim_invites SET cancelled_at=? WHERE owner_id=? AND person_id=? AND kind='claim' "
                    "AND used_at IS NULL AND cancelled_at IS NULL"), (ts, owner_id, person_id))
            if max_uses > 1:
                cur.execute(self._q(
                    "UPDATE claim_invites SET cancelled_at=? WHERE owner_id=? AND max_uses>1 "
                    "AND used_at IS NULL AND cancelled_at IS NULL"), (ts, owner_id))
            # see_people / messages are 8908b2c's two choices, kept for links made before this (accept_invite
            # reads them when `shares` is empty); a new link writes them as what its shares add up to.
            cur.execute(self._q(
                f"INSERT INTO claim_invites({self._INVITE_COLS}) VALUES(?,?,?,?,?,?,NULL,NULL,NULL,?,?,?,?,?,0)"),
                (iid, token_hash, owner_id, person_id, ts, expires_at, 1 if len(shares) > 1 else 0,
                 1 if any_msgs else 0, kind, json.dumps(shares), int(max_uses)))
        return {"id": iid, "owner_id": owner_id, "person_id": person_id, "created_at": ts,
                "expires_at": expires_at, "kind": kind, "shares": shares, "max_uses": int(max_uses), "uses": 0}

    def list_invites(self, owner_id: str, person_id: str | None = None, *, kind: str = "claim") -> list[dict]:
        """This account's invitations of one kind (for one person, if given), newest first. No tokens."""
        sql = f"SELECT {self._INVITE_COLS} FROM claim_invites WHERE owner_id=? AND kind=?"
        params: tuple = (owner_id, kind)
        if person_id:
            sql += " AND person_id=?"
            params = (owner_id, kind, person_id)
        with self._tx() as cur:
            cur.execute(self._q(sql + " ORDER BY created_at DESC"), params)
            rows = cur.fetchall()
        return [self._invite_row(r) for r in rows]

    def cancel_invite(self, owner_id: str, invite_id: str) -> int:
        """Take a waiting link back. Only the inviter; only one not yet used or cancelled."""
        with self._tx() as cur:
            cur.execute(self._q(
                "UPDATE claim_invites SET cancelled_at=? WHERE id=? AND owner_id=? "
                "AND used_at IS NULL AND cancelled_at IS NULL"), (_now(), invite_id, owner_id))
            return cur.rowcount if cur.rowcount is not None and cur.rowcount >= 0 else 0

    def invite_by_hash(self, token_hash: str) -> dict | None:
        if not token_hash:
            return None
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._INVITE_COLS} FROM claim_invites WHERE token_hash=?"),
                        (token_hash,))
            r = cur.fetchone()
        return self._invite_row(r) if r else None

    def invite_shares(self, inv: dict) -> list[dict]:
        """What an invitation shares. A link made before shares existed (8908b2c) carries its two old
        choices instead: "see your other people" meant everybody the inviter looks after."""
        if inv.get("shares") is not None:
            return inv["shares"]
        owner = inv["owner_id"]
        first = self.first_person_id(owner)
        rows = [r for r in self.people_rows(owner) if not r["home_id"] and r["id"] != inv["person_id"]]
        picked = rows if inv.get("see_people") else [r for r in rows if r["id"] == first]
        return [{"person_id": r["id"], "messages": bool(inv.get("messages"))} for r in picked]

    # -- rows made by a connection --------------------------------------------------------------------

    class _Refused(Exception):
        def __init__(self, reason: str):
            super().__init__(reason)
            self.reason = reason

    def _holds(self, cur, account_id: str, home_id: str) -> bool:
        """Does this account already have a row for this profile (the home itself, or one pointing at it)?"""
        cur.execute(self._q("SELECT id FROM people WHERE account_id=? AND (id=? OR home_id=?) LIMIT 1"),
                    (account_id, home_id, home_id))
        return cur.fetchone() is not None

    def _add_linked_row(self, cur, account_id: str, *, home_id: str, source_id: str, link_id: str,
                        ts: str) -> str | None:
        """A row on `account_id` for somebody whose profile lives at `home_id`, unless it has one already.
        Its stored name is the home's name at this moment - only ever shown if the home goes away."""
        if self._holds(cur, account_id, home_id):
            return None
        cur.execute(self._q("SELECT name FROM people WHERE id=?"), (home_id,))
        r = cur.fetchone()
        rid = _new_id()
        cur.execute(self._q(
            f"INSERT INTO people({self._PERSON_COLS}) VALUES(?,?,?,?,?,NULL,?,?,'link')"),
            (rid, account_id, (r[0] if r else "") or "Someone", ts, home_id, source_id, link_id))
        return rid

    def _messages_upsert(self, cur, link_id: str, person_id: str, subject_id: str, ts: str) -> None:
        """links.py's `messages` switch, on: `subject_id` may leave messages for `person_id` (idempotent)."""
        self._switch_upsert(cur, link_id, person_id, "messages", subject_id, ts)

    def _switch_upsert(self, cur, link_id: str, person_id: str, cap: str, subject_id: str, ts: str) -> None:
        """One of links.py's switches on, for `subject_id` on `person_id` (idempotent)."""
        cap = links.normalize_capability(cap)
        cur.execute(self._q(
            "SELECT id FROM link_permissions WHERE link_id=? AND person_id=? AND capability=? "
            "AND subject_kind='account' AND subject_id=?"), (link_id, person_id, cap, subject_id))
        if cur.fetchone():
            return
        cur.execute(self._q(
            "INSERT INTO link_permissions(id, link_id, person_id, capability, subject_kind, subject_id, "
            "expires_at, created_at) VALUES(?,?,?,?,'account',?,NULL,?)"),
            (_new_id(), link_id, person_id, cap, subject_id, ts))

    def accept_invite(self, invite_id: str, account_id: str, *, messages_back: bool = True,
                      scores_back: list[str] | None = None, calls_back: bool = False) -> tuple[str, dict | None]:
        """("ok", {kind, link_id, joined, first}) | ("gone", None) | ("claimed", None) | ("ended", None).

        SINGLE USE BY CONSTRUCTION: the invite is marked used by an UPDATE that only matches an unused,
        uncancelled, unexpired row, and only the request whose UPDATE changed exactly one row goes on.
        A link for several people is counted by the same UPDATE, and is used up when the last place is taken. Somebody
        already connected takes no place, and somebody whose sharing the owner stopped since it was made is refused.
        A CLAIM IS ONE BY CONSTRUCTION TOO: the inviter's row joins the claimer's profile through an UPDATE
        that only matches it while it is still its own home, so two people pressing "Make this mine" on two
        links for the same person get one yes and one "already". Everything - the connection, the rows, the
        switches - is written in that one transaction: a refusal anywhere rolls all of it back, and the link
        stays unused, which is right: it did not make anything theirs.

        THE CLAIMER'S FIRST PERSON IS WHO THEY ARE. ensure_default_person makes one first, so a link accepted
        by a brand-new login never makes a row that could become its "you"."""
        self.ensure_default_person(account_id)
        ts = _now()
        try:
            with self._tx() as cur:
                cur.execute(self._q(f"SELECT {self._INVITE_COLS} FROM claim_invites WHERE id=?"), (invite_id,))
                r = cur.fetchone()
                if not r:
                    return ("gone", None)
                inv = self._invite_row(r)
                owner = inv["owner_id"]
                if inv["max_uses"] > 1:
                    cur.execute(self._q("SELECT broken_at, broken_by FROM links WHERE account_lo=? AND account_hi=?"),
                                links.canonical_pair(owner, account_id))
                    had = cur.fetchone()
                    if had and had[0] and had[1] == owner and str(had[0]) >= str(inv["created_at"]):
                        return ("ended", None)
                    place = 0 if had and not had[0] else 1
                    cur.execute(self._q(
                        "UPDATE claim_invites SET uses=uses+?, used_at=CASE WHEN uses+?>=max_uses THEN ? ELSE NULL END "
                        "WHERE id=? AND used_at IS NULL AND cancelled_at IS NULL AND expires_at > ?"),
                        (place, place, ts, invite_id, ts))
                else:
                    cur.execute(self._q(
                        "UPDATE claim_invites SET used_at=?, used_by=? WHERE id=? AND used_at IS NULL "
                        "AND cancelled_at IS NULL AND expires_at > ?"), (ts, account_id, invite_id, ts))
                if cur.rowcount != 1:
                    return ("gone", None)
                me = self._first_person(cur, account_id)
                my_home = me["home_id"] or me["id"]
                link = self._link_upsert(cur, owner, account_id, account_id, ts)
                lid = link["id"]
                joined = None
                if inv["kind"] == "claim":
                    pid = inv["person_id"]
                    cur.execute(self._q(
                        "UPDATE people SET home_id=?, source_id=?, link_id=?, made_by='claim', "
                        "call_name=COALESCE(NULLIF(call_name,''), name) "
                        "WHERE id=? AND account_id=? AND (home_id IS NULL OR home_id='')"),
                        (my_home, me["id"], lid, pid, owner))
                    if cur.rowcount != 1:
                        raise self._Refused("claimed")
                    # Everything that pointed at the claimed row points at the claimer's own profile now.
                    cur.execute(self._q("UPDATE people SET home_id=? WHERE home_id=?"), (my_home, pid))
                    joined = pid
                shares = inv["shares"]
                if shares is None:
                    # A link made before shares existed (8908b2c): its two old choices, read in this same
                    # transaction ("see your other people" meant everybody the inviter looks after).
                    cur.execute(self._q(
                        f"SELECT p.id FROM people p WHERE p.account_id=? AND (p.home_id IS NULL OR p.home_id='') "
                        f"ORDER BY {self._PEOPLE_ORDER}"), (owner,))
                    homes = [x[0] for x in cur.fetchall()]
                    first_owner = homes[0] if homes else None
                    picked = [h for h in homes if h != inv["person_id"]] if inv["see_people"] else \
                        [h for h in homes if h == first_owner and h != inv["person_id"]]
                    shares = [{"person_id": h, "messages": inv["messages"]} for h in picked]
                for s in shares:
                    q = s.get("person_id")
                    if not q or q == joined:
                        continue
                    # Still the inviter's, and still a profile they look after - else it is skipped, not refused:
                    # one person deleted since the link was made must not cost the rest of the invitation.
                    cur.execute(self._q(
                        "SELECT id FROM people WHERE id=? AND account_id=? AND (home_id IS NULL OR home_id='')"),
                        (q, owner))
                    if not cur.fetchone():
                        continue
                    self._add_linked_row(cur, account_id, home_id=q, source_id=q, link_id=lid, ts=ts)
                    if s.get("messages"):
                        self._messages_upsert(cur, lid, q, account_id, ts)
                    if s.get("calls"):
                        self._switch_upsert(cur, lid, q, "call_video", account_id, ts)
                    for g in s.get("scores") or []:
                        if g in score_pass.GAMES:            # a game that stopped sharing since the link was made
                            self._scores_upsert(cur, lid, q, account_id, g, ts)
                if inv["kind"] == "connect":
                    self._add_linked_row(cur, owner, home_id=my_home, source_id=me["id"], link_id=lid, ts=ts)
                if messages_back:
                    self._messages_upsert(cur, lid, me["id"], owner, ts)
                if calls_back:
                    self._switch_upsert(cur, lid, me["id"], "call_video", owner, ts)
                if not me["home_id"]:
                    for g in scores_back or []:
                        self._scores_upsert(cur, lid, me["id"], owner, g, ts)
        except self._Refused as e:
            return (e.reason, None)
        except Exception as e:                              # noqa: BLE001 - narrowed just below
            # By NAME, because psycopg is not importable in SQLite dev: both engines call it this.
            if type(e).__name__ not in ("IntegrityError", "UniqueViolation"):
                raise
            return ("claimed", None)
        if joined:
            self._tidy_self_rows(account_id, me["id"])
        return ("ok", {"kind": inv["kind"], "link_id": lid, "joined": joined, "first": me["id"],
                       "owner_id": owner})

    def _tidy_self_rows(self, account_id: str, first_id: str) -> None:
        """After a claim: a row on the claimer's own account that now points at the claimer (they had been
        shared the very profile they took over) is them twice. A connection's row is removed; one with a
        screen of its own is kept, as a plain row."""
        for r in self.holders_of(first_id):
            if r["account_id"] != account_id or r["made_by"] != "link":
                continue
            if self.count_person_screens(account_id, r["id"]):
                self._make_plain(r, home_name=None)
            else:
                self.delete_person(account_id, r["id"])

    def _make_plain(self, r: dict, *, home_name: str | None, cur=None) -> None:
        """A row whose profile is no longer elsewhere: nothing pointing out, and still called what it was called.
        Since "I call them" may sit on any row (2026-10-05) it is KEPT as that account's label, and the name on the
        card is the profile's: a row taken over by a claim keeps its own name from before the claim (the claim never
        changed it), a connection's row the home's name. What the account sees is unchanged either way. A label the
        same as the name is dropped, so nothing reads twice."""
        prof = ((r.get("name") if r.get("made_by") == "claim" else None) or home_name or r.get("name") or "").strip()
        call = (r.get("call_name") or "").strip()
        name = prof or call or "Someone"
        label = call if call and call != name else None
        sql = self._q("UPDATE people SET name=?, call_name=?, home_id=NULL, source_id=NULL, link_id=NULL, "
                      "made_by=NULL WHERE id=?")
        if cur is not None:
            cur.execute(sql, (name, label, r["id"]))
            return
        with self._tx() as c:
            c.execute(sql, (name, label, r["id"]))

    def copy_profile_if_empty(self, from_account: str, from_pid: str, to_account: str, to_pid: str) -> list[str]:
        """"Most of the work already done": each profile key (picture, page) the claimer has not set yet is
        copied from the row the inviter made. Never over something the claimer already has."""
        copied = []
        for key in sorted(claim_rules.PROFILE_KEYS):
            dst = self.get_state(to_account, person_scope(to_pid), key)
            if dst.get("version") or dst.get("data"):
                continue
            src = self.get_state(from_account, person_scope(from_pid), key)
            if not src.get("data"):
                continue
            status, _ = self.put_state(to_account, person_scope(to_pid), key, src["data"], dst.get("version", 0))
            if status == "ok":
                copied.append(key)
        return copied

    # -- ending a connection --------------------------------------------------------------------------

    def unlink(self, a: str, b: str, broken_by: str) -> int:
        """"Stop sharing", from either side: undo what the connection between a and b made, then break it.

          * a row the connection MADE ('link') is removed with its settings - unless the account holding it
            gave it a screen, when it stays as that account's own plain row (nobody's screen loses its person);
          * a row the connection JOINED ('claim') goes back to being its account's own plain row, called what
            that account called it, with whatever picture and page it had before the claim (the claimer's
            later changes stay the claimer's), and rows that were shared FROM it point at it again;
          * links.py's break: every permission on the link goes, and the link is marked broken.
          * and every grant to use or ring each other's screens goes too (2026-12-31): somebody no longer connected has no
            way to call (Mike, row 2.914). It used to stay, and the Remote page was the only place that showed it.
        Never a home row. Message history is left alone (break_link says why). 1 if a link was broken, else 0."""
        link = self.get_link(a, b)
        if not link or not links.link_is_active(link):
            return 0
        lid, ts = link["id"], _now()
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._PERSON_COLS} FROM people WHERE link_id=?"), (lid,))
            rows = [self._person_full(r) for r in cur.fetchall()]
            for r in rows:
                if r["made_by"] == "claim":
                    self._make_plain(r, home_name=None, cur=cur)
                    cur.execute(self._q("UPDATE people SET home_id=? WHERE source_id=? AND id<>?"),
                                (r["id"], r["id"], r["id"]))
                    continue
                cur.execute(self._q("SELECT COUNT(*) FROM profiles WHERE user_id=? AND person_id=?"),
                            (r["account_id"], r["id"]))
                if cur.fetchone()[0]:
                    cur.execute(self._q("SELECT name FROM people WHERE id=?"), (r["home_id"],))
                    h = cur.fetchone()
                    self._make_plain(r, home_name=h[0] if h else None, cur=cur)
                    continue
                cur.execute(self._q("DELETE FROM state WHERE user_id=? AND profile_id=?"),
                            (r["account_id"], person_scope(r["id"])))
                self._drop_person_labels(cur, r["id"])
                cur.execute(self._q("DELETE FROM people WHERE id=? AND account_id=?"), (r["id"], r["account_id"]))
            cur.execute(self._q("DELETE FROM link_permissions WHERE link_id=?"), (lid,))
            cur.execute(self._q("DELETE FROM score_letters WHERE link_id=?"), (lid,))
            for owner, subject in ((a, b), (b, a)):
                cur.execute(self._q("DELETE FROM drive_grants WHERE owner_id=? AND subject_kind='account' AND subject_id=?"),
                            (owner, subject))
            cur.execute(self._q("UPDATE links SET broken_at=?, broken_by=? WHERE id=?"), (ts, broken_by, lid))
        return 1

    def jam_votes(self, key: str) -> list[tuple[str, dict]]:
        """Everybody's row of game jam votes (game_jam.py), each with whose profile it is: a card's is its home's."""
        with self._tx() as cur:
            cur.execute(self._q("SELECT p.id, p.home_id, s.data FROM state s JOIN people p "
                                "ON p.account_id = s.user_id AND s.profile_id = CAST(? AS TEXT) || p.id WHERE s.key=?"),
                        (person_scope(""), key))
            return [(r[1] or r[0], json.loads(r[2])) for r in cur.fetchall()]

    # -- game scores on their way to a connected person (score_pass.py, row 2.727) -------------------------------

    def _scores_upsert(self, cur, link_id: str, person_id: str, subject_id: str, game: str, ts: str) -> None:
        """`subject_id` may have `person_id`'s scores for one game (idempotent)."""
        cap = score_pass.capability(game)
        cur.execute(self._q(
            "SELECT id FROM link_permissions WHERE link_id=? AND person_id=? AND capability=? "
            "AND subject_kind='account' AND subject_id=?"), (link_id, person_id, cap, subject_id))
        if cur.fetchone():
            return
        cur.execute(self._q(
            "INSERT INTO link_permissions(id, link_id, person_id, capability, subject_kind, subject_id, "
            "expires_at, created_at) VALUES(?,?,?,?,'account',?,NULL,?)"),
            (_new_id(), link_id, person_id, cap, subject_id, ts))

    def score_games(self, link_id: str, owner: str, other: str, person_id: str | None = None) -> list[str]:
        """The games `owner` shares with `other` on this connection: for one of their people, or for any of them."""
        sql = ("SELECT DISTINCT lp.capability FROM link_permissions lp JOIN people p ON p.id = lp.person_id "
               "WHERE lp.link_id=? AND lp.subject_kind='account' AND lp.subject_id=? AND p.account_id=?")
        with self._tx() as cur:
            cur.execute(self._q(sql + (" AND p.id=?" if person_id else "")),
                        (link_id, other, owner) + ((person_id,) if person_id else ()))
            caps = {r[0] for r in cur.fetchall()}
        return [g for g in score_pass.GAMES if score_pass.capability(g) in caps]

    def set_score_games(self, link_id: str, person_id: str, other: str, games: list[str]) -> None:
        """Exactly these games, for one person. A game turned off deletes what was waiting, both ways."""
        ts = _now()
        with self._tx() as cur:
            for g in score_pass.GAMES:
                if g in games:
                    self._scores_upsert(cur, link_id, person_id, other, g, ts)
                    continue
                cur.execute(self._q("DELETE FROM link_permissions WHERE link_id=? AND person_id=? AND capability=? AND "
                                    "subject_kind='account' AND subject_id=?"), (link_id, person_id, score_pass.capability(g), other))
                cur.execute(self._q("DELETE FROM score_letters WHERE from_person=? AND to_account=? AND game=?"),
                            (person_id, other, g))
            self._drop_unwanted_scores(cur, person_id)

    def _drop_unwanted_scores(self, cur, person_id: str) -> None:
        """Letters waiting for this person's login that nobody on it can collect now: no one there still shares that game
        with whoever sent them. Called after a switch goes off, before the person's own row does.

        Another of the login's people still sharing it: the letter stays, it is for them too. FOR telling the sender, or
        keeping it for a day: they may still share. AGAINST, and it decides it: they lose nothing. It is a copy of numbers
        their own device keeps, and it is sent afresh when they next play, if the game is on again both ways."""
        cur.execute(self._q("SELECT account_id FROM people WHERE id=?"), (person_id,))
        row = cur.fetchone()
        if not row:
            return
        cur.execute(self._q(
            "DELETE FROM score_letters WHERE to_account=? AND NOT EXISTS ("
            "SELECT 1 FROM link_permissions lp JOIN people reader ON reader.id = lp.person_id "
            "JOIN people sender ON sender.id = score_letters.from_person "
            "WHERE reader.account_id = score_letters.to_account AND lp.subject_kind='account' "
            "AND lp.subject_id = sender.account_id AND lp.capability = CAST(? AS TEXT) || score_letters.game)"),
            (row[0], score_pass.CAP_PREFIX))

    def score_partners(self, account: str, person_id: str, game: str) -> list[dict]:
        """Who this person shares the game with AND who shares it back: [{link_id, account, person}]."""
        cap = score_pass.capability(game)
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT DISTINCT l.id, mine.subject_id, theirs.person_id FROM link_permissions mine "
                "JOIN links l ON l.id = mine.link_id AND l.broken_at IS NULL "
                "JOIN link_permissions theirs ON theirs.link_id = l.id AND theirs.capability = mine.capability "
                "AND theirs.subject_kind='account' AND theirs.subject_id=? "
                "JOIN people p ON p.id = theirs.person_id AND p.account_id = mine.subject_id "
                "WHERE mine.person_id=? AND mine.capability=? AND mine.subject_kind='account'"), (account, person_id, cap))
            return [{"link_id": r[0], "account": r[1], "person": r[2]} for r in cur.fetchall()]

    def leave_scores(self, person_id: str, to: list[dict], game: str, data: dict) -> None:
        """One letter to each connection, in place of any still waiting there. `to`: score_partners' answer."""
        ts, text = _now(), json.dumps(data)
        with self._tx() as cur:
            for account, link_id in {t["account"]: t["link_id"] for t in to}.items():
                # A new id each time: "I have it" about the last one cannot delete this one.
                cur.execute(self._q(
                    "INSERT INTO score_letters(id, link_id, from_person, to_account, game, data, created_at) VALUES(?,?,?,?,?,?,?) "
                    "ON CONFLICT(from_person, to_account, game) DO UPDATE SET id=excluded.id, link_id=excluded.link_id, "
                    "data=excluded.data, created_at=excluded.created_at"), (_new_id(), link_id, person_id, account, game, text, ts))

    def waiting_scores(self, account: str, link_ids: list[str], game: str) -> list[dict]:
        """What waits for this login from these connections, for one game. Still shared, by the row that says so."""
        if not link_ids:
            return []
        marks = ",".join("?" for _ in link_ids)
        with self._tx() as cur:
            cur.execute(self._q(
                f"SELECT s.id, s.from_person, s.data FROM score_letters s JOIN link_permissions lp ON lp.link_id = s.link_id "
                f"AND lp.person_id = s.from_person AND lp.capability=? AND lp.subject_kind='account' AND lp.subject_id = s.to_account "
                f"WHERE s.to_account=? AND s.game=? AND s.link_id IN ({marks})"),
                (score_pass.capability(game), account, game, *link_ids))
            return [{"id": r[0], "from": r[1], "data": json.loads(r[2])} for r in cur.fetchall()]

    def drop_scores(self, account: str, ids: list[str], before: str) -> None:
        """Letters this login says it has, and anybody's that waited since before `before`."""
        with self._tx() as cur:
            for i in ids:
                cur.execute(self._q("DELETE FROM score_letters WHERE id=? AND to_account=?"), (i, account))
            cur.execute(self._q("DELETE FROM score_letters WHERE created_at < ?"), (before,))

    # -- "may they leave messages for my people", per connection ---------------------------------------

    def _shared_sources(self, cur, link_id: str, owner: str, other: str) -> list[str]:
        """The owner's rows the other account holds through this connection."""
        cur.execute(self._q(
            "SELECT DISTINCT p.source_id FROM people p JOIN people s ON s.id = p.source_id "
            "WHERE p.account_id=? AND p.link_id=? AND s.account_id=?"), (other, link_id, owner))
        return [r[0] for r in cur.fetchall() if r[0]]

    def link_messages(self, link_id: str, owner: str, other: str) -> bool:
        """May `other` leave messages for any of `owner`'s people through this connection?"""
        return self._link_any(link_id, owner, other, "messages")

    def link_calls(self, link_id: str, owner: str, other: str) -> bool:
        """May `other` call any of `owner`'s people through this connection?"""
        return self._link_any(link_id, owner, other, "call_video")

    def _link_any(self, link_id: str, owner: str, other: str, cap: str) -> bool:
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT lp.id FROM link_permissions lp JOIN people p ON p.id = lp.person_id "
                "WHERE lp.link_id=? AND lp.capability=? AND lp.subject_id=? AND p.account_id=? LIMIT 1"),
                (link_id, cap, other, owner))
            return cur.fetchone() is not None

    def callers_by_connection(self, person_id: str) -> list[str]:
        """The logins an unbroken connection lets call this person."""
        return [r["account"] for r in self._call_links("lp.person_id=?", person_id)]

    def callable_by_connection(self, account: str) -> list[dict]:
        """[{owner, person_id}]: whom this login may call because of a connection."""
        return [{"owner": r["owner"], "person_id": r["person_id"]} for r in self._call_links("lp.subject_id=?", account)]

    def _call_links(self, where: str, value: str) -> list[dict]:
        # The person's login has to be an end of the link, and the caller the other: links.may's rule, for a whole list.
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT lp.subject_id, p.account_id, p.id FROM link_permissions lp JOIN links l ON l.id = lp.link_id "
                "JOIN people p ON p.id = lp.person_id "
                f"WHERE {where} AND lp.capability='call_video' AND lp.subject_kind='account' AND lp.expires_at IS NULL "
                "AND l.broken_at IS NULL AND ((l.account_lo = p.account_id AND l.account_hi = lp.subject_id) "
                "OR (l.account_hi = p.account_id AND l.account_lo = lp.subject_id)) ORDER BY lp.created_at, lp.id"), (value,))
            return [{"account": r[0], "owner": r[1], "person_id": r[2]} for r in cur.fetchall()]

    def set_link_messages(self, link_id: str, owner: str, other: str, on: bool) -> int:
        """Turn "may leave messages" on or off for every one of `owner`'s people `other` holds through this
        connection. Touches only `messages` rows whose subject is `other` on `owner`'s people."""
        return self._set_link_all(link_id, owner, other, "messages", on)

    def set_link_calls(self, link_id: str, owner: str, other: str, on: bool) -> int:
        """...and "may call", the same way."""
        return self._set_link_all(link_id, owner, other, "call_video", on)

    def _set_link_all(self, link_id: str, owner: str, other: str, cap: str, on: bool) -> int:
        ts = _now()
        with self._tx() as cur:
            sources = self._shared_sources(cur, link_id, owner, other)
            if on:
                for s in sources:
                    self._switch_upsert(cur, link_id, s, cap, other, ts)
                return len(sources)
            cur.execute(self._q(
                "DELETE FROM link_permissions WHERE link_id=? AND capability=? AND subject_id=? "
                "AND person_id IN (SELECT id FROM people WHERE account_id=?)"), (link_id, cap, other, owner))
            return cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0

    def link_games(self, link_id: str, owner: str, other: str) -> bool:
        """May `other` start a game with any of `owner`'s people? Yes, unless `owner` said not (links.py `games_off`)."""
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT lp.id FROM link_permissions lp JOIN people p ON p.id = lp.person_id "
                "WHERE lp.link_id=? AND lp.capability='games_off' AND lp.subject_id=? AND p.account_id=? LIMIT 1"),
                (link_id, other, owner))
            return cur.fetchone() is None

    def set_link_games(self, link_id: str, owner: str, other: str, on: bool) -> None:
        """Turn "may start games" on or off for every one of `owner`'s people `other` holds through this connection."""
        with self._tx() as cur:
            cur.execute(self._q(
                "DELETE FROM link_permissions WHERE link_id=? AND capability='games_off' AND subject_id=? "
                "AND person_id IN (SELECT id FROM people WHERE account_id=?)"), (link_id, other, owner))
            for s in [] if on else self._shared_sources(cur, link_id, owner, other):
                cur.execute(self._q(
                    "INSERT INTO link_permissions(id, link_id, person_id, capability, subject_kind, subject_id, "
                    "expires_at, created_at) VALUES(?,?,?,'games_off','account',?,NULL,?)"), (_new_id(), link_id, s, other, _now()))

    def link_switch(self, link_id: str, person_id: str, cap: str, subject: str) -> bool:
        """Is this one permission on this one person there for `subject`?"""
        with self._tx() as cur:
            cur.execute(self._q("SELECT id FROM link_permissions WHERE link_id=? AND person_id=? AND capability=? "
                                "AND subject_kind='account' AND subject_id=? AND expires_at IS NULL"),
                        (link_id, person_id, links.normalize_capability(cap), subject))
            return cur.fetchone() is not None

    def set_link_switch(self, link_id: str, person_id: str, cap: str, subject: str, on: bool) -> None:
        cap = links.normalize_capability(cap)
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM link_permissions WHERE link_id=? AND person_id=? AND capability=? "
                                "AND subject_kind='account' AND subject_id=?"), (link_id, person_id, cap, subject))
            if on:
                cur.execute(self._q(
                    "INSERT INTO link_permissions(id, link_id, person_id, capability, subject_kind, subject_id, "
                    "expires_at, created_at) VALUES(?,?,?,?,'account',?,NULL,?)"), (_new_id(), link_id, person_id, cap, subject, _now()))

    def shared_people(self, link_id: str, owner: str, other: str) -> list[str]:
        """The owner's people the other login holds a card for through this connection."""
        with self._tx() as cur:
            return self._shared_sources(cur, link_id, owner, other)

    def come_caps(self, link_id: str) -> list[tuple[str, str, str, str]]:
        """Both ways at once: (the person's login, the person, which come_asks.py capability, the login holding it)."""
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT p.account_id, lp.person_id, lp.capability, lp.subject_id FROM link_permissions lp "
                "JOIN people p ON p.id = lp.person_id WHERE lp.link_id=? AND lp.subject_kind='account' "
                "AND lp.capability IN (?,?,?)"), (link_id, *come_asks.CAPS))
            return [tuple(r) for r in cur.fetchall()]

    def cap_pairs(self, link_id: str, cap: str) -> set[tuple[str, str]]:
        """{(the login it is about, the login holding it)} for one capability on a connection."""
        with self._tx() as cur:
            cur.execute(self._q("SELECT DISTINCT p.account_id, lp.subject_id FROM link_permissions lp JOIN people p ON p.id = lp.person_id "
                                "WHERE lp.link_id=? AND lp.subject_kind='account' AND lp.capability=?"), (link_id, cap))
            return {(r[0], r[1]) for r in cur.fetchall()}

    # -- 8908b2c's claims, carried over once ------------------------------------------------------------

    def _migrate_old_claims(self) -> int:
        """`person_claims` (8908b2c: the claimed person stayed on the inviter's account, with a row naming
        the claimer) becomes the home model, then the table is dropped - a table nothing reads would tell the
        privacy page we keep a record we no longer use. SAFE EITHER WAY: no table, nothing happens; each row
        is carried over idempotently, so a migration cut short by a restart finishes on the next one.

        For each old claim: the person joins the claimer's own first person (their picture and page are
        copied to the claimer if theirs are empty - the claimer's own changes lived on that person), the
        inviter keeps the old name as "I call them", and the people the claimer could see become rows on
        the claimer's account. The `messages` switches the old claim wrote are already on the link."""
        if "person_claims" not in self._table_names():
            return 0
        with self._tx() as cur:
            cur.execute("SELECT person_id, owner_id, account_id, see_people, messages FROM person_claims")
            old = cur.fetchall()
        n = 0
        for pid, owner, acct, see, _msgs in old:
            row = self.person_row(pid)
            if not row or row["account_id"] != owner or not acct or acct == owner:
                continue
            first = self.ensure_default_person(acct)
            link = self.create_link(owner, acct, created_by=acct)
            ts = _now()
            with self._tx() as cur:
                if not row["home_id"]:
                    cur.execute(self._q(
                        "UPDATE people SET home_id=?, source_id=?, link_id=?, made_by='claim', "
                        "call_name=COALESCE(NULLIF(call_name,''), name) WHERE id=?"), (first, first, link["id"], pid))
                    cur.execute(self._q("UPDATE people SET home_id=? WHERE home_id=?"), (first, pid))
                cur.execute(self._q(
                    f"SELECT p.id FROM people p WHERE p.account_id=? AND (p.home_id IS NULL OR p.home_id='') "
                    f"ORDER BY {self._PEOPLE_ORDER}"), (owner,))
                homes = [x[0] for x in cur.fetchall()]
                seen = homes if see else homes[:1]
                for q in seen:
                    self._add_linked_row(cur, acct, home_id=q, source_id=q, link_id=link["id"], ts=ts)
            if not row["home_id"]:
                self.copy_profile_if_empty(owner, pid, acct, first)
            n += 1
        with self._tx() as cur:
            cur.execute("DROP TABLE IF EXISTS person_claims")
        return n

    def count_person_screens(self, account_id: str, person_id: str) -> int:
        with self._tx() as cur:
            cur.execute(self._q("SELECT COUNT(*) FROM profiles WHERE user_id=? AND person_id=?"),
                        (account_id, person_id))
            return cur.fetchone()[0]

    def delete_person(self, account_id: str, person_id: str) -> None:
        """Remove a person and their per-person settings (bindings, output routing).

        The CALLER must have refused this if they still have screens - see app.py. A
        delete that silently took N screens with it is exactly the destructive surprise
        this project avoids, so the refusal lives at the edge where it can explain
        itself. Their append-only events are left in place; the trigger forbids deleting
        them, and that is the point.

        A PROFILE OTHER ACCOUNTS HOLD (2026-10-04 night): their rows stay, as their own plain rows named
        what they called them (a GUESS - Mike's list; the case for the opposite is that the person meant to
        leave everybody's page, which "Stop sharing" with each of them does). The switches on this person
        go with it."""
        scope = person_scope(person_id)
        row = self.person_row(person_id)
        mine = bool(row) and row["account_id"] == account_id
        holders = self.holders_of(person_id) if mine and not row["home_id"] else []
        with self._tx() as cur:
            for h in holders:
                self._make_plain(h, home_name=row["name"], cur=cur)
            if mine:
                cur.execute(self._q("DELETE FROM link_permissions WHERE person_id=?"), (person_id,))
                cur.execute(self._q("DELETE FROM score_letters WHERE from_person=?"), (person_id,))
                self._drop_unwanted_scores(cur, person_id)
                # A row a connection put here takes the permissions that came with it (drop_held_row says which),
                # so deleting your card for somebody does not leave you able to message them through it.
                if row["home_id"]:
                    self._drop_copy_permissions(cur, row)
            cur.execute(self._q("DELETE FROM state WHERE user_id=? AND profile_id=?"), (account_id, scope))
            # History they chose to keep here goes with them (2026-10-07): it is not the append-only log.
            cur.execute(self._q("DELETE FROM history WHERE user_id=? AND person_id=?"), (account_id, person_id))
            cur.execute(self._q("DELETE FROM history_totals WHERE user_id=? AND person_id=?"), (account_id, person_id))
            for table in ("pass_letters", "pass_devices"):
                cur.execute(self._q(f"DELETE FROM {table} WHERE user_id=? AND person_id=?"), (account_id, person_id))
            if mine:
                self._drop_person_labels(cur, person_id)
                cur.execute(self._q("DELETE FROM turn_games WHERE a_person=? OR b_person=?"), (person_id, person_id))
                cur.execute(self._q("DELETE FROM chat_messages WHERE from_person=? OR to_person=?"), (person_id, person_id))
            cur.execute(self._q("DELETE FROM people WHERE id=? AND account_id=?"), (person_id, account_id))

    def ensure_default_person(self, account_id: str, name: str = "Me") -> str:
        """Return this account's first person, creating one if the account has none.

        LAZY, NOT A BOOT MIGRATION. Every account that predates this layer has data
        hanging off the account directly, and this is where it gets adopted - on the
        first request that needs a person, per account, idempotently. That works
        identically on the SQLite dev file and on the live Postgres without a separate
        migration script anyone has to remember to run.

        Two adoptions happen here:
          * every screen with no person becomes this person's;
          * legacy per-user STATE rows (scope "_user" - input bindings and output
            routing, the things that actually matter) are re-keyed to this person.

        Legacy per-user EVENTS are deliberately left behind. The append-only trigger
        forbids updating them, and the only per-user stream is the `remote` output
        channel's notification mailbox - transient messages, not a record worth
        contorting the schema to rescue.
        """
        with self._tx() as cur:
            r = self._first_person(cur, account_id)
            if r is not None:
                return r["id"]
            pid, ts = _new_id(), _now()
            cur.execute(self._q("INSERT INTO people(id, account_id, name, created_at) VALUES(?,?,?,?)"),
                        (pid, account_id, name, ts))
            cur.execute(self._q(
                "UPDATE profiles SET person_id=? WHERE user_id=? AND (person_id IS NULL OR person_id='')"),
                (pid, account_id))
            # The target scope is brand new, so this can never collide with an existing
            # (user_id, profile_id, key) primary key.
            cur.execute(self._q("UPDATE state SET profile_id=? WHERE user_id=? AND profile_id=?"),
                        (person_scope(pid), account_id, LEGACY_PERSON_SCOPE))
        return pid

    # ---------------------------------------------------------------- profiles
    # A screen BELONGS TO A PERSON, and that is what lets the kiosk stay dumb: it is
    # opened as kiosk.html?profile=<id>, so if the screen names its person then the kiosk
    # needs no person-picking step at all. A shared device works with zero device-side UI.
    def create_profile(self, user_id: str, name: str, person_id: str = "") -> dict:
        pid, ts = _new_id(), _now()
        with self._tx() as cur:
            cur.execute(self._q("INSERT INTO profiles(id, user_id, person_id, name, created_at) VALUES(?,?,?,?,?)"),
                        (pid, user_id, person_id, name, ts))
        return {"id": pid, "name": name, "person_id": person_id, "created_at": ts}

    def list_profiles(self, user_id: str, person_id: str | None = None) -> list[dict]:
        """All the account's screens, or just one person's.

        The filter is OPTIONAL on purpose. The home shell asks per person; anything that
        legitimately wants the whole account (the kiosk's "any screen will do" fallback)
        still gets it, and every row names its person either way."""
        sql = "SELECT id, name, person_id, created_at FROM profiles WHERE user_id=?"
        params: tuple = (user_id,)
        if person_id:
            sql += " AND person_id=?"
            params = (user_id, person_id)
        with self._tx() as cur:
            cur.execute(self._q(sql + " ORDER BY created_at"), params)
            rows = cur.fetchall()
        return [{"id": r[0], "name": r[1], "person_id": r[2] or "", "created_at": r[3]} for r in rows]

    def get_profile(self, user_id: str, pid: str) -> dict | None:
        """Ownership is enforced here: only the owning user sees a profile."""
        with self._tx() as cur:
            cur.execute(self._q("SELECT id, name, person_id, created_at FROM profiles WHERE user_id=? AND id=?"),
                        (user_id, pid))
            r = cur.fetchone()
            if r is None:
                return None
            cur.execute(self._q("SELECT id, type, position FROM profile_modules WHERE profile_id=? ORDER BY position"),
                        (pid,))
            mods = cur.fetchall()
        return {
            "id": r[0], "name": r[1], "person_id": r[2] or "", "created_at": r[3],
            "modules": [{"id": m[0], "type": m[1], "position": m[2]} for m in mods],
        }

    def profile_place(self, pid: str) -> dict | None:
        """{account, person_id} of a dashboard, whoever's it is. NOT a permission: seats.py asks that next."""
        with self._tx() as cur:
            cur.execute(self._q("SELECT user_id, person_id FROM profiles WHERE id=?"), (pid,))
            r = cur.fetchone()
        return {"account": r[0], "person_id": r[1] or ""} if r else None

    def rename_profile(self, user_id: str, pid: str, name: str) -> None:
        with self._tx() as cur:
            cur.execute(self._q("UPDATE profiles SET name=? WHERE id=? AND user_id=?"),
                        (name, pid, user_id))

    def move_profile(self, user_id: str, pid: str, person_id: str) -> None:
        with self._tx() as cur:
            cur.execute(self._q("UPDATE profiles SET person_id=? WHERE id=? AND user_id=?"),
                        (person_id, pid, user_id))

    def delete_profile(self, user_id: str, pid: str) -> None:
        """Delete a profile, its module instances, and their overwrite state.

        EVENTS ARE NOT TOUCHED — a DB trigger forbids deleting them, and that is the
        point: the points ledger and gameplay telemetry are the RECORD, and deleting a
        screen must not be a way to quietly erase a score. The rows are left in place,
        keyed to a profile id that no longer resolves. Callers should tell the user this
        before they confirm, because it also means the history is not coming back when
        they make a new screen.
        """
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM profile_modules WHERE profile_id=?"), (pid,))
            cur.execute(self._q("DELETE FROM state WHERE user_id=? AND profile_id=?"), (user_id, pid))
            # Notes left on it since 2026-12-23 are not the log: they go with the screen (notes.py).
            cur.execute(self._q("DELETE FROM screen_notes WHERE user_id=? AND profile_id=?"), (user_id, pid))
            cur.execute(self._q("DELETE FROM profiles WHERE id=? AND user_id=?"), (pid, user_id))

    def add_module(self, pid: str, type_: str) -> dict:
        mid, ts = _new_id(), _now()
        with self._tx() as cur:
            cur.execute(self._q("SELECT COALESCE(MAX(position), -1) + 1 FROM profile_modules WHERE profile_id=?"),
                        (pid,))
            pos = cur.fetchone()[0]
            cur.execute(self._q("INSERT INTO profile_modules(id, profile_id, type, position, created_at) VALUES(?,?,?,?,?)"),
                        (mid, pid, type_, pos, ts))
        return {"id": mid, "type": type_, "position": pos}

    def remove_module(self, user_id: str, pid: str, mid: str) -> None:
        # Removes the instance and its OVERWRITE config state. Its append-only
        # events are deliberately LEFT INTACT — progress/clinical data outlives the
        # module that produced it.
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM profile_modules WHERE id=? AND profile_id=?"), (mid, pid))
            cur.execute(self._q("DELETE FROM state WHERE user_id=? AND profile_id=? AND key=?"), (user_id, pid, mid))

    # ------------------------------------------------------------- pairing
    # HOW A DEVICE JOINS AN ACCOUNT WITHOUT ANYONE TRANSCRIBING A URL.
    #
    # The old flow asked a person to read an IP address off one machine and type it into a
    # browser on another. That is an IT task wearing the clothes of a product, and it is
    # the reason the media agent was unusable by the people it exists for.
    #
    # Instead, the SIX-CHARACTER CODE, which is how Plex, Chromecast and Tailscale all do
    # this and why nobody transcribes a URL to use them:
    #
    #   1. the agent asks the platform for a code (unauthenticated - it has no account);
    #   2. it prints the code, and the addresses it thinks it can be reached at;
    #   3. the person types the code into the Media panel, signed in;
    #   4. the browser probes the addresses and keeps the one that answers.
    #
    # STEP 4 IS THE POINT. The agent does not know which of its addresses the browser can
    # actually reach - localhost only works when they are the same machine, a LAN address
    # only from the same network - and it has no way to find out. The BROWSER knows,
    # because it is the thing doing the reaching. So the agent offers candidates and the
    # browser decides, and the question "which address do I type" stops existing.
    #
    # A code is SINGLE USE and expires. Claiming requires a signed-in account, so the
    # attack to care about is guessing someone else's live code and attaching their agent
    # to your own account - which is why the alphabet is 32 characters wide, the window is
    # fifteen minutes, and app.py rate-limits wrong guesses per account.
    def create_pairing(self, agent_id: str, label: str, base_urls: list[str]) -> dict:
        code, ts = _pair_code(), _now()
        expires = _later(PAIR_TTL_SECONDS)
        with self._tx() as cur:
            cur.execute(self._q(
                "INSERT INTO pairings(code, agent_id, label, base_urls, created_at, expires_at, "
                "claimed_by, claimed_at) VALUES(?,?,?,?,?,?,?,?)"),
                (code, agent_id, label, json.dumps(base_urls), ts, expires, None, None))
        return {"code": code, "expires_at": expires}

    def get_pairing(self, code: str) -> dict | None:
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT code, agent_id, label, base_urls, created_at, expires_at, claimed_by, claimed_at "
                "FROM pairings WHERE code=?"), (code,))
            r = cur.fetchone()
        if r is None:
            return None
        return {"code": r[0], "agent_id": r[1], "label": r[2], "base_urls": json.loads(r[3]),
                "created_at": r[4], "expires_at": r[5], "claimed_by": r[6], "claimed_at": r[7]}

    def claim_pairing(self, code: str, account_id: str) -> tuple[str, dict | None]:
        """Consume a code for an account. Returns (status, pairing).

        Statuses: ok / unknown / expired / claimed. They are DISTINCT on purpose, because
        "that code has already been used" and "no such code" are different problems for
        the person standing there, and telling them the wrong one sends them to reinstall
        something that was working. The claim is a conditional UPDATE, so two browsers
        racing the same code cannot both win."""
        now = _now()
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT agent_id, label, base_urls, expires_at, claimed_by FROM pairings WHERE code=?"),
                (code,))
            r = cur.fetchone()
            if r is None:
                return ("unknown", None)
            if r[4]:
                return ("claimed", None)
            if now > r[3]:
                return ("expired", None)
            cur.execute(self._q(
                "UPDATE pairings SET claimed_by=?, claimed_at=? WHERE code=? AND claimed_by IS NULL"),
                (account_id, now, code))
            if cur.rowcount != 1:
                return ("claimed", None)      # somebody else took it between the read and the write
        return ("ok", {"agent_id": r[0], "label": r[1], "base_urls": json.loads(r[2])})

    def sweep_pairings(self) -> int:
        """Drop codes that are spent or long past. /api/pair/request is unauthenticated -
        anyone can create rows - so something has to bound the table, and a sweep on write
        is cheaper than a scheduled job on a server that may sleep. Claimed rows are kept
        for a while so a second attempt can still say "already used" rather than the much
        more confusing "no such code"."""
        cutoff = _later(-24 * 3600)
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM pairings WHERE expires_at < ? AND claimed_by IS NULL"),
                        (_now(),))
            n = cur.rowcount
            cur.execute(self._q("DELETE FROM pairings WHERE claimed_at IS NOT NULL AND claimed_at < ?"),
                        (cutoff,))
        return n

    # ------------------------------------------------- what we actually store
    # THE PRIVACY PAGE IS GENERATED FROM THIS, NOT WRITTEN BESIDE IT. Mike:
    #
    #   "The privacy list should maybe be linked to a live list or something. It could grow
    #    and we shouldn't act like what we have now is the full list forever."
    #
    # He is right, and the reason is a bug that had already happened: the landing page said
    # the server holds "your email address, the names of the screens you made, which modules
    # are on them, and a few hundred bytes of settings and scores - THAT IS ALL OF IT", and by
    # the time anybody re-read it the database also held A PERSON'S NAME, append-only event
    # streams, media-source URLs and drive grants. **The strongest claim on the page had
    # quietly become false**, and the page invites people to check.
    #
    # *** SO THE ANTI-DRIFT MECHANISM IS THE POINT, NOT THE TEXT. *** `describe_storage`
    # reads the REAL table list out of the database and joins it to these descriptions. A
    # table nobody has described comes back flagged as undocumented and SAYS SO ON THE PUBLIC
    # PAGE. Adding a table without explaining it is therefore not a silent act - it publishes
    # its own omission.
    #
    # That is deliberately uncomfortable. It is meant to be.
    # (description, is_personal, WHAT TURNS IT ON)
    #
    # *** THE THIRD ELEMENT SAYS WHAT ACT CREATES THE ROW, and it is not a boolean. *** The
    # review asked for an "on/off column per account" so that "every one of these is opt in"
    # would be visible rather than asserted. A true/false toggle would have overclaimed in
    # exactly the way the old privacy headline did: `profiles` is not opt-in, it IS the
    # product — you cannot have a screen and not have a row saying you made one.
    #
    # What is actually true, and stronger, is that NOTHING HERE EXISTS BECAUSE SOMEBODY MADE
    # AN ACCOUNT. Every row is caused by a specific thing the person did, and naming that act
    # is checkable in a way a green tick is not. Same correction as the headline: claim the
    # thing the data supports.
    STORAGE_NOTES = {
        "profiles":        ("The screens you made, and what you called them.", False,
                            "when you make a screen"),
        "profile_modules": ("Which modules are on each screen, and in what order.", False,
                            "when you add a module to a screen"),
        # The weather town (MIKE_LIST_20260930, Weather item 6): the Weather panel keeps the
        # place in its own settings, here, so this row is where it is declared. Said in full
        # because a town IS a location, and NEVER_STORED below used to say "your location" flat.
        "state":           ("Settings for those modules - a photo interval, a theme, a "
                            "layout. Small, and yours. For the question games: who is playing "
                            "(people picked from your login, and the names typed in for guests), "
                            "each guest's level and how each question has gone, on the screen they "
                            "play on; for each person picked from your login, their level in each "
                            "game and where their games start (their usual starting level, and any "
                            "game's own) are kept with them instead, on your login, so they are the "
                            "same on each of their screens. Somebody you are connected with keeps "
                            "their own levels: playing here reads and changes only your login's. "
                            "Also the name you sign notes with, "
                            "if you choose one. The notes you make with the Nimrod guide: what you "
                            "wrote, when, and where on the site you were (the page, what was picked "
                            "on it, who the screen was for, and whether it was a test person). If you "
                            "wrap up a walkthrough: the AI's summary and sorted lists, which note each "
                            "line came from, how far you got going through them, the name of the file "
                            "you saved, and the last few wrap-ups you finished. Wrapping up with an AI "
                            "sends only the notes you chose to it - to Claude through this server only "
                            "if you chose Claude - and never who made them; the folder you save into is "
                            "remembered in your browser, never here. Your page: the parts on it, what you wrote in "
                            "About me, who can see your page, which parts of it they are "
                            "shown, its colors, and whether it shows older messages. And if "
                            "you set your location (Settings, People): the town's name and its "
                            "position rounded to about 11 km, with your own settings, for the weather, "
                            "tonight's sky and when it gets dark. The zip code you type is not kept. If "
                            "you give a Weather panel a different place: the town "
                            "you typed, the match you picked with its position rounded to "
                            "about 11 km, and the last forecast, so the panel knows where to "
                            "look and still has something to show without a connection. "
                            "That place is also sent to Open-Meteo, a free weather service, "
                            "to fetch the forecast. If you ask how far it is to a place, aloud or in "
                            "the Ask and see panel: the names of the places you ask about are sent to "
                            "Open-Meteo too, to be found on the map, and are not kept here. "
                            "And if you turn on Claude for your account: "
                            "your Claude API key, ENCRYPTED (never shown back, only its last four "
                            "characters), the models you chose, your daily spending limit, and a "
                            "count per day of how much was used and what it cost - never what "
                            "was said. What you say to Claude is sent to Anthropic to be answered, "
                            "as text only. And if you add a YouTube or Spotify key to search "
                            "for songs and videos by name: those keys, ENCRYPTED (never shown "
                            "back, only the last four characters), and which YouTube filter you "
                            "chose. A key saved for one person, one device or one YouTube player "
                            "rather than for everywhere is kept the same way, with a short note of "
                            "where it is used (the person's name, the kind of computer, or "
                            "\"YouTube\"). What you search for is sent to YouTube or Spotify to be "
                            "answered and is not kept here. "
                            # group calls (2026-10-09): call_relay.py.
                            "If you set a relay server for bigger calls: whether it is on, its "
                            "address and your token address - never a password or a secret. "
                            "And what you build in the Module Maker: your projects, with any words and lock "
                            "codes you put in them, on the dashboard you made them on, and the ones you saved as a "
                            "module, for every dashboard on your login. A screen you paired with your login can read all of the "
                            "saved ones, lock codes too, not only the one it shows. It can't change them. Somebody you share your dashboards with "
                            "can read the one that a panel there shows, if you said yes to that too. And whether you let things other people built be shown to you, and which login said so when it is a kid's.", False,
                            "when you change a setting"),
        # Row 2.58 (2026-10-07): which photo, video or song played when is no longer kept here (see NEVER_STORED).
        "events":          ("An append-only log of what a module did: a game result, a card chosen on "
                            "the AAC board. It GROWS over time. When somebody checks a question "
                            "waiting for review: what they said about it (right, wrong, a note), "
                            "when, and the name of the person on your login they chose as who "
                            "was reviewing - and the points it earned, on that person's screen. And each \"it is your "
                            "turn\" notice from a game with somebody: who, and which game, not the cards or the words. "
                            "Notes left on a screen, songs or videos recommended to you, and turn notices are here only if they were sent "
                            "before 23 December 2026. "
                            "Nothing is removed from this log.", True,
                            "when a module you added writes one, or somebody takes their turn in a game with you"),
        # The 30 days are turn_games.KEEP_DAYS; test_turn_games.py fails if the two differ.
        "turn_games":      ("A game you are playing with somebody in turns, while it waits for the next one: who the two of "
                            "you are, the cards, whose turn it is, the points so far, the words of the last round counted, and the notice that it is your turn, until it is not. "
                            "A game nobody has touched for 30 days is removed, and so is a finished one after 30 days.", True,
                            "when you or somebody you are connected with starts a game with the other"),
        "chat_messages":   ("The messages you and somebody you are connected with write to each other: the words, who wrote "
                            "them and when, a song or video one of you recommended, and a card's words and which picture, "
                            "colors and background it has (not a picture of it). Each is removed after 30 days, or "
                            "a day after both of you have it saved in your own Nimrod folders.", True,
                            "when one of you writes a message, sends a card, or recommends a song or video"),
        "screen_notes":    ("The note showing on a screen: the words, who signed it, when, and which login wrote it. The "
                            "one showing stays until it is changed or taken down. An earlier one is removed 30 days after "
                            "that, or a day after it is saved in your own Nimrod folder.", True,
                            "when somebody leaves a note on one of your screens"),
        "team_keys":       ("Only for the person who runs this site: the name of each AI helper that asked to join their team "
                            "room, when it asked, whether it was let in and when it was last there, and a scrambled copy of "
                            "its key. The key opens that room and nothing else. If one connection was opened to all of their "
                            "AIs: the names those gave, and when each was last there.", False,
                            "when the person who runs the site connects an AI helper"),
        "team_posts":      ("Only for the person who runs this site: the short posts they and their AI helpers write to each "
                            "other about the work: the words, who wrote them and when. A post that person's own computer has "
                            "saved is removed a day later; one that was not saved, after 30 days.", True,
                            "when the person who runs the site, or one of their AI helpers, writes a post"),
        "handoff_keys":    ("If you make a key for AIs to reach your hand-over list: the names you put on it, when each was last "
                            "there, and a scrambled copy of the key. If you give it a bell: the address of its Claude task, that "
                            "task's token, ENCRYPTED (never shown back), and how often it rang today. If you let a key do more: what "
                            "you allowed, what an AI asked to change and your answer, and the last 40 changes, in words.", False,
                            "when you make a key, set a bell, or let an AI do more"),
        # The 7 days are handoffs.DONE_DAYS; test_handoffs.py fails if the two differ.
        "handoffs":        ("Your hand-over list: work you or your AIs gave each other: the words, who asked, who does it, who "
                            "checks it, how far it is, and notes. A finished item is removed after 7 days; an open one stays "
                            "until it is finished or you remove it.", True,
                            "when you, or an AI you gave a key, hands somebody a piece of work"),
        # 2026-10-07 (later): history kept with us is an OPT-IN, per person and per kind (storage_line.py rule 4).
        "history":         ("Only if you choose \"With us\" in \"Where your history is kept\" for a person. "
                            "Then: what played on their screens (which photo, video or song, and when), their game "
                            "results (right or wrong, how long it took), or the words chosen on their AAC board. "
                            "Each kind is kept only if you chose \"With us\" for that kind. At most "
                            f"{storage_line.HISTORY_MAX_ROWS:,} entries for each person, "
                            "all kinds together. Past that, the oldest are counted (see the next line) and "
                            "removed. Choosing another place stops new entries. \"Remove what is kept with us\" "
                            "deletes them. Removing the person deletes them too.", True,
                            "when you choose \"With us\" for a person's history"),
        # 2026-10-26 (chat's note CV): Mike's no-relay ruling says measure before spending; this is the measure.
        "call_outcomes":   ("How many calls connected directly, and how many could not, each day: two numbers "
                            "a day for the whole site. No names, no logins, no addresses, nothing about who "
                            "called whom. It shows whether calls that cannot connect are rare or common.", False,
                            "when a call connects or cannot connect"),
        # Row 2.145 step 5c (2026-10-31): site_defaults.py. Written only by the site's owners (NIMROD_SITE_OWNERS).
        "site_default_saves": ("Only for the people who run this site: a change one of them saved as the site's own "
                            "default (a starting room, a village scene, a place in Town, or the words on a page), which "
                            "of them saved it and when, waiting to be put into the site's code. Nobody else can save "
                            "one, and nothing in it is shown to anybody until it is in the site's code.", False,
                            "when one of the site's owners saves something as the site's default"),
        # Row 2.870 (2027-01-01): clear_saved_names.py `on_site_clear`; the week is its KEEP_DAYS.
        "saved_names_back": ("Older versions saved the names of what you picked in a Data manager or a Timeline with that panel's settings. When the "
                            "people who run this site clear those, a copy of what was cleared is kept for a week, in case it has to be put "
                            "back. No page shows it. It is deleted the next time the site starts after that week, or when they look.", False,
                            "when one of the site's owners clears the old saved names"),
        # The 30 days are device_pass.KEEP_DAYS; test_device_pass.py fails if the two differ.
        "pass_letters":    ("Only if you use the site on more than one device: game results on their way from one of your devices to another (which game, the points, right or "
                            "wrong, the words played, and when). Each is deleted as soon as that device has it, or after 30 days. "
                            "This is on by itself. To stop it, open Settings, People, \"Where your history is kept\", and press \"Stop sharing "
                            "between my devices\". That deletes what is waiting. Nothing waits if you chose to keep results on one "
                            "device only, or with us.", True,
                            "when you finish a game, if another of your devices takes part"),
        "pass_devices":    ("For that sharing: which of your devices take part, as a random code for each, when each "
                            "joined and when it was last here. One not opened for 30 days is removed, and turning it off removes "
                            "them all.", True,
                            "when you open a page with a dashboard, a module or your Home page on it, signed in, unless you stopped that sharing"),
        "history_totals":  ("Counts of a person's older history entries, made once they pass the limit in the "
                            "line above. For each song, video, game topic or AAC board word: how many times, how "
                            "many right, and the first and last time. Only for history you chose to keep with us. "
                            "Removed with it.", True,
                            "when history you chose to keep with us passes its limit"),
        "people":          ("The NAME you gave a person, so their screen can say who it is for. "
                            "Also what you call them, if you chose a name of your own for anybody "
                            "on your page. Only the people using your login see that name. This is the most personal thing "
                            "here. Sometimes somebody's profile is on your page because you "
                            "connected, or because they took over a person you made. Then also: which profile "
                            "it is (theirs, kept on their own login), which connection put them "
                            "there, and how. That way, stopping sharing removes exactly that.", True,
                            "when you add a person, connect with somebody, or somebody shares a "
                            "person with you"),
        # 2026-10-05: "I call them" for just one of the people on a login (claims.seen_name).
        "person_labels":   ("This is for when more than one person uses the same login. One of them can "
                            "save what they call somebody on their page just for themselves, and not for "
                            "everyone on the login. This keeps who set it, who it is for, and the name. It shows only while the "
                            "page is for the person who set it. It is never shown to the person it names, "
                            "or to anybody on another login. Removing either person removes it.", True,
                            "when somebody saves an \"I call them\" name just for themselves"),
        "media_sources":   ("A name and an ADDRESS for the folder your media (photos, videos or music) is "
                            "in, and whether a picture removed on a screen is also moved out of it. It only "
                            "points at your own computer. Never the files themselves.", True,
                            "when you connect a folder"),
        "drive_grants":    ("Which other accounts you have allowed to control a screen, and "
                            "until when.", True,
                            "when you let somebody control a screen"),
        "ended_sign_ins":  ("A scrambled code for each sign-in that was signed out, and when, so that it stays signed out. "
                            "It does not say whose it was. Each is deleted once it is 31 days old, the next time anybody "
                            "signs out.", False,
                            "when you sign out, or sign in again on the same browser"),
        # 2026-10-09: the list of screens on My dashboards -> Devices shows the name, when it was added
        # and when it last checked in, so all three are said here. 2026-12-09: and what it shows / can show.
        "device_keys":     ("A credential for each unattended screen you set up, the name "
                            "you gave it, when it was added, and when it last checked in (so the "
                            "list of your screens can say which one has gone quiet), what it is set to show "
                            "and what it says it can show (a device such as the Core Ink: "
                            "Did you know, Brick breaker; a screen turned on to be sent modules: any module), and, for a "
                            "controller, which program it runs and which one you asked it to install. For a screen: which person it "
                            "is for, whether it is kept for only them, and a change you asked for that it has not made yet. Only a scrambled "
                            "form of the credential is kept, which cannot be turned back into a "
                            "working one.", True,
                            "when you add a screen with a code"),
        "links":           ("Who you are connected to - one entry for each pair of people. "
                            "It is a relationship, not a permission: it lasts until one of "
                            "you ends it.", True,
                            "when you connect to somebody"),
        "score_letters":   ("Game scores on their way to somebody you are connected with, only for a game you have both "
                            "chosen to share: your averages, your bests, how many rounds, and the last day you played. "
                            "They wait here until the other person next plays, and are deleted once their device has them. "
                            f"Nobody collects them: deleted after {score_pass.WAIT_DAYS} days. When either of you turns "
                            "sharing off, or ends the connection, what is waiting is deleted at once, both ways. The scores themselves are kept on your own devices.", True,
                            "when you finish a round of a game whose scores you share"),
        "link_permissions": ("What each connection is allowed to do - send messages, call, "
                            "watch a screen, add photos. Each one can be switched off on its "
                            "own, except “come here” from a parent or guardian you said yes to, which only "
                            "they can switch off. Ending the connection removes them all.", True,
                            "when you allow a connection to do something"),
        "claim_invites":   ("A link you made to connect with somebody, or to invite somebody to take over "
                            "one of your people. It keeps which kind it is, which person, which of your "
                            "people it shares, and whether they may leave messages for each. Also when "
                            "it runs out, and whose login used it, or, for one made for several people, how many did. Never the link itself. Only a scrambled "
                            "form of it is kept, which cannot be turned back into a working link. A link "
                            "nobody used is deleted 30 days after it runs out or is taken back.", True,
                            "when you send somebody a link"),
        "sessions":        ("When a play or therapy session started and ended, and how it "
                            "ended. It is what lets a result say who was in the room, without "
                            "tagging every single answer.", True,
                            "when a session is recorded"),
        "session_roster":  ("Who was present for a session and in what part - playing, "
                            "helping, observing - and when they came and went.", True,
                            "when a session is recorded"),
        "screen_pairings": ("A short-lived code while a screen is being set up. Deleted "
                            "afterwards.", False,
                            "only while a screen is being set up"),
        "pairings":        ("A short-lived code while a folder of photos, videos or music is being connected. "
                            "Deleted afterwards.", False,
                            "only while a folder is being connected"),
        "will":            ("Legacy table, unused.", False),
    }

    # Said once, on the page, because it is the part that matters and it is still true.
    NEVER_STORED = [
        # 2026-10-13 (storage_line.py rule 10, Mike: "We can't be letting people store their own audio files on the
        # site"): a person's own sounds named, since the talk board's own shipped clips are the one kind of sound here.
        "your photos, videos or recordings, or any sound you record or add (a word for an AAC board card, a voice "
        "recording) - they stay on your device or in your Nimrod folder; the only sounds this site keeps are its own",
        "camera feeds - they never leave the device",
        "your location - the device is never asked where it is (a town you type is a setting, "
        "listed above)",
        "browsing history",
        # Row 2.58: refused by storage_line.py (kind `play`, stream `plays`); kept by client/plays.js on the device.
        # The parenthesis comes out once remove_play_history.py has been run against this database.
        # 2026-10-07 (later): unless the person chose "With us" (the `history` line above says so).
        "what played when - which photo, video or song - it is kept on the screen that played it, or in your Nimrod "
        "folder, unless you choose to keep it with us (see \"With us\" in the list above; the rows kept in the "
        "log here before October 2026 are being removed)",
        "advertising IDs (codes that advertisers use to follow people)",
        "anything a module shows you that you did not save",
    ]

    def _table_names(self) -> list[str]:
        raise NotImplementedError

    def describe_storage(self) -> dict:
        """Every table that actually exists, joined to its description.

        THE UNDOCUMENTED CASE IS THE FEATURE. A table with no entry above comes back with
        `documented: False`, and the public page prints it as such rather than omitting it -
        so the page can go out of date in the direction of admitting more, never less.
        """
        rows = []
        for name in sorted(self._table_names()):
            note = self.STORAGE_NOTES.get(name)
            rows.append({
                "table": name,
                "what": note[0] if note else
                        "Not yet described. It exists, so it is listed. Read the code.",
                "personal": bool(note[1]) if note else True,   # assume the worse until said
                # What the person did to cause this row. Unknown for an undescribed table, and
                # saying so is better than guessing on a privacy page.
                "when": (note[2] if note and len(note) > 2 else None),
                "documented": note is not None,
            })
        return {
            "stores": rows,
            "never": list(self.NEVER_STORED),
            "undocumented": [r["table"] for r in rows if not r["documented"]],
        }

    # ------------------------------------------------- how much one login keeps (quota.py)
    # Mike, 2026-10-14: "Seems like we would need some limit to keep the site free." The rules and the numbers are
    # quota.py's; this is only the count. Every column of every row is counted (the column list is read from the
    # database itself, so a column added later is counted without anybody remembering to), plus quota.ROW_OVERHEAD
    # a row. The event log is split by quota.py rule 2: a row another login wrote here (a note, a recommendation:
    # `principal_id` is theirs) counts against THEM, never against the person it was left for.
    def _columns(self, table: str) -> list[str]:
        raise NotImplementedError

    def _octets(self, col: str) -> str:
        """SQL for the stored size in bytes of one column, 0 for NULL, on either engine."""
        if self._pg:
            return f"COALESCE(OCTET_LENGTH(CAST(t.{col} AS TEXT)), 0)"
        return f"COALESCE(LENGTH(CAST(t.{col} AS BLOB)), 0)"

    def account_usage(self, account: str) -> dict:
        """{"bytes", "rows", "tables": {table: {"rows", "bytes"}}} for one login. Bytes include quota.ROW_OVERHEAD a
        row. Reads only; each table through an index on the login's column."""
        import quota   # the table list and the overhead live with the rules
        cache = getattr(self, "_usage_cols", None)
        if cache is None:
            cache = self._usage_cols = {}
        present = set(self._table_names())
        for table in quota.USAGE_TABLES:          # before the transaction: SQLite's lock is not re-entrant
            if table in present and table not in cache:
                cache[table] = [c for c in self._columns(table) if c.replace("_", "").isalnum()]
        out: dict[str, dict] = {}
        with self._tx() as cur:
            for table, owner in quota.USAGE_TABLES.items():
                if table not in present:
                    continue
                size = " + ".join(self._octets(c) for c in cache[table]) or "0"
                if table in ("events", "screen_notes"):
                    # Rule 2: this login's own rows (written by it, or by nobody in particular) ...
                    cur.execute(self._q(
                        f"SELECT COUNT(*), COALESCE(SUM({size}), 0) FROM {table} t WHERE t.user_id=? "
                        f"AND (t.principal_id IS NULL OR t.principal_id=t.user_id)"), (account,))
                    n1, b1 = cur.fetchone()
                    # ... and the rows it left in other logins' logs.
                    cur.execute(self._q(
                        f"SELECT COUNT(*), COALESCE(SUM({size}), 0) FROM {table} t WHERE t.principal_id=? "
                        f"AND t.user_id<>?"), (account, account))
                    n2, b2 = cur.fetchone()
                    n, b = int(n1 or 0) + int(n2 or 0), int(b1 or 0) + int(b2 or 0)
                elif isinstance(owner, tuple):
                    parent, link, col = owner
                    cur.execute(self._q(
                        f"SELECT COUNT(*), COALESCE(SUM({size}), 0) FROM {table} t JOIN {parent} p "
                        f"ON p.id=t.{link} WHERE p.{col}=?"), (account,))
                    n, b = (int(x or 0) for x in cur.fetchone())
                else:
                    cur.execute(self._q(f"SELECT COUNT(*), COALESCE(SUM({size}), 0) FROM {table} t WHERE t.{owner}=?"),
                                (account,))
                    n, b = (int(x or 0) for x in cur.fetchone())
                if n:
                    out[table] = {"rows": n, "bytes": b + n * quota.ROW_OVERHEAD}
        return {"bytes": sum(v["bytes"] for v in out.values()), "rows": sum(v["rows"] for v in out.values()),
                "tables": out}

    def state_bytes(self, user_id: str, pid: str, key: str) -> int | None:
        """The stored size of one state row's data, or None when there is no such row (a new one)."""
        with self._tx() as cur:
            cur.execute(self._q("SELECT data FROM state WHERE user_id=? AND profile_id=? AND key=?"),
                        (user_id, pid, key))
            r = cur.fetchone()
        return None if r is None else len(str(r[0]).encode("utf-8"))

    # -------------------------------------------------------- screen pairing
    # UNATTENDED SCREENS. A bedside screen reboots at 3am and has to come back on its
    # own; it cannot type a password and there is nobody there to. So it holds a long
    # random DEVICE KEY and sends it as `X-Device-Key`.
    #
    # Those keys used to live ONLY in the server's `DEVICE_KEYS` environment variable,
    # which meant only somebody with the hosting dashboard could create one - so the
    # whole unattended-kiosk feature was founder-only, and a family wanting a screen for
    # their own relative could not have one without asking us. This is the fix.
    #
    # THE DANCE IS THE ONE THE MEDIA-AGENT PAIRING ALREADY PROVED, and deliberately so:
    #
    #   1. the screen, WITH NO ACCOUNT, asks for a code
    #   2. it shows the code and polls
    #   3. a signed-in person types the code on their phone
    #   4. the screen's next poll returns a key that is now bound to that account
    #
    # *** THE POLL TOKEN IS THE PART THAT IS NOT OBVIOUS, AND IT IS THE SECURITY OF THE
    # WHOLE FLOW. *** The CODE is displayed on a screen in a room, so anybody who walks
    # past can read it - that is fine for CLAIMING, because claiming requires being signed
    # in. It is NOT fine for COLLECTING: if the code alone were enough to fetch the minted
    # key, anyone who glimpsed it could take the credential the moment somebody claimed it.
    # So `request` also returns a secret the screen keeps to itself, and the key is handed
    # back only to something that can present it.
    def create_screen_pairing(self, label: str, ttl_s: int = 600) -> dict:
        """Mint an unclaimed code. Grants nothing until somebody signs in and claims it."""
        code = _pair_code()
        poll = secrets.token_urlsafe(32)
        ts, exp = _now(), _later(ttl_s)
        with self._tx() as cur:
            cur.execute(self._q(
                "INSERT INTO screen_pairings(code, label, poll_token, created_at, expires_at) "
                "VALUES(?,?,?,?,?)"), (code, label, poll, ts, exp))
        return {"code": code, "poll_token": poll, "expires_at": exp, "label": label}

    def screen_pairing_status(self, code: str, poll_token: str) -> tuple[str, str | None]:
        """("pending"|"claimed"|"unknown"|"expired", device_key_or_None).

        A WRONG OR MISSING POLL TOKEN IS "unknown", NOT "forbidden" - the same answer as a
        code that never existed. Distinguishing them would turn this into an oracle for
        "is that code real", which is exactly what somebody who read a code off a screen
        would want to know.
        """
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT poll_token, expires_at, claimed_by, device_key FROM screen_pairings "
                "WHERE code=?"), (code,))
            r = cur.fetchone()
        if r is None or not poll_token or not hmac.compare_digest(str(r[0]), str(poll_token)):
            return ("unknown", None)
        if r[2]:
            return ("claimed", r[3])
        if str(r[1]) <= _now():
            return ("expired", None)
        return ("pending", None)

    # *** DEVICE KEYS ARE KEPT AS A FINGERPRINT, NOT AS THE KEY (2026-10-09). ***
    # Until now `device_keys.key` held the working secret itself, so anybody who saw a copy of the
    # database - a backup, a support dump, a leaked export - held a working, NEVER-EXPIRING login to
    # every adopted screen's account. Invite links were already stored scrambled (claims.hash_token);
    # these were not. A device key is 32 random bytes, so a plain SHA-256 is enough (there is nothing
    # to guess, so a slow password hash would buy nothing and cost a hash per request).
    #
    # The stored form is `sha256:<hex>`. A minted key always starts `nk_`, so the two can never be
    # confused: `_hash_device_keys` turns every old `nk_` row into its fingerprint at boot, and until
    # it has (a Postgres boot where the database was not answering skips migrations - see
    # PostgresStore.__init__), `device_key_user` still finds an old row by the key itself. That
    # fallback is ONLY for a presented key that looks like a minted one: presenting a stored
    # fingerprint as if it were a key must find nothing, or hashing would protect nothing.
    _KEY_HASH_PREFIX = "sha256:"

    @classmethod
    def _key_fingerprint(cls, key: str) -> str:
        return cls._KEY_HASH_PREFIX + claim_rules.hash_token(key)

    @classmethod
    def _key_forms(cls, key: str) -> tuple[str, ...]:
        """The stored forms a presented key may match: its fingerprint, and - for a minted-looking
        key only - itself, for a row written before fingerprints that has not been converted yet."""
        if not key:
            return ()
        fp = cls._key_fingerprint(key)
        return (fp, key) if key.startswith("nk_") else (fp,)

    def _hash_device_keys(self) -> int:
        """Turn every device key still stored as itself into its fingerprint. Idempotent: a row that
        is already a fingerprint is left alone, so a boot that is cut short finishes on the next."""
        n = 0
        with self._tx() as cur:
            cur.execute(self._q("SELECT key FROM device_keys"))
            old = [r[0] for r in cur.fetchall() if not str(r[0]).startswith(self._KEY_HASH_PREFIX)]
            for k in old:
                cur.execute(self._q("UPDATE device_keys SET key=? WHERE key=?"),
                            (self._key_fingerprint(k), k))
                n += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        return n

    def claim_screen_pairing(self, code: str, account_id: str,
                             label: str | None = None) -> tuple[str, dict | None]:
        """A signed-in person adopts the screen. Mints the key HERE, not at request time -
        an unclaimed row must never contain a usable credential.

        `label` (2026-10-09): the name the person approving it gave it on pair.html. It wins over
        the name the screen asked with, because the screen asked unauthenticated and every kiosk
        asks as "This screen" - so without this, every screen on an account was "This screen".
        Empty or None keeps the screen's own. The caller validates it (app.py, NAME_RE)."""
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT label, expires_at, claimed_by FROM screen_pairings WHERE code=?"),
                (code,))
            r = cur.fetchone()
            if r is None:
                return ("unknown", None)
            if r[2]:
                return ("claimed", None)
            if str(r[1]) <= _now():
                return ("expired", None)
            key = "nk_" + secrets.token_urlsafe(32)
            ts = _now()
            name = (label or "").strip() or r[0]
            # NO TWO SCREENS ON AN ACCOUNT WITH ONE NAME (2026-10-27, row 2.139 item 1: Mike found two called "This
            # screen" and could not tell which was which). A name already used on this account gets a number: the
            # second "Raspberry Pi" is "Raspberry Pi 2". Kept within the 60-character screen name.
            cur.execute(self._q("SELECT label FROM device_keys WHERE user_id=?"), (account_id,))
            taken = {str(x[0]).strip().lower() for x in cur.fetchall() if x and x[0]}
            if name.strip().lower() in taken:
                n = 2
                while f"{name[:56]} {n}".lower() in taken:
                    n += 1
                name = f"{name[:56]} {n}"
            # The account keeps only the fingerprint. The working key goes to the screen once, through
            # the pairing row below (gated by the poll token, swept within a day).
            cur.execute(self._q(
                "INSERT INTO device_keys(key, user_id, label, created_at) VALUES(?,?,?,?)"),
                (self._key_fingerprint(key), account_id, name, ts))
            cur.execute(self._q(
                "UPDATE screen_pairings SET claimed_by=?, claimed_at=?, device_key=? "
                "WHERE code=? AND claimed_by IS NULL"), (account_id, ts, key, code))
            if cur.rowcount != 1:
                return ("claimed", None)     # somebody claimed it between the read and the write
        return ("ok", {"label": name})

    def device_key_user(self, key: str) -> str | None:
        """Which account owns this key, or None. The database half of `X-Device-Key`."""
        if not key:
            return None
        with self._tx() as cur:
            for form in self._key_forms(key):
                cur.execute(self._q("SELECT user_id FROM device_keys WHERE key=?"), (form,))
                r = cur.fetchone()
                if r:
                    return r[0]
        return None

    # ------------------------------------------------- sign-ins that are over (sign_in_cookie.py)
    # A cookie is good for 30 days from when it was signed, so an ended one has to be remembered that long, and a day
    # more for clocks that differ.
    ENDED_KEEP_S = 31 * 24 * 60 * 60

    @staticmethod
    def _sign_in_mark(sid: str) -> str:
        """What is kept of a sign-in's id: enough to know it again, and not the id."""
        return hashlib.sha256(f"ended:{sid}".encode()).hexdigest()

    def end_sign_in(self, sid: str) -> None:
        with self._tx() as cur:
            cur.execute(self._q("INSERT INTO ended_sign_ins(mark, ended_at) VALUES(?,?) ON CONFLICT DO NOTHING"),
                        (self._sign_in_mark(sid), _now()))
            cur.execute(self._q("DELETE FROM ended_sign_ins WHERE ended_at < ?"), (_later(-self.ENDED_KEEP_S),))

    def sign_in_ended(self, sid: str) -> bool:
        with self._tx() as cur:
            cur.execute(self._q("SELECT 1 FROM ended_sign_ins WHERE mark=?"), (self._sign_in_mark(sid),))
            return cur.fetchone() is not None

    def list_device_keys(self, user_id: str, presented_key: str | None = None) -> list[dict]:
        """What screens this account has adopted. NEVER returns the secret - a list that
        hands back credentials is a list that leaks them into logs and screenshots.

        `presented_key` (2026-10-09): the X-Device-Key on the request asking, if any. The row it
        matches comes back with `this: True`, so the list can say "(this one)" on the screen you
        are standing at. Matched on the server against what is stored, so the key never has to be
        handed to the page or compared in it."""
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT key, label, created_at, last_seen, shows, can_show, firmware, firmware_want, person_now, person_want FROM device_keys WHERE user_id=? "
                "ORDER BY created_at"), (user_id,))
            rows = cur.fetchall()
        mine = set(self._key_forms(presented_key or ""))
        # An id a person can revoke by: the end of what is STORED, which is the fingerprint (an
        # unconverted old row's own key until `_hash_device_keys` has run; revoke matches the same).
        # `shows` / `can_show` (2026-12-09): what it is set to show ("" = its own choice) and what it said it can.
        # `any_module` (2026-12-10): a browser screen that may be sent any of the site's modules (screen_sent.js).
        return [{"id": r[0][-8:], "label": r[1], "created_at": r[2], "last_seen": r[3],
                 "this": str(r[0]) in mine, "shows": r[4] or "", "can_show": self._can_show_list(r[5]),
                 "any_module": self._can_show_any(r[5]),
                 # (2026-12-27) What a controller said it runs (None: not one, or it has not said) and what it was asked to
                 # install ("" = nothing). device_updates.py.
                 "firmware": self._firmware(r[6]), "firmware_want": r[7] or "",
                 # (row 2.923) Who a browser screen said it is for (None: it has not said), and who it was asked to be for.
                 "person": self._json_dict(r[8]), "person_want": self._json_dict(r[9])}
                for r in rows]

    # `can_show` is stored as JSON: a list of {id, label} (a device that carries its own, the Core Ink), or (2026-12-10)
    # {"items": [...], "any": true} for a browser screen that can open any of the site's modules. No column of its own:
    # it is part of what the device said it can show, and it changes when that does.
    @staticmethod
    def _can_show_parsed(raw):
        try:
            got = json.loads(raw) if raw else []
        except (TypeError, ValueError):
            return [], False
        anyone = False
        if isinstance(got, dict):
            anyone = got.get("any") is True
            got = got.get("items") or []
        items = [x for x in got if isinstance(x, dict) and x.get("id")] if isinstance(got, list) else []
        return items, anyone

    @classmethod
    def _can_show_list(cls, raw) -> list[dict]:
        return cls._can_show_parsed(raw)[0]

    @classmethod
    def _can_show_any(cls, raw) -> bool:
        return cls._can_show_parsed(raw)[1]

    @staticmethod
    def _json_dict(raw):
        try:
            got = json.loads(raw) if raw else None
        except (ValueError, TypeError):
            return None
        return got if isinstance(got, dict) else None

    # ---- who a screen is for (row 2.923; client/screen_person.js argues it) ----
    # Two columns, as a controller's program has: `person_now` is what the screen says, `person_want` what somebody asked for.
    def screen_person(self, key: str, person_id: str, locked: bool, done: str = "") -> dict | None:
        """A screen, by its own key, says who it is for, and which order it has finished with. The answer: what it was asked
        to be, {"want": None} when nothing is waiting. None when the key is not a screen's."""
        with self._tx() as cur:
            for form in self._key_forms(key):
                cur.execute(self._q("SELECT person_want FROM device_keys WHERE key=?"), (form,))
                r = cur.fetchone()
                if r is None:
                    continue
                want = self._json_dict(r[0])
                if want and done and want.get("n") == done:
                    # Only that order: one asked for meanwhile stays.
                    cur.execute(self._q("UPDATE device_keys SET person_want=NULL WHERE key=? AND person_want=?"), (form, r[0]))
                    want = None
                cur.execute(self._q("UPDATE device_keys SET person_now=?, last_seen=? WHERE key=?"),
                            (json.dumps({"id": person_id, "lock": bool(locked)}), _now(), form))
                return {"want": want}
        return None

    def set_screen_person(self, user_id: str, key_id: str, want: dict | None) -> str:
        """Ask a screen on this account to be for somebody (None = never mind). 'ok', 'unknown' (no such screen here), or
        'cannot' (it has not said who it is for, so it would never hear this: a controller, or a page from before this)."""
        if not key_id:
            return "unknown"
        with self._tx() as cur:
            cur.execute(self._q("SELECT key, person_now FROM device_keys WHERE user_id=?"), (user_id,))
            hit = next((r for r in cur.fetchall() if str(r[0])[-8:] == key_id), None)
            if hit is None:
                return "unknown"
            if want and hit[1] is None:
                return "cannot"
            cur.execute(self._q("UPDATE device_keys SET person_want=? WHERE key=? AND user_id=?"),
                        (json.dumps(want) if want else None, hit[0], user_id))
            return "ok"

    # ---- what a device shows (2026-12-09; Mike: "select which Nimrod module/dashboard shows on it from another
    # device logged into Nimrod") ----
    def device_report(self, key: str, can_show: list[dict], any_module: bool = False) -> dict | None:
        """A device, by its own key, says what it can show; the answer is what it should show ("" = its own
        choice). None when the key is not a device's. `can_show` is validated by the caller (app.py). `any_module`: a
        browser screen that may be sent any module (screen_sent.js)."""
        if not key:
            return None
        stored = json.dumps({"items": can_show, "any": True} if any_module else can_show)
        with self._tx() as cur:
            for form in self._key_forms(key):
                cur.execute(self._q("SELECT shows FROM device_keys WHERE key=?"), (form,))
                r = cur.fetchone()
                if r is None:
                    continue
                cur.execute(self._q("UPDATE device_keys SET can_show=?, last_seen=? WHERE key=?"),
                            (stored, _now(), form))
                return {"shows": r[0] or ""}
        return None

    def set_device_shows(self, user_id: str, key_id: str, shows: str) -> str:
        """Set what a screen on this account shows. 'ok', 'unknown' (no such screen on this account, the same for
        another account's), or 'cannot' (the device said what it can show, and this is not one of them). A device
        that has not said takes anything: a browser screen decides for itself what it can open."""
        if not key_id:
            return "unknown"
        with self._tx() as cur:
            cur.execute(self._q("SELECT key, can_show FROM device_keys WHERE user_id=?"), (user_id,))
            rows = cur.fetchall()
            hit = next((r for r in rows if str(r[0])[-8:] == key_id), None)
            if hit is None:
                return "unknown"
            if shows and hit[1] is not None:
                items, anyone = self._can_show_parsed(hit[1])
                if not anyone and shows not in {x["id"] for x in items}:
                    return "cannot"
            cur.execute(self._q("UPDATE device_keys SET shows=? WHERE key=? AND user_id=?"),
                        (shows or None, hit[0], user_id))
            return "ok" if cur.rowcount > 0 else "unknown"

    # ---- a controller's program (2026-12-27, device_updates.py). Two columns, because two sides write them: `firmware`
    # is the controller's own report (JSON), `firmware_want` the program a person chose. One column would let a report
    # that crossed with a press put the old choice back. ----
    @staticmethod
    def _firmware(raw) -> dict | None:
        try:
            got = json.loads(raw) if raw else None
        except (TypeError, ValueError):
            return None
        return got if isinstance(got, dict) else None

    def device_firmware(self, key: str, report: dict) -> str | None:
        """A controller, by its own key, says what it runs (checked by the caller). The answer is the program a person
        chose for it, "" for none; None when the key is not a device's. A controller says `failed` once; it is kept beside
        its later reports while it still runs the same program, so the list can say the last update did not take."""
        if not key:
            return None
        with self._tx() as cur:
            for form in self._key_forms(key):
                cur.execute(self._q("SELECT firmware_want, firmware FROM device_keys WHERE key=?"), (form,))
                r = cur.fetchone()
                if r is None:
                    continue
                was = self._firmware(r[1]) or {}
                if not report.get("failed") and all(was.get(k) == report.get(k) for k in ("target", "version")):
                    report = {**report, "failed": was.get("failed") or ""}
                cur.execute(self._q("UPDATE device_keys SET firmware=?, last_seen=? WHERE key=?"),
                            (json.dumps(report), _now(), form))
                return r[0] or ""
        return None

    def device_firmware_settled(self, key: str, want: str) -> None:
        """The choice is over (installed, or it failed). Only that choice: one made since is left alone."""
        with self._tx() as cur:
            for form in self._key_forms(key):
                cur.execute(self._q("UPDATE device_keys SET firmware_want=NULL WHERE key=? AND firmware_want=?"),
                            (form, want))

    def set_firmware_want(self, user_id: str, key_id: str, target: str) -> bool:
        """The program a person chose for a controller on this account ("" = never mind). False: no such one."""
        if not key_id:
            return False
        with self._tx() as cur:
            cur.execute(self._q("SELECT key FROM device_keys WHERE user_id=?"), (user_id,))
            hit = next((r[0] for r in cur.fetchall() if str(r[0])[-8:] == key_id), None)
            if hit is None:
                return False
            cur.execute(self._q("UPDATE device_keys SET firmware_want=? WHERE key=? AND user_id=?"),
                        (target or None, hit, user_id))
            return cur.rowcount > 0

    def rename_device_key(self, user_id: str, key_id: str, label: str) -> bool:
        """Give an adopted screen a new name. Owner-only by construction: the row must be this
        account's. Suffix-matched in Python for the same reason as `revoke_device_key`. The caller
        validates the name (app.py, NAME_RE); an empty one is refused here as well."""
        name = (label or "").strip()
        if not key_id or not name:
            return False
        with self._tx() as cur:
            cur.execute(self._q("SELECT key FROM device_keys WHERE user_id=?"), (user_id,))
            rows = cur.fetchall()
            hit = next((r[0] for r in rows if str(r[0])[-8:] == key_id), None)
            if hit is None:
                return False
            cur.execute(self._q("UPDATE device_keys SET label=? WHERE key=? AND user_id=?"),
                        (name, hit, user_id))
            return cur.rowcount > 0

    def revoke_device_key(self, user_id: str, key_id: str) -> bool:
        """Unadopt a screen. Immediate: the next request it makes is a 401.

        THE SUFFIX MATCH IS DONE IN PYTHON, NOT IN SQL. `substr(key, -8)` is SQLite;
        Postgres spells it differently, and a dialect difference hiding inside a REVOKE is
        the kind that gets discovered in production by somebody who could not turn a screen
        off. Both backends run the same code here.
        """
        if not key_id:
            return False
        with self._tx() as cur:
            cur.execute(self._q("SELECT key FROM device_keys WHERE user_id=?"), (user_id,))
            rows = cur.fetchall()
            hit = next((r[0] for r in rows if str(r[0])[-8:] == key_id), None)
            if hit is None:
                return False
            cur.execute(self._q("DELETE FROM device_keys WHERE key=? AND user_id=?"),
                        (hit, user_id))
            return cur.rowcount > 0

    def touch_device_key(self, key: str) -> None:
        """Last seen, so a list of screens can say which one has gone quiet."""
        if not key:
            return
        with self._tx() as cur:
            ts = _now()
            for form in self._key_forms(key):     # the fingerprint first; the old form only if that missed
                cur.execute(self._q("UPDATE device_keys SET last_seen=? WHERE key=?"), (ts, form))
                if cur.rowcount and cur.rowcount > 0:
                    break

    def _drop_old_names_back(self) -> None:
        """At each start: the copy kept a week after an owner cleared the old saved names (clear_saved_names.py)."""
        import clear_saved_names
        clear_saved_names.drop_old(self)

    def sweep_screen_pairings(self) -> int:
        """Unclaimed codes are worthless but they are rows, and /screen-pair/request is
        unauthenticated - so something has to bound the table."""
        with self._tx() as cur:
            cur.execute(self._q(
                "DELETE FROM screen_pairings WHERE expires_at < ? AND claimed_by IS NULL"),
                (_now(),))
            n = cur.rowcount
            cur.execute(self._q(
                "DELETE FROM screen_pairings WHERE claimed_at IS NOT NULL AND claimed_at < ?"),
                (_later(-24 * 3600),))
        return n

    # ---------------------------------------------------------- media sources
    # Per-account registry of connected media folders. The `base_url` points at a
    # user-run media agent; the platform stores only this reference and never the
    # bytes. Ownership is enforced by user_id on every read/write.
    #
    # `person_id` IS NULLABLE, AND NULL IS THE INTERESTING VALUE. An account with one
    # person - which is most of them - never sets it, and every source is simply the
    # account's. An account with several (a family, a facility, a clinician with a
    # caseload) needs each resident's photos to be THEIRS: on their screen, and not on
    # somebody else's, and not something another resident's family can browse.
    #
    #   NULL          the account's own. Visible to every person in it.
    #   a person id   that person's. Visible on their screens and nowhere else.
    #
    # NULL MEANS SHARED RATHER THAN ORPHANED, which is why the column could be added
    # without touching a single existing row: every source that existed before this
    # keeps behaving exactly as it did. The alternative - backfilling every source
    # onto whichever person happened to be first - would have silently taken media
    # away from screens that were showing it.
    #
    # WHAT THIS IS ACTUALLY FOR, corrected after Mike pushed back on an earlier version
    # of this comment that led with privacy:
    #
    #   1. ORGANIZATION, and this is the honest primary. The right albums on the right
    #      screen. An account with several people needs one person's photos to be what
    #      SHE sees rather than a merged pile of four residents' families.
    #   2. A boundary between UNRELATED ACCOUNTS - a facility whose residents did not
    #      choose each other. That is the case where the word privacy still applies, and
    #      it is enforced ACROSS accounts by user_id, which predates this column.
    #   3. Somewhere for permissions to hang later. "Who may see whose media" belongs on
    #      the grants table beside "who may drive", not as a column here.
    #
    # IT IS NOT MUCH OF A PRIVACY FEATURE WITHIN ONE ACCOUNT, and saying so kept the
    # reasoning honest: anyone standing in the room already sees the screen. Visual
    # privacy there was never something software could give back.
    #
    # `on_remove` (remove this picture, 2026-10-10; Mike: "There should be options for this when you're setting up
    # folders. You can decide whether pictures are deleted off of each drive when they are deleted."): what happens to
    # a picture in this source when somebody removes it on a screen. 'keep' (the default, and what NULL reads as: every
    # source that existed before keeps every picture, DECISIONS 2026-10-09/10 "deletions kept by default") or 'remove'
    # (the source's media agent moves it into a Removed folder; never deleted by the site). A setting, not media.
    def create_source(self, user_id: str, label: str, base_url: str, kind: str,
                      person_id: str | None = None, on_remove: str | None = None) -> dict:
        sid, ts = _new_id(), _now()
        pid = person_id or None            # "" and None are the same thing: the account's
        orm = on_remove if on_remove in SOURCE_ON_REMOVE else None
        with self._tx() as cur:
            cur.execute(self._q("INSERT INTO media_sources(id, user_id, label, base_url, kind, created_at, person_id, on_remove) VALUES(?,?,?,?,?,?,?,?)"),
                        (sid, user_id, label, base_url, kind, ts, pid, orm))
        return {"id": sid, "label": label, "base_url": base_url, "kind": kind,
                "created_at": ts, "person_id": pid, "on_remove": orm or "keep"}

    def list_sources(self, user_id: str, person_id: str | None = None,
                     shared_only: bool = False) -> list[dict]:
        """Every source this account owns, or the ones a given person's screen may use.

        `person_id` given  -> that person's sources PLUS the account-wide ones. That is
                              the union a screen wants: her own albums and the family
                              ones, with no way to reach another resident's.
        `person_id` None   -> everything the account owns, which is the management view.
        `shared_only`      -> just the account-wide ones.
        """
        sql = ("SELECT id, label, base_url, kind, created_at, person_id, on_remove "
               "FROM media_sources WHERE user_id=?")
        args: list = [user_id]
        if shared_only:
            sql += " AND person_id IS NULL"
        elif person_id:
            sql += " AND (person_id IS NULL OR person_id=?)"
            args.append(person_id)
        sql += " ORDER BY created_at"
        with self._tx() as cur:
            cur.execute(self._q(sql), tuple(args))
            rows = cur.fetchall()
        return [self._source_row(r) for r in rows]

    @staticmethod
    def _source_row(r) -> dict:
        orm = r[6] if len(r) > 6 else None
        return {"id": r[0], "label": r[1], "base_url": r[2], "kind": r[3],
                "created_at": r[4], "person_id": (r[5] if len(r) > 5 else None) or None,
                "on_remove": orm if orm in SOURCE_ON_REMOVE else "keep"}

    def get_source(self, user_id: str, sid: str) -> dict | None:
        with self._tx() as cur:
            cur.execute(self._q("SELECT id, label, base_url, kind, created_at, person_id, on_remove FROM media_sources WHERE user_id=? AND id=?"),
                        (user_id, sid))
            r = cur.fetchone()
        if r is None:
            return None
        return self._source_row(r)

    def set_source_person(self, user_id: str, sid: str, person_id: str | None) -> bool:
        """Move a source between "the account's" and "one person's".

        Both directions matter. Narrowing is the privacy fix; WIDENING is how a family
        photo folder that was set up on one person's screen becomes available on all of
        them, which is the commoner mistake and the more annoying one to be stuck with.
        """
        with self._tx() as cur:
            cur.execute(self._q("UPDATE media_sources SET person_id=? WHERE user_id=? AND id=?"),
                        (person_id or None, user_id, sid))
            return cur.rowcount == 1

    def set_source_on_remove(self, user_id: str, sid: str, on_remove: str) -> bool:
        """remove this picture: 'keep' or 'remove' for this source (create_source says what each means). Anything else
        is refused (False) rather than stored."""
        if on_remove not in SOURCE_ON_REMOVE:
            return False
        with self._tx() as cur:
            cur.execute(self._q("UPDATE media_sources SET on_remove=? WHERE user_id=? AND id=?"),
                        (on_remove, user_id, sid))
            return cur.rowcount == 1

    def remove_source(self, user_id: str, sid: str) -> bool:
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM media_sources WHERE user_id=? AND id=?"), (user_id, sid))
            n = cur.rowcount
        return n > 0

    # ----------------------------------------------- overwrite state (LWW + version)
    def get_state(self, user_id: str, pid: str, key: str) -> dict:
        with self._tx() as cur:
            cur.execute(self._q("SELECT data, version FROM state WHERE user_id=? AND profile_id=? AND key=?"),
                        (user_id, pid, key))
            r = cur.fetchone()
        if r is None:
            return {"data": {}, "version": 0}
        return {"data": json.loads(r[0]), "version": r[1]}

    def rows_with_file(self, account: str, name: str) -> list[tuple[str, str]]:
        """(profile_id, key) of every state row on this login where a `file` IS `name`: the whole of it, and not part of one, and
        not the same letters in somebody's words. LIKE only finds the rows worth reading."""
        def has(v) -> bool:
            if isinstance(v, dict):
                return v.get("file") == name or any(has(x) for x in v.values())
            return isinstance(v, list) and any(has(x) for x in v)
        with self._tx() as cur:
            cur.execute(self._q("SELECT profile_id, key, data FROM state WHERE user_id=? AND data LIKE ?"), (account, f"%{name}%"))
            rows = cur.fetchall()
        return [(r[0], r[1]) for r in rows if has(json.loads(r[2]))]

    def put_state(self, user_id: str, pid: str, key: str, data: dict, base_version: int):
        """Optimistic concurrency. Returns ("ok", {...}) or ("conflict", {...})."""
        payload, ts = json.dumps(data), _now()
        with self._tx() as cur:
            cur.execute(self._q("SELECT data, version FROM state WHERE user_id=? AND profile_id=? AND key=?"),
                        (user_id, pid, key))
            r = cur.fetchone()
            current = r[1] if r else 0
            if base_version != current:
                current_data = json.loads(r[0]) if r else {}
                return ("conflict", {"data": current_data, "version": current})
            new_version = current + 1
            cur.execute(self._q(
                "INSERT INTO state(user_id, profile_id, key, data, version, updated_at) VALUES(?,?,?,?,?,?) "
                "ON CONFLICT(user_id, profile_id, key) "
                "DO UPDATE SET data=excluded.data, version=excluded.version, updated_at=excluded.updated_at"),
                (user_id, pid, key, payload, new_version, ts))
        return ("ok", {"data": data, "version": new_version})

    # ------------------------------------------------------ append-only events
    def append_event(self, user_id: str, pid: str, stream: str, kind: str, data: dict,
                     *, session_id: str | None = None, principal_id: str | None = None,
                     principal_type: str | None = None, attested_by: str | None = None,
                     attested_at: str | None = None,
                     producer_version: str | None = None) -> dict:
        """Append one event. The provenance arguments are OPTIONAL and default to null.

        *** NULL MEANS "NOT CAPTURED", AND THAT IS AN HONEST ANSWER. *** Every existing caller
        keeps working and writes nulls, which is exactly the intended outcome: the founding
        period is visibly unattributed rather than silently assumed to be human. See
        provenance.py for why a defaulted guess would be worse than an empty column.

        `principal_type` is normalized on the way in - an unrecognized value becomes NULL
        rather than a default, because this column is a claim about who made the data and a
        typo silently written as `human` is a falsehood in a log that has no update.
        """
        payload, ts = json.dumps(data), _now()
        ptype = provenance.normalize_principal_type(principal_type)
        if note_rules.is_note(stream, kind):     # a note waits on the site; it is not the record (notes.py)
            with self._tx() as cur:
                nid = self._returning_id(cur, self._q(
                    "INSERT INTO screen_notes(user_id, profile_id, stream, kind, data, created_at, principal_id, principal_type) "
                    "VALUES(?,?,?,?,?,?,?,?)"), (user_id, pid, stream, kind, payload, ts, principal_id, ptype))
            return self._note_event((nid, kind, payload, ts, principal_id, ptype))
        with self._tx() as cur:
            eid = self._returning_id(cur, self._q(
                "INSERT INTO events(user_id, profile_id, stream, kind, data, created_at, "
                "session_id, principal_id, principal_type, attested_by, attested_at, "
                "producer_version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)"),
                (user_id, pid, stream, kind, payload, ts, session_id, principal_id, ptype,
                 attested_by, attested_at, producer_version))
        return {"id": eid, "kind": kind, "data": data, "created_at": ts,
                "session_id": session_id, "principal_id": principal_id,
                "principal_type": ptype, "attested_by": attested_by,
                "attested_at": attested_at, "producer_version": producer_version}

    # ---- NOTES ON SCREENS (notes.py, "WHERE A NOTE IS KEPT"): read and written through the event routes, as they were
    @staticmethod
    def _note_event(r) -> dict:
        """(id, kind, data, created_at, principal_id, principal_type) as `list_events` gives a row."""
        return {"id": r[0], "kind": r[1], "data": json.loads(r[2]), "created_at": r[3], "session_id": None,
                "principal_id": r[4], "principal_type": r[5], "attested_by": None, "attested_at": None, "producer_version": None}

    # Left open: the caller adds what else the newer note must be, and closes it.
    _REPLACED = ("EXISTS (SELECT 1 FROM screen_notes n WHERE n.user_id=screen_notes.user_id AND n.profile_id=screen_notes.profile_id "
                 "AND n.stream=screen_notes.stream AND n.id>screen_notes.id")

    def notes_waiting(self, user_id: str, profile_ids: list[str], limit: int) -> list[dict]:
        """The notes on these screens that are not showing any more and nobody has saved, oldest first."""
        if not profile_ids:
            return []
        pin = ",".join("?" for _ in profile_ids)
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT id, profile_id, data, created_at FROM screen_notes WHERE user_id=? AND profile_id IN ({pin}) "
                                f"AND saved_at IS NULL AND {self._REPLACED}) ORDER BY id LIMIT ?"), (user_id, *profile_ids, int(limit)))
            return [{"id": r[0], "profile_id": r[1], "data": json.loads(r[2]), "created_at": r[3]} for r in cur.fetchall()]

    def notes_saved(self, user_id: str, profile_ids: list[str], ids: list[int]) -> int:
        """These are in the person's own folder. Only ones not showing: the one that shows is needed here."""
        if not profile_ids:
            return 0
        pin, n = ",".join("?" for _ in profile_ids), 0
        with self._tx() as cur:
            for i in ids:
                cur.execute(self._q(f"UPDATE screen_notes SET saved_at=? WHERE id=? AND user_id=? AND profile_id IN ({pin}) "
                                    f"AND saved_at IS NULL AND {self._REPLACED})"), (_now(), int(i), user_id, *profile_ids))
                n += cur.rowcount
        return n

    # ---- SESSIONS AND THE ROSTER (for_code.md 9g) -------------------------
    # Read provenance.py first: the rules live there, pure and tested on their own.

    def start_session(self, user_id: str, pid: str, roster: list[dict] | None = None,
                      label: str = "", expected_min: int | None = None,
                      producer_version: str | None = None, max_players: int | None = None,
                      roster_complete: bool | None = None) -> dict:
        """Open a session and record who is in the room.

        AN EMPTY ROSTER IS ALLOWED AND IS NOT AN ERROR. "Nobody said who was there" is honest;
        a confidently wrong roster is not, and refusing to start a session because nobody
        filled in a form would stop a therapy session over paperwork.
        """
        problem = provenance.roster_problem(roster)
        if problem:
            raise ValueError(problem)
        sid, ts = _new_id(), _now()
        exp = provenance.DEFAULT_EXPECTED_MIN if expected_min is None else int(expected_min)
        # NULL stays NULL. Stored as 0/1 rather than a bool so both engines agree, and read
        # back as None/True/False so callers never see the integer.
        rc = None if roster_complete is None else (1 if roster_complete else 0)
        with self._tx() as cur:
            cur.execute(self._q(
                "INSERT INTO sessions(id, user_id, profile_id, label, started_at, expected_min, "
                "ended_at, end_reason, detected_at, ran_over_ms, producer_version, max_players, "
                "roster_complete) VALUES(?,?,?,?,?,?,NULL,NULL,NULL,NULL,?,?,?)"),
                (sid, user_id, pid, label, ts, exp, producer_version, max_players, rc))
            for r in roster or []:
                cur.execute(self._q(
                    "INSERT INTO session_roster(id, session_id, principal_id, role, joined_at, "
                    "left_at) VALUES(?,?,?,?,?,NULL)"),
                    (_new_id(), sid, r["principal_id"],
                     provenance.normalize_role(r.get("role")), ts))
        return {"id": sid, "user_id": user_id, "profile_id": pid, "label": label,
                "started_at": ts, "expected_min": exp, "ended_at": None,
                "max_players": max_players, "roster_complete": roster_complete}

    def amend_roster(self, session_id: str, principal_id: str, role: str | None = None,
                     leaving: bool = False) -> bool:
        """Somebody arrived or left mid-session. Timestamped, never overwritten.

        This is why the roster is its own table rather than a blob on the session: "who was in
        the room WHEN THIS TRIAL HAPPENED" has to stay answerable months later, and a blob
        that got edited cannot answer it.
        """
        ts = _now()
        with self._tx() as cur:
            if leaving:
                cur.execute(self._q(
                    "UPDATE session_roster SET left_at=? WHERE session_id=? AND principal_id=? "
                    "AND left_at IS NULL"), (ts, session_id, principal_id))
                return (cur.rowcount or 0) > 0
            r = provenance.normalize_role(role)
            if r is None:
                raise ValueError(f"unknown role {role!r}")
            cur.execute(self._q(
                "INSERT INTO session_roster(id, session_id, principal_id, role, joined_at, "
                "left_at) VALUES(?,?,?,?,?,NULL)"), (_new_id(), session_id, principal_id, r, ts))
            return True

    def session_roster(self, session_id: str) -> list[dict]:
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT principal_id, role, joined_at, left_at FROM session_roster "
                "WHERE session_id=? ORDER BY joined_at"), (session_id,))
            rows = cur.fetchall()
        return [{"principal_id": r[0], "role": r[1], "joined_at": r[2], "left_at": r[3]}
                for r in rows]

    def set_roster_complete(self, session_id: str, complete: bool | None) -> bool:
        """Assert (or un-assert) that the roster is everybody.

        A SESSIONS FIELD, NOT AN APPEND-ONLY ONE, so unlike the provenance columns this is
        genuinely correctable later - somebody remembering at the end of a session that the
        aide was there for the first ten minutes should be able to say so.
        """
        v = None if complete is None else (1 if complete else 0)
        with self._tx() as cur:
            cur.execute(self._q("UPDATE sessions SET roster_complete=? WHERE id=?"),
                        (v, session_id))
            return (cur.rowcount or 0) > 0

    def session_is_solo(self, session_id: str) -> bool:
        """Was this one person, unassisted, ATTESTED? Rows loaded, pure rule decides."""
        sess = self.get_session(session_id)
        if not sess:
            return False
        return provenance.is_solo(self.session_roster(session_id),
                                  roster_complete=sess.get("roster_complete"),
                                  max_players=sess.get("max_players"))

    def get_session(self, session_id: str) -> dict | None:
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT id, user_id, profile_id, label, started_at, expected_min, ended_at, "
                "end_reason, detected_at, ran_over_ms, producer_version, max_players, "
                "roster_complete FROM sessions WHERE id=?"),
                (session_id,))
            r = cur.fetchone()
        if not r:
            return None
        return {"id": r[0], "user_id": r[1], "profile_id": r[2], "label": r[3],
                "started_at": r[4], "expected_min": r[5], "ended_at": r[6],
                "end_reason": r[7], "detected_at": r[8], "ran_over_ms": r[9],
                "producer_version": r[10], "max_players": r[11],
                "roster_complete": None if r[12] is None else bool(r[12])}

    def end_session(self, session_id: str, reason: str = "ended_by_person",
                    ended_at: str | None = None, detected_at: str | None = None,
                    ran_over_ms: int | None = None) -> bool:
        """Close it. `ended_at` may be BACKDATED to the last event - see provenance.auto_close.

        An inactivity close backdated to the timer moment instead of the last event would give
        every such session fifteen minutes of phantom duration in any length statistic, which
        is why the two timestamps are separate columns rather than one.
        """
        if reason not in provenance.END_REASONS:
            raise ValueError(f"unknown end reason {reason!r}")
        ts = ended_at or _now()
        with self._tx() as cur:
            cur.execute(self._q(
                "UPDATE sessions SET ended_at=?, end_reason=?, detected_at=?, ran_over_ms=? "
                "WHERE id=? AND ended_at IS NULL"),
                (ts, reason, detected_at or ts, ran_over_ms, session_id))
            return (cur.rowcount or 0) > 0

    def get_event(self, user_id: str, pid: str, stream: str, event_id) -> dict | None:
        """One event, scoped to its owner. None if it is not there or not theirs.

        SCOPED ON PURPOSE: this is what attestation uses to check a target exists, and an
        unscoped lookup would let somebody attest a row in another account's stream - which
        would write their name onto data they cannot even read.
        """
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT id, kind, data, created_at, session_id, principal_id, principal_type, "
                "attested_by, attested_at, producer_version FROM events "
                "WHERE user_id=? AND profile_id=? AND stream=? AND id=?"),
                (user_id, pid, stream, event_id))
            r = cur.fetchone()
        if not r:
            return None
        return {"id": r[0], "kind": r[1], "data": json.loads(r[2]), "created_at": r[3],
                "session_id": r[4], "principal_id": r[5], "principal_type": r[6],
                "attested_by": r[7], "attested_at": r[8], "producer_version": r[9]}

    def attest_event(self, user_id: str, pid: str, stream: str, event_id,
                     *, attester: str, note: str = "") -> dict:
        """Vouch for one row, as a NEW append-only event that cites it.

        *** `attester` COMES FROM THE AUTHENTICATED SESSION, NEVER FROM A REQUEST BODY. ***
        That is the entire trust model and the reason the four attestation columns are not
        postable: you may only attest as yourself, so the server never evaluates a claim about
        a third party. See provenance.py's ATTESTATION block.

        The trial row is NOT touched - it could not be, the triggers forbid it - so what makes
        a row attested is the existence of another row pointing at it.
        """
        target = self.get_event(user_id, pid, stream, event_id)
        problem = provenance.attestation_problem(target, attester)
        if problem:
            raise ValueError(problem)
        return self.append_event(
            user_id, pid, stream, provenance.ATTESTATION_KIND,
            provenance.attestation_row(target_id=target["id"], attester=attester, note=note),
            # The attestation row's own provenance. `attested_at` is when THIS row was
            # written, which is genuinely when somebody looked - not when the trial happened.
            session_id=target.get("session_id"),
            principal_id=attester, principal_type="human",
            attested_by=attester, attested_at=_now(),
        )

    def list_events(self, user_id: str, pid: str, stream: str, limit: int = 50) -> dict:
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT id, kind, data, created_at, session_id, principal_id, principal_type, "
                "attested_by, attested_at, producer_version FROM events "
                "WHERE user_id=? AND profile_id=? AND stream=? ORDER BY id DESC LIMIT ?"),
                (user_id, pid, stream, limit))
            rows = cur.fetchall()
            cur.execute(self._q("SELECT COUNT(*) FROM events WHERE user_id=? AND profile_id=? AND stream=?"),
                        (user_id, pid, stream))
            total = cur.fetchone()[0]
            newer = []
            if stream in note_rules.NOTE_STREAMS:        # the notes since 2026-12-23; every one is newer than the log's
                cur.execute(self._q("SELECT id, kind, data, created_at, principal_id, principal_type FROM screen_notes "
                                    "WHERE user_id=? AND profile_id=? AND stream=? ORDER BY id DESC LIMIT ?"),
                            (user_id, pid, stream, limit))
                newer = [self._note_event(r) for r in cur.fetchall()][::-1]
                cur.execute(self._q("SELECT COUNT(*) FROM screen_notes WHERE user_id=? AND profile_id=? AND stream=?"),
                            (user_id, pid, stream))
                total += cur.fetchone()[0]
                rows = rows[:max(0, limit - len(newer))]
        # THE PROVENANCE COLUMNS COME BACK OUT. They were selected here and then dropped on the
        # floor by the row builder, which made them WRITE-ONLY: a value could be stored and
        # never read through the normal path. On an append-only clinical log that is worse than
        # not having the column, because the row looks complete and its producer is
        # unrecoverable. Null stays null and still means "not captured".
        events = [
            {"id": r[0], "kind": r[1], "data": json.loads(r[2]), "created_at": r[3],
             "session_id": r[4], "principal_id": r[5], "principal_type": r[6],
             "attested_by": r[7], "attested_at": r[8], "producer_version": r[9]} for r in rows
        ][::-1]  # chronological (oldest first) for display
        return {"events": events + newer, "total": total}

    # -------------------------------------------- conversations (chats.py): one copy, and not for ever
    _CHAT_COLS = ("id, conv, from_person, from_name, to_person, to_name, text, created_at, passes, from_saved, to_saved, "
                  "rec, rec_seen, rec_gone, card")

    @classmethod
    def _chat_row(cls, r) -> dict:
        return dict(zip(cls._CHAT_COLS.split(", "), r))

    def chat_add(self, conv: str, frm: tuple[str, str, str], to: tuple[str, str, str], text: str, rec: dict | None = None,
                 card: dict | None = None) -> dict:
        """One message. `frm` and `to` are (account, person, the name the OTHER one knows them by). `rec`: the song or
        video it recommends (recommend.build_row). `card`: the card it is (cards.clean), whose words `text` is."""
        with self._tx() as cur:
            cur.execute(self._q("INSERT INTO chat_messages(conv, from_account, from_person, from_name, to_account, to_person, "
                                "to_name, text, created_at, passes, rec, card) VALUES(?,?,?,?,?,?,?,?,?,1,?,?)"),
                        (conv, *frm, *to, text, _now(), json.dumps(rec) if rec else None,
                         json.dumps(card, ensure_ascii=False) if card else None))
            # The two can write at the same moment, but only this person writes as `frm`, so their newest is this one.
            cur.execute(self._q(f"SELECT {self._CHAT_COLS} FROM chat_messages WHERE conv=? AND from_person=? "
                                "ORDER BY id DESC LIMIT 1"), (conv, frm[1]))
            return self._chat_row(cur.fetchone())

    def chat_heads(self, person_id: str, since: str) -> list[dict]:
        """The newest message of every conversation this person is in, the newest conversation first."""
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._CHAT_COLS} FROM chat_messages WHERE id IN (SELECT MAX(id) FROM chat_messages "
                                "WHERE (from_person=? OR to_person=?) AND from_person<>to_person AND created_at>=? "
                                "GROUP BY conv) ORDER BY id DESC"),
                        (person_id, person_id, since))
            return [self._chat_row(r) for r in cur.fetchall()]

    def chat_rows(self, conv: str, since: str, *, before: int | None = None, limit: int = 30) -> list[dict]:
        """One conversation, NEWEST FIRST, with ids below `before` (None: from the newest)."""
        sql = f"SELECT {self._CHAT_COLS} FROM chat_messages WHERE conv=? AND created_at>=?"
        params: list = [conv, since]
        if before is not None:
            sql += " AND id < ?"
            params.append(int(before))
        with self._tx() as cur:
            cur.execute(self._q(sql + " ORDER BY id DESC LIMIT ?"), (*params, int(limit)))
            return [self._chat_row(r) for r in cur.fetchall()]

    def chat_new(self, conv: str, person_id: str, after: int, since: str) -> int:
        """How many messages to this person came after message `after`: what has not been read."""
        with self._tx() as cur:
            cur.execute(self._q("SELECT COUNT(*) FROM chat_messages WHERE conv=? AND to_person=? AND id>? AND created_at>=?"),
                        (conv, person_id, int(after), since))
            return int(cur.fetchone()[0])

    def chat_unsaved(self, person_id: str, since: str) -> list[dict]:
        """Every message to or from this person that their side has not saved, oldest first (chats.saveable says which now)."""
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._CHAT_COLS} FROM chat_messages WHERE passes=1 AND created_at>=? AND "
                                "((from_person=? AND from_saved IS NULL) OR (to_person=? AND to_saved IS NULL)) ORDER BY id"),
                        (since, person_id, person_id))
            return [self._chat_row(r) for r in cur.fetchall()]

    def chat_saved(self, person_id: str, ids: list[int]) -> int:
        """This person's side has these in their own folder. The first time counts."""
        n, ts = 0, _now()
        with self._tx() as cur:
            for i in ids:
                got = 0
                for side in ("from", "to"):
                    cur.execute(self._q(f"UPDATE chat_messages SET {side}_saved=? WHERE id=? AND {side}_person=? AND {side}_saved IS NULL"),
                                (ts, int(i), person_id))
                    got += cur.rowcount
                n += bool(got)
        return n

    def chat_recs(self, person_id: str, since: str, limit: int) -> list[dict]:
        """The messages that recommend something to this person and were not taken off their page, newest first."""
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._CHAT_COLS} FROM chat_messages WHERE to_person=? AND created_at>=? AND rec IS NOT NULL "
                                "AND rec_gone IS NULL ORDER BY id DESC LIMIT ?"), (person_id, since, int(limit)))
            return [self._chat_row(r) for r in cur.fetchall()]

    def chat_rec_mark(self, person_id: str, chat_id: int, mark: str) -> bool:
        col = {"seen": "rec_seen", "dismissed": "rec_gone"}[mark]
        with self._tx() as cur:
            cur.execute(self._q(f"UPDATE chat_messages SET {col}=1 WHERE id=? AND to_person=? AND rec IS NOT NULL"), (int(chat_id), person_id))
            return cur.rowcount > 0

    def drop_waited(self, since: str, saved_before: str) -> int:
        """Remove the games nobody has touched, and the messages written, since before `since` (turn_games.KEEP_DAYS); the
        messages both people had saved before `saved_before`; the notes replaced or taken down before `since`, or saved
        before `saved_before`; and the team room's posts their owner's computer saved before it (team_room.SAVED_DAYS)."""
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM turn_games WHERE updated_at<?"), (since,))
            n = cur.rowcount
            cur.execute(self._q("DELETE FROM chat_messages WHERE created_at<? OR (passes=1 AND from_saved<? AND to_saved<?)"),
                        (since, saved_before, saved_before))
            n += cur.rowcount
            # The newest row of a screen is what it shows, so it is never one of these, however old.
            cur.execute(self._q(f"DELETE FROM screen_notes WHERE {self._REPLACED} AND n.created_at<?) OR "
                                f"(saved_at<? AND {self._REPLACED}))"), (since, saved_before))
            n += cur.rowcount
            cur.execute(self._q("DELETE FROM team_posts WHERE created_at<? OR saved_at<?"), (since, saved_before))
            n += cur.rowcount
            # Game results for a device nobody has opened since (device_pass.py). The device goes with what waits for it.
            cur.execute(self._q("DELETE FROM pass_devices WHERE seen_at<?"), (since,))
            cur.execute(self._q("DELETE FROM pass_letters WHERE created_at<? OR NOT EXISTS (SELECT 1 FROM pass_devices d WHERE "
                                "d.user_id=pass_letters.user_id AND d.person_id=pass_letters.person_id AND d.device=pass_letters.to_device)"), (since,))
            return n + cur.rowcount

    # -- one person's game results, between their own devices (device_pass.py) -------------------------------------
    def pass_check_in(self, user_id: str, person_id: str, device: str, *, got: list[str], seen_before: str, most: int) -> bool:
        """This device is here, and has `got` written down: those are deleted. True when it has just joined."""
        ts = _now()
        with self._tx() as cur:
            for i in got:
                cur.execute(self._q("DELETE FROM pass_letters WHERE id=? AND user_id=? AND person_id=? AND to_device=?"),
                            (i, user_id, person_id, device))
            cur.execute(self._q("INSERT INTO pass_devices(user_id, person_id, device, joined, seen_at) VALUES(?,?,?,?,?) "
                                "ON CONFLICT(user_id, person_id, device) DO NOTHING"), (user_id, person_id, device, ts, ts))
            new = cur.rowcount > 0
            if new:
                cur.execute(self._q("SELECT device FROM pass_devices WHERE user_id=? AND person_id=? AND device<>? ORDER BY seen_at DESC"),
                            (user_id, person_id, device))
                for (gone,) in cur.fetchall()[most - 1:]:
                    cur.execute(self._q("DELETE FROM pass_letters WHERE user_id=? AND person_id=? AND to_device=?"), (user_id, person_id, gone))
                    cur.execute(self._q("DELETE FROM pass_devices WHERE user_id=? AND person_id=? AND device=?"), (user_id, person_id, gone))
            else:
                cur.execute(self._q("UPDATE pass_devices SET seen_at=? WHERE user_id=? AND person_id=? AND device=? AND seen_at<?"),
                            (ts, user_id, person_id, device, seen_before))
        return new

    def pass_others(self, user_id: str, person_id: str, device: str) -> list[dict]:
        with self._tx() as cur:
            cur.execute(self._q("SELECT device, joined, seen_at, (SELECT COALESCE(SUM(LENGTH(l.data)), 0) FROM pass_letters l WHERE "
                                "l.user_id=d.user_id AND l.person_id=d.person_id AND l.to_device=d.device) FROM pass_devices d "
                                "WHERE user_id=? AND person_id=? AND device<>? ORDER BY joined"), (user_id, person_id, device))
            return [{"device": r[0], "joined": r[1], "seen": r[2], "full": int(r[3]) >= device_pass.WAIT_MAX} for r in cur.fetchall()]

    def pass_size(self, user_id: str, person_id: str, device: str) -> int:
        """How much waits for one device, in characters."""
        with self._tx() as cur:
            cur.execute(self._q("SELECT COALESCE(SUM(LENGTH(data)), 0) FROM pass_letters WHERE user_id=? AND person_id=? AND to_device=?"),
                        (user_id, person_id, device))
            return int(cur.fetchone()[0])

    def pass_leave(self, user_id: str, person_id: str, device: str, to: str, scope: str, data: str) -> None:
        with self._tx() as cur:
            cur.execute(self._q("INSERT INTO pass_letters(id, user_id, person_id, from_device, to_device, scope, data, created_at) "
                                "VALUES(?,?,?,?,?,?,?,?)"), (_new_id(), user_id, person_id, device, to, scope, data, _now()))

    def pass_waiting(self, user_id: str, person_id: str, device: str, limit: int) -> list[dict]:
        with self._tx() as cur:
            cur.execute(self._q("SELECT id, from_device, scope, data FROM pass_letters WHERE user_id=? AND person_id=? AND to_device=? "
                                "ORDER BY created_at, id LIMIT ?"), (user_id, person_id, device, int(limit)))
            return [{"id": r[0], "from": r[1], "scope": r[2], "rows": json.loads(r[3])} for r in cur.fetchall()]

    def pass_stop(self, user_id: str, person_id: str) -> int:
        """Nobody passes anything now: what waits goes, and every device leaves."""
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM pass_letters WHERE user_id=? AND person_id=?"), (user_id, person_id))
            n = cur.rowcount
            cur.execute(self._q("DELETE FROM pass_devices WHERE user_id=? AND person_id=?"), (user_id, person_id))
        return n

    # -------------------------------------------- the team room (team_room.py): the owner and the AIs, short posts
    _TEAM_COLS = "id, account_id, name, let_in_at, created_at, last_seen"
    _POST_COLS = "id, member_id, kind, name, text, created_at, saved_at"

    def team_ask(self, account: str, name: str, most: int, *, by_owner: bool = False) -> tuple[str, str | None]:
        """An AI asks to be let in. ("ok", its key) - given out once, kept as a fingerprint, and good for nothing until
        `team_let_in` - or ("taken" | "full", None).

        `by_owner`: the owner makes the key, so it is let in at once, and somebody only ASKING cannot stand in the way: a
        request for the same name gives it up, and requests do not fill the room. Anything holding a screen's key can ask
        under any name, so a request is not a claim to it."""
        with self._tx() as cur:
            if by_owner:
                cur.execute(self._q("DELETE FROM team_keys WHERE account_id=? AND LOWER(name)=? AND let_in_at IS NULL"), (account, name.lower()))
            cur.execute(self._q("SELECT name FROM team_keys WHERE account_id=?" + (" AND let_in_at IS NOT NULL" if by_owner else "")), (account,))
            names = [str(r[0]).lower() for r in cur.fetchall()]
            if name.lower() in names:
                return "taken", None
            if len(names) >= most:
                return "full", None
            key = team_room.KEY_PREFIX + secrets.token_urlsafe(32)
            # ux_team_keys_name: two asking for one name at the same moment, only the first gets it.
            cur.execute(self._q("INSERT INTO team_keys(id, key, account_id, name, created_at, let_in_at) VALUES(?,?,?,?,?,?) "
                                "ON CONFLICT DO NOTHING"),
                        (secrets.token_hex(8), self._key_fingerprint(key), account, name, _now(), _now() if by_owner else None))
            return ("ok", key) if cur.rowcount == 1 else ("taken", None)

    def team_member(self, key: str) -> dict | None:
        """The AI this key belongs to, let in or not, marked as seen now. None: no such key."""
        if not key or not key.startswith(team_room.KEY_PREFIX):
            return None
        fp = self._key_fingerprint(key)
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._TEAM_COLS} FROM team_keys WHERE key=?"), (fp,))
            r = cur.fetchone()
            if r is None:
                return None
            cur.execute(self._q("UPDATE team_keys SET last_seen=? WHERE key=?"), (_now(), fp))
            return dict(zip(self._TEAM_COLS.split(", "), r))

    def team_members(self, account: str) -> list[dict]:
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._TEAM_COLS} FROM team_keys WHERE account_id=? ORDER BY created_at, id"), (account,))
            return [dict(zip(self._TEAM_COLS.split(", "), r)) for r in cur.fetchall()]

    def team_name(self, account: str, member_id: str) -> str:
        return next((m["name"] for m in self.team_members(account) if m["id"] == member_id), "")

    def team_let_in(self, account: str, member_id: str) -> bool:
        with self._tx() as cur:
            cur.execute(self._q("UPDATE team_keys SET let_in_at=COALESCE(let_in_at, ?) WHERE id=? AND account_id=?"),
                        (_now(), member_id, account))
            return cur.rowcount == 1

    def team_remove(self, account: str, member_id: str) -> bool:
        """Take an AI's key away, at once. What it wrote stays until its time is up."""
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM team_keys WHERE id=? AND account_id=?"), (member_id, account))
            return cur.rowcount == 1

    def team_post(self, account: str, member_id: str, kind: str, name: str, text: str) -> dict:
        with self._tx() as cur:
            cur.execute(self._q("INSERT INTO team_posts(account_id, member_id, kind, name, text, created_at) VALUES(?,?,?,?,?,?)"),
                        (account, member_id, kind, name, text, _now()))
            # Only this member writes as `member_id`, so its newest is this one (as chat_add).
            cur.execute(self._q(f"SELECT {self._POST_COLS} FROM team_posts WHERE account_id=? AND member_id=? "
                                "ORDER BY id DESC LIMIT 1"), (account, member_id))
            return dict(zip(self._POST_COLS.split(", "), cur.fetchone()))

    def team_saved(self, account: str, ids: list[int]) -> int:
        """These are on the owner's own computer now. The first time counts, so asking again does not hold them longer."""
        n = 0
        with self._tx() as cur:
            for i in ids:
                cur.execute(self._q("UPDATE team_posts SET saved_at=? WHERE id=? AND account_id=? AND saved_at IS NULL"),
                            (_now(), i, account))
                n += cur.rowcount
        return n

    # -------------------------------------------- the hand-over list (handoffs.py)
    _HK_COLS = ("id, account_id, name, on_key, created_at, last_seen, bell_on, bell_url, bell_token, bell_most, rung_at, rung_day, rung_n")
    _HO_COLS = "id, text, asked_by, owner, checker, tell, status, notes, version, created_at, done_at"

    @classmethod
    def _handoff_row(cls, r) -> dict:
        d = dict(zip(cls._HO_COLS.split(", "), r))
        d["by"] = d.pop("asked_by")
        return d

    def handoff_key(self, account: str, name: str, most: int, on_key: str | None = None) -> tuple[str, str | None]:
        """A new key and the first name on it: ("ok", the key, given out once). With `on_key`: one more name on that key, and
        ("ok", None). Otherwise ("taken" | "full" | "gone", None)."""
        with self._tx() as cur:
            cur.execute(self._q("SELECT id, name, on_key FROM handoff_keys WHERE account_id=?"), (account,))
            rows = cur.fetchall()
            names = [r[1] for r in rows]
            if on_key and not any(r[0] == on_key and not r[2] for r in rows):
                return "gone", None
            if name in names:
                return "taken", None
            if len(names) >= most:
                return "full", None
            key = handoffs.KEY_PREFIX + secrets.token_urlsafe(32)
            # A further name has no key of its own: what is kept in its place is a key nobody was given.
            cur.execute(self._q("INSERT INTO handoff_keys(id, key, account_id, name, on_key, created_at, bell_most) VALUES(?,?,?,?,?,?,?) "
                                "ON CONFLICT DO NOTHING"),
                        (secrets.token_hex(8), self._key_fingerprint(key), account, name, on_key, _now(), handoffs.RINGS_DEFAULT))
            return ("ok", None if on_key else key) if cur.rowcount == 1 else ("taken", None)

    def handoff_who(self, key: str) -> tuple[str, dict[str, str]] | None:
        """(account, {name: its id}) for the names on this key. None: no such key."""
        if not key or not key.startswith(handoffs.KEY_PREFIX):
            return None
        fp = self._key_fingerprint(key)
        with self._tx() as cur:
            cur.execute(self._q("SELECT id, account_id FROM handoff_keys WHERE key=? AND on_key IS NULL"), (fp,))
            r = cur.fetchone()
            if r is None:
                return None
            cur.execute(self._q("SELECT name, id FROM handoff_keys WHERE account_id=? AND (id=? OR on_key=?)"), (r[1], r[0], r[0]))
            return r[1], dict(cur.fetchall())

    def handoff_seen(self, nid: str) -> None:
        with self._tx() as cur:
            cur.execute(self._q("UPDATE handoff_keys SET last_seen=? WHERE id=?"), (_now(), nid))

    def handoff_keys(self, account: str) -> list[dict]:
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._HK_COLS} FROM handoff_keys WHERE account_id=? ORDER BY created_at, id"), (account,))
            return [dict(zip(self._HK_COLS.split(", "), r)) for r in cur.fetchall()]

    def handoff_key_remove(self, account: str, kid: str) -> bool:
        """Take one name off a key; or, for the name a key was made with, the key and every name on it."""
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM handoff_keys WHERE account_id=? AND (id=? OR on_key=?)"), (account, kid, kid))
            return cur.rowcount > 0

    def handoff_bell(self, account: str, kid: str, on: bool, most: int, url: str | None, token: str | None) -> bool:
        """Set an AI's bell. `url` and `token` None: the ones it has stay."""
        with self._tx() as cur:
            cur.execute(self._q("UPDATE handoff_keys SET bell_on=?, bell_most=?, bell_url=COALESCE(?, bell_url), "
                                "bell_token=COALESCE(?, bell_token) WHERE id=? AND account_id=?"),
                        (int(on), most, url, token, kid, account))
            return cur.rowcount == 1

    def handoff_rung(self, kid: str, was_at, at: float, day: str, n: int) -> bool:
        """Count a ring BEFORE it is made. False: another request counted one first, so this one does not ring."""
        with self._tx() as cur:
            cur.execute(self._q("UPDATE handoff_keys SET rung_at=?, rung_day=?, rung_n=? WHERE id=? AND COALESCE(rung_at, 0)=?"),
                        (at, day, n, kid, was_at or 0))
            return cur.rowcount == 1

    def handoff_items(self, account: str, done_since: str) -> list[dict]:
        """The account's items, oldest first. What was finished before `done_since` goes now."""
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM handoffs WHERE account_id=? AND status='done' AND done_at<?"), (account, done_since))
            cur.execute(self._q(f"SELECT {self._HO_COLS} FROM handoffs WHERE account_id=? ORDER BY id"), (account,))
            return [self._handoff_row(r) for r in cur.fetchall()]

    def handoff_item(self, account: str, hid: int) -> dict | None:
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._HO_COLS} FROM handoffs WHERE account_id=? AND id=?"), (account, hid))
            r = cur.fetchone()
            return self._handoff_row(r) if r else None

    def handoff_add(self, account: str, t: dict, most: int) -> dict | None:
        """None: the list already has `most` open items."""
        with self._tx() as cur:
            cur.execute(self._q("SELECT COUNT(*) FROM handoffs WHERE account_id=? AND status<>'done'"), (account,))
            if cur.fetchone()[0] >= most:
                return None
            mark = secrets.token_hex(8)       # finds this row again: two AIs can add at the same moment
            cur.execute(self._q("INSERT INTO handoffs(account_id, text, asked_by, owner, checker, tell, status, notes, created_at) "
                                "VALUES(?,?,?,?,?,?,?,?,?)"),
                        (account, t["text"], t["by"], t["owner"], t["checker"], t["tell"], t["status"], mark, _now()))
            cur.execute(self._q("SELECT id FROM handoffs WHERE account_id=? AND notes=?"), (account, mark))
            hid = cur.fetchone()[0]
            cur.execute(self._q("UPDATE handoffs SET notes=? WHERE id=?"), (json.dumps(t["notes"]), hid))
        return self.handoff_item(account, hid)

    def handoff_put(self, account: str, hid: int, version: int, t: dict) -> dict | None:
        """Write a change to the item as it was at `version`. None: somebody changed it first."""
        done_at = (t["done_at"] or _now()) if t["status"] == "done" else None
        with self._tx() as cur:
            cur.execute(self._q("UPDATE handoffs SET text=?, owner=?, checker=?, tell=?, status=?, notes=?, version=version+1, "
                                "done_at=? WHERE id=? AND account_id=? AND version=?"),
                        (t["text"], t["owner"], t["checker"], t["tell"], t["status"], json.dumps(t["notes"]), done_at,
                         hid, account, version))
            if cur.rowcount != 1:
                return None
        return self.handoff_item(account, hid)

    def handoff_remove(self, account: str, hid: int) -> bool:
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM handoffs WHERE id=? AND account_id=?"), (hid, account))
            return cur.rowcount == 1

    def team_posts(self, account: str, since: str, *, before: int | None = None, limit: int = 30) -> list[dict]:
        """The room, NEWEST FIRST, with ids below `before` (None: from the newest)."""
        sql, params = f"SELECT {self._POST_COLS} FROM team_posts WHERE account_id=? AND created_at>=?", [account, since]
        if before is not None:
            sql += " AND id < ?"
            params.append(int(before))
        with self._tx() as cur:
            cur.execute(self._q(sql + " ORDER BY id DESC LIMIT ?"), (*params, int(limit)))
            return [dict(zip(self._POST_COLS.split(", "), r)) for r in cur.fetchall()]

    # -------------------------------------------- a game that waits between two people (turn_games.py)
    _TURN_COLS = ("id, game, pair, a_account, a_person, b_account, b_person, data, version, created_at, updated_at, "
                  "ended_at, ended_by, notice")

    @staticmethod
    def turn_pair(a: str, b: str) -> str:
        return "|".join(sorted((a, b)))

    @classmethod
    def _turn_row(cls, r) -> dict:
        d = dict(zip([c.strip() for c in cls._TURN_COLS.split(",")], r))
        d["data"] = json.loads(d["data"])
        d["notice"] = json.loads(d["notice"]) if d["notice"] else None
        return d

    def turn_notice(self, gid: str, version: int, data: dict) -> None:
        """"It is your turn", for the other of the two: kept on the game it is about, so it is one at a time, it goes when
        the turn does (`turn_game_save`), and it goes with the game. Not in the append-only log (row 2.736).

        ITS NUMBER IS THE LOG'S NEXT, used up there without a row. A screen remembers what was pressed OK as "everything up
        to this number" (client/notify.js seenRow), across this and the letters in the log. A number above the log's would
        make every later letter look already seen, an urgent one too."""
        with self._tx() as cur:
            if self._pg:
                cur.execute("SELECT nextval(pg_get_serial_sequence('events', 'id'))")
            else:
                cur.execute("INSERT INTO sqlite_sequence(name, seq) SELECT 'events', 0 "
                            "WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='events')")
                cur.execute("UPDATE sqlite_sequence SET seq=seq+1 WHERE name='events'")
                cur.execute("SELECT seq FROM sqlite_sequence WHERE name='events'")
            nid = cur.fetchone()[0]
            # Only while the game is where it was: they may have moved already, and then it is not news.
            cur.execute(self._q("UPDATE turn_games SET notice=? WHERE id=? AND version=? AND ended_at IS NULL"),
                        (json.dumps({"id": nid, "at": _now(), "data": data}), gid, int(version)))

    def turn_game_start(self, game: str, a: tuple[str, str], b: tuple[str, str], data: dict) -> tuple[bool, dict]:
        """(made, row): a new game between `a` and `b` (each (account, person)), or the one already going.

        Of the games these two have finished, the newest is kept, so whoever has not looked since can still see how it
        ended; older ones are removed here. So two people never have more than two rows for one kind of game."""
        pair, ts, gid = self.turn_pair(a[1], b[1]), _now(), _new_id()
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._TURN_COLS} FROM turn_games WHERE pair=? AND game=? AND ended_at IS NULL"),
                        (pair, game))
            r = cur.fetchone()
            if r:
                return False, self._turn_row(r)
            cur.execute(self._q("SELECT id FROM turn_games WHERE pair=? AND game=? ORDER BY ended_at DESC"), (pair, game))
            for old in cur.fetchall()[1:]:
                cur.execute(self._q("DELETE FROM turn_games WHERE id=?"), (old[0],))
            # Two people pressing Start on each other at once: the index lets one in, and the other gets that game.
            cur.execute(self._q("INSERT INTO turn_games(id, game, pair, a_account, a_person, b_account, b_person, data, "
                                "version, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,1,?,?) ON CONFLICT DO NOTHING"),
                        (gid, game, pair, *a, *b, json.dumps(data), ts, ts))
            cur.execute(self._q(f"SELECT {self._TURN_COLS} FROM turn_games WHERE pair=? AND game=? AND ended_at IS NULL"),
                        (pair, game))
            row = self._turn_row(cur.fetchone())
        return row["id"] == gid, row

    def turn_game(self, gid: str) -> dict | None:
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._TURN_COLS} FROM turn_games WHERE id=?"), (gid,))
            r = cur.fetchone()
        return self._turn_row(r) if r else None

    def turn_games_of(self, person_id: str) -> list[dict]:
        """One person's games, whoever started them, the most recently played first."""
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT {self._TURN_COLS} FROM turn_games WHERE a_person=? OR b_person=? "
                                "ORDER BY updated_at DESC"), (person_id, person_id))
            return [self._turn_row(r) for r in cur.fetchall()]

    def turn_game_save(self, gid: str, version: int, data: dict, *, ended_by: str | None = None, passed: bool = False) -> bool:
        """Keep a move, if the game is still at `version` (else False: somebody moved first). `ended_by`: it is over -
        '' when it was played to the end, else the person who ended it. `passed`: the turn did, so its notice goes."""
        ts = _now()
        with self._tx() as cur:
            cur.execute(self._q("UPDATE turn_games SET data=?, version=version+1, updated_at=?, ended_at=?, ended_by=?"
                                + (", notice=NULL" if passed or ended_by is not None else "") + " WHERE id=? AND version=? AND ended_at IS NULL"),
                        (json.dumps(data), ts, None if ended_by is None else ts, ended_by, gid, int(version)))
            return cur.rowcount == 1

    # The fields a points event's worth depends on. Everything else (a note, tags, a game's own detail) is left behind.
    ROLLUP_FIELDS = ("type", "source", "currency", "from", "to", "rate", "mult", "subject")

    def points_rollup(self, user_id: str, pid: str, stream: str, before: int) -> dict:
        """Every `points` event older than id `before`, folded into groups a client adds up like events.

        *** A POINTS BALANCE IS THE WHOLE LOG, AND A LIST READ IS CAPPED (found 2026-11-08). *** points.js sums what it holds, so
        past the cap the oldest points dropped out of every balance, silently. A cached total could drift from the log; this
        is still derived from it. THE GROUPS KNOW NO RULES: rows with the same fields are added up, amounts of opposite sign apart so
        a malformed negative exchange can never cancel a good one, and points.js applies its rules to a group exactly as to one event.
        A GROUP KEEPS EVERY TAG ITS EVENTS CARRIED (2026-11-12): "was this already paid" (a tour step, a video's quiz, a review) asks
        whether any points event carries a tag, and before this the oldest payments answered "no" once they fell out of the window.
        Tags are read by nothing that adds up, so a group holding all of them changes no sum.
        """
        with self._tx() as cur:
            cur.execute(self._q("SELECT data FROM events WHERE user_id=? AND profile_id=? AND stream=? AND kind=? AND id<?"),
                        (user_id, pid, stream, "points", int(before)))
            rows = cur.fetchall()

        def number(v):
            try:
                n = float(v)
            except (TypeError, ValueError):
                return None
            return n if math.isfinite(n) else None

        groups: dict = {}
        for r in rows:
            d = json.loads(r[0])
            amount = number(d.get("amount")) if isinstance(d, dict) else None
            if amount is None:
                continue                    # worth nothing to points.js either
            says = d.get("inside") is not None      # one that does not say is an old one, and counts as both kinds (points.js)
            key = (amount < 0, says, *(json.dumps(d.get(f), sort_keys=True) for f in self.ROLLUP_FIELDS))
            g = groups.get(key)
            if g is None:
                g = groups[key] = {"data": {f: d[f] for f in self.ROLLUP_FIELDS if d.get(f) is not None}, "amount": 0.0, "minutes": 0.0, "inside": 0.0 if says else None, "n": 0,
                                   "tags": set()}
            g["amount"] += amount
            g["minutes"] += max(0.0, number(d.get("minutes")) or 0.0)
            if says:
                g["inside"] += max(0.0, number(d.get("inside")) or 0.0)     # the other kind of points that came with it (points.js)
            g["n"] += 1
            if isinstance(d.get("tags"), list):
                g["tags"].update(str(t) for t in d["tags"] if isinstance(t, (str, int, float)) and str(t))
        out = []
        for g in groups.values():
            data = {**g["data"], "amount": g["amount"]}
            if g["minutes"] > 0:
                data["minutes"] = g["minutes"]
            if g["inside"] is not None:
                data["inside"] = g["inside"]
            if g["tags"]:
                data["tags"] = sorted(g["tags"])
            out.append({"kind": "points", "data": data, "n": g["n"]})
        return {"groups": out, "before": int(before), "count": len(rows)}

    def events_before(self, user_id: str, profile_ids: list[str], streams: tuple[str, ...] | list[str], kind: str,
                      *, before: int | None = None, limit: int = 50) -> list[dict]:
        """One account's events of one kind across several screens and streams, NEWEST FIRST, with ids below
        `before` (None: from the newest). For "See older messages" (notes.py): a page at a time, by id, so a note
        arriving while somebody reads does not shift what "Show more" brings. Ids only ever grow, on both engines.
        No provenance columns: the caller lists words, not who wrote the row. The notes since 2026-12-23 are in their own
        table, numbered from notes.NOTES_FROM, so they are read first and the log's after them, in one run of ids."""
        if not profile_ids or not streams:
            return []
        rows = []
        if kind == note_rules.NOTE_KIND and set(streams) <= set(note_rules.NOTE_STREAMS):
            rows = self._rows_before("screen_notes", user_id, profile_ids, streams, kind, before, limit)
        if len(rows) < limit:
            rows += self._rows_before("events", user_id, profile_ids, streams, kind, before, limit - len(rows))
        return rows

    def _rows_before(self, table: str, user_id: str, profile_ids, streams, kind: str, before, limit: int) -> list[dict]:
        pin = ",".join("?" for _ in profile_ids)
        sin = ",".join("?" for _ in streams)
        sql = (f"SELECT id, profile_id, stream, kind, data, created_at FROM {table} WHERE user_id=? "
               f"AND profile_id IN ({pin}) AND stream IN ({sin}) AND kind=?")
        params: list = [user_id, *profile_ids, *streams, kind]
        if before is not None:
            sql += " AND id < ?"
            params.append(int(before))
        sql += " ORDER BY id DESC LIMIT ?"
        params.append(int(limit))
        with self._tx() as cur:
            cur.execute(self._q(sql), tuple(params))
            rows = cur.fetchall()
        return [{"id": r[0], "profile_id": r[1], "stream": r[2], "kind": r[3], "data": json.loads(r[4]),
                 "created_at": r[5]} for r in rows]

    # ---------------------------------------------- history kept WITH US, opted in, capped
    # Mike, 2026-10-07 (row 2.58): *"maybe make having us save it as an option if it's not going to take a
    # lot of space or cost us anything. It has to be scalable though."* So the person's own device is the
    # default, and this is the opt-in: a table, NOT the event log, because the event log is append-only by
    # trigger (provenance.py's whole design) and a cap needs deletes. The rules (who may write, how big, the
    # numbers) are storage_line.py's; app.py checks them before anything here runs.
    #
    # *** THE CAP AND THE ROLL-UP HAPPEN IN THE SAME TRANSACTION AS THE WRITE. *** A person never has more
    # than `max_rows` rows once a write returns: over it, the oldest (over + `roll_batch`) are counted into
    # history_totals (one row per thing: n, right answers, first and last time) and deleted. So the table is
    # bounded per person whatever is added later, and nothing a person opted into is silently dropped - it
    # becomes a count. Totals are bounded too (`totals_max` per person per stream; past it, "(other)").
    def history_append(self, user_id: str, person_id: str, stream: str, rows: list[dict], *,
                       group_of, max_rows: int, roll_batch: int, totals_max: int,
                       scope_max: int = 64, other: str = "(other)") -> dict:
        """Keep `rows` ({kind, data, at?, scope?}) for one person, then hold them to the cap.
        Returns {"kept", "rolled", "rows"} - rows is the person's count after the write."""
        ts = _now()
        with self._tx() as cur:
            for r in rows:
                at = str(r.get("at") or ts)[:40]
                scope = str(r.get("scope") or "")[:scope_max]
                cur.execute(self._q(
                    "INSERT INTO history(user_id, person_id, stream, scope, kind, data, at, created_at) "
                    "VALUES(?,?,?,?,?,?,?,?)"),
                    (user_id, person_id, stream, scope, r["kind"], json.dumps(r["data"]), at, ts))
            cur.execute(self._q("SELECT COUNT(*) FROM history WHERE user_id=? AND person_id=?"), (user_id, person_id))
            count = cur.fetchone()[0]
            rolled = 0
            if count > max_rows:
                take = count - max_rows + roll_batch
                cur.execute(self._q(
                    "SELECT id, stream, kind, data, at FROM history WHERE user_id=? AND person_id=? "
                    "ORDER BY id ASC LIMIT ?"), (user_id, person_id, take))
                old = cur.fetchall()
                rolled = self._roll_into_totals(cur, user_id, person_id, old, group_of=group_of,
                                                totals_max=totals_max, other=other)
                if old:
                    cur.execute(self._q("DELETE FROM history WHERE user_id=? AND person_id=? AND id<=?"),
                                (user_id, person_id, old[-1][0]))
                count -= rolled
        return {"kept": len(rows), "rolled": rolled, "rows": count}

    def _roll_into_totals(self, cur, user_id, person_id, old, *, group_of, totals_max, other) -> int:
        """Count rows (id, stream, kind, data, at) into history_totals. Returns how many were counted."""
        groups: dict[tuple[str, str], dict] = {}
        for _id, stream, kind, data, at in old:
            try:
                d = json.loads(data)
            except (TypeError, ValueError):
                d = {}
            key = (stream, group_of(stream, kind, d))
            g = groups.setdefault(key, {"n": 0, "hits": 0, "first": at, "last": at})
            g["n"] += 1
            if isinstance(d, dict) and d.get("correct") is True:
                g["hits"] += 1
            g["first"] = min(g["first"], at)
            g["last"] = max(g["last"], at)
        by_stream: dict[str, list] = {}
        for (stream, grp), g in groups.items():
            by_stream.setdefault(stream, []).append((grp, g))
        for stream, items in by_stream.items():
            cur.execute(self._q("SELECT grp FROM history_totals WHERE user_id=? AND person_id=? AND stream=?"),
                        (user_id, person_id, stream))
            have = {r[0] for r in cur.fetchall()}
            room = max(0, totals_max - len(have - {other}))
            folded: dict[str, dict] = {}
            for grp, g in items:
                if grp not in have and grp != other:
                    if room > 0:
                        room -= 1
                        have.add(grp)
                    else:
                        grp = other
                f = folded.setdefault(grp, {"n": 0, "hits": 0, "first": g["first"], "last": g["last"]})
                f["n"] += g["n"]
                f["hits"] += g["hits"]
                f["first"] = min(f["first"], g["first"])
                f["last"] = max(f["last"], g["last"])
            for grp, f in folded.items():
                cur.execute(self._q(
                    "INSERT INTO history_totals(user_id, person_id, stream, grp, n, hits, first_at, last_at) "
                    "VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(user_id, person_id, stream, grp) DO UPDATE SET "
                    "n = history_totals.n + excluded.n, hits = history_totals.hits + excluded.hits, "
                    "first_at = CASE WHEN excluded.first_at < history_totals.first_at "
                    "THEN excluded.first_at ELSE history_totals.first_at END, "
                    "last_at = CASE WHEN excluded.last_at > history_totals.last_at "
                    "THEN excluded.last_at ELSE history_totals.last_at END"),
                    (user_id, person_id, stream, grp, f["n"], f["hits"], f["first"], f["last"]))
        return len(old)

    def history_list(self, user_id: str, person_id: str, stream: str, *, scope: str | None = None,
                     limit: int = 500) -> dict:
        """The newest `limit` rows of one stream (oldest first, like list_events), its totals, and counts."""
        sql = "SELECT id, scope, kind, data, at FROM history WHERE user_id=? AND person_id=? AND stream=?"
        params: list = [user_id, person_id, stream]
        if scope:
            sql += " AND scope=?"
            params.append(scope)
        with self._tx() as cur:
            cur.execute(self._q(sql + " ORDER BY id DESC LIMIT ?"), (*params, int(limit)))
            rows = cur.fetchall()
            cur.execute(self._q("SELECT COUNT(*) FROM history WHERE user_id=? AND person_id=? AND stream=?"),
                        (user_id, person_id, stream))
            total = cur.fetchone()[0]
            cur.execute(self._q("SELECT grp, n, hits, first_at, last_at FROM history_totals "
                                "WHERE user_id=? AND person_id=? AND stream=? ORDER BY n DESC, grp"),
                        (user_id, person_id, stream))
            totals = [{"group": r[0], "n": r[1], "hits": r[2], "first_at": r[3], "last_at": r[4]}
                      for r in cur.fetchall()]
        return {"rows": [{"id": r[0], "scope": r[1], "kind": r[2], "data": json.loads(r[3]), "at": r[4]}
                         for r in rows][::-1],
                "total": total, "totals": totals}

    # ---- calls that connected directly, and that could not (2026-10-26, chat's note CV) ----
    CALL_OUTCOMES = ("direct", "failed")

    def count_call_outcome(self, day: str, outcome: str) -> bool:
        """One more call with this outcome on this day (YYYY-MM-DD). Counts only."""
        if outcome not in self.CALL_OUTCOMES or not (isinstance(day, str) and len(day) == 10):
            return False
        with self._tx() as cur:
            cur.execute(self._q("INSERT INTO call_outcomes(day, outcome, n) VALUES(?,?,1) "
                                "ON CONFLICT(day, outcome) DO UPDATE SET n = call_outcomes.n + 1"), (day, outcome))
        return True

    def call_outcomes(self, since_day: str) -> list[dict]:
        """Each day from `since_day` on: how many calls connected directly, and how many could not."""
        days: dict[str, dict] = {}
        with self._tx() as cur:
            cur.execute(self._q("SELECT day, outcome, n FROM call_outcomes WHERE day >= ? ORDER BY day"), (since_day,))
            for day, outcome, n in cur.fetchall():
                days.setdefault(day, {"day": day, "direct": 0, "failed": 0})[outcome] = int(n)
        return list(days.values())

    # ---- the site's defaults outbox (row 2.145 step 5c, site_defaults.py): saved by an owner, waiting for Code ----
    # One waiting row per thing (`kind` + `path`): saving it again replaces it. `state` is 'waiting' (the seam for a later
    # 'in a pull request', B2); a withdrawn entry is removed, since nothing but the outbox ever reads it.
    def site_default_put(self, kind: str, path: list, body: dict, by: str) -> dict:
        """Keep one entry, replacing the waiting one for the same thing. -> {"id", "replaced"}."""
        pid = json.dumps(list(path), ensure_ascii=False, separators=(",", ":"))
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM site_default_saves WHERE kind=? AND path=? AND state='waiting'"), (kind, pid))
            replaced = (cur.rowcount or 0) > 0
            sid = _new_id()
            cur.execute(self._q("INSERT INTO site_default_saves(id, kind, path, body, saved_by, at, state) "
                                "VALUES(?,?,?,?,?,?,'waiting')"),
                        (sid, kind, pid, json.dumps(body, ensure_ascii=False), by, _now()))
        return {"id": sid, "replaced": replaced}

    def site_default_waiting(self) -> list[dict]:
        """Every waiting entry, oldest first."""
        with self._tx() as cur:
            cur.execute(self._q("SELECT id, kind, path, body, saved_by, at FROM site_default_saves WHERE state='waiting' "
                                "ORDER BY at, id"))
            rows = cur.fetchall()
        return [{"id": r[0], "kind": r[1], "path": json.loads(r[2]), "body": json.loads(r[3]), "by": r[4], "at": r[5]} for r in rows]

    def site_default_count(self, kind: str | None = None, path: list | None = None) -> int:
        """How many are waiting (not counting the one for `kind` + `path`, which a save would replace)."""
        with self._tx() as cur:
            if kind is None:
                cur.execute(self._q("SELECT COUNT(*) FROM site_default_saves WHERE state='waiting'"))
            else:
                pid = json.dumps(list(path or []), ensure_ascii=False, separators=(",", ":"))
                cur.execute(self._q("SELECT COUNT(*) FROM site_default_saves WHERE state='waiting' AND NOT (kind=? AND path=?)"),
                            (kind, pid))
            return int(cur.fetchone()[0])

    def site_accounts(self) -> list[dict]:
        """Every account on the site, for its owners (2026-12-14, Mike: "Can you see how many accounts there are on
        Nimrod?"). An account is any login with a person, a dashboard or a screen key. Per account: `id` (the caller
        decides what to show of it), `sign_in` (what comes before ':' in the id, 'google' for a Google sign-in), `name`
        (its first person's own name, the "you" card), `since` (its earliest row), `people`, `dashboards`, `screens`
        (device keys) and `last_seen` (the latest any of its screens was seen). Nothing else: no email is kept here."""
        acc: dict[str, dict] = {}

        def row(a):
            return acc.setdefault(a, {"id": a, "sign_in": a.split(":", 1)[0] if ":" in a else "", "name": "",
                                      "since": "", "people": 0, "dashboards": 0, "screens": 0, "last_seen": ""})

        def earlier(r, at):
            if at and (not r["since"] or str(at) < r["since"]):
                r["since"] = str(at)

        with self._tx() as cur:
            cur.execute(self._q(f"SELECT p.account_id, p.name, p.created_at FROM people p ORDER BY p.account_id, {self._PEOPLE_ORDER}"))
            for a, name, at in cur.fetchall():
                r = row(a)
                if not r["people"]:
                    r["name"] = name or ""
                r["people"] += 1
                earlier(r, at)
            cur.execute(self._q("SELECT user_id, COUNT(*), MIN(created_at) FROM profiles GROUP BY user_id"))
            for a, n, at in cur.fetchall():
                r = row(a)
                r["dashboards"] = int(n)
                earlier(r, at)
            cur.execute(self._q("SELECT user_id, COUNT(*), MIN(created_at), MAX(last_seen) FROM device_keys GROUP BY user_id"))
            for a, n, at, seen in cur.fetchall():
                r = row(a)
                r["screens"] = int(n)
                earlier(r, at)
                r["last_seen"] = str(seen or "")
        return sorted(acc.values(), key=lambda r: r["since"] or "~")

    def site_default_withdraw(self, sid: str) -> bool:
        """Take one waiting entry out of the outbox. False when there is none by that id."""
        with self._tx() as cur:
            cur.execute(self._q("DELETE FROM site_default_saves WHERE id=? AND state='waiting'"), (sid,))
            return (cur.rowcount or 0) > 0

    def history_counts(self, user_id: str, person_id: str) -> dict:
        """Per stream: how many rows are kept, and how many older ones are counted in totals."""
        out: dict[str, dict] = {}
        with self._tx() as cur:
            cur.execute(self._q("SELECT stream, COUNT(*) FROM history WHERE user_id=? AND person_id=? GROUP BY stream"),
                        (user_id, person_id))
            for stream, n in cur.fetchall():
                out.setdefault(stream, {"rows": 0, "counted": 0})["rows"] = n
            cur.execute(self._q("SELECT stream, SUM(n) FROM history_totals WHERE user_id=? AND person_id=? "
                                "GROUP BY stream"), (user_id, person_id))
            for stream, n in cur.fetchall():
                out.setdefault(stream, {"rows": 0, "counted": 0})["counted"] = int(n or 0)
        return out

    def history_delete(self, user_id: str, person_id: str, stream: str | None = None) -> dict:
        """Remove a person's history kept here - one stream, or all of it - rows and totals. A hard delete."""
        where = "user_id=? AND person_id=?" + (" AND stream=?" if stream else "")
        params = (user_id, person_id, stream) if stream else (user_id, person_id)
        with self._tx() as cur:
            cur.execute(self._q(f"SELECT COUNT(*) FROM history WHERE {where}"), params)
            rows = cur.fetchone()[0]
            cur.execute(self._q(f"DELETE FROM history WHERE {where}"), params)
            cur.execute(self._q(f"SELECT COUNT(*) FROM history_totals WHERE {where}"), params)
            totals = cur.fetchone()[0]
            cur.execute(self._q(f"DELETE FROM history_totals WHERE {where}"), params)
        return {"rows": rows, "totals": totals}

    def rows_through(self, owner: str, visitor: str) -> list[str]:
        """The owner's rows that stand for the visitor's login: each row on the owner's page whose profile came
        through the visitor's login (its `source_id` is a row of theirs). What "Who can see my page: people I
        pick" names (page_visits.py)."""
        with self._tx() as cur:
            cur.execute(self._q(
                "SELECT p.id FROM people p JOIN people s ON s.id = p.source_id "
                "WHERE p.account_id=? AND s.account_id=?"), (owner, visitor))
            return [r[0] for r in cur.fetchall()]


class SQLiteStore(_Store):
    """Local-dev engine. One connection + a lock (the coordination server is tiny)."""

    _pg = False

    def __init__(self, path: str):
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(path, check_same_thread=False)
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._migrate()
        self._migrate_old_claims()
        self._hash_device_keys()
        self.sweep_screen_pairings()     # device key: see PostgresStore.__init__ for why at boot
        self._drop_old_names_back()

    @contextlib.contextmanager
    def _tx(self):
        with self._lock:
            cur = self._conn.cursor()
            try:
                yield cur
                self._conn.commit()
            except BaseException:
                self._conn.rollback()
                raise
            finally:
                cur.close()

    def _returning_id(self, cur, sql, params):
        cur.execute(sql, params)
        return cur.lastrowid

    def _migrate(self) -> None:
        with self._lock:
            self._conn.executescript(
                """
                -- home_id .. made_by: PEOPLE ACROSS ACCOUNTS (claims.py; the storage section above
                -- says what each holds). All nullable: a NULL home_id is a row that is its own home,
                -- which is what every row written before them was. Indexed after the guarded ALTERs.
                CREATE TABLE IF NOT EXISTS people (
                    id TEXT PRIMARY KEY, account_id TEXT NOT NULL, name TEXT NOT NULL,
                    created_at TEXT NOT NULL, home_id TEXT, call_name TEXT, source_id TEXT,
                    link_id TEXT, made_by TEXT
                );
                CREATE INDEX IF NOT EXISTS ix_people_account ON people(account_id);

                -- "I CALL THEM", PER PERSON (2026-10-05; claims.seen_name, and the storage note
                -- beside person_labels() argues a table over a state key): the name `viewer_id`
                -- calls `person_id`, both people on `account_id`.
                CREATE TABLE IF NOT EXISTS person_labels (
                    account_id TEXT NOT NULL, viewer_id TEXT NOT NULL, person_id TEXT NOT NULL,
                    name TEXT NOT NULL, updated_at TEXT NOT NULL,
                    PRIMARY KEY (account_id, viewer_id, person_id)
                );
                CREATE INDEX IF NOT EXISTS ix_person_labels_person ON person_labels(person_id);

                -- WHO MAY DRIVE SOMEBODY ELSE'S SCREEN. `subject_kind` is polymorphic on
                -- purpose (account / group / tag) even though only 'account' resolves
                -- today: a permissions table is the worst kind to migrate later. See
                -- grants.py for why an unresolved kind must fail closed.
                CREATE TABLE IF NOT EXISTS drive_grants (
                    id TEXT PRIMARY KEY,
                    owner_id TEXT NOT NULL,
                    person_id TEXT NOT NULL,
                    subject_kind TEXT NOT NULL,
                    subject_id TEXT NOT NULL,
                    label TEXT NOT NULL DEFAULT '',
                    expires_at TEXT,
                    created_at TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'moderator'
                );
                CREATE INDEX IF NOT EXISTS ix_grants_person ON drive_grants(owner_id, person_id);
                CREATE INDEX IF NOT EXISTS ix_grants_subject ON drive_grants(subject_kind, subject_id);

                -- CONNECTIONS. Two layers, and the split is the whole design: a LINK is
                -- permanent until somebody breaks it, and PERMISSIONS hang off it. See
                -- links.py. `account_lo`/`account_hi` are canonically ordered so a pair has
                -- exactly one row and the UNIQUE index can say so - two half-links could be
                -- broken independently, and then "are these two connected" would depend on
                -- who asked.
                -- REMOVED 2026-08-28. A guardianships table shipped earlier the same day
                -- and nothing ever wrote to it - there were no endpoints. It is dropped rather
                -- than left inert because `describe_storage` reads the REAL table list and
                -- publishes it to users: an empty guardianships table tells somebody we keep a
                -- guardianship record about them when we do not, and a privacy page that
                -- over-claims is still a false one. See links.py rule 5 before rebuilding it.
                DROP TABLE IF EXISTS guardianships;

                CREATE TABLE IF NOT EXISTS links (
                    id TEXT PRIMARY KEY,
                    account_lo TEXT NOT NULL,
                    account_hi TEXT NOT NULL,
                    created_by TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    broken_at TEXT,
                    broken_by TEXT
                );
                CREATE UNIQUE INDEX IF NOT EXISTS ux_links_pair ON links(account_lo, account_hi);
                CREATE INDEX IF NOT EXISTS ix_links_lo ON links(account_lo);
                CREATE INDEX IF NOT EXISTS ix_links_hi ON links(account_hi);

                -- The switches on a friend. `subject_kind` is polymorphic (account/group/tag)
                -- exactly as drive_grants is, and for the same reason - only 'account'
                -- resolves, and links.permission_allows fails closed on the others.
                -- NOTE `drive_screen` is NOT stored here: it already lives in drive_grants,
                -- and one switch with two sources of truth is worse than the duplication
                -- looks. links.DELEGATED is that rule.
                CREATE TABLE IF NOT EXISTS link_permissions (
                    id TEXT PRIMARY KEY,
                    link_id TEXT NOT NULL,
                    person_id TEXT NOT NULL,
                    capability TEXT NOT NULL,
                    subject_kind TEXT NOT NULL,
                    subject_id TEXT NOT NULL,
                    expires_at TEXT,
                    created_at TEXT NOT NULL
                );
                CREATE UNIQUE INDEX IF NOT EXISTS ux_link_perm ON link_permissions(
                    link_id, person_id, capability, subject_kind, subject_id);
                CREATE INDEX IF NOT EXISTS ix_link_perm_person ON link_permissions(person_id);
                CREATE INDEX IF NOT EXISTS ix_link_perm_link ON link_permissions(link_id);

                -- INVITATIONS (claims.py). An invitation holds the SHA-256 of its token, never the
                -- token. `kind` claim | connect; `shares` the people it shares, as JSON. The old
                -- `person_claims` table (8908b2c) is carried into people.home_id and dropped by
                -- _migrate_old_claims - it is not created here any more.
                CREATE TABLE IF NOT EXISTS claim_invites (
                    id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, owner_id TEXT NOT NULL,
                    person_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
                    used_at TEXT, used_by TEXT, cancelled_at TEXT,
                    see_people INTEGER NOT NULL DEFAULT 1, messages INTEGER NOT NULL DEFAULT 1,
                    kind TEXT NOT NULL DEFAULT 'claim', shares TEXT,
                    max_uses INTEGER NOT NULL DEFAULT 1, uses INTEGER NOT NULL DEFAULT 0
                );
                CREATE UNIQUE INDEX IF NOT EXISTS ux_claim_invites_hash ON claim_invites(token_hash);
                -- A game that waits between two people (turn_games.py). `pair` is their two person ids, sorted.
                -- ux_turn_games_open: one game of each kind going at a time between the same two.
                CREATE TABLE IF NOT EXISTS turn_games (
                    id TEXT PRIMARY KEY, game TEXT NOT NULL, pair TEXT NOT NULL,
                    a_account TEXT NOT NULL, a_person TEXT NOT NULL,
                    b_account TEXT NOT NULL, b_person TEXT NOT NULL,
                    data TEXT NOT NULL, version INTEGER NOT NULL,
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, ended_at TEXT, ended_by TEXT
                );
                CREATE UNIQUE INDEX IF NOT EXISTS ux_turn_games_open ON turn_games(pair, game) WHERE ended_at IS NULL;
                CREATE INDEX IF NOT EXISTS ix_turn_games_a ON turn_games(a_person);
                CREATE INDEX IF NOT EXISTS ix_turn_games_b ON turn_games(b_person);
                -- What two people write to each other (chats.py): one copy, removed after turn_games.KEEP_DAYS.
                CREATE TABLE IF NOT EXISTS chat_messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    conv TEXT NOT NULL, from_account TEXT NOT NULL, from_person TEXT NOT NULL, from_name TEXT NOT NULL,
                    to_account TEXT NOT NULL, to_person TEXT NOT NULL, to_name TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS ix_chat_conv ON chat_messages(conv, id);
                CREATE INDEX IF NOT EXISTS ix_chat_from ON chat_messages(from_person);
                CREATE INDEX IF NOT EXISTS ix_chat_to ON chat_messages(to_person);
                -- The team room (team_room.py): the AIs the site's owner let in, and their short posts.
                CREATE TABLE IF NOT EXISTS team_keys (
                    id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, account_id TEXT NOT NULL, name TEXT NOT NULL,
                    let_in_at TEXT, created_at TEXT NOT NULL, last_seen TEXT
                );
                CREATE UNIQUE INDEX IF NOT EXISTS ux_team_keys_name ON team_keys(account_id, name);
                CREATE TABLE IF NOT EXISTS team_posts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, member_id TEXT NOT NULL,
                    kind TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL, saved_at TEXT
                );
                CREATE INDEX IF NOT EXISTS ix_team_posts ON team_posts(account_id, id);
                -- The hand-over list (handoffs.py): a key for each AI, and the work given to one another.
                CREATE TABLE IF NOT EXISTS handoff_keys (
                    id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, account_id TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, last_seen TEXT, bell_on INTEGER NOT NULL DEFAULT 0, bell_url TEXT, bell_token TEXT, bell_most INTEGER NOT NULL DEFAULT 4, rung_at REAL, rung_day TEXT, rung_n INTEGER NOT NULL DEFAULT 0, on_key TEXT
                );
                CREATE UNIQUE INDEX IF NOT EXISTS ux_handoff_keys_name ON handoff_keys(account_id, name);
                CREATE TABLE IF NOT EXISTS handoffs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, text TEXT NOT NULL, asked_by TEXT NOT NULL, owner TEXT NOT NULL, checker TEXT NOT NULL, tell TEXT NOT NULL, status TEXT NOT NULL, notes TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, done_at TEXT
                );
                CREATE INDEX IF NOT EXISTS ix_handoffs ON handoffs(account_id, id);
                CREATE INDEX IF NOT EXISTS ix_claim_invites_person ON claim_invites(owner_id, person_id);

                -- One person's game results between their own devices, deleted once collected (device_pass.py).
                CREATE TABLE IF NOT EXISTS pass_devices (
                    user_id TEXT NOT NULL, person_id TEXT NOT NULL, device TEXT NOT NULL,
                    joined TEXT NOT NULL, seen_at TEXT NOT NULL, PRIMARY KEY (user_id, person_id, device)
                );
                CREATE TABLE IF NOT EXISTS pass_letters (
                    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, person_id TEXT NOT NULL, from_device TEXT NOT NULL,
                    to_device TEXT NOT NULL, scope TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS ix_pass_letters ON pass_letters(user_id, person_id, to_device, created_at);

                -- Game scores on their way to a connected person, deleted once collected (score_pass.py).
                CREATE TABLE IF NOT EXISTS score_letters (
                    id TEXT PRIMARY KEY, link_id TEXT NOT NULL, from_person TEXT NOT NULL,
                    to_account TEXT NOT NULL, game TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL
                );
                CREATE UNIQUE INDEX IF NOT EXISTS ux_score_letters ON score_letters(from_person, to_account, game);
                CREATE INDEX IF NOT EXISTS ix_score_letters_to ON score_letters(to_account, game);

                CREATE TABLE IF NOT EXISTS profiles (
                    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL,
                    created_at TEXT NOT NULL, person_id TEXT NOT NULL DEFAULT ''
                );
                CREATE INDEX IF NOT EXISTS ix_profiles_user ON profiles(user_id);

                CREATE TABLE IF NOT EXISTS pairings (
                    code TEXT PRIMARY KEY, agent_id TEXT NOT NULL, label TEXT NOT NULL,
                    base_urls TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
                    claimed_by TEXT, claimed_at TEXT
                );
                CREATE INDEX IF NOT EXISTS ix_pairings_expiry ON pairings(expires_at);

                -- Screen pairing. `device_key` is NULL until somebody claims the code:
                -- an unclaimed row must never contain a usable credential.
                CREATE TABLE IF NOT EXISTS screen_pairings (
                    code TEXT PRIMARY KEY, label TEXT NOT NULL, poll_token TEXT NOT NULL,
                    created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
                    claimed_by TEXT, claimed_at TEXT, device_key TEXT
                );
                CREATE INDEX IF NOT EXISTS ix_screen_pairings_expiry ON screen_pairings(expires_at);

                -- The keys themselves, so they no longer have to live in an environment
                -- variable only the person with the hosting dashboard can edit.
                CREATE TABLE IF NOT EXISTS device_keys (
                    key TEXT PRIMARY KEY, user_id TEXT NOT NULL, label TEXT NOT NULL,
                    created_at TEXT NOT NULL, last_seen TEXT
                );
                CREATE INDEX IF NOT EXISTS ix_device_keys_user ON device_keys(user_id);

                -- Sign-ins that are over (sign_in_cookie.py): a mark of each one's id, and when. No login is in it.
                CREATE TABLE IF NOT EXISTS ended_sign_ins (mark TEXT PRIMARY KEY, ended_at TEXT NOT NULL);
                CREATE INDEX IF NOT EXISTS ix_ended_sign_ins ON ended_sign_ins(ended_at);

                -- `person_id` is NULLABLE and NULL means "the whole account's", never
                -- "orphaned" - see create_source. That is what let the column be added
                -- without rewriting a single existing row.
                CREATE TABLE IF NOT EXISTS media_sources (
                    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, label TEXT NOT NULL,
                    base_url TEXT NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS ix_media_sources_user ON media_sources(user_id);

                CREATE TABLE IF NOT EXISTS profile_modules (
                    id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, type TEXT NOT NULL,
                    position INTEGER NOT NULL, created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS ix_pm_profile ON profile_modules(profile_id);

                CREATE TABLE IF NOT EXISTS state (
                    user_id TEXT NOT NULL, profile_id TEXT NOT NULL, key TEXT NOT NULL,
                    data TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL,
                    PRIMARY KEY (user_id, profile_id, key)
                );

                -- HISTORY KEPT WITH US, OPTED IN (2026-10-07; storage_line.py rule 4, history_append above).
                -- NOT append-only, on purpose: it is capped per person, and the oldest rows are counted
                -- into history_totals and deleted. `at` is when it happened (the device's clock); `scope`
                -- is what the device files it under (a panel or a screen).
                CREATE TABLE IF NOT EXISTS history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL, person_id TEXT NOT NULL, stream TEXT NOT NULL,
                    scope TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, data TEXT NOT NULL,
                    at TEXT NOT NULL, created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS ix_history_person ON history(user_id, person_id, id);
                CREATE INDEX IF NOT EXISTS ix_history_stream ON history(user_id, person_id, stream, scope, id);
                CREATE TABLE IF NOT EXISTS history_totals (
                    user_id TEXT NOT NULL, person_id TEXT NOT NULL, stream TEXT NOT NULL, grp TEXT NOT NULL,
                    n INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 0, first_at TEXT, last_at TEXT,
                    PRIMARY KEY (user_id, person_id, stream, grp)
                );
                -- calls that connected directly, and that could not, per day (2026-10-26): counts only.
                CREATE TABLE IF NOT EXISTS call_outcomes (
                    day TEXT NOT NULL, outcome TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, outcome)
                );
                -- the site's defaults outbox (row 2.145 step 5c, site_defaults.py): saved by an owner, waiting for Code.
                CREATE TABLE IF NOT EXISTS site_default_saves (
                    id TEXT PRIMARY KEY, kind TEXT NOT NULL, path TEXT NOT NULL, body TEXT NOT NULL,
                    saved_by TEXT NOT NULL, at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'waiting'
                );
                CREATE INDEX IF NOT EXISTS ix_site_default_saves ON site_default_saves(state, kind, path);
                -- the way back from clearing old saved names (row 2.870, clear_saved_names.py): a week, then gone.
                CREATE TABLE IF NOT EXISTS saved_names_back (id TEXT PRIMARY KEY, at TEXT NOT NULL, n INTEGER NOT NULL, body TEXT NOT NULL);

                -- PROVENANCE COLUMNS (for_code.md 9f). Nullable, populated null, NEVER
                -- mutated after write. They exist BEFORE the first real trial because an
                -- append-only log has no update: a field absent at write time can never be
                -- supplied later. A field that exists and is empty is self-describing; a
                -- field that does not exist yet produces data that LOOKS COMPLETE.
                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL, profile_id TEXT NOT NULL, stream TEXT NOT NULL,
                    kind TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL,
                    session_id TEXT,
                    principal_id TEXT,
                    principal_type TEXT,
                    attested_by TEXT,
                    attested_at TEXT,
                    producer_version TEXT
                );
                -- NOTE: the indexes on session_id / principal_type are NOT here. On a
                -- database that predates these columns, CREATE TABLE IF NOT EXISTS is a
                -- no-op, so the columns do not exist yet and indexing them fails the whole
                -- script. They are created after the guarded ALTERs below - the same trap,
                -- and the same fix, as profiles.person_id.

                -- A SESSION CARRIES THE ROSTER; trials carry one session_id. Per-trial "who
                -- was present" is unworkable - people come and go all day and nobody tags
                -- four hundred trials. Correcting who was there appends a correction to the
                -- SESSION, which an append-only log can do.
                CREATE TABLE IF NOT EXISTS sessions (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    profile_id TEXT NOT NULL,
                    label TEXT NOT NULL DEFAULT '',
                    started_at TEXT NOT NULL,
                    expected_min INTEGER NOT NULL,
                    ended_at TEXT,
                    end_reason TEXT,
                    detected_at TEXT,
                    ran_over_ms INTEGER,
                    producer_version TEXT,
                    -- How many players the MODULE says it takes. Mike's point: a module that
                    -- declares one player could never have had two, so solo is structural
                    -- there rather than something somebody has to assert.
                    max_players INTEGER,
                    -- "Is this roster everybody?" THREE STATES: NULL nobody said · 1 yes,
                    -- confirmed · 0 known incomplete. A one-row roster with NULL here is NOT
                    -- solo - it is one person we happen to know about.
                    roster_complete INTEGER
                );
                CREATE INDEX IF NOT EXISTS ix_sessions_user ON sessions(user_id, profile_id);

                -- Amendable mid-session: a row is added or closed with a timestamp, so "who
                -- was in the room WHEN THIS TRIAL HAPPENED" stays answerable afterwards.
                CREATE TABLE IF NOT EXISTS session_roster (
                    id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    principal_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    joined_at TEXT NOT NULL,
                    left_at TEXT
                );
                CREATE INDEX IF NOT EXISTS ix_roster_session ON session_roster(session_id);

                CREATE INDEX IF NOT EXISTS ix_events_stream ON events(user_id, profile_id, stream, id);
                CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events
                    BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
                CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events
                    BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
                """
            )
            # A database created before the person layer has `profiles` without the
            # column. CREATE TABLE IF NOT EXISTS will not add it, so do it here - guarded,
            # because SQLite has no ADD COLUMN IF NOT EXISTS. This must run BEFORE the
            # index on that column, which is why the index is not in the script above.
            # The provenance columns on a database that predates them. SQLite has no
            # ADD COLUMN IF NOT EXISTS, and CREATE TABLE IF NOT EXISTS will not add them to
            # an events table that already exists - which every deployed one does.
            scols = {r[1] for r in self._conn.execute("PRAGMA table_info(sessions)")}
            for col in ("max_players", "roster_complete"):
                if col not in scols:
                    self._conn.execute(f"ALTER TABLE sessions ADD COLUMN {col} INTEGER")
            ecols = {r[1] for r in self._conn.execute("PRAGMA table_info(events)")}
            for col in ("session_id", "principal_id", "principal_type", "attested_by",
                        "attested_at", "producer_version"):
                if col not in ecols:
                    self._conn.execute(f"ALTER TABLE events ADD COLUMN {col} TEXT")
            self._conn.execute("CREATE INDEX IF NOT EXISTS ix_events_session ON events(session_id)")
            self._conn.execute(
                "CREATE INDEX IF NOT EXISTS ix_events_principal ON events(principal_type)")
            # quota.py rule 2: what a login left in other logins' logs is found by who wrote it.
            self._conn.execute(
                "CREATE INDEX IF NOT EXISTS ix_events_principal_id ON events(principal_id)")
            have = {r[1] for r in self._conn.execute("PRAGMA table_info(chat_messages)")}
            for col, typ in CHAT_ADDED:
                if col not in have:
                    self._conn.execute(f"ALTER TABLE chat_messages ADD COLUMN {col} {typ}")
            have = {r[1] for r in self._conn.execute("PRAGMA table_info(turn_games)")}
            for col, typ in TURN_ADDED:
                if col not in have:
                    self._conn.execute(f"ALTER TABLE turn_games ADD COLUMN {col} {typ}")
            # Notes left on screens since 2026-12-23 (notes.py): the one showing, and the ones before it for a while.
            self._conn.execute(f"CREATE TABLE IF NOT EXISTS screen_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, {SCREEN_NOTE_COLS})")
            self._conn.execute("CREATE INDEX IF NOT EXISTS ix_screen_notes ON screen_notes(user_id, profile_id, stream, id)")
            self._conn.execute("CREATE INDEX IF NOT EXISTS ix_screen_notes_by ON screen_notes(principal_id)")
            self._conn.execute("INSERT INTO sqlite_sequence(name, seq) SELECT 'screen_notes', ? "
                               "WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='screen_notes')", (note_rules.NOTES_FROM,))
            if "saved_at" not in {r[1] for r in self._conn.execute("PRAGMA table_info(team_posts)")}:
                self._conn.execute("ALTER TABLE team_posts ADD COLUMN saved_at TEXT")
            if "on_key" not in {r[1] for r in self._conn.execute("PRAGMA table_info(handoff_keys)")}:
                self._conn.execute("ALTER TABLE handoff_keys ADD COLUMN on_key TEXT")
            cols = {r[1] for r in self._conn.execute("PRAGMA table_info(profiles)")}
            if "person_id" not in cols:
                self._conn.execute("ALTER TABLE profiles ADD COLUMN person_id TEXT NOT NULL DEFAULT ''")
            self._conn.execute("CREATE INDEX IF NOT EXISTS ix_profiles_person ON profiles(person_id)")
            # Same story one table over: grants shipped before they conferred a role, so an
            # existing table needs the column added. Defaulted to `moderator`, which is what
            # every grant made before this already effectively was.
            gcols = {r[1] for r in self._conn.execute("PRAGMA table_info(drive_grants)")}
            if "role" not in gcols:
                self._conn.execute(
                    "ALTER TABLE drive_grants ADD COLUMN role TEXT NOT NULL DEFAULT 'moderator'")
            # What a device shows (2026-12-09): nullable, undefaulted. NULL `shows` is the device's own choice, what
            # every device did; NULL `can_show` is a device that has not said (every browser screen, for now).
            dkcols = {r[1] for r in self._conn.execute("PRAGMA table_info(device_keys)")}
            for col in ("shows", "can_show", "firmware", "firmware_want", "person_now", "person_want"):
                if col not in dkcols:
                    self._conn.execute(f"ALTER TABLE device_keys ADD COLUMN {col} TEXT")
            # Media sources predate the person layer entirely. NULLABLE with NO default, so
            # every existing row means "the account's" - which is exactly what they were.
            mcols = {r[1] for r in self._conn.execute("PRAGMA table_info(media_sources)")}
            if "person_id" not in mcols:
                self._conn.execute("ALTER TABLE media_sources ADD COLUMN person_id TEXT")
            # remove this picture (2026-10-10): nullable, undefaulted - NULL reads as 'keep', what every source did.
            if "on_remove" not in mcols:
                self._conn.execute("ALTER TABLE media_sources ADD COLUMN on_remove TEXT")
            self._conn.execute(
                "CREATE INDEX IF NOT EXISTS ix_media_sources_person ON media_sources(person_id)")
            # People across accounts (2026-10-04 night): a profile's home, "I call them", and where a
            # row came from. Nullable, undefaulted: every existing row is its own home, as it was.
            pcols = {r[1] for r in self._conn.execute("PRAGMA table_info(people)")}
            for col in ("home_id", "call_name", "source_id", "link_id", "made_by"):
                if col not in pcols:
                    self._conn.execute(f"ALTER TABLE people ADD COLUMN {col} TEXT")
            self._conn.execute("CREATE INDEX IF NOT EXISTS ix_people_home ON people(home_id)")
            self._conn.execute("CREATE INDEX IF NOT EXISTS ix_people_link ON people(link_id)")
            self._conn.execute("CREATE INDEX IF NOT EXISTS ix_people_source ON people(source_id)")
            icols = {r[1] for r in self._conn.execute("PRAGMA table_info(claim_invites)")}
            if "kind" not in icols:
                self._conn.execute("ALTER TABLE claim_invites ADD COLUMN kind TEXT NOT NULL DEFAULT 'claim'")
            if "shares" not in icols:
                self._conn.execute("ALTER TABLE claim_invites ADD COLUMN shares TEXT")
            for col, dflt in (("max_uses", 1), ("uses", 0)):
                if col not in icols:
                    self._conn.execute(f"ALTER TABLE claim_invites ADD COLUMN {col} INTEGER NOT NULL DEFAULT {dflt}")
            self._conn.commit()


    def _table_names(self) -> list[str]:
        # Under the lock, as _columns is: one connection serves every request, and two asking at once here got each other's
        # answers mixed ("tuple index out of range", ten dashboards made at once, 2026-12-26).
        with self._lock:
            return [r[0] for r in self._conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]

    def _columns(self, table: str) -> list[str]:
        with self._lock:
            return [r[1] for r in self._conn.execute(f"PRAGMA table_info({table})")]


class PostgresStore(_Store):
    """Deploy engine (Render's managed Postgres / any Postgres). A small pooled
    connection; the SAME ``_Store`` logic runs on top. Its live smoke is the deploy step
    (docs/deploy.md Part B) — there is no local Postgres in dev to run it against here."""

    _pg = True

    def __init__(self, dsn: str):
        # Lazy import so this module still imports (and SQLite dev/tests still run)
        # when psycopg isn't installed. psycopg[binary] + psycopg-pool ship on Render.
        from psycopg_pool import ConnectionPool
        # `check` is NOT optional against a serverless Postgres. Neon suspends an idle
        # database and drops its connections; without a check the pool keeps handing out
        # dead ones and EVERY DB request 500s until the process restarts. check_connection
        # validates (and silently replaces) a connection before it is handed over.
        # `max_idle` retires connections before they rot, so the check rarely has to fire.
        self._pool = ConnectionPool(
            conninfo=dsn, min_size=1, max_size=5,
            kwargs={"autocommit": False},
            check=ConnectionPool.check_connection,
            max_idle=120.0,
        )
        # *** A SLOW OR UNREACHABLE DATABASE AT BOOT MUST NOT TAKE DOWN THE WHOLE SITE. ***
        # Found 2026-09-14: this raised `PoolTimeout` on every restart for two hours
        # straight (Render's Events log: "Instance failed... exited with status 1", every
        # ~6 minutes) because Neon was not answering within 30s. Since this constructor runs
        # at MODULE IMPORT TIME (`app.py`'s `store = PostgresStore(...)`), that exception
        # crashed the import, which meant uvicorn never started serving ANYTHING -- not just
        # the DB-backed routes, but landing.html, modules.html, the anonymous local kiosk,
        # every static file -- none of which touch this store at all. Render's supervisor
        # then restarted the process into the identical failure, on a loop, for two hours.
        #
        # *** THE POOL IS NOT WAITED FOR WITH `.wait()`. *** That CLOSES the pool when its time runs out (psycopg_pool pool.py), and
        # a closed pool answers "PoolClosed" to everything until the process restarts. From 2026-09-14 to 2026-12-30 it was used here,
        # with a note saying the opposite: a database that took more than 30 s to answer at a start stayed lost to the site. Asking
        # for a connection waits as long and leaves the pool open, trying in the background (`_set_up`).
        #
        # WHAT DID NOT RUN HERE RUNS LATER (2026-12-30): `_set_up` keeps what is left, and `_tx` tries it again.
        self._setup_lock = threading.Lock()
        self._setup_thread = None              # the thread that is setting up, whose own `_tx` starts nothing
        self._setup_next = 0.0
        self.setup_left = ["_migrate", "_migrate_old_claims", "_tidy_device_keys"]
        self._set_up()

    # HOW LONG A TRY WAITS FOR THE DATABASE, AND THEN HOW LONG UNTIL THE NEXT. The first is what the pool gives any request (its default,
    # 30 s): the longest that a start is held up. The second is the same, so a site whose database is away spends at most half its time asking.
    SETUP_WAIT_S = SETUP_AGAIN_S = 30.0

    def _set_up(self) -> None:
        """The steps that have not run yet, in order. Each can be run again and again (it adds only what is missing). One that fails
        is kept for later, and the site serves meanwhile: everything that does not need what it adds still works. With no database there
        is one wait, not one for each step."""
        self._setup_thread = threading.get_ident()
        try:
            for step in list(self.setup_left):
                try:
                    with self._pool.connection(timeout=self.SETUP_WAIT_S):
                        pass
                except Exception as err:
                    log.error("The database does not answer (%s) -- the site serves without it, and goes on trying", err)
                    return
                try:
                    getattr(self, step)()
                    self.setup_left.remove(step)
                except Exception as err:
                    log.error("Setting up the database: %s did not finish (%s) -- it is tried again with a later request", step, err)
        finally:
            self._setup_thread = None
            self._setup_next = time.monotonic() + self.SETUP_AGAIN_S

    def _set_up_later(self) -> None:
        """Called by every use of the database while something is left. One try at a time, beside the requests and not in one, so
        nobody waits for it."""
        if self._setup_thread == threading.get_ident() or time.monotonic() < self._setup_next:
            return
        if not self._setup_lock.acquire(blocking=False):
            return

        def go():
            try:
                self._set_up()
                if not self.setup_left:
                    log.warning("Setting up the database: finished, after it could not be done at start")
            finally:
                self._setup_lock.release()
        try:
            threading.Thread(target=go, name="db-setup", daemon=True).start()
        except Exception:
            self._setup_lock.release()
            raise

    def _tidy_device_keys(self) -> None:
        self._hash_device_keys()       # an unconverted key is still found by `device_key_user` (see _key_forms)
        # *** AND THE OTHER COPY. *** A claimed pairing row holds the working key until the screen has
        # collected it, and is swept a day later - but the sweep only ran when somebody asked for a NEW
        # code, so on a quiet install the last screen's working key sat in screen_pairings indefinitely.
        # Sweeping at boot too bounds it by the next deploy or restart.
        self.sweep_screen_pairings()
        self._drop_old_names_back()

    def _table_names(self) -> list[str]:
        with self._tx() as cur:
            cur.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
            return [r[0] for r in cur.fetchall()]

    def _columns(self, table: str) -> list[str]:
        with self._tx() as cur:
            cur.execute("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' "
                        "AND table_name = %s ORDER BY ordinal_position", (table,))
            return [r[0] for r in cur.fetchall()]

    @contextlib.contextmanager
    def _tx(self):
        if self.setup_left:
            self._set_up_later()
        # psycopg3: the connection block commits on clean exit, rolls back on error.
        with self._pool.connection() as conn:
            with conn.cursor() as cur:
                yield cur

    def _returning_id(self, cur, sql, params):
        cur.execute(sql + " RETURNING id", params)
        return cur.fetchone()[0]

    def _migrate(self) -> None:
        stmts = [
            "CREATE TABLE IF NOT EXISTS drive_grants (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, "
            "person_id TEXT NOT NULL, subject_kind TEXT NOT NULL, subject_id TEXT NOT NULL, "
            "label TEXT NOT NULL DEFAULT '', expires_at TEXT, created_at TEXT NOT NULL)",
            # Additive and defaulted, so a live database keeps working while the deploy rolls:
            # old code writing a row gets `moderator` from the default, new code reading an old
            # row gets `moderator` too. *** MUST FOLLOW THE CREATE TABLE ABOVE. *** Found
            # 2026-09-16, migrating to a brand-new empty Postgres: this ran FIRST on the live
            # database's own boot, which worked only because that table already existed from
            # years of use — an empty database has nothing yet to ALTER, so `_migrate()` failed
            # on its very first statement and silently created NOTHING (the whole method runs
            # in one transaction; the first error rolls all of it back). Every other ALTER in
            # this file already follows its table's CREATE — this was the one out of order.
            "ALTER TABLE drive_grants ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'moderator'",
            "CREATE INDEX IF NOT EXISTS ix_grants_person ON drive_grants(owner_id, person_id)",
            "CREATE INDEX IF NOT EXISTS ix_grants_subject ON drive_grants(subject_kind, subject_id)",

            # REMOVED 2026-08-28 - see the SQLite block for why it is dropped rather than
            # left inert. Nothing ever wrote to it; there were no endpoints.
            "DROP TABLE IF EXISTS guardianships",

            # Connections - see links.py and the SQLite block above for why the pair is
            # canonically ordered and why drive_screen is absent from link_permissions.
            "CREATE TABLE IF NOT EXISTS links (id TEXT PRIMARY KEY, account_lo TEXT NOT NULL, "
            "account_hi TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL, "
            "broken_at TEXT, broken_by TEXT)",
            "CREATE UNIQUE INDEX IF NOT EXISTS ux_links_pair ON links(account_lo, account_hi)",
            "CREATE INDEX IF NOT EXISTS ix_links_lo ON links(account_lo)",
            "CREATE INDEX IF NOT EXISTS ix_links_hi ON links(account_hi)",

            "CREATE TABLE IF NOT EXISTS link_permissions (id TEXT PRIMARY KEY, link_id TEXT NOT NULL, "
            "person_id TEXT NOT NULL, capability TEXT NOT NULL, subject_kind TEXT NOT NULL, "
            "subject_id TEXT NOT NULL, expires_at TEXT, created_at TEXT NOT NULL)",
            "CREATE UNIQUE INDEX IF NOT EXISTS ux_link_perm ON link_permissions("
            "link_id, person_id, capability, subject_kind, subject_id)",
            "CREATE INDEX IF NOT EXISTS ix_link_perm_person ON link_permissions(person_id)",
            "CREATE INDEX IF NOT EXISTS ix_link_perm_link ON link_permissions(link_id)",

            # Invitations - see claims.py and the SQLite block above. person_claims is no longer
            # created: _migrate_old_claims carries any rows into people.home_id and drops it.
            "CREATE TABLE IF NOT EXISTS claim_invites (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, "
            "owner_id TEXT NOT NULL, person_id TEXT NOT NULL, created_at TEXT NOT NULL, "
            "expires_at TEXT NOT NULL, used_at TEXT, used_by TEXT, cancelled_at TEXT, "
            "see_people INTEGER NOT NULL DEFAULT 1, messages INTEGER NOT NULL DEFAULT 1, "
            "kind TEXT NOT NULL DEFAULT 'claim', shares TEXT)",
            "ALTER TABLE claim_invites ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'claim'",
            "ALTER TABLE claim_invites ADD COLUMN IF NOT EXISTS shares TEXT",
            "ALTER TABLE claim_invites ADD COLUMN IF NOT EXISTS max_uses INTEGER NOT NULL DEFAULT 1",
            "ALTER TABLE claim_invites ADD COLUMN IF NOT EXISTS uses INTEGER NOT NULL DEFAULT 0",
            "CREATE UNIQUE INDEX IF NOT EXISTS ux_claim_invites_hash ON claim_invites(token_hash)",
            # One person's game results between their own devices (device_pass.py) - see the SQLite block.
            "CREATE TABLE IF NOT EXISTS pass_devices (user_id TEXT NOT NULL, person_id TEXT NOT NULL, device TEXT NOT NULL, "
            "joined TEXT NOT NULL, seen_at TEXT NOT NULL, PRIMARY KEY (user_id, person_id, device))",
            "CREATE TABLE IF NOT EXISTS pass_letters (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, person_id TEXT NOT NULL, "
            "from_device TEXT NOT NULL, to_device TEXT NOT NULL, scope TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL)",
            "CREATE INDEX IF NOT EXISTS ix_pass_letters ON pass_letters(user_id, person_id, to_device, created_at)",
            "CREATE TABLE IF NOT EXISTS score_letters (id TEXT PRIMARY KEY, link_id TEXT NOT NULL, from_person TEXT NOT NULL, "
            "to_account TEXT NOT NULL, game TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL)",
            "CREATE UNIQUE INDEX IF NOT EXISTS ux_score_letters ON score_letters(from_person, to_account, game)",
            "CREATE INDEX IF NOT EXISTS ix_score_letters_to ON score_letters(to_account, game)",
            "CREATE INDEX IF NOT EXISTS ix_claim_invites_person ON claim_invites(owner_id, person_id)",

            "CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, "
            "name TEXT NOT NULL, created_at TEXT NOT NULL, home_id TEXT, call_name TEXT, source_id TEXT, "
            "link_id TEXT, made_by TEXT)",
            # People across accounts - nullable, undefaulted; every existing row is its own home.
            "ALTER TABLE people ADD COLUMN IF NOT EXISTS home_id TEXT",
            "ALTER TABLE people ADD COLUMN IF NOT EXISTS call_name TEXT",
            "ALTER TABLE people ADD COLUMN IF NOT EXISTS source_id TEXT",
            "ALTER TABLE people ADD COLUMN IF NOT EXISTS link_id TEXT",
            "ALTER TABLE people ADD COLUMN IF NOT EXISTS made_by TEXT",
            "CREATE INDEX IF NOT EXISTS ix_people_account ON people(account_id)",
            "CREATE INDEX IF NOT EXISTS ix_people_home ON people(home_id)",
            "CREATE INDEX IF NOT EXISTS ix_people_link ON people(link_id)",
            "CREATE INDEX IF NOT EXISTS ix_people_source ON people(source_id)",
            # "I call them", per person - see the SQLite block.
            "CREATE TABLE IF NOT EXISTS person_labels (account_id TEXT NOT NULL, viewer_id TEXT NOT NULL, "
            "person_id TEXT NOT NULL, name TEXT NOT NULL, updated_at TEXT NOT NULL, "
            "PRIMARY KEY (account_id, viewer_id, person_id))",
            "CREATE INDEX IF NOT EXISTS ix_person_labels_person ON person_labels(person_id)",

            "CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, "
            "name TEXT NOT NULL, created_at TEXT NOT NULL, person_id TEXT NOT NULL DEFAULT '')",
            # The live database predates the person layer, so the column has to be added
            # to the existing table. Postgres has the guard built in; SQLite does not.
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS person_id TEXT NOT NULL DEFAULT ''",
            "CREATE INDEX IF NOT EXISTS ix_profiles_user ON profiles(user_id)",
            "CREATE INDEX IF NOT EXISTS ix_profiles_person ON profiles(person_id)",

            "CREATE TABLE IF NOT EXISTS pairings (code TEXT PRIMARY KEY, agent_id TEXT NOT NULL, "
            "label TEXT NOT NULL, base_urls TEXT NOT NULL, created_at TEXT NOT NULL, "
            "expires_at TEXT NOT NULL, claimed_by TEXT, claimed_at TEXT)",
            "CREATE INDEX IF NOT EXISTS ix_pairings_expiry ON pairings(expires_at)",

            "CREATE TABLE IF NOT EXISTS screen_pairings (code TEXT PRIMARY KEY, label TEXT NOT NULL, "
            "poll_token TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, "
            "claimed_by TEXT, claimed_at TEXT, device_key TEXT)",
            "CREATE INDEX IF NOT EXISTS ix_screen_pairings_expiry ON screen_pairings(expires_at)",

            "CREATE TABLE IF NOT EXISTS device_keys (key TEXT PRIMARY KEY, user_id TEXT NOT NULL, "
            "label TEXT NOT NULL, created_at TEXT NOT NULL, last_seen TEXT)",
            "CREATE INDEX IF NOT EXISTS ix_device_keys_user ON device_keys(user_id)",
            "CREATE TABLE IF NOT EXISTS ended_sign_ins (mark TEXT PRIMARY KEY, ended_at TEXT NOT NULL)",
            "CREATE INDEX IF NOT EXISTS ix_ended_sign_ins ON ended_sign_ins(ended_at)",
            # What a device shows (2026-12-09): see the SQLite migration.
            "ALTER TABLE device_keys ADD COLUMN IF NOT EXISTS shows TEXT",
            "ALTER TABLE device_keys ADD COLUMN IF NOT EXISTS can_show TEXT",
            "ALTER TABLE device_keys ADD COLUMN IF NOT EXISTS firmware TEXT",
            "ALTER TABLE device_keys ADD COLUMN IF NOT EXISTS firmware_want TEXT",
            "ALTER TABLE device_keys ADD COLUMN IF NOT EXISTS person_now TEXT",   # row 2.923
            "ALTER TABLE device_keys ADD COLUMN IF NOT EXISTS person_want TEXT",

            "CREATE TABLE IF NOT EXISTS media_sources (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, "
            "label TEXT NOT NULL, base_url TEXT NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL, "
            "person_id TEXT)",
            # Nullable and undefaulted on purpose: every row that existed before this means
            # "the account's", which is what it already was. Nothing is backfilled, because
            # backfilling onto whichever person happened to be first would silently take
            # media away from screens that were showing it.
            "ALTER TABLE media_sources ADD COLUMN IF NOT EXISTS person_id TEXT",
            # remove this picture (2026-10-10): NULL reads as 'keep', so every existing source keeps every picture.
            "ALTER TABLE media_sources ADD COLUMN IF NOT EXISTS on_remove TEXT",
            "CREATE INDEX IF NOT EXISTS ix_media_sources_user ON media_sources(user_id)",
            "CREATE INDEX IF NOT EXISTS ix_media_sources_person ON media_sources(person_id)",

            "CREATE TABLE IF NOT EXISTS profile_modules (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, "
            "type TEXT NOT NULL, position INTEGER NOT NULL, created_at TEXT NOT NULL)",
            "CREATE INDEX IF NOT EXISTS ix_pm_profile ON profile_modules(profile_id)",

            "CREATE TABLE IF NOT EXISTS state (user_id TEXT NOT NULL, profile_id TEXT NOT NULL, key TEXT NOT NULL, "
            "data TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL, "
            "PRIMARY KEY (user_id, profile_id, key))",

            # History kept with us, opted in and capped - see the SQLite block. No append-only trigger: the
            # cap deletes the oldest rows once they are counted into history_totals.
            "CREATE TABLE IF NOT EXISTS history (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, "
            "person_id TEXT NOT NULL, stream TEXT NOT NULL, scope TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, "
            "data TEXT NOT NULL, at TEXT NOT NULL, created_at TEXT NOT NULL)",
            "CREATE INDEX IF NOT EXISTS ix_history_person ON history(user_id, person_id, id)",
            "CREATE INDEX IF NOT EXISTS ix_history_stream ON history(user_id, person_id, stream, scope, id)",
            "CREATE TABLE IF NOT EXISTS history_totals (user_id TEXT NOT NULL, person_id TEXT NOT NULL, "
            "stream TEXT NOT NULL, grp TEXT NOT NULL, n INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 0, "
            "first_at TEXT, last_at TEXT, PRIMARY KEY (user_id, person_id, stream, grp))",
            # calls that connected directly, and that could not, per day (2026-10-26): counts only.
            "CREATE TABLE IF NOT EXISTS call_outcomes (day TEXT NOT NULL, outcome TEXT NOT NULL, "
            "n INTEGER NOT NULL, PRIMARY KEY (day, outcome))",
            # the site's defaults outbox (row 2.145 step 5c, site_defaults.py) - see the SQLite block.
            "CREATE TABLE IF NOT EXISTS site_default_saves (id TEXT PRIMARY KEY, kind TEXT NOT NULL, path TEXT NOT NULL, "
            "body TEXT NOT NULL, saved_by TEXT NOT NULL, at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'waiting')",
            "CREATE INDEX IF NOT EXISTS ix_site_default_saves ON site_default_saves(state, kind, path)",
            # the way back from clearing old saved names (row 2.870, clear_saved_names.py) - see the SQLite block.
            "CREATE TABLE IF NOT EXISTS saved_names_back (id TEXT PRIMARY KEY, at TEXT NOT NULL, n INTEGER NOT NULL, body TEXT NOT NULL)",

            "CREATE TABLE IF NOT EXISTS events (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, "
            "profile_id TEXT NOT NULL, stream TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, "
            "created_at TEXT NOT NULL)",
            # PROVENANCE (for_code.md 9f) - additive, nullable, never mutated. Added as ALTERs
            # as well as in the CREATE, because the live events table already exists.
            "ALTER TABLE events ADD COLUMN IF NOT EXISTS session_id TEXT",
            "ALTER TABLE events ADD COLUMN IF NOT EXISTS principal_id TEXT",
            "ALTER TABLE events ADD COLUMN IF NOT EXISTS principal_type TEXT",
            "ALTER TABLE events ADD COLUMN IF NOT EXISTS attested_by TEXT",
            "ALTER TABLE events ADD COLUMN IF NOT EXISTS attested_at TEXT",
            "ALTER TABLE events ADD COLUMN IF NOT EXISTS producer_version TEXT",
            "CREATE INDEX IF NOT EXISTS ix_events_session ON events(session_id)",
            "CREATE INDEX IF NOT EXISTS ix_events_principal ON events(principal_type)",
            # A game that waits between two people (turn_games.py); the SQLite block above says what each part is.
            "CREATE TABLE IF NOT EXISTS turn_games (id TEXT PRIMARY KEY, game TEXT NOT NULL, pair TEXT NOT NULL, "
            "a_account TEXT NOT NULL, a_person TEXT NOT NULL, b_account TEXT NOT NULL, b_person TEXT NOT NULL, "
            "data TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, "
            "ended_at TEXT, ended_by TEXT)",
            "CREATE UNIQUE INDEX IF NOT EXISTS ux_turn_games_open ON turn_games(pair, game) WHERE ended_at IS NULL",
            *(f"ALTER TABLE turn_games ADD COLUMN IF NOT EXISTS {col} {typ}" for col, typ in TURN_ADDED),
            "CREATE INDEX IF NOT EXISTS ix_turn_games_a ON turn_games(a_person)",
            "CREATE INDEX IF NOT EXISTS ix_turn_games_b ON turn_games(b_person)",
            "CREATE TABLE IF NOT EXISTS chat_messages (id BIGSERIAL PRIMARY KEY, conv TEXT NOT NULL, from_account TEXT NOT NULL, from_person TEXT NOT NULL, from_name TEXT NOT NULL, "
            "to_account TEXT NOT NULL, to_person TEXT NOT NULL, to_name TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL)",
            *(f"ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS {col} {typ}" for col, typ in CHAT_ADDED),
            f"CREATE TABLE IF NOT EXISTS screen_notes (id BIGINT GENERATED BY DEFAULT AS IDENTITY (START WITH {note_rules.NOTES_FROM + 1}) "
            f"PRIMARY KEY, {SCREEN_NOTE_COLS})",
            "CREATE INDEX IF NOT EXISTS ix_screen_notes ON screen_notes(user_id, profile_id, stream, id)",
            "CREATE INDEX IF NOT EXISTS ix_screen_notes_by ON screen_notes(principal_id)",
            "CREATE INDEX IF NOT EXISTS ix_chat_conv ON chat_messages(conv, id)",
            "CREATE INDEX IF NOT EXISTS ix_chat_from ON chat_messages(from_person)",
            "CREATE INDEX IF NOT EXISTS ix_chat_to ON chat_messages(to_person)",
            "CREATE TABLE IF NOT EXISTS team_keys (id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, account_id TEXT NOT NULL, "
            "name TEXT NOT NULL, let_in_at TEXT, created_at TEXT NOT NULL, last_seen TEXT)",
            "CREATE UNIQUE INDEX IF NOT EXISTS ux_team_keys_name ON team_keys(account_id, name)",
            "CREATE TABLE IF NOT EXISTS team_posts (id BIGSERIAL PRIMARY KEY, account_id TEXT NOT NULL, member_id TEXT NOT NULL, "
            "kind TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL)",
            "CREATE INDEX IF NOT EXISTS ix_team_posts ON team_posts(account_id, id)",
            "CREATE TABLE IF NOT EXISTS handoff_keys (id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, account_id TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, last_seen TEXT, bell_on INTEGER NOT NULL DEFAULT 0, bell_url TEXT, bell_token TEXT, bell_most INTEGER NOT NULL DEFAULT 4, rung_at DOUBLE PRECISION, rung_day TEXT, rung_n INTEGER NOT NULL DEFAULT 0, on_key TEXT)",
            "CREATE UNIQUE INDEX IF NOT EXISTS ux_handoff_keys_name ON handoff_keys(account_id, name)",
            "ALTER TABLE handoff_keys ADD COLUMN IF NOT EXISTS on_key TEXT",
            "CREATE TABLE IF NOT EXISTS handoffs (id BIGSERIAL PRIMARY KEY, account_id TEXT NOT NULL, text TEXT NOT NULL, asked_by TEXT NOT NULL, owner TEXT NOT NULL, checker TEXT NOT NULL, tell TEXT NOT NULL, status TEXT NOT NULL, notes TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, done_at TEXT)",
            "CREATE INDEX IF NOT EXISTS ix_handoffs ON handoffs(account_id, id)",
            "ALTER TABLE team_posts ADD COLUMN IF NOT EXISTS saved_at TEXT",
            # quota.py rule 2: what a login left in other logins' logs (notes, recommendations) is found by who wrote it.
            "CREATE INDEX IF NOT EXISTS ix_events_principal_id ON events(principal_id)",

            "CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, "
            "profile_id TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', started_at TEXT NOT NULL, "
            "expected_min INTEGER NOT NULL, ended_at TEXT, end_reason TEXT, detected_at TEXT, "
            "ran_over_ms BIGINT, producer_version TEXT, max_players INTEGER, roster_complete INTEGER)",
            "ALTER TABLE sessions ADD COLUMN IF NOT EXISTS max_players INTEGER",
            "ALTER TABLE sessions ADD COLUMN IF NOT EXISTS roster_complete INTEGER",
            "CREATE INDEX IF NOT EXISTS ix_sessions_user ON sessions(user_id, profile_id)",

            "CREATE TABLE IF NOT EXISTS session_roster (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, "
            "principal_id TEXT NOT NULL, role TEXT NOT NULL, joined_at TEXT NOT NULL, left_at TEXT)",
            "CREATE INDEX IF NOT EXISTS ix_roster_session ON session_roster(session_id)",
            "CREATE INDEX IF NOT EXISTS ix_events_stream ON events(user_id, profile_id, stream, id)",

            # append-only teeth: a trigger function that aborts any UPDATE/DELETE
            "CREATE OR REPLACE FUNCTION events_append_only() RETURNS trigger AS $$ "
            "BEGIN RAISE EXCEPTION 'events are append-only'; END; $$ LANGUAGE plpgsql",
            "DROP TRIGGER IF EXISTS events_no_update ON events",
            "CREATE TRIGGER events_no_update BEFORE UPDATE ON events "
            "FOR EACH ROW EXECUTE FUNCTION events_append_only()",
            "DROP TRIGGER IF EXISTS events_no_delete ON events",
            "CREATE TRIGGER events_no_delete BEFORE DELETE ON events "
            "FOR EACH ROW EXECUTE FUNCTION events_append_only()",
        ]
        with self._tx() as cur:
            for s in stmts:
                cur.execute(s)
