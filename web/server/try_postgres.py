"""try_postgres.py - THE DEVICE-KEY TABLE'S NEW COLUMNS ON A REAL POSTGRES, FORWARD AND BACK (2026-12-27).

    python try_postgres.py <the version before: a db.py>     (NIMROD_TRY_PG = a throwaway database's address)

For GitHub's test machines, where a Postgres is started for the run and thrown away. NEVER the live database: it uses
NIMROD_TRY_PG, not DATABASE_URL, and refuses an address that is not this machine's. With no address it does the same on a
SQLite file, so the steps themselves can be tried anywhere.

  1. the version before makes the tables and has a screen in them
  2. the new version starts on them: the columns are there, the screen still gets in
  3. the version before starts again, as a rollback would: old and new screens still work
  4. the new version again: nothing was lost
A migration that fails is only logged by PostgresStore, on purpose, so the columns are looked at, not assumed.
"""
import importlib.util
import json
import os
import sys
import tempfile
from urllib.parse import urlparse

import db as new

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    passed, failed = passed + bool(cond), failed + (not cond)
    print(("PASS  " if cond else "FAIL  ") + name + ("" if cond else f"   {detail}"))


spec = importlib.util.spec_from_file_location("db_before", sys.argv[1])
old = importlib.util.module_from_spec(spec)
sys.modules["db_before"] = old
spec.loader.exec_module(old)

PG = os.environ.get("NIMROD_TRY_PG", "")
if PG and urlparse(PG).hostname not in ("localhost", "127.0.0.1"):
    raise SystemExit("NIMROD_TRY_PG has to be a throwaway database on this machine")
FILE = os.path.join(tempfile.mkdtemp(prefix="nimrod_pg_"), "try.db")
print("on", "Postgres" if PG else "SQLite (no NIMROD_TRY_PG)")


def start(mod):
    return mod.PostgresStore(PG) if PG else mod.SQLiteStore(FILE)


def stop(s):
    s._pool.close() if PG else s._conn.close()


def columns(s):
    with s._tx() as cur:
        cur.execute("SELECT * FROM device_keys WHERE 1=0")
        return {d[0] for d in cur.description}


def add(s, label):
    p = s.create_screen_pairing(label)
    s.claim_screen_pairing(p["code"], "acct-try", None)
    return s.screen_pairing_status(p["code"], p["poll_token"])[1]


NEW = {"firmware", "firmware_want"}
REPORT = {"board": "dial", "target": "dial_wifi", "version": "0.3.7", "slot": 3342336, "failed": ""}

s = start(old)
check("the version before: no such columns", not NEW & columns(s), str(columns(s)))
k1 = add(s, "Den")
check("...and its screen gets in", s.device_key_user(k1) == "acct-try")
stop(s)

s = start(new)
check("*** the new version adds both ***", NEW <= columns(s), str(columns(s)))
check("*** the screen from before still gets in, and is listed ***", s.device_key_user(k1) == "acct-try"
      and [(r["label"], r["firmware"], r["firmware_want"]) for r in s.list_device_keys("acct-try")] == [("Den", None, "")])
kid = s.list_device_keys("acct-try")[0]["id"]
check("a report and a choice are kept", s.device_firmware(k1, REPORT) == "" and s.set_firmware_want("acct-try", kid, "dial_wifi")
      and s.device_firmware(k1, REPORT) == "dial_wifi" and s.list_device_keys("acct-try")[0]["firmware"] == REPORT)
s.device_firmware_settled(k1, "dial_buttons")
check("settling another choice leaves this one", s.device_firmware(k1, REPORT) == "dial_wifi")
s.device_firmware_settled(k1, "dial_wifi")
check("settling this one clears it", s.device_firmware(k1, REPORT) == "")
s.set_firmware_want("acct-try", kid, "dial_wifi")
k2 = add(s, "Hall")
stop(s)

s = start(new)
check("starting the new version twice is fine", NEW <= columns(s) and s.device_key_user(k2) == "acct-try")
stop(s)

s = start(old)
check("*** rolled back: every screen still gets in ***", s.device_key_user(k1) == "acct-try" and s.device_key_user(k2) == "acct-try")
check("*** ...is listed, and can be renamed ***", {r["label"] for r in s.list_device_keys("acct-try")} == {"Den", "Hall"}
      and s.rename_device_key("acct-try", kid, "Study"))
k3 = add(s, "Porch")
check("*** ...and a new one can be added ***", bool(k3) and s.device_key_user(k3) == "acct-try")
stop(s)

s = start(new)
rows = {r["label"]: r for r in s.list_device_keys("acct-try")}
check("*** forward again: nothing was lost ***", set(rows) == {"Study", "Hall", "Porch"}
      and rows["Study"]["firmware"] == REPORT and rows["Study"]["firmware_want"] == "dial_wifi", json.dumps(rows))
stop(s)
print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
