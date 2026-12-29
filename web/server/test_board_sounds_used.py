"""test_board_sounds_used.py - a recording two copied dashboards share is known to be in use (app.py /api/board-sounds/used).

    python test_board_sounds_used.py
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(prefix="nimrod_sounds_used_"), "t.db")
os.environ.pop("DATABASE_URL", None)
os.environ.pop("NIMROD_ENV", None)
from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

PASS, FAIL = 0, 0


def check(name, ok, detail=""):
    global PASS, FAIL
    PASS, FAIL = PASS + bool(ok), FAIL + (not ok)
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok or detail == "" else f"   {detail}"))


c = TestClient(appmod.app)
ANN, BOB = {"X-Dev-User": "acct-ann"}, {"X-Dev-User": "acct-bob"}
TEA = "thank_you-lq3k2a.webm"


def panel(name, data, key=None):
    pid = c.post("/api/profiles", json={"name": name}, headers=ANN).json()["id"]
    mid = key or c.post(f"/api/profiles/{pid}/modules", json={"type": "board"}, headers=ANN).json()["id"]
    assert c.put(f"/api/profiles/{pid}/state/{mid}", json={"data": data, "base_version": 0}, headers=ANN).status_code == 200
    return pid, mid


def used(files, who=ANN, **own):
    return c.post("/api/board-sounds/used", json={"files": files, **own}, headers=who)


board = lambda f: {"boardId": "custom", "board": {"name": "Mine", "cells": [{"id": "a", "word": "Thank you", "sound": {"file": f, "from": "recorded"}}]}}  # noqa: E731
one, m1 = panel("Kitchen", board(TEA))
check("only the asking panel names it: free to go", used([TEA], profile=one, keys=[m1, f"{m1}--board"]).json() == {"used": []})
two, m2 = panel("Kitchen copy", board(TEA))
check("*** a copied dashboard names it too: in use, whichever of the two asks ***", used([TEA], profile=one, keys=[m1]).json()["used"] == [TEA]
      and used([TEA], profile=two, keys=[m2]).json()["used"] == [TEA])
check("the same key on another dashboard is not the asking panel's own", used([TEA], profile="another", keys=[m1]).json()["used"] == [TEA])
c.delete(f"/api/profiles/{two}", headers=ANN)
check("the copy deleted: free again", used([TEA], profile=one, keys=[m1]).json()["used"] == [])
for kind, row in (("a deleted board that can be put back", {"deletedBoard": board("a-1.webm")}), ("a draft", {"boardDraft": board("a-1.webm")["board"]}),
                  ("another board of theirs", {"moreBoards": [board("a-1.webm")["board"]]})):
    p, _ = panel("Another", row, "m--board")
    check(f"in {kind}, on a panel switched to a board: in use", used(["a-1.webm"]).json()["used"] == ["a-1.webm"])
    c.delete(f"/api/profiles/{p}", headers=ANN)
check("*** another login is not told, and does not keep it ***", used([TEA], BOB).json()["used"] == [])
check("*** half of a real name, or a letter for a letter, is not found: a word cannot be read out bit by bit ***",
      used(["you-lq3k2a.webm", "thank_you-lq3k2.webm", "thankxyou-lq3k2a.webm", "k_you-lq3k2a.webm"]).json()["used"] == [])
panel("Words", {"text": f"about {TEA}", "note": "sold-word1.webm", "label": {"name": "sold-word2.webm"}})
check("*** the same letters in somebody's words are not a recording ***", used(["sold-word1.webm", "sold-word2.webm"]).json()["used"] == [])
check("a name that cannot be looked for is said to be in use, so it stays", used(["a%.webm", "caf\u00e9.webm"]).json()["used"] == ["a%.webm", "caf\u00e9.webm"])
check("too many in one question: refused, and the page then deletes nothing", used([f"{i}.webm" for i in range(101)]).status_code == 400)
check("nothing asked, nothing answered", used([]).json() == {"used": []})
print(f"\n{PASS} passed, {FAIL} failed")
sys.exit(1 if FAIL else 0)
