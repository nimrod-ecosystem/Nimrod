// modules/adventure.js — ADVENTURE (type 'adventure'): talk with the people in town, or play a free-form story where
// the person decides what happens. The storytelling is ../story_ai.js; this file is the panel.
//
// Mike, 2026-10-12: *"It would be cool to have a conversation with people in the town and maybe even have little
// choose your own adventure stories. Preferably free form like D&D or something. Could we do something like that on
// the pi with my desktop connected like it is for the subtitles?"* The desktop route is
// web/speech_service/DESKTOP_AI_MODEL.md: a screen with no AI of its own uses a computer in the house through ai.js's
// one address setting.
//
// WHAT IT SHOWS: the narration LARGE, read aloud; the 2 to 4 choices as BIG buttons; a box to type anything else. In
// a conversation the choices are things to say back, so somebody who can only press a switch can talk too.
//
// EVERY WAY OF CHOOSING THE OTHER CHOICE GAMES HAVE (sortbricks.js's list, kept):
//   * TOUCH OR CLICK a choice.
//   * ONE SWITCH: once the narration has been read, the light moves over the choices by itself (`lightMoves:
//     'auto'`, every `scanMs`), saying each ("Walk to the bakery?"); a press takes the lit one. It stops after
//     LIGHT_LAPS laps with no press (the next press starts it again), so an empty room does not watch a light go round.
//   * TWO SWITCHES: next / previous move the light over every button, select presses it.
//   * VOICE: the choice's number or its words ("two", "walk to the bakery"), or - with "Anything said goes into the
//     story" on - anything at all, which the storyteller takes as what the hero does (input_speech.js's dictation
//     window, the Nimrod guide's chat's). The window is shut while the screen is reading aloud, so the screen's own
//     voice is never heard as the person.
//   * KEYS: 1 to 4 choose; typing goes in the box.
//
// *** OFF UNTIL A STORYTELLER IS SET UP, AND IT SAYS SO. *** Nothing here calls the AI until somebody presses Start
// (ai.js's rule: a page that reached for a local address on every mount could put a permission prompt on a screen
// nobody is there to answer). If nothing answers the first time, the panel says how to set one up, never an error.
// THE ONE EXCEPTION (2026-10-14, the storyteller's speed): once a press HAS reached the storyteller on this device, the
// panel asks Ollama to load the model when it opens (`warmUp`, a setting; no words are sent; ADVENTURE_DEFAULTS).
//
// *** NEVER A BLOCKED SCREEN. *** A turn that takes longer than `turnTimeoutMs` (a setting) says "The storyteller
// isn't answering; here are the choices again." with the choices still there. While it is thinking, "Stop waiting"
// is a button and Back is a verb. What if nobody answers? The story sits on its page. Nothing waits for a person.
//
// *** THE STORY STAYS ON THIS DEVICE. *** It is kept in this browser (story_ai.js `saveStoryLocal`) so "Carry on"
// works after a reload, and "Keep a copy in your Nimrod folder" writes it as a text file into the person's own Data
// folder (user_folders.js). Never `ctx.state`: that is the server's copy of the panel's settings, and a conversation
// is a person's own words (storage_line.py: nothing that is a person's content goes on the server).

import { registerModule } from '../module.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';   // its buttons on the bar while it is picked
import {
  createStory, storyAIFor, characterInfo, CHARACTER_IDS, townTheme, TIMEOUT_CHOICES, STORY_DEFAULTS, STORY_SOURCE,
  saveStoryLocal, loadStoryLocal, forgetStoryLocal, storyText, NO_AI_LINE,
  warmStoryteller, markStorytellerAnswered, storytellerAnswered,
} from '../story_ai.js';
import { SPEECH_TOPICS, DELIVERY_TOPIC } from '../nimrod_ai.js';
import { DEFAULT_CHARACTERS, figureSvg, courtOutfit } from '../character_kit.js';
import { describeAvatar } from '../avatar.js';
import { describeFigure } from '../avatar_figure.js';
import { createAvatarCache } from '../avatar_display.js';
import { lookFigure } from '../player_looks.js';
import { STATS, bestWords } from '../player_stats.js';
import { createCharacterPick } from '../character_pick.js';
import { CLASSES, aClass, classOf } from '../player_classes.js';
import { themeIdAt } from '../card_deck.js';
import { flashLimit, minFlashPeriodMs } from '../flash_limit.js';
import { kindFolder, handleStore } from '../user_folders.js';
import { registerTownTalk } from '../town_talk.js';
// (row 2.235, note FK 1) Stories written ahead, for a screen with no AI: adventure_written.js checks and plays them.
import { createWrittenStory, loadWrittenStories, WRITTEN_FORMAT, END_ANOTHER, END_BACK } from '../adventure_written.js';
// (row 2.899) Talking with the people in town, written ahead too: town_talks.js. The rules are conversation.js's.
import { numberWords, readHeard } from '../conversation.js';
import { createTownTalk, isTownTalk, loadTownTalks, TALK_AGAIN } from '../town_talks.js';
import { FILE_ACCEPT, FILE_AGAIN, FILE_EXAMPLE, createFileTalk, forgetTalkFile, isFileTalk, keepTalkFile, keptTalkFile, talkFromFile } from '../talk_file.js';
const TIMEOUT_LINE = 'The storyteller is taking too long to answer.';

export const ADVENTURE_TYPE = 'adventure';
export const ADVENTURE_TITLE = 'Adventure';
export const ADVENTURE_VERB_TOPICS = Object.freeze(Object.fromEntries(
  ['next', 'prev', 'select', 'back', 'play', 'pause'].map((v) => [v, `${ADVENTURE_TYPE}/${v}`]),
));
// A press somewhere else that opens a story here: `{ who: 'king'|'queen'|'jack'|'joker' }` starts a conversation (the
// Town's "Talk to <character>"); the other starts an adventure. Never fired by anything on its own.
export const ADVENTURE_TALK_TOPIC = `${ADVENTURE_TYPE}/talk`;
export const ADVENTURE_START_TOPIC = `${ADVENTURE_TYPE}/start`;
// The light stops after this many laps with no press. 3, argued (sortbricks's IDLE_MS reasoning): enough for somebody
// slow to respond to see every choice three times; few enough that a room nobody is in goes quiet within a minute
// or so at the default step. Not a setting: any press starts it again.
export const LIGHT_LAPS = 3;
// How long the dictation window stays shut after the screen starts reading, at most, when the output bus never says
// it finished: 2 s plus 80 ms a character, capped at a minute (the Nimrod guide's own watchdog, longer cap: a page
// of story is longer than a chat reply).
const holdMsFor = (text) => Math.min(60000, 2000 + 80 * String(text || '').length);

