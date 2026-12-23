"""word_meanings_wiktionary.py - the words Open English WordNet has no meaning for, from Wiktionary (row 2.730).

    py -3.13 web/tools/word_meanings_wiktionary.py --wiktionary <kaikki.org-dictionary-English.jsonl.gz> [--check] [--missing <file>]

Mike, 2026-12-23: "go ahead about Wiktionary, fill it missing meaning ... I think we should be giving sources of the definitions no
matter where they're used ... If you can see a reason to keep it separate from WordForge, do that."

THE REASON TO KEEP IT SEPARATE is its licence, CC BY-SA 4.0: anything adapted from its text has to be shared the same way. So it has
its own folder with its own LICENSE.txt, web/client/meanings_wiktionary/, each card made from it says so, and one file reads the folder
(word_meaning.js; server/register.py ONE_HOME holds that). Do not copy a line of it into research/ or a question pack, and do not
give it to anything that writes our own definitions.

WHAT IT MAKES: <letter>.json, the shape word_meanings.py makes, for the words meanings/ does not have. Run that tool first: this one
reads what it made. In `f` ("aals" of "aal", as a noun) the other word's meanings are in this folder or in meanings/.

THE SOURCE is the machine-readable copy at https://kaikki.org/dictionary/English/ (wiktextract), about 530 MB.

WHICH MEANINGS. As word_meanings.py: the first of each kind of word before a second of any, PER_WORD at most. A sense marked obsolete
or rare comes after the others. A slur is left out, and so is a word with nothing else. A sense that belongs to one place or manner of
speaking says so first, in brackets. Quotations from books are left out: only Wiktionary's own example sentences are used.
"""
import argparse
import gzip
import json
import os
import re
import sys

import word_meanings as W
from word_builder_lists import kind_of

OUT = os.path.join(W.CLIENT, 'meanings_wiktionary')
KIND = {'noun': 'n', 'verb': 'v', 'adj': 'a', 'adv': 'r', 'intj': 'i', 'pron': 'p', 'prep': 'e', 'conj': 'c', 'num': 'm', 'det': 'd'}
HATE = {'slur', 'ethnic', 'offensive'}
LAST = ('obsolete', 'archaic', 'rare', 'nonstandard', 'misspelling', 'dated', 'historical')
SAYS = ('obsolete', 'archaic', 'dated', 'historical', 'dialectal', 'Scotland', 'Ireland', 'Northern-England', 'Australia', 'New-Zealand',
        'South-Africa', 'India', 'slang', 'vulgar', 'derogatory')


def hateful(text):
    """A meaning or a sentence that uses a slur (web/client/word_filter.js, which the card checks too)."""
    return any(kind_of(w) == 'slur' for w in re.findall('[a-z]+', text.lower()))


SKIP = {'no-gloss', 'abbreviation', 'initialism', 'acronym'}


def says(tags):
    return '(%s) ' % ', '.join(t.replace('-', ' ') for t in SAYS if t in tags) if any(t in tags for t in SAYS) else ''


def read(path):
    """({word: {kind: [(rank, meaning, example), ...]}}, {word: {(other word, kind)}}) for lowercase single words."""
    own, forms = {}, {}
    with gzip.open(path, 'rt', encoding='utf-8') as f:
        for line in f:
            e = json.loads(line)
            w, k = e.get('word', ''), KIND.get(e.get('pos'))
            if not k or e.get('lang_code') != 'en' or not re.fullmatch('[a-z]+', w):
                continue
            for s in e.get('senses', []):
                tags, gloss = set(s.get('tags', [])), s.get('glosses') or []
                if not gloss or tags & SKIP:
                    continue
                if tags & HATE or W.SLUR.search(' '.join(gloss)) or hateful(' '.join(gloss)):
                    continue
                of = s.get('form_of') or s.get('alt_of')
                if of:
                    forms.setdefault(w, set()).update((x['word'], k) for x in of if re.fullmatch('[a-z]+', x.get('word', '')) and x['word'] != w)
                    continue
                eg = next((x['text'] for x in s.get('examples', []) if x.get('type') == 'example' and 0 < len(x.get('text', '')) <= W.LONG and not hateful(x['text'])), '')
                lst = own.setdefault(w, {}).setdefault(k, [])
                text = says(tags) + W.tidy(gloss[-1])
                if all(text != d[1] for d in lst):
                    lst.append((1 if tags & set(LAST) else 0, text, W.tidy(eg)))
    for kinds in own.values():
        for lst in kinds.values():
            lst.sort(key=lambda d: d[0])
    return own, forms


