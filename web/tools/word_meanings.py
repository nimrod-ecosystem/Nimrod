"""word_meanings.py - what the words of Word Hands mean, from Open English WordNet (row 2.730).

    py -3.13 web/tools/word_meanings.py --oewn <english-wordnet-2025-json.zip> [--check] [--missing <file>]

Mike, 2026-12-22: "if you have a word selected, like your word or an opponent's word, to have like a box somewhere where it
could show definition". Checked first: the site has plain meanings for 592 words (research/words__level*.json, shared_words.js),
and those are shown before these. This is for the other hundred thousand.

WHAT IT MAKES: web/client/meanings/<letter>.json, one file for each first letter, so a press reads one of them and not all:
    { "w": { "swallow": [["v", "pass through the esophagus ...", "Swallow the raw fish"], ["n", "a small amount ..."]] },
      "f": { "swallowed": [["swallow", "v"]] } }
`w` is a word's own meanings; `f` is a word that is a form of another ("swallowed" of "swallow", as a verb), whose meanings are
under THAT word, in that word's file.

WHICH MEANINGS. The first of each kind of word (noun, verb, ...) before a second of any, and PER_WORD at most (four for a word
of all four kinds: "cleans" is found through the verb of "clean", so no kind is left out). Never one alone when
there are more: docs/lookup-panel.md found WordNet's order misleading ("swallow" has a songbird before the thing a throat does), and
it has no counts of how often each is meant. A meaning that is a slur is left out when the word has another of
its kind. A meaning longer than LONG is cut at a semicolon, where WordNet puts its asides.

A FORM is found by the dictionary's own list of irregular ones ("ran"), then by WordNet's usual endings, and only counts when the
word it leads to is there as the right kind: "bus" is not the plural of "bu".
"""
import argparse
import json
import os
import re
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
CLIENT = os.path.join(HERE, '..', 'client')
OUT = os.path.join(CLIENT, 'meanings')
PER_WORD = 3          # what fits beside a game on a phone; a fourth is a search away
SLUR = re.compile(r'ethnic slur|(offensive|disparaging|derogatory) (and disparaging )?(term|name|word)', re.I)
LONG = 140            # characters: about two lines of the box
KINDS = 'nvar'        # noun, verb, adjective, adverb. OEWN's 's' (an adjective beside another) is an adjective to a reader

# WordNet's own rules for endings ("morphy"), and the doubled letter it leaves out ("running").
ENDINGS = {
    'n': [('ies', 'y'), ('ses', 's'), ('xes', 'x'), ('zes', 'z'), ('ches', 'ch'), ('shes', 'sh'), ('men', 'man'), ('ves', 'f'), ('ves', 'fe'), ('s', '')],
    'v': [('ies', 'y'), ('ied', 'y'), ('es', 'e'), ('es', ''), ('s', ''), ('ed', 'e'), ('ed', ''), ('ing', 'e'), ('ing', '')],
    'a': [('ier', 'y'), ('iest', 'y'), ('er', 'e'), ('er', ''), ('est', 'e'), ('est', '')],
    'r': [],
}


def game_words():
    """Every word a person may play: the two lists, and the short ones written by hand in word_hands.js."""
    words = set()
    for name in ('word_builder_accept.js', 'word_hands_words.js'):
        with open(os.path.join(CLIENT, name), encoding='utf-8') as f:
            src = f.read()
        words |= set(src[src.index('const TEXT = `') + 14:src.rindex('`')].split())
    with open(os.path.join(CLIENT, 'word_hands.js'), encoding='utf-8') as f:
        src = f.read()
    for name in ('TWO_LETTER', 'TWO_MORE', 'FAVOURITES', 'EVERYDAY'):
        m = re.search(r'export const %s = Object\.freeze\(\((.*?)\)\.split' % name, src, re.S)
        words |= set(re.findall(r'[a-z]+', ' '.join(re.findall(r"'([^']*)'", m.group(1)))))
    return sorted(words)


def tidy(text):
    text = re.sub(r'\s+', ' ', text).strip()
    if len(text) > LONG and ';' in text[:LONG]:
        text = text[:text.rindex(';', 0, LONG)]
    return text.strip(' ;')