export const ADVENTURE_DEFAULTS = Object.freeze({
  readAloud: true,
  listen: true,
  freeSpeech: true,
  lightMoves: 'auto',
  // *** 6 SECONDS A CHOICE, ARGUED. *** FOR longer (input_scan.js's 15 s from a real bedside board: the step is set by
  // how long a RESPONSE takes): a press can take seconds. AGAINST, for the default: a choice here is a short sentence
  // the screen says aloud as it lights, which itself takes 1-2 s, and with four choices a 15 s step is a minute a
  // lap. 6 s is the sentence plus time to press; 10 and 15 s are in the list. Never faster than the flashing limit.
  scanMs: 6000,
  sayChoice: true,
  turnTimeoutMs: STORY_DEFAULTS.turnTimeoutMs,
  keepOnDevice: true,
  // SPEED (2026-10-14; story_ai.js STORY_DEFAULTS argues each). warmUp, argued: FOR off - loading a model takes the AI's
  // computer a minute or two and gigabytes of memory, for a panel that may sit unused. FOR on (chosen, Mike's "yes" to
  // speeding it up): the first turn otherwise waits for the load too (139 s for the 7B model on Mike's desktop), longer
  // than the 2-minute timeout. Guarded: only once this device's storyteller has answered a press before, so a panel
  // never reaches for a local address that has never been used from here (ai.js's rule: no permission box on a
  // screen nobody can answer), and at most once every WARM_EVERY_MS.
  talkModel: STORY_DEFAULTS.talkModel,
  adventureModel: STORY_DEFAULTS.adventureModel,
  keepAlive: STORY_DEFAULTS.keepAlive,
  warmUp: true,
});
// A warm-up at most this often, per kind: inside the keep-alive the model is still loaded, so asking again is waste.
const WARM_EVERY_MS = 10 * 60 * 1000;
const MODEL_OPTIONS = [
  { value: 'quick', label: 'The quickest model the AI has (the smallest)' },
  { value: 'device', label: 'The model this screen’s AI settings choose' },
  { value: 'large', label: 'The largest model the AI has' },
];

const SETTINGS = [
  { key: 'readAloud', label: 'Read the story aloud', gameVoice: true, default: true, level: 'essential', onLabel: 'On', offLabel: 'Off' },
  { key: 'listen', label: 'Listen for a spoken choice', default: true, level: 'essential', onLabel: 'On', offLabel: 'Off',
    note: 'Uses the screen’s voice commands, when they are on (the settings menu’s Devices tab). Say the number or the words of a choice.' },
  { key: 'freeSpeech', label: 'Anything said goes into the story', default: true, level: 'standard',
    onLabel: 'Yes: what is said is what the hero does, or says', offLabel: 'No: only the choices are heard',
    note: 'Off is better in a room with a television or other people talking.' },
  { key: 'lightMoves', label: 'The light on the choices', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'Moves by itself after the story is read. A press takes the lit choice. One switch can play' },
      { value: 'off', label: 'Moves only when told: Next moves it, Select presses it' }],
    note: 'A choice touched is always taken. The light stops after three laps with no press; the next press starts it again.' },
  { key: 'scanMs', label: 'How long each choice stays lit', kind: 'choice', default: 6000, level: 'standard',
    options: [3000, 4000, 6000, 8000, 10000, 15000].map((v) => ({ value: v, label: `${v / 1000} seconds` })),
    note: 'Never faster than the screen’s flashing limit.', appliesWhen: (v) => !v || v.lightMoves !== 'off' },
  { key: 'sayChoice', label: 'Say each choice as it lights', default: true, level: 'standard',
    onLabel: 'Yes', offLabel: 'No', note: 'Somebody using a switch needs it.' },
  { key: 'turnTimeoutMs', label: 'How long to wait for the storyteller', kind: 'choice', default: STORY_DEFAULTS.turnTimeoutMs,
    level: 'advanced', options: TIMEOUT_CHOICES.map((v) => ({ value: v, label: v < 60000 ? `${v / 1000} seconds` : `${v / 60000} minute${v === 60000 ? '' : 's'}` })),
    note: 'After this the choices are offered again. A small model on a slow computer needs longer.' },
  { key: 'talkModel', label: 'Talking with somebody in town uses', kind: 'choice', default: STORY_DEFAULTS.talkModel,
    level: 'advanced', options: MODEL_OPTIONS,
    note: 'A conversation is a reply at a time, so the quickest model is the default. On a computer with Ollama, the smallest is often twice as fast.' },
  { key: 'adventureModel', label: 'An adventure uses', kind: 'choice', default: STORY_DEFAULTS.adventureModel,
    level: 'advanced', options: MODEL_OPTIONS,
    note: 'A bigger model keeps track of the story better, and is slower.' },
  { key: 'keepAlive', label: 'Keep the storyteller ready between turns for', kind: 'choice', default: STORY_DEFAULTS.keepAlive,
    level: 'advanced', options: [{ value: '', label: 'However long the AI program decides (Ollama: 5 minutes)' },
      ...['5m', '15m', '30m', '60m'].map((v) => ({ value: v, label: `${parseInt(v, 10)} minutes` }))],
    note: 'Ollama only. After this the AI program puts the model away, and the next turn waits a minute or two while it loads. Longer uses the AI computer’s memory for longer.' },
  { key: 'warmUp', label: 'Get the storyteller ready when this panel opens', default: true, level: 'advanced',
    onLabel: 'Yes', offLabel: 'No: only when a story starts',
    note: 'Ollama only, and only once the storyteller has answered on this device. No words are sent; the model is loaded so the first turn is quicker.' },
  { key: 'keepOnDevice', label: 'Keep the story on this device, to carry on later', default: true, level: 'standard',
    onLabel: 'Yes', offLabel: 'No: forget it when the panel closes',
    note: 'Only on this device. It is never sent to the website’s server.' },
  PANEL_BUTTONS_FIELD,
];

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// What a spoken or typed line means here is conversation.js's since row 2.899, for every conversation on the site.
export { readHeard };

