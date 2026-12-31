// device_page.js -- A DEVICE'S OWN PAGE, UNDER DEVICES (row 2.913 part 4, 2026-12-31; beta).
//
// WHY. Mike saw a lot of the Dial's options in the settings, and most people have no Dial. So what belongs to one device
// is on that device's page, and the page is listed only when the account has the device.
//
// WHAT IT GATHERS, all of it kept where it was kept before: how long the Dial's menu shows (dial_popup.js), which screen the
// device drives (device_targets.js), what the light tiles' sign says (sign_words.js `signRows`), what the Byte Button's buttons do, what it runs (account_screens.js `firmwareWords`).
//
// THE BYTE BUTTON'S BUTTONS ARE SHOWN HERE AND CHANGED IN BINDINGS. FOR changing them here: one place fewer to go. AGAINST,
// and it decides it: the binder is the one binding editor (modules/devices.js says why), and a second would drift from it.
//
// THE SIGN'S ROWS ARE THE THEME TAB'S ROWS, and one saved message (Mike wanted the puzzle-piece lights and the wallpaper to change
// together), so they start on "Both signs" here too. Folded: most Dials have no light tiles, and a switch passes one stop, not three.
//
// WHEN THE LIST OF DEVICES COULD NOT BE READ, nothing is hidden: a setting that disappears because a read failed is worse
// than one shown to somebody with no Dial.

import { mountDeviceTargets } from './device_targets.js';
import { firmwareWords } from './account_screens.js';
import { BYTE_BUTTON_DEVICE, BYTE_WORDS, BYTE_DEFAULTS, UNIT_DEVICES, byteLabel } from './unit_host.js';
import { createControlWalk } from './control_walk.js';
import { elsewhereHTML, themeQrColours } from './page_links.js';
import { esc } from './esc.js';

export const DEVICE_PAGE_PREFIX = 'device:';
export const DEVICES_PAGE_PATH = '/home.html?tab=inputs';
export const DEVICE_PAGES = Object.freeze({
  dial: Object.freeze({ label: 'The Dial (beta)', title: 'The Dial', hint: 'which screen it drives, its menu, what is plugged into it',
    drives: Object.freeze(['dial', ...UNIT_DEVICES]) }),
  buttons: Object.freeze({ label: 'The Yes / No buttons (beta)', title: 'The Yes / No buttons', hint: 'which screen they drive',
    drives: Object.freeze(['buttons']) }),
});

// 44px: the least a finger can be asked to hit (the size settings.css gives its rows). A field is under its own words, full
// width, so two do not run together on a phone.
const STYLE = `
.dp-page{display:flex;flex-direction:column;gap:12px}
.dp-page [data-dt-device],.dp-row{display:block;margin:0 0 10px}
.dp-page [data-dt-device] > label,.dp-row{display:flex;flex-direction:column;gap:4px}
.dp-page select,.dp-page input{box-sizing:border-box;width:100%;min-height:44px;padding:6px 10px;font:inherit;color:var(--text);background:var(--surface);border:1px solid var(--border);border-radius:10px}
.dp-page summary{line-height:44px;cursor:pointer}
.dp-page .on{outline:3px solid var(--scan-ring,var(--focus,currentColor));outline-offset:2px}
`;

/** Which device one row of GET /api/screens is: 'dial', 'buttons' or null. By the program it runs, as it reported it; one
 *  that has not reported (an older program) by the name it was given. A Dial running the buttons' program is buttons. PURE. */
export function deviceKind(row) {
  const target = String(row?.firmware?.target || '');
  if (/_buttons$/.test(target)) return 'buttons';
  if (/^dial_/.test(target)) return 'dial';
  if (target || row?.any_module === true) return null;
  const label = String(row?.label || '');
  if (/\bdial\b/i.test(label)) return 'dial';
  return /\b(dual button|yes ?\/ ?no|buttons)\b/i.test(label) ? 'buttons' : null;
}

/** { dial: [rows], buttons: [rows] }, or null when `rows` is not a list (it could not be read). PURE. */
export function deviceKinds(rows) {
  if (!Array.isArray(rows)) return null;
  const out = { dial: [], buttons: [] };
  for (const r of rows) { const k = deviceKind(r); if (k) out[k].push(r); }
  return out;
}

/** The kinds to list: the account's own, one just used here, and all of them when nobody knows. PURE. */
export const kindsToShow = (kinds, used = []) =>
  Object.keys(DEVICE_PAGES).filter((k) => !kinds || kinds[k]?.length > 0 || used.includes(k));

/** What each of the Byte Button's buttons does: [{ word, label, does }]. `nameOf(actionId)`: an action's plain name. PURE. */
export function byteButtons(record, nameOf = (id) => id) {
  const bindings = Array.isArray(record?.bindings) ? record.bindings : [];
  return BYTE_WORDS.map((word) => {
    const mine = bindings.filter((b) => b.device === BYTE_BUTTON_DEVICE && b.control === word);
    const usual = BYTE_DEFAULTS[word];
    return { word, label: byteLabel(word),
      does: mine.length ? mine.map((b) => nameOf(b.actionId)).join(', ') : usual ? `${usual[0].toUpperCase()}${usual.slice(1)}, as it comes` : 'nothing yet' };
  });
}

