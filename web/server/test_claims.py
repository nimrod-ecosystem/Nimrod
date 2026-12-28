"""People across accounts - a profile has a home, and appears on other accounts. The rules, and the routes.

    py -3.13 test_claims.py

Two halves, like test_notes.py. The rules are pure and live in claims.py. Then the HTTP routes, through
FastAPI's TestClient against a throwaway database, played as Mike's own trial (DECISIONS.md 2026-10-04 night):
  * CLAIM AS MERGE: Pat made "Mom"; Mom takes it over with her own login. Her copy becomes the main one, she can
    change everything, Pat keeps "Mom" as what he calls her and can no longer rename her or change her picture.
  * CONNECT LIKE FRIENDS: Pat and Jamie connect with nobody set up first; each gets a card for the other.
  * ONE PROFILE ON SEVERAL ACCOUNTS: the parents share one login with two people on it; both show on
    Taylor's page and one on Jamie's, each called what that account calls them.
  * STOP SHARING from either side; a home deleting its person; the old claim rows carried over; the link
    machinery's old guarantees (hashed, single use, expiry, throttles, screens refused, no screen access).
"""
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile
from datetime import datetime, timedelta, timezone

import claims
from claims import (
    DEFAULT_INVITE_DAYS, DEFAULT_MESSAGES, MAX_INVITE_DAYS, MAX_SHARES, MESSAGES_BACK, PROFILE_KEYS, REFUSAL_TEXT,
    accept_refusal, clamp_days, clean_shares, display_name, hash_token, invite_refusal, invite_state, new_token,
    reach_id, row_kind, state_target,
)

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


def section(t):
    print(f"\n-- {t}")


def raises(fn):
    try:
        fn()
        return False
    except ValueError:
        return True


NOW = "2026-10-04T12:00:00+00:00"
PAST = "2026-10-01T12:00:00+00:00"
FUTURE = "2026-10-18T12:00:00+00:00"

# ---------------------------------------------------------------- pure
section("the token")
t1, t2 = new_token(), new_token()
check("two tokens differ, and are long (32 random bytes, url-safe)", t1 != t2 and len(t1) >= 43, str(len(t1)))
check("*** only a hash is stored: sha-256 hex, and not the token ***", len(hash_token(t1)) == 64 and t1 not in hash_token(t1))
check("the same token hashes the same; spaces around a pasted link do not matter",
      hash_token(t1) == hash_token(f"  {t1}\n") and hash_token(t1) != hash_token(t2))
check("an empty token hashes to nothing (never matches a row)", hash_token("") == "" and hash_token(None) == "")

section("how long a link works")
check("*** 14 days by default ***", DEFAULT_INVITE_DAYS == 14 and clamp_days(None) == 14)
check("1..30 may be asked for", clamp_days(1) == 1 and clamp_days(MAX_INVITE_DAYS) == 30)
check("0, 31, junk are refused", raises(lambda: clamp_days(0)) and raises(lambda: clamp_days(31)) and raises(lambda: clamp_days("x")))
check("the defaults: messages yes on what you share, and back the other way", DEFAULT_MESSAGES is True and MESSAGES_BACK is True)

section("a link's state")
inv = {"owner_id": "own", "person_id": "p", "expires_at": FUTURE, "used_at": None, "cancelled_at": None, "kind": "claim"}
check("live", invite_state(inv, NOW) == "live")
check("*** expired ***", invite_state({**inv, "expires_at": PAST}, NOW) == "expired")
check("*** used beats expired (the more useful thing to say) ***", invite_state({**inv, "used_at": NOW, "expires_at": PAST}, NOW) == "used")
check("cancelled", invite_state({**inv, "cancelled_at": NOW}, NOW) == "cancelled")
check("no row: unknown; no expiry: expired (never live forever)", invite_state(None, NOW) == "unknown"
      and invite_state({**inv, "expires_at": None}, NOW) == "expired")

section("who may hand somebody over")
home = {"id": "p", "account_id": "own", "home_id": None}
check("the account that looks after them", invite_refusal(account="own", row=home, first_person_id="me") == "")
check("*** somebody else's person, or one that does not exist: not yours (the same answer) ***",
      invite_refusal(account="x", row=home, first_person_id="me") == "not-yours"
      and invite_refusal(account="own", row=None, first_person_id="me") == "not-yours")
check("*** already taken over: refused ***",
      invite_refusal(account="own", row={**home, "home_id": "h", "made_by": "claim"}, first_person_id="me") == "claimed")
check("*** a profile somebody shared with you is not yours to hand over ***",
      invite_refusal(account="own", row={**home, "home_id": "h", "made_by": "link"}, first_person_id="me") == "not-home")
check("*** your own first person (you) is not handed over ***", invite_refusal(account="own", row={**home, "id": "me"}, first_person_id="me") == "self")

section("who may accept")
acc = dict(account="mom", now_iso=NOW, target_ok=True, via_screen=False)
check("a signed-in login that is not the inviter's", accept_refusal(inv, **acc) == "")
check("*** the inviter's own login: refused ***", accept_refusal(inv, **{**acc, "account": "own"}) == "own")
check("*** a screen in a room: refused ***", accept_refusal(inv, **{**acc, "via_screen": True}) == "screen")
check("nobody signed in: refused", accept_refusal(inv, **{**acc, "account": ""}) == "signed-out")
check("*** used, expired, cancelled: refused, saying which ***",
      accept_refusal({**inv, "used_at": NOW}, **acc) == "used" and accept_refusal({**inv, "expires_at": PAST}, **acc) == "expired"
      and accept_refusal({**inv, "cancelled_at": NOW}, **acc) == "cancelled")
check("the person was deleted after the link was made: does not work", accept_refusal(inv, **{**acc, "target_ok": False}) == "unknown")

section("which people an invite shares")
own_rows = [{"id": "me", "home_id": None}, {"id": "r", "home_id": None}, {"id": "mom", "home_id": None},
            {"id": "lent", "home_id": "elsewhere"}]
check("*** by default: just you, with messages ***", clean_shares(None, own_rows=own_rows, first_person_id="me")
      == [{"person_id": "me", "messages": True}])
check("ids or {person_id, messages}, in order, once each, the handed-over person left out",
      clean_shares(["r", {"person_id": "me", "messages": False}, "r", "mom"], own_rows=own_rows, first_person_id="me", exclude="mom")
      == [{"person_id": "r", "messages": True}, {"person_id": "me", "messages": False}])
check("*** somebody else's person, or a profile you only hold, cannot be shared ***",
      raises(lambda: clean_shares(["x"], own_rows=own_rows, first_person_id="me"))
      and raises(lambda: clean_shares(["lent"], own_rows=own_rows, first_person_id="me")))
check("nothing is allowed (an invite that hands over one person and shares nobody)", clean_shares([], own_rows=own_rows, first_person_id="me") == [])
check(f"at most {MAX_SHARES} on one link; junk refused", raises(lambda: clean_shares(["me"] * (MAX_SHARES + 1), own_rows=own_rows, first_person_id="me"))
      and raises(lambda: clean_shares("me", own_rows=own_rows, first_person_id="me")) and raises(lambda: clean_shares([7], own_rows=own_rows, first_person_id="me")))

section("a row across accounts")
held = {"id": "row", "account_id": "pat", "name": "Mom", "home_id": "h", "call_name": "", "source_id": "h", "made_by": "claim"}
check("*** \"I call them\" first, else the home's name, else the row's own ***",
      display_name({**held, "call_name": "Mum"}, "Linda") == "Mum" and display_name(held, "Linda") == "Linda"
      and display_name(held, None) == "Mom")
mine_row = {"id": "r", "account_id": "pat", "name": "Robin", "home_id": None, "call_name": "Robbie"}
check("*** \"I call them\" on a person you made (2026-10-05): what YOU see; everybody else sees the name on the card ***",
      display_name(mine_row, None) == "Robbie" and claims.profile_name(mine_row, None) == "Robin"
      and claims.profile_name({**held, "call_name": "Mum"}, "Linda") == "Linda" and claims.profile_name(None, "x") == "")
check("kinds: you, mine, joined, connected, shared",
      row_kind({"id": "me"}, first_person_id="me") == "you" and row_kind({"id": "r"}, first_person_id="me") == "mine"
      and row_kind(held, first_person_id="me") == "joined"
      and row_kind({**held, "made_by": "link"}, first_person_id="me", source_is_their_first=True) == "connected"
      and row_kind({**held, "made_by": "link"}, first_person_id="me") == "shared")
check("*** reach: your own screen for them wins; else the row it came through; your own people: themselves ***",
      reach_id(held, own_screens=1) == "row" and reach_id(held, own_screens=0) == "h" and reach_id({"id": "r"}, own_screens=0) == "r")
