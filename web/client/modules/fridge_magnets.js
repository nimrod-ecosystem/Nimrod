// modules/fridge_magnets.js — FRIDGE MAGNETS: words on a fridge door, to make a line of (AI jam, round two; by Kilter).
//
// It is not a game: nothing is right or wrong, nothing is counted, and there is no clock. Pick words and they stick to the door
// in a row. "Surprise me" makes a whole line. "Read it" says it aloud. "Keep it" leaves it on the door, and it is there tomorrow.
//
// CHECKED FIRST (register.py --find magnet, fridge, poem; the catalog): nothing made verse. The nearest is the AAC board, which
// is for telling somebody something and is not the place for "the polite pancake sulks".
//
// REUSED: the one-switch walk is the word games' own (quiz_flow.js createScanBoard): Next goes down the rows, Select goes into
// one, Next goes along it. control_walk.js, the pages' walk, was looked at first: it visits every button in turn, and a tray of
// 25 magnets would take up to 25 presses for a word where rows take at most 11. ("How a switch moves" has that way too.)
// Speech is the screen's, and hearing is the input layer's answer seam (input_speech.js). The words are fridge_magnets_words.js.
//
// ONE SWITCH DOES ALL OF IT, and so do touch, a mouse, and Tab and Enter: every magnet and button is a real button. By voice, say
// the words you see, several at once if you like, or what a button says.
//
// IT DOES NOT LISTEN TO THE ROOM ALL DAY. An open list of words quiets media and takes what is said nearby, so it listens only
// while somebody is using it, and stops LISTEN_MS after the last word or press.
//
// NOTHING KEPT IS LOST BY A PRESS. Picking up a kept line brings it down to be read or changed; a line already being made goes
// up in its place. The door says so when it is full; the oldest is not dropped to make room.
//
// REMINDERS (row 2.808; Mike: "those could be like a note for you to remember to do something ... It could pop up on the
// fridge"): paper notes on the door, from the to-do list in this device's Nimrod folder (todo_folder.js, the file the To-do
// panel and the AIs share). READ ONLY: a note comes down when its task is ticked in the list. By default only what is due today
// or late, so the door is not a second to-do list; with no folder chosen, or one needing a press to allow it, there are none
// and nothing asks. They are never spoken by themselves and never sent anywhere.
//
// SAVED: `kept` and `line`, in the panel's own row. What was saved is read before anything is written (state.js `answered`), or a
// line kept while the site was waking up would replace a door full of them.

import { registerModule } from '../module.js';
import { createScanBoard, esc } from '../quiz_flow.js';
import { scanField, whenScanning } from '../walk_light.js';
import { SPEECH_GRAMMAR_TOPIC, SPEECH_ANSWER_TOPIC, UNKNOWN_WORD, normalize } from '../input_speech.js';
import { readList, TODO_DEFAULT_LIST } from '../todo_folder.js';
import { parseTodo, allTasks, sortForShowing } from '../todo_md.js';
import { MAGNETS } from '../jam_objects.js';
import { seasonOf, seasonContext } from '../seasons.js';
import { KINDS, KIND_NAMES, SETS, SET_IDS, dealTray, ownWords, surpriseLine, sentence, readKept } from '../fridge_magnets_words.js';

export const TYPE = 'fridge_magnets';
// For actions.js MODULE_VERBS.
export const VERBS = Object.freeze({ next: `${TYPE}/next`, prev: `${TYPE}/prev`, select: `${TYPE}/select`, back: `${TYPE}/back` });

const DEALT = 8;     // of each kind, the most the "How many" row can show, so a wider panel shows more without a new deal
export const DOOR_HOLDS = 60;   // a year of about one a week; the row in the database stays small (about 4 KB)

// Long enough to think of the next word, short enough that a talk in the room an hour later is not taken for one.
export const LISTEN_MS = 120000;

// How often the list is read again while the panel shows: a task added in the kitchen is on the fridge within a minute.
export const NOTES_EVERY_MS = 60000;
export const DOOR_NOTES = 4;     // as many as leave room for the words on a door the size of a phone; the rest are counted

