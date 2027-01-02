"""verse_more.py - WHAT "MORE ABOUT THIS VERSE" SAYS, verse by verse (row 2.714). verse_pack.py --write writes it.

Mike, 2026-12-26: "it gives the quote, but it also says like, oh, these are the dates it was estimated. These are dates of different
translations ... links to see like this translation or that translation of it, or how they differ ... compare it to other concepts from
other philosophies and religions ... a timeline related to that verse, and then the map ... Definitions of complicated or antiquated words."

IT IS A FILE OF ITS OWN (web/client/verse_more.json), read only when somebody asks for more: every page that shows a fact reads the
research packs, and ten verses' worth of this is already a tenth of the verse pack. The verse's own item only says `more: true`.
When and where a verse was written are on the item itself (verse_pack.py PLACED), since the timeline and a map want those.

EVERY PART IS OPTIONAL, and the panel leaves out one that is not here. An entry of MORE may have:
  differ   how the translations differ, in our own words. The translations themselves are copied from their files, never typed.
  words    { word: meaning here }. None as the meaning: the site's dictionary has the right one, so its card is used. A meaning is
           written here when the dictionary's first sense is the wrong one ("thou" is 10 times 100 there).
  echoes   the same idea somewhere else. `words` is copied out of a public domain translation, and the build stops if the file does not
           have it. `says` is ours, for a translation we may not copy. `but` says how the two differ, because alike is not the same.

A COMPARISON SHOWS ONLY ONCE SOMEBODY OTHER THAN ITS WRITER HAS CHECKED IT: put its (verse, work) in CHECKED. Until then a panel shows it
only with "Only checked facts and quotes" off.
"""
from __future__ import annotations

import re
from pathlib import Path
from urllib.parse import quote

WIKI = 'https://en.wikipedia.org/wiki/'
GUTENBERG = 'https://www.gutenberg.org/ebooks/'

# The other Bibles shown beside this one: (folder and address on eBible.org, name). All public domain in the US, read 2026-12-26.
# The King James is still under a Crown patent for printing in the United Kingdom, which does not cover a website here.
# Then the year it came out, what that year is, and the page that says so.
OTHERS = (('eng-kjv2006', 'King James Version', '1611', 'published 1611', WIKI + 'King_James_Version'),
          ('eng-asv', 'American Standard Version', '1901', 'finished 1901', WIKI + 'American_Standard_Version'),
          ('engwebp', 'World English Bible', '2020', 'begun 1994, finished 2020', WIKI + 'World_English_Bible'))
# This Bible's two halves came out apart. The words here are the 1899 printing's, after Bishop Challoner's revision in the 1700s.
OWN_PAGE = WIKI + 'Douay%E2%80%93Rheims_Bible'
OWN_NEW, OWN_OLD = ('1582', 'New Testament first published 1582; this printing 1899'), ('1610', 'Old Testament finished 1610; this printing 1899')

ANALECTS = {'who': 'Confucius', 'when': ('-0475', '-0221', 'when much of the Analects was put together', WIKI + 'Analects'),
            'file': '3330.txt', 'by': 'James Legge', 'url': GUTENBERG + '3330', 'from': 'Confucianism'}
TAO = {'who': '', 'when': ('-0400', '-0300', 'the oldest traces of the book', WIKI + 'Tao_Te_Ching'),
       'file': '216.txt', 'by': 'James Legge', 'url': GUTENBERG + '216', 'from': 'Taoism'}
DHAMMAPADA = {'who': '', 'file': '2017.txt', 'by': 'F. Max Müller', 'url': GUTENBERG + '2017', 'from': 'Buddhism'}
MARCUS = {'who': 'Marcus Aurelius', 'when': ('0161', '0180', 'when he was emperor of Rome', WIKI + 'Meditations'),
          'file': '15877.txt', 'by': 'George Long', 'url': GUTENBERG + '15877', 'from': 'Stoic philosophy'}
