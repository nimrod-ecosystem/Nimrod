"""word_origins_wiktionary.py - where each of Did you know's words came from, from Wiktionary (row 2.907, with 2.741).

    py -3.13 web/tools/word_origins_wiktionary.py --wiktionary <kaikki.org-dictionary-English.jsonl.gz> [--check] [--show]

Mike, 2026-12-30: "when it's giving just words ... the etymology of the word ... as well as where it came from and when."

ITS OWN FOLDER, web/client/word_origins_wiktionary/, for the reason in word_meanings_wiktionary.py: the licence (CC BY-SA 4.0) has anything
adapted from this text shared the same way. One file reads it (word_origin.js; server/register.py ONE_HOME). Do not copy a line of it into
research/ or a question pack, and do not give it to anything that writes our own words.

WHAT IT MAKES: origins.json, {"words": {word: {kind of word: {"from"?: "...", "when"?: {...}}}}}, for the words in research/.

THE TEXT IS WIKTIONARY'S OWN, SHORTENED AND NOT REWORDED, so its "perhaps" and "probably" stay. It is the first sentence about the origin,
ending where the written record does: a form with a star ("*krītan") is one that scholars worked out and nobody wrote down, and a card is
no place to explain that. A word in another alphabet is given in ours, as Wiktionary spells it.

A WORD WITH TWO HISTORIES (a "bat" that flies, a "bat" that hits) is left out, unless somebody read both and said which one our meaning is (WHICH).

THE DATES ARE READ BY A PERSON, NOT BY A PATTERN. Of the 48 origins that mention a year or a century, half mean something else: another sense, a
book's year, when a different word went out of use. DATES has the ones that say when this word was first written in English, each with
the words that say so, and the tool stops if Wiktionary no longer has them. NO PLACES: a language is not a point on a map.
"""
import argparse
import difflib
import gzip
import json
import os
import re
import sys

import word_meanings as W

OUT = os.path.join(W.CLIENT, 'word_origins_wiktionary', 'origins.json')
KIND = {'noun': 'noun', 'verb': 'verb', 'adjective': 'adj', 'adverb': 'adv', 'interjection': 'intj', 'pronoun': 'pron', 'preposition': 'prep',
        'conjunction': 'conj', 'determiner': 'det'}
# About two lines on a card; the longest ones are cut back to an earlier ", from".
LONG = 200
# {word: Wiktionary's number for the history of the meaning we give}, read 2026-12-30.
WHICH = {**{w: '1' for w in ('abate arm ball bath bird car cat cookie curious dad ear eye fish good habit house improve journey kindle like long me mother '
                             'name neck number on pernicious pig precarious read school snack snow sock sun tend wall we wear yearn yoke').split()},
         'cook': '2', 'hamper': '2', 'please': '2'}
# Read, and what is left of the sentence is not where the word came from.
SAYS_NOTHING = {'harbinger', 'hi', 'mercurial', 'recalcitrant', 'wistful', 'zipper'}
# The sentence is the date and no more, so the card says the date once.
ONLY_A_DATE = {'brevity', 'dearth', 'hello', 'prolific', 'quandary', 'sycophant'}


def year(y, about=False):
    return {'from': str(y), 'to': str(y), 'precision': 'year', **({'about': True} if about else {})}


def century(n, about=False):
    return {'from': str(n * 100 - 99), 'to': str(n * 100), 'precision': 'century', **({'about': True} if about else {})}


