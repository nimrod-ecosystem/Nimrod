"""verse_pack.py - THE BIBLE VERSES THE SITE SHOWS, COPIED OUT OF THE BIBLE'S OWN FILE (row 2.714).

    py -3.13 web/tools/verse_pack.py E:/nimrod_downloads/ebible_engDRA            check the pack against the Bible
    py -3.13 web/tools/verse_pack.py E:/nimrod_downloads/ebible_engDRA --write    write the pack again from it

Mike, 2026-12-26: "you should be storing like the Bible verses as we would any sort of quotes or data". So a verse is an item in a
research pack (web/client/research/, nimrod.research.v1), read through research_index.js like a fact or a quote.

THE WORDS ARE NEVER TYPED. PICKS below says which verses, and this copies each one, whole, from the file; so changing a verse is
changing PICKS and running this. A verse counts as `verified` because both of eBible.org's copies (the one-verse-a-line file and the
web pages) say the same words, letter for letter; a verse where they differ stops the run.

THE BIBLE: Douay-Rheims, the 1899 American Edition, public domain (https://ebible.org/details.php?id=engDRA). The folder holds
engDRA_vpl.zip opened as vpl/ and engDRA_html.zip opened as html/, both from https://ebible.org/Scriptures/.

HOW THEY WERE CHOSEN: each stands on its own when it is the only one on a screen. Left out: a verse that stops in the middle of a
sentence and makes no sense alone, one with a slip in the file ("The ford is compassionate"), and one that is only about anger or
death. 366, so none comes round twice in a year. The ids run through the themes in turn, and the verse of the day goes in id order, so a
week is a mix.

THE PSALMS ARE NUMBERED AS THIS BIBLE NUMBERS THEM, which is one behind most Bibles for most of the book: its Psalm 22 is the one
most people know as 23. The reference says both.
"""
from __future__ import annotations

import html
import json
import re
import sys
from pathlib import Path

import verse_more
import verse_world

MORE_FILE = Path(__file__).resolve().parents[1] / 'client' / 'verse_more.json'
PACK = Path(__file__).resolve().parents[1] / 'client' / 'research' / 'verses__douay-rheims.json'
BIBLE = 'Douay-Rheims'          # didyouknow.js DYK_BIBLES has this name exactly
MADE_ON = '2026-12-26'

