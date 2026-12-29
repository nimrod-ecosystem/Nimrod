"""locked_pieces.py - things built once and kept inside one module, where nobody else can use them.

Mike, 2026-12-29: "No module should ever have an asset that's locked inside of it. Anything built should go into the asset
pool." Dice, turns, hearts, a bag of things and talk with choices were found inside three games by a person reading them.

WHY THE OTHER CHECKS SAID NOTHING. test_one_version.py looks for the kinds of copy somebody has listed (register.py
OWN_COPY), and dice was not one. find_copies.py looks for the same code in two places, and these were written once, or twice
with different code. Neither asks who can USE a thing. This does: a function is LOCKED when it is in a module's own files (the
module, and any file only that module imports) and no other file uses it.

WHAT IT LISTS
  kinds       a word many games need (KINDS below), and which modules keep something by that name. First the most reused.
  words       the same, for words nobody listed: private names in different modules that share a word. A new kind shows here.
  pieces      every private function of at least MIN_LINES lines, by module.
  bar         a button a module draws that the bar has already (play, next, rewind ...).
  motion      animations: @keyframes by name, the same name in two files, and modules that move things themselves.
  taken       words that say code came from somewhere else, with no web address beside them.

IT REPORTS AND NEVER BLOCKS (ship.py prints it and the push goes on). --new names only what is not in known_locked.json: a
function whose name has a word from KINDS, or a word several modules use; a button; an animation; code from elsewhere. A game's
own rules, by names nobody shares, are left out of --new, or every new module would be a page of them. For a new one there are two answers: move it to
a file of its own with a row in register.py PARTS, or say why it stays, in a comment on or right above it:
    // KEPT HERE: only this game's map has these corners.
--learn writes today's list down as known, after somebody has read it. The list is meant to get shorter.

WHAT IT CANNOT SEE: a thing with an unusual name that no other module shares a word with (it is still in `pieces`); code taken from
somewhere that says nothing about it; and whether two things by one name do the same job. A person reads the list.

MIN_LINES 5, as in find_copies.py: one function's worth. MANY 4: a word in fewer modules than that is usually chance.

  py -3.13 web/tools/locked_pieces.py                 the lists
  py -3.13 web/tools/locked_pieces.py --module trivia one module's
  py -3.13 web/tools/locked_pieces.py --new           only what is new; exit 1 when something is
"""
import argparse
import json
import posixpath
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLIENT = HERE.parent / 'client'
KNOWN = HERE / 'known_locked.json'
MIN_LINES = 5
MANY = 4

# The word a person would ask for -> the words it goes by in names. Add a row when something turns out to be needed twice.
KINDS = {
    'dice': 'dice die roll', 'hearts and lives': 'heart life lives health', 'turns': 'turn turns', 'a bag of things': 'bag inventory pocket carried',
    'talk with choices': 'talk dialog dialogue conversation reply replies', 'levels': 'level levels difficulty', 'hints': 'hint hints',
    'rounds': 'round rounds', 'streaks and bonuses': 'streak bonus combo', 'cards and decks': 'deck card cards hand', 'timers': 'timer countdown stopwatch',
    'undo': 'undo redo', 'dragging': 'drag drop', 'walking and paths': 'walk path patrol waypoint', 'bumping into things': 'hit hitbox collide collision overlap',
    'coins and prizes': 'coin coins prize reward', 'keys and locks': 'lock unlock', 'charts': 'chart bars graph', 'maps': 'map minimap',
    'stars and ratings': 'star stars rating', 'a number kept in a range': 'clamp', 'text made safe': 'esc', 'counting words': 'plural', 'time as words': 'fmt mmss clock',
}
# Words that say how code is built, not what it is.
DULL = set('''of ms for id ids type key max min default from line name ensure read setting settings kind at in is config mount new next part row list create
to by set html field option order size view parse look item css shape clean after on time source no every draw with not same build url one make add open now up
keep number show file check box target re load stop num ready px own plain can way when as prefix format local module back who left role base x near per shown only
end state table n how other all here data index get has run text value label title words word style topic step cap'''.split())

DECL = re.compile(r'^(?P<in>[ \t]*)(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?\s+(?P<f>\w+)|class\s+(?P<c>\w+)|(?:const|let)\s+(?P<v>\w+)\s*=(?P<rest>[^\n]*))', re.M)
IMPORT = re.compile(r'''(?:from|import)\s*\(?\s*['"](\.{1,2}/[^'"]+)['"]''')
BUTTON = re.compile(r'<button([^>]{0,400})>([^<`$]{0,30})')
SAYS = re.compile(r'''(?:aria-label|title|data-[\w-]+)=["']([^"'$]{1,40})''')
BAR = re.compile(r'\W*(play|pause|next|previous|back|rewind|stop|mute|unmute|volume|full ?screen|settings|start over|undo)\b\W*$', re.I)
TAKEN = re.compile(r'\b(ported from|a port of|adapted from|MIT licen[cs]e|BSD licen[cs]e|Apache licen[cs]e)\b', re.I)
OURS = re.compile(r"\b(Cici|Design|Corpus Desk|private (?:build|repo))\b|`\w+\.js`|the validated private", re.I)      # moved from our own earlier work
ADDRESS = re.compile(r'https?://|\bgithub\.com/', re.I)
KEPT = 'KEPT HERE:'


