"""register.py - THE REGISTER: every function, page route, module, bus word, research pack and firmware, read from the code.

Mike, 2026-12-11: "We should probably have some directory of functions ... always check there before creating a new
function. This should be accessible to everyone so they/their AI can use it to create modules etc." Then: "register yes".

WHY GENERATED, NOT KEPT BY HAND (argued in the private proposal of 2026-12-11): a list somebody has to remember to update
goes stale the first busy week, and a stale directory is worse than none, because people and their AIs trust it and write
a second copy of what it forgot. So nothing here is typed twice: a function's line is the comment above it in its own file,
a module's is its own registration, and the list is built again from the files every time the server starts.

What it reads (the public repo only; nothing private is ever under these folders):
  functions   every `export` in web/client (not dev/, not vendor/), its file and line, the first line of the comment above
              it, and the files that import it by name.
  routes      every route in web/server/app.py, with its handler and the first line of its docstring.
  modules     every registerModule(...) in web/client/modules, with the catalog's stage and one-line lead. Its type and
              title are followed to where they are written (a constant, an import, a shared manifest, a list in a loop);
              one that cannot be read is listed by unread_modules(), and test_register.py fails on it.
  bus_words   every exported *_TOPIC constant: the words modules use to talk to each other.
  research    the packs in web/client/research/index.json.
  firmware    web/client/firmware/manifest.json's builds.
  one_home    ONE_HOME below: jobs that have exactly one home, which test_one_version.py enforces.

  py -3.13 web/server/register.py              (the whole register, as JSON, to stdout)
  py -3.13 web/server/register.py --find fullscreen
Served by the site at /api/register; read by people at /register.html.
"""
import json
import re
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent
CLIENT = WEB / 'client'
APP = WEB / 'server' / 'app.py'
SCHEMA = 'nimrod.register.v1'

# ONE VERSION OF EACH FEATURE (Mike, 2026-12-11). A raw browser call (a regex) -> (its one home, relative to web/client, the
# job). Any other client file making the call fails test_one_version.py. To add a job: give it its home, move the callers
# to it, then add its row here. Kept here, not in the test, so the register and the check read one table.
ONE_HOME = {
    r'\.(?:webkit)?[Rr]equestFullscreen\b': ('fullscreen.js', 'entering full screen'),
    r'\.(?:webkit)?[Ee]xitFullscreen\b': ('fullscreen.js', 'leaving full screen'),
    r'[/\'"`]meanings/': ('word_meaning.js', 'reading what a word means'),
    r'[/\'"`]meanings_wiktionary/': ('word_meaning.js', 'reading what a word means from Wiktionary (share-alike: shown as a card, copied nowhere)'),
}

EXPORT = re.compile(r'^export\s+(?:default\s+)?(?:(async\s+)?function\*?\s+(\w+)|(?:const|let|var)\s+(\w+)|class\s+(\w+))')
TOPIC = re.compile(r'''^export\s+const\s+(\w+_TOPIC)\s*=\s*['"]([^'"]+)['"]''')
IMPORT_NAMED = re.compile(r'''import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]''', re.S)
IMPORT_DYNAMIC_NAMED = re.compile(r'''\{([^}=]*)\}\s*=\s*await\s+import\(\s*['"]([^'"]+)['"]\s*\)''', re.S)
ROUTE = re.compile(r'''^@app\.(get|post|put|delete|patch|websocket)\(\s*["']([^"']+)["']''')
DEF = re.compile(r'^(?:async\s+)?def\s+(\w+)\s*\(')
REGISTER = re.compile(r'^[ \t]*registerModule\(', re.M)
FIELD = lambda k: re.compile(k + r'''\s*:\s*(['"])((?:\\.|(?!\1).)*)\1''', re.S)
F_TYPE = FIELD('type')
F_STAGE, F_LEAD = FIELD('stage'), FIELD('lead')
COMMENT_LINE = re.compile(r'^\s*(?://+|/\*\*?|\*/?)\s?(.*?)\s*(?:\*/)?\s*$')