LIVES = {'when': ('0201', '0300', 'when Diogenes Laertius wrote it down', WIKI + 'Diogenes_Laertius'),
         'file': '57342.txt', 'by': 'C. D. Yonge', 'url': GUTENBERG + '57342', 'from': 'Stoic philosophy'}
FATHERS = {'when': ('0200', '0200', 'when it was put together', WIKI + 'Pirkei_Avot'), 'from': 'Judaism'}

MORE = {
    'MAT 7:12': {
        'differ': 'All four say the same thing. The World English Bible has "whatever you desire" where the three older ones have "whatsoever".',
        'words': {'whatsoever': 'whatever; anything at all', 'the law and the prophets': 'the Jewish scriptures'},
        'echoes': [
            {**ANALECTS, 'work': 'Analects 15.23', 'words': 'What you do not want done to yourself, do not do to others.',
             'but': 'Confucius says what not to do. Matthew says what to do.'},
            {'who': 'Hillel', 'from': 'Judaism', 'work': 'Babylonian Talmud, Shabbat 31a', 'when': ('-0050', '0010', 'about when Hillel taught; it was written down later', WIKI + 'Hillel_the_Elder'),
             'says': 'Asked to sum up the whole Torah, Hillel says not to do to your neighbor what is hateful to you, and that the rest is commentary. Then he says to go and study.',
             'url': 'https://www.sefaria.org/Shabbat.31a',
             'but': 'Hillel and Matthew both call the rule a summary of the Jewish scriptures. Hillel words it as what not to do.'},
        ]},
    'MAT 5:44': {
        'differ': 'The American Standard Version is the shortest, with only loving and praying. This one adds doing good to people who hate you. The King James and the World English Bible also add blessing people who curse you. The old copies they were translated from are not all the same length.',
        'words': {'persecute': None, 'calumniate': None},
        'echoes': [
            {**DHAMMAPADA, 'work': 'Dhammapada, verse 5', 'words': 'For hatred does not cease by hatred at any time: hatred ceases by love, this is an old rule.',
             'but': 'The Dhammapada says how hatred ends. Matthew asks for love whether it ends or not.'},
        ]},
    'MAT 6:34': {
        'differ': 'Each has its own word for worrying: "solicitous" here, "take therefore no thought" in the King James, and "anxious" in the other two.',
        'words': {'solicitous': 'worried', 'morrow': 'the next day', 'evil': 'here, trouble', 'thereof': 'of it'},
        'echoes': [
            {**MARCUS, 'work': 'Meditations 7.8', 'words': 'Let not future things disturb thee, for thou wilt come to them, if it shall be necessary, having with thee the same reason which now thou usest for present things.',
             'but': 'Marcus Aurelius trusts his own reason to meet tomorrow. Matthew trusts God to.'},
            {'who': '', 'from': 'Judaism', 'work': 'Babylonian Talmud, Berakhot 9b',
             'says': 'Moses asks God not to speak of troubles still to come, because each trouble is enough in its own time.',
             'url': 'https://www.sefaria.org/Berakhot.9b', 'but': 'The saying is nearly the same. There it is Moses asking God, and here it is Jesus teaching a crowd.'},
        ]},
    'ROM 12:21': {
        'differ': 'Nearly word for word the same. "Overcome of evil", in the King James and the American Standard, is an old way to say "by evil".',
        'echoes': [
            {**DHAMMAPADA, 'work': 'Dhammapada, verse 223', 'words': 'Let a man overcome anger by love, let him overcome evil by good; let him overcome the greedy by liberality, the liar by truth!',
             'but': 'The Dhammapada goes on to greed and lying. Paul is writing about people who have wronged you.'},
            {'who': '', 'from': 'Islam', 'work': 'Quran 41:34',
             'says': 'Good and evil are not equal. Answer evil with something better, and an enemy may become like a close friend.',
             'url': 'https://quran.com/41/34', 'but': 'The Quran adds what may come of it: an enemy turned into a friend.'},
        ]},
    'PRO 16:32': {
        'differ': '"The patient man" here is "slow to anger" in the other three. This one has "cities", and the others have one city.',
        'words': {'valiant': 'here, a strong and brave fighter', 'ruleth': 'rules', 'taketh': 'takes; here, captures'},
        'echoes': [
            {**DHAMMAPADA, 'work': 'Dhammapada, verse 103', 'words': 'If one man conquer in battle a thousand times thousand men, and if another conquer himself, he is the greatest of conquerors.',
             'but': 'Both set winning a battle beside ruling yourself. Proverbs is about temper, and the Dhammapada is about the whole self.'},
            {**TAO, 'work': 'Tao Te Ching, chapter 33', 'words': 'He who overcomes others is strong; he who overcomes himself is mighty.',
             'but': 'The Tao Te Ching joins it to knowing yourself and being satisfied with what you have.'},
            {**FATHERS, 'who': 'Ben Zoma', 'work': 'Pirkei Avot 4:1', 'url': 'https://www.sefaria.org/Pirkei_Avot.4.1',
             'says': 'Ben Zoma asks who is mighty, and answers: the one who controls his own urges. Then he quotes this very verse.',
             'but': 'This one is not a coincidence. It is a Jewish teacher explaining this proverb.'},
        ]},
    'PHI 4:11': {
        'differ': '"As it were for want" here is "in respect of want" in the King James and the American Standard, and "because of lack" in the World English Bible.',
        'words': {'want': 'here, not having enough', 'whatsoever': 'whatever; anything at all', 'therewith': 'with it'},
        'echoes': [
            {'who': 'Epictetus', 'from': 'Stoic philosophy', 'work': 'Enchiridion 8', 'file': '10661.txt', 'by': 'George Long', 'url': GUTENBERG + '10661',
             'when': ('0101', '0200', 'when his student wrote it down', WIKI + 'Enchiridion_of_Epictetus'),
             'words': 'Seek not that the things which happen should happen as you wish; but wish the things which happen to be as they are, and you will have a tranquil flow of life.',
             'but': 'Epictetus finds calm by changing what he wishes for. Two verses later, Paul says his strength comes from someone else.'},
            {**TAO, 'work': 'Tao Te Ching, chapter 46', 'words': 'Therefore the sufficiency of contentment is an enduring and unchanging sufficiency.',
             'but': 'The Tao Te Ching warns against always wanting more. Paul says he has learned to be content with plenty or with little.'},
        ]},
    'JAM 1:19': {
        'differ': 'They begin differently: "You know" here, "Ye know" in the American Standard Version, "Wherefore" in the King James, and "So, then" in the World English Bible.',
        'words': {'brethren': 'brothers; here, everyone in the group', 'swift': 'quick'},
        'echoes': [
            {**LIVES, 'who': 'Zeno of Citium', 'work': 'Diogenes Laertius, Lives, book 7', 'words': 'we have two ears and only one mouth, that we may hear more and speak less.',
             'but': 'Zeno makes a joke of it. James adds being slow to anger.'},
            {**ANALECTS, 'work': 'Analects 4.24', 'words': 'slow in his speech and earnest in his conduct.',
             'but': 'Confucius sets speaking beside doing. James sets it beside listening.'},
        ]},
    'ECC 3:1': {
        'differ': 'All four name a season. The other three go on to a time for every purpose. This one says that all things pass in their times.',
        'echoes': [
            {**MARCUS, 'work': 'Meditations 4.23', 'words': 'Nothing for me is too early nor too late, which is in due time for thee.',
             'but': 'Marcus Aurelius is speaking to the universe, and he is glad of its timing. Ecclesiastes goes on to say that people cannot work the timing out.'},
        ]},
    'PSA 103:24': {
        'differ': '"How great are thy works" here is "how manifold", meaning many and varied, in the King James and the American Standard, and "how many" in the World English Bible. The American Standard calls God "Jehovah".',
        'words': {'thy': 'your', 'thou': 'you', 'hast': 'have'},
        'echoes': [
            {'who': '', 'from': 'Ancient Egyptian religion', 'work': 'Great Hymn to the Aten',
             'when': ('-1375', '-1325', 'about when the hymn was composed', WIKI + 'Great_Hymn_to_the_Aten'),
             'place': ('Amarna', 30.8982, 27.6441, 'archaeology', 'https://pleiades.stoa.org/places/149576487', 'where the hymn was carved in a tomb'),
             'says': 'The hymn thanks the Aten, the disk of the sun, for making the earth and everything alive on it, and wonders at how much there is.',
             'url': 'https://www.thetorah.com/article/psalm-104-and-its-parallels-in-pharaoh-akhenatens-hymn',
             'but': 'The two are clearly alike. Scholars still argue about whether one led to the other. In the hymn the sun is the god, and in the psalm God made the sun.'},
        ]},
    'JOH 1:1': {
        'differ': 'All four are exactly the same here, which is rare.',
        'words': {'Word': 'in Greek, logos, which also means reason'},
        'echoes': [
            {**LIVES, 'who': 'Zeno of Citium and other Stoics', 'work': 'Diogenes Laertius, Lives, book 7',
             'words': 'That the active is the reason which exists in the passive, that is to say, God.',
             'but': 'The Stoics used the same Greek word, logos, for the reason that runs through everything. In John, the Word is someone, who becomes a person a few verses on.'},
        ]},
}

