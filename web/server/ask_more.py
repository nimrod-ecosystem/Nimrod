"""ask_more.py - "ASK FOR MORE": somebody asks for questions about a book, a topic or a lesson; the login's owner says yes;
claude_questions.py writes them; a person checks them by playing. Tested alone and through the routes: test_ask_more.py.

Row 2.710 (Mike, 2026-12-22): *"maybe make it so that she can add books or things that she wants added to trivia and
word games or topics she'd like lessons on or whatever. Then it could search through my API."*

CHECKED FIRST: claude_questions.py already writes a sourced, unreviewed pack through the Batch API, claude_ai.py keeps the
key, the prices and the daily limit, and pack_reviews.py lists drafts for review by playing. This file is only what was
missing between them: the list of requests, the yes, the monthly limit, and somewhere to keep a made pack (the server's
disk is wiped at every deploy, so a pack made there is kept as a row, not as a file in packs_local/).

*** NOTHING IS SPENT UNTIL TWO THINGS ARE TURNED ON BY A PERSON. *** `making` is OFF by default: a request can be asked
for and said yes to, and it waits. With it on, a request is made only after a yes (unless `approve` is turned off).

THE SETTINGS, ARGUED (all on the review page, changed from a phone or computer, never from a screen):
  approve  default ON. FOR off: the person who asked gets it sooner. AGAINST, and it wins as the default: it spends the
           owner's money, and one press keeps both that and what gets made in their hands.
  making   default OFF. FOR on: that is the point of the button. AGAINST, and it wins until the owner turns it on: it is a
           new way for this site to spend money on their key, and that is theirs to start.
  monthly_cap_usd  default $2.00. One request of 20 questions can never cost more than about $0.33 (`worst_usd`, worked out
           from the model's price), and is expected to cost less, so $2 is six at the very worst. FOR smaller: it is
           somebody else asking. FOR larger: a book club reads a book a month, and six is already more than that.
  THE DAILY LIMIT ON THE CLAUDE PAGE STILL HOLDS, and what these cost counts toward it: both limits must have room.
  "Hard" as claude_ai.py means it: the worst case of THIS request, plus the worst case of every batch still being
  written, must fit under what is left before it is sent.

WHAT IS MADE: for a book or a topic, one pack of questions. The same pack is what Trivia and Quiz mix play once a person
has passed a question, and its one-sentence "why" is what Did you know shows as a fact (client/ask_more.js), so one paid
request feeds all of them. A LESSON is not made here: Lessons already has "Make a new lesson..." (lesson_prompt.js), which
costs nothing, so an approved lesson waits as `byhand` with that prompt to copy.

ASKED FROM ANOTHER LOGIN (row 2.724, ai_sharing.py: "Let them use my AI"). A login with no Claude key of its own, connected with
one that shares, has its books and topics put on the OWNER's list. There the row carries `guest` (that login) and is the one
that counts; the asking login keeps a copy that carries `via` (the owner's), which only follows it and can never be answered,
sent or paid for there. Each one waits for the owner's yes, even when the owner's own are made without asking. The pack is kept
on both logins, so either can check it. A lesson stays on the login that asked: making one costs nothing.
"""
from __future__ import annotations

import logging
import re
import secrets
from datetime import datetime, timedelta, timezone

import claude_ai as C
import claude_questions as Q

log = logging.getLogger("nimrod.ask_more")