def client_js():
    for p in sorted(CLIENT.rglob('*.js')):
        rel = p.relative_to(CLIENT).as_posix()
        if rel.startswith('dev/') or rel.startswith('vendor/') or '/vendor/' in rel:
            continue
        yield rel, p


def _read(p):
    try:
        return p.read_text(encoding='utf-8')
    except (OSError, UnicodeDecodeError):
        return ''


def comment_above(lines, i):
    """The first line of the comment block right above line i (0-based), plain. '' when there is none."""
    block = []
    j = i - 1
    while j >= 0 and COMMENT_LINE.match(lines[j]) and lines[j].strip().startswith(('//', '/*', '*')):
        block.append(lines[j])
        j -= 1
    for raw in reversed(block):
        text = COMMENT_LINE.match(raw).group(1).strip(' *-')
        if text and not set(text) <= set('-=*/'):
            return text[:200]
    return ''


def _resolve(from_rel, spec):
    if not spec.startswith('.'):
        return None
    base = (CLIENT / from_rel).parent
    try:
        return (base / spec).resolve().relative_to(CLIENT.resolve()).as_posix()
    except ValueError:
        return None


def _names(group):
    out = []
    for part in group.split(','):
        part = part.strip()
        if not part:
            continue
        out.append(re.split(r'\s+as\s+|\s*:\s*', part)[0].strip())
    return out


def functions():
    found, uses = [], {}
    for rel, p in client_js():
        text = _read(p)
        lines = text.splitlines()
        for i, line in enumerate(lines):
            m = EXPORT.match(line)
            if m:
                name = m.group(2) or m.group(3) or m.group(4)
                kind = 'function' if m.group(2) else ('class' if m.group(4) else 'value')
                if kind == 'value' and re.match(r'^export\s+(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|\w+\s*=>)', line):
                    kind = 'function'
                found.append({'name': name, 'kind': kind, 'file': rel, 'line': i + 1, 'about': comment_above(lines, i)})
        for rx in (IMPORT_NAMED, IMPORT_DYNAMIC_NAMED):
            for m in rx.finditer(text):
                target = _resolve(rel, m.group(2))
                if target:
                    for n in _names(m.group(1)):
                        uses.setdefault((target, n), set()).add(rel)
    for f in found:
        f['used_by'] = sorted(uses.get((f['file'], f['name']), ()))
    return found


def bus_words():
    out = []
    for rel, p in client_js():
        for i, line in enumerate(_read(p).splitlines()):
            m = TOPIC.match(line)
            if m:
                out.append({'name': m.group(1), 'word': m.group(2), 'file': rel, 'line': i + 1})
    return out


def routes():
    lines = _read(APP).splitlines()
    out = []
    for i, line in enumerate(lines):
        m = ROUTE.match(line)
        if not m:
            continue
        handler, about = '', ''
        for j in range(i + 1, min(i + 12, len(lines))):
            d = DEF.match(lines[j].strip())
            if d:
                handler = d.group(1)
                nxt = lines[j + 1].strip() if j + 1 < len(lines) else ''
                if nxt.startswith(('"""', "'''")):
                    about = nxt.strip('"\' ')[:200]
                break
        out.append({'method': m.group(1).upper(), 'path': m.group(2), 'handler': handler, 'line': i + 1, 'about': about})
    return out


def _field(rx, text):
    m = rx.search(text)
    return m.group(2).replace("\\'", "'") if m else ''


# -- reading a registration. Not a JavaScript engine: strings joined with +, constants, imports, `...SHARED` and
# `for (const x of LIST)`, which is every way a module in this folder names itself (2026-12-22).
SKIP = re.compile(r'''//[^\n]*|/\*.*?\*/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`''', re.S)
STRING = re.compile(r'''(['"`])(.*)\1\Z''', re.S)
WANTED = ('type', 'title', 'description')    # the rest of a manifest (its settings above all) is long and not listed


