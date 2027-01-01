// modules/data_manager.js -- DATA MANAGER (type 'datamanager'): choose the data the other data panels show (2026-12-15).
//
// Mike, 2026-12-15, the data dashboard's top right: "Data manager (sort and filter your data to choose what's being
// viewed.)" It reads every table with dates in the person's folders on this computer (data_hub.js: the health folder
// and a data folder chosen here), and the person ticks which tables and which series, over what dates. Charts and
// Timeline panels set to "the data chosen in the Data manager", and Data info, show exactly that (data_hub.js says
// why a hub and not data links).
//
// ONE MODULE FOR EVERY KIND OF DATA (Mike: "There probably shouldn't be separate modules for different types of data.
// You never know what you might want to cross reference."): health results, a medicines list, a weather log, a
// spreadsheet of anything, ticked side by side. Nothing here knows what health is.
//
// WHAT TO SHOW IS CATEGORIES (Mike, 2026-12-27: choosing was "a lot to parse"): Medications, Blood pressure, Blood work with its panels, each a drop-down with "Show all"
// (data_groups.js sorts by name). It comes first; the folders and the tables are behind "Folders and tables". A table that
// is not about health is a category with its own file's name, so this is still one module for every kind of data.
// WHAT IS PICKED STAYS ON THIS DEVICE, in the browser's own store beside the folders: the things picked and the tables
// ticked. They used to be saved with the panel's settings, which the site keeps, and each is a name: of a medicine, of a
// test, of a file. The cost, said: a phone and a computer no longer share their picks. Ones saved the old way are moved here
// and cleared from the settings as soon as the panel opens (takeOver), without waiting for anybody to pick something.
//
// NOTHING LEAVES THE COMPUTER: it reads folders this browser was given and writes nothing but its own ticks. On a
// screen that cannot open folders (a phone, Firefox) it says so. Nothing waits on an answer: a folder that needs
// "Allow" is a button beside the rest, which keeps working.
// RECORDS ON ANOTHER COMPUTER (note JZ 1): a phone can read the records where they are, through the records agent on
// the computer that holds them (records_remote.js). Only reads, from the one address the person typed; nothing is
// sent to the site and nothing is kept on the phone.

import { registerModule } from '../module.js';
import { dataHub, rememberedSources, readSources, readDocs, pickDataFolder, forgetDataFolder, readPermission, tableWords, gameTables,
  DATA_MAX_FILES, checkWords, readPortals, withPortals, freshWords, gapWords, STILL_READING } from '../data_hub.js';
import { numWords, fixKey, rangeWord } from '../data_table.js';
import { groupsOf, itemPicked, pickedOf, togglePick, keysOf, CATEGORIES } from '../data_groups.js';
import { matchesQuery, searchBoxHTML, ensureSortFilterCss } from '../sort_filter.js';
import { handleStore } from '../user_folders.js';
import { pickHealthFolder } from '../health_folder.js';
import { GAMEPLAY_STREAM } from '../telemetry.js';
import { remoteBase } from '../records_remote.js';

export const DM_TYPE = 'datamanager';
/** Where this device keeps what is picked, one record a panel: { picks, series, tables } (user_folders.js handleStore). */
export const DM_PICKS_KEY = 'data:picks';
const strings = (x) => (Array.isArray(x) ? x.filter((v) => typeof v === 'string') : []);
// A choice that matches nothing, for picks whose tables are not here: showing everything instead would be a surprise.
const NOTHING = '(nothing)';
// The quick date ranges, in days back from today ('all': no start). [Each a choice the person presses; none is forced.]
export const DM_RANGES = Object.freeze([
  { id: 'all', label: 'All dates', days: 0 }, { id: 'year', label: 'Last year', days: 365 },
  { id: 'q', label: 'Last 3 months', days: 91 }, { id: 'month', label: 'Last month', days: 31 },
]);
// start: groups picked until this device has picks of its own (a ready-made dashboard's: dashboards.js `meds`), by data_groups.js's own ids.
// remote: the address of a records agent on another computer (records_remote.js), '' for none. No address is built in:
// it is the person's own computer's tailnet name, typed or pasted once.
export const DM_DEFAULTS = Object.freeze({ tables: [], series: [], range: 'all', from: '', to: '', remote: '', start: [] });

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayIso = (d) => d.toISOString().slice(0, 10);

