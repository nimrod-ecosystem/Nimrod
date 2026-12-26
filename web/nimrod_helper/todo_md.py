"""todo_md.py - THE TO-DO LIST'S FORMAT, for the helper (row 2.515): the same Obsidian Tasks markdown the site's
web/client/todo_md.js reads and writes, so an AI on this computer can read and change the list through the helper's MCP
tools (nimrod_mcp.py todo_*), and the To-do module, Obsidian and the AI all keep one file.

A SECOND COPY OF ONE FORMAT, argued: FOR one copy, two readers can drift; AGAINST, the helper is Python and has no
browser, and reaching the site's JavaScript from here would mean running Node or a browser for a text file. So a port,
kept equal the same way nimrod_mcp.py's other mirrored lists are: test_helper.py reads todo_md.js and fails when the
signs differ, and runs the same cases as the site's dev/todo_md_test.html.

THE RULE THAT MATTERS, as in the JS: nothing the helper did not change is rewritten. One task changed is one line
changed; headings, notes, anything unreadable and the file's own line endings come back byte for byte. PURE: text in,
text out; the tools do the reading and writing.
"""
from __future__ import annotations

import random
import re
import time
from datetime import date

PRIORITY_SIGNS = {'highest': '🔺', 'high': '⏫', 'medium': '🔼', 'low': '🔽', 'lowest': '⏬'}
SIGN_TO_PRIORITY = {v: k for k, v in PRIORITY_SIGNS.items()}
PRIORITY_ORDER = ('highest', 'high', 'medium', 'normal', 'low', 'lowest')
DUE_SIGN = '📅'
DONE_SIGN = '✅'
CREATED_SIGN = '➕'

TASK_RE = re.compile(r'^([ \t]*)([-*+]|\d+[.)])[ \t]+\[([ xX/])\][ \t]?(.*)$')
LIST_RE = re.compile(r'^([ \t]*)([-*+]|\d+[.)])[ \t]+(.*)$')
ID_RE = re.compile(r'[ \t]+\^([A-Za-z0-9-]+)[ \t]*$')
DATE = r'(\d{4}-\d{2}-\d{2})'
DUE_RE = re.compile(r'[ \t]*' + DUE_SIGN + r'️?[ \t]*' + DATE)
DONE_RE = re.compile(r'[ \t]*' + DONE_SIGN + r'️?[ \t]*' + DATE)
CREATED_RE = re.compile(r'[ \t]*' + CREATED_SIGN + r'️?[ \t]*' + DATE)
PRIO_RE = re.compile(r'[ \t]*(🔺|⏫|🔼|🔽|⏬)️?')
BY_RE = re.compile(r'(?:^|[ \t])#by/([A-Za-z0-9_-]+)')
# Who does it, what kind, who checks it, who to tell when it is done, how far it is (todo_md.js says what each means).
TAGS = (('owner', 'owner'), ('kind', 'kind'), ('checker', 'check'), ('tell', 'tell'))
TAG_RES = {field: re.compile(r'(?:^|[ \t])#' + tag + r'/([A-Za-z0-9_-]+)') for field, tag in TAGS}
STATUS_RE = re.compile(r'(?:^|[ \t])#status/(doing|check)(?![A-Za-z0-9_-])')
ISO_DAY = re.compile(r'^\d{4}-\d{2}-\d{2}$')
WHO_RE = re.compile(r'^[A-Za-z0-9_-]+$')


def indent_width(ws: str) -> int:
    """A line's indent: a tab is four, as Obsidian draws it."""
    return sum(4 if c == '\t' else 1 for c in ws)


def _cut(rest: str, m) -> str:
    return rest[:m.start()] + rest[m.end():]


def read_task_line(line: str) -> dict | None:
    m = TASK_RE.match(line)
    if not m:
        return None
    rest = m.group(4)
    out = {'indent': m.group(1), 'bullet': m.group(2), 'box': m.group(3), 'done': m.group(3) not in ' /', 'id': None,
           'due': None, 'doneOn': None, 'created': None, 'priority': 'normal', 'by': None}
    i = ID_RE.search(rest)
    if i:
        out['id'] = i.group(1)
        rest = rest[:i.start()]
    d = DUE_RE.search(rest)
    if d:
        out['due'] = d.group(1)
        rest = _cut(rest, d)
    cr = CREATED_RE.search(rest)
    if cr:
        out['created'] = cr.group(1)
        rest = _cut(rest, cr)
    dn = DONE_RE.search(rest)
    if dn:
        out['doneOn'] = dn.group(1)
        rest = _cut(rest, dn)
    p = PRIO_RE.search(rest)
    if p:
        out['priority'] = SIGN_TO_PRIORITY.get(p.group(1), 'normal')
        rest = _cut(rest, p)
    b = BY_RE.search(rest)
    if b:
        out['by'] = b.group(1)
        rest = _cut(rest, b)
    for field, rx in TAG_RES.items():
        hit = rx.search(rest)
        out[field] = hit.group(1) if hit else None
        rest = _cut(rest, hit) if hit else rest
    # [/] is the Tasks plugin's "in progress". A ~15m estimate stays in the words here: it is written back as it was.
    st = STATUS_RE.search(rest)
    rest = _cut(rest, st) if st else rest
    out['status'] = 'done' if out['done'] else st.group(1) if st else 'doing' if out['box'] == '/' else 'todo'
    out['text'] = re.sub(r'[ \t]+', ' ', rest).strip()
    return out