def _pieces(text, sep=',', start=0, first=False):
    """`text` split on `sep` outside strings, comments and brackets, comments dropped; it ends at an unmatched bracket.
    `first` stops at the first piece: without it, a whole module file is read to find its name."""
    out, cur, depth, i = [], '', 0, start
    while i < len(text):
        m = SKIP.match(text, i)
        if m:
            cur += ' ' if m.group(0).startswith(('//', '/*')) else m.group(0)
            i = m.end()
            continue
        c = text[i]
        depth += (c in '([{') - (c in ')]}')
        if depth < 0:
            break
        if c == sep and depth == 0:
            out.append(cur.strip())
            cur = ''
            if first and out[0]:
                break
        else:
            cur += c
        i += 1
    return [x for x in out + [cur.strip()] if x]


def _const(rel, name, seen=()):
    """(file, expression) a name stands for: a const in this file, or the one it imports. None when neither is found."""
    if (rel, name) in seen:
        return None
    text = _read(CLIENT / rel)
    m = re.search(r'^(?:export\s+)?(?:const|let)\s+' + re.escape(name) + r'\s*=\s*', text, re.M)
    if m:
        return rel, (_pieces(text, ';', m.end(), first=True) or [''])[0]
    for m in IMPORT_NAMED.finditer(text):
        for part in _pieces(m.group(1)):
            theirs, _, ours = part.partition(' as ')
            if (ours or theirs).strip() == name:
                target = _resolve(rel, m.group(2))
                return _const(target, theirs.strip(), (*seen, (rel, name))) if target else None
    return None


def _value(rel, expr, names):
    """What an expression in a registration is: a string, a dict or a list; None for anything else (a function, a number)."""
    expr = expr.strip()
    parts = _pieces(expr, '+')
    if len(parts) > 1:
        got = [_value(rel, x, names) for x in parts]
        return ''.join(got) if all(isinstance(x, str) for x in got) else None
    m = STRING.match(expr)
    if m:
        return re.sub(r'\\(.)', r'\1', m.group(2))
    m = re.match(r'Object\.freeze\(', expr)
    if m:
        return _value(rel, expr[m.end():-1], names)
    if expr.startswith('['):
        return [_value(rel, x, names) for x in _pieces(expr[1:])]
    if expr.startswith('{'):
        out = {}
        for part in _pieces(expr[1:]):
            if part.startswith('...'):
                more = _value(rel, part[3:], names)
                out.update(more if isinstance(more, dict) else {})
                continue
            m = re.match(r'''(['"]?)(\w+)\1\s*:\s*(.*)''', part, re.S)
            if m and m.group(2) in WANTED:
                out[m.group(2)] = _value(rel, m.group(3), names)
        return {k: v for k, v in out.items() if v is not None}
    m = re.match(r'(\w+)(?:\.(\w+))?\Z', expr)
    if not m:
        return None
    if m.group(1) in names:
        base = names[m.group(1)]
    else:
        home = _const(rel, m.group(1))
        base = _value(home[0], home[1], {}) if home else None
    return (base.get(m.group(2)) if isinstance(base, dict) else None) if m.group(2) else base


def registrations():
    """Every registerModule(...) in modules/: (file, line, [what it registers]). One in a loop registers several."""
    for p in sorted((CLIENT / 'modules').glob('*.js')):
        rel, text = p.relative_to(CLIENT).as_posix(), _read(p)
        for m in REGISTER.finditer(text):
            manifest = (_pieces(text, ',', m.end(), first=True) or [''])[0]
            line = text.count('\n', 0, m.start()) + 1
            rounds = [{}]
            if m.group(0)[:1].isspace():          # indented: inside the loop right above it
                loop = list(re.finditer(r'^for \(const (\w+) of (\w+)\) \{', text[:m.start()], re.M))
                if loop:
                    var, items = loop[-1].groups()
                    rounds = [{var: x} for x in _value(rel, items, {}) or []]
            rows = [_value(rel, manifest, names) for names in rounds]
            yield rel, line, [r if isinstance(r, dict) else {} for r in rows]


