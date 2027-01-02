// scenes_page.js -- THE SCENES TAB (rows 2.421, 2.425; chat's note HR 2 and 6): make a scene, fill it with dashboards
// and modules, give each the name it is called aloud, and show one. The data and its rules are scenes.js's; this file
// draws them and saves them to the person's own `scenes` row.
//
// Mike, 2026-12-04: "Scenes will have to be a module/sidebar option on the site. It would be pretty much like
// dashboards." So it is built like the Dashboards tab, with its classes (home_tabs.css), its in-place Rename and its
// two-press Delete (ask_in_place.js: a switch or the Dial cannot reach the browser's own boxes, and if nobody answers,
// nothing happens).
//
// SHOW, ARGUED. In a panel on a screen (modules/settings_pages.js) Show goes to the screen itself, with the same two
// messages the Dial will send (scenes.js `itemAction`). On the settings page there is no screen to show it on, so a
// dashboard opens as the Dashboards tab's Open does (its screen page) and a module opens on the Modules page, where it
// can be tried. FOR leaving Show off the page: the page cannot do what the Dial does. AGAINST, and it wins: a person
// checking that "Words" really is Did you know has no other way to look from here.

import {
  SCENES_KEY, SCENE_NAME_MAX, SCENE_ITEMS_MAX, FIRST_SCENE, cleanScenes, addScene, renameScene, removeScene, moveScene,
  addItem, removeItem, renameItem, moveItem, itemName, itemMissing, itemAction, firstSceneItems, setItemSetting,
  itemSettingFields,
} from './scenes.js';
import { CATALOG, NOT_FOR_CAREGIVERS, titleFor, stageOf, isOffered } from './modules_catalog.js';
import { splitStages } from './beta.js';
import { confirmInPlace, promptInPlace } from './ask_in_place.js';
import { createSceneScreens } from './scene_screens.js';

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The modules a scene may hold: the Modules library's own list (the ones that open by voice, voice_open.js
 * `moduleEntries`), live ones first, each with its title. `manifests`: what this page has registered. PURE.
 */
export function sceneModuleChoices(manifests = [], { catalog = CATALOG, notFor = NOT_FOR_CAREGIVERS } = {}) {
  const reg = new Set((manifests || []).filter((m) => m && m.type).map((m) => m.type));
  const offered = (catalog || []).filter((c) => c && c.type && reg.has(c.type) && !(notFor || {})[c.type]
    && isOffered(c.type, catalog));
  const { live, beta } = splitStages(offered, (c) => stageOf(c.type, catalog));
  return [...live, ...beta].map((c) => ({ type: c.type, title: titleFor(c, manifests || []) || c.type }));
}

/**
 * Draw the tab into `root`. Everything comes in:
 *   state       the person's `scenes` row ({ load, get, set, flush, destroy? }); null: says it needs a person
 *   profiles    the account's dashboards (`list(personId)`)
 *   personId    whose dashboards
 *   manifests   the modules this page has
 *   onShow(item, action)  show one item: action is scenes.js `itemAction`'s { topic, payload }. Absent: the page's own
 *                         (a dashboard's screen page, or the Modules page).
 *   several     { user, favourites() -> the person's music-favourites row, ... } on an account: "Several screens at once" (scene_screens.js)
 * Returns { refresh, destroy, value } (value for a suite).
 */