def draw_task_line(t: dict) -> str:
    """The words, #by and the other tags, priority, due, done, then the id last (where Obsidian looks for it)."""
    parts = [re.sub(r'[\r\n]+', ' ', str(t.get('text') or '')).strip()]
    if t.get('by'):
        parts.append(f"#by/{t['by']}")
    parts += [f'#{tag}/{t[field]}' for field, tag in TAGS if t.get(field)]
    status = 'done' if t.get('done') else t.get('status') or 'todo'
    if status == 'check' or (status == 'doing' and t.get('box') != '/'):
        parts.append(f'#status/{status}')
    if t.get('priority') and t['priority'] != 'normal' and t['priority'] in PRIORITY_SIGNS:
        parts.append(PRIORITY_SIGNS[t['priority']])
    if t.get('created') and ISO_DAY.match(t['created']):
        parts.append(f"{CREATED_SIGN} {t['created']}")
    if t.get('due') and ISO_DAY.match(t['due']):
        parts.append(f"{DUE_SIGN} {t['due']}")
    if t.get('done') and t.get('doneOn') and ISO_DAY.match(t['doneOn']):
        parts.append(f"{DONE_SIGN} {t['doneOn']}")
    if t.get('id'):
        parts.append(f"^{t['id']}")
    box = 'x' if t.get('done') else '/' if status == 'doing' and t.get('box') == '/' else ' '
    return f"{t.get('indent') or ''}{t.get('bullet') or '-'} [{box}] {' '.join(p for p in parts if p)}"


def tell_who(t: dict):
    """todo_md.js tellWho: #tell, else whoever added it; None when that is the one doing it, or nobody is named."""
    who = t.get('tell') or t.get('by')
    return who if who and who.casefold() != str(t.get('owner') or '').casefold() else None


def parse_todo(text) -> dict:
    """{eol, lines, tasks}: the file's own lines, and the tree (each task: line, depth, text, done, due, doneOn,
    priority, by, id, children, notes)."""
    src = text if isinstance(text, str) else ''
    eol = '\r\n' if '\r\n' in src else '\n'
    lines = re.split(r'\r?\n', src)
    tasks: list = []
    stack: list = []   # [(width, task)]
    for i, line in enumerate(lines):
        if not line.strip():
            continue
        ws = re.match(r'^[ \t]*', line).group(0)
        width = indent_width(ws)
        while stack and stack[-1][0] >= width:
            stack.pop()
        t = read_task_line(line)
        if t:
            task = {'line': i, 'depth': len(stack), **t, 'children': [], 'notes': []}
            del task['indent'], task['bullet']
            (stack[-1][1]['children'] if stack else tasks).append(task)
            stack.append((width, task))
            continue
        if stack and width > stack[-1][0]:
            li = LIST_RE.match(line)
            stack[-1][1]['notes'].append((li.group(3) if li else line).strip())
        else:
            stack.clear()
    return {'eol': eol, 'lines': lines, 'tasks': tasks}


def all_tasks(doc: dict) -> list:
    out: list = []

    def walk(ts):
        for t in ts:
            out.append(t)
            walk(t['children'])
    walk(doc.get('tasks') or [])
    return out


def find_task(doc: dict, tid: str):
    return next((t for t in all_tasks(doc) if t['id'] == tid), None)


def new_task_id(doc: dict, rand=random.random) -> str:
    taken = {t['id'] for t in all_tasks(doc) if t['id']}
    for _ in range(1000):
        tid = f't{int(rand() * 0x10000):04x}'
        if tid not in taken:
            return tid
    return f't{int(time.time() * 1000):x}'


def _today(now) -> str:
    d = now if isinstance(now, date) else date.today()
    return f'{d.year:04d}-{d.month:02d}-{d.day:02d}'


def _after(lines: list, i: int, width: int) -> int:
    """The line after line i's last descendant (anything indented deeper than `width`)."""
    at = i + 1
    while at < len(lines) and lines[at].strip() and indent_width(re.match(r'^[ \t]*', lines[at]).group(0)) > width:
        at += 1
    return at


