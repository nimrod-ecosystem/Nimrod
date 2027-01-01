"""What a sign beside a person's screens says (sign_status.py, GET /api/device/sign/<person>; 2026-12-27).

    py -3.13 test_sign_status.py

Only a status word, never a name; only the account that owns the person may ask; the Do not disturb rule is dnd.js's.
"""
import os
import re
import tempfile

import sign_status as ss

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


M = ss.MINUTE_MS
section("the Do not disturb rule (pure), as dnd.js dndNow")
check("*** on: on ***", ss.dnd_on({"phase": "on", "since": 5}, 10))
check("off, a missing row, and a row that is not a dict: off",
      not ss.dnd_on({"phase": "off"}, 10) and not ss.dnd_on({}, 10) and not ss.dnd_on(None, 10) and not ss.dnd_on("on", 10))
check("*** asking: not on (nobody has answered yet) ***", not ss.dnd_on({"phase": "asking", "setAt": 0}, 10 * M))
check("the warning: not on until its time, then on",
      not ss.dnd_on({"phase": "warning", "startsAt": 1000}, 999) and ss.dnd_on({"phase": "warning", "startsAt": 1000}, 1000))
check("a warning with no time: not on", not ss.dnd_on({"phase": "warning"}, 10**12))
check("*** paused until Done (the default): not on, however long ***",
      not ss.dnd_on({"phase": "paused", "pausedUntil": None}, 10**12) and not ss.dnd_on({"phase": "paused", "pausedUntil": ""}, 10**12))
check("paused with a limit: off through the pause and its warning, on after",
      not ss.dnd_on({"phase": "paused", "pausedUntil": 0}, 2 * M - 1) and ss.dnd_on({"phase": "paused", "pausedUntil": 0}, 2 * M))
check("...with the row's own warning minutes, and an out-of-range one falls back to the default",
      not ss.dnd_on({"phase": "paused", "pausedUntil": 0, "warnMin": 5}, 4 * M) and ss.dnd_on({"phase": "paused", "pausedUntil": 0, "warnMin": 5}, 5 * M)
      and ss.dnd_on({"phase": "paused", "pausedUntil": 0, "warnMin": 999}, 2 * M))
check("an infinite or unreadable warnMin falls back to the default (no error)",
      ss.dnd_on({"phase": "paused", "pausedUntil": 0, "warnMin": float("inf")}, 2 * M)
      and ss.dnd_on({"phase": "paused", "pausedUntil": 0, "warnMin": "x"}, 2 * M))
check("*** warnMin 2.5 rounds up, as JavaScript's Math.round (Python's round would make it 2) ***",
      not ss.dnd_on({"phase": "paused", "pausedUntil": 0, "warnMin": 2.5}, 3 * M - 1) and ss.dnd_on({"phase": "paused", "pausedUntil": 0, "warnMin": 2.5}, 3 * M))
check("several rows: on when any is on", ss.sign_status([{}, {"phase": "on"}], 1) == {"status": "dnd"}
      and ss.sign_status([{}, {"phase": "off"}], 1) == {"status": ""})
check("*** the answer is only the status word ***",
      ss.sign_status({"phase": "on", "by": "someone", "ask": ["x"]}, 1) == {"status": "dnd"} and ss.sign_status({}, 1) == {"status": ""})

section("*** held to dnd.js's own numbers ***")
here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, "..", "client", "dnd.js"), encoding="utf-8").read()
wm = re.search(r"export const WARN_MAX = (\d+);", src)
dd = re.search(r"DND_DEFAULTS = Object\.freeze\(\{ warnMin: (\d+)", src)
check("WARN_MAX matches dnd.js", wm and int(wm.group(1)) == ss.WARN_MAX, wm and wm.group(1))
check("the default warning minutes match dnd.js", dd and int(dd.group(1)) == ss.WARN_MIN_DEFAULT, dd and dd.group(1))
check("the key is dnd.js's", "export const DND_KEY = 'dnd';" in src)
check("dnd.js still turns a paused row on after its warning (the rule copied here)",
      "const at = until + warnMinOf(r) * MINUTE;" in src and "if (r.phase === 'on') return { phase: 'on'" in src)

section("*** the endpoint, end to end ***")
tmp = tempfile.mkdtemp(prefix="nimrod_sign_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "sign_test.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)


