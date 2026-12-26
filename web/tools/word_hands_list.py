"""word_hands_list.py - the bigger word list for Word Hands, from SCOWL (row 2.719).

    py -3.13 web/tools/word_hands_list.py --scowl <scowl-2020.12.07 folder> --enable <enable1.txt> [--check]

Mike, 2026-12-22, after his first games: "You should get all those like niche words that a lot of people play". The game
took the word builder's accept list (SCOWL at size 50 and below, 3 to 8 letters), which has no NOG and no JO, and stops at
eight letters in a game with hands of ten.

WHAT IT MAKES: web/client/word_hands_words.js, the words SCOWL lists at size 70 and below, 3 to 10 letters (11 with a
"qu", which is one card), that the accept list does not have. The two together are what a person may play. Its own file, not
a bigger accept list, because that one is the word builder's, the crossword's and the jumble's too: there a list this wide
would call strings "words" that nobody asked for, and every one of those pages would load it.

SIZE 70, NOT 80, ARGUED. FOR 80: it takes in the ENABLE word-game list whole. AGAINST, and it wins: 80 also takes in the UK
Advanced Cryptics Dictionary, whose own terms ask for its notice to be shown prominently, and it nearly triples the file.
ENABLE is public domain by itself, and is in since 2026-12-23 (Mike's yes): the words tile-game players know.

The two-letter words and the short favourites that are above size 70 are written by hand in word_hands.js.
"""
import argparse
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import word_builder_lists as T  # noqa: E402

OUT = os.path.join(HERE, '..', 'client', 'word_hands_words.js')
SIZES = (10, 20, 35, 40, 50, 55, 60, 70)
LONGEST = 10          # the biggest hand


# Kept out here and not in word_filter.js: the noun is an ordinary word (a person, with a capital), and only the verb is a slur.
# A game has no capitals, so only the verb could be meant.
SLUR_AS_PLAYED = {'jew', 'jewed', 'jewing', 'jews'}

# NOT WORDS: written short forms that are never anything else, and are read out as the longer words (Mike, 2026-12-26: "you could
# just throw together pretty much any group of letters and be like, oh, that's the abbreviation for this obscure thing").
# Every accepted word was looked up in WordNet and in Wiktionary; these are what is left when a word with any other meaning stays
# (MON is a Japanese badge, and "man" in some dialects), and so does a shortened word people SAY: condo, limo, prez, amu, kbar.
NEVER_A_WORD = {'csc', 'csch', 'dkl', 'hhd', 'kcal', 'psia', 'psid'}


def fits(w):
    return 3 <= len(w) and len(w) - w.count('qu') <= LONGEST


def accept_words():
    with open(T.OUT, encoding='utf-8') as f:
        src = f.read()
    return set(src[src.index('const TEXT = `') + 14:src.rindex('`')].split())


def read_enable(path):
    with open(path, encoding='ascii') as f:
        return {w for w in (line.strip().lower() for line in f) if re.fullmatch('[a-z]+', w)}


def rows_of(words):
    rows, row = [], ''
    for w in words:
        if len(row) + len(w) + 1 > 118:
            rows.append(row)
            row = ''
        row = (row + ' ' + w) if row else w
    return rows + [row]


def make(scowl_folder, enable=None):
    words = set(T.read_scowl(scowl_folder, SIZES))
    if enable:
        words |= read_enable(enable)
    words = sorted(w for w in words - accept_words() if fits(w) and not T.is_slur(w) and w not in SLUR_AS_PLAYED | NEVER_A_WORD)
    head = ('// word_hands_words.js - MORE WORDS FOR WORD HANDS (row 2.719). Data, no DOM. Generated.\n//\n'
            '// What a person may play is this list and word_builder_accept.js together. The game never plays or hints one of\n'
            '// these: they are here so a real word somebody knows is not turned down.\n//\n')
    note = T.notice(scowl_folder).replace('at size 50 and below, by web/tools/word_builder_lists.py',
                                          'at size 70 and below, by web/tools/word_hands_list.py').replace('3 to 8 letters', '3 to 10 letters')
    if enable:
        note += ('//\n// AND FROM ENABLE (enable1.txt, 172,823 words, by Alan Beale and M. Cooper; the copy at github.com/dolph/dictionary),\n'
                 '// "herewith formally released into the Public Domain".\n'
                 '// Credit is given here because its makers ask for it.\n')
    return words, (head + note + '\nconst TEXT = `\n' + '\n'.join(rows_of(words)) + '\n`;\n\n'
                   '/** Every one of them, sorted. */\nexport const MORE = Object.freeze(TEXT.split(/\\s+/).filter(Boolean));\n')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--scowl', required=True)
    ap.add_argument('--enable', required=True)
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args()
    words, js = make(a.scowl, a.enable)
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
