// brief_open.js -- THE PATIENT BRIEF WITH ITS FOLDER CHOICE, wherever it is shown (2026-12-14).
//
// Mike, 2026-12-14: "I have no idea where to get to the brief page or the folder picker without typing in the address
// directly... These need to be in modules if they aren't already." So the same thing - which folder the health files are
// in, the two ways to choose it, and the brief itself (brief_page.js) - is drawn by this one function, used by the
// Patient brief MODULE (modules/brief.js, placed from the library like any panel) and by brief.html. One version
// (test_one_version.py's rule): the page no longer has its own copy.
//
// NOTHING HERE WAITS ON ANYBODY: no folder, or one the browser wants allowed again, is a line and a button in the panel;
// the rest of the screen carries on. Nothing is sent anywhere (health_folder.js, health_brief_file.js).

import { mountBriefPage } from './brief_page.js';
import { available, allowAgain, pickRoot, handleStore } from './user_folders.js';
import { rememberedHealth, healthArg, healthWhere, pickHealthFolder, forgetHealthFolder, modeFor } from './health_folder.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * Draw the brief and its folder choice into `el`. -> { ready, destroy, state() }.
 * `view` (the window: its folder picker), `store` (where the handles are remembered) and `mountBrief` are seams for a suite.
 */
export function mountBriefWithFolder(el, { view = el?.ownerDocument?.defaultView || null, store = handleStore(),
  mountBrief = mountBriefPage, title = 'Patient brief' } = {}) {
  const doc = el.ownerDocument;
  let had = { own: null, root: null };
  let page = null, torn = false, stage = 'opening';
  el.innerHTML = '';
  const strip = doc.createElement('p'); strip.className = 'bf-line bf-where'; strip.hidden = true; strip.setAttribute('data-bf-where', '');
  const body = doc.createElement('div');
  el.append(strip, body);
  const canPick = () => available(view);

  function paintStrip() {
    const w = healthWhere(had);
    strip.hidden = w.kind === 'none';   // nothing chosen: the panel itself asks, once
    strip.innerHTML = `${esc(w.words)} ${canPick() ? '<button type="button" class="n-btn bf-btn bf-small" data-walk-skip data-bf-pick-health>Choose a health folder</button>' : ''}`
      + (w.kind === 'own' && had.root ? ' <button type="button" class="n-btn bf-btn bf-small" data-bf-tree-health>Use the one in my Nimrod folder</button>' : '');
  }
  function ask(words, buttons) {
    stage = 'asking';
    try { page?.destroy(); } catch { /* gone */ } page = null;
    body.innerHTML = `<div class="bf-screen"><h1>${esc(title)}</h1><p>${words}</p>${buttons.map(([act, label], i) =>
      `<button type="button" class="n-btn bf-btn${i ? '' : ' bf-primary'}"${act === 'open' ? '' : ' data-walk-skip'} data-bf-${act}>${esc(label)}</button>`).join(' ')}<p class="bf-line" data-bf-said hidden></p></div>`;
  }
  const say = (t) => { const s = body.querySelector('[data-bf-said]') || strip; s.hidden = false; s.textContent = t; };

  async function open() {
    paintStrip();
    try { page?.destroy(); } catch { /* gone */ } page = null;
    body.innerHTML = '';
    stage = 'open';
    page = await mountBrief(body, { root: healthArg(had) });
    if (torn) { try { page?.destroy(); } catch { /* gone */ } }
  }

  async function start() {
    had = await rememberedHealth({ store });
    if (torn) return;
    paintStrip();
    if (!canPick()) {
      ask('This browser cannot open a folder on this computer, so it cannot reach the brief. Open it in Chrome or Edge on the '
        + 'computer your health folder is on. The brief itself is an ordinary text file, <code>brief.md</code>, in that folder.', []);
      return;
    }
    const handle = had.own || had.root;
    // Already allowed: straight in. Otherwise a press (the browser asks again only from one).
    try { if (handle && await handle.queryPermission?.({ mode: modeFor(had) }) === 'granted') { await open(); return; } } catch { /* ask below */ }
    if (handle) {
      ask(had.own ? 'The brief is kept in your health folder on this computer. Let Nimrod open it again.'
        : 'The brief is kept in your Nimrod folder on this computer. Let Nimrod open it again.',
      [['open', had.own ? 'Open my health folder' : 'Open my Nimrod folder']]);
      return;
    }
    ask('The brief is kept in a folder on this computer: the Health folder inside your Nimrod folder, or a health folder you '
      + 'already keep somewhere else. Choose one.', [['root', 'Choose my Nimrod folder'], ['pick-health', 'Choose a health folder']]);
  }

  async function onClick(e) {
    const b = e.target.closest?.('[data-bf-open], [data-bf-root], [data-bf-pick-health], [data-bf-tree-health]');
    if (!b || !el.contains(b)) return;
    try {
      if (b.hasAttribute('data-bf-open')) {
        if (await allowAgain(had.own || had.root, modeFor(had)) === 'granted') { await open(); return; }
        say('The browser did not allow it. Press again, and choose Allow.');
        return;
      }
      if (b.hasAttribute('data-bf-root')) { const r = await pickRoot({ view, store }); had = { own: null, root: r.handle }; await open(); return; }
      if (b.hasAttribute('data-bf-pick-health')) { had = { ...had, own: await pickHealthFolder({ view, store }) }; await open(); return; }
      if (b.hasAttribute('data-bf-tree-health')) { await forgetHealthFolder({ store }); await start(); }
    } catch (err) {
      say(err?.name === 'AbortError' ? 'No folder was chosen.' : String(err?.message || err));
    }
  }
  el.addEventListener('click', onClick);
  const ready = start().catch((err) => { say(String(err?.message || err)); });
  return {
    ready,
    state: () => ({ stage, where: healthWhere(had).kind, brief: page?.state?.() || null }),
    reload: () => start(),
    destroy() { torn = true; el.removeEventListener('click', onClick); try { page?.destroy(); } catch { /* gone */ } page = null; el.innerHTML = ''; },
  };
}
