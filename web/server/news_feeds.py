"""news_feeds.py - THE NEWS PANEL'S STORIES (row 2.920): public feeds, read here and handed on as headlines with links.

Mike, 2026-12-31: "some sort of news module ... I had mentioned like scraping Reddit or wherever, but you could say like, okay, I want
these topics and not those topics."

*** A FIXED LIST OF ADDRESSES. *** The browser says which topics and which names; it can never say an address, so this cannot be used to
reach anything else from the server. No redirects are followed, a story's link has to be on its own source's site, and a feed is never
kept: a headline, a link, a date, who wrote it and, where the source lets us, its own short summary, in memory only, until the next read.

*** WHOSE WORDS MAY BE SHOWN (each source's own page, read 2026-12-31). ***
  ScienceDaily     "encourages the use of the RSS feeds to augment content on your own site": headline and summary UNCHANGED, "Science Daily"
                   named, a link to the story, no advertising beside them and no charge for them.
  Global Voices    "We welcome you to embed these on your website"; its stories are CC BY 3.0: the author, and a link.
  NASA             generally not under copyright in the US; NASA named as the source, and nothing that suggests it endorses us.
  EFF              CC BY 4.0.
  The Conversation (CC BY-ND), KFF Health News and ProPublica (CC BY-NC-ND): the headline, the source and the link only, no summary.
  GDELT            "unlimited and unrestricted use for any academic, commercial, or governmental use of any kind without fee", with a citation
                   and a link. Headlines from the whole world's news sites, found by name: how a band is followed.
  MusicBrainz      its core data (artists, releases, dates) is CC0. A band's new records.
  NOT USED: Reddit. Its user agreement says "scraping the Services without Reddit's prior written consent is prohibited", and bars making a
  product with its content without a written agreement. NPR: "only for personal noncommercial use or for noncommercial online use by a
  501(c)(3)". BBC and Google News: no current terms found that allow it.

*** ONE AT A TIME FOR GDELT AND MUSICBRAINZ. *** GDELT asks for "one [request] every 5 seconds" and turns an address away when it is asked
more. So names wait in a line (`Line`), one thread works through it, and what it finds is kept for hours and shared by everybody who follows
the same name. A page that asked gets what there is now and `waiting`, and asks again a little later. Nobody's page waits on it.

*** WHAT SOMEBODY FOLLOWS IS NOT KEPT WITH THEM. *** The names come in a posted body, not an address, and are not logged. In memory a name has
its stories beside it and nobody's account. GDELT and MusicBrainz are sent the name, from this server, and nothing about who asked.

*** KIDS. *** `kids` leaves only the feeds marked for them (space, animals, dinosaurs) and no names at all: an open search of the world's
news cannot be vouched for. The page holds back headlines by the words in them as well (word_filter.js).
"""
from __future__ import annotations

import hashlib
import html
import json
import re
import threading
import time
import xml.etree.ElementTree as ET
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

import notes
from identity import current_user

# summary: may its own short summary be shown (above).
SOURCES = {
    "sciencedaily": {"name": "ScienceDaily", "host": "sciencedaily.com", "summary": True},
    "globalvoices": {"name": "Global Voices", "host": "globalvoices.org", "summary": True},
    "nasa": {"name": "NASA", "host": "nasa.gov", "summary": True},
    "conversation": {"name": "The Conversation", "host": "theconversation.com", "summary": False},
    "kff": {"name": "KFF Health News", "host": "kffhealthnews.org", "summary": False},
    "propublica": {"name": "ProPublica", "host": "propublica.org", "summary": False},
    "eff": {"name": "EFF", "host": "eff.org", "summary": False},
}
# The same keys, in the same order, as news.js NEWS_TOPICS (its suite reads this file and checks).
TOPICS = ("world", "politics", "business", "science", "space", "animals", "dinosaurs", "health", "mind", "technology", "environment",
          "education", "arts", "music", "film", "sports", "food", "odd", "investigations")