def H_(u):
    return {"X-Dev-User": u}


robin = c.post("/api/people", json={"name": "Robin"}, headers=H_("pat")).json()["id"]
appmod.store.create_link("pat", "mike", "pat")        # a grant is for somebody connected (row 2.914)
c.post(f"/api/people/{robin}/drive-grants", json={"subject_id": "mike"}, headers=H_("pat"))
r0 = c.get(f"/api/device/sign/{robin}", headers=H_("pat"))
check("*** nothing on: an empty status ***", r0.status_code == 200 and r0.json() == {"status": ""}, r0.text)
pr = c.put(f"/api/people/{robin}/state/dnd", json={"data": {"phase": "on", "since": 1, "by": "pat"}}, headers=H_("pat"))
r1 = c.get(f"/api/device/sign/{robin}", headers=H_("pat"))
check("*** Do not disturb on: 'dnd', and nothing else in the answer ***",
      pr.status_code == 200 and r1.status_code == 200 and r1.json() == {"status": "dnd"}, f"{pr.text} {r1.text}")
c.put(f"/api/people/{robin}/state/dnd", json={"data": {"phase": "off"}, "base_version": pr.json().get("version", 0)}, headers=H_("pat"))
r2 = c.get(f"/api/device/sign/{robin}", headers=H_("pat"))
check("...and off again", r2.status_code == 200 and r2.json() == {"status": ""}, r2.text)
r3 = c.get(f"/api/device/sign/{robin}", headers=H_("mike"))
r4 = c.get(f"/api/device/sign/{robin}", headers=H_("eve"))
r5 = c.get("/api/device/sign/nosuchperson0", headers=H_("eve"))
check("*** a grantee, a stranger, and a person that does not exist: the same 403 (as the press) ***",
      r3.status_code == 403 and r4.status_code == 403 and r5.status_code == 403 and r4.json() == r5.json() == r3.json(),
      f"{r3.text} {r4.text} {r5.text}")
r6 = c.get("/api/device/sign/bad id!", headers=H_("pat"))
check("a malformed id is refused", r6.status_code in (400, 404, 422), str(r6.status_code))

section("*** whose Do not disturb: anyone on the account (the default), or this person ***")
sam = c.post("/api/people", json={"name": "Sam"}, headers=H_("pat")).json()["id"]
lee = c.post("/api/people", json={"name": "Lee"}, headers=H_("eve")).json()["id"]
ps = c.put(f"/api/people/{sam}/state/dnd", json={"data": {"phase": "on", "since": 1}}, headers=H_("pat"))
a1 = c.get(f"/api/device/sign/{robin}", headers=H_("pat"))
a2 = c.get(f"/api/device/sign/{robin}?who=anyone", headers=H_("pat"))
check("*** another person on the same account turns it on (the default, and asked for) ***",
      ps.status_code == 200 and a1.json() == {"status": "dnd"} and a2.json() == {"status": "dnd"}, f"{ps.text} {a1.text} {a2.text}")
a3 = c.get(f"/api/device/sign/{robin}?who=person", headers=H_("pat"))
check("*** 'person' leaves the others out ***", a3.status_code == 200 and a3.json() == {"status": ""}, a3.text)
c.put(f"/api/people/{sam}/state/dnd", json={"data": {"phase": "off"}, "base_version": ps.json().get("version", 0)}, headers=H_("pat"))
pl = c.put(f"/api/people/{lee}/state/dnd", json={"data": {"phase": "on", "since": 1}}, headers=H_("eve"))
a4 = c.get(f"/api/device/sign/{robin}", headers=H_("pat"))
check("*** a person on a different account does not ***", pl.status_code == 200 and a4.json() == {"status": ""}, f"{pl.text} {a4.text}")
a5 = c.get(f"/api/device/sign/{robin}?who=everybody", headers=H_("pat"))
check("an unknown `who` is refused", a5.status_code == 400, a5.text)

section("*** what the person's own sign says (row 2.858) ***")
js = open(os.path.join(here, "..", "client", "sign_words.js"), encoding="utf-8").read()
check("the key, the length, and the colors are sign_words.js's",
      f"SIGN_KEY = '{ss.SIGN_KEY}'" in js and f"SIGN_SAYS_MAX = {ss.SIGN_SAYS_MAX};" in js
      and tuple(re.findall(r"\{ value: '(\w*)', label: '[^']*', hue", js)) == ss.SIGN_COLORS)
