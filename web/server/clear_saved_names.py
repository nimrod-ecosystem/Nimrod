"""Clear the names of picked things that old versions saved with a panel's settings: one time, by Mike. Row 2.870.

The Data manager used to save what was ticked in its settings row, and the Timeline which item was open. A name there
can be a file's or a test's. Picks now stay in the browser (client/modules/data_manager.js `takeOver`, timeline.js
`forgetData`), and a panel clears its own row when it opens. This clears the rows no panel opens: a dashboard nobody
visits, a panel since switched to another module, and what a switched panel left when it was removed.

*** NOTHING HERE RUNS BY ITSELF. *** The app calls it only when one of the site's owners presses a button on
/site_accounts.html (`on_site_...` below; 2027-01-01). Run by hand it counts, and changes nothing, unless it is given
--apply AND --expect with the count it printed. IT PRINTS NUMBERS ONLY: no name, account, dashboard or row, and for an
error from the database only its kind (its words can quote a row).

WHICH ROWS of `state`, by the panel they belong to:
  * the key is the id of a `datamanager` or `timeline` panel on that dashboard; or
  * the key ends in `--datamanager` or `--timeline` (a switched panel; client/arrangement.js `switchKey`); or
  * it is a dashboard's or a module's History (`history`, `history-<id>`: client/home_dashboard.js), whose saved versions
    each hold a copy of those settings. Going back to an old version would bring the names back with it.
WHAT CHANGES in them: `series` and `tables` become empty lists (Data manager); `sel` and `center` become null when `sel`
starts with `data:` (Timeline). Every other setting stays. `version` goes up by one, so open screens fetch the row again.
A row of the same shape under any OTHER key is counted and left alone.

THE WAY BACK. Before clearing, what is about to go is written to a new file on this computer (LOCALAPPDATA/Nimrod, or
--save FILE; not inside a git repository, because it holds the names). --restore FILE puts it back, only in rows nobody
has changed since. Delete the file when it is no longer wanted.

USAGE, from web/server, with the address in the environment and not on the command line, where history keeps it:

    $env:DATABASE_URL = Read-Host "Database address"
    python clear_saved_names.py                          # count only
    python clear_saved_names.py --apply --expect 12
    python clear_saved_names.py --restore FILE
    python clear_saved_names.py --sqlite path/to/nimrod.db     # a SQLite file instead (dev)
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from remove_play_history import Stop, open_db

DM, TL, HIST = "datamanager", "timeline", "history"
# Only rows that could hold a name are read: these are looked for in the JSON text, then checked properly.
MAYBE = ('%"series"%', '%"tables"%', '%data:%')


def names_in(kind: str, data, types=None) -> dict:
    """The part of a settings row to clear, as it is now ({} when there is none). `kind` is DM, TL or HIST (`types`: the
    dashboard's panels, {id: type})."""
    if not isinstance(data, dict):
        return {}
    if kind == HIST:
        new = clean_history(data, types or {})
        return {k: data[k] for k in ("saved", "versions") if k in data and new[k] != data[k]}
    if kind == DM:
        return {k: data[k] for k in ("series", "tables") if data.get(k)}
    if isinstance(data.get("sel"), str) and data["sel"].startswith("data:"):
        return {k: data[k] for k in ("sel", "center") if k in data}
    return {}


def clean_snapshot(snap, types: dict):
    """One saved version ({panel id: its settings}) with the names out. A panel that is gone is told by its settings: both of
    the Data manager's lists, or a Timeline's open `data:` item."""
    if not isinstance(snap, dict):
        return snap
    out = {}
    for key, row in snap.items():
        kind = kind_of(key, types.get(key))
        if not kind and key not in types and isinstance(row, dict):
            kind = DM if isinstance(row.get("series"), list) and isinstance(row.get("tables"), list) else TL
        out[key] = cleared(kind, row) if kind and names_in(kind, row) else row
    return out


def clean_history(data: dict, types: dict) -> dict:
    out = dict(data)
    if isinstance(data.get("saved"), dict):
        out["saved"] = {n: clean_snapshot(s, types) for n, s in data["saved"].items()}
    if isinstance(data.get("versions"), list):
        out["versions"] = [{**v, "snapshot": clean_snapshot(v["snapshot"], types)} if isinstance(v, dict) and "snapshot" in v else v
                           for v in data["versions"]]
    return out


def cleared(kind: str, data: dict, types=None) -> dict:
    """The row with the names out and everything else as it was."""
    if kind == HIST:
        return clean_history(data, types or {})
    out = dict(data)
    for k in names_in(kind, data):
        out[k] = [] if kind == DM else None
    return out


def kind_of(key: str, type_) -> str | None:
    """Whose settings a row is: by its panel's type, or by the ending a switched panel's key has."""
    if type_ in (DM, TL):
        return type_
    if key == HIST or key.startswith(f"{HIST}-"):
        return HIST
    return next((k for k in (DM, TL) if key.endswith(f"--{k}")), None)


def same_shape(data) -> bool:
    """Would a row under some other key be taken for one of these? Lists of words, or an open `data:` item."""
    if not isinstance(data, dict):
        return False
    words = any(isinstance(data.get(k), list) and data[k] and all(isinstance(x, str) for x in data[k])
                for k in ("series", "tables"))
    return words or bool(names_in(TL, data))


def look(db) -> dict:
    """{rows: [the ones to clear], panels: {kind: how many}, named: {kind: how many hold a name}, other, unread}"""
    panels = {DM: 0, TL: 0}
    for key, type_ in db.rows(
            "SELECT s.key, m.type FROM state s LEFT JOIN profile_modules m ON m.id = s.key AND m.profile_id = s.profile_id "
            "WHERE m.type IN (%s, %s) OR s.key LIKE %s OR s.key LIKE %s", (DM, TL, f"%--{DM}", f"%--{TL}")):
        panels[kind_of(key, type_)] += 1
    rows, named, other, unread, panels_of = [], {DM: 0, TL: 0, HIST: 0}, 0, 0, {}
    for user, pid, key, text, version, type_ in db.rows(
            "SELECT s.user_id, s.profile_id, s.key, s.data, s.version, m.type FROM state s "
            "LEFT JOIN profile_modules m ON m.id = s.key AND m.profile_id = s.profile_id "
            "WHERE s.data LIKE %s OR s.data LIKE %s OR s.data LIKE %s", MAYBE):
        kind = kind_of(key, type_)
        try:
            data = json.loads(text)
        except (TypeError, ValueError):
            unread += 1
            continue
        if kind == HIST and pid not in panels_of:
            panels_of[pid] = dict(db.rows("SELECT id, type FROM profile_modules WHERE profile_id = %s", (pid,)))
        types = panels_of.get(pid) if kind == HIST else None
        if kind and names_in(kind, data, types):
            named[kind] += 1
            rows.append({"user_id": user, "profile_id": pid, "key": key, "version": version, "kind": kind, "data": data, "types": types})
        elif not kind and same_shape(data):
            other += 1
    return {"rows": rows, "panels": panels, "named": named, "other": other, "unread": unread}


def count(db) -> dict:
    """`look`, in a transaction that is rolled back: reads only."""
    db.begin()
    try:
        return look(db)
    finally:
        db.rollback()


def report(s: dict) -> str:
    out = [f"Data manager settings: {s['panels'][DM]:,}, holding names: {s['named'][DM]:,}",
           f"Timeline settings: {s['panels'][TL]:,}, holding a data item: {s['named'][TL]:,}",
           f"Saved versions of a dashboard or a module, holding names: {s['named'][HIST]:,}",
           f"To clear: {len(s['rows']):,}",
           f"Check number (the same shape somewhere else, left alone): {s['other']:,}"]
    if s["unread"]:
        out.append(f"Rows that could not be read, left alone: {s['unread']:,}")
    return "\n".join(out)


def save_place(given: str | None) -> Path:
    """Where the way back goes: a new file, not in a git repository (it holds the names)."""
    if given:
        p = Path(given).resolve()
    else:
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home())
        p = base / "Nimrod" / f"saved_names_{datetime.now():%Y%m%d_%H%M%S}.json"
    if any((d / ".git").exists() for d in p.parents):
        raise Stop("The file for the way back would be inside a git repository, and it holds the names. Choose "
                   "another place. Nothing was changed.")
    if p.exists():
        raise Stop("The file for the way back already exists; choose another name. Nothing was changed.")
    return p


