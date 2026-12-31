"""test_setup_again.py - a database that did not answer at start is set up later (db.py PostgresStore), and /api/healthz says how it is.

    py -3.13 test_setup_again.py      (or the server's own venv python)

No Postgres here: its connection pool is a stand-in that can be away, and the setup steps are counted.
"""
import contextlib
import logging
import os
import sys
import tempfile
import threading
import time
import types

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_setup_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import db  # noqa: E402
import app as appmod  # noqa: E402

logging.getLogger("nimrod").setLevel(logging.CRITICAL)
passed = failed = 0


def check(name, ok, detail=""):
    global passed, failed
    passed, failed = passed + bool(ok), failed + (not ok)
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok or detail == "" else f"   {detail}"))


away, waited = True, 0


class Pool:
    check_connection = None

    def __init__(self, **_k):
        self.closed = False

    def wait(self, timeout=0):           # as the real one: it closes the pool when the time runs out
        if away:
            self.closed = True
            raise TimeoutError("away")

    @contextlib.contextmanager
    def connection(self, timeout=30.0):
        global waited
        if self.closed:
            raise RuntimeError("PoolClosed")
        if away:
            waited += timeout            # what the real one would have waited
            raise TimeoutError("away")
        cur = types.SimpleNamespace(execute=lambda *a: None, fetchone=lambda: None, fetchall=lambda: [], rowcount=0)
        yield types.SimpleNamespace(cursor=lambda: contextlib.nullcontext(cur))


sys.modules["psycopg_pool"] = types.SimpleNamespace(ConnectionPool=Pool)
ran, bad = [], set()


class Store(db.PostgresStore):
    def step(self, name):
        with self._tx():                 # as the real ones do
            time.sleep(0.05)
        if name in bad:
            raise RuntimeError(name)
        ran.append(name)

    def _migrate(self): self.step("tables")                    # noqa: E704
    def _migrate_old_claims(self): self.step("claims")         # noqa: E704
    def _tidy_device_keys(self): self.step("keys")             # noqa: E704


def until(fn, s=5):
    end = time.monotonic() + s
    while time.monotonic() < end and not fn():
        time.sleep(0.01)
    return fn()


ALL = ["tables", "claims", "keys"]
print("\n== the database answers at start ==")
away = False
st = Store("x")
check("everything is set up, once", ran == ALL and st.setup_left == [], ran)
st.ping()
time.sleep(0.1)
check("...and not again", ran == ALL)

print("\n== it does not ==")
away, ran = True, []
st = Store("x")
check("*** the site starts all the same, and knows what is left ***", len(st.setup_left) == 3 and ran == [])
check("*** it was held up for one wait, not one for each step ***", waited == db.PostgresStore.SETUP_WAIT_S, waited)
check("*** the pool is still open, for when the database is back ***", not st._pool.closed)
away = False
st.ping()
time.sleep(0.1)
check("not tried again at once", ran == [] and len(st.setup_left) == 3)
st._setup_next = 0
threads = [threading.Thread(target=st.ping) for _ in range(20)]
[t.start() for t in threads]
[t.join() for t in threads]
until(lambda: not st.setup_left)
check("*** later, twenty requests at once: it is set up, one time ***", ran == ALL and st.setup_left == [], ran)
time.sleep(0.1)
st._setup_next = 0
st.ping()
time.sleep(0.1)
check("...and that is the end of it", ran == ALL)

print("\n== one step of it fails ==")
ran, bad = [], {"claims"}
st = Store("x")
check("the others run, and it alone is left", ran == ["tables", "keys"] and st.setup_left == ["_migrate_old_claims"], st.setup_left)
st._setup_next = 0
st.ping()
until(lambda: st._setup_next > 0)
until(lambda: not st._setup_lock.locked())
check("...still, after another try", st.setup_left == ["_migrate_old_claims"] and ran == ["tables", "keys"])
bad, st._setup_next = set(), 0
st.ping()
until(lambda: not st.setup_left)
check("*** and it is done when it can be ***", ran == ["tables", "keys", "claims"], ran)
st = Store("x")
slow = time.monotonic()
st.setup_left, st._setup_next = ["_migrate"], 0
st.ping()
check("no request waits for it", time.monotonic() - slow < 0.04, time.monotonic() - slow)
until(lambda: not st.setup_left)

print("\n== /api/healthz ==")
c = TestClient(appmod.app)
r = c.get("/api/healthz")
check("says that the ended sign-ins can be asked about, and that it is all set up",
      r.status_code == 200 and r.json() == {"ok": True, "db": "up", "engine": "sqlite", "sign_ins": "ok", "setup": "done"}, r.text)
appmod.store._conn.execute("ALTER TABLE ended_sign_ins RENAME TO gone")
appmod.store.setup_left = ["_migrate"]
r = c.get("/api/healthz")
check("*** without that table it says so, with the same status as before ***",
      r.status_code == 200 and r.json()["ok"] is True and r.json()["sign_ins"] == "OperationalError" and r.json()["setup"] == "waiting", r.text)
check("...and no more than the kind of error", "ended" not in r.text and "table" not in r.text, r.text)
appmod.store._conn.execute("ALTER TABLE gone RENAME TO ended_sign_ins")

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
