// setup_steps.js: WHAT A MODULE NEEDS SET UP, AS A TO-DO LIST (row 2.912, beta). Mike, 2026-12-30: "it could be like the to-do
// list ... okay, here's what you got to set up ... lay out the thing as a to-do list so you can see before you start diving in,
// you know how many steps it's going to be ... a button on it to like add this to my regular to-do list."
//
// CHECKED FIRST (register, module catalog, repo): modules/todo.js and todo_md.js are the to-do list, and this uses their task
// lines (todo_row.js) and their format. modules/voice_model.js walks its own six steps one at a time; connections.js lists what
// the site can talk to; ask_in_place.js and my_place.js ask one question. None of them shows somebody the steps before they start.
//
// A MODULE SAYS ITS STEPS AS DATA, on its manifest: `setup: [{ id, text, where, how }]`. So a page can list every module's setup
// without opening any of them. What a step needs beyond words (a form, a list to tick) the module draws, in `body`.
//
// WHETHER A STEP IS DONE is asked of the thing itself where that can be done (`check`), and is then never ticked by hand. A step
// nothing can see from here (Home Assistant running somewhere in the house) is the person's own tick, and it is kept with THEM
// (createSetupMarks), not with the device: they say it once, and their other screens know.
//
// NOTHING WAITS ON ANYBODY. The list is what the panel shows until the module has what it needs; the rest of the screen goes on.
// It never looks by itself while somebody is typing: a step is checked when the list opens and after a press.

import { taskRowHTML, TASK_ROW_CSS } from './todo_row.js';
import { drawTaskLine, parseTodo, addTask, allTasks } from './todo_md.js';
import { changeList, readList, TODO_DEFAULT_LIST } from './todo_folder.js';

export const SETUP_ROW = 'setup';       // the person's own row: { <module type>: { <step id>: true } }

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The steps with what is known of each: [{ ...step, done, seen }]. `seen`: the thing itself answered, so no tick by hand. PURE. */
export function stepsNow(steps, { checked = {}, marks = {} } = {}) {
  return (steps || []).map((s) => {
    const c = checked[s.id];
    const seen = c === true || c === false;
    return { ...s, seen, done: seen ? c : marks[s.id] === true };
  });
}

/** "5 steps. 2 are done." PURE. */
export function countWords(now) {
  const n = now.length, done = now.filter((s) => s.done).length;
  const all = n === 1 ? '1 step' : `${n} steps`;
  return done === 0 ? `${all}.` : done === n ? `${all}, all done.` : `${all}. ${done} ${done === 1 ? 'is' : 'are'} done.`;
}

/** What the task is called on the regular list. PURE. */
export const taskTitle = (title) => `Set up ${title}`;

/**
 * The regular list's text with this setup on it: one task, with the steps still to do as its sub-tasks. PURE.
 * Returns { text, id, already }: `already` when an unfinished one is there, and then nothing is changed.
 */
export function addSetupTask(fileText, title, now) {
  const words = taskTitle(title);
  const there = allTasks(parseTodo(fileText)).find((t) => !t.done && t.text === words);
  if (there) return { text: fileText, id: there.id, already: true };
  const top = addTask(fileText, { text: words });
  if (!top) return null;
  let text = top.text;
  for (const s of now.filter((x) => !x.done)) text = addTask(text, { text: s.text }, { under: top.id })?.text ?? text;
  return { text, id: top.id, already: false };
}

/** The steps written in the to-do list's own format, for somebody to copy. PURE. */
export const stepsText = (now) => now.map((s) => drawTaskLine({ text: s.text, done: s.done, indent: '', bullet: '-' })).join('\n');

/**
 * The ticks somebody made themselves, for one module. On the person's row when the screen has a person; otherwise on the panel
 * (`state`), so a screen signed in to nobody still remembers. { get(), set(id, on), subscribe(fn), destroy() }.
 */