def write_row(db, row: dict, data: dict) -> None:
    """One row, only if it is still the version that was read."""
    n = db.execute("UPDATE state SET data = %s, version = version + 1, updated_at = %s "
                   "WHERE user_id = %s AND profile_id = %s AND key = %s AND version = %s",
                   (json.dumps(data), datetime.now(timezone.utc).isoformat(),
                    row["user_id"], row["profile_id"], row["key"], row["version"]))
    if n != 1:
        raise Stop("A screen saved its settings while this ran. Everything was put back; nothing was changed. "
                   "Count again and try once more.")


def way_back(rows: list) -> list:
    """What `restore_rows` needs to put the names back."""
    return [{**{k: r[k] for k in ("user_id", "profile_id", "key", "kind")}, "version": r["version"] + 1,
             "was": names_in(r["kind"], r["data"], r.get("types"))} for r in rows]


def clear_rows(db, rows: list) -> None:
    """Clear the rows `look` found, then look again. Inside the caller's transaction, which a Stop undoes."""
    for r in rows:
        write_row(db, r, cleared(r["kind"], r["data"], r.get("types")))
    left = len(look(db)["rows"])
    if left:
        raise Stop(f"{left:,} still held names after clearing. Everything was put back; nothing was changed.")


def restore_rows(db, saved: list) -> int:
    """Put back what `way_back` kept, in the rows nobody has changed since. Inside the caller's transaction. -> how many."""
    back = 0
    for r in saved:
        got = db.rows("SELECT data FROM state WHERE user_id = %s AND profile_id = %s AND key = %s AND version = %s",
                      (r["user_id"], r["profile_id"], r["key"], r["version"]))
        if got:
            write_row(db, r, {**json.loads(got[0][0]), **r["was"]})
            back += 1
    return back


