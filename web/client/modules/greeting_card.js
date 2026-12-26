// modules/greeting_card.js — MAKE A CARD: a card for somebody, made with one switch, voice, touch or keys (AI jam, round two;
// by Smudge, Design for Nimrod).
//
// WHAT IT IS FOR, THE BACKGROUND AND THE PICTURE ARE LISTS NOW (Mike, 2026-12-25: "instead of having like 4 occasions you can scroll
// through, having like a lot of different occasions"): with 38 reasons and about 170 pictures, "turn to the next one" is a long
// way round. Each opens the site's own list (choice_picker.js, picture_picker.js), which one switch walks by rows. AGAINST: a card
// from one switch takes a few presses more than it did. The words and the colors, with a handful each, still turn.
// SENDING (the same day: "send cards back and forth to each other just within Nimrod"): Send it, then who. It goes the way a message
// goes, to somebody who may be written to, and shows in the conversation (chat.js; the rules are web/server/cards.py and chats.py).
//
// It is not a game: nothing is right or wrong, nothing is counted, and there is no clock. Pick what the card is for, and it comes
// with a picture and some words that go with it. Write a name on it if you like, hear it read aloud, show it big to the person it is for, print
// it, and keep the ones you made on a shelf.
//
// CHECKED FIRST (register.py --find card, greeting, birthday, postcard, sign, banner, thank, invitation; then the catalog and a
// text search of the repo for "greeting card", "make a card", "birthday card", "thank you card"): nothing makes a card. The
// card_* files are playing cards and AAC cards; postcard_train is a game.
//
// REUSED, not built again:
//   control_walk.js   the one walk through a panel's buttons, for one switch. Its verbs are bound here rather than by bindWalk,
//                     only because a press first wakes a resting card (and lights the first button) before it walks
//   brick_face.js     the theme's five brick colours (--nb-1 .. --nb-5), which are the card's colours
//   ctx.output.say    reading it aloud
//   input_speech.js   hearing: the grammar and answer topics, only while somebody is using it (as fridge_magnets does)
//   ctx.state         the card being made and the shelf, in the person's own row, read before anything is written
//   theme roles       --surface, --text, --accent, --border, --scan-ring / --focus
// The first twelve pictures, the first ten reasons and the look of it are Smudge's own (artwork.js, greeting_cards.js).
//
// LEFT ALONE it shows the card big (a card worth looking at on the screen), or each kept card in turn: a setting. It never waits on
// anybody. The first press after that only shows where the light is, as every walk in the site does.
//
// PRINTING never starts by itself: only a press on Print it opens the print box. That box needs a mouse or keys to close, which a
// switch cannot do, so a setting takes the button away.

import { registerModule } from '../module.js';
import { createControlWalk, walkVerbs } from '../control_walk.js';
import { SPEECH_GRAMMAR_TOPIC, SPEECH_ANSWER_TOPIC, UNKNOWN_WORD, normalize } from '../input_speech.js';
import { esc } from '../quiz_flow.js';
import { PICTURES, artName, artSource } from '../artwork.js';
import { OCCASIONS, COLOUR_SETS, NAME_MAX, TOP_MAX, OWN_MAX, SHELF_HOLDS, CARD_CSS, clean, freshCard, readCard, readShelf, sameCard, wordsOf, topOf, faceOf, fitsOf,
  occasionOf, coloursOf, cardSpoken, cardHtml, dressCards, ensureCardStyle } from '../greeting_cards.js';
import { openPictureDialog } from '../picture_picker.js';
import { openChoiceDialog } from '../choice_picker.js';
import { listThemes, THEMES } from '../theme.js';
import { sendToSite } from '../site_feed.js';
import { scanField, whenScanning } from '../walk_light.js';
import { ensureStartStyle } from '../game_start.js';

export const TYPE = 'greeting_card';
export const TITLE = 'Make a Card';
// For actions.js MODULE_VERBS: the walk's three, and back (leaves the big card).
export const VERBS = Object.freeze({ ...walkVerbs(TYPE), back: `${TYPE}/back` });

export const PICTURE_IDS = Object.freeze(Object.keys(PICTURES));
export { PICTURES, OCCASIONS, COLOUR_SETS, NAME_MAX, TOP_MAX, OWN_MAX, SHELF_HOLDS, freshCard, readCard, readShelf, wordsOf, topOf, faceOf, cardSpoken, cardHtml, CARD_CSS };

