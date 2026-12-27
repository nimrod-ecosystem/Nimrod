"""alpha_stage.py - ALPHA: modules only some logins are shown (row 2.716). Rules and storage only; app.py asks it.
Tested alone and through the routes: test_alpha_stage.py.

Mike, 2026-12-27: some modules stay in beta, "where they'll still show on the site like they are, but some of them will be
in alpha where they'll only show to me", with "an option to show other people things that are in alpha".

CHECKED FIRST: `stage` on every entry of modules_catalog.js is live or beta, and both are public; site_owner.py says who owns
the site; ai_sharing.py is a yes given to one connected login. This adds the third stage, and borrows the other two's rules.

NOT SHOWN, NOT SECRET. The code is public, and GET /api/alpha names the modules in alpha so that a page knows what to leave
out. Alpha means a module is off the lists, not that nobody can find out it exists.

WHO SEES THEM
  * The site's owners (NIMROD_SITE_OWNERS), on every screen of their login. A screen's own key counts here, unlike in
    site_owner.py rule 3: seeing a list is not changing the site.
  * A login an owner said yes to, on that person's card. The yes belongs to that connection (ai_sharing.py `link_mark`), so
    "Stop sharing" ends it, and connecting again does not bring it back.
  It is per login, so everybody who uses that login sees the same. IT GIVES NOTHING ELSE: nothing here is read by any other
  permission, and it is asked only about lists of modules and adding one.

WHERE A MODULE'S STAGE COMES FROM: the word in modules_catalog.js, unless an owner moved it on the site. A move is kept in the
owner's own account row and takes effect at once, with no deploy. If several owners moved the same one, the last move counts.

SOMEBODY WHO ALREADY HAS ONE KEEPS IT. When a module moves to alpha, the panels already on dashboards go on working with their
settings and results. That login can still add that module (a copied dashboard, an undone removal), also after taking it off
(`note_removed`); it is only off their lists.

FIXED: a few modules are how the site itself works, or are on every new dashboard, so they cannot go to alpha.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from pathlib import Path

import ai_sharing
import site_owner

SCOPE = "_account"               # app.ACCOUNT_SCOPE, the reserved state scope no page can write
ROW = "alpha"                    # an owner's: {"modules": {type: {"alpha": bool, "at": iso}}, "with": {login: {"on", "link"}}}
KEPT_ROW = "alpha-kept"          # anybody's: {"types": [...]}, alpha modules taken off a dashboard that had them
CATALOG = Path(__file__).resolve().parent.parent / "client" / "modules_catalog.js"
FIXED_ALSO = frozenset({"library", "settings", "options", "devices", "nimrod", "people", "profile", "helper",
                        "notifications", "home_controls"})
_ENTRY_RE = re.compile(r"^\s*(?:\{\s*)?type: '([a-z0-9_]+)',\s*stage: '([a-z]+)'", re.M)
_STARTER_RE = re.compile(r"STARTER_MODULES = [^\[\n]*\[([^\]]*)\]")

SAY_NOT_OWNER = "Only the site's owner can do that, signed in on their own login."
SAY_FIXED = "That one is part of how the site works, or is on every new dashboard, so it stays where everybody can find it."
SAY_NOT_YET = "That module is not ready for everybody yet."


class Bad(ValueError):
    """Something that cannot be; the text is for the person."""


def read_catalog(text: str) -> tuple[dict, frozenset]:
    """({type: stage} as the code says, the starter modules). PURE."""
    m = _STARTER_RE.search(text or "")
    return dict(_ENTRY_RE.findall(text or "")), frozenset(re.findall(r"'([a-z0-9_]+)'", m.group(1)) if m else ())


class Alpha:
    def __init__(self, store, *, catalog: str | None = None, owners=site_owner.owners, now=None):
        self.store, self._owners = store, owners
        self._shares = ai_sharing.AiShares(store)
        self._now = now or (lambda: datetime.now(timezone.utc).isoformat())
        self.code, starters = read_catalog(CATALOG.read_text(encoding="utf-8") if catalog is None else catalog)
        self.fixed = frozenset(t for t in self.code if t in starters or t in FIXED_ALSO or t.startswith("page_"))

    def _row(self, account: str) -> dict:
        d = self.store.get_state(account, SCOPE, ROW).get("data")
        return d if isinstance(d, dict) else {}

    def _change(self, account: str, row: str, fn) -> None:
        for _ in range(8):                                   # 8: ai_sharing.py's number of tries when two saves meet
            cur = self.store.get_state(account, SCOPE, row)
            d = dict(cur.get("data") or {})
            fn(d)
            if self.store.put_state(account, SCOPE, row, d, cur.get("version", 0))[0] == "ok":
                return
        raise Bad("Could not save just now. Try again.")

    # -- which modules
    def moved(self) -> dict:
        """{type: 'alpha' | 'beta'} for each module an owner moved to somewhere other than where the code has it."""
        last: dict = {}
        for o in sorted(self._owners()):
            mods = self._row(o).get("modules")
            for t, m in (mods.items() if isinstance(mods, dict) else ()):
                if t in self.code and t not in self.fixed and isinstance(m, dict) and isinstance(m.get("alpha"), bool):
                    if t not in last or str(m.get("at")) > str(last[t].get("at")):
                        last[t] = m
        return {t: "alpha" if m["alpha"] else "beta" for t, m in last.items() if m["alpha"] != (self.code[t] == "alpha")}

    def is_alpha(self, type_: str) -> bool:
        return (self.moved().get(type_) or self.code.get(type_)) == "alpha"

    def move(self, owner: str, type_: str, alpha: bool) -> None:
        if type_ not in self.code:
            raise Bad("There is no module by that name.")
        if alpha and type_ in self.fixed:
            raise Bad(SAY_FIXED)

        def put(d):
            mods = dict(d.get("modules") or {})
            mods[type_] = {"alpha": alpha, "at": self._now()}
            d["modules"] = mods
        self._change(owner, ROW, put)

    # -- who
    def given(self, owner: str, other: str) -> bool:
        """Did this owner say yes to this login, on the connection they have now?"""
        rows = self._row(owner).get("with")
        e = rows.get(other) if isinstance(rows, dict) else None
        return isinstance(e, dict) and e.get("on") is True and self._shares.same_link(owner, other, e.get("link"))

    def give(self, owner: str, other: str, on: bool) -> None:
        mark = self._shares.link_mark(owner, other)
        if mark is None:
            raise Bad("You are not connected with them any more.")

        def put(d):
            rows = dict(d.get("with") or {})
            if on:
                rows[other] = {"on": True, "link": mark}
            else:
                rows.pop(other, None)
            d["with"] = rows
        self._change(owner, ROW, put)

    def has(self, account: str | None) -> bool:
        owners = self._owners()
        return bool(account) and (account in owners or any(self.given(o, account) for o in owners))

    def sees(self, request, user: str | None) -> bool:
        """This request's login, or the person signed in on a browser that also holds another login's screen key."""
        return self.has(user) or self.has(site_owner.person_signed_in(request))

    # -- adding one
    def may_add(self, request, user: str, account: str, type_: str) -> bool:
        """`account`: whose dashboard it goes on (it can be another login's, seats.py)."""
        if not self.is_alpha(type_) or self.sees(request, user) or self.has(account):
            return True
        kept = self.store.get_state(account, SCOPE, KEPT_ROW).get("data") or {}
        return type_ in (kept.get("types") or []) or any(
            m["type"] == type_ for p in self.store.list_profiles(account)
            for m in (self.store.get_profile(account, p["id"]) or {}).get("modules", []))

    def note_removed(self, account: str, type_: str) -> None:
        """An alpha module came off a dashboard: that login may put it back."""
        if self.is_alpha(type_) and not self.has(account):
            self._change(account, KEPT_ROW, lambda d: d.update(types=sorted({*(d.get("types") or []), type_})))
