// modules/data_info.js -- DATA INFO (type 'datainfo'): what the chosen data says, in words (2026-12-15).
//
// Mike, 2026-12-15, the data dashboard's bottom right: "Data info (pertinent information about/from the data)." It reads
// what the Data manager chose (data_hub.js) and says, for each thing in it: the latest value and whether it is out of
// its range, how many there are and over what dates, the lowest, highest and average. Out of range at the latest comes
// first, said in words ("high", "low"), never by a colour alone. Then where it came from: each table, its lines and
// its dates. A switch press reads the summary aloud.
//
// A WORD'S MEANING SHOWS HERE TOO (row 2.730): a word pressed in a game on the same page, at the top, as Did you know shows
// one. The game then does not show its own copy.
//
// ABOUT THE PANEL YOU ARE WORKING ON (row 2.748, Mike 2026-12-23: "maybe like the information module could give you information
// on whatever module you're working on if there is any relevant information"). What the Modules page says of it
// (modules_catalog.js), for the panel last pressed (kiosk.js `pickedPanel`). With data chosen it goes under the summary,
// folded, because on a data page the data is what this panel is for; with none it is what the panel shows.
//
// "Pertinent" is the person's to decide, so it starts with what most often matters (out of range now) and every series
// is listed under it; nothing is hidden. Nothing here reads a file or sends anything: it reads the page's hub.

import { registerModule } from '../module.js';
import { dataHub, tableWords, seriesLabel, emptyWords, uncheckedWords } from '../data_hub.js';
import { seriesStats, numWords } from '../data_table.js';
import { creditWords } from '../definition_credit.js';
import { MEANING_TOPIC, MEANING_PRESS_TOPIC, MEANING_CSS, tellMeaningShown, noCardWords } from '../word_meaning.js';
import { cardHtml, cardWords } from './didyouknow.js';
import { hubModel, hubHtml, hubItems, hubPress, hubWords, newView, tellHubShown, HUB_OPEN, HUB_CSS } from '../word_hands_hub.js';
import { roundsOf, joinRounds, ROUND_KIND } from '../word_hands_stats.js';
import { GAMEPLAY_STREAM } from '../telemetry.js';
import { createWordLevel } from '../word_filter.js';
import { CATALOG, titleFor } from '../modules_catalog.js';
import { searchDocs, markedHTML, BACKGROUND_WORDS } from '../doc_text.js';

export const DI_TYPE = 'datainfo';
export const DI_CSS = `.di{height:100%;overflow:auto;box-sizing:border-box;padding:10px 12px 18px;color:var(--text)}
.di h2{font-size:1.05rem;margin:12px 0 6px}.di h2:first-child{margin-top:0}
.di-list{list-style:none;margin:0;padding:0}.di-list li{margin:4px 0}
.di-hint{color:var(--text-muted,inherit);font-size:.9rem}
.di-tag{font-size:.8rem;padding:0 6px;border-radius:6px;border:1px solid var(--border,currentColor);font-weight:700}
.di-btn{font:inherit;padding:6px 10px;border-radius:8px;border:1px solid var(--see-line,var(--border,currentColor));background:var(--see-btn-on,var(--surface-alt,transparent));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:inherit;cursor:pointer}
.di-link{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:left;text-decoration:underline;text-underline-offset:2px}
.di-find,.di-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 8px}
.di-find input{flex:1 1 180px;font:inherit;padding:5px 8px;border-radius:6px;border:1px solid var(--border,currentColor);background:transparent;color:inherit}
.di-row{position:sticky;top:-10px;background:var(--surface,Canvas);padding:6px 0;z-index:1}
.di-parts{margin-left:14px}.di-docs>li{margin:8px 0}
.di-part h3{font-size:1rem;margin:12px 0 4px}.di-text{white-space:pre-wrap;line-height:1.45}
.di mark{background:var(--highlight,#ffe066);text-shadow:none;color:var(--highlight-text,#111);border-radius:2px}
.di mark.di-now{outline:3px solid var(--text,currentColor);outline-offset:1px}`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const withUnit = (n, u) => (n == null ? '' : `${numWords(n)}${u ? ` ${u}` : ''}`);

