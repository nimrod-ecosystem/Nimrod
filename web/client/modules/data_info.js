// modules/data_info.js -- DATA INFO (type 'datainfo'): what the chosen data says, in words (2026-12-15).
//
// Mike, 2026-12-15, the data dashboard's bottom right: "Data info (pertinent information about/from the data)." It reads
// what the Data manager chose (data_hub.js) and says, for each thing in it: the latest value and whether it is out of
// its range, how many there are and over what dates, the lowest, highest and average. Out of range at the latest comes
// first, said in words ("high", "low"), never by a colour alone. Then where it came from: each table, its lines and
// its dates. A switch press reads the summary aloud.
//
// "Pertinent" is the person's to decide, so it starts with what most often matters (out of range now) and every series
// is listed under it; nothing is hidden. Nothing here reads a file or sends anything: it reads the page's hub.

import { registerModule } from '../module.js';
import { dataHub, tableWords, seriesLabel, emptyWords } from '../data_hub.js';
import { seriesStats, numWords } from '../data_table.js';

export const DI_TYPE = 'datainfo';
export const DI_CSS = `.di{height:100%;overflow:auto;box-sizing:border-box;padding:10px 12px 18px;color:var(--text)}
.di h2{font-size:1.05rem;margin:12px 0 6px}.di h2:first-child{margin-top:0}
.di-list{list-style:none;margin:0;padding:0}.di-list li{margin:4px 0}
.di-hint{color:var(--text-muted,inherit);font-size:.9rem}
.di-tag{font-size:.8rem;padding:0 6px;border-radius:6px;border:1px solid var(--border,currentColor);font-weight:700}
.di-btn{font:inherit;padding:6px 10px;border-radius:8px;border:1px solid var(--border,currentColor);background:var(--surface-alt,transparent);color:inherit;cursor:pointer}`;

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

export function mountDataInfo(el, { hub = dataHub(), say = () => {} } = {}) {
  let torn = false;
  function line(x) {
    const { s, st, label } = x;
    const latest = st.latest?.value != null ? withUnit(st.latest.value, s.unit) : (st.latest?.text || '');
    const range = st.min != null && st.count > 1 ? ` · lowest ${withUnit(st.min, s.unit)}, highest ${withUnit(st.max, s.unit)}, average ${withUnit(st.mean, s.unit)}` : '';
    const lw = st.latestWord === 'high' || st.latestWord === 'low' ? ` <span class="di-tag">${esc(st.latestWord)}</span>` : '';
    const outs = st.outOfRange ? ` · ${st.outOfRange} of ${st.count} out of range` : '';
    return `<li data-di-series="${esc(s.key)}"><strong>${esc(label)}:</strong> ${esc(latest)}${lw} <span class="di-hint">on ${esc(st.last)}`
      + ` · ${st.count} since ${esc(st.first)}${esc(range)}${esc(outs)}</span></li>`;
  }
  function paint() {
    if (torn) return;
    const v = hub.view();
    const empty = emptyWords(v);
    if (empty) { el.innerHTML = `<div class="di" data-di><p class="di-hint" data-di-empty>${esc(empty)}</p></div>`; return; }
    const m = infoModel(v);
    el.innerHTML = `<div class="di" data-di>
      <p data-di-head>${esc(`${m.series.length} thing${m.series.length === 1 ? '' : 's'}, ${m.count} line${m.count === 1 ? '' : 's'}, ${m.first} to ${m.last}.`)}</p>
      <button type="button" class="di-btn" data-di-act="say">Say it</button>
      <h2>Out of range at the latest</h2>${m.outNow.length ? `<ul class="di-list" data-di-out>${m.outNow.map(line).join('')}</ul>` : '<p class="di-hint" data-di-none>None.</p>'}
      <h2>Everything chosen</h2><ul class="di-list" data-di-all>${m.series.map(line).join('')}</ul>
      <h2>Where it came from</h2><ul class="di-list" data-di-tables>${m.tables.map((t) => `<li>${esc(tableWords(t.id))}: ${t.lines} line${t.lines === 1 ? '' : 's'}, ${esc(t.first)} to ${esc(t.last)}</li>`).join('')}</ul></div>`;
  }
  const sayNow = () => { try { say(infoWords(infoModel(hub.view()))); } catch (e) { console.error('datainfo: say', e); } };
  const onClick = (e) => { if (e.target.closest?.('[data-di-act="say"]')) sayNow(); };
  el.addEventListener('click', onClick);
  const off = hub.subscribe(() => paint());
  paint();
  return { say: sayNow, refresh: paint, destroy() { torn = true; off(); el.removeEventListener('click', onClick); el.innerHTML = ''; } };
}

registerModule(
  { type: DI_TYPE, title: 'Data info', core: 'new', dependsOn: 'local', importance: 'optional',
    alsoKnownAs: ['data', 'summary', 'statistics', 'stats', 'out of range', 'latest results'],
    description: 'What the data chosen in the Data manager says: the latest of each, what is out of its range, the lowest, '
      + 'highest and average, and where it came from.',
    settings: [] },
  (ctx) => {
    const { mount, bus } = ctx;
    let panel = null;
    return {
      init() {
        const style = mount.ownerDocument.createElement('style');
        style.textContent = DI_CSS;
        const box = mount.ownerDocument.createElement('div');
        box.style.height = '100%';
        mount.append(style, box);
        panel = mountDataInfo(box, { say: (t) => { if (ctx.output?.say) ctx.output.say(t, { source: DI_TYPE }); } });
        bus?.subscribe?.(`${DI_TYPE}/select`, () => panel?.say());
      },
      onResize() {},
      onHide() {},
      destroy() { try { panel?.destroy(); } catch { /* gone */ } panel = null; mount.innerHTML = ''; },
      __probe: () => ({ shown: !!mount.querySelector('[data-di-head]') }),
    };
  },
);
