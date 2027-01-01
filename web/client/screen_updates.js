// screen_updates.js: "NEW VERSIONS OF THE SITE", on My dashboards, Devices (Mike, 2026-12-31: "reload every device from here").
//
// One place for all of it: the button ("Reload all when idle", the same press as on a dashboard), which screens have the new version and which
// did not answer, and whether screens do it by themselves at night. The rules are in web/server/screen_updates.py and screen_idle.js.
// Above "Screens on this account" (account_screens.js), and its own block, because browsers that only signed in are in this list and not
// in that one: they have no code to rename or remove.
//
// WHILE A PRESS IS BEING ANSWERED the list is read again every LOOK_MS, for WATCH_MS at most, and only while the page is in sight. Any
// other time it is read once, when the page opens.
import { authHeaders } from './auth.js';
import { agoWords } from './account_screens.js';

export const LOOK_MS = 10 * 1000;          // a reload takes a Pi most of a minute, so sooner tells nobody anything
export const WATCH_MS = 15 * 60 * 1000;    // past this what is left is in use or off, and "Look again" is there
const URL_ = '/api/me/reload';

export const AUTO_OPTIONS = Object.freeze([
  { value: 'off', label: 'No screens' },
  { value: 'paired', label: 'Screens added with a code' },
  { value: 'all', label: 'Every screen and browser with a dashboard open' },
]);
/** 0 is midnight, 12 is noon. PURE. */
export const hourWords = (h) => (h === 0 ? 'midnight' : h === 12 ? 'noon' : `${h % 12} ${h < 12 ? 'AM' : 'PM'}`);

const WAITS = Object.freeze({
  playing: 'Waiting: it is playing something, and reloads when that stops',
  use: 'Waiting: somebody is using it, or it has a question up. It reloads after',
  turn: 'Waiting for its turn. They reload one at a time',
});
/** One screen's line: `{ text, bad, now }`; `now`: "Reload now" would change something. PURE. */
export function stateWords(s) {
  const ago = Number.isFinite(s?.ago) ? agoWords(s.ago * 1000) : '';
  // A dashboard that stopped asking the site. A screen on a wall should not; a browser somebody closed is nothing to look into.
  const quiet = Number.isFinite(s?.quiet) ? agoWords(s.quiet * 1000) : '';
  if (quiet && s.state !== 'silent' && s.state !== 'lost') {
    return s.paired
      ? { text: `Stopped answering. Last heard from ${quiet}. Its page may have crashed, or it is off: go and look, and press Reload on it`, bad: true }
      : { text: `Not open now. Last heard from ${quiet}${s.state === 'new' ? ', on the newest version' : ''}`, bad: false };
  }
  switch (s?.state) {
    case 'new': return { text: 'Done. It has the newest version', bad: false };
    case 'waiting': return { text: WAITS[s.wait] || 'In use, or playing something. It reloads after', bad: false, now: s.wait === 'playing' };
    case 'going': return { text: 'Reloading now', bad: false };
    case 'lost': return { text: 'Went to reload and did not come back. Its page may have crashed: go and look, and press Reload on it', bad: true };
    case 'old': return { text: `Has an older version${ago ? `. It last opened its dashboard ${ago}` : ''}`, bad: false };
    case 'silent': return { text: ago ? `Did not answer. It last opened its dashboard ${ago}. It may be off, asleep, or crashed: go and look`
      : 'Did not answer. It is off, or its page is from before screens could be asked. Reload it once by hand, and it answers from then on', bad: true };
    default: return { text: 'Has not said which version it has. It says so the next time its dashboard opens', bad: false };
  }
}
/** "2 of 3 screens have the newest version." PURE. */
export const countWords = (list) => (list.length ? `${list.filter((s) => s.state === 'new').length} of ${list.length} ${list.length === 1 ? 'screen has' : 'screens have'} the newest version.` : '');