def pick(kinds):
    """At most W.PER_WORD: the first of each kind, then the seconds; an obsolete one only when there is room left."""
    order = sorted(kinds, key=lambda k: (kinds[k][0][0], -len(kinds[k]), list(KIND.values()).index(k)))
    out = [(d[0], [k, *(x for x in d[1:] if x)]) for i in range(W.PER_WORD) for k in order if i < len(kinds[k]) for d in [kinds[k][i]]]
    # The first of each kind always, so a form of any kind finds its meaning.
    first, rest = out[:len(order)], sorted(out[len(order):], key=lambda d: d[0])
    kept = [m for _, m in first + rest][:max(W.PER_WORD, len(order))]
    return sorted(kept, key=lambda m: order.index(m[0]))


def wordnet():
    """{word: its kinds} in meanings/, and the words found there as a form of another."""
    have, known = {}, set()
    for name in os.listdir(W.OUT):
        if name.endswith('.json'):
            with open(os.path.join(W.OUT, name), encoding='utf-8') as f:
                body = json.load(f)
            have.update({w: {s[0] for s in m} for w, m in body['w'].items()})
            known |= set(body['f'])
    return have, known | set(have)


def make(path):
    own, forms = read(path)
    have, known = wordnet()

    def has(base, kind):
        return kind in have.get(base, ()) or kind in own.get(base, {})

    def bases(word):
        """The word it is a form of; through one more ("colourings" of "colouring", another spelling of "coloring") when that has none."""
        out = set()
        for b, k in forms.get(word, ()):
            if has(b, k):
                out.add((b, k))
            else:
                out |= {(c, j) for c, j in forms.get(b, ()) if c != word and has(c, j)}
        return sorted(out)

    files, missing = {}, []

    def at(word):
        return files.setdefault(word[0], {'w': {}, 'f': {}})

    words = [w for w in W.game_words() if w not in known]
    for w in words:
        of = bases(w)
        if w in own:
            at(w)['w'][w] = pick(own[w])
        if of:
            at(w)['f'][w] = [list(x) for x in of]
            for b, k in of:
                if k not in have.get(b, ()):
                    at(b)['w'][b] = pick(own[b])
        if not of and w not in own:
            missing.append(w)
    out = {}
    for letter in sorted(files):
        body = {k: dict(sorted(files[letter][k].items())) for k in ('w', 'f')}
        out[letter + '.json'] = json.dumps(body, ensure_ascii=False, separators=(',', ':')) + '\n'
    return words, missing, out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--wiktionary', required=True)
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--missing')
    a = ap.parse_args()
    words, missing, out = make(a.wiktionary)
    if a.missing:
        with open(a.missing, 'w', encoding='utf-8') as f:
            f.write('\n'.join(missing))
    sizes = [len(t.encode()) for t in out.values()]
    print('%d words had no meaning; %d have one now, %d do not; %d bytes, the biggest file %d'
          % (len(words), len(words) - len(missing), len(missing), sum(sizes), max(sizes)))
    if a.check:
        same = True
        for name, text in out.items():
            try:
                with open(os.path.join(OUT, name), encoding='utf-8') as f:
                    same = same and f.read() == text
            except OSError:
                same = False
        print('meanings_wiktionary/ is %s' % ('up to date' if same else 'NOT what the source makes: run the tool'))
        sys.exit(0 if same else 1)
    os.makedirs(OUT, exist_ok=True)
    for name, text in out.items():
        with open(os.path.join(OUT, name), 'w', encoding='utf-8', newline='\n') as f:
            f.write(text)


if __name__ == '__main__':
    main()
