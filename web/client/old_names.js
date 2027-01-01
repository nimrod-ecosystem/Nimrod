// old_names.js -- THE OLD SAVED NAMES: a card on /site_accounts.html, for the site's owners only (row 2.870, 2027-01-01, beta).
//
// Old versions saved what was picked in a Data manager or a Timeline with that panel's settings. Picks stay in the browser now, and a
// panel clears its own when it opens; this is for the ones nobody opens. Mike, 2027-01-01: a button only the owner sees.
//   - COUNT first: nothing can be cleared until the number is on the page, and the server stops if it is a different number by then.
//   - NUMBERS ONLY: the server sends no name, whose it is, or where (web/server/clear_saved_names.py, app.py /api/site/saved-names).
//   - THE WAY BACK is the server's own copy, kept a week. Nothing is downloaded: it would hold names from every account.
// The server asks who is asking on every one of these. This only draws.
import { confirmInPlace } from './ask_in_place.js';
import { dateLocale } from './date_words.js';

const many = (n, one, more) => `${Number(n).toLocaleString()} ${n === 1 ? one : more}`;

/** What the count says, as lines. PURE. */
export function countLines(c) {
  const out = [c.to_clear ? `${many(c.to_clear, 'place holds', 'places hold')} old names.` : 'No old names are left.'];
  if (c.to_clear) out.push(`Data managers: ${c.data_manager}. Timelines: ${c.timeline}. Saved versions of dashboards and panels: ${c.versions}.`);
  if (c.check) out.push(`${many(c.check, 'other place looks', 'other places look')} the same but ${c.check === 1 ? 'is' : 'are'} something else, so nothing can be cleared yet. Tell Claude this number.`);
  if (c.unread) out.push(`${many(c.unread, 'place', 'places')} could not be read, and will be left alone.`);
  return out;
}

/** May "Clear" be pressed on this count? PURE. */
export const mayClear = (c) => !!c && c.to_clear > 0 && !c.check;

export function mountOldNames(el, { headers = () => ({}), fetchFn = (...a) => fetch(...a) } = {}) {
  el.innerHTML = '<h2>Old names saved with health charts</h2>'
    + '<p>Older versions of Nimrod saved the names of what was picked in a health chart with the chart’s settings. New picks stay in the browser. '
    + 'This clears the old ones, for everybody on the site. The health records are not touched: they are not on this site.</p>'
    + '<p data-on-say role="status">Count them first. Counting changes nothing.</p>'
    + '<div class="on-row"><button type="button" class="n-btn" data-on-count>Count</button> '
    + '<button type="button" class="n-btn" data-on-clear hidden></button> '
    + '<button type="button" class="n-btn" data-on-back hidden>Put them back</button></div>';
  const q = (s) => el.querySelector(s);
  const say = q('[data-on-say]'), countB = q('[data-on-count]'), clearB = q('[data-on-clear]'), backB = q('[data-on-back]');
  let last = null, busy = false;
  const tell = (lines) => { say.replaceChildren(...lines.flatMap((t, i) => (i ? [document.createElement('br'), t] : [t]))); };

  // { ok, body } or { ok: false, words }. `heard` false: no answer came, so a change may or may not have been made.
  async function ask(path, body) {
    let r;
    try {
      r = await fetchFn(`/api/site/saved-names${path}`, body === undefined ? { headers: headers() }
        : { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } catch { return { ok: false, words: body === undefined ? 'The site could not be reached.' : 'No answer came back. Press Count to see how it is now.' }; }
    let j = null;
    try { j = await r.json(); } catch { /* not JSON: said by its number below */ }
    if (r.ok && j) return { ok: true, body: j };
    return { ok: false, words: typeof j?.detail === 'string' ? j.detail : `The site said no (${r.status}).` };
  }
  function show() {
    clearB.hidden = !mayClear(last);
    if (last) clearB.textContent = `Clear ${Number(last.to_clear).toLocaleString()}`;
    backB.hidden = !last?.back;
  }
  async function count(before = []) {
    const a = await ask('');
    last = a.ok ? a.body : null;
    const lines = a.ok ? countLines(last) : [a.words];
    if (last?.back) {
      const d = new Date(last.until);
      lines.push(`What was cleared can be put back until ${d.toLocaleDateString(dateLocale(), { weekday: 'long', month: 'long', day: 'numeric' })}.`);
    }
    tell([...before, ...lines]);
    countB.textContent = 'Count again';
    show();
  }
  // One at a time: a second press while one is on its way does nothing.
  const press = (b, fn) => b.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    try { await fn(); } finally { busy = false; }
  });
  press(countB, async () => { tell(['Counting…']); await count(); });
  press(clearB, async () => {
    const n = last.to_clear;
    if (!await confirmInPlace(clearB, { lines: [`Clear the old names from ${many(n, 'place', 'places')}? They can be put back for a week.`], yes: 'Clear them', no: 'Leave them', cls: 'n-btn' })) return;
    tell(['Clearing…']);
    const a = await ask('/clear', { expect: n });
    if (!a.ok) { last = null; show(); tell([a.words]); return; }
    await count([`Cleared ${many(a.body.cleared, 'place', 'places')}.`]);
  });
  press(backB, async () => {
    if (!await confirmInPlace(backB, { lines: ['Put the old names back where they were?'], yes: 'Put them back', no: 'Leave them cleared', danger: false, cls: 'n-btn' })) return;
    tell(['Putting them back…']);
    const a = await ask('/back', {});
    if (!a.ok) { last = null; show(); tell([a.words]); return; }
    await count([`Put back in ${many(a.body.back, 'place', 'places')}.${a.body.skipped ? ` ${many(a.body.skipped, 'was', 'were')} left alone, because somebody changed them since.` : ''}`]);
  });
  return { count };
}
