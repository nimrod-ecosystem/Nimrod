// ai_settings_list.js — EVERY SETTING A MODULE DECLARES, AS PLAIN DATA THE SERVER CAN CHECK AGAINST (row 2.891). Beta.
//
// A connected AI may read and change settings (web/server/ai_access.py), and the server has to know which there are and what
// each can be: it cannot run a module. So what this gives is kept in module_settings.json, and dev/ai_settings_list_test.html
// fails when the two differ. To make it again:  py -3.13 web/tools/make_module_settings.py
//
// CHECKED FIRST: settings_index.js is the list the menu and the guide read. It is made from the menu's rows on a screen that
// is open, with that screen's values; this is made from the declarations alone, and has nobody's values in it.
//
// ONLY WHAT CAN BE CHECKED: on or off, one of a list, a number with both ends, a color. Never a box somebody types in, a
// picture, or who is playing, and never a list that is filled in on the screen (`liveChoices`).

import { normalizeField } from './settings_fields.js';
import { themeOptions } from './theme.js';

const plain = (v) => ['string', 'number', 'boolean'].includes(typeof v);
const KINDS = ['toggle', 'choice', 'number', 'color'];

/** One declaration as data, or null when a server could not check a value of it. PURE. */
export function settingData(raw) {
  const f = normalizeField(raw || {});
  if (!f || !KINDS.includes(f.kind) || f.liveChoices || raw.secret === true || raw.readOnly === true) return null;
  const out = { key: f.key, label: f.label, kind: f.kind, default: plain(f.default) ? f.default : null };
  if (f.kind === 'toggle') Object.assign(out, { on: f.onLabel, off: f.offLabel });
  if (f.kind === 'choice') {
    out.options = f.options.filter((o) => plain(o.value) && !o.offList).map((o) => ({ value: o.value, label: o.label }));
    if (out.options.length < 2) return null;
  }
  if (f.kind === 'number') {
    if (f.min === null || f.max === null) return null;
    Object.assign(out, { min: f.min, max: f.max });
  }
  if (f.legacy) out.legacy = f.legacy;
  return out;
}

/** { type: [setting] } for these manifests, in the order of their names, and the dashboard's own look. */
export function settingsList(manifests) {
  const modules = { _dashboard: [settingData({ key: 'theme', label: 'Theme', kind: 'choice', default: '', options: themeOptions() })] };
  for (const m of [...manifests].sort((a, b) => (a.type < b.type ? -1 : 1))) {
    let decls = m.settings;
    if (typeof decls === 'function') { try { decls = decls(); } catch { decls = []; } }
    const rows = (Array.isArray(decls) ? decls : []).map((d) => { try { return settingData(d); } catch { return null; } }).filter(Boolean);
    if (rows.length) modules[m.type] = rows;
  }
  return { about: 'Made by ai_settings_list.js. Not edited by hand: dev/ai_settings_list_test.html says what belongs here.', modules };
}

/** The file's text: a line for each setting, so a change shows as one line. */
export function settingsText(list) {
  const mods = Object.entries(list.modules).map(([t, rows]) => ` ${JSON.stringify(t)}: [\n${rows.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n ]`);
  return `{"about": ${JSON.stringify(list.about)},\n"modules": {\n${mods.join(',\n')}\n}}\n`;
}

/** Every module Home offers, imported: home.html's own list of imports is the one list of them. */
export async function everyManifest({ read = async () => (await fetch(new URL('./home.html', import.meta.url), { cache: 'no-store' })).text() } = {}) {
  const files = [...(await read()).matchAll(/^import '(\.\/modules\/[\w.]+\.js)';/gm)].map((m) => m[1]);
  await Promise.all(files.map((f) => import(new URL(f, import.meta.url))));
  const { listManifests } = await import('./module.js');
  return listManifests();
}