/**
 * The page, as settings.js opens one: { title, render(el) }.
 *   rows         this kind's rows from /api/screens
 *   field        optional { label, options: [{value,label}], value, set(v) }: a setting of this screen's own menu
 *   targets      optional () => { state, listScreens, release }, asked when the page is drawn: device_targets.js's; `release` lets go of the row with the page
 *   record       () => the bindings record
 *   nameOf       an action's plain name
 *   openPanel    optional: opens the settings of this device's own panel, when one is on this dashboard
 */
/** The sign's rows as fields of this page; `s` is sign_words.js `signRows`, `ready` when what was saved has arrived, `onSet` saves
 *  a change and says so when it could not. Returns a stop. */
function mountSign(host, { rows: s, ready, onSet }) {
  const boxes = new Map();
  let gone = false;
  const paint = () => {
    if (gone) return;
    const now = s.values();
    for (const f of s.fields()) {
      const b = boxes.get(f.key);
      if (f.placeholder && b.placeholder !== f.placeholder) b.placeholder = f.placeholder;
      if (b !== document.activeElement) b.value = now[f.key] ?? '';      // never over what somebody is typing
    }
  };
  for (const f of s.fields()) {
    const row = document.createElement('label');
    row.className = 'dp-row';
    row.append(f.label);
    const b = document.createElement(f.options ? 'select' : 'input');
    b.dataset.dpSign = f.key;
    if (f.options) b.append(...f.options.map((o) => new Option(o.label, o.value)));
    else { b.type = 'text'; b.maxLength = f.maxLength; b.autocomplete = 'off'; }
    b.addEventListener('change', () => { Promise.resolve(onSet({ [f.key]: b.value })).then(paint, paint); });
    row.append(b);
    host.append(row);
    boxes.set(f.key, b);
  }
  paint();
  Promise.resolve(ready?.()).then(paint, () => {});
  return () => { gone = true; };
}

export function devicePage(kind, { rows = [], field = null, sign = null, targets = null, record = () => null, nameOf, openPanel = null } = {}) {
  const def = DEVICE_PAGES[kind];
  if (!def) return undefined;
  return {
    title: def.title,
    render(el) {
      const runs = rows.map((r) => ({ name: r.label || def.title, w: firmwareWords(r) })).filter((x) => x.w);
      el.innerHTML = `<style>${STYLE}</style><div class="dp-page">
        ${field ? `<label class="dp-row">${esc(field.label)}<select data-dp-field>${field.options.map((o) =>
          `<option value="${esc(o.value)}"${String(o.value) === String(field.value) ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>` : ''}
        ${openPanel ? '<button type="button" class="n-btn is-soft" data-dp-panel>The Dial panel on this dashboard: its menu, clock and board cards</button>' : ''}
        <div data-dp-targets></div>
        ${sign ? '<details data-dp-signs><summary>What the sign of light tiles says</summary></details>' : ''}
        ${kind === 'dial' ? `<details data-dp-byte><summary>What the Byte Button’s buttons do</summary><ul class="st-hint" style="display:block">${
          byteButtons(record(), nameOf).map((b) => `<li><b>${esc(b.label)}</b>: ${esc(b.does)}</li>`).join('')}</ul></details>` : ''}
        ${runs.map(({ name, w }) => `<p class="st-hint" style="display:block" data-dp-runs><b>${esc(name)}</b>. ${esc(w.runs)}. ${esc(w.note)}</p>`).join('')}
        <p class="st-hint" style="display:block">Updating it, adding another by USB, and changing what a button does are on the Devices page.</p>
        ${elsewhereHTML(DEVICES_PAGE_PATH, { colours: themeQrColours(el), cls: 'st-hint pl-elsewhere' })}</div>`;
      el.querySelector('[data-dp-field]')?.addEventListener('change', (e) => { try { field.set(e.target.value); } catch (err) { console.error('device page', err); } });
      el.querySelector('[data-dp-panel]')?.addEventListener('click', () => openPanel());
      const signOff = sign ? mountSign(el.querySelector('[data-dp-signs]'), sign) : null;
      let card = null;
      const t = typeof targets === 'function' ? targets() : null;
      if (t) card = mountDeviceTargets(el.querySelector('[data-dp-targets]'), { ...t, devices: def.drives, own: true });
      // The one walk: the page's own controls and its Back, lit as the menu lights its rows (as the People page does).
      const box = el.parentElement || el;
      for (const b of box.querySelectorAll('.st-item.on')) b.classList.remove('on');
      const walk = createControlWalk(box, { lit: 'on' });
      return {
        next: () => walk.next(), prev: () => walk.prev(), select: () => walk.select(), back: () => false,
        ready: card?.ready || Promise.resolve(),
        destroy: () => { walk.destroy(); signOff?.(); card?.destroy(); try { t?.release?.(); } catch { /* already gone */ } },
      };
    },
  };
}
