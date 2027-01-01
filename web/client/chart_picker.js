// chart_picker.js -- PICKING WHAT THE CHART SHOWS, A LINE AT A TIME, WITH BUTTONS ALONE (row 2.870, 2027-01-01, beta).
//
// Mike: "having selecting the data be something on the transport bar ... like a drop down and I'd pick like medications and then maybe all ... choose
// at the end, then like and or ... add another line". Each line is a group and one thing in it, or all of it:
//   "and also"    shows this beside the rest (the same picks as the ticks in the Data manager);
//   "only while"  keeps the days on which that medicine is listed, and fades the others. It says when, and not that one thing did anything to another.
// Two words and not AND and OR: "blood pressure AND a medicine" can be read both ways, and these cannot.
//
// IT KEEPS NOTHING ITSELF. The picks are the Data manager's, in this browser's own store and not in settings the site keeps (modules/data_manager.js);
// this asks for them and hands back changed ones through the data hub, so the two can never show different picks.
//
// BUTTONS, NO <select>: the bar's walk for one switch stops at buttons. Every button has a data-id by its place and job, never by a name from somebody's
// records, and it keeps the light there when the row is drawn again.
import { esc } from './esc.js';

// How many names stand at once: with Back and More that is a walk of eight presses at the most. A guess, for Mike to change.
export const PAGE = 6;

/** One pick in words: { id, group, label }, or null when these tables have no such thing. PURE. */
export function pickWords(groups, id) {
  for (const g of groups) {
    if (g.id === id) return { id, group: g.id, label: `${g.label}: all` };
    const s = g.subs.find((x) => x.id === id);
    if (s) return { id, group: g.id, label: `${s.label}: all` };
    const it = g.items.find((x) => x.id === id);
    if (it) return { id, group: g.id, label: it.label };
  }
  return null;
}
/** The list with one id changed for another ('' takes it away; no `from` adds), nothing in it twice. PURE. */
export const swapped = (ids, from, to) => [...new Set(from ? ids.flatMap((x) => (x === from ? (to ? [to] : []) : [x])) : [...ids, to])].filter(Boolean);

