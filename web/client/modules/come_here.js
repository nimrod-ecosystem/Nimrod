// modules/come_here.js -- "COME HERE WHEN YOU HAVE A MINUTE", SENT (notifications step 1, note HI 3; Mike named the kind).
//
// A button for each person on the account but the one this screen is for: a press puts "come here when you have a
// minute" in that person's mailbox (notify.js), and every screen of theirs shows it and says it once (notify_host.js).
// The panel says "Sent to Robin." under the buttons.
//
// WHAT THE BUTTONS SEND (step 2): a setting, "come here when you have a minute" by default, or "are you hungry?" (any
// kind in notify.js). Each carries its answers; the reply shows on this person's own screens ("Robin: On my way").
// GROUPS (step 3, Mike: "notification groups"): a button for each of the account's groups ("Upstairs"), made on the
// Notifications settings page; a press sends one letter to each person on it but this screen's own, and each answers
// for themselves. EVERYBODY: a button for everybody else on the account, with no group to make first - a setting
// (`everybody`), on by default, because "tell the whole house" is the commonest group there is; off for a panel that
// should only ever ask one person or one group. It shows only when there are two or more to send to (with one, it is
// that person's own button twice).
// SOME REACHED, SOME NOT: said by name ("Sent to Robin. Sam was not reached: press Upstairs again to try Sam."), and the
// next press of that group tries only the ones missed, so nobody gets the same question twice.
// WHO IS ON THE LIST: only people this account looks after (notify.js `reachable`): a card for somebody whose profile
// lives on another login is read by their own login's screens, not this card's, so a letter there would reach nobody.
// FROM WHOM: the screen's person, by name, so the notice reads "Sam: come here when you have a minute". A screen with no
// person yet sends as "Somebody" rather than refusing: the message still gets the person where they are needed.
// SIGNED IN, ON A PAGE THAT ONLY TRIES IT (2026-12-26). Mike, signed in, opened this on the Modules page and read "This
// screen is not signed in to an account". A module that is not on your screen is tried there in a sandbox with no account
// (module_try.js), and the sandbox was what answered. The page does say who is looking (kiosk.js `personHost`, as Game jam
// reads it), so with no mailbox of the screen's own, that person's account is used: their people, their groups, and a press
// that really asks. ARGUED: a try that sends nothing would be safer from a stray press, but it would say "Sent" and lie, or
// say it cannot, which is what he met; a press on somebody's name is on purpose, and the panel says it is real.
// WHAT NEEDS SETTING UP is one sentence and where to do it. A link only on a page (`links`): on a real screen it would open
// over the screen, with no way back for somebody who cannot reach a keyboard, so there it is words.
// WALKED like every panel: a turn lights each button in turn, a press presses it (control_walk.js).
// BY VOICE, IN ONE BREATH (chat note HN 2, Mike 2026-12-02: "We need it to all work in one breath"): "computer please ask
// Robin to come", "computer please Robin, come here", "... ask everybody to come",
// "... ask Upstairs to come". The panel tells the speech layer its people's and groups' names, as the AI panel tells it
// its own (input_speech.js "ASK <NAME>": only said to the screen, a command always wins). *** THE WORDS MUST SAY WHAT THE
// BUTTONS SEND *** (`VOICE_WORDS`): "come" for come-here, "hungry" or "eat" for are-you-hungry, and for the emergency
// "come", "help" or "now". Argued: the buttons send one fixed message, so "ask Robin what time it is" sending "come here"
// would put words in somebody's mouth, and on a panel set to the emergency, a passing "Robin, what time is it" said after
// the wake phrase would send an emergency through Do not disturb. Nothing fitting: nothing is sent, and the panel says
// what to say. "Ask Robin" alone sends nothing either, for the same reason.
// NOT A WAY TO CALL FOR HELP: a household message. EMERGENCY (step 5) is one of the kinds the buttons can send; while it is
// chosen the panel says, under the buttons, aac_design.md section 8's own sentences (notify.js EMERGENCY_BOUNDARY), and
// the setting says them beside the choice.

import { registerModule } from '../module.js';
import { createControlWalk, bindWalk, walkVerbs } from '../control_walk.js';
import { NOTIFY_STREAM, NOTIFY_KINDS, notifyLetter, kindOf, reachable, groupsOf, EMERGENCY_BOUNDARY } from '../notify.js';
import { createProfilesClient } from '../profile.js';
import { createEvents } from '../events.js';
import { createState } from '../state.js';
import { SPEECH_ASK_TARGET_TOPIC, SPEECH_ASK_TOPIC, askName, normalize } from '../input_speech.js';