export function createSetupMarks(ctx, type) {
  const pid = () => { try { const p = typeof ctx.personId === 'function' ? ctx.personId() : ctx.personId; return typeof p === 'string' ? p : ''; } catch { return ''; } };
  const heard = new Set();
  const tell = () => heard.forEach((fn) => { try { fn(); } catch (err) { console.error('setup_steps', err); } });
  let row = null, rowPid = '', offRow = null, dead = false;
  function person() {
    const p = pid();
    if (!p || typeof ctx.makePersonState !== 'function') return null;
    if (p === rowPid) return row;
    letGo();
    rowPid = p;
    try { row = ctx.makePersonState(p, SETUP_ROW) || null; } catch { row = null; }
    if (row) {
      const mine = row;
      const off = mine.subscribe?.(() => { if (!dead && row === mine) tell(); });
      offRow = typeof off === 'function' ? off : null;
      Promise.resolve(mine.load?.()).catch(() => {}).then(() => { if (!dead && row === mine) tell(); });
    }
    return row;
  }
  function letGo() {
    try { offRow?.(); } catch { /* gone */ }
    try { row?.destroy?.(); } catch { /* gone */ }
    row = null; offRow = null; rowPid = '';
  }
  const mineOf = (d) => (d && typeof d === 'object' && !Array.isArray(d) ? d : {});
  const get = () => { const r = person(); return mineOf(r ? r.get?.()?.[type] : ctx.state?.get?.()?.setupMarks); };
  return {
    get,
    set(id, on) {
      const next = { ...get(), [id]: !!on };
      const r = person();
      if (r) r.set?.({ [type]: next }); else ctx.state?.set?.({ setupMarks: next });
      tell();
    },
    subscribe(fn) { heard.add(fn); return () => heard.delete(fn); },
    destroy() { dead = true; heard.clear(); letGo(); },
  };
}

const CSS = `${TASK_ROW_CSS}
.sus-root{display:grid;gap:10px;align-content:start;color:var(--text)}
.sus-root h3,.sus-root p{margin:0}
.sus-count{font-size:1.1rem;font-weight:700}
.sus-soft{color:var(--text-muted)}
.sus-btns{display:flex;flex-wrap:wrap;gap:8px}
.sus-open{display:grid;gap:10px;margin:6px 0 4px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--see-box,var(--surface))}
.sus-open label{display:grid;gap:4px}
.sus-open input{min-height:44px;box-sizing:border-box;width:100%;padding:6px 10px;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text);font:inherit}
.sus-open code{overflow-wrap:anywhere;user-select:all}
/* Held at the bottom edge: under a long list, an answer to a press would be out of sight. */
.sus-said{position:sticky;bottom:0;padding:8px 10px;border-radius:10px;border:1px solid var(--border);background:var(--surface)}
.sus-said:empty{display:none}`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById('setup-steps-css')) return;
  const s = doc.createElement('style');
  s.id = 'setup-steps-css';
  s.textContent = CSS;
  (doc.head || doc.documentElement).append(s);
}

/**
 * The list, in `host`.
 *   title    the module's name
 *   steps    its manifest's `setup`
 *   check    async () => { id: true | false }   what the thing itself says; an id left out is the person's own tick
 *   marks    createSetupMarks(...)
 *   body     { id: (el, { again, say }) => void }   what a step needs besides its words; `again()` checks everything afresh
 *   onDone   every step is done (told each time the list is checked and finds so)
 *   extra    [{ label, press }]   buttons of the module's own, after these
 *   todo     seams for a suite: { read, change, setUp, canPick }
 * Returns { check, destroy, __probe }.
 */
