// main_events.js -- THE MAIN EVENTS SOMEBODY MARKS UNDER THE HEALTH CHART (row 2.870, 2027-01-01, beta).
//
// Mike: "it could have like the key points marked ... under the bottom, it could show like the things I was talking about".
// NOTHING HERE DECIDES WHAT WAS IMPORTANT. Tables hold visits and procedures, and nothing in them says which ones mattered; picking them by their
// words would be a guess about somebody's life. So a person types them, or marks a visit or procedure the chart already shows.
//
// KEPT IN THIS BROWSER, beside the picks (user_folders.js handleStore): not sent to the site, and not written into anybody's records. THE COST, SAID
// IN THE PANEL: another device does not have them, and clearing this browser's data takes them away. So they can be saved to a file where the person
// says, and loaded back. It is a .json file and not a table: a .csv put in a health or data folder would be read back as somebody's records.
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
    /** Adds the ones that are not here yet; none is taken away or changed. -> what to say. */
    async addAll(list) {
      const more = cleanEvents(list);
      if (!more.length) return 'There are no main events in that file.';
      let before = 0, after = 0;
      const bad = await change((l) => { before = l.length; after = cleanEvents([...l, ...more]).length; return [...l, ...more]; });
      return bad || (after === before ? 'Every main event in that file is already here.' : `Added ${after - before} from the file.${after - before < more.length ? ' The rest were already here.' : ''}`);
    },
    remove: (id) => change((l) => l.filter((e) => e.id !== id)),
  };
}

const FILE_KIND = 'nimrod main events';
const TYPES = [{ description: 'Main events', accept: { 'application/json': ['.json'] } }];
const stopped = (err) => err?.name === 'AbortError';
/** Writes them to a file where the person says, or to the downloads folder in a browser that cannot ask. -> what to say. */
export async function saveEventsFile(events, { view, now = new Date() }) {
  const name = `main_events_${now.toISOString().slice(0, 10)}.json`, n = `${events.length} main event${events.length === 1 ? '' : 's'}`;
  const text = `${JSON.stringify({ kind: FILE_KIND, events: cleanEvents(events).map(({ day, title }) => ({ day, title })) }, null, 2)}\n`;
  try {
    if (typeof view.showSaveFilePicker === 'function') {
      const file = await view.showSaveFilePicker({ suggestedName: name, types: TYPES });
      const w = await file.createWritable();
      await w.write(text); await w.close();
      return `Saved ${n} to ${file.name || name}.`;
    }
    const a = view.document.createElement('a'), url = view.URL.createObjectURL(new view.Blob([text], { type: 'application/json' }));
    a.href = url; a.download = name; a.click();
    setTimeout(() => view.URL.revokeObjectURL(url), 10000);      // after the browser has begun to read it
    return `${n} sent to this browser’s downloads as ${name}.`;
  } catch (err) { return stopped(err) ? 'No file was chosen, so nothing was saved.' : 'The file could not be written. Nothing here was changed.'; }
}
/** -> { list } from a file the person picks, or { words } saying why not. */
export async function openEventsFile({ view }) {
  try {
    let file = null;
    if (typeof view.showOpenFilePicker === 'function') file = await (await view.showOpenFilePicker({ types: TYPES }))[0].getFile();
    else file = await new Promise((done) => { const i = view.document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = () => done(i.files[0] || null); i.oncancel = () => done(null); i.click(); });
    if (!file) return { words: 'No file was chosen.' };
    const got = JSON.parse(await file.text());
    return got?.kind === FILE_KIND && Array.isArray(got.events) ? { list: got.events } : { words: 'That is not a file of main events saved here.' };
  } catch (err) { return { words: stopped(err) ? 'No file was chosen.' : 'That file could not be read as main events.' }; }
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