def words(name):
    """The words in a name: rollDie -> roll, die. PURE."""
    return [w.lower() for w in re.findall(r'[A-Z]?[a-z]+|[A-Z]+(?![a-z])', name)]


def read(client=CLIENT):
    """{file: text} for the site's own code: no tests, nothing vendored, no content."""
    return {p.relative_to(client).as_posix(): p.read_text(encoding='utf-8') for d in ('', 'modules') for p in sorted((client / d).glob('*.js'))}


def shared_parts():
    """The files register.py's parts list names. A thing in one of those is in the pool already, whoever uses it so far."""
    sys.path.insert(0, str(HERE.parent / 'server'))
    import register
    return {row[2] for row in register.PARTS}


def owned(src, shared=()):
    """{module file: every file only it uses, itself included}, and {file: who imports it}. A shared part is nobody's. PURE."""
    uses = {k: {posixpath.normpath(posixpath.join(posixpath.dirname(k), x)) for x in IMPORT.findall(s)} for k, s in src.items()}
    back = defaultdict(set)
    for k, v in uses.items():
        for x in v:
            back[x].add(k)
    own = {}
    for m in (k for k in src if k.startswith('modules/')):
        own[m], todo = {m}, [m]
        while todo:
            for f in uses.get(todo.pop(), ()):
                if f in src and f not in own[m] and f not in shared and not f.startswith('modules/') and back[f] <= own[m]:
                    own[m].add(f)
                    todo.append(f)
    return own, back


def length(text, at, indent):
    """Lines from a declaration to the bracket that closes it at the same indent; 1 when it is on one line. PURE."""
    first = text[at:text.find('\n', at) if '\n' in text[at:] else len(text)]
    if first.rstrip().endswith((';', '}')) and first.count('{') == first.count('}'):
        return 1
    end = re.compile(r'^' + re.escape(indent) + r'[}\])]', re.M).search(text, at + len(first))
    return text.count('\n', at, end.end()) + 1 if end else 1


def kept_here(text, at):
    """Is there a KEPT HERE on this line, or in the comment right above it? PURE."""
    if KEPT in text[at:text.find('\n', at) if '\n' in text[at:] else len(text)]:
        return True
    for line in reversed(text[:at].splitlines()):
        t = line.strip()
        if not t.startswith(('//', '*', '/*')):
            return False
        if KEPT in t:
            return True
    return False


def private(src, own, back):
    """[{module, file, line, name, lines, top, fn, kept}]: what no file outside the module uses. PURE."""
    seen = {k: set(re.findall(r'\w+', s)) for k, s in src.items()}
    out = []
    for m, files in own.items():
        for f in files:
            outside = set().union(*(seen[k] for k in back[f] if k not in files)) if back[f] - files else set()
            for x in DECL.finditer(src[f]):
                name = x['f'] or x['c'] or x['v']
                if name in outside:
                    continue
                fn = bool(x['f'] or x['c'] or re.match(r'\s*(?:async\s*)?(?:function|\([^)]*\)\s*=>|\w+\s*=>)', x['rest'] or ''))
                at = x.start()
                out.append({'module': m[8:-3], 'file': f, 'line': src[f].count('\n', 0, at) + 1, 'name': name, 'top': not x['in'], 'fn': fn,
                            'lines': length(src[f], at, x['in']) if fn else 1, 'kept': kept_here(src[f], at)})
    return out


def bar_buttons(src, own):
    """{module: {label: how many}}. PURE."""
    out = {}
    for m, files in own.items():
        n = Counter()
        for f in files:
            for attrs, text in BUTTON.findall(src[f]):
                hit = next((h for h in (BAR.match(t) for t in (*SAYS.findall(attrs), text)) if h), None)
                if hit:
                    n[hit[1].lower()] += 1
        if n:
            out[m[8:-3]] = dict(n)
    return out


def motion(src, css, own):
    """({keyframes name: [files]}, {module: [ways it moves things itself]}). PURE."""
    frames = defaultdict(list)
    for k, s in {**src, **css}.items():
        for n in re.findall(r'@keyframes\s+([\w-]+)', s):
            if k not in frames[n]:
                frames[n].append(k)
    ways = {}
    for m, files in own.items():
        s = [src[f] for f in files]
        w = [w for w, t in (('its own frame loop', 'requestAnimationFrame('), ('element.animate', '.animate('), ('@keyframes', '@keyframes')) if any(t in x for x in s)]
        if w:
            ways[m[8:-3]] = w
    return dict(frames), ways


def taken(src):
    """['file:line: words'] where code says it came from somewhere and no address is within three lines. PURE."""
    out = []
    for f, s in src.items():
        lines = s.split('\n')
        for i, line in enumerate(lines):
            c = line.find('//') if '//' in line else 0 if line.strip().startswith(('*', '/*')) else -1
            if c >= 0 and TAKEN.search(line[c:]) and not OURS.search(line[c:]) and not ADDRESS.search('\n'.join(lines[max(0, i - 3):i + 4])):
                out.append((f, i + 1, line[c:].strip()[:140]))
    return out