// Long enough to think of the next thing to say, short enough that a talk in the room an hour later is not taken for one.
export const LISTEN_MS = 120000;

export const DEFAULTS = Object.freeze({ sayChoices: 'auto', from: '', print: 'show', restMs: 120000, restShows: 'this', turnMs: 60000, listenMs: LISTEN_MS });
export const SETTINGS = [
  { key: 'from', label: 'Sign new cards from', kind: 'text', default: '', level: 'essential', maxLength: NAME_MAX, placeholder: 'Your name',
    note: 'Each card can still be signed differently.' },
  // ARGUED: hearing what a press turned to helps anybody who finds reading hard, and a switch user who is looking at the switch.
  // AGAINST: a room where only the finished card should be heard; Read it still reads it.
  scanField({ key: 'sayChoices', label: 'Say each choice as it changes', on: 'Yes', off: 'No, only when I press Read it' }),
  { key: 'restMs', label: 'Show the card big when nobody has used it for', kind: 'choice', default: DEFAULTS.restMs, level: 'standard',
    options: [{ value: 0, label: 'Never' }, { value: 60000, label: '1 minute' }, { value: 120000, label: '2 minutes' }, { value: 300000, label: '5 minutes' }] },
  { key: 'restShows', label: 'While it rests, show', kind: 'choice', default: DEFAULTS.restShows, level: 'standard',
    options: [{ value: 'this', label: 'The card being made' }, { value: 'shelf', label: 'Each kept card in turn' }] },
  { key: 'turnMs', label: 'Each kept card stays up for', kind: 'choice', default: DEFAULTS.turnMs, level: 'standard',
    options: [{ value: 20000, label: '20 seconds' }, { value: 60000, label: '1 minute' }, { value: 300000, label: '5 minutes' }] },
  { key: 'print', label: 'A Print it button', kind: 'choice', default: DEFAULTS.print, level: 'standard',
    options: [{ value: 'show', label: 'Yes' }, { value: 'hide', label: 'No' }],
    note: 'The print box needs a mouse or keys to close.' },
  { key: 'listenMs', label: 'Listen for its words', kind: 'choice', default: DEFAULTS.listenMs, level: 'standard',
    options: [{ value: 0, label: 'No' }, { value: 30000, label: 'For 30 seconds after I use it' }, { value: LISTEN_MS, label: 'For 2 minutes after I use it' },
      { value: 600000, label: 'For 10 minutes after I use it' }],
    note: 'Only when this screen’s microphone is on. Other sound is quieter while it listens.' },
];

/** The settings in force, every value one of its choices. PURE. */
export function configOf(s = {}) {
  const c = { ...DEFAULTS };
  for (const f of SETTINGS) {
    const v = s?.[f.key];
    if (v === undefined || v === null) continue;
    if (f.kind === 'choice') { const o = f.options.find((x) => String(x.value) === String(v)); if (o) c[f.key] = o.value; }
    else c[f.key] = f.kind === 'text' ? String(v).slice(0, f.maxLength || 200) : v !== false;
  }
  return c;
}

