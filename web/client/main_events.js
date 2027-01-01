// main_events.js -- THE MAIN EVENTS SOMEBODY MARKS UNDER THE HEALTH CHART (row 2.870, 2027-01-01, beta).
//
// Mike: "it could have like the key points marked ... under the bottom, it could show like the things I was talking about".
// NOTHING HERE DECIDES WHAT WAS IMPORTANT. Tables hold visits and procedures, and nothing in them says which ones mattered; picking them by their
// words would be a guess about somebody's life. So a person types them, or marks a visit or procedure the chart already shows.
//
// KEPT IN THIS BROWSER, beside the picks (user_folders.js handleStore): not sent to the site, and not written into anybody's records. THE COST, SAID
// IN THE PANEL: another device does not have them, and clearing this browser's data takes them away.
import { handleStore } from './user_folders.js';

export const EVENTS_KEY = 'data:main-events';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const real = (d) => DAY.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const TITLE_MAX = 80;      // one line under a chart; longer belongs in a note

/** What was kept, as a clean list in order of day: [{ id, day, title }]. PURE. */
export function cleanEvents(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map((e) => ({ day: String(e?.day || ''), title: String(e?.title || '').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX) }))
    .filter((e) => { const k = `${e.day}|${e.title.toLowerCase()}`; if (!real(e.day) || !e.title || seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.title.localeCompare(b.title))).map((e) => ({ ...e, id: `${e.day}|${e.title.toLowerCase()}` }));
}

/** -> { load(), add(day, title) -> '' or why not, remove(id) }. Each tells `onList(list)`. Reads again before it writes: two tabs may be open. */
export function createMainEvents({ store = handleStore(), onList = () => {} } = {}) {
  const read = async () => cleanEvents(await store.get(EVENTS_KEY));
  async function change(fn) {
    try {
      const next = cleanEvents(fn(await read()));
      const kept = await store.put(EVENTS_KEY, next.map(({ day, title }) => ({ day, title })));
      if (kept === false || kept?.ok === false) throw new Error('not kept');
      onList(next);
      return '';
    } catch { return 'This browser did not keep it, so nothing was changed.'; }
  }
  return {
    async load() { try { onList(await read()); } catch { /* nothing kept here */ } },
    async add(day, title) {
      if (!real(String(day))) return 'Choose the day first.';
      if (!String(title || '').trim()) return 'Type a few words for it.';
      return change((l) => [...l, { day, title }]);
    },
    remove: (id) => change((l) => l.filter((e) => e.id !== id)),
  };
}

/** Where each event's words go under the chart: [{ x, row, side, words }], `words` '' when there is no room in `most` rows (its mark is still there,
 *  and pressing it says it). Words go right of the mark, or left when that is where the room is. PURE. */
export function layEvents(events, { x0, x1, xOf, most = 3, px = 6.3 }) {
  const taken = Array.from({ length: most }, () => []);
  const marks = events.map((e) => xOf(e.day)), out = events.map((e, i) => ({ ...e, x: marks[i], row: 0, side: 'right', words: '' }));
  // Another mark, or the line down from it to its own words, never stands between a mark and its words: two days close together read as each
  // other's. One whose words are already in a higher row has no line this far down. (A mark is 7 wide each way; the line under it is thin.)
  const clear = (r, a, b, own) => marks.every((m, i) => i === own || m + (r ? 2 : 7) < Math.min(a, marks[own]) || m - (r ? 2 : 7) > Math.max(b, marks[own]) || (out[i].words && out[i].row < r));
  const free = (r, a, b, own) => a >= x0 - 4 && b <= x1 + 36 && taken[r].every(([p, q]) => b < p || a > q) && clear(r, a, b, own);
  // Twice: the second time, more words have their row, and the ones left out may fit.
  for (const pass of [1, 2]) events.forEach((e, i) => {
    if (pass === 2 && out[i].words) return;
    const x = marks[i], w = e.title.length * px + 4;
    for (let r = 0; r < most; r += 1) {
      // A line down to a lower row would go through words already there.
      if (r && taken.slice(0, r).some((row) => row.some(([p, q]) => x > p && x < q))) continue;
      for (const [side, a, b] of [['right', x + 9, x + 9 + w], ['left', x - 9 - w, x - 9]]) if (free(r, a, b, i)) { taken[r].push([a - 4, b + 4]); out[i] = { ...out[i], row: r, side, words: e.title }; return; }
    }
  });
  return out;
}

/** Lines of the tables that name a medicine in their words: what each dot on a medicine's row stands for. Only the whole name counts, a line of a
 *  medicine table is not a note, and what the words say of it is not worked out: a person reads them. -> [{ when, text, table }]. PURE. */
export function notesNaming(rows, name, ownKeys = new Set()) {
  const n = String(name || '').trim();
  if (n.length < 4) return [];      // shorter names are found inside abbreviations
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu');
  const out = [], seen = new Set();
  for (const r of rows) {
    if (ownKeys.has(r) || r.value != null || r.dose != null || /^(med|drug|prescription|rx)/i.test(String(r.kind || '').trim())) continue;
    const text = [r.what, r.text, r.note].filter(Boolean).join('. ');
    const k = `${r.when}|${text}`;
    if (!r.when || !re.test(text) || seen.has(k)) continue;
    seen.add(k); out.push({ when: r.when, text, table: r.table });
  }
  return out.sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : 0));
}
