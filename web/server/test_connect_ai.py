"""The page an AI reads to connect itself says what is true, and can be found (row 2.743).

    python test_connect_ai.py

An assistant follows these words exactly, so the address, the tool names, the refusals and the buttons it quotes are held to the
code that has them. It reads the file itself, so the words must be in it and not drawn by a script. No packages needed.
"""
import html
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLIENT = HERE.parent / "client"
passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


def read(p):
    return p.read_text(encoding="utf-8")


raw = read(CLIENT / "connect_ai.html")
page = html.unescape(re.sub(r"<[^>]+>", "", re.sub(r"<!--.*?-->|<(script|style).*?</\1>", "", raw, flags=re.S)))
rules, app, ui = read(HERE / "handoffs.py"), read(HERE / "app.py"), read(CLIENT / "handoffs.js")
path = re.search(r'^PATH = "([^"]+)"', rules, re.M).group(1)
address = f"https://nimrodecosystem.com{path}/mcp"

check("the address is the connector's, everywhere it is written",
      'app.post(handoffs.PATH + "/mcp")' in app and set(re.findall(r"https://\S+/mcp", page)) == {address} and page.count(address) >= 3)
tools = re.findall(r'^    "(\w+)": \("', rules, re.M)
check("it names the tools there are", len(tools) == 3 and all(t in page for t in tools), tools)
access = read(HERE / "ai_access.py")
more = re.findall(r'^    "(\w+)": \("', access, re.M)
check("and the ones a key can be given beside them (row 2.891)", len(more) == 8 and all(f"<code>{t}</code>" in raw for t in more), more)
check("what a key may do is said as the page that makes it says it", all(w in page and w in ui for w in ("The hand-over list only", "Look at my dashboards", "Look, and ask me before each change",
      "Look, and change ordinary things without asking", "It asks every time to take a panel off, to change a setting that lets a panel listen or record, and to add a panel that isn’t on the site’s list of ordinary ones.")))
check("and what it is told while it waits", "Not changed yet" in page and "Not changed yet" in access and "This key may not do that." in page and "This key may not do that." in access)
check("the refusals it explains are the ones the site gives", all(w in page and w in src for w, src in (
    ("This key does not open the hand-over list.", app), ("That name is not on this key.", rules))))
check("the buttons it names are on the page", all(w in page and w in ui for w in ("Make a key", "Take this key back", "Use list_todo when you start, and change_todo when you finish.")))
check("*** the person makes the key and keeps it out of the conversation ***", "do not ask them to paste the key into the conversation" in page and "Do not ask for a password" in page)
check("it says what ChatGPT's website cannot do yet", "Not yet. ChatGPT" in page)
check("found from the front page, the list's page and /llms.txt", all("connect_ai.html" in read(CLIENT / f) for f in ("landing.html", "handoffs.js", "llms.txt")))
check("and from the code's own first pages", all("connect_ai.html" in read(HERE.parents[1] / f) for f in ("AGENTS.md", "claude-setup/README.md")))
check("no search engine is told to stay away", "connect_ai" not in read(CLIENT / "robots.txt") and "connect_ai.html" in read(CLIENT / "sitemap.xml"))
llms = read(CLIENT / "llms.txt")
check("it says what an AI can do with no connection, and both first pages lead there (row 2.891)",
      all(w in raw and w in llms for w in ("/game_maker_ai.txt", "/modules.txt")) and "/modules.txt" in read(CLIENT / "landing.html"))
maker = read(CLIENT / "modules" / "game_maker.js")
# When the Module Maker takes a project from an AI, its own comment stops saying this, and the page has to change with it.
check("what it says of the Module Maker is still so", ("takes no file from an AI yet" in page and "takes no file from an AI yet" in llms) == ("a project from an AI" in read(CLIENT / "modules" / "module_maker.js").split("NOT HERE YET", 1)[-1][:300]))
check("the Game Maker's buttons it names are there", all(w in page and w in maker for w in ("Make a game with an AI", "Paste what it wrote", "Check it")))
check("it says what each part of an item means", all(f"<code>{w}</code>" in raw for w in ("owner", "check", "tell")) and "sends no message to a person" in page)


def words(name):
    t = read(CLIENT / name)
    return len(re.sub(r"<[^>]+>", " ", re.sub(r"<!--.*?-->|<(script|style).*?</\1>", "", t, flags=re.S)).split())


# An AI often reads only what the file says. A page made of scripts gave the first visitor eight words. 100: far above that, far below a real page.
served = {"modules.txt"}                                              # made by ai_pages.py; test_ai_pages.py reads it
named = [u or "landing.html" for u in re.findall(r"\(https://nimrodecosystem\.com/([^)]*)\)", llms)]
thin = [n for n in named if n not in served and words(n) < 100]
check("every page /llms.txt names has its words in it, with no script run", len(named) >= 4 and not thin, thin)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