const STYLE_ID = 'greeting-card-style';
const CSS = `
.gc{height:100%;box-sizing:border-box;container-type:size;color:var(--text);font-family:var(--font)}
.gc-in{height:100%;box-sizing:border-box;display:grid;grid-template-rows:minmax(0,1.15fr) minmax(0,1fr);gap:1.6cqmin;padding:1.6cqmin}
.gc-show{min-height:0;display:flex;align-items:center;justify-content:center;padding:0;border:0;background:none;color:inherit;font:inherit}
.gc-tools{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:max(6px,1.2cqmin);padding:max(4px,.8cqmin)}
.gc-row{display:flex;flex-wrap:wrap;gap:max(6px,1.1cqmin);justify-content:center}
.gc-turn{display:flex;align-items:center;gap:.5em;width:100%;justify-content:space-between;text-align:start;border-color:var(--accent)}
.gc-turn b{font-weight:800}
.gc-turn .gc-next{font-weight:800;opacity:.8}
.gc-dots{display:inline-flex;gap:.2em}
.gc-dots i{display:inline-block;width:.8em;height:.8em;border-radius:50%;border:1px solid var(--text)}
.gc-fold{border:max(2px,.4cqmin) solid var(--border);border-radius:.4em;padding:.3em .6em;background:var(--surface)}
.gc-fold summary{min-height:40px;display:flex;align-items:center;font:700 clamp(15px,3.2cqmin,32px)/1.15 var(--font);cursor:pointer}
.gc-fold label{display:grid;gap:.2em;margin:.5em 0;font:600 clamp(14px,2.8cqmin,28px)/1.2 var(--font)}
.gc-fold input,.gc-fold textarea{font:inherit;font-weight:400;padding:.3em .4em;border:2px solid var(--border);border-radius:.3em;background:var(--surface);color:var(--text)}
.gc-shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:max(6px,1cqmin)}
.gc-shelf .gc-btn{padding:.25em;display:grid;gap:.2em;justify-items:center;font-size:clamp(12px,2.4cqmin,22px)}
.gc-shelf .gc-card{height:auto;width:100%}
.gc-head{margin:.2em 0 0;font:700 clamp(14px,2.8cqmin,28px)/1.2 var(--font);text-align:center}
.gc .is-scan,.gc .gc-btn:focus-visible,.gc summary:focus-visible{outline:max(3px,.8cqmin) solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px}
.gc-note{margin:0;font:600 clamp(14px,2.8cqmin,28px)/1.25 var(--font);text-align:center}
.gc-note:empty{display:none}
.gc[data-big] .gc-in{grid-template-rows:minmax(0,1fr)}
.gc[data-big] .gc-tools{display:none}
@container (min-aspect-ratio:4/3){
  .gc-in{grid-template-rows:minmax(0,1fr);grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)}
  .gc[data-big] .gc-in{grid-template-columns:minmax(0,1fr)}
}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  doc.head.append(el);
}

// What can be said, and what it does. Each is a button's own words, so what is said is what is seen. PURE.
const SAID = [
  ['what for', 'occ'], ['picture', 'pic'], ['other words', 'line'], ['words', 'line'], ['colours', 'colours'], ['colors', 'colours'], ['background', 'theme'],
  ['read it', 'read'], ['show it big', 'big'], ['keep it', 'keep'], ['take it off the shelf', 'unkeep'], ['print it', 'print'], ['send it', 'send'],
  ['new card', 'new'], ['back', 'back'],
];
/** What was said, as one thing to do: an occasion's name picks it; a button's words press it. PURE. */
export function heardAs(text) {
  const t = normalize(text);
  if (!t) return null;
  const o = OCCASIONS.find((x) => normalize(x.name) === t);
  if (o) return { occ: o.id };
  const hit = SAID.find(([w]) => normalize(w) === t);
  return hit ? { do: hit[1] } : null;
}
export const GRAMMAR = Object.freeze([...new Set([...OCCASIONS.map((o) => normalize(o.name)), ...SAID.map(([w]) => normalize(w))])]);

/** The printed page: the card alone, as large as it fits, with its colours worked out (a page of its own has no theme). PURE. */
export function printPage(c, colours) {
  const v = colours || {};
  const vars = Object.entries(v).filter(([k]) => !k.startsWith('--gc-')).map(([k, x]) => `${k}:${x}`).join(';');
  const own = v['--gc-a'] ? { a: v['--gc-a'], b: v['--gc-b'], c: v['--gc-c'] } : null;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(topOf(c))}</title><style>
@page{size:portrait;margin:12mm}html,body{margin:0;height:100%}body{display:flex;${vars}}
${CARD_CSS}.gc-card{height:calc(100vh - 2px);box-shadow:none}</style></head><body>${cardHtml(c, { colours: own })}</body></html>`;
}
// The print box, from a frame of its own, so only the card is on the paper. Removed after printing, or after a minute.
function printInFrame(doc, html) {
  const f = doc.createElement('iframe');
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  f.srcdoc = html;
  f.addEventListener('load', () => {
    try { f.contentWindow.focus(); f.contentWindow.print(); } catch (err) { console.error(`${TYPE}: print`, err); }
    setTimeout(() => f.remove(), 60000);
  }, { once: true });
  doc.body.append(f);
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'none', importance: 'optional', settings: SETTINGS,
    description: 'Make a card for somebody: what it is for, a picture, the words, the colors and the background. Send it to somebody you know here, show it big, hear it, print it, keep it.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const doc = mount.ownerDocument || document;
    const say = (t) => { try { if (t) ctx.output?.say?.(t, { source: TYPE }); } catch (err) { console.error(`${TYPE}: say`, err); } };
    const print = typeof ctx.print === 'function' ? ctx.print : (html) => printInFrame(doc, html);
    let dead = false, cfg = configOf();
    let card = freshCard('birthday');
    let shelf = [];
    let big = false, resting = false, turn = 0;
    let changed = false;           // the person changed this card since it was new or picked up
    let note = '';                 // what the last press did, for a screen reader
    let known = false, touched = false;
    let restT = null, turnT = null, ear = null, listening = false, hidden = false;
    let off = null, offWalk = null, walk = null;
    let list = null;               // the list that is open over the page, if one is
    let undress = null, undressShelf = null, sending = false, foldOpen = false;

    function save() {
      if (!known) { touched = true; return; }
      try { state?.set?.({ card, shelf }); } catch (err) { console.error(`${TYPE}: save`, err); }
    }
    const onShelf = () => shelf.find((k) => sameCard(k, card));

    // ---- resting -------------------------------------------------------------------------------------------------------
    function restLater() {
      clearTimeout(restT);
      restT = !dead && cfg.restMs > 0 ? setTimeout(rest, cfg.restMs) : null;
    }
    function rest() {
      if (dead) return;
      shut();
      resting = true; big = true; turn = 0;
      walk?.clear();
      render();
      turnLater();
    }
    function turnLater() {
      clearTimeout(turnT);
      turnT = null;
      if (resting && cfg.restShows === 'shelf' && shelf.length > 1) turnT = setTimeout(() => { turn = (turn + 1) % shelf.length; render(); turnLater(); }, cfg.turnMs);
    }
    function wake() {
      if (!resting) return false;
      resting = false; big = false;
      clearTimeout(turnT);
      render();
      walk?.light(mount.querySelector('[data-key="occ"]'));   // the press that wakes it shows where the light is
      return true;
    }
    function used() {
      restLater();
      clearTimeout(ear);
      ear = cfg.listenMs > 0 ? setTimeout(() => { ear = null; announce(); }, cfg.listenMs) : null;
      if (!listening) announce();       // a press that only opens a list draws nothing, so it would not have been said
    }

    // ---- the lists: what it is for, the picture, the background, who to send it to ------------------------------------------
    // Each is over the page and closes by itself when this rests, so nobody is left in one. The switch walks the list while it is open.
    // Using the list is using the card: it is over the page and not in this panel, so its presses are listened for there.
    let busy = null;
    function shut() { const l = list; list = null; busy?.abort(); busy = null; try { l?.close(); } catch { /* gone */ } }
    function choose(open, o, back) {
      shut();
      busy = new AbortController();
      for (const ev of ['pointerdown', 'keydown', 'wheel']) doc.addEventListener(ev, used, { signal: busy.signal, capture: true, passive: true });
      const done = () => { list = null; busy?.abort(); busy = null; if (walk?.current()) walk.light(mount.querySelector(`[data-key="${back}"]`)); };
      list = open({ ...o, onPick: (v) => { done(); o.onPick(v); }, onCancel: () => { done(); used(); } });
    }
    const scanningSay = (t) => { if (whenScanning(ctx, cfg.sayChoices)) say(t); };
    const themeName = (id) => (id && THEMES[id]?.label) || 'This screen’s colors';
    function openList(what) {
      const o = occasionOf(card.occ);
      if (what === 'occ') choose(openChoiceDialog, { title: 'What is it for?', value: card.occ, options: OCCASIONS.map((x) => ({ value: x.id, label: x.name, hint: x.greeting })), onPick: (id) => act({ occ: id }) }, 'occ');
      else if (what === 'pic') choose(openPictureDialog, { title: 'Choose a picture', builtIn: artSource(fitsOf(card.occ)), value: { sourceId: 'nimrod-art', path: card.pic }, onPick: (p) => act({ pic: p?.path }) }, 'pic');
      else {
        // The one that goes with the reason first (Christmas for Christmas), then the list as it is everywhere else.
        const all = listThemes().filter((t) => !t.follows).sort((x, y) => (y.id === o.theme) - (x.id === o.theme));
        choose(openChoiceDialog, { title: 'Choose a background', key: 'theme', value: card.theme, onPick: (id) => act({ theme: String(id || '') }),
          options: [{ value: '', label: themeName('') }, ...all.map((t) => ({ value: t.id, label: t.label, first: t.id === o.theme }))] }, 'theme');
      }
      scanningSay({ occ: 'What is it for?', pic: 'Choose a picture', theme: 'Choose a background' }[what]);
    }
    // ---- sending it ---------------------------------------------------------------------------------------------------------
    const whose = () => { try { return (typeof ctx.personId === 'function' ? ctx.personId() : ctx.personId) || ''; } catch { return ''; } };
    const site = (method, path, body) => sendToSite(method, `/api/people/${encodeURIComponent(whose())}/chats${path}`, body, { user: ctx.user, ...(ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {}) });
    function tell(t) { note = t; say(t); render(); }
    async function openSend() {
      if (sending) return;
      if (!whose()) { tell('Sign in to send a card to somebody.'); return; }
      const what = faceOf(card);              // the card as it was when Send it was pressed
      sending = true;
      const r = await site('GET', '');
      sending = false;
      if (dead || resting) return;
      if (!r.ok) { tell([401, 403, 404].includes(r.status) ? 'Sign in to send a card to somebody.' : 'The site could not be reached. Try again in a little while.'); return; }
      const people = (r.body?.people || []).filter((p) => p.may);
      if (!people.length) { tell(r.body?.why || (r.body?.people?.length ? 'Nobody you are connected with takes messages now.' : 'When you connect with somebody, you can send them a card.')); return; }
      choose(openChoiceDialog, { title: 'Send it to', cancelLabel: 'Do not send it', options: people.map((p) => ({ value: p.id, label: p.name || 'Somebody' })),
        onPick: (id) => sendTo(people.find((p) => p.id === id), what) }, 'send');
      scanningSay('Who is it for?');
    }
    async function sendTo(p, what) {
      if (!p || sending) return;
      sending = true; used(); note = 'Sending it.'; render();
      const r = await site('POST', `/${encodeURIComponent(p.id)}`, { card: what });
      sending = false;
      if (dead) return;
      tell(r.ok ? `Sent to ${p.name || 'them'}.` : r.said || 'That did not go. The card is still here: try again.');
    }

    // ---- what a press does ---------------------------------------------------------------------------------------------
    function act(what) {
      if (dead || !what) return;
      shut();
      used();
      note = '';
      const o = occasionOf(card.occ);
      if (what.occ) {
        // What somebody typed stays: it is theirs. The ready words, and the picture, are the new reason's.
        if (what.occ !== card.occ && occasionOf(what.occ)) {
          card = { ...freshCard(what.occ, card.from), to: card.to, theme: card.theme, colours: card.colours, top: card.top, own: card.own }; changed = true;
        }
        if (what.occ === 'own') foldOpen = true;
        if (whenScanning(ctx, cfg.sayChoices)) say(occasionOf(card.occ).name);
      } else if (what.pic) {
        if (!artName(what.pic)) return;
        if (what.pic !== card.pic) { card.pic = what.pic; changed = true; }
        scanningSay(artName(card.pic));
      } else if ('theme' in what) {
        if (what.theme !== card.theme) { card.theme = what.theme; changed = true; }
        scanningSay(themeName(card.theme));
      } else switch (what.do) {
        case 'occ': case 'pic': case 'theme': openList(what.do); return;
        case 'send': openSend(); return;
        case 'line':
          if (card.own) { note = 'Your own words are on it. Clear them to use the ready ones.'; say(note); break; }
          card.line = (card.line + 1) % o.lines.length; changed = true; if (whenScanning(ctx, cfg.sayChoices)) say(o.lines[card.line]); break;
        case 'colours': card.colours = (card.colours + 1) % COLOUR_SETS; changed = true; if (whenScanning(ctx, cfg.sayChoices)) say(`Colors ${card.colours + 1}`); break;
        case 'read': say(cardSpoken(card)); return;
        case 'big': big = true; resting = false; render(); walk?.light(mount.querySelector('.gc-show')); return;   // one stop: the card, back
        case 'back': if (big) { big = false; resting = false; clearTimeout(turnT); render(); walk?.light(mount.querySelector('[data-key="big"]')); } return;
        case 'print': if (cfg.print === 'show') print(printPage(card, colourValues())); return;
        case 'keep':
          if (onShelf()) { note = 'It is on the shelf.'; }
          else if (shelf.length >= SHELF_HOLDS) { note = 'The shelf is full. Take a card off it to make room.'; }
          else { shelf.push({ id: `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, ...card }); changed = false; note = 'Kept on the shelf.'; }
          say(note); break;
        case 'unkeep': {
          const k = onShelf();
          if (!k) return;
          shelf = shelf.filter((x) => x !== k); changed = true; note = 'Taken off the shelf. It is still here to change.'; say(note); break;
        }
        case 'new':
          // Nothing made is lost by a press: a changed card goes on the shelf first, when there is room.
          if (changed && !onShelf() && shelf.length < SHELF_HOLDS) shelf.push({ id: `${Date.now().toString(36)}n`, ...card });
          card = freshCard('birthday', cfg.from); changed = false; note = 'A new card.'; say(note); break;
        case 'pick': {
          const k = shelf.find((x) => x.id === what.id);
          if (!k) return;
          if (changed && !onShelf() && shelf.length < SHELF_HOLDS) shelf.push({ id: `${Date.now().toString(36)}p`, ...card });
          const { id, ...rest } = k; card = { ...rest }; changed = false;
          if (whenScanning(ctx, cfg.sayChoices)) say(cardSpoken(card));
          break;
        }
        default: return;
      }
      save();
      render();
    }
    function typed(field, value) {
      used();
      const max = field === 'own' ? OWN_MAX : field === 'top' ? TOP_MAX : NAME_MAX;
      let v = clean(value, max);
      // The ready words are in the box to be changed. Left as they are, or cleared, they are still the ready ones.
      const o = occasionOf(card.occ);
      if ((field === 'top' && v === o.greeting) || (field === 'own' && v === o.lines[card.line])) v = '';
      if (card[field] === v) return;
      card[field] = v; changed = true;
      save();
      drawCard();
      // Said in place, never by drawing the panel again: leaving the box by pressing a button must not take that button away.
      const n = mount.querySelector('[data-key="line"] b'), keep = mount.querySelector('[data-key="keep"]');
      if (n) n.textContent = linesSay();
      if (keep) { const k = !!onShelf(); keep.dataset.do = k ? 'unkeep' : 'keep'; keep.textContent = k ? 'Take it off the shelf' : 'Keep it'; }
    }
    const linesSay = () => (card.own ? 'your own' : `${card.line + 1} of ${occasionOf(card.occ).lines.length}`);
    // The theme's colours as values, for a printed page that has no theme of its own.
    function colourValues() {
      const el = mount.querySelector('.gc-show .gc-card');
      if (!el) return {};
      const cs = doc.defaultView.getComputedStyle(el);
      return Object.fromEntries(['--gc-a', '--gc-b', '--gc-c', '--text', '--surface', '--font'].map((k) => [k, cs.getPropertyValue(k).trim()]).filter(([, v]) => v));
    }

    // ---- hearing, only while it is in use ------------------------------------------------------------------------------
    function announce() {
      const want = !dead && !hidden && ear != null;
      if (!want && !listening) return;
      listening = want;
      try { bus.publish(SPEECH_GRAMMAR_TOPIC, { source: TYPE, instanceId: ctx.instanceId || null, phase: want ? 'making' : 'idle', open: want, words: want ? [...GRAMMAR, UNKNOWN_WORD] : [] }); }
      catch { /* nobody listening */ }
    }
    function heard(r) {
      if (dead || !listening) return;
      const w = heardAs(r && typeof r === 'object' ? r.text : r);
      if (!w) return;
      wake();
      act(w);
    }

    // ---- drawing -------------------------------------------------------------------------------------------------------
    const shown = () => (resting && cfg.restShows === 'shelf' && shelf.length ? shelf[turn % shelf.length] : card);
    function drawCard() {
      const box = mount.querySelector('.gc-show');
      if (!box) return;
      undress?.();
      box.innerHTML = cardHtml(shown());
      undress = dressCards(box);
    }
    function render() {
      if (dead) return;
      const o = occasionOf(card.occ);
      const lit = walk?.current();
      const litKey = lit?.dataset?.key || null;
      const focusName = mount.contains(doc.activeElement) ? doc.activeElement?.name : null;
      const wasOpen = foldOpen || mount.querySelector('.gc-fold')?.open || false;
      foldOpen = false;
      const scroll = mount.querySelector('.gc-tools')?.scrollTop || 0;
      const kept = onShelf();
      const turnBtn = (d, label, value, extra = '', how = 'next ▸') => `<button type="button" class="gs-btn gs-small gc-btn gc-turn" data-do="${d}" data-key="${d}"><span>${label}: <b>${value}</b>${extra}</span><span class="gc-next" aria-hidden="true">${how}</span></button>`;
      const dots = `<span class="gc-dots" aria-hidden="true">${['a', 'b', 'c'].map((k) => `<i style="background:${coloursOf(card.colours)[k]}"></i>`).join('')}</span>`;
      const shelfHtml = shelf.length ? `<p class="gc-head">On the shelf</p><div class="gc-shelf">${[...shelf].reverse().map((k) =>
        `<button type="button" class="gs-btn gs-small gc-btn" data-pick="${esc(k.id)}" data-key="k-${esc(k.id)}" aria-label="${esc(cardSpoken(k))}">${cardHtml(k, { small: true })}<span>${esc(occasionOf(k.occ).name)}${k.to ? `, ${esc(k.to)}` : ''}</span></button>`).join('')}</div>` : '';
      mount.innerHTML = `<div class="gc nb-bricks"${big ? ' data-big' : ''}><div class="gc-in">
        <button type="button" class="gc-show" data-key="show" aria-label="${big ? 'The card. Press to go back to making it.' : 'The card. Press to show it big.'}"></button>
        <div class="gc-tools"${big ? ' hidden' : ''}>
          ${turnBtn('occ', 'For', esc(o.name), '', 'choose ▾')}
          ${turnBtn('pic', 'Picture', esc(artName(card.pic)), '', 'choose ▾')}
          ${turnBtn('line', 'Words', linesSay())}
          ${turnBtn('theme', 'Background', esc(themeName(card.theme)), '', 'choose ▾')}
          ${turnBtn('colours', 'Colors', `${card.colours + 1} of ${COLOUR_SETS}`, ` ${dots}`)}
          <details class="gc-fold"${wasOpen ? ' open' : ''}><summary data-key="fold">Change any of the words</summary>
            <label>To <input name="to" maxlength="${NAME_MAX}" autocomplete="off" value="${esc(card.to)}" placeholder="Who it is for"></label>
            <label>Top line <input name="top" maxlength="${TOP_MAX}" autocomplete="off" value="${esc(topOf(card))}" placeholder="${esc(o.greeting)}"></label>
            <label>Words <textarea name="own" rows="2" maxlength="${OWN_MAX}" placeholder="${esc(o.lines[card.line])}">${esc(wordsOf(card))}</textarea></label>
            <label>From <input name="from" maxlength="${NAME_MAX}" autocomplete="off" value="${esc(card.from)}" placeholder="Who it is from"></label>
          </details>
          <div class="gc-row">
            <button type="button" class="gs-btn gs-small gc-btn" data-do="read" data-key="read">Read it</button>
            <button type="button" class="gs-btn gs-small gc-btn" data-do="big" data-key="big">Show it big</button>
            <button type="button" class="gs-btn gs-small gc-btn" data-do="send" data-key="send">Send it</button>
            <button type="button" class="gs-btn gs-small gc-btn" data-do="${kept ? 'unkeep' : 'keep'}" data-key="keep">${kept ? 'Take it off the shelf' : 'Keep it'}</button>
            ${cfg.print === 'show' ? '<button type="button" class="gs-btn gs-small gc-btn" data-do="print" data-key="print">Print it</button>' : ''}
            <button type="button" class="gs-btn gs-small gc-btn" data-do="new" data-key="new">New card</button>
          </div>
          <p class="gc-note" role="status">${esc(note)}</p>
          ${shelfHtml}
        </div></div></div>`;
      drawCard();
      undressShelf?.(); undressShelf = dressCards(mount.querySelector('.gc-shelf'));
      const tools = mount.querySelector('.gc-tools');
      if (tools) tools.scrollTop = scroll;
      if (litKey) walk?.light(mount.querySelector(`[data-key="${CSS_ESC(litKey)}"]`) || (big ? mount.querySelector('.gc-show') : null));
      if (focusName) {
        const el = mount.querySelector(`[name="${focusName}"]`);
        el?.focus?.({ preventScroll: true });
        try { el?.setSelectionRange?.(el.value.length, el.value.length); } catch { /* not a text box */ }
      }
      announce();
    }
    const CSS_ESC = (s) => String(s).replace(/["\\]/g, '\\$&');

    const onClick = (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t || !mount.contains(t)) return;
      if (t.closest('.gc-show')) { act({ do: big ? 'back' : 'big' }); return; }
      const b = t.closest('[data-do],[data-pick]');
      if (!b) return;
      act(b.dataset.pick ? { do: 'pick', id: b.dataset.pick } : { do: b.dataset.do });
    };
    const onInput = (e) => { const n = e.target?.name; if (['to', 'from', 'own', 'top'].includes(n)) typed(n, e.target.value); };
    // A line cleared is the ready one again, so the box shows it, to be changed.
    const onChange = (e) => { const n = e.target?.name; if ((n === 'own' || n === 'top') && !e.target.value.trim()) e.target.value = n === 'own' ? wordsOf(card) : topOf(card); };

    function take(s) {
      const was = cfg;
      cfg = configOf(s);
      // Our own save coming back changes nothing: no redraw, or a person typing would lose their place.
      if (known && JSON.stringify(was) === JSON.stringify(cfg) && sameCard(readCard(s?.card, cfg.from), card)
        && JSON.stringify(readShelf(s?.shelf)) === JSON.stringify(shelf)) return;
      if (known) {
        shelf = readShelf(s?.shelf);
        card = readCard(s?.card, cfg.from) || (changed ? card : freshCard('birthday', cfg.from));
      } else if (!changed && was.from !== cfg.from) card.from = cfg.from;
      if (was.restMs !== cfg.restMs) restLater();
      render();
    }

    return {
      __probe: () => ({ card: { ...card }, shelf: shelf.map((k) => ({ ...k })), big, resting, changed, known, cfg: { ...cfg }, note, listening, list, lit: walk?.current() || null }),
      __act: act,
      __rest: rest,
      __turn: () => { if (resting) { turn = (turn + 1) % Math.max(1, shelf.length); render(); } },
      init() {
        ensureCardStyle(doc);
        ensureStartStyle(doc); ensureStyle(doc);
        mount.addEventListener('click', onClick);
        mount.addEventListener('input', onInput);
        mount.addEventListener('change', onChange);
        // A press of the switch, the keys or a voice wakes it first; the walk's own first press then lights a stop.
        walk = createControlWalk(mount);
        const v = walkVerbs(TYPE);
        const offs = [
          bus.subscribe(v.next, () => { used(); if (list) list.next(); else if (!wake()) walk.next(); }),
          bus.subscribe(v.prev, () => { used(); if (list) list.prev(); else if (!wake()) walk.prev(); }),
          bus.subscribe(v.select, () => { used(); if (list) list.select(); else if (!wake()) walk.select(); }),
          bus.subscribe(VERBS.back, () => { used(); if (list) list.back(); else if (!wake()) act({ do: 'back' }); }),
          bus.subscribe(SPEECH_ANSWER_TOPIC, (r) => heard(r)),
        ];
        offWalk = () => { for (const f of offs) { try { f?.(); } catch { /* gone */ } } };
        card = freshCard('birthday', configOf(state?.get?.() || {}).from);
        const read = (ok) => {
          if (dead || known || !ok) return;      // the read failed: what is made now is not saved over what could not be read
          const early = { card, shelf, changed };
          known = true;
          take(state?.get?.() || {});
          if (touched) {
            for (const k of early.shelf) if (!shelf.some((x) => sameCard(x, k)) && shelf.length < SHELF_HOLDS) shelf.push(k);
            if (early.changed) { card = early.card; changed = true; }
            save(); render();
          }
        };
        take(state?.get?.() || {});
        off = state?.subscribe?.((s) => take(s || {}));
        if (typeof state?.answered === 'function') state.answered().then(read); else read(true);
        restLater();
      },
      onResize() { render(); },
      onShow() { hidden = false; announce(); restLater(); },
      onHide() { hidden = true; shut(); announce(); clearTimeout(restT); try { state?.flush?.(); } catch { /* nothing */ } },
      destroy() {
        dead = true; shut(); undress?.(); undressShelf?.(); clearTimeout(restT); clearTimeout(turnT); clearTimeout(ear); announce();
        mount.removeEventListener('click', onClick); mount.removeEventListener('input', onInput); mount.removeEventListener('change', onChange);
        try { offWalk?.(); walk?.destroy(); off?.(); } catch { /* gone */ }
      },
    };
  },
);
