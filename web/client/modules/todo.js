// modules/todo.js - TO-DO, a module (type 'todo'): a person's to-do list, kept as a markdown file in their Nimrod folder
// that Obsidian opens as it is (row 2.515; todo_md.js the format, todo_folder.js the file).
//
// Mike, 2026-12-11: "the to-do list can just live in your Nimrod folder ... that should just be a file. And you should be
// able to add like a date that it needs to be done by ... Maybe priority levels as well." And: "so there can be sub lists."
//
// WHAT IT SHOWS: the list's tasks, not done first, overdue first, then by due date, then priority (todo_md.js
// sortForShowing); done ones after, or hidden (a setting). A task with sub-tasks or steps is a fold, CLOSED: one stop on a
// switch's walk, and a press opens it (IR: "expand or click into them"). A press on a task ticks it, or un-ticks it;
// the file changes that one line. A box adds a task (typed; voice is the next step).
// A ROUTINE (a task with 🔁 in its words; routine.js, row 2.559) shows its schedule, today's slots (done, due, missed)
// and the missed runs of the last week, and a Start button that walks its steps one at a time: Done, Skip, Stop for now.
// Every run is appended to the routine's record in the Nimrod folder, each step timestamped. The list file is not
// changed by a run.
// It READS THE FILE AGAIN every so often (a setting), so a tick made in Obsidian shows here, and draws again only when
// the file's text changed, so a switch's place is not lost to a read that brought nothing new.
// NOTHING HERE WAITS ON ANYBODY: no folder, a folder the browser wants allowed again, or a file it cannot read is a line
// on the panel saying so (and a button where a press fixes it); the rest of the screen carries on.

import { dateLocale } from '../date_words.js';
import { shownTime } from '../clock_hours.js';
import { registerModule } from '../module.js';
import { createControlWalk, bindWalk, walkVerbs } from '../control_walk.js';
import { publishDue, TODO_DUE_ASK } from '../todo_due.js';
import { parseTodo, addTask, updateTask, tickPatch, fitsIn, TODO_PRIORITY_LEVELS, PRIORITY_ORDER, subtaskProgress } from '../todo_md.js';
import { matchesQuery, queryWords, sortWith, searchBoxHTML, selectHTML, labelledSelectHTML, filtersButtonHTML, ensureSortFilterCss } from '../sort_filter.js';
import { readList, changeList, allow, choose, TODO_DEFAULT_LIST, listFileName, readRecord, changeRecord } from '../todo_folder.js';
import { boardColumns, BOARD_COLUMNS, cueIcon, cuesFor, cueTask, cueLabel } from '../task_cues.js';
import { tryQueue, triedBefore, markWorks, markBroken, linkParts, taskKey } from '../try_next.js';
import { parseRoutine, routineStatus, slotForRun, appendRun, parseRecords, recordFileName, describe, dayOf, timeOf } from '../routine.js';

export const TODO_TYPE = 'todo';
export const TODO_VERB_TOPICS = walkVerbs(TODO_TYPE);
// The person's own row that keeps what they picked on a To-do panel, by list: { [list name, lower case]: { sort, done,
// priority, owner, by, q? } | null }. null: back to the panel's settings.
export const TODO_VIEW_KEY = 'todo-view';

// Each number argued (Rule 1), each a setting:
//   checkEverySec 30: a tick made in Obsidian shows here within half a minute, and reading one small file twice a minute
//                     is nothing. 5 at the least (no faster than a person would notice), 600 at the most.
// ROUTINES (routine.js; row 2.559):
//   lateAfterMin 60: a run not started an hour after its time is flagged missed. FOR shorter: a reminder that matters
//                    shows sooner. AGAINST: "08:00" written for a morning routine is rarely run at 08:00 sharp, and a
//                    flag that is usually wrong teaches people to ignore it. 5 to 720.
//   earlyMin 60:     from an hour before its time a slot says "due". 0 to 720.
//   lookBackDays 7:  missed runs counted over the last week, enough for "twice this week" to show. 0 to 90.
//   idleMin 30:      a run nobody has pressed anything in for half an hour is saved as "left unfinished" and the panel
//                    goes back to the list, so a run walked away from never holds the panel (nobody needs to answer
//                    it). FOR shorter: the list comes back sooner. AGAINST: a step can honestly take a while (wait ten
//                    minutes, then ...). 1 to 720.
// CHECKS (note JX 1, row 2.622): checkKinds 'code, research, data' - a task of these kinds (#kind/...) waits for a check
// when its box is pressed, instead of being done; a task with somebody named to check it (#check/...) always does. Chat's
// suggestion: "a check for code, research and anything about" the person whose records these are; "none for a typo or a
// move". Argued (Rule 2): FOR those three, a mistake in them is costly and hard to see; a typo is not. AGAINST: a
// household list with no kinds on it is unchanged either way, and somebody who wants no checks at all empties the field.
// THE BOARD (Design note 94, inbox JZ 4): look 'list' (the usual) or 'board', the same tasks in columns (task_cues.js
// boardColumns): columns 'when' (Overdue, Today, This week, Later, Done), 'cue' (Overdue, Important, Waiting a while,
// the rest) or 'who'. Argued (Rule 2): FOR the list as the default, it is what every list here has looked like, it reads
// on a phone, and a switch walks it top to bottom. AGAINST: the board shows at a glance what is late and whose it is,
// which is what Mike asked the active view for. It is one press away in the settings either way.
// SEARCH, SORT AND FILTER (row 2.679, Mike 2026-12-21: "using the site's one shared search (sort_filter.js), not a new
// one"). The panel's own settings are where a view STARTS: sort 'due', every priority, anyone's, anyone added, done tasks
// as "Done tasks" says. What somebody then picks on the panel is remembered (remember 'person'): on their own row, so it
// follows them to their other screens. Argued (Rule 2): FOR per person, Mike asked for it, and two people looking at one
// family list want different things (mine, everybody's). AGAINST: one person with two panels of the same list gets the
// same view in both; 'panel' keeps it on the panel instead, 'no' starts from the settings every time.
//   sort 'due': the order this list always had (overdue, then soonest, then priority; todo_md.js sortForShowing), so
//     nobody's list changes order under them.
//   keepSearch false: a search remembered overnight is a list that looks half empty the next morning with nothing on
//     screen to say why. AGAINST: somebody who always looks for one word; for them it is one press.
//   stampAdded true: a task added here gets the Tasks plugin's ➕ day (the plugin's own "set created date" does the same),
//     so "date added" has something to sort by. A task with no ➕ counts as older than any that has one, in file order.
//     AGAINST: one more mark on the line in Obsidian; off writes none.
export const TODO_DEFAULTS = Object.freeze({ list: TODO_DEFAULT_LIST, showDone: true, priorities: 'three', checkEverySec: 30,
  who: '', recordsFolder: 'Records', lateAfterMin: 60, earlyMin: 60, lookBackDays: 7, idleMin: 30, folds: 'open',
  checkKinds: 'code, research, data', look: 'list', columns: 'when',
  sort: 'due', onlyPriority: 'any', onlyFor: '', onlyBy: '', remember: 'person', keepSearch: false, stampAdded: true,
  boardPanels: 'panel' });