# Theme: the verses, by the file's own book codes. A theme is a tag, so "Which topics" can ask for it.
PICKS = {
    'creation': '''GEN 1:1, GEN 1:3, GEN 1:27, GEN 1:31, GEN 8:22, GEN 9:13, JOB 12:7, JOB 12:10, JOB 38:4, JOB 38:7, PSA 8:4,
        PSA 18:2, PSA 23:1, PSA 32:6, PSA 94:5, PSA 103:24, PSA 146:4, PSA 146:8, ECC 1:7, ECC 3:1, ECC 3:11,
        ISA 40:26, WIS 13:5, SIR 43:12, JOH 1:3, SOL 2:12, DAN 3:63, DAN 3:78''',
    'comfort': '''PSA 22:1, PSA 22:4, PSA 22:6, PSA 26:1, PSA 26:14, PSA 33:19, PSA 45:2, PSA 54:23, PSA 90:1, PSA 90:4,
        PSA 90:11, PSA 120:1, PSA 120:2, PSA 120:8, PSA 146:3, DEU 31:6, JOS 1:9, ISA 41:10, ISA 40:11, ISA 40:29,
        ISA 49:15, ISA 66:13, NAH 1:7, ZEP 3:17, MAT 5:5, MAT 11:28, MAT 11:29, MAT 11:30, MAT 28:20, JOH 14:1,
        JOH 14:18, JOH 16:33, 2CO 1:4, 2CO 12:9, 1PE 5:7, REV 21:4, PSA 144:14, PSA 9:10''',
    'hope': '''ISA 40:31, ISA 9:2, ISA 43:19, ISA 60:1, JER 29:11, JER 17:7, ROM 8:28, ROM 8:18, ROM 12:12, ROM 15:13,
        ROM 5:5, PSA 70:5, PSA 129:5, PSA 125:5, PSA 41:12, MIC 7:7, JOB 19:25, 2CO 4:18, 2CO 5:17, REV 21:5,
        PSA 29:12''',
    'love': '''1CO 13:4, 1CO 13:7, 1CO 13:13, 1CO 13:1, 1CO 16:14, 1JO 4:7, 1JO 4:8, 1JO 4:18, 1JO 4:19, 1JO 3:18,
        JOH 3:16, JOH 13:34, JOH 13:35, JOH 15:9, JOH 15:13, ROM 13:10, COL 3:14, 1PE 4:8, LEV 19:18, DEU 6:5,
        MAT 22:37, MAT 22:39, JER 31:3, PRO 10:12, PRO 17:17, ROM 12:10''',
    'faith': '''HEB 11:1, HEB 11:3, ROM 10:17, MAT 17:19, MAR 9:22, MAR 11:24, LUK 1:37, LUK 17:6, JOH 20:29, 2CO 5:7,
        PRO 3:5, PRO 3:6, PSA 36:5, PSA 117:8, 1CO 16:13, EPH 2:8, PHI 4:13, PHI 1:6, 1JO 5:4, JOH 8:12, JOH 11:25,
        JOH 14:6, JOH 6:35, JOH 10:11, JOH 15:5, JOH 8:32, MAT 14:27, MAT 19:26, 2TI 1:7, 2TI 4:7, GAL 2:20,
        MAT 16:18, MAR 9:23''',
    'prayer': '''MAT 7:7, MAT 6:6, MAT 6:9, MAT 6:12, MAT 18:20, 1TH 5:17, 1TH 5:18, PHI 4:6, PSA 5:4, PSA 24:5, PSA 50:12,
        PSA 50:17, PSA 85:11, PSA 118:18, PSA 129:1, PSA 138:23, PSA 140:2, PSA 140:3, PSA 144:18, PSA 18:15,
        1SA 3:10, 1KI 3:9, JER 33:3, JAM 5:16, ROM 8:26, JOH 14:27, JOH 15:7, PSA 141:2, JAM 1:5''',
    'wisdom': '''PRO 2:6, PRO 3:13, PRO 4:7, PRO 4:18, PRO 4:23, PRO 11:2, PRO 12:25, PRO 13:20, PRO 15:1, PRO 15:13,
        PRO 15:17, PRO 15:23, PRO 16:3, PRO 16:9, PRO 16:18, PRO 16:24, PRO 16:32, PRO 17:22, PRO 18:10, PRO 22:1,
        PRO 22:6, PRO 25:11, PRO 25:25, PRO 27:1, PRO 27:17, PRO 31:26, ECC 4:9, ECC 4:10, ECC 7:9, ECC 11:1,
        WIS 6:13, WIS 7:26, WIS 3:1, SIR 1:1, SIR 6:14, SIR 6:16, SIR 6:5, SIR 2:6, SIR 3:20, SIR 30:23, JAM 1:19,
        PSA 110:10, COL 4:6''',
    'kindness': '''MIC 6:8, MAT 5:7, MAT 5:9, MAT 5:14, MAT 5:16, MAT 5:44, MAT 7:12, MAT 25:35, MAT 25:40, MAT 6:3, LUK 6:36,
        LUK 6:37, LUK 6:38, LUK 3:11, ACT 20:35, ROM 12:15, ROM 12:21, ROM 12:18, ROM 15:7, GAL 6:2, GAL 6:9,
        GAL 6:10, EPH 4:2, EPH 4:26, EPH 4:29, EPH 4:32, COL 3:13, 1TH 5:11, 1TH 5:15, HEB 13:2, HEB 13:16,
        JAM 1:22, 1PE 3:8, 1PE 4:10, 2CO 9:7, PRO 3:27, PRO 14:21, PRO 19:17, TOB 4:16, TOB 4:7, ISA 1:17, ZEC 7:9,
        AMO 5:24, PSA 40:2, DEU 15:11, ISA 58:7''',
    'praise': '''PSA 9:2, PSA 33:2, PSA 33:9, PSA 91:2, PSA 94:1, PSA 95:1, PSA 99:2, PSA 99:3, PSA 99:5, PSA 102:1,
        PSA 102:2, PSA 102:12, PSA 112:3, PSA 116:1, PSA 117:24, PSA 121:1, PSA 135:1, PSA 144:9, PSA 148:3,
        PSA 150:6, PSA 62:4, PSA 83:11, PSA 35:6, PSA 35:10, LUK 1:46, LUK 1:47, LUK 1:49, EXO 15:2, NEH 8:10,
        HAB 3:18, COL 3:16, COL 3:17, PHI 4:4, JAM 1:17, DAN 2:20''',
    'peace': '''NUM 6:24, NUM 6:25, NUM 6:26, PSA 28:11, PSA 45:11, PSA 84:11, PSA 118:165, PSA 121:7, PSA 132:1,
        PSA 36:11, PSA 15:11, ISA 2:4, ISA 11:6, ISA 32:17, ISA 52:7, MAT 6:34, MAT 6:33, MAT 6:21, MAT 6:26,
        MAT 6:28, MAR 4:39, PHI 4:7, PHI 4:8, COL 3:15, 2TH 3:16, 1TI 6:6, PRO 3:24, EXO 33:14, MAR 6:31,
        LUK 12:32, GEN 28:15, RUT 1:16, PHI 4:11, MIC 4:4''',
    'good news': '''LUK 2:10, LUK 2:11, LUK 2:14, LUK 2:19, LUK 1:38, ISA 9:6, MIC 5:2, MAT 2:10, JOH 1:1, JOH 1:5, JOH 1:14,
        MAT 4:4, MAT 5:3, MAT 5:4, MAT 5:6, MAT 5:8, MAT 19:14, LUK 15:7, LUK 19:10, LUK 15:24, LUK 23:34,
        MAT 28:6, LUK 24:32, JOH 4:14, REV 3:20, REV 22:17, REV 1:8, HEB 13:8, GAL 3:28, MAT 24:35, 1CO 2:9,
        1CO 12:12, 1CO 15:55''',
}

