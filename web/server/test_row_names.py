"""test_row_names.py - the names the pages give their saved rows, sent to the real server (2026-12-29).

    python test_row_names.py

A page's own suite saves into a pretend store, which takes any name. The server takes letters, numbers, _ and -, 64 at most
(app.py ID_RE), and answers 400 to the rest, so a row with another name is never kept. A panel's named setups were like that
from 2026-11-26 to 2026-12-29. Here the names are read out of the pages' own files and sent.
"""
import os
import re
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_row_names_"), "t.db")
for k in ("DATABASE_URL", "NIMROD_ENV"):
    os.environ.pop(k, None)
from fastapi.testclient import TestClient  # noqa: E402
import ai_access  # noqa: E402
import app as appmod  # noqa: E402

PASS, FAIL = 0, 0


def check(name, ok, detail=""):
    global PASS, FAIL
    PASS, FAIL = PASS + bool(ok), FAIL + (not ok)
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok or detail == "" else f"   {detail}"))


CLIENT = HERE.parent / "client"
FILES = {p: p.read_text(encoding="utf-8") for p in sorted(CLIENT.rglob("*.js")) if "dev" not in p.relative_to(CLIENT).parts[:1]}
c, H = TestClient(appmod.app), {"X-Dev-User": "ann"}
ME = c.get("/api/people", headers=H).json()["people"][0]["id"]
D = c.post("/api/profiles", json={"name": "Home", "person_id": ME}, headers=H).json()["id"]
person, dash = (lambda k: f"/api/people/{ME}/state/{k}"), (lambda k: f"/api/profiles/{D}/state/{k}")


def kept(url, data):
    """Sent, and there when it is asked for again."""
    r = c.put(url, json={"data": data, "base_version": 0}, headers=H)
    got = c.get(url, headers=H)
    return r.status_code == 200 and got.status_code == 200 and got.json()["data"] == data


print("\n== a panel's named setups ==")
src = FILES[CLIENT / "shared_settings.js"]
main, named = (re.search(rf"export const {n} = \([a-z, ]+\) => `([^`]+)`;", src)[1] for n in ("sharedRowKey", "setupRowKey"))
fill = lambda t, **kw: re.sub(r"\$\{(\w+)\}", lambda m: kw[m[1]], t)  # noqa: E731
TYPES = sorted({t for s in FILES.values() for t in re.findall(r"\btype: '([\w-]+)'|\bTYPE = '([\w-]+)'", s) for t in t if t})
check("the modules' types were found", len(TYPES) > 60 and "clock" in TYPES and "module_maker" in TYPES, len(TYPES))
ID = "smy90g0yxhwsu"      # one a page made: s, the time, and four more
check("*** a named setup is kept, for every module ***", not (bad := [t for t in TYPES if not kept(person(fill(named, type=t, id=ID)), {"for": t})]), bad)
check("... and with the longest id the server's own reader takes", len(fill(named, type=max(TYPES, key=len), id="s" * 32)) <= 64)
rows = [fill(main, type=t) for t in TYPES] + [fill(named, type=t, id=i) for t in TYPES for i in (ID, "a")]
check("*** no two of them share a name ***", len(rows) == len(set(rows)), len(rows) - len(set(rows)))
check("the main setup is kept beside it", kept(person(fill(main, type="clock")), {"hour12": True})
      and c.get(person(fill(named, type="clock", id=ID)), headers=H).json().get("data") == {"for": "clock"})

m = c.post(f"/api/profiles/{D}/modules", json={"type": "clock"}, headers=H).json()["id"]
kept(dash(m), {"__setup": ID})
reader = object.__new__(ai_access.AiAccess)
reader.store, reader.person_scope = appmod.store, appmod.person_scope
layers = reader._layers("ann", {"id": D, "person_id": ME}, {"type": "clock", "state_key": m})
check("*** a connected AI reads the setup the panel follows, by the same name ***", {"for": "clock"} in layers, layers)

print("\n== every other name written in the pages ==")
OK = appmod.ID_RE
consts = {}
for s in FILES.values():
    for n, _, v in re.findall(r"\bconst ([A-Z][A-Z0-9_]*)\s*=\s*(['`])([^'`\n]*)\2", s):
        consts.setdefault(n, set()).add(v)
CALL = re.compile(r"\b(?:make(?:Person|User)?(?:State|Events)|(?:person)?(?:S|s)tateURL|(?:person)?(?:E|e)ventsURL)\??\.?\(([^()]*(?:\([^()]*\)[^()]*)*)\)")
names, seen = {}, 0
for p, s in FILES.items():
    here = {n: v for n, _, v in re.findall(r"\bconst ([A-Z][A-Z0-9_]*)\s*=\s*(['`])([^'`\n]*)\2", s)}
    for args in CALL.findall(s):
        for a in (x.strip() for x in args.split(",")):
            if re.fullmatch(r"[A-Z][A-Z0-9_]*", a):
                for v in ({here[a]} if a in here else consts.get(a, ())):
                    names.setdefault(v, set()).add(f"{p.name} {a}")
            elif re.fullmatch(r"'[^']*'|`[^`]*`", a):
                v = re.sub(r"\$\{(\w+)\}", lambda k: next(iter(consts.get(k[1], {"x"}))), a[1:-1])
                names.setdefault(re.sub(r"\$\{[^}]*\}", "x", v), set()).add(p.name)
check("names were found", len(names) > 30 and "settings" in names, len(names))
two = {"nimrod.startingDefaults", "nimrod.deviceId"}      # DEVICE_KEY in three files: the one kiosk.js means is device_panel.js's, and these two stay in the browser
bad = {n: sorted(w) for n, w in names.items() if not OK.match(n) and n not in two}
check("*** the server takes every one ***", not bad, bad)

print(f"\n{PASS} passed, {FAIL} failed")
sys.exit(1 if FAIL else 0)