ROW = "ask-more"                 # one row in the reserved `_account` scope: {settings, spent, asks}
PACK_PREFIX = "asked-pack-"      # + the request's id: the made pack, a row of its own
KINDS = ("book", "topic", "lesson")
FROM_RE = re.compile(r"^[a-z][a-z0-9_]{0,39}$")          # the module it was asked from
ID_RE = re.compile(r"^[a-f0-9]{12}$")
STATUSES = ("waiting", "approved", "byhand", "making", "made", "failed", "no", "done")
TEXT_MAX = 120                   # a title or a topic; with an author it still fits build_batch_requests' 200
AUTHOR_MAX = 60
# Waiting requests at once: a stuck button or a child pressing it must not fill the owner's list. Thirty is far more than
# anybody would read through, and answering any of them makes room.
WAITING_MAX = 30
# ...and from one other login that is lent this AI: fewer, so they cannot fill the owner's own list.
GUEST_WAITING_MAX = 10
# Finished ones kept for the owner to look back on. The row is small text; this only stops it growing for ever.
FINISHED_KEEP = 100
# Twenty questions: two requests of claude_questions.PER_REQUEST. A round of Trivia is ten, so it is two rounds that do
# not repeat, and it is about the most a person will check in one sitting.
QUESTIONS = 20
DEFAULTS = {"approve": True, "making": False, "monthly_cap_usd": 2.00}
MAX_MONTHLY_CAP_USD = 50.00      # a typing slip ("200") is refused, as on the Claude page
# Sent but no batch id came back (the server stopped in between): after this long it is offered again, saying why. Ten
# minutes is far longer than sending takes (the client gives up after one).
STUCK_AFTER = timedelta(minutes=10)
COLLECT_LEASE = timedelta(minutes=2)     # two pages open at once must not both collect, and count the cost twice

EXTRA_ALL = ("The explanation for each question must also make sense by itself, as a fact somebody reads without seeing "
             "the question: name what it is about.")
EXTRA_BOOK = ("The topic is a book that somebody has read or is reading. Ask about its story, its people, its places, when it "
              "is set, its author, and the real history behind it, from what reference works, the publisher and reviews say. "
              "Do not quote from the book. Do not give away how it ends. If you do not know this book well, write only about "
              "what you are certain of, even if that is fewer questions; never invent a detail of its story.")


class Bad(ValueError):
    """Something the person asked cannot be done; the text is for them."""


def _line(v, limit: int) -> str:
    return re.sub(r"\s+", " ", v).strip()[:limit] if isinstance(v, str) else ""


def clean_ask(raw: dict) -> dict:
    """What a browser sent, as it is kept. Raises Bad in plain words."""
    raw = raw if isinstance(raw, dict) else {}
    kind = raw.get("kind") if raw.get("kind") in KINDS else "topic"
    text = _line(raw.get("text"), TEXT_MAX + 1)
    if not text:
        raise Bad("Say what you would like more of.")
    if len(text) > TEXT_MAX:
        raise Bad(f"That is a little long. Keep it under {TEXT_MAX} letters.")
    out = {"kind": kind, "text": text}
    author = _line(raw.get("author"), AUTHOR_MAX)
    if author and kind == "book":
        out["author"] = author
    where = raw.get("from")
    if isinstance(where, str) and FROM_RE.match(where):
        out["from"] = where
    return out


def topic_of(ask: dict) -> str:
    """The topic line claude_questions.py is given, and the made pack's name."""
    if ask.get("kind") == "book":
        return f"the book “{ask['text']}”" + (f" by {ask['author']}" if ask.get("author") else "")
    return ask["text"]


def clean_settings(raw) -> dict:
    s = dict(DEFAULTS)
    raw = raw if isinstance(raw, dict) else {}
    for k in ("approve", "making"):
        if isinstance(raw.get(k), bool):
            s[k] = raw[k]
    cap = raw.get("monthly_cap_usd")
    if isinstance(cap, (int, float)) and not isinstance(cap, bool) and 0 <= cap <= MAX_MONTHLY_CAP_USD:
        s["monthly_cap_usd"] = round(float(cap), 2)
    return s


def requests_for(ask: dict, model: str) -> list[dict]:
    extra = f"{EXTRA_ALL} {EXTRA_BOOK}" if ask.get("kind") == "book" else EXTRA_ALL
    return Q.build_batch_requests(topic_of(ask), QUESTIONS, model, extra=extra)


