"""Every module in plain words (ai_pages.py, row 2.891): it has what the catalog has, and leaves alpha out.

    python test_ai_pages.py

A throwaway database. Nothing here reaches a real one.
"""
import os
import re
import sys
import tempfile

os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(), "t.db")
for k in ("DATABASE_URL", "NIMROD_ENV", "NIMROD_SITE_OWNERS"):
    os.environ.pop(k, None)

from fastapi.testclient import TestClient  # noqa: E402
import ai_pages as A  # noqa: E402
import alpha_stage  # noqa: E402
import app as appmod  # noqa: E402

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


mods, groups, uses = A.catalog()
types = [m["type"] for m in mods]
code, _ = alpha_stage.read_catalog(A.CATALOG.read_text(encoding="utf-8"))
check("it reads every module the catalog has, once", sorted(types) == sorted(code) and len(types) > 100, len(types))
bad = [m["type"] for m in mods if not all(m.get(k) for k in ("title", "lead", "needs", "why")) or m.get("use") not in uses
       or m.get("group") not in {g["id"] for g in groups}]
check("each with its words, a group, and how it is used", not bad, bad)

c = TestClient(appmod.app)
r = c.get("/modules.txt")
page = r.text
check("/modules.txt is plain text for anybody, signed out", r.status_code == 200 and r.headers["content-type"].startswith("text/plain"))
hidden = {t for t, s in code.items() if s == "alpha"}
listed = set(re.findall(r"^- .*?\(([a-z0-9_]+)\): ", page, re.M))
check("one line for each module that is not in alpha", listed == set(code) - hidden, set(code) ^ listed)
check("short enough for a reader that stops at 40,000 letters", len(page) < 40000, len(page))

one = c.get("/modules/wordforge.txt").text
check("a module has a page: what it needs, where it opens, and how it is played", all(w in one for w in ("What it needs: ", "/modules?m=wordforge", "docs/modules/wordforge.md")), one)
check("one with no such page of its own does not claim it", "docs/modules" not in c.get("/modules/game_maker.txt").text)
check("no such module: 404, and where the list is", c.get("/modules/nothing_here.txt").status_code == 404 and "/modules.txt" in c.get("/modules/nothing_here.txt").text)
check("the Modules page itself is still the page", "text/html" in c.get("/modules").headers["content-type"])

moved = {"town": "alpha"}
check("*** a module an owner moved to alpha is on neither page ***", "(town)" in page and "(town)" not in A.list_page(moved)
      and A.module_page("town", moved) is None and A.module_page("town", {}))
check("nothing on them is an escape or a joined string left over", not re.search(r"\\'|' \+", page + "".join(A.module_page(t, {}) or "" for t in types)))

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
