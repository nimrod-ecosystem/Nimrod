// handoffs.js — THE HAND-OVER LIST'S PAGE (/handoffs.html, row 2.743): work given to an AI, or by one, and the keys
// AIs reach it with. The rules, and who may do what, are web/server/handoffs.py; this draws them and sends what is pressed.
//
// CHECKED FIRST: the To-do panel (modules/todo.js) shows files in a folder on one computer, and is where a person's own list
// lives. This is only what passes between people and AIs, on the site, so an AI that cannot open that folder can do its part.
// The team room (team_room.js) has keys too, for the site's owner only; the shapes here (shown once, press twice to take back)
// are its. It reads and sends through the same site_feed.js. ITS OWN PAGE, as search_keys.js argues for itself.
//
// WHAT IS BEING TYPED IS NOT DRAWN OVER: the two forms are drawn once, and the keys wait while a bell is being set.

import { dateLocale } from './date_words.js';
import { createSiteFeed, sendToSite } from './site_feed.js';
import { copyText } from './spotify_connect.js';

export const HANDOFFS_PATH = '/api/handoffs';
export const HANDOFFS_PAGE = '/handoffs.html';
const TASKS_URL = 'https://claude.ai/code/routines';

/** What a person says once in an AI's own chat, so that it knows its name here. */
export const nameSentence = (n) => `On the hand-over list you are ${n}. Use list_todo when you start, and change_todo when you finish. Leave out health and other private details.`;

