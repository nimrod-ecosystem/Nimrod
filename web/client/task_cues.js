// task_cues.js -- TASKS YOU CAN SEE, INSIDE THE OFFICE AND THE VILLAGE (note JZ 4 a, row 2.631; Design note 94, 2026-12-16).
//
// Mike, through chat: "the AI office's coffee pot overflowing when something is overdue, other things building up when a
// task is important or has sat long; a click says which task". Design drew it (docs/from_design/notes_94_20261216/
// taskCues.js, design system version 33); this is that drawing on the site, reading the To-do list as todo_md.js keeps
// it. Nothing new is stored: it is another way of drawing the same list.
//
// THE THREE CUES, each growing with `level` 0 to 1 (so "a bit late" and "very late" look different):
//   overdue    office: a coffee pot running over, a puddle spreading     village: the cider barrel running over
//   important  office: sticky notes on a board, the top one red          village: notices on a post, sealed in red wax
//   waiting    office: an in-tray piling up, then dust and a cobweb      village: a basket of scrolls, then a cobweb
// The farm has none yet (Design's own note).
//
// WHERE A CUE STANDS: at the station whose name is the task's owner (#owner/, or #by/ when it has none), matched against
// the station's id and its name as the person renamed it, so naming a station "Chat" puts Chat's tasks there; two at
// most, left of the station's name plate. Anybody else's (a person's) stand in front of the break table, smaller, two at
// most. More than that: the card a click shows lists every cue the task has.
//
// Ported as Design drew it, with two changes, said: (1) the card's heading is the site's plain lettering, because
// Design's text styles (type/textStyle.js) are not on the site yet; (2) cueLayer() gives only the cues (with their
// style), for the office module to put on its own picture, rather than drawing the office a second time.

import { OFFICE_THEMES, PROGRESS } from './ai_office.js';
import { DND_THEMES, HOLIDAY_SEASON } from './dnd_art.js';

const ink = '#2a1e12';
const FONT = "ui-rounded,'Segoe UI',system-ui,sans-serif";
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clamp01 = (v) => Math.max(0, Math.min(1, +v || 0));

// Design's numbers, each a setting of the office module where a person would want another (modules/ai_office.js):
//   fullLateDays 7: a week late is as big as the puddle gets. waitFromDays 5 / fullWaitDays 21: a task starts to pile up
//   after five days with nothing done, and is as high as it gets at three weeks. importantFrom 'high': high and highest.
// The places (perStation 2 ... peopleStep 78) are where Design placed them in the 1600 by 900 drawing: plumbing.
export const TASK_CUE_DEFAULTS = Object.freeze({
  fullLateDays: 7, fullWaitDays: 21, waitFromDays: 5, importantFrom: 'high',
  perStation: 2, besidePlate: 140, cueStep: 70, peopleX: 405, peopleY: 640, peopleStep: 78, perPeople: 2, showDone: false,
});

