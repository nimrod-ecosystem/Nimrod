// home_setup.js: SETTING UP HOME CONTROLS, FROM THE PANEL (row 2.912, beta). The first module on setup_steps.js.
//
// Before this the panel said "not set up" and stopped; connecting it was a command typed on the screen's computer
// (docs/home-assistant-plan.md, "Built so far"). The bridge could already be asked all of it: /ha/connect, /ha/entities,
// /ha/choose (kiosk_installer/deploy/nimrod-ha-bridge.py). This asks.
//
// WHERE EACH PIECE IS KEPT, and why it is not all on the account:
//   the key to somebody's Home Assistant   the bridge's own file on that computer. It opens lights and doors, so it never goes to the
//                                          site. The page hands it to 127.0.0.1 and does not keep it.
//   the address, and what was ticked       the same file. Moving the ticks to the account is a question for Mike (the audit).
//   "I've done this"                       the person's row, so it is said once for all their screens.
//
// THE FIRST CALL TO THIS COMPUTER is only ever from a press ("Look for it"), because a browser may ask to allow it, and a box
// nobody answers is what home_assistant.js is careful about. Where the launcher said there is no bridge, it is not offered.

import { createHaClient, rememberBridge, bridgeIsOff, thingName, HA_BRIDGE_USUAL } from './home_assistant.js';
import { mountSetupSteps } from './setup_steps.js';
import { taskRowHTML } from './todo_row.js';
import { matchesQuery, searchBoxHTML, ensureSortFilterCss } from './sort_filter.js';

export const HOME_SETUP = Object.freeze([
  { id: 'ha', text: 'Have Home Assistant running at home', where: 'On any computer in the house',
    how: ['Home Assistant is a free program that talks to lights, fans, and TVs. Its own site shows how to install it: home-assistant.io/installation.',
      'If you already use it, this step is done.'] },
  { id: 'bridge', text: 'Turn on the Nimrod bridge', where: 'On this screen’s computer, once for each computer',
    how: ['The bridge is a small program that passes your presses to Home Assistant. Your key stays with it, on this computer.',
      'On a Windows computer it is part of the Nimrod helper. On a Raspberry Pi it is its own program, nimrod-ha-bridge.py.'] },
  { id: 'key', text: 'Make a key in Home Assistant', where: 'In Home Assistant',
    how: ['In Home Assistant, press your name, then Security. At the bottom, under “Long-lived access tokens”, press Create token.',
      'Copy it before you close that window. Home Assistant shows it only once.'] },
  { id: 'connect', text: 'Connect the two', where: 'Here',
    how: ['The key goes to the bridge on this computer and is kept there. It is not sent to this site.'] },
  { id: 'choose', text: 'Choose what this screen may use', where: 'Here',
    how: ['Nothing can be switched from this screen until you tick it.'] },
].map(Object.freeze));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Home Assistant's own usual address (its installation pages).
export const HA_USUAL = 'http://homeassistant.local:8123';
export const HELPER_COMMAND = 'python -m nimrod_helper install --use-this-python --home-assistant on';

/** What the bridge's status says about the steps. No answer: only the bridge's own step is known, and it is not done. PURE. */
export function stepsFrom(status) {
  if (!status?.ok) return { bridge: false, connect: false, choose: false };
  const on = !!status.connected;
  // Connected proves the two before it: there is a Home Assistant, and it took a key.
  return { bridge: true, connect: on, choose: on && Object.keys(status.chosen || {}).length > 0, ...(on ? { ha: true, key: true } : {}) };
}

/** The bridge's reason, in words for somebody setting it up. PURE. */
export const whyWords = (reason) => (reason === 'origin' ? 'The bridge is running, but it was set up for another site, so it did not answer this one.'
  : reason === 'not set up here' ? 'This screen has not found the bridge yet. Do step 2 first.'
    : `That did not work: ${String(reason || 'no answer').replace(/\btoken\b/g, 'key')}.`);

/**
 * `client()` the one in use now; `useClient(c)` when a press found the bridge. `find(base)` and `off` are seams for a suite.
 * The rest is mountSetupSteps's.
 */