/** The tasks that go on the door, first ones first. `which`: 'due' (today or late), 'all' (every open one), 'no'. PURE. */
export function notesFor(text, which = 'due', now = new Date()) {
  if (which === 'no') return [];
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return sortForShowing(allTasks(parseTodo(text)).filter((t) => !t.done && t.text && (which === 'all' || (t.due && t.due <= day))), { now })
    .map((t) => ({ text: t.text, late: !!(t.due && t.due < day) }));
}

export const DEFAULTS = Object.freeze({ set: 'mix', notes: 'due', list: '', across: 'auto', longest: 12, sayWords: 'auto', sayLine: 'auto', mine: '', shown: 3, switchWalk: 'rows', listenMs: LISTEN_MS, pictures: 'mix' });

const inGroup = (...groups) => Object.keys(MAGNETS).filter((k) => groups.includes(MAGNETS[k].group));
// The seasons' group also has a heart and a pumpkin: the heart goes with every season, the pumpkin with fall.
const IN_SEASON = { spring: ['flower', 'heart'], summer: ['sun', 'heart'], fall: ['leaf', 'pumpkin', 'heart'], winter: ['snowflake', 'heart'] };
/** Which picture magnets are on the door, by the setting. PURE. */
export function picturesFor(which, date = new Date(), hemisphere = 'north') {
  if (which === 'none') return [];
  if (which === 'season') return IN_SEASON[seasonOf(date, hemisphere)];
  return which === 'mix' ? inGroup('fruit', 'animals', 'faces') : inGroup(which);
}
export const SETTINGS = [
  { key: 'set', label: 'Which words', kind: 'choice', default: DEFAULTS.set, level: 'essential',
    options: [{ value: 'mix', label: 'All of them, mixed' }, ...SET_IDS.map((id) => ({ value: id, label: SETS[id].label }))] },
  { key: 'mine', label: 'My own words', kind: 'text', default: '', level: 'essential', maxLength: 600, placeholder: 'grandma’s chair | Tuesday | the dog',
    note: 'They get a row of their own. Separate them with |.' },
  { key: 'notes', label: 'Reminders on the door', kind: 'choice', default: DEFAULTS.notes, level: 'essential',
    options: [{ value: 'due', label: 'What is due today, or late' }, { value: 'all', label: 'Everything still to do' }, { value: 'no', label: 'None' }],
    note: 'From the to-do list in the Nimrod folder on this device.' },
  { key: 'list', label: 'Which to-do list', kind: 'text', default: '', level: 'standard', maxLength: 80, placeholder: TODO_DEFAULT_LIST,
    note: 'The name of the list. Empty: the usual one.' },
  // Said aloud, ARGUED: a word is said only when somebody picks it, and hearing it helps anybody who finds reading hard.
  // AGAINST: a shared room, where only the finished line may be wanted; hence two rows.
  scanField({ key: 'sayWords', label: 'Say each word as it is picked', on: 'Yes', off: 'No' }),
  scanField({ key: 'sayLine', label: 'Say a surprise, or a line picked up, aloud', on: 'Yes', off: 'No, only when I press Read it' }),
  { key: 'across', label: 'How many words in a row', kind: 'choice', default: DEFAULTS.across, level: 'standard',
    options: [{ value: 'auto', label: 'As many as fit' }, { value: 3, label: '3' }, { value: 4, label: '4' }, { value: 6, label: '6' }, { value: 8, label: '8' }] },
  { key: 'longest', label: 'The longest line', kind: 'choice', default: DEFAULTS.longest, level: 'standard',
    options: [{ value: 6, label: '6 words' }, { value: 12, label: '12 words' }, { value: 20, label: '20 words' }] },
  { key: 'shown', label: 'Kept lines shown at a time', kind: 'choice', default: DEFAULTS.shown, level: 'standard',
    options: [{ value: 1, label: '1' }, { value: 3, label: '3' }, { value: 5, label: '5' }] },
  { key: 'listenMs', label: 'Listen for its words', kind: 'choice', default: DEFAULTS.listenMs, level: 'standard',
    options: [{ value: 0, label: 'No' }, { value: 30000, label: 'For 30 seconds after I use it' }, { value: LISTEN_MS, label: 'For 2 minutes after I use it' },
      { value: 600000, label: 'For 10 minutes after I use it' }],
    note: 'Only when this screen’s microphone is on. Other sound is quieter while it listens.' },
  { key: 'pictures', label: 'Picture magnets', kind: 'choice', default: DEFAULTS.pictures, level: 'standard',
    options: [{ value: 'mix', label: 'Fruit and animals' }, { value: 'fruit', label: 'Fruit' }, { value: 'animals', label: 'Animals' }, { value: 'season', label: 'For the season' }, { value: 'none', label: 'None' }],
    note: 'They hold up the reminders, and are on the door when it is empty.' },
  { key: 'switchWalk', label: 'How a switch moves', kind: 'choice', default: DEFAULTS.switchWalk, level: 'standard',
    options: [{ value: 'rows', label: 'To a row, then along it' }, { value: 'keys', label: 'Through every word in order' }] },
];

