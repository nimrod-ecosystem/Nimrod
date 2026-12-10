"""kiwix_dates.py - THE FIRST JOB KIND: find a date for a research item in the Kiwix copy of Wikipedia, and check it
(note GX point 5, note GZ, rows 2.336 and 2.330).

Mike, 2026-11-27: every fact and quote "should have dates. Even the origins of words", and "We should probably be citing
all of our sources anyway." This proposes a `when` (the field in Code's answers of 2026-11-28, GZ) for an item that has
none, with the article and the sentence it came from as its source.

NO MODEL IS USED IN VERSION 1, ON PURPOSE. A small model can replace `propose` later behind the same check.

*** WHAT THE FIRST TRY TAUGHT (2026-11-28, measured on the 28 history and invention facts against Simple English
Wikipedia). *** The first version took the best sentence sharing two words with the fact and holding a year: 15 of 28
got a date and MOST WERE WRONG (a YouTube channel's 2016 for a Super Soaker fact, a high school's 2002 for Braille), and
its check "confirmed" 13 of them, because the check only re-read the same sentence. A check that repeats the proposal's
own method confirms its mistakes. So now:
  * THE ARTICLE MUST BE ABOUT THE ITEM: a word of its title must be one of the item's own words.
  * THE ITEM'S OWN DATE COMES FIRST. Most dated facts state their year ("In 1905, Frank Epperson..."). That year is the
    claim, and the article must have a sentence about the item holding THE SAME YEAR. The source then backs a date the
    item already gave; it does not invent one (basis "item").
  * With no year in the item, a date found only in the article is proposed with basis "article", needs MIN_SHARED_ALONE
    shared words, and is held for a person or a model: the check never confirms an article-only date by itself.
  * THE CHECK IS INDEPENDENT of the proposal: it reads the article again, and confirms only when the title is about the
    item, the passage is there, it shares enough of the item's words, and the year is in it.
An item with no such sentence gets NO date, and says so: a wrong date on a fact is worse than none.

Kiwix: kiwix-serve on this computer (E:\\Kiwix, chat's 2026-11-27 setup; Simple English Wikipedia, CC BY-SA 4.0). Its
search answers `/search?pattern=...&books.name=<book>&format=xml` with RSS; articles are HTML under `/content/<book>/`.
"""
from __future__ import annotations

import html
import re
import urllib.parse
import urllib.request

# A sentence must share this many of the item's own words (after dropping small words) to count as about the item, when
# the item's own year is also in it. Two, argued: the year already ties the sentence to the item, and three misses short
# sentences that are plainly about it ("The octopus was named in 1758.").
MIN_SHARED = 2
# With no year in the item to match, a sentence must share this many. Four, argued from the first try: at two, common
# words ("first", "university", "school") pulled in sentences about other things entirely.
MIN_SHARED_ALONE = 4
# How many search results are read, best first. Three: the article about the thing is nearly always among the first
# three, and each one read is a request to a small Pi.
READ_RESULTS = 3
LICENCE = 'CC BY-SA 4.0'
TITLE_REVIEW = "the article's title counted as one of the item's words (it is the item's own subject): for a person to review"

STOP = set('''a an the and or but of in on at to for from by with as is are was were be been being it its this that these
those there their they them he she his her we our you your i not no yes than then so such can could will would may might
must have has had do does did one two three four five more most many much some any each other into over under about after
before also only very just like what when where which who whom whose why how all both few own same too off out up down'''.split())

# A year: three or four digits, never part of a bigger number ("100,000 people" is not the year 100; found live 2026-11-28).
# (2026-12-09) The era may be written with dots ("415 C.E.", "621 B.C."): Simple English Wikipedia writes both.
YEAR = re.compile(r'(?<![\d,.$])\b(?:(about|around|circa|c\.|approximately|in the)\s+)?(\d{3,4})(?![,.]\d)(s)?'
                  r'(?:\s*(BCE|BC|AD|CE|B\.C\.E\.|B\.C\.|A\.D\.|C\.E\.))?(?![A-Za-z0-9])', re.I)