# The file's code: (the name shown, the code the web pages use when it is another).
BOOKS = {
    'GEN': ('Genesis',), 'EXO': ('Exodus',), 'LEV': ('Leviticus',), 'NUM': ('Numbers',), 'DEU': ('Deuteronomy',), 'JOS': ('Joshua',),
    'RUT': ('Ruth',), '1SA': ('1 Samuel',), '1KI': ('1 Kings',), 'NEH': ('Nehemiah',), 'TOB': ('Tobit',), 'JOB': ('Job',),
    'PSA': ('Psalm',), 'PRO': ('Proverbs',), 'ECC': ('Ecclesiastes',), 'SOL': ('Song of Songs', 'SNG'), 'WIS': ('Wisdom',),
    'SIR': ('Sirach',), 'ISA': ('Isaiah',), 'JER': ('Jeremiah',), 'LAM': ('Lamentations',), 'DAN': ('Daniel',), 'JOE': ('Joel', 'JOL'),
    'AMO': ('Amos',), 'MIC': ('Micah',), 'NAH': ('Nahum', 'NAM'), 'HAB': ('Habakkuk',), 'ZEP': ('Zephaniah',), 'ZEC': ('Zechariah',),
    'MAT': ('Matthew',), 'MAR': ('Mark', 'MRK'), 'LUK': ('Luke',), 'JOH': ('John', 'JHN'), 'ACT': ('Acts',), 'ROM': ('Romans',),
    '1CO': ('1 Corinthians',), '2CO': ('2 Corinthians',), 'GAL': ('Galatians',), 'EPH': ('Ephesians',), 'PHI': ('Philippians', 'PHP'),
    'COL': ('Colossians',), '1TH': ('1 Thessalonians',), '2TH': ('2 Thessalonians',), '1TI': ('1 Timothy',), '2TI': ('2 Timothy',),
    'HEB': ('Hebrews',), 'JAM': ('James', 'JAS'), '1PE': ('1 Peter',), '1JO': ('1 John', '1JN'), 'REV': ('Revelation',),
}


