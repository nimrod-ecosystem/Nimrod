"""test_pair_route.py - the plain page addresses answer, /pair above all (inbox KB, 2026-12-16).

The helper's `connect`, a device set up over USB and a screen's QR code all hand a person <site>/pair?code=...; only
/pair.html was served, so the link answered "Not Found" and the code ran out. Every plain address in PAGE_ALIASES must
serve its page, the same bytes as the .html name.

Run: py -3.13 test_pair_route.py   (from web/server)
"""
import os
import sys
import tempfile
from pathlib import Path

tmp = tempfile.mkdtemp(prefix="nimrod_pair_route_")
os.environ["NIMROD_DB"] = os.path.join(tmp, "pair_route.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
sys.path.insert(0, str(Path(__file__).resolve().parent))

from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

c = TestClient(appmod.app)
passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"  PASS  {name}")
    else:
        failed += 1
        print(f"  FAIL  {name}  {detail}")


r = c.get("/pair?code=ABC123")
page = c.get("/pair.html")
check("*** /pair?code=... answers with the pairing page (the helper's link) ***", r.status_code == 200 and r.content == page.content
      and b"mountPairClaim" in r.content, r.status_code)
check("/pair?c=... (a screen's QR code) too", c.get("/pair?c=9K42QX").status_code == 200)
for path, name in appmod.PAGE_ALIASES.items():
    got, want = c.get(path), c.get("/" + name)
    check(f"{path} serves {name}", got.status_code == 200 and got.content == want.content, got.status_code)
helper = (Path(__file__).resolve().parent.parent / "nimrod_helper" / "nimrod_mcp.py").read_text(encoding="utf-8")
check("the helper's link is one of these addresses", "/pair?code=" in helper and "/pair" in appmod.PAGE_ALIASES)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