const STYLE_ID = 'adventure-style';
const CSS = `
.adv{position:absolute;inset:0;display:flex;flex-direction:column;gap:10px;padding:12px 14px;box-sizing:border-box;overflow:auto;
  background:var(--game-field, transparent);color:var(--text);font-family:var(--font)}
/* SEE-THROUGH, LIKE EVERY OTHER PANEL (row 2.170's audit, after Solitaire's 2.169): this used to paint the page
   background over the whole panel, a solid sheet the "Panel backgrounds" setting could not reach. The words sit on
   the panel's own surface (on a clear panel they carry the kiosk's halo) and the buttons keep their own surface. */
.adv h2{margin:0;font-size:1.3em}
.adv-soft{color:var(--text-muted);margin:0}
.adv button{min-height:48px;padding:8px 16px;border-radius:12px;border:1px solid var(--see-line,var(--border));background:var(--see-btn-on,var(--surface-alt,var(--surface)));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);
  color:var(--text);font:inherit;cursor:pointer;text-align:left}
.adv button[disabled]{opacity:.55;cursor:default}
.adv button.primary{border-color:var(--accent);font-weight:600}
.adv .is-scan,.adv button:focus-visible{outline:4px solid var(--scan-ring, var(--highlight));outline-offset:3px}
.adv-menu{display:flex;flex-direction:column;gap:10px;max-width:40em}
.adv-who{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(12em,100%),1fr));gap:10px}
/* It keeps its height, and the panel scrolls: shrunk in a small panel, the words went under the choices. */
.adv-stage{flex:0 0 auto;display:flex;gap:14px;align-items:flex-start}
.adv-face{flex:0 0 auto;width:clamp(64px,14vmin,140px)}
.adv-face>span{width:100% !important;height:auto !important;aspect-ratio:1}
.adv-face svg{width:100%;height:auto;display:block}
.adv-words{flex:1 1 auto;min-width:0}
.adv-say{margin:0;white-space:pre-line;font-size:clamp(1.25em,3.4vmin,2.1em);line-height:1.35}
.adv-say[data-dim]{opacity:.6}
.adv-choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(14em,100%),1fr));gap:10px}
.adv-choices button{min-height:64px;font-size:clamp(1.05em,2.6vmin,1.5em);font-weight:600}
.adv-own{display:flex;gap:8px}
.adv-own input{flex:1 1 auto;min-height:48px;font:inherit;padding:6px 12px;border-radius:12px;border:1px solid var(--border);
  background:var(--surface);color:var(--text)}
.adv-bar{display:flex;flex-wrap:wrap;gap:8px}
.adv-note{margin:0;color:var(--text-muted);font-size:.95em}
.adv-thinking{font-weight:600}
`;