def update_task(file_text: str, ref, patch: dict, now=None, rand=random.random):
    """Change one task (done, status, text, due, priority, by, owner, kind, checker, tell, note): `ref` its id, or its line number (an int) for a task with no id
    yet, which is given one now. Only that line changes. {text, id} or None."""
    doc = parse_todo(file_text)
    if isinstance(ref, int) and not isinstance(ref, bool):
        i = ref
    else:
        hit = find_task(doc, ref)
        if not hit:
            return None
        i = hit['line']
    if i < 0 or i >= len(doc['lines']):
        return None
    t = read_task_line(doc['lines'][i])
    if not t:
        return None
    nxt = dict(t)
    if isinstance(patch.get('text'), str) and patch['text'].strip():
        nxt['text'] = patch['text'].strip()
    if 'due' in patch:
        nxt['due'] = patch['due'] if patch['due'] and ISO_DAY.match(str(patch['due'])) else None
    if 'priority' in patch:
        nxt['priority'] = patch['priority'] if patch['priority'] in PRIORITY_SIGNS else 'normal'
    if 'by' in patch:
        nxt['by'] = patch['by'] if isinstance(patch['by'], str) and WHO_RE.match(patch['by']) else None
    for field, _tag in TAGS:
        if field in patch:
            nxt[field] = patch[field] if isinstance(patch[field], str) and WHO_RE.match(patch[field]) else None
    # Status and done are one fact, as in the JS: a status other than done unticks the box.
    want = patch.get('status') if patch.get('status') in ('todo', 'doing', 'check', 'done') else None
    if want or 'done' in patch:
        nxt['done'] = want == 'done' if want else bool(patch['done'])
        nxt['status'] = 'done' if nxt['done'] else want or ('todo' if t['done'] else t['status'])
        if not nxt['done'] and nxt['status'] != 'doing' and nxt['box'] == '/':
            nxt['box'] = ' '
        nxt['doneOn'] = (t['doneOn'] if t['done'] and t['doneOn'] else _today(now)) if nxt['done'] else None
    if not nxt['id']:
        nxt['id'] = new_task_id(doc, rand)
    lines = list(doc['lines'])
    lines[i] = draw_task_line(nxt)
    note = re.sub(r'[\r\n]+', ' ', str(patch.get('note') or '')).strip()
    if note:   # an indented plain line after the task's last line, as the JS writes a check's "fix this"
        ws = re.match(r'^[ \t]*', lines[i]).group(0)
        child = ws + '\t' if '\t' in ws else ws + '    '
        lines.insert(_after(lines, i, indent_width(ws)), f'{child}- {note}')
    return {'text': doc['eol'].join(lines), 'id': nxt['id']}


def add_task(file_text: str, task: dict, under: str | None = None, rand=random.random):
    """Add {text, due, created, priority, by, owner, kind, checker, tell} at the end, or as the last sub-task of `under` (an id). {text, id} or None."""
    words = re.sub(r'[\r\n]+', ' ', str(task.get('text') or '')).strip()
    if not words:
        return None
    doc = parse_todo(file_text)
    tid = new_task_id(doc, rand)
    line = {'text': words, 'done': False, 'id': tid,
            'due': task.get('due') if task.get('due') and ISO_DAY.match(str(task['due'])) else None,
            'priority': task.get('priority') if task.get('priority') in PRIORITY_SIGNS else 'normal',
            'by': task.get('by') if isinstance(task.get('by'), str) and WHO_RE.match(task['by']) else None,
            'created': task.get('created') if ISO_DAY.match(str(task.get('created') or '')) else None,
            **{f: task.get(f) if isinstance(task.get(f), str) and WHO_RE.match(task[f]) else None for f, _tag in TAGS}}
    lines = list(doc['lines'])
    ends_blank = bool(lines) and lines[-1] == ''
    if under:
        parent = find_task(doc, under)
        if not parent:
            return None
        ws = re.match(r'^[ \t]*', lines[parent['line']]).group(0)
        child = ws + '\t' if '\t' in ws else ws + '    '
        lines.insert(_after(lines, parent['line'], indent_width(ws)), draw_task_line({**line, 'indent': child}))
    elif ends_blank:
        lines.insert(len(lines) - 1, draw_task_line(line))
    else:
        lines.append(draw_task_line(line))
    return {'text': doc['eol'].join(lines), 'id': tid}


def describe(t: dict, today: str = '') -> str:
    """One task as a line an AI reads: its id, done or not, the words, and what is set."""
    bits = []
    if t['due']:
        bits.append(('OVERDUE ' if (today and not t['done'] and t['due'] < today) else 'due ') + t['due'])
    if t['priority'] != 'normal':
        bits.append(f"priority {t['priority']}")
    if t['by']:
        bits.append(f"added by {t['by']}")
    if t.get('owner'):
        bits.append(f"for {t['owner']}")
    if t.get('kind'):
        bits.append(f"kind {t['kind']}")
    if t.get('checker'):
        bits.append(f"checked by {t['checker']}")
    if t.get('tell'):
        bits.append(f"tell {t['tell']} when done")
    if t.get('status') in ('doing', 'check'):
        bits.append('being done' if t['status'] == 'doing' else 'WAITING FOR A CHECK')
    if t['done'] and t['doneOn']:
        bits.append(f"done {t['doneOn']}")
    head = f"{'  ' * t['depth']}[{'x' if t['done'] else ' '}] {t['text']}"
    return head + (f" ({'; '.join(bits)})" if bits else '') + (f" id={t['id']}" if t['id'] else ' (no id yet)')
