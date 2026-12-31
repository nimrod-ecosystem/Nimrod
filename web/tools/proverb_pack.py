"""proverb_pack.py - FOLK WISDOM, COPIED OUT OF THE BOOKS IT WAS WRITTEN DOWN IN (row 2.907).

    py -3.13 -X utf8 -I web/tools/proverb_pack.py E:/nimrod_downloads/proverb_texts            check the pack against the books
    py -3.13 -X utf8 -I web/tools/proverb_pack.py E:/nimrod_downloads/proverb_texts --write    write the pack again from them

Mike, 2026-12-30: "that could be a cool category, like folk wisdom ... it could say the proverb, and then say there's proverbs from here
and circa whatever."

THE WORDS ARE NEVER TYPED, as in verse_world.py, whose `cut` this uses: a saying is where it starts and where it ends in the book. What
`tidy` mends is what the scan did and not the book: a space before a semicolon, a word cut in two at the end of a line. It also gives a
saying the book has in the middle of a sentence its capital and its full stop.

THE DATE IS WHEN IT WAS WRITTEN DOWN, and the card says that and not "when". A proverb is older than its first book, and nobody knows by
how much. The one better date here is the Irish Triads', which its editor worked out from the language.

WHO WROTE IT DOWN IS ON EVERY CARD. Most of these were collected by missionaries and officials from outside, in the years of the empires,
and a few by the people whose sayings they are. A reader should be able to tell which.

A SAYING IN A DIALECT IS PUT INTO PLAIN ENGLISH TOO (2026-12-31; Mike could not tell what a Jamaican one said). `plain` is ours, word for word, by
language, so another language can stand beside `en` later. The Scottish words are in that book's own glossary (`lang`, `sma'`); the Jamaican
donkey is the same one as in "A patient man rides a donkey", as jamaicans.com has it, and "dribe" is drive. `means_from` is who says what it
means, where the book does not. It is another place where the saying is used or explained, read on 2026-12-31. `DIALECT` below is every people here whose
book gives the saying in a dialect and not in English, and one of theirs with no `plain` is refused.

`verified` HERE MEANS: the words are in the book (this run says so), and each was read in its place there on MADE_ON for whose the book says
it is, for the year on the title page, and for `means`, which is given only where the book itself explains the saying. It does not mean the
translation is the one its speakers would give; the card names the translator.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from verse_world import ARCHIVE, GUTENBERG, WIKI, cut, place, save, when  # noqa: E402

PACK = Path(__file__).resolve().parents[1] / 'client' / 'research' / 'proverbs__world.json'
MADE_ON = '2026-12-30'
LAND = 'the country, not one town'
REGION = 'the region, not one town'


def year(y, page):
    return when(str(y), str(y), 'record', page)


def land(name, lat, lon, page, note=LAND):
    return place(name, lat, lon, 'record', WIKI + page, note)


def book(file, title, publisher, y, told, **more):
    """A book. `file` is the copy on E:, and says where anybody can read it."""
    url = GUTENBERG + file[:-4] if file[0].isdigit() else ARCHIVE + file[3:-4]
    return {'file': file, 'url': url, 'title': title, 'publisher': publisher, 'when': year(y, more.pop('dated', url)), 'told': told, **more}


JAPAN = land('Japan', 36, 138, 'Japan')
HEARN = book('8128.txt', 'In Ghostly Japan', 'Project Gutenberg', 1899, 'Chosen and translated by Lafcadio Hearn, with the help of a Japanese friend.',
             dated=WIKI + 'Lafcadio_Hearn', people='Japanese Buddhist', place=JAPAN)
HISA = book('ia_jstor-532978.txt', 'Some Japanized Chinese Proverbs, Journal of American Folk-Lore', 'JSTOR Early Journal Content', 1896,
            'A Chinese saying that became a Japanese one. Written down in English by Michitaro Hisa.', people='Chinese and Japanese', place=JAPAN)
GOMBO = book('44866.txt', 'Gombo Zhèbes: Little Dictionary of Creole Proverbs', 'Project Gutenberg', 1885, 'Collected and translated by Lafcadio Hearn.')
JAMAICA = book('ia_jstor-532992.txt', 'Creole Folk-Lore from Jamaica, Journal of American Folk-Lore', 'JSTOR Early Journal Content', 1896,
               'Written down in Jamaican Creole by William C. Bates.', people='Jamaican', place=land('Jamaica', 18.18, -77.4, 'Jamaica'))
BOHN = book('51090.txt', 'A Polyglot of Foreign Proverbs', 'Project Gutenberg', 1857, 'Collected by Henry G. Bohn, a London publisher.')
FRENCH = {**BOHN, 'people': 'French', 'place': land('France', 47, 2, 'France')}
ITALIAN = {**BOHN, 'people': 'Italian', 'place': land('Italy', 43, 12, 'Italy')}
GERMAN = {**BOHN, 'people': 'German', 'place': land('Germany', 51, 9, 'Germany')}
DANISH = {**BOHN, 'people': 'Danish', 'place': land('Denmark', 56, 10, 'Denmark')}
TRIADS = {**book('31672.txt', 'The Triads of Ireland', 'Project Gutenberg', 1906, 'From a collection of sayings in threes, in Old Irish. Translated by Kuno Meyer in 1906.', people='Irish',
                 place=land('Ireland', 53.4494, -7.5031, 'Ireland', 'the island, not one town')),
          'when': when('0850', '0900', 'estimate', GUTENBERG + '31672', 'when the collection was made, going by its language')}
SCOTS = book('26150.txt', 'The Proverbs of Scotland', 'Project Gutenberg', 1868, 'Collected by Alexander Hislop, in Edinburgh.', people='Scottish', place=land('Scotland', 57, -4, 'Scotland'))
WELSH = book('ia_proverbswalesac00robegoog.txt', 'The Proverbs of Wales', 'Internet Archive', 1885, 'Collected and put into English by T. R. Roberts, in Penmaenmawr, Wales.', people='Welsh',
             place=land('Wales', 52.3, -3.8, 'Wales'))
MAORI = book('ia_teikamauiornewze00tayl.txt', 'Te Ika a Maui; or, New Zealand and Its Inhabitants', 'Internet Archive', 1870,
             'Written down and translated by Richard Taylor, an English missionary.', people='Māori',
             place=place('Whanganui, New Zealand', -39.9325, 175.0519, 'record', WIKI + 'Whanganui', 'one of the two places the book was published'))
MALAY = book('ia_biostor-176445.txt', 'Malay Proverbs', 'Internet Archive', 1879, 'Written down and translated by W. E. Maxwell, a British official.', people='Malay')
TURKISH = book('ia_turkishproverbs00unkngoog.txt', 'Turkish Proverbs Translated into English', 'Internet Archive', 1880, 'Printed by Armenian monks in Venice, who do not say who collected it.', people='Turkish')
BULGARIAN = book('ia_shadebalkansbei00dillgoog.txt', 'The Shade of the Balkans', 'Internet Archive', 1904, 'Translated by Henry Bernard, in a book made with the Bulgarian poet Pencho Slaveikov.', people='Bulgarian',
                 place=land('Bulgaria', 43, 25, 'Bulgaria'))
KANURI = book('ia_africannativelit00koel.txt', 'African Native Literature', 'Internet Archive', 1854,
              'Written down by Sigismund Koelle, a missionary, in Sierra Leone. Ali Eisami, a Kanuri man who had been enslaved and freed, taught him the language.', people='Kanuri',
              place=place('Borno, Nigeria', 11.5, 13, 'record', WIKI + 'Ali_Eisami', 'the region Ali Eisami came from'))
BURTON = book('ia_witandwisdomfro01burtgoog.txt', 'Wit and Wisdom from West Africa', 'Internet Archive', 1865, 'Put into a book by Richard F. Burton, a British official.')
WOLOF = {**BURTON, 'people': 'Wolof', 'place': land('Senegal', 14, -14, 'Senegal')}
TWI = {**BURTON, 'people': 'Twi (Ghana)', 'place': place('Kumasi, Ghana', 6.7, -1.625, 'record', WIKI + 'Kumasi', 'the Ashanti capital; Twi is spoken around it')}
NDAU = book('ia_jstor-535015.txt', 'Tales and Proverbs of the Vandau of Portuguese South Africa, Journal of American Folk-Lore', 'JSTOR Early Journal Content', 1922,
            'Written down by Kamba Simango, who was Ndau, with Franz Boas.', people='Ndau',
            place=place('Machanga, Mozambique', -20.94, 34.959, 'record', WIKI + 'Columbus_Kamba_Simango', 'the district Kamba Simango was born in'))
TSIMSHIAN = book('ia_jstor-534042.txt', 'Tsimshian Proverbs, Journal of American Folk-Lore', 'JSTOR Early Journal Content', 1889,
                 'Written down by Odille Morison, who was Tsimshian.', people='Tsimshian',
                 place=place('Metlakatla, British Columbia', 54.3358, -130.4433, 'record', WIKI + 'Metlakatla,_British_Columbia', 'where Odille Morison wrote from'))
RUSSIAN = book('ia_india.history.resource.40350.txt', 'On Russian Proverbs, as Illustrating Russian Manners and Customs', 'Internet Archive', 1876, 'From a paper by James Long, a missionary.', people='Russian')
CAIRO = {**book('ia_arabicproverbso00burcgoog.txt', 'Arabic Proverbs; or, The Manners and Customs of the Modern Egyptians', 'Internet Archive', 1817,
                'Written down in Cairo by Jean Louis Burckhardt, a Swiss traveler.', people='Egyptian', place=place('Cairo', 30.0444, 31.2358, 'record', WIKI + 'Cairo'))}
CREOLE = {'Martinique': land('Martinique', 14.65, -61.015, 'Martinique', 'the island, not one town'), 'Mauritius': land('Mauritius', -20.2, 57.5, 'Mauritius', 'the island, not one town'),
          'Trinidad': land('Trinidad', 10.5, -61.3, 'Trinidad', 'the island, not one town')}


def creole(island):
    return {**GOMBO, 'people': f'{island} Creole', 'place': CREOLE[island]}


JAMAICANS = {'url': 'https://jamaicans.com/jamaican-proverbs-on-patience/', 'title': 'Jamaican Proverbs on Patience', 'publisher': 'Jamaicans.com'}
ABINGTON = {'url': GUTENBERG + '10336', 'title': 'The Two Angry Women of Abington, a play of 1599', 'publisher': 'Project Gutenberg'}
FRANKLIN = {'url': GUTENBERG + '43855', 'title': 'Benjamin Franklin’s The Way to Wealth', 'publisher': 'Project Gutenberg'}
DIALECT = {'Jamaican', 'Scottish'}

# (the book, its first words, its last words, then what only this one has: `was` the same saying in its own language, first and last words;
#  `means`, in our words, from what the book says about it; `like`, a hyphen the scan's line end hides)
LINES = [
    (HEARN, 'Better to shave the heart', 'shave the head.', {'was': ('Atama soru yori', 'soré.'), 'means': 'Monks and nuns shave their heads. It is better to mend the heart than only to look the part.'}),
    (HEARN, 'Meeting is only the beginning', 'separation.', {'was': ('Au wa wakaré', 'hajimé.')}),
    (HISA, "A year's opportunities depend", 'on the dawn.', {'means': 'The first steps decide how a thing goes, or a life.'}),
    (HISA, 'Spilled water cannot', 'again reflect.', {'means': 'Like “no use crying over spilled milk”. It was often said of a divorce.'}),
    (HISA, 'Better return home and make a net', 'longing eyes.', {}),
    (creole('Martinique'), 'The stick is not stronger', 'the sabre.', {'was': ('Báton pas fò', 'sabe.')}),
    (creole('Mauritius'), 'Shingles cover everything.', 'everything.', {'was': ('Bardeaux[8]', 'tout.'), 'means': 'A family’s roof hides a good many faults. Only the rich had a shingled roof.'}),
    (creole('Martinique'), 'The rat’s gains', 'the serpent.', {'was': ('Bénéfice ratt', 'sèpent.')}),
    (creole('Trinidad'), 'Bathe other people’s children;', 'behind their ears.', {'means': 'Help people, but there is no need to be servile about it.'}),
    (JAMAICA, "Patien' man", 'jackass.', {'plain': 'A patient man drives a donkey.', 'means': 'The quickest way is not always the best way. Patience pays off.', 'means_from': JAMAICANS}),
    (JAMAICA, 'Tek time watch ants', 'him mek.', {'plain': 'Take time to watch ants, and you see how they are made.', 'means': 'Anything can be learned by watching closely, even how an ant is made.'}),
    (FRENCH, 'It is the tone that makes', 'the music.', {'was': ('C’est le ton qui', 'la musique.')}),
    (FRENCH, 'The days follow each', 'not alike.', {'was': ('Les jours se suivent', 'ressemblent pas.')}),
    (FRENCH, 'Tired folks are', 'quarrelsome.', {'was': ('Les gens fatigués', 'querelleurs.')}),
    (ITALIAN, 'Wake not a sleeping dog.', 'dog.', {'was': ('Non svegliare', 'dorme.')}),
    (ITALIAN, 'He who has a good neighbour has a', 'good morning.', {'was': ('Chi ha buon vicino', 'mattino.')}),
    (GERMAN, 'After rain comes sunshine.', 'sunshine.', {'was': ('Auf Regen folget', 'Sonnenschein.')}),
    (GERMAN, 'The sun-dial counts', 'bright hours.', {'was': ('Die Sonnenuhr', 'Stunden.')}),
    (GERMAN, 'New songs are eagerly sung.', 'sung.', {'was': ('Neue Liedlein', 'gern.')}),
    (DANISH, 'A good neighbour is better', 'far off.', {'was': ('God Nabo er', 'By.')}),
    (TRIADS, 'Three silences that are better', 'during preaching.', {}),
    (SCOTS, 'As lang lives', 'the sad.', {'plain': 'The merry man lives as long as the sad one.', 'means': 'Be merry: worrying pays for nothing.', 'means_from': ABINGTON}),
    (SCOTS, "A sma' leak", 'great ship.', {'plain': 'A small leak will sink a great ship.', 'means': 'Small things add up to a great loss. Benjamin Franklin said it of small expenses.', 'means_from': FRANKLIN}),
    (WELSH, 'After travelling everywhere', 'home.', {}),
    (WELSH, 'The best neighbour is the peacemaker.', 'peacemaker.', {}),
    (WELSH, 'Better a cottage for a home', 'a stranger.', {}),
    (MAORI, 'He who seeks finds.', 'finds.', {'was': ('Ko te kai rapu', 'te kite.')}),
    (MAORI, 'We can thoroughly search', 'heart we cannot.', {'was': ('He kokonga ware', 'ekore e taea.')}),
    (MAORI, 'The good thought springs up', 'cut down.', {}),
    (MAORI, 'When the stomach is full', 'men laugh.', {}),
    (MALAY, 'Venom loses the day', 'experience.', {'means': 'Hatred and prejudice lose their power once people know each other well.'}),
    (TURKISH, 'The tongue has no bone', 'speaks.', {}),
    (TURKISH, 'Every fish that escapes', 'than it is.', {}),
    (TURKISH, 'To the wise the noise', 'availeth not.', {}),
    (BULGARIAN, 'A crooked chimney', 'up straight.', {}),
    (BULGARIAN, 'Many winds have blown', 'the world.', {}),
    (BULGARIAN, 'Only the nightingale', 'the rose.', {}),
    (KANURI, 'at the bottom of patience', 'heaven.', {}),
    (KANURI, 'hope is the pillar', 'the world.', {}),
    (KANURI, 'wisdom is not in the eye', 'the head.', {}),
    (WOLOF, 'If the fly flies', 'to bed.', {}),
    (WOLOF, 'The great calabash- tree', 'its mother.', {'like': 'calabash-tree'}),
    (WOLOF, 'Before eating, open thy mouth.', 'mouth.', {}),
    (TWI, 'If you make friends on the road', 'be lost.', {'means': 'Take care with a sudden friendship with a stranger.'}),
    (TWI, 'He who fetches water', 'the pot.', {'means': 'Things get broken by the person who does the work, not by the one who stayed away.'}),
    (NDAU, 'The strength of the crocodile', 'the water.', {}),
    (NDAU, 'The elephant does not feel', 'his trunk', {'means': 'The rich do not feel their wealth as a burden.'}),
    (NDAU, 'Fish follow their river', 'river', {'means': 'People stand by their own family.'}),
    (TSIMSHIAN, 'A deer, although toothless', 'something', {'means': 'Do not judge people by how they look.'}),
    (TSIMSHIAN, 'It seems you think that Nass River', 'calm !', {'means': 'The mouth of the Nass is rough nearly all year, and dangerous for a canoe.',
                 'place': place('Nass River, British Columbia', 54.9769, -129.8894, 'text', WIKI + 'Nass_River', 'its mouth')}),
    (RUSSIAN, 'A guest has not to thank', 'the guest.', {}),
    (RUSSIAN, 'A kind word is better', 'a pie.', {}),
    (CAIRO, 'What can I think of thy good qualities', 'onion!', {'means': 'Every bite of an onion draws tears. It was said of people like that.'}),
]


def tidy(words: str, like: str = '') -> str:
    """The book's words with the scan's marks mended (the head of this file). PURE."""
    if like:
        words = words.replace(like.replace('-', '- '), like)
    words = re.sub(r'\[\d+\]', '', words)                         # a footnote's number
    words = re.sub(r'(?<=[a-z])- (?=[a-z])', '', words)            # a word cut at a line end
    words = re.sub(r' (?=[;,!?])', '', words)
    words = words[0].upper() + words[1:]
    return words if words[-1] in '.!?' else words + '.'


def build(folder: Path) -> tuple[dict, list[str]]:
    """(the pack, what is wrong)."""
    items, bad, texts = [], [], {}
    for n, (b, start, end, own) in enumerate(LINES, 1):
        if b['file'] not in texts:
            texts[b['file']] = ' '.join((folder / b['file']).read_text(encoding='utf-8-sig', errors='replace').split())
        try:
            words = tidy(cut(texts[b['file']], start, end), own.get('like', ''))
            was = tidy(cut(texts[b['file']], *own['was'])) if own.get('was') else ''
        except ValueError as e:
            bad.append(f'{b["people"]}: {e} in {b["file"]}')
            continue
        if b['people'] in DIALECT and not (own.get('plain') and own.get('means')):
            bad.append(f'{b["people"]}: "{words}" is in a dialect, with no plain English or no meaning')
        # The book's own explanation, unless somebody else is named.
        said_by = own.get('means_from') or {'url': b['url'], 'title': b['title'], 'publisher': b['publisher']}
        meaning = {'plain': {'en': own['plain']}, 'means': {'en': own['means']}, 'means_source': said_by} if own.get('plain') else {'means': own['means']} if own.get('means') else {}
        where = own.get('place') or b.get('place')
        items.append({
            'kind': 'proverb', 'id': f'proverbs__world__{n:03d}', 'text': words, 'people': b['people'], 'note': b['told'],
            **({'original': was} if was else {}), **meaning,
            'sources': [{'url': b['url'], 'title': b['title'], 'publisher': b['publisher'], 'licence': 'public domain in the US'}],
            'status': 'verified', 'ai_written': False, 'tags': ['folk wisdom', b['people'].lower()],
            'written': {'by': 'copied by web/tools/proverb_pack.py', 'on': MADE_ON},
            'check': {'by': 'web/tools/proverb_pack.py, and read in its place in the book', 'on': MADE_ON, 'source_url': b['url'], 'problem': '', 'fix': ''},
            'licence': 'public domain in the US', 'when': b['when'], **({'place': where} if where else {}),
        })
    said = [it['text'] for it in items]
    bad += [f'{t}: listed twice' for t in sorted({t for t in said if said.count(t) > 1})]
    return {'schema': 'nimrod.research.v1', 'kind': 'proverbs', 'name': 'world', 'generated': MADE_ON, 'items': items}, bad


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
        save(PACK, pack)
        index = json.loads((PACK.parent / 'index.json').read_text(encoding='utf-8'))
        index['packs'] = sorted({*index['packs'], PACK.name})
        save(PACK.parent / 'index.json', index)
        print(f'{len(pack["items"])} sayings written to {PACK.name}')
        return 0
    same = json.loads(PACK.read_text(encoding='utf-8')) == pack
    print(f'{len(pack["items"])} sayings, ' + ('every one as its book has it' if same else 'NOT the same as the books: run with --write and look at the change'))
    return 0 if same else 1


if __name__ == '__main__':
    sys.exit(main())
