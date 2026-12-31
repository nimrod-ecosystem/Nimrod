"""ai_pages.py - EVERY MODULE IN PLAIN WORDS, for an AI (or anybody) that reads a page without running its scripts (row 2.891). Beta.
Rules only; app.py serves them at /modules.txt and /modules/<type>.txt. Tested: test_ai_pages.py.

Mike, 2026-12-28: "send an AI in and see what it can figure out about the site." The first one could not list the modules:
the pages that do are drawn by scripts, and it read "Loading the live list".

CHECKED FIRST: modules_catalog.js is the list every page draws from, but it is JavaScript; register.py reads each module's
name, stage and lead from the code, for people who build; alpha_stage.py knows what an owner moved. This joins the three and
keeps no list of its own, so it cannot go stale: what is not in the catalog is not here, and a module in alpha is left out.
TWO SIZES, argued: everything on one page is over 100,000 letters, and the first AI's reader stopped at 40,000. So one line
for each module, and a page of its own for the rest.
"""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

import register

CATALOG = Path(__file__).resolve().parent.parent / "client" / "modules_catalog.js"
HOW_TO = Path(__file__).resolve().parents[2] / "docs" / "modules"          # written for a few modules so far
SITE = "https://nimrodecosystem.com"
CODE = "https://github.com/nimrod-ecosystem/Nimrod/blob/main/docs/modules"
_STR = r"""(?:'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")"""
_FIELD = re.compile(rf"(?:^|[{{,])\s*(type|stage|title|group|use|lead|needs|why|note|id|blurb|label): ({_STR}(?:\s*\+\s*{_STR})*)", re.M)
_USE = re.compile(rf"^  (\w+): \{{ label: ({_STR})", re.M)


def _words(js: str) -> str:
    """Strings joined with +, as the text they make."""
    return "".join(re.sub(r"\\(.)", r"\1", s[1:-1]) for s in re.findall(_STR, js))


def _part(text: str, start: str, end: str) -> str:
    a = text.find(start)
    return text[a:text.find(end, a)] if a >= 0 else ""


def _rows(text: str, first: str) -> list[dict]:
    out: list[dict] = []
    for key, js in _FIELD.findall(text):
        if key == first:
            out.append({})
        if out:
            out[-1].setdefault(key, _words(js))
    return out


def read_catalog(text: str) -> tuple[list[dict], list[dict], dict]:
    """(the modules, the groups, {use: its label}) as modules_catalog.js has them. PURE."""
    bare = register.SKIP.sub(lambda m: "" if m.group(0)[:2] in ("//", "/*") else m.group(0), text)
    return (_rows(_part(bare, "export const CATALOG = [", "\n];"), "type"), _rows(_part(bare, "export const GROUPS = [", "\n];"), "id"),
            {k: _words(v) for k, v in _USE.findall(_part(bare, "export const USE = {", "\n};"))})


@lru_cache(maxsize=1)
def catalog() -> tuple[list[dict], list[dict], dict]:
    mods, groups, uses = read_catalog(CATALOG.read_text(encoding="utf-8"))
    names = {m["type"]: m["title"] for m in register.modules()}
    return [{**m, "title": m.get("title") or names.get(m["type"]) or m["type"]} for m in mods], groups, uses


def shown(moved: dict) -> list[dict]:
    """The modules everybody is offered. `moved`: alpha_stage.py's, what an owner moved."""
    return [m for m in catalog()[0] if (moved.get(m["type"]) or m.get("stage")) != "alpha"]


def list_page(moved: dict) -> str:
    mods, (_, groups, uses) = shown(moved), catalog()
    out = [f"# Every Nimrod module ({len(mods)})", "",
           "A module is one thing a screen can show: photos, a clock, a game. A dashboard holds several. This list is made from the",
           "site's own, so it has what the site has. Almost all of it is beta: working, and still being changed.", "",
           f"- More about one: {SITE}/modules/TYPE.txt, with the word in parentheses, such as {SITE}/modules/clock.txt",
           f"- A person opens one at {SITE}/modules?m=TYPE",
           f"- What an AI can and can't do here: {SITE}/connect_ai.html"]
    for g in groups:
        rows = [m for m in mods if m.get("group") == g["id"]]
        if rows:
            out += ["", f"## {g['title']}", ""]
            out += [f"- {m['title']} ({m['type']}): {m.get('lead', '')} {uses.get(m.get('use'), '')}.".replace(" .", "") for m in rows]
    return "\n".join(out) + "\n"


def module_page(type_: str, moved: dict, ai: str = "") -> str | None:
    """One module, or None when there is no such module on the list. `ai`: what a connected AI may do with it (ai_access.reach)."""
    m = next((x for x in shown(moved) if x["type"] == type_), None)
    if m is None:
        return None
    stage = moved.get(type_) or m.get("stage")
    out = [f"# {m['title']}", "", m.get("lead", ""), ""]
    out += [f"{name}: {m[k]}" for name, k in (("What it needs", "needs"), ("About it", "why"), ("Note", "note")) if m.get(k)]
    out += [f"How it is used: {catalog()[2].get(m.get('use'), '')}", f"Stage: {'signed off' if stage == 'live' else 'beta, still being changed'}",
            f"Open it: {SITE}/modules?m={type_}", "Its settings: in the settings menu (⚙), changed by the person."]
    out += [ai] if ai else []
    if (HOW_TO / f"{type_}.md").is_file():
        out.append(f"How it works, in full: {CODE}/{type_}.md")
    return "\n".join(out + ["", f"Every module: {SITE}/modules.txt"]) + "\n"
