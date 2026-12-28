// todo_due.js - HOW MANY TASKS ARE DUE, SAID TO THE REST OF THE SCREEN (row 2.880). modules/todo.js says it whenever it draws its list; the
// Background band and any rule somebody makes may answer to it. In a file of its own so that those need not load the whole To-do panel.
//
// COUNTS AND NO WORDS, ON PURPOSE: what a task says is nobody else's business, and Mike asked for *"it just tells you that something's
// waiting and not what"*.

export const TODO_DUE_TOPIC = 'todo/due';          // { value, overdue, today }
export const TODO_DUE_ASK = 'todo/ask-due';        // say it again, for whoever came late

/** `tasks`: as todo_md.js reads them. `day`: today, "2026-12-28". Returns what was said. */
export function publishDue(bus, tasks, day) {
  const due = (tasks || []).filter((t) => !t.done && t.due && t.due <= day);
  const overdue = due.filter((t) => t.due < day).length;
  const said = { value: due.length, overdue, today: due.length - overdue };
  try { bus?.publish?.(TODO_DUE_TOPIC, said); } catch { /* nobody listening */ }
  return said;
}
