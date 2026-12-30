"""The site started while its database is stopped, and the database back later. From web/server, with DATABASE_URL set.

The database was made by the code before `ended_sign_ins`, so the table is really missing until the setting up has run.
"""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from base64 import b64encode

from itsdangerous import TimestampSigner

DB, U = sys.argv[1], "http://127.0.0.1:8970"
os.environ["SESSION_SECRET"] = "throwaway"
cookie = "session=" + TimestampSigner("throwaway").sign(b64encode(json.dumps({"user": "google:ann", "sid": "a1"}).encode())).decode()
bad = 0


def docker(what):
    subprocess.run(["docker", what, DB], check=True, stdout=subprocess.DEVNULL)


def ask(path, signed=False):
    try:
        with urllib.request.urlopen(urllib.request.Request(U + path, headers={"Cookie": cookie} if signed else {}), timeout=100) as r:
            return r.status, r.read().decode()[:200]
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:200]


def table():
    r = subprocess.run(["docker", "exec", DB, "psql", "-U", "postgres", "-tAc", "select to_regclass('ended_sign_ins') is not null"], capture_output=True, text=True)
    return r.stdout.strip() == "t"


def say(name, ok, got):
    global bad
    bad += not ok
    print(f"::{'notice' if ok else 'error'} title={'ok' if ok else 'WRONG'}: {name}::{str(got)[:300]}", flush=True)


say("the database is from before the table", not table(), table())
docker("stop")
t0 = time.time()
site = subprocess.Popen([sys.executable, "-m", "uvicorn", "app:app", "--port", "8970", "--log-level", "warning"], stderr=open("site.log", "w"))
try:
    for _ in range(300):
        try:
            code = ask("/api/version")[0]
            break
        except OSError:
            time.sleep(1)
    say("the site starts with no database", code == 200, f"answered {code} after {time.time() - t0:.0f} s")
    say("...and says so", ask("/api/healthz")[0] == 503, ask("/api/healthz"))
    docker("start")
    for _ in range(60):
        if subprocess.run(["docker", "exec", DB, "pg_isready", "-U", "postgres"], capture_output=True).returncode == 0:
            break
        time.sleep(1)
    t0, seen = time.time(), []
    while time.time() - t0 < 120:
        h, me = ask("/api/healthz"), ask("/api/me", True)[0]
        j = json.loads(h[1])
        now = (h[0], j.get("sign_ins"), j.get("setup"), me)
        if not seen or seen[-1][1:] != now:
            seen.append((round(time.time() - t0), *now))
        if now == (200, "ok", "done", 200):
            break
        time.sleep(3)
    say("it sets itself up, with no restart", seen[-1][1:] == (200, "ok", "done", 200), f"(s after the database was back, health, sign_ins, setup, a signed-in /api/me): {seen}")
    say("the table is there", table(), table())
    say("still well a little later", ask("/api/healthz")[0] == 200 and '"setup":"done"' in ask("/api/healthz")[1], ask("/api/healthz"))
finally:
    site.terminate()
    log = open("site.log").read()
    print(log[-6000:])
    say("what the log said", "finished, after it could not be done at start" in log, " | ".join(x for x in log.splitlines() if "Setting up" in x or "not ready" in x)[:900])
sys.exit(bool(bad))
