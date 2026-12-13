"""American spelling in the lessons (Mike, 2026-10-13: American English everywhere; note JE 4, 2026-12-12).

    py -3.13 web/tools/american_spelling.py            # list every British spelling left, exit 1 if any
    py -3.13 web/tools/american_spelling.py --fix      # change them, case kept, and list what changed

Reads every course file under web/client/lessons/ (JSON). Changes only the words the lesson itself says: never a
source's publisher, title or link (a book or an institute is called what it is called: "Centre for ..." stays), and
never a link in the notes. `web/server/test_american_spelling.py` runs the check, so a class written with British
spelling fails before it ships.

THE LIST IS EXPLICIT, NOT A RULE. "-ise" to "-ize" is not a rule English follows (advise, exercise, surprise, promise and
enterprise are the same in both), so each stem is named. Same for the doubled l, -our, -re and ae/oe. A stem matches at
the start of a word and keeps the rest of it ("colours", "recognised", "behavioural"). Words a stem would get wrong
are in KEEP (organism, totally, programmer, analyses the noun). Left out on purpose, because American English uses both
or the change would be wrong: archaeology, dialogue, burnt, catalogued, jewellery, cancellation, draughts, storeys.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'client' / 'lessons'

MAP = {
    # -our
    'behaviour': 'behavior', 'colour': 'color', 'favour': 'favor', 'honour': 'honor', 'labour': 'labor',
    'neighbour': 'neighbor', 'humour': 'humor', 'rumour': 'rumor', 'tumour': 'tumor', 'vigour': 'vigor',
    'harbour': 'harbor', 'flavour': 'flavor', 'odour': 'odor', 'armour': 'armor', 'endeavour': 'endeavor',
    'savour': 'savor', 'saviour': 'savior', 'parlour': 'parlor', 'vapour': 'vapor', 'watercolour': 'watercolor',
    # -re ("centred" becomes "centered": see american())
    'centre': 'center', 'metre': 'meter', 'kilometre': 'kilometer', 'centimetre': 'centimeter',
    'millimetre': 'millimeter', 'micrometre': 'micrometer', 'nanometre': 'nanometer', 'litre': 'liter',
    'millilitre': 'milliliter', 'theatre': 'theater', 'fibre': 'fiber', 'calibre': 'caliber', 'spectre': 'specter',
    'sombre': 'somber', 'lustre': 'luster', 'meagre': 'meager', 'sabre': 'saber', 'manoeuvre': 'maneuver',
    # ae / oe
    'anaesthe': 'anesthe', 'haemo': 'hemo', 'haema': 'hema', 'leukaemia': 'leukemia', 'paediatric': 'pediatric',
    'orthopaedic': 'orthopedic', 'encyclopaedia': 'encyclopedia', 'oestrogen': 'estrogen', 'oesophag': 'esophag',
    'foetus': 'fetus', 'foetal': 'fetal', 'diarrhoea': 'diarrhea', 'palaeo': 'paleo', 'mediaeval': 'medieval',
    'oedema': 'edema', 'anaemi': 'anemi', 'haemorrhag': 'hemorrhag',
    # -ise / -isation, one by one
    'realis': 'realiz', 'recognis': 'recogniz', 'organis': 'organiz', 'apologis': 'apologiz', 'criticis': 'criticiz',
    'summaris': 'summariz', 'memoris': 'memoriz', 'specialis': 'specializ', 'characteris': 'characteriz',
    'minimis': 'minimiz', 'maximis': 'maximiz', 'prioritis': 'prioritiz', 'utilis': 'utiliz', 'visualis': 'visualiz',
    'categoris': 'categoriz', 'standardis': 'standardiz', 'finalis': 'finaliz', 'normalis': 'normaliz',
    'generalis': 'generaliz', 'civilis': 'civiliz', 'industrialis': 'industrializ', 'urbanis': 'urbaniz',
    'stabilis': 'stabiliz', 'symbolis': 'symboliz', 'mobilis': 'mobiliz', 'optimis': 'optimiz',
    'personalis': 'personaliz', 'synchronis': 'synchroniz', 'theoris': 'theoriz', 'colonis': 'coloniz',
    'modernis': 'moderniz', 'harmonis': 'harmoniz', 'neutralis': 'neutraliz', 'internalis': 'internaliz',
    'externalis': 'externaliz', 'centralis': 'centraliz', 'legalis': 'legaliz', 'globalis': 'globaliz',
    'idealis': 'idealiz', 'socialis': 'socializ', 'sterilis': 'steriliz', 'immunis': 'immuniz', 'authoris': 'authoriz',
    'familiaris': 'familiariz', 'jeopardis': 'jeopardiz', 'scrutinis': 'scrutiniz', 'sympathis': 'sympathiz',
    'agonis': 'agoniz', 'fertilis': 'fertiliz', 'polaris': 'polariz', 'magnetis': 'magnetiz', 'digitis': 'digitiz',
    'randomis': 'randomiz', 'customis': 'customiz', 'emphasise': 'emphasize', 'emphasising': 'emphasizing',
    'hypothesise': 'hypothesize', 'hypothesising': 'hypothesizing', 'analyse': 'analyze', 'analysing': 'analyzing',
    'paralyse': 'paralyze', 'catalyse': 'catalyze', 'catalysing': 'catalyzing',
    # a doubled l before -ed / -ing / -er
    'travell': 'travel', 'labell': 'label', 'modell': 'model', 'signall': 'signal', 'fuell': 'fuel',
    'levell': 'level', 'channell': 'channel', 'counsell': 'counsel', 'marvell': 'marvel', 'quarrell': 'quarrel',
    'tunnell': 'tunnel', 'dialling': 'dialing', 'equalling': 'equaling', 'woollen': 'woolen',
    'cancelled': 'canceled', 'cancelling': 'canceling',
    # single words
    'programme': 'program', 'defence': 'defense', 'offence': 'offense', 'pretence': 'pretense', 'grey': 'gray',
    'catalogue': 'catalog', 'judgement': 'judgment', 'ageing': 'aging', 'whilst': 'while', 'amongst': 'among',
    'learnt': 'learned', 'spelt': 'spelled', 'dreamt': 'dreamed', 'aluminium': 'aluminum', 'mould': 'mold',
    'plough': 'plow', 'sceptic': 'skeptic', 'pyjama': 'pajama', 'skilful': 'skillful', 'wilful': 'willful',
    'instalment': 'installment', 'artefact': 'artifact', 'practise': 'practice', 'licence': 'license',
    'sulphur': 'sulfur',
}
KEEP = {
    'organism', 'organisms', 'organist', 'organists', 'realism', 'realist', 'realists', 'realistic', 'realistically',
    'unrealistic', 'specialist', 'specialists', 'specialism', 'criticism', 'criticisms', 'symbolism', 'optimism',
    'optimist', 'optimists', 'optimistic', 'idealism', 'idealist', 'idealists', 'idealistic', 'socialism',
    'socialist', 'socialists', 'colonist', 'colonists', 'modernism', 'modernist', 'modernists', 'globalism',
    'theorist', 'theorists', 'industrialist', 'industrialists', 'personalism', 'internalism', 'externalism',
    'legalism', 'generalist', 'generalists', 'harmonist', 'mobilisation_', 'greyhound', 'greyhounds',
    'programmer', 'programmers', 'programmed', 'analyses', 'catalogued', 'cataloguing', 'levellers',
    'magnetism', 'characteristic', 'characteristics', 'characteristically', 'uncharacteristic',
    'uncharacteristically', 'neutralist', 'neutralists', 'neutralism',
}
# Names, kept as their owners spell them (reviewed by hand, 2026-12-13, from every capitalized hit): an institution,
# a book, a British party, and a town a lesson invented (its own spelling throughout the class).
PROTECT = ("Children's Centre", 'Hadley Centre', 'World Centre', 'Encyclopaedia Iranica', "d'Alembert's Encyclopaedia",
           'Labour movement', 'Labour Party', 'Pell Harbour')

RE = re.compile(r'\b(' + '|'.join(sorted(map(re.escape, MAP), key=len, reverse=True)) + r')(\w*)', re.IGNORECASE)

# Fields left as the source wrote them: a source's name, title and link, and links in the notes.
SKIP_KEYS = {'sources', 'link', 'links', 'url', 'href', 'publisher'}


def american(m: re.Match) -> str:
    word = m.group(0)
    if word.lower() in KEEP:
        return word
    stem, rest = m.group(1), m.group(2)
    to = MAP[stem.lower()]
    if stem.lower().endswith('re') and rest.lower().startswith('d'):
        rest = 'e' + rest            # centred -> centered, manoeuvred -> maneuvered
    if stem.isupper() and len(stem) > 1:
        to = to.upper()
    elif stem[0].isupper():
        to = to[0].upper() + to[1:]
    return to + rest


def fix_text(s: str) -> str:
    held = []
    for i, name in enumerate(PROTECT):
        if name in s:
            s = s.replace(name, f'\x00{i}\x00')
            held.append(i)
    s = RE.sub(american, s)
    for i in held:
        s = s.replace(f'\x00{i}\x00', PROTECT[i])
    return s


def _walk(v, path, found):
    if isinstance(v, dict):
        return {k: (x if k in SKIP_KEYS else _walk(x, path + [k], found)) for k, x in v.items()}
    if isinstance(v, list):
        return [_walk(x, path, found) for x in v]
    if isinstance(v, str):
        out = fix_text(v)
        if out != v:
            found.append(('.'.join(path), v, out))
        return out
    return v


def _enc(s: str, ascii_only: bool) -> str:
    return json.dumps(s, ensure_ascii=ascii_only)[1:-1]


def scan(root: Path = ROOT, fix: bool = False):
    """Every British spelling in the lessons: [(file, field, before, after)]. With fix, the files are rewritten,
    each changed string in place (the file's own layout kept), checked by reading the file back."""
    hits = []
    # a course's classes and outline only: chat's folder also holds bookkeeping files (answer checks, costs)
    files = [f for f in root.rglob('*.json') if re.fullmatch(r'class_\d+\.json|outline\.json', f.name)]
    for f in sorted(files):
        raw = f.read_text(encoding='utf-8')
        data = json.loads(raw)
        found = []
        new = _walk(data, [], found)
        hits += [(str(f.relative_to(root)).replace('\\', '/'), *x) for x in found]
        if not (fix and found):
            continue
        ascii_only = '\\u' in raw
        text = raw
        for _, before, after in found:
            text = text.replace(f'"{_enc(before, ascii_only)}"', f'"{_enc(after, ascii_only)}"')
        if json.loads(text) != new:   # a string also used where it must stay (a source's title): rewrite the whole file
            text = json.dumps(new, ensure_ascii=ascii_only, indent=2) + ('\n' if raw.endswith('\n') else '')
        f.write_text(text, encoding='utf-8', newline='\n')
    return hits


def main(argv):
    fix = '--fix' in argv
    # --root <folder>: another copy of the course files (chat writes the originals in the private repo; fixing only
    # this copy would be undone the next time they are copied over)
    root = Path(argv[argv.index('--root') + 1]) if '--root' in argv else ROOT
    hits = scan(root, fix=fix)
    words = {}
    for f, field, before, _ in hits:
        for m in RE.finditer(before):
            w = m.group(0)
            if american(m) != w:
                words[w.lower()] = words.get(w.lower(), 0) + 1
        if '--quiet' not in argv:
            print(f'{f}  {field}')
    print(', '.join(f'{w} {n}' for w, n in sorted(words.items(), key=lambda x: -x[1])))
    print(f'{"changed" if fix else "British spellings in"}: {len(hits)} fields')
    return 0 if (fix or not hits) else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
