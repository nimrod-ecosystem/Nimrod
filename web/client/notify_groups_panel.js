// notify_groups_panel.js -- THE ACCOUNT'S NOTIFICATION GROUPS, MADE AND CHANGED (notifications step 3, 2026-11-30).
//
// A card on the Notifications settings page (and so in its panel, modules/settings_pages.js). A group is a few of the
// account's people under one name ("Upstairs"); "Ask someone to come" (modules/come_here.js) shows it as one button that
// asks everybody on it. The rules and the row are notify.js "GROUPS"; the server keeps it (notify_groups.py), one row for
// the whole login, so a change here reaches every screen.
//
// EVERY CHANGE IS SAVED AS IT IS MADE (a tick, a name): no Save button to forget, as the other cards on this page.
// Rename and Remove ask in place (ask_in_place.js), never in a browser box a switch cannot reach; Remove asks first,
// because the group's list goes with it. Nobody answering: nothing happens.
// THE LIST OF PEOPLE: only the ones this account looks after (notify.js `reachable`), the same as the sending panel.
// A CHANGE FROM ANOTHER SCREEN redraws the card, but not while a question is open here (it would take the question away
// under the person answering it): then once it is answered.

import { reachable, groupsOf, addGroup, renameGroup, removeGroup, setMember, GROUPS_MAX, GROUP_NAME_MAX,
  NOTIFY_KINDS, comesThrough, throughRow, EMERGENCY_BOUNDARY, NOTIFY_SHOW, showOf, URGENT_REPEATS, urgentRepeatSecOf } from './notify.js';
import { ASK_EVERYBODY, ASK_ALL, ASK_SIGNIN, askablePeople, DND_QUESTION, QUESTION_MAX, nudgeMinOf } from './dnd.js';
import { confirmInPlace, promptInPlace } from './ask_in_place.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * host     where the card goes (appended)
 * groups   the account's groups row: a state handle ({ load, get, set, flush, subscribe, startPolling, destroy }), or null
 *          where there is no account row (signed out, a local backend): the card says so
 * people   async () => [{ id, name, home? }]: the account's people
 */
