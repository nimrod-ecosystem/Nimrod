// todo_md.js - A TO-DO LIST AS A MARKDOWN FILE, the way Obsidian keeps one (row 2.515, note IR; Mike, 2026-12-11).
//
// Mike: "as much of it possible done through Nimrod ... the to-do list can just live in your Nimrod folder ... that should
// just be a file. And you should be able to add like a date that it needs to be done by ... Maybe priority levels as well."
// Then: "Maybe the todo should live in obsidian so there can be sub lists." So the file is plain markdown that Obsidian
// opens as it is, and the same file is the To-do module's data. PURE: text in, text out; nothing here touches a disk.
//
//     # To-do
//     - [ ] Call the pharmacy about the refill #by/mike ⏫ 📅 2026-12-12 ^t7f3a
//         - [ ] Find the prescription number
//         - The number is on the bottle's label.
//     - [x] Send the sign-off #by/chat ✅ 2026-12-11 ^t91c2
//
// THE FORMAT IS THE OBSIDIAN TASKS PLUGIN'S DEFAULT ("emoji") FORMAT, checked against its docs 2026-12-10
// (publish.obsidian.md/tasks, Reference/Task Formats): a markdown checkbox, then the words, then signifiers - 📅 due
// (YYYY-MM-DD), priority 🔺 highest ⏫ high 🔼 medium 🔽 low ⏬ lowest (after the words), ✅ the day it was done. Without the
// plugin Obsidian shows the same checkboxes, and the emoji are just characters.
//   * Sub-tasks and steps are INDENTED under their task (IR 1: "a task's directions live inside the task"). An indented
//     checkbox is a sub-task; an indented plain line ("- The number is ..." or any text) is a step or note.
//   * Who added it: an Obsidian tag, #by/<who> (mike, code, chat, design, cici, medical...). Plain markdown.
//   * Its id: an Obsidian block id at the END of the line (^t7f3a), Obsidian's own syntax for linking to one line. Given
//     only to a task Nimrod adds or changes, so reading a list never rewrites it.
//
// *** NOTHING IS LOST. *** Every line keeps its own text. A line Nimrod did not change is written back byte for byte (a
// heading, a paragraph, somebody's own emoji, a date in a format we do not read, CRLF or LF). Only a task Nimrod changed
// is drawn again, and then only its own line. A file that is not a to-do list at all reads as no tasks and comes back
// unchanged. ARGUED against rewriting the whole file in one tidy shape on save: tidier, and it would reorder or reformat
// a list Mike also edits by hand in Obsidian - the one thing a shared file must never do.
//
// WHO DOES IT, HOW FAR IT IS, WHO CHECKS IT (note JX 1, row 2.622: "each item needs an owner, a status (to do, doing,
// waiting for a check, done) and who checks it"). Three more Obsidian tags, the same plain kind as #by:
//     - [ ] Port the clock #by/mike #owner/code #kind/code #check/chat #status/check ^t3b0e
//   * #owner/<who>: who does it (#by stays who added it; on a person's own list the two are often the same).
//   * #kind/<what>: what sort of task (code, research, data, typo, move ...), so a list can say which kinds get a check.
//   * #check/<who>: who checks it. Named: it gets a check whatever its kind.
//   * #tell/<who>: who to tell when it is done (row 2.739; Mike, 2026-12-23: "who do I report to when I'm done?"). Left out, it
//     is whoever added it (tellWho), so most tasks never need the tag: it is for work asked for on somebody else's behalf.
//   * status: done is the box ([x]); doing is #status/doing, or the Tasks plugin's own [/]; waiting for a check is
//     #status/check; anything else is to do. ARGUED, tags and not more box letters: Obsidian without the plugin draws
//     every letter but a space as TICKED, so "waiting for a check" as [?] would look done to anybody reading the file
//     there. A tag reads as itself everywhere. [/] is still read as doing (and kept), because the plugin's users write it.
//
// HOW LONG IT TAKES (note JZ 4 c, row 2.631): ~15m, ~1h, ~1h30m on the line; a "?" after it (~15m?) marks a guess, the
// kind an AI fills in, so a person can tell a guess from their own number. Read as minutes (`estimate`, `estimateGuess`).
// Not a Tasks plugin field; it reads as plain words there, which is what it is.
//
// PRIORITY: the format has five; the module offers THREE by default (high, normal = none, low), a setting
// (TODO_PRIORITY_LEVELS). Rule 1: the three is a default, not a limit; a list with 🔺 or ⏬ in it reads and keeps them.