/** What was said, as the keys it names: a button's words, or every magnet in it in the order said. PURE. */
export function keysSaid(text, keys) {
  const t = normalize(text);
  if (!t) return [];
  const button = keys.find((k) => k.do && normalize(k.label) === t);
  if (button) return [button];
  const words = t.split(' ');
  const magnets = keys.filter((k) => k.word).map((k) => ({ k, parts: normalize(k.word).split(' ') })).sort((a, b) => b.parts.length - a.parts.length);
  const out = [];
  for (let i = 0; i < words.length;) {
    const hit = magnets.find((m) => m.parts[0] && m.parts.every((p, n) => p === words[i + n]));
    if (hit) out.push(hit.k);
    i += hit ? hit.parts.length : 1;
  }
  return out;
}

/** The settings in force, every value one of its choices. PURE. */
export function configOf(s = {}) {
  const c = { ...DEFAULTS };
  for (const f of SETTINGS) {
    const v = s?.[f.key];
    if (v === undefined || v === null) continue;
    if (f.kind === 'choice') { const o = f.options.find((x) => String(x.value) === String(v)); if (o) c[f.key] = o.value; }
    else c[f.key] = f.kind === 'text' ? String(v) : v !== false;
  }
  return c;
}

// A magnet is never quite straight. The lean comes from the word, so it does not jump when the panel is drawn again.
const lean = (word, i) => { let h = i * 7; for (const ch of word) h = (h * 31 + ch.charCodeAt(0)) % 997; return ((h % 7) - 3) * 0.6; };