export function mountSetupSteps(host, { title, steps, check = async () => ({}), marks, body = {}, onDone = null, extra = [], todo = {} } = {}) {
  const doc = host.ownerDocument;
  ensureStyle(doc);
  const read = todo.read || readList, change = todo.change || changeList;
  const setUp = todo.setUp || (async () => (await import('./user_folders.js')).setUpRoot());
  const canPick = todo.canPick || (() => typeof doc.defaultView?.showDirectoryPicker === 'function');
  let checked = {}, looked = false, open = '', said = '', dead = false, busy = false, asking = 0;
  const root = doc.createElement('div');
  root.className = 'sus-root';
  root.dataset.setupSteps = '';
  root.innerHTML = `<h3>Setting up ${esc(title)}</h3><p class="sus-count" data-sus-count></p>
    <ol class="td-list" data-sus-list></ol>
    <div class="sus-btns"><button type="button" class="n-btn is-strong is-go" data-sus-go></button>
      <button type="button" class="n-btn is-soft" data-sus-todo>Add this to my to-do list</button>
      ${extra.map((x, i) => `<button type="button" class="n-btn is-soft" data-sus-extra="${i}">${esc(x.label)}</button>`).join('')}</div>
    <p class="sus-said" data-sus-said role="status"></p>`;
  host.append(root);
  const $ = (s) => root.querySelector(s);
  const list = $('[data-sus-list]');
  // Each step's line is made once and changed in place, so a box somebody is typing in is never drawn again under them.
  const rows = new Map((steps || []).map((s, i) => {
    const li = doc.createElement('li');
    li.dataset.susStep = s.id;
    const line = doc.createElement('div');
    li.append(line);
    list.append(li);
    return [s.id, { li, line, n: i + 1, box: null, sig: '' }];
  }));
  const now = () => stepsNow(steps, { checked, marks: marks?.get?.() || {} });
  const nextOf = (all) => all.find((s) => !s.done) || null;

  function say(words) { said = String(words || ''); if (!dead) $('[data-sus-said]').textContent = said; }
  function openBox(r, s) {
    const box = doc.createElement('div');
    box.className = 'sus-open';
    box.innerHTML = (s.how || []).map((p) => `<p>${esc(p)}</p>`).join('');
    r.li.append(box);
    r.box = box;
    body[s.id]?.(box, { again: look, say });
    const mine = doc.createElement('div');
    mine.className = 'sus-btns';
    mine.innerHTML = `<button type="button" class="n-btn is-soft" data-sus-mark="${esc(s.id)}"></button>`;
    box.append(mine);
  }
  function draw() {
    if (dead) return;
    const all = now(), next = nextOf(all);
    $('[data-sus-count]').textContent = looked ? countWords(all) : `${countWords(stepsNow(steps))} Checking which are done…`;
    for (const s of all) {
      const r = rows.get(s.id);
      const isOpen = open === s.id;
      const sig = `${s.done}|${isOpen}`;
      if (sig !== r.sig) {
        const lit = r.line.contains(doc.activeElement);
        r.sig = sig;
        r.line.innerHTML = taskRowHTML({ text: `${r.n}. ${s.text}`, done: s.done, meta: esc(s.where || ''), attrs: `data-sus-open="${esc(s.id)}" aria-expanded="${isOpen}"` });
        if (lit) r.line.firstElementChild.focus({ preventScroll: true });
      }
      if (isOpen && !r.box) openBox(r, s);
      if (!isOpen && r.box) { r.box.remove(); r.box = null; }
      const m = r.box?.querySelector('[data-sus-mark]');
      if (m) { m.hidden = s.seen; m.textContent = s.done ? 'This isn’t done yet' : 'I’ve done this'; }
    }
    const go = $('[data-sus-go]');
    go.hidden = !next || open === next.id;
    if (next) go.textContent = all.some((s) => s.done) ? `Carry on with step ${rows.get(next.id).n}` : 'Start with step 1';
    $('[data-sus-todo]').hidden = !next;
  }
  /** Ask the thing itself again. The step that was open and is now done closes, and the next one opens. */
  async function look() {
    const turn = ++asking;
    let got = {};
    try { got = await check() || {}; } catch (err) { console.error('setup_steps: check', err); }
    if (dead || turn !== asking) return;
    checked = got; looked = true;
    onward();
  }
  function onward() {
    const all = now();
    if (open && all.find((s) => s.id === open)?.done) open = nextOf(all)?.id || '';
    draw();
    if (looked && all.length && all.every((s) => s.done)) onDone?.();
  }
  async function toList() {
    if (busy) return;
    busy = true;
    try {
      let state = (await read(TODO_DEFAULT_LIST))?.state;
      if ((state === 'none' && canPick()) || state === 'ask') {
        // From this press: choose the Nimrod folder, or let the browser back in to it. The list is a file there.
        try { await setUp(); } catch { say('No folder was chosen, so nothing was added.'); return; }
        state = (await read(TODO_DEFAULT_LIST))?.state;
      }
      if (state === 'none') { say('Your to-do list is a file in your Nimrod folder, and this browser cannot open folders. The steps will stay here.'); return; }
      const r = await change(TODO_DEFAULT_LIST, (text) => addSetupTask(text, title, now()));
      say(!r?.ok ? 'That could not be added just now. The steps will stay here.'
        : r.result?.already ? `“${taskTitle(title)}” is already on your to-do list.`
          : `Added to your to-do list: “${taskTitle(title)}”, with the steps that are left.`);
    } catch { say('That could not be added just now. The steps will stay here.'); } finally { busy = false; }
  }
  function onClick(e) {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (!b || !root.contains(b)) return;
    const d = b.dataset;
    if (d.susOpen) { open = open === d.susOpen ? '' : d.susOpen; draw(); }
    else if ('susGo' in d) { const n = nextOf(now()); if (n) { open = n.id; draw(); rows.get(n.id).li.scrollIntoView?.({ block: 'nearest' }); } }
    else if ('susTodo' in d) toList();
    else if (d.susExtra) extra[Number(d.susExtra)]?.press?.();
    else if (d.susMark) { const s = now().find((x) => x.id === d.susMark); if (s && !s.seen) { marks?.set?.(s.id, !s.done); onward(); } }
  }
  root.addEventListener('click', onClick);
  const off = marks?.subscribe?.(() => draw());
  draw();
  const first = look();
  return {
    check: look,
    destroy() { dead = true; off?.(); root.removeEventListener('click', onClick); root.remove(); },
    __probe: () => ({ open, said, looked, steps: now().map((s) => [s.id, s.done]), first }),
  };
}