hm = {"id": "h", "account_id": "mom"}
check("*** the profile is read from the home: picture through any row, the page through a claimed one ***",
      state_target("avatar", actor="pat", row=held, home=hm, write=False) == ("mom", "h")
      and state_target("page", actor="pat", row=held, home=hm, write=False) == ("mom", "h")
      and state_target("avatar", actor="pat", row={**held, "made_by": "link"}, home=hm, write=False) == ("mom", "h")
      and state_target("page", actor="pat", row={**held, "made_by": "link"}, home=hm, write=False) == "missing")
check("*** a profile key is written by the home's account only ***",
      state_target("avatar", actor="pat", row=held, home=hm, write=True) == "profile"
      and state_target("page", actor="mom", row={"id": "h", "account_id": "mom", "home_id": None}, home=None, write=True) == ("mom", "h"))
check("everything else stays the holding account's own row", state_target("input-bindings", actor="pat", row=held, home=hm, write=True) == ("pat", "row"))
check("*** nobody reaches another account's row at all ***", state_target("avatar", actor="mom", row=held, home=hm, write=False) == "missing"
      and state_target("avatar", actor="x", row=None, home=None, write=False) == "missing")
check("the profile is the picture and the page", PROFILE_KEYS == frozenset({"avatar", "page"}))
section("one card at a time (pure)")
hh = {"id": "h", "account_id": "mom", "home_id": None}
cp = {"id": "c", "account_id": "osc", "home_id": "h", "made_by": "link", "link_id": "L", "source_id": "h"}
check("*** the home may stop sharing one card; the last card from a connection stays (LAST_CARD_STAYS) ***",
      claims.LAST_CARD_STAYS is True
      and claims.unshare_refusal(actor="mom", home=hh, holder=cp, link_rows=2) == ""
      and claims.unshare_refusal(actor="mom", home=hh, holder=cp, link_rows=1) == "last")
check("*** only the home: anybody else, or a row that is not a copy of it, is the same 404 ***",
      claims.unshare_refusal(actor="osc", home=hh, holder=cp, link_rows=2) == "missing"
      and claims.unshare_refusal(actor="mom", home=hh, holder={**cp, "home_id": "other"}, link_rows=2) == "missing"
      and claims.unshare_refusal(actor="mom", home=hh, holder=None, link_rows=2) == "missing"
      and claims.unshare_refusal(actor="mom", home=None, holder=cp, link_rows=2) == "missing"
      and claims.unshare_refusal(actor="mom", home={**hh, "home_id": "x"}, holder=cp, link_rows=2) == "not-home")
rc = dict(actor="osc", first_person_id="osc-me", screens=0, link_rows=2)
check("*** the holder removes one card that came through a connection ***", claims.remove_card_refusal(row=cp, **rc) == "")
check("*** ...not the last one, not one with a screen, not their own card, not somebody they look after ***",
      claims.remove_card_refusal(row=cp, **{**rc, "link_rows": 1}) == "last-here"
      and claims.remove_card_refusal(row=cp, **{**rc, "screens": 1}) == "screens"
      and claims.remove_card_refusal(row={**cp, "id": "osc-me"}, **rc) == "own-card"
      and claims.remove_card_refusal(row={**cp, "home_id": None}, **rc) == "mine")
check("*** a row they made that somebody took over is NOT this (Stop sharing gives it back) ***",
      claims.remove_card_refusal(row={**cp, "made_by": "claim"}, **rc) == "joined")
check("*** only the holder: anybody else is the same 404 ***", claims.remove_card_refusal(row=cp, **{**rc, "actor": "mom"}) == "missing"
      and claims.remove_card_refusal(row=None, **rc) == "missing")
words = " ".join(REFUSAL_TEXT.values())
# (A banned-word check here, no 'account', 'token' or 'grant', was retired 2026-10-13 with the banned-word lists;
# the rule that copy names nobody stays.)
check("*** the words a person reads name nobody ***", not re.search(r"her screen|cici", words, re.I), words)