/** The summary as data: { span, outNow: [...], series: [...], tables: [...] }. PURE. */
export function infoModel(v) {
  const days = v.rows.map((r) => r.when).sort();
  const all = v.series.map((s) => ({ s, st: seriesStats(s), label: seriesLabel(s, v.series) }));
  const out = (x) => x.st.latestWord === 'high' || x.st.latestWord === 'low';
  return {
    count: v.rows.length, first: days[0] || '', last: days[days.length - 1] || '',
    outNow: all.filter(out), series: all,
    tables: v.tables.map((t) => { const d = t.rows.map((r) => r.when).sort(); return { id: t.id, lines: t.rows.length, first: d[0] || '', last: d[d.length - 1] || '' }; }),
  };
}

/** The summary in one or two sentences, for reading aloud. PURE. */
export function infoWords(m) {
  if (!m.count) return 'Nothing is chosen in the Data manager.';
  const head = `${m.series.length} thing${m.series.length === 1 ? '' : 's'}, ${m.count} line${m.count === 1 ? '' : 's'}, from ${m.first} to ${m.last}.`;
  if (!m.outNow.length) return `${head} None is out of its range at the latest.`;
  const list = m.outNow.slice(0, 5).map((x) => `${x.label} ${x.st.latestWord}, ${withUnit(x.st.latest.value, x.s.unit)} on ${x.st.last}`).join('; ');
  return `${head} Out of range at the latest: ${list}${m.outNow.length > 5 ? `, and ${m.outNow.length - 5} more` : ''}.`;
}

/** The search's answer in words, for reading aloud. PURE. */
export function foundWords(q, found, pdfs = 0) {
  const left = pdfs ? ` ${pdfs} PDF${pdfs === 1 ? '' : 's'} with no text copy ${pdfs === 1 ? 'was' : 'were'} not searched.` : '';
  if (!found.length) return `“${q}” is not in any document that could be searched.${left}`;
  const n = found.reduce((a, f) => a + f.count, 0);
  return `“${q}” is in ${found.length} document${found.length === 1 ? '' : 's'}, ${n} time${n === 1 ? '' : 's'}. The newest: ${found[0].doc.title}${found[0].doc.when ? `, ${found[0].doc.when}` : ''}, in ${found[0].parts.map((p) => p.title).join(', ')}.${left}`;
}

/** What there is to say about a panel: { title, lead, why, needs, note }, or null when nobody has written about it. PURE. */
export function aboutPanel(panel, catalog = CATALOG) {
  const e = panel && catalog.find((x) => x.type === panel.type);
  if (!e || !e.lead) return null;
  return { title: panel.title || titleFor(e), lead: e.lead, why: e.why || '', needs: e.needs || '', note: e.note || '' };
}

