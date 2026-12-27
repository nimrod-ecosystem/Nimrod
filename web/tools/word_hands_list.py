"""word_hands_list.py - the bigger word list for Word Hands, from SCOWL (row 2.719).

    py -3.13 web/tools/word_hands_list.py --scowl <scowl-2020.12.07 folder> --enable <enable1.txt>
        --wiktionary <kaikki.org-dictionary-English.jsonl.gz> [--check]

Mike, 2026-12-22, after his first games: "You should get all those like niche words that a lot of people play". The game
took the word builder's accept list (SCOWL at size 50 and below, 3 to 8 letters), which has no NOG and no JO, and stops at
eight letters in a game with hands of ten.

WHAT IT MAKES: web/client/word_hands_words.js, the words SCOWL lists at size 70 and below, 3 to 10 letters (11 with a
"qu", which is one card), that the accept list does not have. The two together are what a person may play. Its own file, not
a bigger accept list, because that one is the word builder's, the crossword's and the jumble's too: there a list this wide
would call strings "words" that nobody asked for, and every one of those pages would load it.

ENABLE is public domain by itself, and is in since 2026-12-23 (Mike's yes): the words tile-game players know.

THE OTHER SPELLINGS, AND SIZE 80 (Mike, 2026-12-26: "see if you can find any free word list"; "better too many words than too few").
  - Size 70 and below in the British, Canadian and Australian lists and the two commoner lists of variants: COLOURFUL, PYJAMA and
    FACELIFT were refused, because only the American lists were read.
  - Size 80, and the rare variants, WHEN WIKTIONARY DEFINES THE WORD as an ordinary one: not only as an abbreviation, a
    misspelling or a letter's name. That check is what keeps odd strings out of a list that wide. Only the yes or no is taken from
    Wiktionary here; its text is in meanings_wiktionary/, under its own licence.
  - 80 was turned down before for its size and because it holds the UK Advanced Cryptics Dictionary (UKACD), whose terms ask for its
    notice and its whole document. Both go in the file now, and the check keeps the file to about half as big again.
  - NOT YAWL's whole list, the best known free one: its own README says one of its sources was an "OSW clone", a copy of the
    official British Scrabble words. SCOWL takes only its author's own few words from it.
  - Of the words this adds, one that Wiktionary marks as a slur or offensive in any meaning is left out, with its forms, and so is one it marks vulgar
    that word_filter.js does not know, because a screen set to hold such words back could not. The names of medicines are left out
    too: made up by their makers or a committee, and nobody's word-game words.

The two-letter words and the short favourites that are above size 70 are written by hand in word_hands.js.
"""
import argparse
import gzip
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import word_builder_lists as T  # noqa: E402

OUT = os.path.join(HERE, '..', 'client', 'word_hands_words.js')
SIZES = (10, 20, 35, 40, 50, 55, 60, 70)
SPELLINGS = tuple(f'{place}{kind}-words' for place in ('british', 'british_z', 'canadian', 'australian') for kind in ('', '_variant_1', '_variant_2')
                  if not (place == 'british_z' and kind)) + ('variant_1-words', 'variant_2-words')
WIDE = 80             # with Wiktionary's word for it
LONGEST = 10          # the biggest hand


# Kept out here and not in word_filter.js: the noun is an ordinary word (a person, with a capital), and only the verb is a slur.
# A game has no capitals, so only the verb could be meant.
SLUR_AS_PLAYED = {'jew', 'jewed', 'jewing', 'jews'}
# Found by reading the wider words of 2026-12-26: relatives of a slur that Wiktionary does not define, or does not mark.
SLUR_BY_HAND = set('blackie blackies boongs chinkie chinkies coloureds coonass coonasses copperskin crippledom dykier dykiest faggery faggier '
                   'faggiest finocchio gippos gringa gringas gyppo gyppos kanaka kanakas mulatta mulattas mulattos negrohead negroheads negroidal negroisms '
                   'negrophil negrophils nigritude nigritudes octaroon octaroons piccanin piccanins poufter poufters quarteroon quarteroons siwash tonk wopped '
                   'wopping'.split())

