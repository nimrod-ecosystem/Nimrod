// try_next.js - TRY NEXT: the things on a to-do list that somebody has to try, one at a time (beta, row 2.803).
//
// Mike, 2026-12-25: "a lot of things just need human eyes on it ... if there is anything you can see that we can build up
// some sort of automation for, would be nice." The "try this and say how it went" notes piled up in lists nobody opens.
//
// ONE LIST, NOT TWO: a thing to try is an ordinary task in the To-do file with #kind/try on it (todo_md.js). The To-do
// panel (modules/todo.js) offers "Try next" while the list has any, and shows them one at a time.
//   * Works: the task is done, and so are its open steps.
//   * Doesn't work: a sub-task is added under it, #kind/fix, with what was said, for whoever added the task (#by). While
//     that fix is open the task is out of the line. When the fix is ticked the task comes back to be tried again.
//     ARGUED, a sub-task and not a note: a list read by an AI (nimrod_mcp.py list_todo) shows sub-tasks and not notes, and
//     a sub-task has an owner and a box, so it is known when it has been dealt with. AGAINST: one more line in the file.
//   * Skip: nothing is written; it waits until the others have been seen.
// PURE: text in, text out.

import { parseTodo, updateTask, addTask, sortForShowing, tellWho } from './todo_md.js';

export const TRY_KIND = 'try';
export const FIX_KIND = 'fix';

const isKind = (t, kind) => String(t?.kind || '').toLowerCase() === kind;
const openFix = (t) => (t.children || []).some((c) => !c.done && isKind(c, FIX_KIND));
export const taskKey = (t) => t.id || `L${t.line}`;

/** The things to try now, in the list's own order: open, not waiting for a fix, not inside a done task. PURE. */
export function tryQueue(tasks = [], { now = new Date() } = {}) {
  const out = [];
  const walk = (ts) => { for (const t of ts || []) { if (t.done) continue; if (isKind(t, TRY_KIND) && !openFix(t)) out.push(t); walk(t.children); } };
  walk(tasks);
  return sortForShowing(out, { now });
}

/** Has something said not to work been fixed since? Then it is being tried again. PURE. */
export const triedBefore = (t) => (t?.children || []).some((c) => c.done && isKind(c, FIX_KIND));

// The task as the file has it NOW: by its id, or by its line and words when it has none yet.
function findNow(text, ref) {
  let hit = null;
  const walk = (ts) => { for (const t of ts) { if (ref.id ? t.id === ref.id : (t.line === ref.line && t.text === ref.text)) hit = hit || t; walk(t.children); } };
  walk(parseTodo(text).tasks);
  return hit;
}

/** "Works": the task and its open steps are done. { text, id }, or null when the task is gone. PURE. */
export function markWorks(text, ref, { now = new Date(), rand = Math.random } = {}) {
  const task = findNow(text, ref);
  if (!task) return null;
  const open = [];
  const walk = (ts) => { for (const t of ts) { if (!t.done) open.push(t.line); walk(t.children); } };
  walk(task.children);
  let out = updateTask(text, { line: task.line }, { done: true }, { now, rand });
  const id = out?.id;
  // Ticking changes lines in place and adds none, so the line numbers hold through the loop.
  for (const line of open) out = updateTask(out.text, { line }, { done: true }, { now, rand }) || out;
  return out ? { text: out.text, id } : null;
}

/** "Doesn't work": a fix, with what was said, under the task and for whoever added it. PURE. */
export function markBroken(text, ref, said = '', { now = new Date(), rand = Math.random } = {}) {
  const task = findNow(text, ref);
  if (!task) return null;
  // A sub-task is hung on an id, so a task with none gets one first (a change of nothing gives it one).
  const named = task.id ? { text, id: task.id } : updateTask(text, { line: task.line }, {}, { now, rand });
  const words = String(said || '').replace(/\s+/g, ' ').trim();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return addTask(named.text, { text: `Doesn't work${words ? `: ${words}` : ''}`, kind: FIX_KIND, created: day, owner: tellWho(task) || task.by },
    { under: named.id, now, rand });
}

/** Words with their web addresses apart: [{ text } | { href }]. A full stop or bracket after an address is not part of it. PURE. */
export function linkParts(words) {
  const s = String(words || '');
  const out = [];
  let at = 0;
  for (const m of s.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const href = m[0].replace(/[.,;:!?)\]]+$/, '');
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    out.push({ href });
    at = m.index + href.length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}