export function mountDataInfo(el, { hub = dataHub(), say = () => {}, picked = () => null } = {}) {
  let torn = false;
  // THE SEARCH (Mike, 2026-12-15): a word or phrase, the documents it is in and which part of each, and one document
  // opened in this panel at the word ("ctrl F-ed to the term"), with Next and Previous between its places.
  let query = '';          // the phrase searched for ('' = no search: the summary)
  let typed = '';          // what is in the box (searched on Find or Enter, not on every key: a few hundred documents)
  // THE ORIGINAL (Mike, 2026-12-16: "Would it be better to just add a PDF viewer?"): the text copy is what is searched;
  // the PDF it came from is shown in this panel by the browser's own PDF viewer, at the page of the place shown. No
  // library to download. Shown in the panel, not a new window, so nothing is left open over the screen.
  let orig = null;         // { url, page } while the original is shown
  let open = null;         // { id, part } the document shown, or null
  let hit = 0;             // which place in the open document is current
  const found = () => searchDocs(hub.get().docs || [], query, hub.view().choice || {});

  function searchHTML() {
    const h = hub.get();
    const state = h.docsStatus === 'reading' ? `<p class="di-hint" role="status">${esc(h.docsWords || 'Reading the documents…')}</p>`
      : h.docsStatus === 'ready' ? '' : '<p class="di-hint">Documents are searched once a Data manager panel has read the folders.</p>';
    return `<form class="di-find" data-di-find role="search"><input type="search" data-di-q placeholder="Find in the documents" aria-label="Find a word in the documents" value="${esc(typed)}">
      <button type="submit" class="di-btn">Find</button>${query ? '<button type="button" class="di-btn" data-di-act="clear">Back to the summary</button>' : ''}</form>${state}`;
  }
  function resultsHTML() {
    const f = found();
    const h = hub.get();
    const pdf = h.pdfs ? `<p class="di-hint">${h.pdfs} PDF${h.pdfs === 1 ? '' : 's'} with no text copy ${h.pdfs === 1 ? 'is' : 'are'} not searched yet.</p>` : '';
    if (!f.length) return `<p data-di-found="0">“${esc(query)}” is not in any of the ${(h.docs || []).length} documents searched${h.docsStatus === 'reading' ? ' so far' : ''}.</p>${pdf}`;
    const n = f.reduce((a, x) => a + x.count, 0);
    return `<p data-di-found="${f.length}">“${esc(query)}”: ${f.length} document${f.length === 1 ? '' : 's'}, ${n} place${n === 1 ? '' : 's'}, newest first. Each part says where in the document it is.</p>
      <button type="button" class="di-btn" data-di-act="say">Say it</button>${pdf}
      <ul class="di-list di-docs" data-di-results>${f.map((x) => `<li><div><strong>${esc(x.doc.title)}</strong> <span class="di-hint">${esc([x.doc.when, x.doc.where, x.doc.path].filter(Boolean).join(' · '))}</span></div>
        <ul class="di-list di-parts">${x.parts.map((p) => `<li><button type="button" class="di-link" data-di-open="${esc(x.doc.id)}" data-di-part="${p.index}">${esc(p.title)}${p.background ? ' <span class="di-tag">history</span>' : ''} (${p.count})</button>
          <span class="di-hint">${markedHTML(p.snippet, query)}</span></li>`).join('')}</ul></li>`).join('')}</ul>`;
  }
  function docHTML() {
    const doc = (hub.get().docs || []).find((d) => d.id === open.id);
    if (!doc) { open = null; return resultsHTML(); }
    return `<div class="di-row"><button type="button" class="di-btn" data-di-act="back">Back to the list</button>
        <button type="button" class="di-btn" data-di-act="prev">Previous</button><button type="button" class="di-btn" data-di-act="next">Next</button>
        ${doc.pdf ? '<button type="button" class="di-btn" data-di-act="original">Show the original</button>' : ''}
        <span class="di-hint" data-di-at role="status"></span></div>
      <h2 data-di-doc="${esc(doc.id)}">${esc(doc.title)}</h2><p class="di-hint">${esc([doc.when, doc.where, doc.path].filter(Boolean).join(' · '))}</p>
      ${doc.sections.map((s, i) => `<section class="di-part" data-di-sec="${i}" data-di-title="${esc(s.title)}"><h3>${esc(s.title)}${BACKGROUND_WORDS.test(s.title) ? ' <span class="di-tag">history</span>' : ''}</h3>
        <div class="di-text">${markedHTML(s.text, query)}</div></section>`).join('')}`;
  }
  function aboutHTML(folded) {
    const a = aboutPanel(picked());
    if (!a) return '';
    const body = `<p>${esc(a.lead)}</p>${a.why ? `<p>${esc(a.why)}</p>` : ''}${a.needs ? `<p><strong>What it needs:</strong> ${esc(a.needs)}</p>` : ''}${a.note ? `<p class="di-hint">${esc(a.note)}</p>` : ''}`;
    return folded ? `<details data-di-about><summary><strong>About ${esc(a.title)}</strong></summary>${body}</details>`
      : `<section data-di-about><h2>About ${esc(a.title)}</h2>${body}</section>`;
  }
  function origHTML() {
    const doc = (hub.get().docs || []).find((d) => d.id === open?.id);
    const nav = el.ownerDocument?.defaultView?.navigator;
    const can = nav?.pdfViewerEnabled !== false;
    return `<div class="di-row"><button type="button" class="di-btn" data-di-act="text">Back to the text</button>
        <span class="di-hint" data-di-orig-at>${esc(`The original${orig.page ? `, page ${orig.page}` : ''}`)}</span></div>
      ${can ? `<iframe data-di-orig title="${esc(doc?.title || 'The original')}" src="${esc(orig.url)}${orig.page ? `#page=${orig.page}` : ''}" style="width:100%;height:calc(100% - 3.5em);min-height:420px;border:0"></iframe>`
        : `<p class="di-hint" data-di-orig-none>${esc(`This browser cannot show PDFs. The original is ${doc?.pdf?.path || 'in the folder'}.`)}</p>`}`;
  }
  /** The page of the place shown now: its part's page, else the page the document's open part starts on. */
  function pageNow(doc) {
    const marks = [...el.querySelectorAll('mark[data-hit]')];
    const sec = Number(marks[hit]?.closest('[data-di-sec]')?.dataset.diSec ?? open?.part ?? 0);
    return doc.sections[sec]?.page || doc.sections[open?.part || 0]?.page || null;
  }
  async function showOriginal() {
    const doc = (hub.get().docs || []).find((d) => d.id === open?.id);
    if (!doc?.pdf) return;
    const page = pageNow(doc);
    try {
      const file = await doc.pdf.handle.getFile();
      const URLs = el.ownerDocument?.defaultView?.URL || URL;
      dropOriginal();
      orig = { url: URLs.createObjectURL(file.type ? file : new Blob([file], { type: 'application/pdf' })), page };
    } catch (e) { console.error('datainfo: the original', e); const at = el.querySelector('[data-di-at]'); if (at) at.textContent = 'The original could not be opened.'; return; }
    paint();
  }
  function dropOriginal() { if (orig?.url) { try { (el.ownerDocument?.defaultView?.URL || URL).revokeObjectURL(orig.url); } catch { /* gone */ } } orig = null; }
  function goHit(i) {
    const marks = [...el.querySelectorAll('mark[data-hit]')];
    const at = el.querySelector('[data-di-at]');
    if (!marks.length) { if (at) at.textContent = 'The word is in this part’s title.'; return; }
    hit = (i + marks.length) % marks.length;
    marks.forEach((m, k) => m.classList.toggle('di-now', k === hit));
    try { marks[hit].scrollIntoView({ block: 'center' }); } catch { /* not in a page */ }
    const part = marks[hit].closest('[data-di-sec]')?.dataset.diTitle || '';
    if (at) at.textContent = `${hit + 1} of ${marks.length}, in ${part}`;
  }
  function firstHitIn(part) {
    const marks = [...el.querySelectorAll('mark[data-hit]')];
    const k = marks.findIndex((m) => Number(m.closest('[data-di-sec]')?.dataset.diSec) >= part);
    goHit(k < 0 ? 0 : k);
  }
  function line(x) {
    const { s, st, label } = x;
    const latest = st.latest?.value != null ? withUnit(st.latest.value, s.unit) : (st.latest?.text || '');
    const range = st.min != null && st.count > 1 ? ` · lowest ${withUnit(st.min, s.unit)}, highest ${withUnit(st.max, s.unit)}, average ${withUnit(st.mean, s.unit)}` : '';
    const lw = st.latestWord === 'high' || st.latestWord === 'low' ? ` <span class="di-tag">${esc(st.latestWord)}</span>` : '';
    const outs = st.outOfRange ? ` · ${st.outOfRange} of ${st.count} out of range` : '';
    return `<li data-di-series="${esc(s.key)}"><button type="button" class="di-link" data-di-term="${esc(s.what)}" title="Find it in the documents"><strong>${esc(label)}:</strong></button> ${esc(latest)}${lw} <span class="di-hint">on ${esc(st.last)}`
      + ` · ${st.count} since ${esc(st.first)}${esc(range)}${esc(outs)}</span></li>`;
  }
  function paint() {
    if (torn) return;
    const focused = el.ownerDocument?.activeElement?.matches?.('[data-di-q]');
    if (query) {
      if (open && orig) { el.innerHTML = `<div class="di" data-di style="height:100%">${origHTML()}</div>`; return; }
      el.innerHTML = `<div class="di" data-di>${searchHTML()}${open ? docHTML() : resultsHTML()}</div>`;
      if (open) firstHitIn(open.part);
      if (focused) el.querySelector('[data-di-q]')?.focus();
      return;
    }
    const v = hub.view();
    const empty = emptyWords(v);
    if (empty) { el.innerHTML = `<div class="di" data-di>${aboutHTML(false)}${searchHTML()}<p class="di-hint" data-di-empty>${esc(empty)}</p></div>`; if (focused) el.querySelector('[data-di-q]')?.focus(); return; }
    const m = infoModel(v);
    const unchecked = uncheckedWords(v);   // (JY 3) a table the import rebuilt and no check has passed since
    el.innerHTML = `<div class="di" data-di>${searchHTML()}
      <p data-di-head>${esc(`${m.series.length} thing${m.series.length === 1 ? '' : 's'}, ${m.count} line${m.count === 1 ? '' : 's'}, ${m.first} to ${m.last}.`)}</p>
      ${v.more ? `<p class="di-hint" role="status" data-more-coming>${esc(v.more)}</p>` : ''}${unchecked ? `<p class="di-hint" data-di-unchecked>${esc(unchecked)}</p>` : ''}
      <button type="button" class="di-btn" data-di-act="say">Say it</button>
      <h2>Out of range at the latest</h2>${m.outNow.length ? `<ul class="di-list" data-di-out>${m.outNow.map(line).join('')}</ul>` : '<p class="di-hint" data-di-none>None.</p>'}
      <h2>Everything chosen</h2><ul class="di-list" data-di-all>${m.series.map(line).join('')}</ul>
      <h2>Where it came from</h2><ul class="di-list" data-di-tables>${m.tables.map((t) => `<li>${esc(tableWords(t.id))}: ${t.lines} line${t.lines === 1 ? '' : 's'}, ${esc(t.first)} to ${esc(t.last)}</li>`).join('')}</ul>${aboutHTML(true)}</div>`;
    if (focused) el.querySelector('[data-di-q]')?.focus();
  }
  const sayNow = () => {
    try { const a = !query && emptyWords(hub.view()) ? aboutPanel(picked()) : null;
      say(a ? `${a.title}. ${a.lead} ${a.why}`.trim() : query ? foundWords(query, found(), hub.get().pdfs || 0) : [hub.view().more, infoWords(infoModel(hub.view()))].filter(Boolean).join(' ')); } catch (e) { console.error('datainfo: say', e); }
  };
  const find = (q) => { query = String(q || '').trim(); typed = query; open = null; hit = 0; dropOriginal(); paint(); };
  const onClick = (e) => {
    const t = e.target.closest?.('[data-di-act],[data-di-open],[data-di-term]');
    if (!t || !el.contains(t)) return;
    if (t.dataset.diTerm != null) { find(t.dataset.diTerm); return; }
    if (t.dataset.diOpen != null) { open = { id: t.dataset.diOpen, part: Number(t.dataset.diPart) || 0 }; paint(); return; }
    const act = t.dataset.diAct;
    if (act === 'say') sayNow();
    else if (act === 'clear') find('');
    else if (act === 'back') { open = null; dropOriginal(); paint(); }
    else if (act === 'original') showOriginal();
    else if (act === 'text') { const keep = hit; dropOriginal(); paint(); goHit(keep); }
    else if (act === 'next') goHit(hit + 1);
    else if (act === 'prev') goHit(hit - 1);
  };
  const onSubmit = (e) => { if (!e.target.matches?.('[data-di-find]')) return; e.preventDefault(); find(el.querySelector('[data-di-q]')?.value || ''); };
  const onInput = (e) => { if (e.target.matches?.('[data-di-q]')) typed = e.target.value; };
  el.addEventListener('click', onClick);
  el.addEventListener('submit', onSubmit);
  el.addEventListener('input', onInput);
  // A document open stays open while the folders are read again or the ticks change; the summary follows them.
  let lastDocs = hub.get().docs;
  const off = hub.subscribe((st) => { if (open && st.docs === lastDocs) return; lastDocs = st.docs; paint(); });
  paint();
  return { say: sayNow, refresh: paint, picked: () => { if (!query) paint(); }, find, openDoc: (id, part = 0) => { open = { id, part }; paint(); }, next: () => goHit(hit + 1),
    original: showOriginal,
    destroy() { torn = true; dropOriginal(); off(); el.removeEventListener('click', onClick); el.removeEventListener('submit', onSubmit); el.removeEventListener('input', onInput); el.innerHTML = ''; } };
}