const STAT_WORDS = Object.freeze(Object.fromEntries(STATS.map((s) => [s.id, `For ${s.about}. A storyteller is told.`])));
/** What a class does in a story here, beside each on the page for picking one. */
const CLASS_WORDS = Object.freeze(Object.fromEntries(CLASSES.map((c) => [c.id, 'A storyteller is told, and offers something for one now and then.'])));
registerModule(
  { type: ADVENTURE_TYPE, title: ADVENTURE_TITLE, core: 'new',
    description: 'Talk with the people in town, or play a story where you choose what happens: pick a choice, or say or type '
      + 'anything. With an AI (artificial intelligence) storyteller on this device or a computer in the house, the story is made '
      + 'up as you go; without one, there are stories written ahead to play.',
    // (row 2.235) The written stories are the site's own files, so with no AI anywhere there is still a story: 'server', the
    // site, not 'network' (an AI somewhere) as before.
    dependsOn: 'server', importance: 'optional', settings: SETTINGS },
  (ctx) => {
    const { mount } = ctx;
    const win = mount.ownerDocument?.defaultView || globalThis;
    let cfg = { ...ADVENTURE_DEFAULTS };
    let root = null;
    let view = 'home';          // 'home' | 'story' | 'setup'
    let story = null;
    let storyKind = 'adventure';
    let character = 'king';
    let ai = null;
    let say = '';               // what is on the page now
    let choices = [];
    let talks = new Map();
    let opened = null;          // (row 2.899) the file being played, as talk_file.js gives it
    const givenTalk = ctx.givenTalk || null;       // (row 2.899) one being made in the Module Maker: played as a file is, and never kept, since it changes under it
    let filePick = null, fileWhy = [];
    let note = '';
    let setupReason = '';
    let thinking = false;
    let inflight = null;        // AbortController of the turn being told
    // (row 2.235) A story written ahead: which, and the ones this site ships (read once; empty until they arrive). The next
    // one starts at a random place, so two sittings do not begin with the same story.
    let written = false;
    let writtenList = [];
    let writtenAt = Math.floor(Math.random() * 1000);
    let cursor = -1;
    let lightTimer = null;
    let lightSteps = 0;
    let holding = false;
    let holdTimer = null;
    let saidId = null;
    let hidden = false;
    let torn = false;
    // WHO THE HERO IS (character_pick.js, row 2.917): their own character, or one for this story. The storyteller is told what they look like, the name
    // somebody gave the character, and the class. A ready-made one is described and not named: it is a look here, and they are real characters with things
    // they said they would not be put to saying (player_looks.js). Nobody's own name is sent.
    const HERO = { id: 'player', name: '', index: 0 };
    let characters = {}, avatars = null;
    const pick = createCharacterPick({ ctx, players: () => [HERO], avatars: () => avatars, render: () => render(),
      button: (a, label, { arg = '', main = false, name = '', pressed = null } = {}) => `<button type="button"${main ? ' class="primary" data-main' : ''} data-adv-act="${a}"${arg !== '' ? ` data-adv-arg="${esc(arg)}"` : ''}${name ? ` aria-label="${esc(name)}"` : ''}${pressed == null ? '' : ` aria-pressed="${pressed}"`}>${label}</button>`,
      get: () => characters, set: (c) => { characters = c; try { ctx.state?.set?.({ characters }); } catch (err) { console.error('adventure: save', err); } },
      allow: (look) => !CHARACTER_IDS.includes(look), classes: CLASS_WORDS, stats: STAT_WORDS });
    function heroWords() {
      const c = pick.now(HERO), mine = c.look === 'own' && !c.figure ? avatars?.get(pick.idOf(HERO)) : null, figure = c.figure || lookFigure(c.look) || (mine?.show === 'figure' ? mine.figure : null), cls = classOf(c.playsAs);
      return { hero: figure ? describeFigure(figure).replace(/^A full-body character: /, '') : mine?.show === 'drawn' && mine.drawn ? describeAvatar(mine.drawn).replace(/^A drawn avatar: /, '') : '',
        heroIs: [c.name ? `The hero is called ${c.name}.` : '', cls ? `The hero is ${aClass(cls.id)}. ${cls.about} Now and then, make one of the choices something ${aClass(cls.id)} would think of.` : '', bestWords(c.stats) ? `They are ${bestWords(c.stats)}. Let that show now and then.` : ''].filter(Boolean).join(' ') };
    }
    const offs = [];
    const saveKey = () => String(ctx.instanceId || ADVENTURE_TYPE);
    const theme = () => { try { return townTheme(themeIdAt(mount)); } catch { return 'nimrod'; } };

    function publish(topic, payload) { try { ctx.bus?.publish?.(topic, payload); } catch (err) { console.error('adventure: publish', err); } }

    // ---- reading aloud, and the dictation window shut meanwhile ----------------------------------------------
    function speak(text, { hold = true } = {}) {
      if (saidId != null) { try { ctx.output?.cancel?.(saidId); } catch { /* said */ } saidId = null; }
      if (!cfg.readAloud || !text || typeof ctx.output?.say !== 'function') { if (hold) release(); return; }
      // (row 2.235) A written story's words are recorded ahead (tools/make_story_clips.py), filed under the 'story' voice:
      // the screen's voice program plays the recording when it has one, and says it live when it has not.
      try { saidId = ctx.output.say(text, { source: STORY_SOURCE, ...(written ? { data: { clipVoice: 'story' } } : {}) }); } catch (err) { console.error('adventure: say', err); if (hold) release(); return; }
      if (!hold) return;
      holding = true;
      stopLight();
      announceGrammar();
      clearTimeout(holdTimer);
      holdTimer = setTimeout(release, holdMsFor(text));
    }
    function release() {
      clearTimeout(holdTimer);
      holdTimer = null;
      holding = false;
      announceGrammar();
      startLight();
    }

    function announceGrammar() {
      const open = !!cfg.listen && view === 'story' && !thinking && !holding && !hidden && !torn;
      const words = [...choices, ...numberWords(choices.length), 'read it again'];
      publish(SPEECH_TOPICS.grammar, { source: ADVENTURE_TYPE, instanceId: ctx.instanceId || null, open,
        words: open ? words : [], dictation: open && cfg.freeSpeech !== false && !written, phase: storyKind });
    }

    // ---- the light (one switch: by itself; two switches: next / prev) -----------------------------------------
    function stops() { return root ? [...root.querySelectorAll('button')].filter((b) => !b.disabled && !b.hidden && !b.closest('[hidden]')) : []; }
    function choiceStops() { return root ? [...root.querySelectorAll('[data-adv-act="choose"]')].filter((b) => !b.disabled) : []; }
    function litEl() { const l = stops(); return cursor >= 0 && cursor < l.length ? l[cursor] : null; }
    function paint() {
      if (!root) return;
      for (const n of root.querySelectorAll('.is-scan')) n.classList.remove('is-scan');
      const el = litEl();
      if (el) { el.classList.add('is-scan'); try { el.scrollIntoView?.({ block: 'nearest' }); } catch { /* old browser */ } }
    }
    function step(d) {
      const n = stops().length;
      if (!n) return;
      cursor = cursor < 0 ? (d > 0 ? 0 : n - 1) : ((cursor + d) % n + n) % n;
      paint();
    }
    const scanStep = () => Math.max(Number(cfg.scanMs) || ADVENTURE_DEFAULTS.scanMs, minFlashPeriodMs(flashLimit(ctx)));
    function stopLight() { if (lightTimer != null) { clearTimeout(lightTimer); lightTimer = null; } }
    function startLight() {
      stopLight();
      lightSteps = 0;
      if (cfg.lightMoves === 'off' || view !== 'story' || thinking || holding || hidden || torn) return;
      if (!choiceStops().length) return;
      const tick = () => {
        lightTimer = null;
        if (view !== 'story' || thinking || holding || hidden || torn) return;
        const cs = choiceStops();
        if (!cs.length || lightSteps >= cs.length * LIGHT_LAPS) { paint(); return; }
        const all = stops();
        const at = cs.indexOf(litEl());
        const next = cs[(at + 1) % cs.length];
        cursor = all.indexOf(next);
        lightSteps += 1;
        paint();
        if (cfg.sayChoice) speak(`${next.dataset.advText}?`, { hold: false });
        lightTimer = setTimeout(tick, scanStep());
      };
      tick();
    }
    const pressed = () => { lightSteps = 0; };

    // ---- drawing -------------------------------------------------------------------------------------------
    function faceHtml() {
      const who = storyKind === 'talk' ? character : storyKind === 'file' ? story?.like?.() : '';
      if (storyKind === 'file' && !CHARACTER_IDS.includes(who)) return '';       // whoever is in somebody's file, it is not this person's avatar
      if (who) {
        const c = DEFAULT_CHARACTERS[who];
        try { return figureSvg(c.look, { outfit: courtOutfit(who, theme()), role: who, pose: 'wave' }, c.name); } catch { return ''; }
      }
      return pick.faceHtml(HERO);
    }
    function render() {
      if (!root || torn) return;
      const t = theme();
      if (view !== 'home') pick.close();
      if (view === 'home' && pick.open()) {
        if (pick.busy()) return;      // the Avatar maker is open in the page, and draws itself
        root.innerHTML = `<div class="adv-menu" data-adv-character>${pick.pageHtml()}</div>`;
        pick.drawn(root);
      } else if (view === 'home') {
        const saved = cfg.keepOnDevice ? loadStoryLocal(saveKey()) : null;
        const carry = saved ? (isFileTalk(saved) ? `Carry on with “${esc(saved.title || 'your story')}”` : saved.kind === 'talk' ? `Carry on talking with ${esc(characterInfo(saved.character, t).name)}` : 'Carry on the adventure') : '';
        // (row 2.235) A story written ahead: FIRST when no storyteller has ever answered on this device, so one switch (whose
        // first press lights the first button and the next presses it) reaches it; after "Start an adventure" otherwise.
        const writtenFirst = writtenList.length > 0 && !storytellerAnswered(ctx.aiStorage || undefined);
        const writtenBtn = writtenList.length ? `<button${writtenFirst && !carry ? ' class="primary"' : ''} data-adv-act="written">${writtenList.length === 1 ? `Play “${esc(writtenList[0].title)}”` : 'Play a story written ahead'}</button>` : '';
        root.innerHTML = `<div class="adv-menu">
          <h2>Stories in town</h2>
          <p class="adv-soft">Play a story where you choose what happens, or talk with somebody in town. An AI (artificial intelligence) storyteller makes it up as you go${writtenList.length ? ', or play one written ahead' : ''}.${talks.size ? ' The people in town have things to say with no AI, too.' : ''}</p>
          ${givenTalk ? `<button class="primary" data-adv-act="given">Play “${esc(givenTalk.title)}”</button>` : ''}
          ${carry ? `<button class="primary" data-adv-act="carry">${carry}</button>` : ''}
          ${writtenFirst ? writtenBtn : ''}
          <button class="${carry || writtenFirst ? '' : 'primary'}" data-adv-act="adventure">Start an adventure</button>
          ${writtenFirst ? '' : writtenBtn}
          <div class="adv-who">${CHARACTER_IDS.map((id) => { const c = characterInfo(id, t);
            return `<button data-adv-act="talk" data-adv-who="${id}">Talk to ${esc(c.name)}<br><small class="adv-soft">at ${esc(c.home)}</small></button>`; }).join('')}</div>
          <button data-adv-act="fileview">Open a story file</button>
          ${pick.rowsHtml()}
          ${note ? `<p class="adv-note" data-adv-note>${esc(note)}</p>` : ''}
        </div>`;
      } else if (view === 'file') {
        root.innerHTML = `<div class="adv-menu" data-adv-fileview>
          <h2>Open a story file</h2>
          <p>A story or a talk with choices, written as a Yarn file (.yarn). Yarn is a plain text format that game writers use. The file stays on this device.</p>
          ${fileWhy.length ? `<p data-adv-why>This file can’t be played here:</p><ul>${fileWhy.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
          <div class="adv-bar"><button class="primary" data-adv-act="filepick">Choose a file</button><button data-adv-act="example">Save an example to start from</button><button data-adv-act="home">Back</button></div>
        </div>`;
      } else if (view === 'setup') {
        root.innerHTML = `<div class="adv-menu" data-adv-setup>
          <h2>No storyteller answered</h2>
          <p>${esc(setupReason || NO_AI_LINE)}</p>
          ${writtenList.length ? '<div class="adv-bar"><button class="primary" data-adv-act="written">Play a story written ahead</button></div>' : ''}
          ${storyKind === 'talk' && talks.has(character) ? `<div class="adv-bar"><button class="primary" data-adv-act="talkwritten">Talk with ${esc(characterInfo(character, t).name)} without an AI</button></div>` : ''}
          <p>A storyteller is an AI program. To set one up:</p>
          <ul>
            <li>On a computer with Ollama (free, nothing leaves the house): open the Nimrod guide and choose “Set up your guide / AI”.</li>
            <li>On a screen with no AI of its own: whoever looks after the house can let it use a computer in the house that has one. Then put that computer’s address in this screen’s AI settings.</li>
            <li>Or an online AI with your own key, in the same AI settings.</li>
          </ul>
          <div class="adv-bar"><button class="primary" data-adv-act="retry">Try again</button><button data-adv-act="home">Back</button></div>
        </div>`;
      } else {
        const face = faceHtml();
        root.innerHTML = `<div class="adv-stage">
            ${face ? `<div class="adv-face" aria-hidden="true">${face}</div>` : ''}
            <div class="adv-words" aria-live="polite">
              <p class="adv-say" data-adv-say${thinking ? ' data-dim' : ''}>${esc(say)}</p>
              ${thinking ? '<p class="adv-thinking" data-adv-thinking>The storyteller is thinking…</p>' : ''}
            </div>
          </div>
          <div class="adv-choices" data-adv-choices>${choices.map((c, i) => `<button data-adv-act="choose" data-adv-i="${i}" data-adv-text="${esc(c)}"${thinking ? ' disabled' : ''}>${i + 1}. ${esc(c)}</button>`).join('')}</div>
          ${written ? '' : `<form class="adv-own" data-adv-form><input data-adv-free type="text" maxlength="600" autocomplete="off"
            aria-label="${storyKind === 'talk' ? 'Say something else' : 'Do something else'}"
            placeholder="${storyKind === 'talk' ? 'Or type what you say…' : 'Or type what you do…'}"${thinking ? ' disabled' : ''}>
            <button data-adv-act="send"${thinking ? ' disabled' : ''}>Send</button></form>`}
          <div class="adv-bar">
            ${thinking ? '<button data-adv-act="stop" data-bar data-bar-key="stop">Stop waiting</button>' : '<button data-adv-act="again" data-bar data-bar-key="again">Read it again</button>'}
            ${written && storyKind === 'talk' ? '<button data-adv-act="talkai" data-bar data-bar-key="talkai">Talk with an AI instead</button>' : ''}
            ${written ? '' : '<button data-adv-act="folder" data-bar="Keep a copy" data-bar-key="folder">Keep a copy in your Nimrod folder</button>'}
            <button data-adv-act="home" data-bar data-bar-key="home">Back to the start</button>
          </div>
          ${note ? `<p class="adv-note" data-adv-note>${esc(note)}</p>` : ''}`;
      }
      if (cursor >= stops().length) cursor = -1;
      paint();
    }

    // ---- telling the story ---------------------------------------------------------------------------------
    function remember() {
      if (!story) return;
      if (!cfg.keepOnDevice) { forgetStoryLocal(saveKey()); forgetTalks(); return; }
      // A place in a file is no use without the file. No room for it: neither is kept, and it plays all the same.
      if (storyKind === 'file' && opened.given) return;
      if (storyKind === 'file' && !keepTalkFile(saveKey(), opened)) { forgetStoryLocal(saveKey()); return; }
      const kept = { ...story.toJSON(), character };
      saveStoryLocal(saveKey(), kept);
      if (isTownTalk(kept)) saveStoryLocal(talkKey(character), kept);
    }
    async function told(promise, { first = false } = {}) {
      thinking = true;
      stopLight();
      announceGrammar();
      render();
      let r;
      try { r = await promise; } catch (err) { r = { ok: false, fallback: true, say: '', choices, reason: String(err?.message || err) }; }
      inflight = null;
      thinking = false;
      if (torn) return r;
      if (r.cancelled && !choices.length) { goHome(); return r; }   // stopped before the story began: back to the start
      if (r.cancelled) { note = 'Stopped waiting. The choices are here again.'; render(); announceGrammar(); startLight(); return r; }
      // Nothing answered at all: how to set one up. A storyteller that answered too SLOWLY is there (a big model
      // loading): the opening choices, and the next press tries again.
      // (row 2.235) A first turn that TIMED OUT goes there too when there are stories written ahead to offer (a slow house PC
      // never reached them otherwise); the model keeps loading meanwhile, so "Try again" can still find it.
      if (!r.ok && first && (!r.timedOut || writtenList.length) && !(story && story.started())) {
        if (r.timedOut) warmAhead(storyKind);
        setupReason = r.timedOut ? TIMEOUT_LINE : (r.noAI ? NO_AI_LINE : (r.reason || NO_AI_LINE));
        view = 'setup';
        cursor = -1;
        render();
        announceGrammar();
        return r;
      }
      note = r.ok ? '' : (r.reason ? `(${r.reason})` : '');
      say = r.say || say;
      choices = Array.isArray(r.choices) ? r.choices : choices;
      // (row 2.235) A written story's end has no choices of its own: another one, or the start.
      if (written && r.end) choices = endChoices();
      cursor = -1;
      if (r.ok && !r.refused && !r.care) remember();
      if (r.ok && !r.care && !written) markStorytellerAnswered(ctx.aiStorage || undefined);   // the warm-up's guard (an AI, not a written story)
      if (!r.ok && r.timedOut) warmAhead(storyKind);   // still loading, most likely: let it finish
      render();
      speak(say);
      announceGrammar();
      return r;
    }
    // (row 2.899) What each person in town remembers, on this device: one small record each, beside the story being told.
    const talkKey = (who) => `${saveKey()}.talk.${who}`;
    const forgetTalks = () => { for (const who of CHARACTER_IDS) forgetStoryLocal(talkKey(who)); forgetTalkFile(saveKey()); };
    const endChoices = () => [storyKind === 'talk' ? TALK_AGAIN : storyKind === 'file' ? FILE_AGAIN : END_ANOTHER, END_BACK];
    /** Talk with somebody in town, written ahead. Null when there is no talk for them. */
    function beginTalk(who) {
      const c = talks.get(who);
      if (!c) return null;
      storyKind = 'talk'; character = who; ai = null; written = true;
      story = createTownTalk(c, { theme: theme() });
      view = 'story'; say = c.title; choices = []; note = '';
      inflight = new AbortController();
      return told(story.start({ before: cfg.keepOnDevice ? loadStoryLocal(talkKey(who)) : null }), { first: true });
    }
    // (row 2.899) A story from a file somebody chose (talk_file.js).
    function setFile(file) {
      storyKind = 'file'; character = 'king'; ai = null; written = true; opened = file;
      story = createFileTalk(file.conversation, { theme: theme() });
    }
    function beginFile() {
      setFile(opened);
      view = 'story'; say = opened.conversation.title; choices = []; note = '';
      inflight = new AbortController();
      return told(story.start(), { first: true });
    }
    async function openFile(file) {
      if (!file) return null;
      const f = await talkFromFile(file);
      if (torn || view !== 'file') return null;             // they went somewhere else while it was read
      if (!f.ok) { fileWhy = f.problems; cursor = -1; render(); return null; }
      fileWhy = []; opened = { ...f, name: file.name };
      const r = await beginFile();
      if (!torn && view === 'story' && f.notes.length) { note = f.notes.slice(0, 3).join(' '); render(); }
      return r;
    }
    function pickFile() {
      if (!filePick) {
        filePick = (mount.ownerDocument || document).createElement('input');
        filePick.type = 'file'; filePick.accept = FILE_ACCEPT;
        filePick.addEventListener('change', () => { const f = filePick.files?.[0]; filePick.value = ''; openFile(f); });
      }
      filePick.click();
      return null;
    }
    function saveExample() {
      const a = (mount.ownerDocument || document).createElement('a');
      a.href = FILE_EXAMPLE; a.download = 'talking_with_jack.yarn'; a.click();
      return null;
    }
    /** An AI when this device has one that has answered (or was handed one), else the talk written ahead. */
    function talkWith(who0) {
      const who = CHARACTER_IDS.includes(who0) ? who0 : 'king';
      const hasAI = !!(ctx.storyAI || ctx.ai) || storytellerAnswered(ctx.aiStorage || undefined);
      return (!hasAI && beginTalk(who)) || begin('talk', who);
    }
    // (row 2.235) The next story written ahead, from the start.
    function beginWritten() {
      if (!writtenList.length) { note = 'There are no stories written ahead on this site yet.'; view = 'home'; render(); return null; }
      const pick = writtenList[writtenAt % writtenList.length];
      writtenAt += 1;
      storyKind = 'adventure'; character = 'king'; ai = null; written = true;
      story = createWrittenStory(pick, { theme: theme() });
      view = 'story';
      say = pick.title;
      choices = [];
      note = '';
      inflight = new AbortController();
      return told(story.start(), { first: true });
    }
    function newStory(kind, who) {
      written = false;
      storyKind = kind === 'talk' ? 'talk' : 'adventure';
      character = CHARACTER_IDS.includes(who) ? who : 'king';
      ai = storyAIFor(ctx);
      story = createStory({ ai, kind: storyKind, character, theme: theme(), ...(storyKind === 'adventure' ? heroWords() : {}),
        settings: storySettings });
      return story;
    }
    const storySettings = () => ({ turnTimeoutMs: Number(cfg.turnTimeoutMs) || STORY_DEFAULTS.turnTimeoutMs,
      talkModel: cfg.talkModel, adventureModel: cfg.adventureModel, keepAlive: cfg.keepAlive });
    // LOAD THE STORYTELLER AHEAD (ADVENTURE_DEFAULTS.warmUp argues it): when the panel opens or comes back into view,
    // the model the next story will most likely use (the kept story's kind, else an adventure's) - silently; a failure
    // is not shown (the first turn says what is wrong, as before).
    const warmedAt = {};
    let warming = null;
    // `after`: a turn that timed out (a press just reached the storyteller, so the guard is met): the load carries on
    // in the background with the warm-up's longer wait, instead of every press starting it again and giving up at the
    // turn's timeout (MEASURED 2026-10-14, before this: six turns in a row timed out over twelve minutes while the 7B
    // model loaded).
    function warmAhead(after = null) {
      if (torn || warming || cfg.warmUp === false) return;
      if (!after && (hidden || view === 'story')) return;
      const storage = ctx.aiStorage || undefined;
      if (!after && !storytellerAnswered(storage)) return;
      const saved = cfg.keepOnDevice ? loadStoryLocal(saveKey()) : null;
      const kind = after || (saved?.kind === 'talk' ? 'talk' : 'adventure');
      if (Date.now() - (warmedAt[kind] || 0) < WARM_EVERY_MS) return;
      warmedAt[kind] = Date.now();
      warming = new AbortController();
      let wai = null;
      try { wai = storyAIFor(ctx); } catch { wai = null; }
      warmStoryteller({ ai: wai, kind, settings: storySettings, signal: warming.signal })
        .catch(() => null).finally(() => { warming = null; });
    }
    function begin(kind, who) {
      newStory(kind, who);
      view = 'story';
      say = storyKind === 'talk' ? `You knock at ${characterInfo(character, theme()).home}…` : 'Once upon a time, in town…';
      choices = [];
      note = '';
      inflight = new AbortController();
      return told(story.start({ signal: inflight.signal }), { first: true });
    }
    function carryOn() {
      const saved = loadStoryLocal(saveKey());
      if (!saved) { view = 'home'; render(); return; }
      // (row 2.235) A written story: the same one, at the same page; a story that changed since starts again, and says so.
      if (saved.format === WRITTEN_FORMAT) {
        const s = writtenList.find((x) => x.id === saved.id);
        if (!s) { note = 'That story is not on this site any more.'; view = 'home'; render(); return; }
        storyKind = 'adventure'; character = 'king'; ai = null; written = true;
        story = createWrittenStory(s, { theme: theme() });
        const back = story.restore(saved);
        view = 'story';
        say = story.lastSay();
        choices = story.ended() ? endChoices() : story.choices();
        note = back.ok ? '' : back.reason;
        cursor = -1;
        render(); speak(say); announceGrammar();
        return;
      }
      // (row 2.899) A file: its words are kept beside the place in it.
      if (isFileTalk(saved)) {
        const f = keptTalkFile(saveKey());
        if (!f?.ok) { note = 'That file is not on this device any more. Open it again to play it.'; view = 'home'; render(); return; }
        setFile(f);
        const back = story.restore(saved);
        view = 'story'; say = story.lastSay(); choices = story.ended() ? endChoices() : story.choices(); note = back.ok ? '' : back.reason; cursor = -1;
        render(); speak(say); announceGrammar();
        return;
      }
      // (row 2.899) A talk written ahead: the same one, where it was.
      if (isTownTalk(saved)) {
        const c = talks.get(saved.character);
        if (!c) { note = 'That talk is not on this site any more.'; view = 'home'; render(); return; }
        storyKind = 'talk'; character = saved.character; ai = null; written = true;
        story = createTownTalk(c, { theme: theme() });
        const back = story.restore(saved);
        view = 'story'; say = story.lastSay(); choices = story.ended() ? endChoices() : story.choices(); note = back.ok ? '' : back.reason; cursor = -1;
        render(); speak(say); announceGrammar();
        return;
      }
      newStory(saved.kind, saved.character);
      story.restore(saved);
      view = 'story';
      say = story.lastSay() || 'Where were we…';
      choices = story.choices();
      note = '';
      cursor = -1;
      render();
      speak(say);
      announceGrammar();
    }
    function choose(i) {
      if (!story || thinking) return null;
      pressed();
      if (written && story.ended()) { if (Number(i) === 0) return storyKind === 'talk' ? beginTalk(character) : storyKind === 'file' ? beginFile() : beginWritten(); goHome(); return null; }
      inflight = new AbortController();
      return told(story.choose(i, { signal: inflight.signal }));
    }
    function freeSay(text) {
      const t = String(text || '').trim();
      if (!story || thinking || !t) return null;
      pressed();
      inflight = new AbortController();
      return told(story.say(t, { signal: inflight.signal }));
    }
    function heard(p) {
      if (view !== 'story' || thinking || holding || !p || typeof p.text !== 'string') return;
      const h = readHeard(p.text, choices);
      if (!h) return;
      if (h.kind === 'again') { speak(say); return; }
      if (h.kind === 'choose') { choose(h.index); return; }
      if (cfg.freeSpeech !== false && !written) freeSay(h.text);
    }
    async function keepInFolder() {
      if (!story) return;
      const store = ctx.folderStore || handleStore();
      let k = null;
      try { k = await kindFolder('data', { store }); } catch { k = null; }
      if (!k || !k.dir) {
        note = k && k.holder ? 'This device’s Nimrod folder needs to be allowed again (the Your own folders page). The story is kept on this device.'
          : 'This device has no Nimrod folder. The story is kept on this device only.';
        render();
        return;
      }
      const d = new Date();
      const p2 = (n) => String(n).padStart(2, '0');
      const name = `story ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}${p2(d.getMinutes())}.txt`;
      const title = storyKind === 'talk' ? `Talking with ${characterInfo(character, theme()).name}` : 'An adventure in town';
      try {
        const fh = await k.dir.getFileHandle(name, { create: true });
        const w = await fh.createWritable();
        await w.write(storyText(story.toJSON(), { title }));
        await w.close();
        note = `Kept in your Nimrod folder: ${k.name}/${name}`;
      } catch {
        note = 'Could not write to the Nimrod folder from here. The story is kept on this device.';
      }
      render();
    }
    function goHome() {
      if (inflight) { try { inflight.abort(); } catch { /* done */ } }
      if (saidId != null) { try { ctx.output?.cancel?.(saidId); } catch { /* said */ } saidId = null; }
      holding = false;
      stopLight();
      view = 'home';
      note = '';
      cursor = -1;
      render();
      announceGrammar();
    }

    function press(act, el) {
      if (act !== 'choose') pressed();
      if (pick.act(act, el?.dataset?.advArg)) { if (cursor >= 0 && !pick.busy()) { cursor = Math.max(0, stops().findIndex((b) => b.hasAttribute('data-main'))); paint(); } return undefined; }
      switch (act) {
        case 'adventure': return begin('adventure');
        case 'written': return beginWritten();
        case 'talk': return talkWith(el?.dataset?.advWho);
        case 'talkwritten': return beginTalk(character);
        case 'talkai': return begin('talk', character);
        case 'given': if (givenTalk) { opened = { conversation: givenTalk, given: true }; return beginFile(); } return null;
        case 'fileview': view = 'file'; fileWhy = []; note = ''; cursor = -1; render(); return null;
        case 'filepick': return pickFile();
        case 'example': return saveExample();
        case 'carry': return carryOn();
        case 'retry': return begin(storyKind, character);
        case 'home': return goHome();
        case 'choose': return choose(Number(el?.dataset?.advI));
        case 'send': { const inp = root?.querySelector('[data-adv-free]'); const v = inp?.value || ''; if (inp) inp.value = ''; return freeSay(v); }
        case 'again': speak(say); return null;
        case 'stop': if (inflight) { try { inflight.abort(); } catch { /* done */ } } return null;
        case 'folder': return keepInFolder();
        default: return null;
      }
    }
    function verb(v) {
      if (torn) return false;
      pressed();
      if (v === 'back' ? pick.back() : ['next', 'prev', 'select'].includes(v) && pick.verb(v)) return true;
      if (v === 'next') { stopLight(); step(1); }
      else if (v === 'prev') { stopLight(); step(-1); }
      else if (v === 'select') {
        if (cursor < 0) { cursor = 0; paint(); return true; }   // the first select only lights the first stop
        const el = litEl();
        if (el) press(el.dataset.advAct, el);
      } else if (v === 'back') {
        if (thinking) press('stop');
        else if (view !== 'home') goHome();
      } else if (v === 'play') speak(say);
      else if (v === 'pause') { if (saidId != null) { try { ctx.output?.cancel?.(saidId); } catch { /* said */ } saidId = null; } release(); }
      else return false;
      return true;
    }

    const onClick = (e) => {
      const b = e.target && e.target.closest ? e.target.closest('[data-adv-act]') : null;
      if (!b || !root?.contains(b) || b.disabled) return;
      e.preventDefault();
      const i = stops().indexOf(b);
      if (i >= 0) cursor = i;
      stopLight();
      press(b.dataset.advAct, b);
    };
    const onSubmit = (e) => { if (e.target?.matches?.('[data-adv-form]')) { e.preventDefault(); press('send'); } };
    const onKey = (e) => {
      if (view !== 'story' || thinking || e.target?.matches?.('input,textarea')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= choices.length) { e.preventDefault(); choose(n - 1); }
    };

    // The story's choices stay on the panel: they are what is being read, and the light goes over them by itself.
    const bar = createMarkedButtons(ctx, { picked: true, moves: ['next', 'prev', 'select'].map((v) => ADVENTURE_VERB_TOPICS[v]) });
    return {
      ...bar.impl,
      init() {
        const doc = mount.ownerDocument || document;
        if (!doc.getElementById(STYLE_ID)) {
          const st = doc.createElement('style');
          st.id = STYLE_ID;
          st.textContent = CSS;
          (doc.head || doc.documentElement).append(st);
        }
        root = doc.createElement('div');
        root.className = 'adv';
        root.dataset.adventure = '';
        mount.append(root);
        root.addEventListener('click', onClick);
        root.addEventListener('submit', onSubmit);
        root.addEventListener('keydown', onKey);
        const st = ctx.state;
        try { cfg = { ...ADVENTURE_DEFAULTS, ...(st?.get?.() || {}) }; } catch { cfg = { ...ADVENTURE_DEFAULTS }; }
        bar.attach(root);
        bar.set(cfg);
        offs.push(() => bar.destroy());
        try {
          const off = st?.subscribe?.((snap) => {
            const was = cfg;
            cfg = { ...ADVENTURE_DEFAULTS, ...(snap || {}) };
            bar.set(cfg);
            if (was.listen !== cfg.listen || was.freeSpeech !== cfg.freeSpeech) announceGrammar();
            if (was.lightMoves !== cfg.lightMoves || was.scanMs !== cfg.scanMs) { if (cfg.lightMoves === 'off') stopLight(); else if (!holding) startLight(); }
            if (was.keepOnDevice !== cfg.keepOnDevice) { if (!cfg.keepOnDevice) { forgetStoryLocal(saveKey()); forgetTalks(); } else remember(); }
          });
          if (typeof off === 'function') offs.push(off);
        } catch { /* no state */ }
        const on = (topic, fn) => { try { const off = ctx.bus?.subscribe?.(topic, fn); if (typeof off === 'function') offs.push(off); } catch { /* no bus */ } };
        for (const [v, topic] of Object.entries(ADVENTURE_VERB_TOPICS)) on(topic, () => verb(v));
        // THE TOWN'S "Talk to <character>" (modules/town.js) and anything else that opens a story: a press elsewhere.
        on(ADVENTURE_TALK_TOPIC, (p) => { if (!thinking && CHARACTER_IDS.includes(p?.who)) talkWith(p.who); });
        on(ADVENTURE_START_TOPIC, () => { if (!thinking) begin('adventure'); });
        // The Town's own seam (town_talk.js): while this panel is on a screen, its "Talk to <character>" buttons show,
        // and a press opens the conversation HERE. Taken back when the panel goes (the newest Adventure panel wins).
        try {
          offs.push(registerTownTalk((req) => {
            if (torn || thinking || !CHARACTER_IDS.includes(req?.character)) return false;
            talkWith(req.character);
            return true;
          }));
        } catch (err) { console.error('adventure: town talk', err); }
        on(SPEECH_TOPICS.answer, heard);
        on(DELIVERY_TOPIC, (rec) => { if (holding && rec && saidId != null && rec.id === saidId) release(); });
        const readCharacters = (s) => { characters = s?.characters && typeof s.characters === 'object' ? { ...s.characters } : {}; };
        try { readCharacters(st?.get?.()); const off = st?.subscribe?.((s) => { readCharacters(s); if (view === 'home') render(); }); if (typeof off === 'function') offs.push(off); } catch { /* no state */ }
        if (typeof ctx.makePersonState === 'function') {
          try {
            avatars = createAvatarCache({ makePersonState: ctx.makePersonState, user: ctx.user || null, ...(typeof ctx.avatarContext === 'function' ? { context: () => ctx.avatarContext() } : {}) });
            offs.push(avatars.subscribe(() => { if (!torn && (view === 'home' || (view === 'story' && storyKind === 'adventure'))) render(); }), avatars.bindErrors(root));
          } catch (err) { console.error('adventure: avatars', err); avatars = null; }      // the hero is "you"
        }
        offs.push(pick.bind(root), () => { pick.destroy(); avatars?.destroy(); });
        render();
        warmAhead();
        // (row 2.235) The stories written ahead: the menus offer them once they are read.
        Promise.resolve(ctx.writtenStories ? ctx.writtenStories() : loadWrittenStories()).then((list) => {
          if (torn) return;
          writtenList = Array.isArray(list) ? list : [];
          if (view !== 'story') render();
        }, () => {});
        // (row 2.899) The talks written ahead: a Map of who to what they say. A suite may hand its own.
        Promise.resolve(ctx.writtenTalks ? ctx.writtenTalks() : loadTownTalks()).then((map) => {
          if (torn) return;
          talks = map instanceof Map ? map : new Map();
          if (view !== 'story') render();
        }, () => {});
      },
      onResize() {},
      onHide() {
        hidden = true;
        stopLight();
        if (saidId != null) { try { ctx.output?.cancel?.(saidId); } catch { /* said */ } saidId = null; }
        announceGrammar();
      },
      onShow() { hidden = false; announceGrammar(); if (view === 'story' && !thinking) startLight(); warmAhead(); },
      destroy() {
        torn = true;
        stopLight();
        if (warming) { try { warming.abort(); } catch { /* done */ } }
        clearTimeout(holdTimer);
        if (inflight) { try { inflight.abort(); } catch { /* done */ } }
        if (saidId != null) { try { ctx.output?.cancel?.(saidId); } catch { /* said */ } }
        publish(SPEECH_TOPICS.grammar, { source: ADVENTURE_TYPE, instanceId: ctx.instanceId || null, open: false, words: [] });
        for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
        if (!cfg.keepOnDevice) { forgetStoryLocal(saveKey()); forgetTalks(); }
        root?.removeEventListener('click', onClick);
        root?.removeEventListener('submit', onSubmit);
        root?.removeEventListener('keydown', onKey);
        root?.remove();
        root = null;
      },
      verb,
      // A suite's window on it.
      __probe: () => ({ view, kind: storyKind, character, say, choices: [...choices], note, thinking, holding, cursor,
        lit: litEl()?.textContent?.trim() || null, setupReason, saved: loadStoryLocal(saveKey()), story, written, writtenCount: writtenList.length }),
      __press: (act, i) => press(act, act === 'choose' ? { dataset: { advI: String(i) } } : act === 'talk' ? { dataset: { advWho: i } } : null),
      __file: (file) => openFile(file),
      __heard: (text) => heard({ text, dictation: true }),
      __release: () => release(),
    };
  },
);