# WHERE AND WHEN, for a verse that has one: a first small set (Mike, 2026-12-26: "whatever we can fit into the timeline and the maps ...
# you can sort of tag the dates"). Each says how it is known and the page it was read on, 2026-12-26. `when` is the thing itself; for a
# letter or a vision that is when it was written, and the note says so. A SPAN IS AS WIDE AS ITS SOURCE: Philippians is 55 to 63 because
# the source gives three answers in it. Places are where Pleiades, the gazetteer of the ancient world, puts them; it has no Bethel
# and no Mount of Beatitudes, so where those two sit on the map is Wikipedia's.
PLEIADES = 'https://pleiades.stoa.org/places/'
BRITANNICA = 'https://www.britannica.com/topic/'
PHILIPPIANS = 'https://bible.usccb.org/bible/philippians/0'
BIRTH = 'https://www.biblicalarchaeology.org/daily/people-cultures-in-the-bible/jesus-historical-jesus/when-was-jesus-born-bc-or-ad/'
WIKI = verse_more.WIKI
MATTHEW = ('0075', '0100', 'estimate', WIKI + 'Gospel_of_Matthew', 'when the Gospel of Matthew was written')
SERMON = {'place': ('Mount of Beatitudes', 32.8822, 35.5552, 'tradition', 'https://faith.nd.edu/mount-of-beatitudes/',
                    'another tradition says the Horns of Hattin'), 'when': MATTHEW}
ROMANS = {'place': ('Rome', 41.8899, 12.4917, 'text', PLEIADES + '423025', 'where the letter was sent'),
          'when': ('0057', '0057', 'estimate', BRITANNICA + 'Letter-of-Paul-to-the-Romans', 'when the letter was written')}
PHILIPPI = {'place': ('Philippi', 41.0127, 24.2846, 'text', PLEIADES + '501482', 'where the letter was sent'),
            'when': ('0055', '0063', 'estimate', PHILIPPIANS, 'when the letter was written, which is debated')}
PLACED = {
    'MAT 5:44': SERMON, 'MAT 6:34': SERMON, 'MAT 7:12': SERMON, 'ROM 12:21': ROMANS, 'PHI 4:11': PHILIPPI,
    'JOH 1:1': {'when': ('0090', '0100', 'estimate', WIKI + 'Gospel_of_John', 'when the Gospel of John was finished')},
    'JAM 1:19': {'when': ('0050', '0150', 'estimate', WIKI + 'Epistle_of_James', 'when the letter was written, which is debated')},
    'ECC 3:1': {'when': ('-0450', '-0180', 'estimate', WIKI + 'Ecclesiastes', 'when the book was written')},
    'PRO 16:32': {'when': ('-0538', '-0031', 'estimate', WIKI + 'Book_of_Proverbs',
                           'when the book took its last form; many of its sayings may be older')},
    'GEN 28:15': {'place': ('Bethel (today Beitin)', 31.9226, 35.245, 'estimate',
                            'https://biblearchaeology.org/research-articles/locating-biblical-bethel/', '')},
    'LUK 2:11': {'place': ('Bethlehem', 31.707, 35.2032, 'text', PLEIADES + '687856', ''),
                 'when': ('-0006', '-0004', 'estimate', BIRTH, '')},
    'MAT 5:9': SERMON,
    'MAT 16:18': {'place': ('Caesarea Philippi (today Banias)', 33.2475, 35.6935, 'text', PLEIADES + '678324', '')},
    'ROM 8:28': ROMANS,
    'PHI 4:13': PHILIPPI,
    'REV 21:4': {'place': ('Patmos', 37.328, 26.5591, 'text', PLEIADES + '599872', ''),
                 'when': ('0075', '0100', 'estimate', BRITANNICA + 'Revelation-to-John', 'when the book was written')},
}


