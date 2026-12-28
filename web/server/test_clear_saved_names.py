"""clear_saved_names.py against a scratch database built by the real schema code (db.py SQLiteStore). Made-up names.

    python test_clear_saved_names.py

The Postgres path is checked by the statements it sends (no local Postgres here, as db.py's own header says).
"""
import contextlib
import io
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path

import clear_saved_names as cn
import remove_play_history as rp
from db import SQLiteStore

passed = failed = 0
SECRET = "Examplol"          # in every made-up name below, so one search finds a leak


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


tmp = tempfile.mkdtemp(prefix="nimrod_saved_names_")
said = []


def run(*args):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = cn.main(list(args))
    said.append(out.getvalue() + err.getvalue())
    return code, said[-1]


def build(name):
    path = os.path.join(tmp, name)
    s = SQLiteStore(path)
    u, v = "one@example.org", "two@example.org"
    p, q = s.create_profile(u, "Main")["id"], s.create_profile(v, "Other")["id"]
    ids = {}

    def row(who, pid, key, data):
        assert s.put_state(who, pid, key, data, 0)[0] == "ok"

    def panel(tag, who, pid, type_, data, key="{}"):
        ids[tag] = key.format(s.add_module(pid, type_)["id"])
        row(who, pid, ids[tag], data)
    old = {"series": [f"labs.csv::{SECRET}"], "tables": [f"{SECRET}.csv"], "range": "year", "remote": "https://pc.example.ts.net:8444"}
    item = {"sel": f"data:{SECRET}", "center": "2026-03-01", "zoom": 3}
    panel("dm", u, p, "datamanager", old)
    panel("dm2", v, q, "datamanager", {"tables": [f"{SECRET}.csv"]})
    panel("dm-clean", u, p, "datamanager", {"series": [], "tables": [], "range": "all"})
    panel("switched-away", u, p, "clock", old, key="{}--datamanager")
    row(u, p, "f" * 32 + "--timeline", item)                                 # its panel was removed
    ids["left"] = "f" * 32 + "--timeline"
    panel("tl", u, p, "timeline", item)
    panel("tl-own", u, p, "timeline", {"sel": "own-7", "center": "2026-01-01"})
    panel("other", u, p, "clock", {"tables": [f"{SECRET}"], "note": "another module's"})
    panel("plain", u, p, "clock", {"face": "round"})
    s._conn.close() if hasattr(s, "_conn") else None
    return path, ids


def rows(path):
    c = sqlite3.connect(path)
    out = {k: (json.loads(d), ver, at) for k, d, ver, at in c.execute("SELECT key, data, version, updated_at FROM state")}
    c.close()
    return out


