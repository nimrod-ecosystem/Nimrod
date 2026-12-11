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
// It READS THE FILE AGAIN every so often (a setting), so a tick made in Obsidian shows here, and draws again only when
// the file's text changed, so a switch's place is not lost to a read that brought nothing new.
// NOTHING HERE WAITS ON ANYBODY: no folder, a folder the browser wants allowed again, or a file it cannot read is a line
// on the panel saying so (and a button where a press fixes it); the rest of the screen carries on.

import { registerModule } from '../module.js';
import { createControlWalk, bindWalk, walkVerbs } from '../control_walk.js';
import { parseTodo, sortForShowing, addTask, updateTask, TODO_PRIORITY_LEVELS } from '../todo_md.js';
import { readList, changeList, allow, TODO_DEFAULT_LIST, listFileName } from '../todo_folder.js';

export const TODO_TYPE = 'todo';
export const TODO_VERB_TOPICS = walkVerbs(TODO_TYPE);

// Each number argued (Rule 1), each a setting:
//   checkEverySec 30: a tick made in Obsidian shows here within half a minute, and reading one small file twice a minute
//                     is nothing. 5 at the least (no faster than a person would notice), 600 at the most.
export const TODO_DEFAULTS = Object.freeze({ list: TODO_DEFAULT_LIST, showDone: true, priorities: 'three', checkEverySec: 30 });
const SETTINGS = [
  { key: 'list', label: 'Which list', kind: 'text', default: TODO_DEFAULTS.list, level: 'standard', maxLength: 60,
    note: 'The file’s name in the To-do folder of your Nimrod folder, without “.md”. Another name is another list.' },
  { key: 'showDone', label: 'Done tasks', kind: 'toggle', default: TODO_DEFAULTS.showDone, level: 'standard',
    onLabel: 'Shown at the end', offLabel: 'Hidden' },
  { key: 'priorities', label: 'Priority levels', kind: 'choice', default: TODO_DEFAULTS.priorities, level: 'advanced',
    options: [{ value: 'three', label: 'Three: high, normal, low' }, { value: 'five', label: 'Five' }, { value: 'none', label: 'None' }] },
  { key: 'checkEverySec', label: 'Look for changes made elsewhere every', kind: 'number', default: TODO_DEFAULTS.checkEverySec,
    min: 5, max: 600, step: 5, unit: 's', level: 'advanced' },
];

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
.td-sub{margin:6px 0 0 1.4em}
.td-btn{min-height:44px;padding:8px 12px;border-radius:10px;border:1px solid var(--border);background:var(--surface-alt);
  color:var(--text);font:inherit;cursor:pointer;text-align:left}
.td-task{display:flex;gap:10px;align-items:flex-start;width:100%}
.td-task[aria-pressed="true"] .td-words{text-decoration:line-through;color:var(--text-muted)}
.td-box{flex:none;font-size:1.2em;line-height:1.1}
.td-meta{display:block;color:var(--text-muted);font-size:.9em}
.td-meta .is-late{color:var(--danger, var(--text));font-weight:700}
.td-root summary{list-style:none;cursor:pointer;min-height:44px;display:flex;align-items:center;padding:4px 8px;
  border-radius:10px;color:var(--text-muted)}
