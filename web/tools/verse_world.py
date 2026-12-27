"""verse_world.py - LINES FROM MANY RELIGIONS AND PHILOSOPHIES, COPIED OUT OF THEIR SOURCES (row 2.714).

    py -3.13 -X utf8 web/tools/verse_world.py E:/nimrod_downloads/wisdom_texts            check the pack against the sources
    py -3.13 -X utf8 web/tools/verse_world.py E:/nimrod_downloads/wisdom_texts --write    write the pack again from them

Mike, 2026-12-26: "get whatever we can globally, whatever the people in this region believed, whatever their philosophies and sayings
were". Each is a `verse` in a research pack, as the Bible's are (verse_pack.py), with two labels more: `areas` (religion, philosophy)
and `tradition` (whose it is).

THE WORDS ARE NEVER TYPED. A line here is where it starts and where it ends, and this copies what is between from the file, with the
line breaks taken out. A line that is not there, or is there in two wordings, stops the run.

EVERY ONE IS `unverified`, SO NO SCREEN SHOWS IT YET. The tool knows that the words are in the book. It does not know that the number
beside them is right, that the line means alone what it means in its place, or that its people would want it here. A person's or
Footnote's check says that, and its reference then goes in CHECKED. The site's packs hold nothing unchecked (didyouknow_test.html), so
every line is written to verse_world.json beside this file, and only the checked ones to the site's pack, which is listed once it has one.

ONE DATE AND ONE PLACE FOR A BOOK, shared by its lines. `told` is said on the card when somebody from outside wrote the words down, or
they were written down long after they were first said: Mike asked for whole regions whose sayings were kept by mouth, and a card that
gives a date without saying that would be claiming more than is known.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

WIKI = 'https://en.wikipedia.org/wiki/'
GUTENBERG = 'https://www.gutenberg.org/ebooks/'
WS = 'https://en.wikisource.org/wiki/'
ARCHIVE = 'https://archive.org/details/'
ALL = Path(__file__).resolve().parent / 'verse_world.json'
PACK = Path(__file__).resolve().parents[1] / 'client' / 'research' / 'verses__world.json'
MADE_ON = '2026-12-26'

# References a check has passed. Empty until one has.
CHECKED: set[str] = set()


def when(a, b, known, page, note='', precision='year'):
    return {'from': a, 'to': b, 'precision': precision, 'about': precision == 'year' and a != b, **({'note': note} if note else {}), 'known': known, 'source': page}


def place(name, lat, lon, known, page, note=''):
    return {'name': name, 'lat': lat, 'lon': lon, **({'note': note} if note else {}), 'known': known, 'source': page}


RELIGION, PHILOSOPHY = ['religion'], ['philosophy']
BOTH = RELIGION + PHILOSOPHY
ATHENS = (37.9842, 23.7281)

# The books. `by` is the translator, `file` the copy on E:, `url` where anybody can read it.
RIG = {'tradition': 'Hindu', 'areas': RELIGION, 'by': 'Ralph T. H. Griffith', 'title': 'The Hymns of the Rigveda', 'publisher': 'Wikisource',
       'when': when('-1500', '-1000', 'estimate', WIKI + 'Rigveda', 'when the hymns were made; they were kept by memory long before they were written'),
       'place': place('Punjab', 31, 74, 'estimate', WIKI + 'Rigveda', 'the region, not one town')}
UPANISHAD = {'tradition': 'Hindu', 'areas': BOTH, 'by': 'Swami Paramananda', 'title': 'The Upanishads', 'publisher': 'Project Gutenberg', 'file': '3283.txt',
             'url': GUTENBERG + '3283', 'when': when('-1000', '-0001', 'estimate', WIKI + 'Isha_Upanishad', 'scholars differ by centuries', 'millennium')}
DHAMMAPADA = {'tradition': 'Buddhist', 'areas': BOTH, 'by': 'F. Max Müller', 'title': 'The Dhammapada', 'publisher': 'Project Gutenberg', 'file': '2017.txt',
              'url': GUTENBERG + '2017',
              'when': when('-0029', '-0029', 'tradition', WIKI + 'P%C4%81li_Canon', 'when the Buddhist scriptures were written down; the sayings are older'),
              'place': place('Aluvihare, Sri Lanka', 7.4972, 80.6219, 'tradition', WIKI + 'Aluvihare_Rock_Temple', 'where they were written down')}
JAPJI = {'tradition': 'Sikh', 'areas': RELIGION, 'by': 'Max Arthur Macauliffe', 'title': 'The Sikh Religion', 'publisher': 'Wikisource', 'file': 'ws_japji.txt',
         'url': WS + 'The_Sikh_Religion/Volume_1/Japji', 'when': when('1500', '1539', 'estimate', WIKI + 'Guru_Nanak', 'in Guru Nanak’s teaching years'),
         'place': place('Kartarpur', 32.08, 75.01, 'tradition', WIKI + 'Guru_Nanak', 'where Guru Nanak lived his last years')}
ANALECTS = {'tradition': 'Confucian', 'areas': BOTH, 'by': 'James Legge', 'title': 'The Analects', 'publisher': 'Project Gutenberg', 'file': '3330.txt',
            'url': GUTENBERG + '3330', 'when': when('-0475', '-0221', 'estimate', WIKI + 'Analects', 'when much of the Analects was put together'),
            'place': place('Qufu', 35.5819, 116.9862, 'tradition', WIKI + 'Qufu', 'Confucius’s home town')}
TAO = {'tradition': 'Taoist', 'areas': BOTH, 'by': 'James Legge', 'title': 'The Tao Te Ching', 'publisher': 'Project Gutenberg', 'file': '216.txt',
       'url': GUTENBERG + '216', 'when': when('-0400', '-0300', 'estimate', WIKI + 'Tao_Te_Ching', 'the oldest traces of the book'),
       'place': place('Luyi', 33.86, 115.484, 'tradition', WIKI + 'Laozi', 'where Laozi is said to have been born')}
ZHUANGZI = {'tradition': 'Taoist', 'areas': BOTH, 'by': 'Herbert Giles', 'title': 'Zhuangzi', 'publisher': 'Project Gutenberg', 'file': '59709.txt',
            'url': GUTENBERG + '59709', 'when': when('-0476', '-0221', 'estimate', WIKI + 'Zhuangzi_(book)', 'when the book was written')}
AVESTA = {'tradition': 'Zoroastrian', 'areas': RELIGION, 'by': 'L. H. Mills', 'title': 'The Zend-Avesta, part 3', 'publisher': 'Internet Archive',
          'file': 'ia_sbe31_mills_1887.txt', 'url': ARCHIVE + '1922707.0031.003.umich.edu',
          'when': when('-1500', '-0900', 'estimate', WIKI + 'Gathas', 'its oldest part, in Old Avestan; some date it later')}
FATHERS = {'tradition': 'Jewish', 'areas': BOTH, 'by': 'Joseph Gorfinkle', 'title': 'Sayings of the Jewish Fathers', 'publisher': 'Project Gutenberg',
           'file': '8547.txt', 'url': GUTENBERG + '8547', 'when': when('0200', '0200', 'estimate', WIKI + 'Pirkei_Avot', 'when it was put together'),
           'place': place('Sepphoris', 32.7456, 35.2786, 'estimate', WIKI + 'Judah_ha-Nasi', 'where Judah ha-Nasi, who put it together, lived')}
QURAN = {'tradition': 'Muslim', 'areas': RELIGION, 'by': 'Marmaduke Pickthall, who called it an explanation in English', 'title': 'The Meaning of the Glorious Koran',
         'publisher': 'Wikisource'}
MECCA = place('Mecca', 21.4225, 39.8233, 'tradition', WIKI + 'Mecca')
PTAH = {'tradition': 'Ancient Egyptian', 'areas': PHILOSOPHY, 'by': 'Battiscombe Gunn', 'title': 'The Instruction of Ptah-hotep', 'publisher': 'Project Gutenberg',
        'file': '30508.txt', 'url': GUTENBERG + '30508',
        'when': when('-2040', '-1782', 'estimate', WIKI + 'The_Maxims_of_Ptahhotep', 'when it was written; its author is said to have lived centuries before'),
        'place': place('Saqqara', 29.8711, 31.2164, 'archaeology', WIKI + 'Ptahhotep', 'where Ptahhotep’s tomb is')}
GREEK = {'tradition': 'Greek and Roman', 'areas': PHILOSOPHY, 'publisher': 'Project Gutenberg'}
ETHICS = {**GREEK, 'english': 'an English translation; its copy does not name the translator', 'title': 'The Nicomachean Ethics of Aristotle', 'file': '8438.txt', 'url': GUTENBERG + '8438',
          'when': when('-0335', '-0322', 'estimate', WIKI + 'Nicomachean_Ethics', 'when Aristotle was teaching in Athens'),
          'place': place('Athens', *ATHENS, 'estimate', WIKI + 'Nicomachean_Ethics', 'where he taught')}
EPICTETUS = {**GREEK, 'by': 'George Long', 'title': 'A Selection from the Discourses of Epictetus', 'file': '10661.txt', 'url': GUTENBERG + '10661',
             'when': when('0101', '0200', 'estimate', WIKI + 'Enchiridion_of_Epictetus', 'when his student Arrian wrote it down', 'century'),
             'place': place('Nicopolis', 39.0083, 20.7336, 'text', WIKI + 'Epictetus', 'where he had his school')}
MARCUS = {**GREEK, 'by': 'George Long', 'title': 'Thoughts of Marcus Aurelius', 'file': '15877.txt', 'url': GUTENBERG + '15877',
          'when': when('0170', '0180', 'estimate', WIKI + 'Meditations', 'when much of it was written, on campaign'),
          'place': place('Carnuntum', 48.1133, 16.8614, 'text', WIKI + 'Meditations', 'the book names it as one place he wrote')}
EPICURUS = {**GREEK, 'by': 'C. D. Yonge', 'title': 'Lives of the Eminent Philosophers', 'file': '57342.txt', 'url': GUTENBERG + '57342',
            'when': when('-0341', '-0270', 'estimate', WIKI + 'Epicurus', 'in Epicurus’s lifetime; this copy of it was made about 500 years later'),
            'place': place('Athens', *ATHENS, 'estimate', WIKI + 'Epicurus', 'where he had his school')}
SENECA = {**GREEK, 'by': 'Aubrey Stewart', 'title': 'Seneca’s Minor Dialogues', 'file': '64576.txt', 'url': GUTENBERG + '64576',
          'when': when('0049', '0049', 'estimate', WIKI + 'De_Brevitate_Vitae_(Seneca)', 'when it was written'),
          'place': place('Rome', 41.8933, 12.4828, 'estimate', WIKI + 'De_Brevitate_Vitae_(Seneca)')}
SHOTOKU = {'tradition': 'Japanese', 'areas': PHILOSOPHY, 'by': 'W. G. Aston', 'title': 'Nihongi: Chronicles of Japan', 'publisher': 'Internet Archive',
           'file': 'ia_nihongi_aston_1896.txt', 'url': ARCHIVE + 'nihongichronicl00astogoog',
           'when': when('0604', '0604', 'tradition', WIKI + 'Seventeen-article_constitution', 'as the chronicle of 720 says'),
           'place': place('Asuka', 34.4713, 135.8207, 'estimate', WIKI + 'Asuka,_Nara', 'where the court was')}
NAHUA = {'tradition': 'Nahua (Aztec)', 'areas': BOTH, 'by': 'Daniel G. Brinton', 'title': 'Ancient Nahuatl Poetry', 'publisher': 'Project Gutenberg',
         'file': '12219.txt', 'url': GUTENBERG + '12219', 'told': 'Written down in the 1500s, after the Spanish conquest. Later scholars translate parts of it differently.',
         'when': when('1501', '1600', 'text', WIKI + 'Cantares_Mexicanos', 'when the songs were written down', 'century'),
         'place': place('Huejotzingo, Mexico', 19.1619, -98.4064, 'text', WIKI + 'Huejotzingo', 'the song names it')}
DAKOTA = {'tradition': 'Dakota', 'areas': RELIGION, 'english': 'written in English', 'title': 'The Soul of the Indian', 'publisher': 'Project Gutenberg', 'file': '340.txt',
          'url': GUTENBERG + '340', 'told': 'By Charles Eastman (Ohiyesa), a Dakota writer, in English, about what his people taught him.',
          'when': when('1911', '1911', 'text', WIKI + 'Charles_Eastman', 'when the book came out'),
          'place': place('Redwood Falls, Minnesota', 44.5469, -95.1031, 'estimate', WIKI + 'Charles_Eastman', 'near where he was born')}
YORUBA = {'tradition': 'Yoruba', 'areas': PHILOSOPHY, 'by': 'Samuel Ajayi Crowther', 'title': 'A Vocabulary of the Yoruba Language', 'publisher': 'Internet Archive',
          'file': 'ia_crowther_yoruba_1852.txt', 'url': ARCHIVE + 'yoruba-dictionary',
          'told': 'A saying kept by mouth, so nobody knows how old it is. Crowther, who was Yoruba, wrote it down.',
          'when': when('1852', '1852', 'text', WIKI + 'Samuel_Ajayi_Crowther', 'when it was printed'),
          'place': place('Abeokuta, Nigeria', 7.1608, 3.3483, 'estimate', WIKI + 'Abeokuta', 'a Yoruba city where he worked')}

# WHEN IT MATTERED AGAIN: later moments that used the line, in our own words, each with the page that says so. By reference; verse_pack.py
# reads the Bible's from here too. Unverified, like a comparison, until a check has passed (LATER_CHECKED).
LATER_CHECKED: set[tuple[str, str]] = set()
LATER = {
    'Matthew 5:44': [('1957-11-17', 'Martin Luther King Jr. preached on loving your enemies in Montgomery, Alabama, with this part of Matthew as his text.',
                      'https://kinginstitute.stanford.edu/king-papers/documents/loving-your-enemies-sermon-delivered-dexter-avenue-baptist-church')],
    'Matthew 7:12': [('1993', 'People from many religions signed a shared statement of ethics in Chicago. One of its two starting points is the Golden Rule, which this verse is one wording of.',
                      WIKI + 'Declaration_Toward_a_Global_Ethic')],
    'Ecclesiastes 3:1': [('1962', '“Turn! Turn! Turn!”, Pete Seeger’s song made almost word for word from this chapter, first came out on a record.',
                          WIKI + 'Turn!_Turn!_Turn!')],
    'Dhammapada 5': [('1951', 'At the peace conference with Japan after World War II, the delegate from Ceylon, now Sri Lanka, quoted this line when he said his country would not ask Japan to pay for damages.',
                      WIKI + 'Treaty_of_San_Francisco')],
    'Encheiridion 5': [('1965', 'James Stockdale, an American pilot, was taken prisoner in Vietnam. He said later that this book had given him strength there.',
                        WIKI + 'James_Stockdale')],
}


def later(reference: str) -> dict:
    """The `later` an item gets, or nothing. PURE."""
    rows = [{'when': {'from': a, 'to': a}, 'text': text, 'source': page,
             'status': 'verified' if (reference, a) in LATER_CHECKED else 'unverified'} for a, text, page in LATER.get(reference, [])]
    return {'later': rows} if rows else {}


# (the book, where in it, the first words, the last words, anything only this line has)
LINES = [
    (RIG, 'Rig Veda 1.89.1', 'MAY powers auspicious', 'and victorious', {'file': 'ws_rigveda_1_89.txt', 'url': WS + 'The_Hymns_of_the_Rigveda/Book_1/Hymn_89'}),
    (RIG, 'Rig Veda 10.191.4', 'One and the same be your resolve', 'minds of one accord.', {'file': 'ws_rigveda_10_191.txt', 'url': WS + 'The_Hymns_of_the_Rigveda/Book_10/Hymn_191'}),
    (UPANISHAD, 'Isa Upanishad 6', 'He who sees all beings in the Self', 'from It (the Self).', {}),
    (DHAMMAPADA, 'Dhammapada 2', 'If a man speaks or acts with a pure thought', 'never leaves him.', {}),
    (DHAMMAPADA, 'Dhammapada 5', 'For hatred does not cease', 'an old rule.', {}),
    (DHAMMAPADA, 'Dhammapada 103', 'If one man conquer in battle', 'greatest of conquerors.', {}),
    (JAPJI, 'Japji 28', 'Make contentment and modesty', 'thy rule of life and thy staff.', {}),
    (ANALECTS, 'Analects 1.1', 'Is it not pleasant to learn', 'application?', {}),
    (ANALECTS, 'Analects 2.17', 'When you know a thing, to hold', 'this is knowledge.', {}),
    (ANALECTS, 'Analects 7.21', 'When I walk along with two others', 'as my teachers.', {}),
    (TAO, 'Tao Te Ching 33', 'He who knows other men is discerning', 'is intelligent.', {}),
    (TAO, 'Tao Te Ching 64', 'The tree which fills the arms', 'with a single step.', {}),
    (ZHUANGZI, 'Zhuangzi 2', 'Now I do not know whether I was then', 'dreaming I am a man.', {}),
    (AVESTA, 'Avesta, Yasna 35.2', 'We are praisers of good thoughts', 'of good actions', {}),
    (FATHERS, 'Pirkei Avot 1:14', 'If I am not for myself', 'what am I?', {}),
    (FATHERS, 'Pirkei Avot 2:21 (2:16 in many books)', 'It is not thy duty to complete the work', 'to desist from it', {}),
    (FATHERS, 'Pirkei Avot 4:1', 'Who is wise? He who learns', 'from all men', {}),
    (QURAN, 'Quran 94:5', 'But lo! with hardship goeth ease', 'goeth ease', {'file': 'ws_koran_94.txt', 'url': WS + 'The_Meaning_of_the_Glorious_Koran_(1930)/Solace',
     'when': when('0611', '0611', 'tradition', WIKI + 'Ash-Sharh'), 'place': MECCA}),
    (QURAN, 'Quran 49:13', 'We have created you male and female', 'know one another.', {'file': 'ws_koran_49.txt', 'url': WS + 'The_Meaning_of_the_Glorious_Koran_(1930)/The_Private_Apartments',
     'when': when('0630', '0630', 'tradition', WIKI + 'Al-Hujurat'), 'place': place('Medina', 24.47, 39.61, 'tradition', WIKI + 'Al-Hujurat')}),
    (QURAN, 'Quran 41:34', 'The good deed and the evil deed', 'which is better', {'file': 'ws_koran_41.txt', 'url': WS + 'The_Meaning_of_the_Glorious_Koran_(1930)/Fu%E1%B9%A3ilat',
     'when': when('0615', '0619', 'tradition', WIKI + 'Fussilat'), 'place': MECCA}),
    (PTAH, 'Ptah-hotep 1', 'Be not proud because thou art learned', 'as with the sage.', {}),
    (ETHICS, 'Aristotle, Ethics, book 1', 'as it is not one swallow', 'blessed and happy', {}),
    (EPICTETUS, 'Encheiridion 5', 'Men are disturbed not by the things', 'about the things', {}),
    (MARCUS, 'Meditations 2.1', 'For we are made for co-operation', 'like eyelids', {}),
    (EPICURUS, 'Epicurus, Principal Doctrines', 'Of all the things which wisdom provides', 'acquisition of friendship.', {}),
    (SENECA, 'On the Shortness of Life 1', 'We do not have a very short time', 'great deal of it', {}),
    (SHOTOKU, 'Seventeen-Article Constitution 1', 'Harmony is to be valued', 'to be valued', {}),
    (NAHUA, 'Nahuatl song 17', 'Yet a little while and your friends must pass', 'known on earth?', {}),
    (DAKOTA, 'The Soul of the Indian', 'The worship of the “Great Mystery” was silent', 'self-seeking.', {}),
    (YORUBA, 'Yoruba proverb', 'He who despises another', 'despises himself.', {}),
]


def cut(text: str, start: str, end: str) -> str:
    """What `text` (its white space made single) says from `start` to `end`, both kept. ValueError when that is not there, or is there
    twice in different words (a book's introduction often quotes the book). PURE."""
    found, i = set(), text.find(start)
    while i >= 0:
        j = text.find(end, i + (0 if start.endswith(end) else 1))
        # A saying is a few sentences; an end further off than this is some other place in the book.
        if 0 <= j - i <= 900:
            found.add(text[i:j + len(end)])
        i = text.find(start, i + 1)
    if len(found) != 1:
        raise ValueError(f'"{start}" to "{end}" is there in {len(found)} wordings')
    return found.pop()


def build(folder: Path) -> tuple[dict, list[str]]:
    """(the pack, what is wrong)."""
    items, bad, texts = [], [], {}
    for n, (book, ref, start, end, own) in enumerate(LINES, 1):
        b = {**book, **own}
        if b['file'] not in texts:
            texts[b['file']] = ' '.join((folder / b['file']).read_text(encoding='utf-8-sig').split())
        try:
            words = cut(texts[b['file']], start, end)
        except ValueError as e:
            bad.append(f'{ref}: {e} in {b["file"]}')
            continue
        items.append({
            'kind': 'verse', 'id': f'verses__world__{n:03d}', 'text': words,
            'reference': ref, 'translation': b.get('english') or f'translated by {b["by"]}', 'areas': b['areas'], 'tradition': b['tradition'],
            **({'note': b['told']} if b.get('told') else {}),
            'sources': [{'url': b['url'], 'title': b['title'], 'publisher': b['publisher'], 'licence': 'public domain in the US'}],
            'status': 'verified' if ref in CHECKED else 'unverified', 'ai_written': False, 'tags': [b['tradition'].lower()],
            'written': {'by': 'copied by web/tools/verse_world.py', 'on': MADE_ON}, 'licence': 'public domain in the US',
            **({'when': b['when']} if b.get('when') else {'no_date': 'not yet dated'}), **({'place': b['place']} if b.get('place') else {}),
            **later(ref),
        })
    refs = [it['reference'] for it in items]
    bad += [f'{r}: listed twice' for r in sorted({r for r in refs if refs.count(r) > 1})]
    return {'schema': 'nimrod.research.v1', 'kind': 'verses', 'name': 'world', 'generated': MADE_ON, 'items': items}, bad


def save(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')


def main(argv=None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    folders = [a for a in argv if not a.startswith('--')]
    if len(folders) != 1:
        print(__doc__)
        return 2
    pack, bad = build(Path(folders[0]))
    for b in bad:
        print('WRONG ' + b)
    if bad:
        return 1
    if '--write' in argv:
        save(ALL, pack)
        ready = [it for it in pack['items'] if it['status'] == 'verified']
        if ready:
            save(PACK, {**pack, 'items': ready})
            index = json.loads((PACK.parent / 'index.json').read_text(encoding='utf-8'))
            index['packs'] = sorted({*index['packs'], PACK.name})
            save(PACK.parent / 'index.json', index)
        print(f'{len(pack["items"])} lines written to {ALL.name}, {len(ready)} of them checked and on the site')
        return 0
    same = json.loads(ALL.read_text(encoding='utf-8')) == pack
    print(f'{len(pack["items"])} lines, ' + ('every one as its source has it' if same else 'NOT the same as the sources: run with --write and look at the change'))
    return 0 if same else 1


if __name__ == '__main__':
    sys.exit(main())