def placed(code: str) -> dict:
    """The `when` and `place` an item gets, or that it has no date yet. PURE."""
    has, out = PLACED.get(code, {}), {}
    if 'when' in has:
        a, b, known, page, note = has['when']
        out['when'] = {'from': a, 'to': b, 'precision': 'year', 'about': True, **({'note': note} if note else {}),
                       'known': known, 'source': page}
    else:
        out['no_date'] = 'not yet dated'
    if 'place' in has:
        name, lat, lon, known, page, note = has['place']
        out['place'] = {'name': name, 'lat': lat, 'lon': lon, **({'note': note} if note else {}), 'known': known, 'source': page}
    return out


def usual_psalm(n: int, verse: int) -> int:
    """The number most Bibles give this Bible's Psalm n (the Greek and Latin count, to the Hebrew one). PURE."""
    if n == 9:
        return 9 if verse <= 21 else 10
    if n == 113:
        return 114 if verse <= 8 else 115
    if n in (114, 115):
        return 116
    if n in (146, 147):
        return 147
    return n + 1 if 10 <= n <= 145 else n


def usual_place(code: str) -> str:
    """'PSA 103:24' as the other Bibles number it: 'PSA 104:24'. PURE."""
    book, cv = code.split(' ')
    c, v = map(int, cv.split(':'))
    return f'{book} {usual_psalm(c, v) if book == "PSA" else c}:{v}'


def reference(code: str) -> str:
    """'JOH 3:16' as it is shown: 'John 3:16'; 'PSA 22:1' says the usual number too. PURE."""
    book, cv = code.split(' ')
    c, v = map(int, cv.split(':'))
    said = f'{BOOKS[book][0]} {c}:{v}'
    usual = usual_psalm(c, v) if book == 'PSA' else c
    return said if usual == c else f'{said} (Psalm {usual} in most Bibles)'


def page_of(code: str) -> str:
    book, cv = code.split(' ')
    c = int(cv.split(':')[0])
    return f'{BOOKS[book][-1] if len(BOOKS[book]) > 1 else book}{c:0{3 if book == "PSA" else 2}d}.htm'


def in_turn(picks: dict[str, str]) -> list[tuple[str, str]]:
    """[(theme, code)], the themes spread evenly through the list instead of one after another. PURE."""
    out = []
    for order, (theme, codes) in enumerate(picks.items()):
        codes = [c.strip() for c in codes.split(',')]
        out += [((i + 0.5) / len(codes), order, theme, c) for i, c in enumerate(codes)]
    return [(theme, c) for _, _, theme, c in sorted(out)]


def read_lines(folder: Path) -> dict[str, str]:
    out = {}
    for line in (folder / 'vpl' / 'engDRA_vpl.txt').read_text(encoding='utf-8-sig').splitlines():
        m = re.match(r'(\w{3} \d+:\d+) (.*\S)', line)
        if m:
            out[m[1]] = m[2]
    return out


def read_page(folder: Path, code: str) -> str:
    """The verse as the web page has it, without its markup."""
    page = (folder / 'html' / page_of(code)).read_text(encoding='utf-8')
    v = code.rsplit(':', 1)[1]
    m = re.search(rf'<span class="verse" id="V{v}">.*?</span>(.*?)(?=<span class="verse"|<ul class=.tnav|<div class="footnote")', page, re.S)
    if not m:
        return ''
    body = re.sub(r'<a [^>]*class="notemark".*?</a>', '', m[1], flags=re.S)
    return ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', body)).split())