check("a sign's letters: a straight quote, no accent, and a space for what it cannot draw",
      ss.sign_letters("Jos\u00e9\u2019s caf\u00e9\u2026 \u2600 ok") == "Jose's cafe...   ok", ss.sign_letters("Jos\u00e9\u2019s caf\u00e9\u2026 \u2600 ok"))
U = f"/api/device/sign/{robin}"
w0 = c.get(U + "?words=1", headers=H_("pat")).json()
check("*** never chosen: no words, so a Dial keeps its own ***", w0 == {"status": "", "words": None, "colors": ""}, str(w0))
w1 = c.post(U, json={"words": '  dnd "any"  words\n at all '}, headers=H_("pat"))
check("*** typed on a Dial: kept as typed, on one line ***", w1.status_code == 200 and w1.json()["words"] == 'dnd "any" words at all', w1.text)
row = c.get(f"/api/people/{robin}/state/sign", headers=H_("pat")).json()
check("*** in the person's own row, where their screens read it ***", row["data"] == {"words": 'dnd "any" words at all'}, str(row))
c.put(f"/api/people/{robin}/state/sign", json={"data": {"words": "Hi", "colors": "against"}, "base_version": row["version"]}, headers=H_("pat"))
w2 = c.get(U + "?words=1&who=person", headers=H_("pat")).json()
check("*** changed on a screen, a Dial hears it ***", w2 == {"status": "", "words": "Hi", "colors": "against"}, str(w2))
w3 = c.post(U, json={"words": ""}, headers=H_("pat")).json()
check("the colors are kept, and no words is not the same as never chosen", w3 == {"words": "", "colors": "against"}, str(w3))
check("*** a Dial that does not ask is told only the status, as before ***", c.get(U, headers=H_("pat")).json() == {"status": ""})
w4 = c.post(U, json={"colors": "still"}, headers=H_("pat")).json()
check("*** its colors, chosen on a Dial, leave the words ***", w4 == {"words": "", "colors": "still"}, str(w4))
check("nothing sent, or a color there is not, changes nothing", [c.post(U, json=j, headers=H_("pat")).status_code for j in ({}, {"colors": "loud"})] == [400, 400])
check("longer than a sign takes is cut", len(c.post(U, json={"words": "x" * 900}, headers=H_("pat")).json()["words"]) == ss.SIGN_SAYS_MAX)
row = c.get(f"/api/people/{robin}/state/sign", headers=H_("pat")).json()
c.put(f"/api/people/{robin}/state/sign", json={"data": {"words": "Stage", "colors": "still", "lights": {"words": "Tiles", "colors": ""}}, "base_version": row["version"]}, headers=H_("pat"))
w5 = c.get(U + "?words=1", headers=H_("pat")).json()
check("*** the light tiles set apart from the stage: a Dial is told theirs ***", w5 == {"status": "", "words": "Tiles", "colors": ""}, str(w5))
w6 = c.post(U, json={"words": "Typed"}, headers=H_("pat")).json()
row = c.get(f"/api/people/{robin}/state/sign", headers=H_("pat")).json()
check("*** and what is typed on it leaves the stage as it is ***", w6 == {"words": "Typed", "colors": ""}
      and row["data"] == {"words": "Stage", "colors": "still", "lights": {"words": "Typed", "colors": ""}}, f"{w6} {row}")
c.put(f"/api/people/{robin}/state/sign", json={"data": {**row["data"], "lights": None}, "base_version": row["version"]}, headers=H_("pat"))
check("*** together again, the stage's words ***", c.get(U + "?words=1", headers=H_("pat")).json() == {"status": "", "words": "Stage", "colors": "still"})
no = [c.post(f"/api/device/sign/{p}", json={"words": "mine"}, headers=H_(u)) for p, u in ((robin, "mike"), (robin, "eve"), ("nosuchperson0", "eve"))]
check("*** a grantee, a stranger, and nobody: the same 403 ***", all(r.status_code == 403 and r.json() == r3.json() for r in no), str([r.text for r in no]))

print(f"\n{passed} passed, {failed} failed")
raise SystemExit(1 if failed else 0)