DATES = {
    'aberration': ('first attested in 1594', year(1594)), 'accurate': ('First attested in 1610', year(1610)),
    'ardent': ('First attested circa 14th century', century(14, True)), 'brevity': ('First attested in English in 1509', year(1509)),
    'cry': ('Middle English crien (13th century)', century(13)), 'culminate': ('First attested in 1647', year(1647)),
    'dad': ('dadd, dadde (circa 1500)', year(1500, True)), 'dearth': ('at least as early as the late 1300s', century(14)),
    'efficient': ('1398, “making,”', year(1398)), 'exacerbate': ('First attested in 1660', year(1660)),
    'gregarious': ('First attested in 1688', year(1688)), 'hello': ('First attested in 1826', year(1826)),
    'hug': ('earlier hugge (“to embrace, clasp with the arms”) (1560)', year(1560)), 'idiosyncrasy': ('First attested in 1604', year(1604)),
    'negotiate': ('1598', year(1598, True)), 'obfuscate': ('the verb in 1536', year(1536)), 'obvious': ('16th century, from Latin obvius', century(16)),
    'ostentatious': ('Originated 1590', year(1590)), 'petrichor': ('in 1964 for the article', year(1964)),
    'predict': ('Early 17th century, from Latin', century(17)), 'prolific': ('First use appears c. 1635', year(1635, True)),
    'quandary': ('16th century', century(16)), 'rancor': ('First attested in the 13th century', century(13)),
    'repudiate': ('First attested in 1543', year(1543)), 'ruminate': ('First attested in 1533', year(1533)),
    'serendipity': ('Coined by English writer and politician Horace Walpole in 1754', year(1754)), 'sycophant': ('First attested in 1537', year(1537)),
    'truculent': ('First attested circa 1540', year(1540, True)), 'venerate': ('First attested in 1623', year(1623)),
    'vicarious': ('First attested in the 17th century', century(17)),
}


def our_words():
    """{word: its kinds} in research/."""
    folder, out = os.path.join(W.CLIENT, 'research'), {}
    with open(os.path.join(folder, 'index.json'), encoding='utf-8') as f:
        packs = json.load(f)['packs']
    for name in packs:
        with open(os.path.join(folder, name), encoding='utf-8') as f:
            for it in json.load(f).get('items') or []:
                if it.get('kind') == 'word' and it.get('part_of_speech') in KIND:
                    out.setdefault(it['word'], set()).add(it['part_of_speech'])
    return out


def read(path, words):
    """{(word, Wiktionary's kind): [(number, text)]}, each history once, in Wiktionary's order."""
    got = {}
    with gzip.open(path, 'rt', encoding='utf-8') as f:
        for line in f:
            if not any(w in words for w in re.findall(r'"word": ?"([^"]*)"', line)):
                continue
            e = json.loads(line)
            if e.get('lang_code') == 'en' and e.get('word') in words and e.get('etymology_text'):
                lst = got.setdefault((e['word'], e.get('pos')), [])
                one = (str(e.get('etymology_number') or 1), e['etymology_text'])
                if one not in lst:
                    lst.append(one)
    return got


def cuts(text, pattern):
    """Where `pattern` is found outside brackets and quotation marks."""
    depth, at = 0, []
    for i, c in enumerate(text):
        if c in '(“[':
            depth += 1
        elif c in ')”]':
            depth = max(0, depth - 1)
        if depth == 0 and re.match(pattern, text[i:]):
            at.append(i)
    return at


OTHER = '\u0370-\u1cff\u1f00-\u1fff\u2c80-\ua7ff\uaa00-\ud7ff\uf900-\ufdff\ufe70-\ufeff'      # letters that are not ours


def plain(text):
    """Another alphabet's word as Wiktionary spells it in ours: "Ancient Greek πραγματικός (pragmatikós, “active”)"."""
    text = re.sub('[%s][%s\u0300-\u036f\\s‎]*\\((?![“])([^,()“”]+)(?:, )?([^()]*)\\)' % (OTHER, OTHER), lambda m: m[1] + (' (%s)' % m[2] if m[2] else ''), text)
    return re.sub(r'\s+', ' ', text).strip()


def two(spellings, word):
    """The two old spellings most like the word now, in the order they were in."""
    best = sorted(spellings, key=lambda x: -difflib.SequenceMatcher(None, x, word).ratio())[:2]
    return ', '.join(dict.fromkeys(x for x in spellings if x in best))