# NOT WORDS: written short forms that are never anything else, and are read out as the longer words (Mike, 2026-12-26: "you could
# just throw together pretty much any group of letters and be like, oh, that's the abbreviation for this obscure thing").
# Every accepted word was looked up in WordNet and in Wiktionary; these are what is left when a word with any other meaning stays
# (MON is a Japanese badge, and "man" in some dialects), and so does a shortened word people SAY: condo, limo, prez, amu, kbar.
NEVER_A_WORD = {'aeq', 'csc', 'csch', 'dkl', 'hhd', 'kcal', 'psia', 'psid'}


def fits(w):
    return 3 <= len(w) and len(w) - w.count('qu') <= LONGEST


def accept_words():
    with open(T.OUT, encoding='utf-8') as f:
        src = f.read()
    return set(src[src.index('const TEXT = `') + 14:src.rindex('`')].split())


def read_enable(path):
    with open(path, encoding='ascii') as f:
        return {w for w in (line.strip().lower() for line in f) if re.fullmatch('[a-z]+', w)}


def read_part(scowl_folder, part, sizes):
    """The words of these SCOWL lists. Not every list has every size."""
    out = set()
    for size in sizes:
        p = os.path.join(scowl_folder, 'final', '%s.%d' % (part, size))
        if os.path.exists(p):
            with open(p, encoding='latin-1') as f:
                out |= {w for w in (line.strip() for line in f) if re.fullmatch('[a-z]+', w)}
    return out


NOT_A_WORD = {'abbreviation', 'initialism', 'acronym', 'contraction', 'symbol', 'misspelling', 'pronunciation-spelling', 'Internet', 'eye-dialect'}
HATE = {'slur', 'ethnic', 'offensive'}
WORD_KINDS = {'noun', 'verb', 'adj', 'adv', 'intj', 'pron', 'prep', 'conj', 'num', 'det'}
SHORT_FORM = re.compile(r'\bletters?\b.*\b(alphabet|script)|^the (name|letter)|initialism|abbreviation|acronym', re.I)


def read_wiktionary(path, wanted):
    """{word: [(kind, tags, meaning, the words it is a form of), ...]} for the words in `wanted`, and
    every word there with a meaning marked as hateful."""
    out, bad = {}, set()
    with gzip.open(path, 'rt', encoding='utf-8') as f:
        for line in f:
            e = json.loads(line)
            w = e.get('word', '')
            if any(HATE & set(s.get('tags', [])) for s in e.get('senses', [])):
                bad.add(w)
            if w in wanted:
                for s in e.get('senses', []):
                    out.setdefault(w, []).append((e.get('pos'), set(s.get('tags', [])), (s.get('glosses') or [''])[-1],
                                                  [x['word'] for x in (s.get('form_of') or s.get('alt_of') or [])]))
    return out, bad


def defined(w, senses, seen=None):
    """Has it one meaning as an ordinary word? A form of a word that has none ("bs", of the letter) has none either."""
    seen = {} if seen is None else seen
    if w not in seen:
        seen[w] = False
        for kind, tags, gloss, of in senses.get(w, []):
            if kind not in WORD_KINDS or not gloss or tags & NOT_A_WORD or (len(w) < 4 and SHORT_FORM.search(gloss)):
                continue
            if any(len(b) < 2 or not re.fullmatch('[a-z]+', b) or (b in senses and not defined(b, senses, seen)) for b in of):
                continue
            seen[w] = True
            break
    return seen[w]


def wider(scowl_folder, wiktionary, have):
    """The other spellings, and size 80, that `have` lacks (the docstring at the top says which and why)."""
    free = {w for part in SPELLINGS for w in read_part(scowl_folder, part, SIZES)}
    check = {w for part in SPELLINGS for w in read_part(scowl_folder, part, (WIDE,))}
    check |= {w for part in ('english-words', 'american-words') for w in read_part(scowl_folder, part, (WIDE,))}
    check |= read_part(scowl_folder, 'variant_3-words', SIZES + (WIDE,))
    free, check = ({w for w in s if fits(w) and w not in have} for s in (free, check))
    (senses, bad), seen = read_wiktionary(wiktionary, free | check), {}

    def hateful(w):
        near = {w, *(b for _, _, _, of in senses.get(w, []) for b in of), *([w[:-1]] if w.endswith('s') else [])}
        return w in SLUR_BY_HAND or any(b in bad or T.is_slur(b) for b in near)

    def vulgar(w):
        return any('vulgar' in tags for _, tags, _, _ in senses.get(w, []))
    return {w for w in free | {w for w in check if defined(w, senses, seen)}
            if not hateful(w) and not medicine(w, senses) and (T.kind_of(w) or not vulgar(w))}


