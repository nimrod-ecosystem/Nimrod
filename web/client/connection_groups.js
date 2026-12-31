// connection_groups.js: FAMILY, FRIEND, AND YOUR OWN GROUPS OF THE PEOPLE YOU ARE CONNECTED WITH (row 2.914, beta).
//
// Mike, 2026-12-30: "every single time you send like a family or a friend an invite, you don't have to set up different
// permissions." A group is a name and the ticks an invite starts with: calls, messages, and scores. The rules, and why a
// group is a starting point rather than a live rule, are the server's connection_groups.py.
//
// TWO PIECES, both drawn into a window somebody else opened (claim.js for an invite, modules/people.js for a card):
//   mountGroupsEditor  every group: its name, its ticks, Remove, and Add a group. One Save, because a half-typed name or
//                      two ticks out of three should not be what the next invite starts with.
//   mountGroupChoice   which group one connected person is in, and whether they get its ticks now
//
// CHANGING A GROUP ASKS ABOUT THE PEOPLE ALREADY IN IT, unticked: one tick here could let several people ring a room.

import { esc } from './esc.js';
import { SCORE_GAMES } from './score_pass.js';
import { INVITE_STYLE } from './claim.js';      // read when a window opens, so the two files may import each other

export const GROUP_NAME_MAX = 40;        // the server's notify_groups.NAME_MAX
export const GROUPS_MAX = 40;            // ...and GROUPS_MAX

export const GROUP_WORDS = Object.freeze({
  lead: 'They are (beta):',
  how: 'Picking one fills in the ticks below, and you can still change them. Only you see it.',
  change: 'Change the groups',
  editTitle: 'Your groups',
  editLead: 'Each group is a name, and what an invite to somebody in it starts with. They are yours to rename, change, or remove.',
  name: 'Name',
  calls: 'May call: it rings, and somebody has to answer',
  messages: 'May leave messages',
  scores: (title) => `Share ${title} scores, if they share theirs`,
  also: (n) => `Also change the ${n === 1 ? '1 person' : `${n} people`} already in it: calls and messages`,
  remove: 'Remove this group',
  removeHow: (n) => (n ? `The ${n === 1 ? '1 person' : `${n} people`} in it stay connected, and keep what they may do.` : ''),
  add: 'Add a group',
  newName: 'New group',
  none: 'No groups. An invite starts with calls and messages on.',
  save: 'Save the groups',
  cancel: 'Leave them as they were',
  saved: 'Saved.',
  changedElsewhere: 'Your groups were changed somewhere else, so nothing here was saved. This is how they are now.',
  failed: 'That did not work just now. Try again in a little while.',
  // on a card
  button: (name) => `They are: ${name || 'no group'}`,
  short: 'Only you see this',
  choiceTitle: (name) => `${name || 'They'}: which group?`,
  noGroup: 'No group',
  apply: 'Give them this group’s calls and messages now',
});

/** An id for a new group, not one already there. PURE over `taken`. */
export function newGroupId(taken) {
  let n = 1;
  while (taken.includes(`g${n}`)) n += 1;
  return `g${n}`;
}

const ticksOf = (g) => ({ calls: !!g.calls, messages: !!g.messages, scores: [...(g.scores || [])] });
/** Did what the people in it may do change (a name is not that, nor scores, which are changed on the card)? PURE. */
export function ticksChanged(was, now) { return !!was && (!!was.calls !== !!now.calls || !!was.messages !== !!now.messages); }
/** What is sent to the server. PURE. */
export function groupsToSend(groups) { return groups.map((g) => ({ id: g.id, name: String(g.name || '').trim(), ...ticksOf(g) })); }
/** The name of a group by its id, or ''. PURE. */
export function groupName(groups, id) { return String((groups || []).find((g) => g.id === id)?.name || ''); }

/** The buttons to pick one group (or none), as HTML. `attr` is the data attribute the caller listens for. PURE. */
export function groupButtons(groups, picked, attr, { none = '' } = {}) {
  const one = (id, name) => `<button type="button" class="n-btn is-strong is-left cl-btn" ${attr}="${esc(id)}" aria-pressed="${id === picked}">${esc(name)}</button>`;
  return `${groups.map((g) => one(g.id, g.name)).join('')}${none ? one('', none) : ''}`;
}