def short(text, word):
    """The first sentence of an origin, or '' when what is left says nothing."""
    lines = [x.strip() for x in text.split('\n') if x.strip()]
    if lines and lines[0].startswith('Etymology tree'):      # a drawing of it, then the sentence
        lines = [x for x in lines[1:] if ' ' in x and re.search(r'\b(from|From|of|Of)\b', x) and not re.match(r'(Proto|Old|Middle|Latin|Ancient)\b', x)]
    lines = [x for x in lines if x != 'PIE word']            # a label it puts above some of them
    if not lines:
        return ''
    s = plain(lines[0])
    ends = [i for i in cuts(s, r'\. [A-Z"“]') if not re.search(r'\b(cf|etc|c|ca|e\.g|i\.e|St|Dr)$', s[:i])]
    s = (s[:ends[0]] if ends else s).rstrip('. ')
    star = [i for i in cuts(s, r'(,| \+|;)? ?(ultimately |itself |probably |perhaps |possibly )*(from|From|of) [^,;]*\*') if i]
    if star:
        s = s[:star[0]]
    elif '*' in s:
        return ''
    if len(s) > LONG:
        at = [i for i in cuts(s, r'(, (ultimately |itself )?from |;|, (cognate|compare|related|equivalent|whence)| \((cognate|compare|whence))') if 0 < i <= LONG]
        if not at:
            return ''
        s = s[:at[-1]]
    # Directions to somebody reading the page, and a spelling list longer than two.
    s = re.sub(r' ?\(see [^()]*(\([^()]*\))?[^()]*\)| ?\[[^\[\]]*\]|[;,–] ?(see|compare) .*$|[;,] either\b.*$|, \*[^\s,;()]+', '', s)
    s = re.sub(r'\b((?:Middle|Old) English )([^\s,()]+(?:, [^\s,()]+){2,})(?=,|;| \(|$)', lambda m: m[1] + two(m[2].split(', '), word), s)
    if s.count('(') > s.count(')'):                          # cut inside a bracket
        s = s[:s.rfind('(')]
    s = re.sub(r', (root|alteration)$|^English \w+ (?=From )', '', s.strip(' ,;–'))
    s = re.sub(r'^((The )?([Nn]oun|[Vv]erb|[Aa]djective)( sense)? (is )?(derived )?from|Inherited from|From) ', '', s)
    return '' if len(s) < 6 or re.search('[%s]' % OTHER, s) else s


def make(path):
    words = our_words()
    got = read(path, words)
    out, left, wrong = {}, [], []
    for w in sorted(words):
        for kind in sorted(words[w]):
            all_ = got.get((w, KIND[kind]), [])
            want = WHICH.get(w)
            one = [t for n, t in all_ if n == want] if want else [t for _, t in all_]
            text = short(one[0], w) if len(one) == 1 and w not in SAYS_NOTHING else ''
            if not text:
                left.append('%s, %s: %s' % (w, kind, 'nothing there' if not all_ else 'more than one history' if len(one) != 1 else 'nothing short to say'))
                continue
            it = {} if w in ONLY_A_DATE else {'from': text}
            if w in DATES:
                said, when = DATES[w]
                if said in one[0]:
                    it['when'] = when
                else:
                    wrong.append('%s: Wiktionary no longer says "%s"' % (w, said))
            out.setdefault(w, {})[kind] = it
    wrong += ['%s: has a date and no origin' % w for w in DATES if w not in out]
    return out, left, wrong


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--wiktionary', required=True)
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--show', action='store_true')
    a = ap.parse_args()
    out, left, wrong = make(a.wiktionary)
    if a.show:
        for w, kinds in out.items():
            for k, it in kinds.items():
                print('%s (%s): %s%s' % (w, k, it.get('from', ''), '  [%s]' % it['when'] if 'when' in it else ''))
        print('\n'.join(['', 'LEFT OUT', *left]))
    print('%d words have an origin, %d of them a date; %d left out' % (len(out), sum(any('when' in i for i in k.values()) for k in out.values()), len(left)))
    if wrong:
        sys.exit('\n'.join(wrong))
    body = json.dumps({'words': out}, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n'
    if a.check:
        with open(OUT, encoding='utf-8') as f:
            same = f.read() == body
        print('origins.json is %s' % ('up to date' if same else 'NOT what the source makes: run the tool'))
        sys.exit(0 if same else 1)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(body)


if __name__ == '__main__':
    main()