def read_oewn(path):
    """({word: {kind: [meaning, ...]}}, {irregular form: {(word, kind)}}). Lowercase single words only: a name is not played."""
    defs, own, forms = {}, {}, {}
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        for n in names:
            if not os.path.basename(n).startswith(('noun.', 'verb.', 'adj.', 'adv.')):
                continue
            for sid, s in json.loads(z.read(n)).items():
                # An example with a person's name on it is a dict, a quotation: those are left out.
                eg = next((e for e in s.get('example', []) if isinstance(e, str) and len(e) <= LONG), '')
                defs[sid] = (tidy(s['definition'][0]), tidy(eg).strip('"') if eg else '', s['definition'][0])
        for n in names:
            if not os.path.basename(n).startswith('entries-'):
                continue
            for word, kinds in json.loads(z.read(n)).items():
                if not re.fullmatch('[a-z]+', word):
                    continue
                for kind, e in kinds.items():
                    k = 'a' if kind[0] == 's' else kind[0]          # 'n-1', 'n-2': two words spelled the same
                    if k not in KINDS:
                        continue
                    lst = own.setdefault(word, {}).setdefault(k, [])
                    lst += [d for d in (defs[s['synset']] for s in e['sense']) if d not in lst]
                    for f in e.get('form', []):
                        forms.setdefault(f, set()).add((word, k))
    return own, forms


def pick(kinds):
    """At most PER_WORD of a word's meanings: the first of each kind, the kind with most meanings first, then the seconds."""
    order = sorted(kinds, key=lambda k: (-len(kinds[k]), KINDS.index(k)))
    kinds = {k: [d for d in kinds[k] if not SLUR.search(d[2])] or kinds[k] for k in order}
    out = [[k, *(x for x in kinds[k][i][:2] if x)] for i in range(PER_WORD) for k in order if i < len(kinds[k])][:max(PER_WORD, sum(1 for k in order if kinds[k]))]
    return sorted(out, key=lambda m: order.index(m[0]))


def bases(word, own, forms):
    """[[the word it is a form of, the kind], ...]: the irregular ones, else the first ending of each kind that leads to one."""
    out = sorted(forms.get(word, ()))
    done = {k for _, k in out}
    for k in KINDS:
        if k in done:
            continue
        for end, back in ENDINGS[k]:
            if not word.endswith(end) or len(word) - len(end) + len(back) < 2:
                continue
            stem = word[:-len(end)] + back
            tries = [stem]
            if back == '' and end != 's' and re.search(r'([b-df-hj-np-tv-z])\1$', stem):
                tries.append(stem[:-1])
            hit = next((t for t in tries if t != word and k in own.get(t, {})), None)
            if hit:
                out.append((hit, k))
                break
    return [list(x) for x in out if x[0] != word]


def make(path):
    own, forms = read_oewn(path)
    files, missing = {}, []

    def at(word):
        return files.setdefault(word[0], {'w': {}, 'f': {}})

    words = game_words()
    for w in words:
        of = bases(w, own, forms)
        if w in own:
            at(w)['w'][w] = pick(own[w])
        if of:
            at(w)['f'][w] = of
            for b, _ in of:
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
    ap.add_argument('--oewn', required=True)
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--missing')
    a = ap.parse_args()
    words, missing, out = make(a.oewn)
    if a.missing:
        with open(a.missing, 'w', encoding='utf-8') as f:
            f.write('\n'.join(missing))
    size = sum(len(t.encode()) for t in out.values())
    print('%d words, %d with a meaning (%.1f%%), %d without; %d bytes, the biggest file %d'
          % (len(words), len(words) - len(missing), 100 * (1 - len(missing) / len(words)), len(missing), size, max(len(t.encode()) for t in out.values())))
    if a.check:
        same = True
        for name, text in out.items():
            try:
                with open(os.path.join(OUT, name), encoding='utf-8') as f:
                    same = same and f.read() == text
            except OSError:
                same = False
        print('meanings/ is %s' % ('up to date' if same else 'NOT what the sources make: run the tool'))
        sys.exit(0 if same else 1)
    os.makedirs(OUT, exist_ok=True)
    for name, text in out.items():
        with open(os.path.join(OUT, name), 'w', encoding='utf-8', newline='\n') as f:
            f.write(text)


if __name__ == '__main__':
    main()