// THE BOARD'S PANELS (row 2.682, Design note 94's "Panels: See-through, Solid, Fully clear", which Design ties to the
// person's own background setting). boardPanels 'panel' follows this panel's "Panel backgrounds" (the nearest
// data-panel-surface up the page, as the AAC board does, row 2.105); 'solid', 'veil' (see-through) or 'clear' keeps that.
// Argued (Rule 2): FOR following the panel, somebody who made their panels see-through gets a board that matches without
// a second setting. AGAINST: see-through cards over a busy scene are harder to read; 'solid' is one press. No panel round
// it (a page of its own): solid.
// SEE-THROUGH IS 78% (Design's seeThroughOpacity) for a card and 55% of that for a column, as drawn: a look, not a rule.
const BOARD_VEIL = 0.78;
export const BOARD_PANELS = Object.freeze(['panel', 'solid', 'veil', 'clear']);
/** The kinds that get a check, from the setting's words. PURE. */
export const checkKindsOf = (s) => String(s ?? '').split(/[,\s]+/).map((k) => k.trim().toLowerCase()).filter((k) => /^[a-z0-9_-]+$/.test(k));
const STATUS_WORD = { doing: 'Doing', check: 'Waiting for a check' };
const nameWord = (n) => String(n || '').replace(/^./, (c) => c.toUpperCase());
// "I have N minutes" lists this many of what fits, nearest first: enough to choose from, short enough to read at a glance.
// [A display bound, not a rule on lists: the rest still fit, and a longer time shows a different three.]
const FIT_SHOWN = 3;
/** 90 -> '1 hour 30 min', 15 -> '15 min'. PURE. */
export const minWords = (n) => { const h = Math.floor(n / 60), m = n % 60; return [h ? `${h} hour${h === 1 ? '' : 's'}` : '', m ? `${m} min` : ''].filter(Boolean).join(' '); };
// ---------------------------------------------------------------------------------------------------
// SEARCH, SORT AND FILTER, PURE (row 2.679). The rules are sort_filter.js's; these are only the To-do's facets and orders.
// ---------------------------------------------------------------------------------------------------
const NAME_RE = /^[A-Za-z0-9_-]+$/;
const prioRank = (t) => { const i = PRIORITY_ORDER.indexOf(t.priority || 'normal'); return i < 0 ? PRIORITY_ORDER.indexOf('normal') : i; };
const doneLast = (a, b) => (a.done === b.done ? 0 : a.done ? 1 : -1);
const byDue = (a, b) => ((a.due || '') === (b.due || '') ? 0 : !a.due ? 1 : !b.due ? -1 : a.due < b.due ? -1 : 1);
const byPrio = (a, b) => prioRank(a) - prioRank(b);
// Added: the ➕ day; a task without one is older than any with one, and among those the later line is the newer.
const addedCmp = (a, b) => ((a.created || '') === (b.created || '') ? (a.line ?? 0) - (b.line ?? 0) : (a.created || '') < (b.created || '') ? -1 : 1);
const ownerOf = (t) => String(t.owner || '').toLowerCase();
const byOwner = (a, b) => { const x = ownerOf(a), y = ownerOf(b); return x === y ? 0 : !x ? 1 : !y ? -1 : x.localeCompare(y); };
// DONE ONES STAY LAST IN EVERY ORDER (when they are shown at all): the list is for what is left to do. Ties keep file order.
export const TODO_SORTS = Object.freeze([
  Object.freeze({ id: 'due', label: 'By due date, overdue first', compare: (a, b) => doneLast(a, b) || byDue(a, b) || byPrio(a, b) }),
  Object.freeze({ id: 'priority', label: 'By priority', compare: (a, b) => doneLast(a, b) || byPrio(a, b) || byDue(a, b) }),
  Object.freeze({ id: 'newest', label: 'Newest added first', compare: (a, b) => doneLast(a, b) || addedCmp(b, a) }),
  Object.freeze({ id: 'oldest', label: 'Oldest added first', compare: (a, b) => doneLast(a, b) || addedCmp(a, b) }),
  Object.freeze({ id: 'owner', label: 'By who it is for', compare: (a, b) => doneLast(a, b) || byOwner(a, b) || byDue(a, b) || byPrio(a, b) }),
]);
export const TODO_DONE_OPTIONS = Object.freeze([{ id: 'any', label: 'Done or not' }, { id: 'open', label: 'Not done' }, { id: 'done', label: 'Done' }]);
const DONE_IDS = TODO_DONE_OPTIONS.map((o) => o.id);
const nameOk = (v) => v === 'any' || v === 'none' || NAME_RE.test(String(v || ''));

/** The words a task is found by: its own words, its steps, and the names and dates on it. Its sub-tasks are searched on their own. PURE. */
export function taskWords(t) {
  return [t.text, ...(t.notes || []), t.owner, t.by, t.kind, t.checker, t.tell, t.due].filter(Boolean).join(' ');
}

/**
 * The view a panel starts from, then what somebody picked (validated: a stored value that is no choice is dropped).
 * { sort, done, priority, owner, by, q }. `owner` / `by`: 'any', 'none' (no one named) or a name, lower case. PURE.
 */
export function todoView(cfg = {}, picked = null) {
  const c = { ...TODO_DEFAULTS, ...(cfg || {}) };
  const nm = (v) => { const x = String(v || '').trim().toLowerCase(); return x && NAME_RE.test(x) ? x : 'any'; };
  const base = { sort: TODO_SORTS.some((s) => s.id === c.sort) ? c.sort : 'due', done: c.showDone === false ? 'open' : 'any',
    priority: PRIORITY_ORDER.includes(c.onlyPriority) ? c.onlyPriority : 'any', owner: nm(c.onlyFor), by: nm(c.onlyBy), q: '' };
  const p = picked && typeof picked === 'object' ? picked : {};
  const out = { ...base };
  if (TODO_SORTS.some((s) => s.id === p.sort)) out.sort = p.sort;
  if (DONE_IDS.includes(p.done)) out.done = p.done;
  if (p.priority === 'any' || PRIORITY_ORDER.includes(p.priority)) out.priority = p.priority;
  for (const k of ['owner', 'by']) if (typeof p[k] === 'string' && nameOk(p[k])) out[k] = p[k].toLowerCase();
  if (typeof p.q === 'string') out.q = p.q.slice(0, 200);
  return out;
}

/**
 * The facets, as sort_filter.js takes them, with their options from the list itself: the names on its tasks (every
 * level, sub-tasks too), the priority levels the list offers plus any it holds, and the chosen value even when no task
 * has it now (so the dropdown can show what is chosen). PURE.
 */
export function todoFacets(tasks = [], { levels = TODO_PRIORITY_LEVELS.three, view = {} } = {}) {
  const all = []; const w = (ts) => { for (const t of ts || []) { all.push(t); w(t.children); } }; w(tasks);
  const names = (key) => {
    const got = [...new Set(all.map((t) => String(t[key] || '').toLowerCase()).filter(Boolean))];
    if (view[key] && !['any', 'none'].includes(view[key]) && !got.includes(view[key])) got.push(view[key]);
    return got.sort((a, b) => a.localeCompare(b));
  };
  const word = (n) => n.replace(/^./, (x) => x.toUpperCase());
  const people = (key) => [{ id: 'any', label: 'Anyone' }, ...names(key).map((n) => ({ id: n, label: word(n) })), { id: 'none', label: 'No one named' }];
  const prios = PRIORITY_ORDER.filter((p) => (levels || []).includes(p) || all.some((t) => (t.priority || 'normal') === p) || view.priority === p);
  const PW = { highest: 'Highest', high: 'High', medium: 'Medium', normal: 'Normal', low: 'Low', lowest: 'Lowest' };
  const whose = (key) => (t, v) => (v === 'none' ? !t[key] : String(t[key] || '').toLowerCase() === v);
  return [
    { id: 'owner', label: 'For', any: 'any', options: people('owner'), test: whose('owner') },
    { id: 'by', label: 'Added by', any: 'any', options: people('by'), test: whose('by') },
    { id: 'done', label: 'Done', any: 'any', options: TODO_DONE_OPTIONS, test: (t, v) => (v === 'done' ? !!t.done : !t.done) },
    { id: 'priority', label: 'Priority', any: 'any', options: [{ id: 'any', label: 'Any' }, ...prios.map((p) => ({ id: p, label: PW[p] }))],
      test: (t, v) => (t.priority || 'normal') === v },
  ];
}

/**
 * THE SEARCH AND THE FILTERS OVER A TREE (Mike: "search the words in tasks and sub-tasks"). A task stays when it passes
 * every chosen facet and holds every word typed (sort_filter.js matchesQuery, forgiving as everywhere on the site), and
 * then all of it shows. A task that does not pass itself still shows when one of its sub-tasks does, with only the ones
 * that do, marked `viaChild` (the panel opens its fold, so what was found is in sight). The done filter is also applied
 * to sub-tasks as they are drawn, as "Done tasks" always was. Returns new task objects; the file's are not touched. PURE.
 */
export function narrowTasks(tasks = [], { query = '', facets = [], picked = {} } = {}) {
  const words = queryWords(query);
  const active = facets.filter((f) => !(picked[f.id] === undefined || picked[f.id] === null || picked[f.id] === '' || picked[f.id] === f.any));
  if (!words.length && !active.length) return [...tasks];
  const self = (t) => active.every((f) => { try { return !!f.test(t, picked[f.id]); } catch { return false; } }) && matchesQuery(taskWords(t), words);
  const keep = (t) => {
    if (self(t)) return t;
    const kids = (t.children || []).map(keep).filter(Boolean);
    return kids.length ? { ...t, children: kids, viaChild: true } : null;
  };
  return tasks.map(keep).filter(Boolean);
}

/** The top-level tasks to draw, narrowed and in the view's order. PURE. */
export function todoShown(tasks = [], view = todoView(), { levels } = {}) {
  const facets = todoFacets(tasks, { levels, view });
  const picked = { owner: view.owner, by: view.by, done: view.done, priority: view.priority };
  return sortWith(narrowTasks(tasks, { query: view.q, facets, picked }), view.sort, TODO_SORTS);
}