export const COME_HERE_TYPE = 'come_here';
export const COME_HERE_VERB_TOPICS = walkVerbs(COME_HERE_TYPE);
export const COME_HERE_DEFAULT_KIND = 'come-here';
export const EVERYBODY_ID = '*everybody';
export const COME_HERE_SETTINGS = Object.freeze([
  { key: 'kind', label: 'The buttons send', kind: 'choice', default: COME_HERE_DEFAULT_KIND, level: 'standard',
    options: NOTIFY_KINDS.map((k) => ({ value: k.id, label: k.label })),
    // Beside the choice, where the emergency kind is chosen (aac_design.md section 8's own sentences).
    note: `“Emergency: come now” reaches people on this account, through Do not disturb. ${EMERGENCY_BOUNDARY}` },
  { key: 'everybody', label: 'A button for everybody else', kind: 'boolean', default: true, level: 'standard' },
]);
const kindFrom = (row) => (kindOf(row?.kind) && row.kind !== 'reply' ? row.kind : COME_HERE_DEFAULT_KIND);
// By voice: a word the asking must hold for each kind the buttons can send (the rule above), and what to say instead.
export const VOICE_WORDS = Object.freeze({
  'come-here': Object.freeze({ words: Object.freeze(['come']), say: 'to come' }),
  hungry: Object.freeze({ words: Object.freeze(['hungry', 'eat', 'food']), say: 'if they are hungry' }),
  emergency: Object.freeze({ words: Object.freeze(['come', 'help', 'now']), say: 'to come now' }),
});
/** Do these words (what followed "ask <name>") say what kind `kind` sends? PURE. */
export function voiceFits(kind, text) {
  const v = VOICE_WORDS[kind];
  const said = normalize(text).split(' ');
  return !!v && v.words.some((w) => said.includes(w));
}