try:
    print("\n-- the count")
    path, ids = build("a.db")
    before = rows(path)
    code, text = run("--sqlite", path)
    check("it counts both kinds, with switched and removed panels in them",
          code == 0 and "Data manager settings: 4, holding names: 3" in text and "Timeline settings: 3, holding a data item: 2" in text
          and "To clear: 5" in text, text)
    check("...a row of the same shape under another key is a check number", "left alone): 1" in text, text)
    check("*** the count changes nothing ***", rows(path) == before and "nothing was changed" in text)

    print("\n-- refusals")
    save = os.path.join(tmp, "back", "a.json")
    check("--apply without --expect changes nothing", run("--sqlite", path, "--apply")[0] == 2 and rows(path) == before)
    check("*** a wrong count changes nothing and leaves no file ***",
          run("--sqlite", path, "--apply", "--expect", "4", "--save", save)[0] == 1 and rows(path) == before and not os.path.exists(save))
    os.makedirs(os.path.join(tmp, "repo", ".git"))
    check("*** the way back is refused inside a git repository ***",
          run("--sqlite", path, "--apply", "--expect", "5", "--save", os.path.join(tmp, "repo", "x", "a.json"))[0] == 1 and rows(path) == before)
    taken = os.path.join(tmp, "taken.json")
    Path(taken).write_text("mine")
    check("...and does not write over a file", run("--sqlite", path, "--apply", "--expect", "5", "--save", taken)[0] == 1
          and Path(taken).read_text() == "mine" and rows(path) == before)

    print("\n-- a failure halfway")
    real, n = cn.write_row, [0]

    def breaks(db, row, data):
        n[0] += 1
        if n[0] == 3:
            raise RuntimeError(f"a row with {SECRET} in it")
        real(db, row, data)
    cn.write_row = breaks
    code, text = run("--sqlite", path, "--apply", "--expect", "5", "--save", save)
    cn.write_row = real
    check("*** it puts every row back and takes its file away ***", code == 1 and n[0] == 3 and rows(path) == before and not os.path.exists(save), text)

    print("\n-- clearing")
    code, text = run("--sqlite", path, "--apply", "--expect", "5", "--save", save)
    after = rows(path)
    hit = [ids[k] for k in ("dm", "dm2", "switched-away", "left", "tl")]
    check("it says how many", code == 0 and "Cleared: 5" in text, text)
    check("*** no name is left in those rows ***", all(SECRET not in json.dumps(after[k][0]) for k in hit))
    check("...every other setting is the same", after[ids["dm"]][0] == {**before[ids["dm"]][0], "series": [], "tables": []}
          and after[ids["dm2"]][0] == {"tables": []} and after[ids["tl"]][0] == {"sel": None, "center": None, "zoom": 3})
    check("...the version went up by one", all(after[k][1] == before[k][1] + 1 for k in hit))
    check("*** no other row was touched ***", {k: r for k, r in after.items() if k not in hit} == {k: r for k, r in before.items() if k not in hit})
    code, text = run("--sqlite", path)
    check("a second count is zero", code == 0 and "To clear: 0" in text, text)
    check("...and clearing again does nothing", run("--sqlite", path, "--apply", "--expect", "0")[0] == 0 and rows(path) == after)

    print("\n-- the way back")
    s = SQLiteStore(path)
    owner = json.loads(Path(save).read_text())
    mine = next(r for r in owner if r["key"] == ids["tl"])
    s.put_state(mine["user_id"], mine["profile_id"], mine["key"], {"sel": "own-1", "zoom": 1}, after[ids["tl"]][1])
    code, text = run("--sqlite", path, "--restore", save)
    back = rows(path)
    check("*** it puts the names back, except where somebody changed the row since ***", code == 0 and "Put back: 4" in text and "left alone: 1" in text
          and all(back[k][0] == before[k][0] for k in hit if k != ids["tl"]) and back[ids["tl"]][0] == {"sel": "own-1", "zoom": 1}, text)

    print("\n-- where the file goes by default")
    was = os.environ.get("LOCALAPPDATA")
    os.environ["LOCALAPPDATA"] = os.path.join(tmp, "local")
    check("in this computer's own app folder", cn.save_place(None).parent == Path(tmp, "local", "Nimrod"))
    os.environ.pop("LOCALAPPDATA") if was is None else os.environ.update(LOCALAPPDATA=was)

    print("\n-- Postgres, by the statements it sends")

    class Cur:
        def __init__(self, changed=1):
            self.sent, self.rowcount, self.changed, self.done = [], 0, changed, False

        def execute(self, sql, params=()):
            self.sent.append(sql)
            if "%" in re.sub(r"%s", "", sql) or sql.count("%s") != len(params):
                raise AssertionError("a % that Postgres's driver would trip on")
            self.rowcount = self.changed if sql.startswith("UPDATE") else -1
            self.done = self.done or sql.startswith("UPDATE")
            self.last = sql

        def fetchall(self):
            if self.last.startswith("SELECT s.key"):
                return [("k1", "datamanager")]
            return [] if self.done else [("u", "p", "k1", json.dumps({"series": [SECRET]}), 7, "datamanager")]

    class Conn:
        def __init__(self, cur):
            self.c, self.log = cur, []

        def cursor(self):
            return self.c

        def commit(self):
            self.log.append("commit")

        def rollback(self):
            self.log.append("rollback")

        def close(self):
            pass

    c = Conn(Cur())
    s = cn.count(rp.PostgresDB("x", connect=lambda dsn, autocommit: c))
    check("*** the count only reads, and ends in a rollback ***", len(s["rows"]) == 1 and c.log == ["rollback"]
          and all(q.startswith(("SELECT", "SET LOCAL")) for q in c.c.sent))
    c = Conn(Cur())
    r = cn.clear(rp.PostgresDB("x", connect=lambda dsn, autocommit: c), 1, os.path.join(tmp, "pg.json"))
    check("clearing is one transaction, with one commit", r["cleared"] == 1 and c.log == ["commit"]
          and not any(q.startswith(("DELETE", "DROP", "INSERT", "ALTER")) for q in c.c.sent))
    c = Conn(Cur(changed=0))
    try:
        cn.clear(rp.PostgresDB("x", connect=lambda dsn, autocommit: c), 1, os.path.join(tmp, "pg2.json"))
        stopped = False
    except rp.Stop:
        stopped = True
    check("*** a row a screen saved meanwhile stops it: rolled back, no file ***",
          stopped and c.log == ["rollback"] and not os.path.exists(os.path.join(tmp, "pg2.json")))

    print("\n-- what it prints")
    keys = [k for k in before] + ["one@example.org", "two@example.org", SECRET]
    check("*** no name, account or row in anything it printed, errors included ***", said and not any(k in t for t in said for k in keys))
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
