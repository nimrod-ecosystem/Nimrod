// brief_page.js -- THE PATIENT BRIEF'S PAGE, AND THE GO DOC PRINTED FROM IT (2026-12-02; notes GA and GG, third piece).
//
// What it does: opens Data/Health/brief.md from the person's own Nimrod folder (health_brief_file.js), shows the five sections
// with "What to do next" sorted and short, lets each item be edited or added, saves straight back to the file, and prints the
// Go doc (Mike, 2026-11-13: "a hard copy ... Answers to all the questions they'd have on our way in the door").
//
// WHERE IT RUNS, argued: a PAGE (brief.html) on the computer the folder is on, not a panel on a dashboard. FOR a panel: Mike's
// "the pages are supposed to be modules". AGAINST, and it wins for now: the GG gate's change 7 ("a brief module on a bedside
// dashboard is off by default; visitors read screens"), and the GA gate's change 7 (on a kiosk, Print and a folder dialog each
// open a box nobody there can close). A panel is a later piece, off by default, with no Print in it.
// PRIVACY: nothing here fetches, stores or sends the brief. It is read from the folder and written back to it, and the suite
// reads this file to keep it that way. The page's own address carries nothing about the person.
// NOT A GATE: nothing waits on an answer. A save that clashes with another writer says so in a line on the page (never a box).

import { SECTIONS, parseBrief, serializeBrief, itemsOf, itemView, sortItems, shortView, setItem, addItem, goDocRows,
  otherSections, IMPORTANCE, STATUS, SHORT_DEFAULT, BRIEF_CREDIT } from './health_brief.js';
import { readBriefFile, saveBriefFile, startBriefFile, readResultsFile, startResultsFile, savePhoneFile, savePhonePDF } from './health_brief_file.js';
import { phoneFileHTML, PHONE_FILE } from './health_phone.js';
import { phoneFilePDF, PHONE_PDF, PDF_PAGES } from './health_pdf.js';
import { parseResults, byTest, latestResults, rangeWord, resultSVG, RESULTS_HEADER } from './health_results.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SECTION_HINT = Object.freeze({
  info: 'Who they are and how to care for them: what a hospital asks on the way in. Printed as the Go doc.',
  next: 'Things to do or ask, most important first.',
  know: 'What is known now: each finding in plain words. The newest report is the current picture.',
  terms: 'Medical words, in plain English.',
  log: 'What happened, and when. Newest first.',
});

/**
 * Mount the brief into `el` for the Nimrod folder `root` (a directory handle the page already has permission for).
 * Options: `short` (how many items the short view shows; a setting's default), `now` (a seam for the suites).
 * -> { reload(), destroy(), state() }.
 */
