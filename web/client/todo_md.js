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
export const DONE_SIGN = '✅';

const TASK_RE = /^([ \t]*)([-*+]|\d+[.)])[ \t]+\[([ xX])\][ \t]?(.*)$/;
const LIST_RE = /^([ \t]*)([-*+]|\d+[.)])[ \t]+(.*)$/;
const ID_RE = /[ \t]+\^([A-Za-z0-9-]+)[ \t]*$/;
const DATE = '(\\d{4}-\\d{2}-\\d{2})';
const DUE_RE = new RegExp(`[ \\t]*${DUE_SIGN}\\uFE0F?[ \\t]*${DATE}`);
const DONE_RE = new RegExp(`[ \\t]*${DONE_SIGN}\\uFE0F?[ \\t]*${DATE}`);
const PRIO_RE = /[ \t]*(🔺|⏫|🔼|🔽|⏬)️?/;
const BY_RE = /(?:^|[ \t])#by\/([A-Za-z0-9_-]+)/;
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
  const out = { indent: m[1], bullet: m[2], done: m[3] !== ' ', id: null, due: null, doneOn: null, priority: 'normal', by: null };
  const id = ID_RE.exec(rest);
  if (id) { out.id = id[1]; rest = rest.slice(0, id.index); }
  const due = DUE_RE.exec(rest);
  if (due) { out.due = due[1]; rest = rest.slice(0, due.index) + rest.slice(due.index + due[0].length); }
  const dn = DONE_RE.exec(rest);
  if (dn) { out.doneOn = dn[1]; rest = rest.slice(0, dn.index) + rest.slice(dn.index + dn[0].length); }
  const pr = PRIO_RE.exec(rest);
  if (pr) { out.priority = SIGN_TO_PRIORITY[pr[1]] || 'normal'; rest = rest.slice(0, pr.index) + rest.slice(pr.index + pr[0].length); }
  const by = BY_RE.exec(rest);
  if (by) { out.by = by[1]; rest = (rest.slice(0, by.index) + rest.slice(by.index + by[0].length)); }
  out.text = rest.replace(/[ \t]+/g, ' ').trim();
  return out;
}

/** A task's line, drawn: the words, #by, priority, due, done, then the id last (where Obsidian looks for it). */
export function drawTaskLine(t) {
  const parts = [String(t.text || '').replace(/[\r\n]+/g, ' ').trim()];
  if (t.by) parts.push(`#by/${t.by}`);
  if (t.priority && t.priority !== 'normal' && PRIORITY_SIGNS[t.priority]) parts.push(PRIORITY_SIGNS[t.priority]);
  if (t.due && ISO_DAY.test(t.due)) parts.push(`${DUE_SIGN} ${t.due}`);
  if (t.done && t.doneOn && ISO_DAY.test(t.doneOn)) parts.push(`${DONE_SIGN} ${t.doneOn}`);
  if (t.id) parts.push(`^${t.id}`);
  return `${t.indent || ''}${t.bullet || '-'} [${t.done ? 'x' : ' '}] ${parts.filter(Boolean).join(' ')}`;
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
 * Change one task: { done, text, due, priority, by } (any of them). Only that line changes. A task with no id is given
 * one now (Nimrod changed it, so it can be found again). Returns { text, id } or null when there is no such task.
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
  if ('by' in patch) next.by = typeof patch.by === 'string' && /^[A-Za-z0-9_-]+$/.test(patch.by) ? patch.by : null;
  if ('done' in patch) {
    next.done = !!patch.done;
    next.doneOn = next.done ? (t.done && t.doneOn ? t.doneOn : today(now)) : null;
  }
  if (!next.id) next.id = newTaskId(doc, rand);
  const lines = doc.lines.slice();
  lines[i] = drawTaskLine(next);
  return { text: lines.join(doc.eol), id: next.id };
}

/**
 * Add a task: { text, due, priority, by } at the end of the list, or as the last sub-task of `under` (an id). Returns
 * { text, id }. Empty words add nothing (null).
 */
export function addTask(fileText, task = {}, { under = null, now = new Date(), rand = Math.random } = {}) {
  const words = String(task.text || '').replace(/[\r\n]+/g, ' ').trim();
  if (!words) return null;
  const doc = parseTodo(fileText);
  const id = newTaskId(doc, rand);
  const line = { text: words, done: false, id,
    due: task.due && ISO_DAY.test(task.due) ? task.due : null,
    priority: PRIORITY_SIGNS[task.priority] ? task.priority : 'normal',
    by: typeof task.by === 'string' && /^[A-Za-z0-9_-]+$/.test(task.by) ? task.by : null };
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