const spill = (lv, color) => {
  const w = 40 + 120 * lv;
  return `<ellipse cx="0" cy="6" rx="${w.toFixed(0)}" ry="${(8 + 10 * lv).toFixed(0)}" fill="${color}" opacity=".9"/>`
    + `<ellipse cx="${(-w * 0.25).toFixed(0)}" cy="2" rx="${(w * 0.4).toFixed(0)}" ry="3" fill="#ffffff" opacity=".35"/>`
    + (lv > 0.5 ? `<ellipse cx="${(w * 0.7).toFixed(0)}" cy="14" rx="${(16 * lv).toFixed(0)}" ry="5" fill="${color}" opacity=".85"/>` : '');
};
export const CUES = {
  office: {
    overdue: (lv) => spill(lv, '#5a341c')
      + `<g>${PROGRESS.coffee(100)}</g>`
      + `<path d="M-38 -128q-10 30 -8 60q2 30 -6 66M40 -128q12 36 8 70q-4 30 6 60" fill="none" stroke="#5a341c" stroke-width="${(6 + 6 * lv).toFixed(1)}" stroke-linecap="round"/>`
      + `<ellipse cx="0" cy="-134" rx="${(30 + 12 * lv).toFixed(0)}" ry="8" fill="#5a341c"/>`
      + '<g class="tq-steam"><path d="M-12 -156q-8 -14 0 -26M10 -158q-8 -14 0 -26" stroke="#9aa4a8" stroke-width="3" fill="none" stroke-linecap="round"/></g>',
    important: (lv) => {
      const n = 1 + Math.round(lv * 3);
      let g = `<rect x="-58" y="-150" width="116" height="96" rx="4" fill="#c9a26a" stroke="${ink}" stroke-width="3"/><path d="M-6 -54V0M6 -54V0" stroke="${ink}" stroke-width="5"/><path d="M-30 0H30" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>`;
      const spots = [[-28, -118, -6], [24, -122, 5], [-22, -82, 4], [26, -84, -5]];
      for (let i = 0; i < n; i += 1) {
        const [x, y, r] = spots[i]; const top = i === n - 1;
        g += `<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-22" y="-20" width="44" height="40" fill="${top ? '#e0503a' : '#f6dc6a'}" stroke="${ink}" stroke-width="2"/>${top
          ? `<text y="13" text-anchor="middle" font-family="${FONT}" font-weight="900" font-size="34" fill="#fff">!</text>` : `<path d="M-14 -6h28M-14 4h22" stroke="${ink}" stroke-width="2"/>`}</g>`;
      }
      return g;
    },
    waiting: (lv) => {
      const n = 2 + Math.round(lv * 14);
      let g = `<path d="M-56 0V-26H56V0Z" fill="#7a8a96" stroke="${ink}" stroke-width="3"/>`;
      for (let i = 0; i < n; i += 1) g += `<rect x="${-46 + ((i * 7) % 6) - 3}" y="${-34 - i * 6}" width="92" height="7" rx="1" fill="${i % 2 ? '#fbf6ec' : '#efe6d2'}" stroke="${ink}" stroke-width="1.4" transform="rotate(${((i * 13) % 7) - 3} 0 ${-30 - i * 6})"/>`;
      const top = -40 - n * 6;
      if (lv > 0.5) g += `<g opacity="${(lv - 0.5) * 2}"><circle cx="-30" cy="${top - 10}" r="2" fill="#b8b0a0"/><circle cx="12" cy="${top - 22}" r="2.4" fill="#b8b0a0"/><circle cx="36" cy="${top - 6}" r="1.8" fill="#b8b0a0"/></g>`;
      if (lv > 0.75) g += `<g stroke="#9a9488" stroke-width="1.4" fill="none" opacity=".9" transform="translate(46 ${top + 6})"><path d="M0 0L30 -30M0 0L34 0M0 0L18 -36"/><path d="M8 -8Q14 -4 10 0M15 -15Q26 -8 20 0M22 -22Q34 -10 28 0"/></g>`;
      return g;
    },
  },
  village: {
    overdue: (lv) => spill(lv, '#c98a2a')
      + `<g transform="translate(70 0)"><path d="M-26 0L-22 -38H22L26 0Z" fill="#9a6a3a" stroke="${ink}" stroke-width="3"/><path d="M-24 -26H24" stroke="#5a3a22" stroke-width="3"/><ellipse cx="0" cy="-38" rx="22" ry="6" fill="#c98a2a"/><path d="M-22 -38q-4 14 -10 36M22 -38q4 14 8 36" stroke="#c98a2a" stroke-width="${(3 + 4 * lv).toFixed(1)}" fill="none" stroke-linecap="round"/></g>`
      + `<g transform="translate(-30 -40)"><ellipse rx="46" ry="62" fill="#a8743f" stroke="${ink}" stroke-width="3"/><path d="M-46 -26H46M-46 26H46" stroke="#5a3a22" stroke-width="6"/><path d="M40 10h32v10h-10" fill="none" stroke="#6a6a72" stroke-width="7"/><path d="M68 22q2 20 2 ${(10 + 30 * lv).toFixed(0)}" stroke="#c98a2a" stroke-width="5" fill="none" stroke-linecap="round"/></g>`,
    important: (lv) => {
      const n = 1 + Math.round(lv * 3);
      let g = `<rect x="-8" y="-190" width="16" height="190" fill="#7a5434" stroke="${ink}" stroke-width="3"/><path d="M-40 -190H40" stroke="#5a3a22" stroke-width="8" stroke-linecap="round"/>`;
      const spots = [[-20, -150, -5], [20, -140, 6], [-18, -100, 4], [20, -92, -4]];
      for (let i = 0; i < n; i += 1) {
        const [x, y, r] = spots[i];
        g += `<g transform="translate(${x} ${y}) rotate(${r})"><path d="M-22 -24H22V20Q0 28 -22 20Z" fill="#f0e2bc" stroke="${ink}" stroke-width="2"/><path d="M-14 -12h28M-14 -2h22" stroke="#8a6a4a" stroke-width="2"/><circle cy="12" r="7" fill="#b03a2e" stroke="${ink}" stroke-width="1.4"/><circle cy="-24" r="2.6" fill="#555"/></g>`;
      }
      return g;
    },
    waiting: (lv) => {
      const n = 2 + Math.round(lv * 9);
      let g = '';
      for (let i = 0; i < n; i += 1) {
        const row = Math.floor(i / 3), x = -26 + (i % 3) * 26 + (row % 2) * 13, y = -30 - row * 16;
        g += `<g transform="translate(${x} ${y}) rotate(${((i * 17) % 30) - 15})"><rect x="-18" y="-7" width="36" height="14" rx="7" fill="#f0e2bc" stroke="${ink}" stroke-width="1.6"/><circle cx="-18" r="7" fill="#d8c69a" stroke="${ink}" stroke-width="1.4"/><circle cx="18" r="7" fill="#d8c69a" stroke="${ink}" stroke-width="1.4"/></g>`;
      }
      g += `<path d="M-54 -34H54L44 0H-44Z" fill="#b8864a" stroke="${ink}" stroke-width="3"/><path d="M-50 -20H50" stroke="#8a5f2c" stroke-width="2.4"/>`;
      if (lv > 0.75) g += `<g stroke="#9a9488" stroke-width="1.4" fill="none" transform="translate(-54 -34)"><path d="M0 0L-26 -26M0 0L-30 4M0 0L-10 -34"/><path d="M-7 -7Q-12 -2 -8 2M-13 -13Q-22 -5 -18 3"/></g>`;
      return g;
    },
  },
};
export const CUE_LABELS = Object.freeze({ overdue: 'Overdue', important: 'Important', waiting: 'Waiting a while' });
/** Which place's cues a theme uses; the farm has none yet. PURE. */
export const cuePlace = (theme) => (theme === 'village' ? 'village' : theme === 'office' ? 'office' : null);