/**
 * Every group, to change. `client`: claim.js createClaimsClient. `onDone({ groups, version } | null)`: saved, or left as it was.
 */
export function mountGroupsEditor(host, { client, groups = [], version = 0, onDone = null } = {}) {
  const W = GROUP_WORDS;
  let before = groups.map((g) => ({ ...g, ...ticksOf(g) }));
  let rows = groups.map((g) => ({ ...g, ...ticksOf(g) }));
  let ver = version;
  const also = new Set();
  let said = '';
  let busy = false;
  let torn = false;
  const box = host.ownerDocument.createElement('div');
  box.className = 'cl-box';
  box.dataset.cgEditor = '';
  host.append(box);
  const was = (id) => before.find((g) => g.id === id);

  function render(focus = '') {
    if (torn) return;
    const tick = (g, key, on, words) => `<label class="cl-opt is-sub"><input type="checkbox" data-cg-tick="${esc(key)}" ${on ? 'checked' : ''}> ${esc(words)}</label>`;
    box.innerHTML = `<p class="cl-h">${esc(W.editTitle)}</p><p class="cl-lead">${esc(W.editLead)}</p>
      ${rows.length ? rows.map((g) => `<div class="cl-share" data-cg-row="${esc(g.id)}">
        <label class="cl-lead">${esc(W.name)}<input type="text" class="cl-input" data-cg-name maxlength="${GROUP_NAME_MAX}" value="${esc(g.name)}"></label>
        ${tick(g, 'calls', g.calls, W.calls)}${tick(g, 'messages', g.messages, W.messages)}
        ${Object.entries(SCORE_GAMES).map(([id, title]) => tick(g, `score:${id}`, g.scores.includes(id), W.scores(title))).join('')}
        ${g.people && ticksChanged(was(g.id), g) ? `<label class="cl-opt"><input type="checkbox" data-cg-also ${also.has(g.id) ? 'checked' : ''}> ${esc(W.also(g.people))}</label>` : ''}
        <button type="button" class="n-btn is-strong is-left cl-btn" data-cg-act="remove">${esc(W.remove)}</button>
        ${g.people ? `<p class="cl-lead">${esc(W.removeHow(g.people))}</p>` : ''}</div>`).join('') : `<p class="cl-lead" data-cg-none>${esc(W.none)}</p>`}
      ${rows.length < GROUPS_MAX ? `<button type="button" class="n-btn is-strong is-left cl-btn" data-cg-act="add">${esc(W.add)}</button>` : ''}
      <button type="button" class="n-btn is-strong is-left cl-btn is-go" data-cg-act="save">${esc(W.save)}</button>
      <button type="button" class="n-btn is-strong is-left cl-btn" data-cg-act="cancel">${esc(W.cancel)}</button>
      <p class="cl-say" role="status" data-cg-say>${esc(said)}</p>`;
    if (focus) box.querySelector(focus)?.focus();
  }

  async function save() {
    if (busy) return;
    busy = true; said = '';
    let r = null;
    try { r = await client.saveGroups(groupsToSend(rows), ver, [...also].filter((id) => rows.some((g) => g.id === id && ticksChanged(was(id), g)))); } catch { r = null; }
    busy = false;
    if (torn) return;
    if (r?.status === 200) { onDone?.({ groups: r.body.groups, version: r.body.version }); return; }
    if (r?.status === 409 && Array.isArray(r.body?.groups)) {
      before = r.body.groups.map((g) => ({ ...g, ...ticksOf(g) }));
      rows = before.map((g) => ({ ...g, ...ticksOf(g) }));
      ver = r.body.version; also.clear();
      said = W.changedElsewhere;
    } else said = [r?.body?.text, r?.body?.detail].find((x) => typeof x === 'string' && x) || W.failed;
    render('[data-cg-act="save"]');
  }

  const rowOf = (el) => rows.find((g) => g.id === el.closest('[data-cg-row]')?.dataset.cgRow);
  function onClick(e) {
    const b = e.target instanceof Element ? e.target.closest('[data-cg-act]') : null;
    if (!b) return;
    e.stopPropagation();
    const act = b.dataset.cgAct;
    if (act === 'save') save();
    else if (act === 'cancel') onDone?.(null);
    else if (act === 'add') {
      const id = newGroupId([...rows, ...before].map((g) => g.id));
      rows.push({ id, name: W.newName, calls: true, messages: true, scores: [], people: 0 });
      render(`[data-cg-row="${id}"] [data-cg-name]`);
      box.querySelector(`[data-cg-row="${id}"] [data-cg-name]`)?.select?.();
    } else if (act === 'remove') { const g = rowOf(b); rows = rows.filter((x) => x !== g); render('[data-cg-act="add"]'); }
  }
  function onInput(e) {
    const g = rowOf(e.target);
    if (g && e.target.matches('[data-cg-name]')) g.name = e.target.value;
  }
  function onChange(e) {
    const t = e.target;
    const g = rowOf(t);
    if (!g) return;
    if (t.matches('[data-cg-also]')) { if (t.checked) also.add(g.id); else also.delete(g.id); return; }
    const key = t.dataset.cgTick;
    if (!key) return;
    if (key.startsWith('score:')) { const s = key.slice(6); g.scores = t.checked ? [...g.scores, s] : g.scores.filter((x) => x !== s); } else g[key] = t.checked;
    render(`[data-cg-row="${g.id}"] [data-cg-tick="${key}"]`);
  }
  box.addEventListener('click', onClick);
  box.addEventListener('input', onInput);
  box.addEventListener('change', onChange);
  render();
  return {
    destroy() { torn = true; box.remove(); },
    __probe: () => ({ rows: rows.map((g) => ({ ...g })), also: [...also], said, version: ver }),
  };
}