export const PRIORITY_SIGNS = Object.freeze({ highest: '🔺', high: '⏫', medium: '🔼', low: '🔽', lowest: '⏬' });
const SIGN_TO_PRIORITY = Object.fromEntries(Object.entries(PRIORITY_SIGNS).map(([k, v]) => [v, k]));
export const PRIORITY_ORDER = Object.freeze(['highest', 'high', 'medium', 'normal', 'low', 'lowest']);
export const TODO_PRIORITY_LEVELS = Object.freeze({
  three: Object.freeze(['high', 'normal', 'low']),
  five: Object.freeze(['highest', 'high', 'normal', 'low', 'lowest']),
  none: Object.freeze(['normal']),
});
export const DUE_SIGN = '📅';
// The day it was made (the Tasks plugin's ➕), read and kept: the office's "waiting a while" cue (task_cues.js) and the
// "oldest" sort need it. Nimrod does not add it to a task by itself (a list somebody keeps by hand is theirs).
export const CREATED_SIGN = '➕';
export const DONE_SIGN = '✅';

const TASK_RE = /^([ \t]*)([-*+]|\d+[.)])[ \t]+\[([ xX/])\][ \t]?(.*)$/;
const LIST_RE = /^([ \t]*)([-*+]|\d+[.)])[ \t]+(.*)$/;
const ID_RE = /[ \t]+\^([A-Za-z0-9-]+)[ \t]*$/;
const DATE = '(\\d{4}-\\d{2}-\\d{2})';
const DUE_RE = new RegExp(`[ \\t]*${DUE_SIGN}\\uFE0F?[ \\t]*${DATE}`);
const DONE_RE = new RegExp(`[ \\t]*${DONE_SIGN}\\uFE0F?[ \\t]*${DATE}`);
const CREATED_RE = new RegExp(`[ \\t]*${CREATED_SIGN}\\uFE0F?[ \\t]*${DATE}`);
const PRIO_RE = /[ \t]*(🔺|⏫|🔼|🔽|⏬)️?/;
const BY_RE = /(?:^|[ \t])#by\/([A-Za-z0-9_-]+)/;
const tagRe = (name) => new RegExp(`(?:^|[ \\t])#${name}\\/([A-Za-z0-9_-]+)`);
const OWNER_RE = tagRe('owner');
const KIND_RE = tagRe('kind');
const CHECK_RE = tagRe('check');
const TELL_RE = tagRe('tell');
const STATUS_RE = tagRe('status');
export const TASK_STATUSES = Object.freeze(['todo', 'doing', 'check', 'done']);
const EST_RE = /(?:^|[ \t])~(?:(\d{1,3})h(?:(\d{1,4})m)?|(\d{1,4})m)(\?)?(?=[ \t]|$)/;
/** Minutes as the line writes them: 15 -> '15m', 90 -> '1h30m', 60 -> '1h'. PURE. */
export function estimateWords(min) {
  const n = Math.round(Number(min));
  if (!Number.isFinite(n) || n <= 0) return '';
  const h = Math.floor(n / 60), m = n % 60;
  return `${h ? `${h}h` : ''}${m ? `${m}m` : ''}`;
}
const NAME_OK = /^[A-Za-z0-9_-]+$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Width of a line's indent: a tab is four, as Obsidian draws it. */
function indentWidth(ws) {
  let n = 0;
  for (const c of ws) n += c === '\t' ? 4 : 1;
  return n;
}

