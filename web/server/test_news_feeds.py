"""The news panel's server side (row 2.920): what is read out of a feed, what is refused, the line for names, and the door.

    py -3.13 test_news_feeds.py

Every answer from outside is made up here: nothing touches the network.
"""
import json
import os
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone

import news_feeds as nf

passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}   {detail}")


NOW = datetime(2026, 12, 31, 12, tzinfo=timezone.utc)


def rss(*items):
    return '<?xml version="1.0"?><rss xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>x</title>' + "".join(
        f"<item><title>{t}</title><link>{u}</link><pubDate>{d}</pubDate><dc:creator>{b}</dc:creator><description>{s}</description></item>"
        for t, u, d, b, s in items) + "</channel></rss>"


D1, D2 = "Wed, 30 Dec 2026 09:13:57 EST", "Tue, 29 Dec 2026 09:13:57 EST"
SD = "https://www.sciencedaily.com/releases/"

print("\n-- reading a feed")
got = nf.parse_feed(rss(("Old &amp; good", SD + "1", D2, "", "Short."), ("New", SD + "2", D1, "Somebody", "&lt;p&gt;Two  words&lt;/p&gt;")), "sciencedaily")
check("newest first, tidied, with who wrote it", [s["title"] for s in got] == ["New", "Old & good"] and got[0]["by"] == "Somebody" and got[0]["summary"] == "Two words", got)
check("its own time zone is read", got[0]["at"] == datetime(2026, 12, 30, 14, 13, 57, tzinfo=timezone.utc), got[0]["at"])
for bad in ("http://www.sciencedaily.com/x", "https://sciencedaily.com.example.org/x", "https://example.org/x", "javascript:alert(1)", "https://a@www.sciencedaily.com/x"):
    check(f"a link that is not on the source's site is dropped: {bad}", nf.parse_feed(rss(("T", bad, D1, "", "")), "sciencedaily") == [])
long = "word " * 300
check("a whole article is not a summary, and is not cut into one", nf.parse_feed(rss(("T", SD + "1", D1, "", long)), "sciencedaily")[0]["summary"] == "")
check("nor is a machine's cut of the page, its menu and all", [s["summary"] for s in nf.parse_feed(rss(("T", SD + "1", D1, "", "Home Search RSS A Year [&#8230;]"), ("U", SD + "2", D1, "", "Words [...]"), ("V", SD + "3", D1, "", "It ends… like this.")), "sciencedaily")] == ["", "", "It ends… like this."])
check("a source that lets us show only its headline gives only that", nf.parse_feed(rss(("T", "https://www.propublica.org/a", D1, "", "Words.")), "propublica")[0]["summary"] == "")
atom = '''<feed xmlns="http://www.w3.org/2005/Atom"><title>f</title><entry><title>Atom one</title><published>2026-12-28T17:05:33Z</published>
<link rel="enclosure" href="https://theconversation.com/pic"/><link rel="alternate" href="https://theconversation.com/one"/><author><name>Ann B, Professor</name></author></entry></feed>'''
a = nf.parse_feed(atom, "conversation")
check("Atom, with its author, and the story's link rather than another", len(a) == 1 and a[0]["url"].endswith("/one") and a[0]["by"] == "Ann B, Professor", a)
try:
    nf.parse_feed('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><rss/>', "nasa"); check("a document type is refused", False)
except ValueError:
    check("a document type is refused", True)

print("\n-- the fixed list")
check("every feed is a known topic and source, on that source's own site", all(t in nf.TOPICS and s in nf.SOURCES and nf.on_site(u, nf.SOURCES[s]["host"]) for t, s, u, _ in nf.FEEDS))
check("every topic has a feed", {f[0] for f in nf.FEEDS} == set(nf.TOPICS))
check("kids: space, animals, and dinosaurs", {f[0] for f in nf.FEEDS if f[3]} == {"space", "animals", "dinosaurs"})

print("\n-- one read for everybody")


class Web:
    def __init__(self, answers=None):
        self.asked, self.answers, self.down = [], answers or {}, False

    def __call__(self, url, params=None):
        self.asked.append((url, params))
        if self.down:
            return 503, "busy"
        a = self.answers.get(url)
        return (200, a) if a is not None else (200, rss())


clock = [0.0]
url_of = {(t, s): u for t, s, u, _ in nf.FEEDS}
both = ("In two", SD + "both", D1, "", "About both.")
web = Web({url_of[("space", "sciencedaily")]: rss(both, ("Only space", SD + "space", D2, "", "")),
           url_of[("odd", "sciencedaily")]: rss(both, ("Only odd", SD + "odd", D2, "", "")),
           "https://www.nasa.gov/feeds/iotd-feed/": rss(("Rocket", "https://www.nasa.gov/r", D1, "A", "Up."), ("Ancient", "https://www.nasa.gov/o", "Tue, 01 Jan 2019 00:00:00 GMT", "", ""))})