const DASHBOARDS_HREF = '/home.html?tab=screens';   // My dashboards: people are added there, and a dashboard made for one

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** "Robin", "Robin and Sam", "Robin, Sam and Lee". */
const names = (ps) => { const n = ps.map((p) => p.name || 'Somebody'); return n.length < 2 ? (n[0] || '') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`; };

const STYLE = `
.ch-root{box-sizing:border-box;height:100%;overflow:auto;padding:14px 18px;color:var(--text)}
.ch-root h2{margin:0 0 4px;font-size:1.25em}
.ch-root .ch-lead{margin:0 0 12px;color:var(--text-muted)}
.ch-root a{color:inherit;font-weight:700}
.ch-list{display:flex;flex-wrap:wrap;gap:10px}
.ch-groups{margin-top:12px}
.ch-groups:empty{display:none}
.ch-btn{min-height:56px;min-width:9em;padding:10px 18px;border:2px solid var(--border);border-radius:14px;background:var(--surface);color:var(--text);font:inherit;font-size:1.1em;font-weight:700;cursor:pointer}
.ch-btn.ch-group{border-style:dashed}
.ch-btn:hover:not(:disabled){background:var(--surface-alt)}
.ch-btn:disabled{opacity:.5;cursor:default}
.ch-root .is-scan{outline:4px solid var(--scan-ring, var(--highlight));outline-offset:2px}
.ch-said{min-height:1.4em;margin:12px 0 0;font-weight:700}
`;

/**
 * The panel, apart from the runtime. `people()`: async [{ id, name, home? }]; `self()`: { id, name } of the screen's
 * person; `send(toId, letter)`: async, appends to that person's mailbox. `groups()`: the account's groups row
 * ({ groups: [...] }, notify.js) or null; `everybody()`: whether to offer the Everybody button.
 */
export function mountComeHere(mount, { people, self = () => ({ id: '', name: '' }), send, kind = () => COME_HERE_DEFAULT_KIND,
  groups = () => null, everybody = () => true, canSend = () => true, screens = null, onNames = () => {},
  trying = () => false, links = false } = {}) {
  // `trying()`: on a page that only tries the module, and it works all the same (the header). `links`: a page, not a screen.
  // (2026-12-01, chat note HK 3: "does nothing on the Pi") NEVER SILENT. `canSend()` false: this screen has no account to
  // send through (signed out, a preview), said instead of buttons that fail. `screens()`: async Map(person id -> how many
  // screens are set to them); a message shows only on a screen set to its person, so somebody with none is told about
  // ("Lee has no screen yet, so it shows nowhere"), not silently sent into the dark. Absent: not said.
  const KIND = () => { try { return kindFrom({ kind: kind() }); } catch { return COME_HERE_DEFAULT_KIND; } };
  const doc = mount.ownerDocument;
  const style = doc.createElement('style');
  style.textContent = STYLE;
  const root = doc.createElement('div');
  root.className = 'ch-root';
  const link = (href, words) => (links ? `<a href="${esc(href)}" target="_blank" rel="noopener" data-walk-skip>${esc(words)}</a>` : esc(words));
  // What it is for, at a glance: the module's own name for the usual kind, the question or alarm for the others.
  const titleWords = () => (KIND() === COME_HERE_DEFAULT_KIND ? 'Ask someone to come' : kindOf(KIND()).label);
  root.innerHTML = `<h2 data-ch-title>${esc(titleWords())}</h2><p class="ch-lead" data-ch-lead></p>`
    + '<div class="ch-list" data-ch-list><p>Loading…</p></div><div class="ch-list ch-groups" data-ch-groups></div>'
    + '<p class="ch-said" data-ch-said role="status" aria-live="polite"></p>'
    + `<p class="ch-lead ch-bound" data-ch-boundary hidden>Only people on this account. ${esc(EMERGENCY_BOUNDARY)}</p>`;
  mount.append(style, root);
  const list = root.querySelector('[data-ch-list]');
  const glist = root.querySelector('[data-ch-groups]');
  const said = root.querySelector('[data-ch-said]');
  const bound = root.querySelector('[data-ch-boundary]');
  const lead = root.querySelector('[data-ch-lead]');
  /** What a press does, with the very words they will get; then what is missing here, if anything is. */
  function drawLead(show) {
    lead.hidden = !show;
    if (!show) return;
    const me = self() || {};
    let real = false;
    try { real = trying() === true; } catch { real = false; }
    lead.innerHTML = `Press a name. Their screen shows and says “${esc(me.name || 'Somebody')}: ${esc(kindOf(KIND()).words)}”.`
      + (me.id ? ' Their answer comes back to your screen.' : ` <span data-ch-why="no-person">This screen is not set to a person yet, so it asks as “Somebody” and no answer can come back. To set it, press the name on the bar.</span>`)
      + (real ? ' <span data-ch-real>You are only trying this module, but it is real: a press asks them.</span>' : '');
  }
  // The boundary, said in the panel whenever its buttons send an urgent kind (emergency): never a way to summon help.
  const showBound = () => { bound.hidden = !kindOf(KIND())?.urgent; };
  showBound();
  let torn = false;
  let all = [];        // everybody reachable from this account
  let others = [];     // ...but this screen's person
  let sets = [];       // [{ id, name, members }]: the groups (and Everybody) with somebody to send to
  const missed = new Map();   // group id -> [person]: who the last press of it did not reach

  function drawGroups() {
    const me = self() || {};
    let gs = [];
    try { gs = groupsOf(groups?.() || null, all); } catch { gs = []; }
    sets = gs.map((g) => ({ ...g, members: g.members.filter((m) => m.id !== me.id) })).filter((g) => g.members.length);
    let every = true;
    try { every = everybody() !== false; } catch { every = true; }
    if (every && others.length >= 2) sets.push({ id: EVERYBODY_ID, name: 'Everybody', members: others.map((p) => ({ id: p.id, name: p.name })) });
    glist.innerHTML = sets.map((g) => `<button type="button" class="ch-btn ch-group" data-ch-group="${esc(g.id)}"`
      + ` title="${esc(names(g.members))}">${esc(g.name)}</button>`).join('');
    tellNames();
  }
  // The names the speech layer may hear after "ask": each person's, each group's, and Everybody's.
  const spokenNames = () => [...others.map((p) => p.name), ...sets.map((g) => g.name)].filter(Boolean);
  function tellNames() { try { onNames(spokenNames()); } catch (err) { console.error('come here: names', err); } }

  /** "ask <name> <text>" heard (one breath): send to that person or group when the words say what is sent. */
  async function byVoice(name, text) {
    const n = askName(name);
    const p = others.find((x) => askName(x.name) === n);
    const g = p ? null : sets.find((x) => askName(x.name) === n);
    if (!p && !g) return false;
    const k = KIND();
    if (!voiceFits(k, text)) {
      const who = p ? (p.name || 'them') : g.name;
      said.textContent = `Not sent. To send “${kindOf(k).label}”, say “ask ${who} ${VOICE_WORDS[k]?.say || 'to come'}”.`;
      return false;
    }
    if (p) return sendTo(p.id);
    const r = await sendGroup(g.id);
    return r.reached.length > 0;
  }

  let counts = null;   // Map(person id -> screens) when known
  const noScreen = (ps) => (counts ? ps.filter((p) => (counts.get(p.id) || 0) === 0) : []);
  /** " Lee has no screen yet, so it shows nowhere for them." for the reached ones with none; '' otherwise. */
  const noScreenWords = (ps) => {
    const none = noScreen(ps);
    if (!none.length) return '';
    return ` ${names(none)} ${none.length > 1 ? 'have' : 'has'} no screen yet, so it shows nowhere for ${none.length > 1 ? 'them' : names(none)}:`
      + ' make them a dashboard on My dashboards, and open it where they are.';
  };

  async function draw() {
    let ok = true;
    try { ok = canSend() !== false; } catch { ok = true; }
    if (!ok) {
      drawLead(false);
      const loc = doc.defaultView?.location;
      const back = loc ? `?next=${encodeURIComponent(loc.pathname + loc.search)}` : '';
      list.innerHTML = `<p data-ch-why="no-account">This asks the people on your account to come to you. Nobody is signed in here yet. ${link(`/auth/login${back}`, 'Sign in')}, and a button for each of them shows here.</p>`;
      glist.innerHTML = '';
      others = []; sets = [];
      tellNames();
      return;
    }
    let got = [];
    try { got = (await people()) || []; } catch (err) { console.error('come here: the people', err); got = null; }
    if (torn) return;
    if (got === null) { drawLead(false); list.innerHTML = '<p data-ch-why="unread">The people on this account could not be read just now. Check the connection.</p>'; glist.innerHTML = ''; return; }
    try { counts = typeof screens === 'function' ? await screens() : null; } catch { counts = null; }
    if (torn) return;
    const me = self() || {};
    all = reachable(got);
    others = all.filter((p) => p.id !== me.id);
    drawLead(others.length > 0);
    // Who is not offered, and why, in plain words (a card whose profile is on another login is read there, not here).
    const away = (got || []).filter((p) => p && p.id && p.home === false && p.id !== me.id);
    const awayNote = away.length ? `<p class="ch-lead" data-ch-why="away">Not offered: ${esc(names(away))}. ${away.length > 1 ? 'Their profiles are' : 'Their profile is'} on their own login, and a message from here does not reach it.</p>` : '';
    list.innerHTML = others.length
      ? others.map((p) => `<button type="button" class="ch-btn" data-ch-to="${esc(p.id)}">${esc(p.name || 'Somebody')}</button>`).join('') + awayNote
      : `<p data-ch-why="nobody">Nobody to ask yet${me.name ? `: ${esc(me.name)} is the only person on this account this screen can reach` : ''}. Add a person on ${link(DASHBOARDS_HREF, 'My dashboards')}, and a button for them shows here.</p>${awayNote}`;
    drawGroups();
  }

  /** Send one letter to each of `targets`; resolves to { reached, missed } (people). */
  async function sendAll(targets) {
    const me = self() || {};
    const reached = [], lost = [];
    let why = '';
    await Promise.all(targets.map(async (p) => {
      const letter = notifyLetter(KIND(), { fromId: me.id, fromName: me.name, toId: p.id, toName: p.name });
      if (!letter) { lost.push(p); return; }
      try { await send(p.id, letter); reached.push(p); } catch (err) {
        console.error('come here: sending', err);
        lost.push(p);
        // The server's own reason, when it gave one (a refused write says why: room, sign-in), in a few words.
        const m = String(err?.message || '');
        if (!why && /\b(401|403|404|413|507)\b/.test(m)) why = /401/.test(m) ? 'this screen is signed out' : /40[34]/.test(m) ? 'the server would not take it' : 'the account is out of room';
      }
    }));
    const order = (a) => targets.filter((p) => a.includes(p));
    return { reached: order(reached), missed: order(lost), why };
  }

  async function sendTo(id) {
    const p = others.find((x) => x.id === id);
    if (!p) return false;
    const btn = list.querySelector(`[data-ch-to="${CSS.escape(id)}"]`);
    if (btn) btn.disabled = true;
    try {
      const r = await sendAll([p]);
      if (!torn) said.textContent = r.reached.length ? `Sent to ${p.name || 'them'}.${noScreenWords(r.reached)}`
        : `That did not reach ${p.name || 'them'}${r.why ? ` (${r.why})` : ''}. Check the connection and press again.`;
      return r.reached.length === 1;
    } finally { if (btn) btn.disabled = false; }
  }

  /** Press a group (or Everybody): one letter to each on it, or, after a press that missed some, to those only. */
  async function sendGroup(id) {
    const g = sets.find((x) => x.id === id);
    if (!g) return { reached: [], missed: [] };
    const again = (missed.get(id) || []).filter((p) => g.members.some((m) => m.id === p.id));
    const targets = again.length ? again : g.members;
    const btn = glist.querySelector(`[data-ch-group="${CSS.escape(id)}"]`);
    if (btn) btn.disabled = true;
    let r;
    try { r = await sendAll(targets); } finally { if (btn) btn.disabled = false; }
    if (r.missed.length) missed.set(id, r.missed); else missed.delete(id);
    if (!torn) {
      if (!r.missed.length) said.textContent = `Sent to ${g.name}: ${names(r.reached)}.${noScreenWords(r.reached)}`;
      else if (!r.reached.length) said.textContent = `That did not reach ${names(r.missed)}. Check the connection and press ${g.name} again.`;
      else said.textContent = `Sent to ${names(r.reached)}. ${names(r.missed)} ${r.missed.length > 1 ? 'were' : 'was'} not reached: press ${g.name} again to try ${r.missed.length > 1 ? 'them' : names(r.missed)}.`;
    }
    return r;
  }

  const onClick = (e) => {
    const b = e.target?.closest?.('[data-ch-to]');
    if (b && !b.disabled) { sendTo(b.dataset.chTo); return; }
    const g = e.target?.closest?.('[data-ch-group]');
    if (g && !g.disabled) sendGroup(g.dataset.chGroup);
  };
  root.addEventListener('click', onClick);
  const ready = draw();
  return {
    root, ready, sendTo, sendGroup, byVoice, spokenNames,
    /** The groups row changed (another screen saved it): redraw the group buttons only. */
    groupsChanged() { if (!torn) drawGroups(); },
    async refresh() { const t = root.querySelector('[data-ch-title]'); if (t) t.textContent = titleWords(); showBound(); await draw(); },
    destroy() { torn = true; root.removeEventListener('click', onClick); style.remove(); root.remove(); },
  };
}

registerModule(
  { type: COME_HERE_TYPE, title: 'Ask someone to come', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'Ask someone in the house to come to you. Press their name, and their screen shows and says “come here when you have a minute”. Their answer comes back to yours.',
    settings: COME_HERE_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let panel = null, walk = null, offWalk = null, groupsRow = null, offGroups = null, offState = null, offAsk = null;
    // By voice (one breath): the names this panel answers to, told to the speech layer, withdrawn while hidden or gone.
    let heardNames = [], hidden = false, torn = false, askSig = '';
    const announce = () => {
      const open = !torn && !hidden && heardNames.length > 0;
      const sig = JSON.stringify([open, heardNames]);
      if (sig === askSig) return;
      askSig = sig;
      try { bus?.publish?.(SPEECH_ASK_TARGET_TOPIC, { source: COME_HERE_TYPE, instanceId: ctx.instanceId || null, open, names: heardNames, notes: false }); }
      catch (err) { console.error('come here: ask target', err); }
    };
    const onAsk = (p) => {
      if (torn || !p || typeof p !== 'object' || p.kind !== 'ask' || (p.to ?? null) !== (ctx.instanceId || null)) return;
      panel?.byVoice(p.name, p.text || '');
    };
    return {
      async init() {
        const personName = () => { try { return ctx.noteContext?.()?.person || ''; } catch { return ''; } };
        const screenPerson = () => { try { return ctx.personId || ''; } catch { return ''; } };
        // A mailbox of the screen's own at all (its maker gives none signed out or on a page that only tries this).
        const ownBox = () => {
          if (typeof ctx.makePersonEvents !== 'function') return false;
          try { const b = ctx.makePersonEvents(screenPerson() || 'probe', NOTIFY_STREAM); if (!b) return false; b.destroy?.(); return true; } catch { return false; }
        };
        // The header, "SIGNED IN, ON A PAGE THAT ONLY TRIES IT": whoever the page says is looking, and their account.
        const page = !ownBox() && ctx.personHost?.personId ? ctx.personHost : null;
        const user = page ? page.user ?? page.history?.user ?? null : null;
        const push = page?.history?.push;
        const site = page ? createProfilesClient({ user }) : ctx.profiles;
        const makeBox = page ? (pid, stream) => createEvents({ url: site.personEventsURL(pid, stream), user, ...(push ? { push } : {}) }) : ctx.makePersonEvents;
        const personId = () => (page ? page.personId : screenPerson());
        let cardName = '';   // the person's name as their card has it, for a page or a screen whose bar has not said it
        try {
          groupsRow = page ? createState({ url: site.notifyGroupsURL(), user, cacheKey: `account:${user}:notify-groups`, ...(push ? { push } : {}) })
            : typeof ctx.makeNotifyGroups === 'function' ? ctx.makeNotifyGroups() : null;
        } catch { groupsRow = null; }
        panel = mountComeHere(mount, {
          people: async () => {
            try { await ctx.personKnown?.whenSettled?.(); } catch { /* drawn without */ }
            try { await groupsRow?.load?.(); } catch { /* drawn without groups; they come with the next push */ }
            if (typeof site?.people !== 'function') return [];
            const rows = ((await site.people(personId() || undefined)) || []).map((p) => ({ id: p.id, name: p.name, home: p.home }));
            cardName = rows.find((p) => p.id === personId())?.name || '';
            return rows;
          },
          self: () => ({ id: personId(), name: personName() || cardName }),
          trying: () => !!page,
          links: ctx.isScreen === false,
          kind: () => (state?.get?.() || {}).kind,
          everybody: () => (state?.get?.() || {}).everybody,
          groups: () => groupsRow?.get?.() || null,
          canSend: () => !!page || ownBox(),
          // How many screens each person has: a message shows only on a screen set to its person.
          screens: async () => {
            if (typeof site?.list !== 'function') return null;
            const rows = await site.list();
            // None at all is not an answer: a page showing this module hands it an empty list on purpose (module_try.js),
            // and reading that as "nobody has a screen" said so about everybody.
            if (!Array.isArray(rows) || !rows.length) return null;
            const m = new Map();
            for (const r of rows) if (r?.person_id) m.set(r.person_id, (m.get(r.person_id) || 0) + 1);
            return m;
          },
          send: async (toId, letter) => {
            const box = typeof makeBox === 'function' ? makeBox(toId, NOTIFY_STREAM) : null;
            if (!box) throw new Error('come here: this screen has no mailbox to send through');
            try { await box.append(letter.kind, letter.data); } finally { try { box.destroy?.(); } catch { /* gone */ } }
          },
          onNames: (ns) => { heardNames = ns; announce(); },
        });
        try { const off = bus?.subscribe?.(SPEECH_ASK_TOPIC, onAsk); offAsk = typeof off === 'function' ? off : null; } catch { offAsk = null; }
        offState = state?.subscribe?.(() => { panel?.refresh(); }) || null;
        try { offGroups = groupsRow?.subscribe?.(() => { panel?.groupsChanged(); }) || null; groupsRow?.startPolling?.(); } catch (err) { console.error('come here: groups', err); }
        walk = createControlWalk(panel.root);
        offWalk = bindWalk(bus, COME_HERE_TYPE, walk);
        await panel.ready;
      },
      async refresh() { await panel?.refresh(); },
      onResize() {},
      onHide() { hidden = true; announce(); },
      onShow() { hidden = false; announce(); },
      destroy() {
        torn = true; announce();
        try { offAsk?.(); } catch { /* gone */ }
        try { offWalk?.(); } catch { /* gone */ }
        try { typeof offState === 'function' && offState(); } catch { /* gone */ }
        try { typeof offGroups === 'function' && offGroups(); } catch { /* gone */ }
        try { groupsRow?.destroy?.(); } catch { /* gone */ }
        groupsRow = null;
        walk?.destroy(); walk = null;
        try { panel?.destroy(); } catch { /* gone */ }
        panel = null;
        mount.innerHTML = '';
      },
      __probe: () => ({ buttons: panel ? panel.root.querySelectorAll('[data-ch-to]').length : 0,
        groups: panel ? panel.root.querySelectorAll('[data-ch-group]').length : 0 }),
    };
  },
);