/** One task line, read. Null when the line is not a task. */
export function readTaskLine(line) {
  const m = TASK_RE.exec(line);
  if (!m) return null;
  let rest = m[4];
  // [/] is the Tasks plugin's "in progress", not done (WHO DOES IT, above); every other letter is done, as before.
  const out = { indent: m[1], bullet: m[2], box: m[3], done: m[3] !== ' ' && m[3] !== '/', id: null, due: null, doneOn: null,
    priority: 'normal', by: null, owner: null, kind: null, checker: null, tell: null, status: 'todo', estimate: null, estimateGuess: false, created: null };
  const id = ID_RE.exec(rest);
  if (id) { out.id = id[1]; rest = rest.slice(0, id.index); }
  const due = DUE_RE.exec(rest);
  if (due) { out.due = due[1]; rest = rest.slice(0, due.index) + rest.slice(due.index + due[0].length); }
  const cr = CREATED_RE.exec(rest);
  if (cr) { out.created = cr[1]; rest = rest.slice(0, cr.index) + rest.slice(cr.index + cr[0].length); }
  const dn = DONE_RE.exec(rest);
  if (dn) { out.doneOn = dn[1]; rest = rest.slice(0, dn.index) + rest.slice(dn.index + dn[0].length); }
  const pr = PRIO_RE.exec(rest);
  if (pr) { out.priority = SIGN_TO_PRIORITY[pr[1]] || 'normal'; rest = rest.slice(0, pr.index) + rest.slice(pr.index + pr[0].length); }
  const by = BY_RE.exec(rest);
  if (by) { out.by = by[1]; rest = (rest.slice(0, by.index) + rest.slice(by.index + by[0].length)); }
  const take = (re) => { const x = re.exec(rest); if (!x) return null; rest = rest.slice(0, x.index) + rest.slice(x.index + x[0].length); return x[1]; };
  out.owner = take(OWNER_RE);
  out.kind = take(KIND_RE);
  out.checker = take(CHECK_RE);
  out.tell = take(TELL_RE);
  const est = EST_RE.exec(rest);
  if (est) {
    const mins = Number(est[1] || 0) * 60 + Number(est[2] || est[3] || 0);
    if (mins > 0) { out.estimate = mins; out.estimateGuess = !!est[4]; rest = rest.slice(0, est.index) + rest.slice(est.index + est[0].length); }
  }
  const st = take(STATUS_RE);
  out.status = out.done ? 'done' : st === 'doing' || st === 'check' ? st : m[3] === '/' ? 'doing' : 'todo';
  // A #status/ this file does not know (somebody's own) stays in the words, so it is written back as it was.
  if (st && st !== 'doing' && st !== 'check' && !out.done) rest = `${rest} #status/${st}`;
  out.text = rest.replace(/[ \t]+/g, ' ').trim();
  return out;
}

/** A task's line, drawn: the words, #by, priority, due, done, then the id last (where Obsidian looks for it). */
export function drawTaskLine(t) {
  const parts = [String(t.text || '').replace(/[\r\n]+/g, ' ').trim()];
  if (t.by) parts.push(`#by/${t.by}`);
  if (t.owner) parts.push(`#owner/${t.owner}`);
  if (t.kind) parts.push(`#kind/${t.kind}`);
  if (t.checker) parts.push(`#check/${t.checker}`);
  if (t.tell) parts.push(`#tell/${t.tell}`);
  if (estimateWords(t.estimate)) parts.push(`~${estimateWords(t.estimate)}${t.estimateGuess ? '?' : ''}`);
  // Doing on a [/] line stays [/] (the plugin's own way); doing anywhere else, and waiting for a check, are tags.
  const status = t.done ? 'done' : t.status || 'todo';
  if (status === 'check' || (status === 'doing' && t.box !== '/')) parts.push(`#status/${status}`);
  if (t.priority && t.priority !== 'normal' && PRIORITY_SIGNS[t.priority]) parts.push(PRIORITY_SIGNS[t.priority]);
  if (t.created && ISO_DAY.test(t.created)) parts.push(`${CREATED_SIGN} ${t.created}`);
  if (t.due && ISO_DAY.test(t.due)) parts.push(`${DUE_SIGN} ${t.due}`);
  if (t.done && t.doneOn && ISO_DAY.test(t.doneOn)) parts.push(`${DONE_SIGN} ${t.doneOn}`);
  if (t.id) parts.push(`^${t.id}`);
  const box = t.done ? (t.box && t.box !== ' ' && t.box !== '/' ? t.box : 'x') : status === 'doing' && t.box === '/' ? '/' : ' ';
  return `${t.indent || ''}${t.bullet || '-'} [${box}] ${parts.filter(Boolean).join(' ')}`;
}