registerModule(
  { type: DI_TYPE, title: 'Data info', core: 'new', dependsOn: 'local', importance: 'optional',
    alsoKnownAs: ['info box', 'information', 'about this module', 'help', 'definitions', 'word meanings', 'data', 'summary', 'statistics', 'stats', 'out of range', 'latest results'],
    description: 'What the data chosen in the Data manager says: the latest of each, what is out of its range, the lowest, '
      + 'highest and average, and where it came from. Find a word in the documents: which ones mention it, in which part, '
      + 'and each one opened at the word. A word pressed in a word game beside it shows its meaning here, and so do your Word Hands stats. With no data chosen, it '
      + 'tells you about the panel you press.',
    settings: [] },
  (ctx) => {
    const { mount, bus } = ctx;
    let panel = null;
    let offPick = null;
    // YOUR WORD HANDS STATS (word_hands_hub.js, row 2.756): a button once there are rounds, or a press in the game beside it.
    let hub = null, rounds = [], results = null, hubTold = null, offHub = () => {}, offRounds = null, level = null;
    let told = null, offWord = () => {}, word = null;      // the word a game is showing here, as it sent it
    return {
      init() {
        const style = mount.ownerDocument.createElement('style');
        style.textContent = DI_CSS + MEANING_CSS + HUB_CSS;
        const charts = mount.ownerDocument.createElement('link');
        charts.rel = 'stylesheet';
        charts.href = new URL('../charts.css', import.meta.url).href;
        const box = mount.ownerDocument.createElement('div');
        box.style.cssText = 'flex:1 1 0;min-height:0';
        const top = mount.ownerDocument.createElement('section');
        top.className = 'wm';
        top.style.cssText = 'flex:0 1 auto;max-height:60%;padding:10px 12px;border-bottom:1px solid var(--border,currentColor);color:var(--text)';
        top.hidden = true;
        const all = mount.ownerDocument.createElement('div');
        all.style.cssText = 'display:flex;flex-direction:column;height:100%';
        const stats = mount.ownerDocument.createElement('section');
        stats.hidden = true;
        all.append(top, stats, box);
        mount.append(style, charts, all);
        level = createWordLevel({ makeState: ctx.makeState, who: ctx });
        level.load();
        const model = () => hubModel(rounds, hub, { level: level.get() });
        const drawHub = () => {
          stats.hidden = !hub && !rounds.length;
          box.hidden = !!hub;
          stats.style.cssText = `${stats.hidden ? 'display:none;' : ''}padding:10px 12px;color:var(--text);${hub ? 'flex:1 1 0;min-height:0;overflow:auto' : 'flex:none'}`;
          const m = hub && model();
          stats.innerHTML = hub ? `<div class="di-row">${[...hubItems(m), { key: 'hub:close', label: 'Close' }].map((i) => `<button type="button" class="di-btn" data-di-hub="${i.key}">${esc(i.label)}</button>`).join('')}</div>${hubHtml(m)}`
            : '<button type="button" class="di-btn" data-di-hub="hub:open">Your Word Hands stats</button>';
        };
        const openHub = (view) => {
          hub = newView(view);
          Promise.resolve(results?.everywhere?.(ROUND_KIND)).then((ev) => { if (ev && stats.isConnected) { rounds = joinRounds(rounds, roundsOf(ev)); drawHub(); } })
            .catch((err) => console.error('datainfo: word hands', err));
        };
        stats.addEventListener('click', (e) => {
          const key = e.target.closest?.('[data-di-hub]')?.dataset.diHub;
          if (!key) return;
          if (key === 'hub:open') openHub(); else if (key === 'hub:close') hub = null; else hub = hubPress(hub, key);
          drawHub();
          stats.querySelector(`[data-di-hub="${key}"], [data-di-hub]`)?.focus();
        });
        try { results = ctx.makeEvents?.(GAMEPLAY_STREAM, { limit: 1000 }) || null; } catch { results = null; }
        const readRounds = () => { rounds = joinRounds(rounds, roundsOf(results?.get?.()?.events)); drawHub(); };
        offRounds = results?.subscribe?.(readRounds) || null;
        Promise.resolve(results?.load?.()).then(() => { if (stats.isConnected) readRounds(); }).catch(() => { /* none to show */ });
        drawHub();
        if (bus) {
          offHub = bus.subscribe(HUB_OPEN, (m) => { rounds = joinRounds(Array.isArray(m?.rounds) ? m.rounds : [], rounds); openHub(m?.view); drawHub(); });
          hubTold = tellHubShown(bus, ctx.instanceId || DI_TYPE);
        }
        if (bus) {
          offWord = bus.subscribe(MEANING_TOPIC, (m) => {
            if (!m || (!m.word && word && word.by !== m.by)) return;      // one game closing its word leaves another's up
            word = m.word ? m : null;
            top.hidden = !word;
            top.style.display = word ? '' : 'none';
            top.innerHTML = word ? `<div class="wm-card" aria-live="polite" data-di-word="${esc(m.word)}"${m.item && m.onTable === true ? ` data-note-item="word" data-note-source="${esc(creditWords(m.item))}"` : ''}>${m.item ? cardHtml(m.item) : `<p>${esc(noCardWords(m))}</p>`}</div>
              <div class="di-row">${m.canAsk ? '<button type="button" class="di-btn" data-di-wact="ask">Ask Nimrod what it means</button>' : ''}<button type="button" class="di-btn" data-di-wact="close">Close</button></div>` : '';
          });
          top.addEventListener('click', (e) => {
            const act = e.target.closest?.('[data-di-wact]')?.dataset.diWact;
            if (act && word) bus.publish(MEANING_PRESS_TOPIC, { by: word.by, act });
          });
          told = tellMeaningShown(bus, ctx.instanceId || DI_TYPE);
        }
        const pick = ctx.pickedPanel || null;
        panel = mountDataInfo(box, { picked: () => pick?.get?.() || null, say: (t) => { if (ctx.output?.say) ctx.output.say(t, { source: DI_TYPE }); } });
        // Not while a search or a document is being read: that is somebody's place.
        offPick = pick?.on?.(() => panel?.picked()) || null;
        bus?.subscribe?.(`${DI_TYPE}/select`, () => { if (word?.item) ctx.output?.say?.(cardWords(word.item), { source: DI_TYPE }); else if (hub) ctx.output?.say?.(hubWords(model()), { source: DI_TYPE }); else panel?.say(); });
      },
      onResize() {},
      onHide() {},
      destroy() { try { hubTold?.destroy(); offHub(); offRounds?.(); results?.destroy?.(); level?.destroy(); } catch { /* gone */ }
        try { told?.destroy(); offWord(); offPick?.(); } catch { /* gone */ } try { panel?.destroy(); } catch { /* gone */ } panel = null; mount.innerHTML = ''; },
      __probe: () => ({ word: word?.word || '', shown: !!mount.querySelector('[data-di-head]') }),
    };
  },
);