# Words after a number that make it a measurement, not a year.
UNIT_AFTER = re.compile(r"\s*(?:-\s*)?(?:°|%|earth\b|days?\b|years?\b(?! ago)|hours?\b|minutes?\b|seconds?\b|people\b|"
                        r"km\b|kilomet|miles?\b|met(?:re|er)s?\b|feet\b|foot\b|kg\b|kilograms?\b|pounds?\b|tonnes?\b|tons?\b|"
                        r"species\b|times\b|million\b|billion\b|thousand\b|degrees?\b|bones?\b|islands?\b|languages?\b|words?\b)", re.I)
CENTURY = re.compile(r'\b(\d{1,2})(?:st|nd|rd|th)\s+century\b(\s+BC|\s+BCE)?', re.I)


def words_of(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z][a-z'-]+", (text or '').lower()) if w not in STOP and len(w) > 2}


def text_of(page_html: str) -> str:
    """An article's readable text: scripts, styles and tags gone, entities decoded, spaces squeezed."""
    s = re.sub(r'(?is)<(script|style|table|sup)[^>]*>.*?</\1>', ' ', page_html or '')
    s = re.sub(r'(?s)<[^>]+>', ' ', s)
    return re.sub(r'\s+', ' ', html.unescape(s)).strip()


def sentences(text: str) -> list[str]:
    return [x.strip() for x in re.split(r'(?<=[.!?])\s+(?=[A-Z0-9"])', text or '') if len(x.strip()) > 20
            and not REFERENCE.search(x)]


# (2026-12-09) A LINE OF THE ARTICLE'S REFERENCES IS NOT EVIDENCE. The rerun of the 287 items confirmed "the 1966 World
# Cup trophy was stolen" from `Retrieved 26 January 2009 . ↑ "1966 FIFA World Cup England"`: a citation's title, not a
# sentence saying anything. The reference list (its "↑" back-links and "Retrieved <date>") is left out of the sentences.
REFERENCE = re.compile(r'↑|\bRetrieved\b|\bArchived from the original\b|\bISBN\b')


def when_in(sentence: str) -> dict | None:
    """The first date in a sentence as a `when`: a century, a decade or a year, with "about" when it says so."""
    c = CENTURY.search(sentence)
    y = YEAR.search(sentence)
    if c and (not y or c.start() <= y.start()):
        n = int(c.group(1))
        bc = bool(c.group(2))
        start, end = (n - 1) * 100 + 1, n * 100
        if bc:
            start, end = -(n * 100), -((n - 1) * 100 + 1)
        f = lambda v: f'-{abs(v):04d}' if v < 0 else f'{v:04d}'
        return {'from': f(start), 'to': f(end), 'precision': 'century', 'about': False}
    while y:
        w = _year_at(sentence, y)
        if w:
            return w
        y = YEAR.search(sentence, y.end())
    return None


def _year_at(sentence: str, y) -> dict | None:
    """The `when` of one YEAR match, judged with the whole sentence around it (the words before a three-digit number
    decide whether it is a year), or None when it is not a year."""
    v = int(y.group(2))
    after = sentence[y.end():y.end() + 24].lower()
    before = sentence[max(0, y.start() - 8):y.start()].lower()
    # *** NOT A YEAR (found by the real run, 2026-11-28): "243 Earth days" was confirmed as the year 243 for two
    # Venus facts. *** A number followed by a unit is a measurement; a three-digit number is a year only with an era
    # (BC, AD) or "in" / "year" / "around" in front of it.
    unit = UNIT_AFTER.match(after)
    three = len(y.group(2)) == 3
    era = bool(y.group(4))
    lead = bool(y.group(1)) or bool(re.search(r'\b(in|year|since|until|by)\s*$', before))
    if unit or (three and not (era or lead)):
        return None
    if 100 <= v <= 2100:
        bc = (y.group(4) or '').upper().replace('.', '') in ('BC', 'BCE')
        about = bool(y.group(1)) and y.group(1).lower() != 'in the'
        if y.group(3):     # "1960s": a decade
            s, e = v, v + 9
            prec = 'decade'
        else:
            s = e = v
            prec = 'year'
        if bc:
            s, e = -e, -s
        f = lambda x: f'-{abs(x):04d}' if x < 0 else f'{x:04d}'
        return {'from': f(s), 'to': f(e), 'precision': prec, 'about': about}
    return None


def years_in(sentence: str) -> set[str]:
    """Every year a sentence names, as `when.from` strings (so '1969', '-0753')."""
    out = set()
    pos = 0
    while True:
        y = YEAR.search(sentence, pos)
        if not y:
            return out
        # (2026-12-09) Judged in the whole sentence: cut at the year, as it was, "in 415" lost its "in" and was no year.
        w = _year_at(sentence, y)
        if w and w['precision'] in ('year', 'decade'):
            out.add(w['from'])
        pos = y.end()


def about_item(title: str, item_text: str) -> bool:
    """Is an article plausibly about the item? A word of its title (not a small word) is one of the item's words."""
    return bool(words_of(title) & words_of(item_text))


def subject_of(title: str, item_text: str) -> bool:
    """(2026-12-10, chat's suggestion in its Suda review, row 2.504) Is the article's title the item's OWN SUBJECT? The
    title (less a trailing "(...)") is written in the item as a name, with its capital: "Hypatia" in Hypatia's item. An
    item that says "alchemy" in passing is not about the article "Alchemy"."""
    t = re.sub(r'\s*\([^)]*\)\s*$', '', title or '').strip()
    if not t or not t[0].isupper() or not words_of(t):
        return False
    return re.search(r'(?<![A-Za-z])' + re.escape(t) + r'(?![a-z])', item_text or '') is not None


def shared_words(item_text: str, sentence: str, title: str = '') -> int:
    """How many of the item's words a sentence shares. The article's title counts as ONE more, only when it is the item's
    own subject (subject_of) and the sentence does not name it already: in Hypatia's article "She was killed in 415" is
    about her though it never says her name. One, not the title's every word: a long title must not carry a sentence."""
    n = len(words_of(item_text) & words_of(sentence))
    if title and subject_of(title, item_text) and not (words_of(title) & words_of(sentence)):
        n += 1
    return n


def best_sentence(item_text: str, article_text: str, claim: dict | None = None, title: str = '') -> tuple[str, dict] | None:
    """The sentence of the article most about the item that holds a date: (sentence, when), or None. With `claim` (the
    item's own date), only a sentence holding that same year counts, and the claim is the date returned. With `title`,
    the article's title may count as one shared word (shared_words)."""
    need = MIN_SHARED if claim else MIN_SHARED_ALONE
    best = None
    for s in sentences(article_text):
        shared = shared_words(item_text, s, title)
        if shared < need:
            continue
        if claim:
            if claim['from'] not in years_in(s):
                continue
            w = claim
        else:
            w = when_in(s)
            if not w:
                continue
        if best is None or shared > best[0]:
            best = (shared, s, w)
    return (best[1], best[2]) if best else None


def names_in(text: str) -> list[str]:
    """The item's names: capitalised words (or runs of them) not starting a sentence, small words left out."""
    names = []
    for m in re.finditer(r'(?<![.!?]\s)(?<!^)\b([A-Z][a-z]{2,}(?:[ -][A-Z][a-z]{2,})*)', text or ''):
        n = m.group(1)
        if n.lower() not in STOP and n not in names:
            names.append(n)
    return names


def query_for(item: dict) -> str:
    """What to search for: the item's names (capitalised words not starting a sentence), then its tags."""
    text = item.get('text') or item.get('word') or ''
    names = names_in(text)
    tags = [t for t in (item.get('tags') or []) if t]
    return ' '.join((names[:2] + tags)[:3]) or ' '.join(sorted(words_of(text))[:4])


class Kiwix:
    """kiwix-serve, on this computer or another device of the team. `get(url) -> str` is injectable for the suite."""

    def __init__(self, base: str = 'http://127.0.0.1:8095', book: str = 'wikipedia_en-simple_all_maxi_2026-09', get=None):
        self.base = base.rstrip('/')
        self.book = book
        self.get = get or (lambda url: urllib.request.urlopen(url, timeout=20).read().decode('utf-8', 'replace'))

    def search(self, words: str) -> list[tuple[str, str]]:
        """[(title, path)] best first."""
        q = urllib.parse.urlencode({'pattern': words, 'books.name': self.book, 'format': 'xml', 'pageLength': READ_RESULTS})
        rss = self.get(f'{self.base}/search?{q}')
        out = []
        for m in re.finditer(r'(?s)<item>.*?<title>(.*?)</title>.*?<link>(.*?)</link>', rss):
            out.append((html.unescape(m.group(1)).strip(), html.unescape(m.group(2)).strip()))
        return out[:READ_RESULTS]

    def article(self, path: str) -> str:
        return text_of(self.get(self.base + path if path.startswith('/') else f'{self.base}/{path}'))


def source_for(title: str, path: str, sentence: str) -> dict:
    slug = urllib.parse.quote(title.replace(' ', '_'))
    return {'title': title, 'publisher': 'Wikipedia (Simple English), read through Kiwix', 'licence': LICENCE,
            'url': f'https://simple.wikipedia.org/wiki/{slug}', 'kiwix_path': path, 'passage': sentence[:400]}


def propose(item: dict, kiwix: Kiwix) -> dict:
    """The job: { when, basis, sources } for an item, or { when: None, reason } when no dated sentence about it is found.
    `basis`: "item" (the item's own year, backed by the article) or "article" (found only in the article: held)."""
    text = item.get('text') or item.get('word') or ''
    claim = when_in(text)
    tried = []
    # The item's names with its tags, then EACH NAME ON ITS OWN, then its tags alone (the first try's search found the
    # Webcam article for the webcam fact only from its tag). Each is one request.
    # (2026-12-09) EACH NAME ALONE was added after the Suda run: Kiwix's search wants every word, so "Hypatia Alexandrian
    # women in science" found nothing while "Hypatia" finds her article first. All 21 Suda items came back "nothing
    # found" without it, and so, probably, did most of the 262 of 2026-11-28. At most four searches (the two names, as
    # query_for keeps): four small requests to a Pi per item, which is cheap beside reading three articles.
    queries = [query_for(item)]
    for n in names_in(item.get('text') or item.get('word') or '')[:2]:
        if n not in queries:
            queries.append(n)
    tags = ' '.join(t for t in (item.get('tags') or [])[:3] if t)
    if tags and tags not in queries:
        queries.append(tags)
    results = []
    for q in queries:
        for r in kiwix.search(q):
            if r not in results:
                results.append(r)
    for title, path in results:
        tried.append(title)
        if not about_item(title, text):
            continue
        hit = best_sentence(text, kiwix.article(path), claim, title)
        if hit:
            sentence, when = hit
            src = source_for(title, path, sentence)
            out = {'when': when, 'basis': 'item' if claim else 'article', 'sources': [src]}
            # Found only because the title counted as a word: every such date waits for a person (chat, row 2.504).
            if shared_words(text, sentence) < (MIN_SHARED if claim else MIN_SHARED_ALONE):
                src['subject_title'] = True
                out['review'] = TITLE_REVIEW
            return out
    return {'when': None, 'nothing': True, 'reason': f'no sentence about it with {"its year" if claim else "a date"} in: '
                                                     f'{", ".join(tried) or "no articles found"}'}


def check_verdict(item: dict, proposal: dict, kiwix: Kiwix) -> dict:
    """The check job's answer: {"agrees": bool}, or {"held": true, "reason"} for a date this check cannot settle (found
    only in an article: a person or a model decides). Never a dispute for something it was not able to judge."""
    if (proposal or {}).get('when') and proposal.get('basis') == 'article':
        return {'held': True, 'reason': 'a date found only in the article, not in the item: for a person or a model'}
    agrees = check(item, proposal, kiwix)
    if agrees and ((proposal.get('sources') or [{}])[0]).get('subject_title'):
        return {'agrees': True, 'review': TITLE_REVIEW}
    return {'agrees': agrees}


def check(item: dict, proposal: dict, kiwix: Kiwix) -> bool:
    """THE SECOND DEVICE'S CHECK, independent of how the date was proposed: the article's title is about the item, the
    passage is still in the article, it shares enough of the item's words, the proposed year is in it, and when the item
    states a year itself, that is the year. An article-only date ("basis": "article") is never confirmed here: it waits
    for a person or a model. No date proposed is never confirmed (nothing to confirm)."""
    w = proposal.get('when')
    src = (proposal.get('sources') or [{}])[0]
    if not w or proposal.get('basis') != 'item' or not src.get('kiwix_path') or not src.get('passage'):
        return False
    text = item.get('text') or item.get('word') or ''
    own = when_in(text)
    if not own or own['from'] != w.get('from'):
        return False
    if not about_item(src.get('title', ''), text):
        return False
    body = kiwix.article(src['kiwix_path'])
    passage = src['passage']
    if passage[:120] not in body:
        return False
    if shared_words(text, passage, src.get('title', '')) < MIN_SHARED:
        return False
    return w['from'] in years_in(passage)