/** Which group one connected person is in. `current`: its id, or ''. `onSaved({ group })` once it is kept. */
export function mountGroupChoice(host, { person = {}, current = '', client, onSaved = null } = {}) {
  const W = GROUP_WORDS;
  let groups = null;
  let version = 0;
  let apply = false;
  let said = '';
  let editor = null;
  let torn = false;
  const box = host.ownerDocument.createElement('div');
  box.className = 'cl-box';
  box.dataset.cgChoice = person.id || '';
  const style = host.ownerDocument.createElement('style');
  style.textContent = INVITE_STYLE;
  host.append(style, box);

  function render() {
    if (torn) return;
    box.hidden = !!editor;
    box.innerHTML = groups === null ? `<p class="cl-lead">${esc(said || 'Checking…')}</p>`
      : `<p class="cl-lead">${esc(W.short)}.</p>${groupButtons(groups, current, 'data-cg-pick', { none: W.noGroup })}
        <label class="cl-opt"><input type="checkbox" data-cg-apply ${apply ? 'checked' : ''}> ${esc(W.apply)}</label>
        <button type="button" class="n-btn is-strong is-left cl-btn" data-cg-edit>${esc(W.change)}</button>
        <p class="cl-say" role="status" data-cg-say>${esc(said)}</p>`;
  }
  async function pick(id) {
    said = '';
    let r = null;
    try { r = await client.setGroup(person.id, id, apply); } catch { r = null; }
    if (torn) return;
    if (r?.status === 200) { current = r.body.group; said = W.saved; onSaved?.({ group: current }); } else said = client.whyNot(r);
    render();
    box.querySelector(`[data-cg-pick="${CSS.escape(current)}"]`)?.focus();
  }
  function edit() {
    editor = mountGroupsEditor(host, { client, groups, version, onDone: (got) => {
      editor?.destroy(); editor = null;
      if (got) { groups = got.groups; version = got.version; said = W.saved; if (!groupName(groups, current)) current = ''; onSaved?.({ group: current }); }
      render();
      box.querySelector('[data-cg-edit]')?.focus();
    } });
    render();
  }
  box.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const b = t?.closest('[data-cg-pick]');
    if (b) pick(b.dataset.cgPick);
    else if (t?.closest('[data-cg-edit]')) edit();
  });
  box.addEventListener('change', (e) => { if (e.target.matches('[data-cg-apply]')) apply = e.target.checked; });
  render();
  const ready = (async () => {
    let r = null;
    try { r = await client.groups(); } catch { r = null; }
    if (r?.status === 200) { groups = r.body.groups; version = r.body.version; } else said = W.failed;
    render();
  })();
  return {
    ready,
    destroy() { torn = true; editor?.destroy(); style.remove(); box.remove(); },
    __probe: () => ({ groups, current, apply, said, editing: !!editor }),
  };
}
