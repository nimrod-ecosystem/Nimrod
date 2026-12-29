// save_as_view.js — THE BUTTONS FOR SAVE, SAVE AS, AND VERSIONS, the same wherever something can be saved (save_as.js; row 2.878, 2026-12-29, beta).
//
// The host draws `html()` in its own page and gives every press on a button whose name starts with "sv" to `act`. So the buttons are the host's own kind, and
// are in its Step through with the rest. A switch cannot type, so Save as comes with a name that is free, and two presses are enough.
import { escapeHtml as esc } from './card_face.js';
import { SHOWN, handOver } from './save_as.js';
import { cleanName, sameName, freeName } from './home_dashboard.js';

const SURE_MS = 5000;           // how long "Delete it?" waits: long enough to find the button again, short enough not to be left armed. A guess
const WHERE = Object.freeze({ ready: 'Versions are kept on this device and in your Nimrod folder, under Projects.',
  locked: 'Versions are kept on this device. Your Nimrod folder can’t be opened right now. Save asks for it again.', none: 'Versions are kept on this device only. Press Download to have one as a file.' });
const FOLDER_SAYS = Object.freeze({ saved: ' It is in your Nimrod folder too.', 'no-folder': '', 'not-allowed': ' It is on this device. Your Nimrod folder was not allowed, so it is not in there yet.',
  failed: ' It is on this device. It could not be put in your Nimrod folder. The next Save tries again.' });
export const when = (at) => { const d = new Date(at); return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })}, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`; };

/**
 * `saved`: createSaved(). `now()`: { id, name, thing } as it is. `others()`: the names that are taken. `goBack(thing, version)` and `saveAs(name)` give words to say.
 * `btn(act, label, more)` draws a button. `redraw()` when something here changed.
 */
// KEPT HERE: it is a shared part (register.py), and the Module Maker is the first to use it.
export function createSaveView({ saved, doc = document, now, others = () => [], goBack, saveAs, btn, redraw = () => {}, download = handOver }) {
  let of = null, list = null, where = 'none', note = '', sure = 0, timer = null, naming = null, all = false, busy = false, dead = false;
  const calm = () => { clearTimeout(timer); timer = null; sure = 0; };
  async function load() {
    const id = now().id;
    const got = await saved.list(id).catch(() => ({ versions: [], folder: 'none' }));
    if (dead || now().id !== id) return;
    list = got.versions; where = got.folder; redraw();
  }
  function follow() { const id = now().id; if (id === of) return; of = id; list = null; naming = null; all = false; calm(); load(); }
  const nameOf = (v) => `Version ${v.n}`;
  function html() {
    follow();
    const it = now(), rows = (list || []).slice(0, all ? undefined : SHOWN);
    return `<h3>Save</h3><p>Your work is kept as you go. Save adds a version you can go back to.</p>
      <div class="mk-row">${btn('sv:save', 'Save')}${btn('sv:as', 'Save as…', ` aria-expanded="${naming !== null}"`)}</div>
      ${naming === null ? '' : `<label class="mk-word"><span>The name of the new one</span><input type="text" data-svname maxlength="60" value="${esc(naming)}" autocomplete="off"></label><div class="mk-row">${btn('sv:asgo', 'Make it')}${btn('sv:asno', 'Cancel')}</div>`}
      <p role="status" data-svsaid>${esc(note)}</p>
      <h3>Versions</h3>${list === null ? '<p>Looking…</p>' : !list.length ? '<p>None saved yet.</p>' : rows.map((v) => { const n = nameOf(v), date = when(v.at);
    return `<div class="mk-row mk-kept"><span>${esc(n)}, ${esc(date)}${sameName(v.name, it.name) ? '' : `, as “${esc(v.name)}”`}</span>${btn(`sv:back:${v.at}`, 'Go back to it', ` aria-label="Go back to ${esc(n)}, ${esc(date)}"`)}${btn(`sv:file:${v.at}`, 'Download', ` aria-label="Download ${esc(n)}, ${esc(date)}"`)}${btn(`sv:drop:${v.at}`, sure === v.at ? 'Delete it?' : 'Delete', ` aria-label="${sure === v.at ? 'Press again to delete' : 'Delete'} ${esc(n)}, ${esc(date)}"`)}</div>`; }).join('')}
      ${(list || []).length > SHOWN ? `<div class="mk-row">${btn('sv:all', all ? 'Show fewer' : 'Show older ones')}</div>` : ''}<p>${WHERE[where]}</p>`;
  }
  const DO = {
    async save() {
      const it = now(), got = await saved.save(it.id, it.name, it.thing);
      note = got.same ? `Nothing is different since ${nameOf(got.same)}.` : `Saved as ${nameOf(got.version)}.${FOLDER_SAYS[got.folder] || ''}`;
    },
    as() { naming = naming === null ? freeName(now().name, [now().name, ...others()]) : null; note = ''; },
    asno() { naming = null; note = ''; },
    asgo() {
      const name = cleanName(naming);
      if (!name) { note = 'Give it a name first.'; return; }
      if ([now().name, ...others()].some((n) => sameName(n, name))) { note = `You already have one called “${name}”. Choose another name.`; return; }
      const say = saveAs(name); naming = null; note = say || '';
    },
    async back(at) { const v = list?.find((x) => x.at === at), thing = v && await saved.open(of, at); note = thing ? goBack(thing, v) : 'That version could not be read. It is still kept.'; },
    async file(at) { const f = await saved.file(of, at); if (f) { download(doc, f.name, f.text); note = `Downloaded “${f.name}”.`; } else note = 'That version could not be read. It is still kept.'; },
    async drop(at) {
      if (sure !== at) { calm(); sure = at; timer = setTimeout(() => { calm(); if (!dead) redraw(); }, SURE_MS); return; }
      calm(); const v = list?.find((x) => x.at === at); note = await saved.remove(of, at) ? `${v ? nameOf(v) : 'It'} is deleted.` : 'That could not be deleted.';
    },
    all() { all = !all; },
  };
  return {
    html, load, say(words) { note = words; },
    typed(v) { naming = v; },
    async act(what, arg) {
      if (busy || !Object.hasOwn(DO, what)) return;
      if (what !== 'drop') calm();
      busy = true;
      try { const p = DO[what](Number(arg)); if (p?.then) { await p; if (!dead && ['save', 'drop'].includes(what) && !sure) await load(); } }
      catch (err) { note = err?.message || 'That did not work.'; }
      busy = false; if (!dead) redraw();
    },
    destroy() { dead = true; calm(); },
  };
}