def families(rows):
    """({kind: {module: [names]}}, {unlisted word: {module: [names]}}). PURE."""
    named = {w: kind for kind, ws in KINDS.items() for w in ws.split()}
    kinds, others = defaultdict(lambda: defaultdict(list)), defaultdict(lambda: defaultdict(list))
    for r in rows:
        for w in set(words(r['name'])):
            if w in named:
                if r['fn'] or r['top']:
                    kinds[named[w]][r['module']].append(r['name'])
            elif r['top'] and r['fn'] and len(w) > 2 and w not in DULL:
                others[w][r['module']].append(r['name'])
    return kinds, {w: v for w, v in others.items() if len(v) >= MANY}


def look(client=CLIENT):
    src = read(client)
    own, back = owned(src, shared_parts())
    rows = private(src, own, back)
    css = {p.name: p.read_text(encoding='utf-8') for p in sorted(client.glob('*.css'))}
    frames, ways = motion(src, css, own)
    return {'rows': rows, 'bar': bar_buttons(src, own), 'frames': frames, 'ways': ways, 'taken': taken(src)}


def keys(d):
    """Everything --new compares, as {key: what to print}. A key has no line number, so moving code is not news. PURE."""
    out = {}
    named = {w for ws in KINDS.values() for w in ws.split()}
    shared = named | set(families(d['rows'])[1])
    for r in d['rows']:
        ws = set(words(r['name']))
        if r['top'] and r['fn'] and not r['kept'] and (ws & named or (ws & shared and r['lines'] >= MIN_LINES)):
            out[f"piece {r['module']} {r['name']}"] = f"{r['file']}:{r['line']}: {r['name']} can be used by this module only"
    for m, n in d['bar'].items():
        for label in n:
            out[f'bar {m} {label}'] = f'modules/{m}.js: draws its own "{label}" button; the bar has one'
    for name, files in d['frames'].items():
        for f in files:
            out[f'motion {f} {name}'] = f'{f}: an animation of its own, {name}'
    for f, line, said in d['taken']:
        out[f'taken {f} {said[:60]}'] = f'{f}:{line}: says it came from somewhere, with no address: {said}'
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--new', action='store_true', help='only what is not in known_locked.json')
    ap.add_argument('--learn', action='store_true', help="write today's list down as known")
    ap.add_argument('--module', help='only this module')
    ap.add_argument('--top', type=int, default=30)
    a = ap.parse_args(argv)
    sys.stdout.reconfigure(encoding='utf-8')
    d = look()
    if a.learn:
        KNOWN.write_text(json.dumps(sorted(keys(d)), indent=0, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')
        print(f'written: {KNOWN.name}, {len(keys(d))} known')
        return 0
    if a.new:
        was = set(json.loads(KNOWN.read_text(encoding='utf-8')))
        fresh = {k: v for k, v in keys(d).items() if k not in was}
        print(f'locked inside a module: {len(fresh)} new, {len(was)} already known')
        for v in fresh.values():
            print('  ' + v)
        return 1 if fresh else 0
    rows = [r for r in d['rows'] if not a.module or r['module'] == a.module]
    pieces = [r for r in rows if r['top'] and r['fn'] and r['lines'] >= MIN_LINES]
    if a.module:
        for r in sorted(pieces, key=lambda r: -r['lines']):
            print(f"{r['lines']:4d} lines  {r['file']}:{r['line']}  {r['name']}")
        return 0
    kinds, others = families(rows)

    def show(title, fam, top):
        print(f'\n{title}')
        for w, v in sorted(fam.items(), key=lambda x: -len(x[1]))[:top]:
            print(f"{len(v):3d} modules  {w}: " + ', '.join(f"{m} ({', '.join(dict.fromkeys(n))[:60]})" for m, n in sorted(v.items())))
    show('KINDS, the most reused first', kinds, len(kinds))
    show('WORDS NOBODY LISTED', others, a.top)
    n = Counter(r['module'] for r in pieces)
    print(f'\nPIECES ONLY ONE MODULE CAN USE: {len(pieces)}, in {len(n)} modules')
    print('  ' + ', '.join(f'{m} {c}' for m, c in n.most_common(a.top)))
    print('\nBUTTONS THE BAR HAS')
    for m, v in sorted(d['bar'].items(), key=lambda x: -sum(x[1].values())):
        print(f"{sum(v.values()):3d}  {m}: " + ', '.join(f'{k} {c}' if c > 1 else k for k, c in v.items()))
    print(f"\nANIMATIONS: {len(d['frames'])} @keyframes in {len({f for v in d['frames'].values() for f in v})} files; {len(d['ways'])} modules move things themselves")
    for name, files in d['frames'].items():
        if len(files) > 1:
            print(f"  {name}: {', '.join(files)}")
    print('\nCAME FROM SOMEWHERE, NO ADDRESS')
    for f, line, said in d['taken']:
        print(f'  {f}:{line}: {said}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
