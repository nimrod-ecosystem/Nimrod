// scene_screens.js: "SEVERAL SCREENS AT ONCE", on each scene of the Scenes page (2027-01-02, beta). Which screen shows what, what plays,
// which lights, and Start. The data is scenes.js's, who may reach what is web/server/scene_start.py's, and what a screen does is scene_run.js's.
//
// EVERY SCREEN IS LISTED, each starting as "leave it as it is", rather than an Add button and a picker: what the scene does to each room is
// then read in one look, and nothing is changed that somebody did not pick.
//
// AFTER START the page asks how it went every LOOK_MS until each screen has answered, or WATCH_MS has passed.
import { authHeaders } from './auth.js';
import { esc } from './esc.js';
import { partKey, setPart, setLight, startable } from './scenes.js';
import { haBridgeFrom, createHaClient, thingName } from './home_assistant.js';
import { browserId } from './screen_idle.js';
import { promptInPlace } from './ask_in_place.js';
import { normalizeFavourites } from './music_favourites.js';

const URL_ = '/api/me/scene-start';
export const LOOK_MS = 2000;
// A Pi takes about 40 s to open a dashboard; its Music panel and a song have up to 45 more (scene_run.js), with a little over.
export const WATCH_MS = 110 * 1000;

const DID = Object.freeze({
  shown: 'Done', same: 'Done', left: 'Left as it was', failed: 'It did not change. Look at that screen',
  call: 'Left alone: it is in a call, unlocked, or recording', question: 'Left alone: it has a question up, waiting for an answer', playing: 'Left alone: it is playing something', use: 'Left alone: somebody is using it',
  board: 'Left alone: it has a talking board on it', locked: 'Left alone: it is locked', kept: 'Left alone: it is kept for somebody else’s dashboards',
});
const MUSIC = Object.freeze({
  playing: 'The music is playing', stopped: 'The music is stopped', none: 'No music: that dashboard has no Music panel',
  missing: 'No music: that playlist is not on that dashboard’s list', blocked: 'The music waits: its browser wants a press on that screen first',
  failed: 'The music did not start',
});
const WHY = Object.freeze({ 'not allowed': 'Not asked: they have not allowed it', gone: 'Not asked: that screen is no longer on the list',
  'no dashboard': 'Not asked: that dashboard is gone', 'too often': 'Not asked: too many times in a few minutes. Wait a little' });
const ANYWAY = ['playing', 'use', 'board'];

/** One screen's line after Start: { text, again }; `again`: "Change it anyway" would do something. PURE. */
export function didWords(s, { over = false, picked = null } = {}) {
  if (!s?.did) return { text: over ? 'No answer. It may be off, or have no dashboard open' : 'Asked', again: false };
  const music = MUSIC[s.music] || (over && picked?.play && ['shown', 'same'].includes(s.did) ? 'The music did not say whether it started' : '');
  return { text: `${DID[s.did] || 'Left as it was'}.${music ? ` ${music}.` : ''}`, again: ANYWAY.includes(s.did) };
}
/** Everything has answered, and every playlist has said how it went. PURE. */
export const allIn = (got, parts = []) => (got?.screens || []).every((s) => s.did && (!parts.find((p) => partKey(p) === s.key)?.play || s.music || !['shown', 'same'].includes(s.did)))
  && !(got?.lights && !got.lights.did);

const CSS = `
.sp{margin:8px 0;padding:10px 12px;border:1px solid var(--border,#ccc);border-radius:10px}
.sp summary{min-height:44px;display:list-item;padding:10px 0;box-sizing:border-box;cursor:pointer}
.sp ul{list-style:none;margin:6px 0;padding:0;display:grid;gap:8px}
.sp li{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;padding:8px 0;border-top:1px solid var(--line-soft,#ddd)}
.sp li b{flex:1 1 9em;min-width:0;overflow-wrap:anywhere}
.sp label{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-width:0;max-width:100%;min-height:44px}
.sp select{font:inherit;min-width:0;max-width:100%;min-height:44px;padding:6px 8px;border:1px solid var(--border,#ccc);border-radius:9px;background:var(--surface,#fff);color:var(--text,#222)}
.sp input[type=checkbox]{width:24px;height:24px;flex:none}
.sp button{min-height:44px}
.sp h3{margin:12px 0 0;font-size:1em;overflow-wrap:anywhere}
.sp .sc-how{margin-left:0}
.sp-row{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}
`;

/**
 *   root, say, redraw, scene(id), value(), save(next, line)   the Scenes page's own
 *   favourites()   the person's music-favourites row, or null
 * Returns { html(scene), press(button), change(el), load(), destroy }: press and change answer true when it was theirs.
 */