const DAY = 864e5;
// A 'YYYY-MM-DD' is local midnight (new Date('2026-12-15') is UTC midnight: a day off west of Greenwich).
const dayMs = (d) => {
  if (d instanceof Date) return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : NaN;
};
const daysBetween = (a, b) => Math.round((b - a) / DAY);

/**
 * A todo_md.js task in the shape the cues read: { id, title, due, created, priority, by (who it is for), steps, done }.
 * `key` is the To-do module's own (its id, or L<line> for a task that has none yet). PURE.
 */
export function cueTask(t) {
  return { id: t.id || `L${t.line}`, title: t.text, due: t.due || '', created: t.created || '', priority: t.priority || 'normal',
    by: t.owner || t.by || '', steps: [...(t.notes || []), ...(t.children || []).map((c) => c.text)], done: !!t.done };
}

/** What cues a task shows today, and how strong: [{ kind, level, days? }]. PURE. */
export function cuesFor(task, { today = new Date(), settings = {} } = {}) {
  const s = { ...TASK_CUE_DEFAULTS, ...settings }, out = [];
  if (task.done && !s.showDone) return out;
  const t0 = dayMs(today);
  if (task.due) {
    const late = daysBetween(dayMs(task.due), t0);
    if (late > 0) out.push({ kind: 'overdue', level: clamp01(late / s.fullLateDays), days: late });
  }
  const hi = ['highest', 'high'].includes(task.priority) || (s.importantFrom === 'any' && task.priority === 'medium');
  if (hi) out.push({ kind: 'important', level: task.priority === 'highest' ? 1 : 0.5 });
  if (task.created) {
    const sat = daysBetween(dayMs(task.created), t0);
    if (sat >= s.waitFromDays) out.push({ kind: 'waiting', level: clamp01((sat - s.waitFromDays) / Math.max(1, s.fullWaitDays - s.waitFromDays)), days: sat });
  }
  return out;
}
const cueHead = (c) => (c.kind === 'overdue' ? `Overdue ${c.days} day${c.days === 1 ? '' : 's'}` : c.kind === 'waiting' ? `Waiting ${c.days} days` : 'Important');
/** A cue in words, for its button's name: "Overdue 3 days: Call the pharmacy, for Mike". PURE. */
export function cueLabel(task, cue) {
  const who = task.by ? `, for ${task.by.replace(/^./, (c) => c.toUpperCase())}` : '';
  return `${cueHead(cue)}: ${task.title}${who}`;
}

/**
 * The cues, as a layer for the 1600 by 900 office drawing (ai_office.js officeSvg). `stationOf(name)` is the office's
 * own matching of a name to a station id (renamed names included), or null. -> { svg, count }. PURE.
 */