# ---------------------------------------------------------------- HTTP
section("*** the routes, end to end ***")
tmp = tempfile.mkdtemp(prefix="nimrod_claims_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "claims_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
import links  # noqa: E402

c = TestClient(appmod.app)
store = appmod.store


def H(u):
    return {"X-Dev-User": u}


def people(u):
    return {p["id"]: p for p in c.get("/api/people", headers=H(u)).json()["people"]}


def by_name(u):
    return {p["name"]: p for p in c.get("/api/people", headers=H(u)).json()["people"]}


def put_state(u, pid, key, data):
    v = c.get(f"/api/people/{pid}/state/{key}", headers=H(u)).json().get("version", 0)
    return c.put(f"/api/people/{pid}/state/{key}", json={"data": data, "base_version": v}, headers=H(u))


def face(u, pid):
    r = c.get(f"/api/people/{pid}/state/avatar", headers=H(u))
    return r.json()["data"].get("face") if r.status_code == 200 else r.status_code


OWN, MOM, OSC, CHR, PAR, STR = "own-mike", "acct-mom", "acct-jamie", "acct-chris", "acct-parents", "str-x"
me = c.get("/api/people", headers=H(OWN)).json()["people"][0]["id"]
c.patch(f"/api/people/{me}", json={"name": "Pat"}, headers=H(OWN))
robin = c.post("/api/people", json={"name": "Robin"}, headers=H(OWN)).json()["id"]
mom = c.post("/api/people", json={"name": "Mom"}, headers=H(OWN)).json()["id"]
dad = c.post("/api/people", json={"name": "Dad"}, headers=H(OWN)).json()["id"]
bed = c.post("/api/profiles", json={"name": "Bedside", "person_id": robin}, headers=H(OWN)).json()["id"]
c.post(f"/api/profiles/{bed}/modules", json={"type": "note"}, headers=H(OWN))
put_state(OWN, robin, "input-bindings", {"secret": "owner's"})
put_state(OWN, robin, "avatar", {"face": "robin"})
put_state(OWN, mom, "avatar", {"face": "drawn by Pat"})
put_state(OWN, mom, "page", {"sections": [{"id": "about-1", "kind": "about", "options": {"text": "Pat wrote this"}}]})
mom_me = c.get("/api/people", headers=H(MOM)).json()["people"][0]["id"]     # Mom's own login has its own "Me"

section("making a link to hand Mom over")
r = c.post(f"/api/people/{mom}/invites", json={}, headers=H(OWN))
j = r.json()
check("*** the default link: long, a path to join.html, 14 days, and it shares just you ***",
      r.status_code == 200 and len(j.get("token", "")) >= 43 and j["path"] == f"/join.html?invite={j['token']}"
      and j["invite"]["state"] == "live" and j["invite"]["kind"] == "claim"
      and [(s["person_id"], s["messages"], s["name"]) for s in j["invite"]["shares"]] == [(me, True, "Pat")], r.text)
exp = datetime.fromisoformat(j["invite"]["expires_at"])
check("...that runs out in about 14 days", timedelta(days=13, hours=23) < exp - datetime.now(timezone.utc) <= timedelta(days=14))
r = c.post(f"/api/people/{mom}/invites", json={"shares": [{"person_id": me, "messages": True}, {"person_id": robin, "messages": True}]},
           headers=H(OWN))
tok = r.json()["token"]
check("a new link for Mom, sharing Pat and Robin", r.status_code == 200 and [s["name"] for s in r.json()["invite"]["shares"]] == ["Pat", "Robin"], r.text)
check("*** the older link for the same person is cancelled ***",
      c.post("/api/invites/peek", json={"token": j["token"]}).json()["state"] == "cancelled")
row = store.invite_by_hash(hash_token(tok))
check("*** stored as a hash: the token itself is nowhere in the database ***", row and row["token_hash"] == hash_token(tok))
dump = "\n".join(sqlite3.connect(os.environ["NIMROD_DB"]).iterdump())
check("*** ...not in any table (a full dump does not contain it) ***", tok not in dump)
lst = c.get(f"/api/people/{mom}/invites", headers=H(OWN)).json()
check("the owner sees one waiting, without the link", len(lst["invites"]) == 1 and tok not in repr(lst) and lst["claimed"] is False, str(lst))
check("*** somebody else cannot make a link for your person (and cannot tell it exists) ***",
      c.post(f"/api/people/{mom}/invites", json={}, headers=H(STR)).status_code == 404
      and c.post("/api/people/doesnotexist1/invites", json={}, headers=H(STR)).status_code == 404)
r = c.post(f"/api/people/{me}/invites", json={}, headers=H(OWN))
check("*** your own first person (you) cannot be handed over ***", r.status_code == 409 and r.json()["error"] == "self", r.text)
check("days outside 1..30 are refused", c.post(f"/api/people/{dad}/invites", json={"days": 31}, headers=H(OWN)).status_code == 400)
check("*** sharing somebody who is not yours is refused ***",
      c.post(f"/api/people/{dad}/invites", json={"shares": [mom_me]}, headers=H(OWN)).status_code == 400)

section("the join page's first look (before signing in)")
p = c.post("/api/invites/peek", json={"token": tok}).json()
check("*** who sent it, which person, and who comes with it - in names ***",
      p["state"] == "live" and p["kind"] == "claim" and p["name"] == "Mom" and p["from"] == "Pat"
      and [(s["name"], s["sender"]) for s in p["shares"]] == [("Pat", True), ("Robin", False)], str(p))
check("*** no account ids in it ***", OWN not in repr(p) and "owner" not in p, str(p))
check("a wrong link: does not work, in words", c.post("/api/invites/peek", json={"token": "nope" * 12}).status_code == 404)
check("the inviter looking at their own link is told so", c.post("/api/invites/peek", json={"token": tok}, headers=H(OWN)).json()["is_inviter"] is True)

section("*** CLAIM AS MERGE: Mom makes it hers ***")
r = c.post("/api/invites/accept", json={"token": tok}, headers=H(OWN))
check("*** the inviter's own login cannot accept ***", r.status_code == 403 and r.json()["error"] == "own", r.text)
r = c.post("/api/invites/accept", json={"token": tok}, headers=H(MOM))
check("*** Mom accepts ***", r.status_code == 200 and r.json()["kind"] == "claim" and r.json()["name"] == "Mom" and r.json()["from"] == "Pat", r.text)
check("*** single use: the same link again is refused ***",
      c.post("/api/invites/accept", json={"token": tok}, headers=H(OSC)).json().get("error") == "used")
check("...and the first look says so", c.post("/api/invites/peek", json={"token": tok}).json()["state"] == "used")
pm = people(MOM)
check("*** her own profile (it was 'Me') takes the name she was invited as; she signs notes 'Mom' ***",
      pm[mom_me]["name"] == "Mom" and pm[mom_me]["kind"] == "you" and pm[mom_me]["home"] is True
      and c.get("/api/me", headers=H(MOM)).json()["display_name"] == "Mom", str(pm[mom_me]))
check("*** most of the work done: the picture and page Pat made are on HER profile now ***",
      face(MOM, mom_me) == "drawn by Pat"
      and c.get(f"/api/people/{mom_me}/state/page", headers=H(MOM)).json()["data"]["sections"][0]["options"]["text"] == "Pat wrote this")
bn = by_name(MOM)
check("*** Pat and Robin are on her page: Pat connected, Robin shared from Pat's people ***",
      set(bn) == {"Mom", "Pat", "Robin"} and bn["Pat"]["kind"] == "connected" and bn["Robin"]["kind"] == "shared"
      and bn["Robin"]["from"] == "Pat" and not bn["Robin"]["home"], str(bn))
r_mom, p_mom = bn["Robin"]["id"], bn["Pat"]["id"]
check("...rows on HER account (her own ids), reaching Pat's people through the connection",
      r_mom not in (robin, me) and bn["Robin"]["reach"] == robin and bn["Pat"]["reach"] == me)
pp = people(OWN)
check("*** Pat sees nothing change: still 'Mom', now 'joined', and no longer the one who looks after it ***",
      pp[mom]["name"] == "Mom" and pp[mom]["kind"] == "joined" and pp[mom]["home"] is False and pp[mom]["call_name"] == "Mom"
      and pp[mom]["from"] == "Mom" and pp[mom]["messages_from_them"] is True, str(pp[mom]))
check("no account ids on either side", OWN not in repr(people(MOM)) and MOM not in repr(people(OWN)))
check("the two logins are connected", links.link_is_active(store.get_link(OWN, MOM)))
r = c.post(f"/api/people/{mom}/invites", json={}, headers=H(OWN))
check("*** a person already taken over cannot be invited again ***", r.status_code == 409 and r.json()["error"] == "claimed", r.text)
check("*** ...nor claimed twice (the row joins only while it is its own home) ***",
      store.accept_invite(store.create_invite(OWN, mom, hash_token("x" * 40), "2099-01-01T00:00:00+00:00")["id"], OSC)[0] == "claimed")
check("*** a profile shared with Mom is not hers to hand over ***",
      c.post(f"/api/people/{r_mom}/invites", json={}, headers=H(MOM)).json().get("error") == "not-home")

section("*** she may change everything on her own profile; Pat may not ***")
check("*** Mom changes her picture ***", put_state(MOM, mom_me, "avatar", {"face": "mine now"}).status_code == 200)
check("*** ...and Pat's card for her shows it (read from her home) ***", face(OWN, mom) == "mine now")
r = put_state(OWN, mom, "avatar", {"face": "Pat again"})
check("*** Pat can no longer change her picture - 403, in words ***", r.status_code == 403 and "their own login" in r.text, r.text)
check("*** ...nor her page ***", put_state(OWN, mom, "page", {"sections": []}).status_code == 403)
# Pat's screen in her room: a device key on Pat's login (page_visits.py: a screen through a claimed card gets the
# whole page; Pat's own phone gets what a visitor gets).
store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_pat_screen', ?, 'Mom room', ?)", (OWN, NOW))
store._conn.commit()
PAT_SCREEN = {"X-Device-Key": "nk_test_pat_screen"}
check("Pat's screen for her shows HER page (a claimed row reads the page from the home)",
      c.get(f"/api/people/{mom}/state/page", headers=PAT_SCREEN).json()["data"]["sections"][0]["options"]["text"] == "Pat wrote this")
check("*** ...but Pat's own phone reading it is a visit: her card only, About me not opened to visitors ***",
      [s["kind"] for s in c.get(f"/api/people/{mom}/state/page", headers=H(OWN)).json()["data"]["sections"]] == ["self"])
check("Mom changes her page too", put_state(MOM, mom_me, "page", {"sections": [{"id": "about-1", "kind": "about", "options": {"text": "Linda here"}}]}).status_code == 200
      and c.get(f"/api/people/{mom}/state/page", headers=PAT_SCREEN).json()["data"]["sections"][0]["options"]["text"] == "Linda here")
check("Pat still changes everything else on his own row for her (his screens' settings)",
      put_state(OWN, mom, "home", {"x": 1}).status_code == 200 and c.get(f"/api/people/{mom_me}/state/home", headers=H(MOM)).json()["data"] == {})
r = c.patch(f"/api/people/{mom}", json={"name": "Mother"}, headers=H(OWN))
check("*** Pat cannot rename her profile ***", r.status_code == 403 and "what you call them" in r.text, r.text)
check("*** Mom renames herself ***", c.patch(f"/api/people/{mom_me}", json={"name": "Linda"}, headers=H(MOM)).status_code == 200
      and people(MOM)[mom_me]["name"] == "Linda")
check("*** ...and Pat still sees 'Mom' (his 'I call them'), with her own name beside it ***",
      people(OWN)[mom]["name"] == "Mom" and people(OWN)[mom]["profile_name"] == "Linda")

section("*** I CALL THEM ***")
r = c.put(f"/api/people/{mom}/call-name", json={"name": "Mum"}, headers=H(OWN))
check("*** Pat calls her 'Mum' - only on his page ***", r.status_code == 200 and people(OWN)[mom]["name"] == "Mum"
      and people(MOM)[mom_me]["name"] == "Linda", r.text)
check("*** cleared: her own name shows ***", c.put(f"/api/people/{mom}/call-name", json={"name": ""}, headers=H(OWN)).status_code == 200
      and people(OWN)[mom]["name"] == "Linda")
c.put(f"/api/people/{mom}/call-name", json={"name": "Mom"}, headers=H(OWN))
check("*** Mom calls Robin 'Bobby' on hers; Pat's Robin is still Robin ***",
      c.put(f"/api/people/{r_mom}/call-name", json={"name": "Bobby"}, headers=H(MOM)).status_code == 200
      and people(MOM)[r_mom]["name"] == "Bobby" and people(OWN)[robin]["name"] == "Robin")
check("*** nobody else sets it (the same 404 as no such person) ***",
      c.put(f"/api/people/{r_mom}/call-name", json={"name": "x"}, headers=H(OWN)).status_code == 404
      and c.put("/api/people/doesnotexist1/call-name", json={"name": "x"}, headers=H(OWN)).status_code == 404)
check("a name is a name (the usual characters)", c.put(f"/api/people/{r_mom}/call-name", json={"name": "<b>"}, headers=H(MOM)).status_code == 400)

section("*** what Mom reaches through her cards ***")
check("Robin's face, through her own row", face(MOM, r_mom) == "robin")
check("*** ...but not Robin's page (a shared card is the card), nor anything of Pat's rows directly ***",
      c.get(f"/api/people/{r_mom}/state/page", headers=H(MOM)).status_code == 404 and face(MOM, robin) == 404
      and c.get(f"/api/people/{robin}/state/input-bindings", headers=H(MOM)).status_code == 404)
check("*** she cannot write Robin's picture ***", put_state(MOM, r_mom, "avatar", {"face": "x"}).status_code == 403)
url = f"/api/people/{robin}/notes/{bed}/note"
r = c.post(url, json={"kind": "note", "data": {"text": "Love you, Robin", "author": "Pat"}}, headers=H(MOM))
check("*** Mom leaves Robin a message through Robin's reach (the invite allowed it), signed with her own name ***",
      r.status_code == 200 and r.json()["data"]["author"] == "Mom", r.text)
check("the owner's log knows it was Mom's login",
      c.get(f"/api/profiles/{bed}/events/note", headers=H(OWN)).json()["events"][-1]["principal_id"] == MOM)
check("*** Pat's card for Mom reaches HER (he has no screen for her): allowed, she said yes on the join page ***",
      pp[mom]["reach"] == mom_me and c.get(f"/api/people/{mom_me}/notes/screens", headers=H(OWN)).status_code == 200)

section("*** nothing reaches anybody's screens beyond that ***")
check("*** Mom cannot call or drive Robin's screen (no grant: calls only where already allowed) ***",
      c.post(f"/api/drive/ticket/{robin}", headers=H(MOM)).status_code == 403)
check("*** Pat's screens are not hers to open or list ***", c.get(f"/api/profiles/{bed}", headers=H(MOM)).status_code == 404
      and bed not in c.get("/api/profiles", headers=H(MOM)).text)
check("...nor the screen's own events, nor the person's", c.get(f"/api/profiles/{bed}/events/note", headers=H(MOM)).status_code == 404
      and c.get(f"/api/people/{robin}/events/remote", headers=H(MOM)).status_code == 404)
check("*** Pat cannot reach Mom's own settings ***", c.get(f"/api/people/{mom_me}/state/input-bindings", headers=H(OWN)).status_code == 404)
check("no drive grants were made", store.grants_for_subject("account", MOM) == [] and store.grants_for_subject("account", OWN) == [])
check("*** a stranger gets nothing ***", c.post(url, json={"kind": "note", "data": {"text": "x"}}, headers=H(STR)).status_code == 403
      and face(STR, mom) == 404)

section("messages: each side's switch")
check("Pat turns messages from Mom off (on his card for her)", c.put(f"/api/people/{mom}/messages", json={"on": False}, headers=H(OWN)).json()["messages"] is False)
check("*** Mom can no longer leave Robin a message ***", c.post(url, json={"kind": "note", "data": {"text": "x"}}, headers=H(MOM)).status_code == 403)
check("*** Mom cannot turn it back on: it is not her card ***", c.put(f"/api/people/{mom}/messages", json={"on": True}, headers=H(MOM)).status_code == 404)
c.put(f"/api/people/{mom}/messages", json={"on": True}, headers=H(OWN))
check("on again: allowed", c.post(url, json={"kind": "note", "data": {"text": "back"}}, headers=H(MOM)).status_code == 200)
check("*** Mom's own switch, on her card for Pat: Pat may not reach her ***",
      c.put(f"/api/people/{p_mom}/messages", json={"on": False}, headers=H(MOM)).status_code == 200
      and c.get(f"/api/people/{mom_me}/notes/screens", headers=H(OWN)).status_code == 403)
c.put(f"/api/people/{p_mom}/messages", json={"on": True}, headers=H(MOM))
newp = c.post("/api/people", json={"name": "Sis"}, headers=H(OWN)).json()["id"]
check("*** a person Pat adds later is NOT on Mom's page (an invite picks who) ***",
      newp not in [p["reach"] for p in people(MOM).values()] and not store.may_capability("messages", actor=MOM, person_id=newp))

section("*** CONNECT LIKE FRIENDS: Pat and Jamie, nobody set up first ***")
osc_me = c.get("/api/people", headers=H(OSC)).json()["people"][0]["id"]
c.patch(f"/api/people/{osc_me}", json={"name": "Jamie"}, headers=H(OSC))
r = c.post("/api/connect/invites", json={}, headers=H(OWN))
ctok = r.json()["token"]
check("*** a connect link: just you, with messages ***", r.status_code == 200 and r.json()["invite"]["kind"] == "connect"
      and [s["name"] for s in r.json()["invite"]["shares"]] == ["Pat"], r.text)
ctok2 = c.post("/api/connect/invites", json={}, headers=H(OWN)).json()["token"]
check("*** a second connect link does not cancel the first (one each for three friends) ***",
      c.post("/api/invites/peek", json={"token": ctok}).json()["state"] == "live"
      and len(c.get("/api/connect/invites", headers=H(OWN)).json()["invites"]) == 2)
p = c.post("/api/invites/peek", json={"token": ctok}, headers=H(OSC)).json()
check("the first look: Pat wants to connect", p["kind"] == "connect" and p["name"] == "Pat" and p["from"] == "Pat" and p["signed_in"] is True, str(p))
r = c.post("/api/invites/accept", json={"token": ctok, "messages_back": False}, headers=H(OSC))
check("*** Jamie connects (and does not let Pat leave him messages) ***", r.status_code == 200 and r.json()["kind"] == "connect", r.text)
bo = by_name(OSC)
check("*** Jamie's page: Pat, connected ***", set(bo) == {"Jamie", "Pat"} and bo["Pat"]["kind"] == "connected" and bo["Pat"]["reach"] == me, str(bo))
bp = by_name(OWN)
check("*** Pat's page: Jamie, connected, by his own name ***", "Jamie" in bp and bp["Jamie"]["kind"] == "connected"
      and bp["Jamie"]["reach"] == osc_me and bp["Jamie"]["messages_from_them"] is True, str(bp.get("Jamie")))
check("*** messages: Jamie may reach Pat; Pat may not reach Jamie (he unticked it) ***",
      store.may_capability("messages", actor=OSC, person_id=me) and not store.may_capability("messages", actor=OWN, person_id=osc_me))
check("Jamie's own name is still his", people(OSC)[osc_me]["name"] == "Jamie")
c.delete(f"/api/connect/invites/{c.get('/api/connect/invites', headers=H(OWN)).json()['invites'][0]['id']}", headers=H(OWN))
check("the other connect link taken back", c.post("/api/invites/peek", json={"token": ctok2}).json()["state"] == "cancelled")

section("*** ONE PROFILE ON SEVERAL ACCOUNTS: the parents' one login, on Taylor's page and Jamie's ***")
par_me = c.get("/api/people", headers=H(PAR)).json()["people"][0]["id"]
c.patch(f"/api/people/{par_me}", json={"name": "Linda"}, headers=H(PAR))
gary = c.post("/api/people", json={"name": "Gary"}, headers=H(PAR)).json()["id"]
put_state(PAR, gary, "avatar", {"face": "gary"})
chr_me = c.get("/api/people", headers=H(CHR)).json()["people"][0]["id"]
c.patch(f"/api/people/{chr_me}", json={"name": "Taylor"}, headers=H(CHR))
t = c.post("/api/connect/invites", json={"shares": [par_me, {"person_id": gary, "messages": False}]}, headers=H(PAR)).json()["token"]
check("Taylor connects with both of them", c.post("/api/invites/accept", json={"token": t}, headers=H(CHR)).status_code == 200)
t = c.post("/api/connect/invites", json={"shares": [gary]}, headers=H(PAR)).json()["token"]
check("Jamie connects with Gary only", c.post("/api/invites/accept", json={"token": t}, headers=H(OSC)).status_code == 200)
bc, bo = by_name(CHR), by_name(OSC)
check("*** Taylor has Linda and Gary; Jamie has Gary ***", {"Linda", "Gary"} <= set(bc) and "Gary" in bo and "Linda" not in bo, f"{list(bc)} {list(bo)}")
g_chr, g_osc = bc["Gary"]["id"], bo["Gary"]["id"]
check("*** each a row on its own account, both the same profile ***", len({gary, g_chr, g_osc}) == 3
      and face(CHR, g_chr) == "gary" and face(OSC, g_osc) == "gary")
c.put(f"/api/people/{g_chr}/call-name", json={"name": "Dad"}, headers=H(CHR))
c.put(f"/api/people/{g_osc}/call-name", json={"name": "Grandpa"}, headers=H(OSC))
check("*** 'Dad' on Taylor's, 'Grandpa' on Jamie's, Gary on his own ***",
      people(CHR)[g_chr]["name"] == "Dad" and people(OSC)[g_osc]["name"] == "Grandpa" and people(PAR)[gary]["name"] == "Gary")
put_state(PAR, gary, "avatar", {"face": "gary, new"})
check("*** Gary changes his picture once: both pages show it ***", face(CHR, g_chr) == "gary, new" and face(OSC, g_osc) == "gary, new")
check("neither can change it", put_state(CHR, g_chr, "avatar", {"face": "x"}).status_code == 403
      and put_state(OSC, g_osc, "avatar", {"face": "x"}).status_code == 403)
check("*** per-person permissions held: messages for Linda, none for Gary ***",
      store.may_capability("messages", actor=CHR, person_id=par_me) and not store.may_capability("messages", actor=CHR, person_id=gary))

section("*** WHO HAS THIS CARD (the home's list) ***")
pv = people(PAR)
check("*** each profile the parents look after says how many other logins hold it ***",
      pv[gary]["holders"] == 2 and pv[par_me]["holders"] == 1 and "holders" not in people(CHR)[g_chr], f"{pv[gary]} {pv[par_me]}")
r = c.get(f"/api/people/{gary}/holders", headers=H(PAR))
hl = r.json().get("holders", [])
check("*** Gary's list: Taylor and Jamie, by their own names ***",
      r.status_code == 200 and sorted(h["name"] for h in hl) == ["Jamie", "Taylor"], r.text)
check("*** ...never what they call him ('Dad', 'Grandpa' are theirs alone), and no login ids ***",
      "Dad" not in r.text and "Grandpa" not in r.text and CHR not in r.text and OSC not in r.text, r.text)
check("*** only the parents can read it: a holder gets 'not the one who looks after it', a stranger the 404 ***",
      c.get(f"/api/people/{g_chr}/holders", headers=H(CHR)).status_code == 409
      and c.get(f"/api/people/{gary}/holders", headers=H(CHR)).status_code == 404
      and c.get(f"/api/people/{gary}/holders", headers=H(STR)).status_code == 404)
store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_par_screen', ?, 'Hall', ?)", (PAR, NOW))
store._conn.commit()
PAR_SCREEN = {"X-Device-Key": "nk_test_par_screen"}
check("*** not from a screen in a room ***", c.get(f"/api/people/{gary}/holders", headers=PAR_SCREEN).status_code == 403
      and c.delete(f"/api/people/{gary}/holders/{g_chr}", headers=PAR_SCREEN).status_code == 403
      and c.delete(f"/api/people/{g_chr}/card", headers=PAR_SCREEN).status_code == 403)

section("*** REMOVE JUST THIS CARD (the holder's side) ***")
l_chr = by_name(CHR)["Linda"]["id"]
pc = people(CHR)
check("*** Taylor's two cards from the parents can each be removed; her own card cannot ***",
      pc[l_chr]["remove"] == "" and pc[g_chr]["remove"] == "" and "remove" not in pc[chr_me], f"{pc[l_chr]}")
check("*** nobody else removes it; her own card, a person you look after: refused, in words ***",
      c.delete(f"/api/people/{l_chr}/card", headers=H(PAR)).status_code == 404
      and c.delete(f"/api/people/{chr_me}/card", headers=H(CHR)).json().get("error") == "own-card"
      and c.delete(f"/api/people/{robin}/card", headers=H(OWN)).json().get("error") == "mine")
check("*** a card Pat made that Mom took over is not this: refused, saying Stop sharing gives it back ***",
      c.delete(f"/api/people/{mom}/card", headers=H(OWN)).json().get("error") == "joined" and people(OWN)[mom]["remove"] == "joined")
check("(Taylor may leave Linda messages before)", store.may_capability("messages", actor=CHR, person_id=par_me))
r = c.delete(f"/api/people/{l_chr}/card", headers=H(CHR))
check("*** Taylor removes just Linda's card ***", r.status_code == 200, r.text)
check("*** Linda is gone from her page; Dad stays; the connection stays ***",
      "Linda" not in by_name(CHR) and "Dad" in by_name(CHR) and links.link_is_active(store.get_link(CHR, PAR))
      and "Taylor" in by_name(PAR))
check("*** ...and the permission that came with that card went with it ***",
      not store.may_capability("messages", actor=CHR, person_id=par_me))
check("Linda's own profile is untouched, and now nobody else holds it", people(PAR)[par_me]["name"] == "Linda"
      and people(PAR)[par_me]["holders"] == 0)
check("*** Dad is now the only card from the parents: Remove just this card is refused (Stop sharing instead) ***",
      people(CHR)[g_chr]["remove"] == "last-here" and c.delete(f"/api/people/{g_chr}/card", headers=H(CHR)).json().get("error") == "last-here")
check("*** ...and so is deleting it the old way ***", c.delete(f"/api/people/{g_chr}", headers=H(CHR)).status_code == 409
      and "Dad" in by_name(CHR))

section("*** STOP SHARING WITH ONE LOGIN, ONE PERSON (the home's side) ***")
hl = {h["name"]: h for h in c.get(f"/api/people/{gary}/holders", headers=H(PAR)).json()["holders"]}
check("*** each holder of Gary has only that one card from the parents: dimmed, with why ***",
      hl["Taylor"]["stop"] == "last" and hl["Jamie"]["stop"] == "last" and "Stop sharing" in hl["Jamie"]["text"], str(hl))
check("*** ...and the server refuses it too ***",
      c.delete(f"/api/people/{gary}/holders/{g_osc}", headers=H(PAR)).json().get("error") == "last")
sue = c.post("/api/people", json={"name": "Sue"}, headers=H(PAR)).json()["id"]
t = c.post("/api/connect/invites", json={"shares": [sue]}, headers=H(PAR)).json()["token"]
check("(the parents share Sue with Taylor too, on the same connection)",
      c.post("/api/invites/accept", json={"token": t}, headers=H(CHR)).status_code == 200 and "Sue" in by_name(CHR))
s_chr = by_name(CHR)["Sue"]["id"]
check("(Taylor may leave Sue messages)", store.may_capability("messages", actor=CHR, person_id=sue))
check("*** a stranger, or the holder, cannot use the home's button; a card that is not Sue's is a 404 ***",
      c.delete(f"/api/people/{sue}/holders/{s_chr}", headers=H(STR)).status_code == 404
      and c.delete(f"/api/people/{sue}/holders/{s_chr}", headers=H(CHR)).status_code == 404
      and c.delete(f"/api/people/{sue}/holders/{g_osc}", headers=H(PAR)).status_code == 404)
r = c.delete(f"/api/people/{sue}/holders/{s_chr}", headers=H(PAR))
check("*** the parents stop sharing Sue with Taylor ***", r.status_code == 200, r.text)
check("*** Sue is gone from Taylor's page, Dad stays, the connection stays, the permission went ***",
      "Sue" not in by_name(CHR) and "Dad" in by_name(CHR) and links.link_is_active(store.get_link(CHR, PAR))
      and not store.may_capability("messages", actor=CHR, person_id=sue))
t = c.post("/api/connect/invites", json={"shares": [sue]}, headers=H(PAR)).json()["token"]
c.post("/api/invites/accept", json={"token": t}, headers=H(CHR))
s_chr = by_name(CHR)["Sue"]["id"]
sue_screen = c.post("/api/profiles", json={"name": "Sue's frame", "person_id": s_chr}, headers=H(CHR)).json()["id"]
check("*** a card with a screen of its own: Taylor cannot remove it until the screen goes ***",
      people(CHR)[s_chr]["remove"] == "screens" and c.delete(f"/api/people/{s_chr}/card", headers=H(CHR)).json().get("error") == "screens")
check("*** the parents stop sharing it anyway: it stays on her page, as her own, so the screen keeps its person ***",
      c.delete(f"/api/people/{sue}/holders/{s_chr}", headers=H(PAR)).status_code == 200
      and people(CHR)[s_chr]["home"] is True and people(CHR)[s_chr]["name"] == "Sue"
      and not store.may_capability("messages", actor=CHR, person_id=sue) and people(PAR)[sue]["holders"] == 0)

section("*** who has a profile somebody took over ***")
mh = c.get(f"/api/people/{mom_me}/holders", headers=H(MOM)).json()["holders"]
check("*** Mom's list: Pat, who made the card for her first - the only card he has from her, so dimmed ***",
      [(h["name"], h["joined"], h["stop"]) for h in mh] == [("Pat", True, "last")], str(mh))
NAN = "acct-nan"
nan_p = c.post("/api/people", json={"name": "Nan"}, headers=H(PAR)).json()["id"]
t = c.post("/api/connect/invites", json={"shares": [nan_p]}, headers=H(PAR)).json()["token"]
check("(the parents share Nan with Jamie, on their connection)", c.post("/api/invites/accept", json={"token": t}, headers=H(OSC)).status_code == 200)
n_osc = by_name(OSC)["Nan"]["id"]
t = c.post(f"/api/people/{nan_p}/invites", json={}, headers=H(PAR)).json()["token"]
check("(Nan takes her card over with her own login)", c.post("/api/invites/accept", json={"token": t}, headers=H(NAN)).status_code == 200)
nan_me = people(NAN)
nan_me = [p for p in nan_me.values() if p["kind"] == "you"][0]["id"]
nh = {(h["name"], h["through"]): h for h in c.get(f"/api/people/{nan_me}/holders", headers=H(NAN)).json()["holders"]}
check("*** Nan's list: Linda (connected, made the card first), and 'someone, through Linda' - Jamie is not named to her ***",
      set(nh) == {("Linda", ""), ("", "Linda")} and nh[("Linda", "")]["joined"] is True and nh[("", "Linda")]["stop"] == "", str(nh))
r = c.get(f"/api/people/{nan_me}/holders", headers=H(NAN))
check("...no Jamie in it at all", "Jamie" not in r.text and OSC not in r.text, r.text)
check("*** Nan stops sharing with that someone: Jamie's Nan card goes; his Grandpa and his connection stay ***",
      c.delete(f"/api/people/{nan_me}/holders/{nh[('', 'Linda')]['id']}", headers=H(NAN)).status_code == 200
      and "Nan" not in by_name(OSC) and "Grandpa" in by_name(OSC) and links.link_is_active(store.get_link(OSC, PAR)))

section("*** STOP SHARING ***")
check("a stranger cannot; nor on a person no connection made", c.delete(f"/api/people/{g_chr}/link", headers=H(STR)).status_code == 404
      and c.delete(f"/api/people/{robin}/link", headers=H(OWN)).status_code == 404)
check("*** Taylor stops sharing (on Gary's card) ***", c.delete(f"/api/people/{g_chr}/link", headers=H(CHR)).status_code == 200)
check("*** Linda and Gary are gone from her page, and she from theirs; the connection and its switches with it ***",
      {"Linda", "Gary", "Dad"}.isdisjoint(by_name(CHR)) and "Taylor" not in by_name(PAR)
      and not links.link_is_active(store.get_link(CHR, PAR)) and not store.may_capability("messages", actor=CHR, person_id=par_me))
check("*** the profiles themselves are untouched, and still on Jamie's page ***",
      people(PAR)[gary]["name"] == "Gary" and face(PAR, gary) == "gary, new" and people(OSC)[g_osc]["name"] == "Grandpa")
# A row the holder gave a screen of its own is kept, as theirs.
osc_pat = by_name(OSC)["Pat"]["id"]
c.post("/api/profiles", json={"name": "Pat's frame", "person_id": osc_pat}, headers=H(OSC))
check("*** Pat stops sharing with Jamie: Jamie's card for Pat had a screen, so it stays - as Jamie's own ***",
      c.delete(f"/api/people/{by_name(OWN)['Jamie']['id']}/link", headers=H(OWN)).status_code == 200
      and people(OSC)[osc_pat]["home"] is True and people(OSC)[osc_pat]["name"] == "Pat" and "Jamie" not in by_name(OWN))

section("*** stop sharing a person somebody took over ***")
check("*** Mom stops sharing (on her card for Pat) ***", c.delete(f"/api/people/{p_mom}/link", headers=H(MOM)).status_code == 200)
pp = people(OWN)
check("*** Pat's row is his own again: called what he called her, his picture from before ***",
      pp[mom]["home"] is True and pp[mom]["kind"] == "mine" and pp[mom]["name"] == "Mom" and face(OWN, mom) == "drawn by Pat", str(pp[mom]))
check("*** Mom keeps her own profile, picture and all; Pat's people are gone from her page ***",
      set(by_name(MOM)) == {"Linda"} and face(MOM, mom_me) == "mine now")
check("*** her login reaches nothing of Pat's any more ***", c.post(url, json={"kind": "note", "data": {"text": "x"}}, headers=H(MOM)).status_code == 403
      and not links.link_is_active(store.get_link(OWN, MOM)))
check("Pat can change the picture and rename the person again", put_state(OWN, mom, "avatar", {"face": "again"}).status_code == 200
      and c.patch(f"/api/people/{mom}", json={"name": "Mom"}, headers=H(OWN)).status_code == 200)
check("*** and invite somebody to it again ***", c.post(f"/api/people/{mom}/invites", json={}, headers=H(OWN)).status_code == 200)

section("*** a profile somebody looks after is deleted ***")
check("the parents delete Gary", c.delete(f"/api/people/{gary}", headers=H(PAR)).status_code == 200)
check("*** Jamie's card stays, his own now, called what he called him ***",
      people(OSC)[g_osc]["home"] is True and people(OSC)[g_osc]["name"] == "Grandpa" and people(OSC)[g_osc]["kind"] == "mine")
check("...and he may rename it now", c.patch(f"/api/people/{g_osc}", json={"name": "Grandad"}, headers=H(OSC)).status_code == 200)

section("a link from before shares existed (8908b2c) still works")
otok = new_token()
oid = "legacyinvite1"
_db = sqlite3.connect(os.environ["NIMROD_DB"])
_db.execute("INSERT INTO claim_invites(id, token_hash, owner_id, person_id, created_at, expires_at, see_people, messages, kind, shares) "
            "VALUES(?,?,?,?,?,?,1,0,'claim',NULL)", (oid, hash_token(otok), OWN, dad, NOW, "2099-01-01T00:00:00+00:00"))
_db.commit()
_db.close()
DAD = "acct-dad"
r = c.post("/api/invites/accept", json={"token": otok}, headers=H(DAD))
check("*** accepted: 'see your other people' meant everybody Pat looks after; messages no ***",
      r.status_code == 200 and {"Pat", "Robin", "Mom", "Sis"} <= set(by_name(DAD))
      and not store.may_capability("messages", actor=DAD, person_id=robin), f"{r.text} {list(by_name(DAD))}")
check("the person is his now", people(OWN)[dad]["kind"] == "joined")

section("people and invitations are changed by somebody signed in, not from a screen in a room")
import base64  # noqa: E402
from itsdangerous import TimestampSigner  # noqa: E402
cookie = TimestampSigner(os.environ.get("SESSION_SECRET", "dev-only-insecure-change-me")).sign(base64.b64encode(json.dumps({"user": PAR}).encode())).decode()
own = TestClient(appmod.app)          # the owner's computer: signed in, and still holding a screen's key from showing a screen page
own.cookies.set("session", cookie)
dot = c.post("/api/people", json={"name": "Dot"}, headers=H(PAR)).json()["id"]
inv1 = c.post(f"/api/people/{dot}/invites", json={}, headers=H(PAR)).json()["invite"]["id"]
inv2 = c.post("/api/connect/invites", json={}, headers=H(PAR)).json()["invite"]["id"]
CHANGES = (("PATCH", f"/api/people/{dot}", {"name": "Dottie"}), ("PUT", f"/api/people/{dot}/call-name", {"name": "Auntie"}),
           ("DELETE", f"/api/people/{dot}/invites/{inv1}", None), ("DELETE", f"/api/connect/invites/{inv2}", None), ("DELETE", f"/api/people/{dot}", None))
look = lambda: ([(p["id"], p["name"]) for p in c.get("/api/people", headers=H(PAR)).json()["people"]],  # noqa: E731
                len(c.get(f"/api/people/{dot}/invites", headers=H(PAR)).json()["invites"]), len(c.get("/api/connect/invites", headers=H(PAR)).json()["invites"]))
before = look()
for how, url, body in CHANGES:
    r = c.request(how, url, json=body, headers=PAR_SCREEN)
    check(f"*** a screen's own key is refused, in words: {how} {url.replace(dot, '..').replace(inv1, '..').replace(inv2, '..')} ***",
          r.status_code == 403 and "phone or computer" in str(r.json().get("detail")), r.text)
check("*** ...and nothing changed ***", look() == before and before[1] == 1 and before[2] >= 1, str((before, look())))
for how, url, body in CHANGES:
    r = own.request(how, url, json=body, headers=PAR_SCREEN)
    check(f"signed in on a computer that holds a screen's key: {how} {url.replace(dot, '..').replace(inv1, '..').replace(inv2, '..')} works", r.status_code == 200, r.text)

section("cancel and expire")
t3 = c.post(f"/api/people/{robin}/invites", json={}, headers=H(OWN)).json()
check("*** the inviter cancels a waiting link ***",
      c.delete(f"/api/people/{robin}/invites/{t3['invite']['id']}", headers=H(OWN)).status_code == 200
      and c.post("/api/invites/accept", json={"token": t3["token"]}, headers=H(OSC)).json()["error"] == "cancelled")
check("nobody else can cancel it", c.delete(f"/api/people/{robin}/invites/{t3['invite']['id']}", headers=H(STR)).status_code == 404)
check("cancelling twice is a 404, not a pretend yes", c.delete(f"/api/people/{robin}/invites/{t3['invite']['id']}", headers=H(OWN)).status_code == 404)
etok = new_token()
store.create_invite(OWN, robin, hash_token(etok), PAST)
check("*** an expired link is refused, saying so ***",
      c.post("/api/invites/accept", json={"token": etok}, headers=H(OSC)).json()["error"] == "expired"
      and c.post("/api/invites/peek", json={"token": etok}).json()["state"] == "expired")
check("...and it made nothing", people(OWN)[robin]["home"] is True)

section("*** a family code: one link, several people, the same for each ***")
appmod._invite_limit.reset()
fam = lambda u=OWN, **kw: c.post("/api/connect/invites", json={"family": True, "shares": [{"person_id": own_me, "messages": True}], **kw}, headers=H(u)).json()  # noqa: E731
own_me = store.first_person_id(OWN)
F1, F2, F3 = "acct-aunt", "acct-uncle", "acct-niece"
fc = fam()
days_left = datetime.fromisoformat(fc["invite"]["expires_at"]) - datetime.now(timezone.utc)
check("it lasts a week, for up to FAMILY_USES people", fc["invite"]["family"] and fc["invite"]["max_uses"] == claims.FAMILY_USES
      and timedelta(days=claims.FAMILY_DAYS - 1) < days_left <= timedelta(days=claims.FAMILY_DAYS), str(fc["invite"]))
join = lambda u, tok=None, **kw: c.post("/api/invites/accept", json={"token": tok or fc["token"], **kw}, headers=H(u))  # noqa: E731
peek = lambda u, tok=None: c.post("/api/invites/peek", json={"token": tok or fc["token"]}, headers=H(u)).json()  # noqa: E731
check("a new login is asked its name", peek(F1)["needs_name"] is True)
check("a name that cannot be one is refused, and nothing is joined", join(F1, name="<b>x</b>").status_code == 400 and "Aunt Jo" not in by_name(OWN)
      and store.get_link(OWN, F1) is None)
r1, r2 = join(F1, name="Aunt Jo"), join(F2, name="Uncle Al")
check("*** two people join with the same code, and show by name, not as Me ***", (r1.status_code, r2.status_code) == (200, 200)
      and {"Aunt Jo", "Uncle Al"} <= set(by_name(OWN)) and "Me" not in by_name(OWN), str(list(by_name(OWN))))
check("a login with a name is not asked, and is not renamed", peek(F1)["needs_name"] is False and join(F1, name="Other").status_code == 200 and "Aunt Jo" in by_name(OWN))
perms = lambda u: sorted((x[0], x[1]) for x in store._conn.execute(  # noqa: E731
    "SELECT person_id, capability FROM link_permissions WHERE link_id=? AND subject_id=?", (store.get_link(OWN, u)["id"], u)))
check("*** each gets the same: the one card, messages for it, and nothing else ***", perms(F1) == perms(F2) == [(own_me, "messages")]
      and {n for n in by_name(F1)} == {"Aunt Jo", "Pat"} == {n.replace("Uncle Al", "Aunt Jo") for n in by_name(F2)}, f"{perms(F1)} {list(by_name(F1))}")
check("*** nobody gets the AI with it ***", all(appmod._shares.grantor(u, w) is None for u in (F1, F2) for w in ("asks", "chat")))
scr = store.create_profile(OWN, "Records", own_me)
scr = scr["id"] if isinstance(scr, dict) else scr
store.append_event(OWN, appmod.person_scope(own_me), "records", "entry", {"text": "private"})
mine_ = [f"/api/people/{own_me}/{x}" for x in ("events/records", "events/records/rollup?before=99", "history", "history/gameplay", "state/records", "handover", "invites", "holders",
                                               "chats", "turn-games", "keep", "notes/history", "recommendations", "drive-grants")]
mine_ += [f"/api/profiles/{scr}", f"/api/profiles/{scr}/state/records", f"/api/profiles/{scr}/events/records"]
ok_own = [u for u in mine_ if c.get(u, headers=H(OWN)).status_code == 200]
let = [u for u in mine_ if c.get(u, headers=H(F1)).status_code not in (403, 404)]
check("*** nobody can open the sender's records, history, settings, messages, screens or lists with it ***", len(ok_own) == len(mine_) and let == [], f"own {len(ok_own)} of {len(mine_)}; let in: {let}")
inv_now = [i for i in c.get("/api/connect/invites", headers=H(OWN)).json()["invites"] if i["family"]]
check("the sender sees how many joined; joining twice took no second place", len(inv_now) == 1 and inv_now[0]["uses"] == 2, str(inv_now))
aunt = by_name(OWN)["Aunt Jo"]
aunt = aunt["id"] if isinstance(aunt, dict) else aunt
check("*** somebody taken off cannot come back in on the same code ***", c.delete(f"/api/people/{aunt}/link", headers=H(OWN)).status_code == 200
      and join(F1).json()["error"] == "ended" and not links.link_is_active(store.get_link(OWN, F1)))
check("...the others stay", links.link_is_active(store.get_link(OWN, F2)))
fd = fam()
check("*** a new family code turns the old one off ***", join(F3).json()["error"] == "cancelled" and peek(F3, fd["token"])["state"] == "live")
check("a one-person link does not", c.post("/api/connect/invites", json={}, headers=H(OWN)).status_code == 200 and peek(F3, fd["token"])["state"] == "live")
check("*** turned off: nobody else gets in, and who joined stays ***", c.delete(f"/api/connect/invites/{fd['invite']['id']}", headers=H(OWN)).status_code == 200
      and join(F3, fd["token"]).json()["error"] == "cancelled" and links.link_is_active(store.get_link(OWN, F2)))
fe = fam()
store._conn.execute("UPDATE claim_invites SET max_uses=2, uses=1 WHERE id=?", (fe["invite"]["id"],))
store._conn.commit()
check("*** the last place, then no more ***", join(F3, fe["token"], name="Nia").status_code == 200 and join("acct-late", fe["token"]).json()["error"] == "used"
      and store.get_link(OWN, "acct-late") is None)
r = c.post(f"/api/people/{robin}/invites", json={"family": True}, headers=H(OWN)).json()
check("*** handing a person over is still for one login, whatever is asked ***", r["invite"]["max_uses"] == 1 and r["invite"]["family"] is False)
try:
    store.create_invite(OWN, robin, "h" * 64, FUTURE, kind="claim", max_uses=5)
    check("...in the store too", False)
except ValueError:
    check("...in the store too", True)

section("screens may not")
store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_screen_key_1', ?, 'S', ?)", (OSC, NOW))
store._conn.commit()
t4 = c.post(f"/api/people/{robin}/invites", json={}, headers=H(OWN)).json()["token"]
r = c.post("/api/invites/accept", json={"token": t4}, headers={"X-Device-Key": "nk_test_screen_key_1"})
check("*** a screen in a room cannot accept ***", r.status_code == 403 and r.json()["error"] == "screen", r.text)
check("...nor make a link of either kind", c.post(f"/api/people/{osc_me}/invites", json={}, headers={"X-Device-Key": "nk_test_screen_key_1"}).status_code == 403
      and c.post("/api/connect/invites", json={}, headers={"X-Device-Key": "nk_test_screen_key_1"}).status_code == 403)

section("rate limits")
appmod._pair_misses.clear()
codes = [c.post("/api/invites/accept", json={"token": f"wrong{i}" * 8}, headers=H(STR)).status_code for i in range(appmod.PAIR_MAX_MISSES + 1)]
check(f"*** {appmod.PAIR_MAX_MISSES} wrong links, then refused for a while ***", codes[:-1] == [404] * appmod.PAIR_MAX_MISSES and codes[-1] == 429, str(codes))
check("...even with a right one", c.post("/api/invites/accept", json={"token": t4}, headers=H(STR)).status_code == 429)
appmod._pair_misses.clear()
appmod._invite_limit.reset()
codes = [c.post("/api/connect/invites", json={}, headers=H(OWN)).status_code for _ in range(appmod._invite_limit.limit + 1)]
check(f"*** {appmod._invite_limit.limit} links an hour, then 429 ***", codes[:-1] == [200] * appmod._invite_limit.limit and codes[-1] == 429, str(codes))
appmod._invite_limit.reset()

section("*** old links are tidied away; recent dead ones and used ones stay ***")
_db = sqlite3.connect(os.environ["NIMROD_DB"])
_old = (datetime.now(timezone.utc) - timedelta(days=claims.KEEP_DEAD_INVITE_DAYS + 2)).isoformat()
_recent = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
_cols = "id, token_hash, owner_id, person_id, created_at, expires_at, used_at, used_by, cancelled_at, see_people, messages"
for _id, _exp, _used, _canc in [("oldexp", _old, None, None), ("oldcanc", FUTURE, None, _old),
                                ("newexp", _recent, None, None), ("oldused", _old, _old, None)]:
    _db.execute(f"INSERT INTO claim_invites({_cols}) VALUES(?,?,?,?,?,?,?,?,?,1,1)",
                (_id, "h-" + _id, "someone-else", "p-" + _id, _old, _exp, _used, "x" if _used else None, _canc))
_db.commit()
_r = c.post("/api/connect/invites", json={}, headers=H(OWN))
check("(a fresh link is made)", _r.status_code == 200, _r.text)
_left = {r[0] for r in _db.execute("SELECT id FROM claim_invites WHERE id IN ('oldexp','oldcanc','newexp','oldused')")}
_db.close()
check("*** making a link deletes unused links dead for over 30 days (anybody's), keeps a recent one and a used one ***",
      _left == {"newexp", "oldused"}, str(_left))
appmod._invite_limit.reset()

section("the privacy page")
d = c.get("/api/what-we-store").json()
desc = {r["table"]: r["what"] for r in d["stores"]}
check("*** nothing undocumented; the old claims table is gone from the real list ***",
      d["undocumented"] == [] and "person_claims" not in desc and "claim_invites" in desc, str(d["undocumented"]))
check("*** the new columns are described: what you call them, which profile, which connection; what a link shares ***",
      "what you call them" in desc["people"] and "connection" in desc["people"] and "shares" in desc["claim_invites"], desc.get("people"))

section("*** the old claim rows (8908b2c) are carried over once, then the table goes ***")
import db as dbmod  # noqa: E402
mpath = os.path.join(tmp, "migrate.db")
s1 = dbmod.SQLiteStore(mpath)
o_me = s1.ensure_default_person("old-own")
s1.rename_person("old-own", o_me, "Pat2")
nana = s1.create_person("old-own", "Nana")["id"]
kid = s1.create_person("old-own", "Kid")["id"]
s1.put_state("old-own", dbmod.person_scope(nana), "avatar", {"face": "nana chose this"}, 0)
lk = s1.create_link("old-own", "old-acc", created_by="old-acc")
s1.add_link_permission(lk["id"], kid, "messages", "old-acc")
s1._conn.executescript(
    "CREATE TABLE person_claims (person_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, account_id TEXT NOT NULL, "
    "invite_id TEXT NOT NULL, see_people INTEGER NOT NULL DEFAULT 1, messages INTEGER NOT NULL DEFAULT 1, claimed_at TEXT NOT NULL);")
s1._conn.execute("INSERT INTO person_claims VALUES(?,?,?,?,1,1,?)", (nana, "old-own", "old-acc", "inv", NOW))
s1._conn.commit()
s1._conn.close()
s2 = dbmod.SQLiteStore(mpath)            # boot: the migration runs
acc_first = s2.first_person_id("old-acc")
nrow = s2.person_row(nana)
check("*** the table is gone ***", "person_claims" not in s2._table_names())
check("*** Nana's row joined the claimer's own profile; Pat2 keeps 'Nana' as what he calls her ***",
      nrow["home_id"] == acc_first and nrow["made_by"] == "claim" and nrow["call_name"] == "Nana" and nrow["link_id"] == lk["id"], str(nrow))
check("*** the picture the claimer chose came with her ***",
      s2.get_state("old-acc", dbmod.person_scope(acc_first), "avatar")["data"].get("face") == "nana chose this")
acc_rows = {r["home_id"]: r for r in s2.people_rows("old-acc") if r["home_id"]}
check("*** the people she could see are rows on her account now (Pat2 and Kid), and the old switches still work ***",
      set(acc_rows) == {o_me, kid} and s2.may_capability("messages", actor="old-acc", person_id=kid), str(list(acc_rows)))
s2._conn.close()
s3 = dbmod.SQLiteStore(mpath)
check("*** booting again changes nothing ***", len(s3.people_rows("old-acc")) == 3 and s3.person_row(nana)["home_id"] == acc_first)
s3._conn.close()

section("*** I CALL THEM ON ANY CARD (Mike, 2026-10-05): a label on a person you made, and only you see it ***")
appmod._invite_limit.reset()
r = c.put(f"/api/people/{robin}/call-name", json={"name": "Robbie"}, headers=H(OWN))
pr = people(OWN)[robin]
check("*** Pat labels Robin (somebody he made) 'Robbie': his page says Robbie, with the name on the card beside it ***",
      r.status_code == 200 and pr["name"] == "Robbie" and pr["call_name"] == "Robbie" and pr["profile_name"] == "Robin"
      and pr["home"] is True and pr["kind"] == "mine", str(pr))
check("...and his screens and notes for Robin say Robbie too (the name his login knows Robin by)",
      store.get_person(OWN, robin)["name"] == "Robbie" and store.get_person(OWN, robin, profile=True)["name"] == "Robin")
# Somebody holding Robin's card with no label of their own sees the name on the card, never Pat's label.
t_lab = c.post("/api/connect/invites", json={"shares": [me, robin]}, headers=H(OWN)).json()
LAB = "acct-label-check"
pk = c.post("/api/invites/peek", json={"token": t_lab["token"]}, headers=H(LAB)).json()
check("*** a link's first look names the people on it by the names on their cards - 'Robin', never 'Robbie' ***",
      [s["name"] for s in pk["shares"]] == ["Pat", "Robin"] and "Robbie" not in json.dumps(pk), str(pk))
check("...and so does what the link says to Pat himself (his own window: his own names)",
      [s["name"] for s in t_lab["invite"]["shares"]] == ["Pat", "Robbie"], str(t_lab["invite"]))
check("(setup) somebody new connects, and gets Robin's card", c.post("/api/invites/accept", json={"token": t_lab["token"]}, headers=H(LAB)).status_code == 200)
bl = by_name(LAB)
check("*** on their page Robin is 'Robin': Pat's label stays Pat's ***", "Robin" in bl and "Robbie" not in json.dumps(people(LAB)), str(list(bl)))
check("*** they may give Robin a label of their own; Pat's page still says Robbie ***",
      c.put(f"/api/people/{bl['Robin']['id']}/call-name", json={"name": "Rob"}, headers=H(LAB)).status_code == 200
      and by_name(LAB)["Rob"]["profile_name"] == "Robin" and people(OWN)[robin]["name"] == "Robbie")
hl2 = c.get(f"/api/people/{robin}/holders", headers=H(OWN)).json()["holders"]
check("*** Robin's 'Shared with' list names the holder by their own name - not 'Rob' ***",
      len(hl2) >= 1 and "Rob" not in json.dumps(hl2).replace("Robin", ""), str(hl2))
r = c.put(f"/api/people/{me}/call-name", json={"name": "Daddy"}, headers=H(OWN))
check("*** even a label on Pat's own card stays his: the people he is connected with still see 'Pat' ***",
      r.status_code == 200 and "Pat" in by_name(LAB) and "Daddy" not in json.dumps(people(LAB))
      and c.post("/api/invites/peek", json={"token": c.post("/api/connect/invites", json={}, headers=H(OWN)).json()["token"]}).json()["from"] == "Pat")
c.put(f"/api/people/{me}/call-name", json={"name": ""}, headers=H(OWN))
c.delete(f"/api/people/{by_name(LAB)['Pat']['id']}/link", headers=H(LAB))
check("*** cleared: the name on the card shows again ***",
      c.put(f"/api/people/{robin}/call-name", json={"name": ""}, headers=H(OWN)).status_code == 200 and people(OWN)[robin]["name"] == "Robin")

section("*** a label on a person you made carries over when they take it over, and comes back with it ***")
grace = c.post("/api/people", json={"name": "Grace"}, headers=H(OWN)).json()["id"]
c.put(f"/api/people/{grace}/call-name", json={"name": "Gran"}, headers=H(OWN))
gt = c.post(f"/api/people/{grace}/invites", json={}, headers=H(OWN)).json()["token"]
GRA = "acct-grace"
pg = c.post("/api/invites/peek", json={"token": gt}).json()
check("*** the link says Pat set up 'Grace' - not his label for her ***", pg["name"] == "Grace" and "Gran" not in json.dumps(pg), str(pg))
r = c.post("/api/invites/accept", json={"token": gt}, headers=H(GRA))
gra_me = c.get("/api/people", headers=H(GRA)).json()["people"][0]["id"]
check("*** Grace takes it over: her own name is 'Grace', not 'Gran' ***",
      r.status_code == 200 and r.json()["name"] == "Grace" and people(GRA)[gra_me]["name"] == "Grace", r.text)
pgr = people(OWN)[grace]
check("*** Pat's label is the 'I call them' it already was: still 'Gran' on his page, her name beside it ***",
      pgr["name"] == "Gran" and pgr["call_name"] == "Gran" and pgr["profile_name"] == "Grace" and pgr["kind"] == "joined", str(pgr))
c.delete(f"/api/people/{by_name(GRA)['Pat']['id']}/link", headers=H(GRA))
pgr = people(OWN)[grace]
check("*** she stops sharing: the person is Pat's own again - named Grace, and still labelled Gran ***",
      pgr["home"] is True and pgr["name"] == "Gran" and pgr["profile_name"] == "Grace" and pgr["call_name"] == "Gran", str(pgr))

section("Postgres-safe SQL (a review, kept honest by a check)")
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "db.py"), encoding="utf-8").read()
check("*** no SQLite-only syntax crept in (INSERT OR, IFNULL, GROUP_CONCAT, datetime('now')) ***",
      not any(w in src for w in ("INSERT OR ", "IFNULL(", "GROUP_CONCAT", "datetime('now')")))
check("both schema blocks carry every new column", src.count("ADD COLUMN IF NOT EXISTS home_id") == 1
      and all(f'"{col}"' in src for col in ("home_id", "call_name", "source_id", "link_id", "made_by"))
      and "ADD COLUMN IF NOT EXISTS shares" in src)

try:
    shutil.rmtree(tmp, ignore_errors=True)
except Exception:  # noqa: BLE001
    pass

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