/** Draws into `el` and -> a function that closes it. `hub` the page's (data_hub.js); its `pick` is the Data manager's. */
export function mountChartPicker(el, { hub }) {
  let at = { view: 'lines', kind: 'and', id: '', group: '', page: 0 };
  let shown = '';
  let here = [];      // what each name button on this page stands for
  const doc = el.ownerDocument;
  const css = '.cp{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.cp .cp-say{margin:0;flex-basis:100%}.cp .n-btn{max-width:100%;overflow-wrap:anywhere;text-align:start}';
  const api = () => hub.get().pick || null;
  const btn = (id, label, extra = '') => `<button type="button" class="n-btn" data-id="${id}"${extra}>${esc(label)}</button>`;
  const meds = (groups) => groups.find((g) => g.id === 'meds');

  /** A page of names, with the way back and the next page. */
  function names(all, title) {
    const pages = Math.max(1, Math.ceil(all.length / PAGE)), page = at.page % pages;
    here = all.slice(page * PAGE, page * PAGE + PAGE);
    return `<p class="cp-say">${esc(title)}</p>${here.map((x, i) => btn(`name-${i}`, x.label)).join('')}${pages > 1 ? btn('more', `More (${page + 1} of ${pages})`) : ''}${btn('back', 'Back')}`;
  }
  function inside(groups) {
    const g = groups.find((x) => x.id === at.group);
    if (!g) return [];
    return [...(at.kind === 'while' ? [] : [{ id: g.id, label: 'All of them' }, ...g.subs.map((s) => ({ id: s.id, label: `${s.label}: all` }))]), ...g.items.map((it) => ({ id: it.id, label: it.label }))];
  }
  function html() {
    const p = api();
    if (!p) return '<p class="cp-say">Add a Data manager panel to this page to pick what is shown.</p>';
    const groups = p.groups();
    if (!groups.length) return `<p class="cp-say">${esc(hub.get().status === 'reading' ? 'Still reading your tables.' : 'No table with dates is here yet. The Data manager panel says where it looked.')}</p>`;
    const word = (id) => pickWords(groups, id)?.label || 'Something not in these tables';
    const line = at.view === 'line' && (at.kind === 'while' ? p.during() : p.picks()).includes(at.id);
    if (at.view === 'groups') return names(groups.map((g) => ({ id: g.id, label: g.label })), 'Which group?');
    if (at.view === 'items' && inside(groups).length) return names(inside(groups), at.kind === 'while' ? 'Only while which medicine is listed?' : `Which of ${groups.find((g) => g.id === at.group).label}?`);
    if (line) {
      const w = pickWords(groups, at.id), g = groups.find((x) => x.id === w?.group);
      return `<p class="cp-say">${at.kind === 'while' ? 'Only while' : 'Show'}</p>${at.kind === 'and' ? btn('group', `${g?.label || 'Pick a group'} ▸`) : ''}${g ? btn('item', `${at.id === g.id ? 'All of them' : w.label} ▸`) : ''}${btn('remove', 'Remove this line')}${btn('back', 'Done')}`;
    }
    at = { view: 'lines', kind: 'and', id: '', group: '', page: 0 };
    const picks = p.picks(), during = p.during();
    return `${picks.length ? '' : '<p class="cp-say">Nothing is picked, so everything is shown.</p>'}${picks.map((id, i) => btn(`and-${i}`, `${i ? 'and also ' : ''}${word(id)}`)).join('')}${during.map((id, i) => btn(`while-${i}`, `only while ${word(id)}`)).join('')}`
      + `${btn('add-and', picks.length ? '+ and also…' : 'Pick something…')}${meds(groups) ? btn('add-while', '+ only while…') : ''}`;
  }
  function draw() {
    const was = el.contains(doc.activeElement) ? doc.activeElement.dataset.id : null;
    const body = html();
    if (el.querySelector('[data-cp]') && shown === body) return;      // the same: a light on it is left alone
    el.innerHTML = `<style>${css}</style><div class="cp" data-cp role="group" aria-label="What to show">${body}</div>`;
    shown = body;
    if (was) (el.querySelector(`[data-id="${was}"]`) || el.querySelector('button'))?.focus({ preventScroll: true });
  }
  const save = (kind, from, to) => { const p = api(); p.set(kind === 'while' ? { during: swapped(p.during(), from, to) } : { picks: swapped(p.picks(), from, to) }); };

  function onClick(e) {
    const b = e.target.closest?.('button[data-id]'), p = api();
    if (!b || !el.contains(b) || !p) return;
    const [job, n] = [b.dataset.id.replace(/-\d+$/, ''), Number(b.dataset.id.match(/-(\d+)$/)?.[1])];
    const go = (patch) => { at = { ...at, page: 0, ...patch }; };
    if (job === 'and') go({ view: 'line', kind: 'and', id: p.picks()[n] });
    else if (job === 'while') go({ view: 'line', kind: 'while', id: p.during()[n] });
    else if (job === 'add-and') go({ view: 'groups', kind: 'and', id: '' });
    else if (job === 'add-while') go({ view: 'items', kind: 'while', id: '', group: 'meds' });
    else if (job === 'group') go({ view: 'groups' });
    else if (job === 'item') go({ view: 'items', group: pickWords(p.groups(), at.id)?.group || '' });
    else if (job === 'more') go({ page: at.page + 1 });
    else if (job === 'back') go(at.view === 'items' && at.kind === 'and' && !at.id ? { view: 'groups' } : { view: at.view !== 'line' && at.id ? 'line' : 'lines' });
    else if (job === 'remove') { const { kind, id } = at; go({ view: 'lines' }); save(kind, id, ''); }
    else if (job === 'name') {
      const x = here[n];
      if (!x) return;
      // A group leads on to what is in it. Nothing is changed until one of those is pressed.
      if (at.view === 'groups') go({ view: 'items', group: x.id });
      else { const { kind, id } = at; go({ view: 'lines' }); save(kind, id, x.id); }
    }
    draw();
  }
  el.addEventListener('click', onClick);
  const off = hub.subscribe(draw);
  draw();
  return () => { off(); el.removeEventListener('click', onClick); el.innerHTML = ''; };
}
