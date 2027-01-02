// settings_index.js — EVERY SETTING AS ONE LIST OF DATA: what it is called, what it does, who it is for, where it is.
//
// (row 2.771, 2026-12-24) Mike: the menu needs "a search bar ... because there are so many settings", a good way "to have AI
// read settings ... obscure things like where game data is saved", at the top "who you're applying it to ... like the tree up
// there", and later "a more advanced module of it ... like a database or a spreadsheet". Those are four readers of one list,
// so this is the list, and none of the four keeps its own:
//   the menu's search box    settings.js        findSettings(...)
//   the menu's path          settings.js        SCOPES, scopeOf
//   Nimrod, the AI guide     nimrod_ai.js       settingsForAI(question)
//   the spreadsheet module   (not built)        entriesFrom(menu rows): one entry is one line of the sheet
//
// It is made FROM the menu's own rows (settings.js items), so a setting added to the menu is in here with no second place to
// write it down. What existed and is used, not copied: the forgiving match is sort_filter.js `matchesQuery`; the row's plain
// words are the field's own `help` / `note`; settings_audit.js checks the declarations and reads no menu.
//
// Pure: no page, no network, no storage. Checked by dev/settings_index_test.html.

import { matchesQuery, queryWords } from './sort_filter.js';

// ---------------------------------------------------------------------------------------------------
// WHO A SETTING IS FOR. Widest first, the order the path at the top of the menu reads in.
// ---------------------------------------------------------------------------------------------------
// "Your account" is the start of the path and shows every row: hardly any setting is stored for the account itself today
// (the speech checker is), so a menu that opened on the account's own rows alone would open nearly empty.
export const SCOPES = Object.freeze(['account', 'person', 'device', 'screen', 'dashboard', 'module', 'instance']);
const isScope = (s) => SCOPES.includes(s);

/** A scope in words. `names`: { person, module } as the host knows them ("Alex", "Photos"). */
export function scopeLabel(scope, names = {}) {
  const person = String(names.person || '').trim();
  const mod = String(names.module || '').trim();
  switch (scope) {
    case 'account': return 'Your account';
    case 'person': return person || 'This person';
    case 'device': return 'This device';
    case 'screen': return 'This screen';
    case 'dashboard': return 'This dashboard';
    case 'module': return mod ? `Every ${mod}` : 'Every one of these';
    case 'instance': return mod ? `This ${mod}` : 'This panel';
    default: return '';
  }
}

/**
 * Who a row is for, or '' when nobody has said. A row's own `scope` wins (the host stamps each group of rows it builds,
 * `withScope`); then what its id says: the prefixes the kiosk already uses for a person's rows and the account's.
 * '' is a fault, not a default: a guess here would tell somebody a change is only theirs when it is everybody's.
 */
export function scopeOf(item) {
  if (!item) return '';
  if (isScope(item.scope)) return item.scope;
  const id = String(item.id || '');
  if (id.startsWith('person:')) return 'person';
  if (id.startsWith('ck:')) return 'account';
  return '';
}

/** The same rows, each stamped with who it is for. A row that already says is left alone. */
export function withScope(items, scope) {
  if (!isScope(scope)) return items || [];
  return (items || []).map((it) => (it && !scopeOf(it) ? { ...it, scope } : it));
}

// ---------------------------------------------------------------------------------------------------
// THE LIST
// ---------------------------------------------------------------------------------------------------
// Rows that are the menu's own furniture (the path, the tabs, the ways out, the search itself), not settings.
const FURNITURE = new Set(['subject-pick', 'tabs', 'set:menuSearch', 'close', 'home', 'fullscreen', 'search-head', 'search-clear', 'by-off', 'by-type', 'by-about', 'by-who', 'by-show', 'by-order']);
const furniture = (it) => !it || !!it.disabled || !it.id || it.kind === 'heading' || FURNITURE.has(it.id) || /^(search-keep|place-pick):/.test(String(it.id));   // (row 2.814) towns to pick from are about where somebody lives

const plain = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// Words people say that a row does not use itself. Only for rows whose own words miss the obvious question.
const EXTRA_WORDS = Object.freeze({
  'history-place': 'game data games results scores progress history saved save stored storage kept where folder device devices',
  'user-folders': 'files saved stored storage folder folders pictures music where',
  'set:backupSource': 'saved stored storage folder copy where',
  who: 'user profile person',
  'set:quietHours': 'bedtime night sleep dim late',
  'who-pick': 'user profile person change switch',
  'set:weatherAsk': 'weather forecast people walk on tell me the weather voice',
  'set:myPlace': 'location where i live address city postcode postal weather sky sunset home',
  'set:complexity': 'simple advanced more fewer settings everything essentials level',
});