const CSS = `
.su{margin:0 0 22px}
.su ul{list-style:none;margin:10px 0;padding:0;display:grid;gap:6px}
.su li{display:flex;flex-wrap:wrap;gap:2px 12px;padding:8px 12px;border:1px solid var(--border,#ccc);border-radius:10px}
.su li b{overflow-wrap:anywhere}
.su li span{color:var(--text-soft,#555)}
.su li[data-bad]{border-left:6px solid var(--accent-warm-deep,#8a3b12)}
.su li[data-bad] span{color:var(--text,#222);font-weight:600}
.su-row{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin:8px 0}
.su label{min-width:0;max-width:100%;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.su select{min-width:0;font:inherit;padding:8px;min-height:44px;max-width:100%}
.su button{min-height:44px}
.su h3{margin:14px 0 0;font-size:1.05em;overflow-wrap:anywhere}
.su summary{min-height:44px;display:list-item;padding:10px 0;box-sizing:border-box;cursor:pointer}
.su [data-su-people] label{min-height:44px;overflow-wrap:anywhere}
.su [data-su-people] input{width:24px;height:24px;flex:none}
`;

export function mountScreenUpdates(root, { fetchImpl = (...a) => globalThis.fetch(...a), user = null, headers = () => authHeaders(user), now = () => Date.now(),
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (t) => clearTimeout(t), inSight = () => root.ownerDocument.visibilityState !== 'hidden' } = {}) {
  const doc = root.ownerDocument;
  if (!doc.getElementById('screen-updates-style')) { const st = doc.createElement('style'); st.id = 'screen-updates-style'; st.textContent = CSS; doc.head.append(st); }
  root.innerHTML = `<section class="as su" aria-labelledby="su-h" data-screen-updates>
    <h2 id="su-h">New versions of the site</h2>
    <p class="as-intro">A dashboard keeps the version it opened with until it reloads. Each one waits until nobody is using it and its music stops,
      one screen at a time.</p>
    <div class="su-row"><button type="button" class="h-btn h-primary" data-su-all>Reload all when idle</button>
      <button type="button" class="h-btn h-quiet" data-su-look>Look again</button></div>
    <div class="h-msg" data-su-msg role="status" aria-live="polite"></div>
    <ul data-su-list></ul>
    <div data-su-others></div>
    <p class="as-foot">This list has the screens signed in to this account. One signed in as somebody else joins it when that person allows it, on
      this page of their own login.</p>
    <details data-su-let hidden><summary>Who else may reload my screens (beta)</summary>
      <p class="as-foot">When they press Reload all when idle, your screens reload too, once nobody is using them. They also see your screens’
        names, and whether each one is in use, playing something, or not answering. Nobody can until you turn them on here.</p>
      <div data-su-people></div></details>
    <div class="su-row" data-su-auto-row hidden>
      <label>Update by themselves at night <select data-su-auto>${AUTO_OPTIONS.map((o) => `<option value="${o.value}">${o.label}</option>`).join('')}</select></label>
      <label data-su-hour-row>starting at <select data-su-hour>${[...Array(24).keys()].map((h) => `<option value="${h}">${hourWords(h)}</option>`).join('')}</select></label>
    </div>
    <p class="as-foot" data-su-note hidden>Only when there is a new version and nobody is using the screen, and never on one that
      shows a talking board, has a question up, or has do not disturb on. If one does not come back, the others wait until the next
      night. A screen’s own choice, in its settings, comes first.</p>
  </section>`;
  const el = (s) => root.querySelector(s);
  const say = (t, bad = false) => { el('[data-su-msg]').textContent = t; el('[data-su-msg]').classList.toggle('bad', bad); };
  let timer = null, until = 0, dead = false, shown = null;

  async function call(method, path = '', body = null) {
    const r = await fetchImpl(`${URL_}${path}`, { method, cache: 'no-store', credentials: 'same-origin', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(headers() || {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!r.ok) throw Object.assign(new Error(`${path || 'reload'}: ${r.status}`), { status: r.status });
    return r.json();
  }
  function paint(d) {
    const list = Array.isArray(d.screens) ? d.screens : [], others = Array.isArray(d.others) ? d.others : [], people = Array.isArray(d.people) ? d.people : [];
    const lines = (all, mine) => all.map((s) => {
      const li = doc.createElement('li'), b = doc.createElement('b'), sp = doc.createElement('span'), w = stateWords(s);
      li.dataset.state = s.state; if (w.bad) li.dataset.bad = '';
      b.textContent = s.name; sp.textContent = w.text;
      li.append(b, sp);
      if (w.now && mine && d.can_change !== false) {
        const go = doc.createElement('button');
        go.type = 'button'; go.className = 'h-btn h-quiet'; go.dataset.suNow = s.id;
        go.textContent = 'Reload now, and stop what it plays';
        go.setAttribute('aria-label', `Reload ${s.name} now, and stop what it plays`);
        go.addEventListener('click', () => reloadOne(s, go));
        li.append(go);
      }
      return li;
    });
    el('[data-su-list]').replaceChildren(...lines(list, true));
    el('[data-su-others]').replaceChildren(...others.flatMap((o) => {
      const h = doc.createElement('h3'), ul = doc.createElement('ul');
      h.textContent = `${o.name}: screens on their own login`;
      ul.append(...lines(o.screens || [], false));
      if (!ul.children.length) ul.textContent = 'No dashboard of theirs has said it is open yet.';
      return [h, ul];
    }));
    el('[data-su-let]').hidden = !people.length || d.can_change === false;
    // Not redrawn under somebody's finger: only when who is there, or what is on, is different.
    const key = JSON.stringify(people);
    if (key !== shown) {
      shown = key;
      el('[data-su-people]').replaceChildren(...people.map((p) => {
        const la = doc.createElement('label'), box = doc.createElement('input'), t = doc.createElement('span');
        box.type = 'checkbox'; box.checked = p.on === true; box.dataset.suLet = p.link; t.textContent = p.name;
        box.addEventListener('change', () => letThem(p, box));
        la.append(box, t);
        return la;
      }));
    }
    el('[data-su-auto-row]').hidden = el('[data-su-note]').hidden = d.can_change === false;
    if (doc.activeElement !== el('[data-su-auto]')) el('[data-su-auto]').value = d.auto;
    if (doc.activeElement !== el('[data-su-hour]')) el('[data-su-hour]').value = String(d.hour);
    el('[data-su-hour-row]').hidden = d.auto === 'off';
    return list;
  }
  async function letThem(p, box) {
    const on = box.checked;
    box.disabled = true;
    try { await call('PUT', '/let', { link: p.link, on }); say(on ? `Saved. When ${p.name} presses Reload all when idle, your screens reload too.` : `Saved. ${p.name} cannot reload or see your screens from there.`); }
    catch (err) { console.error('screen updates', err); box.checked = !on; say('That did not save. Check your connection and try again.', true); }
    finally { box.disabled = false; shown = null; }
  }
  async function reloadOne(s, b) {
    b.disabled = true;
    try { await call('POST', '/now', { id: s.id }); until = now() + WATCH_MS; say(`Asked ${s.name} to reload now.`); watch(); }
    catch (err) { console.error('screen updates', err); b.disabled = false; say('That did not reach the site. Check your connection and press it again.', true); }
  }
  async function look() {
    let list;
    try { list = paint(await call('GET', '/screens')); }
    catch (err) { console.error('screen updates', err); if (!dead) say('The screens could not be read. Check your connection, then press Look again.', true); return null; }
    if (!dead) say(list.length ? countWords(list) : 'No dashboard on this account has said it is open yet.');
    return list;
  }
  function watch() {
    if (timer !== null) clearTimer(timer);
    timer = dead || now() >= until ? null : setTimer(async () => {
      timer = null;
      const list = inSight() ? await look() : null;
      if (!list || list.some((s) => s.state !== 'new')) watch();
    }, LOOK_MS);
  }
  el('[data-su-all]').addEventListener('click', async () => {
    const b = el('[data-su-all]');
    b.disabled = true;
    try { await call('POST'); until = now() + WATCH_MS; await look(); say('Asked. Each screen reloads once nobody is using it. This list follows along.'); watch(); }
    catch (err) { console.error('screen updates', err); say('That did not reach the site. Check your connection and press it again.', true); }
    finally { b.disabled = false; }
  });
  el('[data-su-look]').addEventListener('click', () => { look(); });
  const save = async () => {
    const auto = el('[data-su-auto]').value, hour = Number(el('[data-su-hour]').value);
    el('[data-su-hour-row]').hidden = auto === 'off';
    try { await call('PUT', '/auto', { auto, hour }); say(auto === 'off' ? 'Saved. No screen updates by itself, unless its own settings say so.' : `Saved. They update when idle, from ${hourWords(hour)}.`); }
    catch (err) { console.error('screen updates', err); await look(); say('That did not save. Check your connection and try again.', true); }
  };
  el('[data-su-auto]').addEventListener('change', save);
  el('[data-su-hour]').addEventListener('change', save);
  return { refresh: look, destroy() { dead = true; if (timer !== null) clearTimer(timer); root.replaceChildren(); } };
}