// *** STEPS SHOWN (row 2.594, Mike 2026-12-13, from a screenshot: every task said "2 more, a step" and he did not find
// the steps). *** `folds` 'open' (the usual): a task's sub-tasks and steps are shown under it, and its fold says "Hide
// the 2 sub-tasks and the step"; folded, it says "Show ...". Argued (Rule 2): FOR open, the steps are what somebody
// opens a task list to read, and a closed fold read as a label, not a button. AGAINST: a long list, and a switch's walk
// with more stops; for that, "Folded away" is one press in the settings. A press on a fold still flips that one.
const SETTINGS = [
  { key: 'list', label: 'Which list', kind: 'text', default: TODO_DEFAULTS.list, level: 'standard', maxLength: 60,
    note: 'The file’s name in the To-do folder of your Nimrod folder, without “.md”. Another name is another list.' },
  { key: 'showDone', label: 'Done tasks', kind: 'toggle', default: TODO_DEFAULTS.showDone, level: 'standard',
    onLabel: 'Shown at the end', offLabel: 'Hidden' },
  { key: 'look', label: 'How it looks', kind: 'choice', default: TODO_DEFAULTS.look, level: 'standard',
    options: [{ value: 'list', label: 'A list' }, { value: 'board', label: 'A board, in columns' }] },
  { key: 'columns', label: 'The board’s columns', kind: 'choice', default: TODO_DEFAULTS.columns, level: 'standard',
    options: [{ value: 'when', label: 'By when: overdue, today, this week, later' }, { value: 'cue', label: 'By need: overdue, important, waiting a while' },
      { value: 'who', label: 'By who does it' }] },
  { key: 'boardPanels', label: 'The board’s cards and columns', kind: 'choice', default: TODO_DEFAULTS.boardPanels, level: 'standard',
    options: [{ value: 'panel', label: 'Follow this panel’s background' }, { value: 'solid', label: 'Solid' },
      { value: 'veil', label: 'See-through' }, { value: 'clear', label: 'Fully clear' }] },
  { key: 'folds', label: 'Sub-tasks and steps', kind: 'choice', default: TODO_DEFAULTS.folds, level: 'standard',
    options: [{ value: 'open', label: 'Shown under their task' }, { value: 'closed', label: 'Folded away, shown with a press' }] },
  // (row 2.679) Where the panel's view starts; what is picked on the panel itself is remembered as "Remember" says.
  { key: 'sort', label: 'Order, to start with', kind: 'choice', default: TODO_DEFAULTS.sort, level: 'standard',
    options: TODO_SORTS.map((x) => ({ value: x.id, label: x.label })) },
  { key: 'onlyFor', label: 'Show only tasks for', kind: 'text', default: TODO_DEFAULTS.onlyFor, level: 'standard', maxLength: 60,
    note: 'A name as the list writes it in #owner/<name>. Empty: anyone’s.' },
  { key: 'onlyBy', label: 'Show only tasks added by', kind: 'text', default: TODO_DEFAULTS.onlyBy, level: 'advanced', maxLength: 60,
    note: 'A name as the list writes it in #by/<name>. Empty: added by anyone.' },
  { key: 'onlyPriority', label: 'Show only one priority', kind: 'choice', default: TODO_DEFAULTS.onlyPriority, level: 'advanced',
    options: [{ value: 'any', label: 'Every priority' }, ...PRIORITY_ORDER.map((x) => ({ value: x, label: x.replace(/^./, (c) => c.toUpperCase()) }))] },
  { key: 'remember', label: 'Remember the order and filters picked on the panel', kind: 'choice', default: TODO_DEFAULTS.remember, level: 'standard',
    options: [{ value: 'person', label: 'For each person, on all their screens' }, { value: 'panel', label: 'On this panel' },
      { value: 'no', label: 'No: start from these settings each time' }] },
  { key: 'keepSearch', label: 'Remember what was searched for', kind: 'toggle', default: TODO_DEFAULTS.keepSearch, level: 'advanced',
    onLabel: 'Yes', offLabel: 'No, the search starts empty' },
  { key: 'stampAdded', label: 'Write the day a task is added', kind: 'toggle', default: TODO_DEFAULTS.stampAdded, level: 'advanced',
    onLabel: 'Yes (➕ and the date, as the Tasks plugin does)', offLabel: 'No' },
  { key: 'priorities', label: 'Priority levels', kind: 'choice', default: TODO_DEFAULTS.priorities, level: 'advanced',
    options: [{ value: 'three', label: 'Three: high, normal, low' }, { value: 'five', label: 'Five' }, { value: 'none', label: 'None' }] },
  { key: 'checkKinds', label: 'Kinds of task that get a check before they are done', kind: 'text', default: TODO_DEFAULTS.checkKinds,
    level: 'advanced', maxLength: 200,
    note: 'Written on a task as #kind/code (or research, data, typo...). A task with #check/<who> on it always gets one. Empty: none by kind.' },
  { key: 'checkEverySec', label: 'Look for changes made elsewhere every', kind: 'number', default: TODO_DEFAULTS.checkEverySec,
    min: 5, max: 600, step: 5, unit: 's', level: 'advanced' },
  { key: 'who', label: 'Runs are recorded as done by', kind: 'text', default: TODO_DEFAULTS.who, level: 'standard', maxLength: 60,
    note: 'For routines (a task with 🔁 in it). Empty: the account this screen is signed in as.' },
  { key: 'recordsFolder', label: 'Keep routine records in', kind: 'text', default: TODO_DEFAULTS.recordsFolder, level: 'advanced',
    maxLength: 60, note: 'A folder inside the To-do folder of your Nimrod folder. One file per routine.' },
  { key: 'lateAfterMin', label: 'A routine is missed when not started after', kind: 'number', default: TODO_DEFAULTS.lateAfterMin,
    min: 5, max: 720, step: 5, unit: 'min', level: 'advanced' },
  { key: 'earlyMin', label: 'A routine shows as due from this long before its time', kind: 'number', default: TODO_DEFAULTS.earlyMin,
    min: 0, max: 720, step: 5, unit: 'min', level: 'advanced' },
  { key: 'lookBackDays', label: 'Count missed routines over the last', kind: 'number', default: TODO_DEFAULTS.lookBackDays,
    min: 0, max: 90, step: 1, unit: 'days', level: 'advanced' },
  { key: 'idleMin', label: 'A run with no press for this long is saved as unfinished', kind: 'number', default: TODO_DEFAULTS.idleMin,
    min: 1, max: 720, step: 1, unit: 'min', level: 'advanced' },
];
const clampNum = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const shortDay = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' }); };
const SLOT_WORD = { done: 'done', partial: 'started, not finished', missed: 'missed', due: 'due', later: 'later' };

const PRIORITY_WORD = { highest: 'Highest', high: 'High', medium: 'Medium', low: 'Low', lowest: 'Lowest' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STYLE = `
.td-root{box-sizing:border-box;height:100%;overflow:auto;padding:12px 14px;color:var(--text);font:inherit}
.td-root h3{margin:0 0 6px;font-size:1.1rem}
.td-say{color:var(--text-muted);margin:0 0 8px}
.td-add{display:flex;gap:8px;margin:0 0 10px}
.td-add input{flex:1;min-width:0;min-height:44px;padding:6px 10px;border-radius:10px;border:1px solid var(--border);
  background:var(--surface);color:var(--text);font:inherit}
.td-list,.td-sub{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.td-root{container-type:inline-size}
.td-board{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(220px,1fr);gap:12px;overflow-x:auto;padding:0 0 8px}
.td-col{min-width:0;background:var(--see-box,var(--surface));border:1px solid var(--border);border-radius:14px;padding:10px}
.td-col h4{margin:0 0 8px;display:flex;gap:8px;align-items:center;font-size:1rem}
.td-n{font-size:.85em;font-weight:800;background:var(--surface-alt);border:1px solid var(--border);border-radius:999px;padding:0 8px}
.td-ics{display:flex;gap:4px;flex:none;margin-left:auto}
.td-ics svg{width:1.6em;height:1.6em;display:block}
@container (max-width:560px){.td-board{grid-auto-flow:row;grid-auto-columns:auto;overflow:visible}}
.td-board[data-td-surface="veil"] .td-col{background:color-mix(in srgb,var(--surface) ${Math.round(BOARD_VEIL * 55)}%,transparent)}
.td-board[data-td-surface="veil"] .td-col .td-btn{background:color-mix(in srgb,var(--surface-alt) ${Math.round(BOARD_VEIL * 100)}%,transparent);backdrop-filter:blur(8px)}
.td-board[data-td-surface="clear"] .td-col{background:transparent}
.td-board[data-td-surface="clear"] .td-col .td-btn{background:transparent}
.td-sub{margin:6px 0 0 1.4em}
.td-task{display:flex;gap:10px;align-items:flex-start;width:100%}
.td-task[aria-pressed="true"] .td-words{text-decoration:line-through;color:var(--text-muted)}
.td-box{flex:none;font-size:1.2em;line-height:1.1}
.td-meta{display:block;color:var(--text-muted);font-size:.9em}
.td-meta .is-late,.td-say .is-late{color:var(--danger, var(--text));font-weight:700}
.td-root summary{list-style:none;cursor:pointer;min-height:44px;display:flex;align-items:center;padding:4px 8px;
  border-radius:10px;color:var(--text-muted)}
.td-root summary::-webkit-details-marker{display:none}
.td-root summary{color:var(--link, var(--text));text-decoration:underline;text-underline-offset:3px}
.td-root details[open]>summary .td-show,.td-root details:not([open])>summary .td-hide{display:none}
.td-note{margin:4px 0 0 1.4em;color:var(--text)}
.td-check{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 0 1.4em}
.td-check input{flex:1;min-width:8em;min-height:44px;padding:6px 10px;border-radius:10px;border:1px solid var(--border);
  background:var(--surface);color:var(--text);font:inherit}
.td-root .is-scan,.td-root :focus-visible{outline:3px solid var(--scan-ring, var(--highlight));outline-offset:2px}
.td-routine{display:flex;flex-direction:column;gap:4px;padding:8px 10px;border:1px solid var(--border);border-radius:10px}
.td-routine .td-words{font-weight:700}
.td-slots{display:flex;flex-wrap:wrap;gap:4px 10px;color:var(--text-muted);font-size:.9em}
.td-slots .is-missed{color:var(--danger, var(--text));font-weight:700}
.td-run{display:flex;flex-direction:column;gap:10px}
.td-step{font-size:1.4rem;line-height:1.3;margin:0}
.td-run-btns{display:flex;flex-wrap:wrap;gap:8px}
.td-run-btns .td-btn{min-width:7em;text-align:center}
.td-trysteps{margin:0;padding-left:1.4em;display:flex;flex-direction:column;gap:4px}
.td-link{color:var(--link, var(--text));overflow-wrap:anywhere}
.td-tools{margin:0 0 10px}
.td-tools[hidden]{display:none}  /* .sf-tools sets display:flex, which would beat the hidden attribute */
.td-tools .sf-select{min-height:44px}
.td-tools .sf-more{flex-basis:100%}
.td-narrowed{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}
`;

// "3 days late", from the due day and today (local days, so a clock change does not make it 2.96). PURE.
function lateWords(due, now = new Date()) {
  const [y, m, d] = String(due).split('-').map(Number);
  const n = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(y, m - 1, d)) / 86400000);
  return n === 1 ? '1 day late' : `${n} days late`;
}