def build(folder: Path) -> tuple[dict, list[str]]:
    """(the pack, what is wrong)."""
    text, items, bad = read_lines(folder), [], []
    for i, (theme, code) in enumerate(in_turn(PICKS), 1):
        words = text.get(code, '')
        other = read_page(folder, code)
        if not words or ' '.join(words.split()) != other:
            bad.append(f'{code}: the two copies differ\n    {words}\n    {other}')
            continue
        url = f'https://ebible.org/engDRA/{page_of(code)}'
        items.append({
            'kind': 'verse', 'text': words, 'reference': reference(code), 'translation': BIBLE,
            'sources': [{'url': url, 'title': 'The Holy Bible, Douay-Rheims, 1899 American Edition', 'publisher': 'eBible.org',
                         'licence': 'public domain'}],
            'status': 'verified', 'ai_written': False, 'tags': [theme, BOOKS[code.split(' ')[0]][0].lower()],
            'id': f'verses__douay-rheims__{i:03d}',
            'written': {'by': 'copied by web/tools/verse_pack.py', 'on': MADE_ON},
            'check': {'by': 'web/tools/verse_pack.py', 'on': MADE_ON, 'source_url': url, 'problem': '', 'fix': ''},
            'licence': 'public domain', 'credit': 'Douay-Rheims Bible, 1899 American Edition, from eBible.org',
            **placed(code),
            **verse_world.later(reference(code)),
            **({'more': True} if code in verse_more.MORE else {}),
        })
    refs = [it['reference'] for it in items]
    bad += [f'{r}: picked twice' for r in sorted({r for r in refs if refs.count(r) > 1})]
    return {'schema': 'nimrod.research.v1', 'kind': 'verses', 'name': 'douay-rheims', 'generated': MADE_ON, 'items': items}, bad


def build_more(folder: Path) -> tuple[dict, list[str]]:
    """(verse_more.json, what is wrong): by the verse's own reference, because an id moves when a verse is added."""
    got, bad = verse_more.build(folder.parent, read_lines(folder), lambda c: f'https://ebible.org/engDRA/{page_of(c)}', usual_place,
                                lambda c: f'{BOOKS[c[:3]][0]} {usual_place(c)[4:]}')
    picked = {c for _, c in in_turn(PICKS)}
    bad += [f'{c}: has more to say, and is not one of the verses' for c in got if c not in picked]
    return {'schema': 'nimrod.verse_more.v1', 'translation': BIBLE, 'verses': {reference(c): v for c, v in got.items()}}, bad


def main(argv=None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    folders = [a for a in argv if not a.startswith('--')]
    if len(folders) != 1:
        print(__doc__)
        return 2
    pack, bad = build(Path(folders[0]))
    more, more_bad = build_more(Path(folders[0]))
    bad += more_bad
    for b in bad:
        print('WRONG ' + b)
    if bad:
        return 1
    if '--write' in argv:
        PACK.write_text(json.dumps(pack, indent=1, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')
        MORE_FILE.write_text(json.dumps(more, indent=1, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')
        print(f'{len(more["verses"])} verses with more to say written to {MORE_FILE.name}')
        print(f'{len(pack["items"])} verses written to {PACK.name}')
        return 0
    # The words, places and Bible, not every field: a later pass may add a date or a place to an item.
    key = [(it['id'], it['text'], it['reference'], it['translation']) for it in pack['items']]
    have = json.loads(PACK.read_text(encoding='utf-8'))['items']
    same = key == [(it['id'], it['text'], it['reference'], it['translation']) for it in have]
    print(f'{len(have)} verses, ' + ('every one as the Bible has it' if same else 'NOT the same as the Bible: run with --write and look at the change'))
    return 0 if same else 1


if __name__ == '__main__':
    sys.exit(main())
