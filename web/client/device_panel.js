// device_panel.js — CHOOSING A MICROPHONE, AND SAYING WHAT TO FALL BACK TO.
//
// The visible half of `device_pick.js`. It lives on home under Devices, with the switches and
// the marker tracker, because a microphone is a device like any other device.
//
// ---------------------------------------------------------------------------------------
// IT IS A LIST, IN ORDER — NOT A DROPDOWN
// ---------------------------------------------------------------------------------------
//
// A single "which microphone?" picker cannot express the thing that actually happens in that
// room: the best microphone is often the one that is only there SOMETIMES. A visitor's phone
// hears far better than a webcam across the room, and it leaves when they do.
//
// So the control is an ordered list — best first — and the software walks down it. Which means
// the panel's job is not "pick one" but "say what you would like, and what to do instead."
//
// ---------------------------------------------------------------------------------------
// *** NO DRAG AND DROP. *** (docs/module-input-spec.md, and it is not negotiable here)
// ---------------------------------------------------------------------------------------
//
// Reordering by dragging is the obvious design and it is unreachable for a large part of the
// people this product exists for: *"Modules must not assume a pointer. Everything reachable by
// one button, walked in one direction, and wrapping."* This is a caregiver-facing panel, but a
// caregiver may be the person with the tremor, and a control that only works with a steady hand
// on a mouse is a control somebody cannot use to set up their own screen.
//
// So: up and down buttons, which work with a mouse, a touchscreen, a keyboard and a switch.
//
// ---------------------------------------------------------------------------------------
// THE EMPTY-LABEL TRAP
// ---------------------------------------------------------------------------------------
//
// Every browser returns microphones with BLANK labels until permission has been granted once.
// A chooser that renders those shows "Microphone 1, Microphone 2, Microphone 3", which is not a
// chooser — it is a guess. So when the labels are not real yet, this shows one button asking for
// permission instead of a list, and says why.

import { describePick } from './device_pick.js';

export const DEVICE_KEY = 'devices';

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Move an entry within an ordered list. Pure, and exported, because "did the arrows do the right
// thing" is the whole behavior of this panel and it should not need a DOM to check.
//
// It CLAMPS rather than wrapping, which is the opposite of the rule for a scanning cursor — and
// deliberately. A cursor that stops at the end strands somebody; a list item that wraps from top
// to bottom when somebody presses "up" once too often has silently made their last choice their
// first, which is a worse surprise than a button that does nothing.
export function moveEntry(list, index, delta) {
  const out = (Array.isArray(list) ? list : []).slice();
  const to = index + delta;
  if (index < 0 || index >= out.length || to < 0 || to >= out.length) return out;
  const [item] = out.splice(index, 1);
  out.splice(to, 0, item);
  return out;
}

// The ordered preference, joined with what is actually plugged in, ready to render.
//
// It shows BOTH: the devices somebody chose (in their order, marked present or missing) and the
// ones that are here but unchosen. A panel that only listed what is present would make a phone
// that has left the room vanish from the settings that mention it — so somebody would "fix" it
// by removing the entry, and lose the fallback the moment it came back.
// `names` (2026-10-27, row 2.139 item 3): the name each chosen device had when it was last seen. A browser names only
// what is plugged in, so without it a device that has left showed as "A device that is not connected - not connected
// now" (Mike: "Needs to change"). Now it keeps the name it was chosen by.
export function buildRows(preferred, available, names = {}) {
  const want = (Array.isArray(preferred) ? preferred : []).filter(Boolean);
  const have = (Array.isArray(available) ? available : []).filter((d) => d && d.id);
  const byId = new Map(have.map((d) => [d.id, d]));
  const known = names && typeof names === 'object' ? names : {};
  const rows = want.map((id, i) => ({
    id,
    label: byId.get(id)?.label || (typeof known[id] === 'string' ? known[id] : '') || '',
    present: byId.has(id),
    rank: i,
    chosen: true,
  }));
  // (chat note HP, 2026-12-03) Chromium's two stand-ins, "Default - <name>" and "Communications - <name>", are not
  // offered: choosing one stores "whatever the computer's setting is", which changes under the person when a program
  // installs a virtual microphone (the likely shape of Mike's silent desktop), while its label reads like a named
  // device. AGAINST: somebody who wants to follow the computer's setting. They lose nothing: with nothing on the list
  // the computer's usual one is used (pickDevice's 'unlisted'). One already on a list stays and still works.
  const standIn = (d) => d.id === 'default' || d.id === 'communications';
  const extra = have
    .filter((d) => !want.includes(d.id) && !standIn(d))
    .map((d) => ({ id: d.id, label: d.label, present: true, rank: -1, chosen: false }));
  return { rows, extra };
}

