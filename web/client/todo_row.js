// todo_row.js: ONE TASK'S LINE, AS THE TO-DO LIST DRAWS IT (row 2.912, beta). Taken out of modules/todo.js, whole, so that a
// list of setup steps (setup_steps.js) is the same list and not a second one that looks nearly the same.
//
// The line is a button: a box, the words, and small print under them. What a press does belongs to whoever draws it.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const TASK_ROW_CSS = `.td-list,.td-sub{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.td-task{display:flex;gap:10px;align-items:flex-start;width:100%}
.td-task[aria-pressed="true"] .td-words{text-decoration:line-through;color:var(--text-muted)}
.is-pick.td-task[aria-pressed="true"] .td-words{text-decoration:none;color:inherit}
.td-box{flex:none;font-size:1.2em;line-height:1.1}
.td-meta{display:block;color:var(--text-muted);font-size:.9em}
`;

/** `text`: the task's own words, escaped here. `pick`: a thing chosen, not a job done, so it is not crossed out. `meta`, `after`, `attrs`: HTML already made safe by the caller. PURE. */
export function taskRowHTML({ text = '', done = false, meta = '', after = '', attrs = '', pick = false } = {}) {
  return `<button type="button" class="n-btn is-soft is-left td-btn td-task${pick ? ' is-pick' : ''}" ${attrs} aria-pressed="${!!done}">
          <span class="td-box" aria-hidden="true">${done ? '☑' : '☐'}</span>
          <span><span class="td-words">${esc(text)}</span>${meta ? `<span class="td-meta">${meta}</span>` : ''}</span>${after}
        </button>`;
}