export async function mountBriefPage(el, { root, short = SHORT_DEFAULT, now = () => new Date(), withIds = false, pdfPage = 'phone' } = {}) {
  const doc0 = el.ownerDocument;
  let read = null;         // { text, hash, conflicts, found }
  let doc = null;          // the parsed brief
  let editing = null;      // the item being edited, or 'new:<key>'
  let showAll = false;
  let ids = !!withIds;
  let page = PDF_PAGES[pdfPage] ? pdfPage : 'phone'; // the PDF copy's page size (health_pdf.js: phone-shaped by default)
  let line = '';         // the one line about the last save
  let torn = false;

  let results = null;      // { found, parsed }
  async function load() {
    read = await readBriefFile(root);
    doc = read.found ? parseBrief(read.text) : null;
    const rf = await readResultsFile(root);
    results = { found: rf.found, parsed: parseResults(rf.text) };
    paint();
  }

  // (2026-12-02, GA 2) TEST RESULTS, from Data/Health/results.csv: the latest of each test in words (out of range first, said
  // as "high" or "low", not by colour alone), and a chart per test with its values as a table. Read only here: the file is
  // written by a person, a spreadsheet or a medical Claude. The brief's own "latest result" is this, computed, never typed.
  function resultsHTML() {
    const head = '<section class="bf-sec" data-sec="results"><h2>Test results</h2>';
    if (!results.found) {
      return `${head}<p class="bf-hint">From <code>Data/Health/results.csv</code> in your folder: one line per result, which a spreadsheet
        opens. Its first line is <code>${esc(RESULTS_HEADER)}</code>.</p>
        <button type="button" class="bf-btn" data-act="start-results">Start a results file</button></section>`;
    }
    const p = results.parsed;
    if (p.missing.length) return `${head}<p class="bf-line bf-warn">results.csv has no ${p.missing.map(esc).join(', ')} column. Its first line should be <code>${esc(RESULTS_HEADER)}</code>.</p></section>`;
    const latest = latestResults(p.rows);
    const problems = p.problems.length ? `<p class="bf-line bf-warn">${p.problems.length} line${p.problems.length === 1 ? '' : 's'} of results.csv could not be read: ${p.problems.slice(0, 5).map((x) => `line ${x.line} (${esc(x.why)})`).join('; ')}${p.problems.length > 5 ? '; …' : ''}.</p>` : '';
    if (!latest.length) return `${head}<p class="bf-hint">results.csv has no results yet. Add a line for each, under its first line.</p>${problems}</section>`;
    const list = latest.map((r) => {
      const w = rangeWord(r);
      return `<li class="bf-item${w === 'high' || w === 'low' ? ' is-out' : ''}" data-result="${esc(r.test)}"><strong>${esc(r.test)}:</strong> ${esc(r.value)}${r.unit ? ` ${esc(r.unit)}` : ''}
        <span class="bf-tag${w === 'high' || w === 'low' ? ' bf-high' : ''}">${esc(w)}</span> <span class="bf-hint">${esc(r.date)}</span></li>`;
    }).join('');
    const charts = byTest(p.rows).map((g) => `<details class="bf-result"><summary>${esc(g.test)}: ${g.rows.length} result${g.rows.length === 1 ? '' : 's'}</summary>
      <div class="bf-chart">${resultSVG(g)}</div>
      <table class="bf-table"><tr><th>Date</th><th>Value</th><th>Range</th><th>Note</th></tr>${[...g.rows].reverse().map((r) => `<tr><td>${esc(r.date)}</td>
        <td>${esc(r.value)}${r.unit ? ` ${esc(r.unit)}` : ''}</td><td>${esc(rangeWord(r))}</td><td>${esc(r.note)}</td></tr>`).join('')}</table></details>`).join('');
    return `${head}<p class="bf-hint">The newest of each, from <code>Data/Health/results.csv</code>. Out of range first.</p>
      <ul class="bf-list">${list}</ul>${charts}${problems}</section>`;
  }

  async function save(how) {
    const res = await saveBriefFile(root, serializeBrief(doc), read.hash, { now });
    if (!res.ok) line = res.reason;
    else if (res.conflict) {
      line = `Somebody changed the brief since this page opened it, so your change was kept beside it, in Data/Health/${res.wrote}. `
        + 'The brief is as they left it. Open both to put them together.';
    } else line = how || 'Saved.';
    editing = null;
    await load();
  }

  const fieldRow = (label, html) => `<label class="bf-field"><span>${esc(label)}</span>${html}</label>`;
  const select = (name, value, list) => `<select name="${name}">${list.map((v) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>`;

  function editForm(key, v) {
    const full = key === 'next' || key === 'know';
    return `<form class="bf-edit" data-edit-form="${esc(key)}">
      ${fieldRow('Heading', `<input name="stem" value="${esc(v.stem)}" autocomplete="off">`)}
      ${fieldRow('Words', `<textarea name="text" rows="2">${esc(v.text)}</textarea>`)}
      ${full ? fieldRow('How important', select('importance', v.importance, IMPORTANCE)) : ''}
      ${key === 'next' ? fieldRow('Who to ask', `<input name="ask" value="${esc(v.ask)}" autocomplete="off">`) : ''}
      ${key === 'next' ? fieldRow('What is needed', `<input name="needs" value="${esc(v.needs)}" autocomplete="off">`) : ''}
      ${key === 'next' ? fieldRow('By', `<input name="by" type="date" value="${esc(v.by)}">`) : ''}
      ${full ? fieldRow('Status', select('status', v.status, STATUS)) : ''}
      ${key === 'next' ? fieldRow('Questions, one per line', `<textarea name="questions" rows="3">${esc(v.questions.join('\n'))}</textarea>`) : ''}
      <div class="bf-row"><button type="submit" class="bf-btn bf-primary">Save</button>
        <button type="button" class="bf-btn" data-act="cancel">Cancel</button></div>
    </form>`;
  }

  function itemHTML(key, it, i) {
    const v = itemView(it);
    if (editing === it) return `<li class="bf-item is-editing">${editForm(key, v)}</li>`;
    const tags = [];
    if ((key === 'next' || key === 'know') && v.importance !== 'normal') tags.push(`<span class="bf-tag bf-${v.importance}">${esc(v.importance)}</span>`);
    if ((key === 'next' || key === 'know') && v.status === 'done') tags.push('<span class="bf-tag bf-done">done</span>');
    if (key === 'know' && v.status === 'pending' && it.fields.some(([k]) => k === 'status')) tags.push('<span class="bf-tag">pending</span>');
    if (v.by) tags.push(`<span class="bf-tag">by ${esc(v.by)}</span>`);
    if (v.ask) tags.push(`<span class="bf-tag">ask: ${esc(v.ask)}</span>`);
    if (v.needs) tags.push(`<span class="bf-tag">needs: ${esc(v.needs)}</span>`);
    const qs = v.questions.length ? `<ol class="bf-qs">${v.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ol>` : '';
    return `<li class="bf-item${v.status === 'done' ? ' is-done' : ''}">
      <div>${v.stem ? `<strong>${esc(v.stem)}:</strong> ` : ''}${esc(v.text) || (v.stem ? '<span class="bf-empty">not filled in</span>' : '')}</div>
      ${tags.length ? `<div class="bf-tags">${tags.join('')}</div>` : ''}${qs}
      <button type="button" class="bf-btn bf-small" data-act="edit" data-key="${key}" data-i="${i}">Edit</button></li>`;
  }

  function sectionHTML(s) {
    let items = itemsOf(doc, s.key);
    let more = '';
    if (s.key === 'next') {
      const sorted = sortItems(items);
      const top = shortView(doc, 'next', short);
      items = showAll ? sorted : top;
      if (sorted.length > top.length) {
        more = `<button type="button" class="bf-btn bf-small" data-act="all">${showAll ? `Show the top ${short}` : `Show all ${sorted.length}`}</button>`;
      }
    }
    const all = itemsOf(doc, s.key);
    const list = items.map((it) => itemHTML(s.key, it, all.indexOf(it))).join('');
    const adding = editing === `new:${s.key}` ? `<div class="bf-item is-editing">${editForm(s.key, itemView(null))}</div>` : '';
    return `<section class="bf-sec" data-sec="${s.key}"><h2>${esc(s.title)}</h2><p class="bf-hint">${esc(SECTION_HINT[s.key])}</p>
      <ul class="bf-list">${list || '<li class="bf-empty">Nothing here yet.</li>'}</ul>${more}${adding}
      ${adding ? '' : `<button type="button" class="bf-btn" data-act="add" data-key="${s.key}">Add to ${esc(s.title)}</button>`}</section>`;
  }

  function goDocHTML() {
    const rows = goDocRows(doc, { withIds: ids });
    return `<section class="bf-godoc" aria-label="The Go doc, as it prints">
      <h1>Patient information</h1>
      <table>${rows.map((r) => `<tr><th>${esc(r.stem)}</th><td>${esc(r.text) || '&nbsp;'}</td></tr>`).join('')}</table>
      <p class="bf-asof">As of ${esc(now().toISOString().slice(0, 10))}</p></section>`;
  }

  function paint() {
    if (torn) return;
    if (!read.found) {
      el.innerHTML = `<div class="bf-screen"><h1>Patient brief</h1>
        <p>There is no brief in this Nimrod folder yet. It goes in <code>Data/Health/brief.md</code>: an ordinary text file you can
        also open and edit yourself. It stays on this computer; nothing in it goes to the Nimrod site.</p>
        <button type="button" class="bf-btn bf-primary" data-act="start">Start a brief</button>
        ${line ? `<p class="bf-line" role="status">${esc(line)}</p>` : ''}</div>`;
      return;
    }
    const others = otherSections(doc);
    el.innerHTML = `<div class="bf-screen"><h1>Patient brief</h1>
      <p class="bf-lead">Kept in your own Nimrod folder, <code>Data/Health/brief.md</code>. Nothing here goes to the Nimrod site.</p>
      ${read.conflicts.length ? `<p class="bf-line bf-warn" role="status">There are two versions of the brief: ${read.conflicts.map((c) => `<code>${esc(c)}</code>`).join(', ')} beside it. Open them to put them together, then delete the extra one.</p>` : ''}
      ${line ? `<p class="bf-line" role="status">${esc(line)}</p>` : ''}
      <div class="bf-row bf-tools"><button type="button" class="bf-btn bf-primary" data-act="print">Print the Go doc</button>
        <button type="button" class="bf-btn" data-act="phone">Save a copy for my phone</button>
        <label class="bf-check"><input type="checkbox" data-act="ids"${ids ? ' checked' : ''}> Include insurance and ID numbers</label>
        <label class="bf-check">PDF page <select data-act="pdfpage">${Object.entries(PDF_PAGES).map(([k, p]) =>
          `<option value="${k}"${k === page ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label></div>
      ${SECTIONS.map((s) => sectionHTML(s) + (s.key === 'know' ? resultsHTML() : '')).join('')}
      ${others.length ? `<p class="bf-hint">Also in the file, kept as written: ${others.map(esc).join(', ')}.</p>` : ''}
      <p class="bf-credit">${esc(BRIEF_CREDIT.text)}: <a href="${esc(BRIEF_CREDIT.href)}" target="_blank" rel="noopener">the skill</a>.</p>
      </div>${goDocHTML()}`;
  }

  function formPatch(form) {
    const f = new FormData(form);
    const p = {};
    for (const k of ['stem', 'text', 'importance', 'ask', 'needs', 'by', 'status']) if (f.has(k)) p[k] = String(f.get(k) || '');
    // A default chosen in a list is not written (it shows as the default anyway).
    if (p.importance === 'normal') p.importance = '';
    if (p.status === 'pending' && form.dataset.editForm !== 'know') p.status = '';
    if (f.has('questions')) p.questions = String(f.get('questions') || '').split(/\r?\n/);
    return p;
  }

  async function onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b || !el.contains(b)) return;
    const act = b.dataset.act;
    if (act === 'start') { const r = await startBriefFile(root); line = r.ok ? 'A blank brief is ready. Fill in what you know.' : r.reason; await load(); return; }
    if (act === 'start-results') { const r = await startResultsFile(root); line = r.ok ? 'results.csv is ready, with its first line. Add a line for each result.' : r.reason; await load(); return; }
    if (act === 'phone') {
      const rows = results?.parsed?.rows || [];
      const r = await savePhoneFile(root, phoneFileHTML(doc, rows, { now: now(), withIds: ids }));
      // (2026-12-02) The PDF beside it: Google Drive shows a PDF as a page on a phone; an .html file it may show as code.
      const p = r.ok ? phoneFilePDF(doc, rows, { now: now(), withIds: ids, page }) : null;
      const rp = p ? await savePhonePDF(root, p.pdf) : null;
      line = !r.ok ? r.reason
        : `Saved Data/Health/${PHONE_PDF} and ${PHONE_FILE}: copies with no buttons and nothing to load, for your phone. `
          + 'If your Nimrod folder is in Google Drive, they get there by themselves (open the PDF there); otherwise send one to '
          + 'yourself. Save again after a change: the copies do not update.'
          + (!rp?.ok ? ` The PDF could not be saved: ${rp?.reason || 'unknown'}.` : '')
          + (p?.lost ? ` ${p.lost} character${p.lost === 1 ? '' : 's'} could not be written in the PDF and show as "?"; the .html copy has them.` : '');
      paint(); return;
    }
    if (act === 'pdfpage') { page = PDF_PAGES[b.value] ? b.value : 'phone'; return; }
    if (act === 'print') { try { doc0.defaultView?.print?.(); } catch { /* no printer here */ } return; }
    if (act === 'ids') { ids = !!b.checked; paint(); return; }
    if (act === 'all') { showAll = !showAll; paint(); return; }
    if (act === 'cancel') { editing = null; paint(); return; }
    if (act === 'edit') { editing = itemsOf(doc, b.dataset.key)[Number(b.dataset.i)] || null; paint(); return; }
    if (act === 'add') { editing = `new:${b.dataset.key}`; paint(); }
  }
  async function onSubmit(e) {
    const form = e.target.closest('[data-edit-form]');
    if (!form) return;
    e.preventDefault();
    const key = form.dataset.editForm;
    const patch = formPatch(form);
    if (typeof editing === 'string') {
      if (!patch.stem && !patch.text) { editing = null; paint(); return; }
      addItem(doc, key, { ...patch, added: now().toISOString().slice(0, 10) });
      await save('Added.');
    } else if (editing) {
      setItem(doc, editing, patch);
      await save('Saved.');
    }
  }
  el.addEventListener('click', onClick);
  el.addEventListener('change', (e) => { if (e.target?.dataset?.act === 'ids' || e.target?.dataset?.act === 'pdfpage') onClick(e); });
  el.addEventListener('submit', onSubmit);
  await load();
  return {
    reload: load,
    destroy() { torn = true; el.removeEventListener('click', onClick); el.removeEventListener('submit', onSubmit); el.innerHTML = ''; },
    state: () => ({ found: !!read?.found, hash: read?.hash || '', editing: !!editing, line }),
  };
}

/** The page's look, screen and print. The print shows only the Go doc: no buttons, no credit (the GG gate's change 8). */
export const BRIEF_CSS = `
.bf-screen{max-width:46rem;margin:0 auto;padding:24px 16px 48px}
.bf-screen h1{margin:0 0 .3em;font-size:1.6rem}
.bf-sec{background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:14px 16px;margin:14px 0}
.bf-sec h2{margin:0;font-size:1.15rem}
.bf-hint,.bf-lead,.bf-credit{color:var(--text-soft);margin:.3em 0 .6em}
.bf-list{list-style:none;margin:0 0 8px;padding:0}
.bf-item{padding:8px 0;border-top:1px solid var(--border)}
.bf-item:first-child{border-top:0}
.bf-item.is-done>div:first-child{text-decoration:line-through;color:var(--text-muted)}
.bf-empty{color:var(--text-muted)}
.bf-tags{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0}
.bf-tag{font-size:.85rem;border:1px solid var(--border);border-radius:999px;padding:0 8px}
.bf-high{border-color:var(--accent-warm-deep);font-weight:700}
.bf-qs{margin:4px 0 4px 1.2em;padding:0}
.bf-btn{font:inherit;min-height:44px;padding:8px 14px;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text);cursor:pointer}
.bf-small{min-height:36px;padding:4px 10px;font-size:.9rem;margin-top:4px}
.bf-primary{background:var(--link);color:#fff;border-color:var(--link);font-weight:700}
.bf-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.bf-check{display:flex;gap:6px;align-items:center}
.bf-edit{display:grid;gap:8px;padding:6px 0}
.bf-field{display:grid;gap:2px;font-size:.92rem}
.bf-field input,.bf-field select,.bf-field textarea{font:inherit;padding:8px;border:1px solid var(--border);border-radius:8px;background:var(--surface);color:var(--text)}
.bf-line{padding:8px 12px;border-radius:10px;background:var(--surface);border:1px solid var(--border)}
.bf-warn{border-color:var(--accent-warm-deep)}
.bf-result{margin:8px 0}
.bf-result summary{cursor:pointer;min-height:36px;padding:4px 0}
.bf-chart{color:var(--link);max-width:30rem}
.bf-table{border-collapse:collapse;font-size:.92rem;margin:6px 0}
.bf-table th,.bf-table td{border-bottom:1px solid var(--border);padding:4px 10px 4px 0;text-align:left}
.bf-item.is-out strong{text-decoration:underline}
.bf-godoc{display:none}
@media print{
  body{background:#fff;color:#000}
  .bf-screen{display:none}
  .bf-godoc{display:block;font-size:13pt}
  .bf-godoc h1{font-size:18pt;margin:0 0 8pt}
  .bf-godoc table{width:100%;border-collapse:collapse}
  .bf-godoc th,.bf-godoc td{border:1px solid #000;padding:6pt 8pt;text-align:left;vertical-align:top}
  .bf-godoc th{width:32%}
  .bf-godoc td{height:1.6em}
  .bf-asof{font-size:16pt;font-weight:700;margin-top:10pt}
}
`;