export function mountScenes(root, { state = null, profiles = null, personId = '', manifests = [], onShow = null, several = null,
  navigate = (url) => { location.href = url; } } = {}) {
  const modules = sceneModuleChoices(manifests);
  const titleOf = (type) => (modules.find((m) => m.type === type) || {}).title
    || ((manifests || []).find((m) => m && m.type === type) || {}).title || type;
  let dashboards = [];
  let value = { list: [] };
  let torn = false;

  root.innerHTML = `
    <div class="home" data-scenes>
      <div class="h-intro">
        <h1>Your scenes</h1>
        <p>A <b>scene</b> is a set of dashboards and modules that go together, like a morning or a bedtime. On the Dial
          you pick a scene, then one of the things in it. A module can go straight into a scene without making a
          dashboard for it. Give each thing the name it should be called out loud, for example “Words” for Did you know.</p>
      </div>
      <form class="h-new" data-new>
        <input type="text" data-name maxlength="${SCENE_NAME_MAX}"
          placeholder="Name a new scene (for example Morning or Bedtime)" aria-label="new scene name" required>
        <button type="submit" class="h-btn h-primary">Create</button>
      </form>
      <p data-firstwrap hidden><button type="button" class="h-btn" data-first>Add a first scene: ${
        esc(FIRST_SCENE.items.map((i) => i.name).join(', '))}</button></p>
      <div class="h-msg" data-msg></div>
      <div class="h-list" data-list><p class="h-loading">Loading…</p></div>
      <div data-several-people></div>
    </div>`;
  const el = (sel) => root.querySelector(sel);
  const listEl = el('[data-list]');
  const say = (text, bad = false) => { const m = el('[data-msg]'); if (m) { m.textContent = text || ''; m.classList.toggle('bad', !!bad); } };

  if (!state) {
    listEl.innerHTML = '<p class="h-empty">Choose a person above to see their scenes.</p>';
    for (const b of root.querySelectorAll('[data-new] input, [data-new] button')) b.disabled = true;
  }

  const read = () => { try { return cleanScenes(state?.get?.() || {}); } catch { return { list: [] }; } };
  // A change is applied AT ONCE (drawn and handed to the row), then sent. So a second press while the first is still
  // being sent builds on the first instead of being dropped (found by the suite: an Add right after an Add was lost).
  async function save(next, line) {
    if (!state) return false;
    value = cleanScenes(next);
    // `parts`: this page knows a scene's screens and lights, so one it took out is out (web/server/scene_start.py `kept`).
    try { state.set({ list: value.list.map((s) => ({ ...s, parts: 1 })) }); } catch (err) { console.error('scenes: set', err); }
    if (!torn) render();
    if (line) say(line);
    try {
      await state.flush?.();
      return true;
    } catch (err) {
      console.error('scenes: save', err);
      say('That did not save. Check your connection and try again.', true);
      return false;
    }
  }

  function itemRow(scene, it, i) {
    const missing = itemMissing(it, { dashboards });
    const what = it.kind === 'dashboard'
      ? `Dashboard: ${missing ? 'gone (it was deleted)' : esc((dashboards.find((d) => d.id === it.ref) || {}).name || '')}`
      : `Module: ${esc(titleOf(it.type))}`;
    const key = `${scene.id}:${it.id}`;
    const fields = it.kind === 'module' ? itemSettingFields((manifests || []).find((m) => m && m.type === it.type)) : [];
    const own = it.settings || {};
    const setCount = Object.keys(own).length;
    // (row 2.425) The item's own settings: "As the screen has it" hands one back to the screen.
    const how = fields.length ? `
        <details class="sc-how" data-how="${esc(key)}">
          <summary>How it opens${setCount ? ` (${setCount} set here)` : ''}</summary>
          <p class="h-hint">Set here, these win each time this opens from the scene. A change made while it is open lasts until it closes.</p>
          ${fields.map((f) => {
            const cur = Object.prototype.hasOwnProperty.call(own, f.key) ? own[f.key] : undefined;
            return `<label class="sc-set">${esc(f.label)}
              <select data-set="${esc(key)}" data-key="${esc(f.key)}">
                <option value="" ${cur === undefined ? 'selected' : ''}>As the screen has it</option>
                ${f.options.map((o, n) => `<option value="${n}" ${cur !== undefined && cur === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
              </select></label>`;
          }).join('')}
        </details>` : '';
    return `
      <li class="sc-item" data-item="${esc(key)}">
        <span class="sc-num">${i + 1}.</span>
        <label class="sc-said">Called <input type="text" data-said="${esc(key)}" maxlength="${SCENE_NAME_MAX}"
          value="${esc(it.name)}" placeholder="${esc(itemName({ ...it, name: '' }, { dashboards, titleOf }))}"
          aria-label="what it is called out loud"></label>
        <span class="h-tag">${what}</span>
        <span class="h-actions">
          <button type="button" class="h-btn h-quiet" data-up="${esc(key)}" ${i === 0 ? 'disabled' : ''} aria-label="move up">↑</button>
          <button type="button" class="h-btn h-quiet" data-down="${esc(key)}" ${i === scene.items.length - 1 ? 'disabled' : ''} aria-label="move down">↓</button>
          <button type="button" class="h-btn h-quiet h-danger" data-rmitem="${esc(key)}">Remove</button>
          <button type="button" class="h-btn" data-show="${esc(key)}" ${missing ? 'disabled' : ''}>Show</button>
        </span>
        ${how}
      </li>`;
  }

  function card(scene, i) {
    const full = scene.items.length >= SCENE_ITEMS_MAX;
    const items = scene.items.length
      ? `<ol class="sc-items">${scene.items.map((it, j) => itemRow(scene, it, j)).join('')}</ol>`
      : `<p class="h-none">${scene.screens || scene.lights ? 'Nothing to step through on one screen with the Dial. Add a dashboard or a module below for that.' : 'Nothing in it yet. Add a dashboard or a module below.'}</p>`;
    const dashOpts = dashboards.map((d) => `<option value="d:${esc(d.id)}">${esc(d.name)}</option>`).join('');
    const modOpts = modules.map((m) => `<option value="m:${esc(m.type)}">${esc(m.title)}</option>`).join('');
    return `
      <section class="h-card" data-scene="${esc(scene.id)}">
        <div class="h-card-head">
          <h2 data-title>${esc(scene.name)}</h2>
          <div class="h-actions">
            <button type="button" class="h-btn h-quiet" data-sup="${esc(scene.id)}" ${i === 0 ? 'disabled' : ''} aria-label="move this scene up">↑</button>
            <button type="button" class="h-btn h-quiet" data-sdown="${esc(scene.id)}" ${i === value.list.length - 1 ? 'disabled' : ''} aria-label="move this scene down">↓</button>
            <button type="button" class="h-btn h-quiet" data-rename="${esc(scene.id)}">Rename</button>
            <button type="button" class="h-btn h-quiet h-danger" data-delete="${esc(scene.id)}">Delete</button>
          </div>
        </div>
        ${start ? start.html(scene) : ''}
        ${items}
        <div class="h-add">
          <select data-pick="${esc(scene.id)}" aria-label="dashboard or module to add" ${full ? 'disabled' : ''}>
            ${dashOpts ? `<optgroup label="Dashboards">${dashOpts}</optgroup>` : ''}
            <optgroup label="Modules, on the whole screen">${modOpts}</optgroup>
          </select>
          <input type="text" data-newsaid="${esc(scene.id)}" maxlength="${SCENE_NAME_MAX}" placeholder="Called (optional)"
            aria-label="what the new one is called out loud" ${full ? 'disabled' : ''}>
          <button type="button" class="h-btn" data-add="${esc(scene.id)}" ${full ? 'disabled' : ''}>Add</button>
          ${full ? `<span class="h-hint">A scene holds ${SCENE_ITEMS_MAX} at most.</span>` : ''}
        </div>
      </section>`;
  }

  const start = several && state ? createSceneScreens({ ...several, root, peopleEl: el('[data-several-people]'), personId, say,
    scene: (id) => sceneOf(id), value: () => value, save: (next, line) => save(next, line), redraw: () => { if (!torn) render(); } }) : null;
  const sceneOf = (id) => value.list.find((s) => s.id === id) || null;
  const split = (key) => { const k = String(key || ''); const at = k.indexOf(':'); return [k.slice(0, at), k.slice(at + 1)]; };

  function render() {
    if (!state) return;
    const first = el('[data-firstwrap]');
    if (first) first.hidden = value.list.some((s) => s.name === FIRST_SCENE.name);
    // A fold somebody opened stays open across the redraw every change makes, so the next choice is one press away.
    const openFolds = new Set([...listEl.querySelectorAll('details.sc-how[open]')].map((d) => d.dataset.how));
    const at = listEl.contains(document.activeElement) ? document.activeElement.dataset.sp : null;
    listEl.innerHTML = value.list.length
      ? value.list.map(card).join('')
      : '<p class="h-empty">No scenes yet. Name one above, or add the first scene.</p>';
    for (const d of listEl.querySelectorAll('details.sc-how')) if (openFolds.has(d.dataset.how)) d.open = true;
    if (at) [...listEl.querySelectorAll('[data-sp]')].find((x) => x.dataset.sp === at)?.focus();
  }

  listEl.addEventListener('click', async (e) => {
    const b = e.target.closest?.('button');
    if (!b || b.disabled || !listEl.contains(b)) return;
    const d = b.dataset;
    if (d.spStart || d.spAgain || d.spDrop || d.spName) { await start?.press(b); return; }
    if (d.add) {
      const sel = root.querySelector(`[data-pick="${CSS.escape(d.add)}"]`);
      const said = root.querySelector(`[data-newsaid="${CSS.escape(d.add)}"]`);
      const v = String(sel?.value || '');
      const name = String(said?.value || '');
      const item = v.startsWith('d:') ? { kind: 'dashboard', ref: v.slice(2), name }
        : v.startsWith('m:') ? { kind: 'module', type: v.slice(2), name } : null;
      if (!item) return;
      const shown = itemName(item, { dashboards, titleOf });
      await save(addItem(value, d.add, item), `Added ${shown}.`);
      return;
    }
    if (d.rmitem) { const [s, i] = split(d.rmitem); await save(removeItem(value, s, i), 'Removed.'); return; }
    if (d.up) { const [s, i] = split(d.up); await save(moveItem(value, s, i, -1)); return; }
    if (d.down) { const [s, i] = split(d.down); await save(moveItem(value, s, i, 1)); return; }
    if (d.sup) { await save(moveScene(value, d.sup, -1)); return; }
    if (d.sdown) { await save(moveScene(value, d.sdown, 1)); return; }
    if (d.show) {
      const [s, i] = split(d.show);
      const it = (sceneOf(s)?.items || []).find((x) => x.id === i);
      const action = itemAction(it, { source: 'scenes_page', dashboards, titleOf });
      if (!action) return;
      if (typeof onShow === 'function') {
        try { onShow(it, action); say(`Showing ${itemName(it, { dashboards, titleOf })}.`); }
        catch (err) { console.error('scenes: show', err); say('That could not be shown just now.', true); }
      } else if (it.kind === 'dashboard') navigate(`/kiosk.html?profile=${encodeURIComponent(it.ref)}`);
      else navigate(`/modules?m=${encodeURIComponent(it.type)}`);
      return;
    }
    if (d.rename) {
      const s = sceneOf(d.rename);
      const name = ((await promptInPlace(b, { label: 'Rename this scene to:', value: s ? s.name : '', maxLength: SCENE_NAME_MAX })) || '').trim();
      if (!name || (s && name === s.name)) return;
      await save(renameScene(value, d.rename, name), `Renamed to “${name}”.`);
      return;
    }
    if (d.delete) {
      const s = sceneOf(d.delete);
      const ok = await confirmInPlace(b, { yes: 'Yes, delete', lines: [
        `Delete the scene “${s ? s.name : 'this scene'}”?`,
        'Only the scene goes. Its dashboards and modules stay as they are.',
      ] });
      if (!ok) return;
      await save(removeScene(value, d.delete), 'Scene deleted. Its dashboards are untouched.');
    }
  });
  // A spoken name is saved when the field is left (or Enter), not on every key.
  listEl.addEventListener('change', async (e) => {
    const pick = e.target.closest?.('[data-set]');
    if (pick) {
      const [s, i] = split(pick.dataset.set);
      const it = (sceneOf(s)?.items || []).find((x) => x.id === i);
      const f = itemSettingFields((manifests || []).find((m) => m && m.type === it?.type)).find((x) => x.key === pick.dataset.key);
      if (!it || !f) return;
      const opt = pick.value === '' ? null : f.options[Number(pick.value)];
      await save(setItemSetting(value, s, i, f.key, opt ? opt.value : null),
        opt ? `${itemName(it, { dashboards, titleOf })}: ${f.label}, ${opt.label}.` : `${itemName(it, { dashboards, titleOf })}: ${f.label}, as the screen has it.`);
      return;
    }
    if (e.target.dataset?.sp) { await start?.change(e.target); return; }
    const inp = e.target.closest?.('[data-said]');
    if (!inp) return;
    const [s, i] = split(inp.dataset.said);
    await save(renameItem(value, s, i, inp.value), inp.value.trim() ? `Called “${inp.value.trim()}”.` : 'Called by its own name.');
  });

  el('[data-new]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = el('[data-name]');
    const name = String(input.value || '').trim();
    if (!name) return;
    const r = addScene(value, name);
    if (!r.id) { say('That scene could not be made (a name is needed, and a person holds 40 at most).', true); return; }
    if (await save(r.value, `Made “${name}”. Add dashboards and modules to it below.`)) input.value = '';
  });
  el('[data-first]').addEventListener('click', async () => {
    const r = addScene(value, FIRST_SCENE.name, { items: firstSceneItems() });
    if (r.id) await save(r.value, `Made “${FIRST_SCENE.name}”: ${FIRST_SCENE.items.map((i) => i.name).join(', ')}.`);
  });

  async function refresh() {
    if (!state) return api;
    try { await state.load?.(); } catch { /* offline: what is cached */ }
    try { dashboards = profiles && personId ? ((await profiles.list(personId)) || []).map((p) => ({ id: p.id, name: p.name })) : []; }
    catch (err) { console.error('scenes: dashboards', err); dashboards = []; }
    if (torn) return api;
    value = read();
    render();
    await start?.load();
    return api;
  }

  const api = {
    refresh,
    value: () => value,
    destroy() { torn = true; start?.destroy(); try { state?.destroy?.(); } catch { /* gone */ } root.innerHTML = ''; },
  };
  return api;
}

export { SCENES_KEY };