def modules():
    catalog = _read(CLIENT / 'modules_catalog.js')
    stage, lead = {}, {}
    for block in re.split(r'\n\s*\{\s*\n', catalog):
        t = _field(F_TYPE, block)
        if t and t not in stage:
            stage[t] = _field(F_STAGE, block)
            lead[t] = _field(F_LEAD, block)
    out = []
    for rel, line, rows in registrations():
        for r in rows:
            t = r.get('type')
            if t:
                out.append({'type': t, 'title': r.get('title', ''), 'about': r.get('description', '')[:240],
                            'stage': stage.get(t) or 'beta', 'lead': lead.get(t, ''), 'file': rel, 'line': line})
    return out


def unread_modules():
    """Every registerModule(...) whose type or title could not be read, as file:line. The register would miss these."""
    return [f'{rel}:{line}' for rel, line, rows in registrations()
            if not rows or any(not r.get('type') or not r.get('title') for r in rows)]


def research():
    try:
        d = json.loads(_read(CLIENT / 'research' / 'index.json') or '{}')
    except ValueError:
        return []
    out = []
    for name in d.get('packs') or []:
        n = name if isinstance(name, str) else (name.get('file') or name.get('id') or '')
        kind = n.split('__', 1)[0] if '__' in n else ''
        out.append({'pack': n, 'kind': kind, 'file': f'research/{n}'})
    return out


def firmware():
    try:
        d = json.loads(_read(CLIENT / 'firmware' / 'manifest.json') or '{}')
    except ValueError:
        return []
    rows = d.get('targets') or d.get('builds') or (d if isinstance(d, list) else [])
    return [{'id': r.get('id', ''), 'label': r.get('label', ''), 'chip': r.get('chip', ''), 'version': r.get('version') or d.get('version', '')}
            for r in rows if isinstance(r, dict)]


def one_home():
    return [{'job': what, 'home': home, 'call': rx} for rx, (home, what) in ONE_HOME.items()]


def build():
    return {
        'schema': SCHEMA,
        'about': 'Everything Nimrod is built from, read from its own code. Search it before making something new: if a job '
                 'already has a home, use it. one_home lists the jobs that must have exactly one.',
        'functions': functions(), 'routes': routes(), 'modules': modules(), 'bus_words': bus_words(),
        'research': research(), 'firmware': firmware(), 'one_home': one_home(),
    }


_CACHE = None


def cached():
    """The register, built once per server start (the files do not change under a running server)."""
    global _CACHE
    if _CACHE is None:
        _CACHE = build()
    return _CACHE


def find(reg, words):
    words = [w.lower() for w in words]
    hits = []
    for kind, rows in reg.items():
        if not isinstance(rows, list):
            continue
        for r in rows:
            blob = ' '.join(str(v) for v in r.values()).lower()
            if all(w in blob for w in words):
                hits.append((kind, r))
    return hits


if __name__ == '__main__':
    # Windows prints in the computer's old code page, which has no minus sign or tick: --find stopped on them.
    sys.stdout.reconfigure(encoding='utf-8')
    reg = build()
    if len(sys.argv) > 2 and sys.argv[1] == '--find':
        for kind, r in find(reg, sys.argv[2:]):
            where = r.get('file') or r.get('path') or r.get('home') or ''
            print(f"{kind:10} {r.get('name') or r.get('type') or r.get('job') or r.get('pack') or r.get('id')}  {where}"
                  f"{':' + str(r['line']) if r.get('line') else ''}  {r.get('about', '')[:100]}")
    else:
        json.dump(reg, sys.stdout, ensure_ascii=False, indent=1)
