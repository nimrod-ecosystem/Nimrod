// chart_line.js: ONE LINE (OR BARS) OVER TIME, as a picture. Charts, Stranded and the weather draw with it. Taken out of modules/charts.js
// (row 2.953) so that a panel with one small graph does not load the whole Charts module to draw it.
// The picture is `aria-hidden`: whoever draws it says the same thing in words beside it.
import { SERIES_TOKENS } from './play_charts.js';
import { esc } from './esc.js';

export const pc = (i) => `var(--pc-${i + 1}, var(${SERIES_TOKENS[i % SERIES_TOKENS.length]}))`;

const clip = (s, n = 42) => { const t = String(s || ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };      // the whole name is in the table beside it

/** Bars, longest is full width. `numbered: false`: a comparison, not a ranking - no numbers, a 0 has its row, and `on` marks one.
 *  `say`: a row's value in words, with `valW` the room for it. */
export function barSvg(rows, { numbered = true, valW = 64 } = {}) {
  const list = (rows || []).filter((r) => r && (r.value > 0 || !numbered));
  if (!list.length) return '';
  const W = 640, rowH = 68, pad = 6;
  const max = Math.max(1, ...list.map((r) => r.value));
  const H = list.length * rowH + pad;
  const body = list.map((r, i) => {
    const y = pad + i * rowH;
    const w = Math.max(4, ((W - valW - 4) * r.value) / max);
    return `<text x="0" y="${y + 22}" class="pc-svg-label">${esc(clip(numbered ? `${i + 1}. ${r.label}` : r.label))}</text>`
      + `<rect x="0" y="${y + 32}" width="${w.toFixed(1)}" height="26" rx="4" ${numbered || r.on ? `fill="${pc(0)}"` : `fill="none" stroke="${pc(0)}" stroke-width="3"`} class="pc-bar"/>`
      + `<text x="${(w + 8).toFixed(1)}" y="${y + 54}" class="pc-svg-value">${esc(r.say ?? r.value)}</text>`;
  }).join('');
  return `<svg class="pc-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMinYMin meet" aria-hidden="true" focusable="false">${body}</svg>`;
}

/**
 * `series.buckets`: [{ label, value }]; a null value is a gap. With nothing else said: 640 x 280, from 0 to the highest.
 * `w`, `h`: the size in px it will be shown at, so its words are not shrunk with it. `min`, `max`, `ticks`: the scale. `unit`: after each number
 * on it. `names`: about how many names fit along the bottom. `bars`: bars in place of the line. `marks`: [{ i, label }], a line up through
 * the picture with a word at its top (a new day).
 */
export function lineSvg(series, { w: W = 640, h: H = 280, min = 0, max = null, ticks = null, unit = '', names = 6, bars = false, marks = [] } = {}) {
  const b = series?.buckets || [];
  if (!b.length) return '';
  const padL = 52, padR = 20, padT = marks.length ? 30 : 16, padB = 42;
  const iw = W - padL - padR, ih = H - padT - padB;
  const top = max ?? Math.max(1, ...b.map((x) => x.value)), span = (top - min) || 1;
  const xAt = (i) => (bars ? padL + (iw * (i + 0.5)) / b.length : padL + (b.length === 1 ? iw / 2 : (iw * i) / (b.length - 1)));
  const yAt = (v) => padT + ih - (ih * (v - min)) / span;
  const grid = (ticks || [...new Set([0, Math.round(top / 2), top])]).map((v) => `<line x1="${padL}" y1="${yAt(v).toFixed(1)}" x2="${W - padR}" y2="${yAt(v).toFixed(1)}" class="pc-grid"/>`
    + `<text x="${padL - 10}" y="${(yAt(v) + 7).toFixed(1)}" class="pc-svg-axis" text-anchor="end">${v}${esc(unit)}</text>`).join('')
    + marks.map((m) => `<line x1="${xAt(m.i).toFixed(1)}" y1="${padT - 8}" x2="${xAt(m.i).toFixed(1)}" y2="${padT + ih}" class="pc-grid pc-mark"/>`
      + `<text x="${xAt(m.i).toFixed(1)}" y="${padT - 12}" class="pc-svg-axis" text-anchor="${m.i > b.length * 0.85 ? 'end' : 'middle'}">${esc(m.label)}</text>`).join('');
  const every = b.length <= Math.min(8, names + 2) ? 1 : Math.ceil(b.length / names);
  // A date under the last dot is wider than the room beside it (padR), so it ends at the edge.
  const ends = (x, i) => i > 0 && i === b.length - 1 && String(x.label).length > 4;
  // The last one is always named, so a name just before it is left out: they would be on top of each other.
  const xl = b.map((x, i) => (((i % every === 0 && b.length - 1 - i >= every * 0.7) || i === b.length - 1)
    ? `<text x="${ends(x, i) ? W : xAt(i).toFixed(1)}" y="${H - 8}" class="pc-svg-axis" text-anchor="${ends(x, i) ? 'end' : 'middle'}">${esc(x.label)}</text>` : '')).join('');
  const has = b.map((x, i) => [x, i]).filter(([x]) => x.value != null);
  let drawn;
  if (bars) {
    const wide = Math.max(2, (iw / b.length) * 0.72);
    drawn = has.map(([x, i]) => `<rect x="${(xAt(i) - wide / 2).toFixed(1)}" y="${Math.min(yAt(x.value), yAt(min) - 2).toFixed(1)}" width="${wide.toFixed(1)}" height="${Math.max(2, yAt(min) - yAt(x.value)).toFixed(1)}" rx="2" fill="${pc(0)}" class="pc-bar"/>`).join('');
  } else {
    const pts = has.map(([x, i]) => `${xAt(i).toFixed(1)},${yAt(x.value).toFixed(1)}`).join(' ');
    // `pc-edge`: a wider line under it, not drawn unless a stylesheet gives it a color, for a picture with no panel behind it.
    drawn = `<polyline points="${pts}" fill="none" stroke="none" stroke-width="9" stroke-linejoin="round" class="pc-edge"/><polyline points="${pts}" fill="none" stroke="${pc(0)}" stroke-width="3" stroke-linejoin="round" class="pc-line"/>`
      + has.map(([x, i]) => `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(x.value).toFixed(1)}" r="${b.length > 30 ? 3 : 5}" fill="${pc(0)}"/>`).join('');
  }
  return `<svg class="pc-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">${grid}${xl}${drawn}</svg>`;
}