function today(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

registerModule(
  { type: TODO_TYPE, title: 'To-do', core: 'new', dependsOn: 'local', importance: 'optional',
    // (row 2.594) The other names somebody searches for it by (sort_filter.js: the hosts add these to its words).
    alsoKnownAs: ['todo', 'tasks', 'task list', 'checklist', 'list', 'reminders', 'chores'],
    description: 'A to-do list kept as a file in your Nimrod folder, the same file Obsidian opens. Due dates, priorities, '
      + 'and sub-lists that open with a press.',
    settings: SETTINGS },
  (ctx) => {
    const { mount, state } = ctx;
    const store = ctx.folderStore || undefined;          // a suite hands in a fake folder store
    let root = null, walk = null, timer = null, dead = false;
    let cfg = { ...TODO_DEFAULTS };
    let lastText = null, lastState = null, where = '', lastLines = [];
    // The folds somebody flipped from the usual (by task id or line): opened when folded away, closed when shown.
    const flipped = new Set();
    const foldsOpen = () => cfg.folds !== 'closed';
    const isOpen = (key) => foldsOpen() !== flipped.has(key);
    // "Show the 2 sub-tasks and the 3 steps" / "Hide ..." (the CSS shows the one that fits the fold's state).
    const foldWords = (subs, steps) => {
      const parts = [subs ? (subs === 1 ? 'the sub-task' : `the ${subs} sub-tasks`) : '', steps ? (steps === 1 ? 'the step' : `the ${steps} steps`) : ''].filter(Boolean);
      const what = parts.join(' and ');
      return `<span class="td-show">Show ${what}</span><span class="td-hide">Hide ${what}</span>`;
    };
    const offs = [];
    const now = () => (typeof ctx.now === 'function' ? ctx.now() : new Date());

    // Routines: each one's record, read with the list ({ text, runs } by record file name); the run being walked, if any.
    const records = new Map();
    let recordsKey = '';
    let run = null, idleTimer = null, said = '', unsaved = null;
    // (note JZ 4 c) the minutes somebody said they have; 0: not asked. Kept on this panel only, never saved.
    let fitMin = 0;
    // (row 2.803) TRY NEXT: the tasks with #kind/try, one at a time (try_next.js). null: the list is showing.
    let trying = null;         // { skipped: Set of task keys, said: what the last press did, bad: it was not saved }
    let boardNow = false;      // true only while the board is being drawn: its cards carry the cue pictures
    // (row 2.679) SEARCH, SORT AND FILTER. `query` lives as long as the panel (kept past it only with "Remember what was
    // searched for"); `memPicked` is what was picked here, for a screen with nowhere to keep it; `view` is what is drawn.
    let query = '', memPicked = null, view = todoView(TODO_DEFAULTS), moreOpen = false, toolsSig = '', qAdopted = false;
    let pRow = null, pRowPid = '';
    // (row 2.681) Each task's sub-tasks, counted from the FILE's tree (not the searched or filtered one): by task key.
    let progress = new Map();
    const instanceId = String(ctx.instanceId || 'todo').replace(/[^A-Za-z0-9_-]/g, '');
    const who = () => {
      const set = String(cfg.who || '').trim();
      if (set) return set;
      const u = ctx.userName || ctx.user;
      return typeof u === 'string' ? u : '';
    };
    const statusOpts = () => ({ lateAfterMin: clampNum(cfg.lateAfterMin, 5, 720, 60), earlyMin: clampNum(cfg.earlyMin, 0, 720, 60),
      lookBackDays: clampNum(cfg.lookBackDays, 0, 90, 7) });

    const listName = () => String(cfg.list || TODO_DEFAULT_LIST);
    const canPickFolder = () => (typeof ctx.canPickFolder === 'boolean' ? ctx.canPickFolder
      : typeof mount.ownerDocument?.defaultView?.showDirectoryPicker === 'function');
    const levels = () => TODO_PRIORITY_LEVELS[cfg.priorities] || TODO_PRIORITY_LEVELS.three;

    // ---- where the picked view is kept (row 2.679) ----
    const listKey = () => listName().trim().toLowerCase();
    // (row 2.682) What the board's cards sit on: its own setting, or the panel's background.
    function boardSurface() {
      if (['solid', 'veil', 'clear'].includes(cfg.boardPanels)) return cfg.boardPanels;
      const p = mount.closest?.('[data-panel-surface]')?.dataset.panelSurface;
      return p === 'veil' || p === 'clear' ? p : 'solid';
    }
    let surfaceWatch = null;
    const pidNow = () => { try { const p = typeof ctx.personId === 'function' ? ctx.personId() : ctx.personId; return typeof p === 'string' ? p : ''; } catch { return ''; } };
    // The person's own row (`makePersonState`, the shape every per-person record here uses), opened once per person.
    // None (signed out, a local backend, a person not resolved yet): the panel remembers for its own life only.
    function personRow() {
      const pid = pidNow();
      if (!pid || typeof ctx.makePersonState !== 'function') return null;
      if (pRowPid === pid) return pRow;
      try { pRow?.destroy?.(); } catch { /* gone */ }
      pRowPid = pid; pRow = null;
      let h = null;
      try { h = ctx.makePersonState(pid, TODO_VIEW_KEY) || null; } catch { h = null; }
      if (!h) return null;
      pRow = h;
      Promise.resolve().then(() => h.load?.()).catch(() => {}).then(() => { if (!dead && pRow === h) { adoptSaved(); paintNow(); } });
      try { const off = h.subscribe?.(() => { if (!dead && pRow === h) { adoptSaved(); paintNow(); } }); if (typeof off === 'function') offs.push(off); } catch { /* none */ }
      return h;
    }
    function stored() {
      if (cfg.remember === 'no') return { has: false };
      if (cfg.remember === 'panel') { const v = cfg.view && typeof cfg.view === 'object' ? cfg.view[listKey()] : undefined; return { has: v !== undefined, v }; }
      const h = personRow();
      if (!h) return { has: false };
      let d = {};
      try { d = h.get?.() || {}; } catch { d = {}; }
      return { has: Object.prototype.hasOwnProperty.call(d, listKey()), v: d[listKey()] };
    }
    function adoptSaved() {
      const st = stored();
      const picked = st.has ? st.v : memPicked;
      if (cfg.keepSearch && !qAdopted && st.has && typeof st.v?.q === 'string') {
        qAdopted = true; query = st.v.q;
        const box = root?.querySelector('[data-td-q]'); if (box && box.value !== query) box.value = query;
      }
      view = { ...todoView(cfg, picked), q: query };
    }
    function keep(picked) {
      memPicked = picked;
      if (cfg.remember === 'no') return;
      if (cfg.remember === 'panel') {
        try { ctx.state?.set?.({ view: { ...((ctx.state?.get?.() || {}).view || {}), [listKey()]: picked } }); } catch (err) { console.error('todo: save view', err); }
        return;
      }
      const h = personRow();
      try { h?.set?.({ [listKey()]: picked }); } catch (err) { console.error('todo: save view', err); }
    }
    const pickedNow = () => ({ sort: view.sort, done: view.done, priority: view.priority, owner: view.owner, by: view.by, ...(cfg.keepSearch ? { q: query } : {}) });
    const paintNow = () => { if (root && !run && lastState) paint({ state: lastState, text: lastText }); };

    function routineHTML(t, r) {
      const key = t.id || `L${t.line}`;
      const runs = records.get(recordFileName(r.title))?.runs || [];
      const st = routineStatus(r, runs, now(), statusOpts());
      const slots = st.today.map((s) => `<span class="${s.state === 'missed' ? 'is-missed' : ''}" data-td-slot="${esc(s.state)}">${s.time ? esc(shownTime(s.time)) : 'Today'}: ${esc(SLOT_WORD[s.state])}${s.run ? ` ${esc(shownTime(s.run.start))}` : ''}</span>`);
      const earlier = st.missed.filter((s) => s.day !== dayOf(now()));
      if (earlier.length) {
        const list = earlier.slice(-3).map((s) => `${shortDay(s.day)}${s.time ? ` ${shownTime(s.time)}` : ''}`).join(', ');
        slots.push(`<span class="is-missed" data-td-missed="${earlier.length}">Missed ${earlier.length === 1 ? 'once' : `${earlier.length} times`} in the last ${statusOpts().lookBackDays} days${earlier.length > 3 ? ', latest' : ''}: ${esc(list)}</span>`);
      }
      if (!r.rule.tracked) slots.push(`<span>Not tracked here${r.rule.why ? `: ${esc(r.rule.why)}` : ''}</span>`);
      const steps = r.steps.length ? `<details data-td-fold="${esc(key)}"${isOpen(key) ? ' open' : ''}>
          <summary data-walk-stop>${foldWords(0, r.steps.length)}</summary>
          ${r.intro.map((n) => `<p class="td-note">${esc(n)}</p>`).join('')}
          <ol class="td-sub">${r.steps.map((s) => `<li>${esc(s.text)}${s.notes.map((n) => `<p class="td-note">${esc(n)}</p>`).join('')}</li>`).join('')}</ol>
        </details>` : '';
      return `<li data-td-task="${esc(key)}" data-td-routine>
        <div class="td-routine">
          <span class="td-words">${esc(r.title)}</span>
          <span class="td-meta">${esc(describe(r))}</span>
          ${slots.length ? `<span class="td-slots">${slots.join('')}</span>` : ''}
          <button type="button" class="n-btn is-soft is-left td-btn" data-td-run="${esc(key)}">Start${r.steps.length ? '' : ' and record it'}</button>
          ${steps}
        </div></li>`;
    }

    function runHTML() {
      const n = run.steps.length;
      const s = run.steps[run.at];
      const intro = run.at === 0 && run.intro.length ? run.intro.map((x) => `<p class="td-note">${esc(x)}</p>`).join('') : '';
      return `<div class="td-run" data-td-runview>
        <h3>${esc(run.title)}</h3>
        <p class="td-say" data-td-say="run">${n ? `Step ${run.at + 1} of ${n}` : 'No steps written'} · started ${esc(shownTime(run.start))}${run.forTime ? ` for ${esc(shownTime(run.forTime))}` : ''}</p>
        ${intro}
        ${s ? `<p class="td-step" data-td-steptext>${esc(s.text)}</p>${s.notes.map((x) => `<p class="td-note">${esc(x)}</p>`).join('')}` : ''}
        <div class="td-run-btns">
          ${s ? `<button type="button" class="n-btn is-soft is-left td-btn" data-td-step="done">Done</button>
          <button type="button" class="n-btn is-soft is-left td-btn" data-td-step="skip">Skip</button>
          <button type="button" class="n-btn is-soft is-left td-btn" data-td-step="stop">Stop for now</button>`
    : '<button type="button" class="n-btn is-soft is-left td-btn" data-td-step="finish">Record it as done</button>'}
        </div></div>`;
    }

    function taskHTML(t) {
      const r = parseRoutine(t, lastLines);
      if (r) return routineHTML(t, r);
      const key = t.id || `L${t.line}`;
      const late = !t.done && t.due && t.due < today(now());
      // (row 2.681) "3 of 5 done", from the whole task (a search or filter may be showing only some of its sub-tasks), and
      // a ticked task with sub-tasks still open says so: ticking the task does not tick them, and a list that looked done
      // with work left inside it is the thing this line is for.
      const prog = progress.get(key) || subtaskProgress(t);
      const tickedOpen = t.done && prog.open > 0;
      const meta = [
        tickedOpen ? `<span class="is-late" data-td-tickedopen="${prog.open}">Ticked, but ${prog.open === 1 ? 'a sub-task is' : `${prog.open} sub-tasks are`} not done</span>` : '',
        prog.total ? `<span data-td-progress="${prog.done}/${prog.total}">${prog.done} of ${prog.total} done</span>` : '',
        // On the board an overdue card says how late, as Design drew it ("3 days late"); the list keeps its date.
        t.due ? `<span class="${late ? 'is-late' : ''}">${late && boardNow ? lateWords(t.due, now()) : `${late ? 'Overdue: ' : 'Due '}${esc(t.due)}`}</span>` : '',
        t.priority && t.priority !== 'normal' && levels().length > 1 ? esc(PRIORITY_WORD[t.priority] || '') : '',
        // A task with steps says so in its own line (row 2.594).
        t.notes.length ? (t.notes.length === 1 ? 'one step' : `${t.notes.length} steps`) : '',
        // (note JX 1) who does it, how far it is, who checks it.
        t.owner ? `For ${esc(nameWord(t.owner))}` : '',
        // (note JZ 4 c) how long it takes; a guess says so.
        Number.isFinite(t.estimate) ? `About ${esc(minWords(t.estimate))}${t.estimateGuess ? ' (a guess)' : ''}` : '',
        !t.done && STATUS_WORD[t.status] ? `<span data-td-status="${esc(t.status)}">${STATUS_WORD[t.status]}${t.status === 'check' && t.checker ? ` by ${esc(nameWord(t.checker))}` : ''}</span>` : '',
        t.checker && !(t.status === 'check' && !t.done) ? `Checked by ${esc(nameWord(t.checker))}` : '',
        // (row 2.743) who hears about it when it is done: only when the task names them. Whoever added it is the default.
        t.tell ? `Tell ${esc(nameWord(t.tell))} when done` : '',
      ].filter(Boolean).join(' · ');
      // Waiting for a check: the checker's two answers, beside the task (the box itself still unticks nothing here).
      const checkRow = !t.done && t.status === 'check' ? `<div class="td-check" data-td-checkrow="${esc(key)}">
          <button type="button" class="n-btn is-soft is-left td-btn" data-td-checked="${esc(key)}">Checked: it is done</button>
          <input type="text" maxlength="300" data-td-why="${esc(key)}" aria-label="What to fix" placeholder="What to fix">
          <button type="button" class="n-btn is-soft is-left td-btn" data-td-sendback="${esc(key)}">Send back</button></div>` : '';
      // The done filter reaches sub-tasks too (as "Done tasks" always did); a task shown for a sub-task that matched has its
      // fold open, so what was found is in sight.
      const kids = t.children.filter((c) => view.done !== 'open' || !c.done);
      const more = kids.length + t.notes.length;
      const inner = more ? `<details data-td-fold="${esc(key)}"${t.viaChild ? ' data-td-via' : ''}${t.viaChild || isOpen(key) ? ' open' : ''}>
          <summary data-walk-stop>${foldWords(kids.length, t.notes.length)}</summary>
          ${t.notes.map((n) => `<p class="td-note">${esc(n)}</p>`).join('')}
          ${kids.length ? `<ul class="td-sub">${kids.map(taskHTML).join('')}</ul>` : ''}
        </details>` : '';
      // (Design note 94) on the board, the same small pot, notes and pile as the office, with their words as a title.
      const cues = boardNow ? cuesFor(cueTask(t), { today: now() }) : [];
      const ics = cues.length ? `<span class="td-ics" data-td-cues="${cues.map((c) => c.kind).join(' ')}">${cues.map((c) => `<span title="${esc(cueLabel(cueTask(t), c))}">${cueIcon(c.kind)}</span>`).join('')}</span>` : '';
      return `<li data-td-task="${esc(key)}">
        <button type="button" class="n-btn is-soft is-left td-btn td-task" data-td-tick="${esc(key)}" aria-pressed="${t.done}">
          <span class="td-box" aria-hidden="true">${t.done ? '☑' : '☐'}</span>
          <span><span class="td-words">${esc(t.text)}</span>${meta ? `<span class="td-meta">${meta}</span>` : ''}</span>${ics}
        </button>${checkRow}${inner}</li>`;
    }

    // On a screen nothing opens a page over the dashboard (page_links.js): there the address stays words.
    const linked = (words) => linkParts(words).map((p) => (!p.href ? esc(p.text) : ctx.isScreen ? esc(p.href)
      : `<a class="td-link" href="${esc(p.href)}" target="_blank" rel="noopener">${esc(p.href.replace(/^https?:\/\//, ''))}</a>`)).join('');

    function tryHTML(tasks) {
      const all = tryQueue(tasks, { now: now() });
      const left = all.filter((t) => !trying.skipped.has(taskKey(t)));
      const back = '<button type="button" class="n-btn is-soft is-left td-btn" data-td-try="back">Back to the list</button>';
      const said = trying.said ? `<p class="td-say${trying.bad ? ' is-late' : ''}" data-td-trysaid role="status">${esc(trying.said)}</p>` : '';
      const t = left[0];
      if (!t) {
        return `<div class="td-run" data-td-tryview="none">${said}<p class="td-step">${all.length ? 'Those are all the others.' : 'Nothing left to try.'}</p>
          <div class="td-run-btns">${all.length ? `<button type="button" class="n-btn is-soft is-left td-btn" data-td-try="again">Go through the ${all.length} skipped</button>` : ''}${back}</div></div>`;
      }
      const key = taskKey(t);
      const steps = [];
      const w = (ts, depth) => { for (const c of ts) { if (!c.done) steps.push(`<li${depth ? ` style="margin-left:${depth * 1.2}em"` : ''}>${linked(c.text)}</li>`); w(c.children, depth + 1); } };
      w(t.children, 0);
      return `<div class="td-run" data-td-tryview="${esc(key)}">${said}
        <p class="td-say">${left.length === 1 ? 'The last one' : `${left.length} to try`}${triedBefore(t) ? ' · Changed since you last tried it' : ''}</p>
        <p class="td-step" data-td-trytext>${linked(t.text)}</p>
        ${steps.length ? `<ol class="td-trysteps">${steps.join('')}</ol>` : ''}
        ${t.notes.map((n) => `<p class="td-note">${linked(n)}</p>`).join('')}
        <div class="td-check" style="margin-left:0"><input type="text" maxlength="300" data-td-why="${esc(key)}" aria-label="What went wrong, if it doesn’t work" placeholder="What went wrong, if it doesn’t work"></div>
        <div class="td-run-btns">
          <button type="button" class="n-btn is-soft is-left td-btn" data-td-try="works">Works</button>
          <button type="button" class="n-btn is-soft is-left td-btn" data-td-try="broken">Doesn’t work</button>
          <button type="button" class="n-btn is-soft is-left td-btn" data-td-try="skip">Skip for now</button>
          ${back}</div></div>`;
    }

    async function tryPress(what) {
      if (what === 'start') { trying = { skipped: new Set(), said: '', bad: false }; paintNow(); return; }
      if (!trying) return;
      if (what === 'back') { trying = null; paintNow(); return; }
      if (what === 'again') { trying = { skipped: new Set(), said: '', bad: false }; paintNow(); return; }
      const key = root.querySelector('[data-td-tryview]')?.dataset.tdTryview;
      const t = tryQueue(parseTodo(lastText || '').tasks, { now: now() }).find((x) => taskKey(x) === key);
      if (!t || trying.busy) return;
      if (what === 'skip') { trying.skipped.add(key); trying.said = ''; paintNow(); return; }
      const why = root.querySelector('[data-td-why]')?.value || '';
      const mine = trying;
      mine.busy = true;                          // a second press while the file is written would answer twice
      let r = null;
      try { r = await changeList(listName(), (text) => (what === 'works' ? markWorks(text, t, { now: now() }) : markBroken(text, t, why, { now: now() })), { store }); } catch { r = null; }
      mine.busy = false;
      mine.bad = !r?.ok || r.state === 'unchanged';
      mine.said = mine.bad ? 'That could not be saved. Try again.' : what === 'works' ? 'Saved: it works.' : 'Saved: it doesn’t work. It will come back here when it has been changed.';
      await refresh({ force: true });
    }

    // THE TOOLS: the shared search box, "Order" and "Filters…" (sort_filter.js's controls and look). Drawn again only when
    // what they offer changed, so a dropdown somebody is in is not pulled out from under them; the search box is never
    // drawn again at all, so typing is never interrupted.
    function paintTools(doc) {
      const tools = root.querySelector('[data-td-tools]');
      if (!tools) return;
      tools.hidden = !doc || !doc.tasks.length;
      if (tools.hidden) return;
      const facets = todoFacets(doc.tasks, { levels: levels(), view });
      const on = facets.filter((f) => view[f.id] !== f.any).length;
      const sig = JSON.stringify([facets.map((f) => f.options.map((o) => [o.id, o.label])), view.sort, view.owner, view.by, view.done, view.priority, moreOpen, on]);
      if (sig === toolsSig) return;
      toolsSig = sig;
      tools.querySelector('[data-td-toolrow]').innerHTML = selectHTML({ attr: 'data-td-sort', label: 'Order', options: TODO_SORTS, value: view.sort })
        + filtersButtonHTML({ attr: 'data-td-morebtn', open: moreOpen, label: on ? `Filters… (${on} on)` : 'Filters…' });
      const more = tools.querySelector('[data-td-more]');
      more.innerHTML = facets.map((f) => labelledSelectHTML({ text: f.label, attr: `data-td-facet="${esc(f.id)}"`, options: f.options, value: view[f.id] })).join('');
      more.hidden = !moreOpen;
    }

    function paint(read) {
      if (!root) return;
      const headEl = root.querySelector('[data-td-head]');
      const toolsEl = root.querySelector('[data-td-tools]');
      const bodyEl = root.querySelector('[data-td-body]');
      if (run) {
        headEl.hidden = true; toolsEl.hidden = true;
        bodyEl.innerHTML = runHTML();
        return;
      }
      headEl.hidden = false;
      headEl.textContent = listName();
      const addRow = `<form class="td-add" data-td-add><input type="text" name="words" maxlength="300"
          aria-label="A new task" placeholder="A new task"><button type="submit" class="n-btn is-soft is-left td-btn">Add</button></form>`;
      let body = '';
      let doc = null;
      const note = unsaved ? `<p class="td-say is-late" data-td-say="unsaved">The run of ${esc(unsaved.title)} could not be saved.
          <button type="button" class="n-btn is-soft is-left td-btn" data-td-retry>Try saving it again</button></p>`
        : said ? `<p class="td-say" data-td-say="saved">${esc(said)}</p>` : '';
      if (read.state === 'none' && !canPickFolder()) {
        // Phones (Android and iPhone browsers) cannot open a folder at all: saying "choose one" there would send somebody
        // looking for a setting that cannot work (found at phone width, 2026-12-10; note IS).
        body = `<p class="td-say" data-td-say="no-folders">This list is a file in your Nimrod folder, and this browser
          cannot open folders (phone browsers cannot). Open it on a computer for now.</p>`;
      } else if (read.state === 'none') {
        body = `<p class="td-say" data-td-say="none">This list is a file in your Nimrod folder, and this browser has none
          chosen yet. Each browser needs that once.</p>
          <button type="button" class="n-btn is-soft is-left td-btn" data-td-choose>Choose the folder</button>`;
      } else if (read.state === 'ask') {
        body = `<p class="td-say" data-td-say="ask">The browser wants your Nimrod folder allowed again.</p>
          <button type="button" class="n-btn is-soft is-left td-btn" data-td-allow>Allow the folder again</button>`;
      } else if (read.state === 'too-big' || read.state === 'error') {
        body = `<p class="td-say" data-td-say="${esc(read.state)}">The list ${esc(listFileName(listName()))} could not be read${read.state === 'too-big' ? ': it is over a megabyte' : ''}.</p>`;
      } else {
        doc = parseTodo(read.text);
        lastLines = doc.lines;
        progress = new Map();
        { const w = (ts) => { for (const x of ts) { progress.set(x.id || `L${x.line}`, subtaskProgress(x)); w(x.children); } }; w(doc.tasks); }
        // (row 2.681) The count is of TOP-LEVEL tasks (a sub-task is a step of its task, shown as "3 of 5" on it), plus the
        // ticked ones that still have sub-tasks open, so those are not lost from the count.
        const tickedOpen = doc.tasks.filter((t) => t.done && subtaskProgress(t).open > 0).length;
        // (row 2.679) The view's search, filters and order; with nothing chosen, the order the list always had.
        const shown = todoShown(doc.tasks, view, { levels: levels() });
        const base = todoView(cfg);
        const narrowed = !!queryWords(view.q).length || ['owner', 'by', 'done', 'priority'].some((k) => view[k] !== base[k]);
        const narrowRow = narrowed && doc.tasks.length ? `<p class="td-say td-narrowed" data-td-narrowed="${shown.length}">${shown.length
          ? `Showing ${shown.length} of ${doc.tasks.length}` : 'Nothing matches'}${queryWords(view.q).length ? ` for “${esc(view.q.trim())}”` : ''}
          <button type="button" class="n-btn is-soft is-left td-btn" data-td-clear>Back to the usual</button></p>` : '';
        const left = doc.tasks.filter((t) => !t.done).length;
        // (note JZ 4 c) "I have 30 minutes": shown when any task has an estimate; the answer lists what fits.
        const all = []; const walkA = (ts) => { for (const x of ts) { all.push(x); walkA(x.children); } }; walkA(doc.tasks);
        const timed = all.some((t) => Number.isFinite(t.estimate));
        const fits = fitMin ? fitsIn(all, fitMin) : [];
        const fitRow = timed ? `<form class="td-add" data-td-fit><label class="td-say" style="margin:0;align-self:center" for="td-fit-${esc(instanceId)}">I have</label>
            <input type="number" min="1" max="1440" step="1" id="td-fit-${esc(instanceId)}" name="min" value="${fitMin || ''}" aria-label="Minutes I have" style="max-width:6em">
            <button type="submit" class="n-btn is-soft is-left td-btn">minutes: what fits?</button></form>
          ${fitMin ? `<p class="td-say" data-td-fits="${fits.length}">${fits.length ? `Fits in ${fitMin} minutes: ${fits.slice(0, FIT_SHOWN).map((t) => `${esc(t.text)} (about ${esc(minWords(t.estimate))}${t.estimateGuess ? ', a guess' : ''})`).join('; ')}`
            : `Nothing with an estimate fits in ${fitMin} minutes.`}</p>` : ''}` : '';
        boardNow = cfg.look === 'board';
        const tasksHTML = boardNow
          ? `<div class="td-board" data-td-board="${esc(BOARD_COLUMNS.includes(cfg.columns) ? cfg.columns : 'when')}" data-td-surface="${esc(boardSurface())}">${boardColumns(shown, { by: cfg.columns, today: now() }).map((c) => `<section class="td-col" data-td-col="${esc(c.key)}" aria-label="${esc(c.label)}">
              <h4>${esc(c.label)} <span class="td-n">${c.tasks.length}</span></h4>
              <ul class="td-list">${c.tasks.map((x) => taskHTML(x)).join('') || '<li class="td-say">Nothing here</li>'}</ul></section>`).join('')}</div>`
          : `<ul class="td-list">${shown.map((x) => taskHTML(x)).join('')}</ul>`;
        boardNow = false;
        const toTry = tryQueue(doc.tasks, { now: now() }).length;
        const tryRow = toTry ? `<p class="td-say"><button type="button" class="n-btn is-soft is-left td-btn" data-td-try="start">Try next (${toTry})</button></p>` : '';
        body = trying ? tryHTML(doc.tasks) : `${addRow}${fitRow}${note}${tryRow}<p class="td-say" data-td-say="ok"><span data-td-count="${left}">${left ? `${left} to do` : 'Nothing to do'}</span>${tickedOpen
          ? ` · <span class="is-late" data-td-count-ticked="${tickedOpen}">${tickedOpen === 1 ? 'one ticked task has' : `${tickedOpen} ticked tasks have`} sub-tasks left</span>` : ''}${where ? ` · ${esc(where)}/${esc(listFileName(listName()))}` : ''}</p>
          ${narrowRow}${tasksHTML}`;
      }
      // Keep what somebody was typing across a redraw.
      const typing = root.querySelector('[data-td-add] input')?.value || '';
      const whys = [...root.querySelectorAll('[data-td-why]')].filter((x) => x.value).map((x) => [x.dataset.tdWhy, x.value]);
      const focused = root.ownerDocument.activeElement?.dataset?.tdWhy;
      paintTools(trying ? null : doc);
      bodyEl.innerHTML = body;
      const box = root.querySelector('[data-td-add] input');
      if (box && typing) box.value = typing;
      for (const [k, v] of whys) { const x = root.querySelector(`[data-td-why="${CSS.escape(k)}"]`); if (x) x.value = v; }
      if (focused) root.querySelector(`[data-td-why="${CSS.escape(focused)}"]`)?.focus();
    }

    async function refresh({ force = false } = {}) {
      if (dead) return;
      let read;
      try { read = await readList(listName(), { store }); } catch { read = { state: 'error', text: '' }; }
      if (dead) return;
      where = read.where || '';
      // Each routine's record, so today's state and the missed runs show. Read every time: a run recorded on another
      // device (or a minute passing a slot's time) changes what this panel says without the list changing.
      const key = await readRecords(read);
      if (dead) return;
      if (!force && read.state === lastState && read.text === lastText && key === recordsKey) return;
      lastState = read.state; lastText = read.text; recordsKey = key;
      if (run && !force) return;                   // a run's view is drawn by its own presses only
      adoptSaved();                                // the screen's person may have been found since the last read
      paint(read);
      tellDue(read);
    }

    // (row 2.880) How many are due, for anything on the screen that answers to it: counts, never words (todo_due.js).
    function tellDue(read = lastState === 'ok' ? { state: 'ok', text: lastText } : null) {
      if (read?.state === 'ok') publishDue(ctx.bus, parseTodo(read.text).tasks, today(now()));
    }

    async function readRecords(read) {
      if (read.state !== 'ok') { records.clear(); return ''; }
      const doc = parseTodo(read.text);
      const all = []; const w = (ts) => { for (const x of ts) { all.push(x); w(x.children); } }; w(doc.tasks);
      const routines = all.map((t) => parseRoutine(t, doc.lines)).filter(Boolean);
      const names = [...new Set(routines.map((r) => recordFileName(r.title)))];
      for (const k of [...records.keys()]) if (!names.includes(k)) records.delete(k);
      for (const name of names) {
        let got;
        try { got = await readRecord(cfg.recordsFolder, name, { store }); } catch { got = { state: 'error', text: '' }; }
        const prev = records.get(name);
        if (!prev || prev.text !== got.text) records.set(name, { text: got.text, runs: parseRecords(got.text) });
      }
      // The slots' states are part of the key: a slot turning from "due" to "missed" is worth drawing; a minute passing
      // with nothing changing is not (a redraw would lose a switch's place).
      const states = routines.map((r) => routineStatus(r, records.get(recordFileName(r.title))?.runs || [], now(), statusOpts())
        .slots.map((s) => s.state[0]).join('')).join('/');
      return `${dayOf(now())}|${states}|${names.map((n) => `${n}:${records.get(n)?.text}`).join('|')}`;
    }

    // ---- a run ----
    function startRun(task) {
      const r = parseRoutine(task, lastLines);
      if (!r) return;
      const t = now();
      const runs = records.get(recordFileName(r.title))?.runs || [];
      const slot = slotForRun(r, runs, t);
      run = { title: r.title, day: dayOf(t), start: timeOf(t), forTime: slot.time, extra: slot.extra, who: who(), intro: r.intro,
        steps: r.steps.map((s) => ({ text: s.text, notes: s.notes, state: 'todo', time: null })), at: 0 };
      said = ''; unsaved = null;
      touch();
      paint({ state: 'ok', text: lastText });
    }

    function touch() {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { if (run) endRun('unfinished'); }, clampNum(cfg.idleMin, 1, 720, 30) * 60000);
    }

    function stepPress(what) {
      if (!run) return;
      const s = run.steps[run.at];
      if (what === 'stop') { endRun('stopped'); return; }
      if (what === 'finish' || !s) { endRun('finished'); return; }
      s.state = what === 'skip' ? 'skipped' : 'done';
      s.time = timeOf(now());
      run.at += 1;
      if (run.at >= run.steps.length) { endRun('finished'); return; }
      touch();
      paint({ state: 'ok', text: lastText });
    }

    async function endRun(outcome) {
      if (!run) return;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = null;
      const done = { ...run, outcome, at: Math.min(run.at, Math.max(0, run.steps.length - 1)) };
      run = null;
      await saveRun(done);
    }

    async function saveRun(done) {
      let r;
      try { r = await changeRecord(cfg.recordsFolder, recordFileName(done.title), (text) => ({ text: appendRun(text, done.title, done) }), { store }); } catch { r = { ok: false }; }
      if (dead) return;
      if (r?.ok) {
        unsaved = null;
        const words = done.outcome === 'finished' ? 'recorded' : done.outcome === 'stopped' ? 'recorded as stopped' : 'recorded as left unfinished';
        said = `${done.title}: ${words} at ${shownTime(timeOf(now()))}.`;
      } else {
        unsaved = done;          // kept here, and a press tries again; the panel is the list meanwhile
        said = '';
      }
      await refresh({ force: true });
    }

    async function change(op) {
      const r = await changeList(listName(), op, { store });
      await refresh({ force: true });
      return r;
    }

    function schedule() {
      if (timer) clearInterval(timer);
      const s = Math.min(600, Math.max(5, Number(cfg.checkEverySec) || TODO_DEFAULTS.checkEverySec));
      timer = setInterval(() => { refresh(); }, s * 1000);
    }

    const onClick = (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t || !root?.contains(t)) return;
      if (t.closest('[data-td-morebtn]')) {
        moreOpen = !moreOpen;
        toolsSig = '';
        paintTools(parseTodo(lastText || ''));
        return;
      }
      if (t.closest('[data-td-clear]')) {
        query = '';
        const box = root.querySelector('[data-td-q]'); if (box) box.value = '';
        memPicked = null;
        keep(null);
        adoptSaved();
        paintNow();
        return;
      }
      const tr = t.closest('[data-td-try]');
      if (tr) { tryPress(tr.dataset.tdTry); return; }
      const step = t.closest('[data-td-step]');
      if (step) { stepPress(step.dataset.tdStep); return; }
      const start = t.closest('[data-td-run]');
      if (start) {
        const doc = parseTodo(lastText || '');
        const all = []; const w = (ts) => { for (const x of ts) { all.push(x); w(x.children); } }; w(doc.tasks);
        const task = all.find((x) => (x.id || `L${x.line}`) === start.dataset.tdRun);
        if (task) startRun(task);
        return;
      }
      if (t.closest('[data-td-retry]') && unsaved) { const u = unsaved; unsaved = null; saveRun(u); return; }
      const tick = t.closest('[data-td-tick]');
      if (tick) {
        const key = tick.dataset.tdTick;
        const doc = parseTodo(lastText || '');
        const all = []; const walkT = (ts) => { for (const x of ts) { all.push(x); walkT(x.children); } }; walkT(doc.tasks);
        const task = all.find((x) => (x.id || `L${x.line}`) === key);
        if (!task) return;
        // By its id; a task with none yet, by its line in the file as it is NOW (it is given an id by this change).
        // A task that gets a check goes to "waiting for a check" instead of done (todo_md.js tickPatch).
        const patch = tickPatch(task, checkKindsOf(cfg.checkKinds));
        change((text) => updateTask(text, task.id || allAt(text, task.line), patch, { now: now() }));
        return;
      }
      const ans = t.closest('[data-td-checked],[data-td-sendback]');
      if (ans) {
        const key = ans.dataset.tdChecked || ans.dataset.tdSendback;
        const doc = parseTodo(lastText || '');
        const all = []; const walkT = (ts) => { for (const x of ts) { all.push(x); walkT(x.children); } }; walkT(doc.tasks);
        const task = all.find((x) => (x.id || `L${x.line}`) === key);
        if (!task) return;
        const why = String(root.querySelector(`[data-td-why="${CSS.escape(key)}"]`)?.value || '').trim();
        const patch = ans.dataset.tdChecked ? { done: true }
          : { status: 'todo', note: `Sent back by the check, ${today(now())}${why ? `: ${why}` : ''}` };
        change((text) => updateTask(text, task.id || allAt(text, task.line), patch, { now: now() }));
        return;
      }
      if (t.closest('[data-td-choose]')) { choose({ store: store || null }).then((ok) => { if (ok) refresh({ force: true }); }); }
      if (t.closest('[data-td-allow]')) { allow({ store }).then(() => refresh({ force: true })); }
    };
    // A task with no id is found again by its line, in the text as it is now (it gets an id when it is changed).
    const allAt = (text, line) => { const d = parseTodo(text); const out = []; const w = (ts) => { for (const x of ts) { out.push(x); w(x.children); } }; w(d.tasks); return out.find((x) => x.line === line) || null; };
    // (row 2.679) The search box, "Order" and the filters.
    const onInput = (e) => {
      const q = e.target instanceof Element ? e.target.closest('[data-td-q]') : null;
      if (!q) return;
      query = String(q.value || '').slice(0, 200);
      view = { ...view, q: query };
      if (cfg.keepSearch) keep(pickedNow());
      paintNow();
    };
    const onChange = (e) => {
      const el = e.target instanceof Element ? e.target : null;
      if (!el) return;
      const sort = el.closest('[data-td-sort]');
      const facet = el.closest('[data-td-facet]');
      if (!sort && !facet) return;
      if (sort) view = { ...view, sort: el.value };
      else view = { ...view, [facet.dataset.tdFacet]: el.value };
      view = { ...todoView(cfg, pickedNow()), q: query };
      keep(pickedNow());
      paintNow();
    };
    const onToggle = (e) => {
      const d = e.target instanceof Element ? e.target.closest('[data-td-fold]') : null;
      if (!d) return;
      if (d.hasAttribute('data-td-via')) return;   // held open by a search or filter, not somebody's own flip
      // `toggle` only fires on a real change; closest() keeps a sub-task's fold from flipping its parent's.
      if (e.target !== d) return;
      if (d.open === foldsOpen()) flipped.delete(d.dataset.tdFold); else flipped.add(d.dataset.tdFold);
    };
    const onSubmit = (e) => {
      const fit = e.target instanceof Element ? e.target.closest('[data-td-fit]') : null;
      if (fit) {
        e.preventDefault();
        const n = Math.round(Number(fit.querySelector('input')?.value));
        fitMin = Number.isFinite(n) && n > 0 ? Math.min(1440, n) : 0;
        if (lastState === 'ok' && !run) paint({ state: 'ok', text: lastText, where });
        return;
      }
      const f = e.target instanceof Element ? e.target.closest('[data-td-add]') : null;
      if (!f) return;
      e.preventDefault();
      const input = f.querySelector('input');
      const words = String(input?.value || '').trim();
      if (!words) return;
      if (input) input.value = '';
      change((text) => addTask(text, { text: words, created: cfg.stampAdded !== false ? today(now()) : null }));
    };

    function applyCfg(s) {
      const next = { ...TODO_DEFAULTS, ...(s || {}) };
      const listChanged = next.list !== cfg.list;
      const everyChanged = next.checkEverySec !== cfg.checkEverySec;
      const viewChanged = ['showDone', 'priorities', 'recordsFolder', 'lateAfterMin', 'earlyMin', 'lookBackDays', 'folds', 'look', 'columns', 'checkKinds',
        'sort', 'onlyFor', 'onlyBy', 'onlyPriority', 'remember', 'keepSearch', 'view', 'boardPanels']
        .some((k) => next[k] !== cfg[k]);
      if (next.folds !== cfg.folds) flipped.clear();   // a new usual: every fold follows it again
      cfg = next;
      adoptSaved();
      toolsSig = '';
      if (everyChanged) schedule();
      if (listChanged) { trying = null; lastText = null; lastState = null; refresh({ force: true }); }
      else if (viewChanged) refresh({ force: true });
    }

    return {
      async init() {
        const doc = mount.ownerDocument;
        root = doc.createElement('div');
        root.className = 'td-root';
        // The heading, the tools (the search box is drawn once, never again: see paintTools) and the list.
        root.innerHTML = `<h3 data-td-head></h3><div class="sf-tools td-tools" data-td-tools hidden>
            ${searchBoxHTML({ attr: 'data-td-q data-walk-skip', label: 'Search the tasks and their sub-tasks', placeholder: 'Search' })}
            <span class="sf-tools" data-td-toolrow></span><div class="sf-more" data-td-more hidden></div></div><div data-td-body></div>`;
        ensureSortFilterCss(doc);
        const style = doc.createElement('style');
        style.textContent = STYLE;
        mount.append(style, root);
        root.addEventListener('click', onClick);
        root.addEventListener('input', onInput);
        root.addEventListener('change', onChange);
        root.addEventListener('toggle', onToggle, true);
        root.addEventListener('submit', onSubmit);
        walk = createControlWalk(root);
        offs.push(bindWalk(ctx.bus, TODO_TYPE, walk));
        offs.push(ctx.bus.subscribe(TODO_DUE_ASK, () => tellDue()));
        try { cfg = { ...TODO_DEFAULTS, ...(state?.get?.() || {}) }; } catch { cfg = { ...TODO_DEFAULTS }; }
        adoptSaved();
        try { const off = state?.subscribe?.((s) => applyCfg(s)); if (typeof off === 'function') offs.push(off); } catch { /* no state */ }
        schedule();
        // (row 2.682) The panel's background changed (its menu, the screen's): the board follows without a redraw.
        if (typeof MutationObserver !== 'undefined') {
          surfaceWatch = new MutationObserver(() => { const b = root?.querySelector('.td-board'); if (b) b.dataset.tdSurface = boardSurface(); });
          surfaceWatch.observe(doc.documentElement, { attributes: true, subtree: true, attributeFilter: ['data-panel-surface'] });
        }
        await refresh({ force: true });
      },
      onResize() {},
      onHide() {},
      destroy() {
        // A run open when the panel goes away is not lost: saved as left unfinished (the write finishes on its own).
        if (run) { const done = { ...run, outcome: 'unfinished', at: Math.min(run.at, Math.max(0, run.steps.length - 1)) }; run = null;
          changeRecord(cfg.recordsFolder, recordFileName(done.title), (text) => ({ text: appendRun(text, done.title, done) }), { store }).catch(() => {}); }
        dead = true;
        if (timer) clearInterval(timer);
        timer = null;
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = null;
        for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
        walk?.destroy(); walk = null;
        root?.removeEventListener('click', onClick);
        root?.removeEventListener('input', onInput);
        root?.removeEventListener('change', onChange);
        try { pRow?.destroy?.(); } catch { /* gone */ }
        pRow = null;
        surfaceWatch?.disconnect(); surfaceWatch = null;
        root?.removeEventListener('toggle', onToggle, true);
        root?.removeEventListener('submit', onSubmit);
        mount.innerHTML = '';
        root = null;
      },
      __probe: () => ({
        state: lastState, text: lastText,
        tasks: root ? [...root.querySelectorAll('[data-td-tick]')].map((b) => ({ key: b.dataset.tdTick, done: b.getAttribute('aria-pressed') === 'true', words: b.querySelector('.td-words')?.textContent || '' })) : [],
        say: root?.querySelector('[data-td-say]')?.dataset.tdSay || null,
        view: { ...view },
        run: run ? { title: run.title, at: run.at, n: run.steps.length, forTime: run.forTime } : null,
        records: Object.fromEntries([...records].map(([k, v]) => [k, v.text])),
        refresh: () => refresh({ force: true }),
        walk,
      }),
    };
  },
);