_SD, _GV, _TC = "https://www.sciencedaily.com/rss/", "https://globalvoices.org/-/topics/", "https://theconversation.com/us/"
# (topic, source, address, for kids too)
FEEDS = (
    ("world", "globalvoices", "https://globalvoices.org/feed/", False),
    ("politics", "conversation", _TC + "politics/articles.atom", False),
    ("business", "conversation", _TC + "business/articles.atom", False),
    ("science", "sciencedaily", _SD + "top/science.xml", False),
    ("space", "sciencedaily", _SD + "space_time.xml", True),
    ("space", "nasa", "https://www.nasa.gov/feeds/iotd-feed/", True),          # the picture of the day, in words
    ("space", "nasa", "https://www.nasa.gov/news-release/feed/", False),       # everything, engineering bulletins and staff awards too
    ("animals", "sciencedaily", _SD + "plants_animals/animals.xml", True),
    ("dinosaurs", "sciencedaily", _SD + "fossils_ruins.xml", True),
    ("health", "sciencedaily", _SD + "top/health.xml", False),
    ("health", "kff", "https://kffhealthnews.org/feed/", False),
    ("mind", "sciencedaily", _SD + "mind_brain.xml", False),
    ("technology", "sciencedaily", _SD + "top/technology.xml", False),
    ("technology", "conversation", _TC + "technology/articles.atom", False),
    ("technology", "eff", "https://www.eff.org/rss/updates.xml", False),
    ("environment", "sciencedaily", _SD + "top/environment.xml", False),
    ("environment", "conversation", _TC + "environment/articles.atom", False),
    ("education", "conversation", _TC + "education/articles.atom", False),
    ("arts", "conversation", _TC + "arts/articles.atom", False),
    ("arts", "globalvoices", _GV + "arts-culture/feed/", False),
    ("music", "globalvoices", _GV + "music/feed/", False),
    ("film", "globalvoices", _GV + "film/feed/", False),
    ("sports", "globalvoices", _GV + "sport/feed/", False),
    ("food", "globalvoices", _GV + "food/feed/", False),
    ("odd", "sciencedaily", _SD + "strange_offbeat.xml", False),
    ("investigations", "propublica", "https://www.propublica.org/feeds/propublica/main", False),
)

AGENT = "nimrod-news/1 (https://nimrodecosystem.com)"       # MusicBrainz asks for a name and an address for the program itself
TIMEOUT = 12.0
FEED_FRESH_S = 3600.0        # ScienceDaily's own feeds say `ttl` 60 minutes; none of the others says less
FEED_RETRY_S = 600.0         # one that did not answer is asked again sooner, but not by every page that opens
FEED_BYTES = 3_000_000       # the biggest today is 0.5 MB (The Conversation carries whole articles); past this it is not a feed we know
OLD_DAYS = 60                # a slow topic (music, film) has a story every few weeks; older than this is not news
# Stories sent for a topic: more than anybody reads at a sitting. With many topics each gets fewer, because the site's traffic is billed past a
# limit: about a hundred in all is some 40 KB, sent only when something in it changed (`mark`). Words only: no picture passes through here.
EACH, EACH_LEAST, ALL_ABOUT = 25, 5, 100
SUMMARY_MAX = 700            # longer is an article, not a summary. Left out whole: a source's words are not cut
NAMES_MAX, NAME_LEN = 12, 60
NAME_FRESH_S = 4 * 3600.0    # a band is in the news a few times a week, not an hour
NAMES_KEPT = 400             # names in memory at once, all accounts together; the one longest unasked goes
GDELT_GAP_S, MB_GAP_S = 6.0, 1.5     # GDELT asks for 5 seconds, MusicBrainz for 1; a little over each
# Turned away: wait this long, and twice as long each time after. MusicBrainz says "currently busy" for a moment at a time (seen 2026-12-31);
# GDELT turns away an address, and for longer.
GDELT_BUSY_S, MB_BUSY_S, BUSY_MAX_S = 120.0, 20.0, 3600.0
ASK_AGAIN_S, ASK_LATER_S = 8, 60     # what a page is told to wait: about one place in the line, and while a provider is turning us away