const STYLE_ID = 'fridge-magnets-style';
const CSS = `
.fm{height:100%;box-sizing:border-box;container-type:size;color:var(--text);font-family:var(--font)}
.fm-in{height:100%;box-sizing:border-box;display:grid;grid-template-rows:auto minmax(0,1fr);gap:1.6cqmin;padding:1.6cqmin}
.fm-door{position:relative;box-sizing:border-box;min-height:22cqh;max-height:46cqh;overflow:auto;display:grid;align-content:center;gap:1.2cqmin;
  padding:2cqmin 7cqmin 2cqmin 2.5cqmin;border:max(2px,.5cqmin) solid var(--border);border-radius:3cqmin;background:var(--surface-alt)}
.fm-door::after{content:"";position:absolute;right:2.4cqmin;top:22%;bottom:22%;width:1.8cqmin;border-radius:1cqmin;background:var(--border)}
.fm-line,.fm-kept,.fm-row{display:flex;flex-wrap:wrap;gap:max(6px,1.1cqmin);align-items:center}
.fm-notes{display:flex;flex-wrap:wrap;gap:max(6px,1.1cqmin);justify-content:center;margin:0;padding:0;list-style:none}
.fm-note{max-width:100%;padding:.35em .6em;background:var(--surface);color:var(--text);border:1px solid var(--border);border-top:max(4px,1cqmin) solid var(--accent);
  overflow-wrap:anywhere;font:600 clamp(14px,2.8cqmin,28px)/1.2 var(--font)}
.fm-pic{display:inline-block;width:clamp(22px,6cqmin,56px);aspect-ratio:1;vertical-align:middle;margin-inline-end:.3em}
.fm-pics{text-align:center}
.fm-line{justify-content:center;min-height:9cqmin}
.fm-mag{display:inline-block;padding:.22em .5em;background:var(--surface);color:var(--text);border:max(1px,.3cqmin) solid var(--border);
  border-radius:.22em;box-shadow:0 .12em 0 var(--border);transform:rotate(var(--lean,0deg));font:800 clamp(16px,6cqmin,64px)/1.1 var(--font)}
.fm-empty{margin:0;text-align:center;font:600 clamp(15px,4cqmin,40px)/1.25 var(--font);color:var(--text)}
.fm-empty[data-small]{font-size:clamp(14px,2.8cqmin,28px)}
.fm-rows{min-height:0;overflow:auto;display:grid;align-content:space-evenly;gap:.8cqmin;padding:max(4px,.8cqmin)}
.fm-row,.fm-kept{justify-content:center;padding:max(3px,.5cqmin);border-radius:2cqmin}
.fm-key{min-width:44px;min-height:44px;padding:.1em .6em;border:max(2px,.4cqmin) solid var(--see-line,var(--border));border-radius:.35em;background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);
  color:var(--text);font:800 clamp(15px,4cqmin,44px)/1.1 var(--font);cursor:pointer;touch-action:manipulation}
.fm-key[data-do]{border-color:var(--accent);font-size:clamp(14px,3.3cqmin,36px)}
.fm-key[data-kept]{font-weight:600;font-size:clamp(14px,3cqmin,32px);text-align:start}
.fm-row[data-on="1"],.fm-key[data-on="1"]{outline:max(3px,.8cqmin) solid var(--scan-ring, var(--focus, var(--link)));outline-offset:1px}
.fm-row[data-on="1"]::before,.fm-key[data-on="1"]::before{content:"\\25B8\\00a0";font-weight:800;color:var(--text)}
.fm-say{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@container (min-aspect-ratio:3/2){
  .fm-in{grid-template-rows:minmax(0,1fr);grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr)}
  .fm-door{max-height:none}
}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  doc.head.append(el);
}

registerModule(
  { type: TYPE, title: 'Fridge Magnets', core: 'new', dependsOn: 'none', importance: 'optional', settings: SETTINGS,
    description: 'Words on a fridge door. Pick some to make a line, hear it read aloud, and keep the ones you like.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = typeof ctx.rand === 'function' ? ctx.rand : Math.random;
    let dead = false;
    let cfg = configOf();
    let tray = null;
    let line = [];
    let kept = [];
    let page = 0;              // which kept lines are showing, counted back from the newest
    let note = '';             // what the last press did, for the door when it is empty and for a screen reader
    let walking = false;       // a switch is in use, so its place shows
    let known = false;         // what was saved has been read; until then nothing is written
    let touched = false;       // something was made before that
    let off = null;
    let hidden = false, listening = false, ear = null;
    let notes = [], notesTimer = null;

    const board = createScanBoard(() => rows().map((r) => r.keys), { mode: () => cfg.switchWalk });
    const say = (t) => { try { if (t) ctx.output?.say?.(t, { source: TYPE }); } catch (err) { console.error(`${TYPE}: say`, err); } };
    const across = () => (cfg.across === 'auto' ? (mount.clientWidth < 420 ? 3 : mount.clientWidth < 900 ? 4 : 6) : cfg.across);

    function deal() { tray = dealTray({ set: cfg.set, n: DEALT, rand, last: tray, mine: ownWords(cfg.mine) }); }
    function save() {
      if (!known) { touched = true; return; }
      try { state?.set?.({ kept, line }); } catch (err) { console.error(`${TYPE}: save`, err); }
    }

    // ---- reminders on the door --------------------------------------------------------------------------------
    async function readNotes() {
      clearTimeout(notesTimer); notesTimer = null;
      if (dead || hidden) return;
      let next = [];
      if (cfg.notes !== 'no') {
        try {
          const r = await (ctx.readTodo || readList)(cfg.list.trim() || TODO_DEFAULT_LIST);
          if (r?.state === 'ok') next = notesFor(r.text, cfg.notes, ctx.now ? new Date(ctx.now()) : new Date());
        } catch { /* no list to read: no notes */ }
        if (dead) return;
        clearTimeout(notesTimer);
        if (!hidden) notesTimer = setTimeout(readNotes, NOTES_EVERY_MS);
      }
      if (JSON.stringify(next) !== JSON.stringify(notes)) { notes = next; render(); }
    }

    // ---- what is on the panel, as rows a switch walks and a finger presses ------------------------------------
    function rows() {
      if (!tray) return [];
      const n = across();
      const out = [...KINDS, 'mine'].filter((k) => tray[k]?.length)
        .map((k) => ({ name: KIND_NAMES[k], keys: tray[k].slice(0, n).map((word) => ({ word, label: word })) }));
      const does = [{ do: 'surprise', label: 'Surprise me' }, { do: 'deal', label: 'New words' }];
      if (line.length) does.push({ do: 'read', label: 'Read it' }, { do: 'keep', label: 'Keep it' }, { do: 'undo', label: 'Take one off' });
      out.push({ name: 'Buttons', keys: does });
      if (kept.length) {
        const from = kept.length - page * cfg.shown;
        const now = kept.slice(Math.max(0, from - cfg.shown), from).reverse().map((k) => ({ kept: k.id, label: sentence(k.words) }));
        if (kept.length > cfg.shown) now.push({ do: 'more', label: 'Other lines' });
        out.push({ name: 'Kept on the door', keys: now });
      }
      return out;
    }

    // ---- hearing, only while it is in use ---------------------------------------------------------------------
    function announce() {
      const want = !dead && !hidden && ear != null;
      if (!want && !listening) return;
      listening = want;
      const words = want ? [...new Set(rows().flatMap((r) => r.keys).filter((k) => !k.kept).map((k) => normalize(k.label)))] : [];
      try { bus.publish(SPEECH_GRAMMAR_TOPIC, { source: TYPE, instanceId: ctx.instanceId || null, phase: want ? 'making' : 'idle', open: want, words: want ? [...words, UNKNOWN_WORD] : [] }); }
      catch { /* nobody listening */ }
    }
    function used() {
      clearTimeout(ear);
      ear = cfg.listenMs > 0 ? setTimeout(() => { ear = null; announce(); }, cfg.listenMs) : null;
    }
    function heard(r) {
      if (dead || !listening) return;
      const said = keysSaid(r && typeof r === 'object' ? r.text : r, rows().flatMap((x) => x.keys));
      if (!said.length) return;
      walking = false;
      // Their own words are not said back to them one by one.
      for (const k of said) press(k, { quiet: !!k.word });
    }

    // ---- what a press does ------------------------------------------------------------------------------------
    function hang(words) {                       // a line goes up on the door; false when there is no room
      const s = words.join(' ');
      if (kept.some((k) => k.words.join(' ') === s)) return true;      // it is there already
      if (kept.length >= DOOR_HOLDS) return false;
      kept.push({ id: `${Date.now().toString(36)}${Math.floor(rand() * 1e6).toString(36)}`, words: [...words] });
      return true;
    }
    const FULL = 'The door is full. Pick up a kept line and take its words off to make room.';
    function press(key, { quiet = false } = {}) {
      if (dead || !key) return;
      used();
      note = '';
      if (key.word) {
        if (line.length >= cfg.longest) { note = 'That is as long as this line gets. Read it, keep it, or take one off.'; say(note); }
        else { line.push(key.word); if (whenScanning(ctx, cfg.sayWords) && !quiet) say(key.word); }
      } else if (key.kept) {
        const i = kept.findIndex((k) => k.id === key.kept);
        if (i < 0) return;
        const [up] = kept.splice(i, 1);
        // The swap: one came off, so there is room for the one being made.
        if (line.length) hang(line);
        line = [...up.words]; page = 0;
        if (whenScanning(ctx, cfg.sayLine)) say(sentence(line));
      } else if (key.do === 'surprise') {
        line = surpriseLine({ set: cfg.set, rand }).slice(0, cfg.longest);
        if (whenScanning(ctx, cfg.sayLine)) say(sentence(line));
      } else if (key.do === 'deal') deal();
      else if (key.do === 'read') say(sentence(line));
      else if (key.do === 'undo') line.pop();
      else if (key.do === 'more') page = (page + 1) * cfg.shown < kept.length ? page + 1 : 0;
      else if (key.do === 'keep') {
        if (hang(line)) { line = []; page = 0; note = 'Kept on the door.'; } else note = FULL;
        say(note);
      }
      if (!['deal', 'read', 'more'].includes(key.do)) save();
      render();
    }

    // ---- drawing ----------------------------------------------------------------------------------------------
    function render() {
      if (dead || !tray) return;
      const had = mount.contains(document.activeElement) ? document.activeElement?.dataset?.at : null;
      const b = board.snapshot();
      const on = (r, c, i) => walking && (b.mode === 'keys' ? b.index === i : b.level === 'keys' && b.row === r && b.col === c);
      let i = -1;
      const drawn = rows().map((row, r) => {
        const lit = walking && b.mode === 'rows' && b.row === r && (b.level === 'rows' || b.col >= row.keys.length);
        return `<div class="fm-row" role="group" aria-label="${esc(row.name)}"${lit ? ' data-on="1"' : ''}>${row.keys.map((k, c) => {
          i += 1;
          const what = k.word ? ` data-word="${esc(k.word)}"` : k.kept ? ` data-kept="${esc(k.kept)}"` : ` data-do="${k.do}"`;
          return `<button type="button" class="fm-key" data-at="${r}.${c}"${what}${on(r, c, i) ? ' data-on="1"' : ''}>${esc(k.label)}</button>`;
        }).join('')}</div>`;
      }).join('');
      const magnets = (words, attr) => `<div class="fm-line" ${attr}>${words.map((x, n) => `<span class="fm-mag" style="--lean:${lean(x, n)}deg">${esc(x)}</span>`).join(' ')}</div>`;
      // With no line being made, the newest kept one is on the door, so a panel left alone is something to read.
      // In a room (room_things.js): paper on the picture of the fridge, and how many in its name. Never what they say.
      ctx.thing?.now({ count: notes.length, note: notes.length ? `${notes.length} to do` : '' });
      const pics = picturesFor(cfg.pictures, ctx.now ? new Date(ctx.now()) : new Date(), Number(seasonContext().lat) < 0 ? 'south' : 'north');
      const pic = (n) => (pics.length ? `<svg class="fm-pic" viewBox="0 0 60 60" aria-hidden="true" focusable="false">${MAGNETS[pics[n % pics.length]].svg}</svg>` : '');
      const more = notes.length - DOOR_NOTES;
      const papers = !notes.length ? '' : `<ul class="fm-notes" aria-label="To do">${notes.slice(0, DOOR_NOTES).map((x, n) => `<li class="fm-note">${pic(n)}${x.late ? 'Late: ' : ''}${esc(x.text)}</li>`).join('')}${more > 0 ? `<li class="fm-note">and ${more} more</li>` : ''}</ul>`;
      const door = line.length ? magnets(line, 'data-line') : kept.length
        ? `<p class="fm-empty" data-small>${esc(note || 'Kept on the door')}</p>${magnets(kept.at(-1).words, 'data-newest')}`
        : `<p class="fm-empty">${esc(note || 'Pick some words, or let the fridge surprise you.')}</p>${pics.length && !notes.length ? `<div class="fm-pics">${[0, 1, 2].slice(0, pics.length).map(pic).join('')}</div>` : ''}`;
      const scroll = mount.querySelector('.fm-rows')?.scrollTop || 0;
      mount.innerHTML = `<div class="fm"><div class="fm-in"><div class="fm-door" data-door>${papers}${door}
        <span class="fm-say" role="status">${esc(line.length ? note : '')}</span></div><div class="fm-rows">${drawn}</div></div></div>`;
      const box = mount.querySelector('.fm-rows');
      box.scrollTop = scroll;
      if (had) (mount.querySelector(`[data-at="${had}"]`) || mount.querySelector('[data-do]'))?.focus?.({ preventScroll: true });
      const lit = box.querySelector('[data-on="1"]');
      if (lit) {                                 // only this box moves: scrollIntoView would move the whole page
        const a = lit.getBoundingClientRect(), z = box.getBoundingClientRect();
        if (a.bottom > z.bottom) box.scrollTop += a.bottom - z.bottom + 6; else if (a.top < z.top) box.scrollTop -= z.top - a.top + 6;
      }
      announce();
    }

    // The first press of a switch only shows where it is.
    const walk = (fn) => { if (dead) return; used(); if (!walking) walking = true; else fn(); render(); };
    const onClick = (e) => {
      const el = e.target.closest?.('.fm-key');
      if (!el || !mount.contains(el)) return;
      const [r, c] = el.dataset.at.split('.').map(Number);
      walking = false;
      press(rows()[r]?.keys[c]);
    };

    function take(s) {
      const was = cfg;
      cfg = configOf(s);
      if (known) { kept = readKept(s?.kept); line = Array.isArray(s?.line) ? s.line.filter((x) => typeof x === 'string') : []; }
      if (!tray || was.set !== cfg.set || was.mine !== cfg.mine) deal();
      render();
      if (was.notes !== cfg.notes || was.list !== cfg.list) readNotes();
    }

    return {
      __probe: () => ({ line: [...line], kept: kept.map((k) => [...k.words]), rows: rows(), board: board.snapshot(), walking, known, cfg: { ...cfg }, note }),
      __press: press,
      init() {
        ensureStyle(mount.ownerDocument || document);
        mount.addEventListener('click', onClick);
        bus.subscribe(VERBS.next, () => walk(() => board.next()));
        bus.subscribe(VERBS.prev, () => walk(() => board.prev()));
        bus.subscribe(VERBS.select, () => walk(() => press(board.select())));
        bus.subscribe(VERBS.back, () => walk(() => {
          const b = board.snapshot();
          if (b.level === 'keys') { for (let n = rows()[b.row].keys.length - b.col; n > 0; n--) board.next(); board.select(); } else press(line.length ? { do: 'undo' } : null);
        }));
        bus.subscribe(SPEECH_ANSWER_TOPIC, (r) => heard(r));
        const read = (ok) => {
          if (dead || known || !ok) return;      // the read failed: what is made now is not saved over what could not be read
          const early = { kept, line };
          known = true;
          take(state?.get?.() || {});
          if (touched) { for (const k of early.kept) hang(k.words); if (early.line.length) line = early.line; save(); render(); }
        };
        take(state?.get?.() || {});
        off = state?.subscribe?.((s) => take(s || {}));
        readNotes();
        if (typeof state?.answered === 'function') state.answered().then(read); else read(true);
      },
      onResize() { render(); },
      onShow() { hidden = false; announce(); readNotes(); },
      onHide() { hidden = true; announce(); try { state?.flush?.(); } catch { /* nothing */ } },
      destroy() { dead = true; clearTimeout(ear); clearTimeout(notesTimer); announce(); mount.removeEventListener('click', onClick); try { off?.(); } catch { /* gone */ } },
    };
  },
);