MEDICINE = re.compile(r'\b(drugs?|medications?|medicines?|antibiotic|antiviral|antifungal|anti-inflammatory|anesthetic|anaesthetic|sedative|'
                      r'antidepressant|antihistamine|diuretic|vasodilator|analgesic|anticonvulsant|antipsychotic|tranquilli[sz]er)\b', re.I)


def medicine(w, senses):
    """A noun every meaning of which is a medicine, or the plural of one."""
    of = {b for _, _, _, bases in senses.get(w, []) for b in bases if b in senses}
    here = [g for kind, _, g, bases in senses.get(w, []) if not bases]
    return all(MEDICINE.search(g) for g in here) if here else bool(of) and all(medicine(b, senses) for b in of if b != w)


def rows_of(words):
    rows, row = [], ''
    for w in words:
        if len(row) + len(w) + 1 > 118:
            rows.append(row)
            row = ''
        row = (row + ' ' + w) if row else w
    return rows + [row]


def make(scowl_folder, enable=None, wiktionary=None):
    words = set(T.read_scowl(scowl_folder, SIZES))
    if enable:
        words |= read_enable(enable)
    if wiktionary:
        american = read_part(scowl_folder, 'english-words', SIZES) | read_part(scowl_folder, 'american-words', SIZES)
        words |= wider(scowl_folder, wiktionary, words | accept_words() | american)
    words = sorted(w for w in words - accept_words() if fits(w) and not T.is_slur(w) and w not in SLUR_AS_PLAYED | SLUR_BY_HAND | NEVER_A_WORD)
    head = ('// word_hands_words.js - MORE WORDS FOR WORD HANDS (row 2.719). Data, no DOM. Generated.\n//\n'
            '// What a person may play is this list and word_builder_accept.js together. The game never plays or hints one of\n'
            '// these: they are here so a real word somebody knows is not turned down.\n//\n')
    note = T.notice(scowl_folder).replace('at size 50 and below, by web/tools/word_builder_lists.py',
                                          'at size 70 and below, by web/tools/word_hands_list.py').replace('3 to 8 letters', '3 to 10 letters')
    if enable:
        note += ('//\n// AND FROM ENABLE (enable1.txt, 172,823 words, by Alan Beale and M. Cooper; the copy at github.com/dolph/dictionary),\n'
                 '// "herewith formally released into the Public Domain".\n'
                 '// Credit is given here because its makers ask for it.\n')
    if wiktionary:
        with open(os.path.join(scowl_folder, 'r', 'ukacd', 'readme.txt'), encoding='latin-1') as f:
            ukacd = f.read().replace('\r', '').strip('\n')
        note += ('//\n// AND SCOWL\'S OTHER SPELLINGS (British, Canadian, Australian, variants) at size 70 and below, and its size 80 where\n'
                 '// English Wiktionary (https://en.wiktionary.org) defines the word. Size 80 takes in the UK Advanced Cryptics Dictionary:\n'
                 '// Copyright (c) J Ross Beresford 1993-2000. All Rights Reserved. Its document follows, whole, as its terms ask.\n//\n'
                 + '\n'.join(('//   ' + line).rstrip() for line in ukacd.split('\n')) + '\n')
    return words, (head + note + '\nconst TEXT = `\n' + '\n'.join(rows_of(words)) + '\n`;\n\n'
                   '/** Every one of them, sorted. */\nexport const MORE = Object.freeze(TEXT.split(/\\s+/).filter(Boolean));\n')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--scowl', required=True)
    ap.add_argument('--enable', required=True)
    ap.add_argument('--wiktionary', required=True)
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args()
    words, js = make(a.scowl, a.enable, a.wiktionary)
    if a.check:
        with open(OUT, encoding='utf-8') as f:
            same = f.read() == js
        print('word_hands_words.js is %s' % ('up to date' if same else 'NOT what the sources make: run the tool'))
        sys.exit(0 if same else 1)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(js)
    print('%d words, %d bytes -> %s' % (len(words), len(js.encode()), os.path.normpath(OUT)))


if __name__ == '__main__':
    main()