def tidy(raw) -> str:
    """Words out of a feed: no tags, no entities, one line."""
    t = html.unescape(re.sub(r"<[^>]+>", " ", html.unescape(str(raw or ""))))
    return re.sub(r"\s+", " ", t).strip()


def when(raw) -> datetime | None:
    """A feed's date (RSS's or ISO), in UTC, or None."""
    s = str(raw or "").strip()
    for read in (parsedate_to_datetime, lambda v: datetime.fromisoformat(v.replace("Z", "+00:00"))):
        try:
            d = read(s)
            return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)
        except (TypeError, ValueError, IndexError, OverflowError):
            continue
    return None


def on_site(url: str, host: str) -> bool:
    try:
        p = urlsplit(url)
    except ValueError:
        return False
    h = (p.hostname or "").lower()
    return p.scheme == "https" and not p.username and (h == host or h.endswith("." + host))


def _local(tag) -> str:
    return str(tag).rsplit("}", 1)[-1].lower()


def parse_feed(text: str, source: str) -> list[dict]:
    """RSS or Atom as [{title, url, at, by, summary}], newest first. A document type is refused: no feed here has one, and it is how a
    small file is made to grow without end."""
    if re.search(r"<!(DOCTYPE|ENTITY)", text[:4000], re.I):
        raise ValueError("a feed with a document type")
    src, out = SOURCES[source], []
    for item in ET.fromstring(text.encode("utf-8")).iter():
        if _local(item.tag) not in ("item", "entry"):
            continue
        got = {}
        for c in item:
            k = _local(c.tag)
            if k == "link":
                href = c.get("href")
                if href and c.get("rel", "alternate") != "alternate":
                    continue
                got.setdefault(k, (href or c.text or "").strip())
            elif k == "author":
                got.setdefault("by", tidy(next((x.text for x in c if _local(x.tag) == "name"), c.text)))
            elif k == "creator":
                got.setdefault("by", tidy(c.text))
            elif k in ("title", "description", "summary", "pubdate", "published", "updated"):
                got.setdefault(k, c.text or "")
        title, url = tidy(got.get("title")), got.get("link", "")
        at = when(got.get("pubdate") or got.get("published") or got.get("updated"))
        if not title or not at or not on_site(url, src["host"]):
            continue
        summary = tidy(got.get("description") or got.get("summary")) if src["summary"] else ""
        # "[…]" at the end is a machine's cut of the page and not a summary: NASA's picture of the day came with its page's menu (2026-12-31).
        whole = len(summary) <= SUMMARY_MAX and not re.search(r"\[\s*(…|\.{3})\s*\]$", summary)
        out.append({"title": title, "url": url, "at": at, "by": got.get("by", "")[:120], "summary": summary if whole else ""})
    return sorted(out, key=lambda s: s["at"], reverse=True)


def http_get(url: str, params=None):
    """(status, text). (0, "") when nothing came back or it was too big. Never logs what was asked."""
    import httpx
    try:
        with httpx.stream("GET", url, params=params, timeout=TIMEOUT, follow_redirects=False, headers={"User-Agent": AGENT}) as r:
            body = b""
            for part in r.iter_bytes():
                body += part
                if len(body) > FEED_BYTES:
                    return 0, ""
            return r.status_code, body.decode("utf-8", "replace")
    except httpx.HTTPError:
        return 0, ""