export function createSceneScreens({ root, peopleEl = null, personId = '', user = null, favourites = null, say = () => {}, redraw = () => {}, scene, value, save,
  fetchImpl = (...a) => globalThis.fetch(...a), ha = undefined, here = () => { try { return browserId(localStorage); } catch { return ''; } },
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (t) => clearTimeout(t), now = () => Date.now() } = {}) {
  const doc = root.ownerDocument;
  if (!doc.getElementById('scene-screens-style')) { const st = doc.createElement('style'); st.id = 'scene-screens-style'; st.textContent = CSS; doc.head.append(st); }
  let have = null, things = null, lists = [], failed = false, dead = false, timer = null;
  let run = null;             // the last Start: { scene, n, until, got, refused, over }
  const client = ha !== undefined ? ha : (() => { const base = haBridgeFrom(); return base ? createHaClient({ base }) : null; })();

  async function call(method, path = '', body = null) {
    const r = await fetchImpl(`${URL_}${path}`, { method, cache: 'no-store', credentials: 'same-origin', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(authHeaders(user) || {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!r.ok) throw Object.assign(new Error(`scene start ${path}: ${r.status}`), { status: r.status });
    return r.json();
  }
  const opt = (v, text, on) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(text)}</option>`;

  function partRow(s, screen, link, boards) {
    const key = `${link}/${screen.id}`, p = (s.screens || []).find((x) => partKey(x) === key) || {}, at = `${s.id}|${key}`;
    const music = p.stop ? 'stop' : p.play ? `p:${p.play}` : '';
    const gone = p.dash && !boards.some((d) => d.id === p.dash);
    return `<li data-sp-screen="${esc(key)}"><b>${esc(screen.name)}${screen.id === `b:${here()}` ? ' (the browser you are in now)' : ''}</b>
      ${!link && screen.paired === false && have.can_change !== false ? `<button type="button" class="h-btn h-quiet" data-sp-name="${esc(screen.id)}" aria-label="Give ${esc(screen.name)} a name">Name it</button>` : ''}
      <label>Shows <select data-sp="dash|${esc(at)}" aria-label="what ${esc(screen.name)} shows">${opt('', 'What it has now', !p.dash)}${gone ? opt(p.dash, 'A dashboard that is gone', true) : ''}${boards.map((d) => opt(d.id, d.name, d.id === p.dash)).join('')}</select></label>
      ${link ? '' : `<label>Music <select data-sp="music|${esc(at)}" aria-label="music on ${esc(screen.name)}">${opt('', 'Leave it alone', !music)}${opt('stop', 'Stop it', music === 'stop')}${
        [...new Set([...lists, ...(p.play ? [p.play] : [])])].map((n) => opt(`p:${n}`, `Play ${n}`, music === `p:${n}`)).join('')}</select></label>
      ${p.screen ? `<label><input type="checkbox" data-sp="anyway|${esc(at)}" ${p.anyway ? 'checked' : ''}> Even while it is in use or playing</label>` : ''}`}
    </li>`;
  }
  function result(s) {
    if (run?.scene !== s.id) return '';
    const rows = (run.got?.screens || []).map((x) => {
      const w = didWords(x, { over: run.over, picked: (s.screens || []).find((p) => partKey(p) === x.key) });
      return `<li><b>${esc(x.who ? `${x.name} (${x.who})` : x.name)}</b><span>${esc(w.text)}</span>${w.again
        ? `<button type="button" class="h-btn h-quiet" data-sp-again="${esc(`${s.id}|${x.key}`)}" aria-label="Change ${esc(x.name)} anyway">Change it anyway</button>` : ''}</li>`;
    });
    for (const x of run.refused || []) rows.push(`<li><b>${esc(x.name || 'A screen')}</b><span>${esc(WHY[x.why] || 'Not asked')}.</span></li>`);
    const l = run.got?.lights;
    if (l) rows.push(`<li><b>Lights</b><span>${l.did ? `${l.did.ok} of ${l.did.of} done.` : run.over ? 'No answer. The computer connected to Home Assistant may be off, or have no dashboard open.' : 'Asked'}</span></li>`);
    return `<ul role="status" data-sp-result>${rows.join('')}</ul>`;
  }
  function html(s) {
    const picked = (s.screens || []).length, lit = (s.lights || []).length;
    const count = [picked ? `${picked} ${picked === 1 ? 'screen' : 'screens'}` : '', lit ? `${lit} ${lit === 1 ? 'light' : 'lights'}` : ''].filter(Boolean).join(', ');
    let body = '<p class="h-hint">Loading the screens…</p>';
    if (failed) body = '<p class="h-hint">The screens could not be read. Check your connection, then open this page again.</p>';
    else if (have) {
      const own = have.screens || [], boards = (have.dashboards || []);
      const known = new Set([...own.map((x) => `/${x.id}`), ...(have.others || []).flatMap((o) => o.screens.map((x) => `${o.link}/${x.id}`))]);
      const lost = (s.screens || []).filter((p) => !known.has(partKey(p)));
      const lights = new Map([...(s.lights || []).map((l) => [l.id, { id: l.id, name: l.name || l.id }]), ...(things || []).map((t) => [t.id, t])]);
      body = `<ul>${own.map((x) => partRow(s, x, '', boards)).join('') || '<li>No dashboard on this account has said it is open yet. Open one on each screen, then open this page again.</li>'}</ul>
        ${(have.others || []).map((o) => `<h3>${esc(o.name)}: screens on their own login</h3><ul>${o.screens.map((x) => partRow(s, x, o.link, o.dashboards)).join('')}</ul>`).join('')}
        ${lost.length ? `<ul>${lost.map((p) => `<li><b>${esc(p.name || 'A screen')}</b><span>No longer on the list.</span><button type="button" class="h-btn h-quiet" data-sp-drop="${esc(`${s.id}|${partKey(p)}`)}">Take it out</button></li>`).join('')}</ul>` : ''}
        <h3>Lights</h3>
        ${lights.size ? `<ul>${[...lights.values()].map((t) => {
          const on = (s.lights || []).find((l) => l.id === t.id)?.do || '', just = t.id.startsWith('scene.');
          return `<li><b>${esc(t.name)}</b><label><select data-sp="light|${esc(s.id)}|${esc(t.id)}" aria-label="${esc(t.name)}">${opt('', 'Leave it alone', !on)}${opt('on', just ? 'Start it' : 'On', on === 'on')}${just ? '' : opt('off', 'Off', on === 'off')}</select></label></li>`;
        }).join('')}</ul>` : ''}
        ${things ? '' : '<p class="h-hint">To pick lights, open this page on the computer that is connected to Home Assistant.</p>'}
        <p class="h-hint">A screen that is in use or playing something is left alone, and this says so. Music plays only where you pick it, and needs a Music panel on that dashboard.
          Two browsers with the same name? Open this page on one of them and press Name it.</p>`;
    }
    return `<div class="sp" data-sp-scene="${esc(s.id)}">
      <div class="sp-row"><button type="button" class="h-btn h-primary" data-sp-start="${esc(s.id)}" ${startable(s) && !run?.busy ? '' : 'disabled'}>Start ${esc(s.name)}</button>
        <span class="h-hint">${count ? esc(count) : 'Pick what it changes below first.'}</span></div>
      ${result(s)}
      <details class="sc-how" data-how="sp:${esc(s.id)}"><summary>Several screens at once (beta)</summary>${body}</details></div>`;
  }

  function people() {
    if (!peopleEl) return;
    const list = have?.can_change === false ? [] : have?.people || [];
    peopleEl.innerHTML = list.length ? `<details class="sp"><summary>Whose scenes may change my screens (beta)</summary>
      <p class="h-hint">When they start a scene, it may change the dashboard on your screens, to one of yours, unless a screen is in use. They see the names of your
        screens and dashboards, and whether each one changed. They cannot start music or change lights. Nobody can until you turn them on here.</p>
      ${list.map((p) => `<label><input type="checkbox" data-sp-let="${esc(p.link)}" ${p.on ? 'checked' : ''}> ${esc(p.name)}</label>`).join('')}</details>` : '';
  }
  async function onLet(e) {
    const box = e.target.closest?.('[data-sp-let]');
    if (!box) return;
    const p = (have?.people || []).find((x) => x.link === box.dataset.spLet), on = box.checked;
    box.disabled = true;
    try { await call('PUT', '/let', { link: p.link, on }); p.on = on; say(on ? `Saved. ${p.name}’s scenes may change your screens.` : `Saved. ${p.name}’s scenes cannot change your screens.`); }
    catch (err) { console.error('scene start', err); box.checked = !on; say('That did not save. Check your connection and try again.', true); }
    finally { box.disabled = false; }
  }
  peopleEl?.addEventListener('change', onLet);

  function watch() {
    if (timer !== null) clearTimer(timer);
    timer = setTimer(async () => {
      timer = null;
      const mine = run;
      if (dead || !mine) return;
      let got = null;
      try { got = await call('GET', `/result?n=${encodeURIComponent(mine.n)}`); } catch (err) { if (err?.status === 404) mine.over = true; }
      if (dead || run !== mine) return;
      const before = JSON.stringify([mine.got, mine.over]);
      if (got) mine.got = got;
      const done = !!got && allIn(got, scene(mine.scene)?.screens);
      if (!done && now() >= mine.until) mine.over = true;
      if (JSON.stringify([mine.got, mine.over]) !== before) redraw();         // not under somebody's finger unless something is different
      if (!done && !mine.over) watch();
    }, LOOK_MS);
  }
  async function begin(id, only = '') {
    const s = scene(id);
    if (!s || run?.busy) return;
    const had = run;
    run = { scene: id, busy: true, got: had?.scene === id ? had.got : null, refused: [] };
    redraw();
    try {
      const r = await call('POST', '', { person_id: personId, scene_id: id, from_id: here(), only });
      run = { scene: id, n: r.n, until: now() + WATCH_MS, got: null, refused: r.refused || [], over: false };
      say(r.asked || r.lights ? `Started ${s.name}. Each screen says below how it went.` : 'No screen could be asked.', !(r.asked || r.lights));
      watch();
    } catch (err) {
      console.error('scene start', err);
      run = null;
      say(err?.status === 409 ? 'This scene has no screens or lights yet.' : 'That did not reach the site. Check your connection and press it again.', true);
    }
    redraw();
  }

  return {
    html,
    async press(b) {
      const d = b.dataset;
      if (d.spStart) { await begin(d.spStart); return true; }
      if (d.spAgain) { const i = d.spAgain.indexOf('|'); await begin(d.spAgain.slice(0, i), d.spAgain.slice(i + 1)); return true; }
      if (d.spName) {
        const x = (have?.screens || []).find((s) => s.id === d.spName);
        const name = await promptInPlace(b, { label: 'Call this browser:', value: x?.name || '', maxLength: 60 });
        if (!x || name == null || !name.trim() || name.trim() === x.name) return true;
        try { await call('PUT', '/name', { id: x.id, name: name.trim() }); x.name = name.trim(); say(`Saved. It is called ${x.name} here.`); redraw(); }
        catch (err) { console.error('scene start', err); say('That did not save. Check your connection and try again.', true); }
        return true;
      }
      if (d.spDrop) { const i = d.spDrop.indexOf('|'); await save(setPart(value(), d.spDrop.slice(0, i), d.spDrop.slice(i + 1), null), 'Taken out.'); return true; }
      return false;
    },
    async change(t) {
      const at = t?.dataset?.sp;
      if (!at) return false;
      const [what, id, ...rest] = at.split('|'), key = rest.join('|'), s = scene(id);
      if (!s) return true;
      if (what === 'light') {
        const name = (things || []).find((x) => x.id === key)?.name || (s.lights || []).find((l) => l.id === key)?.name || '';
        await save(setLight(value(), id, key, t.value ? { id: key, name, do: t.value } : null), 'Saved.');
        return true;
      }
      const cut = key.indexOf('/'), link = key.slice(0, cut), screen = key.slice(cut + 1);
      const name = (link ? (have?.others || []).find((o) => o.link === link)?.screens : have?.screens)?.find((x) => x.id === screen)?.name || '';
      const p = { screen, link, name, dash: '', play: '', stop: false, anyway: false, ...(s.screens || []).find((x) => partKey(x) === key) };
      if (what === 'dash') p.dash = t.value;
      if (what === 'music') { p.stop = t.value === 'stop'; p.play = t.value.startsWith('p:') ? t.value.slice(2) : ''; }
      if (what === 'anyway') p.anyway = t.checked;
      await save(setPart(value(), id, key, p.dash || p.play || p.stop ? p : null), 'Saved.');      // nothing picked for it: not in the scene
      return true;
    },
    async load() {
      const row = favourites?.() || null;
      const [a, b] = await Promise.allSettled([call('GET', '/screens'), client?.usable ? client.states() : null, row?.load?.()]);
      if (row) { try { lists = normalizeFavourites(row.get?.()?.favourites).map((f) => f.name); } catch { lists = []; } try { row.destroy?.(); } catch { /* gone */ } }
      if (dead) return;
      if (a.status === 'fulfilled') have = a.value; else { failed = true; console.error('scene start', a.reason); }
      const st = b.status === 'fulfilled' ? b.value : null;
      things = st?.ok ? (st.states || []).filter((t) => /^(light|switch|fan|scene)\./.test(t.entity_id) && (t.actions || []).includes('on')).map((t) => ({ id: t.entity_id, name: thingName(t) })) : null;
      people();
      redraw();
    },
    destroy() { dead = true; if (timer !== null) clearTimer(timer); peopleEl?.removeEventListener('change', onLet); },
  };
}