NEW_TESTAMENT = 'MAT MAR LUK JOH ACT ROM 1CO 2CO GAL EPH PHI COL 1TH 2TH 1TI 2TI TIT PHM HEB JAM 1PE 2PE 1JO 2JO 3JO JUD REV'.split()

# (verse, work): a comparison somebody other than its writer has checked: the day, what was compared, and the page it was compared with.
# All by the fact checker (Plumb, row 2.972), who also read its date, its place, and what it says about how the two differ.
CHECKED: dict[tuple[str, str], str] = {
    ('MAT 7:12', 'Analects 15.23'): '2027-01-02, the quotation, in the book itself: https://www.gutenberg.org/ebooks/3330',
    ('MAT 7:12', 'Babylonian Talmud, Shabbat 31a'): '2027-01-02, our own words, against the page: https://www.sefaria.org/Shabbat.31a',
    ('MAT 5:44', 'Dhammapada, verse 5'): '2027-01-02, the quotation, in the book itself: https://www.gutenberg.org/ebooks/2017',
    ('MAT 6:34', 'Meditations 7.8'): '2027-01-02, the quotation, in the book itself: https://www.gutenberg.org/ebooks/15877',
    ('MAT 6:34', 'Babylonian Talmud, Berakhot 9b'): '2027-01-02, our own words, against the page: https://www.sefaria.org/Berakhot.9b',
    ('ROM 12:21', 'Dhammapada, verse 223'): '2027-01-02, the quotation, in the book itself: https://www.gutenberg.org/ebooks/2017',
    ('ROM 12:21', 'Quran 41:34'): '2027-01-02, our own words, against the page: https://quran.com/41/34',
    ('PRO 16:32', 'Dhammapada, verse 103'): '2027-01-02, the quotation, in the book itself: https://www.gutenberg.org/ebooks/2017',
    ('PRO 16:32', 'Tao Te Ching, chapter 33'): '2027-01-02, the quotation, in the book itself: https://www.gutenberg.org/ebooks/216',
    ('PRO 16:32', 'Pirkei Avot 4:1'): '2027-01-02, our own words, against the page: https://www.sefaria.org/Pirkei_Avot.4.1',
    ('PHI 4:11', 'Enchiridion 8'): '2027-01-02, the quotation, in the book itself: https://www.gutenberg.org/ebooks/10661',
    ('PHI 4:11', 'Tao Te Ching, chapter 46'): '2027-01-02, the quotation, in the book itself: https://www.gutenberg.org/ebooks/216',
    ('JAM 1:19', 'Diogenes Laertius, Lives, book 7'): '2027-01-02, the quotation, in the book itself: https://www.gutenberg.org/ebooks/57342',
    ('JAM 1:19', 'Analects 4.24'): '2027-01-02, the quotation, in the book itself: https://www.gutenberg.org/ebooks/3330',
    ('ECC 3:1', 'Meditations 4.23'): '2027-01-02, the quotation, in the book itself: https://www.gutenberg.org/ebooks/15877',
    ('PSA 103:24', 'Great Hymn to the Aten'): '2027-01-02, our own words, against the page: https://www.thetorah.com/article/psalm-104-and-its-parallels-in-pharaoh-akhenatens-hymn',
    ('JOH 1:1', 'Diogenes Laertius, Lives, book 7'): '2027-01-02, the quotation, in the book itself: https://www.gutenberg.org/ebooks/57342',
}