class Feeds:
    """The fixed feeds, each read at most once in `FEED_FRESH_S` however many pages ask."""

    def __init__(self, get=http_get, clock=time.monotonic):
        self.get, self.clock = get, clock
        self._kept: dict[str, dict] = {}
        self._locks = {f[2]: threading.Lock() for f in FEEDS}

    def one(self, feed) -> dict:
        _, source, url, _ = feed
        with self._locks[url]:
            was = self._kept.get(url)
            if was and self.clock() < was["again"]:
                return was
            try:
                status, text = self.get(url)
                stories = parse_feed(text, source) if status == 200 else None
            except Exception:      # noqa: BLE001 - one source's bad day is not everybody's
                stories = None
            ok = stories is not None
            # One that did not answer keeps what it had last time.
            self._kept[url] = {"ok": ok, "stories": stories if ok else (was or {}).get("stories", []),
                               "again": self.clock() + (FEED_FRESH_S if ok else FEED_RETRY_S)}
            return self._kept[url]

    def many(self, feeds) -> list[tuple]:
        if not feeds:
            return []
        with ThreadPoolExecutor(max_workers=6) as pool:
            return list(zip(feeds, pool.map(self.one, feeds)))


# ------------------------------------------------------------------------------------------------ names: bands, and anything else
def clean_name(raw) -> str:
    """A name as it is searched for: letters, digits and what names have in them ("AC/DC", "Guns N' Roses", "P!nk")."""
    t = re.sub(r"[^\w\s&'.!/+$-]", " ", str(raw or ""))
    t = re.sub(r"\s+", " ", t).strip()[:NAME_LEN].strip()
    return t if len(re.sub(r"\W", "", t)) >= 2 else ""


def _in_title(name: str, title: str) -> bool:
    flat = lambda s: re.sub(r"\W+", " ", s.casefold()).strip()      # noqa: E731
    return f" {flat(name)} " in f" {flat(title)} "


def gdelt_ask(name: str):
    # The last month in English. Only headlines that say the name are kept: the index also finds it in the middle of a story on something else.
    return "https://api.gdeltproject.org/api/v2/doc/doc", {"query": f'"{name}" sourcelang:english', "mode": "artlist", "format": "json",
                                                             "maxrecords": "100", "timespan": "1month", "sort": "datedesc"}