export const HANDOFFS_WORDS = Object.freeze({
  title: 'Hand-over list',
  intro: 'Work you give an AI, work your AIs give each other, and who hears when it is done. Any AI you give a key can read and add to it, wherever it runs.',
  private: 'This list can be read away from your own computer. Leave out health and other private details.',
  add: 'Hand something over', text: 'What needs doing', from: 'From (your name on the list)', owner: 'Who does it', check: 'Who checks it (if anybody)',
  tell: 'Who to tell when it is done (if not you)', send: 'Hand it over', oneWord: 'Names are one word.',
  list: 'On the list', none: 'Nothing on the list.',
  status: { todo: 'To do', doing: 'Being done', check: 'Waiting for a check', done: 'Done' },
  who: (t) => `${t.by} asked ${t.owner}${t.checker ? `, ${t.checker} checks` : ''}${t.tell ? `, tell ${t.tell}` : ''}`,
  finish: 'Mark done', reopen: 'Open again', remove: 'Remove', removeSure: 'Press again to remove',
  gone: 'A finished item leaves the list after 7 days.',
  keys: 'Keys', noKeys: 'No key yet.',
  keysSay: 'A key opens this list, and only as much more as you pick for it. One key does for one login or app, with the name of each AI that uses the list from there. Each AI says its name when it calls, and sees only the items that name it.',
  proves: 'A name on a key is what the AI says it is. The key shows only which login it came from, so give somebody else’s AI a key of its own.',
  keyName: 'The first AI’s name', make: 'Make a key',
  // WHAT A KEY MAY DO (row 2.891; the rules are web/server/ai_access.py). Nothing is picked for a new key: it is the person's to say.
  may: 'What it may do', maySay: 'This is for every AI on the key.',
  levels: {
    list: ['The hand-over list only', 'It sees nothing else on your account.'],
    look: ['Look at my dashboards', 'It can also read the names of your people and dashboards, what is on each one, and plain settings. It changes nothing.'],
    ask: ['Look, and ask me before each change', 'Nothing changes until you press Yes here. You can tick “Don’t ask again” for a kind of change.'],
    free: ['Look, and change ordinary things without asking', 'Settings, dashboard names, new dashboards, and adding panels.'],
  },
  each: 'It asks every time to take a panel off, to change a setting that lets a panel listen or record, and to add a panel that isn’t on the site’s list of ordinary ones. Those with a camera, a microphone, records, or your home’s controls are not on it. It can’t read health records, or reach calls, messages, pictures, or sharing.',
  quietly: 'Doesn’t ask about', askAgain: (kind) => `Ask me again about ${kind}`,
  waiting: 'Waiting for your Yes', asks: (n) => `${n} asks`, yes: 'Yes', no: 'No', dontAsk: (kind) => `Don’t ask again about ${kind}, for every AI on this key`, always: 'This kind of change asks every time.',
  expires: 'If you don’t answer, nothing changes. A request goes after 7 days.',
  log: 'What your AIs changed', noLog: 'Nothing yet.',
  state: { done: 'Done', auto: 'Done without asking', no: 'You said no', failed: 'It didn’t work', yes: 'Being done' }, keyOnce: 'Your key. Copy it now: it is shown only this once.',
  names: 'Names on this key', nameToo: 'Another name', addName: 'Add the name',
  another: 'Add another AI', anotherSay: 'For an AI on the same login. It needs no new key and no new connector.', addThis: (n) => `Add ${n}`,
  tellAI: (n) => `What to tell ${n}`, tellSay: (n) => `In ${n}’s own chat, paste this and send it, once:`, takeName: 'Take off', nameSure: 'Press again to take it off', copy: 'Copy', copied: 'Copied',
  seen: (d) => (d ? `last here ${d}` : 'not used yet'), takeBack: 'Take this key back', takeSure: (n) => `Press again. It stops for ${n}`,
  how: 'Connect Claude (once for your whole login)',
  steps: (address) => [
    'On claude.ai, open Settings, then Connectors. Press Add, then Add custom connector.',
    `Paste this address and press Continue: ${address}`,
    'Under Sign-in method choose API key. Paste the key, and send it as Authorization: Bearer. Press Add.',
    `Tell each AI its name in its own chat: “${nameSentence('___')}” Other chats see the connector too, and are told to leave it alone.`,
  ],
  other: 'Another AI app needs a key of its own, and the same address. It has to take a web connector (MCP) with a fixed key.',
  ask: 'Your AI can walk you through this. Tell it to read', askPage: 'Connect your AI',
  bell: 'Bell', bellOff: 'Bell off', bellOn: (n) => `Bell on, up to ${n} a day`, close: 'Close',
  bellSay: 'An AI reads this list when it is next opened. A bell can start it sooner. It rings when work is handed to it, when something is ready for it to check, and when something it asked for is done.',
  cost: (n) => `Each ring starts a new Claude conversation, which uses your Claude plan. How much one uses depends on the work, and has not been measured yet. Up to ${n} a day, and at least 10 minutes apart.`,
  bellSteps: 'In Claude, make a scheduled task with an API trigger. Give it this list’s connector, and tell it to read list_todo and do what is there for it. Paste the trigger’s address and token here.',
  tasks: 'Open Claude’s scheduled tasks',
  most: 'At most, each day', url: 'The trigger’s address', token: 'The trigger’s token', has: 'An address and a token are saved. Leave these empty to keep them.',
  turnOn: 'Turn the bell on', turnOff: 'Turn the bell off', save: 'Save', noRing: 'This site cannot keep a token safely yet, so a bell cannot be set.',
  signIn: 'Sign in to see your hand-over list.', lost: 'The list could not be read just now.', failed: 'That did not go. Try again.',
});
const W = HANDOFFS_WORDS;

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const day = (iso) => { const d = new Date(iso || ''); return Number.isNaN(+d) ? '' : d.toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' }); };
const field = (name, label, more = '') => `<label>${esc(label)}<input name="${name}" autocomplete="off" ${more}></label>`;

/** Draw the page into `host`. `offer`: names to put on a key with one press, beside the ones already on the list's items. */
export function mountHandoffs(host, { origin = location.origin, fetchImpl, copy = copyText, offer: first = [] } = {}) {
  const opts = fetchImpl ? { fetchImpl } : {};
  const ac = new AbortController();
  let offer = first, data = null, arm = '', open = '', told = '', made = null, drawnKeys = '', drawnList = '';
  const one = 'maxlength="24" pattern="[A-Za-z][A-Za-z0-9_\\-]*" autocapitalize="none" spellcheck="false"';
  host.innerHTML = `<h1>${esc(W.title)}</h1><p>${esc(W.intro)}</p><p class="ho-note" data-private>${esc(W.private)}</p>
    <p role="status" data-say></p>
    <div data-in hidden>
      <section data-waiting aria-live="polite" hidden><h2>${esc(W.waiting)}</h2><div data-asks></div><p class="ho-soft">${esc(W.expires)}</p></section>
      <section><h2>${esc(W.list)}</h2><div data-list></div><p class="ho-soft">${esc(W.gone)}</p></section>
      <section><h2>${esc(W.add)}</h2><form data-form="add"><label>${esc(W.text)}<textarea name="text" rows="3" required></textarea></label>
        <div class="ho-grid">${field('by', W.from, `required ${one}`)}${field('owner', W.owner, `required list="ho-names" ${one}`)}${field('check', W.check, `list="ho-names" ${one}`)}${field('tell', W.tell, `list="ho-names" ${one}`)}</div>
        <datalist id="ho-names"></datalist><p class="ho-soft">${esc(W.oneWord)}</p><button class="n-btn ho-main">${esc(W.send)}</button></form></section>
      <section><h2>${esc(W.keys)}</h2><p>${esc(W.keysSay)}</p><p class="ho-soft">${esc(W.proves)}</p><div data-keys></div>
        <form data-form="key"><div class="ho-row">${field('name', W.keyName, `required ${one}`)}</div><fieldset class="ho-may"><legend>${esc(W.may)}</legend>${Object.entries(W.levels).map(([v, [t, about]]) => `<label><input type="radio" name="level" value="${v}" required><span>${esc(t)}<br><span class="ho-soft">${esc(about)}</span></span></label>`).join('')}<p class="ho-soft">${esc(W.each)}</p></fieldset><button class="n-btn">${esc(W.make)}</button></form><div data-made aria-live="polite"></div>
        <details><summary>${esc(W.how)}</summary><ol>${W.steps(`${origin}${HANDOFFS_PATH}/mcp`).map((s) => `<li>${esc(s)}</li>`).join('')}</ol><p>${esc(W.other)}</p></details><p>${esc(W.ask)} <a href="/connect_ai.html">${esc(W.askPage)}</a>.</p></section>
      <section data-changes hidden><details><summary>${esc(W.log)}</summary><div data-log></div></details></section>
    </div>`;
  const $ = (s) => host.querySelector(s);
  const say = (t) => { $('[data-say]').textContent = t; };
  const press = (id, words, sure) => `<button class="n-btn" type="button" data-do="${esc(id)}">${esc(arm === id ? sure : words)}</button>`;

  function bellForm(k) {
    if (!data.can_ring) return `<p class="ho-note">${esc(W.noRing)}</p>`;
    const n = k.bell.most;
    return `<form data-form="bell" data-id="${esc(k.id)}" class="ho-bell"><p>${esc(W.bellSay)}</p><p class="ho-soft">${esc(W.bellSteps)} <a href="${TASKS_URL}" target="_blank" rel="noopener">${esc(W.tasks)}</a></p>
      ${k.bell.set ? `<p class="ho-soft">${esc(W.has)}</p>` : ''}${field('url', W.url, 'type="url"')}${field('token', W.token, 'type="password"')}
      <label>${esc(W.most)}<select name="most">${data.choices.map((c) => `<option${c === n ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
      <p class="ho-note" data-cost>${esc(W.cost(n))}</p>
      <div class="ho-row"><button class="n-btn ho-main" value="on">${esc(k.bell.on ? W.save : W.turnOn)}</button>${k.bell.on ? `<button class="n-btn" value="off">${esc(W.turnOff)}</button>` : ''}<button class="n-btn" type="button" data-do="bell:">${esc(W.close)}</button></div></form>`;
  }
  let drawnAsks = '', drawnLog = '';
  const kind = (k) => data.kinds?.[k] || '';
  // What an AI wants to change, and what it changed. A box somebody ticked stays ticked when another request comes in.
  function drawChanges() {
    const c = data.changes;
    $('[data-waiting]').hidden = !c?.asks.length; $('[data-changes]').hidden = !c;
    if (!c) return;
    const asks = c.asks.map((a) => `<article class="ho-item" data-ask="${esc(a.id)}"><p class="ho-soft">${esc(W.asks(a.by))}</p><p><strong>${esc(a.words)}</strong></p>
      ${kind(a.kind) ? `<label class="ho-tick"><input type="checkbox" data-always><span>${esc(W.dontAsk(kind(a.kind)))}</span></label>` : `<p class="ho-soft">${esc(W.always)}</p>`}
      <div class="ho-row"><button class="n-btn ho-main" type="button" data-do="yes:${esc(a.id)}">${esc(W.yes)}</button><button class="n-btn" type="button" data-do="no:${esc(a.id)}">${esc(W.no)}</button></div></article>`).join('');
    if (asks !== drawnAsks) {
      const ticked = [...host.querySelectorAll('[data-always]:checked')].map((x) => x.closest('[data-ask]').dataset.ask);
      $('[data-asks]').innerHTML = asks; drawnAsks = asks;
      for (const x of host.querySelectorAll('[data-always]')) x.checked = ticked.includes(x.closest('[data-ask]').dataset.ask);
    }
    const log = c.done.map((a) => `<p class="ho-said">${esc(W.state[a.auto && a.state === 'done' ? 'auto' : a.state] || a.state)}: ${esc(a.words)}${a.state === 'failed' ? ` (${esc(a.said)})` : ''}<br><span class="ho-soft">${esc(a.by)}, ${esc(day(a.at))}</span></p>`).join('') || `<p>${esc(W.noLog)}</p>`;
    if (log !== drawnLog) { $('[data-log]').innerHTML = log; drawnLog = log; }
  }
  const mayRows = (k) => (k.may ? `<div class="ho-row"><label>${esc(W.may)}<select data-may="${esc(k.id)}">${Object.entries(W.levels).map(([v, [t]]) => `<option value="${v}"${v === k.may.level ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>
    <p class="ho-soft">${esc(W.levels[k.may.level][1])} ${esc(W.maySay)}</p>${['ask', 'free'].includes(k.may.level) ? `<p class="ho-soft">${esc(W.each)}</p>` : ''}
    ${k.may.always.length ? `<p class="ho-soft">${esc(W.quietly)}: ${esc(k.may.always.map(kind).join(', '))}</p><div class="ho-row">${k.may.always.map((x) => `<button class="n-btn" type="button" data-do="again:${esc(k.id)}:${esc(x)}">${esc(W.askAgain(kind(x)))}</button>`).join('')}</div>` : ''}` : '');
  function draw({ keys = false } = {}) {
    if (!data) return;
    drawChanges();
    const list = data.items.length ? [...data.items].sort((a, b) => (a.status === 'done') - (b.status === 'done')).map((t) => `<article class="ho-item" data-item="${esc(t.id)}">
      <strong>${esc(W.status[t.status] || t.status)}</strong><p>${esc(t.text)}</p><p class="ho-soft">${esc(W.who(t))}</p>${t.notes.map((n) => `<p class="ho-said">${esc(n)}</p>`).join('')}
      <div class="ho-row">${t.status === 'done' ? press(`todo:${t.id}`, W.reopen) : press(`done:${t.id}`, W.finish)}${press(`drop:${t.id}`, W.remove, W.removeSure)}</div></article>`).join('') : `<p>${esc(W.none)}</p>`;
    if (list !== drawnList) { $('[data-list]').innerHTML = list; drawnList = list; }
    if (open && !keys) return;                                    // a bell is being set
    const name = (k) => `<div class="ho-name" data-name="${esc(k.id)}"><strong>${esc(k.name)}</strong> <span class="ho-soft">${esc(W.seen(day(k.last_seen)))}</span>
      <div class="ho-row"><button class="n-btn" type="button" data-do="bell:${esc(k.id)}" aria-expanded="${open === k.id}">${esc(k.bell.on ? W.bellOn(k.bell.most) : W.bellOff)}</button><button class="n-btn" type="button" data-do="tell:${esc(k.id)}" aria-expanded="${told === k.id}">${esc(W.tellAI(k.name))}</button>${k.on ? press(`take:${k.id}`, W.takeName, W.nameSure) : ''}</div>
      ${told === k.id ? `<div data-told><p>${esc(W.tellSay(k.name))}</p><p class="ho-said">${esc(nameSentence(k.name))}</p><button type="button" class="n-btn ho-main" data-do="copytell:${esc(k.id)}">${esc(W.copy)}</button></div>` : ''}
      ${open === k.id ? bellForm(k) : ''}</div>`;
    // Offered: names given, and AIs work was handed to, that are on no key yet. Whoever hands work over is usually a person.
    const taken = new Set(data.keys.map((k) => k.name.toLowerCase()));
    const offers = [...new Set([...offer, ...data.items.flatMap((t) => [t.owner, t.checker])].filter(Boolean).map((n) => n.toLowerCase()))]
      .filter((n) => !taken.has(n) && !data.items.some((t) => t.by.toLowerCase() === n));
    const rows = data.keys.filter((k) => !k.on).map((k) => {
      const all = [k, ...data.keys.filter((x) => x.on === k.id)];
      return `<div class="ho-item" data-key="${esc(k.id)}">${mayRows(k)}<p class="ho-soft">${esc(W.names)}</p>${all.map(name).join('')}
        <p><strong>${esc(W.another)}</strong></p><p class="ho-soft">${esc(W.anotherSay)}</p>
        ${offers.length ? `<div class="ho-row">${offers.map((n) => `<button class="n-btn" type="button" data-do="add:${esc(k.id)}:${esc(n)}">${esc(W.addThis(n))}</button>`).join('')}</div>` : ''}
        <form data-form="name" data-id="${esc(k.id)}" class="ho-row">${field('name', W.nameToo, `required ${one}`)}<button class="n-btn">${esc(W.addName)}</button></form>
        <div class="ho-row">${press(`take:${k.id}`, W.takeBack, W.takeSure(all.map((x) => x.name).join(', ')))}</div></div>`;
    }).join('') || `<p>${esc(W.noKeys)}</p>`;
    if (rows !== drawnKeys) {
      const typed = Object.fromEntries([...host.querySelectorAll('[data-form="name"]')].map((f) => [f.dataset.id, f.elements.name.value]));
      $('[data-keys]').innerHTML = rows; drawnKeys = rows;
      for (const f of host.querySelectorAll('[data-form="name"]')) f.elements.name.value = typed[f.dataset.id] || '';
    }
    const me = $('[name="by"]'), ais = data.keys.map((k) => k.name);
    $('datalist').innerHTML = [...new Set([...ais, ...data.items.flatMap((t) => [t.by, t.owner])])].map((n) => `<option value="${esc(n)}">`).join('');
    if (!me.value) me.value = [...data.items].reverse().find((t) => !ais.includes(t.by))?.by || '';      // as they wrote it last time
  }
  const feed = createSiteFeed({ ...opts, url: () => HANDOFFS_PATH, path: () => HANDOFFS_PATH,
    onData: (d) => { data = d; $('[data-in]').hidden = false; if ([W.lost, W.signIn].includes($('[data-say]').textContent)) say(''); draw(); },
    onFail: (s) => { if (s === 401) { data = null; $('[data-in]').hidden = true; } say(s === 401 ? W.signIn : W.lost); } });
  async function send(method, path, body) {
    const r = await sendToSite(method, HANDOFFS_PATH + path, body, opts);
    say(r.ok ? '' : r.said || W.failed);
    if (r.ok) await feed.read();
    return r;
  }

  async function addName(on, name) {
    const r = await send('POST', '/keys', { name, on });
    if (r.ok) { told = data?.keys.find((k) => k.on === on && k.name === r.body.name)?.id || ''; draw({ keys: true }); host.querySelector('[data-told] button')?.focus(); }
    return r.ok;
  }

  host.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const [what, id, name] = b.dataset.do.split(':');
    const again = ['drop', 'take'].includes(what) && arm !== b.dataset.do;
    arm = again ? b.dataset.do : '';
    if (what === 'copy') { say(await copy(made.key) ? W.copied : W.failed); return; }
    if (what === 'copytell') { say(await copy(nameSentence(data.keys.find((k) => k.id === id).name)) ? W.copied : W.failed); return; }
    if (what === 'add') { await addName(id, name); return; }
    if (what === 'yes' || what === 'no') {
      const always = !!b.closest('[data-ask]').querySelector('[data-always]')?.checked;
      for (const x of b.parentElement.children) x.disabled = true;          // one press, one answer
      const r = await send('POST', `/changes/${id}/${what}`, { always: what === 'yes' && always });
      if (!r.ok) { for (const x of b.parentElement.children) x.disabled = false; await feed.read(); say(r.said || W.failed); }
      else if (r.body?.state === 'failed') say(`${W.state.failed}: ${r.body.said}`);
      return;
    }
    if (what === 'again') { await send('PUT', `/keys/${id}/may`, { ask_again: name }); return; }
    if (what === 'tell') told = told === id ? '' : id;
    else if (what === 'bell') open = open === id ? '' : id;
    else if (!again && what === 'drop') await send('DELETE', `/${id}`);
    else if (!again && what === 'take') { if (open === id) open = ''; await send('DELETE', `/keys/${id}`); }
    else if (!again) await send('PATCH', `/${id}`, { status: what });
    draw({ keys: true });
    host.querySelector(`[data-do="${CSS.escape(b.dataset.do)}"]`)?.focus();
  }, { signal: ac.signal });
  host.addEventListener('change', async (e) => {
    if (e.target.name === 'most') $('[data-cost]').textContent = W.cost(e.target.value);
    const id = e.target.dataset?.may;
    if (!id) return;
    const r = await send('PUT', `/keys/${id}/may`, { level: e.target.value });
    if (!r.ok) { drawnKeys = ''; draw({ keys: true }); }                   // the box goes back to what is true
    host.querySelector(`[data-may="${CSS.escape(id)}"]`)?.focus();
  }, { signal: ac.signal });
  host.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, x.trim()]));
    if (f.dataset.form === 'add') {
      if ((await send('POST', '', v)).ok) for (const n of ['text', 'check', 'tell']) f.elements[n].value = '';
    } else if (f.dataset.form === 'name') {
      f.elements.name.value = '';
      if (!(await addName(f.dataset.id, v.name))) { const again = $(`[data-form="name"][data-id="${CSS.escape(f.dataset.id)}"]`); if (again) again.elements.name.value = v.name; }
    } else if (f.dataset.form === 'key') {
      const r = await send('POST', '/keys', v);
      if (!r.ok) return;
      f.reset(); made = r.body;
      $('[data-made]').innerHTML = `<p>${esc(W.keyOnce)}</p><div class="ho-row"><code>${esc(made.key)}</code><button class="n-btn" type="button" data-do="copy:">${esc(W.copy)}</button></div>`;
    } else {
      const r = await send('PUT', `/keys/${f.dataset.id}/bell`, { on: e.submitter?.value !== 'off', most: Number(v.most), ...(v.url || v.token ? { url: v.url, token: v.token } : {}) });
      f.elements.token.value = '';
      if (r.ok) { open = ''; draw({ keys: true }); }
    }
  }, { signal: ac.signal });
  return { ready: feed.read(), read: feed.read, offer(names) { offer = names; draw(); }, destroy() { ac.abort(); feed.destroy(); host.innerHTML = ''; } };
}
