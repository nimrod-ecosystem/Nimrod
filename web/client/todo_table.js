// todo_table.js -- A TO-DO LIST AS A TABLE THE DATA PANELS READ (note JZ 4 b, row 2.631; 2026-12-16).
//
// Chat's note, from Mike: "the To-do list as a table in the Data manager, so Charts and the list sort by quick wins, what
// blocks the most, the oldest, the most urgent". The Data manager, Charts, Timeline and Data info read one kind of row
// (data_table.js: { when, until, what, value, text, unit, low, high, note, source, kind, table, extra }), so a list is
// turned into those rows here and nothing about them has to know what a task is. PURE: text in, rows out.
//
// One row per task (sub-tasks too; a routine's line is a task like any other):
//   when   its due day; else the day it was done; else TODAY, because an open task with no date is open now. ARGUED:
//          FOR today, an undated task still shows on the timeline and in a chart of what is open; AGAINST, it moves
//          every day it is not done - which is true of it. Without it most of a household list has no date at all and
//          would be left out of every panel.
//   what   its status in words (To do, Doing, Waiting for a check, Done): one series per status, so ticking "Waiting
//          for a check" in the Data manager shows exactly those.
//   value  its estimate in minutes (~15m on the line), or none; unit 'min'.
//   text   its words. source: who does it (#owner). kind: its kind (#kind).
//   note   (row 2.683) what the Timeline's card and the Data manager show beside it: its priority when not normal, who it
//          is for, and what its day is - "due", "done that day" or "no date, shown on today" - so a mark on the timeline
//          says whether it is a due date (Mike: "due dates on the timeline") and an undated task is never read as due today.
//   extra  { task id, list, due, done, checker, by, estimate is a guess }.
// The sorts Mike named that this can serve today: quick wins (value, smallest first), the most urgent (when, priority).
// "The oldest" needs the day a task was made (the Tasks plugin's ➕), and "blocks the most" its dependencies (⛔/🆔);
// no list here carries either yet, so they wait for the lists to.

import { parseTodo, allTasks } from './todo_md.js';

export const TODO_STATUS_WORDS = Object.freeze({ todo: 'To do', doing: 'Doing', check: 'Waiting for a check', done: 'Done' });
const PRIORITY_WORDS = Object.freeze({ highest: 'Highest priority', high: 'High priority', medium: 'Medium priority', low: 'Low priority', lowest: 'Lowest priority' });

const dayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** A list's text -> the table shape readTable gives ({ name, rows, dated, problems, roles, wide }). PURE. */
export function todoTable(text, { name = 'todo', now = new Date() } = {}) {
  const today = dayOf(now instanceof Date ? now : new Date());
  const list = String(name).replace(/^[^:]*:/, '').replace(/\.md$/i, '');
  const rows = allTasks(parseTodo(text)).map((t) => {
    const status = t.done ? 'done' : (t.status || 'todo');
    const est = Number.isFinite(t.estimate) ? t.estimate : null;
    const extra = { list };
    if (t.id) extra.task = t.id;
    if (t.due) extra.due = t.due;
    if (t.doneOn) extra.done = t.doneOn;
    if (t.checker) extra.checker = t.checker;
    if (t.by) extra.by = t.by;
    if (est != null && t.estimateGuess) extra.estimate = 'a guess';
    return {
      when: t.due || t.doneOn || today, until: '', what: TODO_STATUS_WORDS[status] || TODO_STATUS_WORDS.todo,
      value: est, text: t.text, unit: est != null ? 'min' : '', low: null, high: null,
      note: [PRIORITY_WORDS[t.priority] || '', t.owner ? `for ${t.owner.replace(/^./, (c) => c.toUpperCase())}` : '',
        t.due ? 'due' : t.doneOn ? 'done that day' : 'no date, shown on today'].filter(Boolean).join(' · '),
      source: t.owner || '', kind: t.kind || '', table: name, extra,
    };
  });
  return { name, head: [], roles: { when: 'due', what: 'status', value: 'estimate' }, wide: [], rows, problems: 0, dated: rows.length > 0 };
}