def gdelt_read(name: str, text: str, today: date) -> list[dict]:
    out, seen = [], set()
    if not text.strip():
        return out
    for a in json.loads(text).get("articles", []):
        # GDELT writes "Departure , After": the space before a mark is its own, not the paper's.
        title = re.sub(r"\s+([,.:;!?%])", r"\1", tidy(a.get("title")))
        url, flat = str(a.get("url") or ""), re.sub(r"\W+", "", title.casefold())
        try:
            at = datetime.strptime(str(a.get("seendate")), "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
            p = urlsplit(url)
        except ValueError:
            continue
        # One story is carried by many stations under one headline: the newest stands for them all.
        if p.scheme not in ("http", "https") or not p.hostname or flat in seen or not _in_title(name, title):
            continue
        seen.add(flat)
        out.append({"title": title, "url": url, "at": at, "by": "", "summary": "", "source": p.hostname.removeprefix("www.")})
    return out


def mb_ask(name: str, today: date):
    # From half a year back (a record is still new to somebody who has not heard) to a year ahead (as far as they are announced).
    since, until = (today - timedelta(days=182)).isoformat(), (today + timedelta(days=365)).isoformat()
    return "https://musicbrainz.org/ws/2/release-group", {"query": f'artist:"{name}" AND firstreleasedate:[{since} TO {until}]', "fmt": "json", "limit": "25"}


def mb_read(name: str, text: str, today: date) -> list[dict]:
    out = []
    for g in json.loads(text).get("release-groups", []):
        day, gid = str(g.get("first-release-date") or ""), str(g.get("id") or "")
        artists = [str(c.get("name") or "").casefold() for c in g.get("artist-credit", []) if isinstance(c, dict)]
        # A day, not only a year: "2027" is not news of anything. The very name, so "Queen" is not every queen.
        if not re.fullmatch(r"\d{4}-\d\d-\d\d", day) or not re.fullmatch(r"[0-9a-f-]{36}", gid) or name.casefold() not in artists:
            continue
        try:
            at = datetime.fromisoformat(day).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
        kind = str(g.get("primary-type") or "").strip()
        kind = kind if kind in ("Album", "EP", "Single") else "Release"
        live = "live " if "Live" in (g.get("secondary-types") or []) else ""
        out.append({"title": f"{name}: {tidy(g.get('title'))}", "url": f"https://musicbrainz.org/release-group/{gid}", "at": at, "by": "",
                    "summary": "", "source": "MusicBrainz", "release": f"{live}{kind if kind == 'EP' else kind.lower()}", "ahead": at.date() > today})
    return sorted(out, key=lambda s: s["at"], reverse=True)


class Line:
    """One provider's line: a name at a time, `gap` seconds apart, kept `NAME_FRESH_S`. `start=False` (the tests): `step()` by hand."""

    def __init__(self, ask, read, gap, busy=GDELT_BUSY_S, get=http_get, clock=time.monotonic, sleep=time.sleep, start=True, today=lambda: datetime.now(timezone.utc).date()):
        self.ask, self.read, self.gap, self.get, self.clock, self.sleep, self.start, self.today = ask, read, gap, get, clock, sleep, start, today
        self._kept: OrderedDict[str, dict] = OrderedDict()
        self._line: OrderedDict[str, str] = OrderedDict()
        self._lock, self._thread = threading.Lock(), None
        self.busy = busy
        self._busy_until, self._busy_for = 0.0, busy

    def look(self, name: str) -> tuple[str, list[dict]]:
        """('ok' | 'waiting' | 'busy', what there is now). Puts the name in the line when it is due."""
        k = name.casefold()
        with self._lock:
            was = self._kept.get(k)
            if was:
                self._kept.move_to_end(k)
                if self.clock() < was["again"]:
                    return "ok", was["stories"]
            if k not in self._line and len(self._line) < NAMES_KEPT:
                self._line[k] = name
            stories = was["stories"] if was else []
            if self.start and not self._thread:
                self._thread = threading.Thread(target=self._run, daemon=True, name="news-line")
                self._thread.start()
            return ("busy" if self.clock() < self._busy_until else "waiting"), stories

    def step(self) -> float | None:
        """Ask for the next name. How long to wait before another, or None when the line is empty."""
        with self._lock:
            if self.clock() < self._busy_until:
                return self._busy_until - self.clock()
            if not self._line:
                self._thread = None
                return None
            k, name = next(iter(self._line.items()))
        url, params = self.ask(name)
        try:
            status, text = self.get(url, params)
            stories = self.read(name, text, self.today()) if status == 200 else None
        except Exception:      # noqa: BLE001 - what is not JSON is GDELT's way of saying no as well
            stories = None
        with self._lock:
            if stories is None:
                self._busy_until = self.clock() + self._busy_for
                self._busy_for = min(self._busy_for * 2, BUSY_MAX_S)
                self._line.move_to_end(k)      # so one name it will not have does not hold up the rest
                return self.gap
            self._busy_for = self.busy
            self._line.pop(k, None)
            self._kept[k] = {"stories": stories, "again": self.clock() + NAME_FRESH_S}
            self._kept.move_to_end(k)
            while len(self._kept) > NAMES_KEPT:
                self._kept.popitem(last=False)
            return self.gap

    def _run(self):
        while True:
            wait = self.step()
            if wait is None:
                return
            self.sleep(max(wait, self.gap))


# ------------------------------------------------------------------------------------------------ what a page is given
class NewsAsk(BaseModel):
    topics: list[str] = []
    not_topics: list[str] = []
    bands: list[str] = []
    follow: list[str] = []
    kids: bool = False
    have: str = ""      # the `mark` of the answer this page already has


def _names(raw, already=()) -> list[str]:
    out, seen = [], {a.casefold() for a in already}
    for r in raw[:NAMES_MAX * 2]:
        n = clean_name(r)
        if n and n.casefold() not in seen:
            seen.add(n.casefold())
            out.append(n)
    return out[:NAMES_MAX]


def gather(ask: NewsAsk, feeds: Feeds, gdelt: Line, music: Line, now: datetime) -> dict:
    """The stories for these topics and names. A story in a topic somebody does not want is left out, whichever other topic it is in too."""
    no = {t for t in ask.not_topics if t in TOPICS}
    want = [t for t in TOPICS if (t in ask.topics or not any(x in TOPICS for x in ask.topics)) and t not in no]
    # The unwanted topics' feeds are read as well: they are how a story is known to be in one.
    # Except for a kid, whose feeds are three topics and nothing else.
    use = [f for f in FEEDS if (f[0] in want and (f[3] or not ask.kids)) or (f[0] in no and not ask.kids)]
    since, until = now - timedelta(days=OLD_DAYS), now + timedelta(days=1)
    by_url: dict[str, dict] = {}
    quiet: dict[str, bool] = {}
    for (topic, source, _, _), got in feeds.many(use):
        quiet[source] = quiet.get(source, True) and not got["ok"]
        for s in got["stories"]:
            if since <= s["at"] <= until:
                one = by_url.setdefault(s["url"], {**s, "source": SOURCES[source]["name"], "topics": []})
                if topic not in one["topics"]:
                    one["topics"].append(topic)
    each = max(EACH_LEAST, min(EACH, ALL_ABOUT // max(1, len(want))))
    count, out = {}, []
    for s in sorted(by_url.values(), key=lambda x: x["at"], reverse=True):
        if no & set(s["topics"]):
            continue
        # A topic's share is its own: a story also in a full topic still comes in for the other.
        if all(count.get(t, 0) >= each for t in s["topics"]):
            continue
        for t in s["topics"]:
            count[t] = count.get(t, 0) + 1
        out.append(s)
    names = []
    if not ask.kids:
        bands = _names(ask.bands)
        for name, band in [(b, True) for b in bands] + [(f, False) for f in _names(ask.follow, bands)]:
            state, stories = gdelt.look(name)
            found = [{**s, "topics": [], "name": name, "via": "gdelt"} for s in stories if s["at"] >= since][:EACH]
            entry = {"name": name, "band": band, "news": state}
            if band:
                entry["music"], records = music.look(name)
                found += [{**s, "topics": [], "name": name, "via": "musicbrainz"} for s in records]
            names.append({**entry, "found": len(found)})
            out += found
    states = {x for n in names for x in (n["news"], n.get("music"))}
    stories = [{k: v for k, v in {**s, "at": s["at"].isoformat().replace("+00:00", "Z")}.items() if v not in ("", [])} for s in out]
    mark = hashlib.sha256(json.dumps(stories, sort_keys=True).encode()).hexdigest()[:16]
    rest = {"mark": mark, "names": names, "quiet": sorted(SOURCES[k]["name"] for k, v in quiet.items() if v),
            "ask_again_s": ASK_AGAIN_S if "waiting" in states else ASK_LATER_S if "busy" in states else None}
    return rest if mark == ask.have else {**rest, "stories": stories}


# The page asks when it opens, every half hour, when a choice changes, and every 8 seconds while names wait. Twenty in a minute is a loop.
_limit = notes.RateLimit(limit=20, window=60.0)


def make_router(*, feeds=None, gdelt=None, music=None, now=lambda: datetime.now(timezone.utc)) -> APIRouter:
    feeds = feeds or Feeds()
    gdelt = gdelt or Line(gdelt_ask, gdelt_read, GDELT_GAP_S)
    music = music or Line(lambda n: mb_ask(n, now().date()), mb_read, MB_GAP_S, MB_BUSY_S)
    r = APIRouter(prefix="/api/news")

    @r.post("")
    def news(body: NewsAsk, user: str = Depends(current_user)):
        if not _limit.hit(user):
            raise HTTPException(429, "Too many at once. Try again in a minute.")
        return gather(body, feeds, gdelt, music, now())
    return r