/** Who to tell when a task is done: #tell, else whoever added it; null when that is the one doing it, or nobody is named. PURE. */
export function tellWho(t) {
  const who = t?.tell || t?.by || null;
  return who && String(who).toLowerCase() !== String(t.owner || '').toLowerCase() ? who : null;
}

/**
 * Does this task get a check before it is done? Yes when somebody is named to check it, or its kind is one of
 * `checkKinds` (the list's setting, e.g. ['code', 'research', 'data']). PURE.
 */
export function needsCheck(t, checkKinds = []) {
  if (!t) return false;
  if (t.checker) return true;
  const kinds = new Set((checkKinds || []).map((k) => String(k).trim().toLowerCase()).filter(Boolean));
  return !!(t.kind && kinds.has(String(t.kind).toLowerCase()));
}

/**
 * What a press on a task's box does (the To-do module's tick): a done task goes back to to do; one that needs a check
 * goes to "waiting for a check" instead of done; anything else is done. -> the patch for updateTask. PURE.
 */
export function tickPatch(t, checkKinds = []) {
  if (!t) return null;
  if (t.done) return { done: false, status: 'todo' };
  if (t.status !== 'check' && needsCheck(t, checkKinds)) return { status: 'check' };
  return { done: true };
}

/**
 * Read a list. Returns { eol, lines, tasks } where `lines` are the file's own lines (kept for writing back) and `tasks`
 * the tree: each { line, depth, text, done, due, doneOn, priority, by, id, children: [tasks], notes: [text] }.
 * `line` is its index into `lines`.
 */
export function parseTodo(text) {
  const src = typeof text === 'string' ? text : '';
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const lines = src.split(/\r?\n/);
  const tasks = [];
  const stack = [];   // [{ width, task }]
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    const ws = /^[ \t]*/.exec(line)[0];
    const width = indentWidth(ws);
    while (stack.length && stack[stack.length - 1].width >= width) stack.pop();
    const t = readTaskLine(line);
    if (t) {
      const task = { line: i, depth: stack.length, ...t, children: [], notes: [] };
      delete task.indent; delete task.bullet;
      if (stack.length) stack[stack.length - 1].task.children.push(task); else tasks.push(task);
      stack.push({ width, task });
      continue;
    }
    // Not a task: a step or note when it is indented under one; anything else (a heading, a paragraph) is the file's.
    if (stack.length && width > stack[stack.length - 1].width) {
      const li = LIST_RE.exec(line);
      stack[stack.length - 1].task.notes.push((li ? li[3] : line).trim());
    } else {
      stack.length = 0;
    }
  }
  return { eol, lines, tasks };
}

/** Every task in the tree, depth first. */
export function allTasks(doc) {
  const out = [];
  const walk = (ts) => { for (const t of ts) { out.push(t); walk(t.children); } };
  walk(doc?.tasks || []);
  return out;
}

/**
 * HOW FAR A TASK'S SUB-TASKS ARE (row 2.681, Mike 2026-12-21: "each task's sub-steps as '3 of 5' inside it"):
 * { done, total, open } over every sub-task under it, at any depth. A plain indented line (a step or a note) has no box
 * to tick, so it is not counted. Argued (Rule 2), any depth: FOR, a sub-sub-task is still something left to do under this
 * task, and "3 of 5" that hides two open ones a level down says the task is nearer done than it is. AGAINST: a deep list
 * gives a big number the eye cannot match to the rows under it; each sub-task with its own sub-tasks shows its own count,
 * so the rows can still be checked one level at a time. PURE.
 */
export function subtaskProgress(t) {
  let done = 0, total = 0;
  const walk = (ts) => { for (const c of ts || []) { total += 1; if (c.done) done += 1; walk(c.children); } };
  walk(t?.children);
  return { done, total, open: total - done };
}

export function findTask(doc, id) {
  return allTasks(doc).find((t) => t.id === id) || null;
}