feeds = nf.Feeds(get=web, clock=lambda: clock[0])
g = nf.Line(nf.gdelt_ask, nf.gdelt_read, 6, get=web, clock=lambda: clock[0], start=False)
m = nf.Line(lambda n: nf.mb_ask(n, NOW.date()), nf.mb_read, 1.5, get=web, clock=lambda: clock[0], start=False, today=lambda: NOW.date())
ask = lambda **k: nf.gather(nf.NewsAsk(**k), feeds, g, m, NOW)      # noqa: E731
titles = lambda r: [s["title"] for s in r["stories"]]      # noqa: E731
r = ask(topics=["space"])
check("the topics asked for, newest first, nothing ancient", titles(r) == ["In two", "Rocket", "Only space"] or titles(r) == ["Rocket", "In two", "Only space"], titles(r))
check("each says its source and when", all(s["source"] and s["at"].endswith("Z") for s in r["stories"]))
n = len(web.asked)
again = ask(topics=["space"], have=r["mark"])
check("asked again: the feeds are not", len(web.asked) == n)
check("*** nothing new: the stories are not sent again ***", "stories" not in again and again["mark"] == r["mark"])
check("nothing empty is sent, and no picture", all(v not in ("", []) for s in r["stories"] for v in s.values()) and "http" not in " ".join(k for s in r["stories"] for k in s))
r = ask(topics=["space"], not_topics=["odd"])
check("*** a story that is also in a topic not wanted is left out ***", "In two" not in titles(r) and "Only space" in titles(r) and "Only odd" not in titles(r), titles(r))
check("a topic both wanted and not is not wanted", "Only space" not in titles(ask(topics=["space", "odd"], not_topics=["space"])))
check("no topics picked is all of them", {"Only space", "Only odd", "Rocket"} <= set(titles(ask())))
check("a topic nobody has heard of is ignored", {"Only space", "Only odd"} <= set(titles(ask(topics=["nonsense"]))))
web.down, clock[0] = True, nf.FEED_FRESH_S + 1
r = ask(topics=["space"])
check("a source that stops answering keeps what it had, and is named", "Rocket" in titles(r) and r["quiet"] == ["NASA", "ScienceDaily"], r["quiet"])
n = len(web.asked)
ask(topics=["space"])
check("and is not asked again by every page", len(web.asked) == n)
web.down = False

print("\n-- names")
check("names keep what bands have in them", [nf.clean_name(x) for x in ("AC/DC", "Guns N' Roses", "P!nk", 'a" OR sourcelang:any "b', "U2", "x", "()")] == ["AC/DC", "Guns N' Roses", "P!nk", "a OR sourcelang any b", "U2", "", ""],
      [nf.clean_name(x) for x in ("AC/DC", "Guns N' Roses", "P!nk", 'a" OR sourcelang:any "b', "U2", "x", "()")])
GD, MB = nf.gdelt_ask("x")[0], nf.mb_ask("x", NOW.date())[0]
web.answers[GD] = json.dumps({"articles": [
    {"url": "https://www.example.com/a", "title": "The Kites Announce Tour , With Friends", "seendate": "20261230T100000Z", "domain": "example.com"},
    {"url": "https://other.example/b", "title": "The Kites announce tour, with friends", "seendate": "20261229T100000Z", "domain": "other.example"},
    {"url": "https://www.example.com/c", "title": "Ten songs of the year", "seendate": "20261230T100000Z"},
    {"url": "javascript:alert(1)", "title": "The Kites again", "seendate": "20261230T100000Z"},
    {"url": "https://www.example.com/d", "title": "The Kites, undated", "seendate": "yesterday"}]})
gid = "ba673a03-5a61-4c6c-a0c6-6508126451af"
web.answers[MB] = json.dumps({"release-groups": [
    {"id": gid, "title": "Upwind", "first-release-date": "2026-12-01", "primary-type": "Album", "artist-credit": [{"name": "The Kites"}]},
    {"id": gid[:-1] + "0", "title": "Later", "first-release-date": "2027-02-01", "primary-type": "EP", "secondary-types": ["Live"], "artist-credit": [{"name": "The Kites"}]},
    {"id": gid[:-1] + "1", "title": "Only a year", "first-release-date": "2027", "artist-credit": [{"name": "The Kites"}]},
    {"id": gid[:-1] + "2", "title": "Somebody else", "first-release-date": "2026-12-01", "artist-credit": [{"name": "The Kites Tribute"}]}]})
