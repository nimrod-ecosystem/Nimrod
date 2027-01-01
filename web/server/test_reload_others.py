"""One login's "Reload all when idle" reaching another login's screens (screen_updates.py, "SOMEBODY ELSE'S SCREENS").

    python test_reload_others.py

What matters most: nothing of a login's screens is reached or seen from another until that login says yes, to that one person; the yes is
theirs alone to give and to take back; and it ends with the connection. Made-up people, a throwaway database.
"""
import os
import tempfile

os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_reload_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402
import screen_updates as su  # noqa: E402

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


c = TestClient(appmod.app)
R = "/api/me/reload"
ROBIN, SAM, LEE = "acct-robin", "acct-sam", "acct-lee"


def req(method, u, path, body=None, **h):
    return c.request(method, path, json=body, headers=h or {"X-Dev-User": u})


for u, n in ((ROBIN, "Robin"), (SAM, "Sam"), (LEE, "Lee")):
    me = req("GET", u, "/api/people").json()["people"][0]["id"]
    req("PATCH", u, f"/api/people/{me}", {"name": n})
for u in (SAM, LEE):
    tok = req("POST", ROBIN, "/api/connect/invites", {}).json()["token"]
    assert req("POST", u, "/api/invites/accept", {"token": tok}).status_code == 200


def page(u):
    return req("GET", u, R + "/screens").json()


def asked(u):
    return req("GET", u, R).json()["ago"] is not None


def let(u, name, on):
    link = next(p["link"] for p in page(u)["people"] if p["name"] == name)
    return req("PUT", u, R + "/let", {"link": link, "on": on})


req("POST", SAM, R + "/here", {"id": "sams1111", "name": "Chrome on Linux", "version": "old00001"})
check("it starts off, for everybody", [(p["name"], p["on"]) for p in page(SAM)["people"]] == [("Robin", False)] and page(ROBIN)["others"] == [], page(SAM))
check("Robin sees both people, and neither one's screens", sorted(p["name"] for p in page(ROBIN)["people"]) == ["Lee", "Sam"])
req("POST", ROBIN, R)
check("*** not allowed: Robin's press does not reach Sam ***", asked(ROBIN) and not asked(SAM))
check("Robin says Sam may: that is about Robin's screens, and Sam's are still Sam's", let(ROBIN, "Sam", True).status_code == 200 and page(ROBIN)["others"] == [])
req("POST", ROBIN, R)
check("*** ...and Robin's press still does not reach Sam ***", not asked(SAM))
let(ROBIN, "Sam", False)
link = page(SAM)["people"][0]["link"]
check("*** a third login cannot use their connection ***", req("PUT", LEE, R + "/let", {"link": link, "on": True}).status_code == 404)
appmod.store._conn.execute("INSERT INTO device_keys(key, user_id, label, created_at) VALUES('nk_test_sams_wall', ?, 'Den', 1)", (SAM,))
appmod.store._conn.commit()
KEY = {"X-Device-Key": "nk_test_sams_wall"}
check("*** a screen in a room cannot allow it, and is not told who is connected ***", req("PUT", SAM, R + "/let", {"link": link, "on": True}, **KEY).status_code == 403 and "people" not in req("GET", SAM, R + "/screens", **KEY).json())

check("Sam allows Robin", let(SAM, "Robin", True).status_code == 200 and page(SAM)["people"][0]["on"] is True)
o = page(ROBIN)["others"]
check("*** Robin sees Sam's screens, by name, with no id ***", len(o) == 1 and o[0]["name"] == "Sam" and {s["name"] for s in o[0]["screens"]} == {"Den", "Chrome on Linux"} and not any("id" in s for s in o[0]["screens"]), o)
check("Sam does not see Robin's, and Lee sees nobody's", page(SAM)["others"] == [] and page(LEE)["others"] == [])
req("POST", ROBIN, R)
check("*** allowed: Robin's press reaches Sam's screens, and not Lee's ***", asked(SAM) and not asked(LEE))
check("*** Reload now stays with Sam ***", req("POST", ROBIN, R + "/now", {"id": "b:sams1111"}).status_code == 404)
req("PUT", SAM, R + "/auto", {"auto": "all", "hour": 4})
req("POST", ROBIN, R)
check("Sam's own night choice is not touched by a press", req("GET", SAM, R).json()["auto"] == "all")
codes = [req("POST", ROBIN, R).status_code for _ in range(su.OTHERS_LIMIT + 3)]
before = req("GET", SAM, R).json()["ago"]
req("POST", ROBIN, R)
check("*** a stuck button stops reaching Sam, and still reaches Robin's own ***", set(codes) == {200} and req("GET", SAM, R).json()["ago"] >= before and req("GET", ROBIN, R).json()["ago"] <= before)
check("*** Sam takes it back: nothing is seen any more ***", let(SAM, "Robin", False).status_code == 200 and page(ROBIN)["others"] == [])
let(SAM, "Robin", True)
card = next(p["id"] for p in req("GET", SAM, "/api/people").json()["people"] if p["name"] == "Robin")
check("*** the connection ends: so does this ***", req("DELETE", SAM, f"/api/people/{card}/link").status_code == 200 and page(ROBIN)["others"] == [] and [p["name"] for p in page(ROBIN)["people"]] == ["Lee"])

print(f"\n{passed} passed, {failed} failed")
raise SystemExit(1 if failed else 0)