def month_refusal(spent: float, cap: float, worst: float) -> str | None:
    """None if this request fits under the month's limit, else the sentence that says why not."""
    if spent + worst <= cap:
        return None
    return (f"This month's limit for asked-for questions does not have room (${spent:.2f} of ${cap:.2f} used or being used; "
            f"this one could cost up to ${worst:.2f}). It starts again on the 1st, or raise it.")


class AskMore:
    """One login's requests, over the ordinary state table (no new table)."""

    def __init__(self, store, claude: C.ClaudeAccounts, *, now=None, new_id=None, shares=None, name_of=None):
        self.store, self.claude, self.shares = store, claude, shares        # shares: ai_sharing.AiShares, or None
        self._name_of = name_of or (lambda _account: "")
        self._now = now or (lambda: datetime.now(timezone.utc))
        self._new_id = new_id or (lambda: secrets.token_hex(6))

    # -- the row
    def _doc(self, account: str) -> dict:
        return self._doc_from(self.store.get_state(account, C.ACCOUNT_SCOPE, ROW))

    def _change(self, account: str, fn):
        """Read, change, write; again when somebody else wrote in between. `fn(doc)` returns the result, or raises."""
        for _ in range(8):
            cur = self.store.get_state(account, C.ACCOUNT_SCOPE, ROW)
            doc = self._doc_from(cur)
            before = {a["id"]: a.get("status") for a in doc["asks"]}
            out = fn(doc)
            status, _res = self.store.put_state(account, C.ACCOUNT_SCOPE, ROW, doc, cur.get("version", 0))
            if status == "ok":
                for a in doc["asks"]:
                    if a.get("guest") and a.get("status") != before.get(a["id"]):
                        self._tell(account, a)
                return out
        raise C.Refused(503, "Could not save just now. Try again.")

    def _tell(self, owner: str, a: dict) -> None:
        """The asking login's copy follows the owner's row. Not once the connection it was asked on is over, and never with
        why something waits or what it cost: those are the owner's."""
        guest = a["guest"]
        if self.shares is None or not self.shares.same_link(owner, guest, a.get("link")):
            return
        keep = ("id", "kind", "text", "author", "from", "by", "at", "status", "count", "made_at")
        copy = {**{k: a[k] for k in keep if k in a}, "via": owner, "via_name": self._name_of(owner), "link": a.get("link")}

        def put(doc):
            i = next((n for n, x in enumerate(doc["asks"]) if x["id"] == a["id"]), None)
            if i is None:
                doc["asks"] = self._trimmed(doc["asks"]) + [copy]
            elif doc["asks"][i].get("via"):
                doc["asks"][i] = copy
        self._change(guest, put)

    @staticmethod
    def _trimmed(rows: list) -> list:
        finished = [a for a in rows if a["status"] in ("made", "failed", "no", "done")]
        drop = {a["id"] for a in finished[:max(0, len(finished) - FINISHED_KEEP)]}
        return [a for a in rows if a["id"] not in drop]

    def _doc_from(self, cur: dict) -> dict:
        d = cur.get("data") or {}
        return {"settings": clean_settings(d.get("settings")),
                "spent": dict(d.get("spent")) if isinstance(d.get("spent"), dict) else {},
                "guest_spent": dict(d.get("guest_spent")) if isinstance(d.get("guest_spent"), dict) else {},   # {month: {login: usd}}
                "asks": [dict(a) for a in d.get("asks") or [] if isinstance(a, dict) and a.get("id")]}

    @staticmethod
    def _find(doc: dict, ask_id: str) -> dict:
        a = next((x for x in doc["asks"] if x.get("id") == ask_id), None)
        if a is None:
            raise KeyError(ask_id)
        return a

    def _iso(self) -> str:
        return self._now().isoformat()

    def _month(self) -> str:
        return C.today_utc(self._now())[:7]

    # -- asking (anybody on the login, a screen too)
    def add(self, account: str, raw: dict, *, by: str) -> dict:
        ask = clean_ask(raw)
        owner = self._lender(account) if ask["kind"] != "lesson" else None
        if owner:
            return self._add_for(owner, account, ask, by)

        def put(doc):
            waiting = [a for a in doc["asks"] if a["status"] == "waiting" and not a.get("guest") and not a.get("via")]
            same = next((a for a in doc["asks"] if a["status"] in ("waiting", "approved", "making", "byhand")
                         and not a.get("guest") and not a.get("via") and a["kind"] == ask["kind"] and Q._norm(a["text"]) == Q._norm(ask["text"])), None)
            if same:
                return {**same, "already": True}
            if len(waiting) >= WAITING_MAX:
                raise Bad("There are a lot of requests waiting already. Somebody has to answer those first.")
            row = {"id": self._new_id(), **ask, "by": by, "at": self._iso(), "status": "waiting"}
            if not doc["settings"]["approve"]:
                self._yes(row)
            doc["asks"] = self._trimmed(doc["asks"]) + [row]
            return dict(row)
        row = self._change(account, put)
        if row["status"] == "approved":
            self.send_one(account, row["id"])
        return row

    # -- asked from another login (ai_sharing.py)
    def _lender(self, account: str) -> str | None:
        return None if self.shares is None or self.claude.has_key(account) else self.shares.grantor(account, "asks")

    def _add_for(self, owner: str, guest: str, ask: dict, by: str) -> dict:
        mark = self.shares.link_mark(owner, guest)

        def put(doc):
            theirs = [a for a in doc["asks"] if a.get("guest") == guest]
            same = next((a for a in theirs if a["status"] in ("waiting", "approved", "making") and a.get("link") == mark
                         and a["kind"] == ask["kind"] and Q._norm(a["text"]) == Q._norm(ask["text"])), None)
            if same:
                return {**same, "already": True}
            if len([a for a in theirs if a["status"] == "waiting"]) >= GUEST_WAITING_MAX:
                raise Bad("There are a lot of requests waiting already. Somebody has to answer those first.")
            row = {"id": self._new_id(), **ask, "by": by, "at": self._iso(), "status": "waiting",
                   "guest": guest, "guest_name": self._name_of(guest), "link": mark}
            doc["asks"] = self._trimmed(doc["asks"]) + [row]
            return dict(row)
        row = self._change(owner, put)
        # What the asking login is sent: its own words back, and who they went to. No account id.
        return {**{k: row[k] for k in ("id", "kind", "text", "author", "from", "by", "at", "status", "already") if k in row},
                "via_name": self._name_of(owner)}

    def _guest_ok(self, owner: str, a: dict) -> dict | None:
        """The share a guest's request stands on, if it still does: switched on, and the same connection."""
        if self.shares is None or not self.shares.same_link(owner, a["guest"], a.get("link")):
            return None
        return self.shares.live(owner, a["guest"], "asks")

    @staticmethod
    def _yes(row: dict) -> None:
        row["status"] = "byhand" if row["kind"] == "lesson" else "approved"
        row.pop("why", None)

    # -- answering (the owner's own phone or computer; app.py checks)
    def answer(self, account: str, ask_id: str, what: str) -> dict:
        def put(doc):
            a = self._find(doc, ask_id)
            if a.get("via"):
                raise Bad(f"{a.get('via_name') or 'The person who shares their AI with you'} answers that one.")
            if what == "yes" and a.get("guest") and not self._guest_ok(account, a):
                raise Bad("Your AI is not shared with them any more, so nothing is made for them.")
            if what == "yes" and a["status"] in ("waiting", "no", "failed"):
                self._yes(a)
            elif what == "no" and a["status"] in ("waiting", "approved", "byhand", "failed"):
                a["status"] = "no"
                a.pop("why", None)
            elif what == "done" and a["status"] == "byhand":
                a["status"] = "done"
            else:
                raise Bad("That request has already moved on. Reload the page to see where it is.")
            a["answered_at"] = self._iso()
            return dict(a)
        row = self._change(account, put)
        if row["status"] == "approved":
            self.send_one(account, ask_id)
        return row

    def set_settings(self, account: str, patch: dict) -> dict:
        cap = (patch or {}).get("monthly_cap_usd")
        if cap is not None and not (isinstance(cap, (int, float)) and not isinstance(cap, bool)
                                    and 0 <= cap <= MAX_MONTHLY_CAP_USD):
            raise Bad(f"The monthly limit is between $0 and ${MAX_MONTHLY_CAP_USD:.0f}.")

        def put(doc):
            doc["settings"] = clean_settings({**doc["settings"], **{k: v for k, v in (patch or {}).items() if v is not None}})
            return doc["settings"]
        return self._change(account, put)

    # -- making
    @staticmethod
    def _held(doc: dict) -> float:
        """The worst case of every batch sent and not yet counted."""
        return sum(float(a.get("held_usd") or 0) for a in doc["asks"] if a["status"] == "making" and not a.get("via"))

    def _guest_used(self, doc: dict, guest: str) -> float:
        """What one other login's requests cost this month, with the worst case of the ones being written."""
        return (float((doc["guest_spent"].get(self._month()) or {}).get(guest) or 0)
                + sum(float(a.get("held_usd") or 0) for a in doc["asks"] if a["status"] == "making" and a.get("guest") == guest))

    def send_one(self, account: str, ask_id: str) -> None:
        """Send one approved request to be written, if making is on and both limits have room; otherwise it stays approved
        and says why. The request is marked `making` BEFORE it is sent, so two pages can never send (and pay for) it twice."""
        doc = self._doc(account)
        a = next((x for x in doc["asks"] if x["id"] == ask_id), None)
        if a is None or a.get("via") or a["status"] != "approved" or not doc["settings"]["making"]:
            return
        why, client, reqs, worst = None, None, [], 0.0
        try:
            client, s = self.claude.client_for_account(account)
            reqs = requests_for(a, s["quiz_model"])
            worst = Q.worst_case(reqs)
        except C.NotSetUp:
            why = "Claude is not set up on this login yet."
        except C.Refused as e:
            why = e.detail
        if why:
            self._why(account, ask_id, why)
            return

        def claim(doc):
            row = self._find(doc, ask_id)
            if row["status"] != "approved" or not doc["settings"]["making"]:
                return False
            held = self._held(doc)
            no = None
            if row.get("guest"):
                share = self._guest_ok(account, row)
                if not share:
                    row["why"] = "Your AI is not shared with them any more."
                    return False
                used = self._guest_used(doc, row["guest"])
                if used + worst > share["asks_cap_usd"]:
                    no = (f"The monthly limit you set for them does not have room (${used:.2f} of ${share['asks_cap_usd']:.2f} used or "
                          f"being used; this one could cost up to ${worst:.2f}). It starts again on the 1st, or raise it on their card.")
            no = (no or month_refusal(float(doc["spent"].get(self._month()) or 0) + held, doc["settings"]["monthly_cap_usd"], worst)
                  or C.cap_refusal(self.claude.spent_today(account) + held, s["daily_cap_usd"], worst))
            if no:
                row["why"] = no
                return False
            row.update(status="making", held_usd=round(worst, 4), sent_at=self._iso(), model=s["quiz_model"])
            row.pop("why", None)
            row.pop("batch", None)
            return True
        if not self._change(account, claim):
            return
        try:
            batch = Q.submit(client, reqs).id
        except Exception as e:  # noqa: BLE001 - the SDK's own errors are said; anything else is a bug, after the row is put back
            mapped = C.sdk_error_reply(e)
            self._back(account, ask_id, mapped[1] if mapped else "It could not be sent.")
            if mapped is None:
                raise
            return
        self._change(account, lambda doc: self._find(doc, ask_id).update(batch=batch))
        log.info("ask more: sent request=%s account=%s", ask_id, account)

    def _why(self, account, ask_id, why):
        self._change(account, lambda doc: self._find(doc, ask_id).update(why=why))

    def _back(self, account, ask_id, why):
        def put(doc):
            a = self._find(doc, ask_id)
            a.update(status="approved", why=why)
            for k in ("held_usd", "sent_at", "batch"):
                a.pop(k, None)
        self._change(account, put)

    def refresh(self, account: str) -> None:
        """Bring in whatever is finished, then send what was waiting for room. Asking whether a batch is finished is not
        billed. Called when somebody opens the page (no clock of its own runs on the server for this)."""
        for a in self._doc(account)["asks"]:
            if a["status"] == "making" and not a.get("via"):
                self._collect(account, a)
            elif a["status"] == "making" and self.shares is not None and self.shares.same_link(a["via"], account, a.get("link")):
                # Asked through somebody else's AI: reading a finished batch is not billed, so the one who asked may bring it
                # in without waiting for the owner to open their page. Nothing is SENT from here.
                theirs = next((x for x in self._doc(a["via"])["asks"] if x["id"] == a["id"] and x.get("guest") == account), None)
                if theirs and theirs["status"] == "making":
                    self._collect(a["via"], theirs)
        for a in self._doc(account)["asks"]:
            if a["status"] == "approved" and not a.get("via"):
                self.send_one(account, a["id"])

    def _collect(self, account: str, a: dict) -> None:
        now = self._now()
        if not a.get("batch"):
            if now - datetime.fromisoformat(a["sent_at"]) > STUCK_AFTER:
                # NOT sent again by itself: it may have been sent and be paid for already.
                def stuck(doc):
                    row = self._find(doc, a["id"])
                    if row["status"] == "making" and not row.get("batch"):
                        row.update(status="failed", why="The server stopped while sending it, so it may or may not have been sent. "
                                                        "Say yes again to send it again.")
                        row.pop("held_usd", None)
                self._change(account, stuck)
            return

        def lease(doc):
            row = self._find(doc, a["id"])
            at = row.get("collecting_at")
            if row["status"] != "making" or (at and now - datetime.fromisoformat(at) < COLLECT_LEASE):
                return False
            row["collecting_at"] = now.isoformat()
            return True
        if not self._change(account, lease):
            return
        used = []
        try:
            client, _s = self.claude.client_for_account(account)
            status, items, problems = Q.collect(client, a["batch"], on_usage=lambda m, u: used.append((m or a.get("model"), u)))
        except (C.NotSetUp, C.Refused) as e:
            self._release(account, a["id"], str(getattr(e, "detail", None) or e))
            return
        except Exception as e:  # noqa: BLE001
            mapped = C.sdk_error_reply(e)
            self._release(account, a["id"], mapped[1] if mapped else "It could not be read just now.")
            if mapped is None:
                raise
            return
        if status != "ended":
            self._release(account, a["id"], None)
            return
        if items:
            pack = Q.make_pack(self._pack_name(a), items, model=a.get("model") or "Claude", day=C.today_utc(now))
            pack["asked"] = {"id": a["id"], "kind": a["kind"], "text": a["text"], **({"author": a["author"]} if a.get("author") else {})}
            self._put_pack(account, a["id"], pack)
            if a.get("guest") and self.shares is not None and self.shares.same_link(account, a["guest"], a.get("link")):
                self._put_pack(a["guest"], a["id"], pack)        # before the row says it is made
        usd = sum(self.claude.record_usage(account, model=m, usage=u, batch=True) for m, u in used)

        def finish(doc):
            row = self._find(doc, a["id"])
            for k in ("held_usd", "collecting_at", "why"):
                row.pop(k, None)
            row.update(usd=round(usd, 4), made_at=self._iso(), dropped=len(problems))
            if items:
                row.update(status="made", count=len(items))
            else:
                row.update(status="failed", why="Nothing usable came back: every question was missing a source or a right answer.")
            m = self._month()
            doc["spent"] = {m: round(float(doc["spent"].get(m) or 0) + usd, 4)}     # only this month's is ever read
            if row.get("guest"):
                was = dict(doc["guest_spent"].get(m) or {})
                doc["guest_spent"] = {m: {**was, row["guest"]: round(float(was.get(row["guest"]) or 0) + usd, 4)}}
        self._change(account, finish)
        log.info("ask more: made request=%s account=%s questions=%s dropped=%s usd=%.4f", a["id"], account, len(items),
                 len(problems), usd)

    def _release(self, account, ask_id, why):
        def put(doc):
            row = self._find(doc, ask_id)
            row.pop("collecting_at", None)
            if why:
                row["why"] = why
            else:
                row.pop("why", None)
        self._change(account, put)

    # -- what was made
    @staticmethod
    def _pack_name(a: dict) -> str:
        return a["text"] + (f" by {a['author']}" if a.get("author") else "")

    def _put_pack(self, account, ask_id, pack):
        for _ in range(5):
            cur = self.store.get_state(account, C.ACCOUNT_SCOPE, PACK_PREFIX + ask_id)
            status, _res = self.store.put_state(account, C.ACCOUNT_SCOPE, PACK_PREFIX + ask_id, pack, cur.get("version", 0))
            if status == "ok":
                return
        raise C.Refused(503, "Could not save just now. Try again.")

    def pack(self, account: str, ask_id: str) -> dict | None:
        if not ID_RE.match(ask_id or ""):
            return None
        return self.store.get_state(account, C.ACCOUNT_SCOPE, PACK_PREFIX + ask_id).get("data") or None

    def listing(self, account: str) -> list[dict]:
        """This login's made packs, in pack_reviews.list_unreviewed's shape, so review by playing takes them as it is."""
        return [{"id": f"review:asked-{a['id']}", "file": "", "url": f"/api/account/asks/{a['id']}/pack", "kind": "trivia",
                 "name": f"{self._pack_name(a)} (asked for, AI-written, not yet reviewed)", "count": int(a.get("count") or 0)}
                for a in self._doc(account)["asks"] if a["status"] == "made"]

    def guest_of(self, account: str, ask_id: str) -> str | None:
        """The other login one of this login's packs was made for, while they are still connected. For copying a review."""
        a = next((x for x in self._doc(account)["asks"] if x["id"] == ask_id and x.get("guest")), None)
        return a["guest"] if a and self.shares is not None and self.shares.same_link(account, a["guest"], a.get("link")) else None

    def _shown(self, account: str, a: dict) -> dict:
        public = ("id", "kind", "text", "author", "from", "by", "at", "status", "why", "count", "usd", "made_at", "guest_name", "via_name")
        out = {k: a[k] for k in public if k in a}
        if a.get("guest"):
            out["guest"] = True
            out["guest_off"] = not self._guest_ok(account, a)
        if a.get("via"):
            out["via"] = True
            linked = self.shares is not None and self.shares.same_link(a["via"], account, a.get("link"))
            on = linked and (a["status"] == "making" or bool(self.shares.live(a["via"], account, "asks")))
            if a["status"] in ("waiting", "approved", "making") and not on:
                out["status"] = "ended"
        return out

    def status(self, account: str) -> dict:
        doc = self._doc(account)
        s = self.claude.settings(account)
        key = self.store.get_state(account, C.ACCOUNT_SCOPE, C.KEY_ROW).get("data") or {}
        worst = Q.worst_case(requests_for({"kind": "book", "text": "x" * TEXT_MAX, "author": "x" * AUTHOR_MAX}, s["quiz_model"]))
        lender = self._lender(account)
        return {"asks": [self._shown(account, a) for a in reversed(doc["asks"])],
                "shared_by": (self._name_of(lender) or "somebody you are connected with") if lender else "",
                "settings": doc["settings"], "month": self._month(),
                "spent_month_usd": round(float(doc["spent"].get(self._month()) or 0), 4),
                "held_usd": round(self._held(doc), 4), "worst_usd": round(worst, 2), "questions": QUESTIONS,
                "daily_cap_usd": s["daily_cap_usd"], "key_set": bool(key.get("sealed")),
                "model": C.MODEL_LABELS.get(s["quiz_model"], s["quiz_model"])}