/**
 * What a value reads as, for a list somebody else may be handed. A typed box is never read out, only whether it is filled:
 * boxes hold keys, addresses, PINs and names, and this list goes to an AI.
 */
export function readableValue(item) {
  const f = item?.field;
  if (!f) return '';
  const v = item.value;
  if (f.secret || f.kind === 'text' || f.kind === 'players' || f.kind === 'picture') {
    return v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) ? 'not set' : 'set';
  }
  if (f.kind === 'toggle') return v ? (f.onLabel || 'On') : (f.offLabel || 'Off');
  if (Array.isArray(f.options)) {
    const o = f.options.find((x) => x && x.value === v);
    return o ? plain(o.label) : '';
  }
  return v === undefined || v === null ? '' : plain(v);
}

/**
 * The menu's rows as entries: { id, label, help, value, options, kind, level, tab, tabLabel, group, scope, words }.
 *   items   the menu's rows, headings included (they give each row its group)
 *   tabs    [{ id, label }]
 */
export function entriesFrom(items = [], { tabs = [] } = {}) {
  const tabName = new Map((tabs || []).map((t) => [t.id, t.label || t.id]));
  const group = new Map();      // the last heading seen on each tab
  const out = [];
  for (const it of items || []) {
    if (it && it.kind === 'heading') { group.set(it.tab, plain(it.label)); continue; }
    if (furniture(it)) continue;
    const f = it.field || null;
    const label = plain(f?.label || it.label);
    if (!label) continue;
    out.push({
      id: it.id,
      label,
      help: plain(f?.help || f?.note || (f ? '' : it.hint)),
      value: readableValue(it),
      options: Array.isArray(f?.options) ? f.options.map((o) => plain(o?.label)).filter(Boolean) : [],
      kind: f?.kind || (it.page ? 'page' : 'button'),
      level: f?.level || '',
      tab: it.tab || '',
      tabLabel: tabName.get(it.tab) || '',
      group: group.get(it.tab) || '',
      scope: scopeOf(it),
      words: EXTRA_WORDS[it.id] || '',
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------
// FINDING ONE
// ---------------------------------------------------------------------------------------------------
// The words of a question that name nothing. "where" and "who" are here: they ask, they are not what is asked about.
const ASKING = new Set(('a an the is are was be it its this that these those my me i we you your of to in on at for from and or '
  + 'do does did can could would should will how what where when which who why there some any get got make have has with '
  + 'please setting settings option options change set find show turn').split(' '));

// Words that mean the same thing here. A word typed finds a row that uses any word of its group.
const SAME = Object.freeze([
  ['save', 'saved', 'saves', 'keep', 'kept', 'store', 'stored', 'storage', 'backup'],
  ['data', 'results', 'scores', 'history', 'progress'],
  ['sound', 'volume', 'loud', 'loudness', 'quiet', 'audio', 'louder', 'quieter'],
  ['color', 'colour', 'colors', 'colours', 'theme'],
  ['person', 'people', 'user', 'users', 'profile'],
  ['picture', 'pictures', 'photo', 'photos', 'image', 'images'],
  ['captions', 'subtitles', 'caption', 'subtitle'],
  ['microphone', 'mic', 'mike'],
  ['pointer', 'cursor', 'mouse'],
  ['size', 'bigger', 'smaller', 'big', 'small'],
  ['lock', 'locked', 'pin', 'password'],
  ['speed', 'faster', 'slower', 'fast', 'slow'],
]);
const sameAs = (w) => (SAME.find((g) => g.includes(w)) || [w]);

/** The words of a question worth looking for. All of them asking words: they are looked for after all. */
export function askedWords(text) {
  const all = queryWords(String(text || '').replace(/[^\p{L}\p{N}\s'’-]+/gu, ' '));
  const kept = all.filter((w) => !ASKING.has(w));
  return kept.length ? kept : all;
}

const hits = (text, w) => sameAs(w).some((x) => matchesQuery(text, [x]));

/**
 * The entries a few words or a whole question are about, best first. Every word found beats most of them found, and a word in
 * the setting's NAME beats one in its explanation. When no entry has every word, the ones with the most are given, down to
 * half of what was asked (`loose`): "where is game data saved" should answer though no row says all of that.
 * Returns { found: [entry], loose }.
 */
export function findSettings(entries, text, { limit = Infinity } = {}) {
  const words = askedWords(text);
  if (!words.length) return { found: [], loose: false };
  const raw = plain(text).toLowerCase();
  const scored = [];
  (entries || []).forEach((e, i) => {
    const rest = `${e.label} ${e.help} ${e.value} ${(e.options || []).join(' ')} ${e.group} ${e.words}`;
    let n = 0;
    let score = 0;
    for (const w of words) {
      // The word itself in the name, a word meaning the same in the name, then anywhere: 4, 3, 1. Only the order matters.
      const at = matchesQuery(e.label, [w]) ? 4 : hits(e.label, w) ? 3 : hits(rest, w) ? 1 : 0;
      if (at) { n += 1; score += at; }
    }
    if (n && e.label.toLowerCase() === raw) score += 10;       // its exact name, typed: that one first
    if (n) scored.push({ e, i, n, score });
  });
  const full = scored.filter((s) => s.n === words.length);
  const most = Math.max(0, ...scored.map((s) => s.n));
  const loose = !full.length;
  const take = loose ? (most * 2 >= words.length ? scored.filter((s) => s.n === most) : []) : full;
  return {
    found: take.sort((a, b) => (b.score - a.score) || (a.i - b.i)).slice(0, limit).map((s) => s.e),
    loose: loose && take.length > 0,
  };
}

// "Search settings for bedtime", said to the screen (input_speech.js): the words to look for, or null. `''` is "search settings"
// alone: the menu opens on its box. A sentence with free words in it, so read like Do Not Disturb's (dnd.js `dndFor`).
const SPOKEN = [
  /^(?:search|look in|look through) (?:the |my )?settings?(?: (?:for|about) (?:the |a |an )?(.+))?$/,
  /^(?:find|show me|open|search for) (?:the |a )?settings? (?:for|about) (?:the |a |an )?(.+)$/,
  /^(?:search for|find) (.+?) in (?:the |my )?settings?$/,
];
export function settingAskFor(text) {
  const said = plain(text).toLowerCase().replace(/[^\p{L}\p{N}\s'’-]+/gu, '').replace(/\s+/g, ' ').trim();
  for (const rx of SPOKEN) { const m = rx.exec(said); if (m) return m[1] || ''; }
  return null;
}

// ---------------------------------------------------------------------------------------------------
// FOR AN AI
// ---------------------------------------------------------------------------------------------------
// The menu on the page says how to read its rows; whoever is asked a question reads them then, so the answer is what is set
// now. One menu at a time: the last to say so, as registerAIAction (nimrod_ai.js) keeps the last of a name.
let provider = null;
/** `fn() -> { entries, names }`. Returns the way to take it back. */
export function provideSettings(fn) {
  provider = typeof fn === 'function' ? fn : null;
  return () => { if (provider === fn) provider = null; };
}

/** One entry as a line an AI can read out: name, what it is set to, who for, where, what it does. */
export function entryLine(e, names = {}) {
  const who = scopeLabel(e.scope, names);
  return [
    `${e.id}: "${e.label}"`,
    e.value ? `now: ${e.value}` : '',
    e.options?.length ? `choices: ${e.options.slice(0, 8).join(' / ')}${e.options.length > 8 ? ' / more' : ''}` : '',
    who ? `for: ${who}` : '',
    e.tabLabel ? `on the ${e.tabLabel} tab` : '',
    e.help,
  ].filter(Boolean).join('; ');
}

// How many go to an AI with a question: a small local model's window is small (nimrod_ai.js KEEP_TURNS says the same), and
// the right one is nearly always in the first few.
export const AI_SETTINGS_MAX = 6;

/** The settings a question is about, as lines, or '' when there is no menu here or nothing fits. */
export function settingsForAI(question, { limit = AI_SETTINGS_MAX } = {}) {
  if (!provider) return '';
  let got = null;
  try { got = provider(); } catch (err) { console.error('settings: reading them for the AI', err); return ''; }
  const { found } = findSettings(got?.entries, question, { limit });
  return found.map((e) => `  ${entryLine(e, got?.names)}`).join('\n');
}
/** Is this a setting the menu on this page has? Its entry, or null. */
export function settingById(id) {
  if (!provider) return null;
  try { return (provider()?.entries || []).find((e) => e.id === id) || null; } catch { return null; }
}