def _when(w) -> dict:
    a, b, note, page = w
    return {'from': a, 'to': b, 'precision': 'year', 'about': True, 'note': note, 'known': 'estimate', 'source': page}


def _place(p) -> dict:
    name, lat, lon, known, page, note = p
    return {'name': name, 'lat': lat, 'lon': lon, **({'note': note} if note else {}), 'known': known, 'source': page}


def _plain(text: str) -> str:
    return ' '.join(text.replace('’', "'").split())


def bible_lines(folder: Path) -> dict[str, str]:
    """A Bible's one-verse-a-line file, without its marks for a new paragraph and for a word the translators added."""
    out = {}
    for line in next((folder / 'vpl').glob('*_vpl.txt')).read_text(encoding='utf-8-sig').splitlines():
        m = re.match(r'(\w{3} \d+:\d+) (.*\S)', line)
        if m:
            out[m[1]] = ' '.join(re.sub(r'[¶\[\]]', '', m[2]).split())
    return out


def build(downloads: Path, own: dict[str, str], page_of, usual_place, said_elsewhere) -> tuple[dict[str, dict], list[str]]:
    """({code: what the panel shows}, what is wrong). `own`: this Bible's verses. `page_of(code)`: its page. `usual_place(code)`: the
    same verse as the other Bibles number it. `said_elsewhere(code)`: 'Psalm 104:24', as they say it."""
    bad, out = [], {}
    bibles = [(*o, bible_lines(downloads / f'ebible_{o[0]}')) for o in OTHERS]
    texts = {}
    for code, m in MORE.items():
        year, dated = OWN_NEW if code.split(' ')[0] in NEW_TESTAMENT else OWN_OLD
        versions = [{'translation': 'Douay-Rheims', 'text': own[code], 'year': year, 'dated': dated, 'url': page_of(code), 'source': OWN_PAGE}]
        for folder, name, year, dated, source, lines in bibles:
            words = lines.get(usual_place(code))
            if not words:
                bad.append(f'{code}: not in the {name}')
                continue
            versions.append({'translation': name, 'text': words, 'year': year, 'dated': dated,
                             'url': f'https://ebible.org/details.php?id={folder}', 'source': source})
        echoes = []
        for e in m.get('echoes', []):
            item = {k: e[k] for k in ('from', 'who', 'work', 'words', 'says', 'by', 'url', 'but') if e.get(k)}
            if 'words' in e:
                f = e['file']
                texts.setdefault(f, _plain((downloads / 'wisdom_texts' / f).read_text(encoding='utf-8-sig')))
                if _plain(e['words']) not in texts[f]:
                    bad.append(f'{code}: {e["work"]} does not say it in those words in {f}')
            if 'when' in e:
                item['when'] = _when(e['when'])
            if 'place' in e:
                item['place'] = _place(e['place'])
            item['status'] = 'verified' if (code, e['work']) in CHECKED else 'unverified'
            echoes.append(item)
        for w in m.get('words', {}):
            if w.lower() not in own[code].lower():
                bad.append(f'{code}: explains "{w}", which is not in the verse')
        # Bible Gateway shows a verse in every English translation it has a license for, on one page.
        out[code] = {'versions': versions, 'differ': m.get('differ', ''),
                     'compare': 'https://www.biblegateway.com/verse/en/' + quote(said_elsewhere(code), safe=':'),
                     'words': [{'word': w, **({'means': s} if s else {})} for w, s in m.get('words', {}).items()], 'echoes': echoes}
    return out, bad