# ---- the button on /site_accounts.html, for the site's owners (app.py asks who it is, on every request) ------------------------------
# The same count, the same clearing and the same way back, in the site's own database connection, so nobody handles its address. The way back
# is not a file somebody downloads: it holds names from every account. It waits in a table no page can read, KEEP_DAYS long, and then goes: at
# the site's next start, or the next time an owner asks. Every answer is numbers.
# 7 DAYS. FOR: long enough to open the dashboards and see that nothing is wrong. AGAINST: the names stay on the server a week longer; they
# were there for weeks, and the host's own recovery copies hold them for some days whatever is done here.
KEEP_DAYS = 7


class InStore:
    """The open transaction of the site's store (db.py `_tx`), with the two calls used here."""

    def __init__(self, store, cur):
        self._q, self.cur = store._q, cur

    def execute(self, sql, params=()):
        self.cur.execute(self._q(sql.replace("%s", "?")), params)
        return self.cur.rowcount

    def rows(self, sql, params=()):
        self.execute(sql, params)
        return self.cur.fetchall()


def _drop_old(db, now: datetime) -> None:
    db.execute("DELETE FROM saved_names_back WHERE at < %s", ((now - timedelta(days=KEEP_DAYS)).isoformat(),))


def drop_old(store, now: datetime | None = None) -> None:
    with store._tx() as cur:
        _drop_old(InStore(store, cur), now or datetime.now(timezone.utc))


def on_site_count(store, now: datetime | None = None) -> dict:
    """Numbers only. `back`: how many a press of "Put them back" would try, and `until` when that stops being possible."""
    with store._tx() as cur:
        db = InStore(store, cur)
        _drop_old(db, now or datetime.now(timezone.utc))
        s = look(db)
        kept = db.rows("SELECT at, n FROM saved_names_back ORDER BY at")
    return {"to_clear": len(s["rows"]), "data_manager": s["named"][DM], "timeline": s["named"][TL], "versions": s["named"][HIST],
            "check": s["other"], "unread": s["unread"], "back": sum(int(n) for _, n in kept),
            "until": (datetime.fromisoformat(kept[0][0]) + timedelta(days=KEEP_DAYS)).isoformat() if kept else None}


def on_site_clear(store, expect: int, now: datetime | None = None) -> int:
    """Clear them if there are still `expect`, in one transaction with the way back. -> how many. A Stop changes nothing."""
    now = now or datetime.now(timezone.utc)
    with store._tx() as cur:
        db = InStore(store, cur)
        _drop_old(db, now)
        s = look(db)
        if s["other"]:
            raise Stop("Something else on the site looks like these. Nothing was changed. It needs looking at first.")
        if len(s["rows"]) != expect:
            raise Stop(f"The count said {expect:,}; it is {len(s['rows']):,} now. Nothing was changed. Count again.")
        if s["rows"]:
            db.execute("INSERT INTO saved_names_back(id, at, n, body) VALUES(%s, %s, %s, %s)",
                       (uuid.uuid4().hex, now.isoformat(), len(s["rows"]), json.dumps(way_back(s["rows"]))))
            clear_rows(db, s["rows"])
        return len(s["rows"])