export function cueLayer({ theme = 'office', tasks = [], today = new Date(), settings = {}, stationOf = () => null } = {}) {
  const place = cuePlace(theme);
  if (!place) return { svg: '', count: 0 };
  const s = { ...TASK_CUE_DEFAULTS, ...settings }, T = OFFICE_THEMES[theme] || OFFICE_THEMES.office;
  const FLOOR = 800, used = {};
  let layer = '', count = 0;
  for (const task of tasks) {
    const cues = cuesFor(task, { today, settings: s });
    if (!cues.length) continue;
    const sid = task.by ? stationOf(task.by) : null;
    for (const cue of cues) {
      const slot = sid && T.stations[sid] ? sid : 'people';
      const k = used[slot] = (used[slot] || 0) + 1;
      let x, y, sc;
      if (slot !== 'people') { if (k > s.perStation) continue; x = T.stations[slot].x - s.besidePlate - (k - 1) * s.cueStep; y = FLOOR + 78; sc = 0.55; }
      else { if (k > s.perPeople) continue; x = s.peopleX + (k - 1) * s.peopleStep; y = s.peopleY; sc = 0.42; }
      const label = esc(cueLabel(task, cue));
      layer += `<g class="tq" data-task="${esc(task.id)}" data-cue="${cue.kind}" role="button" tabindex="0" aria-label="${label}" transform="translate(${x} ${y}) scale(${sc})" style="cursor:pointer"><title>${label}</title>${CUES[place][cue.kind](cue.level)}</g>`;
      count += 1;
    }
  }
  if (!layer) return { svg: '', count: 0 };
  // The steam moves only for somebody whose device does not ask for less motion (the site's motion rule).
  const css = '<style>@media (prefers-reduced-motion: no-preference){.tq-steam{animation:tqst 2600ms ease-in-out infinite alternate}@keyframes tqst{from{opacity:.9;transform:translateY(0)}to{opacity:.3;transform:translateY(-8px)}}}.tq:focus{outline:none}.tq:focus>*:first-child,.tq:hover>*:first-child{filter:drop-shadow(0 0 6px #fff)}</style>';
  return { svg: `${css}<g class="tq-layer">${layer}</g>`, count };
}

// ---- THE BOARD (Design note 94: "a look for modules/todo.js, not a second list") -------------------------------------
// The same tasks in columns. Design's three ways: 'when' (Overdue / Today / This week / Later / Done), 'cue' (Overdue /
// Important / Waiting a while / The rest; a task goes under its first cue) and 'who' (one column per owner). The To-do
// module draws each card as its own task row, so a card ticks, checks and opens its steps as the list does.
export const BOARD_COLUMNS = Object.freeze(['when', 'cue', 'who']);
// The day boundary of "This week": the next seven days, Design's.
const WEEK_DAYS = 7;
const ICON = {
  overdue: `<svg viewBox="-60 -150 120 170" aria-hidden="true"><g transform="scale(.9)">${PROGRESS.coffee(100)}</g><ellipse cy="10" rx="56" ry="9" fill="#5a341c"/></svg>`,
  important: `<svg viewBox="-30 -30 60 60" aria-hidden="true"><rect x="-24" y="-24" width="48" height="48" fill="#e0503a" stroke="${ink}" stroke-width="3" transform="rotate(-6)"/><text y="15" text-anchor="middle" font-family="${FONT}" font-weight="900" font-size="40" fill="#fff">!</text></svg>`,
  waiting: `<svg viewBox="-60 -110 120 120" aria-hidden="true">${Array.from({ length: 9 }, (_, i) => `<rect x="${-46 + ((i * 7) % 6) - 3}" y="${-30 - i * 8}" width="92" height="9" rx="1" fill="${i % 2 ? '#fbf6ec' : '#efe6d2'}" stroke="${ink}" stroke-width="2"/>`).join('')}<path d="M-56 0V-24H56V0Z" fill="#7a8a96" stroke="${ink}" stroke-width="3"/></svg>`,
};
/** A cue's small picture, so a board's card and the office match. '' for none. PURE. */
export const cueIcon = (kind) => ICON[kind] || '';

/**
 * The board's columns: [{ key, label, tasks }], each task a todo_md.js task, in the order given. `by` is one of
 * BOARD_COLUMNS ('when' if not). Done tasks get their own column under 'when' (when any are given). PURE.
 */