none = dict(topics=["space"], not_topics=["space"])
r = ask(bands=["The Kites"], **none)
check("*** nobody waits: the first answer says it is in the line ***", r["stories"] == [] and r["names"][0]["news"] == "waiting" and r["ask_again_s"] == nf.ASK_AGAIN_S, r)
ask(bands=["the kites"], **none)
check("the same name twice is in the line once", len(g._line) == 1)
check("one at a time, and how long before the next", g.step() == 6 and m.step() == 1.5 and g.step() is None)
r = ask(bands=["The Kites"], **none)
check("*** a band: its headlines, once each, and its new records ***", [s["title"] for s in r["stories"]] == ["The Kites Announce Tour, With Friends", "The Kites: Later", "The Kites: Upwind"], titles(r))
check("a record says what it is, and whether it is out yet", [(s.get("release"), s.get("ahead")) for s in r["stories"][1:]] == [("live EP", True), ("album", False)])
check("the paper is named", r["stories"][0]["source"] == "example.com" and r["ask_again_s"] is None)
r = ask(follow=["The Kites"], **none)
check("followed as anything else: no records", len(r["stories"]) == 1 and "music" not in r["names"][0])
check("*** a kid: no names, and only the feeds for them ***", (lambda k: k["names"] == [] and set(titles(k)) == {"Rocket", "In two", "Only space"})(ask(kids=True, bands=["The Kites"], follow=["x y"])), titles(ask(kids=True)))
r = ask(bands=[f"Band {i}" for i in range(40)], **none)
check("so many names and no more", len(r["names"]) == nf.NAMES_MAX)
g._line.clear(); m._line.clear()

print("\n-- turned away")
web.answers[GD] = "Please limit requests to one every 5 seconds"
ask(follow=["First one", "Second one"], **none)
g.step()
r = ask(follow=["First one"], **none)
check("*** turned away: it says so, and stops asking ***", r["names"][0]["news"] == "busy" and r["ask_again_s"] == nf.ASK_LATER_S and g.step() == nf.GDELT_BUSY_S, r["names"])
check("the one it would not have goes to the back", list(g._line) == ["second one", "first one"])
clock[0] += nf.GDELT_BUSY_S
g.step()
check("and twice as long the next time", g.step() == nf.GDELT_BUSY_S * 2)
clock[0] += nf.GDELT_BUSY_S * 2
web.answers[GD] = ""
g.step()
check("nothing found is an answer, not a refusal", ask(follow=["Second one"], **none)["names"][0]["news"] == "ok" or ask(follow=["First one"], **none)["names"][0]["news"] == "ok")

print("\n-- the door")
os.environ["NIMROD_DB"] = os.path.join(tempfile.mkdtemp(), "news.db")
import app as appmod  # noqa: E402
from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

check("app.py has the door", any(getattr(x, "path", "") == "/api/news" for x in appmod.app.routes) or "/api/news" in appmod.app.openapi()["paths"])
small = FastAPI()
small.include_router(nf.make_router(feeds=feeds, gdelt=g, music=m, now=lambda: NOW))
c = TestClient(small)
os.environ["NIMROD_ENV"] = "prod"
code = c.post("/api/news", json={}).status_code
os.environ["NIMROD_ENV"] = "dev"
check("nobody signed in: refused", code in (401, 403), code)
small.dependency_overrides[nf.current_user] = lambda: "u1"
ok = c.post("/api/news", json={"topics": ["space"]})
check("signed in: the stories", ok.status_code == 200 and len(ok.json()["stories"]) >= 3, ok.text[:200])
check("an address in the body is not a topic", c.post("/api/news", json={"topics": ["https://example.org/feed"], "not_topics": list(nf.TOPICS)}).json()["stories"] == [])
codes = [c.post("/api/news", json={"topics": ["space"]}).status_code for _ in range(25)]
many = nf.Feeds(get=Web({u: rss(*[(f"{t} {i}", f"https://www.{nf.SOURCES[s]['host']}/{t}{i}", D1, "", "") for i in range(40)]) for t, s, u, _ in nf.FEEDS}), clock=lambda: 0)
sent = nf.gather(nf.NewsAsk(), many, g, m, NOW)["stories"]
check("every topic at once: about a hundred, and some of each", 90 <= len(sent) <= 130 and {t for s in sent for t in s["topics"]} == set(nf.TOPICS), len(sent))
check("one topic: its whole share", len(nf.gather(nf.NewsAsk(topics=["world"]), many, g, m, NOW)["stories"]) == nf.EACH)
check("a loop is stopped", codes[-1] == 429 and codes[0] == 200)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
