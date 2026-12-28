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
// NOTHING LEAVES THE COMPUTER: it reads folders this browser was given and writes nothing but its own ticks. On a
// screen that cannot open folders (a phone, Firefox) it says so. Nothing waits on an answer: a folder that needs
// "Allow" is a button beside the rest, which keeps working.
// RECORDS ON ANOTHER COMPUTER (note JZ 1): a phone can read the records where they are, through the records agent on
// the computer that holds them (records_remote.js). Only reads, from the one address the person typed; nothing is
// sent to the site and nothing is kept on the phone.

import { registerModule } from '../module.js';
import { dataHub, rememberedSources, readSources, readDocs, pickDataFolder, forgetDataFolder, readPermission, tableWords, seriesLabel, gameTables,
  DATA_MAX_FILES, checkWords } from '../data_hub.js';
import { seriesOf, seriesStats, numWords, fixKey } from '../data_table.js';
import { pickHealthFolder } from '../health_folder.js';
import { GAMEPLAY_STREAM } from '../telemetry.js';
import { remoteBase } from '../records_remote.js';

export const DM_TYPE = 'datamanager';
// The quick date ranges, in days back from today ('all': no start). [Each a choice the person presses; none is forced.]
export const DM_RANGES = Object.freeze([
  { id: 'all', label: 'All dates', days: 0 }, { id: 'year', label: 'Last year', days: 365 },
  { id: 'q', label: 'Last 3 months', days: 91 }, { id: 'month', label: 'Last month', days: 31 },
]);
// remote: the address of a records agent on another computer (records_remote.js), '' for none. No address is built in:
// it is the person's own computer's tailnet name, typed or pasted once.
export const DM_DEFAULTS = Object.freeze({ tables: [], series: [], range: 'all', from: '', to: '', remote: '' });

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
.dm input[type=search],.dm input[type=date]{font:inherit;padding:4px 6px;border-radius:6px;border:1px solid var(--border,currentColor);background:transparent;color:inherit}`;

/**
 * The panel apart from the runtime (the suites drive this). `state` is `{ get, set }`; `hub` the page's (data_hub.js);
 * `store`/`view` the folder store and window (the suites pass fakes); `results` the person's game results. -> { ready, reload(), destroy(), size() }.
 */
export function mountDataManager(el, { state, hub = dataHub(), store, view = el.ownerDocument.defaultView, now = () => new Date(), fetchImpl, results = null } = {}) {
  let sources = [];
  let notes = [];
  let query = '';
  let line = '';
  let torn = false;
  const cfg = () => dmConfig(state?.get?.() || {});
  const canPick = () => typeof view?.showDirectoryPicker === 'function';

  function publish() { hub.set({ choice: choiceOf(cfg(), now()) }); }

  async function load() {
    hub.set({ status: 'reading', words: 'Looking for tables in your folders…' });
    paint();
    sources = await rememberedSources({ ...(store ? { store } : {}), remote: cfg().remote, ...(fetchImpl ? { fetchImpl } : {}) });
    const got = await readSources(sources, { onProgress: (label, n, total) => {
      hub.set({ status: 'reading', words: `Reading ${label}: ${n} of ${total} tables…` });
      const p = el.querySelector('[data-dm-busy]'); if (p) p.textContent = hub.get().words;
    } });
    try { await results?.load?.(); got.tables.push(...gameTables(results?.get?.()?.events)); } catch (err) { console.error('data manager: game results', err); }
    if (torn) return;
    notes = got.notes;
    hub.set({ tables: got.tables.filter((t) => t.dated && t.rows.length), allTables: got.tables, status: 'ready', words: '', choice: choiceOf(cfg(), now()) });
    paint();
    await loadDocs();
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
    const list = sources.length ? `<ul class="dm-list">${sources.map((s) => `<li>${esc(s.label)}${need.some((n) => n.source === s.id)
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

  function seriesHTML(all, c) {
    const inTables = all.filter((t) => !c.tables.length || c.tables.includes(t.id)).flatMap((t) => t.rows);
    const list = seriesOf(inTables);
    if (!list.length) return '';
    const picked = new Set(c.series);
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = list.filter((s) => words.every((w) => s.what.toLowerCase().includes(w)));
    const items = shown.map((s) => {
      const st = seriesStats(s);
      const lw = st.latestWord;
      const latest = s.latest?.value != null ? `${numWords(s.latest.value)}${s.unit ? ` ${s.unit}` : ''}` : (s.latest?.text || '');
      return `<li><label><input type="checkbox" data-dm-series="${esc(s.key)}"${picked.has(s.key) ? ' checked' : ''}>
        <span class="${lw === 'high' || lw === 'low' ? 'dm-out' : ''}">${esc(seriesLabel(s, list))}</span>
        <span class="dm-hint">${st.count} · latest ${esc(latest)}${lw === 'high' || lw === 'low' ? ` <span class="dm-tag">${esc(lw)}</span>` : ''} · ${esc(st.last)}</span></label></li>`;
    }).join('');
    return `<h2>What to show</h2><p class="dm-hint">${picked.size ? `${picked.size} ticked.` : 'None ticked: everything in the tables above.'} Out of range at the latest is in bold.</p>
      <div class="dm-row"><input type="search" data-dm-q placeholder="Find" aria-label="Find a series" value="${esc(query)}">
        <button type="button" class="dm-btn" data-dm-act="tick-shown">Tick the ones shown</button>
        <button type="button" class="dm-btn" data-dm-act="clear"${picked.size ? '' : ' disabled'}>Untick all</button></div>
      <ul class="dm-list" data-dm-series-list>${items}</ul>`;
  }

  function paint() {
    if (torn) return;
    const h = hub.get();
    const c = cfg();
    const busy = h.status === 'reading' ? `<p class="dm-hint" role="status" data-dm-busy>${esc(h.words)}</p>` : '';
    el.innerHTML = `<div class="dm" data-dm>${busy}${line ? `<p class="dm-hint" role="status">${esc(line)}</p>` : ''}${sourcesHTML()}
      ${h.status === 'ready' ? tablesHTML(h.tables, c) + datesHTML(c) + seriesHTML(h.tables, c) : ''}</div>`;
    const q = el.querySelector('[data-dm-q]');
    if (q && q.dataset.focus) q.focus();
  }

  function save(patch) { state?.set?.(patch); publish(); paint(); }

  async function onClick(e) {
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
        const shown = [...el.querySelectorAll('[data-dm-series]')].map((x) => x.dataset.dmSeries);
        save({ series: [...new Set([...cfg().series, ...shown])] }); return;
      }
      if (act === 'clear') { save({ series: [] }); }
    } catch (err) {
      line = err?.name === 'AbortError' ? 'No folder was chosen.' : String(err?.message || err);
      paint();
    }
  }
  function onChange(e) {
    const t = e.target;
    if (t.dataset?.dmTable != null) {
      const set = new Set(cfg().tables); t.checked ? set.add(t.dataset.dmTable) : set.delete(t.dataset.dmTable);
      save({ tables: [...set] }); return;
    }
    if (t.dataset?.dmSeries != null) {
      const set = new Set(cfg().series); t.checked ? set.add(t.dataset.dmSeries) : set.delete(t.dataset.dmSeries);
      save({ series: [...set] }); return;
    }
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
  el.addEventListener('click', onClick);
  el.addEventListener('change', onChange);
  el.addEventListener('input', onInput);
  const ready = load().catch((err) => { hub.set({ status: 'ready', words: '' }); line = String(err?.message || err); paint(); });
  return {
    ready, reload: load,
    size: () => hub.get().tables.length,
    destroy() { torn = true; el.removeEventListener('click', onClick); el.removeEventListener('change', onChange); el.removeEventListener('input', onInput); el.innerHTML = ''; },
  };
}

registerModule(
  { type: DM_TYPE, title: 'Data manager', core: 'new', dependsOn: 'local', importance: 'optional',
    alsoKnownAs: ['data', 'tables', 'spreadsheet', 'csv', 'filter', 'choose data', 'health data', 'test results', 'records'],
    description: 'Choose which of your tables, and which things in them, the Charts, Timeline and Data info panels show. '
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
        panel = mountDataManager(box, { results, state: ctx.state, store: ctx.folderStore || undefined, view: ctx.folderView || undefined });
        await panel.ready;
      },
      onResize() {},
      onHide() { ctx.state?.flush?.(); },
      destroy() { try { panel?.destroy(); results?.destroy?.(); } catch { /* gone */ } panel = null; results = null; mount.innerHTML = ''; },
      __probe: () => ({ tables: panel?.size?.() || 0, status: dataHub().get().status }),
    };
  },
);