export function mountNotifyGroups(host, { groups = null, people = async () => [] } = {}) {
  const doc = host.ownerDocument;
  const card = doc.createElement('div');
  card.className = 'h-card';
  card.dataset.notifyGroups = '';
  card.innerHTML = `<div class="h-card-head"><h2>Groups</h2><span class="h-hint">shared by every screen on this account</span></div>
    <p class="h-hint">A group is a few of the people on this account under one name, such as “Upstairs”. “Ask someone to
      come” shows each group as one button that asks everybody on it.</p>
    <div data-ng-list><p class="h-loading">Loading…</p></div>
    <div class="i-add"><button type="button" class="h-btn" data-ng-add>Add a group</button></div>
    <p class="h-hint" data-ng-said role="status" aria-live="polite"></p>`;
  host.append(card);
  const listEl = card.querySelector('[data-ng-list]');
  const said = card.querySelector('[data-ng-said]');
  const addBtn = card.querySelector('[data-ng-add]');
  let who = [];
  let torn = false, off = null, later = false;

  const row = () => { try { return groups?.get?.() || {}; } catch { return {}; } };
  const asking = () => !!card.querySelector('[data-ask-in-place]');

  function draw() {
    if (torn) return;
    if (asking()) { later = true; return; }
    later = false;
    if (!groups) {
      listEl.innerHTML = '<p class="h-hint">Groups are kept with the account. Sign in, and they show here.</p>';
      addBtn.hidden = true;
      return;
    }
    const gs = groupsOf(row(), who);
    const full = gs.length >= GROUPS_MAX;
    addBtn.disabled = full;
    addBtn.title = full ? `An account keeps at most ${GROUPS_MAX} groups.` : '';
    listEl.innerHTML = gs.length ? gs.map((g) => {
      const on = new Set(g.members.map((m) => m.id));
      return `<div class="ng-group" data-ng-group="${esc(g.id)}">
        <div class="ng-head"><b data-ng-name>${esc(g.name)}</b>
          <button type="button" class="h-btn" data-ng-rename>Rename</button>
          <button type="button" class="h-btn h-danger" data-ng-remove>Remove</button></div>
        <div class="ng-people">${who.map((p) => `<label class="ng-person"><input type="checkbox" data-ng-person="${esc(p.id)}"${on.has(p.id) ? ' checked' : ''}>
          ${esc(p.name || 'Somebody')}</label>`).join('')}</div>
        ${g.members.length ? '' : '<p class="h-hint">Nobody on it yet: tick the people who belong.</p>'}
      </div>`;
    }).join('') : '<p class="h-none">No groups yet.</p>';
  }

  async function save(next, words) {
    if (!groups) return false;
    try {
      groups.set({ groups: next.groups });
      await groups.flush?.();
      if (!torn) said.textContent = words || '';
      return true;
    } catch (err) {
      console.error('groups: saving', err);
      if (!torn) said.textContent = 'That change did not save. Check the connection and try again.';
      return false;
    } finally { if (!torn) draw(); }
  }

  async function onClick(e) {
    const t = e.target;
    if (t?.closest?.('[data-ng-add]')) {
      const name = await promptInPlace(addBtn, { label: 'Name the group:', save: 'Add it', maxLength: GROUP_NAME_MAX });
      if (name == null || torn) { if (later) draw(); return; }
      const next = addGroup(row(), name);
      if ((next.groups || []).length === (row().groups || []).length) { said.textContent = 'A group needs a name.'; if (later) draw(); return; }
      await save(next, `Added ${next.groups[next.groups.length - 1].name}. Tick the people who belong.`);
      return;
    }
    const box = t?.closest?.('[data-ng-group]');
    if (!box) return;
    const id = box.dataset.ngGroup;
    const name = box.querySelector('[data-ng-name]')?.textContent || '';
    const btn = t.closest('button');
    if (btn?.matches('[data-ng-rename]')) {
      const v = await promptInPlace(btn, { label: 'Rename this group to:', value: name, maxLength: GROUP_NAME_MAX });
      if (v == null || !v.trim() || torn) { if (later) draw(); return; }
      await save(renameGroup(row(), id, v), 'Renamed.');
    } else if (btn?.matches('[data-ng-remove]')) {
      const yes = await confirmInPlace(btn, { lines: [`Remove the group ${name}?`, 'The people stay; only the group goes.'], yes: 'Yes, remove it' });
      if (!yes || torn) { if (later) draw(); return; }
      await save(removeGroup(row(), id), `Removed ${name}.`);
    }
  }

  async function onChange(e) {
    const box = e.target?.closest?.('[data-ng-group]');
    const pid = e.target?.dataset?.ngPerson;
    if (!box || !pid) return;
    await save(setMember(row(), box.dataset.ngGroup, pid, !!e.target.checked), 'Saved.');
  }

  card.addEventListener('click', onClick);
  card.addEventListener('change', onChange);

  async function refresh() {
    try { who = reachable(await people()); } catch (err) { console.error('groups: the people', err); who = []; }
    try { await groups?.load?.(); } catch { /* drawn from what is held */ }
    draw();
  }
  const ready = (async () => {
    await refresh();
    if (torn || !groups) return;
    try { off = groups.subscribe?.(() => draw()) || null; groups.startPolling?.(); } catch (err) { console.error('groups: keeping up', err); }
  })();

  return {
    card, ready, refresh,
    destroy() {
      torn = true;
      card.removeEventListener('click', onClick);
      card.removeEventListener('change', onChange);
      try { typeof off === 'function' && off(); } catch { /* gone */ }
      card.remove();
    },
  };
}

// =====================================================================================================================
// WHAT COMES THROUGH DO NOT DISTURB (notifications step 5, 2026-12-01). Mike, 2026-11-30 (row 2.382): emergency breaks
// through Do not disturb by default, "still a setting per notification kind". A tick per kind, on the PERSON's own
// notifications row (notify.js `comesThrough`, NOTIFY_SEEN_KEY): this is a choice about them, so it is the page's
// person's, not the account's. Saved as it is ticked. Without a person (nobody chosen yet): it says so.
// =====================================================================================================================
// AND WHOM THEIR OWN WARNING ASKS (Mike, 2026-12-01, row 2.386; dnd.js askList): a choice on the person's Do not disturb
// row (`askTo`): Everybody (the default: everybody on the account but them), one of the account's groups, or one person.
/**
 * host    where the card goes (appended)
 * state   the person's notifications row (a state handle) or null
 * dnd     the person's Do not disturb row (a state handle) or null: the "warning asks" choice is shown only with it
 * people  async () => [{ id, name, home? }]; groups: the account's groups row handle or null; selfId: the person's id
 */