def on_site_restore(store, now: datetime | None = None) -> dict:
    """Put back everything still kept, newest first, and let go of the copy."""
    with store._tx() as cur:
        db = InStore(store, cur)
        _drop_old(db, now or datetime.now(timezone.utc))
        kept = [json.loads(b) for (b,) in db.rows("SELECT body FROM saved_names_back ORDER BY at DESC")]
        back = sum(restore_rows(db, saved) for saved in kept)
        db.execute("DELETE FROM saved_names_back")
    return {"back": back, "skipped": sum(len(x) for x in kept) - back}


def clear(db, expect: int, save: str | None = None) -> dict:
    """In one transaction: count again, write the way back, clear, check. Any failure leaves the database as it was
    and takes away the file written here."""
    place = save_place(save)
    wrote = False
    db.begin()
    try:
        s = look(db)
        if len(s["rows"]) != expect:
            raise Stop(f"The count said {expect:,}; it is {len(s['rows']):,} now. Nothing was changed. Count again.")
        if not s["rows"]:
            db.rollback()
            return {"cleared": 0, "saved": None}
        place.parent.mkdir(parents=True, exist_ok=True)
        with open(place, "x", encoding="utf-8") as f:
            wrote = True
            json.dump(way_back(s["rows"]), f)
            f.flush()
            os.fsync(f.fileno())
        clear_rows(db, s["rows"])
        db.commit()
        return {"cleared": len(s["rows"]), "saved": str(place)}
    except BaseException:
        db.rollback()
        if wrote:
            place.unlink(missing_ok=True)
        raise


def restore(db, path: str) -> dict:
    """Put back what a file holds, in the rows nobody has changed since the clearing."""
    saved = json.loads(Path(path).read_text(encoding="utf-8"))
    db.begin()
    try:
        back = restore_rows(db, saved)
        db.commit()
    except BaseException:
        db.rollback()
        raise
    return {"back": back, "skipped": len(saved) - back}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Clear names old versions saved with panel settings (row 2.870). "
                                             "Without --apply it only counts.")
    ap.add_argument("--sqlite", help="a SQLite database file (otherwise DATABASE_URL, then NIMROD_DB)")
    ap.add_argument("--apply", action="store_true", help="clear them (needs --expect)")
    ap.add_argument("--expect", type=int, help="the 'To clear' number the count printed; anything else changes nothing")
    ap.add_argument("--save", help="the new file for the way back (otherwise one in LOCALAPPDATA/Nimrod)")
    ap.add_argument("--restore", metavar="FILE", help="put back what --apply saved in FILE")
    a = ap.parse_args(argv)
    if a.apply and a.restore:
        print("Either --apply or --restore, not both. Nothing was changed.", file=sys.stderr)
        return 2
    if a.apply and a.expect is None:
        print("--apply needs --expect N, the 'To clear' number the count printed. Nothing was changed.", file=sys.stderr)
        return 2
    db = None
    try:
        db = open_db(a.sqlite)
        if a.restore:
            r = restore(db, a.restore)
            print(f"Put back: {r['back']:,}. Changed since, so left alone: {r['skipped']:,}.")
        elif a.apply:
            r = clear(db, a.expect, a.save)
            if r["cleared"]:
                print(f"Cleared: {r['cleared']:,}. The way back is in {r['saved']}\n"
                      "That file holds the names: keep it on this computer, and delete it when it is not needed.")
            else:
                print("Nothing to clear. Nothing was changed.")
        else:
            s = count(db)
            print(report(s))
            print("\nCOUNT ONLY: nothing was changed.")
            if s["rows"]:
                print(f"To clear them: add --apply --expect {len(s['rows'])}")
        return 0
    except Stop as e:
        print(e, file=sys.stderr)
        return 1
    except Exception as e:  # noqa: BLE001 - its words can quote a row or the address, so only its kind is said
        print(f"It stopped on an error ({type(e).__name__}).{' Nothing was changed.' if not (a.apply or a.restore) else ' Count again to see where things stand.'}",
              file=sys.stderr)
        return 1
    finally:
        if db is not None:
            db.close()


if __name__ == "__main__":
    sys.exit(main())