export function mountHomeSetup(host, { client, useClient, marks, onDone, extra, todo, find = (base) => createHaClient({ base }), off = bridgeIsOff() } = {}) {
  const press = (el, sel, fn) => el.querySelector(sel).addEventListener('click', fn);
  const body = {
    bridge(el, { again, say }) {
      const more = el.ownerDocument.createElement('div');
      more.className = 'sus-btns';
      more.innerHTML = `<p>With the helper’s files, from their <code>web</code> folder: <code>${esc(HELPER_COMMAND)}</code></p>
        ${off ? '<p>This screen was started without a bridge. Turn it on where the screen is started, then start the screen again.</p>'
    : '<button type="button" class="n-btn is-strong is-go" data-hs-find>Look for it on this computer</button><p class="sus-soft">Your browser may ask to let this site reach this computer.</p>'}`;
      el.append(more);
      if (off) return;
      press(more, '[data-hs-find]', async () => {
        say('Looking…');
        const c = client().usable ? client() : find(HA_BRIDGE_USUAL);
        const r = await c.status();
        if (!r.ok) { say(r.reason === 'origin' ? whyWords('origin') : 'Nothing answered on this computer. Turn the bridge on, then look again.'); return; }
        if (c !== client()) { rememberBridge(HA_BRIDGE_USUAL); useClient(c); }
        say('Found it.');
        await again();
      });
    },
    connect(el, { again, say }) {
      const form = el.ownerDocument.createElement('form');
      form.className = 'sus-root';
      form.innerHTML = `<label>Home Assistant’s address<input type="url" name="url" value="${HA_USUAL}" maxlength="300" autocomplete="off" spellcheck="false"></label>
        <label>The key you copied<input type="password" name="token" maxlength="3000" autocomplete="off" spellcheck="false"></label>
        <div class="sus-btns"><button type="submit" class="n-btn is-strong is-go">Connect</button></div>`;
      el.append(form);
      let busy = false;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (busy) return;
        const url = form.elements.url.value.trim(), token = form.elements.token.value.trim();
        if (!url || !token) { say('It needs both the address and the key.'); return; }
        busy = true;
        say('Connecting…');
        const r = await client().connect(url, token);
        busy = false;
        if (!r.ok) { say(whyWords(r.reason)); return; }
        form.elements.token.value = '';
        say('Connected.');
        await again();
      });
    },
    choose(el, { again, say }) {
      const box = el.ownerDocument.createElement('div');
      box.className = 'sus-root';
      box.innerHTML = '<p data-hs-wait>Asking Home Assistant what it has…</p>';
      el.append(box);
      let things = [], q = '';
      ensureSortFilterCss(el.ownerDocument);
      const line = (t) => `<li>${taskRowHTML({ text: thingName(t), done: t.ticked, pick: true, meta: esc(t.entity_id), attrs: `data-hs-thing="${esc(t.entity_id)}"` })}</li>`;
      const draw = () => {
        const shown = things.filter((t) => matchesQuery(`${thingName(t)} ${t.name} ${t.entity_id}`, q));
        box.querySelector('[data-hs-list]').innerHTML = shown.map(line).join('') || '<li class="sus-soft">Nothing matches.</li>';
      };
      client().entities().then((r) => {
        if (!box.isConnected) return;
        if (!r.ok) { box.innerHTML = `<p>${esc(whyWords(r.reason))}</p>`; return; }
        things = (r.entities || []).slice().sort((a, b) => a.domain.localeCompare(b.domain) || thingName(a).localeCompare(thingName(b)));
        if (!things.length) { box.innerHTML = '<p>Home Assistant answered, but it has no lights, fans, switches, speakers, scenes, or thermostats yet. Add one there first.</p>'; return; }
        box.innerHTML = `${searchBoxHTML({ attr: 'data-hs-q', label: 'Find a thing', placeholder: 'Find a thing' })}<ul class="td-list" data-hs-list></ul>
          <div class="sus-btns"><button type="button" class="n-btn is-strong is-go" data-hs-done>That’s all of them</button></div>`;
        draw();
        box.querySelector('[data-hs-q]').addEventListener('input', (e) => { q = e.target.value; draw(); });
        press(box, '[data-hs-done]', () => { if (things.some((t) => t.ticked)) { say(''); again(); } else say('Tick at least one thing first.'); });
        box.addEventListener('click', async (e) => {
          const b = e.target instanceof Element ? e.target.closest('[data-hs-thing]') : null;
          const t = b && things.find((x) => x.entity_id === b.dataset.hsThing);
          if (!t) return;
          const on = !t.ticked;
          const ans = await client().choose(t.entity_id, on, t.label || '');
          if (!ans.ok) { say(whyWords(ans.reason)); return; }
          t.ticked = on;
          say(`${thingName(t)}: ${on ? 'this screen may use it' : 'taken off this screen'}.`);
          if (!box.isConnected) return;
          draw();
          [...box.querySelectorAll('[data-hs-thing]')].find((x) => x.dataset.hsThing === t.entity_id)?.focus({ preventScroll: true });
        });
      });
    },
  };
  return mountSetupSteps(host, { title: 'Home controls', steps: HOME_SETUP, marks, body, onDone, extra, todo,
    check: async () => stepsFrom(client().usable ? await client().status() : null) });
}