export function mountNotifyThrough(host, { state = null, dnd = null, people = async () => [], groups = null, selfId = '' } = {}) {
  const doc = host.ownerDocument;
  const card = doc.createElement('div');
  card.className = 'h-card';
  card.dataset.notifyThrough = '';
  card.innerHTML = `<div class="h-card-head"><h2>While Do not disturb is on</h2><span class="h-hint">this person’s own</span></div>
    <p class="h-hint">Messages wait while Do not disturb is on, and show when it ends. A ticked kind comes through anyway.</p>
    <div data-nt-list></div>
    <label class="ng-person" data-nt-show-row hidden>On their screens, a notification shows as
      <select data-nt-show>${NOTIFY_SHOW.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}</select></label>
    <p class="h-hint" data-nt-show-hint hidden>An emergency always shows in the corner, ahead of everything else. Nobody pressing OK, each goes by itself after a while.</p>
    <label class="ng-person" data-nt-repeat-row hidden>While an emergency waits for an answer, a soft chime plays
      <select data-nt-repeat>${URGENT_REPEATS.map((o) => `<option value="${o.value}">${esc(o.label)}</option>`).join('')}</select></label>
    <div data-nt-ask hidden><label class="ng-person">When this person wants Do not disturb, it asks
      <select data-nt-ask-to></select></label>
      <p class="h-hint">The people it asks get the question on their screens; a yes from anyone waits until Done. People
        this account looks after without a login of their own are asked only when chosen here.</p>
      <label class="ng-person">Their Do not disturb starts by
        <select data-nt-way><option value="ask">Asking, and waiting for the answers</option><option value="timed">A timed warning, then starting</option></select></label>
      <label class="ng-person">If nobody answers, offer “Start anyway” after
        <input type="number" min="1" max="120" step="1" data-nt-nudge> minutes</label>
      <p class="h-hint">After that long with no answer, the screen that asked shows a “Start anyway” button. Nobody answering
        never starts it by itself; it keeps asking.</p>
      <label class="ng-person">When somebody else wants Do not disturb, the question this person sees
        <input type="text" maxlength="${QUESTION_MAX}" data-nt-question placeholder="${esc(DND_QUESTION)}"></label>
      <p class="h-hint">Their own words, such as “Do you need to leave your office for anything?”. Empty: “${esc(DND_QUESTION)}”.
        Saved when you leave the box.</p></div>
    <p class="h-hint" data-nt-bound>“Emergency: come now” reaches people on this account. ${esc(EMERGENCY_BOUNDARY)}</p>
    <p class="h-hint" data-nt-said role="status" aria-live="polite"></p>`;
  host.append(card);
  const list = card.querySelector('[data-nt-list]');
  const said = card.querySelector('[data-nt-said]');
  const askBox = card.querySelector('[data-nt-ask]');
  const askSel = card.querySelector('[data-nt-ask-to]');
  const waySel = card.querySelector('[data-nt-way]');
  const nudgeIn = card.querySelector('[data-nt-nudge]');
  const questionIn = card.querySelector('[data-nt-question]');
  const showRow = card.querySelector('[data-nt-show-row]');
  const showHint = card.querySelector('[data-nt-show-hint]');
  const showSel = card.querySelector('[data-nt-show]');
  const repeatRow = card.querySelector('[data-nt-repeat-row]');
  const repeatSel = card.querySelector('[data-nt-repeat]');
  let torn = false, off = null, offDnd = null, offGroups = null, who = [], askWho = [];
  const row = () => { try { return state?.get?.() || {}; } catch { return {}; } };
  const dndRow = () => { try { return dnd?.get?.() || {}; } catch { return {}; } };

  function drawAsk() {
    if (!dnd) { askBox.hidden = true; return; }
    askBox.hidden = false;
    // (IA 2) their way of starting, the nudge, their own question: never changed under a hand that is in the field.
    const dr = dndRow();
    if (doc.activeElement !== waySel) waySel.value = dr.timed === true ? 'timed' : 'ask';
    if (doc.activeElement !== nudgeIn) nudgeIn.value = String(nudgeMinOf(dr));
    if (doc.activeElement !== questionIn) questionIn.value = typeof dr.question === 'string' ? dr.question : '';
    let gs = [];
    try { gs = groupsOf(groups?.get?.() || null, who); } catch { gs = []; }
    // (2026-12-13, notes JI 3 and JJ 5) the people a question can reach, cards taken over with their own login included.
    const others = askWho.filter((p) => p.id !== selfId);
    // (2026-12-14, row 2.589) Everybody on the account is the usual again; ASK_ALL, saved yesterday, reads as it.
    const opts = [[ASK_EVERYBODY, 'Everybody on this account (the usual)'],
      [ASK_SIGNIN, 'Only the people who sign in themselves'],
      ...gs.map((g) => [g.id, `The group ${g.name}`]), ...others.map((p) => [p.id, p.name || 'Somebody'])];
    const cur = dndRow().askTo === ASK_ALL ? ASK_EVERYBODY : (dndRow().askTo || ASK_EVERYBODY);
    const sig = JSON.stringify([opts, cur]);
    if (askSel.dataset.sig === sig) return;   // never redrawn under a hand that is choosing
    askSel.dataset.sig = sig;
    askSel.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')
      + (opts.some(([v]) => v === cur) ? '' : `<option value="${esc(cur)}" selected>Somebody no longer here (the usual is used)</option>`);
  }

  function draw() {
    if (torn) return;
    drawAsk();
    showRow.hidden = showHint.hidden = repeatRow.hidden = !state;
    if (!state) { list.innerHTML = '<p class="h-hint">Choose who this is for, above, and their choices show here.</p>'; return; }
    const r = row();
    if (doc.activeElement !== showSel) showSel.value = showOf(r);   // never changed under a hand that is choosing
    if (doc.activeElement !== repeatSel) {
      // A saved interval that is not one of the choices (a row written elsewhere) shows as itself, not as another.
      const v = urgentRepeatSecOf(r);
      if (![...repeatSel.options].some((o) => Number(o.value) === v)) repeatSel.insertAdjacentHTML('beforeend', `<option value="${v}">every ${v} seconds</option>`);
      repeatSel.value = String(v);
    }
    list.innerHTML = `<div class="ng-people">${NOTIFY_KINDS.map((k) => `<label class="ng-person"><input type="checkbox" data-nt-kind="${esc(k.id)}"${comesThrough(k.id, r) ? ' checked' : ''}>
      ${esc(k.label)}</label>`).join('')}</div>`;
  }
  async function onChange(e) {
    if (e.target === repeatSel && state) {
      try {
        state.set({ urgentRepeatSec: urgentRepeatSecOf({ urgentRepeatSec: Number(repeatSel.value) }) });
        await state.flush?.();
        if (!torn) said.textContent = 'Saved.';
      } catch (err) {
        console.error('notify: the emergency chime', err);
        if (!torn) said.textContent = 'That change did not save. Check the connection and try again.';
      }
      return;
    }
    if (e.target === showSel && state) {
      try {
        state.set({ show: showOf({ show: showSel.value }) });
        await state.flush?.();
        if (!torn) said.textContent = 'Saved.';
      } catch (err) {
        console.error('notify: how it shows', err);
        if (!torn) said.textContent = 'That change did not save. Check the connection and try again.';
      }
      return;
    }
    const dndField = e.target === waySel ? { timed: waySel.value === 'timed' }
      : e.target === nudgeIn ? { nudgeMin: nudgeMinOf({ nudgeMin: nudgeIn.value }) }
      : e.target === questionIn ? { question: questionIn.value.replace(/\s+/g, ' ').trim().slice(0, QUESTION_MAX) }
      : null;
    if (dndField && dnd) {
      try {
        dnd.set(dndField);
        await dnd.flush?.();
        if (!torn) said.textContent = 'Saved.';
      } catch (err) {
        console.error('dnd: their settings', err);
        if (!torn) said.textContent = 'That change did not save. Check the connection and try again.';
      }
      drawAsk();
      return;
    }
    if (e.target === askSel && dnd) {
      try {
        dnd.set({ askTo: askSel.value });
        await dnd.flush?.();
        if (!torn) said.textContent = 'Saved.';
      } catch (err) {
        console.error('dnd: whom it asks', err);
        if (!torn) said.textContent = 'That change did not save. Check the connection and try again.';
      }
      return;
    }
    const id = e.target?.dataset?.ntKind;
    if (!id || !state) return;
    try {
      state.set({ through: throughRow(row(), id, !!e.target.checked).through });
      await state.flush?.();
      if (!torn) said.textContent = 'Saved.';
    } catch (err) {
      console.error('notify: through', err);
      if (!torn) said.textContent = 'That change did not save. Check the connection and try again.';
    }
    draw();
  }
  card.addEventListener('change', onChange);
  const ready = (async () => {
    try { await state?.load?.(); } catch { /* drawn from what is held */ }
    if (dnd) {
      let all = [];
      try { all = (await people()) || []; } catch { all = []; }
      who = reachable(all);          // the groups' members (letters reach them)
      askWho = askablePeople(all);   // whom a Do not disturb question can reach (dnd.js)
      try { await Promise.all([dnd.load?.(), groups?.load?.()]); } catch { /* as held */ }
    }
    draw();
    try { off = state?.subscribe?.(() => draw()) || null; } catch { off = null; }
    try { offDnd = dnd?.subscribe?.(() => drawAsk()) || null; } catch { offDnd = null; }
    try { offGroups = groups?.subscribe?.(() => drawAsk()) || null; } catch { offGroups = null; }
  })();
  return {
    card, ready, refresh: async () => { try { await state?.load?.(); } catch { /* as held */ } draw(); },
    destroy() {
      torn = true; card.removeEventListener('change', onChange);
      for (const f of [off, offDnd, offGroups]) { try { typeof f === 'function' && f(); } catch { /* gone */ } }
      card.remove();
    },
  };
}