export function mountDevicePanel(root, {
  owner,                                  // a mic owner (or any owner with list/labeled/choose)
  kind = 'microphone',
  settings = () => ({}),
  save = async () => {},
  // Asking for permission is the only way to make labels real. It is a real prompt, so it is
  // never done on mount — only when somebody presses the button that says it will.
  requestPermission = null,
  documentRef = (typeof document !== 'undefined' ? document : null),
} = {}) {
  if (!root) throw new Error('mountDevicePanel: a root element is required');
  if (!owner) throw new Error('mountDevicePanel: a device owner is required');

  const prefKey = `${kind}Preferred`;
  const namesKey = `${kind}Names`;
  const preferred = () => {
    const v = (settings() || {})[prefKey];
    return Array.isArray(v) ? v.filter(Boolean) : [];
  };
  const names = () => {
    const v = (settings() || {})[namesKey];
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  };

  let available = [];
  let labeled = true;
  let destroyed = false;

  root.innerHTML = `
    <div class="dv">
      <h3>Which ${esc(kind)}</h3>
      <p class="dv-lede">In order, best first.${kind === 'microphone' ? ' One picked with “Test the microphones” on a screen goes ahead of this list there.' : ''} If the top one is not connected, the next one is
        used. So when a ${esc(kind)} comes and goes, nobody has to change a setting. With none
        on the list, this computer's usual ${esc(kind)} is used.${kind === 'microphone'
          ? ' Spoken commands, calls and Amplify all use the one chosen here.' : ''}</p>
      <div class="dv-permission" data-permission hidden>
        <p>This browser will not say what these ${esc(kind)}s are called until it has been given
          permission once.</p>
        <button type="button" data-grant>Allow, and show their names</button>
      </div>
      <ol class="dv-list" data-list></ol>
      <p class="dv-empty" data-empty hidden>No ${esc(kind)} is connected to this machine.</p>
      <div class="dv-extra" data-extra></div>
      <p class="dv-now" data-now role="status" aria-live="polite"></p>
    </div>`;

  const el = (sel) => root.querySelector(sel);
  // (note HP) A stand-in already on a list says what it is: it follows the computer's own setting, and its "Default -"
  // label changes when that does, so it reads like a named device and is not one. Shown as such, with what it is now.
  const rowName = (r) => {
    const now = String(r.label || '').replace(/^(default|communications)\s+-\s+/i, '').trim();
    if (r.id === 'default') return `This computer’s usual ${kind}${now ? ` (now: ${now})` : ''}`;
    if (r.id === 'communications') return `This computer’s ${kind} for calls${now ? ` (now: ${now})` : ''}`;
    return r.label || `A ${kind} used here before`;
  };

  function render() {
    if (destroyed) return;
    const { rows, extra } = buildRows(preferred(), available, names());
    el('[data-permission]').hidden = labeled || available.length === 0;
    el('[data-empty]').hidden = available.length > 0 || rows.length > 0;

    el('[data-list]').innerHTML = rows.map((r, i) => `
      <li class="dv-row${r.present ? '' : ' dv-missing'}" data-id="${esc(r.id)}">
        <span class="dv-name">${esc(rowName(r))}</span>
        <span class="dv-state">${r.present ? 'plugged in' : 'not plugged in now'}</span>
        <span class="dv-move">
          <button type="button" data-up="${i}" aria-label="move up"${i === 0 ? ' disabled' : ''}>↑</button>
          <button type="button" data-down="${i}" aria-label="move down"${i === rows.length - 1 ? ' disabled' : ''}>↓</button>
          <button type="button" data-remove="${i}" aria-label="remove from the list">✕</button>
        </span>
      </li>`).join('');

    // The ones that are plugged in but not on the list. Shown so somebody can add them without
    // hunting, and so a device that appeared after setup is discoverable rather than invisible.
    el('[data-extra]').innerHTML = extra.length
      ? `<p class="dv-note">Also connected:</p>` + extra.map((d) => `
          <button type="button" class="dv-add" data-add="${esc(d.id)}">Use ${esc(d.label || 'this device')}</button>`).join('')
      : '';

    // WHAT IS ACTUALLY IN USE, AND WHY. The panel's most important line: without it somebody
    // reading a list of preferences has no way to know which one is live, and a silent fallback
    // is invisible in exactly the place it should be most obvious.
    const chosen = owner.chosen?.();
    const said = chosen ? describePick(chosen, { kind }) : null;
    el('[data-now]').textContent = chosen
      ? (said ? said.text : `Using ${chosen.label || 'the chosen device'}.`)
      : '';
    el('[data-now]').dataset.state = chosen?.pick || '';
  }

  async function refresh() {
    if (destroyed) return;
    available = await owner.list();
    labeled = await owner.labeled();
    await owner.choose?.();
    // A chosen device seen plugged in with no name kept yet (a list saved before names were kept): keep it now, once,
    // so the day it is unplugged the row still says what it is. Only real labels (a blank one before permission is not
    // a name).
    const was = names();
    const add = {};
    for (const id of preferred()) {
      const seen = available.find((d) => d && d.id === id)?.label;
      if (seen && was[id] !== seen) add[id] = seen;
    }
    if (labeled && Object.keys(add).length) {
      try { await save({ [namesKey]: { ...was, ...add } }); } catch (err) { console.error('device: names', err); }
    }
    render();
  }

  async function setOrder(next) {
    // The names go with the order: each chosen device's name as seen now, else as remembered; none for one taken off.
    const was = names();
    const kept = {};
    for (const id of next) {
      const seen = available.find((d) => d && d.id === id)?.label;
      if (seen || was[id]) kept[id] = seen || was[id];
    }
    await save({ [prefKey]: next, [namesKey]: kept });
    await owner.choose?.();
    render();
  }

  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const want = preferred();
    if (t.dataset.up != null) return setOrder(moveEntry(want, Number(t.dataset.up), -1));
    if (t.dataset.down != null) return setOrder(moveEntry(want, Number(t.dataset.down), 1));
    if (t.dataset.remove != null) {
      const next = want.slice();
      next.splice(Number(t.dataset.remove), 1);
      return setOrder(next);
    }
    if (t.dataset.add) return setOrder([...want, t.dataset.add]);
    if (t.hasAttribute('data-grant')) {
      // A REAL PROMPT. Only ever from this button, never on mount — a settings page that asks
      // for a microphone the moment it opens teaches people to click Block.
      try { await requestPermission?.(); } catch (err) { console.error('device: permission', err); }
      return refresh();
    }
    return undefined;
  });

  return {
    refresh,
    render,
    rows: () => buildRows(preferred(), available, names()),
    destroy() { destroyed = true; root.innerHTML = ''; },
  };
}