/** The settings in force, checked. PURE. */
export function dmConfig(s = {}) {
  const c = { ...DM_DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  c.tables = Array.isArray(c.tables) ? c.tables.filter((x) => typeof x === 'string') : [];
  c.series = Array.isArray(c.series) ? [...new Set(c.series.filter((x) => typeof x === 'string').map(fixKey))] : [];
  if (!DM_RANGES.some((r) => r.id === c.range) && c.range !== 'custom') c.range = 'all';
  c.from = /^\d{4}-\d{2}-\d{2}$/.test(c.from) ? c.from : '';
  c.to = /^\d{4}-\d{2}-\d{2}$/.test(c.to) ? c.to : '';
  c.start = Array.isArray(c.start) ? c.start.filter((x) => CATEGORIES.some((g) => g.id === x)) : [];
  c.remote = remoteBase(c.remote);
  return c;
}
/** The hub's choice from the settings, with a quick range turned into a start day. PURE. */
export function choiceOf(cfg, now = new Date()) {
  const r = DM_RANGES.find((x) => x.id === cfg.range);
  const from = cfg.range === 'custom' ? cfg.from : r && r.days ? dayIso(new Date(now.getTime() - r.days * 864e5)) : '';
  return { tables: cfg.tables, series: cfg.series, from, to: cfg.range === 'custom' ? cfg.to : '', q: '' };
}

export const DM_CSS = `.dm{height:100%;overflow:auto;box-sizing:border-box;padding:10px 12px 18px;color:var(--text)}
.dm h2{font-size:1.05rem;margin:12px 0 6px}.dm h2:first-child{margin-top:0}
.dm-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0}
.dm-btn{font:inherit;padding:6px 10px;border-radius:8px;border:1px solid var(--see-line,var(--border,currentColor));background:var(--see-btn-on,var(--surface-alt,transparent));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:inherit;cursor:pointer}
.dm-btn[aria-pressed="true"]{outline:2px solid var(--text,currentColor);outline-offset:1px}
.dm-hint{color:var(--text-muted,inherit);font-size:.9rem;margin:4px 0}
.dm-list{list-style:none;margin:0;padding:0}.dm-list li{margin:2px 0}
.dm-list label{display:flex;gap:8px;align-items:baseline;cursor:pointer}
.dm-tag{font-size:.8rem;padding:0 6px;border-radius:6px;border:1px solid var(--border,currentColor)}
.dm-out{font-weight:700}
.dm-group{position:relative;border-top:1px solid var(--border,currentColor);padding:2px 0}
.dm-group summary,.dm-more summary{cursor:pointer;padding:8px 2px;font-weight:600}
.dm-group summary{padding-right:7em}
.dm-group .dm-group summary{font-weight:400}
.dm-group .dm-list label{display:block;padding:2px 0 2px 26px}.dm-group .dm-list input{margin:0 8px 0 -24px}
.dm-all{position:absolute;top:2px;right:0;display:flex;gap:6px;align-items:center;padding:8px 2px;cursor:pointer;white-space:nowrap}
.dm-in{padding:0 0 8px 14px}
.dm input[type=date]{font:inherit;padding:4px 6px;border-radius:6px;border:1px solid var(--border,currentColor);background:transparent;color:inherit}`;

/**
 * The panel apart from the runtime (the suites drive this). `state` is `{ get, set }`; `hub` the page's (data_hub.js);
 * `store`/`view` the folder store and window (the suites pass fakes); `results` the person's game results. -> { ready, reload(), destroy(), size() }.
 */
export function mountDataManager(el, { state, hub = dataHub(), store, view = el.ownerDocument.defaultView, now = () => new Date(), fetchImpl, results = null, keep = '' } = {}) {
  let sources = [];
  let notes = [];
  let about = [];                    // how much each folder gave, and how new it is (data_hub.js freshWords)
  let query = '';
  let line = '';
  let torn = false;
  const folders = store || handleStore();
  const mineKey = keep ? `${DM_PICKS_KEY}:${keep}` : DM_PICKS_KEY;
  // What this device keeps: `picks` ids of categories, panels and things (data_groups.js); `series` ticks from before there
  // were groups, until the next pick turns them into picks; `tables` the tables ticked.
  let mine = { picks: [], series: [], tables: [], during: [] };      // during: the medicines of "only while" (chart_picker.js)
  let known = false;                 // has this device's record been read yet
  let had = false;                   // and was there one
  const cfg = () => dmConfig({ ...(state?.get?.() || {}), series: mine.series, tables: mine.tables });
  async function keepMine(patch) {
    mine = { ...mine, ...patch };
    had = true;
    try { await folders.put(mineKey, mine); } catch { /* kept until the page closes */ }
  }
  /** Names still in the settings the site keeps: used here if this device had none of its own, and cleared there. -> any? */
  async function takeOver() {
    const old = dmConfig(state?.get?.() || {});
    if (!known || (!old.series.length && !old.tables.length)) return false;
    state.set({ series: [], tables: [] });
    try { Promise.resolve(state.flush?.()).catch(() => { /* it tries again by itself */ }); } catch { /* the same */ }
    if (!had) await keepMine({ series: old.series, tables: old.tables });
    return true;
  }
  const open = new Set();            // the drop-downs open now; memory only
  let sorted = { tables: null, only: '', groups: [] };
  const canPick = () => typeof view?.showDirectoryPicker === 'function';

  /** The groups of the tables in use, sorted once per change of tables. */
  function groupsNow(tables = hub.get().tables) {
    const only = cfg().tables;
    if (sorted.tables !== tables || sorted.only !== only.join('\n')) {
      sorted = { tables, only: only.join('\n'), groups: groupsOf(tables.filter((t) => !only.length || only.includes(t.id))) };
    }
    return sorted.groups;
  }
  /** What is picked, with the ticks an older version saved in the settings read as picks of the same things. */
  function picksNow(groups) {
    const old = new Set(cfg().series);
    if (!old.size) return mine.picks;
    return [...new Set([...mine.picks, ...groups.flatMap((c) => c.items.filter((it) => it.keys.some((k) => old.has(k))).map((it) => it.id))])];
  }
  function choiceNow(tables) {
    const keys = keysOf(groupsNow(tables), mine.picks);
    const series = [...new Set([...cfg().series, ...keys])];
    const during = mine.during.map((id) => { const it = groupsNow(tables).flatMap((c) => c.items).find((x) => x.id === id); return { id, label: it?.label || '', keys: it?.keys || [] }; });
    return { ...choiceOf(cfg(), now()), series: series.length || !mine.picks.length ? series : [NOTHING], during };
  }
  function publish() { hub.set({ choice: choiceNow() }); }
  function savePicks(next) {
    keepMine({ picks: [...new Set(next)], series: [] });
    publish(); paint();
  }

  // The same picks for a picker that is somewhere else (chart_picker.js, on the bar): one record, so the two agree.
  const pick = { groups: () => (hub.get().status === 'ready' ? groupsNow() : []), picks: () => picksNow(groupsNow()), during: () => mine.during,
    set({ picks, during }) { if (during) keepMine({ during: [...new Set(during)] }); if (picks) savePicks(picks); else { publish(); paint(); } } };
  hub.set({ pick });

  async function load() {
    hub.set({ status: 'reading', words: 'Looking for tables in your folders…', portalWords: '', gaps: '' });
    paint();
    if (!known) {
      try { const kept = await folders.get(mineKey); if (kept && typeof kept === 'object') { mine = { picks: strings(kept.picks), series: strings(kept.series), tables: strings(kept.tables), during: strings(kept.during) }; had = true; } } catch { /* none kept */ }
      known = true;
    }
    await takeOver();
    if (!had && !mine.picks.length && cfg().start.length) mine = { ...mine, picks: cfg().start };   // not kept until somebody picks something
    sources = await rememberedSources({ ...(store ? { store } : {}), remote: cfg().remote, ...(fetchImpl ? { fetchImpl } : {}) });
    const got = await readSources(sources, { onProgress: (label, n, total) => {
      hub.set({ status: 'reading', words: `Reading ${label}: ${n} of ${total} tables…` });
      const p = el.querySelector('[data-dm-busy]'); if (p) p.textContent = hub.get().words;
    } });
    try { await results?.load?.(); got.tables.push(...gameTables(results?.get?.()?.events)); } catch (err) { console.error('data manager: game results', err); }
    if (torn) return;
    notes = got.notes; about = got.about || [];
    const usable = got.tables.filter((t) => t.dated && t.rows.length);
    hub.set({ tables: usable, allTables: got.tables, status: 'ready', words: '', choice: choiceNow(usable),
      // Said in the same breath as the tables: between the two, a chart of part of it would look like all of it.
      portalWords: sources.some((s) => !s.todo) && hasParser() ? STILL_READING : '', gaps: gapWords(notes, got.tables) });
    paint();
    await loadPortals(got.tables);
    if (!torn) await loadDocs();
  }

  // The medicines in a portal download, read after the tables so those are not kept waiting (row 2.870, 2027-01-01).
  let portalAsk = 0;
  const hasParser = () => !!(view?.DOMParser || (typeof DOMParser !== 'undefined' && DOMParser));
  async function loadPortals(read) {
    const ask = ++portalAsk;
    const Parser = view?.DOMParser || (typeof DOMParser !== 'undefined' ? DOMParser : null);
    if (!Parser) return;
    const parser = new Parser();
    let failed = 0;
    // The count is only here. The other panels say "still reading" once, so they are not drawn again at every tenth file under somebody's finger.
    const tell = (words) => { const p = el.querySelector('[data-dm-portal]'); if (p) p.textContent = words; };
    let portals = [];
    try {
      portals = await readPortals(sources, { parse: (t) => parser.parseFromString(t, 'application/xml'),
        onProgress: (label, n, total) => { if (ask === portalAsk && !torn && (n % 10 === 0 || n === 1)) tell(`Reading the medicines in the portal download: ${n} of ${total} files…`); }, onFail: () => { failed += 1; } });
    } catch (err) { console.error('data manager: the portal download', err); failed += 1; }
    if (torn || ask !== portalAsk) return;
    const gaps = gapWords(notes, read, failed);
    if (!portals.length) { hub.set({ portalWords: '', gaps }); paint(); return; }
    const tables = withPortals(read.filter((t) => t.dated && t.rows.length), portals);
    hub.set({ tables, allTables: [...read, ...portals], portalWords: '', gaps, choice: choiceNow(tables) });
    paint();
  }

  // The documents, read after the tables so the charts are not kept waiting (a portal download is a few hundred files).
  let docsAsk = 0;
  async function loadDocs() {
    const ask = ++docsAsk;
    const Parser = view?.DOMParser || (typeof DOMParser !== 'undefined' ? DOMParser : null);
    const parser = Parser ? new Parser() : null;
    hub.set({ docsStatus: 'reading', docsWords: 'Reading the documents for searching…' });
    paintDocs();
    const got = await readDocs(sources, { parse: parser ? (t, type) => parser.parseFromString(t, type) : null,
      onProgress: (label, n, total) => { if (ask === docsAsk) { hub.set({ docsWords: `Reading documents in ${label} for searching: ${n} of ${total}…` }); paintDocs(); } } });
    if (torn || ask !== docsAsk) return;
    hub.set({ docs: got.docs, pdfs: got.pdfs, docsStatus: 'ready', docsWords: '' });
    paintDocs();
  }
  function docsHTML() {
    const h = hub.get();
    if (h.docsStatus === 'reading') return `<p class="dm-hint" role="status">${esc(h.docsWords)}</p>`;
    if (h.docsStatus !== 'ready') return '';
    return `<p class="dm-hint">${h.docs.length} document${h.docs.length === 1 ? '' : 's'} can be searched in Data info.${h.pdfs
      ? ` ${h.pdfs} PDF${h.pdfs === 1 ? '' : 's'} with no text copy cannot be searched yet.` : ''}</p>`;
  }
  function paintDocs() { const d = el.querySelector('[data-dm-docs]'); if (d) d.innerHTML = docsHTML(); }

  function sourcesHTML() {
    const need = notes.filter((n) => n.need === 'permission');
    const more = notes.filter((n) => n.need === 'more');
    const fresh = (id) => {
      const words = freshWords(about.find((a) => a.source === id), now());
      const dl = (hub.get().allTables || []).find((t) => t.source === id && t.portal);
      const un = dl?.portal.undated || [];
      return `${words ? ` <span class="dm-hint" data-dm-fresh>${esc(words)}.</span>` : ''}${dl ? `<br><span class="dm-hint" data-dm-download>The portal download: ${dl.portal.docs} documents read for medicines.${un.length
        ? ` ${un.length} medicine${un.length === 1 ? ' has' : 's have'} no start date there, so ${un.length === 1 ? 'it' : 'they'} cannot be drawn: ${esc(un.join('; '))}.` : ''}</span>` : ''}`;
    };
    const list = sources.length ? `<ul class="dm-list">${sources.map((s) => `<li>${esc(s.label)}${fresh(s.id)}${need.some((n) => n.source === s.id)
      ? (s.remote ? ` <span class="dm-hint" data-dm-remote-problem>${esc(s.handle?.problem || 'It could not be read.')}</span>`
        : ` <button type="button" class="dm-btn" data-dm-act="allow" data-src="${esc(s.id)}">Allow reading it</button>`) : ''}</li>`).join('')}</ul>`
      : '<p class="dm-hint" data-dm-nofolder>No folder with tables is chosen on this computer yet.</p>';
    // Records on another computer (records_remote.js): its address, typed once. Offered on every screen: on a phone it
    // is the only way to the records; on a computer it can sit beside a folder of its own.
    const r = cfg().remote;
    const remoteRow = `<div class="dm-row" data-dm-remote-row><label>Records on another computer:
      <input type="url" data-dm-remote placeholder="https://your-computer.your-tailnet.ts.net:8444" value="${esc(r)}" aria-label="The address of records on another computer"></label>
      <button type="button" class="dm-btn" data-dm-act="remote-use">Use it</button>${r ? '<button type="button" class="dm-btn" data-dm-act="remote-forget">Stop using it</button>' : ''}</div>`;
    const pick = !canPick() ? '<p class="dm-hint">This browser cannot open folders on this computer. Chrome or Edge on a computer can.</p>'
      : `<div class="dm-row">${sources.some((s) => s.id === 'data') ? '<button type="button" class="dm-btn" data-dm-act="forget-data">Stop using the data folder</button>'
        : '<button type="button" class="dm-btn" data-dm-act="pick-data">Choose a data folder…</button>'}
        ${sources.some((s) => s.id === 'health') ? '' : '<button type="button" class="dm-btn" data-dm-act="pick-health">Choose a health folder…</button>'}
        <button type="button" class="dm-btn" data-dm-act="reload">Read the folders again</button></div>`;
    return `<h2>Where the data is</h2>${list}${pick}${remoteRow}<div data-dm-docs>${docsHTML()}</div>${more.map((n) => `<p class="dm-hint">${esc(n.label)} has more than ${DATA_MAX_FILES} tables; the first ${DATA_MAX_FILES} are listed.</p>`).join('')}`;
  }

  function tablesHTML(all, c) {
    const undated = (hub.get().allTables || []).filter((t) => !t.dated || !t.rows.length);
    if (!all.length) return `<h2>Tables</h2><p class="dm-hint">No table with dates in it was found${undated.length ? ` (${undated.length} without dates)` : ''}. A table is a CSV file a spreadsheet can save, with a date on each line.</p>`;
    const picked = new Set(c.tables);
    return `<h2>Tables</h2><p class="dm-hint">${picked.size ? 'Only the ticked ones are shown.' : 'None ticked: all of them are shown.'}</p>
      <ul class="dm-list" data-dm-tables>${all.map((t) => `<li><label><input type="checkbox" data-dm-table="${esc(t.id)}"${picked.has(t.id) ? ' checked' : ''}>
        <span>${esc(tableWords(t.id))}</span> <span class="dm-hint">${t.rows.length} line${t.rows.length === 1 ? '' : 's'}${t.check
          ? `, <span data-dm-check="${esc(t.check.state)}">${esc(checkWords(t.check))}</span>` : ''}</span></label></li>`).join('')}</ul>
      ${undated.length ? `<p class="dm-hint">${undated.length} other table${undated.length === 1 ? '' : 's'} with no dates in ${undated.length === 1 ? 'it' : 'them'} ${undated.length === 1 ? 'is' : 'are'} left out.</p>` : ''}`;
  }

  function datesHTML(c) {
    return `<h2>Dates</h2><div class="dm-row">${DM_RANGES.map((r) => `<button type="button" class="dm-btn" data-dm-range="${r.id}" aria-pressed="${c.range === r.id}">${esc(r.label)}</button>`).join('')}</div>
      <div class="dm-row"><label>From <input type="date" data-dm-from value="${esc(c.range === 'custom' ? c.from : '')}"></label>
        <label>To <input type="date" data-dm-to value="${esc(c.range === 'custom' ? c.to : '')}"></label></div>`;
  }

  /** One thing that can be ticked: its name, how many, and its latest (a medicine: its first and last day). */
  function itemHTML(cat, it, eff) {
    const rows = it.series.flatMap((x) => x.rows);
    const last = rows.reduce((m, x) => (!m || x.when > m.when ? x : m), null);
    const word = last?.value != null ? rangeWord(last) : '';
    const out = word === 'high' || word === 'low';
    const end = rows.reduce((m, x) => (x.until > m ? x.until : m), '');
    const first = rows.reduce((m, x) => (!m || x.when < m ? x.when : m), '');
    const about = cat.id === 'meds' ? `${first}${end ? ` to ${end}` : ', no end date in the table'}`
      : `${rows.length} · latest ${last.value != null ? `${numWords(last.value)}${last.unit ? ` ${last.unit}` : ''}` : last.text}`;
    return `<li><label><input type="checkbox" data-dm-item="${esc(it.id)}"${itemPicked(cat, it, eff) ? ' checked' : ''}>
      <span class="${out ? 'dm-out' : ''}">${esc(it.label)}</span>
      <span class="dm-hint">${esc(about)}${out ? ` <span class="dm-tag">${esc(word)}</span>` : ''}${cat.id === 'meds' ? '' : ` · ${esc(last.when)}`}</span></label></li>`;
  }
  /** A drop-down (a category, or a panel in one) with its "Show all". `items` the ones to list, `whole` all it holds. */
  function groupHTML(cat, g, items, whole, eff, inner) {
    const how = pickedOf(cat, whole, eff);
    const n = whole.filter((it) => itemPicked(cat, it, eff)).length;
    const wide = query.trim() !== '' || open.has(g.id);
    // While a search shows only some of a group, "Show all" would tick things not on the screen: it is left out.
    const all = items.length === whole.length ? `<label class="dm-all"><input type="checkbox" data-dm-pick="${esc(g.id)}" aria-label="Show all: ${esc(g.label)}"${how === 'all' ? ' checked' : ''}${how === 'some' ? ' data-some' : ''}> Show all</label>` : '';
    return `<div class="dm-group" data-dm-group="${esc(g.id)}"><details data-dm-open="${esc(g.id)}"${wide ? ' open' : ''}><summary>${esc(g.label)}
      <span class="dm-hint">${whole.length}${n ? `, ${n} picked` : ''}</span></summary><div class="dm-in">${inner}</div></details>${all}</div>`;
  }
  function groupsHTML() {
    const groups = groupsNow();
    if (!groups.length) return '';
    const eff = new Set(picksNow(groups));
    const hit = (cat, sub, it) => matchesQuery(`${cat.label} ${cat.also} ${sub ? `${sub.label} ${sub.also}` : ''} ${it.label} ${it.words}`, query);
    const list = groups.map((cat) => {
      const subs = cat.subs.map((sub) => ({ sub, items: sub.items.filter((it) => hit(cat, sub, it)) })).filter((x) => x.items.length);
      const inSub = new Set(cat.subs.flatMap((x) => x.items.map((it) => it.id)));
      const loose = cat.items.filter((it) => !inSub.has(it.id) && hit(cat, null, it));
      if (!subs.length && !loose.length) return '';
      const shown = new Set([...loose, ...subs.flatMap((x) => x.items)].map((it) => it.id));
      const ul = (items) => (items.length ? `<ul class="dm-list">${items.map((it) => itemHTML(cat, it, eff)).join('')}</ul>` : '');
      return groupHTML(cat, cat, cat.items.filter((it) => shown.has(it.id)), cat.items, eff,
        subs.map(({ sub, items }) => groupHTML(cat, sub, items, sub.items, eff, ul(items))).join('') + ul(loose));
    }).join('');
    const some = eff.size > 0;
    return `<h2>What to show</h2><p class="dm-hint">${some ? 'Only what is picked is shown.' : 'Nothing is picked, so everything is shown.'} Open a group to pick one thing, or tick Show all. Out of range at the latest is in bold.</p>
      ${cfg().tables.length ? `<p class="dm-hint" data-dm-some-tables>Only the tables ticked under Folders and tables are used. <button type="button" class="dm-btn" data-dm-act="all-tables">Use every table</button></p>` : ''}
      <div class="dm-row">${searchBoxHTML({ attr: 'data-dm-q', label: 'Find something to show', placeholder: 'Find, for example blood pressure', value: query })}
        ${query.trim() ? '<button type="button" class="dm-btn" data-dm-act="tick-shown">Pick the ones found</button>' : ''}
        <button type="button" class="dm-btn" data-dm-act="clear"${some ? '' : ' disabled'}>Clear the picks</button></div>
      ${mine.during.length ? `<p class="dm-hint" data-dm-during>Only while listed: ${esc(mine.during.map((id) => groups.flatMap((c) => c.items).find((x) => x.id === id)?.label || 'something not in these tables').join(', '))}. Other days are faded. <button type="button" class="dm-btn" data-dm-act="any-day">Show every day</button></p>` : ''}
      <div data-dm-groups>${list || '<p class="dm-hint" data-dm-none>Nothing by that name in the tables in use.</p>'}</div>`;
  }

  function paint() {
    if (torn) return;
    const h = hub.get();
    const c = cfg();
    const busy = h.status === 'reading' ? `<p class="dm-hint" role="status" data-dm-busy>${esc(h.words)}</p>` : '';
    // The page is drawn again at each tick: the place scrolled to and the box pressed are put back.
    const top = el.querySelector('[data-dm]')?.scrollTop || 0;
    const at = el.contains(el.ownerDocument.activeElement) ? el.ownerDocument.activeElement : null;
    const was = at ? ['dmItem', 'dmPick', 'dmTable'].map((k) => [k, at.dataset?.[k], at.closest('[data-dm-group]')?.dataset.dmGroup]).find(([, v]) => v != null) : null;
    const ready = h.status === 'ready';
    // Folders and tables: open while there is something to do there (no tables yet, or a folder that needs "Allow").
    const wide = open.has('folders') || !ready || !h.tables.length || notes.some((n) => n.need === 'permission');
    el.innerHTML = `<div class="dm" data-dm>${busy}${line ? `<p class="dm-hint" role="status">${esc(line)}</p>` : ''}
      ${h.portalWords ? `<p class="dm-hint" role="status" data-dm-portal>${esc(h.portalWords)}</p>` : '<p class="dm-hint" role="status" data-dm-portal></p>'}${ready ? groupsHTML() + (h.tables.length ? datesHTML(c) : '') : ''}
      <details class="dm-more" data-dm-open="folders"${wide ? ' open' : ''}><summary>Folders and tables</summary>${sourcesHTML()}${ready ? tablesHTML(h.tables, c) : ''}</details></div>`;
    for (const b of el.querySelectorAll('[data-some]')) b.indeterminate = true;
    const box = el.querySelector('[data-dm]');
    if (box) box.scrollTop = top;
    if (was) [...el.querySelectorAll('input')].find((x) => x.dataset[was[0]] === was[1] && x.closest('[data-dm-group]')?.dataset.dmGroup === was[2])?.focus({ preventScroll: true });
  }

  function save(patch) { state?.set?.(patch); publish(); paint(); }
  function saveTables(tables) { keepMine({ tables }); publish(); paint(); }

  async function onClick(e) {
    // Which drop-downs somebody opened, kept over a redraw. By the press, not the "toggle" event: that one also fires for
    // a drop-down the panel opened itself. While a search is on, the groups are open because of it: not remembered.
    const fold = e.target.closest?.('summary')?.parentElement;
    if (fold?.dataset?.dmOpen != null && el.contains(fold)) {
      const id = fold.dataset.dmOpen;
      if (id === 'folders' || !query.trim()) { fold.open ? open.delete(id) : open.add(id); }
      return;
    }
    const b = e.target.closest?.('[data-dm-act],[data-dm-range]');
    if (!b || !el.contains(b) || b.disabled) return;
    if (b.dataset.dmRange) { save({ range: b.dataset.dmRange }); return; }
    const act = b.dataset.dmAct;
    try {
      if (act === 'reload') { line = ''; await load(); return; }
      if (act === 'pick-data') { await pickDataFolder({ view, ...(store ? { store } : {}) }); line = ''; await load(); return; }
      if (act === 'forget-data') { await forgetDataFolder(store ? { store } : {}); line = 'The data folder is no longer used here. The folder itself is untouched.'; await load(); return; }
      if (act === 'pick-health') { await pickHealthFolder({ view, ...(store ? { store } : {}) }); line = ''; await load(); return; }
      if (act === 'remote-use') {
        const typed = el.querySelector('[data-dm-remote]')?.value || '';
        const base = remoteBase(typed);
        if (!base) { line = 'That is not an address. It starts with https:// and is the other computer’s name on the tailnet.'; paint(); return; }
        state?.set?.({ remote: base }); line = ''; await load(); return;
      }
      if (act === 'remote-forget') { state?.set?.({ remote: '' }); line = 'The records on the other computer are no longer read here. Nothing was ever copied.'; await load(); return; }
      if (act === 'allow') {
        const s = sources.find((x) => x.id === b.dataset.src);
        if (s?.handle?.requestPermission) await s.handle.requestPermission({ mode: 'read' });
        if (await readPermission(s?.handle) !== 'granted') { line = 'Reading that folder was not allowed, so it is left out.'; paint(); return; }
        await load(); return;
      }
      if (act === 'tick-shown') {
        savePicks([...picksNow(groupsNow()), ...[...el.querySelectorAll('[data-dm-item]')].map((x) => x.dataset.dmItem)]); return;
      }
      if (act === 'all-tables') { saveTables([]); return; }
      if (act === 'any-day') { pick.set({ during: [] }); return; }
      if (act === 'clear') savePicks([]);
    } catch (err) {
      line = err?.name === 'AbortError' ? 'No folder was chosen.' : String(err?.message || err);
      paint();
    }
  }
  function onChange(e) {
    const t = e.target;
    if (t.dataset?.dmTable != null) {
      const set = new Set(cfg().tables); t.checked ? set.add(t.dataset.dmTable) : set.delete(t.dataset.dmTable);
      saveTables([...set]); return;
    }
    const id = t.dataset?.dmPick ?? t.dataset?.dmItem;
    if (id != null) { const groups = groupsNow(); savePicks(togglePick(groups, picksNow(groups), id, t.checked)); return; }
    if (t.matches?.('[data-dm-from],[data-dm-to]')) {
      const from = el.querySelector('[data-dm-from]')?.value || '', to = el.querySelector('[data-dm-to]')?.value || '';
      save(from || to ? { range: 'custom', from, to } : { range: 'all', from: '', to: '' });
    }
  }
  function onInput(e) {
    if (!e.target.matches?.('[data-dm-q]')) return;
    query = e.target.value;
    paint();
    const q = el.querySelector('[data-dm-q]');
    if (q) { q.focus(); q.setSelectionRange(query.length, query.length); }
  }
  ensureSortFilterCss(el.ownerDocument);
  // The settings can arrive after the panel opens (a screen draws its last copy first), or from a page still on the old version.
  const offState = state?.subscribe?.(() => { takeOver().then((any) => { if (any && !torn && hub.get().status === 'ready') { publish(); paint(); } }).catch(() => { /* next time */ }); });
  el.addEventListener('click', onClick);
  el.addEventListener('change', onChange);
  el.addEventListener('input', onInput);
  const ready = load().catch((err) => { hub.set({ status: 'ready', words: '' }); line = String(err?.message || err); paint(); });
  return {
    ready, reload: load,
    size: () => hub.get().tables.length,
    destroy() { torn = true; if (hub.get().pick === pick) hub.set({ pick: null }); try { offState?.(); } catch { /* gone */ } el.removeEventListener('click', onClick); el.removeEventListener('change', onChange); el.removeEventListener('input', onInput); el.innerHTML = ''; },
  };
}

registerModule(
  { type: DM_TYPE, title: 'Data manager', core: 'new', dependsOn: 'local', importance: 'optional',
    alsoKnownAs: ['data', 'tables', 'spreadsheet', 'csv', 'filter', 'choose data', 'health data', 'test results', 'records', 'medications', 'blood pressure', 'blood work', 'labs'],
    description: 'Pick what the Charts, Timeline and Data info panels show, by group: medications, blood pressure, blood work, or any table of yours. '
      + 'It reads tables in folders on this computer; nothing is sent to the site.',
    settings: [] },
  (ctx) => {
    const { mount } = ctx;
    let panel = null;
    let results = null;
    return {
      async init() {
        const style = mount.ownerDocument.createElement('style');
        style.textContent = DM_CSS;
        const box = mount.ownerDocument.createElement('div');
        box.style.height = '100%';
        mount.append(style, box);
        try { results = ctx.makeEvents?.(GAMEPLAY_STREAM, { limit: 1000 }) || null; } catch { results = null; }
        panel = mountDataManager(box, { results, keep: String(ctx.instanceId || ''), state: ctx.state, store: ctx.folderStore || undefined, view: ctx.folderView || undefined });
        await panel.ready;
      },
      onResize() {},
      onHide() { ctx.state?.flush?.(); },
      destroy() { try { panel?.destroy(); results?.destroy?.(); } catch { /* gone */ } panel = null; results = null; mount.innerHTML = ''; },
      __probe: () => ({ tables: panel?.size?.() || 0, status: dataHub().get().status }),
    };
  },
);
