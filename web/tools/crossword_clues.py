"""crossword_clues.py - the medium, hard and expert crossword words, each with a dictionary clue (row 2.745).

    py -3.13 web/tools/crossword_clues.py --scowl <scowl-2020.12.07 folder> [--check] [--show 30]

Mike, 2026-12-23: "I would like more difficult crossword puzzles ... I'm getting like words like arm and leg ... but the
questions then aren't difficult either."

CHECKED FIRST: the crossword had 592 researched words and the short trivia answers, about 400 of them at "hard". The site
already has a dictionary for Word Hands (meanings/<letter>.json, word_meanings.py, Open English WordNet), so its meanings are the
clues. No AI, nothing downloaded. Wiktionary's meanings are left out: their licence would carry over to the clues
(word_meaning.js says so).

WHAT IT MAKES: web/client/crossword_clues/<medium|hard|expert>.json, { "word": "clue" }, so a puzzle fetches one of them. HOW HARD
A WORD IS comes from how common it is, the smallest SCOWL list it is on (made by counting dictionaries, not by us):
    medium   sizes 10 to 35
    hard     sizes 40 and 50; and a common word of many meanings, by the one nobody thinks of first ("kite": a bank check).
             That is how a newspaper makes an ordinary word hard, and it would be unfair at medium.
    expert   sizes 55 to 70

WHICH MEANING IS THE CLUE. The first that passes every test below, of the kind of word with most meanings; for a common word at
hard, the last. A clue that is odd but true is a fair crossword clue; one that gives the answer away, or cannot be read in large
print, is not.
"""
import argparse
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import word_builder_lists as T  # noqa: E402

CLIENT = os.path.join(HERE, '..', 'client')
OUT = os.path.join(CLIENT, 'crossword_clues')
LEVELS = ('medium', 'hard', 'expert')
SIZES = (10, 20, 35, 40, 50, 55, 60, 70)
LONGEST = 9           # the biggest grid (crossword.js SIZES)
# Shorter than clues.js CLUE_MAX (110): these are the plainest third of the dictionary's own wordings, and a short clue is both
# larger on the screen and harder.
CLUE_MAX = 80
CLUE_MIN = 12         # "of time" says nothing
BODY = re.compile(r'nipple|testes|genital|anus|rectum|urin|menstru|uter(us|ine)|intestinal|bowel|phall', re.I)   # true, and not wanted in a puzzle
# What a definition says when it only makes sense inside a dictionary.
NOT_A_CLUE = re.compile(r'\b(genus|family|order|class|phylum|suborder|subfamily) [A-Z]|\b[A-Z][a-z]+(aceae|idae)\b|\bspecies\b|'
                        r'used (as|in|with|to form)|usually followed|pertaining to|^(or|and) |\bi\.e\.|\be\.g\.|\betc|[:"]|\babbreviation|'
                        r'chemical|enzyme|atomic|isotope|\bdrug\b|trade name|\bgenital|\bsexual|\bsex\b|\bpenis|\bvagina|excrement|\bfeces', re.I)
# A topic a dictionary names in front, "(botany) ...", stays off the clue; the crossword's reader is given it at the end.
LEAD = re.compile(r'^\(([^)]{3,24})\)\s*')


def gives_away(clue, word):
    """Does a word of the clue begin as the answer does ("blacken": black; "duteous": duty), or sit in it ("bedroom": room)?"""
    for x in re.findall('[a-z]+', clue.lower()):
        same = len(os.path.commonprefix([x, word]))
        if same >= 3 and same >= 0.6 * min(len(x), len(word)) or len(x) >= 3 and x in word or word in x:
            return True
    return False


def clean(text):
    text = LEAD.sub('', text)
    text = re.sub(r'\s*\([^)]*\)', '', text)                       # asides
    text = text.split(';')[0].strip(' ,.')
    return re.sub(r'\s+', ' ', text)


def clues_for(word, senses):
    """Its meanings that can be a clue, the usual one first."""
    kind = max((s[0] for s in senses), key=lambda k: (sum(1 for s in senses if s[0] == k), -[s[0] for s in senses].index(k)))
    out = []
    for s in sorted(senses, key=lambda s: s[0] != kind):
        c = clean(s[1])
        if not CLUE_MIN <= len(c) <= CLUE_MAX or len(c.split()) < 3 or NOT_A_CLUE.search(c) or BODY.search(c) or gives_away(c, word):
            continue
        if not any(T.kind_of(x) for x in re.findall('[a-z]+', c.lower())):
            out.append(c[0].upper() + c[1:])
    return out


def place(size, senses, clues):
    """(level, clue)."""
    if size <= 35:
        return ('hard', clues[-1]) if len(senses) >= 3 and len(clues) > 1 else ('medium', clues[0])
    return ('hard' if size <= 50 else 'expert', clues[0])


def make(scowl):
    sizes = T.read_scowl(scowl, SIZES)
    own, forms = {}, {}
    for p in sorted(glob.glob(os.path.join(CLIENT, 'meanings', '?.json'))):
        with open(p, encoding='utf-8') as f:
            d = json.load(f)
        own.update(d['w'])
        forms.update(d['f'])
    out = {k: {} for k in LEVELS}
    for w in sorted(own):
        # A form of another word ("jackets") is left out: its clue is the other word's. So are "-ly" and "-ness", which a
        # dictionary only explains by the word they are made from.
        if w not in sizes or w in forms or not 3 <= len(w) <= LONGEST or T.kind_of(w) or re.search('(ly|ness)$', w):
            continue
        clues = clues_for(w, own[w])
        if clues:
            level, clue = place(sizes[w], own[w], clues)
            out[level][w] = clue
    return out


def text_of(words):
    return json.dumps(words, ensure_ascii=False, separators=(',', ':')).replace('","', '",\n"') + '\n'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--scowl', required=True)
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--show', type=int, default=0, help='print this many of each level, to read')
    a = ap.parse_args()
    out = make(a.scowl)
    print({k: (len(v), len(text_of(v).encode())) for k, v in out.items()}, '(words, bytes)')
    if a.show:
        import random
        for k, v in out.items():
            print('\n--', k)
            for w in random.Random(4).sample(sorted(v), a.show):
                print('  %-10s %s' % (w, v[w]))
    if a.check:
        same = True
        for k in LEVELS:
            try:
                with open(os.path.join(OUT, k + '.json'), encoding='utf-8') as f:
                    same = same and f.read() == text_of(out[k])
            except OSError:
                same = False
        print('crossword_clues/ is %s' % ('up to date' if same else 'NOT what the sources make: run the tool'))
        sys.exit(0 if same else 1)
    os.makedirs(OUT, exist_ok=True)
    for k in LEVELS:
        with open(os.path.join(OUT, k + '.json'), 'w', encoding='utf-8', newline='\n') as f:
            f.write(text_of(out[k]))


if __name__ == '__main__':
    main()