.td-root summary::-webkit-details-marker{display:none}
.td-note{margin:4px 0 0 1.4em;color:var(--text)}
.td-root .is-scan,.td-root :focus-visible{outline:3px solid var(--scan-ring, var(--highlight));outline-offset:2px}
`;

function today(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

registerModule(
  { type: TODO_TYPE, title: 'To-do', core: 'new', dependsOn: 'local', importance: 'optional',
    description: 'A to-do list kept as a file in your Nimrod folder, the same file Obsidian opens. Due dates, priorities, '
      + 'and sub-lists that open with a press.',
    settings: SETTINGS },
  (ctx) => {
    const { mount, state } = ctx;
    const store = ctx.folderStore || undefined;          // a suite hands in a fake folder store
    let root = null, walk = null, timer = null, dead = false;
    let cfg = { ...TODO_DEFAULTS };
    let lastText = null, lastState = null, where = '';
    const open = new Set();                               // the folds somebody opened (by task id or line)
    const offs = [];
    const now = () => (typeof ctx.now === 'function' ? ctx.now() : new Date());

    const listName = () => String(cfg.list || TODO_DEFAULT_LIST);
    const canPickFolder = () => (typeof ctx.canPickFolder === 'boolean' ? ctx.canPickFolder
      : typeof mount.ownerDocument?.defaultView?.showDirectoryPicker === 'function');
    const levels = () => TODO_PRIORITY_LEVELS[cfg.priorities] || TODO_PRIORITY_LEVELS.three;

    function taskHTML(t) {
      const key = t.id || `L${t.line}`;
      const late = !t.done && t.due && t.due < today(now());
      const meta = [
        t.due ? `<span class="${late ? 'is-late' : ''}">${late ? 'Overdue: ' : 'Due '}${esc(t.due)}</span>` : '',
        t.priority && t.priority !== 'normal' && levels().length > 1 ? esc(PRIORITY_WORD[t.priority] || '') : '',
      ].filter(Boolean).join(' · ');
      const kids = t.children.filter((c) => cfg.showDone || !c.done);
      const more = kids.length + t.notes.length;
      const inner = more ? `<details data-td-fold="${esc(key)}"${open.has(key) ? ' open' : ''}>
          <summary data-walk-stop>${kids.length ? `${kids.length} more` : ''}${kids.length && t.notes.length ? ', ' : ''}${t.notes.length ? `${t.notes.length === 1 ? 'a step' : `${t.notes.length} steps`}` : ''}</summary>
          ${t.notes.map((n) => `<p class="td-note">${esc(n)}</p>`).join('')}
          ${kids.length ? `<ul class="td-sub">${kids.map(taskHTML).join('')}</ul>` : ''}
        </details>` : '';
      return `<li data-td-task="${esc(key)}">
        <button type="button" class="td-btn td-task" data-td-tick="${esc(key)}" aria-pressed="${t.done}">
          <span class="td-box" aria-hidden="true">${t.done ? '☑' : '☐'}</span>
          <span><span class="td-words">${esc(t.text)}</span>${meta ? `<span class="td-meta">${meta}</span>` : ''}</span>
        </button>${inner}</li>`;
    }

    function paint(read) {
      if (!root) return;
      const head = `<h3>${esc(listName())}</h3>`;
      const addRow = `<form class="td-add" data-td-add><input type="text" name="words" maxlength="300"
          aria-label="A new task" placeholder="A new task"><button type="submit" class="td-btn">Add</button></form>`;
      let body = '';
      if (read.state === 'none' && !canPickFolder()) {
        // Phones (Android and iPhone browsers) cannot open a folder at all: saying "choose one" there would send somebody
        // looking for a setting that cannot work (found at phone width, 2026-12-10; note IS).
        body = `<p class="td-say" data-td-say="no-folders">This list is a file in your Nimrod folder, and this browser
          cannot open folders (phone browsers cannot). Open it on a computer for now.</p>`;
      } else if (read.state === 'none') {
        body = `<p class="td-say" data-td-say="none">This list is a file in your Nimrod folder, and this device has none
          chosen yet. Choose one in the settings menu: This screen, “Your own folders”.</p>`;
      } else if (read.state === 'ask') {
        body = `<p class="td-say" data-td-say="ask">The browser wants your Nimrod folder allowed again.</p>
          <button type="button" class="td-btn" data-td-allow>Allow the folder again</button>`;
      } else if (read.state === 'too-big' || read.state === 'error') {
        body = `<p class="td-say" data-td-say="${esc(read.state)}">The list ${esc(listFileName(listName()))} could not be read${read.state === 'too-big' ? ': it is over a megabyte' : ''}.</p>`;
      } else {
        const doc = parseTodo(read.text);
        const shown = sortForShowing(doc.tasks.filter((t) => cfg.showDone || !t.done), { now: now() });
        const left = doc.tasks.filter((t) => !t.done).length;
        body = `${addRow}<p class="td-say" data-td-say="ok">${left ? `${left} to do` : 'Nothing to do'}${where ? ` · ${esc(where)}/${esc(listFileName(listName()))}` : ''}</p>
          <ul class="td-list">${shown.map(taskHTML).join('')}</ul>`;
      }
      // Keep what somebody was typing across a redraw.
      const typing = root.querySelector('[data-td-add] input')?.value || '';
      root.innerHTML = head + body;
      const box = root.querySelector('[data-td-add] input');
      if (box && typing) box.value = typing;
    }

    async function refresh({ force = false } = {}) {
      if (dead) return;
      let read;
      try { read = await readList(listName(), { store }); } catch { read = { state: 'error', text: '' }; }
      if (dead) return;
      where = read.where || '';
      if (!force && read.state === lastState && read.text === lastText) return;
      lastState = read.state; lastText = read.text;
      paint(read);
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
      const tick = t.closest('[data-td-tick]');
      if (tick) {
        const key = tick.dataset.tdTick;
        const doc = parseTodo(lastText || '');
        const all = []; const walkT = (ts) => { for (const x of ts) { all.push(x); walkT(x.children); } }; walkT(doc.tasks);
        const task = all.find((x) => (x.id || `L${x.line}`) === key);
        if (!task) return;
        // By its id; a task with none yet, by its line in the file as it is NOW (it is given an id by this change).
        change((text) => updateTask(text, task.id || allAt(text, task.line), { done: !task.done }, { now: now() }));
        return;
      }
      if (t.closest('[data-td-allow]')) { allow({ store }).then(() => refresh({ force: true })); }
    };
    // A task with no id is found again by its line, in the text as it is now (it gets an id when it is changed).
    const allAt = (text, line) => { const d = parseTodo(text); const out = []; const w = (ts) => { for (const x of ts) { out.push(x); w(x.children); } }; w(d.tasks); return out.find((x) => x.line === line) || null; };
    const onToggle = (e) => {
      const d = e.target instanceof Element ? e.target.closest('[data-td-fold]') : null;
      if (!d) return;
      if (d.open) open.add(d.dataset.tdFold); else open.delete(d.dataset.tdFold);
    };
    const onSubmit = (e) => {
      const f = e.target instanceof Element ? e.target.closest('[data-td-add]') : null;
      if (!f) return;
      e.preventDefault();
      const input = f.querySelector('input');
      const words = String(input?.value || '').trim();
      if (!words) return;
      if (input) input.value = '';
      change((text) => addTask(text, { text: words }));
    };

    function applyCfg(s) {
      const next = { ...TODO_DEFAULTS, ...(s || {}) };
      const listChanged = next.list !== cfg.list;
      const everyChanged = next.checkEverySec !== cfg.checkEverySec;
      const viewChanged = next.showDone !== cfg.showDone || next.priorities !== cfg.priorities;
      cfg = next;
      if (everyChanged) schedule();
      if (listChanged) { lastText = null; lastState = null; refresh({ force: true }); }
      else if (viewChanged) refresh({ force: true });
    }

    return {
      async init() {
        const doc = mount.ownerDocument;
        root = doc.createElement('div');
        root.className = 'td-root';
        const style = doc.createElement('style');
        style.textContent = STYLE;
        mount.append(style, root);
        root.addEventListener('click', onClick);
        root.addEventListener('toggle', onToggle, true);
        root.addEventListener('submit', onSubmit);
        walk = createControlWalk(root);
        offs.push(bindWalk(ctx.bus, TODO_TYPE, walk));
        try { cfg = { ...TODO_DEFAULTS, ...(state?.get?.() || {}) }; } catch { cfg = { ...TODO_DEFAULTS }; }
        try { const off = state?.subscribe?.((s) => applyCfg(s)); if (typeof off === 'function') offs.push(off); } catch { /* no state */ }
        schedule();
        await refresh({ force: true });
      },
      onResize() {},
      onHide() {},
      destroy() {
        dead = true;
        if (timer) clearInterval(timer);
        timer = null;
        for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
        walk?.destroy(); walk = null;
        root?.removeEventListener('click', onClick);
        root?.removeEventListener('toggle', onToggle, true);
        root?.removeEventListener('submit', onSubmit);
        mount.innerHTML = '';
        root = null;
      },
      __probe: () => ({
        state: lastState, text: lastText,
        tasks: root ? [...root.querySelectorAll('[data-td-tick]')].map((b) => ({ key: b.dataset.tdTick, done: b.getAttribute('aria-pressed') === 'true', words: b.querySelector('.td-words')?.textContent || '' })) : [],
        say: root?.querySelector('[data-td-say]')?.dataset.tdSay || null,
        refresh: () => refresh({ force: true }),
        walk,
      }),
    };
  },
);