export function boardColumns(tasks, { by = 'when', today = new Date(), settings = {} } = {}) {
  const t0 = dayMs(today);
  const whenOf = (t) => {
    if (t.done) return 'done';
    if (!t.due) return 'later';
    const d = daysBetween(t0, dayMs(t.due));
    return d < 0 ? 'overdue' : d === 0 ? 'today' : d <= WEEK_DAYS ? 'week' : 'later';
  };
  const firstCue = (t) => cuesFor(cueTask(t), { today, settings })[0]?.kind || 'rest';
  // BY WHO IT IS FOR (row 2.682): #owner only, the same as the To-do panel's "For" filter and "By who it is for" order,
  // so one task is under one name everywhere on the panel. A task with no #owner goes in "No one named", last. Argued
  // (Rule 2): FOR #owner || #by (what this did before, and what the room's stations still do), a task somebody added for
  // themselves lands under their name. AGAINST, and it decides it here: the column would say a task is Mike's when the
  // filter beside it says it is nobody's, and "No one named" is exactly the column that shows what still needs an owner.
  // Names in order (A to Z), so the columns stay put as tasks come and go.
  const who = (t) => String(t.owner || '').toLowerCase();
  let cols;
  if (by === 'who') {
    const names = [...new Set(tasks.map(who).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    cols = [...names, ...(tasks.some((t) => !who(t)) ? [''] : [])]
      .map((n) => ({ key: n || 'none', label: n ? n.replace(/^./, (c) => c.toUpperCase()) : 'No one named', test: (t) => who(t) === n }));
  } else if (by === 'cue') {
    cols = [['overdue', 'Overdue'], ['important', 'Important'], ['waiting', 'Waiting a while'], ['rest', 'The rest']]
      .map(([key, label]) => ({ key, label, test: (t) => firstCue(t) === key }));
  } else {
    cols = [['overdue', 'Overdue'], ['today', 'Today'], ['week', 'This week'], ['later', 'Later'], ['done', 'Done']]
      .map(([key, label]) => ({ key, label, test: (t) => whenOf(t) === key }))
      .filter((c) => c.key !== 'done' || tasks.some((t) => t.done));
  }
  return cols.map(({ key, label, test }) => ({ key, label, tasks: tasks.filter(test) }));
}

/** The little card a click shows: the cue, the task, who it is for, when it is due, its other cues and its steps. PURE. */
export function cueCardSvg({ theme = 'nimrod', task, cue, today = new Date(), settings = {} } = {}) {
  const also = cuesFor(task, { today, settings }).filter((c) => !cue || c.kind !== cue.kind).map(cueHead);
  const p = { card: '#ffffff', ...(DND_THEMES[theme] || DND_THEMES[HOLIDAY_SEASON[theme]] || DND_THEMES.nimrod).palette };
  const head = cue ? cueHead(cue) : 'Task';
  const lines = [];
  for (const w of String(task.title || '').split(' ')) {
    if (lines.length && (`${lines[lines.length - 1]} ${w}`).length <= 24) lines[lines.length - 1] += ` ${w}`; else lines.push(w);
  }
  const H = 150 + lines.length * 40 + (task.steps?.length ? 34 : 0) + (also.length ? 34 : 0);
  const who = task.by ? `For ${task.by.replace(/^./, (c) => c.toUpperCase())}` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 ${H}" role="img" aria-label="${esc(`${head}: ${task.title}`)}"><rect x="4" y="4" width="512" height="${H - 8}" rx="22" fill="${p.card}" stroke="${p.ink}" stroke-width="4"/>`
    + `<text x="32" y="66" font-family="${FONT}" font-weight="900" font-size="40" fill="${p.accent || p.ink}">${esc(head)}</text>`
    + lines.map((l, i) => `<text x="32" y="${116 + i * 40}" font-family="${FONT}" font-weight="800" font-size="32" fill="${p.ink}">${esc(l)}</text>`).join('')
    + `<text x="32" y="${116 + lines.length * 40}" font-family="${FONT}" font-weight="600" font-size="24" fill="${p.soft}">${esc([who, task.due && `Due ${task.due}`].filter(Boolean).join(' · '))}</text>`
    + (also.length ? `<text x="32" y="${150 + lines.length * 40}" font-family="${FONT}" font-weight="700" font-size="22" fill="${p.ink}">Also: ${esc(also.join(', '))}</text>` : '')
    + (task.steps?.length ? `<text x="32" y="${150 + lines.length * 40 + (also.length ? 34 : 0)}" font-family="${FONT}" font-weight="600" font-size="22" fill="${p.soft}">${task.steps.length} step${task.steps.length === 1 ? '' : 's'} inside</text>` : '')
    + '</svg>';
}