/** A short id that is not already in the file: "t" and four hex digits (Obsidian's block ids allow letters, digits, -). */
export function newTaskId(doc, rand = Math.random) {
  const taken = new Set(allTasks(doc).map((t) => t.id).filter(Boolean));
  for (let n = 0; n < 1000; n += 1) {
    const id = `t${Math.floor(rand() * 0x10000).toString(16).padStart(4, '0')}`;
    if (!taken.has(id)) return id;
  }
  return `t${Date.now().toString(16)}`;
}

const today = (now) => {
  const d = now instanceof Date ? now : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function lineIndex(doc, ref) {
  // `ref`: a task's id, or a task object read from this doc (a task with no id yet).
  if (ref && typeof ref === 'object' && Number.isInteger(ref.line)) return ref.line;
  const t = findTask(doc, ref);
  return t ? t.line : -1;
}

/**
 * Change one task: { done, status, text, due, priority, by, owner, kind, checker, tell, estimate, estimateGuess, note } (any). Only that line
 * changes, plus `note` added as a step under it. A task with no id is given one now (Nimrod changed it, so it can be
 * found again). Returns { text, id } or null when there is no such task.
 */
export function updateTask(fileText, ref, patch = {}, { now = new Date(), rand = Math.random } = {}) {
  const doc = parseTodo(fileText);
  const i = lineIndex(doc, ref);
  if (i < 0 || i >= doc.lines.length) return null;
  const t = readTaskLine(doc.lines[i]);
  if (!t) return null;
  const next = { ...t };
  if (typeof patch.text === 'string' && patch.text.trim()) next.text = patch.text.trim();
  if ('due' in patch) next.due = patch.due && ISO_DAY.test(patch.due) ? patch.due : null;
  if ('priority' in patch) next.priority = PRIORITY_SIGNS[patch.priority] ? patch.priority : 'normal';
  if ('by' in patch) next.by = typeof patch.by === 'string' && NAME_OK.test(patch.by) ? patch.by : null;
  for (const k of ['owner', 'kind', 'checker', 'tell']) if (k in patch) next[k] = typeof patch[k] === 'string' && NAME_OK.test(patch[k]) ? patch[k] : null;
  if ('estimate' in patch) {
    const n = Math.round(Number(patch.estimate));
    next.estimate = Number.isFinite(n) && n > 0 ? n : null;
    next.estimateGuess = next.estimate != null && !!patch.estimateGuess;
  }
  // Status and done are one fact: done is the status 'done'. A status other than done unticks the box.
  const want = 'status' in patch && TASK_STATUSES.includes(patch.status) ? patch.status : null;
  const doneNow = want ? want === 'done' : 'done' in patch ? !!patch.done : null;
  if (doneNow !== null) {
    next.done = doneNow;
    next.doneOn = next.done ? (t.done && t.doneOn ? t.doneOn : today(now)) : null;
    next.status = next.done ? 'done' : want || (t.done ? 'todo' : t.status === 'done' ? 'todo' : t.status);
    if (!next.done && next.status !== 'doing' && next.box === '/') next.box = ' ';
  }
  if (!next.id) next.id = newTaskId(doc, rand);
  const lines = doc.lines.slice();
  lines[i] = drawTaskLine(next);
  // A note under it (a check's "fix this"): an indented plain line after the task's last line, as Obsidian keeps steps.
  const note = typeof patch.note === 'string' ? patch.note.replace(/[\r\n]+/g, ' ').trim() : '';
  if (note) {
    const ws = /^[ \t]*/.exec(lines[i])[0];
    const pw = indentWidth(ws);
    let at = i + 1;
    while (at < lines.length && lines[at].trim() && indentWidth(/^[ \t]*/.exec(lines[at])[0]) > pw) at += 1;
    lines.splice(at, 0, `${ws.includes('\t') ? `${ws}\t` : `${ws}    `}- ${note}`);
  }
  return { text: lines.join(doc.eol), id: next.id };
}

/**
 * Add a task: { text, due, created, priority, by, owner, kind, checker, tell } at the end of the list, or as the last sub-task of `under` (an
 * id). Returns { text, id }. Empty words add nothing (null). `created` (YYYY-MM-DD) writes the Tasks plugin's ➕ day added; the
 * To-do module passes today when its "Write the day a task is added" is on (row 2.679), so "date added" can sort it.
 */
export function addTask(fileText, task = {}, { under = null, now = new Date(), rand = Math.random } = {}) {
  const words = String(task.text || '').replace(/[\r\n]+/g, ' ').trim();
  if (!words) return null;
  const doc = parseTodo(fileText);
  const id = newTaskId(doc, rand);
  const line = { text: words, done: false, id,
    due: task.due && ISO_DAY.test(task.due) ? task.due : null,
    created: task.created && ISO_DAY.test(task.created) ? task.created : null,
    priority: PRIORITY_SIGNS[task.priority] ? task.priority : 'normal',
    by: typeof task.by === 'string' && NAME_OK.test(task.by) ? task.by : null,
    owner: typeof task.owner === 'string' && NAME_OK.test(task.owner) ? task.owner : null,
    kind: typeof task.kind === 'string' && NAME_OK.test(task.kind) ? task.kind : null,
    checker: typeof task.checker === 'string' && NAME_OK.test(task.checker) ? task.checker : null,
    tell: typeof task.tell === 'string' && NAME_OK.test(task.tell) ? task.tell : null, status: 'todo' };
  const lines = doc.lines.slice();
  // A file that ends with a newline splits into a last empty line: insert before it, so the file keeps its ending.
  const endsBlank = lines.length > 0 && lines[lines.length - 1] === '';
  if (under) {
    const parent = findTask(doc, under);
    if (!parent) return null;
    const ws = /^[ \t]*/.exec(lines[parent.line])[0];
    const childIndent = ws.includes('\t') ? `${ws}\t` : `${ws}    `;
    // After the parent's last descendant line (anything indented deeper than it).
    const pw = indentWidth(ws);
    let at = parent.line + 1;
    while (at < lines.length && lines[at].trim() && indentWidth(/^[ \t]*/.exec(lines[at])[0]) > pw) at += 1;
    lines.splice(at, 0, drawTaskLine({ ...line, indent: childIndent }));
  } else if (endsBlank) {
    lines.splice(lines.length - 1, 0, drawTaskLine(line));
  } else {
    if (lines.length === 1 && lines[0] === '') lines[0] = drawTaskLine(line);
    else lines.push(drawTaskLine(line));
  }
  void now;
  return { text: lines.join(doc.eol), id };
}

/**
 * "I have 30 minutes" (note JZ 4 c): the open tasks with an estimate that fits, the nearest to the time first (so the
 * time is used), then by priority. A task waiting for a check is not the doer's to pick up; done ones are left out.
 * Tasks with no estimate are not guessed at. PURE.
 */
export function fitsIn(tasks, minutes) {
  const n = Number(minutes);
  if (!Number.isFinite(n) || n <= 0) return [];
  const rank = (t) => PRIORITY_ORDER.indexOf(t.priority || 'normal');
  return (tasks || []).filter((t) => !t.done && t.status !== 'check' && Number.isFinite(t.estimate) && t.estimate > 0 && t.estimate <= n)
    .sort((a, b) => (b.estimate - a.estimate) || (rank(a) - rank(b)));
}

/** Which tasks to show first: not done, then overdue, then by due date, then priority, then file order. Pure. */
export function sortForShowing(tasks, { now = new Date() } = {}) {
  const t0 = today(now);
  const rank = (t) => PRIORITY_ORDER.indexOf(t.priority || 'normal');
  return [...(tasks || [])].map((t, i) => ({ t, i })).sort((a, b) => {
    if (a.t.done !== b.t.done) return a.t.done ? 1 : -1;
    const ao = !!(a.t.due && a.t.due < t0), bo = !!(b.t.due && b.t.due < t0);
    if (ao !== bo) return ao ? -1 : 1;
    if ((a.t.due || '') !== (b.t.due || '')) return !a.t.due ? 1 : !b.t.due ? -1 : (a.t.due < b.t.due ? -1 : 1);
    if (rank(a.t) !== rank(b.t)) return rank(a.t) - rank(b.t);
    return a.i - b.i;
  }).map((x) => x.t);
}
