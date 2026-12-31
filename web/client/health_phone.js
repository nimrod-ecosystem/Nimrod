// health_phone.js -- THE BRIEF FOR A PHONE: ONE SAVED PAGE WITH NO SCRIPTS (2026-12-02; note GA 2, row 2.263, second half).
//
// Mike, 2026-11-13: "So I can have any information and it's visualization on my phone anytime I might need it." The GA gate's
// change 10: the phone copy has NO scripts (a phone's file preview often runs none): plain HTML, its own small style, the test
// charts as static SVG. The GG gate's change 3: "as of <date>" in large type, because it is a copy and goes out of date.
// It is a VIEW of the brief and results.csv, made again each time it is saved; nobody edits it.
// WHERE IT GOES: `Data/Health/Brief for phone.html` in the person's own folder (brief_page.js writes it; no download dialog). A
// folder kept in Google Drive or synced to the phone carries it there; otherwise it is one file to send to yourself.
// Insurance and ID numbers: left out unless chosen, as on the printed Go doc (GA decision 4, suggested).
// Pure: text in, text out.

import { SECTIONS, itemsOf, itemView, sortItems, goDocRows, BRIEF_CREDIT } from './health_brief.js';
import { byTest, latestResults, rangeWord, resultSVG } from './health_results.js';

export const PHONE_FILE = 'Brief for phone.html';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STYLE = `
:root{--bg:#fff;--text:#0A3323;--text-muted:#5d7064;--border:#d9d6bd;--surface:#fff;--link:#105666}
@media (prefers-color-scheme: dark){:root{--bg:#10201a;--text:#eef3ea;--text-muted:#b3c2b6;--border:#3a4d43;--surface:#10201a;--link:#8fd0de}}
body{margin:0;padding:16px;background:var(--bg);color:var(--text);font:17px/1.5 -apple-system,Segoe UI,Roboto,sans-serif}
h1{font-size:1.4rem;margin:0}.asof{font-size:1.5rem;font-weight:800;margin:4px 0 14px}
h2{font-size:1.15rem;margin:20px 0 6px;border-bottom:2px solid var(--border)}
dl{margin:0}dt{font-weight:700;margin-top:8px}dd{margin:0}
ul{padding-left:1.1em;margin:0}li{margin:6px 0}
.tag{font-size:.85rem;border:1px solid var(--border);border-radius:999px;padding:0 7px;margin-left:4px}
.out{font-weight:800}
.chart{color:var(--link);margin:6px 0 14px}.chart svg{max-width:100%;height:auto}
table{border-collapse:collapse;font-size:.95rem}td,th{border-bottom:1px solid var(--border);padding:3px 10px 3px 0;text-align:left}
.foot{color:var(--text-muted);font-size:.85rem;margin-top:24px}
`;

/**
 * The phone page. `doc`: a parsed brief (health_brief.js). `results`: parsed results.csv rows ([]: none). -> a whole HTML file.
 * `now`: when it was made (the "as of" line). `withIds`: include insurance and ID numbers.
 * `asof`: the date in words, from the page that asks; without it, 2026-12-27. PURE.
 */
export function phoneFileHTML(doc, results = [], { now = new Date(), withIds = false, title = 'Patient brief', asof: said = '' } = {}) {
  const asof = said ? esc(said) : (now instanceof Date ? now : new Date(now)).toISOString().slice(0, 10);
  const info = goDocRows(doc, { withIds }).filter((r) => r.text);
  const parts = [];
  parts.push(`<h2>${esc(SECTIONS[0].title)}</h2>${info.length
    ? `<dl>${info.map((r) => `<dt>${esc(r.stem)}</dt><dd>${esc(r.text)}</dd>`).join('')}</dl>` : '<p>Nothing filled in yet.</p>'}`);
  const list = (key) => {
    const items = key === 'next' ? sortItems(itemsOf(doc, key)).filter((it) => itemView(it).status !== 'done') : itemsOf(doc, key);
    if (!items.length) return '';
    const s = SECTIONS.find((x) => x.key === key);
    return `<h2>${esc(s.title)}</h2><ul>${items.map((it) => {
      const v = itemView(it);
      const tags = [v.importance === 'high' ? '<span class="tag out">high</span>' : '', v.by ? `<span class="tag">by ${esc(v.by)}</span>` : '',
        v.ask ? `<span class="tag">ask: ${esc(v.ask)}</span>` : ''].join('');
      const qs = v.questions.length ? `<ul>${v.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>` : '';
      return `<li>${v.stem ? `<strong>${esc(v.stem)}:</strong> ` : ''}${esc(v.text)}${tags}${qs}</li>`;
    }).join('')}</ul>`;
  };
  parts.push(list('next'), list('know'));
  if (results.length) {
    const latest = latestResults(results);
    parts.push(`<h2>Test results</h2><ul>${latest.map((r) => {
      const w = rangeWord(r);
      const out = w === 'high' || w === 'low';
      return `<li><strong>${esc(r.test)}:</strong> ${esc(r.value)}${r.unit ? ` ${esc(r.unit)}` : ''}<span class="tag${out ? ' out' : ''}">${esc(w)}</span> ${esc(r.date)}</li>`;
    }).join('')}</ul>`);
    for (const g of byTest(results)) {
      parts.push(`<h3>${esc(g.test)}</h3><div class="chart">${resultSVG(g)}</div><table><tr><th>Date</th><th>Value</th><th>Range</th></tr>${
        [...g.rows].reverse().map((r) => `<tr><td>${esc(r.date)}</td><td>${esc(r.value)}${r.unit ? ` ${esc(r.unit)}` : ''}</td><td>${esc(rangeWord(r))}</td></tr>`).join('')}</table>`);
    }
  }
  parts.push(list('terms'), list('log'));
  return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}, as of ${asof}</title><style>${STYLE}</style></head><body>
<h1>${esc(title)}</h1><p class="asof">As of ${asof}</p>
${parts.filter(Boolean).join('\n')}
<p class="foot">A copy, made from the brief in the Nimrod folder; it does not update by itself. ${esc(BRIEF_CREDIT.text)}.</p>
</body></html>\n`;
}
